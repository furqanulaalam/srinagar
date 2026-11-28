// Ghanta Ghar, the clock tower at Lal Chowk, as renovated by Srinagar Smart City (2021): a red-brick shaft
// in three stages with stone bands and tall arched recesses, the wider timber clock stage with four faces,
// a pagoda eave, two small tiers and a tall spire with the flag. Floodlit in the tricolour at night.
//
// Frame: u = metres along 332.4° (one face of the tower), v = metres to its left, from the middle of the tower.
// Sources:
//  - OpenStreetMap (ODbL): the tower (way 671970123, a 4.8 m square turned 27.6° off north; height=22,
//    brick, red, green pyramidal roof), the clock node 6360951960 (four faces, min_height 19), the round
//    island (way 679193876, r 4.4 m) and the roundabout round it (way 459229369, r 7.7 m).
//  - Photographs on Wikimedia Commons (2024–2026: "Clock tower at Lal Chowk", "Clocktower at Lal Chowk,
//    Srinagar", "Ghanta Ghar clock tower, Lal Chowk, Srinagar" at night, "Clock Tower Lal chowk"): proportions
//    read off the two straight-on views with the 4.8 m shaft as the scale. The shaft rises about 12.5 m to the
//    clock stage, the clock's centre is about 15.5 m up, the eave about 18 m, the spire's tip about 24.5 m
//    and the flagpole about 27.5 m. At night the lower stages are lit green, the top stage white and the
//    clock and roofs saffron. The same photographs show the square: a checker of light and dark grey paving,
//    benches with planters, a timber shelter with a pale roof, timber kiosks, tall lamps.
//  - Esri World Imagery in the square's own frame (245°): the paved square 33 m wide between the two rows
//    of shops, from the tower ~120 m south-west; across the roundabout the big blue-roofed courtyard block
//    and the teal-roofed hall beyond it, which OSM doesn't map.
import * as THREE from 'three';
import { M, box, cyl, taper, pyramid, hipRoof, windowBand, groundRange, axisFrame, archPlate, archBand } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

const ORIGIN = [34.0712725, 74.8106106], BRG = 332.4;
const S = 4.8;                                   // shaft side
const BANDS = [5.6, 9.5, 13.4];                  // tops of the three brick stages
const CLOCK = [13.75, 17.6], CLOCK_Y = 15.65;    // clock stage, centre of the dials

export function buildGhantaGhar({ P, group, by, hAt, veg, lights, dynamic, exclusions }) {
  const l = by.ghantaghar;
  const o = toWorld(ORIGIN[0], ORIGIN[1]);
  const F = axisFrame(o.x, o.z, BRG);
  const y0 = hAt(o.x, o.z);
  const root = F.group(y0);
  root.name = 'ghantaghar';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const ob = M(geo, m, u, y, -v, ry, cast); root.add(ob); return ob; };

  // tricolour floodlighting: each stage's brick glows its own colour after dark
  const brick = (glow) => mat({ color: '#9b4a33', roughness: 0.88, detail: 'brick', emissive: glow, emissiveIntensity: 0 });
  const brickG = brick('#2fd25a'), brickW = brick('#ffe6f0');
  const band = mat({ color: '#cbbfa9', roughness: 0.85, detail: 'stone', detailScale: 2, emissive: '#ffffff', emissiveIntensity: 0 });
  const timber = mat({ color: '#3b2a1f', roughness: 0.7, detail: 'wood', emissive: '#ff8a2a', emissiveIntensity: 0 });
  const roof = mat({ color: '#4a3a2f', roughness: 0.55, metalness: 0.35, detail: 'tin', emissive: '#ff8a2a', emissiveIntensity: 0 });
  const recess = mat({ color: '#2a1e18', roughness: 0.8 });
  const fret = mat({ color: '#b78d5c', roughness: 0.7, emissive: '#ffb066', emissiveIntensity: 0 });
  dynamic.glow.push({ mat: brickG, k: 0.11 }, { mat: brickW, k: 0.09 }, { mat: band, k: 0.06 }, { mat: timber, k: 0.2 }, { mat: roof, k: 0.16 }, { mat: fret, k: 0.35 });

  // the round island in two steps, and the stone base course
  add(cyl(4.5, 4.5, 0.45, 40), P.paving, 0, -0.05, 0, 0, false);
  add(cyl(3.85, 3.85, 0.4, 40), P.greyStone, 0, 0.4, 0, 0, false);
  add(taper(5.5, 5.5, 5.1, 5.1, 0.95), P.greyStone, 0, 0.8, 0);
  const B0 = 1.75;

  // shaft: three stages with corner pilasters and a stone band on each
  let yb = B0;
  BANDS.forEach((top, i) => {
    const m = i < 2 ? brickG : brickW;
    add(box(S, top - yb, S), m, 0, yb, 0);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) add(box(0.62, top - yb, 0.62), m, su * (S / 2 - 0.23), yb, sv * (S / 2 - 0.23));
    add(box(S + 0.38, 0.16, S + 0.38), band, 0, top - 0.16, 0, 0, false);
    add(box(S + 0.6, 0.3, S + 0.6), band, 0, top, 0);
    // a tall arched recess on each face: the door at the foot, windows above
    const [w, y, h] = i === 0 ? [1.5, yb, 3.3] : [1.2, yb + 0.55, 2.75];
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, du = Math.sin(a), dv = Math.cos(a);
      add(archPlate(w, h, 0.08), recess, du * (S / 2 + 0.03), y, dv * (S / 2 + 0.03), a, false);
      add(archBand(w + 0.5, h + 0.28, w, h, 0.1), m, du * (S / 2 + 0.05), y, dv * (S / 2 + 0.05), a, false);
    }
    yb = top + 0.3;
  });

  // clock stage: a timber box a little wider than the shaft, corner posts, the four dials in square frames
  const [c0, c1] = CLOCK, CW = 5.2;
  add(box(CW, c1 - c0, CW), timber, 0, c0, 0);
  for (const su of [-1, 1]) for (const sv of [-1, 1]) add(box(0.4, c1 - c0, 0.4), fret, su * (CW / 2), c0, sv * (CW / 2));
  add(box(CW + 0.3, 0.22, CW + 0.3), fret, 0, c0, 0, 0, false);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffe8b0', emissiveIntensity: 0, roughness: 0.5 });
  const faceGeo = new THREE.PlaneGeometry(3.6, 3.6);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const f = new THREE.Mesh(faceGeo, faceMat);
    f.position.set(Math.sin(a) * (CW / 2 + 0.03), CLOCK_Y, -Math.cos(a) * (CW / 2 + 0.03));
    f.rotation.y = Math.PI - a;
    root.add(f);
  }
  dynamic.clocks.push({ canvas, tex, mat: faceMat, last: -1 });

  // the pagoda eave, two small tiers with fretwork lanterns, the spire, the finial and the flag
  let y = c1;
  add(box(7.1, 0.28, 7.1), fret, 0, y - 0.05, 0, 0, false);
  add(taper(7.1, 7.1, 4.3, 4.3, 1.0), roof, 0, y + 0.2, 0);
  y += 1.2;
  add(box(3.5, 1.05, 3.5), timber, 0, y, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    for (const s of [-0.9, 0, 0.9]) add(box(0.55, 0.65, 0.06), fret, Math.sin(a) * 1.76 + Math.cos(a) * s, y + 0.2, -Math.cos(a) * 1.76 + Math.sin(a) * s, a, false);
  }
  y += 1.05;
  add(taper(4.8, 4.8, 2.6, 2.6, 0.75), roof, 0, y, 0);
  y += 0.75;
  add(box(2.3, 0.6, 2.3), timber, 0, y, 0);
  y += 0.6;
  add(pyramid(2.7, 3.7), roof, 0, y, 0);
  y += 3.7;
  add(new THREE.SphereGeometry(0.2, 12, 8), P.gold, 0, y + 0.05, 0, 0, false);
  add(cyl(0.05, 0.04, 3.0, 6), P.black, 0, y, 0, 0, false);
  const flag = [['#ff9933', 0.4], ['#f4f1ea', 0], ['#138808', -0.4]];
  for (const [c, dy] of flag) add(box(1.9, 0.4, 0.04), mat({ color: c, roughness: 0.9 }), 0.97, y + 2.3 + dy, 0, 0, false);
  add(cyl(0.12, 0.12, 0.05, 12).rotateX(Math.PI / 2), mat({ color: '#1b2f8a', roughness: 0.9 }), 0.97, y + 2.17, 0.03, 0, false);

  // ------------------------------------------------ Lal Chowk square (renovated 2021)
  // Frame Q: u along 245° (south-west down the square), v to its left. The square runs ~120 m south-west from
  // the tower between the two rows of shops, 33 m wide: grey stone paving in a light and dark checker, draped
  // over the ground, with benches and planters down the middle, timber shelters and kiosks, tall lamps.
  const Q = axisFrame(o.x, o.z, 245);
  const rootQ = Q.group(y0);
  rootQ.name = 'lalchowk';
  group.add(rootQ);
  const addQ = (geo, m, u, y, v, ry = 0, cast = true) => { const ob = M(geo, m, u, y, -v, ry, cast); rootQ.add(ob); return ob; };
  const gQ = (u, v) => { const [x, z] = Q.W(u, v); return hAt(x, z) - y0 + 0.14; };
  const SQ = { u0: -9, u1: 124, v0: -16.5, v1: 16.5 }, T = 2.4;
  const light = mat({ color: '#94918a', roughness: 0.88, detail: 'paving' }), dark = mat({ color: '#7b7974', roughness: 0.85, detail: 'paving' });
  /** paving draped over the ground over u0..u1 × v0..v1 in T-metre tiles, checkered between the given materials */
  const drape = ({ u0: U0, u1: U1, v0: V0, v1: V1 }, T, mats) => {
  const tiles = mats.map(() => []);
  for (let u = U0, i = 0; u < U1 - 0.01; u += T, i++) for (let v = V0, j = 0; v < V1 - 0.01; v += T, j++) {
    const u1 = Math.min(U1, u + T), v1 = Math.min(V1, v + T), k = tiles[(i + j) % mats.length];
    const p = [[u, v], [u1, v], [u1, v1], [u, v1]].map(([pu, pv]) => [pu, gQ(pu, pv), -pv]);
    k.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
  }
  tiles.forEach((pos, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { // wind them upwards
      const p = g.attributes.position.array;
      for (let t = 0; t < p.length; t += 9) for (let c = 0; c < 3; c++) { const tmp = p[t + 3 + c]; p[t + 3 + c] = p[t + 6 + c]; p[t + 6 + c] = tmp; }
      g.computeVertexNormals();
    }
    addQ(g, mats[i], 0, 0, 0, 0, false);
  });
  };
  drape(SQ, T, [light, dark]);
  // stone bollards round the island
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, u = Math.cos(a) * 9.6, v = Math.sin(a) * 9.6; addQ(cyl(0.22, 0.2, 0.8, 10), P.greyStone, u, gQ(u, v) - 0.1, v, 0, false); }
  // benches back to back with planters between them, down the middle of the square
  const bench = mat({ color: '#a77a48', roughness: 0.7, detail: 'wood' }), shrub = mat({ color: '#4d6e34', roughness: 0.95, detail: 'lawn' });
  for (let u = 20; u <= 112; u += 11) {
    for (const v of [-2.2, 2.2]) {
      const y = gQ(u, v);
      addQ(box(2.4, 0.08, 0.55), bench, u, y + 0.42, v, 0, false);
      for (const s of [-1, 1]) addQ(box(0.12, 0.42, 0.5), P.greyStone, u + s * 0.95, y, v, 0, false);
    }
    const y = gQ(u + 5.5, 0);
    addQ(box(1.6, 0.55, 1.6), P.greyStone, u + 5.5, y - 0.05, 0, 0, false);
    addQ(box(1.3, 0.6, 1.3), shrub, u + 5.5, y + 0.5, 0, 0, false);
  }
  // two timber shelters with pale pitched roofs, and two carved timber kiosks
  const shelterRoof = mat({ color: '#c99a4e', roughness: 0.7, detail: 'wood' });
  for (const [u, v] of [[34, 10.5], [82, -10.5]]) {
    const y = gQ(u, v);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) addQ(box(0.3, 2.9, 0.3), P.wood, u + su * 2.8, y, v + sv * 1.9, 0, false);
    addQ(hipRoof(8.2, 6, 1.4), shelterRoof, u, y + 2.9, v);
    addQ(box(5, 0.08, 0.5), bench, u, y + 0.42, v, 0, false);
  }
  for (const [u, v] of [[56, -11.5], [100, 11.5]]) {
    const y = gQ(u, v);
    addQ(box(4.2, 2.8, 3), mat({ color: '#9a7046', roughness: 0.7, detail: 'wood' }), u, y, v);
    addQ(hipRoof(5, 3.8, 1.2), P.wood, u, y + 2.8, v);
  }
  // tall lamps along both sides
  for (let u = 16; u <= 120; u += 26) for (const v of [-13, 13]) {
    const y = gQ(u, v);
    addQ(cyl(0.13, 0.08, 8, 8), P.black, u, y, v, 0, false);
    addQ(box(0.5, 0.6, 0.5), P.glass, u, y + 8, v, 0, false);
    const [x, z] = Q.W(u, v);
    lights.add(x, y0 + y + 8.1, z, '#ffd9a0', 0.8, 0);
  }
  const inSquare = (x, z, pad = 0) => { const [u, v] = Q.L(x, z); return u > SQ.u0 - pad && u < SQ.u1 + pad && v > SQ.v0 - pad && v < SQ.v1 + pad; };

  // ------------------------------------------------ the market blocks north of the square (not in OSM; read off
  // the imagery): the big blue-roofed courtyard block across the roundabout and the teal-roofed hall beyond it
  const plaster = mat({ color: '#d6ccb8', roughness: 0.88, detail: 'stone', detailScale: 2, emissive: '#fff0d2', emissiveIntensity: 0 });
  const shutters = mat({ color: '#5d5a55', roughness: 0.6, metalness: 0.3 });
  const win = mat({ color: '#2b2722', roughness: 0.6, emissive: '#ffdca6', emissiveIntensity: 0 });
  const blueTin = mat({ color: '#3a759b', roughness: 0.5, metalness: 0.4, detail: 'tin' }), tealTin = mat({ color: '#3d8a7c', roughness: 0.5, metalness: 0.4, detail: 'tin' });
  dynamic.glow.push({ mat: plaster, k: 0.12 }, { mat: win, k: 0.8 });
  const block = (u0, u1, v0, v1, storeys, roofM) => {
    const w = u1 - u0, d = v1 - v0, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const [x, z] = Q.W(uc, vc);
    const y = groundRange(hAt, x, z, w, d, Q.rot, 3).lo - y0;
    const g = new THREE.Group(); g.position.set(uc, y, -vc); rootQ.add(g);
    const h = 3.4 + (storeys - 1) * 3.3;
    g.add(M(box(w, h + 1, d), plaster, 0, -1, 0));
    g.add(M(box(w + 0.1, 2.6, d + 0.1), shutters, 0, 0.2, 0, 0, false));
    for (let k = 1; k < storeys; k++) windowBand(g, win, w + 0.06, d + 0.06, 3.4 + (k - 1) * 3.3 + 0.8, 1.6, 3.2);
    g.add(M(hipRoof(w + 1, d + 1, Math.min(w, d) * 0.18), roofM, 0, h, 0));
  };
  for (const [u0, u1, v0, v1] of [[-82, -65, -74.5, -8], [-27, -10, -74.5, -8], [-65, -27, -23, -8], [-65, -27, -74.5, -63]]) block(u0, u1, v0, v1, 3, blueTin);
  drape({ u0: -65, u1: -27, v0: -63, v1: -23 }, 6, [mat({ color: '#a39a86', roughness: 0.95, detail: 'paving' })]); // the dusty yard inside
  block(-158.6, -115.4, -35, -8, 2, tealTin);

  exclusions.push({ x: 0, z: 0, r: 0, procOnly: true, test: (x, z) => inSquare(x, z, 2) || Math.hypot(x - o.x, z - o.z) < 12 });
  exclusions.push({ x: 0, z: 0, r: 0, test: (x, z) => { const [u, v] = Q.L(x, z); return (u > -84 && u < -8 && v > -76 && v < -6) || (u > -160 && u < -114 && v > -37 && v < -6); } });
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inSquare(x, z, 3) || Math.hypot(x - o.x, z - o.z) < 12);
  l.labelY = y0; l.labelH = 30;
  lights.add(o.x, y0 + CLOCK_Y, o.z, '#fff0c8', 0.8, 0);
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
/** a white dial with black Roman numerals in a dark square frame, showing IST (or the time machine's time) */
export function drawClock(canvas, ms) {
  const g = canvas.getContext('2d');
  const d = new Date(ms + 5.5 * 3600e3);
  const h = d.getUTCHours() % 12, m = d.getUTCMinutes();
  g.fillStyle = '#2b2019'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b78d5c'; g.lineWidth = 4; g.strokeRect(6, 6, 244, 244);
  // gilt spandrels in the corners
  g.fillStyle = '#8a6a44';
  for (const [x, y] of [[18, 18], [238, 18], [18, 238], [238, 238]]) { g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1d1712'; g.lineWidth = 6; g.stroke();
  g.lineWidth = 2; g.beginPath(); g.arc(128, 128, 80, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#1d1712'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 21px Georgia, serif';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.save(); g.translate(128 + Math.sin(a) * 95, 128 - Math.cos(a) * 95); g.rotate(a); g.fillText(ROMAN[i], 0, 0); g.restore();
  }
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const a = (i / 60) * Math.PI * 2;
    g.fillRect(128 + Math.sin(a) * 78 - 1.5, 128 - Math.cos(a) * 78 - 1.5, 3, 3);
  }
  const hand = (a, len, w) => { g.save(); g.translate(128, 128); g.rotate(a); g.fillRect(-w / 2, -len, w, len + 14); g.restore(); };
  hand(((h + m / 60) / 12) * Math.PI * 2, 56, 9);
  hand((m / 60) * Math.PI * 2, 84, 5);
  g.beginPath(); g.arc(128, 128, 8, 0, Math.PI * 2); g.fill();
}
