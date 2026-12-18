import {
  $, escapeHtml, fmtCountdown, fmtTime, fmtAgo, toast, showSetupNotice, setKeepAwake, TEAM_COLOURS,
} from "./ui.js";
import { isConfigured, connect, now, asList, ref, onValue, get, set, update } from "./firebase.js";
import { makeMap, drawCircles, circleBounds, emojiIcon } from "./map.js";
import { generateSchedule, radiiFor } from "./geo.js";
import { DEFAULTS } from "./config.js";

const L = window.L;
const STALE = 15 * 60 * 1000; // a team location older than this is drawn faded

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
  const { db, uid } = await connect();

  const isAdmin = () => get(ref(db, "secret")).then(() => true, () => false);
  if (!(await isAdmin())) await askForPin(db, uid, isAdmin);
  $("#panel").classList.remove("hidden");
  run(map, db);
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
        $("#pinError").textContent = "Wrong PIN. Nice try, elf.";
      }
    });
  });
}

function run(map, db) {
  const circlesLayer = L.layerGroup().addTo(map);
  const plannedLayer = L.layerGroup().addTo(map);
  const teamLayer = L.layerGroup().addTo(map);
  let barMarker = null;

  let game = {};
  let secret = {};
  let locs = {};
  let settingsFilled = false;
  let placing = false;
  let preview = null; // { key, schedule }
  let busy = false;

  const st = () => game.state || null;
  const round = () => st()?.round ?? -1;
  const teams = () => game.teams || {};
  const schedule = () => asList(secret.schedule);
  const published = () => asList(game.circles);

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
    const armed = Boolean(st());
    if (armed && secret.settings) fillSettings(secret.settings);

    // Bar
    const bar = secret.bar;
    if (bar) {
      if (!barMarker) {
        barMarker = L.marker([bar.lat, bar.lng], { icon: emojiIcon("🎅", 36), draggable: true, zIndexOffset: 1000 })
          .addTo(map)
          .on("dragend", () => {
            const p = barMarker.getLatLng();
            setBar(p.lat, p.lng);
          });
      }
      barMarker.setLatLng([bar.lat, bar.lng]);
      armed ? barMarker.dragging.disable() : barMarker.dragging.enable();
    }
    if (document.activeElement !== $("#barName")) $("#barName").value = secret.barName || "";
    $("#barStatus").textContent = bar
      ? armed
        ? "Bar locked in. Reset the game to move it."
        : "Bar set. Drag 🎅 to adjust."
      : "Not set yet. Place it when you get to your bar.";

    // Settings
    for (const id of ["firstCircle", "intervalMins", "startRadius", "shrinkPercent", "minRadius"]) {
      $(`#${id}`).disabled = armed;
    }
    $("#previewBtn").disabled = armed || !bar;
    $("#armBtn").disabled = armed || !bar;
    $("#placeBar").disabled = armed;
    $("#gpsBar").disabled = armed;
    $("#nextBtn").disabled = !armed || round() >= (st()?.total ?? 0) - 1;
    renderPreviewText();

    // Circles
    const r = round();
    drawCircles(circlesLayer, published(), r);
    plannedLayer.clearLayers();
    if (armed) {
      const next = schedule()[r + 1];
      if (next) {
        L.circle([next.lat, next.lng], {
          radius: next.r, color: "#7c3aed", weight: 2, dashArray: "4 8", fill: false, interactive: false,
        }).addTo(plannedLayer).bindTooltip("Next circle (teams can't see this)");
      }
    } else if (preview && preview.key === settingsKey()) {
      preview.schedule.forEach((c) =>
        L.circle([c.lat, c.lng], {
          radius: c.r, color: "#7c3aed", weight: 1.5, dashArray: "4 6", fill: false, interactive: false,
        }).addTo(plannedLayer)
      );
    }

    // Notes
    if (document.activeElement !== $("#notes")) $("#notes").value = secret.notes || "";

    renderTeamsList();
    renderTeamMarkers();
    tick();
  }

  function tick() {
    const s = st();
    const r = round();
    let status;
    let big = "";
    let chip;
    if (!s) {
      status = secret.bar ? "Ready to arm" : "Set your bar first";
      chip = "Not armed";
    } else if (r < 0) {
      status = `Armed. First circle at ${fmtTime(s.nextAt)}`;
      big = fmtCountdown(s.nextAt - now());
      chip = `Starts in ${big}`;
    } else {
      status = `Circle ${r + 1} of ${s.total} is live`;
      big = s.nextAt ? `Next in ${fmtCountdown(s.nextAt - now())}` : "Final circle 🎯";
      chip = `${r + 1}/${s.total} · ${s.nextAt ? fmtCountdown(s.nextAt - now()) : "final"}`;
    }
    $("#gameStatus").textContent = status;
    $("#gameCountdown").textContent = big;
    $("#stateChip").textContent = chip;
    autoPublish();
  }
  setInterval(tick, 1000);
  setInterval(renderTeamMarkers, 15000);

  // ---- Bar ----

  function setBar(lat, lng) {
    if (st()) {
      toast("Reset the game to move your bar");
      render();
      return;
    }
    preview = null;
    set(ref(db, "secret/bar"), { lat, lng }).then(() => toast("🎅 Bar saved"));
  }

  $("#placeBar").addEventListener("click", () => {
    placing = !placing;
    $("#placeBar").textContent = placing ? "Tap your bar on the map…" : "📍 Tap map to place";
    $("#placeBar").classList.toggle("primary", placing);
  });

  map.on("click", (e) => {
    if (!placing) return;
    placing = false;
    $("#placeBar").textContent = "📍 Tap map to place";
    $("#placeBar").classList.remove("primary");
    setBar(e.latlng.lat, e.latlng.lng);
  });

  $("#gpsBar").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("This browser can't share location");
    toast("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBar(p.coords.latitude, p.coords.longitude);
        map.setView([p.coords.latitude, p.coords.longitude], 16);
        if (p.coords.accuracy > 60) toast(`GPS is only accurate to ${Math.round(p.coords.accuracy)} m. Drag 🎅 if it's off.`, 6000);
      },
      () => toast("Couldn't get your location. Tap the map instead."),
      { enableHighAccuracy: true, timeout: 20000 }
    );
  });

  $("#barName").addEventListener("change", () => set(ref(db, "secret/barName"), $("#barName").value.trim()));

  // ---- Settings and arming ----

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

  function renderPreviewText() {
    if (st()) {
      $("#preview").textContent = `${st().total} circles, every ${Math.round(st().interval / 60000)} mins.`;
      return;
    }
    try {
      const s = readSettings();
      const radii = radiiFor(geoOpts(s));
      if (!(s.intervalMins >= 1)) throw new Error("Shrink interval must be at least 1 minute");
      const last = firstCircleAt(s.firstCircle) + (radii.length - 1) * s.intervalMins * 60000;
      $("#preview").textContent = `${radii.length} circles: ${radii.join(" → ")} m. Final circle out at ${fmtTime(last)}.`;
      $("#preview").classList.remove("error");
    } catch (err) {
      $("#preview").textContent = err.message;
      $("#preview").classList.add("error");
    }
  }

  for (const id of ["firstCircle", "intervalMins", "startRadius", "shrinkPercent", "minRadius"]) {
    $(`#${id}`).addEventListener("input", () => {
      preview = null;
      render();
    });
  }

  function makeSchedule() {
    const s = readSettings();
    return generateSchedule(secret.bar, geoOpts(s));
  }

  $("#previewBtn").addEventListener("click", () => {
    try {
      preview = { key: settingsKey(), schedule: makeSchedule() };
      render();
      map.fitBounds(circleBounds(preview.schedule[0]), { padding: [20, 20] });
      toast("Purple circles are a preview. Only you can see them. Reroll until you're happy.");
    } catch (err) {
      toast(err.message);
    }
  });

  $("#armBtn").addEventListener("click", async () => {
    if (!secret.bar) return toast("Set your bar first");
    const s = readSettings();
    let sched;
    try {
      sched = preview && preview.key === settingsKey() ? preview.schedule : makeSchedule();
      if (!(s.intervalMins >= 1)) throw new Error("Shrink interval must be at least 1 minute");
    } catch (err) {
      return toast(err.message);
    }
    const firstAt = firstCircleAt(s.firstCircle);
    const when = firstAt <= now() ? "straight away" : `at ${fmtTime(firstAt)}`;
    if (!confirm(`Arm the game? The first circle goes out ${when}, then shrinks every ${s.intervalMins} mins. Your bar is locked after this.`)) return;
    await update(ref(db), {
      "secret/schedule": sched,
      "secret/settings": s,
      "game/circles": null,
      "game/state": { round: -1, total: sched.length, nextAt: firstAt, interval: s.intervalMins * 60000 },
    });
    preview = null;
    toast("🚀 Armed! Keep this page open on at least one of your phones.", 6000);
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
    if (!s || busy || !s.nextAt || s.round >= s.total - 1 || now() < s.nextAt) return;
    busy = true;
    publish(s.round + 1, s.nextAt, s.nextAt + s.interval)
      .then(() => toast(`🎯 Circle ${s.round + 2} sent to the teams`))
      .catch((err) => toast(`Couldn't send circle: ${err.message}`))
      .finally(() => (busy = false));
  }

  $("#nextBtn").addEventListener("click", async () => {
    const s = st();
    if (!s || s.round >= s.total - 1) return;
    if (!confirm("Send the next circle now? The timer restarts from now.")) return;
    busy = true;
    try {
      await publish(s.round + 1, now(), now() + s.interval);
      toast("🎯 Sent");
    } finally {
      busy = false;
    }
  });

  $("#awake").addEventListener("change", async (e) => {
    const ok = await setKeepAwake(e.target.checked);
    if (e.target.checked && !ok) toast("This browser can't keep the screen on. Set auto-lock to Never instead.", 6000);
  });

  // ---- Message ----

  $("#msgSend").addEventListener("click", async () => {
    const text = $("#msgText").value.trim();
    if (!text) return;
    await set(ref(db, "game/message"), { text, at: now() });
    $("#msgText").value = "";
    toast("📣 Sent to all teams");
  });
  $("#msgClear").addEventListener("click", () => set(ref(db, "game/message"), null));

  // ---- Reset ----

  $("#resetBtn").addEventListener("click", async () => {
    if (!confirm("Reset the game? This clears circles, the schedule, the message and all team locations.")) return;
    await update(ref(db), {
      "game/state": null,
      "game/circles": null,
      "game/message": null,
      "secret/schedule": null,
      locations: null,
    });
    toast("Game reset");
  });

  // ---- Teams ----

  function teamSeen(teamId) {
    const entries = Object.values(locs[teamId] || {});
    if (!entries.length) return null;
    return Math.max(...entries.map((l) => l.ts || 0));
  }

  function renderTeamsList() {
    const entries = Object.entries(teams());
    $("#teamsList").innerHTML = entries.length
      ? entries
          .map(([id, t]) => {
            const seen = teamSeen(id);
            const phones = Object.keys(locs[id] || {}).length;
            const info = seen ? `${phones} phone${phones === 1 ? "" : "s"} · seen ${fmtAgo(now() - seen)}` : "Not seen yet";
            return `<li>
              <span class="dot" style="background:${escapeHtml(t.colour)}"></span>
              <span class="grow"><strong>${escapeHtml(t.name)}</strong><br><span class="small">${info}</span></span>
              <button type="button" class="btn ghost" data-find="${escapeHtml(id)}" ${seen ? "" : "disabled"}>🔍</button>
              <button type="button" class="btn ghost" data-remove="${escapeHtml(id)}">✕</button>
            </li>`;
          })
          .join("")
      : `<li class="small">No teams yet. Add them after the draw.</li>`;
  }

  $("#addTeam").addEventListener("click", async () => {
    const name = $("#newTeam").value.trim();
    if (!name) return;
    $("#newTeam").value = "";
    const used = Object.values(teams()).map((t) => t.colour);
    const colour = TEAM_COLOURS.find((c) => !used.includes(c)) ?? TEAM_COLOURS[used.length % TEAM_COLOURS.length];
    const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await set(ref(db, `game/teams/${id}`), { name, colour });
  });
  $("#newTeam").addEventListener("keydown", (e) => e.key === "Enter" && $("#addTeam").click());

  $("#teamsList").addEventListener("click", async (e) => {
    const find = e.target.closest("[data-find]")?.dataset.find;
    const remove = e.target.closest("[data-remove]")?.dataset.remove;
    if (find) {
      const pts = Object.values(locs[find] || {}).map((l) => [l.lat, l.lng]);
      if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.5), { maxZoom: 17 });
      $("#panel").classList.add("collapsed");
    }
    if (remove && confirm(`Remove ${teams()[remove]?.name}?`)) {
      await update(ref(db), { [`game/teams/${remove}`]: null, [`locations/${remove}`]: null });
    }
  });

  const teamUrl = new URL("./", location.href).href;
  $("#teamLink").href = teamUrl;
  $("#teamLink").textContent = teamUrl;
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
        const label = `${escapeHtml(t.name)}${l.who ? ` · ${escapeHtml(l.who)}` : ""}<br><small>${fmtAgo(age)}</small>`;
        L.circleMarker([l.lat, l.lng], {
          radius: 9,
          color: "#fff",
          weight: 2,
          fillColor: t.colour,
          fillOpacity: age > STALE ? 0.35 : 0.95,
        })
          .bindTooltip(label, { permanent: true, direction: "top", offset: [0, -8], className: `team-tip${age > STALE ? " stale" : ""}` })
          .addTo(teamLayer);
      }
    }
  }

  $("#fitBtn").addEventListener("click", () => {
    const pts = [];
    for (const phones of Object.values(locs)) for (const l of Object.values(phones)) pts.push([l.lat, l.lng]);
    if (secret.bar) pts.push([secret.bar.lat, secret.bar.lng]);
    const c = published()[round()];
    let bounds = pts.length ? L.latLngBounds(pts) : null;
    if (c) bounds = bounds ? bounds.extend(circleBounds(c)) : circleBounds(c);
    if (bounds) map.fitBounds(bounds.pad(0.1));
    $("#panel").classList.add("collapsed");
  });

  // ---- Notes (booby traps) ----

  let notesTimer = null;
  $("#notes").addEventListener("input", () => {
    $("#notesStatus").textContent = "Saving…";
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      await set(ref(db, "secret/notes"), $("#notes").value);
      $("#notesStatus").textContent = "Saved. Only Santa and Rudolph can see this.";
    }, 600);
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
}
