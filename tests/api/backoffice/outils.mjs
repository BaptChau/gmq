// Outils des suites back-office : un backend dédié par fichier (VALIDATION_INSCRIPTIONS=true),
// client HTTP, connexion admin avec TOTP, boîte d'envoi des emails, attente des logs.
import { expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { demarrerBackend, creerAdmin } from '../../helpers/backend.mjs';
import { codePourPas, pasCourant, attendreDebutDePas } from '../../helpers/totp.mjs';

/** Code d'incident : XXXX-XX, alphabet sans 0/O/1/I/L. */
export const CODE_INCIDENT = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{2}$/;
export const DEMO = { email: 'demo@gmq.fr', mot_de_passe: 'demo123' };
export const aujourdhui = () => new Date().toISOString().slice(0, 10);
export const dansNJours = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
export const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Backend dédié (build déjà fait par le globalSetup). Ports distincts par fichier pour éviter les collisions. */
export function demarrerBO(portDebut, env = {}) {
  return demarrerBackend({ portDebut, construire: false, env: { VALIDATION_INSCRIPTIONS: 'true', ...env } });
}

/** Client HTTP brut sur une instance. */
export function http(base) {
  async function req(method, chemin, { body, token, headers = {}, brut } = {}) {
    const res = await fetch(base + chemin, {
      method,
      headers: {
        ...(body !== undefined || brut !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: brut ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const texte = await res.text();
    let corps = texte;
    try {
      corps = texte ? JSON.parse(texte) : null;
    } catch {
      /* pas du JSON (CSV, HTML) */
    }
    return { status: res.status, body: corps, texte, headers: res.headers };
  }
  const avec = (token) => ({
    token,
    get: (c, o = {}) => req('GET', c, { ...o, token }),
    post: (c, body, o = {}) => req('POST', c, { ...o, body, token }),
    put: (c, body, o = {}) => req('PUT', c, { ...o, body, token }),
    delete: (c, o = {}) => req('DELETE', c, { ...o, token }),
  });
  return { req, avec };
}

/** Erreur JSON avec `code` d'incident identique à l'en-tête X-Request-Id. */
export function erreurAvecCode(r, status) {
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  expect(r.headers.get('content-type') || '').toMatch(/application\/json/);
  expect(typeof r.body?.error).toBe('string');
  expect(r.body.code).toMatch(CODE_INCIDENT);
  expect(r.headers.get('x-request-id')).toBe(r.body.code);
}

/** Crée un admin, fait l'enrôlement TOTP et renvoie un client admin connecté. */
export async function connecterAdmin(backend, identifiant = `admin-${randomUUID().slice(0, 6)}`) {
  const { req, avec } = http(backend.url);
  const activation = await creerAdmin(backend, identifiant);
  const login = await req('POST', '/api/admin/login', { body: { identifiant, code: activation } });
  expect(login.status, JSON.stringify(login.body)).toBe(200);
  const { jeton, secret } = login.body.enrolement;
  await attendreDebutDePas();
  const pasEnrolement = pasCourant();
  const enr = await req('POST', '/api/admin/enrolement', { body: { code: codePourPas(secret, pasEnrolement) }, token: jeton });
  expect(enr.status, JSON.stringify(enr.body)).toBe(200);
  return { ...avec(enr.body.token), admin: enr.body.admin, secret, identifiant, activation, pasEnrolement };
}

/** Inscrit un exploitant (renvoie email, mot de passe et id lu côté admin). */
export async function inscrire(backend, admin, { nom = 'Ferme de test', mot_de_passe = 'motdepasse-1' } = {}) {
  const { req } = http(backend.url);
  const email = `bo-${randomUUID().slice(0, 8)}@exemple.fr`;
  const r = await req('POST', '/api/auth/register', { body: { email, mot_de_passe, nom } });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const liste = await admin.get(`/api/admin/exploitants?q=${encodeURIComponent(email)}`);
  const item = liste.body.items.find((e) => e.email === email);
  expect(item, `exploitant ${email} introuvable côté admin`).toBeTruthy();
  return { email, mot_de_passe, nom, id: item.id, inscription: r };
}

/** Inscrit, valide et connecte un exploitant : renvoie un client exploitant. */
export async function exploitantActif(backend, admin, options) {
  const e = await inscrire(backend, admin, options);
  const v = await admin.post(`/api/admin/exploitants/${e.id}/valider`, {});
  expect(v.status, JSON.stringify(v.body)).toBeLessThan(300);
  const { req, avec } = http(backend.url);
  const login = await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: e.mot_de_passe } });
  expect(login.status, JSON.stringify(login.body)).toBe(200);
  return { ...e, ...avec(login.body.token) };
}

/** Emails écrits dans MAIL_OUTBOX_DIR ({to, subject, text, html, ts}). */
export function emails(backend) {
  return readdirSync(backend.outbox)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(backend.outbox, f), 'utf-8')))
    .sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}
const destinataire = (m) => (Array.isArray(m.to) ? m.to.join(',') : String(m.to));

export async function attendreEmail(backend, a, filtre = () => true, timeoutMs = 5000) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const trouves = emails(backend).filter((m) => destinataire(m).includes(a) && filtre(m));
    if (trouves.length) return trouves.at(-1);
    await attendre(100);
  }
  throw new Error(`Aucun email pour ${a} après ${timeoutMs} ms (boîte : ${JSON.stringify(emails(backend).map((m) => [m.to, m.subject]))})`);
}
export const emailsPour = (backend, a) => emails(backend).filter((m) => destinataire(m).includes(a));

/** Jeton de nouveau mot de passe contenu dans le lien d'un email. */
export function jetonDuLien(mail) {
  const m = `${mail.text || ''} ${mail.html || ''}`.match(/[?&]jeton=([^\s"'&<>]+)/);
  if (!m) throw new Error(`Pas de lien ?jeton= dans l'email : ${mail.text}`);
  return decodeURIComponent(m[1]);
}

/** Attend qu'une requête (par son code) apparaisse dans les logs admin (écriture groupée). */
export async function attendreLog(admin, code, timeoutMs = 10_000) {
  const limite = Date.now() + timeoutMs;
  let dernier;
  while (Date.now() < limite) {
    dernier = await admin.get(`/api/admin/logs?code=${code}&periode=24h`);
    if (dernier.status === 200 && dernier.body.items?.length) return dernier.body.items;
    await attendre(200);
  }
  throw new Error(`Code ${code} absent des logs après ${timeoutMs} ms : ${dernier?.status} ${JSON.stringify(dernier?.body).slice(0, 300)}`);
}
