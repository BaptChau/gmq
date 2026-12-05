<script setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import { redirection } from './router/gardes.js';

useHead({ htmlAttrs: { lang: 'fr' } });

// Première page affichée : une fois le HTML pré-rendu hydraté, on applique les redirections
// de session (exploitant connecté sur l'accueil, visiteur non connecté sur /mes-broutards…).
// Les navigations suivantes passent par la garde du routeur (router/gardes.js).
const router = useRouter();
onMounted(() => {
  const cible = redirection(router.currentRoute.value);
  if (cible) router.replace(cible);
});
</script>

<template>
  <RouterView />
</template>
