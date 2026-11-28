// Turns astronomy + weather + season into lights, sky, fog and every shared uniform.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';
import { clamp, lerp, smoothstep } from '../core/geo.js';

const D2R = Math.PI / 180;
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
const _keyCol = new THREE.Color(), _hor = new THREE.Color(), _sunSide = new THREE.Color();
const _snap = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _zero = new THREE.Vector3();
// tunables for the daylight balance (exposed for the console / playground)
export const LOOK = { haze: 0.38, ambient: 1, exposure: 1 };

// horizon (fog) colour vs sun altitude, clear sky
const HORIZON = [
  [-18, [0.006, 0.009, 0.02]], [-12, [0.018, 0.024, 0.05]], [-7, [0.07, 0.07, 0.11]], [-4, [0.2, 0.16, 0.2]],
  [-1, [0.42, 0.3, 0.28]], [1.5, [0.62, 0.46, 0.36]], [5, [0.72, 0.64, 0.58]], [12, [0.7, 0.74, 0.8]], [30, [0.68, 0.77, 0.88]], [70, [0.66, 0.77, 0.9]],
];
const SUNSIDE = [
  [-10, [0.05, 0.03, 0.04]], [-5, [0.3, 0.12, 0.08]], [-1.5, [0.95, 0.42, 0.2]], [1, [1.25, 0.62, 0.3]], [5, [1.25, 0.88, 0.6]], [15, [1.05, 0.95, 0.82]], [50, [0.95, 0.95, 0.92]],
];
function table(T, x, out) {
  if (x <= T[0][0]) return out.setRGB(...T[0][1]);
  for (let i = 0; i < T.length - 1; i++) {
    if (x <= T[i + 1][0]) {
      const t = (x - T[i][0]) / (T[i + 1][0] - T[i][0]);
      const a = T[i][1], b = T[i + 1][1];
      return out.setRGB(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
    }
  }
  return out.setRGB(...T[T.length - 1][1]);
}

/** direct-beam transmittance of sunlight through the atmosphere (Kasten–Young air mass, Rayleigh + aerosol) */
export function sunTransmittance(altDeg, aerosolTau, out) {
  const h = Math.max(altDeg, -1.2);
  const m = 1 / (Math.sin(h * D2R) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
  const p = 0.83; // pressure ratio at 1.6 km
  const ray = [0.0436 * p, 0.0973 * p, 0.2219 * p];
  const aer = [aerosolTau * 0.72, aerosolTau, aerosolTau * 1.33];
  return out.setRGB(Math.exp(-m * (ray[0] + aer[0])), Math.exp(-m * (ray[1] + aer[1])), Math.exp(-m * (ray[2] + aer[2])));
}

export class Lighting {
  constructor(scene, renderer, sky, clouds, quality) {
    this.scene = scene;
    this.renderer = renderer;
    this.sky = sky;
    this.clouds = clouds;
    this.quality = quality;
    this.key = new THREE.DirectionalLight(0xffffff, 3);
    this.key.castShadow = quality.shadows;
    const s = this.key.shadow;
    s.mapSize.set(quality.shadowMap, quality.shadowMap);
    s.camera.near = 10; s.camera.far = 6000;
    this.shadowExt = 0;
    this.setShadowExtent(700);
    s.bias = -0.0003;
    s.radius = 2;
    scene.add(this.key, this.key.target);
    this.hemi = new THREE.HemisphereLight(0x8899bb, 0x443322, 0.3);
    scene.add(this.hemi);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new THREE.Mesh(sky.dome.geometry, sky.material);
    this.envClouds = new THREE.Mesh(clouds.mesh.geometry, clouds.material);
    this.envSky.frustumCulled = this.envClouds.frustumCulled = false;
    this.envScene.add(this.envSky, this.envClouds);
    this.envTarget = null;
    this.lastEnv = -1e9;
    this.exposure = 1;
    this.state = {};
    this.lightningT = 0;
    this.nextLightning = 3;
    this.onThunder = null;
  }

  /** shadow frustum half-size in metres; normal bias follows the texel size so acne never appears */
  setShadowExtent(ext) {
    if (Math.abs(ext - this.shadowExt) < 1) return;
    this.shadowExt = ext;
    const s = this.key.shadow, c = s.camera;
    c.left = -ext; c.right = ext; c.top = ext; c.bottom = -ext;
    c.near = 10; c.far = 7000;
    c.updateProjectionMatrix();
    const texel = (2 * ext) / s.mapSize.x;
    s.normalBias = Math.max(0.25, texel * 1.4);
  }

  update(dt, timeSec, astro, w, season, camera, focus) {
    const sunAlt = astro.sun.alt, moonAlt = astro.moon.alt;
    U.uSunDir.value.copy(astro.sun.dir);
    U.uMoonDir.value.copy(astro.moon.dir);
    const cover = clamp(Math.max(w.cloudLow, w.cloudMid * 0.8), 0, 1);
    const overcast = smoothstep(0.55, 0.98, w.cloudLow) * 0.9 + smoothstep(0.6, 1, w.cloudMid) * 0.1;

    // ---- aerosol / haze from visibility & PM2.5
    const vis = clamp(w.visibility ?? 20000, 50, 60000);
    const pm = w.pm25 ?? 20;
    const aerosolTau = clamp(0.05 + pm * 0.0035 + Math.max(0, (w.humidity - 70) / 30) * 0.08, 0.04, 0.9);
    const turb = clamp(2 + pm * 0.04 + (w.humidity > 85 ? 1.5 : 0), 2, 9);

    // ---- key light: sun by day, moon by night
    const sunW = smoothstep(-3.5, 0.5, sunAlt);
    const moonUp = smoothstep(-1, 4, moonAlt);
    const moonW = (1 - smoothstep(-9, -3, sunAlt)) * moonUp;
    const useSun = sunAlt > -4.5 || moonW < 0.01;
    const dir = useSun ? astro.sun.dir : astro.moon.dir;
    U.uLightDir.value.copy(dir);
    const trans = sunTransmittance(sunAlt, aerosolTau, tmpC);
    const keyCol = _keyCol;
    let keyInt;
    if (useSun) {
      keyCol.copy(trans);
      const mx = Math.max(keyCol.r, keyCol.g, keyCol.b, 1e-4);
      keyCol.multiplyScalar(1 / mx);
      keyInt = 3.4 * mx * sunW;
    } else {
      keyCol.setRGB(0.62, 0.72, 1.0);
      keyInt = 0.22 * astro.moon.illum * moonW;
    }
    // overcast: diffuse light replaces the beam (cloud shadow field handles patchy cover)
    keyInt *= 1 - 0.25 * overcast;
    this.key.color.copy(keyCol);
    this.key.intensity = keyInt;
    U.uDayFactor.value = smoothstep(-8, 6, sunAlt);
    U.uNight.value = 1 - smoothstep(-6, 2, sunAlt);
    // shadow camera follows the point of interest; its size follows the viewing distance (close-ups get
    // crisp contact shadows, aerial views still get building & tree shadows), quantised to avoid pumping
    const f = focus || camera.position;
    const viewD = camera.position.distanceTo(f);
    const want = clamp(viewD * 0.85 + 120, 220, 2600);
    const ext = 220 * Math.pow(1.25, Math.round(Math.log(want / 220) / Math.log(1.25)));
    this.setShadowExtent(ext);
    // snap the frustum centre to whole shadow texels (in light space) so edges don't crawl as the camera moves
    const texel = (2 * this.shadowExt) / this.key.shadow.mapSize.x;
    _m.lookAt(dir, _zero, Math.abs(dir.y) > 0.999 ? _snap.set(0, 0, 1) : _up);
    _q.setFromRotationMatrix(_m); _qi.copy(_q).invert();
    _snap.copy(f).applyQuaternion(_qi);
    _snap.x = Math.round(_snap.x / texel) * texel; _snap.y = Math.round(_snap.y / texel) * texel;
    _snap.applyQuaternion(_q);
    this.key.position.copy(_snap).addScaledVector(dir, 3500);
    this.key.target.position.copy(_snap);
    this.key.target.updateMatrixWorld();

    // ---- sky
    const su = this.sky.uniforms;
    su.turbidity.value = turb;
    su.rayleigh.value = lerp(1.4, 2.6, clamp((w.humidity - 40) / 60, 0, 1) * 0.4 + overcast * 0.6);
    su.mieCoefficient.value = clamp(0.004 + pm * 0.00006, 0.004, 0.02);
    su.uMoonIllum.value = astro.moon.illum;
    su.uOvercast.value = overcast;
    su.uSkyBoost.value = 1;
    su.uHorizonHaze.value = clamp(1 - vis / 40000 + pm / 200, 0, 1);
    // Milky Way: dark sky only — moonlight & Srinagar's light pollution wash it out
    su.uMilkyWay.value = (1 - U.uDayFactor.value) * (1 - astro.moon.illum * moonUp * 0.85) * (1 - cover) * 0.75;
    if (this.sky.starUniforms) {
      const dark = 1 - smoothstep(-16, -4, sunAlt);
      this.sky.starUniforms.uVis.value = dark * (1 - cover * 0.97) * (1 - 0.45 * astro.moon.illum * moonUp);
      this.sky.starUniforms.uLimMag.value = lerp(5.8, 4.2, astro.moon.illum * moonUp) - pm * 0.006;
    }
    if (this.sky.moonUniforms) {
      this.sky.moonUniforms.uBright.value = lerp(9, 1.8, smoothstep(-6, 10, sunAlt));
      this.sky.moonUniforms.uFade.value = (1 - cover * 0.9) * smoothstep(-2, 1, moonAlt);
      this.sky.moonHalo.material.opacity = 0.35 * astro.moon.illum * (1 - U.uDayFactor.value) * (1 - cover * 0.6) * smoothstep(-2, 2, moonAlt);
    }

    // ---- fog / aerial perspective colours
    const hor = table(HORIZON, sunAlt, _hor);
    const sunSide = table(SUNSIDE, sunAlt, _sunSide);
    // smog tint (brownish winter inversion haze)
    hor.lerp(tmpC2.setRGB(0.62, 0.56, 0.48).multiplyScalar(Math.max(hor.r, 0.02) / 0.62), clamp(pm / 220, 0, 0.45));
    const grey = (hor.r + hor.g + hor.b) / 3;
    hor.lerp(tmpC2.setRGB(grey * 0.95, grey * 0.98, grey * 1.04), overcast * 0.8);
    sunSide.lerp(hor, overcast * 0.85);
    // moonlit night horizon
    if (sunAlt < -8) hor.add(tmpC2.setRGB(0.012, 0.018, 0.035).multiplyScalar(astro.moon.illum * moonUp));
    // lightning
    this.updateLightning(dt, w);
    // overcast & storm skies are much darker than clear ones
    const storm = clamp((w.rain ?? 0) / 8 + (w.code >= 95 ? 0.5 : 0) + (w.snow ?? 0) / 4, 0, 1);
    const dim = (1 - 0.42 * overcast) * (1 - 0.5 * storm);
    hor.multiplyScalar(dim); sunSide.multiplyScalar(dim);
    this.skyDim = dim;
    U.uFogColor.value.copy(hor);
    U.uFogSunColor.value.copy(sunSide);

    // haze: extinction derived from reported visibility (Koschmieder: β = 3.912 / V)
    const winter = season.doy > 320 || season.doy < 50;
    const scaleH = winter ? 650 : 1400; // shallow winter inversion traps the smog
    // dense fog is a shallow layer in the valley bottom (radiation / inversion fog): the air above it stays
    // clear, so from the hills or a drone you look out over a sea of fog with the peaks standing above it
    const hazeVis = vis < 3500 ? 22000 : vis;
    // (scaled below Koschmieder: reported visibility is the 2 %-contrast limit, the eye still reads
    // mountain detail well inside it; keeps clear days crisp while smog/fog stay physically thick)
    const hazeK = vis < 8000 && vis >= 3500 ? lerp(0.6, LOOK.haze, smoothstep(3500, 8000, vis)) : LOOK.haze;
    U.uHaze.value.set(3.912 / hazeVis * hazeK, 1 / scaleH, 1590, 0);
    // ground fog (dense fog or Dal mist)
    const fogDens = vis < 3500 ? 3.912 / vis : 0;
    const mist = w.mist ?? 0;
    const gDens = Math.max(fogDens * 0.9, mist * 0.0038);
    const gFall = vis < 3500 ? 1 / 75 : 1 / 22;
    U.uGroundFog.value.set(gDens, gFall, vis < 3500 ? 1585 : 1581, 0);
    // clouds touching the mountains
    U.uCloudLow.value = clamp(w.cloudLow, 0, 1);
    U.uCloudMid.value = clamp(w.cloudMid, 0, 1);
    U.uCloudHigh.value = clamp(w.cloudHigh, 0, 1);
    // cloud base ~600–1300 m above the valley floor (lower in rain/snow, never down into the city views)
    const base = lerp(2900, 2300, overcast) - (w.rain > 0 || w.snow > 0 ? 120 : 0);
    U.uCloudBase.value = base;
    U.uCloudTop.value = base + lerp(900, 2800, clamp(w.cloudLow, 0, 1));
    U.uCloudBand.value.set(overcast * overcast * 0.0025, base + 150, base + 1200, 0);
    // wind drift (wind FROM → blowing TO)
    const wd = (w.windDir ?? 0) * D2R;
    const ws = Math.max(w.wind, 0.2);
    const toX = -Math.sin(wd), toZ = Math.cos(wd);
    U.uWind.value.set(toX * w.wind, toZ * w.wind);
    // upper-level winds are stronger than surface winds in the valley
    U.uCloudOffset.value.x -= toX * dt * (ws * 3 + 6) * (this.timeScale || 1);
    U.uCloudOffset.value.y -= toZ * dt * (ws * 3 + 6) * (this.timeScale || 1);
    this.clouds.uniforms.uWindDir.value.set(toX, toZ);

    // cloud lighting
    const cu = this.clouds.uniforms;
    cu.uSunCol.value.copy(keyCol).multiplyScalar(keyInt * 0.55 * (useSun ? 1 : 2.5));
    const ambSky = tmpC2.setRGB(0.35, 0.45, 0.62).multiplyScalar(U.uDayFactor.value * 0.75 + 0.015 + 0.04 * astro.moon.illum * moonUp);
    cu.uAmbTop.value.copy(ambSky).lerp(hor, 0.35);
    cu.uAmbBot.value.copy(hor).multiplyScalar(0.55);
    cu.uStorm.value = clamp((w.rain ?? 0) / 8 + (w.code >= 95 ? 0.6 : 0), 0, 1);
    // extinction seen from the camera (haze + ground fog + cloud band) so distant cloud bases melt into the fog
    const cy = camera.position.y, Hz = U.uHaze.value, Gf = U.uGroundFog.value, Cb = U.uCloudBand.value;
    cu.uHazeCam.value = Hz.x * Math.exp(-Hz.y * (cy - Hz.z)) + Gf.x * Math.exp(Math.min(30, -Gf.y * (cy - Gf.z))) * 0.5 + Cb.x * 0.5;

    // ambient / IBL
    this.hemi.color.copy(hor).lerp(tmpC2.setRGB(0.6, 0.66, 0.76), 0.45);
    this.hemi.groundColor.setRGB(0.25, 0.22, 0.18).multiplyScalar(0.3 + U.uDayFactor.value);
    // clear days: a strong key and modest sky fill give shape to the mountains; overcast days are all fill
    const day = U.uDayFactor.value;
    this.hemi.intensity = (0.16 + 0.3 * day + 0.6 * overcast * day) * LOOK.ambient;
    this.scene.environmentIntensity = (0.3 + 0.3 * day + 0.42 * overcast * day) * LOOK.ambient;

    // ---- surfaces
    U.uRain.value = clamp((w.rain ?? 0) / 6, 0, 1) * (w.temp > 0.5 ? 1 : 0.2);
    U.uSnowFall.value = clamp((w.snow ?? 0) / 2, 0, 1);
    this._wet = lerp(this._wet ?? 0, U.uRain.value > 0.02 ? 1 : 0, 1 - Math.exp(-dt / (U.uRain.value > 0.02 ? 20 : 120)));
    U.uWetness.value = this._wet * 0.8;
    const depthCover = clamp((w.snowDepth ?? 0) / 0.06, 0, 1);
    U.uSnowCover.value = depthCover;
    const snowlineAdj = (w.snow > 0.1 ? -600 : 0) + clamp((w.temp - 8) * 35, -500, 500);
    U.uSnowline.value = season.snowline + snowlineAdj;
    U.uIce.value = clamp((-(w.tminRecent ?? 5) - 4.5) / 6, 0, 1);

    // seasons
    U.uLeafColor.value.copy(season.chinarColor);
    U.uLeafAmount.value = season.chinarLeaf;
    U.uPoplarColor.value.copy(season.poplarColor);
    U.uGrassColor.value.copy(season.grass);
    U.uFieldW.value.copy(season.fields);
    U.uSaffron.value = season.saffron;
    // snow greys the grass
    if (U.uSnowCover.value > 0) U.uGrassColor.value.lerp(tmpC2.setRGB(0.9, 0.92, 0.95), U.uSnowCover.value * 0.2);

    // ---- exposure (eye adaptation)
    const dayLevel = U.uDayFactor.value;
    // Daytime adaptation follows the light actually falling on a horizontal surface (direct beam through
    // the clouds + sky), so low sun, golden hour and dull overcast days are exposed like a human eye /
    // camera would (partially: sqrt), instead of simply going dark. Night keeps its own scotopic curve.
    const direct = keyInt * Math.max(dir.y, 0.05) * (1 - 0.75 * clamp(w.cloudLow, 0, 1) * 0.9);
    const sky = this.hemi.intensity * 0.55 + this.scene.environmentIntensity * 0.35;
    const illum = Math.max(direct + sky, 0.05);
    const dayExp = clamp(0.82 * Math.sqrt(2.0 / illum), 0.62, 1.7);
    const targetExp = lerp(2.6, dayExp, Math.pow(dayLevel, 0.6)) * (1 - 0.3 * U.uSnowCover.value * dayLevel * (1 - overcast)) * (1 + 0.15 * U.uSnowCover.value * overcast) * LOOK.exposure;
    this.exposure = lerp(this.exposure, targetExp, 1 - Math.exp(-dt * 1.5));
    this.renderer.toneMappingExposure = this.exposure * (this.userExposure ?? 1);

    // ---- env map (sky + clouds) for image-based lighting
    if (timeSec - this.lastEnv > (this.envInterval ?? 2) || this.forceEnv) {
      this.forceEnv = false;
      this.lastEnv = timeSec;
      this.updateEnv(camera);
    }
    const st = this.state;
    st.sunAlt = sunAlt; st.moonAlt = moonAlt; st.useSun = useSun; st.keyInt = keyInt; st.overcast = overcast;
    st.aerosolTau = aerosolTau; st.turb = turb; st.hor = hor; st.sunSide = sunSide;
  }

  updateEnv(camera) {
    const pos = new THREE.Vector3(camera.position.x, Math.max(camera.position.y, 1700), camera.position.z);
    this.envSky.position.copy(pos);
    this.envClouds.position.copy(pos);
    const prev = this.envTarget;
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 1, 400000, { size: 128, position: pos });
    this.scene.environment = this.envTarget.texture;
    if (prev) prev.dispose();
  }

  updateLightning(dt, w) {
    const storm = w.code >= 95;
    this.lightningT = Math.max(0, this.lightningT - dt * 5);
    if (storm) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.nextLightning = 2 + Math.random() * 9;
        this.lightningT = 1;
        const distKm = 1 + Math.random() * 9;
        if (this.onThunder) this.onThunder(distKm);
        this._flicker = 0.25 + Math.random() * 0.2;
      }
    }
    if (this._flicker > 0) { this._flicker -= dt; if (Math.random() < 0.3) this.lightningT = Math.max(this.lightningT, 0.6 + Math.random() * 0.4); }
    U.uLightning.value = this.lightningT * this.lightningT * 0.9;
  }
}
