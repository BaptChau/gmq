// Petit client HTTP pour l'API GMQ
import { appeler } from './erreurs.js';

const BASE = '/api';
const CLE_JETON = 'gmq_token';

// Jeton JWT de la session, conservé dans le navigateur.
// Au pré-rendu (build vite-ssg, sous Node) il n'y a ni window ni localStorage : pas de jeton.
const navigateur = typeof window !== 'undefined';
let token = null;
if (navigateur) {
  try { token = window.localStorage.getItem(CLE_JETON); } catch { /* stockage indisponible */ }
}

export function getToken() {
  return token;
}

export function setToken(valeur) {
  token = valeur;
  if (!navigateur) return;
  try {
    if (valeur) window.localStorage.setItem(CLE_JETON, valeur);
    else window.localStorage.removeItem(CLE_JETON);
  } catch { /* stockage indisponible */ }
}

// Appelé quand le serveur refuse le jeton (session expirée) : défini par views/MesBroutards.vue
let surSessionExpiree = () => {};
export function onSessionExpiree(fn) {
  surSessionExpiree = fn;
}

// Erreurs : ErreurApi (message, statut HTTP, code d'incident, corps JSON), voir erreurs.js
async function req(url, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await appeler(BASE + url, { ...options, headers });
    return res.status === 204 ? null : res.json();
  } catch (e) {
    if (e.statut === 401 && token) {
      setToken(null);
      surSessionExpiree();
    }
    throw e;
  }
}

export const api = {
  // Authentification
  // register : 201 { statut: 'en_attente', message } sans jeton si les inscriptions sont validées par un admin
  register: (data) => req('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  // login : 403 { statut: 'en_attente' | 'gele', error, code } si le compte n'est pas utilisable
  login: (data) => req('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  // me : { …, statut, acces: 'complet' | 'lecture_seule' | 'bloque', abonnement }
  me: () => req('/auth/me'),
  motDePasseOublie: (email) => req('/auth/mot-de-passe-oublie', { method: 'POST', body: JSON.stringify({ email }) }),
  nouveauMotDePasse: (jeton, mot_de_passe) =>
    req('/auth/nouveau-mot-de-passe', { method: 'POST', body: JSON.stringify({ jeton, mot_de_passe }) }),

  // Configuration (valeurs de rendement pour le sélecteur)
  getConfig: () => req('/config'),

  // Mères
  listMeres: () => req('/meres'),
  createMere: (data) => req('/meres', { method: 'POST', body: JSON.stringify(data) }),
  deleteMere: (id) => req(`/meres/${id}`, { method: 'DELETE' }),

  // Broutards
  // statut : 'en_cours', 'sortis' ou 'tous'
  listBroutards: (statut = 'tous') => req(`/broutards?statut=${statut}`),
  getBroutard: (numero) => req(`/broutards/${numero}`),
  createBroutard: (data) => req('/broutards', { method: 'POST', body: JSON.stringify(data) }),
  deleteBroutard: (numero) => req(`/broutards/${numero}`, { method: 'DELETE' }),

  // Sortie de l'élevage : archiver (motif, date, poids?, cause?) ou restaurer
  archiverBroutard: (numero, data) => req(`/broutards/${numero}/sortie`, { method: 'POST', body: JSON.stringify(data) }),
  restaurerBroutard: (numero) => req(`/broutards/${numero}/sortie`, { method: 'DELETE' }),

  // Pesées
  addPesee: (numero, data) => req(`/broutards/${numero}/pesees`, { method: 'POST', body: JSON.stringify(data) }),
  deletePesee: (id) => req(`/pesees/${id}`, { method: 'DELETE' }),
};
