<script setup>
// Abonnements : état global (gratuit / programmé / actif), formules, et abonnement de chaque
// exploitant une fois les abonnements programmés (avec « offrir l'accès »).
// Tant que l'état n'est pas « actif », les abonnements n'ont aucun effet pour les exploitants.
import { ref, reactive, computed, onMounted } from 'vue';
import { api } from '../api.js';
import { annoncer } from '../etat.js';
import { dateLongue, jjmmaaaa, euros, lireEuros, nomExploitant } from '../format.js';
import Dialogue from '../components/Dialogue.vue';
import BandeauErreur from '../../components/BandeauErreur.vue';

const reglages = ref(null);
const formules = ref([]);
const abonnements = ref([]);
const nbExploitants = ref(null);
const erreur = ref(null);

const ORDRE = ['gratuit', 'standard', 'pro'];
const LIBELLES = { gratuit: 'Gratuit', standard: 'Standard', pro: 'Pro' };
// Formulaire des formules : prix saisi en euros (texte libre), converti en centimes à l'enregistrement
const saisie = reactive({});

async function charger() {
  erreur.value = null;
  try {
    const [r, f, expl] = await Promise.all([api.reglagesAbonnements(), api.formules(), api.exploitants({ statut: 'actif' })]);
    reglages.value = r;
    nbExploitants.value = expl?.compteurs?.actif ?? expl?.items?.length ?? null;
    formules.value = ORDRE.map((code) => f.find((x) => x.code === code) || { code, libelle: LIBELLES[code], prix_annuel_centimes: code === 'gratuit' ? 0 : null, limite: null, proposee: code === 'gratuit' });
    for (const x of formules.value) {
      saisie[x.code] = { prix: x.prix_annuel_centimes == null ? '' : euros(x.prix_annuel_centimes), limite: x.limite ?? '', proposee: Boolean(x.proposee) };
    }
    abonnements.value = r.etat === 'gratuit' ? [] : await api.abonnements();
  } catch (e) {
    erreur.value = e;
  }
}
onMounted(charger);

const etatAbos = computed(() => reglages.value?.etat || 'gratuit');
const lesN = computed(() => (nbExploitants.value == null ? 'Les exploitants' : `Les ${nbExploitants.value} exploitant${nbExploitants.value > 1 ? 's' : ''}`));
const finEssai = computed(() => {
  const r = reglages.value;
  if (!r?.date_activation) return null;
  const d = new Date(`${r.date_activation}T12:00:00`);
  d.setDate(d.getDate() + (r.essai_jours || 0));
  return d;
});

const carte = computed(() => {
  const r = reglages.value || {};
  const sans = r.sans_abonnement === 'bloque' ? "il ne peut plus se connecter" : 'lecture seule';
  if (etatAbos.value === 'programme') {
    return {
      badge: 'Programmés', classe: 't-alerte', bord: 'programme',
      titre: `Activation le ${dateLongue(`${r.date_activation}T12:00:00`)}`,
      texte: `${r.essai_jours ? `Essai offert de ${r.essai_jours} jours aux comptes actuels (jusqu'au ${dateLongue(finEssai.value)}). ` : 'Pas d\'essai pour les comptes actuels. '}${
        r.prevenir_email ? 'Annonce envoyée par email. ' : ''}Sans abonnement valide : ${sans}. Vous pouvez encore tout annuler.`,
    };
  }
  if (etatAbos.value === 'actif') {
    return {
      badge: 'Activés', classe: 't-ok', bord: 'actif',
      titre: `Abonnements activés depuis le ${dateLongue(`${r.date_activation}T12:00:00`)}`,
      texte: `Sans abonnement valide, un exploitant ${r.sans_abonnement === 'bloque' ? 'ne peut plus se connecter' : 'passe en lecture seule'}. Rendre l'app gratuite redonne l'accès complet à tous, immédiatement.`,
    };
  }
  return {
    badge: 'Désactivés', classe: 't-gris', bord: '',
    titre: "L'application est gratuite pour tous",
    texte: `${lesN.value} ont l'accès complet. Préparez vos formules, puis activez les abonnements quand vous le souhaitez, à la date de votre choix.`,
  };
});

/* ---------- Formules ---------- */
const erreurFormules = ref(null);
const enregistrement = ref(false);
function badgeFormule(code) {
  const s = saisie[code];
  if (!s) return null;
  if (s.prix === '' && code !== 'gratuit') return { label: 'Prix à définir', classe: 't-alerte' };
  return s.proposee ? { label: 'Proposée', classe: 't-ok' } : { label: 'Non proposée', classe: 't-gris' };
}
async function enregistrerFormules() {
  erreurFormules.value = null;
  const liste = [];
  for (const f of formules.value) {
    const s = saisie[f.code];
    const prix = lireEuros(s.prix);
    if (Number.isNaN(prix)) {
      erreurFormules.value = `Prix de la formule ${f.libelle || LIBELLES[f.code]} : indiquez un montant en euros, par exemple 120.`;
      return;
    }
    // Limite : nombre entier de broutards en cours, vide = sans limite (null)
    const texteLimite = String(s.limite ?? '').trim();
    const limite = texteLimite === '' ? null : Number(texteLimite);
    if (limite !== null && (!Number.isInteger(limite) || limite < 1)) {
      erreurFormules.value = `Limite de la formule ${f.libelle || LIBELLES[f.code]} : indiquez un nombre entier de broutards, ou laissez vide pour aucune limite.`;
      return;
    }
    liste.push({ code: f.code, libelle: f.libelle || LIBELLES[f.code], prix_annuel_centimes: prix, limite, proposee: s.proposee });
  }
  enregistrement.value = true;
  try {
    await api.enregistrerFormules(liste);
    annoncer('Formules enregistrées.');
    await charger();
  } catch (e) {
    erreurFormules.value = e;
  } finally {
    enregistrement.value = false;
  }
}

/* ---------- Activation (programmer / modifier) ---------- */
const fenetre = ref(null); // 'activer' | 'annuler' | 'offrir' | 'retirer'
const occupe = ref(false);
const erreurAction = ref(null);
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const form = reactive({ date_activation: '', essai_jours: 30, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: true });

function ouvrirActivation() {
  const r = reglages.value || {};
  const premierDuMois = new Date();
  premierDuMois.setMonth(premierDuMois.getMonth() + 1, 1);
  Object.assign(form, {
    date_activation: r.date_activation || premierDuMois.toISOString().slice(0, 10),
    essai_jours: r.essai_jours ?? 30,
    nouveaux: r.nouveaux || 'essai',
    sans_abonnement: r.sans_abonnement || 'lecture_seule',
    prevenir_email: r.prevenir_email ?? true,
  });
  erreurAction.value = null;
  fenetre.value = 'activer';
}

const phraseEssai = computed(() => {
  if (!form.date_activation) return '';
  if (!Number(form.essai_jours)) return `${lesN.value} actuels devront choisir une formule dès le ${dateLongue(`${form.date_activation}T12:00:00`)}.`;
  const d = new Date(`${form.date_activation}T12:00:00`);
  d.setDate(d.getDate() + Number(form.essai_jours));
  return `${lesN.value} actuels gardent l'accès complet jusqu'au ${dateLongue(d)}.`;
});
const prixManquants = computed(() => formules.value.filter((f) => f.code !== 'gratuit' && f.prix_annuel_centimes == null).map((f) => f.libelle || LIBELLES[f.code]));

async function programmer() {
  erreurAction.value = null;
  if (!form.date_activation || form.date_activation < aujourdhui()) {
    erreurAction.value = "Choisissez une date d'activation à partir d'aujourd'hui.";
    return;
  }
  occupe.value = true;
  try {
    await api.programmerAbonnements({ ...form, essai_jours: Number(form.essai_jours) });
    fenetre.value = null;
    const avant = etatAbos.value;
    await charger();
    // Date d'aujourd'hui : les abonnements sont actifs tout de suite
    annoncer(etatAbos.value === 'actif' ? 'Abonnements activés.' : avant === 'gratuit' ? 'Activation programmée.' : 'Activation modifiée.');
  } catch (e) {
    erreurAction.value = e;
  } finally {
    occupe.value = false;
  }
}

async function rendreGratuit() {
  occupe.value = true;
  erreurAction.value = null;
  try {
    await api.rendreGratuit();
    fenetre.value = null;
    annoncer("L'application est de nouveau gratuite pour tous.");
    await charger();
  } catch (e) {
    erreurAction.value = e;
  } finally {
    occupe.value = false;
  }
}

/* ---------- Abonnement de chaque exploitant ---------- */
const cible = ref(null);
const noteOffre = ref('');
function ouvrirOffre(a, retirer = false) {
  cible.value = a;
  noteOffre.value = '';
  erreurAction.value = null;
  fenetre.value = retirer ? 'retirer' : 'offrir';
}
async function offrir() {
  occupe.value = true;
  erreurAction.value = null;
  try {
    await api.setAbonnement(cible.value.exploitant_id, {
      formule: 'gratuit', statut: 'actif', debut: aujourdhui(), fin: null, notes: noteOffre.value.trim() || null, offert: true,
    });
    fenetre.value = null;
    annoncer(`Accès offert à ${nomA(cible.value)}.`);
    abonnements.value = await api.abonnements();
  } catch (e) {
    erreurAction.value = e;
  } finally {
    occupe.value = false;
  }
}
async function retirerOffre() {
  occupe.value = true;
  erreurAction.value = null;
  try {
    await api.supprimerAbonnement(cible.value.exploitant_id);
    fenetre.value = null;
    annoncer(`Offre retirée pour ${nomA(cible.value)}.`);
    abonnements.value = await api.abonnements();
  } catch (e) {
    erreurAction.value = e;
  } finally {
    occupe.value = false;
  }
}

const nomA = (a) => a.nom || nomExploitant({ id: a.exploitant_id, email: a.email });
const STATUTS_ABO = {
  essai: ['Essai', 't-bleu'], actif: ['Actif', 't-ok'], impaye: ['Impayé', 't-alerte'], annule: ['Annulé', 't-gris'], expire: ['Expiré', 't-gris'],
};
// « Lecture seule » vient de l'accès calculé (acces), pas du statut enregistré
function statutAbo(a) {
  if (a.acces === 'lecture_seule') return ['Lecture seule', 't-erreur'];
  if (a.acces === 'bloque') return ['Bloqué', 't-erreur'];
  if (a.offert) return ['Offert', 't-info'];
  return STATUTS_ABO[a.statut] || [a.statut || '—', 't-gris'];
}
const libelleFormule = (code) => (code ? formules.value.find((f) => f.code === code)?.libelle || LIBELLES[code] || code : '—');
</script>

<template>
  <main class="bo-main">
    <h1 class="titre-page">Abonnements</h1>

    <BandeauErreur v-if="erreur" :erreur="erreur" titre="Les abonnements n'ont pas pu être chargés." />
    <p v-else-if="!reglages" class="discret">Chargement…</p>

    <template v-if="reglages">
      <section aria-label="État des abonnements" class="etat-abos" :class="carte.bord">
        <div class="texte">
          <span class="pilule grande" :class="carte.classe">{{ carte.badge }}</span>
          <h2>{{ carte.titre }}</h2>
          <p>{{ carte.texte }}</p>
        </div>
        <div class="actions">
          <button v-if="etatAbos === 'gratuit'" type="button" class="b1" @click="ouvrirActivation">Activer les abonnements…</button>
          <template v-else-if="etatAbos === 'programme'">
            <button type="button" class="b2" @click="ouvrirActivation">Modifier</button>
            <button type="button" class="b2-danger" @click="fenetre = 'annuler'; erreurAction = null">Annuler l'activation</button>
          </template>
          <button v-else type="button" class="b2" @click="fenetre = 'annuler'; erreurAction = null">Rendre l'app gratuite</button>
        </div>
      </section>

      <section aria-label="Formules" class="carte">
        <div class="entete-carte">
          <h2>Formules</h2>
          <span class="discret" style="font-size: 14px">À préparer avant l'activation. Modifiables à tout moment.</span>
        </div>
        <form novalidate @submit.prevent="enregistrerFormules">
          <div class="formules">
            <div v-for="f in formules" :key="f.code" class="formule">
              <div class="tete">
                <strong>{{ f.libelle || LIBELLES[f.code] }}</strong>
                <span v-if="badgeFormule(f.code)" class="pastille" :class="badgeFormule(f.code).classe">{{ badgeFormule(f.code).label }}</span>
              </div>
              <div>
                <label class="lab" :for="`p-${f.code}`">Prix par an</label>
                <input :id="`p-${f.code}`" v-model="saisie[f.code].prix" class="ch haut" inputmode="decimal" placeholder="[VOTRE PRIX] €" />
              </div>
              <div>
                <label class="lab" :for="`l-${f.code}`">Limite</label>
                <input
                  :id="`l-${f.code}`"
                  v-model="saisie[f.code].limite"
                  type="number"
                  min="1"
                  step="1"
                  inputmode="numeric"
                  class="ch haut"
                  placeholder="Sans limite"
                  :aria-describedby="`l-${f.code}-aide`"
                />
                <p :id="`l-${f.code}-aide`" class="aide-champ">Broutards en cours au maximum. Vide : sans limite.</p>
              </div>
              <label class="case"><input v-model="saisie[f.code].proposee" type="checkbox" /><span>Proposée aux exploitants</span></label>
            </div>
          </div>
          <p v-if="typeof erreurFormules === 'string'" class="alerte-bloc erreur" role="alert" style="margin-top: 12px">{{ erreurFormules }}</p>
          <BandeauErreur v-else-if="erreurFormules" :erreur="erreurFormules" titre="Les formules n'ont pas été enregistrées." style="margin-top: 12px" />
          <div class="actions" style="margin-top: 12px">
            <button type="submit" class="b1" :disabled="enregistrement">Enregistrer les formules</button>
          </div>
        </form>
      </section>

      <section aria-label="Abonnements des exploitants" class="carte sans-marge">
        <div style="padding: 18px 20px 10px"><h2>Exploitants</h2></div>
        <p v-if="etatAbos === 'gratuit'" class="discret" style="margin: 0; padding: 0 20px 20px">
          {{ lesN }} ont l'accès complet et gratuit. Une fois les abonnements programmés, vous verrez ici l'abonnement de chacun
          et pourrez offrir l'accès à un exploitant, par exemple un testeur.
        </p>
        <div v-else class="defile">
          <div style="min-width: 760px">
            <div class="grille-abos-entete" aria-hidden="true"><span>Exploitant</span><span>Formule</span><span>Statut</span><span>Jusqu'au</span><span>Note</span><span></span></div>
            <div v-for="a in abonnements" :key="a.exploitant_id" class="grille-abos">
              <RouterLink :to="{ name: 'exploitants', params: { id: a.exploitant_id } }" style="font-weight: 600">{{ nomA(a) }}</RouterLink>
              <span>{{ libelleFormule(a.formule) }}</span>
              <span><span class="pastille" :class="statutAbo(a)[1]">{{ statutAbo(a)[0] }}</span></span>
              <span>{{ a.offert ? 'Sans fin' : a.fin ? jjmmaaaa(a.fin) : '—' }}</span>
              <span class="discret">{{ a.notes }}</span>
              <span>
                <button v-if="a.offert" type="button" class="b2-danger" @click="ouvrirOffre(a, true)">Retirer l'offre<span class="sr-only"> : {{ nomA(a) }}</span></button>
                <button v-else type="button" class="b2" @click="ouvrirOffre(a)">Offrir l'accès<span class="sr-only"> à {{ nomA(a) }}</span></button>
              </span>
            </div>
            <p v-if="!abonnements.length" class="vide">Aucun exploitant pour l'instant.</p>
          </div>
        </div>
      </section>
    </template>

    <!-- Programmer / modifier l'activation -->
    <Dialogue :ouvert="fenetre === 'activer'" titre-id="act-titre" large @fermer="fenetre = null">
      <form novalidate style="display: flex; flex-direction: column; gap: 16px" @submit.prevent="programmer">
        <div>
          <h2 id="act-titre" style="font-size: 23px">{{ etatAbos === 'gratuit' ? 'Activer les abonnements' : "Modifier l'activation" }}</h2>
          <p class="discret" style="margin-top: 4px">Rien ne change pour les exploitants avant la date choisie.</p>
        </div>
        <div class="deux-champs">
          <div>
            <label class="lab" for="a-date">Date d'activation</label>
            <input id="a-date" v-model="form.date_activation" type="date" class="ch haut" :min="aujourdhui()" />
          </div>
          <div>
            <label class="lab" for="a-essai">Essai offert aux comptes actuels</label>
            <select id="a-essai" v-model.number="form.essai_jours" class="ch haut">
              <option :value="30">30 jours</option>
              <option :value="60">60 jours</option>
              <option :value="90">90 jours</option>
              <option :value="0">Aucun</option>
            </select>
          </div>
        </div>
        <p v-if="phraseEssai" class="discret" style="margin-top: -6px; font-size: 14px">{{ phraseEssai }}</p>
        <div>
          <label class="lab" for="a-new">Nouveaux inscrits</label>
          <select id="a-new" v-model="form.nouveaux" class="ch haut">
            <option value="essai">Essai de {{ form.essai_jours || 30 }} jours, puis formule au choix</option>
            <option value="gratuit">Formule Gratuit par défaut</option>
          </select>
        </div>
        <fieldset>
          <legend class="lab">Sans abonnement valide, l'exploitant…</legend>
          <label class="choix-radio" :class="{ choisi: form.sans_abonnement === 'lecture_seule' }">
            <input v-model="form.sans_abonnement" type="radio" name="sans" value="lecture_seule" />
            <span><strong>passe en lecture seule</strong> (conseillé)<br /><span class="discret" style="font-size: 14px">Il voit et exporte ses données, mais ne saisit plus rien.</span></span>
          </label>
          <label class="choix-radio" :class="{ choisi: form.sans_abonnement === 'bloque' }">
            <input v-model="form.sans_abonnement" type="radio" name="sans" value="bloque" />
            <span><strong>ne peut plus se connecter</strong></span>
          </label>
        </fieldset>
        <label class="case">
          <input v-model="form.prevenir_email" type="checkbox" />
          <span>Prévenir les exploitants par email<br /><span class="discret" style="font-size: 14px">Une annonce maintenant, puis un rappel 7 jours avant la fin de leur essai.</span></span>
        </label>
        <div class="alerte-bloc attention" style="display: block; font-size: 14px">
          <strong>Avant la date d'activation</strong>
          <ul style="margin: 6px 0 0; padding-left: 18px">
            <li v-if="prixManquants.length">
              {{ prixManquants.length > 1 ? 'Prix des formules' : 'Prix de la formule' }} {{ prixManquants.join(' et ') }} à renseigner
            </li>
            <li>Page Tarifs et conditions de vente à publier sur le site</li>
          </ul>
        </div>
        <p v-if="typeof erreurAction === 'string'" class="alerte-bloc erreur" role="alert">{{ erreurAction }}</p>
        <BandeauErreur v-else-if="erreurAction" :erreur="erreurAction" titre="L'activation n'a pas été enregistrée." />
        <div class="dlg-actions">
          <button type="submit" class="b1" :disabled="occupe">{{ etatAbos === 'gratuit' ? "Programmer l'activation" : 'Enregistrer' }}</button>
          <button type="button" class="b2" @click="fenetre = null">Annuler</button>
        </div>
      </form>
    </Dialogue>

    <!-- Annuler l'activation / rendre l'app gratuite -->
    <Dialogue :ouvert="fenetre === 'annuler'" titre-id="d-gratuit" @fermer="fenetre = null">
      <h2 id="d-gratuit">{{ etatAbos === 'programme' ? "Annuler l'activation ?" : "Rendre l'app gratuite ?" }}</h2>
      <ul>
        <li>Tous les exploitants retrouvent l'accès complet, immédiatement.</li>
        <li>Les formules et les abonnements déjà saisis sont conservés.</li>
      </ul>
      <BandeauErreur v-if="erreurAction" :erreur="erreurAction" titre="Le changement n'a pas été enregistré." />
      <div class="dlg-actions">
        <button type="button" class="b-danger b-grand" :disabled="occupe" @click="rendreGratuit">
          {{ etatAbos === 'programme' ? "Annuler l'activation" : "Rendre l'app gratuite" }}
        </button>
        <button type="button" class="b2 b-grand" @click="fenetre = null">Garder les abonnements</button>
      </div>
    </Dialogue>

    <!-- Offrir l'accès -->
    <Dialogue :ouvert="fenetre === 'offrir'" titre-id="d-offrir" @fermer="fenetre = null">
      <template v-if="cible">
        <h2 id="d-offrir">Offrir l'accès à {{ nomA(cible) }} ?</h2>
        <ul>
          <li>Il garde l'accès complet, sans date de fin.</li>
          <li>Vous pourrez retirer l'offre à tout moment.</li>
        </ul>
        <div>
          <label class="lab" for="o-note">Note (facultatif, visible des admins seulement)</label>
          <input id="o-note" v-model="noteOffre" class="ch haut" placeholder="Ex. : testeur depuis le début" />
        </div>
        <BandeauErreur v-if="erreurAction" :erreur="erreurAction" titre="L'accès n'a pas été offert." />
        <div class="dlg-actions">
          <button type="button" class="b1 b-grand" :disabled="occupe" @click="offrir">Offrir l'accès</button>
          <button type="button" class="b2 b-grand" @click="fenetre = null">Annuler</button>
        </div>
      </template>
    </Dialogue>

    <!-- Retirer l'offre -->
    <Dialogue :ouvert="fenetre === 'retirer'" titre-id="d-retirer" @fermer="fenetre = null">
      <template v-if="cible">
        <h2 id="d-retirer">Retirer l'offre de {{ nomA(cible) }} ?</h2>
        <p>Son abonnement est supprimé : il suit ensuite les mêmes règles que les autres exploitants.</p>
        <BandeauErreur v-if="erreurAction" :erreur="erreurAction" titre="L'offre n'a pas été retirée." />
        <div class="dlg-actions">
          <button type="button" class="b-danger b-grand" :disabled="occupe" @click="retirerOffre">Retirer l'offre</button>
          <button type="button" class="b2 b-grand" @click="fenetre = null">Annuler</button>
        </div>
      </template>
    </Dialogue>
  </main>
</template>
