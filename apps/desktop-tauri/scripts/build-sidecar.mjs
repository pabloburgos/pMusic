import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tauriRoot = resolve(__dirname, '..');
const resourcesDir = resolve(tauriRoot, 'src-tauri/resources');
mkdirSync(resourcesDir, { recursive: true });

await esbuild.build({
  entryPoints: [resolve(tauriRoot, 'src/api-sidecar.ts')],
  bundle: true,
  minify: true,
  legalComments: 'none',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: resolve(resourcesDir, 'pmusic-api-server.cjs'),
});

console.log('pMusic Tauri API sidecar bundled -> src-tauri/resources/pmusic-api-server.cjs');
