<script setup>
import { etat } from './etat.js';
</script>

<template>
  <RouterView />
  <div class="toast-zone" role="status" aria-live="polite">
    <div v-if="etat.message" class="toast">{{ etat.message }}</div>
  </div>
</template>
