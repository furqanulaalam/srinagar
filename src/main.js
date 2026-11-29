import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import './ui/styles.css';

import { U, installAtmosphereChunks } from './core/uniforms.js';
import { SimClock } from './core/clock.js';
import { detectQuality } from './core/quality.js';
import { load } from './core/storage.js';
import { fetchJSON } from './core/fetch.js';
import { toWorld } from './core/geo.js';
import { Astro } from './astro/sunmoon.js';
import { OpenMeteo } from './weather/openmeteo.js';
import { WeatherState } from './weather/weatherState.js';
import { Seasons } from './world/seasons.js';
import { loadTerrain } from './world/terrain.js';
import { planForeshore } from './world/foreshore.js';
import { planPariMahal } from './world/landmarks/parimahal.js';
import { planMughalGardens } from './world/landmarks/mughal.js';
import { planBoulevard } from './world/landmarks/ghats.js';
import { planHazratbal } from './world/landmarks/hazratbal.js';
import { planHariParbat } from './world/landmarks/hariparbat.js';
import { planMakhdoom } from './world/landmarks/makhdoom.js';
import { planHillShrines } from './world/landmarks/hillshrines.js';
import { planDal } from './world/landmarks/dal.js';
import { planTulip } from './world/landmarks/tulip.js';
import { planJhelum } from './world/landmarks/jhelum.js';
import { planUniversity } from './world/landmarks/university.js';
import { TerrainShadow, bakeTerrainAO } from './world/terrainShadow.js';
import { SkySystem } from './world/sky.js';
import { Clouds } from './world/clouds.js';
import { Water } from './world/water.js';
import { Lighting } from './world/lighting.js';
import { CloudField } from './world/cloudField.js';
import { finishShader, DynamicResolution } from './core/post.js';
import { setupOrientation, phoneGate } from './ui/orientation.js';

const BASE = import.meta.env.BASE_URL;
setupOrientation(); // the "turn your phone sideways" card's buttons, before anything slow
const loaderMsg = document.querySelector('.loader-msg');
const loaderEl = document.getElementById('loader');
const loaderPct = document.querySelector('.loader-pct');
// The loading scene (shikara, its wake, the kangri's glow, the Ghanta Ghar's hands) glides to each new progress value.
// Not with CSS transitions: an interrupted transition restarts from the main thread's idea of the current value, and
// while the city build blocks the main thread for seconds that idea is stale, so the shikara jumped back towards the
// start. Each glide here starts from the last value it was sent to, so it can only ever move forward.
const glides = [
  ['.ld-track', 'transform', (p) => `translateX(${p * 100}%)`],
  ['.ld-wake', 'transform', (p) => `scaleX(${p})`],
  ['.ld-glow', 'opacity', (p) => 0.3 + p * 0.7],
  ['.ld-hour', 'transform', (p) => `rotate(${150 + p * 30}deg)`],
  ['.ld-min', 'transform', (p) => `rotate(${p * 360}deg)`],
].map(([sel, prop, at]) => ({ el: document.querySelector(sel), prop, at, anim: null }));
const glideMs = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
let shownP = 0;
const progress = (p, msg) => {
  p = Math.max(p, shownP);
  for (const g of glides) {
    const from = g.at(shownP), to = g.at(p);
    g.el.style[g.prop] = to;
    g.anim?.cancel();
    g.anim = g.el.animate({ [g.prop]: [from, to] }, { duration: glideMs, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)', fill: 'forwards' });
  }
  shownP = p;
  loaderPct.textContent = `${Math.round(p * 100)}%`;
  if (msg) loaderMsg.textContent = msg;
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export const app = {};
window.app = app; // handy for debugging in the console

async function init() {
  installAtmosphereChunks();
  const canvas = document.getElementById('scene');
  // three.js needs WebGL 2; without it the renderer only throws "Error creating WebGL context"
  if (!hasWebGL2()) throw new Error('this browser or device doesn’t support WebGL 2, which the 3D city needs. Try an up-to-date Chrome, Edge, Firefox or Safari, with hardware acceleration on.');
  // Reversed-Z (float depth, EXT_clip_control) gives near-perfect precision from 1.5 m to 420 km for free.
  // Only where it's unavailable fall back to a logarithmic depth buffer (slower: it disables early-Z).
  const reversedOK = supportsClipControl();
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: reversedOK, logarithmicDepthBuffer: !reversedOK,
  });
  // tone mapping happens in our own finishing pass (core/post.js); this setting only matters for
  // anything three.js renders straight to the screen, and keeps the Neutral curve consistent
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.info.autoReset = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // r18x PCF is filtered (PCFSoft was folded into it)
  const quality = detectQuality(renderer);
  const dpr = window.devicePixelRatio || 1;
  quality.maxPixelRatio = Math.min(quality.maxPixelRatio ?? quality.pixelRatio, Math.max(1, dpr));
  quality.minPixelRatio = Math.min(quality.minPixelRatio ?? quality.pixelRatio, quality.maxPixelRatio);
  renderer.setPixelRatio(Math.min(dpr, quality.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  console.info('[renderer] reversed depth:', renderer.capabilities.reversedDepthBuffer, 'log depth:', renderer.capabilities.logarithmicDepthBuffer);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 1, 2); // enables USE_FOG → our atmosphere chunks
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1.5, 420000);
  Object.assign(app, { renderer, scene, camera, quality, U });

  // ---- data
  progress(0.05, 'Reading the valley’s elevation…');
  const terrain = await loadTerrain(progress);
  progress(0.35, 'Tracing the Dal and the Jhelum…');
  const osm = await fetchJSON(BASE + 'data/osm.json');
  app.terrain = terrain; app.osm = osm;
  // Foreshore Road gets its own smooth level profile; the ground under it is cut before the terrain is built
  try { app.foreshore = planForeshore(terrain, osm); } catch (e) { console.error('[foreshore] plan failed', e); app.foreshore = null; }
  try { planPariMahal(terrain, osm); } catch (e) { console.error('[parimahal] terrain plan failed', e); }
  try { planMughalGardens(terrain); } catch (e) { console.error('[mughal gardens] terrain plan failed', e); }
  try { planBoulevard(terrain, osm); } catch (e) { console.error('[ghats] plan failed', e); }
  try { planUniversity(terrain); } catch (e) { console.error('[university] terrain plan failed', e); }
  try { planHazratbal(terrain, osm); } catch (e) { console.error('[hazratbal] terrain plan failed', e); }
  try { planHariParbat(terrain); planMakhdoom(terrain); planHillShrines(terrain); } catch (e) { console.error('[hari parbat] terrain plan failed', e); }
  try { planDal(terrain, osm); } catch (e) { console.error('[dal] plan failed', e); }
  try { planTulip(terrain); } catch (e) { console.error('[tulip] plan failed', e); }
  try { planJhelum(terrain); } catch (e) { console.error('[jhelum] terrain plan failed', e); }

  // ---- systems
  const clock = new SimClock();
  const astro = new Astro();
  const api = new OpenMeteo();
  const weather = new WeatherState(api);
  const seasons = new Seasons();
  Object.assign(app, { clock, astro, api, weather, seasons });
  api.start();
  const qp = new URLSearchParams(location.search);
  if (qp.get('weather')) weather.setOverride(qp.get('weather'));

  progress(0.45, 'Raising Zabarwan and Pir Panjal…');
  await nextFrame();
  scene.add(terrain.build(quality));
  const tShadow = new TerrainShadow(renderer, terrain, quality.shadowTex);
  terrain.setAO(bakeTerrainAO(renderer, terrain, 'near', quality.name === 'low' ? 512 : 1024), bakeTerrainAO(renderer, terrain, 'far', 512));
  app.tShadow = tShadow;

  progress(0.55, 'Filling the lakes…');
  await nextFrame();
  const water = new Water(osm, terrain, quality);
  scene.add(water.group);
  app.water = water;

  progress(0.6, 'Hanging the stars…');
  const sky = new SkySystem();
  await sky.loadStars();
  sky.buildMoon();
  scene.add(sky.group);
  const cloudField = new CloudField(renderer, quality.name === 'low' ? 512 : 1024);
  app.cloudField = cloudField;
  const clouds = new Clouds(quality.cloudSteps);
  scene.add(clouds.mesh);
  const lighting = new Lighting(scene, renderer, sky, clouds, quality);
  water.cloudUniforms = clouds.uniforms;
  Object.assign(app, { sky, clouds, lighting });

  // ---- camera & controls
  const dal = toWorld(34.1005, 74.852);
  camera.position.set(dal.x - 2600, 1585 + 520, dal.z + 2900);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(dal.x, 1590, dal.z - 300);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 15;
  controls.maxDistance = 60000;
  controls.zoomSpeed = 1.2;
  controls.update();
  app.controls = controls;

  // ---- world content (buildings, trees, landmarks, boats…)
  progress(0.7, 'Building the old city…');
  await nextFrame();
  try {
    const { buildWorld } = await import('./world/world.js');
    await buildWorld(app, progress);
  } catch (e) {
    console.error('[world] failed to build content', e);
  }

  // ---- post
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.msaa });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.FloatType);
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.35, 0.6, 1.6);
  bloom.enabled = quality.bloom;
  composer.addPass(bloom);
  const grade = new ShaderPass(finishShader());
  composer.addPass(grade);
  Object.assign(app, { composer, bloom, grade });

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    renderer.getDrawingBufferSize(size);
    water.setSize(size.x, size.y);
    grade.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    // sharpen a little harder when rendering below the display's native resolution
    grade.uniforms.uSharpen.value = 0.3 + 0.35 * (1 - Math.min(1, renderer.getPixelRatio() / dpr));
  };
  window.addEventListener('resize', resize);
  // turning a phone: some browsers fire 'resize' before the new size has settled, so look again a moment later
  const settle = () => { setTimeout(resize, 120); setTimeout(resize, 500); };
  screen.orientation?.addEventListener?.('change', settle);
  window.addEventListener('orientationchange', settle);
  resize();
  const dynRes = new DynamicResolution({
    start: renderer.getPixelRatio(), min: quality.minPixelRatio, max: quality.maxPixelRatio,
    onChange: (pr) => { renderer.setPixelRatio(pr); resize(); },
  });
  dynRes.enabled = load('srinagar-sim-autores') !== '0' && !new URLSearchParams(location.search).has('fixedres');
  app.dynRes = dynRes;

  // ---- modes / UI
  try {
    const { setupUI } = await import('./ui/hud.js');
    await setupUI(app);
  } catch (e) { console.error('[ui] failed', e); }

  progress(1, 'Welcome to Srinagar');
  setTimeout(() => loaderEl.classList.add('done'), 250);
  // once faded, take it out of the page so its little animations stop costing anything
  setTimeout(() => loaderEl.remove(), 250 + 1400);

  // ---- loop
  let last = performance.now(), realTime = 0, frames = 0, fpsT = 0;
  app.fps = 60;
  const focus = new THREE.Vector3(), viewDir = new THREE.Vector3(), sunNdc = new THREE.Vector3();
  // one bad frame (a throw in any system) must not stop the loop for good and freeze the city: log it (at most
  // every few seconds, not 60 times a second) and carry on with the next frame
  let lastErr = -1e9;
  function frame(now) {
    requestAnimationFrame(frame);
    try { step(now); } catch (e) {
      if (now - lastErr > 5000) { lastErr = now; console.error('[frame]', e); }
    }
  }
  function step(now) {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 0.1);
    last = now;
    // resolution changes resize the canvas, which wipes it: do that before this frame is drawn, never after
    dynRes.update(rawDt);
    realTime += dt;
    frames++; fpsT += dt;
    if (fpsT > 0.5) { app.fps = frames / fpsT; frames = 0; fpsT = 0; }

    renderer.info.reset();
    clock.tick(dt);
    const ms = clock.simMs;
    astro.update(ms);
    const p = clock.ist();
    const season = seasons.compute(seasons.override ?? p.doy + p.hourFrac / 24);
    const w = weather.update(dt, ms, astro);
    const wx = { ...w, windDir: weather.windDir, code: weather.code };
    app.wx = wx; app.season = season;
    U.uTime.value = realTime;
    lighting.timeScale = clock.live ? 1 : Math.min(clock.speed, 600);

    // the signature in the sky (an easter egg) takes the camera for a while and pauses the mode underneath
    if (app.egg?.active) app.egg.update(dt);
    else if (app.mode?.update) app.mode.update(dt);
    else controls.update();
    // keep the camera above ground
    const gy = terrain.heightAt(camera.position.x, camera.position.z) + 2.5;
    if (camera.position.y < gy) camera.position.y = gy;

    focus.copy((app.egg?.active && app.egg.focus) || app.mode?.focus || controls.target);
    lighting.update(dt, realTime, astro, wx, season, camera, focus);
    tShadow.update(U.uLightDir.value);
    cloudField.update(camera);
    sky.update(camera, astro, astro.lst);
    clouds.update(camera);
    if (app.updateWorld) app.updateWorld(dt, wx, season);
    if (app.ui?.update) app.ui.update(dt);

    grade.uniforms.uNight.value = U.uNight.value;
    grade.uniforms.uExposure.value = renderer.toneMappingExposure;
    grade.uniforms.uTime.value = realTime;
    // bloom only on genuinely bright things: lamps & glints at night, the sun disc & speculars by day
    bloom.threshold = 1.1 + 5.5 * U.uDayFactor.value;
    // by day only the sun disc (and its glints) exceeds the threshold: skip the passes when it's off screen
    camera.getWorldDirection(viewDir);
    let sunVisible = false;
    if (astro.sun.alt > -1.5 && viewDir.dot(astro.sun.dir) > 0.4) {
      sunNdc.copy(astro.sun.dir).multiplyScalar(5000).add(camera.position).project(camera);
      sunVisible = Math.abs(sunNdc.x) < 1.3 && Math.abs(sunNdc.y) < 1.3;
    }
    bloom.enabled = quality.bloom && (U.uNight.value > 0.02 || sunVisible || U.uLightning.value > 0.01);
    bloom.strength = 0.28 + 0.25 * U.uNight.value;
    water.renderReflection(renderer, scene, camera, app.reflectionHide || [], app.reflectionCull);
    composer.render(dt);
  }
  requestAnimationFrame(frame);
}

function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

function supportsClipControl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const ok = !!gl.getExtension('EXT_clip_control');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

// on a phone, nothing heavy loads until the visitor chooses to try it anyway (see ui/orientation.js)
phoneGate().then(init).catch((e) => {
  console.error(e);
  loaderMsg.textContent = 'Something went wrong: ' + e.message;
  loaderPct.hidden = true;
});
