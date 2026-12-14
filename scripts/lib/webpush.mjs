// Server push for the installed app (owner 2026-12-14: phone notifications did not arrive — Android/Chrome never fired
// Periodic Background Sync on his phone). After each data update that added events, the server WAKES the phone with an
// EMPTY Web Push message; the service worker (sw.js 'push' → app/alerts.mjs runPushCheck) then runs the same alert check
// as the background check and shows the alerts — or one quiet "✓ TASI checked" notice (Chrome requires a visible
// notification for every push). Node built-ins only (node:crypto); no npm packages. The I/O (fetch, sleep, log) is passed
// in, so everything here is testable offline (tests/webpush.test.mjs). CLI: scripts/send_push.mjs.
//
// PROTOCOL — no message content, so no RFC 8291 payload encryption; only VAPID (RFC 8292) identifies the sender:
//   POST <subscription endpoint>, empty body,
//   Authorization: vapid t=<JWT>, k=<public key = base64url of the 65-byte uncompressed P-256 point>
//     JWT = ES256: base64url({"typ":"JWT","alg":"ES256"}) . base64url({aud, exp, sub}) . base64url(r‖s, 64 bytes —
//     'ieee-p1363', not DER); aud = ORIGIN of the endpoint (scheme://host[:port]); exp = now + 12 h (RFC 8292 allows
//     ≤ 24 h); sub = VAPID_SUB, the dashboard's address — never an e-mail address.
//   TTL: seconds the push service keeps the message for an offline phone (default 12 h).
//   Urgency: normal (RFC 8030 §5.3; 'high' wakes a dozing Android at once — PUSH_URGENCY=high if pushes arrive late).
//   Topic: one name for every wake-up, so a newer one REPLACES an undelivered older one (one check covers both).
//   Push service answer: 201/202 (2xx) = accepted · 404/410 = subscription gone (the phone unsubscribed, the app data was
//   cleared or the browser renewed the address → set up again) · 429 / 5xx / network error = retry once · 401/403 = the
//   keys do not match the subscription (set up again) · other 4xx = refused.
//
// SECRET TASI_PUSH (one GitHub repository secret; the dashboard generates it: ⚙ Settings → 📲 App & alerts →
// 🔔 Server push → "Set up on this phone" → copy):
//   {"v":1,"devices":[{"name":"Android Chrome 2026-12-14","pub":"<b64url, 65 B>","priv":"<b64url, 32 B = JWK d>",
//     "sub":{"endpoint":"https://fcm.googleapis.com/fcm/send/…","keys":{"p256dh":"…","auth":"…"}},"added":"2026-12-14"}]}
//   One VAPID key pair PER DEVICE (a subscription is bound to the public key it was made with), so a device is added or
//   removed without touching the others. keys.p256dh / auth are only needed for payload encryption — kept so a later
//   version could send content; unused here. parseSecret also takes a bare devices array or a single device object.
// PRIVACY: logs and results never contain keys, endpoints or tokens — at most the device name and the push service's
// host (scrub() also cleans any error text from fetch or the push service).
import { createECDH, createPrivateKey, createPublicKey, sign as cryptoSign } from 'node:crypto';

export const VAPID_SUB = 'https://omarvita.github.io/Tasi-Dashboard/';
export const JWT_MAX_SEC = 12 * 3600;      // exp ≤ now + 12 h
export const DEFAULT_TTL = 43200;          // 12 h
export const DEFAULT_URGENCY = 'normal';
export const TOPIC = 'tasi-check';         // RFC 8030 §5.4: ≤ 32 characters of the URL-safe base64 alphabet
export const SECRET_V = 1;
export const RETRY_MAX_WAIT_MS = 60000;    // a Retry-After longer than this is cut to it (one retry only)

export class PushConfigError extends Error { constructor(msg) { super(msg); this.name = 'PushConfigError'; this.code = 'PUSH_CONFIG'; } }
const cfg = msg => new PushConfigError(msg);

// ── base64url ──
export const b64uEncode = buf => Buffer.from(buf).toString('base64url');
export function b64uDecode(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(s.trim())) throw cfg('not base64url text');
  return Buffer.from(s.trim().replace(/=+$/, ''), 'base64url');
}

// ── keys: the page's WebCrypto export → Node KeyObjects ──
// pub = exportKey('raw', publicKey) (65 bytes, 0x04‖X‖Y), priv = exportKey('jwk', privateKey).d (32 bytes).
// The private key must BELONG to the public key (checked by deriving the point from d): a pair mixed up while combining
// two devices would otherwise be refused by the push service with a vague 403.
export function importVapidKeys(pub, priv) {
  let P, D;
  try { P = b64uDecode(pub); } catch (e) { throw cfg('public key is not base64url'); }
  try { D = b64uDecode(priv); } catch (e) { throw cfg('private key is not base64url'); }
  if (P.length !== 65 || P[0] !== 4) throw cfg('public key is not a 65-byte uncompressed P-256 point');
  if (D.length !== 32) throw cfg('private key is not 32 bytes');
  let derived;
  try { const ec = createECDH('prime256v1'); ec.setPrivateKey(D); derived = ec.getPublicKey(); }
  catch (e) { throw cfg('private key is not a valid P-256 key'); }
  if (!derived.equals(P)) throw cfg('private key does not belong to the public key');
  const x = b64uEncode(P.subarray(1, 33)), y = b64uEncode(P.subarray(33, 65));
  let privateKey, publicKey;
  try {
    privateKey = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x, y, d: b64uEncode(D) }, format: 'jwk' });
    publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x, y }, format: 'jwk' });
  } catch (e) { throw cfg('key pair could not be imported'); }
  return { privateKey, publicKey, pub: b64uEncode(P) };
}

// ── VAPID JWT (RFC 8292 §2) ──
export function audienceOf(endpoint) {
  let u;
  try { u = new URL(endpoint); } catch (e) { throw cfg('subscription endpoint is not a URL'); }
  if (u.protocol !== 'https:') throw cfg('subscription endpoint is not https');
  return u.origin;
}
export function vapidJwt({ aud, privateKey, nowSec, sub = VAPID_SUB, lifeSec = JWT_MAX_SEC }) {
  if (!Number.isFinite(nowSec)) throw new TypeError('nowSec required');
  const exp = Math.floor(nowSec) + Math.max(60, Math.min(JWT_MAX_SEC, Math.floor(lifeSec)));
  const head = b64uEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64uEncode(JSON.stringify({ aud, exp, sub }));
  const sig = cryptoSign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64uEncode(sig)}`;
}

// ── one request (no I/O) ──
// → { url, init: { method:'POST', headers } } — no body: fetch then sends Content-Length: 0 (fetch spec, POST + null body).
export function buildPushRequest(device, { nowSec, ttl = DEFAULT_TTL, urgency = DEFAULT_URGENCY, topic = TOPIC, sub = VAPID_SUB } = {}) {
  const k = importVapidKeys(device && device.pub, device && device.priv);
  const endpoint = device && device.sub && device.sub.endpoint;
  const aud = audienceOf(endpoint);
  if (!['very-low', 'low', 'normal', 'high'].includes(urgency)) throw cfg('urgency must be very-low, low, normal or high');
  const t = Math.max(0, Math.min(2419200, Math.floor(Number(ttl))));
  if (!Number.isFinite(t)) throw cfg('TTL is not a number');
  const headers = { Authorization: `vapid t=${vapidJwt({ aud, privateKey: k.privateKey, nowSec, sub })}, k=${k.pub}`, TTL: String(t), Urgency: urgency };
  if (topic) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(topic)) throw cfg('topic must be ≤ 32 URL-safe base64 characters');
    headers.Topic = topic;
  }
  return { url: endpoint, init: { method: 'POST', headers } };
}

// ── push service answers ──
// kind: ok | gone | retry | auth | refused
export function classifyResponse(status) {
  const s = Number(status);
  if (s >= 200 && s < 300) return 'ok';
  if (s === 404 || s === 410) return 'gone';
  if (s === 429 || (s >= 500 && s < 600)) return 'retry';
  if (s === 401 || s === 403) return 'auth';
  return 'refused';
}
// Retry-After: seconds or an HTTP date → ms (≥ 0, ≤ RETRY_MAX_WAIT_MS); null when absent / unreadable.
export function retryAfterMs(value, nowMs) {
  if (value == null || value === '') return null;
  const v = String(value).trim();
  let ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - nowMs;
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.min(RETRY_MAX_WAIT_MS, ms));
}
export const KIND_TEXT = {
  ok: 'delivered to the push service',
  gone: 'subscription expired or removed — set the phone up again (⚙ Settings → 📲 App & alerts → 🔔 Server push) and update the TASI_PUSH secret',
  retry: 'push service busy / unavailable',
  network: 'push service not reachable',
  auth: 'keys refused (they do not match this phone\'s subscription) — set the phone up again and update the TASI_PUSH secret',
  refused: 'request refused by the push service',
  config: 'device entry in TASI_PUSH is incomplete or broken',
};

// ── privacy: text that may reach a log ──
// Every key, the endpoint (and each long path segment = the subscription token), the path of any URL and any long
// base64url run → '…'.
export function scrub(text, device) {
  let s = String(text == null ? '' : text);
  const secrets = [];
  if (device) {
    const ep = device.sub && device.sub.endpoint;
    for (const v of [device.pub, device.priv, ep, device.sub && device.sub.keys && device.sub.keys.p256dh, device.sub && device.sub.keys && device.sub.keys.auth]) if (typeof v === 'string' && v.length >= 6) secrets.push(v);
    if (typeof ep === 'string') { try { const u = new URL(ep); secrets.push(u.pathname + u.search); for (const seg of u.pathname.split('/')) if (seg.length >= 8) secrets.push(seg); } catch (e) {} }
  }
  secrets.sort((a, b) => b.length - a.length);
  const ep = device && device.sub && device.sub.endpoint;
  if (typeof ep === 'string' && ep) { let o = ''; try { o = new URL(ep).origin + '/'; } catch (e) {} s = s.split(ep).join(o + '…'); }   // endpoint → its host
  for (const v of secrets) s = s.split(v).join('…');
  return s.replace(/(https?:\/\/[^\s/'"<>]+)\/[^\s'"<>]*/gi, '$1/…')   // any URL → its host only
    .replace(/[A-Za-z0-9_-]{32,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 300);
}
export function hostOf(endpoint) { try { return new URL(endpoint).host; } catch (e) { return '?'; } }
const cleanName = (n, i) => (typeof n === 'string' && n.trim() ? n.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) : `device ${i + 1}`);

// ── the secret ──
// → { devices:[{name, pub, priv, sub:{endpoint, keys}, added?}], problems:[{name, why}], empty:bool }. Throws
// PushConfigError for unreadable JSON / wrong version (message never contains the text: JSON.parse's own message quotes it).
export function parseSecret(text) {
  if (text == null || !String(text).trim()) return { devices: [], problems: [], empty: true };
  let j;
  try { j = JSON.parse(String(text)); } catch (e) { throw cfg('TASI_PUSH is not valid JSON — copy it again from ⚙ Settings → 📲 App & alerts'); }
  let list;
  if (Array.isArray(j)) list = j;
  else if (j && typeof j === 'object' && Array.isArray(j.devices)) {
    if (j.v != null && j.v !== SECRET_V) throw cfg(`TASI_PUSH version ${String(j.v).slice(0, 8)} is not supported (expected ${SECRET_V})`);
    list = j.devices;
  } else if (j && typeof j === 'object' && j.sub) list = [j];
  else throw cfg('TASI_PUSH has no "devices" list');
  const devices = [], problems = [], seen = new Set();
  list.forEach((d, i) => {
    const name = cleanName(d && d.name, i);
    const ep = d && d.sub && d.sub.endpoint;
    let why = null;
    if (!d || typeof d !== 'object') why = 'not an object';
    else if (typeof d.pub !== 'string' || typeof d.priv !== 'string') why = 'missing pub / priv key';
    else if (typeof ep !== 'string') why = 'missing sub.endpoint';
    else { try { audienceOf(ep); importVapidKeys(d.pub, d.priv); } catch (e) { why = e instanceof PushConfigError ? e.message : 'unreadable'; } }
    if (why) { problems.push({ name, why }); return; }
    if (seen.has(ep)) { problems.push({ name, why: 'same subscription listed twice — sent once' }); return; }
    seen.add(ep);
    let nm = name, k = 2; const names = new Set(devices.map(x => x.name));
    while (names.has(nm)) nm = `${name} (${k++})`;
    devices.push({ name: nm, pub: d.pub.trim(), priv: d.priv.trim(), sub: { endpoint: ep, keys: (d.sub.keys && typeof d.sub.keys === 'object') ? d.sub.keys : {} }, ...(d.added ? { added: String(d.added).slice(0, 10) } : {}) });
  });
  return { devices, problems, empty: false };
}

// ── send ──
// One device: the request, one retry after a busy answer / network error (Retry-After honoured, ≤ 60 s).
// → { name, host, kind, status, attempts, why? }   (why = scrubbed detail; never a key / endpoint)
export async function sendToDevice(device, { fetchImpl, nowMs = Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)), retryDelayMs = 5000,
  ttl = DEFAULT_TTL, urgency = DEFAULT_URGENCY, topic = TOPIC, timeoutMs = 30000 } = {}) {
  const name = device && device.name, host = hostOf(device && device.sub && device.sub.endpoint);
  let attempts = 0, last = null;
  for (;;) {
    attempts++;
    let req;
    try { req = buildPushRequest(device, { nowSec: Math.floor(nowMs / 1000), ttl, urgency, topic }); }
    catch (e) { return { name, host, kind: 'config', status: null, attempts, why: scrub(e && e.message, device) }; }
    let status = null, kind, why = null, wait = null;
    try {
      const ac = typeof AbortController === 'function' ? new AbortController() : null;
      const to = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
      let res;
      try { res = await fetchImpl(req.url, { ...req.init, ...(ac ? { signal: ac.signal } : {}) }); }
      finally { if (to) clearTimeout(to); }
      status = res.status; kind = classifyResponse(status);
      if (kind !== 'ok') {
        let t = ''; try { t = await res.text(); } catch (e) {}
        why = scrub(`HTTP ${status}${t ? ': ' + t : ''}`, device);
        const h = res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : null;
        wait = retryAfterMs(h, Date.now());
      }
    } catch (e) {
      kind = 'network';
      const c = e && e.cause; why = scrub(`${(e && e.name === 'AbortError') ? 'timeout' : (e && e.message) || e}${c && c.code ? ' (' + c.code + ')' : ''}`, device);
    }
    last = { name, host, kind, status, attempts, ...(why ? { why } : {}) };
    if ((kind === 'retry' || kind === 'network') && attempts < 2) { await sleep(wait != null ? wait : retryDelayMs); continue; }
    return last;
  }
}

// Every device in the secret. log(line) gets plain lines only (names, hosts, statuses, scrubbed details).
// → { configured, ok:[names], gone:[names], failed:[{name, kind}], problems, results }
export async function sendAll(secretText, { fetchImpl, log = () => {}, nowMs = Date.now(), sleep, retryDelayMs, ttl, urgency, topic } = {}) {
  const { devices, problems, empty } = parseSecret(secretText);
  const out = { configured: devices.length + problems.length, ok: [], gone: [], failed: [], problems, results: [], empty };
  for (const p of problems) { log(`⚠ ${p.name}: ${p.why}`); if (!/sent once/.test(p.why)) out.failed.push({ name: p.name, kind: 'config' }); }
  for (const d of devices) {
    const r = await sendToDevice(d, { fetchImpl, nowMs, sleep, retryDelayMs, ttl, urgency, topic });
    out.results.push(r);
    const tail = `${r.status != null ? `HTTP ${r.status}` : r.kind}${r.attempts > 1 ? ` after ${r.attempts} tries` : ''}`;
    if (r.kind === 'ok') { out.ok.push(r.name); log(`✓ ${r.name} (${r.host}): ${KIND_TEXT.ok} — ${tail}`); }
    else {
      if (r.kind === 'gone') out.gone.push(r.name); else out.failed.push({ name: r.name, kind: r.kind });
      log(`✗ ${r.name} (${r.host}): ${KIND_TEXT[r.kind] || r.kind} — ${tail}${r.why ? ` (${r.why})` : ''}`);
    }
  }
  return out;
}

// ── wait until GitHub Pages serves the new feed ──
// The signals job pushes its commit, then Pages needs ~1 minute to publish it; a phone woken earlier would read the OLD
// data/signals.json, find nothing new and keep the update for its next check. Polls url?t=… until the served file's
// generatedISO ≥ expect. → { ok, waitedMs, served } (served = the generatedISO seen last, or null).
export async function waitForFeed({ url, expect, fetchImpl, sleep = ms => new Promise(r => setTimeout(r, ms)), maxMs = 8 * 60000, everyMs = 15000, now = () => Date.now() }) {
  const t0 = now(); let served = null;
  for (;;) {
    try {
      const res = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}t=${now()}`, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
      if (res.ok) { const j = await res.json(); served = (j && j.generatedISO) || null; if (served && served >= expect) return { ok: true, waitedMs: now() - t0, served }; }
    } catch (e) {}
    if (now() - t0 + everyMs > maxMs) return { ok: false, waitedMs: now() - t0, served };
    await sleep(everyMs);
  }
}
// GitHub Pages address of the feed for 'owner/repo' (null for anything else).
export function pagesFeedUrl(repository) {
  const m = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(String(repository || ''));
  return m ? `https://${m[1].toLowerCase()}.github.io/${m[2]}/data/signals.json` : null;
}
