// Authentification du back-office : code d'activation (CLI), enrôlement TOTP, connexion,
// anti-rejeu, limitation des essais, et étanchéité avec les jetons exploitants.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { creerAdmin } from '../../helpers/backend.mjs';
import { codeTotp, codePourPas, pasCourant, attendreDebutDePas } from '../../helpers/totp.mjs';
import { demarrerBO, http, erreurAvecCode, connecterAdmin, DEMO } from './outils.mjs';

let backend;
let req;
beforeAll(async () => {
  backend = await demarrerBO(3221);
  ({ req } = http(backend.url));
});
afterAll(() => backend?.stop());

const MESSAGE_ECHEC = 'Identifiant ou code incorrect';

describe('création et enrôlement d’un admin', () => {
  let activation;
  let enrolement;
  let token;
  let pasEnrolement;

  it('la commande admin affiche un code d’activation XXXX-XXXX-XXXX-XXXX', async () => {
    activation = await creerAdmin(backend, 'alice', 'Alice Test');
    expect(activation).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
  });

  it('première connexion avec le code d’activation → enrôlement (jeton, secret, uri otpauth)', async () => {
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'alice', code: activation } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).not.toHaveProperty('token');
    enrolement = r.body.enrolement;
    expect(enrolement).toMatchObject({ jeton: expect.any(String), secret: expect.stringMatching(/^[A-Z2-7]+=*$/) });
    expect(enrolement.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(decodeURIComponent(enrolement.uri)).toContain(enrolement.secret);
  });

  it('le jeton d’enrôlement ne donne pas accès au back-office', async () => {
    expect((await req('GET', '/api/admin/me', { token: enrolement.jeton })).status).toBe(401);
    expect((await req('GET', '/api/admin/exploitants', { token: enrolement.jeton })).status).toBe(401);
  });

  it('enrôlement refusé avec un mauvais code TOTP → 400 avec essais_restants', async () => {
    const faux = codeTotp(enrolement.secret) === '000000' ? '111111' : '000000';
    const r = await req('POST', '/api/admin/enrolement', { body: { code: faux }, token: enrolement.jeton });
    erreurAvecCode(r, 400);
    expect(r.body.essais_restants).toEqual(expect.any(Number));
    expect(r.body).not.toHaveProperty('token');
  });

  it('enrôlement avec le code TOTP calculé → jeton admin et {id, identifiant, nom}', async () => {
    await attendreDebutDePas();
    pasEnrolement = pasCourant();
    const r = await req('POST', '/api/admin/enrolement', { body: { code: codePourPas(enrolement.secret, pasEnrolement) }, token: enrolement.jeton });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.admin).toEqual({ id: expect.any(Number), identifiant: 'alice', nom: 'Alice Test' });
    token = r.body.token;
    const me = await req('GET', '/api/admin/me', { token });
    expect(me.status).toBe(200);
    expect(me.body).toEqual(r.body.admin);
  });

  it('le code d’activation ne sert qu’une fois', async () => {
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'alice', code: activation } });
    erreurAvecCode(r, 401);
    expect(r.body).not.toHaveProperty('enrolement');
  });

  it('un code TOTP déjà utilisé est refusé (anti-rejeu), le suivant est accepté', async () => {
    const dejaUtilise = codePourPas(enrolement.secret, pasEnrolement);
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'alice', code: dejaUtilise } });
    expect(r.status).toBe(401);
    // Pas suivant (tolérance d'horloge ±1 pas) : nouveau code, accepté
    const suivant = codePourPas(enrolement.secret, pasEnrolement + 1);
    const r2 = await req('POST', '/api/admin/login', { body: { identifiant: 'alice', code: suivant } });
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    expect(r2.body.admin).toMatchObject({ identifiant: 'alice' });
    expect((await req('GET', '/api/admin/me', { token: r2.body.token })).status).toBe(200);
    // Et ce code-là ne repasse pas non plus
    expect((await req('POST', '/api/admin/login', { body: { identifiant: 'alice', code: suivant } })).status).toBe(401);
  });
});

describe('npm run admin sur un admin existant', () => {
  it('réinitialise le TOTP et ferme les sessions ; le nouveau code d’activation relance l’enrôlement', async () => {
    const dora = await connecterAdmin(backend, 'dora');
    expect((await dora.get('/api/admin/me')).status).toBe(200);
    const nouveau = await creerAdmin(backend, 'dora');
    expect(nouveau).not.toBe(dora.activation);
    // Ancienne session fermée
    erreurAvecCode(await dora.get('/api/admin/me'), 401);
    // Ancien secret TOTP inutilisable
    const ancien = await req('POST', '/api/admin/login', { body: { identifiant: 'dora', code: codePourPas(dora.secret, dora.pasEnrolement + 1) } });
    expect(ancien.status).toBe(401);
    expect(ancien.body).not.toHaveProperty('token');
    // Nouveau code d'activation : nouvel enrôlement avec un nouveau secret
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'dora', code: nouveau } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.enrolement.secret).not.toBe(dora.secret);
  });
});

describe('échecs de connexion', () => {
  it('mauvais code → 401 « Identifiant ou code incorrect » avec essais_restants et code', async () => {
    const { secret } = await connecterAdmin(backend, 'bruno');
    const faux = codeTotp(secret, 5);
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'bruno', code: faux } });
    erreurAvecCode(r, 401);
    expect(r.body.error).toBe(MESSAGE_ECHEC);
    expect(r.body.essais_restants).toEqual(expect.any(Number));
    expect(r.body).not.toHaveProperty('token');
  });

  it('identifiant inconnu → même réponse 401 (pas d’indice)', async () => {
    const r = await req('POST', '/api/admin/login', { body: { identifiant: 'personne', code: '123456' } });
    erreurAvecCode(r, 401);
    expect(r.body.error).toBe(MESSAGE_ECHEC);
  });

  it('5 échecs en 15 min → 429, même avec le bon code ensuite', async () => {
    const { secret, pasEnrolement: pasCarla } = await connecterAdmin(backend, 'carla');
    const restants = [];
    let dernier;
    for (let i = 0; i < 5; i++) {
      dernier = await req('POST', '/api/admin/login', { body: { identifiant: 'carla', code: codeTotp(secret, 7) } });
      if (dernier.status === 401) restants.push(dernier.body.essais_restants);
      else break;
    }
    // Les essais restants décroissent
    for (let i = 1; i < restants.length; i++) expect(restants[i]).toBeLessThan(restants[i - 1]);
    const bloque = await req('POST', '/api/admin/login', { body: { identifiant: 'carla', code: codePourPas(secret, pasCarla + 1) } });
    erreurAvecCode(bloque, 429);
    expect(bloque.body).not.toHaveProperty('token');
  });
});

describe('/api/admin réservé aux admins', () => {
  const ROUTES = [
    ['GET', '/api/admin/me'],
    ['GET', '/api/admin/tableau-de-bord?periode=7j'],
    ['GET', '/api/admin/exploitants'],
    ['GET', '/api/admin/exploitants/1'],
    ['GET', '/api/admin/exploitants/1/activite'],
    ['GET', '/api/admin/exploitants/1/broutards'],
    ['GET', '/api/admin/exploitants/1/journal'],
    ['POST', '/api/admin/exploitants/1/valider'],
    ['POST', '/api/admin/exploitants/1/refuser'],
    ['POST', '/api/admin/exploitants/1/geler'],
    ['POST', '/api/admin/exploitants/1/reactiver'],
    ['POST', '/api/admin/exploitants/1/lien-mot-de-passe'],
    ['POST', '/api/admin/exploitants/1/fermer-sessions'],
    ['PUT', '/api/admin/exploitants/1/abonnement'],
    ['DELETE', '/api/admin/exploitants/1/abonnement'],
    ['GET', '/api/admin/logs'],
    ['GET', '/api/admin/logs/1'],
    ['GET', '/api/admin/journal'],
    ['GET', '/api/admin/journal.csv'],
    ['GET', '/api/admin/abonnements'],
    ['GET', '/api/admin/abonnements/reglages'],
    ['PUT', '/api/admin/abonnements/reglages'],
    ['DELETE', '/api/admin/abonnements/reglages'],
    ['GET', '/api/admin/abonnements/formules'],
    ['PUT', '/api/admin/abonnements/formules'],
  ];
  let jetonExploitant;
  beforeAll(async () => {
    jetonExploitant = (await req('POST', '/api/auth/login', { body: DEMO })).body.token;
    expect(jetonExploitant).toBeTruthy();
  });

  it.each(ROUTES)('%s %s : 401 sans jeton', async (method, chemin) => {
    const r = await req(method, chemin, { body: method === 'GET' || method === 'DELETE' ? undefined : {} });
    erreurAvecCode(r, 401);
  });

  it.each(ROUTES)('%s %s : 401 avec un jeton exploitant', async (method, chemin) => {
    const r = await req(method, chemin, { body: method === 'GET' || method === 'DELETE' ? undefined : {}, token: jetonExploitant });
    erreurAvecCode(r, 401);
  });

  it('un jeton admin ne vaut pas jeton exploitant', async () => {
    await attendreDebutDePas();
    const admin = await connecterAdmin(backend, 'denis');
    const r = await req('GET', '/api/broutards', { token: admin.token });
    expect([401, 403]).toContain(r.status);
  });
});
