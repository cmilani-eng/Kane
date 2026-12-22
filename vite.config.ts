/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Mirror Hosting rewrites so `/privacy` and `/terms` work under Vite server/preview. */
function legalRewrites() {
  const rewrite = (
    req: { url?: string },
    _res: unknown,
    next: () => void,
  ): void => {
    const raw = req.url ?? '';
    const q = raw.indexOf('?');
    const path = q === -1 ? raw : raw.slice(0, q);
    const query = q === -1 ? '' : raw.slice(q);
    if (path === '/privacy' || path === '/privacy.html') {
      req.url = `/games/privacy.html${query}`;
    } else if (path === '/terms' || path === '/terms.html') {
      req.url = `/games/terms.html${query}`;
    }
    next();
  };
  return {
    name: 'kane-legal-rewrites',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Vite Connect middleware typing
    configureServer(server: any) {
      server.middlewares.use(rewrite);
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Vite Connect middleware typing
    configurePreviewServer(server: any) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  root: repoRoot,
  envDir: repoRoot,
  publicDir: resolve(repoRoot, 'public'),
  plugins: [tailwindcss(), legalRewrites()],
  base: './',
  resolve: {
    // Pin Firebase to one copy so Auth registers on the same app instance.
    dedupe: [
      'firebase',
      '@firebase/app',
      '@firebase/auth',
      '@firebase/firestore',
      '@firebase/component',
      '@firebase/util',
    ],
  },
  server: {
    host: true,
    port: 5173,
    fs: {
      allow: [repoRoot],
    },
  },
  build: {
    outDir: resolve(repoRoot, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(repoRoot, 'index.html'),
        privacy: resolve(repoRoot, 'games/privacy.html'),
        terms: resolve(repoRoot, 'games/terms.html'),
      },
      output: {
        manualChunks: {
          'vendor-phaser': ['phaser'],
          'vendor-firebase': [
            'firebase/app',
            'firebase/auth',
            'firebase/firestore',
            'firebase/database',
            'firebase/functions',
          ],
        },
      },
    },
  },
  test: {
    root: repoRoot,
    setupFiles: ['src/i18n/testSetup.ts'],
    include: ['src/**/*.test.ts', 'games/**/*.test.ts', 'scripts/**/*.test.ts', 'functions/src/**/*.test.ts'],
  },
});
