// Final full-screen pass and adaptive resolution.
//
// FinishShader does everything after bloom in ONE pass (instead of grade → OutputPass → sharpen):
//   scotopic night shift (linear) → exposure + Khronos PBR Neutral tone mapping → sRGB →
//   contrast-adaptive sharpening (AMD FidelityFX CAS, cross kernel) → gentle grade & vignette → dither.
// Neutral keeps daylight colours saturated and true (ACES shifts hues and flattens midday contrast);
// CAS restores crispness lost to MSAA resolve / dynamic resolution without ringing.
import * as THREE from 'three';

export function finishShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
      uExposure: { value: 1 },
      uNight: { value: 0 },
      uSharpen: { value: 0.35 },
      uSaturation: { value: 1.06 },
      uContrast: { value: 0.1 },
      uVignette: { value: 0.28 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uExposure; uniform float uNight;
      uniform float uSharpen; uniform float uSaturation; uniform float uContrast; uniform float uVignette; uniform float uTime;
      varying vec2 vUv;

      vec3 neutral(vec3 color) {
        const float StartCompression = 0.8 - 0.04;
        const float Desaturation = 0.15;
        float x = min(color.r, min(color.g, color.b));
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        color -= offset;
        float peak = max(color.r, max(color.g, color.b));
        if (peak < StartCompression) return color;
        float d = 1.0 - StartCompression;
        float newPeak = 1.0 - d * d / (peak + d - StartCompression);
        color *= newPeak / peak;
        float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
        return mix(color, vec3(newPeak), g);
      }
      vec3 toSRGB(vec3 c) {
        c = clamp(c, 0.0, 1.0);
        return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
      }
      vec3 display(vec2 uv) {
        vec3 c = max(texture2D(tDiffuse, uv).rgb, 0.0);
        // Purkinje shift: in the dark the eye loses colour and sees bluer
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, vec3(l) * vec3(0.75, 0.88, 1.15), uNight * 0.45 * (1.0 - smoothstep(0.05, 0.6, l * uExposure)));
        return toSRGB(neutral(c * uExposure));
      }
      float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

      void main() {
        vec3 e = display(vUv);
        vec3 b = display(vUv + vec2(0.0, -uTexel.y));
        vec3 d = display(vUv + vec2(-uTexel.x, 0.0));
        vec3 f = display(vUv + vec2(uTexel.x, 0.0));
        vec3 h = display(vUv + vec2(0.0, uTexel.y));
        // CAS: per-channel adaptive negative lobe, limited where local contrast is already high
        vec3 mn = min(min(min(b, d), min(f, h)), e);
        vec3 mx = max(max(max(b, d), max(f, h)), e);
        vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, 1e-4), 0.0, 1.0));
        vec3 w = amp * (-1.0 / mix(8.0, 5.0, clamp(uSharpen, 0.0, 1.0)));
        vec3 c = clamp(((b + d + f + h) * w + e) / (1.0 + 4.0 * w), 0.0, 1.0);
        // grade: a touch of saturation and an S-curve (display space)
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = clamp(mix(vec3(luma), c, uSaturation), 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
        vec2 v = vUv - 0.5;
        c *= 1.0 - uVignette * dot(v, v) * 1.6;
        // triangular dither kills banding in the sky gradients and fog
        float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0) + hash(gl_FragCoord.yx * 1.37 + 17.0) - 1.0;
        c += n / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  };
}

/**
 * Keeps the frame rate smooth by nudging the render resolution, and spends spare GPU headroom on
 * extra pixels. Changes are rare (seconds apart) and hysteretic so resolution never oscillates.
 */
export class DynamicResolution {
  constructor({ start, min, max, onChange }) {
    this.pr = start; this.min = min; this.max = max; this.onChange = onChange;
    this.enabled = true;
    this.acc = 0; this.frames = 0; this.hitch = false;
    this.cool = 5; // let shaders compile & the scene settle first
    this.hist = [];
    this.ceiling = max; this.ceilingT = 0;
    // A level that proved too slow is off-limits for a while. When stepping back up keeps failing (a scene
    // that sits right on the edge), each retry waits twice as long: otherwise a still camera sees the whole
    // picture pop sharper and softer every ~50 s as it probes up and drops straight back.
    this.t = 0; this.lastUp = -Infinity; this.fails = 0; this.lastFail = -Infinity; this.probing = false;
  }
  setEnabled(on) { this.enabled = on; this.hist = []; this.cool = 2; }
  /** dt: the real, unclamped frame time, so tab switches and long stalls are recognised and ignored */
  update(dt) {
    if (!this.enabled) return;
    this.t += dt;
    this.cool -= dt; this.ceilingT -= dt;
    if (this.ceilingT <= 0) this.ceiling = this.max;
    this.acc += dt; this.frames++;
    if (dt > 0.2) this.hitch = true;
    if (this.acc < 1) return;
    const fps = this.frames / this.acc;
    const hitch = this.hitch;
    this.acc = 0; this.frames = 0; this.hitch = false;
    if (hitch) return; // tab switches, shader compiles: not representative
    this.hist.push(fps);
    if (this.hist.length > 3) this.hist.shift();
    if (this.cool > 0 || this.hist.length < 2) return;
    const avg = this.hist.reduce((a, b) => a + b, 0) / this.hist.length;
    let next = this.pr;
    if (avg < 50 && this.pr > this.min) {
      next = Math.max(this.min, this.pr - (avg < 38 ? 0.2 : 0.1));
      // remember that the level we came from was too expensive. Falling back within 5 minutes of stepping
      // up is a failed probe: 45 s, then 90, 180… (max 10 min) while they keep failing (each climb counts
      // once, however many steps it falls back). The settling descent after load keeps the plain 45 s,
      // and a hold already running is never shortened.
      const probeFailed = this.t - this.lastUp < 300;
      if (probeFailed && this.probing) {
        this.fails = this.t - this.lastFail < 1200 ? this.fails + 1 : 1;
        this.lastFail = this.t;
      }
      const hold = probeFailed ? Math.min(600, 45 * 2 ** (Math.max(1, this.fails) - 1)) : 45;
      this.ceiling = this.pr - 0.05; this.ceilingT = Math.max(this.ceilingT, hold);
    } else if (avg > 58 && this.pr + 0.1 <= Math.min(this.max, this.ceiling) + 1e-6) {
      next = this.pr + 0.1;
    }
    if (Math.abs(next - this.pr) > 1e-3) {
      const down = next < this.pr;
      this.pr = Math.round(next * 100) / 100;
      this.hist = [];
      this.cool = down ? 2.5 : 5;
      this.probing = !down;
      if (!down) this.lastUp = this.t;
      this.onChange(this.pr);
    }
  }
}
