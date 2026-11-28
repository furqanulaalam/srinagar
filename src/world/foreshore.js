// Foreshore Road: the four-lane lakefront drive round the north of the Dal, from the end of the Boulevard at
// Nishat, past Telbal and the Tailbal basin, to Hazratbal. OSM gives it as two one-way carriageways over a
// noisy 31 m SRTM grid, so the road gets its own smoothed centreline and level profile. The ground under it
// is cut down to that profile (before the terrain mesh is built), and the road is then modelled as one
// continuous ribbon: asphalt with lane markings, a planted median, a lakeside promenade with a stone
// parapet, an embankment wall into the lake, chinars and willows, and lamps.

import * as THREE from 'three';
import { shareUniforms } from '../core/uniforms.js';
import { mat, palette } from './materials.js';
import { mergeStatic } from './mergeStatic.js';
import { M, box, cyl, pyramid, taper } from './landmarks/kit.js';
import { mulberry32 } from '../core/geo.js';

const NAME = /fore\s*shore/i;
const STEP = 3; // metres between cross-sections
const LAKE = 1580.9; // Dal surface (OSM baked level)

// Cross-section, as offsets from the centreline (metres). Positive = lake side.
export const FS = {
  median: 0.9, // half-width of the raised, planted median
  lane: 7.0, // each carriageway (two lanes)
  kerb: 0.3,
  verge: 2.4, // tree verge between road and promenade
  prom: 5.0, // lakeside promenade
  parapet: 0.45,
  walk: 2.6, // land-side footpath
};
FS.road = FS.median + FS.lane; // outer edge of the carriageways
FS.lakeEdge = FS.road + FS.kerb + FS.verge + FS.prom + FS.parapet; // ≈ 16 m
FS.landEdge = FS.road + FS.kerb + FS.walk; // ≈ 10.8 m

export const isForeshore = (name) => NAME.test(name || '');

// Gaussian smoothing. Ends are padded by odd reflection, which keeps a slope running on to the end instead of
// flattening it (a road climbing out of the shore stays climbing).
const pad = (arr, r) => {
  const n = arr.length, out = new Float64Array(n + 2 * r);
  for (let i = 0; i < n + 2 * r; i++) {
    const j = i - r;
    out[i] = j < 0 ? 2 * arr[0] - arr[Math.min(n - 1, -j)] : j >= n ? 2 * arr[n - 1] - arr[Math.max(0, 2 * n - 2 - j)] : arr[j];
  }
  return out;
};
const gauss = (arr, sigma, keepEnds = true) => {
  const n = arr.length, r = Math.ceil(sigma * 2.5), out = new Float64Array(n);
  const w = []; let ws = 0;
  for (let k = -r; k <= r; k++) { w.push(Math.exp(-(k * k) / (2 * sigma * sigma))); ws += w[w.length - 1]; }
  const p = pad(arr, r);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += p[i + r + k] * w[k + r];
    out[i] = s / ws;
  }
  if (keepEnds) { out[0] = arr[0]; out[n - 1] = arr[n - 1]; }
  return out;
};

function resample(pts, step) {
  const out = [pts[0].slice()];
  let carry = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    let t = step - carry;
    while (t <= L) { out.push([ax + ((bx - ax) * t) / L, az + ((bz - az) * t) / L]); t += step; }
    carry = L - (t - step);
  }
  const last = pts[pts.length - 1], pl = out[out.length - 1];
  if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > step * 0.3) out.push(last.slice());
  return out;
}

/** nearest point on a set of segments: returns { d, x, z, dx, dz } (dx, dz = segment direction) */
function nearestOnSegs(segs, x, z) {
  let best = { d: Infinity };
  for (const s of segs) {
    const ex = s[2] - s[0], ez = s[3] - s[1], L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - s[0]) * ex + (z - s[1]) * ez) / L2));
    const px = s[0] + ex * t, pz = s[1] + ez * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) { const L = Math.sqrt(L2); best = { d, x: px, z: pz, dx: ex / L, dz: ez / L }; }
  }
  return best;
}

/**
 * Works out the road's smooth centreline, level profile and lake side, and cuts the near terrain grid down
 * under it. Call before terrain.build(): the terrain mesh, height texture and AO bake then all agree with it.
 */
export function planForeshore(terrain, osm) {
  const ways = osm.roads.filter((r) => isForeshore(r.name)).map((r) => {
    const p = [];
    for (let i = 0; i < r.pts.length; i += 2) p.push([r.pts[i], -r.pts[i + 1]]);
    return { p, bridge: r.bridge };
  }).filter((w) => w.p.length >= 2);
  if (ways.length === 0) return null;

  // ---- chain one carriageway, starting at the end that meets the Boulevard (the eastern one), so the
  // stations run Nishat → Hazratbal. A way continues the chain if it starts near the current end and
  // heads on in the same direction (the opposite carriageway starts close by but runs back).
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const dir = (a, b) => { const L = dist(a, b) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
  let cur = 0;
  ways.forEach((w, i) => { if (w.p[0][0] > ways[cur].p[0][0]) cur = i; });
  const used = new Set(), chain = [];
  while (cur != null) {
    used.add(cur);
    chain.push(cur);
    const wp = ways[cur].p, end = wp[wp.length - 1], hd = dir(wp[wp.length - 2], end);
    let nxt = null, nd = 45;
    ways.forEach((w, i) => {
      if (used.has(i)) return;
      const d = dist(w.p[0], end), wd = dir(w.p[0], w.p[1]);
      if (d < nd && hd[0] * wd[0] + hd[1] * wd[1] > 0.2) { nd = d; nxt = i; }
    });
    cur = nxt;
  }
  const main = [];
  for (const i of chain) for (const p of ways[i].p) { const l = main[main.length - 1]; if (!l || dist(l, p) > 0.5) main.push(p); }
  const otherSegs = [];
  ways.forEach((w, i) => { if (!used.has(i)) for (let k = 0; k + 1 < w.p.length; k++) otherSegs.push([...w.p[k], ...w.p[k + 1]]); });
  const bridgeSegs = [];
  for (const w of ways) if (w.bridge) for (let k = 0; k + 1 < w.p.length; k++) bridgeSegs.push([...w.p[k], ...w.p[k + 1]]);

  // ---- centreline: halfway between the carriageways where both exist, then smoothed
  let line = resample(main, 4).map(([x, z], i, arr) => {
    const a = arr[Math.max(0, i - 1)], b = arr[Math.min(arr.length - 1, i + 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    const o = nearestOnSegs(otherSegs, x, z);
    if (o.d < 32 && Math.abs((o.dx * tx + o.dz * tz) / tl) > 0.75) return [(x + o.x) / 2, (z + o.z) / 2];
    return [x, z];
  });
  for (let pass = 0; pass < 2; pass++) {
    const xs = gauss(line.map((p) => p[0]), 6), zs = gauss(line.map((p) => p[1]), 6);
    line = line.map((_, i) => [xs[i], zs[i]]);
  }
  line = resample(line, STEP);
  const n = line.length;

  // ---- tangents, normals (+n points to the left of the direction of travel)
  const tx = new Float64Array(n), tz = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    tx[i] = (b[0] - a[0]) / L; tz[i] = (b[1] - a[1]) / L;
    if (i > 0) s[i] = s[i - 1] + dist(line[i - 1], line[i]);
  }
  const nx = (i) => tz[i], nz = (i) => -tx[i];

  // ---- which side is the lake: distance to water along each normal, smoothed over ~600 m
  const probe = (i, side) => {
    for (let d = 4; d <= 140; d += 4) if (terrain.isWater(line[i][0] + nx(i) * d * side, line[i][1] + nz(i) * d * side)) return d;
    return 200;
  };
  const dL = new Float64Array(n), dR = new Float64Array(n);
  for (let i = 0; i < n; i++) { dL[i] = probe(i, 1); dR[i] = probe(i, -1); }
  const sideRaw = gauss(Array.from(dL, (v, i) => dR[i] - v), 100, false);
  const lakeSide = new Int8Array(n);
  let prev = sideRaw[0] >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    if (prev > 0 && sideRaw[i] < -20) prev = -1; else if (prev < 0 && sideRaw[i] > 20) prev = 1;
    lakeSide[i] = prev;
  }
  // a single lake side reads best; take the majority unless the road really does swap shores
  const major = lakeSide.reduce((a, v) => a + v, 0) >= 0 ? 1 : -1;
  let flips = 0; for (let i = 1; i < n; i++) if (lakeSide[i] !== lakeSide[i - 1]) flips++;
  if (flips > 2) lakeSide.fill(major);
  // metres from the lake-side deck edge to open water (for the parapet & embankment wall)
  const lakeGap = new Float64Array(n);
  for (let i = 0; i < n; i++) lakeGap[i] = Math.max(0, (lakeSide[i] > 0 ? dL[i] : dR[i]) - FS.lakeEdge);

  // ---- bridges
  const bridge = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (bridgeSegs.length && nearestOnSegs(bridgeSegs, line[i][0], line[i][1]).d < 14) bridge[i] = 1;
  // pad each bridge a little so the abutments sit on dry land
  const bpad = Math.round(9 / STEP);
  const bridge2 = bridge.slice();
  for (let i = 0; i < n; i++) if (bridge[i]) for (let k = -bpad; k <= bpad; k++) if (i + k >= 0 && i + k < n) bridge2[i + k] = 1;

  // ---- level profile: robust (median) then Gaussian smoothing of the ground under the road
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const hs = [];
    for (const o of [-8, -4, 0, 4, 8]) hs.push(terrain.heightAt(line[i][0] + nx(i) * o, line[i][1] + nz(i) * o));
    hs.sort((a, b) => a - b);
    raw[i] = hs[2];
  }
  // SRTM reads the tops of houses and trees along the shore: a long running median throws those out
  const W = Math.round(75 / STEP), med = new Float64Array(n), rp = pad(raw, W);
  for (let i = 0; i < n; i++) {
    const win = Array.from(rp.subarray(i, i + 2 * W + 1)).sort((a, b) => a - b);
    med[i] = win[Math.floor(win.length * 0.5)];
  }
  let y = gauss(med, 40 / STEP, false);
  for (let i = 0; i < n; i++) y[i] = Math.max(y[i], LAKE + (bridge2[i] ? 2.6 : 1.9));
  y = gauss(y, 25 / STEP, false);
  for (let i = 0; i < n; i++) y[i] = Math.max(y[i], LAKE + (bridge2[i] ? 2.4 : 1.7));
  // no grade steeper than 5 %: the mean of the highest and lowest 5 %-limited profiles that bracket
  // it is itself 5 %-limited, and splits the difference between cutting and filling
  const G = 0.05, up = Float64Array.from(y), dn = Float64Array.from(y);
  for (let i = 1; i < n; i++) { const d = G * (s[i] - s[i - 1]); up[i] = Math.max(up[i], up[i - 1] - d); dn[i] = Math.min(dn[i], dn[i - 1] + d); }
  for (let i = n - 2; i >= 0; i--) { const d = G * (s[i + 1] - s[i]); up[i] = Math.max(up[i], up[i + 1] - d); dn[i] = Math.min(dn[i], dn[i + 1] + d); }
  y = gauss(Array.from(up, (v, i) => (v + dn[i]) / 2), 15 / STEP, false);

  // ---- cut the ground down under (and gently either side of) the road
  const grid = terrain.near, cell = grid.cell;
  const hash = new Map(), HC = 40;
  const key = (cx, cz) => cx * 100003 + cz;
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(line[i][0] / HC), Math.floor(line[i][1] / HC));
    let b = hash.get(k); if (!b) hash.set(k, (b = [])); b.push(i);
  }
  const nearest = (x, z, R) => {
    const r = Math.ceil(R / HC), cx = Math.floor(x / HC), cz = Math.floor(z / HC);
    let bi = -1, bd = R * R;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const list = hash.get(key(cx + a, cz + b)); if (!list) continue;
      for (const i of list) { const d = (line[i][0] - x) ** 2 + (line[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    }
    if (bi < 0) return null;
    // signed lateral offset (positive = lake side) and along-track offset from that station
    const ddx = x - line[bi][0], ddz = z - line[bi][1];
    const lat = (ddx * nx(bi) + ddz * nz(bi)) * lakeSide[bi];
    const lon = ddx * tx[bi] + ddz * tz[bi];
    return { i: bi, lat, lon, d: Math.sqrt(bd) };
  };
  // any grid node of a quad the deck touches must sit below the deck: footprint + one cell diagonal
  const reach = Math.max(FS.lakeEdge, FS.landEdge) + cell * 1.45;
  const SLOPE = 0.3, CLEAR = 0.55;
  // over the last 30 m the road settles flush with the street it joins
  const endFade = (i) => 0.25 + 0.75 * Math.min(1, s[i] / 30, (s[n - 1] - s[i]) / 30);
  let cut = 0, maxCut = 0;
  const minC = Math.max(0, Math.floor((Math.min(...line.map((p) => p[0])) - reach - 60 + grid.half) / cell));
  const maxCc = Math.min(grid.size - 1, Math.ceil((Math.max(...line.map((p) => p[0])) + reach + 60 + grid.half) / cell));
  const minR = Math.max(0, Math.floor((Math.min(...line.map((p) => p[1])) - reach - 60 + grid.half) / cell));
  const maxR = Math.min(grid.size - 1, Math.ceil((Math.max(...line.map((p) => p[1])) + reach + 60 + grid.half) / cell));
  for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxCc; c++) {
    const x = -grid.half + c * cell, z = -grid.half + r * cell;
    const q = nearest(x, z, reach + 60);
    if (!q) continue;
    const edge = q.lat > 0 ? FS.lakeEdge : FS.landEdge;
    // beyond either end the cut tapers off along the road too
    const lonEx = q.i === 0 ? Math.max(0, -q.lon) : q.i === n - 1 ? Math.max(0, q.lon) : 0;
    const free = Math.max(0, Math.abs(q.lat) - edge - cell * 1.45) + lonEx;
    let limit = y[q.i] - CLEAR * endFade(q.i) + free * SLOPE;
    // where the embankment wall stands in the lake, the bed under and beyond it stays under water
    // (otherwise the cut land slopes out past the wall as a strip of mud)
    if (q.lat > 0 && lakeGap[q.i] < 6 && (q.lat < FS.lakeEdge || terrain.isWater(x, z))) limit = Math.min(limit, LAKE - 1.0);
    const idx = r * grid.size + c;
    if (grid.h[idx] > limit) { maxCut = Math.max(maxCut, grid.h[idx] - limit); grid.h[idx] = limit; cut++; }
  }
  if (terrain.texNear) terrain.texNear.needsUpdate = true;

  const plan = { line, n, tx, tz, s, y, lakeSide, lakeGap, bridge: bridge2, length: s[n - 1], nearest, endFade, CLEAR, cut, maxCut };
  return plan;
}

// ------------------------------------------------------------------------------------------------ build

// surface zones of the ribbon (one material, coloured per zone in the shader)
const Z = { ASPH: 0, KERB: 1, PAVE: 2, PATH: 3, LAWN: 4, HEDGE: 5, STONE: 6, BANK: 7 };
const CROSS0 = 240, CROSS = 450; // zebra crossings (and lakeside ghats) every 450 m, between two lamps
const crossDist = (sv) => Math.abs(((sv - CROSS0 + CROSS / 2) % CROSS + CROSS) % CROSS - CROSS / 2);

/** Ribbon geometry accumulated per chunk: position, normal, road coords (u, s, crossing ok), zone */
class Ribbon {
  constructor() { this.p = []; this.nr = []; this.rd = []; this.z = []; this.ix = []; }
  vert(x, y, z, n, u, s, c, zone) {
    this.p.push(x, y, z); this.nr.push(n[0], n[1], n[2]); this.rd.push(u, s, c); this.z.push(zone);
    return this.p.length / 3 - 1;
  }
  /** a triangle facing `n` (winding picked from the geometry) */
  tri(a, b, c, n) {
    const P = this.p;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.ix.push(a, b, c); else this.ix.push(a, c, b);
  }
  geometry() {
    if (!this.ix.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nr, 3));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(this.rd, 3));
    g.setAttribute('aZone', new THREE.Float32BufferAttribute(this.z, 1));
    g.setIndex(this.ix);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/**
 * Builds the road from a plan made by planForeshore(). Returns { group, exclusions, glow } for the caller
 * to wire into the landmark exclusions (no houses on the road) and night glow.
 */
export function buildForeshore(app, plan, veg, lights) {
  const { terrain } = app;
  const { line, n, s, y, tx, tz, lakeSide, bridge } = plan;
  const P = palette();
  const hAt = (x, z) => terrain.heightAt(x, z);
  const group = new THREE.Group();
  group.name = 'foreshore';
  const rnd = mulberry32(4711);
  // lamps and trees are handed over only once everything has been built
  const lamps = [], trees = [];

  // frame at station i: L points across the road towards the lake, T along it
  const Lx = (i) => tz[i] * lakeSide[i], Lz = (i) => -tx[i] * lakeSide[i];
  const at = (i, u) => [line[i][0] + Lx(i) * u, line[i][1] + Lz(i) * u];
  const iAt = (sv) => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] < sv) a = m; else b = m; } return sv - s[a] < s[b] - sv ? a : b; };
  const ryAt = (i) => Math.atan2(-Lz(i), Lx(i)); // rotation that turns local +x onto L

  // ---- cross-section profiles: [u, h above the road level, zone of the face that starts here]
  const R = FS.road, K = FS.kerb, Mh = FS.median, LE = FS.landEdge, WE = FS.lakeEdge;
  const PE = R + K + FS.verge, PO = PE + FS.prom; // promenade from PE to PO, parapet from PO to WE
  const CAMBER = 0.08, SLAB = -1.3;
  const middle = (onBridge) => [
    [-(R + K), 0.18, Z.KERB], [-(R + 0.05), 0.18, Z.KERB], [-R, 0, Z.ASPH], [-(Mh + 0.05), CAMBER, Z.KERB], [-Mh, 0.2, Z.KERB],
    [-(Mh - 0.2), 0.2, Z.LAWN], [Mh - 0.2, 0.2, Z.KERB], [Mh, 0.2, Z.KERB], [Mh + 0.05, CAMBER, Z.ASPH], [R, 0, Z.KERB],
    [R + 0.05, 0.18, Z.KERB], [R + K, 0.18, onBridge ? Z.PAVE : Z.LAWN], [PE, 0.18, Z.KERB], [PE, 0.25, Z.PAVE], [PO, 0.25, -1],
  ];
  const MID = middle(false), MIDB = middle(true);
  const bank = (i) => {
    const Y = y[i];
    const [gx, gz] = at(i, -(LE + 2));
    const drop = Y + 0.18 - hAt(gx, gz);
    const bw = Math.min(7, Math.max(0.6, drop * 1.6));
    const [fx, fz] = at(i, -(LE + bw));
    return [[-(LE + bw), hAt(fx, fz) - Y - 0.3, Z.BANK], [-LE, 0.18, Z.PATH]];
  };
  const wallFoot = (i) => {
    if (bridge[i]) return SLAB;
    const [gx, gz] = at(i, WE + 1.5);
    return Math.min(LAKE - 1.4, hAt(gx, gz) - 0.6) - y[i];
  };
  const PROF = {
    main: (i) => [...bank(i), ...MID],
    bridge: () => [[WE, SLAB, Z.STONE], [-(LE + 0.45), SLAB, Z.STONE], [-(LE + 0.45), 1.0, Z.STONE], [-LE, 1.0, Z.STONE], [-LE, 0.18, Z.PATH], ...MIDB],
    parapet: (i) => [[PO, 0.25, Z.STONE], [PO, 1.0, Z.STONE], [WE, 1.0, Z.STONE], [WE, wallFoot(i), -1]],
    ghatEdge: (i) => [[PO, 0.25, Z.STONE], [PO, wallFoot(i), -1]],
    hedge: () => [[-0.45, 0.2, Z.HEDGE], [-0.45, 0.68, Z.HEDGE], [-0.3, 0.85, Z.HEDGE], [0.3, 0.85, Z.HEDGE], [0.45, 0.68, Z.HEDGE], [0.45, 0.2, -1]],
  };

  // ---- where things go
  const ends = (sv, m) => sv < m || sv > plan.length - m;
  const ghats = [];
  for (let c = CROSS0; c < plan.length - 60; c += CROSS) {
    const i = iAt(c);
    let ok = !ends(c, 60);
    for (let k = -3; k <= 3 && ok; k++) { const j = Math.min(n - 1, Math.max(0, i + k)); if (bridge[j] || plan.lakeGap[j] > 2) ok = false; }
    if (ok) ghats.push(c);
  }
  const inGhat = (sv) => ghats.some((c) => Math.abs(sv - c) < 3.2);
  const segMid = (j) => (s[j] + s[j + 1]) / 2;
  /** maximal runs of segments sharing a flag: [[firstStation, lastStation, flag], ...] (neighbours share a station) */
  const runs = (flag) => {
    const out = [];
    let a = 0, f = flag(0);
    for (let j = 1; j < n - 1; j++) { const g = flag(j); if (g !== f) { out.push([a, j, f]); a = j; f = g; } }
    out.push([a, n - 1, f]);
    return out;
  };
  const deckRuns = runs((j) => !!bridge[j] || !!bridge[j + 1]);
  const wallRuns = runs((j) => inGhat(segMid(j)));
  const hedgeRuns = runs((j) => !(bridge[j] || bridge[j + 1] || crossDist(segMid(j)) < 4 || ends(segMid(j), 12)));

  // ---- ribbon, in chunks of ~480 m so each can be culled
  const CH = 160;
  const ribbonMat = roadMaterial();
  const strip = (rb, i0, i1, prof) => {
    if (i1 <= i0) return;
    const profs = []; for (let i = i0; i <= i1; i++) profs.push(prof(i));
    const K2 = profs[0].length;
    for (let k = 0; k + 1 < K2; k++) {
      const zone = profs[0][k][2];
      let prevA = -1, prevB = -1;
      for (let i = i0; i <= i1; i++) {
        const pr = profs[i - i0], [u0, h0] = pr[k], [u1, h1] = pr[k + 1];
        const du = u1 - u0, dh = h1 - h0, L = Math.hypot(du, dh) || 1;
        const nl = -dh / L, nu = du / L;
        const nrm = [Lx(i) * nl, nu, Lz(i) * nl];
        const crossOK = bridge[i] ? 0 : 1;
        const [ax, az] = at(i, u0), [bx, bz] = at(i, u1);
        const va = rb.vert(ax, y[i] + h0, az, nrm, u0, s[i], crossOK, zone);
        const vb = rb.vert(bx, y[i] + h1, bz, nrm, u1, s[i], crossOK, zone);
        if (prevA >= 0) { rb.tri(prevA, va, prevB, nrm); rb.tri(prevB, va, vb, nrm); }
        prevA = va; prevB = vb;
      }
    }
  };
  /** close a profile's end with a face (fan from a point below the middle) */
  const cap = (rb, i, prof, dirSign, bottom) => {
    const pts = prof.map(([u, h]) => [u, h]);
    const nrm = [tx[i] * dirSign, 0, tz[i] * dirSign];
    const umid = (pts[0][0] + pts[pts.length - 1][0]) / 2;
    const hb = bottom ?? Math.min(...pts.map((p) => p[1])) - 0.3;
    const [cx, cz] = at(i, umid);
    const c = rb.vert(cx, y[i] + hb, cz, nrm, umid, s[i], 0, Z.STONE);
    const loop = [[pts[0][0], hb], ...pts, [pts[pts.length - 1][0], hb]];
    const vs = loop.map(([u, h]) => { const [x, z] = at(i, u); return rb.vert(x, y[i] + h, z, nrm, u, s[i], 0, Z.STONE); });
    for (let k = 0; k + 1 < vs.length; k++) rb.tri(c, vs[k], vs[k + 1], nrm);
  };
  for (let c0 = 0; c0 < n - 1; c0 += CH) {
    const c1 = Math.min(n - 1, c0 + CH);
    const rb = new Ribbon();
    const clip = (a, b, fn) => { const i0 = Math.max(a, c0), i1 = Math.min(b, c1); if (i1 > i0) fn(i0, i1); };
    for (const [a, b, isBridge] of deckRuns) clip(a, b, (i0, i1) => strip(rb, i0, i1, isBridge ? PROF.bridge : PROF.main));
    for (const [a, b, isGhat] of wallRuns) clip(a, b, (i0, i1) => strip(rb, i0, i1, isGhat ? PROF.ghatEdge : PROF.parapet));
    for (const [a, b, on] of hedgeRuns) if (on) clip(a, b, (i0, i1) => strip(rb, i0, i1, PROF.hedge));
    // end faces: road ends, parapet openings, hedge gaps, the bridges' land-side parapets
    if (c0 === 0) { cap(rb, 0, PROF.main(0), -1); cap(rb, 0, PROF.parapet(0).slice(1, 3), -1, wallFoot(0)); }
    if (c1 === n - 1) { cap(rb, n - 1, PROF.main(n - 1), 1); cap(rb, n - 1, PROF.parapet(n - 1).slice(1, 3), 1, wallFoot(n - 1)); }
    for (const [a, b, isGhat] of wallRuns) for (const [i, d] of [[a, -1], [b, 1]]) {
      if (i < c0 || i > c1 || i === 0 || i === n - 1) continue;
      if (isGhat) cap(rb, i, PROF.parapet(i).slice(1, 3), -d, wallFoot(i));
    }
    for (const [a, b, on] of hedgeRuns) if (on) for (const [i, d] of [[a, -1], [b, 1]]) if (i >= c0 && i <= c1) cap(rb, i, PROF.hedge(i).slice(1, 5), d, 0.2);
    for (const [a, b, isBridge] of deckRuns) if (isBridge) for (const [i, d] of [[a, -1], [b, 1]]) {
      if (i >= c0 && i <= c1) cap(rb, i, [[-(LE + 0.45), 1.0], [-LE, 1.0]], d, -0.02);
    }
    const g = rb.geometry();
    if (!g) continue;
    const m = new THREE.Mesh(g, ribbonMat);
    m.receiveShadow = true; m.castShadow = false;
    m.matrixAutoUpdate = false;
    m.userData.fsRibbon = true;
    group.add(m);
  }

  // ---- props (merged per material afterwards)
  const props = new THREE.Group();
  const metal = mat({ color: '#202225', roughness: 0.45, metalness: 0.6 });
  const lantern = mat({ color: '#f4e6c6', roughness: 0.35, emissive: '#ffd08a', emissiveIntensity: 0 });
  const place = (geo, material, i, u, h, cast = false, dT = 0, ry = 0) => {
    const [x, z] = at(i, u);
    const m = M(geo, material, x + tx[i] * dT, y[i] + h, z + tz[i] * dT, ryAt(i) + ry, cast);
    props.add(m);
    return m;
  };
  // heritage lamp posts along the promenade (s = 30k + 15), tall twin-arm lamps on the median (30k + 7.5)
  const gBase = cyl(0.2, 0.16, 0.7, 6), gPole = cyl(0.075, 0.06, 3.6, 6), gCollar = cyl(0.12, 0.12, 0.12, 6);
  const gLan = taper(0.3, 0.3, 0.42, 0.42, 0.55), gCap = pyramid(0.56, 0.32), gFin = cyl(0.03, 0.01, 0.3, 4);
  for (let sv = 15; sv < plan.length - 5; sv += 30) {
    const i = iAt(sv), u = PO - 0.45, h = 0.25;
    place(gBase, metal, i, u, h); place(gPole, metal, i, u, h + 0.7); place(gCollar, metal, i, u, h + 2.2);
    place(gCollar, metal, i, u, h + 4.2); place(gLan, lantern, i, u, h + 4.3); place(gCap, metal, i, u, h + 4.85); place(gFin, metal, i, u, h + 5.15);
    const [x, z] = at(i, u);
    lamps.push([x, y[i] + h + 4.6, z, '#ffc477', 0.55]);
  }
  const gMBase = cyl(0.26, 0.22, 0.5, 6), gMPole = cyl(0.11, 0.075, 8.0, 6), gArm = box(6.4, 0.1, 0.1), gHead = box(0.9, 0.16, 0.38);
  for (let sv = 7.5; sv < plan.length - 5; sv += 30) {
    const i = iAt(sv);
    if (bridge[i]) continue;
    place(gMBase, metal, i, 0, 0.2); place(gMPole, metal, i, 0, 0.7);
    place(gArm, metal, i, 0, 8.45);
    for (const sd of [-1, 1]) {
      place(gHead, lantern, i, sd * 3.05, 8.35);
      const [x, z] = at(i, sd * 3.05);
      lamps.push([x, y[i] + 8.3, z, '#ffe0ae', 0.75]);
    }
  }
  // deodar benches facing the lake, between the lamps
  const gSeat = box(0.46, 0.07, 1.8), gBack = box(0.06, 0.42, 1.8), gLeg = box(0.42, 0.45, 0.09);
  for (let sv = 30; sv < plan.length - 20; sv += 60) {
    const i = iAt(sv);
    if (bridge[i] || inGhat(sv)) continue;
    const u = PO - 1.2, h = 0.25;
    for (const d of [-0.75, 0.75]) place(gLeg, P.greyStone, i, u, h, false, d);
    place(gSeat, P.deodar, i, u, h + 0.45);
    place(gBack, P.deodar, i, u - 0.23, h + 0.55);
  }
  // ghats: stone steps down to the water through an opening in the parapet
  for (const c of ghats) {
    const i = iAt(c);
    const top = y[i] + 0.25, foot = LAKE - 1.6, drop = top - (LAKE - 0.25);
    const nSt = Math.max(3, Math.ceil(drop / 0.3)), rise = drop / nSt, run = 0.42;
    for (let k = 0; k < nSt; k++) {
      const h = top - (k + 1) * rise - foot;
      place(box(run, h, 5.6), P.stone, i, PO + (k + 0.5) * run, foot - y[i]);
    }
    for (const d of [-3.0, 3.0]) {
      place(box(nSt * run + 0.45, top + 0.75 - foot, 0.4), P.stone, i, PO + (nSt * run + 0.45) / 2, foot - y[i], false, d);
    }
    // a mooring post for the shikaras
    place(cyl(0.12, 0.1, 1.1, 8), P.wood, i, PO + nSt * run + 0.5, LAKE - 0.3 - y[i], false, 2.2);
  }
  // bridges: piers in the water and an abutment at each end
  for (const [a, b, isBridge] of deckRuns) {
    if (!isBridge) continue;
    const wid = WE + LE + 0.45, uc = (WE - (LE + 0.45)) / 2;
    for (const i of [a, b]) {
      const [x, z] = at(i, uc);
      const g = Math.min(hAt(x, z), y[i] - 2);
      place(box(wid, y[i] - 0.02 - (g - 1.5), 3.0), P.stone, i, uc, g - 1.5 - y[i], true);
    }
    for (let i = a + 3; i < b - 2; i += 4) {
      const [x, z] = at(i, uc);
      if (hAt(x, z) > LAKE + 0.3 && !terrain.isWater(x, z)) continue;
      place(box(wid - 1.5, y[i] + SLAB - (LAKE - 3), 1.3), P.stone, i, uc, LAKE - 3 - y[i], true);
    }
  }
  const mi = mergeStatic(props, { tile: 800 });
  // street furniture is a few pixels from the air: drop it beyond ~2.5 km
  for (const m of [...props.children]) {
    if (!m.isMesh) continue;
    const c = m.geometry.boundingSphere.center.clone();
    m.geometry.translate(-c.x, -c.y, -c.z);
    m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox();
    m.position.set(0, 0, 0); m.updateMatrix();
    const lod = new THREE.LOD();
    lod.position.copy(c);
    lod.addLevel(m, 0);
    lod.addLevel(new THREE.Object3D(), 2600);
    props.remove(m);
    props.add(lod);
  }
  group.add(props);

  // ---- trees: chinars on the lakeside verge, a mixed row behind the land-side footpath
  let nt = 0;
  for (let sv = 12; sv < plan.length - 12; sv += 24) {
    const i = iAt(sv + (rnd() - 0.5) * 3);
    if (bridge[i] || crossDist(s[i]) < 7 || rnd() < 0.12) continue;
    const [x, z] = at(i, R + K + FS.verge / 2);
    trees.push(['chinar', { x, z, s: 0.46 + rnd() * 0.22, y: y[i] + 0.18 }]);
    nt++;
  }
  for (let sv = 8; sv < plan.length - 8; sv += 22) {
    const i = iAt(sv);
    if (bridge[i] || rnd() < 0.25) continue;
    const [x, z] = at(i, -(LE + 4 + rnd() * 3));
    if (terrain.isWater(x, z)) continue;
    const r = rnd();
    trees.push([r < 0.45 ? 'chinar' : r < 0.8 ? 'poplar' : 'willow', { x, z, s: 0.5 + rnd() * 0.3 }]);
    nt++;
  }

  // ---- keep the generic houses and trees off the road
  const inside = (x, z, padLand, padLake) => {
    const q = plan.nearest(x, z, 40);
    if (!q || (q.i === 0 && q.lon < -2) || (q.i === n - 1 && q.lon > 2)) return false;
    return q.lat > -(LE + padLand) && q.lat < WE + padLake;
  };
  // (pushed straight into the tree lists: the keep-out below would otherwise reject the verge chinars)
  for (const [type, t] of trees) veg.points[type].push(t);
  for (const l of lamps) lights.add(l[0], l[1], l[2], l[3], l[4], 0);
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inside(x, z, 1.5, 3));
  const exclusions = [{ x: line[0][0], z: line[0][1], r: 0, test: (x, z) => inside(x, z, 8, 6) }];

  console.info(`[foreshore] ${(plan.length / 1000).toFixed(2)} km, ${group.children.length - 1} ribbon chunks, props ${mi.before} → ${mi.after}, ${ghats.length} ghats, ${nt} trees, ground cut at ${plan.cut} nodes`);
  return { group, exclusions, glow: [{ mat: lantern, k: 1.8 }] };
}

/** One material for the whole ribbon: asphalt with markings, kerbs, flagstones, pavers, lawn, hedge, stone. */
function roadMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  shareUniforms(m, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRoad; attribute float aZone;
        varying vec3 vRoad; varying float vZone; varying vec3 vRW; varying vec3 vRN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRoad = aRoad; vZone = aZone;
        vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoad; varying float vZone; varying vec3 vRW; varying vec3 vRN;
        uniform float uSnowCover; uniform float uWetness; uniform float uNight; uniform vec3 uGrassColor;
        float fsH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float fsN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
          return mix(mix(fsH(i), fsH(i + vec2(1, 0)), w.x), mix(fsH(i + vec2(0, 1)), fsH(i + vec2(1, 1)), w.x), w.y); }
        float fsLine(float x, float c, float hw, float fw) { return 1.0 - smoothstep(hw - fw, hw + fw, abs(x - c)); }
        float fsJoint(vec2 q, vec2 jw) { vec2 f = fract(q); vec2 m = smoothstep(vec2(0.0), jw, f) * smoothstep(vec2(0.0), jw, 1.0 - f); return m.x * m.y; }
        float gFsRough; vec3 gFsEm;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float u = vRoad.x, s = vRoad.y, au = abs(u);
          int zone = int(vZone + 0.5);
          float camD = distance(cameraPosition, vRW);
          float nearF = 1.0 - smoothstep(60.0, 240.0, camD);
          float fu = max(fwidth(u), 1e-4), fs = max(fwidth(s), 1e-4);
          vec2 rp = vec2(s, u);
          float n1 = fsN(rp * 0.23), n2 = fsN(rp * 1.7 + 7.0);
          float up = smoothstep(0.55, 0.9, vRN.y);
          vec3 col; float rough = 0.9, snowK = 1.0, lw = 0.0;
          if (zone == 0) {
            // asphalt: aggregate speckle, repaired patches, polished wheel paths
            col = vec3(0.29, 0.285, 0.275) * (0.88 + 0.2 * n1) * (1.0 + nearF * (fsH(floor(rp * 11.0)) - 0.5) * 0.14);
            lw = exp(-pow((au - 1.85) / 0.45, 2.0)) + exp(-pow((au - 3.55) / 0.45, 2.0)) + exp(-pow((au - 5.25) / 0.45, 2.0)) + exp(-pow((au - 6.95) / 0.45, 2.0));
            col *= 1.0 - 0.07 * lw;
            col *= mix(1.0, 0.84, smoothstep(0.76, 0.8, fsN(rp * vec2(0.05, 0.22) + 3.0)));
            // markings: edge lines, dashed lane line, zebra crossings; faded before they can alias
            float aa = 1.0 - smoothstep(0.08, 0.45, max(fu, fs));
            float edge = max(fsLine(au, 1.15, 0.075, fu), fsLine(au, 7.55, 0.075, fu));
            float cz = abs(mod(s - ${CROSS0.toFixed(1)} + ${(CROSS / 2).toFixed(1)}, ${CROSS.toFixed(1)}) - ${(CROSS / 2).toFixed(1)});
            float dm = mod(s, 9.0);
            float dash = fsLine(au, 4.4, 0.075, fu) * smoothstep(-fs, fs, 3.0 - dm) * smoothstep(-fs, fs, dm) * step(6.0, cz);
            float zebra = (1.0 - smoothstep(2.0 - fs, 2.0 + fs, cz)) * step(1.25, au) * step(au, 7.4)
              * smoothstep(0.25 - fu, 0.25 + fu, abs(fract(u) - 0.5)) * vRoad.z;
            float mark = max(max(edge, dash), zebra) * aa * (0.75 + 0.25 * fsN(rp * vec2(0.5, 3.0)));
            col = mix(col, vec3(0.84, 0.83, 0.78), mark);
            rough = mix(0.86, 0.6, mark);
            // ploughed: snow lies along the kerbs and the median, slush in between, wheel paths clear
            snowK = (0.3 + 0.7 * smoothstep(6.4, 7.9, au) + 0.6 * (1.0 - smoothstep(0.9, 1.6, au))) * (1.0 - 0.35 * lw);
          } else if (zone == 1) {
            // granite kerb blocks; the median kerb is painted black and white
            float blk = floor(s / 1.2);
            col = vec3(0.60, 0.59, 0.56) * (0.9 + 0.16 * fsH(vec2(blk, floor(u))));
            if (au < 1.0) col = mod(blk, 2.0) < 1.0 ? vec3(0.84, 0.83, 0.79) : vec3(0.13, 0.13, 0.14);
            float fb = fract(s / 1.2);
            col *= mix(1.0, 0.65 + 0.35 * smoothstep(0.0, 0.025, min(fb, 1.0 - fb)), nearF);
            rough = 0.8;
          } else if (zone == 2) {
            // lakeside promenade: running-bond flagstones with darker border courses
            vec2 q = vec2(s / 1.2, (u - ${(FS.road + FS.kerb + FS.verge).toFixed(2)}) / 0.6);
            q.x += 0.5 * mod(floor(q.y), 2.0);
            vec2 cell = floor(q);
            float j = fsJoint(q, vec2(0.025, 0.05));
            col = vec3(0.64, 0.60, 0.54) * (0.88 + 0.18 * fsH(cell) + 0.08 * n1);
            float border = clamp(step(u, ${(FS.road + FS.kerb + FS.verge + 0.6).toFixed(2)}) + step(${(FS.road + FS.kerb + FS.verge + FS.prom - 0.6).toFixed(2)}, u), 0.0, 1.0);
            col = mix(col, vec3(0.44, 0.42, 0.39) * (0.9 + 0.2 * fsH(cell)), border);
            col *= mix(1.0, mix(0.62, 1.0, j), nearF);
            rough = 0.82;
            snowK = 1.0 - 0.45 * (1.0 - border);
          } else if (zone == 3) {
            // footpath: two-tone concrete pavers
            vec2 q = vec2(s, u) / 0.5; vec2 cell = floor(q);
            float j = fsJoint(q, vec2(0.05));
            float alt = mod(cell.x + cell.y, 2.0);
            col = mix(vec3(0.58, 0.56, 0.53), vec3(0.55, 0.43, 0.37), alt * 0.6) * (0.9 + 0.15 * fsH(cell));
            col *= mix(1.0, mix(0.7, 1.0, j), nearF);
            rough = 0.85;
          } else if (zone == 4 || zone == 7) {
            // lawn verges and the land-side bank (seasonal grass, as on the terrain)
            vec3 g = pow(uGrassColor, vec3(1.0 / 2.2));
            col = g * (0.8 + 0.3 * n1) * (0.9 + 0.2 * n2);
            if (zone == 7) col = mix(col, vec3(0.40, 0.34, 0.26), 0.2 + 0.35 * fsN(rp * 0.4));
            rough = 0.95;
          } else if (zone == 5) {
            // clipped boxwood hedge on the median
            col = vec3(0.15, 0.21, 0.11) * (0.75 + 0.5 * fsN(vec2(s * 1.3, vRW.y * 3.0 + u * 2.0)));
            rough = 0.95;
          } else {
            // dressed stone: ashlar courses, a lighter coping, damp and mossy at the waterline
            vec2 q = vec2(s / 1.4, vRW.y / 0.5);
            q.x += 0.5 * mod(floor(q.y), 2.0);
            vec2 cell = floor(q);
            float j = fsJoint(q, vec2(0.03, 0.08));
            col = vec3(0.45, 0.42, 0.37) * (0.9 + 0.14 * fsH(cell)) * (0.9 + 0.2 * fsN(rp * 0.3 + vRW.y));
            if (vRN.y > 0.7) col = vec3(0.60, 0.57, 0.50) * (0.9 + 0.12 * fsH(vec2(floor(s / 0.9), 1.0)));
            col *= mix(1.0, mix(0.72, 1.0, j), nearF);
            col = mix(col * vec3(0.5, 0.58, 0.46), col, smoothstep(${(LAKE - 0.5).toFixed(1)}, ${(LAKE + 0.7).toFixed(1)}, vRW.y));
            rough = 0.9;
          }
          // snow, rain
          float sn = clamp(uSnowCover * (zone == 5 ? max(up, 0.65) : up) * snowK * smoothstep(0.2, 0.6, uSnowCover + n2 * 0.35 - 0.1), 0.0, 1.0);
          col = mix(col, vec3(0.9, 0.92, 0.96) * (0.92 + 0.08 * n2), sn);
          float wet = uWetness * (1.0 - sn);
          float puddle = (zone == 0 || zone == 2 || zone == 3) ? smoothstep(0.64, 0.74, fsN(rp * 0.18 + 11.0)) * wet * up : 0.0;
          col *= (1.0 - 0.3 * wet) * (1.0 - 0.25 * puddle);
          rough = mix(mix(rough, zone == 0 ? 0.3 : 0.5, wet), 0.06, puddle);
          gFsRough = rough;
          diffuseColor.rgb = pow(col, vec3(2.2));
          // pools of lamplight at night: promenade lamps (s = 30k + 15) and the median's twin heads (30k + 7.5)
          gFsEm = vec3(0.0);
          float nightK = smoothstep(0.2, 0.75, uNight);
          if (nightK > 0.0) {
            float dp = mod(s, 30.0) - 15.0, ul = u - ${(FS.road + FS.kerb + FS.verge + FS.prom - 0.45).toFixed(2)};
            float pp = exp(-(dp * dp + ul * ul) / 40.0);
            float dq = mod(s + 7.5, 30.0) - 15.0;
            float pm = exp(-(dq * dq) / 70.0 - (au - 3.1) * (au - 3.1) / 12.0) * step(au, 9.0);
            float lit = (pp * 0.9 + pm * 0.8) * nightK * (0.12 + 0.88 * up);
            gFsEm = vec3(1.0, 0.68, 0.38) * lit * (diffuseColor.rgb * 2.0 + 0.012 + wet * 0.05 + puddle * 0.1);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = gFsRough;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gFsEm;`);
  });
  m.customProgramCacheKey = () => 'foreshore-road';
  m.userData.shared = true;
  return m;
}
