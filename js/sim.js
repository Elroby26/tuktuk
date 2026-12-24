// مسارات ومحاكاة الحركة
import { haversine } from './data.js';

const OSRM = 'https://router.project-osrm.org/route/v1/driving/';

function densify(coords, stepM = 14) {
  const out = [];
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const d = haversine(a, b);
    const n = Math.max(1, Math.round(d / stepM));
    for (let k = 0; k < n; k++) {
      out.push({
        lat: a.lat + ((b.lat - a.lat) * k) / n,
        lng: a.lng + ((b.lng - a.lng) * k) / n
      });
    }
  }
  out.push(coords[coords.length - 1]);
  return out;
}

// مسار شبكي احتياطي (شوارع متعامدة) لما يكون مفيش إنترنت
function gridRoute(a, b) {
  const jitter = () => (Math.random() - 0.5) * 0.0006;
  const p1 = { lat: a.lat + (b.lat - a.lat) * 0.42 + jitter(), lng: a.lng };
  const p2 = { lat: p1.lat, lng: a.lng + (b.lng - a.lng) * 0.58 + jitter() };
  const p3 = { lat: b.lat + jitter(), lng: p2.lng };
  return densify([a, p1, p2, p3, b]);
}

export function pathLength(coords) {
  let d = 0;
  for (let i = 1; i < coords.length; i++) d += haversine(coords[i - 1], coords[i]);
  return d;
}

const routeCache = new Map();
const keyOf = (a, b) =>
  `${a.lat.toFixed(4)},${a.lng.toFixed(4)}->${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;

export async function buildRoute(a, b) {
  const key = keyOf(a, b);
  if (routeCache.has(key)) return routeCache.get(key);

  const fallback = () => {
    const coords = gridRoute(a, b);
    const res = { coords, meters: pathLength(coords), real: false };
    routeCache.set(key, res);
    return res;
  };

  if (!navigator.onLine) return fallback();

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const url =
      OSRM +
      `${a.lng},${a.lat};${b.lng},${b.lat}` +
      '?overview=full&geometries=geojson&alternatives=false&steps=false';
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('osrm ' + res.status);
    const data = await res.json();
    const line = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(line) || line.length < 2) throw new Error('no geometry');
    const coords = line.map(([lng, lat]) => ({ lat, lng }));
    const out = { coords, meters: pathLength(coords), real: true };
    routeCache.set(key, out);
    return out;
  } catch {
    return fallback();
  }
}

// متحرك على مسار
export class Mover {
  constructor(coords, speed = 7) {
    this.pts = coords;
    this.speed = speed; // متر/ثانية
    this.total = pathLength(coords);
    this.covered = 0;
    this.i = 0;
    this.seg = haversine(coords[0], coords[1] || coords[0]);
    this.segDone = 0;
  }
  get remaining() { return Math.max(0, this.total - this.covered); }
  get progress() { return this.total ? Math.min(1, this.covered / this.total) : 0; }
  get position() {
    const a = this.pts[this.i];
    const b = this.pts[Math.min(this.i + 1, this.pts.length - 1)];
    const t = this.seg ? Math.min(1, this.segDone / this.seg) : 0;
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  }
  get done() { return this.covered >= this.total - 0.5; }
  tick(dt) {
    let move = this.speed * dt;
    while (move > 0 && this.i < this.pts.length - 1) {
      const a = this.pts[this.i];
      const b = this.pts[this.i + 1];
      this.seg = haversine(a, b) || 0.001;
      const left = this.seg - this.segDone;
      if (move < left) {
        this.segDone += move;
        this.covered += move;
        move = 0;
      } else {
        move -= left;
        this.covered += left;
        this.i++;
        this.segDone = 0;
      }
    }
    return this.position;
  }
}

// سواقين حوالين المستخدم بيلفوا في الشارع
export function makeCruiser(start, spread = 420) {
  const pts = [start];
  for (let k = 0; k < 4; k++) {
    const prev = pts[pts.length - 1];
    pts.push({
      lat: prev.lat + (Math.random() - 0.5) * (spread / 111320) * 2,
      lng: prev.lng + (Math.random() - 0.5) * (spread / 90000) * 2
    });
  }
  return new Mover(densify(pts), 3.2 + Math.random() * 2.4);
}
