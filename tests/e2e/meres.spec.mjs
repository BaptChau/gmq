// Mères depuis l'interface : création, rattachement d'un broutard, suppression.
// Vérifie que ce que le frontend envoie (numéro textuel, mere_id numérique) passe
// aussi avec l'API à validation stricte.
import { test, expect, seConnecter, numeroUnique, ligneBroutard, estTelephone, verifierPasDeDebordement } from './fixtures.mjs';

test('ajouter une mère, lui rattacher un broutard, puis supprimer les deux', async ({ page, apiDemo }, testInfo) => {
  const numeroMere = numeroUnique(testInfo, 'MERE');
  const numero = numeroUnique(testInfo, 'VEAU');
  const toast = page.locator('.zone-notification');
  try {
    await seConnecter(page);

    await page.getByLabel('Numéro de la mère').fill(numeroMere);
    await page.getByLabel('Nom (facultatif)').fill('Noisette');
    await page.getByRole('button', { name: 'Ajouter cette mère' }).click();
    await expect(page.getByRole('button', { name: `Supprimer la mère ${numeroMere}` })).toBeVisible();

    await page.getByLabel('Numéro de boucle').fill(numero);
    await page.getByLabel('Mère (facultatif)').selectOption({ label: `${numeroMere} — Noisette` });
    await page.getByLabel("Date de début d'engraissement").fill('2026-02-01');
    await page.getByLabel('Rendement carcasse').selectOption('60');
    await page.getByRole('button', { name: 'Ajouter ce broutard' }).click();
    await expect(toast).toContainText('Le broutard a bien été ajouté.');
    await expect(ligneBroutard(page, numero)).toContainText(numeroMere);

    await ligneBroutard(page, numero).click();
    await expect(page.getByText(`Mère : ${numeroMere} (Noisette)`)).toBeVisible();
    await expect(page.getByText('Rendement : 60 %')).toBeVisible();
    await page.getByLabel('Date de la pesée').fill('2026-02-01');
    await page.getByLabel('Poids en kilos').fill('251.5');
    await page.getByRole('button', { name: 'Enregistrer la pesée' }).click();
    await expect(page.getByText('Pesée enregistrée.')).toBeVisible();
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'fiche avec mère');

    const b = (await apiDemo.get(`/api/broutards/${numero}`));
    expect(b).toMatchObject({ mere_numero: numeroMere, mere_nom: 'Noisette', rendement: 60, nb_pesees: 1 });
    expect(b.pesees[0]).toMatchObject({ date: '2026-02-01', poids: 251.5, type: 'vif' });

    // Supprimer la mère laisse le broutard, sans mère
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: `Supprimer la mère ${numeroMere}` }).click();
    await expect(page.getByRole('button', { name: `Supprimer la mère ${numeroMere}` })).toHaveCount(0);
    await expect.poll(async () => (await apiDemo.get(`/api/broutards/${numero}`)).mere_id).toBeNull();
  } finally {
    await apiDemo.delete(`/api/broutards/${numero}`);
    const meres = await apiDemo.get('/api/meres');
    for (const m of meres.filter((x) => x.numero === numeroMere)) await apiDemo.delete(`/api/meres/${m.id}`);
  }
});
