// A Himalayan golden eagle (Aquila chrysaetos daphanea), built in code.
//
// The body and head are lofted once. The wings and tail are rebuilt every frame from individual feathers
// hung on a small skeleton (shoulder, elbow, wrist, tail base), so one set of joint angles can glide on a
// shallow dihedral, beat (folding the hand on the upstroke), sweep the wrists back at speed, tuck into a
// stoop, flare to land and fold away on a perch. The primaries spread into the eagle's "fingers" and curl
// up under load; the head is held level whatever the body does, as a real raptor's is.
import * as THREE from 'three';
import { mat } from './materials.js';

const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const col = (hex) => new THREE.Color(hex);

// adult plumage: dark chocolate body, golden crown and nape, a paler tawny bar across the upperwing coverts,
// near-black primaries, faintly barred grey-brown flight feathers and tail; yellow cere and feet
const C = {
  body: col('#3e2918'), mantle: col('#4a321d'), belly: col('#2f2013'), nape: col('#c99245'), crown: col('#7d5428'),
  face: col('#2f2018'), brow: col('#1f1510'), cere: col('#e3b23a'), beak: col('#6e665c'), beakTip: col('#1c1a18'),
  lesser: col('#4a321e'), covert: col('#5c3f25'), covertPale: col('#765330'), handCovert: col('#3f2c1c'),
  tertial: col('#4d3521'), secondary: col('#3a291c'), primary: col('#2a1f17'), tail: col('#4a3829'),
  trouser: col('#4a321d'), tarsus: col('#6a4d2e'), foot: col('#d6a032'), claw: col('#121111'), eye: col('#5a300e'),
};

// ------------------------------------------------------------------ material
// aF = (along, across, kind). kind 0: contour feathers (scalloped), 1: flight feather, 2: tail feather,
// 3: bare parts (beak, feet). The pattern fades out with distance so it never shimmers.
function plumageMaterial() {
  const m = mat({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aF;\nvarying vec3 vF;\nvarying float vFD;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFD = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vF;\nvarying float vFD;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      {
        float k = vF.z, fade = 1.0 - smoothstep(14.0, 40.0, vFD);
        vec3 c = diffuseColor.rgb;
        if (k > 0.5 && k < 2.5) {
          float u = vF.x, av = abs(vF.y);
          // pale shaft down the middle, barbs angled off it, a darker trailing vane edge
          float shaft = 1.0 - smoothstep(0.035, 0.1, av);
          c = mix(c, c * 1.9 + 0.015, shaft * 0.5 * (1.0 - u * 0.55));
          c *= 0.96 + 0.04 * sin((u * 30.0 - av * 6.0) * 6.2831);
          c *= 1.0 - 0.22 * smoothstep(0.72, 1.0, av);
          if (k > 1.5) {
            // tail: faint grey bands, then a broad dark terminal band
            float band = smoothstep(0.55, 0.85, sin(u * 20.0) * 0.5 + 0.5) * step(u, 0.74);
            c = mix(c, c * vec3(1.42, 1.42, 1.5), band * 0.4);
            c *= 1.0 - 0.38 * smoothstep(0.76, 0.9, u);
          } else {
            float band = smoothstep(0.6, 0.9, sin(u * 24.0) * 0.5 + 0.5);
            c = mix(c, c * vec3(1.3, 1.3, 1.36), band * 0.28 * (1.0 - u));
          }
        } else if (k < 0.5) {
          // small contour and covert feathers, overlapping like roof tiles
          vec2 q = vF.xy * vec2(26.0, 9.0);
          q.x += floor(q.y) * 0.5;
          vec2 f = fract(q);
          float sc = smoothstep(0.0, 0.95, f.y) * (0.55 + 0.45 * sin(f.x * 3.14159));
          vec2 cell = floor(q);
          float hc = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          c *= (0.9 + 0.15 * sc) * (0.9 + 0.2 * hc);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, c, fade);
      }`);
  });
  m.customProgramCacheKey = () => 'eagle-plumage';
  return m;
}

// ------------------------------------------------------------------ geometry writer
// The same code path writes a part's vertices every frame; on the first call it also records colours,
// feather coordinates and triangles. After that only positions change.
class Writer {
  constructor() {
    this.first = true; this.n = 0; this.side = 1;
    this.p = []; this.c = []; this.f = []; this.ix = [];
    this.geo = new THREE.BufferGeometry();
  }
  begin() { this.n = 0; }
  v(P, color, fu, fv, kind) {
    const x = P.x * this.side;
    if (this.first) { this.p.push(x, P.y, P.z); this.c.push(color.r, color.g, color.b); this.f.push(fu, fv, kind); }
    else { const a = this.pa, i = this.n * 3; a[i] = x; a[i + 1] = P.y; a[i + 2] = P.z; }
    return this.n++;
  }
  quad(a, b, c, d) { if (this.first) this.ix.push(a, b, c, a, c, d); }
  end() {
    const g = this.geo;
    if (this.first) {
      this.first = false;
      this.pa = new Float32Array(this.p);
      const pos = new THREE.BufferAttribute(this.pa, 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 3));
      g.setIndex(this.ix);
      this.p = this.c = this.f = this.ix = null;
    } else g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  }
}

/** Elliptical loft along a centreline. st: [{z, y, w, ht, hb}] (half-width, height above / below the line). */
function loft(st, N, colorAt, fScale = [1.5, 3]) {
  const pos = [], cols = [], fs = [], idx = [];
  const c = new THREE.Color();
  st.forEach((s, i) => {
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2, ca = Math.cos(a);
      pos.push(Math.sin(a) * s.w, s.y + ca * (ca > 0 ? s.ht : s.hb), s.z);
      colorAt(c, i, a, s);
      cols.push(c.r, c.g, c.b);
      fs.push(s.z * fScale[0] * 10, (j / N) * fScale[1], s.kind ?? 0);
    }
  });
  const R = N + 1;
  for (let i = 0; i < st.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const a = i * R + j, b = a + 1, cc = a + R + 1, d = a + R;
      idx.push(a, d, cc, a, cc, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(fs, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** give a three.js primitive the attributes the plumage material expects */
function prep(g, color, kind = 3) {
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, cs = new Float32Array(n * 3), fs = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cs[i * 3] = color.r; cs[i * 3 + 1] = color.g; cs[i * 3 + 2] = color.b; fs[i * 3 + 2] = kind; }
  g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  g.setAttribute('aF', new THREE.BufferAttribute(fs, 3));
  return g;
}

function merge(list) {
  // tiny local merge (all parts are indexed and share attributes)
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'color', 'aF'];
  const arrs = names.map(() => new Float32Array(nv * 3));
  const idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    names.forEach((nm, k) => arrs[k].set(g.attributes[nm].array, ov * 3));
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[oi + i] = gi[i] + ov;
    ov += g.attributes.position.count; oi += gi.length;
  }
  names.forEach((nm, k) => out.setAttribute(nm, new THREE.BufferAttribute(arrs[k], 3)));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ------------------------------------------------------------------ static parts
function bodyGeometry() {
  const st = [
    { z: -0.27, y: 0.0, w: 0.03, ht: 0.022, hb: 0.018 },
    { z: -0.2, y: 0.0, w: 0.058, ht: 0.042, hb: 0.045 },
    { z: -0.1, y: -0.006, w: 0.094, ht: 0.068, hb: 0.08 },
    { z: 0.0, y: -0.008, w: 0.114, ht: 0.078, hb: 0.098 },
    { z: 0.1, y: -0.004, w: 0.12, ht: 0.084, hb: 0.108 },
    { z: 0.18, y: 0.008, w: 0.1, ht: 0.08, hb: 0.094 },
    { z: 0.245, y: 0.03, w: 0.07, ht: 0.06, hb: 0.066 },
    { z: 0.29, y: 0.046, w: 0.054, ht: 0.05, hb: 0.05 },
  ];
  return loft(st, 16, (c, i, a, s) => {
    const top = Math.cos(a);
    c.copy(top > 0 ? C.mantle : C.belly).lerp(C.body, 1 - Math.abs(top));
    // golden hackles down the back of the neck
    if (s.z > 0.16) c.lerp(C.nape, smooth(0.16, 0.27, s.z) * smooth(0.1, 0.75, top));
    if (s.z < -0.16) c.lerp(C.trouser, 0.35 * smooth(0, -0.8, top)); // pale undertail coverts
  });
}

function headGeometry() {
  // head-local: z forward from the neck joint
  const st = [
    { z: -0.02, y: -0.004, w: 0.05, ht: 0.048, hb: 0.05 },
    { z: 0.03, y: 0.006, w: 0.058, ht: 0.058, hb: 0.052 },
    { z: 0.075, y: 0.01, w: 0.056, ht: 0.055, hb: 0.046 },
    { z: 0.108, y: 0.006, w: 0.046, ht: 0.044, hb: 0.04 },
    { z: 0.132, y: 0.0, w: 0.03, ht: 0.032, hb: 0.03 },
    { z: 0.14, y: -0.002, w: 0.018, ht: 0.02, hb: 0.02 },
  ];
  const head = loft(st, 16, (c, i, a, s) => {
    const top = Math.cos(a);
    // dark face and throat, a brown crown, the golden hackles on the back of the head and nape
    c.copy(C.face).lerp(C.crown, smooth(0.1, 0.8, top));
    c.lerp(C.nape, smooth(0.0, 0.7, top) * smooth(0.085, -0.01, s.z));
  });
  // the hooked beak: a lofted horn curving down to a sharp tip, yellow cere at its base
  const bs = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    bs.push({ z: 0.128 + 0.058 * t, y: 0.002 + 0.01 * t - 0.034 * t * t * t, w: 0.021 * Math.pow(1 - t, 0.75) + 0.0015, ht: 0.024 * (1 - t) + 0.003, hb: 0.016 * (1 - t * 0.85) + 0.002, t, kind: 3 });
  }
  bs.push({ z: 0.183, y: -0.04, w: 0.001, ht: 0.002, hb: 0.002, t: 1.1, kind: 3 });
  const beak = loft(bs, 10, (c, i, a, s) => { c.copy(s.t < 0.22 ? C.cere : C.beak).lerp(C.beakTip, smooth(0.55, 1.0, s.t)); });
  // the overhanging brow that gives an eagle its frown
  const brows = [-1, 1].map((sd) => {
    const g = prep(new THREE.SphereGeometry(1, 10, 6), C.brow, 0);
    g.scale(0.014, 0.008, 0.034).rotateY(sd * 0.28).rotateZ(sd * -0.35).translate(sd * 0.037, 0.032, 0.1);
    return g;
  });
  return merge([head, beak, ...brows]);
}

function legGeometry() {
  // leg-local: hip at the origin, the leg hanging down -Y
  const st = [
    { z: 0, y: 0.0, w: 0.042, ht: 0.036, hb: 0.036 },
    { z: 0, y: -0.06, w: 0.046, ht: 0.042, hb: 0.042 },
    { z: 0, y: -0.12, w: 0.03, ht: 0.026, hb: 0.026 },
    { z: 0, y: -0.175, w: 0.018, ht: 0.016, hb: 0.016 },
  ];
  // the loft runs along y here: build it along z and turn it
  const s2 = st.map((s) => ({ z: -s.y, y: 0, w: s.w, ht: s.ht, hb: s.hb }));
  const leg = loft(s2, 10, (c, i) => c.copy(C.trouser).lerp(C.tarsus, i / 3)).rotateX(Math.PI / 2);
  const parts = [leg];
  const toe = (ang, len, back = false) => {
    const t = prep(new THREE.CylinderGeometry(0.0075, 0.009, len, 6), C.foot).translate(0, len / 2, 0);
    const claw = prep(new THREE.ConeGeometry(0.006, 0.03, 6), C.claw).rotateX(0.6).translate(0, len + 0.008, -0.006);
    const g = merge([t, claw]);
    g.rotateX(back ? -1.7 : 1.5).rotateY(ang).translate(0, -0.175, back ? -0.004 : 0.004);
    return g;
  };
  parts.push(toe(-0.45, 0.05), toe(0, 0.055), toe(0.45, 0.048), toe(0, 0.035, true));
  return merge(parts);
}

// ------------------------------------------------------------------ poses
// Joint angles for the left wing (the right one mirrors them). sweep: humerus back about the body's up axis;
// elev: humerus up about the body's long axis; twist: the arm's pitch (positive = leading edge down);
// elbow / wrist: flexion in the wing plane (elbow negative brings the forearm forward, wrist positive takes
// the hand back); wristElev: the hand's dihedral; spread: primaries fanned into fingers; curl: tips bending
// up under load; fold: how far the flight feathers turn to lie along the body.
export const KEYS = ['sweep', 'elev', 'twist', 'elbow', 'twist2', 'wrist', 'wristElev', 'handTwist', 'spread', 'curl', 'fold'];
export const POSE = {
  stoop: { sweep: 0.95, elev: 0.06, twist: -0.3, elbow: -2.0, twist2: 0, wrist: 2.15, wristElev: -0.12, handTwist: 0, spread: 0, curl: 0, fold: 0.55 },
  brake: { sweep: -0.22, elev: 0.42, twist: -0.42, elbow: -0.32, twist2: -0.1, wrist: 0.08, wristElev: 0.18, handTwist: -0.25, spread: 1, curl: 0.42, fold: 0 },
  fold: { sweep: 1.45, elev: -0.03, twist: 0.65, elbow: -2.8, twist2: 0, wrist: 2.8, wristElev: 0, handTwist: 0, spread: 0, curl: 0, fold: 1 },
};
const mixPose = (o, b, t) => { if (t <= 0) return o; for (const k of KEYS) o[k] = lerp(o[k], b[k], t); return o; };

const L1 = 0.19, L2 = 0.25, L3 = 0.15;
const SH = new V3(0.055, 0.046, 0.1);
const TAIL_ROOT = new V3(0, 0.014, -0.21);
const N_ARM = 8, N_HAND = 4, N_TERT = 5, N_SEC = 11, N_PRI = 9, N_TAIL = 12;
const PRI_LEN = [0.3, 0.31, 0.33, 0.36, 0.39, 0.42, 0.435, 0.425, 0.37];
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);

// scratch
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _P = new V3(), _S = new V3(), _N = new V3(), _D = new V3();
const _tc = new THREE.Color();

function rot(q, axis, ang) { return q.multiply(_qb.setFromAxisAngle(axis, ang)); }

/** deterministic per-feather tint */
const tint = (i, k) => 0.9 + 0.2 * (Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1 + 1) % 1;

export class EagleModel {
  static POSE = POSE;
  constructor() {
    const m = plumageMaterial();
    this.material = m;
    this.root = new THREE.Group();
    this.root.name = 'eagle';
    this.body = new THREE.Group();
    this.root.add(this.body);
    const mesh = (g) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = false; return o; };
    this.body.add(mesh(bodyGeometry()));
    // head on a neck joint, so it can stay level while the body banks and pitches
    this.head = new THREE.Group();
    this.head.position.set(0, 0.05, 0.27);
    this.body.add(this.head);
    this.head.add(mesh(headGeometry()));
    const eyeMat = mat({ color: C.eye, roughness: 0.12, metalness: 0 });
    for (const sd of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 12, 8), eyeMat);
      e.position.set(sd * 0.043, 0.016, 0.1);
      this.head.add(e);
    }
    // legs: tucked back under the tail in flight, swung forward to land, straight down on a perch
    const lg = legGeometry();
    this.legs = [-1, 1].map((sd) => {
      const p = new THREE.Group();
      p.position.set(sd * 0.04, -0.05, -0.03);
      p.add(mesh(lg));
      this.body.add(p);
      return p;
    });
    // wings and tail: one dynamic mesh, rebuilt each frame in body space
    this.wingW = new Writer();
    this.dyn = mesh(this.wingW.geo);
    this.dyn.frustumCulled = false;
    this.body.add(this.dyn);
    this.pose = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.frames = [0, 1].map(() => ({ q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion(), el: new V3(), wr: new V3(), tip: new V3() }));
    this.t = 0;
    this.headQ = new THREE.Quaternion();
    this.lastPhase = 0;
    this.update(0, {});
  }

  /**
   * s: { phase (0..2π), flap (0..1 beat amplitude), speed (m/s), stoop, brake, perch (0..1), turn (-1..1, +right),
   *      tailSpread, tailPitch, gust (turbulence 0..1), headWorld (Quaternion: where the head should point) }
   */
  update(dt, s) {
    this.t += dt;
    const t = this.t;
    const flap = s.flap ?? 0, speed = s.speed ?? 18, stoop = s.stoop ?? 0, brake = s.brake ?? 0, perch = s.perch ?? 0, turn = s.turn ?? 0, gust = s.gust ?? 0;
    const ph = s.phase ?? 0;
    // ---- wing pose for each side
    const flex = smooth(16, 48, speed);
    for (let side = 0; side < 2; side++) {
      const sd = side === 0 ? 1 : -1; // +1 left wing, -1 right wing
      const p = this.pose;
      Object.assign(p, {
        sweep: 0.22 + 0.28 * flex, elev: 0.14 - 0.07 * flex, twist: -0.04 + 0.04 * flex, elbow: -0.56 + 0.12 * flex, twist2: 0,
        wrist: 0.28 + 0.55 * flex, wristElev: 0.09 - 0.06 * flex, handTwist: 0, spread: 1 - 0.65 * flex, curl: 0.2 * (1 - flex * 0.6), fold: 0,
      });
      if (flap > 0.001) {
        const A = flap, e = Math.cos(ph), up = Math.max(0, -Math.sin(ph)), dn = Math.max(0, Math.sin(ph));
        p.elev += A * 0.64 * e;
        p.elbow -= A * 0.6 * up;
        p.wrist += A * 0.75 * up;
        p.sweep += A * (0.12 * up - 0.06 * dn);
        p.twist += A * (0.16 * dn - 0.16 * up);
        p.handTwist += A * (0.26 * dn - 0.3 * up);
        p.spread = lerp(p.spread, 0.7 + 0.3 * up, A);
        p.curl += A * (0.3 * dn - 0.12 * up);
        p.wristElev += A * 0.32 * Math.sin(ph);
      }
      // the wing on the inside of a turn flexes a little and drops; the outer one stretches
      const inner = sd === 1 ? -turn : turn; // left wing is inner in a left turn (turn < 0)
      p.elbow -= 0.12 * Math.max(0, inner); p.wrist += 0.14 * Math.max(0, inner);
      p.elev += -0.06 * inner;
      // turbulence: the hands and tips flutter in rough air
      const n1 = Math.sin(t * 7.3 + side * 2.1) * Math.sin(t * 3.1 + side), n2 = Math.sin(t * 11.7 + side * 4.4);
      p.wristElev += gust * 0.06 * n1; p.elev += gust * 0.03 * n2; p.curl += gust * 0.05 * n2;
      mixPose(p, POSE.stoop, stoop);
      mixPose(p, POSE.brake, brake * (1 - perch));
      mixPose(p, POSE.fold, perch);
      // on the perch, now and then a stretch or a rouse of the feathers
      if (perch > 0.5 && s.stretch) {
        const k = Math.sin(Math.min(1, s.stretch) * Math.PI);
        mixPose(p, { ...POSE.brake, elev: 0.9, sweep: 0.2 }, k * (sd === 1 ? 1 : 0.85));
      }
      this.buildFrames(side, p);
    }
    // ---- write the geometry
    const w = this.wingW;
    w.begin();
    for (let side = 0; side < 2; side++) { w.side = side === 0 ? 1 : -1; this.writeWing(w, side, this.pose); }
    w.side = 1;
    this.writeTail(w, s.tailSpread ?? 0.35, s.tailPitch ?? 0, -turn * 0.35, t, gust);
    w.end();
    // ---- legs
    // tucked tight under the tail coverts in flight (drawn in, so the feet don't dangle), swung down and
    // forward to land, straight down on a perch
    const tuck = 1.72;
    const legA = perch > 0 ? lerp(lerp(tuck, -0.45, brake), s.legPerch ?? 0.5, perch) : lerp(tuck, -0.45, brake);
    const drawn = 1 - Math.max(brake, perch);
    for (const l of this.legs) { l.rotation.x = legA; l.scale.setScalar(1 - 0.3 * drawn); l.position.y = -0.05 + 0.025 * drawn; }
    // ---- head: hold the world orientation it is given, within what a neck can do
    if (s.headWorld) {
      this.root.updateMatrixWorld();
      this.body.getWorldQuaternion(_qa).invert();
      const local = _qa.multiply(s.headWorld);
      if (local.w < 0) { local.x = -local.x; local.y = -local.y; local.z = -local.z; local.w = -local.w; }
      const ang = 2 * Math.acos(clamp(local.w, -1, 1));
      const maxA = 1.25;
      if (ang > maxA) local.slerpQuaternions(_qb.identity(), local.clone(), maxA / ang);
      this.headQ.slerp(local, 1 - Math.exp(-dt * 14));
      this.head.quaternion.copy(this.headQ);
    }
    // on the perch: breathing
    this.body.scale.set(1, 1 + perch * 0.012 * Math.sin(t * 2.4), 1);
  }

  /** forward kinematics: shoulder → elbow → wrist → hand tip */
  buildFrames(side, p) {
    const F = this.frames[side];
    F.q1.identity(); rot(F.q1, Y, p.sweep); rot(F.q1, Z, p.elev); rot(F.q1, X, p.twist);
    F.el.copy(X).applyQuaternion(F.q1).multiplyScalar(L1).add(SH);
    F.q2.copy(F.q1); rot(F.q2, Y, p.elbow); rot(F.q2, X, p.twist2);
    F.wr.copy(X).applyQuaternion(F.q2).multiplyScalar(L2).add(F.el);
    F.q3.copy(F.q2); rot(F.q3, Y, p.wrist); rot(F.q3, Z, p.wristElev); rot(F.q3, X, p.handTwist);
    F.tip.copy(X).applyQuaternion(F.q3).multiplyScalar(L3).add(F.wr);
  }

  /** one feather: a strip of 5 rows × 3 (vane, shaft, vane) */
  feather(w, R, D, N, L, W, curl, color, kind, finger, lift, seed) {
    _S.crossVectors(D, N).normalize();
    _N.crossVectors(_S, D).normalize();
    const base = w.n;
    const us = [0, 0.3, 0.55, 0.8, 1];
    for (let i = 0; i < 5; i++) {
      const u = us[i];
      let wd = W * (0.6 + 0.4 * smooth(0, 0.3, u));
      if (finger) wd *= lerp(1, 0.5, smooth(0.38, 0.62, u)); // emarginated: the outer primaries narrow into fingers
      wd *= 1 - 0.35 * smooth(0.85, 1, u);
      for (let j = -1; j <= 1; j++) {
        const ue = j === 0 ? u : u - (finger ? 0.1 : 0.06) * Math.pow(u, 8); // rounded / pointed tips
        const bend = curl * L * ue * ue;
        _P.copy(R).addScaledVector(D, ue * L).addScaledVector(_S, j * wd).addScaledVector(_N, bend + lift + (j === 0 ? 0.0035 * (1 - u) : 0));
        _tc.copy(color).multiplyScalar(seed * (1 - 0.18 * u) * (j === 0 ? 1 : 0.94));
        w.v(_P, _tc, u, j, kind);
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = base + i * 3;
      w.quad(a, a + 3, a + 4, a + 1);
      w.quad(a + 1, a + 4, a + 5, a + 2);
    }
  }

  writeWing(w, side, p) {
    const F = this.frames[side];
    const X1 = new V3().copy(X).applyQuaternion(F.q1), Y1 = new V3().copy(Y).applyQuaternion(F.q1), B1 = new V3().copy(Z).applyQuaternion(F.q1).negate();
    const Y2 = new V3().copy(Y).applyQuaternion(F.q2), B2 = new V3().copy(Z).applyQuaternion(F.q2).negate(), X2 = new V3().copy(X).applyQuaternion(F.q2);
    const X3 = new V3().copy(X).applyQuaternion(F.q3), Y3 = new V3().copy(Y).applyQuaternion(F.q3), B3 = new V3().copy(Z).applyQuaternion(F.q3).negate();
    const foldDir = _e.set(0.14, -0.04, -1).normalize();
    const foldN = new V3(-0.1, 1, 0.05).normalize();
    const fold = p.fold;
    // ---- covert surface: spanwise stations along the leading edge, 4 rows back to the end of the coverts
    const rowCol = [C.lesser, C.covert, C.covertPale, C.covert];
    const base = w.n;
    const NS = N_ARM + N_HAND;
    const LE = new V3(), Bp = new V3(), back = new V3(), up = new V3();
    let spanD = 0; const prevLE = new V3().copy(SH);
    for (let i = 0; i < NS; i++) {
      let cd;
      if (i < N_ARM) {
        const sg = i / (N_ARM - 1);
        LE.lerpVectors(SH, F.wr, sg);
        const s = sg * (L1 + L2);
        if (s < L1) Bp.lerpVectors(SH, F.el, s / L1); else Bp.lerpVectors(F.el, F.wr, (s - L1) / L2);
        const k = smooth(L1 - 0.07, L1 + 0.07, s);
        back.lerpVectors(B1, B2, k).normalize();
        up.lerpVectors(Y1, Y2, k).normalize();
        LE.addScaledVector(back, -0.016 * Math.sin(Math.PI * sg));
        cd = lerp(0.13, 0.085, sg);
      } else {
        const sg = (i - N_ARM + 1) / N_HAND;
        LE.lerpVectors(F.wr, F.tip, sg);
        Bp.copy(LE);
        back.copy(B3); up.copy(Y3);
        cd = lerp(0.075, 0.03, sg);
      }
      back.lerp(foldDir, fold * 0.8).normalize();
      up.lerp(foldN, fold * 0.6).normalize();
      spanD += LE.distanceTo(prevLE); prevLE.copy(LE);
      const fu = spanD * 1.2;
      const hand = i >= N_ARM ? 1 : 0;
      _tc.copy(rowCol[0]).lerp(C.handCovert, hand * 0.6);
      w.v(LE, _tc, fu, 0, 0);
      _P.lerpVectors(LE, Bp, 0.55).addScaledVector(up, 0.013).addScaledVector(back, hand * cd * 0.33);
      _tc.copy(rowCol[1]).lerp(C.handCovert, hand * 0.7); w.v(_P, _tc, fu, 0.33, 0);
      _P.copy(Bp).addScaledVector(up, 0.011).addScaledVector(back, hand ? cd * 0.66 : cd * 0.3);
      _tc.copy(rowCol[2]).lerp(C.handCovert, hand * 0.8); w.v(_P, _tc, fu, 0.66, 0);
      _P.copy(Bp).addScaledVector(back, cd).addScaledVector(up, 0.004);
      _tc.copy(rowCol[3]).lerp(C.handCovert, hand * 0.8); w.v(_P, _tc, fu, 1, 0);
    }
    for (let i = 0; i < NS - 1; i++) for (let r = 0; r < 3; r++) {
      const a = base + i * 4 + r;
      w.quad(a, a + 1, a + 5, a + 4);
    }
    // ---- tertials along the humerus
    for (let k = 0; k < N_TERT; k++) {
      const tt = 0.08 + 0.92 * (k / (N_TERT - 1));
      const R = _c.lerpVectors(SH, F.el, tt).addScaledVector(Y1, -0.003);
      _D.copy(B1).addScaledVector(X1, -0.08).normalize().lerp(foldDir, fold).normalize();
      _d.copy(Y1).lerp(foldN, fold).normalize();
      this.feather(w, R, _D, _d, 0.21 + 0.06 * tt, 0.085, 0.05, C.tertial, 1, false, -0.006 + k * 0.0016, tint(k, side + 3));
    }
    // ---- secondaries along the forearm
    for (let k = 0; k < N_SEC; k++) {
      const tt = k / (N_SEC - 1);
      const R = _c.lerpVectors(F.el, F.wr, tt).addScaledVector(Y2, -0.002);
      const a = 0.06 + 0.32 * Math.pow(tt, 1.6);
      _D.copy(B2).multiplyScalar(Math.cos(a)).addScaledVector(X2, Math.sin(a)).normalize().lerp(foldDir, fold).normalize();
      _d.copy(Y2).lerp(foldN, fold).normalize();
      this.feather(w, R, _D, _d, 0.295 - 0.025 * tt, 0.078, p.curl * 0.25, C.secondary, 1, false, -0.004 + k * 0.0018, tint(k, side + 7));
    }
    // ---- primaries fanned from the hand
    for (let k = 0; k < N_PRI; k++) {
      const kk = k / (N_PRI - 1);
      const R = _c.lerpVectors(F.wr, F.tip, 0.06 + 0.94 * kk).addScaledVector(Y3, -0.002);
      const thOpen = 1.42 - 1.56 * Math.pow(kk, 0.9), thShut = 0.95 - 0.86 * kk;
      const th = lerp(thShut, thOpen, p.spread);
      _D.copy(X3).multiplyScalar(Math.cos(th)).addScaledVector(B3, Math.sin(th)).normalize().lerp(foldDir, fold * 0.5).normalize();
      _d.copy(Y3).lerp(foldN, fold).normalize();
      const finger = k >= 3;
      this.feather(w, R, _D, _d, PRI_LEN[k], lerp(0.072, 0.058, kk), p.curl * (0.5 + kk), C.primary, 1, finger, 0.0005 + k * 0.0019, tint(k, side + 11));
    }
  }

  writeTail(w, spread, pitch, twist, t, gust) {
    _qa.identity(); rot(_qa, X, pitch); rot(_qa, Z, twist);
    const N = _a.copy(Y).applyQuaternion(_qa);
    const fan = lerp(0.3, 1.4, spread);
    for (let i = 0; i < N_TAIL; i++) {
      const f = i / (N_TAIL - 1) - 0.5;
      const th = f * fan + gust * 0.03 * Math.sin(t * 9 + i);
      _D.set(Math.sin(th), 0, -Math.cos(th)).applyQuaternion(_qa);
      const R = _c.set(f * 0.06, 0, 0.02).applyQuaternion(_qa).add(TAIL_ROOT);
      const L = 0.31 - 0.04 * Math.abs(f * 2);
      this.feather(w, R, _D, N, L, 0.07, 0.03, C.tail, 2, false, -0.0016 * Math.abs(i - (N_TAIL - 1) / 2), tint(i, 21));
    }
  }

  /** wing-tip world positions (for the vortex trails) */
  tips(outL, outR) {
    this.dyn.updateMatrixWorld();
    for (let side = 0; side < 2; side++) {
      const F = this.frames[side], o = side === 0 ? outL : outR;
      // the outermost primary's tip, roughly
      o.copy(X).applyQuaternion(F.q3).multiplyScalar(0.4).add(F.tip);
      if (side === 1) o.x = -o.x;
      o.applyMatrix4(this.dyn.matrixWorld);
    }
  }
}
