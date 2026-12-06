// Dividend helpers for scripts/fetch_market_data.mjs (pure except collectDivPay's injected fetcher):
//
// (1) QUOTE DIVIDEND-YIELD GUARD — Yahoo's v7 `trailingAnnualDividendYield` was stored unchecked (one stock read
//     35.9 % with no dividend in 11 years of events). guardQuoteDy nulls `dy` on a quote when it is implausible:
//       • dy > DY_MAX (20 %), or
//       • the snapshot's dividend events are usable (a good events fetch exists) and dy > max(3 × the yield implied by
//         the dividends with an ex-date in the last 13 months ÷ price, DY_FLOOR 1 %) — so a stock with no dividend in
//         13 months keeps at most a 1 % quote yield.
//     (The page stops scoring quote dy in another batch; this is a data guard + log.)
//
// (2) DIVIDEND PAYMENT DATES — the snapshot's events carry EX-dates only; the portfolio wants to date automatic
//     dividends on the PAYMENT day. Stored ADDITIVELY, accumulated across runs:
//       divPay: { fetched: <ms of the last run that got any answer>, stats: { stocks, pairs, v7, ce, ceReq, ceFail },
//                 data: { "1120.SR": [[exSec, paySec], …] } }        oldest first, one entry per ex-date (UTC day)
//     Sources, in order: the v7 quote the job already fetches (`dividendDate` = latest / next payment date, sometimes
//     `exDividendDate`), then Yahoo quoteSummary `modules=calendarEvents` (same crumb + cookie) ONLY for stocks
//     without a v7 date that have an event ex-date in the last 75 days or an upcoming one (≤ DIVPAY_CE_MAX requests per
//     run, polite pacing, never fatal). A payment date is paired with the event ex-date on the same day as Yahoo's
//     exDividendDate when given, else with the latest event ex-date ≤ the payment date. Sanity: ex ≤ pay ≤ ex + 120
//     days (UTC days), else dropped. Merge by ex-date day: the newest observation wins (a revised payment date).

export const DY_MAX = 0.20;
export const DY_FLOOR = 0.01;
export const DY_EVENTS_MONTHS = 13;
export const PAY_MAX_DAYS = 120;
export const DIVPAY_RECENT_DAYS = 75;
export const DIVPAY_CE_MAX = 60;
export const DIVPAY_KEEP_YEARS = 11;
const DAY = 86400;
const dayOf = t => Math.floor((t < 1e11 ? t : t / 1000) / DAY);
const secOf = v => {                                    // Yahoo: number (sec) or { raw, fmt }; ms tolerated
  const x = Number(v && typeof v === 'object' ? v.raw : v);
  if (!Number.isFinite(x) || x <= 0) return null;
  return x > 1e11 ? Math.round(x / 1000) : Math.round(x);
};

// Σ dividends with an ex-date in (now − months, now] ÷ price (fraction), or null without a price.
export function impliedYield(divs, price, nowSec, months = DY_EVENTS_MONTHS) {
  if (!(price > 0)) return null;
  const from = nowSec - months * 30.44 * DAY;
  let s = 0;
  for (const e of divs || []) { const t = Number(e && e[0]), a = Number(e && e[1]); if (t > from && t <= nowSec && a > 0) s += a; }
  return s / price;
}

// Null implausible quote yields IN PLACE. events = snapshot events block ({ fetched, data: { tk: { d } } }) or null.
// → { nulled: [{ tk, dy, implied }], checked }
export function guardQuoteDy(quotes, events, nowSec) {
  const usable = !!(events && events.fetched > 0 && events.data && typeof events.data === 'object');
  const nulled = []; let checked = 0;
  for (const [tk, q] of Object.entries(quotes || {})) {
    if (!q || q.dy == null) continue;
    checked++;
    const dy = Number(q.dy);
    let bad = !Number.isFinite(dy) || dy < 0 || dy > DY_MAX, implied = null;
    if (!bad && usable) {
      implied = impliedYield(events.data[tk] && events.data[tk].d, q.p, nowSec);
      if (implied != null && dy > Math.max(3 * implied, DY_FLOOR)) bad = true;
    }
    if (bad) { nulled.push({ tk, dy, implied: implied == null ? null : Math.round(implied * 1e4) / 1e4 }); q.dy = null; }
  }
  return { nulled, checked };
}

// Yahoo quoteSummary calendarEvents → { pay, ex } (seconds; either may be null) or null.
export function parseCalendarEvents(j) {
  const ce = j && j.quoteSummary && Array.isArray(j.quoteSummary.result) && j.quoteSummary.result[0] && j.quoteSummary.result[0].calendarEvents;
  if (!ce || typeof ce !== 'object') return null;
  const pay = secOf(ce.dividendDate), ex = secOf(ce.exDividendDate);
  return pay || ex ? { pay, ex } : null;
}

// Pair one payment date with an ex-date. exList = the stock's event dividends [[exSec, amt]], ex = Yahoo's ex-date
// (optional). → [exSec, paySec] or null (no plausible ex-date, or the sanity window fails).
export function pairPayDate(exList, pay, ex) {
  pay = secOf(pay); ex = secOf(ex);
  if (!pay) return null;
  const evs = (exList || []).map(e => Number(e && e[0])).filter(t => t > 0).sort((a, b) => a - b);
  let exSec = null;
  if (ex) {
    const d = dayOf(ex);
    exSec = evs.find(t => Math.abs(dayOf(t) - d) <= 1) || ex;      // the event's own stamp when it is listed
  } else {
    for (const t of evs) if (dayOf(t) <= dayOf(pay)) exSec = t;
  }
  if (!exSec) return null;
  const gap = dayOf(pay) - dayOf(exSec);
  return gap >= 0 && gap <= PAY_MAX_DAYS ? [exSec, pay] : null;
}

// Merge previous divPay data with this run's pairs ({ tk: [[ex, pay], …] }); fresh wins on the same ex-date day.
// Entries older than DIVPAY_KEEP_YEARS dropped; invalid ones never enter. → { data, added, changed }
export function mergeDivPay(prevData, fresh, nowSec) {
  const minSec = nowSec - DIVPAY_KEEP_YEARS * 365.25 * DAY;
  const out = {}; let added = 0, changed = 0;
  const tks = new Set([...Object.keys(prevData || {}), ...Object.keys(fresh || {})]);
  for (const tk of [...tks].sort()) {
    const m = new Map();
    for (const p of (prevData && prevData[tk]) || []) {
      const e = secOf(p && p[0]), y = secOf(p && p[1]);
      if (e && y && e >= minSec && dayOf(y) >= dayOf(e) && dayOf(y) - dayOf(e) <= PAY_MAX_DAYS) m.set(dayOf(e), [e, y]);
    }
    for (const p of (fresh && fresh[tk]) || []) {
      const e = secOf(p && p[0]), y = secOf(p && p[1]);
      if (!e || !y || e < minSec || dayOf(y) < dayOf(e) || dayOf(y) - dayOf(e) > PAY_MAX_DAYS) continue;
      const k = dayOf(e), cur = m.get(k);
      if (!cur) added++; else if (cur[1] !== y || cur[0] !== e) changed++;
      m.set(k, [e, y]);
    }
    if (m.size) out[tk] = [...m.values()].sort((a, b) => a[0] - b[0]);
  }
  return { data: out, added, changed };
}

// This run's payment dates. quoteDiv = { tk: { pay, ex } } from the v7 quotes; events = snapshot events block;
// prev = previous divPay block; get(tk) → quoteSummary JSON (null → calendarEvents not attempted, e.g. no crumb);
// quotesOk = the v7 quotes answered this run (→ `fetched` advances); wait(ms) between requests. → { block, stats, added, changed }
export async function collectDivPay({ tickers, quoteDiv, events, prev, get, nowSec, quotesOk = false, wait = ms => new Promise(r => setTimeout(r, ms)), max = DIVPAY_CE_MAX, gapMs = 350 }) {
  const fresh = {}, stats = { v7: 0, ce: 0, ceReq: 0, ceFail: 0, ceTried: 0, dropped: 0 };
  const evD = tk => (events && events.data && events.data[tk] && events.data[tk].d) || [];
  const put = (tk, p) => { (fresh[tk] || (fresh[tk] = [])).push(p); };
  const withV7 = new Set();
  for (const tk of tickers || []) {
    const q = quoteDiv && quoteDiv[tk];
    if (!q || !secOf(q.pay)) continue;
    const p = pairPayDate(evD(tk), q.pay, q.ex);
    if (p) { put(tk, p); stats.v7++; withV7.add(tk); } else stats.dropped++;
  }
  // calendarEvents only where it can matter now: a recent (≤ 75 d) or upcoming ex-date, no v7 date, not already known
  const prevData = (prev && prev.data) || {};
  const cands = [];
  for (const tk of tickers || []) {
    if (withV7.has(tk)) continue;
    const exs = evD(tk).map(e => Number(e[0])).filter(t => t > 0);
    const qEx = secOf(quoteDiv && quoteDiv[tk] && quoteDiv[tk].ex);
    if (qEx) exs.push(qEx);
    const recent = exs.filter(t => t > nowSec - DIVPAY_RECENT_DAYS * DAY).sort((a, b) => b - a);
    if (!recent.length) continue;
    const known = new Set(((prevData[tk]) || []).map(p => dayOf(p[0])));
    if (known.has(dayOf(recent[0]))) continue;
    cands.push([tk, recent[0]]);
  }
  cands.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  let streak = 0;
  if (typeof get === 'function') {
    for (const [tk] of cands.slice(0, max)) {
      stats.ceTried++;
      try {
        const j = await get(tk);
        stats.ceReq++; streak = 0;
        const ce = parseCalendarEvents(j);
        if (ce && ce.pay) { const p = pairPayDate(evD(tk), ce.pay, ce.ex); if (p) { put(tk, p); stats.ce++; } else stats.dropped++; }
      } catch (e) { stats.ceFail++; if (++streak >= 8) break; }    // Yahoo refusing: stop, try again next run
      await wait(gapMs);
    }
  }
  stats.ceCands = cands.length;
  const m = mergeDivPay(prevData, fresh, nowSec);
  const answered = stats.v7 > 0 || stats.ceReq > 0 || !!quotesOk;
  const pairs = Object.values(m.data).reduce((s, a) => s + a.length, 0);
  const block = { fetched: answered ? Math.round(nowSec * 1000) : ((prev && prev.fetched) || 0),
                  stats: { stocks: Object.keys(m.data).length, pairs, v7: stats.v7, ce: stats.ce, ceReq: stats.ceReq, ceFail: stats.ceFail },
                  data: m.data };
  return { block, stats, added: m.added, changed: m.changed };
}
