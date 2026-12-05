import { describe, it, expect, beforeAll } from 'vitest';
import { nouveauCompte, creerBroutard } from './client.mjs';

describe('mères', () => {
  let api;
  beforeAll(async () => {
    api = await nouveauCompte();
  });

  it("un nouveau compte n'a aucune mère", async () => {
    const r = await api.get('/api/meres');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it('crée une mère (201), avec ou sans nom', async () => {
    const r = await api.post('/api/meres', { numero: 'M-200', nom: 'Marguerite' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: expect.any(Number), numero: 'M-200', nom: 'Marguerite' });
    const r2 = await api.post('/api/meres', { numero: 'M-100' });
    expect(r2.status).toBe(201);
    expect(r2.body.nom).toBeNull();
  });

  it('liste les mères triées par numéro', async () => {
    const r = await api.get('/api/meres');
    expect(r.status).toBe(200);
    expect(r.body.map((m) => m.numero)).toEqual(['M-100', 'M-200']);
  });

  it('refuse une mère sans numéro (400)', async () => {
    expect((await api.post('/api/meres', { nom: 'Sans numéro' })).status).toBe(400);
    expect((await api.post('/api/meres', { numero: '' })).status).toBe(400);
  });

  it('le numéro est unique par compte (409)', async () => {
    const r = await api.post('/api/meres', { numero: 'M-200', nom: 'Autre' });
    expect(r.status).toBe(409);
    expect(r.body.error).toBeTruthy();
    const liste = await api.get('/api/meres');
    expect(liste.body.filter((m) => m.numero === 'M-200')).toHaveLength(1);
  });

  it('modifie une mère (PUT) et refuse un doublon (409) ou une mère inconnue (404)', async () => {
    const m = (await api.post('/api/meres', { numero: 'M-300' })).body;
    const r = await api.put(`/api/meres/${m.id}`, { numero: 'M-301', nom: 'Rose' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: m.id, numero: 'M-301', nom: 'Rose' });
    expect((await api.put(`/api/meres/${m.id}`, { numero: 'M-100' })).status).toBe(409);
    expect((await api.put(`/api/meres/${m.id}`, { nom: 'sans numéro' })).status).toBe(400);
    expect((await api.put('/api/meres/999999', { numero: 'X' })).status).toBe(404);
  });

  it('supprime une mère (204), puis 404', async () => {
    const m = (await api.post('/api/meres', { numero: 'M-400' })).body;
    expect((await api.delete(`/api/meres/${m.id}`)).status).toBe(204);
    expect((await api.delete(`/api/meres/${m.id}`)).status).toBe(404);
    expect((await api.get('/api/meres')).body.some((x) => x.id === m.id)).toBe(false);
  });

  it('supprimer une mère garde ses broutards, sans mère', async () => {
    const m = (await api.post('/api/meres', { numero: 'M-500', nom: 'Blanchette' })).body;
    const { broutard } = await creerBroutard(api, { numero: 'B-MERE', mere_id: m.id });
    expect(broutard).toMatchObject({ mere_id: m.id, mere_numero: 'M-500', mere_nom: 'Blanchette' });
    expect((await api.delete(`/api/meres/${m.id}`)).status).toBe(204);
    const r = await api.get('/api/broutards/B-MERE');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ mere_id: null, mere_numero: null });
  });
});
