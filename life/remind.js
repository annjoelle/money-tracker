/* Reminders. This works out what to say and when, and hands that list to the small sender in your own Google account (sender.gs).
   The sender passes each one to your phone at the right minute, so alerts arrive while the app is closed.
   set.push holds the sender's address and set.nt what you want to hear about. Both sync between your devices. */
const DAYS_AHEAD = 10, STORE = 'life-remind', LINK = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;
export default function reminders(h) {
  const {A, set, put, say, open, draw, list, live, spans, doses, mlog, sleep, night, opt, ic, esc, tm, plus, today, day, SP, ready} = h;
  const nt = () => ({task: 1, plan: 1, hour: 1, every: 60, med: 1, from: sleep().w, to: sleep().b % 1440, ...set().nt});
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const cfg = () => set().push, here = () => localStorage.getItem('life-push') || '', on = () => !!cfg() && can && Notification.permission === 'granted' && here() === cfg().url;
  const names = x => x.length > 3 ? x.slice(0, 2).join(', ') + ' and ' + (x.length - 2) + ' more' : x.length > 1 ? x.slice(0, -1).join(', ') + ' and ' + x.at(-1) : x[0];
  const span = m => m < 60 ? m + ' min' : Math.floor(m / 60) + (m < 120 ? ' hour' : ' hours') + (m % 60 ? ' ' + m % 60 + ' min' : '');
  const hourly = m => tm(m).replace(':00', '');

  // Everything there is to say from today on. t is when, g keeps one of each on screen, k is a task you can tick, h marks a time check.
  function plan() {
    const o = nt(), out = [], T = today(), going = list('now').sort((a, b) => a.s - b.s), open1 = list('tk').filter(t => !t.done && !t.ar);
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const d = plus(T, i), base = day(d).getTime(), add = (m, n, b, g, x) => out.push({t: base + m * 60000, n, b, g, ...x});
      const ev = live(d), due = open1.filter(t => t.due === d), n0 = night(d), n1 = night(plus(d, -1));
      if (o.plan) for (const e of ev) {
        const g = e.id + d;
        if (e.ready) {
          const go = e.c.s - (set().commute ?? 30);
          if (go > e.s) add(e.s, 'Time to get ready', `${e.c.n} is at ${tm(e.c.s)}. Leave at ${tm(go)}.`, g);
          if (go < e.c.s) add(go, 'Time to leave', `${e.c.n} is at ${tm(e.c.s)}${e.c.r ? ', ' + e.c.r : ''}.`, g);
        } else add(e.s - 10, e.n + ' in 10 min', tm(e.s) + (e.c?.r ? ', ' + e.c.r : e.onl ? ', online' : ''), g);
      }
      if (o.task) {
        for (const t of due) if (t.s != null) { add(t.s - 60, t.t, 'Due in 1 hour', 'tk' + t.id, {k: t.id}); add(t.s, t.t, 'Due now', 'tk' + t.id, {k: t.id}); }
        const all = spans(d).map(e => e.n), one = due.length === 1 && !all.length ? {k: due[0].id} : {};
        if (due.length || all.length) add(n1.w + 15, due.length ? due.length + (due.length > 1 ? ' things' : ' thing') + ' for today' : 'Today', names([...all, ...due.map(t => t.t)]), 'am', one);
        const left = due.filter(t => t.s == null), next = [...open1.filter(t => t.due === plus(d, 1)).map(t => t.t), ...spans(plus(d, 1)).map(e => e.n)];
        if (left.length) add(n0.b - 120, 'Still open today', names(left.map(t => t.t)) + '. Do it, move it or let it go.', 'pm', left.length === 1 ? {k: left[0].id} : {});
        if (next.length) add(n0.b - 90, 'Tomorrow', names(next), 'pm2');
      }
      // No medicine names here, since other people can see a phone screen
      if (o.med) for (const t of new Set(doses(d).filter(z => mlog(d)[z.k] == null).map(z => z.t))) add(t, 'Time for your medicine', 'Tap to tick it off', 'med');
      if (o.hour) {
        for (let m = 0; m < 1440; m += +o.every) {
          if (o.from < o.to ? m < o.from || m >= o.to : m < o.from && m >= o.to) continue;
          if (ev.some(e => e.c && !e.ready && e.s <= m && e.e > m)) continue;
          const now = ev.filter(e => !e.ready && e.s <= m && e.e > m).pop(), nx = ev.find(e => !e.ready && e.s > m), bed = m < n1.w && n1.b > 1440 ? n1.b - 1440 : n0.b;
          // While something is being timed, say how long it has been. After 12 hours it was probably forgotten.
          const t = base + m * 60000, run = going.filter(x => x.s < t && t - x.s < 432e5);
          add(m, 'It’s ' + hourly(m), run.length ? `${names(run.map(x => x.n))}, ${span(Math.max(1, Math.round((t - run[0].s) / 60000)))} so far` : now ? `${now.n} until ${tm(now.e)}` : nx && nx.s <= bed ? `${span(nx.s - m)} until ${nx.n}` : bed > m ? `${span(bed - m)} until bedtime` : 'Time to rest soon?', 'hour', {h: 1});
        }
        add(n0.b - 30, 'Bedtime in 30 min', 'Start winding down', 'hour', {h: 1});
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /* ---- talking to the sender ---- */
  async function ask(o, url = cfg().url, key = cfg().key, keep) {
    // Plain text keeps the browser from asking permission first, which Google's scripts can't answer
    const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({key, ...o}), keepalive: !!keep}), q = await r.json();
    if (!q.ok) throw new Error(q.why); return q;
  }
  let timer = 0, tried = 0;
  const mark = l => cfg().url.slice(-24) + '|' + today() + '|' + JSON.stringify(l).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) + '|' + l.length;
  async function send(keep) {
    clearTimeout(timer); timer = 0;
    if (!ready() || !cfg() || !navigator.onLine) return;
    const l = plan(), m = mark(l); if (localStorage.getItem('life-sent') === m) return;
    tried = Date.now();
    const body = l.filter(x => x.t > Date.now() - 180000), small = keep && JSON.stringify(body).length > 50000 ? body.slice(0, 250) : body;
    try { await ask({op: 'sync', list: small, open: list('tk').filter(t => !t.done && !t.ar).map(t => t.id)}, undefined, undefined, keep); if (small === body) localStorage.setItem('life-sent', m); }
    catch (e) { console.info('Reminders not updated yet:', e.message); }
  }
  const later = () => { if (cfg() && !timer) timer = setTimeout(send, 3000); };
  const flush = () => { if (timer) send(true); };
  const minute = () => { if (cfg() && Date.now() - tried > 300000) later(); };

  /* ---- this phone or laptop ---- */
  const raw = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function join() {
    const w = await navigator.serviceWorker.ready, k = raw(cfg().pub);
    let s = await w.pushManager.getSubscription();
    if (s && sub64(s.options.applicationServerKey || []) !== cfg().pub) { await s.unsubscribe(); s = null; }
    s = s || await w.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: k});
    await ask({op: 'sub', sub: {endpoint: s.endpoint, p256dh: sub64(s.getKey('p256dh')), auth: sub64(s.getKey('auth'))}});
    // The background part of the app needs the address for "In 10 min"
    await (await caches.open(STORE)).put('sender', new Response(JSON.stringify({url: cfg().url, key: cfg().key})));
    localStorage.setItem('life-push', cfg().url); localStorage.setItem('life-joined', today());
  }
  // Phones sometimes renew their address, so check in once a day
  const wake = () => { if (on() && localStorage.getItem('life-joined') !== today()) join().catch(() => {}); later(); };

  /* ---- screens ---- */
  const sw = (k, l, u, v) => `<label class="sw rsw"><span><b>${l}</b><small>${u}</small></span><input type="checkbox" data-nt="${k}" ${v ? 'checked' : ''}><i></i></label>`;
  const step = (n, t, x = '') => `<li><i>${n}</i><div><b>${t}</b>${x}</div></li>`;
  const setup = () => `<p class="mute">Your phone needs a small helper to ring while the app is closed. It’s free, lives in your own Google account, and takes about 5 minutes. Do this once, on your laptop.</p><ol class="stps">
    ${step(1, 'Copy the helper code', '<button class="btn soft" data-a="ntCode">Copy code</button>')}
    ${step(2, 'Open a new Google script', '<p class="mute">Delete what’s in the box, paste the code, then press Ctrl and S to save.</p><button class="btn soft" data-a="go" data-v="https://script.google.com/home/projects/create">Open Google Apps Script</button>')}
    ${step(3, 'Press Deploy, then New deployment', '<p class="mute">Press the gear and choose <b>Web app</b>. Set Execute as to <b>Me</b> and Who has access to <b>Anyone</b>, then press Deploy.</p>')}
    ${step(4, 'Allow it', '<p class="mute">Google warns that it hasn’t checked the app, because it’s your own. Press Advanced, then Go to the project, then Allow.</p>')}
    ${step(5, 'Paste the Web app URL here', '<form class="frm" data-f="ntUrl"><input name="u" type="url" required placeholder="https://script.google.com/…/exec" autocomplete="off" aria-label="Web app URL"><button class="btn">Connect</button></form>')}</ol>`;
  function sheet() {
    const o = nt(), c = cfg(), T = Array.from({length: 24}, (_, i) => i * 60), times = (k, v) => `<select data-nt="${k}">${(T.includes(v) ? T : [...T, v].sort((a, b) => a - b)).map(m => `<option value="${m}" ${m === v ? 'selected' : ''}>${tm(m)}</option>`).join('')}</select>`;
    if (!c) return open('Reminders', setup());
    const dev = on() ? '' : !can ? '<p class="mute">This browser can’t show reminders. Use the Life Tracker you installed with Chrome.</p>' : Notification.permission === 'denied' ? '<p class="mute">Notifications are blocked here. On your phone, hold the Life Tracker icon, tap the i, then Notifications, and allow them. Then come back.</p>' : '<button class="btn wide" data-a="ntOn">Turn on for this device</button>';
    open('Reminders', `${dev || `<div class="li"><span class="badge" style="background:${SP.per[1]}">${ic('check')}</span><span><b>On for this device</b></span><button class="link small" data-a="ntOff">Turn off</button></div>`}
      <p class="grp">Tell me about</p><div class="opts2">${sw('task', 'Tasks', 'Morning list, due times, and what’s left at night', o.task)}${sw('plan', 'Classes and plans', 'Get ready, time to leave, or 10 min before', o.plan)}${list('med').length ? sw('med', 'Medicine times', 'Shown without the name', o.med) : ''}${sw('hour', 'Time check', 'So hours don’t slip by. Quiet in class', o.hour)}</div>
      ${o.hour ? `<div class="frm"><label>How often<select data-nt="every">${[[30, 'Every 30 minutes'], [60, 'Every hour'], [120, 'Every 2 hours']].map(([v, l]) => `<option value="${v}" ${v === +o.every ? 'selected' : ''}>${l}</option>`).join('')}</select></label><div class="two"><label>From${times('from', o.from)}</label><label>Until${times('to', o.to)}</label></div></div>` : ''}
      ${on() ? '<button class="btn wide" data-a="ntTest">Send a test</button>' : ''}<button class="addb" data-a="ntAgain">Set up the helper again</button>`);
  }
  document.addEventListener('change', e => { const k = e.target.dataset?.nt; if (!k) return; put([['set', 'nt', k], e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : +e.target.value]); if (k === 'hour') { const y = document.querySelector('#dlg').scrollTop; sheet(); document.querySelector('#dlg').scrollTop = y; } later(); });
  const busy = (b, t) => { if (b) { b.disabled = true; b.textContent = t; } };
  Object.assign(A, {
    nt: sheet, ntAgain() { open('Reminders', setup()); },
    async ntCode() { try { const r = await fetch('sender.gs?v=14'); if (!r.ok) throw 0; await navigator.clipboard.writeText(await r.text()); say('Copied. Now step 2.'); } catch { say('Couldn’t copy. Try again in Chrome.'); } },
    async ntOn(_, b) {
      busy(b, 'Turning on…');
      try { if (await Notification.requestPermission() !== 'granted') { sheet(); return say('Notifications weren’t allowed.'); } await join(); await send(); draw(); sheet(); say('Reminders are on'); }
      catch (e) { console.info(e); sheet(); say('That didn’t work. Check your connection and try again.'); }
    },
    async ntOff() {
      try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await ask({op: 'unsub', endpoint: s.endpoint}).catch(() => {}); await s.unsubscribe(); } } catch {}
      localStorage.removeItem('life-push'); draw(); sheet(); say('Off for this device');
    },
    async ntTest(_, b) { busy(b, 'Sending…'); let m; try { const q = await ask({op: 'test', item: {t: Date.now(), n: 'It works!', b: 'Your reminders will look like this.', g: 'test'}}); m = q.sent ? 'Sent. It should pop up in a moment.' : 'The helper couldn’t reach your phone. Turn reminders off and on again.'; } catch { m = 'Couldn’t reach the helper. Check your connection.'; } sheet(); say(m); },
    ntHide() { localStorage.setItem('life-nthide', '1'); draw(); }
  });
  async function connect(u, b) {
    u = u.trim(); if (!LINK.test(u)) return say('That link should start with script.google.com and end in /exec.');
    busy(b, 'Connecting…');
    try {
      const old = cfg()?.url === u ? cfg() : null, k = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
      const key = old?.key || sub64(crypto.getRandomValues(new Uint8Array(24))), q = await ask({op: 'hello', pub: sub64(await crypto.subtle.exportKey('raw', k.publicKey)), prv: (await crypto.subtle.exportKey('jwk', k.privateKey)).d}, u, key);
      put([['set', 'push'], {url: u, key, pub: q.pub}]); localStorage.removeItem('life-sent'); later(); draw(); sheet(); say('Connected. Now open the app on your phone.');
    } catch (e) { if (b) { b.disabled = false; b.textContent = 'Connect'; } say(e.message === 'key' ? 'That helper belongs to an older setup. Make a new script.' : 'Couldn’t connect. Check that access is set to Anyone.'); }
  }
  const card = () => on() || localStorage.getItem('life-nthide') || !can ? '' : `<div class="ntc"><button data-a="nt">${ic('bell')}<span><b>Turn on reminders</b><small>${cfg() ? 'One tap on this device' : 'Tasks, classes and a time check'}</small></span></button><button class="round" data-a="ntHide" aria-label="Hide this"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
  const row = () => opt('nt', '', 'bell', SP.work[1], 'Reminders', on() ? 'On for this device' : 'Off for this device');
  return {plan, later, flush, minute, wake, card, row, connect, sheet};
}
