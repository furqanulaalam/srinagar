// Simulation clock. Always reasons in IST (UTC+05:30) regardless of the viewer's timezone.
export const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export class SimClock {
  constructor() {
    this.live = true;
    this.speed = 1; // sim seconds per real second
    this.simMs = Date.now();
    this.listeners = new Set();
    const p = new URLSearchParams(location.search);
    if (p.get('t')) {
      const t = parseIST(p.get('t'));
      if (t) { this.simMs = t; this.live = false; }
    }
    if (p.get('speed')) { this.speed = parseFloat(p.get('speed')) || 1; this.live = false; }
  }
  tick(dtReal) {
    if (this.live) this.simMs = Date.now();
    else this.simMs += dtReal * 1000 * this.speed;
  }
  get date() { return new Date(this.simMs); }
  setTime(ms) { this.simMs = ms; this.live = false; this.emit(); }
  setLive() { this.live = true; this.speed = 1; this.simMs = Date.now(); this.emit(); }
  setSpeed(s) { this.speed = s; if (s !== 1) this.live = false; this.emit(); }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const f of this.listeners) f(this); }

  /** IST calendar fields */
  ist() { return istParts(this.simMs); }
}

export function istParts(ms) {
  const d = new Date(ms + IST_OFFSET_MS);
  const y = d.getUTCFullYear(), mo = d.getUTCMonth(), da = d.getUTCDate();
  const h = d.getUTCHours(), mi = d.getUTCMinutes(), s = d.getUTCSeconds();
  const start = Date.UTC(y, 0, 1);
  const doy = Math.floor((Date.UTC(y, mo, da) - start) / 86400000) + 1;
  return { year: y, month: mo, day: da, hour: h, minute: mi, second: s, doy, hourFrac: h + mi / 60 + s / 3600 };
}

/** parse "2026-11-25T17:10" (interpreted as IST) → epoch ms */
export function parseIST(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(str.trim());
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0), +(m[6] || 0)) - IST_OFFSET_MS;
}

export function fmtIST(ms, opts = { hour: '2-digit', minute: '2-digit' }) {
  if (ms == null || Number.isNaN(ms)) return '—';
  return new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', ...opts });
}
export function fmtISTDate(ms) {
  return new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
/** "YYYY-MM-DDTHH:MM" in IST, for datetime-local inputs */
export function toISTInput(ms) {
  const d = new Date(ms + IST_OFFSET_MS);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
