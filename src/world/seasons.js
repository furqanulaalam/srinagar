// Phenology of the Kashmir valley, driven by day-of-year.
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/geo.js';

/** keyframes: [doy, value] — value may be THREE.Color or number */
function kf(frames, doy) {
  const n = frames.length;
  const d = doy < frames[0][0] ? doy + 365 : doy;
  for (let i = 0; i < n; i++) {
    const [d0, v0] = frames[i];
    const [d1r, v1] = frames[(i + 1) % n];
    const d1 = i + 1 < n ? d1r : d1r + 365;
    if (d >= d0 && d < d1) {
      const t = (d - d0) / (d1 - d0);
      return v0.isColor ? v0.clone().lerp(v1, t) : v0 + (v1 - v0) * t;
    }
  }
  const v = frames[n - 1][1];
  return v.isColor ? v.clone() : v;
}
const C = (h) => new THREE.Color(h);

const CHINAR_COLOR = [[80, C('#9dbb5a')], [120, C('#4d7a2c')], [255, C('#3f6b2a')], [285, C('#b59a34')], [305, C('#c9702a')], [322, C('#b23a1c')], [340, C('#7d3218')], [360, C('#6b3a22')]];
const CHINAR_AMOUNT = [[1, 0], [78, 0], [118, 1], [318, 1], [344, 0.05], [350, 0]];
const POPLAR_COLOR = [[95, C('#a8c45c')], [130, C('#5f8a33')], [270, C('#5a8030')], [292, C('#d3b13a')], [315, C('#d99a26')], [330, C('#8a6a30')]];
const POPLAR_AMOUNT = [[1, 0], [90, 0], [125, 1], [312, 1], [332, 0], [365, 0]];
const WILLOW_COLOR = [[60, C('#b9c46a')], [100, C('#7f9f44')], [290, C('#6f8c3c')], [318, C('#b5a24a')], [338, C('#8f7d48')]];
const WILLOW_AMOUNT = [[1, 0], [60, 0], [95, 1], [325, 1], [345, 0], [365, 0]];
const GRASS = [[15, C('#7d7552')], [60, C('#7f7a4f')], [90, C('#76964a')], [140, C('#5f8a3a')], [230, C('#5e8838')], [262, C('#8b8a45')], [295, C('#a08f58')], [335, C('#8f7d58')]];
const SNOWLINE = [[15, 1750], [46, 1950], [74, 2450], [105, 3050], [135, 3650], [166, 4200], [196, 4700], [227, 4900], [258, 4600], [288, 3900], [319, 3300], [349, 2450]];

export class Seasons {
  constructor() { this.s = null; this.override = null; }
  compute(doy) {
    const s = {
      doy,
      chinarColor: kf(CHINAR_COLOR, doy),
      chinarLeaf: clamp(kf(CHINAR_AMOUNT, doy), 0, 1),
      poplarColor: kf(POPLAR_COLOR, doy),
      poplarLeaf: clamp(kf(POPLAR_AMOUNT, doy), 0, 1),
      willowColor: kf(WILLOW_COLOR, doy),
      willowLeaf: clamp(kf(WILLOW_AMOUNT, doy), 0, 1),
      grass: kf(GRASS, doy),
      snowline: kf(SNOWLINE, doy),
      // field crop phase weights: brown, green paddy, golden paddy, mustard
      fields: fieldWeights(doy),
      saffron: bell(doy, 293, 304, 318, 324),
      almond: bell(doy, 58, 66, 80, 88),
      tulip: bell(doy, 82, 92, 112, 122),
      lotus: bell(doy, 178, 192, 240, 255),
      // flower borders in the Mughal gardens: planted out in April, cleared after the October frosts
      gardenBloom: bell(doy, 95, 115, 290, 308),
      // the Dal's vegetable gardens: collard greens (haakh) up in March, the last crops lifted in late November
      grow: bell(doy, 60, 95, 310, 340),
      name: seasonName(doy),
    };
    this.s = s;
    return s;
  }
}

function bell(d, a, b, c, e) { return smoothstep(a, b, d) * (1 - smoothstep(c, e, d)); }
function fieldWeights(d) {
  const mustard = bell(d, 70, 85, 110, 125);
  const green = bell(d, 140, 165, 245, 262);
  const golden = bell(d, 245, 262, 290, 302);
  const brown = Math.max(0, 1 - mustard - green - golden);
  return new THREE.Vector4(brown, green, golden, mustard);
}
export function seasonName(d) {
  // Kashmiri seasons: Sonth (spring), Grishm (summer), Wahrat (rainy), Harud (autumn), Wandeh (winter), Shishur (cold)
  if (d >= 355 || d < 31) return 'Chillai Kalan · deep winter';
  if (d < 51) return 'Chillai Khurd · late winter';
  if (d < 60) return 'Chillai Bachha · thaw';
  if (d < 135) return 'Sonth · spring';
  if (d < 245) return 'Grishm · summer';
  if (d < 335) return 'Harud · autumn';
  return 'Wandeh · early winter';
}
