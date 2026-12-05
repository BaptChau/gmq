<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { api } from '../api.js';
import { nombre, relatif, quandA, taille, maintenantLong, PERIODES, PERIODE_COURTE, STATUTS, nomExploitant } from '../format.js';
import BandeauErreur from '../../components/BandeauErreur.vue';

const periode = ref('7j');
const tdb = ref(null);
const erreur = ref(null);
const maintenant = ref(maintenantLong());

async function charger() {
  erreur.value = null;
  try {
    tdb.value = await api.tableauDeBord(periode.value);
    maintenant.value = maintenantLong();
  } catch (e) {
    erreur.value = e;
  }
}
watch(periode, charger);
onMounted(charger);

const court = computed(() => PERIODE_COURTE[periode.value]);
const surPeriode = computed(() => ({ '24h': "aujourd'hui", '7j': 'cette semaine', '30j': 'sur 30 jours' })[periode.value]);
const precedente = computed(() => ({ '24h': 'la veille', '7j': 'la semaine précédente', '30j': 'les 30 jours précédents' })[periode.value]);

// Tuiles « santé » : vert, orange (à surveiller) ou rouge
const sante = computed(() => {
  const s = tdb.value?.sante;
  if (!s) return [];
  const apiOk = s.api === 'ok' || s.api === true;
  const sauvegarde = s.derniere_sauvegarde;
  const ageSauvegarde = sauvegarde ? (Date.now() - new Date(sauvegarde.date)) / 3600000 : null;
  const disque = s.disque_pct;
  return [
    {
      niveau: apiOk ? 'ok' : 'erreur',
      titre: apiOk ? 'API en ligne' : 'API en erreur',
      detail: `/health ${apiOk ? 'OK' : 'en erreur'}${s.p95_ms != null ? ` · p95 ${nombre(s.p95_ms)} ms` : ''}`,
    },
    sauvegarde
      ? {
          niveau: ageSauvegarde > 48 ? 'erreur' : ageSauvegarde > 26 ? 'alerte' : 'ok',
          titre: ageSauvegarde > 26 ? 'Sauvegarde ancienne' : 'Sauvegarde faite',
          detail: `${quandA(sauvegarde.date)}${sauvegarde.taille_octets != null ? ` · ${taille(sauvegarde.taille_octets)}` : ''}`,
        }
      : { niveau: 'alerte', titre: 'Aucune sauvegarde', detail: 'Lancez npm run sauvegarde sur le serveur' },
    {
      niveau: disque == null ? 'ok' : disque >= 90 ? 'erreur' : disque >= 75 ? 'alerte' : 'ok',
      titre: disque == null ? 'Disque' : `Disque à ${disque} %`,
      detail: `Logs : ${s.logs?.jours_conservation ?? '—'} jours${s.logs?.taille_octets != null ? ` · ${taille(s.logs.taille_octets)}` : ''}`,
    },
  ];
});

const TRAITER = {
  erreurs: { label: 'Erreur', classe: 't-erreur', lien: 'Logs' },
  compte: { label: 'Compte', classe: 't-alerte', lien: 'Valider' },
  connexions_echouees: { label: 'Alerte', classe: 't-alerte', lien: 'Logs' },
};
function cible(t) {
  if (t.type === 'compte' && t.exploitant_id) return { name: 'exploitants', params: { id: t.exploitant_id } };
  if (t.code) return { name: 'logs', query: { code: t.code } };
  if (t.type === 'connexions_echouees') return { name: 'logs', query: { niveau: 'alerte', type: 'evenement' } };
  return { name: 'logs', query: { niveau: 'erreur', ...(t.exploitant_id ? { exploitant_id: t.exploitant_id } : {}) } };
}

const ecartPesees = computed(() => {
  const c = tdb.value?.chiffres;
  if (!c || c.pesees_periode_precedente == null) return null;
  return c.pesees - c.pesees_periode_precedente;
});
</script>

<template>
  <main class="bo-main">
    <div class="entete-page">
      <div>
        <h1 class="titre-page">Tableau de bord</h1>
        <p class="sous-titre-page">{{ maintenant }}</p>
      </div>
      <label style="display: flex; align-items: center; gap: 8px; font-weight: 600">
        Période
        <select v-model="periode" class="ch">
          <option v-for="[v, l] in PERIODES" :key="v" :value="v">{{ l }}</option>
        </select>
      </label>
    </div>

    <BandeauErreur v-if="erreur" :erreur="erreur" titre="Le tableau de bord n'a pas pu être chargé." />
    <p v-else-if="!tdb" class="discret">Chargement…</p>

    <template v-if="tdb">
      <section aria-label="Santé du service" class="grille-tuiles">
        <div v-for="s in sante" :key="s.titre" class="sante">
          <span class="point" :class="s.niveau" aria-hidden="true"></span>
          <div>
            <div class="titre">{{ s.titre }}</div>
            <div class="detail">{{ s.detail }}</div>
          </div>
        </div>
      </section>

      <section aria-label="Chiffres clés" class="grille-tuiles">
        <div class="chiffre">
          <div class="lib">Exploitants actifs ({{ court }})</div>
          <div class="val">{{ nombre(tdb.chiffres.exploitants_actifs) }} <small>sur {{ nombre(tdb.chiffres.exploitants_total) }}</small></div>
        </div>
        <div class="chiffre">
          <div class="lib">Pesées saisies ({{ court }})</div>
          <div class="val">{{ nombre(tdb.chiffres.pesees) }}</div>
          <div v-if="ecartPesees !== null" class="sous" :class="{ hausse: ecartPesees > 0 }">
            {{ ecartPesees > 0 ? '+' : '' }}{{ nombre(ecartPesees) }} sur {{ precedente }}
          </div>
        </div>
        <div class="chiffre">
          <div class="lib">Broutards en cours</div>
          <div class="val">{{ nombre(tdb.chiffres.broutards_en_cours) }}</div>
          <div class="sous">{{ nombre(tdb.chiffres.archivages) }} archivé{{ tdb.chiffres.archivages > 1 ? 's' : '' }} {{ surPeriode }}</div>
        </div>
        <div class="chiffre" :class="{ rouge: tdb.chiffres.erreurs_serveur_24h > 0 }">
          <div class="lib">Erreurs serveur (24 h)</div>
          <div class="val">{{ nombre(tdb.chiffres.erreurs_serveur_24h) }}</div>
          <RouterLink :to="{ name: 'logs', query: { niveau: 'erreur', periode: '24h' } }">Voir dans les logs</RouterLink>
        </div>
      </section>

      <div class="colonnes">
        <section class="carte">
          <h2 style="margin-bottom: 12px">À traiter</h2>
          <ul v-if="tdb.a_traiter?.length" class="a-traiter">
            <li v-for="(t, i) in tdb.a_traiter" :key="i">
              <span class="pastille" :class="TRAITER[t.type]?.classe || 't-alerte'">{{ TRAITER[t.type]?.label || 'Alerte' }}</span>
              <div class="quoi">
                <div>{{ t.titre }}</div>
                <div v-if="t.detail">{{ t.detail }}</div>
              </div>
              <RouterLink :to="cible(t)">{{ TRAITER[t.type]?.lien || 'Voir' }}<span class="sr-only"> : {{ t.titre }}</span></RouterLink>
            </li>
          </ul>
          <p v-else class="discret" style="margin: 0">Rien à traiter pour l'instant.</p>
        </section>

        <section class="carte">
          <h2 style="margin-bottom: 12px">Cette semaine</h2>
          <div class="cases-2">
            <div class="case-chiffre"><div class="lib">Inscriptions</div><div class="val">{{ nombre(tdb.semaine.inscriptions) }}</div></div>
            <div class="case-chiffre"><div class="lib">Broutards créés</div><div class="val">{{ nombre(tdb.semaine.broutards_crees) }}</div></div>
            <div class="case-chiffre">
              <div class="lib">Archivages</div>
              <div class="val">{{ nombre((tdb.semaine.archivages?.abattoir || 0) + (tdb.semaine.archivages?.vendu || 0) + (tdb.semaine.archivages?.mort || 0)) }}</div>
              <div class="sous">{{ tdb.semaine.archivages?.abattoir || 0 }} abattoir · {{ tdb.semaine.archivages?.vendu || 0 }} vendu · {{ tdb.semaine.archivages?.mort || 0 }} mort</div>
            </div>
            <div class="case-chiffre"><div class="lib">Erreurs navigateur</div><div class="val">{{ nombre(tdb.semaine.erreurs_navigateur) }}</div></div>
          </div>
        </section>
      </div>

      <section class="carte">
        <div class="entete-carte" style="margin-bottom: 8px">
          <h2>Exploitants</h2>
          <RouterLink :to="{ name: 'exploitants' }" style="font-weight: 600">Tous les exploitants</RouterLink>
        </div>
        <div class="defile">
          <table class="tab">
            <thead>
              <tr>
                <th scope="col">Exploitant</th>
                <th scope="col">Dernière connexion</th>
                <th scope="col" class="droite">Broutards en cours</th>
                <th scope="col" class="droite">Pesées ({{ court }})</th>
                <th scope="col" class="droite">Erreurs ({{ court }})</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in tdb.exploitants" :key="e.id">
                <td>
                  <RouterLink :to="{ name: 'exploitants', params: { id: e.id } }">{{ nomExploitant(e) }}</RouterLink>
                  <template v-if="e.statut && e.statut !== 'actif'">
                    {{ ' ' }}<span class="pilule" :class="STATUTS[e.statut]?.classe">{{ STATUTS[e.statut]?.label }}</span>
                  </template>
                </td>
                <td>{{ relatif(e.derniere_connexion) }}</td>
                <td class="droite">{{ nombre(e.broutards_en_cours) }}</td>
                <td class="droite">{{ nombre(e.pesees_periode) }}</td>
                <td class="droite" :class="{ 'rouge-gras': e.erreurs_periode > 0 }">{{ nombre(e.erreurs_periode) }}</td>
              </tr>
              <tr v-if="!tdb.exploitants?.length"><td colspan="5" class="discret">Aucun exploitant pour l'instant.</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </main>
</template>
