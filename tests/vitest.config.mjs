import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['api/**/*.test.mjs'],
    globalSetup: ['api/global-setup.mjs'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Un seul backend partagé ; chaque fichier crée ses propres comptes.
    fileParallelism: true,
  },
});
