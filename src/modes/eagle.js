import * as THREE from 'three';
import { EagleModel } from '../world/eagleModel.js';
import { Skyline } from '../world/skyline.js';
import { mat } from '../world/materials.js';
import { LANDMARKS } from '../data/landmarks.js';
import { toWorld, mulberry32, hash2 } from '../core/geo.js';
import { load, save } from '../core/storage.js';

const G = 9.81;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const approach = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-dt * rate));
const dirOf = (yaw, pitch, out) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

const CRUISE = 19; // m/s, what the eagle settles to when left alone
const STAND = 0.27; // body centre above the perch when standing
export const BOOST_MAX = 5; // speed boost: ×1 … ×5 how fast the eagle covers the ground

/**
 * Eagle view: fly as a Himalayan golden eagle over Srinagar.
 *
 * Steering is "look where you want to go": the mouse (or drag, or the left stick) moves the view and the eagle
 * banks round to follow it in a coordinated turn (turn rate g·tanφ / v, so it carves wide at speed and tight
 * when slow). Speed is energy: diving builds it, climbing spends it, wings out cost drag, tucked into a stoop
 * they cost almost none. Left alone it holds an easy cruise the way eagles do, in bouts of a few beats and a
 * glide. Thermals rise off sunny slopes and the city by day (black kites circle in them, as they do over
 * Srinagar) and wind blowing up the Zabarwan gives ridge lift. Low and slow over a roof, a tree or a rock it
 * can flare and land.
 */
export class EagleMode {
  constructor(app) {
    this.app = app;
    this.name = 'eagle';
    this.model = new EagleModel();
    this.model.root.visible = false;
    this.model.root.scale.setScalar(1.12); // a big female: about 2.3 m across the wings
    app.scene.add(this.model.root);
    this.kites = new Kites(app);
    this.thermals = new Thermals(app);
    const skip = new Set([this.model.root, this.kites.mesh, app.precip?.mesh, app.birds?.mesh, app.leaves?.mesh, app.smoke?.mesh].filter(Boolean));
    this.skyline = new Skyline(app, (o) => skip.has(o));
    app.reflectionHide?.push(this.kites.mesh);

    this.keys = new Set();
    this.joy = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.camOff = new THREE.Vector3();
    this.free = { yaw: 0, pitch: 0, drag: false };
    this.camDist = 5.5;
    this.eye = false;
    this.best = Number(load('srinagar-sim-stoop')) || 0;
    // speed boost (B): scales how fast the eagle travels, not the flight model, so it handles as it always does
    this.boost = 1; this.boostK = 1;
    this.places = LANDMARKS.map((l) => ({ ...l, ...toWorld(l.lat, l.lon) }));

    this._kd = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyC') this.call();
      if (e.code === 'KeyB') this.cycleBoost();
      if (e.code === 'KeyV') { this.eye = !this.eye; this.app.ui?.toast(this.eye ? '👁️ Eagle’s-eye view. <kbd>V</kbd> to see the eagle again' : '🦅 Chase view', 1600); }
    };
    this._ku = (e) => this.keys.delete(e.code);
    this._blur = () => { this.keys.clear(); this.drag = null; this.free.drag = false; };
    this._md = (e) => {
      if (e.button === 0) this.drag = { x: e.clientX, y: e.clientY };
      if (e.button === 2) { this.free.drag = { x: e.clientX, y: e.clientY }; }
    };
    this._mm = (e) => {
      let dx = 0, dy = 0;
      if (document.pointerLockElement) { dx = e.movementX * 0.0022; dy = e.movementY * 0.0022; }
      else if (this.drag) { dx = (e.clientX - this.drag.x) * 0.004; dy = (e.clientY - this.drag.y) * 0.004; this.drag = { x: e.clientX, y: e.clientY }; }
      if (this.free.drag) {
        this.free.yaw -= (e.clientX - this.free.drag.x) * 0.005; this.free.pitch -= (e.clientY - this.free.drag.y) * 0.004;
        this.free.pitch = clamp(this.free.pitch, -1.2, 1.2);
        this.free.drag = { x: e.clientX, y: e.clientY };
        return;
      }
      if (dx || dy) {
        this.aimYaw -= dx; this.aimPitch = clamp(this.aimPitch - dy, -1.45, 1.0);
        this.lastMouse = this.t;
      }
    };
    this._mu = (e) => { if (e.button === 0) this.drag = null; if (e.button === 2) this.free.drag = false; };
    this._dbl = () => this.app.renderer.domElement.requestPointerLock?.();
    this._wheel = (e) => { this.camDist = clamp(this.camDist * (e.deltaY > 0 ? 1.1 : 0.9), 2.8, 45); };
    this._ctx = (e) => e.preventDefault();
    this.t = 0;
  }

  // ---------------------------------------------------------------- enter / exit
  enter() {
    const app = this.app, cam = app.camera;
    const d = new THREE.Vector3(); cam.getWorldDirection(d);
    const yaw = Math.atan2(d.x, d.z), pitch = clamp(Math.asin(clamp(d.y, -1, 1)), -0.45, 0.15);
    // the eagle appears just ahead of the camera, flying the way it was looking
    this.pos.copy(cam.position).addScaledVector(d, 14);
    const floor = this.skyline.heightAt(this.pos.x, this.pos.z) + 35;
    if (this.pos.y < floor) this.pos.y = floor;
    this.yaw = this.aimYaw = yaw;
    this.gamma = pitch; this.aimPitch = pitch;
    this.roll = 0; this.speed = CRUISE + 2;
    this.state = 'fly';
    this.perch = 0; this.stoop = 0; this.brake = 0; this.flapAmp = 0; this.phase = 0; this.flapCmd = 0;
    this.bout = { on: false, beats: 0, wait: 0 };
    this.lastMouse = -10; this.forceFlap = 0;
    this.free.yaw = this.free.pitch = 0;
    this.hint = { kites: -100 };
    this.stoopPeak = 0; this.stoopBoosted = false;
    this.boostK = 1; // a chosen boost carries over between visits, eased back in
    this.lastCall = -1e9; this.nextCall = 1e9; // the greeting call below sets the first gap
    // swing the camera in from wherever it was
    this.blend = { t: 0, pos: cam.position.clone(), q: cam.quaternion.clone() };
    this.camOff.set(0, 0, 0); this.camInit = false;
    this.fov0 = cam.fov;
    this.model.root.visible = true;
    this.kites.mesh.visible = true;
    const el = app.renderer.domElement;
    window.addEventListener('keydown', this._kd); window.addEventListener('keyup', this._ku); window.addEventListener('blur', this._blur);
    el.addEventListener('mousedown', this._md); window.addEventListener('mousemove', this._mm); window.addEventListener('mouseup', this._mu);
    el.addEventListener('dblclick', this._dbl); el.addEventListener('wheel', this._wheel, { passive: true }); el.addEventListener('contextmenu', this._ctx);
    this.greetT = setTimeout(() => { if (app.mode === this) this.call(); }, 900);
    app.ui?.toast(app.touch
      ? '🦅 You are a Himalayan golden eagle. The left stick steers. The right stick: up beats your wings, down stoops, left flares to land. Tap Boost for speed (up to ×5).'
      : '🦅 You are a Himalayan golden eagle. Look where you want to fly. <kbd>W</kbd> beats your wings, <kbd>Shift</kbd> stoops, <kbd>S</kbd> flares to land. <kbd>B</kbd> for a speed boost (up to ×5).', 5200);
  }
  exit() {
    const app = this.app, el = app.renderer.domElement;
    window.removeEventListener('keydown', this._kd); window.removeEventListener('keyup', this._ku); window.removeEventListener('blur', this._blur);
    el.removeEventListener('mousedown', this._md); window.removeEventListener('mousemove', this._mm); window.removeEventListener('mouseup', this._mu);
    el.removeEventListener('dblclick', this._dbl); el.removeEventListener('wheel', this._wheel); el.removeEventListener('contextmenu', this._ctx);
    if (document.pointerLockElement) document.exitPointerLock();
    this.keys.clear();
    // nothing of the eagle's voice outlives the mode: no pending greeting, no call or echo still ringing
    clearTimeout(this.greetT);
    app.audio?.hushEagle?.();
    this.model.root.visible = false;
    this.kites.mesh.visible = false;
    app.camera.up.set(0, 1, 0);
    app.camera.fov = this.fov0 || 55; app.camera.updateProjectionMatrix();
    this.airspeed = 0;
  }

  /** step the speed boost ×1 → ×2 → … → ×5 → ×1 (B, or the HUD's boost button) */
  cycleBoost() { this.setBoost(this.boost >= BOOST_MAX ? 1 : this.boost + 1); }
  setBoost(n) {
    this.boost = clamp(Math.round(n) || 1, 1, BOOST_MAX);
    this.app.ui?.toast(this.boost > 1 ? `⚡ Speed boost <b>×${this.boost}</b>. <kbd>B</kbd> for more · stoop records count only at ×1` : '🦅 Speed boost off', 1600);
  }

  /** call now (C, or one of the moments below); kind defaults to the full scream */
  call(kind = 'scream', volume = 1) {
    if (this.app.mode !== this) return;
    this.app.audio?.eagleCall?.(kind, volume);
    this.lastCall = this.t;
    this.nextCall = this.t + this.callGap();
  }
  /** seconds until the next unprompted call: often enough to hear, rarely enough to stay special */
  callGap() { return this.state === 'perch' ? 10 + Math.random() * 22 : 16 + Math.random() * 38; }
  /** call on its own now and then, and sometimes at a moment that would set an eagle off */
  maybeCall(reason) {
    if (this.t - (this.lastCall ?? -1e9) < 6) return;
    const odds = { takeoff: 0.55, lift: 0.35, stoop: 0.5, landed: 0.3 }[reason] ?? 0;
    if (Math.random() < odds) this.call(reason === 'takeoff' ? 'yelps' : reason === 'landed' ? 'chirrup' : reason === 'lift' ? 'kee' : 'scream');
  }
  randomCall() {
    if (this.t < (this.nextCall ?? 0)) return;
    const r = Math.random();
    if (this.state === 'perch') this.call(r < 0.45 ? 'chirrup' : r < 0.75 ? 'kee' : 'yelps', 0.85);
    else this.call(r < 0.45 ? 'scream' : r < 0.75 ? 'kee' : 'yelps');
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const app = this.app;
    this.t += dt;
    const k = this.keys, j = this.joy;
    const inp = {
      flap: k.has('KeyW') || k.has('Space') || j.ry < -0.45,
      brake: k.has('KeyS') || j.rx < -0.5,
      stoop: k.has('ShiftLeft') || k.has('ShiftRight') || j.ry > 0.45,
      turn: (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - j.lx,
      pitch: (k.has('KeyE') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyQ') || k.has('ArrowDown') ? 1 : 0) - j.ly,
    };
    this.aimYaw += inp.turn * 1.25 * dt;
    this.aimPitch = clamp(this.aimPitch + inp.pitch * 0.85 * dt, -1.45, 1.0);
    // with nobody steering in pitch, ease back towards a shallow glide
    if (!inp.pitch && this.t - this.lastMouse > 1.5 && this.state === 'fly') this.aimPitch = approach(this.aimPitch, -0.04, 0.5, dt);
    if (!this.free.drag) { this.free.yaw = approach(this.free.yaw, 0, 2.5, dt); this.free.pitch = approach(this.free.pitch, 0, 2.5, dt); }

    // the boost eases in and out (no jolt), and fades as the eagle flares so it lands at its own pace
    const boostT = this.state === 'fly' ? lerp(this.boost, 1, this.brake) : 1;
    this.boostK = approach(this.boostK, boostT, boostT > this.boostK ? 1.6 : 3, dt);
    if (Math.abs(this.boostK - boostT) < 0.002) this.boostK = boostT;

    this.thermals.update(this.t, app);
    if (this.state === 'fly') this.fly(dt, inp);
    else if (this.state === 'land') this.landing(dt);
    else this.perched(dt, inp);

    this.animate(dt);
    this.updateCamera(dt);
    const fwd = dirOf(this.yaw, 0, _v1);
    this.skyline.update(this.pos, fwd, Math.min(2400, 120 + this.speed * this.boostK * 4));
    this.kites.update(dt, this.thermals, this.pos, app);
    this.updateStats(dt);
    if (this.state !== 'land') this.randomCall();
    // entering rising air sets it calling, sometimes
    const inLift = (this.airLift || 0) > 1;
    if (inLift && !this.wasInLift) this.maybeCall('lift');
    this.wasInLift = inLift;
  }

  fly(dt, inp) {
    const app = this.app, T = app.terrain;
    this.stoop = approach(this.stoop, inp.stoop ? 1 : 0, inp.stoop ? 2.6 : 1.8, dt);
    this.brake = approach(this.brake, inp.brake ? 1 : 0, 4, dt);
    const s = this.speed, bk = this.boostK;
    // ---- steering: bank towards the view, turn as a coordinated turn would
    const yawErr = wrapPi(this.aimYaw - this.yaw);
    const maxBank = lerp(1.2, 0.55, this.stoop);
    const rollT = clamp(-yawErr * 1.9, -maxBank, maxBank);
    this.roll = approach(this.roll, rollT, 3.6, dt);
    let dYaw = (-1.7 * G * Math.tan(this.roll) / Math.max(s, 8)) * dt;
    if (Math.sign(dYaw) === Math.sign(yawErr) && Math.abs(dYaw) > Math.abs(yawErr)) dYaw = yawErr;
    this.yaw += dYaw;
    this.turn = clamp(this.roll / 1.1, -1, 1);
    // ---- climb / dive
    let gT = inp.stoop ? Math.min(this.aimPitch, -0.6) : this.aimPitch;
    gT = clamp(gT, -1.45, clamp((s - 6) / 10, -0.5, 0.8));
    this.gamma = approach(this.gamma, gT, 2.2, dt);
    // look ahead: pull up over whatever is coming (a minaret, a roof ridge, the hillside)
    const f = dirOf(this.yaw, 0, _v1);
    let gMin = -Infinity;
    // (boosted, the eagle covers more ground per second, so it looks that much further ahead)
    for (const d of [3, s * bk * 0.45 + 5, s * bk * 0.9 + 8, s * bk * 1.5 + 12]) {
      const h = this.skyline.heightAt(this.pos.x + f.x * d, this.pos.z + f.z * d);
      gMin = Math.max(gMin, Math.atan2(h + 3.5 - this.pos.y, d));
    }
    // (boosted it falls that much faster, so it pulls out that much quicker: the same path through the air)
    if (this.gamma < gMin) this.gamma = approach(this.gamma, Math.min(gMin, 1.1), 7 * bk, dt);
    // ---- energy
    const flex = smooth(18, 50, s);
    let cd0 = lerp(0.0017, 0.0014, flex);
    cd0 = lerp(cd0, 0.00105, this.stoop);
    cd0 = lerp(cd0, 0.011, this.brake);
    const drag = cd0 * s * s + (42 / Math.max(s * s, 25)) * (1 - this.stoop * 0.7);
    // auto-cruise: beat just enough to hold an easy speed, not at all in a dive, a stoop, a flare or in lift
    const lift = this.airLift || 0;
    let cmd = 0;
    if (inp.flap || this.forceFlap > 0) cmd = 1;
    else if (!inp.stoop && !inp.brake && this.gamma > -0.12) {
      const need = G * Math.sin(this.gamma) + drag + (CRUISE - s) * 0.45;
      cmd = clamp(need / 9, 0, 0.85) * (lift > 0.6 ? 0.15 : 1);
    }
    this.forceFlap -= dt;
    this.flapCmd = cmd;
    const thrust = cmd * 9.5 * clamp(1 - s / 46, 0, 1) * (1 - this.stoop);
    this.speed = clamp(s + (-G * Math.sin(this.gamma) - drag + thrust) * dt, 4, 115);
    // ---- move: airspeed along the path, plus the wind, plus the air's own rising or sinking
    this.airLift = this.thermals.liftAt(this.pos, T, app);
    const sink = Math.max(0, 10 - this.speed) * 0.7 + this.brake * 1.2;
    const w = app.U.uWind.value;
    dirOf(this.yaw, this.gamma, this.vel).multiplyScalar(this.speed);
    this.vel.x += w.x * 0.6; this.vel.z += w.y * 0.6; this.vel.y += this.airLift - sink;
    if (bk !== 1) this.vel.multiplyScalar(bk); // the boost: the same flight, run over the ground faster
    this.pos.addScaledVector(this.vel, dt);
    const lim = T.far.half * 0.95;
    this.pos.x = clamp(this.pos.x, -lim, lim); this.pos.z = clamp(this.pos.z, -lim, lim);
    this.pos.y = Math.min(this.pos.y, 6800);
    // ---- touching down, or brushing a surface
    const hS = this.skyline.heightAt(this.pos.x, this.pos.z);
    this.agl = this.pos.y - hS;
    const water = T.isWater(this.pos.x, this.pos.z) && hS - (app.boats?.waterLevelAt(this.pos.x, this.pos.z) ?? -1e9) < 0.6;
    this.overWater = water;
    // (over the ground, not just through the air: a boost has to have faded in the flare before it can set down)
    if (inp.brake && this.agl < 4.5 && this.speed * bk < 15 && !water) { this.startLanding(hS); return; }
    if (this.pos.y < hS + 0.4) {
      const hit = -this.vel.y / bk; // how hard it struck, in the flight model's own terms
      this.pos.y = hS + 0.4;
      if (this.gamma < 0.05) this.gamma = 0.08 + Math.min(0.4, hit * 0.02);
      if (hit > 7) { this.speed *= 0.8; this.shake = Math.min(1, hit / 20); app.audio?.chime('thud'); }
      if (water && this.speed > 8 && this.t - (this.lastSplash || 0) > 0.6) { this.lastSplash = this.t; app.audio?.splash?.(); }
    }
    // stoop record (a boosted stoop doesn't count)
    if (this.stoop > 0.5) { this.stoopPeak = Math.max(this.stoopPeak, this.speed); if (bk > 1.02) this.stoopBoosted = true; }
    else if (this.stoopPeak > 0) {
      const kmh = this.stoopPeak * 3.6;
      if (this.stoopBoosted) { if (kmh > 120) this.maybeCall('stoop'); }
      else if (kmh > 120) {
        if (kmh > this.best + 1) { this.best = kmh; save('srinagar-sim-stoop', String(Math.round(kmh))); app.ui?.toast(`🦅 New fastest stoop: <b>${Math.round(kmh)} km/h</b>`, 2600); }
        else app.ui?.toast(`Stoop: ${Math.round(kmh)} km/h · best ${Math.round(this.best)} km/h`, 1800);
        this.maybeCall('stoop');
      }
      this.stoopPeak = 0; this.stoopBoosted = false;
    }
  }

  startLanding(hS) {
    const f = dirOf(this.yaw, 0, _v1);
    const tx = this.pos.x + f.x * 1.6, tz = this.pos.z + f.z * 1.6;
    this.state = 'land';
    this.land = { t: 0, from: this.pos.clone(), to: new THREE.Vector3(tx, Math.max(hS, this.skyline.heightAt(tx, tz)) + STAND, tz), s0: this.speed };
    this.app.audio?.whoosh?.(1);
  }
  landing(dt) {
    const L = this.land;
    L.t += dt / 0.75;
    const k = Math.min(1, L.t);
    this.pos.lerpVectors(L.from, L.to, ease(k));
    this.pos.y += Math.sin(k * Math.PI) * 0.35;
    this.speed = L.s0 * (1 - k);
    this.brake = 1; this.stoop = 0; this.gamma = lerp(this.gamma, 0, k); this.roll *= 0.9;
    this.perch = smooth(0.55, 1, k);
    this.airLift = 0;
    if (k >= 1) {
      this.state = 'perch'; this.perchT = 0; this.look = { yaw: 0, pitch: 0, next: 1.5 }; this.stretch = 0; this.nextStretch = 8 + Math.random() * 8;
      this.app.audio?.chime('knock');
      this.maybeCall('landed');
    }
  }
  perched(dt, inp) {
    this.perchT += dt;
    this.perch = approach(this.perch, 1, 6, dt);
    this.brake = approach(this.brake, 0, 3, dt);
    this.speed = 0; this.roll = approach(this.roll, 0, 5, dt); this.gamma = 0;
    this.yaw += inp.turn * 1.4 * dt * (inp.turn ? 1 : 0);
    // the surface may sharpen once its tile arrives
    const hS = this.skyline.heightAt(this.pos.x, this.pos.z);
    this.pos.y = approach(this.pos.y, hS + STAND, 8, dt);
    this.agl = STAND; this.airLift = 0; this.vel.set(0, 0, 0);
    // looks about: towards where you look, otherwise at whatever catches its eye
    const L = this.look;
    L.next -= dt;
    if (L.next < 0) { L.next = 1 + Math.random() * 3; L.ty = (Math.random() - 0.5) * 2.6; L.tp = (Math.random() - 0.6) * 0.6; }
    const want = this.t - this.lastMouse < 2 ? wrapPi(this.aimYaw - this.yaw) : L.ty ?? 0;
    L.yaw = approach(L.yaw, clamp(want, -1.6, 1.6), 9, dt);
    L.pitch = approach(L.pitch, this.t - this.lastMouse < 2 ? this.aimPitch : L.tp ?? 0, 9, dt);
    this.nextStretch -= dt;
    if (this.nextStretch < 0) { this.stretch = 0.001; this.nextStretch = 14 + Math.random() * 16; }
    if (this.stretch > 0) { this.stretch += dt / 1.8; if (this.stretch >= 1) this.stretch = 0; }
    if ((inp.flap || inp.pitch > 0) && this.perchT > 0.4) {
      // spring off into the wind with a few hard beats
      this.state = 'fly';
      this.yaw = this.t - this.lastMouse < 3 ? this.aimYaw : this.yaw;
      this.aimYaw = this.yaw; this.aimPitch = 0.25;
      this.speed = 8; this.gamma = 0.55; this.forceFlap = 1.6; this.perch = 0.6;
      this.pos.y += 0.3;
      this.app.audio?.whoosh?.(1);
      this.maybeCall('takeoff');
    }
  }

  // ---------------------------------------------------------------- the bird
  animate(dt) {
    const m = this.model, s = this.speed;
    const flying = this.state === 'fly';
    if (flying) this.perch = approach(this.perch, 0, 5, dt);
    // wing beats: continuous when working hard, otherwise bouts of a few beats and a glide
    let amp = 0;
    const cmd = flying ? this.flapCmd : this.state === 'land' ? 0.5 : 0;
    if (cmd >= 0.6) amp = 0.55 + 0.45 * cmd;
    else if (cmd > 0.04) {
      const b = this.bout;
      if (b.on) { amp = 0.72; if (b.beats <= 0) { b.on = false; b.wait = clamp(1.4 * (0.72 / cmd - 1), 0.4, 9); } }
      else { b.wait -= dt; if (b.wait <= 0) { b.on = true; b.beats = 3 + Math.floor(Math.random() * 3); } }
    } else this.bout.on = false;
    if (this.state === 'land') amp = 0.45;
    this.flapAmp = approach(this.flapAmp, amp, amp > this.flapAmp ? 6 : 3, dt);
    const freq = 2.3 + 1.0 * clamp(cmd, 0, 1) + (this.state === 'land' ? 0.8 : 0);
    if (this.flapAmp > 0.02 || this.bout.on) {
      const before = this.phase;
      this.phase += Math.PI * 2 * freq * dt;
      if (Math.floor(this.phase / (Math.PI * 2)) !== Math.floor(before / (Math.PI * 2))) {
        if (this.bout.on) this.bout.beats--;
        if (this.flapAmp > 0.3) this.app.audio?.whoosh?.(this.flapAmp * (this.eye ? 0.5 : 1));
      }
    } else this.phase = 0;
    // body attitude: nose up a little when slow (angle of attack), much more in a flare; upright on a perch
    const aoa = clamp(0.04 + (13 - s) * 0.022, 0, 0.3) * (1 - this.stoop) + this.brake * 0.55;
    const pitch = lerp(this.gamma + aoa, 0.72, this.perch);
    const r = m.root;
    r.position.copy(this.pos);
    r.quaternion.setFromEuler(_e.set(-pitch, this.yaw, this.roll * (1 - this.perch), 'YXZ'));
    // head: level in the world, looking into the turn (or about, on a perch)
    const lookYaw = this.state === 'perch' ? this.look.yaw : clamp(-this.roll * 0.55 + wrapPi(this.aimYaw - this.yaw) * 0.4, -1, 1);
    const lookPitch = this.state === 'perch' ? this.look.pitch : clamp(-0.15 + this.aimPitch * 0.35, -0.9, 0.4);
    _q.setFromEuler(_e.set(-lookPitch, this.yaw + lookYaw, 0, 'YXZ'));
    const gust = clamp((this.app.wx?.gust ?? 0) / 14, 0, 1) * 0.6 + smooth(25, 80, s) * 0.5 + Math.min(1, Math.abs(this.airLift || 0) / 3) * 0.3;
    m.update(dt, {
      phase: this.phase, flap: this.flapAmp, speed: s, stoop: this.stoop, brake: this.brake, perch: this.perch, turn: this.turn || 0,
      tailSpread: clamp(0.3 + Math.abs(this.turn || 0) * 0.4 + this.brake * 0.7 + (s < 12 ? 0.3 : 0) - this.stoop * 0.4, 0, 1),
      tailPitch: -this.brake * 0.45 + this.perch * 0.35 - (this.gamma > 0.2 ? 0.1 : 0),
      gust: this.state === 'perch' ? gust * 0.3 : gust,
      headWorld: _q, legPerch: 0.72, stretch: this.state === 'perch' ? this.stretch : 0,
    });
  }

  // ---------------------------------------------------------------- camera
  updateCamera(dt) {
    const app = this.app, cam = app.camera, s = this.speed;
    const yaw = this.aimYaw + this.free.yaw;
    const pitch = clamp(this.aimPitch + this.free.pitch, -1.35, 1.25);
    const dir = dirOf(yaw, pitch, _v2);
    this.model.root.visible = !this.eye;
    let pos = _v3, look = _v4;
    if (this.eye) {
      // from the eagle's head: eagles hold their heads level, so the view barely rolls
      this.model.head.getWorldPosition(pos);
      pos.addScaledVector(dir, 0.2);
      look.copy(pos).add(dir);
    } else {
      const D = this.camDist * (1 + 0.35 * smooth(20, 95, s)) * (this.state === 'perch' ? 0.85 : 1);
      // the offset from the bird is smoothed, not the camera's position, so speed never makes it lag or jitter
      const off = _v5.copy(dir).multiplyScalar(-D);
      off.y += 0.55 + D * 0.14;
      if (!this.camInit) { this.camOff.copy(off); this.camInit = true; }
      this.camOff.lerp(off, 1 - Math.exp(-dt * 7));
      pos.copy(this.pos).add(this.camOff);
      const floor = Math.max(this.skyline.heightAt(pos.x, pos.z), app.terrain.heightAt(pos.x, pos.z)) + 1.2;
      if (pos.y < floor) pos.y = floor;
      // looking around (right-drag), or sitting on a perch, turns the view into an orbit about the bird itself
      const orbit = Math.max(smooth(0.25, 1.0, Math.abs(this.free.yaw) + Math.abs(this.free.pitch)), this.perch * 0.85);
      look.copy(this.pos).addScaledVector(dir, 6 * (1 - orbit)).add(_v5.set(0, (0.35 + D * 0.04) * (1 - orbit), 0));
    }
    if (this.shake > 0.002 || s > 60) {
      const sh = (this.shake || 0) * 0.3 + smooth(60, 110, s) * 0.035;
      pos.x += (Math.random() - 0.5) * sh; pos.y += (Math.random() - 0.5) * sh;
      this.shake = (this.shake || 0) * Math.exp(-dt * 6);
    }
    // roll a little with the bird, widen the lens with speed
    const rollK = this.eye ? 0.12 : 0.22;
    _m.lookAt(pos, look, _up.set(0, 1, 0));
    _q.setFromRotationMatrix(_m);
    _q2.setFromAxisAngle(_v6.set(0, 0, 1), -this.roll * rollK * (1 - this.perch));
    _q.multiply(_q2);
    const fov = (this.eye ? 64 : 55) + 18 * smooth(22, 100, s * this.boostK); // (a boost widens it too, up to the same limit)
    if (this.blend && this.blend.t < 1) {
      const b = this.blend;
      b.t = Math.min(1, b.t + dt / 1.6);
      const e = ease(b.t);
      cam.position.lerpVectors(b.pos, pos, e);
      cam.quaternion.slerpQuaternions(b.q, _q, e);
      cam.fov = lerp(this.fov0, fov, e);
    } else {
      cam.position.copy(pos);
      cam.quaternion.copy(_q);
      cam.fov = approach(cam.fov, fov, 3, dt);
    }
    cam.up.set(0, 1, 0);
    cam.updateProjectionMatrix();
    // the shadow camera centres on the ground ahead of the bird, sized by how far that is from the view
    const f = dirOf(this.yaw, 0, _v1);
    const a = clamp(this.agl ?? 30, 0, 400) * 0.35;
    this.focus.set(this.pos.x + f.x * a, 0, this.pos.z + f.z * a);
    this.focus.y = app.terrain.heightAt(this.focus.x, this.focus.z);
    if ((this.agl ?? 30) < 60) this.focus.lerp(this.pos, 0.6);
  }

  // ---------------------------------------------------------------- HUD state
  updateStats(dt) {
    const app = this.app, T = app.terrain;
    this.vario = approach(this.vario || 0, this.vel.y, 2, dt);
    this.airspeed = this.state === 'fly' ? this.speed * this.boostK : 0;
    this.placeT = (this.placeT || 0) - dt;
    if (this.placeT <= 0) {
      this.placeT = 0.5;
      this.place = this.placeName();
      this.hintKites();
    }
    const heading = ((-this.yaw * 180) / Math.PI + 180 + 360) % 360; // yaw 0 faces +z (south)
    this.stats = {
      state: this.state, agl: this.agl ?? 0, asl: this.pos.y, speed: this.speed, fast: this.speed * this.boostK, boost: this.boost, vario: this.vario, heading,
      lift: this.airLift || 0, stoop: this.stoop > 0.5, place: this.place, best: this.best, ground: T.heightAt(this.pos.x, this.pos.z),
    };
  }
  placeName() {
    const p = this.pos, T = this.app.terrain;
    let best = null, bd = Infinity;
    for (const l of this.places) {
      if (l.id === 'dal') continue;
      const d = Math.hypot(l.x - p.x, l.z - p.z) - Math.max(l.r || 0, 150);
      if (d < bd) { bd = d; best = l; }
    }
    const nm = (l) => l.short || l.name;
    if (best && bd < 120) return { over: true, name: nm(best) };
    if (T.isWater(p.x, p.z)) {
      const dal = this.places.find((l) => l.id === 'dal');
      return { over: true, name: dal && Math.hypot(dal.x - p.x, dal.z - p.z) < 4500 ? 'Dal Lake' : 'the Jhelum' };
    }
    if (best && bd < 1200) return { over: false, name: nm(best), d: bd };
    if (T.heightAt(p.x, p.z) > 1720) return { over: true, name: 'the hills' };
    return { over: true, name: 'Srinagar' };
  }
  /** a nudge towards the nearest thermal when the eagle is low and labouring */
  hintKites() {
    if (this.state !== 'fly' || this.t - this.hint.kites < 45 || (this.airLift || 0) > 0.5 || this.flapCmd < 0.3) return;
    const th = this.thermals.nearest(this.pos, 2500);
    if (!th || th.d < 150) return;
    this.hint.kites = this.t;
    const rel = wrapPi(Math.atan2(th.x - this.pos.x, th.z - this.pos.z) - this.yaw);
    const side = Math.abs(rel) < 0.5 ? 'ahead' : Math.abs(rel) > 2.4 ? 'behind you' : rel > 0 ? 'to your left' : 'to your right';
    this.app.ui?.toast(`🪶 Kites are circling ${th.d < 1000 ? `${Math.round(th.d / 50) * 50} m` : `${(th.d / 1000).toFixed(1)} km`} ${side}: a thermal. Circle in it to climb without a wingbeat.`, 4200);
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _up = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();

// ------------------------------------------------------------------ thermals and ridge lift
class Thermals {
  constructor(app) {
    const T = app.terrain, rnd = mulberry32(4471);
    const cand = [];
    const H = T.near.half * 0.9, n = new THREE.Vector3(), m = {};
    for (let x = -H; x <= H; x += 260) for (let z = -H; z <= H; z += 260) {
      const jx = x + (hash2(x, z) - 0.5) * 160, jz = z + (hash2(z, x) - 0.5) * 160;
      if (T.isWater(jx, jz)) continue;
      T.normalAt(jx, jz, n);
      T.maskAt(jx, jz, m);
      const slope = 1 - n.y, south = n.z / Math.max(1e-3, Math.hypot(n.x, n.z));
      // sun-facing slopes heat first; the built-up city and bare fields are warm patches too
      const score = slope * 6 * (0.55 + 0.45 * south) + m.urban * 0.35 + (m.farm ?? 0) * 0.2 + hash2(jx * 3.1, jz * 1.7) * 0.25;
      cand.push({ x: jx, z: jz, score });
    }
    // the city's own hills always have one
    for (const id of ['hariparbat', 'shankaracharya', 'parimahal']) {
      const l = LANDMARKS.find((q) => q.id === id);
      if (l) { const p = toWorld(l.lat, l.lon); cand.push({ x: p.x + 60, z: p.z + 90, score: 99 }); }
    }
    cand.sort((a, b) => b.score - a.score);
    this.list = [];
    for (const c of cand) {
      if (this.list.length >= 34) break;
      if (this.list.some((o) => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < 700 * 700)) continue;
      this.list.push({ x: c.x, z: c.z, g: T.heightAt(c.x, c.z), base: 0.7 + rnd() * 0.5, period: 240 + rnd() * 300, ph: rnd() * 6.28, s: 0 });
    }
    this.power = 0;
  }
  update(t, app) {
    const U = app.U, wx = app.wx || {};
    const sun = smooth(8, 30, app.astro?.sun?.alt ?? 0);
    const cloud = Math.max(wx.cloudLow ?? 0, (wx.cloudMid ?? 0) * 0.7);
    this.power = sun * (1 - 0.75 * cloud) * (1 - clamp(U.uRain.value * 2, 0, 1)) * (1 - U.uSnowCover.value * 0.5);
    for (const th of this.list) th.s = th.base * this.power * (0.3 + 0.7 * Math.max(0, Math.sin((t / th.period) * 6.283 + th.ph)) ** 0.7);
    this.wind = U.uWind.value;
  }
  /** where a thermal's core is at height y: it leans downwind as it rises */
  center(th, y, out) {
    const k = Math.max(0, y - th.g) / 4;
    return out.set(th.x + this.wind.x * k, y, th.z + this.wind.y * k);
  }
  liftAt(p, T) {
    let w = 0;
    const g = T.heightAt(p.x, p.z), agl = p.y - g;
    for (const th of this.list) {
      if (th.s < 0.02) continue;
      const c = this.center(th, p.y, _tc);
      const R = 55 + Math.max(0, p.y - th.g) * 0.1;
      const r = Math.hypot(p.x - c.x, p.z - c.z);
      if (r > R * 3) continue;
      const top = th.g + 700 + 700 * th.base;
      const vert = smooth(10, 80, p.y - th.g) * (1 - smooth(top - 200, top, p.y));
      w += th.s * vert * (4.4 * Math.exp(-((r / R) ** 2) * 1.6) - 0.7 * Math.exp(-(((r - 1.9 * R) / (0.6 * R)) ** 2)));
    }
    // ridge lift: wind blowing up a slope rises with it, strongest close to the ground
    if (agl < 400) {
      T.normalAt(p.x, p.z, _tn);
      const up = -(this.wind.x * _tn.x + this.wind.y * _tn.z);
      if (up > 0) w += up * 2.4 * Math.exp(-Math.max(0, agl) / 150);
    }
    return w;
  }
  nearest(p, maxD) {
    let best = null;
    for (const th of this.list) {
      if (th.s < 0.35) continue;
      const c = this.center(th, p.y, _tc);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < maxD && (!best || d < best.d)) best = { x: c.x, z: c.z, d, th };
    }
    return best;
  }
}
const _tc = new THREE.Vector3(), _tn = new THREE.Vector3();

// ------------------------------------------------------------------ black kites circling in the thermals
class Kites {
  constructor(app, count = 15) {
    this.app = app;
    const g = kiteGeometry();
    const m = mat({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(g, m, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.visible = false;
    this.mesh.name = 'kites';
    app.scene.add(this.mesh);
    const rnd = mulberry32(77);
    this.k = Array.from({ length: count }, (_, i) => ({ slot: i % 5, a: rnd() * 6.28, r: 28 + rnd() * 26, dir: rnd() < 0.5 ? -1 : 1, h: 90 + rnd() * 480, climb: 0.6 + rnd() * 0.8, sc: 0.9 + rnd() * 0.25, th: null }));
    this.assignT = 0;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.e = new THREE.Euler();
  }
  update(dt, thermals, eye) {
    this.assignT -= dt;
    if (this.assignT <= 0) {
      this.assignT = 3;
      const near = thermals.list.filter((t) => t.s > 0.3).map((t) => ({ t, d: Math.hypot(t.x - eye.x, t.z - eye.z) })).filter((o) => o.d < 4500).sort((a, b) => a.d - b.d).slice(0, 5);
      // keep a kite on its thermal while it's near enough to be seen leaving
      for (const k of this.k) {
        const want = near[k.slot]?.t || null;
        if (k.th === want) continue;
        if (k.th && Math.hypot(k.th.x - eye.x, k.th.z - eye.z) < 900 && k.th.s > 0.15) continue;
        k.th = want;
      }
    }
    const day = this.app.U.uDayFactor.value;
    for (let i = 0; i < this.k.length; i++) {
      const k = this.k[i];
      if (!k.th || k.th.s < 0.12 || day < 0.3) { this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); continue; }
      const v = 10.5, w = (v / k.r) * k.dir;
      k.a += w * dt;
      k.h += k.climb * k.th.s * dt;
      if (k.h > 650) k.h = 90;
      // they work the same band of the thermal the eagle is in, so they show against the sky and the hills
      // rather than lost among the rooftops far below
      const y = clamp(eye.y + (k.h - 330) * 0.35, k.th.g + 60, k.th.g + 1200);
      const c = thermals.center(k.th, y, this.p);
      const x = c.x + Math.cos(k.a) * k.r, z = c.z + Math.sin(k.a) * k.r;
      // heading along the circle; bank into it; the forked tail twists to steer
      const hx = -Math.sin(k.a) * k.dir, hz = Math.cos(k.a) * k.dir;
      const yaw = Math.atan2(hx, hz), bank = Math.atan((v * v) / (k.r * G)) * k.dir;
      this.q.setFromEuler(this.e.set(0.03 * Math.sin(k.a * 3), yaw, bank, 'YXZ'));
      this.mesh.setMatrixAt(i, this.m4.compose(this.p.set(x, y, z), this.q, this.s.setScalar(k.sc * 1.35)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** a black kite in a soaring glide: long angled wings with fingered tips, a forked tail (forward +z) */
function kiteGeometry() {
  const P = [], Cc = [], I = [];
  const dark = new THREE.Color('#201812'), pale = new THREE.Color('#5a4535'), body = new THREE.Color('#2a1f17');
  const tri = (a, b, c, col) => { const n = P.length / 3; P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) Cc.push(col.r, col.g, col.b); I.push(n, n + 1, n + 2); };
  for (const s of [-1, 1]) {
    const sh = [0.03 * s, 0.01, 0.06], el = [0.32 * s, 0.05, 0.1], wr = [0.5 * s, 0.07, 0.06], tip = [0.78 * s, 0.05, -0.12];
    const te1 = [0.05 * s, 0.01, -0.14], te2 = [0.34 * s, 0.04, -0.16], te3 = [0.5 * s, 0.06, -0.15];
    tri(sh, el, te2, dark); tri(sh, te2, te1, dark);
    tri(el, wr, te3, pale); tri(el, te3, te2, dark);
    tri(wr, tip, te3, dark);
    // tail half
    tri([0, 0, -0.16], [0.07 * s, 0, -0.42], [0.025 * s, 0, -0.38], body);
    tri([0, 0, -0.16], [0.04 * s, 0, -0.18], [0.07 * s, 0, -0.42], body);
  }
  // body
  tri([0, 0.03, 0.2], [0.035, 0, 0.0], [-0.035, 0, 0.0], body);
  tri([0.035, 0, 0.0], [0, 0.02, -0.2], [-0.035, 0, 0.0], body);
  tri([0, -0.03, 0.15], [-0.035, 0, 0.0], [0.035, 0, 0.0], body);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
