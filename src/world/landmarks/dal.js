// The Dal's lived-in half: the floating gardens and their hamlets between Bod Dal and the city, the lotus
// beds of the northern basin, and Char Chinar (Rupa Lank) out in Bod Dal.
//
// OpenStreetMap maps the open basins as water but leaves the whole interior between them as plain land,
// which the sim used to fill with paddy and mustard. In the satellite imagery it is two different places:
//  - north-east of the gardens (the comb zone, COMB below) it is still water: hamlets stand on long spines
//    of made land, each with a comb of radh (floating vegetable strips, 4-8 m wide and up to ~110 m long)
//    reaching out from it, and loose rafts drift between them, all lanes and boat channels;
//  - south and west (GARDENS) it is land: demb plots of vegetables, long and narrow, in blocks that turn
//    with the hamlets, cut by dark boat channels.
// Sources:
//  - OpenStreetMap (ODbL): Dal Lake relation 2310480 (open water and its level), the Char Chinar islet
//    (way 388768258, about 39 x 42 m), its four chinars (nodes 3920005927-30) and its pier (way 388768257).
//  - Esri World Imagery, resampled into the world frame (z15 for the whole lake, z16 and z17 for the
//    gardens): the comb zone's outline, the hamlet spines and the strip directions, the lotus and weed beds
//    in the northern basin, Char Chinar's corner bastions and perimeter walk.
//  - Photographs on Wikimedia Commons ("Char Chinar- Dal Lake", 2019; "Char chinari", 2025; "Living and
//    growing monument mid of the Dal lake - Char chinar", 2021; "Char Chinar at Dal Lake 2", 2016): the low
//    grey stone embankment and parapet, lawn, two pavilions with red posts and green tin roofs, two dark
//    cypresses, solar street lamps and benches.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { M, box, cyl, hipRoof, inPolygon, axisFrame, prism } from './kit.js';
import { mat } from '../materials.js';
import { mulberry32, toWorld } from '../../core/geo.js';

// ---------------------------------------------------------------- plans, world [x, z] (read off the imagery)
/** the comb zone: water with hamlet spines and floating strips (overlaps OSM's open water at its edges) */
const COMB = [[1634, -2810], [1778, -3114], [2306, -3114], [2674, -2834], [2698, -2778], [2770, -2234], [2482, -2194], [2210, -900], [2002, -900],
  [2002, -1258], [1874, -1322], [1730, -1450], [1586, -1610], [1570, -1770], [1522, -1930], [1490, -2090], [1490, -2330], [1506, -2730]];
/** made land inside it: hamlet spines, the bund along Bod Dal, the causeway. hw = half width, teeth = longest radh, houses per 100 m */
const SPINES = [
  { name: 'nw', hw: 20, teeth: 55, houses: 9, pts: [[1530, -2714], [1666, -2631], [1778, -2570], [1882, -2522]] },
  { name: 'ne', hw: 24, teeth: 110, houses: 14, pts: [[2274, -2674], [2298, -2474], [2370, -2218]] },
  { name: 'netop', hw: 12, teeth: 70, houses: 6, pts: [[2162, -2682], [2482, -2730]] },
  { name: 'diag', hw: 20, teeth: 75, houses: 10, pts: [[2098, -2210], [1938, -2026], [1778, -1930], [1570, -1802]] },
  { name: 'curve', hw: 13, teeth: 60, houses: 5, pts: [[1922, -2442], [2002, -2330], [2098, -2210]] },
  { name: 'south', hw: 11, teeth: 40, houses: 3, pts: [[1970, -1690], [1954, -1450], [2002, -1258]] },
  { name: 'bund', hw: 14, teeth: 70, houses: 1.2, pts: [[2447, -2189], [2402, -1930], [2338, -1690], [2290, -1482], [2242, -1290], [2210, -1050], [2194, -900]] },
  { name: 'cause', hw: 7, teeth: 0, houses: 0, pts: [[2098, -2207], [2370, -2212], [2770, -2231], [2951, -2242]] },
];
/** floating-garden land (demb), where the terrain draws vegetable plots and channels instead of paddy */
const GARDENS = [[450, -1700], [990, -2000], [1500, -2840], [2700, -2825], [2760, -2240], [2490, -2195], [2310, -1520], [2220, -1100], [2100, -500],
  [2040, -20], [1800, 130], [1290, -110], [840, -200], [600, -500], [690, -1100], [600, -1520]];
/** lotus and weed beds: the northern basin off Hazratbal, and the fringe north of the comb zone */
export const LOTUS = [
  [[1018, -5303], [1198, -5423], [1408, -5393], [1498, -5483], [1678, -5513], [1738, -5393], [1858, -5123], [2038, -5063], [2098, -4853], [1948, -4703],
    [1738, -4733], [1588, -4853], [1468, -4793], [1378, -4673], [1258, -4523], [1228, -4283], [1288, -4043], [1228, -3893], [1078, -3953], [1018, -4223],
    [1048, -4523], [1138, -4763], [1018, -5063]],
  [[1250, -2986], [1490, -3018], [1634, -2954], [1570, -2762], [1346, -2682], [1250, -2730]],
];
export const inLotus = (x, z) => LOTUS.some((p) => inPolygon(p, x, z));

const S = { level: 1581.2, origWater: null }; // filled by planDal

function segDist(line, x, z) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
/** how far (x, z) is outside the nearest spine's made land (negative = on it) */
function spineGap(x, z, skip) {
  let g = Infinity;
  for (const s of SPINES) if (s !== skip) g = Math.min(g, segDist(s.pts, x, z) - s.hw);
  return g;
}

/**
 * Before the terrain and water are built: sink the comb zone's grid under the lake level except along the
 * spines (which keep their ground, or are raised to it), give the zone its own water surface at the Dal's
 * level, and teach terrain.isWater about it. Paints the garden plots into the terrain's site mask.
 */
export function planDal(terrain, osm) {
  const dal = osm.water.filter((w) => /^dal/i.test(w.name)).sort((a, b) => b.area - a.area)[0];
  S.level = dal?.rings[0]?.h?.[0] ?? (dal ? dal.level + 0.3 : 1581.2);
  const g = terrain.near, cell = g.cell, L = S.level;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of COMB) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let r = Math.floor((z0 + g.half) / cell); r <= Math.ceil((z1 + g.half) / cell); r++) {
    for (let c = Math.floor((x0 + g.half) / cell); c <= Math.ceil((x1 + g.half) / cell); c++) {
      const x = -g.half + c * cell, z = -g.half + r * cell;
      if (!inPolygon(COMB, x, z)) continue;
      const k = r * g.size + c;
      let land = false;
      for (const s of SPINES) if (segDist(s.pts, x, z) < Math.max(s.hw, cell * 0.55)) land = true;
      g.h[k] = land ? Math.max(g.h[k], L + 1.4) : Math.min(g.h[k], L - 1.4);
    }
  }
  const pts = [], h = [];
  for (const [x, z] of COMB) { pts.push(x, -z); h.push(L); }
  osm.water.push({ name: 'Dal comb gardens', kind: 'lake', level: L - 0.3, area: 0, rings: [{ hole: false, pts, h }] });
  const orig = terrain.isWater.bind(terrain);
  S.origWater = orig;
  terrain.isWater = (x, z) => orig(x, z) || (inPolygon(COMB, x, z) && terrain.heightAt(x, z) < L + 0.2);
  terrain.sitePaint('dal', GARDENS);
}

// ---------------------------------------------------------------- the model
export function buildDal({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const L = S.level, rnd = mulberry32(4111);
  const root = new THREE.Group();
  root.name = 'dal';
  group.add(root);
  exclusions.push({ procOnly: true, test: (x, z) => inPolygon(COMB, x, z) });

  // ---------- radh: the comb teeth off every spine, and loose rafts in the lanes between
  const strips = [];
  const ok = (x, z, own) => inPolygon(COMB, x, z) && !S.origWater(x, z) && hAt(x, z) < L + 0.4 && spineGap(x, z, own) > 3;
  const strip = (x, z, ang, len, w, raft) => {
    const gm = new THREE.BoxGeometry(len, raft ? 0.75 : 0.95, w).translate(len / 2, 0, 0);
    gm.rotateY(-ang);
    gm.translate(x, L + (raft ? 0.22 - 0.375 : 0.35 - 0.475), z); // box is centred: tops at +0.22 / +0.35 m
    const r = rnd();
    const crop = new THREE.Color().setRGB(...(raft ? [0.30, 0.35, 0.18] : r < 0.4 ? [0.18, 0.29, 0.12] : r < 0.7 ? [0.26, 0.37, 0.15] : r < 0.85 ? [0.37, 0.41, 0.21] : [0.34, 0.29, 0.19]), THREE.SRGBColorSpace);
    const bare = new THREE.Color().setRGB(...(raft ? [0.36, 0.33, 0.22] : [0.35 + rnd() * 0.08, 0.28 + rnd() * 0.06, 0.19]), THREE.SRGBColorSpace);
    const n = gm.attributes.position.count, cA = new Float32Array(n * 3), cB = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cA.set([bare.r, bare.g, bare.b], i * 3); cB.set([crop.r, crop.g, crop.b], i * 3); }
    gm.setAttribute('color', new THREE.BufferAttribute(cA, 3));
    gm.setAttribute('aCrop', new THREE.BufferAttribute(cB, 3));
    strips.push(gm);
    if (!raft && rnd() < 0.22) { // a willow or two on the strip
      const t = 0.3 + rnd() * 0.6;
      veg.add('willow', x + Math.cos(ang) * len * t, z + Math.sin(ang) * len * t, 0.55 + rnd() * 0.35, { y: L + 0.35 });
    }
  };
  for (const s of SPINES) {
    if (!s.teeth) continue;
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1], seg = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / seg, dz = (bz - az) / seg;
      for (let t = 4; t < seg; ) {
        const w = 4 + rnd() * 4.5;
        const cx = ax + dx * t, cz = az + dz * t;
        for (const side of [-1, 1]) {
          if (rnd() < 0.18) continue; // a lane to the spine
          const nx = -dz * side, nz = dx * side, ang = Math.atan2(nz, nx);
          // start where the made land meets the water, then grow until another spine, open water or the zone's edge
          let o = s.hw - 4;
          while (o < s.hw + 40 && hAt(cx + nx * o, cz + nz * o) > L + 0.1) o += 2;
          const sx = cx + nx * (o - 4), sz = cz + nz * (o - 4);
          const want = s.teeth * (0.35 + rnd() * 0.65);
          let len = 0;
          while (len < want && ok(sx + nx * (len + 7), sz + nz * (len + 7), s)) len += 3;
          if (len >= 12) strip(sx, sz, ang, len + 4, w, false);
        }
        t += w + 2.5 + rnd() * 5;
      }
    }
  }
  // loose rafts, mostly lying south-west to north-east as in the imagery
  for (let k = 0, n = 0; k < 9000 && n < 300; k++) {
    const x = 1490 + rnd() * 1280, z = -3114 + rnd() * 2214;
    if (!ok(x, z, null) || spineGap(x, z, null) < 12) continue;
    const ang = -Math.PI / 4 + (rnd() - 0.5) * 0.18 + Math.sin(x * 0.003 + z * 0.002) * 0.3;
    const len = 40 + rnd() * 120, w = 2.0 + rnd() * 1.8, ca = Math.cos(ang), sa = Math.sin(ang);
    let good = true;
    for (let t = 0; t <= len && good; t += 6) good = ok(x + ca * t, z + sa * t, null) && spineGap(x + ca * t, z + sa * t, null) > 8;
    if (!good) continue;
    strip(x, z, ang, len, w, true);
    n++;
  }
  const radhMat = mat({ vertexColors: true, roughness: 0.95 }, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCrop; varying vec3 vCrop; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrop = aCrop; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGrow; uniform float uSnowCover; varying vec3 vCrop; varying vec3 vWp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // vegetables from March to November, bare earth and reed in winter
        diffuseColor.rgb = mix(diffuseColor.rgb, vCrop, uGrow);
        // mottled: clumps of greens, bare patches, the odd reed bank
        vec2 q = vWp.xz * 0.35; vec2 qi = floor(q), qf = fract(q); qf = qf * qf * (3.0 - 2.0 * qf);
        float h00 = fract(sin(dot(qi, vec2(127.1, 311.7))) * 43758.5), h10 = fract(sin(dot(qi + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5);
        float h01 = fract(sin(dot(qi + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5), h11 = fract(sin(dot(qi + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5);
        float nz = mix(mix(h00, h10, qf.x), mix(h01, h11, qf.x), qf.y);
        diffuseColor.rgb *= 0.78 + 0.4 * nz;
        // in Chillai the rafts lie under the same snow as the shore
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.86, 0.9), clamp(uSnowCover, 0.0, 1.0) * (0.75 + 0.2 * nz));`);
  });
  radhMat.customProgramCacheKey = () => 'dal-radh';
  if (strips.length) {
    const merged = BufferGeometryUtils.mergeGeometries(strips);
    for (const gm of strips) gm.dispose();
    const rm = M(merged, radhMat, 0, 0, 0, 0, false);
    rm.userData.dynamic = true; // aCrop attribute: keep out of the static merge
    root.add(rm);
  }

  // ---------- the hamlets: brick and timber houses with tin roofs along the spines, willows on the banks
  const walls = [P.brick, P.brickPale, P.whitewash, P.woodLight, P.brickPale];
  const roofs = [P.tinGreen, P.tinRed, P.tinSilver, P.tinSilver, P.tinGreen];
  let houses = 0;
  for (const s of SPINES) {
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1], seg = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / seg, dz = (bz - az) / seg, ry = -Math.atan2(dz, dx);
      for (let t = 0; t < seg; t += 9) {
        const cx = ax + dx * t, cz = az + dz * t;
        for (const side of [-1, 1]) {
          // willows along the made land's edge
          if (rnd() < 0.35) {
            const o = s.hw - 2 - rnd() * 3, wx = cx - dz * side * o, wz = cz + dx * side * o;
            if (hAt(wx, wz) > L + 0.3) veg.add(rnd() < 0.85 ? 'willow' : 'poplar', wx, wz, 0.6 + rnd() * 0.45);
          }
          if (rnd() > (s.houses * 9) / 200) continue;
          const o = 4 + rnd() * Math.max(1, s.hw - 10), hx = cx - dz * side * o, hz = cz + dx * side * o;
          const hw = 6 + rnd() * 4, hd = 5.5 + rnd() * 3.5, lo = Math.min(hAt(hx, hz), hAt(hx + dx * hw * 0.5, hz + dz * hw * 0.5), hAt(hx - dx * hw * 0.5, hz - dz * hw * 0.5));
          if (lo < L + 0.5) continue;
          const floors = rnd() < 0.3 ? 1 : rnd() < 0.85 ? 2 : 3, hh = floors * 2.9 + 0.5;
          const a = ry + (rnd() - 0.5) * 0.25, k = Math.floor(rnd() * walls.length);
          root.add(M(box(hw, hh + 0.8, hd), walls[k], hx, lo - 0.8, hz, a));
          root.add(M(hipRoof(hw + 0.9, hd + 0.9, 1.4 + rnd() * 1.2), roofs[(k + Math.floor(rnd() * 3)) % roofs.length], hx, lo + hh, hz, a));
          if (houses % 3 === 0) lights.add(hx, lo + 2.2, hz, '#ffbf72', 0.7, 0);
          houses++;
        }
      }
    }
  }

  // ---------- lotus beds: pads drawn over the water (cut out between them, so the lake shows), pink
  // flowers in July and August, nothing from the November frosts until June
  // the beds' outlines as segments, so the cover can thin out toward the edges instead of stopping at a line
  const segs = [];
  for (const poly of LOTUS) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; segs.push(new THREE.Vector4(a[0], a[1], b[0], b[1])); }
  const lotusU = { uLeaf: { value: 0 }, uSeg: { value: segs } };
  const lp = [], li = [];
  for (const poly of LOTUS) {
    const v = poly.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(v, []);
    const base = lp.length / 3;
    for (const p of v) lp.push(p.x, L + 0.06, p.y);
    for (const t of tris) li.push(base + t[0], base + t[2], base + t[1]);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lg.setAttribute('normal', new THREE.Float32BufferAttribute(lp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  lg.setIndex(li);
  const lotusMat = mat({ color: '#45722c', roughness: 0.8, envMapIntensity: 0.4, side: THREE.DoubleSide }, (shader) => {
    shader.uniforms.uLeaf = lotusU.uLeaf;
    shader.uniforms.uSeg = lotusU.uSeg;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLeaf; uniform vec4 uBloom; varying vec3 vWp; uniform vec4 uSeg[${segs.length}];
        float lH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float lN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(lH(i), lH(i + vec2(1, 0)), u.x), mix(lH(i + vec2(0, 1)), lH(i + vec2(1, 1)), u.x), u.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float camD = distance(cameraPosition, vWp);
          float edge = 1e9;
          for (int i = 0; i < ${segs.length}; i++) {
            vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a, ap = vWp.xz - a;
            edge = min(edge, length(ap - ab * clamp(dot(ap, ab) / dot(ab, ab), 0.0, 1.0)));
          }
          float cover = uLeaf * smoothstep(0.25, 0.65, lN(vWp.xz * 0.012) * 0.65 + lN(vWp.xz * 0.05) * 0.35 + 0.12)
            * smoothstep(0.0, 1.0, edge / (18.0 + 40.0 * lN(vWp.xz * 0.02 + 4.0)));
          vec2 p = vWp.xz / 1.25, c = floor(p), f = fract(p);
          float best = 9.0, id = 0.0;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 o = vec2(float(i), float(j));
            vec2 h = vec2(lH(c + o), lH(c + o + 19.7));
            float d = length(o + 0.2 + h * 0.6 - f) / (0.36 + 0.22 * lH(c + o + 7.3));
            if (d < best) { best = d; id = lH(c + o + 3.1); }
          }
          float pad = step(best, 1.0) * step(id, cover);
          float far = smoothstep(140.0, 420.0, camD);
          if (far < 0.5 ? pad < 0.5 : lH(floor(vWp.xz / 3.0)) > cover) discard;
          vec3 leaf = mix(vec3(0.20, 0.36, 0.13), vec3(0.36, 0.52, 0.20), lH(c + 5.5)) * (0.85 + 0.3 * smoothstep(0.4, 1.0, best));
          if (id < cover * 0.07 && best < 0.45) leaf = mix(leaf, vec3(0.95, 0.55, 0.68), smoothstep(0.1, 0.6, uBloom.z));
          leaf = mix(leaf, vec3(0.42, 0.34, 0.18), smoothstep(0.75, 0.2, uLeaf) * 0.7); // yellowing pads in autumn
          diffuseColor.rgb = pow(leaf * mix(1.0, 0.85, far), vec3(2.2)); // authored in sRGB
        }`);
  });
  lotusMat.customProgramCacheKey = () => 'dal-lotus';
  const lotus = M(lg, lotusMat, 0, 0, 0, 0, false);
  lotus.userData.dynamic = true; // its own material uniform; keep out of the merge
  root.add(lotus);
  dynamic.dal = {
    update(season) {
      const d = season.doy;
      lotusU.uLeaf.value = Math.max(0, Math.min(1, (d - 140) / 30, (318 - d) / 28));
    },
  };

  // the scattered field trees and shore willows go by the baked land mask, which still calls this zone land
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(COMB, x, z) && hAt(x, z) < L + 0.3);

  buildCharChinar({ P, root, by, veg, lights, dynamic, L });
}

// ---------------------------------------------------------------- Char Chinar (Rupa Lank)
// Frame: u = metres north (bearing 2°, the islet's sides), v = metres west, from the islet's middle.
const CC = [34.1031752, 74.8666668];
const CC_HALF = [19.2, 20.6]; // OSM islet: about 38.5 m north-south by 41 m east-west
const CC_TREES = [[-13.8, 14.2], [-12.6, -12.9], [14.4, -14.7], [15.4, 16.1]]; // OSM chinar nodes
function buildCharChinar({ P, root, by, veg, lights, dynamic, L }) {
  const l = by.charchinar;
  const o = toWorld(CC[0], CC[1]);
  const F = axisFrame(o.x + 0.4, o.z - 0.3, 2);
  const g = F.group(L);
  g.name = 'charchinar';
  root.add(g);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => g.add(M(geo, m, u, y, -v, ry, cast));
  const [HU, HV] = CC_HALF, TOP = 0.85;
  const wall = mat({ color: '#8a857a', roughness: 0.92, detail: 'rubble' });
  const cope = mat({ color: '#a39d90', roughness: 0.9, detail: 'stone' });
  const red = mat({ color: '#9c3b2a', roughness: 0.6 });
  const bench = mat({ color: '#3f6d52', roughness: 0.6 });
  // the made island: rubble embankment, a paved walk round the edge, lawn in the middle
  const rect = (hu, hv) => [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]];
  g.add(M(prism(rect(HU, HV), -1.6, TOP - 0.05), wall, 0, 0, 0, 0, false));
  g.add(M(prism(rect(HU - 0.4, HV - 0.4), TOP - 0.06, TOP), P.paving, 0, 0, 0, 0, false));
  g.add(M(prism(rect(HU - 3.2, HV - 3.2), TOP, TOP + 0.08), P.lawn, 0, 0, 0, 0, false));
  // square bastions at the corners, a little proud of the walls
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    add(box(6.2, 1.6 + TOP + 0.1, 6.2), wall, su * (HU - 1.6), -1.6, sv * (HV - 1.6), 0, false);
    add(box(6.4, 0.12, 6.4), cope, su * (HU - 1.6), TOP + 0.05, sv * (HV - 1.6), 0, false);
  }
  // low parapet of coping blocks and piers, with gaps for the steps
  for (const [len, axis, off] of [[2 * HU, 'u', HV], [2 * HU, 'u', -HV], [2 * HV, 'v', HU], [2 * HV, 'v', -HU]]) {
    for (let t = -len / 2 + 5; t <= len / 2 - 5; t += 2.4) {
      if (Math.abs(t) < 2.2) continue; // the steps / pier landing in the middle of each side
      const [u, v] = axis === 'u' ? [t, off - Math.sign(off) * 0.3] : [off - Math.sign(off) * 0.3, t];
      add(box(axis === 'u' ? 2.0 : 0.4, 0.45, axis === 'u' ? 0.4 : 2.0), cope, u, TOP, v, 0, false);
      add(box(0.5, 0.7, 0.5), cope, axis === 'u' ? t + 1.2 : u, TOP, axis === 'u' ? v : t + 1.2, 0, false);
    }
  }
  // stone steps down to the water on the south side, where the shikaras land
  for (let i = 0; i < 4; i++) add(box(0.45, TOP - i * 0.25, 4), cope, -HU - 0.25 - i * 0.45, 0, 0, 0, false);
  // the timber pier running north from the islet (OSM: about 33 m)
  add(box(33, 0.22, 2.6), P.woodLight, HU + 14, TOP - 0.3, -1.2);
  for (let u = HU + 1; u <= HU + 30; u += 3.2) for (const s of [-1, 1]) add(box(0.2, 2.2, 0.2), P.wood, u, TOP - 2.4, -1.2 + s * 1.1, 0, false);
  for (const s of [-1, 1]) add(box(33, 0.08, 0.08), P.wood, HU + 14, TOP + 0.6, -1.2 + s * 1.25, 0, false);
  // two hexagonal pavilions: red posts, green tin roofs
  const pavilion = (u, v) => {
    add(cyl(2.3, 2.3, 0.35, 6), cope, u, TOP, v, 0, false);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(cyl(0.11, 0.11, 2.6, 6), red, u + Math.cos(a) * 1.9, TOP + 0.35, v + Math.sin(a) * 1.9); }
    add(cyl(2.25, 2.25, 0.25, 6), red, u, TOP + 2.9, v);
    add(new THREE.ConeGeometry(2.9, 1.5, 6).translate(0, 0.75, 0), P.tinGreen, u, TOP + 3.15, v);
    add(cyl(0.06, 0.06, 0.7, 6), P.gold, u, TOP + 4.6, v, 0, false);
  };
  pavilion(-6.5, -11);
  pavilion(7, 11.5);
  // the four chinars at the OSM nodes, two dark cypresses, lamps and benches round the walk
  for (const [u, v] of CC_TREES) { const [x, z] = F.W(u, v); veg.add('chinar', x, z, 0.82 + ((u * 7) % 3) * 0.04, { y: L + TOP }); }
  for (const [u, v] of [[-1.5, 6], [3, -5.5]]) { const [x, z] = F.W(u, v); veg.add('cypress', x, z, 0.8, { y: L + TOP }); }
  const lampMat = mat({ color: '#d8d8d2', roughness: 0.5, metalness: 0.4 });
  for (const [u, v] of [[0, HV - 1.8], [0, -HV + 1.8], [HU - 1.8, 8], [-HU + 1.8, -8]]) {
    add(cyl(0.08, 0.06, 6, 6), lampMat, u, TOP, v, 0, false);
    add(box(1.6, 0.08, 0.1), lampMat, u, TOP + 6, v, 0, false);
    const [x, z] = F.W(u, v);
    lights.add(x, L + TOP + 6, z, '#fff2d6', 1.2, 0);
  }
  for (const [u, v, ry] of [[-8, HV - 2.2, 0], [8, HV - 2.2, 0], [-8, -HV + 2.2, 0], [9, -HV + 2.2, 0], [HU - 2.2, -6, Math.PI / 2], [-HU + 2.2, 7, Math.PI / 2]]) {
    add(box(1.8, 0.45, 0.5), bench, u, TOP, v, ry, false);
  }
  if (l) { l.labelY = L + 22; l.labelH = 18; }
}
