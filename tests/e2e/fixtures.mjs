// Fixtures et aides communes aux tests E2E.
import { test as base, expect } from '@playwright/test';
import { aNouvelleStructure } from '../helpers/frontend.mjs';

export { expect };

export const DEMO = { email: 'demo@gmq.fr', mot_de_passe: 'demo123' };

/** Frontend avec routeur (landing en Vue, appli sous /mes-broutards) ? */
export const nouvelleStructure =
  process.env.E2E_NOUVELLE_STRUCTURE != null ? process.env.E2E_NOUVELLE_STRUCTURE === '1' : aNouvelleStructure();

/** Adresse de l'écran de connexion et de l'application selon la structure. */
export const ROUTES = nouvelleStructure
  ? { connexion: '/connexion', inscription: '/inscription', appli: '/mes-broutards' }
  : { connexion: '/', inscription: '/?inscription', appli: '/' };

export const test = base.extend({
  // L'adresse du frontend n'est connue qu'après le globalSetup : on la lit ici.
  baseURL: async ({}, use) => {
    await use(process.env.E2E_BASE_URL);
  },
  // Client de l'API (via le frontend, comme le navigateur) connecté au compte démo.
  apiDemo: async ({ request }, use) => {
    const r = await request.post('/api/auth/login', { data: DEMO });
    expect(r.status()).toBe(200);
    const { token } = await r.json();
    const headers = { Authorization: `Bearer ${token}` };
    await use({
      get: async (url) => (await request.get(url, { headers })).json(),
      post: async (url, data) => request.post(url, { headers, data }),
      delete: async (url) => request.delete(url, { headers }),
    });
  },
});

/** Numéro de boucle unique par projet et par tentative. */
export function numeroUnique(testInfo, prefixe = 'E2E') {
  const projet = testInfo.project.name === 'telephone' ? 'T' : 'O';
  return `${prefixe}${projet}${testInfo.retry}-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ligne d'un broutard dans la liste (bouton dont le nom commence par le numéro). */
export function ligneBroutard(page, numero) {
  return page.getByRole('button', { name: new RegExp(`^${echapper(numero)}(\\s|$)`) });
}

/** Ouvre l'écran de connexion et se connecte (compte démo par défaut). */
export async function seConnecter(page, compte = DEMO) {
  await page.goto(ROUTES.connexion);
  await page.getByLabel('Adresse email').fill(compte.email);
  await page.getByLabel('Mot de passe').fill(compte.mot_de_passe);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mes broutards' })).toBeVisible();
}

export const estTelephone = (testInfo) => testInfo.project.name === 'telephone';

/**
 * Vérifie l'absence de défilement horizontal (téléphone) et, sinon, liste les éléments
 * qui dépassent pour un message d'échec utile.
 */
export async function verifierPasDeDebordement(page, ecran) {
  const mesure = await page.evaluate(() => {
    const largeur = window.innerWidth;
    const depassent = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > largeur + 1) {
        const nom = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].join('.') : ''}`;
        depassent.push(`${nom} (droite ${Math.round(r.right)} px)`);
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: largeur, depassent: depassent.slice(0, 8) };
  });
  expect(
    mesure.scrollWidth,
    `Débordement horizontal sur « ${ecran} » : scrollWidth ${mesure.scrollWidth} > ${mesure.innerWidth}. Éléments : ${mesure.depassent.join(', ')}`
  ).toBeLessThanOrEqual(mesure.innerWidth);
}
