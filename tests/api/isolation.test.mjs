// Isolation entre comptes : un exploitant ne voit ni ne modifie les animaux d'un autre.
import { describe, it, expect, beforeAll } from 'vitest';
import { nouveauCompte, creerBroutard } from './client.mjs';

describe('isolation entre deux comptes', () => {
  let a;
  let b;
  let mereA;
  let peseesA;

  beforeAll(async () => {
    a = await nouveauCompte('Ferme A');
    b = await nouveauCompte('Ferme B');
    mereA = (await a.post('/api/meres', { numero: 'MERE-1', nom: 'Rose' })).body;
    ({ peseeIds: peseesA } = await creerBroutard(a, {
      numero: 'X1',
      mere_id: mereA.id,
      pesees: [{ date: '2026-01-10', poids: 280 }, { date: '2026-03-10', poids: 340 }],
    }));
    await creerBroutard(a, { numero: 'X-SORTI' });
    await a.post('/api/broutards/X-SORTI/sortie', { motif: 'vendu', date: '2026-05-01' });
  });

  async function etatDeA() {
    return {
      meres: (await a.get('/api/meres')).body,
      broutards: (await a.get('/api/broutards')).body,
      x1: (await a.get('/api/broutards/X1')).body,
    };
  }

  it('B ne voit rien de A', async () => {
    expect((await b.get('/api/meres')).body).toEqual([]);
    for (const statut of ['tous', 'en_cours', 'sortis']) expect((await b.get(`/api/broutards?statut=${statut}`)).body).toEqual([]);
    expect((await b.get('/api/broutards/X1')).status).toBe(404);
    expect((await b.get('/api/broutards/X-SORTI')).status).toBe(404);
    expect((await b.get('/api/broutards/X1/pesees')).body ?? []).toEqual([]);
  });

  it('B ne peut rien modifier chez A', async () => {
    const avant = await etatDeA();
    const tentatives = [
      ['POST pesée', await b.post('/api/broutards/X1/pesees', { date: '2026-04-01', poids: 999 }), 404],
      ['DELETE pesée', await b.delete(`/api/pesees/${peseesA[0]}`), 404],
      ['PUT broutard', await b.put('/api/broutards/X1', { debut_engraissement: '2020-01-01', rendement: 55 }), 404],
      ['archiver', await b.post('/api/broutards/X1/sortie', { motif: 'mort', date: '2026-04-01' }), 404],
      ['restaurer', await b.delete('/api/broutards/X-SORTI/sortie'), 404],
      ['DELETE broutard', await b.delete('/api/broutards/X1'), 404],
      ['PUT mère', await b.put(`/api/meres/${mereA.id}`, { numero: 'VOLEE' }), 404],
      ['DELETE mère', await b.delete(`/api/meres/${mereA.id}`), 404],
    ];
    for (const [nom, r, attendu] of tentatives) expect(r.status, nom).toBe(attendu);
    expect(await etatDeA()).toEqual(avant);
  });

  it("B ne peut pas rattacher un broutard à la mère de A (400)", async () => {
    const r = await b.post('/api/broutards', { numero: 'Y1', debut_engraissement: '2026-01-10', mere_id: mereA.id });
    expect(r.status).toBe(400);
    expect((await b.get('/api/broutards/Y1')).status).toBe(404);
    await creerBroutard(b, { numero: 'Y2' });
    expect((await b.put('/api/broutards/Y2', { debut_engraissement: '2026-01-10', mere_id: mereA.id })).status).toBe(400);
  });

  it('le même numéro de broutard et de mère est permis dans les deux comptes, sans mélange', async () => {
    const avant = await etatDeA();
    const mereB = await b.post('/api/meres', { numero: 'MERE-1', nom: 'Autre Rose' });
    expect(mereB.status).toBe(201);
    const xb = await b.post('/api/broutards', { numero: 'X1', debut_engraissement: '2026-02-01', mere_id: mereB.body.id, rendement: 60 });
    expect(xb.status).toBe(201);
    expect(xb.body).toMatchObject({ numero: 'X1', mere_nom: 'Autre Rose', nb_pesees: 0, rendement: 60 });

    // Les pesées et l'archivage de B ne touchent pas le X1 de A
    await b.post('/api/broutards/X1/pesees', { date: '2026-02-01', poids: 200 });
    await b.post('/api/broutards/X1/pesees', { date: '2026-03-01', poids: 230, type: 'carcasse' });
    const arch = await b.post('/api/broutards/X1/sortie', { motif: 'abattoir', date: '2026-03-01' });
    expect(arch.status).toBe(200);
    expect(await etatDeA()).toEqual(avant);

    // Archiver puis restaurer chez A ne touche pas le X1 de B
    expect((await a.post('/api/broutards/X1/sortie', { motif: 'vendu', date: '2026-04-01' })).status).toBe(200);
    expect((await a.delete('/api/broutards/X1/sortie')).status).toBe(200);
    expect((await b.get('/api/broutards/X1')).body).toMatchObject({ sorti: true, sortie_motif: 'abattoir', nb_pesees: 2 });

    // Supprimer le X1 de B laisse celui de A
    expect((await b.delete('/api/broutards/X1')).status).toBe(204);
    expect((await a.get('/api/broutards/X1')).body).toMatchObject({ numero: 'X1', nb_pesees: 2, mere_nom: 'Rose' });
  });

  it('le jeton identifie le compte : /me renvoie chacun le sien', async () => {
    expect((await a.get('/api/auth/me')).body.id).toBe(a.compte.id);
    expect((await b.get('/api/auth/me')).body.id).toBe(b.compte.id);
    expect(a.compte.id).not.toBe(b.compte.id);
  });
});
