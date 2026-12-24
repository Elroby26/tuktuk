// سجل التشغيل: السواقين والمشاوير (محلي على الجهاز، وتصدير CSV)
const TRIPS = 'tuktuk.trips';
const DRIVERS = 'tuktuk.drivers';
const BOM = '\uFEFF';

function read(k, d) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; }
}
function write(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
}

export const trips = () => read(TRIPS, []);

export function addTrip(t) {
  const all = trips();
  all.unshift(t);
  write(TRIPS, all.slice(0, 500));
  return t;
}

export const drivers = () => read(DRIVERS, []);

export function upsertDriver(d) {
  if (!d || !d.name) return;
  const all = drivers();
  const i = all.findIndex((x) => (d.phone && x.phone === d.phone) || x.name === d.name);
  if (i >= 0) all[i] = { ...all[i], ...d, updated: new Date().toISOString() };
  else all.unshift({ ...d, created: new Date().toISOString() });
  write(DRIVERS, all.slice(0, 200));
}

export function driverStats() {
  const all = drivers();
  const ts = trips();
  return all.map((d) => {
    const mine = ts.filter((t) => (d.phone && t.driverPhone === d.phone) || (t.driver && t.driver === d.name));
    return {
      ...d,
      tripCount: mine.length,
      total: mine.reduce((s, t) => s + (Number(t.fare) || 0), 0),
      appTrips: mine.filter((t) => t.channel === 'app').length,
      phoneTrips: mine.filter((t) => t.channel === 'phone').length
    };
  });
}

const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function tripsCSV() {
  const head = ['التاريخ', 'الوقت', 'السواق', 'الموبايل', 'الموقف', 'من', 'إلى', 'كم', 'السعر', 'الطريقة', 'التقييم'];
  const rows = trips().map((t) => [
    t.date || '', t.time || '', t.driver || '', t.driverPhone || '', t.stand || '',
    t.from || '', t.to || '', t.km ?? '', t.fare ?? '',
    t.channel === 'phone' ? 'تليفون' : 'تطبيق', t.rating ?? ''
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

export function driversCSV() {
  const head = ['الاسم', 'الموبايل', 'الموقف', 'من ساعة', 'لـ ساعة', 'عدد المشاوير', 'مشاوير التطبيق', 'مشاوير التليفون', 'إجمالي التحصيل'];
  const rows = driverStats().map((d) => [
    d.name || '', d.phone || '', d.stand || '', d.from || '', d.to || '',
    d.tripCount, d.appTrips, d.phoneTrips, d.total
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

export function download(name, text) {
  const blob = new Blob([BOM + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function nowParts() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    iso: d.toISOString()
  };
}
