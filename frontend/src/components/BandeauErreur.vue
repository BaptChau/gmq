<script setup>
// Bandeau d'erreur avec le code d'incident (à donner au support) et un bouton Copier.
// La saisie en cours n'est jamais effacée : le bandeau s'affiche au-dessus.
import { computed, ref } from 'vue';
import Icone from './Icone.vue';
import { texteErreur } from '../erreurs.js';

const props = defineProps({
  erreur: { type: [Object, String], required: true }, // ErreurApi, Error ou texte
  titre: { type: String, default: '' }, // ex. « La pesée n'a pas été enregistrée. »
});

const message = computed(() => texteErreur(props.erreur));
const statut = computed(() => (typeof props.erreur === 'object' ? props.erreur?.statut ?? null : null));
const code = computed(() => (typeof props.erreur === 'object' ? props.erreur?.code || null : null));
const panne = computed(() => statut.value === 0 || statut.value >= 500);

// Une panne serveur n'a pas de message utile : on dit ce qui n'a pas marché et quoi faire
const intitule = computed(() => props.titre || (panne.value ? "L'opération n'a pas abouti." : message.value));
const precision = computed(() => {
  if (panne.value && statut.value !== 0) return code.value ? 'Réessayez dans un instant. Si le problème continue, contactez le support en donnant ce code :' : 'Réessayez dans un instant.';
  if (props.titre && message.value !== props.titre) return message.value;
  return '';
});
const aideCode = computed(() => (code.value && !panne.value ? 'Si besoin, contactez le support en donnant ce code :' : ''));

const copie = ref(false);
async function copier() {
  try {
    await navigator.clipboard.writeText(code.value);
    copie.value = true;
    setTimeout(() => { copie.value = false; }, 2000);
  } catch { /* presse-papiers indisponible : le code reste lisible et sélectionnable */ }
}
</script>

<template>
  <div class="incident" role="alert">
    <div class="incident-tete">
      <Icone nom="danger" class="incident-icone" />
      <div>
        <div class="incident-titre">{{ intitule }}</div>
        <div v-if="precision" class="incident-texte">{{ precision }}</div>
        <div v-if="aideCode" class="incident-texte">{{ aideCode }}</div>
      </div>
    </div>
    <div v-if="code" class="incident-code">
      <span class="incident-valeur">{{ code }}</span>
      <button type="button" class="ghost" @click="copier">{{ copie ? 'Copié' : 'Copier' }}</button>
      <span class="sr-only" aria-live="polite">{{ copie ? 'Code copié' : '' }}</span>
    </div>
  </div>
</template>
