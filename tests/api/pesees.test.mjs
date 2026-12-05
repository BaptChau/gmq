import { describe, it, expect, beforeAll } from 'vitest';
import { nouveauCompte, creerBroutard } from './client.mjs';

describe('pesées', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
    await creerBroutard(api, { numero: 'P1', debut: '2026-03-01' });
  });

  it('ajoute une pesée sur pied (201), type vif par défaut', async () => {
    const r = await api.post('/api/broutards/P1/pesees', { date: '2026-03-01', poids: 280 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: expect.any(Number), broutard_numero: 'P1', date: '2026-03-01', poids: 280, type: 'vif' });
  });

  it('ajoute une pesée de carcasse (201)', async () => {
    await creerBroutard(api, { numero: 'P-CARC' });
    const r = await api.post('/api/broutards/P-CARC/pesees', { date: '2026-06-15', poids: 270.5, type: 'carcasse' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ poids: 270.5, type: 'carcasse' });
  });

  it.each([
    ['sans date', { poids: 300 }],
    ['sans poids', { date: '2026-04-01' }],
    ['avec un type inconnu', { date: '2026-04-01', poids: 300, type: 'estimation' }],
  ])('refuse une pesée %s (400)', async (_, body) => {
    const r = await api.post('/api/broutards/P1/pesees', body);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it('404 pour un broutard inconnu', async () => {
    expect((await api.post('/api/broutards/INCONNU/pesees', { date: '2026-04-01', poids: 300 })).status).toBe(404);
  });

  it('liste les pesées par date croissante, quel que soit l’ordre de saisie', async () => {
    await creerBroutard(api, { numero: 'P-ORDRE' });
    await api.post('/api/broutards/P-ORDRE/pesees', { date: '2026-05-01', poids: 365 });
    await api.post('/api/broutards/P-ORDRE/pesees', { date: '2026-03-01', poids: 280 });
    await api.post('/api/broutards/P-ORDRE/pesees', { date: '2026-04-01', poids: 320 });
    const liste = await api.get('/api/broutards/P-ORDRE/pesees');
    expect(liste.status).toBe(200);
    expect(liste.body.map((p) => p.date)).toEqual(['2026-03-01', '2026-04-01', '2026-05-01']);
    const detail = await api.get('/api/broutards/P-ORDRE');
    expect(detail.body.pesees.map((p) => p.poids)).toEqual([280, 320, 365]);
    expect(detail.body.premiere_pesee).toMatchObject({ date: '2026-03-01', poids: 280 });
    expect(detail.body.derniere_pesee).toMatchObject({ date: '2026-05-01', poids: 365 });
  });

  it('supprime une pesée (204), puis 404', async () => {
    const { peseeIds } = await creerBroutard(api, { numero: 'P-SUPPR', pesees: [{ date: '2026-03-01', poids: 280 }] });
    expect((await api.delete(`/api/pesees/${peseeIds[0]}`)).status).toBe(204);
    expect((await api.delete(`/api/pesees/${peseeIds[0]}`)).status).toBe(404);
    expect((await api.get('/api/broutards/P-SUPPR')).body.nb_pesees).toBe(0);
    expect((await api.delete('/api/pesees/99999999')).status).toBe(404);
  });
});

describe('GMQ (g/jour) et conversion carcasse → poids vif', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
  });
  const gmq = async (numero) => (await api.get(`/api/broutards/${numero}`)).body;

  it('null avec moins de 2 pesées', async () => {
    await creerBroutard(api, { numero: 'G0' });
    expect((await gmq('G0')).gmq_g_jour).toBeNull();
    await api.post('/api/broutards/G0/pesees', { date: '2026-03-01', poids: 280 });
    const b = await gmq('G0');
    expect(b).toMatchObject({ gmq_g_jour: null, nb_pesees: 1 });
  });

  it('null si les deux pesées sont le même jour', async () => {
    await creerBroutard(api, {
      numero: 'G-MEMEJOUR',
      pesees: [{ date: '2026-03-01', poids: 280 }, { date: '2026-03-01', poids: 290 }],
    });
    expect((await gmq('G-MEMEJOUR')).gmq_g_jour).toBeNull();
  });

  it('(dernier − premier) / jours, en g/jour arrondi', async () => {
    // 280 → 320 kg en 31 jours : 40 / 31 = 1,2903 kg/j → 1 290 g/j
    await creerBroutard(api, {
      numero: 'G1',
      pesees: [{ date: '2026-03-01', poids: 280 }, { date: '2026-04-01', poids: 320 }],
    });
    expect(await gmq('G1')).toMatchObject({ gmq_g_jour: 1290, nb_pesees: 2, a_carcasse: false });
    // Une pesée intermédiaire ne change pas le calcul (premier et dernier seulement)
    await api.post('/api/broutards/G1/pesees', { date: '2026-03-15', poids: 400 });
    expect((await gmq('G1')).gmq_g_jour).toBe(1290);
    // La liste porte le même GMQ que le détail
    const liste = (await api.get('/api/broutards')).body;
    expect(liste.find((b) => b.numero === 'G1').gmq_g_jour).toBe(1290);
  });

  it('GMQ négatif si l’animal perd du poids', async () => {
    await creerBroutard(api, {
      numero: 'G-PERTE',
      pesees: [{ date: '2026-03-01', poids: 300 }, { date: '2026-03-11', poids: 290 }],
    });
    expect((await gmq('G-PERTE')).gmq_g_jour).toBe(-1000);
  });

  it('le GMQ se met à jour après suppression d’une pesée', async () => {
    const { peseeIds } = await creerBroutard(api, {
      numero: 'G-MAJ',
      pesees: [
        { date: '2026-03-01', poids: 280 },
        { date: '2026-04-01', poids: 320 },
        { date: '2026-05-01', poids: 365 },
      ],
    });
    // 85 kg en 61 jours → 1 393 g/j
    expect((await gmq('G-MAJ')).gmq_g_jour).toBe(1393);
    await api.delete(`/api/pesees/${peseeIds[2]}`);
    expect((await gmq('G-MAJ')).gmq_g_jour).toBe(1290);
  });

  // 280 kg vif le 1er mars, carcasse 270 kg le 15 juin (106 jours)
  it.each([
    [null, 58, 466, 1755], // défaut 58 % : 270 / 0,58 = 465,5 → 466 kg ; (466 − 280) / 106
    [55, 55, 491, 1991], // 270 / 0,55 = 490,9 → 491 kg
    [58, 58, 466, 1755],
    [60, 60, 450, 1604], // 270 / 0,60 = 450 kg
  ])('carcasse convertie avec le rendement %s → %i %% : %i kg vif, %i g/j', async (rendement, applique, vif, attendu) => {
    const numero = `G-RD-${rendement ?? 'defaut'}`;
    await creerBroutard(api, {
      numero,
      debut: '2026-03-01',
      rendement,
      pesees: [{ date: '2026-03-01', poids: 280 }, { date: '2026-06-15', poids: 270, type: 'carcasse' }],
    });
    const b = await gmq(numero);
    expect(b).toMatchObject({
      rendement,
      rendement_applique: applique,
      poids_carcasse: 270,
      poids_vif_estime: vif,
      a_carcasse: true,
      gmq_g_jour: attendu,
    });
    expect(b.derniere_pesee).toMatchObject({ type: 'carcasse', poids: 270, poids_vif: vif, date: '2026-06-15' });
    expect(b.premiere_pesee).toMatchObject({ type: 'vif', poids: 280, poids_vif: 280 });
  });

  it('changer le rendement du broutard recalcule le poids vif estimé et le GMQ', async () => {
    await creerBroutard(api, {
      numero: 'G-CHANGE',
      debut: '2026-03-01',
      pesees: [{ date: '2026-03-01', poids: 280 }, { date: '2026-06-15', poids: 270, type: 'carcasse' }],
    });
    expect(await gmq('G-CHANGE')).toMatchObject({ poids_vif_estime: 466, gmq_g_jour: 1755 });
    await api.put('/api/broutards/G-CHANGE', { debut_engraissement: '2026-03-01', rendement: 55 });
    expect(await gmq('G-CHANGE')).toMatchObject({ rendement_applique: 55, poids_vif_estime: 491, gmq_g_jour: 1991 });
  });

  it('avec plusieurs carcasses, la dernière fait foi', async () => {
    await creerBroutard(api, {
      numero: 'G-2CARC',
      pesees: [
        { date: '2026-03-01', poids: 280 },
        { date: '2026-06-10', poids: 250, type: 'carcasse' },
        { date: '2026-06-15', poids: 290, type: 'carcasse' },
      ],
    });
    // 290 / 0,58 = 500 kg
    expect(await gmq('G-2CARC')).toMatchObject({ poids_carcasse: 290, poids_vif_estime: 500 });
  });
});
