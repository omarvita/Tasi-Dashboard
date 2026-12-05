// Installable-app alerts — PURE logic (no IndexedDB / network / DOM), shared by the service worker (background
// check), the page (check on open) and the Node tests. Reads the public server feed data/signals.json (derived
// scores only) and turns the change since the LAST CHECK ON THIS DEVICE into alerts for the owner's own list.
//
// Privacy: the owner's holdings / watchlist / weights live only on the device (IndexedDB 'tasi-app'); nothing here
// is sent anywhere — the server feed is the same for everyone and the filtering happens on the phone.
//
// Personal weights: the feed's Combined / signal / rank use the dashboard's DEFAULT weights. When the owner uses
// other weights, both the previous and the new feed are re-scored with HIS weights (same formula as the page,
// signals_diff.combinedFrom) and re-ranked (Combined desc, ties by ticker — the dashboard's live-rank order) before
// diffing, so alerts match what his dashboard shows.
import { diffSignals, combinedFrom, signalOf, SIGNALS_SCHEMA, WEIGHT_KEYS } from '../scripts/lib/signals_diff.mjs';

export const DEFAULT_RULES = Object.freeze({
  myStatements: true,   // a stock I hold / watch published a new financial statement
  mySignals: true,      // one of my stocks changed signal (e.g. HOLD → BUY, BUY → SELL)
  myTop25Out: true,     // one of my stocks left the top 25 (the Strategy card's sell hint)
  myFv: true,           // one of my stocks' fair-value upside rose above +30%
  anyStrongBuy: true,   // ANY stock turned STRONG BUY
  anyTop25In: false,    // ANY stock entered the top 25 (noisier)
  trendUp: true,        // a top-25 stock moved back above its 200-day average (Strategy card: new buy candidate)
  myTrendDown: false,   // one of my stocks fell below its 200-day average (a sell signal only in "buy and keep only in an uptrend")
  assets: true,         // gold / Bitcoin radar zone changed
});
// The Strategy card's trend setting (tasi_strategy_cfg.trend), mirrored into prefs.trendMode by the page:
// 'entry' (default) | 'entryExit' | 'off'. 'off' → no trend alerts and no "wait" notes.
export const TREND_MODES = ['entry', 'entryExit', 'off'];
export const TREND_REPEAT_DAYS = 7;   // the same stock crossing its 200-day average again within a week is not re-alerted

const fin = x => typeof x === 'number' && Number.isFinite(x);
const normTk = t => String(t || '').trim().toUpperCase();

// Weights object from the page's SCORE_WEIGHTS (any scale) → {fundamental..momentum} or null when unusable.
export function cleanWeights(w) {
  if (!w || typeof w !== 'object') return null;
  const o = {}; let tot = 0;
  for (const k of WEIGHT_KEYS) { const v = Number(w[k]) || 0; o[k] = v > 0 ? v : 0; tot += o[k]; }
  return tot > 0 ? o : null;
}

// What we keep on the device between checks: only what the diff needs (no events list).
export function compactSignals(sig) {
  const stocks = {};
  for (const [tk, s] of Object.entries((sig && sig.stocks) || {})) {
    if (!s) continue;
    stocks[tk] = { n: s.n, nomu: !!s.nomu, dl: !!s.dl, comp: s.comp || null, c: fin(s.c) ? s.c : null, sig: s.sig || null,
      r: fin(s.r) ? s.r : null, fvUp: fin(s.fvUp) ? s.fvUp : null, fvPE: !!s.fvPE, q: s.q || null, a: s.a || null,
      tr: fin(s.tr) ? s.tr : null, ab: typeof s.ab === 'boolean' ? s.ab : null };
  }
  return { v: SIGNALS_SCHEMA, generated: sig && sig.generated || null, generatedISO: sig && sig.generatedISO || null,
    weights: (sig && sig.weights) || null, assets: (sig && sig.assets) || null, stocks };
}

// Re-score and re-rank a compact feed with the given weights (live-rank order: Combined desc, ties by ticker).
// opts.mainOnly (the Strategy card's "Main Market only"): rank the Main-Market stocks among themselves; Nomu
// stocks keep their scores but get no rank (so no top-25 / trend events for them).
export function personalise(snap, weights, opts) {
  const W = cleanWeights(weights) || cleanWeights(snap.weights);
  const stocks = {};
  for (const [tk, s] of Object.entries(snap.stocks || {})) {
    const c = (s.comp && !s.dl) ? combinedFrom(s.comp, W) : (fin(s.c) ? s.c : null);
    stocks[tk] = { ...s, c, sig: c != null && !s.dl ? signalOf(c) : s.sig, r: null };
  }
  const mainOnly = !!(opts && opts.mainOnly);
  const ranked = Object.keys(stocks).filter(tk => !stocks[tk].dl && fin(stocks[tk].c) && !(mainOnly && stocks[tk].nomu))
    .sort((a, b) => (stocks[b].c - stocks[a].c) || (a < b ? -1 : a > b ? 1 : 0));
  ranked.forEach((tk, i) => { stocks[tk].r = i + 1; });
  return { v: SIGNALS_SCHEMA, weights: W, assets: snap.assets, stocks };
}

// Is this event wanted under the rules for this owner's list? assets = prefs.myAssets {gold, btc}: gold / Bitcoin
// radar-zone alerts only for what is held (the page's list: gold holding / spot-bitcoin ETF).
export function wanted(e, mine, rules, assets) {
  const R = { ...DEFAULT_RULES, ...(rules || {}) };
  const own = e.tk && mine.has(normTk(e.tk));
  switch (e.type) {
    case 'statement': return R.myStatements && own;
    case 'signal': return (R.mySignals && own) || (R.anyStrongBuy && e.to === 'STRONG BUY');
    case 'rank': return (R.myTop25Out && own && e.dir === 'out') || (R.anyTop25In && e.dir === 'in');
    case 'fv': return R.myFv && own;
    case 'trend': return (R.trendUp && e.dir === 'up') || (R.myTrendDown && own && e.dir === 'down');
    case 'zone': return !!R.assets && !!(assets && assets[e.asset] === true);
    default: return false;   // init / reset / new: housekeeping, never notified
  }
}

const pctTxt = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
// "Buy" news about a stock that is below its 200-day average: the Strategy card would say wait → say so in the alert.
function waitNote(e, s) {
  if (!s || s.ab !== false) return e;
  const buyish = (e.type === 'signal' && (e.to === 'BUY' || e.to === 'STRONG BUY')) || (e.type === 'rank' && e.dir === 'in') || e.type === 'fv';
  if (!buyish) return e;
  return { ...e, wait: true, msg: `${e.msg} · ⏳ below its 200-day average${fin(s.tr) ? ` (${pctTxt(s.tr)})` : ''} — wait for the uptrend` };
}

// prevSnap: what this device saw at its last check (compactSignals) or null; sig: the new feed; prefs:
// { myTickers:[…], weights, rules, trendMode }; opts: { log: recent alerts on this device (alertLog), nowMs } — a
// stock that crossed its 200-day average in the same direction within TREND_REPEAT_DAYS is not alerted again (prices
// hovering around the average). → { alerts:[{tk,type,msg,…}], snap: compact new feed, first }
export function computeAlerts(prevSnap, sig, prefs, opts) {
  // A feed of another schema version (the server moved on, this cached app code did not): no alerts and the stored
  // snapshot is left alone — reading it as v1 would produce garbage alerts.
  if (!sig || sig.v !== SIGNALS_SCHEMA) return { alerts: [], snap: prevSnap || null, first: false, unsupported: (sig && sig.v != null) ? sig.v : 'missing' };
  const snap = compactSignals(sig);
  if (!prevSnap || prevSnap.v !== SIGNALS_SCHEMA || !prevSnap.stocks) return { alerts: [], snap, first: true };
  if (snap.generated && prevSnap.generated && snap.generated <= prevSnap.generated) return { alerts: [], snap: prevSnap, first: false };
  const P = prefs || {};
  const W = cleanWeights(P.weights) || cleanWeights(snap.weights);
  const PO = { mainOnly: !!P.mainOnly };
  const nextP = personalise(snap, W, PO);
  const evts = diffSignals(personalise(prevSnap, W, PO), nextP);
  const mine = new Set((P.myTickers || []).map(normTk));
  const trendOff = P.trendMode === 'off';
  const nowMs = (opts && fin(opts.nowMs)) ? opts.nowMs : Date.now();
  const recent = new Set(((opts && opts.log) || []).filter(a => a && a.type === 'trend' && a.t && nowMs - Date.parse(a.t) < TREND_REPEAT_DAYS * 864e5)
    .map(a => `${normTk(a.tk)}|${a.dir}`));
  const seen = new Set(), alerts = [];
  for (let e of evts) {
    if (e.type === 'trend' && (trendOff || recent.has(`${normTk(e.tk)}|${e.dir}`))) continue;
    // Main Market only: Nomu stocks are not alerted unless they are on my own list
    if (PO.mainOnly && e.tk && nextP.stocks[e.tk] && nextP.stocks[e.tk].nomu && !mine.has(normTk(e.tk))) continue;
    if (!wanted(e, mine, P.rules, P.myAssets)) continue;
    const k = `${e.tk}|${e.type}|${e.kind || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!trendOff && e.tk) e = waitNote(e, nextP.stocks[e.tk]);
    alerts.push({ ...e, mine: !!(e.tk && mine.has(normTk(e.tk))) });
  }
  // Own stocks first, then statements, signals, …
  const order = { statement: 0, signal: 1, trend: 2, rank: 3, fv: 4, zone: 5 };
  alerts.sort((a, b) => (b.mine - a.mine) || ((order[a.type] ?? 9) - (order[b.type] ?? 9)) || String(a.tk).localeCompare(String(b.tk)));
  return { alerts, snap, first: false };
}

// Notifications to show for a batch: ≤ 3 alerts → one each; more → one summary (Android groups them anyway).
export function notificationPlan(alerts, baseUrl) {
  const url = tk => `${baseUrl}TASI_Dashboard.html?source=alert${tk && /\.SR$/i.test(tk) ? `#stock=${encodeURIComponent(tk)}` : '#alerts'}`;
  if (!alerts.length) return [];
  if (alerts.length <= 3) return alerts.map(a => ({ title: titleOf(a), body: a.msg, tag: `tasi-${a.tk}-${a.type}`, url: url(a.tk) }));
  const lines = alerts.slice(0, 5).map(a => '• ' + a.msg);
  if (alerts.length > 5) lines.push(`… and ${alerts.length - 5} more`);
  return [{ title: `TASI: ${alerts.length} alerts`, body: lines.join('\n'), tag: 'tasi-summary', url: url(null) }];
}
function titleOf(a) {
  const t = { statement: '📄 New statement', signal: a.to === 'STRONG BUY' ? '🟢 Strong buy' : a.to === 'SELL' ? '🔴 Sell signal' : '📊 Signal change',
    rank: a.dir === 'out' ? '⚠ Left the top 25' : '⬆ Entered the top 25', fv: '💰 Fair-value gap', zone: '🪙 Radar zone',
    trend: a.dir === 'up' ? '📈 Back in an uptrend' : '📉 Below its 200-day average' }[a.type] || 'TASI alert';
  return a.wait ? `${t} · ⏳ wait` : t;
}
