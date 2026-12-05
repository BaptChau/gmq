// Monitoring : code d'incident (X-Request-Id et `code` dans toute erreur JSON), logs consultables
// par code, masquage des secrets dans logs.db et dans l'API, erreurs navigateur, /health.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import {
  demarrerBO, http, erreurAvecCode, connecterAdmin, exploitantActif, attendreLog,
  attendreEmail, jetonDuLien, attendre, CODE_INCIDENT, DEMO,
} from './outils.mjs';

let backend;
let req;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3251);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
});
afterAll(() => backend?.stop());

describe('/health', () => {
  it('200 {status:"ok", db:"ok"} avec X-Request-Id', async () => {
    const r = await req('GET', '/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok', db: 'ok' });
    expect(r.headers.get('x-request-id')).toMatch(CODE_INCIDENT);
  });
});

describe('code d’incident', () => {
  it('chaque réponse porte un X-Request-Id différent', async () => {
    const codes = new Set();
    for (const [m, c] of [['GET', '/api/config'], ['GET', '/api/config'], ['POST', '/api/auth/login'], ['GET', '/api/public/tarifs']]) {
      const r = await req(m, c, { body: m === 'POST' ? DEMO : undefined });
      expect(r.headers.get('x-request-id'), `${m} ${c}`).toMatch(CODE_INCIDENT);
      codes.add(r.headers.get('x-request-id'));
    }
    expect(codes.size).toBe(4);
  });

  it('`code` dans toute erreur JSON : 400, 401, 403, 404, 409', async () => {
    const e = await exploitantActif(backend, admin);
    erreurAvecCode(await e.post('/api/broutards', { numero: '' }), 400);
    erreurAvecCode(await req('POST', '/api/auth/login', { brut: '{"email":' }), 400);
    erreurAvecCode(await req('GET', '/api/broutards'), 401);
    erreurAvecCode(await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: 'faux-faux' } }), 401);
    erreurAvecCode(await e.get('/api/broutards/INCONNU'), 404);
    erreurAvecCode(await admin.get('/api/admin/exploitants/999999'), 404);
    for (const [m, chemin] of [['GET', '/api/nexiste-pas'], ['POST', '/api/broutards-inconnus/1'], ['GET', '/api/admin/nexiste-pas']]) {
      const inc = await req(m, chemin, { token: chemin.startsWith('/api/admin') ? admin.token : e.token });
      erreurAvecCode(inc, 404);
      expect(inc.body.error).toBe('Route introuvable');
    }
    await e.post('/api/broutards', { numero: 'DOUBLON', debut_engraissement: '2026-03-01' });
    erreurAvecCode(await e.post('/api/broutards', { numero: 'DOUBLON', debut_engraissement: '2026-03-01' }), 409);
    const r = await req('POST', '/api/auth/register', { body: { email: e.email, mot_de_passe: 'motdepasse' } });
    erreurAvecCode(r, 409);
  });
});

describe('logs consultables par l’admin', () => {
  let e;
  let code;
  beforeAll(async () => {
    e = await exploitantActif(backend, admin, { nom: 'Exploitation Logs' });
    await e.post('/api/broutards', { numero: 'FR-LOG', debut_engraissement: '2026-03-01' });
    const r = await e.post('/api/broutards/FR-LOG/pesees', { date: 'pas-une-date', poids: 300 });
    expect(r.status).toBe(400);
    code = r.body.code;
  });

  it('recherche par code : la requête, route en gabarit, exploitant', async () => {
    const items = await attendreLog(admin, code);
    const requete = items.find((x) => x.type === 'requete');
    expect(requete, JSON.stringify(items)).toMatchObject({
      code, methode: 'POST', route: '/api/broutards/:numero/pesees', statut: 400,
      niveau: expect.stringMatching(/^(info|alerte|erreur)$/),
      exploitant: { id: e.id, nom: 'Exploitation Logs' },
    });
    for (const k of ['id', 'ts', 'titre', 'duree_ms']) expect(requete, k).toHaveProperty(k);
  });

  it('réponse /logs : items, stats et compteurs', async () => {
    const r = await admin.get('/api/admin/logs?periode=24h');
    expect(r.status).toBe(200);
    expect(r.body.stats).toMatchObject({ requetes: expect.any(Number), erreurs_serveur: expect.any(Number) });
    expect(r.body.stats).toHaveProperty('p95_ms');
    expect(r.body.compteurs).toMatchObject({ tout: expect.any(Number), erreur: expect.any(Number), alerte: expect.any(Number), info: expect.any(Number) });
    expect(r.body.items.length).toBeGreaterThan(0);
  });

  it.each(['24h', '7j', '30j'])('periode=%s accepté', async (periode) => {
    expect((await admin.get(`/api/admin/logs?periode=${periode}`)).status).toBe(200);
  });

  it('sans periode (défaut 24h) → 200 ; periode hors liste → 400 avec code', async () => {
    expect((await admin.get('/api/admin/logs')).status).toBe(200);
    erreurAvecCode(await admin.get('/api/admin/logs?periode=1an'), 400);
  });

  it('filtres exploitant_id et q (nom/email de l’exploitant)', async () => {
    await attendreLog(admin, code);
    const parId = (await admin.get(`/api/admin/logs?periode=24h&exploitant_id=${e.id}`)).body.items;
    expect(parId.length).toBeGreaterThan(0);
    expect(parId.every((x) => x.exploitant?.id === e.id)).toBe(true);
    const parNom = (await admin.get(`/api/admin/logs?periode=24h&q=${encodeURIComponent('Exploitation Logs')}`)).body.items;
    expect(parNom.map((x) => x.code)).toContain(code);
  });

  it('/logs/:id : entrée complète + lies, et consultation journalisée', async () => {
    const [item] = await attendreLog(admin, code);
    const r = await admin.get(`/api/admin/logs/${item.id}`);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body)).toEqual(expect.arrayContaining([
      'id', 'ts', 'niveau', 'type', 'code', 'exploitant', 'methode', 'route', 'statut', 'duree_ms',
      'titre', 'message', 'trace', 'details', 'lies',
    ]));
    expect(r.body.code).toBe(code);
    expect(Array.isArray(r.body.lies)).toBe(true);
    for (const l of r.body.lies) expect(Object.keys(l)).toEqual(expect.arrayContaining(['ts', 'niveau', 'titre']));
    const journal = (await admin.get('/api/admin/journal?categorie=consultation&periode=7j')).body.items;
    expect(journal.some((j) => j.action === 'consultation_log')).toBe(true);
    erreurAvecCode(await admin.get('/api/admin/logs/99999999'), 404);
  });

  it('les événements de compte sont journalisés (connexion échouée, inscription, archivage)', async () => {
    await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: 'mauvais-mdp' } });
    await e.post('/api/broutards/FR-LOG/sortie', { motif: 'mort', date: '2026-04-01' });
    await attendre(1500);
    const ev = (await admin.get(`/api/admin/logs?periode=24h&type=evenement&exploitant_id=${e.id}`)).body.items;
    expect(ev.length, JSON.stringify(ev)).toBeGreaterThanOrEqual(2);
    expect(ev.every((x) => x.type === 'evenement')).toBe(true);
  });
});

describe('jamais de secrets dans les logs', () => {
  const MDP = 'Secret-Tres-Unique-4821';
  const MDP2 = 'Autre-Secret-Unique-9377';
  let secrets;

  beforeAll(async () => {
    const e = await exploitantActif(backend, admin, { mot_de_passe: MDP });
    await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: 'Faux-Secret-Unique-5555' } });
    const ok = await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: MDP } });
    await req('GET', '/api/broutards', { token: ok.body.token });
    await req('POST', '/api/auth/mot-de-passe-oublie', { body: { email: e.email } });
    const jeton = jetonDuLien(await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`)));
    const fin = await req('POST', '/api/auth/nouveau-mot-de-passe', { body: { jeton, mot_de_passe: MDP2 } });
    expect(fin.status).toBe(204);
    const dernier = await req('GET', '/api/broutards', { token: admin.token }); // jeton admin envoyé à une route exploitant
    await attendreLog(admin, dernier.headers.get('x-request-id'));
    await attendre(1500); // laisse passer une écriture groupée de plus
    secrets = { MDP, MDP2, 'Faux-Secret-Unique-5555': 'Faux-Secret-Unique-5555', jetonExploitant: ok.body.token, jetonAdmin: admin.token, jetonReset: jeton };
  });

  it('logs.db (et son WAL) ne contient ni mot de passe, ni jeton, ni en-tête Authorization', () => {
    const fichiers = [backend.logsDbPath, `${backend.logsDbPath}-wal`].filter(existsSync);
    expect(fichiers.length, `pas de base de logs à ${backend.logsDbPath}`).toBeGreaterThan(0);
    const contenu = fichiers.map((f) => readFileSync(f).toString('latin1')).join('\n');
    expect(contenu.length).toBeGreaterThan(0);
    for (const [nom, valeur] of Object.entries(secrets)) {
      expect(contenu.includes(valeur), `${nom} trouvé dans logs.db`).toBe(false);
      // Les jetons JWT : on vérifie aussi leur signature seule
      if (valeur.split('.').length === 3) expect(contenu.includes(valeur.split('.')[2]), `${nom} (signature) dans logs.db`).toBe(false);
    }
    expect(/Bearer\s+ey/.test(contenu)).toBe(false);
    expect(/"authorization"/i.test(contenu)).toBe(false);
  });

  it('l’API des logs ne renvoie aucun de ces secrets', async () => {
    const liste = await admin.get('/api/admin/logs?periode=24h&limite=500');
    let tout = JSON.stringify(liste.body);
    for (const it of liste.body.items.slice(0, 60)) tout += JSON.stringify((await admin.get(`/api/admin/logs/${it.id}`)).body);
    for (const [nom, valeur] of Object.entries(secrets)) expect(tout.includes(valeur), `${nom} dans l’API des logs`).toBe(false);
    expect(/Bearer\s+ey/.test(tout)).toBe(false);
  });
});

describe('erreurs navigateur : POST /api/logs/client', () => {
  it('204 sans jeton, enregistrée en type navigateur niveau alerte', async () => {
    const message = `TypeError: test-navigateur-${Date.now()}`;
    const r = await req('POST', '/api/logs/client', { body: { message, trace: 'at x (app.js:1:1)', page: '/mes-broutards', navigateur: 'Chrome' } });
    expect(r.status).toBe(204);
    let trouve;
    for (let i = 0; i < 50 && !trouve; i++) {
      const items = (await admin.get('/api/admin/logs?periode=24h&type=navigateur')).body.items || [];
      trouve = items.find((x) => x.code === r.headers.get('x-request-id')) || items[0];
      if (!trouve) await attendre(200);
    }
    expect(trouve).toMatchObject({ type: 'navigateur', niveau: 'alerte' });
  });

  it('corps de plus de 8 Ko refusé', async () => {
    const r = await req('POST', '/api/logs/client', { body: { message: 'x'.repeat(9 * 1024), page: '/' } });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
    expect(r.body.code).toMatch(CODE_INCIDENT);
  });

  it('plus de 20 par minute depuis une même IP → 429', async () => {
    const statuts = [];
    for (let i = 0; i < 25; i++) statuts.push((await req('POST', '/api/logs/client', { body: { message: `rafale ${i}`, page: '/' } })).status);
    expect(statuts.slice(0, 18).every((s) => s === 204), statuts.join(',')).toBe(true);
    expect(statuts).toContain(429);
  });
});
