// The Boulevard ghats: the stone embankment along the Dal from Dalgate to Nehru Park, its flagged
// promenade, parapet, lamps and benches, and the 21 numbered boat stands (Directorate of Tourism ghats, at
// their OpenStreetMap positions). Each ghat is an opening in the parapet between two piers carrying its
// number board, steps down to the water, a timber landing with the shikara-wallahs' booth, and a fan of
// shikaras moored nose-in to the bank.
//
// The road comes from OSM ("Boulevard Road"); the lake side and the line of the embankment wall come from
// the water mask. As with Foreshore Road, the ground is settled under the promenade (and kept under water
// beyond the wall) before the terrain mesh is built.

import * as THREE from 'three';
import { M, box, cyl, pyramid, taper } from './kit.js';
import { mat } from '../materials.js';
import { toWorld, mulberry32 } from '../../core/geo.js';

export const GHATS = [
  [1, 34.08093, 74.83003], [2, 34.08177, 74.83171], [3, 34.08198, 74.83217], [4, 34.0823, 74.83284], [5, 34.08252, 74.83334],
  [6, 34.08287, 74.83403], [7, 34.08348, 74.83521], [8, 34.08433, 74.83647], [9, 34.08519, 74.83775], [10, 34.08565, 74.83839],
  [11, 34.08664, 74.83985], [12, 34.08737, 74.84091], [13, 34.08804, 74.84192], [14, 34.08911, 74.84398], [15, 34.08947, 74.84508],
  [16, 34.08951, 74.8457], [17, 34.08902, 74.84658], [18, 34.08819, 74.84798], [19, 34.08736, 74.84911], [20, 34.08613, 74.85089],
  [21, 34.08297, 74.85949],
];

const STEP = 3;
const RH = 5.5; // half the carriageway
const GAP = 3.2; // half-width of a ghat opening

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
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
  return out;
}
function gauss(arr, sigma) {
  const n = arr.length, r = Math.ceil(sigma * 2.5), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, ws = 0;
    for (let k = -r; k <= r; k++) {
      const j = Math.min(n - 1, Math.max(0, i + k)), w = Math.exp(-(k * k) / (2 * sigma * sigma));
      s += arr[j] * w; ws += w;
    }
    out[i] = s / ws;
  }
  return out;
}

let PLAN = null;

/** Works out the promenade along the ghats and settles the ground under it; call before terrain.build(). */
export function planBoulevard(terrain, osm) {
  const ways = osm.roads.filter((r) => /^boulevard road$/i.test(r.name)).map((r) => {
    const p = []; for (let i = 0; i < r.pts.length; i += 2) p.push([r.pts[i], -r.pts[i + 1]]); return p;
  }).filter((p) => p.length >= 2);
  if (!ways.length) return null;
  const gw = GHATS.map(([num, la, lo]) => { const w = toWorld(la, lo); return [w.x, w.z]; });
  // start from the way passing closest to ghat 1, then chain the ways that carry on from its end
  const near = (p, q) => Math.min(...p.map((a) => dist(a, q)));
  let cur = ways.reduce((b, w, i) => (near(w, gw[0]) < near(ways[b], gw[0]) ? i : b), 0);
  let main = ways[cur].slice();
  const used = new Set([cur]);
  for (;;) {
    const end = main[main.length - 1];
    const k = ways.findIndex((w, i) => !used.has(i) && dist(w[0], end) < 15);
    if (k < 0) break;
    used.add(k); main = main.concat(ways[k].slice(1));
  }
  // orient so the stations run from ghat 1 onwards
  const at0 = main.reduce((b, p, i) => (dist(p, gw[0]) < dist(main[b], gw[0]) ? i : b), 0);
  const atL = main.reduce((b, p, i) => (dist(p, gw[gw.length - 2]) < dist(main[b], gw[gw.length - 2]) ? i : b), 0);
  if (atL < at0) main.reverse();
  let line = resample(main, 4);
  for (let pass = 0; pass < 2; pass++) {
    const xs = gauss(line.map((p) => p[0]), 4), zs = gauss(line.map((p) => p[1]), 4);
    line = line.map((_, i) => [xs[i], zs[i]]);
  }
  line = resample(line, STEP);
  // crop to the ghats, with 90 m to spare at either end
  const proj = (q) => { let b = 0; for (let i = 1; i < line.length; i++) if (dist(line[i], q) < dist(line[b], q)) b = i; return b; };
  const gi = gw.map(proj).map((i, k) => ({ i, d: dist(line[i], gw[k]) }));
  const ok = gi.filter((g) => g.d < 70).map((g) => g.i);
  const i0 = Math.max(0, Math.min(...ok) - 30), i1 = Math.min(line.length - 1, Math.max(...ok) + 30);
  line = line.slice(i0, i1 + 1);
  const n = line.length;
  const tx = new Float64Array(n), tz = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], L = dist(a, b) || 1;
    tx[i] = (b[0] - a[0]) / L; tz[i] = (b[1] - a[1]) / L;
    if (i) s[i] = s[i - 1] + dist(line[i - 1], line[i]);
  }
  // the lake side: whichever side meets water sooner, on the whole
  const probe = (i, side) => { for (let d = 2; d <= 60; d += 1.5) if (terrain.isWater(line[i][0] + tz[i] * d * side, line[i][1] - tx[i] * d * side)) return d; return Infinity; };
  let vote = 0;
  for (let i = 0; i < n; i += 4) vote += Math.min(60, probe(i, -1)) - Math.min(60, probe(i, 1));
  const side = vote >= 0 ? 1 : -1;
  const Lx = (i) => tz[i] * side, Lz = (i) => -tx[i] * side;
  const dW = Array.from({ length: n }, (_, i) => probe(i, side));
  // the wall stands where the lake comes within ~18 m of the road; short gaps are filled, short runs dropped
  let wall = dW.map((d) => d < RH + 11);
  const fill = (arr, val, minLen) => {
    let a = 0;
    while (a < n) {
      let b = a; while (b < n && arr[b] === arr[a]) b++;
      if (arr[a] === !val && b - a < minLen && a > 0 && b < n) for (let k = a; k < b; k++) arr[k] = val;
      a = b;
    }
  };
  fill(wall, true, Math.round(14 / STEP));
  fill(wall, false, Math.round(20 / STEP));
  const eRaw = dW.map((d) => Math.min(RH + 9.5, Math.max(RH + 3.4, (Number.isFinite(d) ? d : RH + 9.5) + 0.6)));
  const e = gauss(eRaw, 3);
  // deck level: the road edge, a kerb above it, never less than a metre clear of the lake
  const dal = osm.water.find((w) => /^dal/i.test(w.name));
  const WL = (dal?.level ?? 1581.6) + 0.3;
  const yr = Array.from({ length: n }, (_, i) => terrain.heightAt(line[i][0] - Lx(i) * (RH - 1), line[i][1] - Lz(i) * (RH - 1)));
  // (the DEM climbs the hillside behind the road in places: the Boulevard itself stays close to the lake)
  let y = gauss(yr, 8).map((v) => Math.min(WL + 2.3, Math.max(v + 0.18, WL + 1.05)));
  y = gauss(y, 4);

  // settle the ground: under the deck, below it; beyond the wall, under the water
  const g = terrain.near, cell = g.cell, reach = cell * 1.45;
  const xs = line.map((p) => p[0]), zs = line.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - 60 + g.half) / cell)), c1 = Math.min(g.size - 1, Math.ceil((Math.max(...xs) + 60 + g.half) / cell));
  const r0 = Math.max(0, Math.floor((Math.min(...zs) - 60 + g.half) / cell)), r1 = Math.min(g.size - 1, Math.ceil((Math.max(...zs) + 60 + g.half) / cell));
  const nearest = (x, z) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i += 2) { const d = (line[i][0] - x) ** 2 + (line[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let i = Math.max(0, bi - 2); i <= Math.min(n - 1, bi + 2); i++) { const d = (line[i][0] - x) ** 2 + (line[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const dx = x - line[bi][0], dz = z - line[bi][1];
    return { i: bi, u: dx * Lx(bi) + dz * Lz(bi), t: dx * tx[bi] + dz * tz[bi] };
  };
  let cut = 0;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const x = -g.half + c * cell, z = -g.half + r * cell;
    const q = nearest(x, z);
    if (!wall[q.i] || Math.abs(q.t) > STEP * 2) continue;
    const E = e[q.i], Y = y[q.i];
    let lim;
    if (q.u < -reach - RH) continue;
    if (q.u <= E + reach) lim = q.u < 0 ? Y - 0.35 + Math.max(0, -q.u - RH - 2) * 0.3 : Y - 0.35;
    if (q.u > E - 1 && terrain.isWater(x, z)) lim = Math.min(lim ?? Infinity, WL - 1.3);
    if (lim === undefined) continue;
    const i = r * g.size + c;
    if (g.h[i] > lim) { g.h[i] = lim; cut++; }
  }
  if (terrain.texNear) terrain.texNear.needsUpdate = true;
  PLAN = { line, n, tx, tz, s, Lx, Lz, e, y, wall, WL, gw, nearest, cut, bbox: [Math.min(...xs) - 40, Math.max(...xs) + 40, Math.min(...zs) - 40, Math.max(...zs) + 40] };
  return PLAN;
}

/** true on the promenade or the ghat steps (keeps generic houses and trees off them) */
export function onPromenade(x, z, pad = 0) {
  if (!PLAN) return false;
  const B = PLAN.bbox;
  if (x < B[0] || x > B[1] || z < B[2] || z > B[3]) return false;
  const q = PLAN.nearest(x, z);
  if (!PLAN.wall[q.i] || q.i === 0 || q.i === PLAN.n - 1) return false;
  return q.u > RH - 0.5 - pad && q.u < PLAN.e[q.i] + pad;
}

// ------------------------------------------------------------------------------------------ the build

/** ribbon geometry from a cross-section profile at every station: [[u, h], ...] */
function ribbon(P, i0, i1, prof) {
  const pos = [], idx = [];
  const { line, y, Lx, Lz } = P;
  const K = prof(i0).length;
  for (let k = 0; k + 1 < K; k++) {
    let pa = -1, pb = -1;
    for (let i = i0; i <= i1; i++) {
      const pr = prof(i), [u0, h0] = pr[k], [u1, h1] = pr[k + 1];
      const ia = pos.length / 3;
      pos.push(line[i][0] + Lx(i) * u0, y[i] + h0, line[i][1] + Lz(i) * u0, line[i][0] + Lx(i) * u1, y[i] + h1, line[i][1] + Lz(i) * u1);
      if (pa >= 0) idx.push(pa, ia, pb, pb, ia, ia + 1);
      pa = ia; pb = ia + 1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

function signTexture(num) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#1d4f86'; g.fillRect(0, 0, 512, 96);
  g.strokeStyle = '#f2e9d0'; g.lineWidth = 5; g.strokeRect(6, 6, 500, 84);
  g.fillStyle = '#f7f1e1'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 44px Georgia, serif';
  g.fillText(`GHAT No. ${num}`, 256, 42);
  g.font = '18px Georgia, serif';
  g.fillText('SHIKARA STAND · J&K TOURISM', 256, 76);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildGhats(ctx) {
  const { P: PAL, group, by, lights, dynamic, exclusions, veg } = ctx;
  const P = PLAN;
  if (!P) return;
  const { line, n, s, e, y, wall, WL, Lx, Lz, tx, tz } = P;
  const rnd = mulberry32(2109);
  const M2 = {
    flag: mat({ color: '#a59f92', roughness: 0.85, detail: 'paving', side: THREE.DoubleSide }),
    wall: mat({ color: '#8a8273', roughness: 0.92, detail: 'rubble', side: THREE.DoubleSide }),
    coping: mat({ color: '#9d978b', roughness: 0.85, detail: 'stone', side: THREE.DoubleSide }),
    iron: mat({ color: '#1f2224', roughness: 0.45, metalness: 0.6 }),
    lantern: mat({ color: '#f4e6c6', roughness: 0.35, emissive: '#ffd08a', emissiveIntensity: 0 }),
    plank: mat({ color: '#6b4a2e', roughness: 0.8, detail: 'wood' }),
    booth: mat({ color: '#2f6b6a', roughness: 0.7 }),
    boothTrim: mat({ color: '#e8dcc0', roughness: 0.7 }),
    tin: mat({ color: '#7c2f28', roughness: 0.5, metalness: 0.45, detail: 'tin' }),
  };
  dynamic.glow.push({ mat: M2.lantern, k: 1.8 });

  // ghat stations
  const ghats = [];
  for (let k = 0; k < P.gw.length; k++) {
    const q = P.nearest(P.gw[k][0], P.gw[k][1]);
    if (Math.abs(q.u) > 70 || !wall[q.i] || q.i < 3 || q.i > n - 4) continue;
    if (ghats.some((g) => Math.abs(s[g.i] - s[q.i]) < GAP * 2 + 3)) continue;
    ghats.push({ num: GHATS[k][0], i: q.i });
  }
  const inGhat = (sv, pad = 0) => ghats.some((g) => Math.abs(sv - s[g.i]) < GAP + pad);

  // ---- the embankment, in runs of wall, with the parapet broken at every ghat
  const deck = new THREE.Group(); deck.name = 'boulevard-ghats';
  const runs = [];
  for (let i = 0; i < n;) { if (!wall[i]) { i++; continue; } let j = i; while (j + 1 < n && wall[j + 1]) j++; if (j - i >= 3) runs.push([i, j]); i = j + 1; }
  const foot = WL - 1.6;
  const add = (geo, m, cast = false) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; deck.add(o); return o; };
  for (const [a, b] of runs) {
    const CH = 120;
    for (let c0 = a; c0 < b; c0 += CH) {
      const c1 = Math.min(b, c0 + CH);
      // kerb face and flagged deck
      add(ribbon(P, c0, c1, (i) => [[RH + 0.1, foot - y[i] + 0.5], [RH + 0.1, 0], [e[i] - 0.45, 0]]), M2.flag);
      // the lake face of the embankment: coursed rubble down into the water (only to deck level at the ghats)
      add(ribbon(P, c0, c1, (i) => [[e[i], inGhat(s[i]) ? 0 : 0.9], [e[i], foot - y[i]]]), M2.wall, true);
    }
    // the parapet, with openings at the ghats
    const segs = [];
    let st = null;
    for (let i = a; i <= b; i++) {
      const open = inGhat(s[i]);
      if (!open && st === null) st = i;
      if ((open || i === b) && st !== null) { const en = open ? i - 1 : i; if (en - st >= 1) segs.push([st, en]); st = null; }
    }
    for (const [p, q] of segs) {
      add(ribbon(P, p, q, (i) => [[e[i] - 0.45, 0], [e[i] - 0.45, 0.78], [e[i], 0.78]]), M2.coping, true);
      add(ribbon(P, p, q, (i) => [[e[i] - 0.5, 0.78], [e[i] - 0.5, 0.9], [e[i] + 0.06, 0.9]]), M2.coping);
    }
    // where a ghat opens, the deck runs on to the wall's edge
    for (const g of ghats) {
      if (g.i < a || g.i > b) continue;
      let p = g.i, q = g.i;
      while (p > a && inGhat(s[p - 1])) p--;
      while (q < b && inGhat(s[q + 1])) q++;
      add(ribbon(P, p, q, (i) => [[e[i] - 0.46, 0], [e[i], 0]]), M2.flag);
    }
  }

  // ---- props along the promenade
  const props = new THREE.Group();
  const place = (geo, m, i, u, h, cast = false, dT = 0, ry = 0) => {
    const o = M(geo, m, line[i][0] + Lx(i) * u + tx[i] * dT, y[i] + h, line[i][1] + Lz(i) * u + tz[i] * dT, Math.atan2(-Lz(i), Lx(i)) + ry, cast);
    props.add(o); return o;
  };
  const iAt = (sv) => { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] < sv) lo = m; else hi = m; } return sv - s[lo] < s[hi] - sv ? lo : hi; };
  // parapet piers every 3.6 m
  for (let sv = 1.8; sv < s[n - 1]; sv += 3.6) {
    const i = iAt(sv); if (!wall[i] || inGhat(sv, 0.6)) continue;
    place(box(0.62, 1.15, 0.62), M2.coping, i, e[i] - 0.22, 0, true);
  }
  // heritage lamps every 30 m, benches between them facing the lake
  const pole = cyl(0.075, 0.06, 3.8, 6), base = cyl(0.2, 0.16, 0.7, 6), lan = taper(0.3, 0.3, 0.42, 0.42, 0.55), cap = pyramid(0.56, 0.32);
  for (let sv = 15; sv < s[n - 1] - 5; sv += 30) {
    const i = iAt(sv); if (!wall[i] || inGhat(sv, 2.5) || e[i] - RH < 3) continue;
    const u = e[i] - 0.9;
    place(base, M2.iron, i, u, 0); place(pole, M2.iron, i, u, 0.7); place(lan, M2.lantern, i, u, 4.5); place(cap, M2.iron, i, u, 5.05);
    lights.add(line[i][0] + Lx(i) * u, y[i] + 4.8, line[i][1] + Lz(i) * u, '#ffc477', 0.6, 0);
  }
  const seat = box(1.8, 0.07, 0.46), back = box(1.8, 0.42, 0.06), leg = box(0.09, 0.45, 0.42);
  for (let sv = 30; sv < s[n - 1] - 10; sv += 45) {
    const i = iAt(sv); if (!wall[i] || inGhat(sv, 4) || e[i] - RH < 3.6) continue;
    const u = e[i] - 1.6;
    for (const d of [-0.75, 0.75]) place(leg, PAL.greyStone, i, u, 0, false, d, Math.PI / 2);
    place(seat, PAL.deodar, i, u, 0.45, false, 0, Math.PI / 2);
    place(back, PAL.deodar, i, u - 0.23, 0.55, false, 0, Math.PI / 2);
  }

  // ---- the ghats
  const out = [];
  for (const g of ghats) {
    const i = g.i, E = e[i], Y = y[i];
    const fx = Lx(i), fz = Lz(i), ry = Math.atan2(-fz, fx);
    const gp = (u, t = 0) => [line[i][0] + fx * u + tx[i] * t, line[i][1] + fz * u + tz[i] * t];
    // piers and the number board across the opening
    for (const d of [-1, 1]) {
      place(box(0.95, 3.3, 0.95), M2.coping, i, E - 0.4, 0, true, d * (GAP + 0.5));
      place(pyramid(1.2, 0.5), M2.coping, i, E - 0.4, 3.3, false, d * (GAP + 0.5));
      place(new THREE.SphereGeometry(0.26, 10, 8), M2.lantern, i, E - 0.4, 4.05, false, d * (GAP + 0.5));
      const [lx, lz] = gp(E - 0.4, d * (GAP + 0.5));
      lights.add(lx, Y + 4.05, lz, '#ffd49a', 0.75, 0);
    }
    const tex = signTexture(g.num);
    const sign = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 });
    dynamic.glow.push({ mat: sign, k: 0.35 });
    for (const face of [0, Math.PI]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(GAP * 2 + 0.2, (GAP * 2 + 0.2) / 5.33), sign);
      const [sx, sz] = gp(E - 0.4 + (face ? 0.07 : -0.07));
      pl.position.set(sx, Y + 3.0, sz);
      pl.rotation.y = ry + Math.PI / 2 + face + Math.PI;
      pl.userData.dynamic = true;
      group.add(pl);
    }
    place(box(0.12, 1.3, GAP * 2 + 0.5), M2.iron, i, E - 0.4, 2.35);
    // steps down to the water
    const drop = Y - (WL + 0.12), nSt = Math.max(2, Math.ceil(drop / 0.26)), rise = drop / nSt, run = 0.4;
    for (let k = 0; k < nSt; k++) place(box(run, Y - k * rise - rise - foot, GAP * 2 - 0.4), M2.coping, i, E + (k + 0.5) * run, foot - Y, false);
    for (const d of [-1, 1]) place(box(nSt * run + 0.2, Y + 0.5 - foot, 0.45), M2.wall, i, E + (nSt * run) / 2, foot - Y, true, d * (GAP - 0.05));
    // a timber landing beyond the steps, the booth on it
    const L0 = E + nSt * run, LW = 4.2, side = rnd() < 0.5 ? -1 : 1;
    const ly = WL + 0.32 - Y;
    place(box(LW, 0.22, 9), M2.plank, i, L0 + LW / 2, ly - 0.22, false, side * 2.2);
    for (const [pu, pt] of [[0.3, -2.3], [LW - 0.3, -2.3], [0.3, 6.7], [LW - 0.3, 6.7]]) place(cyl(0.13, 0.13, 2.6, 6), PAL.wood, i, L0 + pu, ly - 2.4, false, side * pt);
    {
      const bu = L0 + LW / 2, bt = side * 4.6;
      place(box(2.2, 2.3, 2.4), M2.booth, i, bu, ly, true, bt);
      place(box(2.35, 0.25, 2.55), M2.boothTrim, i, bu, ly + 2.3, false, bt);
      place(pyramid(3.3, 1.0), M2.tin, i, bu, ly + 2.55, true, bt);
      place(box(0.05, 0.9, 1.4), PAL.glass, i, bu - 1.11, ly + 1.1, false, bt);
    }
    // shikaras moored nose-in, side by side beyond the landing, a few more on the other side of the steps
    const moor = [];
    const head = Math.atan2(fz, fx);
    const spot = (u, t) => { const [x, z] = gp(u, t); moor.push({ x, z, heading: head + (rnd() - 0.5) * 0.08 }); };
    const nA = 5 + Math.floor(rnd() * 4);
    for (let k = 0; k < nA; k++) spot(E + 4.6 + rnd() * 0.4, side * (9.6 + k * 1.65));
    for (let k = 0; k < 3; k++) spot(E + 4.5 + rnd() * 0.4, -side * (GAP + 1.4 + k * 1.65));
    for (const t of [9, 9 + nA * 1.65]) place(cyl(0.11, 0.09, 2.8, 6), PAL.wood, i, E + 8.6, WL - 1.9 - Y, false, side * t);
    const [gx, gz] = gp(E - 1);
    out.push({ num: g.num, x: gx, z: gz, ry: Math.atan2(fx, fz), y: Y, moor });
  }

  // street furniture & ghats merge per material; the boards stay their own meshes
  group.add(deck);
  group.add(props);
  dynamic.ghats = out;
  // the label sits over the middle of the run of ghats
  const l = by.ghats;
  if (l) { const mid = ghats[Math.floor(ghats.length / 2)]; if (mid) { const [x, z] = [line[mid.i][0], line[mid.i][1]]; l.x = x; l.z = z; l.labelY = y[mid.i]; l.labelH = 22; } }
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => onPromenade(x, z, 3) });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => onPromenade(x, z, 0.5) && ghats.some((g) => { const q = P.nearest(x, z); return Math.abs(s[q.i] - s[g.i]) < 12; }));
  console.info(`[ghats] ${ghats.length} ghats on ${(s[n - 1] / 1000).toFixed(2)} km of embankment (${runs.length} runs), ground settled at ${P.cut} nodes`);
}
