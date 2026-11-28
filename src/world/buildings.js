// OpenStreetMap footprints (extruded, pitched tin roofs where rectangular) + procedural Kashmiri houses
// filling residential land use where OSM has no footprints.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../core/uniforms.js';
import { buildingMaterial } from './materials.js';
import { mulberry32, hash2 } from '../core/geo.js';
import { inPolygon, nearPolygon } from './landmarks/kit.js';

const WALL_COLORS = ['#7d4431', '#8b5038', '#94573d', '#9a5c40', '#a36d4f', '#6e3d2c', '#b59a7c', '#a89880', '#8f8a82', '#7a6f63', '#7a4632', '#b8a183'].map((c) => new THREE.Color(c));
const ROOF_COLORS = ['#2f5c42', '#3b6e4c', '#7b2a23', '#953a2c', '#2d4f73', '#9aa3a8', '#b9bec2', '#5a2f2c', '#3d5a3a', '#7f8a8f', '#a33c2a'].map((c) => new THREE.Color(c));

export function buildBuildings(app, exclusions) {
  const { terrain, osm, quality } = app;
  const group = new THREE.Group();
  group.name = 'buildings';
  const rnd = mulberry32(1585);
  const wallMat = buildingMaterial(U, { instanced: false });
  const roofMat = buildingMaterial(U, { instanced: false, roof: true });

  // ---------------- OSM footprints → merged geometry per 2 km tile
  const tiles = new Map();
  const tileOf = (x, z) => `${Math.floor(x / 2000)},${Math.floor(z / 2000)}`;
  const occupied = new Map(); // coarse spatial hash for procedural fill avoidance
  const occKey = (x, z) => `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
  for (const b of osm.buildings) {
    const pts = [];
    for (let i = 0; i < b.p.length; i += 2) pts.push(new THREE.Vector2(b.p[i], -b.p[i + 1]));
    if (pts.length < 3) continue;
    let cx = 0, cz = 0;
    for (const p of pts) { cx += p.x; cz += p.y; }
    cx /= pts.length; cz /= pts.length;
    if (exclusions.some((e) => !e.procOnly && (e.test ? e.test(cx, cz) : e.poly ? inPolygon(e.poly, cx, cz) : (e.x - cx) ** 2 + (e.z - cz) ** 2 < e.r * e.r * 0.5))) continue;
    let base = Infinity;
    for (const p of pts) base = Math.min(base, terrain.heightAt(p.x, p.y));
    const levels = b.l || (b.t === 'house' || b.t === 'yes' ? 2 + Math.floor(rnd() * 2) : b.t === 'commercial' || b.t === 'hospital' ? 3 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2));
    const h = b.h || levels * 3.1 + 0.6;
    const wc = WALL_COLORS[Math.floor(rnd() * WALL_COLORS.length)];
    const rc = ROOF_COLORS[Math.floor(rnd() * ROOF_COLORS.length)];
    const parts = footprintGeometry(pts, base - 1.5, base + h, wc, rc);
    if (!parts) continue;
    const key = tileOf(cx, cz);
    if (!tiles.has(key)) tiles.set(key, { walls: [], roofs: [] });
    tiles.get(key).walls.push(parts.walls);
    tiles.get(key).roofs.push(parts.roof);
    // mark occupied cells
    const bb = new THREE.Box2().setFromPoints(pts);
    for (let x = bb.min.x; x <= bb.max.x; x += 8) for (let z = bb.min.y; z <= bb.max.y; z += 8) occupied.set(occKey(x, z), 1);
  }
  for (const [, t] of tiles) {
    const w = BufferGeometryUtils.mergeGeometries(t.walls, false);
    const r = BufferGeometryUtils.mergeGeometries(t.roofs, false);
    if (w) { const m = new THREE.Mesh(w, wallMat); m.castShadow = m.receiveShadow = true; group.add(m); }
    if (r) { const m = new THREE.Mesh(r, roofMat); m.castShadow = m.receiveShadow = true; group.add(m); }
  }

  // ---------------- procedural houses (instanced, per 1.5 km tile)
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const roofG = hipRoofGeometry();
  const instWall = buildingMaterial(U, { instanced: true });
  const instRoof = buildingMaterial(U, { instanced: true, roof: true });
  const T = 1500;
  const buckets = new Map();
  const n = terrain.near;
  const step = 15;
  const m = {};
  let placed = 0;
  const maxHouses = quality.houses;
  const cand = [];
  for (let z = -n.half + 200; z < n.half - 200; z += step) {
    for (let x = -n.half + 200; x < n.half - 200; x += step) {
      const jx = x + (hash2(x, z) - 0.5) * step * 0.6, jz = z + (hash2(z, x) - 0.5) * step * 0.6;
      terrain.maskAt(jx, jz, m);
      if (m.water > 0.05 || m.road > 0.25) continue;
      const pUrban = Math.max(0, (m.urban - 0.22) / 0.6);
      const pVillage = m.farm < 0.5 && m.trees < 0.4 ? 0.012 : 0;
      const p = Math.min(0.92, pUrban * 0.95 + pVillage);
      if (hash2(jx * 7.1, jz * 3.3) > p) continue;
      cand.push(jx, jz);
    }
  }
  // thin out uniformly if over budget
  const keep = Math.min(1, maxHouses / (cand.length / 2));
  const tmpM = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < cand.length; i += 2) {
    if (rnd() > keep) continue;
    const x = cand[i], z = cand[i + 1];
    if (occupied.has(occKey(x, z))) continue;
    if (exclusions.some((e) => (e.test ? e.test(x, z) : e.poly ? inPolygon(e.poly, x, z) || nearPolygon(e.poly, x, z, e.pad ?? 8) : (e.x - x) ** 2 + (e.z - z) ** 2 < e.r * e.r))) continue;
    const nrm = terrain.normalAt(x, z);
    if (nrm.y < 0.93) continue;
    const y = terrain.heightAt(x, z);
    if (y > 1900) continue;
    // neighbourhood-aligned orientation (old-city lanes run in patches)
    const ang = Math.floor(hash2(Math.floor(x / 120), Math.floor(z / 120)) * 4) * (Math.PI / 2) + (hash2(Math.floor(x / 400), 9) - 0.5) * 0.6 + (rnd() - 0.5) * 0.12;
    const w = 7 + rnd() * 6, d = 7 + rnd() * 5;
    const floors = rnd() < 0.15 ? 1 : rnd() < 0.7 ? 2 : 3;
    const h = floors * 3.1 + 0.4;
    const key = `${Math.floor(x / T)},${Math.floor(z / T)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ x, y, z, ang, w, d, h, wc: WALL_COLORS[Math.floor(rnd() * WALL_COLORS.length)], rc: ROOF_COLORS[Math.floor(rnd() * ROOF_COLORS.length)], rh: 1.6 + rnd() * 1.6 });
    placed++;
  }
  // Per tile: full detail close up (walls + tin roofs, shadow casting), a single-draw combined house
  // further out, and a thinned-out combined house beyond that. The city reads the same from afar at a
  // fraction of the vertex cost (it was ~5 M vertices per pass before).
  const chimneys = [];
  const farGeo = combinedHouseGeometry();
  const farMat = buildingMaterial(U, { instanced: true, combined: true });
  const [dNear, dFar] = quality.name === 'low' ? [1300, 4500] : quality.name === 'medium' ? [1700, 6000] : [2100, 7500];
    for (const [key, list] of buckets) {
    // shuffle so the thinned far level is a random subset
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = list[i]; list[i] = list[j]; list[j] = t; }
    const [kx, kz] = key.split(',').map(Number);
    const c = new THREE.Vector3((kx + 0.5) * T, 0, (kz + 0.5) * T);
    c.y = terrain.heightAt(c.x, c.z);
    const wm = new THREE.InstancedMesh(box, instWall, list.length);
    const rm = new THREE.InstancedMesh(roofG, instRoof, list.length);
    const fm = new THREE.InstancedMesh(farGeo, farMat, list.length);
    const roofCol = new Float32Array(list.length * 3);
    list.forEach((b, i) => {
      q.setFromAxisAngle(yAxis, b.ang);
      pos.set(b.x - c.x, b.y - 1.2 - c.y, b.z - c.z); s.set(b.w, b.h + 1.2, b.d);
      tmpM.compose(pos, q, s);
      wm.setMatrixAt(i, tmpM); fm.setMatrixAt(i, tmpM);
      wm.setColorAt(i, b.wc); fm.setColorAt(i, b.wc);
      pos.set(b.x - c.x, b.y + b.h - c.y, b.z - c.z); s.set(b.w + 0.9, b.rh, b.d + 0.9);
      rm.setMatrixAt(i, tmpM.compose(pos, q, s));
      rm.setColorAt(i, b.rc);
      roofCol[i * 3] = b.rc.r; roofCol[i * 3 + 1] = b.rc.g; roofCol[i * 3 + 2] = b.rc.b;
      if (rnd() < 0.07 && chimneys.length < 3600) chimneys.push([b.x + (rnd() - 0.5) * b.w * 0.4, b.y + b.h + b.rh * 0.75, b.z + (rnd() - 0.5) * b.d * 0.4]);
    });
    const roofAttr = new THREE.InstancedBufferAttribute(roofCol, 3);
    fm.geometry = farGeo.clone(); // per-tile so the instanced roof-colour attribute can live on it
    fm.geometry.setAttribute('aRoofCol', roofAttr);
    // thinned level shares every buffer with fm, it just draws fewer instances
    const thin = new THREE.InstancedMesh(fm.geometry, farMat, list.length);
    thin.instanceMatrix = fm.instanceMatrix; thin.instanceColor = fm.instanceColor;
    thin.count = Math.ceil(list.length * 0.45);
    for (const im of [wm, rm]) { im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); }
    for (const im of [fm, thin]) { im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); }
    const near = new THREE.Group(); near.add(wm, rm);
    const lod = new THREE.LOD();
    lod.position.copy(c);
    lod.addLevel(near, 0);
    lod.addLevel(fm, dNear);
    lod.addLevel(thin, dFar);
    lod.updateMatrix(); lod.matrixAutoUpdate = false;
    group.add(lod);
  }
  group.userData.chimneys = chimneys;
  console.info(`[buildings] OSM ${osm.buildings.length}, procedural ${placed}`);
  return group;
}

/** far-LOD house: open-bottomed unit box (y 0..1) with a low hipped roof on top; roof verts flagged */
function combinedHouseGeometry() {
  const walls = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  // drop the bottom face (never visible)
  const wp = walls.attributes.position, wn = walls.attributes.normal;
  const keepP = [], keepN = [];
  for (let i = 0; i < wp.count; i += 3) {
    if (wn.getY(i) < -0.5) continue;
    for (let k = 0; k < 3; k++) { keepP.push(wp.getX(i + k), wp.getY(i + k), wp.getZ(i + k)); keepN.push(wn.getX(i + k), wn.getY(i + k), wn.getZ(i + k)); }
  }
  const roof = hipRoofGeometry();
  roof.scale(1.08, 0.28, 1.08).translate(0, 1, 0);
  const rp = roof.attributes.position, rn = roof.attributes.normal;
  const P = keepP.slice(), N = keepN.slice(), R = new Array(keepP.length / 3).fill(0);
  for (let i = 0; i < rp.count; i++) { P.push(rp.getX(i), rp.getY(i), rp.getZ(i)); N.push(rn.getX(i), rn.getY(i), rn.getZ(i)); R.push(1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aRoof', new THREE.Float32BufferAttribute(R, 1));
  g.computeBoundingSphere();
  return g;
}

/** unit hipped roof: base 1×1 at y=0, ridge along x at y=1 */
function hipRoofGeometry() {
  const r = 0.28; // ridge half-length
  const v = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5, // base 0..3
    -r, 1, 0, r, 1, 0, // ridge 4,5
  ];
  const idx = [0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** walls + roof for an arbitrary footprint; vertex colours + aBase */
function footprintGeometry(pts, y0, y1, wallC, roofC) {
  // ensure CCW
  if (THREE.ShapeUtils.isClockWise(pts)) pts = pts.slice().reverse();
  const wp = [], wn = [], wcol = [], wb = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dz = b.y - a.y, L = Math.hypot(dx, dz);
    if (L < 0.3) continue;
    const nx = dz / L, nz = -dx / L; // outward for CCW in x/z (z = south)
    const quad = [a.x, y0, a.y, b.x, y0, b.y, b.x, y1, b.y, a.x, y0, a.y, b.x, y1, b.y, a.x, y1, a.y];
    wp.push(...quad);
    for (let k = 0; k < 6; k++) { wn.push(nx, 0, nz); wcol.push(wallC.r, wallC.g, wallC.b); wb.push(y0 + 1.5); }
  }
  if (!wp.length) return null;
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  walls.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
  walls.setAttribute('color', new THREE.Float32BufferAttribute(wcol, 3));
  walls.setAttribute('aBase', new THREE.Float32BufferAttribute(wb, 1));
  // fix winding so normals face out (flip if needed)
  fixWinding(walls);

  // roof: pitched hip on the oriented bounding rectangle if the footprint is nearly rectangular
  const obb = orientedRect(pts);
  if (obb && obb.d > obb.w) { const t = obb.w; obb.w = obb.d; obb.d = t; obb.ang += Math.PI / 2; }
  let roof;
  const area = Math.abs(THREE.ShapeUtils.area(pts));
  if (obb && area / (obb.w * obb.d) > 0.82 && Math.min(obb.w, obb.d) < 26) {
    const g = hipRoofGeometry();
    const rh = Math.min(obb.w, obb.d) * 0.32;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(obb.cx, y1, obb.cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -obb.ang), new THREE.Vector3(obb.w + 0.8, rh, obb.d + 0.8));
    g.applyMatrix4(m);
    roof = g;
  } else {
    const shape = new THREE.Shape(pts);
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(Math.PI / 2);
    g.translate(0, y1, 0);
    // ShapeGeometry in x/y → after rotateX(+90°) y→z; our pts are (x, z) so this maps correctly
    roof = g.toNonIndexed();
    const p = roof.attributes.position;
    const nrm = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) nrm[i * 3 + 1] = 1;
    roof.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    roof.deleteAttribute('uv');
    fixWinding(roof, true);
  }
  const rc = new Float32Array(roof.attributes.position.count * 3);
  for (let i = 0; i < rc.length; i += 3) { rc[i] = roofC.r; rc[i + 1] = roofC.g; rc[i + 2] = roofC.b; }
  roof.setAttribute('color', new THREE.BufferAttribute(rc, 3));
  roof.setAttribute('aBase', new THREE.BufferAttribute(new Float32Array(roof.attributes.position.count).fill(y0 + 1.5), 1));
  if (roof.attributes.uv) roof.deleteAttribute('uv');
  return { walls, roof };
}

function fixWinding(g, up = false) {
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3(), vn = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    fn.subVectors(b, a).cross(c.clone().sub(a));
    vn.fromArray(n, i);
    if (fn.dot(vn) < 0) {
      for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    }
  }
}

function orientedRect(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const c = Math.cos(-ang), s = Math.sin(-ang);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of pts) {
      const u = p.x * c - p.y * s, v = p.x * s + p.y * c;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      const ci = Math.cos(ang), si = Math.sin(ang);
      best = { area, ang, w: maxU - minU, d: maxV - minV, cx: cu * ci - cv * si, cz: cu * si + cv * ci };
    }
  }
  return best;
}
