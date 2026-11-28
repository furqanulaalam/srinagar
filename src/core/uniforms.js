import * as THREE from 'three';

/** Uniforms shared (by reference) across every material in the scene. */
export const U = {
  uTime: { value: 0 },
  // direction TOWARDS the key light (sun by day, moon by night)
  uLightDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uDayFactor: { value: 1 }, // 1 full day … 0 night
  uNight: { value: 0 }, // 0 day … 1 deep night (for emissive windows etc.)
  uWindowLit: { value: 0.5 }, // fraction of windows lit (depends on hour)
  uBloom: { value: new THREE.Vector4(0, 0, 0, 0) }, // almond, tulip, lotus, garden flower borders
  uGrow: { value: 1 }, // vegetable gardens (the Dal's radh and demb): green from March, cleared by December

  // atmosphere / fog
  uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  uFogSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
  uHaze: { value: new THREE.Vector4(1.2e-4, 1 / 1300, 1585, 0) }, // density, falloff, base, _
  uGroundFog: { value: new THREE.Vector4(0, 1 / 40, 1582, 0) }, // density, falloff, base, _
  uCloudBand: { value: new THREE.Vector4(0, 2600, 3600, 0) }, // density, bottom, top, _

  // clouds (shared between sky dome, cloud shadows and fog band)
  uCloudLow: { value: 0 },
  uCloudMid: { value: 0 },
  uCloudHigh: { value: 0 },
  uCloudOffset: { value: new THREE.Vector2() },
  uCloudBase: { value: 2600 },
  uCloudTop: { value: 4000 },
  uLightning: { value: 0 },
  // low/mid cloud coverage baked into a texture every frame (see world/cloudField.js)
  uCloudTex: { value: null },
  uCloudXf: { value: new THREE.Vector4(0, 0, 1 / 180000, 90000) }, // centre x, z, 1/size, half-size
  uCloudTexOn: { value: 0 },

  // terrain shadow (ray-marched from heightmap)
  uTerrainShadow: { value: null },
  uShadowXf: { value: new THREE.Vector4(-16000, -16000, 1 / 32000, 1 / 32000) },
  uShadowOn: { value: 0 },

  // weather-driven surface state
  uWind: { value: new THREE.Vector2(0, 0) }, // m/s, world xz (direction wind blows TO)
  uRain: { value: 0 }, // 0..1 intensity
  uSnowFall: { value: 0 },
  uWetness: { value: 0 },
  uSnowCover: { value: 0 }, // valley ground snow 0..1
  uSnowline: { value: 3200 }, // metres
  uIce: { value: 0 },

  // seasons
  uLeafColor: { value: new THREE.Color('#b8461f') },
  uLeafAmount: { value: 1 },
  uPoplarColor: { value: new THREE.Color('#d9a52b') },
  uGrassColor: { value: new THREE.Color('#6d7b3c') },
  uFieldW: { value: new THREE.Vector4(1, 0, 0, 0) }, // weights: brown/stubble, green paddy, golden paddy, mustard
  uSaffron: { value: 0 },
};

// --------------------------------------------------------------------------- GLSL helpers
export const NOISE_GLSL = /* glsl */ `
float atmoHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float atmoNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(atmoHash(i), atmoHash(i + vec2(1, 0)), u.x), mix(atmoHash(i + vec2(0, 1)), atmoHash(i + vec2(1, 1)), u.x), u.y);
}
float atmoFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * atmoNoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; } return s; }
`;

// procedural coverage fields (expensive: ~11 noise octaves each). Evaluated once per texel into the cloud
// field texture; shaders sample that instead and only fall back to these far outside it.
export const CLOUD_PROC_GLSL = /* glsl */ `
uniform float uCloudLow; uniform float uCloudMid; uniform float uCloudHigh;
uniform vec2 uCloudOffset; uniform float uCloudBase; uniform float uCloudTop;
float cloudLowFieldP(vec2 xz) {
  vec2 p = (xz + uCloudOffset) * 0.00018;
  float n = atmoFbm(p) + 0.35 * atmoNoise(p * 4.7 + 3.1) - 0.17;
  float cov = uCloudLow;
  return smoothstep(1.0 - cov * 1.05, 1.0 - cov * 1.05 + 0.28, n + cov * 0.12);
}
float cloudMidFieldP(vec2 xz) {
  vec2 p = (xz + uCloudOffset * 1.6) * 0.00011 + vec2(31.0, 7.0);
  float n = atmoFbm(p * vec2(1.0, 1.8));
  return smoothstep(1.0 - uCloudMid, 1.0 - uCloudMid + 0.22, n + uCloudMid * 0.1);
}
`;

export const CLOUD_FUNCS_GLSL = /* glsl */ `
${CLOUD_PROC_GLSL}
uniform sampler2D uCloudTex; uniform vec4 uCloudXf; uniform float uCloudTexOn;
vec2 cloudUV(vec2 xz) { return (xz - uCloudXf.xy) * uCloudXf.z + 0.5; }
bool cloudInTex(vec2 uv) { return uCloudTexOn > 0.5 && uv.x > 0.001 && uv.y > 0.001 && uv.x < 0.999 && uv.y < 0.999; }
float cloudLowField(vec2 xz) {
  if (uCloudLow < 0.004) return 0.0;
  vec2 uv = cloudUV(xz);
  return cloudInTex(uv) ? texture2D(uCloudTex, uv).r : cloudLowFieldP(xz);
}
float cloudMidField(vec2 xz) {
  if (uCloudMid < 0.004) return 0.0;
  vec2 uv = cloudUV(xz);
  return cloudInTex(uv) ? texture2D(uCloudTex, uv).g : cloudMidFieldP(xz);
}
`;

export const ATMO_PARS = /* glsl */ `
uniform vec3 uFogColor; uniform vec3 uFogSunColor; uniform vec4 uHaze; uniform vec4 uGroundFog; uniform vec4 uCloudBand;
uniform vec3 uSunDir; uniform vec3 uLightDir; uniform float uDayFactor;
uniform sampler2D uTerrainShadow; uniform vec4 uShadowXf; uniform float uShadowOn;
uniform float uLightning;
${NOISE_GLSL}
${CLOUD_FUNCS_GLSL}
float atmoExpOD(float oy, float dy, float dist, vec4 L) {
  if (L.x <= 0.0) return 0.0;
  float a = L.x * exp(clamp(-L.y * (oy - L.z), -80.0, 30.0));
  float kd = max(L.y * dy, -60.0);
  float f = abs(kd) > 1e-4 ? (1.0 - exp(-kd)) / kd : 1.0;
  return a * f * dist;
}
float atmoSlabOD(vec3 ro, vec3 rd, float dist, vec4 B) {
  if (B.x <= 0.0) return 0.0;
  float y0 = ro.y, y1 = ro.y + rd.y * dist;
  float lo = min(y0, y1), hi = max(y0, y1);
  float span = max(hi - lo, 1e-3);
  float inside = max(0.0, min(hi, B.z) - max(lo, B.y));
  float frac = (hi - lo) < 1e-2 ? step(B.y, y0) * step(y0, B.z) : inside / span;
  return B.x * frac * dist;
}
vec3 atmoApply(vec3 col, vec3 wp) {
  vec3 ro = cameraPosition; vec3 rd = wp - ro; float dist = max(length(rd), 1e-3); vec3 dir = rd / dist;
  float od = atmoExpOD(ro.y, rd.y, dist, uHaze) + atmoExpOD(ro.y, rd.y, dist, uGroundFog) + atmoSlabOD(ro, dir, dist, uCloudBand);
  float T = exp(-od);
  float sunAmt = pow(max(dot(dir, uSunDir), 0.0), 8.0) * smoothstep(-0.12, 0.05, uSunDir.y);
  vec3 inscat = mix(uFogColor, uFogSunColor, sunAmt) + uLightning * 0.6;
  return col * T + inscat * (1.0 - T);
}
float atmoSunVisibility(vec3 wp) {
  float v = 1.0;
  if (uShadowOn > 0.5) {
    vec2 uv = (wp.xz - uShadowXf.xy) * uShadowXf.zw;
    if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) v = texture2D(uTerrainShadow, uv).r;
  }
  // cloud shadows: project along the light direction onto the cloud layer
  if (uCloudLow < 0.004 && uCloudMid < 0.004) return v;
  float ly = max(uLightDir.y, 0.03);
  float tLow = max(0.0, (uCloudBase + 500.0 - wp.y) / ly);
  float cl = cloudLowField(wp.xz + uLightDir.xz * tLow);
  float tMid = max(0.0, (5200.0 - wp.y) / ly);
  float cm = cloudMidField(wp.xz + uLightDir.xz * tMid);
  v *= (1.0 - 0.82 * cl) * (1.0 - 0.45 * cm);
  return v;
}
`;

let installed = false;
/** Replace three.js fog chunks with height-based aerial perspective; inject terrain/cloud shadows into direct light. */
export function installAtmosphereChunks() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorldPos;
#endif`;
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogWorldPos = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
#endif`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorldPos;
  ${ATMO_PARS}
#endif`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, vFogWorldPos);
#endif`;
  const key = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (!C.lights_fragment_begin.includes(key)) console.warn('lights_fragment_begin patch point missing');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(key, `${key}
  #ifdef USE_FOG
    #if ( UNROLLED_LOOP_INDEX == 0 )
    directLight.color *= atmoSunVisibility( vFogWorldPos );
    #endif
  #endif`);
}

/** Attach the shared uniforms to a material (built-in or ShaderMaterial). Chains existing onBeforeCompile. */
export function shareUniforms(material, extra) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    for (const k in U) shader.uniforms[k] = U[k];
    if (extra) extra(shader, renderer);
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(material, shader, renderer);
  };
  // three.js keys its program cache on onBeforeCompile.toString() by default. Our wrapper has the same
  // source text for every material, so two materials whose `extra` injects *different* GLSL (wall vs roof,
  // evergreen vs deciduous) could silently share one compiled program. Give those a unique key.
  if (extra && material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey) {
    material.customProgramCacheKey = () => 'su-' + material.uuid;
  }
  return material;
}
