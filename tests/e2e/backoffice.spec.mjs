// Back-office et nouveautés de l'app (contrat back-office) : connexion admin avec TOTP,
// validation d'un compte, recherche d'un log par code d'incident, mot de passe oublié,
// mode lecture seule. Joué sur ordinateur et téléphone, sur l'instance VALIDATION_INSCRIPTIONS=true.
import { seConnecter, estTelephone, verifierPasDeDebordement, ligneBroutard } from './fixtures.mjs';
import {
  test, expect, ADMIN_PAGE, CODE_INCIDENT, action, adminParApi, inscrireExploitant, exploitantValide,
  connexionApi, attendreEmail, backendBO, aujourdhui,
} from './backoffice-outils.mjs';
import { creerAdmin } from '../helpers/backend.mjs';
import { codePourPas, pasCourant, attendreDebutDePas } from '../helpers/totp.mjs';

/** Première connexion par l'interface : code d'activation, enrôlement, puis tableau de bord. */
async function premiereConnexion(page, identifiant) {
  const activation = await creerAdmin(backendBO(), identifiant, 'Admin E2E');
  await page.goto(ADMIN_PAGE);
  await action(page, 'Première connexion ?').click();
  await page.getByLabel('Identifiant').fill(identifiant);
  await page.getByLabel("Code d'activation").fill(activation);
  const reponse = page.waitForResponse((r) => r.url().endsWith('/api/admin/login') && r.request().method() === 'POST');
  await action(page, 'Continuer').click();
  const { enrolement } = await (await reponse).json();
  await expect(page.getByRole('heading', { name: 'Protégez votre compte' })).toBeVisible();
  // La clé affichée (groupée par 4) est bien le secret
  await expect(page.getByText(enrolement.secret.slice(0, 4), { exact: false }).first()).toBeVisible();
  await attendreDebutDePas();
  const pas = pasCourant();
  await page.getByLabel("Saisissez le code affiché par l'application").fill(codePourPas(enrolement.secret, pas));
  await action(page, 'Activer et se connecter').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  return { secret: enrolement.secret, pas };
}

async function connexionAdminUI(page, testInfo) {
  return premiereConnexion(page, `ui-${testInfo.project.name.slice(0, 3)}-${Date.now().toString(36).slice(-5)}`);
}

test.describe('back-office', () => {
  test('écran de connexion : noindex, bascule « Première connexion ? », sans débordement', async ({ page, request }, testInfo) => {
    const html = await (await request.get(ADMIN_PAGE)).text();
    expect(html).toMatch(/<meta[^>]+name="robots"[^>]+noindex/i);
    await page.goto(ADMIN_PAGE);
    await expect(page.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
    await expect(page.getByLabel('Identifiant')).toBeVisible();
    await expect(page.getByLabel("Code de l'application d'authentification")).toBeVisible();
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'connexion back-office');
    await action(page, 'Première connexion ?').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Première connexion' })).toBeVisible();
    await expect(page.getByLabel("Code d'activation")).toBeVisible();
    await expect(page.getByLabel("Code de l'application d'authentification")).toHaveCount(0);
    // Sans session, les pages internes renvoient vers la connexion
    await page.goto(`${ADMIN_PAGE}#/logs`);
    await expect(page.getByLabel('Identifiant')).toBeVisible();
  });

  test('connexion avec TOTP : première connexion, déconnexion, reconnexion avec un nouveau code', async ({ page }, testInfo) => {
    const identifiant = `ui-${testInfo.project.name.slice(0, 3)}-${Date.now().toString(36).slice(-5)}`;
    const { secret, pas } = await premiereConnexion(page, identifiant);
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'tableau de bord du back-office');

    await action(page, 'Se déconnecter').click();
    await expect(page.getByLabel("Code de l'application d'authentification")).toBeVisible();

    // Mauvais code : message d'erreur, pas de connexion
    await page.getByLabel('Identifiant').fill(identifiant);
    await page.getByLabel("Code de l'application d'authentification").fill(codePourPas(secret, pas + 9));
    await action(page, 'Se connecter').click();
    await expect(page.getByText(/Identifiant ou code incorrect/)).toBeVisible();

    await page.getByLabel("Code de l'application d'authentification").fill(codePourPas(secret, pas + 1));
    await action(page, 'Se connecter').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  });

  test('valider un compte en attente', async ({ page }, testInfo) => {
    const api = await adminParApi();
    const e = await inscrireExploitant(api, { nom: `Ferme Morel ${testInfo.project.name}` });
    expect((await connexionApi(e.email, e.mot_de_passe)).status).toBe(403);

    await connexionAdminUI(page, testInfo);
    await action(page, /^Exploitants/).click();
    await action(page, /^À valider/).click();
    await action(page, new RegExp(e.nom)).click();
    await expect(page.getByRole('heading', { level: 1, name: e.nom })).toBeVisible();
    await expect(page.getByText(e.email).first()).toBeVisible();
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'fiche du compte à valider');
    await action(page, 'Valider le compte').click();
    // Confirmation dans une fenêtre
    await page.getByRole('dialog').getByRole('button', { name: 'Valider le compte' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await expect.poll(async () => (await connexionApi(e.email, e.mot_de_passe)).status).toBe(200);
    const mail = await attendreEmail(e.email, (m) => m.subject === 'Votre compte GMQ est prêt');
    expect(mail.subject).toBe('Votre compte GMQ est prêt');
  });

  test('erreur dans l’app : code d’incident affiché, retrouvé dans les logs du back-office', async ({ page, context }, testInfo) => {
    const api = await adminParApi();
    const e = await exploitantValide(api, { nom: `Ferme Incident ${testInfo.project.name}` });
    await seConnecter(page, e);
    const numero = `INC-${Date.now().toString(36).slice(-5)}`;
    for (let i = 0; i < 2; i++) {
      await page.getByLabel('Numéro de boucle').fill(numero);
      await page.getByRole('button', { name: 'Ajouter ce broutard' }).click();
      if (i === 0) await expect(ligneBroutard(page, numero)).toBeVisible();
    }
    // Le doublon est refusé (409) : bandeau d'erreur avec le code et un bouton Copier
    const bandeau = page.getByRole('alert').filter({ hasText: CODE_INCIDENT }).first();
    await expect(bandeau).toBeVisible();
    const code = (await bandeau.textContent()).match(CODE_INCIDENT)[0];
    await expect(bandeau.getByRole('button', { name: 'Copier' })).toBeVisible();
    // La saisie est conservée
    await expect(page.getByLabel('Numéro de boucle')).toHaveValue(numero);
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'bandeau d’incident');

    const pageAdmin = await context.newPage();
    await connexionAdminUI(pageAdmin, testInfo);
    await action(pageAdmin, /^Logs/).click();
    await expect(pageAdmin.getByRole('heading', { level: 1, name: 'Logs' })).toBeVisible();
    await expect
      .poll(async () => {
        await pageAdmin.getByLabel("Code d'incident").fill(code);
        await pageAdmin.getByLabel("Code d'incident").press('Enter');
        return pageAdmin.getByRole('button', { name: new RegExp(code) }).count();
      }, { timeout: 15_000 })
      .toBeGreaterThan(0);
    await pageAdmin.getByRole('button', { name: new RegExp(code) }).first().click();
    await expect(pageAdmin.getByText(code).first()).toBeVisible();
    await expect(pageAdmin.getByText('/api/broutards').first()).toBeVisible();
    if (estTelephone(testInfo)) await verifierPasDeDebordement(pageAdmin, 'détail d’un log');
  });
});

test.describe('app : mot de passe oublié', () => {
  test('de la page de connexion jusqu’à la reconnexion, par l’email reçu', async ({ page }, testInfo) => {
    const api = await adminParApi();
    const e = await exploitantValide(api);
    const nouveau = 'Nouveau-Mot-De-Passe-2026';

    await page.goto('/connexion');
    await action(page, 'Mot de passe oublié ?').click();
    await expect(page).toHaveURL(/\/mot-de-passe-oublie/);
    await page.getByLabel(/email/i).fill(e.email);
    await page.getByRole('button', { name: 'Recevoir le lien' }).click();
    await expect(page.getByRole('heading', { name: 'Vérifiez vos emails' })).toBeVisible();
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'mot de passe oublié');

    const mail = await attendreEmail(e.email, (m) => /jeton=/.test(`${m.text} ${m.html}`));
    const lien = `${mail.text} ${mail.html}`.match(/\/nouveau-mot-de-passe\?jeton=[^\s"'<>]+/)[0];
    await page.goto(lien);
    const champs = page.locator('input[type="password"]');
    await expect(champs.first()).toBeVisible();
    for (let i = 0; i < (await champs.count()); i++) await champs.nth(i).fill(nouveau);
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
    await expect(page.getByRole('heading', { name: 'Mot de passe modifié' })).toBeVisible();
    await expect.poll(async () => (await connexionApi(e.email, nouveau)).status).toBe(200);

    await seConnecter(page, { email: e.email, mot_de_passe: nouveau });
    expect((await connexionApi(e.email, e.mot_de_passe)).status).toBe(401);
  });

  test('pages /mot-de-passe-oublie et /nouveau-mot-de-passe non indexées', async ({ request }) => {
    for (const chemin of ['/mot-de-passe-oublie', '/nouveau-mot-de-passe']) {
      const r = await request.get(chemin);
      expect(r.status(), chemin).toBe(200);
      const html = await r.text();
      expect(/<meta[^>]+name="robots"[^>]+noindex/i.test(html) || /noindex/i.test(r.headers()['x-robots-tag'] || ''), `${chemin} : noindex`).toBe(true);
    }
  });
});

test.describe('app : inscription en attente et lecture seule', () => {
  test('après inscription, message « compte en cours de validation »', async ({ page }) => {
    await page.goto('/inscription');
    await page.getByLabel('Adresse email').fill(`e2e-attente-${Date.now()}@exemple.fr`);
    await page.getByLabel('Mot de passe').fill('motdepasse-e2e');
    await page.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(page.getByRole('heading', { name: 'Compte en cours de validation' })).toBeVisible();
    await expect(page.getByText("Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt.")).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toHaveCount(0);
  });

  test('abonnements actifs sans essai : bandeau lecture seule et saisies désactivées', async ({ page }, testInfo) => {
    const api = await adminParApi();
    const e = await exploitantValide(api);
    const r = await api.put('/api/admin/abonnements/reglages', {
      date_activation: aujourdhui(), essai_jours: 0, nouveaux: 'gratuit', sans_abonnement: 'lecture_seule', prevenir_email: false,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    try {
      await seConnecter(page, e);
      await expect(page.getByRole('status').filter({ hasText: 'Lecture seule' })).toBeVisible();
      await expect(page.getByText(/vos données restent consultables/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ajouter ce broutard' })).toBeDisabled();
      if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'mode lecture seule');
    } finally {
      expect((await api.delete('/api/admin/abonnements/reglages')).status).toBeLessThan(300);
    }
  });
});
