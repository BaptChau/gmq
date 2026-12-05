// Routes du back-office. Historique « hash » (#/logs…) : la même page admin.html sert en dev
// (http://localhost:5173/admin.html) et en production (backof.<domaine>/), sans réécriture serveur.
import { createRouter, createWebHashHistory } from 'vue-router';
import { getToken } from './api.js';
import { etat } from './etat.js';
import AdminLayout from './AdminLayout.vue';

const routes = [
  { path: '/connexion', name: 'connexion', component: () => import('./pages/Connexion.vue'), meta: { public: true, titre: 'Connexion' } },
  { path: '/enrolement', name: 'enrolement', component: () => import('./pages/Enrolement.vue'), meta: { public: true, titre: 'Double authentification' } },
  {
    path: '/',
    component: AdminLayout,
    children: [
      { path: '', name: 'tableau', component: () => import('./pages/TableauDeBord.vue'), meta: { titre: 'Tableau de bord' } },
      { path: 'logs', name: 'logs', component: () => import('./pages/Logs.vue'), meta: { titre: 'Logs' } },
      { path: 'exploitants/:id?', name: 'exploitants', component: () => import('./pages/Exploitants.vue'), meta: { titre: 'Exploitants' } },
      { path: 'abonnements', name: 'abonnements', component: () => import('./pages/Abonnements.vue'), meta: { titre: 'Abonnements' } },
      { path: 'journal', name: 'journal', component: () => import('./pages/Journal.vue'), meta: { titre: "Journal d'audit" } },
    ],
  },
  { path: '/:chemin(.*)*', redirect: '/' },
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: (to, from, position) => position || (to.path !== from.path ? { top: 0 } : false),
});

router.beforeEach((to) => {
  if (to.name === 'enrolement' && !etat.enrolement) return { name: 'connexion' };
  if (!to.meta.public && !getToken()) return { name: 'connexion' };
  if (to.name === 'connexion' && getToken()) return { name: 'tableau' };
  return true;
});

router.afterEach((to) => {
  document.title = `${to.meta.titre ? `${to.meta.titre} — ` : ''}Back-office GMQ`;
});
