/* Life Tracker reminders. This runs in your own Google account (script.google.com).
   The app hands it a list of what to say and when. Once a minute it checks the list and sends what is due to your phone.
   Messages are locked with your phone's own key, so nobody in between can read them. */
const props = () => PropertiesService.getScriptProperties();
const reply = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
function doGet() { return reply({ok: true, app: 'life-reminders'}); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const q = JSON.parse(e.postData.contents), p = props(), key = p.getProperty('key');
    if (typeof q.key !== 'string' || q.key.length < 20) return reply({ok: false, why: 'key'});
    if (key && key !== q.key) return reply({ok: false, why: 'key'});
    if (q.op === 'hello') {
      // The first app to connect owns this sender
      if (!key) p.setProperties({key: q.key, pub: q.pub, prv: q.prv, last: String(Date.now())});
      startTimer();
      return reply({ok: true, pub: p.getProperty('pub')});
    }
    if (!key) return reply({ok: false, why: 'new'});
    if (q.op === 'sub') { const s = subs().filter(x => x.endpoint !== q.sub.endpoint); s.push(q.sub); saveSubs(s.slice(-6)); }
    if (q.op === 'unsub') saveSubs(subs().filter(x => x.endpoint !== q.endpoint));
    if (q.op === 'sync') { saveList(q.list || []); saveMore(more().filter(x => !x.k || (q.open || []).includes(x.k))); }
    if (q.op === 'later') saveMore(more().filter(x => x.g !== q.item.g).concat(q.item).slice(-20));
    if (q.op === 'test') return reply({ok: true, sent: sendAll([q.item])});
    return reply({ok: true});
  } catch (err) {
    return reply({ok: false, why: String(err && err.message || err)});
  } finally { lock.releaseLock(); }
}

function startTimer() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'tick')) ScriptApp.newTrigger('tick').timeBased().everyMinutes(1).create();
}

function tick() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    const all = props().getProperties(), now = Date.now(), last = +all.last || now - 60000;
    const list = readList(all), late = JSON.parse(all.more || '[]');
    const fresh = x => now - x.t < (x.h ? 6 : 60) * 60000;
    const due = list.filter(x => x.t > last && x.t <= now).concat(late.filter(x => x.t <= now)).filter(fresh);
    if (late.some(x => x.t <= now)) saveMore(late.filter(x => x.t > now));
    // Marked as done before sending, so a slow send can never repeat
    if (due.length) props().setProperty('last', String(now));
    if (due.length) sendAll(due);
  } finally { lock.releaseLock(); }
}

/* ---- what is saved. One saved value holds 9 KB at most, so the list is kept in pieces ---- */
const subs = () => JSON.parse(props().getProperty('subs') || '[]');
const saveSubs = s => props().setProperty('subs', JSON.stringify(s));
const more = () => JSON.parse(props().getProperty('more') || '[]');
const saveMore = s => props().setProperty('more', JSON.stringify(s));
function readList(all) { let s = ''; for (let i = 0; i < +(all.n || 0); i++) s += all['l' + i] || ''; return s ? JSON.parse(s) : []; }
function saveList(list) {
  const s = JSON.stringify(list), o = {}, p = props(), had = +(p.getProperty('n') || 0);
  let n = 0;
  for (let i = 0; i < s.length; i += 2800) o['l' + n++] = s.slice(i, i + 2800);
  o.n = String(n);
  p.setProperties(o);
  for (let i = n; i < had; i++) p.deleteProperty('l' + i);
}

/* ---- sending ---- */
function sendAll(items) {
  const p = props(), pub = p.getProperty('pub'), prv = p.getProperty('prv'), gone = [], signed = {};
  let sent = 0;
  for (const s of subs()) for (const x of items) {
    const host = s.endpoint.match(/^https:\/\/[^/]+/)[0];
    signed[host] = signed[host] || pass(host, pub, prv);
    let code = 0;
    try {
      code = UrlFetchApp.fetch(s.endpoint, {method: 'post', contentType: 'application/octet-stream', payload: signedBytes(seal(JSON.stringify(x), s.p256dh, s.auth)), muteHttpExceptions: true,
        headers: {'Content-Encoding': 'aes128gcm', TTL: x.h ? '600' : '3600', Urgency: 'high', Authorization: 'vapid t=' + signed[host] + ', k=' + pub}}).getResponseCode();
    } catch (err) { console.log(String(err)); }
    if (code >= 200 && code < 300) sent++; else console.log('Push service said ' + code);
    if (code === 404 || code === 410) { gone.push(s.endpoint); break; }
  }
  if (gone.length) saveSubs(subs().filter(s => !gone.includes(s.endpoint)));
  return sent;
}

/* ---- bytes ---- */
const signedBytes = a => a.map(b => b > 127 ? b - 256 : b), plain = a => Array.from(a, b => b & 255);
const text = s => plain(Utilities.newBlob(s).getBytes());
const b64 = a => Utilities.base64EncodeWebSafe(signedBytes(a)).replace(/=+$/, '');
const unb64 = s => plain(Utilities.base64DecodeWebSafe(s + '==='.slice((s.length + 3) % 4)));
const sha = a => plain(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signedBytes(a)));
const hmac = (key, a) => plain(Utilities.computeHmacSha256Signature(signedBytes(a), signedBytes(key)));
const big = a => BigInt('0x' + a.map(b => b.toString(16).padStart(2, '0')).join(''));
const out = (n, len) => { const h = n.toString(16).padStart(len * 2, '0'), a = []; for (let i = 0; i < h.length; i += 2) a.push(parseInt(h.substr(i, 2), 16)); return a; };
const random = () => sha(text(Utilities.getUuid() + Utilities.getUuid() + Date.now()));

/* ---- the P-256 curve ---- */
const P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
const O = BigInt(0), I = BigInt(1), II = BigInt(2), III = BigInt(3), IV = BigInt(4), VIII = BigInt(8);
const mod = (a, m) => { const r = a % m; return r < O ? r + m : r; };
function inv(a, m) { let [r0, r1, s0, s1] = [m, mod(a, m), O, I]; while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; } return mod(s0, m); }
function dbl([x, y, z]) {
  if (!z) return [O, I, O];
  const d = mod(z * z, P), g = mod(y * y, P), b = mod(x * g, P), a = mod(III * (x - d) * (x + d), P), x3 = mod(a * a - VIII * b, P);
  return [x3, mod(a * (IV * b - x3) - VIII * g * g, P), mod(II * y * z, P)];
}
function addp(a, b) {
  if (!a[2]) return b; if (!b[2]) return a;
  const z1 = mod(a[2] * a[2], P), z2 = mod(b[2] * b[2], P), u1 = mod(a[0] * z2, P), u2 = mod(b[0] * z1, P), s1 = mod(a[1] * b[2] * z2, P), s2 = mod(b[1] * a[2] * z1, P);
  if (u1 === u2) return s1 === s2 ? dbl(a) : [O, I, O];
  const h = u2 - u1, r = s2 - s1, hh = mod(h * h, P), h3 = mod(h * hh, P), v = mod(u1 * hh, P), x = mod(r * r - h3 - II * v, P);
  return [x, mod(r * (v - x) - s1 * h3, P), mod(h * a[2] * b[2], P)];
}
function times(k, pt) {
  let r = [O, I, O], q = [pt[0], pt[1], I];
  for (; k; k >>= I) { if (k & I) r = addp(r, q); q = dbl(q); }
  const z = inv(r[2], P), zz = mod(z * z, P);
  return [mod(r[0] * zz, P), mod(r[1] * zz * z, P)];
}
const point = a => { const x = big(a.slice(1, 33)), y = big(a.slice(33, 65)), b = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'); if (a[0] !== 4 || mod(y * y - x * x * x + III * x - b, P)) throw new Error('Bad key'); return [x, y]; };

// A short signed pass that tells the push service who is sending
function pass(host, pub, prv) {
  const head = b64(text('{"typ":"JWT","alg":"ES256"}')), body = b64(text(JSON.stringify({aud: host, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:reminders@example.com'})));
  const d = big(unb64(prv)), z = big(sha(text(head + '.' + body)));
  for (;;) {
    const k = mod(big(hmac(unb64(prv), random())), N); if (!k) continue;
    const r = mod(times(k, G)[0], N), s = mod(inv(k, N) * (z + r * d), N);
    if (r && s) return head + '.' + body + '.' + b64(out(r, 32).concat(out(s, 32)));
  }
}

// Locks one message for one phone (RFC 8291)
function seal(msg, p256dh, auth) {
  const them = unb64(p256dh), e = mod(big(random()), N - I) + I, mine = times(e, G), me = [4].concat(out(mine[0], 32), out(mine[1], 32)), salt = random().slice(0, 16);
  const shared = out(times(e, point(them))[0], 32), ikm = hmac(hmac(unb64(auth), shared), text('WebPush: info\0').concat(them, me, [1])), prk = hmac(salt, ikm);
  const cek = hmac(prk, text('Content-Encoding: aes128gcm\0').concat([1])).slice(0, 16), iv = hmac(prk, text('Content-Encoding: nonce\0').concat([1])).slice(0, 12);
  return salt.concat([0, 0, 16, 0, 65], me, gcm(cek, iv, text(msg).concat([2])));
}

/* ---- AES-128-GCM ---- */
let SBOX = null;
const xt = a => (a << 1 ^ (a & 128 ? 27 : 0)) & 255;
function sbox() {
  if (SBOX) return SBOX;
  SBOX = [99]; let p = 1, q = 1;
  do { p ^= xt(p); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9;
    const r = n => (q << n | q >> 8 - n) & 255; SBOX[p] = q ^ r(1) ^ r(2) ^ r(3) ^ r(4) ^ 99; } while (p !== 1);
  return SBOX;
}
function expand(key) {
  const S = sbox(), w = key.slice(); let rc = 1;
  for (let i = 16; i < 176; i += 4) { let t = w.slice(i - 4, i); if (i % 16 === 0) { t = [S[t[1]] ^ rc, S[t[2]], S[t[3]], S[t[0]]]; rc = xt(rc); } for (let j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]); }
  return w;
}
function aes(w, block) {
  const S = sbox(); let s = block.map((b, i) => b ^ w[i]);
  for (let r = 1; r <= 10; r++) {
    const t = s.map((_, i) => S[s[(i + 4 * (i % 4)) % 16]]);
    s = r === 10 ? t : t.map((b, i) => { const c = i - i % 4, a = [0, 1, 2, 3].map(j => t[c + (i + j) % 4]); return xt(a[0]) ^ xt(a[1]) ^ a[1] ^ a[2] ^ a[3]; });
    s = s.map((b, i) => b ^ w[r * 16 + i]);
  }
  return s;
}
function gcm(key, iv, data) {
  const w = expand(key), R = BigInt('0xe1000000000000000000000000000000'), H = big(aes(w, Array(16).fill(0))), ct = [];
  const pad = n => iv.concat([0, 0, n >> 8 & 255, n & 255]);
  for (let i = 0; i < data.length; i += 16) { const k = aes(w, pad(i / 16 + 2)); data.slice(i, i + 16).forEach((b, j) => ct.push(b ^ k[j])); }
  const mul = x => { let z = O, v = H; for (let i = 127; i >= 0; i--) { if (x >> BigInt(i) & I) z ^= v; v = v & I ? v >> I ^ R : v >> I; } return z; };
  let y = O;
  for (let i = 0; i < ct.length; i += 16) { const b = ct.slice(i, i + 16); while (b.length < 16) b.push(0); y = mul(y ^ big(b)); }
  y = mul(y ^ BigInt(ct.length * 8));
  const m = aes(w, pad(1));
  return ct.concat(out(y, 16).map((b, i) => b ^ m[i]));
}
