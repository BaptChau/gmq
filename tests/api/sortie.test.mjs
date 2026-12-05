// Sortie de l'élevage (archivage) : POST / DELETE /api/broutards/:numero/sortie
import { describe, it, expect, beforeAll } from 'vitest';
import { nouveauCompte, creerBroutard } from './client.mjs';

const VIF = [{ date: '2026-01-10', poids: 280 }, { date: '2026-03-10', poids: 340 }];

describe('archivage : cas nominaux', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
  });

  it("abattoir avec poids : la carcasse devient la dernière pesée et pesee_ajoutee_id est renvoyé", async () => {
    await creerBroutard(api, { numero: 'A-ABAT', debut: '2026-01-10', pesees: VIF });
    const r = await api.post('/api/broutards/A-ABAT/sortie', { motif: 'abattoir', date: '2026-06-01', poids: 300, cause: 'ignorée' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      numero: 'A-ABAT',
      sorti: true,
      sortie_motif: 'abattoir',
      sortie_date: '2026-06-01',
      sortie_cause: null,
      pesee_ajoutee_id: expect.any(Number),
      a_carcasse: true,
      poids_carcasse: 300,
      poids_vif_estime: 517, // 300 / 0,58
      nb_pesees: 3,
      gmq_g_jour: 1669, // (517 − 280) / 142 jours
    });
    expect(r.body.derniere_pesee).toMatchObject({ date: '2026-06-01', poids: 300, type: 'carcasse' });
    const detail = (await api.get('/api/broutards/A-ABAT')).body;
    expect(detail.pesees.at(-1)).toMatchObject({ id: r.body.pesee_ajoutee_id, type: 'carcasse', poids: 300 });
  });

  it('abattoir sans poids : aucune pesée ajoutée (pesee_ajoutee_id null)', async () => {
    await creerBroutard(api, { numero: 'A-ABAT-SANS', pesees: VIF });
    const r = await api.post('/api/broutards/A-ABAT-SANS/sortie', { motif: 'abattoir', date: '2026-06-01' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sorti: true, pesee_ajoutee_id: null, a_carcasse: false, nb_pesees: 2 });
  });

  it('un poids vide ("") est ignoré', async () => {
    await creerBroutard(api, { numero: 'A-POIDS-VIDE', pesees: VIF });
    const r = await api.post('/api/broutards/A-POIDS-VIDE/sortie', { motif: 'vendu', date: '2026-06-01', poids: '' });
    expect(r.status).toBe(200);
    expect(r.body.pesee_ajoutee_id).toBeNull();
  });

  it('vendu avec poids : pesée sur pied ajoutée, prise en compte dans le GMQ final', async () => {
    await creerBroutard(api, { numero: 'A-VENDU', pesees: VIF });
    const r = await api.post('/api/broutards/A-VENDU/sortie', { motif: 'vendu', date: '2026-06-20', poids: 430 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sortie_motif: 'vendu', pesee_ajoutee_id: expect.any(Number), a_carcasse: false, gmq_g_jour: 932 });
    expect(r.body.derniere_pesee).toMatchObject({ date: '2026-06-20', poids: 430, type: 'vif' });
  });

  it('mort : le poids est ignoré, la cause est gardée (sans espaces autour)', async () => {
    await creerBroutard(api, { numero: 'A-MORT', pesees: VIF });
    const r = await api.post('/api/broutards/A-MORT/sortie', { motif: 'mort', date: '2026-04-01', poids: 350, cause: '  Pneumonie ' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sortie_motif: 'mort', sortie_cause: 'Pneumonie', pesee_ajoutee_id: null, nb_pesees: 2 });
  });

  it.each([
    ['absente', {}],
    ['vide', { cause: '   ' }],
  ])('mort : cause %s → null', async (_, extra) => {
    const numero = `A-MORT-${Object.keys(extra).length}`;
    await creerBroutard(api, { numero });
    const r = await api.post(`/api/broutards/${numero}/sortie`, { motif: 'mort', date: '2026-04-01', ...extra });
    expect(r.status).toBe(200);
    expect(r.body.sortie_cause).toBeNull();
  });

  it('la date de sortie peut être le jour du début d’engraissement', async () => {
    await creerBroutard(api, { numero: 'A-JOUR0', debut: '2026-03-01' });
    const r = await api.post('/api/broutards/A-JOUR0/sortie', { motif: 'mort', date: '2026-03-01' });
    expect(r.status).toBe(200);
  });

  it('un archivé passe de la liste « en_cours » à « sortis »', async () => {
    await creerBroutard(api, { numero: 'A-LISTE' });
    const avant = (await api.get('/api/broutards?statut=en_cours')).body.map((b) => b.numero);
    expect(avant).toContain('A-LISTE');
    await api.post('/api/broutards/A-LISTE/sortie', { motif: 'vendu', date: '2026-05-01' });
    expect((await api.get('/api/broutards?statut=en_cours')).body.map((b) => b.numero)).not.toContain('A-LISTE');
    expect((await api.get('/api/broutards?statut=sortis')).body.map((b) => b.numero)).toContain('A-LISTE');
  });
});

describe('archivage : validation', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
    await creerBroutard(api, { numero: 'V1', debut: '2026-03-01', pesees: [{ date: '2026-03-01', poids: 280 }] });
  });

  it.each([
    ['motif absent', { date: '2026-06-01' }],
    ['motif inconnu', { motif: 'perdu', date: '2026-06-01' }],
    ['motif en majuscules', { motif: 'ABATTOIR', date: '2026-06-01' }],
    ['date absente', { motif: 'vendu' }],
    ['date impossible (30 février)', { motif: 'vendu', date: '2026-02-30' }],
    ['date au format français', { motif: 'vendu', date: '01/06/2026' }],
    ['date avec heure', { motif: 'vendu', date: '2026-06-01T10:00:00Z' }],
    ['date non textuelle', { motif: 'vendu', date: 20260601 }],
    ['date avant le début d’engraissement', { motif: 'vendu', date: '2026-02-28' }],
    ['poids négatif', { motif: 'vendu', date: '2026-06-01', poids: -3 }],
    ['poids nul', { motif: 'abattoir', date: '2026-06-01', poids: 0 }],
    ['poids non numérique', { motif: 'vendu', date: '2026-06-01', poids: 'lourd' }],
  ])('400 si %s, et rien ne change', async (_, body) => {
    const r = await api.post('/api/broutards/V1/sortie', body);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
    const b = (await api.get('/api/broutards/V1')).body;
    expect(b).toMatchObject({ sorti: false, sortie_date: null, sortie_motif: null, nb_pesees: 1 });
  });

  it('404 pour un broutard inconnu', async () => {
    expect((await api.post('/api/broutards/INCONNU/sortie', { motif: 'vendu', date: '2026-06-01' })).status).toBe(404);
    expect((await api.delete('/api/broutards/INCONNU/sortie')).status).toBe(404);
  });

  it('409 si le broutard est déjà archivé (date et motif inchangés)', async () => {
    await creerBroutard(api, { numero: 'V-DEJA' });
    expect((await api.post('/api/broutards/V-DEJA/sortie', { motif: 'vendu', date: '2026-06-01' })).status).toBe(200);
    const r = await api.post('/api/broutards/V-DEJA/sortie', { motif: 'mort', date: '2026-07-01' });
    expect(r.status).toBe(409);
    expect((await api.get('/api/broutards/V-DEJA')).body).toMatchObject({ sortie_motif: 'vendu', sortie_date: '2026-06-01' });
  });

  it('409 si on saisit un poids de carcasse alors qu’une carcasse existe déjà', async () => {
    await creerBroutard(api, {
      numero: 'V-CARC',
      pesees: [{ date: '2026-03-01', poids: 280 }, { date: '2026-06-01', poids: 300, type: 'carcasse' }],
    });
    const r = await api.post('/api/broutards/V-CARC/sortie', { motif: 'abattoir', date: '2026-06-01', poids: 310 });
    expect(r.status).toBe(409);
    expect((await api.get('/api/broutards/V-CARC')).body).toMatchObject({ sorti: false, nb_pesees: 2 });
    // Sans poids, l'archivage abattoir reste possible (carcasse déjà saisie)
    const r2 = await api.post('/api/broutards/V-CARC/sortie', { motif: 'abattoir', date: '2026-06-01' });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ pesee_ajoutee_id: null, poids_carcasse: 300 });
  });
});

describe('restauration (DELETE …/sortie)', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
  });

  it('remet le broutard en cours, pesées intactes', async () => {
    await creerBroutard(api, { numero: 'R1', pesees: VIF });
    await api.post('/api/broutards/R1/sortie', { motif: 'mort', date: '2026-04-01', cause: 'Météorisation' });
    const r = await api.delete('/api/broutards/R1/sortie');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ numero: 'R1', sorti: false, sortie_date: null, sortie_motif: null, sortie_cause: null, nb_pesees: 2 });
    expect((await api.get('/api/broutards?statut=en_cours')).body.map((b) => b.numero)).toContain('R1');
  });

  it('409 pour un broutard qui n’est pas archivé', async () => {
    await creerBroutard(api, { numero: 'R-EN-COURS' });
    const r = await api.delete('/api/broutards/R-EN-COURS/sortie');
    expect(r.status).toBe(409);
    expect(r.body.error).toBeTruthy();
  });

  it('annuler un archivage = restaurer puis supprimer la pesée ajoutée (comme le bouton « Annuler »)', async () => {
    await creerBroutard(api, { numero: 'R-ANNULER', pesees: VIF });
    const avant = (await api.get('/api/broutards/R-ANNULER')).body;
    const arch = await api.post('/api/broutards/R-ANNULER/sortie', { motif: 'vendu', date: '2026-06-20', poids: 430 });
    expect(arch.status).toBe(200);
    expect((await api.delete('/api/broutards/R-ANNULER/sortie')).status).toBe(200);
    expect((await api.delete(`/api/pesees/${arch.body.pesee_ajoutee_id}`)).status).toBe(204);
    const apres = (await api.get('/api/broutards/R-ANNULER')).body;
    expect(apres).toMatchObject({ sorti: false, nb_pesees: avant.nb_pesees, gmq_g_jour: avant.gmq_g_jour });
    expect(apres.pesees).toEqual(avant.pesees);
  });

  it('un broutard restauré peut être de nouveau archivé', async () => {
    await creerBroutard(api, { numero: 'R-BIS' });
    await api.post('/api/broutards/R-BIS/sortie', { motif: 'vendu', date: '2026-06-01' });
    await api.delete('/api/broutards/R-BIS/sortie');
    const r = await api.post('/api/broutards/R-BIS/sortie', { motif: 'mort', date: '2026-06-02' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sortie_motif: 'mort', sortie_date: '2026-06-02' });
  });
});

describe('un broutard archivé est en lecture seule', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
  });

  it('409 pour ajouter une pesée sur pied', async () => {
    await creerBroutard(api, { numero: 'L-VIF', pesees: VIF });
    await api.post('/api/broutards/L-VIF/sortie', { motif: 'abattoir', date: '2026-06-01' });
    const r = await api.post('/api/broutards/L-VIF/pesees', { date: '2026-06-02', poids: 400 });
    expect(r.status).toBe(409);
    expect(r.body.error).toBeTruthy();
    expect((await api.get('/api/broutards/L-VIF')).body.nb_pesees).toBe(2);
  });

  it('sortie abattoir sans carcasse : on peut ajouter la carcasse manquante (201), une seule fois (409)', async () => {
    await creerBroutard(api, { numero: 'L-CARC', pesees: VIF });
    await api.post('/api/broutards/L-CARC/sortie', { motif: 'abattoir', date: '2026-06-01' });
    const r = await api.post('/api/broutards/L-CARC/pesees', { date: '2026-06-01', poids: 300, type: 'carcasse' });
    expect(r.status).toBe(201);
    const b = (await api.get('/api/broutards/L-CARC')).body;
    expect(b).toMatchObject({ sorti: true, a_carcasse: true, poids_carcasse: 300, poids_vif_estime: 517, gmq_g_jour: 1669 });
    expect((await api.post('/api/broutards/L-CARC/pesees', { date: '2026-06-01', poids: 310, type: 'carcasse' })).status).toBe(409);
  });

  it('409 pour ajouter une carcasse à une sortie abattoir qui en a déjà une', async () => {
    await creerBroutard(api, { numero: 'L-CARC2', pesees: VIF });
    await api.post('/api/broutards/L-CARC2/sortie', { motif: 'abattoir', date: '2026-06-01', poids: 300 });
    expect((await api.post('/api/broutards/L-CARC2/pesees', { date: '2026-06-01', poids: 310, type: 'carcasse' })).status).toBe(409);
  });

  it.each(['vendu', 'mort'])('409 pour ajouter une carcasse à une sortie « %s »', async (motif) => {
    const numero = `L-${motif}`;
    await creerBroutard(api, { numero, pesees: VIF });
    await api.post(`/api/broutards/${numero}/sortie`, { motif, date: '2026-06-01' });
    expect((await api.post(`/api/broutards/${numero}/pesees`, { date: '2026-06-01', poids: 300, type: 'carcasse' })).status).toBe(409);
  });

  it('409 pour supprimer une pesée (y compris celle ajoutée à l’archivage)', async () => {
    const { peseeIds } = await creerBroutard(api, { numero: 'L-SUPPR', pesees: VIF });
    const arch = await api.post('/api/broutards/L-SUPPR/sortie', { motif: 'vendu', date: '2026-06-20', poids: 430 });
    expect((await api.delete(`/api/pesees/${peseeIds[0]}`)).status).toBe(409);
    expect((await api.delete(`/api/pesees/${arch.body.pesee_ajoutee_id}`)).status).toBe(409);
    expect((await api.get('/api/broutards/L-SUPPR')).body.nb_pesees).toBe(3);
  });

  it('un archivé peut être supprimé définitivement (204)', async () => {
    const { peseeIds } = await creerBroutard(api, { numero: 'L-DEF', pesees: VIF });
    await api.post('/api/broutards/L-DEF/sortie', { motif: 'mort', date: '2026-04-01' });
    expect((await api.delete('/api/broutards/L-DEF')).status).toBe(204);
    expect((await api.get('/api/broutards/L-DEF')).status).toBe(404);
    expect((await api.delete(`/api/pesees/${peseeIds[0]}`)).status).toBe(404);
  });
});
