<script setup>
// Logs : filtres (niveau, période, type, exploitant, code d'incident), liste, détail de l'entrée
// choisie (trace, entrées de la même requête). Les filtres sont gardés dans l'adresse (#/logs?code=…).
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api.js';
import { annoncer } from '../etat.js';
import { nombre, heureSec, heureMs, jjmm, heure, NIVEAUX, TYPES_LOG } from '../format.js';
import BandeauErreur from '../../components/BandeauErreur.vue';
import Icone from '../../components/Icone.vue';

const LIMITE = 100;
const route = useRoute();
const router = useRouter();

const q0 = route.query;
const filtres = reactive({
  niveau: ['erreur', 'alerte', 'info'].includes(q0.niveau) ? q0.niveau : '',
  periode: ['24h', '7j', '30j'].includes(q0.periode) ? q0.periode : '24h',
  type: Object.keys(TYPES_LOG).includes(q0.type) ? q0.type : '',
  q: typeof q0.q === 'string' ? q0.q : '',
  code: typeof q0.code === 'string' ? q0.code : '',
  exploitant_id: typeof q0.exploitant_id === 'string' ? q0.exploitant_id : '',
});
// Une recherche par code porte sur toute la période de conservation
if (filtres.code && !q0.periode) filtres.periode = '30j';

const donnees = ref(null); // { items, stats, compteurs }
const items = ref([]);
const encore = ref(false);
const erreur = ref(null);
const choisi = ref(q0.id ? String(q0.id) : null);
const detail = ref(null);
const erreurDetail = ref(null);
const panneau = ref(null);

const parametres = () => ({
  niveau: filtres.niveau,
  type: filtres.type,
  periode: filtres.periode,
  exploitant_id: filtres.exploitant_id,
  q: filtres.q.trim(),
  code: filtres.code.trim().toUpperCase(),
  limite: LIMITE,
});

async function charger() {
  erreur.value = null;
  try {
    const r = await api.logs(parametres());
    donnees.value = r;
    items.value = r.items || [];
    encore.value = items.value.length >= LIMITE;
    // Recherche par code : on ouvre directement l'entrée trouvée
    const cibleCode = filtres.code.trim().toUpperCase();
    // (de préférence l'erreur plutôt que l'entrée « requête » qui porte le même code)
    const memeCode = cibleCode ? items.value.filter((l) => l.code?.includes(cibleCode)) : [];
    const trouve = memeCode.find((l) => l.niveau !== 'info') || memeCode[0];
    if (trouve) await choisir(trouve.id, false);
    else if (choisi.value && !detail.value) await ouvrirDetail(choisi.value); // entrée donnée par l'adresse
    else if (!items.value.some((l) => String(l.id) === choisi.value)) {
      if (items.value.length) await choisir(items.value[0].id, false);
      else { choisi.value = null; detail.value = null; }
    }
  } catch (e) {
    erreur.value = e;
  }
}

async function chargerPlus() {
  const dernier = items.value[items.value.length - 1];
  if (!dernier) return;
  try {
    const r = await api.logs({ ...parametres(), avant: dernier.id });
    items.value = [...items.value, ...(r.items || [])];
    encore.value = (r.items || []).length >= LIMITE;
  } catch (e) {
    erreur.value = e;
  }
}

async function ouvrirDetail(id) {
  erreurDetail.value = null;
  try {
    detail.value = await api.log(id);
  } catch (e) {
    detail.value = null;
    erreurDetail.value = e;
  }
}

async function choisir(id, defiler = true) {
  choisi.value = String(id);
  await ouvrirDetail(id);
  if (defiler && window.matchMedia('(max-width: 960px)').matches) {
    await nextTick();
    panneau.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// Adresse = filtres (lien partageable, retour arrière)
function synchroniserAdresse() {
  const query = {};
  for (const [k, v] of Object.entries(filtres)) if (v && !(k === 'periode' && v === '24h')) query[k] = v;
  if (choisi.value) query.id = choisi.value;
  router.replace({ query });
}

let minuteur = null;
watch(() => [filtres.niveau, filtres.periode, filtres.type, filtres.exploitant_id], () => { charger(); synchroniserAdresse(); });
watch(() => [filtres.q, filtres.code], () => {
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { charger(); synchroniserAdresse(); }, 300);
});
watch(choisi, synchroniserAdresse);
onMounted(charger);

const compteurs = computed(() => donnees.value?.compteurs || {});
const NIVEAUX_FILTRE = [['', 'Tout', 'tout'], ['erreur', 'Erreurs', 'erreur'], ['alerte', 'Alertes', 'alerte'], ['info', 'Infos', 'info']];
const LIBELLE_PERIODE = { '24h': "Aujourd'hui", '7j': '7 derniers jours', '30j': '30 derniers jours' };
const resume = computed(() => {
  const s = donnees.value?.stats;
  if (!s) return '';
  const erreurs = s.erreurs_serveur ?? 0;
  return `${LIBELLE_PERIODE[filtres.periode]} : ${nombre(s.requetes)} requêtes · ${nombre(erreurs)} erreur${erreurs > 1 ? 's' : ''} serveur${
    s.p95_ms != null ? ` · réponse en ${nombre(s.p95_ms)} ms (95 % des requêtes)` : ''
  }`;
});

const largeHeure = computed(() => filtres.periode !== '24h');
const quand = (ts) => (largeHeure.value ? `${jjmm(ts)} ${heure(ts)}` : heureSec(ts));
const statutTexte = (l) => (l.statut ? String(l.statut) : '—');
const duree = (l) => (l.duree_ms != null ? `${nombre(l.duree_ms)} ms` : '—');
const routeTexte = (d) => [d.methode, d.route].filter(Boolean).join(' ') || '—';
const lies = computed(() => (detail.value?.lies || []).map((l) =>
  typeof l === 'string' ? l : `${heureMs(l.ts)}  ${(l.niveau || '').padEnd(6, ' ')}  ${l.titre || l.message || ''}`
));

async function copierCode() {
  try {
    await navigator.clipboard.writeText(detail.value.code);
    annoncer(`Code ${detail.value.code} copié.`);
  } catch { /* presse-papiers indisponible : le code reste sélectionnable */ }
}
</script>

<template>
  <main class="bo-main" style="gap: 16px">
    <div>
      <h1 class="titre-page">Logs</h1>
      <p class="sous-titre-page">{{ resume || ' ' }}</p>
    </div>

    <div class="filtres">
      <div role="group" aria-label="Niveau" class="puces">
        <button
          v-for="[v, label, cle] in NIVEAUX_FILTRE"
          :key="cle"
          type="button"
          class="puce"
          :aria-pressed="filtres.niveau === v"
          @click="filtres.niveau = v"
        >
          {{ label }} <span class="nb">{{ nombre(compteurs[cle] ?? 0) }}</span>
        </button>
      </div>
      <select v-model="filtres.periode" class="ch" aria-label="Période">
        <option value="24h">Aujourd'hui</option>
        <option value="7j">7 derniers jours</option>
        <option value="30j">30 derniers jours</option>
      </select>
      <select v-model="filtres.type" class="ch" aria-label="Type">
        <option value="">Tous les types</option>
        <option value="requete">Requêtes</option>
        <option value="serveur">Erreurs serveur</option>
        <option value="evenement">Événements</option>
        <option value="navigateur">Navigateur</option>
      </select>
      <input v-model="filtres.q" class="ch" type="search" aria-label="Exploitant" placeholder="Exploitant" style="flex: 1 1 140px" />
      <input
        v-model="filtres.code"
        class="ch mono"
        type="search"
        aria-label="Code d'incident"
        placeholder="Code d'incident, ex. K7F2-9Q"
        autocapitalize="characters"
        spellcheck="false"
        style="flex: 1 1 200px"
      />
      <button v-if="filtres.exploitant_id" type="button" class="puce" aria-pressed="true" @click="filtres.exploitant_id = ''">
        Exploitant n° {{ filtres.exploitant_id }} <span aria-hidden="true">×</span><span class="sr-only">(retirer ce filtre)</span>
      </button>
    </div>

    <BandeauErreur v-if="erreur" :erreur="erreur" titre="Les logs n'ont pas pu être chargés." />

    <div class="logs-zone">
      <section aria-label="Événements" class="carte sans-marge logs-liste" style="border-radius: 14px">
        <div class="defile">
          <div class="logs-grille">
            <div class="ligne-log-entete" :class="{ 'large-heure': largeHeure }" aria-hidden="true">
              <span>Heure</span><span>Niveau</span><span>Type</span><span>Événement</span><span>Statut</span><span>Exploitant</span><span>Code</span>
            </div>
            <button
              v-for="l in items"
              :key="l.id"
              type="button"
              class="ligne-log"
              :class="{ 'large-heure': largeHeure }"
              :aria-pressed="String(l.id) === choisi"
              @click="choisir(l.id)"
            >
              <span class="mono">{{ quand(l.ts) }}</span>
              <span><span class="pastille" :class="NIVEAUX[l.niveau]?.classe">{{ NIVEAUX[l.niveau]?.label || l.niveau }}</span></span>
              <span class="discret">{{ TYPES_LOG[l.type] || l.type }}</span>
              <span class="coupe">{{ l.titre }}</span>
              <span class="mono">{{ statutTexte(l) }}</span>
              <span class="coupe">{{ l.exploitant?.nom || '—' }}</span>
              <span class="mono discret" style="font-size: 13px">{{ l.code }}</span>
            </button>
            <p v-if="donnees && !items.length" class="vide">Aucun événement pour ces filtres.</p>
            <p v-if="!donnees && !erreur" class="vide">Chargement…</p>
          </div>
        </div>
        <div v-if="encore" class="plus"><button type="button" class="b2" @click="chargerPlus">Afficher les plus anciens</button></div>
      </section>

      <aside v-if="detail || erreurDetail" ref="panneau" aria-label="Détail de l'événement" class="logs-detail">
        <BandeauErreur v-if="erreurDetail" :erreur="erreurDetail" titre="Le détail n'a pas pu être chargé." />
        <template v-else>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <span class="pastille" :class="NIVEAUX[detail.niveau]?.classe">{{ NIVEAUX[detail.niveau]?.label || detail.niveau }}</span>
            <span class="discret" style="font-size: 14px">{{ TYPES_LOG[detail.type] || detail.type }} · {{ jjmm(detail.ts) }} {{ heureSec(detail.ts) }}</span>
          </div>
          <h2>{{ detail.titre }}</h2>
          <dl class="dl-2">
            <div>
              <dt>Exploitant</dt>
              <dd>
                <RouterLink v-if="detail.exploitant" :to="{ name: 'exploitants', params: { id: detail.exploitant.id } }" style="font-weight: 600">
                  {{ detail.exploitant.nom || `Exploitant n° ${detail.exploitant.id}` }}
                </RouterLink>
                <template v-else>—</template>
              </dd>
            </div>
            <div><dt>Code d'incident</dt><dd class="mono">{{ detail.code || '—' }}</dd></div>
            <div><dt>Route ou page</dt><dd class="mono">{{ routeTexte(detail) }}</dd></div>
            <div><dt>Statut · durée</dt><dd>{{ statutTexte(detail) }} · {{ duree(detail) }}</dd></div>
          </dl>
          <p v-if="detail.message" class="message-log">{{ detail.message }}</p>
          <template v-if="detail.trace">
            <div class="titre-bloc">Trace</div>
            <pre class="trace mono" tabindex="0" aria-label="Trace de l'erreur">{{ detail.trace }}</pre>
          </template>
          <template v-if="lies.length">
            <div class="titre-bloc">Même requête</div>
            <ol class="lies">
              <li v-for="(l, i) in lies" :key="i" class="mono">{{ l }}</li>
            </ol>
          </template>
          <div class="actions">
            <RouterLink v-if="detail.exploitant" class="b1" :to="{ name: 'exploitants', params: { id: detail.exploitant.id } }">
              Ouvrir la fiche de l'exploitant
            </RouterLink>
            <button v-if="detail.code" type="button" class="b2" @click="copierCode">Copier le code</button>
          </div>
          <p class="journalise"><Icone nom="cadenas" />Votre consultation est inscrite au journal d'audit.</p>
        </template>
      </aside>
    </div>
    <p class="pied-note">
      Conservation : requêtes 30 jours, erreurs 90 jours. Jamais enregistrés : contenus des requêtes, mots de passe, jetons. Adresses IP tronquées.
    </p>
  </main>
</template>
