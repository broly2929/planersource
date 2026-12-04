import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Version du package.json racine (seule source) et commit court de COMMIT (D-231, SPEC §13).
const racine = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'),
) as { version: string };

// `__CONTROLES__` : contrôles de développement (STRICT des dialogues, D-188), vrais en développement (`serve`) et dans
// le build des e2e (e2e/vite-pile.config.ts), faux dans le build livré (D-333).
export default defineConfig(({ command }) => ({
  define: {
    __VERSION__: JSON.stringify(racine.version),
    __COMMIT__: JSON.stringify(process.env.COMMIT || 'inconnu'),
    __CONTROLES__: JSON.stringify(command === 'serve'),
  },
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': process.env.VITE_API_URL ?? 'http://localhost:3000' },
  },
}));
