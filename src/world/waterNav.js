// What a boat on the Dal can actually float through. The terrain mask only knows open water from land, but
// the lake is full of things that stand in the water: houseboats, the radh strips and rafts of the floating
// gardens, ghat steps, piers, Char Chinar's walls, bridge piers. Rather than list them by hand, every static
// triangle in the scene that passes through the band a hull occupies (from just above the surface to the top
// of a shikara's canopy) is rasterised once into a sparse 1 m grid. Bridges with decks above the band stay
// passable; lotus pads lying on the water don't block.
//
// A second grid keeps the height of the tallest thing over the water in each cell (decks, houseboat roofs,
// pavilions), so the chase camera can tell when something stands between it and the boat.
//
// A coarse 4 m grid on top of it, flood-filled from open water, says which water is actually reachable, so
// lanterns, quest targets and gates are never put somewhere a boat can't get to.
import * as THREE from 'three';

const TILE = 64; // fine cells per tile side
const COARSE = 4; // metres per coarse cell

export class WaterNav {
  /**
   * @param terrain   the terrain (isWater, heightAt)
   * @param bounds    [x0, x1, z0, z1] of the region boats use
   * @param level     the Dal's water level (lower lakes in the region, like Nigeen, only lose a little band)
   */
  constructor(terrain, bounds, level, { cell = 1 } = {}) {
    this.terrain = terrain;
    this.cell = cell;
    this.x0 = bounds[0]; this.x1 = bounds[1]; this.z0 = bounds[2]; this.z1 = bounds[3];
    this.level = level;
    this.bandLo = level + 0.15; // above lotus pads and the water surface itself
    this.bandHi = level + 1.9; // a shikara's canopy
    this.topHi = level + 14; // the camera's band (it never rises above ~12 m): how tall things over the water stand
    this.tiles = new Map(); // 1 where something stands in the hull band
    this.tops = new Map(); // the height of the tallest thing over the water in each cell, dm above the level
    this.cols = Math.ceil((this.x1 - this.x0) / cell);
    this.rows = Math.ceil((this.z1 - this.z0) / cell);
    this.tcols = Math.ceil(this.cols / TILE);
    this.reach = null;
  }

  // ---------------------------------------------------------------- fine obstacle grid
  _mark(c, r) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
    const key = ((r / TILE) | 0) * this.tcols + ((c / TILE) | 0);
    let t = this.tiles.get(key);
    if (!t) { t = new Uint8Array(TILE * TILE); this.tiles.set(key, t); }
    t[(r % TILE) * TILE + (c % TILE)] = 1;
  }
  _markTop(c, r, top) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
    const key = ((r / TILE) | 0) * this.tcols + ((c / TILE) | 0);
    let t = this.tops.get(key);
    if (!t) { t = new Uint8Array(TILE * TILE); this.tops.set(key, t); }
    const i = (r % TILE) * TILE + (c % TILE), v = Math.min(255, Math.ceil((top - this.level) * 10));
    if (v > t[i]) t[i] = v;
  }
  /** how high (above the water level) the tallest thing standing over the water at (x, z) reaches; 0 if none */
  topAt(x, z) {
    const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((z - this.z0) / this.cell);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return 0;
    const t = this.tops.get(((r / TILE) | 0) * this.tcols + ((c / TILE) | 0));
    return t ? t[(r % TILE) * TILE + (c % TILE)] / 10 : 0;
  }
  /** something solid stands in the water here */
  obstacle(x, z) {
    const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((z - this.z0) / this.cell);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    const t = this.tiles.get(((r / TILE) | 0) * this.tcols + ((c / TILE) | 0));
    return t ? t[(r % TILE) * TILE + (c % TILE)] === 1 : false;
  }
  /** a hull can't be here: land, ground above the water, or something standing in it */
  blocked(x, z, level = this.level) {
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return true;
    if (this.terrain.heightAt(x, z) > level + 0.25) return true; // cheap, and rules out most land first
    if (!this.terrain.isWater(x, z)) return true;
    return this.obstacle(x, z);
  }

  /**
   * Rasterise every mesh under `roots` that reaches into the hull band. `skip(obj)` leaves an object (and its
   * children) out: moving boats, birds, water, particles. Instanced meshes are rasterised per instance.
   */
  build(roots, skip = () => false) {
    const t0 = performance.now();
    const box = new THREE.Box3(), m = new THREE.Matrix4(), mi = new THREE.Matrix4();
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    let tris = 0;
    const visit = (o) => {
      if (skip(o) || o.visible === false && !o.isLOD) return;
      if (o.isLOD) { if (o.levels.length) visit(o.levels[0].object); return; } // the detailed level only
      if (o.isMesh && o.geometry?.attributes?.position) {
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const n = o.isInstancedMesh ? o.count : 1;
        for (let k = 0; k < n; k++) {
          if (o.isInstancedMesh) { o.getMatrixAt(k, mi); m.multiplyMatrices(o.matrixWorld, mi); } else m.copy(o.matrixWorld);
          box.copy(g.boundingBox).applyMatrix4(m);
          if (box.max.y < this.bandLo || box.min.y > this.topHi) continue;
          if (box.max.x < this.x0 || box.min.x > this.x1 || box.max.z < this.z0 || box.min.z > this.z1) continue;
          tris += this._rasterGeometry(g, m, va, vb, vc);
        }
      }
      for (const c of o.children) visit(c);
    };
    for (const r of roots) { r.updateMatrixWorld(true); visit(r); }
    this.buildMs = performance.now() - t0;
    console.info(`[waterNav] ${tris} triangles over the water, ${this.tiles.size} + ${this.tops.size} tiles, ${this.buildMs.toFixed(0)} ms`);
    return this;
  }

  _rasterGeometry(g, m, va, vb, vc) {
    const pos = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : pos.count;
    const lo = this.bandLo, hi = this.topHi, e = m.elements;
    const markLow = (c, r) => this._mark(c, r), markTop = (c, r, top) => this._markTop(c, r, top);
    let hits = 0;
    // transform vertices lazily: most triangles are rejected on y alone
    const P = (i, v) => {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      v.set(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    };
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      P(i0, va); P(i1, vb); P(i2, vc);
      const ylo = Math.min(va.y, vb.y, vc.y), yhi = Math.max(va.y, vb.y, vc.y);
      if (yhi < lo || ylo > hi) continue;
      if (Math.max(va.x, vb.x, vc.x) < this.x0 || Math.min(va.x, vb.x, vc.x) > this.x1) continue;
      if (Math.max(va.z, vb.z, vc.z) < this.z0 || Math.min(va.z, vb.z, vc.z) > this.z1) continue;
      // land is already blocked by the terrain: skip small triangles wholly over it (most of the city). Ground
      // a metre above the lake is land for sure and cheap to ask about; only the shore needs the water mask.
      const span = Math.max(Math.abs(va.x - vb.x), Math.abs(va.x - vc.x), Math.abs(va.z - vb.z), Math.abs(va.z - vc.z));
      if (span < 6) {
        const T = this.terrain, dry = this.level + 1, cx = (va.x + vb.x + vc.x) / 3, cz = (va.z + vb.z + vc.z) / 3;
        if (T.heightAt(va.x, va.z) > dry && T.heightAt(vb.x, vb.z) > dry && T.heightAt(vc.x, vc.z) > dry && T.heightAt(cx, cz) > dry) continue;
        if (!T.isWater(va.x, va.z) && !T.isWater(vb.x, vb.z) && !T.isWater(vc.x, vc.z) && !T.isWater(cx, cz)) continue;
      }
      if (ylo <= this.bandHi) this._rasterTri(va, vb, vc, this.bandLo, this.bandHi, markLow);
      this._rasterTri(va, vb, vc, this.bandLo, this.topHi, markTop);
      hits++;
    }
    return hits;
  }

  /**
   * Clip a triangle to the band [lo, hi], then mark the cells its footprint touches (edges, and the inside)
   * with mark(col, row, top), top being the highest point of the clipped piece.
   */
  _rasterTri(a, b, c, lo, hi, mark) {
    // the polygon lives in flat scratch buffers (x, y, z per vertex): no allocation per triangle
    const A = this._pa || (this._pa = new Float64Array(15)), Bf = this._pb || (this._pb = new Float64Array(15));
    A[0] = a.x; A[1] = a.y; A[2] = a.z; A[3] = b.x; A[4] = b.y; A[5] = b.z; A[6] = c.x; A[7] = c.y; A[8] = c.z;
    let n = 3, P = A;
    const ylo = Math.min(a.y, b.y, c.y), yhi = Math.max(a.y, b.y, c.y);
    if (ylo < lo) { n = clipY(P, n, Bf, lo, 1); P = Bf; }
    if (n && yhi > hi) { const Q = P === A ? Bf : A; n = clipY(P, n, Q, hi, -1); P = Q; }
    if (!n) return;
    let top = -Infinity;
    for (let i = 0; i < n; i++) top = Math.max(top, P[i * 3 + 1]);
    const cs = this.cell, step = cs * 0.5, x0 = this.x0, z0 = this.z0;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, area = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, px = P[i * 3], pz = P[i * 3 + 2], qx = P[j * 3], qz = P[j * 3 + 2];
      if (px < minx) minx = px; if (px > maxx) maxx = px; if (pz < minz) minz = pz; if (pz > maxz) maxz = pz;
      area += px * qz - qx * pz;
      const L = Math.hypot(qx - px, qz - pz), k = Math.max(1, Math.ceil(L / step));
      let lc = -1, lr = -1;
      for (let s = 0; s <= k; s++) {
        const cc = Math.floor((px + ((qx - px) * s) / k - x0) / cs), rr = Math.floor((pz + ((qz - pz) * s) / k - z0) / cs);
        if (cc !== lc || rr !== lr) { mark(cc, rr, top); lc = cc; lr = rr; }
      }
    }
    if (maxx - minx < cs && maxz - minz < cs) return;
    // inside: cell centres within the (convex) projected polygon
    if (Math.abs(area) < 1) return; // a wall seen edge-on: its edges are enough
    const sgn = Math.sign(area);
    const c0 = Math.floor((minx - x0) / cs), c1 = Math.floor((maxx - x0) / cs);
    const r0 = Math.floor((minz - z0) / cs), r1 = Math.floor((maxz - z0) / cs);
    for (let r = r0; r <= r1; r++) for (let cc = c0; cc <= c1; cc++) {
      const x = x0 + (cc + 0.5) * cs, z = z0 + (r + 0.5) * cs;
      let inside = true;
      for (let i = 0; i < n && inside; i++) {
        const j = (i + 1) % n, px = P[i * 3], pz = P[i * 3 + 2];
        if (((P[j * 3] - px) * (z - pz) - (P[j * 3 + 2] - pz) * (x - px)) * sgn < 0) inside = false;
      }
      if (inside) mark(cc, r, top);
    }
  }

  /** the direction out of whatever blocks (x, z), from the free space around it (0,0 if none is near) */
  normalAt(x, z, out, R = 1.6) {
    let nx = 0, nz = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      for (const r of [R * 0.5, R * 1.5]) if (!this.blocked(x + dx * r, z + dz * r)) { nx += dx / r; nz += dz / r; }
    }
    const L = Math.hypot(nx, nz);
    out.x = L ? nx / L : 0; out.y = L ? nz / L : 0;
    return out;
  }

  // ---------------------------------------------------------------- coarse reachability
  /**
   * Flood-fill the water a boat can reach from (sx, sz) through 4 m cells that are clear. Cells next to an
   * obstacle count as blocked, so the flood never squeezes through a gap a hull won't fit.
   */
  computeReach(sx, sz) {
    const t0 = performance.now();
    const C = COARSE, W = Math.ceil((this.x1 - this.x0) / C), H = Math.ceil((this.z1 - this.z0) / C);
    const free = new Uint8Array(W * H);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const x = this.x0 + (c + 0.5) * C, z = this.z0 + (r + 0.5) * C;
      const T = this.terrain;
      free[r * W + c] = T.heightAt(x, z) < this.level + 0.25 && T.isWater(x, z) ? 1 : 0;
    }
    // obstacles knock out their coarse cell
    for (const [key, t] of this.tiles) {
      const tr = Math.floor(key / this.tcols), tc = key % this.tcols;
      for (let i = 0; i < t.length; i++) {
        if (!t[i]) continue;
        const x = this.x0 + (tc * TILE + (i % TILE) + 0.5) * this.cell, z = this.z0 + (tr * TILE + ((i / TILE) | 0) + 0.5) * this.cell;
        const c = Math.floor((x - this.x0) / C), r = Math.floor((z - this.z0) / C);
        if (c >= 0 && r >= 0 && c < W && r < H) free[r * W + c] = 0;
      }
    }
    const reach = new Uint8Array(W * H);
    const sc = Math.floor((sx - this.x0) / C), sr = Math.floor((sz - this.z0) / C);
    const q = new Int32Array(W * H);
    let head = 0, tail = 0;
    if (free[sr * W + sc]) { reach[sr * W + sc] = 1; q[tail++] = sr * W + sc; }
    while (head < tail) {
      const k = q[head++], c = k % W, r = (k / W) | 0;
      if (c > 0 && free[k - 1] && !reach[k - 1]) { reach[k - 1] = 1; q[tail++] = k - 1; }
      if (c < W - 1 && free[k + 1] && !reach[k + 1]) { reach[k + 1] = 1; q[tail++] = k + 1; }
      if (r > 0 && free[k - W] && !reach[k - W]) { reach[k - W] = 1; q[tail++] = k - W; }
      if (r < H - 1 && free[k + W] && !reach[k + W]) { reach[k + W] = 1; q[tail++] = k + W; }
    }
    this.reach = { W, H, data: reach, count: tail };
    console.info(`[waterNav] reachable water ${((tail * C * C) / 1e6).toFixed(2)} km² (${(performance.now() - t0).toFixed(0)} ms)`);
    return this.reach;
  }
  /** reachable, with `clear` metres of reachable water all round */
  reachable(x, z, clear = 0) {
    const R = this.reach;
    if (!R) return !this.blocked(x, z);
    const C = COARSE, n = Math.ceil(clear / C);
    const c = Math.floor((x - this.x0) / C), r = Math.floor((z - this.z0) / C);
    for (let dr = -n; dr <= n; dr++) for (let dc = -n; dc <= n; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= R.W || rr >= R.H || !R.data[rr * R.W + cc]) return false;
    }
    return true;
  }
  /** the nearest reachable point to (x, z) within maxR, spiralling out; null if there is none */
  nearestReachable(x, z, maxR = 300, clear = 0) {
    if (this.reachable(x, z, clear)) return { x, z };
    for (let r = COARSE; r <= maxR; r += COARSE) {
      const n = Math.max(8, Math.ceil((r * Math.PI * 2) / COARSE));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.reachable(px, pz, clear)) return { x: px, z: pz };
      }
    }
    return null;
  }
  /** a straight run between two points that stays on reachable water */
  clearLine(x0, z0, x1, z1, clear = 0) {
    const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.ceil(L / 3));
    for (let i = 0; i <= k; i++) if (!this.reachable(x0 + ((x1 - x0) * i) / k, z0 + ((z1 - z0) * i) / k, clear)) return false;
    return true;
  }
}

/** Sutherland–Hodgman against a horizontal plane: keep the part with (y - h) * sign >= 0. Returns the count. */
function clipY(src, n, dst, h, sign) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, fp = (src[i * 3 + 1] - h) * sign, fq = (src[j * 3 + 1] - h) * sign;
    if (fp >= 0) { dst[m * 3] = src[i * 3]; dst[m * 3 + 1] = src[i * 3 + 1]; dst[m * 3 + 2] = src[i * 3 + 2]; m++; }
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      for (let k = 0; k < 3; k++) dst[m * 3 + k] = src[i * 3 + k] + (src[j * 3 + k] - src[i * 3 + k]) * t;
      m++;
    }
  }
  return m;
}

/**
 * Two boats as capsules in the plane (a segment along the heading, `half` long each way, `r` thick). If they
 * overlap, fills `out` with the push-apart normal (from b towards a), the depth, and the contact point, and
 * returns true.
 */
export function capsuleContact(ax, az, ah, aHalf, bx, bz, bh, bHalf, r, out) {
  const adx = Math.cos(ah) * aHalf, adz = Math.sin(ah) * aHalf, bdx = Math.cos(bh) * bHalf, bdz = Math.sin(bh) * bHalf;
  // segments p = a + s * (2 ad) - ad, q = b + t * (2 bd) - bd, s, t in [0, 1]
  const p0x = ax - adx, p0z = az - adz, d1x = 2 * adx, d1z = 2 * adz;
  const q0x = bx - bdx, q0z = bz - bdz, d2x = 2 * bdx, d2z = 2 * bdz;
  const rx = p0x - q0x, rz = p0z - q0z;
  const A = d1x * d1x + d1z * d1z, E = d2x * d2x + d2z * d2z, F = d2x * rx + d2z * rz, C = d1x * rx + d1z * rz, B = d1x * d2x + d1z * d2z;
  const den = A * E - B * B;
  let s = den > 1e-6 ? clamp01((B * F - C * E) / den) : 0;
  let t = (B * s + F) / E;
  if (t < 0) { t = 0; s = clamp01(-C / A); } else if (t > 1) { t = 1; s = clamp01((B - C) / A); }
  const cx = p0x + d1x * s, cz = p0z + d1z * s, ex = q0x + d2x * t, ez = q0z + d2z * t;
  let nx = cx - ex, nz = cz - ez;
  const d = Math.hypot(nx, nz);
  if (d >= 2 * r) return false;
  if (d > 1e-4) { nx /= d; nz /= d; } else { nx = -Math.sin(ah); nz = Math.cos(ah); }
  out.nx = nx; out.nz = nz; out.depth = 2 * r - d; out.px = (cx + ex) / 2; out.pz = (cz + ez) / 2;
  return true;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** the region boats use (the Dal and Nigeen) and the nav for it, from everything static in the scene */
export function buildWaterNav(app, boats, roots, skip) {
  const lakes = boats.lakes.filter((l) => /^(dal|nigeen)/i.test(l.name));
  if (!lakes.length) return null;
  const b = [Infinity, -Infinity, Infinity, -Infinity];
  for (const l of lakes) { b[0] = Math.min(b[0], l.box[0]); b[1] = Math.max(b[1], l.box[1]); b[2] = Math.min(b[2], l.box[2]); b[3] = Math.max(b[3], l.box[3]); }
  const nav = new WaterNav(app.terrain, [b[0] - 60, b[1] + 60, b[2] - 60, b[3] + 60], boats.dalLevel);
  return nav.build(roots, skip);
}
