import { $, escapeHtml, fmtCountdown, fmtTime, fmtAgo, plural, toast, showSetupNotice, drawIcons, icon } from "./ui.js";
import { isConfigured, connect, now, asList, ref, onValue, set, serverTimestamp } from "./firebase.js";
import { makeMap, drawCircles, barsLayer, circleBounds, pinIcon, meIcon, trackOverlay } from "./map.js";
import { placesInside } from "./geo.js";
import { openSeal, sealCode } from "./seal.js";
import { loadBars } from "./bars.js";
import { GAME_TITLE, MAP_CENTRE, MAP_ZOOM } from "./config.js";

const L = window.L;
const SEND_EVERY = 20000; // ms between location updates while the page stays open

document.title = GAME_TITLE;
$("#title").textContent = GAME_TITLE;
drawIcons();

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
  const revealLayer = L.layerGroup().addTo(map);
  const fit = trackOverlay(map, $("#card"), [$(".topbar"), $("#msg")]);
  const drawBars = barsLayer(map, barPopup);
  const [{ db, uid }, bars] = await Promise.all([connect(), loadBars()]);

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
  let revealKey = null;

  const teams = () => game.teams || {};
  const circles = () => asList(game.circles);
  const round = () => game.state?.round ?? -1;
  const live = () => circles()[round()] ?? null;
  const ended = () => Boolean(game.reveal);
  const showBars = () => game.showBars !== false;

  onValue(ref(db, "game"), (snap) => {
    game = snap.val() || {};
    if (team && !teams()[team.id]) leaveTeam();
    renderTeamChip();
    renderJoin();
    renderCircles();
    renderMessage();
    renderReveal();
    tick();
    if (!team) openJoin();
  });

  // ---- Circles and bars ----

  function barPopup(b, inside) {
    return `<strong>${escapeHtml(b.name)}</strong><span>${live() ? (inside ? "Inside the circle" : "Outside the circle") : "🍺"}</span>`;
  }

  function renderCircles() {
    const cs = circles();
    const r = round();
    drawCircles(circlesLayer, cs, r);
    drawBars(showBars() ? bars : [], live());
    const seen = Number(localStorage.getItem("seenRound") ?? -1);
    if (r < 0) {
      localStorage.setItem("seenRound", "-1");
    } else if (cs[r] && (r !== seen || firstRender) && !ended()) {
      localStorage.setItem("seenRound", String(r));
      fit(circleBounds(cs[r]));
      if (r > seen) {
        toast(r === 0 ? "The first circle is out" : "The circle has shrunk");
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
      }
    }
    firstRender = false;
  }

  $("#showCircle").addEventListener("click", () => {
    const c = live();
    if (c) fit(circleBounds(c));
    else map.setView(MAP_CENTRE, MAP_ZOOM);
  });

  $("#showMe").addEventListener("click", () => {
    if (fix) return map.setView([fix.lat, fix.lng], Math.max(map.getZoom(), 16));
    toast(team ? "Still finding you. Give it a moment." : "Pick your team first");
  });

  function renderMessage() {
    const m = game.message;
    $("#msg").classList.toggle("hidden", !m?.text);
    if (!m?.text) return;
    $("#msgFrom").textContent = fmtTime(m.at);
    $("#msgText").textContent = m.text;
  }

  // ---- Status card ----

  function setCount(text, words = false) {
    $("#countdown").textContent = text;
    $("#countdown").classList.toggle("words", words);
  }

  function tick() {
    const st = game.state;
    const r = round();
    const done = ended();
    $("#card").classList.toggle("ended", done);

    if (done) {
      $("#roundLabel").textContent = "Game over";
      setCount("Santa's been found", true);
      $("#countSub").textContent = "";
    } else if (!st) {
      $("#roundLabel").textContent = "Not started";
      setCount("Waiting for Santa", true);
      $("#countSub").textContent = "The first circle appears here when the game starts.";
    } else if (r < 0) {
      $("#roundLabel").textContent = `First circle at ${fmtTime(st.nextAt)}`;
      setCount(fmtCountdown(st.nextAt - now()));
      $("#countSub").textContent = "until the first circle";
    } else if (st.nextAt) {
      $("#roundLabel").textContent = `Circle ${r + 1} of ${st.total}`;
      setCount(fmtCountdown(st.nextAt - now()));
      $("#countSub").textContent = "until it shrinks";
    } else {
      $("#roundLabel").textContent = `Circle ${st.total} of ${st.total}`;
      setCount("Final circle", true);
      $("#countSub").textContent = "Santa is in there somewhere.";
    }

    const total = st?.total ?? 0;
    $("#pips").innerHTML = st && !done
      ? Array.from({ length: total }, (_, k) => `<li class="${k < r ? "done" : k === r ? "now" : ""}"></li>`).join("")
      : "";

    const c = live();
    const inside = placesInside(bars, c).length;
    $("#barsFact").classList.toggle("hidden", !c || done || !bars.length || !showBars());
    $("#barsText").innerHTML = `<b>${inside}</b> ${inside === 1 ? "bar" : "bars"} in the circle`;

    const traps = game.traps;
    $("#trapsFact").classList.toggle("hidden", !traps || done);
    if (traps) $("#trapsText").textContent = `${plural(traps.count, "trap")} sealed ${fmtTime(traps.sealedAt)} · ${sealCode(traps.hash)}`;

    let led = "off";
    let text;
    if (!team) text = "Pick your team to share your location";
    else if (locError) [led, text] = ["bad", locError];
    else if (lastSentAt) [led, text] = ["ok", `Sharing with Santa · ${fmtAgo(now() - lastSentAt)}`];
    else [led, text] = ["wait", "Finding you…"];
    $("#locStatus").className = `loc ${led}`;
    $("#locText").textContent = text;
  }
  setInterval(tick, 1000);

  // ---- End of game ----

  async function renderReveal() {
    const rv = game.reveal;
    const key = rv ? JSON.stringify([rv, game.traps, game.barSeal]) : null;
    if (key === revealKey) return;
    revealKey = key;
    revealLayer.clearLayers();
    $("#reveal").classList.toggle("hidden", !rv);
    if (!rv) return;

    const bar = (await openSeal(rv.bar, game.barSeal?.hash)) ?? parse(rv.bar);
    const barOk = Boolean(game.barSeal && (await openSeal(rv.bar, game.barSeal.hash)));
    const trapsData = rv.traps ? (await openSeal(rv.traps, game.traps?.hash)) ?? parse(rv.traps) : null;
    const trapsOk = Boolean(rv.traps && game.traps && (await openSeal(rv.traps, game.traps.hash)));
    const trapList = trapsData?.traps ?? [];

    const check = (ok, what, seal) =>
      ok
        ? `<p class="verify ok">${icon("check")}Matches the ${what} sealed at ${fmtTime(seal.sealedAt ?? seal.at)} · ${sealCode(seal.hash)}</p>`
        : `<p class="verify bad">${icon("alert")}Doesn't match the ${what} sealed earlier. Ask Santa.</p>`;

    $("#reveal").innerHTML = `
      <h2>🎅 Santa was at ${escapeHtml(bar?.name || "the bar on the map")}</h2>
      ${game.barSeal ? check(barOk, "bar", game.barSeal) : ""}
      ${trapList.length ? `
        <h3>The traps</h3>
        <ul class="trap-list">${trapList.map((t) => `<li>${icon("bomb")}${escapeHtml(t.name)}</li>`).join("")}</ul>
        ${check(trapsOk, "traps", game.traps)}` : ""}`;

    const pts = [];
    if (bar?.bar) {
      L.marker([bar.bar.lat, bar.bar.lng], { icon: pinIcon("bar", "Santa's bar"), zIndexOffset: 1000 })
        .bindTooltip(escapeHtml(bar.name || "Santa's bar"), { permanent: true, className: "pin-tip" })
        .addTo(revealLayer);
      pts.push([bar.bar.lat, bar.bar.lng]);
    }
    for (const t of trapList) {
      if (t.lat == null) continue;
      L.marker([t.lat, t.lng], { icon: pinIcon("trap", "Trap") }).bindTooltip(escapeHtml(t.name)).addTo(revealLayer);
      pts.push([t.lat, t.lng]);
    }
    if (pts.length) fit(L.latLngBounds(pts).pad(0.2), 17);
  }

  function parse(payload) {
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  }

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
    list.innerHTML = entries.length
      ? entries
          .map(
            ([id, t]) => `<button type="button" class="team-option ${id === selected ? "selected" : ""}" data-id="${escapeHtml(id)}" aria-pressed="${id === selected}">
              <span class="dot" style="background:${escapeHtml(t.colour)}"></span>${escapeHtml(t.name)}${icon("tick", "tick")}</button>`
          )
          .join("")
      : `<p class="note">Santa hasn't added the teams yet. This list fills in by itself.</p>`;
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
  $("#joinModal").addEventListener("click", (e) => {
    if (e.target === $("#joinModal") && team) $("#joinModal").classList.add("hidden");
  });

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
    if (!me) me = L.marker([fix.lat, fix.lng], { icon: meIcon(), keyboard: false, zIndexOffset: 500 }).addTo(map);
    else me.setLatLng([fix.lat, fix.lng]);
    if (Date.now() - lastSent >= SEND_EVERY) send();
  }

  function onError(err) {
    locError =
      err.code === 1
        ? "Location is blocked. Allow it for this site in your phone's settings."
        : "Can't get a GPS fix yet. Keep the page open for a moment.";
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

  // Phones pause GPS in the background. Each time the page comes back to the front, send a fresh location.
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
