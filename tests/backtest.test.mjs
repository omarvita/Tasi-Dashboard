#!/usr/bin/env node
// Unit tests for the BACKTEST / TIME MACHINE engine and the Opportunity score (TASI_Dashboard.html).
// The REAL functions are extracted by name (brace-matched) and run in an isolated vm context with
// small stubs for the browser/Drive globals. Run: node tests/backtest.test.mjs — also imported at the
// end of tests/run_tests.mjs, so CI runs it in the same step. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
function extractFunction(name) {
  const re = new RegExp(`(?:async )?function ${name.replace(/\$/g, '\\$')}\\(`);
  const m = re.exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  const start = m.index;
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', start)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}

const gdCalls = [], tdCalls = [];
const ctx = vm.createContext({ console, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, Promise, isFinite, isNaN, parseFloat, parseInt });
vm.runInContext(`
  var GD_TOKEN = null, GD_DCF_TTL = 0, GD_STMT_TTL = 0;
  var localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  var requestAnimationFrame = f => 0;
  var window = {};
  let _gdCache = {}; let _corpEv = {}; let _corpEvLive = {}; let _corpEvVer = 0; let _corpEvAsOf = 0;
  let sectorMedianPE = {}; let sectorMedianNormPE = {}; let _btRunning = false;
  let SCORE_WEIGHTS = { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0 };
  const WEIGHT_KEYS = ['fundamental','technical','buffett','peg','dcf'];
  const STMT_ANNUAL_MAX = 20, STMT_QTR_MAX = 60;
`, ctx);
ctx.__gdCalls = gdCalls; ctx.__tdCalls = tdCalls;
// Drive/localStorage stubs that RECORD use: the backtest must never touch them.
vm.runInContext(`
  function gdSetStatement(t, p) { __gdCalls.push(t); }
  function gdGetStatement(t) { __gdCalls.push('get:' + t); return null; }
  function tdCacheSet() { __tdCalls.push('set'); }
  // tdCacheGet returns TODAY's statements — reading them for a past date would be look-ahead.
  let __tdFuture = null;
  function tdCacheGet(t) { __tdCalls.push('get:' + t); return __tdFuture; }
  function _divsFor() { return []; }
`, ctx);
for (const re of [/const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
for (const m of html.matchAll(/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm)) vm.runInContext(m[0], ctx);
for (const m of html.matchAll(/^const _(?:BT|OPP)_[A-Z0-9_]+ = [^\n]+;$/gm)) vm.runInContext(m[0], ctx);
vm.runInContext(html.match(/^const _btCleanMemo = new WeakMap\(\);$/m)[0], ctx);
const FNS = ['_num', '_isQuarterlySeq', 'deriveMetricsFromStatements', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_ttmSum', '_cagrRows',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'scorePEG', 'scorePEGFor', 'scoreTechnicalWithSteps', '_totalReturnCloses', '_shareFactorTimeline', '_shareFactorAt',
  'applyDerivedMetrics', 'recomputeAllScores', 'normalizeScoreWeights', 'calcCombined', '_combinedWith', 'dcfUpsideToScore', '_median', '_sectorMedians',
  'getSig', '_dcfProject', 'getWaccRf', 'getWaccErp', 'buildDCF',
  '_btMs', '_btIdxAt', '_btTradable', '_btFilterStmts', '_btHasEarnings', '_btCleanCloses', '_btTRSeries', '_btCleanFor', '_btStockAt', '_btFairValue',
  '_btScoreDate', '_btValueAt', '_btCheapPctile', '_oppValPctile', '_oppFactors', '_spearman', '_btQuintile', '_btICSummary', '_btVerdict', '_btSeriesStats',
  '_btCombinedFast', '_btTopQExcess', '_btGridSearch', '_oppWeights', '_oppPct', '_stockOpportunity'];
for (const fn of FNS) vm.runInContext(extractFunction(fn), ctx);
const G = n => vm.runInContext(n, ctx);

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-6
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const ok = (c, label) => eq(!!c, true, label);
const D = s => Date.parse(s);
const DAY = 864e5;

// ════════ _btFilterStmts — publication lags, no look-ahead ════════
{
  const raw = {
    annual: { is: [ { fiscal_date: '2023-12-31', net_income: 80 }, { fiscal_date: '2022-12-31', net_income: 100 } ] },
    quarterly: { is: [ { fiscal_date: '2023-12-31', net_income: 30 }, { fiscal_date: '2023-06-30', net_income: 20 } ] },
  };
  const f = (t) => G('_btFilterStmts')(raw, t);
  eq(f(D('2023-03-30T23:59:00Z')).annual, undefined, 'FY2022 annual not published 89 days after year end');
  eq(f(D('2023-03-31T00:00:00Z')).annual.is.map(r => r.fiscal_date), ['2022-12-31'], 'FY2022 annual counts from year end + 90 days');
  eq(f(D('2023-08-13T23:00:00Z')).quarterly, undefined, 'Q2 quarter not published 44 days after quarter end');
  eq(f(D('2023-08-14T00:00:00Z')).quarterly.is.map(r => r.fiscal_date), ['2023-06-30'], 'Q2 quarter counts from quarter end + 45 days');
  eq(f(D('2024-02-20T00:00:00Z')).quarterly.is.map(r => r.fiscal_date), ['2023-06-30'], 'year-end (Q4) quarter waits for the ANNUAL lag (not 45 days)');
  eq(f(D('2024-03-30T00:00:00Z')).quarterly.is.map(r => r.fiscal_date), ['2023-12-31', '2023-06-30'], 'Q4 quarter published with the annual report, rows newest first');
  eq(f(D('2024-03-30T00:00:00Z')).annual.is.map(r => r.fiscal_date), ['2023-12-31', '2022-12-31'], 'annual rows newest first');
  eq(G('_btFilterStmts')({ annual: { is: [{ net_income: 5 }] } }, D('2030-01-01')).annual, undefined, 'undated rows dropped (publication date unknown)');
}

// ════════ _btCleanCloses / _btTRSeries — price repairs and total-return math ════════
{
  const ts = n => Array.from({ length: n }, (_, i) => (D('2024-01-01') + i * DAY) / 1000);
  const tick = G('_btCleanCloses')([10, 10, 15, 10, 10], ts(5), null, false);
  eq(tick.c, [10, 10, 10, 10, 10], 'bad tick (jump that reverses next session) replaced by the pre-jump close');
  eq(tick.steps.length, 0, 'a reverted bad tick is not a corporate action');
  const t6 = ts(5);
  const cons = G('_btCleanCloses')([8, 8, 8, 32, 33], t6, [[t6[3], 1, 4]], false);
  eq(cons.c, [32, 32, 32, 32, 33], 'consolidation Yahoo listed but did not apply: earlier closes ÷ 0.25');
  eq(cons.fixes[0].type, 'split', 'consolidation repair reported');
  const rights = G('_btCleanCloses')([10, 10, 4, 4.4], ts(4), null, false);
  eq(rights.c, [10, 10, 4, 4.4], 'over-limit drop with no split event: price series kept (caps use reported shares)');
  eq(rights.steps.map(s => [s.i, +s.f.toFixed(2)]), [[2, 0.4]], 'over-limit drop recorded as a corporate-action step');
  const trR = G('_btTRSeries')(rights.c, ts(4), [], rights.steps);
  eq(trR[3] / trR[0] - 1, 0.1, 'total return treats the corporate-action step as 0% (4 → 4.4 = +10% overall)');
  eq(G('_btCleanCloses')([10, 10.5, 11, 10.2], ts(4), null, false).c, [10, 10.5, 11, 10.2], 'normal moves within the ±10% limit untouched');
  eq(G('_btCleanCloses')([10, 10, 12.5, 12.5], ts(4), null, true).steps.length, 0, 'NOMU: +25% is within its ±30% limit');
  // dividends: ex-date at index 2 (0.5 on a 10 close) → reinvested
  const t4 = ts(4);
  const tr = G('_btTRSeries')([10, 10, 9.5, 10], t4, [[t4[2], 0.5]], []);
  eq(tr[3] / tr[0] - 1, 10 / 9.5 - 1, 'forward total return includes the dividend (10 → 9.5 ex-div → 10 = +5.26%)');
  eq(tr[3], 10, 'total-return series ends at the real last price');
}

// ════════ _spearman / _btQuintile / IC summary / verdict / series stats ════════
{
  const sp = G('_spearman');
  eq(sp([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]), 1, 'Spearman: perfect positive ranking = 1');
  eq(sp([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]), -1, 'Spearman: reversed ranking = −1');
  eq(sp([1, 2, 3, 4, 5], [1, 4, 9, 16, 100]), 1, 'Spearman: any monotone relation = 1 (rank-based)');
  eq(sp([1, 2, 2, 3], [1, 2, 3, 4]), 4.5 / Math.sqrt(22.5), 'Spearman: ties get average ranks');
  eq(sp([1, 1, 1], [1, 2, 3]), null, 'Spearman: no variance → null');
  eq(sp([1, 2], [1, 2]), null, 'Spearman: < 3 pairs → null');
  const q = G('_btQuintile');
  eq(Array.from({ length: 10 }, (_, r) => q(r, 10)), [5, 5, 4, 4, 3, 3, 2, 2, 1, 1], 'quintiles of 10 stocks: two per group, best rank → Q5');
  const q7 = Array.from({ length: 7 }, (_, r) => q(r, 7));
  eq([q7[0], q7[6]], [5, 1], 'quintiles of 7: top → Q5, bottom → Q1');
  ok(q7.every((v, i) => i === 0 || v <= q7[i - 1]), 'quintile never rises as rank worsens');
  const s = G('_btICSummary')([0.1, 0.0, 0.1, 0.0], 1);
  eq([s.mean, s.n, s.pctPos], [0.05, 4, 0.5], 'IC summary: mean, count, share positive');
  eq(s.t, 0.05 / Math.sqrt(1 / 300) * 2, 't = mean ÷ sd × √n');
  eq(G('_btICSummary')([0.1, 0.0, 0.1, 0.0], 3).tAdj, s.t / Math.sqrt(3), '3-month t adjusted ÷ √3 for overlapping windows');
  eq(G('_btVerdict')({ mean: 0.05, tAdj: 2.5, n: 30 }), 'works', 'verdict works');
  eq(G('_btVerdict')({ mean: 0.02, tAdj: 1.2, n: 30 }), 'weak', 'verdict weak');
  eq(G('_btVerdict')({ mean: -0.06, tAdj: -3, n: 30 }), 'inverse', 'verdict works in reverse');
  eq(G('_btVerdict')({ mean: 0.08, tAdj: 0.5, n: 30 }), 'none', 'verdict: big but noisy IC = no evidence');
  const st = G('_btSeriesStats')([0.1, -0.5, 0.2], 1, 3);
  eq([+st.cum.toFixed(10), +st.maxDD.toFixed(10), +st.cagr.toFixed(10)], [-0.34, 0.5, -0.34], 'growth stats: cumulative, max drawdown, CAGR');
}

// ════════ _btCombinedFast ≡ _combinedWith; grid search determinism ════════
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let same = 0;
  const W = [[0.3, 0.2, 0.35, 0.15, 0], [0, 0, 0, 1, 0], [0.2, 0.2, 0.2, 0.2, 0.2], [0, 0.5, 0, 0, 0.5]];
  for (let i = 0; i < 200; i++) {
    const c = [0, 1, 2, 3, 4].map(() => rnd() < 0.15 ? null : Math.round(rnd() * 100));
    const w = W[i % W.length];
    const d = { fundamental: c[0], technical: c[1], buffett: c[2], pegScore: c[3], dcfUpside: c[4] == null ? null : 0, dcfMethod: 'Composite' };
    // dcf slot: _combinedWith converts dcfUpside → score; feed the fast path the converted score
    const dScore = c[4] == null ? null : G('dcfUpsideToScore')(0);
    const fast = G('_btCombinedFast')([c[0], c[1], c[2], c[3], dScore], w);
    const slow = G('_combinedWith')(d, { fundamental: w[0], technical: w[1], buffett: w[2], peg: w[3], dcf: w[4] });
    if (fast === slow) same++;
  }
  eq(same, 200, 'fast Combined used by the weight search equals the live _combinedWith rule (200 random cases)');
  // synthetic: forward return = PEG component → the search must find PEG-heavy weights
  const samples = [];
  for (let dIdx = 0; dIdx < 12; dIdx++) {
    const rows = [];
    for (let k = 0; k < 40; k++) { const c = [Math.round(rnd() * 100), Math.round(rnd() * 100), Math.round(rnd() * 100), Math.round(rnd() * 100), null]; rows.push({ c, r: c[3] / 1000, tk: 'S' + k }); }
    samples.push({ bench: rows.reduce((a, x) => a + x.r, 0) / rows.length, rows });
  }
  const g1 = G('_btGridSearch')(samples, [0.3, 0.2, 0.35, 0.15, 0]);
  const g2 = G('_btGridSearch')(samples, [0.3, 0.2, 0.35, 0.15, 0]);
  eq(JSON.stringify(g1), JSON.stringify(g2), 'weight search is deterministic (identical on a rerun)');
  eq([g1.combos, g1.nIS, g1.nOOS], [1001, 6, 6], '1001 weight sets; first half in-sample, second half out-of-sample');
  // DCF is null in this data, so any set with only PEG among the AVAILABLE components ranks identically;
  // the fixed enumeration keeps the first of those ties.
  eq([g1.best.w[0], g1.best.w[1], g1.best.w[2], g1.best.w[3] > 0], [0, 0, 0, true], 'search finds the component that drives returns (only PEG weighted among available components)');
  ok(g1.best.oos > g1.current.oos, 'that set also wins out-of-sample on the synthetic data');
}

// ════════ _btStockAt — point-in-time clone, no look-ahead, no side effects ════════
{
  const days = []; for (let t = D('2022-06-01T07:00:00Z'); t <= D('2024-06-30T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
  const closes = days.map((_, i) => 10 + 2 * Math.sin(i / 30) + i * 0.005);
  const fy22 = { is: { fiscal_date: '2022-12-31', revenue: 1000, gross_profit: 400, net_income: 100, eps: 1, operating_income: 150, ebitda: 200, interest_expense: 10 },
                 bs: { fiscal_date: '2022-12-31', total_assets: 2000, total_liabilities: 1000, total_equity: 1000, long_term_debt: 300, short_term_debt: 50, cash_and_equivalents: 100, current_assets: 600, current_liabilities: 400, ordinary_shares_number: 100 },
                 cf: { fiscal_date: '2022-12-31', operating_activities: 180, capital_expenditure: -60, free_cash_flow: 120, dividends_paid: -40 } };
  const fy23 = { is: { fiscal_date: '2023-12-31', revenue: 1500, gross_profit: 700, net_income: 300, eps: 3, operating_income: 400, ebitda: 480, interest_expense: 10 },
                 bs: { fiscal_date: '2023-12-31', total_assets: 2400, total_liabilities: 1100, total_equity: 1300, long_term_debt: 200, short_term_debt: 20, cash_and_equivalents: 300, current_assets: 900, current_liabilities: 400, ordinary_shares_number: 100 },
                 cf: { fiscal_date: '2023-12-31', operating_activities: 420, capital_expenditure: -80, free_cash_flow: 340, dividends_paid: -90 } };
  const mk = (years, extra) => Object.assign({ ticker: 'TST.SR', name: 'Test Co', sector: 'Industrial', isReit: false, closes, timestamps: days, price: closes[closes.length - 1], mktCap: closes[closes.length - 1] * 100,
    // seed / quote fields that must NOT reach the clone
    pe: 4.2, pb: 0.3, roe: 0.9, dy: 0.2, beta: 0.1, eps: 99, dcfUpside: 5, dcfMethod: 'Composite', fwdEps: 9, analystTarget: 99,
    rawTwelveData: { annual: { is: years.map(y => y.is), bs: years.map(y => y.bs), cf: years.map(y => y.cf) } } }, extra || {});
  const A = mk([fy23, fy22]), B = mk([fy22]);
  const ctxA = { divs: [[D('2023-07-02T07:00:00Z') / 1000, 0.4], [D('2024-04-10T07:00:00Z') / 1000, 0.5]], splits: null, sfTl: null };
  const pick = h => ({ pe: h.pe, pb: h.pb, roe: h.roe, de: h.de, fundamental: h.fundamental, buffett: h.buffett, peg: h.pegScore, technical: h.technical, combined: h.combined, dcfUpside: h.dcfUpside });
  const tBefore = D('2024-02-15T23:59:59Z'), tAfter = D('2024-04-15T23:59:59Z');
  const a1 = G('_btStockAt')(A, tBefore, ctxA), b1 = G('_btStockAt')(B, tBefore, ctxA);
  eq(pick(a1), pick(b1), 'NO LOOK-AHEAD: FY2023 (published 2024-03-30) does not affect any score on 2024-02-15');
  const a2 = G('_btStockAt')(A, tAfter, ctxA), b2 = G('_btStockAt')(B, tAfter, ctxA);
  ok(JSON.stringify(pick(a2)) !== JSON.stringify(pick(b2)), 'once published (2024-04-15) FY2023 changes the scores');
  const iT = days.findIndex(s => s * 1000 > tBefore) - 1;
  eq([a1.price, a1.closes.length, a1.closes[a1.closes.length - 1]], [closes[iT], iT + 1, closes[iT]], 'price = close at t, closes truncated to ≤ t');
  eq(a1.beta, null, 'quote beta not carried into the clone');
  ok(a1.pe !== 4.2 && a1.eps !== 99, 'seed P/E / EPS replaced by the point-in-time statement P/E');
  const capT = A.mktCap * closes[iT] / A.price;
  eq(a1.pe, +(capT / 100).toFixed(2), 'P/E(t) = cap(t) ÷ TTM net income (FY2022 = 100)');
  eq(a1.dy, 0.4 / closes[iT], 'dividend yield(t) = dividends with ex-date in the past year ÷ close(t)');
  // Yield source chosen point-in-time: on 2023-06-01 the first event (2023-07-02) is still in the
  // future, so the clone must look exactly like one built with no events at all (statement yield:
  // FY2022 dividends paid 40 ÷ cap(t)) — deciding on the later event was look-ahead.
  const tJun = D('2023-06-01T23:59:59Z'), iJun = days.findIndex(s => s * 1000 > tJun) - 1;
  const aJun = G('_btStockAt')(A, tJun, ctxA), aJunNoEv = G('_btStockAt')(A, tJun, { divs: [], splits: null, sfTl: null });
  eq(aJun.dy, aJunNoEv.dy, 'NO LOOK-AHEAD: a dividend event after t does not switch the yield source (same as no events)');
  eq(aJun.dy, 40 / (A.mktCap * closes[iJun] / A.price), 'before the first ex-date the statement yield is used (dividends paid FY2022 ÷ cap(t))');
  eq([aJun.fundamental, aJun.buffett, aJun.combined], [aJunNoEv.fundamental, aJunNoEv.buffett, aJunNoEv.combined], 'scores identical with or without the future dividend events');
  eq(G('_btStockAt')(A, D('2024-06-20T23:59:59Z'), { divs: [[D('2023-04-02T07:00:00Z') / 1000, 0.4]], splits: null, sfTl: null }).dy, 0,
     'after a past ex-date, no dividend in the trailing year → yield 0 (events method)');
  const w = closes.slice(0, iT + 1).filter((_, i) => days[i] * 1000 > days[iT] * 1000 - 365 * DAY);
  eq(a1.w52high, Math.max(...w), '52-week high from closes ≤ t only');
  eq(G('_btStockAt')(A, D('2022-05-01'), ctxA), null, 'no close within 7 days before t → not tradable (null)');
  // statements present in today's cache but not yet published must not be used anywhere (incl. buildDCF)
  vm.runInContext('__tdFuture = { annual: ' + JSON.stringify(A.rawTwelveData.annual) + ' };', ctx);
  const C = mk([fy23]);   // only FY2023 exists; on 2024-02-15 nothing is published yet
  const c1 = G('_btStockAt')(C, tBefore, ctxA);
  eq([c1._hasStmt, c1.pe, c1.dcfUpside], [false, null, null], 'stock with no statements published by t: no P/E, no fair value (today\'s cache never read)');
  eq(tdCalls.length + gdCalls.length, 0, 'no Drive / localStorage statement cache read or written during point-in-time scoring');
  eq(JSON.stringify(G('_gdCache')), '{}', '_gdCache untouched by the clone derivation');
  eq(G('_btRunning'), false, '_btRunning restored after scoring');
  ok(a2.dcfUpside != null && a2.dcfMethod, 'fair value (live buildDCF) computed from published statements once available');
  // _btScoreDate: sector medians computed from clones AT t, live medians restored afterwards
  vm.runInContext('sectorMedianPE = { Industrial: 99 }; sectorMedianNormPE = {};', ctx);
  const liveMed = G('sectorMedianPE');
  const peers = [0, 1, 2].map(i => ({ k: i, d: mk([fy23, fy22], { ticker: 'P' + i + '.SR', mktCap: A.mktCap * (1 + i) }), divs: [], splits: null, sfTl: null, steps: [] }));
  const cl = G('_btScoreDate')(peers, tAfter, {});
  eq(cl.length, 3, 'score date: one clone per tradable stock');
  ok(G('sectorMedianPE') === liveMed && liveMed.Industrial === 99, 'live sector medians restored after scoring a past date');
  const med = cl.map(h => h.pe).sort((a, b) => a - b)[1];
  ok(cl[0].fundSteps.find(s => s.label === 'P/E Ratio').why.includes(`Sector median ${med.toFixed(1)}x`), `clones scored against the sector median AT t (${med.toFixed(1)}x from the peers' point-in-time P/Es, not the live 99x)`);
}

// ════════ own-history valuation ════════
{
  const cp = G('_btCheapPctile');
  eq(cp(15, [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]), 6.5 / 12, 'cheapness = share of past readings more expensive (ties ½)');
  eq(cp(5, Array.from({ length: 12 }, (_, i) => 10 + i)), 1, 'cheaper than every past reading → 1');
  eq(cp(50, Array.from({ length: 12 }, (_, i) => 10 + i)), 0, 'richer than every past reading → 0');
  eq(cp(15, [10, 11, 12]), null, 'fewer than 12 monthly points → null');
  eq(cp(-3, Array.from({ length: 12 }, (_, i) => 10 + i)), null, 'loss (no positive P/E) → null');
  const d = { sector: 'Industrial', closes: [10, 5], timestamps: [D('2023-01-02') / 1000, D('2023-05-02') / 1000], price: 10, mktCap: 1000,
              rawTwelveData: { annual: { is: [{ fiscal_date: '2022-12-31', net_income: 50 }], bs: [{ fiscal_date: '2022-12-31', total_equity: 250 }] } } };
  eq(G('_btValueAt')(d, D('2023-05-02T23:00:00Z'), {}), 10, 'point-in-time P/E = cap(t) (1000 × 5/10) ÷ net income 50');
  eq(G('_btValueAt')(Object.assign({}, d, { sector: 'Banking' }), D('2023-05-02T23:00:00Z'), {}), 2, 'banks: P/B = cap(t) ÷ published equity');
  eq(G('_btValueAt')(d, D('2023-01-02T23:00:00Z'), {}), null, 'annual not yet published → no reading');
}

// ════════ _stockOpportunity — zones, value-trap cap, weights, evidence ════════
{
  const uni = { vals: { combined: Array.from({ length: 100 }, (_, i) => i) } };
  const so = x => G('_stockOpportunity')({ combined: x, sector: 'Industrial' }, null, uni);
  eq([80, 65, 50, 30, 10].map(x => so(x).zone), ['strong', 'accumulate', 'hold', 'expensive', 'avoid'], 'zones: ≥75 strong · 60–75 accumulate · 40–60 hold · 25–40 expensive · <25 avoid');
  eq(so(80).score, 81, 'score = weighted percentile vs today\'s universe (mid-rank)');
  eq(so(80).weightsBasis, 'default', 'no backtest → documented default weights');
  eq(G('_stockOpportunity')({ sector: 'Industrial' }, null, uni).score, null, 'no factor data → score null (zone hold)');
  // weak Piotroski (0 of 8 tests passed) caps a strong score at Hold
  const weak = { sector: 'Industrial', combined: 95, rawTwelveData: { annual: {
    is: [{ fiscal_date: '2023-12-31', revenue: 900, gross_profit: 200, net_income: -50 }, { fiscal_date: '2022-12-31', revenue: 1000, gross_profit: 300, net_income: 100 }],
    bs: [{ fiscal_date: '2023-12-31', total_assets: 1100, long_term_debt: 400, current_assets: 300, current_liabilities: 400, total_equity: 500 },
         { fiscal_date: '2022-12-31', total_assets: 1000, long_term_debt: 300, current_assets: 400, current_liabilities: 300, total_equity: 600 }],
    cf: [{ fiscal_date: '2023-12-31', operating_activities: -80 }, { fiscal_date: '2022-12-31', operating_activities: 150 }] } } };
  const pio = G('_piotroski')(weak);
  eq([pio.avail >= 7, pio.norm <= 3], [true, true], 'test fixture: Piotroski weak with ≥ 7 tests');
  const vt = G('_stockOpportunity')(weak, null, uni);
  eq([vt.zone, vt.trap], ['hold', true], 'VALUE-TRAP RULE: Piotroski ≤ 3 caps a strong score at Hold');
  ok(vt.reasons.some(r => /value trap/.test(r)), 'value-trap reason shown');
  // backtest IC weights + evidence from the score band
  const bt = { factorIC: { combined: { h12: { mean: 0.1, n: 20 } }, technical: { h12: { mean: -0.05, n: 20 } }, fvUpside: { h12: { mean: 0.1, n: 5 } } },
               buckets: [{ label: '65–75', lo: 65, hi: 75, n12: 50, fwd12Mean: 0.08, fwd12Median: 0.05, hitRate: 0.6 }, { label: '≥75', lo: 75, hi: null, n12: 10, fwd12Mean: 0.12, fwd12Median: 0.1, hitRate: 0.7 }] };
  const wb = G('_oppWeights')(bt);
  eq([wb.basis, wb.w.combined, wb.w.technical], ['backtest', 1, undefined], 'IC weights: max(0, mean 12-m IC) with ≥ 12 months; negative IC → 0; too-short series ignored');
  const ev = G('_stockOpportunity')({ combined: 80, sector: 'Industrial' }, bt, uni);
  eq([ev.evidence.label, ev.evidence.fwd12Mean, ev.evidence.n], ['≥75', 0.12, 10], 'evidence = backtest stats of the stock\'s Combined-score band');
  eq(G('_oppPct')(5, [1, 5, 5, 9]), 0.5, 'percentile: mid-rank with ties');
}

console.log(`backtest tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
