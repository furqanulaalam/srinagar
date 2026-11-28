// More of Srinagar: Nehru Park's island pavilion and the floating post office (the Jhelum riverfront is in
// jhelum.js, the timber shrines in shrines.js, the Hari Parbat slope shrines in hillshrines.js, the Boulevard
// ghats in ghats.js).
import * as THREE from 'three';
import { M, box, hipRoof, posts, windowBand, groundRange } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

export function buildExtraLandmarks(ctx) {
  const { app, P, group, by, hAt, lights, dynamic, exclusions, veg } = ctx;
  const { terrain } = app;
  const isW = (x, z) => terrain.isWater(x, z);

  /** group placed on a plinth that hides any slope under the footprint */
  const site = (x, z, w, d, ry, plinthMat = P.stone, extra = 1.2) => {
    const { lo, hi } = groundRange(hAt, x, z, w + 4, d + 4, ry);
    const g = new THREE.Group();
    g.position.set(x, hi + 0.15, z);
    g.rotation.y = ry;
    g.add(M(box(w + 4, hi - lo + extra + 0.15, d + 4), plinthMat, 0, -(hi - lo) - extra, 0, 0, false));
    group.add(g);
    return g;
  };
  const glowOf = (m, k) => dynamic.glow.push({ mat: m, k });

  // ---------------------------------------------------------------- materials unique to these buildings
  const carvedWood = mat({ color: '#4a2f1c', roughness: 0.7, detail: 'wood' });
  const greenRoof = mat({ color: '#2f6a45', roughness: 0.5, metalness: 0.45, detail: 'tin' });
  const whitePaint = mat({ color: '#efe9dc', roughness: 0.7, emissive: '#fff1d6', emissiveIntensity: 0 });
  glowOf(whitePaint, 0.25);

  // ---------------------------------------------------------------- Nehru Park: island pavilion & the floating post office
  {
    const l = by.nehrupark;
    if (!isW(l.x, l.z)) {
      const g = site(l.x, l.z, 26, 14, 0.5, P.stone, 0.8);
      g.add(M(box(24, 4.2, 12), P.whitewash, 0, 0, 0));
      windowBand(g, P.glass, 24.05, 12.05, 1, 2.4, 2.4);
      posts(g, carvedWood, 27, 15, 4, 2.7, 0.14, 0);
      g.add(M(hipRoof(29, 17, 3.4), greenRoof, 0, 4.2, 0));
      glowOf(whitePaint, 0.2);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, x = l.x + Math.cos(a) * 45, z = l.z + Math.sin(a) * 30;
        if (!isW(x, z)) { veg.add('chinar', x, z, 0.65 + (i % 3) * 0.08); lights.add(x + 4, hAt(x, z) + 3, z, '#ffd9a0', 0.55, 0); }
      }
      l.labelY = g.position.y; l.labelH = 16;
    }
    // floating post office (a heritage houseboat painted red)
    const po = toWorld(34.08928, 74.84453);
    if (isW(po.x, po.z)) dynamic.postOffice = { x: po.x, z: po.z };
  }
}
