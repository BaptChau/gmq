import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = dirname(fileURLToPath(import.meta.url));

/**
 * `vite preview` comme nginx en production : une adresse sans page pré-rendue
 * reçoit dist/404.html avec le code 404 (et non index.html, qui est l'accueil).
 */
function page404Preview() {
  return {
    name: 'page-404-preview',
    configurePreviewServer(server) {
      const dist = resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, res, next) => {
        const chemin = decodeURIComponent((req.url || '/').split('?')[0]);
        if (req.method !== 'GET' || chemin === '/' || chemin.startsWith('/api/') || extname(chemin)) return next();
        const fichier = join(dist, chemin.replace(/\/$/, ''));
        if (existsSync(`${fichier}.html`) || existsSync(join(fichier, 'index.html'))) return next();
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(readFileSync(join(dist, '404.html')));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Adresse du backend Express pour le proxy /api (dev et `vite preview`).
  // Exemple : API_PROXY_TARGET=http://localhost:3102 npm run dev
  const env = loadEnv(mode, process.cwd(), '');
  const cibleApi = env.API_PROXY_TARGET || 'http://localhost:3000';
  const proxy = { '/api': { target: cibleApi, changeOrigin: true } };

  return {
    plugins: [vue(), page404Preview()],
    server: { port: 5173, proxy },
    preview: { proxy },
    // Deux pages : le site + l'appli (index.html, pré-rendu par vite-ssg) et le back-office
    // (admin.html, application à part, jamais pré-rendue, servie sur backof.<domaine>).
    build: {
      rollupOptions: {
        input: { app: resolve(racine, 'index.html'), admin: resolve(racine, 'admin.html') },
      },
    },
    // Pré-rendu (vite-ssg build) : un fichier HTML par route, ex. dist/gmq.html
    ssgOptions: {
      dirStyle: 'flat',
      formatting: 'none',
      // Routes sans paramètre + la page 404 (route attrape-tout). La page d'accueil,
      // enfant de « / » avec un chemin vide, ressort en '' : déjà couverte par '/'.
      includedRoutes: (chemins) => [...chemins.filter((c) => c && !c.includes(':') && !c.includes('*')), '/404'],
    },
  };
});
