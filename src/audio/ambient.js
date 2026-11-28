// Procedural soundscape (Web Audio, no samples): lake water, wind, rain, birdsong by day, crickets on
// summer nights, distant thunder delayed by the speed of sound, and game chimes.
export class Ambient {
  constructor() { this.ctx = null; this.enabled = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); this.enabled = true; this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.4); return; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    this.master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.6);
    const noise = (type) => {
      const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
      return src;
    };
    const chain = (src, type, freq, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(this.master); return { f, g }; };
    this.water = chain(noise('brown'), 'bandpass', 420, 0.7);
    this.waterLfo = ctx.createOscillator(); this.waterLfo.frequency.value = 0.23;
    const lfoG = ctx.createGain(); lfoG.gain.value = 180; this.waterLfo.connect(lfoG); lfoG.connect(this.water.f.frequency); this.waterLfo.start();
    this.wind = chain(noise('pink'), 'bandpass', 600, 0.5);
    this.rain = chain(noise('pink'), 'highpass', 1800, 0.3);
    // air rushing past an eagle's head: rises in pitch and loudness with airspeed
    this.rush = chain(noise('pink'), 'bandpass', 700, 0.6);
    this.noiseBuf = (() => {
      const len = Math.floor(ctx.sampleRate * 0.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    })();
    this.enabled = true;
    this.nextBird = 1; this.nextCricket = 0;
  }
  stop() { if (!this.ctx) return; this.enabled = false; this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); }
  update(dt, s) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.water.g.gain.setTargetAtTime(0.25 * s.nearWater * (0.4 + Math.min(1, s.wind / 6)), t, 0.5);
    this.wind.g.gain.setTargetAtTime(Math.min(0.5, 0.03 + s.wind * 0.03 + s.altitude * 0.00015), t, 0.6);
    this.wind.f.frequency.setTargetAtTime(400 + s.wind * 80, t, 1);
    this.rain.g.gain.setTargetAtTime(Math.min(0.55, s.rain * 0.6 + s.snow * 0.05), t, 0.5);
    const v = s.rush || 0;
    this.rush.g.gain.setTargetAtTime(Math.min(0.5, 0.5 * (v / 85) ** 2 + (v > 1 ? 0.015 : 0)), t, 0.25);
    this.rush.f.frequency.setTargetAtTime(380 + v * 22, t, 0.3);
    this.nextBird -= dt;
    if (s.day > 0.5 && s.rain < 0.3 && this.nextBird < 0) { this.nextBird = 0.6 + Math.random() * (s.nearWater > 0.5 ? 3 : 6); this.chirp(); }
    this.nextCricket -= dt;
    if (s.day < 0.2 && s.temp > 14 && this.nextCricket < 0) { this.nextCricket = 0.35 + Math.random() * 0.4; this.cricket(); }
  }
  chirp() {
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 4), base = 2200 + Math.random() * 2400;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t0 = t + i * (0.08 + Math.random() * 0.05);
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), t0);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t0 + 0.06);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.025, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.12);
    }
  }
  cricket() {
    const ctx = this.ctx, t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 4400;
      const t0 = t + i * 0.045;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.012, t0 + 0.005); g.gain.linearRampToValueAtTime(0, t0 + 0.03);
      o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.04);
    }
  }
  thunder(distKm) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx, delay = (distKm * 1000) / 343, t = ctx.currentTime + delay;
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 6 * (1 + Math.sin(i / 3000) * 0.5); }
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 / (1 + distKm * 0.3);
    const g = ctx.createGain(); const vol = Math.min(1, 1.6 / (1 + distKm * 0.4));
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 3.8);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  }
  chime(kind = 'pick') {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (kind === 'knock' || kind === 'thud') { this.knock(kind === 'thud' ? 1 : 0.55); return; }
    if (kind === 'tick' || kind === 'go') {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = kind === 'go' ? 1175 : 587;
      const len = kind === 'go' ? 0.6 : 0.18;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + 0.05);
      return;
    }
    const seq = kind === 'win' ? [523, 659, 784, 1046] : kind === 'deliver' ? [587, 740, 880] : kind === 'bad' ? [220, 180] : [880, 1320];
    seq.forEach((fr, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = fr;
      const t0 = t + i * 0.09;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.12, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.55);
    });
  }
  /**
   * An eagle's voice, synthesised, with an echo coming back off the hills a moment later. kind:
   * 'scream' two short yelps, then the long hoarse cry falling away; 'kee' a single falling cry;
   * 'yelps' a run of sharp kyip-kyip notes; 'chirrup' soft quick notes, as from a perched bird.
   * Every call is pitched and timed a little differently, so no two sound quite the same.
   */
  eagleCall(kind = 'scream', volume = 1) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.02;
    const out = ctx.createGain(); out.gain.value = volume; out.connect(this.master);
    const voice = { out, fb: null };
    (this.eagleVoices ??= new Set()).add(voice);
    const echo = ctx.createDelay(1.5); echo.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    // the echo goes through its own gain so hushing the call silences its echo too
    const echoOut = ctx.createGain(); echoOut.connect(this.master);
    out.connect(echo); echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(echoOut);
    voice.fb = fb; voice.echoOut = echoOut;
    const note = (t0, dur, f0, f1, vol) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 0.92, t0);
      o.frequency.linearRampToValueAtTime(f0 * 1.04, t0 + dur * 0.18);
      o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      // the rasp: a fast wobble in pitch
      const fm = ctx.createOscillator(); fm.frequency.value = 62 + Math.random() * 20;
      const fmg = ctx.createGain(); fmg.gain.value = f0 * 0.05; fm.connect(fmg); fmg.connect(o.frequency);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
      bp.frequency.setValueAtTime(f0 * 1.15, t0); bp.frequency.exponentialRampToValueAtTime(f1 * 1.3, t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.025);
      g.gain.setValueAtTime(vol * 0.85, t0 + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(bp); bp.connect(g); g.connect(out);
      // breath in the voice
      const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
      const nb = ctx.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = f0; nb.Q.value = 1.5;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0, t0); ng.gain.linearRampToValueAtTime(vol * 0.35, t0 + 0.03); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      n.connect(nb); nb.connect(ng); ng.connect(out);
      o.start(t0); fm.start(t0); n.start(t0);
      o.stop(t0 + dur + 0.05); fm.stop(t0 + dur + 0.05); n.stop(t0 + dur + 0.05);
    };
    const p = 0.93 + Math.random() * 0.14, r = () => 0.9 + Math.random() * 0.2;
    if (kind === 'kee') note(t, 0.8 * r(), 2850 * p, 1700 * p, 0.085);
    else if (kind === 'yelps') {
      const n = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) note(t + i * 0.19 * r(), 0.12 * r(), (2600 + i * 40) * p, 2150 * p, 0.065 * (1 - i * 0.06));
    } else if (kind === 'chirrup') {
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) note(t + i * 0.14 * r(), 0.08 * r(), 2300 * p, 2000 * p, 0.035);
    } else {
      note(t, 0.13 * r(), 2500 * p, 2150 * p, 0.06);
      note(t + 0.21, 0.13 * r(), 2650 * p, 2250 * p, 0.065);
      note(t + 0.48, 1.45 * r(), 2950 * p, 1450 * p, 0.09);
    }
    setTimeout(() => this.endVoice(voice), 5000);
  }
  endVoice(v) {
    if (!this.eagleVoices?.delete(v)) return;
    v.out.disconnect(); v.fb.disconnect(); v.echoOut.disconnect();
  }
  /** cut off any eagle call still sounding (and its echo), e.g. on leaving eagle mode */
  hushEagle() {
    if (!this.ctx || !this.eagleVoices) return;
    const t = this.ctx.currentTime;
    for (const v of this.eagleVoices) {
      for (const g of [v.out.gain, v.echoOut.gain]) { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.08); }
      setTimeout(() => this.endVoice(v), 150);
    }
  }
  /** one wingbeat: a soft low whoosh of air */
  whoosh(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + 0.09); f.frequency.exponentialRampToValueAtTime(180, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * strength, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + 0.4);
  }
  /** talons or wingtips touching the water */
  splash() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + 0.5);
  }
  /** a wooden hull knocking against stone or another boat: a low thump and a short burst of filtered noise */
  knock(strength = 1) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(150 + Math.random() * 30, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.18);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * strength, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.3);
    const len = Math.floor(ctx.sampleRate * 0.12), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.2;
    const gn = ctx.createGain(); gn.gain.value = 0.22 * strength;
    src.connect(f); f.connect(gn); gn.connect(this.master); src.start(t);
  }
}
