import fs from 'fs'; import { createRequire } from 'module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { PNG } = require('pngjs');
const [src, dst, x0, y0, w, h, scale = '1'] = process.argv.slice(2);
const a = PNG.sync.read(fs.readFileSync(src)), k = +scale;
const W = Math.round(+w * k), H = Math.round(+h * k);
const o = new PNG({ width: W, height: H });
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const sx = Math.min(a.width - 1, Math.floor(+x0 + i / k)), sy = Math.min(a.height - 1, Math.floor(+y0 + j / k));
  const s = (sy * a.width + sx) * 4, d = (j * W + i) * 4;
  for (let c = 0; c < 4; c++) o.data[d + c] = a.data[s + c];
}
fs.writeFileSync(dst, PNG.sync.write(o));
