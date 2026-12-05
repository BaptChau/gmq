<script setup>
// Journal d'audit : tout ce que les admins font et consultent (lecture seule), export CSV.
import { ref, computed, watch, onMounted } from 'vue';
import { api } from '../api.js';
import { annoncer } from '../etat.js';
import { quandCourt } from '../format.js';
import BandeauErreur from '../../components/BandeauErreur.vue';

const CATEGORIES = {
  consultation: ['Consultation', 't-gris'],
  compte: ['Compte', 't-alerte'],
  mot_de_passe: ['Mot de passe', 't-bleu'],
  abonnement: ['Abonnement', 't-ok'],
  admin: ['Connexion admin', 't-noir'],
};
const FILTRES = [['', 'Tout'], ['compte', 'Comptes'], ['mot_de_passe', 'Mots de passe'], ['abonnement', 'Abonnements'], ['consultation', 'Consultations'], ['admin', 'Connexions admin']];

const categorie = ref('');
const periode = ref('30j');
const recherche = ref('');
const items = ref(null);
const erreur = ref(null);
const exportEnCours = ref(false);

const filtres = () => ({ categorie: categorie.value, periode: periode.value });

async function charger() {
  erreur.value = null;
  try {
    items.value = await api.journal(filtres());
  } catch (e) {
    erreur.value = e;
  }
}
watch([categorie, periode], charger);
onMounted(charger);

// Recherche par exploitant faite ici, sur les entrées déjà chargées
const lignes = computed(() => {
  const q = recherche.value.trim().toLowerCase();
  if (!items.value) return [];
  return q ? items.value.filter((j) => (j.exploitant?.nom || '').toLowerCase().includes(q)) : items.value;
});

async function exporter() {
  erreur.value = null;
  exportEnCours.value = true;
  try {
    const blob = await api.journalCsv(filtres());
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    annoncer('Export CSV téléchargé.');
    if (!categorie.value || categorie.value === 'consultation') charger(); // l'export lui-même est journalisé
  } catch (e) {
    erreur.value = e;
  } finally {
    exportEnCours.value = false;
  }
}
</script>

<template>
  <main class="bo-main" style="gap: 16px">
    <div class="entete-page">
      <div>
        <h1 class="titre-page">Journal d'audit</h1>
        <p class="sous-titre-page">Tout ce que les admins font et consultent. Rien ne peut y être modifié ni effacé.</p>
      </div>
      <button type="button" class="b2" :disabled="exportEnCours" @click="exporter">{{ exportEnCours ? 'Export…' : 'Exporter en CSV' }}</button>
    </div>

    <div class="filtres">
      <div role="group" aria-label="Type d'action" class="puces">
        <button v-for="[v, label] in FILTRES" :key="label" type="button" class="puce" :aria-pressed="categorie === v" @click="categorie = v">
          {{ label }}
        </button>
      </div>
      <select v-model="periode" class="ch" aria-label="Période">
        <option value="30j">30 derniers jours</option>
        <option value="7j">7 derniers jours</option>
        <option value="1an">12 derniers mois</option>
      </select>
      <input v-model="recherche" class="ch" type="search" aria-label="Exploitant" placeholder="Exploitant" style="flex: 1 1 160px" />
    </div>

    <BandeauErreur v-if="erreur" :erreur="erreur" titre="Le journal n'a pas pu être chargé." />

    <section aria-label="Actions" class="carte sans-marge">
      <div class="defile">
        <div style="min-width: 760px">
          <div class="grille-journal-entete" aria-hidden="true"><span>Quand</span><span>Admin</span><span>Action</span><span>Exploitant</span><span>Détail</span></div>
          <div v-for="j in lignes" :key="j.id" class="grille-journal">
            <span class="quand">{{ quandCourt(j.ts) }}</span>
            <span>{{ j.admin }}</span>
            <span><span class="pastille" :class="CATEGORIES[j.categorie]?.[1] || 't-gris'">{{ CATEGORIES[j.categorie]?.[0] || j.categorie }}</span></span>
            <span class="expl">
              <RouterLink v-if="j.exploitant" :to="{ name: 'exploitants', params: { id: j.exploitant.id } }">{{ j.exploitant.nom || `n° ${j.exploitant.id}` }}</RouterLink>
              <template v-else>—</template>
            </span>
            <span class="detail">{{ j.detail || j.action }}</span>
          </div>
          <p v-if="items && !lignes.length" class="vide">Aucune action pour ces filtres.</p>
          <p v-if="!items && !erreur" class="vide">Chargement…</p>
        </div>
      </div>
    </section>
    <p class="pied-note">Conservé 1 an. L'export CSV est lui-même inscrit au journal.</p>
  </main>
</template>
