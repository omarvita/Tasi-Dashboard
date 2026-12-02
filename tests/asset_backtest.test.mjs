#!/usr/bin/env node
// Unit tests for the GOLD / BITCOIN radar-model backtest (_assetModelBacktest and helpers in
// TASI_Dashboard.html). The REAL functions are extracted by name (brace-matched) and run in an
// isolated vm context. Run: node tests/asset_backtest.test.mjs — also imported by
// tests/run_tests.mjs, so CI runs it in the same step. Sets a non-zero exit code on failure.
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
for (const re of [/^const _AT_YR = [^;\n]+;/m, /^const _AT_ZONES = \{[\s\S]*?\n\};/m, /^const _atCache = [^;\n]+;/m,
                  /^const _GOLD_INFL = [^;\n]+;/m, /^const _BTC_HALVINGS = [^;\n]+;/m, /^const _BTC_HALVING_GAP_D = [^;\n]+;/m, /^const _BTC_ETF = \{[\s\S]*?\};/m,
                  /^const _AM_COST = [^;\n]+;/m, /^const _AM_KIND = \{[\s\S]*?\n\};/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0], ctx);
}
vm.runInContext('var SAUDI_RF = 0.055;', ctx);
for (const fn of ['_atZone', '_atClamp', '_atPct', '_atNormSeries', '_atCadence', '_atMonthly', '_atStates', '_atScore', '_atStats', '_atEvidence', '_assetTiming', '_atCompute',
                  '_isSpotBitcoinETF', '_btcEtfFee', '_atDespike', '_atStaleNote', '_atCachedRun', '_btcHalvingInfo', '_btcPhase',
                  '_goldStates', '_goldScore', '_goldTiming', '_goldCompute', '_btcStates', '_btcScore', '_btcTiming', '_btcCompute',
                  '_btMs', '_btIdxAt', '_spearman', '_median',
                  '_amMonthEnds', '_amModelAt', '_amSimulate', '_amStats', '_amIC', '_amFwdStats', '_amDeclines', '_assetModelBacktest', '_amVerdict']) {
  vm.runInContext(extractFunction(fn), ctx);
}
const { _atNormSeries, _goldTiming, _btcTiming, _amMonthEnds, _amSimulate, _amStats, _amIC, _amFwdStats, _amDeclines, _assetModelBacktest, _amVerdict } = ctx;

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-6
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const DAY = 864e5, YR = 365.25 * DAY;
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Dated key points [[iso, price], …], log-linear in between, multiplicative noise; weekdays-only for gold.
const path = (pts, noise, seed, weekdays) => {
  const r = rng(seed), t = [], c = [];
  for (let k = 1; k < pts.length; k++) {
    const a = Date.parse(pts[k - 1][0] + 'T12:00:00Z'), b = Date.parse(pts[k][0] + 'T12:00:00Z'), p0 = pts[k - 1][1], p1 = pts[k][1];
    for (let x = a; x < b + (k === pts.length - 1 ? 1 : 0); x += DAY) {
      if (weekdays && [0, 6].includes(new Date(x).getUTCDay())) continue;
      t.push(x); c.push(p0 * Math.pow(p1 / p0, (x - a) / (b - a)) * (1 + (r() - 0.5) * 2 * noise));
    }
  }
  return { t, c };
};
const iso = x => new Date(x).toISOString().slice(0, 10);
const cutAt = (s, day) => { const n = s.t.findIndex(x => iso(x) > day); const k = n < 0 ? s.t.length : n; return { t: s.t.slice(0, k), c: s.c.slice(0, k) }; };

// ════════ month-ends: only COMPLETE months ════════
{
  const s = { t: ['2024-01-30', '2024-01-31', '2024-02-01', '2024-02-29', '2024-03-01', '2024-03-04'].map(d => Date.parse(d + 'T12:00:00Z')), c: [1, 2, 3, 4, 5, 6] };
  eq(_amMonthEnds(s), [1, 3], 'month-ends: last observation of each month that a later month follows (the running month is not a month-end)');
}

// ════════ NO LOOK-AHEAD — gold: each month's score = the live model on the series truncated at that day ════════
{
  const g = path([['2000-01-03', 280], ['2001-04-02', 260], ['2006-05-12', 700], ['2008-10-24', 730], ['2011-09-06', 1900], ['2013-06-28', 1200], ['2015-12-17', 1050], ['2016-12-30', 1150]], 0.006, 31, true);
  const r = _assetModelBacktest(g, 'gold', { rf: 0.055 });
  eq(r != null && r.model === 'gold' && r.months >= 80, true, `gold: backtest runs on a 17-year synthetic history (${r && r.months} decision months)`);
  eq(r.from.slice(0, 7), '2008-01', 'gold: first decision once the model has 8 years of prices (earlier month-ends use the generic engine = warm-up)');
  let same = true;
  const ks = [0, 1, Math.floor(r.months / 3), Math.floor(r.months / 2), r.months - 1];
  for (const k of ks) {
    const d = r.curve.decided[k], tr = cutAt(g, d);
    const live = _goldTiming(tr, { rf: 0.055, now: tr.t[tr.t.length - 1] });
    if (live.model !== 'gold' || live.score !== r.curve.score[k]) { same = false; console.error('  gold mismatch', d, live.model, live.score, r.curve.score[k]); }
  }
  eq(same, true, 'gold: month-t score equals _goldTiming run on the history truncated at t (incl. evidence guard and real-average window)');
  // Change every price AFTER a month-end: scores up to that month-end must not move
  const kCut = Math.floor(r.months / 2), dCut = r.curve.decided[kCut];
  const g2 = { t: g.t.slice(), c: g.c.map((x, i) => iso(g.t[i]) > dCut ? x * (1.6 + 0.3 * Math.sin(i / 17)) : x) };
  const r2 = _assetModelBacktest(g2, 'gold', { rf: 0.055 });
  eq(r2.curve.score.slice(0, kCut + 1), r.curve.score.slice(0, kCut + 1), 'gold: rewriting the future leaves every earlier month-end score unchanged');
  eq(r.realYears[0] === 5 && r.realYears[1] === 10, true, 'gold: real-average window grows 5 → 10 years with the history, as the radar would have used it');
  // execution = the next observation after the month-end (lag 1)
  const k5 = 5, dec = Date.parse(r.curve.decided[k5] + 'T12:00:00Z'), nextObs = g.t.find(x => x > dec);
  eq(r.curve.dates[k5], iso(nextObs), 'gold: trades at the close of the first day after the month-end signal');
  eq(r.curve.dates.length, r.months + 1, 'gold: curve = one point per execution + the latest close');
  // buy-and-hold = price ratio less one 0.25% buy
  const H = r.strategies.hold;
  const i0 = g.t.findIndex(x => iso(x) === r.curve.dates[0]);
  eq(H.cum, Math.round((g.c[g.t.length - 1] / g.c[i0] * (1 - 0.0025) - 1) * 1e4) / 1e4, 'gold: buy-and-hold total = last ÷ first execution price, minus one 0.25% buy');
  eq([H.switches, H.invested], [1, 1], 'gold: buy-and-hold trades once and is always invested');
  const T = r.strategies.timing, pos = r.curve.pos;
  let sw = 0, prev = 0; for (const w of pos) { if (w !== prev) sw++; prev = w; }
  eq([T.switches, T.invested], [sw, Math.round(pos.reduce((a, b) => a + b, 0) / pos.length * 1e4) / 1e4], 'gold: timing switches / months invested follow score ≥ 60');
  eq(r.curve.score.every((s, k) => pos[k] === (s >= 60 ? 1 : 0)), true, 'gold: timing position = 1 exactly when the score is ≥ 60');
  eq(r.strategies.mixTiming.invested, T.invested, 'gold: same-exposure benchmark holds the timing rule\'s average share');
  eq(r.zones.find(z => z.zone === 'all').months, r.months, 'gold: zone table "all months" covers every decision month');
  eq(r.zones.filter(z => ['strong', 'accumulate', 'hold', 'expensive', 'avoid'].includes(z.zone)).reduce((a, z) => a + z.months, 0), r.months, 'gold: the five zones partition the months');
  eq(r.zones.find(z => z.zone === 'buy').months, r.curve.score.filter(s => s >= 60).length, 'gold: buy-zone row = months with score ≥ 60');
  eq(r.zones.find(z => z.zone === 'all').n12, r.months - 12, 'gold: 12-month forward returns only where the following 12 month-ends are complete');
  eq(typeof r.verdict.text === 'string' && r.verdict.lines.length >= 4 && ['good', 'mixed', 'risk', 'none'].includes(r.verdict.tone), true, 'gold: verdict + supporting lines');
  eq(r.strategies.timing.halves.length === 2 && r.halves[0].months + r.halves[1].months === r.months, true, 'gold: first / second half split covers all months');
}

// ════════ NO LOOK-AHEAD — bitcoin (Mayer percentile, 200-week average, evidence) ════════
{
  const b = path([['2014-09-17', 450], ['2015-01-14', 200], ['2016-06-15', 650], ['2017-12-17', 19000], ['2018-12-15', 3300], ['2019-06-26', 12000],
                  ['2020-03-12', 5000], ['2021-11-08', 67000], ['2022-11-21', 16000], ['2024-03-14', 72000], ['2025-10-06', 124000], ['2026-11-30', 62000]], 0.02, 41, false);
  const r = _assetModelBacktest(b, 'btc', { rf: 0.055 });
  eq(r != null && r.model === 'bitcoin' && r.from.slice(0, 7) === '2019-03', true, `btc: first decision once 4.5 years of bitcoin prices exist (${r && r.from})`);
  let same = true;
  for (const k of [0, 10, Math.floor(r.months / 2), r.months - 1]) {
    const tr = cutAt(b, r.curve.decided[k]);
    const live = _btcTiming(tr, { rf: 0.055, now: tr.t[tr.t.length - 1] });
    if (live.model !== 'bitcoin' || live.score !== r.curve.score[k]) { same = false; console.error('  btc mismatch', r.curve.decided[k], live.score, r.curve.score[k]); }
  }
  eq(same, true, 'btc: month-t score equals _btcTiming run on the history truncated at t');
  const kCut = 30, dCut = r.curve.decided[kCut];
  const b2 = { t: b.t.slice(), c: b.c.map((x, i) => iso(b.t[i]) > dCut ? x * 0.3 : x) };
  eq(_assetModelBacktest(b2, 'btc', { rf: 0.055 }).curve.score.slice(0, kCut + 1), r.curve.score.slice(0, kCut + 1), 'btc: a later crash does not change earlier month-end scores');
  eq(r.etf && r.etf.ticker === 'IBIT' && r.etf.fee === 0.0025 && r.etf.hold < r.strategies.hold.cagr, true, 'btc: IBIT line = bitcoin minus the 0.25%/yr fee');
  eq(r.cycles.halvings, Math.round(r.cycles.years / 4 * 10) / 10, 'btc: sample size stated in four-year cycles');
  eq(/Small sample/.test(r.verdict.lines[r.verdict.lines.length - 1]), true, 'btc: verdict ends with the small-sample warning');
  eq(_assetModelBacktest({ t: b.t.slice(0, 1200), c: b.c.slice(0, 1200) }, 'btc', {}), null, 'btc: history too short for 24 scored months → null');
}

// ════════ strategy math (_amSimulate / _amStats) ════════
{
  const P = { t: [0, 1, 2, 3, 4].map(d => d * DAY), c: [100, 110, 99, 121, 121] };
  const s = _amSimulate(P, [0, 2], [1, 0], 4, { cost: 0.01 });
  eq(s.rets[0], 0.99 * 0.99 - 1, 'sim: in for period 1 — buy cost 1% then 100 → 99');
  eq(s.rets[1], -0.01, 'sim: switch to cash — sell cost 1%, cash earns 0%');
  eq(s.cum, 0.99 * 0.99 * 0.99 - 1, 'sim: total return compounds the periods');
  eq(s.maxDD, 1 - 0.99 * 0.99 * 0.99 / (0.99 * 1.1), 'sim: max drawdown from DAILY marks (peak on day 1 inside the period)');
  eq([s.trades, s.turnover, s.fEnd], [2, 2, [1, 0]], 'sim: two switches, turnover 2, asset fraction after each period');
  const c3 = _amSimulate({ t: [0, YR], c: [100, 50] }, [0], [0], 1, { cost: 0.01, cash: 0.03 });
  eq(c3.cum, 0.03, 'sim: in cash for a year at 3%/yr earns 3%, price ignored'); eq(c3.trades, 0, 'sim: staying in cash is not a trade');
  const gr = _amSimulate({ t: [0, DAY, 2 * DAY], c: [100, 200, 200] }, [0, 1], [0.5, 0.5], 2, { cost: 0.01 });
  eq(gr.fEnd[0], 2 / 3, 'sim: graded weight drifts with the price (½ → ⅔ after the asset doubles)');
  eq(gr.cum, 0.995 * 1.5 * (1 - 0.01 * (2 / 3 - 0.5)) - 1, 'sim: graded rebalance pays cost only on the traded part');
  eq(gr.turnover, 0.5 + (2 / 3 - 0.5), 'sim: graded turnover = initial ½ + rebalance ⅙');
  eq(_amSimulate({ t: [0, YR], c: [100, 100] }, [0], [1], 1, { cost: 0, fee: 0.01 }).cum, -0.01, 'sim: ETF fee charged on the invested part over time');
  eq(_amSimulate({ t: [0, DAY], c: [100, 100] }, [0], [1], 1, { cost: 0.01, f0: 1 }).trades, 0, 'sim: f0 = position carried into a sub-period (no new buy)');
  const st = _amStats({ rets: [0.1, 0.1], cum: 0.21, maxDD: 0.05, trades: 1, turnover: 1, years: 2, partialLast: false }, [1, 1]);
  eq(st.cagr, 0.1, 'stats: CAGR over calendar years'); eq([st.invested, st.switches, st.turnoverYr], [1, 1, 0.5], 'stats: share invested, switches, turnover per year');
  eq(_amStats({ rets: [0.1, -0.1, 0.05, 0.5], cum: 0, maxDD: 0, trades: 0, turnover: 0, years: 1, partialLast: true }, [1, 1, 1, 1]).vol,
     (() => { const v = [0.1, -0.1, 0.05], m = v.reduce((a, b) => a + b) / 3; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 2 * 12); })(), 'stats: volatility from complete months only (part-month excluded)');
}

// ════════ zone table counts with a fixed score pattern (scoreFn) ════════
{
  const s = path([['2010-01-04', 100], ['2014-12-31', 180]], 0.003, 51, true);
  const pat = [80, 65, 50, 30, 10];
  const r = _assetModelBacktest(s, 'gold', { scoreFn: (raw, i) => pat[new Date(raw.t[i]).getUTCMonth() % 5], lag: 0, cost: 0 });
  const months = r.months, cnt = z => r.zones.find(x => x.zone === z);
  const expect = [0, 1, 2, 3, 4].map(m => r.curve.decided.filter(d => new Date(d + 'T12:00:00Z').getUTCMonth() % 5 === m).length);
  eq([cnt('strong').months, cnt('accumulate').months, cnt('hold').months, cnt('expensive').months, cnt('avoid').months], expect, 'zones: months per zone follow the scores');
  eq(cnt('buy').months, expect[0] + expect[1], 'zones: buy-zone row = strong + accumulate');
  eq(cnt('all').n3, months - 3, 'zones: 3-month forward returns for all but the last 3 decisions');
  eq(r.curve.dates.slice(0, -1), r.curve.decided, 'zones: lag 0 → trades on the month-end close itself');
  const iA = s.t.findIndex(x => iso(x) === r.curve.decided[0]), iB = s.t.findIndex(x => iso(x) === r.curve.decided[12]);
  const allFwd = [...Array(months - 12).keys()].map(k => { const a = s.t.findIndex(x => iso(x) === r.curve.decided[k]), b = s.t.findIndex(x => iso(x) === r.curve.decided[k + 12]); return s.c[b] / s.c[a] - 1; });
  eq(Math.round((allFwd.filter(x => x > 0).length / allFwd.length) * 1e4) / 1e4, cnt('all').pos12, 'zones: share positive of the 12-month forward returns');
  eq(s.c[iB] / s.c[iA] - 1 > 0, true, 'zones: fixture rises over the first 12 months');
  eq(r.strategies.hold.cum, Math.round((s.c[s.t.length - 1] / s.c[iA] - 1) * 1e4) / 1e4, 'zones: cost 0 → buy-and-hold = price ratio');
  eq(_amFwdStats([0, 1, 2, 5, 12, 13, 30], [...Array(31)].map(() => 0.1), 12).nInd, 3, 'fwd stats: non-overlapping 12-month windows counted greedily (0, 12, 30)');
  const fs = _amFwdStats([0, 1, 2], [0.1, -0.2, 0.3], 3);
  eq([fs.n, fs.mean, fs.med, fs.pos, fs.nInd], [3, 0.2 / 3, 0.1, 2 / 3, 1], 'fwd stats: mean / median / share positive');
  eq(_amFwdStats([0, 1], [null, NaN], 3).n, 0, 'fwd stats: months without a known forward return are skipped');
}

// ════════ IC with ties + declines + verdict rules ════════
{
  const ic = _amIC([1, 1, 2, 3, null], [0.1, 0.2, 0.2, 0.4, 0.9], 3);
  const rho = 3.75 / 4.5, t = rho * Math.sqrt(2 / (1 - rho * rho));
  eq([ic.n, ic.rho, ic.t, ic.tAdj], [4, rho, t, t / Math.sqrt(3)], 'IC: Spearman with average ranks for ties; nulls skipped; t ÷ √h for overlapping windows');
  eq(_amIC([1, 1, 1], [1, 2, 3], 12).rho, null, 'IC: no score variation → null');
  const dcl = _amDeclines([100, 79, 90, 101, 80, 120, 95], 0.2);
  eq(dcl.n, 3, 'declines: each ≥ 20% fall counts once until a new high'); eq(dcl.worst, 0.21, 'declines: worst fall');
  const S = (cagr, maxDD, invested, h) => ({ cagr, maxDD, invested, halves: h || [{ cagr }, { cagr }] });
  const base = { kind: 'gold', params: { threshold: 60 }, halves: [{ from: '2008-09-30', to: '2017-09-29' }, { from: '2017-10-31', to: '2026-11-30' }],
                 zones: [{ zone: 'buy', months: 20, n12: 20, med12: 0.1, pos12: 0.7, nInd12: 5 }, { zone: 'all', months: 200, n12: 190, med12: 0.05 }],
                 ic: { h12: { rho: 0.3, tAdj: 2.5 } }, cycles: { years: 18, declines: 4, nInd12: 18 } };
  const v1 = _amVerdict({ ...base, strategies: { timing: S(0.09, 0.2, 0.5), hold: S(0.08, 0.44, 1), mixTiming: S(0.04, 0.22, 0.5), graded: S(0.06, 0.25, 0.5), mixGraded: S(0.04, 0.22, 0.5) } });
  eq([v1.tone, /beat buy-and-hold/.test(v1.text), /added \+5\.0%\/yr/.test(v1.lines[0])], ['good', true, true], 'verdict: beat holding with smaller falls → good; timing skill vs same exposure stated');
  const v2 = _amVerdict({ ...base, ic: { h12: { rho: 0.05, tAdj: 0.3 } }, strategies: { timing: S(-0.01, 0.26, 0.1), hold: S(0.08, 0.44, 1), mixTiming: S(0.009, 0.06, 0.1) } });
  eq([v2.tone, /No evidence/.test(v2.text), /holding less gold/.test(v2.text), /cost 1\.9%\/yr/.test(v2.lines[0])], ['none', true, true, true], 'verdict: smaller falls only from holding less → no evidence, says so');
  const v3 = _amVerdict({ ...base, strategies: { timing: S(0.05, 0.2, 0.5), hold: S(0.08, 0.44, 1), mixTiming: S(0.04, 0.22, 0.5) } });
  eq([v3.tone, /risk reducer/.test(v3.text)], ['risk', true], 'verdict: less return, much smaller falls, beats the same exposure → risk reducer');
  const v4 = _amVerdict({ ...base, kind: 'btc', cycles: { years: 7.7, declines: 4, nInd12: 7, halvings: 1.9 }, strategies: { timing: S(0.2, 0.6, 0.5), hold: S(0.4, 0.77, 1), mixTiming: S(0.24, 0.47, 0.5) } });
  eq([v4.tone, /did not beat holding bitcoin/.test(v4.text), /did sort later returns/.test(v4.text), /Small sample/.test(v4.lines[v4.lines.length - 1])], ['none', true, true, true], 'verdict: score ranks returns but the in/out rule lags → says both');
  const v5 = _amVerdict({ ...base, strategies: { timing: S(0.1, 0.2, 0.5, [{ cagr: 0.15 }, { cagr: 0.02 }]), hold: S(0.08, 0.44, 1, [{ cagr: 0.05 }, { cagr: 0.10 }]), mixTiming: S(0.04, 0.22, 0.5) } });
  eq(v5.lines.some(x => /Only in 2008–2017/.test(x) && /may be luck/.test(x)), true, 'verdict: a rule that only worked in one half is flagged as possibly luck');
}

console.log(`asset-model backtest tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
