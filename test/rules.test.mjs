// Database rules tests. Run with: npm run test:rules (starts the Firebase emulators for the run).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const NS = "demo-bo-santa-default-rtdb";
const skip = HOST ? false : "needs the database emulator: npm run test:rules";

// The emulator accepts unsigned tokens, so any uid can be faked.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (uid) => {
  const t = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({
    sub: uid, user_id: uid, iat: t, exp: t + 3600, aud: "demo-bo-santa",
    iss: "https://securetoken.google.com/demo-bo-santa", firebase: { sign_in_provider: "anonymous" },
  })}.`;
};

// Sends a request as a user (or as the emulator owner, who skips the rules). Returns true if allowed.
async function req(who, method, path, body) {
  const auth = who === "owner" ? "" : `&auth=${token(who)}`;
  const res = await fetch(`http://${HOST}/${path}.json?ns=${NS}${auth}`, {
    method,
    headers: who === "owner" ? { Authorization: "Bearer owner" } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.ok;
}
const can = {
  read: (who, path) => req(who, "GET", path),
  set: (who, path, v) => req(who, "PUT", path, v),
  update: (who, v) => req(who, "PATCH", "", v),
};

before(async () => {
  if (skip) return;
  const rules = await readFile(new URL("../database.rules.json", import.meta.url), "utf8");
  const res = await fetch(`http://${HOST}/.settings/rules.json?ns=${NS}`, { method: "PUT", headers: { Authorization: "Bearer owner" }, body: rules });
  assert.ok(res.ok, "couldn't load rules");
  await can.set("owner", "", { config: { adminPin: "1234" }, game: { teams: { t1: { name: "Elves", colour: "#e6194b" } } } });
  assert.ok(await can.set("santa", "admins/santa", "1234"));
});

test("teams see the game but none of Santa's secrets", { skip }, async () => {
  assert.ok(await can.read("team", "game"));
  for (const path of ["secret", "locations", "config", "admins"]) assert.equal(await can.read("team", path), false, path);
  assert.equal(await can.set("team", "game/message", { text: "hi", at: 1 }), false);
  assert.equal(await can.set("team", "admins/team", "0000"), false);
  assert.ok(await can.set("team", "locations/t1/team", { lat: 54.6, lng: -5.93, ts: Date.now() }));
  assert.equal(await can.set("team", "locations/t1/someone-else", { lat: 54.6, lng: -5.93, ts: Date.now() }), false);
});

test("sealed traps can't be changed until the game ends", { skip }, async () => {
  assert.ok(await can.set("santa", "secret/traps/list", [{ name: "A" }, { name: "B" }]));
  assert.ok(await can.update("santa", { "secret/traps/sealedAt": 1, "secret/traps/payload": "p", "game/traps": { hash: "h", sealedAt: 1, count: 2 } }));

  assert.equal(await can.set("santa", "secret/traps/list", [{ name: "C" }]), false, "edit list");
  assert.equal(await can.set("santa", "secret/traps/sealedAt", null), false, "unseal");
  assert.equal(await can.set("santa", "game/traps", { hash: "other" }), false, "swap the public fingerprint");
  assert.equal(await can.set("santa", "game/traps", null), false, "delete the public fingerprint");
  assert.ok(await can.set("santa", "secret/notes", "still editable"));
});

test("the bar is locked while a game runs, and a reset doesn't unseal the traps", { skip }, async () => {
  assert.ok(await can.update("santa", { "secret/bar": { lat: 54.6, lng: -5.92 }, "secret/barName": "The Sunflower" }));
  assert.ok(await can.update("santa", { "game/state": { round: -1, total: 5, nextAt: 1, interval: 1 }, "game/barSeal": { hash: "b", at: 1 } }));

  assert.equal(await can.set("santa", "secret/bar", { lat: 54.5, lng: -5.9 }), false, "move bar");
  assert.equal(await can.set("santa", "secret/barName", "Elsewhere"), false, "rename bar");
  assert.equal(await can.set("santa", "game/barSeal", { hash: "other", at: 2 }), false, "swap bar fingerprint");

  const unseal = { "game/traps": null, "secret/traps/sealedAt": null, "secret/traps/payload": null };
  assert.equal(await can.update("santa", { "game/state": null, ...unseal }), false, "reset that also unseals");
  assert.ok(await can.update("santa", { "game/state": null, "game/barSeal": null, locations: null }), "plain reset");
  assert.ok(await can.set("santa", "secret/bar", { lat: 54.5, lng: -5.9 }), "bar moves after a reset");
  assert.equal(await can.set("santa", "secret/traps/list", [{ name: "C" }]), false, "traps still sealed after reset");
});

test("ending the game unlocks everything", { skip }, async () => {
  assert.ok(await can.update("santa", { "game/state": { round: 0, total: 5, nextAt: 1, interval: 1 }, "game/barSeal": { hash: "b", at: 1 } }));
  assert.equal(await can.set("team", "game/reveal", { at: 1, bar: "x" }), false, "teams can't end the game");
  assert.ok(await can.set("santa", "game/reveal", { at: 1, bar: "x", traps: "p" }));
  assert.ok(await can.update("santa", {
    "game/state": null, "game/barSeal": null, "game/reveal": null, "game/traps": null,
    "secret/traps/sealedAt": null, "secret/traps/payload": null,
  }));
  assert.ok(await can.set("santa", "secret/traps/list", [{ name: "C" }]));
});
