// Generates PNG app icons from an inline SVG. Run once: `npm run icons`.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../public/icons/', import.meta.url));
mkdirSync(out, { recursive: true });

// A stylized pushup figure over a progress arc. `pad` shrinks artwork for maskable safe zone.
const svg = (pad = 0, rounded = true) => {
  const s = 512;
  const inner = s - pad * 2;
  const k = inner / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6b2c"/><stop offset="1" stop-color="#ff9a3c"/></linearGradient></defs>
  <rect width="${s}" height="${s}" rx="${rounded ? 112 : 0}" fill="#0f1115"/>
  <g transform="translate(${pad} ${pad}) scale(${k})">
    <circle cx="256" cy="256" r="176" fill="none" stroke="#20242d" stroke-width="36"/>
    <path d="M256 80 A176 176 0 1 1 80 256" fill="none" stroke="url(#g)" stroke-width="36" stroke-linecap="round"/>
    <g stroke="#f2f4f8" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M160 300 L340 258"/>
      <path d="M318 263 L330 312"/>
      <path d="M140 304 L180 304"/>
    </g>
    <circle cx="368" cy="244" r="24" fill="#f2f4f8"/>
  </g>
</svg>`;
};

const jobs = [
  ['icon-192.png', 192, svg()],
  ['icon-512.png', 512, svg()],
  ['icon-maskable-512.png', 512, svg(64, false)],
  ['apple-touch-icon.png', 180, svg(0, false)],
];
for (const [name, size, src] of jobs) {
  await sharp(Buffer.from(src)).resize(size, size).png().toFile(out + name);
}
console.log('Icons written to public/icons');
