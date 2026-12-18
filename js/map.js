import { MAP_CENTRE, MAP_ZOOM } from "./config.js";

const L = window.L;

export function makeMap(el) {
  const map = L.map(el, { zoomControl: false }).setView(MAP_CENTRE, MAP_ZOOM);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  return map;
}

// Draws the published circles: earlier ones faint and dashed, the live one in red.
export function drawCircles(group, circles, round) {
  group.clearLayers();
  circles.forEach((c, k) => {
    if (k > round) return;
    const live = k === round;
    L.circle([c.lat, c.lng], {
      radius: c.r,
      color: live ? "#c8102e" : "#6b7280",
      weight: live ? 3 : 1.5,
      dashArray: live ? null : "6 6",
      fillColor: "#c8102e",
      fillOpacity: live ? 0.1 : 0,
      interactive: false,
    }).addTo(group);
  });
}

export function circleBounds(c) {
  return L.latLng(c.lat, c.lng).toBounds(c.r * 2);
}

export function emojiIcon(emoji, size = 34) {
  return L.divIcon({
    className: "emoji-icon",
    html: `<span style="font-size:${size}px">${emoji}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}
