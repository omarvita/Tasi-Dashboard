// DAILY OHLCV HISTORY per stock (pure: no fs, no network — every read / write / download / wait is INJECTED by the caller).
// Used by scripts/fetch_market_data.mjs (updateOhlcv, once per run, never fatal); the dashboard's stock chart reads ONE
// stock's file at a time (candlesticks, Volume panel, Stochastic, ATR) and the index for the liquidity note; later studies
// (backtest lab) read the index and then each stock's file.
//
// WHY: the market snapshot's closes come from Yahoo's spark endpoint, which carries closes only — the data had no daily
// volume / open / high / low history (only today's volume in the quotes), so volume and high/low signals could not be
// tested, and the chart's Volume / Stochastic / ATR depended on browser proxies that are mostly dead. Yahoo's chart endpoint
// (…/v8/finance/chart/<SYM>?range=…&interval=1d) returns indicators.quote[0].{open,high,low,close,volume} and works from
// GitHub runners. These are Yahoo's RAW daily prices, for candles / volume / high-low analyses ONLY: the snapshot's merged
// closes, every score and the backtest are untouched.
//
// FILES (one small file per stock, so the phone only downloads the stock it charts):
//   data/ohlcv/<CODE>.json   e.g. data/ohlcv/1120.json
//     { "schema": 1, "tk": "1120.SR", "updated": <ms when the CONTENT last changed>, "bf": "2026-12-15", "n": 1240,
//       "t": [<sec>, …],      // Yahoo's bar timestamps (07:00 UTC = the Riyadh trading day), oldest → newest, one per day
//       "o": [..], "h": [..], "l": [..], "c": [..],   // SAR (2 decimals; 3 below SAR 10), null where Yahoo has none (o/h/l)
//       "v": [<int> | null, …] }                       // shares traded that day
//     Prices and volumes are on YAHOO's split basis at the time of the download (prices ÷, volumes × a split factor Yahoo
//     applied — see SPLITS). `schema` (not `v`) is the version because `v` holds the volumes. `bf` = the Riyadh day the
//     one-time BACKFILL succeeded (the stock's own marker — see RULES). EXTENSIBLE: the formatter writes every array of
//     length n the same way; readers ignore keys they do not know.
//     Layout: header on the first line, then each array with ONE CALENDAR YEAR PER LINE → a daily top-up changes only the
//     last line of each array (tiny git diffs; whitespace is valid JSON).
//   data/ohlcv/index.json    what exists — ONE STOCK PER LINE:
//     { "v": 1, "updated": <ms>, "src": "Yahoo chart (daily OHLCV)",
//       "stats": { "stocks", "days", "backfilled", "run": { "at", "backfilled", "toppedUp", "newDays", "unchanged", "failed",
//                  "rescaled", "requests", "left", "ms", "stopped"? } },
//       "stocks": { "1120.SR": { "n": 1240, "first": "2021-12-14", "last": "2026-12-14", "adv": 312345678,
//                                "bf": "2026-12-15", "top": "2026-12-15", "try"?: <ms of the last failed attempt>, "fails"?: <n> } } }
//     adv = average daily traded VALUE in SAR over the last ADV_DAYS = 63 sessions (≈ 3 months): Σ close × volume ÷ n of the
//     stored bars with a volume (the dashboard's liquidity note).
//   Both are written through scripts/lib/data_crypto.mjs writeDataJSON (plain today, an encrypted envelope once the owner
//   switches data encryption on — then the per-line layout does not apply) and read back with readPrevSnapshot.
//
// RULES:
//   • BACKFILL ONCE: a stock without the `bf` marker (no index row, and no file carrying one) gets ONE request for Yahoo's
//     5-year window (BACKFILL_RANGE). When it succeeds `bf` is set in the stock's file AND its index row and the stock is
//     NEVER backfilled again — even when Yahoo had few or no bars (a new listing: later days come by top-up). A suspiciously
//     SHORT reply (fewer bars than half the stock's close days in the snapshot within 5 years, when it has ≥ 20) is not
//     accepted (no marker; retried). Only exception: a stock whose stored history is GONE (row says bf, file missing/empty) is
//     restored with a backfill. The index can be rebuilt from the files (each file carries its own bf → no re-download).
//   • TOP-UP at most ONCE PER RIYADH DAY (`top`), and only when the stored last day is older than the stock's own latest
//     COMPLETE close day in the market snapshot (a suspended stock is not asked every day). A complete day = Riyadh day ≤
//     today, and today only from 15:30 Riyadh (CLOSE_MIN_RIYADH, as in paper.mjs) — an intraday bar is never stored. The
//     range covers the gap since the stored last day (1mo normally; 3mo / 6mo / 1y / 2y / 5y after a long outage); every
//     top-up re-reads ~a month of overlap → yesterday's bar is replaced by Yahoo's final one.
//   • NEVER LOSE OR SHRINK: merge = union by Riyadh day, the fresh bar wins on the same day, every stored day is kept (cap: the
//     last MAX_YEARS = 30 years). A failed request leaves the file untouched (the stock gets `try` + `fails`, retried after
//     RETRY_MS). Files are written only when their content (arrays / bf) changed; `updated` moves only then.
//   • SPLITS: Yahoo rewrites its history on the new basis when it applies a split / bonus issue (prices ÷ f, volumes × f).
//     On each top-up the earliest overlapping days (≤ 5) measure fresh/stored ratios — closes and volumes separately; when ≥ 3
//     agree (closes within 0.5 %, volumes within 1 %) and the ratio differs from 1 by > 2 %, the stored days OLDER than the
//     fresh window are put on the new basis (`rescaled`). Otherwise stored days are kept as they are.
//   • POLITE: one request at a time, PACE_MS between requests, query1 then query2; 6 consecutive failed stocks (MAX_STREAK)
//     stop the step (Yahoo refusing); no new request after the time budget; leftovers are picked up next run.
//
// POINT-IN-TIME use (studies): a bar is known at that day's close — the same moment as the day's close price; a backtest
// clone cut at date t may read bars with riyadhDay(t_i) ≤ riyadhDay(t). Prices are on the split basis of the LAST download
// (like Yahoo's closes), not the dashboard's repaired closes: put o/h/l on the repaired series by k = repaired close ÷ file
// close of the same day (what the chart does), and read volumes as ratios within a window (volume ÷ its own average) or
// rebase them across split days (snapshot events.s) — a ratio spanning a split day is off by the split factor.

export const OHLCV_SCHEMA = 1;
export const INDEX_V = 1;
export const OHLCV_SRC = 'Yahoo chart (daily OHLCV)';
export const DAY = 86400;
export const MAX_YEARS = 30;
export const BACKFILL_RANGE = '5y';
export const ADV_DAYS = 63;
export const CLOSE_MIN_RIYADH = 15 * 60 + 30;   // 15:30 Riyadh — Tadawul's day is final (as scripts/lib/paper.mjs)
export const PACE_MS = 300;
export const MAX_STREAK = 6;
export const BUDGET_MS = 5 * 60e3;              // no new request after 5 min (the job normally takes ~1 min; timeout 15)
export const MAX_BACKFILL = 300;                // backfills per run (all stocks on the first run take ~2–3 min)
export const RETRY_MS = 3 * 36e5;               // a failed stock is asked again after 3 h
export const PRICE_KEYS = ['o', 'h', 'l', 'c'];
const RESCALE_MIN = 3, RESCALE_LOOK = 5, RESCALE_MIN_DIFF = 0.02, AGREE_PX = 0.005, AGREE_VOL = 0.01;

// ── days / times (Riyadh = UTC+3, no daylight saving) ──
const secOf = t => (t > 1e11 ? t / 1000 : t);
export const riyadhDay = t => Math.floor((secOf(Number(t)) + 3 * 3600) / DAY);
export const dayISO = day => new Date(day * DAY * 1000).toISOString().slice(0, 10);
export const isoDay = iso => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000 / DAY) : null);
// Today's Riyadh day and the latest day whose bars are FINAL (today only from 15:30 Riyadh).
export function riyadhClock(nowMs) {
  const s = nowMs / 1000 + 3 * 3600, today = Math.floor(s / DAY), min = Math.floor((s - today * DAY) / 60);
  return { today, cutoff: min >= CLOSE_MIN_RIYADH ? today : today - 1, todayISO: dayISO(today) };
}
// Prices: 2 decimals, 3 below SAR 10 (low-priced stocks); null for anything not a positive finite number.
export const rp = x => { const n = Number(x); return x == null || !(n > 0) || !Number.isFinite(n) ? null : n < 10 ? Math.round(n * 1000) / 1000 : Math.round(n * 100) / 100; };
const rv = x => { const n = Number(x); return x == null || x === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n); };

// '1120.SR' → '1120' (file name data/ohlcv/1120.json); only Tadawul codes.
export const ohlcvCode = tk => { const m = /^(\d{4})\.SR$/.exec(String(tk || '')); return m ? m[1] : null; };
export const ohlcvFileName = tk => { const c = ohlcvCode(tk); return c ? `${c}.json` : null; };
export const chartUrl = (host, tk, range) => `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(tk)}?range=${range}&interval=1d`;

// Yahoo chart JSON → { t, o, h, l, c, v } oldest → newest, or null when the reply is unusable (no result, not daily bars).
// A bar is kept when it has a timestamp and a close > 0 (= the days of the close series); o / h / l / v that are missing,
// negative or not finite are stored as null. A bar of a day that is not final yet (today before 15:30 Riyadh, or later) is
// dropped; two bars on one Riyadh day → the later one. Daily = meta.dataGranularity '1d' when given, and with ≥ 3 bars a
// median gap ≤ 5 days (Yahoo may silently coarsen a long range — like isDailyHistory for gold). No bars → empty arrays.
export function parseChartOhlcv(j, nowMs = Date.now()) {
  const res = j?.chart?.result?.[0];
  if (!res || typeof res !== 'object') return null;
  const g = res.meta?.dataGranularity;
  if (g != null && g !== '1d') return null;
  const ts = Array.isArray(res.timestamp) ? res.timestamp : [];
  const q = res.indicators?.quote?.[0] || {};
  const col = k => (Array.isArray(q[k]) ? q[k] : []);
  const O = col('open'), H = col('high'), L = col('low'), C = col('close'), V = col('volume');
  const { cutoff } = riyadhClock(nowMs);
  const byDay = new Map();
  for (let k = 0; k < ts.length; k++) {
    const t = Number(ts[k]), c = rp(C[k]);
    if (!(t > 0) || c == null) continue;
    const d = riyadhDay(t);
    if (d > cutoff) continue;
    byDay.set(d, [t, rp(O[k]), rp(H[k]), rp(L[k]), c, rv(V[k])]);
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const out = fromBars(days.map(d => byDay.get(d)));
  if (out.t.length >= 3) {
    const gaps = [];
    for (let i = 1; i < out.t.length; i++) gaps.push(out.t[i] - out.t[i - 1]);
    gaps.sort((a, b) => a - b);
    if (gaps[Math.floor(gaps.length / 2)] > 5 * DAY) return null;
  }
  return out;
}
const fromBars = bars => ({ t: bars.map(b => b[0]), o: bars.map(b => b[1]), h: bars.map(b => b[2]), l: bars.map(b => b[3]), c: bars.map(b => b[4]), v: bars.map(b => b[5]) });
function barMap(s) {
  const m = new Map(), t = s?.t || [], n = Math.min(t.length, (s?.c || []).length);
  for (let i = 0; i < n; i++) {
    const ti = Number(t[i]), c = rp(s.c[i]);
    if (ti > 0 && c != null) m.set(riyadhDay(ti), [ti, rp(s.o?.[i]), rp(s.h?.[i]), rp(s.l?.[i]), c, rv(s.v?.[i])]);
  }
  return m;
}
// Median fresh/stored ratio of field k (bar index) on the earliest overlap days, or null when not consistent / ≈ 1.
function basisRatio(P, F, fDays, k, agree) {
  const r = [];
  for (const d of fDays) { if (r.length >= RESCALE_LOOK) break; const p = P.get(d), f = F.get(d); if (p && p[k] > 0 && f[k] > 0) r.push(f[k] / p[k]); }
  if (r.length < RESCALE_MIN) return null;
  const s = [...r].sort((a, b) => a - b), m = s[Math.floor(s.length / 2)];
  return r.every(x => Math.abs(x / m - 1) <= agree) && Math.abs(m - 1) > RESCALE_MIN_DIFF ? m : null;
}

// Stored + fresh bars → { t, o, h, l, c, v, info }. Union by Riyadh day (fresh wins), stored days put on Yahoo's new split
// basis when it changed (see RULES), days older than maxYears dropped. info = { added, changed, kept, rescaled, capped }
// with rescaled = { px, vol } (factors applied; null each when not) or null.
export function mergeOhlcv(prev, fresh, { maxYears = MAX_YEARS, nowMs = Date.now() } = {}) {
  const P = barMap(prev), F = barMap(fresh);
  const info = { added: 0, changed: 0, kept: 0, rescaled: null, capped: 0 };
  if (P.size && F.size) {
    const fDays = [...F.keys()].sort((a, b) => a - b), firstF = fDays[0];
    const px = basisRatio(P, F, fDays, 4, AGREE_PX), vol = basisRatio(P, F, fDays, 5, AGREE_VOL);
    if (px != null || vol != null) {
      for (const [d, b] of P) if (d < firstF) P.set(d, [b[0], ...[1, 2, 3, 4].map(k => (px != null ? rp(b[k] * px) : b[k])), vol != null && b[5] != null ? Math.round(b[5] * vol) : b[5]]);
      info.rescaled = { px: px != null ? Math.round(px * 1e6) / 1e6 : null, vol: vol != null ? Math.round(vol * 1e6) / 1e6 : null };
    }
  }
  const M = new Map(P);
  for (const [d, fb] of F) { const p = P.get(d); if (!p) info.added++; else if (p.some((x, k) => k > 0 && x !== fb[k])) info.changed++; M.set(d, fb); }
  for (const d of P.keys()) if (!F.has(d)) info.kept++;
  const minDay = riyadhDay(nowMs / 1000 - maxYears * 365.25 * DAY);
  const days = [...M.keys()].filter(d => { if (d < minDay) { info.capped++; return false; } return true; }).sort((a, b) => a - b);
  return { ...fromBars(days.map(d => M.get(d))), info };
}

// Average daily traded value (SAR) of the last `n` sessions: Σ close × volume ÷ number of those bars with a volume.
export function advOf(s, n = ADV_DAYS) {
  const c = s?.c || [], v = s?.v || [], len = Math.min(c.length, v.length);
  let sum = 0, k = 0;
  for (let i = len - 1; i >= 0 && i >= len - n; i--) if (c[i] > 0 && v[i] != null && v[i] >= 0) { sum += c[i] * v[i]; k++; }
  return k ? Math.round(sum / k) : null;
}

// Index row of a stored series (n / first / last as ISO Riyadh days, adv).
export function rowFromSeries(s, extra = {}) {
  const n = Math.min(s?.t?.length || 0, s?.c?.length || 0);
  return { n, first: n ? dayISO(riyadhDay(s.t[0])) : null, last: n ? dayISO(riyadhDay(s.t[n - 1])) : null, adv: advOf(s), ...extra };
}

// Top-up range covering `gapDays` calendar days since the stored last day (a Yahoo range must reach back past it).
export function topupRange(gapDays) {
  return gapDays <= 25 ? '1mo' : gapDays <= 85 ? '3mo' : gapDays <= 175 ? '6mo' : gapDays <= 355 ? '1y' : gapDays <= 720 ? '2y' : '5y';
}

// The latest COMPLETE close day (Riyadh day number) of each stock in a closes map { tk: { t:[sec] } }, and the market's.
export function latestCloseDays(closes, nowMs = Date.now()) {
  const { cutoff } = riyadhClock(nowMs), per = {};
  let market = null;
  for (const [tk, s] of Object.entries(closes || {})) {
    const t = s?.t || [];
    for (let i = t.length - 1; i >= 0; i--) { const d = riyadhDay(t[i]); if (d <= cutoff) { per[tk] = d; if (market == null || d > market) market = d; break; } }
  }
  return { per, market };
}

// What to fetch this run. index = previous index (or null); rows missing from it may come from `fileRows` (rows rebuilt from
// stock files that exist without an index row). latest = latestCloseDays().
// → { tasks: [{ tk, kind: 'backfill' | 'topup', range }], skip: { current, today, retry, capped } }. Backfills first.
export function planOhlcv({ tickers, index, fileRows = {}, latest = { per: {}, market: null }, nowMs = Date.now(), maxBackfill = MAX_BACKFILL }) {
  const { today, cutoff } = riyadhClock(nowMs), cutISO = dayISO(cutoff), rows = (index && index.v === INDEX_V && index.stocks) || {};
  const back = [], top = [], skip = { current: 0, today: 0, retry: 0, capped: 0 };
  for (const tk of tickers || []) {
    if (!ohlcvCode(tk)) continue;
    const row = rows[tk] || fileRows[tk] || null;
    if (row && row.try > 0 && nowMs - row.try < RETRY_MS) { skip.retry++; continue; }
    if (!row || !row.bf) { back.push({ tk, kind: 'backfill', range: BACKFILL_RANGE }); continue; }
    if (row.top >= cutISO) { skip.today++; continue; }   // `top` = the last trading day a top-up settled (review 2026-12-22: it was the run's date → a run before the open blocked the one after the close)
    const lastDay = row.last ? isoDay(row.last) : null;
    const want = latest.per?.[tk] ?? latest.market ?? null;
    if (want != null && lastDay != null && lastDay >= want) { skip.current++; continue; }
    const base = lastDay ?? isoDay(row.bf) ?? today;
    top.push({ tk, kind: 'topup', range: topupRange(today - base) });
  }
  if (back.length > maxBackfill) { skip.capped = back.length - maxBackfill; back.length = Math.max(0, maxBackfill); }
  return { tasks: [...back, ...top], skip };
}

// Same stored content? (every array + bf; `updated` / `n` are derived)
export function sameContent(a, b) {
  if (!a || !b) return false;
  if ((a.bf || null) !== (b.bf || null)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter(k => Array.isArray(a[k]) || Array.isArray(b[k])));
  for (const k of keys) {
    const x = a[k], y = b[k];
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}

// A stock file object from a series.
export function makeOhlcvFile(tk, s, { bf = null, updated = Date.now() } = {}) {
  return { schema: OHLCV_SCHEMA, tk, updated, ...(bf ? { bf } : {}), n: s.t.length, t: s.t, o: s.o, h: s.h, l: s.l, c: s.c, v: s.v };
}

// Text of a stock file: header line, then each array (t first, then o h l c v, then any other array of length n) with one
// calendar year (UTC year of t) per line. JSON.parse(formatOhlcvFile(o)) deep-equals o.
// ── TASI INDEX daily bar (owner 2026-12-14: "there are no candles for TASI") ──────────────────────────────────────────
// Yahoo serves no index history since 2026-09 (one close on every range) and Stooq / Investing / the Saudi Exchange answer 403
// from GitHub runners (probe 2026-12-14). TradingView's scanner gives TODAY's open / high / low / close / volume for
// TADAWUL:TASI — so the index's candles are RECORDED from now on, one bar per trading day, in data/ohlcv/TASI.json (same
// layout as the stock files; the page reads it like a stock file under the code 'TASI'). No older index candles exist.
export const TASI_OHLCV_FILE = 'TASI.json';
export const TASI_TV_TICKER = 'TADAWUL:TASI';
export const TASI_OHLCV_SRC = 'TradingView scanner (TADAWUL:TASI, daily bar recorded each trading day since 2026-12-14)';
export const tasiScanBody = () => ({ symbols: { tickers: [TASI_TV_TICKER] }, columns: ['open', 'high', 'low', 'close', 'volume'] });
// PURE: the scanner reply + the snapshot's TASI series → { t, o, h, l, c, v } (one bar) | { why }. The bar is dated to the
// snapshot's LATEST TASI day (its last timestamp) and kept only when (1) that day is final (≥ 15:30 Riyadh, like the stock
// bars — intraday values wait for the after-close run), (2) TradingView's close equals the snapshot's latest TASI close within
// 0.5 % (a weekend / holiday run still shows the last session — it re-writes that same day; a mismatch is skipped, never
// guessed), (3) low ≤ open, close ≤ high, all > 0.
export function tasiBarFromScan(j, tasi, nowMs = Date.now()) {
  const row = Array.isArray(j?.data) ? j.data.find(r => r && r.s === TASI_TV_TICKER) : null;
  if (!row || !Array.isArray(row.d)) return { why: 'no TADAWUL:TASI row in the scanner reply' };
  const [o, h, l, c, v] = row.d.map(Number);
  if (![o, h, l, c].every(x => x > 0 && Number.isFinite(x))) return { why: 'scanner bar incomplete' };
  if (!(l <= Math.min(o, c) && Math.max(o, c) <= h)) return { why: 'scanner bar inconsistent (low/high do not contain open/close)' };
  const ts = Array.isArray(tasi?.timestamps) ? tasi.timestamps : [], cl = Array.isArray(tasi?.closes) ? tasi.closes : [];
  const t = Number(ts[ts.length - 1]), last = Number(cl[cl.length - 1]);
  if (!(t > 0) || !(last > 0)) return { why: 'no TASI close in the snapshot' };
  if (riyadhDay(t) > riyadhClock(nowMs).cutoff) return { why: `intraday (${dayISO(riyadhDay(t))} is final from 15:30 Riyadh)` };
  if (Math.abs(c / last - 1) > 0.005) return { why: `TradingView close ${c} ≠ snapshot TASI close ${last} for ${dayISO(riyadhDay(t))}` };
  const r2 = x => Math.round(x * 100) / 100;
  return { t: [secOf(t)], o: [r2(o)], h: [r2(h)], l: [r2(l)], c: [r2(c)], v: [v > 0 && Number.isFinite(v) ? Math.round(v) : null] };
}
// Stored TASI file + one fresh bar → the new file object (mergeOhlcv: union by Riyadh day, the same day → fresh wins, older days
// never dropped) and whether it changed.
export function mergeTasiBar(prev, bar, nowMs = Date.now()) {
  const m = mergeOhlcv(prev && prev.t ? prev : null, bar, { nowMs });
  const { info, ...arrays } = m;
  const out = { schema: OHLCV_SCHEMA, tk: '^TASI', src: TASI_OHLCV_SRC, updated: nowMs, n: arrays.t.length, ...arrays };
  const changed = !prev || !sameContent({ ...prev, updated: 0 }, { ...out, updated: 0 });
  return { out: changed ? out : prev, changed, info };
}

export function formatOhlcvFile(o) {
  const t = Array.isArray(o.t) ? o.t : [], n = t.length;
  const arrKeys = Object.keys(o).filter(k => Array.isArray(o[k]));
  const lead = ['t', 'o', 'h', 'l', 'c', 'v'];
  const order = [...lead.filter(k => Array.isArray(o[k])), ...arrKeys.filter(k => !lead.includes(k))];
  const head = Object.keys(o).filter(k => !Array.isArray(o[k])).map(k => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`);
  const groups = [];
  for (let i = 0; i < n; i++) { const y = new Date(secOf(t[i]) * 1000).getUTCFullYear(); if (!groups.length || groups[groups.length - 1].y !== y) groups.push({ y, a: i, b: i + 1 }); else groups[groups.length - 1].b = i + 1; }
  const arr = k => {
    const a = o[k];
    if (!a.length) return `${JSON.stringify(k)}:[]`;
    if (a.length !== n) return `${JSON.stringify(k)}:${JSON.stringify(a)}`;
    return `${JSON.stringify(k)}:[\n${groups.map(g => a.slice(g.a, g.b).map(x => JSON.stringify(x)).join(',')).join(',\n')}\n]`;
  };
  return `{${head.join(',')}${head.length && order.length ? ',\n' : ''}${order.map(arr).join(',\n')}}\n`;
}

// Text of the index: header, stats, then ONE STOCK PER LINE (sorted by ticker).
export function formatOhlcvIndex(ix) {
  const st = ix.stocks || {}, tks = Object.keys(st).sort();
  const head = Object.keys(ix).filter(k => k !== 'stocks').map(k => `${JSON.stringify(k)}:${JSON.stringify(ix[k])}`).join(',\n');
  return `{${head}${head ? ',\n' : ''}"stocks":{${tks.length ? '\n' + tks.map(tk => `${JSON.stringify(tk)}:${JSON.stringify(st[tk])}`).join(',\n') + '\n' : ''}}}\n`;
}

// ── one run (all I/O injected) ──────────────────────────────────────────────────────────────────────────────────────────
// opts: tickers; index (previous index object or null); closes (snapshot closes map — the latest complete day of each stock
// and the short-backfill check); readFile(tk) → stored file object or null (missing) — may THROW (unreadable / locked):
// that stock is skipped this run, never overwritten; writeFile(tk, obj); get(url) → parsed JSON (throws on failure;
// err.permanent for 404); sleep(ms); nowMs / clock() (ms); log / warn; paceMs, budgetMs, maxBackfill, maxStreak.
// → { index (new index object, or the previous one when unchanged), indexChanged, stats, wrote: [tk], failed: [tk] }.
export async function updateOhlcv(opts) {
  const { tickers = [], closes = null, readFile, writeFile, get, sleep = async () => {}, log = () => {}, warn = () => {},
          paceMs = PACE_MS, budgetMs = BUDGET_MS, maxBackfill = MAX_BACKFILL, maxStreak = MAX_STREAK } = opts;
  const clock = opts.clock || (() => Date.now());
  const nowMs = opts.nowMs ?? clock(), t0 = clock();
  const { todayISO } = riyadhClock(nowMs);
  const prevIx = opts.index && opts.index.v === INDEX_V && opts.index.stocks ? opts.index : null;
  const rows = {};
  for (const [tk, r] of Object.entries(prevIx?.stocks || {})) rows[tk] = { ...r };
  const failRow = tk => { const r = rows[tk] || { n: 0, first: null, last: null }; rows[tk] = { ...r, try: nowMs, fails: (r.fails || 0) + 1 }; };
  // Rebuild rows of stocks whose file exists without an index row (lost / partial index) — read once, no download.
  const fileCache = new Map();
  for (const tk of tickers) {
    if (!ohlcvCode(tk) || rows[tk]) continue;
    let f = null;
    try { f = await readFile(tk); } catch (e) { warn(`ohlcv: ${tk} file unreadable (${e.message}) — left as it is`); failRow(tk); continue; }
    if (f && Array.isArray(f.t) && f.t.length) { fileCache.set(tk, f); rows[tk] = rowFromSeries(f, f.bf ? { bf: f.bf } : {}); }
  }
  const latest = latestCloseDays(closes, nowMs);
  const plan = planOhlcv({ tickers, index: { v: INDEX_V, stocks: rows }, latest, nowMs, maxBackfill });
  const run = { at: nowMs, backfilled: 0, toppedUp: 0, newDays: 0, unchanged: 0, failed: 0, rescaled: 0, requests: 0, left: plan.skip.capped };
  const wrote = [], failedList = [];
  let streak = 0, stopped = null, k = 0;
  for (const task of plan.tasks) {
    if (stopped) { run.left++; continue; }
    if (clock() - t0 > budgetMs) { stopped = 'time budget'; run.left++; continue; }
    if (k++ > 0 && paceMs > 0) await sleep(paceMs);
    const { tk } = task;
    // the stored file (needed to merge); unreadable → skip this stock, never overwrite it
    let prevFile;
    try { prevFile = fileCache.has(tk) ? fileCache.get(tk) : await readFile(tk); }
    catch (e) { warn(`ohlcv: ${tk} file unreadable (${e.message}) — left as it is`); run.failed++; failedList.push(tk); failRow(tk); continue; }
    const hasStored = !!(prevFile && Array.isArray(prevFile.t) && prevFile.t.length);
    // history gone (row says backfilled, file missing/empty) → restore with a backfill
    let kind = task.kind, range = task.range;
    if (kind === 'topup' && !hasStored && (rows[tk]?.n || 0) > 0) { kind = 'backfill'; range = BACKFILL_RANGE; }
    let fresh = null, permanent = false;
    for (const host of ['query1', 'query2']) {
      try { run.requests++; fresh = parseChartOhlcv(await get(chartUrl(host, tk, range)), nowMs); if (fresh) break; }
      catch (e) { if (e && e.permanent) { permanent = true; break; } }
    }
    // A backfill sets the permanent marker, so a suspiciously SHORT reply is not accepted (see RULES).
    if (fresh && kind === 'backfill') {
      const ct = closes?.[tk]?.t || [], from = riyadhDay(nowMs / 1000) - 5 * 365;
      const expected = ct.reduce((s, x) => s + (riyadhDay(x) >= from ? 1 : 0), 0);
      if (expected >= 20 && fresh.t.length < expected * 0.5) { warn(`ohlcv: ${tk} backfill reply has ${fresh.t.length} days but the snapshot has ${expected} close days — not accepted, retried later`); fresh = null; }
    }
    if (!fresh) {
      run.failed++; failedList.push(tk); failRow(tk);
      if (!permanent && ++streak >= maxStreak) stopped = `${streak} stocks failed in a row (Yahoo refusing?)`;
      continue;
    }
    streak = 0;
    const m = mergeOhlcv(hasStored ? prevFile : null, fresh, { nowMs });
    const bf = prevFile?.bf || rows[tk]?.bf || todayISO;
    const next = makeOhlcvFile(tk, m, { bf, updated: nowMs });
    if (m.info.rescaled) { run.rescaled++; log(`ohlcv: ${tk} stored days put on Yahoo's new split basis (prices ×${m.info.rescaled.px ?? 1}, volumes ×${m.info.rescaled.vol ?? 1})`); }
    if (kind === 'backfill') run.backfilled++; else run.toppedUp++;
    const prevN = hasStored ? prevFile.t.length : 0;
    if (hasStored && sameContent(prevFile, next)) run.unchanged++;
    else {
      // never shrink: the merge keeps every stored day (capped at MAX_YEARS) — asserted
      if (next.t.length + m.info.capped < prevN) throw new Error(`ohlcv: ${tk} merge would shrink ${prevN} → ${next.t.length} days`);
      await writeFile(tk, next);
      wrote.push(tk);
      run.newDays += Math.max(0, next.t.length - prevN);
    }
    // settled for this trading day only when the reply reached the stock's last close day — else the next run asks again
    const want = latest.per?.[tk] ?? latest.market ?? null, lastD = next.t.length ? riyadhDay(next.t[next.t.length - 1]) : null;
    const topped = want == null || (lastD != null && lastD >= want) ? dayISO(riyadhClock(nowMs).cutoff) : rows[tk]?.top || null;
    rows[tk] = rowFromSeries(next, { bf, ...(topped ? { top: topped } : {}) });
  }
  run.ms = clock() - t0;
  if (stopped) run.stopped = stopped;
  const stocks = {};
  for (const tk of Object.keys(rows).sort()) { const r = rows[tk]; const o = {}; for (const key of ['n', 'first', 'last', 'adv', 'bf', 'top', 'try', 'fails']) if (r[key] != null) o[key] = r[key]; stocks[tk] = o; }
  const vals = Object.values(stocks);
  const stats = { stocks: vals.filter(r => r.n > 0).length, days: vals.reduce((s, r) => s + (r.n || 0), 0), backfilled: vals.filter(r => r.bf).length };
  // The index is rewritten only when a row changed (markers move on every request) — a run with nothing to do writes nothing.
  const indexChanged = !prevIx || JSON.stringify(stocks) !== JSON.stringify(prevIx.stocks);
  const index = indexChanged ? { v: INDEX_V, updated: nowMs, src: OHLCV_SRC, stats: { ...stats, run }, stocks } : prevIx;
  return { index, indexChanged, stats: { ...stats, run, skip: plan.skip }, wrote, failed: failedList };
}

// One summary line for the job log.
export function describeOhlcv(r, bytes = null) {
  const s = r.stats, x = s.run;
  return `ohlcv: ${s.stocks} stocks stored (${s.days.toLocaleString('en-US')} days${bytes != null ? `, data/ohlcv ${(bytes / 1048576).toFixed(2)} MB` : ''}) · this run: ` +
    `${x.backfilled} backfilled, ${x.toppedUp} topped up (${r.wrote.length} files changed, +${x.newDays} days), ${x.failed} failed` +
    `${x.rescaled ? `, ${x.rescaled} rescaled` : ''}${x.left ? `, ${x.left} left for the next run` : ''} · ${x.requests} requests in ${(x.ms / 1000).toFixed(0)} s` +
    ` · skipped: ${s.skip.current} up to date, ${s.skip.today} topped up today, ${s.skip.retry} waiting to retry${x.stopped ? ` · STOPPED: ${x.stopped}` : ''}`;
}
