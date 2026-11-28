// Small modelling kit shared by the landmark builders. All geometry is authored in metres with y up and
// sits on y = 0; groups are positioned on the terrain by the caller. Everything here is static and gets
// merged per material afterwards (see mergeStatic.js), so it is fine to model with many small parts.
import * as THREE from 'three';

export const Y = new THREE.Vector3(0, 1, 0);

export function M(geo, material, x = 0, y = 0, z = 0, ry = 0, cast = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
export const cyl = (r0, r1, h, seg = 16) => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0);
export function dome(r, seg = 24) { return new THREE.SphereGeometry(r, seg, Math.max(6, seg / 2), 0, Math.PI * 2, 0, Math.PI / 2); }
export function pyramid(w, h, sides = 4) { return new THREE.ConeGeometry(w / Math.SQRT2, h, sides).rotateY(Math.PI / 4).translate(0, h / 2, 0); }

/** dark arched recesses on a facade: returns a group of thin boxes + half-cylinder heads */
export function arcade(len, h, n, mat2, depth = 0.4) {
  const g = new THREE.Group();
  const w = len / n;
  for (let i = 0; i < n; i++) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.62, depth), mat2);
    a.position.set(-len / 2 + w * (i + 0.5), h * 0.36, 0);
    g.add(a);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.275, w * 0.275, depth, 12, 1, false, 0, Math.PI), mat2);
    top.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZYX'); // axis through the wall, upper half-disc
    top.position.set(-len / 2 + w * (i + 0.5), h * 0.67, 0);
    g.add(top);
  }
  return g;
}

/** a box whose top is scaled to (w1, d1): eaves, roof tiers, spires, plinths */
export function taper(w0, d0, w1, d1, h) {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0.5;
    p.setXYZ(i, p.getX(i) * (top ? w1 : w0), p.getY(i) * h, p.getZ(i) * (top ? d1 : d0));
  }
  g.computeVertexNormals(); // faces don't share vertices, so these stay flat per face
  return g;
}

/** hipped roof over w × d (ridge along the longer side), base at y = 0 */
export function hipRoof(w, d, h) {
  const along = w >= d;
  const L = along ? w : d, S = along ? d : w;
  const r = Math.max(0, (L - S) / 2);
  const v = along
    ? [-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2, -r, h, 0, r, h, 0]
    : [-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2, 0, h, -r, 0, h, r];
  const idx = along ? [0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0] : [0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 3, 5, 4, 3, 4, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  // make every face point outwards/upwards
  const p = ng.attributes.position.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    n.subVectors(b, a).cross(m.subVectors(c, a));
    const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
    if (n.y < 0 || (Math.abs(n.y) < 1e-6 && n.x * cx + n.z * cz < 0)) {
      for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    }
  }
  ng.computeVertexNormals();
  return ng;
}

/** surface of revolution from [radius, height] pairs (shikhara spires, domes on drums, kalash finials) */
export function lathe(profile, seg = 16) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** ring of posts (verandas, pavilions) around a w × d rectangle */
export function posts(group, material, w, d, h, spacing = 2.6, r = 0.17, y = 0) {
  const nx = Math.max(1, Math.round(w / spacing)), nz = Math.max(1, Math.round(d / spacing));
  const g = new THREE.CylinderGeometry(r, r * 1.1, h, 8).translate(0, h / 2, 0);
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) group.add(M(g, material, -w / 2 + (i * w) / nx, y, (s * d) / 2));
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) group.add(M(g, material, (s * w) / 2, y, -d / 2 + (j * d) / nz));
}

/** rectangular band of carved lattice windows (pinjrakari) on all four faces */
export function windowBand(group, material, w, d, y, h, spacing = 3.2, depth = 0.25) {
  for (const [len, other, rot] of [[w, d, 0], [d, w, Math.PI / 2]]) {
    const n = Math.max(1, Math.floor(len / spacing));
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (len / n) * (i + 0.5);
      for (const s of [-1, 1]) {
        const m = M(new THREE.BoxGeometry(Math.min(1.5, (len / n) * 0.55), h, depth), material, 0, y + h / 2, 0, 0, false);
        if (rot === 0) m.position.set(u, y + h / 2, (s * other) / 2);
        else { m.position.set((s * other) / 2, y + h / 2, u); m.rotation.y = rot; }
        group.add(m);
      }
    }
  }
}

/** flight of steps descending along -z from y = 0, each `rise` high and `run` deep */
export function steps(group, material, width, n, rise = 0.3, run = 0.45) {
  for (let i = 0; i < n; i++) group.add(M(box(width, rise * (n - i), run), material, 0, -rise * n, -run * (i + 0.5), 0, false));
}

/** height range of the ground under a rotated rectangle */
export function groundRange(hAt, x, z, w, d, ang = 0, k = 4) {
  let lo = Infinity, hi = -Infinity;
  const c = Math.cos(ang), s = Math.sin(ang);
  for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
    const u = (i / k - 0.5) * w, v = (j / k - 0.5) * d;
    const h = hAt(x + u * c + v * s, z - u * s + v * c);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  return { lo, hi };
}

/** point-in-polygon for [[x, z], ...] */
export function inPolygon(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/** true when (x, z) lies within `pad` metres of the polygon's outline */
export function nearPolygon(poly, x, z, pad) {
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < pad) return true;
  }
  return false;
}

/** pointed (two-centred) Mughal arch outline, apex at `top`, jambs from y0 */
export function archPts(x, y0, w, top, cusp = 0.2) {
  const c = cusp * w, R = 0.5 * w + c, rise = Math.sqrt(R * R - c * c);
  const ys = Math.max(y0 + 0.1, top - rise);
  const phi = Math.acos(-c / R), N = 6, pts = [[x - w / 2, y0], [x - w / 2, ys]];
  for (let i = 1; i <= N; i++) { const t = Math.PI + ((phi - Math.PI) * i) / N; pts.push([x + c + R * Math.cos(t), ys + R * Math.sin(t)]); }
  for (let i = 1; i <= N; i++) { const t = Math.PI - phi - ((Math.PI - phi) * i) / N; pts.push([x - c + R * Math.cos(t), ys + R * Math.sin(t)]); }
  pts.push([x + w / 2, y0]);
  return pts;
}
/** len × h slab, `depth` thick (centred on z = 0), pierced by the given outlines (x from the middle) */
export function holedWall(len, h, holes, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(len / 2, h); sh.lineTo(-len / 2, h); sh.closePath();
  for (const p of holes) sh.holes.push(new THREE.Path(p.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -depth / 2);
}
/** a row of n equal arches across a wall of length len */
export function arches(len, n, y0, w, top) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(archPts(-len / 2 + (len / n) * (i + 0.5), y0, w, top));
  return out;
}
/** fluted column shaft (12 flutes), base at y = 0 */
export function fluted(r, h) {
  const g = new THREE.CylinderGeometry(r * 0.92, r, h, 36, 1).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 - 0.07 * Math.max(0, Math.cos(a * 12));
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}
/** Kashmiri pavilion roof over w × d: a hipped lower roof with wide eaves, a short clerestory and a pyramidal cap */
export function kashmiriRoof(g, w, d, y, material, { h1 = 2.2, h2 = 2.4, eave = 1.4, trim, cap = true } = {}) {
  g.add(M(taper(w + eave * 2, d + eave * 2, w * 0.55, d * 0.55, h1), material, 0, y, 0));
  if (trim) g.add(M(box(w + eave * 2 + 0.1, 0.22, d + eave * 2 + 0.1), trim, 0, y - 0.1, 0, 0, false));
  if (!cap) return y + h1;
  g.add(M(box(w * 0.5, 0.7, d * 0.5), trim || material, 0, y + h1, 0));
  g.add(M(hipRoof(w * 0.62, d * 0.62, h2), material, 0, y + h1 + 0.7, 0));
  return y + h1 + 0.7 + h2;
}

/**
 * A landmark's own ground frame: u = metres along `brgDeg` (clockwise from north), v = metres to its left.
 * `group()` makes a group at the origin whose local (x, z) = (u, -v), so parts are placed with M(…, u, y, -v).
 * `L(x, z)` turns a world point back into [u, v].
 */
export function axisFrame(x0, z0, brgDeg) {
  const b = (brgDeg * Math.PI) / 180, ax = Math.sin(b), az = -Math.cos(b), lx = -Math.cos(b), lz = -Math.sin(b);
  const W = (u, v) => [x0 + u * ax + v * lx, z0 + u * az + v * lz];
  const L = (x, z) => [(x - x0) * ax + (z - z0) * az, (x - x0) * lx + (z - z0) * lz];
  const rot = Math.PI / 2 - b;
  const group = (y = 0) => { const g = new THREE.Group(); g.position.set(x0, y, z0); g.rotation.y = rot; return g; };
  return { W, L, group, rot, x0, z0 };
}

/** prism over a closed outline [[u, v], …] (any winding) from y0 to y1, in a frame group's local coordinates */
export function prism(outline, y0, y1) {
  const sh = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v)));
  // the shape lies in x/y = u/v; extrude along +z, then stand it up: (u, v, t) → (u, t, -v)
  return new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}

/** wall slab len × h, `depth` thick (centred on z = 0), with pointed arches cut up from its foot: openings [[x, w, top], …] */
export function archedSlab(len, h, openings, depth) {
  const pts = [[-len / 2, 0]];
  for (const [x, w, top] of [...openings].sort((a, b) => a[0] - b[0])) pts.push(...archPts(x, 0, w, top));
  pts.push([len / 2, 0], [len / 2, h], [-len / 2, h]);
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -depth / 2);
}
/** the band between two pointed arches (an arch's frame or moulding), `depth` thick, centred on z = 0 */
export function archBand(wOut, topOut, wIn, topIn, depth) {
  const pts = [...archPts(0, 0, wOut, topOut), ...archPts(0, 0, wIn, topIn).reverse()];
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -depth / 2);
}
/** a flat pointed-arch plate (blind niche, window, panel), `depth` thick, from y = 0 */
export function archPlate(w, top, depth) {
  const sh = new THREE.Shape(archPts(0, 0, w, top).map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -depth / 2);
}
/** true when (x, z) lies within `pad` metres of the open polyline [[x, z], …] */
export function nearLine(line, x, z, pad) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < pad) return true;
  }
  return false;
}
/**
 * Cuts the near terrain grid down under a plan before the terrain is built, so floors laid at `levelAt(u, v)`
 * never have ground poking through them. `outline` is [[u, v], …] in frame F. The grid is coarse (about 31 m),
 * so every node within a cell of the outline is capped at the lowest level it could show through, less `drop`.
 */
export function settleUnder(terrain, F, outline, levelAt, drop = 0.8) {
  const g = terrain.near, cell = g.cell;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [u, v] of outline) { const [x, z] = F.W(u, v); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const c0 = Math.floor((x0 - cell + g.half) / cell), c1 = Math.ceil((x1 + cell + g.half) / cell);
  const r0 = Math.floor((z0 - cell + g.half) / cell), r1 = Math.ceil((z1 + cell + g.half) / cell);
  const on = (u, v, pad) => inPolygon(outline, u, v) || nearPolygon(outline, u, v, pad);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (c < 0 || r < 0 || c >= g.size || r >= g.size) continue;
    const [u, v] = F.L(-g.half + c * cell, -g.half + r * cell);
    if (!on(u, v, cell)) continue;
    let lv = Infinity;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const su = u + (i * cell) / 2, sv = v + (j * cell) / 2;
      if (on(su, sv, 1)) lv = Math.min(lv, levelAt(su, sv));
    }
    if (lv === Infinity) lv = levelAt(u, v);
    const k = r * g.size + c;
    g.h[k] = Math.min(g.h[k], lv - drop);
  }
}
