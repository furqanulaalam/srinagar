import * as THREE from 'three';
import { TOUR } from '../data/landmarks.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Cinematic guided tour: glide between landmarks, orbit slowly, show the story card. */
export class TourMode {
  constructor(app) {
    this.app = app;
    this.name = 'tour';
    this.focus = new THREE.Vector3();
    this.i = 0;
    this.paused = false;
  }
  enter() { this.i = 0; this.paused = false; this.goto(0); }
  exit() { this.app.ui?.hideCard(); }
  stop() { this.app.setMode('explore'); }
  next() { this.goto((this.i + 1) % TOUR.length); }
  prev() { this.goto((this.i - 1 + TOUR.length) % TOUR.length); }
  togglePause() { this.paused = !this.paused; }
  goto(i) {
    this.i = i;
    const l = this.app.landmarks.find((x) => x.id === TOUR[i]);
    if (!l) return;
    const cam = this.app.camera;
    const target = new THREE.Vector3(l.x, this.app.terrain.heightAt(l.x, l.z) + (l.id === 'dal' ? 0 : 12), l.z);
    if (l.id === 'dal') target.y = 1581;
    const v = l.view || { dist: 500, height: 160, az: 200 };
    this.leg = { from: cam.position.clone(), fromLook: this.look ? this.look.clone() : target.clone(), target, v, t: 0, dur: 5.5, orbit: (v.az * Math.PI) / 180, hold: 0 };
    this.app.ui?.showCard(l, { tour: true, index: i, total: TOUR.length });
  }
  posFor(leg, ang) {
    const { target, v } = leg;
    const p = new THREE.Vector3(target.x + Math.sin(ang) * v.dist, target.y + v.height, target.z + Math.cos(ang) * v.dist);
    const gy = this.app.terrain.heightAt(p.x, p.z) + 30;
    if (p.y < gy) p.y = gy;
    return p;
  }
  update(dt) {
    const leg = this.leg;
    if (!leg) return;
    const cam = this.app.camera;
    if (!this.paused) leg.t += dt;
    const k = ease(Math.min(1, leg.t / leg.dur));
    const orbitAng = leg.orbit + Math.max(0, leg.t - leg.dur * 0.6) * 0.05;
    const dest = this.posFor(leg, orbitAng);
    const pos = new THREE.Vector3().lerpVectors(leg.from, dest, k);
    pos.y += Math.sin(k * Math.PI) * Math.min(900, leg.from.distanceTo(dest) * 0.2);
    cam.position.copy(pos);
    this.look = new THREE.Vector3().lerpVectors(leg.fromLook, leg.target, Math.min(1, k * 1.4));
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    this.focus.copy(leg.target);
    if (!this.paused && leg.t > leg.dur + 13) this.next();
  }
}
