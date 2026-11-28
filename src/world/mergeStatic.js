// Collapses a hierarchy of static meshes into one mesh per (material, shadow flags, spatial tile).
// Landmarks are modelled from thousands of little boxes and cylinders; drawing them one by one cost
// several milliseconds of CPU per pass (main + reflection + shadow). Merged, they are a few dozen draws.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

const _rel = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3();

function needs(material) {
  const uv = !!(material.map || material.emissiveMap || material.roughnessMap || material.normalMap || material.alphaMap || material.aoMap);
  return { uv, color: !!material.vertexColors };
}

/**
 * @param {THREE.Object3D} root   subtree to merge (merged meshes are added back to it)
 * @param {object} opts           tile: spatial tile size in metres; keep(mesh) → true to leave a mesh alone
 */
export function mergeStatic(root, { tile = 1500, keep = () => false } = {}) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const buckets = new Map();
  const victims = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return;
    if (o.userData.dynamic || o.userData.flowerBed || keep(o)) return;
    if (!o.visible || o.morphTargetInfluences) return;
    for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible || p.userData.dynamic) return;
    o.getWorldPosition(_p);
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${Math.floor(_p.x / tile)},${Math.floor(_p.z / tile)}`;
    let b = buckets.get(key);
    if (!b) { b = { material: o.material, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, geos: [] }; buckets.set(key, b); }
    const need = needs(o.material);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name === 'position' || name === 'normal') continue;
      if (name === 'uv' && need.uv) continue;
      if (name === 'color' && need.color) continue;
      g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (need.uv && !g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (need.color && !g.attributes.color) {
      const c = new Float32Array(g.attributes.position.count * 3).fill(1);
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    }
    g.morphAttributes = {};
    g.clearGroups();
    _rel.multiplyMatrices(_inv, o.matrixWorld);
    g.applyMatrix4(_rel);
    if (_rel.determinant() < 0) flipWinding(g);
    b.geos.push(g);
    victims.push(o);
  });
  for (const o of victims) o.parent.remove(o);
  pruneEmpty(root);
  let made = 0;
  for (const b of buckets.values()) {
    // attribute sets must match within a bucket; they do because the bucket is keyed by material
    const merged = BufferGeometryUtils.mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const m = new THREE.Mesh(merged, b.material);
    m.castShadow = b.cast; m.receiveShadow = b.receive; m.renderOrder = b.order;
    m.matrixAutoUpdate = false;
    root.add(m);
    made++;
  }
  return { before: victims.length, after: made };
}

function flipWinding(g) {
  const keys = Object.keys(g.attributes);
  for (const k of keys) {
    const a = g.attributes[k], n = a.itemSize, arr = a.array;
    for (let i = 0; i < a.count; i += 3) {
      for (let c = 0; c < n; c++) { const t = arr[(i + 1) * n + c]; arr[(i + 1) * n + c] = arr[(i + 2) * n + c]; arr[(i + 2) * n + c] = t; }
    }
    a.needsUpdate = true;
  }
}

function pruneEmpty(o) {
  for (let i = o.children.length - 1; i >= 0; i--) {
    const c = o.children[i];
    pruneEmpty(c);
    if (c.type === 'Group' && c.children.length === 0 && !c.userData.dynamic) o.remove(c);
  }
}
