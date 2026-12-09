import sharp from 'sharp';

const anyIcon = (size) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#17233b"/>
      <stop offset="1" stop-color="#070b14"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6e4ad"/>
      <stop offset="0.45" stop-color="#e2b657"/>
      <stop offset="1" stop-color="#8d6424"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="48%" r="42%">
      <stop offset="0" stop-color="#8eb7ff" stop-opacity="0.95"/>
      <stop offset="1" stop-color="#8eb7ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="250" r="150" fill="url(#glow)"/>
  <path d="M256 58 L458 256 L256 454 L54 256 Z" fill="none" stroke="url(#gold)" stroke-width="22" stroke-linejoin="round"/>
  <path d="M256 118 L392 256 L256 394 L120 256 Z" fill="none" stroke="#d5e6ff" stroke-width="8" opacity="0.85"/>
  <path d="M256 150 C286 198 286 314 256 362 C226 314 226 198 256 150 Z" fill="#7eb6ff"/>
  <path d="M256 168 V344" stroke="#f6e4ad" stroke-width="6" stroke-linecap="round"/>
</svg>`;

const maskableIcon = (size) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a2b4a"/>
      <stop offset="0.55" stop-color="#10192c"/>
      <stop offset="1" stop-color="#070b14"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6e4ad"/>
      <stop offset="0.5" stop-color="#e2b657"/>
      <stop offset="1" stop-color="#8d6424"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="38%">
      <stop offset="0" stop-color="#8eb7ff" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#8eb7ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="256" r="120" fill="url(#glow)"/>
  <path d="M256 108 L404 256 L256 404 L108 256 Z" fill="none" stroke="url(#gold)" stroke-width="20" stroke-linejoin="round"/>
  <path d="M256 156 L356 256 L256 356 L156 256 Z" fill="none" stroke="#d5e6ff" stroke-width="7" opacity="0.85"/>
  <path d="M256 176 C280 210 280 302 256 336 C232 302 232 210 256 176 Z" fill="#7eb6ff"/>
  <path d="M256 190 V322" stroke="#f6e4ad" stroke-width="6" stroke-linecap="round"/>
</svg>`;

async function raster(svg, file, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);
}

await raster(anyIcon(512), 'public/pwa-512.png', 512);
await raster(anyIcon(192), 'public/pwa-192.png', 192);
await raster(maskableIcon(512), 'public/maskable-512.png', 512);
await raster(maskableIcon(192), 'public/maskable-192.png', 192);
await raster(anyIcon(180), 'public/apple-touch-icon.png', 180);
console.log('icons written');
