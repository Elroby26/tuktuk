// الخريطة والعلامات
import { CITY } from './data.js';

let map = null;
const layer = {};
const TUK_SVG =
  '<svg viewBox="0 0 64 64"><path d="M10 40h44a4 4 0 0 0 4-4v-8a6 6 0 0 0-6-6H22l-8 8H8a4 4 0 0 0-4 4v2a4 4 0 0 0 4 4z" fill="#FFC22E"/><rect x="26" y="25" width="13" height="9" rx="2" fill="#14181F"/><circle cx="19" cy="44" r="5" fill="#14181F"/><circle cx="19" cy="44" r="2" fill="#FFC22E"/><circle cx="47" cy="44" r="5" fill="#14181F"/><circle cx="47" cy="44" r="2" fill="#FFC22E"/></svg>';

const DEST_SVG =
  '<svg viewBox="0 0 30 40" width="30" height="40"><path d="M15 39C15 39 28 25.6 28 15A13 13 0 1 0 2 15c0 10.6 13 24 13 24z" fill="#14181F"/><circle cx="15" cy="14.5" r="5" fill="#FFC22E"/></svg>';

export function initMap(onTap) {
  if (typeof L === 'undefined') return null;
  map = L.map('map', {
    zoomControl: false,
    attributionControl: true,
    zoomSnap: 0.5,
    tap: true
  }).setView([CITY.lat, CITY.lng], 15);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    crossOrigin: true,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);

  layer.drivers = L.layerGroup().addTo(map);
  layer.pins = L.layerGroup().addTo(map);
  layer.route = L.layerGroup().addTo(map);
  layer.single = L.layerGroup().addTo(map);

  if (onTap) map.on('click', (e) => onTap({ lat: e.latlng.lat, lng: e.latlng.lng }));
  return map;
}

export const hasMap = () => !!map;

function icon(html, size, anchor) {
  return L.divIcon({
    className: '',
    html,
    iconSize: size,
    iconAnchor: anchor || [size[0] / 2, size[1] / 2]
  });
}

export function setMe(pt, isDriver = false) {
  if (!map) return;
  layer.single.clearLayers();
  L.marker([pt.lat, pt.lng], {
    icon: isDriver
      ? icon(`<div class="tuk mine">${TUK_SVG}</div>`, [34, 34])
      : icon('<div class="pin-me"></div>', [18, 18]),
    zIndexOffset: 500,
    interactive: false
  }).addTo(layer.single);
}

export function setDest(pt) {
  if (!map) return;
  if (layer.dest) layer.dest.remove();
  layer.dest = L.marker([pt.lat, pt.lng], {
    icon: icon(`<div class="pin-dest">${DEST_SVG}</div>`, [30, 40], [15, 38]),
    zIndexOffset: 400,
    interactive: false
  }).addTo(map);
}

export function clearDest() {
  if (layer.dest) { layer.dest.remove(); layer.dest = null; }
}

export function drawRoute(coords, opts = {}) {
  if (!map) return;
  layer.route.clearLayers();
  const latlngs = coords.map((c) => [c.lat, c.lng]);
  L.polyline(latlngs, {
    color: '#FFFFFF',
    weight: 11,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false
  }).addTo(layer.route);
  L.polyline(latlngs, {
    color: opts.color || '#14181F',
    weight: 5.5,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false
  }).addTo(layer.route);
  L.polyline(latlngs, {
    color: opts.accent || '#FFC22E',
    weight: 2.2,
    opacity: 1,
    className: 'route-line',
    interactive: false
  }).addTo(layer.route);
}

export function clearRoute() {
  if (map) layer.route.clearLayers();
}

export function addDriver(id, pt, cls = '') {
  if (!map) return;
  removeDriver(id);
  const m = L.marker([pt.lat, pt.lng], {
    icon: icon(`<div class="tuk ${cls}">${TUK_SVG}</div>`, [34, 34]),
    zIndexOffset: 300,
    interactive: false
  });
  m._tukId = id;
  layer.drivers.addLayer(m);
}

export function moveDriver(id, pt) {
  if (!map) return;
  const found = [];
  layer.drivers.eachLayer((l) => { if (l._tukId === id) found.push(l); });
  found.forEach((l) => l.setLatLng([pt.lat, pt.lng]));
}

export function removeDriver(id) {
  if (!map) return;
  const kill = [];
  layer.drivers.eachLayer((l) => { if (l._tukId === id) kill.push(l); });
  kill.forEach((l) => layer.drivers.removeLayer(l));
}

export function clearDrivers() {
  if (map) layer.drivers.clearLayers();
}

export function addRequestPin(id, pt, fare) {
  if (!map) return;
  const m = L.marker([pt.lat, pt.lng], {
    icon: icon(`<div class="pin-req" data-pin="${id}">${fare} ج.م</div>`, [60, 26], [30, 13]),
    zIndexOffset: 200
  });
  m._reqId = id;
  layer.pins.addLayer(m);
}

export function clearRequestPins() {
  if (map) layer.pins.clearLayers();
}

export function hotPin(id) {
  if (!map) return;
  layer.pins.eachLayer((l) => {
    const el = l.getElement?.()?.firstElementChild;
    if (el) el.classList.toggle('hot', l._reqId === id);
  });
}

export function panTo(pt, zoom) {
  if (!map) return;
  map.flyTo([pt.lat, pt.lng], zoom || map.getZoom(), { duration: 0.6 });
}

export function fitTo(points, sheetH = 300) {
  if (!map || !points.length) return;
  const b = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
  map.fitBounds(b, { padding: [44, 44], maxZoom: 16, animate: false });
  const lift = Math.round(Math.min(sheetH * 0.42, window.innerHeight * 0.3));
  if (lift > 0) map.panBy([0, lift], { animate: false });
}

export function resize() {
  if (map) setTimeout(() => map.invalidateSize(), 250);
}

export function clearMe() {
  if (map && layer.single) layer.single.clearLayers();
}
