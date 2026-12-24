// عدّاد استخدام خفيف — من غير سيرفر ولا حساب
// كل رقم بيتسجل على الجهاز، والعدّاد العام بيبعت اسم المقياس والتاريخ بس (مفيش أي بيانات شخصية)
const NS = 'tuktuk-elroby26';
const BASE = 'https://abacus.jasoncameron.dev';
const LOG_KEY = 'tuktuk.events';
const DEV_KEY = 'tuktuk.device';
const SENT_KEY = 'tuktuk.deviceDay';
const PROFILE_KEY = 'tuktuk.profile';
const MAX_EVENTS = 3000;

export const LABELS = {
  opens: 'فتحات التطبيق',
  devices: 'أجهزة فتحت',
  rider_signups: 'تسجيل راكب',
  driver_signups: 'تسجيل سواق',
  posted: 'طلبات اتنشرت',
  accepted: 'طلبات اتقبلت',
  completed: 'مشاوير خلصت'
};

export const ORDER = ['opens', 'devices', 'rider_signups', 'driver_signups', 'posted', 'accepted', 'completed'];

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => dayOf(new Date());

function read(key, def) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : def;
  } catch { return def; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch {}
}

export function deviceId() {
  let id = read(DEV_KEY, null);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    write(DEV_KEY, id);
  }
  return id;
}

function localLog(metric) {
  const list = read(LOG_KEY, []);
  list.push({ d: today(), m: metric });
  if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  write(LOG_KEY, list);
}

function remoteHit(metric) {
  const url = `${BASE}/hit/${NS}/${metric}-${today()}`;
  try {
    fetch(url, { mode: 'cors', cache: 'no-store', keepalive: true }).catch(() => {});
  } catch {}
}

/** يسجل حدث: محليًا دائمًا، وعلى العدّاد العام لو متاح */
export function log(metric, { remote = true } = {}) {
  if (!LABELS[metric]) return;
  localLog(metric);
  if (remote) remoteHit(metric);
}

/** أول فتح في الجلسة: فتحة، وجهاز جديد لليوم ده */
export function session() {
  log('opens');
  if (read(SENT_KEY, null) !== today()) {
    write(SENT_KEY, today());
    log('devices');
  }
}

export function profile() { return read(PROFILE_KEY, null); }
export function saveProfile(p) {
  write(PROFILE_KEY, p);
  log(p.role === 'driver' ? 'driver_signups' : 'rider_signups');
}

export function clearLocal() {
  try {
    localStorage.removeItem(LOG_KEY);
    localStorage.removeItem(SENT_KEY);
  } catch {}
}

export function dayList(n) {
  const out = [];
  const base = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(dayOf(d));
  }
  return out;
}

const emptyRow = (day) => {
  const row = { day };
  for (const m of ORDER) row[m] = 0;
  return row;
};

/** أرقام الجهاز ده */
export function localDays(n) {
  const days = dayList(n);
  const rows = days.map(emptyRow);
  const byDay = Object.fromEntries(rows.map((r) => [r.day, r]));
  for (const e of read(LOG_KEY, [])) {
    const row = byDay[e.d];
    if (row && row[e.m] !== undefined) row[e.m] += 1;
  }
  return rows;
}

/** قراءة مفتاح واحد مع احترام حد الخدمة (30 طلب / 10 ثواني) */
async function getKey(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.status === 429) {
        await new Promise((res) => setTimeout(res, 1400));
        continue;
      }
      if (!r.ok) return 0;
      const j = await r.json();
      return Number(j.value) || 0;
    } catch {
      return null;
    }
  }
  return null;
}

/** أرقام كل الأجهزة من العدّاد العام (null لو الخدمة مش رادة) */
export async function remoteDays(n) {
  const days = dayList(n);
  const rows = [];
  for (const day of days) {
    const row = emptyRow(day);
    const vals = await Promise.all(
      ORDER.map((m) => getKey(`${BASE}/get/${NS}/${m}-${day}`))
    );
    ORDER.forEach((m, i) => { row[m] = vals[i]; });
    rows.push(row);
    await new Promise((res) => setTimeout(res, 320));
  }
  return rows;
}

export function totals(rows) {
  const t = emptyRow('total');
  for (const r of rows) {
    for (const m of ORDER) {
      if (typeof r[m] === 'number') t[m] += r[m];
    }
  }
  return t;
}

export function acceptRate(row) {
  if (!row.posted) return null;
  return Math.round((row.accepted / row.posted) * 100);
}

export function toCSV(rows) {
  const head = ['day', ...ORDER, 'accept_rate'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const rate = acceptRate(r);
    lines.push([r.day, ...ORDER.map((m) => (r[m] ?? '')), rate === null ? '' : rate].join(','));
  }
  const t = totals(rows);
  const tr = acceptRate(t);
  lines.push(['total', ...ORDER.map((m) => t[m]), tr === null ? '' : tr].join(','));
  return lines.join('\n');
}
