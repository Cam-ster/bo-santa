// Sealing: Santa publishes a fingerprint (SHA-256) of the trap bars when they are locked in, and the
// full list when the game ends. Every team's phone checks the list matches the fingerprint, so nobody,
// Santa included, can quietly change the traps mid-game. A random nonce stops anyone guessing the
// list from the fingerprint. No browser or Firebase imports, so this file can be tested in Node.

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256(text) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

function nonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

// Returns the exact text that was sealed and its fingerprint. Keep the text secret until the reveal.
export async function seal(contents) {
  const payload = JSON.stringify({ ...contents, nonce: nonce() });
  return { payload, hash: await sha256(payload) };
}

// The revealed contents if they match the fingerprint, otherwise null.
export async function openSeal(payload, hash) {
  if (typeof payload !== "string" || !hash) return null;
  if ((await sha256(payload)) !== hash) return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

// A short code teams can read out or screenshot, for example "7F3A 92C1".
export const sealCode = (hash) => (hash ? `${hash.slice(0, 4)}\u00a0${hash.slice(4, 8)}`.toUpperCase() : "");
