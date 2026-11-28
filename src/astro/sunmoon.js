import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { SRINAGAR, dirFromAzAlt } from '../core/geo.js';
import { IST_OFFSET_MS } from '../core/clock.js';

const observer = new A.Observer(SRINAGAR.lat, SRINAGAR.lon, SRINAGAR.elev);

export function bodyHorizon(body, date) {
  const eq = A.Equator(body, date, observer, true, true);
  const hor = A.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  return { az: hor.azimuth, alt: hor.altitude, ra: eq.ra, dec: eq.dec, dist: eq.dist };
}

/** Local apparent sidereal time in hours */
export function localSiderealHours(date) {
  return (((A.SiderealTime(date) + SRINAGAR.lon / 15) % 24) + 24) % 24;
}

const _v = new THREE.Vector3();
export class Astro {
  constructor() {
    this.sun = { az: 0, alt: 0, dir: new THREE.Vector3() };
    this.moon = { az: 0, alt: 0, dir: new THREE.Vector3(), phaseDeg: 0, illum: 0, name: '' };
    this.lst = 0;
    this.events = null;
    this._eventsDay = null;
    this._lastMoonMs = -1e15;
  }
  update(ms) {
    const date = new Date(ms);
    const s = bodyHorizon(A.Body.Sun, date);
    this.sun.az = s.az; this.sun.alt = s.alt;
    dirFromAzAlt(s.az, s.alt, this.sun.dir);
    const m = bodyHorizon(A.Body.Moon, date);
    this.moon.az = m.az; this.moon.alt = m.alt;
    dirFromAzAlt(m.az, m.alt, this.moon.dir);
    if (Math.abs(ms - this._lastMoonMs) > 10 * 60 * 1000) {
      this._lastMoonMs = ms;
      this.moon.phaseDeg = A.MoonPhase(date);
      this.moon.illum = A.Illumination(A.Body.Moon, date).phase_fraction;
      this.moon.name = moonPhaseName(this.moon.phaseDeg);
    }
    this.lst = localSiderealHours(date);
    const dayKey = Math.floor((ms + IST_OFFSET_MS) / 86400000);
    if (dayKey !== this._eventsDay) {
      this._eventsDay = dayKey;
      this.events = dayEvents(dayKey * 86400000 - IST_OFFSET_MS);
    }
    return this;
  }
}

/** Events for the IST calendar day starting at istMidnightMs */
export function dayEvents(istMidnightMs) {
  const start = new Date(istMidnightMs);
  const t = (x) => (x ? x.date.getTime() : null);
  const safe = (f) => { try { return f(); } catch { return null; } };
  const sunrise = t(safe(() => A.SearchRiseSet(A.Body.Sun, observer, +1, start, 1)));
  const sunset = t(safe(() => A.SearchRiseSet(A.Body.Sun, observer, -1, start, 1)));
  const noon = safe(() => A.SearchHourAngle(A.Body.Sun, observer, 0, start, +1));
  const dawn = t(safe(() => A.SearchAltitude(A.Body.Sun, observer, +1, start, 1, -6)));
  const dusk = t(safe(() => A.SearchAltitude(A.Body.Sun, observer, -1, start, 1, -6)));
  const golden = t(safe(() => A.SearchAltitude(A.Body.Sun, observer, -1, start, 1, 6)));
  const moonrise = t(safe(() => A.SearchRiseSet(A.Body.Moon, observer, +1, start, 1)));
  const moonset = t(safe(() => A.SearchRiseSet(A.Body.Moon, observer, -1, start, 1)));
  return {
    sunrise, sunset, dawn, dusk, goldenEvening: golden, moonrise, moonset,
    noon: noon ? noon.time.date.getTime() : null,
    noonAlt: noon ? noon.hor.altitude : null,
  };
}

export function moonPhaseName(deg) {
  const names = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
  return names[Math.round(deg / 45) % 8];
}
export function moonEmoji(deg) {
  return ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'][Math.round(deg / 45) % 8];
}

/** sun direction for an arbitrary time (used by horizon search) */
export function sunDirAt(ms, out = _v) {
  const s = bodyHorizon(A.Body.Sun, new Date(ms));
  return { dir: dirFromAzAlt(s.az, s.alt, out), alt: s.alt, az: s.az };
}
