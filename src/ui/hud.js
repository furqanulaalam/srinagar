import * as THREE from 'three';
import { fmtIST, fmtISTDate, toISTInput, parseIST, IST_OFFSET_MS } from '../core/clock.js';
import { wmo, nightIcon, aqiLabel } from '../weather/wmo.js';
import { PRESETS as WX } from '../weather/weatherState.js';
import { PRESETS as QP } from '../core/quality.js';
import { moonEmoji } from '../astro/sunmoon.js';
import { localSunEvents } from '../astro/horizon.js';
import { seasonName } from '../world/seasons.js';
import { ExploreMode } from '../modes/explore.js';
import { EagleMode } from '../modes/eagle.js';
import { ShikaraGame } from '../modes/shikaraGame.js';
import { TourMode } from '../modes/tour.js';
import { Ambient } from '../audio/ambient.js';
import { save } from '../core/storage.js';
import { CREATOR } from '../data/creator.js';
import { canFullscreen, toggleFullscreen } from './orientation.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const compass16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const cardinal = (deg) => compass16[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];

const SEASON_JUMPS = [
  { id: 'spring', label: '🌸 Almond blossom', date: '03-14', note: 'Badamwari in bloom' },
  { id: 'tulip', label: '🌷 Tulip season', date: '04-08', note: '1.5 million tulips' },
  { id: 'summer', label: '🪷 Summer lotus', date: '07-28', note: 'Lotus on the Dal' },
  { id: 'autumn', label: '🍁 Harud chinars', date: '11-08', note: 'Chinars ablaze' },
  { id: 'chillai', label: '🧊 Chillai Kalan', date: '01-12', note: 'Snow and a frozen Dal', freeze: true },
];

/** the season's own emblem for the HUD line: whatever is in flower, else the time of year */
function seasonIcon(s, U) {
  const d = s.doy;
  if (U.uSnowCover.value > 0.3 || d >= 345 || d < 50) return '❄️';
  if (s.tulip > 0.5) return '🌷';
  if (s.almond > 0.5) return '🌸';
  if (s.lotus > 0.5) return '🪷';
  if (d >= 280 && s.chinarLeaf > 0.05) return '🍁';
  if (d < 135) return '🌱';
  if (d < 245) return '☀️';
  return '🍂';
}

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

export async function setupUI(app) {
  const root = document.getElementById('ui');
  root.dataset.mode = 'explore'; // styles.css lays out small screens per mode
  // a touch screen (a phone or tablet): the hints talk about the sticks and buttons, not keys
  app.touch = matchMedia('(pointer: coarse)').matches;
  // a phone (on its side, or upright): the clock panel starts folded, its details a tap on the time away
  const short = matchMedia('(max-height: 520px), (max-width: 760px)');
  const audio = new Ambient();
  app.audio = audio;
  app.lighting.onThunder = (km) => audio.thunder(km);

  // ---------------------------------------------------------------- modes
  const modes = { explore: new ExploreMode(app), eagle: new EagleMode(app), shikara: new ShikaraGame(app), tour: new TourMode(app) };
  app.modes = modes;
  app.mode = modes.explore;
  app.setMode = (name) => {
    if (app.mode?.name === name) return;
    app.mode?.exit?.();
    app.mode = modes[name];
    app.mode.enter?.();
    root.dataset.mode = name;
    root.querySelectorAll('.modebar [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === name));
    gameEl.style.display = name === 'shikara' || name === 'eagle' ? 'flex' : 'none';
    gameBtns.style.display = name === 'shikara' ? 'flex' : 'none';
    helpEl.innerHTML = HELP[name];
    joyL.classList.toggle('active', name === 'eagle' || name === 'shikara');
    joyR.classList.toggle('active', name === 'eagle');
    if (name !== 'tour') hideCard();
  };

  // ---------------------------------------------------------------- HUD
  const hud = h(`<div class="panel hud-main">
    <div class="hud-place"><b>Srinagar</b><small>34.08°N 74.80°E · 1,585 m</small></div>
    <div class="hud-time"><span class="hm">--:--</span><span class="sec">:--</span></div>
    <div class="hud-date"><span class="date"></span><span class="badge live">LIVE · IST</span></div>
    <div class="hud-wx"><div class="icon">⏳</div><div><div class="temp">--°</div><div class="desc">Fetching Open-Meteo…</div></div></div>
    <div class="hud-grid">
      <div>Feels like<b class="feels">–</b></div><div>Humidity<b class="hum">–</b></div>
      <div>Wind<b class="wind">–</b></div><div>Gusts<b class="gust">–</b></div>
      <div>Clouds<b class="cloud">–</b></div><div>Visibility<b class="vis">–</b></div>
      <div>US AQI<b class="aqi">–</b></div><div>Pressure<b class="pres">–</b></div>
    </div>
    <div class="hud-sun">
      <div class="sunbar"><i></i></div>
      <div>Sunrise<b class="sr">–</b></div><div>Sunset<b class="ss">–</b></div>
      <div title="When the sun’s disc actually clears the Zabarwan ridge, seen from the Boulevard">Over Zabarwan<b class="lsr">–</b></div><div title="When the sun drops behind the terrain horizon">Behind hills<b class="lss">–</b></div>
      <div>Sun<b class="salt">–</b></div><div>Noon<b class="noon">–</b></div>
      <div class="wide">Moon<b class="moon">–</b></div>
    </div>
    <div class="hud-season"></div>
    <div class="hud-src"></div>
  </div>`);
  root.append(hud);
  const $ = (s) => hud.querySelector(s);
  if (short.matches) hud.classList.add('folded');

  // ---------------------------------------------------------------- mode bar
  const bar = h(`<div class="panel modebar">
    <button data-mode="explore" class="on" title="Orbit and explore (1)"><span class="ico">🧭</span><span class="t">Explore</span></button>
    <button data-mode="eagle" title="Fly as an eagle (2)"><span class="ico">🦅</span><span class="t">Eagle</span></button>
    <button data-mode="shikara" title="Row a shikara (3)"><span class="ico">🛶</span><span class="t">Shikara</span></button>
    <button data-mode="tour" title="Guided tour (4)"><span class="ico">🎬</span><span class="t">Tour</span></button>
    <div class="sep"></div>
    <button data-act="places" title="Places to visit (G)"><span class="ico">📍</span><span class="t">Places</span></button>
    <button data-act="play" title="Time & weather playground (P)"><span class="ico">⏳</span><span class="t">Playground</span></button>
    <button data-act="photo" title="Photo mode (H)"><span class="ico">📷</span></button>
    <button data-act="sound" title="Sound (M)"><span class="ico">🔇</span></button>
    ${app.touch && canFullscreen() ? '<button data-act="full" title="Full screen"><svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>' : ''}
  </div>`);
  root.append(bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) app.setMode(b.dataset.mode);
    if (b.dataset.act === 'play') togglePlay();
    if (b.dataset.act === 'places') togglePlaces();
    if (b.dataset.act === 'photo') photoMode(true);
    if (b.dataset.act === 'sound') toggleSound();
    if (b.dataset.act === 'full') toggleFullscreen();
  });
  const soundBtn = bar.querySelector('[data-act=sound] .ico');
  function toggleSound() {
    if (audio.enabled) { audio.stop(); soundBtn.textContent = '🔇'; } else { audio.start(); soundBtn.textContent = '🔊'; }
  }

  // ---------------------------------------------------------------- playground
  const play = h(`<div class="panel play collapsed">
    <header><h3>⏳ Time & weather playground</h3><button class="x" title="Close">×</button></header>
    <section>
      <label class="k">Time</label>
      <div class="chips"><span class="chip live on" data-live>● Live now</span>
        <span class="chip" data-speed="60">60×</span><span class="chip" data-speed="600">10 min/s</span><span class="chip" data-speed="3600">1 h/s</span><span class="chip" data-speed="0">❚❚</span></div>
      <div class="row" style="margin-top:10px"><input type="datetime-local" class="dt" step="60"></div>
      <div class="timeline" style="margin-top:10px"><input type="range" class="tod" min="0" max="1439" step="1"><div class="ticks"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div></div>
      <div class="chips" style="margin-top:8px"><span class="chip" data-jump="dawn">🌅 Dawn</span><span class="chip" data-jump="sunrise">☀️ Sunrise</span><span class="chip" data-jump="noon">🕛 Noon</span><span class="chip" data-jump="golden">🌇 Golden hour</span><span class="chip" data-jump="dusk">🌆 Dusk</span><span class="chip" data-jump="night">🌌 Night</span></div>
    </section>
    <section>
      <label class="k">Weather</label>
      <div class="chips wx"><span class="chip live on" data-wx="">● Live (Open-Meteo)</span>${Object.entries(WX).map(([k, v]) => `<span class="chip" data-wx="${k}">${v.icon} ${v.label}</span>`).join('')}</div>
    </section>
    <section>
      <label class="k">Season jump <span class="small">(keeps time of day)</span></label>
      <div class="chips">${SEASON_JUMPS.map((s) => `<span class="chip" data-season="${s.id}" title="${s.note}">${s.label}</span>`).join('')}</div>
    </section>
    <section>
      <label class="k">Display</label>
      <div class="row"><span class="small" style="width:70px">Quality</span><select class="q">${Object.keys(QP).map((k) => `<option value="${k}">${k}</option>`).join('')}</select></div>
      <div class="row"><span class="small" style="width:70px">Resolution</span><span class="chip${app.dynRes?.enabled ? ' on' : ''}" data-autores title="Adjusts the render resolution to keep the frame rate smooth">Auto (smooth)</span></div>
      <div class="row"><span class="small" style="width:70px">Exposure</span><input type="range" class="exp" min="0.4" max="2.2" step="0.05" value="1"></div>
      <div class="row"><span class="small" style="width:70px">Labels</span><span class="chip on" data-labels>Landmarks</span><span class="chip" data-fps>FPS</span><span class="chip" data-rotate>Auto-orbit</span></div>
    </section>
    <section class="small">
      Sun, moon & stars: astronomy-engine (VSOP87/ELP) · Weather & air quality: Open-Meteo · Terrain: SRTM via AWS Terrarium · Map: © OpenStreetMap contributors · Stars: HYG catalogue.
    </section>
  </div>`);
  root.append(play);
  const playToggle = h(`<div class="panel play-toggle" title="Time & weather playground">⏳ Playground</div>`);
  root.append(playToggle);
  const togglePlay = () => { play.classList.toggle('collapsed'); if (!play.classList.contains('collapsed')) placesEl?.classList.add('collapsed'); };
  playToggle.onclick = togglePlay;
  play.querySelector('.x').onclick = togglePlay;
  const dtIn = play.querySelector('.dt'), tod = play.querySelector('.tod');
  dtIn.addEventListener('change', () => { const ms = parseIST(dtIn.value); if (ms) { app.clock.setTime(ms); app.clock.speed = 1; refreshChips(); } });
  tod.addEventListener('input', () => {
    const p = app.clock.ist();
    const mid = Date.UTC(p.year, p.month, p.day) - IST_OFFSET_MS;
    app.clock.setTime(mid + +tod.value * 60e3);
    refreshChips();
  });
  play.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    if (c.hasAttribute('data-live')) { app.clock.setLive(); app.weather.overrideExtra = {}; releaseSeasonWeather(); app.weather.snap(); app.lighting.forceEnv = true; }
    if (c.dataset.speed != null) {
      const s = +c.dataset.speed;
      if (s === 0) { app.clock.live = false; app.clock.speed = 0; }
      else app.clock.setSpeed(app.clock.speed === s ? 1 : s);
    }
    if (c.dataset.jump) jumpTo(c.dataset.jump);
    if (c.dataset.wx != null) { app.weather.setOverride(c.dataset.wx || null); seasonWeather = false; app.lighting.forceEnv = true; }
    if (c.dataset.season) seasonJump(c.dataset.season);
    if (c.hasAttribute('data-labels')) { c.classList.toggle('on'); labelsOn = c.classList.contains('on'); labelsEl.style.display = labelsOn ? '' : 'none'; }
    if (c.hasAttribute('data-fps')) { c.classList.toggle('on'); fpsEl.style.display = c.classList.contains('on') ? '' : 'none'; }
    if (c.hasAttribute('data-autores') && app.dynRes) {
      c.classList.toggle('on');
      const on = c.classList.contains('on');
      app.dynRes.setEnabled(on);
      save('srinagar-sim-autores', on ? '1' : '0');
      if (!on) app.dynRes.onChange((app.dynRes.pr = Math.min(app.quality.maxPixelRatio, app.quality.pixelRatio)));
    }
    if (c.hasAttribute('data-rotate')) { c.classList.toggle('on'); modes.explore.autoRotate = c.classList.contains('on'); }
    refreshChips();
  });
  const qSel = play.querySelector('.q');
  qSel.value = app.quality.name;
  qSel.onchange = () => { save('srinagar-sim-quality', qSel.value); toast('Reloading with “' + qSel.value + '” quality…', 1500); setTimeout(() => location.reload(), 600); };
  play.querySelector('.exp').oninput = (e) => { app.lighting.userExposure = +e.target.value; };
  function refreshChips() {
    play.querySelector('[data-live]').classList.toggle('on', app.clock.live);
    play.querySelectorAll('[data-speed]').forEach((c) => c.classList.toggle('on', !app.clock.live && app.clock.speed === +c.dataset.speed));
    play.querySelectorAll('[data-wx]').forEach((c) => c.classList.toggle('on', (c.dataset.wx || null) === app.weather.override));
    // a season chip lights while the clock is within a fortnight of its date
    const doy = app.season?.doy;
    if (doy != null) play.querySelectorAll('[data-season]').forEach((c) => {
      const d = Math.abs(doy - jumpDoy(SEASON_JUMPS.find((x) => x.id === c.dataset.season)));
      c.classList.toggle('on', !app.clock.live && Math.min(d, 365 - d) < 14);
    });
  }
  function jumpDoy(s) { const [mm, dd] = s.date.split('-').map(Number); return (Date.UTC(2026, mm - 1, dd) - Date.UTC(2026, 0, 1)) / 86400000 + 1; }
  function jumpTo(what) {
    const ev = app.astro.events;
    const p = app.clock.ist();
    const mid = Date.UTC(p.year, p.month, p.day) - IST_OFFSET_MS;
    const map = { dawn: ev.dawn - 10 * 60e3, sunrise: (localSunEvents(app.terrain, ev, p.year * 400 + p.doy).rise ?? ev.sunrise) + 4 * 60e3, noon: ev.noon, golden: ev.sunset - 40 * 60e3, dusk: ev.dusk - 6 * 60e3, night: mid + 22 * 3600e3 };
    if (map[what]) { app.clock.setTime(map[what]); app.clock.speed = 1; app.lighting.forceEnv = true; }
  }
  // A season jump on Live weather shows the season under a fair sky: the date has no live data, and the climate
  // normals would otherwise land the showcase on whatever wet day they draw (8 April is one). The next season jump
  // or Live hands the sky back, unless the user picked a weather since.
  let seasonWeather = false;
  function releaseSeasonWeather() {
    if (seasonWeather && app.weather.override === 'clear') app.weather.setOverride(null);
    seasonWeather = false;
  }
  function seasonJump(id) {
    const s = SEASON_JUMPS.find((x) => x.id === id);
    const p = app.clock.ist();
    const [mm, dd] = s.date.split('-').map(Number);
    let year = p.year;
    const ms = Date.UTC(year, mm - 1, dd) - IST_OFFSET_MS + p.hourFrac * 3600e3;
    app.clock.setTime(ms);
    app.clock.speed = 1;
    app.weather.overrideExtra = s.freeze ? { tminRecent: -9, snowDepth: 0.25, temp: -3 } : {};
    if (!app.weather.override || seasonWeather) { app.weather.setOverride('clear'); seasonWeather = true; }
    app.weather.snap(); // the new season's snow, ice and cloud at once, not eased in over a minute
    app.lighting.forceEnv = true;
    toast(`${s.label}: ${s.note}`, 2500);
  }

  // ---------------------------------------------------------------- labels
  const labelsEl = h(`<div class="labels"></div>`);
  root.prepend(labelsEl);
  let labelsOn = true;
  const labels = app.landmarks.map((l) => {
    const el = h(`<div class="label${l.tier === 2 ? ' minor' : ''}"><span class="e">${l.emoji}</span>${l.short || l.name}</div>`);
    el.onclick = () => focusLandmark(l);
    el.style.display = 'none';
    labelsEl.append(el);
    const lift = l.labelH ?? (l.id === 'dal' ? 30 : l.id === 'hazratbal' ? 48 : 35);
    return { l, el, p: new THREE.Vector3(l.x, (l.labelY ?? app.terrain.heightAt(l.x, l.z)) + lift, l.z), shown: false, x: 0, y: 0, op: -1, w: 0, hgt: 0, d: 0, sx: 0, sy: 0 };
  });
  function focusLandmark(l) {
    if (app.mode.name !== 'explore') app.setMode('explore');
    const t = new THREE.Vector3(l.x, app.terrain.heightAt(l.x, l.z) + 10, l.z);
    if (l.id === 'dal') t.y = 1582;
    modes.explore.flyToPoint(t, { dist: l.view?.dist, height: l.view?.height, az: l.view?.az });
    showCard(l);
  }
  app.focusLandmark = focusLandmark;

  // ---------------------------------------------------------------- info card
  const card = h(`<div class="panel card hide"><button class="close">×</button><div class="kicker"></div><h2></h2><div class="ur"></div><p></p><div class="meta"></div><div class="nav"></div></div>`);
  root.append(card);
  card.querySelector('.close').onclick = () => { if (app.mode.name === 'tour') app.setMode('explore'); hideCard(); };
  function showCard(l, opts = {}) {
    card.querySelector('.kicker').textContent = opts.tour ? `Guided tour · ${opts.index + 1} / ${opts.total}` : 'Landmark';
    card.querySelector('h2').textContent = `${l.emoji} ${l.name}`;
    card.querySelector('.ur').textContent = l.ur || '';
    card.querySelector('p').textContent = l.text;
    card.querySelector('.meta').innerHTML = (l.meta || []).map((m) => `<span>• ${m}</span>`).join('');
    const nav = card.querySelector('.nav');
    nav.innerHTML = opts.tour ? `<button class="btn" data-t="prev">◀ Prev</button><button class="btn" data-t="pause">❚❚ Pause</button><button class="btn primary" data-t="next">Next ▶</button><button class="btn" data-t="end">End tour</button>` : '';
    nav.onclick = (e) => {
      const t = e.target.closest('button')?.dataset.t;
      const tm = modes.tour;
      if (t === 'prev') tm.prev(); if (t === 'next') tm.next();
      if (t === 'pause') { tm.togglePause(); e.target.textContent = tm.paused ? '▶ Resume' : '❚❚ Pause'; }
      if (t === 'end') app.setMode('explore');
    };
    card.classList.remove('hide');
    hud.classList.toggle('compact', window.innerHeight < 1050);
  }
  function hideCard() { card.classList.add('hide'); hud.classList.remove('compact'); }
  // click the clock to fold the weather & sun details away
  hud.querySelector('.hud-time').addEventListener('click', () => hud.classList.toggle('folded'));
  Object.assign(app, { ui: { showCard, hideCard } });

  // ---------------------------------------------------------------- places browser
  const AREAS = [
    ['The Dal & Zabarwan', ['dal', 'ghats', 'nehrupark', 'charchinar', 'hazratbal', 'university', 'naseembagh', 'foreshore', 'nishat', 'shalimar', 'cheshmeshahi', 'parimahal', 'tulip', 'shankaracharya']],
    ['Old city on the Jhelum', ['ghantaghar', 'biscoe', 'mallinson', 'zerobridge', 'shergarhi', 'raghunath', 'khanqah', 'patharmasjid', 'budshah', 'jamia', 'dastgeer', 'aalimasjid']],
    ['Hari Parbat', ['hariparbat', 'makhdoom', 'akhund', 'sharika', 'chattipatshahi', 'kathidarwaza']],
  ];
  const byId = Object.fromEntries(app.landmarks.map((l) => [l.id, l]));
  const placesEl = h(`<div class="panel places collapsed"><header><h3>📍 Places</h3><button class="x" title="Close">×</button></header>
    ${AREAS.map(([title, ids]) => `<section><label class="k">${title}</label><div class="plist">${ids.filter((id) => byId[id]).map((id) => `<button class="place" data-id="${id}"><span class="e">${byId[id].emoji}</span><span>${byId[id].name}</span></button>`).join('')}</div></section>`).join('')}
  </div>`);
  root.append(placesEl);
  const togglePlaces = () => { placesEl.classList.toggle('collapsed'); if (!placesEl.classList.contains('collapsed')) play.classList.add('collapsed'); };
  placesEl.querySelector('.x').onclick = togglePlaces;
  placesEl.addEventListener('click', (e) => {
    const b = e.target.closest('.place');
    if (!b) return;
    focusLandmark(byId[b.dataset.id]);
    if (window.innerWidth < 900) placesEl.classList.add('collapsed');
  });

  // ---------------------------------------------------------------- game / eagle HUD, help, toasts
  const gameEl = h(`<div class="panel game" style="display:none"></div>`);
  root.append(gameEl);
  // the speed boost readout is a button too (for touch screens): each press steps ×1 → ×5 → ×1, like B.
  // On pointerdown, not click: the panel is rebuilt as its numbers change, which can swallow a click
  gameEl.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('[data-boost]') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); // (and keep focus off it, so Space still beats the eagle's wings)
    const m = app.mode;
    if (m === modes.eagle || m === modes.shikara) m.cycleBoost();
  });
  const boostCell = (n) => `<button class="boost${n > 1 ? ' on' : ''}" data-boost title="Speed boost: click or press B to step ×1 → ×5"><div class="lbl">Boost <kbd>B</kbd></div><div class="big">${n > 1 ? '⚡' : ''}×${n}</div></button>`;
  // the game's keys as buttons, for touch screens (and anyone who'd rather click)
  const gameBtns = h(`<div class="game-btns" style="display:none"><button class="btn" data-k="KeyE" title="Pick up / deliver kahwa (E)">☕ <kbd>E</kbd></button><button class="btn" data-k="KeyT" title="Start or abandon the Char Chinar time trial (T)">⏱ <kbd>T</kbd></button></div>`);
  root.append(gameBtns);
  gameBtns.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b && app.mode.name === 'shikara') { modes.shikara.onPress(b.dataset.k); b.blur(); } });
  const HELP = {
    explore: `<b>Explore</b> · drag to orbit · right-drag to pan · scroll to zoom · click a label to fly there<br><kbd>1</kbd>–<kbd>4</kbd> modes · <kbd>G</kbd> places · <kbd>P</kbd> playground · <kbd>H</kbd> photo · <kbd>M</kbd> sound`,
    eagle: `<b>Eagle</b> · drag to steer: look where you want to fly (double-click locks the mouse) · <kbd>W</kbd> beat your wings · <kbd>Shift</kbd> stoop · <kbd>S</kbd> flare, and land when low and slow · <kbd>A</kbd>/<kbd>D</kbd> bank · <kbd>E</kbd>/<kbd>Q</kbd> climb/dive<br><kbd>B</kbd> speed boost (×1–×5) · <kbd>C</kbd> call · <kbd>V</kbd> eagle’s-eye view · right-drag to look around · scroll to zoom`,
    shikara: `<b>Shikara</b> · hold <kbd>W</kbd> to row, or tap it in a steady rhythm to row faster · <kbd>A</kbd>/<kbd>D</kbd> steer · <kbd>S</kbd> back water · drag to look around · <kbd>E</kbd> pick up or deliver kahwa · <kbd>T</kbd> Char Chinar time trial · <kbd>B</kbd> speed boost (×1–×5)`,
    tour: `<b>Guided tour</b> · sit back. Use the card to pause, skip or end the tour.`,
  };
  const helpEl = h(`<div class="panel help">${HELP.explore}</div>`);
  root.append(helpEl);
  const toastEl = h(`<div class="panel toast hide"></div>`);
  root.append(toastEl);
  let toastT;
  function toast(msg, ms = 2500) {
    toastEl.innerHTML = msg; toastEl.classList.remove('hide');
    placeToast();
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add('hide'), ms);
  }
  // sit below the game panel when it's showing (it grows with the quest text, and wraps onto rows on a phone)
  function placeToast() {
    toastEl.style.top = gameEl.style.display !== 'none' && gameEl.offsetHeight ? `${gameEl.offsetTop + gameEl.offsetHeight + 12}px` : '';
  }
  function flash() {
    const f = h(`<div style="position:fixed;inset:0;background:#fff;opacity:.85;transition:opacity .6s;pointer-events:none;z-index:40"></div>`);
    document.body.append(f); requestAnimationFrame(() => (f.style.opacity = 0)); setTimeout(() => f.remove(), 700);
  }
  Object.assign(app.ui, { toast, flash });

  const compass = h(`<div class="panel compass" title="Click to face north"><div class="needle"></div></div>`);
  root.append(compass);
  compass.onclick = () => {
    if (app.mode.name !== 'explore') return;
    const c = app.controls, t = c.target, cam = app.camera;
    const d = Math.hypot(cam.position.x - t.x, cam.position.z - t.z);
    modes.explore.fly = { from: cam.position.clone(), fromT: t.clone(), to: new THREE.Vector3(t.x, cam.position.y, t.z + d), toT: t.clone(), t: 0, dur: 1.2, arc: 0 };
  };
  const fpsEl = h(`<div class="panel fps" style="display:none"></div>`);
  root.append(fpsEl);
  if (new URLSearchParams(location.search).has('fps')) fpsEl.style.display = '';

  // photo mode
  const exitPhoto = h(`<div class="panel photo-exit"><button class="btn" data-s>💾 Save PNG</button> <button class="btn" data-x>✕ Exit photo mode</button></div>`);
  root.append(exitPhoto);
  function photoMode(on) { root.classList.toggle('hidden', on); }
  exitPhoto.querySelector('[data-x]').onclick = () => photoMode(false);
  exitPhoto.querySelector('[data-s]').onclick = () => {
    app.composer.render(0);
    app.renderer.domElement.toBlob((b) => {
      if (!b) { toast('⚠️ Couldn’t capture the picture', 2000); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `srinagar-${toISTInput(app.clock.simMs).replace(/[:T]/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  // mobile joysticks
  const joyL = h(`<div class="joy l"><i></i></div>`);
  // the eagle's right stick: up beats the wings, down stoops, left flares (see EagleMode.update)
  const joyR = h(`<div class="joy r"><i></i><b class="n">flap</b><b class="s">stoop</b><b class="w">flare</b></div>`);
  root.append(joyL, joyR);
  const joy = (el, cb) => {
    const knob = el.querySelector('i');
    let id = null, cx = 0, cy = 0;
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; const r = el.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; el.setPointerCapture(id); });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50; const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; }
      knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`; cb(dx, dy);
    });
    const end = () => { id = null; knob.style.transform = ''; cb(0, 0); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  joy(joyL, (x, y) => { modes.eagle.joy.lx = x; modes.eagle.joy.ly = y; modes.shikara.joyX = x; modes.shikara.joyY = y; });
  joy(joyR, (x, y) => { modes.eagle.joy.rx = x; modes.eagle.joy.ry = y; });

  // keyboard
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (app.egg?.active) return; // the signature in the sky has the keyboard while it's up
    const m = { Digit1: 'explore', Digit2: 'eagle', Digit3: 'shikara', Digit4: 'tour' }[e.code];
    if (m) app.setMode(m);
    if (e.code === 'KeyP') togglePlay();
    if (e.code === 'KeyG') togglePlaces();
    if (e.code === 'KeyH') photoMode(!root.classList.contains('hidden'));
    if (e.code === 'KeyM') toggleSound();
    if (e.code === 'Escape') { if (root.classList.contains('hidden')) photoMode(false); else if (app.mode.name !== 'explore') app.setMode('explore'); }
  });
  // easter egg: type the maker's name anywhere (not in a text box) for the signature in the sky.
  // Its code loads only then, and a failure there is logged and goes no further.
  let typed = '';
  const signature = () => import('../modes/easterEgg.js')
    .then(({ SkySignature }) => { app.skySignature ||= new SkySignature(app, root); app.egg = app.skySignature; app.egg.start(); })
    .catch((e) => console.error('[signature] failed', e));
  // easter egg: the maker and his mum taking a selfie in Nishat Bagh (its own chunk, loaded after the UI)
  import('../modes/nishatSelfie.js')
    .then(({ installNishatSelfie }) => { app.nishatSelfie = installNishatSelfie(app, root); })
    .catch((e) => console.error('[nishat selfie] failed', e));
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey || e.key?.length !== 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-CREATOR.secret.length);
    if (typed === CREATOR.secret && !app.egg?.active) { typed = ''; signature(); }
  });
  // start audio on first interaction if the user enabled it before
  const qp = new URLSearchParams(location.search);
  const qMode = qp.get('mode') === 'drone' ? 'eagle' : qp.get('mode'); // the drone became the eagle
  if (qMode && modes[qMode]) setTimeout(() => app.setMode(qMode), 50);
  if (qp.has('play')) togglePlay();

  // ---------------------------------------------------------------- per-frame
  const proj = new THREE.Vector3();
  let acc = 1, gameAcc = 1, lastGameHtml = '';
  const cellW = new Map(); let cellMode = ''; // widest each game-HUD cell has been (see below)
  app.ui.update = (dt) => {
    // labels: project, then place greedily by importance so they never pile up on each other.
    // Only transforms/opacity are written (no layout), and only when they change.
    if (labelsOn && app.mode.name !== 'shikara') {
      const cam = app.camera, W = window.innerWidth, H = window.innerHeight;
      const cand = [];
      for (const L of labels) {
        proj.copy(L.p).applyMatrix4(cam.matrixWorldInverse);
        const inFront = proj.z < -1;
        proj.applyMatrix4(cam.projectionMatrix);
        L.d = cam.position.distanceTo(L.p);
        const maxD = L.l.id === 'dal' ? 30000 : L.l.tier === 2 ? 4500 : 14000;
        if (inFront && Math.abs(proj.x) < 1.05 && Math.abs(proj.y) < 1.05 && L.d < maxD) {
          L.sx = Math.round(((proj.x + 1) / 2) * W); L.sy = Math.round(((1 - proj.y) / 2) * H);
          cand.push(L);
        }
      }
      cand.sort((a, b) => (a.l.tier || 1) - (b.l.tier || 1) || a.d - b.d);
      const placed = [];
      const keep = new Set();
      for (const L of cand) {
        if (!L.w) { // measure once (first time it is shown)
          L.el.style.display = ''; L.shown = true;
          L.w = L.el.offsetWidth || 120; L.hgt = L.el.offsetHeight || 22;
        }
        const r = [L.sx - L.w / 2 - 3, L.sy - L.hgt - 9, L.sx + L.w / 2 + 3, L.sy];
        if (placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
        placed.push(r); keep.add(L);
      }
      for (const L of labels) {
        const show = keep.has(L);
        if (show !== L.shown) { L.el.style.display = show ? '' : 'none'; L.shown = show; }
        if (!show) continue;
        if (L.sx !== L.x || L.sy !== L.y) { L.el.style.transform = `translate3d(${L.sx}px, ${L.sy}px, 0) translate(-50%, -100%) translateY(-8px)`; L.x = L.sx; L.y = L.sy; }
        const op = Math.round(Math.max(0.3, Math.min(1, 1.6 - L.d / (L.l.tier === 2 ? 3500 : 9000))) * 20) / 20;
        if (op !== L.op) { L.el.style.opacity = op; L.op = op; }
      }
    } else labels.forEach((L) => { if (L.shown) { L.el.style.display = 'none'; L.shown = false; } });
    app.nishatSelfie?.tick(dt);
    // compass
    const dir = new THREE.Vector3(); app.camera.getWorldDirection(dir);
    compass.firstElementChild.style.transform = `rotate(${(Math.atan2(dir.x, -dir.z) * -180) / Math.PI}deg)`;

    // audio state
    const T = app.terrain, cp = app.camera.position;
    const near = T.isWater(cp.x, cp.z) || T.isWater(cp.x + 40, cp.z) || T.isWater(cp.x - 40, cp.z) ? 1 : 0;
    const agl = cp.y - T.heightAt(cp.x, cp.z);
    audio.update(dt, { rush: app.mode.name === 'eagle' ? Math.min(modes.eagle.airspeed, 130) : 0, nearWater: near * Math.max(0, 1 - agl / 300), wind: app.wx.wind, altitude: agl, rain: app.U.uRain.value, snow: app.U.uSnowFall.value, day: app.U.uDayFactor.value, temp: app.wx.temp });

    // game HUD (10 Hz, and only when the text changed: innerHTML forces a layout)
    gameAcc += dt;
    if (gameAcc >= 0.1) {
      gameAcc = 0;
      let html = null;
      if (app.mode.name === 'shikara' && modes.shikara.hud) {
        const g = modes.shikara.hud;
        const dots = clampN(Math.round(((g.flow - 0.8) / 0.8) * 5), 0, 5);
        // the guide arrow turns in 10° steps so the panel isn't rebuilt every frame
        const arrow = g.goal ? `<div class="goal" data-w="goal"><div class="lbl">${g.goal.label}</div><div class="big"><span class="arrow" style="transform:rotate(${Math.round((g.goal.rel * 180) / Math.PI / 10) * 10}deg)">↑</span> ${g.goal.d < 1000 ? `${Math.round(g.goal.d / 5) * 5}<small> m</small>` : `${(g.goal.d / 1000).toFixed(1)}<small> km</small>`}</div></div>` : '';
        html = `<div data-w="score"><div class="lbl">Score</div><div class="big">${g.score}</div></div>
          <div data-w="speed"><div class="lbl">Speed</div><div class="big">${g.speed.toFixed(1)}<small> km/h</small></div></div>
          ${boostCell(g.boost)}
          <div><div class="lbl">Rhythm</div><div class="big">${'●'.repeat(dots)}${'○'.repeat(5 - dots)}</div></div>
          <div data-w="lantern"><div class="lbl">Lanterns</div><div class="big">🏮 ${g.lanterns}${g.lanternD != null ? `<small> · ${g.lanternD < 1000 ? `${Math.round(g.lanternD / 10) * 10} m` : `${(g.lanternD / 1000).toFixed(1)} km`}</small>` : ''}</div></div>
          <div><div class="lbl">Photos</div><div class="big">📸 ${g.photos}</div></div>
          ${g.countdown != null ? `<div data-w="trial"><div class="lbl">Get ready</div><div class="big countdown">${g.countdown}</div></div>` : g.trial != null ? `<div data-w="trial"><div class="lbl">Time trial</div><div class="big">⏱ ${g.trial.toFixed(1)}s</div></div>` : g.best ? `<div data-w="trial"><div class="lbl">Best lap</div><div class="big">${g.best.toFixed(1)}s</div></div>` : ''}
          ${arrow}
          <div class="quest">${g.quest}${g.photoHint ? '<br><span class="hint">📷 Something here is worth a photograph…</span>' : ''}</div>`;
      } else if (app.mode.name === 'eagle' && modes.eagle.stats) {
        const s = modes.eagle.stats;
        const perched = s.state !== 'fly';
        // the variometer in 0.5 m/s steps, green climbing and red sinking, so the panel isn't rebuilt every frame
        const v = Math.round(s.vario * 2) / 2;
        const vario = perched ? '–' : `<span class="${v > 0.2 ? 'up' : v < -0.2 ? 'down' : ''}">${v > 0.2 ? '↑' : v < -0.2 ? '↓' : '·'} ${Math.abs(v).toFixed(1)}</span><small> m/s</small>`;
        const where = s.place ? (s.place.over ? `${perched ? 'Perched' : 'Over'} ${s.place.name}` : `${s.place.name} · ${s.place.d < 1000 ? `${Math.round(s.place.d / 50) * 50} m` : `${(s.place.d / 1000).toFixed(1)} km`}`) : '';
        const note = perched ? (app.touch ? '🪶 Perched. Push the right stick up to take off' : '🪶 Perched. <kbd>W</kbd> to take off · look around with the mouse')
          : s.stoop ? '⚡ Stooping: wings tucked, falling like a stone'
          : s.lift > 0.8 ? `🌀 In lift, +${s.lift.toFixed(1)} m/s: circle to climb`
          : s.speed < 9 ? '⚠️ Slow: dive a little or beat your wings' : '';
        html = `<div data-w="height"><div class="lbl">Height</div><div class="big">${Math.round(s.agl)}<small> m</small></div></div>
          <div data-w="speed"><div class="lbl">${s.boost > 1 ? 'Speed' : 'Airspeed'}</div><div class="big">${Math.round(s.fast * 3.6 / 2) * 2}<small> km/h</small></div></div>
          ${boostCell(s.boost)}
          <div class="vario" data-w="vario"><div class="lbl">Vario</div><div class="big">${vario}</div></div>
          <div data-w="heading"><div class="lbl">Heading</div><div class="big">${(((Math.round(s.heading / 5) * 5) % 360) + 360) % 360}° ${cardinal(s.heading)}</div></div>
          <div data-w="alt"><div class="lbl">Altitude</div><div class="big">${Math.round(s.asl / 5) * 5}<small> m</small></div></div>
          ${s.best ? `<div data-w="best"><div class="lbl">Best stoop</div><div class="big">${Math.round(s.best)}<small> km/h</small></div></div>` : ''}
          <div class="quest">${where}${note ? `<br><span class="hint">${note}</span>` : ''}</div>`;
      }
      if (html != null && html !== lastGameHtml) {
        gameEl.innerHTML = html; lastGameHtml = html;
        // the panel is centred, so a cell that grew or shrank by a digit (9.9 → 10.0, 95 m → 100 m, m → km, 5° N →
        // 355° NNE) would shift the whole bar sideways. Each cell keeps the widest it has been this visit instead
        if (cellMode !== app.mode.name) { cellW.clear(); cellMode = app.mode.name; }
        for (const el of gameEl.querySelectorAll('[data-w]')) {
          const w = Math.max(el.getBoundingClientRect().width, cellW.get(el.dataset.w) || 0);
          cellW.set(el.dataset.w, w); el.style.minWidth = `${Math.ceil(w)}px`;
        }
        // a toast raised as the mode began (before the panel had its numbers) moves down out of its way
        if (!toastEl.classList.contains('hide')) placeToast();
      }
    }

    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    // ---- HUD text (4 Hz)
    const ms = app.clock.simMs;
    $('.hm').textContent = fmtIST(ms);
    $('.sec').textContent = ':' + fmtIST(ms, { second: '2-digit' }).padStart(2, '0').slice(-2);
    $('.date').textContent = fmtISTDate(ms);
    const badge = $('.badge');
    if (app.clock.live) { badge.className = 'badge live'; badge.textContent = 'LIVE · IST'; }
    else { badge.className = 'badge sim'; badge.textContent = app.clock.speed === 0 ? 'Paused' : app.clock.speed === 1 ? 'Time machine' : `${app.clock.speed}× time`; }
    const w = app.wx, ws = app.weather;
    const isDay = app.astro.sun.alt > -0.83;
    const info = wmo(ws.code);
    $('.icon').textContent = nightIcon(ws.code, isDay);
    $('.temp').textContent = `${w.temp.toFixed(1)}°C`;
    const srcLabel = ws.override ? `${WX[ws.override].label} (playground)` : ws.source === 'live' ? 'live' : ws.source === 'forecast' ? 'Open-Meteo hourly' : 'climate normals';
    $('.desc').textContent = `${ws.override ? WX[ws.override].label : info.label} · ${srcLabel}`;
    $('.feels').textContent = `${w.feels.toFixed(1)}°`;
    $('.hum').textContent = `${Math.round(w.humidity)}%`;
    $('.wind').innerHTML = `<span class="wind-arrow" style="transform:rotate(${(ws.windDir + 180) % 360}deg)">↑</span> ${(w.wind * 3.6).toFixed(0)} km/h ${cardinal(ws.windDir)}`;
    $('.gust').textContent = `${(w.gust * 3.6).toFixed(0)} km/h`;
    $('.cloud').textContent = `${Math.round(Math.max(w.cloudLow, w.cloudMid, w.cloudHigh) * 100)}%`;
    $('.vis').textContent = w.visibility >= 10000 ? `${(w.visibility / 1000).toFixed(0)} km` : `${(w.visibility / 1000).toFixed(1)} km`;
    const [aqT, aqC] = aqiLabel(w.aqi);
    $('.aqi').innerHTML = w.aqi != null ? `<span class="aqi-dot" style="background:${aqC}"></span>${Math.round(w.aqi)}` : '–';
    $('.aqi').title = aqT + (w.pm25 != null ? ` · PM2.5 ${w.pm25.toFixed(0)} µg/m³` : '');
    $('.pres').textContent = w.pressure ? `${Math.round(w.pressure)} hPa` : '–';
    const ev = app.astro.events;
    const p = app.clock.ist();
    const loc = localSunEvents(app.terrain, ev, p.year * 400 + p.doy);
    $('.sr').textContent = fmtIST(ev.sunrise); $('.ss').textContent = fmtIST(ev.sunset);
    $('.lsr').textContent = fmtIST(loc.rise); $('.lss').textContent = fmtIST(loc.set);
    $('.salt').textContent = `${app.astro.sun.alt.toFixed(1)}° ${cardinal(app.astro.sun.az)}`;
    $('.salt').title = `altitude ${app.astro.sun.alt.toFixed(2)}°, azimuth ${app.astro.sun.az.toFixed(1)}°`;
    $('.noon').textContent = `${fmtIST(ev.noon)} ${ev.noonAlt?.toFixed(0)}°`;
    $('.noon').title = `Solar noon; the sun culminates at ${ev.noonAlt?.toFixed(2)}°`;
    const mp = app.astro.moon;
    $('.moon').innerHTML = `${moonEmoji(mp.phaseDeg)} ${mp.name}, ${Math.round(mp.illum * 100)}% lit · ${mp.alt > 0 ? `up ${mp.alt.toFixed(0)}°` : 'below horizon'} · rises ${fmtIST(ev.moonrise)}`;
    // sun position bar (position of now within the day)
    const frac = p.hourFrac / 24;
    $('.sunbar i').style.left = `${frac * 100}%`;
    $('.sunbar i').style.background = isDay ? '#fff6d8' : '#c9d4ff';
    $('.hud-season').textContent = `${seasonIcon(app.season, app.U)} ${seasonName(Math.floor(app.season.doy))} · chinar leaves ${Math.round(app.season.chinarLeaf * 100)}% · ${app.U.uIce.value > 0.05 ? 'ice on the Dal' : `snowline ≈ ${Math.round(app.U.uSnowline.value / 10) * 10} m`}`;
    const age = app.api.data ? Math.round((Date.now() - app.api.data.fetchedAt) / 60000) : null;
    $('.hud-src').textContent = `Weather: Open-Meteo ${app.api.status}${age != null ? ` (${age} min ago)` : ''} · ${app.quality.name} quality`;
    // playground widgets
    if (document.activeElement !== dtIn) dtIn.value = toISTInput(ms);
    if (document.activeElement !== tod) tod.value = Math.floor(p.hourFrac * 60);
    refreshChips();
    fpsEl.textContent = `${app.fps.toFixed(0)} fps · ${app.quality.name} · ${Math.round(app.renderer.getPixelRatio() * 100)}% res`;
  };
  // the weather refreshes every 10 minutes: say so only when that changes something (it came online or dropped
  // out), not over the game every time
  let lastWxStatus = app.api.status === 'loading' ? null : app.api.status;
  app.api.onUpdate(() => {
    const s = app.api.status;
    if (s !== lastWxStatus) toast(s === 'live' ? '🌦️ Live weather updated from Open-Meteo' : '⚠️ Weather offline. Using cached data or climate normals.', 2200);
    lastWxStatus = s;
  });
}
