// Journal d'audit : chaque action d'admin et chaque consultation de données y est inscrite ; export CSV.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrerBO, connecterAdmin, inscrire, exploitantActif, erreurAvecCode, aujourdhui, dansNJours } from './outils.mjs';

let backend;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3271);
  admin = await connecterAdmin(backend, 'auditeur');
});
afterAll(() => backend?.stop());

const CHAMPS = ['id', 'ts', 'admin', 'categorie', 'action', 'exploitant', 'detail'];
const journal = async (filtre = '') => {
  const r = await admin.get(`/api/admin/journal?periode=7j${filtre}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  for (const it of r.body.items) expect(Object.keys(it)).toEqual(expect.arrayContaining(CHAMPS));
  return r.body.items;
};
const nombre = async (filtre) => (await journal(filtre)).length;

describe('chaque action d’admin est journalisée', () => {
  it.each([
    ['valider', 'compte', async (e) => admin.post(`/api/admin/exploitants/${e.id}/valider`, {}), false],
    ['geler', 'compte', async (e) => admin.post(`/api/admin/exploitants/${e.id}/geler`, { motif: 'Demande du client' }), true],
    ['reactiver', 'compte', async (e) => {
      await admin.post(`/api/admin/exploitants/${e.id}/geler`, { motif: 'Autre', precision: 'test' });
      return admin.post(`/api/admin/exploitants/${e.id}/reactiver`, {});
    }, true],
    ['fermer-sessions', null, async (e) => admin.post(`/api/admin/exploitants/${e.id}/fermer-sessions`, {}), true],
    ['lien-mot-de-passe', 'mot_de_passe', async (e) => admin.post(`/api/admin/exploitants/${e.id}/lien-mot-de-passe`, { fermer_sessions: false }), true],
    ['consultation des broutards', 'consultation', async (e) => admin.get(`/api/admin/exploitants/${e.id}/broutards`), true],
    ['abonnement', 'abonnement', async (e) =>
      admin.put(`/api/admin/exploitants/${e.id}/abonnement`, { formule: 'pro', statut: 'actif', debut: aujourdhui(), fin: null, notes: null, offert: false }), true],
  ])('%s', async (nom, categorie, action, actif) => {
    const e = actif ? await exploitantActif(backend, admin) : await inscrire(backend, admin);
    const avant = await nombre(`&exploitant_id=${e.id}`);
    const r = await action(e);
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    const items = await journal(`&exploitant_id=${e.id}`);
    expect(items.length, `${nom} non journalisé`).toBeGreaterThan(avant);
    const dernier = items.reduce((a, b) => (String(a.ts) >= String(b.ts) ? a : b));
    expect(dernier.exploitant).toMatchObject({ id: e.id });
    if (categorie) expect(items.map((x) => x.categorie)).toContain(categorie);
    expect(JSON.stringify(dernier.admin)).toContain('auditeur');
    // Le journal de la fiche exploitant contient la même chose
    expect((await admin.get(`/api/admin/exploitants/${e.id}/journal`)).body.items.length).toBe(items.length);
  });

  it('refuser une inscription est journalisé (exploitant supprimé)', async () => {
    const e = await inscrire(backend, admin);
    const avant = await nombre('&categorie=compte');
    expect((await admin.post(`/api/admin/exploitants/${e.id}/refuser`, { motif: 'Doublon' })).status).toBeLessThan(300);
    expect(await nombre('&categorie=compte')).toBeGreaterThan(avant);
  });

  it('réglages d’abonnement journalisés (catégorie abonnement)', async () => {
    const avant = await nombre('&categorie=abonnement');
    await admin.put('/api/admin/abonnements/reglages', {
      date_activation: dansNJours(30), essai_jours: 30, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: false,
    });
    await admin.delete('/api/admin/abonnements/reglages');
    expect(await nombre('&categorie=abonnement')).toBeGreaterThanOrEqual(avant + 2);
  });

  it('la connexion admin est journalisée (catégorie admin)', async () => {
    const items = await journal('&categorie=admin');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((x) => x.categorie === 'admin')).toBe(true);
  });
});

describe('filtres et export', () => {
  it.each(['compte', 'mot_de_passe', 'abonnement', 'consultation', 'admin'])('categorie=%s ne renvoie que cette catégorie', async (c) => {
    const items = await journal(`&categorie=${c}`);
    expect(items.every((x) => x.categorie === c)).toBe(true);
  });

  it.each(['7j', '30j', '1an'])('periode=%s accepté', async (p) => {
    expect((await admin.get(`/api/admin/journal?periode=${p}`)).status).toBe(200);
  });

  it('sans periode (défaut 30j) → 200 ; periode hors liste → 400 avec code', async () => {
    expect((await admin.get('/api/admin/journal')).status).toBe(200);
    erreurAvecCode(await admin.get('/api/admin/journal?periode=24h'), 400);
  });

  it('export CSV : text/csv, en-tête + lignes, et l’export lui-même est journalisé', async () => {
    const avant = (await admin.get('/api/admin/journal?periode=1an')).body.items.length;
    const r = await admin.get('/api/admin/journal.csv?periode=1an');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/text\/csv/);
    const lignes = r.texte.trim().split(/\r?\n/);
    expect(lignes.length).toBeGreaterThan(1);
    expect(lignes[0].replace(/^\uFEFF/, '')).toBe('Date;Admin;Catégorie;Action;Exploitant;Détail');
    expect(lignes.slice(1).every((l) => l.split(';').length >= 6)).toBe(true);
    // BOM UTF-8 en tête (fetch().text() le retire : lecture des octets bruts)
    const brut = await fetch(`${backend.url}/api/admin/journal.csv?periode=1an`, { headers: { Authorization: `Bearer ${admin.token}` } });
    const octets = new Uint8Array(await brut.arrayBuffer());
    expect([...octets.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect((await admin.get('/api/admin/journal?periode=1an')).body.items.length).toBeGreaterThan(avant);
  });

  it('exploitant inconnu : 404 avec code', async () => {
    erreurAvecCode(await admin.get('/api/admin/exploitants/999999/journal'), 404);
  });
});
