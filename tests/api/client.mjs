// Petit client HTTP pour les tests de l'API (fetch réel, aucune dépendance au backend).
import { inject } from 'vitest';
import { randomUUID } from 'node:crypto';

export const DEMO = { email: 'demo@gmq.fr', mot_de_passe: 'demo123' };

export function baseUrl() {
  return inject('apiUrl');
}

/**
 * Requête HTTP brute.
 * @returns {Promise<{ status: number, body: any, headers: Headers }>}
 */
export async function requete(method, chemin, { body, token, headers = {} } = {}) {
  const res = await fetch(baseUrl() + chemin, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const texte = await res.text();
  let corps = null;
  try {
    corps = texte ? JSON.parse(texte) : null;
  } catch {
    corps = texte;
  }
  return { status: res.status, body: corps, headers: res.headers };
}

/** Client authentifié : api.get('/api/meres'), api.post(...), … */
export function client(token) {
  const appel = (method) => (chemin, body) => requete(method, chemin, { body, token });
  return {
    token,
    get: appel('GET'),
    post: appel('POST'),
    put: appel('PUT'),
    delete: appel('DELETE'),
  };
}

/** Email unique pour un test. */
export function emailUnique(prefixe = 'test') {
  return `${prefixe}-${randomUUID().slice(0, 8)}@exemple.fr`;
}

/** Crée un compte neuf et renvoie un client connecté + le compte. */
export async function nouveauCompte(nom = 'Exploitation de test') {
  const email = emailUnique();
  const r = await requete('POST', '/api/auth/register', { body: { email, mot_de_passe: 'motdepasse', nom } });
  if (r.status !== 201) throw new Error(`Inscription impossible : ${r.status} ${JSON.stringify(r.body)}`);
  return { ...client(r.body.token), compte: r.body.exploitant, email };
}

/** Crée un broutard (et ses pesées) pour un client ; échoue si l'API refuse. */
export async function creerBroutard(api, { numero, debut = '2026-01-10', rendement = null, mere_id = null, pesees = [] }) {
  const r = await api.post('/api/broutards', { numero, debut_engraissement: debut, rendement, mere_id });
  if (r.status !== 201) throw new Error(`Création de ${numero} impossible : ${r.status} ${JSON.stringify(r.body)}`);
  const ids = [];
  for (const p of pesees) {
    const rp = await api.post(`/api/broutards/${encodeURIComponent(numero)}/pesees`, p);
    if (rp.status !== 201) throw new Error(`Pesée impossible : ${rp.status} ${JSON.stringify(rp.body)}`);
    ids.push(rp.body.id);
  }
  return { broutard: r.body, peseeIds: ids };
}
