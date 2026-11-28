// resample a tiles.mjs mosaic into WORLD coords (x east, n north = -z), grid every 100 m (dim) / 500 m (bright)
// wstrip.mjs SRC DST CX CY MPP IMGLAT IMGLON X0 X1 N0 N1 RES [overlay.json]
import fs from 'fs'; import { createRequire } from 'module';
const R = new URL('../../', import.meta.url).pathname;
const require = createRequire(R + 'package.json'); const { PNG } = require('pngjs');
const { toWorld } = await import(R + 'src/core/geo.js');
const [src, dst, cx, cy, mpp, la, lo, X0, X1, N0, N1, res, ov] = process.argv.slice(2);
const a = PNG.sync.read(fs.readFileSync(src));
const c = toWorld(+la, +lo); // image centre in world
const ky = 110950, kx = 111320 * Math.cos((+la * Math.PI) / 180);
const W = Math.round((X1 - X0) / res), H = Math.round((N1 - N0) / res);
const o = new PNG({ width: W, height: H });
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = +X0 + i * res, n = +N1 - j * res;
  const px = Math.round(+cx + (x - c.x) / +mpp), py = Math.round(+cy - (n + c.z) / +mpp);
  const d = (j * W + i) * 4; o.data[d + 3] = 255;
  if (px < 0 || py < 0 || px >= a.width || py >= a.height) continue;
  const s = (py * a.width + px) * 4;
  for (let k = 0; k < 3; k++) o.data[d + k] = a.data[s + k];
  const m5 = (v) => Math.abs(((v % 500) + 500) % 500) < +res, m1 = (v) => Math.abs(((v % 100) + 100) % 100) < +res;
  if (m5(x) || m5(n)) { o.data[d] = 255; o.data[d + 1] = 255; o.data[d + 2] = 0; }
  else if ((m1(x) || m1(n)) && (i + j) % 3 == 0) { o.data[d] = 255; o.data[d + 1] = 60; o.data[d + 2] = 60; }
}
if (ov) { // world polylines [[x,z],...] arrays
  for (const [col, lines] of JSON.parse(fs.readFileSync(ov))) for (const L of lines) for (let k = 0; k + 1 < L.length; k++) {
    const [ax, az] = L[k], [bx, bz] = L[k + 1]; const n = Math.ceil(Math.hypot(bx - ax, bz - az) / res) + 1;
    for (let t = 0; t <= n; t++) { const x = ax + (bx - ax) * t / n, nn = -(az + (bz - az) * t / n); const i = Math.round((x - X0) / res), j = Math.round((N1 - nn) / res); if (i < 0 || j < 0 || i >= W || j >= H) continue; const d = (j * W + i) * 4; o.data[d] = col[0]; o.data[d + 1] = col[1]; o.data[d + 2] = col[2]; }
  }
}
fs.writeFileSync(dst, PNG.sync.write(o)); console.log(W, H);
