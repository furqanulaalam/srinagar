// Mughal-garden fountain jets as GPU particles: every droplet follows a real ballistic arc (v0 from the
// jet height, g = 9.81), drifts with the wind, catches the sun and fades as it falls back into the channel.
// One draw call for every fountain in the city; the animation costs nothing on the CPU.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';

const PER_JET = 90;

export class Fountains {
  constructor(jets, pixelRatio = 1) {
    const n = jets.length * PER_JET;
    const base = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    let k = 0;
    jets.forEach((j, ji) => {
      const height = j[3] ?? 2.6 + ((ji * 7) % 5) * 0.15;
      for (let i = 0; i < PER_JET; i++, k++) {
        base[k * 3] = j[0]; base[k * 3 + 1] = j[1]; base[k * 3 + 2] = j[2];
        seed[k * 4] = Math.random(); // phase
        seed[k * 4 + 1] = Math.random() * Math.PI * 2; // spray azimuth
        seed[k * 4 + 2] = 0.85 + Math.random() * 0.3; // speed jitter
        seed[k * 4 + 3] = height;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(base, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.computeBoundingSphere();
    this.uniforms = {
      uTime: U.uTime, uWind: U.uWind, uPR: { value: pixelRatio }, uOn: { value: 1 },
      uLight: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.4, 0.45, 0.5) },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime; uniform vec2 uWind; uniform float uPR; uniform float uOn;
        varying float vA; varying float vT;
        void main() {
          float v0 = sqrt(2.0 * 9.81 * aSeed.w) * aSeed.z;
          float T = 2.0 * v0 / 9.81;
          float t = fract(uTime / T + aSeed.x) * T;
          float spread = 0.1 + 0.08 * fract(aSeed.x * 13.7);
          vec3 vel = vec3(cos(aSeed.y) * spread, v0, sin(aSeed.y) * spread);
          vec3 p = position + vel * t + vec3(0.0, -4.905 * t * t, 0.0);
          p.xz += uWind * 0.06 * t * t;
          vT = t / T;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 1.0);
          float sz = 45.0 * uPR / d;
          // sub-pixel droplets fade instead of shimmering
          vA = uOn * smoothstep(0.0, 0.08, vT) * (1.0 - smoothstep(0.85, 1.0, vT)) * clamp(sz, 0.2, 1.0) * (1.0 - smoothstep(250.0, 600.0, d));
          gl_PointSize = clamp(sz, 1.0, 9.0);
          if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; uniform vec3 uAmb; varying float vA; varying float vT;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = dot(c, c) * 4.0;
          float a = (1.0 - r) * vA * 0.75;
          if (a < 0.01) discard;
          vec3 col = uAmb * 1.2 + uLight * (0.55 + 0.45 * (1.0 - vT));
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.renderOrder = 6;
    this.points.frustumCulled = true;
  }
  update(on, sunCol, ambCol) {
    this.points.visible = on;
    this.uniforms.uLight.value.copy(sunCol);
    this.uniforms.uAmb.value.copy(ambCol);
  }
  setPixelRatio(pr) { this.uniforms.uPR.value = pr; }
}
