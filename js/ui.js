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
// Emoji, so they look at home on every phone. Use icon("name") in markup, or <i data-icon="name"> in HTML.

const EMOJI = {
  target: "⭕", locate: "📍", pin: "🎅", users: "👥", lock: "🔒", unlock: "🔓", clock: "⏰", send: "📣",
  skip: "⏩", reroll: "🎲", flag: "🚀", x: "✕", search: "🔍", check: "✅", mug: "🍺", bomb: "💣",
  megaphone: "🎅", copy: "📋", eye: "🏁", sun: "☀️", trash: "🗑️", plus: "➕", alert: "⚠️", tick: "✓",
};

export const icon = (name, cls = "") => `<span class="emo ${cls}" aria-hidden="true">${EMOJI[name] ?? ""}</span>`;

// Swaps every <i data-icon="name"> in the page for its emoji.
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
