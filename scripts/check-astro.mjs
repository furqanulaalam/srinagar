// Prints today's (or a given date's) solar/lunar events for Srinagar in IST.
// usage: node scripts/check-astro.mjs [YYYY-MM-DD]
import * as A from 'astronomy-engine';

const LAT = 34.0837, LON = 74.7973, ELEV = 1585;
const obs = new A.Observer(LAT, LON, ELEV);
const arg = process.argv[2];
const day = arg ? new Date(`${arg}T00:00:00+05:30`) : new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }).split(',')[0] + ' 00:00 GMT+0530');
const fmt = (t) => t ? t.date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';

const rise = A.SearchRiseSet(A.Body.Sun, obs, +1, day, 1);
const set = A.SearchRiseSet(A.Body.Sun, obs, -1, day, 1);
const noon = A.SearchHourAngle(A.Body.Sun, obs, 0, day, +1);
const civD = A.SearchAltitude(A.Body.Sun, obs, +1, day, 1, -6);
const civE = A.SearchAltitude(A.Body.Sun, obs, -1, day, 1, -6);
const noonHor = A.Horizon(noon.time, obs, noon.hor.ra, noon.hor.dec, 'normal');
const phase = A.MoonPhase(new Date());
const illum = A.Illumination(A.Body.Moon, new Date());
const mrise = A.SearchRiseSet(A.Body.Moon, obs, +1, day, 1);
const mset = A.SearchRiseSet(A.Body.Moon, obs, -1, day, 1);

console.log(`Srinagar (${LAT}N ${LON}E) — ${day.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })} IST`);
console.log(`  civil dawn     ${fmt(civD)}`);
console.log(`  sunrise        ${fmt(rise)}`);
console.log(`  solar noon     ${fmt(noon.time)}   altitude ${noonHor.altitude.toFixed(2)}°`);
console.log(`  sunset         ${fmt(set)}`);
console.log(`  civil dusk     ${fmt(civE)}`);
console.log(`  moonrise       ${fmt(mrise)}   moonset ${fmt(mset)}`);
console.log(`  moon phase     ${phase.toFixed(1)}° (0=new, 180=full), illuminated ${(illum.phase_fraction * 100).toFixed(0)}%`);
