// Row your own shikara across the Dal. Collect floating lanterns, deliver kahwa to houseboats,
// race the Char Chinar loop, and discover photo spots. Wind really pushes you around.
//
// The hull is a set of points along the boat's outline, tested every substep against the water's nav
// (world/waterNav.js: land, shallows, and everything static standing in the lake). A hull that touches
// something is pushed back out along the obstacle's normal and keeps the part of its velocity that runs
// along it, so the boat glances off and slides along walls and houseboats instead of passing through them
// or sticking. Other shikaras are capsules that shove back.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from '../world/materials.js';
import { toWorld, mulberry32 } from '../core/geo.js';
import { capsuleContact } from '../world/waterNav.js';
import { shikaraGeometries, shikaraMaterials, strokePose, oarMatrix, manMatrix, sheerY } from '../world/shikaraModel.js';

const LS = 'srinagar-sim-shikara-v1';
const LANTERNS = 28;
const PHOTO_SPOTS = [
  { name: 'Hazratbal across the water', lat: 34.1255, lon: 74.8462 },
  { name: 'Char Chinar at golden hour', lat: 34.1045, lon: 74.8640 },
  { name: 'Nehru Park reflections', lat: 34.0893, lon: 74.8505 },
  { name: 'Shankaracharya from Gagribal', lat: 34.0884, lon: 74.8422 }, // the water off the Boulevard (34.0845 was on the hillside)
  { name: 'Nishat steps meet the lake', lat: 34.1225, lon: 74.8745 },
  { name: 'The floating market', market: true }, // wherever the dawn market gathers (boats.js)
  { name: 'Letters from the floating post office', lat: 34.0895, lon: 74.8442 },
];
/** the hull outline in the boat's frame: [along the heading, to its left], metres */
const HULL = [[4.1, 0], [3.3, 0.3], [3.3, -0.3], [2, 0.58], [2, -0.58], [0, 0.68], [0, -0.68], [-2, 0.58], [-2, -0.58], [-3.3, 0.3], [-3.3, -0.3], [-4.1, 0]];
const HALF = 3.6; // the hull as a capsule: half its straight length, plus a radius of 0.7
export const BOOST_MAX = 5; // speed boost: ×1 … ×5 how fast the boat covers the water

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapPi = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

function loadState() {
  const def = { score: 0, best: null, photos: [], deliveries: 0, lanterns: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(LS) || 'null');
    if (!s || typeof s !== 'object') return def;
    return { ...def, ...s, photos: Array.isArray(s.photos) ? s.photos : [], score: Number.isFinite(s.score) ? s.score : 0, best: Number.isFinite(s.best) ? s.best : null };
  } catch { return def; }
}

export class ShikaraGame {
  constructor(app) {
    this.app = app;
    this.name = 'shikara';
    this.keys = new Set();
    this.focus = new THREE.Vector3();
    this.state = loadState();
    this.boat = this.buildBoat();
    this.boat.visible = false;
    app.scene.add(this.boat);
    this.markers = new THREE.Group();
    app.scene.add(this.markers);
    this.lanterns = [];
    this.gates = [];
    this.trial = null;
    this.quest = null;
    this.nextQuestAt = 0;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camDist = 16;
    this.camYaw = 0; // drag to look around; eases back behind the boat
    this.shake = 0;
    this.lastStroke = -9; this.flow = 1; this.t = 0;
    this.vel = new THREE.Vector2(); // world-space velocity (x, z)
    this.yawRate = 0;
    this.lastBump = -9;
    // speed boost (B): scales how far the boat travels, not its physics, so it rows, bumps and glances as ever
    this.boost = 1; this.boostK = 1;
    this._n = new THREE.Vector2();
    this._c = {};
    this._kd = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
      if (!this.keys.has(e.code)) this.onPress(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    this._ku = (e) => this.keys.delete(e.code);
    this._blur = () => this.keys.clear(); // a key released while the window was away must not stay held
    let drag = null;
    this._pd = (e) => { if (e.button === 0 || e.pointerType !== 'mouse') drag = { x: e.clientX, id: e.pointerId }; };
    this._pm = (e) => { if (drag && e.pointerId === drag.id) { this.camYaw = clamp(this.camYaw - (e.clientX - drag.x) * 0.004, -Math.PI, Math.PI); drag.x = e.clientX; this.dragging = true; } };
    this._pu = (e) => { if (drag && e.pointerId === drag.id) { drag = null; this.dragging = false; } };
  }

  buildBoat() {
    // the same boat as the Dal's others, in your own colours: crimson canopy, gold curtains, "Dil Bahar"
    const geo = shikaraGeometries().near, mats = shikaraMaterials({ fabric: '#8e1b2c', drapes: '#d6ab55' });
    const grp = new THREE.Group();
    for (const k of ['wood', 'fabric', 'drapes', 'seat', 'trim', 'plate', 'man']) {
      const g = geo[k].clone();
      if (k === 'seat' || k === 'plate') g.setAttribute('aVar', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); // row 0
      const mesh = new THREE.Mesh(g, mats[k]);
      if (k === 'man') this.man = mesh;
      grp.add(mesh);
    }
    this.paddle = new THREE.Mesh(geo.oar, mats.oar);
    this.paddle.matrixAutoUpdate = false;
    this.man.matrixAutoUpdate = false;
    grp.add(this.paddle);
    // kahwa samovar (visible when carrying an order)
    this.samovar = new THREE.Mesh(BufferGeometryUtils.mergeGeometries([new THREE.CylinderGeometry(0.18, 0.22, 0.45, 10).translate(0, 0.25, 0), new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.55, 0)]), mat({ color: '#c58b3a', metalness: 0.9, roughness: 0.3 }));
    this.samovar.position.set(1.0, 0.25, 0.15); // on the mattress, at the passengers' feet
    this.samovar.visible = false;
    grp.add(this.samovar);
    // a hurricane lamp by the boatman at the stern (where the chase camera can see it), lit after dark so you
    // can find your own boat
    this.lampMat = mat({ color: '#ffd28a', emissive: '#ffb347', emissiveIntensity: 0, roughness: 0.5 });
    const lamp = new THREE.Mesh(BufferGeometryUtils.mergeGeometries([
      new THREE.CylinderGeometry(0.075, 0.085, 0.2, 10).translate(0, 0.13, 0), // the glass
      new THREE.CylinderGeometry(0.095, 0.1, 0.03, 10).translate(0, 0.015, 0),
      new THREE.ConeGeometry(0.08, 0.06, 10).translate(0, 0.26, 0),
      new THREE.TorusGeometry(0.06, 0.008, 4, 12, Math.PI).translate(0, 0.3, 0),
    ]), this.lampMat);
    lamp.position.set(-3.55, sheerY(-3.55) - 0.01, -0.2); // on the stern deck, beside the boatman
    grp.add(lamp);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return grp;
  }

  get nav() { return this.app.waterNav || null; }

  enter() {
    const app = this.app;
    window.addEventListener('keydown', this._kd); window.addEventListener('keyup', this._ku); window.addEventListener('blur', this._blur);
    const el = app.renderer.domElement;
    el.addEventListener('pointerdown', this._pd); window.addEventListener('pointermove', this._pm); window.addEventListener('pointerup', this._pu); window.addEventListener('pointercancel', this._pu);
    if (this.nav && !this.nav.reach) {
      const s = toWorld(34.0905, 74.8555);
      this.nav.computeReach(s.x, s.z);
    }
    if (!this.pos) {
      const start = toWorld(34.0905, 74.8555); // open water off Nehru Park
      this.pos = new THREE.Vector3(start.x, 0, start.z);
      this.heading = -Math.PI / 3;
      this.placeClear(this.pos, 18);
    }
    this.vel.set(0, 0); this.yawRate = 0; this.speedShown = 0;
    this.boostK = 1; // a chosen boost carries over between visits, eased back in
    this.boat.visible = true;
    this.markers.visible = true;
    this.snapPhotoSpots();
    if (!this.lanterns.length) this.spawnLanterns(LANTERNS);
    if (!this.quest) this.newQuest();
    this.snapCamera();
    const ice = app.U.uIce.value;
    const keys = app.touch ? 'Stick up to row, sideways to steer, down to back water · ☕ kahwa · ⏱ time trial · tap Boost for speed' : null;
    app.ui?.toast(ice > 0.3 ? `🛶 ❄️ Ice on the Dal: heavy going today. ${keys || 'W row · A/D steer · S back · E kahwa · T time trial · B speed boost'}` : `🛶 Your shikara awaits. ${keys || 'W row · A/D steer · S back water · E kahwa · T time trial · B speed boost'} · find the lanterns!`, 5000);
  }
  exit() {
    window.removeEventListener('keydown', this._kd); window.removeEventListener('keyup', this._ku); window.removeEventListener('blur', this._blur);
    const el = this.app.renderer.domElement;
    el.removeEventListener('pointerdown', this._pd); window.removeEventListener('pointermove', this._pm); window.removeEventListener('pointerup', this._pu); window.removeEventListener('pointercancel', this._pu);
    this.keys.clear();
    this.dragging = false;
    this.boat.visible = false;
    this.markers.visible = false;
    this.app.boats.player = null;
    if (this.quest?.vendor) this.quest.vendor.hold = false;
  }
  save() { try { localStorage.setItem(LS, JSON.stringify(this.state)); } catch { /* private mode / quota: keep playing */ } }

  // ---------------------------------------------------------------- collision
  /** a point a hull can't occupy */
  blockedAt(x, z) {
    const nav = this.nav;
    return nav ? nav.blocked(x, z, this.wl) : !this.app.terrain.isWater(x, z);
  }
  /** how many hull points of the pose touch something; fills this._hit with their mean position */
  hullHits(px, pz, h) {
    const c = Math.cos(h), s = Math.sin(h);
    let n = 0, sx = 0, sz = 0;
    for (const [u, w] of HULL) {
      const x = px + c * u - s * w, z = pz + s * u + c * w;
      if (this.blockedAt(x, z)) { n++; sx += x; sz += z; }
    }
    this._hitX = n ? sx / n : px; this._hitZ = n ? sz / n : pz;
    return n;
  }
  /** the normal out of whatever the hull touches at pose (px, pz, h), into this._n; false if none found */
  contactNormal(px, pz, h) {
    const c = Math.cos(h), s = Math.sin(h), nav = this.nav, n = this._n;
    let nx = 0, nz = 0;
    for (const [u, w] of HULL) {
      const x = px + c * u - s * w, z = pz + s * u + c * w;
      if (!this.blockedAt(x, z)) continue;
      if (nav) { nav.normalAt(x, z, n); nx += n.x; nz += n.y; }
      else { nx += px - x; nz += pz - z; } // no nav: push back towards the centre
    }
    const L = Math.hypot(nx, nz);
    if (L < 1e-4) return false;
    n.set(nx / L, nz / L);
    return true;
  }
  /** move p to the nearest spot where the whole hull (at this.heading) is clear */
  placeClear(p, clear = 0) {
    const nav = this.nav;
    if (nav?.reach) {
      const q = nav.nearestReachable(p.x, p.z, 1500, clear);
      if (q) { p.x = q.x; p.z = q.z; }
    }
    this.wl = this.app.boats.waterLevelAt(p.x, p.z);
    for (let r = 0; r < 300; r += 2) for (let a = 0; a < 6.28; a += r ? 2 / r : 7) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      for (let k = 0; k < 4; k++) {
        const h = this.heading + k * Math.PI / 2;
        if (!this.hullHits(x, z, h)) { p.x = x; p.z = z; this.heading = h; return p; }
      }
    }
    return p;
  }

  /** advance the boat one substep, resolving contacts; returns the impact speed (0 if none). k is the speed
   *  boost: it scales the distance moved, while the velocity (and so every bounce and bump) stays unboosted */
  stepBoat(dt, k = 1) {
    const p = this.pos, v = this.vel;
    const h1 = this.heading + this.yawRate * dt;
    const x1 = p.x + v.x * dt * k, z1 = p.z + v.y * dt * k;
    if (!this.hullHits(x1, z1, h1)) { p.x = x1; p.z = z1; this.heading = h1; return 0; }
    // contact: which way is out?
    const hx = this._hitX, hz = this._hitZ;
    if (!this.contactNormal(x1, z1, h1)) {
      // wedged with nothing clear nearby: stay put and kill the motion
      v.multiplyScalar(-0.2); this.yawRate *= -0.3;
      return 0;
    }
    const n = this._n;
    // push the hull back out along the normal (or, failing that, keep the old pose)
    let placed = false;
    for (let d = 0.05; d <= 1.6 && !placed; d += 0.1) {
      for (const h of [h1, this.heading]) {
        if (!this.hullHits(x1 + n.x * d, z1 + n.y * d, h)) { p.x = x1 + n.x * d; p.z = z1 + n.y * d; this.heading = h; placed = true; break; }
      }
    }
    if (!placed && this.hullHits(p.x, p.z, this.heading)) {
      // already overlapping (the world moved under us): ease out along the normal
      p.x += n.x * 0.2; p.z += n.y * 0.2;
    }
    // the velocity: lose what runs into the obstacle (with a little bounce), keep most of what runs along it
    const vn = v.x * n.x + v.y * n.y;
    if (vn >= 0) return 0;
    const e = 0.25, J = -(1 + e) * vn;
    v.x += n.x * J; v.y += n.y * J;
    // scraping friction: proportional to how hard the hull is pressed in (Coulomb), so a boat rowed along a
    // wall keeps sliding instead of sticking to it
    const tx = -n.y, tz = n.x, vt = v.x * tx + v.y * tz;
    const dvt = Math.min(Math.abs(vt), 0.2 * J) * Math.sign(vt);
    v.x -= tx * dvt; v.y -= tz * dvt;
    // a glancing blow at the bow or stern swings the boat round
    const rx = hx - p.x, rz = hz - p.z;
    this.yawRate = clamp(this.yawRate + (rx * n.y - rz * n.x) * J * 0.2, -1.5, 1.5);
    return -vn;
  }

  /** shove against (and be shoved by) the other shikaras on the lake */
  collideBoats() {
    const B = this.app.boats, c = this._c, p = this.pos, v = this.vel;
    let hit = 0;
    for (const s of B.shikaras) {
      if (s.hidden) continue;
      const dx = s.x - p.x, dz = s.z - p.z;
      if (dx * dx + dz * dz > 144) continue;
      if (!capsuleContact(p.x, p.z, this.heading, HALF, s.x, s.z, s.heading, HALF, 0.7, c)) continue;
      const mine = s.moored ? 1 : 0.6; // a moored boat is tied to the ghat
      const px = p.x + c.nx * c.depth * mine, pz = p.z + c.nz * c.depth * mine;
      if (!this.hullHits(px, pz, this.heading)) { p.x = px; p.z = pz; }
      const ox = s.x - c.nx * c.depth * (1 - mine), oz = s.z - c.nz * c.depth * (1 - mine);
      if (!s.moored && B.hullFree(ox, oz, s.heading)) { s.x = ox; s.z = oz; s.speed *= 0.5; }
      const vn = v.x * c.nx + v.y * c.nz;
      if (vn < 0) {
        v.x -= c.nx * vn * 1.2; v.y -= c.nz * vn * 1.2;
        this.yawRate += ((c.px - p.x) * c.nz - (c.pz - p.z) * c.nx) * -vn * 0.06;
        hit = Math.max(hit, -vn);
      }
    }
    return hit;
  }

  bump(strength) {
    if (strength < 0.8 || this.t - this.lastBump < 0.35) return;
    this.lastBump = this.t;
    this.shake = Math.min(1, this.shake + strength * 0.25);
    this.app.audio?.chime(strength > 2 ? 'thud' : 'knock');
    if (strength > 1.5) this.flow = Math.max(1, this.flow - 0.3); // a hard knock breaks your rhythm
  }

  // ---------------------------------------------------------------- lanterns
  lanternMesh() {
    if (!this._lg) {
      this._lg = new THREE.CylinderGeometry(0.35, 0.28, 0.7, 8).translate(0, 0.5, 0);
      // mat(), not a bare MeshStandardMaterial: the atmosphere's fog and light chunks need the shared
      // uniforms, and a lit material made after the world's shareAll() pass would otherwise never draw
      this._lm = mat({ color: '#ffb347', emissive: '#ff9a2e', emissiveIntensity: 2.5, roughness: 0.6 });
      this._bm = new THREE.MeshBasicMaterial({ color: '#ffcc66', transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending });
      // the beam is what you spot them by: tall and wide enough to pick out from across the lake
      this._bg = new THREE.CylinderGeometry(1.4, 1.4, 70, 10, 1, true).translate(0, 35, 0);
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(this._lg, this._lm));
    const beam = new THREE.Mesh(this._bg, this._bm);
    g.add(beam);
    return g;
  }
  /** lanterns float on open water the boat can actually reach, spread out, and not right where you are */
  spawnLanterns(n) {
    const T = this.app.terrain, nav = this.nav, rnd = mulberry32(Date.now() & 0xffff);
    const c = toWorld(34.104, 74.857);
    let tries = 0;
    while (this.lanterns.length < n && tries++ < 8000) {
      const x = c.x + (rnd() - 0.5) * 4200, z = c.z + (rnd() - 0.5) * 5200;
      if (nav?.reach ? !nav.reachable(x, z, 6) : !T.isWater(x, z) || !T.isWater(x + 8, z) || !T.isWater(x, z + 8)) continue;
      if (this.lanterns.some((l) => (l.position.x - x) ** 2 + (l.position.z - z) ** 2 < 90 * 90)) continue;
      if (this.pos && (this.pos.x - x) ** 2 + (this.pos.z - z) ** 2 < 60 * 60) continue;
      const m = this.lanternMesh();
      m.userData.y = this.app.boats.waterLevelAt(x, z);
      m.position.set(x, m.userData.y, z);
      m.userData.phase = rnd() * 6.28;
      this.markers.add(m);
      this.lanterns.push(m);
    }
  }

  // ---------------------------------------------------------------- photo spots: snapped onto water you can reach
  snapPhotoSpots() {
    if (this._snapped) return;
    this._snapped = true;
    for (const s of PHOTO_SPOTS) {
      const w = s.market ? this.app.boats.market : toWorld(s.lat, s.lon);
      const q = this.nav?.reach ? this.nav.nearestReachable(w.x, w.z, 600) : null;
      s.w = q ? { x: q.x, z: q.z } : w;
    }
  }

  // ---------------------------------------------------------------- quests
  newQuest() {
    const B = this.app.boats, nav = this.nav;
    const ok = (x, z, r) => !nav?.reach || !!nav.nearestReachable(x, z, r);
    const vendors = B.shikaras.filter((s) => s.vendor === 'kahwa' && !s.hidden && ok(s.x, s.z, 30));
    const targets = B.houseboats.filter((h) => !h.river && ok(h.x, h.z, 30));
    if (!targets.length || !vendors.length) { this.quest = null; this.setBeacon(null); this.nextQuestAt = this.t + 5; return; } // retry in a while, not every frame
    // a vendor within reasonable rowing distance if there is one
    const near = vendors.filter((s) => Math.hypot(s.x - this.pos.x, s.z - this.pos.z) < 1800);
    const pool = near.length ? near : vendors;
    const v = pool[Math.floor(Math.random() * pool.length)];
    for (const s of vendors) s.hold = false;
    const far = targets.filter((h) => { const d = Math.hypot(h.x - v.x, h.z - v.z); return d > 250 && d < 2200; });
    const tp = far.length ? far : targets;
    const target = tp[Math.floor(Math.random() * tp.length)];
    this.quest = { stage: 'pickup', vendor: v, target, started: this.t };
    this.setBeacon(v, '#4fb3a9');
  }
  setBeacon(obj, color) {
    if (!obj) { if (this.beacon) this.beacon.visible = false; this.beaconTarget = null; return; }
    if (!this.beacon) {
      this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 120, 12, 1, true).translate(0, 60, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      this.markers.add(this.beacon);
    }
    this.beacon.visible = true;
    this.beacon.material.color.set(color);
    this.beaconTarget = obj;
  }
  /** how far the hull is from a houseboat's side (its hull is an oriented box) */
  houseboatGap(hb) {
    const dx = this.pos.x - hb.x, dz = this.pos.z - hb.z, c = Math.cos(hb.ang), s = Math.sin(hb.ang);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ex = Math.max(0, Math.abs(lx) - 18 * hb.scale), ez = Math.max(0, Math.abs(lz) - 3.1 * hb.scale);
    return Math.max(0, Math.hypot(ex, ez) - 0.7);
  }
  questReach() {
    const q = this.quest;
    if (!q) return { ok: false, d: Infinity };
    if (q.stage === 'pickup') { const d = Math.hypot(q.vendor.x - this.pos.x, q.vendor.z - this.pos.z); return { ok: d < 22, d }; }
    const d = this.houseboatGap(q.target);
    return { ok: d < 12, d };
  }
  questText() {
    const tr = this.trial;
    if (tr) return tr.countdown > 0 ? '⏱ Get ready…' : tr.next === tr.pts.length ? '⏱ Back through the red gate to finish!' : `⏱ Row through the glowing gate (${tr.next} of ${tr.pts.length - 1}), then on round Char Chinar`;
    const q = this.quest;
    if (!q) return '';
    const r = this.questReach();
    if (q.stage === 'pickup') return r.ok ? '☕ Alongside the kahwa vendor: press <kbd>E</kbd> to take a samovar aboard' : '☕ Row to the kahwa vendor’s shikara (teal beacon) and take a samovar aboard';
    const bonus = Math.max(20, Math.round(120 - (this.t - q.picked)));
    return r.ok ? `🏠 Alongside “${q.target.name}”: press <kbd>E</kbd> to hand over the kahwa (+${bonus})` : `🏠 Deliver the kahwa to houseboat “${q.target.name}” (gold beacon) · bonus ${bonus}`;
  }

  // ---------------------------------------------------------------- time trial: a loop around Char Chinar
  startTrial() {
    const cc = this.app.landmarks.find((l) => l.id === 'charchinar');
    if (!cc) { this.app.ui?.toast('Char Chinar isn’t on this map', 2000); return; }
    const nav = this.nav;
    this.clearGates();
    const T = this.app.terrain, N = 6;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let p = null;
      // the nearest ring of open, reachable water outside the islet, with room either side for the gate
      for (let r = 100; r < 480 && !p; r += 10) {
        const x = cc.x + ca * r, z = cc.z + sa * r;
        if (nav?.reach ? nav.reachable(x, z, 10) : T.isWater(x, z)) p = new THREE.Vector3(x, 0, z);
      }
      if (p) pts.push(p);
    }
    if (pts.length < 4) { this.app.ui?.toast('The water round Char Chinar is too crowded for a race today', 2500); return; }
    const L = this.app.boats.waterLevelAt(pts[0].x, pts[0].z);
    const ringG = this._ringG || (this._ringG = new THREE.TorusGeometry(7, 0.35, 8, 32)); // shared across trials
    const dirs = pts.map((p, i) => {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
      return new THREE.Vector2(b.x - a.x, b.z - a.z).normalize();
    });
    pts.forEach((p, i) => {
      p.y = L;
      const m = new THREE.Mesh(ringG, mat({ color: i === 0 ? '#e0533d' : '#f0a43a', emissive: i === 0 ? '#e0533d' : '#f0a43a', emissiveIntensity: 1.5, roughness: 0.6 }));
      m.position.set(p.x, L + 3, p.z);
      m.rotation.y = Math.atan2(dirs[i].x, dirs[i].y); // the ring faces along the course
      this.markers.add(m);
      this.gates.push(m);
    });
    // line up just past the start gate, facing the course
    const d0 = dirs[0];
    this.pos.set(pts[0].x + d0.x * 12, L, pts[0].z + d0.y * 12);
    this.heading = Math.atan2(d0.y, d0.x);
    this.placeClear(this.pos);
    this.vel.set(0, 0); this.yawRate = 0; this.flow = 1; this.speedShown = 0;
    this.snapCamera();
    this.trial = { next: 1, t0: null, countdown: 3, pts, dirs, side: null };
    this.app.audio?.chime('tick');
    this.app.ui?.toast(`⏱️ Time trial! Row through all ${pts.length} gates round Char Chinar and back through the red one. <kbd>T</kbd> to abandon`, 3500);
  }
  /** Each gate owns its material (they glow independently); the ring geometry is shared. */
  clearGates() {
    for (const g of this.gates) { this.markers.remove(g); g.material.dispose(); }
    this.gates = [];
  }
  /** which side of the next gate's plane the boat is on, and how far off its centre */
  gateSide(tr) {
    const i = tr.next % tr.pts.length, p = tr.pts[i], d = tr.dirs[i];
    const rx = this.pos.x - p.x, rz = this.pos.z - p.z;
    return { along: rx * d.x + rz * d.y, off: Math.abs(-rx * d.y + rz * d.x) };
  }

  onPress(code) {
    if (code === 'KeyW' || code === 'ArrowUp') this.stroke(true);
    if (code === 'KeyT') {
      if (this.trial) { this.clearGates(); this.trial = null; this.app.ui?.toast('Time trial abandoned', 1500); }
      else this.startTrial();
    }
    if (code === 'KeyE') this.interact();
    if (code === 'KeyB') this.cycleBoost();
  }
  /** step the speed boost ×1 → ×2 → … → ×5 → ×1 (B, or the HUD's boost button) */
  cycleBoost() { this.setBoost(this.boost >= BOOST_MAX ? 1 : this.boost + 1); }
  setBoost(n) {
    this.boost = clamp(Math.round(n) || 1, 1, BOOST_MAX);
    this.app.ui?.toast(this.boost > 1 ? `⚡ Speed boost <b>×${this.boost}</b>. <kbd>B</kbd> for more${this.trial ? ' · this lap won’t count as a record' : ''}` : '🛶 Speed boost off', 1600);
  }
  /** one paddle stroke: a steady cadence of ~0.6–0.9 s (tapped, not held) builds "flow" */
  stroke(tapped) {
    if (this.trial?.countdown > 0) return;
    const dt = this.t - this.lastStroke;
    if (dt < 0.3) return; // the paddle's still in the water
    if (tapped) {
      if (dt > 0.55 && dt < 0.95) this.flow = Math.min(1.6, this.flow + 0.12);
      else if (dt < 0.45) this.flow = Math.max(0.8, this.flow - 0.15);
      else this.flow = Math.max(1, this.flow - 0.05);
    } else this.flow = Math.max(1, this.flow - 0.04); // holding W: a steady, unhurried cruise
    this.lastStroke = this.t;
    const ice = this.app.U.uIce.value;
    const kick = 1.3 * this.flow * (1 - 0.6 * ice);
    this.vel.x += Math.cos(this.heading) * kick; this.vel.y += Math.sin(this.heading) * kick;
    this.paddleT = 0;
  }
  interact() {
    const q = this.quest;
    if (!q) return;
    const r = this.questReach();
    if (q.stage === 'pickup') {
      if (r.ok) {
        q.stage = 'deliver'; q.picked = this.t;
        q.vendor.hold = false;
        this.samovar.visible = true;
        this.setBeacon(q.target, '#f0c060');
        this.app.audio?.chime('pick');
        this.app.ui?.toast(`☕ Kahwa aboard! Saffron, cardamom, almonds. Now off to “${q.target.name}”.`, 3500);
      } else this.app.ui?.toast(`The kahwa vendor is ${Math.round(r.d)} m away`, 1500);
    } else if (r.ok) {
      const secs = this.t - q.picked;
      const pts = Math.max(20, Math.round(120 - secs));
      this.state.score += pts; this.state.deliveries++;
      this.save();
      this.samovar.visible = false;
      this.app.audio?.chime('deliver');
      this.app.ui?.toast(`🏠 Delivered to “${q.target.name}” in ${secs.toFixed(0)} s: +${pts}. The guests say “shukriya”.`, 3800);
      this.quest = null;
      this.setBeacon(null);
      this.nextQuestAt = this.t + 2;
    } else this.app.ui?.toast(`“${q.target.name}” is ${Math.round(r.d)} m away`, 1500);
  }

  update(dt) {
    const app = this.app, T = app.terrain, cam = app.camera;
    this.t += dt;
    const k = this.keys, v = this.vel;
    this.wl = app.boats.waterLevelAt(this.pos.x, this.pos.z);
    const tr = this.trial;
    if (tr?.countdown > 0) {
      const before = Math.ceil(tr.countdown);
      tr.countdown -= dt;
      if (Math.ceil(tr.countdown) !== before) app.audio?.chime(tr.countdown > 0 ? 'tick' : 'go');
      if (tr.countdown <= 0) { tr.t0 = this.t; tr.side = this.gateSide(tr).along; }
    }
    const frozen = tr?.countdown > 0;
    // the boost eases in and out, so changing it never jerks the boat (or the camera)
    this.boostK += (this.boost - this.boostK) * (1 - Math.exp(-dt * (this.boost > this.boostK ? 1.6 : 3)));
    if (Math.abs(this.boost - this.boostK) < 0.002) this.boostK = this.boost;
    const bk = this.boostK;
    if (tr && bk > 1.02) tr.boosted = true; // a boosted lap is timed but never a record
    // ---- controls: hold W to row at an easy cadence, tap it in rhythm to row faster
    const fwdKey = k.has('KeyW') || k.has('ArrowUp') || (this.joyY || 0) < -0.3;
    if (fwdKey && this.t - this.lastStroke > 0.8) this.stroke(false);
    const back = k.has('KeyS') || k.has('ArrowDown') || (this.joyY || 0) > 0.3;
    const steer = clamp((k.has('KeyA') || k.has('ArrowLeft') ? -1 : 0) + (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) + (this.joyX || 0), -1, 1);
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    let u = v.x * c + v.y * s, w = -v.x * s + v.y * c; // forward and sideways speed
    if (back && !frozen) u = Math.max(-1.3, u - dt * 2.5);
    const ice = app.U.uIce.value;
    u *= Math.exp(-dt * (0.55 + 1.6 * ice)); // water drag (and ice)
    w *= Math.exp(-dt * 4); // the keel resists sideways slip
    u = clamp(u, -1.5, 7 * (1 - 0.5 * ice));
    v.set(c * u - s * w, s * u + c * w);
    // wind leans on the boat
    const wind = app.U.uWind.value;
    if (!frozen) { v.x += wind.x * 0.03 * dt; v.y += wind.y * 0.03 * dt; } else v.set(0, 0);
    // (boosted, she turns a little quicker under way, so the turning circle doesn't grow as fast as the speed)
    const turn = frozen ? 0 : steer * (0.5 + Math.min(Math.abs(u), 3) * 0.15 * (1 + (bk - 1) * 0.5));
    this.yawRate += (turn - this.yawRate) * Math.min(1, dt * 3);
    // ---- move in substeps short enough that nothing thin is skipped
    const sweep = Math.max(Math.hypot(v.x, v.y) * bk, Math.abs(this.yawRate) * 4.1) * dt;
    const n = Math.min(40, Math.max(1, Math.ceil(sweep / 0.25)));
    let impact = 0;
    // boosted, the boat can cover more than a hull's width in a frame: test the other boats every substep too,
    // so it can't pass straight through one
    const each = bk > 1.02;
    for (let i = 0; i < n; i++) {
      impact = Math.max(impact, this.stepBoat(dt / n, bk));
      if (each) impact = Math.max(impact, this.collideBoats());
    }
    if (!each) impact = Math.max(impact, this.collideBoats());
    this.bump(impact);
    app.boats.player = { x: this.pos.x, z: this.pos.z, heading: this.heading };

    const wl = this.wl;
    this.lampMat.emissiveIntensity = 0.2 + 2 * app.U.uNight.value;
    this.pos.y = wl - 0.05 + Math.sin(this.t * 1.4) * 0.03;
    this.boat.position.copy(this.pos);
    this.boat.rotation.set(Math.sin(this.t * 1.1) * 0.02, -this.heading, -this.yawRate * 0.06 + Math.sin(this.t * 0.9) * 0.01, 'YXZ');
    // paddle animation: one full stroke per tap (pull aft, lift, swing forward), then the blade rests in the
    // water as a rudder until the next
    this.paddleT = (this.paddleT ?? 9) + dt * 1.6;
    const pose = this.paddleT < 1 ? strokePose(this.paddleT) : strokePose(0, Math.max(0, 1 - (this.paddleT - 1) * 1.5));
    oarMatrix(pose.sweep, pose.lift, this.paddle.matrix);
    manMatrix(pose.sweep, this.man.matrix);
    this.updateCamera(dt, cam, T);
    this.focus.copy(this.pos);

    this.updateLanterns(dt);
    this.updateQuest();
    this.updateTrial(dt);
    this.updatePhotos();
    // the speed readout averages over a stroke or so: each stroke kicks the boat and drag bleeds it off, and
    // the raw figure would saw up and down with every pull of the paddle
    const uNow = Math.abs(this.vel.x * Math.cos(this.heading) + this.vel.y * Math.sin(this.heading)) * this.boostK;
    this.speedShown = this.speedShown == null ? uNow : this.speedShown + (uNow - this.speedShown) * (1 - Math.exp(-dt / 0.7));
    this.hud = this.hudState();
  }

  // ---------------------------------------------------------------- chase camera that stays over the water
  /** put the camera straight behind the boat (after a teleport, or on entering the mode) */
  snapCamera() {
    this.camYaw = 0; this.camDist = 16; this.camA = this.heading;
    this.wl = this.app.boats.waterLevelAt(this.pos.x, this.pos.z);
    this.camPos.set(this.pos.x - Math.cos(this.heading) * 16, this.wl + 6.5, this.pos.z - Math.sin(this.heading) * 16);
  }
  updateCamera(dt, cam, T) {
    if (!this.dragging) this.camYaw *= Math.exp(-dt * 1.2);
    // the camera swings round the boat by angle (smoothing its position instead would cut straight across
    // the circle, through the boat, on a quick turn or a fast drag)
    this.camA ??= this.heading;
    this.camA += wrapPi(this.heading + this.camYaw - this.camA) * (1 - Math.exp(-dt * (this.dragging ? 14 : 3)));
    const a = this.camA, ca = Math.cos(a), sa = Math.sin(a);
    // pull in rather than end up over the bank, or behind a ghat's deck or a houseboat: the camera stays over
    // open water, and the line from it to the boat passes over everything standing in between
    // (rising a little to look over a low deck or a houseboat beats pulling right in)
    const nav = this.nav, camH = (D) => 2.6 + D * 0.24;
    let d = 16, lift = 0;
    for (; d > 5; d -= 1) {
      const x = this.pos.x - ca * d, z = this.pos.z - sa * d;
      if (!T.isWater(x, z)) continue;
      if (!nav) break;
      // the lowest camera height whose sightline to the boat clears everything between
      let need = camH(d);
      for (let t = 2; t <= d + 1; t += 1) {
        const top = nav.topAt(this.pos.x - ca * t, this.pos.z - sa * t);
        if (top) need = Math.max(need, 1.5 + ((top + 0.6 - 1.5) * d) / Math.min(t, d));
      }
      if (need <= camH(d) + 5) { lift = need - camH(d); break; }
    }
    this.camDist += (d - this.camDist) * Math.min(1, dt * (d < this.camDist ? 6 : 1.2));
    this.camLift = (this.camLift || 0) + (lift - (this.camLift || 0)) * Math.min(1, dt * (lift > (this.camLift || 0) ? 6 : 1.2));
    const D = this.camDist, hgt = camH(D) + this.camLift;
    const k = 1 - Math.exp(-dt * 3);
    this.camPos.x = this.pos.x - ca * D; this.camPos.z = this.pos.z - sa * D;
    this.camPos.y += (this.pos.y + hgt - this.camPos.y) * k;
    const g = Math.max(T.heightAt(this.camPos.x, this.camPos.z), this.wl) + 2;
    if (this.camPos.y < g) this.camPos.y = g;
    cam.position.copy(this.camPos);
    if (this.shake > 0.001) {
      const sh = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh;
      this.shake *= Math.exp(-dt * 6);
    }
    cam.up.set(0, 1, 0);
    this.camLook.set(this.pos.x + ca * 10, this.pos.y + 1.5, this.pos.z + sa * 10);
    cam.lookAt(this.camLook);
  }

  updateLanterns(dt) {
    const app = this.app, c = Math.cos(this.heading), s = Math.sin(this.heading);
    for (let i = this.lanterns.length - 1; i >= 0; i--) {
      const l = this.lanterns[i];
      l.position.y = l.userData.y + Math.sin(this.t * 1.5 + l.userData.phase) * 0.08;
      l.rotation.y += dt * 0.4;
      // anywhere along the hull counts, not just its middle
      const rx = l.position.x - this.pos.x, rz = l.position.z - this.pos.z;
      if (rx * rx + rz * rz > 100) continue;
      const along = clamp(rx * c + rz * s, -4, 4), side = -rx * s + rz * c;
      if ((rx * c + rz * s - along) ** 2 + side * side > 9) continue;
      this.markers.remove(l);
      this.lanterns.splice(i, 1);
      this.state.score += 10; this.state.lanterns++;
      this.save();
      app.audio?.chime('pick');
      app.ui?.toast(`🏮 Lantern! +10 (${LANTERNS - this.lanterns.length}/${LANTERNS})`, 1300);
      if (!this.lanterns.length) { app.ui?.toast('🎉 Every lantern on the Dal is collected! +100', 3500); this.state.score += 100; this.save(); this.spawnLanterns(LANTERNS); }
    }
  }

  updateQuest() {
    const q = this.quest;
    if (!q && this.t >= this.nextQuestAt) this.newQuest();
    if (q?.stage === 'pickup') {
      // the vendor waits for you once you're close
      const d = Math.hypot(q.vendor.x - this.pos.x, q.vendor.z - this.pos.z);
      q.vendor.hold = d < 70;
    }
    if (this.beacon?.visible && this.beaconTarget) {
      const b = this.beaconTarget;
      this.beacon.position.set(b.x, b.y ?? this.wl, b.z);
      this.beacon.material.opacity = 0.18 + 0.08 * Math.sin(this.t * 3);
    }
  }

  updateTrial() {
    const app = this.app, tr = this.trial;
    if (!tr) return;
    const cur = tr.next % tr.pts.length;
    this.gates.forEach((g, i) => { g.material.emissiveIntensity = i === cur ? 2.5 + Math.sin(this.t * 6) : 0.4; });
    if (tr.t0 == null) return;
    // a gate counts when the boat crosses its plane, going the right way, inside the ring
    const gs = this.gateSide(tr);
    const crossed = tr.side < 0 && gs.along >= 0 && gs.off < 8.5;
    tr.side = gs.along;
    if (!crossed) return;
    app.audio?.chime('pick');
    if (tr.next === tr.pts.length) {
      const time = this.t - tr.t0;
      const best = this.state.best;
      if (tr.boosted) app.ui?.toast(`⚡ Boosted lap: ${time.toFixed(1)} s (not a record${best ? `; best ${best.toFixed(1)} s` : ''})`, 4000);
      else if (!best || time < best) { this.state.best = time; app.ui?.toast(`🏆 New record round Char Chinar: ${time.toFixed(1)} s!`, 4500); }
      else app.ui?.toast(`Finished in ${time.toFixed(1)} s (best ${best.toFixed(1)} s)`, 4000);
      this.state.score += 50; this.save();
      app.audio?.chime('win');
      this.clearGates(); this.trial = null;
    } else {
      tr.next++;
      tr.side = this.gateSide(tr).along;
    }
  }

  updatePhotos() {
    const app = this.app;
    this.photoHint = false;
    for (const s of PHOTO_SPOTS) {
      if (this.state.photos.includes(s.name)) continue;
      const p = s.w || (s.w = s.market ? this.app.boats.market : toWorld(s.lat, s.lon));
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d < 160) this.photoHint = true;
      if (d < 40) {
        this.state.photos.push(s.name); this.state.score += 25; this.save();
        app.ui?.flash();
        app.audio?.chime('win');
        app.ui?.toast(`📸 Photo spot found: “${s.name}” +25 (${this.state.photos.length}/${PHOTO_SPOTS.length})`, 3500);
      }
    }
  }

  /** what the HUD shows, and where the guide arrow points (relative to the boat's heading) */
  hudState() {
    const tr = this.trial;
    let goal = null, near = null, nd = Infinity;
    for (const l of this.lanterns) { const d = (l.position.x - this.pos.x) ** 2 + (l.position.z - this.pos.z) ** 2; if (d < nd) { nd = d; near = l; } }
    if (tr) { const p = tr.pts[tr.next % tr.pts.length]; goal = { x: p.x, z: p.z, label: tr.next === tr.pts.length ? 'Finish' : `Gate ${tr.next}/${tr.pts.length - 1}` }; }
    else if (this.quest) { const b = this.quest.stage === 'pickup' ? this.quest.vendor : this.quest.target; goal = { x: b.x, z: b.z, label: this.quest.stage === 'pickup' ? 'Vendor' : 'Houseboat' }; }
    else if (near) goal = { x: near.position.x, z: near.position.z, label: 'Lantern' };
    if (goal) {
      goal.d = Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z);
      goal.rel = wrapPi(Math.atan2(goal.z - this.pos.z, goal.x - this.pos.x) - this.heading);
    }
    return {
      score: this.state.score, speed: (this.speedShown ?? 0) * 3.6, boost: this.boost, flow: this.flow, lanterns: LANTERNS - this.lanterns.length,
      lanternD: near ? Math.sqrt(nd) : null, // the nearest one, so lanterns can be hunted while an order is on
      quest: this.questText(), trial: tr ? (tr.t0 == null ? null : this.t - tr.t0) : null, countdown: tr?.countdown > 0 ? Math.ceil(tr.countdown) : null, best: this.state.best,
      photos: `${this.state.photos.length}/${PHOTO_SPOTS.length}`, photoHint: this.photoHint, goal,
    };
  }
}
