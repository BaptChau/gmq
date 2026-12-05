// Démarre le backend comme une boîte noire, par ses seuls scripts npm :
//   npm run build --if-present
//   DB_PATH=… JWT_SECRET=… npm run seed
//   DB_PATH=… JWT_SECRET=… PORT=… npm start
// puis attend /health. Aucun module du backend n'est importé : la même suite
// teste le backend JavaScript comme le backend TypeScript.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RACINE, run, installerDependances, trouverPort, attendreUrl } from './process.mjs';

export const JWT_SECRET_TEST = 'secret-des-tests-gmq';

/**
 * @param {object} [options]
 * @param {string} [options.dir] dossier du backend (défaut : $BACKEND_DIR ou ../backend)
 * @param {number} [options.portDebut] premier port essayé (3201 par défaut)
 * @param {boolean} [options.construire] lancer « npm run build --if-present » (défaut : oui)
 * Environnement fourni au backend (surchargeable par `env`) :
 *   VALIDATION_INSCRIPTIONS=false (suites historiques ; les suites back-office passent true),
 *   MAIL_OUTBOX_DIR et LOGS_DB_PATH dans un dossier temporaire propre à l'instance.
 * @returns {Promise<{ url: string, port: number, dbPath: string, outbox: string, logsDbPath: string,
 *   dossier: string, env: object, logs: () => string, stop: () => Promise<void> }>}
 */
export async function demarrerBackend({ dir, portDebut = 3201, construire = true, env: envSup = {} } = {}) {
  const dossier = resolve(dir || process.env.BACKEND_DIR || join(RACINE, 'backend'));
  await installerDependances(dossier);
  if (construire) await run('npm', ['run', 'build', '--if-present'], { cwd: dossier });

  const tmp = mkdtempSync(join(tmpdir(), 'gmq-tests-'));
  const dbPath = join(tmp, 'gmq.db');
  const outbox = join(tmp, 'outbox');
  mkdirSync(outbox);
  const logsDbPath = join(tmp, 'logs.db');
  const env = {
    DB_PATH: dbPath,
    JWT_SECRET: JWT_SECRET_TEST,
    NODE_ENV: 'test',
    VALIDATION_INSCRIPTIONS: 'false',
    MAIL_OUTBOX_DIR: outbox,
    LOGS_DB_PATH: logsDbPath,
    APP_URL: 'http://gmq.test',
    TZ: 'UTC', // « aujourd'hui » identique pour les tests et le serveur
    ...envSup,
  };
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

  return { url, port, dbPath, outbox, logsDbPath, dossier, env, logs: () => logs, stop: arreter };
}

/**
 * Crée un admin du back-office par la commande prévue (« npm run admin -- <identifiant> [nom] »,
 * ou « node dist/admin-cli.js » à défaut) et renvoie le code d'activation affiché.
 * @param {{ dossier: string, env: object }} backend
 */
export async function creerAdmin(backend, identifiant, nom = 'Admin de test') {
  const cli = join(backend.dossier, 'dist', 'admin-cli.js');
  const sortie = existsSync(cli)
    ? await run('node', [cli, identifiant, nom], { cwd: backend.dossier, env: backend.env })
    : await run('npm', ['run', '--silent', 'admin', '--', identifiant, nom], { cwd: backend.dossier, env: backend.env });
  const m = sortie.match(/^Code d'activation : ([A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4})\s*$/m);
  if (!m) throw new Error(`Pas de ligne « Code d'activation : XXXX-XXXX-XXXX-XXXX » dans la sortie :\n${sortie}`);
  return m[1];
}
