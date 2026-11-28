// GPU ray-marched terrain shadows: for every texel of the near terrain, march the heightfield towards the
// key light (sun/moon), including far mountains and earth curvature. Gives accurate long shadows of
// Zabarwan at sunrise and Pir Panjal at sunset at any distance, softened by the solar disc size.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';

export class TerrainShadow {
  constructor(renderer, terrain, size = 1024) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.rt.texture.minFilter = THREE.LinearFilter; this.rt.texture.magFilter = THREE.LinearFilter;
    this.rt.texture.generateMipmaps = false;
    const n = terrain.near, f = terrain.far;
    this.half = n.half;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uHN: { value: terrain.texNear }, uHNInfo: { value: new THREE.Vector4(n.half, n.cell, n.size, 0) },
        uHF: { value: terrain.texFar }, uHFInfo: { value: new THREE.Vector4(f.half, f.cell, f.size, 0) },
        uL: { value: new THREE.Vector3(0, 1, 0) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uHN; uniform vec4 uHNInfo; uniform sampler2D uHF; uniform vec4 uHFInfo; uniform vec3 uL;
        varying vec2 vUv;
        float hN(vec2 xz) { return texture2D(uHN, ((xz + uHNInfo.x) / uHNInfo.y + 0.5) / uHNInfo.z).r; }
        float hF(vec2 xz) { return texture2D(uHF, ((xz + uHFInfo.x) / uHFInfo.y + 0.5) / uHFInfo.z).r; }
        float hAny(vec2 xz) { return (abs(xz.x) < uHNInfo.x && abs(xz.y) < uHNInfo.x) ? hN(xz) : hF(xz); }
        void main() {
          vec2 xz = (vUv - 0.5) * 2.0 * uHNInfo.x;
          if (uL.y < -0.035) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          float h0 = hN(xz) + 2.0;
          float lxz = max(length(uL.xz), 1e-4);
          vec2 dir = uL.xz / lxz;
          float tanA = uL.y / lxz;
          float vis = 1.0;
          float t = 18.0;
          for (int i = 0; i < 96; i++) {
            vec2 p = xz + dir * t;
            if (abs(p.x) > uHFInfo.x || abs(p.y) > uHFInfo.x) break;
            float hs = hAny(p) - t * t * 6.79e-8;
            float rayH = h0 + t * tanA;
            float pen = t * 0.0095 + 3.0; // solar disc ~0.53°
            vis = min(vis, smoothstep(-pen, pen, rayH - hs));
            if (vis < 0.01) break;
            t = t * 1.075 + 12.0;
            if (t > 85000.0) break;
          }
          // fade direct light as the source sinks below the astronomical horizon
          vis *= smoothstep(-0.035, 0.01, uL.y);
          gl_FragColor = vec4(vis, vis, vis, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.last = new THREE.Vector3(9, 9, 9);
    U.uTerrainShadow.value = this.rt.texture;
    U.uShadowXf.value.set(-this.half, -this.half, 1 / (2 * this.half), 1 / (2 * this.half));
    U.uShadowOn.value = 1;
  }
  update(lightDir, force = false) {
    if (!force && lightDir.angleTo(this.last) < 0.0012) return false;
    this.last.copy(lightDir);
    this.mat.uniforms.uL.value.copy(lightDir);
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    return true;
  }
}

/**
 * Horizon-based ambient occlusion of the terrain, baked once on the GPU. For every texel the horizon is
 * searched in 12 azimuths out to ~6 km (near grid + far ring, earth curvature included); the sky fraction
 * that remains visible darkens ambient & sky light. Gives gullies, valleys and the folds of Zabarwan the
 * depth they have in reality, especially on flat-lit overcast days.
 */
export function bakeTerrainAO(renderer, terrain, which = 'near', size = 1024) {
  const n = terrain.near, f = terrain.far;
  const grid = which === 'near' ? n : f;
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false });
  rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter;
  rt.texture.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHN: { value: terrain.texNear }, uHNInfo: { value: new THREE.Vector4(n.half, n.cell, n.size, 0) },
      uHF: { value: terrain.texFar }, uHFInfo: { value: new THREE.Vector4(f.half, f.cell, f.size, 0) },
      uHalf: { value: grid.half }, uCell: { value: grid.cell },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uHN; uniform vec4 uHNInfo; uniform sampler2D uHF; uniform vec4 uHFInfo; uniform float uHalf; uniform float uCell;
      varying vec2 vUv;
      float hN(vec2 xz) { return texture2D(uHN, ((xz + uHNInfo.x) / uHNInfo.y + 0.5) / uHNInfo.z).r; }
      float hF(vec2 xz) { return texture2D(uHF, ((xz + uHFInfo.x) / uHFInfo.y + 0.5) / uHFInfo.z).r; }
      float hAny(vec2 xz) { return (abs(xz.x) < uHNInfo.x - uHNInfo.y && abs(xz.y) < uHNInfo.x - uHNInfo.y) ? hN(xz) : hF(xz); }
      void main() {
        // texel centres map exactly onto the sampling convention of the terrain shader (uMaskHalf-style)
        vec2 xz = (vUv - 0.5) * 2.0 * uHalf;
        float h0 = hAny(xz) + 1.5;
        float occ = 0.0;
        const int DIRS = 12;
        for (int d = 0; d < DIRS; d++) {
          float a = (float(d) + 0.37) * 6.2831853 / float(DIRS);
          vec2 dir = vec2(cos(a), sin(a));
          float best = 0.0; // tangent of the horizon elevation
          float t = uCell * 0.9;
          for (int i = 0; i < 18; i++) {
            vec2 p = xz + dir * t;
            if (abs(p.x) > uHFInfo.x || abs(p.y) > uHFInfo.x) break;
            float dh = hAny(p) - t * t * 6.79e-8 - h0;
            best = max(best, dh / t);
            t *= 1.42;
            if (t > 6500.0) break;
          }
          // fraction of a cosine-weighted hemisphere slice hidden below that horizon
          float s = best / sqrt(1.0 + best * best);
          occ += s * s;
        }
        float ao = 1.0 - occ / float(DIRS);
        gl_FragColor = vec4(vec3(ao), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(prev);
  mat.dispose(); quad.geometry.dispose();
  return rt.texture;
}
