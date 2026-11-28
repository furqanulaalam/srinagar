// Shared projection constants for bake scripts and the client (kept in sync with src/core/geo.js)
export const ORIGIN = { lat: 34.095, lon: 74.835 };
const phi = (ORIGIN.lat * Math.PI) / 180;
export const M_PER_DEG_LAT = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
export const M_PER_DEG_LON = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);

/** lat/lon → local metres, x = east, n = north */
export function project(lat, lon) {
  return [(lon - ORIGIN.lon) * M_PER_DEG_LON, (lat - ORIGIN.lat) * M_PER_DEG_LAT];
}
export function unproject(x, n) {
  return [ORIGIN.lat + n / M_PER_DEG_LAT, ORIGIN.lon + x / M_PER_DEG_LON];
}

export const NEAR = { half: 16000, size: 1024 };
export const FAR = { half: 90000, size: 512 };
export const MASK = { size: 2048 };
