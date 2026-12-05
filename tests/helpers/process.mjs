// Outils communs : lancer une commande, installer les dépendances d'un paquet,
// trouver un port libre.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Lance une commande et attend sa fin. Rejette avec la sortie complète si le code est non nul.
 * @returns {Promise<string>} sortie standard + erreur
 */
export function run(cmd, args, { cwd, env = {}, timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((ok, ko) => {
    const enfant = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let sortie = '';
    enfant.stdout.on('data', (d) => (sortie += d));
    enfant.stderr.on('data', (d) => (sortie += d));
    const minuteur = setTimeout(() => enfant.kill('SIGKILL'), timeoutMs);
    enfant.on('error', (e) => {
      clearTimeout(minuteur);
      ko(e);
    });
    enfant.on('close', (code) => {
      clearTimeout(minuteur);
      if (code === 0) ok(sortie);
      else ko(new Error(`« ${cmd} ${args.join(' ')} » (dans ${cwd}) a échoué (code ${code}) :\n${sortie}`));
    });
  });
}

/**
 * Installe les dépendances d'un paquet (npm ci) si node_modules manque ou ne correspond
 * plus au package-lock.json (utile quand on passe d'une branche à l'autre).
 */
export async function installerDependances(dir) {
  const lock = join(dir, 'package-lock.json');
  const marque = join(dir, 'node_modules', '.gmq-tests-lock');
  const empreinte = existsSync(lock) ? createHash('sha256').update(readFileSync(lock)).digest('hex') : 'sans-lock';
  if (existsSync(marque) && readFileSync(marque, 'utf-8') === empreinte) return;
  await run('npm', [existsSync(lock) ? 'ci' : 'install', '--no-audit', '--no-fund'], { cwd: dir });
  writeFileSync(marque, empreinte);
}

function portLibre(port) {
  return new Promise((ok) => {
    const serveur = createServer();
    serveur.once('error', () => ok(false));
    serveur.listen({ port, host: '127.0.0.1', exclusive: true }, () => serveur.close(() => ok(true)));
  });
}

/** Premier port libre à partir de `debut` (on teste aussi :: pour éviter un port pris en IPv6). */
export async function trouverPort(debut, fin = debut + 99) {
  for (let p = debut; p <= fin; p++) {
    if (!(await portLibre(p))) continue;
    const v6 = await new Promise((ok) => {
      const s = createServer();
      s.once('error', (e) => ok(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL'));
      s.listen({ port: p, host: '::', exclusive: true }, () => s.close(() => ok(true)));
    });
    if (v6) return p;
  }
  throw new Error(`Aucun port libre entre ${debut} et ${fin}`);
}

/** Attend qu'une URL réponde 200 (ou que `abandon()` renvoie une erreur). */
export async function attendreUrl(url, { timeoutMs = 60_000, abandon = () => null } = {}) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const raison = abandon();
    if (raison) throw raison;
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} ne répond pas après ${timeoutMs} ms`);
}
