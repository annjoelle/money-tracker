/* Time log: what you actually did, to the minute. Things happening now are in the main document (now), so every device
   and the reminders know about them. Finished ones go in users/<id>/log/<year-month>, one small document per month.
   Two things can overlap, which is how multitasking is kept. A late night counts as the same day until 4 AM. */
const NIGHT = 4 * 36e5, MIN = 6e4;
const RATE0 = {es: ['Essential', '#7fb8d3'], pr: ['Productive', '#93c47d'], sa: ['Satisfying', '#ffd966'], lt: ['Good long-term', '#b4a7d6'], tc: ['Time-consuming', '#ee9c8b'],
  fo: ['Focused', '#7cc4b5', 1], fn: ['Fun', '#f7a8c9', 1], dr: ['Draining', '#f6b26b', 1]};
export default function timelog(h) {
  const {A, D, C, HUE, WHERE, GREY, put, say, open, form, draw, bye, list, rec, live, night, icon, pic, ic, esc, tm, t2m, m2t, dur, plus, monday, dow, day, iso, nice, nid, clean, tiles3, buzz, ref, setDoc, onSnapshot, FieldPath, hold, failed, arrive} = h;
  const st = {d: '', r: 'd', also: false, a: ''}, months = {}, asked = {};
  let dr = null;
  const dayOf = ms => iso(new Date(ms - NIGHT)), T = () => dayOf(Date.now()), cur = () => st.d || T();
  const clock = ms => { const d = new Date(ms); return tm(d.getHours() * 60 + d.getMinutes()); }, mins = ms => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  // A time on a log day. Anything before 4 AM is the small hours after it.
  const at = (d, m) => { const x = day(m < 240 ? plus(d, 1) : d); x.setMinutes(m); return x.getTime(); };
  const len = x => Math.max(1, Math.round((x.e - x.s) / MIN)), flat = ms => Math.floor(ms / MIN) * MIN;
  const col = a => WHERE[a] ? C(a)[1] : GREY, sign = x => pic(x.i, WHERE[x.a] ? icon(x.a) : 'alarm-clock'), badge = x => `<span class="badge" style="background:${col(x.a)};color:#111">${ic(sign(x))}</span>`;
  const same = s => s.trim().toLowerCase(), cap = s => { s = s.trim().slice(0, 80); return s && s[0].toUpperCase() + s.slice(1); };

  /* ---- saving ---- */
  function need(m) {
    if (asked[m]) return; asked[m] = 1;
    hold(onSnapshot(ref(m), s => { const n = (s.data() || {}).e || {}; if (JSON.stringify(n) === JSON.stringify(months[m])) return; months[m] = n; arrive(); }, () => { asked[m] = 0; }));
  }
  const reset = () => { for (const k in months) delete months[k]; for (const k in asked) delete asked[k]; st.d = ''; };
  function save(id, x, m = dayOf(x.s).slice(0, 7)) {
    months[m] = {...months[m], [id]: x}; need(m);
    setDoc(ref(m), {e: {[id]: x}}, {mergeFields: [new FieldPath('e', id)]}).catch(failed);
  }
  const wipe = (id, m) => save(id, null, m), strip = ({id, run, e, ...x}) => x;
  const running = () => list('now').sort((a, b) => a.s - b.s);
  const all = () => Object.values(months).flatMap(m => Object.entries(m).filter(e => e[1]).map(([id, x]) => ({id, ...x})));
  const on = d => { need(d.slice(0, 7)); const now = Date.now(); return [...all(), ...running().map(x => ({...x, e: Math.max(now, x.s + MIN), run: 1}))].filter(x => dayOf(x.s) === d).sort((a, b) => a.s - b.s || a.e - b.e); };
  const known = n => all().filter(x => same(x.n) === same(n)).sort((a, b) => b.s - a.s)[0];

  /* ---- sums ---- */
  // Time covered at all, and time covered by two or more things
  function cover(x) {
    const p = x.flatMap(e => [[e.s, 1], [e.e, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); let n = 0, last = 0, one = 0, two = 0;
    for (const [t, k] of p) { if (n > 0) one += t - last; if (n > 1) two += t - last; n += k; last = t; }
    return [Math.round(one / MIN), Math.round(two / MIN)];
  }
  function gaps(d, x) {
    const past = d < T(), sl = D().slh?.[d], sn = D().slh?.[plus(d, 1)], late = b => b < 720 ? b + 1440 : b, b0 = day(d).getTime();
    const from = Math.min(b0 + (sl ? sl.w : night(plus(d, -1)).w) * MIN, x[0]?.s ?? Infinity), end = past ? Math.max(b0 + (sn ? late(sn.b) : night(d).b) * MIN, ...x.map(e => e.e)) : Date.now(), out = [];
    let at0 = from; for (const e of [...x, {s: end, e: end}]) { if (e.s - at0 >= 5 * MIN) out.push({s: flat(at0), e: flat(e.s), gap: 1}); at0 = Math.max(at0, e.e); }
    return out;
  }
  const rates = () => { const x = list('lrt'); return (x.length ? x : Object.entries(RATE0).map(([id, [n, c, off]], o) => ({id, n, c, o, ...(off ? {off} : {})}))).sort((a, b) => (a.o || 0) - (b.o || 0)); };
  const own = () => list('lrt').length ? [] : rates().map(({id, ...x}) => [['lrt', id], x]);
  const used = x => rates().filter(r => !r.off || x?.r?.[r.id]);

  /* ---- start and stop ---- */
  function start(n, a, i) {
    n = cap(n); if (!n) return;
    const old = running(), stop = st.also ? [] : old, now = flat(Date.now()), id = nid(), k = known(n);
    const x = clean({n, a: a || k?.a || '', i: i || k?.i || '', s: now});
    stop.forEach(o => save(o.id, {...strip(o), e: Math.max(now, o.s + MIN)}));
    put([['now', id], x], ...stop.map(o => [['now', o.id], null])); st.also = false; st.a = ''; st.d = ''; buzz(); draw();
    say(stop.length ? 'Switched to ' + n : 'Started', () => { put([['now', id], null], ...stop.map(({id: q, ...o}) => [['now', q], o])); stop.forEach(o => wipe(o.id, dayOf(o.s).slice(0, 7))); draw(); });
  }
  function end(id) {
    const o = running().find(x => x.id === id); if (!o) return;
    save(id, {...strip(o), e: Math.max(flat(Date.now()), o.s + MIN)}); put([['now', id], null]); buzz(); draw(); edit(id, true);
  }

  /* ---- the sheet for adding, changing and rating ---- */
  const find = id => { const r = running().find(x => x.id === id); return r ? {...r, run: 1} : all().find(x => x.id === id); };
  const dots = r => { const v = dr.r[r.id] || 0; return `<div class="tgr" style="--c:${HUE.includes(r.c) ? r.c : HUE[0]}" data-r="${r.id}"><b>${esc(r.n)}</b><span>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-a="tgR" data-v="${r.id}|${n}" aria-pressed="${v === n}" aria-label="${esc(r.n)}, ${n} of 5"><i class="${n <= v ? 'on' : ''}"></i></button>`).join('')}</span><em>${v || '–'}</em></div>`; };
  const rate = x => `<div class="tgrs">${used(x).map(dots).join('')}</div><div class="row tgn"><small>Leave blank if it doesn’t apply</small><button type="button" class="link small" data-a="tgL">Change ratings</button></div>`;
  function edit(id, done) {
    const x = id ? find(id) : dr; if (!x) return;
    dr = {...x, id, r: {...x.r}, d: x.s ? dayOf(x.s) : cur(), done};
    if (done) return open('How was it?', `<form class="frm" data-f="tgForm"><div class="nx" style="--k:${col(x.a)}">${badge(x)}<span><b>${esc(x.n)}</b><small>${clock(x.s)} to ${clock(x.e)}, ${dur(len(x))}</small></span></div>${rate(x)}<div class="acts2"><button type="button" class="btn soft" data-a="tgE" data-v="${id}">Edit</button><button class="btn">Done</button></div></form>`);
    open(id ? 'Edit' : 'What did you do?', `<form class="frm" data-f="tgForm"><label>Activity<input name="n" required maxlength="80" autocomplete="off" list="tgk" value="${esc(x.n || '')}" placeholder="Trivia, dinner, cousins"></label><datalist id="tgk">${recent(30).map(q => `<option value="${esc(q.n)}">`).join('')}</datalist>
      <div class="two"><label>From<input name="s" type="time" required value="${m2t(mins(x.s))}"></label><label>Until<input name="e" type="time" value="${x.e && !x.run ? m2t(mins(x.e)) : ''}"></label></div><p class="mute tgh">${dr.d === T() ? 'Leave Until empty if you’re still doing it.' : nice(dr.d)}</p>
      <div>Space<div class="kinds">${[['', 'None', 'minus'], ...Object.entries(WHERE).map(([k, l]) => [k, l, icon(k)])].map(([k, l, i]) => `<label><input type="radio" name="a" value="${k}" ${k === (WHERE[x.a] ? x.a : '') ? 'checked' : ''}><span>${ic(i)}${esc(l)}</span></label>`).join('')}</div></div>
      ${id ? '' : '<label>Doing something else too?<input name="also" maxlength="160" autocomplete="off" placeholder="Listening to music, chatting"></label>'}
      <div>How was it?${rate(x)}</div><label>Note<input name="no" maxlength="200" autocomplete="off" value="${esc(x.no || '')}" placeholder="Optional"></label>
      <div class="acts2">${id ? '<button type="button" class="btn soft" data-a="tgX">Delete</button>' : ''}<button class="btn">Save</button></div></form>`);
  }
  function submit(f) {
    const {id, d, run, done} = dr, r = Object.fromEntries(Object.entries(dr.r).filter(e => e[1])), old = id && find(id);
    if (done) { if (!old) return bye(); const {id: _, ...x} = old; save(id, clean({...x, r: Object.keys(r).length ? r : null})); bye(); return say(Object.keys(r).length ? 'Saved' : 'Logged'); }
    // Untouched times keep their exact start and end
    const s = old && m2t(mins(old.s)) === f.s ? old.s : at(d, t2m(f.s)); let e = f.e ? (old && !run && m2t(mins(old.e)) === f.e ? old.e : at(d, t2m(f.e))) : null;
    if (s > Date.now()) return say('That start time hasn’t happened yet.');
    if (e != null && e <= s) return say('Until should be after From.');
    if (e != null && e > Date.now() + MIN) return say('That end time hasn’t happened yet.');
    if (e == null && d !== T()) return say('Add when it ended.');
    const x = clean({n: cap(f.n), a: f.a, i: old?.i, s, e, r: Object.keys(r).length ? r : null, no: f.no}), key = id || nid(), m0 = old && !run && dayOf(old.s).slice(0, 7), m1 = dayOf(s).slice(0, 7), ch = [];
    if (e == null) { ch.push([['now', key], x]); if (old && !run) wipe(key, m0); }
    else { if (m0 && m0 !== m1) wipe(key, m0); save(key, x); if (run) ch.push([['now', key], null]); }
    for (const n of (f.also || '').split(',').map(cap).filter(Boolean)) { const k = known(n), y = clean({n, a: k?.a, i: k?.i, s, e}); if (e == null) ch.push([['now', nid()], y]); else save(nid(), y); }
    if (ch.length) put(...ch); bye(); say('Saved');
  }
  const recent = n => { const seen = {}, o = []; for (const x of all().sort((a, b) => b.s - a.s)) if (!seen[same(x.n)]) { seen[same(x.n)] = 1; o.push(x); if (o.length >= n) break; } return o; };

  /* ---- the page ---- */
  const live1 = x => `<div class="li tgo" style="--k:${col(x.a)}">${badge(x)}<button class="tx" data-a="tgE" data-v="${x.id}"><b>${esc(x.n)}</b><small>Since ${clock(x.s)}</small></button><strong>${dur(Math.max(0, Math.floor((Date.now() - x.s) / MIN)))}</strong><button class="btn" data-a="tgS" data-v="${x.id}">Stop</button></div>`;
  function starter() {
    const r = running(), names = new Set(r.map(x => same(x.n))), n = mins(Date.now()), d = iso(new Date()), plan = live(d).filter(e => !e.ready && e.s <= n && e.e > n).map(e => ({n: e.n, a: e.a, i: e.i}));
    const seen = new Set(), chips = [...plan, ...recent(8)].filter(x => !names.has(same(x.n)) && !seen.has(same(x.n)) && seen.add(same(x.n))).slice(0, 6);
    return `<section class="card tgc">${r.length ? `<div class="lis">${r.map(live1).join('')}</div><div class="seg" style="--n:2;--i:${st.also ? 1 : 0}"><button data-a="tgM" data-v="" aria-pressed="${!st.also}">Switch to</button><button data-a="tgM" data-v="1" aria-pressed="${st.also}">Also doing</button></div>` : '<h2>What are you doing?</h2>'}
      <form class="quick" data-f="tgGo"><input name="q" placeholder="${r.length ? st.also ? 'At the same time…' : 'Next thing…' : 'Right now I’m…'}" maxlength="80" autocomplete="off" aria-label="What are you doing"><button class="btn">Start</button></form>
      <div class="tgsp" role="group" aria-label="Space">${Object.entries(WHERE).map(([k, l]) => `<button data-a="tgA" data-v="${k}" style="--c:${C(k)[1]}" aria-pressed="${st.a === k}" aria-label="${esc(l)}" title="${esc(l)}">${ic(icon(k))}</button>`).join('')}<small>${st.a ? esc(WHERE[st.a]) : 'No space'}</small></div>
      ${chips.length ? `<div class="tgch">${chips.map(x => `<button data-a="tgQ" data-v="${esc(JSON.stringify([x.n, x.a || '', x.i || '']))}" style="--c:${col(x.a)}">${ic(sign(x))}${esc(x.n)}</button>`).join('')}</div>` : ''}</section>`;
  }
  // The whole day on one line, 4 AM to 4 AM. Things done together sit in two rows.
  function bar(d, x) {
    const z = at(d, 240), rows = [], X = t => Math.max(0, Math.min(100, (t - z) / 864e3));
    const seg = x.map(e => { let r = rows.findIndex(t => t <= e.s); if (r < 0) r = rows.length; rows[r] = e.e; return {...e, r}; }), n = Math.max(1, rows.length);
    return `<div class="tgb"><div>${seg.map(e => `<i title="${esc(e.n)}" style="left:${X(e.s).toFixed(2)}%;width:${Math.max(.6, X(e.e) - X(e.s)).toFixed(2)}%;top:${e.r / n * 100}%;height:${100 / n}%;--c:${col(e.a)}"></i>`).join('')}</div><p>${['4 AM', '10 AM', '4 PM', '10 PM', '4 AM'].map(t => `<span>${t}</span>`).join('')}</p></div>`;
  }
  const row = (e, x) => {
    const w = x.filter(o => o.id !== e.id && Math.min(o.e, e.e) - Math.max(o.s, e.s) >= MIN).map(o => o.n), n = Object.values(e.r || {}).filter(Boolean).length;
    return `<button class="li tge" data-a="tgE" data-v="${e.id}">${badge(e)}<span><b>${esc(e.n)}</b><small>${clock(e.s)} to ${e.run ? 'now' : clock(e.e)}${w.length ? `<br>with ${esc(w.slice(0, 2).join(', '))}${w.length > 2 ? ' and more' : ''}` : ''}</small></span><span class="tgd"><strong>${dur(len(e))}</strong>${e.run || n ? '' : '<small>Rate</small>'}</span></button>`;
  };
  function stats() {
    const d = cur(), k = st.r, ds = k === 'd' ? [d] : k === 'w' ? Array.from({length: 7}, (_, i) => plus(monday(d), i)) : Array.from({length: 30}, (_, i) => plus(d, i - 29));
    const by = ds.map(q => on(q)), x = by.flat(), sums = by.map(cover), a = sums.reduce((s, q) => s + q[0], 0), b = sums.reduce((s, q) => s + q[1], 0);
    const seg = `<div class="seg" style="--n:3;--i:${'dwm'.indexOf(k)}">${[['d', 'Day'], ['w', 'Week'], ['m', '30 days']].map(([v, l]) => `<button data-a="tgP" data-v="${v}" aria-pressed="${k === v}">${l}</button>`).join('')}</div>`;
    const group = f => { const o = {}; for (const e of x) { const g = f(e); (o[g] = o[g] || []).push(e); } return Object.entries(o).map(([g, l]) => ({g, l, m: l.reduce((s, e) => s + len(e), 0)})).sort((p, q) => q.m - p.m); };
    const sp = group(e => WHERE[e.a] ? e.a : ''), ac = group(e => same(e.n)), top = Math.max(1, sp[0]?.m || 1), line = (c, i, n, r, w) => `<div style="--c:${c}"><span class="badge" style="background:var(--c)">${ic(i)}</span><span><b>${esc(n)}</b><small>${r}</small><span class="bar"><i style="width:${w}%"></i></span></span></div>`;
    // Averages count longer activities more, and skip anything left blank
    const rt = rates().map(r => { const l = x.filter(e => e.r?.[r.id]), m = l.reduce((s, e) => s + len(e), 0); if (!l.length) return null; const best = ac.map(g => { const q = g.l.filter(e => e.r?.[r.id]); return q.length && {n: q.at(-1).n, v: q.reduce((s, e) => s + e.r[r.id], 0) / q.length, m: g.m}; }).filter(Boolean).sort((p, q) => q.v - p.v || q.m - p.m)[0]; return {r, v: l.reduce((s, e) => s + e.r[r.id] * len(e), 0) / m, best}; }).filter(Boolean);
    return `<div class="sec tgw"><h2>Where it went</h2>${seg}</div>${x.length ? `<div class="card sts">${tiles3([[dur(a), 'Logged'], [b ? dur(b) : '–', 'Multitasking'], [String(ac.length), ac.length === 1 ? 'Activity' : 'Activities']])}<div class="rst tgl">${sp.map(q => line(col(q.g), WHERE[q.g] ? icon(q.g) : 'minus', WHERE[q.g] || 'No space', dur(q.m), q.m / top * 100)).join('')}</div></div>
      <div class="tgtwo"><div><div class="sec"><h2>Took the most time</h2></div><div class="card"><ol class="tgt">${ac.slice(0, 5).map(q => { const e = q.l.at(-1); return `<li><i style="background:${col(e.a)}"></i><b>${esc(e.n)}</b><small>${dur(q.m)}</small></li>`; }).join('')}</ol></div></div>
      ${rt.length ? `<div><div class="sec"><h2>How it felt</h2></div><div class="card tgf">${rt.map(({r, v, best}) => `<div style="--c:${HUE.includes(r.c) ? r.c : HUE[0]}"><p><b>${esc(r.n)}</b><small>${v.toFixed(1).replace('.0', '')} of 5</small></p><div class="bar"><i style="width:${v * 20}%"></i></div>${ac.length > 1 ? `<small>Highest: ${esc(best.n)}</small>` : ''}</div>`).join('')}</div></div>` : ''}</div>` : '<div class="card"><p class="mute">Log something to see where your time goes.</p></div>'}`;
  }
  function page() {
    const t = T(), d = cur(), x = on(d), w = monday(d), rows = [...x, ...gaps(d, x)].sort((a, b) => a.s - b.s || (a.gap ? 1 : 0) - (b.gap ? 1 : 0));
    if (st.r === 'm') need(plus(d, -29).slice(0, 7)); if (st.r === 'w') need(w.slice(0, 7)); need(plus(t, -20).slice(0, 7));
    const strip7 = `<div class="jwk"><button class="round" data-a="tgD" data-v="${plus(w, -7)}" aria-label="Week before">${ic('left')}</button><div>${Array.from({length: 7}, (_, i) => plus(w, i)).map((q, i) => `<button data-a="tgD" data-v="${q}" ${q > t ? 'disabled' : ''} aria-pressed="${q === d}" aria-label="${nice(q)}"><small>${'MTWTFSS'[i]}</small><i style="${q <= t && on(q).length ? 'background:var(--tg)' : ''}">${day(q).getDate()}</i></button>`).join('')}</div><button class="round" data-a="tgD" data-v="${plus(w, 7) > t ? t : plus(w, 7)}" ${plus(w, 7) > t ? 'disabled' : ''} aria-label="Week after">${ic('right')}</button></div>`;
    return `<div class="hop"><button class="back" data-a="tab" data-v="today" aria-label="Back to Today">${ic('left')}</button><h1>Time log</h1></div><p class="fct">What you actually did, to the minute</p>${strip7}<div class="tgcols"><div>${d === t ? starter() : ''}
      <div class="sec"><h2>${d === t ? 'Today so far' : nice(d)}</h2><button class="link small" data-a="tgN">+ Add</button></div>${x.length ? bar(d, x) : ''}<div class="lis">${rows.map(e => e.gap ? `<button class="tgg" data-a="tgG" data-v="${e.s}|${e.e}"><span><b>${clock(e.s)} to ${clock(e.e)}</b><small>${dur(len(e))} not logged</small></span>${ic('plus')}</button>` : row(e, x)).join('')}</div></div><div>${stats()}</div></div>`;
  }
  function card() {
    const r = running(), x = r[0];
    return `<div class="ntc tgq" ${x ? `style="--k:${col(x.a)}"` : ''}><button data-a="tab" data-v="log">${x ? badge(x) : ic('alarm-clock')}<span><b>${x ? esc(x.n) : 'What are you doing?'}</b><small>${x ? dur(Math.max(0, Math.floor((Date.now() - x.s) / MIN))) + ' so far' + (r.length > 1 ? `, and ${r.length - 1} more` : '') : 'Start your time log'}</small></span></button>${x ? r.length === 1 ? `<button class="btn soft" data-a="tgS" data-v="${x.id}">Stop</button>` : '' : ic('right')}</div>`;
  }

  /* ---- buttons ---- */
  const still = f => { const y = scrollY; f(); draw(); scrollTo(0, y); };
  const fRate = x0 => { const x = x0 || {c: HUE[rates().length % HUE.length]}; form(x0 ? 'Rating' : 'New rating', [['n', 'What do you want to rate?', 'text', x.n, 'required maxlength="24" placeholder="Meaningful, stressful, social…"'], ['c', 'Colour', 'pick', HUE.includes(x.c) ? x.c : HUE[0], HUE], ...x0 ? [['on', 'Ask me about this', 'sw', !x.off]] : []], f => { put(...own().filter(c => c[0][1] !== x0?.id), [['lrt', x0 ? x0.id : nid()], clean({n: f.n, c: f.c, o: x.o ?? Date.now(), off: x0 && !f.on ? 1 : ''})]); return A.tgL; }); };
  Object.assign(A, {
    tgM(v) { still(() => st.also = !!v); }, tgA(v) { const q = document.querySelector('[data-f=tgGo] input')?.value; still(() => st.a = st.a === v ? '' : v); const i = document.querySelector('[data-f=tgGo] input'); if (i && q) i.value = q; },
    tgQ(v) { const [n, a, i] = JSON.parse(v); start(n, a, i); }, tgS: end, tgE(v) { edit(v); }, tgP(v) { still(() => st.r = v); }, tgD(v) { still(() => st.d = v === T() ? '' : v); },
    tgG(v) { const [s, e] = v.split('|').map(Number); dr = {s, e}; edit(); },
    tgN() { const d = cur(), l = on(d).at(-1), now = flat(Date.now()), e = d === T() ? now : at(d, 780); dr = {s: Math.min(l && l.e < e ? l.e : e - 36e5, e - MIN), e}; edit(); },
    tgR(v) { const [k, n] = v.split('|'); dr.r[k] = dr.r[k] === +n ? 0 : +n; const e = document.querySelector(`.tgr[data-r="${k}"]`), r = rates().find(q => q.id === k); if (e && r) { e.outerHTML = dots(r); document.querySelector(`.tgr[data-r="${k}"] [data-v="${v}"]`)?.focus({preventScroll: true}); } buzz(); },
    tgL() { open('What I rate', `<p class="mute">Tap one to rename it, or turn it on or off.</p><div class="lis">${rates().map(x => `<button class="li" data-a="tgLe" data-v="${x.id}"><span class="badge" style="background:${HUE.includes(x.c) ? x.c : HUE[0]}">${ic(x.off ? 'minus' : 'check')}</span><span><b>${esc(x.n)}</b>${x.off ? '<small>Off</small>' : ''}</span>${ic('pen')}</button>`).join('')}</div><button class="addb" data-a="tgLn">+ Add something to rate</button><button class="btn wide" data-a="tgB">Done</button>`); },
    tgLe(v) { fRate(rates().find(x => x.id === v)); }, tgLn() { fRate(); },
    tgB() { if (dr?.id && find(dr.id)) { const k = dr; edit(k.id, k.done); dr.r = k.r; for (const r of used(k)) { const e = document.querySelector(`.tgr[data-r="${r.id}"]`); if (e) e.outerHTML = dots(r); } } else bye(); },
    tgX() { const x = find(dr.id); if (!x) return bye(); const {id, run, ...o} = x, m = dayOf(x.s).slice(0, 7); if (run) put([['now', id], null]); else wipe(id, m); bye(); say(x.n + ' removed', () => { if (run) put([['now', id], o]); else save(id, o, m); draw(); }); }
  });
  return {page, card, start: q => start(q, st.a), submit, reset, warm: () => need(T().slice(0, 7)), running};
}
