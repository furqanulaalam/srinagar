// Fetch the baked data files. A missing file on a misconfigured host comes back as an HTML 404 page, which
// .json() would report as "Unexpected token <": name the file instead, so the loader says what went wrong.
async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`couldn’t load ${url.split('/').pop()} (HTTP ${r.status})`);
  return r;
}
export const fetchJSON = async (url) => (await get(url)).json();
export const fetchBin = async (url) => (await get(url)).arrayBuffer();
