// Petit client HTTP pour l'API GMQ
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

async function req(url, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + url, { ...options, headers });
  if (res.status === 401 && token) {
    setToken(null);
    surSessionExpiree();
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Erreur ${res.status}`);
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  // Authentification
  register: (data) => req('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data) => req('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  me: () => req('/auth/me'),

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
