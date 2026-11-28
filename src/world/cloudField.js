// Bakes the low/mid cloud coverage fields into a texture centred on the camera, once per frame.
// Every lit pixel (cloud shadows) and every cloud ray-march step then costs one texture tap instead of
// ~11 octaves of value noise. Skipped entirely under a clear sky.
import * as THREE from 'three';
import { U, NOISE_GLSL, CLOUD_PROC_GLSL } from '../core/uniforms.js';

export class CloudField {
  constructor(renderer, size = 1024, half = 90000) {
    this.renderer = renderer;
    this.size = size;
    this.half = half;
    this.texel = (2 * half) / size;
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rt.texture.minFilter = THREE.LinearFilter;
    this.rt.texture.magFilter = THREE.LinearFilter;
    this.rt.texture.generateMipmaps = false;
    this.rt.texture.wrapS = this.rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uCenter: { value: new THREE.Vector2() }, uHalf: { value: half },
        uCloudLow: U.uCloudLow, uCloudMid: U.uCloudMid, uCloudHigh: U.uCloudHigh, uCloudOffset: U.uCloudOffset,
        uCloudBase: U.uCloudBase, uCloudTop: U.uCloudTop,
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv; uniform vec2 uCenter; uniform float uHalf;
        ${NOISE_GLSL}
        ${CLOUD_PROC_GLSL}
        void main() {
          vec2 xz = uCenter + (vUv - 0.5) * 2.0 * uHalf;
          float lo = uCloudLow > 0.004 ? cloudLowFieldP(xz) : 0.0;
          float mi = uCloudMid > 0.004 ? cloudMidFieldP(xz) : 0.0;
          gl_FragColor = vec4(lo, mi, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    U.uCloudTex.value = this.rt.texture;
    U.uCloudXf.value.set(0, 0, 1 / (2 * half), half);
    U.uCloudTexOn.value = 0;
  }

  update(camera) {
    if (U.uCloudLow.value < 0.004 && U.uCloudMid.value < 0.004) { U.uCloudTexOn.value = 0; return; }
    // snap to whole texels so the sampled field does not shimmer as the camera moves
    const cx = Math.round(camera.position.x / this.texel) * this.texel;
    const cz = Math.round(camera.position.z / this.texel) * this.texel;
    // texture v grows with +z in cloudUV(); quad uv.y grows upwards, i.e. row 0 is the bottom → consistent
    this.mat.uniforms.uCenter.value.set(cx, cz);
    U.uCloudXf.value.set(cx, cz, 1 / (2 * this.half), this.half);
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    U.uCloudTexOn.value = 1;
  }
}
