// GET /api/public/tarifs (page /tarifs) : sans jeton, formules proposées uniquement, champs publics seulement.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrerBO, http, connecterAdmin, aujourdhui, dansNJours } from './outils.mjs';

let backend;
let req;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3301);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
});
afterAll(() => backend?.stop());

const tarifs = async () => {
  const r = await req('GET', '/api/public/tarifs');
  expect(r.status).toBe(200);
  return r.body;
};

async function proposer(codes) {
  const { formules } = (await admin.get('/api/admin/abonnements/formules')).body;
  const r = await admin.put('/api/admin/abonnements/formules', {
    formules: formules.map((f) => ({ ...f, proposee: codes.includes(f.code) })),
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}

const reglages = (date_activation) => ({
  date_activation, essai_jours: 21, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: false,
});

describe('/api/public/tarifs : formules proposées uniquement', () => {
  it('état gratuit : aucune formule, même proposée', async () => {
    await proposer(['gratuit', 'standard', 'pro']);
    expect(await tarifs()).toMatchObject({ visible: false, etat: 'gratuit', formules: [] });
  });

  it('état programme : seules les formules proposées, avec {code, libelle, prix_annuel_centimes, limite}', async () => {
    expect((await admin.put('/api/admin/abonnements/reglages', reglages(dansNJours(15)))).status).toBe(200);
    await proposer(['gratuit', 'standard']);
    const t = await tarifs();
    expect(t).toMatchObject({ visible: true, etat: 'programme', date_activation: dansNJours(15), essai_jours: 21 });
    expect(t.formules.map((f) => f.code).sort()).toEqual(['gratuit', 'standard']);
    for (const f of t.formules) {
      expect(Object.keys(f).sort()).toEqual(['code', 'libelle', 'limite', 'prix_annuel_centimes']);
      expect(f.limite === null || Number.isInteger(f.limite)).toBe(true);
    }
  });

  it('proposer puis retirer une formule se reflète immédiatement', async () => {
    await proposer(['standard', 'pro']);
    expect((await tarifs()).formules.map((f) => f.code).sort()).toEqual(['pro', 'standard']);
    await proposer(['pro']);
    expect((await tarifs()).formules.map((f) => f.code)).toEqual(['pro']);
    await proposer([]);
    expect((await tarifs()).formules).toEqual([]);
  });

  it('état actif : même règle', async () => {
    expect((await admin.put('/api/admin/abonnements/reglages', reglages(aujourdhui()))).status).toBe(200);
    await proposer(['standard']);
    const t = await tarifs();
    expect(t).toMatchObject({ visible: true, etat: 'actif' });
    expect(t.formules.map((f) => f.code)).toEqual(['standard']);
  });

  it('retour au gratuit : plus aucune formule', async () => {
    expect((await admin.delete('/api/admin/abonnements/reglages')).status).toBeLessThan(300);
    expect(await tarifs()).toMatchObject({ visible: false, formules: [] });
  });
});
