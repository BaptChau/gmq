// Construit le frontend (npm run build) et sert dist/ comme le ferait nginx :
// fichier exact, puis <chemin>.html, puis <chemin>/index.html ; sinon dist/404.html
// avec le code 404 s'il existe (site pré-rendu), à défaut index.html (SPA de master).
// Les appels /api sont relayés vers le backend de test. Ainsi le proxy de Vite
// (codé en dur sur localhost:3000 sur master, variable d'environnement ailleurs)
// n'intervient pas, et les pages pré-rendues sont servies telles quelles.
import { createServer, request as requeteHttp } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { RACINE, run, installerDependances, trouverPort } from './process.mjs';

export const DOSSIER_FRONT = resolve(process.env.FRONTEND_DIR || join(RACINE, 'frontend'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** Le frontend a-t-il la nouvelle structure (routeur, landing en composants Vue) ? */
export function aNouvelleStructure(dir = DOSSIER_FRONT) {
  const src = join(dir, 'src');
  if (['router', 'router.js', 'router.ts', 'routes.js', 'routes.ts'].some((f) => existsSync(join(src, f))))
    return true;
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
    return Boolean({ ...pkg.dependencies, ...pkg.devDependencies }['vue-router']);
  } catch {
    return false;
  }
}

export async function construireFrontend(dir = DOSSIER_FRONT) {
  await installerDependances(dir);
  await run('npm', ['run', 'build'], { cwd: dir });
  const dist = join(dir, 'dist');
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`Pas de ${dist}/index.html après « npm run build »`);
  return dist;
}

function fichier(dist, chemin) {
  const p = normalize(join(dist, chemin));
  if (p !== dist && !p.startsWith(dist + sep)) return null; // pas de sortie du dossier
  try {
    return statSync(p).isFile() ? p : null;
  } catch {
    return null;
  }
}

/**
 * @returns {Promise<{ url: string, port: number, stop: () => Promise<void> }>}
 */
export async function servirFrontend({ dist, apiUrl, portDebut = 5201 }) {
  const cible = new URL(apiUrl);
  const serveur = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const proxy = requeteHttp(
        { hostname: cible.hostname, port: cible.port, path: req.url, method: req.method, headers: { ...req.headers, host: cible.host } },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        }
      );
      proxy.on('error', (e) => {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`Proxy /api : ${e.message}`);
      });
      req.pipe(proxy);
      return;
    }
    let chemin;
    try {
      chemin = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const sansSlash = chemin.replace(/\/+$/, '');
    const trouve =
      fichier(dist, chemin) ||
      (sansSlash && fichier(dist, `${sansSlash}.html`)) ||
      fichier(dist, join(chemin, 'index.html'));
    const page404 = fichier(dist, '404.html');
    const repli = extname(chemin) && extname(chemin) !== '.html' ? null : page404 || fichier(dist, 'index.html');
    const servi = trouve || repli;
    if (!servi) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404');
      return;
    }
    res.writeHead(trouve || !page404 ? 200 : 404, { 'Content-Type': TYPES[extname(servi)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : readFileSync(servi));
  });
  const port = await trouverPort(portDebut);
  await new Promise((ok, ko) => serveur.once('error', ko).listen(port, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    stop: () => new Promise((ok) => { serveur.closeAllConnections?.(); serveur.close(() => ok()); }),
  };
}
