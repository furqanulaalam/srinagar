import * as THREE from 'three';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Orbit camera with cinematic fly-to. */
export class ExploreMode {
  constructor(app) {
    this.app = app;
    this.name = 'explore';
    this.fly = null;
    this.focus = app.controls.target;
  }
  enter() {
    const c = this.app.controls;
    c.enabled = true;
    // when coming from another mode, re-target in front of the camera
    const cam = this.app.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const ground = this.app.terrain.heightAt(cam.position.x + dir.x * 300, cam.position.z + dir.z * 300);
    if (!this.keepTarget) c.target.set(cam.position.x + dir.x * 300, ground + 10, cam.position.z + dir.z * 300);
    this.keepTarget = false;
    c.update();
  }
  exit() { this.fly = null; this.app.controls.enabled = false; }
  /** fly to look at a world point from an azimuth/distance/height */
  flyToPoint(target, { dist = 600, height = 200, az = null, dur = 2.8 } = {}) {
    const cam = this.app.camera, c = this.app.controls;
    const from = cam.position.clone(), fromT = c.target.clone();
    let a = az == null ? Math.atan2(cam.position.x - target.x, cam.position.z - target.z) : (az * Math.PI) / 180;
    const to = new THREE.Vector3(target.x + Math.sin(a) * dist, target.y + height, target.z + Math.cos(a) * dist);
    const gy = this.app.terrain.heightAt(to.x, to.z) + 25;
    if (to.y < gy) to.y = gy;
    this.fly = { from, fromT, to, toT: target.clone(), t: 0, dur, arc: Math.min(1200, from.distanceTo(to) * 0.25) };
  }
  update(dt) {
    const c = this.app.controls;
    if (this.fly) {
      const f = this.fly;
      f.t += dt / f.dur;
      const k = ease(Math.min(1, f.t));
      this.app.camera.position.lerpVectors(f.from, f.to, k);
      this.app.camera.position.y += Math.sin(k * Math.PI) * f.arc;
      c.target.lerpVectors(f.fromT, f.toT, k);
      this.app.camera.lookAt(c.target);
      if (f.t >= 1) { this.fly = null; c.update(); }
      return;
    }
    if (this.autoRotate) { c.autoRotate = true; c.autoRotateSpeed = 0.35; } else c.autoRotate = false;
    c.update();
  }
}
