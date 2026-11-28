// The old city's timber shrines: Khanqah-e-Moula on the Jhelum, Dastgeer Sahib at Khanyar and Aali Masjid
// at the Eidgah, each at its OpenStreetMap footprint.
//
// Khanqah-e-Moula (Shah-i-Hamadan), tier 1. Frame: u = metres east, v = metres north, from the middle of OSM
// way 168791945 (31.7 m east-west by 29.7 m north-south). Sources:
//  - OpenStreetMap (ODbL): the building, the compound (way 1109870977), the graveyard south of it
//    (way 1572427556), the small mosque at its south-west corner (way 1442526749), the Jhelum's polygons.
//  - The Kashmir Archive ("Khanqah-i-Mualla"): two storeys on a dressed-stone foundation, carved galleries
//    (dalans) on all sides, the main entrance and a dressed-stone platform on the east, a double-height
//    portico on narrow columns on the river (west) side, a multi-tiered pyramidal roof with an open
//    pavilion (brangh) carrying the spire, timber headers and stretchers with brick infill. Wikipedia: 38 m
//    to the top.
//  - Esri World Imagery: the green roof squarely on the OSM outline, the river about 30 m west of it.
//  - Photographs on Wikimedia Commons ("Khanqah Shah-i-Hamadan - Wooden Mosque - Old City", 2017;
//    "Khanqah-e-Moula, Srinagar", 2024; "Khanqah-e-Moula 02", 2017; "Khanqah-e-Moula, Srinagar (2018)"): the
//    dark deodar walls, the ground-floor arcades with green tin roofs either side of the green-painted
//    three-arched porch, the upper gallery of arched windows, three wide stacked eaves, the pavilion and
//    the tall green spire with small gables at its foot, the stone embankment and ghat on the river.
//
// Dastgeer Sahib and Aali Masjid are tier 2, built lightly from their OSM footprints and one photo each
// ("Dastgeer Sahib 01", 2022: white plaster over a stone base, green-framed arched windows, a bracketed
// eave and a two-tier timber lantern on the ridge; "Front view of Ali Masjid", 2021: a long timber hall
// behind a pillared verandah with railings and a gabled porch; OSM way 676609274: 61.6 x 30.8 m, red
// hipped roof).
import * as THREE from 'three';
import { M, box, cyl, dome, taper, hipRoof, lathe, posts, windowBand, axisFrame, holedWall, arches, archPts, archPlate, inPolygon, prism } from './kit.js';
import { mat } from '../materials.js';
import { mulberry32 } from '../../core/geo.js';

/** the river's surface near (x, z), from the OSM water polygons' vertex heights */
function waterLevel(osm, x, z, R = 140) {
  const hs = [];
  for (const w of osm.water) for (const r of w.rings) {
    if (!r.h) continue;
    for (let i = 0; i < r.pts.length; i += 2) if (Math.hypot(r.pts[i] - x, -r.pts[i + 1] - z) < R) hs.push(r.h[i / 2]);
  }
  if (!hs.length) return null;
  hs.sort((a, b) => a - b);
  return hs[hs.length >> 1];
}
/** solid gable (triangular prism) w wide, h high, depth long along z, base at y = 0 */
function gable(w, h, depth) {
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
/** a child group of g at frame position (u, v), for kit helpers that build round the origin */
const sub = (g, u, y, v) => { const s = new THREE.Group(); s.position.set(u, y, -v); g.add(s); return s; };
/** OSM water rings near (x, z) as [[x, z], …] polygons, for exact shore lines (the baked mask is 15 m) */
function waterRings(osm, x, z, R) {
  const out = [];
  for (const w of osm.water) for (const r of w.rings) {
    if (r.hole) continue;
    const p = [];
    let near = false;
    for (let i = 0; i < r.pts.length; i += 2) { p.push([r.pts[i], -r.pts[i + 1]]); if (Math.abs(r.pts[i] - x) < R && Math.abs(-r.pts[i + 1] - z) < R) near = true; }
    if (near) out.push(p);
  }
  return out;
}
const highest = (hAt, F, u0, u1, v0, v1) => {
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const [x, z] = F.W(u0 + ((u1 - u0) * i) / 4, v0 + ((v1 - v0) * j) / 4); hi = Math.max(hi, hAt(x, z)); }
  return hi;
};

export function buildShrines({ app, P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const { osm } = app;
  const deodar = mat({ color: '#3d2819', roughness: 0.72, detail: 'wood' });
  const infill = mat({ color: '#6b3a27', roughness: 0.9, detail: 'brick' });
  const greenPaint = mat({ color: '#1e5a40', roughness: 0.6 });
  const roofTin = mat({ color: '#3a8270', roughness: 0.45, metalness: 0.45, detail: 'tin' });
  const dark = mat({ color: '#15100c', roughness: 0.9, emissive: '#ffc77a', emissiveIntensity: 0 });
  dynamic.glow.push({ mat: dark, k: 0.25 });
  buildKhanqah({ P, group, by, hAt, osm, veg, lights, dynamic, exclusions, m: { deodar, infill, greenPaint, roofTin, dark } });
  buildDastgeer({ P, group, by, hAt, lights, exclusions, m: { greenPaint, dark, deodar } });
  buildAali({ P, group, by, hAt, veg, lights, dynamic, exclusions, m: { deodar, dark } });
}

// ---------------------------------------------------------------- Khanqah-e-Moula
const KH = { x: -2505.4, z: 411.5, hu: 15.85, hv: 14.85 };
/** the compound (OSM way 1109870977), world [x, z] */
const KH_GROUNDS = [[-2531.5, 378.1], [-2468.9, 376.3], [-2473.1, 405.4], [-2480.7, 407.2], [-2473.8, 413.2], [-2474.6, 421.9], [-2478.2, 461.3], [-2478.6, 465.6], [-2533.8, 464.1], [-2534, 460.1], [-2534.7, 437], [-2535.6, 410.1]];

function buildKhanqah({ P, group, by, hAt, osm, veg, lights, dynamic, exclusions, m }) {
  const l = by.khanqah;
  const F = axisFrame(KH.x, KH.z, 90);
  const G = highest(hAt, F, -KH.hu - 2, KH.hu + 2, -KH.hv - 2, KH.hv + 2);
  const Y0 = G + 1.4; // top of the dressed-stone plinth
  const g = F.group(Y0);
  g.name = 'khanqah';
  group.add(g);
  const add = (geo, mm, u, y, v, ry = 0, cast = true) => { const o = M(geo, mm, u, y, -v, ry, cast); g.add(o); return o; };
  /** run fn(len, along, out) for the four faces: along = rotation.y of the face, out = [du, dv] outward */
  const faces = (hu, hv, fn) => { fn(2 * hu, 0, [0, -hv], [0, -1]); fn(2 * hu, Math.PI, [0, hv], [0, 1]); fn(2 * hv, -Math.PI / 2, [hu, 0], [1, 0]); fn(2 * hv, Math.PI / 2, [-hu, 0], [-1, 0]); };
  const { deodar, infill, greenPaint, roofTin, dark } = m;

  // plinth of dressed grey stone with steps up on the east (the main entrance) and west
  add(box(2 * KH.hu + 1.2, Y0 - G + 2.2, 2 * KH.hv + 1.2), P.greyStone, 0, -(Y0 - G) - 2.2, 0, 0, false);
  for (let i = 0; i < 4; i++) {
    add(box(0.45, 1.4 - i * 0.35, 8), P.greyStone, KH.hu + 0.85 + i * 0.45, -1.4, 0, 0, false);
    add(box(0.45, 1.4 - i * 0.35, 5), P.greyStone, -KH.hu - 5.25 - i * 0.45, -1.4, 0, 0, false);
  }

  // the core: two storeys of deodar headers and stretchers with brick infill
  const CU = 11, CV = 10, S1 = 7, S2 = 12.6;
  add(box(2 * CU, S2, 2 * CV), infill, 0, 0, 0);
  for (let y = 0.9; y < S2; y += 1.25) add(box(2 * CU + 0.12, 0.32, 2 * CV + 0.12), deodar, 0, y, 0, 0, false);
  // upper storey: a gallery of arched windows on every face, on a projecting balcony band
  add(box(2 * CU + 1.6, 0.5, 2 * CV + 1.6), deodar, 0, S1 - 0.3, 0, 0, false);
  faces(CU, CV, (len, ry, [ou, ov], [nu, nv]) => {
    const n = Math.round(len / 2.6);
    add(holedWall(len, S2 - S1 - 0.6, arches(len, n, 0.9, 1.5, 3.9), 0.3), deodar, ou + nu * 0.25, S1 + 0.2, ov + nv * 0.25, ry, false);
    add(box(len - 0.4, S2 - S1 - 1.2, 0.2), dark, ou - nu * 0.05, S1 + 0.6, ov - nv * 0.05, ry, false);
  });
  // ground storey: galleries (dalans) all round the core, arcaded screens under green lean-to roofs
  const DU = KH.hu - 0.4, DV = KH.hv - 0.4, DH = 5.4;
  faces(DU, DV, (len, ry, [ou, ov]) => {
    const n = Math.round(len / 2.4);
    add(holedWall(len, DH, arches(len, n, 1.1, 1.55, 4.3), 0.35), deodar, ou, 0, ov, ry, false);
    add(box(len, 1.0, 0.4), deodar, ou, 0, ov, ry, false); // carved railing under the arches
    add(box(len + 0.4, 0.45, 0.6), deodar, ou, DH, ov, ry, false); // cornice
  });
  add(box(2 * DU - 1, DH - 0.2, 2 * DV - 1), dark, 0, 0.1, 0, 0, false); // the dim galleries seen through the arches
  add(taper(2 * KH.hu + 2.2, 2 * KH.hv + 2.2, 2 * CU + 0.4, 2 * CV + 0.4, 1.2), roofTin, 0, DH + 0.45, 0);

  // east: the main entrance, a projecting porch painted green, three arches under its own roof
  {
    const pu = KH.hu + 0.2, W = 10, H = 6.6;
    add(holedWall(W, H, [archPts(-3.3, 0.3, 2.2, 4.6), archPts(0, 0.3, 3.0, 5.6), archPts(3.3, 0.3, 2.2, 4.6)], 0.4), greenPaint, pu + 0.45, 0, 0, Math.PI / 2, false);
    for (const sv of [-1, 1]) add(box(3.4, H, 0.4), greenPaint, pu - 1.2, 0, sv * (W / 2 - 0.2), 0, false);
    add(box(0.3, H - 0.4, W - 0.8), dark, pu - 2.6, 0, 0, 0, false); // the dim porch inside, with the doorway
    for (const v of [-4.9, -1.75, 1.75, 4.9]) add(cyl(0.16, 0.16, H, 10), P.gold, pu + 0.7, 0, v, 0, false); // painted colonnettes
    add(taper(5.6, 12.2, 2.2, 7.6, 1.4), roofTin, pu - 0.4, H, 0);
  }
  // west, over the river: the double-height portico on narrow columns
  {
    const pu = -KH.hu - 1.2, H = 11.2;
    add(box(7.8, Y0 - G + 2.2, 9.2), P.greyStone, pu, -(Y0 - G) - 2.2, 0, 0, false); // its own plinth, out towards the river
    posts(sub(g, pu, 0, 0), deodar, 6.4, 7.6, H, 1.6, 0.16, 0);
    add(box(7.2, 0.5, 8.4), deodar, pu, S1 - 0.3, 0, 0, false);
    add(box(7.0, 0.9, 8.2), deodar, pu, S1 + 0.2, 0, 0, false); // balcony railing
    add(taper(9, 10.2, 3.6, 4.4, 1.6), roofTin, pu, H, 0);
  }

  // the roof: a deep carved cornice, then three stacked pyramidal tiers
  let y = S2;
  add(box(2 * CU + 2.2, 0.8, 2 * CV + 2.2), deodar, 0, y, 0, 0, false);
  for (let i = 0; i < 24; i++) for (const [s, alongU] of [[1, true], [-1, true], [1, false], [-1, false]]) { // carved pendants under the cornice
    const t = -1 + (2 * (i + 0.5)) / 24;
    add(cyl(0.1, 0.04, 0.45, 5), deodar, alongU ? t * (CU + 0.9) : s * (CU + 0.95), y - 0.4, alongU ? s * (CV + 0.95) : t * (CV + 0.9), 0, false);
  }
  add(taper(2 * CU + 5.4, 2 * CV + 5.4, 17, 15, 2.3), roofTin, 0, y + 0.8, 0);
  y += 3.1;
  add(box(13, 1.4, 13), deodar, 0, y, 0);
  windowBand(g, dark, 13.05, 13.05, y + 0.25, 0.9, 1.4, 0.1);
  add(taper(17.5, 17.5, 9.5, 9.5, 1.6), roofTin, 0, y + 1.4, 0);
  y += 3.0;
  add(box(8.6, 1.1, 8.6), deodar, 0, y, 0);
  add(taper(12, 12, 6, 6, 1.4), roofTin, 0, y + 1.1, 0);
  y += 2.5;
  // the open pavilion (brangh): arched openings on slender posts
  add(box(6.6, 0.35, 6.6), deodar, 0, y, 0, 0, false);
  faces(2.9, 2.9, (len, ry, [ou, ov]) => add(holedWall(len, 3.1, arches(len, 3, 0.1, 1.25, 2.4), 0.25), deodar, ou, y + 0.35, ov, ry, false));
  add(box(5.2, 2.6, 5.2), dark, 0, y + 0.35, 0, 0, false);
  y += 3.45;
  add(taper(8.2, 8.2, 3.4, 3.4, 1.3), roofTin, 0, y, 0);
  y += 1.3;
  // the spire, with a small gable on each face at its foot, and the gilded finial
  add(box(3, 1.3, 3), roofTin, 0, y, 0);
  for (const [u, v, ry] of [[1.3, 0, Math.PI / 2], [-1.3, 0, Math.PI / 2], [0, 1.3, 0], [0, -1.3, 0]]) add(gable(1.8, 1.4, 1.2), roofTin, u, y + 0.9, v, ry);
  y += 1.3;
  add(taper(3.1, 3.1, 0.14, 0.14, 9.6), roofTin, 0, y, 0);
  add(taper(4.2, 4.2, 1.6, 1.6, 0.6), roofTin, 0, y + 2.8, 0); // collar eave part way up
  y += 9.6;
  add(lathe([[0, 0], [0.32, 0.15], [0.42, 0.45], [0.2, 0.8], [0.12, 1.3], [0.22, 1.5], [0, 1.9]], 10), P.gold, 0, y - 0.3, 0);

  // ---------- the compound
  const WL = waterLevel(osm, KH.x - 45, KH.z) ?? G - 4.5;
  const gl = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  // the dressed-stone platform on the east side, where the crowds pray on festival days
  {
    const u0 = KH.hu + 4, u1 = 29.5, v0 = -28, v1 = 31;
    const top = highest(hAt, F, u0, u1, v0, v1) + 0.7;
    add(prism([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], G - 2 - Y0, top - Y0), P.greyStone, 0, 0, 0, 0, false);
    for (let i = 0; i < 3; i++) add(box(6, 0.25 * (3 - i), 0.4), P.greyStone, u0 + 6, top - Y0 - 0.75, -v1 - 0.2 - i * 0.4, 0, false);
  }
  // the graveyard to the south: grave slabs and headstones under chinars
  const rnd = mulberry32(1395);
  for (let i = 0; i < 46; i++) {
    const u = -24 + (i % 9) * 5.2 + rnd() * 1.5, v = -KH.hv - 4 - Math.floor(i / 9) * 6 - rnd() * 1.5;
    const [x, z] = F.W(u, v);
    if (!inPolygon(KH_GROUNDS, x, z) || (Math.abs(u + 20) < 7 && Math.abs(v + 20.2) < 7)) continue; // clear of the small mosque
    const yy = gl(u, v) - Y0;
    add(box(0.9, 0.35, 2.0), P.limestone, u, yy, v, 0, false);
    if (rnd() < 0.6) add(box(0.6, 0.9, 0.12), P.greyStone, u, yy, v + 1.0, 0, false);
  }
  for (const [u, v, k] of [[-30, -24, 0.72], [-12, -44, 0.66], [10, -36, 0.6], [-30, -46, 0.7]]) { const [x, z] = F.W(u, v); veg.add('chinar', x, z, k); }
  // Shah-e-Hamdan Mosque at the south-west corner: grey stone, a pointed arch and a dome
  {
    const u = -20, v = -20.2, yy = gl(u, v) - Y0;
    add(box(10.4, 6.2, 10.6), P.greyStone, u, yy, v);
    add(archPlate(3.2, 4.6, 0.3), P.darkStone, u + 5.25, yy, v, Math.PI / 2, false);
    add(cyl(3.2, 3.2, 1.2, 20), P.greyStone, u, yy + 6.2, v);
    add(dome(3.4, 20), P.greyStone, u, yy + 7.4, v);
    add(cyl(0.12, 0.05, 1.6, 6), P.gold, u, yy + 10.7, v, 0, false);
  }
  // the river front: made ground out to the Jhelum's OSM edge, faced with a stone embankment wall that
  // rises straight out of the water, a railing on top, and the ghat steps down to the river at the north
  {
    const rings = waterRings(osm, KH.x - 60, KH.z, 260);
    const wet = (u, v) => { const [x, z] = F.W(u, v); return rings.some((p) => inPolygon(p, x, z)); };
    const top = G - 0.5 - Y0, bot = WL - 1.4 - Y0, edge = [];
    for (let v = -58; v <= 40; v += 4) {
      let u = -30;
      while (u > -90 && !wet(u, v)) u -= 0.5;
      edge.push([Math.min(u + 0.6, -32), v]);
    }
    const outline = [[-30, edge[0][1]], ...edge, [-30, edge[edge.length - 1][1]]];
    add(prism(outline, top - 3, top), P.lawn, 0, 0, 0, 0, false);
    for (let i = 0; i + 1 < edge.length; i++) {
      const [ua, va] = edge[i], [ub, vb] = edge[i + 1], len = Math.hypot(ub - ua, vb - va), ry = Math.atan2(vb - va, ub - ua);
      add(box(len + 0.3, top - bot + 0.35, 1.2), P.greyStone, (ua + ub) / 2 + 0.4, bot, (va + vb) / 2, ry, false);
      add(box(len + 0.3, 0.9, 0.1), P.black, (ua + ub) / 2 + 0.9, top + 0.35, (va + vb) / 2, ry, false);
    }
    const [ug] = edge[Math.round((24 + 58) / 4)], n = Math.max(4, Math.round((top - (WL - Y0)) / 0.32));
    for (let i = 0; i < n; i++) add(box(1.0 + i * 0.45, 0.32, 6), P.greyStone, ug - 0.5 - i * 0.225, top - 0.32 * (i + 1), 24, 0, false);
  }

  // night: lamps at the gate and the platform, the windows lit dimly from inside
  for (const [u, v] of [[KH.hu + 3, 6], [KH.hu + 3, -6], [24, 20], [24, -20], [-KH.hu - 3, 0]]) {
    const [x, z] = F.W(u, v);
    lights.add(x, Y0 + 4.5, z, '#ffd9a0', 1.0, 0);
  }
  exclusions.push({ poly: KH_GROUNDS, pad: 3 });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(KH_GROUNDS, x, z));
  l.labelY = Y0; l.labelH = 40;
}

// ---------------------------------------------------------------- Dastgeer Sahib (tier 2)
// OSM way 680716362: 36.3 x 29.4 m, the long side on 154.6°; Masjid Dastgeer Sahib (way 680716360) beside it
function buildDastgeer({ P, group, by, hAt, lights, exclusions, m }) {
  const l = by.dastgeer;
  const F = axisFrame(-1620, 232.2, 154.6);
  const HU = 18.1, HV = 14.7;
  const G = highest(hAt, F, -HU, HU, -HV, HV);
  const g = F.group(G + 1.3);
  g.name = 'dastgeer';
  group.add(g);
  const add = (geo, mm, u, y, v, ry = 0, cast = true) => { const o = M(geo, mm, u, y, -v, ry, cast); g.add(o); return o; };
  const plaster = mat({ color: '#ebe6dc', roughness: 0.8 });
  add(box(2 * HU, 4, 2 * HV), P.greyStone, 0, -4, 0, 0, false);
  add(box(2 * HU - 0.6, 10, 2 * HV - 0.6), plaster, 0, 0, 0);
  // green-framed arched windows below, square ones above
  for (const [len, ry, ou, ov] of [[2 * HU, 0, 0, -HV + 0.3], [2 * HU, Math.PI, 0, HV - 0.3], [2 * HV, -Math.PI / 2, HU - 0.3, 0], [2 * HV, Math.PI / 2, -HU + 0.3, 0]]) {
    const n = Math.floor(len / 3.6);
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (len / n) * (i + 0.5), du = Math.cos(ry) * t, dv = -Math.sin(ry) * t;
      add(archPlate(2.0, 4.6, 0.16), m.greenPaint, ou + du, 0.6, ov + dv, ry, false);
      add(archPlate(1.5, 4.2, 0.2), m.dark, ou + du, 0.75, ov + dv, ry, false);
      add(box(1.9, 1.5, 0.18), m.greenPaint, ou + du, 6.6, ov + dv, ry, false);
      add(box(1.4, 1.1, 0.22), m.dark, ou + du, 6.8, ov + dv, ry, false);
    }
  }
  add(box(2 * HU + 0.8, 0.6, 2 * HV + 0.8), P.whitewash, 0, 9.6, 0, 0, false); // cornice over the carved brackets
  for (let t = -HU + 1; t <= HU - 1; t += 1.6) for (const s of [-1, 1]) add(box(0.25, 0.8, 0.9), m.deodar, t, 9.0, s * (HV + 0.1), 0, false);
  add(hipRoof(2 * HU + 3, 2 * HV + 3, 4.2), P.tinSilver, 0, 10.2, 0);
  // the two-tier timber lantern on the ridge, with a little onion dome and a gilt finial
  const lu = -HU + 9;
  add(box(4.4, 2.4, 4.4), m.deodar, lu, 12.4, 0);
  windowBand(sub(g, lu, 0, 0), m.dark, 4.45, 4.45, 12.8, 1.4, 1.4, 0.08);
  add(taper(6.4, 6.4, 3.2, 3.2, 1.0), P.tinSilver, lu, 14.8, 0);
  add(box(2.8, 1.8, 2.8), m.deodar, lu, 15.8, 0);
  add(taper(4.4, 4.4, 1.6, 1.6, 0.8), P.tinSilver, lu, 17.6, 0);
  add(lathe([[0, 0], [0.9, 0.2], [1.0, 0.7], [0.5, 1.4], [0.1, 1.9], [0, 2.0]], 12), P.darkStone, lu, 18.4, 0);
  add(lathe([[0, 0], [0.14, 0.1], [0.08, 1.6], [0.2, 1.9], [0, 2.4]], 8), P.gold, lu, 20.3, 0, 0, false);
  // the mosque beside it (OSM way 680716360), north-west of the shrine
  {
    const F2 = axisFrame(-1634.7, 202.2, 336.5), G2 = highest(hAt, F2, -11.5, 11.5, -11.5, 11.5);
    const g2 = F2.group(G2 + 0.6);
    group.add(g2);
    g2.add(M(box(23, 2.2, 23), P.greyStone, 0, -2.2, 0, 0, false));
    g2.add(M(box(22, 8, 22), plaster, 0, 0, 0));
    windowBand(g2, m.dark, 22.05, 22.05, 1.4, 3, 3.4);
    windowBand(g2, m.dark, 22.05, 22.05, 5.2, 1.6, 3.4);
    g2.add(M(hipRoof(24.5, 24.5, 4), P.tinGreen, 0, 8, 0));
  }
  { const [x, z] = F.W(HU + 3, 0); lights.add(x, G + 5, z, '#ffe2b0', 1.0, 0); }
  exclusions.push({ poly: [[-HU - 2, -HV - 2], [HU + 2, -HV - 2], [HU + 2, HV + 2], [-HU - 2, HV + 2]].map(([u, v]) => F.W(u, v)), pad: 4 });
  exclusions.push({ x: -1634.7, z: 202.2, r: 18 });
  l.labelY = G + 1.3; l.labelH = 24;
}

// ---------------------------------------------------------------- Aali Masjid (tier 2)
// OSM way 676609274: 61.6 x 30.8 m on 357.8° (the qibla wall west), red hipped roof; the fountain (way
// 1197731978) north-east of it in Aali Masjid Park
function buildAali({ P, group, by, hAt, veg, lights, dynamic, exclusions, m }) {
  const l = by.aalimasjid;
  const F = axisFrame(-3770.7, -1098.1, 357.8);
  const HU = 30.8, HV = 15.4;
  const G = highest(hAt, F, -HU, HU, -HV, HV);
  const g = F.group(G + 0.8);
  g.name = 'aalimasjid';
  group.add(g);
  const add = (geo, mm, u, y, v, ry = 0, cast = true) => { const o = M(geo, mm, u, y, -v, ry, cast); g.add(o); return o; };
  const timber = mat({ color: '#6a3b22', roughness: 0.75, detail: 'wood' });
  const rail = mat({ color: '#c79a62', roughness: 0.7, detail: 'wood' });
  const roofRed = mat({ color: '#8f3a2c', roughness: 0.5, metalness: 0.4, detail: 'tin' });
  add(box(2 * HU, 2.4, 2 * HV), P.stone, 0, -2.4, 0, 0, false);
  // the hall behind its verandah, timber walls with doors and lattice windows
  add(box(2 * HU - 5, 7.2, 2 * HV - 5), timber, 0, 0, 0);
  windowBand(g, m.dark, 2 * HU - 4.95, 2 * HV - 4.95, 1.2, 4.2, 3.0, 0.1);
  posts(g, m.deodar, 2 * HU - 0.8, 2 * HV - 0.8, 7.2, 3.1, 0.22, 0);
  for (const [len, ry, ou, ov] of [[2 * HU - 0.8, 0, 0, -HV + 0.4], [2 * HU - 0.8, 0, 0, HV - 0.4], [2 * HV - 0.8, Math.PI / 2, HU - 0.4, 0], [2 * HV - 0.8, Math.PI / 2, -HU + 0.4, 0]]) {
    add(box(len, 1.0, 0.12), rail, ou, 0, ov, ry, false);
  }
  add(box(2 * HU + 0.4, 0.5, 2 * HV + 0.4), timber, 0, 7.2, 0, 0, false);
  add(hipRoof(2 * HU + 3, 2 * HV + 3, 6.5), roofRed, 0, 7.7, 0);
  // the gabled porch on the east (front) side
  add(box(8, 2.4, 5), P.stone, 0, -2.4, -HV - 2.4, 0, false);
  posts(sub(g, 0, 0, -HV - 2.4), m.deodar, 7, 4.4, 6.6, 3.5, 0.2, 0);
  add(box(8.2, 0.4, 5.6), timber, 0, 6.6, -HV - 2.2, 0, false);
  add(gable(8.6, 2.8, 6.2), roofRed, 0, 7.0, -HV - 2.0);
  // a small pavilion and spire at the middle of the ridge
  add(box(3.2, 2.2, 3.2), timber, 0, 13.4, 0);
  add(taper(4.8, 4.8, 1.2, 1.2, 1.4), roofRed, 0, 15.6, 0);
  add(taper(1.2, 1.2, 0.08, 0.08, 5.5), roofRed, 0, 17, 0);
  add(lathe([[0, 0], [0.25, 0.15], [0.12, 0.7], [0, 1.1]], 8), P.gold, 0, 22.3, 0, 0, false);
  // the fountain in the park, and the chinars in front of the hall
  {
    const [fx, fz] = [-3742.4, -1153], fy = hAt(fx, fz);
    group.add(M(cyl(5.4, 5.4, 0.6, 24), P.stone, fx, fy - 0.1, fz, 0, false));
    group.add(M(cyl(4.9, 4.9, 0.1, 24), P.channel, fx, fy + 0.42, fz, 0, false));
    dynamic.fountains.push([fx, fy + 0.8, fz, 2.4]);
  }
  for (const [u, k] of [[-22, 0.66], [9, 0.62], [26, 0.7]]) { const [x, z] = F.W(u, -HV - 17); veg.add('chinar', x, z, k); }
  { const [x, z] = F.W(0, -HV - 4); lights.add(x, G + 4, z, '#ffd9a0', 0.9, 0); }
  exclusions.push({ poly: [[-HU - 2, -HV - 4], [HU + 2, -HV - 4], [HU + 2, HV + 2], [-HU - 2, HV + 2]].map(([u, v]) => F.W(u, v)), pad: 4 });
  l.labelY = G + 0.8; l.labelH = 26;
}
