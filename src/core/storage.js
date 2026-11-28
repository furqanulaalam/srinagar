// localStorage that never throws: blocked storage (sandboxed iframes, some privacy modes) or a full quota
// must not stop the city from loading; settings simply aren't remembered.
export function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* not remembered this time */ }
}
