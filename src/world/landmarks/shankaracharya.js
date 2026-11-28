// Shankaracharya Temple (Jyeshteshwara) on the summit of Takht-e-Sulaiman, about 300 m above the city.
//
// Frame: u = metres east, v = metres north of the OSM point (way 168163596, the temple terrace). Sources:
//  - H. H. Cole, Illustrations of Ancient Buildings in Kashmir (1869): plan and elevation, annotated on
//    Wikimedia Commons with Cunningham's measurements (1848): a regular octagonal plinth with 21 ft (6.4 m)
//    sides, about 20 ft (6.1 m) high, with a low parapet round its top; the square sanctum with its corners
//    stepped back twice, walls 8 ft thick; a flight of 18 steps, 8 ft wide, rising inside walled sides
//    through the plinth to the sanctum door.
//  - The Kashmir Archive and Esri World Imagery: the temple faces east, and the stair block runs out east
//    from the plinth.
//  - Photographs on Wikimedia Commons (summer view, the east front, the temple under snow): grey stone,
//    heavy round mouldings at the foot of the plinth, the outer stair with steel railings up to the arched
//    doorway, the stone pyramid roof with a pediment on each face, the flagstaff, the stone room with the
//    blue window on the terrace beside it.
//  - About 243 steps lead up from the end of the road (Maharaja Gulab Singh's stair); they follow the DEM here.
import * as THREE from 'three';
import { M, box, cyl, lathe, taper, hipRoof, holedWall, archPts, axisFrame, prism, inPolygon } from './kit.js';
import { mat } from '../materials.js';

const R8 = 8.39;              // corner radius of the plinth (apothem 7.75 m, 15.5 m across the flats)
const AP = R8 * Math.cos(Math.PI / 8);
const PLINTH = 6.1;
const TERRACE = [[-14, -14], [8, -18], [25, -8], [25, 10], [15, 22], [-6, 20], [-16, 8]];
const ROAD_END = [-272, 88];
const STAIR = [ROAD_END, [-180, 62], [-95, 32], [-40, 12], [-16, 4.5]]; // the long stair from the road
const RISE = 0.17;

export function buildShankaracharya({ P, group, by, hAt, veg, lights, dynamic }) {
  const l = by.shankaracharya;
  if (!l) return;
  const F = axisFrame(l.x, l.z, 90);
  const hL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  let lo = Infinity, hi = -Infinity;
  for (let u = -16; u <= 25; u += 2) for (let v = -18; v <= 22; v += 2) {
    if (!inPolygon(TERRACE, u, v)) continue;
    const h = hL(u, v); lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  const T0 = hi + 0.3;
  const root = F.group(T0);
  root.name = 'shankaracharya';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
  const blk = (m, u0, u1, v0, v1, y0, y1, cast = true) => add(box(u1 - u0, y1 - y0, v1 - v0), m, (u0 + u1) / 2, y0, (v0 + v1) / 2, 0, cast);

  const ashlar = mat({ color: '#77736b', roughness: 0.92, detail: 'stone' });
  const ashlarLit = mat({ color: '#77736b', roughness: 0.92, detail: 'stone', emissive: '#ffd49a', emissiveIntensity: 0 });
  const rubble = mat({ color: '#827a6c', roughness: 0.95, detail: 'rubble' });
  const paving = mat({ color: '#8f8a80', roughness: 0.88, detail: 'paving' });
  const dark = mat({ color: '#1b1814', roughness: 0.9, emissive: '#ffb45e', emissiveIntensity: 0 });
  const rail = mat({ color: '#5f7f88', roughness: 0.5, metalness: 0.5 });
  const blue = mat({ color: '#2f6f9a', roughness: 0.6 });
  dynamic.glow.push({ mat: ashlarLit, k: 0.16 }, { mat: dark, k: 0.8 });

  // ------------------------------------------------ the walled terrace on the summit
  add(prism(TERRACE, lo - T0 - 1.2, -0.05), rubble, 0, 0, 0);
  add(prism(TERRACE.map(([u, v]) => [u * 0.995, v * 0.995]), -0.06, 0.02), paving, 0, 0, 0, 0, false);
  const landing = [-16, 4.5];
  for (let i = 0; i < TERRACE.length; i++) {
    const [ua, va] = TERRACE[i], [ub, vb] = TERRACE[(i + 1) % TERRACE.length];
    const len = Math.hypot(ub - ua, vb - va), ry = Math.atan2(vb - va, ub - ua);
    for (let t = 0; t < len; t += 2) {
      const t1 = Math.min(len, t + 2), um = ua + ((ub - ua) * (t + t1)) / (2 * len), vm = va + ((vb - va) * (t + t1)) / (2 * len);
      if (Math.hypot(um - landing[0], vm - landing[1]) < 2.4) continue; // the long stair comes in here
      add(box(t1 - t + 0.05, 0.9, 0.55), rubble, um, 0, vm, ry, false);
    }
  }

  // ------------------------------------------------ the octagonal plinth
  {
    const R = R8, k = 1 / Math.cos(Math.PI / 8);
    const prof = [[0, 0], [R + 0.7 * k, 0], [R + 0.7 * k, 0.5], [R + 0.45 * k, 0.62], [R + 0.62 * k, 0.85], [R + 0.62 * k, 1.1], [R + 0.4 * k, 1.3],
      [R + 0.5 * k, 1.55], [R + 0.25 * k, 1.85], [R, 2.0], [R, PLINTH - 0.45], [R + 0.3 * k, PLINTH - 0.35], [R + 0.3 * k, PLINTH], [0, PLINTH]];
    add(lathe(prof, 8), ashlarLit, 0, 0, 0, Math.PI / 8);
    // parapet round the top, open on the east where the stair arrives
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, side = 2 * R * Math.sin(Math.PI / 8), c = Math.cos(a), s = Math.sin(a), d = AP - 0.3;
      if (i === 0) { for (const sv of [-1, 1]) add(box(side / 2 - 1.3, 0.95, 0.6), ashlar, c * d, PLINTH, sv * (side / 4 + 0.65), a + Math.PI / 2, false); continue; }
      add(box(side + 0.25, 0.95, 0.6), ashlar, c * d, PLINTH, s * d, a + Math.PI / 2, false);
    }
  }
  // ------------------------------------------------ the sanctum: a square with twice-stepped corners, pyramid roof
  {
    const yS = PLINTH, hw = 4.0, A = 9.9, Bm = 8.3, C = 6.7;
    for (const [w, d] of [[A, C], [Bm, Bm], [C, A]]) {
      add(box(w + 0.5, 0.6, d + 0.5), ashlar, 0, yS, 0);
      add(box(w, hw, d), ashlarLit, 0, yS + 0.6, 0);
      add(box(w + 0.45, 0.45, d + 0.45), ashlar, 0, yS + 0.6 + hw, 0, 0, false);
    }
    const yR = yS + 1.05 + hw, hr = 6.6;
    for (const [w, d] of [[A, C], [Bm, Bm], [C, A]]) add(taper(w + 0.2, d + 0.2, 0.7, 0.7, hr), ashlar, 0, yR, 0);
    // a pediment on each face with a trefoil-headed niche; the doorway in the east face
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, g = new THREE.Group(); g.rotation.y = -a; root.add(g); // local +x of g looks east, then south, west, north
      // the gable rises with the roof slope (6.6 m over 4.95 m) so it reads as part of the roof, not a fin
      const tri = prism([[-3.3, 0], [3.3, 0], [0, 3.6]], 0, 1.6).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
      g.add(M(tri, ashlar, A / 2 - 1.3, yR - 0.2, 0));
      g.add(M(prism(archPts(0, 0, 1.3, 1.9, 0.3), 0, 0.12).rotateX(Math.PI / 2).rotateY(Math.PI / 2), dark, A / 2 + 0.31, yR + 0.3, 0, 0, false));
      if (i === 0) {
        g.add(M(holedWall(3.2, 3.5, [archPts(0, 0, 1.5, 3.0, 0.3)], 0.5).rotateY(Math.PI / 2), ashlar, A / 2 + 0.2, yS + 0.6, 0));
        g.add(M(box(0.1, 3.0, 1.5), dark, A / 2 - 0.05, yS + 0.6, 0, 0, false));
      } else g.add(M(prism(archPts(0, 0, 1.3, 2.8, 0.3), 0, 0.1).rotateX(Math.PI / 2).rotateY(Math.PI / 2), dark, A / 2 + 0.01, yS + 1.4, 0, 0, false));
    }
    // amalaka, kalash, the flagstaff with its saffron pennant
    const yT = yR + hr;
    add(cyl(0.85, 0.85, 0.45, 16), ashlar, 0, yT - 0.15, 0);
    add(lathe([[0.5, 0], [0.62, 0.3], [0.45, 0.65], [0.15, 0.8], [0.22, 1.0], [0.02, 1.3]], 12), P.gold, 0, yT + 0.3, 0, 0, false);
    add(cyl(0.05, 0.04, 5.5, 6), P.stone, 0.6, yT - 0.2, 0, 0, false);
    add(new THREE.PlaneGeometry(1.5, 0.8).translate(0.75, 0, 0), P.saffronCloth, 0.6, yT + 4.8, 0, 0.3, false);
    l.labelY = T0; l.labelH = yT + 8;
  }
  // ------------------------------------------------ the stair block on the east face: walled sides, a doorway at the
  // head of the outer flight, the inner flight rising to the plinth top
  {
    const u0 = AP - 0.4, u1 = AP + 9, hwid = 2.75, dW = 2.4;
    for (const s of [-1, 1]) blk(ashlarLit, u0, u1, s * (hwid - 0.55) - 0.55, s * (hwid - 0.55) + 0.55, 0, PLINTH + 0.35);
    add(holedWall(2 * hwid, PLINTH + 0.35, [archPts(0, dW, 1.6, dW + 2.8, 0.3)], 1.0).rotateY(Math.PI / 2), ashlarLit, u1 - 0.5, 0, 0);
    add(box(0.2, 0.45, 2 * hwid + 0.3), ashlar, u1 - 0.5, PLINTH + 0.35, 0, 0, false);
    const n = Math.round((PLINTH - dW) / 0.31), run = (u1 - 1 - u0) / n;
    for (let i = 0; i < n; i++) { const y = dW + ((i + 1) * (PLINTH - dW)) / n, ua = u1 - 1 - (i + 1) * run; blk(ashlar, ua, u1 - 1 - i * run + 0.02, -hwid + 1.1, hwid - 1.1, 0, y, false); }
    blk(ashlar, u0, u0 + 0.5, -hwid + 1.1, hwid - 1.1, 0, PLINTH, false);
    // the outer flight up to the doorway, with steel railings
    const m = Math.round(dW / 0.3), r2 = 0.36;
    for (let i = 0; i < m; i++) blk(ashlar, u1 + i * r2, u1 + (i + 1) * r2, -1.4, 1.4, 0, dW - i * (dW / m), false);
    blk(ashlar, u1, u1 + m * r2, -2.0, -1.4, 0, 0.4, false); blk(ashlar, u1, u1 + m * r2, 1.4, 2.0, 0, 0.4, false);
    const slope = Math.atan2(dW, m * r2), L = Math.hypot(dW, m * r2);
    for (const s of [-1, 1]) {
      add(box(L, 0.06, 0.06).translate(0, 0.95, 0).rotateZ(-slope), rail, u1 + (m * r2) / 2, dW / 2 - 0.05, s * 1.35, 0, false);
      for (let k = 0; k <= 4; k++) add(box(0.05, 1.0, 0.05), rail, u1 + (k / 4) * m * r2, dW - (k / 4) * dW, s * 1.35, 0, false);
    }
    for (const sv of [-3.2, 3.2]) { const [x, z] = F.W(u1 + 1, sv); lights.add(x, T0 + 2.5, z, '#ffd28a', 0.9, 0); }
  }
  // ------------------------------------------------ the stone room on the terrace beside the temple, and the hut
  {
    blk(rubble, 12, 19.5, 9, 15.5, 0, 4.2);
    add(box(1.4, 2.0, 0.15), blue, 15.5, 1.2, 8.95, 0, false);
    add(hipRoof(9.0, 8.0, 1.6), P.tinRed, 15.75, 4.2, 12.25);
    blk(P.whitewash, -12, -7, -13, -8, 0, 2.8);
    add(hipRoof(6.4, 6.4, 1.8), P.tinRed, -9.5, 2.8, -10.5);
  }
  // floodlights round the plinth
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * (Math.PI / 4), [x, z] = F.W(Math.cos(a) * 12, Math.sin(a) * 12); lights.add(x, T0 + 1.2, z, '#ffd28a', 0.9, 0); }

  // ------------------------------------------------ the long stair from the end of the road, following the hill
  const stair = { steps: 0 };
  {
    const pts = [];
    for (let i = 0; i + 1 < STAIR.length; i++) {
      const [ua, va] = STAIR[i], [ub, vb] = STAIR[i + 1], len = Math.hypot(ub - ua, vb - va);
      for (let t = 0; t < len; t += 0.4) pts.push([ua + ((ub - ua) * t) / len, va + ((vb - va) * t) / len]);
    }
    pts.push(STAIR[STAIR.length - 1]);
    const g = pts.map(([u, v]) => hL(u, v) - T0);
    let run = -Infinity; const prof = g.map((h) => (run = Math.max(run, h)));
    const y0 = g[0] + 0.05, yEnd = 0;
    const lvl = prof.map((p, i) => Math.min(yEnd, y0 + Math.ceil((Math.max(p, y0) - y0) / RISE) * RISE));
    lvl[lvl.length - 1] = yEnd;
    // runs of equal level become treads; sides get a low rubble wall
    let a = 0;
    for (let i = 1; i <= pts.length; i++) {
      if (i < pts.length && Math.abs(lvl[i] - lvl[a]) < 1e-6) continue;
      const [ua, va] = pts[a], [ub, vb] = pts[i - 1];
      const [pa, pb] = [pts[Math.max(0, a - 1)], pts[Math.min(pts.length - 1, i)]];
      const len = Math.hypot(ub - ua, vb - va) + 0.42, ry = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
      const um = (ua + ub) / 2, vm = (va + vb) / 2, gmin = Math.min(...g.slice(a, i)) - 0.7;
      add(box(len, lvl[a] - gmin, 2.6), ashlar, um, gmin, vm, ry, false);
      for (const s of [-1, 1]) add(box(len, lvl[a] - gmin + 0.6, 0.35), rubble, um - Math.sin(ry) * s * 1.45, gmin, vm + Math.cos(ry) * s * 1.45, ry, false);
      stair.steps++;
      a = i;
    }
    for (let i = 0; i < pts.length; i += 60) { const [u, v] = pts[i], [x, z] = F.W(u, v + 1.8); lights.add(x, T0 + lvl[i] + 3, z, '#ffcf8a', 0.6, 0); }
    stair.pts = pts.map(([u, v]) => F.W(u, v));
  }

  // chinars and deodars just off the terrace; keep the forest off the terrace and the stair
  for (const [u, v, s, t] of [[-20, -18, 0.6, 'chinar'], [24, -16, 0.55, 'chinar'], [-22, 14, 0.6, 'chinar'], [28, 14, 0.5, 'pine'], [6, -24, 0.6, 'pine'], [-4, 26, 0.6, 'pine']]) {
    const [x, z] = F.W(u, v); veg.points[t].push({ x, z, s });
  }
  const terr = TERRACE.map(([u, v]) => F.W(u * 1.08, v * 1.08));
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(terr, x, z) || stair.pts.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 9));
  console.info('[shankaracharya]', JSON.stringify({ terrace: +T0.toFixed(1), roadEnd: +hL(...ROAD_END).toFixed(1), treads: stair.steps }));
  return { T0 };
}
