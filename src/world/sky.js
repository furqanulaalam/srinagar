// Sky dome (Preetham daylight + custom twilight/night + Milky Way), star field from the HYG catalogue, and the Moon.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';
import { SRINAGAR } from '../core/geo.js';
import { fetchJSON } from '../core/fetch.js';

const BASE = import.meta.env.BASE_URL;
export const SKY_R = 290000;

const skyVert = /* glsl */ `
uniform vec3 uSunDir; uniform float rayleigh; uniform float turbidity; uniform float mieCoefficient;
varying vec3 vWorldPosition; varying vec3 vSunDirection; varying float vSunfade; varying vec3 vBetaR; varying vec3 vBetaM; varying float vSunE;
const float e = 2.718281828459045; const float pi = 3.141592653589793;
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const float v = 4.0; const vec3 K = vec3(0.686, 0.678, 0.666);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
const float cutoffAngle = 1.6110731556870734; const float steepness = 1.5; const float EE = 1000.0;
float sunIntensity(float zenithAngleCos) { zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0); return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(zenithAngleCos)) / steepness))); }
vec3 totalMie(float T) { float c = (0.2 * T) * 10E-18; return 0.434 * c * MieConst; }
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vSunDirection = normalize(uSunDir);
  vSunE = sunIntensity(vSunDirection.y);
  vSunfade = 1.0 - clamp(1.0 - exp((vSunDirection.y * 450000.0) / 450000.0), 0.0, 1.0);
  float rayleighCoefficient = rayleigh - (1.0 * (1.0 - vSunfade));
  vBetaR = totalRayleigh * rayleighCoefficient;
  vBetaM = totalMie(turbidity) * mieCoefficient;
}`;

const skyFrag = /* glsl */ `
varying vec3 vWorldPosition; varying vec3 vSunDirection; varying vec3 vBetaR; varying vec3 vBetaM; varying float vSunE;
uniform float mieDirectionalG; uniform vec3 uMoonDir; uniform float uMoonIllum; uniform float uNight;
uniform vec3 uFogColor; uniform float uHorizonHaze; uniform mat3 uWorldToEq; uniform float uMilkyWay; uniform float uOvercast;
uniform float uLightning; uniform float uSkyBoost;
const float pi = 3.141592653589793;
const float rayleighZenithLength = 8.4E3; const float mieZenithLength = 1.25E3;
const float sunAngularDiameterCos = 0.99995667694;
const float THREE_OVER_SIXTEENPI = 0.05968310365946075; const float ONE_OVER_FOURPI = 0.07957747154594767;
float rayleighPhase(float c) { return THREE_OVER_SIXTEENPI * (1.0 + c * c); }
float hgPhase(float c, float g) { float g2 = g * g; return ONE_OVER_FOURPI * ((1.0 - g2) / pow(1.0 - 2.0 * g * c + g2, 1.5)); }
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h21(i.xy + i.z * 57.0), b = h21(i.xy + vec2(1, 0) + i.z * 57.0), c = h21(i.xy + vec2(0, 1) + i.z * 57.0), d = h21(i.xy + vec2(1, 1) + i.z * 57.0);
  float a2 = h21(i.xy + (i.z + 1.0) * 57.0), b2 = h21(i.xy + vec2(1, 0) + (i.z + 1.0) * 57.0), c2 = h21(i.xy + vec2(0, 1) + (i.z + 1.0) * 57.0), d2 = h21(i.xy + vec2(1, 1) + (i.z + 1.0) * 57.0);
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(a2, b2, f.x), mix(c2, d2, f.x), f.y), f.z);
}
void main() {
  vec3 direction = normalize(vWorldPosition - cameraPosition);
  vec3 dirUp = vec3(direction.x, max(direction.y, 0.0), direction.z);
  dirUp = normalize(dirUp + vec3(0.0, 0.002, 0.0));
  float zenithAngle = acos(max(0.0, dirUp.y));
  float inverse = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / pi), -1.253));
  float sR = rayleighZenithLength * inverse; float sM = mieZenithLength * inverse;
  vec3 Fex = exp(-(vBetaR * sR + vBetaM * sM));
  float cosTheta = dot(dirUp, vSunDirection);
  float rPhase = rayleighPhase(cosTheta * 0.5 + 0.5);
  vec3 betaRTheta = vBetaR * rPhase;
  float mPhase = hgPhase(cosTheta, mieDirectionalG);
  vec3 betaMTheta = vBetaM * mPhase;
  vec3 Lin = pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - vSunDirection.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  float sundisc = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, dot(direction, vSunDirection));
  vec3 day = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  day += (760.0 * sundisc) * min(vSunE * Fex, vec3(80.0)) * 0.04 * (1.0 - uOvercast * 0.95);

  // ---- twilight glow & Belt of Venus (sun between +2° and −16°)
  float sunAlt = vSunDirection.y;
  float az = dot(normalize(direction.xz + 1e-5), normalize(vSunDirection.xz + 1e-5));
  float tw = smoothstep(-0.29, -0.05, sunAlt) * (1.0 - smoothstep(-0.01, 0.06, sunAlt));
  float low = exp(-max(direction.y, 0.0) * 7.0);
  vec3 glow = mix(vec3(0.55, 0.18, 0.12), vec3(1.0, 0.45, 0.15), smoothstep(-0.12, 0.0, sunAlt));
  vec3 twCol = glow * low * pow(az * 0.5 + 0.5, 3.0) * 0.55;
  twCol += vec3(0.35, 0.2, 0.32) * exp(-max(direction.y, 0.0) * 4.0) * pow(max(-az, 0.0), 1.5) * 0.18 * smoothstep(-0.12, -0.01, sunAlt);
  twCol += vec3(0.06, 0.09, 0.2) * (1.0 - low) * 0.5;
  // ---- night sky: airglow, moonlit Rayleigh blue, city skyglow
  vec3 night = mix(vec3(0.0035, 0.006, 0.016), vec3(0.012, 0.016, 0.03), exp(-max(direction.y, 0.0) * 3.0));
  float moonUp = smoothstep(-0.05, 0.1, uMoonDir.y);
  float mc = dot(direction, uMoonDir);
  night += vec3(0.06, 0.09, 0.17) * uMoonIllum * moonUp * (0.35 + 0.65 * exp(-max(direction.y, 0.0) * 2.0)) * 0.6;
  night += vec3(0.6, 0.62, 0.7) * uMoonIllum * moonUp * hgPhase(mc, 0.85) * 0.08;
  night += vec3(0.07, 0.045, 0.025) * exp(-max(direction.y, 0.0) * 9.0) * 0.6; // sodium skyglow of the city
  // ---- Milky Way (galactic plane through the equatorial frame)
  vec3 mw = vec3(0.0);
  if (uMilkyWay > 0.002 && direction.y > 0.0) {
    vec3 eq = uWorldToEq * direction;
    const vec3 GNP = vec3(-0.8676, -0.1981, 0.4560);
    const vec3 GC = vec3(-0.0548, -0.8734, -0.4838);
    float b = dot(eq, GNP);
    float band = exp(-b * b * 55.0) * (0.55 + 0.45 * pow(max(dot(eq, GC), 0.0), 2.0));
    if (band > 0.002) {
      float mwn = n3(eq * 9.0) * 0.6 + n3(eq * 23.0) * 0.4;
      float dust = smoothstep(0.35, 0.7, n3(eq * 14.0 + 3.0)) * exp(-b * b * 400.0);
      mw = vec3(0.55, 0.55, 0.65) * band * (0.4 + mwn) * (1.0 - 0.7 * dust) * 0.035 * uMilkyWay * smoothstep(0.0, 0.25, direction.y);
    }
  }

  float dayW = smoothstep(-0.07, 0.04, sunAlt);
  vec3 col = day * dayW + twCol * tw + (night + mw) * (1.0 - dayW);
  col *= uSkyBoost;
  // overcast: flat grey sky (clouds dome adds structure on top)
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, uFogColor * 1.05, uOvercast * 0.9);
  // horizon haze / below horizon → match the aerial perspective fog
  float hz = 1.0 - smoothstep(-0.02, mix(0.06, 0.3, uHorizonHaze), direction.y);
  col = mix(col, uFogColor, hz * clamp(0.35 + uHorizonHaze, 0.0, 1.0));
  if (direction.y < 0.0) col = uFogColor;
  col += uLightning * vec3(0.7, 0.75, 0.95) * (0.5 + 0.5 * direction.y);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SkySystem {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'sky';
    this.uniforms = {
      rayleigh: { value: 1.6 }, turbidity: { value: 4 }, mieCoefficient: { value: 0.005 }, mieDirectionalG: { value: 0.82 },
      uMoonIllum: { value: 1 }, uHorizonHaze: { value: 0.3 }, uWorldToEq: { value: new THREE.Matrix3() },
      uMilkyWay: { value: 1 }, uOvercast: { value: 0 }, uSkyBoost: { value: 1 },
      uSunDir: U.uSunDir, uMoonDir: U.uMoonDir, uNight: U.uNight, uFogColor: U.uFogColor, uLightning: U.uLightning,
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag,
      side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), this.material);
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.celestial = new THREE.Matrix4();
  }

  async loadStars() {
    const data = await fetchJSON(BASE + 'data/stars.json');
    const N = data.data.length / 4;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), mag = new Float32Array(N);
    const R = SKY_R * 0.92;
    for (let i = 0; i < N; i++) {
      const ra = (data.data[i * 4] / 24) * Math.PI * 2, dec = (data.data[i * 4 + 1] * Math.PI) / 180;
      // equatorial frame: x → RA 0h, y → RA 6h, z → NCP
      pos[i * 3] = Math.cos(dec) * Math.cos(ra) * R;
      pos[i * 3 + 1] = Math.cos(dec) * Math.sin(ra) * R;
      pos[i * 3 + 2] = Math.sin(dec) * R;
      mag[i] = data.data[i * 4 + 2];
      const c = bvToRGB(data.data[i * 4 + 3]);
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
    this.starUniforms = { uVis: { value: 1 }, uLimMag: { value: 6 }, uPixelRatio: { value: 1 }, uTime: U.uTime };
    const m = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: /* glsl */ `
        attribute float mag; varying vec3 vCol; varying float vB; varying float vAlt;
        uniform float uLimMag; uniform float uPixelRatio; uniform float uTime;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 d = normalize(wp.xyz - cameraPosition);
          vAlt = d.y;
          float b = pow(10.0, -0.4 * (mag - uLimMag));
          // atmospheric extinction (~0.25 mag/airmass at 1.6 km)
          float airmass = 1.0 / max(d.y + 0.025, 0.02);
          b *= pow(10.0, -0.4 * 0.25 * min(airmass, 30.0));
          // scintillation, stronger near the horizon
          float tw = 1.0 + 0.35 * sin(uTime * (6.0 + fract(position.x * 0.013) * 9.0) + position.y) * (0.4 + 0.6 * (1.0 - d.y));
          vB = clamp(b * tw, 0.0, 40.0);
          vCol = color;
          gl_Position = projectionMatrix * viewMatrix * wp;
          gl_PointSize = clamp(1.6 + sqrt(vB) * 1.6, 1.0, 9.0) * uPixelRatio;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol; varying float vB; varying float vAlt; uniform float uVis;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = gl_PointCoord - 0.5; float r = length(c);
          float a = exp(-r * r * 22.0);
          float v = a * min(vB, 6.0) * 0.06 * uVis * smoothstep(-0.02, 0.06, vAlt);
          if (v < 0.0008) discard;
          gl_FragColor = vec4(vCol * v, 1.0);
        }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(g, m);
    this.stars.frustumCulled = false;
    this.stars.matrixAutoUpdate = false;
    this.stars.renderOrder = -900;
    this.group.add(this.stars);
    this.starNames = data.names;
  }

  buildMoon() {
    const dist = SKY_R * 0.85;
    const radius = dist * Math.tan((0.518 / 2) * (Math.PI / 180)); // true angular size
    this.moonUniforms = { uSunDir: U.uSunDir, uBright: { value: 1 }, uFade: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.moonUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vLocal;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() { vN = normalize(mat3(modelMatrix) * normal); vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vLocal; uniform vec3 uSunDir; uniform float uBright; uniform float uFade;
        #include <logdepthbuf_pars_fragment>
        float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        void main() {
          #include <logdepthbuf_fragment>
          vec3 p = normalize(vLocal);
          float maria = smoothstep(0.45, 0.62, n(p * 2.3 + 1.7) * 0.65 + n(p * 5.1) * 0.35);
          float crat = n(p * 18.0) * 0.5 + n(p * 40.0) * 0.5;
          float albedo = mix(0.95, 0.55, maria) * (0.85 + 0.3 * crat);
          float lit = max(dot(normalize(vN), normalize(uSunDir)), 0.0);
          lit = pow(lit, 0.75);
          float earthshine = 0.012;
          vec3 c = vec3(1.0, 0.97, 0.92) * albedo * (lit * uBright + earthshine);
          gl_FragColor = vec4(c * uFade, 1.0);
        }`,
      depthWrite: false,
    });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), m);
    this.moon.renderOrder = -950;
    this.moonDist = dist;
    this.moon.frustumCulled = false;
    this.group.add(this.moon);
    // soft halo sprite
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: radialTexture(), color: 0xaab8d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, fog: false,
    }));
    halo.scale.setScalar(radius * 26);
    halo.renderOrder = -940;
    this.moonHalo = halo;
    this.group.add(halo);
  }

  /** place celestial objects relative to the camera */
  update(camera, astro, lstHours) {
    this.dome.position.copy(camera.position);
    // equatorial → world: world = M · Rz(−LST) · eq
    const phi = (SRINAGAR.lat * Math.PI) / 180, th = -(lstHours / 24) * Math.PI * 2;
    const cphi = Math.cos(phi), sphi = Math.sin(phi), ct = Math.cos(th), st = Math.sin(th);
    // Rz(th)
    const Rz = (this._rz ||= new THREE.Matrix4()).set(ct, -st, 0, 0, st, ct, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const M = (this._mz ||= new THREE.Matrix4()).set(0, 1, 0, 0, cphi, 0, sphi, 0, sphi, 0, -cphi, 0, 0, 0, 0, 1);
    this.celestial.multiplyMatrices(M, Rz);
    const m3 = (this._m3 ||= new THREE.Matrix3()).setFromMatrix4(this.celestial);
    this.uniforms.uWorldToEq.value.copy(m3).transpose();
    if (this.stars) {
      this.stars.matrix.copy(this.celestial).setPosition(camera.position);
      this.stars.matrixWorld.copy(this.stars.matrix);
    }
    if (this.moon) {
      this.moon.position.copy(camera.position).addScaledVector(astro.moon.dir, this.moonDist);
      this.moonHalo.position.copy(this.moon.position);
    }
  }
}

function bvToRGB(bv) {
  // approximate blackbody colour from B−V index
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const c = new THREE.Color();
  const k = t / 100;
  let r, g, b;
  if (k <= 66) { r = 255; g = 99.47 * Math.log(k) - 161.1; b = k <= 19 ? 0 : 138.5 * Math.log(k - 10) - 305.04; }
  else { r = 329.7 * Math.pow(k - 60, -0.1332); g = 288.1 * Math.pow(k - 60, -0.0755); b = 255; }
  c.setRGB(Math.min(255, Math.max(0, r)) / 255, Math.min(255, Math.max(0, g)) / 255, Math.min(255, Math.max(0, b)) / 255);
  // desaturate (stars look whiter to the eye)
  return [0.55 + 0.45 * c.r, 0.55 + 0.45 * c.g, 0.55 + 0.45 * c.b];
}

let _radial;
export function radialTexture() {
  if (_radial) return _radial;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.15, 'rgba(255,255,255,0.45)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  _radial = new THREE.CanvasTexture(c);
  _radial.colorSpace = THREE.SRGBColorSpace;
  return _radial;
}
