<script setup>
// Inscription en attente : valider (email « Votre compte GMQ est prêt ») ou refuser avec un motif
// (le compte est supprimé et l'exploitant prévenu par email).
import { ref, computed } from 'vue';
import { api } from '../api.js';
import { annoncer } from '../etat.js';
import { relatif, depuis, nomExploitant } from '../format.js';
import Dialogue from './Dialogue.vue';
import BandeauErreur from '../../components/BandeauErreur.vue';

const props = defineProps({ exploitant: { type: Object, required: true } });
const emit = defineEmits(['change']);
const e = computed(() => props.exploitant);
const nom = computed(() => nomExploitant(e.value));

const fenetre = ref(null); // 'valider' | 'refuser'
const occupe = ref(false);
const erreurAction = ref(null);
const MOTIFS_REFUS = ["Activité sans lien avec l'élevage", 'Inscription en double', 'Adresse email invalide', 'Autre'];
const motif = ref(MOTIFS_REFUS[0]);
const precision = ref('');

function ouvrir(nomFenetre) {
  erreurAction.value = null;
  motif.value = MOTIFS_REFUS[0];
  precision.value = '';
  fenetre.value = nomFenetre;
}

async function valider() {
  occupe.value = true;
  erreurAction.value = null;
  try {
    const fiche = await api.valider(e.value.id);
    fenetre.value = null;
    annoncer(`Compte de ${nom.value} validé. Un email lui a été envoyé.`);
    emit('change', { exploitant: fiche });
  } catch (err) {
    erreurAction.value = err;
  } finally {
    occupe.value = false;
  }
}

async function refuser() {
  if (motif.value === 'Autre' && !precision.value.trim()) {
    erreurAction.value = "Précisez le motif : il est envoyé à l'exploitant.";
    return;
  }
  occupe.value = true;
  erreurAction.value = null;
  try {
    const texte = [motif.value === 'Autre' ? '' : motif.value, precision.value.trim()].filter(Boolean).join(' : ');
    await api.refuser(e.value.id, texte);
    fenetre.value = null;
    annoncer(`Inscription de ${nom.value} refusée.`);
    emit('change', { supprime: true });
  } catch (err) {
    erreurAction.value = err;
  } finally {
    occupe.value = false;
  }
}
</script>

<template>
  <div class="colonnes">
    <section class="carte" style="flex: 1 1 460px; padding: 24px">
      <div class="fiche-tete">
        <h1>{{ nom }}</h1>
        <span class="pilule grande t-alerte">À valider</span>
      </div>
      <p class="fiche-sous" style="margin-bottom: 18px">
        <template v-if="e.cree_le">Inscription : {{ relatif(e.cree_le).toLowerCase() }} · en attente depuis {{ depuis(e.cree_le) }}</template>
        <template v-else>Inscription en attente de validation</template>
      </p>
      <dl class="dl-valider">
        <div><dt>Nom de l'exploitation</dt><dd>{{ e.nom || 'Non renseigné' }}</dd></div>
        <div><dt>Email</dt><dd>{{ e.email }}</dd></div>
        <div><dt>Inscription depuis</dt><dd>{{ e.derniere_connexion_appareil || 'Appareil inconnu' }}</dd></div>
        <div><dt>Données saisies</dt><dd>Aucune (accès bloqué en attendant)</dd></div>
      </dl>
      <p class="note-gris" style="margin: 4px 0 18px">
        En attendant, l'exploitant voit « Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt. »
      </p>
      <div class="actions" style="gap: 10px">
        <button type="button" class="b1 b-grand" @click="ouvrir('valider')">Valider le compte</button>
        <button type="button" class="b2-danger b-grand" @click="ouvrir('refuser')">Refuser l'inscription</button>
      </div>
      <p class="petit discret" style="margin: 12px 0 0">Refuser supprime le compte et prévient l'exploitant par email, avec le motif choisi.</p>
    </section>

    <section aria-label="Email envoyé à la validation" class="carte" style="flex: 1 1 320px">
      <div class="petit discret" style="font-weight: 600; margin-bottom: 10px">Email envoyé à la validation</div>
      <div class="email-apercu">
        <div class="tete">À : {{ e.email }}<br />Objet : <strong>Votre compte GMQ est prêt</strong></div>
        <div class="corps">
          <p>Bonjour,</p>
          <p>Votre compte GMQ est validé. Vous pouvez suivre la croissance de vos broutards dès maintenant.</p>
          <span class="bouton" aria-hidden="true">Se connecter</span>
          <p class="discret">Une question ? Répondez simplement à cet email.</p>
        </div>
      </div>
    </section>
  </div>

  <Dialogue :ouvert="fenetre === 'valider'" titre-id="d-valider" @fermer="fenetre = null">
    <h2 id="d-valider">Valider le compte de {{ nom }} ?</h2>
    <p>Il pourra se connecter tout de suite. Un email « Votre compte GMQ est prêt » est envoyé à <strong style="overflow-wrap: anywhere">{{ e.email }}</strong>.</p>
    <BandeauErreur v-if="erreurAction" :erreur="erreurAction" titre="Le compte n'a pas été validé." />
    <div class="dlg-actions">
      <button type="button" class="b1 b-grand" :disabled="occupe" @click="valider">Valider le compte</button>
      <button type="button" class="b2 b-grand" @click="fenetre = null">Annuler</button>
    </div>
  </Dialogue>

  <Dialogue :ouvert="fenetre === 'refuser'" titre-id="d-refus" @fermer="fenetre = null">
    <h2 id="d-refus">Refuser l'inscription de {{ nom }} ?</h2>
    <ul>
      <li>Le compte est supprimé.</li>
      <li>Un email prévient l'exploitant, avec le motif ci-dessous.</li>
    </ul>
    <div>
      <label class="lab" for="r-motif">Motif</label>
      <select id="r-motif" v-model="motif" class="ch haut">
        <option v-for="m in MOTIFS_REFUS" :key="m">{{ m }}</option>
      </select>
    </div>
    <div>
      <label class="lab" for="r-note">{{ motif === 'Autre' ? 'Motif à envoyer' : 'Précision (facultatif, envoyée dans l\'email)' }}</label>
      <input id="r-note" v-model="precision" class="ch haut" />
    </div>
    <p v-if="typeof erreurAction === 'string'" class="alerte-bloc erreur" role="alert">{{ erreurAction }}</p>
    <BandeauErreur v-else-if="erreurAction" :erreur="erreurAction" titre="L'inscription n'a pas été refusée." />
    <div class="dlg-actions">
      <button type="button" class="b-danger b-grand" :disabled="occupe" @click="refuser">Refuser l'inscription</button>
      <button type="button" class="b2 b-grand" @click="fenetre = null">Annuler</button>
    </div>
  </Dialogue>
</template>
