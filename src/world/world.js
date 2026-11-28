// Builds all world content and wires per-frame updates.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';
import { shareAll } from './materials.js';
import { mergeStatic } from './mergeStatic.js';
import { buildBuildings } from './buildings.js';
import { Vegetation } from './vegetation.js';
import { buildLandmarks, updateLandmarks } from './landmarks/index.js';
import { buildForeshore } from './foreshore.js';
import { Fountains } from './fountains.js';
import { NightLights } from './nightLights.js';
import { Boats } from './boats.js';
import { buildWaterNav } from './waterNav.js';
import { Birds } from './birds.js';
import { Precipitation } from './precipitation.js';
import { FallingLeaves, ChimneySmoke, Fireflies } from './ambience.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export async function buildWorld(app, progress) {
  const { scene, quality } = app;
  const lights = new NightLights();
  const veg = new Vegetation(app);

  progress(0.72, 'Raising Hazratbal, Hari Parbat and the Mughal gardens…');
  await nextFrame();
  let fs = null;
  if (app.foreshore) {
    try { fs = buildForeshore(app, app.foreshore, veg, lights); scene.add(fs.group); } catch (e) { console.error('[foreshore] failed to build', e); fs = null; }
  }
  app.foreshoreBuilt = !!fs;
  const lm = buildLandmarks(app, veg, lights);
  if (fs) { lm.exclusions.push(...fs.exclusions); lm.dynamic.glow.push(...fs.glow); }
  const mergeInfo = mergeStatic(lm.group);
  console.info(`[landmarks] merged ${mergeInfo.before} meshes → ${mergeInfo.after}`);
  scene.add(lm.group);
  app.landmarks = lm.landmarks;
  const fountains = new Fountains(lm.dynamic.fountains, app.renderer.getPixelRatio());
  scene.add(fountains.points);

  progress(0.78, 'Building the old city…');
  await nextFrame();
  const buildings = buildBuildings(app, lm.exclusions);
  scene.add(buildings);

  progress(0.84, 'Planting chinars, poplars and deodars…');
  await nextFrame();
  veg.autoPlace();
  scene.add(veg.build());

  progress(0.9, 'Mooring the houseboats…');
  await nextFrame();
  const boats = new Boats(app, lights, { ghats: lm.dynamic.ghats, postOffice: lm.dynamic.postOffice });
  scene.add(boats.group);
  // what a hull can float through: everything static that stands in the water (houseboats, radh strips,
  // piers, ghat steps, Char Chinar), for the AI shikaras and the shikara game
  try {
    const moving = new Set([...Object.values(boats.shParts), boats.ducks, boats.lotusPads, boats.lotusFlowers]);
    const nav = buildWaterNav(app, boats, [lm.group, fs?.group, buildings, boats.group].filter(Boolean), (o) => moving.has(o) || o.isPoints);
    if (nav) { app.waterNav = nav; boats.attachNav(nav); }
  } catch (e) { console.error('[waterNav] failed to build', e); }
  const birds = new Birds(app);
  scene.add(birds.mesh);
  const precip = new Precipitation(quality.name === 'low' ? 15000 : 40000);
  scene.add(precip.mesh);
  scene.add(lights.build(app.renderer.getPixelRatio()));
  // ambience: leaves & petals, chimney smoke, fireflies
  const leaves = new FallingLeaves(app.terrain, quality.name === 'low' ? 1200 : 2600);
  const smoke = new ChimneySmoke(quality.name === 'low' ? buildings.userData.chimneys.slice(0, 900) : buildings.userData.chimneys);
  const ffSpots = [];
  const willows = veg.points.willow;
  for (let i = 0; i < Math.min(1400, willows.length); i++) {
    const t = willows[Math.floor((i * 7919) % willows.length)];
    ffSpots.push([t.x, app.terrain.heightAt(t.x, t.z), t.z]);
  }
  for (const f of lm.dynamic.fountains) for (let k = 0; k < 3; k++) ffSpots.push([f[0] + (Math.random() - 0.5) * 50, f[1], f[2] + (Math.random() - 0.5) * 50]);
  const fireflies = new Fireflies(ffSpots, app.renderer.getPixelRatio());
  scene.add(leaves.mesh, smoke.mesh, fireflies.points);
  shareAll(scene);
  Object.assign(app, { veg, boats, birds, precip, nightLights: lights, buildings });
  app.reflectionHide = [precip.mesh, birds.mesh, leaves.mesh, smoke.mesh, ...veg.forestLods];
  Object.assign(app, { leaves, smoke, fireflies });
  app.reflectionCull = [
    { list: buildings.children.filter((o) => o.isLOD), maxD: 3200 },
    { list: veg.group.children.filter((o) => o.isLOD && !veg.forestLods.includes(o)), maxD: 3200 },
  ];

  const sunCol = new THREE.Color();
  app.updateWorld = (dt, w, season) => {
    const t = U.uTime.value;
    const p = app.clock.ist();
    // fraction of lit windows by hour: evening peak, Fajr pre-dawn glimmer
    const h = p.hourFrac;
    U.uWindowLit.value = h >= 17 && h < 23 ? 0.55 - Math.max(0, h - 21) * 0.15 : h >= 23 || h < 4.5 ? 0.12 : h < 7 ? 0.3 : 0.25;
    U.uBloom.value.set(season.almond, season.tulip, season.lotus, season.gardenBloom ?? 1);
    U.uGrow.value = season.grow ?? 1;
    veg.update(season);
    boats.update(dt, t, h, season);
    birds.update(dt, U.uDayFactor.value);
    sunCol.copy(app.lighting.key.color).multiplyScalar(0.25 + app.lighting.key.intensity * 0.2).addScalar(0.05 + 0.25 * U.uDayFactor.value);
    precip.update(app.camera, w, sunCol);
    const amb = app.water.uniforms.uAmb.value;
    leaves.update(app.camera, season, sunCol, amb, U);
    smoke.update(w, h, sunCol, amb);
    fireflies.update(season, U.uNight.value, w.temp, app.renderer.getPixelRatio());
    updateLandmarks(lm.dynamic, app.clock.simMs, season);
    // fountains are switched off in the freezing months (and at night)
    // point sprites are sized in device pixels: follow the (dynamic) render resolution
    const pr = app.renderer.getPixelRatio();
    fountains.uniforms.uPR.value = pr;
    lights.uniforms.uPR.value = pr;
    if (app.sky.starUniforms) app.sky.starUniforms.uPixelRatio.value = Math.max(1, pr * 0.8);
    fountains.update(w.temp > 1 && U.uDayFactor.value > 0.05, sunCol, app.water.uniforms.uAmb.value);
    lights.uniforms.uFestive.value = 1;
    // water uniforms that depend on lighting
    const wu = app.water.uniforms;
    wu.uSunCol.value.copy(app.lighting.key.color).multiplyScalar(app.lighting.key.intensity);
    wu.uSkyHor.value.copy(U.uFogColor.value);
    wu.uSkyZen.value.setRGB(0.18, 0.32, 0.6).multiplyScalar(0.2 + U.uDayFactor.value * 0.9).lerp(U.uFogColor.value, app.lighting.state.overcast * 0.8);
    wu.uAmb.value.copy(app.lighting.hemi.color).multiplyScalar(app.lighting.hemi.intensity);
  };
}
