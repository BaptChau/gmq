// Limites de « mot de passe oublié » : 10 demandes / 15 min par IP → 429 ; plus de 3 demandes / h
// pour un même email → toujours 204 mais plus aucun email. Backend dédié : les compteurs sont en mémoire.
// Le backend fait confiance à X-Forwarded-For depuis le loopback (trust proxy) : une IP fictive par test.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrerBO, http, erreurAvecCode, connecterAdmin, exploitantActif, emailsPour, attendre } from './outils.mjs';

let backend;
let req;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3281);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
});
afterAll(() => backend?.stop());

const oublie = (email, ip) => req('POST', '/api/auth/mot-de-passe-oublie', { body: { email }, headers: { 'X-Forwarded-For': ip } });
const liens = (email) => emailsPour(backend, email).filter((m) => /jeton=/.test(`${m.text} ${m.html || ''}`));

describe('mot de passe oublié : limites', () => {
  it('plus de 3 demandes par heure pour un email → 204 mais pas de 4e email', async () => {
    const e = await exploitantActif(backend, admin);
    for (let i = 0; i < 4; i++) expect((await oublie(e.email, '10.0.1.1')).status).toBe(204);
    await attendre(1500);
    expect(liens(e.email)).toHaveLength(3);
    // Depuis une autre IP, toujours 204 et toujours rien : la limite est par email
    expect((await oublie(e.email, '10.0.1.2')).status).toBe(204);
    await attendre(1000);
    expect(liens(e.email)).toHaveLength(3);
  });

  it('10 demandes par 15 min depuis une même IP, la 11e → 429 avec code ; une autre IP passe', async () => {
    const statuts = [];
    for (let i = 0; i < 11; i++) statuts.push((await oublie(`inconnu-${i}@exemple.fr`, '10.0.2.1')).status);
    expect(statuts.slice(0, 10)).toEqual(Array(10).fill(204));
    expect(statuts[10]).toBe(429);
    erreurAvecCode(await oublie('encore@exemple.fr', '10.0.2.1'), 429);
    expect((await oublie('autre@exemple.fr', '10.0.2.2')).status).toBe(204);
  });
});
