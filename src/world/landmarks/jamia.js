// Jamia Masjid, Nowhatta: Srinagar's great mosque, founded by Sultan Sikandar about 1400 and last rebuilt in the
// 1670s after a fire, in brick and deodar round a garden courtyard.
//
// Laid out in its own frame: u = metres along 60° (from the qibla side out towards the east gate), v = metres to
// the left of that (towards the north-west gate). Origin: the OSM point of relation 556899. Sources:
//  - OpenStreetMap (ODbL), relation 556899 and its building parts: the outer square 118 × 117 m, the courtyard
//    70 × 65 m, the four gate blocks at the middle of each side (the qibla block on the south-west the
//    widest, 25 m, carrying the tallest spire), the three gate porches, the four courtyard lawns
//    (ways 605194078…81) and the tank in the middle (459886246). OSM's part heights are marked as rough
//    guesses, so the heights here come from the photographs instead.
//  - Esri World Imagery in the same frame: the two-tier ring of grey tin roofs, the cross of walks, the tank.
//  - Photographs on Wikimedia Commons (the east gate block from the courtyard and from outside, the eastern
//    façade panorama): brick halls about 8 m high with a row of small arched windows outside and a deep arcade
//    on the courtyard, roofs in two pitches with a clerestory step, and each gate block a tower about as
//    tall as it is wide, with a great pointed portal (pishtaq) and a row of three arched windows above it,
//    a low pyramidal roof, an open timber lantern (brum) with a wide eave, a second smaller lantern and a
//    tall tapering spire.
// The 378 deodar pillars of the prayer halls are inside and not modelled.
import * as THREE from 'three';
import { M, box, cyl, lathe, taper, hipRoof, pyramid, holedWall, arches, archPts, axisFrame, prism, windowBand, inPolygon, nearPolygon } from './kit.js';
import { mat } from '../materials.js';

const BRG = 60;
const OUT = { u0: -59, u1: 59, v0: -58, v1: 59 };
const COURT = { u0: -34, u1: 36, v0: -33, v1: 32 };
const WALL_H = 8;
// gate blocks: footprint, wall height, and which faces carry a portal
const TOWERS = [
  { id: 'qibla', u0: -59, u1: -34, v0: -13, v1: 12, h: 20, spire: 12, lantern2: true },
  { id: 'east', u0: 36, u1: 59, v0: -8, v1: 13, h: 17.5, spire: 7.5, gate: [1, 0] },
  { id: 'south', u0: -8, u1: 13, v0: -58, v1: -33, h: 17.5, spire: 7.5, gate: [0, -1] },
  { id: 'north', u0: -11, u1: 11, v0: 32, v1: 59, h: 17.5, spire: 7.5, gate: [0, 1] },
];
/** rotation that turns a group's +z towards +u (fu = 1), -u, +v (fv = 1) or -v */
const faceRot = (fu, fv) => (fu > 0 ? Math.PI / 2 : fu < 0 ? -Math.PI / 2 : fv > 0 ? Math.PI : 0);
const LAWNS = [[-31, -1, -31, -5], [-31, -3, 6, 29], [4, 33, 5, 29], [6, 33, -30, -3]];
const TANK = { u: 2.5, v: 1.5, r: 3.5 };

/** a lofted band of 4 trapezoids between two axis-aligned rectangles [u0, u1, v0, v1] at heights ya and yb */
function loft(a, ya, b, yb) {
  const ca = [[a[0], a[2]], [a[1], a[2]], [a[1], a[3]], [a[0], a[3]]], cb = [[b[0], b[2]], [b[1], b[2]], [b[1], b[3]], [b[0], b[3]]];
  const p = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, A = [ca[i][0], ya, -ca[i][1]], B = [ca[j][0], ya, -ca[j][1]], C = [cb[j][0], yb, -cb[j][1]], D = [cb[i][0], yb, -cb[i][1]];
    p.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export function buildJamia({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const l = by.jamia;
  if (!l) return;
  const F = axisFrame(l.x, l.z, BRG);
  const hL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  let lo = Infinity, hi = -Infinity;
  for (let u = OUT.u0; u <= OUT.u1; u += 9) for (let v = OUT.v0; v <= OUT.v1; v += 9) { const h = hL(u, v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const Y = hi + 0.2;
  const root = F.group(Y);
  root.name = 'jamia';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); root.add(o); return o; };
  const blk = (m, u0, u1, v0, v1, y0, y1, cast = true) => add(box(u1 - u0, y1 - y0, v1 - v0), m, (u0 + u1) / 2, y0, (v0 + v1) / 2, 0, cast);
  /** a wall-face group standing on the line u = const (s = ±1 faces ±u) or v = const (faces ±v), centred at c */
  const faceGroup = (axis, at, c, s) => {
    const g = new THREE.Group();
    if (axis === 'u') { g.position.set(at, 0, -c); g.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { g.position.set(c, 0, -at); g.rotation.y = s > 0 ? Math.PI : 0; }
    root.add(g);
    return g;
  };

  const brick = mat({ color: '#a27257', roughness: 0.9, detail: 'brick' });
  const brickLit = mat({ color: '#a27257', roughness: 0.9, detail: 'brick', emissive: '#ffcf96', emissiveIntensity: 0 });
  const brickDeep = mat({ color: '#6f4f3e', roughness: 0.92, detail: 'brick' }); // the shaded back of a portal
  const dressed = mat({ color: '#a88a73', roughness: 0.85, detail: 'stone' });
  const dark = mat({ color: '#1c1712', roughness: 0.9, emissive: '#ffb25e', emissiveIntensity: 0 });
  const glass = mat({ color: '#2a2a26', roughness: 0.25, metalness: 0.2, emissive: '#ffc77a', emissiveIntensity: 0 });
  const roof = mat({ color: '#6c6f70', roughness: 0.75, metalness: 0.1, detail: 'tin', side: THREE.DoubleSide });
  const copper = mat({ color: '#9a6a3e', roughness: 0.4, metalness: 0.7, detail: 'tin' });
  const timber = P.deodar;
  const timberDS = mat({ color: '#6e4a2b', roughness: 0.65, detail: 'wood', side: THREE.DoubleSide });
  const lawn = mat({ color: '#56803a', roughness: 0.95, detail: 'turf' });
  const brickPave = mat({ color: '#9a6450', roughness: 0.9, detail: 'paving' });
  dynamic.glow.push({ mat: brickLit, k: 0.045 }, { mat: dark, k: 0.7 }, { mat: glass, k: 0.6 });

  // ------------------------------------------------ plinth, courtyard
  const PL = 0.9; // the halls stand on a plinth a few steps up from the courtyard
  blk(brick, OUT.u0 - 2, OUT.u1 + 2, OUT.v0 - 2, OUT.v1 + 2, lo - Y - 1, 0.02, false);
  for (const [u0, u1, v0, v1] of [[OUT.u0, COURT.u0, OUT.v0, OUT.v1], [COURT.u1, OUT.u1, OUT.v0, OUT.v1], [COURT.u0, COURT.u1, OUT.v0, COURT.v0], [COURT.u0, COURT.u1, COURT.v1, OUT.v1]]) blk(dressed, u0, u1, v0, v1, 0, PL, false);
  blk(brickPave, COURT.u0, COURT.u1, COURT.v0, COURT.v1, 0, 0.05, false);
  for (const [u0, u1, v0, v1] of LAWNS) blk(lawn, u0, u1, v0, v1, 0, 0.15, false);
  // the tank on its platform with a tiered fountain, and the channel running to it from the west walk
  {
    const { u, v, r } = TANK;
    blk(dressed, u - r - 2.5, u + r + 2.5, v - r - 2.5, v + r + 2.5, 0, 0.6);
    blk(dressed, u - r - 0.4, u + r + 0.4, v - r - 0.4, v + r + 0.4, 0.6, 0.95);
    blk(P.channel, u - r, u + r, v - r, v + r, 0.6, 0.85, false);
    add(cyl(0.9, 0.7, 0.5, 12), dressed, u, 0.85, v);
    add(cyl(0.18, 0.18, 1.5, 8), dressed, u, 1.35, v, 0, false);
    add(cyl(0.6, 0.3, 0.25, 12), dressed, u, 2.2, v, 0, false);
    const [fx, fz] = F.W(u, v);
    dynamic.fountains.push([fx, Y + 2.5, fz]);
    blk(dressed, COURT.u0 + 2, u - r - 2.5, v - 0.9, v + 0.9, 0, 0.25, false);
    blk(P.channel, COURT.u0 + 2.3, u - r - 2.5, v - 0.55, v + 0.55, 0.05, 0.2, false);
  }

  // ------------------------------------------------ the halls round the court
  // outer walls: a row of small arched windows, the wall a little battered at the foot
  const outerFace = (axis, at, c0, c1, s) => {
    const len = c1 - c0, g = faceGroup(axis, at - s * 0.45, (c0 + c1) / 2, s), n = Math.max(1, Math.round(len / 4.6));
    g.add(M(holedWall(len, WALL_H, arches(len, n, 2.2, 1.5, 4.6), 0.9), brickLit, 0, PL, 0));
    g.add(M(box(len - 0.2, WALL_H - 1, 0.1), glass, 0, PL + 0.5, -0.25, 0, false));
    g.add(M(box(len, 0.9, 0.5), dressed, 0, 0, 0.45, 0, false)); // plinth course
    g.add(M(box(len + 0.4, 0.3, 1.3), timber, 0, PL + WALL_H - 0.3, 0.2, 0, false)); // timber cornice under the eave
  };
  // courtyard walls: an arcade of deep pointed arches, glazed behind
  const courtFace = (axis, at, c0, c1, s) => {
    const len = c1 - c0, g = faceGroup(axis, at - s * 0.6, (c0 + c1) / 2, s), n = Math.max(1, Math.round(len / 5.4));
    g.add(M(holedWall(len, WALL_H, arches(len, n, 0, 3.3, 5.8), 1.2), brickLit, 0, PL, 0));
    g.add(M(box(len - 0.2, 5.9, 0.12), glass, 0, PL, -0.4, 0, false));
    g.add(M(box(len + 0.4, 0.3, 1.6), timber, 0, PL + WALL_H - 0.3, 0.3, 0, false));
  };
  // each side of the square, split round its gate block
  const T = Object.fromEntries(TOWERS.map((t) => [t.id, t]));
  const sides = [
    { axis: 'u', outer: OUT.u0, inner: COURT.u0, s: -1, c0: OUT.v0, c1: OUT.v1, ci0: COURT.v0, ci1: COURT.v1, t: T.qibla, cut: [T.qibla.v0, T.qibla.v1] },
    { axis: 'u', outer: OUT.u1, inner: COURT.u1, s: 1, c0: OUT.v0, c1: OUT.v1, ci0: COURT.v0, ci1: COURT.v1, t: T.east, cut: [T.east.v0, T.east.v1] },
    { axis: 'v', outer: OUT.v0, inner: COURT.v0, s: -1, c0: OUT.u0, c1: OUT.u1, ci0: COURT.u0, ci1: COURT.u1, t: T.south, cut: [T.south.u0, T.south.u1] },
    { axis: 'v', outer: OUT.v1, inner: COURT.v1, s: 1, c0: OUT.u0, c1: OUT.u1, ci0: COURT.u0, ci1: COURT.u1, t: T.north, cut: [T.north.u0, T.north.u1] },
  ];
  for (const S of sides) {
    for (const [a, b] of [[S.c0, S.cut[0]], [S.cut[1], S.c1]]) outerFace(S.axis, S.outer, a, b, S.s);
    for (const [a, b] of [[S.ci0, S.cut[0]], [S.cut[1], S.ci1]]) courtFace(S.axis, S.inner, a, b, -S.s);
  }
  // the end walls closing the halls against the court corners are hidden under the roof; fill the hall volume
  for (const S of sides) {
    const a = S.outer - S.s * 1.0, b = S.inner + S.s * 1.6, lo = Math.min(a, b), hi = Math.max(a, b);
    if (S.axis === 'u') blk(brick, lo, hi, OUT.v0 + 1, OUT.v1 - 1, PL, PL + WALL_H - 0.4, false);
    else blk(brick, OUT.u0 + 1, OUT.u1 - 1, lo, hi, PL, PL + WALL_H - 0.4, false);
  }
  // the ring of roofs: a lower pitch from each eave, a clerestory step, an upper pitch to the ridge over the
  // middle of each hall
  {
    const y0 = PL + WALL_H, mid = [(OUT.u0 + COURT.u0) / 2, (OUT.u1 + COURT.u1) / 2, (OUT.v0 + COURT.v0) / 2, (OUT.v1 + COURT.v1) / 2];
    const o = [OUT.u0 - 1.2, OUT.u1 + 1.2, OUT.v0 - 1.2, OUT.v1 + 1.2], i = [COURT.u0 + 1.4, COURT.u1 - 1.4, COURT.v0 + 1.4, COURT.v1 - 1.4];
    const lerpR = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
    const o1 = lerpR(o, mid, 0.45), i1 = lerpR(i, mid, 0.45);
    const ya = y0 + 2.3, yb = ya + 0.9, yr = yb + 2.4;
    for (const [e, m1] of [[o, o1], [i, i1]]) {
      add(loft(e, y0 - 0.2, m1, ya), roof, 0, 0, 0);
      add(loft(m1, ya, m1, yb), timberDS, 0, 0, 0);
      add(loft(lerpR(m1, mid, 0.02), yb, mid, yr), roof, 0, 0, 0);
    }
    // clerestory windows
    for (const r of [o1, i1]) {
      const [u0, u1, v0, v1] = r;
      for (const [len, f] of [[u1 - u0, (k) => [u0 + k, v0]], [u1 - u0, (k) => [u0 + k, v1]], [v1 - v0, (k) => [u0, v0 + k]], [v1 - v0, (k) => [u1, v0 + k]]]) {
        for (let k = 2; k < len - 1; k += 3.2) { const [u, v] = f(k); add(box(1.2, 0.55, 1.2), dark, u, ya + 0.17, v, 0, false); }
      }
    }
  }

  // ------------------------------------------------ the four gate blocks with their lanterns and spires
  for (const t of TOWERS) {
    const w = t.u1 - t.u0, d = t.v1 - t.v0, uc = (t.u0 + t.u1) / 2, vc = (t.v0 + t.v1) / 2, H = t.h;
    const g = new THREE.Group(); g.position.set(uc, PL, -vc); root.add(g);
    g.add(M(box(w + 0.8, H, d + 0.8), brickLit, 0, 0, 0));
    g.add(M(box(w + 1.4, 0.5, d + 1.4), dressed, 0, H - 0.5, 0, 0, false)); // cornice
    g.add(M(box(w + 1.0, 0.6, d + 1.0), dressed, 0, -PL, 0, 0, false));
    // portals on the courtyard face and (for the three gates) on the outer face; the qibla block's back is blank
    const faces = [];
    if (t.id === 'qibla') faces.push([1, 0]); else { faces.push([-t.gate[0], -t.gate[1]], t.gate); }
    for (const [fu, fv] of faces) {
      const along = fu ? d : w, half = (fu ? w : d) / 2 + 0.4;
      const f = new THREE.Group(); f.rotation.y = faceRot(fu, fv);
      g.add(f);
      const pw = Math.min(9, along * 0.4), ph = H * 0.56;
      // the pishtaq: a framed panel standing proud, a deep pointed arch, a doorway at the back
      // (it stands 1.8 m proud of the block, so the arch has real depth)
      f.add(M(holedWall(pw + 3.2, ph + 2.2, [archPts(0, 0, pw, ph, 0.16)], 0.8), dressed, 0, 0, half + 1.4));
      f.add(M(holedWall(pw, ph * 0.62, [archPts(0, 0, pw * 0.42, ph * 0.55, 0.16)], 0.12), brickDeep, 0, 0, half + 0.08, 0, false));
      f.add(M(box(pw, ph, 0.1), brickDeep, 0, 0, half + 0.02, 0, false));
      f.add(M(box(pw * 0.42, ph * 0.55, 0.1), dark, 0, 0, half + 0.04, 0, false));
      for (const sx of [-1, 1]) f.add(M(box(1.6, ph + 2.2, 1.8), brick, sx * (pw / 2 + 0.8), 0, half + 0.9, 0)); // reveals and piers
      f.add(M(box(pw + 3.2, 2.2, 1.0), brick, 0, ph, half + 0.5, 0, false)); // over the arch
      // three arched windows above, a column of small ones either side
      for (const x of [-pw * 0.38, 0, pw * 0.38]) f.add(M(prism(archPts(x, 0, Math.min(2.2, pw * 0.22), 2.6, 0.16), 0, 0.12).rotateX(Math.PI / 2), dark, 0, ph + 3.0, half + 0.03, 0, false));
      for (const sx of [-1, 1]) for (const y of [2, 5, 8, 11].filter((y) => y < ph + 2)) f.add(M(prism(archPts(sx * (pw / 2 + 2.6), 0, 0.8, 1.5, 0.16), 0, 0.1).rotateX(Math.PI / 2), dark, 0, y, half + 0.03, 0, false));
    }
    // gate porch on the outer face
    if (t.gate) {
      const [fu, fv] = t.gate, pg = new THREE.Group();
      pg.position.set(fu * ((w / 2) + 4.0), 0, -fv * ((d / 2) + 4.0)); pg.rotation.y = faceRot(fu, fv); g.add(pg);
      pg.add(M(holedWall(8.6, 6.4, [archPts(0, 0, 4.2, 5.2, 0.16)], 3.6), brick, 0, -PL, 0));
      pg.add(M(box(9.2, 0.35, 4.2), timber, 0, 5.5, 0, 0, false));
      pg.add(M(hipRoof(9.8, 4.8, 1.9), roof, 0, 5.85, 0));
      for (let k = 0; k < 4; k++) pg.add(M(box(4.4, 0.3, 0.9), dressed, 0, -PL + k * 0.3, 2.4 + (3 - k) * 0.45, 0, false));
    }
    // low pyramidal roof, the open lantern, a second lantern, the spire
    const yR = H, lw = w * 0.42;
    g.add(M(taper(w + 2, d + 2, lw + 0.6, lw + 0.6, 2.2), roof, 0, yR, 0));
    let y = yR + 2.2;
    const lantern = (s, h, eave, eh) => {
      g.add(M(box(s, 0.35, s), timber, 0, y, 0, 0, false));
      for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.add(M(box(0.45, h, 0.45), timber, (px * s) / 2 - px * 0.3, y + 0.35, (pz * s) / 2 - pz * 0.3));
      g.add(M(box(s - 1.2, h, s - 1.2), dark, 0, y + 0.35, 0, 0, false));
      windowBand(g, timber, s - 0.5, s - 0.5, y + 0.35 + h * 0.12, h * 0.22, 1.6, 0.18); // low rail
      g.add(M(box(s + 0.3, 0.45, s + 0.3), timber, 0, y + 0.35 + h, 0, 0, false));
      y += 0.8 + h;
      g.add(M(taper(s + eave * 2, s + eave * 2, s * 0.45, s * 0.45, eh), roof, 0, y, 0));
      y += eh;
    };
    lantern(lw, t.lantern2 ? 4.4 : 3.6, 1.8, 1.7);
    if (t.lantern2) lantern(lw * 0.62, 3.2, 1.2, 1.3);
    lantern(lw * 0.42, 2.0, 0.9, 0.9);
    g.add(M(taper(lw * 0.3, lw * 0.3, 0.12, 0.12, t.spire), copper, 0, y, 0));
    y += t.spire;
    g.add(M(lathe([[0.35, 0], [0.42, 0.25], [0.2, 0.6], [0.3, 0.85], [0.12, 1.2], [0.02, 2.0]], 10), P.gold, 0, y, 0, 0, false));
    if (t.id === 'qibla') { l.labelY = Y; l.labelH = PL + y + 5; }
    const [lx, lz] = F.W(uc, vc);
    lights.add(lx, Y + PL + H + 4, lz, '#ffd9a0', 0.9, 0);
  }

  // ------------------------------------------------ chinars on the lawns, lamps along the walks
  const tree = (u, v, s) => { const [x, z] = F.W(u, v); veg.points.chinar.push({ x, z, s, y: Y + 0.15 }); };
  for (const [u, v, s] of [[-24, -22, 0.55], [-12, -12, 0.5], [-22, 20, 0.55], [-10, 14, 0.45], [14, 22, 0.5], [26, 12, 0.55], [12, -20, 0.5], [26, -14, 0.5]]) tree(u, v, s);
  for (const [u, v] of [[-18, 1.5], [18, 1.5], [2.5, -18], [2.5, 18], [-30, 1.5], [32, 1.5]]) { const [x, z] = F.W(u, v); lights.add(x, Y + 3, z, '#ffe2b0', 0.7, 0); }
  for (const S of sides) for (let k = -40; k <= 40; k += 20) { const [x, z] = S.axis === 'u' ? F.W(S.outer + S.s * 3, k) : F.W(k, S.outer + S.s * 3); lights.add(x, Y + 5, z, '#ffcf8a', 0.6, 0); }

  const site = [[OUT.u0, OUT.v0], [OUT.u1, OUT.v0], [OUT.u1, OUT.v1], [OUT.u0, OUT.v1]].map(([u, v]) => F.W(u, v));
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => inPolygon(site, x, z) || nearPolygon(site, x, z, 12) });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(site, x, z) || nearPolygon(site, x, z, 3));
  return { Y };
}
