export const $ = (sel) => document.querySelector(sel);

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function fmtCountdown(ms) {
  if (ms <= 0) return "any moment";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function fmtAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)}h ${m % 60}m ago`;
}

export const TEAM_COLOURS = [
  "#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4",
  "#00a3c4", "#f032e6", "#9a6324", "#008080", "#800000",
];

// Keeps the screen on while the page is open, where the browser supports it.
let wakeLock = null;
let wantAwake = false;
export async function setKeepAwake(on) {
  wantAwake = on;
  if (!("wakeLock" in navigator)) return false;
  try {
    if (on && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
    return true;
  } catch {
    return false;
  }
}
document.addEventListener("visibilitychange", () => {
  if (wantAwake && document.visibilityState === "visible") setKeepAwake(true);
});

export function toast(text, ms = 4000) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}

export function showSetupNotice() {
  document.body.innerHTML = `
    <div class="setup">
      <h1>Almost there</h1>
      <p>This app isn't connected to Firebase yet. Paste your Firebase config into <code>js/config.js</code>,
      following the steps in the README.</p>
    </div>`;
}
