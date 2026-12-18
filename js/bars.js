// Belfast's pubs and bars from OpenStreetMap, built by scripts/update-bars.mjs. Loaded once.
let cache = null;

export function loadBars() {
  cache ??= fetch(new URL("../data/bars.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  return cache;
}
