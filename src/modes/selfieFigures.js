import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from '../world/materials.js';

// The two figures of the Nishat selfie (see nishatSelfie.js): the maker in a grey-and-black checked shirt, jeans
// and round metal glasses, holding the phone out; his mum in a mint-green Kashmiri kurta pyjama with gold borders,
// a mint dupatta over her head and shoulders. Stylised, like painted figurines: each head is one sculpted surface
// (eye sockets, cheekbones, nose, lips and chin pushed out of a sphere) with the face painted on, his hair a
// shell that follows the skull, the clothes smooth turned forms with folds.
//
// Each person is built in their own frame (feet at the origin, facing +z) and placed in the pair's: +x is the
// viewer's right as they look at them, so he stands on the left, she on the right.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const gs = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UPY = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- materials
let MATS = null;
function materials() {
  if (MATS) return MATS;
  const SKIN_HIM = '#c48f70', SKIN_HER = '#cf9f84';
  MATS = {
    SKIN_HIM, SKIN_HER,
    skinHim: mat({ color: SKIN_HIM, roughness: 0.6 }),
    skinHer: mat({ color: SKIN_HER, roughness: 0.6 }),
    hair: mat({ color: '#1d1714', roughness: 0.78, side: THREE.DoubleSide }),
    metal: mat({ color: '#5c5d61', roughness: 0.4, metalness: 0.8 }),
    red: mat({ color: '#b52d27', roughness: 0.45 }),
    lens: mat({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.05, depthWrite: false }),
    shirt: mat({ map: plaid(), roughness: 0.88 }),
    button: mat({ color: '#18181a', roughness: 0.35 }),
    jeans: mat({ map: denim(), roughness: 0.92 }),
    shoe: mat({ color: '#2a2724', roughness: 0.55 }),
    sole: mat({ color: '#e7e2d8', roughness: 0.7 }),
    kurta: mat({ color: '#a6d6a3', roughness: 0.82 }),
    pyjama: mat({ color: '#b2dcab', roughness: 0.85 }),
    dupatta: mat({ color: '#d3f1cc', roughness: 0.6, side: THREE.DoubleSide }),
    gold: mat({ color: '#c8a24c', roughness: 0.35, metalness: 0.65 }),
    jutti: mat({ color: '#8c6a45', roughness: 0.6 }),
    phone: mat({ color: '#1d2430', roughness: 0.3, metalness: 0.6 }),
    glass: mat({ color: '#0b0c0f', roughness: 0.15, metalness: 0.2 }),
  };
  return MATS;
}

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
/** grey-and-black buffalo check with fine white lines, like his shirt, woven (a faint twill) */
function plaid() {
  const S = 256, [c, g] = canvas(S);
  g.fillStyle = '#8d8e91'; g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(22, 22, 24, 0.9)'; g.fillRect(0, 0, S / 2, S);
  g.fillStyle = 'rgba(22, 22, 24, 0.55)'; g.fillRect(0, 0, S, S / 2);
  g.fillStyle = 'rgba(240, 240, 240, 0.7)'; g.fillRect(S * 0.74, 0, 3, S); g.fillRect(0, S * 0.74, S, 3);
  g.fillStyle = 'rgba(170, 170, 175, 0.45)'; g.fillRect(S * 0.24, 0, 2, S); g.fillRect(0, S * 0.24, S, 2);
  g.strokeStyle = 'rgba(0, 0, 0, 0.07)'; g.lineWidth = 1;
  for (let i = -S; i < S; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke(); }
  return tex(c, [7, 6]);
}
function denim() {
  const S = 128, [c, g] = canvas(S);
  g.fillStyle = '#3f5878'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '10,20,40'}, ${0.04 + Math.random() * 0.05})`; g.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 3, 1); }
  return tex(c, [3, 6]);
}
// ---------------------------------------------------------------- the head: one sculpted surface
// Unit coordinates: the head is about 2 units from chin to crown, centred on the origin, the face towards +z.
// Every feature is a smooth bump or dent laid on the front of an egg; the same (x, y) places its paint.

/** p: proportions and how strongly each feature stands out */
function headShape(p) {
  return (x, y, z) => {
    const t = Math.max(0, -y);
    const front = smoothstep(0.25, 0.85, z);
    let X = x * p.w * (1 - p.jaw * t * t * (0.4 + 0.6 * front));
    let Y = y;
    let Z = z * (z < 0 ? p.back : p.d);
    // a fuller crown, and the back of the head falling to the nape
    if (y > 0) { X *= 1 + 0.04 * y; Z *= 1 + 0.03 * y; }
    if (z < 0 && y < 0) Z *= 1 - 0.25 * t * t;
    let d = 0;
    d += p.brow * gs(x, y, 0, 0.22, 0.55, 0.07);
    d -= p.socket * (gs(x, y, -0.3, 0.07, 0.15, 0.085) + gs(x, y, 0.3, 0.07, 0.15, 0.085));
    d += p.cheek * (gs(x, y, -0.4, -0.13, 0.16, 0.13) + gs(x, y, 0.4, -0.13, 0.16, 0.13));
    // the nose: a ridge from between the eyes, broadening to the tip, with the wings either side
    const ny = clamp01((0.13 - y) / 0.34);
    d += p.nose * (0.18 + 0.82 * ny ** 1.5) * Math.exp(-((x / (0.04 + 0.05 * ny)) ** 2)) * smoothstep(0.18, 0.08, y) * smoothstep(-0.31, -0.2, y);
    d += p.nose * 0.32 * gs(x, y, 0, -0.205, 0.06, 0.05);
    d += p.nose * 0.25 * (gs(x, y, -0.085, -0.245, 0.042, 0.032) + gs(x, y, 0.085, -0.245, 0.042, 0.032));
    d -= 0.02 * gs(x, y, 0, -0.31, 0.08, 0.025);
    // lips and the line between them
    d += p.lips * (gs(x, y, 0, -0.405, 0.2, 0.032) + 1.2 * gs(x, y, 0, -0.5, 0.18, 0.038));
    d -= 0.014 * gs(x, y, 0, -0.455, 0.22, 0.012);
    d -= 0.016 * gs(x, y, 0, -0.585, 0.12, 0.032);
    d += p.chin * gs(x, y, 0, -0.76, 0.15, 0.08);
    Z += d * front;
    return [X, Y, Z];
  };
}
/** sphere → that shape, welded (no seam), with planar face UVs (u, v from the unit sphere's x, y) */
function sculpt(shape, seg = 72) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
  const p = g.attributes.position, uv = g.attributes.uv, o = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    o.set([x, y, z], i * 3);
    p.setXYZ(i, ...shape(x, y, z));
    uv.setXY(i, 0.5 + 0.5 * x, 0.5 + 0.5 * y);
  }
  g.deleteAttribute('normal');
  g.setAttribute('orig', new THREE.BufferAttribute(o, 3));
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
}
/** keep only the triangles whose centre (on the unit sphere) passes `keep`; `groupOf` splits the rest in two */
function select(geo, keep, groupOf) {
  const o = geo.attributes.orig, idx = geo.index.array, out = [[], []];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const x = (o.getX(a) + o.getX(b) + o.getX(c)) / 3, y = (o.getY(a) + o.getY(b) + o.getY(c)) / 3, z = (o.getZ(a) + o.getZ(b) + o.getZ(c)) / 3;
    if (keep && !keep(x, y, z)) continue;
    out[groupOf ? groupOf(x, y, z) : 0].push(a, b, c);
  }
  const g = geo.clone();
  g.setIndex([...out[0], ...out[1]]);
  g.clearGroups(); g.addGroup(0, out[0].length, 0); g.addGroup(out[0].length, out[1].length, 1);
  return g;
}

/** a simple, friendly face, painted: dark eyes with a glint, soft brows, a shadow under the nose, a small smile.
 *  Canvas (x, y) = the unit sphere's, as the UVs are. */
function paintFace(o) {
  const S = 1024, [c, g] = canvas(S);
  const X = (x) => (0.5 + 0.5 * x) * S, Y = (y) => (0.5 - 0.5 * y) * S, U = S / 2;
  g.fillStyle = o.skin; g.fillRect(0, 0, S, S);
  const soft = (x, y, rx, ry, col) => {
    g.save(); g.translate(X(x), Y(y)); g.scale(rx * U, ry * U);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, col); r.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
  };
  for (const s of [-1, 1]) soft(s * 0.4, -0.22, 0.17, 0.12, `rgba(215, 110, 100, ${o.blush})`);
  soft(0, -0.3, 0.07, 0.025, 'rgba(110, 60, 45, 0.22)');
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const ex = s * 0.28, ey = 0.06;
    g.fillStyle = '#21150f';
    g.beginPath(); g.ellipse(X(ex), Y(ey), 0.036 * U, 0.046 * U, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    g.beginPath(); g.arc(X(ex - 0.012), Y(ey + 0.016), 0.011 * U, 0, Math.PI * 2); g.fill();
    g.strokeStyle = o.browCol; g.lineWidth = o.browW * U;
    g.beginPath(); g.moveTo(X(s * 0.17), Y(o.browY - 0.01)); g.quadraticCurveTo(X(s * 0.28), Y(o.browY + 0.03), X(s * 0.39), Y(o.browY)); g.stroke();
  }
  g.strokeStyle = o.mouth; g.lineWidth = 0.013 * U;
  g.beginPath(); g.moveTo(X(-o.mouthW), Y(-0.43 + o.smile)); g.quadraticCurveTo(X(0), Y(-0.47 - o.smile), X(o.mouthW), Y(-0.43 + o.smile)); g.stroke();
  return tex(c);
}

/** a head, its face painted on: a group whose origin is the head's centre, `size` m per unit */
function buildHead(K, o) {
  const shape = headShape(o.shape);
  const geo = select(sculpt(shape, 80), null, (x, y, z) => (z > 0.2 ? 0 : 1));
  const faceMat = mat({ map: paintFace(o.paint), color: '#ffffff', roughness: 0.6 });
  const head = new THREE.Group();
  const m = new THREE.Mesh(geo, [faceMat, o.skin]);
  m.castShadow = true; m.receiveShadow = true;
  head.add(m);
  // ears: a rim and a hollow, tilted back a little
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), o.skin);
    ear.scale.set(0.07, 0.2, 0.13);
    const [ex, , ez] = shape(s * 0.995, -0.02, -0.1);
    ear.position.set(ex + s * 0.01, -0.03, ez + 0.02);
    ear.rotation.set(0, s * 0.35, s * 0.1);
    ear.castShadow = true;
    head.add(ear);
  }
  head.scale.setScalar(o.size);
  head.userData.shape = shape;
  return head;
}

/** his hair: a clean, solid piece, its edge a smooth line high at the forehead (dipping a little where it's
 *  combed across), down in front of the ears as sideburns and low at the nape; swept up into volume at the front */
function buildHair(K, shape) {
  const TILT = 0.5, EDGE = 1.45; // the cap's axis leans back by TILT; its edge is about EDGE (rad) from that axis
  const geo = new THREE.SphereGeometry(1, 96, 40, 0, Math.PI * 2, 0, 1);
  const p = geo.attributes.position, c = Math.cos(-TILT), sn = Math.sin(-TILT);
  const bump = (a, at, w) => Math.exp(-((Math.atan2(Math.sin(a - at), Math.cos(a - at)) / w) ** 2));
  for (let i = 0; i < p.count; i++) {
    const gx = p.getX(i), gy = p.getY(i), gz = p.getZ(i);
    const t = Math.acos(Math.min(1, gy)); // 0..1 down the unit cap
    const phi = Math.atan2(gz, -gx); // round the cap's axis: π/2 is the front
    const edge = EDGE + 0.26 * (bump(phi, 0.42, 0.22) + bump(phi, Math.PI - 0.42, 0.22)) + 0.07 * bump(phi, Math.PI / 2 + 0.25, 0.3) - 0.05 * bump(phi, Math.PI / 2 - 0.3, 0.3);
    const th0 = t * edge, st = Math.sin(th0);
    const x0 = -Math.cos(phi) * st, y0 = Math.cos(th0), z0 = Math.sin(phi) * st;
    const x = x0, y = y0 * c - z0 * sn, z = y0 * sn + z0 * c; // the cap leaned back
    const rim = 0.3 + 0.7 * smoothstep(0, 0.3, edge - th0);
    // the front swept up and back, a little to his right
    const front = Math.exp(-(((x + 0.12) / 0.55) ** 2)) * smoothstep(0.25, 0.75, y) * smoothstep(0.1, 0.75, z);
    const crown = smoothstep(0.4, 1, y);
    const th = (0.045 + 0.035 * crown) * rim;
    const [X, Y, Z] = shape(x, y, z);
    p.setXYZ(i, X + x * th, Y + y * th + (0.17 * front + 0.04 * crown) * rim, Z + z * th + 0.07 * front * rim);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, K.hair);
  m.castShadow = true;
  return m;
}

/** round metal glasses, sitting on the nose in front of the eyes, the arms red near the hinge */
function buildGlasses(K, shape) {
  const g = new THREE.Group();
  const R = 0.2, tube = 0.013;
  for (const s of [-1, 1]) {
    const [ex, ey, ez] = shape(s * 0.3, 0.07, Math.sqrt(1 - 0.09 - 0.005));
    const cz = ez + 0.17;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 8, 48), K.metal);
    rim.position.set(ex, ey, cz); g.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(R, 40), K.lens);
    lens.position.set(ex, ey, cz); g.add(lens);
    // the arm: a hinge at the rim's outer edge, back along the side of the head to the ear
    const a = V(ex + s * R, ey + 0.02, cz - 0.01), [hx, , hz] = shape(s * 0.98, 0.04, 0.0);
    const b = V(hx + s * 0.04, ey + 0.04, hz - 0.15), m = V().lerpVectors(a, b, 0.3);
    stick(g, a, m, tube * 1.1, K.red); stick(g, m, b, tube * 0.9, K.metal);
    // nose pads
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), K.lens); pad.position.set(s * 0.09, ey - 0.08, cz - 0.07); g.add(pad);
  }
  const [, by, bz] = shape(0, 0.1, 0.99);
  const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.06, tube, 6, 16, Math.PI), K.metal);
  bridge.position.set(0, by + 0.02, Math.max(bz + 0.06, shape(0.3, 0.07, 0.95)[2] + 0.17)); g.add(bridge);
  return g;
}
function stick(parent, a, b, r, m) {
  const d = V().subVectors(b, a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), m);
  o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(UPY, d.normalize()); parent.add(o);
  return o;
}

const HOOD = { flare: 0.38, drop: 0.42, ox: 0.6, oy: -0.03, ry: 0.69 }; // how it falls; the face opening
/** her dupatta over her head: a hood round her face, falling in folds towards her shoulders, gold at the edge */
function buildHood(K, shape) {
  const open = (x, y, z) => z > 0 && (x / HOOD.ox) ** 2 + ((y - HOOD.oy) / HOOD.ry) ** 2 < 1;
  const geo = sculpt(shape, 64);
  const p = geo.attributes.position, o = geo.attributes.orig;
  for (let i = 0; i < p.count; i++) {
    const x = o.getX(i), y = o.getY(i), z = o.getZ(i);
    const low = smoothstep(-0.2, -1, y), a = Math.atan2(z, x);
    const k = 1.12 + 0.07 * smoothstep(0.2, 1, y) + HOOD.flare * low + 0.04 * low * Math.sin(a * 9);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * 1.08 + 0.06 - HOOD.drop * low * low, p.getZ(i) * k - 0.04);
  }
  geo.computeVertexNormals();
  const hood = new THREE.Mesh(select(geo, (x, y, z) => !open(x, y, z)), [K.dupatta, K.dupatta]);
  hood.castShadow = true;
  const g = new THREE.Group(); g.add(hood);
  // the gold edge round her face
  const pts = [];
  for (let i = 0; i < 96; i++) {
    const a = (Math.PI * 2 * i) / 96, x = HOOD.ox * Math.cos(a), y = HOOD.oy + HOOD.ry * Math.sin(a);
    const z = Math.sqrt(Math.max(0.02, 1 - x * x - y * y)), [px, py, pz] = shape(x, y, z);
    const low = smoothstep(-0.2, -1, y), k = 1.12 + 0.07 * smoothstep(0.2, 1, y) + HOOD.flare * low;
    pts.push(V(px * k, py * 1.08 + 0.06 - HOOD.drop * low * low, pz * k - 0.04 + 0.012));
  }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, 0.026, 6, true), K.gold));
  return g;
}

// ---------------------------------------------------------------- the body: turned forms, limbs, hands
function mesh(geo, m, parent, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}
/** a smooth tapered limb from a to b, with a ball closing the joint at a */
function limb(parent, a, b, r0, r1, m, joint = true) {
  const d = V().subVectors(b, a), len = d.length();
  const o = mesh(new THREE.CylinderGeometry(r1, r0, len, 20, 1, true), m, parent);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(UPY, d.normalize());
  if (joint) { const j = mesh(new THREE.SphereGeometry(r0, 20, 14), m, parent); j.position.copy(a); j.quaternion.copy(o.quaternion); }
  return o;
}
/** a body of revolution from [radius, y] pairs, squashed front-to-back by `depth`, with optional folds that
 *  deepen downwards: `folds` of them, `amp(y)` deep */
function turned(parent, prof, m, { depth = 0.65, folds = 0, amp = () => 0, seg = 48 } = {}) {
  const g = new THREE.LatheGeometry(prof.map(([r, py]) => new THREE.Vector2(r, py)), seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 + (folds ? amp(y) * Math.sin(a * folds + Math.sin(a * 3) * 0.8) : 0);
    p.setXYZ(i, x * k, y, z * k * depth);
  }
  g.computeVertexNormals();
  return mesh(g, m, parent);
}
/** a hand at the end of the forearm (e → w): a soft mitten with a thumb, curled a little */
function hand(parent, e, w, skin, side, size = 1) {
  const d = V().subVectors(w, e).normalize();
  const h = new THREE.Group();
  h.position.copy(w).addScaledVector(d, 0.045 * size);
  h.quaternion.setFromUnitVectors(UPY, d.clone().negate());
  const palm = mesh(new THREE.SphereGeometry(1, 20, 14), skin, h, 0, -0.03 * size, 0);
  palm.scale.set(0.042 * size, 0.07 * size, 0.022 * size);
  const th = mesh(new THREE.CapsuleGeometry(0.011 * size, 0.035 * size, 4, 10), skin, h, side * 0.035 * size, -0.02 * size, 0.012 * size);
  th.rotation.z = side * 0.6;
  parent.add(h);
  return h;
}

// ---------------------------------------------------------------- him
function buildHim(K) {
  const p = new THREE.Group();
  const hip = 0.93;
  // jeans, straight legs, a little break over the shoes; trainers with white soles
  turned(p, [[0.0, 0.775], [0.07, 0.778], [0.12, 0.795], [0.15, 0.83], [0.158, 0.9], [0.155, 0.98], [0.0, 1.0]], K.jeans, { depth: 0.62 });
  for (const s of [-1, 1]) {
    const top = V(s * 0.09, hip - 0.04, 0), knee = V(s * 0.095, 0.5, 0.015), ank = V(s * 0.095, 0.11, 0);
    limb(p, top, knee, 0.08, 0.063, K.jeans);
    limb(p, knee, ank, 0.062, 0.056, K.jeans);
    mesh(new THREE.SphereGeometry(0.062, 20, 14), K.jeans, p).position.copy(knee);
    const shoe = mesh(new RoundedBoxGeometry(0.1, 0.075, 0.27, 4, 0.035), K.shoe, p, s * 0.095, 0.05, 0.045);
    shoe.rotation.y = s * 0.06;
    mesh(new RoundedBoxGeometry(0.106, 0.025, 0.28, 3, 0.012), K.sole, p, s * 0.095, 0.014, 0.045).rotation.y = s * 0.06;
  }
  // the upper body leans in towards her (it pivots at the hips)
  const up = new THREE.Group(); up.position.y = hip; p.add(up);
  turned(up, [[0.0, -0.1], [0.16, -0.1], [0.172, -0.02], [0.163, 0.12], [0.168, 0.26], [0.185, 0.38], [0.19, 0.44], [0.17, 0.5], [0.11, 0.545], [0.06, 0.56], [0.0, 0.565]],
    K.shirt, { depth: 0.6, folds: 5, amp: (y) => 0.012 * smoothstep(0.15, -0.1, y) });
  // collar: a band round the neck and two points over the top button
  const band = mesh(new THREE.TorusGeometry(0.062, 0.017, 10, 32, Math.PI * 1.7), K.shirt, up, 0, 0.55, -0.005);
  band.rotation.set(Math.PI / 2 - 0.2, 0, Math.PI / 2 + Math.PI * 0.15); band.scale.set(1, 0.85, 1);
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(s * 0.06, 0.012), new THREE.Vector2(s * 0.018, -0.07)]);
    const flap = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: false }), K.shirt, up, s * 0.012, 0.548, 0.07);
    flap.rotation.set(-0.55, s * 0.35, 0);
  }
  // buttons
  for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.0075, 8, 6), K.button, up, 0, 0.47 - i * 0.11, 0.118 - (i > 2 ? 0.006 : 0));
  // arms in checked sleeves: the outer one holds the phone out in front of them both, the inner one is round behind her
  const shL = V(-0.175, 0.455, 0), shR = V(0.175, 0.455, 0);
  const elL = V(-0.33, 0.38, 0.24), wrL = V(-0.27, 0.55, 0.53);
  const elR = V(0.27, 0.22, -0.1), wrR = V(0.42, 0.08, -0.13);
  for (const [s, e, w] of [[shL, elL, wrL], [shR, elR, wrR]]) {
    limb(up, s, e, 0.058, 0.05, K.shirt);
    limb(up, e, w, 0.052, 0.042, K.shirt);
    mesh(new THREE.SphereGeometry(0.052, 20, 14), K.shirt, up).position.copy(e);
    const cuff = mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 20), K.shirt, up);
    cuff.position.copy(w); cuff.quaternion.setFromUnitVectors(UPY, V().subVectors(w, e).normalize());
  }
  hand(up, elL, wrL, K.skinHim, 1);
  hand(up, elR, wrR, K.skinHim, -1);
  // the phone, its screen turned to their faces: we see its back, and the camera
  const phone = new THREE.Group();
  phone.position.copy(wrL).add(V(0.02, 0.08, 0.06));
  mesh(new RoundedBoxGeometry(0.074, 0.15, 0.008, 3, 0.004), K.phone, phone);
  mesh(new RoundedBoxGeometry(0.03, 0.03, 0.004, 2, 0.002), K.glass, phone, -0.018, 0.05, -0.005);
  up.add(phone);
  up.updateMatrixWorld(true);
  phone.lookAt(up.localToWorld(V(0.18, 0.72, 0))); // (in his own frame: he isn't placed in the pair yet)
  // neck, and the head tilted towards hers
  limb(up, V(0, 0.5, 0), V(0, 0.62, 0.012), 0.05, 0.047, K.skinHim, false);
  const head = new THREE.Group(); head.position.set(0, 0.585, 0.012); up.add(head);
  const skull = buildHead(K, {
    size: 0.112, skin: K.skinHim,
    shape: { w: 0.78, d: 0.88, back: 0.98, jaw: 0.14, brow: 0.015, socket: 0.0, cheek: 0.02, nose: 0.1, lips: 0.0, chin: 0.03 },
    paint: { skin: K.SKIN_HIM, blush: 0.12, browCol: '#2a1c15', browW: 0.022, browY: 0.29, mouth: '#7b4236', mouthW: 0.1, smile: 0.012 },
  });
  skull.position.y = 0.112;
  head.add(skull);
  const shape = skull.userData.shape;
  skull.add(buildHair(K, shape), buildGlasses(K, shape));
  return { p, up, head };
}

// ---------------------------------------------------------------- her
function buildHer(K) {
  const p = new THREE.Group();
  const hip = 0.84;
  // loose pyjama, gathered at the ankle; juttis
  for (const s of [-1, 1]) {
    const top = V(s * 0.085, hip, 0), knee = V(s * 0.085, 0.46, 0.02), ank = V(s * 0.08, 0.075, 0.01);
    limb(p, top, knee, 0.088, 0.082, K.pyjama);
    limb(p, knee, ank, 0.082, 0.05, K.pyjama);
    mesh(new THREE.SphereGeometry(0.082, 18, 12), K.pyjama, p).position.copy(knee);
    const j = mesh(new RoundedBoxGeometry(0.085, 0.055, 0.23, 4, 0.025), K.jutti, p, s * 0.08, 0.03, 0.04);
    j.rotation.y = s * 0.05;
  }
  const up = new THREE.Group(); up.position.y = hip; p.add(up);
  // the kurta: shoulders to the knee, falling in folds, with a gold border at the hem
  const fold = (y) => 0.03 * smoothstep(0.1, -0.37, y);
  const kprof = [[0.0, -0.39], [0.208, -0.39], [0.2, -0.3], [0.175, -0.1], [0.155, 0.04], [0.145, 0.16], [0.155, 0.3], [0.16, 0.38], [0.145, 0.44], [0.08, 0.485], [0.0, 0.495]];
  turned(up, kprof, K.kurta, { depth: 0.66, folds: 9, amp: fold });
  turned(up, [[0.211, -0.388], [0.205, -0.345]], K.gold, { depth: 0.66, folds: 9, amp: fold });
  // sleeves: the outer arm at her side, the inner one hanging behind him; gold at the cuffs, a motif on each
  const shR = V(0.165, 0.42, 0), elR = V(0.2, 0.16, 0.03), wrR = V(0.2, -0.09, 0.07);
  const shL = V(-0.165, 0.42, 0), elL = V(-0.19, 0.16, -0.03), wrL = V(-0.19, -0.08, 0.02);
  for (const [s, e, w] of [[shR, elR, wrR], [shL, elL, wrL]]) {
    limb(up, s, e, 0.058, 0.052, K.kurta);
    limb(up, e, w, 0.052, 0.048, K.kurta);
    mesh(new THREE.SphereGeometry(0.052, 18, 12), K.kurta, up).position.copy(e);
    const dir = V().subVectors(w, e).normalize();
    const cuff = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20, 1, true), K.gold, up);
    cuff.position.copy(w).addScaledVector(dir, -0.01); cuff.quaternion.setFromUnitVectors(UPY, dir);
    const motif = mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 16), K.gold, up);
    motif.position.lerpVectors(e, w, 0.6).add(V(Math.sign(s.x) * 0.05, 0, 0)); motif.rotation.y = Math.PI / 2;
    hand(up, e, w, K.skinHer, -Math.sign(s.x), 0.9);
  }
  // the dupatta over her shoulders, folded, gold along its edge, one end hanging down her front
  const drape = (y) => 0.05 * smoothstep(0.5, 0.25, y);
  turned(up, [[0.07, 0.55], [0.13, 0.5], [0.19, 0.44], [0.215, 0.37], [0.225, 0.27]], K.dupatta, { depth: 0.74, folds: 11, amp: drape });
  turned(up, [[0.228, 0.28], [0.226, 0.262]], K.gold, { depth: 0.74, folds: 11, amp: drape });
  const fall = new THREE.PlaneGeometry(0.15, 0.5, 4, 12), fp = fall.attributes.position;
  for (let i = 0; i < fp.count; i++) { const x = fp.getX(i), y = fp.getY(i); fp.setZ(i, 0.02 * Math.sin(x * 40) + 0.04 * (0.25 - y) * (0.25 - y)); }
  fall.computeVertexNormals();
  const f = mesh(fall, K.dupatta, up, 0.07, 0.07, 0.115); f.rotation.set(-0.08, 0, -0.06);
  mesh(new THREE.BoxGeometry(0.152, 0.016, 0.006), K.gold, f, 0, -0.245, 0.015);
  // neck, head (tilted towards his), and the dupatta over it
  limb(up, V(0, 0.46, 0), V(0, 0.57, 0.012), 0.047, 0.045, K.skinHer, false);
  const head = new THREE.Group(); head.position.set(0, 0.555, 0.012); up.add(head);
  const skull = buildHead(K, {
    size: 0.102, skin: K.skinHer,
    shape: { w: 0.8, d: 0.88, back: 0.96, jaw: 0.2, brow: 0.01, socket: 0.0, cheek: 0.03, nose: 0.08, lips: 0.0, chin: 0.02 },
    paint: { skin: K.SKIN_HER, blush: 0.2, browCol: '#4a3024', browW: 0.016, browY: 0.2, mouth: '#8a4a40', mouthW: 0.1, smile: 0.016 },
  });
  skull.position.y = 0.102;
  head.add(skull);
  skull.add(buildHood(K, skull.userData.shape));
  return { p, up, head };
}

export function buildPair() {
  const K = materials();
  const g = new THREE.Group();
  g.name = 'nishat-selfie';
  const him = buildHim(K), her = buildHer(K);
  him.p.position.set(-0.2, 0, 0); him.p.rotation.y = 0.12;
  her.p.position.set(0.2, 0, 0.03); her.p.rotation.y = -0.15;
  // heads together: he leans down and in, she leans in a little
  him.up.rotation.z = -0.1; him.up.rotation.x = 0.05; him.head.rotation.z = -0.26;
  her.up.rotation.z = 0.05; her.head.rotation.z = 0.2;
  g.add(him.p, her.p);
  return g;
}
