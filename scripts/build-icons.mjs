// Renders build/icon.svg to the PNG and ICO icons used by Electron and electron-builder.
// Run with: npm run setup:icons
import { readFile, writeFile } from 'node:fs/promises';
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
