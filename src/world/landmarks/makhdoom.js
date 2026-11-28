// Makhdoom Sahib: the shrine of Sheikh Hamza Makhdoom (1494–1576), "Mehboob-ul-Alam", on the south slope of
// Hari Parbat, with its mosques, the long arcade on its high stone terrace over the old city, and the western
// stairway down the hill.
//
// Frame: u = metres along 86.5° (the shrine's front, about east), v = metres to its left (about north), from
// the middle of the saint's tomb (OSM way 1572417712). Sources:
//  - OpenStreetMap (ODbL), site relation 21814004 and its parts: the shrine (multipolygon 21814031, 34 × 42 m
//    round the 15 × 16 m tomb), Masjid Aisha (1572417716, 45 × 37 m), Zakir Masjid (1572417713), the mosques
//    1572417715, 1572417714, 1572417721 and 1572417720, the building on the west (1462627204), the corridor
//    along the front (1572417718), the Kastoor Pend viewpoint (1572417719), the front retaining wall
//    (1575197097) and the western stairway (1352909947).
//  - Esri World Imagery in the same frame: the green and teal roofs over the shrine with the tomb's raised roof
//    in the middle, the big grey hipped roof of Masjid Aisha with a lantern at its centre.
//  - Photographs on Wikimedia Commons (the shrine from the city below; the courtyard arcade; 1899 view from
//    the bazaar): the long gallery of pointed arches along the front on a tall stone plinth; behind it the
//    shrine's two-tiered green pyramid roof carrying a white octagonal lantern with a gilded dome; a
//    three-storey cream block with rows of arched windows and a green spire at the west end; a pale green hall
//    with a white roof and spire at the east end; pale yellow arcades with lattice in the court.
import * as THREE from 'three';
import { M, box, cyl, lathe, taper, hipRoof, pyramid, axisFrame, prism, inPolygon, nearPolygon, nearLine, archedSlab, archPlate, settleUnder } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

const ORIGIN = [34.1035304, 74.8150737], BRG = 86.5;
const YM = 1639.5, YU = 1645.5, YK = 1637.5;            // main terrace, upper terrace, Kastoor Pend
const TM = [[-57, -25.5], [98, -25.5], [98, 16], [73, 20], [-57, 20]];
const TU = [[-12, 20], [40, 20], [40, 43], [-12, 43]];
const KASTOOR = [[95, -5.1], [101.1, 0.9], [119.7, 5.5], [143.1, 17.4], [151.9, 17.1], [133.3, -0.3], [129.7, -5.7], [121.5, -10.4], [112.7, -14],
  [104.2, -14.8], [98.5, -15.1]];
const STAIR = [[-38.3, -27.4], [-151.4, -69.7], [-159.8, -80.1]];
const SITE = [[-58, -27], [99, -27], [122, -11], [135, -1], [153, 17], [143, 18], [120, 7], [99, 17], [73, 21], [41, 21], [41, 44], [-13, 44], [-13, 21], [-58, 21]];

function frame() { const o = toWorld(ORIGIN[0], ORIGIN[1]); return axisFrame(o.x, o.z, BRG); }

/** cut the slope under the shrine's terraces (before the terrain is built) */
export function planMakhdoom(terrain) {
  const F = frame();
  settleUnder(terrain, F, TM, () => YM, 0.6);
  settleUnder(terrain, F, TU, () => YU, 0.6);
  settleUnder(terrain, F, KASTOOR, () => YK, 0.6);
}

export function buildMakhdoom({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const F = frame();
  const root = F.group(0);
  root.name = 'makhdoom';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
  const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };

  const cream = mat({ color: '#e3d8b4', roughness: 0.85, detail: 'stone', detailScale: 2, emissive: '#fff0d2', emissiveIntensity: 0 });
  const arcadeY = mat({ color: '#d6c78c', roughness: 0.85, detail: 'stone', detailScale: 2, emissive: '#fff0d2', emissiveIntensity: 0 });
  const paleGreen = mat({ color: '#b9cb9d', roughness: 0.85, detail: 'stone', detailScale: 2, emissive: '#f0ffe0', emissiveIntensity: 0 });
  const plinth = mat({ color: '#8f7258', roughness: 0.95, detail: 'rubble' });
  const shade = mat({ color: '#6f6450', roughness: 0.9 }); // the arcade's back wall, in shadow
  const win = mat({ color: '#2b2722', roughness: 0.6, emissive: '#ffdca6', emissiveIntensity: 0 });
  const greyTin = mat({ color: '#c3c5c0', roughness: 0.6, metalness: 0.15, detail: 'tin' });
  const teal = mat({ color: '#3c7a6e', roughness: 0.45, metalness: 0.5, detail: 'tin' });
  dynamic.glow.push({ mat: cream, k: 0.3 }, { mat: arcadeY, k: 0.3 }, { mat: paleGreen, k: 0.25 }, { mat: win, k: 0.9 });

  /** arched windows (dark plates) round a block u0..u1 × v0..v1, in rows at the given heights */
  const windows = (u0, u1, v0, v1, rows, w = 1.3, h = 2.0, gap = 3.2) => {
    for (const y of rows) {
      for (const [a, b, fixed, onU] of [[u0, u1, v0, true], [u0, u1, v1, true], [v0, v1, u0, false], [v0, v1, u1, false]]) {
        const n = Math.max(1, Math.floor((b - a) / gap));
        for (let i = 0; i < n; i++) {
          const s = a + ((b - a) * (i + 0.5)) / n;
          if (onU) add(archPlate(w, h, 0.08), win, s, y, fixed + Math.sign(fixed - (v0 + v1) / 2) * 0.03, 0, false);
          else add(archPlate(w, h, 0.08), win, fixed + Math.sign(fixed - (u0 + u1) / 2) * 0.03, y, s, Math.PI / 2, false);
        }
      }
    }
  };
  const block = (u0, u1, v0, v1, y, h, m) => add(box(u1 - u0, h, v1 - v0), m, (u0 + u1) / 2, y, (v0 + v1) / 2);
  const spire = (u, v, y, s, roofM = P.tinGreen) => {
    add(box(2.6 * s, 2.3 * s, 2.6 * s), P.whitewash, u, y, v);
    add(pyramid(3.8 * s, 2.6 * s), roofM, u, y + 2.3 * s, v);
    add(cyl(0.16 * s, 0.05, 1.6 * s, 6), P.gold, u, y + 4.9 * s, v, 0, false);
  };

  // ------------------------------------------------ the terraces on their stone plinth
  for (const [poly, y, top] of [[TM, YM, P.paving], [TU, YU, P.paving], [KASTOOR, YK, P.paving]]) {
    let lo = Infinity;
    for (const [u, v] of poly) lo = Math.min(lo, gL(u, v));
    add(prism(poly, Math.min(lo, y) - 1.5, y - 0.3), plinth, 0, 0, 0);
    add(prism(poly, y - 0.3, y), top, 0, 0, 0, 0, false);
  }
  add(box(156, 0.5, 0.7), P.stone, 20.5, YM - 0.45, -25.7, 0, false); // cornice along the front of the plinth
  for (const [u, v] of [[-57, 0], [98, 0]]) add(box(0.7, 0.5, 46), P.stone, u + Math.sign(u) * 0.2, YM - 0.45, v - 2.7, 0, false);
  add(box(52.6, 6.6, 0.8), plinth, 14, YM - 0.3, 20.2, 0); // the step up to the upper terrace
  // Kastoor Pend: a low parapet round the viewpoint
  for (let i = 0; i < KASTOOR.length; i++) {
    const [ua, va] = KASTOOR[i], [ub, vb] = KASTOOR[(i + 1) % KASTOOR.length], L = Math.hypot(ub - ua, vb - va);
    if (i === KASTOOR.length - 1) continue; // open towards the shrine
    add(box(L + 0.3, 0.9, 0.35), P.stone, (ua + ub) / 2, YK, (va + vb) / 2, Math.atan2(vb - va, ub - ua), false);
  }

  // ------------------------------------------------ the arcade along the front
  {
    const u0 = -56, u1 = 72, len = u1 - u0, n = 38, bay = len / n, H = 5.4, cu = (u0 + u1) / 2;
    const open = Array.from({ length: n }, (_, i) => [-len / 2 + bay * (i + 0.5), bay * 0.72, H * 0.8]);
    add(archedSlab(len, H, open, 0.7), arcadeY, cu, YM, -25.0);
    add(box(len, H, 0.4), shade, cu, YM, -19.4);
    add(box(len + 0.6, 0.4, 6.6), cream, cu, YM + H, -22.2, 0, false);
    add(hipRoof(len + 1.2, 7.4, 1.2), P.tinGreen, cu, YM + H + 0.4, -22.2);
    for (let i = 1; i < n; i += 3) { const [x, z] = F.W(u0 + bay * i, -22.2); lights.add(x, YM + 4, z, '#fff1d6', 0.7, 0); }
  }

  // ------------------------------------------------ the shrine: hall, the tomb's raised tiered roof and lantern
  {
    block(-22, 12, -18, 18, YM, 9.5, cream);
    windows(-22, 12, -18, 18, [YM + 1.2, YM + 5.6], 1.3, 2.4, 3.4);
    add(hipRoof(35.6, 38.6, 3.4), teal, -5, YM + 9.5, 0);
    const tu = 0.25;
    add(box(15.5, 6, 16.5), cream, tu, YM + 9.5, 0);
    windows(tu - 7.75, tu + 7.75, -8.25, 8.25, [YM + 11.5], 1.1, 2.2, 2.6);
    add(taper(18.5, 19.5, 9.5, 10, 3), P.tinGreen, tu, YM + 15.5, 0);
    add(box(9, 1.6, 9.5), cream, tu, YM + 18.5, 0);
    windows(tu - 4.5, tu + 4.5, -4.75, 4.75, [YM + 18.75], 0.9, 1.1, 1.8);
    add(taper(11.5, 12, 3.6, 3.6, 2.6), P.tinGreen, tu, YM + 20.1, 0);
    add(cyl(1.9, 1.9, 2.6, 8), P.whitewash, tu, YM + 22.7, 0, Math.PI / 8);
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; add(archPlate(0.8, 1.7, 0.06), win, tu + Math.cos(a) * 1.78, YM + 23.1, Math.sin(a) * 1.78, a + Math.PI / 2, false); }
    add(cyl(2.5, 1.6, 0.7, 8), P.tinGreen, tu, YM + 25.3, 0, Math.PI / 8);
    add(cyl(1.3, 1.3, 1.6, 8), P.whitewash, tu, YM + 26, 0, Math.PI / 8);
    add(lathe([[1.4, 0], [1.45, 0.4], [1.2, 1.0], [0.6, 1.5], [0.16, 1.75], [0.12, 2.6], [0, 2.8]], 16), P.gold, tu, YM + 27.6, 0);
  }
  // the three-storey block at the west end, with a green spire
  block(-55, -26, -12, 10, YM, 12, cream);
  windows(-55, -26, -12, 10, [YM + 1, YM + 4.8, YM + 8.6], 1.2, 2.3, 2.9);
  add(hipRoof(30.6, 23.6, 2.6), greyTin, -40.5, YM + 12, -1);
  spire(-40.5, -1, YM + 13.6, 1);
  // the small mosque between it and the shrine
  block(-26, -15, -3.7, 15, YM, 6, arcadeY);
  windows(-26, -15, -3.7, 15, [YM + 1.2], 1.1, 2.2, 3);
  add(hipRoof(12, 19.7, 2), P.tinGreen, -20.5, YM + 6, 5.65);
  // the court between the shrine and Masjid Aisha: arcades of pale yellow on two sides
  for (const [u, v, len, ry] of [[19, -12.4, 14, 0], [19, 7.6, 14, 0]]) add(archedSlab(len, 4.4, [-4.5, 0, 4.5].map((x) => [x, 2.8, 3.6]), 0.5), arcadeY, u, YM, v, ry);
  // Masjid Aisha: the big pale green hall with the grey hipped roof and a lantern at its middle
  block(26, 71, -17, 19.5, YM, 8, paleGreen);
  windows(26, 71, -17, 19.5, [YM + 1.2, YM + 4.8], 1.4, 2.4, 3.6);
  add(hipRoof(47, 38.6, 5.2), greyTin, 48.5, YM + 8, 1.25);
  spire(48.5, 1.25, YM + 12.2, 1.5);
  // Zakir Masjid
  block(12, 27.5, 8.5, 19.5, YM, 7, cream);
  windows(12, 27.5, 8.5, 19.5, [YM + 1.2, YM + 4.4], 1.1, 2, 3);
  add(hipRoof(16.5, 12, 2), P.tinGreen, 19.75, YM + 7, 14);
  // on the upper terrace: two mosques
  block(-4, 14, 22, 37, YU, 7, cream);
  windows(-4, 14, 22, 37, [YU + 1.2, YU + 4.4], 1.1, 2, 3);
  add(hipRoof(19, 16, 2.4), P.tinGreen, 5, YU + 7, 29.5);
  spire(5, 29.5, YU + 8.4, 0.8);
  block(17, 38.4, 20.5, 41, YU, 7.5, P.whitewash);
  windows(17, 38.4, 20.5, 41, [YU + 1.2, YU + 4.6], 1.1, 2, 3);
  add(hipRoof(22.4, 21.5, 2.6), greyTin, 27.7, YU + 7.5, 30.75);
  // the small mosque at the east end, by Kastoor Pend
  block(81.5, 95, -3.7, 13.6, YM, 6.5, paleGreen);
  windows(81.5, 95, -3.7, 13.6, [YM + 1.2], 1.1, 2.2, 3);
  add(hipRoof(14.5, 18.3, 2.2), P.tinGreen, 88.25, YM + 6.5, 4.95);
  spire(88.25, 4.95, YM + 7.8, 0.75);

  // ------------------------------------------------ the western stairway down the hill
  {
    let prev = YM, s0 = 0;
    for (let i = 0; i + 1 < STAIR.length; i++) {
      const [ua, va] = STAIR[i], [ub, vb] = STAIR[i + 1], L = Math.hypot(ub - ua, vb - va), du = (ub - ua) / L, dv = (vb - va) / L, ry = Math.atan2(dv, du);
      for (let s = s0; s < L; s += 0.42) {
        const u = ua + du * s, v = va + dv * s, g = gL(u, v);
        const y = Math.min(prev, Math.max(g + 0.15, prev - 0.3));
        add(box(0.44, y - (g - 0.8), 3.2), P.stone, u, g - 0.8, v, ry, false);
        for (const k of [-1, 1]) add(box(0.44, y + 0.85 - (g - 0.8), 0.32), plinth, u - dv * k * 1.76, g - 0.8, v + du * k * 1.76, ry, false);
        prev = y;
      }
      s0 = 0.21;
    }
  }

  // ------------------------------------------------ lights, houses, trees, label
  const [tx, tz] = F.W(0.25, 0);
  lights.add(tx, YM + 24, tz, '#b4ffc4', 1.1, 0);
  for (const [u, v] of [[-40.5, -1], [48.5, 1.25], [88, 5], [120, 2]]) { const [x, z] = F.W(u, v); lights.add(x, YM + 10, z, '#fff1d6', 0.8, 0); }
  const siteW = SITE.map(([u, v]) => F.W(u, v)), stairW = STAIR.map(([u, v]) => F.W(u, v));
  exclusions.push({ x: tx, z: tz, r: 0, test: (x, z) => inPolygon(siteW, x, z) || nearPolygon(siteW, x, z, 6) || nearLine(stairW, x, z, 4.5) });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(siteW, x, z) || nearPolygon(siteW, x, z, 2) || nearLine(stairW, x, z, 2.5));
  for (const [u, v, s] of [[-8, 40, 0.5], [-50, 15, 0.55], [110, -2, 0.5], [138, 8, 0.45]]) { const [x, z] = F.W(u, v); veg.points.chinar.push({ x, z, s, y: u > 95 ? YK : v > 20 ? YU : YM }); }

  const l = by.makhdoom;
  if (l) { l.x = tx; l.z = tz; l.labelY = YM; l.labelH = 31; }
}
