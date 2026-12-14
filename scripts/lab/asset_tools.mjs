#!/usr/bin/env node
// GOLD / BITCOIN TECHNICAL-TIMING STUDY (owner 2026-12-14: "can you test the cloud and everything we tested technically on
// gold and bitcoin?") — a READ-ONLY dev tool (not run by CI or any workflow; nothing in the dashboard reads its output).
//   node scripts/lab/asset_tools.mjs [--asset gold|btc] [--no-radar] [--out <scratch>/asset_tools.json] [--snapshot <path>]
// Prints, per asset, every rule's default set vs buy-and-hold (CAGR, halves, worst fall, volatility, Sharpe, share of days
// invested, trades, same-exposure mix, rolling 5-year windows and calendar years ahead of holding), the neighbour counts and
// the pre-registered verdict, then an era check on the radar models' (shorter) period and the weak spots of any pass.
//
// MACHINERY = the dashboard's own: the functions below are extracted by name from TASI_Dashboard.html (brace-matched, as in
// tests/rsi_forecast.test.mjs) and run in a node:vm context — _atNormSeries / _atDespike (data), _rsiFSim (next-close
// execution, costs, cash), _rsiFStats (CAGR, daily max DD, daily volatility, Sharpe = (CAGR − SAUDI_RF) ÷ vol, share of days
// invested), _rsiFMix (same exposure, monthly rebalanced), _rsiFRolling (5-year windows), _rsiFYears (calendar years),
// _rsiFRsi (Wilder RSI = Pine ta.rma), _cloudOf (the Strategy card's cloud — the default cloud rule is checked against it on
// every day), _rsiForecastSignal / _rsiForecastBacktest (RSI Full Forecast), _goldTiming / _btcTiming / _amModelAt /
// _assetModelBacktest (radar models). The rules' own indicators (averages, momentum, MACD, Bollinger, Donchian, swing levels,
// 52-week high) are written here, each point-in-time (a reading on day t uses closes ≤ t only).
//
// ═══════════════ PRE-REGISTERED RULE (written before any result; copied unchanged from scratch RULE.txt) ═══════════════
// DATA: data/market_snapshot.json gold (GC=F COMEX front-month futures, USD, daily trading days, since 2000-09) and
// crypto.BTC (BTC-USD, daily incl. weekends, since 2014-09). Normalised with _atNormSeries and despiked with _atDespike
// exactly as _rsiForecastBacktest does (_AM_KIND despike settings: gold 12 % / 4 %, bitcoin 30 % / 8 %).
//
// EXECUTION: a rule's position wanted after day t's close (1 = hold, 0 = cash) is traded at day t+1's CLOSE (_rsiFSim, lag 1).
// Costs per trade side 0.05 % and 0.25 %; cash earns 0 % (verdict) — 3 %/yr shown for context. Buy-and-hold = one buy on the
// first test day at the same cost. "N-day" = N observations (gold: trading days; bitcoin: calendar days, 7-day week);
// momentum / 52-week windows in calendar days.
//
// TEST PERIOD: one common period per asset, from the first day on which EVERY rule and EVERY neighbouring parameter set has
// a signal (+1 day for the execution lag) to the latest close. Halves split by trading days (mid = A + floor((end − A) / 2),
// as _rsiForecastBacktest). Radar models (_goldTiming / _btcTiming ≥ 60, monthly) need 8 / 4.5 years of history first, so they
// are REFERENCES reported on their own (shorter) period, together with every rule re-run on that period (era check).
//
// RULES (default set first; neighbouring sets = the full grid listed, default included):
//   sma        close > N-day average, N 200 | 150/200/250
//   ma10m      close > N-month average of month-end closes, decided at the month's last close | N 8/10/12 × checked at
//              month-ends / daily (daily = the gold model's ma10: last N−1 month-end closes + today) — default 10, month-end
//   golden     fast average > slow average | fast 30/50/70 × slow 150/200/250 — default 50/200
//   cloud      close > top of the close-based Ichimoku cloud (9/26/52 shifted 26 = _cloudOf) | 7/22/44 s22, 9/26/52 s26, 12/30/60 s30
//   smaCloud   close > N-day average AND above the cloud | N 150/200/250 × the 3 cloud sets — default 200 & 9/26/52
//   mom12_1    total return from 12 months ago to 1 month ago > 0 | lookback 9/12/15 months × skip 0/1 month
//   mom6_1     same, 6 months skip 1 | lookback 4/6/8 × skip 0/1
//   mom3       3-month return > 0 | 2/3/4 months
//   macd       MACD line > its signal line | fast 8/12/16 × slow 21/26/34 × signal 7/9/12 — default 12/26/9 (EMAs on closes)
//   rsi        RSI(R) > level (Wilder) | R 10/14/21 × level 45/50/55 — default 14/50
//   rsiContra  buy when RSI < lo, sell when RSI > hi, else unchanged | R 10/14/21 × 25/75, 30/70, 35/65 — default 14, 30/70
//   bbContra   buy when %B < 0 (below the lower band), sell when %B > 1 | length 15/20/30 × k 1.5/2/2.5 — default 20/2
//   turtle1    buy on a close above the highest close of the previous N days, sell on a close below the lowest of the
//              previous M | N 15/20/25 × M 7/10/14 — default 20/10
//   turtle2    same | N 40/55/70 × M 15/20/25 — default 55/20
//   srBreak    swing high/low = extreme close ±K observations (confirmed K later), within the last LB observations; buy on a
//              close above the highest confirmed swing high, sell on a close below the most recent confirmed swing low |
//              K 5/10/15 × LB 125/250/375 — default 10/250
//   srBreak20  the S/R study's breakout20 as a position: close above the highest swing high confirmed ≥ 20 observations ago
//              and the close 20 observations ago at or below it | K 5/10/15 × LB 125/250/375 — default 10/250
//   near52hi   close ≥ θ × highest close of the last W days | W 273/365/456 × θ 0.85/0.90/0.95 — default 365/0.90
//   REFERENCES: buy and hold · RSI Full Forecast 26/14/9/50 (its 81-set grid = neighbours) · radar model ≥ 60 (thresholds
//   50/60/70 = neighbours; own period).
//
// METRICS (default set and every neighbour): CAGR, max drawdown (daily), volatility (daily returns), Sharpe = (CAGR − SAUDI_RF
// 0.055) ÷ volatility (_rsiFStats), share of days invested, closed trades, 1st / 2nd-half CAGR and Sharpe, the same-exposure
// mix (_rsiFMix: constant share = the rule's share of days invested, monthly rebalanced, cash 0 %), rolling 5-year windows
// ahead of holding (_rsiFRolling), full calendar years ahead of holding (_rsiFYears).
//
// VERDICT per rule and asset (cash 0 %), evaluated SEPARATELY at 0.05 % and at 0.25 % per side; a verdict counts only if it
// holds at BOTH cost levels:
//   RETURN EDGE = default CAGR > buy-and-hold CAGR in BOTH halves AND ≥ 2/3 of the rule's parameter sets (default included)
//                 also beat buy-and-hold CAGR in both halves.
//   RISK EDGE   = default Sharpe > buy-and-hold Sharpe in BOTH halves AND ≥ 2/3 of the parameter sets also do AND the default
//                 beats its same-exposure mix on Sharpe (full period).
//   otherwise NONE. (Return edge is reported first when both hold.)
// MULTIPLE TESTING: 17 rules × 2 assets = 34 rule tests (144 parameter sets per asset), plus 3 references. Any pass is reported
// with its weak spots: halves / era check on the radar period, calendar years and rolling 5-year windows beaten, the edge
// without its single best calendar year, cash-3 % and same-exposure comparisons.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readDataJSON } from '../lib/data_crypto.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ARG = {}; for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2), v = process.argv[i + 1]; if (v == null || v.startsWith('--')) ARG[k] = true; else { ARG[k] = v; i++; } }
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const snap = readDataJSON(ARG.snapshot || join(ROOT, 'data', 'market_snapshot.json'));

// ── the dashboard's own functions in a vm context ─────────────────────────────────────────────────────────────────────
function extractFunction(name) {
  const m = new RegExp(`(?:async )?function ${name.replace(/\$/g, '\\$')}\\(`).exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const ctx = vm.createContext({ console });
for (const re of [/^const _AT_YR = [^;\n]+;/m, /^const _AT_ZONES = \{[\s\S]*?\n\};/m, /^const _atCache = new Map\(\);/m,
                  /^const _GOLD_INFL = [^;\n]+;/m, /^const _BTC_HALVINGS = [^;\n]+;/m, /^const _BTC_HALVING_GAP_D = [^;\n]+;/m,
                  /^const _BTC_ETF = \{[\s\S]*?\};/m, /^const _AM_COST = [^;\n]+;/m, /^const _AM_KIND = \{[\s\S]*?\n\};/m,
                  /^const _RSIF_DEF = [^;\n]+;/m, /^const _RSIF_GRID = [^;\n]+;/m, /^const _RSIF_COST = [^;\n]+;/m, /^const _RSIF_GRID_COLS = [^;\n]+;/m,
                  /^const _CLOUD_T = [^;\n]+;/m, /^const SAUDI_RF = [^;\n]+;/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0], ctx);
}
for (const fn of ['_atNormSeries', '_atDespike', '_median', '_atClamp', '_atZone', '_atPct', '_atStats', '_atEvidence', '_atStaleNote', '_atCachedRun',
                  '_btcEtfFee', '_btcHalvingInfo', '_btcPhase', '_goldStates', '_goldScore', '_goldTiming', '_goldCompute', '_btcStates', '_btcScore',
                  '_btcTiming', '_btcCompute', '_amMonthEnds', '_amModelAt', '_amSimulate', '_amStats', '_amIC', '_amFwdStats', '_amDeclines',
                  '_amVerdict', '_assetModelBacktest', '_btMs', '_btIdxAt', '_spearman',
                  '_rsiFKijun', '_rsiFRsi', '_rsiFWma', '_rsiFCross', '_rsiForecastSignal', '_rsiFSim', '_rsiFStats', '_rsiFTradeStats', '_rsiFMix',
                  '_rsiFRolling', '_rsiFYears', '_rsiFGrid', '_rsiFNow', '_rsiForecastBacktest', '_rsiForecastVerdict', '_cloudOf', '_trend200Of']) {
  vm.runInContext(extractFunction(fn), ctx);
}
// The models fall back to the generic engine only while their history is too short; _amModelAt rejects that result anyway
// (model !== 'gold' / 'bitcoin'), so a stub keeps the generic engine (and its many helpers) out of the context.
vm.runInContext('function _assetTiming() { return { score: null, reasons: [] }; }', ctx);
const XC = new Map();   // X.name = the context's binding of that name (looked up once)
const X = new Proxy({}, { get: (_, k) => { if (typeof k !== 'string') return undefined; if (!XC.has(k)) XC.set(k, vm.runInContext(k, ctx)); return XC.get(k); } });
const RF = X.SAUDI_RF, YR = X._AT_YR, DAY = 864e5, COSTS = [0.0005, 0.0025], CASH3 = 0.03;

// ── indicators (point-in-time; null = no reading yet) ─────────────────────────────────────────────────────────────────
const smaArr = (c, N) => { const n = c.length, o = new Array(n).fill(null); let s = 0; for (let i = 0; i < n; i++) { s += c[i]; if (i >= N) s -= c[i - N]; if (i >= N - 1) o[i] = s / N; } return o; };
function rollExt(c, w, isMax) {      // highest / lowest of the last w values (window ends at i)
  const n = c.length, o = new Array(n).fill(null), dq = new Int32Array(n); let h = 0, t = 0;
  for (let i = 0; i < n; i++) {
    while (t > h && (isMax ? c[dq[t - 1]] <= c[i] : c[dq[t - 1]] >= c[i])) t--;
    dq[t++] = i;
    if (dq[h] <= i - w) h++;
    if (i >= w - 1) o[i] = c[dq[h]];
  }
  return o;
}
const ema = (x, N, from) => { const o = new Array(x.length).fill(null), a = 2 / (N + 1); let e = null; for (let i = from; i < x.length; i++) { e = e == null ? x[i] : a * x[i] + (1 - a) * e; o[i] = e; } return o; };
const mkey = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const memo = new Map(), M = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };   // per-asset cache (cleared per asset)
const SMA = (P, N) => M('sma' + N, () => smaArr(P.c, N));
const EXT = (P, w, mx) => M('ext' + w + mx, () => rollExt(P.c, w, mx));
const RSI = (P, R) => M('rsi' + R, () => X._rsiFRsi(P.c, R));
function cloudArr(P, t, k, b, sh) {
  return M(`cl${t}/${k}/${b}/${sh}`, () => {
    const c = P.c, n = c.length, o = new Array(n).fill(null), hT = EXT(P, t, 1), lT = EXT(P, t, 0), hK = EXT(P, k, 1), lK = EXT(P, k, 0), hB = EXT(P, b, 1), lB = EXT(P, b, 0);
    for (let i = b + sh; i < n; i++) { const j = i - sh, top = Math.max(((hT[j] + lT[j]) / 2 + (hK[j] + lK[j]) / 2) / 2, (hB[j] + lB[j]) / 2); o[i] = c[i] > top ? 1 : 0; }
    return o;
  });
}
// last index with T[k] ≤ t (ms), −1 if none. (The page's _btIdxAt treats values < 1e12 as SECONDS — ms dates before
// 2001-09-09 would be misread, and gold starts in 2000 — so the rules use this plain search.)
const idxAt = (T, t) => { let lo = 0, hi = T.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (T[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
const thr = (a, f) => a.map((x, i) => x == null ? null : f(x, i) ? 1 : 0);

// rules: { key, label, def (index into sets), sets: [{ name, p }], sig(P, p) → array of null / 0 / 1 (position wanted after each close) }
const grid = (...dims) => dims.reduce((acc, d) => acc.flatMap(a => d.map(x => [...a, x])), [[]]);
const CLOUDS = [[7, 22, 44, 22], [9, 26, 52, 26], [12, 30, 60, 30]];
const RULES = [
  { key: 'sma', label: 'Close > 200-day average', sets: [150, 200, 250].map(N => ({ name: `${N}d`, p: { N } })), def: 1,
    sig: (P, { N }) => { const s = SMA(P, N); return P.c.map((x, i) => s[i] == null ? null : x > s[i] ? 1 : 0); } },
  { key: 'ma10m', label: 'Close > 10-month average (month-end)', sets: grid([8, 10, 12], ['m', 'd']).map(([N, m]) => ({ name: `${N}m/${m === 'm' ? 'month-end' : 'daily'}`, p: { N, m } })), def: 2,
    sig: (P, { N, m }) => {
      const c = P.c, T = P.t, n = c.length, o = new Array(n).fill(null), me = [];
      if (m === 'm') {   // decided at each complete month's last close, held through the next month
        let cur = null;
        for (let i = 0; i < n; i++) {
          if (i + 1 < n && mkey(T[i]) !== mkey(T[i + 1])) { me.push(c[i]); if (me.length >= N) { let s = 0; for (let q = me.length - N; q < me.length; q++) s += me[q]; cur = c[i] > s / N ? 1 : 0; } }
          o[i] = cur;
        }
      } else {           // the gold model's daily reading: last N−1 completed month-end closes + today's close
        for (let i = 0; i < n; i++) {
          if (i && mkey(T[i - 1]) !== mkey(T[i])) me.push(c[i - 1]);
          if (me.length >= N - 1) { let s = c[i]; for (let q = me.length - N + 1; q < me.length; q++) s += me[q]; o[i] = c[i] > s / N ? 1 : 0; }
        }
      }
      return o;
    } },
  { key: 'golden', label: '50/200 golden cross', sets: grid([30, 50, 70], [150, 200, 250]).map(([f, s]) => ({ name: `${f}/${s}`, p: { f, s } })), def: 4,
    sig: (P, { f, s }) => { const a = SMA(P, f), b = SMA(P, s); return P.c.map((_, i) => a[i] == null || b[i] == null ? null : a[i] > b[i] ? 1 : 0); } },
  { key: 'cloud', label: 'Above the Ichimoku cloud', sets: CLOUDS.map(([t, k, b, sh]) => ({ name: `${t}/${k}/${b}`, p: { t, k, b, sh } })), def: 1,
    sig: (P, { t, k, b, sh }) => cloudArr(P, t, k, b, sh) },
  { key: 'smaCloud', label: '200-day AND cloud', sets: grid([150, 200, 250], CLOUDS).map(([N, cl]) => ({ name: `${N}d+${cl.slice(0, 3).join('/')}`, p: { N, cl } })), def: 4,
    sig: (P, { N, cl }) => { const s = SMA(P, N), k = cloudArr(P, ...cl); return P.c.map((x, i) => s[i] == null || k[i] == null ? null : x > s[i] && k[i] === 1 ? 1 : 0); } },
  ...[['mom12_1', '12-1 momentum > 0', [9, 12, 15], [0, 1], 3], ['mom6_1', '6-1 momentum > 0', [4, 6, 8], [0, 1], 3], ['mom3', '3-month return > 0', [2, 3, 4], [0], 1]].map(([key, label, Ls, Ss, def]) => ({
    key, label, sets: grid(Ls, Ss).map(([L, S]) => ({ name: S ? `${L}-${S}m` : `${L}m`, p: { L, S } })), def,
    sig: (P, { L, S }) => {
      const T = P.t, c = P.c, dL = Math.round(L * 30.4375) * DAY, dS = Math.round(S * 30.4375) * DAY, tol = 10 * DAY;
      return c.map((x, i) => {
        const a = idxAt(T, T[i] - dL); if (a < 0 || T[i] - dL - T[a] > tol) return null;
        const b = S ? idxAt(T, T[i] - dS) : i; if (b < 0 || (S && T[i] - dS - T[b] > tol)) return null;
        return c[b] / c[a] - 1 > 0 ? 1 : 0;
      });
    } })),
  { key: 'macd', label: 'MACD above its signal line', sets: grid([8, 12, 16], [21, 26, 34], [7, 9, 12]).map(([f, s, g]) => ({ name: `${f}/${s}/${g}`, p: { f, s, g } })), def: 13,
    sig: (P, { f, s, g }) => {
      const a = M('ema' + f, () => ema(P.c, f, 0)), b = M('ema' + s, () => ema(P.c, s, 0)), mac = P.c.map((_, i) => a[i] - b[i]), sl = ema(mac, g, 0), w = 3 * s + g;
      return mac.map((x, i) => i < w ? null : x > sl[i] ? 1 : 0);
    } },
  { key: 'rsi', label: 'RSI(14) > 50', sets: grid([10, 14, 21], [45, 50, 55]).map(([R, l]) => ({ name: `${R}>${l}`, p: { R, l } })), def: 4,
    sig: (P, { R, l }) => thr(RSI(P, R), x => x > l) },
  { key: 'rsiContra', label: 'RSI contrarian (buy < 30, sell > 70)', sets: grid([10, 14, 21], [[25, 75], [30, 70], [35, 65]]).map(([R, [lo, hi]]) => ({ name: `${R} ${lo}/${hi}`, p: { R, lo, hi } })), def: 4,
    sig: (P, { R, lo, hi }) => { const r = RSI(P, R); let st = 0; return r.map(x => { if (x == null) return null; if (x < lo) st = 1; else if (x > hi) st = 0; return st; }); } },
  { key: 'bbContra', label: 'Bollinger contrarian (buy %B < 0, sell %B > 1)', sets: grid([15, 20, 30], [1.5, 2, 2.5]).map(([L, k]) => ({ name: `${L}/${k}`, p: { L, k } })), def: 4,
    sig: (P, { L, k }) => {
      const c = P.c, m = SMA(P, L); let st = 0;
      return c.map((x, i) => {
        if (m[i] == null) return null;
        let v = 0; for (let j = i - L + 1; j <= i; j++) v += (c[j] - m[i]) ** 2; const sd = Math.sqrt(v / L);
        if (sd > 0) { const b = (x - (m[i] - k * sd)) / (2 * k * sd); if (b < 0) st = 1; else if (b > 1) st = 0; }
        return st;
      });
    } },
  ...[['turtle1', 'Turtle 20-day breakout / 10-day exit', [15, 20, 25], [7, 10, 14]], ['turtle2', 'Turtle 55-day breakout / 20-day exit', [40, 55, 70], [15, 20, 25]]].map(([key, label, Ns, Ms]) => ({
    key, label, sets: grid(Ns, Ms).map(([N, Mx]) => ({ name: `${N}/${Mx}`, p: { N, Mx } })), def: 4,
    sig: (P, { N, Mx }) => {
      const hi = EXT(P, N, 1), lo = EXT(P, Mx, 0); let st = 0;
      return P.c.map((x, i) => { if (i < Math.max(N, Mx)) return null; if (x > hi[i - 1]) st = 1; else if (x < lo[i - 1]) st = 0; return st; });
    } })),
  ...[['srBreak', 'S/R breakout (exit on support break)', false], ['srBreak20', 'S/R breakout20 (study signal)', true]].map(([key, label, b20]) => ({
    key, label, sets: grid([5, 10, 15], [125, 250, 375]).map(([K, LB]) => ({ name: `K${K}/${LB}`, p: { K, LB } })), def: 4,
    sig: (P, { K, LB }) => {
      const c = P.c, n = c.length, { isHi, isLo } = M('swing' + K, () => {
        const isHi = new Uint8Array(n), isLo = new Uint8Array(n);
        for (let j = K; j + K < n; j++) {
          let h = 1, l = 1;
          for (let q = j - K; q <= j + K && (h || l); q++) { if (q === j) continue; if (c[q] > c[j] || (c[q] === c[j] && q < j)) h = 0; if (c[q] < c[j] || (c[q] === c[j] && q < j)) l = 0; }
          isHi[j] = h; isLo[j] = l;
        }
        return { isHi, isLo };
      });
      const o = new Array(n).fill(null), dq = []; let dh = 0, lastLo = -1, st = 0;
      const lagE = b20 ? 20 + K : K;              // newest swing high allowed in the window: confirmed K later (+ 20 for breakout20)
      for (let i = 0; i < n; i++) {
        const jn = i - lagE;                       // swing high entering the window today
        if (jn >= K && isHi[jn]) { while (dq.length > dh && c[dq[dq.length - 1]] <= c[jn]) dq.pop(); dq.push(jn); }
        while (dq.length > dh && dq[dh] < i + 1 - LB) dh++;
        if (!b20 && i - K >= K && isLo[i - K]) lastLo = i - K;
        if (i < LB + K) continue;
        const R = dq.length > dh ? c[dq[dh]] : null;
        if (b20) { o[i] = R != null && c[i] > R && c[i - 20] <= R ? 1 : 0; continue; }
        const S = lastLo >= i + 1 - LB ? c[lastLo] : null;
        if (R != null && c[i] > R) st = 1; else if (S != null && c[i] < S) st = 0;
        o[i] = st;
      }
      return o;
    } })),
  { key: 'near52hi', label: 'Within 10% of the 52-week high', sets: grid([273, 365, 456], [0.85, 0.9, 0.95]).map(([W, th]) => ({ name: `${W}d/${th}`, p: { W, th } })), def: 4,
    sig: (P, { W, th }) => {
      const c = P.c, T = P.t, n = c.length, o = new Array(n).fill(null), dq = new Int32Array(n); let h = 0, t = 0;
      for (let i = 0; i < n; i++) {
        while (t > h && c[dq[t - 1]] <= c[i]) t--;
        dq[t++] = i;
        while (T[dq[h]] <= T[i] - W * DAY) h++;
        if (T[i] - T[0] >= W * DAY) o[i] = c[i] >= th * c[dq[h]] ? 1 : 0;
      }
      return o;
    } },
];
const RSIFF = { key: 'rsiFF', label: 'RSI Full Forecast 26/14/9/50 (ref.)', ref: true,
  sets: grid(...['baseLen', 'rsiLen', 'wmaLen', 'lvl'].map(k => X._RSIF_GRID[k])).map(([b, r, w, l]) => ({ name: `${b}/${r}/${w}/${l}`, p: { baseLen: b, rsiLen: r, wmaLen: w, lvl: l } })),
  sig: (P, p) => { const S = X._rsiForecastSignal(P.c, p); return S.sig.map((x, i) => i < S.first ? null : x); } };
RSIFF.def = RSIFF.sets.findIndex(s => ['baseLen', 'rsiLen', 'wmaLen', 'lvl'].every(k => s.p[k] === X._RSIF_DEF[k]));

// ── simulation + statistics (the dashboard's _rsiF* functions) ───────────────────────────────────────────────────────
function evalSet(P, sig, A, mid, cost, cash, extra) {
  const end = P.c.length - 1, s01 = sig.map(x => x ? 1 : 0), sim = X._rsiFSim(P, s01, A, { cost, cash, lag: 1 });
  const f = X._rsiFStats(P, sim.v, A, A, end, RF, sim.pos), a = X._rsiFStats(P, sim.v, A, A, mid, RF, sim.pos), b = X._rsiFStats(P, sim.v, A, mid, end, RF, sim.pos);
  const o = { cagr: f.cagr, dd: f.maxDD, vol: f.vol, sh: f.sharpe, in: f.inMkt, h1: a.cagr, h2: b.cagr, sh1: a.sharpe, sh2: b.sharpe, trades: sim.trades.length, sw: sim.switches, years: f.years };
  if (extra) o.sim = sim;
  return o;
}
function holdOf(P, A, mid, cost) { return evalSet(P, P.c.map(() => 1), A, mid, cost, 0, true); }
const gt = (x, y) => x != null && y != null && x > y;
const retBoth = (s, H) => gt(s.h1, H.h1) && gt(s.h2, H.h2), shBoth = (s, H) => gt(s.sh1, H.sh1) && gt(s.sh2, H.sh2);

// One rule on one period: every set at both costs, the default's extras, the verdict.
function runRule(rule, P, sigs, A, mid, H, extraDefault) {
  const end = P.c.length - 1, per = COSTS.map(() => []);
  rule.sets.forEach((st, k) => COSTS.forEach((cost, ci) => per[ci].push(evalSet(P, sigs[k], A, mid, cost, 0, k === rule.def))));
  const out = { key: rule.key, label: rule.label, ref: !!rule.ref, defName: rule.sets[rule.def].name, nSets: rule.sets.length, cost: [] };
  COSTS.forEach((cost, ci) => {
    const D = per[ci][rule.def], Hc = H[ci], need = Math.ceil(rule.sets.length * 2 / 3 - 1e-9);
    const mixV = X._rsiFMix(P, A, D.in || 0, cost, 0), mix = X._rsiFStats(P, mixV, A, A, end, RF);
    const nRet = per[ci].filter(s => retBoth(s, Hc)).length, nSh = per[ci].filter(s => shBoth(s, Hc)).length;
    const ret = retBoth(D, Hc) && nRet >= need, risk = shBoth(D, Hc) && nSh >= need && gt(D.sh, mix.sharpe);
    const c = { cost, D: { ...D, sim: undefined }, mix: { cagr: mix.cagr, dd: mix.maxDD, sh: mix.sharpe }, nRet, nSh, need, ret, risk,
                nCagr: per[ci].filter(s => gt(s.cagr, Hc.cagr)).length, nSharpe: per[ci].filter(s => gt(s.sh, Hc.sh)).length,
                medCagr: X._median(per[ci].map(s => s.cagr).filter(Number.isFinite)) };
    if (extraDefault) {
      const ro = X._rsiFRolling(P, D.sim.v, Hc.sim.v, A, 5), yrs = X._rsiFYears(P, D.sim.v, Hc.sim.v, A), full = yrs.filter(y => !y[3]);
      c.roll = { beat: ro.beat, n: ro.n, med: ro.medDiff };
      c.yrs = { beat: full.filter(y => y[1] > y[2]).length, n: full.length };
      // the edge in log terms per calendar year (partial years included) and without its single best year
      const d = yrs.map(y => [y[0], Math.log(1 + y[1]) - Math.log(1 + y[2])]), tot = d.reduce((s, x) => s + x[1], 0), best = d.reduce((p, x) => x[1] > p[1] ? x : p, d[0]);
      const srt = d.map(x => x[1]).sort((p, q) => q - p);
      c.edge = { perYr: tot / D.years, exBest: (tot - best[1]) / D.years, ex2Best: (tot - srt[0] - (srt[1] || 0)) / D.years, bestYear: best[0], bestYearDiff: best[1] };
      c.calYears = yrs.map(y => [y[0], +y[1].toFixed(4), +y[2].toFixed(4), y[3]]);
      if (ci === 0) { const s3 = evalSet(P, sigs[rule.def], A, mid, cost, CASH3); c.cash3 = { cagr: s3.cagr, sh: s3.sh }; }
    }
    out.cost.push(c);
  });
  out.verdict = out.cost.every(c => c.ret) ? 'RETURN EDGE' : out.cost.every(c => c.risk) ? 'RISK EDGE' : 'none';
  out.both = out.cost.every(c => c.ret) && out.cost.every(c => c.risk);
  return out;
}

// ── radar model (monthly, point-in-time, as _assetModelBacktest) → daily wanted position for thresholds 50/60/70 ─────────
function radarScores(raw, P, kind) {
  const t0 = Date.now(), dec = [];
  for (const i of X._amMonthEnds(raw)) { const r = X._amModelAt(raw, i, kind, RF); if (r) dec.push({ pi: idxAt(P.t, raw.t[i]), score: r.score }); }
  const sc = new Array(P.c.length).fill(null); let k = 0, cur = null;
  for (let i = 0; i < P.c.length; i++) { while (k < dec.length && dec[k].pi <= i) cur = dec[k++].score; sc[i] = cur; }
  return { sc, months: dec.length, ms: Date.now() - t0, first: dec.length ? dec[0].pi : -1 };
}

// ── formatting ───────────────────────────────────────────────────────────────────────────────────────────────────────
const pc = (x, d = 1) => x == null || !Number.isFinite(x) ? '—' : (x * 100).toFixed(d);
const f2 = x => x == null || !Number.isFinite(x) ? '—' : x.toFixed(2);
const iso = t => new Date(t).toISOString().slice(0, 10);
const pad = (s, w, left) => { s = String(s); return left ? s.padEnd(w) : s.padStart(w); };
function table(rows, H, title) {
  const head = ['rule (default)', 'CAGR', 'H1', 'H2', 'maxDD', 'vol', 'Sh', 'Sh1', 'Sh2', 'in%', 'trd', 'mixC', 'mixSh', '5y', 'yrs', '@.25%', 'Sh.25', 'cash3', 'ret·sets', 'sh·sets', 'verdict'];
  const W = [44, 6, 6, 6, 6, 6, 5, 5, 5, 4, 4, 6, 5, 7, 6, 6, 5, 6, 9, 9, 14];
  const line = a => a.map((x, i) => pad(x, W[i], i === 0 || i === a.length - 1)).join(' ');
  console.log('\n' + title); console.log(line(head));
  const Hd = H[0];
  console.log(line([`Buy and hold`, pc(Hd.cagr), pc(Hd.h1), pc(Hd.h2), pc(Hd.dd, 0), pc(Hd.vol, 0), f2(Hd.sh), f2(Hd.sh1), f2(Hd.sh2), '100', '0', '', '', '', '', pc(H[1].cagr), f2(H[1].sh), '', '', '', '']));
  for (const r of rows) {
    const a = r.cost[0], b = r.cost[1], D = a.D;
    console.log(line([`${r.label} [${r.defName}]`.slice(0, 44), pc(D.cagr), pc(D.h1), pc(D.h2), pc(D.dd, 0), pc(D.vol, 0), f2(D.sh), f2(D.sh1), f2(D.sh2), pc(D.in, 0), D.trades,
      pc(a.mix.cagr), f2(a.mix.sh), a.roll ? `${a.roll.beat}/${a.roll.n}` : '', a.yrs ? `${a.yrs.beat}/${a.yrs.n}` : '', pc(b.D.cagr), f2(b.D.sh), a.cash3 ? pc(a.cash3.cagr) : '',
      `${a.nRet}|${b.nRet}/${r.nSets}`, `${a.nSh}|${b.nSh}/${r.nSets}`, r.verdict + (r.both ? '+risk' : '')]));
  }
  console.log('  columns: CAGR / halves / maxDD / vol in %, cost 0.05% per side, cash 0%; Sh = (CAGR − 5.5%) ÷ vol; in% = days invested; trd = closed trades;');
  console.log('  mixC / mixSh = same share always invested (monthly rebalanced); 5y = rolling 5-year windows ahead of holding; yrs = full calendar years ahead;');
  console.log('  @.25% / Sh.25 = at 0.25% per side; cash3 = cash earning 3%/yr (0.05%); ret·sets / sh·sets = parameter sets beating hold in BOTH halves on CAGR / Sharpe at 0.05%|0.25%');
}

// ── run ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SERIES = { gold: snap.gold, btc: snap.crypto && snap.crypto.BTC };
const OUT = { generated: new Date().toISOString(), snapshot: snap.generated ? new Date(snap.generated).toISOString() : null, rf: RF, costs: COSTS, assets: {} };
for (const kind of ['gold', 'btc']) {
  if (ARG.asset && ARG.asset !== kind) continue;
  const s = SERIES[kind]; if (!s || !Array.isArray(s.closes)) { console.log(`${kind}: no data`); continue; }
  memo.clear();
  const K0 = X._AM_KIND[kind], raw = X._atNormSeries({ t: s.timestamps, c: s.closes }), P = X._atDespike(raw, K0.despike[0], K0.despike[1]), end = P.c.length - 1;
  console.log(`\n════════ ${K0.label.toUpperCase()} — ${K0.src}\n${raw.t.length} closes ${iso(raw.t[0])} → ${iso(raw.t[raw.t.length - 1])}, ${raw.t.length - P.t.length} despiked`);
  // signals of every set
  const allRules = [...RULES, RSIFF], sigs = new Map();
  for (const r of allRules) sigs.set(r.key, r.sets.map(st => r.sig(P, st.p)));
  const firstDef = a => a.findIndex(x => x != null);
  let A = 0;
  for (const r of allRules) for (const a of sigs.get(r.key)) { const f = firstDef(a); if (f < 0) throw new Error(`${r.key}: no signal`); A = Math.max(A, f + 1); }
  // parity: the default cloud rule ≡ the Strategy card's _cloudOf on every day it has a reading
  { const cl = sigs.get('cloud')[1]; let n = 0, bad = 0; for (let i = 78; i <= end; i++) { const r = X._cloudOf(P.c.slice(0, i + 1)); if (r.above == null) continue; n++; if ((r.above ? 1 : 0) !== cl[i]) bad++; }
    console.log(`parity: default cloud rule vs the dashboard's _cloudOf — ${n} days, ${bad} differ`); if (bad) process.exitCode = 1; }
  // parity: the 200-day rule ≡ the dashboard's _trend200Of (Strategy card / radar / screener definition)
  { const sm = sigs.get('sma')[1]; let n = 0, bad = 0; for (let i = 199; i <= end; i++) { const r = X._trend200Of(P.c.slice(i - 199, i + 1)); n++; if ((r.above ? 1 : 0) !== sm[i]) bad++; }
    console.log(`parity: 200-day rule vs the dashboard's _trend200Of — ${n} days, ${bad} differ`); if (bad) process.exitCode = 1; }
  if (process.env.ASSET_TOOLS_DUMP) writeFileSync(`${process.env.ASSET_TOOLS_DUMP}.${kind}.json`, JSON.stringify({ t: P.t, c: P.c, sigs: Object.fromEntries(allRules.map(r => [r.key, sigs.get(r.key)])) }));
  const mid = A + Math.floor((end - A) / 2);
  const dec20 = X._amDeclines(P.c.slice(A), 0.2), dec50 = X._amDeclines(P.c.slice(A), 0.5);
  const H = COSTS.map(c => holdOf(P, A, mid, c));
  console.log(`TEST PERIOD ${iso(P.t[A])} → ${iso(P.t[end])} (${((P.t[end] - P.t[A]) / YR).toFixed(1)} yrs, ${end - A} days); halves split ${iso(P.t[mid])}; falls of 20%+ ${dec20.n}, of 50%+ ${dec50.n} (worst ${pc(dec50.worst, 0)}%) — the independent tests`);
  const res = allRules.map(r => runRule(r, P, sigs.get(r.key), A, mid, H, true));
  table(res, H, `${K0.label}: every rule's default set vs buy-and-hold (main period)`);
  const asset = { label: K0.label, src: K0.src, from: iso(P.t[A]), to: iso(P.t[end]), split: iso(P.t[mid]), years: (P.t[end] - P.t[A]) / YR, declines20: dec20.n, declines50: dec50.n, worst: dec50.worst,
                  hold: H.map(h => ({ ...h, sim: undefined })), rules: res };
  // cross-checks with the dashboard's own backtests (their own periods)
  const rf0 = X._rsiForecastBacktest({ t: s.timestamps, c: s.closes }, kind);
  if (rf0) console.log(`cross-check _rsiForecastBacktest (${rf0.from} → ${rf0.to}): RSI FF ${pc(rf0.rows.pine.cagr)}%/yr Sharpe ${f2(rf0.rows.pine.sharpe)} vs hold ${pc(rf0.rows.hold.cagr)}% / ${f2(rf0.rows.hold.sharpe)} — dashboard verdict '${rf0.verdict.tone}'`);
  asset.rsiForecastCheck = rf0 ? { from: rf0.from, cagr: rf0.rows.pine.cagr, hold: rf0.rows.hold.cagr, sh: rf0.rows.pine.sharpe, holdSh: rf0.rows.hold.sharpe, tone: rf0.verdict.tone } : null;
  // radar model period (era check)
  if (!ARG['no-radar']) {
    const am = X._assetModelBacktest({ t: s.timestamps, c: s.closes }, kind);
    if (am) console.log(`cross-check _assetModelBacktest (${am.from} → ${am.to}, monthly): timing ${pc(am.strategies.timing.cagr)}%/yr vs hold ${pc(am.strategies.hold.cagr)}% — '${am.verdict.tone}'`);
    const rd = radarScores(raw, P, kind);
    console.log(`radar model: ${rd.months} month-end scores (${(rd.ms / 1000).toFixed(1)} s)`);
    const RADAR = { key: 'radar', label: `Radar ${kind === 'gold' ? 'gold' : 'bitcoin'} model ≥ 60 (ref.)`, ref: true, def: 1,
      sets: [50, 60, 70].map(th => ({ name: `≥${th}`, p: { th } })), sig: (_, { th }) => rd.sc.map(x => x == null ? null : x >= th ? 1 : 0) };
    sigs.set('radar', RADAR.sets.map(st => RADAR.sig(P, st.p)));
    const A2 = Math.max(A, rd.first + 1), mid2 = A2 + Math.floor((end - A2) / 2), H2 = COSTS.map(c => holdOf(P, A2, mid2, c));
    console.log(`\nERA CHECK — radar period ${iso(P.t[A2])} → ${iso(P.t[end])} (${((P.t[end] - P.t[A2]) / YR).toFixed(1)} yrs); halves split ${iso(P.t[mid2])}`);
    const res2 = [...allRules, RADAR].map(r => runRule(r, P, sigs.get(r.key), A2, mid2, H2, true));
    table(res2, H2, `${K0.label}: era check on the radar model's period (not part of the verdict)`);
    asset.era = { from: iso(P.t[A2]), split: iso(P.t[mid2]), hold: H2.map(h => ({ ...h, sim: undefined })), rules: res2,
                  assetModelCheck: am ? { from: am.from, timing: am.strategies.timing.cagr, hold: am.strategies.hold.cagr, tone: am.verdict.tone } : null };
  }
  // weak spots of every pass (main period)
  const passes = res.filter(r => r.verdict !== 'none');
  console.log(`\n${K0.label}: ${res.filter(r => !r.ref).length} rules tested, ${passes.filter(r => !r.ref).length} pass${passes.some(r => r.ref) ? ` (+ references: ${passes.filter(r => r.ref).map(r => r.key).join(', ')})` : ''}`);
  for (const r of passes) {
    const a = r.cost[0], b = r.cost[1], e = asset.era && asset.era.rules.find(x => x.key === r.key);
    console.log(` • ${r.label} [${r.defName}] → ${r.verdict}${r.both ? ' (+ risk edge)' : ''}`);
    console.log(`   0.05%: CAGR ${pc(a.D.cagr)} vs hold ${pc(H[0].cagr)} (halves ${pc(a.D.h1)}/${pc(a.D.h2)} vs ${pc(H[0].h1)}/${pc(H[0].h2)}), Sharpe ${f2(a.D.sh)} vs ${f2(H[0].sh)} (halves ${f2(a.D.sh1)}/${f2(a.D.sh2)} vs ${f2(H[0].sh1)}/${f2(H[0].sh2)}); mix ${pc(a.mix.cagr)} Sharpe ${f2(a.mix.sh)}; worst fall ${pc(a.D.dd, 0)} vs ${pc(H[0].dd, 0)}`);
    console.log(`   0.25%: CAGR ${pc(b.D.cagr)} vs ${pc(H[1].cagr)}, Sharpe ${f2(b.D.sh)} vs ${f2(H[1].sh)}; sets beating hold in both halves: return ${a.nRet}|${b.nRet}, Sharpe ${a.nSh}|${b.nSh} of ${r.nSets} (need ${a.need})`);
    console.log(`   rolling 5y ahead ${a.roll.beat}/${a.roll.n} · full years ahead ${a.yrs.beat}/${a.yrs.n} · edge ${pc(a.edge.perYr)} log-pts/yr, without its best year (${a.edge.bestYear}, ${pc(a.edge.bestYearDiff)}) ${pc(a.edge.exBest)} · cash 3%: ${pc(a.cash3.cagr)}`);
    console.log(`   without its 2 best years ${pc(a.edge.ex2Best)} log-pts/yr · calendar years (rule/hold %, p = part year): ${a.calYears.map(y => `${y[0]} ${pc(y[1], 0)}/${pc(y[2], 0)}${y[3] ? 'p' : ''}`).join(' · ')}`);
    { const sg = sigs.get(r.key)[allRules.find(x => x.key === r.key).def]; let k = end; while (k > A && sg[k - 1] === sg[end]) k--;
      r.now = { pos: sg[end], since: iso(P.t[k]) };
      console.log(`   today (${iso(P.t[end])} close): ${sg[end] ? 'IN' : 'OUT (cash)'} — signal unchanged since ${iso(P.t[k])}`); }
    if (e) console.log(`   era check (${asset.era.from} →): ${e.verdict}${e.both ? '+risk' : ''} — CAGR ${pc(e.cost[0].D.cagr)} vs ${pc(asset.era.hold[0].cagr)}, Sharpe ${f2(e.cost[0].D.sh)} vs ${f2(asset.era.hold[0].sh)}, halves ${pc(e.cost[0].D.h1)}/${pc(e.cost[0].D.h2)} vs ${pc(asset.era.hold[0].h1)}/${pc(asset.era.hold[0].h2)}`);
  }
  for (const r of res) for (const c of r.cost) delete c.D.sim;
  if (asset.era) for (const r of asset.era.rules) for (const c of r.cost) delete c.D.sim;
  OUT.assets[kind] = asset;
}
if (ARG.out) { writeFileSync(ARG.out, JSON.stringify(OUT, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(5) : v)); console.log(`\nwrote ${ARG.out}`); }
