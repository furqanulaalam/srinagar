// Chinars, poplars, willows, orchards and Himalayan conifers – instanced, seasonal, wind-swayed.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { U, shareUniforms } from '../core/uniforms.js';
import { mulberry32, hash2 } from '../core/geo.js';

// JS port of the terrain shader noise so forests on the ground texture and 3D trees agree
function fract(x) { return x - Math.floor(x); }
function tHash(x, y) {
  let p3x = fract(x * 0.1031), p3y = fract(y * 0.1031), p3z = fract(x * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d; p3y += d; p3z += d;
  return fract((p3x + p3y) * p3z);
}
function tNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = tHash(ix, iy), b = tHash(ix + 1, iy), c = tHash(ix, iy + 1), d = tHash(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
function tFbm(x, y) { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { s += a * tNoise(x, y); x = x * 2.07 + 13.7; y = y * 2.07 + 13.7; a *= 0.5; } return s; }
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function forestDensity(x, z, h) {
  const n1 = tFbm(x * 0.0021, z * 0.0021);
  const band = sstep(2050, 2350, h + n1 * 300) * (1 - sstep(3150, 3450, h + n1 * 250));
  return band * sstep(0.25, 0.55, tFbm(x * 0.0011 + 4, z * 0.0011 + 4) + 0.25);
}

// ------------------------------------------------------------------ geometries
function tag(g, leaf, color) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(n).fill(leaf), 1));
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function lumpy(g, amt, seed) {
  const p = g.attributes.position;
  const r = mulberry32(seed);
  const off = [r() * 10, r() * 10, r() * 10];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 1.7 + off[0]) * Math.sin(y * 1.9 + off[1]) * Math.sin(z * 1.5 + off[2]);
    const k = 1 + n * amt;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  // foliage shades like a soft volume, not a faceted rock: bend the face normals towards the radial
  // direction from the crown centre (geometry is still centred on the origin here)
  const nrm = g.attributes.normal, v = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    f.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    v.multiplyScalar(0.75).addScaledVector(f, 0.25).normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const BARK = new THREE.Color('#4a3b30'), BARK_PALE = new THREE.Color('#7d776d'), WHITE = new THREE.Color(1, 1, 1);

function branch(from, to, r0, r1) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const L = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, 5, 1, true).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(from.x, from.y, from.z);
  return g;
}

function chinarGeometry() {
  // Platanus orientalis: massive short trunk, broad spreading dome (≈ 22 m high, 24 m wide)
  const parts = [tag(branch(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 7, 0), 1.1, 0.8), 0, BARK_PALE)];
  const r = mulberry32(7);
  const tips = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const tip = new THREE.Vector3(Math.cos(a) * (6 + r() * 3), 13 + r() * 5, Math.sin(a) * (6 + r() * 3));
    parts.push(tag(branch(new THREE.Vector3(0, 6.5, 0), tip, 0.55, 0.18), 0, BARK_PALE));
    tips.push(tip);
    const t2 = tip.clone().add(new THREE.Vector3(Math.cos(a + 0.8) * 3, 3, Math.sin(a + 0.8) * 3));
    parts.push(tag(branch(tip, t2, 0.18, 0.06), 0, BARK_PALE));
  }
  parts.push(tag(branch(new THREE.Vector3(0, 7, 0), new THREE.Vector3(0.5, 19, -0.5), 0.6, 0.15), 0, BARK_PALE));
  const blobs = [[0, 15, 0, 8.5], [6, 13, 1, 6], [-5.5, 13.5, -2, 6.2], [1, 13, 6, 6], [-1, 14, -6, 5.8], [3, 18.5, -2, 5.5], [-3, 18, 3, 5], [5, 15.5, -5, 4.8], [-6, 15, 4, 4.8]];
  blobs.forEach(([x, y, z, s], i) => parts.push(tag(lumpy(new THREE.IcosahedronGeometry(s, i < 5 ? 1 : 0), 0.18, i + 3).translate(x, y, z), 1, WHITE)));
  return BufferGeometryUtils.mergeGeometries(parts);
}
function poplarGeometry() {
  // Lombardy / Kashmir poplar: tall, columnar
  const parts = [tag(branch(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 19, 0), 0.35, 0.08), 0, BARK_PALE)];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, y = 4 + i * 2.4;
    parts.push(tag(branch(new THREE.Vector3(0, y, 0), new THREE.Vector3(Math.cos(a) * 1.2, y + 4, Math.sin(a) * 1.2), 0.1, 0.03), 0, BARK_PALE));
  }
  const crown = lumpy(new THREE.SphereGeometry(1, 7, 8), 0.12, 11);
  crown.scale(2.2, 8.5, 2.2).translate(0, 12.5, 0);
  parts.push(tag(crown, 1, WHITE));
  return BufferGeometryUtils.mergeGeometries(parts);
}
function cypressGeometry() {
  // Cupressus sempervirens, the Mughal garden cypress: a dense dark spindle, ≈ 13 m tall and 2.6 m wide
  const parts = [tag(branch(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, 2.2, 0), 0.22, 0.16), 0, BARK)];
  const crown = lumpy(new THREE.SphereGeometry(1, 8, 10), 0.08, 17);
  const p = crown.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = y > 0 ? 1 - 0.55 * y * y : 1 - 0.25 * y * y; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  crown.computeVertexNormals();
  crown.scale(1.35, 6.2, 1.35).translate(0, 7.4, 0);
  parts.push(tag(crown, 1, WHITE));
  return BufferGeometryUtils.mergeGeometries(parts);
}
function willowGeometry() {
  const parts = [tag(branch(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0.4, 5, 0), 0.5, 0.3), 0, BARK)];
  const r = mulberry32(21);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(tag(branch(new THREE.Vector3(0.4, 4.5, 0), new THREE.Vector3(Math.cos(a) * 3, 8 + r(), Math.sin(a) * 3), 0.22, 0.06), 0, BARK));
  }
  // drooping skirt
  const c = lumpy(new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.8), 0.15, 5);
  const p = c.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y > 0 ? y : y * 1.6); }
  c.computeVertexNormals();
  c.scale(4.2, 5.2, 4.2).translate(0.4, 7.2, 0);
  parts.push(tag(c, 1, WHITE));
  return BufferGeometryUtils.mergeGeometries(parts);
}
function conferGeometry(kind) {
  // deodar (Cedrus deodara) – layered drooping tiers; blue pine / fir – narrower
  const parts = [tag(branch(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 4, 0), 0.4, 0.3), 0, BARK)];
  const tiers = kind === 0 ? 5 : 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = (kind === 0 ? 5.2 : 3.6) * (1 - t * 0.8);
    const g = new THREE.ConeGeometry(r, (kind === 0 ? 7 : 6.5) * (1 - t * 0.3), 7, 1, true);
    g.translate(0, 5 + i * (kind === 0 ? 3.6 : 3.4), 0);
    parts.push(tag(g, 1, WHITE));
  }
  return BufferGeometryUtils.mergeGeometries(parts);
}
function lowGeometry(type) {
  const parts = [];
  if (type === 'chinar') {
    parts.push(tag(branch(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 8, 0), 1.0, 0.7), 0, BARK_PALE));
    parts.push(tag(lumpy(new THREE.IcosahedronGeometry(1, 0), 0.1, 2).scale(11, 8, 11).translate(0, 15, 0), 1, WHITE));
  } else if (type === 'poplar') {
    parts.push(tag(branch(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 18, 0), 0.3, 0.1), 0, BARK_PALE));
    parts.push(tag(new THREE.OctahedronGeometry(1, 0).scale(2.2, 8.5, 2.2).translate(0, 12.5, 0), 1, WHITE));
  } else if (type === 'willow') {
    parts.push(tag(branch(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 5, 0), 0.5, 0.3), 0, BARK));
    parts.push(tag(new THREE.IcosahedronGeometry(1, 0).scale(5, 4.5, 5).translate(0.4, 6.5, 0), 1, WHITE));
  } else if (type === 'cypress') {
    parts.push(tag(new THREE.OctahedronGeometry(1, 0).scale(1.3, 6.2, 1.3).translate(0, 7.4, 0), 1, WHITE));
  } else if (type === 'conifer' || type === 'pine') {
    parts.push(tag(new THREE.ConeGeometry(type === 'conifer' ? 5 : 3.6, 20, 5, 1, true).translate(0, 12, 0), 1, WHITE));
  } else {
    parts.push(tag(new THREE.IcosahedronGeometry(1, 0).scale(2.6, 2.2, 2.6).translate(0, 3.6, 0), 1, WHITE));
  }
  return BufferGeometryUtils.mergeGeometries(parts);
}
function orchardGeometry() {
  const parts = [tag(branch(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 1.8, 0), 0.18, 0.13), 0, BARK)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    parts.push(tag(branch(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(Math.cos(a) * 1.8, 3.6, Math.sin(a) * 1.8), 0.09, 0.03), 0, BARK));
  }
  parts.push(tag(lumpy(new THREE.IcosahedronGeometry(2.6, 1), 0.2, 9).scale(1, 0.8, 1).translate(0, 3.8, 0), 1, WHITE));
  return BufferGeometryUtils.mergeGeometries(parts);
}

function treeMaterial(local, { evergreen = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true, side: THREE.DoubleSide });
  m.userData.shared = true;
  shareUniforms(m, (shader) => {
    Object.assign(shader.uniforms, local);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aLeaf; varying float vLeaf; varying vec3 vLocal; varying float vSeed; varying vec3 vTW;
        uniform float uTime; uniform vec2 uWind; uniform float uSwayAmt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeaf = aLeaf; vLocal = position;
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        vSeed = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float hgt = max(position.y, 0.0);
        float ws = length(uWind);
        float sway = (0.15 + ws * 0.09) * uSwayAmt * pow(hgt / 18.0, 1.6);
        vec2 wd = ws > 0.01 ? uWind / ws : vec2(0.7, 0.7);
        float ph = uTime * (1.1 + vSeed * 0.6) + vSeed * 6.28;
        transformed.xz += wd * sway * (0.6 + 0.4 * sin(ph)) + vec2(sin(ph * 2.3 + position.y), cos(ph * 1.9)) * sway * 0.25 * aLeaf;
        vTW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLeaf; varying vec3 vLocal; varying float vSeed; varying vec3 vTW;
        uniform vec3 uLeafCol; uniform float uLeafAmt; uniform vec3 uBlossomCol; uniform float uBlossom; uniform float uSnowCover; uniform float uSnowFall;
        float lHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float lNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(lHash(i), lHash(i + vec3(1, 0, 0)), f.x), mix(lHash(i + vec3(0, 1, 0)), lHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(lHash(i + vec3(0, 0, 1)), lHash(i + vec3(1, 0, 1)), f.x), mix(lHash(i + vec3(0, 1, 1)), lHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vLeaf > 0.5) {
          float n = lNoise(vLocal * 0.55 + vSeed * 17.0) * 0.7 + lNoise(vLocal * 2.1) * 0.3;
          float amt = ${evergreen ? '1.0' : 'uLeafAmt'} * (0.85 + 0.3 * vSeed);
          float bl = uBlossom;
          if ((n > amt * 1.08 || n > 0.9) && bl < 0.05) discard;
          // dappled crown shading, self-occlusion underneath, per-tree hue variation
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float occ = 0.5 + 0.5 * smoothstep(-0.6, 0.8, dot(normalize(vNormal), upV));
          vec3 lc = uLeafCol * (0.7 + 0.5 * lNoise(vLocal * 1.3 + 5.0)) * (0.85 + 0.3 * vSeed) * occ;
          lc = mix(lc, uBlossomCol, bl * step(n, max(amt, 0.0) + bl));
          diffuseColor.rgb = lc * vColor.rgb;
          // snow lying on the crown
          float sn = max(uSnowCover, uSnowFall * 0.6) * smoothstep(0.2, 0.9, normalize(vLocal - vec3(0.0, vLocal.y * 0.6, 0.0)).y + n * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), sn * 0.85);
        } else {
          diffuseColor.rgb *= 1.0 + max(uSnowCover, 0.0) * 0.4;
        }`);
  });
  return m;
}

// ------------------------------------------------------------------ system
const TYPES = ['chinar', 'poplar', 'willow', 'conifer', 'pine', 'orchard', 'cypress'];

export class Vegetation {
  constructor(app) {
    this.app = app;
    this.points = Object.fromEntries(TYPES.map((t) => [t, []]));
    this.rnd = mulberry32(34);
    this.locals = {
      chinar: { uLeafCol: U.uLeafColor, uLeafAmt: U.uLeafAmount, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 0.6 } },
      poplar: { uLeafCol: U.uPoplarColor, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 1.3 } },
      willow: { uLeafCol: { value: new THREE.Color('#8fb04a') }, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 1.6 } },
      conifer: { uLeafCol: { value: new THREE.Color('#22341f') }, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 0.5 } },
      pine: { uLeafCol: { value: new THREE.Color('#2c4426') }, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 0.6 } },
      cypress: { uLeafCol: { value: new THREE.Color('#2b4626') }, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color(1, 1, 1) }, uBlossom: { value: 0 }, uSwayAmt: { value: 0.35 } },
      orchard: { uLeafCol: { value: new THREE.Color('#5d8a35') }, uLeafAmt: { value: 1 }, uBlossomCol: { value: new THREE.Color('#f4c9d6') }, uBlossom: { value: 0 }, uSwayAmt: { value: 0.8 } },
    };
  }
  add(type, x, z, scale = 1, opts = {}) {
    // keep-out areas (playing fields, courtyards) registered by landmarks
    if (this.keepOut && this.keepOut.some((f) => f(x, z))) return;
    this.points[type].push({ x, z, s: scale, ...opts });
  }

  autoPlace() {
    const { terrain, osm, quality } = this.app;
    const rnd = this.rnd, m = {};
    const half = terrain.near.half - 300;
    // Boulevard & other avenues: chinars on the lake side, poplars on rural roads
    for (const r of osm.roads) {
      const pts = [];
      for (let i = 0; i < r.pts.length; i += 2) pts.push([r.pts[i], -r.pts[i + 1]]);
      const boulevard = /boulevard|gupkar|naseem|university/i.test(r.name);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const L = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        const sp = boulevard ? 26 : 15;
        for (let t = 0; t < L; t += sp) {
          const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
          for (const side of [-1, 1]) {
            const off = r.w / 2 + 4 + rnd() * 2;
            const px = x + nx * off * side, pz = z + nz * off * side;
            terrain.maskAt(px, pz, m);
            if (m.water > 0.3 || m.road > 0.6) continue;
            if (boulevard) { if (rnd() < 0.75) this.add('chinar', px, pz, 0.75 + rnd() * 0.45); }
            else if (m.urban < 0.35 && rnd() < 0.3) this.add('poplar', px, pz, 0.8 + rnd() * 0.45);
            else if (m.urban >= 0.35 && rnd() < 0.06) this.add('chinar', px, pz, 0.6 + rnd() * 0.4);
          }
        }
      }
    }
    // shorelines: willows (and a few chinars)
    for (const w of osm.water) {
      for (const ring of w.rings) {
        const p = ring.pts;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i], az = -p[i + 1], bx = p[i + 2], bz = -p[i + 3];
          const L = Math.hypot(bx - ax, bz - az);
          for (let t = 0; t < L; t += 14) {
            if (rnd() > 0.55) continue;
            const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
            // step onto land
            const nx = -(bz - az) / L, nz = (bx - ax) / L;
            for (const side of [1, -1]) {
              const px = x + nx * 7 * side, pz = z + nz * 7 * side;
              if (!terrain.isWater(px, pz) && terrain.isWater(x - nx * 7 * side, z - nz * 7 * side)) {
                terrain.maskAt(px, pz, m);
                if (m.road > 0.4) break;
                if (rnd() < 0.55) this.add(rnd() < 0.2 ? 'chinar' : 'willow', px, pz, 0.7 + rnd() * 0.5);
                break;
              }
            }
          }
        }
      }
    }
    // canal & stream banks
    for (const l of osm.waterways) {
      if (l.type === 'river') continue;
      const p = l.pts;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = -p[i + 1], bx = p[i + 2], bz = -p[i + 3];
        const L = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t < L; t += 22) {
          if (rnd() > 0.35) continue;
          const nx = -(bz - az) / L, nz = (bx - ax) / L, side = rnd() < 0.5 ? -1 : 1;
          this.add(rnd() < 0.6 ? 'willow' : 'poplar', ax + ((bx - ax) * t) / L + nx * (l.w / 2 + 3) * side, az + ((bz - az) * t) / L + nz * (l.w / 2 + 3) * side, 0.7 + rnd() * 0.4);
        }
      }
    }
    // scattered: city gardens, parks, orchards, woods
    const maxDecid = quality.trees;
    let count = TYPES.reduce((s, t) => s + this.points[t].length, 0);
    for (let k = 0; k < maxDecid * 6 && count < maxDecid; k++) {
      const x = (rnd() * 2 - 1) * half, z = (rnd() * 2 - 1) * half;
      terrain.maskAt(x, z, m);
      if (m.water > 0.1 || m.road > 0.3) continue;
      const h = terrain.heightAt(x, z);
      if (h > 2100) continue;
      if (m.trees > 0.3) {
        if (h < 1700 && m.trees < 0.7 && rnd() < 0.6) { this.addOrchardClump(x, z); count += 6; }
        else { this.add(rnd() < 0.5 ? 'chinar' : rnd() < 0.5 ? 'willow' : 'poplar', x, z, 0.6 + rnd() * 0.5); count++; }
      } else if (m.urban > 0.3 && rnd() < 0.3) { this.add(rnd() < 0.7 ? 'chinar' : rnd() < 0.5 ? 'poplar' : 'orchard', x, z, 0.55 + rnd() * 0.4); count++; }
      else if (m.urban < 0.2 && h < 1650 && rnd() < 0.05) { this.add(rnd() < 0.7 ? 'poplar' : 'willow', x, z, 0.7 + rnd() * 0.4); count++; }
      else if (h > 1640 && h < 1950 && rnd() < 0.02) { this.addOrchardClump(x, z); count += 6; }
    }
    // mountain forests
    const maxCon = quality.forest;
    let c = 0;
    for (let k = 0; k < maxCon * 8 && c < maxCon; k++) {
      const x = (rnd() * 2 - 1) * half, z = (rnd() * 2 - 1) * half;
      const h = terrain.heightAt(x, z);
      if (h < 1950 || h > 3500) continue;
      let d = forestDensity(x, z, h);
      terrain.maskAt(x, z, m);
      d = Math.max(d, m.trees * 0.8 * (h > 1900 ? 1 : 0));
      if (rnd() > d * 0.95) continue;
      const n = terrain.normalAt(x, z);
      if (n.y < 0.62) continue;
      this.add(h > 2700 || rnd() < 0.35 ? 'pine' : 'conifer', x, z, 0.7 + rnd() * 0.6);
      c++;
    }
  }
  addOrchardClump(x, z) {
    const rnd = this.rnd, a = rnd() * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const u = (i - 1) * 7, v = (j - 0.5) * 7;
      this.add('orchard', x + u * ca - v * sa, z + u * sa + v * ca, 0.8 + rnd() * 0.3);
    }
  }

  build() {
    const { terrain, quality } = this.app;
    const geos = { chinar: chinarGeometry(), poplar: poplarGeometry(), willow: willowGeometry(), conifer: conferGeometry(0), pine: conferGeometry(1), orchard: orchardGeometry(), cypress: cypressGeometry() };
    const lows = Object.fromEntries(TYPES.map((t) => [t, lowGeometry(t)]));
    const group = new THREE.Group();
    group.name = 'vegetation';
    const T = 1500;
    const [dHigh, dLow] = quality.treeLod || [1300, 7500];
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Yax = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    let total = 0;
    this.materials = {};
    this.forestLods = []; // mountain forests: skipped in the lake reflection (tiny there, costly to draw)
    for (const type of TYPES) {
      const mat = treeMaterial(this.locals[type], { evergreen: type === 'conifer' || type === 'pine' || type === 'cypress' });
      this.materials[type] = mat;
      const buckets = new Map();
      for (const t of this.points[type]) {
        const k = `${Math.floor(t.x / T)},${Math.floor(t.z / T)}`;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(t);
      }
      for (const [key, list] of buckets) {
        const [kx, kz] = key.split(',').map(Number);
        const center = new THREE.Vector3((kx + 0.5) * T, 0, (kz + 0.5) * T);
        center.y = terrain.heightAt(center.x, center.z);
        const hi = new THREE.InstancedMesh(geos[type], mat, list.length);
        const lo = new THREE.InstancedMesh(lows[type], mat, list.length);
        list.forEach((t, i) => {
          const y = t.y ?? terrain.heightAt(t.x, t.z);
          q.setFromAxisAngle(Yax, hash2(t.x * 3, t.z * 7) * Math.PI * 2);
          s.set(t.s, (t.sy ?? t.s) * (0.9 + hash2(t.z, t.x) * 0.25), t.s); // sy: an optional taller habit (old garden chinars)
          mtx.compose(p.set(t.x - center.x, y - center.y, t.z - center.z), q, s);
          hi.setMatrixAt(i, mtx); lo.setMatrixAt(i, mtx);
          const v = 0.82 + hash2(t.x, t.z * 1.3) * 0.36;
          col.setRGB(v, v * (0.95 + hash2(t.z, 2) * 0.1), v);
          hi.setColorAt(i, col); lo.setColorAt(i, col);
        });
        hi.castShadow = true; hi.receiveShadow = true;
        lo.castShadow = false; lo.receiveShadow = true;
        hi.computeBoundingSphere(); lo.computeBoundingSphere();
        const lod = new THREE.LOD();
        lod.position.copy(center);
        // tiles are 1.5 km: measure LOD distance from the tile centre, padded by half a tile
        lod.addLevel(hi, 0);
        lod.addLevel(lo, dHigh + T * 0.5);
        lod.addLevel(new THREE.Object3D(), (type === 'conifer' || type === 'pine' ? dLow * 1.6 : dLow) + T * 0.5);
        if (type === 'conifer' || type === 'pine') this.forestLods.push(lod);
        group.add(lod);
        total += list.length;
      }
    }
    console.info('[vegetation]', JSON.stringify(Object.fromEntries(TYPES.map((t) => [t, this.points[t].length]))), 'total', total);
    this.group = group;
    return group;
  }

  update(season) {
    const L = this.locals;
    L.poplar.uLeafAmt.value = season.poplarLeaf;
    L.willow.uLeafAmt.value = season.willowLeaf;
    L.willow.uLeafCol.value.copy(season.willowColor);
    L.orchard.uLeafAmt.value = season.willowLeaf * 0.95;
    L.orchard.uLeafCol.value.copy(season.willowColor).lerp(new THREE.Color('#4d7a2c'), 0.5);
    L.orchard.uBlossom.value = season.almond; // almond blossom (Badamwari) in March
  }
}
