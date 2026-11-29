import * as THREE from 'three';
import { buildPair } from './selfieFigures.js';
import { SELFIE_SPOT } from '../world/landmarks/mughal.js';
import { CREATOR } from '../data/creator.js';

// The selfie in Nishat Bagh (an easter egg).
// On the lawn of the zenana garden, under a chinar with the Zabarwan behind, the maker and his mum stand
// heads together while he holds the phone out for a selfie: he in a checked shirt, jeans and round metal
// glasses; she in a mint-green Kashmiri kurta pyjama with gold borders and
// a mint dupatta over her head and shoulders. Click them and a tag says who they are and when it was; the camera
// flies down to stand in front of them, and while you're looking at them you can zoom right in.
// The spot is NISHAT.selfie in src/world/landmarks/mughal.js.

const TAG = `<b>${esc(CREATOR.name)}</b> and his mum taking a selfie<small>Nishat Bagh · 1 October 2023</small>`;
const DRAWN = 900; // m: the pair is drawn only this close (they're 1.7 m tall)
const SHOW_FOR = 12; // s the tag stays up
const PIN_SEEN = 2500; // m: the badge marking them shows this close

/** null if the garden (and so the spot) didn't build */
export function installNishatSelfie(app, uiRoot) {
  return SELFIE_SPOT.pos ? new NishatSelfie(app, uiRoot) : null;
}

class NishatSelfie {
  constructor(app, uiRoot) {
    this.app = app;
    this.spot = SELFIE_SPOT.pos.clone();
    const face = SELFIE_SPOT.uphill.clone().negate(); // they face down the garden, the phone between them and the lake
    this.faceAz = Math.atan2(face.x, face.z);
    this.group = buildPair();
    this.group.position.copy(this.spot);
    this.group.rotation.y = this.faceAz;
    this.group.updateMatrixWorld(true);
    app.scene.add(this.group);
    app.reflectionHide?.push(this.group);

    this.top = this.group.localToWorld(new THREE.Vector3(0, 1.95, 0));
    this.mid = this.group.localToWorld(new THREE.Vector3(0, 0.9, 0));
    this.bottom = this.spot.clone();
    this.tag = document.createElement('div');
    this.tag.className = 'selfie-tag';
    this.tag.innerHTML = `🤳 ${TAG}`;
    (uiRoot || document.body).append(this.tag);
    // a small badge floating over them, so there's something to find: click it to go and see
    this.pin = document.createElement('button');
    this.pin.type = 'button';
    this.pin.className = 'selfie-pin';
    this.pin.title = 'Someone is taking a selfie here';
    this.pin.setAttribute('aria-label', 'Someone is taking a selfie in Nishat Bagh');
    this.pin.innerHTML = '<span>🤳</span>';
    this.pin.onclick = (e) => { e.stopPropagation(); this.reveal(); this.pin.blur(); };
    (uiRoot || document.body).append(this.pin);
    this.pinOn = false;
    this.tagT = 0;
    this.hit = { on: false, ax: 0, ay: 0, bx: 0, by: 0, r: 0 };
    this._v = new THREE.Vector3();
    this.head = this.group.localToWorld(new THREE.Vector3(0, 1.58, 0.05));
    this.front = face;
    this.side = new THREE.Vector3().crossVectors(face, THREE.Object3D.DEFAULT_UP).normalize();
    this.minDistance = app.controls.minDistance; this.near = app.camera.near; // the city's own, put back after
    this.close = false;
    this.listen();
  }

  /** a click (not a drag) on them, or right by them on screen, names them; hovering shows a pointer */
  listen() {
    const el = this.app.renderer.domElement;
    let down = null, hover = false;
    const over = (e) => {
      const h = this.hit;
      if (!h.on || document.pointerLockElement || this.app.egg?.active) return false;
      // distance from the pointer to the segment feet → head on screen
      const dx = h.bx - h.ax, dy = h.by - h.ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((e.clientX - h.ax) * dx + (e.clientY - h.ay) * dy) / L2));
      return Math.hypot(e.clientX - (h.ax + dx * t), e.clientY - (h.ay + dy * t)) < Math.max(16, h.r);
    };
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    el.addEventListener('pointerup', (e) => {
      if (!down) return;
      const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 600;
      down = null;
      if (!tap) return;
      if (over(e)) this.reveal();
      else if (this.tagT > 0) this.tagT = Math.min(this.tagT, 0.01); // a click elsewhere puts the tag away
    });
    el.addEventListener('pointermove', (e) => {
      const h = e.pointerType === 'mouse' && over(e);
      if (h !== hover) { hover = h; el.style.cursor = h ? 'pointer' : ''; }
    });
  }

  reveal() {
    const app = this.app;
    if (app.egg?.active) return;
    if (app.mode?.name !== 'explore' && app.setMode) app.setMode('explore'); // (from the eagle, the shikara or the tour)
    const ex = app.mode?.name === 'explore' ? app.mode : null;
    // fly down to stand a few steps in front of them, a little to one side, looking at their faces (in Explore)
    if (ex && app.camera.position.distanceTo(this.head) > 4) {
      const to = this.head.clone().addScaledVector(this.front, 2.8).addScaledVector(this.side, -0.5);
      to.y = this.spot.y + 1.85;
      const from = app.camera.position.clone();
      ex.fly = { from, fromT: app.controls.target.clone(), to, toT: this.head.clone(), t: 0, dur: Math.min(4, 2.2 + from.distanceTo(to) / 3000), arc: Math.min(400, from.distanceTo(to) * 0.2) };
      this.setClose(true);
    }
    this.tagT = SHOW_FOR;
    try { app.audio?.chime?.('pick'); } catch { /* sound is optional */ }
  }

  /** near them, let the orbit come right up to their faces: a shorter minimum distance and a nearer near plane */
  setClose(on) {
    if (on === this.close) return;
    this.close = on;
    const { controls, camera } = this.app;
    controls.minDistance = on ? 0.5 : this.minDistance;
    camera.near = on ? 0.05 : this.near;
    camera.updateProjectionMatrix();
  }

  /** every frame (from the HUD) */
  tick(dt) {
    const app = this.app, cam = app.camera, h = this.hit;
    const d = cam.position.distanceTo(this.mid);
    // close-up while the orbit is centred on them (and the camera hasn't wandered off), in Explore only
    const centred = app.controls.target.distanceTo(this.mid) < 6 || app.mode?.fly?.toT?.distanceTo(this.head) < 0.1;
    this.setClose(app.mode?.name === 'explore' && !app.egg?.active && centred && d < 120);
    this.group.visible = d < DRAWN;
    h.on = false;
    this.tagT = Math.max(0, this.tagT - dt);
    const showTag = this.tagT > 0 && !app.egg?.active;

    const W = window.innerWidth, H = window.innerHeight;
    const toScreen = (p) => {
      this._v.copy(p).applyMatrix4(cam.matrixWorldInverse);
      if (this._v.z > -0.5) return null;
      this._v.applyMatrix4(cam.projectionMatrix);
      return [(this._v.x * 0.5 + 0.5) * W, (-this._v.y * 0.5 + 0.5) * H, this._v.x, this._v.y];
    };
    // the badge: over their heads, smaller and fainter further off, out of the way once they've been found
    const b0 = toScreen(this.top);
    const pin = !app.egg?.active && !showTag && d > 5 && d < PIN_SEEN && b0 && Math.abs(b0[2]) < 1.05 && Math.abs(b0[3]) < 1.05;
    if (pin !== this.pinOn) { this.pinOn = pin; this.pin.classList.toggle('on', pin); }
    if (pin) {
      const k = 1 - 0.35 * Math.min(1, d / PIN_SEEN);
      this.pin.style.transform = `translate3d(${b0[0].toFixed(1)}px, ${b0[1].toFixed(1)}px, 0) translate(-50%, -100%) translateY(-12px) scale(${k.toFixed(3)})`;
    }
    if (!this.group.visible) { this.tag.classList.toggle('on', false); return; }

    const a = toScreen(this.bottom), b = b0;
    if (!a || !b) { this.tag.classList.toggle('on', false); return; }
    Object.assign(h, { ax: a[0], ay: a[1], bx: b[0], by: b[1], r: Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.35, on: Math.abs(b[2]) < 1.1 && b[3] < 1.1 && a[3] < 1.1 && Math.abs(a[2]) < 1.5 });

    this.tag.classList.toggle('on', showTag && h.on);
    if (showTag) this.tag.style.transform = `translate3d(${b[0].toFixed(1)}px, ${b[1].toFixed(1)}px, 0) translate(-50%, -100%) translateY(-10px)`;
  }
}

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
