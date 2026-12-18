export const $ = (sel) => document.querySelector(sel);

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function fmtCountdown(ms) {
  if (ms <= 0) return "0:00";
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
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)}h ${m % 60}m ago`;
}

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export const TEAM_COLOURS = [
  "#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4",
  "#00a3c4", "#f032e6", "#9a6324", "#008080", "#800000",
];

// ---- Icons ----
// One small hand-drawn set, 24px grid, drawn with the current text colour. Use icon("name") in markup.

const ICONS = {
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  pin: '<path d="M12 21.5s7-6.3 7-11.5a7 7 0 0 0-14 0c0 5.2 7 11.5 7 11.5z"/><circle cx="12" cy="10" r="2.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4"/><path d="M18 14.8c1.8.6 3 2.4 3.5 5.2"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5z"/>',
  skip: '<path d="M4 6.5 11 12l-7 5.5zM12.5 6.5 19.5 12l-7 5.5z"/>',
  reroll: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 20.5 20.5"/>',
  check: '<path d="M5 12.5 9.5 17 19 7"/>',
  mug: '<path d="M5 8.5h10V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M15 11h2a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2h-2"/><path d="M5 8.5a3 3 0 0 1 3.4-3 3.5 3.5 0 0 1 6.2.8A2.3 2.3 0 0 1 15 8.5"/><path d="M8.5 12v5M11.5 12v5"/>',
  bomb: '<circle cx="10.5" cy="14" r="6.5"/><path d="M15 9.5l2-2"/><path d="M16 6.5l2.5 2.5"/><path d="M19.5 2.5v2M21.5 4.5h-2"/>',
  megaphone: '<path d="M3.5 10v4h3.5l7 5V5l-7 5z"/><path d="M17.5 9a4 4 0 0 1 0 6"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13.5h10L18 7M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
};

export const icon = (name, cls = "") =>
  `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ""}</svg>`;

// Swaps every <i data-icon="name"> in the page for its SVG.
export function drawIcons(root = document) {
  root.querySelectorAll("i[data-icon]").forEach((el) => {
    el.outerHTML = icon(el.dataset.icon, el.className);
  });
}

// ---- Screen wake lock ----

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

// ---- Toast ----

export function toast(text, ms = 3500) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}

// ---- Confirm sheet ----
// A styled replacement for confirm(). Resolves true if the person taps the main button.

export function ask({ title, body = "", ok = "OK", cancel = "Cancel", danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal";
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="askTitle">
        <h2 id="askTitle">${escapeHtml(title)}</h2>
        ${body ? `<p class="sheet-body">${escapeHtml(body)}</p>` : ""}
        <div class="sheet-actions">
          <button type="button" class="btn" data-a="no">${escapeHtml(cancel)}</button>
          <button type="button" class="btn ${danger ? "danger-solid" : "primary"}" data-a="yes">${escapeHtml(ok)}</button>
        </div>
      </div>`;
    const done = (answer) => {
      wrap.remove();
      document.removeEventListener("keydown", onKey);
      resolve(answer);
    };
    const onKey = (e) => e.key === "Escape" && done(false);
    wrap.addEventListener("click", (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a) done(a === "yes");
      else if (e.target === wrap) done(false);
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-a="yes"]').focus();
  });
}

export function showSetupNotice() {
  document.body.innerHTML = `
    <div class="setup">
      <h1>Almost there</h1>
      <p>This app isn't connected to Firebase yet. Paste your Firebase config into <code>js/config.js</code>,
      following the steps in the README.</p>
    </div>`;
}
