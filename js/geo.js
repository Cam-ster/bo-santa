// Pure geometry helpers. No browser or Firebase imports, so this file can be tested in Node.

const EARTH_RADIUS = 6371000; // metres
const RAD = Math.PI / 180;

// The bar always sits inside this fraction of a circle's radius, so it is never right on the edge.
export const INNER = 0.85;

// Equirectangular projection around an origin. Accurate to centimetres across a city.
export function toLocal(origin, p) {
  return {
    x: (p.lng - origin.lng) * RAD * EARTH_RADIUS * Math.cos(origin.lat * RAD),
    y: (p.lat - origin.lat) * RAD * EARTH_RADIUS,
  };
}

export function fromLocal(origin, x, y) {
  return {
    lat: origin.lat + y / EARTH_RADIUS / RAD,
    lng: origin.lng + x / (EARTH_RADIUS * Math.cos(origin.lat * RAD)) / RAD,
  };
}

// Great-circle distance in metres.
export function distance(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

export const isInside = (p, circle) => distance(p, circle) <= circle.r;

// The places that sit inside a circle. With no circle, none do.
export function placesInside(places, circle) {
  return circle ? places.filter((p) => isInside(p, circle)) : [];
}

// The list of radii, largest first. Stops at minRadius, and skips a final step that would barely shrink.
export function radiiFor({ startRadius, factor, minRadius }) {
  if (!(startRadius > 0)) throw new Error("Start radius must be above zero");
  if (!(factor >= 0.2 && factor <= 0.9)) throw new Error("Shrink must be between 20% and 90%");
  if (!(minRadius > 0)) throw new Error("Smallest radius must be above zero");
  const radii = [Math.round(startRadius)];
  while (radii.length < 20) {
    const last = radii[radii.length - 1];
    if (last <= minRadius) break;
    const next = Math.round(Math.max(minRadius, last * factor));
    if (last - next < last * 0.15) break;
    radii.push(next);
  }
  return radii;
}

function randomInDisc(radius, rng) {
  const angle = 2 * Math.PI * rng();
  const r = radius * Math.sqrt(rng());
  return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

// Builds the full set of nested circles for the night.
// Every circle contains the bar (within INNER of its radius) and sits wholly inside the previous circle.
// Circles are placed at random, so the bar is never simply the centre.
export function generateSchedule(bar, opts, rng = Math.random) {
  const radii = radiiFor(opts);
  const centres = []; // local metres, bar at (0, 0)

  radii.forEach((r, k) => {
    if (k === 0) {
      centres.push(randomInDisc(INNER * r, rng));
      return;
    }
    const prev = centres[k - 1];
    const room = radii[k - 1] - r - 1; // 1 m slack for rounding
    let chosen = null;
    for (let i = 0; i < 2000 && !chosen; i++) {
      const p = randomInDisc(INNER * r, rng);
      if (Math.hypot(p.x - prev.x, p.y - prev.y) <= room) chosen = p;
    }
    if (!chosen) {
      // Fallback: walk from the bar towards the previous centre. Always satisfies both rules.
      const d = Math.hypot(prev.x, prev.y);
      const t = Math.min(INNER * r, d);
      chosen = d === 0 ? { x: 0, y: 0 } : { x: (prev.x / d) * t, y: (prev.y / d) * t };
    }
    centres.push(chosen);
  });

  return radii.map((r, k) => {
    const c = fromLocal(bar, centres[k].x, centres[k].y);
    return { lat: round6(c.lat), lng: round6(c.lng), r };
  });
}
