// Client HTTP du back-office (routes /api/admin). Contrat : contrat-backoffice.md (+ avenant 1).
import { appeler } from '../erreurs.js';

const BASE = '/api/admin';
const CLE_JETON = 'gmq_admin_token';

// Jeton admin gardé pour l'onglet seulement (sessionStorage) : onglet fermé = déconnecté
let token = null;
try { token = window.sessionStorage.getItem(CLE_JETON); } catch { /* stockage indisponible */ }

export function getToken() {
  return token;
}

export function setToken(valeur) {
  token = valeur;
  try {
    if (valeur) window.sessionStorage.setItem(CLE_JETON, valeur);
    else window.sessionStorage.removeItem(CLE_JETON);
  } catch { /* stockage indisponible */ }
}

let surSessionExpiree = () => {};
export function onSessionExpiree(fn) {
  surSessionExpiree = fn;
}

// options.jeton : jeton à utiliser à la place de la session (jeton d'enrôlement)
async function brut(url, { jeton, ...options } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const auth = jeton || token;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  try {
    return await appeler(BASE + url, { ...options, headers });
  } catch (e) {
    if (e.statut === 401 && token && !jeton) {
      setToken(null);
      surSessionExpiree();
    }
    throw e;
  }
}

async function req(url, options) {
  const res = await brut(url, options);
  return res.status === 204 ? null : res.json();
}

const json = (method, data) => ({ method, body: JSON.stringify(data ?? {}) });
const requete = (filtres = {}) => {
  const p = new URLSearchParams(Object.entries(filtres).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
  return p ? `?${p}` : '';
};
// Listes : { items: [...] } (un tableau seul est aussi accepté)
const items = (r) => (Array.isArray(r) ? r : r?.items || []);

export const api = {
  // { token, admin } ou, à la première connexion (code d'activation), { enrolement: { jeton, secret, uri } }
  login: (identifiant, code) => req('/login', json('POST', { identifiant, code })),
  terminerEnrolement: (jeton, code) => req('/enrolement', { ...json('POST', { code }), jeton }),
  me: () => req('/me'),

  tableauDeBord: (periode) => req(`/tableau-de-bord${requete({ periode })}`),

  exploitants: (filtres) => req(`/exploitants${requete(filtres)}`),
  exploitant: (id) => req(`/exploitants/${id}`),
  activite: async (id) => items(await req(`/exploitants/${id}/activite`)),
  broutards: async (id) => items(await req(`/exploitants/${id}/broutards`)),
  journalExploitant: async (id) => items(await req(`/exploitants/${id}/journal`)),
  valider: (id) => req(`/exploitants/${id}/valider`, json('POST')),
  refuser: (id, motif) => req(`/exploitants/${id}/refuser`, json('POST', { motif })),
  geler: (id, motif, precision) => req(`/exploitants/${id}/geler`, json('POST', { motif, precision })),
  reactiver: (id) => req(`/exploitants/${id}/reactiver`, json('POST')),
  lienMotDePasse: (id, fermer_sessions) => req(`/exploitants/${id}/lien-mot-de-passe`, json('POST', { fermer_sessions })),
  fermerSessions: (id) => req(`/exploitants/${id}/fermer-sessions`, json('POST')),

  logs: (filtres) => req(`/logs${requete(filtres)}`),
  log: (id) => req(`/logs/${id}`),

  journal: async (filtres) => items(await req(`/journal${requete(filtres)}`)),
  journalCsv: async (filtres) => (await brut(`/journal.csv${requete(filtres)}`)).blob(),

  reglagesAbonnements: () => req('/abonnements/reglages'),
  programmerAbonnements: (data) => req('/abonnements/reglages', json('PUT', data)),
  rendreGratuit: () => req('/abonnements/reglages', { method: 'DELETE' }),
  formules: async () => {
    const r = await req('/abonnements/formules');
    return Array.isArray(r) ? r : r?.formules || [];
  },
  enregistrerFormules: (formules) => req('/abonnements/formules', json('PUT', { formules })),
  abonnements: async () => items(await req('/abonnements')),
  setAbonnement: (id, data) => req(`/exploitants/${id}/abonnement`, json('PUT', data)),
  supprimerAbonnement: (id) => req(`/exploitants/${id}/abonnement`, { method: 'DELETE' }),
};
