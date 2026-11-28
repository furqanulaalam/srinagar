// Tyndale Biscoe School and Mallinson Girls School share the old mission campus at Sheikh Bagh, right
// behind the Ghanta Ghar at Lal Chowk. The campus outline and every school block come from
// OpenStreetMap; how they look follows photographs of the campus:
//  - Biscoe: warm brick blocks half-buried in ivy (crimson in autumn, bare stems in winter), round-arched
//    ground floors, deep open timber galleries upstairs with cream rails, low mint-green tin roofs with
//    deep brown eaves, gabled dormers and the school flags. The block on the street is buff brick with a
//    saw-tooth row of gables and the white "TYNDALE-BISCOE SCHOOL" board. A row of cypresses and a red
//    railing line the big dusty ground; the swimming pool lies between the ground and the long block.
//  - Mallinson: brick-red painted blocks with white grid windows, colourful doors, green roofs with small
//    gablets, a red steel stair up to an open gallery, a three-storey block whose stair tower carries a
//    mural, a basketball court, the red gates with the chinar-leaf badge, and the Mallinson ground with
//    a terraced stand at each end.
import * as THREE from 'three';
import { M, box, cyl, pyramid, hipRoof, lathe, arcade, groundRange, inPolygon, nearPolygon } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

// "Tyndale Biscoe and Mallinson School" grounds, OSM way 168163784
const CAMPUS = [
  [34.071908, 74.812891], [34.071894, 74.812834], [34.07163, 74.811793], [34.071607, 74.811733], [34.071538, 74.81154],
  [34.07148, 74.811464], [34.071404, 74.811239], [34.071311, 74.811148], [34.071197, 74.811225], [34.071132, 74.811025],
  [34.071087, 74.811054], [34.071057, 74.810953], [34.070951, 74.810694], [34.070682, 74.810855], [34.070557, 74.811059],
  [34.070372, 74.811385], [34.070113, 74.811576], [34.069778, 74.811859], [34.06935, 74.812422], [34.069739, 74.813062],
  [34.069818, 74.813212], [34.070394, 74.812871], [34.070405, 74.812891], [34.07053, 74.813073], [34.070723, 74.813079],
  [34.070858, 74.813371],
];
const BOYS = toWorld(34.0710098, 74.8115618); // "Biscoe Boys School", OSM node
const GIRLS = toWorld(34.0700748, 74.8118672); // "Mallinson Girls School", OSM node
// the big Biscoe ground: the largest open, grid-aligned rectangle on the campus (found offline from the OSM footprints)
const FIELD = { x: -2066, z: 2635, w: 100, d: 68, ry: (121 * Math.PI) / 180 };
// the Mallinson ground and the swimming pool, from satellite imagery, fitted offline to the free space either
// side of the long block between the two grounds (the campus grid runs at a bearing of 149°)
const GRID = (-59 * Math.PI) / 180;
const GROUND = { x: -2123.4, z: 2696.5, w: 50, d: 36, ry: GRID };
const POOL = { x: -2082.8, z: 2687.7, w: 25, d: 9.5, ry: GRID };
// the Biscoe main gate opens off Residency Road ~65 m east of the Ghanta Ghar, where the OSM footway
// enters the campus; the saw-tooth high-school block runs along the road just east of it
const TBS_GATE = toWorld(34.071356, 74.811325);

/** minimum-area oriented rectangle of [[x, z]...]: centre, size (w along local x), angle a (ry = -a), fill ratio */
function orientedRect(pts) {
  let r = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const a = Math.atan2(bz - az, bx - ax), c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [px, pz] of pts) {
      const u = px * c + pz * s, v = -px * s + pz * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!r || area < r.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      r = { area, a, w: u1 - u0, d: v1 - v0, cx: cu * c - cv * s, cz: cu * s + cv * c };
    }
  }
  let A = 0;
  for (let i = 0; i < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length]; A += ax * bz - bx * az; }
  r.fill = Math.abs(A / 2) / r.area;
  return r;
}

/** split an L / T / U shaped footprint into rectangular wings sharing the footprint's orientation */
function wingsOf(pts) {
  const R = orientedRect(pts);
  if (R.fill > 0.88) return [R];
  const c = Math.cos(R.a), s = Math.sin(R.a);
  const loc = pts.map(([x, z]) => [(x - R.cx) * c + (z - R.cz) * s, -(x - R.cx) * s + (z - R.cz) * c]);
  const scan = (alongU) => {
    const L = alongU ? R.w : R.d, X = alongU ? R.d : R.w;
    const groups = [];
    let open = false;
    for (let t = -L / 2 + 0.5; t < L / 2; t += 1) {
      let lo = Infinity, hi = -Infinity;
      for (let q = -X / 2 + 0.25; q < X / 2; q += 0.5) {
        if (inPolygon(loc, alongU ? t : q, alongU ? q : t)) { lo = Math.min(lo, q - 0.25); hi = Math.max(hi, q + 0.25); }
      }
      if (hi <= lo) { open = false; continue; }
      const g = groups[groups.length - 1];
      if (open && Math.abs(lo - g.lo) < 1.5 && Math.abs(hi - g.hi) < 1.5) g.t1 = t + 0.5;
      else { groups.push({ t0: t - 0.5, t1: t + 0.5, lo, hi }); open = true; }
    }
    // slivers (< 4 m) fold into their neighbour
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.t1 - g.t0 >= 4 || groups.length === 1) continue;
      const n = groups[i - 1] || groups[i + 1];
      n.t0 = Math.min(n.t0, g.t0); n.t1 = Math.max(n.t1, g.t1);
      groups.splice(i--, 1);
    }
    return groups.map((g) => {
      const u = alongU ? (g.t0 + g.t1) / 2 : (g.lo + g.hi) / 2, v = alongU ? (g.lo + g.hi) / 2 : (g.t0 + g.t1) / 2;
      return { a: R.a, w: alongU ? g.t1 - g.t0 : g.hi - g.lo, d: alongU ? g.hi - g.lo : g.t1 - g.t0, cx: R.cx + u * c - v * s, cz: R.cz + u * s + v * c };
    });
  };
  const A = scan(true), B = scan(false);
  const best = B.length < A.length ? B : A;
  return best.length ? best : [R];
}

/** rectangle test: r = { x, z, w, d, ry } in three.js convention (local x → (cos ry, -sin ry)) */
const inRectR = (r, x, z, pad = 0) => {
  const c = Math.cos(r.ry), s = Math.sin(r.ry), dx = x - r.x, dz = z - r.z;
  return Math.abs(dx * c - dz * s) < r.w / 2 + pad && Math.abs(dx * s + dz * c) < r.d / 2 + pad;
};

// ------------------------------------------------------------------------------------- painted textures
function canvasTex(w, h, draw, aniso) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
/** text set along a circular arc (clockwise when top = true) */
function arcText(g, text, cx, cy, r, mid, top, font, color) {
  g.save();
  g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text], widths = chars.map((ch) => g.measureText(ch).width + 2);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = mid - ((top ? 1 : -1) * total) / r / 2;
  for (let i = 0; i < chars.length; i++) {
    const da = widths[i] / r;
    const ac = a + ((top ? 1 : -1) * da) / 2;
    g.save();
    g.translate(cx + r * Math.cos(ac), cy + r * Math.sin(ac));
    g.rotate(ac + (top ? Math.PI / 2 : -Math.PI / 2));
    g.fillText(chars[i], 0, 0);
    g.restore();
    a += (top ? 1 : -1) * da;
  }
  g.restore();
}
/** a Kashmiri heart-shaped paddle blade + shaft, pointing up, centred at (0, 0) */
function paddlePath(g, len) {
  const T = len / 2, bl = len * 0.42, bw = len * 0.2;
  g.beginPath();
  g.moveTo(0, -T + bl * 1.02);
  g.bezierCurveTo(bw * 0.55, -T + bl * 1.1, bw * 0.62, -T + bl * 0.35, 0, -T);
  g.bezierCurveTo(-bw * 0.62, -T + bl * 0.35, -bw * 0.55, -T + bl * 1.1, 0, -T + bl * 1.02);
  g.closePath();
  g.fill();
  g.fillRect(-len * 0.025, -T + bl * 0.95, len * 0.05, len - bl * 0.95);
  g.beginPath(); g.arc(0, T, len * 0.04, 0, Math.PI * 2); g.fill();
}
/** the Biscoe badge: a maroon shield, "IN ALL THINGS BE MEN", two crossed paddles, C.M.S. */
function biscoeCrest(aniso) {
  return canvasTex(512, 600, (g, W, H) => {
    const shield = () => {
      g.beginPath();
      g.moveTo(24, 24); g.lineTo(W - 24, 24); g.lineTo(W - 24, H * 0.55);
      g.bezierCurveTo(W - 24, H * 0.8, W * 0.66, H * 0.9, W / 2, H - 16);
      g.bezierCurveTo(W * 0.34, H * 0.9, 24, H * 0.8, 24, H * 0.55);
      g.closePath();
    };
    shield(); g.fillStyle = '#f4efe6'; g.fill();
    g.save(); g.translate(W / 2, H / 2); g.scale(0.93, 0.94); g.translate(-W / 2, -H / 2);
    shield(); g.fillStyle = '#9c1c2e'; g.fill(); g.restore();
    g.fillStyle = '#f7f2ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 54px Georgia, "Times New Roman", serif';
    g.fillText('IN ALL THINGS', W / 2, 96);
    g.fillText('BE MEN', W / 2, 156);
    g.fillStyle = '#e9a58c';
    for (const k of [-1, 1]) { g.save(); g.translate(W / 2, 335); g.rotate(k * 0.62); paddlePath(g, 300); g.restore(); }
    g.fillStyle = '#f7f2ea'; g.font = '700 44px Georgia, "Times New Roman", serif';
    g.fillText('C.M.S.', W / 2, 520);
  }, aniso);
}
/** the Mallinson badge: an orange chinar leaf over an open book inside a ringed roundel */
function mallinsonCrest(aniso) {
  return canvasTex(512, 512, (g, W) => {
    const c = W / 2;
    g.fillStyle = '#fbf7ee'; g.beginPath(); g.arc(c, c, 250, 0, Math.PI * 2); g.fill();
    g.lineWidth = 16; g.strokeStyle = '#e07a1f'; g.beginPath(); g.arc(c, c, 236, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 6; g.strokeStyle = '#25408f'; g.beginPath(); g.arc(c, c, 168, 0, Math.PI * 2); g.stroke();
    arcText(g, 'THE MALLINSON SCHOOL', c, c, 200, -Math.PI / 2, true, '700 40px Georgia, serif', '#e07a1f');
    arcText(g, 'SRINAGAR KASHMIR', c, c, 200, Math.PI / 2, false, '700 38px Georgia, serif', '#e07a1f');
    // chinar leaf: five pointed lobes
    g.fillStyle = '#e8741c';
    g.beginPath();
    const lobes = [[-90, 120], [-35, 104], [-145, 104], [20, 80], [-200, 80]];
    g.moveTo(c, c + 70);
    for (const [deg, r] of lobes.sort((a, b) => a[0] - b[0])) {
      const a = (deg * Math.PI) / 180;
      g.lineTo(c + Math.cos(a - 0.22) * r * 0.55, c - 10 + Math.sin(a - 0.22) * r * 0.55);
      g.lineTo(c + Math.cos(a) * r, c - 10 + Math.sin(a) * r);
      g.lineTo(c + Math.cos(a + 0.22) * r * 0.55, c - 10 + Math.sin(a + 0.22) * r * 0.55);
    }
    g.closePath(); g.fill();
    g.fillRect(c - 4, c + 40, 8, 60); // stalk
    // open book
    g.fillStyle = '#ffffff'; g.strokeStyle = '#25408f'; g.lineWidth = 4;
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(c, c + 20); g.quadraticCurveTo(c + k * 30, c + 8, c + k * 62, c + 16); g.lineTo(c + k * 62, c + 58); g.quadraticCurveTo(c + k * 30, c + 50, c, c + 62); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#25408f'; g.font = '600 26px Georgia, serif'; g.textAlign = 'center';
    g.fillText('FAITHFUL IN THE LEAST', c, c + 118);
    g.font = '600 20px Georgia, serif'; g.fillText('C.N.I.', c, c - 140);
  }, aniso);
}
/** the colourful mural on the Mallinson stair tower: sun, mountains, chinar leaves, a lake, books */
function muralTex(aniso) {
  return canvasTex(256, 1024, (g, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#5fa8d8'); sky.addColorStop(0.45, '#bfe3f0'); sky.addColorStop(0.62, '#79b85a'); sky.addColorStop(1, '#2f7d8f');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f6c437'; g.beginPath(); g.arc(W * 0.62, 150, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, 520); g.lineTo(70, 380); g.lineTo(130, 470); g.lineTo(190, 360); g.lineTo(W, 500); g.lineTo(W, 560); g.lineTo(0, 560); g.fill();
    g.fillStyle = '#6c7f9a'; g.beginPath(); g.moveTo(0, 560); g.lineTo(80, 450); g.lineTo(150, 540); g.lineTo(220, 440); g.lineTo(W, 520); g.lineTo(W, 600); g.lineTo(0, 600); g.fill();
    const leaf = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); };
    leaf(60, 680, 46, '#d94a24'); leaf(190, 740, 40, '#f08a1c'); leaf(110, 820, 36, '#b8261f');
    g.fillStyle = '#ffffff'; g.fillRect(40, 900, 80, 60); g.fillRect(136, 900, 80, 60);
    g.fillStyle = '#e9468a'; g.fillRect(40, 960, 176, 14);
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3;
    for (let y = 610; y < 640; y += 8) { g.beginPath(); g.moveTo(10, y); g.lineTo(W - 10, y + 4); g.stroke(); }
  }, aniso);
}

export function buildSchools(ctx) {
  const { app, P, group, by, hAt, lights, dynamic, exclusions, veg } = ctx;
  const { osm } = app;
  const glowOf = (m, k) => dynamic.glow.push({ mat: m, k });
  const aniso = app.renderer?.capabilities?.getMaxAnisotropy?.() ?? 8;

  const poly = CAMPUS.map(([la, lo]) => { const w = toWorld(la, lo); return [w.x, w.z]; });
  let pcx = 0, pcz = 0;
  for (const [x, z] of poly) { pcx += x; pcz += z; }
  pcx /= poly.length; pcz /= poly.length;
  // keep the generic city out of the campus (OSM footprints inside, procedural houses inside or on the wall)
  exclusions.push({ x: pcx, z: pcz, r: 0, poly, pad: 7 });

  // ---------------------------------------------------------------- materials
  // ivy on the walls follows the chinars through the year: green, crimson in Harud, bare stems in winter
  const ivy = (amount) => (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLeafColor; uniform float uLeafAmount;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (abs(vDN.y) < 0.5) {
          float hc = vDW.x * 0.83 + vDW.z * 0.56;
          float big = dNoise(vec2(hc * 0.07, 1.3)) * 0.65 + dNoise(vec2(hc * 0.21, vDW.y * 0.08)) * 0.35;
          float fine = dNoise(vec2(hc, vDW.y) * 0.9) * 0.6 + dNoise(vec2(hc, vDW.y) * 3.1) * 0.4;
          float cover = smoothstep(0.47, 0.53, big + fine * 0.25 - 0.08) * ${amount.toFixed(2)};
          float leafy = uLeafAmount;
          vec3 leaves = uLeafColor * mix(0.32, 0.7, fine);
          vec3 stems = vec3(0.10, 0.075, 0.055);
          float fadeI = 1.0 - smoothstep(500.0, 1800.0, distance(cameraPosition, vDW));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(stems, leaves, leafy), cover * mix(0.4, 1.0, leafy) * mix(0.7, 1.0, fadeI));
        }`);
  };
  const tbsBrick = mat({ color: '#8f4c36', roughness: 0.88, detail: 'brick' }, ivy(0.95));
  const tbsBuff = mat({ color: '#a98d70', roughness: 0.88, detail: 'brick' }, ivy(0.55));
  const streetBrick = mat({ color: '#9c8a74', roughness: 0.9, detail: 'brick' });
  const mgsRed = mat({ color: '#b8442e', roughness: 0.82 });
  const mgsYellow = mat({ color: '#d8b35c', roughness: 0.82 });
  const greyPlaster = mat({ color: '#9b978e', roughness: 0.92 });
  const streetWall = mat({ color: '#8f969a', roughness: 0.9 });
  const gateMaroon = mat({ color: '#6e1f24', roughness: 0.5, metalness: 0.2 });
  const concrete = mat({ color: '#b7b1a6', roughness: 0.9, detail: 'paving' });
  const timber = mat({ color: '#4a2e1d', roughness: 0.7, detail: 'wood' });
  const creamRail = mat({ color: '#e3d6a4', roughness: 0.6 });
  const redSteel = mat({ color: '#b5302a', roughness: 0.5, metalness: 0.3 });
  const yellowPaint = mat({ color: '#e2b72d', roughness: 0.55 });
  const blueDoor = mat({ color: '#2f5f9e', roughness: 0.55 });
  const whiteFrame = mat({ color: '#f1efe8', roughness: 0.6 });
  const greenFrame = mat({ color: '#2f5a37', roughness: 0.6 });
  const glass = mat({ color: '#1a252d', roughness: 0.1, metalness: 0.55, emissive: '#ffc070', emissiveIntensity: 0 });
  glowOf(glass, 0.05); // a few lamps left on in the hostel and the staff rooms
  const arch = mat({ color: '#231d19', roughness: 0.9 });
  const roofTBS = mat({ color: '#4f9e63', roughness: 0.45, metalness: 0.45, detail: 'tin' });
  const roofMGS = mat({ color: '#3f8a55', roughness: 0.45, metalness: 0.45, detail: 'tin' });
  const iron = mat({ color: '#1c1e21', roughness: 0.45, metalness: 0.6 });
  const hedge = mat({ color: '#2f5126', roughness: 0.95, detail: 'lawn' });
  const cypressMat = mat({ color: '#1f3a1f', roughness: 0.95, detail: 'lawn' });
  const cageMat = mat({ color: '#2f7a3a', roughness: 0.6 });
  const hoopMat = mat({ color: '#e0621c', roughness: 0.5 });
  const lineWhite = mat({ color: '#f4f4ee', roughness: 0.8 });
  const terrace = mat({ color: '#b0683f', roughness: 0.9, detail: 'paving' });
  const courtMat = mat({ color: '#9a8f80', roughness: 0.85 });
  const poolTile = mat({ color: '#9fd3dc', roughness: 0.5 });
  const poolWater = mat({ color: '#2e9fb4', roughness: 0.05, metalness: 0, envMapIntensity: 1.4 });
  const flagY = mat({ color: '#f2c21b', roughness: 0.9, side: THREE.DoubleSide });
  const flagR = mat({ color: '#c0262c', roughness: 0.9, side: THREE.DoubleSide });
  const pitch = mat({ color: '#6d8a3e', roughness: 0.95 }, (shader) => {
    // a well-used ground: worn, dusty patches between the grass, faint mowing stripes
    const dir = new THREE.Vector2(Math.cos(FIELD.ry), -Math.sin(FIELD.ry));
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPW; uniform vec3 uGrassColor;
        float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float pN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(pH(i), pH(i + vec2(1, 0)), f.x), mix(pH(i + vec2(0, 1)), pH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 q = vPW.xz;
          float k = dot(q - vec2(${FIELD.x.toFixed(1)}, ${FIELD.z.toFixed(1)}), vec2(${dir.x.toFixed(5)}, ${dir.y.toFixed(5)}));
          float st = step(0.5, fract(k / 9.2 + 0.5));
          float fade = 1.0 - smoothstep(500.0, 2200.0, distance(cameraPosition, vPW));
          vec3 grass = mix(diffuseColor.rgb, uGrassColor, 0.6);
          float worn = smoothstep(0.55, 0.72, pN(q * 0.06) * 0.7 + pN(q * 0.31) * 0.3);
          vec3 dust = vec3(0.25, 0.155, 0.075);
          diffuseColor.rgb = mix(grass * mix(1.0, mix(0.94, 1.05, st), fade), dust, worn * 0.85) * (0.9 + 0.2 * pN(q * 1.7));
        }`);
  });

  /** a signboard: crisp canvas lettering, softly lit after dark */
  const signMaterial = (draw) => {
    const tex = canvasTex(2048, 288, draw, aniso);
    const m = mat({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.55 });
    glowOf(m, 0.32);
    return m;
  };
  const crestImgTBS = biscoeCrest(aniso), crestImgMGS = mallinsonCrest(aniso);
  const tbsSign = signMaterial((g, W, H) => {
    g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#9c1c2e'; g.lineWidth = 8; g.strokeRect(14, 14, W - 28, H - 28);
    g.drawImage(crestImgTBS.image, 60, 40, 180, 211); g.drawImage(crestImgTBS.image, W - 240, 40, 180, 211);
    g.fillStyle = '#9c1c2e'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 118px Georgia, "Times New Roman", serif';
    g.fillText('TYNDALE-BISCOE SCHOOL', W / 2, 118, 1500);
    g.font = '700 46px Georgia, "Times New Roman", serif';
    g.fillText('SHEIKH BAGH, SRINAGAR  ·  ESTABLISHED 1880', W / 2, 226, 1500);
  });
  const mgsSign = signMaterial((g, W, H) => {
    g.fillStyle = '#efe6cf'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#6b2a1f'; g.lineWidth = 8; g.strokeRect(14, 14, W - 28, H - 28);
    g.drawImage(crestImgMGS.image, 50, 24, 240, 240); g.drawImage(crestImgMGS.image, W - 290, 24, 240, 240);
    g.fillStyle = '#6b2a1f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 128px Georgia, "Times New Roman", serif';
    g.fillText('THE MALLINSON SCHOOL', W / 2, 126, 1420);
    g.font = '700 44px Georgia, "Times New Roman", serif';
    g.fillText('SHEIKH BAGH, SRINAGAR  ·  FAITHFUL IN THE LEAST', W / 2, 230, 1420);
  });
  const badge = (tex) => {
    const m = mat({ map: tex, transparent: false, alphaTest: 0.5, roughness: 0.6, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0 });
    glowOf(m, 0.2);
    return m;
  };
  const crestTBS = badge(crestImgTBS), crestMGS = badge(crestImgMGS);
  const mural = mat({ map: muralTex(aniso), roughness: 0.75 });

  // ---------------------------------------------------------------- facade helpers
  /** put an object at face-local (u along the wall, y, t out of the wall) */
  const onFace = (g, f, obj, u, y, t) => {
    const c = Math.cos(f.ry), s = Math.sin(f.ry), zz = f.half + t;
    obj.position.set(f.ox + u * c + zz * s, y, f.oz - u * s + zz * c);
    obj.rotation.y = f.ry;
    g.add(obj);
    return obj;
  };
  const part = (g, f, geo, m, u, y, t) => onFace(g, f, M(geo, m, 0, 0, 0, 0, false), u, y, t);
  const toW = (g, lx, ly, lz) => {
    const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
    return [g.position.x + lx * c + lz * s, g.position.y + ly, g.position.z - lx * s + lz * c];
  };
  const WG = {
    glass: new THREE.BoxGeometry(1.12, 1.62, 0.16),
    v: new THREE.BoxGeometry(0.08, 1.7, 0.22),
    h: new THREE.BoxGeometry(1.2, 0.08, 0.22),
    sill: new THREE.BoxGeometry(1.5, 0.12, 0.34),
    frame: new THREE.BoxGeometry(1.36, 1.84, 0.12),
    lower: new THREE.BoxGeometry(1.12, 0.62, 0.2),
  };
  /** casement window: kind 'tbs' (dark timber, 2 × 3 panes), 'street' (green frame, yellow lower panel), 'mgs' (white grid) */
  function windowAt(g, f, u, y, kind) {
    const fm = kind === 'mgs' ? whiteFrame : kind === 'street' ? greenFrame : timber;
    part(g, f, WG.frame, fm, u, y + 0.92, 0.06);
    part(g, f, WG.glass, glass, u, y + 0.92, 0.08);
    if (kind === 'street') part(g, f, WG.lower, yellowPaint, u, y + 0.42, 0.1);
    part(g, f, WG.v, fm, u, y + 0.92, 0.1);
    const rows = kind === 'mgs' ? [0.5, 1.05, 1.5] : [1.2];
    for (const r of rows) part(g, f, WG.h, fm, u, y + r, 0.1);
    if (kind === 'mgs') for (const du of [-0.3, 0.3]) part(g, f, WG.v, fm, u + du, y + 0.92, 0.1);
    part(g, f, WG.sill, kind === 'mgs' ? whiteFrame : concrete, u, y - 0.04, 0.14);
  }
  function doorAt(g, f, u, m, w = 1.6) {
    part(g, f, new THREE.BoxGeometry(w + 0.3, 2.65, 0.12), timber, u, 1.3, 0.06);
    part(g, f, new THREE.BoxGeometry(w, 2.4, 0.18), m, u, 1.2, 0.08);
  }

  /** pitched roof with gable ends, ridge along local x */
  function gableRoof(g, w, d, h, rm, wm, y, x = 0, z = 0, ry = 0, over = 0.6, barge = timber) {
    const r = new THREE.Group(); r.position.set(x, y, z); r.rotation.y = ry; g.add(r);
    const a = Math.atan2(h, d / 2), run = d / 2 + over, L = run / Math.cos(a) + 0.1;
    const midY = h - (run * Math.tan(a)) / 2;
    for (const s of [-1, 1]) {
      r.add(M(new THREE.BoxGeometry(w + 2 * over, 0.18, L).rotateX(s * a).translate(0, midY + 0.1, (s * run) / 2), rm));
      for (const e of [-1, 1]) r.add(M(new THREE.BoxGeometry(0.14, 0.34, L).rotateX(s * a).translate(e * (w / 2 + over + 0.03), midY + 0.06, (s * run) / 2), barge, 0, 0, 0, 0, false));
    }
    r.add(M(new THREE.BoxGeometry(w + 2 * over + 0.1, 0.2, 0.42).translate(0, h + 0.16, 0), rm, 0, 0, 0, 0, false));
    const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.25, bevelEnabled: false }).rotateY(Math.PI / 2);
    r.add(M(tg, wm, w / 2 - 0.25, 0, 0), M(tg, wm, -w / 2, 0, 0));
    return r;
  }
  /** a gabled dormer on the front slope of a hipped roof whose eave is at (y0, z0) */
  function dormer(g, x, zEave, yEave, rh, run, kind, roofM, wallM) {
    const t = 0.42; // part of the way up the slope
    const z = zEave - run * t, y = yEave + rh * t;
    const dg = new THREE.Group(); dg.position.set(x, y - 0.9, z); g.add(dg);
    dg.add(M(box(2.4, 2.1, 2.8), wallM, 0, 0, 0));
    const f = { ry: 0, half: 1.4, len: 2.4, ox: 0, oz: 0 };
    part(dg, f, new THREE.BoxGeometry(1.1, 1.1, 0.12), kind === 'mgs' ? whiteFrame : timber, 0, 1.25, 0.06);
    part(dg, f, new THREE.BoxGeometry(0.85, 0.85, 0.16), glass, 0, 1.25, 0.08);
    gableRoof(dg, 3.2, 2.6, 1.15, roofM, wallM, 2.1, 0, 0.2, Math.PI / 2, 0.3);
  }

  /**
   * One school wing, w × d on the ground, front = +z.
   * o: { w, d, storeys, sh, wall, wallLow, roof, win, gallery, rail, arcadeFront, dormers, sawtooth, flags,
   *      sign, crest, tower, stair, doorM, gablet }
   */
  function block(g, o) {
    const { w, d, storeys, sh = 3.6, wall, wallLow = wall, roof, win, gallery = 0, rail = creamRail, arcadeFront = false,
      dormers = 0, sawtooth = false, flags = false, sign = null, crest = null, tower = false, stair = false, doorM = timber, gablet = false,
      signAt = 0, clerestory = false, canopy = false } = o;
    const attic = clerestory ? 1.3 : 0;
    const H = storeys * sh + attic;
    // ground floor full depth; upper floors step back behind an open gallery
    for (let s = 0; s < storeys; s++) {
      const back = s > 0 ? gallery : 0;
      g.add(M(box(w, sh + 0.02, d - back), s === 0 ? wallLow : wall, 0, s * sh, -back / 2));
    }
    if (attic) g.add(M(box(w, attic + 0.02, d), wall, 0, storeys * sh, 0));
    g.add(M(box(w + 0.4, 0.7, d + 0.4), P.greyStone, 0, -0.35, 0, 0, false)); // plinth
    if (o.wallLow && o.wallLow !== wall) g.add(M(box(w + 0.08, 0.16, d + 0.08), whiteFrame, 0, sh - 0.08, 0, 0, false));
    // facades
    const faces = [
      { ry: 0, half: d / 2, len: w, ox: 0, oz: 0, front: true },
      { ry: Math.PI, half: d / 2, len: w, ox: 0, oz: 0 },
      { ry: Math.PI / 2, half: w / 2, len: d, ox: 0, oz: 0, side: true },
      { ry: -Math.PI / 2, half: w / 2, len: d, ox: 0, oz: 0, side: true },
    ];
    const towerW = tower ? 4.8 : 0;
    const signW = signAt ? Math.min(w * 0.34, 10) : Math.min(w * 0.6, 14);
    const signX = signAt ? signAt * (w / 2 - signW / 2 - 1.2) : 0;
    for (const f of faces) {
      const n = Math.floor((f.len - 1.6) / 3.0);
      if (n < 1) continue;
      const step = (f.len - 1.6) / n;
      for (let s = 0; s < storeys; s++) {
        const ff = f.front && s > 0 && gallery ? { ...f, half: d / 2 - gallery } : f;
        for (let i = 0; i < n; i++) {
          const u = -f.len / 2 + 0.8 + step * (i + 0.5);
          if (f.side && s > 0 && gallery && (f.ry > 0 ? -u : u) > d / 2 - gallery - 0.9) continue; // that end is the open gallery
          if (f.front && sign && !gallery && !attic && s === storeys - 1 && Math.abs(u - signX) < signW / 2 + 0.6) continue; // behind the board
          if (f.front && tower && Math.abs(u) < towerW / 2 + 0.8) continue;
          if (f.front && s === 0 && Math.abs(u) < 1.6) continue; // main door
          if (f.front && s === 0 && arcadeFront) continue; // the arcade below
          windowAt(g, ff, u, s * sh + 0.95, win);
        }
      }
      if (f.front) doorAt(g, f, tower ? towerW / 2 + 1.6 : 0, doorM);
      if (f.front && arcadeFront) {
        const na = Math.max(2, Math.round(w / 3.4));
        const a = arcade(w - 1.2, sh * 0.95, na, arch, 0.3);
        onFace(g, f, a, 0, 0.05, 0.02);
      }
    }
    // a band of small clerestory windows under the eaves, front and back (the street block)
    if (attic) for (const f of faces.slice(0, 2)) {
      for (let u = -w / 2 + 1.2; u <= w / 2 - 1.2; u += 1.55) {
        if (f.front && sign && Math.abs(u - signX) < signW / 2 + 0.5) continue;
        part(g, f, new THREE.BoxGeometry(1.05, 0.62, 0.12), greenFrame, u, storeys * sh + 0.62, 0.06);
        part(g, f, new THREE.BoxGeometry(0.85, 0.46, 0.16), glass, u, storeys * sh + 0.62, 0.08);
      }
    }
    // a tin canopy on red pipe posts over the ground floor at the gate end
    if (canopy) {
      const cu = (signAt || 1) * (w / 2 - 4.6), cz = d / 2 + 2.4;
      for (const dx of [-3.4, 0, 3.4]) g.add(M(cyl(0.06, 0.06, 3.2, 8), redSteel, cu + dx, 0, cz, 0, false));
      g.add(M(box(7.2, 0.1, 0.12), redSteel, cu, 3.15, cz, 0, false));
      g.add(M(new THREE.BoxGeometry(7.6, 0.06, 2.9).rotateX(0.14).translate(0, 3.42, -1.2), roofTBS, cu, 0, cz, 0, false));
    }
    // the open galleries: timber posts, cream (or red steel) rails, a fascia beam at each floor
    if (gallery) {
      const zf = d / 2 - 0.15;
      const np = Math.max(2, Math.round(w / 2.7));
      const postG = box(0.24, sh, 0.24);
      for (let s = 1; s < storeys; s++) {
        const y0 = s * sh;
        g.add(M(box(w, 0.3, gallery), concrete, 0, y0 - 0.3, d / 2 - gallery / 2, 0, false));
        g.add(M(box(w + 0.1, 0.34, 0.2), timber, 0, y0 - 0.32, d / 2 - 0.08, 0, false));
        for (let i = 0; i <= np; i++) g.add(M(postG, timber, -w / 2 + 0.15 + ((w - 0.3) * i) / np, y0, zf, 0, false));
        for (const ry of [0.5, 0.98]) g.add(M(box(w, 0.07, 0.08), rail, 0, y0 + ry, zf, 0, false));
        g.add(M(box(w, 0.55, 0.03), rail, 0, y0 + 0.4, zf - 0.02, 0, false));
        for (const sx of [-1, 1]) for (const ry of [0.5, 0.98]) g.add(M(box(0.08, 0.07, gallery), rail, sx * (w / 2 - 0.12), y0 + ry, d / 2 - gallery / 2, 0, false));
      }
    }
    // central stair tower with the mural (Mallinson main block)
    if (tower) {
      g.add(M(box(towerW, H + 1.4, 1.6), wall, 0, 0, d / 2 + 0.8));
      g.add(M(new THREE.PlaneGeometry(towerW - 1.0, H - 1.0), mural, 0, H / 2 + 0.7, d / 2 + 1.61, 0, false));
      g.add(M(box(0.32, H - 3.2, 0.08), glass, 0, 1.6, d / 2 + 1.64, 0, false));
      g.add(M(hipRoof(towerW + 1.0, 2.6, 1.2), roof, 0, H + 1.4, d / 2 + 0.8));
    }
    // red steel stair up the front to the gallery (Mallinson)
    if (stair && gallery) {
      const rise = 0.18, run = 0.28, nS = Math.round(sh / rise), L = nS * run;
      const x0 = w / 2 - 1.2 - L, z = d / 2 + 0.75;
      for (let k = 0; k < nS; k++) g.add(M(box(run + 0.02, 0.06, 1.3), redSteel, x0 + (k + 0.5) * run, (k + 1) * rise - 0.06, z, 0, false));
      const ang = Math.atan2(sh, L), sl = Math.hypot(sh, L);
      for (const dz of [-0.7, 0.7]) {
        g.add(M(new THREE.BoxGeometry(sl, 0.22, 0.06).rotateZ(ang), redSteel, x0 + L / 2, sh / 2 - 0.05, z + dz, 0, false));
        g.add(M(new THREE.BoxGeometry(sl, 0.06, 0.06).rotateZ(ang), redSteel, x0 + L / 2, sh / 2 + 0.95, z + dz, 0, false));
        for (const t of [0.15, 0.5, 0.85]) g.add(M(box(0.06, 0.95, 0.06), redSteel, x0 + L * t, sh * t, z + dz, 0, false));
      }
      g.add(M(box(1.4, 0.12, 1.4), redSteel, x0 + L + 0.7, sh - 0.12, z, 0, false));
    }
    // roof: low hipped tin with deep brown eaves
    const ov = 1.25;
    const rh = Math.min(4.2, Math.min(w, d) * 0.24);
    g.add(M(box(w + 2 * ov, 0.26, d + 2 * ov), timber, 0, H - 0.26, 0, 0, false)); // soffit & fascia
    g.add(M(hipRoof(w + 2 * ov + 0.1, d + 2 * ov + 0.1, rh), roof, 0, H, 0));
    const along = w >= d, run = (along ? d : w) / 2 + ov;
    if (along) {
      if (sawtooth) {
        // saw-tooth row of gables along the street front
        const span = 5.2, nG = Math.max(2, Math.floor((w - 1) / span)), lenG = d / 2 + ov;
        for (let i = 0; i < nG; i++) {
          const x = -((nG - 1) * span) / 2 + i * span;
          gableRoof(g, lenG, span * 0.96, 3.0, roof, timber, H, x, d / 2 + ov - lenG / 2, Math.PI / 2, 0.15);
          g.add(M(box(0.7, 0.5, 0.1), timber, x, H + 1.1, d / 2 + ov + 0.05, 0, false)); // louvred vent
        }
      }
      for (let i = 0; i < dormers; i++) {
        const x = dormers === 1 ? 0 : -w * 0.18 + ((w * 0.36) * i) / (dormers - 1);
        dormer(g, x, d / 2 + ov, H, rh, run, win, roof, wall);
      }
      if (gablet) {
        // a broad gable over the middle of the front, the badge in its pediment
        gableRoof(g, run * 0.9, Math.min(9, w * 0.3), 2.6, roof, wall, H - 0.1, 0, d / 2 + ov - (run * 0.9) / 2, Math.PI / 2, 0.4);
        g.add(M(new THREE.PlaneGeometry(1.5, 1.5), crestMGS, 0, H + 1.0, d / 2 + ov + 0.2, 0, false));
      }
    }
    // brick chimneys for the winter bukharis
    const Ll = along ? w : d;
    if (Ll > 14) for (const k of [-1, 1]) {
      const t = k * Ll * 0.3;
      g.add(M(box(0.7, rh * 0.45 + 0.9, 0.7), P.brick, along ? t : -0.8, H + rh * 0.45, along ? -0.8 : t));
    }
    if (flags) {
      for (const [k, fm] of [[-1, flagY], [1, flagR]]) {
        const x = along ? k * 2.2 : 0, z = along ? 0 : k * 2.2;
        g.add(M(cyl(0.05, 0.04, 5.5, 6), whiteFrame, x, H + rh - 0.2, z, 0, false));
        g.add(M(new THREE.PlaneGeometry(1.6, 1.0).translate(0.8, 0, 0), fm, x, H + rh + 4.7, z, 0.3, false));
      }
    }
    if (sign) {
      // on the top floor of a plain facade, or on the gallery balustrade
      const sw = signW, y = attic ? storeys * sh + 0.55 : gallery ? sh + 0.75 : storeys > 1 ? H - 1.5 : sh - 0.5;
      const sx = tower ? -(towerW / 2 + sw / 2 + 0.6) : signX, zf = d / 2 + (attic ? 0.35 : 0.1);
      g.add(M(box(sw + 0.3, sw / 7.1 + 0.3, 0.12), timber, sx, y - (sw / 7.1) / 2 - 0.15, zf, 0, false));
      g.add(M(new THREE.PlaneGeometry(sw, sw / 7.1), sign, sx, y, zf + 0.08, 0, false));
    }
    if (crest) g.add(M(new THREE.PlaneGeometry(1.7, 2.0), crest, 0, H - 1.3, d / 2 + 0.1, 0, false));
    return H + rh + (flags ? 6 : 0);
  }

  // ---------------------------------------------------------------- the campus buildings
  const all = [];
  for (const b of osm.buildings) {
    const pts = [];
    for (let i = 0; i < b.p.length; i += 2) pts.push([b.p[i], -b.p[i + 1]]);
    if (pts.length < 3) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of pts) { cx += x; cz += z; }
    cx /= pts.length; cz /= pts.length;
    if (!inPolygon(poly, cx, cz)) continue;
    const R = orientedRect(pts);
    if (R.w < 4 || R.d < 4) continue;
    // Mallinson: the southern part of the campus and the blocks round its own ground (the blocks east of the
    // Mallinson ground, along the big ground, are Biscoe's)
    const girls = Math.hypot(cx - GIRLS.x, cz - GIRLS.z) < Math.hypot(cx - BOYS.x, cz - BOYS.z)
      && (cz > GIRLS.z - 40 || Math.hypot(cx - GROUND.x, cz - GROUND.z) < 50);
    all.push({ pts, cx, cz, R, girls, wings: wingsOf(pts), area: R.area * R.fill });
  }
  const nearest = (list, x, z) => list.reduce((a, b) => (!a || Math.hypot(b.cx - x, b.cz - z) < Math.hypot(a.cx - x, a.cz - z) ? b : a), null);
  const tbsAll = all.filter((b) => !b.girls), mgsAll = all.filter((b) => b.girls);
  // Biscoe's main block (flags, dormers) faces the big ground; the Mallinson main block is the one at its OSM node
  const mains = {
    tbs: nearest(tbsAll.filter((b) => b.area > 400), FIELD.x, FIELD.z),
    mgs: nearest(mgsAll.filter((b) => b.area > 250), GIRLS.x, GIRLS.z),
  };
  const mgsBig = mgsAll.filter((b) => b !== mains.mgs).sort((a, b) => b.area - a.area)[0];

  // gateways: TBS faces the Ghanta Ghar, Mallinson opens on the Sheikh Bagh side by its own hall
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const ex = (q[0] - p[0]) / len, ez = (q[1] - p[1]) / len;
    let nx = -ez, nz = ex;
    if (nx * (mx - pcx) + nz * (mz - pcz) < 0) { nx = -nx; nz = -nz; }
    return { p, q, len, mx, mz, ex, ez, nx, nz };
  });
  const gateNear = (x, z, minD = 0) => {
    const ok = edges.filter((e) => e.len > 13);
    const far = ok.filter((e) => Math.hypot(e.mx - x, e.mz - z) >= minD);
    return (far.length ? far : ok).reduce((a, e) => (Math.hypot(e.mx - x, e.mz - z) < Math.hypot(a.mx - x, a.mz - z) ? e : a));
  };
  /** a gate at the point of edge e nearest (x, z): position, distance t along the edge */
  const gateOn = (e, x, z) => {
    const t = Math.max(6, Math.min(e.len - 6, (x - e.p[0]) * e.ex + (z - e.p[1]) * e.ez));
    return { e, t, x: e.p[0] + e.ex * t, z: e.p[1] + e.ez * t };
  };
  const edgeNearest = (x, z) => edges.reduce((a, e) => {
    const t = Math.max(0, Math.min(e.len, (x - e.p[0]) * e.ex + (z - e.p[1]) * e.ez));
    const d = Math.hypot(e.p[0] + e.ex * t - x, e.p[1] + e.ez * t - z);
    return !a || d < a.d ? { e, d } : a;
  }, null).e;
  const mgsEdge = gateNear(mains.mgs?.cx ?? GIRLS.x, mains.mgs?.cz ?? GIRLS.z, 30);
  const gates = [
    { ...gateOn(edgeNearest(TBS_GATE.x, TBS_GATE.z), TBS_GATE.x, TBS_GATE.z), half: 4.6, girls: false },
    { e: mgsEdge, t: mgsEdge.len / 2, x: mgsEdge.mx, z: mgsEdge.mz, half: 5.4, sign: mgsSign, pier: mgsRed, leaf: redSteel, crest: crestMGS, girls: true },
  ];
  const tg = gates[0];
  // the Biscoe high-school block on Residency Road, beside the gate: buff brick, saw-tooth gables, the board
  const street = nearest(tbsAll.filter((b) => b !== mains.tbs && b.area > 300), tg.x, tg.z);
  gates[0].main = mains.tbs; gates[1].main = mains.mgs;

  const labels = {};
  const keepRects = [];
  const cypressSpots = [];
  let bi = 0;
  for (const b of all) {
    bi++;
    const isMain = b === mains.tbs || b === mains.mgs;
    const isStreet = b === street;
    // every wing of a building sits on one base level
    const { lo, hi } = groundRange(hAt, b.R.cx, b.R.cz, b.R.w + 2, b.R.d + 2, -b.R.a, 5);
    const base = hi + 0.35;
    const storeys = isStreet ? 3 : isMain && b.girls ? 3 : b.area < 110 ? 1 : 2;
    // fronts look at: the big ground (Biscoe), the street gate (street block), the Mallinson ground/court (Mallinson)
    // (the street block looks out over the road: a point well outside the wall by the gate)
    const tx = isStreet ? tg.x + tg.e.nx * 40 : b.girls ? (GROUND.x + GIRLS.x) / 2 : FIELD.x;
    const tz = isStreet ? tg.z + tg.e.nz * 40 : b.girls ? (GROUND.z + GIRLS.z) / 2 : FIELD.z;
    let entry = b.wings[0];
    for (const wg of b.wings) if (Math.hypot(wg.cx - tx, wg.cz - tz) < Math.hypot(entry.cx - tx, entry.cz - tz)) entry = wg;
    for (const wg of b.wings) {
      const c = Math.cos(wg.a), s = Math.sin(wg.a);
      const dx = tx - wg.cx, dz = tz - wg.cz;
      const opts = [
        { ry: -wg.a, w: wg.w, d: wg.d, dot: -s * dx + c * dz },
        { ry: -wg.a + Math.PI, w: wg.w, d: wg.d, dot: s * dx - c * dz },
        { ry: -wg.a + Math.PI / 2, w: wg.d, d: wg.w, dot: c * dx + s * dz },
        { ry: -wg.a - Math.PI / 2, w: wg.d, d: wg.w, dot: -c * dx - s * dz },
      ];
      const isEntry = wg === entry;
      const long = Math.max(wg.w, wg.d) / Math.min(wg.w, wg.d) > 1.6;
      const pick = opts.filter((o) => !long || o.w >= o.d).sort((a, b2) => b2.dot - a.dot)[0];
      const g = new THREE.Group();
      g.position.set(wg.cx, base, wg.cz);
      g.rotation.y = pick.ry;
      g.add(M(box(pick.w + 0.6, base - lo + 1.2, pick.d + 0.6), P.greyStone, 0, -(base - lo) - 1.2, 0, 0, false));
      const st = isStreet ? 2 : isEntry ? storeys : Math.min(storeys, 2);
      const galleryOK = st > 1 && pick.d > 8;
      let o;
      if (isStreet) {
        // which end of the front is nearer the gate: the board and the canopy go there
        const gu = (tg.x - wg.cx) * Math.cos(pick.ry) - (tg.z - wg.cz) * Math.sin(pick.ry);
        o = { wall: streetBrick, roof: roofTBS, win: 'street', sawtooth: true, sign: isEntry ? tbsSign : null, signAt: Math.sign(gu) || 1,
          clerestory: true, sh: 3.9, canopy: isEntry, crest: null };
      } else if (!b.girls) {
        const buff = !isMain && (bi * 7 + Math.round(wg.cx)) % 3 === 0;
        o = { wall: buff ? tbsBuff : tbsBrick, roof: roofTBS, win: 'tbs', gallery: galleryOK ? 2.4 : 0,
          arcadeFront: (isMain || b.area > 500) && pick.w > 9, dormers: isMain && isEntry ? 2 : pick.w > 24 ? 1 : 0, flags: isMain && isEntry };
      } else {
        const yellowLow = !isMain && (bi % 3 === 1);
        o = { wall: mgsRed, wallLow: yellowLow ? mgsYellow : mgsRed, roof: roofMGS, win: 'mgs', doorM: bi % 2 ? yellowPaint : blueDoor,
          gallery: !isMain && galleryOK && pick.w > 12 ? 2.2 : 0, rail: redSteel, tower: isMain && isEntry && pick.w > 14,
          stair: b === mgsBig && isEntry, gablet: b === mgsBig && isEntry && pick.w > 16,
          dormers: isMain || b === mgsBig ? 0 : pick.w > 14 ? 2 : pick.w > 9 ? 1 : 0,
          sign: (b === mgsBig && isEntry) ? mgsSign : null };
      }
      const top = block(g, { ...o, w: pick.w, d: pick.d, storeys: st });
      group.add(g);
      keepRects.push({ x: wg.cx, z: wg.cz, a: wg.a, hw: wg.w / 2 + 3, hd: wg.d / 2 + 3 });
      // a row of cypresses in front of the Biscoe blocks that face the ground
      if (!b.girls && !isStreet && o.arcadeFront) {
        for (let u = -pick.w / 2 + 2; u <= pick.w / 2 - 2; u += 4.2) {
          if (Math.abs(u) < 2.2) continue;
          cypressSpots.push(toW(g, u, 0, pick.d / 2 + 2.6));
        }
      }
      if (isMain && isEntry) {
        const fx = Math.sin(pick.ry), fz = Math.cos(pick.ry), fl = 22;
        keepRects.push({ x: wg.cx + fx * (pick.d / 2 + fl / 2), z: wg.cz + fz * (pick.d / 2 + fl / 2), a: -pick.ry, hw: pick.w / 2 + 6, hd: fl / 2 + 2 });
        labels[b.girls ? 'mgs' : 'tbs'] = { x: wg.cx, z: wg.cz, y: base, h: top + 7, g, d: pick.d, w: pick.w };
      }
    }
  }
  for (const [x, y, z] of cypressSpots) {
    if (!inPolygon(poly, x, z)) continue;
    const gy = hAt(x, z);
    const h = 7 + ((Math.round(x * 3) % 5 + 5) % 5) * 0.4;
    group.add(M(lathe([[0, 0], [0.55, 0.5], [0.85, h * 0.3], [0.72, h * 0.62], [0.35, h * 0.9], [0, h]], 10), cypressMat, x, gy, z));
    group.add(M(cyl(0.6, 0.6, 1.4, 8), cageMat, x, gy, z, 0, false)); // green tree guard
  }

  // ---------------------------------------------------------------- the big Biscoe ground
  const inRect = (r, x, z) => {
    const c = Math.cos(r.a), s = Math.sin(r.a), dx = x - r.x, dz = z - r.z;
    return Math.abs(dx * c + dz * s) < r.hw && Math.abs(-dx * s + dz * c) < r.hd;
  };
  const fieldRect = { x: FIELD.x, z: FIELD.z, a: -FIELD.ry, hw: FIELD.w / 2 + 4, hd: FIELD.d / 2 + 4 };
  {
    const { lo, hi } = groundRange(hAt, FIELD.x, FIELD.z, FIELD.w, FIELD.d, FIELD.ry, 10);
    const top = hi + 0.15;
    const f = new THREE.Group(); f.position.set(FIELD.x, top, FIELD.z); f.rotation.y = FIELD.ry;
    f.add(M(box(FIELD.w + 1.2, top - lo + 1.0, FIELD.d + 1.2), P.stone, 0, -(top - lo) - 1.04, 0, 0, false)); // retaining kerb
    f.add(M(box(FIELD.w, 0.1, FIELD.d), pitch, 0, -0.1, 0, 0, false));
    const L = 92, Wd = 60, lw = 0.2, y = 0.012;
    const line = (x, z, w, d) => f.add(M(box(w, 0.02, d), lineWhite, x, y, z, 0, false));
    line(0, -Wd / 2, L + lw, lw); line(0, Wd / 2, L + lw, lw);
    line(-L / 2, 0, lw, Wd); line(L / 2, 0, lw, Wd);
    line(0, 0, lw, Wd);
    const ring = (r, a0 = 0, al = Math.PI * 2) => new THREE.RingGeometry(r - lw / 2, r + lw / 2, 64, 1, a0, al).rotateX(-Math.PI / 2);
    f.add(M(ring(9.15), lineWhite, 0, y + 0.012, 0, 0, false));
    for (const e of [-1, 1]) {
      const gx = (e * L) / 2;
      line(gx - e * 16.5, 0, lw, 40.3); line(gx - e * 8.25, -20.15, 16.5, lw); line(gx - e * 8.25, 20.15, 16.5, lw);
      line(gx - e * 5.5, 0, lw, 18.3); line(gx - e * 2.75, -9.15, 5.5, lw); line(gx - e * 2.75, 9.15, 5.5, lw);
      const goal = new THREE.Group(); goal.position.set(gx, 0, 0); goal.rotation.y = e > 0 ? 0 : Math.PI;
      for (const s of [-1, 1]) {
        goal.add(M(cyl(0.065, 0.065, 2.44, 10), lineWhite, 0, 0, s * 3.66));
        goal.add(M(new THREE.BoxGeometry(0.05, 0.05, 2.0).rotateX(Math.PI / 2).rotateZ(-0.83).translate(0.9, 1.22, 0), lineWhite, 0, 0, s * 3.66, 0, false));
        goal.add(M(box(1.8, 0.05, 0.05), lineWhite, 0.9, 0, s * 3.66, 0, false));
      }
      goal.add(M(new THREE.BoxGeometry(0.12, 0.12, 7.44), lineWhite, 0, 2.44, 0));
      goal.add(M(new THREE.BoxGeometry(0.05, 0.05, 7.32), lineWhite, 1.8, 0.03, 0, 0, false));
      f.add(goal);
    }
    // the red pipe railing round the ground (yellow posts at the openings)
    const rx = FIELD.w / 2 + 1.6, rz = FIELD.d / 2 + 1.6;
    const railSide = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
      const segs = [[0, len / 2 - 2.5], [len / 2 + 2.5, len]];
      for (const [a, b2] of segs) {
        const ax = x0 + ((x1 - x0) * a) / len, az = z0 + ((z1 - z0) * a) / len, bx = x0 + ((x1 - x0) * b2) / len, bz = z0 + ((z1 - z0) * b2) / len;
        const l = b2 - a;
        for (const hy of [0.45, 0.95]) f.add(M(box(l, 0.07, 0.07), redSteel, (ax + bx) / 2, hy, (az + bz) / 2, ry, false));
        const n = Math.max(1, Math.round(l / 2.5));
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          f.add(M(box(0.09, 1.05, 0.09), k === 0 || k === n ? yellowPaint : redSteel, ax + (bx - ax) * t, 0, az + (bz - az) * t, ry, false));
        }
      }
    };
    railSide(-rx, -rz, rx, -rz); railSide(-rx, rz, rx, rz); railSide(-rx, -rz, -rx, rz); railSide(rx, -rz, rx, rz);
    // benches along the touchlines
    for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) {
      if (i === 0) continue;
      const bx = i * 14, bz = s * (Wd / 2 + 3.6);
      f.add(M(box(2.6, 0.08, 0.5), P.deodar, bx, 0.45, bz, 0, false));
      f.add(M(box(2.6, 0.45, 0.07), P.deodar, bx, 0.62, bz + s * 0.24, 0, false));
      for (const k of [-1, 1]) f.add(M(box(0.08, 0.45, 0.45), iron, bx + k * 1.1, 0, bz, 0, false));
    }
    group.add(f);
  }

  // ---------------------------------------------------------------- the Mallinson ground and its two stands
  const groundRect = { x: GROUND.x, z: GROUND.z, a: -GROUND.ry, hw: GROUND.w / 2 + 2, hd: GROUND.d / 2 + 2 };
  {
    const { lo, hi } = groundRange(hAt, GROUND.x, GROUND.z, GROUND.w, GROUND.d, GROUND.ry, 8);
    const top = hi + 0.12;
    const f = new THREE.Group(); f.position.set(GROUND.x, top, GROUND.z); f.rotation.y = GROUND.ry;
    f.add(M(box(GROUND.w + 0.8, top - lo + 1.0, GROUND.d + 0.8), concrete, 0, -(top - lo) - 1.02, 0, 0, false));
    const standD = 5.6, lawnW = GROUND.w - 2 * standD;
    f.add(M(box(lawnW, 0.1, GROUND.d), P.lawn, 0, -0.08, 0, 0, false));
    // terraced stands at both ends: five broad concrete steps, painted brick-red
    for (const e of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const x = e * (lawnW / 2 + standD - (k + 0.5) * (standD / 5));
        const hh = 0.42 * (5 - k);
        f.add(M(box(standD / 5 + 0.02, hh, GROUND.d - 1), terrace, x, -0.05, 0, 0, false));
      }
      f.add(M(box(0.12, 0.9, GROUND.d - 1), redSteel, e * (GROUND.w / 2 - 0.1), 2.05, 0, 0, false));
    }
    group.add(f);
  }
  // the swimming pool between the big ground and the long block
  const poolRect = { x: POOL.x, z: POOL.z, a: -POOL.ry, hw: POOL.w / 2 + 2.5, hd: POOL.d / 2 + 2.5 };
  {
    const { hi } = groundRange(hAt, POOL.x, POOL.z, POOL.w + 3, POOL.d + 3, POOL.ry, 4);
    const top = hi + 0.25;
    const f = new THREE.Group(); f.position.set(POOL.x, top, POOL.z); f.rotation.y = POOL.ry;
    const dw = POOL.w + 3.2, dd = POOL.d + 3.2, rim = 1.6;
    // deck around the basin, then the tiled basin walls and the water
    for (const s of [-1, 1]) {
      f.add(M(box(dw, 1.2, rim), concrete, 0, -1.2, s * (dd / 2 - rim / 2), 0, false));
      f.add(M(box(rim, 1.2, dd - 2 * rim), concrete, s * (dw / 2 - rim / 2), -1.2, 0, 0, false));
      f.add(M(box(POOL.w, 1.6, 0.2), poolTile, 0, -1.6, s * (POOL.d / 2 + 0.1), 0, false));
      f.add(M(box(0.2, 1.6, POOL.d), poolTile, s * (POOL.w / 2 + 0.1), -1.6, 0, 0, false));
    }
    f.add(M(box(POOL.w, 0.1, POOL.d), poolTile, 0, -1.7, 0, 0, false));
    f.add(M(box(POOL.w, 0.05, POOL.d), poolWater, 0, -0.38, 0, 0, false));
    // lane ropes and the ladders
    for (let k = 1; k < 4; k++) f.add(M(box(POOL.w - 0.4, 0.06, 0.06), k === 2 ? redSteel : yellowPaint, 0, -0.32, -POOL.d / 2 + (k * POOL.d) / 4, 0, false));
    for (const s of [-1, 1]) for (const dz of [-0.3, 0.3]) f.add(M(cyl(0.03, 0.03, 1.2, 6), whiteFrame, s * (POOL.w / 2 - 0.4), -0.4, POOL.d / 2 - 1.2 + dz, 0, false));
    // a low red railing round the deck
    for (const s of [-1, 1]) {
      f.add(M(box(dw, 0.06, 0.06), redSteel, 0, 0.95, s * (dd / 2 - 0.1), 0, false));
      f.add(M(box(0.06, 0.06, dd), redSteel, s * (dw / 2 - 0.1), 0.95, 0, 0, false));
      for (let x = -dw / 2 + 0.1; x <= dw / 2; x += 2.6) f.add(M(box(0.06, 1.0, 0.06), redSteel, x, 0, s * (dd / 2 - 0.1), 0, false));
    }
    group.add(f);
  }
  let courtRect = null;

  // ---------------------------------------------------------------- boundary wall and the two gateways
  // Along Residency Road (as photographed): a grey concrete wall between square pillars, a steel rail on top and
  // coils of razor wire. Elsewhere: a plastered wall in ~5.5 m panels between brick piers.
  const streetSide = (e) => Math.hypot(e.mx - tg.x, e.mz - tg.z) < 170 && e.nx * tg.e.nx + e.nz * tg.e.nz > 0.4;
  const pierG = box(0.7, 2.75, 0.7), capG = box(0.95, 0.16, 0.95);
  const sPierG = box(0.5, 2.5, 0.5), sPostG = box(0.06, 0.6, 0.06);
  const coilG = new THREE.TorusGeometry(0.27, 0.012, 3, 10);
  const gateHole = (x, z) => gates.some((G) => Math.hypot(x - G.x, z - G.z) < G.half + 0.6);
  for (const e of edges) {
    const G = gates.find((g2) => g2.e === e);
    const onStreet = streetSide(e);
    const spans = G ? [[0, G.t - G.half - 0.2], [G.t + G.half + 0.2, e.len]] : [[0, e.len]];
    const panel = onStreet ? 3.0 : 5.5;
    const coilRy = Math.atan2(e.ex, e.ez);
    for (const [s0, s1] of spans) {
      if (s1 - s0 < 0.3) continue;
      const n = Math.max(1, Math.ceil((s1 - s0) / panel));
      for (let k = 0; k < n; k++) {
        const t0 = s0 + (k / n) * (s1 - s0), t1 = s0 + ((k + 1) / n) * (s1 - s0), len = t1 - t0;
        const ax = e.p[0] + e.ex * t0, az = e.p[1] + e.ez * t0, bx = e.p[0] + e.ex * t1, bz = e.p[1] + e.ez * t1;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const h0 = Math.min(hAt(ax, az), hAt(bx, bz)), h1 = Math.max(hAt(ax, az), hAt(bx, bz));
        const ry = -Math.atan2(bz - az, bx - ax);
        if (onStreet) {
          group.add(M(box(len + 0.05, h1 - h0 + 2.75, 0.3), streetWall, mx, h0 - 0.8, mz, ry));
          group.add(M(box(len + 0.05, 0.06, 0.06), iron, mx, h1 + 2.5, mz, ry, false)); // top rail
          if (!gateHole(ax, az)) {
            const ph = hAt(ax, az);
            group.add(M(sPierG, streetWall, ax, ph - 0.3, az, ry));
            group.add(M(sPostG, iron, ax, ph + 1.95, az, ry, false));
          }
          for (let c = 0.16; c < len; c += 0.3) {
            const t = t0 + c;
            group.add(M(coilG, iron, e.p[0] + e.ex * t, h1 + 2.22, e.p[1] + e.ez * t, coilRy + 0.3, false));
          }
        } else {
          group.add(M(box(len + 0.05, h1 - h0 + 2.9, 0.42), greyPlaster, mx, h0 - 0.8, mz, ry));
          group.add(M(box(len + 0.1, 0.14, 0.6), concrete, mx, h1 + 2.1, mz, ry, false));
          if (!gateHole(ax, az)) {
            const ph = hAt(ax, az);
            group.add(M(pierG, streetBrick, ax, ph - 0.3, az, ry));
            group.add(M(capG, concrete, ax, ph + 2.45, az, ry, false));
          }
        }
      }
    }
  }
  // outside the street wall: a footpath with a black-and-white kerb, and hawkers' stalls by the gate
  {
    const garments = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#8e44ad', '#f06292', '#1d3557', '#ffb703', '#f1faee'].map((c) => mat({ color: c, roughness: 0.9 }));
    const kerbB = mat({ color: '#1d1d1f', roughness: 0.8 }), kerbW = mat({ color: '#e9e7e1', roughness: 0.8 });
    const umbR = mat({ color: '#c8202f', roughness: 0.8, side: THREE.DoubleSide }), umbW = mat({ color: '#f2efe8', roughness: 0.8, side: THREE.DoubleSide });
    const garmentG = new THREE.BoxGeometry(0.46, 0.86, 0.04);
    let stall = 0;
    for (const e of edges) {
      if (!streetSide(e)) continue;
      const ry = -Math.atan2(e.ez, e.ex);
      for (let t = 0; t < e.len; t += 2.0) {
        const l = Math.min(2.0, e.len - t), tm = t + l / 2;
        const px = e.p[0] + e.ex * tm + e.nx * 1.5, pz = e.p[1] + e.ez * tm + e.nz * 1.5;
        const y = hAt(px, pz);
        group.add(M(box(l + 0.02, 0.55, 2.4), concrete, px, y - 0.4, pz, ry, false));
        const kx = e.p[0] + e.ex * tm + e.nx * 2.85, kz = e.p[1] + e.ez * tm + e.nz * 2.85;
        for (const [o, m] of [[-0.5, kerbB], [0.5, kerbW]]) group.add(M(box(Math.min(1, l / 2) - 0.02, 0.6, 0.3), m, kx + e.ex * o * Math.min(1, l / 2), y - 0.35, kz + e.ez * o * Math.min(1, l / 2), ry, false));
      }
      // stalls along the wall either side of the gate (clothes racks, a few umbrellas)
      for (let t = 3; t < e.len - 3; t += 7.5) {
        const x0 = e.p[0] + e.ex * t, z0 = e.p[1] + e.ez * t;
        const dg = Math.hypot(x0 - tg.x, z0 - tg.z);
        if (dg < tg.half + 3 || dg > 55) continue;
        stall++;
        const px = x0 + e.nx * 0.9, pz = z0 + e.nz * 0.9, y = hAt(px, pz) + 0.15;
        const sg = new THREE.Group(); sg.position.set(px, y, pz); sg.rotation.y = ry;
        for (const sx of [-1.2, 1.2]) sg.add(M(box(0.05, 2.0, 0.05), iron, sx, 0, 0, 0, false));
        sg.add(M(box(2.5, 0.05, 0.05), iron, 0, 1.98, 0, 0, false));
        for (let i = 0; i < 5; i++) sg.add(M(garmentG, garments[(stall * 3 + i * 2) % garments.length], -0.96 + i * 0.48, 1.08, 0.05 * (i % 2), 0.08 * (i - 2), false));
        if (stall % 2 === 0) {
          sg.add(M(cyl(0.025, 0.025, 2.3, 6), iron, 0, 0, 1.0, 0, false));
          for (let q = 0; q < 8; q++) {
            const tri = new THREE.CircleGeometry(1.25, 1, (q / 8) * Math.PI * 2, Math.PI / 4).rotateX(-Math.PI / 2 + 0.35);
            sg.add(M(tri, q % 2 ? umbR : umbW, 0, 2.25, 1.0, 0, false));
          }
        }
        group.add(sg);
      }
    }
  }
  // lattice band of the Biscoe gate: cream squares on maroon
  const latticeTex = canvasTex(512, 64, (g2, W2, H2) => {
    g2.fillStyle = '#6a1c22'; g2.fillRect(0, 0, W2, H2);
    g2.fillStyle = '#e8d6b0';
    for (let x = 4; x < W2; x += 22) for (const [y, o] of [[8, 0], [36, 11]]) g2.fillRect(x + o, y, 12, 12);
    g2.fillStyle = '#2a0c0e'; g2.fillRect(0, 0, W2, 3); g2.fillRect(0, H2 - 3, W2, 3);
  }, aniso);
  const lattice = mat({ map: latticeTex, roughness: 0.6 });
  for (const G of gates) {
    const { e } = G;
    const ry = Math.atan2(e.nx, e.nz); // local +z looks out of the campus
    const { hi } = groundRange(hAt, G.x, G.z, 12, 3, ry, 4);
    const g = new THREE.Group(); g.position.set(G.x, hi, G.z); g.rotation.y = ry;
    if (!G.girls) {
      // Biscoe main gate: two tall rough grey piers with the red school badge, a solid maroon gate with a
      // lattice band along the top, and a wicket for people on foot beside it. No arch, no board: the name
      // is on the building next door.
      const pw = 1.1, ph = 4.2;
      const piers = [[-G.half + pw / 2, pw, ph], [1.5 + pw / 2, pw, ph], [G.half - 0.3, 0.6, 3.0]];
      for (const [x, wdt, hgt] of piers) {
        g.add(M(box(wdt, hgt + 1.0, wdt), P.greyStone, x, -1.0, 0));
        g.add(M(box(wdt + 0.2, 0.22, wdt + 0.2), concrete, x, hgt, 0, 0, false));
        if (wdt > 1) for (const k of [-1, 1]) g.add(M(new THREE.PlaneGeometry(0.62, 0.72), crestTBS, x, 2.55, k * (wdt / 2 + 0.01), k > 0 ? 0 : Math.PI, false));
      }
      for (const [x, w2] of [[-2.25, 2.48], [0.25, 2.48]]) {
        g.add(M(box(w2, 2.55, 0.08), gateMaroon, x, 0.04, 0, 0, false));
        for (const k of [-1, 1]) g.add(M(new THREE.PlaneGeometry(w2 - 0.06, 0.5), lattice, x, 2.25, k * 0.045, k > 0 ? 0 : Math.PI, false));
      }
      // the wicket, open
      const wk = new THREE.Group(); wk.position.set(2.65, 0, 0); wk.rotation.y = -1.1;
      for (let x = 0.08; x < 1.05; x += 0.14) wk.add(M(box(0.03, 2.1, 0.03), gateMaroon, x, 0.05, 0, 0, false));
      for (const y of [0.1, 1.05, 2.1]) wk.add(M(box(1.1, 0.06, 0.05), gateMaroon, 0.55, y, 0, 0, false));
      g.add(wk);
      // a guard's lamp on the big pier
      const [lx, ly, lz] = toW(g, 1.5 + pw / 2, ph + 0.5, 0);
      g.add(M(new THREE.SphereGeometry(0.2, 12, 8), P.glass, 1.5 + pw / 2, ph + 0.5, 0, 0, false));
      lights.add(lx, ly, lz, '#ffe2b8', 0.6, 0);
      // paved forecourt inside the gate with a round planter, as large as the neighbouring blocks allow
      const clash = (w2, d2) => {
        for (let a = -0.5; a <= 0.5; a += 0.125) for (let b2 = 0; b2 <= 1; b2 += 0.1) {
          const [x, , z] = toW(g, a * w2, 0, -0.4 - b2 * d2);
          if (!inPolygon(poly, x, z) || all.some((b) => inPolygon(b.pts, x, z) || nearPolygon(b.pts, x, z, 1))) return true;
        }
        return false;
      };
      let fc = null;
      for (const [w2, d2] of [[18, 18], [15, 15], [12, 12], [10, 9], [8, 6]]) if (!clash(w2, d2)) { fc = [w2, d2]; break; }
      if (fc) {
        const [w2, d2] = fc;
        g.add(M(box(w2, 0.6, d2), P.paving, 0, -0.55, -0.4 - d2 / 2, 0, false));
        if (d2 >= 12) {
          g.add(M(cyl(2.3, 2.3, 0.5, 28), P.stone, 0, -0.05, -0.4 - d2 / 2, 0, false));
          g.add(M(cyl(2.0, 2.0, 0.52, 28), P.lawn, 0, -0.04, -0.4 - d2 / 2, 0, false));
        }
        G.court = { w: w2, d: d2 };
      }
      group.add(g);
    } else {
      for (const s2 of [-1, 1]) {
        g.add(M(box(1.6, 5.0, 1.6), G.pier, s2 * 4.6, -1.0, 0));
        g.add(M(box(1.95, 0.3, 1.95), concrete, s2 * 4.6, 3.9, 0, 0, false));
        g.add(M(pyramid(1.5, 0.45), concrete, s2 * 4.6, 4.2, 0, 0, false));
        g.add(M(cyl(0.07, 0.07, 0.6, 6), iron, s2 * 4.6, 4.6, 0, 0, false));
        g.add(M(new THREE.SphereGeometry(0.3, 14, 10), P.glass, s2 * 4.6, 5.45, 0, 0, false));
        const [lx, ly, lz] = toW(g, s2 * 4.6, 5.45, 0);
        lights.add(lx, ly, lz, '#ffd59a', 0.75, 0);
        // red-painted steel gate leaves, swung open into the campus, each with the school badge
        const leaf = new THREE.Group(); leaf.position.set(s2 * 3.8, 0, 0); leaf.rotation.y = s2 * -1.2;
        for (let x = 0.15; x < 3.7; x += 0.2) leaf.add(M(box(0.04, 2.4, 0.04), G.leaf, -s2 * x, 0.05, 0, 0, false));
        for (const y of [0.15, 1.2, 2.4]) leaf.add(M(box(3.7, 0.09, 0.07), G.leaf, -s2 * 1.85, y, 0, 0, false));
        for (const k of [-1, 1]) leaf.add(M(new THREE.CircleGeometry(0.62, 28), G.crest, -s2 * 1.85, 1.3, k * 0.05, k > 0 ? 0 : Math.PI, false));
        g.add(leaf);
      }
      g.add(M(box(7.6, 0.5, 0.9), concrete, 0, 3.4, 0, 0, false)); // lintel
      g.add(M(box(7.6, 1.24, 0.3), timber, 0, 3.95, 0));
      for (const s2 of [-1, 1]) g.add(M(new THREE.PlaneGeometry(7.3, 7.3 / 7.1), G.sign, 0, 3.95 + 0.62, s2 * 0.16, s2 > 0 ? 0 : Math.PI, false));
      for (const s2 of [-1, 1]) g.add(M(new THREE.CircleGeometry(0.75, 32), G.crest, 0, 6.05, s2 * 0.06, s2 > 0 ? 0 : Math.PI, false));
      g.add(M(box(1.8, 1.9, 0.1), mgsRed, 0, 5.15, 0, 0, false));
      group.add(g);
    }
    // gravel walk from the gate to the main block's door, lamp-lit, unless a building is in the way
    if (G.main) {
      const lab = labels[G.main.girls ? 'mgs' : 'tbs'];
      if (lab) {
        const [px, , pz] = toW(lab.g, 0, 0, lab.d / 2 + 1.5);
        const sx = G.x - e.nx * 1.5, sz = G.z - e.nz * 1.5;
        const len = Math.hypot(px - sx, pz - sz), n = Math.max(1, Math.ceil(len / 3.5));
        let clear = true;
        for (let t = 0.04; t < 0.92 && clear; t += 0.02) {
          const x = sx + (px - sx) * t, z = sz + (pz - sz) * t;
          if (all.some((b) => inPolygon(b.pts, x, z)) || inRect(fieldRect, x, z) || inRect(groundRect, x, z) || inRect(poolRect, x, z)) clear = false;
        }
        if (clear) {
          const pry = -Math.atan2(pz - sz, px - sx);
          G.walk = { ax: sx, az: sz, bx: px, bz: pz };
          for (let i = 0; i < n; i++) {
            const x = sx + ((px - sx) * (i + 0.5)) / n, z = sz + ((pz - sz) * (i + 0.5)) / n;
            group.add(M(box(len / n + 0.3, 0.7, 3.4), P.path, x, hAt(x, z) + 0.07 - 0.7, z, pry, false));
            if (i % 4 === 2 && len > 14) {
              const ox = Math.sin(pry) * 2.6, oz = Math.cos(pry) * 2.6;
              group.add(M(cyl(0.08, 0.06, 3.4, 6), iron, x + ox, hAt(x + ox, z + oz), z + oz, 0, false));
              group.add(M(new THREE.SphereGeometry(0.22, 10, 8), P.glass, x + ox, hAt(x + ox, z + oz) + 3.55, z + oz, 0, false));
              lights.add(x + ox, hAt(x + ox, z + oz) + 3.55, z + oz, '#ffd59a', 0.55, 0);
            }
          }
        }
        // flower beds and clipped hedges either side of the main door
        for (const s of [-1, 1]) {
          const [bx, by2, bz] = toW(lab.g, s * 4.2, 0, lab.d / 2 + 3.2);
          if (!inPolygon(poly, bx, bz) || nearPolygon(poly, bx, bz, 4) || inRect(fieldRect, bx, bz)) continue;
          const bed = new THREE.Mesh(box(4.6, 0.38, 2.6), mat({ color: s > 0 ? '#c8283a' : '#f0b62a', roughness: 0.9 }));
          bed.position.set(bx, by2 - 0.12, bz); bed.rotation.y = lab.g.rotation.y; bed.receiveShadow = true;
          bed.userData.flowerBed = true; bed.userData.bloomColor = bed.material.color.clone();
          group.add(bed);
          (dynamic.beds = dynamic.beds || []).push(bed);
          const hg = new THREE.Group(); hg.position.set(bx, by2 - 0.3, bz); hg.rotation.y = lab.g.rotation.y;
          for (const [x, z, w, d] of [[0, -1.6, 5.4, 0.4], [0, 1.6, 5.4, 0.4], [-2.5, 0, 0.4, 2.8], [2.5, 0, 0.4, 2.8]]) hg.add(M(box(w, 0.85, d), hedge, x, 0, z, 0, false));
          group.add(hg);
        }
      }
    }
  }
  // basketball court: the open ground between the Mallinson main block and the Mallinson ground
  {
    const lab = labels.mgs;
    if (lab) {
      const CW = 28, CD = 15;
      const fwd = lab.d / 2 + 4 + CD / 2;
      const [cx, , cz] = toW(lab.g, 0, 0, fwd);
      const cand = { x: cx, z: cz, w: CW, d: CD, ry: lab.g.rotation.y };
      let ok = inPolygon(poly, cx, cz);
      for (let a = -0.5; a <= 0.5 && ok; a += 0.1) for (let b2 = -0.5; b2 <= 0.5 && ok; b2 += 0.1) {
        const c = Math.cos(cand.ry), s = Math.sin(cand.ry), u = a * (CW + 2), v = b2 * (CD + 2);
        const x = cx + u * c + v * s, z = cz - u * s + v * c;
        if (!inPolygon(poly, x, z) || all.some((b) => inPolygon(b.pts, x, z)) || inRect(groundRect, x, z) || inRect(fieldRect, x, z)) ok = false;
      }
      if (ok) {
        courtRect = { x: cx, z: cz, a: -cand.ry, hw: CW / 2 + 2, hd: CD / 2 + 2 };
        const { lo, hi } = groundRange(hAt, cx, cz, CW + 2, CD + 2, cand.ry, 6);
        const f = new THREE.Group(); f.position.set(cx, hi + 0.1, cz); f.rotation.y = cand.ry;
        f.add(M(box(CW + 2, hi - lo + 0.8, CD + 2), courtMat, 0, -(hi - lo) - 0.8, 0, 0, false));
        const lw = 0.08, y = 0.01;
        const line = (x, z, w, d) => f.add(M(box(w, 0.02, d), lineWhite, x, y, z, 0, false));
        line(0, -CD / 2, CW, lw); line(0, CD / 2, CW, lw); line(-CW / 2, 0, lw, CD); line(CW / 2, 0, lw, CD); line(0, 0, lw, CD);
        f.add(M(new THREE.RingGeometry(1.76, 1.84, 48).rotateX(-Math.PI / 2), lineWhite, 0, y + 0.01, 0, 0, false));
        for (const e of [-1, 1]) {
          f.add(M(new THREE.RingGeometry(6.71, 6.79, 48, 1, e > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), lineWhite, e * (CW / 2 - 1.6), y + 0.01, 0, 0, false));
          // the key: free-throw line and its two sides
          line(e * (CW / 2 - 5.8), 0, lw, 4.9);
          for (const sz of [-2.45, 2.45]) line(e * (CW / 2 - 2.9), sz, 5.8, lw);
          // hoops: red steel post, white backboard, orange ring
          const hx = e * (CW / 2 + 0.6);
          f.add(M(box(0.18, 3.4, 0.18), redSteel, hx, 0, 0));
          f.add(M(box(1.2, 0.12, 0.12), redSteel, hx - e * 0.6, 3.2, 0, 0, false));
          f.add(M(box(0.05, 1.05, 1.8), whiteFrame, hx - e * 1.2, 2.9, 0, 0, false));
          f.add(M(new THREE.TorusGeometry(0.23, 0.02, 6, 16).rotateX(Math.PI / 2), hoopMat, hx - e * 1.5, 3.05, 0, 0, false));
        }
        group.add(f);
      }
    }
  }

  // ---------------------------------------------------------------- chinars & poplars inside the wall
  const inForecourt = (G, x, z) => {
    if (!G.court) return false;
    const ry = Math.atan2(G.e.nx, G.e.nz), dx = x - G.x, dz = z - G.z;
    const u = dx * Math.cos(ry) - dz * Math.sin(ry), v = dx * Math.sin(ry) + dz * Math.cos(ry);
    return Math.abs(u) < G.court.w / 2 + 1 && v < 1 && v > -G.court.d - 1.5;
  };
  const nearWalk = (x, z) => gates.some((G) => {
    if (inForecourt(G, x, z)) return true;
    if (!G.walk) return Math.hypot(x - G.x, z - G.z) < 10;
    const { ax, az, bx, bz } = G.walk, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < 6;
  });
  const blocked = (x, z) => inRect(fieldRect, x, z) || inRect(groundRect, x, z) || inRect(poolRect, x, z)
    || (courtRect && inRect(courtRect, x, z)) || keepRects.some((r) => inRect(r, x, z));
  veg.keepOut = veg.keepOut || [];
  veg.keepOut.push((x, z) => inPolygon(poly, x, z) && (blocked(x, z) || nearWalk(x, z)));
  let k = 0;
  for (const e of edges) {
    for (let t = 8; t < e.len - 6; t += 21) {
      const x = e.p[0] + e.ex * t - e.nx * 6.5, z = e.p[1] + e.ez * t - e.nz * 6.5;
      if (!inPolygon(poly, x, z) || nearPolygon(poly, x, z, 5) || blocked(x, z) || nearWalk(x, z)) continue;
      veg.add(k++ % 4 === 3 ? 'poplar' : 'chinar', x, z, 0.62 + ((k * 37) % 10) * 0.025);
    }
  }
  // tall poplars along the far touchline of the big ground
  {
    const c = Math.cos(FIELD.ry), s = Math.sin(FIELD.ry);
    for (const side of [-1, 1]) for (let u = -FIELD.w / 2 + 6; u <= FIELD.w / 2 - 6; u += 11) {
      const v = side * (FIELD.d / 2 + 7.5);
      const x = FIELD.x + u * c + v * s, z = FIELD.z - u * s + v * c;
      if (!inPolygon(poly, x, z) || nearPolygon(poly, x, z, 2.5) || keepRects.some((r) => inRect(r, x, z)) || inRect(poolRect, x, z)) continue;
      veg.add('poplar', x, z, 0.75 + ((Math.round(u) * 13) % 7) * 0.03);
    }
  }

  // ---------------------------------------------------------------- labels
  for (const [id, key] of [['biscoe', 'tbs'], ['mallinson', 'mgs']]) {
    const l = by[id], lab = labels[key];
    if (!l || !lab) continue;
    l.x = lab.x; l.z = lab.z; l.labelY = lab.y; l.labelH = lab.h;
  }
}
