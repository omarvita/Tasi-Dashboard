// Pure engine of the LIVE TRACK RECORD (forward paper portfolio) → data/paper.json. Written by
// scripts/build_signals.mjs after every signals build (same headless page, same default-weight scores and
// live ranks the feed publishes). No I/O, no clock reads: step(prevState, today) → newState, everything
// unit-tested in tests/paper.test.mjs.
//
// WHY: every rule the owner adopted (weights, hold-while-viable ≥ 65 within the top 25, buy only above the
// 200-day average) was chosen on ~5 years of PAST data. This record follows the same rule FORWARD from its
// start date with the prices of the day, so its result is genuine out-of-sample evidence.
//
// ── The rule (per track) ─────────────────────────────────────────────────────────────────────────────
// = the strategy lab's _btHoldPickGate(ranked, w, 10, 25, 65, entryOk = above 200-day average, exitOk = null,
// buyRank = 25) = the 📋 Strategy card's default (trend 'entry'):
//   • keep a holding while rank ≤ 25 AND Combined ≥ 65 (at most 10, best-ranked first);
//   • fill free slots with the best-ranked stocks not kept, among the top 25, that are ABOVE their 200-day
//     average (ab === true; no reading never qualifies); a slot with no such stock stays in CASH (earns 0);
//   • SLOT weights: every position is 1/10 of the portfolio — kept positions are reset to 1/10 at every
//     rebalance (trimmed / topped up), exactly like the lab.
// Tracks: `main` (PRIMARY — the owner's focus) = Main Market only: Nomu rows dropped, ranks WITHIN the Main
// Market (row.rm) — the lab's `hold65t200Main` and the card with "Main Market only"; `all` = every stock,
// overall rank (row.r) — the lab's `hold65t200` and the card's default (comparison); `mainCloud` (added
// 2026-12-14) = `main` with the card's OPTIONAL "200-day + cloud" buy check (trend 'entryCloud'): a new buy must
// ALSO be above its Ichimoku cloud (row.ac === true — the page's _cloud: close-based 9 / 26 / 52 cloud drawn 26
// sessions ahead, strict price > cloud top; no reading never qualifies); keep rule unchanged — the lab's
// `hold65t200cMain`. A track that did not exist when the record started is ADDED by the first post-close build
// that knows it (TRACK_ADDED: 100,000 SAR on that build's date, buys at once, carries its own `start`); the
// other tracks are not touched by that (their behaviour is the same with or without the extra track).
// Rebalance once per calendar month: on the first POST-CLOSE build whose `date` is in a later month than the
// last rebalance (that build's scores and prices). An INTRADAY build (today.intraday: prices of the current Riyadh
// trading day taken before the close — isIntradayBuild) only marks to market; the record (or a newly added track)
// does not START on one. The very first build initialises every track with
// PAPER_RULE.startValue SAR and buys at once. Every build marks to market and writes one NAV point per
// trading day (a rerun on the same date REPLACES that day's point and never trades again).
// Costs: costPerSide × traded value on every buy and sell (the lab's 0.155 %); slot size is solved so that
// cash after the fees is exactly enough (fixed point). Fractional shares (like the backtest's weights).
// Dividends: cash = shares held at the close BEFORE the ex-date × amount, credited once per (ticker,
// ex-date) — also late, when the event shows up after the ex-date (holdings are replayed from the trade
// log). Amounts are put back on the ex-date's share basis (Yahoo adjusts a dividend for LATER splits, the
// shares held before the ex-date are pre-split). Same plausibility guard as the page's _totalReturnCloses:
// a dividend > 50 % of the reference close (last close before the ex-date; if that is > 15 days earlier, the
// first close on/after it + the amount) is IGNORED; with closes given but no close on/after the ex-date yet
// it waits (credited later). A later events list with a DIFFERENT amount for an already-credited (ticker,
// ex-date) books the difference once, dated when noticed (row tagged 'corr').
// Splits (prices are raw): shares × num/den on the split date, once per (ticker, date) — shares held
// before the split date only (late detection adds the missing shares). A held stock without a price today
// (vanished, or suspended `dl`) keeps its last price, is flagged `stale` and is NOT traded at a rebalance
// (it keeps its slot at its last value; the other slots share the rest).
// Rights issues / capital reductions without a listed split (since 2026-12-31, capitalChanges): a price reset no trading day allows is
// not a gain or a loss, as in the backtest (_btCleanCloses `steps` = 0 %). The holder is taken to have sold or used the rights at fair
// value: shares × old basis / new basis, once, with a 'cap' row in splits. The factor comes from today's basis entry: the close the source
// NOW shows for the day of our last price, else the exchange's reference price, else (5 sessions later) the jump itself. Until one of them
// is there the position keeps its last price (`wait`) and is not traded, so a one-day wrong price does no harm either.
// Benchmark: the TASI index level of every build (price index — no dividends, ~3–4 %/yr).
// Expectation: the backtest's CAGR of the matching lab variant, recorded ONCE when first available
// (pre-registered — later backtests do not move the goalposts).
//
// ── data/paper.json, schema v1 ───────────────────────────────────────────────────────────────────────
// PUBLIC file: a paper portfolio of listed stocks run by fixed rules — no owner portfolio data.
// {
//   v: 1,
//   start: 'YYYY-MM-DD',          trading day of the first build (day 0 of the record; of every track without its own start)
//   updated: 'YYYY-MM-DD',        trading day of the latest build
//   rule: { slots: 10, keepRank: 25, keepScore: 65, buyRank: 25, trend: 'entry', costPerSide: 0.00155,
//           startValue: 100000, weights: 'f/t/b/p/fv/m' (the dashboard DEFAULT weights in use, % — '25/0/10/25/15/25') },
//   tracks: {
//     main: {                     Main Market only (PRIMARY)
//       cash: SAR,
//       pos: { "1120.SR": { sh: shares, cost: SAR cost basis of the shares held (buys incl. fees; sells reduce it
//                           pro rata), px: last price used, pd: its date, d0: date first bought (this holding),
//                           stale?: 'YYYY-MM-DD' first build without a price (vanished / suspended) } },
//       nav: [[date, value SAR], …]                        one point per trading day (after that day's trades)
//       trades: [[date, tk, 'B'|'S', shares, price, value SAR, reason], …]   oldest first
//               reason: 'buy' (new position) · 'reset' (kept, resized to 1/10) · 'rank' (rank > 25) · 'score'
//               (Combined < 65) · 'rank+score' · 'gone' (no Combined / rank today) · 'over' (more than 10 viable)
//       divs: [[exDate, tk, shares, amount per share, cash SAR, creditedOn(, 'corr')], …]   amount on the ex-date's
//             share basis; a 'corr' row = a later change of that dividend's amount (amount / cash = the difference)
//       splits: [[date, tk, num, den, sharesBefore, sharesAfter(, 'cap')], …]   'cap' = rights issue / capital reduction: num = old, den = new price basis
//       fees: SAR paid in total, lastRebal: 'YYYY-MM-DD', rebals: number of rebalances (incl. the first buy)
//     },
//     all: { … }                  every stock (comparison)
//     mainCloud?: { start: 'YYYY-MM-DD' (its own day 0 — it was added to a running record), … same fields }
//                                 Main Market + the optional cloud buy check. OPTIONAL in a stored record (a record written
//                                 before 2026-12-14 has no such track and is valid); added by the next post-close build.
//   },
//   tasi: [[date, TASI close], …]                          same dates as nav (a later-starting track uses the points from its start)
//   expect: { main: { id: 'hold65t200Main', cagr, h1, h2, maxDD, from, to, asOf } | null, all: { id: 'hold65t200', … } | null,
//             mainCloud?: { id: 'hold65t200cMain', … } | null },   each recorded once, when its track starts (or when first available)
//   notes: [[date, text], …]      changes during the record (default weights changed, rule changed)
// }
//
// ── step() input `today` ──────────────────────────────────────────────────────────────────────────────
// { date: 'YYYY-MM-DD' trading day of the latest prices,
//   rows: [{ tk, c (Combined, default weights | null), r (overall live rank | null), rm (rank within its own
//            market | null), nomu (bool), ab (above 200-day: true | false | null), ac (above the cloud: true | false |
//            null — only the mainCloud track reads it), px (latest price | null), dl? (suspended / no recent quote) }],
//   events: { tk: { d: [[exSec, amount]], s: [[sec, num, den]] } }   (snapshot dividends / splits),
//   tasi: latest TASI close | null,
//   closes?: { tk: { c: [closes], t: [sec] } } (recent raw closes — the dividend plausibility guard; a ticker without
//            a series is credited unchecked, as before),
//   basis?: { tk: { c: [closes], t: [sec], prev: reference price of the latest session | null } } (last ~40 raw closes of every stock: capital changes),
//   cap?: { tk: { d, f } } the snapshot's capChg (the source's exact factor of a capital change),
//   intraday?: true when the prices are from the current trading day before the close (no rebalance, no start),
//   weights?: { fundamental, technical, buffett, peg, dcf, momentum } (default weights in use),
//   expect?: { main: {...}, all: {...}, mainCloud: {...} } (backtest lab variants, see above) }

export const PAPER_SCHEMA = 1;
export const PAPER_RULE = Object.freeze({ slots: 10, keepRank: 25, keepScore: 65, buyRank: 25, trend: 'entry', costPerSide: 0.00155, startValue: 100000 });
export const TRACKS = Object.freeze({
  main: Object.freeze({ id: 'main', mainOnly: true, cloud: false, expectId: 'hold65t200Main', label: 'Main Market only' }),
  all: Object.freeze({ id: 'all', mainOnly: false, cloud: false, expectId: 'hold65t200', label: 'All stocks (incl. Nomu)' }),
  mainCloud: Object.freeze({ id: 'mainCloud', mainOnly: true, cloud: true, expectId: 'hold65t200cMain', label: 'Main Market + cloud (optional setting)' }),
});
// Every track, in the order they are stepped / written. BASE tracks must exist in a stored record; the others were
// added later (a record without them is valid and gains them at its next post-close build).
export const TRACK_IDS = ['main', 'all', 'mainCloud'];
export const BASE_TRACK_IDS = ['main', 'all'];
export const TRACK_ADDED = Object.freeze({ mainCloud: '2026-12-14' });
// The buy gate of a track: above the 200-day average (row.ab === true); cloud tracks also above the cloud (row.ac === true).
// = the lab's _btAbove200 / (_btAbove200 && _btAboveCloud) on the backtest's point-in-time factors.
export function gateFor(trackId) {
  return TRACKS[trackId] && TRACKS[trackId].cloud ? (r => r.ab === true && r.ac === true) : (r => r.ab === true);
}

const r2 = x => Math.round(x * 100) / 100;
const r4 = x => Math.round(x * 1e4) / 1e4;
const r6 = x => Math.round(x * 1e6) / 1e6;
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const fin = v => typeof v === 'number' && Number.isFinite(v);
// Seconds (or ms) since 1970 → the Riyadh (UTC+3) calendar date — Yahoo stamps Tadawul days at 07:00 UTC.
export function riyadhDate(t) {
  const ms = Number(t) < 1e12 ? Number(t) * 1000 : Number(t);
  return new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
}
// Tadawul closes at 15:00 Riyadh (closing auction to 15:10, trade-at-last to 15:20); a build whose snapshot was
// generated before 15:30 Riyadh ON the trading day of its prices is INTRADAY (its prices are not closes yet).
export const CLOSE_MIN_RIYADH = 15 * 60 + 30;
export function isIntradayBuild(priceDate, generatedMs) {
  if (!isDate(priceDate) || !(Number(generatedMs) > 0)) return false;
  const r = new Date(Number(generatedMs) + 3 * 3600e3);
  return r.toISOString().slice(0, 10) === priceDate && r.getUTCHours() * 60 + r.getUTCMinutes() < CLOSE_MIN_RIYADH;
}

// The page's dividend plausibility rule (_totalReturnCloses): P = last close before the ex-date (UTC days; Yahoo
// stamps both at 07:00 UTC); if P ≤ 0 or more than 15 days before it, P = first close on/after the ex-date + amount.
// The dividend counts only when 1 − amount / P ≥ 0.5. series { c, t } → true | false | null (no close before, or
// none on/after the ex-date yet — the page skips it; here it waits).
export const DIV_MAX_FRAC = 0.5;
export function divPlausible(series, exSec, amt) {
  const c = series && Array.isArray(series.c) ? series.c : null, t = series && Array.isArray(series.t) ? series.t : null;
  if (!c || !t || c.length !== t.length || !c.length) return null;
  const day = x => Math.floor((Number(x) < 1e12 ? Number(x) : Number(x) / 1000) / 86400);
  const k = day(exSec);
  let lo = 0; while (lo < t.length && day(t[lo]) < k) lo++;
  const j = lo - 1;
  if (j < 0 || lo >= t.length) return null;
  let P = Number(c[j]);
  if (!(P > 0) || k - day(t[j]) > 15) P = Number(c[lo]) > 0 ? Number(c[lo]) + amt : 0;
  if (!(P > 0)) return null;
  const f = 1 - amt / P;
  return f >= 1 - DIV_MAX_FRAC && f < 1;
}

export function weightsKey(w) {
  if (!w || typeof w !== 'object') return null;
  return ['fundamental', 'technical', 'buffett', 'peg', 'dcf', 'momentum'].map(k => Math.round(Number(w[k]) || 0)).join('/');
}

// The rule — a line-for-line mirror of the page's _btHoldPickGate (parity-tested in tests/paper.test.mjs).
// ranked: rows best first ({ k, c, … }); held: iterable of keys currently held; entryOk / exitOk: gates
// (null = none); buyRank: new buys only among the first buyRank rows (≤ 0 → anywhere). → Map k → 1/n.
export function pickTargets(ranked, held, n, keepRank, keepScore, entryOk, exitOk, buyRank) {
  const pos = new Map(); (ranked || []).forEach((r, i) => { if (!pos.has(r.k)) pos.set(r.k, i); });
  let keep = [];
  for (const k of held || []) {
    const i = pos.get(k);
    if (i != null && i < keepRank && ranked[i].c >= keepScore && (!exitOk || exitOk(ranked[i]))) keep.push([k, i]);
  }
  if (keep.length > n) keep = keep.sort((a, b) => a[1] - b[1]).slice(0, n);
  const tgt = new Map();
  for (const [k] of keep) tgt.set(k, 1 / n);
  const lim = buyRank > 0 ? Math.min(buyRank, (ranked || []).length) : (ranked || []).length;
  for (let i = 0; i < lim && tgt.size < n; i++) {
    const r = ranked[i];
    if (!tgt.has(r.k) && (!entryOk || entryOk(r))) tgt.set(r.k, 1 / n);
  }
  return tgt;
}

// This date's ranking for a track: rows with a Combined score and a rank (not suspended), best first.
// main: Main-Market rows by their Main rank (rm); all: every row by its overall rank (r).
export function rankedFor(rows, trackId) {
  const main = TRACKS[trackId] && TRACKS[trackId].mainOnly;
  const key = main ? 'rm' : 'r';
  return (rows || []).filter(x => x && typeof x.tk === 'string' && !x.dl && fin(x.c) && fin(x[key]) && x[key] >= 1 && (!main || !x.nomu))
    .sort((a, b) => (a[key] - b[key]) || (a.tk < b.tk ? -1 : a.tk > b.tk ? 1 : 0))
    .map(x => ({ k: x.tk, c: x.c, ab: x.ab === true ? true : x.ab === false ? false : null, ac: x.ac === true ? true : x.ac === false ? false : null, rank: x[key] }));
}

function emptyTrack() { return { cash: 0, pos: {}, nav: [], trades: [], divs: [], splits: [], fees: 0, lastRebal: null, rebals: 0 }; }
// A new track starting on `date`: tracks added after the base ones carry their own start date (first field).
function newTrack(id, date, startValue) {
  const T = Object.assign(emptyTrack(), { cash: startValue });
  return BASE_TRACK_IDS.includes(id) ? T : Object.assign({ start: date }, T);
}

// Structural check of a stored record (a broken file must FAIL the build, never restart the record).
// → list of problems ([] = fine).
export function checkState(s) {
  const errs = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['not an object'];
  if (s.v !== PAPER_SCHEMA) errs.push(`schema v ${JSON.stringify(s.v)} ≠ ${PAPER_SCHEMA}`);
  if (!isDate(s.start)) errs.push('bad start');
  if (!isDate(s.updated)) errs.push('bad updated');
  if (!s.tracks || typeof s.tracks !== 'object') errs.push('no tracks');
  else for (const id of TRACK_IDS) {
    const T = s.tracks[id];
    if (T === undefined && !BASE_TRACK_IDS.includes(id)) continue;   // a later-added track not started yet
    if (!T || typeof T !== 'object') { errs.push(`track ${id} missing`); continue; }
    if (T.start !== undefined && !isDate(T.start)) errs.push(`${id}.start`);
    if (!fin(T.cash)) errs.push(`${id}.cash`);
    if (!T.pos || typeof T.pos !== 'object' || Array.isArray(T.pos)) errs.push(`${id}.pos`);
    else for (const [tk, p] of Object.entries(T.pos)) if (!p || !fin(p.sh) || !(p.sh > 0) || !fin(p.px) || !fin(p.cost)) errs.push(`${id}.pos.${tk}`);
    for (const k of ['nav', 'trades', 'divs', 'splits']) if (!Array.isArray(T[k])) errs.push(`${id}.${k}`);
    if (Array.isArray(T.nav) && T.nav.some(p => !Array.isArray(p) || !isDate(p[0]) || !fin(p[1]))) errs.push(`${id}.nav entries`);
    if (T.lastRebal != null && !isDate(T.lastRebal)) errs.push(`${id}.lastRebal`);
  }
  if (!Array.isArray(s.tasi)) errs.push('tasi');
  return errs;
}

// Shares of tk held at the close BEFORE `date` (trades and splits dated earlier, replayed in order; on one
// day the split comes first — trades that day are at post-split prices).
export function sharesBefore(T, tk, date) {
  const ev = [];
  for (const t of T.trades) if (t[1] === tk && t[0] < date) ev.push([t[0], 1, t[2] === 'B' ? t[3] : -t[3]]);
  for (const s of T.splits) if (s[1] === tk && s[0] < date) ev.push([s[0], 0, s[2] / s[3]]);
  ev.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  let sh = 0;
  for (const e of ev) sh = e[1] === 0 ? sh * e[2] : sh + e[2];
  return sh > 1e-6 ? r6(sh) : 0;
}

function navValue(T) {
  let v = T.cash;
  for (const p of Object.values(T.pos)) v += p.sh * p.px;
  return v;
}
function putPoint(arr, date, val) {
  const last = arr[arr.length - 1];
  if (last && last[0] === date) last[1] = val; else arr.push([date, val]);
}

// Every split of an events entry up to `upTo` (any date, incl. before the first trade) — the dividend basis.
function allSplits(e, upTo) {
  return (Array.isArray(e.s) ? e.s : []).map(s => [riyadhDate(s[0]), Number(s[1]), Number(s[2])])
    .filter(s => s[0] <= upTo && s[1] > 0 && s[2] > 0 && Number.isFinite(s[1] / s[2]));
}

// Splits + dividends for one track (before marking / trading). log: string[]
function corporateActions(T, today, log, id) {
  const ev = today.events || {};
  const seen = new Set(T.trades.map(t => t[1]));
  for (const tk of seen) {
    const e = ev[tk]; if (!e) continue;
    const first = T.trades.find(t => t[1] === tk)[0];
    // splits (oldest first, so a later split sees the shares of an earlier one)
    const sp = (Array.isArray(e.s) ? e.s : []).map(s => [riyadhDate(s[0]), Number(s[1]), Number(s[2])])
      .filter(s => s[0] > first && s[0] <= today.date && s[1] > 0 && s[2] > 0 && Number.isFinite(s[1] / s[2])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [d, num, den] of sp) {
      if (T.splits.some(x => x[1] === tk && x[0] === d)) continue;
      // already taken in as a capital change (the source rewrote the prices before it listed the split)
      if (T.splits.some(x => x[1] === tk && x[6] === 'cap' && Math.abs(Date.parse(x[0]) - Date.parse(d)) <= 45 * 864e5 && Math.abs(Math.log(x[2] / x[3] * den / num)) < 0.12)) continue;
      const before = sharesBefore(T, tk, d);
      if (!(before > 0)) continue;
      const after = r6(before * num / den);
      T.splits.push([d, tk, num, den, before, after]);
      const p = T.pos[tk];
      if (p) {
        p.sh = r6(p.sh + after - before);
        if (!(p.sh > 1e-6)) delete T.pos[tk];
        else if (p.pd && p.pd < d) p.px = p.px * den / num;   // last price was pre-split: keep the value
      }
      log.push(`${id}: split ${tk} ${num}:${den} on ${d} — ${before} → ${after} shares`);
    }
    // dividends — one amount per (ticker, ex-date): same-day entries summed (like the page)
    const byDay = new Map();
    for (const x of Array.isArray(e.d) ? e.d : []) {
      const d = riyadhDate(x[0]), amt = Number(x[1]);
      if (!(amt > 0) || !Number.isFinite(amt) || d <= first || d > today.date) continue;
      const cur = byDay.get(d);
      byDay.set(d, cur ? [cur[0], cur[1] + amt] : [Number(x[0]), amt]);
    }
    const series = today.closes && today.closes[tk];
    for (const [d, [exSec, amtAdj]] of [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      // back to the ex-date's share basis: Yahoo divides a dividend by every LATER split
      let f = 1;
      for (const [sd, num, den] of allSplits(e, today.date)) if (sd > d) f *= num / den;
      const amt = r6(amtAdj * f);
      const ok = series ? divPlausible(series, exSec, amtAdj) : true;
      const rows = T.divs.filter(v => v[1] === tk && v[0] === d);
      const sh = sharesBefore(T, tk, d);
      if (!rows.length) {
        if (!(sh > 0)) continue;
        if (ok === null) { log.push(`${id}: dividend ${tk} ex ${d} ${amt} waits for a close on/after its ex-date (plausibility check)`); continue; }
        if (!ok) { log.push(`${id}: ⚠ dividend ${tk} ex ${d} ${amtAdj} ignored — more than ${DIV_MAX_FRAC * 100}% of the price (the page ignores it too)`); continue; }
        const cash = r4(sh * amt);
        T.divs.push([d, tk, sh, amt, cash, today.date]);
        T.cash = r4(T.cash + cash);
        log.push(`${id}: dividend ${tk} ex ${d} ${amt} × ${sh} = ${cash} SAR`);
        continue;
      }
      if (T.splits.some(x => x[1] === tk && x[6] === 'cap' && x[0] > d)) continue;   // credited before a capital change: a rescaled amount is no correction
      // already credited: a changed amount in a later events list → book the difference once (dated today)
      const had = rows.reduce((s2, v) => s2 + Number(v[3]), 0);
      if (Math.abs(amt - had) <= 1e-6 * Math.max(1, Math.abs(amt))) continue;
      if (ok === false) { log.push(`${id}: ⚠ dividend ${tk} ex ${d} changed to ${amtAdj} — implausible (> ${DIV_MAX_FRAC * 100}% of the price), credited ${r6(had)} kept`); continue; }
      const shc = sh > 0 ? sh : Number(rows[0][2]);
      const diff = r6(amt - had), cash = r4(shc * diff);
      T.divs.push([d, tk, shc, diff, cash, today.date, 'corr']);
      T.cash = r4(T.cash + cash);
      log.push(`${id}: dividend ${tk} ex ${d} corrected ${r6(had)} → ${amt} per share: ${cash >= 0 ? '+' : ''}${cash} SAR`);
    }
  }
  T.divs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
  T.splits.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
}

// Price of the day per ticker (null when missing / suspended).
function priceMap(rows) {
  const m = new Map(); m.hold = new Set();
  for (const x of rows || []) if (x && typeof x.tk === 'string') { m.set(x.tk, !x.dl && fin(x.px) && x.px > 0 ? x.px : null); if (x.hold) m.hold.add(x.tk); }
  return m;
}

// Rights issues / capital reductions (see the header). A held stock whose price moved further than trading allows since our last price.
const CAP = Object.freeze({ min: 1.31, minNomu: 1.45, day: 1.115, dayNomu: 1.31, settle: 5 });
function capitalChanges(T, today, px, log, id) {
  // The source has shown its exact factor since (snapshot capChg): put an approximate one right, unless the stock was traded after it
  for (const x of T.splits) {
    const p = T.pos[x[1]], K = today.cap && today.cap[x[1]], e = K && K.f > 0 ? x[2] / x[3] * K.f : 1;
    if (x[6] !== 'cap' || !p || Math.abs(e - 1) < 0.003 || Math.abs(e - 1) > 0.15 || Math.abs(Date.parse(K.d) - Date.parse(x[0])) > 45 * 864e5 || T.trades.some(t => t[1] === x[1] && t[0] >= x[0])) continue;
    log.push(`${id}: ${x[1]} factor put right with the source's own (${r6(x[3] / x[2])} → ${K.f}): ${x[5]} → ${r6(x[4] / K.f)} shares`);
    x[3] = r4(x[2] * K.f); x[5] = r6(x[4] / K.f); p.sh = x[5];
  }
  const nomu = new Set((today.rows || []).filter(r => r.nomu).map(r => r.tk));
  for (const [tk, p] of Object.entries(T.pos)) {
    const b = today.basis && today.basis[tk], v = px.get(tk);
    if (v == null || !b || !Array.isArray(b.t) || !Array.isArray(b.c) || !p.pd) continue;
    const days = b.t.map((t, i) => [riyadhDate(t), b.c[i]]).filter(x => x[1] > 0 && x[0] <= today.date);
    const later = days.filter(x => x[0] > p.pd), same = days.find(x => x[0] === p.pd);
    const min = nomu.has(tk) ? CAP.minNomu : CAP.min, day = nomu.has(tk) ? CAP.dayNomu : CAP.day;
    const far = (r, lim) => !(r > 0) ? false : Math.abs(Math.log(r)) > Math.log(lim);
    const band = Math.max(min, Math.pow(day, Math.max(1, later.length))), r = v / p.px;
    if (p.wait ? Math.abs(Math.log(r)) < 0.5 * Math.abs(Math.log(p.wait[1])) : !far(r, band)) { delete p.wait; continue; }
    if (!p.wait) p.wait = [today.date, r6(r)];
    let f = null;
    if (same && far(same[1] / p.px, min) && !far(v / same[1], band)) f = same[1] / p.px;                      // the source rewrote our day
    else if (later.length <= 1 && b.prev > 0 && far(b.prev / p.px, min) && !far(v / b.prev, min)) f = b.prev / p.px;   // the exchange's reference price
    else if (later.length >= CAP.settle && later.every(x => far(x[1] / p.px, min))) f = later[0][1] / p.px;     // it stayed there
    if (!f) { px.hold.add(tk); log.push(`${id}: ⚠ ${tk} moved ${p.px} → ${v}, more than trading allows — kept at ${p.px} until the reason is clear`); continue; }
    const before = p.sh, after = r6(before / f), ref = r4(p.px * f);
    T.splits.push([today.date, tk, p.px, ref, before, after, 'cap']);
    log.push(`${id}: capital change ${tk} — price basis ${p.px} → ${ref}: ${before} → ${after} shares, value unchanged`);
    p.sh = after; p.px = ref; delete p.wait;
  }
}

function markToMarket(T, px, date) {
  for (const [tk, p] of Object.entries(T.pos)) {
    const v = px.get(tk);
    if (v != null && p.wait) continue;   // an unexplained price reset: capitalChanges
    if (v != null) { p.px = v; p.pd = date; delete p.stale; }
    else if (!p.stale) p.stale = date;
  }
}

// One rebalance of a track at `date` (positions already marked). Returns the trades made.
function rebalance(T, ranked, px, date, rule, log, id) {
  const held = Object.keys(T.pos);
  // hold: a rights issue whose new share count is not in the data yet (no score) — neither bought nor sold, like a suspended stock, but priced
  const stay = tk => px.get(tk) == null || !!(px.hold && px.hold.has(tk));
  const frozen = held.filter(stay);
  const tradeable = held.filter(tk => !stay(tk));
  const n = Math.max(0, rule.slots - frozen.length);
  const gate = gateFor(id);
  const tgt = n > 0 ? pickTargets(ranked, tradeable, n, rule.keepRank, rule.keepScore, gate, null, rule.buyRank) : new Map();
  // a target must have a price (ranked rows come from priced, listed stocks — belt and braces)
  for (const k of [...tgt.keys()]) if (px.get(k) == null) tgt.delete(k);
  // money for the tradeable slots = cash + tradeable positions; slot = (that − fees) / n, fees on the trades
  let Vtr = T.cash; for (const tk of tradeable) Vtr += T.pos[tk].sh * T.pos[tk].px;
  const cur = k => (T.pos[k] ? T.pos[k].sh * T.pos[k].px : 0);
  const keys = [...new Set([...tradeable, ...tgt.keys()])];
  let S = n > 0 ? Vtr / n : 0;
  for (let it = 0; it < 60 && n > 0; it++) {
    let fees = 0; for (const k of keys) fees += rule.costPerSide * Math.abs((tgt.has(k) ? S : 0) - cur(k));
    const S2 = (Vtr - fees) / n;
    if (Math.abs(S2 - S) < 1e-9) { S = S2; break; }
    S = S2;
  }
  // classify sells (why) — positions of this ranking
  const pos = new Map(ranked.map((r, i) => [r.k, i]));
  const why = k => {
    const i = pos.get(k);
    if (i == null) return 'gone';
    const r = ranked[i], badR = i >= rule.keepRank, badS = !(r.c >= rule.keepScore);
    return badR && badS ? 'rank+score' : badR ? 'rank' : badS ? 'score' : 'over';
  };
  const made = [];
  // sells first, then buys (cash is never needed in advance on paper, but the log reads naturally)
  const order = keys.slice().sort((a, b) => ((tgt.has(a) ? 1 : 0) - (tgt.has(b) ? 1 : 0)) || (pos.get(a) ?? 1e9) - (pos.get(b) ?? 1e9) || (a < b ? -1 : 1));
  for (const k of order) {
    const p = px.get(k), old = T.pos[k] ? T.pos[k].sh : 0;
    const newSh = tgt.has(k) ? r6(S / p) : 0;
    const dsh = newSh - old;
    const value = Math.abs(dsh) * p;
    if (value < 0.01 && newSh > 0) continue;   // nothing to trade
    const fee = rule.costPerSide * value;
    T.fees += fee;
    if (dsh > 0) {
      T.cash -= value + fee;
      if (!T.pos[k]) T.pos[k] = { sh: 0, cost: 0, px: p, pd: date, d0: date };
      const P = T.pos[k];
      P.sh = newSh; P.cost = r4(P.cost + value + fee); P.px = p; P.pd = date;
      const t = [date, k, 'B', r6(dsh), p, r2(value), old > 0 ? 'reset' : 'buy'];
      T.trades.push(t); made.push(t);
    } else if (dsh < 0) {
      T.cash += value - fee;
      const P = T.pos[k];
      const t = [date, k, 'S', newSh > 0 ? r6(-dsh) : old, p, r2(value), newSh > 0 ? 'reset' : why(k)];
      if (newSh > 0) { P.cost = r4(P.cost * newSh / old); P.sh = newSh; P.px = p; P.pd = date; }
      else delete T.pos[k];
      T.trades.push(t); made.push(t);
    }
  }
  T.cash = r4(T.cash);
  T.fees = r4(T.fees);
  T.lastRebal = date;
  T.rebals = (T.rebals || 0) + 1;
  const nb = made.filter(t => t[6] === 'buy').length, ns = made.filter(t => t[2] === 'S' && t[6] !== 'reset').length;
  log.push(`${id}: rebalance ${date} — ${Object.keys(T.pos).length} positions (${nb} bought, ${ns} sold${frozen.length ? `, ${frozen.length} frozen without a price` : ''}), ${Math.max(0, rule.slots - Object.keys(T.pos).length)} slot(s) in cash`);
  return made;
}

function validateToday(today) {
  if (!today || typeof today !== 'object') throw new Error('paper: no input');
  if (!isDate(today.date)) throw new Error(`paper: bad date ${JSON.stringify(today.date)}`);
  if (!Array.isArray(today.rows) || !today.rows.length) throw new Error('paper: no rows');
}

const clone = o => JSON.parse(JSON.stringify(o));

// One build. prev: the stored record (null → initialise). → { state, log: string[], changed: bool }.
// Inputs older than the record's last update leave it unchanged (changed false).
export function stepWithLog(prev, today, opts) {
  validateToday(today);
  const rule = Object.assign({}, PAPER_RULE, (opts && opts.rule) || {});
  const log = [];
  if (prev) {
    const errs = checkState(prev);
    if (errs.length) throw new Error(`paper: stored record is broken (${errs.slice(0, 5).join('; ')})`);
    if (today.date < prev.updated) { log.push(`input date ${today.date} is older than the record (${prev.updated}) — unchanged`); return { state: prev, log, changed: false }; }
  } else if (today.intraday) {
    log.push(`intraday build (prices of ${today.date} before the close) — the record starts with the first post-close build`);
    return { state: null, log, changed: false };
  }
  const wk = weightsKey(today.weights);
  const S = prev ? clone(prev) : {
    v: PAPER_SCHEMA, start: today.date, updated: today.date,
    rule: { slots: rule.slots, keepRank: rule.keepRank, keepScore: rule.keepScore, buyRank: rule.buyRank, trend: rule.trend, costPerSide: rule.costPerSide, startValue: rule.startValue, weights: wk },
    tracks: Object.fromEntries(TRACK_IDS.map(id => [id, newTrack(id, today.date, rule.startValue)])),
    tasi: [], expect: Object.fromEntries(TRACK_IDS.map(id => [id, null])), notes: [],
  };
  if (!prev) log.push(`new record from ${today.date} (${rule.startValue} SAR per track)`);
  S.notes = Array.isArray(S.notes) ? S.notes : [];
  S.expect = S.expect && typeof S.expect === 'object' ? S.expect : { main: null, all: null };
  // a track this record does not have yet (added to the code later): starts now — never on an intraday build
  for (const id of TRACK_IDS) {
    if (S.tracks[id]) continue;
    if (today.intraday) { log.push(`${id}: new track waits for the first post-close build (prices of ${today.date} are intraday)`); continue; }
    S.tracks[id] = newTrack(id, today.date, rule.startValue);
    if (S.expect[id] === undefined) S.expect[id] = null;
    log.push(`${id}: new track (${TRACKS[id].label}) from ${today.date} (${rule.startValue} SAR) — the other tracks continue unchanged`);
  }
  // the rule / weights in use — a change is noted (the record continues with the new ones)
  for (const k of ['slots', 'keepRank', 'keepScore', 'buyRank', 'trend', 'costPerSide']) {
    if (S.rule[k] !== rule[k]) { S.notes.push([today.date, `rule ${k} ${S.rule[k]} → ${rule[k]}`]); S.rule[k] = rule[k]; }
  }
  if (wk && S.rule.weights !== wk) {
    if (S.rule.weights) S.notes.push([today.date, `default weights ${S.rule.weights} → ${wk}`]);
    S.rule.weights = wk;
  }
  for (const id of TRACK_IDS) {
    const px = priceMap(today.rows);
    const T = S.tracks[id];
    if (!T) continue;
    if (today.expect && today.expect[id] && !S.expect[id]) S.expect[id] = today.expect[id];
    corporateActions(T, today, log, id);
    capitalChanges(T, today, px, log, id);
    markToMarket(T, px, today.date);
    const due = !T.lastRebal || today.date.slice(0, 7) > T.lastRebal.slice(0, 7);
    if (due && today.intraday) log.push(`${id}: rebalance due, but this build is intraday (prices of ${today.date} before the close) — waits for the first post-close build`);
    else if (due) {
      const ranked = rankedFor(today.rows, id);
      if (ranked.length < rule.keepRank) throw new Error(`paper: only ${ranked.length} ranked stocks for track ${id}`);
      rebalance(T, ranked, px, today.date, rule, log, id);
    }
    for (const [tk, p] of Object.entries(T.pos)) if (p.stale) log.push(`${id}: ⚠ ${tk} has no price since ${p.stale} — kept at ${p.px}`);
    putPoint(T.nav, today.date, r2(navValue(T)));
  }
  if (fin(today.tasi) && today.tasi > 0) putPoint(S.tasi, today.date, r2(today.tasi));
  S.updated = today.date;
  return { state: S, log, changed: true };
}
export function step(prev, today, opts) { return stepWithLog(prev, today, opts).state; }

// Headline numbers per track (builder log; the page computes the same in its Live tab).
export function summary(S) {
  const out = {};
  const t1 = S.tasi[S.tasi.length - 1];
  for (const id of TRACK_IDS) {
    const T = S.tracks[id]; if (!T) continue;
    const day0 = T.start || S.start, t0 = S.tasi.find(p => p[0] >= day0);
    const tasiRet = t0 && t1 ? t1[1] / t0[1] - 1 : null;
    const last = T.nav[T.nav.length - 1];
    const v = last ? last[1] : null, start = S.rule.startValue;
    const days = last ? (Date.parse(last[0]) - Date.parse(day0)) / 864e5 : 0;
    out[id] = { value: v, ret: v != null ? v / start - 1 : null, days, positions: Object.keys(T.pos).length,
                cashSlots: Math.max(0, S.rule.slots - Object.keys(T.pos).length), divs: r2(T.divs.reduce((s, d) => s + d[4], 0)), fees: T.fees,
                cagr: v != null && days >= 91 ? Math.pow(v / start, 365.25 / days) - 1 : null, tasiRet, start: day0 };
  }
  return out;
}

// File layout: one entry per line (nav points, trades, dividends, positions, TASI points) → small git diffs.
export function formatPaper(S) {
  const J = JSON.stringify;
  const lines = ['{'];
  const top = Object.keys(S);
  top.forEach((k, i) => {
    const comma = i < top.length - 1 ? ',' : '';
    const v = S[k];
    if (k === 'tracks' && v && typeof v === 'object') {
      lines.push('  "tracks": {');
      const ids = Object.keys(v);
      ids.forEach((id, j) => {
        const T = v[id], tk = Object.keys(T);
        lines.push(`    ${J(id)}: {`);
        tk.forEach((f, m) => {
          const c2 = m < tk.length - 1 ? ',' : '';
          const x = T[f];
          if (f === 'pos' && x && typeof x === 'object') {
            const ps = Object.keys(x);
            if (!ps.length) lines.push(`      "pos": {}${c2}`);
            else { lines.push('      "pos": {'); ps.forEach((p, q) => lines.push(`        ${J(p)}: ${J(x[p])}${q < ps.length - 1 ? ',' : ''}`)); lines.push(`      }${c2}`); }
          } else if (Array.isArray(x) && x.length && x.every(e => Array.isArray(e))) {
            lines.push(`      ${J(f)}: [`); x.forEach((e, q) => lines.push(`        ${J(e)}${q < x.length - 1 ? ',' : ''}`)); lines.push(`      ]${c2}`);
          } else lines.push(`      ${J(f)}: ${J(x)}${c2}`);
        });
        lines.push(`    }${j < ids.length - 1 ? ',' : ''}`);
      });
      lines.push(`  }${comma}`);
    } else if ((k === 'tasi' || k === 'notes') && Array.isArray(v) && v.length) {
      lines.push(`  ${J(k)}: [`); v.forEach((e, q) => lines.push(`    ${J(e)}${q < v.length - 1 ? ',' : ''}`)); lines.push(`  ]${comma}`);
    } else if (k === 'expect' && v && typeof v === 'object') {
      const ids = Object.keys(v);
      lines.push('  "expect": {'); ids.forEach((id, q) => lines.push(`    ${J(id)}: ${J(v[id])}${q < ids.length - 1 ? ',' : ''}`)); lines.push(`  }${comma}`);
    } else lines.push(`  ${J(k)}: ${J(v)}${comma}`);
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}
