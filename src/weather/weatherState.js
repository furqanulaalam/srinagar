// Resolves the weather the simulation should show (live API → hourly forecast → climatology → playground override)
// and eases every visual parameter towards its target.
import { istParts } from '../core/clock.js';
import { hash2, clamp, lerp } from '../core/geo.js';
import { wmo } from './wmo.js';

// Srinagar monthly normals (approx. IMD 1991–2020): [tmax, tmin, wet days, mean cloud fraction, RH%]
const CLIMATE = [
  [7.2, -1.9, 7, 0.5, 80], [9.9, 0.3, 9, 0.55, 76], [15.0, 4.1, 11, 0.6, 70], [20.0, 7.7, 10, 0.55, 65],
  [25.0, 11.4, 9, 0.45, 60], [29.4, 15.5, 6, 0.35, 58], [30.0, 18.4, 8, 0.45, 70], [29.5, 18.0, 7, 0.4, 72],
  [27.7, 13.1, 4, 0.25, 70], [22.3, 6.3, 3, 0.15, 72], [15.2, 0.8, 2, 0.2, 78], [9.2, -1.4, 4, 0.4, 82],
];

export const PRESETS = {
  clear: { label: 'Clear', icon: '☀️', v: { cloudLow: 0, cloudMid: 0.02, cloudHigh: 0.1, rain: 0, snow: 0, visibility: 35000, wind: 2, code: 0, humidity: 50, aqi: 40 } },
  cloudy: { label: 'Fair-weather clouds', icon: '⛅', v: { cloudLow: 0.45, cloudMid: 0.25, cloudHigh: 0.35, rain: 0, snow: 0, visibility: 30000, wind: 4, code: 2, humidity: 55, aqi: 45 } },
  overcast: { label: 'Overcast', icon: '☁️', v: { cloudLow: 0.97, cloudMid: 0.8, cloudHigh: 0.5, rain: 0, snow: 0, visibility: 14000, wind: 3, code: 3, humidity: 75 } },
  rain: { label: 'Rain', icon: '🌧️', v: { cloudLow: 1, cloudMid: 0.95, cloudHigh: 0.6, rain: 4, snow: 0, visibility: 5000, wind: 5, code: 63, humidity: 95, tempMin: 5 } },
  storm: { label: 'Thunderstorm', icon: '⛈️', v: { cloudLow: 1, cloudMid: 1, cloudHigh: 0.8, rain: 14, snow: 0, visibility: 2500, wind: 11, gust: 20, code: 95, humidity: 96, tempMin: 9 } },
  snow: { label: 'Heavy snow', icon: '❄️', v: { cloudLow: 1, cloudMid: 1, cloudHigh: 0.7, rain: 0, snow: 2.5, visibility: 4200, wind: 2.5, code: 75, humidity: 96, tempMax: -1, snowDepth: 0.3 } },
  fog: { label: 'Dense fog', icon: '🌫️', v: { cloudLow: 0.3, cloudMid: 0.1, cloudHigh: 0.1, rain: 0, snow: 0, visibility: 180, wind: 0.3, code: 45, humidity: 99 } },
  mist: { label: 'Dal mist', icon: '🌁', v: { cloudLow: 0.05, cloudMid: 0.05, cloudHigh: 0.2, rain: 0, snow: 0, visibility: 9000, wind: 0.4, code: 1, humidity: 94, mist: 1 } },
};

const pct = (v) => (v == null ? null : v / 100);

const FIELDS = ['temp', 'feels', 'humidity', 'pressure', 'wind', 'gust', 'cloudLow', 'cloudMid', 'cloudHigh', 'rain', 'snow',
  'visibility', 'aqi', 'pm25', 'snowDepth', 'tminRecent', 'mist'];

export class WeatherState {
  constructor(api) {
    this.api = api;
    this.override = null; // preset key
    this.overrideExtra = {}; // e.g. forced temperature from season jump
    this.target = {};
    this.cur = null;
    this.windDir = 0; // deg FROM (meteorological)
    this._windDirTarget = 0;
    this.code = 0;
    this.source = 'climatology';
    this.isCurrent = false;
  }

  resolveTarget(ms, astro) {
    const p = istParts(ms);
    const rec = this.api.sample(ms);
    let t;
    if (rec) {
      this.source = rec.isCurrent ? 'live' : 'forecast';
      t = {
        temp: rec.temperature_2m, feels: rec.apparent_temperature ?? rec.temperature_2m, humidity: rec.relative_humidity_2m,
        pressure: rec.pressure_msl, wind: rec.wind_speed_10m, gust: rec.wind_gusts_10m ?? rec.wind_speed_10m * 1.5,
        cloudLow: pct(rec.cloud_cover_low), cloudMid: pct(rec.cloud_cover_mid), cloudHigh: pct(rec.cloud_cover_high),
        rain: Math.max(0, (rec.rain ?? 0) + (rec.showers ?? 0)), snow: Math.max(0, rec.snowfall ?? 0),
        visibility: rec.visibility ?? 20000, aqi: rec.us_aqi, pm25: rec.pm2_5, snowDepth: rec.snow_depth ?? 0,
        tminRecent: rec.tminRecent ?? rec.temperature_2m, mist: 0,
      };
      // an hour the feed leaves empty (air quality covers only ~4 of the 10 days) takes the climate normal for
      // it, so the haze doesn't read a gap as clean air; the AQI itself stays unknown and the HUD shows a dash.
      // (climatology() also sets the code and wind direction; the feed's own overwrite them just below)
      const gaps = Object.keys(t).filter((k) => k !== 'aqi' && !Number.isFinite(t[k]));
      if (gaps.length) { const clim = this.climatology(ms, p); for (const k of gaps) t[k] = clim[k]; }
      // precipitation total sometimes reported without type split
      if (t.rain === 0 && t.snow === 0 && rec.precipitation > 0) { if (t.temp < 1) t.snow = rec.precipitation * 0.7; else t.rain = rec.precipitation; }
      this._windDirTarget = rec.wind_direction_10m ?? 0;
      this.code = rec.weather_code ?? 0;
      this.isCurrent = !!rec.isCurrent;
    } else {
      this.source = 'climatology';
      t = this.climatology(ms, p);
      this.isCurrent = false;
    }
    // Natural Dal mist: calm, humid, cold mornings (radiation fog over the lake)
    if (astro) {
      const morning = astro.sun.alt > -8 && astro.sun.alt < 14 && p.hourFrac < 12;
      const night = astro.sun.alt < -8;
      const m = clamp((t.humidity - 82) / 12, 0, 1) * clamp((2.2 - t.wind) / 1.6, 0, 1) * clamp((12 - t.temp) / 6, 0, 1);
      t.mist = Math.max(t.mist, m * (morning ? 1 : night ? 0.55 : 0));
    }
    if (this.override && PRESETS[this.override]) {
      const v = PRESETS[this.override].v;
      Object.assign(t, {
        cloudLow: v.cloudLow, cloudMid: v.cloudMid, cloudHigh: v.cloudHigh, rain: v.rain, snow: v.snow,
        visibility: v.visibility, wind: v.wind, gust: v.gust ?? v.wind * 1.6, humidity: v.humidity, mist: v.mist ?? 0,
      });
      if (v.aqi != null) t.aqi = v.aqi;
      if (v.snowDepth != null) t.snowDepth = Math.max(t.snowDepth, v.snowDepth);
      if (v.tempMin != null) t.temp = Math.max(t.temp, v.tempMin);
      if (v.tempMax != null) t.temp = Math.min(t.temp, v.tempMax);
      t.feels = t.temp - t.wind * 0.6;
      this.code = v.code;
    }
    if (this.overrideExtra.temp != null) { t.temp = this.overrideExtra.temp; t.feels = t.temp - 1.5; }
    if (this.overrideExtra.tminRecent != null) t.tminRecent = this.overrideExtra.tminRecent;
    if (this.overrideExtra.snowDepth != null) t.snowDepth = this.overrideExtra.snowDepth;
    this.target = t;
    return t;
  }

  climatology(ms, p) {
    const m = p.month, mNext = (m + 1) % 12, f = (p.day - 1) / 30;
    const c = CLIMATE[m].map((v, i) => lerp(v, CLIMATE[mNext][i], f * 0.5));
    const dayKey = Math.floor(ms / 86400000);
    const r = hash2(dayKey, 7), r2 = hash2(dayKey, 13), r3 = hash2(Math.floor(ms / 3600000), 3);
    const wet = r < c[2] / 30;
    // diurnal temperature: min near sunrise (~6:30), max ~14:30
    const ph = Math.cos(((p.hourFrac - 14.5) / 24) * 2 * Math.PI);
    const temp = lerp(c[1], c[0], (ph + 1) / 2) + (r2 - 0.5) * 4 - (wet ? 3 : 0);
    const cloud = clamp(c[3] + (r - 0.5) * 0.8 + (wet ? 0.5 : 0), 0, 1);
    const precipRate = wet && r3 < 0.6 ? 0.5 + r3 * 3 : 0;
    const snowy = temp < 1.5;
    const code = precipRate > 0 ? (snowy ? 73 : 63) : cloud > 0.85 ? 3 : cloud > 0.4 ? 2 : cloud > 0.15 ? 1 : 0;
    this.code = code;
    this._windDirTarget = 290 + (r2 - 0.5) * 80;
    const winter = m === 11 || m <= 1;
    return {
      temp, feels: temp - 1, humidity: c[4] + (wet ? 15 : 0) - ph * 10, pressure: 1016, wind: 1.5 + r3 * 3, gust: 4 + r3 * 4,
      cloudLow: cloud * (wet ? 1 : 0.7), cloudMid: cloud * 0.6, cloudHigh: clamp(cloud + 0.2, 0, 1) * 0.5,
      rain: snowy ? 0 : precipRate, snow: snowy ? precipRate * 0.8 : 0, visibility: wet ? 5000 : winter ? 9000 : 25000,
      aqi: winter ? 140 : 55, pm25: winter ? 70 : 18, snowDepth: (m === 0 || m === 1) && r2 > 0.4 ? 0.1 : 0,
      tminRecent: c[1] - 1.5, mist: 0,
    };
  }

  /** ease current values towards target */
  update(dt, ms, astro) {
    const t = this.resolveTarget(ms, astro);
    if (!this.cur) { this.cur = { ...t }; this.windDir = this._windDirTarget; return this.cur; }
    const k = 1 - Math.exp(-dt / 2.5);
    for (const f of FIELDS) {
      const a = this.cur[f], b = t[f];
      if (b == null) continue;
      if (a == null) { this.cur[f] = b; continue; }
      const kk = f === 'snowDepth' ? 1 - Math.exp(-dt / 12) : k;
      this.cur[f] = a + (b - a) * kk;
    }
    if (t.aqi == null) this.cur.aqi = null; // no reading for this hour: the HUD shows a dash, not a stale number
    const dd = ((this._windDirTarget - this.windDir + 540) % 360) - 180;
    this.windDir = (this.windDir + dd * k + 360) % 360;
    return this.cur;
  }

  get kind() { return wmo(this.code).kind; }
  get thunder() { return this.code >= 95; }
  setOverride(key) { this.override = key; }
  /** jump straight to the target (after a time or season jump) instead of easing: snow would take ~40 s to melt */
  snap() { this.cur = null; }
}
