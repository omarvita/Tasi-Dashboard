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
  let _gdCache = {}; let _stmtSnapGenerated = 0; let _corpEv = {}; let _corpEvLive = {}; let _corpEvVer = 0; let _corpEvAsOf = 0;
  let sectorMedianPE = {}; let sectorMedianNormPE = {}; let _btRunning = false;
  let SCORE_WEIGHTS = { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 };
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
for (const re of [/const _ROE_THRESH_BF = \{[^\n]*\};/, /const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
for (const m of html.matchAll(/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm)) vm.runInContext(m[0], ctx);
for (const m of html.matchAll(/^const _(?:BT|OPP)_[A-Z0-9_]+ = [^\n]+;$/gm)) vm.runInContext(m[0], ctx);
vm.runInContext(html.match(/^const _btCleanMemo = new WeakMap\(\);$/m)[0], ctx);
// weight keys / defaults / momentum constants exactly as in the page
for (const re of [/^const WEIGHT_KEYS += [^\n]+;$/m, /^const WEIGHT_LABELS = [^\n]+;$/m, /^const _DEFAULT_SCORE_WEIGHTS = [^\n]+;$/m, /^const _CLASSIC_SCORE_WEIGHTS = [^\n]+;$/m, /^const _MOM_MIN_N = [^\n]+;$/m,
                  /^let _momLive = [^\n]+;$/m, /^let _momRescoreT = [^\n]+;$/m, /^let _liveRankLast = [^\n]+;$/m]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
vm.runInContext(html.match(/^const _stmtMetricsMemo = new WeakMap\(\);$/m)[0], ctx);
vm.runInContext(html.match(/^const _BOOK_POINTS = [^\n]+;$/m)[0], ctx);
{ const m2 = html.match(/^const _BOOK_STEP_TXT = \{[\s\S]*?\n\};$/m); if (!m2) throw new Error('_BOOK_STEP_TXT not found'); vm.runInContext(m2[0], ctx); }
vm.runInContext(html.match(/^const _AT1_RATE = [^\n]+;$/m)[0], ctx);
vm.runInContext(html.match(/^let _rfOverride = null;$/m)[0], ctx);   // getWaccRf's what-if rate (rate-sensitivity probe)
const FNS = ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowNonCommonEq', '_commonDeductionTTM', '_quoteCommonEq', '_rowMinority', '_newestBS', '_semiStyle', '_ttmCommonNI', 'deriveMetricsFromStatements',
  '_hasStmtData', '_stmtMetricsFor', '_dyFromEvents', '_dyEventsFor', '_syncStmtMetrics', '_quoteCap', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_ttmSum', '_cagrRows',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_bookYears', '_buffettBook', '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'scorePEG', 'scorePEGFor', 'scoreTechnicalWithSteps', '_totalReturnCloses', '_shareFactorTimeline', '_shareFactorAt',
  'applyDerivedMetrics', 'recomputeAllScores', 'normalizeScoreWeights', 'calcCombined', '_combinedWith', 'dcfUpsideToScore', '_median', '_sectorMedians',
  'getSig', '_dcfProject', 'getWaccRf', 'getWaccErp', '_betaCloses', '_betaVsTasi', '_fvKey', 'buildDCF', '_dcfRescore',
  '_btMs', '_btIdxAt', '_btTradable', '_btFilterStmts', '_btHasEarnings', '_btCleanCloses', '_btTRSeries', '_btCleanFor', '_btStockAt', '_btFairValue',
  '_btScoreDate', '_btValueAt', '_btCheapPctile', '_oppValPctile', '_oppFactors', '_spearman', '_btQuintile', '_btICSummary', '_btVerdict', '_btSeriesStats',
  '_btCombinedFast', '_btTopQExcess', '_btGridSearch', '_oppWeights', '_oppPct', '_stockOpportunity',
  '_btFixSplitDivs', '_btSimulate', '_btHoldPick', '_btHoldPickGate', '_btAbove200', '_btAboveCloud', '_trend200Of', '_trend200', '_cloudOf', '_cloud', '_cloudLines', '_btPctRanks', '_btBlendOrder', '_btMomCombinedOrder', '_btHalfStats', '_btDiffT',
  '_btLabVerdict', '_btICSeries', '_btSpearmanBrute', '_btLabRun', '_btGv', '_btGuruOrder', '_btGuruHold', '_btTVPick', '_btTasiAbove200At',
  '_mom12_1', '_basisSteps', '_oneBasis', '_oppSeries', '_momRawFor', '_momPctScores', '_momUniverseLive', '_momScheduleRescore', '_momScoreOf', '_momPresetWeights', '_parseScoreWeights',
  '_btOrderByWeights', '_btLabMomW', '_btCheckMomentum',
  '_btTasiTrendAt', '_btBreadth200At', '_btExpPctileAt', '_btMktPESeries', '_btMarketIndicators', '_btMarketOverlay',
  '_btMktExpandingScores', '_btMktRows',
  '_combinedOrder', '_liveRankList', '_liveRankRefresh', '_liveRankOf',
  '_stratCfgNorm', '_stratCfg', '_stratCfgSave', '_stratPct', '_stratStatus', '_stratEntryOk', '_stratEvaluate', '_stratLabel',
  '_fundsW', '_fundsScoreOf', '_fundsScore'];
for (const re of [/^const _STRAT_LS_KEY = [^\n]+;$/m, /^const _STRAT_TREND_MODES = [^\n]+;$/m, /^const _CLOUD_T = [^\n]+;$/m]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
for (const re of [/^const _betaCache = new Map\(\);$/m, /^const DCF_VER = \d+;$/m]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
vm.runInContext('var _btLagAddMs = 0;', ctx);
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
  eq([80, 70, 63, 50, 40].map(x => so(x).zone), ['strong', 'accumulate', 'hold', 'hold', 'avoid'], 'zones follow the dashboard signal: ≥75 strong · 65–74 buy · 45–64 hold · <45 avoid');
  eq([so(63).score, so(63).signal], [63, 'HOLD'], 'radar score = the dashboard Combined score (Al Rajhi REIT case: 63 → HOLD, not "Accumulate 70")');
  eq(so(80).weightsBasis, 'dashboard Combined score', 'basis = the dashboard score, not a second blend');
  eq(G('_stockOpportunity')({ sector: 'Industrial' }, null, uni).score, null, 'no factor data → score null (zone hold)');
  // trend entry rule: a Buy whose price is below its 200-day average gets the separate "wait" flag — score / zone / signal untouched
  {
    const days = []; for (let s0 = D('2024-01-01T07:00:00Z') / 1000, i = 0; i < 230; i++) days.push(s0 + i * 86400);
    const cl = days.map((_, i) => 60 - i * 0.05);   // falling: last close 48.55, 200-day average ≈ 50.0
    const stk = (c, px) => G('_stockOpportunity')({ ticker: 'W.SR', combined: c, sector: 'Industrial', closes: cl, timestamps: days, price: px }, null, uni);
    const w = stk(78, 0), t = G('_trend200')({ ticker: 'W.SR', closes: cl, timestamps: days, price: 0 });
    eq([w.score, w.zone, w.signal], [78, 'strong', 'BUY'], 'below its 200-day average: score, zone and signal stay the dashboard\'s (the signals feed checks the zones)');
    eq([w.wait && +w.wait.pct.toFixed(9), w.wait && +w.wait.sma.toFixed(9)], [+t.pct.toFixed(9), +t.sma.toFixed(9)], '… and the separate wait flag carries how far below (−x%) and the average');
    eq(stk(66, 0).wait != null, true, 'Buy (65–74) below the average → wait');
    eq([stk(60, 0).wait, stk(40, 0).wait], [null, null], 'Hold / Sell zones never get a wait flag');
    eq(stk(78, 60).wait, null, 'live price above the average → no wait (uptrend)');
    eq(so(80).wait, null, 'no price history (no reading) → no wait');
  }
  // weak Piotroski (0 of 8 tests passed) caps a strong score at Hold
  const weak = { sector: 'Industrial', combined: 95, rawTwelveData: { annual: {
    is: [{ fiscal_date: '2023-12-31', revenue: 900, gross_profit: 200, net_income: -50 }, { fiscal_date: '2022-12-31', revenue: 1000, gross_profit: 300, net_income: 100 }],
    bs: [{ fiscal_date: '2023-12-31', total_assets: 1100, long_term_debt: 400, current_assets: 300, current_liabilities: 400, total_equity: 500 },
         { fiscal_date: '2022-12-31', total_assets: 1000, long_term_debt: 300, current_assets: 400, current_liabilities: 300, total_equity: 600 }],
    cf: [{ fiscal_date: '2023-12-31', operating_activities: -80 }, { fiscal_date: '2022-12-31', operating_activities: 150 }] } } };
  const pio = G('_piotroski')(weak);
  eq([pio.avail >= 7, pio.norm <= 3], [true, true], 'test fixture: Piotroski weak with ≥ 7 tests');
  const vt = G('_stockOpportunity')(weak, null, uni);
  eq([vt.zone, vt.trap], ['strong', true], 'value trap: zone still follows the dashboard signal (its Fundamental score already applies the guard), flagged as a warning');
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

// ════════ _btFixSplitDivs — dividend listed on a split day without the split adjustment ════════
{
  const ts = Array.from({ length: 10 }, (_, i) => (D('2023-04-30') + i * DAY) / 1000);
  const cl = [9.4, 9.4, 9.78, 10.06, 9.6, 9.5, 9.6, 9.5, 9.6, 9.5];
  const divs = [[ts[1], 0.16], [ts[3], 2.4], [ts[8], 0.16]];
  const fx = G('_btFixSplitDivs')(divs, [[ts[3], 10, 1]], cl, ts);
  eq(fx.divs.map(e => +e[1].toFixed(6)), [0.16, 0.24, 0.16], 'split-day dividend of 24.5% next to a 10-for-1 split → ÷ 10 (2.4 → 0.24); others untouched');
  eq([fx.fixes.length, fx.fixes[0].type, fx.fixes[0].d], [1, 'div-split', '2023-05-03'], 'repair reported');
  ok(divs[1][1] === 2.4, 'input dividend list not mutated');
  const normal = [[ts[3], 0.3]];
  eq(G('_btFixSplitDivs')(normal, [[ts[3], 3, 2]], cl, ts).divs === normal, true, 'genuine split-day dividend (3% yield) untouched (same array back)');
  eq(G('_btFixSplitDivs')(divs, null, cl, ts).divs === divs, true, 'no split listed → nothing repaired (a big dividend alone is not "fixed")');
  eq(G('_btFixSplitDivs')(divs, [[ts[3] + 9 * 86400, 10, 1]], cl, ts).fixes.length, 0, 'split more than 3 days from the ex-date → not linked');
}

// ════════ _btSimulate — the shared simulation (costs, turnover, cash, Map targets) ════════
{
  const sim = G('_btSimulate');
  const R = { A: [0.1, 0, 0.05], B: [-0.1, 0.2, 0] };
  const pret = (k, i) => R[k][i];
  const s = sim(3, i => ({ i }), pret, () => ['A', 'B'], 1, 0.001);
  const r2 = (1 - 0.001 * (0.5 - 0.5 / 1.1 + 0.6 / 1.1 - 0.5)) * 1.025 - 1;
  eq(s.rets.map(x => +x.toFixed(10)), [-0.001, +(0.9999 * 1.1 - 1).toFixed(10), +r2.toFixed(10)], 'equal-weight monthly rebalance: returns after 0.1% per side on traded value (drift trades included)');
  eq(s.turns.map(x => +x.toFixed(10)), [0.05, +((0.5 - 0.5 / 1.1 + 0.6 / 1.1 - 0.5) / 2).toFixed(10)], 'one-way turnover = ½ Σ|Δweight| per rebalance after the first');
  eq([s.holds, s.cashP], [[2, 2, 2], 0], 'holdings per period, no cash periods');
  // THRESHOLD: every stock with score ≥ 80, cash when none qualifies
  const recs = [{ ranked: [{ k: 'A', c: 85 }, { k: 'B', c: 70 }] }, { ranked: [{ k: 'A', c: 70 }, { k: 'B', c: 60 }] }, { ranked: [{ k: 'A', c: 90 }, { k: 'B', c: 82 }] }];
  const th = sim(3, i => recs[i], pret, rec => rec.ranked.filter(r => r.c >= 80).map(r => r.k), 1, 0.001);
  eq([th.holds, th.cashP], [[1, 0, 2], 1], 'threshold ≥ 80: 1 stock, then CASH (none qualifies — counted as a cash month), then 2');
  eq(+th.rets[1].toFixed(10), -0.001, 'cash month: only the cost of selling everything (cash earns 0)');
  eq(+th.rets[2].toFixed(10), +((1 - 0.001) * (0.5 * 1.05 + 0.5) - 1).toFixed(10), 're-entry from cash pays the buying cost');
  // Map targets: keep the drifted weights → no trading after the first month
  const hold = sim(3, i => ({ i }), pret, (rec, w) => w.size ? new Map(w) : ['A', 'B'], 1, 0.001);
  eq(hold.turns, [0, 0], 'Map target = current drifted weights → zero turnover');
  eq(+((1 + hold.rets[0]) * (1 + hold.rets[1]) * (1 + hold.rets[2])).toFixed(10), +((1 - 0.001) * (0.5 * 1.1 * 1 * 1.05 + 0.5 * 0.9 * 1.2 * 1)).toFixed(10), 'buy-and-hold growth = Σ weight × each stock\'s compounded return');
}

// ════════ _btHoldPick — "hold until no longer viable" ════════
{
  const ranked = Array.from({ length: 30 }, (_, i) => ({ k: i, c: 90 - i }));
  const w = new Map([[2, 0.15], [12, 0.1], [24, 0.1], [26, 0.1], [99, 0.05]]);   // + 0.5 cash
  const t = G('_btHoldPick')(ranked, w, 10, 25, 60);
  eq([...t.keys()].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 12, 24], 'keeps viable holdings (rank ≤ 25, score ≥ 60), sells rank 27 and a stock no longer scored, refills with the best-ranked non-held');
  eq([t.get(2), t.get(12), t.get(24)], [0.15, 0.1, 0.1], 'kept holdings stay at their drifted weights (no trimming)');
  eq(+t.get(0).toFixed(12), +(0.65 / 7).toFixed(12), 'freed weight (sales + cash = 65%) split equally among the 7 new buys');
  const t2 = G('_btHoldPick')(ranked, w, 10, 25, 67);
  ok(!t2.has(24) && t2.has(12), 'score rule: rank 25 with score 66 is sold when the floor is 67; rank 13 (score 78) kept');
  const full = new Map(Array.from({ length: 10 }, (_, i) => [i + 3, 0.1]));
  const t3 = G('_btHoldPick')(ranked, full, 10, 25, 60);
  eq([...t3.entries()].sort((a, b) => a[0] - b[0]), [...full.entries()], 'all 10 still viable → portfolio unchanged (no trades)');
  eq([...G('_btHoldPick')(ranked, new Map(), 10, 25, 60).keys()], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'first month: buys the top 10');
}

// ════════ 200-day TREND ENTRY RULE — one definition (_trend200Of / _trend200 / factor above200) ════════
{
  const T = G('_trend200Of'), T2 = G('_trend200');
  const c200 = Array.from({ length: 200 }, (_, i) => i + 1);   // 1 … 200 → average 100.5
  eq(T(c200.slice(1), 150), { above: null, pct: null, sma: null }, 'fewer than 200 closes → no reading (all null)');
  const t = T(c200, 101);
  eq([t.above, t.sma, t.pct], [true, 100.5, 101 / 100.5 - 1], 'sma = mean of the last 200 closes; price 101 is above 100.5 (pct = price ÷ sma − 1)');
  eq(T(c200, 100).above, false, 'price below the average → false');
  eq(T(c200, 100.5).above, false, 'price exactly AT the average is not above (strict >, like the study)');
  eq([T(c200, 0).above, T(c200, null).pct], [true, 200 / 100.5 - 1], 'no live price → the last close (200) is the price');
  eq(T([5, 5].concat(c200), 101).sma, 100.5, 'only the LAST 200 closes count');
  const bad = c200.slice(); bad[10] = 0;
  eq(T(bad, 150).above, null, 'a non-positive close among the last 200 → no reading');
  eq(T([0].concat(c200), 101).above, true, '… one before the window does not matter');
  // live stock: cleaned closes (_btCleanFor), live price vs last close
  const days = []; for (let s = D('2024-01-01T07:00:00Z') / 1000, i = 0; i < 260; i++) days.push(s + i * 86400);
  const cl = days.map((_, i) => 50 + i * 0.1);                 // rising: last close 75.9, 200-day average 69.95
  const live = { ticker: 'TRD.SR', closes: cl, timestamps: days, price: 0 };
  const lv = T2(live);
  eq([lv.above, +lv.sma.toFixed(6)], [true, +(cl.slice(-200).reduce((a, b) => a + b, 0) / 200).toFixed(6)], 'live stock without a quote: last close vs the average of its last 200 closes');
  eq(T2(Object.assign({}, live, { price: 60 })).above, false, 'the LIVE price is used when there is one (60 < 69.95 → below, although the last close is above)');
  ok(Math.abs(T2(Object.assign({}, live, { price: 60 })).pct - (60 / lv.sma - 1)) < 1e-12, 'pct uses the live price');
  eq(T2({ ticker: 'SHORT.SR', closes: cl.slice(0, 150), timestamps: days.slice(0, 150), price: 70 }).above, null, 'live stock with 150 closes → null');
  eq(T2(null).above, null, 'no stock → null');
  // a backtest clone: its closes end at t and its price IS the close at t → point-in-time reading
  const clone = { _bt: { tMs: days[219] * 1000 }, closes: cl.slice(0, 220), timestamps: days.slice(0, 220), price: cl[219] };
  eq(T2(clone), T(cl.slice(0, 220), cl[219]), 'clone: the reading from closes ≤ t and the close at t (the study\'s c[n−1] > sma200)');
  // the factor table uses the very same reading
  eq([G('_oppFactors')(live).above200, G('_oppFactors')(Object.assign({}, live, { price: 60 })).above200], [1, 0], 'factor above200 = 1 above / 0 below (same price rule)');
  eq(G('_oppFactors')({ ticker: 'SHORT.SR', closes: cl.slice(0, 150), timestamps: days.slice(0, 150), price: 70 }).above200, null, 'factor above200 null with < 200 closes');
  // a one-day Yahoo glitch inside the window is repaired by the cleaning (same series as momentum)
  const gl = cl.slice(); gl[240] = cl[240] * 3;
  const rep = cl.slice(); rep[240] = cl[239];                  // the cleaning carries the previous close over the bad day
  ok(Math.abs(T2({ ticker: 'GL.SR', closes: gl, timestamps: days, price: 0 }).sma - T(rep, 0).sma) < 1e-9, 'a ×3 bad tick inside the 200 days is repaired before averaging (cleaned closes, not the raw glitch)');
  eq(G('_OPP_LABELS').above200, 'Above 200-day average', 'factor table label');
  ok(G('_OPP_KEYS').includes('above200'), 'above200 is in _OPP_KEYS (factor IC table, look-ahead self-check)');
}
// ════════ ICHIMOKU CLOUD (close-based) — _cloudOf / _cloud / factor aboveCloud / chart lines (_cloudLines) ════════
{
  const C = G('_cloudOf'), C2 = G('_cloud');
  const c = Array.from({ length: 79 }, (_, i) => 10 + i);   // 10 … 88
  // today's cloud comes from i = 78 − 26 = 52: c[44..52] = 54…62 → mid9 58; c[27..52] = 37…62 → mid26 49.5; c[1..52] = 11…62 → mid52 36.5
  const r = C(c, 0);
  eq([r.spanA, r.spanB, r.top, r.bottom], [(58 + 49.5) / 2, 36.5, 53.75, 36.5], 'cloud from the closes 26 sessions back: A = (mid9 + mid26) ÷ 2, B = mid52, top/bottom');
  eq([r.above, r.pct], [true, 88 / 53.75 - 1], 'no live price → the last close (88) vs the top (53.75)');
  eq([C(c, 53.75).above, C(c, 40).above, C(c, 30).above], [false, false, false], 'at the top, inside or below the cloud → not above (strict >)');
  eq(C(c.slice(1), 0), { above: null, pct: null, top: null, bottom: null, spanA: null, spanB: null }, '78 closes → no reading (needs 52 + 26 + 1)');
  const bad = c.slice(); bad[30] = 0; eq(C(bad, 0).above, null, 'a non-positive close among those used → no reading');
  const bad2 = c.slice(); bad2[0] = 0; eq(C(bad2, 0).above, true, '… one before the 52-close window does not matter');
  const days = []; for (let s = D('2024-01-01T07:00:00Z') / 1000, i = 0; i < 140; i++) days.push(s + i * 86400);
  const cl = days.map((_, i) => 50 + Math.sin(i / 9) * 4 + i * 0.05);
  const live = { ticker: 'CLD.SR', closes: cl, timestamps: days, price: 0 };
  eq(C2(live), C(cl, 0), 'live stock: the same cleaned closes as the 200-day trend, last close as the price');
  eq(C2(Object.assign({}, live, { price: 20 })).above, false, 'the live price is used when there is one');
  eq([G('_oppFactors')(live).aboveCloud, G('_oppFactors')(Object.assign({}, live, { price: 20 })).aboveCloud], [C(cl, 0).above ? 1 : 0, 0], 'factor aboveCloud = 1 / 0 by the same reading');
  eq(G('_oppFactors')({ ticker: 'S.SR', closes: cl.slice(0, 60), timestamps: days.slice(0, 60), price: 70 }).aboveCloud, null, 'factor aboveCloud null with < 79 closes');
  ok(G('_OPP_KEYS').includes('aboveCloud') && G('_OPP_LABELS').aboveCloud === 'Above the cloud (Ichimoku)', 'aboveCloud is in _OPP_KEYS (factor IC table, look-ahead self-check)');
  const clone = { _bt: { tMs: days[99] * 1000 }, closes: cl.slice(0, 100), timestamps: days.slice(0, 100), price: cl[99] };
  eq(C2(clone), C(cl.slice(0, 100), cl[99]), 'clone: closes ≤ t and the close at t → point-in-time reading');
  eq([G('_btAboveCloud')({ f: { aboveCloud: 1 } }), G('_btAboveCloud')({ f: { aboveCloud: 0 } }), G('_btAboveCloud')({ f: { aboveCloud: null } }), G('_btAboveCloud')(null)], [true, false, false, false], 'lab gate passes only aboveCloud === 1');
  // the stock chart's cloud lines: the point under today's price IS the cloud the buy check reads
  const L = G('_cloudLines')(cl), n = cl.length, k = C(cl, 0);
  eq([L.a.length, L.b.length], [n + 26, n + 26], 'chart lines run 26 sessions ahead of the last close');
  ok(Math.abs(L.a[n - 1] - k.spanA) < 1e-12 && Math.abs(L.b[n - 1] - k.spanB) < 1e-12, 'chart cloud under today = _cloudOf spans');
  let same = 0; for (let m = 79; m <= n; m++) { const q = C(cl.slice(0, m), 0); if (Math.abs(L.a[m - 1] - q.spanA) < 1e-12 && Math.abs(L.b[m - 1] - q.spanB) < 1e-12) same++; }
  eq(same, n - 78, 'every past day of the chart cloud = the reading the rule had on that day (no look-ahead in the drawing)');
  eq([L.a[50], L.a[51] != null, L.b[76], L.b[77] != null], [null, true, null, true], 'fast line once 26 closes exist, slow line once 52 exist (each plotted 26 ahead)');
}

// ════════ _btHoldPickGate — entry / exit gate on SLOT weights (unfilled slots stay in cash) ════════
{
  const gate = G('_btHoldPickGate'), up = G('_btAbove200');
  // 30 stocks, scores 90 … 61; uptrend (above200 = 1) only for k % 3 === 0; k = 29 has no reading (null)
  const ranked = Array.from({ length: 30 }, (_, k) => ({ k, c: 90 - k, f: { above200: k === 29 ? null : (k % 3 === 0 ? 1 : 0) } }));
  eq([up(ranked[0]), up(ranked[1]), up(ranked[29]), up({ k: 1 })], [true, false, false, false], 'gate passes only above200 === 1 (0 and null/no reading do not)');
  const t10 = gate(ranked, null, 10, 0, 0, up);
  eq([...t10.keys()], [0, 3, 6, 9, 12, 15, 18, 21, 24, 27], 'gated Top-10: the 10 best-ranked stocks that pass the gate');
  ok([...t10.values()].every(v => v === 0.1), '… each one slot = 1/10');
  const few = ranked.map(r => Object.assign({}, r, { f: { above200: r.k < 3 ? 1 : 0 } }));
  const t3 = gate(few, new Map(), 10, 0, 0, up);
  eq([[...t3.keys()], [...t3.values()].reduce((a, b) => a + b, 0)], [[0, 1, 2], 0.30000000000000004], 'only 3 qualify → 3 slots of 10% each, 70% stays in cash (no concentration)');
  eq(gate(ranked, null, 10, 0, 0, null).size, 10, 'no gate → plain Top-10');
  eq([...gate(ranked, null, 10, 0, 0, null).keys()], ranked.slice(0, 10).map(r => r.k), '… the 10 best-ranked');
  // hold while viable, BUY-ONLY gate: viable holdings below the average are KEPT; new buys must pass
  const w = new Map([[1, 0.14], [2, 0.08], [26, 0.1], [40, 0.05]]);   // 1, 2: viable but below; 26: rank 27 → sold; 40: no longer ranked
  const hb = gate(ranked, w, 10, 25, 65, up);
  eq([...hb.keys()].sort((a, b) => a - b), [0, 1, 2, 3, 6, 9, 12, 15, 18, 21], 'buy-only: keeps viable holdings below their average (1, 2), sells rank 27 and the unranked one, fills 8 slots with stocks above it');
  ok([...hb.values()].every(v => v === 0.1), 'kept positions are reset to one slot (1/10) like the new ones');
  const score = gate(ranked, new Map([[24, 0.1]]), 10, 25, 67, up);
  ok(!score.has(24) || up(ranked[24]), 'score rule: rank 25 with score 66 is not kept when the floor is 67 (re-bought only if it passes the entry gate)');
  // buy & keep: a holding below its average is sold too
  const hx = gate(ranked, w, 10, 25, 65, up, up);
  eq([...hx.keys()].sort((a, b) => a - b), [0, 3, 6, 9, 12, 15, 18, 21, 24, 27], 'buy & keep: holdings below their average are sold as well');
  // buyRank: new buys only among the first buyRank rows (the hold rules use the keep rank, 25)
  const deep = ranked.map(r => Object.assign({}, r, { f: { above200: r.k >= 20 ? 1 : 0 } }));   // uptrend only from rank 21 on
  eq([...gate(deep, null, 10, 25, 65, up, null, 25).keys()], [20, 21, 22, 23, 24], 'buyRank 25: only ranks 21–25 qualify → 5 slots filled, 5 in cash');
  eq(gate(deep, null, 10, 25, 65, up).size, 10, 'without buyRank the gate digs as deep as needed (ranks 21–30)');
  eq([...gate(deep, new Map([[1, 0.1]]), 10, 25, 65, up, null, 25).keys()], [1, 20, 21, 22, 23, 24], 'a kept holding is unaffected by buyRank');
  // at most n kept, best-ranked first
  const many = new Map(Array.from({ length: 12 }, (_, i) => [i, 1 / 12]));
  eq([...gate(ranked, many, 10, 25, 65, up).keys()].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], '12 viable holdings → the 10 best-ranked kept');
  // in the shared simulation: invested share = filled slots; a month with no qualifying stock = cash month
  const recs = [{ ranked: few }, { ranked: few.map(r => Object.assign({}, r, { f: { above200: 0 } })) }];
  const sim = G('_btSimulate')(2, i => recs[i], () => 0, rec => gate(rec.ranked, null, 10, 0, 0, up), 1, 0);
  eq([sim.invs.map(x => +x.toFixed(10)), sim.cashP], [[0.3, 0], 1], '_btSimulate reports the invested share (30% with 3 slots filled) and the all-cash month');
  eq(G('_btSimulate')(1, () => ({ ranked }), () => 0.1, rec => rec.ranked.slice(0, 2).map(r => r.k), 1, 0).invs, [1], 'equal-weight picks: fully invested');
}

// ════════ percentile ranks, blend and momentum-in-Combined orders ════════
{
  eq(G('_btPctRanks')([3, 1, 2, 2, null]), [0.875, 0.125, 0.5, 0.5, null], 'mid-rank percentiles: (below + ½ equal) ÷ n, ties shared, null kept');
  const rows = [{ k: 0, c: 80, f: { mom12_1: -0.2 } }, { k: 1, c: 70, f: { mom12_1: 0.5 } }, { k: 2, c: 60, f: { mom12_1: 0.1 } }, { k: 3, c: 50, f: { mom12_1: null } }];
  eq(G('_btBlendOrder')(rows).map(r => r.k), [1, 0, 2, 3], 'blend = average of Combined and momentum percentiles (missing momentum = 0.5)');
  ok(rows.map(r => r.k).join() === '0,1,2,3', 'blend does not reorder its input');
  const W = [0.3, 0.2, 0.35, 0.15, 0, 0];
  // comps = [fund, tech, buffett, peg, dcf, momentum score]; the momentum column is the engine's per-date percentile
  const mr = [{ k: 'A', c: 66, comps: [60, 90, 60, 60, null, 25], f: { mom12_1: -0.1 } }, { k: 'B', c: 50, comps: [60, 10, 60, 60, null, 75], f: { mom12_1: 0.3 } }, { k: 'C', c: 48, comps: [60, 0, 60, 60, null, null], f: { mom12_1: null } }];
  eq(G('_btCombinedFast')([60, 90, 60, 60, null, 25], W), 66, 'fixture: A leads on the Technical-based Combined (momentum weight 0 → its column ignored)');
  eq(G('_btMomCombinedOrder')(mr, W).map(r => r.k), ['B', 'C', 'A'], 'Technical → momentum: B (momentum 75 → 63) first, C (no momentum → left out → 60) next, A (momentum 25 → 53) last');
  eq(G('_btCombinedFast')([60, 90, 60, 60, null, 25], [0.3, 0, 0.35, 0.15, 0, 0.2]), 53, 'Technical weight moved onto momentum: (60×0.8 + 25×0.2)');
  eq(G('_btCombinedFast')([60, 90, 60, 60, null], [0.3, 0, 0.35, 0.15, 0, 0.2]), 60, 'old 5-component vector (no momentum column) → momentum left out, other weights scale up');
}

// ════════ halves, t-stat, verdicts ════════
{
  const hs = G('_btHalfStats')([0.1, 0.1, -0.5, 0.2], [0, 365.25, 730.5, 1095.75, 1461], 2);
  eq([+hs.h1.cum.toFixed(10), +hs.h1.cagr.toFixed(10), hs.h1.periods, hs.h1.years], [0.21, 0.1, 2, 2], 'first half: periods before the split');
  eq([+hs.h2.cum.toFixed(10), +hs.h2.cagr.toFixed(10)], [-0.4, +(Math.sqrt(0.6) - 1).toFixed(10)], 'second half: from the split on, own CAGR');
  eq(G('_btHalfStats')([0.1], [0, 30], 0).h1, null, 'empty half → null');
  eq(+G('_btDiffT')([0.02, 0.03, 0.01, 0.02], [0, 0, 0, 0], 4).toFixed(6), +(0.02 / Math.sqrt(0.0002 / 3) * 2).toFixed(6), 't of the mean monthly difference');
  const V = G('_btLabVerdict');
  const base = { id: 'top10', h1: { cagr: 0.1 }, h2: { cagr: 0.05 }, turnover: 0.4, maxDD: 0.15, periods: 40 };
  const mk = o => Object.assign({ id: 'x', h1: { cagr: 0.1 }, h2: { cagr: 0.05 }, turnover: 0.4, maxDD: 0.15, periods: 40, cashMonths: 0, avgHoldings: 10 }, o);
  eq(V(mk({ h1: { cagr: 0.13 }, h2: { cagr: 0.07 } }), base).tag, 'both', 'better by > 1 pt in both halves → holds in both');
  eq(V(mk({ h1: { cagr: 0.15 }, h2: { cagr: 0.0 } }), base).tag, 'mixed', 'better in one half, worse in the other → mixed');
  eq(V(mk({ h1: { cagr: 0.105 }, h2: { cagr: 0.055 } }), base).tag, 'similar', 'within 1 pt a year in both halves → similar');
  eq(V(mk({ h1: { cagr: 0.13 }, h2: { cagr: 0.052 } }), base).tag, 'one', 'better in one half, similar in the other → one');
  eq(V(base, base).tag, 'base', 'the baseline itself');
  ok(/too few stocks qualify — in cash 25 of 40 months/.test(V(mk({ cashMonths: 25 }), base).text), 'cash most months → "too few stocks" verdict');
  ok(/75% less trading/.test(V(mk({ turnover: 0.1 }), base).text), 'turnover cut reported');
  ok(/hindsight: found here/.test(V(mk({ hindsight: true, why: 'found here' }), base).text), 'hindsight variants say so');
}

// ════════ IC engine vs an independent brute-force Spearman ════════
{
  // Test-local brute force (written separately from the page's code): rank = 1 + #smaller + (#equal − 1)/2
  const rankBF = a => a.map(v => 1 + a.filter(u => u < v).length + (a.filter(u => u === v).length - 1) / 2);
  const pearson = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy); };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const recs = [], fr = new Map();
  for (let j = 0; j < 6; j++) {
    const ranked = [];
    const n = j === 4 ? 12 : 40;    // one date with too few stocks (< minN 20) → null
    for (let q = 0; q < n; q++) {
      const k = j * 100 + q;
      ranked.push({ k, f: { x: rnd() < 0.15 ? null : Math.round(rnd() * 10) / 2 } });     // coarse → many ties
      for (const h of [1, 3]) fr.set(k + '|' + h, rnd() < 0.1 ? null : Math.round((rnd() - 0.5) * 20) / 100);
    }
    recs.push({ j, ranked });
  }
  const fwd = (k, j, h) => fr.get(k + '|' + h);
  let maxd = 0, nulls = 0, cmp = 0;
  for (const h of [1, 3]) {
    const ser = G('_btICSeries')(recs, fwd, 'x', h, 20);
    recs.forEach((rec, i) => {
      const x = [], y = [];
      for (const r of rec.ranked) { const a = r.f.x, b = fwd(r.k, rec.j, h); if (a != null && b != null) { x.push(a); y.push(b); } }
      const bf = x.length >= 20 ? pearson(rankBF(x), rankBF(y)) : null;
      if ((bf == null) !== (ser[i] == null)) nulls++; else if (bf != null) { cmp++; maxd = Math.max(maxd, Math.abs(bf - ser[i])); }
    });
  }
  eq([cmp, nulls], [10, 0], 'IC series: 5 dates × 2 horizons compared; the thin date is null in both');
  ok(maxd < 1e-12, `engine monthly ICs = brute-force Spearman with average ranks for ties (max diff ${maxd.toExponential(1)})`);
  let md2 = 0;
  for (let t = 0; t < 50; t++) {
    const x = Array.from({ length: 25 }, () => Math.round(rnd() * 6)), y = Array.from({ length: 25 }, () => Math.round(rnd() * 4));
    md2 = Math.max(md2, Math.abs(G('_spearman')(x, y) - G('_btSpearmanBrute')(x, y)), Math.abs(G('_btSpearmanBrute')(x, y) - pearson(rankBF(x), rankBF(y))));
  }
  ok(md2 < 1e-12, '_spearman ≡ the page\'s brute-force self-check ≡ the test\'s brute force on 50 tie-heavy samples');
}

// ════════ NO LOOK-AHEAD in the factor vector (mom12_1, lowVol, drawdown52, Piotroski, scores) ════════
{
  const days = []; for (let t = D('2022-01-02T07:00:00Z'); t <= D('2024-12-30T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
  const tCut = D('2024-02-15T23:59:59Z'), iCut = days.findIndex(s => s * 1000 > tCut) - 1;
  const base = days.map((_, i) => 20 + 3 * Math.sin(i / 25) + i * 0.01);
  const crash = base.map((v, i) => i > iCut ? v * 0.3 : v);    // the future: a −70 % crash
  const yr = (y, ni, rev, cfo, ltd, ca, cl) => ({ is: { fiscal_date: `${y}-12-31`, revenue: rev, gross_profit: rev * 0.4, net_income: ni, operating_income: ni * 1.4, ebitda: ni * 2 },
    bs: { fiscal_date: `${y}-12-31`, total_assets: 2000, total_liabilities: 900, total_equity: 1100, long_term_debt: ltd, short_term_debt: 10, cash_and_equivalents: 100, current_assets: ca, current_liabilities: cl, ordinary_shares_number: 100 },
    cf: { fiscal_date: `${y}-12-31`, operating_activities: cfo, capital_expenditure: -50, free_cash_flow: cfo - 50, dividends_paid: -20 } });
  const y21 = yr(2021, 90, 900, 120, 300, 500, 400), y22 = yr(2022, 120, 1000, 160, 250, 600, 400), y23 = yr(2023, -200, 700, -50, 600, 300, 500);   // FY2023 (future) is a disaster
  const stock = (closes, years) => ({ ticker: 'LA.SR', name: 'LA', sector: 'Industrial', isReit: false, closes, timestamps: days, price: closes[closes.length - 1], mktCap: closes[closes.length - 1] * 100,
    rawTwelveData: { annual: { is: years.map(y => y.is), bs: years.map(y => y.bs), cf: years.map(y => y.cf) } } });
  // "today's" price is identical for both so the share-count proxy (mktCap ÷ price) is the same
  const full = stock(crash, [y23, y22, y21]), cut = Object.assign(stock(base.slice(0, iCut + 1), [y22, y21]), { timestamps: days.slice(0, iCut + 1), price: full.price, mktCap: full.mktCap });
  const ctx = { divs: [[D('2023-06-01T07:00:00Z') / 1000, 0.5], [D('2024-06-01T07:00:00Z') / 1000, 0.5]], splits: null, sfTl: null };
  const ctxCut = { divs: [ctx.divs[0]], splits: null, sfTl: null };
  const fF = G('_oppFactors')(G('_btStockAt')(full, tCut, ctx)), fC = G('_oppFactors')(G('_btStockAt')(cut, tCut, ctxCut));
  ok(fF.mom12_1 != null && fF.lowVol != null && fF.drawdown52 != null && fF.piotroski != null, 'fixture: momentum, low-vol, pullback and Piotroski all computed');
  eq(fF, fC, 'NO LOOK-AHEAD: every factor at t (12-1 momentum, low volatility, pullback, Piotroski, scores, fair value) is identical whether or not the later crash, the unpublished FY2023 and the later dividend are in the data');
}

// ════════ _btLabRun — variants on synthetic data ════════
{
  // 14 months, 30 stocks; stock k returns 1% × (k mod 5) − 1% a month; Combined = 100 − 2k (stock 0 best)
  const P = 14, recs = [];
  for (let i = 0; i < P; i++) recs.push({ j: i, day: 19000 + i * 30, rows: [], ranked: Array.from({ length: 30 }, (_, k) => ({ k, c: 100 - 2 * k, f: { mom12_1: (k % 7) / 10 - 0.2 }, comps: [100 - 2 * k, 50, 100 - 2 * k, 50, null] })) });
  const pret = (k, i) => 0.01 * (k % 5) - 0.01;
  const days = recs.map(r => r.day).concat([19000 + P * 30]);
  const ew = recs.map((r, i) => r.ranked.reduce((a, x) => a + pret(x.k, i), 0) / 30);
  const L = G('_btLabRun')({ recs, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, ewRets: ew, tasiRets: ew.map(() => 0), costPerSide: 0.00155,
    curW: [0.3, 0.2, 0.35, 0.15, 0], isNomuK: k => k >= 25, iso: d => new Date(d * DAY).toISOString().slice(0, 10), tk: Array.from({ length: 30 }, (_, k) => 'S' + k), splitISO: null, minN: 20 });
  const byId = Object.fromEntries(L.variants.map(v => [v.id, v]));
  const direct = G('_btSimulate')(P, i => recs[i], pret, rec => rec.ranked.slice(0, 10).map(r => r.k), 1, 0.00155);
  const dirCagr = G('_btSeriesStats')(direct.rets, (days[P] - days[0]) / 365.25, P).cagr;
  eq(byId.top10.cagr, Math.round(dirCagr * 1e4) / 1e4, 'lab Top-10 = the shared simulation (same machinery as the main strategies)');
  eq([L.h1Periods, L.h2Periods, L.split], [7, 7, new Date(recs[7].day * DAY).toISOString().slice(0, 10)], 'no weight search → split at the middle rebalance');
  eq([byId.thr80.cashMonths, byId.thr80.avgHoldings], [0, 11], 'score ≥ 80: 11 stocks (100 … 80) every month');
  eq(byId.hold60.turnover, 0, 'hold-until-not-viable with unchanged rankings: zero trading after the first month');
  ok(byId.top10.turnover > 0, 'monthly equal-weight Top-10 trades back to equal weights');
  eq(L.order.length, L.variants.length, 'every variant ranked');
  ok(L.order.every((id, i) => i === 0 || (byId[L.order[i - 1]].h2.cagr ?? -9) >= (byId[id].h2.cagr ?? -9)), 'ranked by second-half CAGR');
  eq(L.variants.filter(v => v.group === 'main').length, 2, 'Main-Market versions of the two best second-half variants added');
  ok(L.variants.filter(v => v.group === 'main').every(v => v.hindsight), '… and marked as hindsight picks');
  ok(byId.mom.hindsight && byId.blend.hindsight && byId.techMom.hindsight && !byId.hold60.hindsight && !byId.thr80.hindsight, 'momentum ideas marked hindsight; owner\'s ideas (thresholds, hold) are not');
  eq(L.objective, null, 'no forward returns supplied → no weight yardstick');
  // trend-rule variants are permanent members (no stock passes the gate here: no above200 factor → all cash)
  eq(['top10t200', 'hold65t200', 'hold65t200x', 'top10t200Main', 'hold65t200Main'].every(id => byId[id] && byId[id].group === 'trend' && byId[id].hindsight), true, 'the five 200-day trend variants are always in the lab (hindsight: chosen after a 20-signal study)');
  eq([byId.top10t200.cashMonths, byId.top10t200.avgInvested, byId.top10t200.avgHoldings, L.trendFrom], [0, 1, 10, null], 'no 200-day reading for any stock (price history too short) → the gate is not applied: plain Top-10 on slots, never cash by accident');
  eq(byId.top10t200.h1.cagr, byId.top10.h1.cagr, '… which then returns the same as the plain Top-10 (equal weights)');
  ok(L.variants.filter(v => v.group === 'main').every(v => !/t200/.test(v.id)), 'trend variants are not re-added as hindsight "Main Market" picks (their Main versions are fixed)');
  eq(new Set(L.variants.map(v => v.id)).size, L.variants.length, 'variant ids are unique');
  ok(L.notes.some(n => /200 closes/.test(n) && /1\/10/.test(n)), 'notes explain the trend rule (200 closes, slots of 1/10, cash)');
}
// ════════ _btLabRun — the trend-rule variants on synthetic data with an above-200 factor ════════
{
  // 12 months, 30 stocks; Combined = 100 − 2k; uptrend only for k % 3 === 0 (10 stocks: 0, 3, … 27);
  // stocks k ≥ 25 are Nomu. Stock k returns 1 % × (k mod 4) a month.
  const P = 12, recs = [];
  for (let i = 0; i < P; i++) recs.push({ j: i, day: 19000 + i * 30, rows: [], ranked: Array.from({ length: 30 }, (_, k) => ({ k, c: 100 - 2 * k, f: { mom12_1: 0.1, above200: k % 3 === 0 ? 1 : 0 }, comps: [100 - 2 * k, 50, 100 - 2 * k, 50, null] })) });
  const pret = (k, i) => 0.01 * (k % 4);
  const days = recs.map(r => r.day).concat([19000 + P * 30]);
  const ew = recs.map((r, i) => r.ranked.reduce((a, x) => a + pret(x.k, i), 0) / 30);
  const L = G('_btLabRun')({ recs, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, ewRets: ew, tasiRets: ew.map(() => 0), costPerSide: 0.00155,
    curW: [0.3, 0.2, 0.35, 0.15, 0], isNomuK: k => k >= 25, iso: d => new Date(d * DAY).toISOString().slice(0, 10), tk: Array.from({ length: 30 }, (_, k) => 'S' + k), splitISO: null, minN: 20 });
  const V = Object.fromEntries(L.variants.map(v => [v.id, v]));
  const sim = (pick, main) => G('_btSimulate')(P, i => main ? Object.assign({}, recs[i], { ranked: recs[i].ranked.filter(r => r.k < 25) }) : recs[i], pret, pick, 1, 0.00155);
  const cagr = s => Math.round(G('_btSeriesStats')(s.rets, (days[P] - days[0]) / 365.25, P).cagr * 1e4) / 1e4;
  const gT = rec => rec.ranked.filter(r => r.f.above200 === 1).slice(0, 10);
  eq(V.top10t200.cagr, cagr(sim(rec => new Map(gT(rec).map(r => [r.k, 0.1])))), 'Top-10 above the 200-day average = 10 slots of 1/10 among stocks in an uptrend (study rule)');
  eq([V.top10t200.avgInvested, V.top10t200.cashMonths, V.top10t200.avgHoldings], [1, 0, 10], 'exactly 10 stocks pass → fully invested');
  eq([V.top10t200Main.avgHoldings, V.top10t200Main.avgInvested], [9, 0.9], 'Main Market only: Nomu 27 dropped → 9 slots filled, 10% in cash (not spread over the 9)');
  eq(V.hold65t200Main.avgInvested, 0.9, 'hold rule, Main Market only: the same empty slot waits in cash');
  ok(/10% of the money waited in cash/.test(V.top10t200Main.verdict), 'verdict mentions the average cash share');
  ok(V.hold65t200.turnover > 0 && V.hold65t200.turnover < 0.02, 'unchanged rankings and trends: the same stocks all along — only the small monthly reset of each position to 1/10 trades');
  eq([V.hold65t200.avgHoldings, V.hold65t200.avgInvested], [9, 0.9], 'hold rule buys only within the top 25: the 10th uptrend stock (rank 28) is not bought → that slot waits in cash');
  eq(V.hold65t200x.cagr, V.hold65t200.cagr, 'buy & keep = buy only when no holding ever falls below its average');
  ok(V.top10.avgInvested === 1 && V.hold65.avgInvested === 1, 'existing variants: fully invested (avgInvested 1)');
  eq(L.trendFrom, new Date(recs[0].day * DAY).toISOString().slice(0, 10), 'every stock has a reading from the first date → the gate applies from the start (trendFrom)');
  // readings only from month 4 on (history too short before): ungated slots before, gated after
  const recs2 = recs.map((r, i) => Object.assign({}, r, { ranked: r.ranked.map(x => Object.assign({}, x, { f: { mom12_1: 0.1, above200: i < 4 ? null : x.f.above200 } })) }));
  const L2 = G('_btLabRun')({ recs: recs2, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, ewRets: ew, tasiRets: ew.map(() => 0), costPerSide: 0.00155,
    curW: [0.3, 0.2, 0.35, 0.15, 0], isNomuK: k => k >= 25, iso: d => new Date(d * DAY).toISOString().slice(0, 10), tk: Array.from({ length: 30 }, (_, k) => 'S' + k), splitISO: null, minN: 20 });
  const V2 = Object.fromEntries(L2.variants.map(v => [v.id, v]));
  const exp2 = G('_btSimulate')(P, i => recs2[i], pret, rec => new Map((rec.j < 4 ? rec.ranked.slice(0, 10) : gT(rec)).map(r => [r.k, 0.1])), 1, 0.00155);
  eq([L2.trendFrom, V2.top10t200.cagr], [new Date(recs[4].day * DAY).toISOString().slice(0, 10), cagr(exp2)], 'readings start at month 5 → plain Top-10 slots for 4 months, the trend gate afterwards (trendFrom = that date)');
  ok(L2.notes.some(n => /fewer than half of the stocks had 200 closes/.test(n)), 'the notes say why the first months are not gated');
  // SECTOR CAP variants: permanent, hindsight (built on the trend rule), never re-added as "best Main" picks
  eq(['hold65t200Cap3', 'hold65t200MainCap3'].every(id => V[id] && V[id].group === 'sector' && V[id].hindsight), true, 'the two sector-cap variants are always in the lab');
  eq([V.hold65t200Cap3.cagr, V.hold65t200MainCap3.cagr], [V.hold65t200.cagr, V.hold65t200Main.cagr], 'no sectors known → every stock its own sector → the cap never binds (= the card rule)');
  ok(L.variants.filter(v => v.group === 'main').every(v => !/Cap3/.test(v.id)), 'sector-cap variants are not re-added as hindsight "Main Market" picks');
  ok(L.notes.some(n => /at most 3 of the 10 positions/.test(n) && /never sold because of the cap/.test(n)), 'notes define the sector cap');
  // every stock in ONE sector → at most 3 positions, the other 7 slots wait in cash
  const L3 = G('_btLabRun')({ recs, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, ewRets: ew, tasiRets: ew.map(() => 0), costPerSide: 0.00155,
    curW: [0.3, 0.2, 0.35, 0.15, 0], isNomuK: k => k >= 25, iso: d => new Date(d * DAY).toISOString().slice(0, 10), tk: Array.from({ length: 30 }, (_, k) => 'S' + k), splitISO: null, minN: 20,
    sectorK: () => 'Banking' });
  const V3 = Object.fromEntries(L3.variants.map(v => [v.id, v]));
  eq([V3.hold65t200Cap3.avgHoldings, V3.hold65t200Cap3.avgInvested], [3, 0.3], 'one sector only → 3 positions, 70% waits in cash');
  eq(V3.hold65t200.cagr, V.hold65t200.cagr, 'the card rule itself ignores sectors');
}
// ════════ _btLabRun — guru (fund-manager) rows: permanent, information only, cash until their data exists ════════
{
  // 14 months, 30 stocks (k ≥ 25 Nomu); Combined = 100 − 2k; guru figures from month 3 on (none before)
  const P = 14, recs = [];
  const gOf = (k, i) => i < 3 ? null : { fin: k % 5 === 0 ? 1 : 0, evy: 0.02 * (k % 7) + 0.01, roc: 0.3 - 0.01 * k, shy: 0.1 - 0.003 * k, npy: 0.05 - 0.001 * k, vol: 0.2 + 0.01 * k, ret6: 0.01 * ((k * 7) % 11) - 0.03, rs12: 0.02 * (k % 9),
    ey: 0.1 - 0.002 * k, bp: 0.5 + 0.01 * k, sp: 1 - 0.01 * k, ebitdaEv: 0.1, ocfp: 0.05 + 0.001 * k, vcN: 6, grN: k % 3 === 0 ? 5 : 2, grAv: 7, pePb: 10 + k, cs: k % 4 === 0 ? 1 : 0, csAv: 4 };
  for (let i = 0; i < P; i++) recs.push({ j: i, day: 19000 + i * 30, rows: [], ranked: Array.from({ length: 30 }, (_, k) => ({ k, c: 100 - 2 * k, f: { mom12_1: 0.01 * k, above200: k % 2 ? 1 : 0 }, g: gOf(k, i), comps: [100 - 2 * k, 50, 100 - 2 * k, 50, null] })) });
  const pret = (k, i) => 0.01 * (k % 5) - 0.01;
  const days = recs.map(r => r.day).concat([19000 + P * 30]);
  const ew = recs.map((r, i) => r.ranked.reduce((a, x) => a + pret(x.k, i), 0) / 30);
  const base = { recs, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, ewRets: ew, tasiRets: ew.map(() => 0), costPerSide: 0.00155,
    curW: [0.3, 0.2, 0.35, 0.15, 0], isNomuK: k => k >= 25, iso: d => new Date(d * DAY).toISOString().slice(0, 10), tk: Array.from({ length: 30 }, (_, k) => 'S' + k), splitISO: null, minN: 20 };
  const L = G('_btLabRun')(Object.assign({}, base, { tasiUp: rec => rec.j % 2 === 0 }));
  const V = Object.fromEntries(L.variants.map(v => [v.id, v]));
  const ids = ['guruAcq', 'guruMagic', 'guruTV', 'guruShy', 'guruCons', 'guruGraham', 'guruCanslim', 'tvCard', 'tvCardMain'];
  ok(ids.every(id => V[id] && V[id].group === 'guru'), 'the seven guru rows + the two Trending Value card rows are always in the lab (group guru)');
  ok(ids.slice(0, 7).every(id => !V[id].hindsight) && V.tvCard.hindsight && V.tvCardMain.hindsight, 'guru rows are published rules (not hindsight); the card rows carry the 200-day check (hindsight)');
  ok(L.variants.filter(v => v.group === 'main').every(v => !/^guru|^tvCard/.test(v.id)), 'guru rows are never re-added as hindsight "best Main" picks');
  eq(L.variants.filter(v => v.group === 'main').length, 2, '… the two best-second-half Main picks still come from the other rules');
  const iso3 = base.iso(recs[3].day);
  ok(ids.every(id => V[id].from === iso3), 'each row starts in the first month where half of the stocks have its figures (month 4 here)');
  ok(ids.every(id => V[id].curve.slice(0, 4).every(x => x === 1)), '… and waits in cash before that');
  const yF = (days[P] - days[3]) / 365.25;
  eq(V.guruShy.cagrFrom, Math.round((Math.pow(V.guruShy.curve[P] / V.guruShy.curve[3], 1 / yF) - 1) * 1e4) / 1e4, 'cagrFrom = yearly return from the first month with data');
  // Shareholder yield: Main only, top 10 by SHY (= lowest k), kept while in the top 25 → the 10 stocks 0..9
  const main = i => Object.assign({}, recs[i], { ranked: recs[i].ranked.filter(r => r.k < 25) });
  const sim = pick => G('_btSimulate')(P, main, pret, pick, 1, 0.00155);
  const cg = s => Math.round(G('_btSeriesStats')(s.rets, base.years, P).cagr * 1e4) / 1e4;
  eq(V.guruShy.cagr, cg(sim(rec => rec.j < 3 ? new Map() : new Map(Array.from({ length: 10 }, (_, k) => [k, 0.1])))), 'Shareholder yield = the 10 highest SHY, slots of 1/10, cash before its data');
  // Acquirer's Multiple: non-financials only (k % 5 ≠ 0), highest EVY
  const acqTop = rec => rec.ranked.filter(r => r.k < 25 && r.k % 5 !== 0).sort((a, b) => (b.g.evy - a.g.evy) || (a.k - b.k)).slice(0, 10).map(r => r.k);
  eq(V.guruAcq.cagr, cg(sim((rec, w) => rec.j < 3 ? new Map() : G('_btHoldPickGate')(G('_btGuruOrder')(rec.ranked.filter(r => r.g.fin === 0), r => r.g.evy), w, 10, 25, -Infinity, null, null, 0))), "Acquirer's Multiple = hold-while-top-25 on EVY among non-financials");
  ok(acqTop(recs[5]).every(k => k % 5 !== 0) && acqTop(recs[5]).length === 10, '… never a financial (fin = 1)');
  // CAN SLIM: cash in months when TASI is not above its 200-day average
  const Lno = G('_btLabRun')(base);   // no TASI reading at all → always cash
  eq([Lno.variants.find(v => v.id === 'guruCanslim').avgInvested, Lno.variants.find(v => v.id === 'guruCanslim').cagr], [0, 0], 'CAN SLIM without a TASI reading → never invested');
  ok(V.guruCanslim.avgInvested > 0 && V.guruCanslim.avgInvested < 0.6, 'CAN SLIM invested only in the months TASI is above its 200-day average (every other month here)');
  ok(L.notes.some(n => /Fund-manager rules/.test(n) && /Never used by the score/.test(n)), 'notes describe the guru rows');
  ok(/from \d{4}-\d{2}-\d{2}/.test(V.guruTV.verdict) && /information only/.test(V.guruTV.verdict), 'verdict carries the why text and the first month');
  // no guru figures anywhere (old fixtures / results) → rows simply wait in cash all along
  const L0 = G('_btLabRun')(Object.assign({}, base, { recs: recs.map(r => Object.assign({}, r, { ranked: r.ranked.map(x => Object.assign({}, x, { g: undefined })) })) }));
  ok(ids.every(id => { const v = L0.variants.find(x => x.id === id); return v.from === null && v.cagr === 0 && v.cagrFrom === null; }), 'without guru figures every guru row is all cash (from null), never an error');
}
// ════════ _btTVPick — Trending Value pick rule ════════
{
  const TV = G('_btTVPick');
  // 10 stocks: composite cheapness rises with k (all six ratios increase with k); 6-month return = (k * 3) % 10
  const R = Array.from({ length: 10 }, (_, k) => ({ k, g: { ey: k, bp: k, sp: k, ebitdaEv: k, ocfp: k, shy: k, ret6: ((k * 3) % 10) / 100 }, f: { above200: k === 9 ? 0 : 1 } }));
  const keys = m => [...m.keys()];
  // cheapest 30 % = k 7, 8, 9 (composite percentile ≥ 0.7); by 6-month return: 7 (0.01), 8 (0.04), 9 (0.07) → 9, 8, 7
  eq(keys(TV(R, null, { n: 2 })), [9, 8], 'buys the best 6-month returns among the cheapest 30 %');
  eq(keys(TV(R, null, { n: 2, entryOk: r => r.f.above200 === 1 })), [8, 7], 'entry gate: 9 is below its 200-day average → skipped for the next candidate');
  eq(keys(TV(R, null, { n: 5 })).length, 3, 'only 3 candidates → 2 slots wait in cash');
  eq([...TV(R, null, { n: 5 }).values()].every(v => v === 0.2), true, 'every position is one slot of 1/n');
  // holding k = 5 (cheapest half: percentile 0.55 ≥ 0.5; 6-month return 0.05 → percentile 0.55 ≥ 0.5) is kept; k = 4 (percentile 0.45) sold
  const held = new Map([[5, 0.5], [4, 0.5]]);
  eq(keys(TV(R, held, { n: 2 })), [5, 9], 'keeps a holding still in the cheapest half with a better-half 6-month return; sells the rest; fills with the best candidate');
  const R2 = R.map(r => Object.assign({}, r, { g: Object.assign({}, r.g, { ocfp: null, shy: null, sp: null }) }));
  eq(keys(TV(R2, null, { n: 2 })), [], 'fewer than 4 of the 6 ratios → no composite → nothing bought');
  eq(G('_btTasiAbove200At')(Array.from({ length: 199 }, (_, i) => i), Array(199).fill(1), 1e15), null, 'TASI 200-day test needs 200 closes');
}
// ════════ _btHoldPickGate — sector cap (lab variants only) ════════
{
  const gate = G('_btHoldPickGate');
  // ranks 0..11: sectors A A A A B A C C C C D D; all pass the gate
  const secs = ['A', 'A', 'A', 'A', 'B', 'A', 'C', 'C', 'C', 'C', 'D', 'D'];
  const ranked = secs.map((s, k) => ({ k, c: 90 - k, f: { above200: 1 } }));
  const secOf = k => secs[k];
  const keys = m => [...m.keys()].sort((a, b) => a - b);
  eq(keys(gate(ranked, null, 10, 25, 65, null, null, 25)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'no cap: the 10 best-ranked');
  eq(keys(gate(ranked, null, 10, 25, 65, null, null, 25, secOf, 3)), [0, 1, 2, 4, 6, 7, 8, 10, 11], 'cap 3: 4th and 5th A and 4th C skipped for the next-ranked; only 9 qualify → 1 slot in cash');
  eq(gate(ranked, null, 10, 25, 65, null, null, 25, secOf, 3).size, 9, '… the 10th slot waits in cash (weights stay 1/10)');
  // a kept portfolio already holding 4 of sector A (bought before the cap) keeps them all — the cap only limits buys
  const held = new Map([[0, 0.1], [1, 0.1], [2, 0.1], [3, 0.1]]);
  const g = gate(ranked, held, 10, 25, 65, null, null, 25, secOf, 3);
  eq([[0, 1, 2, 3].every(k => g.has(k)), g.has(5), keys(g)], [true, false, [0, 1, 2, 3, 4, 6, 7, 8, 10, 11]], 'kept holdings are never sold for the cap; no further A bought');
  // a stock with no sector counts as its own sector
  eq(gate(ranked, null, 10, 25, 65, null, null, 25, () => null, 1).size, 10, 'no sector → each stock its own sector (cap never binds)');
  // entry gate still applies before the cap: below-average stocks are not bought and do not use a sector place
  const ranked2 = ranked.map(r => Object.assign({}, r, { f: { above200: r.k === 0 ? 0 : 1 } }));
  eq(keys(gate(ranked2, null, 10, 25, 65, G('_btAbove200'), null, 25, secOf, 3)), [1, 2, 3, 4, 6, 7, 8, 10, 11], 'entry gate first: rank 0 (below average) skipped, A filled by ranks 1–3');
}

// ════════ 12-1 MOMENTUM — one definition (window, cleaned total return, short history) ════════
{
  const days = []; for (let t = D('2023-01-01T07:00:00Z'); t <= D('2024-12-31T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
  const n = days.length, last = days[n - 1] * 1000;
  const tr = days.map((_, i) => 100 * Math.pow(1.001, i));
  const i12 = days.reduce((r, s, i) => s * 1000 <= last - 365 * DAY ? i : r, -1), i1 = days.reduce((r, s, i) => s * 1000 <= last - 30 * DAY ? i : r, -1);
  eq(G('_mom12_1')(days, tr), tr[i1] / tr[i12] - 1, '12-1 momentum = TR(last close ≤ −30 d) ÷ TR(last close ≤ −365 d) − 1');
  const tr2 = tr.slice(); for (let i = i1 + 1; i < n; i++) tr2[i] = tr[i] * 3;
  eq(G('_mom12_1')(days, tr2), G('_mom12_1')(days, tr), 'the latest month is skipped (a jump in the last 30 days does not move it)');
  const tr3 = tr.slice(); tr3[i12] = tr[i12] / 2;
  ok(G('_mom12_1')(days, tr3) !== G('_mom12_1')(days, tr), '… the level a year ago does');
  eq(G('_mom12_1')(days.slice(n - 200), tr.slice(n - 200)), null, 'under a year of history (200 sessions) → null');
  const gap = days.filter(s => s * 1000 < last - 380 * DAY || s * 1000 > last - 350 * DAY);   // 30-day hole around the start point
  eq(G('_mom12_1')(gap, gap.map((_, i) => 100 + i)), null, 'start point more than 10 days before one year ago (data hole) → null');
  // live stock: dividends reinvested + a Yahoo bad tick repaired (_btCleanFor) — exactly _oppFactors().mom12_1
  const closes = days.map((_, i) => 50 + i * 0.02);
  const glitch = closes.slice(); glitch[i12] = closes[i12] * 3;   // one-day glitch exactly on the start date
  const divDay = days[Math.round((i12 + i1) / 2)];
  vm.runInContext(`_divsFor = tk => tk === 'DIV.SR' ? [[${divDay}, 2]] : []; _corpEvVer++;`, ctx);
  const live = { ticker: 'DIV.SR', closes: glitch, timestamps: days, price: closes[n - 1] };
  const plain = { ticker: 'NODIV.SR', closes: closes.slice(), timestamps: days, price: closes[n - 1] };
  const mDiv = G('_momRawFor')(live), mPlain = G('_momRawFor')(plain);
  eq(mPlain, closes[i1] / closes[i12] - 1, 'no dividends, clean prices: momentum = price change over the window');
  ok(Math.abs(mDiv - mPlain) > 0.03 && mDiv > mPlain, `the SAR 2 dividend inside the window is reinvested (${(mDiv * 100).toFixed(1)}% vs ${(mPlain * 100).toFixed(1)}% price only) and the ×3 bad tick on the start date is repaired (else ≈ −60%)`);
  eq(G('_oppFactors')(live).mom12_1, mDiv, 'the radar / factor table use the very same number (_oppFactors().mom12_1)');
  vm.runInContext(`_divsFor = () => []; _corpEvVer++;`, ctx);
}

// ════════ momentum percentile scores (ties averaged, minimum cross-section) ════════
{
  const ps = G('_momPctScores');
  const v = [0.5, 0.1, 0.1, -0.2, null, 0.3, 0.3, 0.3, 0.0, 0.2, -0.1, 0.4];   // 11 values, ties at 0.1 and 0.3
  const exp = v.map(x => x == null ? null : Math.round((v.filter(u => u != null && u < x).length + v.filter(u => u === x).length / 2) / 11 * 100));
  eq(ps(v), exp, 'score = round(100 × (below + ½ equal) ÷ n); null stays null');
  eq([ps(v)[1], ps(v)[2], ps(v)[5], ps(v)[7]], [exp[1], exp[1], exp[5], exp[5]], 'equal momenta share the average rank');
  eq(ps([0.1, 0.2, 0.3]), [null, null, null], 'fewer than 10 stocks with momentum → no scores (a percentile among a handful means nothing)');
}

// ════════ weights: old stored weights, preset, Combined with / without momentum ════════
{
  const pw = G('_parseScoreWeights');
  eq(pw('{"fundamental":30,"technical":0,"buffett":35,"peg":20,"dcf":15}'), { fundamental: 30, technical: 0, buffett: 35, peg: 20, dcf: 15, momentum: 0 }, 'weights stored before momentum existed → momentum 0, the rest kept');
  // DEFAULT-WEIGHTS MIGRATION (2026-12-02): nothing stored → the new Recommended default; anything stored is kept as is
  eq(pw(null), { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }, 'nothing stored → the Recommended default 25/0/10/25/15/25');
  eq(G('_DEFAULT_SCORE_WEIGHTS'), { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }, 'default constant = Recommended (backtest)');
  eq(G('_CLASSIC_SCORE_WEIGHTS'), { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }, 'Classic preset = the defaults before 2026-12-02');
  eq(pw('{"fundamental":30,"technical":20,"buffett":35,"peg":15,"dcf":0,"momentum":0}'), { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }, 'stored OLD default weights are NOT silently switched to the new default');
  eq(pw('{"fundamental":30,"technical":0,"buffett":35,"peg":20,"dcf":15}'), { fundamental: 30, technical: 0, buffett: 35, peg: 20, dcf: 15, momentum: 0 }, 'stored custom weights (owner\'s old 30/0/35/20/15) kept untouched');
  ok(pw(null) !== G('_DEFAULT_SCORE_WEIGHTS'), 'defaults returned as a copy (editing SCORE_WEIGHTS never mutates the default constant)');
  eq(pw('{oops'), pw(null), 'unreadable → defaults');
  eq(pw('[]'), pw(null), 'an array stored → defaults');
  eq(pw('{"fundamental":-5,"technical":"x","buffett":35,"momentum":20}'), { fundamental: 0, technical: 0, buffett: 35, peg: 0, dcf: 0, momentum: 20 }, 'negative / non-numeric → 0');
  const pre = G('_momPresetWeights');
  eq(pre({ fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }), { w: { fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 20 }, mode: 'move' }, 'preset: Technical\'s 20% moves to Momentum');
  eq(pre({ fundamental: 30, technical: 0, buffett: 35, peg: 20, dcf: 15, momentum: 0 }), { w: { fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 20 }, mode: 'default' }, 'preset with Technical already 0 (owner 30/0/35/20/15) → Classic weights with Technical → Momentum (30/0/35/15/0/20)');
  eq(pre({ fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 20 }).mode, 'none', 'already using momentum with Technical 0 → nothing to do');
  eq(pre(G('_DEFAULT_SCORE_WEIGHTS')).mode, 'none', 'the Recommended default already uses momentum instead of Technical → preset does nothing');
  const pf = pre({ fundamental: 0.3, technical: 0, buffett: 0.35, peg: 0.2, dcf: 0.15, momentum: 0 }).w;
  ok(Math.abs(pf.momentum - 0.2) < 1e-12 && Math.abs(pf.peg - 0.15) < 1e-12, 'preset on fractions keeps the fraction scale');
  const lw = G('_btLabMomW');
  eq(lw([0.3, 0.2, 0.35, 0.15, 0, 0]).mode, 'move', 'lab idea for the default weights: Technical → momentum');
  eq(lw([0.3, 0, 0.35, 0.2, 0.15, 0]).w.map(x => Math.round(x * 100)), [30, 0, 35, 15, 0, 20], 'lab idea for the owner\'s weights = what the Settings preset would set');
  const u = lw([0.3, 0, 0.35, 0.15, 0, 0.2]);
  eq([u.mode, u.w.map(x => Math.round(x * 100))], ['undo', [30, 20, 35, 15, 0, 0]], 'weights already using momentum → the lab tests the same weights WITHOUT it');
  // live Combined with a momentum weight: percentile among allData (fake universe of 12 stocks + 1 new listing)
  const days = []; for (let t = D('2023-01-01T07:00:00Z'); t <= D('2024-12-31T07:00:00Z'); t += DAY) days.push(t / 1000);
  const mkS = (tk, g, len) => { const ts = len ? days.slice(days.length - len) : days; return { ticker: tk, closes: ts.map((_, i) => 10 * Math.pow(1 + g, i)), timestamps: ts, price: 1, fundamental: 60, technical: 90, buffett: 60, pegScore: 60, dcfUpside: null }; };
  const uni = Array.from({ length: 12 }, (_, i) => mkS('U' + i + '.SR', 0.0002 * i));
  uni.push(mkS('NEW.SR', 0.01, 200));   // listed < 1 year: no momentum
  ctx.__uni = uni;
  vm.runInContext('var allData = __uni; SCORE_WEIGHTS = { fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 20 };', ctx);
  const top = uni[11], low = uni[0], neu = uni[12];
  eq(G('_momScoreOf')(top), Math.round(11.5 / 12 * 100), 'live momentum score = percentile among the listed stocks (best of 12 → 96)');
  eq(top.momScore, 96, 'd.momScore set on the live stock');
  eq(G('calcCombined')(top), Math.round(60 * 0.3 + 60 * 0.35 + 60 * 0.15 + 96 * 0.2), 'Combined includes momentum × its weight');
  eq(G('calcCombined')(low), Math.round(60 * 0.8 + 4 * 0.2), 'weakest momentum (score 4) pulls Combined down');
  eq([G('_momScoreOf')(neu), G('calcCombined')(neu)], [null, 60], 'no momentum (short history) → left out, the other weights scale up');
  eq(G('calcCombined')(Object.assign({}, top, { technical: 10 })), G('calcCombined')(top), 'a {...copy} of a live stock gets the same momentum (looked up by ticker); Technical weight 0 ignored');
  vm.runInContext('SCORE_WEIGHTS = { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 };', ctx);
  eq(G('calcCombined')(top), Math.round(60 * 0.3 + 90 * 0.2 + 60 * 0.35 + 60 * 0.15), 'momentum weight 0 (default) → Combined exactly as before');
  vm.runInContext('SCORE_WEIGHTS.momentum = 20; SCORE_WEIGHTS.technical = 0;', ctx);
  const so = G('_stockOpportunity')(Object.assign({}, top, { combined: 80, sector: 'Industrial' }), null, { vals: {} });
  ok(so.reasons.some(r => /Made of: .*Momentum 96 \(20%\)/.test(r)), 'radar "Made of" line lists Momentum with its weight');
  ok(so.reasons.some(r => /Made of: Fundamentals 60 \(65%\) · PEG 60 \(15%\)/.test(r)) && !so.reasons.some(r => /Made of: .*Buffett/.test(r)), 'radar "Made of": ONE Fundamentals component (Fundamental 30 % + Buffett 35 % = 65 %), no separate Buffett');
  vm.runInContext('SCORE_WEIGHTS = { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }; allData = undefined;', ctx);
}

// ════════ backtest clones: momentum percentile AMONG THAT DATE'S CLONES, no look-ahead, no live leak ════════
{
  const days = []; for (let t = D('2022-01-02T07:00:00Z'); t <= D('2024-12-30T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
  const tCut = D('2024-03-15T23:59:59Z'), iCut = days.findIndex(s => s * 1000 > tCut) - 1;
  const fy = y => ({ is: { fiscal_date: `${y}-12-31`, revenue: 1000, gross_profit: 400, net_income: 100, operating_income: 150, ebitda: 200, interest_expense: 10 },
    bs: { fiscal_date: `${y}-12-31`, total_assets: 2000, total_liabilities: 1000, total_equity: 1000, long_term_debt: 300, short_term_debt: 50, cash_and_equivalents: 100, current_assets: 600, current_liabilities: 400, ordinary_shares_number: 100 },
    cf: { fiscal_date: `${y}-12-31`, operating_activities: 180, capital_expenditure: -60, free_cash_flow: 120, dividends_paid: -40 } });
  const st = { annual: { is: [fy(2022).is, fy(2021).is], bs: [fy(2022).bs, fy(2021).bs], cf: [fy(2022).cf, fy(2021).cf] } };
  // every path reaches 13.7 at t → same cap / P/E / P/B at t for all stocks (away from round scoring thresholds);
  // "today's" quote (price, cap) is kept identical across scenarios, so the share-count proxy cap ÷ price is too
  const mkB = (k, g, future) => { const base = i => 13.7 * Math.pow(1 + g, i - iCut), c = days.map((_, i) => base(i) * (i > iCut ? future : 1)), pNow = base(days.length - 1);
    return { k, d: { ticker: 'M' + k + '.SR', name: 'M' + k, sector: 'Industrial', isReit: false, closes: c, timestamps: days, price: pNow, mktCap: pNow * 100, rawTwelveData: st }, divs: [], splits: null, sfTl: null, steps: [] }; };
  const run = (future, w) => {
    vm.runInContext(`SCORE_WEIGHTS = ${JSON.stringify(w)};`, ctx);
    const bases = Array.from({ length: 12 }, (_, k) => mkB(k, 0.0003 * (k - 4), future(k)));
    return G('_btScoreDate')(bases, tCut, { dcf: false }).sort((a, b) => a._k - b._k);
  };
  const W = { fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 20 };
  // a live universe that would rank very differently must NOT leak into the clones
  ctx.__liveUni = [{ ticker: 'M0.SR', closes: days.map((_, i) => 10 * Math.pow(1.01, i)), timestamps: days, price: 1 }]
    .concat(Array.from({ length: 11 }, (_, i) => ({ ticker: 'X' + i + '.SR', closes: days.map(() => 10), timestamps: days, price: 10 })));
  vm.runInContext('var allData = __liveUni;', ctx);
  const A = run(() => 1, W);
  const raws = A.map(h => G('_momRawFor')(h));
  eq(A.map(h => h.momScore), G('_momPctScores')(raws), 'each clone\'s momentum score = percentile of its own 12-1 momentum among THIS DATE\'S clones');
  eq(A[0].momScore, Math.round(0.5 / 12 * 100), 'the weakest clone scores 4 — the live universe (where M0.SR would rank first) is never used');
  eq(raws, A.map(h => G('_oppFactors')(h).mom12_1), 'same raw numbers as the factor table\'s mom12_1');
  eq(A[5].combined, Math.round(A[5].fundamental * 0.3 + A[5].buffett * 0.35 + A[5].pegScore * 0.15 + A[5].momScore * 0.2), 'clone Combined includes the per-date momentum with the run\'s weights');
  ok(A[11].combined > A[0].combined, 'stronger past-year rise → higher Combined when momentum is weighted (same fundamentals)');
  const B = run(k => k % 2 ? 0.2 : 3, W);   // the FUTURE (after t): half crash −80 %, half triple
  eq(B.map(h => [h.momScore, h.combined]), A.map(h => [h.momScore, h.combined]), 'NO LOOK-AHEAD: changing every price after t changes no momentum score or Combined at t');
  eq(G('_btRunning'), false, '_btRunning restored');
  const C0 = run(() => 1, { fundamental: 30, technical: 0, buffett: 35, peg: 15, dcf: 0, momentum: 0 });
  ok(C0.every(h => h.combined === C0[0].combined), 'momentum weight 0 → momentum does not touch Combined (identical fundamentals → identical scores)');
  // self-check of the momentum component on engine-like records
  const recs = [{ day: 1, rows: A.map(h => ({ k: h._k, f: { mom12_1: G('_momRawFor')(h) }, comps: [h.fundamental, h.technical, h.buffett, h.pegScore, null, h.momScore] })) }];
  const chk = G('_btCheckMomentum')(recs, 10);
  eq([chk.ok, chk.compared, chk.withMomentum, chk.mismatches], [true, 12, 12, 0], 'momentum self-check passes on the engine\'s numbers');
  recs[0].rows[3].comps[5] += 1;
  eq(G('_btCheckMomentum')(recs, 10).mismatches, 1, '… and catches a score ranked against anything else');
  vm.runInContext('SCORE_WEIGHTS = { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }; allData = undefined;', ctx);
}

// ════════ weight search with momentum as the 6th key ════════
{
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const samples = [];
  for (let dIdx = 0; dIdx < 12; dIdx++) {
    const rows = [];
    for (let k = 0; k < 40; k++) { const c = [0, 1, 2, 3].map(() => Math.round(rnd() * 100)).concat([null, Math.round(rnd() * 100)]); rows.push({ c, r: c[5] / 1000, tk: 'S' + k }); }
    samples.push({ bench: rows.reduce((a, x) => a + x.r, 0) / rows.length, rows });
  }
  const g = G('_btGridSearch')(samples, [0.3, 0.2, 0.35, 0.15, 0, 0]);
  eq(g.combos, 3003, '6 components in 10% steps → 3003 weight sets');
  eq([g.best.w[0], g.best.w[1], g.best.w[2], g.best.w[3], g.best.w[5] > 0], [0, 0, 0, 0, true], 'returns driven by momentum → the search puts weight only on Momentum among available components');
  ok(g.best.oos > g.current.oos, '… and that set also wins out-of-sample on the synthetic data');
  eq(g.equal.w.map(x => +x.toFixed(6)), Array(6).fill(+(1 / 6).toFixed(6)), 'equal weights = 1/6 each');
  eq(JSON.stringify(G('_btGridSearch')(samples, [0.3, 0.2, 0.35, 0.15, 0, 0])), JSON.stringify(g), 'deterministic');
}

// ════════ market filters — indicators use data up to the rebalance date only ════════
{
  const days = []; for (let t = D('2022-01-02T07:00:00Z'); t <= D('2024-12-30T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
  const t = D('2024-03-31T23:59:59Z'), iT = days.findIndex(s => s * 1000 > t) - 1;
  const px = days.map((_, i) => 1000 + i);
  const fut = px.map((v, i) => i > iT ? v * 0.1 : v);    // the future: −90 %
  const a = G('_btTasiTrendAt')(days, px, t), b = G('_btTasiTrendAt')(days, fut, t);
  const k = days.reduce((r, s, i) => s * 1000 <= days[iT] * 1000 - 365 * DAY ? i : r, -1);
  eq(a.r, px[iT] / px[k] - 1, 'TASI 12-month trend = last close ≤ t ÷ the close a year before it − 1');
  eq(b, a, 'NO LOOK-AHEAD: TASI trend at t unchanged by later closes');
  eq(G('_btTasiTrendAt')(days.slice(0, 200), px.slice(0, 200), D('2022-10-01')), null, 'under a year of TASI history → no reading');
  eq(G('_btTasiTrendAt')(days, px, D('2025-03-01')), null, 'latest TASI close more than 7 days old → no reading');
  const series = Array.from({ length: 25 }, (_, q) => ({ ts: days, c: days.map((_, i) => 100 + (q < 15 ? i : -i) * 0.05) }));
  const br = G('_btBreadth200At')(series, t, 20);
  eq([br.n, br.v], [25, 15 / 25], 'breadth = share of stocks above their own 200-day average (15 rising of 25)');
  const seriesF = series.map(s => ({ ts: s.ts, c: s.c.map((v, i) => i > iT ? v * 5 : v) }));
  eq(G('_btBreadth200At')(seriesF, t, 20), br, 'NO LOOK-AHEAD: breadth at t unchanged by later closes');
  eq(G('_btBreadth200At')(series.slice(0, 10), t, 20), null, 'fewer than 20 stocks with 200 days → no reading');
  const S = days.map((s, i) => ({ t: s * 1000, v: 10 + (i % 50) }));
  const e1 = G('_btExpPctileAt')(S, t, 250);
  const past = S.filter(x => x.t <= t), cur = past[past.length - 1].v;
  eq([e1.n, e1.pct], [past.length, past.filter(x => x.v <= cur).length / past.length], 'market P/E percentile vs its own PAST readings only (expanding window, at-or-below rule)');
  eq(G('_btExpPctileAt')(S.map(x => x.t > t ? { t: x.t, v: 999 } : x), t, 250), e1, 'NO LOOK-AHEAD: later P/E readings do not change the percentile at t');
  eq(G('_btExpPctileAt')(S, D('2022-06-01'), 250), null, 'fewer than 250 readings → no reading');
  eq(G('_btMktPESeries')(new Map([['b', { t: 2, pe: 15 }], ['a', { t: 1, pe: 14 }], ['c', { t: 3, pe: null }], ['d', { t: 4, pe: -3 }]])), [{ t: 1, v: 14 }, { t: 2, v: 15 }], 'P/E series from the market history: positive readings, ascending');
  const ind = G('_btMarketIndicators')({ recs: [{ day: Math.floor(t / DAY) }], tOf: d => (d + 1) * DAY - 1, series, tasiT: days, tasiC: px, recon: new Set([Math.floor(days[iT] * 1000 / DAY)]), peS: S });
  eq([ind[0].tasi12 != null, ind[0].tasiRecon, ind[0].br200, ind[0].pePct != null], [true, true, 0.6, true], 'indicators per rebalance date; a TASI reading on a rebuilt day is flagged');
}

// ════════ market filters — overlay simulation (cash, half exposure, switches) ════════
{
  const P = 12, recs = [];
  for (let i = 0; i < P; i++) recs.push({ j: i, day: 19000 + i * 30, rows: [], ranked: Array.from({ length: 20 }, (_, k) => ({ k, c: 90 - k })) });
  const pret = () => 0.02;   // every stock +2 % a month
  const days = recs.map(r => r.day).concat([19000 + P * 30]);
  const ind = recs.map((r, i) => ({ tasi12: i < 6 ? -0.1 : 0.1, br200: i < 6 ? 0.3 : 0.7, pePct: i < 3 ? null : 0.9, pe: 15, tasiRecon: false }));
  const M = G('_btMarketOverlay')({ recs, P, pret, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, costPerSide: 0, isNomuK: () => false,
    iso: d => new Date(d * DAY).toISOString().slice(0, 10), splitISO: null, topN: 10, buyThreshold: 75, ind });
  const get = (b, r, c) => M.rows.find(x => x.base === b && x.rule === r && x.cash === c);
  const r4 = x => Math.round(x * 1e4) / 1e4;
  eq(get('top10', 'none', 0).cum, r4(Math.pow(1.02, 12) - 1), 'no filter = the plain strategy (12 × +2 %)');
  const tt = get('top10', 'tasiTrend', 0);
  eq([tt.investedMonths, tt.switches, tt.cum], [6, 1, r4(Math.pow(1.02, 6) - 1)], 'TASI-trend filter: cash for the 6 down months (0 %), invested for 6, one switch');
  ok(get('top10', 'tasiTrend', 0.03).cum > tt.cum, 'cash earning 3 %/yr adds to the filtered line');
  const pe = get('top10', 'pe', 0);
  eq([pe.investedMonths, pe.unknown], [3, 3], 'P/E filter: 3 months without a reading stay invested, then cash (P/E in its top 30 %)');
  const dial = get('top10', 'dial', 0);
  eq([dial.investedMonths, dial.avgExposure, dial.cum], [12, 0.75, r4(Math.pow(1.01, 6) * Math.pow(1.02, 6) - 1)], 'risk dial: half invested while trend and breadth are both down (+1 %), full afterwards');
  eq(get('buy', 'none', 0).avgHoldings, 16, 'BUY-all base: every stock with score ≥ 75');
  ok(M.verdict && typeof M.verdict.text === 'string' && M.verdict.text.length > 20 && M.hindsight === true, 'plain verdict produced; filters flagged as hindsight');
  const sim = G('_btSimulate')(2, i => ({ i }), () => 0, () => new Map(), 1, 0, () => 0.01);
  eq(sim.rets.map(x => +x.toFixed(12)), [0.01, 0.01], '_btSimulate: money in cash earns cashRet(i) when given');
}

// ════════ market composites rebuilt with EXPANDING windows (Valuation Score / Trend Gauge) ════════
{
  const t0 = D('2023-01-01T07:00:00Z');
  // 400 daily rows: P/E falls steadily (cheapest at the end), breadth rises (strongest at the end), P/B flat-ish noise
  const rows = Array.from({ length: 400 }, (_, i) => ({ t: t0 + i * DAY, pe: 30 - i * 0.05, pb: 2 + ((i * 7) % 11) / 10, ps: null, dy: 0.02 + i * 0.00005, cape: null, br50: 0.2 + i * 0.001, br200: 0.3 + i * 0.001, hl52: null }));
  const tA = t0 + 300 * DAY + 3600e3;
  const ex = G('_btMktExpandingScores');
  const a = ex(rows, tA, 120);
  eq(a.f.pe, 1 - 1 / 301, 'P/E at its lowest so far → cheapness 1 − 1/n (ranked only against the 301 readings up to t)');
  eq(a.f.br200, 1, 'breadth at its highest so far → 1');
  eq(a.f.dy, 1, 'dividend yield at its highest so far → 1 (high yield = cheap)');
  eq([a.f.ps, a.f.hl52], [null, null], 'missing component → null (left out of the average)');
  eq(a.val, (a.f.pe + a.f.pb + a.f.dy) / 3, 'Valuation Score = mean of the available P/E, P/B, P/S, dividend-yield scores');
  eq(a.trend, (a.f.br50 + a.f.br200) / 2, 'Trend Gauge = mean of the available breadth / 52-week scores');
  eq(ex(rows.slice(0, 301), tA, 120), a, 'NO LOOK-AHEAD: truncating the history after t leaves the scores at t unchanged');
  eq(ex(rows.map((r, i) => i > 300 ? Object.assign({}, r, { pe: 1, br200: 0, pb: 99 }) : r), tA, 120), a, 'NO LOOK-AHEAD: changing every later reading leaves them unchanged');
  ok(ex(rows.map((r, i) => i === 10 ? Object.assign({}, r, { pb: 99 }) : r), tA, 120).f.pb !== a.f.pb, '… while an earlier reading does change them');
  eq(ex(rows, t0 + 100 * DAY, 120).val, null, 'fewer than 120 readings per component → no score');
  eq(ex(rows, t0 - DAY, 120), null, 'before the first reading → null');
  eq(ex(rows, t0 + 450 * DAY, 120), null, 'latest reading more than 10 days old → null');
  eq(G('_btMktRows')(new Map([['b', { t: 2, pe: 1 }], ['a', { t: 1, pe: 2 }], ['x', { t: NaN }]])).map(r => r.t), [1, 2], 'market history map → ascending rows');
  const ind = G('_btMarketIndicators')({ recs: [{ day: Math.floor(tA / DAY) }], tOf: d => (d + 1) * DAY - 1, series: [], tasiT: [], tasiC: [], recon: null, peS: null, mktRows: rows });
  eq([ind[0].val != null, ind[0].trend != null], [true, true], 'indicators carry the rebuilt Valuation Score and Trend Gauge');
  // overlay rules on them
  const P = 4, recs = Array.from({ length: P }, (_, i) => ({ j: i, day: 19000 + i * 30, rows: [], ranked: Array.from({ length: 12 }, (_, k) => ({ k, c: 90 - k })) }));
  const days = recs.map(r => r.day).concat([19000 + P * 30]);
  const ind2 = [{ val: 0.8, trend: 0.2 }, { val: 0.3, trend: 0.1 }, { val: null, trend: 0.6 }, { val: null, trend: null }].map(x => Object.assign({ tasi12: null, br200: null, pePct: null, pe: null, tasiRecon: false }, x));
  const M = G('_btMarketOverlay')({ recs, P, pret: () => 0.01, curveDays: days, years: (days[P] - days[0]) / 365.25, nComplete: P, costPerSide: 0, isNomuK: () => false,
    iso: d => new Date(d * DAY).toISOString().slice(0, 10), splitISO: null, topN: 10, buyThreshold: 75, ind: ind2, bench3: [0.01, 0.02, 0.03, null], bench12: [null, null, null, null] });
  const get = (b, r, c) => M.rows.find(x => x.base === b && x.rule === r && x.cash === c);
  eq([get('top10', 'val', 0).investedMonths, get('top10', 'val', 0).unknown], [3, 2], 'Valuation rule: invested when ≥ 0.5, cash below, no reading → invested');
  eq(get('top10', 'trend', 0).investedMonths, 2, 'Trend rule: cash in the two weak months');
  eq(get('top10', 'graded', 0).avgExposure, Math.round((0.5 + 0.2 + 0.6 + 1) / 4 * 1e4) / 1e4, 'graded exposure = (Valuation + Trend) ÷ 2; one missing → the other; none → fully invested');
  const pv = M.predict.find(x => x.id === 'val');
  eq([pv.h3.n, pv.h3.rho, pv.h12.n], [2, null, 0], 'prediction table: pairs = months with both a reading and a forward return; < 3 pairs → no correlation');
}

// ════════ ONE live rank — identical ordering to the backtest (Combined desc, ties by ticker) ════════
{
  // the backtest's ranking line must use the shared comparator (so the two can never drift apart)
  const inner = extractFunction('_btRunInner');
  ok(/rows\.filter\(r => r\.s\)\.sort\(\(a, b\) => _combinedOrder\(a\.c, tk\[a\.k\], b\.c, tk\[b\.k\]\)\)/.test(inner), '_btRunInner ranks each date with _combinedOrder (Combined desc, ticker tie-break)');
  // synthetic universe with many ties, shuffled order, delisted / unscored stocks
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tks = Array.from({ length: 60 }, (_, i) => String(1010 + ((i * 37) % 97) * 10) + '.SR');
  const uni = tks.map((tk, i) => ({ ticker: tk, combined: 50 + Math.floor(rnd() * 8) }));   // scores 50–57: lots of ties
  uni.push({ ticker: '9999.SR', combined: 99, _delisted: true }, { ticker: '1000.SR', combined: null }, { ticker: '1001.SR', combined: NaN }, { ticker: '1002.SR' });
  const L = G('_liveRankList')(uni);
  // reference: the backtest's ORIGINAL inline rule — (b.c − a.c) || byTk — on index rows
  const rows = uni.filter(d => !d._delisted && Number.isFinite(d.combined)).map(d => ({ k: uni.indexOf(d), c: d.combined }));
  const tkArr = uni.map(d => d.ticker), byTk = (a, b) => tkArr[a] < tkArr[b] ? -1 : tkArr[a] > tkArr[b] ? 1 : 0;
  const ref = rows.slice().sort((a, b) => (b.c - a.c) || byTk(a.k, b.k)).map(r => tkArr[r.k]);
  eq(L.map(x => x.tk), ref, 'live rank order = the backtest ranking (Combined desc, ties by ticker string)');
  eq(L.map(x => x.rank), L.map((x, i) => i + 1), 'ranks are 1-based and consecutive');
  ok(L.every((x, i) => i === 0 || L[i - 1].c > x.c || (L[i - 1].c === x.c && L[i - 1].tk < x.tk)), 'equal scores → lower ticker first');
  eq(L.length, 60, 'delisted, null / NaN / missing Combined are not ranked');
  eq(G('_liveRankList')(uni.slice().reverse()).map(x => x.tk), ref, 'input order does not matter (deterministic)');
  // refresh writes d.liveRank / d.liveRankN on allData; unranked stocks → null
  ctx.__rankUni = uni;
  vm.runInContext('var allData = __rankUni;', ctx);
  G('_liveRankRefresh')();
  eq([uni.find(d => d.ticker === ref[0]).liveRank, uni.find(d => d.ticker === ref[59]).liveRank, uni[0].liveRankN], [1, 60, 60], 'refresh sets d.liveRank (1 … N) and d.liveRankN on every ranked stock');
  eq([uni[60].liveRank, uni[61].liveRankN], [null, null], 'delisted / unscored stocks → liveRank null');
  { const r = G('_liveRankOf')(Object.assign({}, uni.find(d => d.ticker === ref[4]))); eq([r.rank, r.n], [5, 60], 'a {...copy} of a stock is looked up by ticker'); }
  uni.find(d => d.ticker === ref[59]).combined = 100;   // a score change → re-rank on the next refresh
  G('_liveRankRefresh')();
  eq(uni.find(d => d.ticker === ref[59]).liveRank, 1, 'ranks follow Combined changes on the next refresh');
  vm.runInContext('_btRunning = true;', ctx);
  uni.find(d => d.ticker === ref[1]).combined = 101;
  G('_liveRankRefresh')();
  ok(uni.find(d => d.ticker === ref[1]).liveRank !== 1, 'never re-ranked while the backtest is scoring a past date');
  vm.runInContext('_btRunning = false; allData = undefined;', ctx);
}

// ════════ 📋 Strategy card — hold while viable on the live rank (synthetic portfolio only) ════════
{
  const norm = G('_stratCfgNorm'), ev = G('_stratEvaluate'), lab = G('_stratLabel'), st = G('_stratStatus');
  eq(norm(null), { keepRank: 25, keepScore: 65, slots: 10, mainOnly: false, trend: 'entry' }, 'defaults 25 / 65 / 10, Main Market off, trend rule: buy only above the 200-day average');
  eq(norm({ keepRank: '30', keepScore: 70, slots: 8, mainOnly: true, trend: 'entryExit' }), { keepRank: 30, keepScore: 70, slots: 8, mainOnly: true, trend: 'entryExit' }, 'valid settings kept (numbers from inputs as strings)');
  eq(norm({ keepRank: 25, keepScore: 65, slots: 10, mainOnly: false }).trend, 'entry', 'LEGACY settings saved before the trend rule (no trend key) → the default \'entry\'');
  eq([norm({ trend: 'off' }).trend, norm({ trend: 'exit' }).trend, norm({ trend: 1 }).trend, norm({ trend: null }).trend], ['off', 'entry', 'entry', 'entry'], 'trend: off kept; unknown values → entry');
  eq(norm({ keepRank: 5, slots: 10 }).keepRank, 10, 'keep-rank below the number of positions is raised to it (a fresh buy must not be a sell signal)');
  eq(norm({ keepRank: -1, keepScore: 'x', slots: 0, mainOnly: 'yes' }), { keepRank: 25, keepScore: 65, slots: 10, mainOnly: false, trend: 'entry' }, 'invalid values → defaults; Main Market only needs a real true');
  eq(norm({ keepRank: '', keepScore: null }), norm(null), 'empty inputs → defaults (not 0)');
  // persistence (localStorage stub)
  vm.runInContext('var __touched = []; function _setTouch(...k) { __touched.push(...k); }', ctx);   // a saved change is marked for the other devices
  vm.runInContext(`var __ls = {}; localStorage = { getItem: k => (k in __ls ? __ls[k] : null), setItem: (k, v) => { __ls[k] = String(v); }, removeItem: k => { delete __ls[k]; } };`, ctx);
  eq(G('_stratCfg')(), Object.assign(norm(null), { mainOnly: true }), 'nothing stored → defaults, Main Market only ON (default since 2026-12-05)');
  G('_stratCfgSave')({ keepRank: 20, keepScore: 60, slots: 8, mainOnly: true });
  eq([...G('__touched')], ['strat'], 'saving the card settings marks them for the other devices; reading them does not');
  eq([JSON.parse(G('__ls')['tasi_strategy_cfg']), G('_stratCfg')()], [{ keepRank: 20, keepScore: 60, slots: 8, mainOnly: true, trend: 'entry', mv: 1 }, { keepRank: 20, keepScore: 60, slots: 8, mainOnly: true, trend: 'entry' }], 'settings saved to localStorage tasi_strategy_cfg and read back (trend default added)');
  G('_stratCfgSave')({ keepRank: 25, keepScore: 65, slots: 10, trend: 'off' });
  eq(G('_stratCfg')().trend, 'off', 'trend mode saved and read back');
  vm.runInContext(`__ls['tasi_strategy_cfg'] = JSON.stringify({ keepRank: 30, keepScore: 60, slots: 10, mainOnly: false });`, ctx);
  eq(G('_stratCfg')(), { keepRank: 30, keepScore: 60, slots: 10, mainOnly: true, trend: 'entry' }, 'a config stored by a previous version keeps its thresholds, gets trend \'entry\' and the new default Main Market only');
  G('_stratCfgSave')({ keepRank: 30, keepScore: 60, slots: 10, mainOnly: false });
  eq(G('_stratCfg')().mainOnly, false, 'Main Market only switched OFF after the change (saved with mv: 1) stays off');
  vm.runInContext(`__ls['tasi_strategy_cfg'] = '{oops';`, ctx);
  eq(G('_stratCfg')(), Object.assign(norm(null), { mainOnly: true }), 'unreadable stored settings → defaults (Main Market only on)');
  vm.runInContext(`localStorage = { getItem: () => null, setItem() {}, removeItem() {} };`, ctx);
  eq(st(26, 80, null).fails.map(f => f.txt), ['rank 26 > 25'], 'out of the top 25 → which condition: rank');
  eq(st(3, 64, null).fails.map(f => f.txt), ['score 64 < 65'], 'below 65 → which condition: score');
  eq([st(25, 65, null).viable, st(null, 70, null).noScore], [true, true], 'rank 25 with score 65 is still viable (≤ / ≥); no rank → no score');

  // a ranked universe: 40 stocks, scores 90 … with ties, two Nomu (9xxx) near the top
  const tks = Array.from({ length: 40 }, (_, i) => (i === 1 ? '9501' : i === 4 ? '9502' : String(1010 + i * 10)) + '.SR');
  const uni = tks.map((tk, i) => ({ ticker: tk, name: 'Co ' + tk, combined: 90 - Math.floor(i * 0.8), isNomu: tk.startsWith('95') }));
  const ranked = G('_liveRankList')(uni);
  const rOf = tk => ranked.find(r => r.tk === tk);
  const at = rk => ranked[rk - 1].tk;
  const H = (id, tk, kind) => ({ id, name: 'H ' + id, ticker: tk || '', kind: kind || 'stock' });
  const OFF = { trend: 'off' };   // the rule without the trend check = the lab's _btHoldPick (scenarios below)
  // scenario 1 (strong market — 26+ stocks score ≥ 65, so "out of the top 25" can happen with a good score):
  // one keep, a rank-only and a rank+score sell signal, gold + fund outside, an unknown ticker
  const R2 = ranked;
  eq([rOf(at(31)).c >= 65, rOf(at(40)).c < 65], [true, true], '(set-up: rank 31 still scores ≥ 65, rank 40 does not)');
  const hold1 = [H('a', at(3)), H('b', at(31)), H('d', at(40)), H('g', '', 'gold'), H('f', '', 'fund'), H('x', '7777.SR')];
  const E1 = ev(R2, hold1, OFF, tk => uni.find(d => d.ticker === tk));
  eq(E1.keep.map(s => s.id), ['a'], 'keep: the rank-3 stock with a high score');
  eq(E1.sell.map(s => [s.id, s.fails.map(f => f.k)]), [['b', ['rank']], ['d', ['rank', 'score']]], 'sell signals in rank order, each saying WHICH condition failed');
  eq(lab(E1.byId.get('b'), null), `⚠ Sell signal — rank 31 > 25 (still a Buy at ${rOf(at(31)).c}, but the rule keeps only the top 25)`, 'label: out of the top 25 — and says the score itself is still a Buy');
  eq(lab(E1.byId.get('a'), null), '✅ Keep · rank #3', 'label: keep with rank');
  eq(lab(E1.byId.get('d'), null), `⚠ Sell signal — rank 40 > 25 & score ${rOf(at(40)).c} < 65`, 'label: both conditions joined');
  eq([E1.outside.map(o => o.id), E1.noScore.map(o => [o.id, o.why])], [['g', 'f'], [['x', 'not in the screener']]], 'gold / fund outside the stock strategy; unknown ticker → no score');
  eq([E1.kept, E1.free], [1, 9], 'free slots = 10 − kept');
  eq(E1.buys.map(r => r.tk), R2.filter(r => r.tk !== at(3)).slice(0, 9).map(r => r.tk), 'buys = the best-ranked stocks not held');
  eq(E1.byId.get('x').status, 'noscore', 'byId covers no-score holdings');
  // the SAME decisions as the backtest's _btHoldPick (hold65 variant) on the same ranking
  const holdPick = G('_btHoldPick');
  const sameAsBacktest = (R, held, label) => {
    const E = ev(R, held, OFF, () => null);
    const w = new Map(held.filter(h => h.kind === 'stock' && R.some(r => r.tk === h.ticker)).map(h => [h.ticker, 0.1]));
    const tgt = holdPick(R.map(r => ({ k: r.tk, c: r.c })), w, 10, 25, 65);
    eq([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort(), [...tgt.keys()].sort(), label);
  };
  sameAsBacktest(R2, hold1, 'kept + bought = exactly the backtest rule\'s target portfolio (scenario 1)');
  // scenario 2: weak market — the best stocks score < 65: a held top-ranked stock re-qualifies (kept), like the backtest
  const weak = uni.map((d, i) => ({ ...d, combined: 64 - Math.floor(i * 0.5) }));
  const RW = G('_liveRankList')(weak);
  const hold2 = [H('e', RW[1].tk), H('y', RW[19].tk), H('z', RW[30].tk)];
  const E2 = ev(RW, hold2, OFF, () => null);
  eq([E2.byId.get('e').status, E2.byId.get('e').requal, E2.byId.get('y').status, E2.byId.get('z').status], ['keep', true, 'sell', 'sell'], 'score < 65 but still among the best-ranked picks → kept (re-qualifies); rank-20 and rank-31 holdings get sell signals');
  ok(/^✅ Keep · rank #2 — score \d+ < 65, but still one of the best-ranked stocks for a free slot$/.test(lab(E2.byId.get('e'), null)), 'requalify label explains why');
  eq(lab(E2.byId.get('y'), null), `⚠ Sell signal — score ${RW[19].c} < 65`, 'label: inside the top 25 but below 65 (weak market)');
  eq(E2.free, 9, '… the re-qualified holding fills one of the 10 slots');
  sameAsBacktest(RW, hold2, 'same as the backtest rule in a weak market');
  // scenario 3: 12 viable holdings → only the 10 best-ranked kept; no free slot; next in line listed
  const hold3 = Array.from({ length: 12 }, (_, i) => H('h' + i, at(i + 1)));
  const E3 = ev(ranked, hold3, OFF, () => null);
  eq([E3.kept, E3.free, E3.buys.length, E3.sell.map(s => s.rank), E3.sell.every(s => s.over)], [10, 0, 0, [11, 12], true], 'over the 10-position limit: ranks 11 and 12 get a sell signal');
  eq(E3.next.map(r => r.rank), [13, 14, 15], 'no free slot → the next 3 best-ranked stocks not held are shown');
  ok(lab(E3.byId.get('h10'), null).startsWith('⚠ Sell signal — over 10 positions'), 'over-limit label');
  sameAsBacktest(ranked, hold3, 'same as the backtest rule with too many viable holdings');
  // random portfolios: always the backtest rule's target set
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let agree = 0;
  for (let t = 0; t < 40; t++) {
    const u = tks.map(tk => ({ ticker: tk, combined: 40 + Math.floor(rnd() * 45) }));
    const R = G('_liveRankList')(u);
    const held = tks.filter(() => rnd() < 0.25).map((tk, i) => H('r' + i, tk));
    const E = ev(R, held, OFF, () => null);
    const tgt = holdPick(R.map(r => ({ k: r.tk, c: r.c })), new Map(held.map(h => [h.ticker, 1 / Math.max(1, held.length)])), 10, 25, 65);
    if (JSON.stringify([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort()) === JSON.stringify([...tgt.keys()].sort())) agree++;
  }
  eq(agree, 40, '40 random portfolios: the card\'s keep + buy list always equals the backtest rule\'s portfolio');
  // Main Market only: Nomu skipped as buy candidates (and as next in line); keep rule unchanged
  const E4 = ev(ranked, [H('n', '9502.SR')], { mainOnly: true, trend: 'off' }, () => null);
  eq([E4.byId.get('n').status, E4.buys.some(r => /^9\d{3}\.SR$/.test(r.tk)), E4.buys.length], ['outside', false, 10], 'Main Market only: no Nomu buy suggestions; a held Nomu stock is outside the strategy (no slot, no sell signal)');
  ok(/Main Market only/.test(lab(E4.byId.get('n'), null)), 'held Nomu stock label says why it is outside');
  // Main Market only = ranks WITHIN the Main Market (the backtest's Main variants): random portfolios equal the
  // backtest rule run on the Main-only rows
  {
    let s2 = 11; const r2 = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
    let agreeM = 0;
    for (let t = 0; t < 30; t++) {
      const u = tks.map(tk => ({ ticker: tk, combined: 40 + Math.floor(r2() * 45) }));
      const R = G('_liveRankList')(u);
      const held = tks.filter(tk => !/^9\d{3}\.SR$/.test(tk) && r2() < 0.25).map((tk, i) => H('m' + i, tk));
      const E = ev(R, held, { mainOnly: true, trend: 'off' }, () => null);
      const RM = R.filter(r => !/^9\d{3}\.SR$/.test(r.tk));
      const tgt = holdPick(RM.map(r => ({ k: r.tk, c: r.c })), new Map(held.map(h => [h.ticker, 1 / Math.max(1, held.length)])), 10, 25, 65);
      if (JSON.stringify([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort()) === JSON.stringify([...tgt.keys()].sort())) agreeM++;
    }
    eq(agreeM, 30, 'Main Market only: 30 random portfolios equal the backtest rule on Main-Market ranks');
    const RR = G('_liveRankList')(tks.map(tk => ({ ticker: tk, combined: 60 })));
    const EM = ev(RR, [], { mainOnly: true, trend: 'off' }, () => null);
    ok(EM.buys.every((r, i) => r.rank === i + 1 && !/^9\d{3}\.SR$/.test(r.tk)), 'Main Market only: suggested buys carry Main-Market ranks 1, 2, 3, …');
  }
  eq(ev(ranked, [], { mainOnly: false, trend: 'off' }, () => null).buys.slice(0, 2).map(r => r.tk), [at(1), at(2)], 'without the toggle the Nomu #2 is suggested');
  ok(at(2) === '9501.SR' && !ev(ranked, [], { mainOnly: true, trend: 'off' }, () => null).buys.some(r => r.tk === '9501.SR'), '… and with it, it is not');
  // duplicates and a delisted stock
  const E5 = ev(ranked, [H('p', at(2)), H('q', at(2))], OFF, tk => ({ ticker: tk, _delisted: tk === '8888.SR' }));
  eq([E5.byId.get('p').status, E5.byId.get('q').status, E5.kept], ['keep', 'dup', 1], 'the same ticker held twice counts as one position');
  eq(ev(ranked, [H('s', '8888.SR')], null, tk => ({ ticker: tk, _delisted: true })).noScore[0].why, 'suspended / no recent quote', 'delisted holding → no score with the reason');
  // ── trend rule (default 'entry'; 'entryExit'; 'off') ──
  // uptrend (above its 200-day average) for every 3rd rank: ranks 1, 4, 7, …; rank 2 has NO reading (< 200 closes)
  const trOf = r => r.rank === 2 ? { above: null, pct: null, sma: null } : { above: (r.rank - 1) % 3 === 0, pct: (r.rank - 1) % 3 === 0 ? 0.06 : -0.12, sma: 10 };
  const ranked3 = ranked.map(r => Object.assign({}, r, { trend: trOf(r) }));
  const up = r => r.trend && r.trend.above === true;
  // entry: buy candidates = top-25 stocks above their average; the keep rule is unchanged
  const ET = ev(ranked3, [H('a', at(3)), H('b', at(5))], null, () => null);
  eq(ET.cfg.trend, 'entry', 'default trend mode: entry');
  eq([ET.byId.get('a').status, ET.byId.get('b').status], ['keep', 'keep'], 'entry: holdings below their 200-day average are KEPT (the rule only gates new buys)');
  eq(lab(ET.byId.get('a'), ET.cfg), '✅ Keep · rank #3 — below its 200-day average (−12%), but the trend rule only decides new buys', 'keep label says it is below its average but kept');
  eq(ET.buys.map(r => r.rank), [1, 4, 7, 10, 13, 16, 19, 22], 'entry: the 8 free slots get only top-25 stocks ABOVE their average (ranks 1, 4, 7 … 22)');
  ok(ET.buys.every(r => r.trend && r.trend.above === true), '… each buy carries its trend reading');
  eq(ET.cashSlots, 0, '8 qualifying candidates for 8 free slots → none in cash');
  eq(ET.waiting.map(r => r.rank), [2, 6, 8, 9, 11], 'waiting = the top-25 stocks skipped because they are not (yet) in an uptrend — rank 2 has no reading; the held 3 and 5 are not listed');
  const ET2 = ev(ranked3, [], null, () => null);
  eq([ET2.free, ET2.cashSlots, ET2.buys.map(r => r.rank)], [9, 1, [1, 4, 7, 10, 13, 16, 19, 22, 25]], 'empty portfolio: only 9 top-25 stocks are in an uptrend → 9 buys, 1 slot stays in cash');
  eq(ET2.waiting.map(r => [r.rank, r.trend.above]), [[2, null], [3, false], [5, false], [6, false], [8, false]], 'waiting list: the best-ranked top-25 stocks NOT in an uptrend (no reading included), up to 5, with their reading');
  // same decisions as the lab's gated rule (_btHoldPickGate, buyRank = keep rank) on the same ranking
  const gatePick = G('_btHoldPickGate');
  const sameAsGate = (R, held, cfg, label) => {
    const E = ev(R, held, cfg, () => null);
    const w = new Map(held.filter(h => h.kind === 'stock' && R.some(r => r.tk === h.ticker)).map(h => [h.ticker, 0.1]));
    const g = r => r.trend && r.trend.above === true ? 1 : 0;
    const rows = R.map(r => ({ k: r.tk, c: r.c, f: { above200: g(r) } }));
    const okF = x => x.f.above200 === 1;
    const tgt = gatePick(rows, w, 10, 25, 65, okF, cfg && cfg.trend === 'entryExit' ? okF : null, 25);
    eq([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort(), [...tgt.keys()].sort(), label);
    eq(E.cashSlots, 10 - tgt.size, label + ' — cash slots = slots the lab leaves in cash');
  };
  sameAsGate(ranked3, [H('a', at(3)), H('b', at(5))], null, 'entry: kept + bought = the lab\'s "buy only above the 200-day average" portfolio');
  sameAsGate(ranked3, [], null, 'entry, empty portfolio: same as the lab rule (incl. the cash slot)');
  // entryExit: a holding below its average gets a sell signal (and is not re-bought)
  const EX = ev(ranked3, [H('a', at(3)), H('u', at(4)), H('n', at(2))], { trend: 'entryExit' }, () => null);
  eq([EX.byId.get('a').status, EX.byId.get('u').status, EX.byId.get('n').status], ['sell', 'keep', 'keep'], 'entryExit: below its average → sell signal; above → keep; no reading (< 200 closes) is never a reason to sell');
  eq(EX.byId.get('a').fails.map(f => f.k), ['trend'], '… the failed condition is the trend');
  eq(lab(EX.byId.get('a'), EX.cfg), '⚠ Sell signal — below its 200-day average (−12%) — your rule buys and keeps only stocks in an uptrend', 'trend sell label');
  eq(st(3, 80, { trend: 'entry' }, { above: false, pct: -0.1 }).viable, true, 'entry mode: a stock below its average stays viable');
  eq(st(3, 80, { trend: 'entryExit' }, { above: false, pct: -0.1 }).fails.map(f => f.txt), ['below its 200-day average (−10%)'], 'entryExit: below its average → which condition: trend');
  eq(st(3, 80, { trend: 'entryExit' }, { above: null }).viable, true, 'entryExit: no reading → still viable');
  // the radar line for the same holding follows the same evaluation (byId)
  ok(/^⚠ Sell signal — below its 200-day average/.test(lab(EX.byId.get('a'), { trend: 'entryExit' })), 'radar rows use the same label text');
  // off: the old rule (buys whatever their trend; nothing in cash)
  const EO = ev(ranked3, [], { trend: 'off' }, () => null);
  eq([EO.buys.map(r => r.rank), EO.cashSlots, EO.waiting.length], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0, 0], 'off: the 10 best-ranked stocks, no trend check, no cash, no waiting list');
  // random portfolios with random trends: entry and entryExit always equal the lab's gated rule
  let seed2 = 11; const rnd2 = () => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647;
  let agreeE = 0, agreeX = 0;
  for (let t = 0; t < 40; t++) {
    const u = tks.map(tk => ({ ticker: tk, combined: 40 + Math.floor(rnd2() * 45) }));
    const R = G('_liveRankList')(u).map(r => Object.assign({}, r, { trend: { above: rnd2() < 0.45, pct: 0, sma: 1 } }));
    const held = tks.filter(() => rnd2() < 0.25).map((tk, i) => H('r' + i, tk));
    for (const [mode, inc] of [['entry', () => agreeE++], ['entryExit', () => agreeX++]]) {
      const E = ev(R, held, { trend: mode }, () => null);
      const rows = R.map(r => ({ k: r.tk, c: r.c, f: { above200: r.trend.above ? 1 : 0 } }));
      const okF = x => x.f.above200 === 1;
      const tgt = gatePick(rows, new Map(held.map(h => [h.ticker, 0.1])), 10, 25, 65, okF, mode === 'entryExit' ? okF : null, 25);
      if (JSON.stringify([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort()) === JSON.stringify([...tgt.keys()].sort()) && E.cashSlots === 10 - tgt.size) inc();
    }
  }
  eq([agreeE, agreeX], [40, 40], '40 random portfolios × both trend modes: the card\'s keep + buy list (and cash slots) always equals the lab\'s gated rule');
  // "200-day + cloud" (entryCloud): new buys need BOTH readings — always the lab's hold65t200c gate on the same ranking
  let agreeC = 0, cloudWaits = 0;
  for (let t = 0; t < 40; t++) {
    const u = tks.map(tk => ({ ticker: tk, combined: 40 + Math.floor(rnd2() * 45) }));
    const R = G('_liveRankList')(u).map(r => { const cu = rnd2(); return Object.assign({}, r, { trend: { above: rnd2() < 0.6, pct: 0, sma: 1, cloud: { above: cu < 0.55 ? true : cu < 0.85 ? false : null, pct: -0.02, top: 2 } } }); });
    const held = tks.filter(() => rnd2() < 0.25).map((tk, i) => H('c' + i, tk));
    const E = ev(R, held, { trend: 'entryCloud' }, () => null);
    const rows = R.map(r => ({ k: r.tk, c: r.c, f: { above200: r.trend.above ? 1 : 0, aboveCloud: r.trend.cloud.above == null ? null : (r.trend.cloud.above ? 1 : 0) } }));
    const okF = x => G('_btAbove200')(x) && G('_btAboveCloud')(x);
    const tgt = gatePick(rows, new Map(held.map(h => [h.ticker, 0.1])), 10, 25, 65, okF, null, 25);
    if (JSON.stringify([...E.keep.map(s => s.ticker), ...E.buys.map(r => r.tk)].sort()) === JSON.stringify([...tgt.keys()].sort()) && E.cashSlots === 10 - tgt.size) agreeC++;
    cloudWaits += E.waiting.filter(r => r.trend.above === true).length;
  }
  eq(agreeC, 40, '40 random portfolios, entryCloud: the card\'s keep + buy list (and cash slots) always equals the lab\'s "200-day + cloud" gate');
  ok(cloudWaits > 0, '… stocks above the 200-day average but not above the cloud are on the waiting list');
  // cloudOf hook (trend readings without .cloud): only stocks above BOTH are bought; holdings are never sold for the cloud
  const ECl = ev(ranked3, [H('a', at(3))], { trend: 'entryCloud' }, () => null, null, r => ({ above: r.rank % 2 === 0, pct: 0, top: 1 }));
  ok(ECl.buys.length > 0 && ECl.buys.every(r => r.trend.above === true && r.trend.cloud.above === true && r.rank % 2 === 0), 'entryCloud via cloudOf hook: every buy is above its 200-day average AND above the cloud');
  eq(ECl.byId.get('a').status, 'keep', 'entryCloud: the cloud never forces a sale (keep rule unchanged)');
  const EEntry = ev(ranked3, [], { trend: 'entry' }, () => null, null, () => ({ above: false }));
  eq(EEntry.buys.map(r => r.rank), [1, 4, 7, 10, 13, 16, 19, 22, 25], 'entry mode ignores the cloud (cloudOf not consulted)');
  eq([G('_stratEntryOk')({ above: true }, { trend: 'entry' }), G('_stratEntryOk')({ above: true }, { trend: 'entryCloud' }), G('_stratEntryOk')({ above: true, cloud: { above: true } }, { trend: 'entryCloud' }), G('_stratEntryOk')({ above: false, cloud: { above: true } }, { trend: 'entryCloud' })],
    [true, false, true, false], '_stratEntryOk: entry needs the 200-day only; entryCloud needs both (no cloud reading → no buy)');
  eq(G('_stratCfgNorm')({ trend: 'entryCloud' }).trend, 'entryCloud', 'entryCloud is a valid saved trend mode');
  // trendOf hook and the no-free-slot case
  const E6 = ev(ranked, [], null, () => null, r => ({ above: r.rank > 30, pct: r.rank > 30 ? 0.02 : -0.05, sma: 1 }));
  eq([E6.free, E6.cashSlots, E6.waiting.length], [0, 10, 5], 'trendOf hook: no top-25 stock in an uptrend → no buy, all 10 slots in cash, 5 waiting shown');
  const hold7 = Array.from({ length: 10 }, (_, i) => H('k' + i, at(i + 1)));
  const E7 = ev(ranked3, hold7, null, () => null);
  eq([E7.free, E7.cashSlots, E7.next.map(r => r.rank)], [0, 0, [13, 16, 19]], 'no free slot: next in line = the next top-25 stocks in an uptrend');
}

// ════════ own beta vs TASI (fair value cost of equity; same for every stock, point-in-time) ════════
{
  const N = 600, t0 = Date.UTC(2024, 0, 1) / 1000, ts = [], tc = [], sc = [], sc2 = [];
  let m = 10000, s = 50, s2 = 50, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let i = 0; i < N; i++) {
    const rm = rnd() * 0.02, e = rnd() * 0.004;
    m *= 1 + rm; s *= 1 + 1.5 * rm + e; s2 *= 1 + 0.5 * rm + e;
    ts.push(t0 + i * 86400); tc.push(m); sc.push(s); sc2.push(s2);
  }
  vm.runInContext('tasiIndex = ' + JSON.stringify({ closes: tc, timestamps: ts }) + ';', ctx);
  const B = G('_betaVsTasi');
  const b1 = B({ ticker: 'BETA1', closes: sc, timestamps: ts }), b2 = B({ ticker: 'BETA2', closes: sc2, timestamps: ts });
  ok(Math.abs(b1 - 1.5) < 0.1 && Math.abs(b2 - 0.5) < 0.1, `beta vs TASI recovers the true sensitivity (1.5 → ${b1 && b1.toFixed(2)}, 0.5 → ${b2 && b2.toFixed(2)})`);
  const cut = 400, bCut = B({ ticker: 'BETA1', closes: sc.slice(0, cut), timestamps: ts.slice(0, cut) });
  const tcFut = tc.slice(); for (let i = cut; i < N; i++) tcFut[i] = tc[i] * (1 + (i % 2 ? 0.3 : -0.3));   // wild index moves AFTER t
  vm.runInContext('tasiIndex = ' + JSON.stringify({ closes: tcFut, timestamps: ts }) + ';', ctx);
  eq(B({ ticker: 'BETA1-other-cache-key', closes: sc.slice(0, cut), timestamps: ts.slice(0, cut) }), bCut, 'NO LOOK-AHEAD: index moves after the stock\'s last date do not change its beta');
  vm.runInContext('tasiIndex = ' + JSON.stringify({ closes: tc, timestamps: ts }) + ';', ctx);
  const scJ = sc.map((v, i) => i >= 300 ? v / 4 : v);   // 1-for-4 split in RAW closes
  const bJ = B({ ticker: 'SPLIT', closes: scJ, timestamps: ts });
  ok(Math.abs(bJ - b1) < 0.15, `a split-like jump in raw closes is ignored (${bJ && bJ.toFixed(2)} vs ${b1.toFixed(2)})`);
  eq(B({ ticker: 'SHORT', closes: sc.slice(0, 100), timestamps: ts.slice(0, 100) }), null, 'under ~6 months of history → no beta (sector default used)');
  eq(G('DCF_VER') >= 3, true, 'cached fair values carry a method version (v3 = own beta vs TASI on the repaired prices)');

  // ── beta reads the REPAIRED price series (2026-12-04): Yahoo bad ticks / splits it listed but did not apply ──
  const evSet = (tk, v) => vm.runInContext(`_corpEv[${JSON.stringify(tk)}] = ${JSON.stringify(v)}; _corpEvVer++;`, ctx);
  const evDel = tk => vm.runInContext(`delete _corpEv[${JSON.stringify(tk)}]; _corpEvVer++;`, ctx);
  const rawBeta = (tk, c) => B({ ticker: tk, closes: c, timestamps: ts.slice(0, c.length), _bt: { tMs: 0 } });   // a clone without betaCloses reads its closes as given
  const S0 = 450;
  // (a) 6-for-5 bonus issue listed by Yahoo but NOT applied: closes before it are the old, 1.2× higher prices → a −16.7% step
  //     (inside the ±35% weekly filter, so the raw beta swallows a fake crash week)
  const bonusRaw = sc.map((v, i) => i < S0 ? v * 1.2 : v), bonusCopy = bonusRaw.slice();
  evSet('BONUS.SR', { d: [], s: [[ts[S0], 6, 5]] });
  const dB = { ticker: 'BONUS.SR', isNomu: false, closes: bonusRaw, timestamps: ts };
  const bRep = B(dB), bRaw = rawBeta('BONUS.SR-raw', bonusRaw);
  ok(Math.abs(bRep - b1) < 1e-6, `unapplied 6-for-5 bonus issue: beta on the repaired closes = beta on the clean series (${bRep && bRep.toFixed(4)} vs ${b1.toFixed(4)})`);
  ok(bRaw != null && Math.abs(bRaw - b1) > 1e-4, `… while the raw closes give another beta (${bRaw && bRaw.toFixed(4)}: one fake −16.7% week)`);
  eq([dB.closes === bonusRaw, JSON.stringify(bonusRaw) === JSON.stringify(bonusCopy)], [true, true], 'raw closes untouched (same array, same values) — the repair is a separate series');
  eq(G('_betaCloses')(dB) === G('_btCleanFor')(dB).c, true, 'live beta reads the SAME repaired array as momentum / the 200-day trend / the backtest (_btCleanFor)');
  // (b) 1-for-4.5 consolidation not applied (2001.SR, July 2026): a +350% step — the ±35% filter dropped that week, the repair keeps it
  const consRaw = sc.map((v, i) => i < S0 ? v / 4.5 : v);
  evSet('CONS.SR', { d: [], s: [[ts[S0], 1, 4.5]] });
  ok(Math.abs(B({ ticker: 'CONS.SR', isNomu: false, closes: consRaw, timestamps: ts }) - b1) < 1e-6, 'unapplied 1-for-4.5 consolidation: repaired beta = clean-series beta');
  // (c) one-day bad tick (+30%, straight back) on a weekly sampling day — repaired = replaced by the previous close
  const tickRaw = sc.slice(); tickRaw[519] = +(sc[518] * 1.3).toFixed(6);
  const bTickRep = B({ ticker: 'TICK1.SR', isNomu: false, closes: tickRaw, timestamps: ts }), bTickRaw = rawBeta('TICK1.SR-raw', tickRaw);
  ok(Math.abs(bTickRep - b1) < 0.02 && Math.abs(bTickRaw - b1) > 2 * Math.abs(bTickRep - b1), `bad tick: repaired beta ${bTickRep && bTickRep.toFixed(3)} ≈ clean ${b1.toFixed(3)} (raw ${bTickRaw && bTickRaw.toFixed(3)})`);
  // (d) a split that arrives LATER (dividend/split events loaded after the closes) gives a fresh beta, not the cached raw one
  const lateRaw = sc.map((v, i) => i < S0 ? v * 1.2 : v), dL = { ticker: 'LATE.SR', isNomu: false, closes: lateRaw, timestamps: ts };
  evDel('LATE.SR');
  const bLate0 = B(dL);
  evSet('LATE.SR', { d: [], s: [[ts[S0], 6, 5]] });
  const bLate1 = B(dL);
  ok(Math.abs(bLate0 - bRaw) < 1e-9 && Math.abs(bLate1 - b1) < 1e-6, `split events arriving later → beta recomputed on the repaired closes (${bLate0 && bLate0.toFixed(4)} → ${bLate1 && bLate1.toFixed(4)})`);
  // (e) closes extended IN PLACE (same arrays): the cleaner's memo is stale → repaired afresh, never the raw closes
  const ipRaw = bonusRaw.slice(0, N - 1), ipTs = ts.slice(0, N - 1);
  evSet('INPL.SR', { d: [], s: [[ts[S0], 6, 5]] });
  const dI = { ticker: 'INPL.SR', isNomu: false, closes: ipRaw, timestamps: ipTs };
  G('_btCleanFor')(dI); B(dI);
  ipRaw.push(bonusRaw[N - 1]); ipTs.push(ts[N - 1]);
  ok(Math.abs(B(dI) - b1) < 1e-6, 'closes extended in place: beta still read on freshly repaired closes (not the stale memo, not the raw closes)');
  evDel('INPL.SR');

  // ── POINT-IN-TIME in backtest clones: beta repairs the RAW closes ≤ t, never the fully repaired series cut at t ──
  // Bad tick at 500..502 that reverses on 503: the full repair (which sees the reversal) flattens it; at t = day 501 nobody
  // could know yet that it was a glitch.
  const ptRaw = sc.slice(); for (const k of [500, 501, 502]) ptRaw[k] = +(sc[499] * 1.3).toFixed(6);
  const ptFull = G('_btCleanCloses')(ptRaw, ts, null, false).c;
  eq([ptFull[501], ptFull[499]], [ptFull[499], ptFull[499]], 'full repair flattened the bad tick (uses the reversal on day 503)');
  const base = { ticker: 'PIT.SR', name: 'PIT', sector: 'Industrial', isNomu: false, closes: ptFull, rawCloses: ptRaw, timestamps: ts, price: ptRaw[N - 1], mktCap: null, rawTwelveData: {} };
  const tMs501 = ts[501] * 1000 + 3600e3, cAt = { divs: [], splits: null, sfTl: null, steps: [], noScore: true };
  const h501 = G('_btStockAt')(base, tMs501, cAt);
  eq([h501.closes.length, JSON.stringify(h501.betaCloses) === JSON.stringify(ptRaw.slice(0, 502))], [502, true], 'clone at day 501: beta closes = the raw closes ≤ t (the tick is not recognised yet — no reversal seen)');
  const bPit = B(h501), bCutFull = rawBeta('PIT-cutfull', ptFull.slice(0, 502)), bCutRaw = B({ ticker: 'PIT-cutraw', closes: ptRaw.slice(0, 502), timestamps: ts.slice(0, 502), _bt: { tMs: tMs501 } });
  ok(bPit != null && bCutFull != null && bPit === bCutRaw && Math.abs(bPit - bCutFull) > 1e-4, `NO LOOK-AHEAD: clone beta ${bPit && bPit.toFixed(4)} from data ≤ t, not ${bCutFull && bCutFull.toFixed(4)} (full repair cut at t)`);
  const h510 = G('_btStockAt')(base, ts[510] * 1000 + 3600e3, cAt);
  eq(JSON.stringify(h510.betaCloses) === JSON.stringify(ptFull.slice(0, 511)), true, 'clone at day 510 (reversal seen): the point-in-time repair = the full repair');
  const hSame = G('_btStockAt')(Object.assign({}, base, { closes: sc, rawCloses: sc }), tMs501, cAt);
  eq([hSame.betaCloses, B(hSame) === rawBeta('PIT-same', sc.slice(0, 502))], [null, true], 'no repair (rawCloses === closes): nothing recomputed, beta reads the clone\'s closes');
  // a split listed AFTER t is not used at t
  const spBase = { ticker: 'SPL.SR', name: 'SPL', sector: 'Industrial', isNomu: false, closes: sc, rawCloses: bonusRaw, timestamps: ts, price: sc[N - 1], mktCap: null, rawTwelveData: {} };
  const hBefore = G('_btStockAt')(spBase, ts[S0 - 1] * 1000 + 3600e3, Object.assign({}, cAt, { splits: [[ts[S0], 6, 5]] }));
  eq(JSON.stringify(hBefore.betaCloses) === JSON.stringify(bonusRaw.slice(0, S0)), true, 'split listed after t: not applied at t (raw closes ≤ t; same returns anyway — a uniform rescale)');
  const hAfter = G('_btStockAt')(spBase, ts[S0 + 5] * 1000 + 3600e3, Object.assign({}, cAt, { splits: [[ts[S0], 6, 5]] }));
  ok(Math.abs(B(hAfter) - rawBeta('SPL-clean', sc.slice(0, S0 + 6))) < 1e-9, 'split listed by t: applied — clone beta = beta on the clean series ≤ t');
  for (const tk of ['BONUS.SR', 'CONS.SR', 'LATE.SR']) evDel(tk);
  vm.runInContext('tasiIndex = { price:null, change:null, closes:[], timestamps:[], ytdReturn:null };', ctx);
}

// ════════ statement filter is idempotent (fiscal year-end month is metadata, kept through filtering) ════════
{
  const F = G('_btFilterStmts');
  // March year-end company: only annual report = FY ending 2023-03-31 (published ~2023-06); quarters up to Dec 2022
  const raw = { annual: { is: [{ fiscal_date: '2023-03-31', net_income: 40 }] },
                quarterly: { is: ['2022-12-31', '2022-09-30', '2022-06-30', '2022-03-31'].map(d => ({ fiscal_date: d, net_income: 10 })) } };
  const t = Date.parse('2023-02-28T23:59:59Z');
  const once = F(raw, t), twice = F(once, t);
  eq(JSON.stringify(twice), JSON.stringify(once), 'filtering an already-filtered set gives the same rows (idempotent)');
  eq((once.quarterly.is || []).map(r => r.fiscal_date)[0], '2022-12-31', 'March year-end: the December quarter is a normal quarter (45-day lag) — public by end of February');
  eq(Object.keys(once).includes('_yeMonths'), false, 'year-end metadata is not an enumerable key of the statements object');
}

// ════════ half-year figures split into two identical "quarters" wait for their pair (2026-12-06) ════════
{
  const F = G('_btFilterStmts');
  const T = s => Date.parse(s + 'T00:00:00Z');
  // Semi-annual reporter as the providers deliver it (2288.SR pattern): Q1 = Q2 = H1 ÷ 2, Q3 = Q4 = H2 ÷ 2, balance sheet copied.
  const qIS = [
    { fiscal_date: '2022-12-31', revenue: 60, net_income: 6 }, { fiscal_date: '2022-09-30', revenue: 60, net_income: 6 },
    { fiscal_date: '2023-03-31', revenue: 77810687, net_income: 11025728, eps: 0.114851 },
    { fiscal_date: '2023-06-30', revenue: 77810687, net_income: 11025728, eps: 0.114851 },
    { fiscal_date: '2023-09-30', revenue: 80000001, net_income: 9000000 }, { fiscal_date: '2023-12-31', revenue: 80000000, net_income: 9000001 },   // ± rounding
    { fiscal_date: '2024-03-31', revenue: 50, net_income: 5 }, { fiscal_date: '2024-06-30', revenue: 70, net_income: 7 } ];   // real quarters from 2024
  const bs = d => ({ fiscal_date: d, total_assets: 143438737, total_equity: 85668546 });
  const raw = { annual: { is: [{ fiscal_date: '2023-12-31', revenue: 315621375, net_income: 40051457 }, { fiscal_date: '2022-12-31', revenue: 240, net_income: 24 }] },
                quarterly: { is: qIS, bs: ['2023-03-31', '2023-06-30', '2023-12-31', '2023-09-30'].map(bs), cf: [{ fiscal_date: '2023-03-31', free_cash_flow: 14909007 }, { fiscal_date: '2023-06-30', free_cash_flow: 14909007 }] } };
  const q = (t, k = 'is') => ((F(raw, T(t)).quarterly || {})[k] || []).map(r => r.fiscal_date);
  eq(q('2023-05-20').includes('2023-03-31'), false, 'split pair: the first quarter (half of H1) is NOT public 45 days after March');
  eq(q('2023-05-20', 'bs').includes('2023-03-31'), false, 'split pair: its copied balance sheet waits too');
  eq(q('2023-05-20', 'cf'), [], 'split pair: its cash flow waits too');
  eq(q('2023-08-13').includes('2023-03-31'), false, 'split pair: still hidden one day before the half-year report counts (Jun 30 + 45 d)');
  eq(q('2023-08-14').slice(0, 2), ['2023-06-30', '2023-03-31'], 'split pair: both quarters public with the half-year report');
  eq(q('2023-08-14', 'bs'), ['2023-06-30', '2023-03-31'], 'split pair: balance sheets public with the half-year report');
  eq(q('2024-02-20').includes('2023-09-30'), false, 'H2 split pair (Sep = Dec): the September "quarter" waits for the annual report, not Nov 14');
  eq(q('2024-03-30').slice(0, 2), ['2023-12-31', '2023-09-30'], 'H2 split pair: both public with the annual report (90 days)');
  eq(q('2023-02-15').includes('2022-09-30'), false, 'H2 split pair at the start of the data (no earlier quarter) is recognised too');
  eq(q('2024-05-16').slice(0, 1), ['2024-03-31'], 'real quarters (different figures) keep the normal 45-day lag');
  // filtering twice gives the same rows on every date (the rule reads nothing after the pair's second quarter)
  for (const t of ['2023-05-20', '2023-08-13', '2023-08-14', '2023-11-20', '2024-02-20', '2024-03-30', '2024-05-16', '2024-09-01']) {
    const once = F(raw, T(t)), twice = F(once, T(t));
    eq(JSON.stringify(twice), JSON.stringify(once), `split pair: idempotent on ${t}`);
  }
  // NOT a split: identical runs longer than a pair (synthetic flat data), a pair not ending in a half-year month,
  // equal revenue with different profit, zero revenue
  const flat = { quarterly: { is: ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31'].map(d => ({ fiscal_date: d, revenue: 250, net_income: 25 })) } };
  eq((F(flat, T('2026-05-16')).quarterly.is || []).map(r => r.fiscal_date)[0], '2026-03-31', 'a run of identical quarters is not a half-year split (normal lag)');
  const mis = { quarterly: { is: [{ fiscal_date: '2023-06-30', revenue: 9, net_income: 1 }, { fiscal_date: '2023-09-30', revenue: 9, net_income: 1 }, { fiscal_date: '2023-03-31', revenue: 5, net_income: 2 }] } };
  eq((F(mis, T('2023-08-14')).quarterly.is || []).map(r => r.fiscal_date)[0], '2023-06-30', 'equal Jun/Sep quarters (not a calendar half-year) keep the normal lag');
  const diffNI = { quarterly: { is: [{ fiscal_date: '2023-03-31', revenue: 9, net_income: 1 }, { fiscal_date: '2023-06-30', revenue: 9, net_income: 3 }] } };
  eq((F(diffNI, T('2023-05-15')).quarterly.is || []).map(r => r.fiscal_date), ['2023-03-31'], 'equal revenue but different net income: real quarters');
  const zero = { quarterly: { is: [{ fiscal_date: '2023-03-31', revenue: 0, net_income: 0 }, { fiscal_date: '2023-06-30', revenue: 0, net_income: 0 }] } };
  eq((F(zero, T('2023-05-15')).quarterly.is || []).map(r => r.fiscal_date), ['2023-03-31'], 'zero-revenue quarters are not treated as a split');
  // March fiscal year: half-years end in March and September
  const mar = { annual: { is: [{ fiscal_date: '2024-03-31', revenue: 400, net_income: 40 }] },
                quarterly: { is: [{ fiscal_date: '2024-06-30', revenue: 10, net_income: 1 }, { fiscal_date: '2024-09-30', revenue: 10, net_income: 1 }] } };
  eq(F(mar, T('2024-08-20')).quarterly, undefined, 'March year-end: Jun = Sep pair waits for the September half-year report');
  eq(F(mar, T('2024-11-14')).quarterly.is.map(r => r.fiscal_date), ['2024-09-30', '2024-06-30'], 'March year-end: both public 45 days after September');
}

// ════════ B4 (2026-12-05): ONE definition of the statement-derived inputs — live ≡ backtest clone ════════
{
  vm.runInContext('__tdFuture = null; sectorMedianPE = {}; sectorMedianNormPE = {}; tasiIndex = { price:null, change:null, closes:[], timestamps:[], ytdReturn:null };', ctx);
  vm.runInContext('globalThis.__divs = {}; _divsFor = function (tk) { return __divs[tk] || []; };', ctx);
  const DAYMS = 864e5, now = Date.now(), today = Math.floor(now / DAYMS) * DAYMS;
  const ts = Array.from({ length: 400 }, (_, i) => (today - (399 - i) * DAYMS) / 1000);
  const qd = ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31'];
  // 3:2 bonus issue after these quarters: reported EPS 0.25 on the OLD 100 shares; Yahoo's share count is now 150.
  const stm = () => ({
    quarterly: { is: qd.map(d => ({ fiscal_date: d, revenue: 250, net_income: 25, eps: 0.25 })),
                 bs: qd.map(d => ({ fiscal_date: d, total_assets: 2000, total_equity: 750, ordinary_shares_number: 100 })) },
    annual: { is: [ { fiscal_date: '2025-12-31', revenue: 1000, net_income: 100, eps: 1 }, { fiscal_date: '2024-12-31', revenue: 900, net_income: 80, eps: 0.8 } ],
              bs: [ { fiscal_date: '2025-12-31', total_assets: 1900, total_equity: 700, ordinary_shares_number: 100 } ],
              cf: [ { fiscal_date: '2025-12-31', operating_activities: 140, capital_expenditure: -40, free_cash_flow: 100, dividends_paid: -40 } ] } });
  const divs = [[(today - 30 * DAYMS) / 1000, 0.2], [(today - 200 * DAYMS) / 1000, 0.3], [(today - 500 * DAYMS) / 1000, 0.9]];
  vm.runInContext('__divs = ' + JSON.stringify({ 'LIV.SR': divs }) + '; _corpEvVer++;', ctx);
  const mkL = over => Object.assign({ ticker: 'LIV.SR', name: 'Live Co', sector: 'Consumer', isReit: false, closes: ts.map(() => 10), timestamps: ts.slice(),
    price: 10, sharesOutstanding: 150, mktCap: 1500, priceLoaded: true,
    // seed-table values that statements cannot replace must NOT survive (they were scored live, null in clones)
    pe: 4, eps: 9, pb: 0.3, dy: 0.2, roe: 0.9, de: 55, cr: 1.5, rawTwelveData: stm() }, over || {});
  const L = mkL();
  G('recomputeAllScores')(L);
  eq([L.pe, L.eps], [15, +(10 / 15).toFixed(4)], 'P/E = market cap ÷ TTM net income (1500 ÷ 100 = 15) — bonus-proof (price ÷ ΣEPS read 10)');
  eq(L.pb, 2, 'P/B = market cap ÷ equity of the NEWEST balance sheet (Q3 750, not FY 700)');
  eq(L.dy, 0.5 / 10, 'yield = ex-date dividends of the last 365 days ÷ price (0.2 + 0.3; the older 0.9 left out)');
  eq([L.cr, L.de], [null, null], 'fields the statements cannot give are NONE, not the seed table (current ratio 1.5, D/E 55)');
  // the backtest clone at the same moment reads exactly the same numbers
  const h = G('_btStockAt')(L, now, { divs, splits: null, sfTl: null });
  eq([h.pe, h.eps, h.pb, h.dy, h.roe], [L.pe, L.eps, L.pb, L.dy, L.roe], 'live ≡ backtest clone: P/E, EPS, P/B, yield, ROE (one definition)');
  // a quote (snapshot / TradingView / Yahoo) cannot change a derived input
  const snap = () => [L.pe, L.eps, L.pb, L.dy, L.roe, L.de, L.fundamental, L.buffett, L.pegScore, L.combined];
  const before = snap();
  Object.assign(L, { pe: 99, eps: 50, pb: 9, dy: 0.3, roe: 0.9, de: 400 });
  G('recomputeAllScores')(L);
  eq(snap(), before, 'quote P/E / EPS / P/B / yield / ROE written over the inputs → re-derived, scores unchanged');
  // a price tick only moves the price-dependent ratios
  L.price = 11; G('_quoteCap')(L, 9e9, false);
  eq(L.mktCap, 150 * 11, 'live tick: cap = snapshot share count × new price (the quote\'s own cap ignored)');
  G('recomputeAllScores')(L);
  eq([L.pe, L.pb, +L.dy.toFixed(6)], [16.5, 2.2, +(0.5 / 11).toFixed(6)], 'price 10 → 11: P/E 15 → 16.5, P/B 2 → 2.2, yield ÷ 1.1 — genuine price effects only');
  G('_quoteCap')(L, 3300, true);
  eq([L.sharesOutstanding, L.mktCap], [300, 3300], 'server snapshot quote: its cap sets the share count (follows bonus issues)');
  // no dividend event at all → cash-flow statement yield (dividends paid ÷ cap)
  vm.runInContext('__divs = {}; _corpEvVer++;', ctx);
  const L2 = mkL({ closes: ts.map(() => 10) }); G('recomputeAllScores')(L2);
  eq(L2.dy, 40 / 1500, 'no dividend events → statement yield (40 ÷ cap 1500)');
  vm.runInContext('__divs = ' + JSON.stringify({ 'LIV.SR': divs }) + '; _corpEvVer++;', ctx);
  // stock without statements keeps its quote values
  const Q = { ticker: 'NOS.SR', sector: 'Consumer', price: 10, pe: 12, pb: 1.1, dy: 0.03, mktCap: 1000 };
  eq([G('_syncStmtMetrics')(Q), Q.pe, Q.pb, Q.dy], [false, 12, 1.1, 0.03], 'no statements → quote values kept (nothing to derive from)');
  // banks / insurers: no D/E, no current ratio, even when the rows carry the lines
  const Bk = mkL({ ticker: 'BNK.SR', sector: 'Banking', rawTwelveData: Object.assign(stm(), { annual: Object.assign(stm().annual, {
    bs: [ { fiscal_date: '2025-12-31', total_assets: 1900, total_equity: 700, long_term_debt: 300, current_assets: 500, current_liabilities: 400 } ] }) }) });
  G('recomputeAllScores')(Bk);
  eq([Bk.de, Bk.cr], [null, null], 'banks: no D/E and no current ratio from statements or seeds');
  // negative equity: worst leverage band, no P/B / ROE credit
  const N = mkL({ ticker: 'NEG.SR', rawTwelveData: { annual: { is: stm().annual.is, bs: [ { fiscal_date: '2025-12-31', total_assets: 900, total_equity: -120, long_term_debt: 300 } ] } } });
  G('recomputeAllScores')(N);
  eq([N.negEquity, N.pb, N.roe, N.de], [true, null, null, null], 'negative equity → flag, no P/B / ROE / D/E (no seed values 0.3 / 0.9 / 55)');
  const fS = N.fundSteps, bS = N.buffSteps;
  eq([fS.find(s => s.label === 'Leverage').delta, fS.find(s => s.label === 'P/B Ratio').delta, fS.find(s => s.label === 'ROE').raw], [-14, 0, 'n/a (neg. equity)'],
     'Fundamental: worst leverage band −14, P/B no credit, ROE n/a');
  eq([bS.find(s => s.label === 'Debt / Equity Ratio').delta, N.criteria.lowDebt, N.criteria.belowBook], [-18, false, false], 'Buffett: worst debt band −18, no low-debt / below-book credit');
  // DDM for banks: dividend consistent with growth g — D1 = max(DPS, EPS × (1 − g/ROE)) × (1 + g)
  const D0 = { ticker: 'DDM.SR', name: 'Bank', sector: 'Banking', isReit: false, price: 20, dy: 0.03, pe: 10, eps: 2, roe: 0.18, pb: null,
               sharesOutstanding: 100, mktCap: 2000, closes: [], timestamps: [] };
  eq(G('_betaVsTasi')(D0), null, '(DDM test: no own beta → sector beta 0.80)');
  G('buildDCF')(D0, { noFetch: true, noHtml: true });
  const ke = G('getWaccRf')() + 0.80 * G('getWaccErp')(), g = Math.min(0.18 * (1 - 0.3), 0.04, ke - 0.005);
  const ddm = Math.max(0.6, 2 * (1 - g / 0.18)) * (1 + g) / Math.max(ke - g, 0.02), peFV = 2 * 11;
  eq(+D0.dcfPS.toFixed(6), +((0.12 * peFV + 0.50 * ddm) / 0.62).toFixed(6), 'bank composite = P/E (12%) + growth-consistent DDM (50%)');
  ok(ddm > 0.6 * (1 + g) / Math.max(ke - g, 0.02) * 2.5, 'growth-consistent DDM ≫ the old DPS-only DDM (payout 30% → 78%)');
  // minority interests are deducted from the FCF-DCF and EV/EBITDA equity value
  const mkI = mi => ({ ticker: 'IND.SR', name: 'Ind', sector: 'Industrial', isReit: false, price: 10, sharesOutstanding: 100, mktCap: 1000, closes: [], timestamps: [], priceLoaded: true,
    rawTwelveData: { annual: { is: [ { fiscal_date: '2025-12-31', revenue: 1000, net_income: 100, eps: 1, ebitda: 200 } ],
      bs: [ { fiscal_date: '2025-12-31', total_assets: 2000, total_liabilities: 900, total_equity: 1000, minority_interest: mi, long_term_debt: 200, cash_and_equivalents: 100 } ],
      cf: [ { fiscal_date: '2025-12-31', operating_activities: 120, capital_expenditure: -40, free_cash_flow: 80, dividends_paid: -30 } ] } } });
  const I0 = mkI(0), I1 = mkI(50);
  G('recomputeAllScores')(I0); G('recomputeAllScores')(I1);
  G('buildDCF')(I0, { noFetch: true, noHtml: true }); G('buildDCF')(I1, { noFetch: true, noHtml: true });
  eq(+(I0.dcfPS - I1.dcfPS).toFixed(6), +((0.20 + 0.45) / 1.00 * 50 / 100).toFixed(6), 'minority interest 50 (0.5/share) cuts the FCF-DCF (20%) and EV/EBITDA (45%) parts of the composite');
  // banks / insurers: equity basis — deposits' cash is no net-cash credit in the cash-flow DCF
  const mkZ = cash => ({ ticker: 'BKZ.SR', name: 'BankZ', sector: 'Banking', isReit: false, price: 10, sharesOutstanding: 100, mktCap: 1000, closes: [], timestamps: [], priceLoaded: true,
    rawTwelveData: { annual: { is: [ { fiscal_date: '2025-12-31', revenue: 400, net_income: 120, eps: 1.2 } ],
      bs: [ { fiscal_date: '2025-12-31', total_assets: 9000, total_liabilities: 8000, total_equity: 1000, long_term_debt: 300, cash_and_equivalents: cash } ],
      cf: [ { fiscal_date: '2025-12-31', operating_activities: 150, capital_expenditure: -20, free_cash_flow: 130, dividends_paid: -60 } ] } } });
  const Z0 = mkZ(0), Z1 = mkZ(5000);
  for (const z of [Z0, Z1]) { G('recomputeAllScores')(z); G('buildDCF')(z, { noFetch: true, noHtml: true }); }
  eq(Z1.dcfPS, Z0.dcfPS, 'bank: 5,000 of cash on the balance sheet does not raise the fair value (equity basis)');
  vm.runInContext('__divs = {}; _divsFor = function () { return []; }; _corpEvVer++;', ctx);
}

console.log(`backtest tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
