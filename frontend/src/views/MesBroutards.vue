<script setup>
// Espace exploitant (/mes-broutards). Pré-rendu au build sous la forme d'un simple
// « Chargement… » : la session (navigateur) n'est lue qu'une fois la page montée.
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import { api, getToken, setToken, onSessionExpiree } from '../api.js';
import { ROUTE_CONNEXION } from '../router/routes.js';
import { acces, lectureSeule, MESSAGE_LECTURE_SEULE } from '../session.js';
import BandeauErreur from '../components/BandeauErreur.vue';
import BroutardForm from '../components/BroutardForm.vue';
import BroutardDetail from '../components/BroutardDetail.vue';
import FicheArchivee from '../components/FicheArchivee.vue';
import ListeBroutards from '../components/ListeBroutards.vue';
import BilanSortis from '../components/BilanSortis.vue';
import SortieDialog from '../components/SortieDialog.vue';
import Fenetre from '../components/Fenetre.vue';
import MereManager from '../components/MereManager.vue';
import Icone from '../components/Icone.vue';
import Logo from '../components/Logo.vue';

useHead({
  title: 'Suivi GMQ — Mes broutards',
  meta: [{ name: 'robots', content: 'noindex' }],
});

const router = useRouter();
const exploitant = ref(null); // compte connecté (null => « Chargement… »)
const broutards = ref([]); // en cours et sortis
const meres = ref([]);
const onglet = ref('cours'); // 'cours' | 'sortis'
const selection = ref(null); // numéro du broutard sélectionné
const detail = ref(null);
const error = ref(null); // { erreur: ErreurApi | texte, titre } affiché dans BandeauErreur
const config = ref({ rendement_defaut: 58, rendements: [55, 58, 60] });
const fenetre = ref(null); // 'proposition' | 'sortie' | 'supprimer' | null
const occupe = ref(false); // requête d'archivage ou de suppression en cours
const aSupprimer = ref(null);

// Sur grand écran, la fiche est à côté de la liste (voir .grid dans styles/appli.css).
// Lu au moment voulu, jamais pendant le pré-rendu (pas de window sous Node).
const grandEcran = {
  get matches() {
    return typeof window !== 'undefined' && window.matchMedia('(min-width: 861px)').matches;
  },
};

/* ---------- Listes ---------- */

const enCours = computed(() => broutards.value.filter((b) => !b.sorti));
const sortis = computed(() =>
  broutards.value
    .filter((b) => b.sorti)
    .sort((a, b) => b.sortie_date.localeCompare(a.sortie_date) || a.numero.localeCompare(b.numero))
);

// Filtres du bilan des sortis : année de sortie (la plus récente par défaut) et mère
const annees = computed(() => [...new Set(sortis.value.map((b) => b.sortie_date.slice(0, 4)))].sort().reverse());
const anneeChoisie = ref('');
const annee = computed({
  get: () =>
    anneeChoisie.value === 'toutes' || annees.value.includes(anneeChoisie.value)
      ? anneeChoisie.value
      : annees.value[0] || 'toutes',
  set: (v) => { anneeChoisie.value = v; },
});
const mereFiltre = ref('toutes');
const sortisFiltres = computed(() =>
  sortis.value.filter(
    (b) =>
      (annee.value === 'toutes' || b.sortie_date.startsWith(annee.value)) &&
      (mereFiltre.value === 'toutes' || String(b.mere_id) === mereFiltre.value)
  )
);

const listeVisible = computed(() => (onglet.value === 'cours' ? enCours.value : sortisFiltres.value));

// La fiche affichée doit appartenir à l'onglet ouvert
const ficheEnCours = computed(() => (onglet.value === 'cours' && detail.value && !detail.value.sorti ? detail.value : null));
const ficheSortie = computed(() => (onglet.value === 'sortis' && detail.value?.sorti ? detail.value : null));

/* ---------- Messages ---------- */

const notification = ref(null); // { texte, action?: { label, fn } }
let timerNotification = null;
function notifier(texte, action = null) {
  notification.value = { texte, action };
  error.value = null;
  clearTimeout(timerNotification);
  timerNotification = setTimeout(() => { notification.value = null; }, action ? 8000 : 4000);
}
// Les saisies en cours ne sont pas effacées : seul le bandeau (avec son code d'incident) s'affiche
const bandeauErreur = ref(null);
async function afficherErreur(e, titre = '') {
  error.value = { erreur: e, titre };
  // Abonnement terminé pendant la session : on passe en lecture seule
  if (e?.donnees?.acces) acces.value = e.donnees.acces;
  await nextTick();
  bandeauErreur.value?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
}
async function executer(fn, titre = '') {
  try {
    await fn();
  } catch (e) {
    afficherErreur(e, titre);
  }
}
async function agirNotification() {
  const action = notification.value?.action;
  notification.value = null;
  if (action) await executer(action.fn);
}

/* ---------- Chargement et sélection ---------- */

async function charger() {
  error.value = null;
  try {
    [broutards.value, meres.value, config.value] = await Promise.all([
      api.listBroutards('tous'),
      api.listMeres(),
      api.getConfig(),
    ]);
  } catch (e) {
    afficherErreur(e);
  }
}

async function selectionner(numero) {
  selection.value = numero;
  if (!numero) {
    detail.value = null;
    return;
  }
  try {
    detail.value = await api.getBroutard(numero);
  } catch (e) {
    afficherErreur(e);
  }
}

// Garde la sélection si elle est dans la liste affichée ; sinon, sur grand écran,
// ouvre d'office la fiche du premier broutard de la liste.
async function choisirParDefaut() {
  const liste = listeVisible.value;
  if (liste.some((b) => b.numero === selection.value)) {
    const aJour = detail.value?.numero === selection.value && detail.value.sorti === (onglet.value === 'sortis');
    if (!aJour) await selectionner(selection.value);
    return;
  }
  await selectionner(grandEcran.matches && liste.length ? liste[0].numero : null);
}

async function changerOnglet(valeur) {
  if (onglet.value === valeur) return;
  onglet.value = valeur;
  await choisirParDefaut();
}
watch([annee, mereFiltre], () => {
  if (onglet.value === 'sortis') choisirParDefaut();
});

// Sur téléphone (une seule colonne), la fiche est sous la liste : on y amène l'utilisateur
const ficheDetail = ref(null);
async function ouvrirFiche(numero) {
  await selectionner(numero);
  if (!grandEcran.matches) {
    await nextTick();
    ficheDetail.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ---------- Broutards et pesées ---------- */

async function onBroutardCree() {
  notifier('Le broutard a bien été ajouté.');
  await charger();
}

async function onPeseeChange(info) {
  await selectionner(selection.value);
  await charger(); // rafraîchit le GMQ dans la liste
  // Un poids de carcasse vient d'être saisi : on propose d'archiver le broutard
  if (info?.carcasse && ficheEnCours.value) fenetre.value = 'proposition';
}

async function onCarcasseAjoutee() {
  await selectionner(selection.value);
  await charger();
  notifier('Poids de carcasse ajouté.');
}

/* ---------- Sortie de l'élevage (archivage) ---------- */

async function archiver(donnees) {
  const numero = detail.value.numero;
  occupe.value = true;
  try {
    const resultat = await api.archiverBroutard(numero, donnees);
    fenetre.value = null;
    anneeChoisie.value = donnees.date.slice(0, 4); // le bilan montrera l'année de cette sortie
    await charger();
    await choisirParDefaut();
    notifier(`${numero} est archivé, dans « Sortis ».`, {
      label: 'Annuler',
      fn: async () => {
        await api.restaurerBroutard(numero);
        // Le poids saisi à l'archivage (carcasse ou vente) est retiré lui aussi
        if (resultat.pesee_ajoutee_id) await api.deletePesee(resultat.pesee_ajoutee_id);
        onglet.value = 'cours';
        await charger();
        await selectionner(numero);
        notifier(`${numero} est de nouveau en cours.`);
      },
    });
  } catch (e) {
    fenetre.value = null;
    afficherErreur(e, "Le broutard n'a pas été archivé.");
  } finally {
    occupe.value = false;
  }
}

async function restaurer() {
  const b = detail.value;
  await executer(async () => {
    await api.restaurerBroutard(b.numero);
    onglet.value = 'cours';
    await charger();
    await selectionner(b.numero);
    notifier(`${b.numero} est de retour dans les en cours.`, {
      label: 'Annuler',
      fn: async () => {
        await api.archiverBroutard(b.numero, { motif: b.sortie_motif, date: b.sortie_date, cause: b.sortie_cause });
        onglet.value = 'sortis';
        anneeChoisie.value = b.sortie_date.slice(0, 4);
        await charger();
        await selectionner(b.numero);
        notifier(`${b.numero} est de nouveau archivé.`);
      },
    });
  });
}

/* ---------- Suppression définitive ---------- */

function demanderSuppression(numero) {
  aSupprimer.value = broutards.value.find((b) => b.numero === numero) || null;
  if (aSupprimer.value) fenetre.value = 'supprimer';
}

const texteSuppression = computed(() => {
  const b = aSupprimer.value;
  if (!b) return '';
  const pesees = b.nb_pesees > 1 ? `Ses ${b.nb_pesees} pesées seront effacées` : b.nb_pesees === 1 ? 'Sa pesée sera effacée' : 'Sa fiche sera effacée';
  return `${pesees}${b.sorti ? ' et il disparaîtra de vos bilans' : ''}. Cela ne peut pas être annulé.`;
});

async function confirmerSuppression() {
  const numero = aSupprimer.value.numero;
  occupe.value = true;
  try {
    await api.deleteBroutard(numero);
    fenetre.value = null;
    if (selection.value === numero) await selectionner(null);
    await charger();
    await choisirParDefaut();
    notifier(`${numero} a été supprimé.`);
  } catch (e) {
    fenetre.value = null;
    afficherErreur(e, "Le broutard n'a pas été supprimé.");
  } finally {
    occupe.value = false;
  }
}

/* ---------- Session ---------- */

function reinitialiser() {
  exploitant.value = null;
  broutards.value = [];
  meres.value = [];
  onglet.value = 'cours';
  selection.value = null;
  detail.value = null;
  error.value = null;
  fenetre.value = null;
  notification.value = null;
  anneeChoisie.value = '';
  mereFiltre.value = 'toutes';
  acces.value = 'complet';
}

async function demarrer() {
  await charger();
  await choisirParDefaut();
}

function deconnecter() {
  setToken(null);
  reinitialiser();
  router.push('/');
}

// Jeton refusé par le serveur (session expirée) : api.js l'a déjà effacé
onSessionExpiree(() => {
  reinitialiser();
  router.replace(ROUTE_CONNEXION);
});
onUnmounted(() => onSessionExpiree(() => {}));

onMounted(async () => {
  // Sans jeton, App.vue (ou la garde du routeur) renvoie vers /connexion
  if (!getToken()) return;
  try {
    exploitant.value = await api.me();
    acces.value = exploitant.value.acces || 'complet';
    await demarrer();
  } catch {
    // Session illisible (serveur injoignable…) : retour au formulaire de connexion
    if (getToken()) {
      setToken(null);
      reinitialiser();
      router.replace(ROUTE_CONNEXION);
    }
  }
});
</script>

<template>
  <div class="appli">
    <div v-if="!exploitant" class="container"><p class="aide">Chargement…</p></div>
    <div v-else class="container">
      <div class="barre-app">
        <Logo />
        <div class="barre-compte">
          <span class="nom-compte"><Icone nom="utilisateur" /> {{ exploitant.nom || exploitant.email }}</span>
          <button class="ghost" @click="deconnecter"><Icone nom="sortie" /> Se déconnecter</button>
        </div>
      </div>

      <header class="intro">
        <h1>Mes broutards</h1>
        <p class="sous-titre">
          Ajoutez vos animaux, notez leurs pesées, et voyez tout de suite s'ils grossissent bien.
        </p>
      </header>

      <p v-if="lectureSeule" class="bandeau info" role="status">
        <Icone nom="cadenas" />
        <span>
          <strong>Lecture seule</strong> {{ MESSAGE_LECTURE_SEULE }}
          <RouterLink class="lien-formules" to="/tarifs">Voir les formules</RouterLink>
        </span>
      </p>

      <div ref="bandeauErreur">
        <BandeauErreur v-if="error" :erreur="error.erreur" :titre="error.titre" />
      </div>

      <div class="onglets" role="group" aria-label="Afficher les broutards">
        <button :aria-pressed="onglet === 'cours'" @click="changerOnglet('cours')">En cours ({{ enCours.length }})</button>
        <button :aria-pressed="onglet === 'sortis'" @click="changerOnglet('sortis')">Sortis ({{ sortis.length }})</button>
      </div>

      <BilanSortis
        v-if="onglet === 'sortis' && sortis.length"
        v-model:annee="annee"
        v-model:mere="mereFiltre"
        :broutards="sortisFiltres"
        :annees="annees"
        :meres="meres"
      />

      <div class="grid">
        <div>
          <div class="card">
            <template v-if="onglet === 'cours'">
              <h2>Broutards en cours ({{ enCours.length }})</h2>
              <p class="aide">Touchez un broutard pour voir ses pesées ou en ajouter une.</p>
              <p v-if="!enCours.length" class="empty">
                <Icone nom="liste" class="icone-vide" />
                Vous n'avez aucun broutard en cours.<br />
                Ajoutez-en un avec le formulaire « Ajouter un broutard » juste en dessous.
              </p>
            </template>
            <template v-else>
              <h2>Broutards sortis ({{ sortisFiltres.length }})</h2>
              <p class="aide">Touchez un broutard pour revoir sa fiche.</p>
              <p v-if="!sortis.length" class="empty">
                <Icone nom="archive" class="icone-vide" />
                Aucun broutard sorti pour l'instant.<br />
                Quand un animal part à l'abattoir, est vendu ou meurt, archivez-le depuis sa fiche.
              </p>
              <p v-else-if="!sortisFiltres.length" class="empty">Aucun broutard sorti pour ces filtres.</p>
            </template>

            <ListeBroutards
              v-if="listeVisible.length"
              :items="listeVisible"
              :selection="selection"
              :mode="onglet"
              @ouvrir="ouvrirFiche"
            />
          </div>

          <template v-if="onglet === 'cours'">
            <BroutardForm
              :meres="meres"
              :rendements="config.rendements"
              :rendement-defaut="config.rendement_defaut"
              @cree="onBroutardCree"
              @erreur="afficherErreur"
            />
            <MereManager :meres="meres" @change="charger" @erreur="afficherErreur" />
          </template>
        </div>

        <div ref="ficheDetail">
          <BroutardDetail
            v-if="onglet === 'cours'"
            :broutard="ficheEnCours"
            @change="onPeseeChange"
            @archiver="fenetre = 'sortie'"
            @supprimer="demanderSuppression"
            @erreur="afficherErreur"
          />
          <FicheArchivee
            v-else
            :broutard="ficheSortie"
            @change="onCarcasseAjoutee"
            @restaurer="restaurer"
            @supprimer="demanderSuppression"
            @erreur="afficherErreur"
          />
        </div>
      </div>

      <SortieDialog
        :ouvert="fenetre === 'proposition' || fenetre === 'sortie'"
        :mode="fenetre === 'proposition' ? 'proposition' : 'formulaire'"
        :broutard="ficheEnCours"
        :occupe="occupe"
        @fermer="fenetre = null"
        @archiver="archiver"
      />

      <Fenetre :ouvert="fenetre === 'supprimer' && !!aSupprimer" titre-id="suppression-titre" @fermer="fenetre = null">
        <template v-if="aSupprimer">
          <h2 id="suppression-titre">Supprimer {{ aSupprimer.numero }} définitivement ?</h2>
          <p>{{ texteSuppression }}</p>
          <p v-if="aSupprimer.sorti" class="aide">
            Archivé, il ne gêne pas : il reste hors de la liste des broutards en cours et compte dans vos bilans.
          </p>
          <div class="fenetre-actions">
            <button class="bouton-danger" :disabled="occupe" @click="confirmerSuppression">
              <Icone nom="corbeille" /> Supprimer définitivement
            </button>
            <button class="ghost" @click="fenetre = null">Garder {{ aSupprimer.numero }}</button>
          </div>
        </template>
      </Fenetre>

      <div class="zone-notification" role="status" aria-live="polite">
        <div v-if="notification" class="notification">
          <span>{{ notification.texte }}</span>
          <button v-if="notification.action" class="notification-action" @click="agirNotification">
            {{ notification.action.label }}
          </button>
          <button v-else class="notification-fermer" aria-label="Fermer le message" @click="notification = null">×</button>
        </div>
      </div>
    </div>
  </div>
</template>
