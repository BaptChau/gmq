// Nouvelle structure (branche feature/front-vue-landings) : landing en composants Vue
// pré-rendus (vite-ssg) servie à la racine, application sous /mes-broutards.
// Ignoré tant que frontend/src n'a pas de routeur (master) ; joué sur test/integration.
// Pour l'exclure explicitement : npx playwright test --grep-invert @nouvelle-structure
import { test, expect, nouvelleStructure, seConnecter, estTelephone, verifierPasDeDebordement } from './fixtures.mjs';

const PAGES_PUBLIQUES = ['/', '/fonctionnement', '/gmq', '/mentions-legales', '/confidentialite'];
const PAGES_COMPTE = ['/connexion', '/inscription'];

test.describe('@nouvelle-structure landing et routage', () => {
  test.skip(!nouvelleStructure, 'frontend sans routeur (structure de master)');

  test('les pages publiques sont servies pré-rendues (HTML complet, titre propre)', async ({ request }) => {
    const titres = {};
    for (const chemin of [...PAGES_PUBLIQUES, ...PAGES_COMPTE]) {
      const r = await request.get(chemin);
      expect(r.status(), chemin).toBe(200);
      expect(r.headers()['content-type'], chemin).toContain('text/html');
      const html = await r.text();
      const titre = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
      expect(titre, `${chemin} : <title>`).toBeTruthy();
      titres[chemin] = titre;
      // Contenu présent sans JavaScript : un <h1> dans le HTML livré
      expect(html, `${chemin} : pas de <h1> pré-rendu`).toMatch(/<h1[\s>]/i);
      expect(html, `${chemin} : <html lang="fr">`).toMatch(/<html[^>]*lang="fr"/i);
    }
    // Chaque page de contenu a son propre titre (référencement)
    const titresContenu = PAGES_PUBLIQUES.map((c) => titres[c]);
    expect(new Set(titresContenu).size, JSON.stringify(titres, null, 2)).toBe(titresContenu.length);
  });

  test('la landing est lisible sans JavaScript', async ({ browser, baseURL }) => {
    const contexte = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await contexte.newPage();
    for (const chemin of PAGES_PUBLIQUES) {
      await page.goto(chemin);
      await expect(page.getByRole('heading', { level: 1 }).first(), chemin).toBeVisible();
    }
    await contexte.close();
  });

  test('visiteur non connecté : « / » affiche la landing, sans erreur', async ({ page }, testInfo) => {
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.goto('/');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mes broutards' })).toHaveCount(0);
    await expect(page.locator('a[href="/inscription"]:visible').first()).toBeVisible();
    for (const chemin of PAGES_PUBLIQUES) {
      await page.goto(chemin);
      await expect(page.getByRole('heading', { level: 1 }).first(), chemin).toBeVisible();
      if (estTelephone(testInfo)) await verifierPasDeDebordement(page, `page ${chemin}`);
    }
    expect(erreurs, 'erreurs JavaScript').toEqual([]);
  });

  test('les liens de la landing mènent à l’inscription et à la connexion', async ({ page }) => {
    await page.goto('/');
    await page.locator('a[href="/inscription"]:visible').first().click();
    await expect(page).toHaveURL(/\/inscription$/);
    await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();
    await page.goto('/');
    const lienConnexion = page.locator('a[href="/connexion"]:visible').first();
    await expect(lienConnexion).toBeVisible();
    await lienConnexion.click();
    await expect(page).toHaveURL(/\/connexion$/);
    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  });

  test('garde : /mes-broutards sans jeton renvoie vers /connexion', async ({ page }) => {
    await page.goto('/mes-broutards');
    await expect(page).toHaveURL(/\/connexion(\?.*)?$/);
    await expect(page.getByLabel('Adresse email')).toBeVisible();
  });

  test('connexion depuis /connexion → /mes-broutards', async ({ page }) => {
    await seConnecter(page);
    await expect(page).toHaveURL(/\/mes-broutards$/);
  });

  test('visiteur connecté : « / » redirige vers /mes-broutards', async ({ page }) => {
    await seConnecter(page);
    await page.goto('/');
    await expect(page).toHaveURL(/\/mes-broutards$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toBeVisible();
  });

  test('visiteur connecté : /connexion et /inscription renvoient vers /mes-broutards', async ({ page }) => {
    await seConnecter(page);
    for (const chemin of ['/connexion', '/inscription']) {
      await page.goto(chemin);
      await expect(page, chemin).toHaveURL(/\/mes-broutards$/);
    }
  });

  test('ancien lien /?inscription → création de compte', async ({ page }) => {
    await page.goto('/?inscription');
    await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();
  });

  test('adresse inconnue : page 404 pré-rendue, avec le code 404', async ({ request, page }) => {
    const r = await request.get('/cette-page-nexiste-pas');
    expect(r.status()).toBe(404);
    expect(r.headers()['content-type']).toContain('text/html');
    expect(await r.text()).toMatch(/<h1[\s>]/i);
    await page.goto('/cette-page-nexiste-pas');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mes broutards' })).toHaveCount(0);
  });

  test('/inscription ouvre directement la création de compte', async ({ page }) => {
    await page.goto('/inscription');
    await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer mon compte' })).toBeVisible();
  });

  test('déconnexion : /mes-broutards redevient inaccessible', async ({ page }) => {
    await seConnecter(page);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await page.goto('/mes-broutards');
    await expect(page).toHaveURL(/\/connexion(\?.*)?$/);
  });

  test('plus de sous-domaine landing : les liens de l’appli restent sur le domaine', async ({ page, baseURL }) => {
    await page.goto('/connexion');
    const liens = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.href));
    const hote = new URL(baseURL).host;
    for (const href of liens) if (/^https?:/.test(href)) expect(new URL(href).host, href).not.toMatch(/^landing\./);
    expect(liens.some((h) => new URL(h).host === hote)).toBe(true);
  });
});
