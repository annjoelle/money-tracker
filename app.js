/* Money Tracker. Plain JavaScript, no build step.
   Entries live in this browser. If a Google Sheet is connected, every change is
   also sent there, and the sheet becomes the shared copy for all devices. */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const peso = n => (n < -0.004 ? '-' : '') + '₱' + Math.abs(n).toLocaleString('en-PH', {minimumFractionDigits: Math.abs(n * 100 % 100) > .01 && Math.abs(n*100%100) < 99.99 ? 2 : 0, maximumFractionDigits: 2});
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const day = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today = () => iso(new Date());
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const low = s => (s || '').trim().toLowerCase();
const fmt = (s, o) => day(s).toLocaleDateString('en-US', o || {weekday: 'short', month: 'short', day: 'numeric'});
const KIND = {out: 'Expense', in: 'Income', xfer: 'Transfer', credit: 'Credit'};
const BASE = {
  out: ['Transpo','Food','Groceries','Subscription','Mobile Load','Accessories','School Supplies','Study Hub','Apparel','Health & Beauty','Tech Accessories','Leisure','Credit Payment','Gifts','Household Items'],
  in: ['Salary','Allowance','Remittance','Loan','Debt Collection'],
  acc: ['Cash','Gcash','Maribank','BPI']
};
let rows = [], settings = [], view = 'home', form = null, limit = 60;
let period = {kind: 'month', at: new Date()}, filt = {q: '', t: '', acc: ''};

/* ---- saving on this device ---- */
const STORE = 'money-tracker-v1';
let link = null;        // {url, key} of the connected sheet
let outbox = [];        // changes not yet confirmed by the sheet, oldest first
let version = 0, flushing = false, offline = false, storageOk = true;
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify({rows, settings, link, outbox})); storageOk = true; }
  catch (e) { storageOk = false; }
}
function restore() {
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (d) { rows = d.rows || []; settings = d.settings || []; link = d.link || null; outbox = d.outbox || []; } }
  catch (e) { storageOk = false; }
}

/* ---- talking to the sheet ---- */
async function call(to, fn, args) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 40000);
  let body;
  try {
    // No custom headers: Apps Script can't answer the browser's preflight request.
    const res = await fetch(to.url, {method: 'POST', body: JSON.stringify({key: to.key, fn, args}), signal: stop.signal});
    body = await res.json();
  } catch (e) { const x = new Error('Couldn’t reach your sheet.'); x.network = true; throw x; }
  finally { clearTimeout(t); }
  if (!body.ok) throw Object.assign(new Error(body.error || 'The sheet refused the change.'), {auth: body.auth, busy: body.busy});
  return body.data;
}
function send(fn, ...args) {
  version++;
  if (link) outbox.push({fn, args: JSON.parse(JSON.stringify(args))});
  persist(); draw(); flush();
}
async function flush() {
  if (!link || flushing) return;
  flushing = true; draw();
  try {
    while (link && outbox.length) {
      const op = outbox[0];
      try { await call(link, op.fn, op.args); }
      catch (e) {
        if (e.network || e.auth || e.busy) throw e;    // keep it and try again later
        if (op.fn !== 'deleteEntry') toast('The sheet didn’t accept a change: ' + e.message);
      }
      outbox.shift(); persist();
    }
    if (link) {
      const v = version, d = await call(link, 'getData', []);
      if (v === version) { rows = d.rows; settings = d.settings; persist(); }
    }
    offline = false;
  } catch (e) { offline = true; if (e.auth) toast('Your sheet didn’t accept the key. Check it in Plan.'); }
  flushing = false; draw();
  if (link && outbox.length && !offline) flush();
}
const keyOf = r => ({ts: r.ts, date: r.date, amt: r.amt, name: r.name || '', acc: r.acc});
const waiting = r => outbox.some(o => o.fn === 'addEntry' && o.args[1].ts === r.ts);

let lastTs = 0;
function add(r) {
  r.ts = lastTs = Math.max(Date.now(), lastTs + 20);
  rows.push(r); send('addEntry', r.t, r);
  toast(`Added ${label(r)}, ${peso(r.amt)}`, [['Undo', () => remove(r)], ['Edit', () => openForm(r.t, current(r))]]);
}
// A sync replaces the row objects, so look the entry up again before changing it.
const current = r => rows.find(x => x.t === r.t && x.ts === r.ts && x.date === r.date && x.amt === r.amt && (x.name || '') === (r.name || '') && x.acc === r.acc) || null;
function remove(r) {
  const x = current(r); if (!x) return toast('That entry is no longer there.');
  rows.splice(rows.indexOf(x), 1); send('deleteEntry', x.t, keyOf(x)); toast('Removed ' + label(x));
}
function change(r, n) {
  const x = current(r); if (!x) return toast('That entry changed in the sheet. Open it again.');
  const key = keyOf(x); Object.assign(x, n); send('updateEntry', x.t, key, n); toast('Changes saved');
}
function keep(next) { settings = next; send('saveSettings', next); toast('Plan saved'); }

/* ---- connecting and backups ---- */
async function connect(url, key) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return toast('That link should start with https://script.google.com/macros/s/ and end in /exec.');
  const to = {url, key}, mine = rows.slice(), plan = settings.slice();
  toast('Connecting…');
  let d; try { d = await call(to, 'getData', []); } catch (e) { return toast(e.network ? 'Couldn’t connect. Check the link, and that access is set to Anyone.' : e.message); }
  const extra = mine.filter(r => !d.rows.some(x => x.t === r.t && Math.abs(x.ts - r.ts) < 5));
  const copy = extra.length && confirm(`Copy the ${extra.length} entries on this device into your sheet too?\n\nChoose Cancel to remove them from this device and use only the sheet.`);
  link = to; rows = d.rows.concat(copy ? extra : []); settings = d.settings.length ? d.settings : plan; outbox = [];
  if (copy) extra.forEach(r => outbox.push({fn: 'addEntry', args: [r.t, r]}));
  if (!d.settings.length && plan.length) outbox.push({fn: 'saveSettings', args: [plan]});
  version++; offline = false; persist(); view = 'home'; draw(); toast('Connected to your sheet'); flush();
}
function save(name, type, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function csv() {
  const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v) && isNaN(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const cols = [['Type', r => KIND[r.t]], ['Date', r => r.date], ['Name', r => r.name], ['Category', r => r.cat], ['Amount', r => r.amt], ['Account', r => r.acc], ['To', r => r.to], ['Fee', r => r.fee], ['Platform', r => r.platform], ['Affordability', r => r.aff], ['Essentiality', r => r.ess], ['Notes', r => r.note]];
  return '\ufeff' + [cols.map(c => c[0])].concat(rows.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(r => cols.map(c => c[1](r)))).map(l => l.map(q).join(',')).join('\r\n');
}
async function bringBack(file) {
  let d; try { d = JSON.parse(await file.text()); } catch (e) {}
  const good = d && Array.isArray(d.rows) && Array.isArray(d.settings) && d.rows.every(r => r && KIND[r.t] && /^\d{4}-\d\d-\d\d$/.test(r.date) && typeof r.amt === 'number' && typeof r.ts === 'number');
  if (!good) return toast('That isn’t a Money Tracker backup file.');
  const extra = d.rows.filter(r => !rows.some(x => x.t === r.t && x.ts === r.ts));
  if (!confirm(`Add ${extra.length} entries from this backup? Entries you already have are skipped.`)) return;
  rows = rows.concat(extra); if (link) extra.forEach(r => outbox.push({fn: 'addEntry', args: [r.t, r]}));
  if (!settings.length) settings = d.settings;
  version++; persist(); draw(); flush(); toast(extra.length + ' entries added');
}

/* ---- numbers ---- */
const label = r => r.t === 'xfer' ? r.acc + ' to ' + r.to : (r.name || r.cat || 'Entry');
const list = (t, f, base) => { const m = new Map(); base.concat(rows.filter(r => r.t === t).map(r => r[f])).forEach(x => { if (x && !m.has(low(x))) m.set(low(x), x); }); return [...m.values()]; };
const accounts = () => { const m = new Map(); BASE.acc.concat(rows.flatMap(r => r.t === 'credit' ? [] : [r.acc, r.to])).forEach(x => { if (x && !m.has(low(x))) m.set(low(x), x); }); return [...m.values()]; };
const balance = a => sum(rows, r => { const me = low(r.acc) === low(a);
  return r.t === 'in' && me ? r.amt : r.t === 'out' && me ? -r.amt : r.t === 'xfer' ? (me ? -r.amt - r.fee : 0) + (low(r.to) === low(a) ? r.amt : 0) : 0; });
function span(p) {
  const d = p.at;
  if (p.kind === 'week') { const a = plus(d, -((d.getDay() + 6) % 7)); return [iso(a), iso(plus(a, 6))]; }
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
}
function totals(a, b) {
  const x = rows.filter(r => r.date >= a && r.date <= b);
  const i = sum(x.filter(r => r.t === 'in'), r => r.amt), o = sum(x, r => r.t === 'out' ? r.amt : r.t === 'xfer' ? r.fee : 0);
  return {x, i, o, net: i - o};
}
function group(a, f) { const m = {}; a.forEach(r => { const k = r[f] || 'Uncategorized'; m[k] = (m[k] || 0) + r.amt; }); return Object.entries(m).sort((p, q) => q[1] - p[1]); }
const recent = t => rows.filter(r => r.t === t).sort((a, b) => a.ts - b.ts);
function frequent() {
  const m = new Map();
  recent('out').slice(-200).forEach(r => { const k = [low(r.name), r.amt, low(r.acc)].join('|'); const g = m.get(k) || {n: 0}; g.n++; g.r = r; m.set(k, g); });
  return [...m.values()].filter(g => g.n > 1).sort((a, b) => b.n - a.n).slice(0, 8).map(g => g.r);
}
function known(t, q) {
  const m = new Map();
  recent(t).slice(-400).forEach(r => { const k = low(r.name); if (!k) return; const g = m.get(k) || {n: 0}; g.n++; g.r = r; m.set(k, g); });
  return [...m.entries()].filter(([k]) => k.includes(low(q)) && k !== low(q)).sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(e => e[1].r);
}
function dues() {
  const t = new Date(), now = today(), out = [];
  const onDay = (y, m, d) => iso(new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate())));
  settings.filter(s => s.kind === 'bill').forEach(s => {
    const month = now.slice(0, 7), paid = rows.some(r => r.t === 'out' && low(r.name) === low(s.name) && r.date.startsWith(month));
    out.push({name: s.name, amt: s.amt, acc: s.acc, cat: 'Subscription', due: onDay(t.getFullYear(), t.getMonth() + (paid ? 1 : 0), s.day)});
  });
  rows.filter(r => r.t === 'credit').forEach(r => {
    const s = day(r.date), dates = [];
    for (let i = 0; i < Math.min(r.num || 1, 120); i++) {
      if (/bi|week/i.test(r.ptype)) dates.push(iso(plus(s, (/bi/i.test(r.ptype) ? 14 : 7) * (i + 1))));
      else dates.push(onDay(s.getFullYear(), s.getMonth() + i + (r.day > s.getDate() ? 0 : 1), r.day || s.getDate()));
    }
    const n = dates.findIndex(d => d >= now);
    if (n >= 0) out.push({name: r.platform || r.name, amt: r.inst || r.amt, cat: 'Credit Payment', due: dates[n], sub: `${r.name}, payment ${n + 1} of ${dates.length}`});
  });
  return out.sort((a, b) => a.due < b.due ? -1 : 1);
}

/* ---- screens ---- */
const setting = (k, n) => settings.find(s => s.kind === k && (!n || low(s.name) === low(n)));
function rowHtml(r) {
  const money = r.t === 'in' ? `<b class="in">+${peso(r.amt)}</b>` : `<b>${r.t === 'out' ? '-' : ''}${peso(r.amt)}</b>`;
  const sub = r.t === 'xfer' ? 'Transfer' + (r.fee ? ', fee ' + peso(r.fee) : '') : r.t === 'credit' ? 'Credit, ' + r.platform : r.cat + ', ' + r.acc;
  const st = waiting(r) ? ' · Not in your sheet yet' : '';
  return `<button class="row" data-act="edit" data-i="${rows.indexOf(r)}"><span>${esc(label(r))}<small>${esc(sub)}${r.note ? ' · ' + esc(r.note) : ''}${st}</small></span>${money}</button>`;
}
function dueHtml(d, i) {
  const n = Math.round((day(d.due) - day(today())) / 864e5);
  const when = n < 0 ? `${-n} day${n < -1 ? 's' : ''} late` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : 'Due ' + fmt(d.due, {month: 'short', day: 'numeric'});
  return `<div class="row"><span>${esc(d.name)}<small><span class="${n < 1 ? 'out' : ''}">${when}</span>${d.sub ? ' · ' + esc(d.sub) : ''}</small></span><span class="end"><b>${peso(d.amt)}</b> <button class="btn alt sm" data-act="pay" data-i="${i}">Log</button></span></div>`;
}
function home() {
  const now = today(), spent = sum(rows.filter(r => r.t === 'out' && r.date === now), r => r.amt), cap = (setting('daily') || {}).amt;
  const m = totals(...span({kind: 'month', at: new Date()})), w = totals(...span({kind: 'week', at: new Date()}));
  const acc = accounts(), quick = frequent(), due = dues().slice(0, 4);
  const last = rows.slice().sort((a, b) => b.ts - a.ts).slice(0, 6);
  return `<section class="card"><p class="muted">Money on hand</p><p class="big">${peso(sum(acc, balance))}</p>
  <div class="accs">${acc.map(a => `<div><span class="muted">${esc(a)}</span><b>${peso(balance(a))}</b></div>`).join('')}</div></section>
  ${quick.length ? `<section class="card"><h2>Tap to log for today</h2><div class="tiles">${quick.map(r => `<button class="tile" data-act="quick" data-i="${rows.indexOf(r)}"><b>${esc(r.name)}</b><span>${peso(r.amt)}, ${esc(r.acc)}</span></button>`).join('')}</div></section>` : ''}
  <div class="cols"><div>
  <section class="card"><h2>Spent today</h2><p><b style="font-size:1.4rem">${peso(spent)}</b> <span class="muted">${cap ? 'of ' + peso(cap) + ' limit' : ''}</span></p>${cap ? `<div class="bar ${spent > cap ? 'over' : ''}"><i style="width:${Math.min(100, spent / cap * 100)}%"></i></div><p class="muted" style="margin-top:6px">${spent > cap ? peso(spent - cap) + ' over' : peso(cap - spent) + ' left'}</p>` : ''}</section>
  ${[['This week', w], ['This month', m]].map(([h, t]) => `<section class="card"><h2>${h}</h2>${trio(t)}</section>`).join('')}
  </div><div>
  ${due.length ? `<section class="card"><h2>Coming up</h2>${due.map(dueHtml).join('')}</section>` : ''}
  <section class="card"><h2>Latest entries</h2>${last.map(rowHtml).join('') || '<p class="muted">Nothing logged yet. Tap Add to start.</p>'}</section></div></div>`;
}
const trio = t => `<div class="trio"><div><span class="muted">In</span><b class="in">${peso(t.i)}</b></div><div><span class="muted">Out</span><b class="out">${peso(t.o)}</b></div><div><span class="muted">Net</span><b>${peso(t.net)}</b></div></div>`;
function history() {
  return `<div class="filters"><input type="search" id="q" placeholder="Search name, category or note" aria-label="Search" value="${esc(filt.q)}">
  <select id="ft" aria-label="Type"><option value="">All types</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}" ${filt.t === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <select id="fa" aria-label="Account"><option value="">All accounts</option>${accounts().map(a => `<option ${filt.acc === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div><section class="card" id="hist">${histList()}</section>`;
}
function histList() {
  const q = low(filt.q), a = low(filt.acc);
  const x = rows.filter(r => (!filt.t || r.t === filt.t) && (!a || low(r.acc) === a || low(r.to) === a) && (!q || low([r.name, r.cat, r.note, r.to, r.acc, r.platform].join(' ')).includes(q)))
    .sort((p, s) => p.date === s.date ? s.ts - p.ts : p.date < s.date ? 1 : -1);
  if (!x.length) return '<p class="muted">No entries match.</p>';
  let d = '', h = '';
  x.slice(0, limit).forEach(r => { if (r.date !== d) { d = r.date; h += `<div class="day"><span>${fmt(d, {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'})}</span><span>${peso(sum(x.filter(z => z.date === d && z.t === 'out'), z => z.amt))} out</span></div>`; } h += rowHtml(r); });
  return h + (x.length > limit ? `<p style="margin-top:12px"><button class="btn alt" data-act="more">Show more</button></p>` : '');
}
function insights() {
  const [a, b] = span(period), t = totals(a, b), out = t.x.filter(r => r.t === 'out'), fees = sum(t.x.filter(r => r.t === 'xfer'), r => r.fee);
  const cats = group(out, 'cat'); if (fees) cats.push(['Banking Fees', fees]);
  const month = period.kind === 'month';
  if (month) settings.filter(s => s.kind === 'budget' && !cats.some(c => low(c[0]) === low(s.name))).forEach(s => cats.push([s.name, 0]));
  const top = Math.max(1, ...cats.map(c => c[1]));
  const n = Math.round((day(b) - day(a)) / 864e5) + 1, per = Array.from({length: n}, (_, i) => { const d = iso(plus(day(a), i)); return [d, sum(out.filter(r => r.date === d), r => r.amt)]; }), peak = per.reduce((p, c) => c[1] > p[1] ? c : p);
  const need = [['Essential (4 to 5)', r => r.ess >= 4], ['In between (3)', r => r.ess === 3], ['Not essential (1 to 2)', r => r.ess > 0 && r.ess < 3]].map(([l, f]) => [l, sum(out.filter(f), r => r.amt)]), rated = Math.max(1, sum(need, x => x[1]));
  const bars = (arr, max) => arr.map(([k, v]) => `<div class="cat"><div><span>${esc(k)}</span><b>${peso(v)}</b></div><div class="bar"><i style="width:${v / max * 100}%"></i></div></div>`).join('');
  const inc = group(t.x.filter(r => r.t === 'in'), 'cat');
  return `<div class="head"><button class="btn alt sm" data-act="prev" aria-label="Earlier">←</button><b>${month ? fmt(a, {month: 'long', year: 'numeric'}) : fmt(a, {month: 'short', day: 'numeric'}) + ' to ' + fmt(b, {month: 'short', day: 'numeric'})}</b><button class="btn alt sm" data-act="next" aria-label="Later">→</button></div>
  <section class="card">${trio(t)}</section><div class="cols"><section class="card"><h2>Spending by category</h2>${cats.map(([k, v]) => { const g = month && setting('budget', k), max = g ? g.amt : top; return `<div class="cat"><div><span>${esc(k)}</span><b>${peso(v)}</b></div><div class="bar ${g && v > g.amt ? 'over' : ''}"><i style="width:${Math.min(100, v / max * 100)}%"></i></div>${g ? `<span class="muted">${v > g.amt ? peso(v - g.amt) + ' over' : peso(g.amt - v) + ' left'} of ${peso(g.amt)} budget</span>` : `<span class="muted">${t.o ? Math.round(v / t.o * 100) : 0}% of spending</span>`}</div>`; }).join('') || '<p class="muted">No spending logged in this period.</p>'}</section>
  <div>${out.length ? `<section class="card"><h2>Spending by day</h2><div class="days" role="img" aria-label="Highest day ${fmt(peak[0])}, ${peso(peak[1])}">${per.map(([d, v]) => `<i title="${fmt(d)}: ${peso(v)}" style="height:${v / peak[1] * 100}%"></i>`).join('')}</div><div class="axis"><span>${fmt(a, {month: 'short', day: 'numeric'})}</span><span>${fmt(b, {month: 'short', day: 'numeric'})}</span></div><p class="muted" style="margin-top:8px">Highest: ${fmt(peak[0])}, ${peso(peak[1])}</p></section>
  <section class="card"><h2>Needs and wants</h2><p class="muted">From your Essentiality ratings</p>${bars(need, rated)}</section>` : ''}
  <section class="card"><h2>Money in</h2>${bars(inc, Math.max(1, ...inc.map(x => x[1]))) || '<p class="muted">No income logged in this period.</p>'}</section></div></div>`;
}
function plan() {
  const bills = settings.filter(s => s.kind === 'bill'), seen = new Map();
  recent('out').filter(r => low(r.cat) === 'subscription').forEach(r => seen.set(low(r.name), r));
  const ideas = [...seen.values()].filter(r => !setting('bill', r.name)).slice(-6);
  return `<div class="cols"><form class="card" id="budgets"><h2>Limits and budgets</h2><label class="f" style="margin-top:0"><span>Daily spending limit</span><input name="daily" inputmode="decimal" placeholder="No limit" value="${(setting('daily') || {}).amt || ''}"></label>
  <p class="lab" style="margin-top:18px">Monthly budget per category</p>${list('out', 'cat', BASE.out).map(c => `<label class="row"><span>${esc(c)}</span><input style="width:130px" name="b" data-c="${esc(c)}" inputmode="decimal" placeholder="None" value="${(setting('budget', c) || {}).amt || ''}"></label>`).join('')}
  <div class="foot"><button class="btn">Save budgets</button></div></form>
  <section class="card"><h2>Monthly bills and subscriptions</h2>${bills.map(s => `<div class="row"><span>${esc(s.name)}<small>${peso(s.amt)}, day ${s.day}${s.acc ? ', ' + esc(s.acc) : ''}</small></span><button class="btn bad sm" data-act="unbill" data-i="${settings.indexOf(s)}">Remove</button></div>`).join('') || '<p class="muted">Add a bill to see it under Coming up on Home.</p>'}
  ${ideas.length ? `<p class="lab" style="margin-top:14px">Fill in from your history</p><div class="chips">${ideas.map(r => `<button class="chip" data-act="idea" data-ts="${r.ts}" data-n="${esc(r.name)}">${esc(r.name)}, ${peso(r.amt)}</button>`).join('')}</div>` : ''}
  <form id="bill"><label class="f"><span>Name</span><input name="name" required maxlength="80"></label><div class="two"><label class="f"><span>Amount</span><input name="amt" inputmode="decimal" required></label><label class="f"><span>Day of month</span><input name="day" type="number" min="1" max="31" required></label></div>
  <label class="f"><span>Account</span><select name="acc">${accounts().map(a => `<option>${esc(a)}</option>`).join('')}</select></label><div class="foot"><button class="btn">Add bill</button></div></form></section>${storageCard()}</div>`;
}
function storageCard() {
  const backup = `<div class="links"><button class="btn alt sm" data-act="csv">Download CSV</button><button class="btn alt sm" data-act="backup">Download backup</button><button class="btn alt sm" data-act="restore">Restore backup</button></div>`;
  if (link) return `<section class="card"><h2>Google Sheet</h2><p>Connected. Your sheet is the shared copy for every device you connect.</p>${backup}<p style="margin-top:12px"><button class="btn bad sm" data-act="disconnect">Disconnect this device</button></p></section>`;
  return `<section class="card"><h2>Use it on all your devices</h2><p class="muted">Entries are only in this browser right now. Connect your Google Sheet to share them between devices. The steps are in the README.</p>
  <form id="link"><label class="f"><span>Web app link</span><input name="url" type="url" required placeholder="https://script.google.com/…/exec"></label><label class="f"><span>Key</span><input name="key" type="password" required autocomplete="off"></label><div class="foot"><button class="btn">Connect sheet</button></div></form>${backup}</section>`;
}
function status() {
  if (!storageOk) return 'This browser is blocking storage, so entries will be lost when you close the page.';
  if (!link) return 'Saved on this device only';
  if (flushing) return 'Syncing…';
  if (outbox.length) return `${outbox.length} change${outbox.length > 1 ? 's' : ''} waiting to sync`;
  return offline ? 'Offline. Showing your last sync.' : 'Synced with your sheet';
}
const VIEWS = {home: ['Home', home], history: ['History', history], insights: ['Insights', insights], plan: ['Plan', plan]};
function draw() {
  const typing = document.activeElement && $('#app').contains(document.activeElement) && document.activeElement.matches('input');
  if (typing && $('#st')) $('#st').textContent = status();
  if (typing && view === 'history') { $('#hist').innerHTML = histList(); return; }
  if (typing && view === 'plan') return;
  const extra = view === 'insights' ? `<div class="seg">${['week', 'month'].map(k => `<button data-act="kind" data-k="${k}" aria-pressed="${period.kind === k}">${k === 'week' ? 'Week' : 'Month'}</button>`).join('')}</div>` : link ? `<button class="btn alt sm" data-act="sync">Sync</button>` : '';
  $('#app').innerHTML = `<div class="head"><div><h1>${view === 'home' ? 'Money Tracker' : VIEWS[view][0]}</h1><span class="dot" id="st">${esc(status())}</span></div>${extra}</div>` + VIEWS[view][1]();
  const b = k => `<button data-act="go" data-v="${k}" ${view === k ? 'aria-current="page"' : ''}>${VIEWS[k][0]}</button>`;
  $('#nav').innerHTML = b('home') + b('history') + '<button class="plus" data-act="add">Add</button>' + b('insights') + b('plan');
}

/* ---- add and edit form ---- */
function openForm(t, r, preset) {
  if (r) r = Object.assign({}, r);
  const acc = (recent('out').slice(-1)[0] || {}).acc || 'Cash';
  form = {t, r, v: Object.assign({date: today(), acc, cat: '', to: '', aff: 0, ess: 0, ptype: 'Monthly'}, preset || {}, r || {})};
  drawForm(); if (!$('#dlg').open) $('#dlg').showModal();
  if (!r) { const i = $('#dlg [name=amt]'); if (i && !i.value) i.focus(); }
}
function grab() { const f = $('#dlg form'); if (f) new FormData(f).forEach((v, k) => form.v[k] = v); }
const pick = (k, arr, cur) => `<div class="chips">${arr.map(a => `<button type="button" class="chip" data-act="set" data-k="${k}" data-x="${esc(a)}" aria-pressed="${low(String(cur)) === low(String(a))}">${esc(a)}</button>`).join('')}</div>`;
const sugHtml = () => { const s = known(form.t, form.v.name || ''); return s.map(r => `<button type="button" class="chip" data-act="fill" data-ts="${r.ts}" data-n="${esc(r.name)}">${esc(r.name)}</button>`).join(''); };
function drawForm() {
  const {t, r, v} = form, y = iso(plus(new Date(), -1));
  const inp = (k, l, x) => `<label class="f"><span>${l}</span><input name="${k}" value="${esc(v[k] || '')}" ${x || ''}></label>`;
  const rate = (k, l) => `<div class="f"><span class="lab">${l}</span><div class="seg" role="group" aria-label="${l}">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="set" data-k="${k}" data-x="${n}" aria-pressed="${+v[k] === n}">${n}</button>`).join('')}</div></div>`;
  const cats = (t === 'in' || t === 'out') ? list(t, 'cat', BASE[t]) : [];
  if (v.cat && v.cat !== '+' && !cats.some(c => low(c) === low(v.cat))) cats.push(v.cat);
  $('#dlg').innerHTML = `<form novalidate autocomplete="off"><div class="head"><h2>${r ? 'Edit ' + KIND[t].toLowerCase() : 'Add an entry'}</h2><button type="button" class="btn alt sm" data-act="close">Close</button></div>
  ${r ? '' : `<div class="seg">${Object.entries(KIND).map(([k, l]) => `<button type="button" data-act="type" data-k="${k}" aria-pressed="${t === k}">${l}</button>`).join('')}</div>`}
  <label class="f"><span>${t === 'credit' ? 'Total amount' : 'Amount'} (₱)</span><input class="amt" name="amt" inputmode="decimal" value="${esc(v.amt || '')}"></label>
  ${t === 'xfer' ? `<div class="f"><span class="lab">From</span>${pick('acc', accounts(), v.acc)}</div><div class="f"><span class="lab">To</span>${pick('to', accounts(), v.to)}</div>${inp('fee', 'Fee (₱)', 'inputmode="decimal" placeholder="0"')}` :
    `${inp('name', t === 'in' ? 'From' : 'What was it?', 'id="nm" maxlength="120"')}${r ? '' : `<div class="chips sug" id="sug">${sugHtml()}</div>`}`}
  ${cats.length ? `<label class="f"><span>Category</span><select name="cat" id="cat"><option value="">Choose one</option>${cats.map(c => `<option ${low(c) === low(v.cat) ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="+" ${v.cat === '+' ? 'selected' : ''}>New category…</option></select></label>${v.cat === '+' ? inp('newcat', 'New category name', 'maxlength="40"') : ''}
  <div class="f"><span class="lab">${t === 'in' ? 'Received in' : 'Paid with'}</span>${pick('acc', accounts(), v.acc)}</div>` : ''}
  ${t === 'credit' ? `${inp('platform', 'Platform', 'placeholder="Shopee, Billease…"')}<div class="f"><span class="lab">Payment type</span>${pick('ptype', ['Monthly', 'Bi-weekly', 'Weekly'], v.ptype)}</div><div class="two">${inp('num', 'Number of payments', 'inputmode="numeric"')}${inp('inst', 'Each payment (₱)', 'inputmode="decimal"')}</div>${inp('day', 'Due day of month', 'inputmode="numeric"')}` : ''}
  <div class="f"><span class="lab">Date</span><div class="chips"><button type="button" class="chip" data-act="set" data-k="date" data-x="${today()}" aria-pressed="${v.date === today()}">Today</button><button type="button" class="chip" data-act="set" data-k="date" data-x="${y}" aria-pressed="${v.date === y}">Yesterday</button><input type="date" name="date" id="dt" aria-label="Date" style="width:160px;min-height:44px" value="${v.date}"></div></div>
  ${t === 'out' || t === 'credit' ? `<div class="two">${rate('aff', 'Affordability')}${rate('ess', 'Essentiality')}</div>` : ''}
  ${inp('note', 'Notes (optional)', 'maxlength="300"')}<p class="err" id="err" role="alert"></p>
  <div class="foot">${r ? '<button type="button" class="btn bad" data-act="del">Delete</button>' : '<button type="button" class="btn alt" data-act="another">Save, add another</button>'}<button class="btn">Save</button></div></form>`;
}
function num(x) { const n = Number(String(x || '').replace(/[₱,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function submit(another) {
  grab(); const {t, r, v} = form, e = m => { $('#err').textContent = m; };
  const amt = num(v.amt), cat = v.cat === '+' ? (v.newcat || '').trim() : v.cat;
  if (!(amt > 0)) return e('Enter an amount above zero.');
  if (!v.date) return e('Choose a date.');
  const n = {date: v.date, amt, note: (v.note || '').trim()};
  if (t === 'xfer') {
    const fee = num(v.fee); if (!v.to) return e('Choose the account it goes to.');
    if (low(v.acc) === low(v.to)) return e('Choose two different accounts.');
    if (!(fee >= 0)) return e('Enter the fee as a number.');
    Object.assign(n, {acc: v.acc, to: v.to, fee});
  } else {
    n.name = (v.name || '').trim(); if (!n.name) return e(t === 'in' ? 'Enter who it’s from.' : 'Enter what it was.');
    if (t !== 'credit') { if (!cat) return e('Choose a category.'); Object.assign(n, {cat, acc: v.acc}); }
    else { const c = {num: num(v.num), inst: num(v.inst), day: num(v.day)};
      if (!(v.platform || '').trim()) return e('Enter the platform.');
      if (!(c.num >= 1 && c.num % 1 === 0)) return e('Enter how many payments there are.');
      if (!(c.day >= 0 && c.day <= 31)) return e('The due day must be from 1 to 31.');
      if (!(c.inst > 0)) c.inst = Math.round(amt / c.num * 100) / 100;
      Object.assign(n, c, {platform: v.platform.trim(), ptype: v.ptype}); }
    if (t !== 'in') Object.assign(n, {aff: +v.aff || 0, ess: +v.ess || 0});
  }
  if (r) change(r, n); else add(Object.assign({t}, n));
  if (another) openForm(t, null, {date: v.date, acc: v.acc}); else $('#dlg').close();
}
let timer;
function toast(m, acts) {
  const el = $('#toast'); clearTimeout(timer); el.hidden = false; el.innerHTML = `<span>${esc(m)}</span>`;
  (acts || []).forEach(([l, f]) => { const b = document.createElement('button'); b.textContent = l; b.onclick = () => { el.hidden = true; f(); }; el.append(b); });
  timer = setTimeout(() => { el.hidden = true; }, acts ? 7000 : 4500);
}

const byTs = d => rows.find(r => r.ts === +d.ts && r.name === d.n);
const ACT = {
  go: d => { view = d.v; limit = 60; draw(); scrollTo(0, 0); }, add: () => openForm('out'), sync: () => flush(),
  csv: () => save('money-tracker.csv', 'text/csv', csv()), backup: () => save('money-tracker-backup.json', 'application/json', JSON.stringify({rows, settings})), restore: () => $('#file').click(),
  disconnect: () => { if (!confirm((outbox.length ? outbox.length + ' changes haven’t reached your sheet and will be lost. ' : '') + 'Disconnect and clear the entries from this device? Your sheet keeps everything already synced.')) return; link = null; outbox = []; rows = []; settings = []; version++; persist(); view = 'home'; draw(); },
  quick: d => { const r = rows[d.i]; add({t: 'out', date: today(), name: r.name, cat: r.cat, amt: r.amt, acc: r.acc, aff: r.aff, ess: r.ess, note: ''}); },
  edit: d => openForm(rows[d.i].t, rows[d.i]),
  pay: d => { const x = dues()[d.i]; openForm('out', null, {name: x.name, amt: x.amt, cat: x.cat, acc: x.acc || 'Maribank'}); },
  more: () => { limit += 100; draw(); }, kind: d => { period = {kind: d.k, at: new Date()}; draw(); },
  prev: () => step(-1), next: () => step(1), close: () => $('#dlg').close(),
  type: d => { grab(); const v = form.v; openForm(d.k, null, {amt: v.amt, date: v.date, acc: v.acc, note: v.note}); },
  set: d => { grab(); form.v[d.k] = d.x; if (form.t === 'xfer' && !form.r && (d.k === 'acc' || d.k === 'to')) { const p = recent('xfer').filter(r => low(r.acc) === low(form.v.acc) && low(r.to) === low(form.v.to)).pop(); if (p) form.v.fee = p.fee; } redraw(`[data-k="${d.k}"][data-x="${CSS.escape(d.x)}"]`); },
  fill: d => { grab(); const r = byTs(d), v = form.v; if (!r) return; Object.assign(v, {name: r.name, cat: r.cat, acc: r.acc || v.acc, aff: r.aff, ess: r.ess}); if (!v.amt) v.amt = r.amt; redraw('[name=amt]'); },
  another: () => submit(true), del: () => { const r = form.r; if (confirm(`Delete ${label(r)}, ${peso(r.amt)}, from your sheet?`)) { $('#dlg').close(); remove(r); } },
  unbill: d => keep(settings.filter((s, i) => i != d.i)),
  idea: d => { const r = byTs(d), f = $('#bill').elements; if (!r) return; f.name.value = r.name; f.amt.value = r.amt; f.day.value = day(r.date).getDate(); f.acc.value = r.acc; }
};
function redraw(sel) { const y = $('#dlg').scrollTop; drawForm(); $('#dlg').scrollTop = y; const x = $('#dlg ' + sel); if (x) x.focus({preventScroll: true}); }
function step(n) { const d = period.at; period.at = period.kind === 'week' ? plus(d, 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1); draw(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset); });
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target;
  if (f.closest('#dlg')) return submit(false);
  document.activeElement.blur();
  if (f.id === 'budgets') {
    const next = settings.filter(s => s.kind === 'bill'), vals = [...f.querySelectorAll('input')];
    if (vals.some(i => !(num(i.value) >= 0))) return toast('Use numbers only for budgets.');
    vals.forEach(i => { const a = num(i.value); if (a > 0) next.push(i.name === 'daily' ? {kind: 'daily', name: '', amt: a, day: 0, acc: ''} : {kind: 'budget', name: i.dataset.c, amt: a, day: 0, acc: ''}); });
    keep(next);
  }
  if (f.id === 'link') return void connect(f.elements.url.value.trim(), f.elements.key.value.trim());
  if (f.id === 'bill') { const x = f.elements, a = num(x.amt.value); if (!(a > 0)) return toast('Enter the bill amount.'); keep(settings.concat({kind: 'bill', name: x.name.value.trim(), amt: a, day: +x.day.value, acc: x.acc.value})); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') { filt.q = e.target.value; $('#hist').innerHTML = histList(); }
  if (e.target.id === 'nm' && $('#sug')) { form.v.name = e.target.value; $('#sug').innerHTML = sugHtml(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'file' && e.target.files[0]) { bringBack(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'ft') { filt.t = e.target.value; $('#hist').innerHTML = histList(); }
  if (e.target.id === 'fa') { filt.acc = e.target.value; $('#hist').innerHTML = histList(); }
  if (e.target.id === 'cat') { grab(); redraw(form.v.cat === '+' ? '[name=newcat]' : '#cat'); }
  if (e.target.id === 'dt') { grab(); redraw('#dt'); }
});

restore(); draw(); flush();
addEventListener('online', flush);
document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
// Another tab of this site changed the saved data: use it, so neither tab overwrites the other.
addEventListener('storage', e => { if (e.key === STORE) { restore(); version++; draw(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
