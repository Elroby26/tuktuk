// بيانات المدينة والتسعير — كل الأماكن تقديرية للنسخة التجريبية
export const CITY = { name: 'دمنهور', lat: 31.0341, lng: 30.4686 };

// أماكن شائعة في دمنهور (إحداثيات تقريبية)
export const PLACES = [
  { id: 'clock', name: 'ميدان الساعة', area: 'وسط البلد', lat: 31.0348, lng: 30.4699 },
  { id: 'station', name: 'محطة قطار دمنهور', area: 'شارع الجيش', lat: 31.0389, lng: 30.4661 },
  { id: 'univ', name: 'جامعة دمنهور', area: 'الأبعادية', lat: 31.0401, lng: 30.4763 },
  { id: 'hospital', name: 'مستشفى دمنهور العام', area: 'شارع المستشفى', lat: 31.0331, lng: 30.4726 },
  { id: 'souq', name: 'سوق دمنهور', area: 'السوق العمومي', lat: 31.0356, lng: 30.4668 },
  { id: 'corniche', name: 'كورنيش المحمودية', area: 'على الترعة', lat: 31.0298, lng: 30.4638 },
  { id: 'nasr', name: 'مسجد النصر', area: 'شارع عبد السلام الشاذلي', lat: 31.0366, lng: 30.4706 },
  { id: 'club', name: 'نادي دمنهور الرياضي', area: 'شارع النادي', lat: 31.0374, lng: 30.4741 },
  { id: 'court', name: 'مجمع المحاكم', area: 'وسط البلد', lat: 31.0339, lng: 30.4713 },
  { id: 'mawqef', name: 'موقف الأجرة', area: 'آخر شارع الجيش', lat: 31.0377, lng: 30.4674 },
  { id: 'shoka', name: 'الشوكة', area: 'مركز دمنهور', lat: 31.0580, lng: 30.4425 },
  { id: 'sanaye', name: 'مدرسة الصنايع', area: 'شارع المدارس', lat: 31.0320, lng: 30.4680 }
];

export const DRIVERS = [
  { id: 'd1', name: 'محمد الشربيني', plate: 'أ ب د 1247', tuk: 'تكتك ٨', rating: 4.9, trips: 1840, color: '#FFD9A0' },
  { id: 'd2', name: 'عبده النجار', plate: 'س ر ن 3311', tuk: 'تكتك ٢١', rating: 4.7, trips: 920, color: '#BFE9E1' },
  { id: 'd3', name: 'سيد الحلاق', plate: 'م ح م 8042', tuk: 'تكتك ١٤', rating: 4.8, trips: 2310, color: '#D9D6F5' },
  { id: 'd4', name: 'كريم الدسوقي', plate: 'ط ل ع 5590', tuk: 'تكتك ٥', rating: 4.6, trips: 640, color: '#F6C7C7' },
  { id: 'd5', name: 'رمضان أبو زيد', plate: 'ع ز ز 1177', tuk: 'تكتك ٣٢', rating: 5.0, trips: 3120, color: '#C9E3F7' },
  { id: 'd6', name: 'حسن الطحان', plate: 'د ن ه 6604', tuk: 'تكتك ١١', rating: 4.5, trips: 410, color: '#E8E2C6' }
];

export const PASSENGERS = [
  { name: 'منى عبد الرحمن', rating: 4.9 },
  { name: 'هدى شعراوي', rating: 4.8 },
  { name: 'محمود عبد العال', rating: 4.7 },
  { name: 'أميرة السيد', rating: 5.0 },
  { name: 'يوسف الشامي', rating: 4.6 },
  { name: 'سلمى فتحي', rating: 4.9 }
];

export const CANCEL_REASONS = [
  'السواق بعيد',
  'غيّرت رأيي',
  'السعر غالي',
  'مش محتاج دلوقتي'
];

// ---- حسابات ----
export const R = 6371000;
export function haversine(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export const roadKm = (a, b) => (haversine(a, b) / 1000) * 1.28;

export function fareFor(km) {
  const raw = 6 + 4.2 * km;
  const suggested = Math.max(10, Math.round(raw / 5) * 5);
  return { suggested, low: Math.max(8, suggested - 5), high: suggested + 8 };
}

export function minutesFor(km) {
  return Math.max(2, Math.round(km * 3.2));
}

export const fmt = (n) => new Intl.NumberFormat('en-US').format(n);
export const rand = (min, max) => min + Math.random() * (max - min);
export const randInt = (min, max) => Math.floor(rand(min, max + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function offsetPoint(base, meters) {
  const dLat = (meters * Math.cos(Math.random() * Math.PI * 2)) / 111320;
  const dLng =
    (meters * Math.sin(Math.random() * Math.PI * 2)) /
    (111320 * Math.cos((base.lat * Math.PI) / 180));
  return { lat: base.lat + dLat, lng: base.lng + dLng };
}

export function nearestPlace(pt) {
  let best = null;
  let bestD = Infinity;
  for (const p of PLACES) {
    const d = haversine(pt, p);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { place: best, meters: bestD };
}

export function initials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] || '') + (parts[1]?.[0] || '');
}
