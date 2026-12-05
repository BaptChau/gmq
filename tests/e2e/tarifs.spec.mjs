// Page publique /tarifs (branche feature/page-tarifs) : coquille pré-rendue, données lues sur
// GET /api/public/tarifs après l'hydratation. États gratuit / programme / actif réglés par l'API admin
// sur l'instance back-office (réglages globaux : remis à « gratuit » après chaque test).
import { seConnecter, estTelephone, verifierPasDeDebordement } from './fixtures.mjs';
import { test, expect, adminParApi, exploitantValide, aujourdhui } from './backoffice-outils.mjs';

const MSG_NON_PUBLIES = "Les tarifs ne sont pas encore publiés : l'application est gratuite pour le moment.";
const ESSAI = 45;
const dansNJours = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
// Date d'activation future qui ne tombe pas un 1er du mois (« 1er » ou « 1 » selon le format)
const DATE_PROGRAMME = new Date(Date.now() + 20 * 86_400_000).getUTCDate() === 1 ? dansNJours(21) : dansNJours(20);

const FAQ_ACTIVATION = "J'utilise déjà l'application gratuitement. Qu'est-ce qui change ?";
const FAQ_FIN_ESSAI = "Que se passe-t-il à la fin de l'essai ?";

/** « 25 décembre 2026 » (« 1er » le premier du mois) pour une date AAAA-MM-JJ. */
function dateFr(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  const mois = d.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' });
  const jour = d.getUTCDate() === 1 ? '1er' : String(d.getUTCDate());
  return `${jour} ${mois} ${d.getUTCFullYear()}`;
}
const question = (page, q) => page.locator('summary').filter({ hasText: q });

let admin;
let libelles; // { gratuit, standard, pro } lus sur l'API admin

/**
 * Formules de test : gratuit limité à 3 broutards, standard 99 € HT/an sans limite (conseillée),
 * pro sans prix et limité à 40 broutards. `proPropose` : pro proposée ou non.
 */
async function reglerFormules({ proPropose = true } = {}) {
  const { formules } = (await admin.get('/api/admin/abonnements/formules')).body;
  const valeurs = {
    gratuit: { prix_annuel_centimes: 0, limite: 3, proposee: true },
    standard: { prix_annuel_centimes: 9900, limite: null, proposee: true },
    pro: { prix_annuel_centimes: null, limite: 40, proposee: proPropose },
  };
  const r = await admin.put('/api/admin/abonnements/formules', { formules: formules.map((f) => ({ ...f, ...valeurs[f.code] })) });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  libelles = Object.fromEntries(formules.map((f) => [f.code, f.libelle]));
}

async function reglerEtat(etat) {
  if (etat === 'gratuit') {
    expect((await admin.delete('/api/admin/abonnements/reglages')).status).toBeLessThan(300);
    return;
  }
  const date_activation = etat === 'programme' ? DATE_PROGRAMME : aujourdhui();
  const r = await admin.put('/api/admin/abonnements/reglages', {
    date_activation, essai_jours: ESSAI, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: false,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect((await admin.get('/api/admin/abonnements/reglages')).body.etat).toBe(etat);
}

/** Ouvre /tarifs en relevant les erreurs JS et les avertissements d'hydratation ; attend la réponse de l'API. */
async function ouvrirTarifs(page) {
  const problemes = [];
  page.on('pageerror', (e) => problemes.push(`pageerror : ${e.message}`));
  page.on('console', (m) => {
    if (/hydrat/i.test(m.text())) problemes.push(`console.${m.type()} : ${m.text()}`);
  });
  const reponse = page.waitForResponse((r) => r.url().includes('/api/public/tarifs'));
  await page.goto('/tarifs');
  expect((await reponse).status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  return problemes;
}

/** Carte d'une formule : le plus grand élément qui contient son titre et aucun autre titre de formule. */
function carte(page, code) {
  let loc = page.locator('main *').filter({ has: page.getByRole('heading', { name: libelles[code], exact: true }) });
  for (const autre of Object.keys(libelles).filter((c) => c !== code))
    loc = loc.filter({ hasNot: page.getByRole('heading', { name: libelles[autre], exact: true }) });
  return loc.first();
}

const lienEntete = (page) => page.locator('header a[href="/tarifs"]');
const lienPied = (page) => page.locator('footer a[href="/conditions-de-vente"]');
const robotsNoindex = (page) => page.locator('meta[name="robots"][content*="noindex"]');

test.describe('@nouvelle-structure page tarifs', () => {
  test.beforeAll(async () => {
    admin = await adminParApi();
    await reglerFormules();
  });
  test.afterEach(async () => {
    await reglerFormules();
    await reglerEtat('gratuit');
  });

  test('/tarifs est servie pré-rendue (coquille HTML avec <h1> et titre)', async ({ request }) => {
    const r = await request.get('/tarifs');
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toContain('text/html');
    const html = await r.text();
    expect(html).toMatch(/<h1[^>]*>\s*Tarifs\s*<\/h1>/i);
    expect(html).toContain('Chargement des tarifs…');
    // Rien qui dépende de l'API dans le HTML pré-rendu (prix, message gratuit, lien d'en-tête)
    expect(html).not.toContain('/ an HT');
    expect(html).not.toContain('Gratuit pour le moment.');
    expect(html).not.toMatch(/<header[\s\S]*href="\/tarifs"[\s\S]*<\/header>/);
    expect(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim()).toBeTruthy();
  });

  test('état gratuit : message « pas encore publiés », noindex, ni lien Tarifs ni Conditions de vente', async ({ page }, testInfo) => {
    await reglerEtat('gratuit');
    const problemes = await ouvrirTarifs(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Gratuit pour le moment.' })).toBeVisible();
    await expect(page.getByText(MSG_NON_PUBLIES)).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: 'Créer un compte', exact: true })).toHaveAttribute('href', '/inscription');
    await expect(page.locator('main').getByRole('link', { name: 'Comment ça marche', exact: true })).toHaveAttribute('href', '/fonctionnement');
    await expect(robotsNoindex(page)).toHaveCount(1);
    for (const code of ['gratuit', 'standard', 'pro'])
      await expect(page.getByRole('heading', { name: libelles[code], exact: true }), code).toHaveCount(0);
    await expect(lienEntete(page)).toHaveCount(0);
    await expect(lienPied(page)).toHaveCount(0);
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'tarifs non publiés');
    expect(problemes, 'erreurs JS ou d’hydratation').toEqual([]);
  });

  test('état programme : cartes, prix, limites, essai et date d’activation (FAQ), liens présents', async ({ page }, testInfo) => {
    await reglerEtat('programme');
    const problemes = await ouvrirTarifs(page);
    await expect(page.getByText(MSG_NON_PUBLIES)).toHaveCount(0);
    for (const code of ['gratuit', 'standard', 'pro']) await expect(carte(page, code), code).toBeVisible();

    const standard = carte(page, 'standard');
    await expect(standard).toContainText('Conseillé');
    await expect(standard).toContainText(/99\s?€\s*\/\s*an HT/);
    await expect(standard).toContainText(/soit 8,25\s?€ par mois/);
    await expect(standard.getByRole('link', { name: /Commencer l'essai gratuit/ })).toBeVisible();
    await expect(standard).toContainText('Broutards et pesées sans limite');
    await expect(page.getByText('Conseillé', { exact: true })).toHaveCount(1);

    const pro = carte(page, 'pro');
    await expect(pro).toContainText('Prix bientôt disponible');
    await expect(pro).toContainText(/Jusqu['’]à 40 broutards en cours/);
    await expect(pro).not.toContainText('Conseillé');
    await expect(carte(page, 'gratuit')).toContainText(/Jusqu['’]à 3 broutards en cours/);

    // Durée d'essai et date d'activation lues sur l'API ; la question sur l'activation n'existe qu'en « programme »
    await expect(page.getByText(new RegExp(`${ESSAI} jours`)).first()).toBeVisible();
    await expect(question(page, FAQ_FIN_ESSAI)).toHaveCount(1);
    await question(page, FAQ_ACTIVATION).click();
    const reponse = page.locator('details').filter({ has: question(page, FAQ_ACTIVATION) });
    await expect(reponse).toContainText(`Rien avant le ${dateFr(DATE_PROGRAMME)}.`);
    await expect(reponse).toContainText(`${ESSAI} jours d'essai offerts`);

    await expect(robotsNoindex(page)).toHaveCount(0);
    await expect(lienEntete(page)).not.toHaveCount(0);
    await expect(lienPied(page)).not.toHaveCount(0);
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'tarifs programmés');
    expect(problemes, 'erreurs JS ou d’hydratation').toEqual([]);
  });

  test('état actif : cartes affichées, pas de FAQ de date d’activation ; formule non proposée absente', async ({ page }, testInfo) => {
    await reglerFormules({ proPropose: false });
    await reglerEtat('actif');
    const problemes = await ouvrirTarifs(page);
    await expect(carte(page, 'standard')).toBeVisible();
    await expect(carte(page, 'standard')).toContainText('Conseillé');
    await expect(carte(page, 'gratuit')).toBeVisible();
    await expect(page.getByRole('heading', { name: libelles.pro, exact: true })).toHaveCount(0);
    await expect(page.getByText(new RegExp(`${ESSAI} jours`)).first()).toBeVisible();
    await expect(question(page, FAQ_ACTIVATION)).toHaveCount(0);
    await expect(question(page, FAQ_FIN_ESSAI)).toHaveCount(1);
    await expect(robotsNoindex(page)).toHaveCount(0);
    await expect(lienEntete(page)).not.toHaveCount(0);
    await expect(lienPied(page)).not.toHaveCount(0);
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'tarifs actifs');
    expect(problemes, 'erreurs JS ou d’hydratation').toEqual([]);
  });

  test('le lien « Tarifs » de l’en-tête apparaît sur l’accueil quand les tarifs sont publiés', async ({ page }) => {
    await reglerEtat('programme');
    const reponse = page.waitForResponse((r) => r.url().includes('/api/public/tarifs'));
    await page.goto('/');
    await reponse;
    await expect(lienEntete(page)).not.toHaveCount(0);
    await expect(lienPied(page)).not.toHaveCount(0);
    await lienPied(page).first().click();
    await expect(page).toHaveURL(/\/conditions-de-vente$/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  });

  test('/conditions-de-vente : noindex', async ({ page, request }) => {
    expect((await request.get('/conditions-de-vente')).status()).toBe(200);
    await page.goto('/conditions-de-vente');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(robotsNoindex(page)).toHaveCount(1);
  });

  test('bandeau lecture seule de l’application : lien « Voir les formules » vers /tarifs', async ({ page }, testInfo) => {
    const e = await exploitantValide(admin);
    const r = await admin.put('/api/admin/abonnements/reglages', {
      date_activation: aujourdhui(), essai_jours: 0, nouveaux: 'essai', sans_abonnement: 'lecture_seule', prevenir_email: false,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await seConnecter(page, e);
    const bandeau = page.getByRole('status').filter({ hasText: 'Lecture seule' });
    await expect(bandeau).toBeVisible();
    const lien = bandeau.getByRole('link', { name: 'Voir les formules' });
    await expect(lien).toHaveAttribute('href', '/tarifs');
    if (estTelephone(testInfo)) await verifierPasDeDebordement(page, 'bandeau lecture seule');
    await lien.click();
    await expect(page).toHaveURL(/\/tarifs$/);
    await expect(carte(page, 'standard')).toBeVisible();
    // Sans essai (0 jour) : boutons « Créer un compte », pas de question sur la fin de l'essai
    await expect(carte(page, 'standard').getByRole('link', { name: /^Créer un compte/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Commencer l'essai gratuit/ })).toHaveCount(0);
    await expect(question(page, FAQ_FIN_ESSAI)).toHaveCount(0);
  });

  test('erreur de chargement : message et bouton « Réessayer » qui recharge les tarifs', async ({ page }) => {
    await reglerEtat('programme');
    let coupe = true;
    await page.route('**/api/public/tarifs', (route) => (coupe ? route.abort('failed') : route.continue()));
    await page.goto('/tarifs');
    await expect(page.getByRole('alert').filter({ hasText: "Les tarifs n'ont pas pu être chargés" })).toBeVisible();
    coupe = false;
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await expect(carte(page, 'standard')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Réessayer' })).toHaveCount(0);
  });
});
