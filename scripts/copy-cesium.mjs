// Copies the Cesium static runtime assets into public/cesium so that the 3D view
// can load its workers, web assets and widgets without a bundler plugin.
import { cp, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'cesium', 'Build', 'Cesium');
const dest = join(root, 'public', 'cesium');
const dirs = ['Workers', 'ThirdParty', 'Assets', 'Widgets'];

if (!existsSync(src)) {
  console.log('[cesium] node_modules/cesium not found, skipping asset copy');
  process.exit(0);
}

const marker = join(dest, 'Assets', 'approximateTerrainHeights.json');
if (existsSync(marker)) {
  console.log('[cesium] static assets already present');
  process.exit(0);
}

await mkdir(dest, { recursive: true });
for (const d of dirs) {
  const s = join(src, d);
  if (!existsSync(s)) continue;
  await cp(s, join(dest, d), { recursive: true });
  const info = await stat(join(dest, d));
  console.log(`[cesium] copied ${d}`);
}
console.log('[cesium] done');
