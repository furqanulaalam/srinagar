// Dal, Nigeen, Anchar, the Jhelum and canals, built from OpenStreetMap polygons at their real surface level.
// Planar reflections, wind-driven waves (glassy on calm mornings), rain ripples, sun glint, winter ice.
import * as THREE from 'three';
import { U } from '../core/uniforms.js';
import { inMughalGarden } from './landmarks/mughal.js';

const CURV = 1 / (2 * 7.36e6);

export class Water {
  constructor(osm, terrain, quality) {
    this.group = new THREE.Group();
    this.group.name = 'water';
    this.quality = quality;
    this.reflLevel = (osm.water.find((w) => /^dal/i.test(w.name))?.level ?? 1581) + 0.3;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 0 });
    this.rt.depthTexture = new THREE.DepthTexture(16, 16, THREE.FloatType);
    this.texMatrix = new THREE.Matrix4();
    this.uniforms = {
      uRefl: { value: this.rt.texture }, uReflMatrix: { value: this.texMatrix }, uHasRefl: { value: quality.reflections ? 1 : 0 },
      uSkyZen: { value: new THREE.Color(0.3, 0.45, 0.7) }, uSkyHor: { value: new THREE.Color(0.6, 0.7, 0.8) },
      uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.3, 0.35, 0.4) },
      uMaskA: { value: terrain.texMaskA }, uMaskHalf: { value: terrain.maskHalf },
      fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2 },
    };
    for (const k in U) this.uniforms[k] = U[k];
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, fog: true, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec4 vRefl;
        uniform mat4 uReflMatrix;
        #include <common>
        #include <fog_pars_vertex>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vec3 transformed = position;
          vec4 w = modelMatrix * vec4(transformed, 1.0);
          vW = w.xyz;
          vRefl = uReflMatrix * w;
          vec2 dc = w.xz - cameraPosition.xz;
          w.y -= dot(dc, dc) * ${CURV.toExponential(6)};
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec4 vRefl;
        uniform sampler2D uRefl; uniform float uHasRefl; uniform vec3 uSkyZen; uniform vec3 uSkyHor; uniform vec3 uSunCol; uniform vec3 uAmb;
        uniform float uTime; uniform vec2 uWind; uniform float uRain; uniform float uIce; uniform float uSnowFall; uniform float uNight; uniform float uSnowCover;
        uniform sampler2D uMaskA; uniform float uMaskHalf;
        #include <common>
        #include <fog_pars_fragment>
        #include <logdepthbuf_pars_fragment>
        vec2 waveGrad(vec2 p, float t, float wind) {
          vec2 g = vec2(0.0);
          vec2 wd = length(uWind) > 0.01 ? normalize(uWind) : vec2(0.7, 0.7);
          float amp = 0.02 + 0.1 * smoothstep(0.3, 7.0, wind);
          // directional swell-free chop: sum of noise derivatives at several scales
          float f = 0.35; float a = amp;
          for (int i = 0; i < 4; i++) {
            vec2 q = p * f + wd * t * (0.6 + float(i) * 0.35) * (0.4 + wind * 0.25);
            float e = 0.05;
            float n0 = atmoNoise(q), nx = atmoNoise(q + vec2(e, 0.0)), nz = atmoNoise(q + vec2(0.0, e));
            g += vec2(nx - n0, nz - n0) / e * a;
            f *= 2.1; a *= 0.55;
            q = mat2(0.8, -0.6, 0.6, 0.8) * q;
          }
          // large slow undulation (always present, keeps calm water alive)
          g += vec2(sin(p.x * 0.05 + t * 0.4 + sin(p.y * 0.03)), cos(p.y * 0.045 - t * 0.33)) * 0.006;
          return g;
        }
        vec2 rainRipples(vec2 p, float t) {
          vec2 g = vec2(0.0);
          for (int k = 0; k < 2; k++) {
            vec2 pp = p * (k == 0 ? 1.4 : 2.3) + float(k) * 7.3;
            vec2 c = floor(pp); vec2 f = fract(pp) - 0.5;
            float h = atmoHash(c + float(k) * 13.0);
            float tt = fract(t * (0.9 + h * 0.6) + h);
            vec2 o = vec2(atmoHash(c + 3.1), atmoHash(c + 7.7)) - 0.5;
            vec2 d = f - o * 0.6;
            float r = length(d);
            float ring = sin((r - tt * 0.6) * 60.0) * exp(-r * 8.0) * (1.0 - tt) * smoothstep(tt * 0.6 - 0.1, tt * 0.6, r);
            g += normalize(d + 1e-5) * ring;
          }
          return g * 0.35 * uRain;
        }
        void main() {
          #include <logdepthbuf_fragment>
          vec3 V = normalize(cameraPosition - vW);
          float dist = length(cameraPosition - vW);
          float wind = length(uWind);
          vec2 g = waveGrad(vW.xz, uTime, wind);
          float fadeDetail = 1.0 - smoothstep(300.0, 4000.0, dist);
          g *= mix(0.35, 1.0, fadeDetail);
          if (uRain > 0.01) g += rainRipples(vW.xz, uTime) * fadeDetail;
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          // ice: forms first in sheltered shallows near shore & among floating gardens
          float ice = 0.0, iceN = 0.0;
          if (uIce > 0.01) {
            vec2 muv = (vW.xz + uMaskHalf) / (2.0 * uMaskHalf);
            float shore = 1.0 - texture2D(uMaskA, muv).r;
            iceN = atmoFbm(vW.xz * 0.004) * 0.7 + atmoNoise(vW.xz * 0.05) * 0.3;
            ice = smoothstep(0.0, 0.25, uIce * 1.3 - (1.0 - shore * 3.0) * 0.6 - iceN * 0.5 + 0.2);
            N = normalize(mix(N, vec3(0.0, 1.0, 0.0), ice * 0.9));
          }

          float NdV = max(dot(N, V), 0.0);
          float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
          vec3 R = reflect(-V, N);
          vec3 sky = mix(uSkyHor, uSkyZen, pow(max(R.y, 0.0), 0.6));
          vec3 refl = sky;
          if (uHasRefl > 0.5) {
            vec4 rc = vRefl; rc.xy += N.xz * 0.9 * rc.w * 0.04;
            vec3 rr = texture2DProj(uRefl, rc).rgb;
            refl = rr;
          }
          // body colour: Dal's greenish, weed-rich shallow water
          vec3 deep = vec3(0.025, 0.06, 0.055);
          vec3 body = deep * (uAmb * 1.4 + uSunCol * max(uLightDir.y, 0.0) * 0.25);
          float vis = atmoSunVisibility(vW);
          vec3 col = mix(body, refl, F);
          // sun / moon glint
          vec3 H = normalize(uLightDir + V);
          float rough = mix(0.002, 0.03, smoothstep(0.0, 6.0, wind));
          float spec = pow(max(dot(N, H), 0.0), 2.0 / (rough * rough) - 2.0) / (rough * 12.0);
          // (clamped: the glitter path must sparkle, not bloom into a blob — especially the moon's at night)
          col += uSunCol * min(spec, mix(400.0, 40.0, uNight)) * vis * mix(0.25, 0.12, uNight) * (1.0 - ice);
          // ice & snow on ice
          // grey-white plate ice with cracks and wind-blown snow drifts
          if (ice > 0.001) {
            float crack = smoothstep(0.02, 0.0, abs(atmoNoise(vW.xz * 0.06) - 0.5)) * 0.5 + smoothstep(0.015, 0.0, abs(atmoNoise(vW.xz * 0.21 + 7.0) - 0.5)) * 0.3;
            vec3 iceBase = mix(vec3(0.42, 0.5, 0.55), vec3(0.72, 0.76, 0.8), smoothstep(0.35, 0.75, iceN));
            float drift = smoothstep(0.45, 0.7, atmoFbm(vW.xz * 0.012 + 3.0)) * clamp(uSnowCover + uSnowFall, 0.0, 1.0);
            iceBase = mix(iceBase, vec3(0.9, 0.92, 0.95), drift);
            iceBase *= 1.0 - crack * 0.35;
            vec3 iceCol = iceBase * (uAmb * 1.1 + uSunCol * max(uLightDir.y, 0.0) * 0.45 * vis) + refl * 0.08;
            col = mix(col, iceCol, ice);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.build(osm, terrain);
  }

  build(osm, terrain) {
    const pos = [], idx = [];
    const addPoly = (rings, heightsOf) => {
      const outer = rings.find((r) => !r.hole);
      if (!outer) return;
      const toV2 = (r) => { const a = []; for (let i = 0; i < r.pts.length; i += 2) a.push(new THREE.Vector2(r.pts[i], -r.pts[i + 1])); return a; };
      // each outer ring is its own shape; holes assigned to the outer that contains them
      const outers = rings.filter((r) => !r.hole), holes = rings.filter((r) => r.hole);
      for (const o of outers) {
        const contour = toV2(o);
        const hs = holes.filter((h) => pointInPoly(h.pts[0], -h.pts[1], contour));
        const holeV = hs.map(toV2);
        let tris;
        try { tris = THREE.ShapeUtils.triangulateShape(contour, holeV); } catch { continue; }
        const all = contour.concat(...holeV);
        const allH = heightsOf(o).concat(...hs.map(heightsOf));
        const base = pos.length / 3;
        for (let i = 0; i < all.length; i++) pos.push(all[i].x, allH[i], all[i].y);
        for (const t of tris) idx.push(base + t[0], base + t[2], base + t[1]);
      }
    };
    for (const w of osm.water) { const o = w.rings.find((r) => !r.hole); if (o && inMughalGarden(o.pts[0], -o.pts[1])) continue; addPoly(w.rings, (r) => r.h); }
    this.addGeometry(pos, idx);
    // canals & streams as ribbons
    const rp = [], ri = [];
    for (const l of osm.waterways) {
      if (l.type === 'river') continue; // rivers come as polygons
      const pts = [];
      for (let i = 0; i < l.pts.length; i += 2) pts.push(new THREE.Vector2(l.pts[i], -l.pts[i + 1]));
      if (pts.length < 2 || pts.some((p) => inMughalGarden(p.x, p.y))) continue;
      const w = l.w / 2;
      const base = rp.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const d = new THREE.Vector2().subVectors(b, a).normalize();
        const n = new THREE.Vector2(-d.y, d.x);
        const y = terrain.heightAt(pts[i].x, pts[i].y) + 0.35;
        rp.push(pts[i].x + n.x * w, y, pts[i].y + n.y * w, pts[i].x - n.x * w, y, pts[i].y - n.y * w);
        if (i > 0) { const k = base + (i - 1) * 2; ri.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    this.addGeometry(rp, ri);
    // far lakes (Wular, Manasbal, Anchar edges…) outside the near grid
    const fp = [], fi = [];
    for (const l of osm.farLakes || []) {
      if (/^(dal|nigeen|achaar|anchar)/i.test(l.name)) continue;
      for (const r of l.rings) {
        const v = []; for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(r[i], -r[i + 1]));
        if (v.length < 3) continue;
        const cx = v.reduce((s, p) => s + p.x, 0) / v.length, cz = v.reduce((s, p) => s + p.y, 0) / v.length;
        if (Math.abs(cx) < 16000 && Math.abs(cz) < 16000) continue;
        let tris; try { tris = THREE.ShapeUtils.triangulateShape(v, []); } catch { continue; }
        const base = fp.length / 3;
        for (const p of v) fp.push(p.x, l.level + 0.5, p.y);
        for (const t of tris) fi.push(base + t[0], base + t[2], base + t[1]);
      }
    }
    this.addGeometry(fp, fi);
  }
  addGeometry(pos, idx) {
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    // ensure upward winding
    const m = new THREE.Mesh(g, this.material);
    m.matrixAutoUpdate = false;
    m.receiveShadow = false;
    this.group.add(m);
  }

  setSize(w, h) {
    const s = this.quality.reflectionScale;
    this.rt.setSize(Math.max(16, Math.floor(w * s)), Math.max(16, Math.floor(h * s)));
  }

  /** render the planar reflection */
  renderReflection(renderer, scene, camera, hide = [], cull = null) {
    if (!this.quality.reflections) { this.uniforms.uHasRefl.value = 0; return; }
    this.uniforms.uHasRefl.value = 1;
    const L = this.reflLevel;
    if (camera.position.y < L + 0.3) return;
    // nothing to reflect into when no water is on screen (mountain & city views): skip the whole pass
    const fr = this._frustum || (this._frustum = new THREE.Frustum());
    const pm = this._pm || (this._pm = new THREE.Matrix4());
    camera.updateMatrixWorld();
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    fr.setFromProjectionMatrix(pm, THREE.WebGLCoordinateSystem, camera.reversedDepth);
    let seen = false;
    for (const m of this.group.children) {
      const bs = m.geometry.boundingSphere;
      if (bs && fr.intersectsSphere(bs)) { seen = true; break; }
    }
    if (!seen) return;
    const rc = this._rc || (this._rc = new THREE.PerspectiveCamera());
    rc.fov = camera.fov; rc.aspect = camera.aspect; rc.near = camera.near; rc.far = camera.far;
    const cp = camera.position;
    rc.position.set(cp.x, 2 * L - cp.y, cp.z);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(cp);
    look.y = 2 * L - look.y;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    up.y = -up.y;
    rc.up.copy(up);
    rc.lookAt(look);
    rc.updateMatrixWorld();
    rc.projectionMatrix.copy(camera.projectionMatrix);
    rc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    rc.projectionMatrix.elements[8] *= -1; rc.projectionMatrix.elements[12] *= -1;
    this.texMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.texMatrix.multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    const plane = this._plane || (this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    plane.constant = -(L - 0.4);
    const prevClip = renderer.clippingPlanes, prevRT = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    this.group.visible = false;
    // far city & tree tiles are invisible in a half-res, ripple-distorted reflection: skip their draws.
    // Only what is showing is hidden, and only that is shown again afterwards: rain, birds, leaves and smoke
    // switch themselves off when they're out of season or the weather's wrong, and must stay off
    const culled = this._culled || (this._culled = []);
    culled.length = 0;
    for (const o of hide) if (o.visible) { o.visible = false; culled.push(o); }
    if (cull) {
      for (const c of cull) {
        const d2 = c.maxD * c.maxD;
        for (const o of c.list) {
          if (!o.visible) continue;
          const dx = o.position.x - cp.x, dz = o.position.z - cp.z;
          if (dx * dx + dz * dz > d2) { o.visible = false; culled.push(o); }
        }
      }
    }
    renderer.clippingPlanes = [plane];
    renderer.shadowMap.autoUpdate = false;
    const cu = this.cloudUniforms;
    const fullSteps = cu ? cu.uSteps.value : 0;
    if (cu) cu.uSteps.value = Math.max(4, Math.ceil(fullSteps / 2));
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, rc);
    renderer.setRenderTarget(prevRT);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadow;
    if (cu) cu.uSteps.value = fullSteps;
    this.group.visible = true;
    for (const o of culled) o.visible = true;
  }
}

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
