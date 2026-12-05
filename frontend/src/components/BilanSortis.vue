<script setup>
// Bilan des broutards sortis, filtré par année de sortie et par mère.
// Le GMQ moyen ne compte pas les animaux morts ; la carcasse moyenne ne compte
// que les sorties d'abattoir avec un poids de carcasse.
import { computed } from 'vue';
import { nombre } from '../format.js';

const props = defineProps({
  broutards: { type: Array, required: true }, // sortis, déjà filtrés
  annees: { type: Array, required: true }, // années disponibles, plus récentes d'abord
  meres: { type: Array, default: () => [] },
});
const annee = defineModel('annee', { type: String, required: true }); // 'AAAA' ou 'toutes'
const mere = defineModel('mere', { type: String, required: true }); // id de la mère ou 'toutes'

const moyenne = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

const compte = (motif) => props.broutards.filter((b) => b.sortie_motif === motif).length;
const gmqMoyen = computed(() =>
  moyenne(props.broutards.filter((b) => b.sortie_motif !== 'mort' && b.gmq_g_jour != null).map((b) => b.gmq_g_jour))
);
const carcasseMoyenne = computed(() =>
  moyenne(props.broutards.filter((b) => b.sortie_motif === 'abattoir' && b.poids_carcasse != null).map((b) => b.poids_carcasse))
);
const detail = computed(() => {
  const parts = [];
  const [abattoir, vendus, morts] = [compte('abattoir'), compte('vendu'), compte('mort')];
  if (abattoir) parts.push(`${abattoir} abattoir`);
  if (vendus) parts.push(`${vendus} ${vendus > 1 ? 'vendus' : 'vendu'}`);
  if (morts) parts.push(`${morts} ${morts > 1 ? 'morts' : 'mort'}`);
  if (!parts.length) return 'Aucune sortie pour ces filtres.';
  return parts.join(' · ') + (morts ? '. GMQ moyen calculé sans les animaux morts.' : '.');
});
const titre = computed(() => (annee.value === 'toutes' ? 'Bilan, toutes années' : `Bilan ${annee.value}`));
</script>

<template>
  <section class="card bilan">
    <div class="bilan-entete">
      <div>
        <h2>{{ titre }}</h2>
        <div class="filtre-annees" role="group" aria-label="Année de sortie">
          <button
            v-for="a in [...annees, 'toutes']"
            :key="a"
            class="puce"
            :aria-pressed="annee === a"
            @click="annee = a"
          >
            {{ a === 'toutes' ? 'Toutes' : a }}
          </button>
        </div>
      </div>
      <div class="champ filtre-mere">
        <label for="bilan-mere">Mère</label>
        <select id="bilan-mere" v-model="mere">
          <option value="toutes">Toutes les mères</option>
          <option v-for="m in meres" :key="m.id" :value="String(m.id)">
            {{ m.numero }}{{ m.nom ? ` (${m.nom})` : '' }}
          </option>
        </select>
      </div>
    </div>

    <div class="stats">
      <div class="stat"><span class="stat-lib">Sortis</span><span class="stat-val">{{ broutards.length }}</span></div>
      <div class="stat">
        <span class="stat-lib">GMQ moyen (g / jour)</span>
        <span class="stat-val">{{ gmqMoyen == null ? '—' : nombre(gmqMoyen) }}</span>
      </div>
      <div class="stat">
        <span class="stat-lib">Carcasse moyenne (kg)</span>
        <span class="stat-val">{{ carcasseMoyenne == null ? '—' : nombre(carcasseMoyenne) }}</span>
      </div>
    </div>
    <p class="aide bilan-detail">{{ detail }}</p>
  </section>
</template>
