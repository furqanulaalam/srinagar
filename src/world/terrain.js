import * as THREE from 'three';
import { U, shareUniforms } from '../core/uniforms.js';
import { fetchJSON, fetchBin } from '../core/fetch.js';

const BASE = import.meta.env.BASE_URL;
const CURV = 1 / (2 * 7.36e6); // earth curvature incl. standard refraction (k≈0.13)

function loadImage(url) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = url;
  });
}
function imageData(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height).data;
}

export async function loadTerrain(progress = () => {}) {
  const meta = await fetchJSON(BASE + 'data/terrain.json');
  progress(0.1, 'Elevation (SRTM)…');
  const [nb, fb] = await Promise.all([fetchBin(BASE + 'data/' + meta.near.file), fetchBin(BASE + 'data/' + meta.far.file)]);
  progress(0.25, 'Land use (OpenStreetMap)…');
  const [mA, mB, mF] = await Promise.all(['landmask.png', 'landmask2.png', 'farmask.png'].map((f) => loadImage(BASE + 'data/' + f)));
  const toF = (buf) => { const u = new Uint16Array(buf), f = new Float32Array(u.length); for (let i = 0; i < u.length; i++) f[i] = u[i] / 10; return f; };
  return new Terrain(meta, toF(nb), toF(fb), { mA, mB, mF });
}

class Grid {
  constructor(spec, h) {
    this.half = spec.half; this.size = spec.size; this.h = h;
    this.cell = (2 * spec.half) / (spec.size - 1);
  }
  inside(x, z) { return Math.abs(x) <= this.half && Math.abs(z) <= this.half; }
  at(c, r) {
    c = c < 0 ? 0 : c >= this.size ? this.size - 1 : c;
    r = r < 0 ? 0 : r >= this.size ? this.size - 1 : r;
    return this.h[r * this.size + c];
  }
  sample(x, z) {
    const fc = (x + this.half) / this.cell, fr = (z + this.half) / this.cell;
    const c = Math.floor(fc), r = Math.floor(fr), tx = fc - c, tz = fr - r;
    const a = this.at(c, r), b = this.at(c + 1, r), d = this.at(c, r + 1), e = this.at(c + 1, r + 1);
    return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + e * tx) * tz;
  }
  texture() {
    const t = new THREE.DataTexture(this.h, this.size, this.size, THREE.RedFormat, THREE.FloatType);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }
}

export class Terrain {
  constructor(meta, nearH, farH, imgs) {
    this.meta = meta;
    this.near = new Grid(meta.near, nearH);
    this.far = new Grid(meta.far, farH);
    this.maskHalf = meta.mask.half;
    this.maskSize = meta.mask.size;
    this.maskA = imageData(imgs.mA);
    this.maskB = imageData(imgs.mB);
    this.texNear = this.near.texture();
    this.texFar = this.far.texture();
    const tex = (img) => {
      const t = new THREE.Texture(img);
      t.flipY = false; t.colorSpace = THREE.NoColorSpace;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      return t;
    };
    this.texMaskA = tex(imgs.mA);
    this.texMaskB = tex(imgs.mB);
    this.texMaskFar = tex(imgs.mF);
    this.group = new THREE.Group();
    this.group.name = 'terrain';
  }

  /**
   * Runtime overlay for the terrain shader, painted by the site plans before the terrain is built:
   * R = parkland (no crop patchwork: garden lawns), G = Dal floating-garden plots and their channels,
   * B = campus lawn (mown grass in place of the built-up dust and the mask's lanes): 0.55 for lawn, 1 under the
   * chinars of Naseem Bagh (shaded grass, carpeted with fallen leaves in autumn).
   */
  sitePaint(channel, poly, value = 1) {
    if (!this._site) {
      const S = 1024, box = [-1500, -7000, 6500, 1000]; // world x0, z0, x1, z1 (7.8 m per texel)
      const c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
      g.globalCompositeOperation = 'lighter';
      this._site = { c, g, S, box };
    }
    const { g, S, box } = this._site, v = Math.round(255 * value);
    g.fillStyle = channel === 'dal' ? `rgb(0,${v},0)` : channel === 'lawn' ? `rgb(0,0,${v})` : `rgb(${v},0,0)`;
    g.filter = channel === 'dal' ? 'blur(3px)' : 'blur(1px)'; // soft edges (one texel is ~7.8 m)
    g.beginPath();
    poly.forEach(([x, z], i) => { const px = ((x - box[0]) / (box[2] - box[0])) * S, py = ((z - box[1]) / (box[3] - box[1])) * S; i ? g.lineTo(px, py) : g.moveTo(px, py); });
    g.closePath(); g.fill();
  }
  siteTexture() {
    if (this._siteTex !== undefined) return this._siteTex;
    if (!this._site) return (this._siteTex = null);
    const t = new THREE.CanvasTexture(this._site.c);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    const [x0, z0, x1, z1] = this._site.box;
    this._siteBox = new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
    return (this._siteTex = t);
  }

  heightAt(x, z) {
    return this.near.inside(x, z) ? this.near.sample(x, z) : this.far.sample(x, z);
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const d = 12;
    const hl = this.heightAt(x - d, z), hr = this.heightAt(x + d, z), hu = this.heightAt(x, z - d), hd = this.heightAt(x, z + d);
    return out.set(hl - hr, 2 * d, hu - hd).normalize();
  }
  /** returns {water, urban, trees, road, farm} in 0..1 (bilinear-free nearest sample) */
  maskAt(x, z, out = {}) {
    const S = this.maskSize, H = this.maskHalf;
    const c = Math.floor(((x + H) / (2 * H)) * S), r = Math.floor(((z + H) / (2 * H)) * S);
    if (c < 0 || r < 0 || c >= S || r >= S) { out.water = 0; out.urban = 0; out.trees = 0; out.road = 0; out.farm = 0; return out; }
    const i = (r * S + c) * 4;
    out.water = this.maskA[i] / 255; out.urban = this.maskA[i + 1] / 255; out.trees = this.maskA[i + 2] / 255;
    out.road = this.maskB[i] / 255; out.farm = this.maskB[i + 1] / 255;
    return out;
  }
  isWater(x, z) {
    const S = this.maskSize, H = this.maskHalf;
    const c = Math.floor(((x + H) / (2 * H)) * S), r = Math.floor(((z + H) / (2 * H)) * S);
    if (c < 0 || r < 0 || c >= S || r >= S) return false;
    return this.maskA[(r * S + c) * 4] > 140;
  }

  /** attach baked ambient-occlusion textures (see terrainShadow.js) */
  setAO(nearTex, farTex) {
    for (const [m, t] of [[this.material, nearTex], [this.farMaterial, farTex]]) {
      if (!m || !t) continue;
      m.userData.local.uAO.value = t;
      m.userData.local.uAOOn.value = 1;
    }
  }

  build(quality) {
    this.material = makeTerrainMaterial(this, false);
    this.farMaterial = makeTerrainMaterial(this, true);
    const n = this.near, CH = 64;
    const cellsN = n.size - 1;
    const chunks = Math.ceil(cellsN / CH);
    const lodDist = quality.terrainLod; // [d1, d2]
    for (let cz = 0; cz < chunks; cz++) for (let cx = 0; cx < chunks; cx++) {
      const c0 = cx * CH, r0 = cz * CH, c1 = Math.min(c0 + CH, cellsN), r1 = Math.min(r0 + CH, cellsN);
      const center = new THREE.Vector3(-n.half + ((c0 + c1) / 2) * n.cell, 0, -n.half + ((r0 + r1) / 2) * n.cell);
      center.y = n.at(Math.round((c0 + c1) / 2), Math.round((r0 + r1) / 2));
      const lod = new THREE.LOD();
      lod.position.copy(center);
      [1, 4, 16].forEach((step, li) => {
        const g = gridGeometry(n, c0, r0, c1, r1, step, center, 30);
        const m = new THREE.Mesh(g, this.material);
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        lod.addLevel(m, li === 0 ? 0 : lodDist[li - 1]);
      });
      lod.autoUpdate = true;
      this.group.add(lod);
    }
    // far ring
    const f = this.far, FCH = 32, fcells = f.size - 1, fchunks = Math.ceil(fcells / FCH);
    const inner = n.half - f.cell * 1.05;
    for (let cz = 0; cz < fchunks; cz++) for (let cx = 0; cx < fchunks; cx++) {
      const c0 = cx * FCH, r0 = cz * FCH, c1 = Math.min(c0 + FCH, fcells), r1 = Math.min(r0 + FCH, fcells);
      const g = gridGeometry(f, c0, r0, c1, r1, 1, new THREE.Vector3(), 0, (x0, z0, x1, z1) =>
        x0 > -inner && x1 < inner && z0 > -inner && z1 < inner, (x, z) => (Math.abs(x) < n.half + f.cell && Math.abs(z) < n.half + f.cell ? -4 : 0));
      if (!g) continue;
      const m = new THREE.Mesh(g, this.farMaterial);
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    return this.group;
  }
}

/** Build a grid patch with optional skirts; positions relative to `center`. */
function gridGeometry(grid, c0, r0, c1, r1, step, center, skirt, skipQuad, yOffset) {
  const cols = [], rows = [];
  for (let c = c0; c < c1; c += step) cols.push(c);
  cols.push(c1);
  for (let r = r0; r < r1; r += step) rows.push(r);
  rows.push(r1);
  const nx = cols.length, nz = rows.length;
  const pos = [], idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = -grid.half + cols[i] * grid.cell, z = -grid.half + rows[j] * grid.cell;
    const y = grid.at(cols[i], rows[j]) + (yOffset ? yOffset(x, z) : 0);
    pos.push(x - center.x, y - center.y, z - center.z);
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (skipQuad) {
      const x0 = -grid.half + cols[i] * grid.cell, x1 = -grid.half + cols[i + 1] * grid.cell;
      const z0 = -grid.half + rows[j] * grid.cell, z1 = -grid.half + rows[j + 1] * grid.cell;
      if (skipQuad(x0, z0, x1, z1)) continue;
    }
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  if (!idx.length) return null;
  if (skirt > 0) {
    const edge = [];
    for (let i = 0; i < nx; i++) edge.push(i);
    for (let j = 1; j < nz; j++) edge.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) edge.push((nz - 1) * nx + i);
    for (let j = nz - 2; j >= 1; j--) edge.push(j * nx);
    edge.push(0);
    const base = pos.length / 3;
    for (const e of edge) pos.push(pos[e * 3], pos[e * 3 + 1] - skirt, pos[e * 3 + 2]);
    for (let k = 0; k < edge.length - 1; k++) {
      const a = edge[k], b = edge[k + 1], a2 = base + k, b2 = base + k + 1;
      idx.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2); // both windings (cheap; skirts are tiny)
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export const TERRAIN_GLSL = /* glsl */ `
uniform sampler2D uHTex; uniform vec4 uHInfo; // half, cell, size
float terrainH(vec2 xz) { return texture2D(uHTex, ((xz + uHInfo.x) / uHInfo.y + 0.5) / uHInfo.z).r; }
`;

function makeTerrainMaterial(terrain, far) {
  const grid = far ? terrain.far : terrain.near;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, color: 0xffffff });
  mat.defines = far ? { FAR_TERRAIN: 1 } : {};
  const local = {
    uHTex: { value: far ? terrain.texFar : terrain.texNear },
    uHInfo: { value: new THREE.Vector4(grid.half, grid.cell, grid.size, 0) },
    uMaskA: { value: far ? terrain.texMaskFar : terrain.texMaskA },
    uMaskB: { value: terrain.texMaskB },
    uMaskHalf: { value: far ? grid.half + grid.cell / 2 : terrain.maskHalf },
    uAO: { value: null }, uAOHalf: { value: grid.half }, uAOOn: { value: 0 },
    uSite: { value: terrain.siteTexture() }, uSiteBox: { value: terrain._siteBox || new THREE.Vector4(0, 0, 0, 0) },
  };
  if (!far && local.uSite.value) mat.defines.SITE_MASK = 1;
  mat.userData.local = local;
  shareUniforms(mat, (shader) => {
    Object.assign(shader.uniforms, local);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTWorld;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 tw = modelMatrix * vec4(transformed, 1.0);
        vTWorld = tw.xyz;
        vec2 dcam = tw.xz - cameraPosition.xz;
        transformed.y -= dot(dcam, dcam) * ${CURV.toExponential(6)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTWorld;
        uniform sampler2D uMaskA; uniform sampler2D uMaskB; uniform float uMaskHalf;
        uniform vec3 uGrassColor; uniform vec4 uFieldW; uniform float uSnowline; uniform float uSnowCover;
        uniform float uSaffron; uniform float uWetness; uniform float uTime;
        uniform sampler2D uAO; uniform float uAOHalf; uniform float uAOOn;
        uniform sampler2D uSite; uniform vec4 uSiteBox; uniform float uGrow; uniform vec3 uLeafColor;
        ${TERRAIN_GLSL}
        float tHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float tNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), u.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), u.x), u.y); }
        float tFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * tNoise(p); p = p * 2.07 + 13.7; a *= 0.5; } return s; }
        vec3 gTerrainN; float gWet; float gSnow; float gAO; float gLake; float gChan;
      `)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec2 xz = vTWorld.xz;
          float d = uHInfo.y;
          float hl = terrainH(xz - vec2(d, 0.0)), hr = terrainH(xz + vec2(d, 0.0));
          float hu = terrainH(xz - vec2(0.0, d)), hd = terrainH(xz + vec2(0.0, d));
          vec3 N = normalize(vec3(hl - hr, 2.0 * d, hu - hd));
          float camD = distance(cameraPosition, vTWorld);
          float detailFade = 1.0 - smoothstep(800.0, 4000.0, camD);
          // detail bump
          vec2 e = vec2(1.5, 0.0);
          float b0 = tNoise(xz * 0.09), bx = tNoise((xz + e.xy) * 0.09), bz = tNoise((xz + e.yx) * 0.09);
          N = normalize(N + vec3(b0 - bx, 0.0, b0 - bz) * 0.9 * detailFade);
          // close range: packed earth, pebbles and grass tufts (fades out long before it could alias)
          float microFade = 1.0 - smoothstep(60.0, 320.0, camD);
          float micro = 0.5;
          if (microFade > 0.0) {
            float m0 = tNoise(xz * 1.9) * 0.5 + tNoise(xz * 4.7 + 3.0) * 0.3 + tNoise(xz * 12.3 + 7.0) * 0.2;
            float mx = tNoise((xz + vec2(0.12, 0.0)) * 1.9) * 0.5 + tNoise((xz + vec2(0.12, 0.0)) * 4.7 + 3.0) * 0.3;
            float mz = tNoise((xz + vec2(0.0, 0.12)) * 1.9) * 0.5 + tNoise((xz + vec2(0.0, 0.12)) * 4.7 + 3.0) * 0.3;
            float m1 = tNoise(xz * 1.9) * 0.5 + tNoise(xz * 4.7 + 3.0) * 0.3;
            N = normalize(N + vec3(m1 - mx, 0.0, m1 - mz) * 2.2 * microFade);
            micro = mix(0.5, m0, microFade);
          }
          gTerrainN = N;
          float h = vTWorld.y;
          float slope = 1.0 - N.y;
          float n1 = tFbm(xz * 0.0021), n2 = tNoise(xz * 0.031), n3 = tNoise(xz * 0.37);
          #ifdef FAR_TERRAIN
            vec2 muv = (xz + uMaskHalf) / (2.0 * uMaskHalf);
            vec4 mA = vec4(texture2D(uMaskA, muv).r, 0.0, 0.0, 0.0);
            vec4 mB = vec4(0.0);
          #else
            vec2 muv = (xz + uMaskHalf) / (2.0 * uMaskHalf);
            vec4 mA = texture2D(uMaskA, muv);
            vec4 mB = texture2D(uMaskB, muv);
          #endif
          vec3 grassS = pow(uGrassColor, vec3(1.0 / 2.2));
          vec3 grass = grassS * (0.82 + 0.36 * n1) * (0.92 + 0.16 * n3);
          // valley floor: paddy patchwork (Kashmir valley is almost entirely cultivated below ~1650 m)
          float valley = (1.0 - smoothstep(1600.0, 1665.0, h + n1 * 25.0)) * (1.0 - smoothstep(0.02, 0.07, slope));
          // the city itself sits on the valley floor too: the paddy fallback stops where the town begins.
          // A coarse mip of the built-up mask (~350 m footprint) tells "inside Srinagar" from "a village by the fields",
          // so the gaps between houses don't become mustard and paddy each spring.
          float town = 0.0;
          #ifndef FAR_TERRAIN
            town = smoothstep(0.16, 0.42, textureLod(uMaskA, muv, 4.5).g);
          #endif
          float fieldMask = clamp(max(valley * 0.9, mB.g), 0.0, 1.0) * (1.0 - town);
          vec4 site = vec4(0.0);
          #ifdef SITE_MASK
            vec2 suv = (xz - uSiteBox.xy) * uSiteBox.zw;
            if (suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0) site = texture2D(uSite, suv);
          #endif
          fieldMask *= 1.0 - site.r;
          gChan = 0.0;
          // irregular patchwork: strips of varying width, each cut into plots of varying length, the whole
          // pattern turning between village blocks like real cadastral layouts
          float ang = 0.35 + floor(tNoise(xz * 0.0007) * 3.0) * 0.5;
          vec2 rp = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * xz;
          float stripW = 26.0 + 22.0 * tNoise(xz * 0.0013 + 7.0);
          float strip = floor(rp.y / stripW);
          float plotL = 36.0 + 70.0 * tHash(vec2(strip, 3.7));
          vec2 fp = vec2((rp.x + tHash(vec2(strip, 1.3)) * plotL) / plotL, rp.y / stripW);
          vec2 fc = floor(fp); float fr = tHash(fc + vec2(0.0, strip * 7.1)); float fr2 = tHash(fc.yx + 17.0);
          // harvested & fallow land: stubble straw, ploughed earth, fallow grass, winter greens
          vec3 cStubble = mix(vec3(0.52, 0.45, 0.31), vec3(0.58, 0.50, 0.34), fr2);
          vec3 cPlough = mix(vec3(0.38, 0.30, 0.22), vec3(0.44, 0.35, 0.25), fr2);
          vec3 cFallow = mix(vec3(0.45, 0.44, 0.29), vec3(0.50, 0.47, 0.31), fr2);
          vec3 cWinterGreen = mix(vec3(0.36, 0.43, 0.24), vec3(0.41, 0.47, 0.26), fr2);
          vec3 cBrown = fr < 0.45 ? cStubble : fr < 0.68 ? cPlough : fr < 0.95 ? cFallow : cWinterGreen;
          // larger-scale soil & moisture variation ties neighbouring plots together
          cBrown *= 0.9 + 0.2 * n1;
          vec3 cGreen = mix(vec3(0.27, 0.46, 0.14), vec3(0.38, 0.55, 0.17), fr) * (fr2 < 0.1 ? 0.85 : 1.0) * (0.92 + 0.16 * n1);
          vec3 cGold = mix(vec3(0.70, 0.58, 0.24), vec3(0.56, 0.48, 0.20), fr) * (fr2 < 0.15 ? 0.85 : 1.0);
          // spring: mustard in flower on a third of the plots, young wheat and fodder on some, the rest ploughed
          // and waiting for the paddy (most of the valley floor is bare earth until the May transplanting)
          vec3 cMust = fr > 0.62 ? mix(vec3(0.78, 0.68, 0.13), vec3(0.86, 0.75, 0.2), fr2)
            : fr > 0.4 ? mix(vec3(0.30, 0.42, 0.15), vec3(0.36, 0.47, 0.18), fr2)
            : fr < 0.25 ? cPlough : cFallow;
          vec3 field = cBrown * uFieldW.x + cGreen * uFieldW.y + cGold * uFieldW.z + cMust * uFieldW.w;
          vec2 ff = fract(fp);
          vec2 fm = vec2(plotL, stripW) * min(ff, 1.0 - ff); // metres to the nearest plot edge
          // furrows / planting rows along the strip (close range only)
          float rows = 0.5 + 0.5 * sin(rp.y * 2.2 + fr * 6.0);
          field *= 1.0 - 0.1 * rows * (1.0 - smoothstep(120.0, 500.0, camD)) * (1.0 - uFieldW.y * 0.5);
          // raised, grassy bunds between plots (fade to a soft line far away)
          float bundW = mix(0.9, 3.5, smoothstep(300.0, 3000.0, camD));
          float bund = 1.0 - smoothstep(bundW * 0.5, bundW, min(fm.x, fm.y));
          field = mix(field, grassS * 0.85 * (0.85 + 0.3 * n3), bund * mix(0.75, 0.35, smoothstep(800.0, 4000.0, camD)));
          // Pampore saffron karewas (34.017N 74.933E) bloom purple late Oct – mid Nov
          float saf = uSaffron * (1.0 - smoothstep(2200.0, 4200.0, length(xz - vec2(9070.0, 8686.0)))) * step(0.3, fr) * smoothstep(1585.0, 1600.0, h);
          field = mix(field, vec3(0.42, 0.28, 0.62), saf * 0.9);
          vec3 col = mix(grass, field, fieldMask);
          // open ground in town: trodden earth, dusty verges and courtyard lawns, not meadow
          vec3 townGround = mix(grass * 0.9, vec3(0.42, 0.37, 0.29) * (0.9 + 0.2 * n3), 0.55 + 0.3 * tNoise(xz * 0.02));
          col = mix(col, townGround, town * (1.0 - fieldMask));
          #ifdef SITE_MASK
          // Dal floating gardens (radh and demb): long narrow vegetable plots in blocks that turn with the
          // hamlets, a dark boat channel along many of the strips, earth bunds at the plot ends
          if (site.g > 0.01) {
            // blocks of ~250 m with ragged edges; inside a block the strips are straight and evenly wide
            vec2 blk = floor((xz + 70.0 * vec2(tNoise(xz * 0.004), tNoise(xz * 0.004 + 7.0))) / 250.0);
            float ga = tHash(blk + 3.3) * 3.1416;
            vec2 dp = mat2(cos(ga), -sin(ga), sin(ga), cos(ga)) * xz;
            float sw = 8.0 + 12.0 * tHash(blk + 8.1);
            float si = floor(dp.y / sw);
            float pl = 28.0 + 95.0 * tHash(vec2(si, 9.1));
            float pq = (dp.x + tHash(vec2(si, 2.2)) * pl) / pl;
            float pid = floor(pq);
            float r1 = tHash(vec2(pid, si) + 31.0), r2 = tHash(vec2(si, pid) + 57.0);
            vec2 ef = vec2(fract(pq) * pl, fract(dp.y / sw) * sw);
            vec3 crop = r1 < 0.32 ? vec3(0.17, 0.33, 0.11) : r1 < 0.58 ? vec3(0.27, 0.44, 0.15) : r1 < 0.72 ? vec3(0.40, 0.49, 0.21)
              : r1 < 0.86 ? vec3(0.33, 0.27, 0.18) : vec3(0.43, 0.41, 0.24);
            crop *= 0.88 + 0.24 * r2;
            vec3 bare = mix(vec3(0.33, 0.27, 0.19), vec3(0.44, 0.41, 0.29), r2);
            vec3 plot = mix(bare, crop, uGrow * (r1 < 0.86 ? 1.0 : 0.5));
            plot *= 1.0 - 0.14 * (0.5 + 0.5 * sin(dp.y * 3.3 + r1 * 6.0)) * (1.0 - smoothstep(70.0, 260.0, camD));
            float chW = mix(1.3, 2.6, smoothstep(250.0, 2500.0, camD)) * (0.7 + 0.7 * tHash(vec2(si, 4.4)));
            float ch = (1.0 - smoothstep(chW * 0.5, chW, min(ef.y, sw - ef.y))) * step(0.62, tHash(vec2(si, 8.8))) * mix(1.0, 0.35, smoothstep(600.0, 3000.0, camD));
            float bnd = 1.0 - smoothstep(0.4, mix(1.0, 2.5, smoothstep(300.0, 2500.0, camD)), min(ef.x, pl - ef.x));
            plot = mix(plot, grassS * 0.75, bnd * 0.6);
            plot = mix(plot, vec3(0.045, 0.08, 0.075), ch);
            col = mix(col, plot * (0.9 + 0.2 * n1), site.g);
            gChan = ch * site.g;
          }
          #endif
          col *= 0.86 + 0.28 * micro;
          // karewa / hill scrub, dry slopes of Zabarwan
          float hill = smoothstep(1640.0, 1800.0, h);
          col = mix(col, mix(grass, vec3(0.42, 0.38, 0.27), 0.5) * (0.85 + 0.3 * n2), hill * (1.0 - fieldMask) * 0.8);
          // conifer belt (deodar / blue pine / fir) 2100–3300 m
          float forest = smoothstep(2050.0, 2350.0, h + n1 * 300.0) * (1.0 - smoothstep(3150.0, 3450.0, h + n1 * 250.0));
          forest *= smoothstep(0.25, 0.55, tFbm(xz * 0.0011 + 4.0) + 0.25);
          col = mix(col, vec3(0.11, 0.17, 0.10) * (0.75 + 0.5 * n2), forest * 0.9);
          // alpine pasture (margs) above the treeline
          float marg = smoothstep(3200.0, 3450.0, h) * (1.0 - smoothstep(3900.0, 4200.0, h));
          col = mix(col, grassS * vec3(1.05, 1.0, 0.85) * (0.8 + 0.3 * n2), marg * 0.5);
          // rock on steep slopes & high ground
          float rock = max(smoothstep(0.32, 0.55, slope + (n2 - 0.5) * 0.2), smoothstep(3900.0, 4300.0, h + n1 * 300.0));
          vec3 rockC = mix(vec3(0.33, 0.31, 0.29), vec3(0.50, 0.46, 0.41), n3 * 0.6 + n2 * 0.4);
          col = mix(col, rockC, rock);
          // orchards / parks / woods
          col = mix(col, vec3(0.14, 0.2, 0.1) * (0.8 + 0.4 * n3), mA.b * 0.55);
          // built-up: brick, dust, tin
          // campus lawns: mown grass where the mask says built-up
          float lawnK = clamp(site.b * 1.8, 0.0, 1.0), baghK = smoothstep(0.7, 0.95, site.b);
          float stripes = step(0.5, fract(dot(xz, vec2(0.6, 0.8)) / 7.0)) * (1.0 - smoothstep(150.0, 600.0, camD)) * (1.0 - baghK);
          vec3 lawnC = grassS * vec3(0.92, 1.04, 0.86) * (0.9 + 0.1 * n3) * (0.96 + 0.08 * stripes) * mix(1.0, 0.9, baghK);
          // fallen chinar leaves: from the turn of the leaves in late October until snow or spring grass
          float litter = clamp((uLeafColor.r - uLeafColor.g) * 3.0, 0.0, 1.0) * baghK * smoothstep(0.25, 0.6, tNoise(xz * 0.22) + 0.3);
          vec3 leafC = mix(vec3(0.62, 0.26, 0.09), vec3(0.8, 0.44, 0.15), tNoise(xz * 0.9)) * (0.88 + 0.24 * n3);
          lawnC = mix(lawnC, leafC, litter * 0.85);
          col = mix(col, lawnC, lawnK * 0.85);
          float urban = smoothstep(0.15, 0.7, mA.g) * (1.0 - lawnK);
          vec3 urbanC = mix(vec3(0.40, 0.34, 0.28), vec3(0.52, 0.45, 0.37), n3) * (0.88 + 0.22 * tHash(floor(xz / 9.0)));
          // courtyards & kitchen gardens between the houses
          urbanC = mix(urbanC, grassS * 0.8, 0.25 * smoothstep(0.55, 0.8, tNoise(xz * 0.05 + 3.0)));
          col = mix(col, urbanC, urban * 0.9);
          // roads
          float road = smoothstep(0.35, 0.9, mB.r) * (1.0 - clamp(site.b * 1.8, 0.0, 1.0));
          col = mix(col, vec3(0.31, 0.29, 0.27) * (0.9 + 0.2 * n3), road * mix(0.9, 0.72, smoothstep(600.0, 3000.0, camD)));
          // stream & canal banks (willow-lined, damp)
          col *= 1.0 - 0.18 * mB.b;
          // lake bed & wet shores
          float water = smoothstep(0.15, 0.6, mA.r);
          col = mix(col, vec3(0.2, 0.21, 0.13) * (0.85 + 0.3 * n3), water);
          gWet = max(water, uWetness * (1.0 - smoothstep(0.4, 0.6, slope)));
          gLake = water;
          col *= 1.0 - 0.35 * gWet * (1.0 - water);
          // snow
          float snowAlt = smoothstep(uSnowline - 180.0, uSnowline + 220.0, h + (n1 - 0.5) * 500.0) * (1.0 - smoothstep(0.55, 0.85, slope));
          float snowValley = uSnowCover * (1.0 - water) * (1.0 - road * 0.45) * smoothstep(0.0, 0.25, uSnowCover + n3 * 0.3 - 0.1);
          gSnow = clamp(max(snowAlt, snowValley), 0.0, 1.0);
          col = mix(col, vec3(0.93, 0.95, 0.99) * (0.92 + 0.08 * n3), gSnow);
          diffuseColor.rgb = pow(col, vec3(2.2)); // authored in sRGB-ish space
          gAO = 1.0;
          if (uAOOn > 0.5) {
            vec2 auv = (xz + uAOHalf) / (2.0 * uAOHalf);
            if (auv.x > 0.0 && auv.y > 0.0 && auv.x < 1.0 && auv.y < 1.0) gAO = texture2D(uAO, auv).r;
            // fresh snow brightens the hollows a little (multiple scattering)
            gAO = mix(gAO, 1.0, gSnow * 0.35);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // rain-wet ground gets glossy; marsh & lake-bed mud (water mask) stays matte so shores don't mirror the sky
        roughnessFactor = mix(0.95, 0.45, uWetness * (1.0 - gLake)) * mix(1.0, 0.9, gLake);
        roughnessFactor = mix(roughnessFactor, 0.65, gSnow);
        roughnessFactor = mix(roughnessFactor, 0.12, gChan);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(gTerrainN, 0.0)).xyz);`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        {
          float ao = mix(1.0, gAO * gAO, 0.8);
          reflectedLight.indirectDiffuse *= ao;
          float dotNVt = saturate(dot(geometryNormal, geometryViewDir));
          reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNVt, ao, material.roughness);
        }`);
  });
  mat.customProgramCacheKey = () => (far ? 'terrain-far' : 'terrain-near');
  return mat;
}
