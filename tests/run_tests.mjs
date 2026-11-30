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
}
// Scoring helpers depend on the _DE_TOLERANCE / _CYCLICAL_SCORE consts and on
// sectorMedianPE (a mutable global) — eval those before the functions that use them.
for (const re of [/const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/]) {
  const m = html.match(re); if (m) vm.runInContext(m[0], ctx);
}
vm.runInContext('let sectorMedianPE = {};', ctx);
// _computeOverallScore depends on the _clamp01 helper (a const arrow) — eval it first.
{ const m = html.match(/const _clamp01 = [^;]+;/); if (m) vm.runInContext(m[0], ctx); }
// Market statement timelines depend on the availability-lag / staleness consts.
for (const m of html.matchAll(/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm)) vm.runInContext(m[0], ctx);
for (const fn of ['_num', '_isQuarterlySeq', 'deriveMetricsFromStatements', 'scorePEG', 'gdpAt', 'applyGdpFromSnapshot', '_cycleMetrics', 'scoreFundamental', 'scoreBuffett', '_mktScorePart', '_computeOverallScore', '_computeTrendScore', '_pctileVerdict', '_asof', '_stmtTimeline']) {
  vm.runInContext(extractFunction(fn), ctx);
}
vm.runInContext('let SAUDI_GDP_SAR = gdpAt(Date.now());', ctx);
// `const` declarations aren't exposed on the context object — re-export the table by
// reference so tests can read its (mutating) values.
vm.runInContext('globalThis.__GDP = SAUDI_GDP_BY_YEAR;', ctx);
const { _num, deriveMetricsFromStatements, scorePEG, gdpAt, applyGdpFromSnapshot, __GDP,
        _cycleMetrics, scoreFundamental, scoreBuffett, _computeOverallScore, _computeTrendScore, _pctileVerdict,
        _asof, _stmtTimeline } = ctx;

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
eq(scorePEG(null, 0.15).peg, null, 'missing P/E → PEG null');
eq(scorePEG(15, null).score, 50, 'missing growth → neutral score 50');
{
  const r = scorePEG(10, 0.25);
  eq(r.peg, 0.4, 'PEG below 0.5');
  eq(r.score, 75, 'PEG < 0.5 → exceptional band (+25)');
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

// ── result ──
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
