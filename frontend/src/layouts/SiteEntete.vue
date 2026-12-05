<script setup>
import { ref, onMounted } from 'vue';
import { getToken } from '../api.js';
import { tarifsVisibles, chargerTarifs } from '../tarifs.js';

// Le HTML pré-rendu montre toujours la version « déconnectée », sans lien « Tarifs » ; la session (stockée dans
// le navigateur) et l'état des tarifs (API) ne sont lus qu'après l'hydratation, pour que le HTML corresponde.
const connecte = ref(false);
onMounted(() => {
  connecte.value = Boolean(getToken());
  chargerTarifs();
});
</script>

<template>
  <header class="entete">
    <div class="page">
      <RouterLink class="logo" to="/" aria-label="Suivi GMQ, accueil">
        <svg class="logo-marque" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#2f5d3a"/><path d="M8 21l5-5 4 3 7-8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        Suivi GMQ
      </RouterLink>
      <nav class="nav" aria-label="Navigation principale">
        <div class="nav nav-liens">
          <RouterLink to="/fonctionnement">Comment ça marche</RouterLink>
          <RouterLink to="/gmq">Le GMQ expliqué</RouterLink>
          <RouterLink v-if="tarifsVisibles" to="/tarifs">Tarifs</RouterLink>
        </div>
        <div class="nav-actions">
          <RouterLink v-if="connecte" class="btn ghost" to="/mes-broutards">Mon espace</RouterLink>
          <template v-else>
            <RouterLink class="btn ghost" to="/connexion">Se connecter</RouterLink>
            <RouterLink class="btn" to="/inscription">Créer un compte</RouterLink>
          </template>
        </div>
      </nav>
    </div>
  </header>
</template>
