import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, openSeal, sealCode } from "../js/seal.js";
import { placesInside } from "../js/geo.js";

const TRAPS = [
  { name: "Kelly's Cellars", lat: 54.6005, lng: -5.9318 },
  { name: "The Duke of York", lat: 54.6013, lng: -5.9271 },
];

test("a sealed list opens with its own fingerprint", async () => {
  const s = await seal({ traps: TRAPS });
  assert.match(s.hash, /^[0-9a-f]{64}$/);
  assert.deepEqual((await openSeal(s.payload, s.hash)).traps, TRAPS);
});

test("a changed list does not match the fingerprint", async () => {
  const s = await seal({ traps: TRAPS });
  const swapped = s.payload.replace("Kelly's Cellars", "The Crown");
  assert.equal(await openSeal(swapped, s.hash), null);
  assert.equal(await openSeal(s.payload, null), null);
  assert.equal(await openSeal(undefined, s.hash), null);
});

test("the same list sealed twice gives different fingerprints, so it can't be guessed", async () => {
  const a = await seal({ traps: TRAPS });
  const b = await seal({ traps: TRAPS });
  assert.notEqual(a.hash, b.hash);
});

test("seal codes are short and readable", () => {
  assert.equal(sealCode("7f3a92c1deadbeef"), "7F3A\u00a092C1");
  assert.equal(sealCode(undefined), "");
});

test("only places inside the circle are counted", () => {
  const circle = { lat: 54.6007, lng: -5.9264, r: 200 };
  const near = { lat: 54.6012, lng: -5.9264 }; // about 55 m north
  const far = { lat: 54.5859, lng: -5.9349 }; // Botanic, well outside
  assert.deepEqual(placesInside([near, far], circle), [near]);
  assert.deepEqual(placesInside([near, far], null), []);
});
