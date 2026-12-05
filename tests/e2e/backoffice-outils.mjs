// Aides E2E du back-office : instance VALIDATION_INSCRIPTIONS=true, admin créé par la CLI,
// client API admin (TOTP calculé ici), boîte d'envoi des emails.
import { test as base, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { creerAdmin } from '../helpers/backend.mjs';
import { codePourPas, pasCourant, attendreDebutDePas } from '../helpers/totp.mjs';

export { expect };
export const CODE_INCIDENT = /[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{2}/;
export const ADMIN_PAGE = '/admin.html';
export const aujourdhui = () => new Date().toISOString().slice(0, 10);

export const backendBO = () => JSON.parse(process.env.E2E_BO_BACKEND || 'null');
const API = () => process.env.E2E_BO_API_URL;

async function appel(method, chemin, { body, token } = {}) {
  const res = await fetch(API() + chemin, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const texte = await res.text();
  let json = null;
  try {
    json = texte ? JSON.parse(texte) : null;
  } catch {
    /* non JSON */
  }
  return { status: res.status, body: json };
}

/** Admin créé par la CLI et enrôlé par l'API : renvoie un client API admin. */
export async function adminParApi(identifiant = `e2e-${randomUUID().slice(0, 6)}`) {
  const code = await creerAdmin(backendBO(), identifiant);
  const l = await appel('POST', '/api/admin/login', { body: { identifiant, code } });
  if (l.status !== 200) throw new Error(`login admin : ${l.status} ${JSON.stringify(l.body)}`);
  await attendreDebutDePas();
  const e = await appel('POST', '/api/admin/enrolement', { body: { code: codePourPas(l.body.enrolement.secret, pasCourant()) }, token: l.body.enrolement.jeton });
  if (e.status !== 200) throw new Error(`enrôlement : ${e.status} ${JSON.stringify(e.body)}`);
  const token = e.body.token;
  return {
    identifiant,
    get: (c) => appel('GET', c, { token }),
    post: (c, b = {}) => appel('POST', c, { body: b, token }),
    put: (c, b = {}) => appel('PUT', c, { body: b, token }),
    delete: (c) => appel('DELETE', c, { token }),
  };
}

/** Inscrit un exploitant sur l'instance back-office (en attente). */
export async function inscrireExploitant(admin, { nom = 'Ferme E2E', mot_de_passe = 'motdepasse-e2e' } = {}) {
  const email = `e2e-${randomUUID().slice(0, 8)}@exemple.fr`;
  const r = await appel('POST', '/api/auth/register', { body: { email, mot_de_passe, nom } });
  if (r.status !== 201) throw new Error(`inscription : ${r.status} ${JSON.stringify(r.body)}`);
  const id = (await admin.get(`/api/admin/exploitants?q=${encodeURIComponent(email)}`)).body.items.find((x) => x.email === email)?.id;
  return { email, mot_de_passe, nom, id };
}

export async function exploitantValide(admin, options) {
  const e = await inscrireExploitant(admin, options);
  const v = await admin.post(`/api/admin/exploitants/${e.id}/valider`);
  if (v.status >= 300) throw new Error(`valider : ${v.status} ${JSON.stringify(v.body)}`);
  return e;
}

export const connexionApi = (email, mot_de_passe) => appel('POST', '/api/auth/login', { body: { email, mot_de_passe } });

/** Dernier email reçu par une adresse (MAIL_OUTBOX_DIR), avec attente. */
export async function attendreEmail(a, filtre = () => true, timeoutMs = 8000) {
  const dossier = backendBO().outbox;
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const mails = readdirSync(dossier)
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(join(dossier, f), 'utf-8')))
      .filter((m) => String(m.to).includes(a) && filtre(m))
      .sort((x, y) => String(x.ts).localeCompare(String(y.ts)));
    if (mails.length) return mails.at(-1);
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`aucun email pour ${a}`);
}

/** Bouton ou lien d'action (le prototype mélange les deux). */
export const action = (page, nom) => page.getByRole('button', { name: nom }).or(page.getByRole('link', { name: nom })).first();

/** Tests sur l'instance back-office : baseURL = frontend relié au backend VALIDATION_INSCRIPTIONS=true. */
export const test = base.extend({
  baseURL: async ({}, use) => {
    await use(process.env.E2E_BO_BASE_URL);
  },
});
