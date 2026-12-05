// Redirections liées à la session (navigateur uniquement : au pré-rendu, personne n'est connecté).
import { START_LOCATION } from 'vue-router';
import { getToken } from '../api.js';
import { ROUTE_CONNEXION, ROUTE_ESPACE } from './routes.js';

/** Adresse vers laquelle renvoyer le visiteur, ou null s'il peut rester sur `route`. */
export function redirection(route) {
  // Anciens liens « Créer un compte » : /?inscription
  if (route.path === '/' && 'inscription' in route.query) return '/inscription';
  const connecte = Boolean(getToken());
  if (route.meta.prive && !connecte) return ROUTE_CONNEXION;
  if (route.meta.invite && connecte) return ROUTE_ESPACE;
  return null;
}

/**
 * Garde des navigations dans l'application. La toute première navigation n'est pas
 * redirigée ici : la page pré-rendue doit d'abord être hydratée telle quelle (sinon le
 * HTML ne correspondrait pas), App.vue applique la redirection juste après le montage.
 */
export function installerGardes(router) {
  router.beforeEach((to, from) => {
    if (from === START_LOCATION) return true;
    return redirection(to) ?? true;
  });
}
