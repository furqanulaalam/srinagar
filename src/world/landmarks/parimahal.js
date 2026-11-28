// Pari Mahal, the "Palace of Fairies", on its spur of the Zabarwan above Cheshme Shahi.
//
// Plan: OpenStreetMap way 62069801 and the five retaining walls and six terrace gardens mapped inside it
// (ODbL). The garden climbs a north-running spur towards the south-south-east, about 122 × 62 m; every
// retaining wall runs 7.3° north of east and ends in an octagonal bastion at each corner, with thick flank
// walls along the sides. The 3rd-terrace wall pushes a 12 × 9 m platform out over the 2nd terrace; the
// 4th terrace has a mass at the centre of its edge with a bay out over the 3rd.
//
// Elevations follow the J&K Arts Foundation survey (2022), counting terraces from the bottom:
//  - rough-masonry walls of pointed recessed arches, the plaster long gone;
//  - 3rd terrace: a tank, and rectangular niches subdivided into small squares (pigeonholes, or lamp niches);
//  - 4th terrace: the entrance; a wall of arches of uniform height, each with a niche inside, under a row
//    of shallow rectangular niches; a plastered baradari on the edge, open on all sides;
//  - 5th terrace: a white-marble tank, 12 × 8.07 m;
//  - wall between the 5th and 6th: 21 arches shrinking from the centre outwards, under a row of smaller
//    arches that grow towards the corners. Its central arch, the only plastered one, is the lower storey of
//    a two-level baradari projecting over the wall: the lower level opens onto the 5th terrace, the upper
//    onto the 6th;
//  - top: the spring tank, 3.43 × 1.52 m and dry today, in an arched wall against the hill.
import * as THREE from 'three';
import { M, box, cyl, archPts } from './kit.js';
import { mat } from '../materials.js';

const TH = (7.3 * Math.PI) / 180;
// local frame: a = metres along the walls (east-north-east) from the OSM centroid, s = metres uphill (south-south-east)
const AXIS = -3;                  // centre line of the terraces
const FL0 = -33.0, FL1 = 27.2;    // outer faces of the flank walls
const A0 = -30.8, A1 = 24.0;      // lawn edges (inner faces of the flank walls)
const BW = -32.3, BE = 27.0, BR = 2.5; // octagonal bastions at the wall ends
const WA0 = BW + 1.8, WA1 = BE - 1.8;  // arcaded face between the bastions
const FRONT = -61, BACK = 63;     // front of the lowest terrace; back wall of the top one
// retaining walls, bottom-up: downhill face s and thickness t
const WALLS = [
  { s: -37.0, t: 2.8, kind: 'plain', n: 17 }, // 1st → 2nd
  { s: -19.3, t: 2.8, kind: 'pigeon', n: 17 }, // 2nd → 3rd, with the projecting tank platform
  { s: 6.2, t: 3.0, kind: 'niched', n: 15 },  // 3rd → 4th, the baradari on its edge
  { s: 29.0, t: 3.0, kind: 'plain', n: 17 },  // 4th → 5th
  { s: 45.9, t: 2.9, kind: 'grand' },         // 5th → 6th, the two-level baradari
];
const PROJ = { a0: -9.15, a1: 3.0, s0: -28.3 }; // 3rd-terrace platform out over the 2nd
const FACE_D = 0.7; // depth of the arched face in front of the wall core (= depth of the recesses)

const rectPts = (x, y0, w, h) => [[x - w / 2, y0], [x - w / 2, y0 + h], [x + w / 2, y0 + h], [x + w / 2, y0]];

/** a len × h slab of masonry, `depth` thick, pierced by holes ([[x, y], ...], x from the centre); front face at z = 0, body towards +z */
function faceWall(len, h, holes, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(len / 2, h); sh.lineTo(-len / 2, h); sh.closePath();
  for (const pts of holes) sh.holes.push(new THREE.Path(pts.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 });
}
/** flat panel in the shape of the outline, facing -z (niches painted onto a recess back) */
function panel(pts) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(sh).rotateY(Math.PI);
}

const SPANS = [];
for (let k = 0; k < 6; k++) SPANS.push([k ? WALLS[k - 1].s + WALLS[k - 1].t : FRONT, k < 5 ? WALLS[k].s : BACK]);

/** terrace levels: each one clears the ground under its whole footprint, and every wall is at least 4.5 m */
function terraceLevels(hL) {
  const L = [];
  for (let k = 0; k < 6; k++) {
    const [s0, s1] = SPANS[k];
    let hi = -Infinity;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) hi = Math.max(hi, hL(FL0 + ((FL1 - FL0) * i) / 8, s0 + ((s1 - s0) * j) / 4));
    L.push(Math.max(hi + 0.3, k ? L[k - 1] + 4.5 : -Infinity));
  }
  return L;
}

let PLAN = null;
/**
 * The 30 m DEM rounds the spur off, so the garden would stand on tall masonry plinths. Before the terrain is
 * built, settle the near grid under the terraces to just below their lawns (never above any lawn within a
 * cell, so nothing pokes through) and bank the slopes around them up to meet the walls.
 */
export function planPariMahal(terrain, osm) {
  const o = osm.landmarks?.Parimahal;
  if (!o) return null;
  const lx = o.xy[0], lz = -o.xy[1], cT = Math.cos(TH), sT = Math.sin(TH);
  const L = terraceLevels((a, s) => terrain.heightAt(lx + a * cT + s * sT, lz - a * sT + s * cT));
  const g = terrain.near, cell = g.cell, R = 200;
  const c0 = Math.floor((lx - R + g.half) / cell), c1 = Math.ceil((lx + R + g.half) / cell);
  const r0 = Math.floor((lz - R + g.half) / cell), r1 = Math.ceil((lz + R + g.half) / cell);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (c < 0 || r < 0 || c >= g.size || r >= g.size) continue;
    const dx = -g.half + c * cell - lx, dz = -g.half + r * cell - lz;
    const a = dx * cT - dz * sT, s = dx * sT + dz * cT;
    if (a + cell < FL0 || a - cell > FL1) continue;
    let cap = Infinity;
    for (let k = 0; k < 6; k++) if (SPANS[k][1] >= s - cell && SPANS[k][0] <= s + cell) cap = Math.min(cap, L[k] - 0.8);
    if (cap === Infinity) continue;
    const i = r * g.size + c;
    const inside = a >= FL0 - 2 && a <= FL1 + 2 && s >= FRONT - 2 && s <= BACK;
    const dout = Math.hypot(Math.max(FL0 - a, a - FL1, 0), Math.max(FRONT - s, s - BACK, 0));
    g.h[i] = inside ? cap : Math.max(Math.min(g.h[i], cap), cap - 0.7 * dout);
  }
  PLAN = { L };
  return PLAN;
}

export function buildPariMahal({ P, group, by, hAt, veg, lights, dynamic }) {
  const l = by.parimahal;
  if (!l) return;
  const cT = Math.cos(TH), sT = Math.sin(TH);
  const toW = (a, s) => [l.x + a * cT + s * sT, l.z - a * sT + s * cT];
  const hL = (a, s) => { const [x, z] = toW(a, s); return hAt(x, z); };
  const light = (a, y, s, col = '#ffb760', k = 0.55) => { const [x, z] = toW(a, s); lights.add(x, y, z, col, k, 0); };

  const root = new THREE.Group();
  root.name = 'parimahal';
  root.position.set(l.x, 0, l.z);
  root.rotation.y = TH; // local x = a, local z = s
  group.add(root);
  const add = (geo, m, a, y, s, ry = 0, cast = true) => { const o = M(geo, m, a, y, s, ry, cast); root.add(o); return o; };
  /** axis-aligned block between a0..a1, s0..s1, y0..y1 */
  const blk = (m, a0, a1, s0, s1, y0, y1, cast = true) => add(box(a1 - a0, y1 - y0, s1 - s0), m, (a0 + a1) / 2, y0, (s0 + s1) / 2, 0, cast);

  // ---------------------------------------------------------------- materials
  const stoneCol = '#8c7e69'; // grey-brown rubble of Zabarwan limestone, lime mortar showing
  const rubble = mat({ color: stoneCol, roughness: 0.95, detail: 'rubble' });
  const rubbleLit = mat({ color: stoneCol, roughness: 0.95, detail: 'rubble', emissive: '#ffc98a', emissiveIntensity: 0 });
  const recess = mat({ color: '#4f473d', roughness: 0.95, emissive: '#ffa955', emissiveIntensity: 0 });
  const plaster = mat({ color: '#c9bb9c', roughness: 0.92, emissive: '#ffd9a8', emissiveIntensity: 0 }); // weathered lime plaster
  const niche = mat({ color: '#2b2621', roughness: 1 });
  dynamic.glow.push({ mat: rubbleLit, k: 0.13 }, { mat: recess, k: 0.55 }, { mat: plaster, k: 0.2 });

  // ---------------------------------------------------------------- terrace levels from the ground
  const span = SPANS;
  const L = PLAN ? PLAN.L : terraceLevels(hL), LO = [];
  for (let k = 0; k < 6; k++) {
    const [s0, s1] = span[k];
    let lo = Infinity;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) lo = Math.min(lo, hL(FL0 + ((FL1 - FL0) * i) / 8, s0 + ((s1 - s0) * j) / 4));
    LO.push(Math.min(lo, L[k] - 1) - 1.5);
  }

  // ---------------------------------------------------------------- terraces
  const bedCols = ['#c0263a', '#f2b632', '#d9669a', '#e8702a', '#8f3fa6', '#d8453a'];
  const bedMats = bedCols.map((c) => mat({ color: c, roughness: 0.9 }));
  dynamic.beds = dynamic.beds || [];
  for (let k = 0; k < 6; k++) {
    const [s0, s1] = span[k], y = L[k];
    const sb1 = k < 5 ? s1 + FACE_D : s1;
    blk(rubble, FL0, FL1, s0, sb1, LO[k], y - 0.3, false); // the fill, faced in rubble on the flanks
    blk(P.lawn, A0, A1, s0, s1, y - 0.3, y, false);
    blk(P.path, FL0 + 0.8, A0, s0, s1, y - 0.3, y + 0.02, false);
    blk(P.path, A1, FL1 - 0.8, s0, s1, y - 0.3, y + 0.02, false);
    blk(P.path, AXIS - 1.4, AXIS + 1.4, s0, s1, y - 0.3, y + 0.03, false); // central walk
    // flank parapets (the east one opens for the gate on the 4th terrace)
    blk(rubble, FL0, FL0 + 0.8, s0, s1, y - 0.3, y + 0.9);
    if (k === 3) { blk(rubble, FL1 - 0.8, FL1, s0, 15.5, y - 0.3, y + 0.9); blk(rubble, FL1 - 0.8, FL1, 21.5, s1, y - 0.3, y + 0.9); }
    else blk(rubble, FL1 - 0.8, FL1, s0, s1, y - 0.3, y + 0.9);
    // long parterres of flowers either side of the walk
    const d = s1 - s0 - 6;
    if (d > 3) for (const side of [-1, 1]) {
      const bm = bedMats[(k * 2 + (side > 0 ? 1 : 0)) % bedMats.length];
      const bed = new THREE.Mesh(new THREE.BoxGeometry(5, 0.35, d).translate(0, 0.175, 0), bm);
      bed.position.set(AXIS + side * 10.5, y, (s0 + s1) / 2);
      bed.receiveShadow = true;
      bed.userData.flowerBed = true;
      bed.userData.bloomColor = bm.color.clone();
      root.add(bed);
      dynamic.beds.push(bed);
    }
  }
  // the lowest terrace's front onto the slope
  blk(rubble, A0, A1, FRONT, FRONT + 0.5, L[0] - 0.3, L[0] + 0.8);

  // ---------------------------------------------------------------- retaining walls
  const wLen = WA1 - WA0, wMid = (WA0 + WA1) / 2;
  const uniform = (n, h, skip) => {
    const p = wLen / n, w = 0.58 * p, top = Math.min(0.74 * (h - 0.3), 4.8), out = [];
    for (let i = 0; i < n; i++) {
      const x = WA0 + p * (i + 0.5);
      if (skip && x > skip[0] - w / 2 - 0.4 && x < skip[1] + w / 2 + 0.4) continue;
      out.push({ x, w, top });
    }
    return out;
  };
  const bastion = (a, s, y0, y1) => {
    add(cyl(BR, BR, y1 - y0, 8), rubble, a, y0, s, Math.PI / 8);
    add(cyl(BR + 0.18, BR + 0.18, 0.3, 8), rubble, a, y1 - 0.3, s, Math.PI / 8);
  };

  for (let k = 0; k < 5; k++) {
    const W = WALLS[k], f = W.s, y0 = L[k], y1 = L[k + 1], h = y1 - y0;
    const holes = [], lamps = [];
    let skip = null;
    if (W.kind === 'pigeon') skip = [PROJ.a0, PROJ.a1];
    if (W.kind === 'niched') skip = [AXIS - 4.7, AXIS + 4.7];

    if (W.kind === 'grand') {
      // 21 arches: the central one belongs to the baradari, ten each side shrink outwards while the
      // small arches above them grow towards the corners
      const BA0 = AXIS - 5.5, BA1 = AXIS + 5.5;
      skip = [BA0, BA1];
      for (const [inner, outer] of [[BA0, WA0], [BA1, WA1]]) {
        const dir = Math.sign(outer - inner), ws = [];
        for (let i = 0; i < 10; i++) ws.push(2.0 - (0.65 * i) / 9);
        const pier = (Math.abs(outer - inner) - ws.reduce((t, v) => t + v, 0)) / 11;
        let x = inner + dir * pier;
        for (let i = 0; i < 10; i++) {
          const w = ws[i], cx = x + (dir * w) / 2;
          const top = 0.3 + (0.6 * h - 0.3) * (0.7 + (0.3 * (w - 1.35)) / 0.65);
          holes.push(archPts(cx - wMid, 0.3, w, top));
          lamps.push(cx);
          const wu = 0.6 + (0.45 * i) / 9, yu = 0.6 * h + 0.5, tu = h - 0.65;
          if (tu - yu > 0.55) holes.push(archPts(cx - wMid, yu, wu, tu));
          x += dir * (w + pier);
        }
      }
      buildGrandBaradari(BA0, BA1, f, W.t, y0, y1);
    } else {
      for (const a of uniform(W.n, h, skip)) {
        holes.push(archPts(a.x - wMid, 0.3, a.w, a.top));
        lamps.push(a.x);
        if (W.kind === 'niched') {
          // a small niche in the back of each arch, a shallow rectangular one above
          add(panel(archPts(0, 0.3, a.w * 0.42, 0.3 + (a.top - 0.3) * 0.55)), niche, a.x, y0, f + FACE_D - 0.01, 0, false);
          if (a.top + 1.05 < h - 0.45) holes.push(rectPts(a.x - wMid, a.top + 0.4, a.w * 0.8, 0.62));
        }
      }
    }
    // arched face, the core behind it (the backs of the recesses), a walk along the top, parapet, bastions
    add(faceWall(wLen, h - 0.3, holes, FACE_D), rubbleLit, wMid, y0, f);
    blk(recess, WA0, WA1, f + FACE_D, f + W.t, LO[k], y1 - 0.3, false);
    blk(P.paving, WA0, WA1, f, f + W.t, y1 - 0.3, y1, false);
    const par = (a0, a1) => { if (a1 > a0) blk(rubble, a0, a1, f + 0.05, f + 0.55, y1 - 0.3, y1 + 0.8); };
    if (skip) { par(A0, skip[0]); par(skip[1], A1); } else par(A0, A1);
    bastion(BW, f + W.t / 2, LO[k], y1 + 1.4);
    bastion(BE, f + W.t / 2, LO[k], y1 + 1.4);
    for (const a of lamps) light(a, y0 + 1.3, f - 0.5);

    if (W.kind === 'pigeon') buildTankPlatform(f, y0, y1);
    if (W.kind === 'niched') buildEdgeBaradari(f, W.t, y0, y1);
  }

  // ---------------------------------------------------------------- 3rd terrace: platform with tank and pigeonholes
  function buildTankPlatform(f, y0, y1) {
    const { a0, a1, s0 } = PROJ, h = y1 - y0, D = 0.6;
    const grid = (len) => {
      // rectangular niches split into 3 × 2 little squares
      const out = [], q = 0.3, m = 0.12, nw = 3 * q + 2 * m, nh = 2 * q + m;
      const cols = Math.floor((len - 0.8) / 1.9), rows = Math.max(1, Math.floor((h - 1.4) / 1.5));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const cx = -((cols - 1) * 1.9) / 2 + c * 1.9, cy = 0.9 + r * ((h - 0.3 - 0.9 - nh - 0.3) / Math.max(1, rows - 1));
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) out.push(rectPts(cx - nw / 2 + q / 2 + i * (q + m), cy + j * (q + m), q, q));
      }
      return out;
    };
    add(faceWall(a1 - a0, h - 0.3, grid(a1 - a0), D), rubbleLit, (a0 + a1) / 2, y0, s0);
    const sl = f - s0 - D, sc = s0 + D + sl / 2;
    add(faceWall(sl, h - 0.3, grid(sl), D), rubbleLit, a0, y0, sc, Math.PI / 2);
    add(faceWall(sl, h - 0.3, grid(sl), D), rubbleLit, a1, y0, sc, -Math.PI / 2);
    blk(recess, a0 + D, a1 - D, s0 + D, f + FACE_D, y0 - 1, y1 - 0.3, false);
    blk(P.paving, a0, a1, s0, f + 0.6, y1 - 0.3, y1, false);
    blk(rubble, a0, a1, s0, s0 + 0.45, y1 - 0.3, y1 + 0.8);
    blk(rubble, a0, a0 + 0.45, s0, f, y1 - 0.3, y1 + 0.8);
    blk(rubble, a1 - 0.45, a1, s0, f, y1 - 0.3, y1 + 0.8);
    tank(AXIS, -24.2, 7, 5, y1, P.paving, true);
    for (const a of [a0 + 1, (a0 + a1) / 2, a1 - 1]) light(a, y0 + 1.2, s0 - 0.5);
  }

  // ---------------------------------------------------------------- 4th terrace: plastered baradari on the edge
  function buildEdgeBaradari(f, t, y0, y1) {
    const b0 = AXIS - 4.8, b1 = AXIS + 4.8, e1 = f + 8.6, H = 4.2, D = 0.6;
    // a bay out over the 3rd terrace, its balcony in front of the baradari
    blk(plaster, AXIS - 4.15, AXIS + 4.15, f - 2.3, f + FACE_D, y0, y1 - 0.3);
    add(panel(archPts(0, 0.3, 1.5, Math.min(3.2, y1 - y0 - 1))), niche, AXIS, y0, f - 2.31, 0, false);
    blk(P.paving, AXIS - 4.15, AXIS + 4.15, f - 2.3, f, y1 - 0.3, y1 + 0.02, false);
    blk(plaster, AXIS - 4.15, AXIS + 4.15, f - 2.3, f - 1.9, y1, y1 + 0.85);
    blk(plaster, AXIS - 4.15, AXIS - 3.75, f - 1.9, f, y1, y1 + 0.85);
    blk(plaster, AXIS + 3.75, AXIS + 4.15, f - 1.9, f, y1, y1 + 0.85);
    // open on every side: three arches on the long sides, two on the short ones
    const long = [-3, 0, 3].map((x) => archPts(x, 0, 1.7, 3.2));
    const short = [-1.7, 1.7].map((x) => archPts(x, 0, 1.6, 3.1));
    add(faceWall(b1 - b0, H, long, D), plaster, AXIS, y1, f);
    add(faceWall(b1 - b0, H, long, D), plaster, AXIS, y1, e1, Math.PI);
    const sl = e1 - f - 2 * D;
    add(faceWall(sl, H, short, D), plaster, b0, y1, (f + e1) / 2, Math.PI / 2);
    add(faceWall(sl, H, short, D), plaster, b1, y1, (f + e1) / 2, -Math.PI / 2);
    blk(P.paving, b0, b1, f, e1, y1 - 0.3, y1 + 0.03, false);
    blk(plaster, b0 - 0.4, b1 + 0.4, f - 0.4, e1 + 0.4, y1 + H, y1 + H + 0.35); // flat roof with its eave
    for (const [p0, p1, q0, q1] of [[b0, b1, f, f + 0.3], [b0, b1, e1 - 0.3, e1], [b0, b0 + 0.3, f, e1], [b1 - 0.3, b1, f, e1]]) blk(plaster, p0, p1, q0, q1, y1 + H + 0.35, y1 + H + 0.9);
    light(AXIS, y1 + 2.5, (f + e1) / 2, '#ffd59a', 0.8);
    light(AXIS, y0 + 1.5, f - 2.8, '#ffb760', 0.6);
    // the entrance off Cheshme Shahi Road, through the east flank wall of this terrace
    const gs = 18.5;
    blk(rubble, FL1 - 0.8, FL1 + 1.2, 15.5, 21.5, LO[3], y1 - 0.3, false);
    add(faceWall(6, 5.6, [archPts(0, 0.02, 2.6, 4.3)], 2.0), plaster, FL1 + 1.2, y1 - 0.3, gs, -Math.PI / 2);
    blk(plaster, FL1 - 0.9, FL1 + 1.3, 15.4, 21.6, y1 + 5.3, y1 + 5.7);
    blk(P.paving, FL1 + 1.2, FL1 + 5.5, 16.5, 20.5, LO[3], y1 - 0.25, false);
    blk(P.paving, FL1 - 0.8, FL1 + 1.2, 16.3, 20.7, y1 - 0.3, y1 - 0.26, false);
    light(FL1 + 1.8, y1 + 4.6, gs, '#ffe0b0', 0.9);
  }

  // ---------------------------------------------------------------- the two-level baradari over the main wall
  function buildGrandBaradari(b0, b1, f, t, y0, y1) {
    const h = y1 - y0, s0 = f - 4.3, D = 0.8;
    // lower storey, entered from the 5th terrace: the plastered central arch between two smaller ones
    const cTop = Math.min(0.82 * h, h - 0.9);
    add(faceWall(b1 - b0, h - 0.3, [archPts(0, 0.02, 2.8, cTop), archPts(-3.4, 0.3, 1.5, 0.62 * h), archPts(3.4, 0.3, 1.5, 0.62 * h)], D), rubbleLit, AXIS, y0, s0);
    add(faceWall(4.2, Math.min(cTop + 0.55, h - 0.3), [archPts(0, 0.02, 2.8, cTop)], 0.08), plaster, AXIS, y0, s0 - 0.08);
    const sl = f - s0 - D;
    add(faceWall(sl, h - 0.3, [archPts(0, 0.3, 1.3, 0.6 * h)], 0.7), rubbleLit, b0, y0, s0 + D + sl / 2, Math.PI / 2);
    add(faceWall(sl, h - 0.3, [archPts(0, 0.3, 1.3, 0.6 * h)], 0.7), rubbleLit, b1, y0, s0 + D + sl / 2, -Math.PI / 2);
    blk(recess, b0 + 0.7, b1 - 0.7, s0 + D, f + FACE_D, y0, y1 - 0.3, false);
    blk(P.paving, b0, b1, s0, f + t + 4.5, y1 - 0.3, y1 + 0.03, false);
    // upper storey, level with the 6th terrace: twelve doors, three a side; a roofless shell today
    const e1 = f + t + 4.5, H = 4.6, U = 0.7;
    const three = (len) => [archPts(0, 0, 2.2, 3.8), archPts(-len / 2 + 2.1, 0, 1.6, 3.1), archPts(len / 2 - 2.1, 0, 1.6, 3.1)];
    add(faceWall(b1 - b0, H, three(b1 - b0), U), rubbleLit, AXIS, y1, s0);
    add(faceWall(b1 - b0, H, three(b1 - b0), U), rubbleLit, AXIS, y1, e1, Math.PI);
    const ul = e1 - s0 - 2 * U;
    add(faceWall(ul, H, three(ul), U), rubbleLit, b0, y1, (s0 + e1) / 2, Math.PI / 2);
    add(faceWall(ul, H, three(ul), U), rubbleLit, b1, y1, (s0 + e1) / 2, -Math.PI / 2);
    for (const a of [AXIS - 3.4, AXIS, AXIS + 3.4]) light(a, y0 + 1.2, s0 - 0.6, '#ffb760', 0.7);
    light(AXIS, y1 + 2.4, (s0 + e1) / 2, '#ffd59a', 0.9);
    // the white-marble tank on the 5th terrace in front of it
    tank(AXIS, (WALLS[3].s + WALLS[3].t + s0) / 2, 12, 8.07, y0, P.marble, true);
  }

  /** sunken pool: kerb of `rim` around still water */
  function tank(a, s, w, d, y, rim, water) {
    const k = 0.5;
    blk(rim, a - w / 2 - k, a + w / 2 + k, s - d / 2 - k, s - d / 2, y - 0.3, y + 0.4, false);
    blk(rim, a - w / 2 - k, a + w / 2 + k, s + d / 2, s + d / 2 + k, y - 0.3, y + 0.4, false);
    blk(rim, a - w / 2 - k, a - w / 2, s - d / 2, s + d / 2, y - 0.3, y + 0.4, false);
    blk(rim, a + w / 2, a + w / 2 + k, s - d / 2, s + d / 2, y - 0.3, y + 0.4, false);
    blk(water ? P.channel : niche, a - w / 2, a + w / 2, s - d / 2, s + d / 2, y - 0.3, y + (water ? 0.12 : 0.05), false);
  }

  // ---------------------------------------------------------------- top: arched wall against the hill, the spring tank
  {
    const y = L[5], h = 4.2, n = 9, p = wLen / n, holes = [];
    for (let i = 0; i < n; i++) {
      const x = WA0 + p * (i + 0.5), c = Math.abs(x - AXIS) < p / 2;
      holes.push(archPts(x - wMid, 0.3, c ? 2.6 : 1.9, c ? 3.4 : 2.9));
      light(x, y + 1.2, BACK - 1.2);
    }
    add(faceWall(wLen, h - 0.3, holes, FACE_D), rubbleLit, wMid, y, BACK - FACE_D);
    blk(recess, WA0, WA1, BACK, BACK + 2, y - 1, y + h - 0.3, false);
    blk(rubble, FL0, FL1, BACK - FACE_D, BACK + 2, y + h - 0.3, y + h);
    blk(rubble, FL0, WA0, BACK - FACE_D, BACK + 2, y - 0.3, y + h - 0.3);
    blk(rubble, WA1, FL1, BACK - FACE_D, BACK + 2, y - 0.3, y + h - 0.3);
    tank(AXIS, BACK - FACE_D - 0.5 - 0.76, 3.43, 1.52, y, P.stone, false); // dry
  }

  // a few chinars on the lowest terrace; the pines of the Zabarwan stand all around
  for (const a of [A0 + 5, A1 - 5]) { const [x, z] = toW(a, FRONT + 6); veg.add('chinar', x, z, 0.6, { y: L[0] }); }
}
