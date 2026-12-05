// Comptes exploitants vus du back-office : inscription en attente, validation, refus,
// gel, réactivation, fermeture des sessions, fiche support, tableau de bord.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  demarrerBO, http, erreurAvecCode, connecterAdmin, inscrire, exploitantActif,
  attendreEmail, attendre, DEMO,
} from './outils.mjs';

const MSG_ATTENTE = "Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt.";
const MSG_GELE = 'Votre compte est suspendu. Contactez le support.';

let backend;
let req;
let admin;
beforeAll(async () => {
  backend = await demarrerBO(3231);
  ({ req } = http(backend.url));
  admin = await connecterAdmin(backend);
});
afterAll(() => backend?.stop());

const login = (e) => req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: e.mot_de_passe } });

describe('inscription en attente puis validation', () => {
  let e;
  it('inscription → 201 {statut:"en_attente", message}, sans jeton', async () => {
    e = await inscrire(backend, admin, { nom: 'Ferme Morel' });
    expect(e.inscription.body).toMatchObject({ statut: 'en_attente', message: expect.any(String) });
    expect(e.inscription.body).not.toHaveProperty('token');
  });

  it('connexion d’un compte en attente → 403 avec statut et code', async () => {
    const r = await login(e);
    erreurAvecCode(r, 403);
    expect(r.body).toMatchObject({ error: MSG_ATTENTE, statut: 'en_attente' });
    expect(r.body).not.toHaveProperty('token');
  });

  it('le compte apparaît « à valider » côté admin (liste, compteurs, fiche)', async () => {
    const liste = await admin.get('/api/admin/exploitants?statut=en_attente');
    expect(liste.status).toBe(200);
    expect(liste.body.items.map((x) => x.email)).toContain(e.email);
    expect(liste.body.items.every((x) => x.statut === 'en_attente')).toBe(true);
    expect(liste.body.compteurs).toMatchObject({
      en_attente: expect.any(Number), actif: expect.any(Number), gele: expect.any(Number), total: expect.any(Number),
    });
    expect(liste.body.compteurs.en_attente).toBeGreaterThanOrEqual(1);
    const item = liste.body.items.find((x) => x.email === e.email);
    expect(item).toMatchObject({ id: e.id, nom: 'Ferme Morel', email: e.email, statut: 'en_attente', erreurs_24h: expect.any(Number) });
    expect(item).toHaveProperty('derniere_connexion');

    const fiche = await admin.get(`/api/admin/exploitants/${e.id}`);
    expect(fiche.status).toBe(200);
    expect(fiche.body).toMatchObject({
      id: e.id, nom: 'Ferme Morel', email: e.email, statut: 'en_attente',
      broutards: { en_cours: 0, sortis: 0 }, pesees: { total: 0, semaine: 0 }, meres: 0,
    });
    for (const k of ['statut_motif', 'cree_le', 'derniere_connexion', 'derniere_connexion_appareil', 'abonnement', 'acces', 'erreurs_24h'])
      expect(fiche.body, k).toHaveProperty(k);
  });

  it('valider → email « Votre compte GMQ est prêt » et connexion possible', async () => {
    const r = await admin.post(`/api/admin/exploitants/${e.id}/valider`, {});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ id: e.id, email: e.email, statut: 'actif' });
    const mail = await attendreEmail(backend, e.email, (m) => m.subject === 'Votre compte GMQ est prêt');
    expect(mail).toMatchObject({ subject: 'Votre compte GMQ est prêt', text: expect.any(String) });
    const ok = await login(e);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.token).toBeTruthy();
    const me = await req('GET', '/api/auth/me', { token: ok.body.token });
    expect(me.body).toMatchObject({ email: e.email, statut: 'actif', acces: 'complet', abonnement: null });
  });

  it('la connexion est enregistrée (date et appareil)', async () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    expect((await req('POST', '/api/auth/login', { body: { email: e.email, mot_de_passe: e.mot_de_passe }, headers: { 'User-Agent': ua } })).status).toBe(200);
    const fiche = (await admin.get(`/api/admin/exploitants/${e.id}`)).body;
    expect(fiche.statut).toBe('actif');
    expect(fiche.derniere_connexion).toBeTruthy();
    expect(fiche.derniere_connexion_appareil).toMatch(/iPhone/);
  });

  it('le compte de démonstration existant reste actif et connectable', async () => {
    const r = await req('POST', '/api/auth/login', { body: DEMO });
    expect(r.status).toBe(200);
    expect((await req('GET', '/api/auth/me', { token: r.body.token })).body).toMatchObject({ statut: 'actif', acces: 'complet' });
  });
});

describe('refus d’une inscription', () => {
  it('refuser supprime le compte et envoie un email avec le motif ; l’email redevient libre', async () => {
    const e = await inscrire(backend, admin);
    const motif = 'Exploitation hors zone de test';
    const r = await admin.post(`/api/admin/exploitants/${e.id}/refuser`, { motif });
    expect(r.status, JSON.stringify(r.body)).toBe(204);
    expect(r.texte).toBe('');
    const mail = await attendreEmail(backend, e.email);
    expect(`${mail.text} ${mail.html || ''}`).toContain(motif);
    erreurAvecCode(await admin.get(`/api/admin/exploitants/${e.id}`), 404);
    expect((await login(e)).status).toBe(401);
    expect((await req('POST', '/api/auth/register', { body: { email: e.email, mot_de_passe: 'motdepasse-2' } })).status).toBe(201);
  });

  it('on ne peut refuser qu’un compte en attente', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await admin.post(`/api/admin/exploitants/${e.id}/refuser`, { motif: 'test' });
    erreurAvecCode(r, 409);
    expect((await admin.get(`/api/admin/exploitants/${e.id}`)).status).toBe(200);
  });
});

describe('gel, réactivation, fermeture des sessions', () => {
  it('geler ferme les sessions et bloque la connexion (403 statut gele) ; réactiver rouvre', async () => {
    const e = await exploitantActif(backend, admin);
    expect((await e.get('/api/broutards')).status).toBe(200);
    const g = await admin.post(`/api/admin/exploitants/${e.id}/geler`, { motif: 'Usage abusif', precision: 'test automatique' });
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body).toMatchObject({ id: e.id, statut: 'gele', statut_motif: 'Usage abusif · test automatique' });

    expect([401, 403]).toContain((await e.get('/api/broutards')).status);
    const r = await login(e);
    erreurAvecCode(r, 403);
    expect(r.body).toMatchObject({ error: MSG_GELE, statut: 'gele' });
    const fiche = (await admin.get(`/api/admin/exploitants/${e.id}`)).body;
    expect(fiche).toMatchObject({ statut: 'gele' });
    expect(fiche.statut_motif).toBe('Usage abusif · test automatique');
    expect((await admin.get('/api/admin/exploitants?statut=gele')).body.items.map((x) => x.id)).toContain(e.id);

    const re = await admin.post(`/api/admin/exploitants/${e.id}/reactiver`, {});
    expect(re.status, JSON.stringify(re.body)).toBe(200);
    expect(re.body).toMatchObject({ id: e.id, statut: 'actif' });
    const ok = await login(e);
    expect(ok.status).toBe(200);
    expect((await req('GET', '/api/broutards', { token: ok.body.token })).status).toBe(200);
  });

  it('fermer les sessions invalide les jetons existants, sans bloquer la connexion', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await admin.post(`/api/admin/exploitants/${e.id}/fermer-sessions`, {});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ id: e.id, statut: 'actif' });
    expect([401, 403]).toContain((await e.get('/api/broutards')).status);
    expect((await login(e)).status).toBe(200);
  });

  it('geler sans précision : statut_motif = libellé seul ; motif hors liste → 400', async () => {
    const e = await exploitantActif(backend, admin);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${e.id}/geler`, { motif: 'Pas content' }), 400);
    const g = await admin.post(`/api/admin/exploitants/${e.id}/geler`, { motif: 'Impayé' });
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body).toMatchObject({ statut: 'gele', statut_motif: 'Impayé' });
  });

  it('transitions interdites → 409 : geler seulement un actif, valider/refuser seulement en attente, réactiver seulement un gelé', async () => {
    const attente = await inscrire(backend, admin);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${attente.id}/geler`, { motif: 'Autre', precision: 'x' }), 409);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${attente.id}/reactiver`, {}), 409);

    const actif = await exploitantActif(backend, admin);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${actif.id}/valider`, {}), 409);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${actif.id}/reactiver`, {}), 409);

    expect((await admin.post(`/api/admin/exploitants/${actif.id}/geler`, { motif: 'Demande du client' })).status).toBe(200);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${actif.id}/geler`, { motif: 'Autre' }), 409);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${actif.id}/valider`, {}), 409);
    erreurAvecCode(await admin.post(`/api/admin/exploitants/${actif.id}/refuser`, { motif: 'non' }), 409);
    expect((await admin.get(`/api/admin/exploitants/${actif.id}`)).body).toMatchObject({ statut: 'gele', statut_motif: 'Demande du client' });
  });

  it('lien-mot-de-passe → 200 avec le compte', async () => {
    const e = await exploitantActif(backend, admin);
    const r = await admin.post(`/api/admin/exploitants/${e.id}/lien-mot-de-passe`, { fermer_sessions: false });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ id: e.id, email: e.email, statut: 'actif' });
  });

  it('404 JSON avec code pour un exploitant inconnu', async () => {
    for (const action of ['valider', 'geler', 'reactiver', 'fermer-sessions'])
      erreurAvecCode(await admin.post(`/api/admin/exploitants/999999/${action}`, { motif: 'Autre' }), 404);
  });
});

describe('fiche support : activité, broutards, journal', () => {
  let e;
  beforeAll(async () => {
    e = await exploitantActif(backend, admin, { nom: 'GAEC des Prés' });
    await e.post('/api/broutards', { numero: 'FR3012', debut_engraissement: '2026-09-02' });
    await e.post('/api/broutards/FR3012/pesees', { date: '2026-09-02', poids: 280 });
    await e.post('/api/broutards/FR3012/pesees', { date: '2026-10-02', poids: 320 });
    await e.post('/api/broutards', { numero: 'FR3013', debut_engraissement: '2026-09-02' });
    await e.post('/api/broutards/FR3013/sortie', { motif: 'vendu', date: '2026-10-01' });
    await e.get('/api/broutards/INCONNU'); // une erreur 404 dans son activité
  });

  it('fiche : compteurs de broutards et de pesées', async () => {
    const f = (await admin.get(`/api/admin/exploitants/${e.id}`)).body;
    expect(f).toMatchObject({ broutards: { en_cours: 1, sortis: 1 }, pesees: { total: 2 }, meres: 0, acces: 'complet' });
  });

  it('broutards en lecture seule : {items:[{numero, mere_numero, debut, dernier_poids, derniere_pesee, gmq, sorti}]}', async () => {
    const r = await admin.get(`/api/admin/exploitants/${e.id}/broutards`);
    expect(r.status).toBe(200);
    const parNumero = Object.fromEntries(r.body.items.map((b) => [b.numero, b]));
    expect(parNumero.FR3012).toEqual({
      numero: 'FR3012', mere_numero: null, debut: '2026-09-02', dernier_poids: 320,
      derniere_pesee: expect.stringMatching(/^2026-10-02/), gmq: 1333, sorti: false,
    });
    expect(parNumero.FR3013).toMatchObject({ numero: 'FR3013', sorti: true, gmq: null, dernier_poids: null });
  });

  it('activité : {items:[{id, ts, niveau, type, titre, code}]} (événements et erreurs)', async () => {
    let items = [];
    for (let i = 0; i < 30 && !items.length; i++) {
      items = (await admin.get(`/api/admin/exploitants/${e.id}/activite`)).body.items || [];
      if (!items.length) await attendre(200);
    }
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      expect(Object.keys(it).sort()).toEqual(expect.arrayContaining(['code', 'id', 'niveau', 'titre', 'ts', 'type']));
      expect(['info', 'alerte', 'erreur']).toContain(it.niveau);
    }
    expect(items.length).toBeLessThanOrEqual(50);
  });

  it('consulter ses broutards est inscrit à son journal (consultation_broutards)', async () => {
    const j = await admin.get(`/api/admin/exploitants/${e.id}/journal`);
    expect(j.status).toBe(200);
    const consultation = j.body.items.find((x) => x.action === 'consultation_broutards');
    expect(consultation).toMatchObject({
      id: expect.anything(), ts: expect.any(String), categorie: 'consultation',
      exploitant: { id: e.id, nom: 'GAEC des Prés' },
    });
    expect(consultation).toHaveProperty('admin');
    expect(consultation).toHaveProperty('detail');
  });
});

describe('tableau de bord', () => {
  it('sans periode (défaut 7j) → 200 ; periode hors liste → 400 avec code', async () => {
    expect((await admin.get('/api/admin/tableau-de-bord')).status).toBe(200);
    erreurAvecCode(await admin.get('/api/admin/tableau-de-bord?periode=1an'), 400);
  });

  it.each(['24h', '7j', '30j'])('periode=%s : forme attendue', async (periode) => {
    const r = await admin.get(`/api/admin/tableau-de-bord?periode=${periode}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const b = r.body;
    expect(b.sante).toMatchObject({ api: expect.anything(), logs: { jours_conservation: expect.any(Number), taille_octets: expect.any(Number) } });
    for (const k of ['p95_ms', 'derniere_sauvegarde', 'disque_pct']) expect(b.sante, k).toHaveProperty(k);
    expect(b.chiffres).toMatchObject({
      exploitants_actifs: expect.any(Number), exploitants_total: expect.any(Number), pesees: expect.any(Number),
      pesees_periode_precedente: expect.any(Number), broutards_en_cours: expect.any(Number), archivages: expect.any(Number),
      erreurs_serveur_24h: expect.any(Number),
    });
    expect(Array.isArray(b.a_traiter)).toBe(true);
    expect(b.semaine).toMatchObject({
      inscriptions: expect.any(Number), broutards_crees: expect.any(Number),
      archivages: { abattoir: expect.any(Number), vendu: expect.any(Number), mort: expect.any(Number) },
      erreurs_navigateur: expect.any(Number),
    });
    expect(Array.isArray(b.exploitants)).toBe(true);
    for (const x of b.exploitants)
      expect(Object.keys(x)).toEqual(expect.arrayContaining(['id', 'nom', 'email', 'statut', 'derniere_connexion', 'broutards_en_cours', 'pesees_periode', 'erreurs_periode']));
  });

  it('une inscription en attente figure dans « à traiter » (type compte)', async () => {
    const e = await inscrire(backend, admin, { nom: 'Ferme à valider' });
    const b = (await admin.get('/api/admin/tableau-de-bord?periode=7j')).body;
    const compte = b.a_traiter.find((x) => x.type === 'compte' && x.exploitant_id === e.id);
    expect(compte, JSON.stringify(b.a_traiter)).toMatchObject({ titre: expect.any(String) });
    for (const x of b.a_traiter) expect(['erreurs', 'compte', 'connexions_echouees']).toContain(x.type);
  });
});
