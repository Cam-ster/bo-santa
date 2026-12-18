import { MAP_CENTRE, MAP_ZOOM } from "./config.js";
import { isInside } from "./geo.js";
import { escapeHtml } from "./ui.js";

const L = window.L;

export const COLOURS = {
  zone: "#c8102e",
  barIn: "#165b33",
  barOut: "#9ca3af",
  planned: "#7c3aed",
};

const CLOSE_ZOOM = 16; // from this zoom in, bars show as 🍺 with their names

export function makeMap(el) {
  // A canvas renderer with a 10px tap tolerance, so small bar dots are easy to hit with a thumb.
  const map = L.map(el, { zoomControl: false, renderer: L.canvas({ tolerance: 10 }) }).setView(MAP_CENTRE, MAP_ZOOM);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  return map;
}

// The card or panel floating over the map. Keeps --overlay in step with how much of the map's bottom it
// covers (for map controls) and returns fit(bounds), which zooms to bounds in the part of the map that is
// still visible: below the top bar and any banner, and above the card. On wide screens Santa's panel sits
// on the right instead.
export function trackOverlay(map, el, topEls = []) {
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
    const top = Math.max(0, ...topEls.filter((t) => !t.classList.contains("hidden")).map((t) => t.getBoundingClientRect().bottom));
    map.fitBounds(bounds, { paddingTopLeft: [16, top + 12], paddingBottomRight: [16 + right, bottom + 16], maxZoom });
  };
}

// Draws the published circles: earlier ones faint and dashed, the live one in red.
export function drawCircles(group, circles, round) {
  group.clearLayers();
  circles.forEach((c, k) => {
    if (k > round) return;
    const live = k === round;
    L.circle([c.lat, c.lng], {
      radius: c.r,
      color: live ? COLOURS.zone : "#6b7280",
      weight: live ? 3 : 1.5,
      dashArray: live ? null : "6 6",
      fillColor: COLOURS.zone,
      fillOpacity: live ? 0.1 : 0,
      interactive: false,
    }).addTo(group);
  });
}

export function circleBounds(c) {
  return L.latLng(c.lat, c.lng).toBounds(c.r * 2);
}

// Bars on the map: small dots from a distance, 🍺 with names close up. Bars inside the live circle are
// bold, the rest faded. popup(bar, inside) returns the HTML shown when a bar is tapped.
// Returns draw(bars, circle); pass an empty list to hide them.
export function barsLayer(map, popup) {
  const group = L.layerGroup().addTo(map);
  let bars = [];
  let circle = null;
  let close = null;

  function draw() {
    group.clearLayers();
    close = map.getZoom() >= CLOSE_ZOOM;
    for (const b of bars) {
      const inside = circle ? isInside(b, circle) : true;
      const marker = close
        ? L.marker([b.lat, b.lng], { icon: emojiIcon("🍺", 22), opacity: inside ? 1 : 0.4, keyboard: false })
        : L.circleMarker([b.lat, b.lng], {
            radius: inside ? 5 : 3.5,
            color: "#fff",
            weight: 1.5,
            fillColor: inside ? COLOURS.barIn : COLOURS.barOut,
            fillOpacity: inside ? 0.95 : 0.7,
          });
      if (close) {
        marker.bindTooltip(escapeHtml(b.name), {
          permanent: true, direction: "right", offset: [10, 0], className: `bar-tip${inside ? "" : " out"}`,
        });
      }
      marker.bindPopup(() => popup(b, inside), { closeButton: false, className: "bar-pop" }).addTo(group);
    }
  }

  map.on("zoomend", () => {
    if ((map.getZoom() >= CLOSE_ZOOM) !== close) draw();
  });
  return (list, c) => {
    bars = list;
    circle = c;
    draw();
  };
}

export function emojiIcon(emoji, size = 34) {
  return L.divIcon({
    className: "emoji-icon",
    html: `<span style="font-size:${size}px">${emoji}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [size / 2, 0],
  });
}

// Santa's bar is 🎅, a trap is 💣.
export const pinIcon = (kind) => (kind === "bar" ? emojiIcon("🎅", 36) : emojiIcon("💣", 28));

// Your own position: a blue dot with a soft ring.
export function meIcon() {
  return L.divIcon({ className: "me", html: "<span></span>", iconSize: [20, 20], iconAnchor: [10, 10] });
}
