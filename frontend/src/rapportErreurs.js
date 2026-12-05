// Remontée des erreurs du navigateur vers POST /api/logs/client (visibles dans les logs du
// back-office, type « navigateur »). Au plus 5 envois par session d'onglet, sans doublon.
// Les erreurs de l'API ne sont pas renvoyées : le serveur les a déjà enregistrées.
import { getToken } from './api.js';

const MAX_PAR_SESSION = 5;
const CLE = 'gmq_erreurs_envoyees';
const TAILLE_MAX = 4000; // caractères gardés par champ (l'API accepte 8 Ko au total)

function dejaEnvoyees() {
  try {
    return JSON.parse(window.sessionStorage.getItem(CLE)) || [];
  } catch {
    return [];
  }
}

function memoriser(liste) {
  try {
    window.sessionStorage.setItem(CLE, JSON.stringify(liste));
  } catch { /* stockage indisponible : la limite vaut alors pour la page */ }
}

let enMemoire = null; // repli si sessionStorage est indisponible

function signaler(erreur) {
  try {
    if (!erreur || erreur.name === 'ErreurApi') return;
    const message = String(erreur.message || erreur).slice(0, TAILLE_MAX);
    const trace = erreur.stack ? String(erreur.stack).slice(0, TAILLE_MAX) : undefined;
    const empreinte = `${message}|${(trace || '').split('\n')[1] || ''}`.slice(0, 300);

    const envoyees = enMemoire || dejaEnvoyees();
    if (envoyees.length >= MAX_PAR_SESSION || envoyees.includes(empreinte)) return;
    enMemoire = [...envoyees, empreinte];
    memoriser(enMemoire);

    const headers = { 'Content-Type': 'application/json' };
    const jeton = getToken();
    if (jeton) headers.Authorization = `Bearer ${jeton}`;
    fetch('/api/logs/client', {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({ message, trace, page: window.location.pathname, navigateur: navigator.userAgent }),
    }).catch(() => { /* jamais d'erreur sur l'envoi d'une erreur */ });
  } catch { /* idem */ }
}

/** À appeler une fois, côté navigateur, avec l'application Vue. */
export function installerRapportErreurs(app) {
  if (typeof window === 'undefined') return;
  const precedent = app.config.errorHandler;
  app.config.errorHandler = (erreur, instance, info) => {
    signaler(erreur);
    if (precedent) precedent(erreur, instance, info);
    else console.error(erreur);
  };
  window.addEventListener('error', (e) => signaler(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => signaler(e.reason));
}
