// Hari Parbat's three slope shrines (tier 2, a light pass): the Sharika Devi temple on the hill's north-west
// face, Akhund Mullah Shah's ruined mosque on the south slope east of Makhdoom Sahib, and Gurdwara Chatti
// Patshahi at the foot of the hill by Kathi Darwaza. Each sits on its OSM footprint, with the layout read off
// Esri World Imagery and the look taken from one Commons photograph.
//
// Sharika Devi (Chakreshwar). Frame: u east, v north of the middle of OSM way 459914907 (27 × 32 m, a ragged
// west side against the rock). Imagery: a court with ranges on the south, east and north (grey and red tin
// roofs) and the domed pavilion on its east side. Photograph "Sharika Peeth Chakreswar Temple 03": the
// white ribbed beehive dome with orange arched dormers on four white pillars, a red cloth canopy hung over
// the vermilion-smeared Shila, salmon-red ranges with timber verandahs on both sides. "Main Entrance 01":
// the stone stair up from the west between a rubble wall and the salmon range.
//
// Akhund Mullah Shah mosque (Dara Shikoh, 1649). Frame: u along 81.3° (east), v north of the middle of OSM
// way 755696840, the outer of multipolygon 20021028 (26.2 × 24.7 m), with its inner court 1462627203
// (14.6 × 10.7 m); the walled grounds east of it from the site outline 755696841 and imagery (a grassed
// court about 53 × 36 m with a big chinar). Photograph "Akhund Mulla Shah's Mosque -003" (ASI): grey
// limestone ashlar on a moulded plinth with a carved frieze, blind pointed-arch panels with doors and small
// windows, slender corner shafts rising above a coped parapet, a tall iwan at the east end, and the ruined
// rubble drum of the dome over the prayer hall.
//
// Gurdwara Chatti Patshahi. Frame: u along 344° (up the compound, about north), v to its left (west), from
// the middle of OSM way 680716364, which maps the whole compound (95 m long). Imagery: the main building
// across the north end with its dome, the marble court south of it, a block at the south end. Photograph
// "Gurdwara Chatti Patshahi, also called Gurdwara Patshai Chevin, Srinagar 01" (2023): a white two-storey
// front with a yellow porch canopy, chhatri towers at its corners, an arcaded upper storey and drum under a
// white ribbed onion dome, two gold-clad Nishan Sahibs before it, a white marble court with grey lines, and
// shelters with red tin roofs on yellow posts along the sides.
import * as THREE from 'three';
import { M, box, cyl, pyramid, hipRoof, lathe, axisFrame, prism, inPolygon, nearPolygon, nearLine, archPlate, archedSlab, settleUnder } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

// ------------------------------------------------ plans
const SH = { o: [34.1086086, 74.8161154], brg: 90 }, YS = 1652.2;
const SH_PLAN = [[-3.6, -13.1], [-4.8, -14], [-6.1, -13.3], [-7.3, -11.5], [-6.6, -9.8], [-5.2, -8.8], [-3.7, -9.3], [-3.2, -2.8], [-2.4, 0.8], [-2.4, 3.3],
  [-1.8, 6.2], [-1.1, 12.7], [-2.6, 14.5], [-2.1, 17.3], [0.1, 18.1], [1.8, 17.1], [22.9, 18.7], [23.7, -12.9], [4.5, -13.3]];
const SH_STAIR = { u: -7.0, v: -11.3, w: 2.6 };

const AK = { o: [34.1035022, 74.8171736], brg: 81.3 }, YA = 1628.8;
const AK_PLINTH = [[-14.4, -13.5], [14.3, -13.5], [14.3, 13.5], [-14.4, 13.5]];
const AK_GROUNDS = [[13.1, 12.3], [13.1, 21], [66, 21], [66, -15], [13.1, -15], [13.1, -12.3]]; // the rubble wall round the court east of it
const AK_SITE = [[-27.6, -41.5], [-27.2, -19], [-26.4, 22.6], [147.3, 20.2], [147.2, 13.4], [146.6, -12.4], [142.2, -12.6], [125.4, -13.4], [125.8, -26.9],
  [91.3, -28.3], [90.4, -39.1]];

const CP = { o: [34.1029692, 74.8220076], brg: 344 }, YC = 1601.4;
const CP_SITE = [[32.3, -16.4], [14.8, -17.4], [-39.8, -15.5], [-60.7, 9.8], [-36.8, 9.8], [-7.5, 12], [31.3, 13.4], [35, 2.8], [31.4, 1.5]];

const frameOf = ({ o, brg }) => { const w = toWorld(o[0], o[1]); return axisFrame(w.x, w.z, brg); };

/** cut the slope under Sharika Devi's court and the Akhund mosque's plinth (before the terrain is built) */
export function planHillShrines(terrain) {
  settleUnder(terrain, frameOf(SH), SH_PLAN, () => YS, 0.6);
  settleUnder(terrain, frameOf(AK), AK_PLINTH, () => YA, 0.6);
}

/** calls cb(u, v, ry) at evenly spaced points just outside the faces of the box u0..u1 × v0..v1 */
function faces(u0, u1, v0, v1, gap, cb, sides = 'srbf') {
  for (const s of sides) {
    const onU = s === 's' || s === 'l', a = onU ? u0 : v0, b = onU ? u1 : v1, n = Math.max(1, Math.floor((b - a) / gap));
    for (let i = 0; i < n; i++) {
      const t = a + ((b - a) * (i + 0.5)) / n;
      if (s === 's') cb(t, v0 - 0.03, 0, i, n);
      else if (s === 'l') cb(t, v1 + 0.03, 0, i, n);
      else if (s === 'b') cb(u0 - 0.03, t, Math.PI / 2, i, n);
      else cb(u1 + 0.03, t, Math.PI / 2, i, n);
    }
  }
}

export function buildHillShrines({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  veg.keepOut = veg.keepOut || [];
  const glow = (m, k) => dynamic.glow.push({ mat: m, k });
  const win = mat({ color: '#221f1b', roughness: 0.6, emissive: '#ffd49a', emissiveIntensity: 0 });
  glow(win, 0.8);

  /** a frame's root group, its add(), ground lookup and a stair that runs down from `top` along ±u until it meets the ground */
  const site = (def, name) => {
    const F = frameOf(def), root = F.group(0);
    root.name = name;
    group.add(root);
    const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
    const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
    const flight = (u0, v, dir, width, top, m, side) => {
      for (let i = 0, y = top - 0.3; i < 40 && y > gL(u0 + dir * (i * 0.45 + 0.22), v) - 0.15; i++, y -= 0.3) {
        const u = u0 + dir * (i * 0.45 + 0.22), g = gL(u, v) - 0.8;
        add(box(0.46, y - g, width), m, u, g, v, 0, false);
        if (side) for (const k of [-1, 1]) add(box(0.46, y + 0.85 - g, 0.35), side, u, g, v + k * (width / 2 + 0.17), 0, false);
      }
    };
    const plinth = (outline, top, m, sink = 1.2) => {
      let lo = Infinity;
      for (const [u, v] of outline) lo = Math.min(lo, gL(u, v));
      add(prism(outline, Math.min(lo, top) - sink, top), m, 0, 0, 0);
    };
    const keep = (outline, padHouse, padTree, extra = () => false) => {
      const w = outline.map(([u, v]) => F.W(u, v)), [x0, z0] = F.W(0, 0);
      exclusions.push({ x: x0, z: z0, r: 0, test: (x, z) => inPolygon(w, x, z) || nearPolygon(w, x, z, padHouse) || extra(x, z) });
      veg.keepOut.push((x, z) => inPolygon(w, x, z) || nearPolygon(w, x, z, padTree) || extra(x, z));
    };
    const light = (u, y, v, c, k) => { const [x, z] = F.W(u, v); lights.add(x, y, z, c, k, 0); };
    const label = (l, u, v, y, h) => { if (!l) return; const [x, z] = F.W(u, v); l.x = x; l.z = z; l.labelY = y; l.labelH = h; };
    return { F, root, add, gL, flight, plinth, keep, light, label };
  };

  // ================================================================ Sharika Devi
  {
    const { F, add, gL, flight, plinth, keep, light, label } = site(SH, 'sharika');
    const salmon = mat({ color: '#d98a74', roughness: 0.85, detail: 'stone', detailScale: 2, emissive: '#e8a080', emissiveIntensity: 0 });
    const white = mat({ color: '#f1ede4', roughness: 0.6, emissive: '#fff3dc', emissiveIntensity: 0 });
    const orange = mat({ color: '#e0743a', roughness: 0.6 });
    const sindoor = mat({ color: '#c8451d', roughness: 0.55 });
    const rubble = mat({ color: '#7f7a70', roughness: 0.95, detail: 'rubble' });
    glow(salmon, 0.06); glow(white, 0.25);

    plinth(SH_PLAN, YS, rubble);
    add(prism(SH_PLAN, YS - 0.15, YS), P.paving, 0, 0, 0, 0, false);
    flight(SH_STAIR.u, SH_STAIR.v, -1, SH_STAIR.w, YS, P.stone, rubble);

    // the ranges round the court: two storeys, timber verandahs facing in
    const range = (u0, u1, v0, v1, h, roofs, front) => {
      add(box(u1 - u0, h, v1 - v0), salmon, (u0 + u1) / 2, YS, (v0 + v1) / 2);
      faces(u0, u1, v0, v1, 2.8, (u, v, ry) => { add(archPlate(1.0, 1.8, 0.08), win, u, YS + 1.0, v, ry, false); add(archPlate(1.0, 1.8, 0.08), win, u, YS + 1.0 + h / 2, v, ry, false); });
      add(box(u1 - u0 + 0.3, 0.25, v1 - v0 + 0.3), P.woodLight, (u0 + u1) / 2, YS + h / 2, (v0 + v1) / 2, 0, false);
      const L = (u1 - u0) / roofs.length;
      roofs.forEach((m, i) => add(hipRoof(L + 0.8, v1 - v0 + 1.6, 1.8), m, u0 + L * (i + 0.5), YS + h, (v0 + v1) / 2));
      if (front) { // verandah posts along the court side
        const [fu0, fu1, fv] = front;
        for (let u = fu0 + 0.3; u <= fu1; u += 2.4) for (const y of [0, h / 2]) add(cyl(0.12, 0.12, h / 2, 6), P.wood, u, YS + y, fv, 0, false);
        add(box(fu1 - fu0, 0.9, 0.08), P.woodLight, (fu0 + fu1) / 2, YS + h / 2 + 0.25, fv, 0, false); // balcony rail
      }
    };
    range(-3.2, 23.6, -13, -6.6, 6.4, [P.tinSilver, P.tinRed], [-2, 18, -5.6]);
    range(-1, 22.9, 12.6, 18.4, 6, [P.tinSilver, P.tinSilver]);
    range(20.4, 23.6, -6.6, 12.6, 6.4, [P.tinRed]);

    // the pavilion over the Shila: four pillars, the beehive dome with orange dormers, the red canopy
    const cu = 15, cv = 4;
    for (const [du, dv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(cyl(0.45, 0.4, 4.6, 12), white, cu + du * 3.3, YS, cv + dv * 3.3);
    add(box(8.4, 0.6, 8.4), white, cu, YS + 4.6, cv);
    add(box(8.7, 0.22, 8.7), orange, cu, YS + 4.62, cv, 0, false);
    add(box(9.4, 0.25, 9.4), white, cu, YS + 5.2, cv, 0, false);
    add(lathe([[3.4, 0], [3.45, 1.1], [3.3, 2.5], [2.9, 3.8], [2.2, 4.9], [1.3, 5.7], [0.45, 6.2], [0, 6.35]], 24), white, cu, YS + 5.45, cv);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI + (k * Math.PI) / 2, du = Math.cos(a) * 3.05, dv = Math.sin(a) * 3.05;
      add(box(2.0, 2.4, 1.0), orange, cu + du, YS + 5.45, cv + dv, a + Math.PI / 2);
      add(archPlate(1.3, 2.0, 0.08), win, cu + du * 1.17, YS + 5.6, cv + dv * 1.17, a + Math.PI / 2, false);
      add(archPlate(1.7, 2.3, 0.06), orange, cu + du * 1.16, YS + 5.5, cv + dv * 1.16, a + Math.PI / 2, false);
    }
    add(cyl(0.12, 0.04, 1.6, 6), P.gold, cu, YS + 11.7, cv, 0, false);
    const canopy = add(box(6.2, 0.08, 9.2), P.cloth, cu - 6.1, YS + 4.55, cv, 0, false);
    canopy.rotation.z = 0.32;
    add(box(0.08, 0.45, 9.2), P.cloth, cu - 9.05, YS + 3.2, cv, 0, false);
    // the Shila: a boulder smeared in vermilion under the canopy
    add(shila(), sindoor, cu - 5.4, YS - 0.4, cv);
    // flags
    for (const [u, v, h] of [[2, 10, 9], [19, -4.5, 11]]) {
      add(cyl(0.06, 0.05, h, 5), P.wood, u, YS, v, 0, false);
      add(planeFlag(1.8, 1.1), P.saffronCloth, u, YS + h - 1.2, v, 0, false);
    }

    light(cu, YS + 4, cv, '#ffcf80', 0.9);
    light(8, YS + 3.5, 10, '#fff1d6', 0.6);
    // a big tree by the stair, as in the entrance photo
    { const [x, z] = F.W(-10, -5); veg.points.chinar.push({ x, z, s: 0.6, y: gL(-10, -5) }); }
    const stairW = [F.W(SH_STAIR.u, SH_STAIR.v), F.W(SH_STAIR.u - 9, SH_STAIR.v)];
    keep(SH_PLAN, 6, 2, (x, z) => nearLine(stairW, x, z, 3));
    label(by.sharika, cu, cv, YS, 13);
  }

  // ================================================================ Akhund Mullah Shah mosque
  {
    const { F, add, gL, flight, plinth, keep, light, label } = site(AK, 'akhund');
    const ashlar = mat({ color: '#a39d90', roughness: 0.9, detail: 'stone', emissive: '#ffe0b8', emissiveIntensity: 0 });
    const panel = mat({ color: '#8c877c', roughness: 0.92, detail: 'stone' });
    const frieze = mat({ color: '#77736b', roughness: 0.9, detail: 'stone', detailScale: 3 });
    const rubble = mat({ color: '#7b6a57', roughness: 0.95, detail: 'rubble' });
    glow(ashlar, 0.15);
    const H = 7.2;

    plinth(AK_PLINTH, YA, P.greyStone, 1.5);
    add(box(29.1, 0.45, 27.4), frieze, -0.05, YA - 0.6, 0, 0, false); // the carved band round the plinth
    add(box(14.7, 0.1, 11), P.paving, 0.15, YA, -0.3, 0, false);       // the court floor
    flight(14.3, 0, 1, 7, YA, P.greyStone, P.greyStone);

    // the four ranges round the court (OSM inner way 1462627203)
    const ranges = [[-13.2, -7.2, -12.3, 12.3], [7.5, 13.1, -12.3, 12.3], [-7.2, 7.5, 5.2, 12.3], [-7.2, 7.5, -12.3, -5.8]];
    for (const [u0, u1, v0, v1] of ranges) {
      add(box(u1 - u0, H, v1 - v0), ashlar, (u0 + u1) / 2, YA, (v0 + v1) / 2);
      add(box(u1 - u0 - 0.8, 0.12, v1 - v0 - 0.8), P.grass, (u0 + u1) / 2, YA + H, (v0 + v1) / 2, 0, false); // grassed roof
    }
    // outer faces: blind arched panels, a door or a window in each; the east end is the iwan
    faces(-13.2, 13.1, -12.3, 12.3, 4.1, (u, v, ry, i, n) => {
      const east = ry !== 0 && u > 0;
      if (east && Math.abs(v) < 4.5) return;
      add(archPlate(2.6, 5.2, 0.12), panel, u, YA + 0.7, v, ry, false);
      if (i % 2 === 0) add(archPlate(1.3, 3.0, 0.16), win, u, YA + 0.75, v, ry, false);
      else add(archPlate(0.6, 1.1, 0.16), win, u, YA + 3.6, v, ry, false);
    });
    // court faces: an iwan in the middle of each side, panels either side
    faces(-7.2, 7.5, -5.8, 5.2, 3.6, (u, v, ry, i, n) => {
      const mid = i === Math.floor(n / 2);
      const s = ry === 0 ? (v < 0 ? 0.06 : -0.06) : (u < 0 ? 0.06 : -0.06); // these face into the court
      const [pu, pv] = ry === 0 ? [u, v + s] : [u + s, v];
      add(archPlate(mid ? 3.2 : 2.0, mid ? 5.4 : 3.8, 0.14), mid ? win : panel, pu, YA + 0.1, pv, ry, false);
    });
    // parapet, coping and the slender corner shafts
    add(box(26.9, 0.35, 25.2), frieze, -0.05, YA + H - 0.45, 0, 0, false);
    for (const [u0, u1, v0, v1] of ranges) add(box(u1 - u0 + 0.2, 0.55, v1 - v0 + 0.2), ashlar, (u0 + u1) / 2, YA + H, (v0 + v1) / 2, 0, false);
    for (const [u, v] of [[-13.2, -12.3], [-13.2, 12.3], [13.1, -12.3], [13.1, 12.3], [13.5, -4.6], [13.5, 4.6]]) {
      add(cyl(0.5, 0.42, H + 1.6, 8), ashlar, u, YA, v);
      add(pyramid(0.9, 1.1, 8), ashlar, u, YA + H + 1.6, v, 0, false);
    }
    // the iwan at the east end: a tall frame standing above the parapet round a deep pointed arch
    add(box(1.0, 9.2, 8.6), ashlar, 13.55, YA, 0);
    add(archPlate(6.4, 8.2, 0.1), panel, 14.08, YA + 0.1, 0, Math.PI / 2, false);
    add(archPlate(5.0, 7.4, 0.14), win, 14.1, YA + 0.1, 0, Math.PI / 2, false);
    // the broken drum of the dome over the prayer hall
    for (let k = 0; k < 16; k++) {
      if (k === 11 || k === 12) continue; // a breach
      const a = (k / 16) * Math.PI * 2, h = 2.2 + 0.9 * Math.abs(Math.sin(k * 2.3)) - (k === 10 || k === 13 ? 1.2 : 0);
      add(box(1.2, h, 0.7), rubble, -10.2 + Math.cos(a) * 2.6, YA + H, Math.sin(a) * 2.6, a + Math.PI / 2);
    }
    add(archPlate(0.9, 1.5, 0.75), win, -10.2 + 2.6, YA + H + 0.4, 0, Math.PI / 2, false);

    // the rubble wall round the grounds to the east, stepping with the slope, with a gate on the south
    for (let i = 0; i + 1 < AK_GROUNDS.length; i++) {
      const [ua, va] = AK_GROUNDS[i], [ub, vb] = AK_GROUNDS[i + 1], L = Math.hypot(ub - ua, vb - va), n = Math.ceil(L / 4);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, u = ua + (ub - ua) * t, v = va + (vb - va) * t;
        if (Math.abs(v + 15) < 0.1 && u > 53 && u < 58) continue;
        const g = gL(u, v);
        add(box(L / n + 0.1, 2.4, 0.8), rubble, u, g - 0.6, v, Math.atan2(vb - va, ub - ua), false);
      }
    }
    for (const [u, v, ry] of [[32, -15, 0], [66, 6, Math.PI / 2]]) add(archedSlab(6, 4.4, [[0, 2.8, 3.3]], 0.9), rubble, u, gL(u, v) - 0.4, v, ry);
    // the chinar in the grounds
    for (const [u, v, s] of [[30, 3, 0.8], [44, 12, 0.55]]) { const [x, z] = F.W(u, v); veg.points.chinar.push({ x, z, s, y: gL(u, v) }); }

    light(0, YA + 3, 0, '#ffe0b0', 0.6);
    light(16, YA + 4, 0, '#ffe0b0', 0.6);
    keep(AK_SITE, 4, 1);
    label(by.akhund, 0, 0, YA, 10);
  }

  // ================================================================ Gurdwara Chatti Patshahi
  {
    const { add, plinth, keep, light, label } = site(CP, 'chattipatshahi');
    const marble = mat({ color: '#f0ede6', roughness: 0.4, detail: 'marble', emissive: '#fff6e4', emissiveIntensity: 0 });
    const court = mat({ color: '#dcd8cf', roughness: 0.5, detail: 'paving' });
    const yellow = mat({ color: '#d9b64a', roughness: 0.5, metalness: 0.3, detail: 'tin' });
    const paint = mat({ color: '#d6a73a', roughness: 0.6 });
    glow(marble, 0.2);

    plinth(CP_SITE, YC, court, 0.8);
    const B = [12, 31, -15.5, 12.5], [bu0, bu1, bv0, bv1] = B, bu = (bu0 + bu1) / 2, bv = (bv0 + bv1) / 2;
    const block = (u0, u1, v0, v1, y, h) => add(box(u1 - u0, h, v1 - v0), marble, (u0 + u1) / 2, y, (v0 + v1) / 2);

    // the two-storey base, windows round it, the porch canopy on its front (south) face
    block(bu0, bu1, bv0, bv1, YC, 8.6);
    for (const y of [YC + 1.2, YC + 5.4]) faces(bu0, bu1, bv0, bv1, 3.0, (u, v, ry) => add(archPlate(1.2, 2.2, 0.08), win, u, y, v, ry, false));
    add(box(bu1 - bu0 + 0.5, 0.3, bv1 - bv0 + 0.5), marble, bu, YC + 4.3, bv, 0, false);
    add(box(bu1 - bu0 + 0.3, 0.8, bv1 - bv0 + 0.3), marble, bu, YC + 8.6, bv, 0, false);
    for (let v = -7.5; v <= 6.5; v += 3.5) add(cyl(0.16, 0.16, 3.5, 8), paint, 8.8, YC, v, 0, false);
    add(hipRoof(4.2, 15.6, 0.9), yellow, 10.3, YC + 3.5, -0.5);

    // corner towers with chhatris
    const chhatri = (u, v, y, r) => {
      for (const [du, dv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(cyl(0.12, 0.12, r * 1.4, 6), marble, u + du * r * 0.75, y, v + dv * r * 0.75, 0, false);
      add(box(r * 1.9, 0.25, r * 1.9), marble, u, y + r * 1.4, v, 0, false);
      add(lathe([[r * 0.8, 0], [r * 0.95, r * 0.35], [r * 0.85, r * 0.8], [r * 0.45, r * 1.25], [r * 0.12, r * 1.5], [0, r * 1.6]], 12), marble, u, y + r * 1.65, v);
      add(cyl(0.06, 0.02, r * 0.8, 5), P.gold, u, y + r * 3.2, v, 0, false);
    };
    for (const [u, v, front] of [[bu0 + 1.6, bv0 + 1.6, 1], [bu0 + 1.6, bv1 - 1.6, 1], [bu1 - 1.4, bv0 + 1.4, 0], [bu1 - 1.4, bv1 - 1.4, 0]]) {
      const h = front ? 3.2 : 1.2;
      add(box(3.0, h, 3.0), marble, u, YC + 9.4, v);
      if (front) add(archPlate(1.0, 1.9, 0.08), win, u - 1.53, YC + 10.0, v, Math.PI / 2, false);
      chhatri(u, v, YC + 9.4 + h, front ? 1.5 : 1.1);
    }

    // the arcaded upper storeys and the onion dome
    const cu = 21, cv = -1.5;
    block(cu - 6.5, cu + 6.5, cv - 6.5, cv + 6.5, YC + 9.4, 4.4);
    faces(cu - 6.5, cu + 6.5, cv - 6.5, cv + 6.5, 4.3, (u, v, ry) => add(archPlate(2.4, 3.3, 0.1), win, u, YC + 9.7, v, ry, false));
    add(box(13.8, 0.6, 13.8), marble, cu, YC + 13.8, cv, 0, false);
    for (const [du, dv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) chhatri(cu + du * 5.8, cv + dv * 5.8, YC + 14.4, 0.8);
    add(cyl(4.4, 4.4, 3.4, 16), marble, cu, YC + 14.4, cv);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(archPlate(1.3, 2.4, 0.1), win, cu + Math.cos(a) * 4.42, YC + 14.8, cv + Math.sin(a) * 4.42, a + Math.PI / 2, false); }
    add(lathe([[4.0, 0], [4.7, 0.9], [5.0, 2.1], [4.8, 3.3], [4.1, 4.4], [3.0, 5.3], [1.7, 6.0], [0.6, 6.6], [0.3, 7.0], [0, 7.2]], 28), marble, cu, YC + 17.8, cv);
    add(lathe([[0.5, 0], [0.55, 0.4], [0.3, 0.9], [0.12, 1.1], [0.1, 2.2], [0, 2.4]], 10), P.gold, cu, YC + 25.0, cv, 0, false);

    // the Nishan Sahibs before it
    for (const v of [-11.5, 9.5]) {
      add(cyl(0.28, 0.14, 30, 8), P.gold, 5.5, YC, v);
      add(planeFlag(3.6, 2.4), P.saffronCloth, 5.5, YC + 26.8, v, 0, false);
      add(pyramid(0.5, 0.9, 4), P.gold, 5.5, YC + 30, v, 0, false);
    }
    // shelters along the court's sides, and the block at the south end of the compound
    for (const [v0, v1] of [[7.6, 11.4], [-15.2, -11.4]]) {
      for (let u = -22; u <= 3; u += 3.6) for (const v of [v0 + 0.3, v1 - 0.3]) add(cyl(0.11, 0.11, 2.8, 6), paint, u, YC, v, 0, false);
      add(hipRoof(26.6, v1 - v0 + 1, 0.8), P.tinRed, -9.5, YC + 2.8, (v0 + v1) / 2);
    }
    add(box(18, 7, 17), P.whitewash, -41, YC, -4);
    faces(-50, -32, -12.5, 4.5, 3.2, (u, v, ry) => { for (const y of [YC + 1, YC + 4.4]) add(archPlate(1.1, 1.9, 0.08), win, u, y, v, ry, false); });
    add(box(18.4, 0.7, 17.4), P.whitewash, -41, YC + 7, -4, 0, false);

    light(cu, YC + 20, cv, '#fff1d6', 1.2);
    for (const u of [-18, -4, 8]) light(u, YC + 4, -2, '#ffe9b8', 0.7);
    keep(CP_SITE, 3, 1);
    label(by.chattipatshahi, cu, cv, YC, 25);
  }
}

/** a boulder about 3 m across and 2 m high, lumpy, sunk a little into the floor */
function shila() {
  const g = new THREE.IcosahedronGeometry(2.0, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 2.1 + 0.7) * Math.cos(z * 1.7) + 0.08 * Math.sin(y * 3.3);
    p.setXYZ(i, x * k * 1.1, Math.max(-0.4, y * k * 0.8) + 0.4, z * k * 0.9);
  }
  g.computeVertexNormals();
  return g;
}
/** a flag w × h hanging off a pole at x = 0 */
const planeFlag = (w, h) => new THREE.PlaneGeometry(w, h).translate(w / 2, 0, 0);
