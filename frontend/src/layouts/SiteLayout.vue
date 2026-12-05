<script setup>
// Mise en page du site public : en-tête, contenu de la page, pied de page (styles : styles/site.css).
import SiteEntete from './SiteEntete.vue';
import SitePied from './SitePied.vue';
</script>

<template>
  <div class="site">
    <SiteEntete />
    <main>
      <RouterView />
    </main>
    <SitePied />
  </div>
</template>
