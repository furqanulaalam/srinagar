// Hazratbal Shrine (Dargah Sharif) on the north-western shore of the Dal.
//
// Laid out in its own frame: u = metres along 71° (from the back of the shrine out towards the lake), v = metres
// to the left of that (along the building, towards the NNW). Origin: the OSM point of way 517005631.
// Sources:
//  - OpenStreetMap (ODbL): the shrine (way 517005631) and its dome (648175643), the shrine grounds (517034329),
//    the lawns round it (1462495779…784), the open prayer ground and tent roof north of the hall
//    (1462495785/786), the gate (1463041791) and the two piers on the lake (388633650/653).
//  - Esri World Imagery, resampled into the same frame: the dome block standing forward of the wings, the white
//    flat roofs of the wings, the grid of tent cones north of the hall.
//  - Photographs on Wikimedia Commons (front view and back view across the lawns, the side view from the north
//    courtyard, the corner kiosk): a long single-storey hall of tall pointed arches filled with marble jaali,
//    the dome on a square upper storey and an octagonal drum of arched jaali windows, a calligraphy band and a
//    gilded finial, small domed kiosks (chhatris) at the corners, and the single minaret behind the dome at its
//    south-west corner, about as tall as the finial plus a gallery.
// The present building was completed in the late 1970s; heights are read off the photographs (the dome is
// 15 m across in OSM) and are approximate.
import * as THREE from 'three';
import { M, box, cyl, dome, lathe, holedWall, arches, archPts, axisFrame, prism, groundRange, inPolygon, nearPolygon } from './kit.js';
import { mat } from '../materials.js';

const BRG = 71;
const HALL = { u0: -17.5, u1: 5.5, v0: -47, v1: 54, h: 9.5 };   // the long hall, both wings
const BLOCK = { u0: -21, u1: 6, v0: -21, v1: 15 };              // the dome block, a little proud of the wings
const DOME = { u: -7.5, v: -3 };                                  // centre of the dome
const MINARET = { u: -21, v: -21 };
const SITE = [[-292, 115], [-282, 130], [-267, 127], [-117, 108], [-64, 103], [-10, 102], [29, 102], [88, 97], [77, -81], [-15, -72], [-105, -65], [-109, -23], [-132, -19], [-137, -111], [-302, -109], [-292, 109]];
const LAWNS = [
  [[-110, 27.7], [-25.7, 24], [-24.2, -15.5], [-110.9, -12.5]],
  [[-105.6, 101.7], [-30.6, 96.5], [-31.1, 56.1], [-20.3, 54.3], [-20.4, 36.4], [-107.2, 40.7]],
  [[-104, -23], [-24, -27], [-22, -48], [-3, -52], [-4, -67], [-102, -61]],
  [[27, 92], [74, 88], [73, 29], [40, 33], [23, 34], [25, 62]],
  [[35.2, 20.5], [73.3, 17.5], [69.5, -21], [33.8, -17.9]],
  [[34.6, -32], [66.9, -34.7], [67, -70.1], [12.5, -65.9], [14.4, -30.6]],
];
const PIERS = [[101, 126, 108], [91, 117, -86]]; // u from, u to, v

let PLAN = null;
const LAKE_EDGE = 74; // the lawns and walks end here; the promenade below runs out to the water
/**
 * The DEM puts the grounds on 6 m of bumps and drops 9 m into the lake over the last 40 m. Before the
 * terrain is built, settle the near grid under the grounds and the lake front to one level, banking the ground
 * outside back to the DEM; an embankment wall carries the promenade down to the water.
 */
export function planHazratbal(terrain, osm) {
  const o = osm.landmarks?.['Dargah Hazratbal'];
  if (!o) return null;
  const dal = osm.water.find((w) => /^dal/i.test(w.name))?.level ?? 1582;
  const F = axisFrame(o.xy[0], -o.xy[1], BRG);
  const Y0 = Math.max(dal + 3.4, 1586), Yp = Y0;
  // the water's edge along the front, every 5 m of v
  const shoreAt = {};
  for (let v = -100; v <= 125; v += 5) {
    shoreAt[v] = 100;
    for (let u = 50; u < 150; u += 1) { const [x, z] = F.W(u, v); if (terrain.isWater(x, z)) { shoreAt[v] = u - 1; break; } }
  }
  const shore = Math.max(...Object.values(shoreAt));
  const g = terrain.near, cell = g.cell, R = 260, b = (BRG * Math.PI) / 180;
  const ax = Math.sin(b), az = -Math.cos(b), lx = -Math.cos(b), lz = -Math.sin(b);
  const c0 = Math.floor((F.x0 - R + g.half) / cell), c1 = Math.ceil((F.x0 + R + g.half) / cell);
  const r0 = Math.floor((F.z0 - R + g.half) / cell), r1 = Math.ceil((F.z0 + R + g.half) / cell);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (c < 0 || r < 0 || c >= g.size || r >= g.size) continue;
    const x = -g.half + c * cell, z = -g.half + r * cell, dx = x - F.x0, dz = z - F.z0;
    const u = dx * ax + dz * az, v = dx * lx + dz * lz;
    if (terrain.isWater(x, z)) continue;
    const i = r * g.size + c;
    const lvl = Y0;
    const d = Math.hypot(Math.max(-120 - u, 0, u - (shore + 6)), Math.max(-100 - v, v - 125, 0));
    g.h[i] = d === 0 ? lvl - 0.15 : g.h[i] + (lvl - 0.15 - g.h[i]) * Math.max(0, 1 - d / 70);
  }
  PLAN = { Y0, Yp, shoreAt, dal };
  return PLAN;
}

/** marble jaali: a lattice of small hexagonal holes, dark behind, fading to its mean from afar */
function jaaliMaterial() {
  return mat({ color: '#e9e5dc', roughness: 0.5, emissive: '#ffe7bf', emissiveIntensity: 0, detail: 'marble' }, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      {
        vec3 an = abs(vDN);
        vec2 p = (an.x > an.z ? vDW.zy : vDW.xy) * 4.2;
        vec2 r = vec2(1.0, 1.732), h = r * 0.5;
        vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        float hole = 1.0 - smoothstep(0.26, 0.34, length(g));
        float fade = 1.0 - smoothstep(25.0, 90.0, distance(cameraPosition, vDW));
        diffuseColor.rgb *= 1.0 - mix(0.5, 0.85, fade) * mix(0.62, hole, fade);
      }`);
  });
}

export function buildHazratbal({ P, group, by, hAt, isWater, veg, lights, dynamic, exclusions }) {
  const l = by.hazratbal;
  if (!l) return;
  const F = axisFrame(l.x, l.z, BRG);
  const hL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  // floor level: clear of the ground everywhere under the hall (the ground was settled by planHazratbal)
  let lo = Infinity, hi = -Infinity;
  for (let u = -22; u <= 32; u += 6) for (let v = -48; v <= 100; v += 6) { const h = hL(u, v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const Y = hi + 0.35;
  const Yp = (PLAN?.Yp ?? lo) - Y; // the promenade, relative to the floor
  const root = F.group(Y);
  root.name = 'hazratbal';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
  const blk = (m, u0, u1, v0, v1, y0, y1, cast = true) => add(box(u1 - u0, y1 - y0, v1 - v0), m, (u0 + u1) / 2, y0, (v0 + v1) / 2, 0, cast);

  const marble = P.marbleGlow;
  const jaali = jaaliMaterial();
  const trim = mat({ color: '#d9d3c6', roughness: 0.45, detail: 'marble' });
  const band = mat({ color: '#1f3b2e', roughness: 0.5, emissive: '#d9c48a', emissiveIntensity: 0 }); // calligraphy band
  const lawn = mat({ color: '#5b7f38', roughness: 0.95, detail: 'turf' });
  const paving = mat({ color: '#a29c90', roughness: 0.85, detail: 'paving' });
  const tent = mat({ color: '#f1efe9', roughness: 0.7, side: THREE.DoubleSide, emissive: '#fff3dc', emissiveIntensity: 0 });
  const steel = mat({ color: '#9a9c9c', roughness: 0.5, metalness: 0.6 });
  dynamic.glow.push({ mat: marble, k: 0.55 }, { mat: jaali, k: 0.9 }, { mat: band, k: 0.4 }, { mat: tent, k: 0.25 });

  // ------------------------------------------------ grounds: paving round the shrine, lawns, the lake front
  const base = Y - lo + 1.5, E = LAKE_EDGE;
  blk(paving, -34, E, -78, 104, -base, 0, false);
  for (const poly of LAWNS) add(prism(poly, -base, 0.12), lawn, 0, 0, 0, 0, false);
  // the lake front: a stepped bank down to the promenade, the promenade out to the parapet on the water,
  // steps down to the two piers
  // the mapped shore is ragged: take the nearest water within 10 m either side, then ease it
  const rawShore = (v) => { const k = Math.max(-100, Math.min(125, Math.round(v / 5) * 5)); return PLAN?.shoreAt?.[k] ?? 96; };
  const shoreAt = (v) => { let m = Infinity; for (let d = -10; d <= 10; d += 5) m = Math.min(m, rawShore(v + d)); return m; };
  const nb = 0, yW = (PLAN?.dal ?? lo - 1.5) - Y; // the Dal, relative to the floor
  blk(P.stone, E - 0.3, E + 0.3, -95, 118, Yp - 1, Yp + 0.35, false); // kerb between the lawns and the promenade
  for (let v = -95; v < 118; v += 5) {
    const sh = Math.max(E + nb * 0.4 + 4, Math.min(shoreAt(v), shoreAt(v + 5)));
    blk(paving, E + nb * 0.4, sh + 1, v, v + 5, yW - 1.5, Yp + 0.05, false);
    if (!PIERS.some(([, , pv]) => Math.abs(v + 2.5 - pv) < 4)) blk(P.stone, sh + 0.4, sh + 1.2, v, v + 5, yW - 1.5, Yp + 0.8); // parapet along the water
  }
  for (const [ua, ub, v] of PIERS) {
    const shore = Math.min(shoreAt(v - 3), shoreAt(v + 3));
    const ns = Math.max(1, Math.round((Yp - yW) / 0.3));
    for (let i = 0; i < ns; i++) blk(P.stone, shore + 1.2 + i * 0.4, shore + 1.6 + i * 0.4, v - 3, v + 3, yW - 2, Yp - ((i + 1) * (Yp - yW)) / ns, false);
    const u0 = shore + 1.2 + ns * 0.4;
    blk(P.woodLight, u0, Math.max(ub, u0 + 12), v - 3.5, v + 3.5, yW + 0.35, yW + 0.6);
    for (let u = u0 + 1; u < Math.max(ub, u0 + 12); u += 4) for (const s of [-1, 1]) blk(P.wood, u - 0.15, u + 0.15, v + s * 3.3 - 0.15, v + s * 3.3 + 0.15, yW - 3, yW + 0.35);
  }

  // ------------------------------------------------ the hall: tall jaali arches on both long faces
  const H = HALL.h, D = 0.9;
  // an arcade on a face at u (s = +1 looks east, -1 west), centred on vc
  const arcadeFace = (len, u, vc, s, n) => {
    const bay = len / n, g = new THREE.Group();
    g.position.set(u - s * (D / 2), 0, -vc); g.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; root.add(g);
    g.add(M(holedWall(len, H, arches(len, n, 0.7, bay * 0.72, H * 0.84), D), marble, 0, 0, 0));
    g.add(M(box(len - 0.3, H * 0.86, 0.15), jaali, 0, 0.1, -0.3, 0, false));
    for (let i = 0; i <= n; i++) g.add(M(box(0.45, H - 0.2, 0.2), trim, -len / 2 + i * bay, 0, D / 2 + 0.05, 0, false));
    g.add(M(box(len + 0.6, 0.35, D + 0.7), trim, 0, H - 0.1, 0.2, 0, false)); // cornice
    g.add(M(box(len, 0.9, 0.35), marble, 0, H + 0.2, D / 2 - 0.2, 0, false)); // parapet
  };
  const endFace = (v, s) => { // a gable end of the hall, s = +1 at the north end
    const len = HALL.u1 - HALL.u0, g = new THREE.Group();
    g.position.set((HALL.u0 + HALL.u1) / 2, 0, -(v - s * D / 2)); g.rotation.y = s > 0 ? Math.PI : 0; root.add(g);
    g.add(M(holedWall(len, H, arches(len, 4, 0.7, 4.0, H * 0.82), D), marble, 0, 0, 0));
    g.add(M(box(len - 0.3, H * 0.84, 0.15), jaali, 0, 0.1, -0.3, 0, false));
    g.add(M(box(len + 0.6, 0.35, D + 0.7), trim, 0, H - 0.1, 0.2, 0, false));
    g.add(M(box(len, 0.9, 0.35), marble, 0, H + 0.2, D / 2 - 0.2, 0, false));
  };
  for (const [v0, v1] of [[HALL.v0, BLOCK.v0], [BLOCK.v1, HALL.v1]]) {
    const len = v1 - v0, n = Math.max(2, Math.round(len / 4.6));
    // the body stands back from the arcades so the jaali behind each arch shows
    blk(marble, HALL.u0 + 1.2, HALL.u1 - 1.2, Math.max(v0, HALL.v0 + 1.2), Math.min(v1, HALL.v1 - 1.2), 0, H - 0.25);
    blk(P.whitewash, HALL.u0 + 0.3, HALL.u1 - 0.3, v0, v1, H - 0.3, H, false); // white flat roof
    arcadeFace(len, HALL.u1, (v0 + v1) / 2, 1, n);
    arcadeFace(len, HALL.u0, (v0 + v1) / 2, -1, n);
  }
  endFace(HALL.v1, 1); endFace(HALL.v0, -1);

  // ------------------------------------------------ the dome block: the hall front carried up a storey
  {
    const { u0, u1, v0, v1 } = BLOCK, len = v1 - v0, n = 7;
    blk(marble, u0 + 1.2, u1 - 1.2, v0 + 1.2, v1 - 1.2, 0, H - 0.25);
    blk(P.whitewash, u0 + 0.3, u1 - 0.3, v0, v1, H - 0.3, H, false);
    arcadeFace(len, u1, (v0 + v1) / 2, 1, n);
    arcadeFace(len, u0, (v0 + v1) / 2, -1, n);
    for (const [v, s] of [[v1, 1], [v0, -1]]) {
      const w = u1 - u0, g = new THREE.Group();
      g.position.set((u0 + u1) / 2, 0, -(v - s * D / 2)); g.rotation.y = s > 0 ? Math.PI : 0; root.add(g);
      g.add(M(holedWall(w, H, arches(w, 5, 0.7, 3.8, H * 0.82), D), marble, 0, 0, 0));
      g.add(M(box(w - 0.3, H * 0.84, 0.15), jaali, 0, 0.1, -0.3, 0, false));
      g.add(M(box(w + 0.6, 0.35, D + 0.7), trim, 0, H - 0.1, 0.2, 0, false));
      g.add(M(box(w, 0.9, 0.35), marble, 0, H + 0.2, D / 2 - 0.2, 0, false));
    }
    // a taller entrance arch in the middle of the lake front
    add(holedWall(9, H + 3.2, [archPts(0, 0, 5.4, H + 1.4, 0.18)], 1.6), marble, u1 + 0.8, 0, (v0 + v1) / 2, Math.PI / 2);
    add(box(5.2, H + 1.3, 0.2), jaali, u1 - 0.2, 0, (v0 + v1) / 2, Math.PI / 2, false);
    add(box(9.6, 0.4, 2.2), trim, u1 + 0.8, H + 3.2, (v0 + v1) / 2, Math.PI / 2, false);
  }
  // the square upper storey under the drum, corners cut, two jaali arches a face
  const Y2 = H, Y3 = H + 3.6, S2 = 21;
  {
    const g = new THREE.Group(); g.position.set(DOME.u, 0, -DOME.v); root.add(g);
    const c = 2.2, hs = S2 / 2;
    const oct = [[-hs + c, -hs], [hs - c, -hs], [hs, -hs + c], [hs, hs - c], [hs - c, hs], [-hs + c, hs], [-hs, hs - c], [-hs, -hs + c]];
    g.add(M(prism(oct, Y2, Y3), marble, 0, 0, 0));
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group(); f.rotation.y = (k * Math.PI) / 2; g.add(f);
      for (const x of [-3.4, 3.4]) {
        f.add(M(holedWall(4.4, Y3 - Y2 - 0.6, [archPts(0, 0.3, 2.6, Y3 - Y2 - 1.2, 0.18)], 0.3), trim, x, Y2 + 0.3, hs + 0.15, 0, false));
        f.add(M(box(2.5, Y3 - Y2 - 1.4, 0.1), jaali, x, Y2 + 0.4, hs + 0.02, 0, false));
      }
      f.add(M(box(S2 - 2 * c + 0.4, 0.4, 0.8), trim, 0, Y3 - 0.2, hs + 0.2, 0, false));
    }
    g.add(M(prism(oct.map(([x, z]) => [x * 1.04, z * 1.04]), Y3 - 0.1, Y3 + 0.35), trim, 0, 0, 0, 0, false));
    // kiosks on the cut corners
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, r = hs * Math.SQRT2 - c * 0.9; chhatri(g, Math.cos(a) * r, Y3 + 0.35, Math.sin(a) * r, 1.0); }
    // the octagonal drum with arched jaali windows, cornice, calligraphy band
    const R8 = 8.2, Hd = 4.5, yd = Y3 + 0.35;
    g.add(M(cyl(R8, R8, Hd, 8), marble, 0, yd, 0, Math.PI / 8));
    const ap = R8 * Math.cos(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, f = new THREE.Group(); f.rotation.y = a; g.add(f);
      for (const x of [-1.55, 1.55]) {
        f.add(M(holedWall(2.9, Hd - 0.8, [archPts(0, 0.2, 2.0, Hd - 1.15, 0.18)], 0.25), trim, x, yd + 0.4, ap + 0.1, 0, false));
        f.add(M(box(2.0, Hd - 1.4, 0.1), jaali, x, yd + 0.5, ap + 0.02, 0, false));
      }
    }
    g.add(M(cyl(R8 + 0.5, R8 + 0.5, 0.45, 8), trim, 0, yd + Hd, 0, Math.PI / 8, false));
    g.add(M(cyl(7.75, 7.75, 1.1, 40), band, 0, yd + Hd + 0.45, 0, 0, false));
    g.add(M(cyl(7.95, 7.95, 0.25, 40), trim, 0, yd + Hd + 1.5, 0, 0, false));
    // scalloped cresting round the foot of the dome
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; g.add(M(box(0.55, 0.55, 0.18), trim, Math.cos(a) * 7.95, yd + Hd + 1.7, Math.sin(a) * 7.95, Math.PI / 2 - a, false)); }
    // the dome: a full Mughal bulb, widest a little above its foot
    const yb = yd + Hd + 1.6;
    const prof = [[7.5, 0], [7.85, 1.1], [8.05, 2.6], [7.95, 4.1], [7.5, 5.7], [6.7, 7.2], [5.4, 8.6], [3.7, 9.8], [2.0, 10.6], [0.8, 11.0], [0.3, 11.1], [0, 11.12]];
    g.add(M(lathe(prof.map(([r, y]) => [r, y * 1.15]), 48), marble, 0, yb, 0));
    // gilded finial: lotus cap, stacked balls, a spike
    const yt = yb + 11.1 * 1.15;
    g.add(M(lathe([[1.3, 0], [1.0, 0.35], [0.45, 0.6], [0.2, 0.7]], 16), P.gold, 0, yt - 0.15, 0, 0, false));
    for (const [r, y] of [[0.42, 1.0], [0.32, 1.75], [0.24, 2.35]]) g.add(M(new THREE.SphereGeometry(r, 14, 10), P.gold, 0, yt + y, 0, 0, false));
    g.add(M(cyl(0.12, 0.02, 2.2, 6), P.gold, 0, yt + 2.5, 0, 0, false));
    l.labelY = Y; l.labelH = yt + 6;
    dynamic.glow.push({ mat: trim, k: 0.35 });
    const [fx, fz] = F.W(DOME.u + 22, DOME.v);
    lights.add(fx, Y + yb + 2, fz, '#e9fff0', 1.0, 0);
  }

  // ------------------------------------------------ the minaret at the south-west corner of the dome block
  {
    const g = new THREE.Group(); g.position.set(MINARET.u, 0, -MINARET.v); root.add(g);
    g.add(M(box(4.6, H + 1.2, 4.6), marble, 0, 0, 0));
    g.add(M(box(5.0, 0.4, 5.0), trim, 0, H + 1.2, 0, 0, false));
    const y0 = H + 1.6;
    g.add(M(cyl(1.75, 1.6, 15.5, 8), marble, 0, y0, 0, Math.PI / 8));
    for (const y of [y0 + 5, y0 + 10.5]) g.add(M(cyl(1.85, 1.85, 0.3, 8), trim, 0, y, 0, Math.PI / 8, false));
    // carved gallery on corbels
    const yg = y0 + 15.5;
    g.add(M(lathe([[1.6, 0], [2.0, 0.5], [2.45, 1.0], [2.5, 1.25]], 16), trim, 0, yg - 1.25, 0, 0, false));
    g.add(M(cyl(2.5, 2.5, 0.3, 16), trim, 0, yg, 0, 0, false));
    g.add(M(cyl(2.45, 2.45, 0.9, 16, true), jaali, 0, yg + 0.3, 0, 0, false));
    g.add(M(cyl(1.35, 1.3, 5.2, 8), marble, 0, yg + 0.3, 0, Math.PI / 8));
    chhatri(g, 0, yg + 5.5, 0, 1.25);
  }
  // kiosks on the corners of the hall roof
  for (const [u, v] of [[HALL.u0, HALL.v0], [HALL.u1, HALL.v0], [HALL.u0, HALL.v1], [HALL.u1, HALL.v1], [BLOCK.u1, BLOCK.v0], [BLOCK.u1, BLOCK.v1]]) {
    const g = new THREE.Group(); g.position.set(u - Math.sign(u + 6) * 1.2, H + 0.2, -(v - Math.sign(v) * 1.2)); root.add(g);
    chhatri(g, 0, 0, 0, 0.95);
  }

  /** small domed kiosk: four posts with cusped arches between, jaali rail, broad slab, a little dome */
  function chhatri(g, x, y, z, k) {
    const s = 2.3 * k, h = 2.3 * k, c = new THREE.Group(); c.position.set(x, y, z); g.add(c);
    c.add(M(box(s + 0.5 * k, 0.3 * k, s + 0.5 * k), trim, 0, 0, 0, 0, false));
    for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.add(M(box(0.32 * k, h, 0.32 * k), marble, (px * s) / 2, 0.3 * k, (pz * s) / 2));
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Group(); f.rotation.y = (i * Math.PI) / 2; c.add(f);
      f.add(M(holedWall(s, h * 0.42, [archPts(0, -0.01, s - 0.3 * k, h * 0.4, 0.2)], 0.14 * k), marble, 0, 0.3 * k + h * 0.6, s / 2));
      f.add(M(box(s - 0.3 * k, 0.55 * k, 0.08), jaali, 0, 0.3 * k, s / 2, 0, false));
    }
    c.add(M(box(s + 0.9 * k, 0.22 * k, s + 0.9 * k), trim, 0, 0.3 * k + h, 0, 0, false));
    c.add(M(lathe([[0.95 * k, 0], [1.02 * k, 0.35 * k], [0.9 * k, 0.75 * k], [0.55 * k, 1.1 * k], [0.15 * k, 1.28 * k], [0, 1.3 * k]], 16), marble, 0, 0.52 * k + h, 0));
    c.add(M(cyl(0.07 * k, 0.02, 0.9 * k, 6), P.gold, 0, 1.8 * k + h, 0, 0, false));
  }

  // ------------------------------------------------ north of the hall: the tent roofs over the prayer ground, the gate
  {
    const u0 = -13, u1 = 5, v0 = 55, v1 = 95, nu = 2, nv = 4, cu = (u1 - u0) / nu, cv = (v1 - v0) / nv;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u = u0 + cu * (i + 0.5), v = v0 + cv * (j + 0.5);
      const cone = new THREE.ConeGeometry(Math.hypot(cu, cv) / 2, 4.2, 4, 1, true).rotateY(Math.PI / 4).scale(cu / Math.hypot(cu, cv) * Math.SQRT2, 1, cv / Math.hypot(cu, cv) * Math.SQRT2);
      add(cone, tent, u, 6.9, v);
      add(cyl(0.35, 0.2, 0.7, 10), tent, u, 9.0, v, 0, false);
    }
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) add(cyl(0.14, 0.14, 4.8, 6), steel, u0 + cu * i, 0, v0 + cv * j, 0, false);
    // the shoe-store and office range along the east side
    blk(P.whitewash, 6, 21, 56, 98, 0, 4.6);
    blk(P.tinGreen, 5.6, 21.4, 55.6, 98.4, 4.6, 5.0, false);
    // the marble gate at the head of the courtyard
    const gv = 100.5, g = new THREE.Group(); g.position.set(-3.5, 0, -gv); g.rotation.y = 0; root.add(g);
    g.add(M(holedWall(15, 9.5, [archPts(0, 0, 5.2, 7.4, 0.18)], 4.4), marble, 0, 0, 0));
    g.add(M(box(15.6, 0.5, 5.0), trim, 0, 9.5, 0, 0, false));
    g.add(M(box(6.5, 1.1, 0.2), band, 0, 7.9, 2.25, 0, false));
    g.add(M(box(6.5, 1.1, 0.2), band, 0, 7.9, -2.25, 0, false));
    for (const x of [-6, 6]) chhatri(g, x, 10.0, 0, 0.85);
  }
  // the lake front: lamps, chinars on the lawns, trees in rows on the west lawns
  const tree = (type, u, v, s) => { const [x, z] = F.W(u, v); veg.points[type].push({ x, z, s, y: Y }); };
  for (const [u, v] of [[40, 80], [55, 80], [68, 70], [36, 60], [52, 56], [66, 42], [70, 24], [70, -26], [30, -50], [50, -46], [58, -62]]) tree('chinar', u, v, 0.7 + ((u * 7 + v) & 3) * 0.06);
  for (let u = -100; u <= -40; u += 12) for (const v of [-50, -36, -4, 14, 50, 70, 88]) tree('chinar', u, v, 0.45 + ((u + v) & 3) * 0.04);
  for (let v = -90; v <= 115; v += 16) { const [x, z] = F.W(shoreAt(v) - 2, v); lights.add(x, Y + Yp + 4.5, z, '#fff1d6', 0.8, 0); }
  for (let v = -40; v <= 50; v += 15) { const [x, z] = F.W(26, v); lights.add(x, Y + 2.5, z, '#fff1d6', 1.0, 0); const [x2, z2] = F.W(-30, v); lights.add(x2, Y + 2.5, z2, '#fff1d6', 0.9, 0); }

  // keep the generic houses and trees out
  const site = SITE.map(([u, v]) => F.W(u, v));
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => inPolygon(site, x, z) || nearPolygon(site, x, z, 6) });
  const built = [[-36, -96], [shoreAt(-95) + 2, -96], [shoreAt(118) + 2, 119], [-36, 119]].map(([u, v]) => F.W(u, v));
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(built, x, z));
  return { Y };
}
