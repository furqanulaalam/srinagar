// Ray-marched cloud layers: low cumulus/stratus slab, altocumulus sheet and cirrus, all drifting with the
// real wind. The same coverage fields drive cloud shadows on the ground (see uniforms.js).
import * as THREE from 'three';
import { U, NOISE_GLSL, CLOUD_FUNCS_GLSL } from '../core/uniforms.js';
import { SKY_R } from './sky.js';

export class Clouds {
  constructor(steps = 10) {
    this.uniforms = {
      uSunCol: { value: new THREE.Color(1, 1, 1) },
      uAmbTop: { value: new THREE.Color(0.5, 0.6, 0.8) },
      uAmbBot: { value: new THREE.Color(0.3, 0.3, 0.35) },
      uHorizon: U.uFogColor,
      uStorm: { value: 0 },
      uHazeCam: { value: 0 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uSteps: { value: steps }, // ≤ STEPS; lowered for the (blurry, half-res) lake reflection
    };
    for (const k of ['uCloudLow', 'uCloudMid', 'uCloudHigh', 'uCloudOffset', 'uCloudBase', 'uCloudTop', 'uCloudTex', 'uCloudXf', 'uCloudTexOn', 'uLightDir', 'uSunDir', 'uLightning', 'uTime', 'uDayFactor']) this.uniforms[k] = U[k];
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { STEPS: steps },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vWorld;
        uniform vec3 uSunCol; uniform vec3 uAmbTop; uniform vec3 uAmbBot; uniform vec3 uHorizon; uniform float uStorm; uniform float uHazeCam;
        uniform vec3 uLightDir; uniform vec3 uSunDir; uniform float uLightning; uniform float uTime; uniform float uDayFactor; uniform vec2 uWindDir; uniform int uSteps;
        #include <logdepthbuf_pars_fragment>
        ${NOISE_GLSL}
        ${CLOUD_FUNCS_GLSL}
        float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
        float lowDensity(vec3 p, float cov) {
          float hf = clamp((p.y - uCloudBase) / (uCloudTop - uCloudBase), 0.0, 1.0);
          float top = mix(0.35, 1.0, cov * cov);
          float prof = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(top * 0.55, top, hf));
          float d = cov * prof;
          // erode edges with 3D-ish detail
          float det = atmoNoise(p.xz * 0.0021 + p.y * 0.0013 + uTime * 0.01) * 0.6 + atmoNoise(p.xz * 0.006 - p.y * 0.002) * 0.4;
          return max(0.0, d - det * 0.35 * (1.0 - cov * 0.5)) * 1.4;
        }
        void main() {
          #include <logdepthbuf_fragment>
          vec3 ro = cameraPosition;
          vec3 rd = normalize(vWorld - ro);
          vec3 L = normalize(uLightDir);
          float cosT = dot(rd, L);
          float phase = mix(hg(cosT, 0.6), hg(cosT, -0.2), 0.3) * 6.0 + 0.4;
          vec3 accum = vec3(0.0); float trans = 1.0;
          float dayAmb = 1.0;

          // ---- low slab
          if (uCloudLow > 0.01) {
            float t0, t1;
            if (abs(rd.y) < 1e-4) { t0 = 0.0; t1 = 0.0; }
            else {
              float ta = (uCloudBase - ro.y) / rd.y, tb = (uCloudTop - ro.y) / rd.y;
              t0 = max(min(ta, tb), 0.0); t1 = max(ta, tb);
            }
            t1 = min(t1, t0 + 9000.0);
            float maxD = 70000.0;
            if (t1 > t0 && t0 < maxD) {
              int nSteps = min(uSteps, STEPS);
              float dt = (t1 - t0) / float(nSteps);
              float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              for (int i = 0; i < STEPS; i++) {
                if (i >= nSteps) break;
                float t = t0 + (float(i) + jitter) * dt;
                vec3 p = ro + rd * t;
                float cov = cloudLowField(p.xz);
                if (cov < 0.01) continue;
                float d = lowDensity(p, cov);
                if (d < 0.003) continue;
                // light march (2 taps)
                vec3 pl = p + L * 250.0; vec3 pl2 = p + L * 800.0;
                float dl = lowDensity(pl, cloudLowField(pl.xz)) + lowDensity(pl2, cloudLowField(pl2.xz)) * 1.5;
                float sigma = d * 0.0065 * (1.0 + uStorm);
                float beer = exp(-dl * 2.2 * (1.0 + uStorm * 1.5));
                float powder = 1.0 - exp(-d * 3.0);
                float hf = clamp((p.y - uCloudBase) / (uCloudTop - uCloudBase), 0.0, 1.0);
                vec3 amb = mix(uAmbBot, uAmbTop, hf) * (1.0 - uStorm * 0.4);
                vec3 S = uSunCol * beer * phase * mix(0.6, 1.0, powder) + amb;
                S += uLightning * vec3(1.6, 1.7, 2.0) * exp(-dl);
                float a = 1.0 - exp(-sigma * dt);
                accum += trans * a * S;
                trans *= 1.0 - a;
                if (trans < 0.03) break;
              }
              float fade = smoothstep(maxD, maxD * 0.35, t0);
              accum *= fade; trans = mix(1.0, trans, fade);
              // aerial perspective on distant clouds
              float haze = max(1.0 - exp(-t0 / 45000.0), 1.0 - exp(-t0 * uHazeCam));
              accum = mix(accum, uHorizon * (1.0 - trans), haze * 0.9);
            }
          }
          // ---- altocumulus sheet at ~5.2 km
          if (uCloudMid > 0.01 && trans > 0.03) {
            float t = (5200.0 - ro.y) / rd.y;
            if (t > 0.0 && t < 120000.0) {
              vec3 p = ro + rd * t;
              float m = cloudMidField(p.xz);
              float lit = 0.75 + 0.25 * cloudMidField(p.xz + L.xz * 600.0);
              vec3 S = uSunCol * (0.55 + phase * 0.25) * (1.15 - lit * 0.4) + uAmbTop * 0.9;
              float a = m * 0.85 * smoothstep(120000.0, 30000.0, t);
              vec3 c = mix(S, uHorizon, 1.0 - exp(-t / 60000.0));
              accum += trans * a * c; trans *= 1.0 - a;
            }
          }
          // ---- cirrus at ~9 km, streaked along the wind
          if (uCloudHigh > 0.01 && trans > 0.03) {
            float t = (9000.0 - ro.y) / rd.y;
            if (t > 0.0 && t < 200000.0) {
              vec2 xz = (ro + rd * t).xz + uCloudOffset * 2.5;
              vec2 w = normalize(uWindDir + 1e-4); vec2 q = vec2(dot(xz, w), dot(xz, vec2(-w.y, w.x)));
              float n = atmoFbm(q * vec2(0.00003, 0.00022));
              float c = smoothstep(1.0 - uCloudHigh * 0.9, 1.25 - uCloudHigh * 0.6, n + 0.15);
              float a = c * 0.6 * smoothstep(200000.0, 50000.0, t);
              vec3 col = uSunCol * (0.6 + 0.4 * phase) + uAmbTop;
              col = mix(col, uHorizon, 1.0 - exp(-t / 90000.0));
              accum += trans * a * col; trans *= 1.0 - a;
            }
          }
          float alpha = 1.0 - trans;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(accum / max(alpha, 1e-3), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_R * 0.8, 48, 24), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -800;
  }
  setSteps(n) { this.material.defines.STEPS = n; this.uniforms.uSteps.value = n; this.material.needsUpdate = true; }
  update(camera) { this.mesh.position.copy(camera.position); }
}
