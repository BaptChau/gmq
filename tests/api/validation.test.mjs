// Validation stricte des entrées (branche fix/validation-api).
// Ces tests décrivent le comportement CORRIGÉ : ils échouent volontairement sur master
// et sur feature/back-typescript, qui acceptent ces entrées invalides.
import { describe, it, expect, beforeAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { baseUrl, nouveauCompte, creerBroutard, requete } from './client.mjs';
import { JWT_SECRET_TEST } from '../helpers/backend.mjs';

const secretConnu = !process.env.API_URL;

/** Réponse d'erreur attendue : bon code, JSON, { error: string non vide }. */
function erreurJson(r, status) {
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  expect(r.headers.get('content-type') || '').toMatch(/application\/json/);
  expect(typeof r.body?.error).toBe('string');
  expect(r.body.error.length).toBeGreaterThan(0);
}

async function corpsBrut(method, chemin, texte, token) {
  const res = await fetch(baseUrl() + chemin, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: texte,
  });
  const brut = await res.text();
  let body = brut;
  try {
    body = JSON.parse(brut);
  } catch {
    /* corps non JSON : laissé brut pour le message d'échec */
  }
  return { status: res.status, headers: res.headers, body };
}

function jeton(charge, secret) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tete = b64({ alg: 'HS256', typ: 'JWT' });
  const corps = b64({ iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, ...charge });
  return `${tete}.${corps}.${createHmac('sha256', secret).update(`${tete}.${corps}`).digest('base64url')}`;
}

let api;
let mere;
beforeAll(async () => {
  api = await nouveauCompte('Validation');
  mere = (await api.post('/api/meres', { numero: 'VAL-MERE' })).body;
  await creerBroutard(api, { numero: 'V-EN-COURS', debut: '2026-03-01', mere_id: mere.id });
  await creerBroutard(api, { numero: 'V-ARCHIVE', debut: '2026-03-01', pesees: [{ date: '2026-03-01', poids: 280 }] });
  await api.post('/api/broutards/V-ARCHIVE/sortie', { motif: 'vendu', date: '2026-06-01' });
});

describe('PUT /api/broutards/:numero', () => {
  it.each([
    ['sans debut_engraissement', { rendement: 55 }],
    ['avec debut_engraissement vide', { debut_engraissement: '' }],
    ['avec debut_engraissement « hier »', { debut_engraissement: 'hier' }],
    ['avec debut_engraissement impossible (30 février)', { debut_engraissement: '2026-02-30' }],
    ['avec mere_id objet', { debut_engraissement: '2026-03-01', mere_id: { id: 1 } }],
    ['avec mere_id négatif', { debut_engraissement: '2026-03-01', mere_id: -1 }],
    ['avec mere_id texte non numérique', { debut_engraissement: '2026-03-01', mere_id: 'abc' }],
  ])('400 %s, et rien ne change', async (_, body) => {
    const avant = (await api.get('/api/broutards/V-EN-COURS')).body;
    erreurJson(await api.put('/api/broutards/V-EN-COURS', body), 400);
    expect((await api.get('/api/broutards/V-EN-COURS')).body).toEqual(avant);
  });

  it('broutard inconnu : 400 sans date (validation d’abord), 404 avec un corps valide', async () => {
    erreurJson(await api.put('/api/broutards/INCONNU', { rendement: 55 }), 400);
    erreurJson(await api.put('/api/broutards/INCONNU', { debut_engraissement: '2026-03-01' }), 404);
  });

  it('409 sur un broutard archivé, même avec un corps valide', async () => {
    const avant = (await api.get('/api/broutards/V-ARCHIVE')).body;
    erreurJson(await api.put('/api/broutards/V-ARCHIVE', { debut_engraissement: '2026-02-01', rendement: 60 }), 409);
    expect((await api.get('/api/broutards/V-ARCHIVE')).body).toEqual(avant);
  });

  it('reste possible une fois le broutard remis en cours', async () => {
    await creerBroutard(api, { numero: 'V-RESTAURE', debut: '2026-03-01' });
    await api.post('/api/broutards/V-RESTAURE/sortie', { motif: 'mort', date: '2026-04-01' });
    erreurJson(await api.put('/api/broutards/V-RESTAURE', { debut_engraissement: '2026-02-01' }), 409);
    await api.delete('/api/broutards/V-RESTAURE/sortie');
    const r = await api.put('/api/broutards/V-RESTAURE', { debut_engraissement: '2026-02-01' });
    expect(r.status).toBe(200);
    expect(r.body.debut_engraissement).toBe('2026-02-01');
  });

  it('un PUT valide fonctionne toujours (date bissextile, mère, rendement)', async () => {
    const r = await api.put('/api/broutards/V-EN-COURS', { debut_engraissement: '2024-02-29', mere_id: mere.id, rendement: 55 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ debut_engraissement: '2024-02-29', mere_id: mere.id, rendement: 55 });
    const r2 = await api.put('/api/broutards/V-EN-COURS', { debut_engraissement: '2026-03-01', mere_id: null, rendement: null });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ debut_engraissement: '2026-03-01', mere_id: null, rendement: null });
  });
});

describe('POST /api/broutards', () => {
  it.each([
    ['numero vide', { numero: '' }],
    ['numero blanc', { numero: '   ' }],
    ['numero booléen', { numero: true }],
    ['numero objet', { numero: { a: 1 } }],
    ['numero nombre', { numero: 3001 }],
    ['debut_engraissement « hier »', { debut_engraissement: 'hier' }],
    ['debut_engraissement impossible (30 février)', { debut_engraissement: '2026-02-30' }],
    ['mere_id objet', { mere_id: { id: 1 } }],
    ['mere_id négatif', { mere_id: -1 }],
    ['mere_id texte non numérique', { mere_id: 'abc' }],
  ])('400 avec %s, rien n’est créé', async (_, surcharge) => {
    const avant = (await api.get('/api/broutards')).body.length;
    erreurJson(await api.post('/api/broutards', { numero: 'V-NOUVEAU', debut_engraissement: '2026-03-01', ...surcharge }), 400);
    expect((await api.get('/api/broutards')).body.length).toBe(avant);
  });

  it('une création valide fonctionne toujours (mère absente, null ou existante)', async () => {
    for (const [numero, mere_id] of [['V-OK-1', undefined], ['V-OK-2', null], ['V-OK-3', mere.id]]) {
      const r = await api.post('/api/broutards', { numero, debut_engraissement: '2024-02-29', ...(mere_id !== undefined ? { mere_id } : {}) });
      expect(r.status, numero).toBe(201);
    }
  });
});

describe('valeurs numériques en texte : toujours acceptées', () => {
  it('mere_id "2" (texte numérique) en POST et PUT', async () => {
    const r = await api.post('/api/broutards', { numero: 'V-MERE-TEXTE', debut_engraissement: '2026-03-01', mere_id: String(mere.id) });
    expect(r.status).toBe(201);
    expect(r.body.mere_numero).toBe('VAL-MERE');
    const r2 = await api.put('/api/broutards/V-MERE-TEXTE', { debut_engraissement: '2026-03-01', mere_id: String(mere.id) });
    expect(r2.status).toBe(200);
    expect(r2.body.mere_numero).toBe('VAL-MERE');
  });

  it('poids "340" (texte numérique) pour une pesée', async () => {
    await creerBroutard(api, { numero: 'V-POIDS-TEXTE' });
    const r = await api.post('/api/broutards/V-POIDS-TEXTE/pesees', { date: '2026-03-01', poids: '340' });
    expect(r.status).toBe(201);
    expect(Number(r.body.poids)).toBe(340);
  });
});

describe('POST /api/broutards/:numero/pesees', () => {
  it.each([
    ['date « hier »', { date: 'hier', poids: 300 }],
    ['date impossible (30 février)', { date: '2026-02-30', poids: 300 }],
    ['poids nul', { date: '2026-04-01', poids: 0 }],
    ['poids négatif', { date: '2026-04-01', poids: -5 }],
    ['poids « NaN »', { date: '2026-04-01', poids: 'NaN' }],
    ['poids texte non numérique', { date: '2026-04-01', poids: 'lourd' }],
    ['poids carcasse négatif', { date: '2026-04-01', poids: -270, type: 'carcasse' }],
  ])('400 avec %s, aucune pesée ajoutée', async (_, body) => {
    erreurJson(await api.post('/api/broutards/V-EN-COURS/pesees', body), 400);
    expect((await api.get('/api/broutards/V-EN-COURS')).body.nb_pesees).toBe(0);
  });

  it('une pesée valide fonctionne toujours (décimale, carcasse)', async () => {
    await creerBroutard(api, { numero: 'V-PESEES' });
    expect((await api.post('/api/broutards/V-PESEES/pesees', { date: '2026-03-01', poids: 280.5 })).status).toBe(201);
    expect((await api.post('/api/broutards/V-PESEES/pesees', { date: '2026-06-15', poids: 270, type: 'carcasse' })).status).toBe(201);
  });
});

describe('mères : numéro obligatoire et textuel', () => {
  it.each([
    ['vide', ''],
    ['booléen', true],
    ['objet', { a: 1 }],
    ['nombre', 2203],
  ])('POST et PUT : 400 avec un numéro %s', async (_, numero) => {
    erreurJson(await api.post('/api/meres', { numero }), 400);
    erreurJson(await api.put(`/api/meres/${mere.id}`, { numero }), 400);
    expect((await api.get('/api/meres')).body).toEqual([expect.objectContaining({ id: mere.id, numero: 'VAL-MERE' })]);
  });
});

describe('corps JSON mal formé', () => {
  it.each([
    ['POST /api/auth/login', 'POST', '/api/auth/login', false],
    ['POST /api/auth/register', 'POST', '/api/auth/register', false],
    ['POST /api/broutards', 'POST', '/api/broutards', true],
    ['POST /api/broutards/:numero/pesees', 'POST', '/api/broutards/V-EN-COURS/pesees', true],
    ['PUT /api/meres/:id', 'PUT', '/api/meres/1', true],
  ])('%s → 400 JSON « Corps de requête JSON invalide »', async (_, method, chemin, authentifie) => {
    const r = await corpsBrut(method, chemin, '{"numero":', authentifie ? api.token : undefined);
    erreurJson(r, 400);
    expect(r.body.error).toBe('Corps de requête JSON invalide');
  });
});

describe('corps trop volumineux', () => {
  it('413 JSON « Corps de requête trop volumineux »', async () => {
    const enorme = JSON.stringify({ numero: 'V-ENORME', debut_engraissement: '2026-03-01', bourrage: 'x'.repeat(2_000_000) });
    const r = await corpsBrut('POST', '/api/broutards', enorme, api.token);
    erreurJson(r, 413);
    expect(r.body.error).toBe('Corps de requête trop volumineux');
    expect((await api.get('/api/broutards/V-ENORME')).status).toBe(404);
  });
});

describe('jeton bien signé mais sans id numérique', () => {
  it.runIf(secretConnu).each([
    ['sans id', { email: 'x@exemple.fr' }],
    ['id textuel', { id: 'abc', email: 'x@exemple.fr' }],
    ['id null', { id: null }],
    ['id objet', { id: { $ne: 0 } }],
  ])('401 (%s) sur /me et sur les routes métier', async (_, charge) => {
    const t = jeton(charge, JWT_SECRET_TEST);
    erreurJson(await requete('GET', '/api/auth/me', { token: t }), 401);
    erreurJson(await requete('GET', '/api/broutards', { token: t }), 401);
    erreurJson(await requete('GET', '/api/meres', { token: t }), 401);
  });

  it.runIf(secretConnu)('un jeton forgé avec un id numérique valide reste accepté', async () => {
    const t = jeton({ id: api.compte.id, email: api.email }, JWT_SECRET_TEST);
    expect((await requete('GET', '/api/auth/me', { token: t })).status).toBe(200);
  });
});
