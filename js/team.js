import { $, escapeHtml, fmtCountdown, fmtTime, fmtAgo, toast, showSetupNotice } from "./ui.js";
import { isConfigured, connect, now, asList, ref, onValue, set, serverTimestamp } from "./firebase.js";
import { makeMap, drawCircles, circleBounds } from "./map.js";
import { GAME_TITLE, MAP_CENTRE, MAP_ZOOM } from "./config.js";

const L = window.L;
const SEND_EVERY = 20000; // ms between location updates while the page stays open

document.title = GAME_TITLE;
$("#title").textContent = GAME_TITLE;

if (!isConfigured()) {
  showSetupNotice();
} else {
  main().catch((err) => {
    console.error(err);
    $("#roundLabel").textContent = "Couldn't connect";
    toast(`Couldn't connect: ${err.message}`, 15000);
  });
}

async function main() {
  const map = makeMap("map");
  const circlesLayer = L.layerGroup().addTo(map);
  const { db, uid } = await connect();

  let game = {};
  let team = JSON.parse(localStorage.getItem("team") || "null"); // { id, who }
  let selected = team?.id ?? null;
  let firstRender = true;
  let me = null;
  let fix = null;
  let lastSent = 0;
  let lastSentAt = null;
  let locError = null;
  let watchId = null;

  const teams = () => game.teams || {};
  const circles = () => asList(game.circles);
  const round = () => game.state?.round ?? -1;

  onValue(ref(db, "game"), (snap) => {
    game = snap.val() || {};
    if (team && !teams()[team.id]) leaveTeam();
    renderTeamChip();
    renderJoin();
    renderCircles();
    renderMessage();
    tick();
    if (!team) openJoin();
  });

  // ---- Circles ----

  function renderCircles() {
    const cs = circles();
    const r = round();
    drawCircles(circlesLayer, cs, r);
    const seen = Number(localStorage.getItem("seenRound") ?? -1);
    if (r < 0) {
      localStorage.setItem("seenRound", "-1");
    } else if (cs[r] && (r !== seen || firstRender)) {
      localStorage.setItem("seenRound", String(r));
      map.fitBounds(circleBounds(cs[r]), { padding: [30, 30] });
      if (r > seen) {
        toast(r === 0 ? "🎯 The first circle is out!" : "🎯 The circle has shrunk!");
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
      }
    }
    firstRender = false;
  }

  $("#recentre").addEventListener("click", () => {
    const c = circles()[round()];
    if (c) map.fitBounds(circleBounds(c), { padding: [30, 30] });
    else map.setView(MAP_CENTRE, MAP_ZOOM);
  });

  function renderMessage() {
    const m = game.message;
    const el = $("#msg");
    if (m?.text) {
      el.innerHTML = `🎅 ${escapeHtml(m.text)} <span class="muted">${fmtTime(m.at)}</span>`;
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  }

  function tick() {
    const st = game.state;
    const r = round();
    let label;
    let big;
    if (!st) {
      label = "Waiting for Santa to start";
      big = "🎄";
    } else if (r < 0) {
      label = `First circle at ${fmtTime(st.nextAt)}`;
      big = fmtCountdown(st.nextAt - now());
    } else {
      label = st.nextAt ? `Circle ${r + 1} of ${st.total} · shrinks in` : `Circle ${r + 1} of ${st.total}`;
      big = st.nextAt ? fmtCountdown(st.nextAt - now()) : "Final circle 🎯";
    }
    $("#roundLabel").textContent = label;
    $("#countdown").textContent = big;

    let status;
    if (!team) status = "📍 Pick your team to start sharing";
    else if (locError) status = `⚠️ ${locError}`;
    else if (lastSentAt) status = `📍 Santa got your location ${fmtAgo(now() - lastSentAt)}`;
    else status = "📍 Finding you…";
    $("#locStatus").textContent = status;
    $("#locStatus").classList.toggle("warn", Boolean(locError));
  }
  setInterval(tick, 1000);

  // ---- Team picker ----

  function renderTeamChip() {
    const t = team && teams()[team.id];
    $("#teamBtn").innerHTML = t
      ? `<span class="dot" style="background:${escapeHtml(t.colour)}"></span>${escapeHtml(t.name)}`
      : "Pick team";
  }

  function renderJoin() {
    const entries = Object.entries(teams());
    const list = $("#teamList");
    if (!entries.length) {
      list.innerHTML = `<p class="small">Santa hasn't set up the teams yet. Hang tight.</p>`;
    } else {
      list.innerHTML = entries
        .map(
          ([id, t]) => `<button type="button" class="team-option ${id === selected ? "selected" : ""}" data-id="${escapeHtml(id)}">
            <span class="dot" style="background:${escapeHtml(t.colour)}"></span>${escapeHtml(t.name)}</button>`
        )
        .join("");
    }
    $("#joinBtn").disabled = !selected || !teams()[selected];
  }

  $("#teamList").addEventListener("click", (e) => {
    const btn = e.target.closest(".team-option");
    if (!btn) return;
    selected = btn.dataset.id;
    renderJoin();
  });

  function openJoin() {
    $("#who").value = team?.who ?? localStorage.getItem("who") ?? "";
    $("#joinModal").classList.remove("hidden");
  }

  $("#teamBtn").addEventListener("click", openJoin);

  $("#joinBtn").addEventListener("click", () => {
    if (team && team.id !== selected) clearMyLocation(team.id);
    const who = $("#who").value.trim().slice(0, 40);
    localStorage.setItem("who", who);
    team = { id: selected, who };
    localStorage.setItem("team", JSON.stringify(team));
    $("#joinModal").classList.add("hidden");
    renderTeamChip();
    lastSent = 0;
    startWatch();
    tick();
  });

  function leaveTeam() {
    team = null;
    selected = null;
    localStorage.removeItem("team");
    stopWatch();
  }

  // ---- Location ----

  function startWatch() {
    if (!("geolocation" in navigator)) {
      locError = "This browser can't share location";
      return;
    }
    if (watchId != null) return;
    watchId = navigator.geolocation.watchPosition(onFix, onError, {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 30000,
    });
  }

  function stopWatch() {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  function onFix(pos) {
    locError = null;
    fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
    if (!me) {
      me = L.circleMarker([fix.lat, fix.lng], {
        radius: 8, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1,
      }).addTo(map).bindTooltip("You");
    } else {
      me.setLatLng([fix.lat, fix.lng]);
    }
    if (Date.now() - lastSent >= SEND_EVERY) send();
  }

  function onError(err) {
    locError =
      err.code === 1
        ? "Location is blocked. Allow it for this site in your phone's settings so Santa can see you."
        : "Can't get a GPS fix yet. Keep the app open for a moment.";
    tick();
  }

  async function send() {
    if (!team || !fix) return;
    lastSent = Date.now();
    const data = {
      lat: fix.lat,
      lng: fix.lng,
      acc: Math.round(fix.acc || 0),
      ts: serverTimestamp(),
    };
    if (team.who) data.who = team.who;
    try {
      await set(ref(db, `locations/${team.id}/${uid}`), data);
      lastSentAt = now();
    } catch (err) {
      lastSent = 0;
      locError = `Couldn't send your location (${err.message})`;
    }
    tick();
  }

  function clearMyLocation(teamId) {
    set(ref(db, `locations/${teamId}/${uid}`), null).catch(() => {});
  }

  // Phones pause GPS in the background. Each time the app comes back to the front, send a fresh location.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !team) return;
    lastSent = 0;
    startWatch();
    navigator.geolocation?.getCurrentPosition(onFix, onError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 30000,
    });
  });

  if (team) startWatch();
}
