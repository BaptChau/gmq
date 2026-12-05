import { describe, it, expect, beforeAll } from 'vitest';
import { nouveauCompte, creerBroutard, requete, DEMO, client } from './client.mjs';

describe('broutards : création, lecture, modification, suppression', () => {
  let api;
  let mere;
  beforeAll(async () => {
    api = await nouveauCompte();
    mere = (await api.post('/api/meres', { numero: 'FR2201', nom: 'Marguerite' })).body;
  });

  it('crée un broutard (201) enrichi : mère, rendement appliqué, GMQ vide', async () => {
    const r = await api.post('/api/broutards', { numero: 'B1', mere_id: mere.id, debut_engraissement: '2026-03-01' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      numero: 'B1',
      mere_id: mere.id,
      mere_numero: 'FR2201',
      mere_nom: 'Marguerite',
      debut_engraissement: '2026-03-01',
      rendement: null,
      rendement_applique: 58,
      gmq_g_jour: null,
      nb_pesees: 0,
      premiere_pesee: null,
      derniere_pesee: null,
      poids_carcasse: null,
      poids_vif_estime: null,
      a_carcasse: false,
      sorti: false,
      sortie_date: null,
      sortie_motif: null,
      sortie_cause: null,
    });
  });

  it('accepte une mère absente (null)', async () => {
    const r = await api.post('/api/broutards', { numero: 'B-SANS-MERE', debut_engraissement: '2026-03-01' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ mere_id: null, mere_numero: null });
  });

  it.each([55, 58, 60])('accepte le rendement propre %i %%', async (rendement) => {
    const r = await api.post('/api/broutards', { numero: `B-R${rendement}`, debut_engraissement: '2026-03-01', rendement });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ rendement, rendement_applique: rendement });
  });

  it.each([
    ['sans numéro', { debut_engraissement: '2026-03-01' }],
    ['sans date de début', { numero: 'B-X' }],
    ['avec un rendement non autorisé', { numero: 'B-X', debut_engraissement: '2026-03-01', rendement: 57 }],
    ['avec un rendement non numérique', { numero: 'B-X', debut_engraissement: '2026-03-01', rendement: 'beaucoup' }],
    ['avec une mère inexistante', { numero: 'B-X', debut_engraissement: '2026-03-01', mere_id: 999999 }],
  ])('refuse un broutard %s (400)', async (_, body) => {
    const r = await api.post('/api/broutards', body);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
    expect((await api.get('/api/broutards/B-X')).status).toBe(404);
  });

  it('le numéro est unique par compte (409)', async () => {
    const r = await api.post('/api/broutards', { numero: 'B1', debut_engraissement: '2026-04-01' });
    expect(r.status).toBe(409);
    expect((await api.get('/api/broutards/B1')).body.debut_engraissement).toBe('2026-03-01');
  });

  it('donne le détail avec ses pesées, 404 si inconnu', async () => {
    const r = await api.get('/api/broutards/B1');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ numero: 'B1', pesees: [] });
    expect((await api.get('/api/broutards/INCONNU')).status).toBe(404);
  });

  it('modifie un broutard (PUT) : mère, début, rendement', async () => {
    await creerBroutard(api, { numero: 'B-PUT', debut: '2026-03-01' });
    const r = await api.put('/api/broutards/B-PUT', { mere_id: mere.id, debut_engraissement: '2026-02-01', rendement: 60 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ numero: 'B-PUT', mere_id: mere.id, debut_engraissement: '2026-02-01', rendement: 60, rendement_applique: 60 });
    const r2 = await api.put('/api/broutards/B-PUT', { debut_engraissement: '2026-02-01', rendement: null });
    expect(r2.body).toMatchObject({ mere_id: null, rendement: null, rendement_applique: 58 });
    expect((await api.put('/api/broutards/B-PUT', { debut_engraissement: '2026-02-01', rendement: 50 })).status).toBe(400);
    expect((await api.put('/api/broutards/INCONNU', { debut_engraissement: '2026-02-01' })).status).toBe(404);
  });

  it('supprime un broutard et ses pesées (204), puis 404', async () => {
    const { peseeIds } = await creerBroutard(api, {
      numero: 'B-SUPPR',
      pesees: [{ date: '2026-01-10', poids: 250 }, { date: '2026-02-10', poids: 280 }],
    });
    expect((await api.delete('/api/broutards/B-SUPPR')).status).toBe(204);
    expect((await api.get('/api/broutards/B-SUPPR')).status).toBe(404);
    expect((await api.delete('/api/broutards/B-SUPPR')).status).toBe(404);
    expect((await api.get('/api/broutards/B-SUPPR/pesees')).body).toEqual([]);
    for (const id of peseeIds) expect((await api.delete(`/api/pesees/${id}`)).status).toBe(404);
    // Recréer le même numéro repart de zéro
    const r = await api.post('/api/broutards', { numero: 'B-SUPPR', debut_engraissement: '2026-05-01' });
    expect(r.status).toBe(201);
    expect(r.body.nb_pesees).toBe(0);
  });
});

describe('broutards : liste et filtre ?statut', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
    await creerBroutard(api, { numero: 'C2' });
    await creerBroutard(api, { numero: 'A1' });
    await creerBroutard(api, { numero: 'S1' });
    await creerBroutard(api, { numero: 'B3' });
    await api.post('/api/broutards/S1/sortie', { motif: 'vendu', date: '2026-06-01' });
    await api.post('/api/broutards/B3/sortie', { motif: 'mort', date: '2026-06-02' });
  });

  it('sans statut : tous, triés par numéro', async () => {
    const r = await api.get('/api/broutards');
    expect(r.status).toBe(200);
    expect(r.body.map((b) => b.numero)).toEqual(['A1', 'B3', 'C2', 'S1']);
  });

  it('statut=tous équivaut au défaut', async () => {
    const r = await api.get('/api/broutards?statut=tous');
    expect(r.status).toBe(200);
    expect(r.body.map((b) => b.numero)).toEqual(['A1', 'B3', 'C2', 'S1']);
  });

  it('statut=en_cours : seulement les non archivés', async () => {
    const r = await api.get('/api/broutards?statut=en_cours');
    expect(r.status).toBe(200);
    expect(r.body.map((b) => b.numero)).toEqual(['A1', 'C2']);
    expect(r.body.every((b) => b.sorti === false && b.sortie_date === null)).toBe(true);
  });

  it('statut=sortis : seulement les archivés', async () => {
    const r = await api.get('/api/broutards?statut=sortis');
    expect(r.status).toBe(200);
    expect(r.body.map((b) => [b.numero, b.sortie_motif, b.sortie_date])).toEqual([
      ['B3', 'mort', '2026-06-02'],
      ['S1', 'vendu', '2026-06-01'],
    ]);
    expect(r.body.every((b) => b.sorti === true)).toBe(true);
  });

  it.each(['archives', 'EN_COURS', 'sorti'])('statut=%s invalide → 400', async (statut) => {
    const r = await api.get(`/api/broutards?statut=${statut}`);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/statut/i);
  });
});

describe('données de démonstration (seed)', () => {
  let api;
  beforeAll(async () => {
    const r = await requete('POST', '/api/auth/login', { body: DEMO });
    api = client(r.body.token);
  });

  it('contient 3 broutards en cours et 3 sortis (abattoir, vendu, mort)', async () => {
    const enCours = (await api.get('/api/broutards?statut=en_cours')).body;
    const sortis = (await api.get('/api/broutards?statut=sortis')).body;
    // D'autres tests (E2E) peuvent ajouter des animaux au compte démo : on vérifie les animaux du seed.
    expect(enCours.map((b) => b.numero)).toEqual(expect.arrayContaining(['FR3001', 'FR3002', 'FR3003']));
    const motifs = Object.fromEntries(sortis.map((b) => [b.numero, b.sortie_motif]));
    expect(motifs).toMatchObject({ FR2950: 'abattoir', FR2951: 'vendu', FR2948: 'mort' });
    expect(sortis.find((b) => b.numero === 'FR2948').sortie_cause).toBe('Pneumonie');
  });

  it('calcule les GMQ attendus du seed', async () => {
    const tous = Object.fromEntries((await api.get('/api/broutards')).body.map((b) => [b.numero, b]));
    // FR3001 : 280 kg le 1er mars → carcasse 270 kg le 15 juin (rendement 58 % → 466 kg vif), 106 jours
    expect(tous.FR3001).toMatchObject({ gmq_g_jour: 1755, poids_carcasse: 270, poids_vif_estime: 466, a_carcasse: true, nb_pesees: 4 });
    // FR3002 : 300 → 390 kg en 61 jours ; rendement propre 60 %
    expect(tous.FR3002).toMatchObject({ gmq_g_jour: 1475, rendement: 60, rendement_applique: 60, a_carcasse: false });
    // FR3003 : aucune pesée
    expect(tous.FR3003).toMatchObject({ gmq_g_jour: null, nb_pesees: 0 });
    // FR2950 : 230 kg → carcasse 340 kg (586 kg vif) en 296 jours
    expect(tous.FR2950).toMatchObject({ gmq_g_jour: 1203, poids_carcasse: 340, poids_vif_estime: 586 });
    // FR2951 : 240 → 410 kg en 207 jours
    expect(tous.FR2951.gmq_g_jour).toBe(821);
  });
});
