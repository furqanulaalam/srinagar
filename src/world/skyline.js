// The height of whatever is highest at a point: roofs, minarets, chinar crowns, fort walls, the lake surface,
// or the ground. Nothing in the city keeps a collision model, so this renders it: the scene is drawn from
// straight above into small float tiles (384 m, 2 m texels) that store world height, one tile at a time as the
// eagle approaches, read back asynchronously. The eagle uses it to skim rooftops without going through them,
// pull up over a minaret, and land on whatever it is over.
import * as THREE from 'three';

const TILE = 384, RES = 192;

const heightMaterial = () => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    varying float vY;
    void main() {
      vec4 wp = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp;
      vY = wp.y;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */ `
    varying float vY;
    void main() { gl_FragColor = vec4(vY, 1.0, 0.0, 1.0); }`,
});

export class Skyline {
  constructor(app, skip = () => false) {
    this.app = app;
    this.skip = skip;
    this.tiles = new Map();
    this.pending = false;
    this.rt = new THREE.WebGLRenderTarget(RES, RES, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.cam = new THREE.OrthographicCamera(-TILE / 2, TILE / 2, TILE / 2, -TILE / 2, 1, 1000);
    this.cam.up.set(0, 0, -1);
    this.mat = heightMaterial();
    this.clear = new THREE.Color();
    this.failed = false;
  }

  key(i, j) { return i * 100000 + j; }

  /** queue the tiles around a point (and the one ahead), render at most one new tile per frame */
  update(pos, dir, lookAhead = 250) {
    if (this.pending || this.failed) return;
    const T = this.app.terrain;
    const want = [];
    const add = (x, z) => {
      if (!T.near.inside(x, z)) return;
      const i = Math.floor(x / TILE), j = Math.floor(z / TILE), k = this.key(i, j);
      if (!this.tiles.has(k) && !want.some((w) => w.k === k)) want.push({ i, j, k, d: Math.hypot((i + 0.5) * TILE - pos.x, (j + 0.5) * TILE - pos.z) });
    };
    add(pos.x, pos.z);
    add(pos.x + dir.x * lookAhead, pos.z + dir.z * lookAhead);
    add(pos.x + dir.x * lookAhead * 0.5, pos.z + dir.z * lookAhead * 0.5);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) add(pos.x + dx * 120, pos.z + dz * 120);
    if (!want.length) return;
    want.sort((a, b) => a.d - b.d);
    this.render(want[0]);
    // forget far tiles so memory stays bounded (each is 147 KB)
    if (this.tiles.size > 60) {
      for (const [k, t] of this.tiles) if (Math.hypot(t.cx - pos.x, t.cz - pos.z) > 3000) this.tiles.delete(k);
    }
  }

  render({ i, j, k }) {
    const { renderer, scene, terrain: T } = this.app;
    const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
    // keep the ortho camera close above the tallest thing so LODs pick their near levels
    let top = -Infinity, bot = Infinity;
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      const h = T.heightAt(cx + (a / 8 - 0.5) * TILE, cz + (b / 8 - 0.5) * TILE);
      top = Math.max(top, h); bot = Math.min(bot, h);
    }
    const cam = this.cam;
    cam.position.set(cx, top + 180, cz);
    cam.lookAt(cx, top - 1000, cz);
    cam.near = 1; cam.far = top + 180 - (bot - 60);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // hide what isn't solid: sky, clouds, particles, glows, see-through things
    const hidden = [];
    scene.traverseVisible((o) => {
      if (o === scene) return;
      const m = o.material;
      // (the sky dome, moon, clouds and glows all draw without writing depth)
      const clear = m && (Array.isArray(m) ? m.some((x) => !x.depthWrite) : !m.depthWrite);
      if (o.isPoints || o.isLine || o.isSprite || clear || this.skip(o)) hidden.push(o);
    });
    for (const o of hidden) o.visible = false;

    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.shadowMap.autoUpdate, prevNeeds = renderer.shadowMap.needsUpdate;
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    const prevOverride = scene.overrideMaterial;
    try {
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; // the shadow map is the main view's
      scene.overrideMaterial = this.mat;
      renderer.setRenderTarget(this.rt);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, cam);
    } finally {
      scene.overrideMaterial = prevOverride;
      renderer.setRenderTarget(prevRT);
      renderer.setClearColor(this.clear, prevAlpha);
      renderer.shadowMap.autoUpdate = prevAuto; renderer.shadowMap.needsUpdate = prevNeeds;
      for (const o of hidden) o.visible = true;
    }
    const buf = new Float32Array(RES * RES * 4);
    this.pending = true;
    const done = (data) => {
      // keep only the height channel; texels nothing was drawn into (alpha 0) fall back to the terrain
      const h = new Float32Array(RES * RES);
      for (let n = 0; n < RES * RES; n++) h[n] = data[n * 4 + 3] > 0.5 ? data[n * 4] : -1e9;
      this.tiles.set(k, { cx, cz, h });
      this.pending = false;
    };
    if (renderer.readRenderTargetPixelsAsync) {
      renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, RES, RES, buf).then(done, (e) => { console.warn('[skyline] readback failed', e); this.failed = true; this.pending = false; });
    } else {
      renderer.readRenderTargetPixels(this.rt, 0, 0, RES, RES, buf);
      done(buf);
    }
  }

  /** raw top-surface height from the tiles, or -Infinity where there is no tile */
  tileAt(x, z) {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE);
    const t = this.tiles.get(this.key(i, j));
    if (!t) return -Infinity;
    // pixel (c, r): x = cx - T/2 + (c + .5)·T/RES, z = cz + T/2 - (r + .5)·T/RES (row 0 is the bottom of the image)
    const fc = ((x - (t.cx - TILE / 2)) / TILE) * RES - 0.5, fr = (((t.cz + TILE / 2) - z) / TILE) * RES - 0.5;
    const c0 = Math.max(0, Math.min(RES - 1, Math.floor(fc))), r0 = Math.max(0, Math.min(RES - 1, Math.floor(fr)));
    const c1 = Math.min(RES - 1, c0 + 1), r1 = Math.min(RES - 1, r0 + 1);
    const h = t.h;
    // the highest of the four neighbours: conservative, so nothing thin slips between texels
    return Math.max(h[r0 * RES + c0], h[r0 * RES + c1], h[r1 * RES + c0], h[r1 * RES + c1]);
  }

  /** highest solid surface at (x, z): features if a tile is loaded, else ground or water */
  heightAt(x, z) {
    const T = this.app.terrain;
    let g = T.heightAt(x, z);
    if (T.isWater(x, z) && this.app.boats) g = Math.max(g, this.app.boats.waterLevelAt(x, z));
    return Math.max(g, this.tileAt(x, z));
  }
}
