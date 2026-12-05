<script setup>
import { useHead } from '@unhead/vue';

useHead({
  title: 'Page introuvable — Suivi GMQ',
  meta: [{ name: 'robots', content: 'noindex' }],
});
</script>

<template>
  <section>
    <div class="page contenu">
      <span class="surtitre">Erreur 404</span>
      <h1>Page introuvable</h1>
      <p class="chapo">Cette adresse ne correspond à aucune page du site.</p>
      <div class="actions">
        <RouterLink class="btn" to="/">Retour à l'accueil</RouterLink>
        <RouterLink class="btn ghost" to="/fonctionnement">Voir comment ça marche</RouterLink>
      </div>
    </div>
  </section>
</template>
