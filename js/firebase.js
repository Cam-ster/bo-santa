import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  connectAuthEmulator,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getDatabase,
  connectDatabaseEmulator,
  ref,
  onValue,
  get,
  set,
  update,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { firebaseConfig } from "./config.js";

export { ref, onValue, get, set, update, serverTimestamp };

// Add ?emulator to the URL to run against the local Firebase emulators (see README).
const useEmulator = new URLSearchParams(location.search).has("emulator");
const EMULATOR_CONFIG = {
  apiKey: "demo-key",
  projectId: "demo-bo-santa",
  databaseURL: "http://127.0.0.1:9000?ns=demo-bo-santa-default-rtdb",
};

export const isConfigured = () => useEmulator || !String(firebaseConfig.apiKey).startsWith("PASTE");

let db = null;
let offset = 0;

// Signs in anonymously (the session is remembered on the device) and returns { db, uid }.
export async function connect() {
  const app = initializeApp(useEmulator ? EMULATOR_CONFIG : firebaseConfig);
  const auth = getAuth(app);
  db = getDatabase(app);
  if (useEmulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectDatabaseEmulator(db, "127.0.0.1", 9000);
  }
  onValue(ref(db, ".info/serverTimeOffset"), (s) => (offset = s.val() || 0));
  const user = await new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (u) => {
      if (u) {
        stop();
        resolve(u);
      }
    });
    signInAnonymously(auth).catch(reject);
  });
  return { db, uid: user.uid };
}

// Time corrected to Firebase's clock, so every phone agrees on when circles shrink.
export const now = () => Date.now() + offset;

// Firebase may return a list as an array or as an object keyed "0", "1"... This always gives an array.
export function asList(value) {
  if (!value) return [];
  return Object.entries(value)
    .filter(([, v]) => v != null)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, v]) => v);
}
