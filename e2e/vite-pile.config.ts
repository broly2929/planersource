// Front des piles e2e (D-333) : configuration du web, racine packages/web. Le front est construit une fois par
// exécution (global-setup, `vite build`) dans e2e/.piles/dist, puis servi par `vite preview` sur le port de chaque
// worker (proxy `/api` vers son API, VITE_API_URL). `__CONTROLES__` reste vrai : le contrôle STRICT des dialogues
// (D-188) est actif dans les e2e comme en développement.
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig, type ConfigEnv } from 'vite';
import base from '../packages/web/vite.config.js';

const configurerBase = base as (env: ConfigEnv) => Record<string, unknown>;

export default defineConfig((env) =>
  mergeConfig(configurerBase(env), {
    root: fileURLToPath(new URL('../packages/web/', import.meta.url)),
    define: { __CONTROLES__: 'true' },
    // Proxy de `vite preview` (D-410 (3)) : l'en-tête `Host` d'origine est gardé (`changeOrigin` faux), comme un frontal
    // qui transmet `Host $http_host`. Le raccourci chaîne de Vite le remplace par celui de l'API, ce qui ferait
    // refuser (403) toute écriture sans `Sec-Fetch-Site` (requêtes rejouées par `route.fetch`, outils) par le
    // contrôle d'origine (SEC-9).
    preview: {
      proxy: {
        '/api': {
          target: process.env.VITE_API_URL ?? '',
          changeOrigin: false,
        },
      },
    },
    build: {
      outDir: fileURLToPath(new URL('./.piles/dist', import.meta.url)),
      emptyOutDir: true,
    },
  }),
);
