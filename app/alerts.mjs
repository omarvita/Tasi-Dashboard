// Installable-app alerts — device glue: IndexedDB store, fetching the public feed, showing notifications.
// Used by the service worker (sw.js: background check, "check now" message) and by the page (check on open,
// ⚙ Settings → 📲 App & alerts). The owner's list / weights / rules / alert history stay in this browser only.
import { computeAlerts, notificationPlan, pushStatusNotice, STATUS_TAG, DEFAULT_RULES } from './alerts_core.mjs';

const DB = 'tasi-app', STORE = 'kv';
function idb() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}
export async function kvGet(key) {
  const db = await idb();
  try {
    return await new Promise((ok, bad) => { const q = db.transaction(STORE, 'readonly').objectStore(STORE).get(key); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
  } finally { db.close(); }
}
export async function kvSet(key, val) {
  const db = await idb();
  try {
    await new Promise((ok, bad) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(val, key); tx.oncomplete = () => ok(); tx.onerror = () => bad(tx.error); });
  } finally { db.close(); }
}

// Stored rules are merged over the defaults, so a rule added in a later version starts at its default value.
export async function getPrefs() { const s = (await kvGet('prefs')) || {}; return { enabled: false, myTickers: [], weights: null, trendMode: 'entry', mainOnly: false, ...s, rules: { ...DEFAULT_RULES, ...(s.rules || {}) } }; }
export async function setPrefs(patch) { const p = await getPrefs(); const n = { ...p, ...patch, rules: { ...p.rules, ...((patch && patch.rules) || {}) } }; await kvSet('prefs', n); return n; }

// One check: fetch the feed, diff against what this device saw last time, store, optionally notify.
// base = the app's scope URL (ends with '/'). source 'bg' = the phone's background wake-up (Periodic Background Sync):
// that run is also recorded as 'lastBg' so ⚙ Settings can show whether — and when — Android last ran it.
// Returns { alerts, generated, first, notifyError, shown, enabled }.
export async function runAlertCheck({ base, notify = false, registration = null, source = null } = {}) {
  const prefs = await getPrefs();
  const res = await fetch(`${base}data/signals.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`signals feed HTTP ${res.status}`);
  const sig = await res.json();
  const prev = await kvGet('lastSnap');
  const { alerts, snap, first, unsupported } = computeAlerts(prev, sig, prefs, { log: (await kvGet('alertLog')) || [], nowMs: Date.now() });
  const now = new Date().toISOString();
  if (unsupported != null) {   // feed version this app code does not know: nothing stored, nothing alerted — logged and shown in Settings
    const error = `signals feed version ${unsupported} is not supported by this app version — reload the dashboard to update`;
    console.warn('[alerts]', error);
    await kvSet('lastCheck', { t: now, n: 0, generated: sig.generatedISO || null, first: false, bg: !!notify, error });
    return { alerts: [], generated: sig.generatedISO || null, first: false, notifyError: null, error };
  }
  await kvSet('lastSnap', snap);
  const stamped = alerts.map(a => ({ ...a, t: now }));
  if (stamped.length) await kvSet('alertLog', [...stamped, ...((await kvGet('alertLog')) || [])].slice(0, 200));
  let notifyError = null, shown = 0;
  if (notify && registration && prefs.enabled && stamped.length) {
    // A blocked / unsupported notification must never lose the alert: it is already in the alert log above.
    try {
      for (const n of notificationPlan(stamped, base)) {
        await registration.showNotification(n.title, { body: n.body, tag: n.tag, icon: `${base}icons/icon-192.png`, badge: `${base}icons/icon-192.png`, data: { url: n.url } });
        shown++;
      }
    } catch (e) { notifyError = String((e && e.message) || e); }
  }
  await kvSet('lastCheck', { t: now, n: stamped.length, generated: sig.generatedISO || null, first: !!first, bg: !!notify, ...(notifyError ? { notifyError } : {}) });
  if (source === 'bg') await kvSet('lastBg', { t: now, n: stamped.length, shown, ...(notifyError ? { notifyError } : {}), ...(!prefs.enabled ? { off: true } : {}) });
  return { alerts: stamped, generated: sig.generatedISO || null, first: !!first, notifyError, shown, enabled: !!prefs.enabled };
}

// SERVER PUSH (sw.js 'push'): the server wakes the phone with an EMPTY push after each data update that added events
// (scripts/send_push.mjs, secret TASI_PUSH). Runs the same check as the background check; when no alert notification
// was shown, shows ONE quiet status notice (Chrome requires a visible notification per push — alerts_core
// pushStatusNotice), and records the run as 'lastPush' { t, n, shown, first?, error?, notifyError?, notice?,
// noticeError?, off?, generated? } for ⚙ Settings. A failing check is recorded and announced, never swallowed.
export async function runPushCheck({ base, registration }) {
  let r = null, error = null;
  try { r = await runAlertCheck({ base, notify: true, registration, source: 'push' }); }
  catch (e) { error = String((e && e.message) || e); }
  if (r && r.error) error = r.error;
  let enabled = r ? r.enabled : null;
  if (enabled == null) { try { enabled = !!(await getPrefs()).enabled; } catch (e) { enabled = null; } }
  const at = new Date();
  const out = { n: r ? r.alerts.length : 0, shown: r ? r.shown || 0 : 0, first: !!(r && r.first), error, notifyError: r ? r.notifyError : null, enabled };
  const notice = pushStatusNotice(out, at, base);
  let noticeError = null;
  try {
    if (notice) {
      await registration.showNotification(notice.title, { body: notice.body, tag: notice.tag, silent: true, renotify: false,
        icon: `${base}icons/icon-192.png`, badge: `${base}icons/icon-192.png`, data: { url: notice.url } });
    } else if (registration.getNotifications) {   // real alerts shown → an older "✓ checked" notice is out of date
      for (const n of await registration.getNotifications({ tag: STATUS_TAG })) n.close();
    }
  } catch (e) { noticeError = String((e && e.message) || e); }
  const rec = { t: at.toISOString(), n: out.n, shown: out.shown, ...(out.first ? { first: true } : {}), ...(error ? { error } : {}),
    ...(out.notifyError ? { notifyError: out.notifyError } : {}), ...(notice ? { notice: notice.kind } : {}), ...(noticeError ? { noticeError } : {}),
    ...(enabled === false ? { off: true } : {}), ...(r && r.generated ? { generated: r.generated } : {}) };
  await kvSet('lastPush', rec);
  return rec;
}
