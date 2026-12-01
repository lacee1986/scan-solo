import { execSync } from "child_process";
import fs from "fs";
import path from "path";

const publicDir = path.join(process.cwd(), "public");

// Standard shopping trolley SVG
function getTrolleySvg(size, maskable = false) {
  // Safe zone for maskable icons is 80% (circle radius ~40% of size)
  const scale = maskable ? 0.72 : 0.82;
  const offset = ((1 - scale) / 2) * 512;
  const radius = maskable ? 0 : 112;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
  </defs>
  
  <!-- Background Badge -->
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  
  <!-- Centered Shopping Trolley -->
  <g transform="translate(${offset}, ${offset}) scale(${scale})">
    <g fill="none" stroke="#FFFFFF" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
      <!-- Wheels -->
      <circle cx="195" cy="400" r="24" fill="#FFFFFF" stroke="none"/>
      <circle cx="345" cy="400" r="24" fill="#FFFFFF" stroke="none"/>
      
      <!-- Trolley Handle & Frame -->
      <path d="M105 130 h55 l48 190 h165 l46 -150 H185" />
      
      <!-- Basket Wire Grid -->
      <path d="M245 170 v150" stroke-width="18" stroke="#94A3B8" />
      <path d="M305 170 v150" stroke-width="18" stroke="#94A3B8" />
      <path d="M192 235 h210" stroke-width="18" stroke="#94A3B8" />
    </g>
  </g>
</svg>
`;
}

const targets = [
  { name: "icon-192.png", size: 192, maskable: false },
  { name: "icon-512.png", size: 512, maskable: false },
  { name: "icon-maskable-512.png", size: 512, maskable: true },
  { name: "apple-touch-icon.png", size: 180, maskable: false },
];

for (const target of targets) {
  const svg = getTrolleySvg(target.size, target.maskable).trim();
  const tmpSvg = path.join("/tmp", `trolley-${target.name}.svg`);
  const tmpPng = path.join("/tmp", `trolley-${target.name}`);
  const destPath = path.join(publicDir, target.name);

  fs.writeFileSync(tmpSvg, svg);
  execSync(`convert -background none "${tmpSvg}" -resize ${target.size}x${target.size} "${tmpPng}"`);
  fs.writeFileSync(destPath, fs.readFileSync(tmpPng));
  try {
    fs.unlinkSync(tmpSvg);
    fs.unlinkSync(tmpPng);
  } catch {}
  console.log(`✓ Generated ${target.name} (${target.size}x${target.size})`);
}

// Generate favicon.ico in src/app and public
const faviconSvg = getTrolleySvg(64, false).trim();
const tmpFavSvg = "/tmp/favicon.svg";
const tmpFavIco = "/tmp/favicon.ico";
fs.writeFileSync(tmpFavSvg, faviconSvg);
execSync(`convert -background none "${tmpFavSvg}" -define icon:auto-resize=64,32,16 "${tmpFavIco}"`);
fs.writeFileSync(path.join(process.cwd(), "src/app/favicon.ico"), fs.readFileSync(tmpFavIco));
fs.writeFileSync(path.join(publicDir, "favicon.ico"), fs.readFileSync(tmpFavIco));
console.log("✓ Generated favicon.ico");
