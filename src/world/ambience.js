// Small things that make the valley feel alive, all animated on the GPU:
//   · chinar leaves drifting down in Harud (and almond petals in spring), only where trees are
//   · wood smoke curling from old-city chimneys on cold mornings and evenings (bukhari stoves)
//   · fireflies over the gardens and lake shores on warm summer nights
import * as THREE from 'three';
import { U } from '../core/uniforms.js';
import { TERRAIN_GLSL } from './terrain.js';
import { smoothstep, clamp } from '../core/geo.js';

const quad = () => {
  const base = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('uv', base.attributes.uv);
  return g;
};
const rand4 = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };

// ------------------------------------------------------------------------------------------- leaves
export class FallingLeaves {
  constructor(terrain, count = 2600) {
    const g = quad();
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(rand4(count), 4));
    g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rand4(count), 4));
    g.instanceCount = count;
    const n = terrain.near;
    this.uniforms = {
      uTime: U.uTime, uWind: U.uWind, uSunDir: U.uSunDir, uBox: { value: 70 }, uCam: { value: new THREE.Vector3() },
      uDensity: { value: 0 }, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() }, uPetal: { value: 0 },
      uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.3, 0.3, 0.3) },
      uMaskA: { value: terrain.texMaskA }, uMaskHalf: { value: terrain.maskHalf },
      uHTex: { value: terrain.texNear }, uHInfo: { value: new THREE.Vector4(n.half, n.cell, n.size, 0) },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aOff; attribute vec4 aRnd;
        uniform float uTime; uniform vec2 uWind; uniform float uBox; uniform vec3 uCam; uniform float uDensity; uniform float uPetal;
        uniform sampler2D uMaskA; uniform float uMaskHalf; uniform vec3 uSunDir;
        ${TERRAIN_GLSL}
        varying vec2 vUv; varying float vA; varying vec3 vN; varying float vTint; varying vec3 vView;
        vec3 rot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
        void main() {
          float fall = mix(0.9, 0.45, uPetal) * (0.7 + 0.6 * aRnd.x);
          vec3 p = aOff.xyz * uBox;
          p.y -= uTime * fall;
          float sway = 1.2 + aRnd.y;
          p.x += sin(uTime * 0.9 * sway + aRnd.z * 20.0) * 1.4 + uWind.x * uTime * 0.55;
          p.z += cos(uTime * 0.7 * sway + aRnd.w * 20.0) * 1.4 + uWind.y * uTime * 0.55;
          vec3 local = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 wp = uCam + local;
          float ground = terrainH(wp.xz);
          vec2 muv = (wp.xz + uMaskHalf) / (2.0 * uMaskHalf);
          vec4 m = texture2D(uMaskA, muv);
          float trees = clamp(m.b * 1.4 + m.g * 0.35, 0.0, 1.0) * (1.0 - smoothstep(0.3, 0.6, m.r) * 0.85);
          float hgt = wp.y - ground;
          vA = step(aRnd.w, uDensity * trees) * smoothstep(-0.2, 0.6, hgt) * (1.0 - smoothstep(18.0, 30.0, hgt))
             * (1.0 - smoothstep(uBox * 0.32, uBox * 0.5, length(local)));
          // tumbling: spin about a random axis
          vec3 axis = normalize(aRnd.xyz - 0.5 + 1e-3);
          float ang = uTime * (1.5 + 2.5 * aRnd.y) + aRnd.x * 6.28;
          float size = mix(0.17, 0.07, uPetal) * (0.75 + 0.5 * aRnd.z);
          vec3 corner = rot(vec3(position.xy * size, 0.0), axis, ang);
          vN = rot(vec3(0.0, 0.0, 1.0), axis, ang);
          vec3 w = wp + corner;
          vView = normalize(cameraPosition - w);
          vUv = uv; vTint = aRnd.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
          if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uSunDir; uniform float uPetal;
        varying vec2 vUv; varying float vA; varying vec3 vN; varying float vTint; varying vec3 vView;
        void main() {
          vec2 c = vUv - 0.5;
          float r = length(c), th = atan(c.y, c.x);
          // chinar leaf: five pointed lobes; petal: a soft oval
          float lobes = mix(0.3 + 0.17 * pow(abs(cos(th * 2.5)), 0.6), 0.45 * (1.0 - 0.35 * abs(c.x) * 2.0), uPetal);
          if (r > lobes) discard;
          vec3 base = mix(uColA, uColB, vTint);
          float ndl = abs(dot(normalize(vN), uSunDir));
          float back = pow(max(dot(-vView, uSunDir), 0.0), 4.0); // translucent when backlit
          vec3 col = base * (uAmb * 1.3 + uSunCol * (ndl * 0.8 + back * 0.9));
          gl_FragColor = vec4(col, vA);
        }`,
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
    this.terrain = terrain;
  }
  update(camera, season, sunCol, amb, U2) {
    const harud = season.chinarLeaf > 0.02 ? smoothstep(288, 305, season.doy) * (1 - smoothstep(338, 348, season.doy)) : 0;
    const petals = season.almond;
    const amt = Math.max(harud * 0.9, petals * 0.8) * (1 - clamp(U2.uRain.value * 2, 0, 0.7));
    const cp = camera.position, ground = this.terrain.heightAt(cp.x, cp.z);
    this.mesh.visible = amt > 0.01 && cp.y - ground < 120;
    if (!this.mesh.visible) return;
    const u = this.uniforms;
    u.uDensity.value = amt;
    u.uPetal.value = petals > harud ? 1 : 0;
    if (petals > harud) { u.uColA.value.set('#f6dbe4'); u.uColB.value.set('#fff6f8'); }
    else { u.uColA.value.copy(U2.uLeafColor.value); u.uColB.value.set('#d9a02c').lerp(U2.uLeafColor.value, 0.4); }
    // keep the particle box in the layer where leaves actually fall
    u.uCam.value.set(cp.x, clamp(cp.y, ground + 6, ground + 22), cp.z);
    u.uSunCol.value.copy(sunCol);
    u.uAmb.value.copy(amb);
  }
}

// ------------------------------------------------------------------------------------------- smoke
const PUFFS = 7;
export class ChimneySmoke {
  constructor(chimneys) {
    const n = chimneys.length * PUFFS;
    const g = quad();
    const base = new Float32Array(n * 4), rnd = rand4(n);
    for (let i = 0; i < chimneys.length; i++) for (let k = 0; k < PUFFS; k++) {
      const j = i * PUFFS + k;
      base[j * 4] = chimneys[i][0]; base[j * 4 + 1] = chimneys[i][1]; base[j * 4 + 2] = chimneys[i][2]; base[j * 4 + 3] = k / PUFFS;
      rnd[j * 4] = rnd[i * PUFFS * 4]; // same chimney → same rhythm
    }
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
    g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4));
    g.instanceCount = n;
    this.uniforms = {
      uTime: U.uTime, uWind: U.uWind, uDensity: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.4, 0.4, 0.45) },
      uFogColor: U.uFogColor,
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aBase; attribute vec4 aRnd;
        uniform float uTime; uniform vec2 uWind; uniform float uDensity;
        varying vec2 vUv; varying float vA; varying float vAge; varying float vDist;
        void main() {
          float life = 16.0 + aRnd.y * 8.0;
          float ph = fract(uTime / life + aBase.w + aRnd.x);
          float age = ph * life;
          float wl = length(uWind);
          vec3 p = aBase.xyz;
          // buoyant rise that bends over with the wind, plus slow turbulence
          p.y += age * (1.1 - 0.5 * ph) * mix(1.0, 0.45, clamp(wl / 6.0, 0.0, 1.0));
          p.xz += uWind * age * 0.75 + vec2(sin(age * 0.6 + aRnd.z * 9.0), cos(age * 0.5 + aRnd.w * 9.0)) * age * 0.12;
          float size = 1.3 + age * 0.62;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vDist = -mv.z;
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
          vUv = uv; vAge = ph;
          vA = uDensity * smoothstep(0.0, 0.06, ph) * pow(1.0 - ph, 1.6) * step(aRnd.w, 0.92) * (1.0 - smoothstep(1500.0, 2600.0, vDist));
          if (vA < 0.004 || vDist < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; uniform vec3 uAmb; uniform vec3 uFogColor;
        varying vec2 vUv; varying float vA; varying float vAge; varying float vDist;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 c = vUv - 0.5;
          float r = length(c) * 2.0;
          float puff = (1.0 - smoothstep(0.35, 1.0, r)) * (0.65 + 0.35 * n2(vUv * 5.0 + vAge * 3.0));
          float a = puff * vA * 0.75;
          if (a < 0.003) discard;
          vec3 col = mix(vec3(0.66, 0.67, 0.7), vec3(0.86, 0.86, 0.88), vAge) * (uAmb * 1.5 + uLight * 0.7);
          col = mix(col, uFogColor, clamp(vDist / 9000.0, 0.0, 0.6));
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }
  update(wx, hour, sunCol, amb) {
    // bukharis are lit on cold mornings and evenings; strong wind and rain disperse the plumes
    const cold = 1 - smoothstep(6, 13, wx.temp);
    const tod = smoothstep(4.5, 6, hour) * (1 - smoothstep(10, 11.5, hour)) + smoothstep(16, 17.5, hour) * (1 - smoothstep(23, 24, hour)) + (hour < 1 ? 0.6 : 0);
    const amt = cold * clamp(tod, 0.15, 1) * (1 - clamp((wx.wind - 4) / 8, 0, 0.8)) * (1 - clamp((wx.rain ?? 0) / 3, 0, 0.9));
    this.mesh.visible = amt > 0.02;
    this.uniforms.uDensity.value = amt;
    this.uniforms.uLight.value.copy(sunCol);
    this.uniforms.uAmb.value.copy(amb);
  }
}

// ------------------------------------------------------------------------------------------- fireflies
export class Fireflies {
  constructor(spots, pixelRatio = 1) {
    const n = spots.length;
    const pos = new Float32Array(n * 3);
    spots.forEach((p, i) => { pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2]; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rand4(n), 4));
    g.computeBoundingSphere();
    this.uniforms = { uTime: U.uTime, uOn: { value: 0 }, uPR: { value: pixelRatio } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aRnd; uniform float uTime; uniform float uOn; uniform float uPR; varying float vA;
        void main() {
          float t = uTime * (0.25 + aRnd.x * 0.3);
          vec3 p = position + vec3(sin(t + aRnd.y * 30.0) * 3.0, 0.8 + 1.2 * sin(t * 1.3 + aRnd.z * 20.0), cos(t * 0.8 + aRnd.w * 30.0) * 3.0);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = max(-mv.z, 1.0);
          float blink = pow(max(0.0, sin(uTime * (1.4 + aRnd.x * 1.6) + aRnd.y * 40.0)), 10.0);
          vA = uOn * blink * (1.0 - smoothstep(180.0, 420.0, d));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(90.0 / d, 2.0, 9.0) * uPR;
          if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5; float r = dot(c, c) * 4.0;
          float a = exp(-r * 5.0) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * a * 4.0, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.renderOrder = 7;
    this.points.visible = false;
  }
  update(season, night, temp, pr) {
    const summer = smoothstep(150, 165, season.doy) * (1 - smoothstep(225, 240, season.doy));
    const on = summer * smoothstep(0.55, 0.9, night) * smoothstep(14, 18, temp);
    this.points.visible = on > 0.01;
    this.uniforms.uOn.value = on;
    this.uniforms.uPR.value = pr;
  }
}
