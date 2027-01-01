#!/usr/bin/env node
// Unit tests for the dashboard's pure financial functions. The app is a single
// HTML file, so functions are extracted by name (brace-matched) and evaluated in
// an isolated context — no DOM, no network. Run: node tests/run_tests.mjs
// CI: .github/workflows/tests.yml

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');

// Extract `function NAME(...){...}` source by brace matching from the first `{`.
function extractFunction(name) {
  const sig = `function ${name}(`;
  const start = html.indexOf(sig);
  if (start < 0) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  const braceStart = html.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < html.length; i++) {
    const ch = html[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}

const ctx = vm.createContext({ console });
// The GDP helpers depend on the SAUDI_GDP_BY_YEAR table and SAUDI_GDP_SAR, which are
// const/let declarations rather than functions — eval them into the context first.
{
  const tbl = html.match(/const SAUDI_GDP_BY_YEAR = \{[\s\S]*?\};/);
  if (tbl) vm.runInContext(tbl[0], ctx);
  // GDP sources state (World Bank / IMF WEO / IMF quarterly) + the quarterly point-in-time consts
  for (const re of [/^const _GDP = \{[\s\S]*?\};/m, /^const _GDPQ_LAG_MS = [^\n]+$/m, /^const _GDPQ_STALE_MS = [^\n]+$/m, /^const _GDPQ_SRC_TXT = [^\n]+$/m]) {
    const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`); vm.runInContext(m[0], ctx);
  }
}
// Scoring helpers depend on the _DE_TOLERANCE / _CYCLICAL_SCORE consts and on
// sectorMedianPE (a mutable global) — eval those before the functions that use them.
for (const re of [/const _ROE_THRESH_BF = \{[^\n]*\};/, /const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/]) {
  const m = html.match(re); if (m) vm.runInContext(m[0], ctx);
}
vm.runInContext('let sectorMedianPE = {}; let sectorMedianNormPE = {};', ctx);
// Buffett book rules: the scored-rule points table (a const object)
{ const m = html.match(/^const _BOOK_POINTS = [^\n]+;$/m); if (!m) throw new Error('_BOOK_POINTS not found'); vm.runInContext(m[0], ctx); }
{ const m2 = html.match(/^const _BOOK_STEP_TXT = \{[\s\S]*?\n\};$/m); if (!m2) throw new Error('_BOOK_STEP_TXT not found'); vm.runInContext(m2[0], ctx); }
// Test hook: set the cyclical normalized-P/E sector medians (a `let` in the dashboard).
vm.runInContext('globalThis.__setNormMed = o => { sectorMedianNormPE = o; };', ctx);
// _computeOverallScore depends on the _clamp01 helper (a const arrow) — eval it first.
{ const m = html.match(/const _clamp01 = [^;]+;/); if (m) vm.runInContext(m[0], ctx); }
// Market statement timelines depend on the availability-lag / staleness consts.
for (const m of html.matchAll(/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm)) vm.runInContext(m[0], ctx);
{ const m = html.match(/const _STMT_FLOW_FIELDS = \{[\s\S]*?\};/); if (m) vm.runInContext(m[0].replace('const ', 'globalThis.'), ctx); }
{ for (const m of html.matchAll(/^const STMT_(?:QTR|ANNUAL)_MAX\s*=\s*\d+;/gm)) vm.runInContext(m[0], ctx); }
for (const fn of ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowNonCommonEq', '_rowMinority', '_newestBS', '_semiStyle', '_ttmCommonNI', 'deriveMetricsFromStatements', 'scorePEG', '_gdpAnnualAt', 'gdpAt', '_gdpQAt', 'gdpForBuffett', '_gdpInfoTxt', '_gdpYears', '_gdpRebuildAnnual', 'applyGdpFromSnapshot', '_cycleMetrics', 'scoreFundamental', 'scoreBuffett', '_mktScorePart', '_computeOverallScore', '_computeTrendScore', '_pctileVerdict', '_asof', '_stmtTimeline',
                  '_totalReturnCloses', '_mergeDivLists', '_periodReturns', '_shareFactorTimeline', '_shareFactorAt', 'scoreTechnicalWithSteps',
                  // statement helpers / Piotroski / debt capacity / normalized earnings / DCF engine
                  '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_ttmSum', '_cagrRows', '_histGrowth', '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit',
                  '_piotroski', '_bookYears', '_buffettBook', '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
                  '_dcfProject', '_reverseDCF', '_impliedGrowthVerdict', '_impliedROE', 'scorePEGFor', 'computeRiskRating', 'yoyGrowth',
                  '_prevPeriodIdx', '_isSemiAnnualRows', '_stmtFillGaps', 'mergeStatements', '_mergeStmtByAge', '_profitSpike', '_profitSpikeWhy']) {
  vm.runInContext(extractFunction(fn), ctx);
}
// profit-spike note (information only) — its threshold + cache
{ const m = html.match(/^const _PROFIT_SPIKE_X = [^;\n]+;/m); if (m) vm.runInContext(m[0].replace('const ', 'globalThis.'), ctx); vm.runInContext('globalThis._spikeCache = new WeakMap();', ctx); }
// Opportunity Radar (portfolio buy-timing) — consts first, then the pure functions.
for (const re of [/^const _AT_YR = [^;\n]+;/m, /^const _AT_ZONES = \{[\s\S]*?\n\};/m, /^const _atCache = [^;\n]+;/m, /^const _RADAR_TIE = [^;\n]+;/m,
                  /^const _GOLD_INFL = [^;\n]+;/m, /^const _BTC_HALVINGS = [^;\n]+;/m, /^const _BTC_HALVING_GAP_D = [^;\n]+;/m, /^const _BTC_ETF = \{[\s\S]*?\};/m,
                  /^const _FV_SCORE_RULE = '[^\n]+';$/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0], ctx);
}
for (const fn of ['dcfUpsideToScore', '_atZone', '_atClamp', '_atPct', '_atNormSeries', '_atCadence', '_atMonthly', '_atStates', '_atScore', '_atStats',
                  '_atEvidence', '_assetTiming', '_atCompute', '_pv3FundTiming', '_pv3StockOppFallback', '_radarNoTiming', '_pv3RadarRank',
                  // non-equity models (gold, bitcoin)
                  '_isSpotBitcoinETF', '_btcEtfFee', '_atDespike', '_atStaleNote', '_atCachedRun', '_btcHalvingInfo', '_btcPhase',
                  '_goldStates', '_goldScore', '_goldTiming', '_goldCompute', '_btcStates', '_btcScore', '_btcTiming', '_btcCompute']) {
  vm.runInContext(extractFunction(fn), ctx);
}
const { _atZone, _atNormSeries, _atStates, _atScore, _atEvidence, _assetTiming, _pv3FundTiming, _pv3StockOppFallback, _pv3RadarRank,
        _isSpotBitcoinETF, _btcEtfFee, _atDespike, _btcHalvingInfo, _btcPhase, _goldStates, _goldScore, _goldTiming, _btcStates, _btcScore, _btcTiming } = ctx;
// Data-job helpers (scripts/fetch_market_data.mjs) — same brace-matched extraction from the script.
const jobSrc = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
const jobCtx = vm.createContext({ console });
{
  const extractFrom = (src, name) => {
    const start = src.indexOf(`function ${name}(`);
    if (start < 0) throw new Error(`function ${name} not found in fetch_market_data.mjs`);
    let depth = 0;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
    }
    throw new Error(`unbalanced braces extracting ${name}`);
  };
  for (const re of [/^const DAY = [^;\n]+;/m, /^const isoDay = [^;\n]+;/m, /^const EV_KEEP_YEARS = [^;\n]+;/m, /^const GOLD_HIST_YEARS = [^;\n]+;/m, /^const CRYPTO_HIST_YEARS = [^;\n]+;/m, /^const GOLD_HIST_START = [^;\n]+;/m, /^const BTC_HIST_START  = [^;\n]+;/m]) {
    const m = jobSrc.match(re); if (!m) throw new Error(`${re} not found in fetch_market_data.mjs`);
    vm.runInContext(m[0], jobCtx);
  }
  for (const fn of ['parseChartEvents', 'mergeEventsCarry', 'unionByDay', 'parseGoldHistory', 'mergeDailyHistory', 'mergeGoldHistory', 'isDailyHistory', 'buildCrypto']) vm.runInContext(extractFrom(jobSrc, fn), jobCtx);
  // The history fetchers are async with an injectable fetcher — extract them with their `async` keyword.
  for (const fn of ['fetchDailyHistory', 'fetchGoldHistory', 'fetchCryptoHistory', 'backfillDaily', 'withBackfill']) vm.runInContext('async ' + extractFrom(jobSrc, fn), jobCtx);
}
const { parseChartEvents, mergeEventsCarry, parseGoldHistory, mergeGoldHistory, fetchGoldHistory,
        isDailyHistory, buildCrypto, fetchCryptoHistory, backfillDaily, withBackfill } = jobCtx;
vm.runInContext('let SAUDI_GDP_INFO = gdpForBuffett(Date.now()); let SAUDI_GDP_SAR = SAUDI_GDP_INFO.value;', ctx);
// `const` declarations aren't exposed on the context object — re-export the table by
// reference so tests can read its (mutating) values.
vm.runInContext('globalThis.__GDP = SAUDI_GDP_BY_YEAR;', ctx);
const { _num, deriveMetricsFromStatements, scorePEG, gdpAt, applyGdpFromSnapshot, __GDP,
        _cycleMetrics, scoreFundamental, scoreBuffett, _computeOverallScore, _computeTrendScore, _pctileVerdict,
        _asof, _stmtTimeline, _totalReturnCloses, _mergeDivLists, _periodReturns, _shareFactorTimeline,
        _shareFactorAt, scoreTechnicalWithSteps,
        _yearsBetween, _sameQtrLastYearIdx, _ttmSum, _cagrRows, _histGrowth, _normalizedEarnings, _peUnreliable, _piotroski, _debtMetrics,
        _ndEbitdaTier, _coverTier, _leverageCapacity, _dcfProject, _reverseDCF, _impliedGrowthVerdict, _impliedROE,
        scorePEGFor, computeRiskRating, yoyGrowth, __setNormMed, _prevPeriodIdx, _isSemiAnnualRows, _stmtFillGaps, mergeStatements, _mergeStmtByAge,
        _profitSpike, _profitSpikeWhy } = ctx;

// ── tiny assertion harness ──
let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-6
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { passed++; }
  else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}

// ════════ _num ════════
eq(_num('1,234.5'), 1234.5, '_num parses comma-grouped strings');
eq(_num(42), 42, '_num passes numbers through');
eq(_num(null), null, '_num(null) → null');
eq(_num('abc'), null, '_num(non-numeric) → null');

// ════════ deriveMetricsFromStatements — 4-quarter TTM ════════
{
  const qIS = [
    { fiscal_date: '2026-03-31', revenue: 100, net_income: 10, eps: 1.0 },
    { fiscal_date: '2025-12-31', revenue: 110, net_income: 11, eps: 1.1 },
    { fiscal_date: '2025-09-30', revenue: 90,  net_income: 9,  eps: 0.9 },
    { fiscal_date: '2025-06-30', revenue: 100, net_income: 10, eps: 1.0 },
  ];
  const m = deriveMetricsFromStatements(null, { is: qIS });
  eq(m.ttmRev, 400, 'TTM revenue = sum of last 4 quarters');
  eq(m.ttmNI, 40, 'TTM net income = sum of last 4 quarters');
  eq(m.ttmMethod, '4Q TTM', 'TTM method labelled 4Q TTM');
  eq(m.eps, 4.0, 'TTM EPS = sum of 4 quarterly basic EPS');
  eq(m.npm, 0.1, 'Net margin = TTM NI / TTM revenue');
}

// ════════ EPS derived from NI/shares when basicEPS missing ════════
{
  // One quarter has both eps and NI → implied shares = 10/1.0 = 10.
  // Missing-EPS quarters derive eps = NI / 10.
  const qIS = [
    { fiscal_date: '2026-03-31', revenue: 100, net_income: 10, eps: 1.0 },
    { fiscal_date: '2025-12-31', revenue: 100, net_income: 12, eps: null },
    { fiscal_date: '2025-09-30', revenue: 100, net_income: 8,  eps: null },
    { fiscal_date: '2025-06-30', revenue: 100, net_income: 10, eps: null },
  ];
  const m = deriveMetricsFromStatements(null, { is: qIS });
  eq(m.eps, 4.0, 'TTM EPS fills missing quarters from NI ÷ implied shares');
}

// ════════ Semi-annual: cumulative style (IFRS Saudi interim) ════════
{
  // Jun row = H1 (6mo), Dec row = FY (12mo): Dec ≈ 2× Jun → cumulative.
  // TTM proxy = the Dec FY row.
  const qIS = [
    { fiscal_date: '2025-06-30', revenue: 100, net_income: 10, eps: 0.5 },
    { fiscal_date: '2024-12-31', revenue: 200, net_income: 20, eps: 1.0 },
  ];
  const m = deriveMetricsFromStatements(null, { is: qIS });
  eq(m.ttmRev, 200, 'semi-annual cumulative: TTM revenue = prior Dec FY row');
  eq(m.ttmMethod, '2H FY', 'semi-annual cumulative labelled 2H FY');
}

// ════════ Semi-annual: period/standalone style ════════
{
  // Dec row ≈ Jun row → each covers 6 months: TTM = H1 + H2.
  const qIS = [
    { fiscal_date: '2025-06-30', revenue: 100, net_income: 10, eps: 0.5 },
    { fiscal_date: '2024-12-31', revenue: 105, net_income: 11, eps: 0.55 },
  ];
  const m = deriveMetricsFromStatements(null, { is: qIS });
  eq(m.ttmRev, 205, 'semi-annual period style: TTM revenue = H1 + H2 sum');
  eq(m.ttmMethod, '2H Sum', 'semi-annual period style labelled 2H Sum');
  eq(m.eps, 1.05, 'semi-annual period style: EPS = sum of both halves');
}

// ════════ Semi-annual: Dec row most recent (already 12 months) ════════
{
  const qIS = [
    { fiscal_date: '2025-12-31', revenue: 210, net_income: 21, eps: 1.05 },
    { fiscal_date: '2025-06-30', revenue: 100, net_income: 10, eps: 0.5 },
  ];
  const m = deriveMetricsFromStatements(null, { is: qIS });
  eq(m.ttmRev, 210, 'semi-annual Dec-latest: TTM revenue = Dec FY row directly');
}

// ════════ Annual fallback when no quarterlies ════════
{
  const aIS = [
    { fiscal_date: '2025-12-31', revenue: 500, net_income: 50, eps: 2.5 },
    { fiscal_date: '2024-12-31', revenue: 400, net_income: 40, eps: 2.0 },
  ];
  const m = deriveMetricsFromStatements({ is: aIS }, null);
  eq(m.ttmRev, 500, 'annual fallback: TTM revenue = latest FY');
  eq(m.ttmMethod, 'FY Latest', 'annual fallback labelled FY Latest');
  eq(m.eps, 2.5, 'annual fallback: EPS = latest FY EPS');
  eq(m.rg, 0.25, 'revenue growth YoY from two annual rows');
  eq(m.eg, 0.25, 'earnings growth YoY from two annual rows');
}

// ════════ Balance sheet ratios ════════
{
  const aIS = [{ fiscal_date: '2025-12-31', revenue: 500, net_income: 50, eps: 2.5 }];
  const aBS = [{ fiscal_date: '2025-12-31', total_equity: 250, total_assets: 2e9, long_term_debt: 100 }];
  const m = deriveMetricsFromStatements({ is: aIS, bs: aBS }, null);
  eq(m.roe, 0.2, 'ROE = TTM NI / equity');
  eq(m.de, 40, 'D/E (%) = long-term debt / equity × 100');
  eq(m.assets, 2, 'assets reported in billions');
}

// ════════ FCF TTM from quarterly cash flows ════════
{
  const qCF = [
    { fiscal_date: '2026-03-31', free_cash_flow: 5 },
    { fiscal_date: '2025-12-31', free_cash_flow: 6 },
    { fiscal_date: '2025-09-30', free_cash_flow: -2 },
    { fiscal_date: '2025-06-30', free_cash_flow: 4 },
  ];
  const m = deriveMetricsFromStatements(null, { cf: qCF });
  eq(m.fcf, true, 'FCF flag true when 4-quarter sum positive');
}

// ════════ scorePEG ════════
{
  const r = scorePEG(15, 0.15);
  eq(r.peg, 1.0, 'PEG = PE / (growth × 100)');
  eq(r.score, 58, 'PEG 1.0 lands in the fair band (+8)');
}
{
  // Growth above 25% must be capped — one-off spikes shouldn't produce tiny PEGs.
  const r = scorePEG(20, 0.50);
  eq(r.peg, 0.8, 'growth capped at 25% before PEG (20 / 25 = 0.8)');
  eq(r.score, 68, 'capped PEG 0.8 lands in the undervalued band (+18)');
}
{
  // 3 annual rows present → growth comes from the 2-year EPS CAGR, not eg.
  const annIS = [
    { fiscal_date: '2025-12-31', eps: '1.44' },
    { fiscal_date: '2024-12-31', eps: '1.20' },
    { fiscal_date: '2023-12-31', eps: '1.00' },
  ];
  const r = scorePEG(24, 0.05, annIS); // CAGR = sqrt(1.44) − 1 = 20%
  eq(r.peg, 1.2, 'PEG uses 2-yr EPS CAGR from statements over single-year eg');
}
eq(scorePEG(15, -0.10).peg, null, 'negative growth → PEG null');
eq(scorePEG(15, -0.10).score, 50, 'negative growth → neutral score 50');
eq(/flat or falling/.test(scorePEG(15, -0.10).steps[0].why), true, 'falling earnings: PEG step says why it is neutral (not "cannot calculate")');
eq(/Cannot calculate/.test(scorePEG(-5, 0.10).steps[0].why), true, 'loss-maker (P/E ≤ 0): PEG step keeps "cannot calculate"');
eq(scorePEG(null, 0.15).peg, null, 'missing P/E → PEG null');
eq(scorePEG(15, null).score, 50, 'missing growth → neutral score 50');
{
  const r = scorePEG(10, 0.25);
  eq(r.peg, 0.4, 'PEG below 0.5');
  eq(r.score, 75, 'PEG < 0.5 → exceptional band (+25)');
}

{
  const st = scoreFundamental({ sector: 'Consumer', rg: -0.06 }).steps.find(s => s.label === 'Revenue Growth');
  eq(st.delta === -10 && /more than 5%/.test(st.why), true, 'fundamental: revenue decline > 5% → −10, label matches the −5% threshold');
}

// ════════ dcfUpsideToScore — smooth log-ratio fair-value score (2026-12-03) ════════
{
  const f = ctx.dcfUpsideToScore;
  eq(f(null), 50, 'fair value: no upside → neutral 50');
  eq(f(NaN), 50, 'fair value: non-finite upside → neutral 50');
  eq(f(0), 50, 'fair value = price → 50');
  eq(f(0.5), 76, 'fair value 1.5× price (+50%) → 76');
  eq(f(1), 88, 'fair value 2× price (+100%) → 88');
  eq(f(3), 98, 'fair value 4× price (+300%) → 98');
  eq(f(-1 / 3), 24, 'fair value ⅔ of price (−33%) → 24');
  eq(f(-0.5), 12, 'fair value ½ of price (−50%) → 12');
  eq(f(-0.75), 2, 'fair value ¼ of price (−75%) → 2');
  eq(f(-1), 0, 'fair value ≤ 0 → 0');
  eq(f(-1.4), 0, 'negative fair value (upside < −100%) → 0');
  eq([0.5, 1, 3].every(u => f(u) + f(1 / (1 + u) - 1) === 100), true, 'symmetric in ratio terms: 1.5×/⅔×, 2×/½×, 4×/¼× sum to 100');
  eq(f(0.6) < f(3) && f(3) < 100, true, 'no clamp: +60% (80) and +300% (98) no longer both score 100');
  eq(f(0.6), 80, '+60% → 80');
  eq(f(-0.6) > 0 && f(-0.6) < f(-0.5), true, 'no clamp below: −60% scores above 0 and below −50%');
  let mono = true, prev = -1;
  for (let u = -0.99; u <= 10; u += 0.01) { const s = f(u); if (s < prev) mono = false; prev = s; }
  eq(mono, true, 'fair-value score never falls as the upside rises (−99% … +1000%)');
  eq(Math.abs(f(0.1) - 50 - 50 * Math.tanh(Math.log(1.1) / Math.LN2)) <= 0.5, true, 'formula 50 + 50·tanh(ln(1+u)/ln 2), rounded');
}

// ════════ gdpAt — mid-year-anchored interpolation ════════
{
  const jul1 = y => Date.UTC(y, 6, 1);
  // Each annual figure is the value exactly at its mid-year anchor.
  eq(gdpAt(jul1(2024)), __GDP[2024], 'gdpAt at mid-2024 returns the 2024 figure exactly');
  eq(gdpAt(jul1(2025)), __GDP[2025], 'gdpAt at mid-2025 returns the 2025 figure exactly');
  // Halfway between two anchors → halfway between the two figures.
  const mid = (jul1(2024) + jul1(2025)) / 2;
  const expectMid = (__GDP[2024] + __GDP[2025]) / 2;
  eq(gdpAt(mid), expectMid, 'gdpAt halfway between anchors interpolates linearly');
  // Clamps below the first / above the last anchor.
  eq(gdpAt(jul1(2000)), __GDP[2019], 'gdpAt clamps to first year before the table');
  eq(gdpAt(jul1(2099)), __GDP[2026], 'gdpAt clamps to last year after the table');
}

// ════════ applyGdpFromSnapshot — World Bank merge over the seed table ════════
{
  const before2024 = __GDP[2024];
  // Authoritative WB actuals override matching years; new years extend the table.
  const changed = applyGdpFromSnapshot({ 2024: before2024 + 5e9, 2027: 5.5e12 });
  eq(changed, 2, 'applyGdpFromSnapshot reports 2 changed years');
  eq(__GDP[2024], before2024 + 5e9, 'WB actual overrides the seed 2024 value');
  eq(__GDP[2027], 5.5e12, 'WB adds a new year beyond the seed table');
  // Identical/invalid payloads are no-ops.
  eq(applyGdpFromSnapshot({ 2024: before2024 + 5e9 }), 0, 'unchanged value is not re-counted');
  eq(applyGdpFromSnapshot({ 2028: -1, 2029: 0 }), 0, 'non-positive values are ignored');
  eq(applyGdpFromSnapshot(null), 0, 'null payload → 0 changes');
}

// ════════ _cycleMetrics — through-cycle median from annual statements ════════
{
  const annual = {
    is: [
      { fiscal_date:'2024-12-31', revenue:100, net_income:10 },
      { fiscal_date:'2023-12-31', revenue:100, net_income:20 },
      { fiscal_date:'2022-12-31', revenue:100, net_income:30 },
    ],
    bs: [
      { fiscal_date:'2024-12-31', total_equity:100 },
      { fiscal_date:'2023-12-31', total_equity:100 },
      { fiscal_date:'2022-12-31', total_equity:100 },
    ],
  };
  const m = _cycleMetrics({ rawTwelveData:{ annual } });
  eq(m.roe, 0.20, '_cycleMetrics ROE = median of [0.10,0.20,0.30]');
  eq(m.npm, 0.20, '_cycleMetrics net margin = median of yearly margins');
  eq(m.years, 3, '_cycleMetrics reports the number of years used');
  eq(_cycleMetrics({ rawTwelveData:{ annual:{ is:[annual.is[0]] } } }), null, 'single annual row → null (need ≥2)');
  eq(_cycleMetrics({}), null, 'no annual statements → null');
}

// ════════ scoreFundamental — sector-aware D/E ════════
{
  const base = { pe:null, pb:null, roe:null, npm:null, dy:null, fcf:null, rg:null, eg:null, de:90 };
  const deStep = stock => scoreFundamental(stock).steps.find(s => s.label === 'Debt/Equity');
  // 90% D/E is "elevated" (+2) for an asset-light consumer business …
  eq(deStep({ ...base, sector:'Consumer' }).delta, 2, 'D/E 90% → +2 for Consumer (base bands)');
  // … but "moderate" (+7) for a utility, whose bands are widened ×2.5 (50→125).
  eq(deStep({ ...base, sector:'Utilities' }).delta, 7, 'D/E 90% → +7 for Utilities (widened bands)');
}

// ════════ scoreFundamental / scoreBuffett — through-cycle ROE for cyclicals ════════
{
  // Energy name: latest TTM ROE is a trough 4%, but the 3-year median is a healthy 15%.
  const annual = {
    is: [ { fiscal_date:'2024-12-31', revenue:100, net_income:15 },
          { fiscal_date:'2023-12-31', revenue:100, net_income:15 },
          { fiscal_date:'2022-12-31', revenue:100, net_income:15 } ],
    bs: [ { fiscal_date:'2024-12-31', total_equity:100 },
          { fiscal_date:'2023-12-31', total_equity:100 },
          { fiscal_date:'2022-12-31', total_equity:100 } ],
  };
  const cyc = { pe:null, pb:null, npm:null, de:null, dy:null, fcf:null, rg:null, eg:null,
                roe:0.04, sector:'Energy', rawTwelveData:{ annual } };
  const fStep = scoreFundamental(cyc).steps.find(s => s.label === 'ROE');
  eq(fStep.delta, 9, 'cyclical ROE scored on 15% through-cycle median (+9), not the 4% trough (−5)');
  eq(/avg/.test(fStep.raw), true, 'through-cycle ROE is tagged "(Ny avg)" in the breakdown');
  // Non-cyclical sector with the same 4% TTM ROE stays on the trough value.
  const non = { ...cyc, sector:'Consumer' };
  eq(scoreFundamental(non).steps.find(s => s.label === 'ROE').delta, -5, 'non-cyclical sector uses latest 4% ROE (−5)');
}

// ════════ NaN metric must not fall through to the most-negative band ════════
{
  const base = { pe:null, pb:null, npm:null, de:null, dy:null, fcf:null, rg:null, eg:null, sector:'Consumer' };
  // Fundamental: a NaN ROE is skipped entirely (no ROE step), not scored as −18.
  eq(scoreFundamental({ ...base, roe:NaN }).steps.find(s=>s.label==='ROE'), undefined, 'fundamental: NaN ROE adds no ROE step');
  // Buffett: a NaN ROE is reported as "Missing" (−5), not "Negative ROE" (−22).
  const bStep = scoreBuffett({ ...base, roe:NaN }).steps.find(s=>s.label==='ROE (Return on Equity)');
  eq(bStep.raw, 'Missing', 'buffett: NaN ROE → Missing, not the −22 negative band');
  eq(bStep.delta, -5, 'buffett: NaN ROE delta is −5 (data gap), not −22');
}

// ════════ _computeOverallScore — no spurious zero on thin-data days ════════
{
  // Only breadth signals available (no valuation) in a weak tape → null, NOT 0.
  eq(_computeOverallScore({ breadth:0.10, breadth200:0.10 }), null, 'breadth-only thin day → null (no false 0)');
  // A single valuation signal isn't enough (need ≥3 components total).
  eq(_computeOverallScore({ wtdAvg:20 }), null, 'one component → null (needs ≥3)');
  eq(_computeOverallScore(null), null, 'null market conditions → null');
  // Full set of signals → valuation parts only (breadth is the Trend Gauge now):
  // sP=.5 sDY=.5 sPB=(2-1.6)/.8=.5 sPS=(1.5-2.3)/1.2→0 → mean 1.5/4 = .375 → 38.
  const s = _computeOverallScore({ wtdAvg:20, breadth:0.5, breadth200:0.5, wtdDY:0.03, wtdPB:2, mktPS:1.5 });
  eq(s, 38, 'full signal set blends to 38/100 with recalibrated P/B & P/S anchors');
  // Breadth no longer props up the VALUATION score: P/E + 2 breadth = one valuation part → null.
  eq(_computeOverallScore({ wtdAvg:18, breadth:0.6, breadth200:0.55 }), null, 'P/E + breadth only → null (breadth is trend, not valuation)');
  eq(typeof _computeOverallScore({ wtdAvg:18, wtdPB:2 }), 'number', 'two valuation parts → a number');
  // Breadth-only weak tape no longer drags valuation to 0: same valuation, any breadth → same score.
  eq(_computeOverallScore({ wtdAvg:20, wtdDY:0.03, breadth:0.05, breadth200:0.05 }),
     _computeOverallScore({ wtdAvg:20, wtdDY:0.03, breadth:0.95, breadth200:0.95 }), 'valuation score independent of breadth');
  // Percentile scaling when history exists: P/E at its 90th %ile, DY at its 90th %ile (yield → cheap end).
  const pct = (k) => ({ pe:0.9, dy:0.9 })[k] ?? null;
  eq(_computeOverallScore({ wtdAvg:20, wtdDY:0.03 }, pct), 50, 'percentile parts: P/E .9 rich + DY .9 (=.1 rich) → 50');
  eq(_computeOverallScore({ wtdAvg:20, wtdDY:0.03, wtdPB:2 }, pct), Math.round((0.9+0.1+0.5)/3*100), 'missing history for P/B → falls back to its anchor');
}

// ════════ _computeTrendScore — separate trend gauge ════════
{
  eq(_computeTrendScore(null), null, 'null → null');
  eq(_computeTrendScore({ breadth:0.5 }), null, 'one trend part → null (needs ≥2)');
  // anchors: br50 (0.55-.3)/.5=.5, br200 (0.8-.3)/.5=1, hl52 = 0.3 → mean 1.8/3 = .6 → 60
  eq(_computeTrendScore({ breadth:0.55, breadth200:0.8, hl52Ratio:0.3 }), 60, 'anchor blend of breadth50/200 + 52w ratio');
  eq(_computeTrendScore({ breadth:0.55, breadth200:0.8, wtdAvg:30 }), 75, 'valuation inputs ignored by the trend gauge');
  eq(_computeTrendScore({ breadth:0.1, breadth200:0.1, hl52Ratio:0.1 }, k => 0.4), 40, 'percentile scaling within own history');
}

// ════════ _stmtTimeline / _asof — consecutive-quarter TTM + filing-date availability ════════
{
  const D = s => new Date(s).getTime(), DAY = 864e5;
  // Bank-style gap: 2025-09-30 quarter missing (null). Old code summed Q4-24..Q2-25 + Q4-25.
  const q = [
    { fiscal_date:'2024-12-31', net_income:10 }, { fiscal_date:'2025-03-31', net_income:11 },
    { fiscal_date:'2025-06-30', net_income:12 }, { fiscal_date:'2025-09-30', net_income:null },
    { fiscal_date:'2025-12-31', net_income:13 }, { fiscal_date:'2026-03-31', net_income:14 },
    { fiscal_date:'2026-06-30', net_income:15 }, { fiscal_date:'2026-09-30', net_income:16 },
  ];
  const a = [ { fiscal_date:'2024-12-31', net_income:40 }, { fiscal_date:'2025-12-31', net_income:50 } ];
  const tl = _stmtTimeline(q, a, 'net_income', true);
  // FY2025 annual is public 2025-12-31 + 90d = 2026-03-31; before that FY2024 (40) is in force.
  eq(_asof(tl, D('2026-03-30')), 40, 'before FY2025 filing date → FY2024 annual (no look-ahead)');
  eq(_asof(tl, D('2026-04-01')), 50, 'after FY2025 filing → annual (non-consecutive quarters never summed)');
  eq(_asof(tl, D('2026-08-20')), 50, 'Q2-26 window spans the missing quarter → still the annual');
  eq(_asof(tl, D('2026-11-13')), 50, 'Q3-26 TTM not public until +45d');
  eq(_asof(tl, D('2026-11-15')), 13+14+15+16, 'first 4 consecutive quarters → TTM from filing date');
  eq(_asof(tl, D('2025-01-01')), null, 'before the first availability → null (no extrapolation)');
  // Half-yearly reporter (rows ~182 days apart) must never be summed as 4 "quarters" (2× earnings).
  const h = [ '2024-06-30','2024-12-31','2025-06-30','2025-12-31' ].map((d,i) => ({ fiscal_date:d, net_income:5+i }));
  const tlh = _stmtTimeline(h, [{ fiscal_date:'2025-12-31', net_income:13 }], 'net_income', true);
  eq(_asof(tlh, D('2026-06-01')), 13, 'semi-annual rows → annual figure, not a 2-year sum');
  // Stale: last figure (Q3-26, period end 2026-09-30) older than 550 days → null.
  eq(_asof(tl, D('2026-09-30') + 549*DAY), 58, 'still in force just inside 550 days');
  eq(_asof(tl, D('2026-09-30') + 551*DAY), null, 'a figure whose period ended >550 days ago is stale → null');
  // Point metric (equity): quarterly value available from period end + 45d.
  const eqTl = _stmtTimeline([{ fiscal_date:'2026-06-30', total_equity:100 }], [], 'total_equity', false);
  eq(_asof(eqTl, D('2026-08-10')), null, 'equity not public before +45d');
  eq(_asof(eqTl, D('2026-08-20')), 100, 'equity public after +45d');
}

// ════════ _pctileVerdict — relative-to-history valuation labels ════════
{
  // richHigh: a low percentile = cheap (e.g. P/S near its multi-year low).
  eq(_pctileVerdict(0.12, 'richHigh').label, 'Cheap',  'P/S at 12th %ile of its history → Cheap');
  eq(_pctileVerdict(0.90, 'richHigh').label, 'Rich',   'P/S at 90th %ile → Rich');
  eq(_pctileVerdict(0.50, 'richHigh').label, 'Near avg','mid percentile → Near avg');
  // richLow: a HIGH yield (high percentile) = cheap, so the scale inverts.
  eq(_pctileVerdict(0.90, 'richLow').label,  'Cheap',  'dividend/earnings yield at 90th %ile → Cheap');
  eq(_pctileVerdict(0.10, 'richLow').label,  'Rich',   'yield at 10th %ile → Rich');
  // Colours track the verdict (green cheap, red rich).
  eq(_pctileVerdict(0.05, 'richHigh').col, '#2ed573', 'cheap → green');
  eq(_pctileVerdict(0.95, 'richHigh').col, '#e74c3c', 'rich → red');
}

// ════════ _totalReturnCloses — dividend-adjusted (total-return) series ════════
{
  const DAYS = 86400, T0 = Date.UTC(2025, 0, 5, 7) / 1000;          // 07:00 UTC ≈ Tadawul close stamp
  const ts = [0, 1, 2, 3, 4].map(i => T0 + i * DAYS);
  const c  = [10, 10, 10, 9.5, 9.6];
  // No events → the very same array (stocks without dividends behave exactly as before).
  const none = _totalReturnCloses(c, ts, []);
  eq(none.c === c, true, 'TR: no events → input array returned unchanged');
  eq(none.n, 0, 'TR: no events → 0 dividends applied');
  eq(_totalReturnCloses(c, ts.slice(1), [[ts[3], 0.5]]).n, 0, 'TR: length mismatch → passthrough');
  // Single dividend: ex-date = day 3, prior close 10 → factor 0.95 on days 0-2; ex-day and after untouched.
  const one = _totalReturnCloses(c, ts, [[ts[3] - 3600 * 4, 0.5]]);   // ex-date stamped 03:00 UTC same day
  eq(one.n, 1, 'TR: single dividend applied once');
  eq(one.c, [9.5, 9.5, 9.5, 9.5, 9.6], 'TR: closes before the ex-date scaled by 1 − D/prior close');
  eq(one.c[4], c[4], 'TR: last close equals the real price');
  eq(one.c[4] / one.c[0] - 1, 9.6 / 9.5 - 1, 'TR: total return +1.05% where price return is −4%');
  // Multiple dividends: product of factors for the earliest closes.
  const two = _totalReturnCloses(c, ts, [[ts[1], 0.2], [ts[3], 0.5]]);
  eq(two.n, 2, 'TR: two dividends applied');
  eq(two.c[0], 10 * (1 - 0.2 / 10) * 0.95, 'TR: close before both ex-dates gets both factors');
  eq(two.c[1], 10 * 0.95, 'TR: close between the ex-dates gets only the later factor');
  // Dividend on the first day / before the series → nothing earlier to adjust.
  eq(_totalReturnCloses(c, ts, [[ts[0], 0.5]]).n, 0, 'TR: ex-date on the first close → no adjustment');
  eq(_totalReturnCloses(c, ts, [[ts[0] - 30 * DAYS, 0.5]]).n, 0, 'TR: ex-date before the series → no adjustment');
  // Dividend on the last day → every earlier close adjusted, last close untouched.
  const last = _totalReturnCloses(c, ts, [[ts[4], 0.48]]);
  eq(last.c, [10, 10, 10, 9.5, 9.6].map((v, i) => i < 4 ? v * (1 - 0.48 / 9.5) : v), 'TR: ex-date on the last close adjusts all earlier closes');
  // Ex-date after the last close: the drop is not in our data yet → ignored.
  eq(_totalReturnCloses(c, ts, [[ts[4] + 5 * DAYS, 0.5]]).n, 0, 'TR: ex-date after the last close → ignored');
  // Missing prior close (data hole > 15 days): cum-dividend price = ex-day close + dividend.
  const tg = [T0, T0 + 40 * DAYS, T0 + 41 * DAYS], cg = [8, 10, 10.2];
  const gap = _totalReturnCloses(cg, tg, [[tg[1], 1]]);
  eq(gap.c[0], 8 * (1 - 1 / (10 + 1)), 'TR: missing prior close → factor from ex-day close + dividend');
  // Millisecond timestamps behave the same; same-day amounts are summed; absurd dividends skipped.
  eq(_totalReturnCloses(c, ts.map(t => t * 1000), [[ts[3], 0.5]]).c, one.c, 'TR: ms timestamps accepted');
  eq(_totalReturnCloses(c, ts, [[ts[3], 0.3], [ts[3] + 60, 0.2]]).c, one.c, 'TR: same-day dividends summed');
  eq(_totalReturnCloses(c, ts, [[ts[3], 6]]).n, 0, 'TR: dividend ≥ 50% of price treated as a data error');
  // Technical score on a high-yielder: flat price that only drops on ex-dates → momentum not negative.
  const N = 80, tsl = Array.from({ length: N }, (_, i) => T0 + i * DAYS);
  const raw = Array.from({ length: N }, (_, i) => i < 70 ? 20 : 19);  // 1 SAR dividend went ex on day 70
  const trS = _totalReturnCloses(raw, tsl, [[tsl[70], 1]]);
  eq(scoreTechnicalWithSteps(raw).momentum < -0.04, true, 'TR: raw series books the dividend as a −5% month');
  eq(scoreTechnicalWithSteps(trS.c).momentum, 0, 'TR: total-return momentum is flat (dividend is not a loss)');
  // _mergeDivLists: union by day, first list wins a shared day, within-list same-day summed.
  eq(_mergeDivLists([[ts[1], 0.2]], [[ts[1] + 120, 0.2001], [ts[3], 0.5]]), [[ts[1], 0.2], [ts[3], 0.5]], 'merge: snapshot wins shared day, live adds new day');
  eq(_mergeDivLists(null, [[ts[3], 0.3], [ts[3] + 60, 0.2]]), [[ts[3], 0.5]], 'merge: same-day amounts in one list summed');
}

// ════════ _periodReturns — windows, YTD base, reachability ════════
{
  const DAYS = 86400, end = Date.UTC(2026, 10, 30, 7) / 1000;          // 2026-11-30
  const n = 800, ts = Array.from({ length: n }, (_, i) => end - (n - 1 - i) * DAYS);
  const px = ts.map((_, i) => 100 * Math.pow(1.0005, i));
  const r = _periodReturns(px, null, ts);
  eq(r['1Y'].px, Math.pow(1.0005, 365) - 1, '1Y price return over exactly 365 days');
  eq(r['1Y'].tr, r['1Y'].px, 'no TR series → tr equals price return');
  eq(r['3Y'], null, '3Y unreachable with ~2.2y of history → null');
  const ytdBase = ts.findIndex(t => t >= Date.UTC(2026, 0, 1) / 1000) - 1;   // last close of 2025
  eq(r['YTD'].px, px[n - 1] / px[ytdBase] - 1, 'YTD measured from the previous year\'s final close');
  // With a dividend: TR beats price by the reinvested dividend.
  const divDay = n - 100;
  const pxD = px.map((v, i) => i >= divDay ? v - 3 : v);
  const trD = _totalReturnCloses(pxD, ts, [[ts[divDay], 3]]).c;
  const rD = _periodReturns(pxD, trD, ts);
  eq(rD['1Y'].tr > rD['1Y'].px, true, 'high-yield stock: 1Y total return > price return');
  eq(Math.abs(rD['1M'].tr - rD['1M'].px) < 1e-12, true, 'window without an ex-date: TR = price return');
  // Series starting 1 day after the 5Y window start → first close accepted (≤7 days late).
  const ts5 = Array.from({ length: 1826 }, (_, i) => end - (1825 - i) * DAYS);
  eq(_periodReturns(ts5.map(() => 1), null, ts5)['5Y'] != null, true, '5Y accepted when history starts ≤7 days late');
  eq(_periodReturns([1], null, [end])['1M'], null, 'single close → null');
}

// ════════ _shareFactorTimeline / _shareFactorAt — market-cap share-count history ════════
{
  const Y = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const rows = (pairs) => pairs.map(([d, v]) => ({ fiscal_date: d, ordinary_shares_number: v }));
  // Rights issue between Q2 and Q3 2024: 100 → 150 shares. Earlier caps must use 100/150.
  const q = rows([['2024-03-31', 100], ['2024-06-30', 100], ['2024-09-30', 150], ['2024-12-31', 150]]);
  const tl = _shareFactorTimeline(q, [], []);
  eq(tl.map(p => +p.f.toFixed(6)), [0.666667, 0.666667, 1, 1], 'rights issue: factor 100/150 before, 1 after');
  eq(_shareFactorAt(tl, Y('2023-01-01')), 2 / 3, 'before the first report → earliest count');
  eq(_shareFactorAt(tl, Y('2024-08-15')), 2 / 3, 'step as of period end: Q2 count until the Q3 period end');
  eq(_shareFactorAt(tl, Y('2024-10-01')), 1, 'after the Q3 period end → today\'s count');
  eq(_shareFactorAt(null, Y('2024-10-01')), 1, 'no timeline → factor 1');
  // Bonus issue reported AS IS (2:1 split between Q2 and Q3; closes are split-adjusted by Yahoo)
  // → split-adjusted counts are flat → no factor needed.
  const split = [[Y('2024-08-15') / 1000, 2, 1]];
  eq(_shareFactorTimeline(rows([['2024-03-31', 100], ['2024-06-30', 100], ['2024-09-30', 200], ['2024-12-31', 200]]), [], split),
     null, 'bonus/split as reported → adjusted counts flat → null (factor 1)');
  // Counts already RESTATED for the split (flat 200s): not applied twice.
  eq(_shareFactorTimeline(rows([['2024-03-31', 200], ['2024-06-30', 200], ['2024-09-30', 200]]), [], split),
     null, 'counts already restated for the split → split not applied again');
  // Bonus 2:1 plus a later 25% rights issue: split-adjust first, then the rights step remains.
  const both = _shareFactorTimeline(rows([['2024-03-31', 100], ['2024-09-30', 200], ['2025-03-31', 250]]), [], split);
  eq(both.map(p => +p.f.toFixed(4)), [0.8, 0.8, 1], 'bonus + rights issue: only the rights issue moves the factor');
  // Splits outside the reported range scale every point equally → cancel.
  eq(_shareFactorTimeline(q, [], [[Y('2026-01-10') / 1000, 11, 10]]).map(p => +p.f.toFixed(6)), [0.666667, 0.666667, 1, 1], 'split after the last report cancels out');
  // Missing / insufficient data → null (today's behaviour).
  eq(_shareFactorTimeline([{ fiscal_date: '2024-03-31', total_equity: 5 }], [], []), null, 'field missing → null');
  eq(_shareFactorTimeline(rows([['2024-03-31', 100]]), [], []), null, 'one data point → null');
  eq(_shareFactorTimeline(null, undefined, null), null, 'no rows at all → null');
  // Treasury-share noise (< 1%) ignored; unit-error outliers dropped; annual wins a same-date tie.
  eq(_shareFactorTimeline(rows([['2024-03-31', 100], ['2024-06-30', 100.5], ['2024-09-30', 99.6]]), [], []), null, 'changes < 1% → null');
  eq(_shareFactorTimeline(rows([['2024-03-31', 100], ['2024-06-30', 100000], ['2024-09-30', 100]]), [], []), null, 'x1000 unit error dropped');
  const tie = _shareFactorTimeline(rows([['2024-12-31', 999]]), rows([['2023-12-31', 100], ['2024-12-31', 150]]), []);
  eq(tie.map(p => +p.f.toFixed(6)), [0.666667, 1], 'annual row wins a same-date tie with a quarterly row');
}

// ════════ data job: parseChartEvents / mergeEventsCarry ════════
{
  const now = Date.UTC(2026, 11, 1) / 1000, D = 86400;
  const j = { chart: { result: [{ meta: {}, events: {
    dividends: { a: { amount: 0.5, date: now - 100 * D }, b: { amount: 0.5, date: now - 100 * D + 60 },  // duplicate
                 c: { amount: 0.25, date: now - 100 * D + 120 },                                           // 2nd payment same day
                 d: { amount: 1.2, date: now - 400 * D }, old: { amount: 9, date: now - 12 * 365.25 * D } },
    splits: { s: { date: now - 300 * D, numerator: 11, denominator: 10, splitRatio: '11:10' } } } }] } };
  const ev = parseChartEvents(j, now);
  eq(ev.d, [[now - 400 * D, 1.2], [now - 100 * D, 0.75]], 'job: dividends sorted, duplicate dropped, same-day payments summed, >11y dropped');
  eq(ev.s, [[now - 300 * D, 11, 10]], 'job: split kept as [date, num, den]');
  eq(parseChartEvents({ chart: { result: null, error: { code: 'Not Found' } } }, now), null, 'job: no result → null (failure, carry previous)');
  eq(parseChartEvents({ chart: { result: [{ meta: {} }] } }, now), { d: [], s: [] }, 'job: result without events → empty (non-payer)');
  const prev = { fetched: 1, data: { A: { d: [[1, 1]] }, B: { d: [[2, 2]] }, C: { s: [[3, 2, 1]] } } };
  const out = mergeEventsCarry(['A', 'B', 'C', 'D'], { A: { d: [[5, 5]], s: [] }, B: { d: [], s: [] } }, prev, { ok: 2 }, 999);
  eq(out.data, { A: { d: [[5, 5]] }, C: { s: [[3, 2, 1]] } }, 'job: fresh data replaces, fetched-empty removes, failed carries previous');
  eq(out.fetched, 1, 'job: < 80% fetched → keep previous fetched time (retry next run)');
  eq(mergeEventsCarry(['A'], { A: { d: [], s: [] } }, null, { ok: 1 }, 999).fetched, 999, 'job: ≥ 80% fetched → fetched = now');
}

// ════════ data job: gold price history (GC=F, ~10y daily) ════════
{
  const D = 86400, now = Date.UTC(2026, 11, 1, 12) / 1000;
  const mk = (days, closes) => ({ chart: { result: [{ meta: { regularMarketPrice: closes[closes.length - 1] },
    timestamp: days.map(d => now - d * D), indicators: { quote: [{ close: closes }] } }] } });
  const h = parseGoldHistory(mk([3, 2, 1, 0], [2000.123, null, 2010.5, 2020]));
  eq(h, { timestamps: [now - 3 * D, now - D, now], closes: [2000.12, 2010.5, 2020] }, 'gold: parse drops null closes, rounds to cents');
  eq(parseGoldHistory({ chart: { result: null, error: { code: 'Not Found' } } }), null, 'gold: no result → null');
  // merge: previous history kept, fresh wins on the same UTC day, >30y trimmed (long history since 2000 kept)
  const prev = { sarGram: 1, timestamps: [now - 11000 * D, now - 9000 * D, now - 10 * D, now - D], closes: [300, 1000, 1900, 1999] };
  const fresh = { timestamps: [now - D + 3600, now], closes: [2001, 2020] };
  const m = mergeGoldHistory(prev, fresh, now);
  eq(m.closes, [1000, 1900, 2001, 2020], 'gold: union by day — same day fresh wins, ~25-year-old close kept, older-than-30y dropped');
  eq(mergeGoldHistory(prev, null, now).closes, [1000, 1900, 1999], 'gold: failed fetch → previous history carried forward');
  eq(mergeGoldHistory(null, fresh, now).closes, [2001, 2020], 'gold: first run with no previous history');
  eq(mergeGoldHistory({ sarGram: 1 }, null, now).closes, [], 'gold: old snapshot without history + failed fetch → empty (no crash)');
  // fetchGoldHistory against a mock fetcher: first host 404s, second answers with 300 closes
  const calls = [];
  const days = Array.from({ length: 300 }, (_, i) => 299 - i);
  const mock = async url => { calls.push(url); if (calls.length === 1) { const e = new Error('HTTP 404'); e.permanent = true; throw e; } return mk(days, days.map(d => 1500 + d)); };
  const fh = await fetchGoldHistory(mock);
  eq(fh && fh.closes.length, 300, 'gold: fetchGoldHistory falls back to the next host and returns the history');
  eq(calls[0].includes('GC%3DF') && calls[0].includes('range=max') && calls[0].includes('interval=1d'), true, 'gold: requests the longest GC=F daily history first (range=max)');
  eq(await fetchGoldHistory(async () => mk([1, 0], [1, 2])), null, 'gold: a payload with < 200 closes everywhere → null (carry previous)');
  // a long range silently coarsened to monthly bars is rejected → next attempt
  const monthly = Array.from({ length: 300 }, (_, i) => (299 - i) * 30);
  eq(isDailyHistory({ timestamps: monthly.map(d => now - d * D) }), false, 'job: monthly bars are not a daily history');
  eq(isDailyHistory({ timestamps: days.map(d => now - d * D) }), true, 'job: daily bars detected');
  const calls2 = [];
  const mock2 = async url => { calls2.push(url); return calls2.length === 1 ? mk(monthly, monthly.map(d => 900 + d)) : mk(days, days.map(d => 1500 + d)); };
  const fh2 = await fetchGoldHistory(mock2);
  eq([calls2.length, fh2 && fh2.closes.length], [2, 300], 'gold: coarsened (monthly) payload rejected, next host used');
  eq(await fetchGoldHistory(async () => { throw new Error('HTTP 500'); }), null, 'gold: every attempt failing → null (caller carries the old history)');
}

// ════════ data job: bitcoin price history (BTC-USD, daily since 2014) — mocks only ════════
{
  const D = 86400, now = Date.UTC(2026, 11, 1, 12) / 1000;
  const mk = (days, closes) => ({ chart: { result: [{ meta: {}, timestamp: days.map(d => now - d * D), indicators: { quote: [{ close: closes }] } }] } });
  const days = Array.from({ length: 4400 }, (_, i) => 4399 - i);
  const calls = [];
  const mock = async url => { calls.push(url); return mk(days, days.map(d => d % 7 === 0 ? null : 400 + (4400 - d) * 20)); };
  const h = await fetchCryptoHistory(mock);
  eq(calls.length === 1 && calls[0].includes('BTC-USD') && calls[0].includes('range=max') && calls[0].includes('interval=1d'), true, 'btc: requests BTC-USD range=max daily');
  eq(h.closes.length, 4400 - days.filter(d => d % 7 === 0).length, 'btc: null closes dropped');
  const short = [];
  const fhS = await fetchCryptoHistory(async url => { short.push(url); return mk(days.slice(-150), days.slice(-150).map(d => 60000 + d)); });
  eq([fhS, short.length], [null, 5], 'btc: < 400 closes on every attempt → null after trying all 5 range/host combinations');
  // buildCrypto: merge by day with the previous snapshot; carry forward on failure; additive shape
  const prev = { BTC: { closes: [100, 200, 300], timestamps: [now - 3 * D, now - 2 * D, now - D], sym: 'BTC-USD', fetched: 111 } };
  const fresh = { timestamps: [now - D + 7200, now], closes: [310, 320] };
  const b1 = buildCrypto(prev, fresh, now * 1000);
  eq([b1.BTC.closes, b1.BTC.sym, b1.BTC.fetched], [[100, 200, 310, 320], 'BTC-USD', now * 1000], 'btc: union by day (fresh wins same day), fetched = now');
  const b2 = buildCrypto(prev, null, now * 1000);
  eq([b2.BTC.closes, b2.BTC.fetched], [[100, 200, 300], 111], 'btc: failed fetch → previous history and its fetch time carried forward');
  eq(buildCrypto(null, null, now * 1000), null, 'btc: no previous history and a failed fetch → no crypto block (field omitted)');
  eq(buildCrypto(undefined, fresh, now * 1000).BTC.closes, [310, 320], 'btc: first run');
}

// ════════ Spacing: YoY / TTM never assume "N rows back = 1 year" ════════
{
  const Q = ['2026-06-30','2026-03-31','2025-12-31','2025-09-30','2025-06-30','2025-03-31'].map(d => ({ fiscal_date:d }));
  eq(_sameQtrLastYearIdx(Q, 0), 4, 'quarterly rows: same quarter last year is 4 rows back');
  const H = ['2026-06-30','2025-12-31','2025-06-30','2024-12-31'].map(d => ({ fiscal_date:d }));
  eq(_sameQtrLastYearIdx(H, 0), 2, 'semi-annual rows: H1-26 vs H1-25 is 2 rows back (not 4)');
  const G = ['2026-06-30','2026-03-31','2025-12-31','2025-06-30','2025-03-31'].map(d => ({ fiscal_date:d }));
  eq(_sameQtrLastYearIdx(G, 0), 3, 'missing Q3-25: Q2-26 still matched with Q2-25 by date');
  eq(_sameQtrLastYearIdx(G, 2), -1, 'Q4-25 has no Q4-24 row → no YoY (-1)');
  // yoyGrowth on semi-annual rows: H1 vs H1, H2 vs H2 — not half-on-half.
  const HR = [ { fiscal_date:'2026-06-30', revenue:110 }, { fiscal_date:'2025-12-31', revenue:300 },
               { fiscal_date:'2025-06-30', revenue:100 }, { fiscal_date:'2024-12-31', revenue:250 } ];
  const g = yoyGrowth(HR, 'revenue');
  eq(g[0], 0.10, 'semi-annual YoY: H1-26 110 vs H1-25 100 = +10%');
  eq(g[1], 0.20, 'semi-annual YoY: Dec-25 300 vs Dec-24 250 = +20%');
  eq(g[2], null, 'no row a year before H1-25 → null');
  // _ttmSum: 4 consecutive quarters only; half-year rows never summed as "4 quarters".
  eq(_ttmSum(Q.map((r,i) => ({ ...r, ebitda:10+i })), 'ebitda'), 10+11+12+13, 'TTM sum of 4 consecutive quarters');
  eq(_ttmSum(H.map(r => ({ ...r, ebitda:50 })), 'ebitda'), null, 'semi-annual rows → no TTM sum (null)');
  eq(_ttmSum(G.map(r => ({ ...r, ebitda:5 })), 'ebitda'), null, 'gap in quarters → no TTM sum');
  eq(_ttmSum(Q.map((r,i) => ({ ...r, ebitda: i===2 ? null : 5 })), 'ebitda'), null, 'a missing quarter value → null, not a 3-quarter sum');
  eq(_ttmSum(Q.map(r => ({ ...r, interest_expense:-2 })), 'interest_expense', true), 8, 'absEach sums |interest| (negative-signed rows)');
  // Annual spacing
  eq(_yearsBetween({ fiscal_date:'2025-12-31' }, { fiscal_date:'2023-12-31' }), 2, '_yearsBetween rounds aligned year-ends to whole years');
  const c = _cagrRows([ { fiscal_date:'2025-12-31', revenue:133.1 }, { fiscal_date:'2022-12-31', revenue:100 } ], 'revenue');
  eq(+c.cagr.toFixed(6), 0.1, 'CAGR across a missing year uses the real 3-year span (10%/yr, not 15.4%)');
  eq(_cagrRows([ { fiscal_date:'2025-12-31', net_income:10 }, { fiscal_date:'2023-12-31', net_income:-5 } ], 'net_income').cagr, null, 'CAGR from a loss is undefined → null');
}
{
  // deriveMetricsFromStatements: YoY growth only between consecutive fiscal years.
  const aIS = [ { fiscal_date:'2025-12-31', revenue:500, net_income:50 }, { fiscal_date:'2023-12-31', revenue:400, net_income:40 } ];
  const m = deriveMetricsFromStatements({ is:aIS }, null);
  eq(m.rg, undefined, 'annual rows 2 years apart → no "YoY" revenue growth');
  eq(m.eg, undefined, 'annual rows 2 years apart → no "YoY" earnings growth');
  // Current ratio from the newest balance sheet with current assets & liabilities.
  const m2 = deriveMetricsFromStatements({ bs:[{ fiscal_date:'2025-12-31', total_equity:100, current_assets:300, current_liabilities:200 }] },
                                         { bs:[{ fiscal_date:'2026-06-30', total_equity:100, current_assets:240, current_liabilities:200 }] });
  eq(m2.cr, 1.2, 'statement current ratio uses the most recent balance sheet (quarterly 240/200)');
  eq(deriveMetricsFromStatements({ bs:[{ fiscal_date:'2025-12-31', total_equity:100 }] }, null).cr, undefined, 'old statements without current assets → no current ratio');
}
{
  // PEG 2-yr CAGR with a missing fiscal year: annIS[2] is 3 years back → exponent 1/3.
  const annIS = [ { fiscal_date:'2025-12-31', eps:'1.331' }, { fiscal_date:'2024-12-31', eps:'1.21' }, { fiscal_date:'2022-12-31', eps:'1.00' } ];
  eq(scorePEG(20, 0.05, annIS).peg, 2.0, 'PEG growth = 10%/yr over the real 3-year span (20 / 10 = 2.0)');
}

// ════════ Profit-spike NOTE (information only — not used in any score) ════════
{
  const ann = { is: [2025, 2024, 2023].map(y => ({ fiscal_date: `${y}-12-31`, net_income: 100, revenue: 1000 })) };
  const qtr = (ni, rev, dates) => ({ is: (dates || ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31']).map(fd => ({ fiscal_date: fd, net_income: ni, revenue: rev })) });
  const mk = (q, a) => ({ rawTwelveData: { quarterly: q, annual: a || ann }, sharesOutstanding: 100, price: 10 });
  const s = _profitSpike(mk(qtr(100, 300)));
  eq([s.ratio, s.flag, s.avg, s.years, s.from, s.to, +s.revRatio.toFixed(2)], [4, true, 100, 3, 2023, 2025, 1.2], 'TTM profit 400 vs 3-yr average 100 → 4× → flagged; revenue only 1.2×');
  eq(/higher margins or a one-off gain/.test(_profitSpikeWhy(s)), true, 'revenue barely up → margin jump / one-off gain wording');
  const boom = _profitSpike(mk(qtr(100, 900)));
  eq([+boom.revRatio.toFixed(2), /sales boom/.test(_profitSpikeWhy(boom))], [3.6, true], 'revenue up 3.6× too → sales boom wording');
  eq(/cyclical boom/.test(_profitSpikeWhy(_profitSpike(mk(qtr(100, 550))))), true, 'revenue 2.2× while profit 4× → cyclical-boom wording (margins widened more than sales)');
  eq(_profitSpike(mk(qtr(50, 300))).flag, false, '2× its average → no note (threshold 3×)');
  eq(_profitSpike(mk(qtr(100, 300, ['2026-06-30', '2025-12-31', '2025-06-30', '2024-12-31']))), null, 'half-year rows (not 4 consecutive quarters) → no reading');
  eq(_profitSpike(mk(qtr(100, 300), { is: ann.is.slice(0, 2) })), null, 'fewer than 3 annual years → no reading');
  eq(_profitSpike(mk(qtr(100, 300), { is: ann.is.map(r => ({ ...r, net_income: -50 })) })), null, 'average profit ≤ 0 → no reading');
  eq(_profitSpike({ ticker: 'X' }), null, 'no statements → null (never throws)');
}

// ════════ Normalized earnings (cyclicals) ════════
{
  const ann = { is: [
    { fiscal_date:'2025-12-31', net_income:300 }, { fiscal_date:'2024-12-31', net_income:100 },
    { fiscal_date:'2023-12-31', net_income:50 },  { fiscal_date:'2022-12-31', net_income:150 } ] };
  const n = _normalizedEarnings({ rawTwelveData:{ annual:ann }, sharesOutstanding:100, price:30 });
  eq(n.ni, 150, 'normalized NI = average of the annual net incomes (4 yrs)');
  eq(n.eps, 1.5, 'normalized EPS = average NI ÷ current shares');
  eq(n.pe, 20, 'normalized P/E = price ÷ normalized EPS');
  eq([n.years, n.from, n.to], [4, 2022, 2025], 'span reported (years, from, to)');
  eq(_normalizedEarnings({ rawTwelveData:{ annual:{ is:ann.is.slice(0,2) } }, sharesOutstanding:100, price:30 }), null, '<3 annual years → null');
  const loss = _normalizedEarnings({ rawTwelveData:{ annual:{ is:[{fiscal_date:'2025-12-31',net_income:10},{fiscal_date:'2024-12-31',net_income:-40},{fiscal_date:'2023-12-31',net_income:-10}] } }, sharesOutstanding:10, price:5 });
  eq([loss.lossMaking, loss.pe], [true, null], 'average earnings ≤ 0 → loss-making, no P/E');
  // Fundamental P/E step: peak-cycle TTM P/E 10 (EPS 3) would be "Very cheap +22";
  // the normalized P/E 20 scores "Fair value +8" (absolute bands, no peer median).
  const base = { pb:null, roe:null, npm:null, de:null, dy:null, fcf:null, rg:null, eg:null, price:30, sharesOutstanding:100, pe:10, rawTwelveData:{ annual:ann } };
  const st = scoreFundamental({ ...base, sector:'Petrochemicals' }).steps.find(s => s.label === 'P/E Ratio');
  eq(st.delta, 8, 'cyclical: P/E scored on the normalized 20x (+8), not the peak TTM 10x (+22)');
  eq(/norm/.test(st.raw), true, 'normalized P/E is tagged in the breakdown');
  eq(scoreFundamental({ ...base, sector:'Consumer' }).steps.find(s => s.label === 'P/E Ratio').delta, 22, 'non-cyclical keeps the TTM P/E (10x → +22)');
  __setNormMed({ Petrochemicals: 25 });   // peers' normalized median → sector-relative: 20/25 = 0.8 → +10
  eq(scoreFundamental({ ...base, sector:'Petrochemicals' }).steps.find(s => s.label === 'P/E Ratio').delta, 10, 'cyclical vs peers\' normalized median (80% → Attractive +10)');
  __setNormMed({});
  // P/E reliability guard (owner check 2026-12-01: Sipchem #1 in Apr 2023 on its peak FY2022, then −64%)
  const one = { ...base, rawTwelveData:{ annual:{ is:ann.is.slice(0,1) } } };      // a single annual year
  const stC = scoreFundamental({ ...one, sector:'Petrochemicals' });
  const peC = stC.steps.find(s => s.label === 'P/E Ratio');
  eq([peC.delta, /No cheap-P\/E credit/.test(peC.why)], [0, true], 'cyclical with < 3 years: single-year P/E 10x earns no cheap credit (was +22)');
  eq(scoreFundamental({ ...one, sector:'Consumer' }).steps.find(s => s.label === 'P/E Ratio').delta, 22, 'non-cyclical with 1 year keeps its cheap credit');
  eq(scoreFundamental({ ...one, sector:'Petrochemicals', pe:60 }).steps.find(s => s.label === 'P/E Ratio').delta < 0, true, 'cyclical with < 3 years: an EXPENSIVE P/E still counts against it');
  const tiny = scoreFundamental({ ...one, sector:'Consumer', pe:0.7 }).steps.find(s => s.label === 'P/E Ratio');
  eq([tiny.delta, /one-off gain/.test(tiny.why)], [0, true], 'P/E 0.7 (one-off gain) earns no cheap credit');
  eq(_peUnreliable({ sector:'Banking' }, 9, null), null, 'normal P/E of a non-cyclical is reliable');
  const b1 = scoreBuffett({ ...one, sector:'Petrochemicals' });
  eq(b1.steps.find(s => s.label === 'P/E Ratio (Price Discipline)').delta, 0, 'Buffett: cyclical single-year P/E gets no price-discipline credit');
  eq(scorePEGFor({ ...one, sector:'Petrochemicals', eg:0.3 }).score, 50, 'PEG: cyclical single-year P/E → neutral');
  eq(scoreBuffett({ ...base, sector:'Petrochemicals' }).steps.find(s => s.label.startsWith('P/E')).delta, 5, 'Buffett price discipline on normalized P/E 20 (+5), not TTM 10 (+10… +14)');
  // PEG: cyclical uses the normalized P/E. 2-yr NET-INCOME CAGR 300/50 → 145% → capped 25% → PEG 20/25 = 0.8 (vs 10/25 = 0.4 on TTM).
  // (Growth is measured on net income since 2026-12-05 — reported EPS is not restated for bonus issues.)
  const pegD = { ...base, sector:'Petrochemicals', eg:0.2, rawTwelveData:{ annual:{ is:[
    { fiscal_date:'2025-12-31', net_income:300, eps:1.44 }, { fiscal_date:'2024-12-31', net_income:100, eps:1.2 }, { fiscal_date:'2023-12-31', net_income:50, eps:1.0 } ] } } };
  eq(scorePEGFor(pegD).peg, +(30 / (450/3/100) / 25).toFixed(2), 'PEG for cyclicals uses the normalized P/E');
  eq(scorePEGFor({ ...pegD, sector:'Consumer' }).peg, 0.4, 'non-cyclical PEG on the TTM P/E (10 / 25)');
}
// ════════ PEG growth is bonus-issue proof (net income, not reported EPS) ════════
{
  // 3:2 bonus issue in 2025: FY2025 EPS is on 1.5× the shares (0.80), FY2023 EPS was not restated (1.00) → EPS "fell" 20 %,
  // although net income grew 100 → 121 (10 %/yr). PEG must use the 10 %/yr: P/E 15 / 10 = 1.5.
  const annIS = [ { fiscal_date:'2025-12-31', net_income:121, eps:0.80 }, { fiscal_date:'2024-12-31', net_income:110, eps:1.10 }, { fiscal_date:'2023-12-31', net_income:100, eps:1.00 } ];
  eq(scorePEG(15, 0.1, annIS, 'Consumer').peg, 1.5, 'PEG growth from net income (bonus issue does not read as an earnings fall)');
  // common net income (bank Tier-1 / perpetual instruments deducted) is used when the rows carry it
  const annC = annIS.map((r, i) => ({ ...r, net_income_common: [96.8, 88, 80][i] }));
  eq(scorePEG(15, 0.1, annC, 'Consumer').peg, 1.5, 'PEG growth on common net income when present (same 10 %/yr here)');
  // rows without net income fall back to EPS (old behaviour)
  eq(scorePEG(20, 0.05, annIS.map(r => ({ fiscal_date: r.fiscal_date, eps: [1.21, 1.1, 1.0][annIS.indexOf(r)] })), 'Consumer').peg, 2.0, 'PEG falls back to EPS growth without net income');
}

// ════════ B4 (2026-12-05): statement-derived inputs — semi-annual style, newest balance sheet, negative / common equity ════════
{
  const { _semiStyle, _rowNIc, _rowEqC, _rowNonCommonEq, _rowMinority, _newestBS } = ctx;
  // 9641-like standalone halves: Dec 2025 (31.3) + Jun 2025 (49.8) = FY2025 (81.1). The old test compared Dec with the
  // FOLLOWING June (31.3 / 16.5 = 1.9 → "cumulative") and took the Dec row alone as the year (TTM NI 11.0 instead of 20.1).
  const q9641 = [ { fiscal_date:'2026-06-30', revenue:16.5, net_income:9.1 }, { fiscal_date:'2025-12-31', revenue:31.3, net_income:11.0 },
                  { fiscal_date:'2025-06-30', revenue:49.8, net_income:17.2 }, { fiscal_date:'2024-12-31', revenue:23.6, net_income:9.4 } ];
  const a9641 = [ { fiscal_date:'2025-12-31', revenue:81.1, net_income:28.3 }, { fiscal_date:'2024-12-31', revenue:62.6, net_income:25.1 } ];
  eq(_semiStyle(q9641, a9641), 'sep', 'half-year style vs the annual report: Dec + same-year Jun = FY → standalone');
  const m9641 = deriveMetricsFromStatements({ is: a9641 }, { is: q9641 });
  eq([m9641.ttmMethod, +m9641.ttmNI.toFixed(1), +m9641.ttmRev.toFixed(1)], ['2H Sum', 20.1, 47.8], '9641-like: TTM = H1 2026 + H2 2025 (20.1 M), not the Dec row alone');
  // 4344-like: revenue off by 6 % (different basis in the annual report) but net income decides — standalone (current behaviour kept)
  const q4344 = [ { fiscal_date:'2026-06-30', revenue:160.6, net_income:57.1 }, { fiscal_date:'2025-12-31', revenue:134.9, net_income:83.6 },
                  { fiscal_date:'2025-06-30', revenue:94.6, net_income:-4.4 } ];
  const a4344 = [ { fiscal_date:'2025-12-31', revenue:216.4, net_income:79.3 } ];
  eq(_semiStyle(q4344, a4344), 'sep', '4344-like: Dec + Jun = FY within 6 % (revenue) → standalone');
  eq(+deriveMetricsFromStatements({ is: a4344 }, { is: q4344 }).ttmNI.toFixed(1), 140.7, '4344-like: TTM NI = 57.1 + 83.6');
  // 9640-like: revenue adds exactly, net income does not — revenue decides first
  eq(_semiStyle([ { fiscal_date:'2026-06-30', revenue:213.3, net_income:40.8 }, { fiscal_date:'2025-12-31', revenue:271.1, net_income:111.7 },
                  { fiscal_date:'2025-06-30', revenue:134.1, net_income:58.0 } ], [ { fiscal_date:'2025-12-31', revenue:405.2, net_income:129.9 } ]), 'sep',
     '9640-like: revenue Dec + Jun = FY → standalone (the naive same-year ratio read it as cumulative)');
  // cumulative cache: the Dec row IS the full year
  const qCum = [ { fiscal_date:'2026-06-30', revenue:110, net_income:11 }, { fiscal_date:'2025-12-31', revenue:200, net_income:20 },
                 { fiscal_date:'2025-06-30', revenue:95, net_income:9 } ];
  eq(_semiStyle(qCum, [ { fiscal_date:'2025-12-31', revenue:200, net_income:20 } ]), 'cum', 'Dec row = FY of the annual report → cumulative');
  eq(deriveMetricsFromStatements({ is: [ { fiscal_date:'2025-12-31', revenue:200, net_income:20 } ] }, { is: qCum }).ttmMethod, '2H FY', 'cumulative → 2H FY');
  eq(_semiStyle(qCum, []), null, 'no annual report → no verdict (falls back to the size test)');
  eq(_semiStyle(qCum, [ { fiscal_date:'2025-12-31', revenue:240, net_income:24 } ]), null, 'neither hypothesis within 10 % → no verdict');
  // newest balance sheet: a quarterly one after the last annual report wins (1213: P/B 18.8 on last year's equity vs 2.05 after a raise)
  const aBS = [ { fiscal_date:'2025-12-31', total_assets:1000, total_equity:50, long_term_debt:400 } ];
  const qBS = [ { fiscal_date:'2026-09-30', total_assets:1200, total_equity:400, long_term_debt:100 } ];
  const isA = [ { fiscal_date:'2025-12-31', revenue:500, net_income:40 } ];
  const mB = deriveMetricsFromStatements({ is: isA, bs: aBS }, { bs: qBS });
  eq([mB.eqC, mB.eqDate, mB.roe, mB.de, mB.assets], [400, '2026-09-30', 0.1, 25, 1.2e-6], 'ROE / D/E / equity / assets from the NEWER quarterly balance sheet');
  eq(_newestBS({ bs: [ { fiscal_date:'2025-12-31', total_equity:1 } ] }, { bs: [ { fiscal_date:'2025-12-31', total_equity:2 } ] }).total_equity, 1, 'same date → the annual row wins the tie');
  // negative equity: a red flag, not "missing" — no ROE, no D/E, no common equity
  const mN = deriveMetricsFromStatements({ is: isA, bs: [ { fiscal_date:'2025-12-31', total_assets:900, total_equity:-120, long_term_debt:300 } ] }, null);
  eq([mN.negEquity, mN.roe, mN.de, mN.eqC], [true, undefined, undefined, undefined], 'negative equity → negEquity, no ROE / D/E / equity');
  // ordinary shareholders: common net income / common equity when present and plausible
  eq(_rowNIc({ net_income:100, net_income_common:88 }), 88, 'common net income used (bank Tier-1 sukuk profit deducted)');
  eq(_rowNIc({ net_income:100 }), 100, 'no common figure → net income (old behaviour)');
  eq(_rowNIc({ net_income:100, net_income_common:5 }), 100, 'common figure > 80 % away from net income → data error, ignored');
  eq(_rowNIc({ net_income:13.5, net_income_common:4.4 }), 4.4, 'SEC-like large deduction (67 %) accepted');
  eq(_rowEqC({ total_equity:262, common_equity:94 }), 94, 'common equity (SEC-like mudaraba excluded)');
  eq(_rowEqC({ total_equity:100, common_equity:150 }), 100, 'common equity above total → ignored');
  eq(_rowNonCommonEq({ total_equity:262, common_equity:94 }), 168, 'non-common equity = total − common');
  eq(_rowNonCommonEq({ total_equity:100 }), 0, 'no common equity figure → no non-common equity');
  const mC = deriveMetricsFromStatements({ is: [ { fiscal_date:'2025-12-31', revenue:500, net_income:50, net_income_common:40 } ],
                                          bs: [ { fiscal_date:'2025-12-31', total_assets:2000, total_equity:250, common_equity:200 } ] }, null);
  eq([mC.ttmNI, mC.ttmNIc, mC.eqC, mC.roe, mC.npm], [50, 40, 200, 0.2, 0.1], 'ROE on common figures (40 / 200); net margin stays on net income');
  // minority interests: explicit field, else assets − liabilities (net of minorities) − stockholders' equity
  eq(_rowMinority({ minority_interest:30, total_assets:1000, total_liabilities:600, total_equity:370 }), 30, 'Yahoo MinorityInterest wins');
  eq(_rowMinority({ total_assets:1000, total_liabilities:600, total_equity:370 }), 30, 'minority = assets − liabilities − equity');
  eq(_rowMinority({ total_assets:1000, total_liabilities:600, total_equity:400 }), 0, 'balance sheet adds up → no minority');
  eq(_rowMinority({ total_assets:1000, total_liabilities:100, total_equity:200 }), 0, 'implausible gap (70 % of assets) → not a minority interest');
  eq(_rowMinority({ total_assets:1000, total_equity:400 }), null, 'liabilities missing → unknown');
  // EPS-implied common earnings fallback: every quarter shows a deduction (banks' Tier-1 sukuk, SEC's mudaraba)
  const qB = ['2026-09-30','2026-06-30','2026-03-31','2025-12-31'];
  const bankQ = { is: qB.map(d => ({ fiscal_date:d, revenue:200, net_income:100, eps:0.9 })), bs: qB.map(d => ({ fiscal_date:d, total_equity:2000, ordinary_shares_number:100 })) };
  const mQ = deriveMetricsFromStatements(null, bankQ);
  eq([mQ.ttmNI, mQ.ttmNIc, mQ.nicSrc], [400, 360, 'eps × shares'], 'all 4 quarters EPS × shares < NI by 10 % → common TTM = Σ EPS × shares');
  eq(mQ.roe, 0.2, 'ROE stays on one basis: no common equity known → total net income ÷ total equity (400 / 2000, not 360 / 2000)');
  const withCE = { is: bankQ.is.map(r => ({ ...r, net_income_common: 90 })), bs: bankQ.bs.map(r => ({ ...r, common_equity: 1800 })) };
  eq(deriveMetricsFromStatements(null, withCE).roe, 0.2, 'common figures on both sides → common net income ÷ common equity (360 / 1800)');
  const oneBad = { is: bankQ.is.map((r, i) => i === 1 ? { ...r, eps: 0.0009 } : { ...r, eps: 1.0 }), bs: bankQ.bs };
  eq(deriveMetricsFromStatements(null, oneBad).ttmNIc, 400, 'one quarter with a broken EPS (1000× small) is not a steady deduction → net income');
  const withC = { is: bankQ.is.map(r => ({ ...r, net_income_common: 95 })), bs: bankQ.bs };
  eq(deriveMetricsFromStatements(null, withC).ttmNIc, 380, 'Yahoo common net income present → it is used, not the EPS estimate');
}

// ════════ Piotroski F-score ════════
const pioStock = (over = {}) => ({
  sector:'Industrial',
  rawTwelveData:{ annual:{
    is:[ { fiscal_date:'2025-12-31', revenue:1200, gross_profit:400, net_income:120, eps:1.2 },
         { fiscal_date:'2024-12-31', revenue:1000, gross_profit:300, net_income:80,  eps:0.8 } ],
    bs:[ { fiscal_date:'2025-12-31', total_assets:1000, long_term_debt:100, current_assets:500, current_liabilities:250, ordinary_shares_number:100, total_equity:600 },
         { fiscal_date:'2024-12-31', total_assets:1000, long_term_debt:200, current_assets:400, current_liabilities:250, ordinary_shares_number:100, total_equity:500 },
         { fiscal_date:'2023-12-31', total_assets:1000 } ],
    cf:[ { fiscal_date:'2025-12-31', operating_activities:200, dividends_paid:-20 } ],
    ...over } } });
{
  const P = _piotroski(pioStock());
  eq([P.passed, P.avail], [9, 9], 'all 9 tests pass on an improving company');
  eq(P.grade, 'strong', 'F 9/9 → strong');
  eq(P.assetBasis, 'start-of-year', '3 balance sheets → ROA on start-of-year assets');
  // Old snapshot: no current assets/liabilities, no share count → those tests n.a., not failed.
  const old = pioStock({ bs:[ { fiscal_date:'2025-12-31', total_assets:1000, long_term_debt:100 }, { fiscal_date:'2024-12-31', total_assets:1000, long_term_debt:200 } ] });
  const Po = _piotroski(old);
  eq([Po.passed, Po.avail], [7, 7], 'missing current-ratio & share data → 7 of 7 tests (n.a. ≠ fail)');
  eq(Po.tests.find(t => t.key === 'dcr').pass, null, 'current-ratio test n.a. without current assets');
  eq(Po.assetBasis, 'year-end', 'only 2 balance sheets → year-end assets for both years');
  // Deteriorating company: everything worse.
  const bad = { sector:'Industrial', rawTwelveData:{ annual:{
    is:[ { fiscal_date:'2025-12-31', revenue:800, gross_profit:160, net_income:-20 }, { fiscal_date:'2024-12-31', revenue:1000, gross_profit:300, net_income:50 } ],
    bs:[ { fiscal_date:'2025-12-31', total_assets:1000, long_term_debt:300, current_assets:300, current_liabilities:300, ordinary_shares_number:130, total_equity:600 },
         { fiscal_date:'2024-12-31', total_assets:1000, long_term_debt:200, current_assets:400, current_liabilities:250, ordinary_shares_number:100, total_equity:400 } ],
    cf:[ { fiscal_date:'2025-12-31', operating_activities:-30 } ] } } };
  const Pb = _piotroski(bad);
  eq([Pb.passed, Pb.avail, Pb.grade], [0, 9, 'weak'], 'deteriorating company: 0/9 → weak');
  eq(Pb.tests.find(t => t.key === 'dil').pass, false, '+30% shares with equity raised beyond profit → dilution FAIL');
  // Bonus issue: +10% shares, equity grows only by retained profit → n.a. (not a capital raise).
  const bonus = pioStock({ bs:[ { fiscal_date:'2025-12-31', total_assets:1000, long_term_debt:100, ordinary_shares_number:110, total_equity:600 },
                                 { fiscal_date:'2024-12-31', total_assets:1000, long_term_debt:200, ordinary_shares_number:100, total_equity:500 } ] });
  eq(_piotroski(bonus).tests.find(t => t.key === 'dil').pass, null, 'bonus shares (+10% count, no new equity) → n.a., not a fail');
  eq(_piotroski({ ...pioStock(), sector:'Banking' }).applicable, false, 'banks → not applicable');
  eq(_piotroski(pioStock({ is:[ { fiscal_date:'2025-12-31', net_income:1 }, { fiscal_date:'2023-12-31', net_income:1 } ] })), null, 'non-consecutive fiscal years → null');
}

// ════════ Buffett BOOK rules (_buffettBook) — only earnings consistency is scored ════════
{
  const { _buffettBook, _bookYears } = ctx;
  const yr = (y, o) => Object.assign({ fiscal_date: `${y}-12-31` }, o);
  // A steady, conservatively financed business: 5 years, margins ~50%, profit rising every year, small capex, buybacks.
  const good = (over = {}) => ({ ticker: 'T1.SR', sector: over.sector || 'Consumer', isReit: over.isReit, rawTwelveData: { annual: {
    is: over.is || [2025, 2024, 2023, 2022, 2021].map((y, i) => yr(y, { revenue: 1000 - i * 50, gross_profit: 520 - i * 25, operating_income: 300 - i * 10,
      ebitda: 320 - i * 10, interest_expense: -10, net_income: 200 - i * 20, sga: 100 })),
    bs: over.bs || [2025, 2024, 2023, 2022, 2021].map((y, i) => yr(y, { long_term_debt: 300, ordinary_shares_number: 95 + i * 1.25, total_equity: 1000 - i * 50, total_liabilities: 500 })),
    cf: over.cf || [2025, 2024, 2023, 2022, 2021].map(y => yr(y, { capital_expenditure: -30, dividends_paid: -100 })) } } });
  const rule = (d, k) => _buffettBook(d).find(x => x.key === k);
  const B = _buffettBook(good());
  eq(B.map(x => x.key).join(','), 'gm,int,dep,capex,cons,ltd,liab,sga,shares', 'book: seven book rules + two video rules in a fixed order');
  eq(B.map(x => x.tone).join(','), 'good,good,good,good,good,good,good,good,good', 'book: a steady business passes all nine');
  eq(rule(good(), 'cons').val, 'profit every year, up 4 of 4 (2021–2025)', 'book cons: reading names the years');
  eq(B.filter(x => x.scored).map(x => x.key).join(','), 'dep,cons', 'book: earnings consistency and depreciation are scored');
  eq([rule(good(), 'cons').pts, rule(good(), 'gm').pts], [5, 0], 'book: scored rule carries its points, info rules 0');
  // earnings consistency: loss year → bad −3; profit every year but falling → neutral 0; < 3 years → n/a
  const ni = vals => good({ is: vals.map((v, i) => yr(2025 - i, { revenue: 1000, gross_profit: 500, operating_income: 300, ebitda: 320, interest_expense: -10, net_income: v })) });
  eq([rule(ni([200, -50, 150, 100, 90]), 'cons').tone, rule(ni([200, -50, 150, 100, 90]), 'cons').pts], ['bad', -3], 'book cons: one loss year → bad (−3)');
  eq([rule(ni([100, 120, 130, 140, 150]), 'cons').tone, rule(ni([100, 120, 130, 140, 150]), 'cons').pts], ['neutral', 0], 'book cons: profitable but falling → neutral (0)');
  eq(rule(ni([100, 90, 95, 80]), 'cons').tone, 'good', 'book cons: up 2 of 3 changes = most → good');
  eq(rule(ni([100, 90]), 'cons').pass, null, 'book cons: fewer than 3 years → n/a');
  eq(rule(ni([100, 90, 95]), 'cons').tone, 'neutral', 'book cons: up 1 of 2 is not "most" → neutral');
  // the scored step inside scoreBuffett: +5 / 0 / −3, criterion flag, n/a step at 0
  const sb = d => { const r = scoreBuffett(Object.assign({ pe: null, pb: null, roe: null, npm: null, de: null, dy: null, fcf: null, cr: null, rg: null, eg: null }, d));
    return [r.steps.find(s => s.label === 'Earnings Consistency (book)')?.delta, r.criteria.consistentEarnings]; };
  eq(sb(good()), [5, true], 'scoreBuffett: consistent earnings → +5, criterion passed');
  eq(sb(ni([200, -50, 150, 100, 90])), [-3, false], 'scoreBuffett: a loss year → −3');
  eq(sb(ni([100, 90])), [0, null], 'scoreBuffett: < 3 years → 0, criterion n/a');
  eq(scoreBuffett({ ...good(), pe: null }).buffett - scoreBuffett({ ...ni([100, 120, 130, 140, 150]), pe: null }).buffett >= 1, true, 'scoreBuffett: the +5 moves the 0–100 score');
  // banks / insurers / REITs: n/a where meaningless
  const bank = _buffettBook(good({ sector: 'Banking' }));
  eq(bank.filter(x => x.pass == null).map(x => x.key).join(','), 'gm,int,dep,capex,ltd,liab,sga', 'book: banks n/a on gm / interest / depreciation / capex / long-term debt / liabilities / SG&A');
  eq(rule(good({ sector: 'Banking' }), 'cons').tone, 'good', 'book: banks still judged on earnings consistency');
  eq(rule(good({ sector: 'Insurance' }), 'gm').pass, null, 'book: insurers n/a on gross margin');
  eq(rule(good({ sector: 'REITs', isReit: true }), 'capex').pass, null, 'book: REIT capex n/a (buying property is the business)');
  // gross margin: level AND stability
  const gmS = gms => good({ is: gms.map((g, i) => yr(2025 - i, { revenue: 1000, gross_profit: g * 1000, operating_income: 300, ebitda: 320, interest_expense: -10, net_income: 200 - i * 10 })) });
  eq(rule(gmS([0.45, 0.30, 0.50]), 'gm').tone, 'bad', 'book gm: spread 20 points → not stable');
  eq(rule(gmS([0.45, 0.42, 0.25]), 'gm').tone, 'bad', 'book gm: a year below 30% → not stable');
  eq(rule(gmS([0.35, 0.36, 0.34]), 'gm').tone, 'bad', 'book gm: steady but below 40%');
  eq(rule(gmS([0.45, 0.42]), 'gm').pass, null, 'book gm: 2 years → n/a');
  // interest / depreciation / capex / long-term debt bands
  const one = isRow => good({ is: [2025, 2024, 2023].map((y, i) => yr(y, Object.assign({ revenue: 1000, gross_profit: 500, operating_income: 200, ebitda: 230, interest_expense: -10, net_income: 150 - i * 10 }, i === 0 ? isRow : {}))) });
  eq(rule(one({ interest_expense: -40 }), 'int').tone, 'bad', 'book int: 20% of operating income → fail');
  eq(rule(one({ operating_income: -5, ebitda: 20 }), 'int').val, 'operating loss (2025)', 'book int: operating loss → fail with reason');
  eq(rule(one({ ebitda: 290 }), 'dep').tone, 'bad', 'book dep: (290−200)/500 = 18% → fail');
  eq(rule(one({ ebitda: 190 }), 'dep').pass, null, 'book dep: EBITDA below operating income → n/a (inconsistent lines)');
  // depreciation is SCORED (2026-12-06): +5 under 10 % of gross profit, −3 at 10 % or more, 0 when n/a
  const dstep = d => scoreBuffett(Object.assign({ pe: null, pb: null, roe: null, npm: null, de: null, dy: null, fcf: null, cr: null, rg: null, eg: null }, d)).steps.find(x => x.label === 'Depreciation < 10% of gross profit (book)')?.delta;
  eq([dstep(good()), dstep(one({ ebitda: 290 })), dstep(one({ ebitda: 190 })), dstep(good({ sector: 'Banking' }))], [5, -3, 0, 0], 'scoreBuffett: depreciation step +5 / −3 / n/a 0 / bank 0');
  // criterion flags behind the Buffett tab's boxes (2026-12-06): met / not met / n/a (null) — never a "fail" for a rule that does not apply
  const crit = (d, k) => scoreBuffett(Object.assign({ pe: null, pb: null, roe: null, npm: null, de: null, dy: null, fcf: null, cr: null, rg: null, eg: null }, d)).criteria[k];
  eq([crit(good(), 'lowDepreciation'), crit(one({ ebitda: 290 }), 'lowDepreciation'), crit(one({ ebitda: 190 }), 'lowDepreciation'), crit(good({ sector: 'Banking' }), 'lowDepreciation')],
    [true, false, null, null], 'criteria: depreciation met / not met / n/a (inconsistent lines) / n/a (bank)');
  eq([crit({ sector: 'Banking', de: null }, 'lowDebt'), crit({ sector: 'Banking', cr: null }, 'goodLiquidity')], [null, null], 'criteria: bank D/E and current ratio → n/a, not a fail');
  eq([crit({ rg: 0.04 }, 'revenueGrowth'), crit({ rg: 0.02 }, 'revenueGrowth'), crit({ rg: null }, 'revenueGrowth')], [true, false, null], 'criteria: revenue growth > 3% = met (it earns +2), 2% not met, missing n/a');
  eq([crit({ eg: 0.04 }, 'earningsGrowth'), crit({ eg: -0.2 }, 'earningsGrowth'), crit({ eg: null }, 'earningsGrowth')], [true, false, null], 'criteria: earnings growth > 3% met, falling not met, missing n/a');
  eq([crit({ pb: 1.2 }, 'belowBook'), crit({ pb: 4 }, 'belowBook'), crit({ pb: null }, 'belowBook'), crit({ pb: null, negEquity: true }, 'belowBook')], [true, false, null, false], 'criteria: P/B met / not met / missing n/a / negative equity not met');
  const sbr = d => scoreBuffett(Object.assign({ pe: null, pb: null, roe: null, npm: null, de: null, dy: null, fcf: null, cr: null, rg: null, eg: null }, d));
  eq(sbr({ sector: 'Banking', de: null, cr: null }).buffett, sbr({ sector: 'Banking', de: null, cr: null, criteria: { x: 1 } }).buffett, 'criteria flags never change the Buffett score (display only)');
  // video rules (information only): liabilities < 0.8 × equity; SG&A < 30 % of gross profit (30–80 % middle, > 80 % weak)
  const lb = (tl, te) => good({ bs: [yr(2025, { total_liabilities: tl, total_equity: te })] });
  eq([rule(lb(500, 1000), 'liab').tone, rule(lb(900, 1000), 'liab').tone, rule(lb(900, -50), 'liab').tone, rule(good({ bs: [yr(2025, { total_equity: 1000 })] }), 'liab').pass],
    ['good', 'bad', 'bad', null], 'video liab: 0.5× pass · 0.9× fail · negative equity fail · no liabilities n/a');
  eq(rule(lb(500, 1000), 'liab').val, '0.50× (2025)', 'video liab: reading names the year');
  const sg = v => good({ is: [2025, 2024, 2023].map((y, i) => yr(y, { revenue: 1000, gross_profit: 500, operating_income: 300, ebitda: 320, net_income: 150 - i, sga: i === 0 ? v : null })) });
  eq([rule(sg(100), 'sga').tone, rule(sg(-200), 'sga').tone, rule(sg(450), 'sga').tone, rule(sg(null), 'sga').pass], ['good', 'neutral', 'bad', null], 'video sga: 20% good · 40% (sign ignored) middle · 90% weak · no figure n/a');
  eq([rule(sg(100), 'liab').scored, rule(sg(100), 'sga').scored, rule(sg(100), 'sga').pts], [false, false, 0], 'video rules: information only (0 points)');
  const cx = c => good({ cf: [2025, 2024, 2023].map(y => yr(y, { capital_expenditure: c })), is: [2025, 2024, 2023].map(y => yr(y, { revenue: 1000, gross_profit: 500, operating_income: 300, ebitda: 320, interest_expense: -10, net_income: 100 })) });
  eq([rule(cx(-20), 'capex').tone, rule(cx(-40), 'capex').tone, rule(cx(-80), 'capex').tone], ['good', 'neutral', 'bad'], 'book capex: 20% good · 40% acceptable · 80% bad');
  const lt = (debt, niV) => good({ bs: [yr(2025, { long_term_debt: debt, ordinary_shares_number: 100, total_equity: 900 }), yr(2023, { ordinary_shares_number: 100, total_equity: 800 })],
    is: [2025, 2024, 2023].map((y, i) => yr(y, { revenue: 1000, gross_profit: 500, operating_income: 300, ebitda: 320, interest_expense: -10, net_income: niV + i })) });
  eq([rule(lt(0, 100), 'ltd').tone, rule(lt(400, 100), 'ltd').tone, rule(lt(500, 100), 'ltd').tone, rule(lt(500, -5), 'ltd').tone], ['good', 'good', 'bad', 'bad'], 'book ltd: none / 4× pass · 5× / debt with losses fail');
  // SHARE COUNT — buybacks vs bonus issues (splits are not dilution)
  const sh = (s25, s22, eq25, eq22, more = {}) => good({ bs: [yr(2025, { long_term_debt: 0, ordinary_shares_number: s25, total_equity: eq25 }), yr(2022, { ordinary_shares_number: s22, total_equity: eq22 })], ...more });
  const shR = (d, ev) => { vm.runInContext(`globalThis._corpEv = ${JSON.stringify(ev || {})};`, ctx); const r = rule(d, 'shares'); vm.runInContext('delete globalThis._corpEv;', ctx); return r; };
  eq(shR(sh(95, 100, 1000, 900)).tone, 'good', 'book shares: −5% → buybacks (good)');
  eq(shR(sh(100.5, 100, 1000, 900)).tone, 'neutral', 'book shares: +0.5% → about the same (neutral)');
  // 1-for-4 bonus issue in 2024 (5 shares for 4: split event [sec, 5, 4]) → counts adjusted → +0% → neutral, NOT dilution
  const bonusEv = { 'T1.SR': { s: [[Date.UTC(2024, 4, 15) / 1000, 5, 4]] } };
  const rb = shR(sh(125, 100, 1000, 900), bonusEv);
  eq([rb.tone, /split \/ bonus issue adjusted/.test(rb.val)], ['neutral', true], 'book shares: listed 5-for-4 bonus issue → adjusted, +0% (not dilution)');
  // the same bonus issue already restated by the source (both counts on the new basis) → not applied twice
  eq(shR(sh(125, 125, 1000, 900), bonusEv).tone, 'neutral', 'book shares: counts already restated for the bonus → not divided again');
  // a bonus issue NOT listed as an event: equity grew no more than retained profit → n/a (bonus shares), not a fail
  const rU = shR(sh(125, 100, 1000, 900));
  eq([rU.pass, /bonus shares/.test(rU.val)], [null, true], 'book shares: unlisted bonus issue (no new equity beyond profit) → n/a');
  // a rights issue: +25% shares AND equity jumps far beyond retained profit → dilution (bad)
  eq(shR(sh(125, 100, 2000, 900)).tone, 'bad', 'book shares: rights issue (new equity raised) → bad');
  // a buyback hidden by a listed split: 2-for-1 split, count 190 vs 100 → adjusted −5% → buybacks
  eq(shR(sh(190, 100, 1000, 900), { 'T1.SR': { s: [[Date.UTC(2023, 6, 1) / 1000, 2, 1]] } }).tone, 'good', 'book shares: 2-for-1 split + 5% buyback → good');
  // a split AFTER the newest balance sheet does not touch the comparison (point-in-time)
  eq(shR(sh(95, 100, 1000, 900), { 'T1.SR': { s: [[Date.UTC(2026, 2, 1) / 1000, 2, 1]] } }).tone, 'good', 'book shares: split after the newest report is ignored');
  eq(shR(good({ bs: [yr(2025, { ordinary_shares_number: 100 }), yr(2024, { ordinary_shares_number: 90 })] })).pass, null, 'book shares: counts only 1 year apart → n/a');
  // years: one row per fiscal year (newest kept), at most 5, newest first
  const dup = { rawTwelveData: { annual: { is: [yr(2020, { net_income: 1 }), yr(2025, { net_income: 6 }), yr(2024, { net_income: 5 }), yr(2023, { net_income: 4 }), yr(2022, { net_income: 3 }), yr(2021, { net_income: 2 }),
    { fiscal_date: '2025-06-30', net_income: 99 }] } } };
  eq(_bookYears(dup).map(x => x.y).join(','), '2025,2024,2023,2022,2021', 'book years: newest 5 fiscal years, one row each');
  eq(_bookYears(dup)[0].is.net_income, 6, 'book years: the year-end row wins a same-year duplicate (newest date)');
  eq(_buffettBook({ rawTwelveData: null }).every(x => x.pass == null), true, 'book: no statements → every rule n/a');
}
{
  // Value-trap guard inside the Fundamental score. Cheap on P/E (8 → +22) and P/B (0.8 → +16).
  const bad = { sector:'Industrial', pe:8, pb:0.8, roe:null, npm:null, de:null, dy:null, fcf:null, rg:null, eg:null, rawTwelveData:{ annual:{
    is:[ { fiscal_date:'2025-12-31', revenue:800, gross_profit:160, net_income:-20 }, { fiscal_date:'2024-12-31', revenue:1000, gross_profit:300, net_income:50 } ],
    bs:[ { fiscal_date:'2025-12-31', total_assets:1000, long_term_debt:300, current_assets:300, current_liabilities:300, total_equity:600 },
         { fiscal_date:'2024-12-31', total_assets:1000, long_term_debt:200, current_assets:400, current_liabilities:250, total_equity:400 } ],
    cf:[ { fiscal_date:'2025-12-31', operating_activities:-30 } ] } } };
  const r = scoreFundamental(bad), vt = r.steps.find(s => s.vt);
  eq(vt && vt.delta, -12, 'cheap (+38 valuation pts) + weak F-score → value-trap penalty −12 (half, capped)');
  const noTrap = scoreFundamental({ ...bad, pe:30, pb:4 });
  eq(noTrap.steps.some(s => s.vt), false, 'same weak F-score but not cheap → no trap penalty');
  eq(noTrap.steps.find(s => s.label === 'Piotroski F-score').delta, 0, '… neutral F-score step instead');
  const good = scoreFundamental({ ...pioStock(), pe:8, pb:0.8, roe:null, npm:null, de:null, dy:null, fcf:null, rg:null, eg:null });
  eq(good.steps.find(s => s.label === 'Piotroski F-score').delta, 4, 'strong F-score (9/9) → +4 bonus');
  eq(scoreFundamental({ sector:'Consumer', pe:8, pb:0.8 }).steps.some(s => /Piotroski|Value-trap/.test(s.label)), false, 'no statements → no Piotroski step at all');
}

// ════════ Debt capacity: net debt / EBITDA + interest cover ════════
{
  const q = ['2026-06-30','2026-03-31','2025-12-31','2025-09-30'];
  const d = { sector:'Industrial', rawTwelveData:{
    quarterly:{ is:q.map(f => ({ fiscal_date:f, ebitda:25, operating_income:20, interest_expense:-4 })),
                bs:[{ fiscal_date:'2026-06-30', long_term_debt:250, short_term_debt:50, cash_and_equivalents:100 }] },
    annual:{ is:[{ fiscal_date:'2025-12-31', ebitda:80, operating_income:60, interest_expense:10 }],
             bs:[{ fiscal_date:'2025-12-31', long_term_debt:500, cash_and_equivalents:0 }] } } };
  const m = _debtMetrics(d);
  eq(m.netDebt, 200, 'net debt from the newest balance sheet: 250 + 50 − 100');
  eq([m.ebitda, m.ebitdaBasis], [100, 'TTM'], 'EBITDA = TTM of 4 consecutive quarters');
  eq(m.ndEbitda, 2, 'ND/EBITDA = 200 / 100');
  eq([m.cover, m.coverBasis], [5, 'TTM'], 'interest cover = TTM EBIT 80 ÷ |interest| 16 (sign-agnostic)');
  // Semi-annual "quarterly" rows → annual fallback (never a 4-row sum of half-years).
  const semi = { ...d, rawTwelveData:{ ...d.rawTwelveData, quarterly:{ ...d.rawTwelveData.quarterly,
    is:['2026-06-30','2025-12-31','2025-06-30','2024-12-31'].map(f => ({ fiscal_date:f, ebitda:60, operating_income:50, interest_expense:5 })) } } };
  const ms = _debtMetrics(semi);
  eq([ms.ebitda, ms.ebitdaBasis, ms.cover], [80, 'FY2025', 6], 'semi-annual rows → latest annual EBITDA/cover');
  eq(_debtMetrics({ ...d, sector:'Banking' }), null, 'banks → n/a');
  eq(_ndEbitdaTier({ netDebt:-5, netCash:true }, 'Industrial').key, 'netcash', 'net cash → strongest band');
  eq(_ndEbitdaTier({ netDebt:10, ebitda:-1 }, 'Industrial').tier, 5, 'net debt with EBITDA ≤ 0 → worst band');
  eq(_ndEbitdaTier({ netDebt:350, ebitda:100, ndEbitda:3.5 }, 'Consumer').key, 'elevated', '3.5x → elevated (3–4x)');
  eq(_ndEbitdaTier({ netDebt:350, ebitda:100, ndEbitda:3.5 }, 'Utilities').key, 'ok', 'utilities bands ×2.5 → 3.5x is ok');
  eq([_coverTier(9).key, _coverTier(5).key, _coverTier(2).key, _coverTier(1).key], ['strong','ok','weak','danger'], 'interest-cover bands >8 / 3–8 / 1.5–3 / <1.5');
  eq(_leverageCapacity({ netDebt:-1, netCash:true, cover:0.5 }, 'Industrial').tier, 1, 'net cash overrides a weak interest cover');
  eq(_leverageCapacity({ netDebt:100, ebitda:100, ndEbitda:1, cover:2 }, 'Industrial').tier, 4, 'capacity = weaker of ND/EBITDA (ok) and cover (weak)');
}
{
  // Leverage slot: D/E 90% for Consumer = +2 ("elevated"); ND/EBITDA 5x = high (tier 4 → −8) → one blended step round((2−8)/2) = −3.
  const q = ['2026-06-30','2026-03-31','2025-12-31','2025-09-30'];
  const d = { sector:'Consumer', pe:null, pb:null, roe:null, npm:null, dy:null, fcf:null, rg:null, eg:null, de:90, rawTwelveData:{
    quarterly:{ is:q.map(f => ({ fiscal_date:f, ebitda:25, operating_income:25, interest_expense:2 })), bs:[{ fiscal_date:'2026-06-30', long_term_debt:500, cash_and_equivalents:0 }] } } };
  const f = scoreFundamental(d);
  eq(f.steps.filter(s => /Debt|Leverage/.test(s.label)).length, 1, 'leverage counted ONCE (no extra ND/EBITDA step)');
  eq(f.steps.find(s => s.label === 'Leverage').delta, -3, 'fundamental leverage = avg of D/E (+2) and capacity (−8) → −3');
  const b = scoreBuffett(d).steps.find(s => s.label.startsWith('Leverage'));
  eq(b.delta, -10, 'Buffett leverage = avg of D/E (90% > 70% threshold → −10) and capacity (−10) → −10');
  eq(scoreBuffett(d).criteria.lowDebt, false, 'Buffett lowDebt follows the blended result');
  // Missing statements → unchanged D/E logic.
  eq(scoreFundamental({ ...d, rawTwelveData:null }).steps.find(s => s.label === 'Debt/Equity').delta, 2, 'no debt-capacity data → plain D/E step (+2)');
  // Risk rating: D/E 0.9x (1 pt) + capacity tier 4 (2 pts) → round(1.5) = 2 → High leverage flag.
  const rr = computeRiskRating({ ...d, cr:null });
  eq(rr.steps.find(s => s.label === 'Leverage').pts, 2, 'risk leverage blends D/E and debt capacity');
  eq(rr.flags.includes('High leverage'), true, 'risk flags High leverage');
}

// ════════ DCF engine, reverse DCF, implied ROE ════════
{
  const pj = _dcfProject(100, [0.1, 0.1], 0.10, 0.02);
  eq(pj.proj.map(x => +x.toFixed(6)), [110, 121], 'projection compounds the growth path');
  eq(pj.ev, 110/1.1 + 121/1.21 + 121*1.02/0.08/1.21, 'EV = PV of FCFs + PV of terminal value');
  eq(_dcfProject(100, [0], 0.03, 0.02).termVal, 100*1.02/0.02, 'terminal spread floored at 2%');
  // Reverse DCF recovers the growth used to build the price.
  const P = { baseFCF:1e9, wacc:0.11, termGrowth:0.025, netDebt:2e9, shares:1e8 };
  const price = (_dcfProject(P.baseFCF, new Array(5).fill(0.08), P.wacc, P.termGrowth).ev - P.netDebt) / P.shares;
  const rv = _reverseDCF({ ...P, price });
  eq(rv.status, 'ok', 'reverse DCF solves');
  eq(+rv.g.toFixed(6), 0.08, 'reverse DCF recovers the 8% growth implied by the price');
  eq(_reverseDCF({ ...P, price:1 }).status, 'below', 'price below even −30%/yr value → below');
  eq(_reverseDCF({ ...P, price:1e6 }).status, 'above', 'price needing >60%/yr → above');
  eq(_reverseDCF({ ...P, baseFCF:-5, price }).status, 'na', 'no positive FCF base → n/a');
  // Verdicts vs history (revenue CAGR first).
  const hist = { rev:{ cagr:0.05, yrs:4 }, ni:{ cagr:0.2, yrs:4 }, fcf:null };
  eq(_impliedGrowthVerdict(0.20, hist).col, 'var(--red)', 'implied 20% vs 5% history → much faster (red)');
  eq(_impliedGrowthVerdict(0.08, hist).col, 'var(--tx2)', 'implied 8% vs 5% → roughly in line');
  eq(_impliedGrowthVerdict(-0.02, hist).col, 'var(--green)', 'implied −2% vs 5% → undemanding (green)');
  eq(_impliedGrowthVerdict(0.05, {}).ref, null, 'no history → no reference');
  // Implied ROE inverts the justified P/B: plugging it back gives the market P/B.
  const ir = _impliedROE(1.8, 0.11, 0.03);
  eq(ir, 0.03 + 1.8 * 0.08, 'implied ROE = g + P/B × (ke − g)');
  eq((ir - 0.03) / (0.11 - 0.03), 1.8, 'justified P/B at the implied ROE equals the market P/B');
  eq(_impliedROE(null, 0.11, 0.03), null, 'no P/B → null');
  eq(_histGrowth({ is:[{ fiscal_date:'2025-12-31', revenue:121, net_income:5 }, { fiscal_date:'2023-12-31', revenue:100, net_income:-1 }] }).rev.cagr.toFixed(4), '0.1000', '_histGrowth revenue CAGR over 2 yrs');
}

// ════════ Statement tables: calculated gaps, QoQ, snapshot merge (owner screenshot) ════════
{
  const Q = { is: [
    { fiscal_date: '2026-06-30', revenue: 148.7, net_income: 31.5 },
    { fiscal_date: '2026-03-31', revenue: 185.5, net_income: 35.6 },
    { fiscal_date: '2025-09-30', revenue: 148.6, net_income: 49.2 },      // 2025 Q4 row missing entirely
    { fiscal_date: '2025-06-30', revenue: 104.2, net_income: 37.1 },
    { fiscal_date: '2025-03-31', revenue: 101.5, net_income: 22.4 } ],
    bs: [ { fiscal_date: '2026-06-30', total_assets: 1840, total_equity: 801 }, { fiscal_date: '2025-09-30', total_assets: 1440, total_liabilities: 697, total_equity: 741 } ],
    cf: [ { fiscal_date: '2026-06-30', operating_activities: 30.2, capital_expenditure: -0.04 } ] };
  const A = { is: [ { fiscal_date: '2025-12-31', revenue: 522.7, net_income: 135.3 } ],
              bs: [ { fiscal_date: '2025-12-31', total_assets: 1700, total_liabilities: 937, total_equity: 768 } ] };
  const f = _stmtFillGaps(Q, A, true);
  const q4 = f.is.find(r => r.fiscal_date === '2025-12-31');
  eq(!!q4, true, 'missing 2025 Q4 row inserted from annual − Q1..Q3');
  eq(+q4.revenue.toFixed(1), 168.4, 'Q4 revenue = 522.7 − (101.5+104.2+148.6) = 168.4');
  eq(+q4.net_income.toFixed(1), 26.6, 'Q4 net income = 135.3 − (22.4+37.1+49.2)');
  eq(typeof q4._calc.revenue, 'string', 'calculated field is marked with a reason');
  eq(f.is.map(r => r.fiscal_date).join(','), '2026-06-30,2026-03-31,2025-12-31,2025-09-30,2025-06-30,2025-03-31', 'rows stay newest-first after insert');
  eq(Q.is.length, 5, 'input statements are not mutated (display-only copies)');
  const semi0 = [ { fiscal_date: '2025-06-30' }, { fiscal_date: '2024-12-31' } ];
  const yoy = yoyGrowth(f.is, 'revenue');
  eq(+(yoy[1] * 100).toFixed(1), 82.8, 'YoY 2026 Q1 vs 2025 Q1 = +82.8% (found by date)');
  eq(_prevPeriodIdx(f.is, 2, false), 3, 'QoQ: 2025 Q4 → previous quarter 2025 Q3');
  eq(_prevPeriodIdx(Q.is, 1, false), -1, 'QoQ: no previous period across a gap (2026 Q1 → 2025 Q3 in raw data)');
  eq(_prevPeriodIdx(semi0, 0, true), 1, 'HoH: half-year filer compares with the previous half');
  const bsQ4 = f.bs.find(r => r.fiscal_date === '2025-12-31');
  eq(bsQ4 && bsQ4.total_assets, 1700, 'missing year-end balance sheet taken from the annual report');
  eq(f.bs[0].total_liabilities, 1039, 'liabilities = assets − equity when not reported');
  eq(+f.cf[0].free_cash_flow.toFixed(2), 30.16, 'FCF = operating CF − |capex| when not reported');
  // cumulative / inconsistent quarters (sum > year) → no Q4 derived
  const bad = _stmtFillGaps({ is: [ { fiscal_date: '2025-09-30', revenue: 400 }, { fiscal_date: '2025-06-30', revenue: 250 }, { fiscal_date: '2025-03-31', revenue: 100 } ] }, { is: [ { fiscal_date: '2025-12-31', revenue: 520 } ] }, true);
  eq(bad.is.length, 3, 'quarters summing above the full year (cumulative data) → no Q4 invented');
  // half-year filer: H2 = year − H1
  const semi = _stmtFillGaps({ is: [ { fiscal_date: '2025-06-30', revenue: 60, net_income: 10 }, { fiscal_date: '2024-12-31', revenue: 55 }, { fiscal_date: '2024-06-30', revenue: 50, net_income: 8 } ] },
                             { is: [ { fiscal_date: '2024-12-31', revenue: 110, net_income: 20 } ] }, true);
  eq(_isSemiAnnualRows(semi.is), true, 'half-year rows detected');
  eq(semi.is.find(r => r.fiscal_date === '2024-12-31').net_income, 12, 'H2 net income = year − H1 (20 − 8), reported H2 revenue kept');
  eq(semi.is.find(r => r.fiscal_date === '2024-12-31').revenue, 55, 'reported value never overwritten');
  // snapshot merge: newer source wins a conflict, the other fills gaps
  const drive = { is: [ { fiscal_date: '2026-03-31', revenue: 185.5, eps: 0.71 }, { fiscal_date: '2025-03-31', eps: 0.447 } ] };
  const snap  = { is: [ { fiscal_date: '2026-03-31', revenue: 999 }, { fiscal_date: '2025-03-31', revenue: 101.5, net_income: 22.4 } ] };
  const m1 = _mergeStmtByAge(drive, 2000, snap, 1000, 60);
  eq(m1.is.find(r => r.fiscal_date === '2025-03-31').revenue, 101.5, 'merge: snapshot fills the year-ago revenue the cached copy lacked');
  eq(m1.is.find(r => r.fiscal_date === '2026-03-31').revenue, 185.5, 'merge: newer source wins a field both report');
  eq(_mergeStmtByAge(drive, 1000, snap, 2000, 60).is.find(r => r.fiscal_date === '2026-03-31').revenue, 999, 'merge: when the snapshot is newer it wins conflicts');
}

// ════════ Opportunity Radar: _assetTiming / funds / stock fallback / ranking (synthetic data only) ════════
{
  const DAY = 864e5, YR = 365.25 * DAY;
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Daily (weekday) series from a path of segments [{days, to}] with multiplicative noise.
  const build = (start, segs, noise, seed, t0 = Date.UTC(2019, 0, 2)) => {
    const r = rng(seed), t = [], c = []; let p = start, d = t0;
    for (const sg of segs) {
      const step = Math.pow(sg.to / p, 1 / sg.days);
      for (let k = 0; k < sg.days; k++) {
        do { d += DAY; } while ([0, 6].includes(new Date(d).getUTCDay()));
        p *= step; t.push(d); c.push(p * (1 + (r() - 0.5) * 2 * noise));
      }
    }
    return { t, c };
  };
  eq([_atZone(80), _atZone(75), _atZone(74.9), _atZone(60), _atZone(45), _atZone(25), _atZone(10), _atZone(null)],
     ['strong', 'strong', 'accumulate', 'accumulate', 'hold', 'expensive', 'avoid', null], 'radar: zone thresholds 75/60/40/25');
  const ns = _atNormSeries({ timestamps: [200000, 100000, 100500, 300000], closes: [2, 1, 1.5, -1] });
  eq([ns.t, ns.c], [[100500000, 200000000], [1.5, 2]], 'radar: series normalized — seconds→ms, sorted, same-day later entry wins, bad prices dropped');

  // 1) deep drawdown, then stabilizing → high score
  const dd = build(100, [{ days: 1000, to: 200 }, { days: 85, to: 110 }, { days: 65, to: 125 }], 0.006, 1);
  const r1 = _assetTiming(dd, { kind: 'gold' });
  eq(r1.zone === 'strong' && r1.score >= 75, true, `radar: deep drawdown + stabilizing → strong buy zone (score ${r1.score})`);
  eq(r1.knife, false, 'radar: recovering price is not a falling knife');
  eq(r1.reasons.some(x => /below its/.test(x)), true, 'radar: reasons explain the cheapness in plain language');
  eq(typeof r1.upside === 'number' && r1.upsideBasis.length > 0, true, 'radar: upside comes with its basis');
  eq(r1.components.some(c => /Z-score/.test(c.label)) && r1.components.some(c => /RSI/.test(c.label)), true, 'radar: why-table lists every component');
  // 2) the same fall still in progress → falling knife caps the score at 65
  const knife = build(100, [{ days: 1000, to: 200 }, { days: 150, to: 105 }], 0.006, 2);
  const r2 = _assetTiming(knife, { kind: 'gold' });
  eq(r2.knife === true && r2.score <= 59 && r2.zone === 'hold' && r2.value >= 70, true, `radar: still falling → falling-knife cap at Hold ≤ 59 although cheap (score ${r2.score}, value ${r2.value})`);
  // 3) parabolic rally → low score
  const para = build(100, [{ days: 1000, to: 105 }, { days: 130, to: 260 }], 0.004, 3);
  const r3 = _assetTiming(para, { kind: 'etf' });
  eq(r3.score < 25 && r3.zone === 'avoid', true, `radar: parabolic rally → avoid (score ${r3.score})`);
  eq(r3.upside < 0, true, 'radar: after a parabolic rally the conservative estimate is negative');
  // 4) too short → no score, says so
  const shortS = build(100, [{ days: 120, to: 110 }], 0.01, 4);
  const r4 = _assetTiming(shortS, {});
  eq(r4.score === null && r4.insufficient && /at least a year/.test(r4.reasons[0]), true, 'radar: < 1 year of daily prices → no score, plain reason');

  // 5) no look-ahead: the state/score on day i is identical when every later price is removed
  const full = build(100, [{ days: 700, to: 150 }, { days: 300, to: 90 }, { days: 400, to: 140 }], 0.01, 5);
  const stF = _atStates(full, 'daily');
  let same = true;
  for (const i of [300, 640, 999, 1200]) {
    const tr = { t: full.t.slice(0, i + 1), c: full.c.slice(0, i + 1) };
    const stT = _atStates(tr, 'daily')[i];
    if (!stT || JSON.stringify(stT) !== JSON.stringify(stF[i]) || JSON.stringify(_atScore(stT)) !== JSON.stringify(_atScore(stF[i]))) same = false;
  }
  eq(same, true, 'radar: past states use only data up to that day (identical on truncated series)');
  // 6) evidence only counts days whose 12-month forward return is fully known
  const scores = stF.map(x => { const r = _atScore(x); return r ? r.score : null; });
  const tLast = full.t[full.t.length - 1];
  const nowSc = scores[scores.length - 1];
  const ev = _atEvidence(full, scores, nowSc, 'daily');
  const eligible = full.t.filter((t, i) => scores[i] != null && t + YR <= tLast).length;
  eq(ev.base.n, eligible, `radar: evidence baseline n = days with a known 12-month forward return (${eligible})`);
  // brute-force the forward returns of the selected days and compare the median
  const fwd = [];
  full.t.forEach((t, i) => {
    if (scores[i] == null || t + YR > tLast || Math.abs(scores[i] - nowSc) > (ev.band[1] - nowSc)) return;
    let k = i; while (k + 1 < full.t.length && full.t[k + 1] <= t + YR) k++;
    fwd.push(full.c[k] / full.c[i] - 1);
  });
  fwd.sort((a, b) => a - b);
  const med = fwd.length % 2 ? fwd[(fwd.length - 1) / 2] : (fwd[fwd.length / 2 - 1] + fwd[fwd.length / 2]) / 2;
  eq(ev.n === fwd.length && Math.abs(ev.fwd12Median - med) < 1e-12, true, 'radar: evidence median = brute-force median of similar days\' 12-month forward returns');
  const cut = { t: full.t.slice(0, 1100), c: full.c.slice(0, 1100) };
  const scCut = _atStates(cut, 'daily').map(x => { const r = _atScore(x); return r ? r.score : null; });
  const evCut = _atEvidence(cut, scCut, 50, 'daily');
  eq(evCut.base.n, cut.t.filter((t, i) => scCut[i] != null && t + YR <= cut.t[1099]).length, 'radar: a shorter series has fewer evidence days (windows not yet complete are excluded)');
  eq(ev.nIndep >= 1 && ev.nIndep <= Math.ceil((tLast - full.t[0]) / YR), true, 'radar: nIndep counts non-overlapping 12-month windows');

  // 7) funds
  const mDates = n => Array.from({ length: n }, (_, i) => Date.UTC(2023, i, 28));
  const cash = _pv3FundTiming({ t: mDates(20), c: mDates(20).map((_, i) => 10 * Math.pow(1.05, i / 12)) }, { name: 'Money Market', rf: 0.055 });
  eq(cash.cashLike === true && cash.zone === 'hold' && Math.abs(cash.upside - 0.05) < 0.002, true, 'radar: smooth 5%/yr NAV → cash-like, upside ≈ its yield');
  eq(/doesn't matter/.test(cash.reasons[0]), true, 'radar: cash-like fund says timing does not matter');
  const rr = rng(7);
  const eqNav = mDates(30).map((_, i) => 10 * Math.exp(Math.sin(i / 3) * 0.15 + (rr() - 0.5) * 0.08));
  const fFull = _pv3FundTiming({ t: mDates(30), c: eqNav }, { name: 'Saudi Equity Fund' });
  eq(fFull.score != null && fFull.cadence === 'monthly' && !fFull.proxy, true, 'radar: equity fund with ≥ 12 monthly NAVs → its own timing signals (monthly)');
  const shortEq = { t: mDates(5), c: [10, 11.2, 9.6, 10.9, 9.8] };
  const fProxy = _pv3FundTiming(shortEq, { name: 'Saudi Equity Fund', market: () => ({ val: 20, trend: 50 }) });
  eq(fProxy.proxy === true && fProxy.score === 74 && fProxy.upside === null, true, 'radar: short equity fund → market proxy, capped at 74, no upside invented');
  eq(_pv3FundTiming(shortEq, { name: 'Saudi Equity Fund', market: { val: 20, trend: 10 } }).score, 70, 'radar: proxy −10 in a weak market trend');
  eq(_pv3FundTiming(shortEq, { name: 'Saudi Equity Fund', market: { val: 20, trend: 30 } }).score, 74, 'radar: proxy −5 in a soft market (75, then capped at 74)');
  const fKnife = _pv3FundTiming(shortEq, { name: 'Saudi Equity Fund', market: { val: 20, trend: 50, knife: true, r3m: -0.09 } });
  eq(fKnife.score === 59 && fKnife.knife === true && fKnife.reasons.some(x => /TASI itself is still falling/.test(x)), true, 'radar: proxy capped at Hold while TASI itself is a falling knife');
  const fNone = _pv3FundTiming(shortEq, { name: 'Saudi Equity Fund', market: null });
  eq(fNone.score === null && /12 are needed/.test(fNone.reasons[0]), true, 'radar: short history and no proxy → says how many NAV points are missing');
  eq(_pv3FundTiming(shortEq, { name: 'US Tech Equity Fund', market: { val: 20, trend: 50 } }).score, null, 'radar: a foreign-named fund never gets the Saudi market proxy');
  const lowV = _pv3FundTiming({ t: mDates(20), c: mDates(20).map((_, i) => 10 * Math.pow(1.04, i / 12) * (1 + (i % 2 ? 0.006 : -0.006))) }, { name: 'Sukuk Fund' });
  eq(lowV.lowVol === true && !lowV.cashLike, true, 'radar: 2–5%/yr NAV volatility → low-volatility income fund (not ranked)');

  // 8) stock fallback + Piotroski value-trap cap
  const timing = { score: 60, reasons: ['Close to its 3-year average price'], upside: 0.1, upsideBasis: 'x', evidence: null };
  const sf = _pv3StockOppFallback({ sector: 'Industrial', combined: 70, dcfUpside: 0.3, dcfMethod: 'Composite (FCF-DCF+P/E)' }, timing);
  // fair value +30% → 68 on the smooth log-ratio mapping (dcfUpsideToScore): 0.4×70 + 0.3×68 + 0.3×60 = 66.4
  eq(sf.score, 66, 'radar: stock fallback = 40% combined + 30% fair value + 30% price timing');
  eq(sf.upside, 0.3, 'radar: stock upside = composite fair value');
  const weak = { sector: 'Industrial', combined: 80, dcfUpside: 0.4, dcfMethod: 'Composite (FCF-DCF)', rawTwelveData: { annual: {
    is: [ { fiscal_date: '2024-12-31', revenue: 80, gross_profit: 16, net_income: -10 }, { fiscal_date: '2023-12-31', revenue: 100, gross_profit: 30, net_income: 5 } ],
    bs: [ { fiscal_date: '2024-12-31', total_assets: 200, long_term_debt: 80, current_assets: 50, current_liabilities: 60, total_equity: 100, ordinary_shares_number: 130 },
          { fiscal_date: '2023-12-31', total_assets: 180, long_term_debt: 50, current_assets: 60, current_liabilities: 50, total_equity: 90, ordinary_shares_number: 100 },
          { fiscal_date: '2022-12-31', total_assets: 170 } ],
    cf: [ { fiscal_date: '2024-12-31', operating_activities: -15 } ] } } };
  const trap = _pv3StockOppFallback(weak, null);
  eq(trap.score === 59 && trap.zone === 'hold' && trap.reasons[0].includes('Value-trap'), true, 'radar: Piotroski ≤ 3 (≥ 7 tests) caps a stock at Hold (59)');

  // 9) ranking + next SAR (tie → below-target holding)
  const it = (id, score, extra) => ({ id, name: id, kind: 'stock', wPct: extra.wPct || 0, target: extra.target || null, res: { score, upside: 0.1, ...extra.res } });
  const items = [ it('A', 70, { wPct: 20, target: 10 }), it('B', 68, { wPct: 10, target: 30 }), it('C', 50, { res: { cashLike: true } }),
                  it('D', 40, {}), it('E', null, { res: { score: null } }) ];
  const rk = _pv3RadarRank(items);
  eq(rk.ordered.map(x => x.id).join(''), 'ABDCE', 'radar: ranked by score; cash-like and unscored listed last');
  eq([rk.best.id, rk.next.id], ['A', 'B'], 'radar: best = top score; next SAR = within 5 points and furthest below target');
  const rkP = _pv3RadarRank([it('P', 74, { res: { proxy: true } }), it('G', 62, {})]);
  eq([rkP.ordered[0].id, rkP.best.id, rkP.next.id], ['P', 'G', 'G'], 'radar: a holding scored on its own history beats a higher market-proxy score for best / next SAR');
  eq(_pv3RadarRank([it('P', 74, { res: { proxy: true } }), it('G', 50, {})]).best.id, 'P', 'radar: proxy can be best only when nothing else is in a buy zone');
  const rk2 = _pv3RadarRank([it('A', 55, {}), it('C', 50, { res: { cashLike: true } })]);
  eq([rk2.anyBuy, rk2.next, rk2.cash[0].id], [false, null, 'C'], 'radar: nothing in a buy zone → no pick, cash-like fund offered as parking');
  // trend entry rule: a Buy-zone stock still below its 200-day average waits (res.wait) — not the best / next-SAR pick
  const rkW = _pv3RadarRank([it('W', 80, { res: { wait: { pct: -0.08, sma: 10 } } }), it('B', 66, { wPct: 5, target: 20 }), it('H', 50, {})]);
  eq([rkW.ordered.map(x => x.id).join(''), rkW.best.id, rkW.next.id, rkW.waiting.map(x => x.id)], ['WBH', 'B', 'B', ['W']], 'radar: a waiting stock keeps its place in the list but the best / next SAR is the Buy that is in an uptrend');
  const rkW2 = _pv3RadarRank([it('W', 80, { res: { wait: { pct: -0.08, sma: 10 } } }), it('H', 50, {})]);
  eq([rkW2.anyBuy, rkW2.next, rkW2.waiting.length], [false, null, 1], 'radar: only waiting Buys → no buy-now pick, listed as waiting');
  // review 2026-12-05: a real stock result (res.signal) needs the dashboard Buy (≥ 65), not the asset zones' 60
  const rkS = _pv3RadarRank([it('S', 62, { res: { signal: 'HOLD', zone: 'hold' } }), it('F', 61, {})]);
  eq([rkS.best.id, rkS.next && rkS.next.id], ['F', 'F'], 'radar: a stock at Combined 62 (Hold) is not a buy pick; a fund at 61 is (asset zone ≥ 60)');
}

// ════════ Opportunity Radar: GOLD and BITCOIN models (synthetic series only) ════════
{
  const DAY = 864e5, YR = 365.25 * DAY;
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Path through dated key points [[iso, price], …], log-linear in between, multiplicative noise.
  // weekdays = true → trading days only (gold); false → every calendar day (bitcoin trades 7/7).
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
  const at = (s, iso) => s.t.findIndex(x => x >= Date.parse(iso + 'T00:00:00Z'));
  const NOW = s => s.t[s.t.length - 1] + DAY;

  // ── GOLD 1) a long real-terms rally far above its average, then the trend breaks → low score
  const gA = path([['2000-01-03', 1000], ['2011-12-30', 1010], ['2014-06-30', 2200], ['2014-12-31', 1800]], 0.006, 11, true);
  const rA = _goldTiming(gA, { rf: 0.055, now: NOW(gA) });
  eq(rA.model === 'gold' && rA.kind === 'gold' && rA.modelTag === 'Gold model' && rA.realYears === 10, true, 'gold: ≥ 13 years of daily prices → gold model with the 10-year real average');
  eq(rA.score < 40 && ['expensive', 'avoid'].includes(rA.zone), true, `gold: rally far above its real average + broken trend → expensive/avoid (score ${rA.score})`);
  eq(rA.knife === true && rA.components.some(c => c.label === 'Trend guard' && /max 59/.test(c.effect)), true, 'gold: below its 10-month average → trend guard active');
  eq(rA.reasons.some(x => /Below its 10-month average/.test(x)) && rA.reasons.some(x => /Expensive in real terms/.test(x)), true, 'gold: reasons name the broken trend and the real-terms stretch');
  eq(rA.reasons.some(x => /pays no income/.test(x) && /5\.5%/.test(x) && /diversif/.test(x)), true, 'gold: reasons explain its role (no yield, opportunity cost = Saudi risk-free rate, diversifier)');
  // ── GOLD 2) long sideways real decline (nominal drift down), trend turning up → clearly higher
  const gB = path([['2000-01-03', 1000], ['2004-01-02', 1800], ['2013-06-28', 1300], ['2013-10-31', 1430]], 0.006, 12, true);
  const rB = _goldTiming(gB, { rf: 0.055, now: NOW(gB) });
  eq(rB.score >= 60 && rB.score - rA.score >= 25 && !rB.knife, true, `gold: real-terms decline with the trend turning up → accumulate or better (score ${rB.score} vs ${rA.score})`);
  eq(rB.reasons.some(x => /Uptrend/.test(x)) && rB.reasons.some(x => /Cheap in real terms|Close to its/.test(x)), true, 'gold: reasons name the uptrend and the real value');
  // ── GOLD scoring arithmetic on a hand-made state (weights 30/20/35/15, guard at −1%)
  const g0 = _goldScore({ dev10: 0.02, r12: 0.055 + 0.15, vol: 0.15, real: 0, dd: 0 }, 0.055);
  eq([g0.sT, g0.sM, g0.sR, g0.sD, g0.score], [80, 100, 50, 30, Math.round(0.5 * (0.6 * 80 + 0.4 * 100) + 0.5 * (0.7 * 50 + 0.3 * 30))], 'gold: component mapping + ½ trend / ½ value blend');
  const gDown = _goldScore({ dev10: -0.05, r12: 0.5, vol: 0.15, real: -0.4, dd: -0.45 }, 0.055);
  eq([gDown.down, gDown.score], [true, 59], 'gold: clearly below the 10-month average → capped at 59 however cheap');
  eq(_goldScore({ dev10: -0.005, r12: 0.5, vol: 0.15, real: -0.4, dd: -0.45 }, 0.055).down, false, 'gold: within 1% of the line → no trend guard (whipsaw band)');
  eq(_goldScore({ dev10: 0.02, r12: 0, vol: 0.15, real: 0.6, dd: 0 }, 0.055).sR, 0, 'gold: 60% above its real average → real-value part 0');
  // ── GOLD no look-ahead: a day's state is identical when every later price is removed
  const gStF = _goldStates(gA, { realYears: 10 });
  let sameG = true;
  for (const i of [at(gA, '2010-03-01'), at(gA, '2012-06-01'), at(gA, '2014-07-15'), gA.t.length - 1]) {
    const tr = { t: gA.t.slice(0, i + 1), c: gA.c.slice(0, i + 1) };
    const st = _goldStates(tr, { realYears: 10 })[i];
    if (!st || JSON.stringify(st) !== JSON.stringify(gStF[i])) sameG = false;
  }
  eq(sameG, true, 'gold: past states use only data up to that day (identical on truncated series)');
  eq(gStF[at(gA, '2009-06-01')], null, 'gold: no state before the 10-year real-average window is full');
  const evG = rA.evidence, scG = gStF.map(x => { const r = _goldScore(x, 0.055); return r ? r.score : null; });
  const tLastG = gA.t[gA.t.length - 1];
  eq(evG.base.n, gA.t.filter((t, i) => scG[i] != null && t + YR <= tLastG).length, 'gold: evidence only from days whose next 12 months are fully known');
  eq(/gold's own history since 2000/.test(evG.title) && /gold-model score/.test(evG.label) && evG.base.nIndep >= 3 && evG.base.nIndep <= Math.ceil((tLastG - gA.t[0]) / YR), true, 'gold: evidence labelled as gold\'s own history, non-overlapping 12-month windows counted');
  // ── GOLD history windows + fallback
  const g10 = path([['2016-12-01', 1170], ['2026-11-30', 1500]], 0.006, 13, true);
  const r10 = _goldTiming(g10, { now: NOW(g10) });
  eq(r10.model === 'gold' && r10.realYears < 10 && r10.realYears >= 5 && r10.components.some(c => new RegExp(`${r10.realYears}-yr real avg`).test(c.label)), true, `gold: ~10 years of prices → shorter, labelled real-average window (${r10.realYears} years)`);
  const g6 = path([['2020-12-01', 1800], ['2026-11-30', 2600]], 0.006, 14, true);
  const r6 = _goldTiming(g6, { now: NOW(g6) });
  eq(r6.model === 'generic' && r6.modelFallback === true && r6.score != null && /Gold model needs at least 8 years/.test(r6.reasons[0]), true, 'gold: < 8 years of history (old snapshot) → generic engine, says so');
  const tEnd = gB.t[gB.t.length - 1], keep = gB.t.map((t, i) => Math.abs(t - (tEnd - YR)) > 20 * DAY ? i : -1).filter(i => i >= 0);
  const gHole = { t: keep.map(i => gB.t[i]), c: keep.map(i => gB.c[i]) };
  const rHole = _goldTiming(gHole, { now: NOW(gB) });
  eq(rHole.model === 'generic' && rHole.score != null && /Gold model unavailable today/.test(rHole.reasons[0]), true, 'gold: no price near the 12-month mark (data hole) → generic engine, says why');
  const rStale = _goldTiming(gB, { now: NOW(gB) + 40 * DAY });
  eq(/^Latest price is from/.test(rStale.reasons[0]) && rStale.stale === true, true, 'gold: stale history → the reasons say which date the signals describe');

  // ── despike: isolated one-day spike removed, a real fall kept
  const ds = _atDespike({ t: [1, 2, 3, 4, 5, 6], c: [100, 101, 160, 102, 80, 79] }, 0.12, 0.04);
  eq([ds.c, ds.dropped], [[100, 101, 102, 80, 79], 1], 'despike: one-day spike that fully reverses is dropped; a lasting fall is kept');

  // ── BITCOIN detection
  eq(['IBIT', 'ibit', 'NASDAQ:IBIT', 'FBTC', 'BITB', 'ARKB', 'GBTC', 'HODL', 'BRRR', 'EZBC', 'BTCO', 'BTCW'].every(tk => _isSpotBitcoinETF(tk, '')), true, 'btc: spot-bitcoin ETF tickers detected (case/exchange prefix ignored)');
  eq(_isSpotBitcoinETF('XYZ', 'iShares Bitcoin Trust ETF'), true, 'btc: a name containing "bitcoin" is detected');
  eq([_isSpotBitcoinETF('BITO', 'ProShares Bitcoin Strategy ETF'), _isSpotBitcoinETF('BITX', '2x Bitcoin Strategy ETF'), _isSpotBitcoinETF('WGMI', 'Bitcoin Miners ETF'),
      _isSpotBitcoinETF('QQQ', 'Invesco QQQ'), _isSpotBitcoinETF('2222.SR', 'Aramco'), _isSpotBitcoinETF('', '')], [false, false, false, false, false, false], 'btc: futures / leveraged / miners / unrelated tickers are NOT spot bitcoin');
  eq([_btcEtfFee('IBIT'), _btcEtfFee('XYZ')], [0.0025, 0], 'btc: IBIT fee 0.25%/yr; unknown ticker no fee');
  // ── BITCOIN halving phase
  const h26 = _btcHalvingInfo(Date.parse('2026-12-02T00:00:00Z'));
  eq([new Date(h26.last).toISOString().slice(0, 10), Math.round(h26.months), new Date(h26.next).toISOString().slice(0, 7), h26.nextEstimated], ['2024-04-20', 31, '2028-04', true], 'btc: Dec 2026 = 31 months after the Apr 2024 halving; next ≈ Apr 2028 (estimated)');
  eq(new Date(_btcHalvingInfo(Date.parse('2019-01-01T00:00:00Z')).last).toISOString().slice(0, 10), '2016-07-09', 'btc: 2019 → last halving Jul 2016');
  const h29 = _btcHalvingInfo(Date.parse('2029-01-01T00:00:00Z'));
  eq([h29.estimated, new Date(h29.last).toISOString().slice(0, 7)], [true, '2028-04'], 'btc: beyond the listed halvings → estimated ~1,450 days later');
  eq([_btcPhase(5).s, _btcPhase(15).s, _btcPhase(22).s, _btcPhase(29).s, _btcPhase(40).s, _btcPhase(null).s], [60, 25, 35, 75, 60, 50], 'btc: halving-phase context scores');

  // ── BITCOIN 1) after a −80% bear market, Mayer < 1, near the 200-week average → strong buy zone
  const bBear = path([['2014-09-17', 450], ['2015-01-14', 200], ['2016-06-15', 650], ['2017-12-17', 19000], ['2018-12-15', 3300], ['2019-04-15', 3600]], 0.02, 21, false);
  const rBear = _btcTiming(bBear, { ticker: 'IBIT', rf: 0.055, now: NOW(bBear) });
  const stBear = _btcStates(bBear)[bBear.t.length - 1];
  eq(stBear.mm < 1 && stBear.r200w < 1.15 && stBear.dd <= -0.75, true, `btc: synthetic bear bottom — Mayer ${stBear.mm.toFixed(2)}, ×${stBear.r200w.toFixed(2)} its 200-week average, drawdown ${(stBear.dd * 100).toFixed(0)}%`);
  eq(rBear.model === 'bitcoin' && rBear.kind === 'crypto' && rBear.zone === 'strong' && rBear.score >= 75, true, `btc: Mayer < 1 near the 200-week average after a −75%+ drawdown → strong buy zone (score ${rBear.score})`);
  eq(/IBIT holds bitcoin 1:1/.test(rBear.modelNote) && /bitcoin's own price history/.test(rBear.modelNote), true, 'btc: IBIT is said to be analysed through bitcoin\'s own history');
  eq(rBear.reasons.some(x => /Very volatile/.test(x) && /half/.test(x)), true, 'btc: reasons state the volatility and that it can halve');
  eq(rBear.reasons.some(x => /halving/.test(x) && /Context only/.test(x)), true, 'btc: halving phase given as low-weight context');
  // ── BITCOIN 2) parabolic run, Mayer > 2.4 → avoid
  const bPara = path([['2014-01-02', 400], ['2018-10-01', 1500], ['2018-12-30', 6000]], 0.01, 22, false);
  const rPara = _btcTiming(bPara, { ticker: 'IBIT', rf: 0.055, now: NOW(bPara) });
  const stPara = _btcStates(bPara)[bPara.t.length - 1];
  eq(stPara.mm >= 2.4 && rPara.hot === true && rPara.score <= 24 && rPara.zone === 'avoid', true, `btc: Mayer ${stPara.mm.toFixed(2)} ≥ 2.4 parabolic → avoid (score ${rPara.score})`);
  eq(/Overheated/.test(rPara.reasons[0]), true, 'btc: overheating explained first');
  // ── BITCOIN scoring arithmetic
  const b0 = _btcScore({ mm: 1, mmPct: 0.3, r200w: 2, dd: -0.3, r12: 0.055, vol: 0.6, halvMonths: 29 }, 0.055);
  eq([Math.round(b0.sMM), b0.s200, b0.sDD, b0.sMom, b0.sPh, b0.score], [70, 50, 50, 50, 75, Math.round(0.25 * 70 + 0.25 * 50 + 0.25 * 50 + 0.15 * 50 + 0.1 * 75)], 'btc: component mapping + weights 25/25/25/15/10');
  eq(_btcScore({ mm: 1.5, mmPct: null, r200w: 1, dd: 0, r12: 0, vol: 0.6, halvMonths: 5 }, 0.055).sMM, Math.max(0, Math.min(100, 100 - 100 * Math.log(1.5 / 0.8) / Math.log(3))), 'btc: fixed Mayer lines when < 365 earlier readings');
  eq(_btcScore({ mm: 1, mmPct: 0.5, r200w: 1, dd: 0, r12: 5, vol: 0.6, halvMonths: 5 }, 0.055).sMom, 75, 'btc: momentum capped at 75 (a parabolic run cannot buy many points)');
  // ── BITCOIN no look-ahead (incl. the Mayer percentile, which only ranks against EARLIER days)
  const stBF = _btcStates(bBear);
  let sameB = true;
  for (const i of [at(bBear, '2018-08-01'), at(bBear, '2018-12-15'), bBear.t.length - 1]) {
    const st = _btcStates({ t: bBear.t.slice(0, i + 1), c: bBear.c.slice(0, i + 1) })[i];
    if (!st || JSON.stringify(st) !== JSON.stringify(stBF[i])) sameB = false;
  }
  eq(sameB, true, 'btc: past states (Mayer percentile included) use only data up to that day');
  eq(stBF[at(bBear, '2018-06-01')], null, 'btc: no state before 200 weeks of prices exist');
  // Evidence + upside on a longer synthetic history (two full cycles after the 200-week window)
  const bLong = path([['2014-09-17', 450], ['2015-01-14', 200], ['2016-06-15', 650], ['2017-12-17', 19000], ['2018-12-15', 3300], ['2019-06-26', 12000],
                      ['2020-03-12', 5000], ['2021-11-08', 67000], ['2022-11-21', 16000], ['2024-03-14', 72000], ['2025-10-06', 124000], ['2026-11-30', 62000]], 0.02, 23, false);
  const rL = _btcTiming(bLong, { ticker: 'IBIT', rf: 0.055, now: NOW(bLong) });
  const scL = _btcStates(bLong).map(x => { const r = _btcScore(x, 0.055); return r ? r.score : null; });
  const tLastB = bLong.t[bLong.t.length - 1];
  eq(rL.evidence.base.n, bLong.t.filter((t, i) => scL[i] != null && t + YR <= tLastB).length, 'btc: evidence only from days whose next 12 months are fully known');
  eq(/bitcoin's own history since 2014/.test(rL.evidence.title) && /Small sample/.test(rL.evidence.note), true, 'btc: evidence says it is bitcoin\'s own history and that the sample is small');
  if (rL.upside != null) {
    const raw = Math.min(rL.evidence.fwd12Median, 0.5);
    eq(Math.abs(rL.upside - ((1 + raw) * (1 - 0.0025) - 1)) < 1e-12 && rL.upside <= 0.5, true, 'btc: upside = median of similar past readings, capped at +50%, minus the ETF fee');
  } else eq(/not enough/.test(rL.upsideBasis), true, 'btc: no upside without enough similar readings');
  // ── BITCOIN fallback when its long history is missing (old snapshot)
  const ib = path([['2024-01-11', 26.6], ['2025-10-06', 70], ['2026-11-30', 34]], 0.02, 24, true);
  const rFb = _btcTiming(null, { ticker: 'IBIT', fallback: ib, now: NOW(ib) });
  eq(rFb.model === 'generic' && rFb.modelFallback === true && rFb.score != null && /Bitcoin model unavailable/.test(rFb.reasons[0]) && /IBIT's own short history/.test(rFb.reasons[0]), true, 'btc: no bitcoin history → generic engine on the ETF\'s own prices, says so');
  const rNo = _btcTiming({ t: bBear.t.slice(-500), c: bBear.c.slice(-500) }, { ticker: 'IBIT', now: NOW(bBear) });
  eq(rNo.score === null && /only 1\.4 years of bitcoin prices/.test(rNo.reasons[0]), true, 'btc: too-short bitcoin history and no ETF prices → no score, plain reason');

  // ── non-equities rank on the same 0–100 scale as everything else
  const items = [{ id: 'G', kind: 'gold', wPct: 10, target: null, res: rA }, { id: 'B', kind: 'crypto', wPct: 5, target: null, res: rBear },
                 { id: 'S', kind: 'stock', wPct: 30, target: null, res: { score: 66, upside: 0.1 } }];
  const rkN = _pv3RadarRank(items);
  eq([rkN.ordered.map(x => x.id).join(''), rkN.best.id, rkN.untimed.map(x => x.id).sort().join('')], ['SGB', 'S', 'BG'], 'radar: gold / bitcoin have no proven timing → listed after the stocks, never the best / next pick');
}

// ── backtest / time-machine engine (own file, run in this same CI step; sets exitCode on failure) ──
await import('./backtest.test.mjs');
await import('./earnings_quality.test.mjs');
await import('./data_jobs.test.mjs');
await import('./portfolio_month.test.mjs');
await import('./gold_eval.test.mjs');
await import('./android_app.test.mjs');
await import('./ytd.test.mjs');
await import('./fair_value_data.test.mjs');
await import('./report_calendar.test.mjs');
await import('./guide_coverage.test.mjs');
await import('./text_scale.test.mjs');
await import('./new_design.test.mjs');
await import('./liked_display.test.mjs');
await import('./tasi_exact.test.mjs');
await import('./dividend_store.test.mjs');
await import('./chart_align.test.mjs');
await import('./back_button.test.mjs');
await import('./cap_change.test.mjs');
await import('./repeat_days.test.mjs');
await import('./lab_real_sectors.test.mjs');
// gold / bitcoin radar-model backtest (own file, same CI step; sets exitCode on failure)
await import('./asset_backtest.test.mjs');
// the owner's RSI Full Forecast strategy (issue #2): Pine-script parity, next-day execution, costs, grid, verdict
await import('./rsi_forecast.test.mjs');
// screener table: ⚙ Columns preference parsing + Momentum / Rank columns (own file; sets exitCode on failure)
await import('./table_cols.test.mjs');
// 💼 Portfolio / 🧪 Backtest panel tabs: stored-tab parsing, ARIA markup, every pane / deep link is a real tab
await import('./panel_tabs.test.mjs');
// server statements supplement (StockAnalysis): literal parser, per-field verification vs Yahoo, merge, due-quarter rules
await import('./statements_supplement.test.mjs');
// optional data-snapshot encryption (dormant): Node envelope ↔ the dashboard's WebCrypto decrypt, plain passthrough
await import('./data_crypto.test.mjs');
// automatic data checks on new statements (information only): checks, StockAnalysis verdicts, verdict cache, display
await import('./stmt_checks.test.mjs');
// signals feed (data/signals.json): Combined / fair-value / signal-zone parity with the dashboard, event diff, 30-day list
await import('./signals.test.mjs');
// installable app: alerts from the signals feed with the owner's own list / weights / rules
await import('./app_alerts.test.mjs');
// stock page display series: repaired closes for the chart / returns / 52W / volatility, cache, change log
await import('./display_series.test.mjs');
// live track record (data/paper.json): the forward paper portfolio's rule ≡ the lab's _btHoldPickGate, reruns, dividends, splits
await import('./paper.test.mjs');
// Market Valuation history (market days, last-close fill, 52-week rule, parity with a brute-force reference) + captions/ranges/axis
await import('./market_valuation.test.mjs');
// quarterly GDP for the Buffett indicator: IMF SDMX decoding, validation, merge/carry, 100-day lag, fallback order
await import('./gdp.test.mjs');
// live record view: TASI + dividends comparison and the stop rule set in advance
await import('./paper_view.test.mjs');
// stock / ETF daily closes merged by trading day with the previous snapshot (never lose a day; split rescale)
await import('./closes_merge.test.mjs');
// market job: quote dividend-yield guard + dividend PAYMENT dates (divPay)
await import('./dividends.test.mjs');
// automatic stock discovery: TradingView ksa + StockAnalysis lists → data/universe.json (Main Market only)
await import('./universe.test.mjs');
// SEC / banks: live-only common equity from the quote book value, confirmed by the EPS-coupon reading
await import('./common_equity.test.mjs');
// daily OHLCV history (data/ohlcv/): backfill once / top-up once a day / never shrink, job wiring, chart candles / volume /
// highs-lows from the file, device copy at most once a day, Drive cache merge, liquidity from the index's adv
await import('./ohlcv.test.mjs');
await import('./tasi_candles.test.mjs');
await import('./rates.test.mjs');
await import('./ui_state.test.mjs');
// guru checks (fund-manager strategy metrics, point-in-time): EV / EVY, shareholder yield, SUE, ROC, Graham, CAN SLIM
await import('./guru.test.mjs');
// ⚖ portfolio pack: sleeve bands (5/25, trade to the edge), new-money planner, weekly risk shares, bitcoin cap, alloc Drive merge
await import('./portfolio_alloc.test.mjs');
// guru checks VIEW (information only): stock-page 🧭 Guru tab rows, lab-result wording, screener guru screen ≡ lab-row picks, UI state
await import('./guru_view.test.mjs');
// one "Fundamentals" score lab candidate (not wired): R1 / R2 / E lists from the two production scores, ranges, today's Combined
await import('./fundamentals.test.mjs');
// ONE Fundamentals component on screen (2026-12-17): score = E at default weights / the user's ratio, tab, card, column, slider
await import('./fundamentals_view.test.mjs');

// ════════ Data job: one-time daily backfill (Yahoo coarsens range=max to monthly bars) ════════
{
  const DAYs = 86400, mkS = (ts, cl) => ({ chart: { result: [{ timestamp: ts, indicators: { quote: [{ close: cl }] } }] } });
  const now = Math.floor(Date.UTC(2026, 11, 2) / 1000);
  const recent = { timestamps: [], closes: [] };
  for (let t = now - 10 * 365 * DAYs; t <= now; t += DAYs) { recent.timestamps.push(t); recent.closes.push(1000 + (t % 97)); }
  const urls = [];
  const mock = async url => {
    urls.push(url);
    const p1 = +url.match(/period1=(\d+)/)[1], p2 = +url.match(/period2=(\d+)/)[1];
    const ts = [], cl = []; for (let t = p1; t < p2; t += DAYs) { ts.push(t); cl.push(500 + (t % 89)); }
    return mkS(ts, cl);
  };
  const target = Math.floor(Date.UTC(2000, 8, 1) / 1000);
  const bf = await withBackfill(recent, 'GC=F', 'gold', target, 30, mock);
  eq(bf.timestamps[0] <= target + 2 * DAYs && bf.timestamps[bf.timestamps.length - 1] === recent.timestamps[recent.timestamps.length - 1], true, 'backfill: gold history extended daily back to Sep 2000, recent data kept');
  eq(urls.every(u => /period1=\d+&period2=\d+&interval=1d/.test(u)) && urls.length <= 4, true, `backfill: explicit ≤5-year daily windows (${urls.length} requests)`);
  eq(isDailyHistory(bf), true, 'backfill: merged history is daily');
  const again = []; const bf2 = await withBackfill(bf, 'GC=F', 'gold', target, 30, async u => { again.push(u); return null; });
  eq([again.length, bf2 === bf], [0, true], 'backfill: once history reaches the target nothing is requested again');
  const monthly = async url => { const p1 = +url.match(/period1=(\d+)/)[1], p2 = +url.match(/period2=(\d+)/)[1]; const ts = [], cl = []; for (let t = p1; t < p2; t += 30 * DAYs) { ts.push(t); cl.push(1); } return mkS(ts, cl); };
  const bf3 = await withBackfill(recent, 'GC=F', 'gold', target, 30, monthly);
  eq(bf3, recent, 'backfill: a coarse (monthly) reply is rejected — history unchanged');
  const bf4 = await withBackfill(recent, 'GC=F', 'gold', target, 30, async () => { throw new Error('HTTP 429'); });
  eq(bf4, recent, 'backfill: a failing request leaves the history unchanged (never fatal)');
}

// ════════ Radar: monthly buying vs buying at signals (owner Q 2026-12-02) ════════
{
  const src = html; const i0 = src.indexOf('function _pv3DcaCompare('); let dd = 0, j = src.indexOf('{', i0);
  for (; j < src.length; j++) { if (src[j] === '{') dd++; if (src[j] === '}' && !--dd) break; }
  const f = new Function(src.slice(i0, j + 1) + '; return _pv3DcaCompare;')();
  const price = [], score = [];
  for (let k = 0; k < 36; k++) { price.push(k < 18 ? 100 - k * 2 : 64 + (k - 18) * 4); score.push(k >= 12 && k < 18 ? 80 : 30); }
  price.push(140);
  const r = f({ price, score });
  eq(r.months, 36, 'DCA compare: one buy per month');
  eq(Math.abs(r.dca.mult - (36 ? price.slice(0, 36).reduce((s, p) => s + 140 / p, 0) / 36 : 0)) < 1e-9, true, 'monthly buying = average of final/price over the months');
  const always = f({ price, score: score.map(() => 70) });
  eq(Math.abs(always.signal.mult - always.dca.mult) < 1e-12, true, 'score always ≥ 60 → buying at signals = monthly buying');
  eq(f({ price, score: score.map(() => 30) }).signal.mult, 1, 'score never ≥ 60 → all money stays in cash (1.0× the money in)');
  eq(f({ price: [1, 2], score: [50] }), null, 'too short a series → null');
}

// ── result ──
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
