// Run with: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSchedule, radiiFor, distance, INNER } from "../js/geo.js";

const BELFAST_BARS = [
  { lat: 54.6007, lng: -5.9264 }, // Cathedral Quarter
  { lat: 54.5859, lng: -5.9349 }, // Botanic
  { lat: 54.5973, lng: -5.9301 }, // City Hall
];

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test("radii shrink, end at the minimum and never barely shrink", () => {
  const radii = radiiFor({ startRadius: 1200, factor: 0.65, minRadius: 150 });
  assert.equal(radii[0], 1200);
  for (let i = 1; i < radii.length; i++) {
    assert.ok(radii[i] < radii[i - 1]);
    assert.ok(radii[i - 1] - radii[i] >= radii[i - 1] * 0.15 - 1);
  }
  assert.ok(radii[radii.length - 1] >= 150);
});

test("every circle contains the bar and sits inside the previous circle", () => {
  const settings = [
    { startRadius: 1200, factor: 0.65, minRadius: 150 },
    { startRadius: 2000, factor: 0.5, minRadius: 100 },
    { startRadius: 800, factor: 0.85, minRadius: 300 },
    { startRadius: 1500, factor: 0.2, minRadius: 50 },
  ];
  for (const bar of BELFAST_BARS) {
    for (const opts of settings) {
      for (let seed = 1; seed <= 300; seed++) {
        const circles = generateSchedule(bar, opts, seeded(seed));
        circles.forEach((c, k) => {
          const toBar = distance(c, bar);
          assert.ok(toBar <= INNER * c.r + 1, `bar outside circle ${k} (seed ${seed})`);
          if (k > 0) {
            const prev = circles[k - 1];
            assert.ok(distance(c, prev) + c.r <= prev.r + 1, `circle ${k} spills out (seed ${seed})`);
          }
        });
      }
    }
  }
});

test("the bar is not always at the centre", () => {
  const bar = BELFAST_BARS[0];
  const offsets = [];
  for (let seed = 1; seed <= 50; seed++) {
    const [first] = generateSchedule(bar, { startRadius: 1200, factor: 0.65, minRadius: 150 }, seeded(seed));
    offsets.push(distance(first, bar));
  }
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  assert.ok(mean > 300, `mean offset only ${mean} m`);
});

test("bad settings are rejected", () => {
  assert.throws(() => radiiFor({ startRadius: 1000, factor: 0.95, minRadius: 100 }));
  assert.throws(() => radiiFor({ startRadius: 0, factor: 0.5, minRadius: 100 }));
});
