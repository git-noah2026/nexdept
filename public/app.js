/* NEXDEPT – Schuldenübersicht by Andrerer */
'use strict';
(() => {
  // =============================================================== Hilfsfunktionen
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const uid = () => {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20);
  };
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoDate(new Date());
  const daysUntil = (s) => Math.round((new Date(`${s}T12:00:00`) - new Date(`${today()}T12:00:00`)) / 864e5);
  const fmtDate = (s) => {
    if (!s) return '';
    const [y, m, d] = String(s).slice(0, 10).split('-');
    return `${d}.${m}.${y}`;
  };
  const byText = (f) => (a, b) => String(f(a) || '').localeCompare(String(f(b) || ''), 'de');
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const formData = (form) => {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
    return o;
  };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // Geld wird immer in Cent (ganze Zahlen) gerechnet – so gibt es keine Rundungsfehler
  // wie 0,1 + 0,2 = 0,30000000000000004.
  const EUR = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });
  const money = (cents) => EUR.format((Number(cents) || 0) / 100);
  const toCents = (v) => {
    let s = String(v ?? '').trim().replace(/\s|€/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56 → 1234.56
    if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
    return Math.round(Number(s) * 100);
  };
  const centsInput = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const MAX_CENTS = 100000000 * 100; // 100 Mio. €

  // ---------------------------------------------------------------- Zahlungsart & Stückelung
  // method: 'cash' (bar) | 'digital' | 'other' (divers); intern zusätzlich 'offset' (verrechnet)
  const METHOD = {
    cash: { l: 'Bar', ic: 'cash' },
    digital: { l: 'Digital', ic: 'card' },
    other: { l: 'Divers', ic: 'dots' },
  };
  const methodLabel = (m) => (m === 'offset' ? 'Verrechnet' : METHOD[m]?.l || '');
  // Euro-Scheine und -Münzen in Cent; Stückelung = { "5000": 2, "200": 1 } (Cent → Anzahl)
  const DENOMS = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
  const denomLabel = (c) => (c >= 100 ? `${c / 100} €` : `${c} ct`);
  const cashTotal = (cash) => Object.entries(cash || {}).reduce((a, [c, n]) => a + Number(c) * (Number(n) || 0), 0);
  const cashText = (cash) => DENOMS.filter((c) => cash?.[c] > 0).map((c) => `${cash[c]} × ${denomLabel(c)}`).join(', ');
  const methodText = (x) => [methodLabel(x.method), x.detail, x.method === 'cash' ? cashText(x.cash) : ''].filter(Boolean).join(' · ');

  // ---------------------------------------------------------------- Kontodaten
  const cleanIban = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
  const fmtIban = (s) => cleanIban(s).replace(/(.{4})/g, '$1 ').trim();
  function ibanValid(s) {
    s = cleanIban(s);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
    let m = 0;
    for (const ch of (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))) m = (m * 10 + Number(ch)) % 97;
    return m === 1;
  }
  const accountEmpty = (a) => !a || !(a.holder || a.iban || a.bic || a.bank);
  const accountText = (a, name, extra = []) => [`Kontoinhaber:in: ${a.holder || name}`, a.iban && `IBAN: ${fmtIban(a.iban)}`, a.bic && `BIC: ${a.bic}`, a.bank && `Bank: ${a.bank}`, ...extra].filter(Boolean).join('\n');

  // =============================================================== Icons
  const ICONS = {
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    out: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    in: '<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
    scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkc: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    cash: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    card: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
    dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    bank: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7"/><path d="m12 2 9 5H3z"/>',
    print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  };
  const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

  // =============================================================== Fachliches
  // Eine Schuld: { dir: 'owe' (ich schulde) | 'owed' (mir wird geschuldet), person, amount (Cent),
  //                title, date, due, note, payments: [{ id, date, amount (Cent), note }] }
  const DIR = {
    owe: { short: 'Ich schulde', who: 'Wem schuldest du etwas?', list: 'Wo habe ich Schulden?', ic: 'out' },
    owed: { short: 'Mir wird geschuldet', who: 'Wer schuldet dir etwas?', list: 'Wer hat Schulden bei mir?', ic: 'in' },
  };
  const paidOf = (d) => (d.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const restOf = (d) => Math.max(0, (Number(d.amount) || 0) - paidOf(d));
  const isOpen = (d) => restOf(d) > 0;
  const personKey = (n) => String(n || '').trim().toLocaleLowerCase('de');
  const sentence = (d, cents = restOf(d)) => (d.dir === 'owe'
    ? `Du schuldest <b>${esc(d.person)}</b> <span class="amt">${money(cents)}</span>`
    : `<b>${esc(d.person)}</b> schuldet dir <span class="amt">${money(cents)}</span>`);
  const settledOn = (d) => (d.payments || []).reduce((m, p) => (p.date > m ? p.date : m), '') || d.date || '';

  const dueBadge = (d) => {
    if (!d.due || !isOpen(d)) return '';
    const n = daysUntil(d.due);
    if (n < 0) return `<span class="badge bad">überfällig seit ${fmtDate(d.due)}</span>`;
    if (n === 0) return '<span class="badge warn">heute fällig</span>';
    if (n <= 7) return `<span class="badge warn">fällig in ${n} ${n === 1 ? 'Tag' : 'Tagen'}</span>`;
    return `<span class="badge">fällig ${fmtDate(d.due)}</span>`;
  };
  // Überfällige zuerst, dann nach Fälligkeit, dann die neuesten
  const openOrder = (a, b) => {
    const ka = a.due || '9999-99-99';
    const kb = b.due || '9999-99-99';
    if (ka !== kb) return ka < kb ? -1 : 1;
    return String(b.date || '').localeCompare(String(a.date || ''));
  };

  // =============================================================== Zustand
  const COLS = ['debts', 'settings'];
  const S = {
    authReady: false, session: null, loaded: false, schemaMissing: false, recovery: false,
    db: Object.fromEntries(COLS.map((c) => [c, new Map()])),
    rt: 'off', online: navigator.onLine,
  };
  const UI = { authTab: 'login', authMsg: null, f: { q: '', doneDir: 'all' } };

  const list = (col) => [...S.db[col].values()];
  const get = (col, id) => (id ? S.db[col].get(id) : undefined);
  const debts = () => list('debts');
  const userId = () => S.session?.user?.id;
  const userName = () => {
    const u = S.session?.user;
    return String(u?.user_metadata?.name || '').trim() || String(u?.email || '').split('@')[0] || 'Ich';
  };
  const matches = (d) => {
    const q = personKey(UI.f.q);
    return !q || personKey(`${d.person} ${d.title} ${d.note}`).includes(q);
  };

  // Personen: gleiche Namen (ohne Groß-/Kleinschreibung) gehören zusammen
  function people() {
    const map = new Map();
    for (const d of debts()) {
      const k = personKey(d.person);
      if (!k) continue;
      let p = map.get(k);
      if (!p) { p = { key: k, name: d.person.trim(), owe: 0, owed: 0, open: 0, total: 0, first: '￿' }; map.set(k, p); }
      const r = restOf(d);
      if (d.dir === 'owe') p.owe += r; else p.owed += r;
      if (r > 0) p.open++;
      p.total++;
      // Angezeigt wird die Schreibweise des ersten Eintrags
      if ((d.createdAt || '') < p.first) { p.first = d.createdAt || ''; p.name = d.person.trim(); }
    }
    return [...map.values()].map((p) => ({ ...p, net: p.owed - p.owe }));
  }
  const personSay = (p) => {
    if (p.net > 0) return { c: 'owed', html: `${esc(p.name)} schuldet dir <span class="amt">${money(p.net)}</span>` };
    if (p.net < 0) return { c: 'owe', html: `Du schuldest ${esc(p.name)} <span class="amt">${money(-p.net)}</span>` };
    return { c: '', html: 'Ihr seid quitt.' };
  };

  // =============================================================== Supabase
  const CFG = window.NEXDEPT_CONFIG || {};
  const configured = !!(CFG.supabaseUrl && CFG.supabaseKey);
  const sb = configured && window.supabase
    ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'nexdept-auth' },
    })
    : null;

  const appBase = () => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
  const isNetworkMsg = (m) => /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(String(m || ''));
  const isMissingSchema = (e) => e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || /could not find the (function|table)/i.test(e.message || ''));

  function putRow(row) {
    const m = S.db[row.collection];
    if (!m) return;
    if (row.deleted || !row.data) m.delete(row.id);
    else m.set(row.id, { ...row.data, id: row.id });
  }

  async function loadAll() {
    const fresh = Object.fromEntries(COLS.map((c) => [c, new Map()]));
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('nd_records').select('collection,id,data,deleted')
        .eq('user_id', userId()).eq('deleted', false).order('id').range(from, from + 999);
      if (error) {
        if (isMissingSchema(error)) S.schemaMissing = true;
        throw new Error(isNetworkMsg(error.message) ? 'Keine Verbindung zum Server.' : error.message);
      }
      data.forEach((row) => { if (fresh[row.collection] && row.data) fresh[row.collection].set(row.id, { ...row.data, id: row.id }); });
      if (data.length < 1000) break;
    }
    S.db = fresh;
    S.loaded = true;
  }

  let channel = null;
  function subscribe() {
    unsubscribe();
    const me = userId();
    let wasDown = false;
    channel = sb.channel(`nexdept-${me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nd_records', filter: `user_id=eq.${me}` }, (p) => {
        if (p.new && p.new.collection) { putRow(p.new); scheduleRender(); }
      })
      .subscribe((status) => {
        S.rt = status;
        if (status === 'SUBSCRIBED' && wasDown) loadAll().then(scheduleRender).catch(() => {});
        if (status !== 'SUBSCRIBED') wasDown = true;
        renderConn();
      });
  }
  function unsubscribe() {
    if (channel) { sb.removeChannel(channel); channel = null; }
    S.rt = 'off';
  }

  // Speichern: optimistisch lokal, dann in Supabase (bei Fehler wird zurückgerollt)
  async function save(col, obj) {
    const id = obj.id || uid();
    const prev = S.db[col].get(id);
    const data = { ...obj, id, updatedAt: new Date().toISOString() };
    if (!data.createdAt) data.createdAt = data.updatedAt;
    S.db[col].set(id, data);
    scheduleRender();
    const { error } = await sb.from('nd_records')
      .upsert({ user_id: userId(), collection: col, id, data, deleted: false }, { onConflict: 'user_id,collection,id' });
    if (error) {
      if (prev) S.db[col].set(id, prev); else S.db[col].delete(id);
      scheduleRender();
      throw new Error(isNetworkMsg(error.message) ? 'Keine Verbindung – Änderung nicht gespeichert.' : error.message);
    }
    return data;
  }

  async function remove(col, id) {
    const prev = S.db[col].get(id);
    S.db[col].delete(id);
    scheduleRender();
    const { error } = await sb.from('nd_records').update({ deleted: true, data: null }).match({ user_id: userId(), collection: col, id });
    if (error) {
      if (prev) S.db[col].set(id, prev);
      scheduleRender();
      throw new Error(isNetworkMsg(error.message) ? 'Keine Verbindung – nicht gelöscht.' : error.message);
    }
  }

  // =============================================================== Oberfläche: Bausteine
  function toast(msg, type = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon(type === 'bad' ? 'alert' : 'checkc')}<span>${esc(msg)}</span>`;
    $('#toast-root').append(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, type === 'bad' ? 5200 : 2800);
    setTimeout(() => el.remove(), type === 'bad' ? 5600 : 3200);
  }
  const fail = (e) => toast(e?.message || String(e), 'bad');

  const inp = (name, label, val = '', attrs = '', hint = '') =>
    `<label class="field"><span>${label}</span><input name="${name}" value="${esc(val)}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const area = (name, label, val = '', attrs = '') =>
    `<label class="field"><span>${label}</span><textarea name="${name}" ${attrs}>${esc(val)}</textarea></label>`;
  const moneyInp = (name, label, cents, hint = '') =>
    `<label class="field"><span>${label}</span><div class="money-in"><input name="${name}" value="${esc(centsInput(cents))}" inputmode="decimal" autocomplete="off" placeholder="0,00" required></div>${hint ? `<small>${hint}</small>` : ''}</label>`;

  // Modal mit Formular. onSubmit(form, close) – Fehler werden als Toast gezeigt, Modal bleibt offen.
  function modal({ title, body, size = '', submit = 'Speichern', cancel = 'Abbrechen', danger = false, extra = '', onSubmit, onOpen, onClose }) {
    const root = $('#modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-bg';
    wrap.innerHTML = `<form class="modal ${size}" novalidate>
      <div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="btn ghost icon sm" data-close aria-label="Schließen">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot">${extra ? `<div class="left">${extra}</div>` : ''}${cancel ? `<button type="button" class="btn" data-close>${esc(cancel)}</button>` : ''}
        ${submit ? `<button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submit)}</button>` : ''}</div>
    </form>`;
    const form = $('form', wrap);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      onClose?.();
    };
    const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === wrap) close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    $$('[data-close]', wrap).forEach((b) => b.addEventListener('click', close));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const invalid = $$('[required]', form).find((x) => !String(x.value).trim());
      if (invalid) { invalid.focus(); toast('Bitte fülle alle Pflichtfelder aus.', 'bad'); return; }
      if (!onSubmit) return close();
      const btn = $('button[type="submit"]', form);
      btn.disabled = true;
      try { if ((await onSubmit(form, close)) !== false) close(); } catch (err) { fail(err); } finally { btn.disabled = false; }
    });
    root.append(wrap);
    onOpen?.(form, close);
    const first = $('[autofocus], input:not([type="hidden"]):not([type="radio"]), select, textarea', form);
    if (first && !matchMedia('(max-width: 560px)').matches) first.focus();
    return close;
  }

  const confirmBox = (title, text, { ok = 'Bestätigen', danger = false } = {}) => new Promise((resolve) => {
    let yes = false;
    modal({ title, size: 'sm', submit: ok, danger, body: `<p>${text}</p>`, onSubmit: () => { yes = true; }, onClose: () => resolve(yes) });
  });

  const empty = (ic, title, text, action = '') =>
    `<div class="empty"><div class="ic">${icon(ic)}</div><b>${esc(title)}</b><p>${text}</p>${action}</div>`;
  const pageHead = (title, sub = '', actions = '') => `<div class="page-head"><div class="titles"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
  const copyText = async (t, msg = 'Kopiert.') => {
    try { await navigator.clipboard.writeText(t); toast(msg); } catch { window.prompt('Zum Kopieren:', t); }
  };

  // ---------------------------------------------------------------- Formular-Bausteine: Zahlungsart & Stückelung
  const methodSeg = (val, label = 'Wie?') => `<div class="field"><span>${label}</span><div class="seg" role="radiogroup" aria-label="${esc(label)}">${Object.entries(METHOD).map(([k, m]) =>
    `<input type="radio" name="method" id="m-${k}" value="${k}"${val === k ? ' checked' : ''}><label for="m-${k}">${icon(m.ic)} ${m.l}</label>`).join('')}</div></div>`;

  const cashWidget = (cash = {}) => `<div class="cash">
      <div class="cash-head"><b>Stückelung</b><small>optional – Anzahl je Schein / Münze</small></div>
      <div class="cash-grid">${DENOMS.map((c) => `<label class="${c >= 500 ? 'note' : 'coin'}"><span>${denomLabel(c)}</span><input type="number" name="c_${c}" min="0" step="1" inputmode="numeric" value="${cash[c] || ''}" placeholder="0" aria-label="Anzahl ${denomLabel(c)}"></label>`).join('')}</div>
      <div class="cash-sum">Summe: <b data-cash-sum>${money(cashTotal(cash))}</b></div>
    </div>`;

  const methodFields = (method = '', cash = {}, detail = '') => `
    <div data-show="cash"${method === 'cash' ? '' : ' hidden'}>${cashWidget(cash || {})}</div>
    <div data-show="digital"${method === 'digital' ? '' : ' hidden'}>${inp('detail_digital', 'Wie genau?', method === 'digital' ? detail : '', 'maxlength="120" placeholder="z. B. Überweisung, PayPal, Revolut (optional)"')}</div>
    <div data-show="other"${method === 'other' ? '' : ' hidden'}>${inp('detail_other', 'Beschreibung', method === 'other' ? detail : '', 'maxlength="200" placeholder="z. B. teils bar, teils Gutschein (optional)"')}</div>`;

  const cashCounts = (form, strict = false) => {
    const o = {};
    for (const c of DENOMS) {
      const raw = String(form.elements[`c_${c}`]?.value ?? '').trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 100000) { if (strict) throw new Error(`Ungültige Anzahl bei ${denomLabel(c)}.`); continue; }
      if (n) o[c] = n;
    }
    return o;
  };

  // Zeigt je nach Zahlungsart die passenden Felder; die Stückelung füllt den Betrag automatisch aus.
  function bindMethod(form) {
    const sync = () => {
      const m = form.elements.method?.value || '';
      $$('[data-show]', form).forEach((el) => { el.hidden = el.dataset.show !== m; });
    };
    form.addEventListener('change', (e) => { if (e.target.name === 'method') sync(); });
    form.addEventListener('input', (e) => {
      if (!/^c_\d+$/.test(e.target.name)) return;
      const t = cashTotal(cashCounts(form));
      $('[data-cash-sum]', form).textContent = money(t);
      if (t > 0) form.elements.amount.value = centsInput(t);
    });
  }

  // Liest Zahlungsart, Stückelung und Detail – die Stückelung muss genau den Betrag ergeben.
  function readMethod(form, v, amount) {
    const method = METHOD[v.method] ? v.method : '';
    const out = { method, cash: null, detail: '' };
    if (method === 'cash') {
      const cash = cashCounts(form, true);
      const t = cashTotal(cash);
      if (t && t !== amount) throw new Error(`Die Stückelung ergibt ${money(t)}, der Betrag ist aber ${money(amount)}.`);
      out.cash = t ? cash : null;
    }
    if (method === 'digital') out.detail = v.detail_digital || '';
    if (method === 'other') out.detail = v.detail_other || '';
    return out;
  }

  // ---------------------------------------------------------------- Kontodaten speichern (Sammlung settings)
  // Je Person ein Dokument „acct_…“ (ID aus dem Namen berechnet), eigene Kontodaten unter „myaccount“.
  const hash32 = (s, h) => { for (const ch of s) { h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
  const accountId = (key) => `acct_${hash32(key, 2166136261)}${hash32(key, 33554467)}`;
  const accountOf = (key) => (key ? get('settings', accountId(key)) : undefined);
  const myAccount = () => get('settings', 'myaccount') || {};

  const accountFields = (a = {}) => `${inp('acc_holder', 'Kontoinhaber:in', a.holder, 'maxlength="80" autocomplete="off" placeholder="Name wie auf dem Konto"')}
    ${inp('acc_iban', 'IBAN', a.iban ? fmtIban(a.iban) : '', 'maxlength="42" autocomplete="off" spellcheck="false" placeholder="AT12 3456 7890 1234 5678" class="mono"')}
    <div class="cols">${inp('acc_bic', 'BIC', a.bic, 'maxlength="11" autocomplete="off" spellcheck="false" placeholder="optional" class="mono"')}${inp('acc_bank', 'Bank', a.bank, 'maxlength="80" placeholder="optional"')}</div>`;

  function readAccount(v) {
    const a = {
      holder: String(v.acc_holder || '').slice(0, 80),
      iban: cleanIban(v.acc_iban),
      bic: String(v.acc_bic || '').replace(/\s+/g, '').toUpperCase(),
      bank: String(v.acc_bank || '').slice(0, 80),
    };
    if (a.iban && !ibanValid(a.iban)) throw new Error('Die IBAN ist ungültig – bitte prüfen (die Prüfziffer stimmt nicht).');
    if (a.bic && !/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(a.bic)) throw new Error('Der BIC ist ungültig (8 oder 11 Zeichen, z. B. BKAUATWW).');
    return a;
  }

  async function saveAccount(key, name, a) {
    const prev = accountOf(key);
    if (prev && accountEmpty(a)) { await remove('settings', prev.id); return; }
    if (accountEmpty(a)) return;
    if (prev && ['holder', 'iban', 'bic', 'bank'].every((k) => (prev[k] || '') === (a[k] || '')) && prev.name === name) return;
    await save('settings', { ...(prev || {}), id: accountId(key), kind: 'account', key, name, ...a });
  }

  const accountBlock = (a) => `<dl class="kv">${a.holder ? `<dt>Inhaber:in</dt><dd>${esc(a.holder)}</dd>` : ''}${a.iban ? `<dt>IBAN</dt><dd class="mono">${esc(fmtIban(a.iban))}</dd>` : ''}${a.bic ? `<dt>BIC</dt><dd class="mono">${esc(a.bic)}</dd>` : ''}${a.bank ? `<dt>Bank</dt><dd>${esc(a.bank)}</dd>` : ''}</dl>`;

  // =============================================================== Rendern
  let renderQueued = false;
  const scheduleRender = () => {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  };

  function render() {
    const app = $('#app');
    const a = document.activeElement;
    const keep = a && app.contains(a) ? a.dataset.keep : null;
    const selStart = keep && 'selectionStart' in a ? a.selectionStart : null;
    app.innerHTML = view();
    if (keep) {
      const el = $(`[data-keep="${keep}"]`, app);
      if (el) { el.focus(); try { if (selStart != null) el.setSelectionRange(selStart, selStart); } catch { /* */ } }
    }
  }

  function view() {
    if (!configured || !sb) return viewMessage('Supabase ist nicht verbunden', 'In <code>public/config.js</code> fehlen Project URL und Publishable Key.');
    if (!S.authReady) return bootScreen('Anmeldung wird geprüft …');
    if (!S.session) return viewAuth();
    if (S.recovery) return viewRecovery();
    if (S.schemaMissing) return viewSetup();
    if (!S.loaded) return bootScreen('Daten werden geladen …');
    return viewShell();
  }

  const bootScreen = (t) => `<div class="boot"><img src="icon.svg" alt="" width="56" height="56"><span>${esc(t)}</span></div>`;
  const viewMessage = (title, text) => `<div class="auth-panel" style="min-height:100vh"><div class="auth-box"><img src="icon.svg" width="48" height="48" alt="" style="border-radius:12px;margin-bottom:18px"><h2>${esc(title)}</h2><p class="muted">${text}</p></div></div>`;

  function viewSetup() {
    return `<div class="auth-panel" style="min-height:100vh"><div class="auth-box" style="max-width:560px">
      <img src="icon.svg" width="48" height="48" alt="" style="border-radius:12px;margin-bottom:18px">
      <h2>Datenbank wird noch eingerichtet</h2>
      <p class="muted">Die Anmeldung hat geklappt – aber im Supabase-Projekt fehlt noch die NEXDEPT-Tabelle.</p>
      <div class="alert" style="margin-bottom:16px">${icon('info')}<p>Auf GitHub unter <b>Actions → „Supabase-Datenbank“ → Run workflow</b> starten
      (braucht das Secret <code>SUPABASE_ACCESS_TOKEN</code>) – oder den Inhalt von
      <code>supabase/migrations/…_nexdept_init.sql</code> einmal im Supabase SQL-Editor ausführen.</p></div>
      <div class="row"><button class="btn primary" data-act="retry">${icon('undo')} Erneut prüfen</button><button class="btn ghost" data-act="logout">Abmelden</button></div>
    </div></div>`;
  }

  // ---------------------------------------------------------------- Anmeldung
  function authArt() {
    return `<div class="auth-art">
      <img src="logo-dark.svg" alt="NEXDEPT by Andrerer">
      <div class="claim">
        <h1>Wer schuldet wem? <em>Auf einen Blick.</em></h1>
        <p>NEXDEPT ist die Schuldenübersicht der NEX-Familie – für alles, was du verliehen oder dir ausgeborgt hast.</p>
        <ul>
          <li>${icon('out')} Wo habe ich Schulden – und wie viel ist noch offen?</li>
          <li>${icon('in')} Wer hat Schulden bei mir – und seit wann?</li>
          <li>${icon('coins')} Teilzahlungen erfassen, Rest wird automatisch berechnet</li>
          <li>${icon('users')} Je Person der Saldo: wer muss wem wie viel zahlen</li>
        </ul>
      </div>
      <div class="fine">Ein Andrerer-Konto für alle NEX-Apps. Deine Einträge sieht nur du.</div>
    </div>`;
  }

  function viewAuth() {
    const t = UI.authTab;
    const msg = UI.authMsg ? `<div class="alert ${UI.authMsg.type || ''} err">${icon(UI.authMsg.type === 'bad' ? 'alert' : 'info')}<p>${esc(UI.authMsg.text)}</p></div>` : '';
    let box;
    if (t === 'forgot') {
      box = `<h2>Passwort vergessen</h2><p>Wir schicken dir einen Link zum Zurücksetzen.</p>${msg}
        <form class="form" data-form="forgot">${inp('email', 'E-Mail', '', 'type="email" autocomplete="email" required')}
        <button class="btn primary lg block">Link senden</button></form>
        <div class="switch"><a href="#" data-act="auth-tab" data-tab="login">Zurück zur Anmeldung</a></div>`;
    } else {
      box = `<h2>${t === 'login' ? 'Willkommen zurück' : 'Konto erstellen'}</h2>
        <p>${t === 'login' ? 'Melde dich mit deinem Andrerer-Konto an.' : 'In unter einer Minute startklar – kostenlos.'}</p>
        <div class="tabs2"><button type="button" class="${t === 'login' ? 'on' : ''}" data-act="auth-tab" data-tab="login">Anmelden</button><button type="button" class="${t === 'register' ? 'on' : ''}" data-act="auth-tab" data-tab="register">Registrieren</button></div>
        ${msg}
        <form class="form" data-form="${t}">
          ${t === 'register' ? inp('name', 'Dein Name', '', 'autocomplete="name" required') : ''}
          ${inp('email', 'E-Mail', '', 'type="email" autocomplete="email" required')}
          ${inp('password', 'Passwort', '', `type="password" autocomplete="${t === 'login' ? 'current-password' : 'new-password'}" required ${t === 'register' ? 'minlength="8"' : ''}`, t === 'register' ? 'Mindestens 8 Zeichen.' : '')}
          <button class="btn primary lg block">${t === 'login' ? 'Anmelden' : 'Konto erstellen'}</button>
        </form>
        ${t === 'login' ? '<div class="switch"><a href="#" data-act="auth-tab" data-tab="forgot">Passwort vergessen?</a></div>' : '<div class="switch"><small>Du hast schon ein Konto bei NEXCOUNT, NEXLOGISTIC oder NEXpay? Dann einfach anmelden.</small></div>'}`;
    }
    return `<div class="auth">${authArt()}<div class="auth-panel"><div class="auth-box"><img class="logo-m" src="logo.svg" alt="NEXDEPT">${box}</div></div></div>`;
  }

  function viewRecovery() {
    return `<div class="auth">${authArt()}<div class="auth-panel"><div class="auth-box">
      <img class="logo-m" src="logo.svg" alt="NEXDEPT"><h2>Neues Passwort</h2><p>Lege ein neues Passwort für dein Konto fest.</p>
      <form class="form" data-form="recovery">${inp('password', 'Neues Passwort', '', 'type="password" autocomplete="new-password" minlength="8" required', 'Mindestens 8 Zeichen.')}
      <button class="btn primary lg block">Passwort speichern</button></form></div></div></div>`;
  }

  const authError = (m) => {
    m = String(m || '');
    if (/invalid login credentials/i.test(m)) return 'E-Mail oder Passwort ist falsch.';
    if (/email not confirmed/i.test(m)) return 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in der Bestätigungsmail).';
    if (/already registered|already been registered/i.test(m)) return 'Diese E-Mail ist bereits registriert – melde dich einfach an (auch Konten anderer NEX-Apps funktionieren).';
    if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche – bitte warte kurz und versuche es dann erneut.';
    if (/password.*(at least|short|weak)/i.test(m)) return 'Das Passwort ist zu kurz oder zu schwach (mindestens 8 Zeichen).';
    if (isNetworkMsg(m)) return 'Keine Verbindung zum Server.';
    return m;
  };

  // ---------------------------------------------------------------- App-Rahmen
  const route = () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    return { name: parts[0] || 'home', id: parts[1] };
  };

  const connHtml = () => {
    if (!S.online) return '<span class="dot off" title="Offline"></span>';
    if (S.rt === 'SUBSCRIBED') return '<span class="dot" title="Live verbunden"></span>';
    return '<span class="dot wait" title="Verbinde …"></span>';
  };
  const renderConn = () => { const el = $('#conn'); if (el) el.innerHTML = connHtml(); };

  function viewShell() {
    const r = route();
    const active = r.name === 'person' ? 'people' : r.name;
    const open = debts().filter(isOpen).length;
    const tabs = [['home', 'Übersicht', 'home', open], ['people', 'Personen', 'users'], ['done', 'Erledigt', 'archive']];
    const V = { home: viewHome, people: viewPeople, person: viewPerson, done: viewDone, account: viewAccount };
    const body = V[r.name] ? V[r.name](r) : empty('alert', 'Seite nicht gefunden', 'Diese Seite gibt es nicht.', '<a class="btn" href="#/">Zur Übersicht</a>');
    return `<header class="head"><div class="in">
        <a class="brand" href="#/"><img src="logo-dark.svg" alt="NEXDEPT by Andrerer"></a>
        <nav class="tabs">${tabs.map(([k, l, ic, n]) => `<a href="#/${k === 'home' ? '' : k}" class="${active === k ? 'on' : ''}">${icon(ic)}<span>${l}</span>${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</nav>
        <a class="me" href="#/account" title="Mein Konto"><span id="conn">${connHtml()}</span><span class="nm">${esc(userName())}</span><span class="avatar">${esc(initials(userName()))}</span></a>
      </div></header>
      <main class="content">${body}</main>
      <button class="fab" data-act="new" aria-label="Neue Schuld erfassen">${icon('plus')}</button>`;
  }

  // ---------------------------------------------------------------- Bausteine Schulden
  function debtRow(d, { showDir = false } = {}) {
    const r = restOf(d);
    const paid = paidOf(d);
    const pct = d.amount ? Math.min(100, Math.round((paid / d.amount) * 100)) : 0;
    const what = [d.title, methodLabel(d.method), fmtDate(d.date)].filter(Boolean).join(' · ');
    const badges = [
      showDir ? `<span class="badge ${d.dir}">${DIR[d.dir].short}</span>` : '',
      dueBadge(d),
      r > 0 && paid > 0 ? `<span class="badge">${money(paid)} bezahlt</span>` : '',
    ].filter(Boolean).join('');
    return `<button type="button" class="debt" data-act="open" data-id="${esc(d.id)}">
      <span class="avatar ${d.dir}">${esc(initials(d.person))}</span>
      <span class="grow"><span class="who" style="display:block">${esc(d.person)}</span>
        ${what ? `<span class="what" style="display:block">${esc(what)}</span>` : ''}
        ${badges ? `<span class="meta">${badges}</span>` : ''}</span>
      <span class="end">${r > 0
        ? `<span class="amt c-${d.dir}">${money(r)}</span>${paid > 0 ? `<small>von ${money(d.amount)}</small><span class="bar c-${d.dir}"><i style="width:${pct}%"></i></span>` : ''}`
        : `<span class="amt" style="color:var(--muted)">${money(d.amount)}</span><small>beglichen ${fmtDate(settledOn(d))}</small>`}</span>
    </button>`;
  }

  function debtColumn(dir, items, { person = '' } = {}) {
    const total = items.reduce((a, d) => a + restOf(d), 0);
    const title = person ? (dir === 'owe' ? `Du schuldest ${esc(person)}` : `${esc(person)} schuldet dir`) : DIR[dir].list;
    const newBtn = `<button class="btn sm" data-act="new" data-dir="${dir}"${person ? ` data-person="${esc(person)}"` : ''}>${icon('plus')} Neu</button>`;
    const none = UI.f.q
      ? empty('search', 'Nichts gefunden', 'Keine offenen Einträge passen zur Suche.')
      : person
        ? empty('smile', 'Nichts offen', dir === 'owe' ? `Du schuldest ${esc(person)} nichts.` : `${esc(person)} schuldet dir nichts.`)
        : dir === 'owe'
          ? empty('smile', 'Keine Schulden', 'Du schuldest niemandem etwas. Schön!')
          : empty('smile', 'Niemand schuldet dir etwas', 'Hast du jemandem Geld geborgt? Dann trag es hier ein.');
    return `<section class="card">
      <div class="card-head"><h2><span class="avatar ${dir}" style="width:28px;height:28px">${icon(DIR[dir].ic)}</span>${title}</h2>
        ${items.length ? `<span class="amt total c-${dir}">${money(total)}</span>` : ''}${newBtn}</div>
      ${items.length ? `<div class="debts">${items.map((d) => debtRow(d)).join('')}</div>` : none}
    </section>`;
  }

  const sumCard = (cls, ic, label, value, sub) =>
    `<div class="sum ${cls}"><div class="label"><span class="ic">${icon(ic)}</span>${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const nEntries = (n, extra = '') => `${n} ${n === 1 ? 'offener Eintrag' : 'offene Einträge'}${extra}`;

  function netSub(net) {
    if (net > 0) return 'Unterm Strich bekommst du Geld zurück.';
    if (net < 0) return 'Unterm Strich musst du noch zahlen.';
    return 'Ausgeglichen.';
  }

  const searchBox = (ph = 'Person oder Zweck suchen …') =>
    `<div class="search">${icon('search')}<input type="search" data-filter="q" data-keep="q" value="${esc(UI.f.q)}" placeholder="${esc(ph)}"></div>`;

  // ---------------------------------------------------------------- Übersicht
  function viewHome() {
    const open = debts().filter(isOpen);
    const owe = open.filter((d) => d.dir === 'owe');
    const owed = open.filter((d) => d.dir === 'owed');
    const sOwe = owe.reduce((a, d) => a + restOf(d), 0);
    const sOwed = owed.reduce((a, d) => a + restOf(d), 0);
    const net = sOwed - sOwe;
    const over = (arr) => arr.filter((d) => d.due && daysUntil(d.due) < 0).length;
    const overTxt = (n) => (n ? ` · <b>${n} überfällig</b>` : '');
    const first = userName().split(' ')[0];

    if (!debts().length) {
      return `${pageHead(`Hallo ${esc(first)}!`, 'Hier siehst du gleich, wem du etwas schuldest – und wer dir etwas schuldet.')}
        <div class="quick">${quickBtns()}</div>
        <div class="card">${empty('scale', 'Noch keine Einträge', 'Trag deine erste Schuld ein – das dauert nur ein paar Sekunden: Person, Betrag, fertig.',
    `<div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn" data-act="new" data-dir="owe">${icon('out')} Ich schulde jemandem</button><button class="btn" data-act="new" data-dir="owed">${icon('in')} Jemand schuldet mir</button></div>`)}</div>`;
    }

    const fOwe = owe.filter(matches).sort(openOrder);
    const fOwed = owed.filter(matches).sort(openOrder);
    return `${pageHead('Übersicht', `Stand ${fmtDate(today())}`, searchBox())}
      <div class="sums">
        ${sumCard('owe', 'out', 'Ich schulde', money(sOwe), nEntries(owe.length, overTxt(over(owe))))}
        ${sumCard('owed', 'in', 'Mir wird geschuldet', money(sOwed), nEntries(owed.length, overTxt(over(owed))))}
        ${sumCard('net', 'scale', net > 0 ? 'Bilanz: du bekommst' : net < 0 ? 'Bilanz: du zahlst' : 'Bilanz', money(Math.abs(net)), netSub(net))}
      </div>
      <div class="quick">${quickBtns()}</div>
      <div class="grid g2">${debtColumn('owe', fOwe)}${debtColumn('owed', fOwed)}</div>`;
  }

  const quickBtns = () => `
    <button type="button" class="owe" data-act="new" data-dir="owe"><span class="ic">${icon('out')}</span><span><b>Ich schulde jemandem</b><small>Geld geborgt, Rechnung offen, vorgestreckt bekommen …</small></span></button>
    <button type="button" class="owed" data-act="new" data-dir="owed"><span class="ic">${icon('in')}</span><span><b>Jemand schuldet mir</b><small>Geld verliehen, etwas ausgelegt …</small></span></button>`;

  // ---------------------------------------------------------------- Personen
  function viewPeople() {
    const q = personKey(UI.f.q);
    const ps = people().filter((p) => !q || p.key.includes(q))
      .sort((a, b) => (b.open > 0) - (a.open > 0) || Math.abs(b.net) - Math.abs(a.net) || byText((p) => p.name)(a, b));
    const body = ps.length
      ? `<div class="people">${ps.map((p) => {
        const s = personSay(p);
        const cls = p.net > 0 ? 'owed' : p.net < 0 ? 'owe' : 'even';
        return `<a class="card person" href="#/person/${encodeURIComponent(p.key)}" style="text-decoration:none">
          <div class="top"><span class="avatar ${cls}">${esc(initials(p.name))}</span><div class="grow"><b>${esc(p.name)}</b><small>${p.open ? `${p.open} offen` : 'nichts offen'} · ${p.total} ${p.total === 1 ? 'Eintrag' : 'Einträge'}</small></div></div>
          <div class="say ${s.c}">${s.html}</div>
          ${p.owe && p.owed ? `<div class="split"><span>Du schuldest: <b class="c-owe">${money(p.owe)}</b></span><span>Schuldet dir: <b class="c-owed">${money(p.owed)}</b></span></div>` : ''}
        </a>`;
      }).join('')}</div>`
      : `<div class="card">${UI.f.q ? empty('search', 'Niemand gefunden', 'Keine Person passt zur Suche.') : empty('users', 'Noch keine Personen', 'Sobald du eine Schuld einträgst, erscheint die Person hier – mit dem Saldo, wer wem wie viel schuldet.')}</div>`;
    return `${pageHead('Personen', 'Je Person verrechnet: Wer muss wem unterm Strich wie viel zahlen?', searchBox('Person suchen …'))}${body}`;
  }

  function viewPerson(r) {
    const key = personKey(r.id);
    const p = people().find((x) => x.key === key);
    if (!p) return empty('users', 'Person nicht gefunden', 'Für diese Person gibt es keine Einträge (mehr).', '<a class="btn" href="#/people">Zu den Personen</a>');
    const all = debts().filter((d) => personKey(d.person) === key);
    const open = all.filter(isOpen);
    const done = all.filter((d) => !isOpen(d)).sort((a, b) => settledOn(b).localeCompare(settledOn(a)));
    const s = personSay(p);
    const cls = p.net > 0 ? 'owed' : p.net < 0 ? 'owe' : 'even';
    return `<div style="margin-bottom:10px"><a href="#/people" class="btn ghost sm">${icon('left')} Personen</a></div>
      <div class="page-head"><div class="titles row" style="gap:14px"><span class="avatar ${cls}" style="width:48px;height:48px;font-size:17px">${esc(initials(p.name))}</span>
        <div><h1>${esc(p.name)}</h1><p class="${s.c ? `c-${s.c}` : ''}" style="font-size:15px">${s.html}</p></div></div>
        ${p.open && p.owe && p.owed ? `<div class="actions"><button class="btn" data-act="settle-person" data-key="${esc(key)}">${icon('scale')} Gegenseitig verrechnen</button></div>` : ''}
      </div>
      <div class="grid g2">
        ${debtColumn('owe', open.filter((d) => d.dir === 'owe').sort(openOrder), { person: p.name })}
        ${debtColumn('owed', open.filter((d) => d.dir === 'owed').sort(openOrder), { person: p.name })}
      </div>
      ${accountCard(key, p.name)}
      ${done.length ? `<section class="card" style="margin-top:16px"><div class="card-head"><h2>Erledigt mit ${esc(p.name)}</h2><small class="muted">${done.length}</small></div>
        <div class="debts">${done.map((d) => debtRow(d, { showDir: true })).join('')}</div></section>` : ''}`;
  }

  function accountCard(key, name) {
    const a = accountOf(key) || {};
    const has = !accountEmpty(a);
    const actions = `${has && a.iban ? `<button class="btn sm" data-act="copy" data-text="${esc(accountText(a, name))}">${icon('copy')} Kopieren</button>` : ''}
      <button class="btn sm" data-act="acct-edit" data-key="${esc(key)}" data-name="${esc(name)}">${icon(has ? 'edit' : 'plus')} ${has ? 'Bearbeiten' : 'Eintragen'}</button>`;
    return `<section class="card" style="margin-top:16px"><div class="card-head"><h2>${icon('bank')} Kontodaten von ${esc(name)}</h2>${actions}</div>
      <div class="card-body">${has ? accountBlock(a) : '<p class="muted" style="margin:0">Noch keine Kontodaten hinterlegt – z. B. die IBAN, um Geld zu überweisen.</p>'}</div></section>`;
  }

  function accountForm(key, name) {
    modal({
      title: `Kontodaten von ${name}`,
      size: 'sm',
      body: `<div class="form">${accountFields(accountOf(key) || {})}<small class="muted">Alle Felder leeren, um die Kontodaten zu löschen.</small></div>`,
      onSubmit: async (form) => {
        await saveAccount(key, name, readAccount(formData(form)));
        toast('Kontodaten gespeichert.');
      },
    });
  }

  // ---------------------------------------------------------------- Erledigt
  function viewDone() {
    const k = UI.f.doneDir;
    const all = debts().filter((d) => !isOpen(d));
    const items = all.filter((d) => (k === 'all' || d.dir === k) && matches(d)).sort((a, b) => settledOn(b).localeCompare(settledOn(a)));
    const chip = (v, l) => `<button class="chip ${k === v ? 'on' : ''}" data-act="done-dir" data-k="${v}">${l}</button>`;
    return `${pageHead('Erledigt', 'Beglichene Schulden – zum Nachschauen. Tippe auf einen Eintrag, um eine Zahlung zurückzunehmen.')}
      <div class="toolbar">${searchBox()}<div class="chips">${chip('all', 'Alle')}${chip('owe', 'Ich habe bezahlt')}${chip('owed', 'Mir wurde bezahlt')}</div></div>
      <div class="card">${items.length ? `<div class="debts">${items.map((d) => debtRow(d, { showDir: true })).join('')}</div>`
    : empty('archive', all.length ? 'Nichts gefunden' : 'Noch nichts erledigt', all.length ? 'Kein erledigter Eintrag passt zum Filter.' : 'Sobald eine Schuld vollständig bezahlt ist, landet sie hier.')}</div>`;
  }

  // ---------------------------------------------------------------- Konto
  function viewAccount() {
    let theme = 'system';
    try { theme = localStorage.getItem('nd-theme') || 'system'; } catch { /* privat */ }
    return `${pageHead('Mein Konto', 'Dein Andrerer-Konto gilt für alle NEX-Apps. Deine Schuldenliste sieht nur du.', `<button class="btn" data-act="logout">${icon('logout')} Abmelden</button>`)}
      <div class="grid g2" style="max-width:960px">
        <div class="card"><div class="card-head"><h2>Profil</h2></div><div class="card-body">
          <form class="form" data-form="profile">${inp('name', 'Name', userName(), 'required maxlength="80"')}<div><button class="btn primary">Speichern</button></div></form></div></div>
        <div class="card"><div class="card-head"><h2>Darstellung</h2></div><div class="card-body">
          <div class="chips">${[['system', 'Wie System'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button class="chip ${theme === k ? 'on' : ''}" data-act="theme" data-k="${k}">${l}</button>`).join('')}</div></div></div>
        <div class="card"><div class="card-head"><h2>E-Mail-Adresse</h2></div><div class="card-body">
          <form class="form" data-form="email">${inp('email', 'E-Mail', S.session.user.email, 'type="email" required')}<small class="muted">Du bekommst einen Bestätigungslink an die neue Adresse.</small><div><button class="btn">Ändern</button></div></form></div></div>
        <div class="card"><div class="card-head"><h2>Passwort</h2></div><div class="card-body">
          <form class="form" data-form="password">${inp('current', 'Aktuelles Passwort', '', 'type="password" autocomplete="current-password" required')}${inp('password', 'Neues Passwort', '', 'type="password" autocomplete="new-password" minlength="8" required', 'Mindestens 8 Zeichen.')}<div><button class="btn">Passwort ändern</button></div></form></div></div>
        <div class="card"><div class="card-head"><h2>Meine Kontodaten</h2></div><div class="card-body">
          <form class="form" data-form="myaccount"><small class="muted">Damit dir Leute Geld zurücküberweisen können – in der Detailansicht mit einem Klick kopierbar.</small>
          ${accountFields(myAccount())}<div><button class="btn primary">Speichern</button></div></form></div></div>
        <div class="card"><div class="card-head"><h2>Daten</h2></div><div class="card-body">
          <p class="muted">Alle Einträge mit Zahlungen als CSV-Datei (für Excel).</p>
          <div class="row wrap"><button class="btn" data-act="csv">${icon('download')} CSV exportieren</button><button class="btn" data-act="logout-all">Auf allen Geräten abmelden</button></div></div></div>
      </div>`;
  }

  // =============================================================== Formulare (Modals)
  function personOptions() {
    return `<datalist id="nd-people">${people().sort(byText((p) => p.name)).map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>`;
  }

  function debtForm(existing = null, preset = {}) {
    const d = existing || { dir: preset.dir || '', person: preset.person || '', date: today(), payments: [] };
    const paid = paidOf(d);
    const hasMore = !!(existing && (existing.due || existing.note || existing.date !== today()));
    const acc = accountOf(personKey(d.person)) || {};
    const radio = (v, l) => `<input type="radio" name="dir" id="dir-${v}" value="${v}"${d.dir === v ? ' checked' : ''}><label for="dir-${v}">${icon(DIR[v].ic)} ${l}</label>`;
    modal({
      title: existing ? 'Eintrag bearbeiten' : 'Neue Schuld',
      submit: existing ? 'Speichern' : 'Eintragen',
      body: `<div class="form">
        <div class="dir" role="radiogroup" aria-label="Richtung">${radio('owe', 'Ich schulde')}${radio('owed', 'Mir wird geschuldet')}</div>
        <label class="field"><span data-who>${d.dir ? DIR[d.dir].who : 'Wer?'}</span><input name="person" value="${esc(d.person)}" list="nd-people" required maxlength="80" autocomplete="off" placeholder="Name"${d.dir && !d.person ? ' autofocus' : ''}></label>
        ${personOptions()}
        ${moneyInp('amount', 'Betrag', d.amount, paid ? `Davon schon bezahlt: ${money(paid)}` : '')}
        ${methodSeg(d.method || '', 'Bar, digital oder divers?')}
        ${methodFields(d.method, d.cash, d.detail)}
        ${inp('title', 'Wofür?', d.title, 'maxlength="120" placeholder="z. B. Pizza, Konzertkarten, Miete März"')}
        <details class="more"${hasMore ? ' open' : ''}><summary>${icon('down')} Datum, Fälligkeit &amp; Notiz</summary><div>
          <div class="cols">${inp('date', 'Datum', d.date || today(), 'type="date"')}${inp('due', 'Zurückzahlen bis', d.due, 'type="date"', 'optional')}</div>
          ${area('note', 'Notiz', d.note, 'maxlength="1000" rows="2" placeholder="optional"')}
        </div></details>
        <details class="more" data-acc><summary>${icon('bank')} Kontodaten von <span data-pname>${esc(d.person || 'der Person')}</span><small class="muted" data-acc-state>${accountEmpty(acc) ? '' : ' · gespeichert'}</small></summary><div>
          <small class="muted">Wird bei der Person gespeichert und gilt für alle Einträge mit ihr.</small>
          ${accountFields(acc)}
        </div></details>
      </div>`,
      onOpen: (form) => {
        bindMethod(form);
        form.addEventListener('change', (e) => {
          if (e.target.name === 'dir') {
            $('[data-who]', form).textContent = DIR[e.target.value].who;
            if (!form.elements.person.value) form.elements.person.focus();
          }
          if (e.target.name === 'person') {
            const name = e.target.value.trim();
            $('[data-pname]', form).textContent = name || 'der Person';
            // Gespeicherte Kontodaten der Person übernehmen, solange nichts eingetragen ist
            const fields = ['acc_holder', 'acc_iban', 'acc_bic', 'acc_bank'].map((n) => form.elements[n]);
            const a = accountOf(personKey(name));
            if (fields.every((f) => !f.value.trim())) {
              fields[0].value = a?.holder || '';
              fields[1].value = a?.iban ? fmtIban(a.iban) : '';
              fields[2].value = a?.bic || '';
              fields[3].value = a?.bank || '';
            }
            $('[data-acc-state]', form).textContent = accountEmpty(a) ? '' : ' · gespeichert';
          }
        });
      },
      onSubmit: async (form) => {
        const v = formData(form);
        if (!DIR[v.dir]) throw new Error('Bitte wähle oben: „Ich schulde“ oder „Mir wird geschuldet“.');
        const amount = toCents(v.amount);
        if (!Number.isFinite(amount) || amount <= 0) throw new Error('Bitte gib einen gültigen Betrag an, z. B. 25 oder 12,50.');
        if (amount > MAX_CENTS) throw new Error('Der Betrag ist zu hoch.');
        if (amount < paid) throw new Error(`Der Betrag kann nicht kleiner sein als das bereits Bezahlte (${money(paid)}).`);
        if (v.due && v.date && v.due < v.date) throw new Error('„Zurückzahlen bis“ liegt vor dem Datum.');
        const m = readMethod(form, v, amount);
        let account;
        try { account = readAccount(v); } catch (err) { $('[data-acc]', form).open = true; throw err; }
        // Gleiche Person, andere Schreibweise („anna huber“) → bekannte Schreibweise übernehmen
        const typed = v.person.replace(/\s+/g, ' ');
        const known = people().find((p) => p.key === personKey(typed));
        const keepTyped = existing && personKey(existing.person) === personKey(typed); // bewusst umbenannt
        const person = known && !keepTyped ? known.name : typed;
        const data = {
          ...(existing || {}), dir: v.dir, person, amount, title: v.title, method: m.method, cash: m.cash, detail: m.detail,
          date: v.date || today(), due: v.due || '', note: v.note, payments: existing?.payments || [],
        };
        await save('debts', data);
        await saveAccount(personKey(person), person, account);
        toast(existing ? 'Gespeichert.' : `Eingetragen: ${v.dir === 'owe' ? `Du schuldest ${data.person}` : `${data.person} schuldet dir`} ${money(amount)}.`);
      },
    });
  }

  function paymentForm(d) {
    const rest = restOf(d);
    const method = d.method && d.method !== 'offset' ? d.method : '';
    modal({
      title: d.dir === 'owe' ? `Zahlung an ${d.person}` : `Zahlung von ${d.person}`,
      submit: 'Zahlung erfassen',
      body: `<div class="form">
        <p class="muted" style="margin:0">Noch offen: <b class="c-${d.dir}">${money(rest)}</b></p>
        ${moneyInp('amount', 'Betrag', rest, 'Für eine Teilzahlung einfach den Betrag ändern.')}
        ${methodSeg(method, 'Bar, digital oder divers?')}
        ${methodFields(method, {}, '')}
        <div class="cols">${inp('date', 'Datum', today(), 'type="date" required')}${inp('note', 'Notiz', '', 'maxlength="200" placeholder="optional"')}</div>
      </div>`,
      onOpen: (form) => {
        bindMethod(form);
        const a = form.elements.amount;
        setTimeout(() => { a.focus(); a.select(); }, 0);
      },
      onSubmit: async (form) => {
        const v = formData(form);
        const amount = toCents(v.amount);
        const cur = get('debts', d.id) || d; // aktuellen Stand verwenden (Live-Updates)
        const r = restOf(cur);
        if (!Number.isFinite(amount) || amount <= 0) throw new Error('Bitte gib einen gültigen Betrag an.');
        if (amount > r) throw new Error(`Die Zahlung ist höher als der offene Betrag (${money(r)}).`);
        const m = readMethod(form, v, amount);
        const pay = { id: uid(), date: v.date || today(), amount, note: v.note, method: m.method, cash: m.cash, detail: m.detail };
        await save('debts', { ...cur, payments: [...(cur.payments || []), pay] });
        const left = r - amount;
        toast(left ? `Zahlung erfasst – noch offen: ${money(left)}.` : 'Komplett beglichen!');
      },
    });
  }

  // Für offene, nicht bare Schulden: wohin überweisen (ich schulde) bzw. welche Kontodaten weitergeben (mir wird geschuldet)
  function transferInfo(d, rest) {
    if (d.method === 'cash') return '';
    const mine = d.dir === 'owed';
    const a = mine ? myAccount() : accountOf(personKey(d.person)) || {};
    if (!a.iban) {
      return mine
        ? '<p class="muted" style="margin:12px 0 0;font-size:12.5px">Tipp: Unter <a href="#/account">Mein Konto</a> kannst du deine Kontodaten hinterlegen, um sie hier zum Weitergeben zu kopieren.</p>'
        : '';
    }
    const text = accountText(a, mine ? userName() : d.person, [`Betrag: ${money(rest)}`, d.title && `Verwendungszweck: ${d.title}`]);
    return `<div class="acct-box"><div class="row"><b class="grow">${icon('bank')} ${mine ? 'Deine Kontodaten zum Weitergeben' : `Überweisen an ${esc(d.person)}`}</b>
        <button type="button" class="btn sm" data-m="copy" data-text="${esc(text)}">${icon('copy')} Kopieren</button></div>${accountBlock(a)}</div>`;
  }

  function debtDetail(id) {
    const d = get('debts', id);
    if (!d) return;
    const r = restOf(d);
    const paid = paidOf(d);
    const pays = [...(d.payments || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const btn = (act, label, cls = '', ic = '') => `<button type="button" class="btn ${cls}" data-m="${act}">${ic ? icon(ic) : ''} ${label}</button>`;
    modal({
      title: d.dir === 'owe' ? 'Ich schulde' : 'Mir wird geschuldet',
      submit: '', cancel: 'Schließen',
      extra: `<button type="button" class="btn ghost icon" data-m="print" title="Bestätigung drucken" aria-label="Bestätigung drucken">${icon('print')}</button>
        <button type="button" class="btn ghost icon" data-m="edit" title="Bearbeiten" aria-label="Bearbeiten">${icon('edit')}</button>
        <button type="button" class="btn ghost icon danger" data-m="delete" title="Löschen" aria-label="Löschen">${icon('trash')}</button>`,
      body: `<div class="detail-top"><span class="avatar ${d.dir}" style="width:46px;height:46px;font-size:16px">${esc(initials(d.person))}</span>
          <div class="grow"><div>${r > 0 ? sentence(d) : `Mit <b>${esc(d.person)}</b> ist alles beglichen.`}</div>
          ${r > 0 ? `<div class="big c-${d.dir}">${money(r)}</div>` : `<div class="big" style="color:var(--ok)">${icon('checkc')} beglichen</div>`}</div></div>
        <dl class="kv">
          ${d.title ? `<dt>Wofür</dt><dd>${esc(d.title)}</dd>` : ''}
          <dt>Betrag</dt><dd>${money(d.amount)}</dd>
          ${d.method ? `<dt>Art</dt><dd>${esc(methodLabel(d.method))}${d.detail ? ` – ${esc(d.detail)}` : ''}</dd>` : ''}
          ${d.method === 'cash' && d.cash ? `<dt>Stückelung</dt><dd>${esc(cashText(d.cash))}</dd>` : ''}
          <dt>Datum</dt><dd>${fmtDate(d.date) || '–'}</dd>
          ${d.due ? `<dt>Zurück bis</dt><dd>${fmtDate(d.due)} ${dueBadge(d)}</dd>` : ''}
          ${d.note ? `<dt>Notiz</dt><dd style="white-space:pre-wrap">${esc(d.note)}</dd>` : ''}
        </dl>
        ${r > 0 ? transferInfo(d, r) : ''}
        ${pays.length ? `<div class="section-t">Zahlungen</div><ul class="pays">
          ${pays.map((p) => `<li><span class="grow">${fmtDate(p.date)}${methodText(p) ? ` · ${esc(methodText(p))}` : ''}${p.note ? ` · <span class="muted">${esc(p.note)}</span>` : ''}</span><span class="amt">${money(p.amount)}</span>
            <button type="button" class="btn ghost icon sm" data-m="print-pay" data-pid="${esc(p.id)}" title="Quittung drucken">${icon('print')}</button>
            <button type="button" class="btn ghost icon sm danger" data-m="pay-del" data-pid="${esc(p.id)}" title="Zahlung löschen">${icon('x')}</button></li>`).join('')}
          <li class="total"><span class="grow">Bezahlt</span><span class="amt">${money(paid)}</span><span style="width:64px"></span></li>
        </ul>` : ''}
        ${r > 0 ? `<div class="row wrap" style="margin-top:16px">${btn('pay', 'Zahlung erfassen', 'primary', 'coins')}${btn('settle', 'Alles beglichen', '', 'check')}</div>` : ''}`,
      onOpen: (form, close) => {
        form.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-m]');
          if (!b) return;
          e.preventDefault();
          const cur = get('debts', id);
          if (!cur) { close(); return; }
          try {
            if (b.dataset.m === 'edit') { close(); debtForm(cur); }
            if (b.dataset.m === 'print') { close(); printDialog(cur); }
            if (b.dataset.m === 'print-pay') { close(); printDialog(cur, `pay:${b.dataset.pid}`); }
            if (b.dataset.m === 'pay') { close(); paymentForm(cur); }
            if (b.dataset.m === 'copy') { copyText(b.dataset.text, 'Zahlungsinfo kopiert.'); return; }
            if (b.dataset.m === 'settle') {
              const rest = restOf(cur);
              await save('debts', { ...cur, payments: [...(cur.payments || []), { id: uid(), date: today(), amount: rest, note: 'Rest beglichen' }] });
              close();
              toast(`Beglichen: ${money(rest)}.`);
            }
            if (b.dataset.m === 'pay-del') {
              const p = (cur.payments || []).find((x) => x.id === b.dataset.pid);
              if (!p) return;
              close();
              if (!(await confirmBox('Zahlung löschen?', `Die Zahlung über <b>${money(p.amount)}</b> vom ${fmtDate(p.date)} wird entfernt. Der offene Betrag steigt wieder.`, { ok: 'Löschen', danger: true }))) { debtDetail(id); return; }
              const now = get('debts', id) || cur;
              await save('debts', { ...now, payments: (now.payments || []).filter((x) => x.id !== p.id) });
              toast('Zahlung gelöscht.');
              debtDetail(id);
            }
            if (b.dataset.m === 'delete') {
              close();
              if (!(await confirmBox('Eintrag löschen?', `${sentence(cur, cur.amount)}${cur.title ? ` (${esc(cur.title)})` : ''} – der Eintrag samt Zahlungen wird gelöscht.`, { ok: 'Löschen', danger: true }))) { debtDetail(id); return; }
              await remove('debts', id);
              toast('Gelöscht.');
            }
          } catch (err) { fail(err); }
        });
      },
    });
  }

  // =============================================================== Bestätigungen drucken (A4 / Bonrolle 80 / 58 mm)
  const PRINT_FMT = { a4: 'A4', roll80: 'Bon 80 mm', roll58: 'Bon 58 mm' };
  const docNo = (d) => `ND-${String(d.id || '').slice(0, 8).toUpperCase()}`;

  // Ganze Zahl in deutschen Worten (bis 999 Millionen): 1 → „ein“, 21 → „einundzwanzig“, 101 → „einhunderteins“
  function numWords(n) {
    const ones = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf',
      'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
    const tens = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
    const b100 = (x) => (x < 20 ? ones[x] : `${x % 10 ? `${ones[x % 10]}und` : ''}${tens[Math.floor(x / 10)]}`);
    const b1000 = (x) => `${x >= 100 ? `${ones[Math.floor(x / 100)]}hundert` : ''}${x % 100 ? b100(x % 100) : ''}`;
    n = Math.floor(Number(n) || 0);
    if (!n) return 'null';
    const mio = Math.floor(n / 1e6);
    const th = Math.floor(n / 1000) % 1000;
    const rest = n % 1000;
    let s = '';
    if (mio) s += mio === 1 ? 'eine Million ' : `${b1000(mio).replace(/ein$/, 'eine')} Millionen `;
    if (th) s += `${b1000(th)}tausend`;
    if (rest) s += b1000(rest) + (rest % 100 === 1 && n > 1 ? 's' : '');
    return s.trim();
  }
  const moneyWords = (cents) => {
    const e = Math.floor(cents / 100);
    const c = cents % 100;
    if (!e) return `${numWords(c)} Cent`;
    return `${numWords(e)} Euro${c ? ` und ${numWords(c)} Cent` : ''}`;
  };

  // Wer ist Schuldner:in, wer Gläubiger:in – und wessen Konto bekommt die Rückzahlung
  const docParties = (d) => {
    const me = { name: userName(), acc: myAccount() };
    const other = { name: d.person, acc: accountOf(personKey(d.person)) || {} };
    return d.dir === 'owe' ? { debtor: me, creditor: other } : { debtor: other, creditor: me };
  };
  const sortedPays = (d) => (d.payments || []).map((p, i) => ({ ...p, i }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.i - b.i);

  const pRow = (k, v) => (v ? `<tr><th>${k}</th><td>${v}</td></tr>` : '');
  const pKv = (rows) => (rows.some(Boolean) ? `<table class="p-kv">${rows.join('')}</table>` : '');
  const pCash = (cash) => {
    const rows = DENOMS.filter((c) => cash?.[c] > 0);
    if (!rows.length) return '';
    return `<table class="p-tbl"><thead><tr><th>Stückelung</th><th class="r">Anzahl</th><th class="r">Summe</th></tr></thead>
      <tbody>${rows.map((c) => `<tr><td>${denomLabel(c)}</td><td class="r">${cash[c]}</td><td class="r">${money(c * cash[c])}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Gesamt</td><td class="r">${money(cashTotal(cash))}</td></tr></tfoot></table>`;
  };
  const pMethod = (x) => esc([methodLabel(x.method), x.detail].filter(Boolean).join(' – '));
  const pAcct = (a, name) => (accountEmpty(a) ? '' : pKv([pRow('Kontoinhaber:in', esc(a.holder || name)), pRow('IBAN', esc(fmtIban(a.iban))), pRow('BIC', esc(a.bic)), pRow('Bank', esc(a.bank))]));
  const pAmount = (cents) => `<div class="p-amount"><b>${money(cents)}</b><small>in Worten: ${moneyWords(cents)}</small></div>`;
  const pSigns = (names) => `<div class="p-signs">${['Ort, Datum', ...names].map((l) => `<div class="p-sign"><div class="p-line"></div><small>${l}</small></div>`).join('')}</div>`;

  // kind: 'debt' (Schuldbestätigung) | 'settled' (Begleichungsbestätigung) | 'pay:<id>' (Quittung über eine Zahlung)
  function buildDoc(kind, d, fmt, sign = true) {
    const { debtor, creditor } = docParties(d);
    const D = `<b>${esc(debtor.name)}</b>`;
    const C = `<b>${esc(creditor.name)}</b>`;
    const pays = sortedPays(d);
    const paid = paidOf(d);
    const rest = restOf(d);
    const forWhat = d.title ? ` für „${esc(d.title)}“` : '';
    let title;
    let no = docNo(d);
    let date;
    let body;
    if (kind === 'debt') {
      title = 'Schuldbestätigung';
      date = d.date;
      body = `<p>${D} (Schuldner:in) bestätigt, ${C} (Gläubiger:in) folgenden Betrag zu schulden:</p>
        ${pAmount(d.amount)}
        ${pKv([pRow('Wofür', esc(d.title)), pRow('Entstanden am', fmtDate(d.date)), pRow('Übergabe', pMethod(d)), pRow('Zurückzahlen bis', fmtDate(d.due)),
          paid ? pRow('Bereits bezahlt', money(paid)) : '', paid ? pRow('Noch offen', `<b>${money(rest)}</b>`) : ''])}
        ${d.method === 'cash' ? pCash(d.cash) : ''}
        ${accountEmpty(creditor.acc) ? '' : `<h2>Rückzahlung an</h2>${pAcct(creditor.acc, creditor.name)}`}
        ${sign ? pSigns([`Unterschrift Schuldner:in<br>${esc(debtor.name)}`, `Unterschrift Gläubiger:in<br>${esc(creditor.name)}`]) : ''}`;
    } else if (kind === 'settled') {
      title = 'Begleichungsbestätigung';
      date = settledOn(d);
      no += '-B';
      body = `<p>${C} (Gläubiger:in) bestätigt, dass ${D} (Schuldner:in) die Schuld vom ${fmtDate(d.date)}${forWhat} vollständig beglichen hat:</p>
        ${pAmount(d.amount)}
        <table class="p-tbl"><thead><tr><th>Datum</th><th>Art</th><th class="r">Betrag</th></tr></thead>
          <tbody>${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${pMethod(p) || '–'}${p.method === 'cash' && cashText(p.cash) ? `<small>${esc(cashText(p.cash))}</small>` : ''}</td><td class="r">${money(p.amount)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="2">Summe</td><td class="r">${money(paid)}</td></tr></tfoot></table>
        <p class="p-ok">Aus dieser Schuld bestehen keine offenen Forderungen mehr.</p>
        ${sign ? pSigns([`Unterschrift Gläubiger:in<br>${esc(creditor.name)}`]) : ''}`;
    } else {
      const pid = kind.slice(4);
      const idx = pays.findIndex((p) => p.id === pid);
      const p = pays[idx];
      if (!p) throw new Error('Diese Zahlung gibt es nicht mehr.');
      const upTo = pays.slice(0, idx + 1).reduce((a, x) => a + (Number(x.amount) || 0), 0);
      const left = Math.max(0, (Number(d.amount) || 0) - upTo);
      title = 'Quittung';
      date = p.date;
      no += `-${p.i + 1}`;
      body = `<p>${C} (Gläubiger:in) bestätigt, von ${D} (Schuldner:in) am ${fmtDate(p.date)} folgenden Betrag erhalten zu haben:</p>
        ${pAmount(p.amount)}
        ${pKv([pRow('Zahlungsart', pMethod(p)), pRow('Für', `Schuld vom ${fmtDate(d.date)} über ${money(d.amount)}${forWhat}`),
          pRow('Bezahlt bisher', money(upTo)), pRow('Danach offen', `<b>${money(left)}</b>`), pRow('Notiz', esc(p.note))])}
        ${p.method === 'cash' ? pCash(p.cash) : ''}
        ${left ? '' : '<p class="p-ok">Damit ist die Schuld vollständig beglichen.</p>'}
        ${sign ? pSigns([`Unterschrift Gläubiger:in<br>${esc(creditor.name)}`]) : ''}`;
    }
    const now = new Date().toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
    return `<article class="pdoc ${fmt}">
      <header class="p-head"><img src="logo.svg" alt="NEXDEPT by Andrerer"><div class="p-title"><h1>${title}</h1><div>Nr. ${esc(no)}</div><div>Datum: ${fmtDate(date)}</div></div></header>
      ${body}
      <footer class="p-foot">Erstellt mit NEXDEPT by Andrerer · nexdept.andrerer.org<br>Ausgedruckt am ${esc(now)}</footer>
    </article>`;
  }

  // Druckt html in #print-root. Bonrolle: Seitenhöhe = Länge des Bons, damit der Drucker nicht leer weiterspult.
  async function printDoc(html, fmt) {
    const root = $('#print-root');
    root.className = '';
    root.innerHTML = html;
    await Promise.all($$('img', root).map((img) => img.decode().catch(() => {})));
    let page = '@page { size: A4; margin: 16mm 18mm; }';
    if (fmt !== 'a4') {
      root.classList.add('measure');
      const h = Math.ceil(($('.pdoc', root).getBoundingClientRect().height * 25.4) / 96) + 2;
      root.classList.remove('measure');
      page = `@page { size: ${fmt === 'roll58' ? 58 : 80}mm ${h}mm; margin: 0; }`;
    }
    let st = $('#print-page');
    if (!st) { st = document.createElement('style'); st.id = 'print-page'; document.head.append(st); }
    st.textContent = page;
    document.body.classList.add('printing');
    const done = () => {
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing');
      root.innerHTML = '';
    };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 30);
  }

  function printDialog(d, preset = '') {
    const open = isOpen(d);
    const { debtor, creditor } = docParties(d);
    const pays = sortedPays(d);
    const fmt = PRINT_FMT[localStorage.getItem('nd-print-fmt')] ? localStorage.getItem('nd-print-fmt') : 'a4';
    const pick = preset || (open ? 'debt' : 'settled');
    const opt = (v, l, sub, dis = false) => `<label class="p-opt${dis ? ' dis' : ''}"><input type="radio" name="doc" value="${esc(v)}"${v === pick && !dis ? ' checked' : ''}${dis ? ' disabled' : ''}>
      <span><b>${l}</b><small>${sub}</small></span></label>`;
    modal({
      title: 'Bestätigung drucken',
      submit: 'Drucken',
      body: `<div class="form">
        <div class="field"><span>Was möchtest du drucken?</span><div class="p-opts">
          ${opt('debt', 'Schuldbestätigung', `${esc(debtor.name)} schuldet ${esc(creditor.name)} ${money(d.amount)} – zum Unterschreiben bei Aufnahme`)}
          ${opt('settled', 'Begleichungsbestätigung', open ? `Erst möglich, wenn alles beglichen ist – noch offen: ${money(restOf(d))}` : `Vollständig beglichen am ${fmtDate(settledOn(d))}`, open)}
          ${pays.map((p) => opt(`pay:${p.id}`, `Quittung über ${money(p.amount)}`, `Zahlung vom ${fmtDate(p.date)}${methodText(p) ? ` · ${esc(methodText(p))}` : ''}`)).join('')}
        </div></div>
        <div class="field"><span>Papier</span><div class="seg" role="radiogroup" aria-label="Papier">${Object.entries(PRINT_FMT).map(([k, l]) =>
          `<input type="radio" name="fmt" id="pf-${k}" value="${k}"${k === fmt ? ' checked' : ''}><label for="pf-${k}">${l}</label>`).join('')}</div>
          <small>A4 für normale Drucker, Bon für Kassen- und Thermodrucker mit Rechnungsrolle.</small></div>
        <label class="p-check"><input type="checkbox" name="sign" checked> Unterschriftsfelder drucken</label>
      </div>`,
      onSubmit: async (form) => {
        const kind = form.elements.doc.value;
        const f = form.elements.fmt.value;
        if (!kind) throw new Error('Bitte wähle aus, was gedruckt werden soll.');
        const cur = get('debts', d.id) || d;
        if (kind === 'settled' && isOpen(cur)) throw new Error('Die Schuld ist noch nicht vollständig beglichen.');
        localStorage.setItem('nd-print-fmt', f);
        const html = buildDoc(kind, cur, f, form.elements.sign.checked);
        setTimeout(() => printDoc(html, f), 0); // erst Dialog schließen, dann drucken
      },
    });
  }

  // Gegenseitig verrechnen: Was ich X schulde und was X mir schuldet, hebt sich bis zum kleineren Betrag auf.
  async function settlePerson(key) {
    const open = debts().filter((d) => isOpen(d) && personKey(d.person) === key);
    const owe = open.filter((d) => d.dir === 'owe').sort(openOrder);
    const owed = open.filter((d) => d.dir === 'owed').sort(openOrder);
    const sOwe = owe.reduce((a, d) => a + restOf(d), 0);
    const sOwed = owed.reduce((a, d) => a + restOf(d), 0);
    const x = Math.min(sOwe, sOwed);
    if (!x) return;
    const name = open[0].person;
    const net = sOwed - sOwe;
    const after = net > 0 ? `Danach schuldet dir ${esc(name)} noch <b>${money(net)}</b>.` : net < 0 ? `Danach schuldest du ${esc(name)} noch <b>${money(-net)}</b>.` : 'Danach seid ihr quitt.';
    if (!(await confirmBox('Gegenseitig verrechnen?', `Du schuldest ${esc(name)} ${money(sOwe)}, ${esc(name)} schuldet dir ${money(sOwed)}. Beide Seiten werden um <b>${money(x)}</b> verringert (als Zahlung „Verrechnet“). ${after}`, { ok: 'Verrechnen' }))) return;
    for (const side of [owe, owed]) {
      let left = x;
      for (const d of side) {
        if (!left) break;
        const take = Math.min(left, restOf(d));
        left -= take;
        await save('debts', { ...d, payments: [...(d.payments || []), { id: uid(), date: today(), amount: take, method: 'offset', note: '' }] });
      }
    }
    toast(`Verrechnet: ${money(x)}.`);
  }

  function exportCsv() {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const eur = (c) => ((Number(c) || 0) / 100).toFixed(2).replace('.', ',');
    const rows = [['Richtung', 'Person', 'Wofür', 'Datum', 'Zurück bis', 'Betrag', 'Art', 'Stückelung', 'Bezahlt', 'Offen', 'Notiz', 'Zahlungen', 'IBAN der Person']];
    for (const d of debts().sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
      const extra = (p) => [methodText(p), p.note].filter(Boolean).join(', ');
      rows.push([DIR[d.dir]?.short, d.person, d.title, fmtDate(d.date), fmtDate(d.due), eur(d.amount),
        [methodLabel(d.method), d.detail].filter(Boolean).join(' – '), d.method === 'cash' ? cashText(d.cash) : '',
        eur(paidOf(d)), eur(restOf(d)), d.note,
        (d.payments || []).map((p) => `${fmtDate(p.date)}: ${eur(p.amount)}${extra(p) ? ` (${extra(p)})` : ''}`).join('; '),
        fmtIban(accountOf(personKey(d.person))?.iban)]);
    }
    const blob = new Blob([`﻿${rows.map((r) => r.map(q).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nexdept-schulden-${today()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // =============================================================== Aktionen
  const ACT = {
    'auth-tab': (d) => { UI.authTab = d.tab; UI.authMsg = null; render(); },
    logout: async () => { await sb.auth.signOut(); location.hash = ''; },
    'logout-all': async () => { if (await confirmBox('Überall abmelden?', 'Du wirst auf allen Geräten abgemeldet – in allen NEX-Apps.', { ok: 'Abmelden' })) await sb.auth.signOut({ scope: 'global' }); },
    retry: () => { S.schemaMissing = false; S.loaded = false; render(); afterLogin(); },
    theme: (d) => { try { localStorage.setItem('nd-theme', d.k); } catch { /* privat */ } applyTheme(); render(); },
    new: (d) => debtForm(null, { dir: d.dir || '', person: d.person || '' }),
    open: (d) => debtDetail(d.id),
    'done-dir': (d) => { UI.f.doneDir = d.k; render(); },
    'acct-edit': (d) => accountForm(d.key, d.name),
    copy: (d) => copyText(d.text, 'Kontodaten kopiert.'),
    'settle-person': (d) => settlePerson(d.key),
    csv: () => exportCsv(),
  };

  const FORMS = {
    async login(v) {
      const { error } = await sb.auth.signInWithPassword({ email: v.email, password: v.password });
      if (error) throw new Error(authError(error.message));
    },
    async register(v) {
      if (String(v.password).length < 8) throw new Error('Das Passwort braucht mindestens 8 Zeichen.');
      const { data, error } = await sb.auth.signUp({ email: v.email, password: v.password, options: { data: { name: v.name }, emailRedirectTo: appBase() } });
      if (error) throw new Error(authError(error.message));
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) throw new Error(authError('already registered'));
      if (!data.session) { UI.authTab = 'login'; UI.authMsg = { type: '', text: `Fast geschafft! Wir haben dir einen Bestätigungslink an ${v.email} geschickt.` }; render(); }
    },
    async forgot(v) {
      const { error } = await sb.auth.resetPasswordForEmail(v.email, { redirectTo: appBase() });
      if (error) throw new Error(authError(error.message));
      UI.authMsg = { type: '', text: 'Falls ein Konto existiert, ist der Link unterwegs. Bitte prüfe dein Postfach.' };
      render();
    },
    async recovery(v) {
      const { error } = await sb.auth.updateUser({ password: v.password });
      if (error) throw new Error(authError(error.message));
      S.recovery = false;
      toast('Passwort gespeichert.');
      render();
    },
    async myaccount(v) {
      const a = readAccount(v);
      const prev = get('settings', 'myaccount');
      if (accountEmpty(a)) { if (prev) await remove('settings', 'myaccount'); } else await save('settings', { ...(prev || {}), id: 'myaccount', kind: 'me', ...a });
      render();
      toast('Kontodaten gespeichert.');
    },
    async profile(v) {
      const name = String(v.name || '').trim().slice(0, 80);
      if (!name) throw new Error('Name darf nicht leer sein.');
      const { data, error } = await sb.auth.updateUser({ data: { name } });
      if (error) throw new Error(authError(error.message));
      if (data?.user) S.session = { ...S.session, user: data.user };
      render();
      toast('Profil gespeichert.');
    },
    async email(v) {
      const { error } = await sb.auth.updateUser({ email: v.email }, { emailRedirectTo: appBase() });
      if (error) throw new Error(authError(error.message));
      toast('Bitte bestätige die Änderung über den Link in deinem Postfach.');
    },
    async password(v, form) {
      const { error: e1 } = await sb.auth.signInWithPassword({ email: S.session.user.email, password: v.current });
      if (e1) throw new Error('Das aktuelle Passwort stimmt nicht.');
      const { error } = await sb.auth.updateUser({ password: v.password });
      if (error) throw new Error(authError(error.message));
      form.reset();
      toast('Passwort geändert.');
    },
  };

  // =============================================================== Ereignisse
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b && !b.closest('.modal-bg')) {
      e.preventDefault();
      if (b.tagName === 'BUTTON') { b.disabled = true; setTimeout(() => { b.disabled = false; }, 400); }
      Promise.resolve().then(() => ACT[b.dataset.act]?.(b.dataset, b)).catch(fail);
    }
  });
  const debouncedRender = debounce(render, 120);
  document.addEventListener('input', (e) => {
    const k = e.target.dataset.filter;
    if (!k) return;
    UI.f[k] = e.target.value;
    debouncedRender();
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-form]');
    if (!f || f.closest('.modal-bg')) return;
    e.preventDefault();
    const btn = $('button:not([type="button"])', f);
    if (btn) btn.disabled = true;
    try { await FORMS[f.dataset.form]?.(formData(f), f); } catch (err) {
      if (!S.session && ['login', 'register', 'forgot'].includes(f.dataset.form)) { UI.authMsg = { type: 'bad', text: err.message }; render(); } else fail(err);
    } finally { if (btn && document.contains(btn)) btn.disabled = false; }
  });
  document.addEventListener('keydown', (e) => {
    // „n“ = neuer Eintrag (nicht beim Tippen)
    if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && S.loaded && S.session && !$('#modal-root').children.length
      && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) { e.preventDefault(); debtForm(); }
  });
  window.addEventListener('hashchange', () => { UI.f.q = ''; render(); window.scrollTo(0, 0); });
  window.addEventListener('online', () => { S.online = true; renderConn(); if (S.loaded) loadAll().then(scheduleRender).catch(() => {}); });
  window.addEventListener('offline', () => { S.online = false; renderConn(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.loaded) loadAll().then(scheduleRender).catch(() => {});
  });

  // =============================================================== Start
  function applyTheme() {
    let t = null;
    try { t = localStorage.getItem('nd-theme'); } catch { /* privat */ }
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  }

  function resetData() {
    unsubscribe();
    S.loaded = false;
    S.db = Object.fromEntries(COLS.map((c) => [c, new Map()]));
  }

  async function afterLogin() {
    try {
      await loadAll();
      subscribe();
    } catch (e) {
      if (!S.schemaMissing) { fail(e); S.loaded = true; }
    }
    render();
  }

  applyTheme();
  if (sb) {
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') S.recovery = true;
      const prev = S.session?.user?.id;
      S.session = session;
      S.authReady = true;
      if (!session) { resetData(); UI.authMsg = null; render(); return; }
      if (prev !== session.user.id) {
        resetData();
        render();
        setTimeout(afterLogin, 0); // nicht innerhalb des Auth-Callbacks auf Supabase warten
        return;
      }
      render();
    });
  } else {
    render();
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
