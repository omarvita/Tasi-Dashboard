#!/usr/bin/env node
// Server push (scripts/lib/webpush.mjs + scripts/send_push.mjs + the page's 🔔 Server push setup + the app's quiet
// status notice): base64url, keys made by WebCrypto exactly like the page (raw 65-byte public point + JWK d) imported in
// Node, VAPID JWT (header, claims, aud = endpoint origin, exp ≤ 12 h, ES256 raw signature verified by node:crypto AND by
// WebCrypto), request headers, response classification, retries, the secret's forms, the CLI with an injected fetch
// (ok / gone / busy-then-ok / no secret / broken secret / waiting for GitHub Pages) — and that NOTHING secret reaches a log.
// Offline: no push service is contacted. Run: node tests/webpush.test.mjs — also imported by tests/run_tests.mjs.
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import { createPublicKey, verify as cryptoVerify, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  b64uEncode, b64uDecode, importVapidKeys, audienceOf, vapidJwt, buildPushRequest, classifyResponse, retryAfterMs,
  parseSecret, sendToDevice, sendAll, scrub, hostOf, waitForFeed, pagesFeedUrl, PushConfigError, VAPID_SUB, JWT_MAX_SEC,
  DEFAULT_TTL, TOPIC,
} from '../scripts/lib/webpush.mjs';
import { main as sendPushMain } from '../scripts/send_push.mjs';
import { pushStatusNotice, STATUS_TAG } from '../app/alerts_core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.log('✗ ' + m); } };
const eq = (got, want, m) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) passed++; else { failed++; console.log(`✗ ${m}\n   got  ${g}\n   want ${w}`); } };
const throws = (f, re, m) => { try { f(); failed++; console.log('✗ ' + m + ' (no error)'); } catch (e) { if (!re || re.test(e.message)) passed++; else { failed++; console.log(`✗ ${m}: ${e.message}`); } } };
const dec = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
const subtle = globalThis.crypto.subtle;

// ── the page's own key / text helpers, run in a vm (WebCrypto, btoa / atob from Node) ──
const src = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const grab = n => {
  let i = src.indexOf('async function ' + n + '('); if (i < 0) i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n);
  let d = 0; const j = src.indexOf('{', src.indexOf(')', i));
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('unterminated ' + n);
};
const page = {};
{
  const ctx = { crypto: globalThis.crypto, btoa: globalThis.btoa, atob: globalThis.atob, Uint8Array, JSON, Set, String, Error };
  vm.createContext(ctx);
  vm.runInContext(['_pushB64u', '_pushB64uBytes', '_pushNewKeys', '_pushDevice', '_pushSecretJSON', '_pushParseDevices', '_pushCombine'].map(grab).join('\n')
    + '\nthis.F = { _pushB64u, _pushB64uBytes, _pushNewKeys, _pushDevice, _pushSecretJSON, _pushParseDevices, _pushCombine };', ctx);
  Object.assign(page, ctx.F);
}

// ── base64url ──
{
  let rt = true, pg = true;
  for (let n = 0; n <= 70; n++) {
    const b = randomBytes(n), s = b64uEncode(b);
    if (!b64uDecode(s).equals(b) || /[+/=]/.test(s)) rt = false;
    if (page._pushB64u(new Uint8Array(b)) !== s || !Buffer.from(page._pushB64uBytes(s)).equals(b)) pg = false;
  }
  ok(rt, 'base64url: encode → decode round trip for 0–70 bytes, no + / = characters');
  ok(pg, 'page _pushB64u / _pushB64uBytes ≡ Node base64url for 0–70 bytes (both directions)');
  ok(b64uDecode('AQID==').equals(Buffer.from([1, 2, 3])), 'base64url: trailing padding accepted');
  throws(() => b64uDecode('ab+c'), /base64url/, 'base64url: "+" (plain base64) refused');
  throws(() => b64uDecode(42), /base64url/, 'base64url: non-text refused');
}

// ── keys exactly as the page makes them (WebCrypto ECDSA P-256: raw public + JWK d) ──
const mkKeys = async () => {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pub: b64uEncode(new Uint8Array(await subtle.exportKey('raw', kp.publicKey))), priv: (await subtle.exportKey('jwk', kp.privateKey)).d };
};
const K1 = await page._pushNewKeys(), K2 = await mkKeys();
{
  ok(b64uDecode(K1.pub).length === 65 && b64uDecode(K1.pub)[0] === 4 && b64uDecode(K1.priv).length === 32, 'page _pushNewKeys: 65-byte uncompressed public point + 32-byte private scalar (base64url)');
  const k = importVapidKeys(K1.pub, K1.priv);
  ok(k.privateKey.type === 'private' && k.publicKey.type === 'public' && k.pub === K1.pub, 'page-made key pair imports in Node (private + public KeyObject)');
  eq(k.privateKey.asymmetricKeyDetails, { namedCurve: 'prime256v1' }, 'imported key is P-256');
  ok(importVapidKeys(K2.pub, K2.priv).pub === K2.pub, 'WebCrypto key pair made in Node imports too');
  throws(() => importVapidKeys(K1.pub, K2.priv), /does not belong/, 'a private key from ANOTHER pair is refused (mixed-up devices)');
  throws(() => importVapidKeys(b64uEncode(b64uDecode(K1.pub).subarray(1)), K1.priv), /65-byte/, 'public key without the 0x04 prefix refused');
  throws(() => importVapidKeys(K1.pub, b64uEncode(randomBytes(31))), /32 bytes/, '31-byte private key refused');
  throws(() => importVapidKeys(K1.pub, 'not base64!'), /base64url/, 'unreadable private key refused');
}

// ── VAPID JWT ──
const EP = 'https://fcm.googleapis.com/fcm/send/dQw4w9WgXcQ:APA91bHPRgkFLJu5Hd0EwTfcTqZ1YFgE_0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ';
const dev = (k, o = {}) => ({ name: 'Android Chrome 2026-12-14', pub: k.pub, priv: k.priv, sub: { endpoint: EP, keys: { p256dh: 'BPkeyPKEYp256dhPKEYp256dhPKEYp256dhPKEYp256dhPKEYp256dh0123', auth: 'AuthSecretAuth16' } }, added: '2026-12-14', ...o });
{
  eq(audienceOf(EP), 'https://fcm.googleapis.com', 'aud = origin of the endpoint (no path)');
  eq(audienceOf('https://updates.push.services.mozilla.com/wpush/v2/gAAAA'), 'https://updates.push.services.mozilla.com', 'aud: Mozilla endpoint');
  eq(audienceOf('https://push.example.net:8443/a/b?c=1'), 'https://push.example.net:8443', 'aud keeps a non-default port');
  throws(() => audienceOf('http://push.example.net/a'), /https/, 'plain-http endpoint refused');
  throws(() => audienceOf('not a url'), /URL/, 'non-URL endpoint refused');

  const now = 1797000000;
  const k = importVapidKeys(K1.pub, K1.priv);
  const jwt = vapidJwt({ aud: audienceOf(EP), privateKey: k.privateKey, nowSec: now });
  const [h, c, s] = jwt.split('.');
  eq(dec(h), { typ: 'JWT', alg: 'ES256' }, 'JWT header {typ:JWT, alg:ES256}');
  eq(dec(c), { aud: 'https://fcm.googleapis.com', exp: now + 12 * 3600, sub: VAPID_SUB }, 'JWT claims: aud = endpoint origin, exp = now + 12 h, sub = the dashboard URL');
  ok(VAPID_SUB === 'https://omarvita.github.io/Tasi-Dashboard/' && !/@|mailto/i.test(VAPID_SUB), 'sub is the dashboard address — never an e-mail');
  ok(dec(c).exp - now <= JWT_MAX_SEC && JWT_MAX_SEC <= 24 * 3600, 'exp ≤ now + 12 h (RFC 8292 allows ≤ 24 h)');
  eq(dec(vapidJwt({ aud: 'https://a.b', privateKey: k.privateKey, nowSec: now, lifeSec: 99 * 3600 }).split('.')[1]).exp, now + JWT_MAX_SEC, 'a longer requested lifetime is cut to 12 h');
  const sig = Buffer.from(s, 'base64url');
  ok(sig.length === 64, 'signature is raw r‖s (64 bytes, not DER)');
  const pubKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64uEncode(b64uDecode(K1.pub).subarray(1, 33)), y: b64uEncode(b64uDecode(K1.pub).subarray(33)) }, format: 'jwk' });
  ok(cryptoVerify('sha256', Buffer.from(`${h}.${c}`), { key: pubKey, dsaEncoding: 'ieee-p1363' }, sig), 'signature verifies with node:crypto on the public key from the raw point');
  const wPub = await subtle.importKey('raw', b64uDecode(K1.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, wPub, sig, Buffer.from(`${h}.${c}`)), 'signature verifies with WebCrypto (as a push service checks it) on the k= key');
  const forged = b64uEncode(JSON.stringify({ aud: 'https://evil.example', exp: now + 60, sub: VAPID_SUB }));
  ok(!cryptoVerify('sha256', Buffer.from(`${h}.${forged}`), { key: pubKey, dsaEncoding: 'ieee-p1363' }, sig), 'changed claims → signature no longer verifies');
  const k2 = importVapidKeys(K2.pub, K2.priv);
  ok(!cryptoVerify('sha256', Buffer.from(`${h}.${c}`), { key: k2.publicKey, dsaEncoding: 'ieee-p1363' }, sig), 'another device\'s key does not verify it');
}

// ── request ──
{
  const r = buildPushRequest(dev(K1), { nowSec: 1797000000 });
  eq([r.url, r.init.method, r.init.body], [EP, 'POST', undefined], 'request: POST to the endpoint, no body (fetch sends Content-Length: 0)');
  const m = /^vapid t=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/.exec(r.init.headers.Authorization);
  ok(!!m && m[2] === K1.pub, 'Authorization: "vapid t=<JWT>, k=<public key>" (RFC 8292 §3)');
  ok(m && dec(m[1].split('.')[1]).aud === 'https://fcm.googleapis.com', 'Authorization JWT carries aud of this endpoint');
  eq([r.init.headers.TTL, r.init.headers.Urgency, r.init.headers.Topic], [String(DEFAULT_TTL), 'normal', TOPIC], 'headers: TTL 43200, Urgency normal, Topic (a newer wake-up replaces an undelivered one)');
  ok(DEFAULT_TTL === 43200 && /^[A-Za-z0-9_-]{1,32}$/.test(TOPIC), 'TTL 12 h; Topic within RFC 8030 limits');
  eq(Object.keys(r.init.headers).sort(), ['Authorization', 'TTL', 'Topic', 'Urgency'], 'no content headers (payload-less push: no Content-Encoding / Crypto-Key)');
  const hh = buildPushRequest(dev(K1), { nowSec: 1, ttl: 60, urgency: 'high', topic: null }).init.headers;
  eq([Object.keys(hh).sort(), hh.TTL, hh.Urgency], [['Authorization', 'TTL', 'Urgency'], '60', 'high'], 'TTL / urgency configurable, topic can be left out');
  throws(() => buildPushRequest(dev(K1), { nowSec: 1, urgency: 'urgent' }), /urgency/, 'unknown urgency refused');
  throws(() => buildPushRequest(dev(K1), { nowSec: 1, topic: 'has space' }), /topic/, 'invalid topic refused');
  throws(() => buildPushRequest(dev(K1, { sub: { endpoint: 'http://x.y/z' } }), { nowSec: 1 }), /https/, 'http endpoint refused');
}

// ── answers ──
{
  eq([200, 201, 202, 404, 410, 429, 500, 502, 503, 401, 403, 400, 413].map(classifyResponse),
    ['ok', 'ok', 'ok', 'gone', 'gone', 'retry', 'retry', 'retry', 'retry', 'auth', 'auth', 'refused', 'refused'], 'classify: 2xx ok · 404/410 gone · 429/5xx retry · 401/403 auth · other 4xx refused');
  const t0 = Date.parse('2026-12-14T10:00:00Z');
  eq([retryAfterMs('3', t0), retryAfterMs('1000', t0), retryAfterMs('Mon, 14 Dec 2026 10:00:20 GMT', t0), retryAfterMs('soon', t0), retryAfterMs(null, t0)],
    [3000, 60000, 20000, null, null], 'Retry-After: seconds, capped at 60 s, HTTP date, unreadable / absent → null');
}

// ── the secret ──
{
  eq(parseSecret(undefined), { devices: [], problems: [], empty: true }, 'secret missing → empty (no devices)');
  eq(parseSecret('  \n').empty, true, 'secret blank → empty');
  const bad = '{"v":1,"devices":[{"name":"x","priv":"SECRETSECRETSECRET"';
  let msg = ''; try { parseSecret(bad); } catch (e) { msg = e.message; ok(e instanceof PushConfigError, 'broken JSON → PushConfigError'); }
  ok(/not valid JSON/.test(msg) && !msg.includes('SECRETSECRET'), 'broken JSON: message never quotes the secret text');
  throws(() => parseSecret('{"v":2,"devices":[]}'), /version 2/, 'unknown secret version refused');
  throws(() => parseSecret('{"hello":1}'), /devices/, 'no devices list refused');
  const one = dev(K1), two = dev(K2, { name: 'Laptop', sub: { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABtoken1234567890', keys: {} } });
  const p = parseSecret(JSON.stringify({ v: 1, devices: [one, two] }));
  eq([p.devices.length, p.problems.length, p.devices.map(d => d.name)], [2, 0, ['Android Chrome 2026-12-14', 'Laptop']], 'v1 secret with 2 devices');
  eq(parseSecret(JSON.stringify([one])).devices.length, 1, 'a bare devices array is accepted');
  eq(parseSecret(JSON.stringify(one)).devices.length, 1, 'a single device object is accepted');
  const mixed = parseSecret(JSON.stringify({ v: 1, devices: [one, { ...two, priv: K1.priv }, { name: 'half', pub: K1.pub }, one, { ...one, name: undefined, sub: { endpoint: 'https://other.example/x' } }] }));
  eq(mixed.devices.map(d => d.name), ['Android Chrome 2026-12-14', 'device 5'], 'good devices kept, unnamed device gets "device N"');
  eq(mixed.problems.map(x => `${x.name}: ${x.why}`), ['Laptop: private key does not belong to the public key', 'half: missing pub / priv key', 'Android Chrome 2026-12-14: same subscription listed twice — sent once'], 'broken entries reported by name and reason, duplicates sent once');
  ok(!JSON.stringify(mixed.problems).includes(K1.priv) && !JSON.stringify(mixed.problems).includes(EP), 'problem reasons contain no key or endpoint');
  const dupNames = parseSecret(JSON.stringify({ v: 1, devices: [one, { ...two, name: one.name }] }));
  eq(dupNames.devices.map(d => d.name), ['Android Chrome 2026-12-14', 'Android Chrome 2026-12-14 (2)'], 'same name twice → made unique');
}

// ── the page's secret text + combining two devices ──
{
  const mine = page._pushDevice({ name: 'Android Chrome 2026-12-14', pub: K1.pub, priv: K1.priv, sub: { endpoint: EP, keys: { p256dh: 'p', auth: 'a' } }, added: '2026-12-14', changed: 'x' });
  const txt = page._pushSecretJSON([mine]);
  const p = parseSecret(txt);
  eq([JSON.parse(txt).v, p.devices.length, p.problems.length, p.devices[0].name], [1, 1, 0, 'Android Chrome 2026-12-14'], 'page secret text {v:1, devices:[…]} parses on the server, keys import');
  ok(!('changed' in JSON.parse(txt).devices[0]), 'page-only fields (changed) are not in the secret');
  const other = { name: 'Android Chrome 2026-12-14', pub: K2.pub, priv: K2.priv, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/other:token0123456789012345678901234567890', keys: {} }, added: '2026-12-10' };
  const comb = parseSecret(page._pushCombine(page._pushSecretJSON([other]), mine));
  eq(comb.devices.map(d => d.name), ['Android Chrome 2026-12-14 (2)', 'Android Chrome 2026-12-14'], 'combine: other device + this one, names made unique');
  eq(comb.problems.length, 0, 'combined text is a valid server secret');
  const again = parseSecret(page._pushCombine(page._pushCombine(page._pushSecretJSON([other]), mine), mine));
  eq(again.devices.length, 2, 'combining a text that already holds this device does not duplicate it');
  const stale = { ...mine, name: 'old me', sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/old:x' } };
  eq(parseSecret(page._pushCombine(JSON.stringify([stale, other]), mine)).devices.length, 2, 'an older entry with this device\'s key is replaced by the current one');
  let e1 = ''; try { page._pushCombine('nonsense', mine); } catch (e) { e1 = e.message; }
  ok(/not the TASI_PUSH text/.test(e1), 'combine: garbage → readable error');
  let e2 = ''; try { page._pushCombine('{"v":1,"devices":[{"name":"x"}]}', mine); } catch (e) { e2 = e.message; }
  ok(/No complete device/.test(e2), 'combine: incomplete entries → readable error');
}

// ── sending (injected fetch) ──
const mkRes = (status, body = '', headers = {}) => ({ status, ok: status >= 200 && status < 300, text: async () => body, json: async () => JSON.parse(body), headers: { get: k => headers[k.toLowerCase()] ?? null } });
const SECRETS = d => [d.pub, d.priv, d.sub.endpoint, new URL(d.sub.endpoint).pathname, d.sub.endpoint.split('/').pop(), d.sub.keys && d.sub.keys.p256dh, d.sub.keys && d.sub.keys.auth].filter(Boolean);
const leaks = (text, devs) => devs.flatMap(SECRETS).filter(s => String(text).includes(s));
{
  const calls = [], sleeps = [];
  const f = async (url, init) => { calls.push({ url, init }); return mkRes(201); };
  const r = await sendToDevice(dev(K1), { fetchImpl: f, nowMs: 1797000000000, sleep: async ms => sleeps.push(ms) });
  eq([r.kind, r.status, r.attempts, r.host, calls.length, sleeps.length], ['ok', 201, 1, 'fcm.googleapis.com', 1, 0], 'send: 201 → ok after one request');
  ok(calls[0].url === EP && calls[0].init.method === 'POST' && /^vapid t=/.test(calls[0].init.headers.Authorization), 'send: the request built above goes to the endpoint');

  let n = 0; const sl = [];
  const busy = async () => (++n === 1 ? mkRes(429, 'slow down', { 'retry-after': '7' }) : mkRes(201));
  const rb = await sendToDevice(dev(K1), { fetchImpl: busy, sleep: async ms => sl.push(ms) });
  eq([rb.kind, rb.attempts, sl], ['ok', 2, [7000]], 'send: 429 with Retry-After 7 → waits 7 s, retries once → ok');
  let n2 = 0;
  const down = async () => { n2++; return mkRes(503); };
  const rd = await sendToDevice(dev(K1), { fetchImpl: down, sleep: async () => {}, retryDelayMs: 1 });
  eq([rd.kind, rd.attempts, n2], ['retry', 2, 2], 'send: 503 twice → gives up after ONE retry');
  let n3 = 0;
  const flaky = async () => { if (++n3 === 1) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); return mkRes(201); };
  const rf = await sendToDevice(dev(K1), { fetchImpl: flaky, sleep: async () => {}, retryDelayMs: 1 });
  eq([rf.kind, rf.attempts], ['ok', 2], 'send: network error then 201 → ok on the retry');
  const rg = await sendToDevice(dev(K1), { fetchImpl: async () => mkRes(410, 'push subscription has unsubscribed or expired.'), sleep: async () => {} });
  eq([rg.kind, rg.status, rg.attempts], ['gone', 410, 1], 'send: 410 → gone, no retry');
  const r404 = await sendToDevice(dev(K1), { fetchImpl: async () => mkRes(404), sleep: async () => {} });
  eq(r404.kind, 'gone', 'send: 404 → gone');
  const ra = await sendToDevice(dev(K1), { fetchImpl: async () => mkRes(403, 'the key in the authorization header does not correspond to the sender ID used to subscribe this user'), sleep: async () => {} });
  eq([ra.kind, ra.attempts], ['auth', 1], 'send: 403 → auth (keys do not match the subscription), no retry');
  // an error / answer that QUOTES the endpoint, token and keys must come back scrubbed
  const echo = async (url) => mkRes(400, `bad request for ${url} token ${EP.split('/').pop()} key ${K1.pub} priv ${K1.priv}`);
  const re = await sendToDevice(dev(K1), { fetchImpl: echo, sleep: async () => {} });
  eq(leaks(JSON.stringify(re), [dev(K1)]), [], 'send: a push-service answer quoting the endpoint / token / keys is scrubbed');
  const thrower = async (url) => { throw new TypeError(`Failed to parse URL from ${url}`); };
  const rt = await sendToDevice(dev(K1), { fetchImpl: thrower, sleep: async () => {} });
  ok(rt.kind === 'network' && leaks(JSON.stringify(rt), [dev(K1)]).length === 0 && /fcm\.googleapis\.com/.test(rt.why), 'send: a fetch error quoting the URL keeps only the host');
  ok(scrub(`see https://fcm.googleapis.com/fcm/send/abc:def?x=1 now`) === 'see https://fcm.googleapis.com/… now', 'scrub: any URL → host only');
  eq(hostOf('nonsense'), '?', 'hostOf: unreadable endpoint → ?');
}

// ── all devices + the CLI ──
const tmp = fs.mkdtempSync(join(os.tmpdir(), 'webpush-test-'));
const D1 = dev(K1), D2 = dev(K2, { name: 'Laptop Firefox', sub: { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABsecretTokenForTheLaptop0123456789abcdef', keys: { p256dh: 'BLaptopP256dhLaptopP256dhLaptopP256dhLaptopP256dh01234567', auth: 'LaptopAuth123456' } } });
const SECRET = JSON.stringify({ v: 1, devices: [D1, D2] });
const run = async (env, fetchImpl, extra = {}) => {
  const lines = [], masks = [], out = join(tmp, `out-${Math.random().toString(36).slice(2)}.txt`);
  fs.writeFileSync(out, '');
  const code = await sendPushMain({ env, fetchImpl, log: l => lines.push(String(l)), mask: m => masks.push(m), output: out, sleep: async () => {}, ...extra });
  const o = {}; for (const l of fs.readFileSync(out, 'utf8').split('\n')) if (l) { const i = l.indexOf('='); o[l.slice(0, i)] = l.slice(i + 1); }
  return { code, lines, masks, out: o, text: lines.join('\n') + '\n' + fs.readFileSync(out, 'utf8') };
};
{
  const s = await sendAll(SECRET, { fetchImpl: async u => mkRes(u.includes('mozilla') ? 410 : 201), sleep: async () => {} });
  eq([s.configured, s.ok, s.gone, s.failed], [2, ['Android Chrome 2026-12-14'], ['Laptop Firefox'], []], 'sendAll: one device ok, the other gone — each device independent');

  const none = await run({}, async () => { throw new Error('must not fetch'); });
  eq([none.code, none.out], [0, { sent: '0', failed: '0', gone: '0' }], 'CLI: no secret → exit 0, nothing sent');
  ok(/no push devices configured/.test(none.text), 'CLI: no secret → "no push devices configured"');
  const req = await run({ PUSH_REQUIRE: '1' }, async () => mkRes(201));
  eq(req.code, 1, 'CLI: PUSH_REQUIRE=1 (Push test) and no secret → exit 1');

  const good = await run({ TASI_PUSH: SECRET, GITHUB_ACTIONS: 'true' }, async () => mkRes(201));
  eq([good.code, good.out], [0, { sent: '2', failed: '0', gone: '0', gone_names: '' }], 'CLI: both accepted → exit 0, outputs sent=2 gone=0');
  ok(/✓ Android Chrome 2026-12-14 \(fcm\.googleapis\.com\)/.test(good.text) && /✓ Laptop Firefox \(updates\.push\.services\.mozilla\.com\)/.test(good.text), 'CLI log: device names + push-service hosts');
  eq(leaks(good.text, [D1, D2]), [], 'CLI log + outputs: no key, endpoint, token, p256dh or auth');
  ok([D1.priv, D1.pub, D1.sub.endpoint, D2.priv, D2.sub.endpoint, D1.sub.keys.auth].every(v => good.masks.includes(v)), 'CLI in GitHub Actions: every key / endpoint registered with ::add-mask:: (separate channel, not the log)');
  const local = await run({ TASI_PUSH: SECRET }, async () => mkRes(201), { mask: null });
  ok(local.code === 0 && leaks(local.text, [D1, D2]).length === 0, 'CLI outside Actions: no mask lines, log still clean');

  const gone = await run({ TASI_PUSH: SECRET, GITHUB_ACTIONS: 'true' }, async u => mkRes(u.includes('mozilla') ? 410 : 201, 'subscription expired'));
  eq([gone.code, gone.out.gone, gone.out.gone_names, gone.out.sent], [3, '1', 'Laptop Firefox', '1'], 'CLI: a gone subscription → exit 3, gone=1, gone_names (the other device still pushed)');
  ok(/::warning::push subscription gone for: Laptop Firefox/.test(gone.text), 'CLI: gone → GitHub warning naming the device');
  eq(leaks(gone.text, [D1, D2]), [], 'CLI gone path: log clean');

  const busy = await run({ TASI_PUSH: SECRET }, async () => mkRes(503, 'unavailable'));
  eq([busy.code, busy.out.failed], [1, '2'], 'CLI: push service down after the retry → exit 1, failed=2');
  const broken = await run({ TASI_PUSH: SECRET.slice(0, 120) }, async () => mkRes(201));
  ok(broken.code === 1 && /not valid JSON/.test(broken.text) && leaks(broken.text, [D1, D2]).length === 0, 'CLI: broken secret → exit 1, clear message, nothing of the secret printed');
  const partial = await run({ TASI_PUSH: JSON.stringify({ v: 1, devices: [D1, { ...D2, priv: K1.priv }] }) }, async () => mkRes(201));
  eq([partial.code, partial.out.sent, partial.out.failed], [1, '1', '1'], 'CLI: one broken device entry → the good one is still pushed, exit 1');
  ok(/Laptop Firefox: private key does not belong/.test(partial.text), 'CLI: the broken entry is named with its reason');

  // waits until GitHub Pages serves the feed just committed, then pushes
  const seen = []; let feedHits = 0;
  const f = async (url, init) => {
    seen.push(url.replace(/\?t=\d+$/, '?t=…'));
    if (url.startsWith('https://omarvita.github.io/Tasi-Dashboard/data/signals.json?t=')) { feedHits++; return mkRes(200, JSON.stringify({ generatedISO: feedHits < 3 ? '2026-12-14T03:55:00.000Z' : '2026-12-14T09:10:00.000Z' })); }
    return mkRes(201);
  };
  const w = await run({ TASI_PUSH: SECRET, PUSH_WAIT_FOR: '2026-12-14T09:10:00.000Z', GITHUB_REPOSITORY: 'omarvita/Tasi-Dashboard' }, f);
  eq([w.code, feedHits, seen.filter(u => !u.includes('github.io')).length], [0, 3, 2], 'CLI: polls the Pages feed until it serves the new generatedISO (3rd poll), then pushes both devices');
  ok(seen.indexOf(EP) > seen.lastIndexOf('https://omarvita.github.io/Tasi-Dashboard/data/signals.json?t=…'), 'CLI: pushes only AFTER Pages serves the new feed');
}
{
  let t = 0; const now = () => t, sleep = async ms => { t += ms; };
  const old = async () => mkRes(200, JSON.stringify({ generatedISO: '2026-12-14T03:55:00.000Z' }));
  const r = await waitForFeed({ url: 'https://x.github.io/r/data/signals.json', expect: '2026-12-14T09:10:00.000Z', fetchImpl: old, sleep, now, maxMs: 60000, everyMs: 15000 });
  eq([r.ok, r.served, r.waitedMs <= 60000], [false, '2026-12-14T03:55:00.000Z', true], 'waitForFeed: Pages never updates → gives up within the limit (push goes out anyway)');
  t = 0;
  const r2 = await waitForFeed({ url: 'https://x.github.io/r/data/signals.json', expect: 'Z', fetchImpl: async () => { throw new Error('offline'); }, sleep, now, maxMs: 30000, everyMs: 15000 });
  eq([r2.ok, r2.served], [false, null], 'waitForFeed: unreachable feed → not ok, never throws');
  eq([pagesFeedUrl('omarvita/Tasi-Dashboard'), pagesFeedUrl('Some-Org/repo.name'), pagesFeedUrl(''), pagesFeedUrl('a/b/c')],
    ['https://omarvita.github.io/Tasi-Dashboard/data/signals.json', 'https://some-org.github.io/repo.name/data/signals.json', null, null], 'Pages feed URL from GITHUB_REPOSITORY (owner lower-cased)');
}
fs.rmSync(tmp, { recursive: true, force: true });

// ── the phone side: the quiet status notice after a push (alerts_core.pushStatusNotice) ──
{
  const at = new Date(2026, 11, 14, 14, 5);
  const B = 'https://omarvita.github.io/Tasi-Dashboard/';
  eq(pushStatusNotice({ n: 2, shown: 2, enabled: true }, at, B), null, 'notice: alert notifications shown → no extra notice');
  const q = pushStatusNotice({ n: 0, shown: 0, enabled: true }, at, B);
  eq([q.kind, q.title, q.body, q.tag, q.silent, q.url], ['ok', '✓ TASI checked 14:05', 'Nothing new for your stocks.', STATUS_TAG, true, B + 'TASI_Dashboard.html?source=push#alerts'],
    'notice: nothing new → quiet "✓ TASI checked 14:05" (silent, tag tasi-status replaces the previous one, opens the app)');
  eq(STATUS_TAG, 'tasi-status', 'notice tag is tasi-status');
  eq(pushStatusNotice({ n: 0, shown: 0, first: true, enabled: true }, at, B).kind, 'first', 'notice: first check on this phone');
  const er = pushStatusNotice({ error: 'signals feed HTTP 404' }, at, B);
  ok(er.kind === 'error' && /failed 14:05/.test(er.title) && /signals feed HTTP 404/.test(er.body) && er.silent, 'notice: a failed check is shown with its error (never swallowed)');
  ok(pushStatusNotice({ n: 3, shown: 0, enabled: false }, at, B).kind === 'off' && /3 new alerts, but alerts are off/.test(pushStatusNotice({ n: 3, shown: 0, enabled: false }, at, B).body), 'notice: alerts switched off → says how many were found');
  ok(/Nothing new.*alerts are off/.test(pushStatusNotice({ n: 0, shown: 0, enabled: false }, at, B).body), 'notice: nothing new while alerts are off says so');
  const ne = pushStatusNotice({ n: 1, shown: 0, enabled: true, notifyError: 'permission denied' }, at, B);
  ok(ne.kind === 'notifyError' && /1 new alert$/.test(ne.title) && /permission denied/.test(ne.body), 'notice: alert notifications failed → one summary with the reason');
  eq(pushStatusNotice({ n: 2, shown: 2, error: 'x' }, at, B).kind, 'error', 'notice: an error always gets a notice');
}

// ── wiring (static checks of the files the coordinator deploys) ──
{
  const sw = fs.readFileSync(join(ROOT, 'sw.js'), 'utf8');
  ok(/addEventListener\('push', e => \{\s*e\.waitUntil\(runPushCheck\(\{ base: BASE, registration: self\.registration \}\)\.catch\(/.test(sw), 'sw.js: push → runPushCheck inside waitUntil, with a catch');
  ok(/kvSet\('lastPush'/.test(sw) && /showNotification\('⚠ TASI check failed'/.test(sw), 'sw.js: even a crashing check records lastPush and shows a notice');
  ok(/addEventListener\('pushsubscriptionchange'/.test(sw) && /kvSet\('pushSubChanged'/.test(sw), 'sw.js: pushsubscriptionchange is recorded (and the owner told)');
  const al = fs.readFileSync(join(ROOT, 'app', 'alerts.mjs'), 'utf8');
  ok(/export async function runPushCheck/.test(al) && /runAlertCheck\(\{ base, notify: true, registration, source: 'push' \}\)/.test(al) && /await kvSet\('lastPush', rec\)/.test(al), 'alerts.mjs: runPushCheck runs the check with notifications and records lastPush');
  const yml = fs.readFileSync(join(ROOT, '.github', 'workflows', 'signals.yml'), 'utf8');
  ok(/TASI_PUSH: \$\{\{ secrets\.TASI_PUSH \}\}/.test(yml) && /steps\.build\.outputs\.events != '0'/.test(yml) && /node scripts\/send_push\.mjs/.test(yml), 'signals.yml: push step only when events were added, secret passed in env');
  ok(/id: push\s+if:[^\n]+\n\s+continue-on-error: true/.test(yml), 'signals.yml: the push step never fails the job');
  ok(/if: steps\.push\.outputs\.gone == '1'/.test(yml) && /Phone push subscription expired — set it up again/.test(yml), 'signals.yml: gone subscription → one deduped issue');
  const bs = fs.readFileSync(join(ROOT, 'scripts', 'build_signals.mjs'), 'utf8');
  ok(/signals=ok\\nevents=\$\{fresh\.length\}\\n/.test(bs), 'build_signals: writes events=<new events this run> next to signals=ok');
  const pt = fs.readFileSync(join(ROOT, '.github', 'workflows', 'push-test.yml'), 'utf8');
  ok(/\non:\n  workflow_dispatch:\n\n/.test(pt) && /PUSH_REQUIRE: '1'/.test(pt) && !/schedule:|workflow_run:/.test(pt), 'push-test.yml: by hand only, requires the secret');
  ok(!/mailto:|@gmail|@[a-z0-9-]+\.[a-z]{2,}/i.test(fs.readFileSync(join(ROOT, 'scripts', 'lib', 'webpush.mjs'), 'utf8').replace(/\/\/[^\n]*/g, '')), 'webpush.mjs code contains no e-mail address');
  ok(/localStorage\.setItem\(_PUSH_LS/.test(src) && !/fetch\([^)]*_pushLoad|fetch\([^)]*push-json/.test(src), 'page: keys + subscription only in localStorage (never fetched / sent)');
}

console.log(`webpush tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
