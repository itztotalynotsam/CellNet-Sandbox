// Renders build/icon.svg to the PNG, ICO and Android launcher/splash images.
// Run with: npm run setup:icons
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = join(root, 'build', 'icon.svg');
const svg = await readFile(svgPath);

const render = (size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();

await writeFile(join(root, 'build', 'icon.png'), await render(512));
await writeFile(join(root, 'public', 'icon-512.png'), await render(512));

// ICO container with one PNG-compressed 256x256 entry (supported since Windows Vista).
const png256 = await render(256);
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // number of images
const entry = Buffer.alloc(16);
entry[0] = 0; // width 256
entry[1] = 0; // height 256
entry[2] = 0; // palette
entry[3] = 0; // reserved
entry.writeUInt16LE(1, 4); // color planes
entry.writeUInt16LE(32, 6); // bits per pixel
entry.writeUInt32LE(png256.length, 8);
entry.writeUInt32LE(6 + 16, 12); // offset of PNG data
await writeFile(join(root, 'build', 'icon.ico'), Buffer.concat([header, entry, png256]));

console.log('[icons] wrote build/icon.png, build/icon.ico, public/icon-512.png');

// ---- Android launcher icons and splash screens (when the Android project exists) ----
const resDir = join(root, 'android', 'app', 'src', 'main', 'res');
if (!existsSync(resDir)) {
  console.log('[icons] android project not found, skipping Android icons');
  process.exit(0);
}

const densityScale = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const circleMask = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);

const writePng = async (dir, name, buf) => {
  const target = join(resDir, dir);
  await mkdir(target, { recursive: true });
  await writeFile(join(target, name), buf);
};

for (const [density, scale] of Object.entries(densityScale)) {
  const legacy = Math.round(48 * scale);
  const foreground = Math.round(108 * scale);
  const dir = `mipmap-${density}`;
  const legacyPng = await render(legacy);
  await writePng(dir, 'ic_launcher.png', legacyPng);
  const roundPng = await sharp(legacyPng)
    .composite([{ input: circleMask(legacy), blend: 'dest-in' }])
    .png()
    .toBuffer();
  await writePng(dir, 'ic_launcher_round.png', roundPng);

  // Adaptive icon foreground: 108dp canvas, artwork in the inner safe zone.
  const inner = Math.round(foreground * 0.62);
  const art = await render(inner);
  const fg = await sharp({ create: { width: foreground, height: foreground, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: art, left: Math.round((foreground - inner) / 2), top: Math.round((foreground - inner) / 2) }])
    .png()
    .toBuffer();
  await writePng(dir, 'ic_launcher_foreground.png', fg);
}

const splashBg = { r: 7, g: 13, b: 26, alpha: 1 };
const splash = async (w, h, size) => {
  const art = await render(size);
  return sharp({ create: { width: w, height: h, channels: 4, background: splashBg } })
    .composite([{ input: art, left: Math.round((w - size) / 2), top: Math.round((h - size) / 2) }])
    .png()
    .toBuffer();
};

await writePng('drawable', 'splash.png', await splash(480, 320, 128));
for (const [density, scale] of Object.entries(densityScale)) {
  const icon = Math.round(96 * Math.min(scale, 3)) + 64;
  await writePng(`drawable-port-${density}`, 'splash.png', await splash(Math.round(320 * scale), Math.round(480 * scale), Math.min(Math.round(320 * scale) - 48, icon)));
  await writePng(`drawable-land-${density}`, 'splash.png', await splash(Math.round(480 * scale), Math.round(320 * scale), Math.min(Math.round(320 * scale) - 48, icon)));
}

console.log('[icons] wrote Android launcher icons and splash screens');
