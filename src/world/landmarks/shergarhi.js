// Sher Garhi: the Afghan governor's fort on the Jhelum (1770s), later the Dogra Maharajas' palace and the
// Old Secretariat, now offices and the City Museum. A light pass (tier 2): the palace compound with its stone
// bank wall, the big L-shaped riverside block, the blue-roofed Dogra ranges, the wooded garden at the
// south end and the Gadadhar temple on the bank to the north.
//
// Frame: u = metres north, v = metres west, from the registry point. Sources:
//  - OpenStreetMap (ODbL): the palace compound (way 715909684), the riverside block (way 715909685, the
//    City Museum node 10538768350 inside it), the Gadadhar temple (node 13927767798), the Jhelum.
//  - Esri World Imagery in the same frame: the grey roof of the riverside block, the two blue-roofed ranges
//    north of it, the teal-roofed house among the trees, the dense woods at the south end, the lawn.
//  - "Srinagar Shergarhi Palace and the Jhelum River 1924" (Wikimedia Commons): the palace blocks of two and
//    three storeys with rows of arched windows over a high stone river wall.
import * as THREE from 'three';
import { M, box, cyl, hipRoof, lathe, axisFrame, prism, inPolygon, nearPolygon, archPlate, groundRange } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

const SITE = [[82.5, 37.6], [107.9, -55.7], [-138.8, -47], [-135.9, 28.7]];
const MUSEUM = [[24.7, -2], [22.9, -50], [-8.7, -48.8], [-7.7, -22.7], [2.8, -23.1], [3.6, -1.2]];
// [u0, u1, v0, v1, storeys, roof]
const RANGES = [
  [-4, 16, 4, 32, 2, 'blue'], [32, 46, -18, 36, 2, 'blue'], [34, 48, -50, -38, 2, 'grey'],
  [-42, -18, -30, -14, 2, 'teal'], [-98, -76, -37, -30, 1, 'blue'],
];
const TEMPLE = [124.5, -42.2];

export function buildSherGarhi({ P, group, by, hAt, isWater, veg, lights, dynamic, exclusions }) {
  const l = by.shergarhi;
  const F = axisFrame(l.x, l.z, 0);
  const root = F.group(0);
  root.name = 'shergarhi';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const ob = M(geo, m, u, y, -v, ry, cast); root.add(ob); return ob; };
  const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  const floorOf = (u0, u1, v0, v1) => { const [x, z] = F.W((u0 + u1) / 2, (v0 + v1) / 2); return groundRange(hAt, x, z, v1 - v0, u1 - u0, 0).lo; };

  const plaster = mat({ color: '#d9cba8', roughness: 0.88, detail: 'stone', detailScale: 2, emissive: '#fff0d2', emissiveIntensity: 0 });
  const white = mat({ color: '#e4ddcc', roughness: 0.88, detail: 'stone', detailScale: 2, emissive: '#fff0d2', emissiveIntensity: 0 });
  const win = mat({ color: '#2b2722', roughness: 0.6, emissive: '#ffdca6', emissiveIntensity: 0 });
  const roofs = {
    blue: mat({ color: '#4d86ab', roughness: 0.5, metalness: 0.4, detail: 'tin' }),
    teal: mat({ color: '#3f7f78', roughness: 0.5, metalness: 0.4, detail: 'tin' }),
    grey: mat({ color: '#a9aca8', roughness: 0.55, metalness: 0.35, detail: 'tin' }),
  };
  const rubble = mat({ color: '#857462', roughness: 0.95, detail: 'rubble' });
  dynamic.glow.push({ mat: plaster, k: 0.18 }, { mat: white, k: 0.18 }, { mat: win, k: 0.8 });

  /** rows of arched windows along each edge of an outline, facing out */
  const windows = (outline, y0, rows, gap = 3.4) => {
    let area = 0;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) area += outline[j][0] * outline[i][1] - outline[i][0] * outline[j][1];
    const out = area > 0 ? 1 : -1; // ccw in (u, v): the outside is to the right of each edge
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [au, av] = outline[j], [bu, bv] = outline[i], len = Math.hypot(bu - au, bv - av);
      const k = Math.floor(len / gap);
      if (k < 1) continue;
      const tu = (bu - au) / len, tv = (bv - av) / len, nu = tv * out, nv = -tu * out;
      const ry = Math.atan2(tv, tu); // turn the plate's x along the edge
      for (let r = 0; r < rows; r++) for (let s = 0; s < k; s++) {
        const t = (len * (s + 0.5)) / k;
        add(archPlate(1.2, 2.0, 0.1), win, au + tu * t + nu * 0.04, y0 + 1.0 + r * 3.6, av + tv * t + nv * 0.04, ry, false);
      }
    }
  };

  // ------------------------------------------------ the riverside block (City Museum): three storeys, L-shaped
  {
    const y = floorOf(-9, 25, -50, -1);
    add(prism(MUSEUM, y - 1.5, y + 0.9), rubble, 0, 0, 0);
    add(prism(MUSEUM, y + 0.9, y + 12.6), plaster, 0, 0, 0);
    windows(MUSEUM, y + 0.9, 3);
    for (const yy of [y + 4.5, y + 8.1]) add(prism(MUSEUM, yy, yy + 0.25), white, 0, 0, 0, 0, false);
    add(hipRoof(34.5, 29, 4.2), roofs.grey, 7.6, y + 12.6, -36.4);
    add(hipRoof(23, 23.5, 3.8), roofs.grey, 13.6, y + 12.6, -12);
  }

  // ------------------------------------------------ the Dogra ranges
  for (const [u0, u1, v0, v1, st, rf] of RANGES) {
    const y = floorOf(u0, u1, v0, v1), h = st * 3.6 + 0.6, w = u1 - u0, d = v1 - v0;
    const out = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    add(box(w, 1.0, d), rubble, (u0 + u1) / 2, y - 0.4, (v0 + v1) / 2);
    add(box(w, h, d), st > 1 ? white : plaster, (u0 + u1) / 2, y + 0.6, (v0 + v1) / 2);
    windows(out, y + 0.6, st);
    add(hipRoof(w + 1.2, d + 1.2, Math.min(w, d) * 0.22), roofs[rf], (u0 + u1) / 2, y + 0.6 + h, (v0 + v1) / 2);
  }

  // ------------------------------------------------ the stone compound wall along the bank (the sim's river edge lies ~20 m further out)
  {
    const a = SITE[1], b = SITE[2], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let t = 0; t < len; t += 12) {
      const u = a[0] + Math.cos(ang) * (t + 6), v = a[1] + Math.sin(ang) * (t + 6) - 1, g = gL(u, v);
      add(box(12.2, 2.0, 0.9), rubble, u, g - 0.6, v, ang);
      add(box(12.2, 0.15, 1.1), P.limestone, u, g + 1.4, v, ang, false);
    }
  }

  // ------------------------------------------------ the wooded garden at the south end
  for (let u = -130; u < -12; u += 15) for (let v = -40; v < 26; v += 15) {
    const ju = u + Math.sin(u * 1.7 + v) * 4, jv = v + Math.cos(u + v * 2.3) * 4;
    if (ju > -46 && ju < -14 && jv > -34 && jv < -10) continue; // the house among the trees
    if (!inPolygon(SITE, ju, jv)) continue;
    const [x, z] = F.W(ju, jv);
    if (!isWater(x, z)) veg.points.chinar.push({ x, z, s: 0.85 + ((ju * 7 + jv * 3) & 7) * 0.04, y: hAt(x, z) });
  }

  // ------------------------------------------------ the Gadadhar temple on the bank
  {
    const [u, v] = TEMPLE, y = gL(u, v);
    add(box(8, 1.2, 8), P.stone, u, y - 0.4, v);
    add(box(5.4, 5, 5.4), P.whitewash, u, y + 0.8, v);
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; add(archPlate(1.3, 2.4, 0.1), win, u + Math.sin(a) * 2.72, y + 0.8, v + Math.cos(a) * 2.72, a, false); }
    add(cyl(2.4, 2.4, 1.0, 16), P.whitewash, u, y + 5.8, v);
    add(lathe([[2.5, 0], [2.6, 0.8], [2.2, 2.0], [1.2, 3.0], [0.3, 3.5], [0, 3.6]], 20), P.tinSilver, u, y + 6.8, v);
    add(cyl(0.12, 0.04, 1.2, 6), P.gold, u, y + 10.4, v, 0, false);
    lights.add(...(() => { const [x, z] = F.W(u, v); return [x, y + 7, z]; })(), '#ffe2b0', 0.7, 0);
  }

  const W2 = SITE.map(([u, v]) => F.W(u, v)), T2 = F.W(...TEMPLE);
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => inPolygon(W2, x, z) || nearPolygon(W2, x, z, 4) || Math.hypot(x - T2[0], z - T2[1]) < 9 });
  l.labelY = floorOf(-9, 25, -50, -1); l.labelH = 26;
  lights.add(...(() => { const [x, z] = F.W(8, -30); return [x, l.labelY + 14, z]; })(), '#ffe6a8', 0.9, 0);
}
