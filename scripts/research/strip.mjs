// resample a stitched satellite image into a garden-local frame: u along the axis (left→right), v left of axis (up)
import fs from 'fs'; import { createRequire } from 'module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { PNG } = require('pngjs');
const [src, dst, cx, cy, mpp, lat0, lon0, imgLat, imgLon, brg, u0, u1, v0, v1, res] = process.argv.slice(2);
const a = PNG.sync.read(fs.readFileSync(src));
const ky = 110950, kx = 111320 * Math.cos((+imgLat * Math.PI) / 180);
// garden origin in image px
const ox = +cx + ((+lon0 - +imgLon) * kx) / +mpp, oy = +cy - ((+lat0 - +imgLat) * ky) / +mpp;
const b = (+brg * Math.PI) / 180, ae = Math.sin(b), an = Math.cos(b); // axis east/north comps
const le = -an, ln = ae; // left: rotate axis +90 ccw
const W = Math.round((+u1 - +u0) / +res), H = Math.round((+v1 - +v0) / +res);
const o = new PNG({ width: W, height: H });
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const u = +u0 + i * +res, v = +v1 - j * +res;
  const e = u * ae + v * le, n = u * an + v * ln;
  const px = Math.round(ox + e / +mpp), py = Math.round(oy - n / +mpp);
  const d = (j * W + i) * 4;
  // grid ticks every 50 m in u (red) and v=0 (yellow)
  const tick = Math.abs(((u % 50) + 50) % 50) < +res && j % 6 < 2;
  if (px < 0 || py < 0 || px >= a.width || py >= a.height) { o.data[d + 3] = 255; continue; }
  const s = (py * a.width + px) * 4;
  o.data[d] = tick ? 255 : a.data[s]; o.data[d + 1] = tick ? 0 : a.data[s + 1]; o.data[d + 2] = tick ? 0 : a.data[s + 2]; o.data[d + 3] = 255;
}
fs.writeFileSync(dst, PNG.sync.write(o));
console.log(W, H);
