import { MAP_CENTRE, MAP_ZOOM } from "./config.js";
import { fromLocal, isInside } from "./geo.js";
import { escapeHtml } from "./ui.js";

const L = window.L;

export const COLOURS = {
  zone: "#c62f2a",
  shade: "#14231c",
  barIn: "#0f5132",
  barOut: "#8f948f",
  planned: "#b7791f",
};

export function makeMap(el) {
  const map = L.map(el, { zoomControl: false, renderer: L.canvas({ tolerance: 10 }) }).setView(MAP_CENTRE, MAP_ZOOM);
  // Standard OpenStreetMap tiles, toned down in CSS (.leaflet-tile-pane) so the circle and bars stand out.
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  const labels = () => map.getContainer().classList.toggle("show-labels", map.getZoom() >= 16);
  map.on("zoomend", labels);
  labels();
  return map;
}

// The card or panel floating over the map. Keeps --overlay in step with how much of the map's bottom it
// covers (for the toast and map controls) and returns fit(bounds), which zooms to bounds in the part
// of the map that is still visible. On wide screens Santa's panel sits on the right instead.
export function trackOverlay(map, el, topEl = null) {
  const measure = () => {
    if (el.classList.contains("hidden")) return { bottom: 0, right: 0 };
    const r = el.getBoundingClientRect();
    if (r.width > window.innerWidth * 0.7) return { bottom: Math.max(0, Math.round(window.innerHeight - r.top)), right: 0 };
    return { bottom: 0, right: Math.round(window.innerWidth - r.left) };
  };
  const sync = () => document.documentElement.style.setProperty("--overlay", `${measure().bottom}px`);
  new ResizeObserver(sync).observe(el);
  window.addEventListener("resize", sync);
  sync();
  return (bounds, maxZoom = 18) => {
    const { bottom, right } = measure();
    const top = topEl && !topEl.classList.contains("hidden") ? topEl.getBoundingClientRect().height + 10 : 0;
    map.fitBounds(bounds, { paddingTopLeft: [20, 20 + top], paddingBottomRight: [20 + right, 20 + bottom], maxZoom });
  };
}

// A polygon approximating a circle, for cutting the hole in the shade.
function ring(c, points = 96) {
  const out = [];
  for (let i = 0; i < points; i++) {
    const a = (2 * Math.PI * i) / points;
    const p = fromLocal(c, c.r * Math.cos(a), c.r * Math.sin(a));
    out.push([p.lat, p.lng]);
  }
  return out;
}

// Draws the published circles. Outside the live circle is shaded, earlier circles are faint dashed rings.
export function drawCircles(group, circles, round) {
  group.clearLayers();
  circles.forEach((c, k) => {
    if (k >= round) return;
    L.circle([c.lat, c.lng], {
      radius: c.r, color: "#5b625e", weight: 1.5, opacity: 0.6, dashArray: "5 7", fill: false, interactive: false,
    }).addTo(group);
  });
  const live = circles[round];
  if (!live) return;
  const world = [[live.lat - 1, live.lng - 2], [live.lat - 1, live.lng + 2], [live.lat + 1, live.lng + 2], [live.lat + 1, live.lng - 2]];
  L.polygon([world, ring(live)], {
    stroke: false, fillColor: COLOURS.shade, fillOpacity: 0.32, interactive: false,
  }).addTo(group);
  L.circle([live.lat, live.lng], {
    radius: live.r, color: COLOURS.zone, weight: 3.5, fill: false, interactive: false,
  }).addTo(group);
}

export function circleBounds(c) {
  return L.latLng(c.lat, c.lng).toBounds(c.r * 2);
}

// Bars as small dots: bold inside the live circle, faded outside. Names show when zoomed in.
// popup(bar, inside) returns the HTML shown when a bar is tapped.
export function drawBars(group, bars, circle, popup) {
  group.clearLayers();
  for (const b of bars) {
    const inside = circle ? isInside(b, circle) : true;
    L.circleMarker([b.lat, b.lng], {
      radius: inside ? 5.5 : 4,
      color: "#fff",
      weight: 1.5,
      fillColor: inside ? COLOURS.barIn : COLOURS.barOut,
      fillOpacity: inside ? 1 : 0.75,
    })
      .bindTooltip(escapeHtml(b.name), {
        permanent: true, direction: "right", offset: [6, 0], className: `bar-tip${inside ? " in" : ""}`,
      })
      .bindPopup(() => popup(b, inside), { closeButton: false, className: "bar-pop", offset: [0, -4] })
      .addTo(group);
  }
}

const PIN = "M16 41s13-12.6 13-24A13 13 0 0 0 3 17c0 11.4 13 24 13 24z";
const GLYPHS = {
  bar: '<path d="M16 9.6l1.9 4 4.3.5-3.2 3 .9 4.3-3.9-2.2-3.9 2.2.9-4.3-3.2-3 4.3-.5z" fill="#fff"/>',
  trap: '<circle cx="15" cy="18.5" r="5" fill="#fff"/><path d="M18.5 14.5l2-2.2" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="21.6" cy="11.2" r="1.3" fill="#f2c14e"/>',
};

// A map pin for Santa's bar or a trap bar.
export function pinIcon(kind, title = "") {
  const fill = kind === "bar" ? COLOURS.zone : "#1d2320";
  return L.divIcon({
    className: "pin",
    html: `<svg viewBox="0 0 32 42" width="32" height="42" role="img" aria-label="${escapeHtml(title)}"><path d="${PIN}" fill="${fill}" stroke="#fff" stroke-width="2.5"/>${GLYPHS[kind]}</svg>`,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -38],
    tooltipAnchor: [14, -26],
  });
}

// Your own position: a blue dot with a soft ring.
export function meIcon() {
  return L.divIcon({ className: "me", html: "<span></span>", iconSize: [22, 22], iconAnchor: [11, 11] });
}
