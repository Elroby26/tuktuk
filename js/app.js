// تكتك — منطق التطبيق
import {
  PLACES, DRIVERS, PASSENGERS, CITY,
  haversine, roadKm, fareFor, minutesFor, fmt,
  rand, randInt, pick, offsetPoint, nearestPlace, initials
} from './data.js';
import * as M from './map.js';
import { buildRoute, Mover } from './sim.js';
import * as A from './analytics.js';
import * as L from './ledger.js';
import { openSignup, mountAdmin } from './admin.js';

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const toastEl = document.getElementById('toast');
const modal = document.getElementById('modal');
const modalBody = document.getElementById('modal-body');

const TUK_ICON =
  '<svg viewBox="0 0 64 64" width="26" height="26"><path d="M10 40h44a4 4 0 0 0 4-4v-8a6 6 0 0 0-6-6H22l-8 8H8a4 4 0 0 0-4 4v2a4 4 0 0 0 4 4z" fill="#14181F"/><rect x="26" y="25" width="13" height="9" rx="2" fill="#FFC22E"/><circle cx="19" cy="44" r="5" fill="#14181F"/><circle cx="19" cy="44" r="2" fill="#FFC22E"/><circle cx="47" cy="44" r="5" fill="#14181F"/><circle cx="47" cy="44" r="2" fill="#FFC22E"/></svg>';

const store = {
  get(k, d) {
    try { const v = localStorage.getItem('tuktuk.' + k); return v ? JSON.parse(v) : d; } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('tuktuk.' + k, JSON.stringify(v)); } catch {}
  }
};

const S = {
  mode: 'rider',
  phase: 'pick',
  me: { lat: CITY.lat, lng: CITY.lng },
  dest: null,
  km: 0,
  fare: null,
  fareInfo: null,
  query: '',
  offer: null,
  searchUntil: 0,
  offerUntil: 0,
  driver: null,
  route: null,
  mover: null,
  etaMin: null,
  rating: 0,
  tags: new Set(),
  cruisers: [],
  requests: [],
  activeReq: null,
  counterPending: false,
  nextReqAt: 0,
  duty: store.get('duty', true),
  installEvent: null,
  earnings: store.get('earnings', 0),
  trips: store.get('trips', [])
};

/* ---------------- أدوات ---------------- */

let toastTimer = null;
function toast(msg, ms = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}

const vibrate = (p) => { try { navigator.vibrate?.(p); } catch {} };

function setSheetHeight() {
  app.style.setProperty('--sheet-h', sheet.offsetHeight + 'px');
}

function money(n) { return `${fmt(n)} <span>ج.م</span>`; }

/* ---------------- الخريطة ---------------- */

function initCruisers() {
  S.cruisers.forEach((c) => M.removeDriver(c.id));
  S.cruisers = [];
  for (let i = 0; i < 5; i++) {
    const d = DRIVERS[i % DRIVERS.length];
    const start = offsetPoint(S.me, rand(200, 620));
    const mover = new Mover(
      [
        start,
        offsetPoint(start, rand(120, 260)),
        offsetPoint(start, rand(260, 420)),
        offsetPoint(start, rand(200, 500))
      ],
      3.4 + Math.random() * 2.2
    );
    const c = { id: 'c' + i, driver: d, pos: start, mover };
    S.cruisers.push(c);
    M.addDriver(c.id, start);
  }
}

function syncMap() {
  if (!M.hasMap()) return;
  if (S.mode === 'rider') {
    M.setMe(S.me);
    if (S.dest) M.setDest(S.dest); else M.clearDest();
  }
}

/* ---------------- رسم الواجهة ---------------- */

function render() {
  app.dataset.mode = S.mode;
  app.dataset.phase = S.phase;
  document.querySelectorAll('[data-set-mode]').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.setMode === S.mode);
  });

  let html = '';
  if (S.mode === 'rider') html = riderView();
  else html = driverView();
  sheet.innerHTML = html;

  syncMap();
  requestAnimationFrame(setSheetHeight);

  const q = document.getElementById('q');
  if (q) q.value = S.query;
}

/* ---------------- وضع الراكب ---------------- */

function placeRow(p) {
  const km = roadKm(S.me, p);
  return `<button type="button" class="place" data-place="${p.id}">
    <span class="pin">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M12 21s7-6.2 7-11.4A7 7 0 0 0 5 9.6C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>
      </svg>
    </span>
    <span class="txt"><b>${p.name}</b><span>${p.area}</span></span>
    <span class="km">${km < 1 ? Math.round(km * 1000) + ' م' : km.toFixed(1) + ' كم'}</span>
  </button>`;
}

function placesList() {
  const q = S.query.trim();
  const list = q
    ? PLACES.filter((p) => p.name.includes(q) || p.area.includes(q))
    : PLACES;
  if (!list.length) {
    return `<p class="sub" style="text-align:center;padding:18px 0">مفيش مكان بالاسم ده. دوس على الخريطة وحدد المكان بنفسك.</p>`;
  }
  return list.slice(0, 8).map(placeRow).join('');
}

function riderView() {
  switch (S.phase) {
    case 'pick': return viewPick();
    case 'confirm': return viewConfirm();
    case 'searching': return viewSearching();
    case 'offer': return viewOffer();
    case 'noaccept': return viewNoAccept();
    case 'enroute': return viewEnroute();
    case 'arrived': return viewArrived();
    case 'ontrip': return viewOnTrip();
    case 'done': return viewDone();
    case 'rated': return viewRated();
    default: return viewPick();
  }
}

function viewPick() {
  return `
  <div class="grabber"></div>
  <h1 class="h1">${(() => { const p = A.profile(); return p ? `رايح فين يا ${p.name.split(' ')[0]}؟` : 'رايح فين؟'; })()}</h1>
  <p class="sub">حدد مشوارك وحدد السعر اللي يناسبك — والسواق يقبل أو يفاوضك.</p>

  <div class="where">
    <span class="dot"></span>
    <input id="q" type="text" placeholder="اكتب اسم المكان… أو دوس على الخريطة" autocomplete="off" />
  </div>

  <div class="chips">
    <button type="button" class="chip" data-place="univ">جامعة دمنهور</button>
    <button type="button" class="chip" data-place="clock">ميدان الساعة</button>
    <button type="button" class="chip" data-place="station">محطة القطار</button>
    <button type="button" class="chip" data-place="souq">السوق</button>
  </div>

  ${installBanner()}
  <div class="places" id="places">${placesList()}</div>
  <p class="foot">أماكن دمنهور تقديرية للنسخة التجريبية • بيانات الخريطة © OpenStreetMap</p>`;
}

function viewConfirm() {
  const f = S.fareInfo;
  return `
  <div class="grabber"></div>
  <div class="row-between">
    <h2 class="h2">مشوارك</h2>
    <button type="button" class="chip" data-action="change-dest">غيّر المكان</button>
  </div>

  <div class="tripcard">
    <div class="leg from"><span class="mark"></span><span><span class="label">من</span><span class="val">موقعك الحالي</span></span></div>
    <div class="leg to"><span class="mark"></span><span><span class="label">إلى</span><span class="val">${S.dest.name}</span></span></div>
    <div class="tiny">${S.km.toFixed(1)} كم • حوالي ${minutesFor(S.km)} دقيقة</div>
  </div>

  <div class="fare-box">
    <div class="tiny">عرضك للسواق</div>
    <div class="fare-row">
      <button type="button" class="round" data-action="fare-minus" aria-label="قلل السعر">−</button>
      <div class="fare-num"><b id="fare-val">${fmt(S.fare)}</b><span>ج.م</span></div>
      <button type="button" class="round" data-action="fare-plus" aria-label="زود السعر">+</button>
    </div>
    <div class="fare-hint">السعر المقترح <b>${fmt(f.suggested)} ج.م</b> • المعتاد من ${fmt(f.low)} لـ ${fmt(f.high)} ج.م</div>
  </div>

  <button type="button" class="btn mt16" data-action="request">اطلب تكتك بـ ${fmt(S.fare)} ج.م</button>
  <p class="foot">السعر اللي تحطه هو اللي السواق بيشوفه. لو قلّلته أوي ممكن محدش يقبل.</p>`;
}

function viewSearching() {
  const n = Math.max(2, S.cruisers.length);
  return `
  <div class="grabber"></div>
  <div class="searching">
    <div class="radar"><i></i><i></i><i></i><div class="core">${TUK_ICON}</div></div>
    <h2 class="h2">بندور على سواق قريب</h2>
    <p class="sub" id="search-sub">في ${n} تكاتك حواليك • بنبعت عرضك للسواقين</p>
    <div class="offer-echo">عرضك ${fmt(S.fare)} ج.م • ${S.dest.name}</div>
  </div>
  <button type="button" class="btn btn-danger mt16" data-action="cancel">إلغاء الطلب</button>`;
}

function viewOffer() {
  const d = S.offer.driver;
  const diff = S.offer.price - S.fare;
  return `
  <div class="grabber"></div>
  <div class="driver">
    <div class="avatar" style="background:${d.color}">${initials(d.name)}</div>
    <div class="who"><b>${d.name}</b><span>${d.tuk} • ${d.plate}</span></div>
    <span class="rating">★ ${d.rating}</span>
  </div>
  <h2 class="h2 mt12">السواق عايز ${fmt(S.offer.price)} ج.م</h2>
  <p class="sub">عرضك كان ${fmt(S.fare)} ج.م — زيادة ${fmt(diff)} ج.م بس عشان الطريق زحمة.</p>
  <div class="actions">
    <button type="button" class="btn" data-action="accept-counter">اقبل ${fmt(S.offer.price)} ج.م</button>
    <button type="button" class="btn btn-line" data-action="reject-counter">شوف سواق تاني</button>
  </div>`;
}

function viewNoAccept() {
  const f = S.fareInfo;
  return `
  <div class="grabber"></div>
  <h2 class="h2">محدش قبل السعر ده</h2>
  <p class="sub">عرضك ${fmt(S.fare)} ج.م، والسعر المعتاد للمشوار ده من ${fmt(f.low)} لـ ${fmt(f.high)} ج.م.</p>
  <div class="offer-echo mt12">${S.dest.name} • ${S.km.toFixed(1)} كم</div>
  <button type="button" class="btn mt16" data-action="raise-fare">اطلب بـ ${fmt(f.suggested)} ج.م</button>
  <button type="button" class="btn btn-line mt8" data-action="back-confirm">أعدّل السعر بنفسي</button>`;
}

function driverCard(d) {
  return `<div class="driver">
    <div class="avatar" style="background:${d.color}">${initials(d.name)}</div>
    <div class="who"><b>${d.name}</b><span>${d.tuk} • ${d.trips.toLocaleString('en-US')} مشوار</span></div>
    <span class="plate">${d.plate}</span>
  </div>`;
}

function viewEnroute() {
  return `
  <div class="grabber"></div>
  <div class="eta"><b id="eta-min">${S.etaMin ?? '…'}</b><span>دقيقة والسواق يوصلك</span></div>
  <div class="progress"><i id="eta-bar"></i></div>
  ${driverCard(S.driver)}
  <div class="actions">
    <button type="button" class="btn btn-ghost" data-action="call">كلم السواق</button>
    <button type="button" class="btn btn-ghost" data-action="share">شارك المشوار</button>
  </div>
  <button type="button" class="btn btn-danger btn-sm mt12" data-action="cancel-trip">إلغاء المشوار</button>`;
}

function viewArrived() {
  return `
  <div class="grabber"></div>
  <div class="row"><span class="badge" style="background:#12b39a">السواق وصل</span></div>
  <h2 class="h2 mt8">${S.driver.name} مستنيك تحت</h2>
  <p class="sub">${S.driver.tuk} • ${S.driver.plate} — اتفق معاه على ${fmt(S.fare)} ج.م.</p>
  <div class="actions">
    <button type="button" class="btn" data-action="start-trip">اركب، يلا بينا</button>
    <button type="button" class="btn btn-ghost" data-action="call">كلمه</button>
  </div>`;
}

function viewOnTrip() {
  return `
  <div class="grabber"></div>
  <div class="eta"><b id="eta-min">${S.etaMin ?? '…'}</b><span>دقيقة ونوصل ${S.dest.name}</span></div>
  <div class="progress"><i id="eta-bar"></i></div>
  ${driverCard(S.driver)}
  <div class="actions">
    <button type="button" class="btn btn-ghost" data-action="share">شارك المشوار</button>
    <button type="button" class="btn btn-ghost" data-action="sos">زرار الطوارئ</button>
  </div>
  <p class="foot">المشوار بـ ${fmt(S.fare)} ج.م — السعر ثابت مهما الطريق طول.</p>`;
}

function viewDone() {
  const tags = ['سواق محترم', 'عربية نضيفة', 'سريع في الطريق', 'السعر مناسب', 'كلام حلو'];
  return `
  <div class="grabber"></div>
  <h2 class="h2">وصلنا الحمد لله</h2>
  <p class="sub">${S.dest.name} • ${S.km.toFixed(1)} كم • ${fmt(S.fare)} ج.م</p>
  ${driverCard(S.driver)}
  <div class="stars">
    ${[1, 2, 3, 4, 5].map((i) => `<button type="button" class="star ${i <= S.rating ? 'on' : ''}" data-star="${i}" aria-label="${i} نجوم">★</button>`).join('')}
  </div>
  <p class="tiny" style="text-align:center">قيّم ${S.driver.name}</p>
  <div class="tags">
    ${tags.map((t) => `<button type="button" class="tag ${S.tags.has(t) ? 'on' : ''}" data-tag="${t}">${t}</button>`).join('')}
  </div>
  <button type="button" class="btn mt16" data-action="save-rating">خلّص وقيّم</button>`;
}

function viewRated() {
  return `
  <div class="grabber"></div>
  <h2 class="h2">تمام، شكراً يا باشا</h2>
  <p class="sub">المشوار اتسجل في رحلاتك.</p>
  <div class="tripcard">
    <div class="leg to"><span class="mark"></span><span><span class="label">المشوار</span><span class="val">${S.dest.name}</span></span></div>
    <div class="row-between"><span class="tiny">${S.km.toFixed(1)} كم • ${S.driver.name}</span><b>${fmt(S.fare)} ج.م</b></div>
  </div>
  <button type="button" class="btn mt16" data-action="new-trip">مشوار جديد</button>`;
}

/* ---------------- وضع السواق ---------------- */

function driverView() {
  switch (S.phase) {
    case 'driver-idle': return viewDriverIdle();
    case 'toPickup': return viewDriverToPickup();
    case 'driving': return viewDriverDriving();
    case 'driver-done': return viewDriverDone();
    default: return viewDriverIdle();
  }
}

function reqCard(r) {
  return `<div class="req ${r.hot ? 'is-hot' : ''}" data-req-card="${r.id}">
    <div class="req-top">
      <div class="req-fare">${fmt(r.fare)}<span>ج.م</span></div>
      <div class="req-dist">${r.distToMe < 1 ? Math.round(r.distToMe * 1000) + ' م' : r.distToMe.toFixed(1) + ' كم'} منك</div>
    </div>
    <div class="req-route">
      <div><em>من</em> ${r.pickupLabel}</div>
      <div><em>إلى</em> ${r.dest.name} • ${r.km.toFixed(1)} كم</div>
    </div>
    <div class="req-user">${r.passenger.name} • ★ ${r.passenger.rating}</div>
    <div class="req-actions">
      <button type="button" class="btn" data-accept-req="${r.id}">اقبل ${fmt(r.fare)} ج.م</button>
      <button type="button" class="btn btn-line" data-counter-req="${r.id}">زود ${fmt(3)} ج.م</button>
    </div>
  </div>`;
}

function viewDriverIdle() {
  const list = S.requests.map(reqCard).join('') ||
    `<p class="sub" style="text-align:center;padding:22px 0">مفيش طلبات دلوقتي… بنستنى راكب ينزل عرض.</p>`;
  return `
  <div class="grabber"></div>
  <div class="earnings">
    <div><span>إيراد النهارده</span><b>${fmt(S.earnings)} ج.م</b></div>
    <label class="switch"><input type="checkbox" id="duty" ${S.duty ? 'checked' : ''} /><i></i></label>
  </div>
  <div class="row-between mt12">
    <h2 class="h2">طلبات قريبة منك</h2>
    <span class="tiny">${S.requests.length} طلب</span>
  </div>
  <div id="reqs">${list}</div>
  <p class="foot">انت شغال في دمنهور • الطلبات دي محاكاة للنسخة التجريبية</p>`;
}

function viewDriverToPickup() {
  const r = S.activeReq;
  return `
  <div class="grabber"></div>
  <div class="eta"><b id="eta-min">${S.etaMin ?? '…'}</b><span>دقيقة وتوصل للراكب</span></div>
  <div class="progress"><i id="eta-bar"></i></div>
  <div class="driver">
    <div class="avatar" style="background:#f0ece3">${initials(r.passenger.name)}</div>
    <div class="who"><b>${r.passenger.name}</b><span>★ ${r.passenger.rating} • ${r.pickupLabel}</span></div>
    <span class="req-fare" style="font-size:18px">${fmt(r.fare)}<span>ج.م</span></span>
  </div>
  <div class="actions">
    <button type="button" class="btn" data-action="driver-arrived">وصلت للراكب</button>
    <button type="button" class="btn btn-ghost" data-action="call-passenger">كلمه</button>
  </div>
  <button type="button" class="btn btn-danger btn-sm mt12" data-action="driver-cancel">إلغاء الطلب</button>`;
}

function viewDriverDriving() {
  const r = S.activeReq;
  return `
  <div class="grabber"></div>
  <div class="eta"><b id="eta-min">${S.etaMin ?? '…'}</b><span>دقيقة ونوصل ${r.dest.name}</span></div>
  <div class="progress"><i id="eta-bar"></i></div>
  <div class="driver">
    <div class="avatar" style="background:#f0ece3">${initials(r.passenger.name)}</div>
    <div class="who"><b>${r.passenger.name}</b><span>رايح ${r.dest.name} • ${r.km.toFixed(1)} كم</span></div>
    <span class="req-fare" style="font-size:18px">${fmt(r.fare)}<span>ج.م</span></span>
  </div>
  <button type="button" class="btn mt12" data-action="driver-finish">خلص المشوار واستلم ${fmt(r.fare)} ج.م</button>
  <button type="button" class="btn btn-ghost btn-sm mt8" data-action="call-passenger">كلم الراكب</button>`;
}

function viewDriverDone() {
  const r = S.activeReq;
  return `
  <div class="grabber"></div>
  <div class="earnings">
    <div><span>إيراد النهارده</span><b>${fmt(S.earnings)} ج.م</b></div>
    <div style="text-align:left"><span>آخر مشوار</span><b>${fmt(r.fare)} ج.م</b></div>
  </div>
  <h2 class="h2 mt16">تمام، المشوار خلص</h2>
  <p class="sub">${r.passenger.name} • ${r.dest.name} • ${r.km.toFixed(1)} كم</p>
  <button type="button" class="btn mt16" data-action="driver-next">استنى طلب تاني</button>`;
}

/* ---------------- الإجراءات ---------------- */

function chooseDest(pt, label) {
  S.dest = { lat: pt.lat, lng: pt.lng, name: label };
  S.km = roadKm(S.me, S.dest);
  S.fareInfo = fareFor(S.km);
  S.fare = S.fareInfo.suggested;
  S.phase = 'confirm';
  render();
  M.fitTo([S.me, S.dest], sheet.offsetHeight);
}

function choosePlace(id) {
  const p = PLACES.find((x) => x.id === id);
  if (p) chooseDest({ lat: p.lat, lng: p.lng }, p.name);
}

function resetRider() {
  S.phase = 'pick';
  S.dest = null;
  S.driver = null;
  S.mover = null;
  S.route = null;
  S.etaMin = null;
  S.rating = 0;
  S.tags.clear();
  S.query = '';
  M.clearRoute();
  M.clearDest();
  M.removeDriver('chosen');
  render();
  M.panTo(S.me, 15);
}

function requestTuk() {
  A.log('posted');
  S.phase = 'searching';
  S.searchUntil = performance.now() + rand(3200, 6000);
  render();
  vibrate(15);
}

function resolveSearch() {
  const f = S.fareInfo;
  const nearest = S.cruisers.slice().sort((a, b) => haversine(a.pos, S.me) - haversine(b.pos, S.me))[0];
  const driver = nearest ? nearest.driver : DRIVERS[0];

  // سعر قليل أوي؟ ممكن محدش يقبل
  if (S.fare < f.low && Math.random() < 0.55) {
    S.phase = 'noaccept';
    render();
    return;
  }

  if (Math.random() < 0.34) {
    const bump = pick([2, 3, 5]);
    S.offer = { driver, price: S.fare + bump };
    S.offerUntil = performance.now() + 22000;
    S.phase = 'offer';
    render();
    vibrate([20, 60, 20]);
    return;
  }

  startPickup(driver, S.fare, nearest ? nearest.pos : offsetPoint(S.me, 300));
}

async function startPickup(driver, price, driverPos) {
  A.log('accepted');
  S.driver = driver;
  S.fare = price;
  S.offer = null;
  S.phase = 'enroute';
  S.etaMin = null;
  if (S.mode === 'rider') S.cruisers.forEach((c) => { if (c.driver.id === driver.id) M.removeDriver(c.id); });
  render();

  const route = await buildRoute(driverPos, S.me);
  S.route = route;
  S.mover = new Mover(route.coords, 24);
  M.drawRoute(route.coords, { color: '#14181F', accent: '#FFC22E' });
  M.addDriver('chosen', driverPos, 'chosen');
  M.fitTo([driverPos, S.me], sheet.offsetHeight);
  toast(`${driver.name} جاي في طريقك`, 2400);
  vibrate([30, 80, 30]);
}

async function beginTrip() {
  S.phase = 'ontrip';
  S.etaMin = null;
  render();
  const route = await buildRoute(S.me, S.dest);
  S.mover = new Mover(route.coords, 29);
  M.drawRoute(route.coords, { color: '#14181F', accent: '#FFC22E' });
  M.addDriver('chosen', S.me, 'chosen');
  M.setDest(S.dest);
  M.fitTo([S.me, S.dest], sheet.offsetHeight);
}

function finishTrip() {
  S.phase = 'done';
  S.mover = null;
  S.rating = 0;
  S.tags.clear();
  render();
  vibrate([40, 60, 40]);
}

function saveRating() {
  const now = L.nowParts();
  L.addTrip({
    id: 't' + Date.now(),
    ...now,
    from: 'موقعك الحالي',
    to: S.dest.name,
    km: +S.km.toFixed(1),
    fare: S.fare,
    driver: S.driver.name,
    driverPhone: '',
    stand: S.driver.tuk || '',
    channel: 'app',
    rating: S.rating
  });
  A.log('completed');
  S.trips = L.trips();
  S.phase = 'rated';
  render();
  toast('المشوار اتسجل ✓');
}

/* --- وضع السواق --- */

function makeRequest(hot = false) {
  const pickup = offsetPoint(S.me, rand(180, 950));
  const near = nearestPlace(pickup);
  const options = PLACES.filter((p) => haversine(pickup, p) > 600);
  const dest = pick(options);
  const km = roadKm(pickup, dest);
  const f = fareFor(km);
  return {
    id: 'r' + Math.random().toString(36).slice(2, 8),
    pickup,
    pickupLabel: near.meters < 260 ? near.place.name : 'شارع قريب منك',
    dest,
    km,
    fare: Math.max(10, f.suggested + pick([-3, 0, 0, 2, 5])),
    passenger: pick(PASSENGERS),
    distToMe: roadKm(S.me, pickup),
    hot
  };
}

function seedRequests(n = 4) {
  S.requests = Array.from({ length: n }, () => makeRequest()).sort((a, b) => a.distToMe - b.distToMe);
}

function refreshRequestPins() {
  M.clearRequestPins();
  S.requests.forEach((r) => M.addRequestPin(r.id, r.pickup, r.fare));
}

function enterDriverMode() {
  M.clearRoute();
  M.clearDest();
  M.removeDriver('chosen');
  S.cruisers.forEach((c) => M.removeDriver(c.id));
  S.phase = 'driver-idle';
  S.activeReq = null;
  S.etaMin = null;
  seedRequests(4);
  render();
  refreshRequestPins();
  M.setMe(S.me, true);
  M.fitTo([S.me, ...S.requests.map((r) => r.pickup)], sheet.offsetHeight);
  S.nextReqAt = performance.now() + rand(9000, 14000);
}

async function driverAccept(req) {
  S.activeReq = req;
  S.phase = 'toPickup';
  S.etaMin = null;
  M.clearRequestPins();
  render();
  const route = await buildRoute(S.me, req.pickup);
  S.mover = new Mover(route.coords, 24);
  M.drawRoute(route.coords, { color: '#14181F', accent: '#12B39A' });
  M.clearMe();
  M.addDriver('me', S.me, 'mine');
  M.setDest(req.pickup);
  M.fitTo([S.me, req.pickup], sheet.offsetHeight);
  vibrate(20);
}

async function driverArrived() {
  S.phase = 'driving';
  S.etaMin = null;
  render();
  const r = S.activeReq;
  const route = await buildRoute(r.pickup, r.dest);
  S.mover = new Mover(route.coords, 29);
  M.drawRoute(route.coords, { color: '#14181F', accent: '#12B39A' });
  M.setDest(r.dest);
  M.fitTo([r.pickup, r.dest], sheet.offsetHeight);
}

function driverFinish() {
  const r = S.activeReq;
  S.earnings += r.fare;
  store.set('earnings', S.earnings);
  S.phase = 'driver-done';
  S.mover = null;
  M.clearRoute();
  M.clearDest();
  M.removeDriver('me');
  render();
  M.setMe(S.me, true);
  vibrate([30, 50, 30]);
}

function driverBackToIdle() {
  S.phase = 'driver-idle';
  S.activeReq = null;
  S.etaMin = null;
  M.clearRoute();
  M.clearDest();
  M.removeDriver('me');
  seedRequests(4);
  render();
  refreshRequestPins();
  M.setMe(S.me, true);
  M.fitTo([S.me, ...S.requests.map((r) => r.pickup)], sheet.offsetHeight);
}

/* ---------------- الحلقة ---------------- */

function etaUpdate() {
  if (!S.mover) return;
  const m = S.mover;
  const speed = S.mover.speed || 8;
  const mins = Math.max(0, Math.ceil(m.remaining / speed / 60));
  S.etaMin = mins;
  const el = document.getElementById('eta-min');
  const bar = document.getElementById('eta-bar');
  if (el) el.textContent = mins;
  if (bar) bar.style.width = Math.round(m.progress * 100) + '%';
}

let lastT = performance.now();
function loop() {
  const now = performance.now();
  const dt = Math.min(0.5, (now - lastT) / 1000);
  lastT = now;

  // تكاتك بتلف في الشارع (وضع الراكب)
  if (S.mode === 'rider') {
    for (const c of S.cruisers) {
      if (!c.mover) continue;
      const p = c.mover.tick(dt);
      c.pos = p;
      M.moveDriver(c.id, p);
    }
  }

  if (S.mode === 'rider') {
    if (S.phase === 'searching' && now >= S.searchUntil) resolveSearch();
    if (S.phase === 'offer' && now >= S.offerUntil) {
      S.offer = null;
      S.phase = 'searching';
      S.searchUntil = now + rand(2600, 4200);
      render();
      toast('السواق مشي، بندور على غيره');
    }
    if ((S.phase === 'enroute' || S.phase === 'ontrip') && S.mover) {
      const p = S.mover.tick(dt);
      M.moveDriver('chosen', p);
      etaUpdate();
      if (S.mover.done) {
        if (S.phase === 'enroute') { S.phase = 'arrived'; render(); vibrate([25, 60, 25]); }
        else finishTrip();
      }
    }
  } else {
    if (S.phase === 'driver-idle') {
      if (now >= S.nextReqAt && S.duty) {
        S.requests = [makeRequest(), ...S.requests.slice(0, 3)].sort((a, b) => a.distToMe - b.distToMe);
        const reqs = document.getElementById('reqs');
        if (reqs) reqs.innerHTML = S.requests.map(reqCard).join('');
        refreshRequestPins();
        S.nextReqAt = now + rand(9000, 15000);
      }
    }
    if ((S.phase === 'toPickup' || S.phase === 'driving') && S.mover) {
      const p = S.mover.tick(dt);
      M.moveDriver('me', p);
      etaUpdate();
      if (S.mover.done) {
        if (S.phase === 'toPickup') {
          vibrate([25, 60, 25]);
          driverArrived();
        } else {
          driverFinish();
        }
      }
    }
  }

  requestAnimationFrame(loop);
}

/* ---------------- الأحداث ---------------- */

document.addEventListener('click', (e) => {
  const modeBtn = e.target.closest('[data-set-mode]');
  if (modeBtn) {
    const mode = modeBtn.dataset.setMode;
    if (mode === S.mode) return;
    S.mode = mode;
    if (mode === 'driver') enterDriverMode();
    else {
      M.clearRequestPins();
      M.removeDriver('me');
      initCruisers();
      resetRider();
    }
    return;
  }

  const inst = e.target.closest('[data-install]');
  if (inst) {
    const what = inst.dataset.install;
    if (what === 'open') openInstall();
    if (what === 'share') shareLink();
    if (what === 'now') promptInstall();
    return;
  }

  const placeBtn = e.target.closest('[data-place]');
  if (placeBtn) { choosePlace(placeBtn.dataset.place); return; }

  const star = e.target.closest('[data-star]');
  if (star) {
    S.rating = +star.dataset.star;
    document.querySelectorAll('[data-star]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.star <= S.rating);
    });
    return;
  }

  const tag = e.target.closest('[data-tag]');
  if (tag) {
    const t = tag.dataset.tag;
    if (S.tags.has(t)) S.tags.delete(t); else S.tags.add(t);
    tag.classList.toggle('on');
    return;
  }

  const acceptReq = e.target.closest('[data-accept-req]');
  if (acceptReq) {
    const r = S.requests.find((x) => x.id === acceptReq.dataset.acceptReq);
    if (r) driverAccept(r);
    return;
  }

  const counterReq = e.target.closest('[data-counter-req]');
  if (counterReq) {
    const r = S.requests.find((x) => x.id === counterReq.dataset.counterReq);
    if (!r) return;
    if (S.counterPending) { toast('مستني رد الراكب…'); return; }
    S.counterPending = true;
    toast('بعتنالهم عرض بـ ' + fmt(r.fare + 3) + ' ج.م…');
    setTimeout(() => {
      S.counterPending = false;
      if (S.phase !== 'driver-idle') return;
      if (Math.random() < 0.72) {
        const bumped = { ...r, fare: r.fare + 3 };
        S.requests = S.requests.filter((x) => x.id !== r.id);
        toast('الراكب قبل الزيادة ✓');
        driverAccept(bumped);
      } else {
        S.requests = S.requests.filter((x) => x.id !== r.id);
        toast('الراكب رفض الزيادة');
        render();
        refreshRequestPins();
      }
    }, 2000);
    return;
  }

  const act = e.target.closest('[data-action]');
  if (!act) return;
  const a = act.dataset.action;

  switch (a) {
    case 'change-dest':
      S.dest = null; S.phase = 'pick'; M.clearDest(); M.clearRoute(); render(); M.panTo(S.me, 15);
      break;
    case 'fare-minus':
      S.fare = Math.max(5, S.fare - 1);
      render();
      break;
    case 'fare-plus':
      S.fare = Math.min(200, S.fare + 1);
      render();
      break;
    case 'request':
      requestTuk();
      break;
    case 'cancel':
      S.phase = 'confirm';
      render();
      break;
    case 'accept-counter': {
      const c = S.cruisers.find((x) => x.driver.id === S.offer.driver.id);
      startPickup(S.offer.driver, S.offer.price, c ? c.pos : offsetPoint(S.me, 300));
      break;
    }
    case 'reject-counter':
      S.offer = null;
      S.phase = 'searching';
      S.searchUntil = performance.now() + rand(2400, 4200);
      render();
      break;
    case 'raise-fare':
      S.fare = S.fareInfo.suggested;
      requestTuk();
      break;
    case 'back-confirm':
      S.phase = 'confirm';
      render();
      break;
    case 'start-trip':
      beginTrip();
      break;
    case 'cancel-trip':
      resetRider();
      toast('المشوار اتلغى');
      break;
    case 'call':
    case 'call-passenger':
      toast('الاتصال بيشتغل بعد ربط خط التليفون — تجريبي هنا');
      break;
    case 'share':
      if (navigator.share) {
        navigator.share({ title: 'مشواري على تكتك', text: `أنا في تكتك رايح ${S.dest?.name || ''} — تابعني` }).catch(() => {});
      } else {
        toast('اللينك اتنسخ — ابعته لحد تعرفه');
      }
      break;
    case 'sos':
      toast('زرار الطوارئ هيبعت رقمك لـ ١٢٢ — تجريبي');
      break;
    case 'save-rating':
      if (!S.rating) { toast('اختار عدد النجوم الأول'); break; }
      saveRating();
      break;
    case 'new-trip':
      resetRider();
      break;
    case 'driver-arrived':
      driverArrived();
      break;
    case 'driver-finish':
      driverFinish();
      break;
    case 'driver-next':
      driverBackToIdle();
      break;
    case 'driver-cancel':
      driverBackToIdle();
      toast('الطلب اتلغى');
      break;
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'duty') {
    S.duty = e.target.checked;
    store.set('duty', S.duty);
    toast(S.duty ? 'انت شغال دلوقتي' : 'انت مش شغال — مش هيجيلك طلبات');
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    S.query = e.target.value;
    const box = document.getElementById('places');
    if (box) box.innerHTML = placesList();
  }
});

document.getElementById('btn-locate').addEventListener('click', () => {
  M.panTo(S.me, 15);
});

document.getElementById('btn-info').addEventListener('click', () => openInfo());

document.getElementById('badge-demo').addEventListener('click', () => openInfo());

modal.addEventListener('click', (e) => {
  if (e.target === modal || e.target.closest('[data-close-modal]')) modal.hidden = true;
  const info = e.target.closest('[data-info]')?.dataset.info;
  if (info === 'admin') { modal.hidden = true; mountAdmin({ root: document.getElementById('admin'), onClose: () => render() }); }
  if (info === 'install') { openInstall(); }
  if (info === 'signup') { openSignup({ modal, body: modalBody, onSaved: () => render() }); }
});

function openInfo() {
  modalBody.innerHTML = `
    <h3>تكتك — نسخة تجريبية</h3>
    <p>تطبيق مشاوير تكاتك بنفس فكرة inDrive: الراكب هو اللي بيحدد السعر، والسواق يقبل أو يفاوضك.</p>
    <p><b>اللي شغال فعلاً:</b> الخريطة، حساب المسافة والسعر، اختيار المكان من الخريطة أو بالبحث، طلب المشوار، متابعة حركة السواق، حساب المشوار وتقييمه.</p>
    <p><b>اللي محاكاة:</b> السواقين والركاب في النسخة دي برنامج مش ناس حقيقية، ومفيش فلوس بتتحول ولا اتصال تليفوني. المسافات والأسعار تقديرية.</p>
    <p><b>الخطوة الجاية:</b> سيرفر حقيقي (Supabase أو Firebase)، تسجيل سواقين برقم الموبايل والبطاقة، دفع كاش ومحفظة، وإشعارات.</p>
    <p class="tiny">بيانات الخريطة © OpenStreetMap contributors</p>
    <div class="row" style="gap:8px;margin-top:10px">
      <button type="button" class="btn btn-sm" data-info="install">ثبّت التطبيق</button>
      <button type="button" class="btn btn-line btn-sm" data-info="admin">لوحة التشغيل</button>
      ${A.profile() ? '' : '<button type="button" class="btn btn-line btn-sm" data-info="signup">سجّل حسابك</button>'}
    </div>`;
  modal.hidden = false;
}

/* ---------------- شاشات عرض سريعة (للصور) ---------------- */

async function applyShot(shot) {
  const dest = PLACES.find((p) => p.id === 'univ');
  const setDestState = () => {
    S.dest = { lat: dest.lat, lng: dest.lng, name: dest.name };
    S.km = roadKm(S.me, S.dest);
    S.fareInfo = fareFor(S.km);
    S.fare = S.fareInfo.suggested;
  };

  if (shot === 'pick') return;

  if (shot === 'driver') {
    S.mode = 'driver';
    enterDriverMode();
    return;
  }

  setDestState();

  if (shot === 'confirm') { S.phase = 'confirm'; render(); M.fitTo([S.me, S.dest], 320); return; }
  if (shot === 'searching') { S.phase = 'searching'; S.searchUntil = performance.now() + 1e9; render(); M.fitTo([S.me, S.dest], 320); return; }
  if (shot === 'offer') {
    S.offer = { driver: DRIVERS[0], price: S.fare + 3 };
    S.offerUntil = performance.now() + 1e9;
    S.phase = 'offer';
    render();
    return;
  }
  if (shot === 'noaccept') { S.phase = 'noaccept'; render(); return; }

  if (shot === 'enroute' || shot === 'arrived' || shot === 'ontrip' || shot === 'done' || shot === 'rated') {
    const from = offsetPoint(S.me, 620);
    S.driver = DRIVERS[0];
    S.phase = 'enroute';
    render();
    const route = await buildRoute(from, S.me);
    S.mover = new Mover(route.coords, 24);
    M.drawRoute(route.coords, { color: '#14181F', accent: '#FFC22E' });
    M.addDriver('chosen', S.mover.position, 'chosen');
    M.setDest(S.dest);
    M.fitTo([from, S.me], sheet.offsetHeight);
    if (shot === 'enroute') { S.mover.tick(20); M.moveDriver('chosen', S.mover.position); etaUpdate(); }
    if (shot === 'arrived') { S.phase = 'arrived'; render(); }
    if (shot === 'ontrip') {
      S.phase = 'ontrip';
      render();
      const r2 = await buildRoute(S.me, S.dest);
      S.mover = new Mover(r2.coords, 29);
      S.mover.tick(35);
      M.drawRoute(r2.coords, { color: '#14181F' });
      M.moveDriver('chosen', S.mover.position);
      M.fitTo([S.me, S.dest], sheet.offsetHeight);
      etaUpdate();
    }
    if (shot === 'done') {
      S.phase = 'done';
      S.rating = 5;
      S.tags = new Set(['سواق محترم']);
      render();
    }
    if (shot === 'rated') {
      S.phase = 'rated';
      render();
    }
    return;
  }

  if (shot === 'driver-trip') {
    S.mode = 'driver';
    enterDriverMode();
    const r = S.requests[0];
    await driverAccept(r);
    return;
  }
}


/* ---------------- التثبيت والمشاركة ---------------- */

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

function shareLink() {
  const url = location.origin + location.pathname;
  if (navigator.share) {
    navigator.share({ title: 'تكتك — مشاوير دمنهور', text: 'اطلب تكتك وحدد سعرك', url }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(url).then(
      () => toast('اللينك اتنسخ — ابعته لأي حد'),
      () => toast('اللينك: ' + url)
    );
  }
}

function openInstall() {
  const canPrompt = !!S.installEvent;
  const ios = isIOS();
  const already = isStandalone();
  const steps = ios
    ? `<ol class="steps">
         <li>افتح اللينك في <b>سافاري</b> (مش جوه فيسبوك ولا انستجرام).</li>
         <li>دوس زرار <b>المشاركة</b> (المربع اللي فوقه سهم) تحت في الشاشة.</li>
         <li>اختار <b>«إضافة إلى الشاشة الرئيسية»</b> ثم <b>«إضافة»</b>.</li>
         <li>هتلاقي أيقونة تكتك على شاشتك زي أي أبليكيشن.</li>
       </ol>`
    : `<ol class="steps">
         <li>افتح اللينك في <b>كروم</b>.</li>
         <li>دوس على النقط التلاتة <b>⋮</b> فوق.</li>
         <li>اختار <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</li>
         <li>أكّد <b>«تثبيت»</b>.</li>
       </ol>`;

  modalBody.innerHTML = `
    <h3>ثبّت تكتك على موبايلك</h3>
    <p>التطبيق بيتثبت زي أي أبليكيشن، بيفتح على الشاشة الكاملة، وبيشتغل من غير نت للخريطة اللي اتفتحت قبل كده.</p>
    ${already
      ? '<p><b>التطبيق متثبت عندك خلاص ✓</b></p>'
      : canPrompt
        ? '<button type="button" class="btn" data-install="now">ثبّت التطبيق دلوقتي</button><p class="tiny" style="text-align:center;margin:10px 0">أو من قائمة المتصفح:</p>' + steps
        : steps}
    <button type="button" class="btn btn-line mt8" data-install="share">ابعت اللينك لحد</button>
    <p class="foot">لينك واحد بس: ${location.origin + location.pathname}</p>`;
  modal.hidden = false;
}

async function promptInstall() {
  const e = S.installEvent;
  if (!e) { toast('من قائمة المتصفح: تثبيت التطبيق'); return; }
  e.prompt();
  const choice = await e.userChoice.catch(() => null);
  S.installEvent = null;
  if (choice?.outcome === 'accepted') { toast('اتثبت ✓'); modal.hidden = true; }
  else toast('تقدر تثبته في أي وقت من زرار (i)');
}

function installBanner() {
  if (isStandalone()) return '';
  if (store.get('installDismissed', false)) return '';
  if (S.phase !== 'pick') return '';
  return `<button type="button" class="install-bar" data-install="open">
    <span class="ib-ico">⬇</span>
    <span class="ib-txt"><b>ثبّت تكتك على موبايلك</b><i>يفتح زي أي أبليكيشن، ومن غير متجر</i></span>
    <span class="ib-go">تثبيت</span>
  </button>`;
}

/* ---------------- بدء التشغيل ---------------- */

async function boot() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    S.installEvent = e;
    render();
  });
  window.addEventListener('appinstalled', () => {
    S.installEvent = null;
    store.set('installDismissed', true);
    toast('اتثبت ✓ افتحه من شاشتك');
  });

  if (!new URLSearchParams(location.search).has('admin')) A.session();
  M.initMap((pt) => {
    if (S.mode !== 'rider' || S.phase !== 'pick') return;
    const near = nearestPlace(pt);
    const label = near.meters < 220 ? near.place.name : 'موقع على الخريطة';
    chooseDest(pt, label);
  });

  initCruisers();
  syncMap();
  render();

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot) await applyShot(shot);

  if (params.has('admin')) {
    mountAdmin({ root: document.getElementById('admin'), onClose: () => {} });
  } else if (!A.profile()) {
    setTimeout(() => {
      if (modal.hidden) openSignup({ modal, body: modalBody, onSaved: () => render() });
    }, 900);
  }

  requestAnimationFrame(loop);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
}

function offlineBadge() {
  const el = document.getElementById('badge-offline');
  if (el) el.hidden = navigator.onLine;
}
window.addEventListener('online', offlineBadge);
window.addEventListener('offline', offlineBadge);
window.addEventListener('resize', () => { M.resize(); setSheetHeight(); });
offlineBadge();

window.__tuktuk = S;

boot();
