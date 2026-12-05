// Abonnements : sans effet tant que l'état global n'est pas « actif » ; lecture seule ou blocage
// ensuite, essai des comptes existants, comptes offerts, retour au gratuit immédiat.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrerBO, http, erreurAvecCode, connecterAdmin, exploitantActif, aujourdhui, dansNJours } from './outils.mjs';

const MSG_LECTURE_SEULE =
  'Votre abonnement a pris fin : vos données restent consultables. Choisissez une formule pour continuer à saisir.';

let backend;
let req;
let admin;
let ancien; // compte créé avant toute activation
let offert;
beforeAll(async () => {
  backend = await demarrerBO(3261);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
  ancien = await exploitantActif(backend, admin, { nom: 'Compte existant' });
  offert = await exploitantActif(backend, admin, { nom: 'Compte offert' });
  await ancien.post('/api/broutards', { numero: 'AB-1', debut_engraissement: '2026-03-01' });
  await offert.post('/api/broutards', { numero: 'OF-1', debut_engraissement: '2026-03-01' });
});
afterAll(() => backend?.stop());

// nouveaux: 'essai' : les comptes de ce fichier sont créés le jour même de l'activation ; pour le
// backend, un compte inscrit à partir de date_activation est un « nouveau » (formule Gratuit si
// nouveaux = 'gratuit'). Avec 'essai', son essai court depuis l'inscription (0 jour = terminé).
const reglages = (r) => ({ date_activation: aujourdhui(), essai_jours: 0, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: false, ...r });

/** L'exploitant peut-il encore saisir (POST, PUT, DELETE) ? Renvoie les statuts. */
async function ecritures(e, suffixe) {
  const numero = `W-${suffixe}`;
  const post = await e.post('/api/broutards', { numero, debut_engraissement: '2026-03-01' });
  const put = await e.put(`/api/broutards/${e === ancien ? 'AB-1' : 'OF-1'}`, { debut_engraissement: '2026-03-02' });
  const del = await e.delete(`/api/broutards/${numero}`);
  return { post, put, del };
}

describe('état gratuit (défaut)', () => {
  it('réglages par défaut : etat gratuit', async () => {
    const r = await admin.get('/api/admin/abonnements/reglages');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ etat: 'gratuit' });
    for (const k of ['date_activation', 'essai_jours', 'nouveaux', 'sans_abonnement', 'prevenir_email']) expect(r.body, k).toHaveProperty(k);
  });

  it('/api/public/tarifs (sans jeton) : visible false, aucune formule', async () => {
    const r = await req('GET', '/api/public/tarifs');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ visible: false, etat: 'gratuit', formules: [] });
  });

  it('personne n’est bloqué : accès complet, saisies possibles', async () => {
    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    const { post, put, del } = await ecritures(ancien, 'g');
    expect([post.status, put.status, del.status]).toEqual([201, 200, 204]);
  });

  it('formules : {formules:[gratuit, standard, pro]}', async () => {
    const r = await admin.get('/api/admin/abonnements/formules');
    expect(r.status).toBe(200);
    expect(r.body.formules.map((f) => f.code).sort()).toEqual(['gratuit', 'pro', 'standard']);
    for (const f of r.body.formules) expect(Object.keys(f)).toEqual(expect.arrayContaining(['code', 'libelle', 'prix_annuel_centimes', 'limite', 'proposee']));
  });

  it('PUT formules avec le même corps {formules:[...]} (limite : entier ou null)', async () => {
    const { formules } = (await admin.get('/api/admin/abonnements/formules')).body;
    for (const f of formules) expect(f.limite === null || Number.isInteger(f.limite), `limite de ${f.code}`).toBe(true);
    // limite 1 pour standard : elle n'est pas appliquée (le compte offert « standard » saisit plusieurs broutards plus bas)
    const modif = formules.map((f) =>
      f.code === 'standard' ? { ...f, prix_annuel_centimes: 4900, limite: 1, proposee: true }
        : f.code === 'pro' ? { ...f, limite: null, proposee: true } : f);
    const r = await admin.put('/api/admin/abonnements/formules', { formules: modif });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const relu = (await admin.get('/api/admin/abonnements/formules')).body.formules;
    expect(relu.find((f) => f.code === 'standard')).toMatchObject({ prix_annuel_centimes: 4900, limite: 1, proposee: true });
    expect(relu.find((f) => f.code === 'pro')).toMatchObject({ limite: null, proposee: true });
  });

  it('PUT formules : limite non entière → 400 avec code', async () => {
    const { formules } = (await admin.get('/api/admin/abonnements/formules')).body;
    for (const limite of ['Sans limite', 2.5, -1]) {
      const modif = formules.map((f) => (f.code === 'standard' ? { ...f, limite } : f));
      erreurAvecCode(await admin.put('/api/admin/abonnements/formules', { formules: modif }), 400);
    }
  });
});

describe('activation programmée (date future)', () => {
  it('etat programme, tarifs visibles, mais aucun effet sur les exploitants', async () => {
    const r = await admin.put('/api/admin/abonnements/reglages', reglages({ date_activation: dansNJours(10) }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await admin.get('/api/admin/abonnements/reglages')).body).toMatchObject({ etat: 'programme', date_activation: dansNJours(10) });
    const t = (await req('GET', '/api/public/tarifs')).body;
    expect(t).toMatchObject({ visible: true, etat: 'programme', date_activation: dansNJours(10) });
    expect(t.formules.every((f) => f.proposee !== false)).toBe(true);
    expect(t.formules.map((f) => f.code)).toContain('standard');
    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    const { post, put, del } = await ecritures(ancien, 'p');
    expect([post.status, put.status, del.status]).toEqual([201, 200, 204]);
  });

  it('date passée refusée (400)', async () => {
    erreurAvecCode(await admin.put('/api/admin/abonnements/reglages', reglages({ date_activation: dansNJours(-1) })), 400);
  });
});

describe('abonnements actifs (date du jour)', () => {
  it('essai de 30 jours : les comptes existants gardent l’accès complet', async () => {
    const r = await admin.put('/api/admin/abonnements/reglages', reglages({ essai_jours: 30 }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await admin.get('/api/admin/abonnements/reglages')).body).toMatchObject({ etat: 'actif', essai_jours: 30 });
    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    const { post, put, del } = await ecritures(ancien, 'e');
    expect([post.status, put.status, del.status]).toEqual([201, 200, 204]);
  });

  it('sans essai, réglage lecture_seule : GET permis, POST/PUT/DELETE → 403 acces lecture_seule', async () => {
    expect((await admin.put('/api/admin/abonnements/reglages', reglages({ essai_jours: 0 }))).status).toBe(200);
    // Compte offert : accès sans fin
    const o = await admin.put(`/api/admin/exploitants/${offert.id}/abonnement`, {
      formule: 'standard', statut: 'actif', debut: aujourdhui(), fin: null, notes: 'test', offert: true,
    });
    expect(o.status, JSON.stringify(o.body)).toBeLessThan(300);

    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'lecture_seule' });
    expect((await ancien.get('/api/broutards')).status).toBe(200);
    expect((await ancien.get('/api/broutards/AB-1')).status).toBe(200);
    const { post, put, del } = await ecritures(ancien, 'l');
    for (const r of [post, put]) {
      erreurAvecCode(r, 403);
      expect(r.body).toMatchObject({ error: MSG_LECTURE_SEULE, acces: 'lecture_seule' });
    }
    erreurAvecCode(await ancien.delete('/api/broutards/AB-1'), 403);
    expect((await ancien.get('/api/broutards/AB-1')).status).toBe(200);
    erreurAvecCode(await ancien.post('/api/meres', { numero: 'M1' }), 403);
    erreurAvecCode(await ancien.post('/api/broutards/AB-1/pesees', { date: '2026-04-01', poids: 300 }), 403);
  });

  it('le compte offert n’est pas bloqué (et la limite de formule n’est pas appliquée)', async () => {
    const me = (await offert.get('/api/auth/me')).body;
    expect(me).toMatchObject({ acces: 'complet' });
    expect(me.abonnement).toMatchObject({ formule: 'standard', offert: true });
    const { post, put, del } = await ecritures(offert, 'o');
    expect([post.status, put.status, del.status]).toEqual([201, 200, 204]);
    expect((await offert.post('/api/broutards', { numero: 'OF-2', debut_engraissement: '2026-03-01' })).status).toBe(201);
  });

  it('un abonnement offert est toujours valide, même expiré ou annulé', async () => {
    const o = await admin.put(`/api/admin/exploitants/${offert.id}/abonnement`, {
      formule: 'standard', statut: 'annule', debut: dansNJours(-30), fin: dansNJours(-1), notes: 'offert expiré', offert: true,
    });
    expect(o.status, JSON.stringify(o.body)).toBe(200);
    expect((await offert.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    expect((await offert.post('/api/broutards', { numero: 'OF-3', debut_engraissement: '2026-03-01' })).status).toBe(201);
    const remis = await admin.put(`/api/admin/exploitants/${offert.id}/abonnement`, {
      formule: 'standard', statut: 'actif', debut: aujourdhui(), fin: null, notes: 'test', offert: true,
    });
    expect(remis.status).toBe(200);
  });

  it('un abonnement payant expiré ne donne plus accès', async () => {
    const r = await admin.put(`/api/admin/exploitants/${ancien.id}/abonnement`, {
      formule: 'standard', statut: 'actif', debut: dansNJours(-30), fin: dansNJours(-1), notes: null, offert: false,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'lecture_seule' });
    expect((await admin.delete(`/api/admin/exploitants/${ancien.id}/abonnement`)).status).toBe(204);
  });

  it('nouveaux = gratuit : un compte inscrit après l’activation garde l’accès complet sans essai', async () => {
    expect((await admin.put('/api/admin/abonnements/reglages', reglages({ nouveaux: 'gratuit' }))).status).toBe(200);
    const nouveau = await exploitantActif(backend, admin, { nom: 'Nouveau gratuit' });
    expect((await nouveau.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    expect((await nouveau.post('/api/broutards', { numero: 'NG-1', debut_engraissement: '2026-03-01' })).status).toBe(201);
    expect((await admin.put('/api/admin/abonnements/reglages', reglages())).status).toBe(200);
  });

  it('liste des abonnements : {items:[{exploitant_id, nom, formule, statut, debut, fin, notes, offert, acces}]}', async () => {
    const r = await admin.get('/api/admin/abonnements');
    expect(r.status).toBe(200);
    for (const it of r.body.items)
      expect(Object.keys(it)).toEqual(expect.arrayContaining(['exploitant_id', 'nom', 'formule', 'statut', 'debut', 'fin', 'notes', 'offert', 'acces']));
    const o = r.body.items.find((x) => x.exploitant_id === offert.id);
    expect(o).toMatchObject({ formule: 'standard', statut: 'actif', acces: 'complet' });
    expect(o.offert).toBeTruthy();
    const a = r.body.items.find((x) => x.exploitant_id === ancien.id);
    if (a) expect(a.acces).toBe('lecture_seule');
    expect((await admin.get(`/api/admin/exploitants/${ancien.id}`)).body.acces).toBe('lecture_seule');
  });

  it('réglage bloque : 403 même en lecture', async () => {
    expect((await admin.put('/api/admin/abonnements/reglages', reglages({ sans_abonnement: 'bloque' }))).status).toBe(200);
    // /api/auth/me reste ouvert pour que l'app affiche l'écran « abonnement terminé »
    const me = await ancien.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ acces: 'bloque' });
    for (const r of [await ancien.get('/api/broutards'), await ancien.get('/api/broutards/AB-1'), await ancien.post('/api/broutards', { numero: 'B-1', debut_engraissement: '2026-03-01' })]) {
      erreurAvecCode(r, 403);
      expect(r.body.acces).toBe('bloque');
    }
    expect((await offert.get('/api/broutards')).status).toBe(200);
  });

  it('les tarifs publics sont visibles quand l’état est actif', async () => {
    expect((await req('GET', '/api/public/tarifs')).body).toMatchObject({ visible: true, etat: 'actif' });
  });
});

describe('retour au gratuit', () => {
  it('DELETE reglages : gratuit immédiatement, plus personne n’est limité', async () => {
    const r = await admin.delete('/api/admin/abonnements/reglages');
    expect(r.status).toBeLessThan(300);
    expect((await admin.get('/api/admin/abonnements/reglages')).body).toMatchObject({ etat: 'gratuit' });
    expect((await ancien.get('/api/auth/me')).body).toMatchObject({ acces: 'complet' });
    const { post, put, del } = await ecritures(ancien, 'r');
    expect([post.status, put.status, del.status]).toEqual([201, 200, 204]);
    expect((await req('GET', '/api/public/tarifs')).body).toMatchObject({ visible: false, formules: [] });
  });

  it('DELETE de l’abonnement d’un exploitant', async () => {
    expect((await admin.delete(`/api/admin/exploitants/${offert.id}/abonnement`)).status).toBeLessThan(300);
    expect((await offert.get('/api/auth/me')).body.abonnement).toBeNull();
  });
});
