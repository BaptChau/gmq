<script setup>
// Logo GMQ + mention « Back-office »
defineProps({ taille: { type: Number, default: 30 } });
</script>

<template>
  <svg :width="taille" :height="taille" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
    <rect width="30" height="30" rx="8" fill="#2f5d3a" />
    <path d="M8 19l5-5 4 3 5-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
  <span class="nom">GMQ</span>
  <span class="marque-bo">Back-office</span>
</template>
