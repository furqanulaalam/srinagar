// The Mughal gardens on the Dal: Nishat Bagh, Shalimar Bagh and Cheshme Shahi.
//
// Each garden is laid out in its own frame: u = metres along the water axis (uphill, from the lake towards the
// Zabarwan), v = metres to the left of it. Plans come from OpenStreetMap (ODbL) and were checked against
// satellite imagery:
//  - Nishat Bagh (way 168097515): 568 × 354 m, the axis 75° east of north. The channel and its pools
//    (ways 388637298…517005634), the walks either side of the parterres (388637314/5), a 22 × 21 m tank in
//    the middle and the 31 × 38 m tank of the top terrace. Twelve terraces; the topmost, the zenana garden,
//    stands behind a high wall of blind arches with an octagonal tower at each end.
//  - Shalimar Bagh (way 168097578): 590 × 250 m, the axis 55° east of north, on three terraces. The
//    Diwan-e-Aam over the waterfall at the head of the first terrace (way 1463041832) and the tank below it
//    (1463041824); the tank with the Diwan-e-Khas platform in the second (1463041827); the black-marble
//    baradari in its 50 m tank in the zenana garden (way 1109871683, tagged "Diwan-e-Khas" in OSM); the
//    chini khana cascade at the head of the garden.
//  - Cheshme Shahi (way 62069786 and the walls, pools and pavilions mapped inside it): the spring house
//    against the hill (1463209820), the spring tank, the middle pool, the two-storey pavilion over the
//    main terrace wall (1463049932) and the lower pool, with the entrance stairs climbing from the road.
// Terrace levels follow the DEM under each terrace; the ground is settled under the gardens before the
// terrain mesh is built (planMughalGardens), so lawns never float or get pierced by the hill.

import * as THREE from 'three';
import { M, box, cyl, pyramid, hipRoof, taper, windowBand, inPolygon, nearPolygon, archPts, holedWall, arches, fluted, kashmiriRoof } from './kit.js';
import { mat } from '../materials.js';
import { toWorld, mulberry32 } from '../../core/geo.js';

const DEG = Math.PI / 180;

// ------------------------------------------------------------------------------------------- the plans

const NISHAT = {
  id: 'nishat', lat: 34.1252, lon: 74.8816, brg: 75, axis: 1.2, wallH: 3.2,
  outline: [[-287, -177], [281, -177], [281, 177], [-287, 177]],
  // terrace edges, lake → hill; the 11th wall (u = 160) fronts the zenana garden
  edges: [-287, -244, -208, -152, -110, -68, -30, 2, 45, 86, 124, 160, 281],
  v: [-177, 177],
  fit: { min: 24, max: 40, minDrop: 1.2, weights: [1, 1, 1.3, 1.1, 1.1, 1, 1, 1.2, 1, 1, 1.35] },
  channel: { w: 3.6, from: -287, to: 177 },
  gaps: [[-287, 1.2, 9]],
  selfie: { u: 236, v: -43 }, // on the zenana lawn, left of the axis looking uphill (see SELFIE_SPOT)
};
/** where the selfie in Nishat Bagh (an easter egg, src/modes/nishatSelfie.js) is taken, in world space once the
 *  garden is built: the lawn's surface point, and the direction up the garden towards the Zabarwan. Stays empty
 *  if the garden didn't build. */
export const SELFIE_SPOT = { pos: null, uphill: null };
const SHALIMAR = {
  id: 'shalimar', lat: 34.1496, lon: 74.873, brg: 55.4, axis: -2.5, wallH: 3.4,
  outline: [[-314.1, -103.5], [-224.8, -104.5], [-223.8, -129.4], [277, -122.6], [275.4, 124.9], [-228.9, 118.3], [-229.8, 89.6], [-304.9, 89.4], [-314.4, 83.7]],
  terraces: [
    { rects: [[-314, -230, -104, 89]] },
    { rects: [[-230, -224, -104, 89], [-224, 24, -128, 118.5]] },
    { rects: [[24, 277, -124, 124]] },
  ],
  drops: [2.6, 2.1],
  channel: { w: 7, from: -314, to: 258 },
  gaps: [[-314, -2.5, 10]],
};
const CHESHME = {
  id: 'cheshmeshahi', lat: 34.086, lon: 74.8869, brg: 172.7, axis: -6, wallH: 1.5,
  outline: [[-47, -28], [-26, -28], [-26, -40], [51, -40], [51, -32], [82, -32], [82, 20], [51, 20], [51, 28], [-26, 28], [-26, 16], [-47, 16]],
  terraces: [
    { rects: [[-47, -40, -28, 16]] },
    { rects: [[-40, -33, -28, 16]] },
    { rects: [[-33, -26, -28, 16]] },
    { rects: [[-26, 12, -40, 28]] },
    { rects: [[12, 51, -40, 28]] },
    { rects: [[51, 82, -32, 20]] },
  ],
  drops: [0.9, 0.9, 1.0, 4.2, 3.6],
  channel: { w: 1.6, from: -24, to: 70 },
  gaps: [[-47, -6, 5]],
};
const SPECS = [NISHAT, SHALIMAR, CHESHME];
for (const s of SPECS) {
  if (!s.terraces) s.terraces = s.edges.slice(0, -1).map((a, k) => ({ rects: [[a, s.edges[k + 1], s.v[0], s.v[1]]] }));
  for (const t of s.terraces) { t.a = Math.min(...t.rects.map((r) => r[0])); t.b = Math.max(...t.rects.map((r) => r[1])); t.v0 = Math.min(...t.rects.map((r) => r[2])); t.v1 = Math.max(...t.rects.map((r) => r[3])); }
}

function frame(spec) {
  const o = toWorld(spec.lat, spec.lon), b = spec.brg * DEG;
  const ax = Math.sin(b), az = -Math.cos(b), lx = az, lz = -ax;
  return {
    o, ry: Math.atan2(-az, ax),
    W: (u, v) => [o.x + ax * u + lx * v, o.z + az * u + lz * v],
    L: (x, z) => { const dx = x - o.x, dz = z - o.z; return [dx * ax + dz * az, dx * lx + dz * lz]; },
  };
}

/** terrace levels from the ground under each terrace: a robust (median) height per terrace, then either the
 *  given drops or a straight-line trend split by weights, laid so the levels sit on the ground on average */
function fitLevels(spec, hL) {
  const T = spec.terraces, g = [], area = [];
  for (const t of T) {
    const hs = [];
    let A = 0;
    for (const [a, b, v0, v1] of t.rects) {
      A += (b - a) * (v1 - v0);
      const nu = Math.max(2, Math.ceil((b - a) / 9)), nv = Math.max(2, Math.ceil((v1 - v0) / 12));
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) hs.push(hL(a + ((b - a) * i) / nu, v0 + ((v1 - v0) * j) / nv));
    }
    hs.sort((p, q) => p - q);
    g.push(hs[Math.floor(hs.length / 2)]); area.push(A);
  }
  let drops = spec.drops;
  if (!drops) {
    const c = T.map((t) => (t.a + t.b) / 2);
    let sw = 0, su = 0, sh = 0, suu = 0, suh = 0;
    T.forEach((t, k) => { const w = area[k]; sw += w; su += w * c[k]; sh += w * g[k]; suu += w * c[k] * c[k]; suh += w * c[k] * g[k]; });
    const B = (suh - (su * sh) / sw) / (suu - (su * su) / sw);
    const total = Math.min(spec.fit.max, Math.max(spec.fit.min, B * (c[c.length - 1] - c[0])));
    const w = spec.fit.weights.map((x, k) => x * (c[k + 1] - c[k]));
    const ws = w.reduce((a, b) => a + b, 0);
    drops = w.map((x) => Math.max(spec.fit.minDrop, (x / ws) * total));
  }
  const off = [0];
  for (const d of drops) off.push(off[off.length - 1] + d);
  let s = 0, sa = 0;
  T.forEach((_, k) => { s += (g[k] - off[k]) * area[k]; sa += area[k]; });
  const L0 = s / sa + 0.35;
  return off.map((o) => +(L0 + o).toFixed(2));
}

const PLANS = {};
const OUTLINES = SPECS.map((spec) => { const F = frame(spec); return spec.outline.map(([u, v]) => F.W(u, v)); });
/** true inside one of the gardens (where OSM's mapped channels and pools must not be drawn as lakes) */
export function inMughalGarden(x, z) { return OUTLINES.some((p) => inPolygon(p, x, z)); }
/**
 * Before the terrain mesh is built: fit the terrace levels, then settle every grid node whose quads reach a
 * terrace to just under the lowest lawn it could touch, so the coarse DEM never pokes through.
 */
export function planMughalGardens(terrain) {
  const g = terrain.near, cell = g.cell, reach = cell * 1.45;
  for (const spec of SPECS) {
    const F = frame(spec);
    const levels = fitLevels(spec, (u, v) => terrain.heightAt(...F.W(u, v)));
    PLANS[spec.id] = { levels };
    const T = spec.terraces;
    const pts = spec.outline.map(([u, v]) => F.W(u, v));
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const c0 = Math.max(0, Math.floor((Math.min(...xs) - reach + g.half) / cell)), c1 = Math.min(g.size - 1, Math.ceil((Math.max(...xs) + reach + g.half) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(...zs) - reach + g.half) / cell)), r1 = Math.min(g.size - 1, Math.ceil((Math.max(...zs) + reach + g.half) / cell));
    let n = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [u, v] = F.L(-g.half + c * cell, -g.half + r * cell);
      let cap = Infinity;
      T.forEach((t, k) => {
        for (const [a, b, v0, v1] of t.rects) if (u + reach >= a && u - reach <= b && v + reach >= v0 && v - reach <= v1) cap = Math.min(cap, levels[k] - 0.7);
      });
      const i = r * g.size + c;
      if (cap < g.h[i]) { g.h[i] = cap; n++; }
    }
    PLANS[spec.id].settled = n;
  }
  if (terrain.texNear) terrain.texNear.needsUpdate = true;
  // the garden channels and pools are modelled: take them out of the water mask
  if (terrain.maskA) {
    const S = terrain.maskSize, H = terrain.maskHalf, px = (2 * H) / S;
    for (const poly of OUTLINES) {
      const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
      for (let r = Math.floor((Math.min(...zs) + H) / px); r <= Math.ceil((Math.max(...zs) + H) / px); r++) {
        for (let c = Math.floor((Math.min(...xs) + H) / px); c <= Math.ceil((Math.max(...xs) + H) / px); c++) {
          if (c < 0 || r < 0 || c >= S || r >= S) continue;
          if (inPolygon(poly, -H + (c + 0.5) * px, -H + (r + 0.5) * px)) terrain.maskA[(r * S + c) * 4] = 0;
        }
      }
    }
  }
  return PLANS;
}

// ------------------------------------------------------------------------------------------- geometry kit

/** wedge under a chadar: full height `h` at x = 0 falling to 0 at x = -len, width w (centred on z) */
function wedge(len, h, w) {
  const v = [0, 0, -w / 2, 0, 0, w / 2, 0, h, -w / 2, 0, h, w / 2, -len, 0, -w / 2, -len, 0, w / 2];
  const idx = [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 0, 4, 2, 1, 3, 5, 0, 1, 4, 1, 5, 4];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

// ------------------------------------------------------------------------------------------- materials

let MAT = null;
function materials(P) {
  if (MAT) return MAT;
  MAT = {
    ashlar: mat({ color: '#968e80', roughness: 0.9, detail: 'stone' }),
    wall: mat({ color: '#9c8f7b', roughness: 0.92, detail: 'rubble' }),
    coping: mat({ color: '#8f887d', roughness: 0.85, detail: 'stone' }),
    paving: mat({ color: '#b3aa98', roughness: 0.85, detail: 'paving' }),
    gravel: mat({ color: '#a8977a', roughness: 0.97 }),
    lawn: mat({ color: '#5d7f3a', roughness: 0.95, detail: 'turf' }, (shader) => {
      // grass is never one colour: broad patches of lusher and drier turf, worn under the trees
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        {
          float n1 = dNoise(vDW.xz * 0.045), n2 = dNoise(vDW.xz * 0.17 + 9.0);
          vec3 dry = diffuseColor.rgb * vec3(1.12, 1.04, 0.72);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.22 * n2), dry, smoothstep(0.55, 0.9, n1) * 0.55);
        }`);
    }),
    lawnShade: mat({ color: '#4b6f2c', roughness: 0.95, detail: 'turf' }),
    hedge: mat({ color: '#2f4f24', roughness: 0.95 }),
    plaster: mat({ color: '#e4dccb', roughness: 0.85, emissive: '#fff0d4', emissiveIntensity: 0, detail: 'stone', detailScale: 2 }),
    blackMarble: mat({ color: '#151518', roughness: 0.18, metalness: 0.05, detail: 'marble' }),
    greyRoof: mat({ color: '#7d817f', roughness: 0.45, metalness: 0.55, detail: 'tin' }),
    brownRoof: mat({ color: '#6a4a36', roughness: 0.55, metalness: 0.35, detail: 'tin' }),
    greenRoof: mat({ color: '#3d6a4b', roughness: 0.45, metalness: 0.5, detail: 'tin' }),
    lattice: mat({ color: '#3a2618', roughness: 0.7, emissive: '#ffb45a', emissiveIntensity: 0 }),
    niche: mat({ color: '#1d1712', roughness: 0.9, emissive: '#ffae55', emissiveIntensity: 0 }),
    deodar: P.deodar,
    water: P.channel,
    cascade: cascadeMaterial(),
    sheet: mat({ color: '#dcedf2', roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    beds: bedMaterial(),
  };
  return MAT;
}

/** Mughal chadar: water sliding over a stone ramp carved in a fish-scale pattern, foam streaks running down */
function cascadeMaterial() {
  return mat({ color: '#d4e3e8', roughness: 0.22 }, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCW; uniform float uTime; uniform float uIce;
        float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(cH(i), cH(i + vec2(1, 0)), f.x), mix(cH(i + vec2(0, 1)), cH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 q = vec2(vCW.x + vCW.z, vCW.y) * vec2(2.2, 3.4);
          vec2 cl = floor(q + vec2(0.5 * mod(floor(q.y), 2.0), 0.0));
          float scale = length(fract(q + vec2(0.5 * mod(floor(q.y), 2.0), 0.0)) - vec2(0.5, 0.0));
          float carve = smoothstep(0.42, 0.5, scale) * 0.35;
          float flow = cN(vec2((vCW.x + vCW.z) * 3.0, vCW.y * 2.0 + uTime * 2.6 * (1.0 - uIce)));
          float foam = smoothstep(0.35, 0.85, flow);
          diffuseColor.rgb *= mix(0.6, 1.18, foam) * (1.0 - carve * (1.0 - foam));
        }`);
  });
}
/** flower borders: vertex colours that fade to dug earth outside the flowering months (U.uBloom.w) */
function bedMaterial() {
  return mat({ vertexColors: true, roughness: 0.85 }, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uBloom; varying vec3 vBW;
        float bH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
        float bN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(bH(i), bH(i + vec2(1, 0)), f.x), mix(bH(i + vec2(0, 1)), bH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // drifts of flowers among their leaves (smooth noise, so no pixel mosaic); out of season the
          // borders are dug earth. Further off the colours settle to the mix the eye sees from a distance.
          vec2 q = vBW.xz * 4.5;
          float n = bN(q) * 0.55 + bN(q * 2.9 + 5.0) * 0.45;
          float n2 = bN(q * 0.6 + 11.0);
          float far = smoothstep(30.0, 180.0, distance(cameraPosition, vBW));
          vec3 leaf = vec3(0.15, 0.25, 0.09) * (0.75 + 0.5 * n2);
          vec3 fl = diffuseColor.rgb * (0.8 + 0.35 * n2);
          float cover = smoothstep(0.3, 0.5, n);
          vec3 bloom = mix(mix(leaf, fl, cover), mix(leaf, fl, 0.62), far);
          vec3 soil = mix(vec3(0.24, 0.17, 0.11), vec3(0.3, 0.24, 0.16), n2);
          diffuseColor.rgb = mix(soil, bloom, clamp(uBloom.w, 0.0, 1.0));
        }`);
  });
}
const BLOOMS = ['#b8262e', '#e2a823', '#de7a2a', '#d0628f', '#ece6d6', '#7d4597', '#c4433a', '#e8c94a'].map((c) => new THREE.Color(c));

// ------------------------------------------------------------------------------------------- the builder

/** shared machinery for one garden: terraces, walls, channel, walks, beds, trees, lights, fountains */
function gardenKit(ctx, spec) {
  const { P, group, hAt, veg, lights, dynamic } = ctx;
  const K = materials(P);
  const F = frame(spec);
  const levels = PLANS[spec.id]?.levels || fitLevels(spec, (u, v) => hAt(...F.W(u, v)));
  const T = spec.terraces, A = spec.axis;
  const g = new THREE.Group();
  g.position.set(F.o.x, 0, F.o.z);
  g.rotation.y = F.ry;
  group.add(g);
  const rnd = mulberry32(Math.round(F.o.x * 7 + F.o.z));

  const tAt = (u) => { for (let k = T.length - 1; k >= 0; k--) if (u >= T[k].a - 1e-6) return k; return 0; };
  const lvl = (u) => levels[tAt(u)];
  const gr = (u, v) => hAt(...F.W(u, v));
  const lowGround = (u0, u1, v0, v1) => {
    let lo = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) lo = Math.min(lo, gr(u0 + ((u1 - u0) * i) / 4, v0 + ((v1 - v0) * j) / 4));
    return lo;
  };
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); g.add(o); return o; };
  /** axis-aligned block u0..u1 × v0..v1 from y0 up to y1 */
  const slab = (m, u0, u1, v0, v1, y0, y1, cast = false) => add(box(u1 - u0, y1 - y0, v1 - v0), m, (u0 + u1) / 2, y0, (v0 + v1) / 2, 0, cast);
  const sub = (u, y, v, faceDownhill = true) => { const s = new THREE.Group(); s.position.set(u, y, -v); s.rotation.y = faceDownhill ? -Math.PI / 2 : 0; g.add(s); return s; };
  const fountain = (u, v, y, h = 2.2) => { const [x, z] = F.W(u, v); dynamic.fountains.push([x, y, z, h]); };
  const tree = (type, u, v, s, y) => { const [x, z] = F.W(u, v); veg.points[type].push({ x, z, s, y: y ?? lvl(u) }); };
  const light = (u, y, v, col = '#ffd9a0', k = 0.55) => { const [x, z] = F.W(u, v); lights.add(x, y, z, col, k, 0); };

  /** [u0, u1] minus the given spans */
  const minus = (u0, u1, skip = []) => {
    let out = [[u0, u1]];
    for (const [a, b] of skip) out = out.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([x, y]) => y - x > 0.05)));
    return out;
  };
  /** a walk (paving) over u0..u1 × v0..v1, split at terrace edges, `top` above each lawn */
  const walk = (u0, u1, v0, v1, m = K.paving, top = 0.14, skip) => {
    if (skip) { for (const [a, b] of minus(u0, u1, skip)) walk(a, b, v0, v1, m, top); return; }
    for (let k = 0; k < T.length; k++) {
      const a = Math.max(u0, T[k].a), b = Math.min(u1, T[k].b);
      if (b - a > 0.05) slab(m, a, b, v0, v1, levels[k] - 0.3, levels[k] + top);
    }
  };
  /** a flower border: a low, lumpy mass of planting (u0..u1 × v0..v1) */
  const bed = (u0, u1, v0, v1, k, col) => {
    const y = levels[k], L = u1 - u0, D = v1 - v0;
    const nx = Math.max(1, Math.min(48, Math.round(L / 1.1))), nz = Math.max(1, Math.min(48, Math.round(D / 1.1)));
    const geo = new THREE.BoxGeometry(L, 0.3, D, nx, 1, nz).translate(0, 0.15, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0.2) continue;
      const x = p.getX(i), z = p.getZ(i);
      const edge = Math.min(L / 2 - Math.abs(x), D / 2 - Math.abs(z));
      const bump = 0.5 + 0.5 * Math.sin(x * 4.1 + z * 2.3 + u0) * Math.cos(z * 3.7 - x * 1.3 + v0);
      p.setY(i, edge < 0.05 ? 0.16 : 0.24 + 0.26 * bump);
    }
    geo.computeVertexNormals();
    const ca = new Float32Array(p.count * 3);
    const c = col || BLOOMS[Math.floor(rnd() * BLOOMS.length)];
    for (let i = 0; i < ca.length; i += 3) { ca[i] = c.r; ca[i + 1] = c.g; ca[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    add(geo, K.beds, (u0 + u1) / 2, y, (v0 + v1) / 2, 0, false);
  };
  const parterre = (u0, u1, v0, v1, k, opts = {}) => {
    const { inset = 0.5, w = 1.6, centre = false, hedge = true } = opts;
    if (u1 - u0 < 4 || v1 - v0 < 4) return;
    const col = BLOOMS[Math.floor(rnd() * BLOOMS.length)], col2 = BLOOMS[Math.floor(rnd() * BLOOMS.length)];
    const a = u0 + inset, b = u1 - inset, c = v0 + inset, d = v1 - inset;
    bed(a, b, c, c + w, k, col); bed(a, b, d - w, d, k, col);
    bed(a, a + w, c + w, d - w, k, col2); bed(b - w, b, c + w, d - w, k, col2);
    if (hedge) {
      const y = levels[k];
      for (const [p, q, r, s] of [[a + w, b - w, c + w, c + w + 0.45], [a + w, b - w, d - w - 0.45, d - w]]) slab(K.hedge, p, q, r, s, y, y + 0.55);
    }
    if (centre && b - a > 10 && d - c > 10) {
      // a round bed with a fruit tree in the middle of the panel
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, r = Math.min(b - a, d - c) * 0.16;
      const geo = cyl(r, r, 0.26, 20);
      const ca = new Float32Array(geo.attributes.position.count * 3), cc = BLOOMS[Math.floor(rnd() * BLOOMS.length)];
      for (let i = 0; i < ca.length; i += 3) { ca[i] = cc.r; ca[i + 1] = cc.g; ca[i + 2] = cc.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      add(geo, K.beds, um, levels[k], vm, 0, false);
      if (opts.tree !== false) tree('orchard', um, vm, 0.8 + rnd() * 0.2, levels[k]);
    }
  };

  /** terrace bodies, retaining walls with coping */
  const terraces = () => {
    T.forEach((t, k) => {
      for (const [a, b, v0, v1] of t.rects) {
        const lo = lowGround(a, b, v0, v1);
        slab(K.lawn, a, b, v0, v1, Math.min(lo, levels[k] - 1) - 1.5, levels[k]);
      }
      if (k === 0) return;
      const fr = t.rects.filter((r) => r[0] <= t.a + 0.1);
      const w0 = Math.min(...fr.map((r) => r[2])), w1 = Math.max(...fr.map((r) => r[3]));
      const yb = Math.min(levels[k - 1], lowGround(t.a - 2, t.a, w0, w1)) - 1;
      slab(K.ashlar, t.a - 0.6, t.a + 0.6, w0, w1, yb, levels[k] + 0.12, true);
      slab(K.coping, t.a - 0.75, t.a + 0.55, w0, w1, levels[k] + 0.12, levels[k] + 0.3);
    });
  };

  /** the perimeter wall along the outline, its coping following the terraces */
  const perimeter = (H = spec.wallH, m = K.wall) => {
    const O = spec.outline;
    for (let i = 0; i < O.length; i++) {
      const [u0, v0] = O[i], [u1, v1] = O[(i + 1) % O.length];
      const L = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.ceil(L / 6));
      const ang = Math.atan2(-(v1 - v0), u1 - u0);
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n;
        const ua = u0 + (u1 - u0) * t0, va = v0 + (v1 - v0) * t0, ub = u0 + (u1 - u0) * t1, vb = v0 + (v1 - v0) * t1;
        const um = (ua + ub) / 2, vm = (va + vb) / 2;
        if ((spec.gaps || []).some(([gu, gv, gw]) => Math.abs(um - gu) < 2 && Math.abs(vm - gv) < gw / 2)) continue;
        const top = Math.max(lvl(um - 0.8), lvl(um + 0.8)) + H;
        const bot = Math.min(gr(ua, va), gr(ub, vb), lvl(um - 0.8)) - 1;
        add(box(L / n + 0.6, top - bot, 1.1), m, um, bot, vm, ang, true);
        add(box(L / n + 0.6, 0.25, 1.5), K.coping, um, top, vm, ang, false);
      }
    }
  };

  /** the water axis: channel and kerbs on every terrace it crosses, a chadar down every wall */
  const channel = (skip = [], noChadar = []) => {
    const c = spec.channel, w = c.w / 2;
    for (let k = 0; k < T.length; k++) {
      const a0 = Math.max(c.from, T[k].a), b0 = Math.min(c.to, T[k].b);
      if (b0 - a0 < 0.5) continue;
      const y = levels[k];
      for (const [a, b] of minus(a0, b0, skip)) {
        slab(K.water, a, b, A - w, A + w, y - 0.4, y + 0.08);
        for (const s of [-1, 1]) slab(K.coping, a, b, A + s * w, A + s * (w + 0.45), y - 0.3, y + 0.24);
      }
      if (k > 0 && c.from < T[k].a && !noChadar.includes(T[k].a)) chadar(T[k].a, levels[k - 1], y, c.w);
    }
  };
  /** a walk across the garden at u0..u1 from v0 to v1, leaving the channel open */
  const crossWalk = (u0, u1, v0, v1, m, top) => {
    const w = spec.channel.w / 2 + 0.45;
    walk(u0, u1, v0, A - w, m, top); walk(u0, u1, A + w, v1, m, top);
  };
  /** paving round a tank: four strips framing u0..u1 × v0..v1 out to `pad` */
  const ring = (u0, u1, v0, v1, pad, m = K.paving) => {
    walk(u0 - pad, u1 + pad, v0 - pad, v0, m, 0.1); walk(u0 - pad, u1 + pad, v1, v1 + pad, m, 0.1);
    walk(u0 - pad, u0, v0, v1, m, 0.1); walk(u1, u1 + pad, v0, v1, m, 0.1);
  };
  /** water sliding down a carved ramp from level yt at the wall (u) to yb on the terrace below */
  const chadar = (u, yb, yt, w) => {
    const dy = yt - yb, run = Math.max(1.2, dy * 0.75);
    add(wedge(run, dy, w + 0.9), K.ashlar, u - 0.6, yb, A, 0, false);
    const len = Math.hypot(run, dy);
    const pl = new THREE.PlaneGeometry(len, w).rotateX(-Math.PI / 2).rotateZ(Math.atan2(dy, run));
    add(pl, K.cascade, u - 0.6 - run / 2, yb + dy / 2 + 0.04, A, 0, false);
    for (const s of [-1, 1]) add(wedge(run, dy + 0.3, 0.4), K.coping, u - 0.6, yb, A + s * (w / 2 + 0.25), 0, false);
  };
  /** a flight of steps at the wall u, centred at v, climbing from the terrace below */
  const stairs = (u, v, width, yb, yt, cheeks = true) => {
    const dy = yt - yb;
    if (dy < 0.3) return;
    const n = Math.ceil(dy / 0.24), rise = dy / n, run = 0.36;
    for (let i = 0; i < n; i++) slab(K.coping, u - 0.6 - (i + 1) * run, u - 0.6 - i * run, v - width / 2, v + width / 2, yb - 0.2, yt - i * rise + 0.12);
    if (cheeks) for (const s of [-1, 1]) add(wedge(n * run, dy + 0.5, 0.45), K.ashlar, u - 0.6, yb, v + s * (width / 2 + 0.22), 0, false);
  };
  /** square tank with a stone rim, water just below the lawn */
  const tank = (u0, u1, v0, v1, rim = 0.8, jets = null, jh = 2.0) => {
    const k = tAt((u0 + u1) / 2), y = levels[k];
    slab(K.water, u0, u1, v0, v1, y - 0.5, y + 0.1);
    for (const [a, b, c, d] of [[u0 - rim, u1 + rim, v0 - rim, v0], [u0 - rim, u1 + rim, v1, v1 + rim], [u0 - rim, u0, v0, v1], [u1, u1 + rim, v0, v1]]) slab(K.coping, a, b, c, d, y - 0.4, y + 0.32);
    if (jets) {
      const [nu, nv] = jets;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) fountain(u0 + ((u1 - u0) * (i + 0.5)) / nu, v0 + ((v1 - v0) * (j + 0.5)) / nv, y + 0.12, jh);
    }
  };
  const jetsAlong = (u0, u1, step, h = 2.0, skip = () => false) => {
    for (let u = u0; u <= u1; u += step) if (!skip(u)) fountain(u, A, lvl(u) + 0.1, h * (0.9 + rnd() * 0.2));
  };

  return { F, g, K, P, T, A, levels, rnd, tAt, lvl, gr, add, slab, sub, fountain, tree, light, walk, crossWalk, ring, minus, bed, parterre, terraces, perimeter, channel, chadar, stairs, tank, jetsAlong, lowGround };
}

// ------------------------------------------------------------------------------------------- pavilions

/** an open arcaded hall: piers and pointed arches on all four sides (w along x, d along z), a floor slab */
function arcadeHall(G, s, w, d, h, nW, nD, m, { floor = G.K.paving, wallT = 0.8, archTop = 0.78 } = {}) {
  const aw = (L, n) => (L / n) * 0.62;
  s.add(M(holedWall(w, h, arches(w, nW, 0, aw(w, nW), h * archTop), wallT), m, 0, 0, d / 2 - wallT / 2));
  s.add(M(holedWall(w, h, arches(w, nW, 0, aw(w, nW), h * archTop), wallT), m, 0, 0, -d / 2 + wallT / 2));
  s.add(M(holedWall(d - wallT * 2, h, arches(d - wallT * 2, nD, 0, aw(d, nD), h * archTop), wallT), m, w / 2 - wallT / 2, 0, 0, Math.PI / 2));
  s.add(M(holedWall(d - wallT * 2, h, arches(d - wallT * 2, nD, 0, aw(d, nD), h * archTop), wallT), m, -w / 2 + wallT / 2, 0, 0, Math.PI / 2));
  if (floor) s.add(M(box(w - 0.2, 0.2, d - 0.2), floor, 0, -0.05, 0, 0, false));
  s.add(M(box(w + 0.5, 0.45, d + 0.5), G.K.coping, 0, h, 0)); // cornice
}

/** octagonal tower (burj) of `storeys`, radius r, with arched niches and a Kashmiri pyramidal roof */
function burj(G, s, r, storeys, sh, m, roof) {
  for (let i = 0; i < storeys; i++) {
    const y = i * sh;
    s.add(M(cyl(r, r * (i ? 0.97 : 1), sh, 8).rotateY(Math.PI / 8), m, 0, y, 0));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, f = r * Math.cos(Math.PI / 8) - 0.12;
      const n = M(holedWall(1.0, sh * 0.62, [], 0.08), G.K.niche, Math.sin(a) * f, y + sh * 0.18, Math.cos(a) * f, a, false);
      s.add(n);
    }
    s.add(M(cyl(r + 0.25, r + 0.25, 0.3, 8).rotateY(Math.PI / 8), G.K.coping, 0, y + sh - 0.3, 0, 0, false));
  }
  const H = storeys * sh;
  s.add(M(cyl(r + 1.2, r * 0.45, 1.8, 8).rotateY(Math.PI / 8), roof, 0, H, 0));
  s.add(M(cyl(r * 0.45, 0.05, 2.2, 8).rotateY(Math.PI / 8), roof, 0, H + 1.8, 0));
  s.add(M(cyl(0.08, 0.03, 1.2, 6), G.P.gold, 0, H + 4.0, 0, 0, false));
}

// ------------------------------------------------------------------------------------------- Nishat Bagh

function buildNishat(ctx) {
  const G = gardenKit(ctx, NISHAT);
  const { K, P, T, A, levels, rnd, slab, walk, parterre, tree, light, fountain, add } = G;
  const TANKS = [[-274.6, -266.8, 4.4], [-251.8, -247.7, 2.1], [-158, -153.5, 3.1], [-76.8, -70.2, 3.6], [-66.1, -59.6, 3.6], [49.3, 71.7, 10.5]];
  const tankSkip = (rim) => TANKS.map(([a, b]) => [a - rim, b + rim]);
  G.terraces(); G.perimeter(); G.channel(tankSkip(0.6));
  const E = NISHAT.edges, top = T.length - 1, cw = NISHAT.channel.w / 2;
  const KH = 26.5, KW = 4.2; // the long walks (khiyabans) either side of the parterres

  // channel walks, khiyabans, cross walks, parterres
  const wideSkip = TANKS.filter((t) => t[2] > cw + 0.45).map(([a, b]) => [a - 0.6, b + 0.6]);
  walk(-287, 177, A + cw + 0.45, A + cw + 3.4, K.paving, 0.14, wideSkip);
  walk(-287, 177, A - cw - 3.4, A - cw - 0.45, K.paving, 0.14, wideSkip);
  walk(-236, 158, A + KH - KW / 2, A + KH + KW / 2);
  walk(-236, 158, A - KH - KW / 2, A - KH + KW / 2);
  for (let k = 1; k < top; k++) {
    const a = T[k].a, b = T[k].b, y = levels[k];
    G.crossWalk(b - 3.2, b - 0.6, A - KH - KW / 2, A + KH + KW / 2);
    const cuts = b - a > 44 ? [a, (a + b) / 2 - 1.6, (a + b) / 2 + 1.6, b - 3.2] : [a, b - 3.2];
    if (b - a > 44 && !(a < 60 && b > 60)) G.crossWalk((a + b) / 2 - 1.6, (a + b) / 2 + 1.6, A - KH - KW / 2, A + KH + KW / 2);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      const u0 = cuts[c] + 0.6, u1 = cuts[c + 1];
      for (const s of [-1, 1]) {
        const vIn = A + s * (cw + 3.4), vOut = A + s * (KH - KW / 2);
        parterre(u0, u1, Math.min(vIn, vOut), Math.max(vIn, vOut), k, { centre: true });
      }
    }
    // the stone seat (takht) across the channel at the head of each chadar, and steps on every walk
    slab(K.coping, a + 0.6, a + 3.4, A - cw - 0.5, A + cw + 0.5, y + 0.05, y + 0.5);
    for (const v of [A + cw + 1.9, A - cw - 1.9]) G.stairs(a, v, 2.6, levels[k - 1], y);
    for (const v of [A + KH, A - KH]) G.stairs(a, v, KW - 0.4, levels[k - 1], y);
    // cypresses flank every cascade; lamps along the channel walks
    for (const s of [-1, 1]) {
      tree('cypress', a + 4.5, A + s * (cw + 4.6), 0.85 + rnd() * 0.15, y);
      if (b - a > 30) tree('cypress', b - 6, A + s * (cw + 4.6), 0.8 + rnd() * 0.15, y);
      light(a + 6, y + 2.4, A + s * (cw + 3.0));
    }
  }
  // fountains run the length of the parterres, between the cascades
  G.jetsAlong(-240, 156, 4.4, 1.9, (u) => E.some((e) => Math.abs(u - e) < 4.5) || (u > 48 && u < 73) || (u > -159 && u < -152));

  // pools and tanks (OSM)
  for (const [a, b, hw] of TANKS) G.tank(a, b, A - hw, A + hw, hw > 5 ? 0.9 : 0.5, hw > 5 ? [4, 4] : [1, 1], hw > 5 ? 2.4 : 2.5);
  G.tank(177.1, 208.6, A - 15.5, A + 23.3, 1.0, [3, 4], 2.8);
  G.ring(49.3 - 0.9, 71.7 + 0.9, A - 11.4, A + 11.4, 3.2);
  G.ring(177.1 - 1.0, 208.6 + 1.0, A - 16.5, A + 24.3, 3.5);
  // flower beds on the entrance terrace, either side of the pavilion
  for (const s of [-1, 1]) for (const [u0, u1] of [[-284, -266], [-252, -246.5]]) parterre(u0, u1, s < 0 ? A - 40 : A + cw + 4, s < 0 ? A - cw - 4 : A + 40, 0, { centre: true });

  // the lower pavilion astride the channel near the entrance: two storeys, arcaded below, latticed above
  {
    const y = levels[0], s = G.sub(-259, y, A);
    s.add(M(box(13, 0.6, 13), K.ashlar, 0, -0.3, 0, 0, false));
    arcadeHall(G, s, 11, 11, 4.2, 3, 3, K.plaster);
    s.add(M(box(11.4, 3.4, 11.4), K.deodar, 0, 4.65, 0));
    windowBand(s, K.lattice, 11.45, 11.45, 5.1, 2.0, 2.2, 0.12);
    s.add(M(box(13.2, 0.3, 13.2), K.deodar, 0, 8.05, 0, 0, false));
    kashmiriRoof(s, 11.4, 11.4, 8.3, K.greyRoof, { h1: 2.0, h2: 2.2, eave: 1.3, trim: K.deodar });
    ctx.dynamic.glow.push({ mat: K.lattice, k: 1.1 }, { mat: K.plaster, k: 0.06 });
    light(-259, y + 3, A + 7.5, '#ffcf8a', 0.7); light(-259, y + 3, A - 7.5, '#ffcf8a', 0.7);
  }
  // the gateway from the road
  {
    const y = levels[0], s = G.sub(-287, y, A);
    s.add(M(holedWall(12, 7.5, [archPts(0, 0, 4.2, 5.6)], 3.4), K.plaster, 0, -0.2, 0));
    s.add(M(box(13, 0.5, 4.4), K.coping, 0, 7.3, 0, 0, false));
    kashmiriRoof(s, 12, 3.4, 7.8, K.greyRoof, { h1: 1.4, eave: 0.9, cap: false });
    const road = G.gr(-296, A);
    if (y - road > 0.3) G.stairs(-288.1, A, 5, road, y, true);
  }

  // the zenana wall: blind arches across the whole width, octagonal towers at both ends
  {
    const k = top, a = T[k].a, y0 = levels[k - 1], y1 = levels[k], h = y1 - y0;
    const segs = 6, sl = (NISHAT.v[1] - NISHAT.v[0]) / segs;
    for (let i = 0; i < segs; i++) {
      const v = NISHAT.v[0] + sl * (i + 0.5);
      const n = Math.round(sl / 4.6);
      add(holedWall(sl, h, arches(sl, n, 0.4, 2.5, Math.min(h - 0.6, 3.6)), 0.7), K.ashlar, a - 0.95, y0, v, Math.PI / 2, true);
      add(box(0.12, Math.min(h - 0.6, 3.6), sl), K.niche, a - 0.62, y0 + 0.4, v, 0, false);
    }
    for (const s of [-1, 1]) {
      const t = G.sub(a, y0, s * (NISHAT.v[1] - 4), false);
      burj(G, t, 4.2, 3, Math.max(3.4, (h + 7) / 3), K.ashlar, K.greyRoof);
      light(a, y1 + 2, s * (NISHAT.v[1] - 4), '#ffcf8a', 0.8);
    }
    // a small pavilion over the zenana cascade
    const s = G.sub(a + 4.5, y1, A);
    arcadeHall(G, s, 7, 7, 3.6, 3, 3, K.plaster);
    kashmiriRoof(s, 7, 7, 4.05, K.greyRoof, { h1: 1.6, h2: 1.6, eave: 1.0 });
  }

  // chinars: dense rows along the khiyabans, the perimeter, and groves in the wooded upper garden
  for (let k = 1; k < T.length; k++) {
    const a = T[k].a, b = T[k].b;
    for (let u = a + 7; u < b - 3; u += 16) for (const s of [-1, 1]) {
      if (u < 158) tree('chinar', u, A + s * (KH + 5), 0.72 + rnd() * 0.22);
      if (k < top) tree('cypress', u + 6, A + s * (KH - KW / 2 - 1.5), 0.7 + rnd() * 0.2);
    }
  }
  for (let k = 6; k < top; k++) for (const s of [-1, 1]) if (rnd() < 0.7) tree('chinar', (T[k].a + T[k].b) / 2 + (rnd() - 0.5) * 10, A + s * (15 + rnd() * 4), 0.55 + rnd() * 0.2);
  for (let u = -280; u < 275; u += 22) for (const s of [-1, 1]) if (rnd() < 0.85) tree('chinar', u + rnd() * 4, s * (NISHAT.v[1] - 10), 0.9 + rnd() * 0.25);
  const M0 = NISHAT.selfie;
  for (let i = 0; i < 130; i++) {
    const u = -240 + rnd() * 515, side = rnd() < 0.5 ? -1 : 1, v = A + side * (KH + 14 + rnd() * (NISHAT.v[1] - KH - 26));
    const wooded = u > 86 ? 0.95 : u > -30 ? 0.55 : 0.3;
    if (rnd() > wooded) continue;
    if (u > 170 && u < 215 && Math.abs(v - A) < 30) continue;
    if (Math.hypot(u - M0.u + 2, v - M0.v) < 10) continue; // a clear patch of lawn for the selfie (below)
    tree('chinar', u, v, 0.85 + rnd() * 0.35);
  }
  // the spot on the zenana lawn where a selfie was taken (an easter egg: src/modes/nishatSelfie.js): a chinar
  // behind it and a young cypress beside, as in the picture, with the Zabarwan rising over the back wall
  tree('chinar', M0.u + 12, M0.v + 4, 1.05);
  tree('cypress', M0.u + 4.5, M0.v - 4, 0.32);
  {
    const [x, z] = G.F.W(M0.u, M0.v), [x1, z1] = G.F.W(M0.u + 1, M0.v);
    SELFIE_SPOT.pos = new THREE.Vector3(x, levels[top], z);
    SELFIE_SPOT.uphill = new THREE.Vector3(x1 - x, 0, z1 - z).normalize();
  }
  return G;
}

// ------------------------------------------------------------------------------------------- Shalimar Bagh

function buildShalimar(ctx) {
  const G = gardenKit(ctx, SHALIMAR);
  const { K, P, T, A, levels, rnd, slab, walk, parterre, tree, light, fountain, add } = G;
  const SK = [[-248.9, -230.6], [-97.8, -76.2], [125.3, 174.7]];
  G.terraces(); G.perimeter(); G.channel(SK, [-230]);
  const cw = SHALIMAR.channel.w / 2, WK = 5; // water half-width, walk width
  const LW = 66; // the long walks, either side of the parterres
  walk(-314, 120, A + cw + 0.45, A + cw + 0.45 + WK, K.paving, 0.14, SK);
  walk(-314, 120, A - cw - 0.45 - WK, A - cw - 0.45, K.paving, 0.14, SK);
  walk(182, 258, A + cw + 0.45, A + cw + 0.45 + WK);
  walk(182, 258, A - cw - 0.45 - WK, A - cw - 0.45);
  walk(-224, 270, A + LW - 1.8, A + LW + 1.8);
  walk(-224, 270, A - LW - 1.8, A - LW + 1.8);
  const cross = [-165, -40, 74, 206];
  for (const c of cross) G.crossWalk(c - 2, c + 2, A - LW, A + LW);
  // parterres between the channel walks and the long walks, cut by the cross walks and the features
  const bands = [[-300, -252], [-224, -167], [-163, -118], [-71, -42], [-38, 22], [27, 72], [76, 120], [182, 204], [208, 270]];
  for (const [u0, u1] of bands) {
    const k = G.tAt((u0 + u1) / 2);
    for (const s of [-1, 1]) {
      const vIn = A + s * (cw + 0.45 + WK), vOut = A + s * (LW - 1.8);
      const mid = (vIn + vOut) / 2;
      parterre(u0 + 1, u1 - 1, Math.min(vIn, mid - 1), Math.max(vIn, mid - 1) , k, { centre: false, hedge: false });
      parterre(u0 + 1, u1 - 1, Math.min(mid + 1, vOut), Math.max(mid + 1, vOut), k, { centre: true, hedge: false });
      walk(u0, u1, mid - 1, mid + 1, K.gravel, 0.06);
    }
  }
  // jets down the middle of the channel
  G.jetsAlong(-306, 255, 4.6, 1.7, (u) => (u > -252 && u < -212) || (u > -104 && u < -70) || (u > 18 && u < 30) || (u > 118 && u < 184));

  // first terrace: the tank below the Diwan-e-Aam
  G.tank(-248, -231.5, A - 10, A + 10, 0.9, [3, 4], 2.2);
  // the Diwan-e-Aam over the waterfall: masonry hall on the second terrace, the black throne at its lip
  {
    const y0 = levels[0], y1 = levels[1];
    // chini khana: rows of lamp niches in the waterfall wall
    const holes = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) holes.push(archPts(-3.3 + c * 1.1, 0.35 + r * 0.72, 0.55, 0.35 + r * 0.72 + 0.6));
    add(holedWall(8.2, y1 - y0, holes, 0.5), K.ashlar, -230.85, y0, A, Math.PI / 2, false);
    add(box(0.04, y1 - y0, 8.2), K.niche, -230.64, y0, A, 0, false);
    add(new THREE.PlaneGeometry(cw * 2, y1 - y0).rotateY(-Math.PI / 2), K.sheet, -231.4, y0 + (y1 - y0) / 2, A, 0, false);
    const s = G.sub(-223.5, y1, A);
    s.add(M(box(30, 0.7, 15), K.ashlar, 0, -0.55, 0, 0, false));
    arcadeHall(G, s, 28, 13, 4.6, 7, 3, K.plaster);
    s.add(M(box(3.4, 0.8, 3.0), K.blackMarble, 0, 0.05, 5.6)); // the throne, over the water
    kashmiriRoof(s, 28, 13, 5.05, K.brownRoof, { h1: 2.6, h2: 2.4, eave: 1.6, trim: K.deodar });
    ctx.dynamic.glow.push({ mat: K.plaster, k: 0.06 }, { mat: K.niche, k: 1.6 });
    for (const sv of [-1, 1]) light(-232, y0 + 1, A + sv * 5, '#ffc070', 0.9);
  }
  // second terrace: the Diwan-e-Khas tank and platform
  {
    G.tank(-97, -77, A - 13.5, A + 13.5, 0.8, null);
    G.ring(-97.8, -76.2, A - 14.3, A + 14.3, 5);
    const y = levels[1];
    slab(K.ashlar, -93, -81, A - 5.5, A + 5.5, y - 0.5, y + 0.9, true);
    slab(K.blackMarble, -91.5, -82.5, A - 4.5, A + 4.5, y + 0.9, y + 1.05);
    for (const [u, v] of [[-95, -11], [-95, 11], [-79, -11], [-79, 11], [-95, 0], [-79, 0], [-87, -11], [-87, 11]]) fountain(u, A + v, y + 0.12, 2.4);
    for (const s of [-1, 1]) G.tank(-114, -103, A + s * 13 - 3.2, A + s * 13 + 3.2, 0.5, [1, 1], 1.6);
  }
  // the zenana gate: two little guard pavilions either side of the cascade
  {
    const y = levels[2];
    for (const sv of [-1, 1]) {
      const s = G.sub(27.5, y, A + sv * 12.5);
      arcadeHall(G, s, 7, 7, 3.6, 2, 2, K.plaster);
      kashmiriRoof(s, 7, 7, 4.05, K.brownRoof, { h1: 1.6, h2: 1.5, eave: 0.9, trim: K.deodar });
    }
    for (const v of [A + cw + 2.9, A - cw - 2.9]) G.stairs(24, v, 4.4, levels[1], y);
    for (const v of [A + LW, A - LW]) G.stairs(24, v, 3.2, levels[1], y);
    for (const v of [A + LW, A - LW]) G.stairs(-230, v, 3.2, levels[0], levels[1]);
  }
  // the black pavilion in its tank
  {
    const y = levels[2], uc = 150;
    G.tank(126.5, 173.5, A - 23.5, A + 23.5, 1.2, null);
    walk(120, 138, A - 4.5, A + 4.5, K.paving, 0.4);
    walk(162, 182, A - 4.5, A + 4.5, K.paving, 0.4);
    slab(K.blackMarble, 137, 163, A - 13, A + 13, y - 0.4, y + 0.7, true);
    const s = G.sub(uc, y + 0.7, A);
    // three great arches a side, carried on piers faced with fluted black columns
    const C = 9.6, H = 6.2, col = fluted(0.42, H - 1.0);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const b = new THREE.Group(); b.rotation.y = r; s.add(b);
      b.add(M(holedWall(2 * C, H, arches(2 * C, 3, 0, 4.9, H - 0.7, 0.14), 0.6), K.blackMarble, 0, 0, C - 0.3));
      for (const x of [-C, -C / 3, C / 3, C]) {
        b.add(M(box(1.1, 0.5, 1.1), K.blackMarble, x, 0, C + 0.1));
        b.add(M(col, K.blackMarble, x, 0.5, C + 0.1));
        b.add(M(box(1.05, 0.5, 1.05), K.blackMarble, x, H - 0.5, C + 0.1));
      }
    }
    // the inner chamber
    arcadeHall(G, s, 9, 9, 5.0, 3, 3, K.blackMarble, { floor: null });
    s.add(M(box(2 * C + 1.6, 0.5, 2 * C + 1.6), K.blackMarble, 0, H, 0));
    const ry = kashmiriRoof(s, 2 * C + 1.2, 2 * C + 1.2, H + 0.5, K.greyRoof, { h1: 3.0, h2: 3.6, eave: 1.8, trim: K.deodar });
    s.add(M(cyl(0.12, 0.04, 1.6, 6), P.gold, 0, ry, 0, 0, false));
    // fountains all round the pavilion
    for (let i = 0; i < 36; i++) {
      const t = i / 36, per = t * 4, side = Math.floor(per), f = per - side, R = 18.5;
      const [du, dv] = [[-R + 2 * R * f, -R], [R, -R + 2 * R * f], [R - 2 * R * f, R], [-R, R - 2 * R * f]][side];
      if (Math.abs(dv) < 6 && Math.abs(du) > 15) continue; // the causeways
      fountain(uc + du, A + dv, y + 0.12, 2.6);
    }
    for (const [du, dv] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) light(uc + du, y + 4.4, A + dv, '#ffd9a0', 0.75);
  }
  // the chini khana cascade at the head of the garden, fed from a pool on a raised platform
  {
    const y = levels[2], yt = y + 2.4;
    slab(K.ashlar, 258.4, 277, A - 22, A + 22, y - 0.5, yt, true);
    const holes = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) holes.push(archPts(-4.4 + c * 1.1, 0.25 + r * 0.7, 0.55, 0.25 + r * 0.7 + 0.58));
    add(holedWall(10.6, 2.4, holes, 0.5), K.ashlar, 258.15, y, A, Math.PI / 2, false);
    add(box(0.04, 2.4, 10.6), K.niche, 258.37, y, A, 0, false);
    add(new THREE.PlaneGeometry(cw * 2, 2.4).rotateY(-Math.PI / 2), K.sheet, 257.6, y + 1.2, A, 0, false);
    slab(K.water, 262, 274, A - 6, A + 6, yt - 0.3, yt + 0.06);
    for (const s of [-1, 1]) {
      const p = G.sub(268, yt, A + s * 16);
      arcadeHall(G, p, 6, 6, 3.4, 2, 2, K.plaster);
      kashmiriRoof(p, 6, 6, 3.85, K.brownRoof, { h1: 1.4, h2: 1.4, eave: 0.8 });
      G.stairs(258.4 + 0.6, A + s * 10, 3, y, yt, false);
    }
    for (const sv of [-1, 1]) light(257, y + 0.8, A + sv * 3, '#ffb860', 0.9);
  }
  // the entrance from the Shah Nahar
  {
    const y = levels[0], s = G.sub(-314, y, A);
    s.add(M(holedWall(16, 6.4, [archPts(0, 0, 9.2, 5.2, 0.12)], 2.4), K.plaster, 0, -0.3, 0));
    kashmiriRoof(s, 16, 2.4, 6.1, K.brownRoof, { h1: 1.2, eave: 0.8, cap: false });
  }

  // chinars along the long walks and in the outer lawns; cypresses along the zenana channel
  for (let u = -220; u < 268; u += 15) for (const s of [-1, 1]) {
    if (rnd() < 0.85) tree('chinar', u + rnd() * 3, A + s * (LW + 6), 0.7 + rnd() * 0.25);
    if (rnd() < 0.7) tree('chinar', u + rnd() * 3, A + s * (LW - 6), 0.62 + rnd() * 0.22);
  }
  for (const [u0, u1] of bands) for (const s of [-1, 1]) {
    for (let u = u0 + 9; u < u1 - 6; u += 26) if (rnd() < 0.7) tree('chinar', u + rnd() * 4, A + s * (26 + rnd() * 26), 0.6 + rnd() * 0.3);
  }
  for (const [u0, u1] of [[30, 118], [186, 254]]) for (let u = u0; u <= u1; u += 7.5) for (const s of [-1, 1]) tree('cypress', u, A + s * (cw + 0.45 + WK + 1.2), 0.85 + rnd() * 0.1);
  for (let i = 0; i < 90; i++) {
    const u = -300 + rnd() * 570, side = rnd() < 0.5 ? -1 : 1, v = A + side * (LW + 12 + rnd() * 44);
    const r = G.T.find((t) => u >= t.a && u <= t.b);
    if (!r || !r.rects.some(([a, b, v0, v1]) => u > a + 4 && u < b - 4 && v > v0 + 6 && v < v1 - 6)) continue;
    tree('chinar', u, v, 0.75 + rnd() * 0.35);
  }
  for (let u = -300; u < 260; u += 26) for (const s of [-1, 1]) light(u, G.lvl(u) + 2.4, A + s * (cw + 3.0));
  return G;
}

// ------------------------------------------------------------------------------------------- Cheshme Shahi

function buildCheshme(ctx) {
  const G = gardenKit(ctx, CHESHME);
  const { K, P, T, A, levels, rnd, slab, walk, parterre, tree, light, fountain, add } = G;
  G.terraces(); G.perimeter(); G.channel([[-15.6, -7.2], [54.1, 60]]);
  const cw = CHESHME.channel.w / 2;
  // the entrance stairs climb through three flower terraces on the axis
  for (let k = 0; k < 3; k++) {
    const a = T[k].a, b = T[k].b;
    walk(a, b, A - 2.6, A + 2.6);
    for (const u of [a + 1.4, a + 3.3, a + 5.2]) for (const [v0, v1] of [[-27, A - 3.4], [A + 3.4, 15]]) G.bed(u - 0.5, u + 0.5, v0, v1, k);
    if (k > 0) G.stairs(a, A, 4.4, levels[k - 1], levels[k]);
  }
  G.stairs(-26, A, 4.4, levels[2], levels[3]);
  const road = G.gr(-52, A);
  if (levels[0] - road > 0.3) G.stairs(-47 + 0.6, A, 5.2, road, levels[0]);
  // the lower terrace: walks round the channel and the lower pool, two great parterres
  const T1 = 3, T2 = 4, T3 = 5;
  walk(-26, 12, A + cw + 0.45, A + cw + 2.8, K.paving, 0.14, [[-15.6, -7.2]]);
  walk(-26, 12, A - cw - 2.8, A - cw - 0.45, K.paving, 0.14, [[-15.6, -7.2]]);
  G.ring(-15.6, -7.2, A - 4.2, A + 4.2, 1.2);
  G.crossWalk(-26, -23, -40, 28);
  for (const s of [-1, 1]) {
    parterre(-22.6, 2.4, s < 0 ? -39 : A + cw + 3.4, s < 0 ? A - cw - 3.4 : 27, T1, { centre: true });
    G.stairs(12, A + s * 22, 3.2, levels[T1], levels[T2]);
  }
  G.tank(-15, -7.8, A - 3.6, A + 3.6, 0.6, [1, 1], 3.0);
  fountain(-20, A, levels[T1] + 0.1, 1.6); fountain(-2.5, A, levels[T1] + 0.1, 1.6);

  // the two-storey pavilion over the main terrace wall: masonry below opening onto the lower terrace,
  // a latticed timber room above at the level of the middle terrace, the water running out beneath it
  {
    const y0 = levels[T1], y1 = levels[T2], h = y1 - y0, uc = 10, d = 12, w = 13;
    const s = G.sub(uc, y0, A);
    s.add(M(holedWall(w, h, arches(w, 3, 0, 2.6, h * 0.8), 0.9), K.plaster, 0, 0, d / 2 - 0.45));
    for (const sx of [-1, 1]) s.add(M(holedWall(d - 1.8, h, arches(d - 1.8, 2, 0, 2.2, h * 0.78), 0.9), K.plaster, sx * (w / 2 - 0.45), 0, 0, Math.PI / 2));
    s.add(M(box(w, h, 0.9), K.plaster, 0, 0, -d / 2 + 0.45));
    s.add(M(box(w + 0.6, 0.45, d + 0.6), K.deodar, 0, h, 0));
    const up = new THREE.Group(); up.position.y = h + 0.45; s.add(up);
    up.add(M(box(w - 0.4, 3.4, d - 0.4), K.deodar, 0, 0, 0));
    windowBand(up, K.lattice, w - 0.35, d - 0.35, 0.6, 2.1, 2.0, 0.12);
    up.add(M(box(w + 1.8, 0.25, 1.4), K.deodar, 0, 0.9, d / 2 + 0.5, 0, false)); // balcony over the cascade
    kashmiriRoof(up, w - 0.4, d - 0.4, 3.4, K.greenRoof, { h1: 2.2, h2: 2.4, eave: 1.5, trim: K.deodar });
    ctx.dynamic.glow.push({ mat: K.lattice, k: 1.1 });
    light(uc - 7, y0 + 3, A, '#ffcf8a', 0.8);
  }
  // middle terrace: the pool, walks, flowers
  walk(12, 51, A + cw + 0.45, A + cw + 2.6, K.paving, 0.14, [[27.1, 35.4]]);
  walk(12, 51, A - cw - 2.6, A - cw - 0.45, K.paving, 0.14, [[27.1, 35.4]]);
  G.ring(27.1, 35.4, A - 3.9, A + 3.9, 1.2);
  G.crossWalk(48, 51, -40, 28);
  G.tank(27.7, 34.8, A - 3.3, A + 3.3, 0.6, [1, 1], 2.8);
  for (const s of [-1, 1]) {
    parterre(16, 46, s < 0 ? -39 : A + cw + 3.2, s < 0 ? A - cw - 3.2 : 27, T2, { centre: true });
    G.stairs(51, A + s * 16, 2.8, levels[T2], levels[T3]);
  }
  // top terrace: the spring tank and the spring house against the hill
  walk(51, 70, A + cw + 0.45, A + cw + 2.2, K.paving, 0.14, [[54.1, 60]]);
  walk(51, 70, A - cw - 2.2, A - cw - 0.45, K.paving, 0.14, [[54.1, 60]]);
  G.ring(54.1, 60, A - 3, A + 3, 1.0);
  G.tank(54.6, 59.5, A - 2.5, A + 2.5, 0.5, null);
  {
    const y = levels[T3], s = G.sub(73.5, y, A);
    s.add(M(box(8, 0.5, 13.6), K.ashlar, 0, -0.3, 0, 0, false));
    s.add(M(holedWall(12.6, 3.6, arches(12.6, 3, 0, 2.4, 3.0), 0.8), K.plaster, 0, 0, 3.1));
    for (const sx of [-1, 1]) s.add(M(box(0.8, 3.6, 6.2), K.plaster, sx * 5.9, 0, 0));
    s.add(M(box(12.6, 3.6, 0.8), K.ashlar, 0, 0, -3.1));
    s.add(M(box(3.0, 0.3, 2.2), K.water, 0, -0.2, 0.4, 0, false)); // the spring
    kashmiriRoof(s, 12.6, 7, 3.6, K.greenRoof, { h1: 1.8, h2: 1.8, eave: 1.1, trim: K.deodar });
    slab(K.wall, 77.5, 82, -32, 20, y - 0.6, y + 3.2, true);
    light(70, y + 2.8, A, '#ffcf8a', 0.7);
  }
  // chinars round the edges, a pair of cypresses either side of each pool
  for (const [u, v, sc] of [[-20, -36, 0.7], [-20, 24, 0.7], [6, -36, 0.65], [6, 24, 0.65], [20, -36, 0.6], [40, 24, 0.62], [40, -36, 0.66], [60, -28, 0.55], [62, 16, 0.55], [-44, -24, 0.5], [-44, 12, 0.5]]) tree('chinar', u, v, sc + rnd() * 0.1);
  for (const u of [-17, -6, 26, 37, 53, 62]) for (const s of [-1, 1]) tree('cypress', u, A + s * (cw + 3.6), 0.7 + rnd() * 0.1);
  for (const u of [-24, -8, 20, 44]) for (const s of [-1, 1]) light(u, G.lvl(u) + 2.2, A + s * (cw + 1.8));
  return G;
}

// ------------------------------------------------------------------------------------------- entry point

export function buildMughalGardens(ctx) {
  const { by, veg, exclusions } = ctx;
  const out = {};
  for (const [spec, fn] of [[NISHAT, buildNishat], [SHALIMAR, buildShalimar], [CHESHME, buildCheshme]]) {
    const G = fn(ctx);
    const F = G.F, O = spec.outline;
    const us = O.map((p) => p[0]), vs = O.map((p) => p[1]);
    const um = (Math.min(...us) + Math.max(...us)) / 2, vm = (Math.min(...vs) + Math.max(...vs)) / 2;
    const l = by[spec.id];
    if (l) { const [x, z] = F.W(um, spec.axis); l.x = x; l.z = z; l.labelY = G.lvl(um); l.labelH = spec.id === 'cheshmeshahi' ? 24 : 36; }
    // keep the generic houses and trees out: the outline, padded
    const poly = O.map(([u, v]) => F.W(u, v));
    exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => inPolygon(poly, x, z) || nearPolygon(poly, x, z, 8) });
    veg.keepOut = veg.keepOut || [];
    veg.keepOut.push((x, z) => inPolygon(poly, x, z) || nearPolygon(poly, x, z, 2));
    out[spec.id] = { levels: G.levels, settled: PLANS[spec.id]?.settled ?? 0 };
  }
  console.info('[mughal gardens]', JSON.stringify(out));
  return out;
}
