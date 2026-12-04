#!/usr/bin/env node
// Unit tests for the owner's RSI Full Forecast strategy (GitHub issue #2) as implemented in
// TASI_Dashboard.html (_rsiForecastSignal, _rsiForecastBacktest and helpers): Kijun / RSI (Pine
// ta.rma seeding) / WMA values vs hand-computed numbers and vs an independent bar-by-bar port of the
// Pine script, cross detection, next-day execution, costs, cash, halves, grid, verdict rules.
// The REAL functions are extracted by name (brace-matched) and run in an isolated vm context.
// Run: node tests/rsi_forecast.test.mjs — also imported by tests/run_tests.mjs (same CI step).
// Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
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
for (const re of [/^const _AT_YR = [^;\n]+;/m, /^const _AM_COST = [^;\n]+;/m, /^const _AM_KIND = \{[\s\S]*?\n\};/m,
                  /^const _RSIF_DEF = [^;\n]+;/m, /^const _RSIF_GRID = [^;\n]+;/m, /^const _RSIF_COST = [^;\n]+;/m, /^const _RSIF_GRID_COLS = [^;\n]+;/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0], ctx);
}
vm.runInContext('var SAUDI_RF = 0.055;', ctx);
for (const fn of ['_atNormSeries', '_atDespike', '_median', '_amDeclines',
                  '_rsiFKijun', '_rsiFRsi', '_rsiFWma', '_rsiFCross', '_rsiForecastSignal', '_rsiFSim', '_rsiFStats', '_rsiFTradeStats',
                  '_rsiFMix', '_rsiFRolling', '_rsiFYears', '_rsiFGrid', '_rsiFNow', '_rsiForecastBacktest', '_rsiForecastVerdict', '_rsiFNowText', '_rsiFRow']) {
  vm.runInContext(extractFunction(fn), ctx);
}
const { _rsiFKijun, _rsiFRsi, _rsiFWma, _rsiFCross, _rsiForecastSignal, _rsiFSim, _rsiFStats, _rsiFTradeStats, _rsiFMix, _rsiFRolling, _rsiFYears,
        _rsiFNow, _rsiForecastBacktest, _rsiForecastVerdict, _rsiFNowText, _rsiFRow } = ctx;

let passed = 0, failed = 0;
const close = (a, b) => (a == null && b == null) || (Number.isFinite(a) && Number.isFinite(b) && (Math.abs(a - b) < 1e-9 || Math.abs(a - b) / Math.max(Math.abs(b), 1e-12) < 1e-9));
function eq(actual, expected, label) {
  const ok = typeof expected === 'number' && typeof actual === 'number' ? close(actual, expected)
    : Array.isArray(expected) && Array.isArray(actual) && expected.every(x => x == null || typeof x === 'number') ? expected.length === actual.length && expected.every((x, i) => close(actual[i], x))
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const DAY = 864e5, YR = 365.25 * DAY;
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Random walk with drift and regime changes (weekdays only when `weekdays`), from 2000-01-03.
const walk = (n, seed, weekdays, drift, vol) => {
  const r = rng(seed), t = [], c = []; let x = Date.parse('2000-01-03T12:00:00Z'), p = 100;
  while (c.length < n) {
    if (!(weekdays && [0, 6].includes(new Date(x).getUTCDay()))) { const reg = Math.sin(c.length / 180); p *= Math.exp((drift + 0.0015 * reg) + vol * (r() - 0.5) * 2); t.push(x); c.push(p); }
    x += DAY;
  }
  return { t, c };
};

// ════════ Independent bar-by-bar port of the Pine script (na semantics, ta.highest/lowest with
// high = low = close, pine_rma with the ta.sma seed, pine_wma, ta.crossover / ta.crossunder,
// strategy.entry / strategy.close) ════════
function pineRef(c, L, R, W, lvl) {
  const n = c.length, base = [], gain = [], loss = [], ag = [], al = [], rsi = [], wma = [], pos = [];
  const sma = (src, i, len) => { if (i < len - 1) return null; const w = src.slice(i - len + 1, i + 1); return w.every(x => x != null) ? w.reduce((a, b) => a + b, 0) / len : null; };
  const rma = (src, out, i) => { const prev = i > 0 ? out[i - 1] : null; return prev == null ? sma(src, i, R) : (1 / R) * src[i] + (1 - 1 / R) * prev; };
  for (let i = 0; i < n; i++) {
    base[i] = i >= L - 1 ? (Math.max(...c.slice(i - L + 1, i + 1)) + Math.min(...c.slice(i - L + 1, i + 1))) / 2 : null;
    const d = i > 0 && base[i] != null && base[i - 1] != null ? base[i] - base[i - 1] : null;
    gain[i] = d == null ? null : Math.max(d, 0); loss[i] = d == null ? null : Math.max(-d, 0);
    ag[i] = rma(gain, ag, i); al[i] = rma(loss, al, i);
    rsi[i] = al[i] == null ? null : al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i]);
    if (i >= W - 1 && rsi.slice(i - W + 1, i + 1).every(x => x != null)) { let norm = 0, sum = 0; for (let k = 0; k < W; k++) { const wt = (W - k) * W; norm += wt; sum += rsi[i - k] * wt; } wma[i] = sum / norm; } else wma[i] = null;
    const ok = i > 0 && wma[i] != null && wma[i - 1] != null;
    const up = ok && wma[i] > lvl && wma[i - 1] <= lvl, dn = ok && wma[i] < lvl && wma[i - 1] >= lvl;
    pos[i] = up ? 1 : dn ? 0 : (i ? pos[i - 1] : 0);
  }
  return { base, rsi, wma, pos };
}
// Reference account: position held into day j = the signal of day j − 2 traded at day j − 1's close.
function simRef(P, pos, A, cost, cash) {
  const out = []; let val = 1, held = pos[A - 1] || 0;
  if (held) val *= 1 - cost;
  out.push(val);
  for (let j = A + 1; j < P.c.length; j++) {
    val *= held ? P.c[j] / P.c[j - 1] : Math.pow(1 + cash, (P.t[j] - P.t[j - 1]) / YR);
    const nx = pos[j - 1] || 0;
    if (nx !== held) { val *= 1 - cost; held = nx; }
    out.push(val);
  }
  return out;
}

// ════════ Kijun / RSI / WMA — hand-computed ════════
{
  eq(_rsiFKijun([1, 3, 2, 5, 4], 3), [null, null, 2, 3.5, 3.5], 'Kijun(3) on closes = (highest + lowest of the last 3) ÷ 2, null while warming up');
  // RSI(3) of x: changes +1 −0.5 +1.5 −1 0 +2 → seed (1 + 0 + 1.5)/3 = 5/6, 0.5/3 = 1/6 → RSI 83.33;
  // then Wilder: 5/9 & 4/9 → 55.56; 10/27 & 8/27 → 55.56; 74/81 & 16/81 → 82.22
  const r = _rsiFRsi([10, 11, 10.5, 12, 11, 11, 13], 3);
  eq(r, [null, null, null, 100 - 100 / 6, 100 - 100 / 2.25, 100 - 100 / 2.25, 100 - 100 / (1 + 74 / 16)], 'RSI(3): Pine ta.rma seeded with the simple mean of the first 3 gains / losses, then α = 1/3');
  eq(_rsiFRsi([null, null, 10, 11, 10.5, 12, 11], 3).slice(0, 5), [null, null, null, null, null], 'RSI: leading nulls (Kijun warm-up) skipped — the first change needs two values');
  eq(_rsiFRsi([null, null, 10, 11, 10.5, 12, 11], 3)[5], 100 - 100 / 6, 'RSI: seed counts the first 3 changes after the warm-up');
  eq(_rsiFRsi([1, 2, 3, 4], 2), [null, null, 100, 100], 'RSI: average loss 0 → 100 (as the Pine script)');
  eq(_rsiFRsi([4, 4, 4, 4], 2), [null, null, 100, 100], 'RSI: flat line (gain 0, loss 0) → 100 — the Pine script\'s avgLoss == 0 rule');
  eq(_rsiFWma([null, 1, 2, 3, 6], 3), [null, null, null, 14 / 6, 26 / 6], 'WMA(3) = (1·oldest + 2·middle + 3·newest) ÷ 6; null until 3 values');
}

// ════════ the full chain = an independent port of the Pine script (5 parameter sets, 2 series) ════════
{
  const g = walk(900, 7, true, 0.0003, 0.012), b = walk(700, 11, false, 0.001, 0.035);
  let maxD = 0, sigSame = true, n = 0;
  for (const [s, L, R, W, lvl] of [[g, 26, 14, 9, 50], [g, 20, 10, 5, 45], [g, 34, 21, 14, 55], [b, 26, 14, 9, 50], [b, 34, 10, 9, 45]]) {
    const ref = pineRef(s.c, L, R, W, lvl), got = _rsiForecastSignal(s.c, { baseLen: L, rsiLen: R, wmaLen: W, lvl });
    for (const k of ['base', 'rsi', 'wma']) for (let i = 0; i < s.c.length; i++) {
      const a = got[k][i], e = ref[k][i];
      if ((a == null) !== (e == null)) { maxD = Infinity; console.error(`  ${k}[${i}] null mismatch`, a, e); break; }
      if (a != null) { maxD = Math.max(maxD, Math.abs(a - e)); n++; }
    }
    if (got.sig.some((x, i) => x !== ref.pos[i])) sigSame = false;
    eq(got.first, L + R + W - 2, `first WMA-RSI at index baseLen + rsiLen + wmaLen − 2 (${L}/${R}/${W})`);
  }
  eq(maxD < 1e-9, true, `Kijun / RSI / WMA equal the bar-by-bar Pine port (${n} values, max diff ${maxD.toExponential(1)})`);
  eq(sigSame, true, 'in/out state equals the Pine strategy (entry on ta.crossover, close on ta.crossunder, flat until the first cross)');
  const s = _rsiForecastSignal(g.c), ups = s.cross.filter(x => x === 1).length, dns = s.cross.filter(x => x === -1).length;
  eq(ups > 3 && Math.abs(ups - dns) <= 1, true, `crosses alternate on a random walk (${ups} up, ${dns} down)`);
  eq(JSON.stringify(s.params), JSON.stringify({ baseLen: 26, rsiLen: 14, wmaLen: 9, lvl: 50 }), 'defaults = the Pine script\'s inputs 26 / 14 / 9 / 50');
  // no look-ahead: rewriting the future leaves every earlier value unchanged
  const k = 500, g2 = g.c.map((x, i) => i > k ? x * (1.5 + Math.sin(i)) : x), s2 = _rsiForecastSignal(g2);
  eq(['base', 'rsi', 'wma', 'sig', 'cross'].every(f => JSON.stringify(s2[f].slice(0, k + 1)) === JSON.stringify(s[f].slice(0, k + 1))), true, 'indicator and signal up to day t use prices up to day t only');
}

// ════════ cross detection (ta.crossover: now > lvl & previous ≤ lvl; ta.crossunder: now < lvl & previous ≥ lvl) ════════
{
  const x = _rsiFCross([null, 49, 51, 50, 51, 49, 50, 49, 52], 50);
  eq(x.cross, [0, 0, 1, 0, 1, -1, 0, -1, 1], 'crosses: touching the level is not a cross; leaving it again is (50 → 51 up, 50 → 49 down)');
  eq(x.sig, [0, 0, 1, 1, 1, 0, 0, 0, 1], 'in/out state follows the last cross');
  eq(_rsiFCross([60, 61, 62, 58], 50).sig, [0, 0, 0, 0], 'already above the level from the start → flat until a real cross (as the Pine strategy)');
  eq(_rsiFCross([null, 40, 55], 45).cross, [0, 0, 1], 'other levels (45)');
}

// ════════ next-day execution, costs, trades, cash ════════
{
  const P = { t: [0, 1, 2, 3, 4, 5, 6].map(d => d * DAY), c: [100, 100, 110, 121, 110, 99, 99] };
  const s = _rsiFSim(P, [0, 1, 1, 0, 0, 0, 0], 0, { cost: 0.01 });
  eq(s.v, [1, 1, 0.99, 0.99 * 1.1, 0.99 * 0.99, 0.99 * 0.99, 0.99 * 0.99], 'signal on day 1\'s close → bought at day 2\'s close (the 100 → 110 jump is NOT earned), sold at day 4\'s close; 1% per side');
  eq(s.pos, [0, 0, 1, 1, 0, 0, 0], 'position after each close');
  eq([s.trades.length, s.switches, s.trades[0].i, s.trades[0].j], [1, 2, 2, 4], 'one closed trade (entry day 2, exit day 4), two switches');
  eq(s.trades[0].ret, 110 / 110 * 0.99 * 0.99 - 1, 'trade return after both costs');
  eq(s.open, null, 'no open trade at the end');
  const lag0 = _rsiFSim(P, [0, 1, 1, 0, 0, 0, 0], 0, { cost: 0, lag: 0 });
  eq(lag0.v[2], 1.1, 'lag 0 (tests only) would trade on the signal day\'s own close');
  const op = _rsiFSim(P, [1, 1, 1, 1, 1, 1, 1], 1, { cost: 0.01 });
  eq([op.v[0], op.open && op.open.i, op.open && op.open.ret], [0.99, 1, 99 / 100 * 0.99 - 1], 'account starting on day A takes the position held then (buy cost paid); open trade reported');
  const cs = _rsiFSim({ t: [0, YR / 2, YR], c: [100, 50, 25] }, [0, 0, 0], 1, { cost: 0.01, cash: 0.03 });
  eq(cs.v[cs.v.length - 1], Math.pow(1.03, 0.5), 'in cash: 3%/yr accrues by calendar time, price ignored, no cost');
  // equals the reference account on a long random series, both cost levels and cash 0 / 3%
  const g = walk(1500, 3, true, 0.0002, 0.01), S = _rsiForecastSignal(g.c), A = 70;
  let worst = 0;
  for (const [cost, cash] of [[0.0005, 0], [0.0025, 0], [0.0005, 0.03]]) {
    const got = _rsiFSim(g, S.sig, A, { cost, cash }).v, ref = simRef(g, S.sig, A, cost, cash);
    for (let i = 0; i < ref.length; i++) worst = Math.max(worst, Math.abs(got[i] / ref[i] - 1));
  }
  eq(worst < 1e-12, true, 'daily values = an independent reference account (3 cost / cash settings)');
  const hi = _rsiFSim(g, S.sig, A, { cost: 0.0025 }), lo = _rsiFSim(g, S.sig, A, { cost: 0.0005 });
  eq(hi.v[hi.v.length - 1] / lo.v[lo.v.length - 1], Math.pow(0.9975 / 0.9995, lo.switches), 'cost gap = (1 − 0.25%) ÷ (1 − 0.05%) per switch, exactly');
}

// ════════ stats, trade stats, same-exposure mix, rolling windows, calendar years ════════
{
  const P = { t: [0, 1, 2, 3, 4].map(d => d * YR / 4), c: [1, 1, 1, 1, 1] };
  const v = [1, 1.2, 0.9, 1.08, 1.21];
  const st = _rsiFStats(P, v, 0, 0, 4, 0.05, [1, 1, 0, 1, 1]);
  eq([st.cagr, st.cum, st.maxDD, st.years], [0.21, 0.21, 0.25, 1], 'stats: CAGR over calendar time, max drawdown from the daily values');
  const r = [0.2, -0.25, 0.2, 121 / 108 - 1], m = r.reduce((a, b) => a + b) / 4, sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / 3);
  eq(st.vol, sd * Math.sqrt(4), 'stats: volatility = st. dev. of daily returns × √(observations per year)');
  eq(st.sharpe, (0.21 - 0.05) / (sd * 2), 'stats: Sharpe = (CAGR − rf) ÷ volatility');
  eq(st.mar, 0.21 / 0.25, 'stats: MAR = CAGR ÷ max drawdown');
  eq(st.inMkt, 0.75, 'stats: share of days in the market (position held into each day)');
  const h2 = _rsiFStats(P, v, 0, 2, 4, 0.05);
  eq(h2.cum, 1.21 / 0.9 - 1, 'stats: a later sub-period starts from the value on its first day (second half inherits the position)');
  eq(_rsiFStats(P, [0.99, 1, 1, 1, 1], 0, 0, 4, 0).maxDD, 0.01, 'stats: the first buy cost counts in the drawdown (start value 1)');
  const ts = _rsiFTradeStats({ t: [0, 10, 20, 30, 40].map(d => d * DAY) }, { trades: [{ i: 0, j: 1, ret: 0.1 }, { i: 2, j: 3, ret: -0.05 }, { i: 3, j: 4, ret: 0.3 }], switches: 6 }, 2);
  eq([ts.trades, ts.wins, ts.winRate, ts.avgGain, ts.avgLoss, ts.avgDays, ts.perYear, ts.best, ts.worst], [3, 2, 2 / 3, 0.2, -0.05, 10, 1.5, 0.3, -0.05], 'trade stats: win rate, average gain / loss, days held, trades per year');
  const g = walk(800, 5, true, 0.0003, 0.01);
  const hold = _rsiFSim(g, g.c.map(() => 1), 30, { cost: 0.0005 }).v, mix1 = _rsiFMix(g, 30, 1, 0.0005, 0);
  eq(mix1.every((x, i) => Math.abs(x / hold[i] - 1) < 1e-12), true, 'mix: 100% always in = buy and hold');
  const mix0 = _rsiFMix(g, 30, 0, 0.0005, 0.03);
  eq(mix0[mix0.length - 1], Math.pow(1.03, (g.t[g.t.length - 1] - g.t[30]) / YR), 'mix: 0% in = cash at 3%/yr');
  const mixH = _rsiFMix({ t: [[0, 10], [0, 11], [0, 31], [1, 5]].map(([m, d]) => Date.UTC(2020, m, d)), c: [100, 200, 200, 200] }, 0, 0.5, 0.01, 0);
  eq(mixH[1], 0.995 * 1.5, 'mix: half in (first buy 0.5 × 1%), the asset doubles → value × 1.5, no rebalance mid-month');
  eq(mixH[2], 0.995 * 1.5 * (1 - 0.01 * (2 / 3 - 0.5)), 'mix: month-end rebalance back to 50% pays the cost on the traded part');
  eq(mixH[3], mixH[2], 'mix: flat price after the rebalance → value unchanged');
  // rolling: monthly starts, 1-year windows
  const t = [], vS = [], vH = []; let d = Date.UTC(2010, 0, 31);
  for (let i = 0; i < 36; i++) { t.push(d); vS.push(Math.pow(1.02, i)); vH.push(i < 18 ? Math.pow(1.03, i) : Math.pow(1.03, 18) * Math.pow(1.005, i - 18)); d = Date.UTC(2010, i + 1, 28); }
  const ro = _rsiFRolling({ t, c: t.map(() => 1) }, vS, vH, 0, 1);
  const exp = []; for (let a = 0; a < 35; a++) { const b = t.findIndex(x => x >= t[a] + YR); if (b < 0) break; exp.push(vS[b] / vS[a] > vH[b] / vH[a]); }
  eq([ro.n, ro.beat], [exp.length, exp.filter(Boolean).length], 'rolling windows: one per month-end start, beat = strategy grew more than holding');
  eq(ro.nInd, Math.floor((exp.length - 1) / 12) + 1, 'rolling windows: non-overlapping count');
  const y = _rsiFYears({ t: [Date.UTC(2019, 11, 20), Date.UTC(2019, 11, 31), Date.UTC(2020, 5, 30), Date.UTC(2020, 11, 31), Date.UTC(2021, 2, 1)], c: [1, 1, 1, 1, 1] }, [1, 1.1, 1.2, 1.32, 1.188], [1, 1, 1.5, 1.5, 3], 0);
  eq(y.map(x => x[0]), [2019, 2020, 2021], 'calendar years: one row per year');
  eq([y[1][1], y[1][2], y[2][1], y[2][2]], [0.2, 0.5, -0.1, 1], 'calendar years: from the last close of the year before');
  eq(y.map(x => x[3]), [1, 0, 1], 'calendar years: the first (started in December) and the running year are partial');
}

// ════════ backtest: test period, halves, grid consistency, today ════════
{
  const g = walk(2600, 21, true, 0.00025, 0.011);
  const r = _rsiForecastBacktest(g, 'gold', { rf: 0.055 });
  const A = 34 + 21 + 14 - 2 + 1, iso = x => new Date(x).toISOString().slice(0, 10);
  eq([r.from, r.to, r.days], [iso(g.t[A]), iso(g.t[g.t.length - 1]), g.t.length - 1 - A], 'test starts on the first day EVERY grid set has a signal (+1 day to trade)');
  eq(r.grid.rows.length, 81, 'grid: 3 × 3 × 3 × 3 = 81 parameter sets');
  eq(r.grid.cols.length, r.grid.rows[0].length, 'grid rows are arrays in the order of grid.cols');
  const G = r.grid.rows.map(x => _rsiFRow(r.grid, x)), def = G.find(x => x.b === 26 && x.r === 14 && x.w === 9 && x.l === 50);
  eq([def.cagr, def.dd, def.sh, def.cagr2], [r.rows.pine.cagr, r.rows.pine.maxDD, r.rows.pine.sharpe, r.rows.cost2.cagr], 'grid row 26/14/9/50 = the main result (same days, both costs)');
  eq(r.grid.count.cagr, G.filter(x => x.cagr > r.rows.hold.cagr).length, 'grid: count of sets beating buy-and-hold on CAGR');
  eq(r.grid.count.sharpe, G.filter(x => x.sh > r.rows.hold.sharpe).length, 'grid: count beating on Sharpe');
  eq(r.grid.rank.cagr, 1 + G.filter(x => x.cagr > def.cagr).length, 'grid: rank of the chosen set (1 = best)');
  eq(r.halves[0].days + r.halves[1].days, r.days, 'halves split the trading days');
  eq(Math.abs(r.halves[0].days - r.halves[1].days) <= 1, true, 'halves: equal number of days (±1)');
  const y1 = (Date.parse(r.halves[0].to) - Date.parse(r.halves[0].from)) / YR, y2 = (Date.parse(r.halves[1].to) - Date.parse(r.halves[1].from)) / YR;
  const prod = Math.pow(1 + r.rows.pine.halves[0].cagr, y1) * Math.pow(1 + r.rows.pine.halves[1].cagr, y2);
  eq(Math.abs(prod / (1 + r.rows.pine.cum) - 1) < 2e-3, true, 'halves compound to the full-period return (second half inherits the position, costs on the day they occur)');
  const H = r.rows.hold, i0 = A, i1 = g.t.length - 1;
  eq(Math.abs(H.cum - (g.c[i1] / g.c[i0] * (1 - 0.0005) - 1)) < 1e-4, true, 'buy and hold = last ÷ first price, one 0.05% buy');
  eq([H.inMkt, r.rows.pine.inMkt > 0 && r.rows.pine.inMkt < 1], [1, true], 'time in market: hold 100%, strategy in between');
  eq(r.rows.mix.w, r.rows.pine.inMkt, 'same-exposure line holds the strategy\'s share of days in the market');
  eq(r.rows.cost2.cagr < r.rows.pine.cagr && r.rows.pineCash3.cagr > r.rows.pine.cagr, true, 'higher cost → lower return; cash at 3% → higher');
  eq(r.rows.pine.trades === r.rows.cost2.trades && r.rows.pine.trades > 5, true, `trade count does not depend on costs (${r.rows.pine.trades})`);
  eq(r.curve.dates.length === r.curve.s.length && r.curve.s.length === r.curve.h.length && r.curve.dates[0] === r.from && r.curve.dates[r.curve.dates.length - 1] === r.to, true, 'curve: month-end samples from the first to the last test day');
  eq(r.curve.s[r.curve.s.length - 1], Math.round((1 + r.rows.pine.cum) * 1e4) / 1e4, 'curve ends at the strategy\'s final value');
  const S = _rsiForecastSignal(g.c);
  let k = -1; for (let j = g.c.length - 1; j >= 0; j--) if (S.cross[j]) { k = j; break; }
  eq([r.now.crossDate, r.now.pos, r.now.wma], [iso(g.t[k]), S.sig[g.c.length - 1], Math.round(S.wma[g.c.length - 1] * 100) / 100], 'today: last cross, position and WMA-RSI on the latest close');
  eq(['good', 'risk', 'mixed', 'none'].includes(r.verdict.tone) && r.verdict.lines.length >= 6, true, 'verdict + supporting lines');
  const ng = _rsiForecastBacktest(g, 'gold', { grid: false });
  eq([ng.grid, ng.from], [null, iso(g.t[26 + 14 + 9 - 2 + 1])], 'grid: false → no grid, the test starts when the chosen set has a signal');
  eq(_rsiForecastBacktest({ t: g.t.slice(0, 200), c: g.c.slice(0, 200) }, 'gold'), null, 'too short a history → null');
  eq(_rsiForecastBacktest(g, 'nope'), null, 'unknown asset → null');
  const b = walk(1600, 9, false, 0.0012, 0.035), rb = _rsiForecastBacktest(b, 'btc');
  eq(rb.kind === 'btc' && rb.label === 'Bitcoin' && rb.cycles.threshold === 0.5, true, 'bitcoin: own label and 50% decline threshold');
}

// ════════ _rsiFNow / _rsiFNowText ════════
{
  const P = { t: [0, 1, 2, 3].map(d => Date.UTC(2026, 10, 1) + d * DAY), c: [1, 2, 3, 4] };
  const S = { params: { lvl: 50 }, wma: [null, 40, 55, 60], rsi: [null, 45, 60, 70], base: [1, 2, 3, 4], sig: [0, 0, 1, 1], cross: [0, 0, 1, 0] };
  const n = _rsiFNow(P, S, 1);
  eq([n.pos, n.crossDate, n.execDate, n.pending, n.wma], [1, '2026-11-03', '2026-11-04', false, 60], 'today: in the market since the day after the cross');
  eq(_rsiFNowText(n), 'WMA-RSI 60.0 → in the market since 2026-11-04 (crossed above 50 on 2026-11-03)', 'today text: in the market since');
  const n2 = _rsiFNow(P, { ...S, wma: [null, 60, 55, 45], sig: [0, 1, 1, 0], cross: [0, 0, 0, -1] }, 1);
  eq([n2.pending, _rsiFNowText(n2)], [true, 'WMA-RSI 45.0 → SELL at the next close (crossed below 50 on 2026-11-04)'], 'today: a cross on the latest close is traded at the next close');
  eq(_rsiFNowText({ ..._rsiFNow(P, { ...S, sig: [0, 0, 0, 0], cross: [0, 0, 0, 0] }, 1) }), 'WMA-RSI 60.0 → in cash (no cross of 50 yet)', 'today: no cross yet');
}

// ════════ verdict rules ════════
{
  const half = (a, b) => [{ cagr: a, sharpe: b }, { cagr: a, sharpe: b }];
  const mk = (pine, hold, mix, count, extra) => ({ kind: 'gold', years: 26, params: { baseLen: 26, rsiLen: 14, wmaLen: 9, lvl: 50 },
    halves: [{ from: '2000-12-11', to: '2013-12-16' }, { from: '2013-12-16', to: '2026-12-04' }], cycles: { declines: 5, threshold: 0.2 },
    rows: { pine: { inMkt: 0.6, trades: 50, perYear: 2, avgDays: 90, winRate: 0.4, avgGain: 0.1, avgLoss: -0.03, ...pine }, hold, mix: { w: 0.6, ...mix }, cost2: { cagr: 0.05 }, pineCash3: { cagr: 0.07 } },
    rolling: { years: 5, n: 100, beat: 40, nInd: 5, medDiff: -0.01 }, yearsBeat: 10, yearsFull: 25,
    grid: { n: 81, values: { baseLen: [20, 26, 34], rsiLen: [10, 14, 21], wmaLen: [5, 9, 14], lvl: [45, 50, 55] }, count: { cagr: 0, sharpe: 0, halves: 0, cagr2: 0, ...count }, rank: { cagr: 30 }, median: { cagr: 0.06 } }, ...extra });
  const H = { cagr: 0.10, maxDD: 0.44, sharpe: 0.28, halves: half(0.10, 0.28) };
  const v1 = _rsiForecastVerdict(mk({ cagr: 0.13, maxDD: 0.3, sharpe: 0.5, halves: half(0.13, 0.5) }, H, { cagr: 0.07, maxDD: 0.3, sharpe: 0.2 }, { cagr: 70, sharpe: 75 }));
  eq([v1.tone, /beat holding gold/.test(v1.text), /in both halves and for 70 of the 81/.test(v1.text)], ['good', true, true], 'verdict: more return, both halves, ≥ 2/3 of the sets → good');
  const v2 = _rsiForecastVerdict(mk({ cagr: 0.08, maxDD: 0.2, sharpe: 0.45, halves: half(0.08, 0.45) }, H, { cagr: 0.06, maxDD: 0.25, sharpe: 0.2 }, { cagr: 10, sharpe: 70 }));
  eq([v2.tone, /better return per unit of risk/.test(v2.text), /risk reducer, not a return booster/.test(v2.text), v2.short], ['risk', true, true, 'a risk reducer, not a return booster'], 'verdict: less return but a better Sharpe in both halves and across sets → risk reducer');
  const v3 = _rsiForecastVerdict(mk({ cagr: 0.13, maxDD: 0.3, sharpe: 0.5, halves: [{ cagr: 0.09, sharpe: 0.4 }, { cagr: 0.17, sharpe: 0.6 }] }, H, { cagr: 0.07, maxDD: 0.3, sharpe: 0.2 }, { cagr: 40, sharpe: 81 }));
  eq([v3.tone, /It also earned more overall/.test(v3.text), /not in both halves and only 40 of 81/.test(v3.text)], ['risk', true, true], 'verdict: better Sharpe everywhere, higher return only in one half → risk tone, return caveat stated');
  const v4 = _rsiForecastVerdict(mk({ cagr: 0.13, maxDD: 0.4, sharpe: 0.3, halves: [{ cagr: 0.05, sharpe: 0.1 }, { cagr: 0.21, sharpe: 0.5 }] }, H, { cagr: 0.07, maxDD: 0.3, sharpe: 0.2 }, { cagr: 20, sharpe: 20 }));
  eq([v4.tone, /may be luck/.test(v4.text), /not in both halves and only 20 of 81/.test(v4.text)], ['mixed', true, true], 'verdict: better overall but not in both halves / few sets → mixed, "may be luck"');
  const v5 = _rsiForecastVerdict(mk({ cagr: 0.07, maxDD: 0.34, sharpe: 0.11, halves: half(0.07, 0.11) }, H, { cagr: 0.067, maxDD: 0.29, sharpe: 0.1 }, {}));
  eq([v5.tone, /No evidence/.test(v5.text), v5.lines.some(x => /timing itself made almost no difference/.test(x)), v5.lines.some(x => /ranks #30 of 81/.test(x))], ['none', true, true, true], 'verdict: less return and Sharpe → no evidence; same-exposure and robustness lines');
  const v6 = _rsiForecastVerdict(mk({ cagr: 0.08, maxDD: 0.2, sharpe: 0.45, halves: half(0.08, 0.45) }, H, { cagr: 0.12, maxDD: 0.25, sharpe: 0.6 }, { cagr: 10, sharpe: 70 }));
  eq(v6.tone !== 'risk', true, 'verdict: a better Sharpe that the same exposure without timing also gets (timing cost return) is not called a risk reducer');
  eq(_rsiForecastVerdict({ rows: {} }).tone, 'none', 'verdict: missing data → none');
}

console.log(`RSI Full Forecast tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
