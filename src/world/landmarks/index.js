// Procedural models of Srinagar's landmarks, placed at their OpenStreetMap positions on the real terrain.
import * as THREE from 'three';
import { LANDMARKS } from '../../data/landmarks.js';
import { toWorld } from '../../core/geo.js';
import { palette } from '../materials.js';
import { U } from '../../core/uniforms.js';

import { M, box } from './kit.js';
import { buildExtraLandmarks } from './extra.js';
import { buildSchools } from './schools.js';
import { buildPariMahal } from './parimahal.js';
import { buildMughalGardens } from './mughal.js';
import { buildGhats, onPromenade } from './ghats.js';
import { isForeshore } from '../foreshore.js';
import { buildHazratbal } from './hazratbal.js';
import { buildShankaracharya } from './shankaracharya.js';
import { buildJamia } from './jamia.js';
import { buildHariParbat, plantHill } from './hariparbat.js';
import { buildMakhdoom } from './makhdoom.js';
import { buildGhantaGhar, drawClock } from './ghantaghar.js';
import { buildSherGarhi } from './shergarhi.js';
import { buildZeroBridge, isZeroBridge } from './zerobridge.js';
import { buildDal } from './dal.js';
import { buildTulip } from './tulip.js';
import { buildShrines } from './shrines.js';
import { buildHillShrines } from './hillshrines.js';
import { buildJhelum } from './jhelum.js';
import { buildUniversity } from './university.js';

export function resolveLandmarks(osm) {
  return LANDMARKS.map((l) => {
    const o = l.osm && osm.landmarks[l.osm];
    const w = o ? { x: o.xy[0], z: -o.xy[1] } : toWorld(l.lat, l.lon);
    return { ...l, x: w.x, z: w.z };
  });
}

export function buildLandmarks(app, veg, lights) {
  const { terrain, osm } = app;
  const P = palette();
  const group = new THREE.Group();
  group.name = 'landmarks';
  const L = resolveLandmarks(osm);
  const by = Object.fromEntries(L.map((l) => [l.id, l]));
  const exclusions = L.filter((l) => l.r > 0).map((l) => ({ x: l.x, z: l.z, r: l.r }));
  const hAt = (x, z) => terrain.heightAt(x, z);
  const dynamic = { clocks: [], fountains: [], glow: [] };

  // each landmark builds on its own: one that throws is logged and left out, and the rest of the city still stands
  const guard = (name, fn) => { try { fn(); } catch (e) { console.error(`[landmarks] ${name} failed`, e); } };

  // ------------------------------------------------ the icons: Hazratbal, Shankaracharya, Jamia Masjid (own modules)
  guard('buildHazratbal', () => buildHazratbal({ P, group, by, hAt, isWater: (x, z) => terrain.isWater(x, z), veg, lights, dynamic, exclusions }));
  guard('buildUniversity', () => buildUniversity({ P, group, by, hAt, veg, lights, dynamic, exclusions }));
  guard('buildShankaracharya', () => buildShankaracharya({ P, group, by, hAt, veg, lights, dynamic }));
  guard('buildJamia', () => buildJamia({ P, group, by, hAt, veg, lights, dynamic, exclusions }));

  // ------------------------------------------------ Hari Parbat: the fort, Akbar's wall and its gates, Makhdoom Sahib
  guard('buildHariParbat', () => buildHariParbat({ P, group, by, hAt, isWater: (x, z) => terrain.isWater(x, z), veg, lights, dynamic, exclusions }));
  guard('buildMakhdoom', () => buildMakhdoom({ P, group, by, hAt, veg, lights, dynamic, exclusions }));

  // ------------------------------------------------ the Dal: floating gardens and hamlets, lotus beds, Char Chinar (dal.js)
  guard('buildDal', () => buildDal({ P, group, by, hAt, veg, lights, dynamic, exclusions }));

  // ------------------------------------------------ Mughal gardens: Nishat, Shalimar, Cheshme Shahi (mughal.js)
  guard('buildMughalGardens', () => buildMughalGardens({ P, group, by, hAt, veg, lights, dynamic, exclusions }));

  // ------------------------------------------------ Pari Mahal (parimahal.js)
  guard('buildPariMahal', () => buildPariMahal({ P, group, by, hAt, veg, lights, dynamic }));

  // ------------------------------------------------ city centre: Ghanta Ghar, Sher Garhi, Zero Bridge (own modules)
  guard('buildGhantaGhar', () => buildGhantaGhar({ P, group, by, hAt, veg, lights, dynamic, exclusions }));
  guard('buildSherGarhi', () => buildSherGarhi({ P, group, by, hAt, isWater: (x, z) => terrain.isWater(x, z), veg, lights, dynamic, exclusions }));
  guard('buildZeroBridge', () => buildZeroBridge({ P, group, by, hAt, isWater: (x, z) => terrain.isWater(x, z), osm, lights, dynamic }));

  // ------------------------------------------------ bridges (all OSM bridges; Zero Bridge has its own model)
  for (const r of osm.roads) {
    if (!r.bridge || (app.foreshoreBuilt && isForeshore(r.name)) || isZeroBridge(r.name)) continue; // Foreshore bridges are part of the road model
    const pts = [];
    for (let i = 0; i < r.pts.length; i += 2) pts.push(new THREE.Vector3(r.pts[i], 0, -r.pts[i + 1]));
    if (pts.length < 2) continue;
    const endsH = Math.max(hAt(pts[0].x, pts[0].z), hAt(pts[pts.length - 1].x, pts[pts.length - 1].z));
    const deckY = endsH + 0.8;
    const m = P.stone;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      if (len < 0.5) continue;
      const ry = -Math.atan2(b.z - a.z, b.x - a.x);
      const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
      group.add(M(box(len + 0.3, 0.9, r.w + 2), m, cx, deckY - 0.9, cz, ry));
      for (const side of [-1, 1]) {
        const off = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x).normalize().multiplyScalar((r.w / 2 + 0.9) * side);
        group.add(M(box(len + 0.3, 1.1, 0.25), P.limestone, cx + off.x, deckY, cz + off.z, ry, false));
      }
      if (terrain.isWater(cx, cz)) group.add(M(box(2, deckY - hAt(cx, cz) + 3, r.w + 2.5), m, cx, hAt(cx, cz) - 3, cz, ry));
    }
  }

  // ------------------------------------------------ Tulip Garden (tulip.js; blooms late March – April)
  guard('buildTulip', () => buildTulip({ P, group, by, hAt, veg, lights, dynamic, exclusions }));

  // ------------------------------------------------ Badamwari almond orchard (Naseem Bagh is part of the university, university.js)
  {
    const bw = app.osm.landmarks['Badam Waari'];
    if (bw) {
      const cx = bw.xy[0], cz = -bw.xy[1];
      for (let i = 0; i < 14; i++) for (let j = 0; j < 9; j++) {
        const x = cx + (i - 7) * 8 + Math.sin(j) * 1.5, z = cz + (j - 4.5) * 8;
        if (!terrain.isWater(x, z)) veg.add('orchard', x, z, 0.9);
      }
      exclusions.push({ x: cx, z: cz, r: 70 });
    }
  }

  // ------------------------------------------------ Boulevard street lamps
  for (const r of osm.roads) {
    if (!/boulevard/i.test(r.name)) continue;
    for (let i = 0; i + 3 < r.pts.length; i += 2) {
      const ax = r.pts[i], az = -r.pts[i + 1], bx = r.pts[i + 2], bz = -r.pts[i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < len; t += 32) {
        const x = ax + ((bx - ax) * t) / len, z = az + ((bz - az) * t) / len;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (const side of [-1, 1]) {
          const px = x + nx * (r.w / 2 + 1.5) * side, pz = z + nz * (r.w / 2 + 1.5) * side;
          if (terrain.isWater(px, pz) || onPromenade(px, pz, 4)) continue;
          lights.add(px, hAt(px, pz) + 6.5, pz, '#ffbf6b', 0.7, 0);
        }
      }
    }
  }

  guard('buildExtraLandmarks', () => buildExtraLandmarks({ app, P, group, by, hAt, veg, lights, dynamic, exclusions }));
  guard('buildShrines', () => buildShrines({ app, P, group, by, hAt, veg, lights, dynamic, exclusions })); // Khanqah-e-Moula, Dastgeer Sahib, Aali Masjid
  guard('buildHillShrines', () => buildHillShrines({ P, group, by, hAt, veg, lights, dynamic, exclusions })); // Sharika Devi, Akhund Mullah Shah, Chatti Patshahi
  guard('buildJhelum', () => buildJhelum({ app, P, group, by, hAt, veg, lights, dynamic, exclusions })); // Pathar Masjid, Budshah's tomb, Raghunath Mandir
  guard('plantHill', () => plantHill(veg, [by.sharika, by.akhund, by.chattipatshahi].filter(Boolean))); // after the slope shrines have registered their keep-outs
  guard('buildGhats', () => buildGhats({ P, group, by, lights, dynamic, exclusions, veg }));
  guard('buildSchools', () => buildSchools({ app, P, group, by, hAt, veg, lights, dynamic, exclusions }));

  return { group, exclusions, dynamic, landmarks: L };
}

const SOIL = new THREE.Color('#4a3a2a');
/** per-frame updates for landmark details (clock hands, floodlights, flower beds) */
export function updateLandmarks(dyn, ms, season) {
  for (const c of dyn.clocks) {
    const minute = Math.floor(ms / 60000);
    if (minute !== c.last) {
      c.last = minute;
      drawClock(c.canvas, ms);
      c.tex.needsUpdate = true;
    }
    c.mat.emissiveIntensity = U.uNight.value * 0.9;
  }
  for (const g of dyn.glow) g.mat.emissiveIntensity = U.uNight.value * g.k;
  if (dyn.dal && season) dyn.dal.update(season);
  if (dyn.tulip && season) dyn.tulip.update(season);
  if (dyn.beds) {
    const bloom = season ? Math.max(0, Math.min(1, (season.doy > 100 && season.doy < 290) ? 1 : 0.05)) : 1;
    for (const b of dyn.beds) {
      b.scale.y = 0.15 + bloom * 0.85;
      // out of season the beds are bare, dug earth
      b.material.color.copy(b.userData.bloomColor).lerp(SOIL, 1 - bloom);
    }
  }
}
