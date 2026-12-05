// Table des routes. Toutes les adresses sans paramètre sont pré-rendues en HTML
// au build (vite-ssg) : dist/index.html, dist/gmq.html, dist/mes-broutards.html…
//
// meta.invite : page réservée aux visiteurs non connectés (un exploitant connecté
//               est renvoyé vers son espace) ;
// meta.prive  : page réservée aux exploitants connectés (sinon : /connexion).
import SiteLayout from '../layouts/SiteLayout.vue';

export const ROUTE_ESPACE = '/mes-broutards';
export const ROUTE_CONNEXION = '/connexion';

export const routes = [
  {
    path: '/',
    component: SiteLayout,
    children: [
      { path: '', name: 'accueil', component: () => import('../pages/Accueil.vue'), meta: { invite: true } },
      { path: 'fonctionnement', name: 'fonctionnement', component: () => import('../pages/Fonctionnement.vue') },
      { path: 'gmq', name: 'gmq', component: () => import('../pages/Gmq.vue') },
      { path: 'mentions-legales', name: 'mentions-legales', component: () => import('../pages/MentionsLegales.vue') },
      { path: 'confidentialite', name: 'confidentialite', component: () => import('../pages/Confidentialite.vue') },
      // Tarifs : coquille pré-rendue, formules chargées dans le navigateur (GET /api/public/tarifs)
      { path: 'tarifs', name: 'tarifs', component: () => import('../pages/Tarifs.vue') },
      { path: 'conditions-de-vente', name: 'conditions-de-vente', component: () => import('../pages/ConditionsVente.vue') },
      // Même composant pour les deux adresses : passer de l'une à l'autre garde la saisie
      {
        path: 'connexion',
        name: 'connexion',
        component: () => import('../pages/Compte.vue'),
        props: { mode: 'login' },
        meta: { invite: true },
      },
      {
        path: 'inscription',
        name: 'inscription',
        component: () => import('../pages/Compte.vue'),
        props: { mode: 'register' },
        meta: { invite: true },
      },
      // Mot de passe oublié : demande du lien, puis page ouverte depuis l'email (?jeton=…)
      { path: 'mot-de-passe-oublie', name: 'mot-de-passe-oublie', component: () => import('../pages/MotDePasseOublie.vue') },
      { path: 'nouveau-mot-de-passe', name: 'nouveau-mot-de-passe', component: () => import('../pages/NouveauMotDePasse.vue') },
      // Adresse inconnue : pré-rendue en 404.html (servie par nginx avec le code 404)
      { path: ':chemin(.*)*', name: 'introuvable', component: () => import('../pages/Introuvable.vue') },
    ],
  },
  {
    path: ROUTE_ESPACE,
    name: 'mes-broutards',
    component: () => import('../views/MesBroutards.vue'),
    meta: { prive: true },
  },
];
