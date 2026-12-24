// لوحة التشغيل: أرقام الاستخدام + سجل السواقين والمشاوير + تصدير CSV
import * as A from './analytics.js';
import * as L from './ledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function dayLabel(day) {
  const d = new Date(day + 'T12:00:00');
  const today = A.today();
  if (day === today) return 'النهارده';
  const y = new Date(); y.setDate(y.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  const yKey = `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`;
  if (day === yKey) return 'امبارح';
  return `${AR_DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}

const rate = (r) => {
  const v = A.acceptRate(r);
  return v === null ? '—' : `${v}%`;
};

const money = (n) => new Intl.NumberFormat('en-US').format(Math.round(n || 0));

/* ---------------- التسجيل ---------------- */

export function openSignup({ modal, body, onSaved, canSkip = true }) {
  let role = 'rider';
  body.innerHTML = `
    <h3>أهلاً بيك في تكتك</h3>
    <p>سجّل عشان نقدر نعرف مين بيستخدم التطبيق، والاسم يظهر في المشوار.</p>
    <div class="field"><label>الاسم</label><input id="su-name" type="text" placeholder="اسمك" autocomplete="name" /></div>
    <div class="field"><label>الموبايل (اختياري)</label><input id="su-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" /></div>
    <div class="field">
      <label>انت مين؟</label>
      <div class="tags" id="su-role" style="justify-content:flex-start">
        <button type="button" class="tag on" data-role="rider">راكب</button>
        <button type="button" class="tag" data-role="driver">سواق</button>
      </div>
    </div>
    <div id="su-driver" hidden>
      <div class="field"><label>الموقف</label><input id="su-stand" type="text" placeholder="مثال: موقف ميدان الساعة" /></div>
      <div class="row" style="gap:8px">
        <div class="field" style="flex:1"><label>من ساعة</label><input id="su-from" type="time" value="07:00" /></div>
        <div class="field" style="flex:1"><label>لـ ساعة</label><input id="su-to" type="time" value="18:00" /></div>
      </div>
    </div>
    <button type="button" class="btn mt8" data-su="save">سجّل</button>
    ${canSkip ? '<button type="button" class="btn btn-ghost btn-sm mt8" data-su="skip">بعدين</button>' : ''}
    <p class="foot" style="margin-top:12px">الاسم والموبايل بيتخزنوا على الجهاز ده بس ومش بيتبعتوا لأي حتة. اللي بيتبعت للعدّاد أعداد مجهولة بس (فتحات، طلبات، مشاوير).</p>`;

  const roleBox = body.querySelector('#su-role');
  roleBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-role]');
    if (!b) return;
    role = b.dataset.role;
    roleBox.querySelectorAll('[data-role]').forEach((x) => x.classList.toggle('on', x === b));
    body.querySelector('#su-driver').hidden = role !== 'driver';
  });

  body.addEventListener('click', (e) => {
    const act = e.target.closest('[data-su]')?.dataset.su;
    if (!act) return;
    if (act === 'skip') { modal.hidden = true; return; }
    const name = body.querySelector('#su-name').value.trim();
    if (!name) { body.querySelector('#su-name').focus(); return; }
    const p = {
      name,
      role,
      phone: body.querySelector('#su-phone').value.trim(),
      at: new Date().toISOString()
    };
    if (role === 'driver') {
      p.stand = body.querySelector('#su-stand').value.trim();
      p.from = body.querySelector('#su-from').value;
      p.to = body.querySelector('#su-to').value;
      L.upsertDriver({ name: p.name, phone: p.phone, stand: p.stand, from: p.from, to: p.to });
    }
    A.saveProfile(p);
    modal.hidden = true;
    onSaved?.(p);
  });

  modal.hidden = false;
  setTimeout(() => body.querySelector('#su-name')?.focus(), 150);
}

/* ---------------- اللوحة ---------------- */

export function mountAdmin({ root, onClose }) {
  const state = { tab: 'numbers', source: 'local', days: 7, rows: A.localDays(7), loading: false, error: '' };

  const draw = () => {
    root.hidden = false;
    root.innerHTML = `
      <div class="admin-head">
        <button type="button" class="adm-x" data-adm="close" aria-label="إغلاق">✕</button>
        <div>
          <h2 class="h1">لوحة التشغيل</h2>
          <p class="sub">أرقام الاستخدام وسجل المشاوير — على الجهاز ده</p>
        </div>
      </div>
      <div class="adm-tabs">
        <button type="button" class="adm-tab ${state.tab === 'numbers' ? 'on' : ''}" data-adm="tab" data-tab="numbers">الأرقام</button>
        <button type="button" class="adm-tab ${state.tab === 'records' ? 'on' : ''}" data-adm="tab" data-tab="records">السجلات</button>
      </div>
      <div class="adm-body">${state.tab === 'numbers' ? numbersView() : recordsView()}</div>`;
  };

  const numbersView = () => {
    const t = A.totals(state.rows);
    const cards = state.rows
      .slice()
      .reverse()
      .map(
        (r) => `<div class="adm-day">
          <div class="adm-day-h"><b>${dayLabel(r.day)}</b><span class="tiny">${r.day}</span></div>
          <div class="adm-grid">
            <div><span>فتحات</span><b>${r.opens ?? '—'}</b></div>
            <div><span>أجهزة</span><b>${r.devices ?? '—'}</b></div>
            <div><span>تسجيل راكب</span><b>${r.rider_signups ?? '—'}</b></div>
            <div><span>تسجيل سواق</span><b>${r.driver_signups ?? '—'}</b></div>
            <div><span>طلبات</span><b>${r.posted ?? '—'}</b></div>
            <div><span>مقبولة</span><b>${r.accepted ?? '—'}</b></div>
            <div><span>مشاوير</span><b>${r.completed ?? '—'}</b></div>
            <div><span>نسبة القبول</span><b>${rate(r)}</b></div>
          </div>
        </div>`
      )
      .join('');

    return `
      <div class="adm-src">
        <button type="button" class="chip ${state.source === 'local' ? 'on' : ''}" data-adm="source" data-src="local">الجهاز ده</button>
        <button type="button" class="chip ${state.source === 'remote' ? 'on' : ''}" data-adm="source" data-src="remote">كل الأجهزة</button>
        ${state.loading ? '<span class="tiny">بيحمّل…</span>' : ''}
        ${state.error ? `<span class="tiny" style="color:#e5484d">${esc(state.error)}</span>` : ''}
      </div>

      <p class="tiny" style="margin-bottom:6px">${state.source === 'remote' ? 'النهارده — كل الأجهزة' : `آخر ${state.days} أيام — الجهاز ده`}</p>
      <div class="adm-total">
        <div><span>فتحات</span><b>${money(t.opens)}</b></div>
        <div><span>أجهزة</span><b>${money(t.devices)}</b></div>
        <div><span>طلبات</span><b>${money(t.posted)}</b></div>
        <div><span>مشاوير</span><b>${money(t.completed)}</b></div>
        <div><span>القبول</span><b>${rate(t)}</b></div>
      </div>

      ${cards}

      <div class="adm-note">
        <b>اللي بيتسجل:</b> فتحة التطبيق، جهاز فتح (مرة في اليوم)، تسجيل راكب أو سواق، طلب اتنشر، طلب اتقبل، مشوار خلص.
        <br /><b>اللي مش بيتسجل:</b> مفيش اسم ولا رقم ولا موقع بيتبعت لأي حتة. الأرقام المجهولة بس هي اللي بتتبعت للعدّاد العام.
        <br /><b>ملاحظة:</b> «كل الأجهزة» بيقرأ عدّاد عام مجاني (أرقام النهارده بس)، ولو الخدمة واقفة هتشوف أرقام الجهاز ده.
      </div>

      <div class="row" style="gap:8px;margin-top:12px">
        <button type="button" class="btn btn-line btn-sm" data-adm="refresh">تحديث</button>
        <button type="button" class="btn btn-line btn-sm" data-adm="csv-numbers">تصدير الأرقام CSV</button>
      </div>`;
  };

  const recordsView = () => {
    const ds = L.driverStats();
    const ts = L.trips().slice(0, 40);
    const totalFare = L.trips().reduce((s, t) => s + (Number(t.fare) || 0), 0);

    return `
      <div class="adm-total">
        <div><span>سواقين</span><b>${ds.length}</b></div>
        <div><span>مشاوير مسجلة</span><b>${L.trips().length}</b></div>
        <div><span>إجمالي التحصيل</span><b>${money(totalFare)}</b><span>ج.م</span></div>
      </div>

      <div class="row" style="gap:8px;margin:12px 0">
        <button type="button" class="btn btn-sm" data-adm="csv-trips">تصدير المشاوير CSV</button>
        <button type="button" class="btn btn-line btn-sm" data-adm="csv-drivers">تصدير السواقين CSV</button>
      </div>

      <div class="adm-sec-h"><b>السواقين</b><button type="button" class="chip" data-adm="add-driver">+ سواق</button></div>
      ${ds.length ? ds.map(driverCard).join('') : '<p class="sub">مفيش سواقين متسجلين لسه.</p>'}

      <div class="adm-sec-h"><b>المشاوير</b><button type="button" class="chip" data-adm="add-phone">+ مشوار تليفون</button></div>
      ${ts.length ? ts.map(tripRow).join('') : '<p class="sub">مفيش مشاوير مسجلة لسه. أي مشوار يتم من التطبيق بيتسجل هنا لوحده.</p>'}

      <div class="adm-note">
        <b>المشاوير بتتسجل لوحدها</b> لما الراكب يخلص مشوار من التطبيق (الطريقة: تطبيق).
        <b>مشاوير التليفون</b> بتتضاف بإيدك من الزرار فوق.
        <br />ملحوظة: في النسخة التجريبية سواقين التطبيق محاكاة، فاسم السواق في مشوار التطبيق مش من السواقين المسجلين، ومشاوير وضع السواق مش بتتحسب هنا.
      </div>`;
  };

  const driverCard = (d) => `
    <div class="adm-card">
      <div class="row-between">
        <div><b>${esc(d.name)}</b><div class="tiny">${esc(d.phone || 'بدون موبايل')} • ${esc(d.stand || 'بدون موقف')}</div></div>
        <div style="text-align:left"><b>${money(d.total)} ج.م</b><div class="tiny">${d.tripCount} مشوار</div></div>
      </div>
      <div class="tiny" style="margin-top:6px">من ${esc(d.from || '—')} لـ ${esc(d.to || '—')} • تطبيق ${d.appTrips} • تليفون ${d.phoneTrips}</div>
    </div>`;

  const tripRow = (t) => `
    <div class="adm-card">
      <div class="row-between">
        <div><b>${esc(t.from || '—')}</b>
          <div class="tiny">إلى ${esc(t.to || '—')}</div>
          <div class="tiny">${esc(t.date || '')} ${esc(t.time || '')} • ${esc(t.driver || 'بدون سواق')}</div></div>
        <div style="text-align:left"><b>${money(t.fare)} ج.م</b>
          <div class="tiny"><span class="pill ${t.channel === 'phone' ? 'ph' : ''}">${t.channel === 'phone' ? 'تليفون' : 'تطبيق'}</span></div></div>
      </div>
    </div>`;

  async function refreshRemote() {
    if (state.source !== 'remote' || state.loading) return;
    state.loading = true;
    state.error = '';
    draw();
    let rows = null;
    const cacheKey = 'tuktuk.remote.' + A.today();
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) rows = JSON.parse(cached);
    } catch {}
    if (!rows) {
      try { rows = await A.remoteDays(1); } catch { rows = null; }
      if (rows) { try { sessionStorage.setItem(cacheKey, JSON.stringify(rows)); } catch {} }
    }
    const broken = !rows || rows.every((r) => r.opens === null || r.opens === 0);
    state.loading = false;
    if (broken) {
      state.source = 'local';
      state.rows = A.localDays(state.days);
      state.error = 'العدّاد العام مش راد دلوقتي — دي أرقام الجهاز ده';
    } else {
      state.rows = rows;
    }
    draw();
  }

  function addPhoneTrip() {
    const ds = L.drivers();
    root.querySelector('.adm-body').innerHTML = `
      <div class="adm-sec-h"><b>مشوار تليفون</b><button type="button" class="chip" data-adm="tab" data-tab="records">رجوع</button></div>
      <div class="field"><label>من</label><input id="pt-from" placeholder="مكان الركوب" /></div>
      <div class="field"><label>إلى</label><input id="pt-to" placeholder="المكان اللي رايح" /></div>
      <div class="row" style="gap:8px">
        <div class="field" style="flex:1"><label>السعر (ج.م)</label><input id="pt-fare" type="number" inputmode="numeric" min="0" /></div>
        <div class="field" style="flex:1"><label>كم (اختياري)</label><input id="pt-km" type="number" inputmode="decimal" step="0.1" min="0" /></div>
      </div>
      <div class="field"><label>السواق</label>
        <select id="pt-driver">
          <option value="">بدون تحديد</option>
          ${ds.map((d) => `<option value="${esc(d.phone || d.name)}">${esc(d.name)}</option>`).join('')}
        </select>
      </div>
      <button type="button" class="btn" data-adm="save-phone">احفظ المشوار</button>`;
  }

  function savePhoneTrip() {
    const q = (id) => root.querySelector(id)?.value.trim() || '';
    const fare = Number(q('#pt-fare'));
    if (!q('#pt-from') || !q('#pt-to') || !fare) return;
    const who = q('#pt-driver');
    const d = L.drivers().find((x) => (x.phone || x.name) === who) || {};
    const now = L.nowParts();
    L.addTrip({
      id: 't' + Date.now(),
      ...now,
      from: q('#pt-from'),
      to: q('#pt-to'),
      km: Number(q('#pt-km')) || null,
      fare,
      driver: d.name || '',
      driverPhone: d.phone || '',
      stand: d.stand || '',
      channel: 'phone',
      rating: null
    });
    state.tab = 'records';
    draw();
  }

  function addDriver() {
    root.querySelector('.adm-body').innerHTML = `
      <div class="adm-sec-h"><b>سواق جديد</b><button type="button" class="chip" data-adm="tab" data-tab="records">رجوع</button></div>
      <div class="field"><label>الاسم</label><input id="dv-name" placeholder="اسم السواق" /></div>
      <div class="field"><label>الموبايل</label><input id="dv-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" /></div>
      <div class="field"><label>الموقف</label><input id="dv-stand" placeholder="مثال: موقف ميدان الساعة" /></div>
      <div class="row" style="gap:8px">
        <div class="field" style="flex:1"><label>من ساعة</label><input id="dv-from" type="time" value="07:00" /></div>
        <div class="field" style="flex:1"><label>لـ ساعة</label><input id="dv-to" type="time" value="18:00" /></div>
      </div>
      <button type="button" class="btn" data-adm="save-driver">احفظ السواق</button>`;
  }

  function saveDriver() {
    const q = (id) => root.querySelector(id)?.value.trim() || '';
    if (!q('#dv-name')) return;
    L.upsertDriver({
      name: q('#dv-name'), phone: q('#dv-phone'), stand: q('#dv-stand'),
      from: q('#dv-from'), to: q('#dv-to')
    });
    state.tab = 'records';
    draw();
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-adm]');
    if (!el) return;
    const a = el.dataset.adm;
    if (a === 'close') { root.hidden = true; onClose?.(); return; }
    if (a === 'tab') { state.tab = el.dataset.tab; draw(); return; }
    if (a === 'source') {
      state.source = el.dataset.src;
      if (state.source === 'local') {
        state.rows = A.localDays(state.days);
        draw();
      } else {
        draw();
        refreshRemote();
      }
      return;
    }
    if (a === 'refresh') { state.rows = A.localDays(state.days); state.source = 'local'; draw(); return; }
    if (a === 'csv-numbers') { L.download('tuktuk-numbers.csv', A.toCSV(state.rows)); return; }
    if (a === 'csv-trips') { L.download('tuktuk-trips.csv', L.tripsCSV()); return; }
    if (a === 'csv-drivers') { L.download('tuktuk-drivers.csv', L.driversCSV()); return; }
    if (a === 'add-phone') { addPhoneTrip(); return; }
    if (a === 'save-phone') { savePhoneTrip(); return; }
    if (a === 'add-driver') { addDriver(); return; }
    if (a === 'save-driver') { saveDriver(); return; }
  });

  draw();
}
