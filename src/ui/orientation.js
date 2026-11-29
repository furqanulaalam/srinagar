// Phones. For now the city is made for a computer: a phone is asked to open the page on one instead (#phone in
// index.html), and nothing heavy loads unless they choose to try anyway. Past that, the phone layout still applies:
// a "turn your phone" card (#rotate) when it is held upright, and full screen where the browser allows it.
// Both cards are shown by CSS alone, so they are up from the very first paint; this wires their buttons and keeps
// each choice for the rest of the visit (the tab).
const root = document.documentElement;

/** a phone, in either orientation: a touch screen whose short side is phone-sized (tablets and laptops aren't).
 *  The same query as styles.css's #phone rule, so the card and the decision never disagree */
export const PHONE_QUERY = '(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 600px)';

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

/** resolves when the city may load: at once on a computer or tablet, on a phone only after "Try it anyway" */
export function phoneGate() {
  const el = document.getElementById('phone');
  if (sessionGet('srinagar-sim-phone-ok')) root.classList.add('phone-ok');
  if (!el || root.classList.contains('phone-ok') || !matchMedia(PHONE_QUERY).matches) return Promise.resolve();
  const share = el.querySelector('.ph-share');
  share.onclick = async () => {
    const url = location.href.split('#')[0];
    try {
      if (navigator.share) await navigator.share({ title: document.title, url });
      else { await navigator.clipboard.writeText(url); share.textContent = 'Link copied ✓'; }
    } catch (e) { if (e?.name !== 'AbortError') share.textContent = url; } // no share sheet or clipboard: show the link
  };
  return new Promise((resolve) => {
    el.querySelector('.ph-try').onclick = () => { root.classList.add('phone-ok'); sessionSet('srinagar-sim-phone-ok'); resolve(); };
  });
}

export function setupOrientation() {
  const el = document.getElementById('rotate');
  if (!el) return;
  if (sessionGet('srinagar-sim-portrait-ok')) root.classList.add('portrait-ok');
  const fs = el.querySelector('.rt-fs');
  if (fs && canFullscreen()) { fs.hidden = false; fs.onclick = () => toggleFullscreen(true); }
  el.querySelector('.rt-skip').onclick = () => { root.classList.add('portrait-ok'); sessionSet('srinagar-sim-portrait-ok'); };
}

// a choice lasts for this visit (a tab), not for good: next time things may be different
function sessionGet(key) { try { return sessionStorage.getItem(key) === '1'; } catch { return false; } }
function sessionSet(key) { try { sessionStorage.setItem(key, '1'); } catch { /* not remembered this time */ } }
