// University of Kashmir: the Hazratbal campus between Hazratbal Road and Nigeen, with Naseem Bagh at its north end.
//
// Sources:
//  - OpenStreetMap (ODbL, fetched 2026-11-28; see data/university.js): the campus outline (way 421078555), all 41
//    mapped buildings with their names and storeys, the campus roads and paths, Naseem Bagh (832506074), the sports
//    ground, the basketball court, the Maulana Rumi and Sir Syed gates and the central fountain.
//  - Esri World Imagery at z18 (0.49 m/px), resampled into world coordinates: the roof colour of every mapped
//    building, about forty buildings, courts and sheds OSM doesn't map, the library's podium roof (a grid of
//    pyramidal roof lights round the tower), the Convocation Complex's plan (a fan-shaped hall stepping down to the
//    west from a domed drum, inside a ring of low wings), the red 400 m athletic track on a 43° axis, the cricket
//    square, the solar rows by the Sheikh Hamza guest house and the dense chinar canopy of Naseem Bagh.
//  - Photographs: the Allama Iqbal Library's own site (the white tower of ribbon windows between solid shafts, its
//    Urdu name board and roof masts, on a two-storey podium with a blocky crenellated parapet and a salmon entrance
//    bay, a fountain on the lawn in front; the aerial view south over hedged lawns and green-roofed blocks);
//    Wikimedia Commons (the Maulana Rumi Gate: a pointed arch of dressed grey stone between two stone towers with
//    arched lanterns, iron side gates, flags along the drive; the Convocation Complex: grey-green stone panels
//    between cream pilasters under scalloped teal fascias; Naseem Bagh: big chinars with white-painted trunks standing
//    apart in open lawn, timber sheds under tin roofs; an album of 1925 (Nationaal Archief, C. Visser) for the same; the Shah-i-Hamadan institute: green timber walls, grey tin).
//  - The university and the library: founded 1948, split from Jammu in 1969, 247 acres; the library moved into
//    its present multi-storey building in 1975. Naseem Bagh: Akbar, 1586; about 700 chinars today (Wikipedia).
//
// The DEM reads Naseem Bagh 25 m above the rest of the campus and the library 15 m: that is canopy and roofs in the
// surface model, not ground. The campus is flat lakeside land, so planUniversity() levels the terrain grid under
// it before the terrain is built.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { M, box, cyl, lathe, hipRoof, taper, axisFrame, prism, archPts, archBand, holedWall, inPolygon, nearPolygon, nearLine, pyramid } from './kit.js';
import { mat, buildingMaterial } from '../materials.js';
import { U, shareUniforms } from '../../core/uniforms.js';
import { hash2, mulberry32 } from '../../core/geo.js';
import { CAMPUS, NASEEM, BUILDINGS, EXTRA, WAYS, COURTS, SOLAR, BASKET, RUMI, SIRSYED, FOUNTAIN } from '../../data/university.js';

const LEVEL = 1588.2;        // the campus ground: a little above Hazratbal's grounds (≈ 1586.4), level with the road
const FLOOR = 3.6;           // storey height of the campus blocks
const LIB = 172180715, CONV = 517005632, MOSQUE = 646472200;
const LIB_C = [96.7, -4314.7], LIB_BRG = 87.5;             // library podium centre and axis (u east, v north)
const DOME = [238, -3815.4];                               // centre of the Convocation Complex drum
const TRACK = { c: [412, -3976], brg: 43, straight: 84.39, rIn: 36.5, lanes: 8, lane: 1.22 };
const CRICKET = { c: [409, -4172], r: 62 };
const ROOF_COL = { g: '#3d6a4c', b: '#2f5a7a', r: '#7d3328', s: '#8d959a', w: '#aeb2ae' };
const WALL_COL = ['#ede4d2', '#e9dfca', '#efe8da', '#e6dcc6', '#e2dbcb'];
const xzExtra = (e) => [[e[0], -e[2]], [e[1], -e[2]], [e[1], -e[3]], [e[0], -e[3]]];

/** levels the near terrain grid under the campus and paints it as parkland (call before the terrain is built) */
export function planUniversity(terrain) {
  const g = terrain.near, cell = g.cell, PAD = 75;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of CAMPUS) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const c0 = Math.floor((x0 - PAD + g.half) / cell), c1 = Math.ceil((x1 + PAD + g.half) / cell);
  const r0 = Math.floor((z0 - PAD + g.half) / cell), r1 = Math.ceil((z1 + PAD + g.half) / cell);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (c < 0 || r < 0 || c >= g.size || r >= g.size) continue;
    const x = -g.half + c * cell, z = -g.half + r * cell;
    if (terrain.isWater(x, z)) continue;
    const i = r * g.size + c;
    if (inPolygon(CAMPUS, x, z)) { g.h[i] = LEVEL; continue; }
    // outside: only bring the canopy bumps down, easing back to the DEM
    let d = Infinity;
    for (let k = 0, j = CAMPUS.length - 1; k < CAMPUS.length; j = k++) {
      const [ax, az] = CAMPUS[j], [bx, bz] = CAMPUS[k], dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    if (d < PAD && g.h[i] > LEVEL) { const k = d / PAD, s = k * k * (3 - 2 * k); g.h[i] = LEVEL + (g.h[i] - LEVEL) * s; }
  }
  terrain.sitePaint('park', CAMPUS);
  terrain.sitePaint('lawn', CAMPUS, 0.55);
  for (const p of baghOutlines()) terrain.sitePaint('lawn', p, 0.45);
}

/** clips a polygon [[x, z], …] to the half-plane keep(p) >= 0 (Sutherland–Hodgman) */
function clip(poly, keep) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ka = keep(a), kb = keep(b);
    if (ka >= 0) out.push(a);
    if ((ka >= 0) !== (kb >= 0)) { const t = ka / (ka - kb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** Naseem Bagh as the imagery shows it: OSM's garden, and the canopy east of it out to the campus edge on the road */
function baghOutlines() {
  const east = clip(clip(CAMPUS, ([x]) => x - 380), ([, z]) => -4530 - z);
  return [NASEEM, east];
}

/**
 * Campus walls: white render over a grey stone plinth, a string course at each floor, cornice band under the eaves,
 * deeper-toned corner pilasters, and a regular grid of white-framed, mullioned windows (or continuous ribbon
 * windows), lit at night. aWin = (u from the middle of the wall, half the window run, floor-0 level, wall top);
 * aEdge = half the wall's length; aStyle = 0 plain, 1 windows, 2 ribbon, 3 ribbon lit round the clock (the
 * library's reading halls).
 */
function campusWallMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, vertexColors: true });
  m.userData.shared = true;
  shareUniforms(m, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aWin; attribute float aStyle; attribute float aEdge;
        varying vec4 vWin; varying float vStyle; varying float vEdge; varying vec3 vKW; varying vec3 vKN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWin = aWin; vStyle = aStyle; vEdge = aEdge; vKW = (modelMatrix * vec4(transformed, 1.0)).xyz; vKN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vWin; varying float vStyle; varying float vEdge; varying vec3 vKW; varying vec3 vKN;
        uniform float uWindowLit; uniform float uNight;
        float kHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float kWin; vec3 kEm;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        kWin = 0.0; kEm = vec3(0.0);
        {
          float y = vKW.y - vWin.z, top = vWin.w - vWin.z;
          float d = distance(cameraPosition, vKW);
          float far = smoothstep(380.0, 1300.0, d), nearK = 1.0 - far;
          float wall = step(abs(vKN.y), 0.4);
          vec3 render = diffuseColor.rgb;
          // corner pilasters, the cornice band under the eaves, a string course at every floor
          float corner = step(vEdge - 0.75, abs(vWin.x)) * wall;
          diffuseColor.rgb *= mix(1.0, 0.88, corner * nearK);
          float cornice = step(top - 0.6, y) * wall;
          diffuseColor.rgb = mix(diffuseColor.rgb, render * 0.8, cornice * nearK);
          float fyc = fract(y / ${FLOOR.toFixed(1)});
          float course = (1.0 - step(0.04, fyc)) * step(1.0, y) * step(y, top - 0.8) * wall;
          diffuseColor.rgb *= 1.0 - course * 0.16 * nearK;
          // grey stone plinth with coursed blocks, darker where it meets the ground
          float plinth = 1.0 - step(0.0, y);
          vec2 bc = floor(vec2(vWin.x / 0.9, y / 0.35));
          vec3 stone = vec3(0.52, 0.5, 0.46) * (0.88 + 0.22 * kHash(bc + vWin.zz));
          diffuseColor.rgb = mix(diffuseColor.rgb, stone * mix(0.75, 1.0, smoothstep(-0.7, 0.0, y)), plinth);
          if (vStyle > 0.5 && wall > 0.5) {
            float run = vWin.y, u = vWin.x + run;
            float inRun = step(0.0, u) * step(u, 2.0 * run) * step(0.0, y) * step(y, top - 1.1);
            float fl = floor(y / ${FLOOR.toFixed(1)}), fy = fract(y / ${FLOOR.toFixed(1)});
            float ribbon = step(1.5, vStyle);
            float bay = mix(3.2, 1.6, ribbon), fx = fract(u / bay);
            vec2 cell = vec2(floor(u / bay), fl);
            float y0 = mix(0.29, 0.22, ribbon), y1 = mix(0.74, 0.78, ribbon);
            float wx = mix(step(0.21, fx) * step(fx, 0.79), step(0.05, fx) * step(fx, 0.97), ribbon);
            float wy = step(y0, fy) * step(fy, y1);
            float win = wx * wy * inRun;
            // white frames, a mullion and a transom, and a pale sill under each window
            float fx2 = mix(step(0.17, fx) * step(fx, 0.83), step(0.02, fx), ribbon), fy2 = step(y0 - 0.035, fy) * step(fy, y1 + 0.035);
            float bars = mix(step(0.48, fx) * step(fx, 0.52) + step(0.6, fy) * step(fy, 0.625), step(0.95, fx), ribbon);
            bars = min(bars, 1.0) * nearK;
            float frame = clamp(fx2 * fy2 * inRun * (1.0 - win) + win * bars, 0.0, 1.0);
            float sill = step(y0 - 0.07, fy) * step(fy, y0 - 0.035) * step(0.14, fx) * step(fx, 0.86) * inRun * (1.0 - ribbon);
            win *= 1.0 - bars;
            float avg = inRun * mix(0.26, 0.5, ribbon);
            float w = mix(win, avg, far);
            // glass: dark inside, catching the sky towards the top of each pane
            float t = clamp((fy - y0) / (y1 - y0), 0.0, 1.0);
            vec3 glassC = mix(vec3(0.05, 0.065, 0.08), vec3(0.24, 0.3, 0.36), smoothstep(0.35, 1.0, t) * 0.8) * (0.85 + 0.3 * kHash(cell * 1.7));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.95, 0.93), frame * nearK);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.79, 0.76), sill * nearK);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(glassC, vec3(0.1, 0.12, 0.14), far), w * 0.92);
            float h = kHash(cell + vWin.zz * 0.37 + floor(vKW.xz * 0.02));
            float share = vStyle > 2.5 ? 0.55 : 0.04 + uWindowLit * 0.22; // offices: a few late windows; the reading halls stay lit
            float lit = step(h, share);
            vec3 warm = vStyle > 2.5 ? vec3(1.0, 0.93, 0.8) : mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.88, 0.7), kHash(cell.yx));
            kEm = mix(warm * lit * win, vec3(1.0, 0.85, 0.65) * avg * share * 0.5, far) * uNight * 0.75;
            kWin = w;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.12, kWin);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += kEm;`);
  });
  m.customProgramCacheKey = () => 'ku-wall';
  return m;
}

/** a ground material that takes the season's snow (k = how much of it stays: cleared roads less) */
function snowy(params, k = 1) {
  return mat(params, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n#ifndef SU_SNOW_PARS\n#define SU_SNOW_PARS\nuniform float uSnowCover;\n#endif')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.86, 0.9), clamp(uSnowCover, 0.0, 1.0) * ${k.toFixed(2)});`);
  });
}

/** accumulates campus walls and roofs and turns them into two self-merged meshes */
class Blocks {
  constructor() { this.w = { p: [], n: [], c: [], win: [], st: [], e: [] }; this.roofs = []; }
  /** walls round a footprint [[x, z], …] from y0 (buried) to y1, windows from `base` */
  walls(pts, y0, y1, base, color, style) {
    if (THREE.ShapeUtils.isClockWise(pts.map(([x, z]) => new THREE.Vector2(x, z)))) pts = pts.slice().reverse();
    const col = new THREE.Color(color), W = this.w;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 0.2) continue;
      const nx = dz / L, nz = -dx / L;
      const bay = style >= 2 ? 1.6 : 3.2, nb = L >= 3.6 ? Math.floor((L - (style >= 2 ? 0.8 : 1.2)) / bay) : 0;
      const run = style > 0 && nb > 0 ? (nb * bay) / 2 : -1;
      // wound anticlockwise seen from outside, so the faces aren't culled: (a0, b1, b0) and (a0, a1, b1)
      const q = [[ax, y0, az, -L / 2], [bx, y1, bz, L / 2], [bx, y0, bz, L / 2], [ax, y0, az, -L / 2], [ax, y1, az, -L / 2], [bx, y1, bz, L / 2]];
      for (const [x, y, z, u] of q) {
        W.p.push(x, y, z); W.n.push(nx, 0, nz); W.c.push(col.r, col.g, col.b);
        W.win.push(u, run, base, y1); W.st.push(run > 0 ? style : 0); W.e.push(L / 2);
      }
    }
  }
  /** a flat lid over a footprint at y */
  lid(pts, y, color) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0);
    this.roof(g, color, y);
  }
  roof(geo, color, base) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, c = new THREE.Color(color), ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    g.setAttribute('aBase', new THREE.BufferAttribute(new Float32Array(n).fill(base), 1));
    this.roofs.push(g);
  }
  build(group) {
    const W = this.w, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(W.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(W.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(W.c, 3));
    g.setAttribute('aWin', new THREE.Float32BufferAttribute(W.win, 4));
    g.setAttribute('aStyle', new THREE.Float32BufferAttribute(W.st, 1));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(W.e, 1));
    g.computeBoundingSphere();
    const walls = new THREE.Mesh(g, campusWallMaterial());
    const rg = BufferGeometryUtils.mergeGeometries(this.roofs, false);
    rg.computeBoundingSphere();
    const roofs = new THREE.Mesh(rg, buildingMaterial(U, { roof: true }));
    for (const m of [walls, roofs]) { m.castShadow = m.receiveShadow = true; m.userData.dynamic = true; group.add(m); } // keep our attributes: no mergeStatic
    return { walls, roofs };
  }
}

/** covers a footprint with a few overlapping rectangles (wings) along its main axis, for hipped roofs */
function wings(pts) {
  let best = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az);
    if (L > best) { best = L; ang = Math.atan2(bz - az, bx - ax); }
  }
  const c = Math.cos(ang), s = Math.sin(ang);
  const loc = pts.map(([x, z]) => [x * c + z * s, -x * s + z * c]);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of loc) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const R = 1, nu = Math.max(1, Math.round((u1 - u0) / R)), nv = Math.max(1, Math.round((v1 - v0) / R));
  const ru = (u1 - u0) / nu, rv = (v1 - v0) / nv;
  const inside = new Uint8Array(nu * nv), covered = new Uint8Array(nu * nv);
  let total = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (inPolygon(loc, u0 + (i + 0.5) * ru, v0 + (j + 0.5) * rv)) { inside[j * nu + i] = 1; total++; }
  const rects = [];
  let left = total;
  for (let guard = 0; guard < 12 && left > total * 0.06; guard++) {
    // largest rectangle of inside, uncovered cells (histogram method)
    const hgt = new Int32Array(nu);
    let bestA = 0, bR = null;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) hgt[i] = inside[j * nu + i] && !covered[j * nu + i] ? hgt[i] + 1 : 0;
      const st = [];
      for (let i = 0; i <= nu; i++) {
        const h = i < nu ? hgt[i] : 0;
        let start = i;
        while (st.length && st[st.length - 1][1] >= h) {
          const [si, sh] = st.pop();
          const a = sh * (i - si);
          if (a > bestA) { bestA = a; bR = { i0: si, i1: i - 1, j0: j - sh + 1, j1: j }; }
          start = si;
        }
        st.push([start, h]);
      }
    }
    if (!bR || bestA * ru * rv < 14) break;
    // let the wing run on over cells other wings already cover, so the roofs meet
    const full = (i0, i1, j0, j1) => { if (i0 < 0 || j0 < 0 || i1 >= nu || j1 >= nv) return false; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!inside[j * nu + i]) return false; return true; };
    let grew = true;
    while (grew) {
      grew = false;
      if (full(bR.i0 - 1, bR.i0 - 1, bR.j0, bR.j1)) { bR.i0--; grew = true; }
      if (full(bR.i1 + 1, bR.i1 + 1, bR.j0, bR.j1)) { bR.i1++; grew = true; }
      if (full(bR.i0, bR.i1, bR.j0 - 1, bR.j0 - 1)) { bR.j0--; grew = true; }
      if (full(bR.i0, bR.i1, bR.j1 + 1, bR.j1 + 1)) { bR.j1++; grew = true; }
    }
    for (let j = bR.j0; j <= bR.j1; j++) for (let i = bR.i0; i <= bR.i1; i++) { if (!covered[j * nu + i]) left--; covered[j * nu + i] = 1; }
    const cu = u0 + ((bR.i0 + bR.i1 + 1) / 2) * ru, cv = v0 + ((bR.j0 + bR.j1 + 1) / 2) * rv;
    rects.push({ x: cu * c - cv * s, z: cu * s + cv * c, w: (bR.i1 - bR.i0 + 1) * ru, d: (bR.j1 - bR.j0 + 1) * rv, ang });
  }
  return rects;
}

export function buildUniversity({ P, group, hAt, veg, lights, dynamic, exclusions, by }) {
  const root = new THREE.Group();
  root.name = 'university';
  group.add(root);
  const B = new Blocks();
  const gy = (x, z) => hAt(x, z);
  const footprints = []; // every building outline, to keep trees and lamps off them

  // ------------------------------------------------ materials
  const stoneKU = mat({ color: '#9c9d96', roughness: 0.9, detail: 'stone' });          // the grey dressed stone of the gates
  const stoneGreen = mat({ color: '#5e6a5f', roughness: 0.9, detail: 'stone' });       // Convocation Complex cladding
  const cream = mat({ color: '#e6dcc4', roughness: 0.8 });
  const teal = mat({ color: '#2f7c86', roughness: 0.55 });
  const white = mat({ color: '#eeece6', roughness: 0.75 });
  const whiteGlow = mat({ color: '#eeece6', roughness: 0.75, emissive: '#fff2dc', emissiveIntensity: 0 });
  const salmon = mat({ color: '#e08a68', roughness: 0.8 });
  const glass = mat({ color: '#1d2a33', roughness: 0.15, metalness: 0.4, emissive: '#ffd9a0', emissiveIntensity: 0 });
  const iron = mat({ color: '#3a4550', roughness: 0.5, metalness: 0.6 });
  const asphalt = snowy({ color: '#66605a', roughness: 0.95 }, 0.45);
  const paving = snowy({ color: '#a9a294', roughness: 0.85, detail: 'paving' }, 0.6);
  const redTrack = snowy({ color: '#b5574a', roughness: 0.9 }, 0.95);
  const lineWhite = mat({ color: '#f1f0ea', roughness: 0.8 });
  const snowLine = snowy({ color: '#f1f0ea', roughness: 0.8 }, 1);
  const pitchLawn = snowy({ color: '#4d7d2f', roughness: 0.95, detail: 'turf' }, 1);
  const clay = snowy({ color: '#b49a72', roughness: 0.95 }, 1);
  const courtBlue = snowy({ color: '#2f6f9a', roughness: 0.8 }, 0.9);
  const courtGreen = snowy({ color: '#3f7a57', roughness: 0.8 }, 0.9);
  const solar = mat({ color: '#1d2b44', roughness: 0.25, metalness: 0.5 });
  const trunkPaint = mat({ color: '#e9e7e0', roughness: 0.9 });
  const redPave = snowy({ color: '#a4584a', roughness: 0.9, detail: 'paving' }, 0.6);
  const flagCols = ['#c8332b', '#1f7a43', '#2f63b0', '#e0a02a', '#1aa3a8', '#7a3fa0'].map((c) => mat({ color: c, roughness: 0.9, side: THREE.DoubleSide }));
  dynamic.glow.push({ mat: whiteGlow, k: 0.1 }, { mat: glass, k: 0.45 });

  // ------------------------------------------------ the campus blocks (OSM footprints + the imagery's extras)
  const blockList = BUILDINGS.map((b) => ({ ...b, pts: b.p }));
  EXTRA.forEach((e, i) => blockList.push({ id: -1 - i, n: '', lv: e[5], roof: e[4], pts: xzExtra(e), kind: e[6] || '' }));
  const storeys = (b) => {
    if (b.lv) return b.lv;
    if (/hostel/i.test(b.n)) return 3;
    if (/Social Sciences|Botany|Admin and VC|Gandhi|Earth Science|Business/i.test(b.n)) return 3;
    if (/Provost|Health|Proctor|photo|post office|Psychology|Career/i.test(b.n)) return 1;
    return 2;
  };
  let wallIdx = 0;
  // an entrance porch in the middle of the long wall that faces the nearest road: two square piers, a slab,
  // a little hipped roof, the door and a step
  const porchWhite = mat({ color: '#eee9dd', roughness: 0.8 }), door = mat({ color: '#4a3424', roughness: 0.6, detail: 'wood' });
  function porch(pts, base, tint) {
    let maxL = 0;
    for (let i = 0; i < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length]; maxL = Math.max(maxL, Math.hypot(bx - ax, bz - az)); }
    if (maxL < 18) return;
    const ccw = !THREE.ShapeUtils.isClockWise(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    let best = null;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az);
      if (L < maxL * 0.7) continue;
      let nx = (bz - az) / L, nz = -(bx - ax) / L; if (!ccw) { nx = -nx; nz = -nz; }
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, px = mx + nx * 8, pz = mz + nz * 8;
      if (footprints.some((f) => f !== pts && inPolygon(f, px, pz))) continue;
      let dd = Infinity;
      for (const w of WAYS) if (w.k === 'r') for (let k = 0; k + 1 < w.p.length; k++) {
        const [cx, cz] = w.p[k], [ex, ez] = w.p[k + 1], dx = ex - cx, dz = ez - cz;
        const t = Math.max(0, Math.min(1, ((px - cx) * dx + (pz - cz) * dz) / (dx * dx + dz * dz || 1)));
        dd = Math.min(dd, Math.hypot(px - cx - dx * t, pz - cz - dz * t));
      }
      if (!best || dd < best.dd) best = { dd, mx, mz, nx, nz, ang: Math.atan2(bz - az, bx - ax) };
    }
    if (!best) return;
    const { mx, mz, nx, nz, ang } = best, ry = -ang, at = (o) => [mx + nx * o, mz + nz * o];
    const H = FLOOR + 0.2;
    for (const s of [-1, 1]) {
      const [x, z] = at(3.1), ex = Math.cos(ang) * 2.7 * s, ez = Math.sin(ang) * 2.7 * s;
      root.add(M(box(0.55, H, 0.55), porchWhite, x + ex, base - 0.7, z + ez, ry));
    }
    { const [x, z] = at(1.75); root.add(M(box(6.6, 0.4, 3.9), porchWhite, x, base + H - 0.7, z, ry)); }
    { const [x, z] = at(1.9); const g = hipRoof(7.4, 4.6, 1.4).rotateY(-ang).translate(x, base + H - 0.3, z); B.roof(g, tint, base + H - 0.3); }
    { const [x, z] = at(0.06); root.add(M(box(1.8, 2.5, 0.12), door, x, base - 0.05, z, ry, false)); }
    { const [x, z] = at(4.0); root.add(M(box(4.2, 0.7, 1.1), P.stone, x, base - 1.0, z, ry, false)); }
  }
  for (const b of blockList) footprints.push(b.pts);
  for (const b of blockList) {
    const pts = b.pts;
    if (b.id === CONV) continue; // modelled below
    let ground = Infinity;
    for (const [x, z] of pts) ground = Math.min(ground, gy(x, z));
    const fl = b.id === LIB ? 2 : storeys(b);
    const shed = b.kind === 'shed';
    const base = ground + (shed ? 0.5 : 0.7);
    const top = base + fl * (b.id === MOSQUE ? 5.2 : FLOOR) + (shed ? 0.1 : 0.5);
    const wc = shed ? '#456c4c' : b.id === LIB ? '#efe9dc' : WALL_COL[Math.floor(hash2(pts[0][0], pts[0][1]) * WALL_COL.length)];
    B.walls(pts, ground - 1.2, top, base, wc, 1);
    wallIdx++;
    if (b.id === LIB) continue; // the podium roof and tower are modelled below
    const rc = ROOF_COL[b.roof] || ROOF_COL.g;
    const tint = new THREE.Color(rc).multiplyScalar(0.92 + hash2(pts[0][1], pts[0][0]) * 0.16);
    B.lid(pts, top, tint);
    if (b.kind === 'court') { // a range round a small court: four pitched wings
      const [x0, x1, n0, n1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), -Math.max(...pts.map((p) => p[1])), -Math.min(...pts.map((p) => p[1]))];
      for (const [cx, cz, w, d] of [[(x0 + x1) / 2, -n1 + 6, x1 - x0, 12], [(x0 + x1) / 2, -n0 - 6, x1 - x0, 12], [x0 + 6, -(n0 + n1) / 2, 12, n1 - n0], [x1 - 6, -(n0 + n1) / 2, 12, n1 - n0]]) {
        const g = hipRoof(w + 1.2, d + 1.2, 3.2).translate(cx, top, cz);
        B.roof(g, tint, top);
      }
      continue;
    }
    if (b.id > 0 && b.id !== MOSQUE && fl >= 2) porch(pts, base, tint);
    for (const r of wings(pts)) {
      const span = Math.min(r.w, r.d);
      if (span < 3.5) continue;
      const rh = Math.min(6.5, span * (shed ? 0.3 : 0.27));
      const g = hipRoof(r.w + 1.3, r.d + 1.3, rh).rotateY(-r.ang).translate(r.x, top, r.z);
      B.roof(g, tint, top);
      if (b.id === MOSQUE) { // the university mosque: a lantern and finial on its pyramidal roof
        const y = top + rh;
        root.add(M(box(3.2, 2.2, 3.2), white, r.x, y - 0.4, r.z, -r.ang));
        root.add(M(pyramid(4.4, 2.2), P.tinGreen, r.x, y + 1.8, r.z, -r.ang));
        root.add(M(cyl(0.12, 0.05, 2.6, 8), P.gold, r.x, y + 4.0, r.z, 0, false));
        root.add(M(new THREE.SphereGeometry(0.32, 12, 8), P.gold, r.x, y + 4.6, r.z, 0, false));
      }
    }
  }

  // ------------------------------------------------ Allama Iqbal Library: the podium roof and the tower
  {
    const F = axisFrame(LIB_C[0], LIB_C[1], LIB_BRG);
    const lib = BUILDINGS.find((b) => b.id === LIB);
    let ground = Infinity;
    for (const [x, z] of lib.p) ground = Math.min(ground, gy(x, z));
    const base = ground + 0.7, Yp = base + 2 * FLOOR + 0.5; // podium roof
    const g0 = F.group(0);
    root.add(g0);
    const add = (geo, m, u, y, v, ry = 0, cast = true) => { const o = M(geo, m, u, y, -v, ry, cast); g0.add(o); return o; };
    const U0 = -26.9, U1 = 26.9, V0 = -26.2, V1 = 26.2;
    // the podium's flat roof deck and its blocky crenellated parapet
    add(box(U1 - U0, 0.3, V1 - V0), white, 0, Yp - 0.3, 0, 0, false);
    for (const [len, uu, vv, ry] of [[U1 - U0, 0, V0, 0], [U1 - U0, 0, V1, 0], [V1 - V0, U0, 0, Math.PI / 2], [V1 - V0, U1, 0, Math.PI / 2]]) {
      add(box(len + 0.6, 0.6, 0.6), whiteGlow, uu, Yp, vv, ry);
      const n = Math.round(len / 2.8);
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (i + 0.5) * (len / n);
        const [pu, pv] = ry ? [uu, t] : [t, vv];
        add(box(1.5, 1.1, 0.7), whiteGlow, pu, Yp + 0.6, pv, ry, false);
      }
    }
    // the tower: a ribbon-windowed block between a broad solid shaft (west) and a taller narrow one (east)
    const T = { u0: -11, u1: 13, v0: -5, v1: 21 }, Ht = 7 * 3.35, Yt = Yp + Ht;
    // pyramidal roof lights on the podium deck, a 6 × 8 grid less the cells under the tower
    for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) {
      const u = U0 + 3.6 + i * ((U1 - U0 - 7.2) / 5), v = V0 + 3.4 + j * ((V1 - V0 - 6.8) / 7);
      if (u > T.u0 - 3 && u < T.u1 + 3 && v > T.v0 - 3 && v < T.v1 + 3) continue;
      if (u > 5 && u < 17 && v < -18) continue; // the entrance bay
      add(box(4.2, 0.5, 4.2), white, u, Yp, v, 0, false);
      add(pyramid(4.0, 1.7), cream, u, Yp + 0.5, v);
      add(box(2.6, 0.9, 0.08), glass, u, Yp + 0.62, v + 1.25, 0, false); // the glazed north face of each light
    }
    const tw = (u0, u1, v0, v1, y0, y1, style) => {
      const pts = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => F.W(u, v));
      B.walls(pts, y0, y1, y0 + 0.4, '#efe9dc', style);
      B.lid(pts, y1, '#c9cbc7');
    };
    tw(-5, 9, T.v0, T.v1, Yp - 0.3, Yt, 3);           // the reading-hall block: ribbon windows, lit round the clock
    tw(T.u0, -5, T.v0 + 0.5, T.v1 - 0.5, Yp - 0.3, Yt + 0.6, 0); // west shaft
    tw(9, T.u1, T.v0 + 1.5, T.v1 - 1.5, Yp - 0.3, Yt + 3.4, 0);   // east shaft
    tw(-10, -6.5, 6, 12, Yt + 0.6, Yt + 3.2, 0);          // penthouse
    add(box(14.6, 0.5, T.v1 - T.v0 + 0.6), white, 2, Yt, (T.v0 + T.v1) / 2, 0, false); // roof edge band
    // the Urdu name board high on the south face
    {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
      const c2 = cv.getContext('2d');
      c2.fillStyle = '#1d4f8f'; c2.fillRect(0, 0, 1024, 128);
      c2.fillStyle = '#ffffff'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.font = 'bold 74px "Noto Nastaliq Urdu", "Geeza Pro", "Noto Naskh Arabic", "Arial", sans-serif';
      c2.direction = 'rtl';
      c2.fillText('علامہ اقبال لائبریری', 512, 66);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const sm = mat({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 });
      dynamic.glow.push({ mat: sm, k: 0.5 });
      add(new THREE.PlaneGeometry(10.5, 1.3).translate(0, 0.65, 0), sm, 2, Yt - 2.0, T.v0 - 0.08, 0, false);
    }
    // masts on the roof: a red-and-white lattice tower and a grey antenna
    {
      const red = mat({ color: '#c0392b', roughness: 0.6 }), gry = mat({ color: '#8a8f93', roughness: 0.5, metalness: 0.5 });
      const lattice = (u, v, y0, h, w0, cols) => {
        const n = Math.round(h / 1.5);
        for (let k = 0; k < n; k++) {
          const t = k / n, w = w0 * (1 - t * 0.6), y = y0 + k * 1.5;
          for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(box(0.09, 1.5, 0.09), cols[k % cols.length], u + (a * w) / 2, y, v + (b * w) / 2, 0, false);
          add(box(w, 0.07, 0.07), cols[k % cols.length], u, y + 0.75, v - w / 2, 0, false);
          add(box(w, 0.07, 0.07), cols[k % cols.length], u, y + 0.75, v + w / 2, 0, false);
        }
      };
      lattice(11, 8, Yt + 3.4, 11, 1.6, [red, white]);
      lattice(2, 14, Yt, 8, 1.0, [gry]);
      add(cyl(0.6, 0.6, 0.2, 12), gry, 2, Yt + 6, 14.6, 0, false);
    }
    // the salmon entrance bay on the south front, the red walk out to the road, and the lamps along it
    add(box(10, Yp - base + 0.4, 3.2), salmon, 11, base - 0.6, V0 - 1.4);
    add(box(10.8, 0.4, 4.0), white, 11, Yp - 0.1, V0 - 1.6, 0, false);
    add(box(4.2, 3.0, 0.1), glass, 11, base, V0 - 3.05, 0, false);
    {
      const [x1, z1] = F.W(11, V0 - 3), [x2, z2] = F.W(11, -112);
      const len = Math.hypot(x2 - x1, z2 - z1), ry = -Math.atan2(z2 - z1, x2 - x1);
      root.add(M(box(len, 0.15, 6), redPave, (x1 + x2) / 2, gy((x1 + x2) / 2, (z1 + z2) / 2) + 0.02, (z1 + z2) / 2, ry, false));
      for (let v = V0 - 10; v > -110; v -= 14) for (const s of [-1, 1]) {
        const [lx, lz] = F.W(11 + s * 4.2, v), y = gy(lx, lz);
        root.add(M(cyl(0.07, 0.06, 3.6, 6), iron, lx, y, lz, 0, false));
        root.add(M(new THREE.SphereGeometry(0.22, 8, 6), P.lamp, lx, y + 3.7, lz, 0, false));
        lights.add(lx, y + 3.7, lz, '#fff0d0', 0.55, 0);
      }
    }
    // the reading halls glow all night
    for (const [u, v] of [[2, T.v0 - 1], [2, T.v1 + 1]]) { const [x, z] = F.W(u, v); lights.add(x, Yp + Ht * 0.55, z, '#fff3dc', 0.6, 0); }
    if (by.university) { by.university.labelY = Yt + 3; by.university.labelH = 8; }
  }

  // ------------------------------------------------ Convocation Complex: domed drum, stepped fan hall, ring of wings
  {
    const conv = BUILDINGS.find((b) => b.id === CONV).p;
    let ground = Infinity;
    for (const [x, z] of conv) ground = Math.min(ground, gy(x, z));
    const Y = ground + 0.3;
    const g0 = new THREE.Group(); g0.position.set(DOME[0], Y, DOME[1]); root.add(g0);
    const loc = conv.map(([x, z]) => [x - DOME[0], z - DOME[1]]);
    const Hr = 8.2;
    // the ring of low wings on the OSM outline: grey-green stone between cream pilasters
    const outline = loc.map(([x, z]) => [x, -z]);
    g0.add(M(prism(outline, -1.5, Hr), stoneGreen, 0, 0, 0));
    g0.add(M(prism(outline.map(([u, v]) => [u * 1.004, v * 1.004]), Hr, Hr + 0.35), cream, 0, 0, 0, 0, false));
    const ring = [...loc, loc[0]];
    const scallops = (pts, y, r = 0.42) => {
      const disc = new THREE.CircleGeometry(r, 8, Math.PI, Math.PI); // lower half-disc
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az);
        if (L < 0.5) continue;
        const ry = -Math.atan2(bz - az, bx - ax), nx = (bz - az) / L, nz = -(bx - ax) / L;
        for (let t = r; t < L - r * 0.5; t += r * 2.05) {
          const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
          for (const s of [1, -1]) { const m = M(disc, teal, x + nx * 0.08 * s, y, z + nz * 0.08 * s, ry, false); if (s < 0) m.rotation.y += Math.PI; g0.add(m); }
        }
        // the fascia board the scallops hang from
        g0.add(M(box(L, 0.55, 0.3), teal, (ax + bx) / 2, y, (az + bz) / 2, ry, false));
      }
    };
    // orient the outline anticlockwise so the pilasters and glazing sit just outside the wall
    const ccw = !THREE.ShapeUtils.isClockWise(ring.map(([x, z]) => new THREE.Vector2(x, z)));
    for (let k = 0; k + 1 < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[k + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 1) continue;
      const ry = -Math.atan2(bz - az, bx - ax);
      let nx = (bz - az) / L, nz = -(bx - ax) / L; if (!ccw) { nx = -nx; nz = -nz; }
      const n = Math.max(1, Math.round(L / 6.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t + nx * 0.25, z = az + (bz - az) * t + nz * 0.25;
        g0.add(M(box(1.1, Hr, 0.6), cream, x, 0, z, ry));
      }
      // a band of dark glazing under the fascia, and a glazed lower storey on alternate panels
      g0.add(M(box(L - 0.6, 1.3, 0.12), glass, (ax + bx) / 2 + nx * 0.1, Hr - 2.4, (az + bz) / 2 + nz * 0.1, ry, false));
      if (k % 2 === 0) g0.add(M(box(L * 0.55, 2.8, 0.12), glass, (ax + bx) / 2 + nx * 0.1, 0.2, (az + bz) / 2 + nz * 0.1, ry, false));
    }
    scallops(ring, Hr - 0.1);
    // the fan-shaped hall: three stepped tiers opening west, the axis 8° north of west
    const AX = (172 * Math.PI) / 180, HALF = (47 * Math.PI) / 180;
    const sector = (r0, r1, a0, a1) => {
      const pts = [], N = 18;
      for (let i = 0; i <= N; i++) { const a = a0 + ((a1 - a0) * i) / N; pts.push([Math.cos(a) * r1, Math.sin(a) * r1]); }
      for (let i = N; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / N; pts.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
      return pts; // [east, north]
    };
    const tiers = [[10, 24, 16.5], [24, 35, 14], [35, 46, 11.4]];
    for (const [r0, r1, h] of tiers) {
      const s = sector(r0, r1, AX - HALF, AX + HALF);
      g0.add(M(prism(s, Hr - 0.5, h), cream, 0, 0, 0));
      g0.add(M(prism(s.map(([u, v]) => [u * 1.002, v * 1.002]), h, h + 0.3), white, 0, 0, 0, 0, false));
      // the outer arc of each tier carries a scalloped fascia and a glazed clerestory
      const arc = [];
      for (let i = 0; i <= 18; i++) { const a = AX - HALF + (2 * HALF * i) / 18; arc.push([Math.cos(a) * r1, -Math.sin(a) * r1]); }
      scallops(arc, h - 0.1, 0.36);
      for (let i = 0; i < 18; i++) {
        const [ax, az] = arc[i], [bx, bz] = arc[i + 1];
        g0.add(M(box(Math.hypot(bx - ax, bz - az) * 0.8, 1.1, 0.1), glass, (ax + bx) / 2 * 1.003, h - 2.2, (az + bz) / 2 * 1.003, -Math.atan2(bz - az, bx - ax), false));
      }
    }
    // the drum and its low dome at the east end
    g0.add(M(cyl(12.5, 12.5, 12, 40), cream, 0, -0.5, 0));
    g0.add(M(cyl(12.9, 12.9, 0.6, 40), white, 0, 11.4, 0, 0, false));
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; g0.add(M(box(1.0, 8, 0.5), stoneGreen, Math.cos(a) * 12.5, 0.4, Math.sin(a) * 12.5, Math.PI / 2 - a, false)); }
    const dr = []; for (let k = 0; k <= 40; k++) { const a = (k / 40) * Math.PI * 2; dr.push([Math.cos(a) * 12.95, Math.sin(a) * 12.95]); }
    scallops(dr, 11.1, 0.4);
    const prof = []; for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI * 0.5; prof.push([12.4 * Math.cos(t), 6.2 * Math.sin(t)]); }
    g0.add(M(lathe(prof, 40), whiteGlow, 0, 12, 0));
    // the west foyer: a square pavilion with a pyramidal roof and a little lantern kiosk on top
    {
      const fx = Math.cos(AX) * 50, fz = -Math.sin(AX) * 50, ry = -Math.PI / 2 + (AX - Math.PI);
      const f = new THREE.Group(); f.position.set(fx, 0, fz); f.rotation.y = ry; g0.add(f);
      f.add(M(box(20, 10, 15), cream, 0, -0.5, 0));
      f.add(M(box(16, 6.5, 0.15), glass, 0, 1, 7.55, 0, false));
      f.add(M(box(21, 0.5, 16), white, 0, 9.5, 0, 0, false));
      f.add(M(taper(21.5, 16.5, 7, 5, 4.2), P.tinSilver, 0, 10, 0));
      f.add(M(box(4.6, 2.6, 4.6), white, 0, 14.2, 0));
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) f.add(M(box(0.35, 2.4, 0.35), cream, a * 2.1, 16.8, b * 2.1, 0, false));
      f.add(M(pyramid(5.6, 2.6), teal, 0, 19.2, 0));
    }
    // floodlights
    for (let k = 0; k < 6; k++) { const a = AX - HALF + (k / 5) * 2 * HALF; lights.add(DOME[0] + Math.cos(a) * 64, Y + 0.5, DOME[1] - Math.sin(a) * 64, '#fff1d8', 0.9, 0); }
  }

  // ------------------------------------------------ the gates
  const gateTower = (g, u, v, h, m) => { // square stone tower with an arched lantern storey and a pyramid cap
    g.add(M(box(2.3, h, 2.3), m, u, 0, -v));
    g.add(M(box(2.6, 0.3, 2.6), m, u, h, -v, 0, false));
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group(); f.position.set(u, 0, -v); f.rotation.y = (k * Math.PI) / 2; g.add(f);
      f.add(M(holedWall(2.3, 2.2, [archPts(0, 0.2, 1.0, 1.9, 0.16)], 0.3), m, 0, h + 0.3, 1.0, 0, false));
    }
    g.add(M(box(2.7, 0.3, 2.7), m, u, h + 2.5, -v, 0, false));
    g.add(M(pyramid(2.4, 1.2), m, u, h + 2.8, -v));
    g.add(M(cyl(0.05, 0.03, 0.9, 6), iron, u, h + 4.0, -v, 0, false));
  };
  const ironGate = (g, u, va, vb, h, open) => { // a leaf of vertical bars with rails, hinged at va; open = swing angle
    const leaf = new THREE.Group(), L = Math.abs(vb - va), dir = Math.sign(vb - va); leaf.position.set(u, 0, -va); leaf.rotation.y = open; g.add(leaf);
    for (let t = 0.1; t < L; t += 0.16) leaf.add(M(box(0.04, h, 0.04), iron, 0, 0, -dir * t, 0, false));
    for (const y of [0.15, h * 0.45, h - 0.05]) leaf.add(M(box(0.06, 0.06, L), iron, 0, y, (-dir * L) / 2, 0, false));
  };
  {
    // Maulana Rumi Gate on Hazratbal Road: the pointed stone arch over the drive, towers either side, iron gates
    const F = axisFrame(RUMI[0], RUMI[1], 84);
    const Y = gy(RUMI[0], RUMI[1]);
    const g = F.group(Y); root.add(g);
    const arch = M(archBand(12.8, 9.4, 10.4, 8.0, 1.1), stoneKU, 0, 0, 0, Math.PI / 2);
    g.add(arch);
    for (const s of [-1, 1]) {
      g.add(M(box(1.2, 0.5, 1.6), stoneKU, 0, -0.2, -s * 5.8, 0, false)); // footings
      gateTower(g, 0, s * 10.4, 3.7, stoneKU);
      // the pedestrian gate between arch and tower, with its own pointed iron head
      ironGate(g, 0.2, s * 6.7, s * 9.1, 2.7, 0);
      g.add(M(archBand(2.6, 4.0, 2.4, 3.85, 0.08), iron, 0.2, 0, -s * 7.9, Math.PI / 2, false));
      // the main leaves, swung half open into the campus
      ironGate(g, 0, s * 5.1, s * 0.2, 3.3, -s * 1.1);
      // the boundary railing on a low wall along Hazratbal Road
      const az = s * 11.7, L = 45;
      g.add(M(box(0.5, 0.7, L), stoneKU, -0.3, -0.2, -(az + (s * L) / 2), 0, false));
      for (let t = 0; t < L; t += 2.5) g.add(M(box(0.06, 1.6, 0.06), iron, -0.3, 0.5, -(az + s * t), 0, false));
      g.add(M(box(0.06, 0.06, L), iron, -0.3, 2.0, -(az + (s * L) / 2), 0, false));
      // black-and-white kerbs at the gate mouth
      for (let k = 0; k < 10; k++) g.add(M(box(0.5, 0.25, 0.35), k % 2 ? P.black : lineWhite, 2 + k * 0.5, 0, -s * 4.4, 0, false));
      { const [lx, lz] = F.W(0.5, s * 10.4); lights.add(lx, Y + 5.2, lz, '#ffe9c4', 0.8, 0); }
    }
    // the guard booth and the flags along the drive
    g.add(M(box(3, 2.8, 3), white, -8, 0, -8));
    g.add(M(pyramid(4.2, 1.6), P.tinGreen, -8, 2.8, -8));
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
      const u = -12 - k * 7, v = s * 6.8, fm = flagCols[(k * 2 + (s > 0 ? 0 : 1)) % flagCols.length];
      g.add(M(cyl(0.05, 0.04, 6, 6), P.tinSilver, u, 0, -v, 0, false));
      g.add(M(box(1.6, 1.0, 0.03), fm, u - 0.82, 4.8, -v, 0, false));
    }
  }
  {
    // Sir Syed Gate at the south end of University Main Road: stone piers and iron gates
    const F = axisFrame(SIRSYED[0], SIRSYED[1], 2);
    const Y = gy(SIRSYED[0], SIRSYED[1]);
    const g = F.group(Y); root.add(g);
    for (const s of [-1, 1]) {
      gateTower(g, 0, s * 5.6, 4.6, stoneKU);
      ironGate(g, 0, s * 4.4, s * 0.1, 2.6, s * 0.5);
      g.add(M(box(0.5, 0.7, 28), stoneKU, 0, -0.2, -(s * 6.8 + s * 14), 0, false));
    }
  }

  // ------------------------------------------------ roads and paths, with lamps along the roads
  {
    const ribbon = (pts, w, y, m) => {
      const pos = [];
      const N = pts.length;
      const off = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        return [-dz / L, dx / L];
      });
      for (let i = 0; i + 1 < N; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], oa = off[i], ob = off[i + 1];
        const ya = gy(ax, az) + y, yb = gy(bx, bz) + y, h = w / 2;
        const A = [ax + oa[0] * h, ya, az + oa[1] * h], A2 = [ax - oa[0] * h, ya, az - oa[1] * h];
        const Bp = [bx + ob[0] * h, yb, bz + ob[1] * h], B2 = [bx - ob[0] * h, yb, bz - ob[1] * h];
        pos.push(...A, ...B2, ...Bp, ...A, ...A2, ...B2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      // make every triangle face up
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 9) if (n[i + 1] < 0) { for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } }
      g.computeVertexNormals();
      const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = false;
      root.add(o);
    };
    let lampD = 0;
    for (const w of WAYS) {
      const road = w.k === 'r', main = /University Main Road/i.test(w.n);
      ribbon(w.p, road ? (main ? 7 : 4.5) : 2.4, road ? 0.06 : 0.09, road ? asphalt : paving);
      if (!road) continue;
      for (let i = 0; i + 1 < w.p.length; i++) {
        const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], L = Math.hypot(bx - ax, bz - az);
        for (let t = (34 - lampD % 34); t < L; t += 34) {
          const nx = -(bz - az) / L, nz = (bx - ax) / L, side = Math.floor((lampD + t) / 34) % 2 ? 1 : -1;
          const x = ax + ((bx - ax) * t) / L + nx * (main ? 5 : 4) * side, z = az + ((bz - az) * t) / L + nz * (main ? 5 : 4) * side;
          if (footprints.some((f) => inPolygon(f, x, z))) continue;
          const y = gy(x, z);
          root.add(M(cyl(0.09, 0.07, 5.2, 6), P.tinSilver, x, y, z, 0, false));
          root.add(M(box(0.9, 0.18, 0.3), P.tinSilver, x, y + 5.1, z, -Math.atan2(nz, nx), false));
          lights.add(x, y + 5.0, z, '#ffdba8', 0.7, 0);
        }
        lampD += L;
      }
    }
  }

  // ------------------------------------------------ the sports grounds
  {
    // the athletic track: a standard 400 m oval of red synthetic, eight lanes, a football pitch in the middle
    const F = axisFrame(TRACK.c[0], TRACK.c[1], TRACK.brg);
    const Y = gy(TRACK.c[0], TRACK.c[1]);
    const g = F.group(Y); root.add(g);
    const S = TRACK.straight / 2;
    const stadium = (r, N = 24) => {
      const pts = [];
      for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + (Math.PI * i) / N; pts.push([S + Math.cos(a) * r, Math.sin(a) * r]); }
      for (let i = 0; i <= N; i++) { const a = Math.PI / 2 + (Math.PI * i) / N; pts.push([-S + Math.cos(a) * r, Math.sin(a) * r]); }
      return pts;
    };
    const flat = (outer, inner, y, m) => {
      const sh = new THREE.Shape(outer.map(([u, v]) => new THREE.Vector2(u, v)));
      if (inner) sh.holes.push(new THREE.Path(inner.map(([u, v]) => new THREE.Vector2(u, v)).reverse()));
      const geo = new THREE.ShapeGeometry(sh, 4).rotateX(-Math.PI / 2).translate(0, y, 0);
      const o = M(geo, m, 0, 0, 0, 0, false); g.add(o); return o;
    };
    const rOut = TRACK.rIn + TRACK.lanes * TRACK.lane;
    flat(stadium(rOut + 0.3), stadium(rOut), 0.09, snowLine);
    flat(stadium(rOut), stadium(TRACK.rIn), 0.08, redTrack);
    for (let k = 1; k < TRACK.lanes; k++) flat(stadium(TRACK.rIn + k * TRACK.lane + 0.03), stadium(TRACK.rIn + k * TRACK.lane - 0.03), 0.09, snowLine);
    flat(stadium(TRACK.rIn), null, 0.06, pitchLawn);
    // pitch markings: 100 × 64 m, halfway line, centre circle, penalty boxes; goals at both ends
    const line = (u0, v0, u1, v1) => { const L = Math.hypot(u1 - u0, v1 - v0); g.add(M(box(L + 0.12, 0.03, 0.12), snowLine, (u0 + u1) / 2, 0.07, -(v0 + v1) / 2, Math.atan2(v1 - v0, u1 - u0), false)); };
    const PL = 50, PW = 32;
    line(-PL, -PW, PL, -PW); line(-PL, PW, PL, PW); line(-PL, -PW, -PL, PW); line(PL, -PW, PL, PW); line(0, -PW, 0, PW);
    for (const s of [-1, 1]) {
      line(s * PL, -20, s * (PL - 16.5), -20); line(s * (PL - 16.5), -20, s * (PL - 16.5), 20); line(s * (PL - 16.5), 20, s * PL, 20);
      for (const v of [-3.66, 3.66]) g.add(M(box(0.12, 2.44, 0.12), lineWhite, s * (PL + 0.1), 0.06, -v, 0, false));
      g.add(M(box(0.12, 0.12, 7.32), lineWhite, s * (PL + 0.1), 2.5, 0, 0, false));
    }
    for (let k = 0; k < 32; k++) { const a = (k / 32) * Math.PI * 2, b = ((k + 1) / 32) * Math.PI * 2; line(Math.cos(a) * 9.15, Math.sin(a) * 9.15, Math.cos(b) * 9.15, Math.sin(b) * 9.15); }
    // floodlight masts at the four corners
    for (const [u, v] of [[-S - 20, 50], [S + 20, 50], [-S - 20, -50], [S + 20, -50]]) {
      g.add(M(cyl(0.3, 0.18, 18, 8), P.tinSilver, u, 0, -v));
      g.add(M(box(3.2, 1.6, 0.5), P.tinSilver, u, 18, -v, 0, false));
      const [x, z] = F.W(u, v); lights.add(x, Y + 18.8, z, '#f4f7ff', 1.6, 0);
    }
  }
  {
    // the cricket ground: a mown circle, the square with its pitch, the boundary rope, sight screens N and S
    const [cx, cz] = CRICKET.c, Y = gy(cx, cz);
    const disc = new THREE.CircleGeometry(CRICKET.r + 2, 64).rotateX(-Math.PI / 2);
    root.add(M(disc, pitchLawn, cx, Y + 0.05, cz, 0, false));
    const rope = new THREE.RingGeometry(CRICKET.r - 0.12, CRICKET.r + 0.12, 96).rotateX(-Math.PI / 2);
    root.add(M(rope, snowLine, cx, Y + 0.07, cz, 0, false));
    root.add(M(box(9, 0.04, 26), clay, cx, Y + 0.05, cz, 0, false));
    root.add(M(box(3.05, 0.05, 20.1), snowy({ color: '#c9b48a', roughness: 0.9 }, 1), cx, Y + 0.06, cz, 0, false));
    for (const s of [-1, 1]) {
      for (const dx of [-0.11, 0, 0.11]) root.add(M(cyl(0.02, 0.02, 0.71, 4), lineWhite, cx + dx, Y + 0.05, cz + s * 10.06, 0, false)); // stumps
      root.add(M(box(12, 3.6, 0.3), white, cx, Y, cz + s * (CRICKET.r + 4)));
      for (const dx of [-5.5, 5.5]) root.add(M(box(0.2, 4, 0.2), iron, cx + dx, Y, cz + s * (CRICKET.r + 4.3), 0, false));
    }
  }
  {
    // courts: the OSM basketball court by the Rumi Gate and the imagery's courts by the girls' hostels
    const court = (x0, x1, z0, z1, m) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, Y = gy(cx, cz);
      root.add(M(box(w, 0.12, d), m, cx, Y, cz, 0, false));
      const lw = (lx, lz, lw2, ld) => root.add(M(box(lw2, 0.02, ld), snowLine, lx, Y + 0.12, lz, 0, false));
      lw(cx, z0 + 1, w - 2, 0.08); lw(cx, z1 - 1, w - 2, 0.08); lw(x0 + 1, cz, 0.08, d - 2); lw(x1 - 1, cz, 0.08, d - 2);
      const long = w > d;
      if (long) lw(cx, cz, 0.08, d - 2); else lw(cx, cz, w - 2, 0.08);
      for (const s of [-1, 1]) { // hoops
        const hx = long ? cx + s * (w / 2 - 1.6) : cx, hz = long ? cz : cz + s * (d / 2 - 1.6);
        root.add(M(cyl(0.07, 0.07, 3.05, 6), iron, hx, Y, hz, 0, false));
        root.add(M(box(long ? 0.06 : 1.8, 1.05, long ? 1.8 : 0.06), white, hx, Y + 2.9, hz, 0, false));
      }
      for (const [px, pz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) root.add(M(cyl(0.04, 0.04, 3.2, 4), iron, px, Y, pz, 0, false));
    };
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const [x, z] of BASKET) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
    court(bx0, bx1, bz0, bz1, courtGreen);
    COURTS.forEach(([x0, x1, n0, n1], i) => court(x0, x1, -n1, -n0, i < 2 ? courtBlue : courtGreen));
    // the solar rows by the Sheikh Hamza guest house
    for (const [x0, x1, n] of SOLAR) {
      const cx = (x0 + x1) / 2, Y = gy(cx, -n);
      const pnl = M(box(x1 - x0, 0.08, 3.6), solar, cx, Y + 1.4, -n, 0, false); pnl.rotation.x = -0.45; root.add(pnl);
      for (let x = x0 + 1; x < x1; x += 4) root.add(M(box(0.08, 1.5, 0.08), P.tinSilver, x, Y, -n, 0, false));
    }
  }

  // ------------------------------------------------ the central fountain on the main lawn
  {
    const [fx, fz] = FOUNTAIN, Y = gy(fx, fz);
    root.add(M(cyl(7.4, 7.4, 0.7, 40), P.stone, fx, Y - 0.2, fz));
    root.add(M(cyl(6.8, 6.8, 0.1, 40), P.channel, fx, Y + 0.36, fz, 0, false));
    root.add(M(cyl(1.0, 1.2, 0.9, 16), P.stone, fx, Y + 0.3, fz, 0, false));
    dynamic.fountains.push([fx, Y + 1.2, fz, 7.5]);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; dynamic.fountains.push([fx + Math.cos(a) * 4.5, Y + 0.45, fz + Math.sin(a) * 4.5, 2.4]); }
  }

  // ------------------------------------------------ trees
  const onPath = (x, z, pad) => WAYS.some((w) => nearLine(w.p, x, z, pad + (w.k === 'r' ? 3 : 1.2)));
  const onBuilding = (x, z, pad) => footprints.some((f) => inPolygon(f, x, z) || nearPolygon(f, x, z, pad));
  const trackF = axisFrame(TRACK.c[0], TRACK.c[1], TRACK.brg);
  const onField = (x, z) => {
    const [u, v] = trackF.L(x, z);
    if (Math.hypot(Math.max(0, Math.abs(u) - TRACK.straight / 2), v) < TRACK.rIn + TRACK.lanes * TRACK.lane + 8) return true;
    if (Math.hypot(x - CRICKET.c[0], z - CRICKET.c[1]) < CRICKET.r + 8) return true;
    if (Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1]) < 10) return true;
    const lib = axisFrame(LIB_C[0], LIB_C[1], LIB_BRG).L(x, z);
    if (lib[0] > 4 && lib[0] < 18 && lib[1] < -26 && lib[1] > -114) return true; // the library's red walk
    return [...COURTS.map(([x0, x1, n0, n1]) => [x0, x1, -n1, -n0])].some(([x0, x1, z0, z1]) => x > x0 - 3 && x < x1 + 3 && z > z0 - 3 && z < z1 + 3)
      || SOLAR.some(([x0, x1, n]) => x > x0 - 3 && x < x1 + 3 && Math.abs(z + n) < 6);
  };
  const nearGate = (x, z) => Math.hypot(x - RUMI[0], z - RUMI[1]) < 55 || Math.hypot(x - SIRSYED[0], z - SIRSYED[1]) < 22;
  const put = (type, x, z, s) => veg.points[type].push({ x, z, s, y: gy(x, z) });
  const counts = { chinar: 0, conifer: 0, cypress: 0, orchard: 0 };
  // OSM's Naseem Bagh stops short of the road; the imagery's canopy runs on east to the campus edge
  const inBagh = (x, z) => (inPolygon(NASEEM, x, z) && !nearPolygon(NASEEM, x, z, 4)) || (x > 380 && -z > 4530 && inPolygon(CAMPUS, x, z) && !nearPolygon(CAMPUS, x, z, 9));
  // Naseem Bagh, as in its photographs (1925 and today): old chinars standing well apart in open lawn, tall pale
  // trunks painted white at the foot and crowns held high, so the ground is open beneath them; lines of them along the
  // lanes, glades between. From the air their wide crowns still read as one canopy. (The garden has about 700.)
  {
    const ringGeo = new THREE.CylinderGeometry(1.0, 1.1, 1.8, 10, 1, true).translate(0, 0.9, 0);
    const trees = [];
    const R = 24; // spacing of the free-standing trees
    const clear = (x, z) => trees.every(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) > Math.max(tr, 11));
    const plant = (x, z, r) => {
      const s = 0.95 + hash2(x * 0.3, z * 2.1) * 0.25, sy = s * (1.3 + hash2(z * 0.7, x * 1.9) * 0.15);
      veg.points.chinar.push({ x, z, s, sy, y: gy(x, z) }); counts.chinar++;
      trees.push([x, z, r]);
      const ring = M(ringGeo, trunkPaint, x, gy(x, z) - 0.1, z, 0, false);
      ring.scale.set(s, 1, s);
      root.add(ring);
    };
    // lines along the bagh's lanes
    for (const w of WAYS) {
      if (!w.p.some(([x, z]) => inBagh(x, z))) continue;
      const off = w.k === 'r' ? 7 : 5;
      for (let i = 0; i + 1 < w.p.length; i++) {
        const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], L = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let t = 8; t < L - 4; t += 17) for (const side of [-1, 1]) {
          const x = ax + ((bx - ax) * t) / L + nx * off * side, z = az + ((bz - az) * t) / L + nz * off * side;
          if (!inBagh(x, z) || onBuilding(x, z, 6) || onField(x, z) || !clear(x, z)) continue;
          plant(x, z, 15);
        }
      }
    }
    // free-standing trees, scattered (no grid), with open glades where none stand
    let x0 = Infinity, x1 = 575, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of NASEEM) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const rnd = mulberry32(1586);
    for (let k = 0; k < 9000; k++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (!inBagh(x, z) || onBuilding(x, z, 8) || onPath(x, z, 3) || onField(x, z)) continue;
      if (hash2(Math.floor(x / 65) + 3.1, Math.floor(z / 65) + 7.7) < 0.22) continue; // a glade
      if (!trees.every(([tx, tz]) => Math.hypot(x - tx, z - tz) > R)) continue;
      plant(x, z, R);
    }
  }
  // University Main Road: deodars with clipped cypresses between them, as in the aerial photograph
  for (const w of WAYS) {
    if (!/University Main Road/i.test(w.n)) continue;
    for (let i = 0; i + 1 < w.p.length; i++) {
      const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], L = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let t = 6; t < L; t += 12) for (const side of [-1, 1]) {
        const x = ax + ((bx - ax) * t) / L + nx * 7.5 * side, z = az + ((bz - az) * t) / L + nz * 7.5 * side;
        if (!inPolygon(CAMPUS, x, z) || nearPolygon(CAMPUS, x, z, 6) || nearGate(x, z) || onBuilding(x, z, 3) || onField(x, z) || inPolygon(NASEEM, x, z) || inBagh(x, z)) continue;
        const k = Math.round(t / 12) % 2;
        if (k) { put('conifer', x, z, 0.55 + hash2(x, z) * 0.15); counts.conifer++; } else { put('cypress', x, z, 0.5 + hash2(z, x) * 0.08); counts.cypress++; }
      }
    }
  }
  // the lawns: fruit trees and deodars, scattered as in the imagery, kept off the buildings and paths
  {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of CAMPUS) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let z = z0; z < z1; z += 29) for (let x = x0; x < x1; x += 29) {
      const jx = x + (hash2(x * 0.7, z) - 0.5) * 16, jz = z + (hash2(z * 0.9, x) - 0.5) * 16;
      if (!inPolygon(CAMPUS, jx, jz) || nearPolygon(CAMPUS, jx, jz, 4) || inPolygon(NASEEM, jx, jz) || inBagh(jx, jz)) continue;
      if (nearGate(jx, jz) || onBuilding(jx, jz, 5) || onPath(jx, jz, 2) || onField(jx, jz)) continue;
      const r = hash2(jx * 2.3, jz * 1.7);
      if (r < 0.15) continue;
      if (r < 0.78) { put('orchard', jx, jz, 0.8 + r * 0.4); counts.orchard++; }
      else { put('conifer', jx, jz, 0.5 + (r - 0.78) * 0.9); counts.conifer++; }
    }
  }
  console.info('[university] trees', JSON.stringify(counts), 'blocks', wallIdx);

  // keep the city's generic houses, OSM blocks and random trees out of the campus
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => inPolygon(CAMPUS, x, z) });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(CAMPUS, x, z) || inPolygon(NASEEM, x, z));

  B.build(root);
  return root;
}

