// Zero Bridge over the Jhelum between Sonwar and Rajbagh: the timber footbridge rebuilt on the old bridge's
// line. A flat plank deck with lattice railings, carried on timber trestles: each pier is a crib
// of stacked logs standing in the river, with posts, stacked cantilever beams and fans of struts under the
// deck, the way the old kadals were built. Gabled walk-through pavilions with carved fretwork stand over the
// piers, and lantern lamps line the railings.
//
// Frame: u = metres along 3.52° (south to north, from Sonwar to Rajbagh), v = metres to its left, from the
// middle of the bridge. Sources:
//  - OpenStreetMap (ODbL): the footway (way 54680510, 151 m) and the bridge outline (way 561884237, 8.2 m
//    wide, "surface=wood"), the Jhelum's water polygons for the water level.
//  - Esri World Imagery in the same frame: the piers' shadows about 17 m apart, the water from about u = -59
//    to +57, the pavilions on the deck.
//  - Photographs on Wikimedia Commons ("Zero Bridge in Srinagar on river Jhelum", 2024; "Zero Bridge and
//    views around, Rajbagh Srinagar", 2023; "Zero bridge Srinagar", 2021): seven piers in the water, the
//    reddish-brown trestles with V-shaped fans of struts, the pale lattice railing, the carved pavilions
//    with a gable over the walkway and lower side eaves, black lantern lamp posts.
import * as THREE from 'three';
import { M, box, taper, axisFrame } from './kit.js';
import { mat } from '../materials.js';
import { toWorld } from '../../core/geo.js';

const ORIGIN = [34.0699023, 74.8300568], BRG = 3.52, LEN = 151.2, W = 8.2;
const PIERS = [-52.4, -35.2, -18, -0.8, 16.4, 33.6, 50.8];

export const isZeroBridge = (name) => /zero/i.test(name || '');

/** the river's surface level near (x, z), from the OSM water polygons' vertex heights */
function waterLevel(osm, x, z, R = 160) {
  const hs = [];
  for (const w of osm.water) for (const r of w.rings) {
    if (!r.h) continue;
    for (let i = 0; i < r.pts.length; i += 2) if (Math.hypot(r.pts[i] - x, -r.pts[i + 1] - z) < R) hs.push(r.h[i / 2]);
  }
  if (!hs.length) return null;
  hs.sort((a, b) => a - b);
  return hs[hs.length >> 1];
}

export function buildZeroBridge({ P, group, by, hAt, isWater, osm, lights, dynamic }) {
  const l = by.zerobridge;
  const o = toWorld(ORIGIN[0], ORIGIN[1]);
  const F = axisFrame(o.x, o.z, BRG);
  const gL = (u, v) => { const [x, z] = F.W(u, v); return hAt(x, z); };
  const WL = waterLevel(osm, o.x, o.z) ?? 1581.6;
  const endS = gL(-LEN / 2, 0), endN = gL(LEN / 2, 0);
  const DY = Math.max(WL + 4.6, Math.min(endS, endN) + 0.4); // deck top: flat, level with the lower bank
  const root = F.group(0);
  root.name = 'zerobridge';
  group.add(root);
  const add = (geo, m, u, y, v, ry = 0, cast = true) => { const ob = M(geo, m, u, y, -v, ry, cast); root.add(ob); return ob; };
  /** a beam from (u0, y0) to (u1, y1) in the bridge's vertical plane at v */
  const strut = (m, u0, y0, u1, y1, v, t = 0.3) => {
    const len = Math.hypot(u1 - u0, y1 - y0);
    const ob = add(new THREE.BoxGeometry(len, t, t), m, (u0 + u1) / 2, (y0 + y1) / 2, v);
    ob.rotation.z = Math.atan2(y1 - y0, u1 - u0);
    return ob;
  };

  const plank = mat({ color: '#8c7a64', roughness: 0.85, detail: 'wood' });
  const frame = mat({ color: '#6e3f27', roughness: 0.75, detail: 'wood' });
  const crib = mat({ color: '#4a3324', roughness: 0.85, detail: 'wood' });
  const rail = mat({ color: '#b48452', roughness: 0.7, detail: 'wood' });
  const carved = mat({ color: '#7d4c2c', roughness: 0.65, detail: 'wood', emissive: '#ffc58a', emissiveIntensity: 0 });
  const fret = mat({ color: '#a2744a', roughness: 0.65, detail: 'wood', emissive: '#ffd09a', emissiveIntensity: 0 });
  const shingle = mat({ color: '#6b5a48', roughness: 0.7, detail: 'wood' });
  const lantern = mat({ color: '#2a2622', roughness: 0.3, emissive: '#ffcf8a', emissiveIntensity: 0 });
  dynamic.glow.push({ mat: carved, k: 0.06 }, { mat: fret, k: 0.16 }, { mat: lantern, k: 2.2 });

  // ------------------------------------------------ deck, edge beams, stringers
  const DB = DY - 0.94; // underside of the edge beams
  add(box(LEN + 1, 0.22, W), plank, 0, DY - 0.22, 0, 0, false);
  for (const s of [-1, 1]) add(box(LEN + 1, 0.72, 0.32), frame, 0, DB, s * (W / 2 - 0.16));
  for (const v of [-2.4, -0.8, 0.8, 2.4]) add(box(LEN + 1, 0.5, 0.28), frame, 0, DB + 0.22, v, 0, false);

  // ------------------------------------------------ railings: posts, rails and the diagonal lattice
  const PAN = 2.0, RH = 1.05;
  const n = Math.round(LEN / PAN), pan = LEN / n, dl = Math.hypot(pan, RH - 0.2), da = Math.atan2(RH - 0.2, pan);
  for (const s of [-1, 1]) {
    const v = s * (W / 2 - 0.12);
    add(box(LEN, 0.12, 0.2), rail, 0, DY + RH, v, 0, false);
    add(box(LEN, 0.1, 0.14), rail, 0, DY + 0.1, v, 0, false);
    for (let i = 0; i <= n; i++) add(box(0.16, RH + 0.12, 0.16), rail, -LEN / 2 + i * pan, DY, v, 0, false);
    for (let i = 0; i < n; i++) {
      const u = -LEN / 2 + (i + 0.5) * pan;
      for (const k of [-1, 1]) {
        const d = add(new THREE.BoxGeometry(dl, 0.07, 0.06), rail, u, DY + 0.2 + (RH - 0.2) / 2, v, 0, false);
        d.rotation.z = k * da;
      }
    }
  }

  // ------------------------------------------------ piers: log cribs in the river, trestles and strut fans
  const built = [];
  for (const up of PIERS) {
    const [px, pz] = F.W(up, 0);
    if (!isWater(px, pz)) continue;
    built.push(up);
    const bed = Math.min(hAt(px, pz), WL - 1.5) - 0.4, top = WL + 0.9;
    for (let y = bed, k = 0; y < top; y += 0.45, k++) add(box(k % 2 ? 4.0 : 4.3, 0.45, k % 2 ? 10.2 : 10.6), crib, up, y, 0, 0, y > WL - 1);
    add(box(4.8, 0.35, 11.0), frame, up, top, 0);
    const T = top + 0.35;
    for (const v of [-(W / 2 - 0.4), 0, W / 2 - 0.4]) {
      for (const du of [-1.4, 0, 1.4]) add(box(0.36, DB - T, 0.36), frame, up + du, T, v);
      // stacked cantilever beams, longest on top
      add(box(10, 0.34, 0.36), frame, up, DB - 0.34, v);
      add(box(6.4, 0.34, 0.36), frame, up, DB - 0.68, v);
      add(box(3.4, 0.3, 0.36), frame, up, DB - 1.0, v, 0, false);
      // the V fan of struts out to the spans
      for (const s of [-1, 1]) {
        strut(frame, up + s * 1.4, T + 0.25, up + s * 7.8, DB - 0.05, v, 0.3);
        strut(frame, up + s * 1.4, T + 0.25, up + s * 4.4, DB - 0.7, v, 0.26);
      }
    }
    // cross beams tying the three frames
    add(box(0.3, 0.3, W), frame, up, T + 0.2, 0, 0, false);
    add(box(0.3, 0.3, W), frame, up, DB - 1.3, 0, 0, false);
  }

  // ------------------------------------------------ abutments: stone blocks into each bank
  for (const s of [-1, 1]) {
    const u = s * (LEN / 2 - 2), g = gL(u, 0);
    add(box(5, DY - 0.22 - Math.min(g, DY - 1.5) + 2, W + 1), P.stone, u, Math.min(g, DY - 1.5) - 2, 0);
  }

  // ------------------------------------------------ gabled walk-through pavilions over the piers
  const PU = 4.4, PV = 5.0, WH = 2.7;
  const gable = (() => {
    const half = PV / 2 + 0.9, rise = 1.6;
    const sh = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rise)]);
    return new THREE.ExtrudeGeometry(sh, { depth: PU + 1.6, bevelEnabled: false }).translate(0, 0, -(PU + 1.6) / 2).rotateY(Math.PI / 2);
  })();
  for (const up of built) {
    add(box(PU + 0.4, 0.2, PV + 0.4), P.stone, up, DY, 0, 0, false);
    const y = DY + 0.2;
    for (const su of [-1, 1]) for (const sv of [-1, 1]) add(box(0.3, WH, 0.3), fret, up + su * PU / 2, y, sv * PV / 2);
    for (const sv of [-1, 1]) add(box(PU, WH - 0.6, 0.16), carved, up, y, sv * PV / 2);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) add(box(0.16, WH - 0.6, (PV - 1.8) / 2), carved, up + su * PU / 2, y, sv * (0.9 + (PV - 1.8) / 4));
    // lattice band and the lintel over the doorways
    add(box(PU + 0.05, 0.6, PV + 0.05), fret, up, y + WH - 0.6, 0, 0, false);
    add(box(PU + 0.5, 0.2, PV + 0.5), carved, up, y + WH, 0);
    // low eaves all round, then the gable over the walkway
    add(taper(PU + 2.0, PV + 2.0, PU + 0.4, PV + 0.4, 0.45), shingle, up, y + WH + 0.2, 0);
    add(gable, shingle, up, y + WH + 0.5, 0);
    // carved bargeboards on the two gable ends
    for (const su of [-1, 1]) add(box(0.1, 0.5, PV + 1.4), fret, up + su * (PU / 2 + 0.82), y + WH + 0.45, 0, 0, false);
    add(box(0.12, 0.35, 0.12), fret, up, y + WH + 2.1, 0, 0, false);
  }

  // ------------------------------------------------ lantern lamp posts on the railings
  for (let u = -LEN / 2 + 6, k = 0; u < LEN / 2 - 3; u += 12, k++) {
    if (built.some((p) => Math.abs(p - u) < 3.5)) continue;
    const s = k % 2 ? 1 : -1, v = s * (W / 2 - 0.12);
    add(box(0.14, 3.2, 0.14), P.black, u, DY, v, 0, false);
    add(box(0.42, 0.55, 0.42), lantern, u, DY + 3.2, v, 0, false);
    add(taper(0.6, 0.6, 0.1, 0.1, 0.3), P.black, u, DY + 3.75, v, 0, false);
    const [x, z] = F.W(u, v);
    lights.add(x, DY + 3.45, z, '#ffcf8a', 0.55, 0);
  }

  l.labelY = DY; l.labelH = 12;
}
