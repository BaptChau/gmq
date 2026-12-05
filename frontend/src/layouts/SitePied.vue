<template>
  <footer class="pied">
    <div class="page">
      <div>
        <RouterLink class="logo" to="/">
          <svg class="logo-marque" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#2f5d3a"/><path d="M8 21l5-5 4 3 7-8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Suivi GMQ
        </RouterLink>
        <p>Le suivi de croissance des broutards.</p>
      </div>
      <nav aria-label="Liens du pied de page">
        <RouterLink to="/fonctionnement">Comment ça marche</RouterLink>
        <RouterLink to="/gmq">Le GMQ expliqué</RouterLink>
        <RouterLink to="/connexion">Se connecter</RouterLink>
        <RouterLink to="/mentions-legales">Mentions légales</RouterLink>
        <RouterLink to="/confidentialite">Confidentialité</RouterLink>
      </nav>
    </div>
  </footer>
</template>
