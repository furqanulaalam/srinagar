// Live weather from Open-Meteo (free, no key, CORS-enabled).
import { SRINAGAR } from '../core/geo.js';
import { save } from '../core/storage.js';

const HOURLY = ['temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'precipitation', 'rain', 'snowfall', 'snow_depth',
  'weather_code', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'visibility', 'wind_speed_10m',
  'wind_direction_10m', 'wind_gusts_10m', 'pressure_msl', 'is_day'];
const CURRENT = ['temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'is_day', 'precipitation', 'rain', 'showers',
  'snowfall', 'weather_code', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'pressure_msl',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'visibility'];

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
  latitude: SRINAGAR.lat, longitude: SRINAGAR.lon, elevation: SRINAGAR.elev,
  current: CURRENT.join(','), hourly: HOURLY.join(','),
  daily: 'temperature_2m_max,temperature_2m_min',
  timezone: 'GMT', past_days: 3, forecast_days: 7, wind_speed_unit: 'ms',
});
const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + new URLSearchParams({
  latitude: SRINAGAR.lat, longitude: SRINAGAR.lon, current: 'us_aqi,pm2_5,pm10', hourly: 'us_aqi,pm2_5', timezone: 'GMT', past_days: 1, forecast_days: 3,
});

const LS_KEY = 'srinagar-sim-weather-v1';
const gmt = (s) => Date.parse(s + 'Z');

export class OpenMeteo {
  constructor() {
    this.data = null; // { fetchedAt, current, hourly{time:[ms],...}, daily, aq }
    this.status = 'idle';
    this.error = null;
    this.listeners = new Set();
    try {
      const cached = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (cached && cached.hourly) { this.data = cached; this.status = 'cached'; }
    } catch { /* ignore */ }
  }
  onUpdate(fn) { this.listeners.add(fn); }
  async refresh() {
    this.status = 'loading';
    try {
      const [fRes, aRes] = await Promise.all([fetch(FORECAST_URL), fetch(AQ_URL).catch(() => null)]);
      if (!fRes.ok) throw new Error('forecast HTTP ' + fRes.status);
      const f = await fRes.json();
      let aq = null;
      if (aRes && aRes.ok) aq = await aRes.json();
      const hourly = { time: f.hourly.time.map(gmt) };
      for (const k of HOURLY) hourly[k] = f.hourly[k];
      if (aq?.hourly) {
        const aqT = aq.hourly.time.map(gmt);
        hourly.us_aqi = hourly.time.map((t) => nearest(aqT, aq.hourly.us_aqi, t));
        hourly.pm2_5 = hourly.time.map((t) => nearest(aqT, aq.hourly.pm2_5, t));
      }
      const daily = { time: f.daily.time.map((d) => gmt(d + 'T00:00')), tmax: f.daily.temperature_2m_max, tmin: f.daily.temperature_2m_min };
      this.data = {
        fetchedAt: Date.now(),
        current: { ...f.current, time: gmt(f.current.time), us_aqi: aq?.current?.us_aqi ?? null, pm2_5: aq?.current?.pm2_5 ?? null },
        hourly, daily,
        model: { lat: f.latitude, lon: f.longitude, elevation: f.elevation },
      };
      save(LS_KEY, JSON.stringify(this.data)); // a full or blocked store must not turn a good fetch into 'offline'
      this.status = 'live';
      this.error = null;
      console.info('[weather] Open-Meteo current:', this.data.current);
    } catch (e) {
      this.error = e.message;
      this.status = this.data ? 'cached' : 'offline';
      console.warn('[weather] fetch failed', e);
    }
    for (const fn of this.listeners) fn(this);
  }
  start() {
    this.refresh();
    setInterval(() => this.refresh(), 10 * 60 * 1000);
  }
  get range() {
    if (!this.data) return null;
    const t = this.data.hourly.time;
    return [t[0], t[t.length - 1]];
  }
  /** Interpolated record at epoch ms, or null if out of range. */
  sample(ms) {
    if (!this.data) return null;
    const H = this.data.hourly, t = H.time;
    if (ms < t[0] - 3600e3 || ms > t[t.length - 1] + 3600e3) return null;
    let i = Math.max(0, Math.min(t.length - 2, Math.floor((ms - t[0]) / 3600e3)));
    const f = Math.max(0, Math.min(1, (ms - t[i]) / (t[i + 1] - t[i])));
    // a gap in the series (air quality covers only ~4 of the 10 days; some models leave hours empty) stays a gap:
    // null arithmetic would read it as 0, i.e. perfectly clean air or zero visibility
    const lerpK = (k) => {
      const a = H[k]?.[i], b = H[k]?.[i + 1];
      if (a == null) return f >= 0.5 ? b ?? null : null;
      return b == null ? a : a + (b - a) * f;
    };
    const rec = {};
    for (const k of [...HOURLY, 'us_aqi', 'pm2_5']) rec[k] = lerpK(k);
    // wind direction: interpolate on circle
    const d0 = H.wind_direction_10m[i], d1 = H.wind_direction_10m[i + 1] ?? d0;
    let dd = ((d1 - d0 + 540) % 360) - 180;
    rec.wind_direction_10m = (d0 + dd * f + 360) % 360;
    rec.weather_code = f < 0.5 ? H.weather_code[i] : H.weather_code[i + 1];
    // min temperature over the preceding 72 h (for lake ice)
    let tmin = Infinity;
    for (let j = Math.max(0, i - 72); j <= i + 1 && j < t.length; j++) if (H.temperature_2m[j] != null) tmin = Math.min(tmin, H.temperature_2m[j]);
    rec.tminRecent = Number.isFinite(tmin) ? tmin : null;
    // live "current" block wins when close to now
    const c = this.data.current;
    if (c && Math.abs(ms - Date.now()) < 20 * 60e3 && Math.abs(c.time - Date.now()) < 2 * 3600e3) {
      for (const k of CURRENT) if (c[k] != null) rec[k] = c[k];
      if (c.us_aqi != null) rec.us_aqi = c.us_aqi;
      if (c.pm2_5 != null) rec.pm2_5 = c.pm2_5;
      rec.isCurrent = true;
    }
    return rec;
  }
}

function nearest(times, vals, t) {
  let best = null, bd = Infinity;
  for (let i = 0; i < times.length; i++) { const d = Math.abs(times[i] - t); if (d < bd) { bd = d; best = vals[i]; } }
  return bd < 3 * 3600e3 ? best : null;
}
