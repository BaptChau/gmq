<script setup>
// Fenêtre de confirmation (élément <dialog> natif : focus piégé, touche Échap pour fermer).
import { ref, watch, onMounted } from 'vue';

const props = defineProps({
  ouvert: Boolean,
  titreId: { type: String, required: true },
  large: Boolean,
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
</script>

<template>
  <dialog
    ref="el"
    class="dlg"
    :class="{ large }"
    :aria-labelledby="titreId"
    @cancel.prevent="emit('fermer')"
    @close="ouvert && emit('fermer')"
    @click="(e) => e.target === el && emit('fermer')"
  >
    <div v-if="ouvert" class="dlg-contenu">
      <slot />
    </div>
  </dialog>
</template>
