// Point lights rendered as glowing sprites (street lamps, houseboat strings, floodlights).
// Cheap: one Points draw, faded by night factor, picked up by bloom and the water reflection.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';

export class NightLights {
  constructor() {
    this.pos = []; this.col = []; this.size = []; this.phase = []; this.kind = [];
  }
  add(x, y, z, color = '#ffc67a', size = 1, kind = 0) {
    const c = new THREE.Color(color);
    this.pos.push(x, y, z); this.col.push(c.r, c.g, c.b); this.size.push(size); this.phase.push(Math.random() * 6.28); this.kind.push(kind);
  }
  build(pixelRatio) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.size, 1));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phase, 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    this.uniforms = { uNight: U.uNight, uTime: U.uTime, uPR: { value: pixelRatio }, uScale: { value: 1 }, uFestive: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aSize; attribute float aPhase; attribute float aKind; varying vec3 vC; varying float vA;
        uniform float uNight; uniform float uTime; uniform float uPR; uniform float uScale; uniform float uFestive;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = -mv.z;
          gl_Position = projectionMatrix * mv;
          float flick = aKind > 1.5 ? 0.75 + 0.25 * sin(uTime * 9.0 + aPhase) * sin(uTime * 5.3 + aPhase * 2.0) : 1.0;
          float on = aKind > 2.5 ? uFestive : 1.0;
          vA = smoothstep(0.2, 0.75, uNight) * flick * on;
          vC = color;
          gl_PointSize = clamp(aSize * 900.0 / max(d, 1.0), 1.5, 40.0) * uPR * uScale;
          if (vA < 0.01) gl_PointSize = 0.0;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0;
          float core = exp(-r * r * 10.0), halo = exp(-r * 3.5) * 0.35;
          float a = (core + halo) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC * (core * 3.5 + halo * 0.9) * vA, 1.0);
        }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    console.info('[lights]', this.size.length);
    return this.points;
  }
}
