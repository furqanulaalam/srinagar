// Indira Gandhi Memorial Tulip Garden (Siraj Bagh) on the lower Zabarwan slope above the Dal: rectangular
// beds of about 75 x 31 m in five columns, each levelled into the slope as a low terrace, planted in long
// straight rows of one colour, several colour bands to a bed. A paved axis with four fountain roundabouts
// runs across the garden, cross paths run up and down the slope, lined with cypress, cherry and willow.
//
// Frame: u = metres along 87.45° (the beds' long side, roughly east and uphill), v = metres to its left
// (roughly north), from the garden's OSM point. Sources:
//  - OpenStreetMap (ODbL): the garden (way 168100630), its 26 flowerbeds (ways 680555658-688), the
//    footways and roundabouts (ways 680555643-657).
//  - Esri World Imagery in the same frame: the beds as bare earth between seasons, tree lines along the
//    cross paths, lawns between the columns.
//  - Photographs on Wikimedia Commons ("Indira Gandhi Memorial Tulip garden Srinagar 01-03", 2026;
//    "Tulip Garden, Srinagar, Kashmir", 2026; "Indira Gandhi Memorial Tulip Garden, Srinagar", 2021): long
//    rows of one colour with soil furrows between, bands of red, yellow, pink, white, purple and orange,
//    lawns, black lamp posts, willows and blossom trees.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { M, box, cyl, lathe, axisFrame, prism, settleUnder, inPolygon } from './kit.js';
import { mat } from '../materials.js';
import { mulberry32, toWorld } from '../../core/geo.js';

const ORIGIN = [34.0966884, 74.8808794], BRG = 87.45;
const BEDS = [[[-239.5,40.1],[-239.9,8.5],[-228.1,8.4],[-165.7,7.5],[-165.3,39]],[[-321.4,8.5],[-309.5,8.4],[-247.2,7.5],[-246.8,39],[-320.9,40.1]],[[-240.2,6.4],[-240.6,-25.2],[-228.8,-25.3],[-166.4,-26.2],[-166,5.3]],[[-240.6,-24.7],[-241,-56.2],[-229.2,-56.4],[-166.8,-57.3],[-166.4,-25.7]],[[-324.8,-24.9],[-325.3,-56.4],[-313.4,-56.6],[-251.1,-57.5],[-250.6,-25.9]],[[-322.5,6.1],[-322.9,-25.4],[-311.1,-25.6],[-248.7,-26.5],[-248.3,5]],[[-127.4,-21.3],[-127.9,-52.9],[-116.1,-53],[-53.7,-53.9],[-53.3,-22.4]],[[-126.1,9.7],[-126.5,-21.9],[-114.7,-22],[-52.3,-22.9],[-51.9,8.6]],[[-44.1,13.4],[-44.6,-18.1],[-32.7,-18.3],[29.6,-19.2],[30,12.4]],[[-43.6,-18.7],[-44,-50.2],[-32.2,-50.4],[30.2,-51.2],[30.6,-19.7]],[[-240.8,-108],[-240.2,-138.1],[-229.3,-137.3],[-164.4,-136.3],[-164.5,-105.7]],[[-320.8,-112.9],[-322,-138.9],[-310.2,-140.1],[-247.3,-139],[-247,-109.9]],[[-239,-66.2],[-239.4,-97.7],[-227.6,-97.9],[-165.2,-98.8],[-164.8,-67.2]],[[-321.8,-144.9],[-322.2,-176.4],[-310.4,-176.6],[-248,-177.5],[-247.6,-145.9]],[[-237.9,-143.2],[-238.4,-174.7],[-226.5,-174.9],[-164.2,-175.8],[-163.7,-144.2]],[[-123.4,-104.7],[-122.6,-132.6],[-51.9,-130.6],[-52.7,-102.7]],[[-123.3,-140.1],[-122.8,-170.1],[-52.7,-169.1],[-53.2,-139.1]],[[-40.2,-64.7],[-40.6,-96.2],[-28.8,-96.4],[33.6,-97.3],[34,-65.7]],[[-39.7,-98.7],[-40.2,-130.3],[-28.3,-130.4],[34,-131.3],[34.5,-99.8]],[[-39.9,-136.2],[-40.3,-167.8],[-28.5,-167.9],[33.8,-168.8],[34.3,-137.3]],[[70.2,-97.2],[70.5,-127],[123,-126.5],[122.6,-96.6]],[[69.6,-63.3],[70.9,-89.5],[125.2,-86.9],[124,-60.7]],[[72.2,-131.8],[73,-158.5],[126.9,-157.1],[126.2,-130.4]],[[69.9,-22.8],[70.9,-48.4],[125.1,-46.3],[124,-20.6]],[[65.2,7.4],[66.2,-18.2],[120.3,-16.1],[119.3,9.5]],[[-110.1,-79.5],[-119.4,-78.5],[-125,-77.8],[-126,-95.5],[-52.4,-95.8],[-53.2,-67.9],[-102.5,-67.6],[-104.9,-76.4]]];
const OUTLINE = [[-309.5,54.8],[-276.8,55.7],[-254.6,53.1],[-219.1,50.3],[-204.6,50.1],[-167.9,49.6],[-125.8,48.5],[-88.9,52.9],[-74.8,63.3],[-60.2,82.3],[-40.2,112.6],[-18.1,220.3],[46.3,192.7],[142.1,138.6],[248.4,40.4],[294.2,0.6],[304.5,-23.6],[298.4,-80.5],[315,-188.9],[-328.2,-204.9],[-326.2,-62.7],[-320.9,40.1]];
/** [polyline, width]: the axis through the four roundabouts, the cross paths, the lower walk */
const PATHS = [
  [[[-327.5, -64.7], [-246.3, -65.6], [-237.3, -66.4], [-148.1, -62.7], [-133.2, -60.5], [-48.9, -58.9], [-39.7, -59], [46.9, -55.1], [56.2, -55.3], [205.2, -49.2]], 6],
  [[[-243.9, 39.2], [-241.8, -61.6], [-241.2, -70.7], [-242.7, -106.5], [-243.7, -190.4]], 4],
  [[[-50.3, 51.9], [-46.6, 41.4], [-42.7, -54.4], [-43.6, -63.3], [-41.1, -169]], 4],
  [[[-325.3, -108.3], [-242.7, -106.5], [-160.2, -104]], 3.5],
  [[[-146, 45], [-144, -54]], 3.5], [[[-145, -69], [-143, -172]], 3.5], [[[49, 15], [51, -50]], 3.5], [[[51.5, -60], [53, -160]], 3.5],
];
/** the Jawaharlal Nehru Botanical Garden next door (OSM way 168100747), world [x, z]: parkland, not crops */
const BOTANICAL = [[3893,253],[3902,241],[3931,198],[3919,94],[3913,40],[4757,-19],[4812,52],[4824,198],[4804,406],[4796,694],[4757,813],[4674,832],[4596,704],[4571,627],[4301,548],[4186,442],[4142,423],[4012,367],[3957,296],[3901,258]];
const ROUNDABOUTS = [[-241.9, -66.2, 4.5], [-140.6, -61.9, 7.4], [-44.3, -58.8, 4.6], [51.6, -55, 4.6]];
const COLOURS = ['#d0182a', '#f2c40f', '#f06a9b', '#f7f3ea', '#6d2a9c', '#ff7a1f', '#a8102c', '#f7e36a', '#e84d7a', '#ffb347'].map((c) => new THREE.Color(c));

const state = { levels: null };
const frame = () => { const o = toWorld(ORIGIN[0], ORIGIN[1]); return axisFrame(o.x, o.z, BRG); };
function bedLevel(hAt, F, bed) {
  const us = bed.map((p) => p[0]), vs = bed.map((p) => p[1]);
  const hs = [];
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) {
    const u = Math.min(...us) + ((Math.max(...us) - Math.min(...us)) * i) / 6, v = Math.min(...vs) + ((Math.max(...vs) - Math.min(...vs)) * j) / 4;
    const [x, z] = F.W(u, v); hs.push(hAt(x, z));
  }
  hs.sort((a, b) => a - b);
  return hs[hs.length >> 1];
}

/** Before the terrain is built: level a terrace for each bed and keep crop fields out of the garden. */
export function planTulip(terrain) {
  const F = frame(), hAt = (x, z) => terrain.heightAt(x, z);
  state.levels = BEDS.map((b) => bedLevel(hAt, F, b));
  BEDS.forEach((b, i) => settleUnder(terrain, F, b, () => state.levels[i], 0.25));
  terrain.sitePaint('park', OUTLINE.map(([u, v]) => F.W(u, v)));
  terrain.sitePaint('park', BOTANICAL);
}

export function buildTulip({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const F = frame(), rnd = mulberry32(1633);
  const levels = state.levels || BEDS.map((b) => bedLevel(hAt, F, b));
  const root = F.group(0);
  root.name = 'tulip';
  group.add(root);
  const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const ob = M(geo, m, u, y, -v, ry, cast); root.add(ob); return ob; };
  const soil = mat({ color: '#6b4c33', roughness: 1 });
  const kerb = mat({ color: '#8f8a80', roughness: 0.9, detail: 'stone' });
  const rim = mat({ color: '#8f8a80', roughness: 0.9, detail: 'stone', side: THREE.DoubleSide });

  // ---------- the beds: a grass-banked terrace, a soil bed on it, rows of tulips
  const rows = [];
  BEDS.forEach((bed, bi) => {
    const y = levels[bi];
    add(prism(bed, y - 3, y + 0.05), P.lawn, 0, 0, 0, 0, false);
    const vs = bed.map((p) => p[1]), v0 = Math.min(...vs) + 1.2, v1 = Math.max(...vs) - 1.2;
    // the soil bed, inset from the bank, with a stone kerb on its edge
    const cu = bed.reduce((s, p) => s + p[0], 0) / bed.length, cv = bed.reduce((s, p) => s + p[1], 0) / bed.length;
    const inset = (k) => bed.map(([u, v]) => { const d = Math.hypot(u - cu, v - cv); return [u - ((u - cu) / d) * k, v - ((v - cv) / d) * k]; });
    add(prism(inset(0.5), y + 0.02, y + 0.14), kerb, 0, 0, 0, 0, false);
    add(prism(inset(0.9), y + 0.14, y + 0.15), soil, 0, 0, 0, 0, false);
    // colour bands of 3-8 rows; a few beds are a single colour
    const mono = rnd() < 0.2 ? COLOURS[Math.floor(rnd() * COLOURS.length)] : null;
    let band = 0, col = COLOURS[Math.floor(rnd() * COLOURS.length)];
    for (let v = v0; v <= v1; v += 0.75) {
      if (--band <= 0) { band = 3 + Math.floor(rnd() * 6); col = mono || COLOURS[Math.floor(rnd() * COLOURS.length)]; }
      // the row's extent inside the (sometimes notched) bed
      const xs = [];
      for (let i = 0, j = bed.length - 1; i < bed.length; j = i++) {
        const [ui, vi] = bed[i], [uj, vj] = bed[j];
        if ((vi > v) !== (vj > v)) xs.push(ui + ((v - vi) / (vj - vi)) * (uj - ui));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = xs[k] + 1.6, b = xs[k + 1] - 1.6;
        if (b - a < 3) continue;
        const gm = new THREE.BoxGeometry(b - a, 0.45, 0.42);
        const n = gm.attributes.position.count, top = new Float32Array(n), base = new Float32Array(n), fc = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { top[i] = gm.attributes.position.getY(i) > 0 ? 1 : 0; fc.set([col.r, col.g, col.b], i * 3); }
        gm.translate((a + b) / 2, y + 0.15 + 0.225, -v);
        for (let i = 0; i < n; i++) base[i] = y + 0.15;
        gm.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
        gm.setAttribute('aBase', new THREE.BufferAttribute(base, 1));
        gm.setAttribute('aFlower', new THREE.BufferAttribute(fc, 3));
        rows.push(gm);
      }
    }
  });
  const tu = { uLeaf: { value: 0 } };
  const tulipMat = mat({ color: '#ffffff', roughness: 0.8 }, (shader) => {
    shader.uniforms.uLeaf = tu.uLeaf;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTop; attribute float aBase; attribute vec3 aFlower; varying float vTop; varying vec3 vFlower; varying vec3 vWq; uniform float uLeaf;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTop = aTop * step(0.5, normal.y); vFlower = aFlower; // flowers on the top face, leaves and stems down the sides
        // leaves come up in March, gone by June; out of season the rows sink under the bare soil
        transformed.y = aBase - 0.08 * (1.0 - uLeaf) + (transformed.y - aBase) * uLeaf;
        vWq = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uBloom; uniform float uLeaf; varying float vTop; varying vec3 vFlower; varying vec3 vWq;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 leafC = vec3(0.07, 0.19, 0.045); // linear
        float sp = fract(sin(dot(floor(vWq.xz * 7.0), vec2(12.9898, 78.233))) * 43758.5); // leaves showing between the blooms
        vec3 c = mix(leafC, vFlower, vTop * uBloom.y * mix(1.0, step(0.25, sp), 1.0 - smoothstep(30.0, 90.0, distance(cameraPosition, vWq))));
        diffuseColor.rgb = mix(vec3(0.16, 0.11, 0.07), c, uLeaf);`);
  });
  tulipMat.customProgramCacheKey = () => 'tulip-rows';
  if (rows.length) {
    const merged = BufferGeometryUtils.mergeGeometries(rows);
    for (const g of rows) g.dispose();
    const m = M(merged, tulipMat, 0, 0, 0, 0, false);
    m.userData.dynamic = true; // custom attributes: keep out of the static merge
    root.add(m);
  }
  dynamic.tulip = { update(season) { const d = season.doy; tu.uLeaf.value = Math.max(0, Math.min(1, (d - 62) / 16, (165 - d) / 25)); } };

  // ---------- paths draped on the slope, fountain roundabouts on the axis
  for (const [line, w] of PATHS) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ua, va] = line[i], [ub, vb] = line[i + 1], len = Math.hypot(ub - ua, vb - va);
      const n = Math.max(1, Math.ceil(len / 6)), ry = Math.atan2(vb - va, ub - ua);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, u = ua + (ub - ua) * (t0 + t1) / 2, v = va + (vb - va) * (t0 + t1) / 2;
        const y0 = gL(ua + (ub - ua) * t0, va + (vb - va) * t0), y1 = gL(ua + (ub - ua) * t1, va + (vb - va) * t1);
        const seg = add(box(len / n + 0.4, 0.3, w), P.paving, u, (y0 + y1) / 2 - 0.2, v, ry, false);
        seg.rotation.z = Math.atan2(y1 - y0, len / n);
        seg.rotation.order = 'YZX';
      }
    }
  }
  for (const [u, v, r] of ROUNDABOUTS) {
    const y = gL(u, v);
    add(cyl(r + 1.2, r + 1.2, 0.4, 28), P.paving, u, y - 0.2, v, 0, false);
    add(lathe([[r - 0.45, 0], [r, 0], [r, 0.6], [r - 0.45, 0.6], [r - 0.45, 0]], 32), rim, u, y - 0.2, v, 0, false);
    add(cyl(r - 0.4, r - 0.4, 0.5, 28), P.channel, u, y - 0.2, v, 0, false);
    add(cyl(0.5, 0.35, 1.1, 10), kerb, u, y + 0.3, v);
    const [x, z] = F.W(u, v);
    dynamic.fountains.push([x, y + 1.4, z, r > 6 ? 3.2 : 2.2]);
  }

  // ---------- trees and lamps: cypress up the cross paths, blossom and willow along the axis, chinars round the edge
  const tree = (type, u, v, s) => { const [x, z] = F.W(u, v); veg.add(type, x, z, s); };
  for (const [line, w] of PATHS) {
    const axis = w >= 6;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ua, va] = line[i], [ub, vb] = line[i + 1], len = Math.hypot(ub - ua, vb - va);
      const nu = -(vb - va) / len, nv = (ub - ua) / len;
      for (let t = 6; t < len - 4; t += axis ? 14 : 11) {
        const u = ua + ((ub - ua) * t) / len, v = va + ((vb - va) * t) / len;
        if (ROUNDABOUTS.some(([cu, cv, r]) => Math.hypot(u - cu, v - cv) < r + 6)) continue;
        for (const s of [-1, 1]) {
          const pu = u + nu * (w / 2 + 2) * s, pv = v + nv * (w / 2 + 2) * s;
          if (BEDS.some((b) => inPolygon(b, pu, pv))) continue;
          if (axis) tree(rnd() < 0.6 ? 'orchard' : 'willow', pu, pv, 0.7 + rnd() * 0.3);
          else if (w >= 4) tree('cypress', pu, pv, 0.7 + rnd() * 0.2);
          else if (rnd() < 0.4) tree('orchard', pu, pv, 0.65 + rnd() * 0.3);
        }
        if (axis && Math.round(t / 14) % 2 === 0) {
          const pu = u + nu * (w / 2 + 0.6), pv = v + nv * (w / 2 + 0.6), y = gL(pu, pv);
          add(cyl(0.09, 0.07, 4.2, 6), P.black, pu, y, pv, 0, false);
          add(box(0.35, 0.5, 0.35), P.glass, pu, y + 4.2, pv, 0, false);
          const [x, z] = F.W(pu, pv);
          lights.add(x, y + 4.4, z, '#ffd9a0', 0.6, 0);
        }
      }
    }
  }
  for (let i = 0; i < OUTLINE.length; i++) {
    const [ua, va] = OUTLINE[i], [ub, vb] = OUTLINE[(i + 1) % OUTLINE.length], len = Math.hypot(ub - ua, vb - va);
    for (let t = 8; t < len; t += 24) {
      const u = ua + ((ub - ua) * t) / len, v = va + ((vb - va) * t) / len;
      if (u > 140 || v > 60) continue; // the wooded upper corner keeps its own trees
      tree(rnd() < 0.7 ? 'chinar' : 'poplar', u, v, 0.7 + rnd() * 0.3);
    }
  }
  const outlineW = OUTLINE.map(([u, v]) => F.W(u, v));
  exclusions.push({ poly: outlineW, pad: 6 });
  // random trees stay out of the beds and the open lawns of the bedded part of the garden
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => { const [u, v] = F.L(x, z); return u < 135 && v < 50 && inPolygon(OUTLINE, u, v); });
  const l = by.tulip;
  if (l) { const y = gL(-60, -60); l.labelY = y + 16; l.labelH = 12; }
}
