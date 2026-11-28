import * as THREE from 'three';
import { shareUniforms } from '../core/uniforms.js';

/** MeshStandardMaterial wired to the shared atmosphere uniforms. params.detail adds procedural surface detail. */
export function mat(params = {}, extra) {
  const { detail, detailScale = 1, ...rest } = params;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...rest });
  if (detail) {
    const d = DETAIL[detail];
    shareUniforms(m, (shader, renderer) => {
      applyDetail(shader, d, detailScale);
      if (extra) extra(shader, renderer);
    });
    m.customProgramCacheKey = () => `detail-${detail}-${detailScale}-${extra ? m.uuid : ''}`;
  } else shareUniforms(m, extra);
  m.userData.shared = true;
  return m;
}

// ------------------------------------------------------------------ procedural surface detail
// World-space, projected on the dominant axis of the surface normal. Every pattern fades to its mean
// before it can alias, so landmarks are crisp up close and calm from the air.
const DETAIL_COMMON = /* glsl */ `
varying vec3 vDW; varying vec3 vDN;
float dHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float dNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(dHash(i), dHash(i + vec2(1, 0)), u.x), mix(dHash(i + vec2(0, 1)), dHash(i + vec2(1, 1)), u.x), u.y); }
// joint mask for a running-bond course pattern: 1 inside a block, 0 in the joint
float dJoint(vec2 p, vec2 size, float joint, float offset, out vec2 cell) {
  float row = floor(p.y / size.y);
  vec2 q = vec2(p.x / size.x + offset * mod(row, 2.0), p.y / size.y);
  cell = floor(q);
  vec2 f = fract(q);
  vec2 jw = joint / size;
  vec2 m = smoothstep(vec2(0.0), jw, f) * smoothstep(vec2(0.0), jw, 1.0 - f);
  return m.x * m.y;
}
`;
// guarded so a material whose own shader patch also declares them (university's snowy()) still compiles
const SEASON_PARS = /* glsl */ `
#ifndef SU_GRASS_PARS
#define SU_GRASS_PARS
uniform vec3 uGrassColor;
#endif
#ifndef SU_SNOW_PARS
#define SU_SNOW_PARS
uniform float uSnowCover;
#endif
`;
const DETAIL = {
  stone: /* glsl */ `{
    vec2 cell; float j = dJoint(uvW, vec2(1.3, 0.62), 0.05, 0.5, cell);
    float v = dHash(cell) * 0.22 + dNoise(uvW * 3.0) * 0.12;
    vec3 c = diffuseColor.rgb * (0.86 + v);
    c = mix(c * 0.55, c, mix(1.0, j, fadeNear));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  // coursed rubble: rough stones of uneven length in low courses, warm and grey ones mixed, pale lime
  // mortar between them, weathering streaks running down the wall
  rubble: /* glsl */ `{
    vec2 p = uvW + vec2(dNoise(uvW * 1.7) * 0.2, dNoise(uvW.yx * 2.3) * 0.05);
    float row = floor(p.y / 0.36);
    vec2 cell; float j = dJoint(p + vec2(dHash(vec2(row, 7.0)) * 0.7, 0.0), vec2(0.45 + 0.4 * dHash(vec2(row, 3.0)), 0.36), 0.07, 0.37, cell);
    float hs = dHash(cell + row * 13.1);
    vec3 tint = mix(vec3(1.07, 0.98, 0.86), vec3(0.86, 0.89, 0.93), hs);
    vec3 c = diffuseColor.rgb * tint * (0.8 + dHash(cell * 1.7 + 3.1) * 0.32);
    c *= 0.84 + 0.26 * dNoise(uvW * vec2(0.4, 0.12));
    vec3 mortar = diffuseColor.rgb * vec3(1.12, 1.08, 1.0);
    c = mix(mortar, c, mix(1.0, j, fadeNear));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  brick: /* glsl */ `{
    vec2 cell; float j = dJoint(uvW, vec2(0.5, 0.2), 0.035, 0.5, cell);
    float v = dHash(cell) * 0.25;
    vec3 c = diffuseColor.rgb * (0.85 + v);
    c = mix(vec3(0.62, 0.58, 0.52) * 0.8, c, mix(1.0, j, fadeNear));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  marble: /* glsl */ `{
    vec2 cell; float j = dJoint(uvW, vec2(1.6, 1.6), 0.02, 0.0, cell);
    float vein = smoothstep(0.03, 0.0, abs(dNoise(uvW * 1.3 + dNoise(uvW * 4.0) * 1.5) - 0.5));
    vec3 c = diffuseColor.rgb * (0.95 + dHash(cell) * 0.07) * (1.0 - vein * 0.12);
    c *= mix(1.0, mix(0.82, 1.0, j), fadeNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  wood: /* glsl */ `{
    vec2 q = vec2(uvW.x, uvW.y);
    float plank = floor(q.x / 0.24);
    float f = fract(q.x / 0.24);
    float gap = smoothstep(0.0, 0.06, f) * smoothstep(0.0, 0.06, 1.0 - f);
    float grain = dNoise(vec2(q.x * 30.0, q.y * 1.5 + plank * 7.0)) * 0.18;
    vec3 c = diffuseColor.rgb * (0.82 + dHash(vec2(plank, 3.0)) * 0.3 + grain);
    c *= mix(1.0, mix(0.55, 1.0, gap), fadeNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  lawn: /* glsl */ `{
    // mowing stripes and clover patches (hedges and clipped shrubs too: evergreen, no season)
    float stripe = step(0.5, fract(dot(vDW.xz, vec2(0.6, 0.8)) / 6.0));
    float n = dNoise(vDW.xz * 0.35) * 0.5 + dNoise(vDW.xz * 2.1) * 0.5;
    vec3 c = diffuseColor.rgb * (0.88 + 0.12 * stripe) * (0.85 + 0.3 * n);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  // real turf: the lawn pattern, browning off in winter and greening up in spring with the valley's grass
  // (uGrassColor relative to its high-summer colour), and holding the snow on its upper faces
  turf: /* glsl */ `{
    float stripe = step(0.5, fract(dot(vDW.xz, vec2(0.6, 0.8)) / 6.0));
    float n = dNoise(vDW.xz * 0.35) * 0.5 + dNoise(vDW.xz * 2.1) * 0.5;
    vec3 c = diffuseColor.rgb * (0.88 + 0.12 * stripe) * (0.85 + 0.3 * n);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
    vec3 tone = clamp(uGrassColor / vec3(0.112, 0.25, 0.041), vec3(0.5), vec3(2.2));
    diffuseColor.rgb *= mix(vec3(1.0), tone, 0.65);
    float snowUp = smoothstep(0.5, 0.85, vDN.y) * (0.8 + 0.2 * dNoise(vDW.xz * 0.3));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.86, 0.9), clamp(uSnowCover, 0.0, 1.0) * snowUp);
  }`,
  paving: /* glsl */ `{
    vec2 cell; float j = dJoint(uvW, vec2(1.1, 1.1), 0.04, 0.0, cell);
    vec3 c = diffuseColor.rgb * (0.88 + dHash(cell) * 0.18 + dNoise(uvW * 0.4) * 0.1);
    c *= mix(1.0, mix(0.6, 1.0, j), fadeNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
  tin: /* glsl */ `{
    float rib = 0.5 + 0.5 * sin(dot(vDW.xz, vec2(0.707, 0.707)) * 10.0);
    vec3 c = diffuseColor.rgb * (0.86 + 0.14 * mix(0.5, rib, fadeNear)) * (0.9 + 0.2 * dNoise(vDW.xz * 0.3));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, fadeFar);
  }`,
};

function applyDetail(shader, code, scale) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vDW; varying vec3 vDN;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        mat4 dm = modelMatrix;
        #ifdef USE_INSTANCING
          dm = modelMatrix * instanceMatrix;
        #endif
        vDW = (dm * vec4(transformed, 1.0)).xyz;
        vDN = normalize(mat3(dm) * objectNormal);
      }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + DETAIL_COMMON + (code.includes('uGrassColor') ? SEASON_PARS : ''))
    .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 an = abs(vDN);
        vec2 uvW = (an.y > 0.7 ? vDW.xz : an.x > an.z ? vDW.zy : vDW.xy) / ${scale.toFixed(3)};
        float camDd = distance(cameraPosition, vDW);
        float fadeNear = 1.0 - smoothstep(60.0 * ${scale.toFixed(3)}, 220.0 * ${scale.toFixed(3)}, camDd);
        float fadeFar = 1.0 - smoothstep(400.0, 1600.0, camDd);
        ${code}
      }`);
}

/** make sure every material in a subtree receives the shared uniforms */
export function shareAll(root) {
  root.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (m.userData.shared || m.isShaderMaterial || m.isPointsMaterial || m.isSpriteMaterial || m.isLineBasicMaterial) continue;
      shareUniforms(m);
      m.userData.shared = true;
    }
  });
}

export const PAL = {};
export function palette() {
  if (PAL.ready) return PAL;
  PAL.ready = true;
  PAL.marble = mat({ color: '#eeebe3', roughness: 0.38, detail: 'marble' });
  PAL.marbleGlow = mat({ color: '#eeebe3', roughness: 0.38, emissive: '#fff4dc', emissiveIntensity: 0, detail: 'marble' });
  PAL.stone = mat({ color: '#8d877c', roughness: 0.92, detail: 'stone' });
  PAL.darkStone = mat({ color: '#4c4944', roughness: 0.9 });
  PAL.greyStone = mat({ color: '#6f6c66', roughness: 0.92, detail: 'stone' });
  PAL.limestone = mat({ color: '#b5a78e', roughness: 0.9, detail: 'stone' });
  PAL.brick = mat({ color: '#8a4b34', roughness: 0.9, detail: 'brick' });
  PAL.brickPale = mat({ color: '#a8735a', roughness: 0.9, detail: 'brick' });
  PAL.wood = mat({ color: '#5b3a22', roughness: 0.75, detail: 'wood' });
  PAL.woodLight = mat({ color: '#8a6038', roughness: 0.7, detail: 'wood' });
  PAL.deodar = mat({ color: '#6e4a2b', roughness: 0.65, detail: 'wood' });
  PAL.tinGreen = mat({ color: '#3f6b4a', roughness: 0.45, metalness: 0.5, detail: 'tin' });
  PAL.tinRed = mat({ color: '#8c2f26', roughness: 0.45, metalness: 0.5, detail: 'tin' });
  PAL.tinSilver = mat({ color: '#9aa1a6', roughness: 0.35, metalness: 0.7, detail: 'tin' });
  PAL.gold = mat({ color: '#d8b25a', roughness: 0.28, metalness: 0.95 });
  PAL.grass = mat({ color: '#557a35', roughness: 0.95, detail: 'turf' });
  PAL.lawn = mat({ color: '#4f7a2e', roughness: 0.95, detail: 'turf' });
  PAL.path = mat({ color: '#b2a58c', roughness: 0.95, detail: 'paving' });
  PAL.paving = mat({ color: '#a9a294', roughness: 0.85, detail: 'paving' });
  PAL.channel = waterFeatureMaterial();
  PAL.white = mat({ color: '#eeeeea', roughness: 0.6 });
  PAL.whitewash = mat({ color: '#e6e0d2', roughness: 0.85, detail: 'stone', detailScale: 2 });
  PAL.cloth = mat({ color: '#b8342b', roughness: 0.9 });
  PAL.saffronCloth = mat({ color: '#e8891c', roughness: 0.9, side: THREE.DoubleSide });
  PAL.greenCloth = mat({ color: '#1f6b3a', roughness: 0.9, side: THREE.DoubleSide });
  PAL.black = mat({ color: '#1a1a1c', roughness: 0.4 });
  PAL.paint = mat({ color: '#7a2a1e', roughness: 0.6 }); // papier-mâché red-ochre panels
  PAL.paintBlue = mat({ color: '#2d4f73', roughness: 0.6 });
  PAL.glass = mat({ color: '#1c2228', roughness: 0.15, metalness: 0.3, emissive: '#ffb45a', emissiveIntensity: 0 });
  PAL.lamp = new THREE.MeshBasicMaterial({ color: '#ffd59a' });
  return PAL;
}

/**
 * Mughal garden channels, pools and tanks: dark, glassy water that mirrors the sky (through the scene's
 * environment map) with slow ripples. Planar reflections are reserved for the lakes.
 */
export function waterFeatureMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#0d2228', roughness: 0.04, metalness: 0.0, envMapIntensity: 1.6 });
  shareUniforms(m, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWW; uniform float uTime; uniform float uIce;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 p = vWW.xz;
          vec2 g = vec2(sin(p.x * 1.7 + uTime * 1.3) + sin(p.y * 2.3 - uTime * 1.1), cos(p.y * 1.9 + uTime * 0.9) + cos(p.x * 2.7 - uTime * 1.6)) * 0.03 * (1.0 - uIce);
          if (abs(vNormal.y) > 0.0) normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.5, uIce);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.6, 0.64), uIce);`);
  });
  m.customProgramCacheKey = () => 'water-feature';
  m.userData.shared = true;
  return m;
}

/**
 * Building material: procedural windows on walls (lit at night), tin roofs.
 * Works for merged meshes (aBase attribute) and instanced meshes (base = instance origin).
 * combined: far-LOD houses whose single geometry carries both walls and roof (aRoof flag, aRoofCol per instance).
 */
export function buildingMaterial(U, { instanced = false, roof = false, combined = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: roof ? 0.5 : 0.88, metalness: roof ? 0.45 : 0, vertexColors: !instanced });
  m.userData.shared = true;
  shareUniforms(m, (shader) => {
    shader.uniforms.uWindowLit = U.uWindowLit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBW; varying vec3 vBN; varying float vBBase; varying float vBSeed; varying float vBTop;
        ${instanced ? '' : 'attribute float aBase;'}
        ${combined ? 'attribute float aRoof; attribute vec3 aRoofCol; varying float vRoof; varying vec3 vRoofCol;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          vec4 w = modelMatrix * im * vec4(transformed, 1.0);
          vBW = w.xyz;
          vBN = normalize(mat3(modelMatrix) * mat3(im) * objectNormal);
          #ifdef USE_INSTANCING
            vec4 o = modelMatrix * im * vec4(0.0, 0.0, 0.0, 1.0);
            vBBase = o.y;
            vBTop = (modelMatrix * im * vec4(0.0, 1.0, 0.0, 1.0)).y;
            vBSeed = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453);
          #else
            vBBase = aBase;
            vBTop = 1e5;
            vBSeed = fract(aBase * 0.137);
          #endif
          ${combined ? 'vRoof = aRoof; vRoofCol = aRoofCol;' : ''}
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBW; varying vec3 vBN; varying float vBBase; varying float vBSeed; varying float vBTop;
        ${combined ? 'varying float vRoof; varying vec3 vRoofCol;' : ''}
        uniform float uWindowLit; uniform float uNight; uniform float uSnowCover; uniform float uSnowFall;
        float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        vec3 gWinEm; float gWin;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        gWinEm = vec3(0.0); gWin = 0.0;
        float camDist = distance(cameraPosition, vBW);

        ${roof ? `
        {
          // corrugated tin ribs + weathering streaks (ribs fade out before they can alias)
          float ribFade = 1.0 - smoothstep(250.0, 900.0, camDist);
          float rib = mix(0.5, 0.5 + 0.5 * sin(dot(vBW.xz, vec2(0.707, 0.707)) * 9.0), ribFade);
          diffuseColor.rgb *= 0.88 + 0.12 * rib;
          diffuseColor.rgb *= 0.85 + 0.25 * bHash(floor(vBW * 0.5));
          // darker eaves where the roof meets the wall line
          diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 0.18, vBW.y - vBBase));
          // snow lies on the tin roofs (and slides off the steep ones)
          float sn = max(uSnowCover, uSnowFall * 0.5) * smoothstep(0.35, 0.75, vBN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), sn * (0.8 + 0.2 * rib));
        }` : `
        if (abs(vBN.y) < 0.4${combined ? ' && vRoof < 0.5' : ''}) {
          vec2 t = normalize(vec2(-vBN.z, vBN.x));
          float u = dot(vBW.xz, t);
          float y = vBW.y - vBBase;
          float fl = floor(y / 3.1);
          vec2 cell = vec2(floor(u / 2.7), fl);
          vec2 f = vec2(fract(u / 2.7), fract(y / 3.1));
          float below = step(vBW.y, vBTop - 0.6);
          float isWin = step(0.28, f.x) * step(f.x, 0.78) * step(0.3, f.y) * step(f.y, 0.82) * step(1.6, y) * step(fl, 6.0) * below;
          float h = bHash(vec3(cell, vBSeed * 91.0) + floor(vBW.xz * 0.01).xyy);
          isWin *= step(0.12, h);
          // far away the window grid would alias into moiré & flicker: blend to its average instead
          float wf = smoothstep(450.0, 1400.0, camDist);
          float avgWin = 0.25 * 0.88 * step(1.6, y) * below;
          float lit = step(h, 0.12 + uWindowLit * 0.88) * isWin;
          vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.85, 0.6), bHash(vec3(cell.yx, 3.0)));
          // timber bands (dhajji dewari / taq construction) between floors
          float band = smoothstep(0.0, 0.05, f.y) * (1.0 - smoothstep(0.08, 0.13, f.y)) * step(0.6, y) * below;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.15, 0.1), band * 0.6 * (1.0 - wf));
          float winA = mix(isWin, avgWin, wf);
          // window reveal: a lighter frame around each pane
          float frame = step(0.24, f.x) * step(f.x, 0.82) * step(0.26, f.y) * step(f.y, 0.86) * (1.0 - isWin) * step(1.6, y) * below * step(0.12, h);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.58, 0.5), frame * 0.5 * (1.0 - wf));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.07, 0.08), winA * 0.85);
          gWin = winA;
          gWinEm = mix(warm * lit, vec3(1.0, 0.72, 0.4) * avgWin * (0.12 + uWindowLit * 0.88) * 0.4, wf) * uNight * 2.2;
          // ground contact: damp plinth & soil splash darken the bottom of every wall
          diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 2.2, y));
        }`}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${combined ? `
        if (vRoof > 0.5) {
          diffuseColor.rgb = vRoofCol * (0.85 + 0.25 * bHash(floor(vBW * 0.5)));
          float sn = max(uSnowCover, uSnowFall * 0.5) * smoothstep(0.35, 0.75, vBN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), sn);
        }` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.15, gWin);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gWinEm;`);
  });
  m.customProgramCacheKey = () => `bld-${instanced ? 'i' : 'm'}-${roof ? 'r' : 'w'}-${combined ? 'c' : ''}`;
  return m;
}
