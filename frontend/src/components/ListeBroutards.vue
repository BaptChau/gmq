<script setup>
// Liste des broutards, en cours ou sortis. Lignes compactes sur téléphone,
// tableau à colonnes sur grand écran (voir style.css, .liste-broutards).
import Icone from './Icone.vue';
import { niveauCroissance, dateLisible, nombre, MOTIFS_SORTIE } from '../format.js';

const props = defineProps({
  items: { type: Array, required: true },
  selection: String,
  mode: { type: String, default: 'cours' }, // 'cours' | 'sortis'
});
const emit = defineEmits(['ouvrir']);

function gmqLabel(b) {
  if (b.gmq_g_jour == null) return props.mode === 'cours' ? 'En attente' : '—';
  return `${nombre(b.gmq_g_jour)} g/jour`;
}
// Un mort n'est pas jugé sur sa croissance : badge neutre
function niveau(b) {
  return niveauCroissance(b.sortie_motif === 'mort' ? null : b.gmq_g_jour);
}
function dernierPoids(b) {
  const d = b.derniere_pesee;
  if (!d) return '—';
  return `${nombre(d.poids)} kg${d.type === 'carcasse' ? ' (carcasse)' : ''}`;
}
</script>

<template>
  <div class="liste-broutards" :class="mode">
    <div class="liste-entete" aria-hidden="true">
      <template v-if="mode === 'cours'">
        <span>Numéro</span><span>Mère</span><span>Depuis le</span><span>Dernier poids</span><span class="droite">GMQ</span>
      </template>
      <template v-else>
        <span>Numéro</span><span>Motif</span><span>Sorti le</span><span>Mère</span><span>Carcasse</span><span class="droite">GMQ</span>
      </template>
    </div>

    <button
      v-for="b in items"
      :key="b.numero"
      class="ligne-broutard"
      :class="{ active: selection === b.numero }"
      :aria-pressed="selection === b.numero"
      @click="emit('ouvrir', b.numero)"
    >
      <span class="c-numero">
        <span class="titre-item">{{ b.numero }}</span>
        <span v-if="mode === 'cours' && b.a_carcasse" class="type-tag carcasse">Abattu · à archiver</span>
      </span>

      <span v-if="mode === 'cours'" class="c-meta">
        <span><span class="lib">Mère </span>{{ b.mere_numero || 'non renseignée' }}</span>
        <span><span class="lib">depuis le </span>{{ dateLisible(b.debut_engraissement) }}</span>
        <span class="c-large"><span class="lib">dernier poids </span>{{ dernierPoids(b) }}</span>
      </span>
      <span v-else class="c-meta">
        <span><span class="type-tag" :class="'motif-' + b.sortie_motif">{{ MOTIFS_SORTIE[b.sortie_motif].court }}</span></span>
        <span><span class="lib">le </span>{{ dateLisible(b.sortie_date) }}</span>
        <span><span class="lib">Mère </span>{{ b.mere_numero || 'non renseignée' }}</span>
        <span class="c-large"><span class="lib">carcasse </span>{{ b.poids_carcasse != null ? `${nombre(b.poids_carcasse)} kg` : '—' }}</span>
      </span>

      <span class="c-gmq">
        <span class="gmq-badge" :class="niveau(b).classe">
          <Icone :nom="niveau(b).icone" />
          {{ gmqLabel(b) }}
          <span class="sr-only">— {{ niveau(b).long }}</span>
        </span>
      </span>
    </button>
  </div>
</template>
