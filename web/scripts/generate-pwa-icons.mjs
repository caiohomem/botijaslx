import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '../public/icons');

const brandBg = '#1e3a5f';
const brandAccent = '#38bdf8';

function iconSvg(size) {
  const w = size;
  const h = size;
  const cx = w / 2;
  const bodyW = w * 0.28;
  const bodyH = h * 0.52;
  const topY = h * 0.22;
  const rx = bodyW / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${brandBg}"/>
  <ellipse cx="${cx}" cy="${topY + bodyH}" rx="${rx}" ry="${bodyW * 0.22}" fill="${brandAccent}" opacity="0.35"/>
  <rect x="${cx - rx}" y="${topY}" width="${bodyW}" height="${bodyH}" fill="${brandAccent}"/>
  <ellipse cx="${cx}" cy="${topY}" rx="${rx}" ry="${bodyW * 0.22}" fill="#7dd3fc"/>
  <text x="${cx}" y="${h * 0.82}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${size * 0.09}" fill="#e2e8f0">CO₂</text>
</svg>`;
}

async function writePng(name, svg, size) {
  const buffer = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  await writeFile(path.join(outDir, name), buffer);
}

await mkdir(outDir, { recursive: true });

await writePng('icon-192.png', iconSvg(192), 192);
await writePng('icon-512.png', iconSvg(512), 512);
await writePng('icon-512-maskable.png', iconSvg(512), 512);

console.log('PWA icons written to public/icons/');