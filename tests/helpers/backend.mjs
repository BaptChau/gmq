// Démarre le backend comme une boîte noire, par ses seuls scripts npm :
//   npm run build --if-present
//   DB_PATH=… JWT_SECRET=… npm run seed
//   DB_PATH=… JWT_SECRET=… PORT=… npm start
// puis attend /health. Aucun module du backend n'est importé : la même suite
// teste le backend JavaScript comme le backend TypeScript.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RACINE, run, installerDependances, trouverPort, attendreUrl } from './process.mjs';

export const JWT_SECRET_TEST = 'secret-des-tests-gmq';

/**
 * @param {object} [options]
 * @param {string} [options.dir] dossier du backend (défaut : $BACKEND_DIR ou ../backend)
 * @param {number} [options.portDebut] premier port essayé (3201 par défaut)
 * @param {boolean} [options.construire] lancer « npm run build --if-present » (défaut : oui)
 * @returns {Promise<{ url: string, port: number, dbPath: string, logs: () => string, stop: () => Promise<void> }>}
 */
export async function demarrerBackend({ dir, portDebut = 3201, construire = true, env: envSup = {} } = {}) {
  const dossier = resolve(dir || process.env.BACKEND_DIR || join(RACINE, 'backend'));
  await installerDependances(dossier);
  if (construire) await run('npm', ['run', 'build', '--if-present'], { cwd: dossier });

  const tmp = mkdtempSync(join(tmpdir(), 'gmq-tests-'));
  const dbPath = join(tmp, 'gmq.db');
  const env = { DB_PATH: dbPath, JWT_SECRET: JWT_SECRET_TEST, NODE_ENV: 'test', ...envSup };
  await run('npm', ['run', 'seed'], { cwd: dossier, env });

  const port = await trouverPort(portDebut);
  const enfant = spawn('npm', ['start'], {
    cwd: dossier,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // groupe de processus : on arrête npm et node d'un coup
  });
  let logs = '';
  enfant.stdout.on('data', (d) => (logs += d));
  enfant.stderr.on('data', (d) => (logs += d));
  let fin = null;
  const termine = new Promise((ok) => enfant.on('exit', (code, signal) => ok((fin = { code, signal }))));

  const url = `http://127.0.0.1:${port}`;
  try {
    await attendreUrl(`${url}/health`, {
      abandon: () => (fin ? new Error(`Le backend s'est arrêté (${JSON.stringify(fin)}) :\n${logs}`) : null),
    });
  } catch (e) {
    await arreter();
    throw e;
  }

  async function arreter() {
    if (!fin) {
      try {
        process.kill(-enfant.pid, 'SIGTERM');
      } catch {
        /* déjà arrêté */
      }
      const delai = setTimeout(() => {
        try {
          process.kill(-enfant.pid, 'SIGKILL');
        } catch {
          /* déjà arrêté */
        }
      }, 5000);
      await termine;
      clearTimeout(delai);
    }
    rmSync(tmp, { recursive: true, force: true });
  }

  return { url, port, dbPath, logs: () => logs, stop: arreter };
}
