// Parcours complet d'un broutard : ajout, pesées, carcasse, archivage proposé,
// « Sortis » et bilan, annulation, archivage manuel « Vendu sur pied »,
// restauration, suppression définitive. Joué sur ordinateur et sur téléphone.
import {
  test,
  expect,
  seConnecter,
  numeroUnique,
  ligneBroutard,
  estTelephone,
  verifierPasDeDebordement,
} from './fixtures.mjs';

// Moyenne arrondie, comme le bilan de l'application.
const moyenne = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const fr = (n) => new Intl.NumberFormat('fr-FR').format(n);
// « 1 669 » avec espace insécable fine : on accepte tout espace
const nombreRegex = (n) => new RegExp(fr(n).replace(/\s/g, '\\s'));

test('parcours complet : ajout, pesées, carcasse, archivage, annulation, vente, restauration, suppression', async ({
  page,
  apiDemo,
}, testInfo) => {
  const telephone = estTelephone(testInfo);
  const numero = numeroUnique(testInfo);
  const toast = page.locator('.zone-notification');
  const dialogue = page.getByRole('dialog');

  await seConnecter(page);
  if (telephone) await verifierPasDeDebordement(page, 'liste des broutards en cours');

  // --- Ajouter un broutard ---
  await page.getByLabel('Numéro de boucle').fill(numero);
  await page.getByLabel("Date de début d'engraissement").fill('2026-01-10');
  await page.getByRole('button', { name: 'Ajouter ce broutard' }).click();
  await expect(toast).toContainText('Le broutard a bien été ajouté.');
  await expect(ligneBroutard(page, numero)).toBeVisible();

  // --- Ouvrir sa fiche et ajouter deux pesées ---
  await ligneBroutard(page, numero).click();
  await expect(page.getByRole('heading', { name: `Broutard ${numero}` })).toBeVisible();
  await expect(page.getByText('Pas encore de résultat')).toBeVisible();

  await page.getByLabel('Date de la pesée').fill('2026-01-10');
  await page.getByLabel('Poids en kilos').fill('280');
  await page.getByRole('button', { name: 'Enregistrer la pesée' }).click();
  await expect(page.getByText('Pesée enregistrée.')).toBeVisible();
  await expect(page.getByRole('row', { name: /10 janvier 2026/ })).toBeVisible();

  await page.getByLabel('Date de la pesée').fill('2026-03-10');
  await page.getByLabel('Poids en kilos').fill('340');
  await page.getByRole('button', { name: 'Enregistrer la pesée' }).click();
  // 60 kg en 59 jours → 1 017 g/jour
  await expect(page.getByText(/1\s017 g \/ jour/).first()).toBeVisible();
  await expect(ligneBroutard(page, numero)).toContainText(/1\s017 g\/jour/);
  if (telephone) await verifierPasDeDebordement(page, 'fiche du broutard avec pesées');

  // --- Poids de carcasse → proposition d'archivage ---
  await page.getByLabel('Type de pesée').selectOption('carcasse');
  await page.getByLabel('Date de la pesée').fill('2026-06-01');
  await page.getByLabel('Poids en kilos').fill('300');
  await page.getByRole('button', { name: 'Enregistrer le poids de carcasse' }).click();

  await expect(dialogue).toBeVisible();
  await expect(dialogue.getByRole('heading', { name: `${numero} est parti à l'abattoir ?` })).toBeVisible();
  // 300 kg carcasse / 58 % = 517 kg vif ; (517 − 280) / 142 jours = 1 669 g/j
  await expect(dialogue).toContainText(/1\s669 g \/ jour/);
  await expect(dialogue).toContainText(/300 kg \(≈ 517 kg vif\)/);
  if (telephone) await verifierPasDeDebordement(page, "proposition d'archivage");

  // Bilan attendu, calculé à partir des sortis existants + notre broutard
  const sortisAvant = (await apiDemo.get('/api/broutards?statut=sortis')).filter((b) => b.sortie_date.startsWith('2026'));
  const bilan = [...sortisAvant, { sortie_motif: 'abattoir', gmq_g_jour: 1669, poids_carcasse: 300 }];
  const gmqMoyen = moyenne(bilan.filter((b) => b.sortie_motif !== 'mort' && b.gmq_g_jour != null).map((b) => b.gmq_g_jour));
  const carcasseMoyenne = moyenne(bilan.filter((b) => b.sortie_motif === 'abattoir' && b.poids_carcasse != null).map((b) => b.poids_carcasse));

  await dialogue.getByRole('button', { name: `Archiver ${numero}` }).click();
  await expect(dialogue).toBeHidden();
  await expect(toast).toContainText(`${numero} est archivé, dans « Sortis ».`);
  await expect(ligneBroutard(page, numero)).toBeHidden();

  // --- Il apparaît dans « Sortis » avec le bilan ---
  await page.getByRole('button', { name: /^Sortis \(\d+\)$/ }).click();
  await expect(page.getByRole('heading', { name: 'Bilan 2026' })).toBeVisible();
  const stat = (libelle) => page.getByText(libelle, { exact: true }).locator('..');
  await expect(stat('Sortis')).toContainText(String(bilan.length));
  await expect(stat('GMQ moyen (g / jour)')).toContainText(nombreRegex(gmqMoyen));
  await expect(stat('Carcasse moyenne (kg)')).toContainText(nombreRegex(carcasseMoyenne));
  await expect(ligneBroutard(page, numero)).toBeVisible();
  await expect(ligneBroutard(page, numero)).toContainText('Abattoir');

  // --- « Annuler » dans le message le remet en cours ---
  await toast.getByRole('button', { name: 'Annuler' }).click();
  await expect(toast).toContainText(`${numero} est de nouveau en cours.`);
  await expect(page.getByRole('button', { name: /^En cours \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(ligneBroutard(page, numero)).toBeVisible();
  await expect(page.getByRole('heading', { name: `Broutard ${numero}` })).toBeVisible();
  // La carcasse saisie avant l'archivage est toujours là (seul un poids saisi à l'archivage est retiré)
  await expect(page.getByText(/Abattu · carcasse 300 kg/)).toBeVisible();

  // --- On retire la carcasse (confirmation du navigateur) puis archivage manuel « Vendu sur pied » ---
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Supprimer la pesée du 1 juin 2026' }).click();
  await expect(page.getByText('Pesée supprimée.')).toBeVisible();
  await expect(page.getByText(/Abattu · carcasse/)).toBeHidden();

  await page.getByRole('button', { name: 'Archiver ce broutard' }).click();
  await expect(dialogue.getByRole('heading', { name: `Sortie de ${numero}` })).toBeVisible();
  await dialogue.getByLabel('Vendu sur pied').check();
  await dialogue.getByLabel('Date de sortie').fill('2026-06-20');
  await dialogue.getByLabel(/Poids à la vente/).fill('430');
  if (telephone) await verifierPasDeDebordement(page, "formulaire d'archivage");
  await dialogue.getByRole('button', { name: `Archiver ${numero}` }).click();
  await expect(dialogue).toBeHidden();
  await expect(toast).toContainText(`${numero} est archivé, dans « Sortis ».`);

  // --- Fiche archivée : vente, GMQ final avec le poids de vente ---
  await page.getByRole('button', { name: /^Sortis \(\d+\)$/ }).click();
  await ligneBroutard(page, numero).click();
  await expect(page.getByRole('heading', { name: `Broutard ${numero}` })).toBeVisible();
  await expect(page.getByText('Vendu sur pied le 20 juin 2026')).toBeVisible();
  // (430 − 280) / 161 jours = 932 g/j
  await expect(page.getByText('GMQ final : 932 g / jour')).toBeVisible();
  // Lecture seule : pas de formulaire de pesée
  await expect(page.getByLabel('Poids en kilos')).toHaveCount(0);
  if (telephone) await verifierPasDeDebordement(page, 'onglet Sortis, bilan et fiche archivée');

  // --- Restauration depuis la fiche archivée ---
  await page.getByRole('button', { name: 'Remettre dans les en cours' }).click();
  await expect(toast).toContainText(`${numero} est de retour dans les en cours.`);
  await expect(page.getByRole('button', { name: /^En cours \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: `Broutard ${numero}` })).toBeVisible();
  await expect(page.getByRole('row', { name: /20 juin 2026/ })).toBeVisible();

  // --- Suppression définitive, avec la fenêtre de confirmation ---
  await page.getByRole('button', { name: 'Créé par erreur ? Le supprimer' }).click();
  await expect(dialogue.getByRole('heading', { name: `Supprimer ${numero} définitivement ?` })).toBeVisible();
  await expect(dialogue).toContainText('Ses 3 pesées seront effacées');
  if (telephone) await verifierPasDeDebordement(page, 'confirmation de suppression');
  // « Garder » ferme sans rien supprimer
  await dialogue.getByRole('button', { name: `Garder ${numero}` }).click();
  await expect(dialogue).toBeHidden();
  await expect(ligneBroutard(page, numero)).toBeVisible();

  await page.getByRole('button', { name: 'Créé par erreur ? Le supprimer' }).click();
  await dialogue.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(toast).toContainText(`${numero} a été supprimé.`);
  await expect(ligneBroutard(page, numero)).toHaveCount(0);
  expect((await apiDemo.get('/api/broutards')).some((b) => b.numero === numero)).toBe(false);
});

test("suppression définitive d'un broutard archivé, depuis sa fiche", async ({ page, apiDemo }, testInfo) => {
  const numero = numeroUnique(testInfo, 'MORT');
  // Préparation par l'API : un broutard mort, avec deux pesées
  expect((await apiDemo.post('/api/broutards', { numero, debut_engraissement: '2026-02-01' })).status()).toBe(201);
  await apiDemo.post(`/api/broutards/${numero}/pesees`, { date: '2026-02-01', poids: 250 });
  await apiDemo.post(`/api/broutards/${numero}/pesees`, { date: '2026-03-01', poids: 275 });
  expect((await apiDemo.post(`/api/broutards/${numero}/sortie`, { motif: 'mort', date: '2026-03-15', cause: 'Pneumonie' })).status()).toBe(200);

  await seConnecter(page);
  await page.getByRole('button', { name: /^Sortis \(\d+\)$/ }).click();
  await ligneBroutard(page, numero).click();
  await expect(page.getByText('Mort le 15 mars 2026')).toBeVisible();
  await expect(page.getByText('Cause : Pneumonie')).toBeVisible();

  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  const dialogue = page.getByRole('dialog');
  await expect(dialogue.getByRole('heading', { name: `Supprimer ${numero} définitivement ?` })).toBeVisible();
  await expect(dialogue).toContainText('il disparaîtra de vos bilans');
  if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'confirmation de suppression (archivé)');
  await dialogue.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.locator('.zone-notification')).toContainText(`${numero} a été supprimé.`);
  await expect(ligneBroutard(page, numero)).toHaveCount(0);
  expect((await apiDemo.get('/api/broutards')).some((b) => b.numero === numero)).toBe(false);
});

test("ajout du poids de carcasse manquant sur une fiche archivée (sortie d'abattoir)", async ({ page, apiDemo }, testInfo) => {
  const numero = numeroUnique(testInfo, 'ABAT');
  await apiDemo.post('/api/broutards', { numero, debut_engraissement: '2026-01-10' });
  await apiDemo.post(`/api/broutards/${numero}/pesees`, { date: '2026-01-10', poids: 280 });
  await apiDemo.post(`/api/broutards/${numero}/sortie`, { motif: 'abattoir', date: '2026-06-01' });
  // Nettoyage même en cas d'échec, pour ne pas fausser le bilan des autres tests
  try {
    await seConnecter(page);
    await page.getByRole('button', { name: /^Sortis \(\d+\)$/ }).click();
    await ligneBroutard(page, numero).click();
    await expect(page.getByText("Parti à l'abattoir le 1 juin 2026")).toBeVisible();
    await expect(page.getByText('GMQ final : pas de résultat')).toBeVisible();
    await page.getByLabel('Poids de carcasse (kg)').fill('300');
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.locator('.zone-notification')).toContainText('Poids de carcasse ajouté.');
    await expect(page.getByText('Carcasse 300 kg', { exact: true })).toBeVisible();
    await expect(page.getByText(/GMQ final : 1\s669 g \/ jour/)).toBeVisible();
    await expect(page.getByLabel('Poids de carcasse (kg)')).toHaveCount(0);
  } finally {
    await apiDemo.delete(`/api/broutards/${numero}`);
  }
});
