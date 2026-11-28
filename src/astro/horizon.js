// "Local" sunrise/sunset: when the sun's upper limb actually clears the terrain horizon as seen from the
// Dal shore — Zabarwan delays sunrise, the Pir Panjal advances sunset. Uses the baked DEM + earth curvature.
import { sunDirAt } from './sunmoon.js';
import { toWorld } from '../core/geo.js';

const R_EFF = 7.36e6;

export function horizonAltitudeDeg(terrain, x0, z0, h0, azDeg) {
  const az = (azDeg * Math.PI) / 180;
  const dx = Math.sin(az), dz = -Math.cos(az);
  let best = -5;
  for (let t = 60; t < 88000; t *= 1.025, t += 15) {
    const x = x0 + dx * t, z = z0 + dz * t;
    if (Math.abs(x) > terrain.far.half || Math.abs(z) > terrain.far.half) break;
    const h = terrain.heightAt(x, z) - (t * t) / (2 * R_EFF);
    const a = (Math.atan2(h - h0, t) * 180) / Math.PI;
    if (a > best) best = a;
  }
  return best;
}

const cache = new Map();
/** returns {rise, set} epoch ms of the sun's upper limb clearing / meeting the terrain horizon */
export function localSunEvents(terrain, events, dayKey) {
  if (cache.has(dayKey)) return cache.get(dayKey);
  const obs = toWorld(34.0885, 74.8415); // Boulevard, Dal shore near Nehru Park ghat
  const h0 = terrain.heightAt(obs.x, obs.z) + 2;
  const out = { rise: null, set: null, riseHorizon: null, setHorizon: null };
  const SEMI = 0.27;
  if (events?.sunrise) {
    for (let k = 0; k < 150; k++) {
      const ms = events.sunrise + k * 60e3;
      const s = sunDirAt(ms);
      const hz = horizonAltitudeDeg(terrain, obs.x, obs.z, h0, s.az);
      if (s.alt + SEMI > hz) { out.rise = ms; out.riseHorizon = hz; break; }
    }
  }
  if (events?.sunset) {
    for (let k = 0; k < 150; k++) {
      const ms = events.sunset - k * 60e3;
      const s = sunDirAt(ms);
      const hz = horizonAltitudeDeg(terrain, obs.x, obs.z, h0, s.az);
      if (s.alt + SEMI > hz) { out.set = ms; out.setHorizon = hz; break; }
    }
  }
  cache.set(dayKey, out);
  return out;
}
