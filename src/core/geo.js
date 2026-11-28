// Local tangent-plane projection (must match scripts/geo-common.mjs).
// World axes: +x = east, +y = up (metres above sea level), +z = south (three.js convention: -z is north).
export const ORIGIN = { lat: 34.095, lon: 74.835 };
const phi = (ORIGIN.lat * Math.PI) / 180;
export const M_PER_DEG_LAT = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
export const M_PER_DEG_LON = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);

/** Srinagar reference point used for astronomy & weather (city centre, Lal Chowk area) */
export const SRINAGAR = { lat: 34.0837, lon: 74.7973, elev: 1585 };

export function toWorld(lat, lon) {
  return { x: (lon - ORIGIN.lon) * M_PER_DEG_LON, z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT };
}
export function toLatLon(x, z) {
  return { lat: ORIGIN.lat - z / M_PER_DEG_LAT, lon: ORIGIN.lon + x / M_PER_DEG_LON };
}
/** baked data stores [x, north]; convert to world [x, z] */
export const nToZ = (n) => -n;

/** azimuth (deg, clockwise from north) + altitude (deg) → unit vector in world space */
export function dirFromAzAlt(azDeg, altDeg, out) {
  const az = (azDeg * Math.PI) / 180, alt = (altDeg * Math.PI) / 180;
  const c = Math.cos(alt);
  out.set(Math.sin(az) * c, Math.sin(alt), -Math.cos(az) * c);
  return out;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
