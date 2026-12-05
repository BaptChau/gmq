<script setup>
// Fenêtre modale accessible (élément <dialog> natif : focus piégé, touche Échap).
// Centrée sur ordinateur, en panneau bas sur téléphone (voir style.css, .fenetre).
import { ref, watch, onMounted } from 'vue';

const props = defineProps({
  ouvert: Boolean,
  titreId: { type: String, required: true }, // id du titre, pour aria-labelledby
});
const emit = defineEmits(['fermer']);

const el = ref(null);

function synchroniser() {
  const d = el.value;
  if (!d) return;
  if (props.ouvert && !d.open) d.showModal();
  else if (!props.ouvert && d.open) d.close();
}
watch(() => props.ouvert, synchroniser);
onMounted(synchroniser);

// Un clic sur le fond (hors du contenu) ferme la fenêtre
function surClic(e) {
  if (e.target === el.value) emit('fermer');
}
</script>

<template>
  <dialog
    ref="el"
    class="fenetre"
    :aria-labelledby="titreId"
    @cancel.prevent="emit('fermer')"
    @close="ouvert && emit('fermer')"
    @click="surClic"
  >
    <div class="fenetre-contenu">
      <slot />
    </div>
  </dialog>
</template>
