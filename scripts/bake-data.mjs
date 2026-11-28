#!/usr/bin/env node
// Bakes real-world data for the Srinagar simulation into public/data/.
//  - Elevation: AWS Terrarium tiles (Mapzen/SRTM-derived), resampled to a local metric grid
//  - OpenStreetMap via Overpass: water, landuse, roads, buildings, landmarks (ODbL)
//  - Stars: HYG database (CC BY-SA)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { ORIGIN, project, unproject, NEAR, FAR, MASK } from './geo-common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'data');
const CACHE = path.join(__dirname, '.cache');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const UA = 'srinagar-sim-bake/0.1 (offline data bake)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[bake]', ...a);

async function cachedFetch(key, url, opts = {}, { binary = false } = {}) {
  const file = path.join(CACHE, key);
  if (fs.existsSync(file)) return binary ? fs.readFileSync(file) : fs.readFileSync(file, 'utf8');
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(file, buf);
      return binary ? buf : buf.toString('utf8');
    } catch (e) {
      lastErr = e;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------- Terrain
function lonToTileX(lon, z) { return ((lon + 180) / 360) * 2 ** z; }
function latToTileY(lat, z) {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}

async function loadTiles(z, latMin, latMax, lonMin, lonMax) {
  const x0 = Math.floor(lonToTileX(lonMin, z)), x1 = Math.floor(lonToTileX(lonMax, z));
  const y0 = Math.floor(latToTileY(latMax, z)), y1 = Math.floor(latToTileY(latMin, z));
  const tiles = new Map();
  const jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
  log(`terrain z${z}: ${jobs.length} tiles`);
  let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < jobs.length) {
      const [x, y] = jobs[i++];
      const buf = await cachedFetch(`terrarium_${z}_${x}_${y}.png`,
        `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, {}, { binary: true });
      const png = PNG.sync.read(buf);
      const h = new Float32Array(256 * 256);
      for (let p = 0; p < 256 * 256; p++) {
        const r = png.data[p * 4], g = png.data[p * 4 + 1], b = png.data[p * 4 + 2];
        h[p] = r * 256 + g + b / 256 - 32768;
      }
      tiles.set(`${x}/${y}`, h);
    }
  }));
  return (lat, lon) => {
    const fx = lonToTileX(lon, z) * 256 - 0.5, fy = latToTileY(lat, z) * 256 - 0.5;
    const px = Math.floor(fx), py = Math.floor(fy);
    const tx = fx - px, ty = fy - py;
    const get = (gx, gy) => {
      const t = tiles.get(`${Math.floor(gx / 256)}/${Math.floor(gy / 256)}`);
      if (!t) return 0;
      return t[(((gy % 256) + 256) % 256) * 256 + (((gx % 256) + 256) % 256)];
    };
    const a = get(px, py), b = get(px + 1, py), c = get(px, py + 1), d = get(px + 1, py + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}

function boundsLatLon(half) {
  const [latS, lonW] = unproject(-half, -half);
  const [latN, lonE] = unproject(half, half);
  return { latS, latN, lonW, lonE };
}

/** grid: row 0 = north edge, col 0 = west edge */
async function bakeGrid({ half, size }, zoom) {
  const b = boundsLatLon(half * 1.02);
  const sample = await loadTiles(zoom, b.latS, b.latN, b.lonW, b.lonE);
  const h = new Float32Array(size * size);
  const cell = (2 * half) / (size - 1);
  for (let r = 0; r < size; r++) {
    const n = half - r * cell;
    for (let c = 0; c < size; c++) {
      const x = -half + c * cell;
      const [lat, lon] = unproject(x, n);
      h[r * size + c] = sample(lat, lon);
    }
  }
  return h;
}

// ---------------------------------------------------------------- Overpass
const OVERPASS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
async function overpass(key, query) {
  const file = path.join(CACHE, `osm_${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let round = 0; round < 3; round++) {
    for (const ep of OVERPASS) {
      try {
        log(`overpass ${key} → ${new URL(ep).host}`);
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 180000);
        const res = await fetch(ep, {
          method: 'POST', signal: ctl.signal,
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
        });
        clearTimeout(t);
        const text = await res.text();
        if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
        const json = JSON.parse(text);
        fs.writeFileSync(file, text);
        return json;
      } catch (e) {
        log(`  failed: ${e.message}`);
      }
    }
    await sleep(5000 * 2 ** round);
  }
  throw new Error('All Overpass endpoints failed for ' + key);
}

const bboxStr = (half) => { const b = boundsLatLon(half); return `${b.latS},${b.lonW},${b.latN},${b.lonE}`; };

/** Assemble closed rings from an element returned with `out geom` */
function ringsOf(el) {
  const toXY = (g) => g.map((p) => project(p.lat, p.lon));
  if (el.type === 'way') {
    if (!el.geometry) return { outer: [], inner: [] };
    return { outer: [toXY(el.geometry)], inner: [] };
  }
  const outer = [], inner = [];
  const segs = { outer: [], inner: [] };
  for (const m of el.members || []) {
    if (m.type !== 'way' || !m.geometry) continue;
    (m.role === 'inner' ? segs.inner : segs.outer).push(m.geometry.map((p) => [p.lat, p.lon]));
  }
  for (const role of ['outer', 'inner']) {
    const pool = segs[role].slice();
    const target = role === 'outer' ? outer : inner;
    while (pool.length) {
      let ring = pool.shift();
      let guard = 0;
      while (guard++ < 10000) {
        const a = ring[0], z = ring[ring.length - 1];
        if (ring.length > 2 && a[0] === z[0] && a[1] === z[1]) break;
        const idx = pool.findIndex((s) => {
          const s0 = s[0], s1 = s[s.length - 1];
          return (s0[0] === z[0] && s0[1] === z[1]) || (s1[0] === z[0] && s1[1] === z[1]);
        });
        if (idx < 0) break;
        let s = pool.splice(idx, 1)[0];
        if (!(s[0][0] === z[0] && s[0][1] === z[1])) s = s.slice().reverse();
        ring = ring.concat(s.slice(1));
      }
      target.push(ring.map(([lat, lon]) => project(lat, lon)));
    }
  }
  return { outer, inner };
}

/** Sutherland–Hodgman clip of ring to axis-aligned square */
function clipRing(ring, half) {
  let pts = ring;
  const edges = [
    (p) => p[0] >= -half, (p) => p[0] <= half, (p) => p[1] >= -half, (p) => p[1] <= half,
  ];
  const inter = [
    (a, b) => { const t = (-half - a[0]) / (b[0] - a[0]); return [-half, a[1] + t * (b[1] - a[1])]; },
    (a, b) => { const t = (half - a[0]) / (b[0] - a[0]); return [half, a[1] + t * (b[1] - a[1])]; },
    (a, b) => { const t = (-half - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), -half]; },
    (a, b) => { const t = (half - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), half]; },
  ];
  for (let e = 0; e < 4; e++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i], prev = pts[(i + pts.length - 1) % pts.length];
      const ci = edges[e](cur), pi = edges[e](prev);
      if (ci) { if (!pi) out.push(inter[e](prev, cur)); out.push(cur); }
      else if (pi) out.push(inter[e](prev, cur));
    }
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}

/** Douglas–Peucker simplification */
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const f = pts[0], l = pts[pts.length - 1];
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) pts = pts.slice(0, -1);
  if (pts.length < 4) return pts;
  // closed-ish ring: split at the point farthest from the first, simplify both halves
  let far = 0, fd = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
  if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < fd * 0.25) {
    const a = dpOpen(pts.slice(0, far + 1), tol), b = dpOpen(pts.slice(far).concat([pts[0]]), tol);
    return a.concat(b.slice(1, -1));
  }
  return dpOpen(pts, tol);
}
function dpOpen(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// ---------------------------------------------------------------- Raster helpers
class Raster {
  constructor(size, half) { this.size = size; this.half = half; this.data = new Float32Array(size * size); }
  toPx(x, n) { // pixel-center coords
    return [((x + this.half) / (2 * this.half)) * this.size, ((this.half - n) / (2 * this.half)) * this.size];
  }
  /** even-odd scanline fill of a set of rings with value (max-combined) */
  fillPolygon(rings, value) {
    const S = this.size;
    const edges = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = this.toPx(...ring[i]), b = this.toPx(...ring[(i + 1) % ring.length]);
        if (a[1] === b[1]) continue;
        edges.push(a[1] < b[1] ? [a, b] : [b, a]);
      }
    }
    if (!edges.length) return;
    let yMin = Infinity, yMax = -Infinity;
    for (const [a, b] of edges) { yMin = Math.min(yMin, a[1]); yMax = Math.max(yMax, b[1]); }
    const r0 = Math.max(0, Math.floor(yMin)), r1 = Math.min(S - 1, Math.ceil(yMax));
    const xs = [];
    for (let r = r0; r <= r1; r++) {
      const y = r + 0.5;
      xs.length = 0;
      for (const [a, b] of edges) {
        if (y >= a[1] && y < b[1]) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5)), c1 = Math.min(S - 1, Math.floor(xs[k + 1] - 0.5));
        for (let c = c0; c <= c1; c++) {
          const i = r * S + c;
          if (value > this.data[i]) this.data[i] = value;
        }
      }
    }
  }
  strokeLine(pts, widthM, value) {
    const pxPerM = this.size / (2 * this.half);
    const rad = Math.max(0.5, (widthM * pxPerM) / 2);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = this.toPx(...pts[i]), b = this.toPx(...pts[i + 1]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(len / 0.5));
      for (let s = 0; s <= steps; s++) {
        const px = a[0] + ((b[0] - a[0]) * s) / steps, py = a[1] + ((b[1] - a[1]) * s) / steps;
        const R = Math.ceil(rad + 1);
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const cx = Math.floor(px) + dx, cy = Math.floor(py) + dy;
          if (cx < 0 || cy < 0 || cx >= this.size || cy >= this.size) continue;
          const d = Math.hypot(cx + 0.5 - px, cy + 0.5 - py);
          const v = value * Math.min(1, Math.max(0, rad + 0.5 - d));
          const idx = cy * this.size + cx;
          if (v > this.data[idx]) this.data[idx] = v;
        }
      }
    }
  }
  blur(radius) {
    const S = this.size, tmp = new Float32Array(S * S), d = this.data;
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? d : tmp, dst = pass === 0 ? tmp : d;
      for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) {
        let sum = 0, cnt = 0;
        for (let k = -radius; k <= radius; k++) {
          const rr = pass === 0 ? r : Math.min(S - 1, Math.max(0, r + k));
          const cc = pass === 0 ? Math.min(S - 1, Math.max(0, c + k)) : c;
          sum += src[rr * S + cc]; cnt++;
        }
        dst[r * S + c] = sum / cnt;
      }
    }
  }
}

function writePNG(file, size, channels) {
  const png = new PNG({ width: size, height: size, colorType: 2, inputHasAlpha: false });
  for (let i = 0; i < size * size; i++) {
    for (let k = 0; k < 3; k++) png.data[i * 4 + k] = Math.round(Math.min(1, Math.max(0, channels[k] ? channels[k][i] : 0)) * 255);
    png.data[i * 4 + 3] = 255;
  }
  fs.writeFileSync(file, PNG.sync.write(png, { colorType: 2 }));
}

function writeHeights(file, h) {
  const u = new Uint16Array(h.length);
  for (let i = 0; i < h.length; i++) u[i] = Math.max(0, Math.min(65535, Math.round(h[i] * 10)));
  fs.writeFileSync(file, Buffer.from(u.buffer));
}

const round1 = (v) => Math.round(v * 10) / 10;
const flat = (ring) => ring.flatMap(([x, n]) => [round1(x), round1(n)]);

// ---------------------------------------------------------------- Main
async function main() {
  log('origin', ORIGIN);

  // ---- Terrain
  const nearH = await bakeGrid(NEAR, 12);
  const farH = await bakeGrid(FAR, 9);
  // remove DEM spikes/pits (SRTM voids)
  for (const [H, Sz, thr] of [[nearH, NEAR.size, 60], [farH, FAR.size, 900]]) {
    let fixed = 0;
    for (let r = 1; r < Sz - 1; r++) for (let c = 1; c < Sz - 1; c++) {
      const i = r * Sz + c;
      const nb = [H[i - 1], H[i + 1], H[i - Sz], H[i + Sz], H[i - Sz - 1], H[i - Sz + 1], H[i + Sz - 1], H[i + Sz + 1]].sort((a, b) => a - b);
      const med = (nb[3] + nb[4]) / 2;
      if (Math.abs(H[i] - med) > thr) { H[i] = med; fixed++; }
    }
    log(`despiked ${fixed} cells`);
  }

  // ---- OSM
  const nb = bboxStr(NEAR.half);
  const cityB = bboxStr(9000);
  const waterQ = `[out:json][timeout:170];(
    way["natural"="water"](${nb}); relation["natural"="water"](${nb});
    way["waterway"="riverbank"](${nb}); relation["waterway"="riverbank"](${nb});
    way["landuse"="reservoir"](${nb}); way["landuse"="basin"](${nb});
  );out geom;`;
  const waterwayQ = `[out:json][timeout:170];(way["waterway"~"^(river|canal|stream)$"](${nb}););out geom;`;
  const landQ = `[out:json][timeout:170];(
    way["landuse"~"^(residential|commercial|retail|industrial|military|farmland|forest|orchard|meadow|grass|cemetery|plant_nursery|allotments)$"](${nb});
    relation["landuse"~"^(residential|commercial|retail|industrial|military|farmland|forest|orchard|meadow)$"](${nb});
    way["natural"~"^(wood|scrub|wetland|grassland)$"](${nb});
    relation["natural"~"^(wood|scrub|wetland)$"](${nb});
    way["leisure"~"^(park|garden)$"](${nb});
  );out geom;`;
  const roadQ = `[out:json][timeout:170];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian)$"](${bboxStr(13000)}););out geom;`;
  const bldQ = `[out:json][timeout:170];(way["building"](${cityB}););out geom;`;
  const treeQ = `[out:json][timeout:120];(node["natural"="tree"](${nb});way["natural"="tree_row"](${nb}););out geom;`;
  const farB = bboxStr(FAR.half * 0.9);
  const farWaterQ = `[out:json][timeout:170];(
    relation["natural"="water"]["water"~"lake|reservoir|river"](${farB});
    way["natural"="water"]["water"~"lake|reservoir"](${farB});
  );out geom;`;

  const water = await overpass('water', waterQ);
  const waterways = await overpass('waterways', waterwayQ);
  const land = await overpass('land', landQ);
  const roads = await overpass('roads', roadQ);
  const blds = await overpass('buildings', bldQ);
  const trees = await overpass('trees', treeQ);
  let farWater = { elements: [] };
  try { farWater = await overpass('farwater', farWaterQ); } catch (e) { log('far water skipped', e.message); }

  // ---- Water: polygon ids on the height grid → levels
  const S = NEAR.size, half = NEAR.half, cell = (2 * half) / (S - 1);
  const waterPolys = [];
  for (const el of water.elements) {
    const { outer, inner } = ringsOf(el);
    const t = el.tags || {};
    const isRiver = t.water === 'river' || t.waterway === 'riverbank' || t.water === 'canal' || t.water === 'stream';
    const rings = [...outer.map((r) => ({ r, hole: false })), ...inner.map((r) => ({ r, hole: true }))]
      .map(({ r, hole }) => ({ r: simplify(clipRing(r, half), 2.5), hole }))
      .filter(({ r }) => r.length >= 3);
    if (!rings.some((r) => !r.hole)) continue;
    // area of outer rings
    let area = 0;
    for (const { r, hole } of rings) {
      let a = 0;
      for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
      area += (hole ? -1 : 1) * Math.abs(a / 2);
    }
    if (area < 400) continue; // tiny ponds
    waterPolys.push({ name: t.name || t['name:en'] || '', kind: isRiver ? 'river' : 'lake', rings, area });
  }
  log(`water polygons: ${waterPolys.length}`);

  // id raster on the height grid (sample centers coincide with grid vertices: use size S grid, half+cell/2)
  const idR = new Raster(S, half + cell / 2);
  waterPolys.forEach((wp, i) => {
    // fill outer then carve holes by even-odd: pass all rings together
    idR.fillPolygon(wp.rings.map((x) => x.r), i + 1);
  });
  // even-odd with max-combining: holes inside a polygon are filled by the same id when nested polys overlap,
  // which is fine – islands are restored below via a dedicated hole raster.
  const holeR = new Raster(S, half + cell / 2);
  waterPolys.forEach((wp) => {
    for (const { r, hole } of wp.rings) if (hole) holeR.fillPolygon([r], 1);
  });
  const isWaterCell = (i) => idR.data[i] > 0 && holeR.data[i] === 0;

  // lake levels: 20th percentile of DEM inside
  const perPoly = waterPolys.map(() => []);
  for (let i = 0; i < S * S; i++) if (isWaterCell(i)) perPoly[idR.data[i] - 1].push(nearH[i]);
  waterPolys.forEach((wp, k) => {
    const arr = perPoly[k].sort((a, b) => a - b);
    wp.level = arr.length ? arr[Math.floor(arr.length * 0.2)] : null;
  });
  // river level field: local 20th percentile of river cells within ~250 m
  const riverLevel = new Float32Array(S * S).fill(NaN);
  const R = Math.ceil(250 / cell);
  for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) {
    const i = r * S + c;
    if (!isWaterCell(i)) continue;
    const wp = waterPolys[idR.data[i] - 1];
    if (wp.kind !== 'river') continue;
    const vals = [];
    for (let dr = -R; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= S || cc >= S || dr * dr + dc * dc > R * R) continue;
      const j = rr * S + cc;
      if (isWaterCell(j) && waterPolys[idR.data[j] - 1].kind === 'river') vals.push(nearH[j]);
    }
    vals.sort((a, b) => a - b);
    riverLevel[i] = vals[Math.floor(vals.length * 0.2)];
  }
  // smooth river level along the field (simple iterative average on water cells)
  for (let it = 0; it < 6; it++) {
    const copy = riverLevel.slice();
    for (let r = 1; r < S - 1; r++) for (let c = 1; c < S - 1; c++) {
      const i = r * S + c;
      if (Number.isNaN(copy[i])) continue;
      let s = 0, k = 0;
      for (const j of [i, i - 1, i + 1, i - S, i + S]) if (!Number.isNaN(copy[j])) { s += copy[j]; k++; }
      riverLevel[i] = s / k;
    }
  }
  const levelAtCell = (i) => {
    const wp = waterPolys[idR.data[i] - 1];
    return wp.kind === 'river' ? riverLevel[i] : wp.level;
  };
  // carve terrain: under water → level − depth (shallow near shore via distance would be nicer; use fixed)
  const waterMaskGrid = new Raster(S, half + cell / 2);
  for (let i = 0; i < S * S; i++) if (isWaterCell(i)) {
    const lv = levelAtCell(i);
    nearH[i] = Math.min(nearH[i], lv - 2.5);
    waterMaskGrid.data[i] = 1;
  }
  // banks: make sure land adjacent to water is at least slightly above water level
  for (let r = 1; r < S - 1; r++) for (let c = 1; c < S - 1; c++) {
    const i = r * S + c;
    if (isWaterCell(i)) continue;
    let lv = -Infinity;
    for (const j of [i - 1, i + 1, i - S, i + S, i - S - 1, i - S + 1, i + S - 1, i + S + 1]) if (isWaterCell(j)) lv = Math.max(lv, levelAtCell(j));
    if (lv > -Infinity && nearH[i] < lv + 0.6) nearH[i] = lv + 0.6;
  }

  // per-vertex water heights for the client meshes
  const sampleLevel = (x, n, wp) => {
    if (wp.kind === 'lake') return wp.level;
    const c = Math.round((x + half) / cell), r = Math.round((half - n) / cell);
    let best = NaN, bd = Infinity;
    for (let dr = -6; dr <= 6; dr++) for (let dc = -6; dc <= 6; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= S || cc >= S) continue;
      const v = riverLevel[rr * S + cc];
      if (!Number.isNaN(v) && dr * dr + dc * dc < bd) { bd = dr * dr + dc * dc; best = v; }
    }
    return Number.isNaN(best) ? wp.level : best;
  };
  const waterOut = waterPolys.filter((wp) => wp.level != null).map((wp) => ({
    name: wp.name, kind: wp.kind, level: round1(wp.level), area: Math.round(wp.area),
    rings: wp.rings.map(({ r, hole }) => ({ hole, pts: flat(r), h: r.map(([x, n]) => round1(sampleLevel(x, n, wp) + 0.3)) })),
  }));

  // waterways (lines) – thin canals/streams drawn as ribbons
  const lines = [];
  for (const el of waterways.elements) {
    if (!el.geometry) continue;
    const pts = simplify(el.geometry.map((p) => project(p.lat, p.lon)), 3).filter(([x, n]) => Math.abs(x) < half && Math.abs(n) < half);
    if (pts.length < 2) continue;
    const t = el.tags || {};
    const w = t.waterway === 'river' ? 30 : t.waterway === 'canal' ? 12 : 5;
    lines.push({ name: t.name || '', type: t.waterway, w, pts: flat(pts) });
  }

  // ---- Land mask (R water, G built-up, B trees) + roads mask
  const MS = MASK.size;
  const mW = new Raster(MS, half + cell / 2), mU = new Raster(MS, half + cell / 2), mT = new Raster(MS, half + cell / 2), mR = new Raster(MS, half + cell / 2);
  const mF = new Raster(MS, half + cell / 2); // farmland/meadow (for crop colour)
  for (const wp of waterPolys) {
    mW.fillPolygon(wp.rings.map((x) => x.r), 1);
  }
  // carve islands
  const mHole = new Raster(MS, half + cell / 2);
  for (const wp of waterPolys) for (const { r, hole } of wp.rings) if (hole) mHole.fillPolygon([r], 1);
  for (let i = 0; i < MS * MS; i++) if (mHole.data[i] > 0) mW.data[i] = 0;
  const mS = new Raster(MS, half + cell / 2); // streams & canals (separate channel; too thin for the water mask)
  for (const l of lines) {
    const pts = [];
    for (let k = 0; k < l.pts.length; k += 2) pts.push([l.pts[k], l.pts[k + 1]]);
    mS.strokeLine(pts, l.w, 1);
  }
  const landuseStats = {};
  for (const el of land.elements) {
    const t = el.tags || {};
    const kind = t.landuse || t.natural || t.leisure;
    const { outer, inner } = ringsOf(el);
    const rings = [...outer, ...inner].map((r) => clipRing(r, half)).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    landuseStats[kind] = (landuseStats[kind] || 0) + 1;
    if (['residential', 'commercial', 'retail', 'industrial', 'military'].includes(kind)) mU.fillPolygon(rings, kind === 'residential' ? 0.75 : 0.6);
    else if (['forest', 'wood', 'orchard', 'plant_nursery'].includes(kind)) mT.fillPolygon(rings, kind === 'orchard' ? 0.6 : 0.9);
    else if (['park', 'garden', 'cemetery'].includes(kind)) { mT.fillPolygon(rings, 0.45); }
    else if (['scrub'].includes(kind)) mT.fillPolygon(rings, 0.35);
    else if (['farmland', 'meadow', 'grass', 'grassland', 'allotments', 'wetland'].includes(kind)) mF.fillPolygon(rings, kind === 'wetland' ? 0.5 : 1);
  }
  log('landuse', landuseStats);

  // roads
  const roadOut = [];
  const roadWidth = { motorway: 18, trunk: 16, primary: 13, secondary: 11, tertiary: 9, unclassified: 6, residential: 5, living_street: 4, service: 3.5, pedestrian: 4 };
  for (const el of roads.elements) {
    if (!el.geometry) continue;
    const t = el.tags || {};
    const pts = simplify(el.geometry.map((p) => project(p.lat, p.lon)), 1.5);
    const w = roadWidth[t.highway] || 5;
    mR.strokeLine(pts, w, 1);
    mU.strokeLine(pts, w * 6, 0.35);
    if (['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(t.highway) || t.bridge === 'yes') {
      roadOut.push({ name: t.name || '', type: t.highway, bridge: t.bridge === 'yes', w, pts: flat(pts) });
    }
  }
  // street density → built-up estimate (OSM residential landuse is sparse in Srinagar, streets are well mapped)
  const mD = new Raster(MS, half + cell / 2);
  for (const el of roads.elements) {
    if (!el.geometry) continue;
    const t = el.tags || {};
    if (!['residential', 'living_street', 'service', 'unclassified', 'tertiary', 'pedestrian'].includes(t.highway)) continue;
    mD.strokeLine(el.geometry.map((p) => project(p.lat, p.lon)), 46, 1);
  }
  mD.blur(4);
  let urbanFromStreets = 0;
  for (let i = 0; i < MS * MS; i++) {
    const v = Math.min(1, Math.max(0, (mD.data[i] - 0.42) / 0.4));
    if (v > 0) { mU.data[i] = Math.max(mU.data[i], v * 0.9); urbanFromStreets++; }
  }
  log(`roads: ${roads.elements.length} (kept ${roadOut.length} major); street-density urban cells ${urbanFromStreets}`);

  // buildings
  const bldOut = [];
  for (const el of blds.elements) {
    if (!el.geometry) continue;
    const t = el.tags || {};
    let ring = el.geometry.map((p) => project(p.lat, p.lon));
    if (ring.length > 2 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    ring = simplify(ring, 0.6);
    if (ring.length < 3) continue;
    const levels = parseFloat(t['building:levels']) || null;
    const height = parseFloat(t.height) || null;
    bldOut.push({ t: t.building, l: levels, h: height, n: t.name || undefined, p: flat(ring) });
    mU.fillPolygon([ring], 1);
  }
  log(`buildings: ${bldOut.length}`);

  // trees from OSM
  const treeOut = [];
  for (const el of trees.elements) {
    if (el.type === 'node') treeOut.push([round1(project(el.lat, el.lon)[0]), round1(project(el.lat, el.lon)[1])]);
    else if (el.geometry) {
      const pts = el.geometry.map((p) => project(p.lat, p.lon));
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s < L; s += 9) treeOut.push([round1(a[0] + ((b[0] - a[0]) * s) / L), round1(a[1] + ((b[1] - a[1]) * s) / L)]);
      }
    }
  }

  mU.blur(1); mT.blur(1); mF.blur(1);
  for (let i = 0; i < MS * MS; i++) if (mW.data[i] > 0.5) { mU.data[i] = 0; mT.data[i] = 0; }
  writePNG(path.join(OUT, 'landmask.png'), MS, [mW.data, mU.data, mT.data]);
  writePNG(path.join(OUT, 'landmask2.png'), MS, [mR.data, mF.data, mS.data]);

  // ---- Far terrain: flatten big lakes (Wular, Anchar, Manasbal…) + water mask
  const farR = new Raster(FAR.size, FAR.half + ((2 * FAR.half) / (FAR.size - 1)) / 2);
  const farLakes = [];
  for (const el of farWater.elements) {
    const { outer, inner } = ringsOf(el);
    const rings = [...outer, ...inner].map((r) => simplify(clipRing(r, FAR.half), 60)).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const tmp = new Raster(FAR.size, farR.half);
    tmp.fillPolygon(rings, 1);
    let cnt = 0; const vals = [];
    for (let i = 0; i < tmp.data.length; i++) if (tmp.data[i] > 0) { vals.push(farH[i]); cnt++; }
    if (cnt < 4) continue;
    vals.sort((a, b) => a - b);
    const lv = vals[Math.floor(vals.length * 0.2)];
    for (let i = 0; i < tmp.data.length; i++) if (tmp.data[i] > 0) { farH[i] = Math.min(farH[i], lv - 1.5); farR.data[i] = 1; }
    farLakes.push({ name: (el.tags || {}).name || '', level: round1(lv), rings: rings.map(flat) });
  }
  writePNG(path.join(OUT, 'farmask.png'), FAR.size, [farR.data, null, null]);
  log(`far lakes: ${farLakes.map((l) => l.name || '?').join(', ')}`);

  writeHeights(path.join(OUT, 'height_near.bin'), nearH);
  writeHeights(path.join(OUT, 'height_far.bin'), farH);

  let hmin = Infinity, hmax = -Infinity;
  for (const v of nearH) { hmin = Math.min(hmin, v); hmax = Math.max(hmax, v); }
  let fmin = Infinity, fmax = -Infinity;
  for (const v of farH) { fmin = Math.min(fmin, v); fmax = Math.max(fmax, v); }

  fs.writeFileSync(path.join(OUT, 'terrain.json'), JSON.stringify({
    origin: ORIGIN, encoding: 'uint16 LE, decimetres, row 0 = north, col 0 = west',
    near: { ...NEAR, min: round1(hmin), max: round1(hmax), file: 'height_near.bin' },
    far: { ...FAR, min: round1(fmin), max: round1(fmax), file: 'height_far.bin' },
    mask: { size: MS, half: half + cell / 2, files: ['landmask.png', 'landmask2.png'] },
    attribution: 'Elevation: Mapzen Terrarium / AWS Open Data (SRTM, et al.). Map data © OpenStreetMap contributors (ODbL).',
  }, null, 1));

  // ---- Landmarks
  const lmQ = `[out:json][timeout:120];(
    nwr["name"~"^(Dargah Hazratbal|Shankaracharya Temple|Hari Parbhat Fort|Char Chinar|Nishat Bagh|Shalimar Bagh|Jamia Masjid|Ghanta Ghar|Zero Bridge|Indira Gandhi Memorial Tulip Garden|Parimahal|Nehru Park|Badam Waari|Chashma shahi|Kathi Darwaza|Pathar masjid|Habba Kadal Bridge|Amira Kadal Bridge|Budshah tomb|Khanqah-e-Mu'alla|Raghunath Mandir|Sher Garhi Palace|Dastgeer Sahib Shrine|Aali Masjid|Makhdoom Sahib Shrine|Akhund Mullah Shah Mosque|Mata Sharika Devi Temple|Gurdwara Sahib Chatti Patshahi|Cheshme Shahi)$"](${bboxStr(12000)});
  );out center tags;`;
  let lmEls = [];
  try { lmEls = (await overpass('landmarks', lmQ)).elements; } catch (e) { log('landmarks query failed; using fallbacks'); }
  const lm = {};
  for (const e of lmEls) {
    const c = e.center || e;
    const nm = e.tags.name;
    if (!lm[nm] || e.type !== 'node') lm[nm] = { lat: c.lat, lon: c.lon, xy: project(c.lat, c.lon).map(round1) };
  }

  fs.writeFileSync(path.join(OUT, 'osm.json'), JSON.stringify({
    origin: ORIGIN, water: waterOut, waterways: lines, roads: roadOut, buildings: bldOut, trees: treeOut,
    farLakes, landmarks: lm,
    attribution: 'Map data © OpenStreetMap contributors, ODbL 1.0',
  }));

  // ---- Stars (HYG)
  const csv = await cachedFetch('hyg.csv', 'https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv');
  const rows = csv.split('\n');
  const hdr = rows[0].replace(/"/g, '').split(',');
  const iRa = hdr.indexOf('ra'), iDec = hdr.indexOf('dec'), iMag = hdr.indexOf('mag'), iCi = hdr.indexOf('ci'), iName = hdr.indexOf('proper'), iId = hdr.indexOf('id');
  const stars = [], names = [];
  for (let k = 1; k < rows.length; k++) {
    const f = rows[k].replace(/"/g, '').split(',');
    if (f.length < hdr.length - 2) continue;
    if (f[iId] === '0') continue; // Sun
    const mag = parseFloat(f[iMag]);
    if (!(mag <= 6.0)) continue;
    const ci = parseFloat(f[iCi]);
    stars.push(+parseFloat(f[iRa]).toFixed(4), +parseFloat(f[iDec]).toFixed(3), +mag.toFixed(2), Number.isFinite(ci) ? +ci.toFixed(2) : 0.6);
    if (f[iName] && mag < 2.2) names.push([stars.length / 4 - 1, f[iName]]);
  }
  fs.writeFileSync(path.join(OUT, 'stars.json'), JSON.stringify({ fields: ['raHours', 'decDeg', 'mag', 'bv'], data: stars, names, attribution: 'HYG Database (astronexus), CC BY-SA 4.0' }));
  log(`stars: ${stars.length / 4}`);

  // ---- Sanity
  const dal = waterOut.filter((w) => /^dal/i.test(w.name)).sort((a, b) => b.area - a.area)[0];
  log('Dal Lake:', dal ? `level ${dal.level} m, area ${(dal.area / 1e6).toFixed(2)} km²` : 'NOT FOUND');
  log('Nigeen:', waterOut.find((w) => /nigeen/i.test(w.name))?.level ?? 'NOT FOUND');
  log('Jhelum segments:', waterOut.filter((w) => w.kind === 'river').length);
  log('landmarks:', Object.keys(lm).join(', '));
  log(`near height range ${hmin.toFixed(0)}–${hmax.toFixed(0)} m, far ${fmin.toFixed(0)}–${fmax.toFixed(0)} m`);
  for (const f of fs.readdirSync(OUT)) log(`  ${f}  ${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0)} KB`);
}

main().catch((e) => { console.error(e); process.exit(1); });
