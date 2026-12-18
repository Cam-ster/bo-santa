// Rebuilds data/bars.json from OpenStreetMap: every named pub and bar in and around Belfast.
//   node scripts/update-bars.mjs                 fetch from the Overpass API
//   node scripts/update-bars.mjs saved.json      use an Overpass response saved earlier
import { readFile, writeFile } from "node:fs/promises";

const BBOX = [54.545, -6.03, 54.655, -5.83]; // south, west, north, east
const QUERY = `[out:json][timeout:60];nwr["amenity"~"^(pub|bar|biergarten)$"](${BBOX.join(",")});out center tags;`;
const OUT = new URL("../data/bars.json", import.meta.url);

async function fetchOverpass() {
  let wait = 5000;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "bo-santa/1.0" },
      body: new URLSearchParams({ data: QUERY }),
    });
    if (res.ok) return res.json();
    console.log(`Overpass busy (${res.status}), retrying in ${wait / 1000}s`);
    await new Promise((r) => setTimeout(r, wait));
    wait *= 2;
  }
  throw new Error("Overpass kept failing. Try again later.");
}

const raw = process.argv[2] ? JSON.parse(await readFile(process.argv[2], "utf8")) : await fetchOverpass();

const round6 = (n) => Math.round(n * 1e6) / 1e6;
const bars = [];
for (const e of raw.elements) {
  const name = e.tags?.name?.trim();
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  if (!name || lat == null || lng == null) continue;
  // The same pub is sometimes mapped twice (a point and a building). Keep one.
  const dupe = bars.some((b) => b.name === name && Math.abs(b.lat - lat) < 0.0005 && Math.abs(b.lng - lng) < 0.0008);
  if (!dupe) bars.push({ id: `${e.type[0]}${e.id}`, name, lat: round6(lat), lng: round6(lng) });
}
bars.sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

await writeFile(OUT, `${JSON.stringify(bars, null, 0).replace(/\},\{/g, "},\n{")}\n`);
console.log(`Wrote ${bars.length} bars to data/bars.json`);
