import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { requete, emailUnique, DEMO, nouveauCompte } from './client.mjs';
import { JWT_SECRET_TEST } from '../helpers/backend.mjs';

// Le secret n'est connu que si la suite a démarré le backend elle-même.
const secretConnu = !process.env.API_URL;

// Jeton JWT HS256 signé avec un secret arbitraire (pour tester un faux jeton).
function jetonForge(charge, secret) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const entete = b64({ alg: 'HS256', typ: 'JWT' });
  const corps = b64({ iat: Math.floor(Date.now() / 1000), ...charge });
  const signature = createHmac('sha256', secret).update(`${entete}.${corps}`).digest('base64url');
  return `${entete}.${corps}.${signature}`;
}

describe('santé et configuration', () => {
  it('GET /health répond ok', async () => {
    const r = await requete('GET', '/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok' });
  });

  it('GET /api/config est public et donne le rendement par défaut et le sélecteur', async () => {
    const r = await requete('GET', '/api/config');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ rendement_defaut: 58, rendements: [55, 58, 60] });
  });
});

describe('inscription', () => {
  it('crée un compte (201) avec jeton, email normalisé et nom', async () => {
    const email = emailUnique('Inscription');
    const r = await requete('POST', '/api/auth/register', {
      body: { email: `  ${email.toUpperCase()}  `, mot_de_passe: 'secret1', nom: '  GAEC des Prés ' },
    });
    expect(r.status).toBe(201);
    expect(typeof r.body.token).toBe('string');
    expect(r.body.token.split('.')).toHaveLength(3);
    expect(r.body.exploitant).toMatchObject({ id: expect.any(Number), email: email.toLowerCase(), nom: 'GAEC des Prés' });
    expect(r.body.exploitant).not.toHaveProperty('mot_de_passe');
  });

  it('le nom est facultatif (null)', async () => {
    const r = await requete('POST', '/api/auth/register', { body: { email: emailUnique(), mot_de_passe: 'secret1' } });
    expect(r.status).toBe(201);
    expect(r.body.exploitant.nom).toBeNull();
  });

  it.each([
    ['email absent', { mot_de_passe: 'secret1' }],
    ['email sans @', { email: 'pas-un-email', mot_de_passe: 'secret1' }],
    ['email sans domaine', { email: 'a@b', mot_de_passe: 'secret1' }],
    ['email avec espace', { email: 'a b@exemple.fr', mot_de_passe: 'secret1' }],
  ])('refuse un %s (400)', async (_, body) => {
    const r = await requete('POST', '/api/auth/register', { body });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/email/i);
  });

  it.each([
    ['absent', undefined],
    ['vide', ''],
    ['de 5 caractères', '12345'],
  ])('refuse un mot de passe %s (400)', async (_, mot_de_passe) => {
    const r = await requete('POST', '/api/auth/register', { body: { email: emailUnique(), mot_de_passe } });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/mot de passe/i);
  });

  it('accepte un mot de passe de 6 caractères exactement', async () => {
    const r = await requete('POST', '/api/auth/register', { body: { email: emailUnique(), mot_de_passe: '123456' } });
    expect(r.status).toBe(201);
  });

  it('refuse un email déjà utilisé (409), quelle que soit la casse', async () => {
    const email = emailUnique('doublon');
    expect((await requete('POST', '/api/auth/register', { body: { email, mot_de_passe: 'secret1' } })).status).toBe(201);
    const r = await requete('POST', '/api/auth/register', { body: { email, mot_de_passe: 'autre12' } });
    expect(r.status).toBe(409);
    expect(r.body.error).toBeTruthy();
    const r2 = await requete('POST', '/api/auth/register', { body: { email: email.toUpperCase(), mot_de_passe: 'autre12' } });
    expect(r2.status).toBe(409);
  });

  it("refuse de réinscrire le compte de démonstration (409)", async () => {
    const r = await requete('POST', '/api/auth/register', { body: { email: DEMO.email, mot_de_passe: 'nimporte' } });
    expect(r.status).toBe(409);
  });
});

describe('connexion', () => {
  it('connecte le compte de démonstration du seed', async () => {
    const r = await requete('POST', '/api/auth/login', { body: DEMO });
    expect(r.status).toBe(200);
    expect(typeof r.body.token).toBe('string');
    expect(r.body.exploitant).toMatchObject({ email: DEMO.email, nom: 'GAEC de démonstration' });
  });

  it('connecte un compte fraîchement créé (email insensible à la casse et aux espaces)', async () => {
    const email = emailUnique();
    await requete('POST', '/api/auth/register', { body: { email, mot_de_passe: 'secret1', nom: 'Ferme' } });
    const r = await requete('POST', '/api/auth/login', { body: { email: ` ${email.toUpperCase()} `, mot_de_passe: 'secret1' } });
    expect(r.status).toBe(200);
    expect(r.body.exploitant).toMatchObject({ email, nom: 'Ferme' });
  });

  it.each([
    ['mauvais mot de passe', { email: DEMO.email, mot_de_passe: 'demo124' }],
    ['email inconnu', { email: 'inconnu@exemple.fr', mot_de_passe: 'demo123' }],
    ['corps vide', {}],
  ])('refuse un %s (401)', async (_, body) => {
    const r = await requete('POST', '/api/auth/login', { body });
    expect(r.status).toBe(401);
    expect(r.body).not.toHaveProperty('token');
    expect(r.body.error).toBeTruthy();
  });
});

describe('/api/auth/me et jetons', () => {
  it('renvoie le compte connecté', async () => {
    const api = await nouveauCompte('Ferme du Me');
    const r = await api.get('/api/auth/me');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: api.compte.id, email: api.email, nom: 'Ferme du Me' });
  });

  it('le jeton de connexion vaut celui de l’inscription', async () => {
    const api = await nouveauCompte();
    const login = await requete('POST', '/api/auth/login', { body: { email: api.email, mot_de_passe: 'motdepasse' } });
    const r = await requete('GET', '/api/auth/me', { token: login.body.token });
    expect(r.status).toBe(200);
    expect(r.body.id).toBe(api.compte.id);
  });

  it('401 sans jeton', async () => {
    const r = await requete('GET', '/api/auth/me');
    expect(r.status).toBe(401);
    expect(r.body.error).toBeTruthy();
  });

  it.each([
    ['jeton illisible', { Authorization: 'Bearer nimportequoi' }],
    ['schéma autre que Bearer', { Authorization: 'Basic ZGVtbzpkZW1vMTIz' }],
    ['Bearer vide', { Authorization: 'Bearer ' }],
    ['jeton signé avec un autre secret', { Authorization: `Bearer ${jetonForge({ id: 1, email: DEMO.email }, 'pas-le-bon-secret')}` }],
  ])('401 avec un %s', async (_, headers) => {
    const r = await requete('GET', '/api/auth/me', { headers });
    expect(r.status).toBe(401);
  });

  it.runIf(secretConnu)('401 avec un jeton bien signé mais expiré', async () => {
    const api = await nouveauCompte();
    const jeton = jetonForge({ id: api.compte.id, email: api.email, exp: Math.floor(Date.now() / 1000) - 60 }, JWT_SECRET_TEST);
    expect((await requete('GET', '/api/auth/me', { token: jeton })).status).toBe(401);
    expect((await requete('GET', '/api/broutards', { token: jeton })).status).toBe(401);
  });

  it.runIf(secretConnu)('/me : 401 pour un jeton valide dont le compte n’existe pas', async () => {
    const jeton = jetonForge({ id: 987654, email: 'fantome@exemple.fr', exp: Math.floor(Date.now() / 1000) + 600 }, JWT_SECRET_TEST);
    expect((await requete('GET', '/api/auth/me', { token: jeton })).status).toBe(401);
  });

  it('401 sur les routes métier sans jeton', async () => {
    for (const [method, chemin] of [
      ['GET', '/api/meres'],
      ['POST', '/api/meres'],
      ['GET', '/api/broutards'],
      ['GET', '/api/broutards/FR3001'],
      ['POST', '/api/broutards'],
      ['POST', '/api/broutards/FR3001/pesees'],
      ['POST', '/api/broutards/FR3001/sortie'],
      ['DELETE', '/api/broutards/FR3001/sortie'],
      ['DELETE', '/api/broutards/FR3001'],
      ['DELETE', '/api/pesees/1'],
    ]) {
      const r = await requete(method, chemin, { body: method === 'POST' ? {} : undefined });
      expect(r.status, `${method} ${chemin}`).toBe(401);
    }
  });

  it('401 sur les routes métier avec un jeton invalide', async () => {
    const r = await requete('GET', '/api/broutards', { token: 'invalide' });
    expect(r.status).toBe(401);
  });
});
