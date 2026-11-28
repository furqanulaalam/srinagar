import fs from 'fs';
const R = new URL('../../', import.meta.url).pathname;
const { toWorld } = await import(R + 'src/core/geo.js');
const buf = fs.readFileSync(R + 'public/data/height_near.bin');
const N = 1024, half = 16000, cell = (2 * half) / (N - 1);
const h = (x, z) => { const fc = (x + half) / cell, fr = (z + half) / cell; const c = Math.floor(fc), r = Math.floor(fr), u = fc - c, v = fr - r;
  const g = (cc, rr) => buf.readUInt16LE((rr * N + cc) * 2) / 10;
  return (g(c, r) * (1 - u) + g(c + 1, r) * u) * (1 - v) + (g(c, r + 1) * (1 - u) + g(c + 1, r + 1) * u) * v; };
export { h, toWorld };
const [lat, lon, bearingDeg, from, to, step] = process.argv.slice(2).map(Number);
if (process.argv.length > 4) {
  const o = toWorld(lat, lon), b = (bearingDeg * Math.PI) / 180; // bearing clockwise from north
  const ax = Math.sin(b), az = -Math.cos(b);
  const out = [];
  for (let s = from; s <= to; s += step) out.push(`${s}:${h(o.x + ax * s, o.z + az * s).toFixed(1)}`);
  console.log(out.join(' '));
}
