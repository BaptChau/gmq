// Back-office GMQ : application Vue à part (admin.html), non pré-rendue et non indexée.
import { createApp } from 'vue';
import AdminApp from './AdminApp.vue';
import { router } from './router.js';
import { onSessionExpiree, setToken } from './api.js';
import { etat } from './etat.js';
import '../styles/tokens.css';
import './admin.css';

// Jeton refusé (expiré, compte retiré) : retour à la connexion
onSessionExpiree(() => {
  setToken(null);
  etat.admin = null;
  router.replace({ name: 'connexion' });
});

createApp(AdminApp).use(router).mount('#admin');
