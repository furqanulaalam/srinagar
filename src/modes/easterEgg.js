import * as THREE from 'three';
import { CREATOR } from '../data/creator.js';
import { toWorld, dirFromAzAlt } from '../core/geo.js';
import { U } from '../core/uniforms.js';

// The signature in the sky (an easter egg: type the maker's name).
// Lanterns lift off the Dal from all over the lake, rise in loose columns and curve in to their places above
// it: a gold ring, the name, two small badges. The portrait opens inside the ring like an iris, the name and
// the links light up, and the camera flies up from wherever it was to look at them across the lake, with
// Zabarwan behind. Esc (or the button) and the lanterns drift up and away while the camera flies back to
// exactly where it was, and whatever mode was running carries on from that frame.
//
// It's built to stay out of the way: it loads only when triggered, pauses the running mode instead of
// switching modes, takes the keyboard only while it's up, and puts the camera, its field of view, the
// controls and the HUD back exactly as they were.

const BASE = import.meta.env.BASE_URL;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const LAKE = 1581; // the Dal's surface, m

// the stage: metres in the plane of the signature (x right, y up), centred `HEIGHT` above the lake
const RING = { y: 170, r: 230 };
const NAME = { y: -135, px: 200, cap: 104 }; // the name's canvas font size and its cap height in metres
const ICON = { y: -362, r: 58, dx: 150 };
const HEIGHT = 950;
const HALF_H = 560; // (room for the link chips and the back button under the badges)
const FACE_AZ = 230; // the camera looks at it from the south-west: across the Dal towards Zabarwan
const PITCH = 0.11; // the camera sits this far below the stage per metre away: it looks up a little
const T_FORM = 7.2; // s: every lantern has found its place by now
const FOV = 50;

export class SkySignature {
  constructor(app, uiRoot) {
    this.app = app;
    this.uiRoot = uiRoot;
    this.active = false;
    this.focus = new THREE.Vector3();
    this.built = false;
    this._key = (e) => this.onKey(e);
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion();
  }

  // ---------------------------------------------------------------- building (once)
  build() {
    const app = this.app;
    const dal = toWorld(34.1005, 74.852);
    this.center = new THREE.Vector3(dal.x, LAKE + HEIGHT, dal.z);
    this.look = this.center.clone().setY(this.center.y - 45); // aim a little low: the chips and button hang below
    this.focus.set(dal.x, LAKE, dal.z);
    this.faceDir = dirFromAzAlt(FACE_AZ, 0, new THREE.Vector3());
    // the stage faces the camera's eventual position (which, for any distance, lies along the same line)
    this.group = new THREE.Group();
    this.group.position.copy(this.center);
    this.group.lookAt(this._v.copy(this.faceDir).multiplyScalar(1000).add(this.center).setY(this.center.y - PITCH * 1000));
    this.group.updateMatrixWorld(true);
    this.group.renderOrder = 999;

    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif').trim() || 'Georgia, serif';
    const sans = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim() || 'sans-serif';

    // ---- the name and tagline: a crisp plane, plus the pixels the lanterns gather into
    const cw = 1800, ch = 520, nameY = 200;
    const mPerPx = NAME.cap / (NAME.px * 0.7);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${NAME.px}px ${serif}`;
    const nameW = g.measureText(CREATOR.name).width;
    g.fillStyle = '#fff'; g.fillText(CREATOR.name, cw / 2, nameY);
    const namePts = sampleCanvas(g, cw, ch, 3);
    g.clearRect(0, 0, cw, ch);
    g.shadowColor = 'rgba(255, 196, 110, 0.95)'; g.shadowBlur = 34;
    g.fillStyle = '#fff4e0'; g.fillText(CREATOR.name, cw / 2, nameY);
    g.shadowBlur = 14;
    g.font = `italic 400 44px ${serif}`;
    const tagW = g.measureText(CREATOR.tagline).width;
    g.fillStyle = '#f0d49a'; g.fillText(CREATOR.tagline, cw / 2, nameY + 170);
    this.halfW = Math.max(RING.r + 40, (Math.max(nameW, tagW) * mPerPx) / 2 + 40, ICON.dx + ICON.r + 120);
    const nameTex = canvasTexture(cv);
    this.namePlane = texPlane(cw * mPerPx, ch * mPerPx, nameTex);
    this.namePlane.position.set(0, NAME.y - (ch / 2 - nameY) * mPerPx, 0);
    this.group.add(this.namePlane);

    // ---- the portrait: a monogram until (and unless) the photo loads
    this.portrait = portraitPlane(RING.r * 2 / 0.885, monogram(CREATOR.name, serif));
    this.portrait.position.set(0, RING.y, 0);
    this.group.add(this.portrait);
    new THREE.TextureLoader().load(BASE + CREATOR.photo, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const { width: w, height: h } = tex.image;
      const u = this.portrait.material.uniforms;
      // a square crop round the face: centre x/y (y measured down from the top) and zoom, from CREATOR.photoCrop
      const c = CREATOR.photoCrop || {}, m = Math.min(w, h) / Math.max(1, c.zoom || 1);
      const sx = Math.min(1, m / w), sy = Math.min(1, m / h);
      const ox = Math.min(1 - sx, Math.max(0, (c.x ?? 0.5) - sx / 2));
      const oy = Math.min(1 - sy, Math.max(0, 1 - (c.y ?? 0.45) - sy / 2)); // (texture v runs bottom-up)
      u.uCrop.value.set(sx, sy, ox, oy);
      u.map.value.dispose();
      u.map.value = tex;
    }, undefined, () => console.info('[signature] no photo at', CREATOR.photo, '— showing the monogram'));

    // ---- the link badges
    this.icons = CREATOR.links.slice(0, 2).map((l, i, all) => {
      const p = texPlane(ICON.r * 2, ICON.r * 2, canvasTexture(badge(l.kind, sans)));
      p.position.set(all.length === 1 ? 0 : (i ? 1 : -1) * ICON.dx, ICON.y, 0);
      this.group.add(p);
      return p;
    });

    // ---- the lanterns
    const N = app.quality?.name === 'low' ? 900 : 1700;
    const pts = []; // [localX, localY, group]
    const nRing = Math.round(N * 0.28), nName = Math.round(N * 0.4), nIcon = Math.round(N * 0.08), nHalo = N - nRing - nName - nIcon * 2;
    for (let i = 0; i < nRing; i++) {
      const a = (i / nRing) * Math.PI * 2 + Math.random() * 0.01;
      const r = RING.r + (Math.random() - 0.5) * 7;
      pts.push([Math.cos(a) * r, RING.y + Math.sin(a) * r, 0]);
    }
    shuffle(namePts);
    for (let i = 0; i < nName; i++) {
      const [px, py] = namePts[i % Math.max(1, namePts.length)] || [cw / 2, nameY];
      pts.push([(px - cw / 2) * mPerPx, NAME.y - (py - nameY) * mPerPx, 1]);
    }
    for (const [j, ic] of this.icons.entries()) {
      for (let i = 0; i < nIcon; i++) {
        const a = (i / nIcon) * Math.PI * 2;
        const r = ICON.r + 9 + (Math.random() - 0.5) * 4;
        pts.push([ic.position.x + Math.cos(a) * r, ic.position.y + Math.sin(a) * r, 2 + j]);
      }
    }
    for (let i = 0; i < nHalo; i++) {
      // a loose scatter of sparks round the whole signature, thickest near the ring
      const a = Math.random() * Math.PI * 2, r = RING.r * (1.15 + Math.pow(Math.random(), 1.6) * 1.4);
      pts.push([Math.cos(a) * r * 1.25, RING.y - 120 + Math.sin(a) * r, 4]);
    }
    const COL = [[1.0, 0.7, 0.3], [1.0, 0.86, 0.66], ...CREATOR.links.slice(0, 2).map((l) => (l.kind === 'linkedin' ? [0.3, 0.6, 1.0] : [0.92, 0.94, 1.0])), [1.0, 0.62, 0.28]];
    while (COL.length < 5) COL.splice(COL.length - 1, 0, [1, 1, 1]);
    const SIZE = [7, 5.5, 5, 5, 4];
    const DELAY = [[0.4, 1.4], [1.0, 1.6], [1.9, 1.0], [1.9, 1.0], [0.6, 2.6]];
    const start = new Float32Array(pts.length * 3), target = new Float32Array(pts.length * 3);
    const meta = new Float32Array(pts.length * 4), color = new Float32Array(pts.length * 3);
    const T = app.terrain;
    for (const [i, [x, y, k]] of pts.entries()) {
      this._v.set(x, y, 0).applyMatrix4(this.group.matrixWorld);
      target.set([this._v.x, this._v.y, this._v.z], i * 3);
      // from the water all round the point below the stage (or a roof or a garden, where that's land)
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 750;
      const sx = this.center.x + Math.cos(a) * r, sz = this.center.z + Math.sin(a) * r;
      let gy = LAKE;
      try { gy = Math.max(LAKE, T.heightAt(sx, sz)); } catch { /* keep the lake level */ }
      start.set([sx, gy + 3, sz], i * 3);
      const [d0, dr] = DELAY[k];
      meta.set([d0 + Math.random() * dr, 3.0 + Math.random() * 1.2, Math.random(), SIZE[k]], i * 4);
      color.set(COL[k], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(target, 3));
    geo.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    const pm = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uTime: { value: 0 }, uPx: { value: 500 }, uOut: { value: 0 }, uGain: { value: 1 }, uCenter: { value: this.center } },
      vertexShader: LANTERN_VS, fragmentShader: LANTERN_FS,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.points = new THREE.Points(geo, pm);
    this.points.frustumCulled = false;
    this.points.renderOrder = 998;
    const db = new THREE.Vector2();
    // point sizes are in metres: scale them to whatever is being drawn into (the frame, or the lake's reflection)
    this.points.onBeforeRender = (renderer, scene, camera) => {
      const rt = renderer.getRenderTarget();
      const h = rt ? rt.height : renderer.getDrawingBufferSize(db).y;
      pm.uniforms.uPx.value = h * 0.5 * camera.projectionMatrix.elements[5];
      pm.uniformsNeedUpdate = true;
    };

    this.buildOverlay();
    this.built = true;
  }

  buildOverlay() {
    const links = CREATOR.links.slice(0, 2);
    const el = document.createElement('div');
    el.className = 'sky-sig';
    el.innerHTML = `
      <div class="ss-top">✦ you found the signature in the sky ✦</div>
      ${links[0] ? `<a class="ss-hit ss-portrait" target="_blank" rel="noopener" href="${links[0].url}" aria-label="${esc(CREATOR.name)} on ${esc(links[0].label)}"></a>` : ''}
      ${links.map((l) => `<a class="ss-hit ss-icon" target="_blank" rel="noopener" href="${l.url}" aria-label="${esc(CREATOR.name)} on ${esc(l.label)}"><span class="ss-chip">${esc(l.label)}<small>${esc(l.handle)}</small> ↗</span></a>`).join('')}
      <div class="ss-bar"><button type="button" class="ss-back">← Back to Srinagar</button><kbd>Esc</kbd></div>`;
    el.querySelector('.ss-back').onclick = () => this.close();
    document.body.append(el);
    this.overlay = el;
    this.hitPortrait = el.querySelector('.ss-portrait');
    this.hitIcons = [...el.querySelectorAll('.ss-icon')];
  }

  // ---------------------------------------------------------------- running
  start() {
    if (this.active) return;
    if (!this.built) this.build();
    const { camera, controls, scene } = this.app;
    this.saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), up: camera.up.clone(), fov: camera.fov, controls: controls.enabled };
    controls.enabled = false;
    if (document.pointerLockElement) document.exitPointerLock?.();

    // close enough that the whole signature fills the frame, on any screen shape
    const tanH = Math.tan((FOV * Math.PI) / 360);
    const D = Math.max(HALF_H / tanH, this.halfW / (tanH * Math.max(0.3, camera.aspect))) * 1.12;
    const to = this.faceDir.clone().multiplyScalar(D).add(this.center);
    to.y = this.center.y - PITCH * D;
    try { to.y = Math.max(to.y, this.app.terrain.heightAt(to.x, to.z) + 80); } catch { /* fine as it is */ }
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const dist = camera.position.distanceTo(to);
    this.fly = {
      from: camera.position.clone(), fromLook: fwd.multiplyScalar(800).add(camera.position), fromQ: camera.quaternion.clone(), fromFov: camera.fov,
      to, dur: Math.min(6.5, 3.2 + dist / 7000), arc: Math.min(1400, dist * 0.22),
    };
    this.t = 0; this.time = 0; this.phase = 'in'; this.chimed = false; this.shown = false;
    const u = this.points.material.uniforms;
    u.uT.value = 0; u.uOut.value = 0;
    this.setLayers(0, 0, 0);
    scene.add(this.group); scene.add(this.points);
    this.uiRoot?.classList.add('egg-off');
    this.overlay.classList.remove('show');
    window.addEventListener('keydown', this._key, true);
    try { this.app.audio?.whoosh?.(0.8); } catch { /* sound is optional */ }
    this.active = true;
  }

  close() {
    if (!this.active || this.phase !== 'in') return;
    const cam = this.app.camera;
    this.phase = 'out';
    this.t2 = 0;
    const dist = cam.position.distanceTo(this.saved.pos);
    this.ret = { from: cam.position.clone(), fromQ: cam.quaternion.clone(), fromFov: cam.fov, dur: Math.min(5, 2.8 + dist / 8000), arc: Math.min(900, dist * 0.18) };
    this.fadeFrom = { reveal: this.reveal ?? 0, name: this.nameA ?? 0, icon: this.iconA ?? 0 };
    this.overlay.classList.remove('show');
    try { this.app.audio?.whoosh?.(0.5); } catch { /* sound is optional */ }
  }

  finish() {
    const { camera, controls, scene } = this.app, s = this.saved;
    camera.position.copy(s.pos); camera.quaternion.copy(s.quat); camera.up.copy(s.up);
    camera.fov = s.fov; camera.updateProjectionMatrix();
    controls.enabled = s.controls;
    scene.remove(this.group); scene.remove(this.points);
    this.uiRoot?.classList.remove('egg-off');
    this.overlay.classList.remove('show');
    window.removeEventListener('keydown', this._key, true);
    this.active = false;
  }

  /** while it's up it has the keyboard to itself, so nothing underneath (mode keys, the eagle) reacts */
  onKey(e) {
    if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); this.close(); }
    e.stopImmediatePropagation();
  }

  setLayers(reveal, name, icon) {
    this.reveal = reveal; this.nameA = name; this.iconA = icon;
    this.portrait.material.uniforms.uReveal.value = reveal;
    this.namePlane.material.uniforms.uOpacity.value = name;
    for (const [i, p] of this.icons.entries()) {
      const k = clamp01(icon * 1.25 - i * 0.25); // the second badge a beat after the first
      p.material.uniforms.uOpacity.value = k;
      p.scale.setScalar(Math.max(0.001, k * (1 + 0.18 * Math.sin(k * Math.PI))));
    }
  }

  update(dt) {
    const cam = this.app.camera;
    this.t += dt; this.time += dt;
    const exposure = Math.max(0.05, this.app.renderer.toneMappingExposure || 1);
    const night = U.uNight?.value ?? 0;
    // the lanterns glow; the portrait and badges simply show, at the same brightness whatever the light
    const pu = this.points.material.uniforms;
    pu.uT.value = this.t; pu.uTime.value = this.time;
    pu.uGain.value = (1.1 + 0.6 * night) / exposure;
    this.portrait.material.uniforms.uGain.value = 0.95 / exposure;
    this.portrait.material.uniforms.uGlow.value = (1.3 + 0.2 * night) / exposure; // (bloom does the rest at night)
    this.namePlane.material.uniforms.uGain.value = (1.1 - 0.2 * night) / exposure;
    for (const p of this.icons) p.material.uniforms.uGain.value = 1.0 / exposure;

    if (this.phase === 'in') {
      const f = this.fly, k = Math.min(1, this.t / f.dur), e = ease(k);
      const pos = this._v.lerpVectors(f.from, f.to, e);
      pos.y += Math.sin(e * Math.PI) * f.arc;
      // once there, hover: a slow drift, eased in so the flight ends without a bump
      const drift = smooth(f.dur, f.dur + 4, this.t);
      pos.x += Math.sin(this.time * 0.11) * 16 * drift;
      pos.y += Math.sin(this.time * 0.17) * 7 * drift;
      cam.position.copy(pos);
      const look = this._v2.lerpVectors(f.fromLook, this.look, ease(Math.min(1, k * 1.15)));
      this._m.lookAt(cam.position, look, THREE.Object3D.DEFAULT_UP);
      this._q.setFromRotationMatrix(this._m);
      cam.quaternion.slerpQuaternions(f.fromQ, this._q, ease(Math.min(1, k * 1.6)));
      cam.fov = f.fromFov + (FOV - f.fromFov) * e;
      cam.updateProjectionMatrix();

      this.setLayers(smooth(T_FORM - 0.4, T_FORM + 1.4, this.t), smooth(T_FORM + 0.4, T_FORM + 1.8, this.t), smooth(T_FORM + 1.0, T_FORM + 2.2, this.t));
      if (!this.chimed && this.t > T_FORM) { this.chimed = true; try { this.app.audio?.chime?.('win'); } catch { /* optional */ } }
      if (!this.shown && this.t > T_FORM + 1.6) { this.shown = true; this.overlay.classList.add('show'); }
      if (this.shown) this.placeOverlay();
      return;
    }

    // the farewell: the lanterns drift up and away while the camera flies home
    this.t2 += dt;
    const r = this.ret, k = Math.min(1, this.t2 / r.dur), e = ease(k);
    pu.uOut.value = smooth(0, 2.4, this.t2);
    const fade = 1 - smooth(0, 0.9, this.t2);
    this.setLayers(this.fadeFrom.reveal * fade, this.fadeFrom.name * fade, this.fadeFrom.icon * fade);
    cam.position.lerpVectors(r.from, this.saved.pos, e);
    cam.position.y += Math.sin(e * Math.PI) * r.arc;
    cam.quaternion.slerpQuaternions(r.fromQ, this.saved.quat, e);
    cam.fov = r.fromFov + (this.saved.fov - r.fromFov) * e;
    cam.updateProjectionMatrix();
    if (k >= 1 && this.t2 >= 2.4) this.finish();
  }

  /** keep the clickable spots over the portrait and badges as the camera drifts */
  placeOverlay() {
    const cam = this.app.camera, W = window.innerWidth, H = window.innerHeight;
    cam.updateMatrixWorld();
    const place = (el, obj, radius) => {
      if (!el) return;
      const c = this._v.set(0, 0, 0).applyMatrix4(obj.matrixWorld);
      const edge = this._v2.set(radius, 0, 0).applyMatrix4(obj.matrixWorld);
      c.project(cam); edge.project(cam);
      if (c.z > 1) { el.style.display = 'none'; return; }
      const x = (c.x * 0.5 + 0.5) * W, y = (-c.y * 0.5 + 0.5) * H;
      const d = 2 * Math.hypot((edge.x - c.x) * 0.5 * W, (edge.y - c.y) * 0.5 * H);
      el.style.display = '';
      el.style.width = el.style.height = `${d.toFixed(1)}px`;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    place(this.hitPortrait, this.portrait, RING.r / this.portrait.scale.x);
    this.hitIcons.forEach((el, i) => this.icons[i] && place(el, this.icons[i], (ICON.r + 6) / Math.max(0.001, this.icons[i].scale.x)));
  }
}

// ---------------------------------------------------------------- shaders
const LANTERN_VS = /* glsl */ `
  attribute vec3 aStart; attribute vec4 aMeta; attribute vec3 aColor;  // aMeta: delay, duration, seed, size (m)
  uniform float uT, uTime, uPx, uOut; uniform vec3 uCenter;
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec3 target = position;
    float k = clamp((uT - aMeta.x) / aMeta.y, 0.0, 1.0);
    float e = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0;
    // straight up off the water, then curving in to its place
    vec3 c1 = vec3(aStart.x, mix(aStart.y, target.y, 0.75), aStart.z);
    vec3 p = mix(mix(aStart, c1, e), mix(c1, target, e), e);
    float s = aMeta.z * 6.2832;
    p += vec3(sin(uTime * 0.9 + s * 3.0), 0.0, cos(uTime * 0.8 + s * 5.0)) * 22.0 * (1.0 - e) * smoothstep(0.0, 0.15, k);
    p += vec3(sin(uTime * 1.7 + s * 7.0), cos(uTime * 1.3 + s * 11.0), 0.0) * 1.6 * e;  // placed, they shimmer
    // farewell: up and outwards, each at its own pace
    float o = uOut * uOut;
    vec3 away = normalize(target - uCenter + vec3(0.0, 0.001, 0.0));
    p += (away * 170.0 + vec3(0.0, 430.0, 0.0) * (0.6 + aMeta.z)) * o;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float flick = mix(0.72 + 0.28 * sin(uTime * 11.0 + s * 40.0), 0.84 + 0.16 * sin(uTime * 2.4 + s * 20.0), e);
    vAlpha = smoothstep(0.0, 0.05, k) * flick * (1.0 - smoothstep(0.25, 1.0, uOut));
    vColor = mix(vec3(1.0, 0.48, 0.16), aColor, e);  // a candle's orange on the way up, its own colour once placed
    gl_PointSize = vAlpha < 0.001 ? 0.0 : clamp(mix(10.0, aMeta.w, e) * uPx / max(1.0, -mv.z), 1.0, 48.0);
  }`;
const LANTERN_FS = /* glsl */ `
  uniform float uGain; varying vec3 vColor; varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float d2 = dot(q, q);
    if (d2 > 1.0) discard;
    float g = exp(-d2 * 5.0) * 0.7 + smoothstep(0.12, 0.0, d2) * 1.3;
    gl_FragColor = vec4(vColor * g * vAlpha * uGain, 1.0);
  }`;
const PLANE_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// textured, premultiplied (blended One / OneMinusSrcAlpha)
const TEX_FS = /* glsl */ `
  uniform sampler2D map; uniform float uOpacity, uGain; varying vec2 vUv;
  void main() { vec4 t = texture2D(map, vUv); float a = t.a * uOpacity; gl_FragColor = vec4(t.rgb * uGain * a, a); }`;
// the portrait: a disc that opens from the centre like an iris, inside a glowing gold ring
const PORTRAIT_FS = /* glsl */ `
  uniform sampler2D map; uniform vec4 uCrop; uniform float uReveal, uGain, uGlow; varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    float iris = uReveal * 1.3;
    float open = smoothstep(iris, iris - 0.12, r);
    float disc = smoothstep(0.85, 0.835, r) * open;
    vec3 img = texture2D(map, vUv * uCrop.xy + uCrop.zw).rgb;
    float ring = smoothstep(0.03, 0.0, abs(r - 0.885)) * smoothstep(0.0, 0.5, uReveal);
    float halo = exp(-pow(max(r - 0.885, 0.0) * 12.0, 2.0)) * step(0.885, r) * uReveal;
    vec3 glow = vec3(1.0, 0.74, 0.36) * (ring * 1.6 + halo * 0.45) * uGlow;
    gl_FragColor = vec4(img * uGain * disc + glow, disc);
  }`;

function premulMaterial(frag, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: PLANE_VS, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
}
function texPlane(w, h, tex) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), premulMaterial(TEX_FS, { map: { value: tex }, uOpacity: { value: 0 }, uGain: { value: 1 } }));
  m.renderOrder = 1000; m.frustumCulled = false;
  return m;
}
function portraitPlane(size, tex) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), premulMaterial(PORTRAIT_FS, {
    map: { value: tex }, uCrop: { value: new THREE.Vector4(1, 1, 0, 0) }, uReveal: { value: 0 }, uGain: { value: 1 }, uGlow: { value: 1 },
  }));
  m.renderOrder = 999; m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- canvas art
function canvasTexture(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function sampleCanvas(g, w, h, step) {
  const d = g.getImageData(0, 0, w, h).data, out = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (d[(y * w + x) * 4 + 3] > 140) out.push([x, y]);
  return out;
}
function monogram(name, serif) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g = cv.getContext('2d');
  const bg = g.createRadialGradient(256, 200, 20, 256, 256, 300);
  bg.addColorStop(0, '#34497e'); bg.addColorStop(1, '#0b1124');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#e8c77a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `500 300px ${serif}`;
  g.fillText((name || '?')[0].toUpperCase(), 256, 276);
  return canvasTexture(cv);
}
function badge(kind, sans) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2);
  g.fillStyle = kind === 'linkedin' ? '#0a66c2' : '#0f1115'; g.fill();
  g.lineWidth = 5; g.strokeStyle = 'rgba(255, 255, 255, 0.85)'; g.stroke();
  g.fillStyle = '#fff';
  if (kind === 'linkedin') {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 128px ${sans}`;
    g.fillText('in', S / 2 + 2, S / 2 + 6);
  } else {
    // an X: one heavy stroke and one light, as in the mark
    g.save(); g.translate(S / 2, S / 2);
    g.lineCap = 'butt'; g.strokeStyle = '#fff';
    g.lineWidth = 26; g.beginPath(); g.moveTo(-52, -62); g.lineTo(52, 62); g.stroke();
    g.lineWidth = 11; g.beginPath(); g.moveTo(54, -62); g.lineTo(-54, 62); g.stroke();
    g.restore();
  }
  return cv;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
