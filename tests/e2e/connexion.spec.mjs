// Connexion, inscription et session (valable sur master et sur la nouvelle structure).
import { randomUUID } from 'node:crypto';
import { test, expect, seConnecter, ROUTES, DEMO, ligneBroutard, estTelephone, verifierPasDeDebordement } from './fixtures.mjs';

test('connexion avec le compte de démonstration : données du seed visibles', async ({ page }, testInfo) => {
  await page.goto(ROUTES.connexion);
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'écran de connexion');
  await seConnecter(page);
  await expect(page.getByText('GAEC de démonstration')).toBeVisible();
  for (const n of ['FR3001', 'FR3002', 'FR3003']) await expect(ligneBroutard(page, n)).toBeVisible();
  // FR3001 a une carcasse : signalé « à archiver », GMQ 1 755 g/jour
  await expect(ligneBroutard(page, 'FR3001')).toContainText('Abattu · à archiver');
  await expect(ligneBroutard(page, 'FR3001')).toContainText(/1\s755 g\/jour/);
  await expect(page).toHaveURL(new RegExp(`${ROUTES.appli === '/' ? '/$' : ROUTES.appli}`));
});

test('mauvais mot de passe : message d’erreur, pas de connexion', async ({ page }) => {
  await page.goto(ROUTES.connexion);
  await page.getByLabel('Adresse email').fill(DEMO.email);
  await page.getByLabel('Mot de passe').fill('mauvais');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toContainText('Email ou mot de passe incorrect');
  await expect(page.getByRole('heading', { name: 'Mes broutards' })).toHaveCount(0);
});

test('champs vides : message d’aide', async ({ page }) => {
  await page.goto(ROUTES.connexion);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toContainText('Merci de renseigner votre email et votre mot de passe.');
});

test('création de compte : arrive sur une liste vide', async ({ page }, testInfo) => {
  await page.goto(ROUTES.connexion);
  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();
  await page.getByLabel("Nom de l'exploitation (facultatif)").fill('GAEC E2E');
  await page.getByLabel('Adresse email').fill(`e2e-${randomUUID().slice(0, 8)}@exemple.fr`);
  await page.getByLabel('Mot de passe').fill('motdepasse');
  if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'écran de création de compte');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toBeVisible();
  await expect(page.getByText('GAEC E2E')).toBeVisible();
  await expect(page.getByText("Vous n'avez aucun broutard en cours.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'En cours (0)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sortis (0)' })).toBeVisible();
});

test('la session survit au rechargement, la déconnexion la ferme', async ({ page }) => {
  await seConnecter(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toBeVisible();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('gmq_token'))).toBeNull();
  await page.goto(ROUTES.appli);
  await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toHaveCount(0);
});

test('un jeton invalide en mémoire renvoie vers la connexion', async ({ page }) => {
  await page.goto(ROUTES.connexion);
  await page.evaluate(() => localStorage.setItem('gmq_token', 'jeton-invalide'));
  await page.goto(ROUTES.appli);
  await expect(page.getByLabel('Adresse email')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toHaveCount(0);
});
