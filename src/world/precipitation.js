// Rain streaks and snowflakes in a box that travels with the camera; intensity from mm/h, slant from wind.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';

export class Precipitation {
  constructor(count = 40000) {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    const off = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { off[i * 4] = Math.random(); off[i * 4 + 1] = Math.random(); off[i * 4 + 2] = Math.random(); off[i * 4 + 3] = Math.random(); }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = count;
    this.count = count;
    this.uniforms = {
      uTime: U.uTime, uWind: U.uWind, uBox: { value: 70 }, uRain: { value: 0 }, uSnow: { value: 0 }, uCam: { value: new THREE.Vector3() },
      uLight: { value: new THREE.Color(1, 1, 1) }, uLightning: U.uLightning, uDensity: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aOff; uniform float uTime; uniform vec2 uWind; uniform float uBox; uniform float uRain; uniform float uSnow; uniform vec3 uCam; uniform float uDensity;
        varying vec2 vUv; varying float vA; varying float vSnow;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          float isSnow = step(0.5, uSnow);
          vSnow = isSnow;
          float fall = mix(8.5, 1.1, isSnow) * (0.8 + 0.4 * aOff.w);
          vec3 vel = vec3(uWind.x, -fall, uWind.y) * vec3(mix(0.9, 0.7, isSnow), 1.0, mix(0.9, 0.7, isSnow));
          vec3 p = aOff.xyz * uBox;
          p += vel * uTime;
          // snow flutter
          p.x += isSnow * sin(uTime * (0.8 + aOff.w) + aOff.x * 40.0) * 0.6;
          p.z += isSnow * cos(uTime * (0.7 + aOff.y) + aOff.z * 40.0) * 0.6;
          vec3 local = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 wp = uCam + local;
          vA = step(aOff.w, uDensity) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, length(local)));
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          // billboard: streak aligned to velocity (rain) or round flake (snow)
          vec3 vdir = normalize((viewMatrix * vec4(vel, 0.0)).xyz);
          vec2 sz = isSnow > 0.5 ? vec2(0.035, 0.035) : vec2(0.008, 0.45 + fall * 0.03);
          vec3 up = isSnow > 0.5 ? vec3(0.0, 1.0, 0.0) : vdir;
          vec3 side = normalize(cross(up, vec3(0.0, 0.0, 1.0)) + 1e-5);
          mv.xyz += side * position.x * sz.x * 2.0 + up * position.y * sz.y;
          vUv = uv;
          gl_Position = projectionMatrix * mv;
          if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying float vA; varying float vSnow; uniform vec3 uLight; uniform float uLightning;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = vUv - 0.5;
          float a = vSnow > 0.5 ? smoothstep(0.5, 0.1, length(c)) : smoothstep(0.5, 0.0, abs(c.x)) * smoothstep(0.5, 0.2, abs(c.y));
          a *= vA * (vSnow > 0.5 ? 0.85 : 0.16);
          if (a < 0.01) discard;
          vec3 col = uLight * (vSnow > 0.5 ? 1.0 : 0.8) + uLightning * 2.0;
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }
  update(camera, w, light) {
    const rain = Math.min(1, (w.rain ?? 0) / 8), snow = Math.min(1, (w.snow ?? 0) / 2);
    const amt = Math.max(rain, snow);
    this.mesh.visible = amt > 0.005;
    const u = this.uniforms;
    u.uSnow.value = snow > rain ? 1 : 0;
    u.uDensity.value = Math.min(1, Math.sqrt(amt) * 1.1);
    u.uBox.value = snow > rain ? 55 : 70;
    u.uCam.value.copy(camera.position);
    u.uLight.value.copy(light);
  }
}
