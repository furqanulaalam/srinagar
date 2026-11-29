// Houseboats moored along Boulevard & Nigeen, shikaras plying the Dal (and gathering at the dawn floating
// vegetable market), and winter waterfowl.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from './materials.js';
import { U } from '../core/uniforms.js';
import { mulberry32, toWorld } from '../core/geo.js';
import { LOTUS, inLotus } from './landmarks/dal.js';
import { capsuleContact } from './waterNav.js';
import { shikaraGeometries, shikaraMaterials, strokePose, oarMatrix, manMatrix, CANOPY_COLOURS, DRAPE_COLOURS, SEAT_VARIANTS, SHIKARA_NAMES } from './shikaraModel.js';

export const HOUSEBOAT_NAMES = [
  'New Golden Chinar', 'Young Beauty Star', 'Kashmir Rose', 'Lalla Rookh', 'Mughal Palace', 'Heaven on Earth', 'Shahi Shikara', 'Neelam Deluxe',
  'Green Paradise', 'Silver Swan', 'Zaffran Palace', 'Sultana', 'Wular Pearl', 'Dream of Dal', 'Bulbul', 'Gulmarg Palace', 'Princess Nur',
  'Himalayan Queen', 'King of Kings', 'Lotus Bloom', 'Hilal', 'Mehtab', 'Noor Mahal', 'Chinar Leaf', 'Snow View', 'Sheherzad', 'Paradise Garden',
  'Peacock', 'Harmukh View', 'Zabarwan', 'Mount Everest', 'Moonlight', 'Shalimar', 'Gul-e-Lalla', 'Kashmir Kingdom', 'Taj Deluxe',
];

function facadeTextures() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const e = document.createElement('canvas'); e.width = 1024; e.height = 128;
  const g = c.getContext('2d'), ge = e.getContext('2d');
  g.fillStyle = '#6a4427'; g.fillRect(0, 0, 1024, 128);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 1024, 128);
  // carved khatamband/pinjrakari lattice band at top
  g.strokeStyle = '#a77a49'; g.lineWidth = 2;
  for (let x = 0; x < 1024; x += 16) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 8, 22); g.lineTo(x + 16, 4); g.stroke(); g.beginPath(); g.arc(x + 8, 14, 3, 0, 7); g.stroke(); }
  g.fillStyle = '#3d2615'; g.fillRect(0, 24, 1024, 4); g.fillRect(0, 118, 1024, 10);
  // windows with carved frames
  for (let x = 24; x < 1000; x += 64) {
    g.fillStyle = '#2b1a0e'; g.fillRect(x - 4, 36, 44, 64);
    g.fillStyle = '#c99b66'; g.fillRect(x, 40, 36, 56);
    g.fillStyle = ['#7a1f2b', '#2f5a3a', '#7a5a1f'][(x / 64) % 3 | 0]; g.fillRect(x + 2, 42, 12, 52); g.fillRect(x + 22, 42, 12, 52); // curtains
    g.strokeStyle = '#3d2615'; g.lineWidth = 2; g.strokeRect(x, 40, 36, 56);
    ge.fillStyle = '#ffb35a'; ge.fillRect(x, 40, 36, 56);
    ge.fillStyle = '#5a3010'; ge.fillRect(x + 2, 42, 10, 52); ge.fillRect(x + 24, 42, 10, 52);
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(e);
  t.colorSpace = te.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = te.anisotropy = 8;
  return { map: t, emissiveMap: te };
}

function partMesh(geo, material, count) {
  const im = new THREE.InstancedMesh(geo, material, count);
  im.castShadow = true; im.receiveShadow = true;
  im.frustumCulled = false;
  return im;
}

export class Boats {
  constructor(app, lights, extras = {}) {
    this.app = app;
    this.lights = lights;
    this.extras = extras;
    this.group = new THREE.Group();
    this.group.name = 'boats';
    this.rnd = mulberry32(1990);
    const dal = app.osm.water.filter((w) => /^dal/i.test(w.name)).sort((a, b) => b.area - a.area)[0];
    this.dalLevel = (dal?.level ?? 1580.9) + 0.3;
    this.lakes = app.osm.water.filter((w) => w.kind === 'lake' && w.area > 3e5).map((w) => {
      const outer = w.rings.filter((r) => !r.hole).map((r) => r.pts);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of outer) for (let i = 0; i < p.length; i += 2) { minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]); minZ = Math.min(minZ, -p[i + 1]); maxZ = Math.max(maxZ, -p[i + 1]); }
      return { name: w.name, level: w.level + 0.3, outer, box: [minX, maxX, minZ, maxZ], ref: w };
    });
    this.houseboats = [];
    this.shikaras = [];
    this.buildHouseboats();
    this.buildShikaras();
    this.buildDucks();
    this.buildLotus();
  }

  // ---------------------------------------------------------------- lotus beds (Nelumbo nucifera, bloom Jul–Aug)
  buildLotus() {
    const { terrain } = this.app;
    const rnd = mulberry32(77);
    const N = 3500;
    const pad = new THREE.CircleGeometry(0.55, 9).rotateX(-Math.PI / 2);
    const flower = BufferGeometryUtils.mergeGeometries([
      new THREE.ConeGeometry(0.22, 0.35, 6, 1, true).rotateX(Math.PI).translate(0, 0.45, 0),
      new THREE.CylinderGeometry(0.02, 0.02, 0.4, 4).translate(0, 0.2, 0),
    ]);
    this.lotusPads = partMesh(pad, mat({ color: '#3f6b2a', roughness: 0.7, side: THREE.DoubleSide }), N);
    this.lotusFlowers = partMesh(flower, mat({ color: '#f29bb8', roughness: 0.6, emissive: '#5a1a2a', emissiveIntensity: 0.15 }), Math.floor(N / 4));
    this.lotusPads.castShadow = this.lotusFlowers.castShadow = false;
    // close-up pads and flowers in the lotus beds of the northern basin (dal.js draws the beds themselves)
    const boxes = LOTUS.map((p) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Yx = new THREE.Vector3(0, 1, 0);
    let i = 0, f = 0;
    for (let k = 0; k < N * 6 && i < N; k++) {
      const b = boxes[k % boxes.length];
      const x = b[0] + rnd() * (b[1] - b[0]), z = b[2] + rnd() * (b[3] - b[2]);
      if (!inLotus(x, z) || !terrain.isWater(x, z)) continue;
      const y = this.waterLevelAt(x, z) + 0.02;
      q.setFromAxisAngle(Yx, rnd() * 6.28);
      const sc = 0.7 + rnd() * 0.8;
      this.lotusPads.setMatrixAt(i++, m.compose(p.set(x, y, z), q, s.set(sc, 1, sc)));
      if (f < this.lotusFlowers.count && rnd() < 0.3) this.lotusFlowers.setMatrixAt(f++, m.compose(p.set(x + 0.3, y, z), q, s.setScalar(0.8 + rnd() * 0.5)));
    }
    this.lotusPads.count = i; this.lotusFlowers.count = f;
    this.group.add(this.lotusPads, this.lotusFlowers);
  }

  waterLevelAt(x, z) {
    for (const l of this.lakes) {
      const [a, b, c, d] = l.box;
      if (x < a || x > b || z < c || z > d) continue;
      for (const p of l.outer) if (pip(p, x, -z)) return l.level;
    }
    return this.dalLevel;
  }

  // ---------------------------------------------------------------- houseboats
  buildHouseboats() {
    const { terrain, osm } = this.app;
    const rnd = this.rnd;
    const spots = [];
    const inRegion = (x, z) => {
      const p = { lat: 34.095 - z / 110930, lon: 74.835 + x / 92280 };
      // Boulevard / Gagribal / Dalgate stretch, and around Nehru Park
      return (p.lat > 34.078 && p.lat < 34.098 && p.lon > 74.832 && p.lon < 74.862);
    };
    const tryRow = (ring, filter, spacing, offsets, isNigeen) => {
      const pts = ring.pts;
      let acc = 0;
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = pts[i], az = -pts[i + 1], bx = pts[i + 2], bz = -pts[i + 3];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 1) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        for (let t = (spacing - acc) % spacing; t < L; t += spacing) {
          const x = ax + dx * t, z = az + dz * t;
          if (filter && !filter(x, z)) continue;
          let nx = -dz, nz = dx;
          if (!terrain.isWater(x + nx * 20, z + nz * 20)) { nx = -nx; nz = -nz; }
          for (const off of offsets) {
            const cx = x + nx * off, cz = z + nz * off;
            const ok = [[0, 0], [17, 0], [-17, 0], [0, 4], [0, -4]].every(([u, v]) => terrain.isWater(cx + dx * u + nx * v, cz + dz * u + nz * v));
            if (!ok) continue;
            if (spots.some((s) => (s.x - cx) ** 2 + (s.z - cz) ** 2 < 30 * 30)) continue;
            // keep the water in front of the Boulevard ghats open for the shikaras
            if ((this.extras.ghats || []).some((g) => (g.x - cx) ** 2 + (g.z - cz) ** 2 < 52 * 52)) continue;
            spots.push({ x: cx, z: cz, ang: -Math.atan2(dz, dx) + (rnd() < 0.5 ? Math.PI : 0), nigeen: isNigeen });
          }
        }
        acc = (acc + L) % spacing;
      }
    };
    // the floating post office, moored off Nehru Park
    const po = this.extras.postOffice;
    if (po) {
      let ang = 0;
      for (let a = 0; a < Math.PI; a += 0.2) if ([-17, 17].every((u) => terrain.isWater(po.x + Math.cos(a) * u, po.z + Math.sin(a) * u))) { ang = -a; break; }
      spots.push({ x: po.x, z: po.z, ang, postOffice: true });
    }
    for (const w of osm.water) {
      if (/^dal/i.test(w.name)) for (const r of w.rings) if (!r.hole) tryRow(r, inRegion, 44, [24, 70]);
      if (/nigeen/i.test(w.name)) for (const r of w.rings) if (!r.hole) tryRow(r, null, 60, [22], true);
    }
    // a few doongas on the Jhelum near Zero Bridge / Amira Kadal
    const jh = toWorld(34.0705, 74.8205);
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 20; k++) {
        const x = jh.x + (rnd() - 0.5) * 1400, z = jh.z + (rnd() - 0.5) * 500;
        if (terrain.isWater(x, z) && terrain.isWater(x + 15, z) && terrain.isWater(x - 15, z)) { spots.push({ x, z, ang: 0, river: true }); break; }
      }
    }
    const N = spots.length;
    if (!N) return;
    const { map, emissiveMap } = facadeTextures();
    const hullMat = mat({ color: '#3a2618', roughness: 0.6 });
    const trimMat = mat({ color: '#d9c39a', roughness: 0.6 });
    const wallMat = mat({ map, emissiveMap, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.7 });
    const roofMat = mat({ color: '#5a3a22', roughness: 0.7 });
    this.hbWall = wallMat;
    // hull with a raked bow
    const hull = new THREE.BoxGeometry(36, 2.4, 6, 12, 1, 1);
    const p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const end = Math.max(0, (Math.abs(x) - 14) / 4);
      if (y > 0) p.setY(i, y + end * end * 0.8);
      p.setZ(i, p.getZ(i) * (1 - end * 0.25));
    }
    hull.computeVertexNormals();
    hull.translate(0, -0.6, 0);
    const band = new THREE.BoxGeometry(36.2, 0.3, 6.2).translate(0, 0.65, 0);
    const house = new THREE.BoxGeometry(27, 3.1, 5.0).translate(-1.5, 2.35, 0);
    // fix UVs so the facade repeats along length
    const uv = house.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.9);
    const roof = BufferGeometryUtils.mergeGeometries([
      new THREE.BoxGeometry(33, 0.35, 6.2).translate(0, 4.05, 0),
      new THREE.BoxGeometry(33, 0.7, 0.12).translate(0, 4.6, 3.05),
      new THREE.BoxGeometry(33, 0.7, 0.12).translate(0, 4.6, -3.05),
      new THREE.CylinderGeometry(0.01, 3.4, 1.6, 4, 1).rotateY(Math.PI / 4).scale(2.2, 1, 1).translate(-8, 5.0, 0),
    ]);
    const posts = BufferGeometryUtils.mergeGeometries([
      ...[[13, 2.6], [13, -2.6], [15.5, 2.6], [15.5, -2.6]].map(([x, z]) => new THREE.CylinderGeometry(0.12, 0.12, 3.2, 6).translate(x, 2.45, z)),
      new THREE.BoxGeometry(4, 0.9, 5.6).translate(14.3, 3.4, 0), // carved valance
      new THREE.BoxGeometry(0.1, 1.0, 5.4).translate(16.6, 3.5, 0), // name board
    ]);
    this.hbParts = [
      partMesh(hull, hullMat, N), partMesh(band, trimMat, N), partMesh(house, wallMat, N), partMesh(roof, roofMat, N), partMesh(posts, trimMat, N),
    ];
    for (const m of this.hbParts) this.group.add(m);
    spots.forEach((s, i) => {
      const y = this.waterLevelAt(s.x, s.z);
      const scale = s.river ? 0.8 : 0.85 + rnd() * 0.3;
      const name = s.postOffice ? 'Floating Post Office' : HOUSEBOAT_NAMES[i % HOUSEBOAT_NAMES.length] + (i >= HOUSEBOAT_NAMES.length ? ` ${Math.floor(i / HOUSEBOAT_NAMES.length) + 1}` : '');
      this.houseboats.push({ ...s, y, scale, name, phase: rnd() * 6.28 });
      // walls: natural walnut-brown for most; the post office is painted red
      this.hbParts[2].setColorAt(i, s.postOffice ? new THREE.Color(1.35, 0.42, 0.36) : new THREE.Color(1, 1, 1).multiplyScalar(0.92 + rnd() * 0.16));
      // string lights along the roof railing
      const c = Math.cos(s.ang), sn = Math.sin(s.ang);
      for (let u = -16; u <= 16; u += 2.4) for (const v of [-3.1, 3.1]) {
        const wx = s.x + (u * c + v * sn) * scale, wz = s.z + (-u * sn + v * c) * scale;
        const col = ['#ffcf7a', '#ff9a5a', '#fff0b0', '#ff6f91', '#9be8ff'][Math.floor(rnd() * 5)];
        this.lights.add(wx, y + 4.9 * scale, wz, col, 0.14, 2);
      }
    });
    this.updateHouseboats(0);
    console.info('[boats] houseboats', N);
  }
  updateHouseboats(t) {
    if (!this.hbParts) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const wind = U.uWind.value.length();
    this.houseboats.forEach((b, i) => {
      const bob = Math.sin(t * 0.7 + b.phase) * (0.03 + wind * 0.01);
      e.set(Math.sin(t * 0.5 + b.phase) * 0.004 * (1 + wind * 0.3), b.ang, Math.sin(t * 0.43 + b.phase * 2) * 0.003);
      q.setFromEuler(e);
      m.compose(p.set(b.x, b.y - 0.1 + bob, b.z), q, s.setScalar(b.scale));
      for (const part of this.hbParts) part.setMatrixAt(i, m);
    });
    for (const part of this.hbParts) part.instanceMatrix.needsUpdate = true;
    this.hbWall.emissiveIntensity = U.uNight.value * 1.4;
  }

  // ---------------------------------------------------------------- shikaras
  buildShikaras() {
    const { terrain } = this.app;
    const rnd = this.rnd;
    const moorSpots = (this.extras.ghats || []).flatMap((g) => g.moor.filter((m) => terrain.isWater(m.x, m.z)).map((m) => ({ ...m, heading: m.heading ?? Math.atan2(Math.cos(g.ry), Math.sin(g.ry)) })));
    const NM = this.app.quality.name === 'low' ? 30 : 55;
    const N = NM + moorSpots.length;
    // every part twice: full detail near the camera, a coarse stand-in further off; each frame the boats are
    // packed into whichever set their distance calls for
    const geo = shikaraGeometries(), mats = shikaraMaterials();
    this.shParts = {};
    this.shSets = { near: {}, far: {} };
    for (const set of ['near', 'far']) for (const k in geo[set]) {
      const g = geo[set][k].clone();
      if (k === 'seat' || k === 'plate') g.setAttribute('aVar', new THREE.InstancedBufferAttribute(new Float32Array(N), 1));
      const m = partMesh(g, mats[k], N);
      if (k === 'plate' || k === 'trim') m.castShadow = false;
      if (k === 'wood' || k === 'fabric' || k === 'drapes') m.setColorAt(0, new THREE.Color(1, 1, 1)); // per-instance tint from the first frame
      this.shSets[set][k] = m;
      this.shParts[set === 'near' ? k : k + 'Far'] = m;
      this.group.add(m);
    }
    const canopyCols = CANOPY_COLOURS.map((c) => new THREE.Color(c)), drapeCols = DRAPE_COLOURS.map((c) => new THREE.Color(c));
    const look = (i, moored) => {
      const canopy = canopyCols[(i * 7 + Math.floor(rnd() * 3)) % canopyCols.length];
      // curtains in cream or gold, now and then the canopy's own colour
      const drape = rnd() < 0.25 ? canopy.clone().multiplyScalar(1.15) : drapeCols[Math.floor(rnd() * drapeCols.length)];
      return {
        canopy, drape, wood: new THREE.Color(1, 1, 1).multiplyScalar(0.82 + rnd() * 0.3),
        seat: Math.floor(rnd() * SEAT_VARIANTS), name: Math.floor(rnd() * SHIKARA_NAMES.length),
        crew: !moored || rnd() < 0.4, // at the ghats most boatmen are ashore, touting for a fare
      };
    };
    const dalC = toWorld(34.105, 74.855);
    // the dawn vegetable market: open water in Lokut Dal, north of Nehru Park (the old spot, 34.1018 74.8452,
    // fell on the floating-garden land, where no boat could get to it)
    this.market = toWorld(34.0928, 74.8484);
    for (let i = 0; i < N; i++) {
      if (i >= NM) {
        const m = moorSpots[i - NM];
        this.shikaras.push({ x: m.x, z: m.z, heading: m.heading, speed: 0, cruise: 0, target: null, wait: 0, phase: rnd() * 6.28, vendor: null, marketer: false, moored: true, look: look(i, true) });
        continue;
      }
      let x, z;
      for (let k = 0; k < 200; k++) {
        x = dalC.x + (rnd() - 0.5) * 5000; z = dalC.z + (rnd() - 0.5) * 6000;
        if (terrain.isWater(x, z) && terrain.isWater(x + 6, z) && terrain.isWater(x - 6, z)) break;
      }
      const s = { x, z, heading: rnd() * 6.28, speed: 0, cruise: 1.1 + rnd() * 0.9, target: null, wait: rnd() * 10, phase: rnd() * 6.28, vendor: i < 14 ? (i % 2 ? 'flowers' : 'kahwa') : null, marketer: i >= 14 && i < 30, look: look(i, false) };
      this.shikaras.push(s);
    }
    console.info('[boats] shikaras', NM, '+ moored at ghats', moorSpots.length);
  }

  /** a shikara can be here: open water, and (once the nav is built) nothing standing in it */
  free(x, z) {
    return this.nav ? !this.nav.blocked(x, z) : this.app.terrain.isWater(x, z);
  }
  segmentClear(x0, z0, x1, z1, wide = true) {
    const L = Math.hypot(x1 - x0, z1 - z0), step = this.nav ? 3 : 8;
    if (L < 1e-3) return this.free(x0, z0);
    const nx = -(z1 - z0) / L, nz = (x1 - x0) / L; // a hull's width either side of the line
    for (let t = 0; t <= L; t += step) {
      const x = x0 + ((x1 - x0) * t) / L, z = z0 + ((z1 - z0) * t) / L;
      if (!this.free(x, z)) return false;
      if (wide && this.nav && (!this.free(x + nx * 1.2, z + nz * 1.2) || !this.free(x - nx * 1.2, z - nz * 1.2))) return false;
    }
    return true;
  }
  /** the hull of shikara `s` (centre and both ends) is clear */
  hullFree(x, z, h) {
    const c = Math.cos(h) * 4, sn = Math.sin(h) * 4;
    return this.free(x, z) && this.free(x + c, z + sn) && this.free(x - c, z - sn);
  }

  /**
   * Once the water's obstacles are known, move any wandering shikara that was dropped inside one (a radh
   * strip, a houseboat) out to the nearest clear water.
   */
  attachNav(nav) {
    this.nav = nav;
    let moved = 0;
    for (const s of this.shikaras) {
      if (s.moored || this.hullFree(s.x, s.z, s.heading)) continue;
      let done = false;
      for (let r = 3; r < 200 && !done; r += 3) for (let a = 0; a < 6.28 && !done; a += 0.4) {
        const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
        for (const h of [s.heading, s.heading + Math.PI / 2]) if (!done && this.hullFree(x, z, h)) { s.x = x; s.z = z; s.heading = h; done = true; }
      }
      s.target = null;
      moved++;
    }
    if (moved) console.info('[boats] moved', moved, 'shikaras out of obstacles');
  }

  /** shikaras that drift into each other (the dawn market is a crush) ease apart instead of overlapping */
  separateShikaras() {
    const S = this.shikaras, c = this._contact || (this._contact = {});
    for (let i = 0; i < S.length; i++) {
      const a = S[i];
      for (let j = i + 1; j < S.length; j++) {
        const b = S[j];
        if (a.moored && b.moored) continue;
        const dx = a.x - b.x, dz = a.z - b.z;
        if (dx * dx + dz * dz > 81) continue;
        if (!capsuleContact(a.x, a.z, a.heading, 3.6, b.x, b.z, b.heading, 3.6, 0.7, c)) continue;
        const ka = a.moored ? 0 : b.moored ? 1 : 0.5, kb = 1 - ka, d = Math.min(c.depth, 0.5);
        const ax = a.x + c.nx * d * ka, az = a.z + c.nz * d * ka, bx = b.x - c.nx * d * kb, bz = b.z - c.nz * d * kb;
        if (ka && this.hullFree(ax, az, a.heading)) { a.x = ax; a.z = az; }
        if (kb && this.hullFree(bx, bz, b.heading)) { b.x = bx; b.z = bz; }
      }
    }
  }

  updateShikaras(dt, t, hourIST) {
    const rnd = this.rnd;
    const marketTime = hourIST >= 4.75 && hourIST < 7.75; // Dal's floating vegetable market gathers at first light
    const night = hourIST >= 21.5 || hourIST < 5;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const mm = this._mm || (this._mm = new THREE.Matrix4()), ml = this._ml || (this._ml = new THREE.Matrix4());
    const cam = this.app.camera.position, NEAR2 = 150 * 150;
    let nNear = 0, nFar = 0, crewNear = 0, crewFar = 0;
    const speedScale = Math.min(this.app.clock.live ? 1 : this.app.clock.speed, 30);
    const pl = this.player; // the player's shikara, while the game is on: give way to it
    this.separateShikaras();
    this.shikaras.forEach((s, i) => {
      const parked = s.moored || s.hold || (night && i % 3 !== 0);
      if (!s.moored && !s.hold && (!s.target || s.wait > 0)) {
        s.wait -= dt * speedScale;
        if (s.wait <= 0 || !s.target) {
          let tx, tz;
          for (let k = 0; k < 20; k++) {
            // boxed in among the radh strips: after a dozen tries, settle for a short hop down a narrow lane
            const boxed = k >= 12;
            const mk = this.market, md = s.marketer && marketTime && !boxed ? Math.hypot(mk.x - s.x, mk.z - s.z) : 0;
            if (md && md < 600) { tx = mk.x + (rnd() - 0.5) * 160; tz = mk.z + (rnd() - 0.5) * 160; }
            else if (md) { const a = Math.atan2(mk.z - s.z, mk.x - s.x) + (rnd() - 0.5) * (k < 6 ? 1 : 2.5), r = 150 + rnd() * 450; tx = s.x + Math.cos(a) * r; tz = s.z + Math.sin(a) * r; } // work across the lake towards it
            else { const a = rnd() * 6.28, r = boxed ? 20 + rnd() * 80 : 150 + rnd() * 700; tx = s.x + Math.cos(a) * r; tz = s.z + Math.sin(a) * r; }
            if (this.free(tx, tz) && this.segmentClear(s.x, s.z, tx, tz, !boxed)) { s.target = { x: tx, z: tz }; break; }
          }
          s.wait = s.target ? 0 : 2; // boxed in: try again in a moment
        }
      }
      if (s.target && !parked) {
        const dx = s.target.x - s.x, dz = s.target.z - s.z, d = Math.hypot(dx, dz);
        if (d < 8) { s.target = null; s.wait = 4 + rnd() * (s.marketer && marketTime ? 40 : 20); }
        else {
          let want = Math.atan2(dz, dx), slow = 1;
          // the player's boat ahead: ease off and pass it on the side it isn't
          if (pl) {
            const rx = pl.x - s.x, rz = pl.z - s.z;
            const ahead = rx * Math.cos(s.heading) + rz * Math.sin(s.heading), side = -rx * Math.sin(s.heading) + rz * Math.cos(s.heading);
            if (ahead > -2 && ahead < 28 && Math.abs(side) < 9) {
              want = s.heading - Math.sign(side || 1) * 0.9;
              slow = Math.max(0.15, Math.min(1, (ahead - 4) / 20));
            }
          }
          let da = ((want - s.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          // swing round only where the bow has room to
          const nh = s.heading + Math.max(-0.35, Math.min(0.35, da)) * dt * speedScale;
          if (!this.nav || this.free(s.x + Math.cos(nh) * 4, s.z + Math.sin(nh) * 4)) s.heading = nh;
          else { s.target = null; s.wait = 0.5; }
          s.speed += (s.cruise * slow * (Math.abs(da) > 1 ? 0.4 : 1) - s.speed) * Math.min(1, dt * 0.8);
          const step = s.speed * dt * speedScale;
          // in short hops (fast-forward makes long steps), the centre and the bow clear at every one
          const ch = Math.cos(s.heading), sh = Math.sin(s.heading), hops = Math.max(1, Math.ceil(step / 1.5));
          for (let k = 0; k < hops; k++) {
            const nx = s.x + (ch * step) / hops, nz = s.z + (sh * step) / hops;
            if (this.free(nx, nz) && this.free(nx + ch * 4, nz + sh * 4)) { s.x = nx; s.z = nz; } else { s.target = null; s.speed = 0; s.wait = 0.5; break; }
          }
        }
      } else s.speed *= 0.95;
      if (s.hidden) return;
      // the boatman's stroke: the paddle sweeps aft and swings back, the boat surging a little with each pull
      const row = Math.min(1, s.speed / 1.1);
      s.stroke = ((s.stroke ?? s.phase) + dt * 0.42 * Math.min(speedScale, 3) * (0.3 + 0.7 * row)) % 1;
      const pose = strokePose(s.stroke, row);
      const y = this.waterLevelAt(s.x, s.z) - 0.05 + Math.sin(t * 1.3 + s.phase) * 0.03;
      e.set(Math.sin(t * 1.1 + s.phase) * 0.02, -s.heading, Math.sin(t * 0.9 + s.phase) * 0.01 - pose.sweep * 0.012 * row);
      q.setFromEuler(e);
      m.compose(p.set(s.x, y, s.z), q, one);
      const dx = s.x - cam.x, dy = y - cam.y, dz = s.z - cam.z;
      const near = dx * dx + dy * dy + dz * dz < NEAR2;
      const set = near ? this.shSets.near : this.shSets.far, slot = near ? nNear++ : nFar++;
      const L = s.look;
      set.wood.setMatrixAt(slot, m); set.wood.setColorAt(slot, L.wood);
      set.fabric.setMatrixAt(slot, m); set.fabric.setColorAt(slot, L.canopy);
      set.seat.setMatrixAt(slot, m); set.seat.geometry.attributes.aVar.array[slot] = L.seat;
      if (near) {
        set.drapes.setMatrixAt(slot, m); set.drapes.setColorAt(slot, L.drape);
        set.trim.setMatrixAt(slot, m);
        set.plate.setMatrixAt(slot, m); set.plate.geometry.attributes.aVar.array[slot] = L.name;
      }
      if (L.crew) {
        const c = near ? crewNear++ : crewFar++;
        set.man.setMatrixAt(c, mm.multiplyMatrices(m, manMatrix(pose.sweep, ml)));
        if (near) set.oar.setMatrixAt(c, mm.multiplyMatrices(m, oarMatrix(pose.sweep, pose.lift, ml)));
      }
    });
    for (const [set, n, crew] of [[this.shSets.near, nNear, crewNear], [this.shSets.far, nFar, crewFar]]) {
      for (const k in set) {
        const im = set[k];
        im.count = k === 'man' || k === 'oar' ? crew : n;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        if (im.geometry.attributes.aVar) im.geometry.attributes.aVar.needsUpdate = true;
      }
    }
  }

  // ---------------------------------------------------------------- winter waterfowl (coots, mallards)
  buildDucks() {
    const { terrain } = this.app;
    const rnd = this.rnd;
    const N = 260;
    const body = BufferGeometryUtils.mergeGeometries([
      new THREE.SphereGeometry(0.2, 8, 6).scale(1.5, 0.7, 0.9),
      new THREE.SphereGeometry(0.09, 6, 5).translate(0.26, 0.15, 0),
    ]);
    this.ducks = partMesh(body, mat({ color: '#2a2724', roughness: 0.8 }), N);
    this.ducks.castShadow = false;
    this.duckData = [];
    const centers = [toWorld(34.125, 74.852), toWorld(34.118, 74.866), toWorld(34.135, 74.795)];
    for (let i = 0; i < N; i++) {
      const c = centers[i % centers.length];
      let x = c.x, z = c.z;
      for (let k = 0; k < 40; k++) {
        x = c.x + (rnd() - 0.5) * 900; z = c.z + (rnd() - 0.5) * 900;
        if (terrain.isWater(x, z)) break;
      }
      this.duckData.push({ x, z, h: rnd() * 6.28, ph: rnd() * 6.28, cx: x, cz: z });
      this.ducks.setColorAt(i, new THREE.Color().setHSL(0.08, 0.2, 0.05 + rnd() * 0.25));
    }
    this.group.add(this.ducks);
  }
  updateDucks(dt, t, season) {
    if (!this.ducks) return;
    const winter = season.doy > 305 || season.doy < 85; // migratory birds Nov–Mar
    this.ducks.visible = winter;
    if (!winter) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), Yax = new THREE.Vector3(0, 1, 0);
    this.duckData.forEach((d, i) => {
      d.h += Math.sin(t * 0.2 + d.ph) * dt * 0.3;
      const nx = d.x + Math.cos(d.h) * dt * 0.25, nz = d.z + Math.sin(d.h) * dt * 0.25;
      if (this.app.terrain.isWater(nx, nz) && (nx - d.cx) ** 2 + (nz - d.cz) ** 2 < 4e4) { d.x = nx; d.z = nz; } else d.h += 1.5;
      q.setFromAxisAngle(Yax, -d.h);
      m.compose(p.set(d.x, this.dalLevel - 0.05 + Math.sin(t * 2 + d.ph) * 0.02, d.z), q, s);
      this.ducks.setMatrixAt(i, m);
    });
    this.ducks.instanceMatrix.needsUpdate = true;
  }

  update(dt, t, hourIST, season) {
    if (this.lotusPads) {
      // pads appear from June, flowers Jul–Aug, gone by November
      const padSeason = season.doy > 150 && season.doy < 300;
      this.lotusPads.visible = padSeason;
      this.lotusFlowers.visible = season.lotus > 0.1;
    }
    this.updateHouseboats(t);
    this.updateShikaras(dt, t, hourIST);
    this.updateDucks(dt, t, season);
  }
}

function pip(flat, x, y) {
  let inside = false;
  const n = flat.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[i * 2], yi = flat[i * 2 + 1], xj = flat[j * 2], yj = flat[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
