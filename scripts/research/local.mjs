// print OSM ways in a garden-local frame: u = metres along the axis (bearing, deg cw from north), v = metres to the left of the axis
import fs from 'fs';
const R = new URL('../../', import.meta.url).pathname;
const { toWorld } = await import(R + 'src/core/geo.js');
const [file, lat, lon, brg, ...ids] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(file));
const o = toWorld(+lat, +lon), b = (+brg * Math.PI) / 180;
const ax = Math.sin(b), az = -Math.cos(b); // axis in world xz
const lx = az, lz = -ax; // left of axis: rotate +90 (north-ish when axis east)... check: axis east (1,0) -> left (0,-1) = north. ok
const loc = (p) => { const w = toWorld(p.lat, p.lon); const dx = w.x - o.x, dz = w.z - o.z; return [+(dx * ax + dz * az).toFixed(1), +(dx * lx + dz * lz).toFixed(1)]; };
for (const e of d.elements) {
  if (!ids.includes(e.type[0] + e.id) && !ids.includes('all')) continue;
  if (!e.geometry) { if (e.lat) console.log(e.type[0] + e.id, JSON.stringify(e.tags), loc(e)); continue; }
  console.log(e.type[0] + e.id, JSON.stringify(e.tags || {}).slice(0, 90));
  console.log('  ', JSON.stringify(e.geometry.map(loc)));
}
