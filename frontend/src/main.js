// Point d'entrée unique : vite-ssg crée l'application (et le routeur) côté navigateur,
// et pré-rend chaque route en HTML au build (`npm run build`).
import { ViteSSG } from 'vite-ssg';
import App from './App.vue';
import { routes } from './router/routes.js';
import { installerGardes } from './router/gardes.js';
import { installerRapportErreurs } from './rapportErreurs.js';
import './styles/tokens.css';
import './styles/site.css';
import './styles/appli.css';

function scrollBehavior(to, from, position) {
  if (position) return position;
  if (to.hash) return { el: to.hash };
  if (to.path !== from.path) return { top: 0 };
  return false;
}

export const createApp = ViteSSG(
  App,
  { routes, scrollBehavior },
  ({ app, router, isClient }) => {
    if (!isClient) return;
    installerGardes(router);
    installerRapportErreurs(app);
  },
  // En production, le navigateur reprend (hydrate) le HTML pré-rendu au lieu de le recréer.
  // En dev il n'y a pas de pré-rendu : rendu classique.
  { hydration: import.meta.env.PROD }
);
