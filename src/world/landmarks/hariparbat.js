// Hari Parbat (Koh-e-Maran): the Durrani fort along its summit ridge (begun 1808 by Atta Mohammad Khan), and
// Akbar's city wall, the Nagar Nagar (1590s), round the foot of the hill with its gates Kathi Darwaza,
// Sangeen Darwaza and Bachi Darwaza. Makhdoom Sahib, on the south slope, is in makhdoom.js.
//
// Frame: u = metres east, v = metres north of the OSM summit node (7058555640). Sources:
//  - OpenStreetMap (ODbL): the fort outline (way 1197875261) with its round bastions, the inner walls that
//    part the north court from the middle court and the middle court from the south-west arm (1575197102,
//    1575197101), the outer bailey wall on the south slope (retaining wall 1575197098), the east terrace wall
//    (1575197099) and the stepped fort path from the north (1044473306). The wall: the surviving stretches in
//    relation 21876801 "Nāgar Nagar Kalāi" (ways 755795086-9 and 1575193030-3; 3.3 m thick at Kathi
//    Darwaza, about 2 m on the west), with Kathi Darwaza (755795092, its passage 755795091), Sangeen Darwaza
//    (1303624974) and Bachi Darwaza (1462842393). Where OSM maps no wall, none is built: those stretches
//    are lost under the old city. The hill's forest (way 1257113255) keeps houses off the slopes.
//  - Esri World Imagery in the same frame: the dog-leg of the fort (a narrow north part about 30 m wide, the
//    south-west arm about 39 m wide), the grassy courts, the tank in the middle court, the range along the
//    east wall, the white shrine with the blue roof, the palace block in the lower arm.
//  - Photographs on Wikimedia Commons (the fort from the Nowhatta side and from the east, the long south-east
//    wall from below, the bastion and walls from inside, the gate inside the fort; Kathi Darwaza from the
//    road, three views): buff rubble-stone curtain walls with a crenellated parapet, octagonal towers
//    standing above the wall with small windows, a timber eave and a low grassed roof; the square tower over
//    the middle of the fort. Kathi Darwaza: a 16 m block of buff ashlar and rubble on the wall line, the
//    great pointed arch recess rising nearly to the top, the passage arch inside it with three inscription
//    panels and two rosettes above, blind panels on the piers, the rubble wall on either side about 9 m high.
//    No photographs were used for Sangeen and Bachi Darwaza; they follow Kathi Darwaza's style at their OSM size.
import * as THREE from 'three';
import { M, box, cyl, pyramid, hipRoof, steps, axisFrame, prism, inPolygon, nearPolygon, nearLine, archPts, archedSlab, archBand, archPlate, settleUnder } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

export const PEAK = [34.1059639, 74.8161];
/** the hill's frame: u east, v north of the summit node. Makhdoom Sahib and the other slope shrines use it too. */
export function hillFrame() { const o = toWorld(PEAK[0], PEAK[1]); return axisFrame(o.x, o.z, 90); }

// the fort outline, OSM way 1197875261 (clockwise: up the west side, round the north tip, down the east side,
// along the long south-east wall to the south-west tip)
const FORT = [[-41, -69.1], [-22.2, -54.9], [13.2, -30.5], [14.6, -22.3], [15.4, -13.6], [16.2, 4.7], [16.5, 17], [16.9, 25.5], [17.3, 37.3],
  [17.6, 49.3], [17.7, 57], [17.6, 58.6], [16.3, 59.4], [15.2, 60.1], [14.4, 61], [14.3, 62.3], [14.9, 63.2], [15.6, 64.2], [16.8, 65], [17.6, 65.2],
  [19.3, 65.1], [19.7, 69.2], [26.7, 80.3], [33.9, 89.6], [42.7, 100.1], [48.8, 106.6], [47.8, 107.7], [47.4, 109.2], [48.2, 110.4], [49.2, 111.3],
  [50.3, 112.1], [51.8, 112.2], [52.6, 113.1], [55.2, 113.3], [58.9, 112.8], [63.2, 112.2], [66.7, 110.9], [69.3, 109.8], [70.4, 108.3], [70.6, 106.7],
  [70.2, 105.2], [69.5, 103.6], [68.5, 103.5], [68, 101.6], [67.6, 97.9], [66.4, 94.2], [65.8, 91.5], [65.8, 90.3], [66.6, 89.8], [67.6, 88.7],
  [68.5, 87.4], [69.2, 85.2], [69.5, 83.5], [68.9, 81.6], [67.6, 80.3], [66, 79.7], [64.1, 80], [61.9, 80.4], [60.5, 81.7], [59.8, 83.2], [59, 84.5],
  [57.3, 84.7], [54.9, 84], [51.8, 77.9], [50.3, 73.2], [51.9, 71.7], [50.3, 66.2], [49.8, 64.7], [50.2, 62.3], [50.4, 60.4], [49.4, 58.7],
  [46.9, 57.4], [46.2, 50.6], [44.1, 19.5], [42.2, 0.4], [41.4, -17], [40.4, -21.1], [36.9, -23.5], [40.4, -54], [27.1, -65.5], [-5.3, -90.6],
  [-10.4, -94.6], [-17.4, -100], [-36, -115.1], [-35.1, -116.8], [-34.2, -118.8], [-33.9, -120.4], [-35, -122.3], [-37.7, -124.7], [-40.1, -125.4],
  [-41.9, -124.6], [-43.8, -122.5], [-45.8, -119.5], [-41.9, -116.4], [-44.7, -116.1], [-62.5, -84.5]];
// the outer bailey wall round the south slope (OSM 1575197098, open) and the east terrace wall (1575197099)
const BAILEY = [[-44.7, -116.1], [-49.1, -120.1], [-50.4, -118.6], [-53.2, -120.6], [-53.8, -119.7], [-56.9, -123], [-57.8, -122.4], [-68.6, -132.3],
  [-69.6, -131.2], [-70.6, -129.8], [-72, -129.9], [-73, -130.4], [-73.9, -131.3], [-74.2, -132.6], [-74.1, -134.4], [-73, -135.2], [-71.8, -134.9],
  [-71.2, -134.3], [-66.6, -151.5], [-68.5, -152.9], [-69.3, -155.1], [-68.8, -156.8], [-67.8, -157.1], [-66.9, -156.5], [-66.2, -155.4], [-65.9, -154.1],
  [-65.2, -153], [-47.8, -156], [-40.5, -158.4], [-38.3, -161.8], [-38.2, -164.6], [-38.4, -166.6], [-37.1, -168.1], [-35.1, -169.3], [-33.2, -169.2],
  [-31, -167.9], [-30.3, -165.9], [-30.5, -162.8], [-31.2, -158.7], [-31, -156.4], [-28.8, -153.9], [-17.7, -138.5], [-15.5, -139], [-14, -138],
  [-13.5, -136.3], [-14, -134.7], [-14.7, -133.5], [-16.5, -134.2], [-20.3, -125.1], [-19.3, -120.1], [-16.8, -115.8], [-12.6, -111.1], [-12.1, -108.3],
  [-13, -104.5], [-15.1, -100.3], [-9.4, -95.6], [-6.8, -93.6], [-3.3, -91.1], [8.3, -81.8], [9.4, -80.9], [10.5, -82], [11.9, -82.3], [14.5, -82],
  [15.8, -81.1], [17.2, -79.8], [17.9, -78.3], [18, -76.5], [17.5, -74.6], [18.3, -74], [28, -66.7], [33, -64], [38.3, -60.9], [39.3, -62.4], [41.7, -61.7],
  [45.8, -64.8], [48.7, -66.9], [52.2, -67.9], [55, -68], [59.4, -67.5], [63.3, -65.6], [65.8, -62.2], [67.3, -59.1], [68.4, -54.7], [68.8, -50.7],
  [67.8, -45.3], [66.1, -41.6]];
const EAST_TERRACE = [[48.6, 1.5], [50.6, 16.8], [51.7, 17.5], [53.1, 20.1], [51.3, 21.5], [53.2, 35.5], [56.9, 38], [60.5, 43.7], [60.3, 49.5],
  [55.9, 52.9], [57.6, 61.2], [59.1, 68.7], [64, 67.8], [64.3, 73.4], [59.6, 75.4]];
// the stepped path up the ridge from the north (OSM 1044473306), arriving below the north-east tower
const FORT_PATH = [[109.8, 492.7], [105.1, 487.3], [102.7, 477.5], [99.5, 462.9], [97.9, 449.7], [96.3, 435.8], [95.1, 429.4], [91.9, 425.6], [95, 422.9],
  [99.3, 418], [102.2, 412.6], [102.7, 405.7], [100.6, 398.3], [96.7, 394.2], [92.3, 391], [86.5, 389.1], [86.4, 386.1], [84.8, 381.9], [81.4, 380.2],
  [83.1, 370.6], [82.9, 364.8], [82, 359.3], [75, 339.2], [73, 316.7], [78.2, 308.8], [74.3, 301.7], [70.8, 290], [65.8, 267.6], [60.7, 249.4],
  [61.8, 230.4], [64.9, 215.6], [64.8, 197.1], [64.8, 189.3], [67.4, 177.2], [73.8, 166], [78.6, 153.7], [87.3, 130], [88, 113.9], [77.4, 95.3], [70.7, 87.1]];
// the forest of Koh-e-Maran (OSM 1257113255): no houses on the hill
const FOREST = [[-281.4, -350.9], [-257.6, -340.1], [-242.7, -314.5], [-242.7, -295.7], [-237.8, -279], [-238.8, -261.3], [-218, -246.5], [-219, -229.7],
  [-228.9, -226.8], [-225.9, -196.2], [-268.5, -200.2], [-265.3, -164.7], [-263.5, -136.1], [-273.4, -136.1], [-258.6, -28.7], [-221, -7], [-214, -11],
  [-204, 0.7], [-142.9, 131.4], [-132.1, 145.5], [-110.3, 203], [-92.8, 203], [-106.1, 216.3], [-77.9, 240.8], [-83.7, 255.2], [-70.8, 271.1],
  [-72.2, 287.7], [-71.3, 315.8], [-78.7, 391.8], [-35.4, 385.9], [-26.3, 430.6], [-12.1, 431.5], [-3.8, 457.8], [-25.4, 466.1], [4.5, 539.7],
  [9.5, 586.9], [-6.3, 608.4], [0.3, 636.6], [16.1, 631.6], [36.9, 677.1], [33.6, 693.7], [66, 705.3], [90.2, 711.1], [110.1, 713.5], [131.7, 713.5],
  [163.3, 719.3], [192.1, 731.4], [207.4, 726], [225.7, 732.6], [309.8, 783.7], [335.5, 738.4], [353.3, 633], [358.7, 582.5], [341.4, 583.7],
  [306.1, 555.5], [229.6, 473.3], [191.3, 410.2], [170, 306.7], [195.8, 167.8], [224.3, 164.3], [231.4, -38.3], [267.8, -210.9], [106.7, -229.8],
  [78.6, -214.4], [56.6, -211.9], [32, -222.7], [5.4, -231.8], [-10.5, -234.8], [-47.6, -239.5], [-56.7, -221.5], [-83.4, -220.7], [-105, -233.1],
  [-111.9, -249.1], [-149.6, -262.3], [-159, -295], [-259.5, -352.5]];

// the surviving stretches of the Nagar Nagar, centre lines of the OSM wall areas: [line, thickness]
const NAGAR = [
  [[[-189, -501.5], [-127, -481.5]], 3.3],
  [[[-116.3, -476.7], [-94, -466.3], [-43.4, -438.9], [9.6, -424], [41.5, -420]], 3.3],
  [[[314, -338.3], [403.8, -290], [491, -246]], 3.3],
  [[[506.3, -240.3], [575, -219.6], [667.6, -189.2], [757.2, -131.8]], 3.3],
  [[[-299.4, -368.7], [-290, -389.6]], 2.4],
  [[[-306.9, -353.6], [-313.4, -340.1], [-314, -328.9]], 2.4],
  [[[-390.9, 364.5], [-389, 356.5], [-385.6, 331], [-383, 314.6], [-381, 297.4], [-376.3, 279.2], [-374.4, 265.5], [-369.6, 231.6], [-368.4, 211.8],
    [-371.4, 185.3], [-372.9, 170], [-373, 163], [-371.5, 133.9], [-370.4, 121.4], [-367.5, 94], [-360.5, 67.5]], 2.2],
  [[[-397, 380], [-402.5, 445.7], [-401.7, 456], [-391.5, 485.2], [-376, 523], [-361, 560], [-358, 572], [-324, 662], [-321, 675], [-309.5, 697.4],
    [-299.6, 730], [-298.8, 750], [-298.4, 809.4], [-295, 844.5]], 2.6],
];
const NAGAR_BASTIONS = [[-404.8, 451, 4.6], [-363.5, 566, 4.4], [-326, 668, 4.4]];
// gates: centre (hill frame), bearing of the wall through them, block length × depth, height, the iwan and passage
const GATES = [
  { id: 'kathi', lat: 34.103817, lon: 74.821493, at: [-0.85, -0.8], brg: 69.6, L: 16.3, D: 11.85, H: 13, Wi: 9.6, Hi: 12.2, di: 1.6, Wp: 5, Hp: 7, ash: 9.2, wallH: 9 },
  { id: 'sangeen', u: -393.8, v: 372.4, brg: 338.5, L: 16.5, D: 7.5, H: 11, Wi: 7.6, Hi: 9.6, di: 1.3, Wp: 4.2, Hp: 6.2, ash: 8 },
  { id: 'bachi', u: -302.8, v: -361, brg: 153.6, L: 15.5, D: 4.6, H: 8.6, Wi: 6, Hi: 7.6, di: 0.9, Wp: 3.4, Hp: 5, ash: 6.5 },
];

// court levels (m above sea level) and the walls
const LM = 1724, LN = 1716, LSW = 1718.5, WALL_H = 6.5, WALL_T = 2.2;
const CA = [13.2, -30.5], CB = [36.9, -23.5];      // inner wall between the middle court and the south-west arm
const ARM_J = [40.4, -54], ARM_D = [-0.7861, -0.6181], ARM_E = [-0.6181, 0.7861]; // arm: from its SE corner, along towards the tip, across to the NW
const CUT = 46;                                    // along the arm, where the lower (palace) court begins
const sideOf = (a, b, [u, v]) => (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]);
const armP = (a, c) => [ARM_J[0] + a * ARM_D[0] + c * ARM_E[0], ARM_J[1] + a * ARM_D[1] + c * ARM_E[1]];
const armA = (u, v) => (u - ARM_J[0]) * ARM_D[0] + (v - ARM_J[1]) * ARM_D[1];
/** the court level inside the fort at (u, v) */
function courtLevel(u, v) {
  if (v >= 66) return LN;
  if (sideOf(CA, CB, [u, v]) >= 0) return LM;
  return armA(u, v) > CUT ? LSW : LM;
}
/** Sutherland-Hodgman: the part of a polygon left of the line a→b */
function clip(poly, a, b) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = sideOf(a, b, p), sq = sideOf(a, b, q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const longLine = (a, b, k = 400) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / l, dv = (b[1] - a[1]) / l; return [[a[0] - du * k, a[1] - dv * k], [b[0] + du * k, b[1] + dv * k]]; };
function courts() {
  const north = clip(FORT, [-500, 66], [500, 66]), south = clip(FORT, [500, 66], [-500, 66]);
  const [ca, cb] = longLine(CA, CB);
  const mid = clip(south, ca, cb), arm = clip(south, cb, ca);
  const p0 = armP(CUT, -300), p1 = armP(CUT, 300);
  return [{ poly: north, y: LN }, { poly: mid, y: LM }, { poly: clip(arm, p1, p0), y: LM }, { poly: clip(arm, p0, p1), y: LSW }];
}

/** cut the hill's grid under the fort courts (before the terrain is built) */
export function planHariParbat(terrain) {
  settleUnder(terrain, hillFrame(), FORT, courtLevel, 0.8);
}

/**
 * The woods of Koh-e-Maran: almond and broadleaf scrub over the whole hill, with pines and a few chinars.
 * Called after every hill landmark has registered its keep-out areas.
 */
export function plantHill(veg, clear = []) {
  const F = hillFrame();
  let s = 1585;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let u = -290; u < 370; u += 13) for (let v = -360; v < 790; v += 13) {
    const pu = u + (rnd() - 0.5) * 13, pv = v + (rnd() - 0.5) * 13;
    if (rnd() > 0.7 || !inPolygon(FOREST, pu, pv)) continue;
    const [x, z] = F.W(pu, pv), r = rnd();
    if (clear.some((l) => Math.hypot(x - l.x, z - l.z) < 28)) continue;
    // mostly the light orchard tree (almond and scrub) and pines; chinars are costly, so only a few
    if (r < 0.6) veg.add('orchard', x, z, 1.05 + rnd() * 0.4);
    else if (r < 0.88) veg.add('pine', x, z, 0.45 + rnd() * 0.3);
    else veg.add('chinar', x, z, 0.42 + rnd() * 0.24);
  }
}

export function buildHariParbat({ P, group, by, hAt, isWater, veg, lights, dynamic, exclusions }) {
  const F = hillFrame();
  const root = F.group(0);
  root.name = 'hariparbat';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
  const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  const fortStone = mat({ color: '#b0946c', roughness: 0.95, detail: 'rubble', emissive: '#ffc887', emissiveIntensity: 0 });
  const wallStone = mat({ color: '#8f7453', roughness: 0.95, detail: 'rubble' });
  const ashlar = mat({ color: '#a8895c', roughness: 0.88, detail: 'stone', emissive: '#ffcf96', emissiveIntensity: 0 });
  const panel = mat({ color: '#957a52', roughness: 0.9, detail: 'stone' });
  const inscr = mat({ color: '#574c40', roughness: 0.9 });
  const dark = mat({ color: '#1c1915', roughness: 0.9, emissive: '#ffb25c', emissiveIntensity: 0 });
  const roofMud = mat({ color: '#77714f', roughness: 1 });
  const plaster = mat({ color: '#cdbd9c', roughness: 0.9, detail: 'stone', detailScale: 2 });
  const tinBlue = mat({ color: '#3f6f9c', roughness: 0.45, metalness: 0.5, detail: 'tin' });
  const tinRust = mat({ color: '#7d5743', roughness: 0.5, metalness: 0.4, detail: 'tin' });
  dynamic.glow.push({ mat: fortStone, k: 0.3 }, { mat: ashlar, k: 0.18 }, { mat: dark, k: 0.7 });

  /**
   * A wall along a polyline in pieces of about `step` m: each piece runs from base() up to top(), `t` thick, its
   * centre `off` m left of the line. Merlons, when given, sit on the side `mSide` (+1 left, -1 right).
   */
  function wallRun(pts, closed, { t, top, base, off = 0, m, merlon, mSide = 1, step = 4, skip }) {
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [ua, va] = pts[i], [ub, vb] = pts[(i + 1) % pts.length];
      const L = Math.hypot(ub - ua, vb - va);
      if (L < 0.05) continue;
      const du = (ub - ua) / L, dv = (vb - va) / L, nu = -dv, nv = du, ry = Math.atan2(dv, du);
      const k = Math.max(1, Math.round(L / step)), len = L / k;
      for (let j = 0; j < k; j++) {
        const s = (j + 0.5) * len, cu = ua + du * s + nu * off, cv = va + dv * s + nv * off;
        if (skip && skip(cu, cv)) continue;
        const y1 = top(cu, cv, nu, nv, i * 31 + j), y0 = base(cu, cv, nu, nv);
        add(box(len + 0.14, y1 - y0, t), m, cu, y0, cv, ry);
        if (!merlon) continue;
        const mo = mSide * (t / 2 - merlon.t / 2);
        for (let q = merlon.gap / 2; q < len; q += merlon.gap) {
          const mu = cu + du * (q - len / 2) + nu * mo, mv = cv + dv * (q - len / 2) + nv * mo;
          add(box(merlon.w, merlon.h, merlon.t), m, mu, y1, mv, ry, false);
        }
      }
    }
  }
  const ringLow = (u, v, r) => { let lo = Infinity; for (let a = 0; a < 6.28; a += 0.7) lo = Math.min(lo, gL(u + Math.cos(a) * r, v + Math.sin(a) * r)); return lo; };

  // ------------------------------------------------ the fort: courts, curtain walls, towers, keep
  const C = courts();
  for (const c of C) {
    let lo = Infinity;
    for (const [u, v] of c.poly) lo = Math.min(lo, gL(u, v));
    add(prism(c.poly, Math.min(lo, c.y) - 1.5, c.y), P.grass, 0, 0, 0, 0, false);
  }
  let area = 0;
  for (let i = 0; i < FORT.length; i++) { const [a, b] = FORT[i], [c, d] = FORT[(i + 1) % FORT.length]; area += a * d - c * b; }
  const inSgn = area > 0 ? 1 : -1; // the inside is on the left of the outline when it runs anticlockwise
  wallRun(FORT, true, {
    t: WALL_T, off: inSgn * (WALL_T / 2 - 0.15), m: fortStone, // outer face just proud of the court floors step: 4, mSide: -inSgn,
    merlon: { w: 0.95, h: 1.1, t: 0.6, gap: 1.9 },
    top: (u, v, nu, nv) => courtLevel(u + nu * inSgn * 3, v + nv * inSgn * 3) + WALL_H,
    base: (u, v, nu, nv) => Math.min(gL(u - nu * inSgn * 2.5, v - nv * inSgn * 2.5), courtLevel(u + nu * inSgn * 3, v + nv * inSgn * 3)) - 1.5,
  });
  // octagonal towers with a timber eave and a low grassed roof
  const TOWERS = [[-40.2, -120.6, 5.2], [40.4, -54, 4.4], [-62.5, -84.5, 3.8], [65.4, 84.6, 4.8], [66.9, 107, 4.2], [50, 110.4, 2.9], [15.7, 62.6, 2.3], [50.6, 64.5, 2.6]];
  for (const [u, v, r] of TOWERS) {
    const L = courtLevel(u, v), y0 = Math.min(ringLow(u, v, r), L) - 1.5, y1 = L + WALL_H + (r > 3.5 ? 4 : 2.6);
    add(cyl(r * 1.05, r, y1 - y0, 8), fortStone, u, y0, v, Math.PI / 8);
    add(cyl(r + 0.65, r + 0.65, 0.3, 8), P.wood, u, y1, v, Math.PI / 8, false);
    add(cyl(r + 0.55, r * 0.3, r > 3.5 ? 1.1 : 0.8, 8), roofMud, u, y1 + 0.3, v, Math.PI / 8, false);
    for (let k = 0; k < 8; k += 2) {
      const a = ((k + 0.5) * Math.PI) / 4 + 0.3 * k;
      add(box(0.7, 1.0, 0.3), dark, u + Math.cos(a) * (r - 0.05), y1 - 2.4, v + Math.sin(a) * (r - 0.05), a + Math.PI / 2, false);
    }
  }
  // the square tower over the middle of the fort
  const KU = 32.5, KV = -13.5, KS = 9, KTOP = LM + 14;
  {
    const y0 = Math.min(ringLow(KU, KV, 6), LM) - 1;
    add(box(KS, KTOP - y0, KS), fortStone, KU, y0, KV, 0.07);
    const c = Math.cos(0.07), s = Math.sin(0.07);
    const at = (x, z) => [KU + x * c + z * s, KV - (-x * s + z * c)]; // tower-local (x along u, z along -v) → (u, v)
    for (let i = -3; i <= 3; i++) for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = fx ? fx * (KS / 2 - 0.3) : i * 1.25, z = fz ? fz * (KS / 2 - 0.3) : i * 1.25, [mu, mv] = at(x, z);
      add(box(fx ? 0.6 : 0.8, 1.1, fx ? 0.8 : 0.6), fortStone, mu, KTOP, mv, 0.07, false);
    }
    for (const [fx, fz, ry] of [[1, 0, Math.PI / 2], [-1, 0, Math.PI / 2], [0, 1, 0], [0, -1, 0]]) for (const y of [KTOP - 3, KTOP - 7.5]) for (const o of [-2, 2]) {
      const [mu, mv] = at(fx ? fx * (KS / 2 + 0.02) : o, fz ? fz * (KS / 2 + 0.02) : o);
      add(box(0.8, 1.2, 0.2), dark, mu, y, mv, ry + 0.07, false);
    }
  }
  // inner walls: north court | middle court (with steps down), middle court | arm (with a gate), and the
  // retaining wall where the arm drops to the palace court (with steps)
  const cutPts = (poly, pred) => poly.filter(([u, v]) => pred(u, v)).sort((a, b) => a[0] - b[0]);
  {
    const [a, b] = cutPts(C[0].poly, (u, v) => Math.abs(v - 66) < 0.01);
    const gap = 31.5;
    for (const [u0, u1] of [[a[0] + 1, gap - 1.6], [gap + 1.6, b[0] - 1]]) add(box(u1 - u0, LM + 3.2 - (LN - 1), 1.6), fortStone, (u0 + u1) / 2, LN - 1, 66.3);
    const st = new THREE.Group(); st.position.set(gap, LM, -66); root.add(st);
    steps(st, P.stone, 2.6, Math.round((LM - LN) / 0.3), (LM - LN) / Math.round((LM - LN) / 0.3), 0.4);
  }
  {
    const L = Math.hypot(CB[0] - CA[0], CB[1] - CA[1]), du = (CB[0] - CA[0]) / L, dv = (CB[1] - CA[1]) / L, ry = Math.atan2(dv, du);
    for (const [s0, s1] of [[0, L / 2 - 1.6], [L / 2 + 1.6, L]]) add(box(s1 - s0, 5.2, 1.6), fortStone, CA[0] + du * (s0 + s1) / 2, LM - 1, CA[1] + dv * (s0 + s1) / 2, ry);
    // the gate between them: an arched doorway under a raised head
    const gu = CA[0] + (du * L) / 2, gv = CA[1] + (dv * L) / 2;
    add(archedSlab(4.4, 6.2, [[0, 2.6, 3.8]], 1.9), fortStone, gu, LM, gv, ry);
  }
  {
    const pts = cutPts(C[3].poly, (u, v) => Math.abs(armA(u, v) - CUT) < 0.1);
    if (pts.length >= 2) {
      const [a, b] = [pts[0], pts[pts.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, ry = Math.atan2(dv, du);
      const sc = [...armP(CUT, 20)], sMid = (sc[0] - a[0]) * du + (sc[1] - a[1]) * dv;
      for (const [s0, s1] of [[0.5, sMid - 1.6], [sMid + 1.6, L - 0.5]]) add(box(s1 - s0, LM + 1.0 - (LSW - 0.6), 1.6), fortStone, a[0] + du * (s0 + s1) / 2, LSW - 0.6, a[1] + dv * (s0 + s1) / 2, ry);
      const n = Math.round((LM - LSW) / 0.3), st = new THREE.Group();
      st.position.set(sc[0], LM, -sc[1]); st.rotation.y = Math.atan2(-ARM_D[0], ARM_D[1]); root.add(st);
      steps(st, P.stone, 2.6, n, (LM - LSW) / n, 0.4);
    }
  }
  // the middle court: the tank and the range along the east wall; the shrine with the blue roof at the arm's head
  {
    const [tu, tv, tw, td] = [29, 38.5, 13, 15];
    add(box(tw - 1.2, 0.3, td - 1.2), P.channel, tu, LM - 0.2, tv, 0, false);
    for (const [w, d, u, v] of [[tw, 0.6, tu, tv - td / 2 + 0.3], [tw, 0.6, tu, tv + td / 2 - 0.3], [0.6, td, tu - tw / 2 + 0.3, tv], [0.6, td, tu + tw / 2 - 0.3, tv]]) add(box(w, 0.55, d), P.stone, u, LM - 0.1, v, 0, false);
    const [a, b] = [[38.1, -4], [41.7, 47]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const cu = (a[0] + b[0]) / 2, cv = (a[1] + b[1]) / 2;
    add(box(L, 4.2, 4.2), plaster, cu, LM, cv, ry);
    add(box(L + 0.4, 0.45, 4.6), roofMud, cu, LM + 4.2, cv, ry, false);
    for (let s = -L / 2 + 3; s < L / 2 - 2; s += 5.5) {
      const du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L;
      add(box(1.1, 2.2, 0.2), dark, cu + du * s + dv * 2.1, LM, cv + dv * s - du * 2.1, ry, false);
    }
    const [su, sv] = [14, -38.5], SL = courtLevel(su, sv);
    add(box(6, 4.2, 6), P.whitewash, su, SL, sv);
    add(box(1.4, 2.4, 0.2), dark, su, SL, sv + 3.02, 0, false);
    add(pyramid(7.6, 3.2), tinBlue, su, SL + 4.2, sv);
    add(cyl(0.18, 0.1, 1.1, 6), P.gold, su, SL + 7.4, sv, 0, false);
    add(cyl(0.05, 0.05, 8, 4), P.wood, su + 4.5, SL, sv + 2, 0, false);
    add(new THREE.PlaneGeometry(1.6, 1.0).translate(0.8, 0, 0), P.saffronCloth, su + 4.5, SL + 7.4, sv + 2, 0, false);
  }
  // the palace court in the lower arm: a walled compound round a two-storey block with a tin roof
  {
    const ry = Math.atan2(ARM_D[1], ARM_D[0]);
    const [pu, pv] = armP(67, 21);
    add(box(20, 7.6, 14), fortStone, pu, LSW, pv, ry);
    add(hipRoof(21.4, 15.4, 3), tinRust, pu, LSW + 7.6, pv, ry);
    for (let s = -8; s <= 8; s += 3.2) for (const y of [1.3, 4.9]) for (const c of [-1, 1]) {
      const wu = pu + ARM_D[0] * s + ARM_E[0] * c * 7.02, wv = pv + ARM_D[1] * s + ARM_E[1] * c * 7.02;
      add(box(1.0, 1.5, 0.2), dark, wu, LSW + y, wv, ry, false);
    }
    const ring = [[52, 5], [94, 5], [94, 35], [52, 35]].map(([a, c]) => armP(a, c));
    wallRun(ring, true, { t: 0.8, m: fortStone, top: () => LSW + 2.8, base: () => LSW - 0.3, skip: (u, v) => Math.hypot(u - armP(52, 20)[0], v - armP(52, 20)[1]) < 2 });
  }
  // the fort gate on the east side, where the path from the north arrives
  {
    const [a, b] = [[54.9, 84], [51.8, 77.9]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L;
    const ry = Math.atan2(dv, du), gu = (a[0] + b[0]) / 2 - dv * inSgn * -1.6, gv = (a[1] + b[1]) / 2 + du * inSgn * -1.6;
    const y0 = Math.min(ringLow(gu, gv, 5), LN) - 1.5;
    const g = new THREE.Group(); g.position.set(gu, y0, -gv); g.rotation.y = ry; root.add(g);
    gateway(g, { L: 8.5, D: 4.4, H: LN + WALL_H + 2.4 - y0, Wi: 4.6, Hi: LN + 5.6 - y0, di: 0.7, Wp: 2.6, Hp: LN + 3.4 - y0, ash: 0, inscr: 1 });
  }
  // the outer bailey on the south slope and the east terrace wall: lower, following the ground
  const lowWall = (pts, h, t) => wallRun(pts, false, {
    t, m: fortStone, step: 3, merlon: { w: 0.85, h: 0.9, t: 0.5, gap: 1.8 },
    top: (u, v, nu, nv) => Math.max(gL(u + nu * 3, v + nv * 3), gL(u - nu * 3, v - nv * 3)) + h,
    base: (u, v, nu, nv) => Math.min(gL(u + nu * 3, v + nv * 3), gL(u - nu * 3, v - nv * 3)) - 1.2,
  });
  lowWall(BAILEY, 4.2, 1.8);
  lowWall(EAST_TERRACE, 2.6, 1.4);
  // the stepped path up the ridge
  for (let i = 0; i + 1 < FORT_PATH.length; i++) {
    const [ua, va] = FORT_PATH[i], [ub, vb] = FORT_PATH[i + 1], L = Math.hypot(ub - ua, vb - va), ry = Math.atan2(vb - va, ub - ua);
    for (let s = 0.6; s < L; s += 1.2) { const u = ua + ((ub - ua) * s) / L, v = va + ((vb - va) * s) / L, y = gL(u, v); add(box(1.26, 0.45, 2), P.paving, u, y - 0.33, v, ry, false); }
  }

  // ------------------------------------------------ the Nagar Nagar and its gates
  const ground = (u, v, nu, nv, w) => [gL(u + nu * w, v + nv * w), gL(u - nu * w, v - nv * w)];
  for (const [line, t] of NAGAR) {
    wallRun(line, false, {
      t, m: wallStone, step: 4,
      skip: (u, v) => { const [x, z] = F.W(u, v); return isWater(x, z); },
      top: (u, v, nu, nv, k) => Math.max(...ground(u, v, nu, nv, t)) + 7.4 + (hash(k, 3) - 0.5) * 0.9,
      base: (u, v, nu, nv) => Math.min(...ground(u, v, nu, nv, t)) - 1.4,
    });
  }
  for (const [u, v, r] of NAGAR_BASTIONS) add(cyl(r * 1.06, r, gL(u, v) + 8.2 - ringLow(u, v, r) + 1.4, 12), wallStone, u, ringLow(u, v, r) - 1.4, v);
  const gateFrames = [];
  for (const G of GATES) {
    const c = G.lat ? (() => { const o = toWorld(G.lat, G.lon); return F.L(o.x, o.z); })() : [G.u, G.v];
    const Fg = axisFrame(...F.W(c[0], c[1]), G.brg);
    const [ox, oz] = G.at ? Fg.W(G.at[0], G.at[1]) : Fg.W(0, 0);
    let lo = Infinity, hi = -Infinity;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const [x, z] = Fg.W((G.at?.[0] ?? 0) + (a * G.L) / 2, (G.at?.[1] ?? 0) + (b * G.D) / 2); const h = hAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const gy = (lo + hi) / 2;
    const g = new THREE.Group(); g.position.set(ox, gy, oz); g.rotation.y = Fg.rot; group.add(g);
    gateway(g, { ...G, foot: gy - lo + 1.4 });
    gateFrames.push({ G, x: ox, z: oz, y: gy, rot: Fg.rot });
    lights.add(ox, hi + G.Hp + 0.5, oz, '#ffd59a', 0.8, 0);
  }

  /** a Mughal stone gateway in group g: x along the wall, z through the passage, ground at y = 0 */
  function gateway(g, o) {
    const { L, D, H, Wi, Hi, di, Wp, Hp } = o;
    const gm = (geo, m, x, y, z, ry = 0, cast = true) => g.add(M(geo, m, x, y, z, ry, cast));
    gm(box(L, (o.foot ?? 1.5) + 0.05, D), o.ash ? wallStone : fortStone, 0, -(o.foot ?? 1.5), 0, 0, false);
    const body = o.ash ? wallStone : fortStone;
    gm(archedSlab(L, H, [[0, Wi, Hi]], D), body, 0, 0, 0);
    gm(archedSlab(Wi + 0.1, Hi, [[0, Wp, Hp]], D - 2 * di), o.ash ? ashlar : body, 0, 0, 0);
    for (const s of [-1, 1]) {
      const fz = s * (D / 2 + 0.07), bz = s * (D / 2 - di + 0.04);
      gm(archBand(Wi + 1.5, Hi + 0.6, Wi, Hi, 0.16), o.ash ? ashlar : body, 0, 0, fz, 0, false);
      gm(archBand(Wp + 0.8, Hp + 0.4, Wp, Hp, 0.1), o.ash ? ashlar : body, 0, 0, s * (D / 2 - di + 0.06), 0, false);
      for (let i = 0; i < (o.inscr ?? 3); i++) {
        const n = o.inscr ?? 3, w = Math.min(1.8, (Wi - 1.4) / n - 0.25);
        gm(box(w, 0.72, 0.06), inscr, (i - (n - 1) / 2) * (w + 0.25), Hp + 0.95, bz, 0, false);
      }
      for (const sx of [-1, 1]) gm(new THREE.CylinderGeometry(0.34, 0.34, 0.14, 12).rotateX(Math.PI / 2), panel, sx * (Wp / 2 + 0.75), Hp + 0.15, bz, 0, false);
      if (!o.ash) continue;
      // ashlar facing on the piers, with blind panels: a plain one low down, an arched niche above
      const pw = (L - Wi) / 2 - 0.75, px = Wi / 2 + 0.75 + pw / 2;
      for (const sx of [-1, 1]) {
        gm(box(pw, o.ash, 0.12), ashlar, sx * px, 0, fz, 0, false);
        gm(box(pw * 0.7, o.ash * 0.32, 0.05), panel, sx * px, 0.7, fz + s * 0.08, 0, false);
        gm(archPlate(pw * 0.62, o.ash * 0.42, 0.05), panel, sx * px, o.ash * 0.43, fz + s * 0.08, 0, false);
      }
    }
  }

  // ------------------------------------------------ houses, trees, lights, label
  const W = (pts) => pts.map(([u, v]) => F.W(u, v));
  const fortW = W(FORT), baileyW = W(BAILEY);
  const nagarW = NAGAR.map(([line, t]) => [W(line), t]);
  const gateW = gateFrames.map(({ G, x, z }) => [x, z, Math.max(G.L, G.D) / 2 + 3]);
  exclusions.push({ x: F.x0, z: F.z0, r: 0, test: (x, z) => inPolygon(fortW, x, z) || nearPolygon(fortW, x, z, 10) || nearLine(baileyW, x, z, 6) });
  exclusions.push({ x: F.x0, z: F.z0, r: 0, test: (x, z) => nagarW.some(([l, t]) => nearLine(l, x, z, t / 2 + 2.5)) || gateW.some(([gx, gz, r]) => Math.hypot(x - gx, z - gz) < r) });
  exclusions.push({ x: F.x0, z: F.z0, r: 0, procOnly: true, poly: W(FOREST) });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(fortW, x, z) || nearPolygon(fortW, x, z, 2.5) || nearLine(baileyW, x, z, 2) || nagarW.some(([l, t]) => nearLine(l, x, z, t / 2 + 1)));
  for (const [u, v, s] of [[24, 8, 0.55], [25, 56, 0.5], [41, 92, 0.5], [-30, -95, 0.5], [2, -60, 0.45]]) { const [x, z] = F.W(u, v); veg.points.chinar.push({ x, z, s, y: courtLevel(u, v) }); }
  // floodlights below the walls
  for (let i = 0; i < FORT.length; i += 6) {
    const [ua, va] = FORT[i], [ub, vb] = FORT[(i + 1) % FORT.length], L = Math.hypot(ub - ua, vb - va) || 1, nu = (-(vb - va) / L) * -inSgn, nv = ((ub - ua) / L) * -inSgn;
    const [x, z] = F.W(ua + nu * 5, va + nv * 5);
    lights.add(x, courtLevel(ua, va) + 2, z, '#ffcf8a', 1.2, 0);
  }

  const l = by.hariparbat;
  if (l) { const [x, z] = F.W(KU, KV); l.x = x; l.z = z; l.labelY = LM; l.labelH = KTOP - LM + 6; }
  const kd = by.kathidarwaza, k = gateFrames.find((f) => f.G.id === 'kathi');
  if (kd && k) { kd.x = k.x; kd.z = k.z; kd.labelY = k.y; kd.labelH = k.G.H + 4; }
}
