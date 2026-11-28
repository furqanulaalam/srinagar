// fetch Esri imagery tiles covering a lat/lon box at zoom z, stitch into one PNG (via sips → png → pngjs)
import fs from 'fs'; import { execFileSync } from 'child_process'; import path from 'path';
import { createRequire } from 'module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { PNG } = require('pngjs');
const [name, lat, lon, halfM, z] = process.argv.slice(2); const Z = +z;
const dir = process.argv[7];
const n = 2 ** Z;
const tx = (lo) => ((lo + 180) / 360) * n;
const ty = (la) => { const r = (la * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n; };
const dLat = +halfM / 110950, dLon = +halfM / (111320 * Math.cos((+lat * Math.PI) / 180));
const x0 = Math.floor(tx(+lon - dLon)), x1 = Math.floor(tx(+lon + dLon)), y0 = Math.floor(ty(+lat + dLat)), y1 = Math.floor(ty(+lat - dLat));
const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256;
const out = new PNG({ width: W, height: H });
for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
  const jf = path.join(dir, `${Z}_${x}_${y}.jpg`), pf = jf.replace('.jpg', '.png');
  if (!fs.existsSync(pf)) {
    execFileSync('curl', ['-s', '-m', '30', '-A', 'tile-fetch/1.0', '-o', jf, `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${y}/${x}`]);
    execFileSync('sips', ['-s', 'format', 'png', jf, '--out', pf], { stdio: 'ignore' });
  }
  const t = PNG.sync.read(fs.readFileSync(pf));
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const s = (j * t.width + i) * 4, d = (((y - y0) * 256 + j) * W + (x - x0) * 256 + i) * 4;
    out.data[d] = t.data[s]; out.data[d + 1] = t.data[s + 1]; out.data[d + 2] = t.data[s + 2]; out.data[d + 3] = 255;
  }
}
// meta: pixel of the centre & metres per pixel
const mpp = (156543.03 * Math.cos((+lat * Math.PI) / 180)) / n;
const cx = (tx(+lon) - x0) * 256, cy = (ty(+lat) - y0) * 256;
fs.writeFileSync(path.join(dir, `${name}.png`), PNG.sync.write(out));
console.log(JSON.stringify({ name, W, H, cx: +cx.toFixed(1), cy: +cy.toFixed(1), mpp: +mpp.toFixed(3) }));
