import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

fs.mkdirSync('api', { recursive: true });

await build({
  entryPoints: ['src/server/vercelEntry.ts'],
  outfile: 'api/index.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
});

// Ensure firebase-applet-config.json is copied next to api/ for serverless lookup if needed
if (fs.existsSync('firebase-applet-config.json')) {
  fs.copyFileSync('firebase-applet-config.json', path.join('api', 'firebase-applet-config.json'));
}
