import {
  $, escapeHtml, fmtCountdown, fmtTime, fmtAgo, plural, toast, ask, showSetupNotice, setKeepAwake, drawIcons, icon,
  TEAM_COLOURS,
} from "./ui.js";
import { isConfigured, connect, now, asList, ref, onValue, get, set, update } from "./firebase.js";
import { makeMap, drawCircles, barsLayer, circleBounds, pinIcon, trackOverlay, COLOURS } from "./map.js";
import { generateSchedule, radiiFor, distance } from "./geo.js";
import { seal, sealCode } from "./seal.js";
import { loadBars } from "./bars.js";
import { DEFAULTS, TRAP_COUNT } from "./config.js";

const L = window.L;
const STALE = 15 * 60 * 1000; // a team location older than this is drawn faded
const SETTINGS = ["firstCircle", "intervalMins", "startRadius", "shrinkPercent", "minRadius"];

drawIcons();

if (!isConfigured()) {
  showSetupNotice();
} else {
  main().catch((err) => {
    console.error(err);
    $("#stateChip").textContent = "Couldn't connect";
    toast(`Couldn't connect: ${err.message}`, 15000);
  });
}

async function main() {
  const map = makeMap("map");
  const [{ db, uid }, bars] = await Promise.all([connect(), loadBars()]);

  const isAdmin = () => get(ref(db, "secret")).then(() => true, () => false);
  if (!(await isAdmin())) await askForPin(db, uid, isAdmin);
  $("#panel").classList.remove("hidden");
  run(map, db, bars);
}

function askForPin(db, uid, isAdmin) {
  $("#pinModal").classList.remove("hidden");
  $("#pin").focus();
  return new Promise((resolve) => {
    $("#pinForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = $("#pin").value.trim();
      $("#pinError").textContent = "";
      const attempts = /^\d+$/.test(pin) ? [pin, Number(pin)] : [pin];
      for (const value of attempts) {
        try {
          await set(ref(db, `admins/${uid}`), value);
          break;
        } catch {
          // wrong PIN, or stored as a number in Firebase: try the next form
        }
      }
      if (await isAdmin()) {
        $("#pinModal").classList.add("hidden");
        resolve();
      } else {
        $("#pinError").textContent = "That's not the PIN.";
      }
    });
  });
}

function run(map, db, bars) {
  const circlesLayer = L.layerGroup().addTo(map);
  const plannedLayer = L.layerGroup().addTo(map);
  const trapLayer = L.layerGroup().addTo(map);
  const teamLayer = L.layerGroup().addTo(map);
  const fit = trackOverlay(map, $("#panel"), [$(".topbar")]);
  const drawBars = barsLayer(map, barPopup);
  let barMarker = null;

  let game = {};
  let secret = {};
  let locs = {};
  let settingsFilled = false;
  let placing = false;
  let preview = null; // { key, schedule }
  let busy = false;

  const st = () => game.state || null;
  const armed = () => Boolean(st());
  const ended = () => Boolean(game.reveal);
  const round = () => st()?.round ?? -1;
  const teams = () => game.teams || {};
  const schedule = () => asList(secret.schedule);
  const published = () => asList(game.circles);
  const live = () => published()[round()] ?? null;
  const trapList = () => asList(secret.traps?.list);
  const sealed = () => Boolean(secret.traps?.sealedAt);
  const barById = (id) => bars.find((b) => b.id === id);

  onValue(ref(db, "game"), (s) => {
    game = s.val() || {};
    render();
  });
  onValue(ref(db, "secret"), (s) => {
    secret = s.val() || {};
    if (!settingsFilled) {
      fillSettings(secret.settings || DEFAULTS);
      settingsFilled = true;
    }
    render();
  });
  onValue(ref(db, "locations"), (s) => {
    locs = s.val() || {};
    renderTeamMarkers();
    renderTeamsList();
  });

  // ---- Rendering ----

  function render() {
    if (armed() && secret.settings) fillSettings(secret.settings);

    // Bar
    const bar = secret.bar;
    if (bar) {
      if (!barMarker) {
        barMarker = L.marker([bar.lat, bar.lng], { icon: pinIcon("bar", "Your bar"), draggable: true, zIndexOffset: 1000 })
          .addTo(map)
          .on("dragend", () => {
            const p = barMarker.getLatLng();
            setBar(p.lat, p.lng);
          });
      }
      barMarker.setLatLng([bar.lat, bar.lng]);
      armed() ? barMarker.dragging.disable() : barMarker.dragging.enable();
    }
    if (document.activeElement !== $("#barName")) $("#barName").value = secret.barName || "";
    $("#barName").disabled = armed();
    $("#barStatus").textContent = bar
      ? armed()
        ? "Locked in. It was sealed when the game started."
        : "Set. Drag the red pin to adjust, or tap a bar on the map."
      : "Not set yet. Tap a bar on the map, use your GPS, or pick a spot.";
    tickMark("#barTick", Boolean(bar));
    tickMark("#circlesTick", armed());

    // Settings and buttons
    for (const id of SETTINGS) $(`#${id}`).disabled = armed();
    $("#previewBtn").disabled = armed() || !bar;
    $("#armBtn").disabled = armed() || !bar || ended();
    $("#placeBar").disabled = armed();
    $("#gpsBar").disabled = armed();
    $("#endBtn").disabled = !armed() || ended();
    $("#endBtn").textContent = ended() ? `🏁 Ended at ${fmtTime(game.reveal.at)}` : "🏁 End game and reveal";
    $("#resetNote").textContent = sealed() && !ended()
      ? "Clears circles, the message and team locations, and unlocks your bar. Keeps teams. The traps stay sealed until a game ends."
      : "Clears circles, the message and team locations. Keeps teams and your trap list.";
    renderPlan();

    // Circles
    drawCircles(circlesLayer, published(), round());
    plannedLayer.clearLayers();
    const dashed = (c, weight) =>
      L.circle([c.lat, c.lng], { radius: c.r, color: COLOURS.planned, weight, dashArray: "4 7", fill: false, interactive: false });
    if (armed() && !ended()) {
      const next = schedule()[round() + 1];
      if (next) dashed(next, 2.5).addTo(plannedLayer);
    } else if (!armed() && preview && preview.key === settingsKey()) {
      preview.schedule.forEach((c) => dashed(c, 2).addTo(plannedLayer));
    }
    drawBars(bars, live());
    $("#showBars").checked = game.showBars !== false;
    renderTrapPins();

    if (document.activeElement !== $("#notes")) $("#notes").value = secret.notes || "";

    renderTraps();
    renderTeamsList();
    renderTeamMarkers();
    tick();
  }

  function tickMark(sel, done) {
    $(sel).innerHTML = done ? icon("check") : "";
    $(sel).classList.toggle("done", done);
  }

  function tick() {
    const s = st();
    const r = round();
    let status;
    let big;
    let words = false;
    let chip;
    if (ended()) {
      [status, big, words, chip] = [`Ended at ${fmtTime(game.reveal.at)}`, "Game over", true, "Game over"];
    } else if (!s) {
      status = "Not started";
      big = secret.bar ? "Ready to start" : "Set your bar";
      words = true;
      chip = "Not started";
    } else if (r < 0) {
      status = `First circle at ${fmtTime(s.nextAt)}`;
      big = fmtCountdown(s.nextAt - now());
      chip = `Starts in ${big}`;
    } else if (s.nextAt) {
      status = `Circle ${r + 1} of ${s.total} · next shrink in`;
      big = fmtCountdown(s.nextAt - now());
      chip = `${r + 1}/${s.total} · ${big}`;
    } else {
      [status, big, words, chip] = [`Circle ${s.total} of ${s.total}`, "Final circle", true, "Final circle"];
    }
    $("#gameStatus").textContent = status;
    $("#gameCountdown").textContent = big;
    $("#gameCountdown").classList.toggle("words", words);
    $("#stateChip").textContent = chip;
    $("#nextBtn").classList.toggle("hidden", !s || ended() || r >= s.total - 1);
    autoPublish();
  }
  setInterval(tick, 1000);
  setInterval(renderTeamMarkers, 15000);

  // ---- Bar ----

  function setBar(lat, lng, name) {
    if (armed()) {
      toast("Reset the game to move your bar");
      render();
      return;
    }
    preview = null;
    const u = { "secret/bar": { lat, lng } };
    if (name != null) u["secret/barName"] = name;
    update(ref(db), u).then(() => toast(name ? `${name} is your bar` : "Bar saved"));
  }

  function setPlacing(on) {
    placing = on;
    $("#mapHint").classList.toggle("hidden", !on);
    if (on) $("#panel").classList.add("collapsed");
  }
  $("#placeBar").addEventListener("click", () => setPlacing(true));
  $("#cancelPlace").addEventListener("click", () => setPlacing(false));

  map.on("click", (e) => {
    if (!placing) return;
    setPlacing(false);
    setBar(e.latlng.lat, e.latlng.lng);
  });

  $("#gpsBar").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("This browser can't share location");
    toast("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBar(p.coords.latitude, p.coords.longitude);
        map.setView([p.coords.latitude, p.coords.longitude], 17);
        if (p.coords.accuracy > 60) toast(`GPS is only accurate to ${Math.round(p.coords.accuracy)} m. Drag the pin if it's off.`, 6000);
      },
      () => toast("Couldn't get your location. Tap your bar on the map instead."),
      { enableHighAccuracy: true, timeout: 20000 }
    );
  });

  $("#barName").addEventListener("change", () => set(ref(db, "secret/barName"), $("#barName").value.trim()));

  // Tapping a bar on the map: make it your bar, or add it as a trap.
  function barPopup(b) {
    const inTraps = trapList().some((t) => t.id === b.id);
    const canTrap = !sealed() && !inTraps && trapList().length < TRAP_COUNT;
    const trapLabel = inTraps ? "Already a trap" : sealed() ? "Traps are sealed" : canTrap ? "Add as trap" : `${TRAP_COUNT} traps picked`;
    return `<strong>${escapeHtml(b.name)}</strong>
      <div class="pop-actions">
        <button type="button" class="btn small" data-act="bar" data-id="${escapeHtml(b.id)}" ${armed() ? "disabled" : ""}>${icon("pin")}Our bar</button>
        <button type="button" class="btn small" data-act="trap" data-id="${escapeHtml(b.id)}" ${canTrap ? "" : "disabled"}>${icon("bomb")}${trapLabel}</button>
      </div>`;
  }

  // Leaflet stops clicks inside popups from bubbling, so listen in the capture phase.
  document.addEventListener(
    "click",
    (e) => {
      const btn = e.target.closest(".leaflet-popup [data-act]");
      if (!btn) return;
      const b = barById(btn.dataset.id);
      if (!b) return;
      map.closePopup();
      if (btn.dataset.act === "bar") setBar(b.lat, b.lng, b.name);
      if (btn.dataset.act === "trap") addTrap(b);
    },
    true
  );

  // ---- Settings and starting ----

  function fillSettings(s) {
    for (const [k, v] of Object.entries(s)) if ($(`#${k}`)) $(`#${k}`).value = v;
  }

  function readSettings() {
    return {
      firstCircle: $("#firstCircle").value || DEFAULTS.firstCircle,
      intervalMins: Number($("#intervalMins").value),
      startRadius: Number($("#startRadius").value),
      shrinkPercent: Number($("#shrinkPercent").value),
      minRadius: Number($("#minRadius").value),
    };
  }

  const geoOpts = (s) => ({ startRadius: s.startRadius, factor: s.shrinkPercent / 100, minRadius: s.minRadius });
  const settingsKey = () => JSON.stringify([readSettings(), secret.bar]);

  // The first circle time, today. Early-morning times roll to tomorrow so a late setup still works.
  function firstCircleAt(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(now());
    d.setHours(h, m, 0, 0);
    if (d.getTime() < now() - 6 * 3600 * 1000) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  // The night's plan as rows: when each circle goes out and how big it is.
  function renderPlan() {
    const fmtM = (m) => `${m.toLocaleString("en-GB")} m`;
    let rows;
    const s = st();
    if (s) {
      const r = round();
      rows = schedule().map((c, k) => ({
        r: c.r,
        at: published()[k]?.at ?? (s.nextAt ? s.nextAt + (k - r - 1) * s.interval : null),
        cls: ended() || k < r ? "done" : k === r ? "now" : "",
      }));
      $("#preview").textContent = `${plural(s.total, "circle")}, every ${Math.round(s.interval / 60000)} mins.`;
      $("#preview").classList.remove("error");
    } else {
      try {
        const cfg = readSettings();
        if (!(cfg.intervalMins >= 1)) throw new Error("Shrink every must be at least 1 minute");
        const first = firstCircleAt(cfg.firstCircle);
        rows = radiiFor(geoOpts(cfg)).map((r, k) => ({ r, at: first + k * cfg.intervalMins * 60000, cls: "" }));
        $("#preview").textContent = secret.bar
          ? "Tap Preview to see the circles on the map, and again to reroll them."
          : "Set your bar to preview the circles.";
        $("#preview").classList.remove("error");
      } catch (err) {
        rows = [];
        $("#preview").textContent = err.message;
        $("#preview").classList.add("error");
      }
    }
    const max = rows[0]?.r || 1;
    $("#plan").innerHTML = rows
      .map(
        (row) => `<li class="${row.cls}"><span class="t">${row.at ? fmtTime(row.at) : "–"}</span>
          <span class="track"><span style="width:${Math.max(4, (row.r / max) * 100)}%"></span></span>
          <span class="r">${fmtM(row.r)}</span></li>`
      )
      .join("");
  }

  for (const id of SETTINGS) {
    $(`#${id}`).addEventListener("input", () => {
      preview = null;
      render();
    });
  }

  const makeSchedule = () => generateSchedule(secret.bar, geoOpts(readSettings()));

  $("#previewBtn").addEventListener("click", () => {
    try {
      preview = { key: settingsKey(), schedule: makeSchedule() };
      render();
      $("#panel").classList.add("collapsed");
      fit(circleBounds(preview.schedule[0]));
      toast("Dashed gold circles are a preview only you can see. Tap Preview again to reroll.", 5000);
    } catch (err) {
      toast(err.message);
    }
  });

  $("#armBtn").addEventListener("click", async () => {
    if (!secret.bar) return toast("Set your bar first");
    const s = readSettings();
    let sched;
    try {
      if (!(s.intervalMins >= 1)) throw new Error("Shrink every must be at least 1 minute");
      sched = preview && preview.key === settingsKey() ? preview.schedule : makeSchedule();
    } catch (err) {
      return toast(err.message);
    }
    const firstAt = firstCircleAt(s.firstCircle);
    const when = firstAt <= now() ? "straight away" : `at ${fmtTime(firstAt)}`;
    const ok = await ask({
      title: "Start the game?",
      body: `The first circle goes out ${when}, then it shrinks every ${s.intervalMins} minutes. Your bar is sealed and can't be moved after this.`,
      ok: "Start game",
    });
    if (!ok) return;
    const barSeal = await seal({ bar: secret.bar, name: secret.barName || "" });
    try {
      await update(ref(db), {
        "secret/schedule": sched,
        "secret/settings": s,
        "secret/barSeal": barSeal.payload,
        "game/circles": null,
        "game/state": { round: -1, total: sched.length, nextAt: firstAt, interval: s.intervalMins * 60000 },
        "game/barSeal": { hash: barSeal.hash, at: now() },
      });
    } catch (err) {
      return toast(`Couldn't start: ${err.message}`, 6000);
    }
    preview = null;
    toast("Game on. Keep this page open on at least one of your phones.", 6000);
  });

  // ---- Publishing circles ----

  // Both Santa and Rudolph may publish the same circle at once. The writes are identical, so that's harmless.
  async function publish(k, at, nextAt) {
    const c = schedule()[k];
    if (!c) return;
    const last = k >= schedule().length - 1;
    await update(ref(db), {
      [`game/circles/${k}`]: { lat: c.lat, lng: c.lng, r: c.r, at },
      "game/state/round": k,
      "game/state/nextAt": last ? null : nextAt,
    });
  }

  function autoPublish() {
    const s = st();
    if (!s || ended() || busy || !s.nextAt || s.round >= s.total - 1 || now() < s.nextAt) return;
    busy = true;
    publish(s.round + 1, s.nextAt, s.nextAt + s.interval)
      .then(() => toast(`Circle ${s.round + 2} sent to the teams`))
      .catch((err) => toast(`Couldn't send circle: ${err.message}`))
      .finally(() => (busy = false));
  }

  $("#nextBtn").addEventListener("click", async () => {
    const s = st();
    if (!s || s.round >= s.total - 1) return;
    const ok = await ask({
      title: "Shrink now?",
      body: `Circle ${s.round + 2} goes out to every team now, and the ${Math.round(s.interval / 60000)}-minute timer restarts.`,
      ok: "Shrink now",
    });
    if (!ok) return;
    busy = true;
    try {
      await publish(s.round + 1, now(), now() + s.interval);
      toast("Sent");
    } finally {
      busy = false;
    }
  });

  $("#showBars").addEventListener("change", (e) =>
    set(ref(db, "game/showBars"), e.target.checked).then(() =>
      toast(e.target.checked ? "🍺 Bars are on every team's map" : "Bars hidden from every team's map")
    )
  );

  $("#awake").addEventListener("change", async (e) => {
    const ok = await setKeepAwake(e.target.checked);
    if (e.target.checked && !ok) toast("This browser can't keep the screen on. Set auto-lock to Never instead.", 6000);
  });

  // ---- Message ----

  async function sendMessage() {
    const text = $("#msgText").value.trim();
    if (!text) return;
    await set(ref(db, "game/message"), { text, at: now() });
    $("#msgText").value = "";
    toast("Sent to every team");
  }
  $("#msgSend").addEventListener("click", sendMessage);
  $("#msgText").addEventListener("keydown", (e) => e.key === "Enter" && sendMessage());
  $("#msgClear").addEventListener("click", () => set(ref(db, "game/message"), null).then(() => toast("Message cleared")));

  // ---- End and reset ----

  $("#endBtn").addEventListener("click", async () => {
    const ok = await ask({
      title: "End the game?",
      body: "Every team sees your bar and the traps straight away. Circles stop. You can't undo this, only reset.",
      ok: "End and reveal",
      danger: true,
    });
    if (!ok) return;
    try {
      await update(ref(db), {
        "game/reveal": {
          at: now(),
          bar: secret.barSeal || JSON.stringify({ bar: secret.bar, name: secret.barName || "" }),
          traps: secret.traps?.payload || null,
        },
        "game/state/nextAt": null,
      });
      toast("Game over. Everyone can see where you were.");
    } catch (err) {
      toast(`Couldn't end the game: ${err.message}`, 6000);
    }
  });

  $("#resetBtn").addEventListener("click", async () => {
    const ok = await ask({ title: "Reset the game?", body: $("#resetNote").textContent, ok: "Reset", danger: true });
    if (!ok) return;
    const u = {
      "game/state": null,
      "game/circles": null,
      "game/message": null,
      "game/barSeal": null,
      "game/reveal": null,
      "secret/schedule": null,
      "secret/barSeal": null,
      locations: null,
    };
    // The rules only let sealed traps be unlocked once a game has ended.
    if (ended()) Object.assign(u, { "game/traps": null, "secret/traps/sealedAt": null, "secret/traps/payload": null });
    try {
      await update(ref(db), u);
      toast("Game reset");
    } catch (err) {
      toast(`Couldn't reset: ${err.message}`, 6000);
    }
  });

  // ---- Traps ----

  function renderTrapPins() {
    trapLayer.clearLayers();
    for (const t of trapList()) {
      L.marker([t.lat, t.lng], { icon: pinIcon("trap", "Trap") })
        .bindTooltip(escapeHtml(t.name), { className: "pin-tip", direction: "top", offset: [0, -12] })
        .addTo(trapLayer);
    }
  }

  function renderTraps() {
    const list = trapList();
    const locked = sealed();
    const t = secret.traps;

    $("#trapsBadge").innerHTML = locked ? icon("lock") : `${list.length}/${TRAP_COUNT}`;
    $("#trapsIntro").classList.toggle("hidden", locked);
    $("#trapsIntro").textContent = `Pick ${TRAP_COUNT} bars. Once you seal them, nobody can change them until the game ends, you included. Teams see a seal code now, and at the end their phones check the list against it.`;

    $("#sealCard").classList.toggle("hidden", !locked);
    if (locked) {
      const code = sealCode(game.traps?.hash);
      $("#sealCard").innerHTML = `${icon("lock")}<div><strong>Sealed at ${fmtTime(t.sealedAt)}</strong><span>${
        ended()
          ? "Revealed to every team. Reset the game to pick new traps."
          : `Seal code ${escapeHtml(code)}. Unlocks when you end the game.`
      }</span></div>`;
    }

    $("#slots").innerHTML = Array.from({ length: Math.max(TRAP_COUNT, list.length) }, (_, i) => {
      const trap = list[i];
      if (!trap) return `<li class="empty"><span class="slot-icon"></span><span class="grow">Empty</span></li>`;
      const away = secret.bar ? `${Math.round(distance(trap, secret.bar)).toLocaleString("en-GB")} m from your bar` : "";
      return `<li><span class="slot-icon">${icon("bomb")}</span>
        <span class="grow"><strong>${escapeHtml(trap.name)}</strong>${away ? `<span class="note">${away}</span>` : ""}</span>
        ${locked ? icon("lock", "muted-i") : `<button type="button" class="icon-btn plain" data-rm="${i}" aria-label="Remove ${escapeHtml(trap.name)}">${icon("x")}</button>`}</li>`;
    }).join("");

    $("#trapPicker").classList.toggle("hidden", locked);
    const missing = TRAP_COUNT - list.length;
    $("#sealBtn").disabled = missing !== 0;
    $("#sealLabel").textContent = missing > 0 ? `Pick ${missing} more to seal` : `Seal ${TRAP_COUNT} traps`;
    renderResults();
  }

  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");

  function renderResults() {
    const q = norm($("#trapQuery").value.trim());
    const taken = new Set(trapList().map((t) => t.id));
    const hits = q ? bars.filter((b) => !taken.has(b.id) && norm(b.name).includes(q)).slice(0, 6) : [];
    $("#trapResults").innerHTML = q && !hits.length
      ? `<li class="note">No bar called that. Try part of the name, or tap it on the map.</li>`
      : hits.map((b) => `<li><button type="button" data-add="${escapeHtml(b.id)}">${icon("plus")}<span>${escapeHtml(b.name)}</span></button></li>`).join("");
  }

  async function addTrap(b) {
    if (sealed()) return toast("The traps are sealed");
    const list = trapList();
    if (list.some((t) => t.id === b.id)) return toast(`${b.name} is already a trap`);
    if (list.length >= TRAP_COUNT) return toast(`You've picked ${TRAP_COUNT}. Remove one first.`);
    await set(ref(db, "secret/traps/list"), [...list, { id: b.id, name: b.name, lat: b.lat, lng: b.lng }]);
    $("#trapQuery").value = "";
    renderResults();
    toast(`${b.name} added as a trap`);
  }

  $("#trapQuery").addEventListener("input", renderResults);
  $("#trapResults").addEventListener("click", (e) => {
    const id = e.target.closest("[data-add]")?.dataset.add;
    if (id) addTrap(barById(id));
  });
  $("#slots").addEventListener("click", (e) => {
    const i = e.target.closest("[data-rm]")?.dataset.rm;
    if (i == null || sealed()) return;
    const list = trapList();
    list.splice(Number(i), 1);
    set(ref(db, "secret/traps/list"), list);
  });

  $("#sealBtn").addEventListener("click", async () => {
    const list = trapList();
    if (list.length !== TRAP_COUNT || sealed()) return;
    const ok = await ask({
      title: `Seal these ${TRAP_COUNT} traps?`,
      body: `${list.map((t) => t.name).join(", ")}. Nobody can change them until you end the game, not even you two.`,
      ok: "Seal traps",
    });
    if (!ok) return;
    const s = await seal({ traps: list.map(({ name, lat, lng }) => ({ name, lat, lng })) });
    const at = now();
    try {
      await update(ref(db), {
        "secret/traps/sealedAt": at,
        "secret/traps/payload": s.payload,
        "game/traps": { hash: s.hash, sealedAt: at, count: list.length },
      });
      toast(`Sealed. Seal code ${sealCode(s.hash)}`, 5000);
    } catch (err) {
      toast(`Couldn't seal: ${err.message}`, 6000);
    }
  });

  let notesTimer = null;
  $("#notes").addEventListener("input", () => {
    $("#notesStatus").textContent = "Saving…";
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      await set(ref(db, "secret/notes"), $("#notes").value);
      $("#notesStatus").textContent = "Saved. Only you two can see this.";
    }, 600);
  });

  // ---- Teams ----

  function teamSeen(teamId) {
    const entries = Object.values(locs[teamId] || {});
    if (!entries.length) return null;
    return Math.max(...entries.map((l) => l.ts || 0));
  }

  function renderTeamsList() {
    const entries = Object.entries(teams());
    $("#teamsBadge").textContent = entries.length || "";
    $("#teamsList").innerHTML = entries.length
      ? entries
          .map(([id, t]) => {
            const seen = teamSeen(id);
            const phones = Object.keys(locs[id] || {}).length;
            const stale = seen && now() - seen > STALE;
            const info = seen ? `${plural(phones, "phone")} · seen ${fmtAgo(now() - seen)}` : "Not seen yet";
            return `<li>
              <span class="dot" style="background:${escapeHtml(t.colour)}"></span>
              <span class="grow"><strong>${escapeHtml(t.name)}</strong><span class="note ${stale ? "warn" : ""}">${info}</span></span>
              <button type="button" class="icon-btn plain" data-find="${escapeHtml(id)}" ${seen ? "" : "disabled"} aria-label="Show ${escapeHtml(t.name)} on the map">${icon("locate")}</button>
              <button type="button" class="icon-btn plain" data-remove="${escapeHtml(id)}" aria-label="Remove ${escapeHtml(t.name)}">${icon("x")}</button>
            </li>`;
          })
          .join("")
      : `<li class="empty-state">No teams yet. Add them after the draw, then share the link below in the group chat.</li>`;
  }

  async function addTeam() {
    const name = $("#newTeam").value.trim();
    if (!name) return;
    $("#newTeam").value = "";
    const used = Object.values(teams()).map((t) => t.colour);
    const colour = TEAM_COLOURS.find((c) => !used.includes(c)) ?? TEAM_COLOURS[used.length % TEAM_COLOURS.length];
    const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await set(ref(db, `game/teams/${id}`), { name, colour });
  }
  $("#addTeam").addEventListener("click", addTeam);
  $("#newTeam").addEventListener("keydown", (e) => e.key === "Enter" && addTeam());

  $("#teamsList").addEventListener("click", async (e) => {
    const find = e.target.closest("[data-find]")?.dataset.find;
    const remove = e.target.closest("[data-remove]")?.dataset.remove;
    if (find) {
      const pts = Object.values(locs[find] || {}).map((l) => [l.lat, l.lng]);
      $("#panel").classList.add("collapsed");
      if (pts.length) fit(L.latLngBounds(pts).pad(0.5), 17);
    }
    if (remove) {
      const ok = await ask({ title: `Remove ${teams()[remove]?.name}?`, body: "Their phones stop sharing and they'll need to pick a team again.", ok: "Remove", danger: true });
      if (ok) await update(ref(db), { [`game/teams/${remove}`]: null, [`locations/${remove}`]: null });
    }
  });

  const teamUrl = new URL("./", location.href).href;
  $("#teamLink").href = teamUrl;
  $("#teamLink").textContent = teamUrl.replace(/^https?:\/\//, "");
  $("#copyLink").addEventListener("click", () =>
    navigator.clipboard.writeText(teamUrl).then(() => toast("Link copied"), () => toast("Couldn't copy"))
  );

  function renderTeamMarkers() {
    teamLayer.clearLayers();
    for (const [teamId, phones] of Object.entries(locs)) {
      const t = teams()[teamId];
      if (!t) continue;
      for (const l of Object.values(phones)) {
        const age = now() - (l.ts || 0);
        const label = `${escapeHtml(t.name)}${l.who ? ` · ${escapeHtml(l.who)}` : ""}<small>${fmtAgo(age)}</small>`;
        L.circleMarker([l.lat, l.lng], {
          radius: 9,
          color: "#fff",
          weight: 2.5,
          fillColor: t.colour,
          fillOpacity: age > STALE ? 0.35 : 1,
        })
          .bindTooltip(label, { permanent: true, direction: "top", offset: [0, -9], className: `team-tip${age > STALE ? " stale" : ""}` })
          .addTo(teamLayer);
      }
    }
  }

  $("#fitBtn").addEventListener("click", () => {
    const pts = [];
    for (const phones of Object.values(locs)) for (const l of Object.values(phones)) pts.push([l.lat, l.lng]);
    if (secret.bar) pts.push([secret.bar.lat, secret.bar.lng]);
    const c = live();
    let bounds = pts.length ? L.latLngBounds(pts) : null;
    if (c) bounds = bounds ? bounds.extend(circleBounds(c)) : circleBounds(c);
    $("#panel").classList.add("collapsed");
    if (bounds) fit(bounds.pad(0.1));
  });

  // ---- Panel ----

  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== `tab-${b.dataset.tab}`));
      $("#panel").classList.remove("collapsed");
    })
  );
  $("#panelToggle").addEventListener("click", () => $("#panel").classList.toggle("collapsed"));
  // A collapsed panel shows only its top (the countdown and Shrink now), so scroll back up when it collapses.
  new MutationObserver(() => {
    if ($("#panel").classList.contains("collapsed")) $("#panel").scrollTop = 0;
  }).observe($("#panel"), { attributes: true, attributeFilter: ["class"] });
}
