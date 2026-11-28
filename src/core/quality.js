import { load } from './storage.js';

// Quality presets. Auto-detected from the GPU string, overridable via the UI or ?q=low|medium|high
export const PRESETS = {
  low: { name: 'low', pixelRatio: 1, minPixelRatio: 0.6, maxPixelRatio: 1.25, shadows: false, shadowMap: 1024, reflections: false, reflectionScale: 0.25, cloudSteps: 6, terrainLod: [1500, 4500], treeLod: [700, 4000], houses: 30000, trees: 12000, forest: 20000, bloom: false, msaa: 0, shadowTex: 512 },
  medium: { name: 'medium', pixelRatio: 1.25, minPixelRatio: 0.75, maxPixelRatio: 1.6, shadows: true, shadowMap: 2048, reflections: true, reflectionScale: 0.35, cloudSteps: 11, terrainLod: [2200, 6500], treeLod: [1000, 6000], houses: 95000, trees: 26000, forest: 45000, bloom: true, msaa: 2, shadowTex: 1024 },
  high: { name: 'high', pixelRatio: 1.5, minPixelRatio: 0.85, maxPixelRatio: 2, shadows: true, shadowMap: 4096, reflections: true, reflectionScale: 0.42, cloudSteps: 16, terrainLod: [3000, 9000], treeLod: [1300, 7500], houses: 140000, trees: 40000, forest: 70000, bloom: true, msaa: 4, shadowTex: 1024 },
};

export function detectQuality(renderer) {
  const q = new URLSearchParams(location.search).get('q');
  if (q && PRESETS[q]) return { ...PRESETS[q] };
  const saved = load('srinagar-sim-quality');
  if (saved && PRESETS[saved]) return { ...PRESETS[saved] };
  let gpu = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  } catch { /* ignore */ }
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  let preset = 'medium';
  if (mobile || /Intel|Mali|Adreno [1-6]|PowerVR|SwiftShader|llvmpipe/i.test(gpu)) preset = 'low';
  else if (/Apple M[1-9] (Pro|Max|Ultra)|Apple M[3-9]|RTX|Radeon RX [67]|Apple GPU/i.test(gpu)) preset = 'high';
  console.info('[quality]', gpu, '→', preset);
  return { ...PRESETS[preset], gpu };
}
