// Flocks of birds wheeling over the Dal by day (simple boids, wings flap in the vertex shader).
import * as THREE from 'three';
import { mat } from './materials.js';
import { toWorld, mulberry32 } from '../core/geo.js';

export class Birds {
  constructor(app, count = 90) {
    this.app = app;
    const g = new THREE.BufferGeometry();
    // body + two wings as a single strip; wing tips flagged in aWing
    const v = [0.35, 0, 0, -0.35, 0, 0.08, -0.35, 0, -0.08, 0, 0, 0, -0.1, 0, 0.9, 0.12, 0, 0, 0, 0, 0, 0.12, 0, 0, -0.1, 0, -0.9];
    const w = [0, 0, 0, 0, 1, 0, 0, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(w, 1));
    g.computeVertexNormals();
    const m = mat({ color: '#1d1b1a', roughness: 1, side: THREE.DoubleSide }, (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWing; uniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = uTime * 11.0 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
          transformed.y += aWing * sin(ph) * 0.55;`);
    });
    this.mesh = new THREE.InstancedMesh(g, m, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    const rnd = mulberry32(5);
    const c = toWorld(34.108, 74.856);
    this.home = new THREE.Vector3(c.x, 1700, c.z);
    this.b = [];
    for (let i = 0; i < count; i++) {
      const flock = i % 3;
      this.b.push({
        p: new THREE.Vector3(c.x + (rnd() - 0.5) * 300 + flock * 600, 1640 + rnd() * 60, c.z + (rnd() - 0.5) * 300 - flock * 500),
        v: new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(8), flock, s: 0.7 + rnd() * 0.5,
      });
    }
    this.goals = [0, 1, 2].map(() => new THREE.Vector3());
    this.t = 0;
  }
  update(dt, dayFactor) {
    this.t += dt;
    this.mesh.visible = dayFactor > 0.15;
    if (!this.mesh.visible) return;
    const { terrain } = this.app;
    for (let f = 0; f < 3; f++) {
      const a = this.t * (0.05 + f * 0.013) + f * 2;
      this.goals[f].set(this.home.x + Math.cos(a) * (900 + f * 300), 1640 + 40 * Math.sin(a * 2.3), this.home.z + Math.sin(a * 1.3) * (1100 - f * 200));
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(1, 0, 0);
    const center = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], cnt = [0, 0, 0], d2 = new THREE.Vector3();
    for (const b of this.b) { center[b.flock].add(b.p); cnt[b.flock]++; }
    for (let f = 0; f < 3; f++) center[f].multiplyScalar(1 / Math.max(1, cnt[f]));
    this.b.forEach((b, i) => {
      const acc = tmp.copy(this.goals[b.flock]).sub(b.p).multiplyScalar(0.004);
      acc.add(d2.subVectors(center[b.flock], b.p).multiplyScalar(0.01));
      for (let k = 0; k < 6; k++) {
        const o = this.b[(i + k * 7 + 1) % this.b.length];
        const d = b.p.distanceToSquared(o.p);
        if (d < 36 && d > 0) acc.add(d2.subVectors(b.p, o.p).multiplyScalar(0.6 / d));
      }
      const gy = terrain.heightAt(b.p.x, b.p.z) + 25;
      if (b.p.y < gy) acc.y += (gy - b.p.y) * 0.2;
      b.v.addScaledVector(acc, dt * 10);
      const sp = b.v.length();
      if (sp > 14) b.v.multiplyScalar(14 / sp);
      if (sp < 7) b.v.multiplyScalar(7 / Math.max(sp, 0.01));
      b.p.addScaledVector(b.v, dt);
      q.setFromUnitVectors(fwd, tmp.copy(b.v).normalize());
      m.compose(b.p, q, s.setScalar(b.s));
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
