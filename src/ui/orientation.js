// Phones: ask for landscape, and offer full screen where the browser allows it.
// The "turn your phone" card (#rotate in index.html) is shown by CSS alone, on a touch screen held upright, so it is
// up from the very first paint, over the loading screen too. This only wires its buttons and keeps the choice to carry
// on in portrait for the rest of the visit.
const KEY = 'srinagar-sim-portrait-ok';
const root = document.documentElement;

/** full screen is on offer only where an element can actually go full screen (not iPhone Safari) */
export const canFullscreen = () => !!(root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true);
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;

export async function toggleFullscreen(on = !fsElement()) {
  try {
    if (on) {
      await (root.requestFullscreen?.({ navigationUI: 'hide' }) ?? root.webkitRequestFullscreen?.());
      // Android can then hold the screen in landscape; elsewhere this throws and the phone's own rotation decides
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } else if (fsElement()) await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.());
  } catch (e) { console.info('[fullscreen]', e?.message || e); }
}

export function setupOrientation() {
  const el = document.getElementById('rotate');
  if (!el) return;
  if (sessionGet()) root.classList.add('portrait-ok');
  const fs = el.querySelector('.rt-fs');
  if (fs && canFullscreen()) { fs.hidden = false; fs.onclick = () => toggleFullscreen(true); }
  el.querySelector('.rt-skip').onclick = () => { root.classList.add('portrait-ok'); sessionSet(); };
}

// "carry on in portrait" lasts for this visit (a tab), not for good: next time the phone may well be turned
function sessionGet() { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } }
function sessionSet() { try { sessionStorage.setItem(KEY, '1'); } catch { /* not remembered this time */ } }
