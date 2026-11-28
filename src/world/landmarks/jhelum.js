// The Jhelum riverfront in the old city: Pathar Masjid, Budshah's tomb and the Raghunath Mandir, each with
// its stretch of stone embankment and a ghat down to the water.
//
// Pathar Masjid (Naev Masheed), tier 1. Frame: u = metres east (the facade faces the river), v = metres
// north, from the middle of OSM way 460796437 (62.1 m north-south by 21.1 m east-west, on 92°). Sources:
//  - OpenStreetMap (ODbL): the building, with the central bay projecting 2.4 m on the east; the garden in
//    front of it (leisure=park, way 56249808); the Jhelum's polygons for the bank.
//  - Esri World Imagery: the pale, low roof on the OSM outline; the garden in four lawns with a chinar in
//    each, split by a cross of paths; the lawn strip between the garden and the river with a small pavilion
//    on the bank about 25 m south of the axis.
//  - Wikipedia ("Pathar Mosque"): built by Nur Jahan in 1623, nine arches on the facade with the central
//    one larger, no pyramidal roof.
//  - Photographs on Wikimedia Commons ("Pathar Masjid in Srinagar", "Pathar Masjid srinagar"): the grey
//    stone facade, about 8 m high, read with the 62 m OSM length as the scale (bays 6.5 m apart); each
//    side bay a pointed arch about 3.3 m wide in a framed recess under a row of small panels; the central
//    pishtaq about 13 m high, flat-topped, with a 6 m arch recess over a smaller doorway; the low two-step
//    roof behind the cornice; the paved path to the central arch between hedges.
//
// Budshah's tomb (the tomb of Zain-ul-Abidin's mother) and the Raghunath Mandir are tier 2, built lightly.
//  - Budshah: OSM's tomb node and dome relation (21042227, no members) sit 12 to 23 m south of the
//    five domes in the imagery, so the tomb stands where the imagery has it, square to the walls of the
//    Mazar-i-Salatin graveyard (OSM way 755696809). Its look comes from "Budshah's Tomb at Srinagar" and the
//    INTACH photo from the Jhelum front: brick walls with framed pointed-arch panels and lattice windows, a
//    pent eave, a big dome on a drum with blind arches and four smaller ones at the corners. The royal
//    enclosure north-west of it, on the old temple plinth, has a stone wall of niches round the graves.
//  - Raghunath: the compound is OSM way 1528353163 (the temple node 9104633693 is inside it). The temple
//    follows a 1912 photograph from the river ("Beyond the Pir Panjal"): an arcaded hall on the river
//    wall, a tall ribbed shikhara over the sanctum behind, smaller spires at the corners.
import * as THREE from 'three';
import { M, box, cyl, dome, taper, hipRoof, lathe, posts, axisFrame, holedWall, arches, archPts, archBand, archPlate, inPolygon, prism, settleUnder } from './kit.js';
import { mat } from '../materials.js';
import { mulberry32 } from '../../core/geo.js';

// ---------------------------------------------------------------- frames and levels
const PM = { x: -2697.8, z: 341.0, brg: 92, hu: 10.55, hv: 31.05 };
const PM_GL = 1594.0; // the garden and forecourt (the DEM reads 1597–1598 under the mosque, about 1590 at the garden's east end)
const PM_WK = 1590.2; // the riverside walk below the garden
/** the garden (OSM way 56249808) in the mosque frame */
const PM_GARDEN = [[19.2, -31.4], [73.7, -31.4], [73.7, 26.3], [16.2, 32.5]];
/** the terrace the mosque and garden stand on */
const PM_TERRACE = [[-PM.hu - 1.5, -33.5], [73.7, -33.5], [73.7, 33.5], [-PM.hu - 1.5, 33.5]];
const PM_WALK = [[73.7, -45], [112, -45], [112, 40], [73.7, 40]];
const pmFrame = () => axisFrame(PM.x, PM.z, PM.brg);

const BT = { x: -2659.4, z: -11.5, brg: 217.9 }; // u towards the river (south-west), v along it (south-east)
const RG = { x: -2712, z: 1043, brg: 91.6 }; // u east towards the river, v north
/** Raghunath's compound (OSM way 1528353163) in its frame */
const RG_COMPOUND = [[10.8, 16.2], [-29.8, 20.9], [-35, -8.6], [10.8, -16.5], [12.7, 15.8]];

export function planJhelum(terrain) {
  const F = pmFrame();
  settleUnder(terrain, F, PM_TERRACE, () => PM_GL, 0.8);
  settleUnder(terrain, F, PM_WALK, () => PM_WK, 0.6);
}

// ---------------------------------------------------------------- shared helpers
let bankGrass = null;
const BANK_GRASS = () => (bankGrass ??= mat({ color: '#5b6f42', roughness: 0.95, detail: 'turf' }));
/** OSM water rings near (x, z) as [[x, z], …] polygons */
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
/** the river's surface near (x, z): the lowest OSM water-polygon vertex height close by (the surface is interpolated between them) */
function waterLevel(osm, x, z, R = 120) {
  let lo = Infinity;
  for (const w of osm.water) for (const r of w.rings) {
    if (!r.h) continue;
    for (let i = 0; i < r.pts.length; i += 2) if (Math.hypot(r.pts[i] - x, -r.pts[i + 1] - z) < R) lo = Math.min(lo, r.h[i / 2]);
  }
  return lo === Infinity ? null : lo;
}
/** lowest ground under a frame rectangle or outline (sampled) */
function lowest(hAt, F, outline) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of outline) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  let lo = Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const [x, z] = F.W(u0 + ((u1 - u0) * i) / 8, v0 + ((v1 - v0) * j) / 8); lo = Math.min(lo, hAt(x, z)); }
  return lo;
}
function highest(hAt, F, u0, u1, v0, v1) {
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const [x, z] = F.W(u0 + ((u1 - u0) * i) / 4, v0 + ((v1 - v0) * j) / 4); hi = Math.max(hi, hAt(x, z)); }
  return hi;
}
/** a frame group added to the scene plus an `add(geo, mat, u, y, v, ry, cast)` that places parts in frame coordinates */
function frameGroup(group, F, y0, name) {
  const g = F.group(y0);
  g.name = name;
  group.add(g);
  const add = (geo, mm, u, y, v, ry = 0, cast = true) => { const o = M(geo, mm, u, y - y0, -v, ry, cast); g.add(o); return o; };
  return { g, add };
}

/**
 * A stretch of stone embankment: made ground from the inland line u = uIn out to the river's OSM edge
 * (found by marching +u from uIn at each v), grassed, with a paved walk along a wall that rises from below
 * the water, a parapet, and ghats (steps down to the water, out from the wall) at the given v. For `ext`
 * metres beyond each end the wall carries on along the bank with its top on the ground. Parts go through
 * `add` in world heights. Returns the made ground's edge as [[u, v], …].
 */
function embankment(add, F, rings, P, hAt, { v0, v1, uIn, top, wl, step = 3, reach = 70, ghats = [], ext = 0, walk = 4.5 }) {
  const wet = (u, v) => { const [x, z] = F.W(u, v); return rings.some((p) => inPolygon(p, x, z)); };
  const edgeAt = (v, from) => {
    let u = from;
    while (u < from + reach && !wet(u, v)) u += 0.5;
    return u >= from + reach ? null : Math.max(u + 0.4, from + 1.5);
  };
  const edge = [];
  for (let v = v0; v <= v1 + 1e-6; v += step) { const u = edgeAt(v, uIn); if (u !== null) edge.push([u, v]); }
  if (edge.length < 2) return edge;
  const bot = wl - 1.6;
  // the made ground: stone faces, a lawn on top, the paved walk along the wall
  add(prism([[uIn, edge[0][1]], ...edge, [uIn, edge[edge.length - 1][1]]], bot, top - 0.02), P.greyStone, 0, 0, 0, 0, false);
  add(prism([[uIn, edge[0][1]], ...edge.map(([u, v]) => [u - walk, v]), [uIn, edge[edge.length - 1][1]]], top - 0.06, top + 0.02), BANK_GRASS(), 0, 0, 0, 0, false);
  add(prism([...edge, ...edge.map(([u, v]) => [u - walk, v]).reverse()], top - 0.05, top + 0.04), P.paving, 0, 0, 0, 0, false);
  // the wall, made-ground stretch first, then the stretches either side that follow the bank
  const run = [];
  for (let v = v0 - ext; v < v0 - 1e-6; v += step) { const u = edgeAt(v, uIn - 25); if (u !== null) run.push([u, v, Math.min(top, Math.max(wl + 1.0, hAt(...F.W(u - 2.5, v))))]); }
  for (const [u, v] of edge) run.push([u, v, top]);
  for (let v = v1 + step; v <= v1 + ext + 1e-6; v += step) { const u = edgeAt(v, uIn - 25); if (u !== null) run.push([u, v, Math.min(top, Math.max(wl + 1.0, hAt(...F.W(u - 2.5, v))))]); }
  const inGhat = (v) => ghats.some((gh) => Math.abs(v - gh.v) < gh.w / 2);
  for (let i = 0; i + 1 < run.length; i++) {
    const [ua, va, ta] = run[i], [ub, vb, tb] = run[i + 1], len = Math.hypot(ub - ua, vb - va), ry = Math.atan2(vb - va, ub - ua) - Math.PI / 2;
    if (len > step * 3) continue; // a gap where the bank leaves the search range
    const um = (ua + ub) / 2, vm = (va + vb) / 2, t = (ta + tb) / 2;
    add(box(1.1, t - bot + 0.05, len + 0.3), P.greyStone, um + 0.15, bot, vm, ry, false);
    add(box(1.4, 0.3, len + 0.3), P.limestone, um + 0.1, t - 0.3, vm, ry, false); // coping
    if (!inGhat(vm)) add(box(0.45, 0.8, len + 0.3), P.greyStone, um - 0.2, t, vm, ry, false); // parapet
  }
  for (const gh of ghats) {
    let best = edge[0];
    for (const e of edge) if (Math.abs(e[1] - gh.v) < Math.abs(best[1] - gh.v)) best = e;
    const ue = best[0], n = Math.max(4, Math.round((top - wl) / 0.3) + 2);
    for (let i = 0; i < n; i++) add(box(0.9 + i * 0.42, 0.3, gh.w), P.greyStone, ue + (0.9 + i * 0.42) / 2 - 0.2, top - 0.3 * (i + 1), gh.v, 0, false);
  }
  return edge;
}

export function buildJhelum({ app, P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const { osm } = app;
  const dark = mat({ color: '#17130f', roughness: 0.9, emissive: '#ffc77a', emissiveIntensity: 0 });
  dynamic.glow.push({ mat: dark, k: 0.22 });
  veg.keepOut = veg.keepOut || [];
  buildPathar({ P, group, by, hAt, osm, veg, lights, exclusions, dark });
  buildBudshah({ P, group, by, hAt, osm, veg, lights, exclusions, dark });
  buildRaghunath({ P, group, by, hAt, osm, veg, lights, exclusions, dark });
}

// ---------------------------------------------------------------- Pathar Masjid
function buildPathar({ P, group, by, hAt, osm, veg, lights, exclusions, dark }) {
  const l = by.patharmasjid;
  const F = pmFrame();
  const { hu: HU, hv: HV } = PM;
  const Y0 = PM_GL + 0.9; // top of the plinth
  const { g, add } = frameGroup(group, F, Y0, 'patharmasjid');
  const stone = mat({ color: '#958c7e', roughness: 0.9, detail: 'stone' });
  const panel = mat({ color: '#80786c', roughness: 0.92, detail: 'stone' });
  const roof = mat({ color: '#a19d94', roughness: 0.65, metalness: 0.25, detail: 'tin' });
  const hedge = mat({ color: '#2e5523', roughness: 0.95, detail: 'lawn' });

  // ---------- the terrace: forecourt and garden, a stone retaining wall where the ground falls away
  const base = lowest(hAt, F, PM_TERRACE) - 1.5;
  add(prism(PM_TERRACE, base, PM_GL - 0.05), stone, 0, 0, 0, 0, false);
  add(prism([[-HU - 1.5, -33.5], [19, -33.5], [19, 33.5], [-HU - 1.5, 33.5]], PM_GL - 0.06, PM_GL + 0.02), P.paving, 0, 0, 0, 0, false);
  // the garden: four lawns round a cross of paths, a hedged path on the axis to the central arch
  const GU0 = 19.2, GU1 = 73.7, GV0 = -31.4, GV1 = 29.4, CU = 46.5;
  for (const [u0, u1] of [[GU0 + 2, CU - 1.6], [CU + 1.6, GU1 - 2]]) for (const [v0, v1] of [[GV0 + 2, -2.2], [2.2, GV1 - 2]]) {
    add(prism([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], PM_GL - 0.04, PM_GL + 0.06), P.lawn, 0, 0, 0, 0, false);
    // flower bed at the lawn's inner corner, hedges along the axis path
    add(box(u1 - u0 - 2, 0.75, 0.7), hedge, (u0 + u1) / 2, PM_GL, v0 < 0 ? v1 - 0.5 : v0 + 0.5, 0, false);
  }
  add(prism(PM_GARDEN, PM_GL - 0.05, PM_GL + 0.03), P.path, 0, 0, 0, 0, false);
  for (const s of [-1, 1]) for (const k of [0.25, 0.75]) {
    const u = GU0 + (GU1 - GU0) * k, v = s * 15;
    const [x, z] = F.W(u, v);
    veg.add('chinar', x, z, 0.66 + (k < 0.5 ? 0.05 : 0) + (s > 0 ? 0.03 : 0));
  }
  // a low stone kerb with railings round the garden
  for (const [u0, v0, u1, v1] of [[GU0, GV0 - 2, GU1, GV0 - 2], [GU0, GV1 + 2, GU1, GV1 + 2], [GU1 - 0.3, GV0 - 2, GU1 - 0.3, -2.5], [GU1 - 0.3, 2.5, GU1 - 0.3, GV1 + 2]]) {
    const len = Math.hypot(u1 - u0, v1 - v0), ry = Math.atan2(v1 - v0, u1 - u0);
    add(box(len, 0.5, 0.4), P.limestone, (u0 + u1) / 2, PM_GL, (v0 + v1) / 2, ry, false);
    add(box(len, 0.7, 0.06), P.black, (u0 + u1) / 2, PM_GL + 0.5, (v0 + v1) / 2, ry, false);
  }

  // ---------- the mosque: plinth and steps
  const H = 8.1, PW = 10, PH = 13.2, PD = 2.4; // facade height; pishtaq width, height, projection
  add(box(2 * HU + 1.2, Y0 - PM_GL + 0.3, 2 * HV + 1.2), stone, 0, PM_GL - 0.3, 0, 0, false);
  add(box(PD + 0.8, Y0 - PM_GL + 0.3, PW + 1.2), stone, HU + (PD + 0.8) / 2, PM_GL - 0.3, 0, 0, false);
  for (let i = 0; i < 3; i++) add(box(0.4, (Y0 - PM_GL) * (1 - i / 3), 7), stone, HU + PD + 1.0 + i * 0.4, PM_GL, 0, 0, false);

  // the body: a stone core behind the arcade, the dim prayer hall seen through the arches
  const bay = (2 * HV - PW) / 8;
  add(box(2 * HU - 2.6, H, 2 * HV), stone, -1.3, Y0, 0);
  add(box(1.0, 5.2, 2 * HV - 1), dark, HU - 2.1, Y0, 0, 0, false);
  // east facade: eight side bays, each a pointed arch in a framed recess under a row of small panels
  const wallU = HU - 0.6;
  const holes = [archPts(0, 0, 3.6, 5.5)]; // the doorway at the back of the pishtaq
  for (let i = 0; i < 8; i++) {
    const v = (i < 4 ? -1 : 1) * (PW / 2 + bay * ((i % 4) + 0.5));
    holes.push(archPts(-v, 0, 3.3, 4.7));
    add(holedWall(5.2, 6.3, [archPts(0, 0, 3.3, 4.7)], 0.12), panel, HU + 0.02, Y0, v, -Math.PI / 2, false); // the framed recess, a shade darker
    add(archBand(4.0, 5.3, 3.3, 4.7, 0.18), stone, HU + 0.1, Y0, v, -Math.PI / 2, false);
    for (const dv of [-1.6, 0, 1.6]) add(box(0.14, 0.9, 1.25), panel, HU + 0.02, Y0 + 6.55, v + dv, 0, false);
  }
  add(holedWall(2 * HV, H, holes, 1.2), stone, wallU, Y0, 0, -Math.PI / 2, false);
  for (const s of [-1, 1]) for (let k = 1; k <= 4; k++) add(box(0.35, H - 0.6, 0.55), stone, HU + 0.12, Y0, s * (PW / 2 + bay * k - (k === 4 ? 0.28 : 0)), 0, false); // pilasters between the bays
  add(box(0.5, 0.3, 2 * HV + 0.6), stone, HU + 0.15, Y0 + 5.9, 0, 0, false); // string course
  // cornice and parapet all round
  add(box(2 * HU + 0.9, 0.4, 2 * HV + 0.9), P.limestone, 0, Y0 + H - 0.85, 0, 0, false);
  add(box(2 * HU + 0.4, 0.45, 2 * HV + 0.4), stone, 0, Y0 + H - 0.45, 0, 0, false);

  // the central pishtaq: a deep arch recess over the doorway, framed, flat-topped
  {
    const u0 = HU, u1 = HU + PD;
    add(holedWall(PW, PH, [archPts(0, 0, 6.2, 9.2)], u1 - u0), stone, (u0 + u1) / 2, Y0, 0, -Math.PI / 2, false);
    add(holedWall(6.3, 9.3, [archPts(0, 0, 3.6, 5.5)], 0.4), panel, u0 + 0.2, Y0, 0, -Math.PI / 2, false); // the back of the recess
    add(box(0.4, 5.4, 3.4), dark, HU - 1.6, Y0, 0, 0, false);
    for (const dv of [-1, 0, 1]) add(box(0.15, 1.2, 1.0), dark, u0 + 0.42, Y0 + 6.6, dv * 1.25, 0, false); // grilles over the door
    add(archBand(6.9, 9.8, 6.2, 9.2, 0.2), P.limestone, u1 + 0.1, Y0, 0, -Math.PI / 2, false);
    for (const s of [-1, 1]) {
      add(box(0.3, 10.6, 0.45), P.limestone, u1 + 0.1, Y0, s * 4.0, 0, false); // the frame (alfiz) round the arch
      for (const y of [1.2, 4.6]) add(box(0.14, 2.6, 1.1), panel, u1 + 0.03, Y0 + y, s * 4.45, 0, false);
      add(archPlate(1.5, 2.6, 0.2), panel, HU + 0.4 + PD / 2, Y0 + 4.8, s * (PW / 2 + 0.05), 0, false); // blind arches on the returns
    }
    add(box(0.3, 0.4, 8.4), P.limestone, u1 + 0.1, Y0 + 10.6, 0, 0, false);
    for (const dv of [-2.4, -0.8, 0.8, 2.4]) add(box(0.14, 1.3, 1.3), panel, u1 + 0.03, Y0 + 11.0, dv, 0, false);
    add(box(u1 - u0 + 0.8, 0.45, PW + 0.6), P.limestone, (u0 + u1) / 2, Y0 + PH - 0.6, 0, 0, false);
    add(box(u1 - u0 + 0.3, 0.3, PW + 0.2), stone, (u0 + u1) / 2, Y0 + PH - 0.15, 0, 0, false);
    // its back rises above the roof as a plain screen
    add(box(1.0, PH - H, PW), stone, HU - 0.5, Y0 + H, 0, 0, false);
  }
  // the ends and the qibla wall: blind arches between pilasters
  for (const s of [-1, 1]) {
    for (const du of [-6.5, 0, 6.5]) add(archPlate(3.4, 5.2, 0.2), panel, du - 0.6, Y0 + 0.6, s * (HV + 0.05), 0, false);
  }
  for (let i = 0; i < 9; i++) add(archPlate(3.0, 5.0, 0.2), panel, -HU - 0.05, Y0 + 0.8, -HV + (2 * HV * (i + 0.5)) / 9, Math.PI / 2, false);
  // the low roof in two steps
  add(taper(2 * HU + 0.2, 2 * HV + 0.2, 2 * HU - 7, 2 * HV - 7, 1.4), roof, 0, Y0 + H - 0.1, 0);
  add(box(2 * HU - 7, 0.6, 2 * HV - 7), stone, 0, Y0 + H + 1.3, 0, 0, false);
  add(hipRoof(2 * HU - 6.2, 2 * HV - 6.2, 1.3), roof, 0, Y0 + H + 1.9, 0);

  // ---------- the riverside: a walk below the garden, the stair down to it, the bank and a ghat with its pavilion
  const WL = waterLevel(osm, ...F.W(105, 0)) ?? 1585.7;
  const rings = waterRings(osm, ...F.W(100, 0), 200);
  embankment(add, F, rings, P, hAt, { v0: -45, v1: 40, uIn: GU1, top: PM_WK, wl: WL, ghats: [{ v: -25, w: 7 }], ext: 45 });
  {
    const n = Math.round((PM_GL - PM_WK) / 0.3), rise = (PM_GL - PM_WK) / n;
    for (let i = 0; i < n; i++) add(box(0.4 * (i + 1), rise, 4.4), stone, GU1 + 0.2 * (i + 1), PM_GL - rise * (i + 1), 0, 0, false);
  }
  { // the small pavilion on the bank by the ghat
    const u = 98, v = -25;
    add(box(5.6, 0.5, 5.6), stone, u - 4, PM_WK, v, 0, false);
    const s = new THREE.Group(); s.position.set(u - 4, PM_WK + 0.5 - Y0, -v); g.add(s);
    posts(s, P.deodar, 4.8, 4.8, 3.0, 2.4, 0.14, 0);
    add(taper(6.6, 6.6, 1.2, 1.2, 1.6), P.tinGreen, u - 4, PM_WK + 3.5, v);
  }

  // night: lamps on the forecourt, the garden paths and the walk; the hall glows through the arches
  for (const [u, v, y] of [[15, 6, PM_GL], [15, -6, PM_GL], [46.5, 30.5, PM_GL], [46.5, -32.5, PM_GL], [72, 4, PM_GL], [72, -4, PM_GL], [88, 20, PM_WK], [88, -50, PM_WK], [88, 45, PM_WK]]) {
    const [x, z] = F.W(u, v);
    lights.add(x, y + 3.2, z, '#ffd9a0', 0.9, 0);
  }
  const site = [[-HU - 6, -36], [74, -36], [74, -47], [115, -47], [115, 42], [74, 42], [74, 36], [-HU - 6, 36]];
  const poly = site.map(([u, v]) => F.W(u, v));
  exclusions.push({ poly, pad: 2 });
  veg.keepOut.push((x, z) => inPolygon(poly, x, z));
  l.labelY = Y0; l.labelH = 18;
}

// ---------------------------------------------------------------- Budshah's tomb (tier 2)
function buildBudshah({ P, group, by, hAt, osm, veg, lights, exclusions, dark }) {
  const l = by.budshah;
  const F = axisFrame(BT.x, BT.z, BT.brg);
  const S = 7.6; // half the base
  const G = highest(hAt, F, -S - 2, S + 2, -S - 2, S + 2);
  const Y0 = G + 1.0;
  const { add } = frameGroup(group, F, Y0, 'budshah');
  const brick = mat({ color: '#7a5545', roughness: 0.9, detail: 'brick' });
  const brickDark = mat({ color: '#4c3329', roughness: 0.92, detail: 'brick' });
  const eave = mat({ color: '#77736c', roughness: 0.7, detail: 'stone' });
  add(box(2 * S + 3, Y0 - G + 1.2, 2 * S + 3), P.greyStone, 0, G - 1.2, 0, 0, false);

  // the base: brick walls with a projecting frontispiece on each face, framed arch panels and lattices
  const BH = 9.2;
  add(box(2 * S, BH, 2 * S), brick, 0, Y0, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, cu = Math.cos(a), cv = Math.sin(a), ry = Math.PI / 2 - a; // face normal (cu, cv)
    const at = (d, t) => [cu * d - cv * t, cv * d + cu * t]; // d out from the centre, t along the face
    {
      const [u, v] = at(S + 0.35, 0);
      add(box(0.7, BH, 6.2), brick, u, Y0, v, a, false);
    }
    { const [u, v] = at(S + 0.72, 0); add(archPlate(4.4, 7.4, 0.12), brickDark, u, Y0 + 0.6, v, ry, false); }
    { const [u, v] = at(S + 0.8, 0); add(box(2.0, 1.5, 0.1), dark, u, Y0 + 2.2, v, ry, false); }
    for (const s of [-1, 1]) {
      const [u, v] = at(S + 0.04, s * 5.3);
      add(archPlate(2.2, 6.8, 0.12), brickDark, u, Y0 + 0.9, v, ry, false);
      const [u2, v2] = at(S + 0.1, s * 5.3);
      add(box(0.9, 1.2, 0.1), dark, u2, Y0 + 2.4, v2, ry, false);
    }
  }
  // the dentil cornice and the pent eave round the top of the base
  add(box(2 * S + 1.8, 0.45, 2 * S + 1.8), brickDark, 0, Y0 + BH - 1.0, 0, 0, false);
  add(taper(2 * S + 3.2, 2 * S + 3.2, 2 * S + 0.4, 2 * S + 0.4, 0.7), eave, 0, Y0 + BH - 0.55, 0);
  // the domes: a big one on a tall drum, four smaller ones at the corners, each drum ringed with blind arches
  const domeOn = (u, v, r, dh, y) => {
    add(cyl(r + 0.35, r + 0.35, 0.5, 24), brickDark, u, y, v, 0, false);
    add(cyl(r, r, dh, 24), brick, u, y + 0.5, v);
    const n = Math.round((2 * Math.PI * r) / 1.4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      add(archPlate(0.8, dh * 0.55, 0.12), brickDark, u + Math.cos(a) * (r + 0.02), y + 0.5 + dh * 0.2, v - Math.sin(a) * (r + 0.02), Math.PI / 2 - a, false);
    }
    add(cyl(r + 0.2, r + 0.2, 0.35, 24), brickDark, u, y + 0.5 + dh, v, 0, false);
    const d = new THREE.SphereGeometry(r * 1.03, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 1.05, 1);
    add(d, brick, u, y + 0.85 + dh + r * 0.1, v);
    return y + 0.85 + dh + r * 0.1 + r * 1.03 * 1.05; // the crown
  };
  const crown = domeOn(0, 0, 4.2, 4.4, Y0 + BH);
  for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) domeOn(su * 5.2, sv * 5.2, 2.2, 2.8, Y0 + BH);
  add(cyl(0.18, 0.06, 1.2, 6), P.greyStone, 0, crown - 0.1, 0, 0, false);

  // the royal enclosure on the old temple plinth: a stone wall of niches round the sultans' graves
  {
    const [cu, cv] = F.L(-2676.2, -20.4);
    const EU = 7, EV = 11, top = G + 1.2;
    add(box(2 * EU, top - G + 1.0, 2 * EV), P.limestone, cu, G - 1.0, cv, 0, false);
    for (const [du, dv, w, d] of [[-EU, 0, 0.7, 2 * EV], [EU, 0, 0.7, 2 * EV], [0, -EV, 2 * EU, 0.7], [0, EV, 2 * EU, 0.7]]) {
      add(box(w, 2.6, d), P.limestone, cu + du, top, cv + dv, 0, false);
      const along = w < d, len = along ? d : w, n = Math.floor(len / 1.6);
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (len / n) * (i + 0.5), sgn = along ? Math.sign(du) : Math.sign(dv);
        add(archPlate(0.9, 1.7, 0.1), P.greyStone, cu + (along ? du + sgn * 0.36 : t), top + 0.4, cv + (along ? t : dv + sgn * 0.36), along ? Math.PI / 2 : 0, false);
      }
    }
    for (let i = 0; i < 12; i++) add(box(0.9, 0.45, 2.0), P.greyStone, cu - 4.5 + (i % 4) * 3, top, cv - 6 + Math.floor(i / 4) * 5, 0, false);
  }
  // the graveyard: headstones under a few chinars, a wall along the river, the bank below it
  const GY = [[57.3, -32.1], [54.1, 34.6], [29.6, 36.4], [-12.5, 39.5], [-14.2, -13.2], [-9.4, -25.9], [14.1, -26.4], [30, -27.1], [38, -30.5]];
  const rnd = mulberry32(1470);
  for (let i = 0; i < 90; i++) {
    const u = -12 + rnd() * 68, v = -30 + rnd() * 68;
    if (!inPolygon(GY, u, v) || (Math.abs(u) < S + 3 && Math.abs(v) < S + 3)) continue;
    const [x, z] = F.W(u, v), y = hAt(x, z);
    add(box(0.8, 0.35, 1.8), P.limestone, u, y, v, 0.6, false);
    if (rnd() < 0.7) add(box(0.55, 0.8 + rnd() * 0.5, 0.12), rnd() < 0.5 ? P.whitewash : P.greyStone, u, y, v + 0.9, 0.6, false);
  }
  for (const [u, v, k] of [[-4, -20, 0.62], [30, 20, 0.68], [42, -12, 0.6]]) { const [x, z] = F.W(u, v); veg.add('chinar', x, z, k); }
  {
    const WL = waterLevel(osm, ...F.W(70, 0)) ?? 1587.7;
    const rings = waterRings(osm, ...F.W(70, 0), 200);
    const edgeU = 56, top = Math.max(WL + 2.6, Math.min(hAt(...F.W(edgeU, 0)), WL + 4.5));
    embankment(add, F, rings, P, hAt, { v0: -32, v1: 38, uIn: edgeU - 2, top, wl: WL, step: 4, ghats: [{ v: 30, w: 5 }], ext: 30, walk: 3 });
    for (let v = -30; v < 34; v += 4) add(box(0.5, 1.8, 4.1), P.brick, edgeU - 2.3, hAt(...F.W(edgeU - 2.3, v)) - 0.4, v, 0, false); // the graveyard wall
  }
  { const [x, z] = F.W(-S - 3, 0); lights.add(x, Y0 + 3, z, '#ffd9a0', 0.8, 0); }
  const poly = [[-16, -34], [60, -34], [60, 42], [-16, 42]].map(([u, v]) => F.W(u, v));
  exclusions.push({ poly, pad: 2 });
  veg.keepOut.push((x, z) => inPolygon(poly, x, z));
  l.labelY = Y0; l.labelH = 20;
}

// ---------------------------------------------------------------- Raghunath Mandir (tier 2)
function buildRaghunath({ P, group, by, hAt, osm, veg, lights, exclusions, dark }) {
  const l = by.raghunath;
  const F = axisFrame(RG.x, RG.z, RG.brg);
  const CL = highest(hAt, F, -10, 12, -12, 12) + 0.2; // the temple court
  const { add } = frameGroup(group, F, CL, 'raghunath');
  const plaster = mat({ color: '#ece6d8', roughness: 0.8, detail: 'stone', detailScale: 2 });
  const trim = mat({ color: '#c46a2c', roughness: 0.7 });

  // the court, levelled over the slope, and the compound wall
  const base = lowest(hAt, F, RG_COMPOUND) - 1;
  add(prism(RG_COMPOUND, base, CL - 0.05), P.stone, 0, 0, 0, 0, false);
  add(prism(RG_COMPOUND, CL - 0.06, CL + 0.02), P.paving, 0, 0, 0, 0, false);
  for (let i = 0; i < RG_COMPOUND.length - 1; i++) {
    const [ua, va] = RG_COMPOUND[i], [ub, vb] = RG_COMPOUND[i + 1];
    if (ua > 9 && ub > 9) continue; // the river side is the hall itself
    const len = Math.hypot(ub - ua, vb - va), ry = Math.atan2(vb - va, ub - ua);
    add(box(len, 2.6, 0.5), plaster, (ua + ub) / 2, CL, (va + vb) / 2, ry, false);
    add(box(len, 0.25, 0.7), trim, (ua + ub) / 2, CL + 2.6, (va + vb) / 2, ry, false);
  }

  // the hall on the river front: two storeys, an arcade on the river, a terrace roof
  const HU0 = -2, HU1 = 11.5, HVh = 10, HH = 7.2;
  const hc = (HU0 + HU1) / 2, hd = HU1 - HU0;
  add(box(HU1 - 2.5 - HU0, HH, 2 * HVh), plaster, (HU0 + HU1 - 2.5) / 2, CL, 0);
  add(holedWall(2 * HVh, HH, [...arches(2 * HVh, 7, 0.3, 2.0, 3.6), ...arches(2 * HVh, 7, 4.3, 1.4, 6.6)], 0.6), plaster, HU1 - 0.3, CL, 0, -Math.PI / 2, false);
  add(box(0.5, HH - 0.6, 2 * HVh - 1), dark, HU1 - 2.2, CL + 0.2, 0, 0, false); // the loggia behind the arches
  add(box(1.6, 0.25, 2 * HVh - 0.6), plaster, HU1 - 1.3, CL + 4.0, 0, 0, false); // its upper floor
  add(box(hd + 0.6, 0.35, 2 * HVh + 0.6), trim, hc, CL + HH, 0, 0, false);
  add(box(hd + 0.2, 0.8, 2 * HVh + 0.2), plaster, hc, CL + HH + 0.35, 0, 0, false); // parapet
  // the sanctum on the terrace, the ribbed shikhara over it, a gilded kalash and the saffron flag
  const T = CL + HH + 0.35, su = 0.5;
  add(box(6.4, 3.0, 6.4), plaster, su, T, 0);
  add(box(6.8, 0.3, 6.8), trim, su, T + 3.0, 0, 0, false);
  const prof = [[3.4, 0], [3.3, 2], [3.0, 4.5], [2.5, 7], [1.9, 9.2], [1.2, 11], [0.7, 12], [1.1, 12.3], [1.15, 12.6], [0.8, 12.9], [0.25, 13.1], [0, 13.2]];
  const sh = lathe(prof, 16);
  { // ribs: push alternate vertices out so the spire reads as clustered, ribbed stone
    const p = sh.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.06 * Math.cos(a * 8); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    sh.computeVertexNormals();
  }
  add(sh, plaster, su, T + 3.3, 0);
  add(lathe([[0, 0], [0.4, 0.2], [0.5, 0.7], [0.2, 1.1], [0.12, 1.6], [0.25, 1.8], [0, 2.4]], 10), P.gold, su, T + 3.3 + 13.1, 0, 0, false);
  add(cyl(0.05, 0.05, 3, 4), P.wood, su, T + 3.3 + 15.3, 0, 0, false);
  add(new THREE.PlaneGeometry(1.6, 1).translate(0.8, 0, 0), P.saffronCloth, su, T + 3.3 + 17.6, 0, 0, false);
  // the smaller spires at the corners of the terrace
  for (const [du, dv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const u = hc + du * (hd / 2 - 1.6), v = dv * (HVh - 1.6);
    add(cyl(1.0, 1.0, 1.6, 8), plaster, u, T, v);
    add(lathe([[1.1, 0], [1.0, 1.0], [0.7, 2.2], [0.3, 3.2], [0, 3.6]], 8), plaster, u, T + 1.6, v);
    add(cyl(0.12, 0.04, 0.9, 6), P.gold, u, T + 5.2, v, 0, false);
  }
  // the river front: the bank wall and a ghat in front of the hall
  {
    const WL = waterLevel(osm, ...F.W(30, 0)) ?? 1587.3;
    const rings = waterRings(osm, ...F.W(30, 0), 200);
    embankment(add, F, rings, P, hAt, { v0: -24, v1: 26, uIn: HU1 - 0.5, top: Math.min(CL, WL + 4.2), wl: WL, ghats: [{ v: 0, w: 8 }], ext: 35, walk: 3.5 });
  }
  { const [x, z] = F.W(-26, 15); veg.add('chinar', x, z, 0.7); }
  for (const v of [-6, 6]) { const [x, z] = F.W(HU1 + 1.5, v); lights.add(x, CL + 3.5, z, '#ffe6a8', 0.9, 0); }
  { const [x, z] = F.W(su, 0); lights.add(x, T + 8, z, '#ffe6a8', 0.6, 0); }
  const poly = [[-37, -20], [40, -20], [40, 24], [-37, 24]].map(([u, v]) => F.W(u, v));
  exclusions.push({ poly, pad: 2 });
  veg.keepOut.push((x, z) => inPolygon(poly, x, z));
  l.labelY = CL; l.labelH = 30;
}
