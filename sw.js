// TASI Dashboard — service worker (module) for the installable app.
// 1. Offline: the page, its data files and Chart.js are cached; pages and data are network-first (always fresh when
//    online, last copy when offline), icons / app code cache-first. Other hosts (Yahoo, proxies, Google sign-in,
//    Drive) are never touched.
// 2. Background alerts: Chrome's Periodic Background Sync wakes this worker (tag 'tasi-alerts', ~once a day — the
//    browser decides) → app/alerts.mjs fetches data/signals.json, diffs it with what this phone saw last time, with
//    the owner's own list / weights / rules from IndexedDB, and shows notifications. Nothing leaves the phone.
import { runAlertCheck, kvSet } from './app/alerts.mjs';

const CACHE = 'tasi-app-v13';   // bump whenever app/*.mjs or scripts/lib/signals_diff.mjs change (they are served cache-first)
const BASE = self.registration.scope;                       // …/Tasi-Dashboard/
const SHELL = ['TASI_Dashboard.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'app/alerts.mjs', 'app/alerts_core.mjs', 'scripts/lib/signals_diff.mjs'].map(p => BASE + p);
// Data files for offline use. On the first visit the page has just downloaded them (before this worker existed), so
// 'force-cache' normally takes them from the browser's HTTP cache instead of downloading ~7 MB again.
const DATA = ['data/market_snapshot.json', 'data/statements_snapshot.json', 'data/signals.json', 'data/backtest.json', 'data/universe.json', 'data/gold_long.json', 'data/paper.json'].map(p => BASE + p);
const CHART = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/';

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' }))));
    await Promise.allSettled(DATA.map(async u => { const r = await fetch(new Request(u, { cache: 'force-cache' })); if (r.ok) await c.put(u, r); }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('tasi-app-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

const keyOf = url => { const u = new URL(url); return u.origin + u.pathname; };   // ?_cb=… cache-busters share one entry
async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, bad) => setTimeout(() => bad(new Error('timeout')), 12000))]);
    if (res && res.ok) { c.put(keyOf(req.url), res.clone()).catch(() => {}); return res; }
    if (res && res.status === 304) return res;
    return (await c.match(keyOf(req.url))) || res;   // the site answers with an error (a new version is being published): the last good copy
  } catch (err) {
    const hit = await c.match(keyOf(req.url));
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(req, key) {
  const c = await caches.open(CACHE);
  const hit = await c.match(key);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) c.put(key, res.clone()).catch(() => {});
  return res;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.href.startsWith(BASE)) {
    const p = url.pathname;
    if (p.includes('/data/ohlcv/')) return;   // the page keeps its own copy of the daily candles — no second one here
    if (p.endsWith('/') || /\.(html|json|webmanifest)$/i.test(p)) e.respondWith(networkFirst(req));
    else if (/\.(png|svg|mjs|js|css)$/i.test(p)) e.respondWith(cacheFirst(req, keyOf(req.url)));
    return;
  }
  if (url.href.startsWith(CHART)) e.respondWith(cacheFirst(req, url.href));
});

// Background check (Periodic Background Sync — installed app only; the browser sets the rhythm).
self.addEventListener('periodicsync', e => {
  // A failed background run (offline, feed unreachable …) is recorded too, so ⚙ Settings can say why nothing arrived.
  if (e.tag === 'tasi-alerts') e.waitUntil(runAlertCheck({ base: BASE, notify: true, registration: self.registration, source: 'bg' })
    .catch(err => kvSet('lastBg', { t: new Date().toISOString(), n: 0, shown: 0, error: String((err && err.message) || err) }).catch(() => {})));
});
// "Check now" / "Test notification" from ⚙ Settings → 📲 App & alerts.
self.addEventListener('message', e => {
  const d = e.data || {}, port = e.ports && e.ports[0];
  const reply = m => { try { port ? port.postMessage(m) : e.source && e.source.postMessage(m); } catch (x) {} };
  if (d.type === 'check') {
    e.waitUntil(runAlertCheck({ base: BASE, notify: true, registration: self.registration })
      .then(r => reply({ ok: !r.error, error: r.error, n: r.alerts.length, first: r.first, generated: r.generated, notifyError: r.notifyError }))
      .catch(err => reply({ ok: false, error: String(err && err.message || err) })));
  } else if (d.type === 'test') {
    e.waitUntil(self.registration.showNotification('TASI alerts are on', { body: 'This is how alerts will look. Tap to open the dashboard.',
      tag: 'tasi-test', icon: BASE + 'icons/icon-192.png', badge: BASE + 'icons/icon-192.png', data: { url: BASE + 'TASI_Dashboard.html?source=alert#alerts' } })
      .then(() => reply({ ok: true })).catch(err => reply({ ok: false, error: String(err) })));
  }
});
// Tap on a notification → focus the open dashboard (and open the stock) or start it.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || BASE + 'TASI_Dashboard.html';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => c.url.startsWith(BASE));
    if (w) { await w.focus(); w.postMessage({ type: 'open', url }); return; }
    await self.clients.openWindow(url);
  })());
});
