// Nouveau mot de passe : lien envoyé par l'admin ou demandé par l'exploitant
// (/mot-de-passe-oublie), jeton à usage unique, sessions fermées.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  demarrerBO, http, erreurAvecCode, connecterAdmin, exploitantActif,
  attendreEmail, emails, emailsPour, jetonDuLien, attendre,
} from './outils.mjs';

let backend;
let req;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3241);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
});
afterAll(() => backend?.stop());

const login = (email, mot_de_passe) => req('POST', '/api/auth/login', { body: { email, mot_de_passe } });
const nouveau = (jeton, mot_de_passe) => req('POST', '/api/auth/nouveau-mot-de-passe', { body: { jeton, mot_de_passe } });

describe('mot de passe oublié (demandé par l’exploitant)', () => {
  it('email connu : 204 et un email avec un lien ?jeton= vers APP_URL', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await req('POST', '/api/auth/mot-de-passe-oublie', { body: { email: e.email } });
    expect(r.status).toBe(204);
    expect(r.headers.get('x-request-id')).toBeTruthy();
    const mail = await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`));
    expect(`${mail.text} ${mail.html}`).toContain('http://gmq.test/nouveau-mot-de-passe?jeton=');
  });

  it('email inconnu : 204 aussi, et aucun email envoyé', async () => {
    const avant = emails(backend).length;
    const r = await req('POST', '/api/auth/mot-de-passe-oublie', { body: { email: 'inconnu-total@exemple.fr' } });
    expect(r.status).toBe(204);
    await attendre(800);
    expect(emails(backend).length).toBe(avant);
    expect(emailsPour(backend, 'inconnu-total@exemple.fr')).toHaveLength(0);
  });

  it('parcours complet : nouveau mot de passe, ancien refusé, sessions fermées, jeton à usage unique', async () => {
    const e = await exploitantActif(backend, admin);
    const ancienJeton = e.token;
    await req('POST', '/api/auth/mot-de-passe-oublie', { body: { email: e.email } });
    const jeton = jetonDuLien(await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`)));

    erreurAvecCode(await nouveau(jeton, 'court'), 400); // moins de 8 caractères
    expect((await nouveau(jeton, 'NouveauSecret-2026')).status).toBe(204);

    expect((await login(e.email, e.mot_de_passe)).status).toBe(401);
    expect((await login(e.email, 'NouveauSecret-2026')).status).toBe(200);
    expect([401, 403]).toContain((await req('GET', '/api/broutards', { token: ancienJeton })).status);

    erreurAvecCode(await nouveau(jeton, 'EncoreAutre-2026'), 400); // déjà utilisé
    expect((await login(e.email, 'NouveauSecret-2026')).status).toBe(200);
  });

  it.each([
    ['inventé', 'abc123def456'],
    ['vide', ''],
  ])('jeton %s → 400 avec code', async (_, jeton) => {
    erreurAvecCode(await nouveau(jeton, 'NouveauSecret-2026'), 400);
  });

  it('un jeton ne sert qu’une fois', async () => {
    const e = await exploitantActif(backend, admin);
    await req('POST', '/api/auth/mot-de-passe-oublie', { body: { email: e.email } });
    const j1 = jetonDuLien(await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`)));
    expect((await nouveau(j1, 'Premier-Secret-1')).status).toBe(204);
    expect((await nouveau(j1, 'Second-Secret-2')).status).toBe(400);
    expect((await login(e.email, 'Premier-Secret-1')).status).toBe(200);
  });
});

describe('lien envoyé par l’admin', () => {
  it('fermer_sessions:true → email avec lien, anciennes sessions fermées', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await admin.post(`/api/admin/exploitants/${e.id}/lien-mot-de-passe`, { fermer_sessions: true });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    expect(JSON.stringify(r.body ?? '')).not.toMatch(/jeton=/); // l'admin ne voit pas le lien
    const jeton = jetonDuLien(await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`)));
    expect([401, 403]).toContain((await e.get('/api/broutards')).status);
    expect((await nouveau(jeton, 'ParLeSupport-2026')).status).toBe(204);
    expect((await login(e.email, 'ParLeSupport-2026')).status).toBe(200);
  });

  it('fermer_sessions:false → la session en cours reste ouverte jusqu’au changement', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await admin.post(`/api/admin/exploitants/${e.id}/lien-mot-de-passe`, { fermer_sessions: false });
    expect(r.status).toBeLessThan(300);
    const jeton = jetonDuLien(await attendreEmail(backend, e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`)));
    expect((await e.get('/api/broutards')).status).toBe(200);
    expect((await nouveau(jeton, 'ParLeSupport-2027')).status).toBe(204);
    expect([401, 403]).toContain((await e.get('/api/broutards')).status); // le changement ferme les sessions
  });
});
