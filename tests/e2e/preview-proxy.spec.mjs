// `npm run preview` du frontend avec API_PROXY_TARGET pointé sur le backend de test :
// vérifie la variable d'environnement du proxy /api et le comportement 404 de la prévisualisation.
// Le build (dist/) a déjà été fait par le globalSetup.
import { spawn } from 'node:child_process';
import { test, expect, nouvelleStructure } from './fixtures.mjs';
import { DOSSIER_FRONT } from '../helpers/frontend.mjs';
import { trouverPort, attendreUrl } from '../helpers/process.mjs';

test.describe('@nouvelle-structure vite preview + API_PROXY_TARGET', () => {
  test.skip(!nouvelleStructure, 'frontend sans routeur (structure de master)');
  test.skip(!process.env.E2E_API_URL, 'backend de test non démarré par la suite');

  let preview;
  let url;
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'ordinateur', 'une seule fois suffit (projet ordinateur)');
    const port = await trouverPort(5221);
    preview = spawn('npm', ['run', 'preview', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
      cwd: DOSSIER_FRONT,
      env: { ...process.env, API_PROXY_TARGET: process.env.E2E_API_URL },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let logs = '';
    preview.stdout.on('data', (d) => (logs += d));
    preview.stderr.on('data', (d) => (logs += d));
    url = `http://127.0.0.1:${port}`;
    await attendreUrl(`${url}/`, { timeoutMs: 30_000, abandon: () => (preview.exitCode != null ? new Error(logs) : null) });
  });
  test.afterAll(async () => {
    if (!preview) return;
    try {
      process.kill(-preview.pid, 'SIGTERM');
    } catch {
      /* déjà arrêté */
    }
  });

  test('le proxy /api suit API_PROXY_TARGET', async ({ request }) => {
    const r = await request.get(`${url}/api/config`);
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual({ rendement_defaut: 58, rendements: [55, 58, 60] });
    const login = await request.post(`${url}/api/auth/login`, { data: { email: 'demo@gmq.fr', mot_de_passe: 'demo123' } });
    expect(login.status()).toBe(200);
  });

  test('pages pré-rendues en 200, adresse inconnue en 404', async ({ request }) => {
    for (const chemin of ['/', '/gmq', '/fonctionnement', '/connexion', '/mes-broutards'])
      expect((await request.get(`${url}${chemin}`)).status(), chemin).toBe(200);
    expect((await request.get(`${url}/nexiste-pas`)).status()).toBe(404);
  });
});
