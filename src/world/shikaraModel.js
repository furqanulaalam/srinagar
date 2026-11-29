// The shikara: the Dal's long, low cedar boat. A lofted hull (flat bottom, round bilge, a sheer that sweeps
// up into a fine prow and a lower stern), varnished walnut strakes under a painted band of vines, the boat's
// name lettered on both bows; a canopy of cloth on four turned posts with a carved fascia, a scalloped
// valance and gold fringe, curtains gathered and tied at each post; inside, a mattress, backrest, bolsters
// and cushions in crewel embroidery over a namda in the footwell; and the boatman cross-legged on the stern
// deck, in his pheran and skullcap, with the heart-shaped paddle.
//
// Every part is one geometry per material (so ~250 boats are a dozen instanced draws), built in the boat's
// frame: x along the boat (bow +x), y up from the waterline, z across (starboard +z). A coarser set of the
// same parts stands in beyond ~150 m.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat } from './materials.js';

const HL = 4.2; // half length
export const FLOOR = 0.08; // top of the floorboards (above the waterline, so the lake never shows inside)
const TH = 0.035; // plank thickness
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sq = (v) => v * v;

// ------------------------------------------------------------------ hull lines
export function halfBeam(x) {
  const t = Math.min(1, Math.abs(x) / HL);
  return Math.max(0.008, 0.68 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.4)), 0.9));
}
/** the top of the side: low amidships, sweeping up into the prow (and less into the stern) */
export function sheerY(x) {
  const t = x / HL, a = Math.max(0, (Math.abs(t) - 0.3) / 0.7);
  return 0.4 + 0.015 * t * t + (t > 0 ? 0.5 : 0.34) * Math.pow(a, 2.1);
}
/** the flat bottom, rockered so both ends ride clear of the water */
function keelY(x) {
  const t = Math.min(1, Math.abs(x) / HL);
  const base = -0.13 + (x > 0 ? 0.36 : 0.3) * Math.pow(t, 3.2);
  // over the last metre the forefoot sweeps up to meet the sheer, so each end comes to a point
  const q = clamp01((t - 0.72) / 0.28), e = Math.pow(q * q * (3 - 2 * q), 1.4);
  return base + e * (sheerY(x) - 0.05 - base);
}
/** half section from the keel line to the gunwale: [fraction of the half beam, fraction of the depth] */
const SEC = [[0, 0], [0.3, 0], [0.55, 0.004], [0.72, 0.02], [0.83, 0.06], [0.9, 0.12], [0.945, 0.21], [0.97, 0.33], [0.985, 0.5], [0.995, 0.7], [1, 0.88], [1, 1]];
const SEC_LO = [SEC[0], SEC[2], SEC[4], SEC[6], SEC[8], SEC[11]];
/** the side's offset (fraction of half beam) at depth fraction yn */
function secZ(yn) {
  for (let k = 1; k < SEC.length - 1; k++) if (yn <= SEC[k + 1][1]) {
    const [z0, y0] = SEC[k], [z1, y1] = SEC[k + 1];
    return z0 + ((z1 - z0) * (yn - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 1;
}

// ------------------------------------------------------------------ texture atlases (uv regions, v up)
// wood: hull side [v .5–1] (u along the boat, v down from the sheer), deck planks [.25–.5],
// smooth grain [0–.25, u 0–.5], carved panel [u .5–.75], light rail [u .75–1]
const W_SMOOTH = [0.01, 0.01, 0.49, 0.24], W_PANEL = [0.5, 0, 0.75, 0.25], W_RAIL = [0.76, 0.01, 0.99, 0.24];
const hullV = (depth) => 0.5 + 0.5 * (1 - clamp01(depth / 0.75));
const plankV = (z) => 0.25 + 0.25 * clamp01(0.5 + z / 1.4);
// fabric: roof [v .625–1], valance scallop tile [u 0–.5, v .125–.625], plain cloth [v 0–.12]
// trim: fringe tile [v .25–1], solid brass [v 0–.2]
const F_PLAIN = [0.6, 0.02, 0.9, 0.1], T_SOLID = [0.1, 0.02, 0.9, 0.18];
// seat (per colourway row): upholstery [u 0–.75], namda [u .75–1]
const S_UPH = [0.005, 0.01, 0.745, 0.99], S_RUG = [0.755, 0.01, 0.995, 0.99];

function remapUV(g, [u0, v0, u1, v1]) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
}
function solidUV(g, [u0, v0, u1, v1]) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2);
  return g;
}
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merge(list) {
  const gs = list.map((g) => {
    let h = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) h.deleteAttribute(k);
    if (!h.attributes.uv) h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
    return h;
  });
  return BGU.mergeGeometries(gs);
}
/** a (nu × nv) quad grid; f(i, j) → [x, y, z, u, v]; normals by the right hand along +i then +j */
function grid(nu, nv, f, flip = false) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const r = f(i, j); pos.push(r[0], r[1], r[2]); uv.push(r[3], r[4]); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1, c = b + 1, d = a + 1;
    if (flip) idx.push(a, d, b, b, d, c); else idx.push(a, b, d, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a quad with its normal turned to face `out` */
function quad(p0, p1, p2, p3, uvs, out) {
  const g = new THREE.BufferGeometry();
  const e1 = new THREE.Vector3().subVectors(p1, p0), e2 = new THREE.Vector3().subVectors(p3, p0);
  const flip = e1.cross(e2).dot(out) < 0;
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0.toArray(), ...p1.toArray(), ...p2.toArray(), ...p3.toArray()], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
  g.setIndex(flip ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]);
  g.computeVertexNormals();
  return g;
}
/** a cylinder from a to b */
function rod(a, b, r0, r1 = r0, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate(a.x, a.y, a.z);
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ hull
function hullOuter(S, sec) {
  const K = sec.length;
  return grid(S, 2 * K - 2, (i, j) => {
    const x = HL * Math.sin(((i / S) * 2 - 1) * (Math.PI / 2));
    const k = Math.abs(j - (K - 1)), sg = j < K - 1 ? -1 : 1;
    const hb = halfBeam(x), ys = sheerY(x), yk = keelY(x);
    const y = yk + (ys - yk) * sec[k][1];
    return [x, y, sg * hb * sec[k][0], (x + HL) / (2 * HL), hullV(ys - y)];
  });
}
// the open well amidships: planked walls down to the floorboards
const WELL0 = -2.42, WELL1 = 2.12, DECK_F = 2.07, DECK_A = -2.37;
function hullInner() {
  const K = SEC.length;
  return grid(24, 2 * K - 2, (i, j) => {
    const x = WELL0 + ((WELL1 - WELL0) * i) / 24;
    const k = Math.abs(j - (K - 1)), sg = j < K - 1 ? -1 : 1;
    const hb = halfBeam(x) - TH, ys = sheerY(x), yk = keelY(x) + TH;
    const y = Math.max(FLOOR, yk + (ys - yk) * SEC[k][1]);
    return [x, y, sg * hb * SEC[k][0], (x + HL) / (2 * HL), 0.25 + 0.25 * clamp01((y - FLOOR) / 0.5)];
  }, true);
}
function gunwale(sg, S) {
  return grid(S, 1, (i, j) => {
    const x = HL * 0.998 * Math.sin(((i / S) * 2 - 1) * (Math.PI / 2)), hb = halfBeam(x);
    const z = sg * (j ? Math.max(0, hb - TH - 0.012) : hb + 0.002);
    return [x, sheerY(x) + 0.004, z, W_SMOOTH[0] + (W_SMOOTH[2] - W_SMOOTH[0]) * (i / S), W_SMOOTH[1] + 0.02 * j];
  }, sg < 0);
}
function deck(xa, xb, S, drop = 0) {
  return grid(S, 6, (i, j) => {
    const x = xa + ((xb - xa) * i) / S, hb = Math.max(0, halfBeam(x) - 0.02), w = (j / 6) * 2 - 1;
    return [x, sheerY(x) - 0.008 - drop + 0.014 * (1 - w * w), w * hb, (x + HL) / (2 * HL), plankV(w * hb)];
  }, true);
}
/** the end walls of the well: the fore one carved, facing the passengers */
function bulkhead(x, faceAft) {
  const K = SEC.length, hb = halfBeam(x) - TH, ys = sheerY(x) - 0.006, yk = keelY(x) + TH;
  const pts = [];
  for (let j = 0; j < 2 * K - 1; j++) {
    const k = Math.abs(j - (K - 1)), sg = j < K - 1 ? -1 : 1;
    const z = sg * hb * SEC[k][0], y = Math.max(FLOOR, yk + (ys - yk) * SEC[k][1]);
    if (y <= FLOOR + 1e-5 && Math.abs(z) < hb * 0.9 && k > 0) continue; // the floor run is one straight edge
    pts.push(new THREE.Vector2(faceAft ? z : -z, y));
  }
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp01(0.5 + p.getX(i) / 1.4), clamp01((p.getY(i) - FLOOR) / (ys - FLOOR)));
  remapUV(g, W_PANEL);
  return g.rotateY(faceAft ? -Math.PI / 2 : Math.PI / 2).translate(x, 0, 0);
}
function rubRail(sg) {
  const pts = [];
  for (let i = 0; i <= 40; i++) { const x = HL * 0.985 * Math.sin(((i / 40) * 2 - 1) * (Math.PI / 2)); pts.push(v3(x, sheerY(x) - 0.03, sg * (halfBeam(x) + 0.008))); }
  return remapUV(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.017, 4), W_RAIL);
}

// ------------------------------------------------------------------ canopy
const RX0 = -2.25, RX1 = 1.95, RZ = 0.71, RY = 1.93, RT = 0.045;
const POSTS = [[-2.12, -1], [-2.12, 1], [1.82, -1], [1.82, 1]].map(([x, sg]) => ({ x, z: sg * (halfBeam(x) - 0.022), y0: sheerY(x) }));
const SCALLOP = 0.34, VAL_TOP = 1.912, VAL_H = 0.3, FR_TOP = 1.93, FR_H = 0.39;
/** depth of the valance's scalloped hem below its top, across one scallop (u 0–1) */
const hemDepth = (u) => 0.205 + 0.085 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u)));

function turnedPost(p) {
  const H = RY - p.y0;
  const prof = [[0, 0], [0.042, 0], [0.042, 0.04], [0.031, 0.05], [0.025, 0.08], [0.025, 0.4], [0.035, 0.425], [0.04, 0.45], [0.035, 0.475], [0.025, 0.5], [0.023, 0.87], [0.033, 0.9], [0.04, 0.94], [0.043, 1], [0, 1]];
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h * H)), 8);
  return remapUV(g, W_SMOOTH).translate(p.x, p.y0, p.z);
}
function roofSlab(segX = 12, segZ = 6) {
  const g = new THREE.BoxGeometry(RX1 - RX0, RT, 2 * RZ, segX, 1, segZ).translate((RX0 + RX1) / 2, RY + RT / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * (1 - sq(p.getZ(i) / RZ)));
  g.computeVertexNormals();
  return remapUV(g, [0, 0.626, 1, 1]);
}
function fascia() {
  const L = RX1 - RX0 + 0.05, cx = (RX0 + RX1) / 2, y = RY + 0.02;
  return [
    new THREE.BoxGeometry(L, 0.085, 0.025).translate(cx, y, RZ + 0.0125),
    new THREE.BoxGeometry(L, 0.085, 0.025).translate(cx, y, -RZ - 0.0125),
    new THREE.BoxGeometry(0.025, 0.085, 2 * RZ).translate(RX1 + 0.0125, y, 0),
    new THREE.BoxGeometry(0.025, 0.085, 2 * RZ).translate(RX0 - 0.0125, y, 0),
  ].map((g) => remapUV(g, W_SMOOTH));
}
/** the four sides of the canopy's skirt, `off` outside the fascia, one quad per scallop */
function skirt(off, top, h, uvTop, uvBot, u0 = 0, u1 = 1, scallops = true) {
  const ex0 = RX0 - 0.025 - off, ex1 = RX1 + 0.025 + off, ez = RZ + 0.025 + off;
  const sides = [[v3(ex0, 0, ez), v3(ex1, 0, ez), v3(0, 0, 1)], [v3(ex1, 0, ez), v3(ex1, 0, -ez), v3(1, 0, 0)], [v3(ex1, 0, -ez), v3(ex0, 0, -ez), v3(0, 0, -1)], [v3(ex0, 0, -ez), v3(ex0, 0, ez), v3(-1, 0, 0)]];
  const out = [];
  for (const [a, b, n] of sides) {
    const L = a.distanceTo(b), k = scallops ? Math.max(1, Math.round(L / SCALLOP)) : 1;
    for (let s = 0; s < k; s++) {
      const p = a.clone().lerp(b, s / k), q = a.clone().lerp(b, (s + 1) / k);
      out.push(quad(v3(p.x, top - h, p.z), v3(q.x, top - h, q.z), v3(q.x, top, q.z), v3(p.x, top, p.z), [[u0, uvBot], [u1, uvBot], [u1, uvTop], [u0, uvTop]], n));
    }
  }
  return out;
}
/** curtains gathered round each post and tied at the middle */
function drape(p) {
  const prof = [[0.12, 0.5], [0.14, 0.53], [0.135, 0.64], [0.112, 0.86], [0.075, 1.08], [0.047, 1.2], [0.05, 1.24], [0.068, 1.42], [0.098, 1.66], [0.11, 1.8], [0.115, 1.905]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const f = 1 + 0.2 * Math.sin(7 * a + y * 1.7) + 0.08 * Math.sin(13 * a - y * 3);
    pos.setXYZ(i, x * f * 0.9, y, z * f * 0.72);
  }
  g.computeVertexNormals();
  // a little inboard of the post, so the curtain wraps it
  return g.translate(p.x + (p.x > 0 ? -0.035 : 0.035), 0, p.z * 0.94);
}

// ------------------------------------------------------------------ the well: mattress, cushions, rug
const SEAT_X0 = -1.95, SEAT_X1 = 1.25, SEAT_TOP = FLOOR + 0.17;
function seat() {
  const parts = [];
  const mattress = new RoundedBoxGeometry(SEAT_X1 - SEAT_X0, 0.17, 1.1, 2, 0.05).translate((SEAT_X0 + SEAT_X1) / 2, FLOOR + 0.085, 0);
  parts.push(remapUV(mattress, S_UPH));
  // backrest raked back against the aft bulkhead
  parts.push(remapUV(new RoundedBoxGeometry(0.15, 0.58, 1.06, 2, 0.05).rotateZ(0.26).translate(SEAT_X0 + 0.02, SEAT_TOP + 0.27, 0), S_UPH));
  // gol takiya bolsters along both sides
  for (const sg of [-1, 1]) parts.push(remapUV(new THREE.CylinderGeometry(0.075, 0.075, 1.5, 12, 1).rotateZ(Math.PI / 2).translate(-1.0, SEAT_TOP + 0.07, sg * 0.46), S_UPH));
  // two cushions leaning on the backrest
  for (const sg of [-1, 1]) {
    const c = new RoundedBoxGeometry(0.13, 0.42, 0.42, 2, 0.06);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setX(i, p.getX(i) * (1 + 0.8 * (1 - sq(y / 0.21)) * (1 - sq(z / 0.21)))); }
    c.computeVertexNormals();
    parts.push(remapUV(c.rotateZ(0.42).rotateY(sg * 0.12).translate(SEAT_X0 + 0.24, SEAT_TOP + 0.2, sg * 0.25), S_UPH));
  }
  // namda rug in the footwell
  const hw = halfBeam(1.7) - TH - 0.06;
  parts.push(remapUV(new THREE.PlaneGeometry(DECK_F - SEAT_X1 - 0.04, 2 * hw).rotateX(-Math.PI / 2).translate((SEAT_X1 + DECK_F) / 2, FLOOR + 0.006, 0), S_RUG));
  return merge(parts);
}

// ------------------------------------------------------------------ boatman & paddle
const MAN_X = -3.06, MAN_Y = sheerY(-3.06) - 0.012;
export const OAR_PIVOT = v3(MAN_X, MAN_Y + 0.6, 0);
const COL = { pheran: '#5b5148', pheranDark: '#463d35', skin: '#b98262', cap: '#e9e3d3', beard: '#6b645c', wood: '#7a5233', woodDark: '#4e321e' };

function boatman(lo = false) {
  const seg = lo ? 7 : 14;
  const prof = [[0, 0], [0.3, 0], [0.345, 0.05], [0.335, 0.14], [0.275, 0.26], [0.225, 0.38], [0.205, 0.5], [0.2, 0.58], [0.17, 0.64], [0.09, 0.68], [0.05, 0.7]];
  const body = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg).scale(0.8, 1, 1);
  const parts = [paint(body, COL.pheran)];
  parts.push(paint(new THREE.CylinderGeometry(0.042, 0.048, 0.1, lo ? 5 : 8).translate(0, 0.72, 0), COL.skin));
  parts.push(paint(new THREE.SphereGeometry(0.095, lo ? 7 : 14, lo ? 5 : 10).scale(0.95, 1.12, 0.88).translate(0.005, 0.84, 0), COL.skin));
  parts.push(paint(new THREE.SphereGeometry(0.1, lo ? 7 : 14, lo ? 3 : 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.97, 0.62, 0.92).translate(-0.004, 0.875, 0), COL.cap));
  if (!lo) {
    parts.push(paint(new THREE.SphereGeometry(0.06, 10, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65).scale(0.75, 1.05, 1.08).translate(0.035, 0.81, 0), COL.beard));
    parts.push(paint(new THREE.SphereGeometry(0.018, 6, 4).scale(1.4, 1, 1).translate(0.098, 0.84, 0), COL.skin)); // nose
    // the pheran's dark hem and the slit at the throat
    parts.push(paint(new THREE.TorusGeometry(0.33, 0.016, 4, 18).rotateX(Math.PI / 2).scale(0.8, 1, 1.01).translate(0, 0.1, 0), COL.pheranDark));
  }
  return merge(parts).translate(MAN_X, MAN_Y, 0);
}
function paddle(lo = false) {
  // a heart-shaped blade (lobes at the loom, point at the tip) on a long shaft, held across the body
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.06, 0.03, 0.17, -0.02, 0.165, -0.13);
  s.bezierCurveTo(0.16, -0.26, 0.06, -0.36, 0, -0.5);
  s.bezierCurveTo(-0.06, -0.36, -0.16, -0.26, -0.165, -0.13);
  s.bezierCurveTo(-0.17, -0.02, -0.06, 0.03, 0, 0);
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: !lo, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 1, curveSegments: lo ? 4 : 10 });
  blade.translate(0, 0, -0.008).rotateY(Math.PI / 2).translate(0, -1.52, 0);
  const parts = [paint(blade, COL.wood)];
  parts.push(paint(new THREE.CylinderGeometry(0.021, 0.024, 1.6, lo ? 5 : 8).translate(0, -0.76, 0), COL.wood));
  parts.push(paint(new THREE.CylinderGeometry(0.03, 0.022, 0.12, lo ? 5 : 8).translate(0, -1.5, 0), COL.woodDark)); // collar where the blade joins
  // carry it from the paddle's frame (shaft down -y, blade face ±x) to the boatman's hands
  const G = v3(MAN_X + 0.24, MAN_Y + 0.8, 0.1), B = v3(MAN_X - 0.19, -0.25, 0.86);
  const Y = new THREE.Vector3().subVectors(G, B).normalize();
  const X = new THREE.Vector3(1, 0, 0).addScaledVector(Y, -Y.x).normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y);
  const M = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(G);
  const oar = merge(parts).applyMatrix4(M);
  const arms = [];
  const down = Y.clone().negate();
  const hands = [G.clone().addScaledVector(down, 0.06), G.clone().addScaledVector(down, 0.62)];
  const shoulders = [v3(MAN_X + 0.02, MAN_Y + 0.6, -0.17), v3(MAN_X + 0.02, MAN_Y + 0.6, 0.17)];
  for (let k = 0; k < 2; k++) {
    const sh = shoulders[k], h = hands[k];
    const el = sh.clone().lerp(h, 0.5).add(v3(-0.04, -0.12, k ? 0.06 : -0.02));
    arms.push(paint(rod(sh, el, 0.058, 0.05, lo ? 5 : 8), COL.pheran), paint(rod(el, h, 0.05, 0.04, lo ? 5 : 8), COL.pheran));
    if (!lo) arms.push(paint(new THREE.SphereGeometry(0.058, 8, 6).translate(el.x, el.y, el.z), COL.pheran));
    arms.push(paint(new THREE.SphereGeometry(0.042, lo ? 5 : 8, lo ? 4 : 6).translate(h.x, h.y, h.z), COL.skin));
  }
  return merge([oar, ...arms]);
}
/** a stroke at phase p (0–1): the blade sweeps aft in the water, then lifts and swings forward */
export function strokePose(p, amp = 1) {
  const A = 0.42;
  let sweep, lift;
  if (p < 0.58) { const q = p / 0.58, e = q * q * (3 - 2 * q); sweep = A - 2 * A * e; lift = 0; }
  else { const q = (p - 0.58) / 0.42, e = q * q * (3 - 2 * q); sweep = -A + 2 * A * e; lift = Math.sin(Math.PI * q) * 0.38; }
  return { sweep: sweep * amp, lift: lift * amp };
}
const _ra = new THREE.Matrix4(), _rb = new THREE.Matrix4(), _t = new THREE.Matrix4();
/** the paddle's matrix (boat frame) for a pose: about the boatman's shoulders */
export function oarMatrix(sweep, lift, out) {
  const P = OAR_PIVOT;
  out.makeTranslation(P.x, P.y, P.z);
  out.multiply(_ra.makeRotationZ(sweep)).multiply(_rb.makeRotationX(-lift));
  return out.multiply(_t.makeTranslation(-P.x, -P.y, -P.z));
}
/** the boatman leans into the stroke */
export function manMatrix(sweep, out) {
  out.makeTranslation(MAN_X, MAN_Y, 0);
  out.multiply(_ra.makeRotationZ(-sweep * 0.22));
  return out.multiply(_t.makeTranslation(-MAN_X, -MAN_Y, 0));
}

// ------------------------------------------------------------------ brass & fringe
function trim() {
  const parts = [...skirt(0.006, FR_TOP, FR_H, 1, 0.25)];
  const solid = [];
  for (const x of [RX0 - 0.012, RX1 + 0.012]) for (const z of [-RZ - 0.012, RZ + 0.012]) {
    solid.push(new THREE.SphereGeometry(0.032, 10, 8).translate(x, RY + 0.095, z));
    solid.push(new THREE.ConeGeometry(0.014, 0.08, 8).translate(x, RY + 0.16, z));
    solid.push(new THREE.CylinderGeometry(0.02, 0.026, 0.03, 8).translate(x, RY + 0.065, z));
  }
  // gold braid edging the top of the roof (following its camber across the ends)
  for (const sg of [-1, 1]) solid.push(new THREE.BoxGeometry(RX1 - RX0 + 0.05, 0.012, 0.03).translate((RX0 + RX1) / 2, RY + RT + 0.003, sg * (RZ - 0.003)));
  for (const x of [RX0 + 0.003, RX1 - 0.003]) {
    const b = new THREE.BoxGeometry(0.03, 0.012, 2 * RZ, 1, 1, 8), p = b.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * (1 - sq(p.getZ(i) / RZ)));
    solid.push(b.translate(x, RY + RT + 0.003, 0));
  }
  // a kalash finial at the middle of each end of the roof
  const kal = [[0, 0], [0.03, 0], [0.032, 0.012], [0.02, 0.02], [0.045, 0.05], [0.05, 0.075], [0.035, 0.1], [0.014, 0.115], [0.02, 0.13], [0.006, 0.19], [0, 0.2]];
  for (const x of [RX0 - 0.012, RX1 + 0.012]) solid.push(new THREE.LatheGeometry(kal.map(([r, h]) => new THREE.Vector2(r, h)), 10).translate(x, RY + 0.06, 0));
  // tie-backs on the curtains, collars at the post feet
  for (const p of POSTS) {
    solid.push(new THREE.TorusGeometry(0.052, 0.011, 5, 16).rotateX(Math.PI / 2).scale(0.95, 1, 0.8).translate(p.x + (p.x > 0 ? -0.035 : 0.035), 1.215, p.z * 0.94));
    solid.push(new THREE.CylinderGeometry(0.047, 0.047, 0.02, 8).translate(p.x, p.y0 + 0.01, p.z));
  }
  // the brass cap on the prow, and a smaller one on the stern
  for (const [x, s] of [[HL - 0.02, 1], [-HL + 0.02, -0.7]]) {
    const y = sheerY(x);
    solid.push(new THREE.ConeGeometry(0.03 * Math.abs(s), 0.17 * Math.abs(s), 8).rotateZ(-Math.sign(s) * 1.0).translate(x + Math.sign(s) * 0.05, y + 0.04, 0));
    solid.push(new THREE.SphereGeometry(0.032 * Math.abs(s), 8, 6).translate(x, y + 0.01, 0));
  }
  return merge([...parts, ...solid.map((g) => solidUV(g, T_SOLID))]);
}

// ------------------------------------------------------------------ name boards
export const SHIKARA_NAMES = ['Dil Bahar', 'Gul-e-Lalla', 'Shahzada', 'Lalla Rookh', 'Mehboob', 'Bulbul', 'Gulfam', 'Noor Jahan'];
function nameBoards() {
  const xa = 0.42, xb = 2.02, d0 = 0.165, d1 = 0.295;
  const side = (sg) => grid(16, 3, (i, j) => {
    const x = xa + ((xb - xa) * i) / 16, d = d1 - ((d1 - d0) * j) / 3; // j = 0 at the bottom
    const ys = sheerY(x), yk = keelY(x), y = ys - d;
    const z = sg * (halfBeam(x) * secZ((y - yk) / (ys - yk)) + 0.004);
    return [x, y, z, sg > 0 ? i / 16 : 1 - i / 16, j / 3];
  }, sg < 0);
  return merge([side(1), side(-1)]);
}

// ------------------------------------------------------------------ low-detail stand-ins
function lowWood() {
  const g = [hullOuter(18, SEC_LO), deck(HL * -0.97, HL * 0.97, 10, 0.16)];
  for (const p of POSTS) g.push(remapUV(new THREE.CylinderGeometry(0.03, 0.03, RY - p.y0, 4).translate(p.x, (RY + p.y0) / 2, p.z), W_SMOOTH));
  return merge(g);
}
function lowFabric() {
  const roof = roofSlab(2, 2);
  const band = new THREE.BoxGeometry(RX1 - RX0 + 0.06, 0.24, 2 * RZ + 0.06).translate((RX0 + RX1) / 2, RY - 0.08, 0);
  return merge([roof, solidUV(band, F_PLAIN)]);
}

// ------------------------------------------------------------------ geometry sets
let _geo;
/** { near: {part: geometry}, far: {part: geometry} } (shared: clone before adding attributes per mesh) */
export function shikaraGeometries() {
  if (_geo) return _geo;
  const wood = merge([
    hullOuter(56, SEC), hullInner(), gunwale(1, 56), gunwale(-1, 56),
    deck(DECK_F, HL - 0.02, 16), deck(-HL + 0.02, DECK_A, 14), bulkhead(DECK_F + 0.01, true), bulkhead(DECK_A - 0.01, false),
    rubRail(1), rubRail(-1), ...POSTS.map(turnedPost), ...fascia(),
  ]);
  const fabric = merge([roofSlab(), ...skirt(0.003, VAL_TOP, VAL_H, 0.625, 0.125, 0, 0.5)]);
  const drapes = merge(POSTS.map(drape));
  _geo = {
    near: { wood, fabric, drapes, seat: seat(), trim: trim(), man: boatman(), oar: paddle(), plate: nameBoards() },
    far: {
      wood: lowWood(), fabric: lowFabric(),
      seat: merge([remapUV(new THREE.BoxGeometry(SEAT_X1 - SEAT_X0, 0.17, 1.1).translate((SEAT_X0 + SEAT_X1) / 2, FLOOR + 0.085, 0), S_UPH), remapUV(new THREE.BoxGeometry(0.15, 0.58, 1.06).rotateZ(0.26).translate(SEAT_X0 + 0.02, SEAT_TOP + 0.27, 0), S_UPH)]),
      man: boatman(true),
    },
  };
  return _geo;
}

// ------------------------------------------------------------------ textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function rosette(g, x, y, r, petals, fill, center, rot = 0) {
  g.fillStyle = fill;
  for (let k = 0; k < petals; k++) {
    const a = rot + (k / petals) * Math.PI * 2;
    g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.3, a, 0, 7); g.fill();
  }
  g.fillStyle = center; g.beginPath(); g.arc(x, y, r * 0.26, 0, 7); g.fill();
}
function leaf(g, x, y, len, a, fill) {
  g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = fill;
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.32, len, 0); g.quadraticCurveTo(len * 0.5, len * 0.32, 0, 0); g.fill();
  g.restore();
}
/** the Kashmiri boteh: a teardrop whose tip curls over */
function boteh(g, x, y, s, rot, fill, line, inner) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
  g.beginPath();
  g.moveTo(0.35, -1.05);
  g.bezierCurveTo(1.05, -0.55, 1.1, 0.75, 0.05, 1.0);
  g.bezierCurveTo(-1.0, 1.1, -1.05, -0.1, -0.35, -0.3);
  g.bezierCurveTo(0.05, -0.45, 0.3, -0.7, 0.35, -1.05);
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (line) { g.lineWidth = 0.09; g.strokeStyle = line; g.stroke(); }
  if (inner) { g.fillStyle = inner; g.beginPath(); g.ellipse(0.05, 0.35, 0.32, 0.4, 0.3, 0, 7); g.fill(); rosette(g, 0.05, 0.35, 0.28, 6, line || inner, fill); }
  g.restore();
}

function woodTexture() {
  const W = 4096, H = 1024, c = canvas(W, H), g = c.getContext('2d'), r = rng(11);
  const grain = (x0, y0, w, h, base, n, horiz = true) => {
    g.fillStyle = base; g.fillRect(x0, y0, w, h);
    for (let i = 0; i < n; i++) {
      const y = y0 + r() * h, x = x0 + r() * w, L = (0.1 + r() * 0.5) * w, dark = r() < 0.55;
      g.strokeStyle = dark ? `rgba(20,10,4,${0.08 + r() * 0.18})` : `rgba(255,220,170,${0.04 + r() * 0.08})`;
      g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath();
      if (horiz) { g.moveTo(x, y); g.bezierCurveTo(x + L * 0.3, y + (r() - 0.5) * 6, x + L * 0.7, y + (r() - 0.5) * 6, x + L, y + (r() - 0.5) * 4); }
      else { g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 6, y + L * 0.3); }
      g.stroke();
    }
  };
  // ---- hull side: rows 0–512 = 0–0.75 m below the sheer, x along 8.4 m
  const sx = W / 8.4, sy = 512 / 0.75;
  grain(0, 0, W, 512, '#3d2516', 2600);
  g.save(); g.scale(sx, sy);
  // strakes
  for (let y = 0.25; y < 0.75; y += 0.105) {
    g.fillStyle = 'rgba(16,8,3,0.75)'; g.fillRect(0, y, 8.4, 0.004);
    g.fillStyle = 'rgba(255,210,160,0.08)'; g.fillRect(0, y + 0.004, 8.4, 0.003);
  }
  // copper nails along the strakes
  g.fillStyle = 'rgba(30,18,10,0.7)';
  for (let y = 0.25; y < 0.75; y += 0.105) for (let x = 0.1; x < 8.4; x += 0.42) { g.beginPath(); g.arc(x, y + 0.012, 0.0045, 0, 7); g.fill(); }
  // darker toward the water and below it (tar)
  let gr = g.createLinearGradient(0, 0.3, 0, 0.62);
  gr.addColorStop(0, 'rgba(14,8,4,0)'); gr.addColorStop(1, 'rgba(14,8,4,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0.3, 8.4, 0.45);
  // the gunwale lip
  g.fillStyle = '#6b4427'; g.fillRect(0, 0, 8.4, 0.03);
  g.fillStyle = 'rgba(255,225,180,0.16)'; g.fillRect(0, 0.003, 8.4, 0.006);
  // painted band: bottle green with gold lines and a vine of blossoms
  g.fillStyle = '#173229'; g.fillRect(0, 0.034, 8.4, 0.11);
  g.fillStyle = '#c9a24c'; g.fillRect(0, 0.034, 8.4, 0.005); g.fillRect(0, 0.139, 8.4, 0.005);
  g.fillStyle = '#7a1d24'; g.fillRect(0, 0.146, 8.4, 0.006);
  const mid = 0.089, amp = 0.022, per = 0.34;
  g.strokeStyle = '#8aa145'; g.lineWidth = 0.0035;
  g.beginPath();
  for (let x = 0; x <= 8.4; x += 0.01) { const y = mid + amp * Math.sin((x / per) * Math.PI * 2); if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  for (let x = 0; x < 8.4; x += per / 2) {
    const k = Math.round(x / (per / 2)), up = k % 2 === 0;
    // leaves either side of the stem between blossoms
    const lx = x + per / 8, ly = mid + amp * Math.sin(((x + per / 8) / per) * Math.PI * 2);
    leaf(g, lx, ly, 0.03, up ? -0.9 : 0.9, '#5f7d34');
    leaf(g, lx, ly, 0.026, up ? 2.4 : -2.4, '#6f8f3a');
    // blossoms on the crests and troughs
    const by = mid + amp * Math.sin(((x + per / 4) / per) * Math.PI * 2) * 1.0;
    const bx = x + per / 4;
    rosette(g, bx, by, 0.021, 5, up ? '#efe0bf' : '#c8414a', up ? '#c8414a' : '#f2cf6a', k * 0.4);
  }
  g.restore();
  // ---- deck planks: rows 512–768, across 1.4 m
  grain(0, 512, W, 256, '#553621', 1600);
  for (let k = 0; k <= 14; k++) { const y = 512 + (k / 14) * 256; g.fillStyle = 'rgba(25,12,5,0.7)'; g.fillRect(0, y - 1.2, W, 2.4); g.fillStyle = 'rgba(255,220,170,0.1)'; g.fillRect(0, y + 1.2, W, 1.2); }
  for (let k = 0; k < 60; k++) { const x = r() * W, y = 512 + Math.floor(r() * 14) * (256 / 14); g.fillStyle = 'rgba(25,12,5,0.6)'; g.fillRect(x, y, 2.5, 256 / 14); } // butt joints
  // ---- smooth grain (posts, fascia, gunwale cap)
  grain(0, 768, 2048, 256, '#5a3820', 900);
  // ---- carved panel (the fore bulkhead): a frame of mouldings round a pierced lattice and rosettes
  {
    const x0 = 2048, w = 1024, y0 = 768, h = 256;
    grain(x0, y0, w, h, '#5e3b22', 500);
    g.save(); g.translate(x0, y0);
    const frame = (x, y, ww, hh, lw, col) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(x, y, ww, hh); };
    frame(10, 10, w - 20, h - 20, 8, 'rgba(255,215,160,0.18)');
    frame(18, 18, w - 36, h - 36, 4, 'rgba(15,8,3,0.6)');
    const cells = 7, cw = (w - 80) / cells;
    for (let k = 0; k < cells; k++) {
      const cx = 40 + k * cw + cw / 2, cy = h / 2;
      g.fillStyle = 'rgba(14,7,3,0.7)';
      g.beginPath(); g.moveTo(cx - cw * 0.38, cy + 70); g.lineTo(cx - cw * 0.38, cy - 30); g.quadraticCurveTo(cx - cw * 0.38, cy - 90, cx, cy - 100); g.quadraticCurveTo(cx + cw * 0.38, cy - 90, cx + cw * 0.38, cy - 30); g.lineTo(cx + cw * 0.38, cy + 70); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,215,160,0.22)'; g.lineWidth = 3; g.stroke();
      // lattice inside the arch
      g.save(); g.clip();
      g.strokeStyle = '#6a4427'; g.lineWidth = 5;
      for (let d = -200; d < 200; d += 22) { g.beginPath(); g.moveTo(cx + d, cy - 110); g.lineTo(cx + d + 200, cy + 90); g.stroke(); g.beginPath(); g.moveTo(cx + d, cy - 110); g.lineTo(cx + d - 200, cy + 90); g.stroke(); }
      g.restore();
      rosette(g, cx, cy - 15, 18, 8, '#7d5232', '#c9a24c', k);
    }
    g.restore();
  }
  // ---- light rail
  grain(3072, 768, 1024, 256, '#8a5a32', 400);
  return tex(c);
}

function fabricTexture() {
  const c = canvas(1024, 1024), g = c.getContext('2d'), r = rng(5);
  g.clearRect(0, 0, 1024, 1024);
  // ---- roof (rows 0–384 = 1.48 m across, 4.2 m along): a deep field framed by a lighter border
  g.save();
  g.fillStyle = '#9c9c9c'; g.fillRect(0, 0, 1024, 384);
  g.scale(1024 / 4.2, 384 / 1.48);
  const B = 0.14;
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 4.2, B); g.fillRect(0, 1.48 - B, 4.2, B); g.fillRect(0, 0, B, 1.48); g.fillRect(4.2 - B, 0, B, 1.48);
  g.strokeStyle = '#6a6a6a'; g.lineWidth = 0.012; g.strokeRect(B, B, 4.2 - 2 * B, 1.48 - 2 * B);
  g.strokeStyle = '#e8e8e8'; g.lineWidth = 0.006; g.strokeRect(B + 0.025, B + 0.025, 4.2 - 2 * B - 0.05, 1.48 - 2 * B - 0.05);
  for (let x = 0.12; x < 4.2; x += 0.17) for (const y of [B / 2, 1.48 - B / 2]) { rosette(g, x, y, 0.05, 5, '#8a8a8a', '#f0f0f0', x); leaf(g, x + 0.05, y, 0.04, 0, '#a8a8a8'); }
  for (let y = 0.12; y < 1.48; y += 0.17) for (const x of [B / 2, 4.2 - B / 2]) rosette(g, x, y, 0.05, 5, '#8a8a8a', '#f0f0f0', y);
  // field: a trellis of fine light lines with sprigs at the crossings, a medallion in the middle
  g.save(); g.beginPath(); g.rect(B + 0.03, B + 0.03, 4.2 - 2 * B - 0.06, 1.48 - 2 * B - 0.06); g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 0.006;
  for (let d = -2; d < 6; d += 0.24) { g.beginPath(); g.moveTo(d, 0); g.lineTo(d + 1.48, 1.48); g.stroke(); g.beginPath(); g.moveTo(d + 1.48, 0); g.lineTo(d, 1.48); g.stroke(); }
  for (let i = -10; i < 30; i++) for (let j = -10; j < 10; j++) {
    const x = 0.12 * i * 2 + (j % 2 ? 0.12 : 0), y = 0.12 * j + 0.02;
    if (x < 0 || x > 4.2 || y < 0 || y > 1.48) continue;
    rosette(g, x, y, 0.035, 4, 'rgba(255,255,255,0.45)', '#7a7a7a', 0.78);
  }
  g.fillStyle = '#b8b8b8'; g.beginPath(); g.ellipse(2.1, 0.74, 0.34, 0.26, 0, 0, 7); g.fill();
  g.strokeStyle = '#f0f0f0'; g.lineWidth = 0.012; g.stroke();
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; boteh(g, 2.1 + Math.cos(a) * 0.2, 0.74 + Math.sin(a) * 0.15, 0.05, a + Math.PI / 2, '#e4e4e4', '#7a7a7a'); }
  rosette(g, 2.1, 0.74, 0.08, 8, '#f2f2f2', '#7a7a7a');
  g.restore();
  g.restore();
  // weave noise
  const id = g.getImageData(0, 0, 1024, 384), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 14 + ((i / 4) % 2 ? 4 : -4); d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
  // ---- valance scallop tile (rows 384–896 = 0.30 m, x 0–512 = one 0.34 m scallop)
  g.save(); g.translate(0, 384); g.scale(512 / SCALLOP, 512 / VAL_H);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(SCALLOP, 0);
  for (let k = 40; k >= 0; k--) { const u = k / 40; g.lineTo(u * SCALLOP, hemDepth(u)); }
  g.closePath();
  g.save(); g.clip();
  g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, SCALLOP, VAL_H);
  // gathered folds
  for (let k = 0; k < 64; k++) { const u = k / 64; g.fillStyle = `rgba(0,0,0,${0.06 + 0.06 * Math.sin(u * Math.PI * 2 * 5)})`; g.fillRect(u * SCALLOP, 0, SCALLOP / 64 + 0.001, VAL_H); }
  // top band
  g.fillStyle = '#f0f0f0'; g.fillRect(0, 0, SCALLOP, 0.04);
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0.04, SCALLOP, 0.005);
  for (let x = 0.0; x <= SCALLOP; x += SCALLOP / 6) { g.fillStyle = '#8a8a8a'; g.beginPath(); g.arc(x, 0.02, 0.007, 0, 7); g.fill(); }
  // hem border along the scallop
  g.strokeStyle = '#7d7d7d'; g.lineWidth = 0.028;
  g.beginPath(); for (let k = 0; k <= 40; k++) { const u = k / 40; const y = hemDepth(u); if (!k) g.moveTo(u * SCALLOP, y); else g.lineTo(u * SCALLOP, y); } g.stroke();
  g.strokeStyle = '#f5f5f5'; g.lineWidth = 0.004; g.setLineDash([0.008, 0.006]);
  g.beginPath(); for (let k = 0; k <= 40; k++) { const u = k / 40; const y = hemDepth(u) - 0.022; if (!k) g.moveTo(u * SCALLOP, y); else g.lineTo(u * SCALLOP, y); } g.stroke();
  g.setLineDash([]);
  // a boteh in each scallop, with sprigs either side
  boteh(g, SCALLOP / 2, 0.16, 0.06, 0.25, '#f3f3f3', '#6e6e6e', '#a0a0a0');
  for (const s of [-1, 1]) { leaf(g, SCALLOP / 2 + s * 0.085, 0.13, 0.05, s > 0 ? -0.6 : Math.PI + 0.6, '#ececec'); rosette(g, SCALLOP / 2 + s * 0.12, 0.085, 0.016, 5, '#f5f5f5', '#7a7a7a'); }
  g.restore();
  g.restore();
  // ---- plain cloth (low-detail skirt)
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 896, 1024, 128);
  const t = tex(c);
  return t;
}

function trimTexture() {
  const c = canvas(512, 512), g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);
  const gold = '#d8ab4e', hi = '#f6dc91', lo = '#8c6422';
  // fringe tile rows 0–384 = FR_H, x = one scallop
  g.save(); g.scale(512 / SCALLOP, 384 / FR_H);
  // twisted cord along the top, over the valance's upper edge
  const yb = FR_TOP - VAL_TOP; // where the valance starts, below the fringe's top
  g.fillStyle = lo; g.fillRect(0, yb - 0.004, SCALLOP, 0.026);
  for (let x = -0.01; x < SCALLOP; x += 0.012) { g.fillStyle = gold; g.beginPath(); g.ellipse(x + 0.006, yb + 0.009, 0.0075, 0.0095, 0.7, 0, 7); g.fill(); g.fillStyle = hi; g.beginPath(); g.ellipse(x + 0.004, yb + 0.006, 0.003, 0.004, 0.7, 0, 7); g.fill(); }
  // a cord along the scalloped hem, tassels hanging from it
  const hem = (u) => yb + hemDepth(u);
  g.lineCap = 'round';
  g.strokeStyle = lo; g.lineWidth = 0.011;
  g.beginPath(); for (let k = 0; k <= 48; k++) { const u = k / 48; if (!k) g.moveTo(u * SCALLOP, hem(u)); else g.lineTo(u * SCALLOP, hem(u)); } g.stroke();
  g.strokeStyle = gold; g.lineWidth = 0.007;
  g.beginPath(); for (let k = 0; k <= 48; k++) { const u = k / 48; if (!k) g.moveTo(u * SCALLOP, hem(u) - 0.001); else g.lineTo(u * SCALLOP, hem(u) - 0.001); } g.stroke();
  const n = 10;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n, x = u * SCALLOP, y = hem(u), L = 0.05 + 0.012 * Math.sin(u * Math.PI);
    g.fillStyle = lo; g.beginPath(); g.ellipse(x, y + 0.008, 0.0065, 0.0085, 0, 0, 7); g.fill();
    g.fillStyle = gold; g.beginPath(); g.ellipse(x - 0.001, y + 0.007, 0.0048, 0.0065, 0, 0, 7); g.fill();
    for (let s = -2; s <= 2; s++) {
      g.strokeStyle = s % 2 ? lo : gold; g.lineWidth = 0.0024;
      g.beginPath(); g.moveTo(x + s * 0.0013, y + 0.014); g.quadraticCurveTo(x + s * 0.0022, y + 0.014 + L * 0.6, x + s * 0.0032, y + 0.014 + L); g.stroke();
    }
  }
  g.restore();
  // solid brass
  const gr = g.createLinearGradient(0, 400, 0, 512); gr.addColorStop(0, hi); gr.addColorStop(0.5, gold); gr.addColorStop(1, lo);
  g.fillStyle = gr; g.fillRect(0, 400, 512, 112);
  return tex(c, { aniso: 4 });
}

function drapeTexture() {
  const c = canvas(256, 512), g = c.getContext('2d'), r = rng(9);
  g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, 256, 512);
  for (let x = 0; x < 256; x += 2) { const v = 0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 2 * 7); g.fillStyle = `rgba(0,0,0,${0.03 + 0.12 * v})`; g.fillRect(x, 0, 2, 512); }
  for (let k = 0; k < 140; k++) rosette(g, r() * 256, r() * 470, 4 + r() * 2, 5, 'rgba(255,255,255,0.7)', 'rgba(110,110,110,0.8)', r() * 6);
  // a bordered hem (lathe v runs from the hem up)
  g.fillStyle = '#f1f1f1'; g.fillRect(0, 480, 256, 32); g.fillStyle = '#8a8a8a'; g.fillRect(0, 476, 256, 4); g.fillRect(0, 496, 256, 3);
  return tex(c, { aniso: 4 });
}

/** crewel embroidery and namda rugs, one colourway per row */
const SEAT_WAYS = [
  { ground: '#7a1820', a: '#d7a748', b: '#efe0bf', c: '#2f5a3a', rug: '#efe3c6', rugA: '#9b2a2a', rugB: '#3f6b3a', rugEdge: '#9b2a2a' },
  { ground: '#e9dcc0', a: '#a3312b', b: '#56762f', c: '#c78a2c', rug: '#8e2424', rugA: '#efe0bf', rugB: '#d9a441', rugEdge: '#2a2a46' },
  { ground: '#1f2f5c', a: '#d6a648', b: '#c5677a', c: '#e7dcc4', rug: '#e9dcc0', rugA: '#1f2f5c', rugB: '#b5413d', rugEdge: '#1f2f5c' },
  { ground: '#214e3c', a: '#efe0bf', b: '#d98c2b', c: '#b33a3a', rug: '#7a1820', rugA: '#efe0bf', rugB: '#6f8f3a', rugEdge: '#d7a748' },
];
function seatTexture() {
  const c = canvas(1024, 1024), g = c.getContext('2d'), r = rng(23);
  SEAT_WAYS.forEach((w, row) => {
    const y0 = (SEAT_WAYS.length - 1 - row) * 256;
    g.save(); g.translate(0, y0);
    // upholstery: border band, allover boteh and blossoms
    g.fillStyle = w.ground; g.fillRect(0, 0, 768, 256);
    g.strokeStyle = w.a; g.lineWidth = 6; g.strokeRect(8, 8, 752, 240);
    g.lineWidth = 2; g.strokeRect(16, 16, 736, 224);
    g.save(); g.beginPath(); g.rect(18, 18, 732, 220); g.clip();
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) {
      const x = 30 + i * 86 + (j % 2) * 43, y = 34 + j * 62;
      boteh(g, x, y, 15, (j % 2 ? 0.5 : -0.5) + (r() - 0.5) * 0.2, w.a, w.c, w.b);
      leaf(g, x + 26, y - 10, 16, -0.6, w.c);
      rosette(g, x + 34, y + 20, 7, 5, w.b, w.a, r() * 6);
    }
    g.restore();
    // stitch texture
    for (let k = 0; k < 2500; k++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'; g.fillRect(r() * 768, r() * 256, 2, 1); }
    // namda: felt ground, a bold border, a big flower spray in the middle
    g.fillStyle = w.rug; g.fillRect(768, 0, 256, 256);
    g.strokeStyle = w.rugEdge; g.lineWidth = 12; g.strokeRect(780, 12, 232, 232);
    g.strokeStyle = w.rugB; g.lineWidth = 3; g.strokeRect(794, 26, 204, 204);
    g.strokeStyle = w.rugB; g.lineWidth = 4;
    g.beginPath(); g.moveTo(896, 210); g.bezierCurveTo(870, 160, 930, 110, 896, 50); g.stroke();
    for (let k = 0; k < 5; k++) { const yy = 190 - k * 32, s = k % 2 ? 1 : -1; leaf(g, 896, yy, 34, s > 0 ? -0.5 : Math.PI + 0.5, w.rugB); }
    for (const [x, y, rr] of [[896, 70, 26], [850, 130, 18], [944, 120, 18], [870, 190, 14], [930, 185, 14]]) rosette(g, x, y, rr, 6, w.rugA, w.rugEdge, x);
    for (const [x, y] of [[810, 40], [982, 40], [810, 216], [982, 216]]) rosette(g, x, y, 10, 5, w.rugA, w.rugB);
    for (let k = 0; k < 1800; k++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'; g.fillRect(768 + r() * 256, r() * 256, 2, 2); }
    g.restore();
  });
  return tex(c, { aniso: 4 });
}

function nameTexture() {
  const c = canvas(1024, 1024), g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 1024);
  SHIKARA_NAMES.forEach((name, row) => {
    const y0 = (SHIKARA_NAMES.length - 1 - row) * 128;
    g.save(); g.translate(512, y0 + 70);
    g.scale(0.66, 1); // the board is longer than its row of the atlas
    g.font = 'italic 700 74px Georgia, "Times New Roman", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 9; g.strokeStyle = 'rgba(30,14,6,0.95)'; g.strokeText(name, 0, 0);
    const gr = g.createLinearGradient(0, -36, 0, 36); gr.addColorStop(0, '#fbeab0'); gr.addColorStop(1, '#e2b75a');
    g.fillStyle = gr; g.fillText(name, 0, 0);
    const w = g.measureText(name).width / 2;
    // little painted flourishes either side
    for (const s of [-1, 1]) {
      g.save(); g.translate(s * (w + 46), 2);
      rosette(g, 0, 0, 16, 6, '#e9c46a', '#b33a3a');
      leaf(g, s * 16, 0, 26, s > 0 ? 0 : Math.PI, '#7d9a3c');
      g.restore();
    }
    g.font = '600 30px Georgia, serif';
    g.lineWidth = 5; g.strokeText(`No. ${137 + row * 29}`, 0, 48); g.fillStyle = '#f0dfa8'; g.fillText(`No. ${137 + row * 29}`, 0, 48);
    g.restore();
  });
  return tex(c);
}

let _tex;
function textures() {
  if (!_tex) _tex = { wood: woodTexture(), fabric: fabricTexture(), trim: trimTexture(), drapes: drapeTexture(), seat: seatTexture(), plate: nameTexture() };
  return _tex;
}

/** a material that picks its row of an atlas from the per-instance (or per-vertex) attribute aVar */
function variantMat(params, rows) {
  return mat(params, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aVar;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y = (vMapUv.y + aVar) / ${rows.toFixed(1)};\n#endif`);
  });
}

/** the shikara's materials; colours tint the white cloth (instanced boats tint it per instance instead) */
export function shikaraMaterials({ fabric = '#ffffff', drapes = '#ffffff', wood = '#ffffff' } = {}) {
  const t = textures();
  return {
    wood: mat({ map: t.wood, color: wood, roughness: 0.56, envMapIntensity: 0.55 }),
    fabric: mat({ map: t.fabric, color: fabric, roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide }),
    drapes: mat({ map: t.drapes, color: drapes, roughness: 0.88, side: THREE.DoubleSide }),
    seat: variantMat({ map: t.seat, roughness: 0.86 }, SEAT_WAYS.length),
    trim: mat({ map: t.trim, roughness: 0.32, metalness: 0.75, alphaTest: 0.5, side: THREE.DoubleSide }),
    man: mat({ vertexColors: true, roughness: 0.93 }),
    oar: mat({ vertexColors: true, roughness: 0.6 }),
    plate: variantMat({ map: t.plate, roughness: 0.45, alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, SHIKARA_NAMES.length),
  };
}
export const SEAT_VARIANTS = SEAT_WAYS.length;

/** canopy cloth, curtains: rich dyed colours as seen on the Dal */
export const CANOPY_COLOURS = ['#8e1b2c', '#a3242c', '#b8621b', '#1f5e4a', '#263c7a', '#a37a1e', '#5b2a6e', '#9a3d58', '#2f6b70', '#7a2340'];
export const DRAPE_COLOURS = ['#e6d2a4', '#d2a64e', '#c98a32', '#ead9b2', '#b98a3c'];
