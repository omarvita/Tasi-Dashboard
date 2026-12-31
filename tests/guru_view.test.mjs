#!/usr/bin/env node
// Tests for the GURU CHECKS VIEW (TASI_Dashboard.html, owner 2026-12-16) — the stock page's 🧭 Guru tab and the screener's
// "Guru screen". INFORMATION ONLY: nothing here may change a score, a rank or the card. The REAL page functions run in an
// isolated vm (same sandbox as tests/guru.test.mjs):
//   • the guru orders ≡ the guru lab rows' own picks (the lab block of _btLabRun evaluated as written) on random universes,
//   • screen selection (top N, Graham ≥ 5, CAN SLIM all checks), market scope (TASI Main / Nomu / All), delisted left out,
//   • tab rows from fixture stocks: pass / fail / partly / n/a incl. a bank and a REIT ("n/a — financial"), a loss-maker,
//     a stock without statements and a Nomu stock ranked against the Main Market,
//   • the TASI-test wording from backtest results (missing results → "backtest not loaded", never a number), the real
//     data/backtest.json, the headline "both halves" test,
//   • UI state (old state without the field → no guru screen), the Filters count, the markup / tab registration,
//   • read-only: rendering the tab leaves the stock objects (and their Combined scores) unchanged.
// Run: node tests/guru_view.test.mjs — also imported by tests/run_tests.mjs.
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
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const ctx = vm.createContext({ console, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, Promise, isFinite, isNaN, parseFloat, parseInt });
vm.runInContext(`
  var GD_TOKEN = null, GD_DCF_TTL = 0, GD_STMT_TTL = 0;
  var localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  var requestAnimationFrame = f => 0;
  var window = {};
  var allData = [];
  var tasiIndex = { closes: [], timestamps: [] };
  let _gdCache = {}; let _corpEv = {}; let _corpEvLive = {}; let _corpEvVer = 0; let _corpEvAsOf = 0;
  let sectorMedianPE = {}; let sectorMedianNormPE = {}; let _btRunning = false;
  let SCORE_WEIGHTS = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 };
  const STMT_ANNUAL_MAX = 20, STMT_QTR_MAX = 60;
  function gdSetStatement() {} function gdGetStatement() { return null; } function tdCacheSet() {} function tdCacheGet() { return null; }
  function _divsFor() { return []; }
`, ctx);
for (const re of [/const _ROE_THRESH_BF = \{[^\n]*\};/, /const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/]) { const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx); }
for (const m of html.matchAll(/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm)) vm.runInContext(m[0], ctx);
for (const m of html.matchAll(/^const _(?:BT|OPP)_[A-Z0-9_]+ = [^\n]+;$/gm)) vm.runInContext(m[0], ctx);
for (const re of [/^const _btCleanMemo = new WeakMap\(\);$/m, /^const WEIGHT_KEYS += [^\n]+;$/m, /^const WEIGHT_LABELS = [^\n]+;$/m, /^const _DEFAULT_SCORE_WEIGHTS = [^\n]+;$/m,
                  /^const _CLASSIC_SCORE_WEIGHTS = [^\n]+;$/m, /^const _MOM_MIN_N = [^\n]+;$/m, /^let _momLive = [^\n]+;$/m, /^let _momRescoreT = [^\n]+;$/m,
                  /^const _stmtMetricsMemo = new WeakMap\(\);$/m, /^const _BOOK_POINTS = [^\n]+;$/m, /^const _BOOK_STEP_TXT = \{[\s\S]*?\n\};$/m, /^const _AT1_RATE = [^\n]+;$/m,
                  /^let _rfOverride = null;$/m, /^const _betaCache = new Map\(\);$/m, /^const DCF_VER = \d+;$/m, /^const _CLOUD_T = [^\n]+;$/m,
                  /^const _GURU_FIN = [^\n]+;$/m, /^const _guruNum = [^\n]+;$/m, /^const _guruShMemo = new WeakMap\(\);$/m, /^const _GURU_KEYS = [^\n]+;$/m,
                  /^const _GURU_TOP = [^\n]+;$/m, /^const _GURU_SCREENS = \[[\s\S]*?\n\];$/m, /^const _GURU_SCREEN_KEYS = [^\n]+;$/m, /^const _guruUniMemo = new Map\(\);$/m, /^const _GURU_MON = [^\n]+;$/m]) {
  const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx);
}
const FNS = ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowNonCommonEq', '_commonDeductionTTM', '_quoteCommonEq', '_rowMinority', '_newestBS', '_semiStyle', '_ttmCommonNI', 'deriveMetricsFromStatements',
  '_hasStmtData', '_stmtMetricsFor', '_dyFromEvents', '_dyEventsFor', '_syncStmtMetrics', '_quoteCap', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_isSemiAnnualRows', '_ttmSum', '_cagrRows',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_bookYears', '_buffettBook', '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'scorePEG', 'scorePEGFor', 'scoreTechnicalWithSteps', '_totalReturnCloses', '_shareFactorTimeline', '_shareFactorAt',
  'applyDerivedMetrics', 'recomputeAllScores', 'normalizeScoreWeights', 'calcCombined', '_combinedWith', 'dcfUpsideToScore', '_median', '_sectorMedians',
  'getSig', '_dcfProject', 'getWaccRf', 'getWaccErp', '_betaCloses', '_betaVsTasi', 'buildDCF', '_dcfRescore',
  '_btMs', '_btIdxAt', '_btTradable', '_btFilterStmts', '_btHasEarnings', '_btCleanCloses', '_btTRSeries', '_btFixSplitDivs', '_btCleanFor', '_btStockAt', '_btFairValue',
  '_btPctRanks', '_mom12_1', '_basisSteps', '_oneBasis', '_oppSeries', '_momRawFor', '_momPctScores', '_momUniverseLive', '_momScheduleRescore', '_momScoreOf', '_parseScoreWeights',
  '_guruIsFin', '_guruPct', '_guruMetrics', '_guruTTM', '_guruShares', '_guruF', '_guruYearAgo', '_guruEV', '_guruShareChange', '_guruShy', '_guruEps', '_guruSUE', '_guruROC',
  '_guruVol12', '_guruRet6', '_guruRS12', '_guruFromHigh', '_guruVC2Parts', '_guruGraham', '_guruCanslim', '_guruFactors',
  // lab-row picks (the parity reference) and the view
  '_combinedOrder', '_btGv', '_btGuruOrder', '_btGuruHold', '_btHoldPickGate', '_btTVPick', '_trend200Of', '_btTasiAbove200At', 'escapeHTML', '_jsArg',
  '_guruRow', '_guruSortRows', '_guruOrders', '_guruScreenPass', '_guruUniverseOf', '_guruUniverse', '_guruScreenSet', '_guruLabRes', '_guruMon', '_guruLabTxt',
  '_guruTasiUp', '_guruEpsYoY', '_guruPeriodTxt', '_guruView', '_guruBothHalves', '_guruTabHTML'];
vm.runInContext('var _btLagAddMs = 0;', ctx);
for (const fn of FNS) vm.runInContext(extractFunction(fn), ctx);
const G = n => vm.runInContext(n, ctx);

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const good = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-9
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (good) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const ok = (c, label) => eq(!!c, true, label);

// ════════ 1) The guru orders ≡ the guru lab rows' own picks (the lab block of _btLabRun, evaluated as written) ════════
{
  const a = html.indexOf('  const gv = _btGv, nonFin = r => gv(r, \'fin\') === 0;'), b = html.indexOf('  const GURU_WHY = ');
  ok(a > 0 && b > a, 'the lab\'s guru pick block is found in _btLabRun');
  vm.runInContext(`function __labPicks(X) { const recs = [], P = 0, isNomuK = () => false;\n${html.slice(a, b)}\nreturn { acqPick, magicPick, shyPick, consPick, grahamPick, canslimPick, tvPick }; }`, ctx);
  const picks = G('__labPicks')({ tasiUp: () => true });
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const maybe = (v, p) => rnd() < p ? null : v;
  let allSame = 0, cases = 0;
  for (let rep = 0; rep < 40; rep++) {
    const n = 20 + Math.floor(rnd() * 120), rows = [];
    for (let i = 0; i < n; i++) {
      const g = { fin: rnd() < 0.2 ? 1 : 0, evy: maybe((rnd() - 0.2) * 0.3, 0.2), roc: maybe((rnd() - 0.1) * 0.5, 0.25), shy: maybe((rnd() - 0.3) * 0.12, 0.2), npy: maybe((rnd() - 0.3) * 0.1, 0.25),
        vol: maybe(0.1 + rnd() * 0.5, 0.1), ret6: maybe((rnd() - 0.4) * 0.6, 0.1), rs12: maybe((rnd() - 0.4) * 0.8, 0.1),
        ey: maybe(rnd() * 0.15, 0.2), bp: maybe(rnd() * 2, 0.2), sp: maybe(rnd() * 3, 0.2), ebitdaEv: maybe(rnd() * 0.2, 0.3), ocfp: maybe(rnd() * 0.15, 0.3),
        grN: Math.floor(rnd() * 8), pePb: maybe(5 + rnd() * 40, 0.3), cs: maybe(rnd() < 0.15 ? 1 : 0, 0.3) };
      if (rep % 5 === 0 && i % 7 === 0) g.evy = 0.05;   // ties keep the live-rank order
      rows.push({ k: `${1000 + i}.SR`, c: Math.round(30 + rnd() * 60), f: { mom12_1: maybe((rnd() - 0.3) * 0.8, 0.15) }, g });
    }
    const R = G('_guruSortRows')(rows), O = G('_guruOrders')(R), rec = { ranked: R }, keys = m => [...m.keys()];
    const pairs = [['acq', picks.acqPick], ['magic', picks.magicPick], ['shy', picks.shyPick], ['cons', picks.consPick], ['graham', picks.grahamPick], ['canslim', picks.canslimPick], ['tv', picks.tvPick(null)]];
    for (const [key, pick] of pairs) { cases++; if (JSON.stringify(O[key].slice(0, 10)) === JSON.stringify(keys(pick(rec, new Map())))) allSame++; else console.error(`  order ${key} differs from the lab pick (rep ${rep})`); }
  }
  eq([allSame, cases], [280, 280], 'the first 10 of every guru order = what the guru lab row buys with nothing held (40 random universes × 7 rules, ties and missing figures included)');
  const R = G('_guruSortRows')([{ k: 'B.SR', c: 50, g: {} }, { k: 'A.SR', c: null, g: {} }, { k: 'C.SR', c: 70, g: {} }, { k: 'D.SR', c: 50, g: {} }]);
  eq(R.map(r => r.k), ['C.SR', 'B.SR', 'D.SR', 'A.SR'], 'universe order = Combined desc, ties by ticker (the live rank), stocks without a score last');
}

// ════════ 2) Screen selection ════════
{
  const O = { acq: ['a', 'b', 'c', 'd'], magic: ['b', 'a'], tv: ['c'], shy: ['d', 'c', 'b'], cons: [], graham: ['x'], grahamPass: ['x', 'y'], canslim: ['z', 'a'] };
  const S = (k, t) => [...G('_guruScreenPass')(O, k, t)];
  eq([S('acq', 2), S('magic', 2), S('tv', 2), S('shy', 2), S('cons', 2)], [['a', 'b'], ['b', 'a'], ['c'], ['d', 'c'], []], 'ranked screens keep the first N of the rule\'s order');
  eq([S('graham', 2), S('canslim', 1)], [['x', 'y'], ['z', 'a']], 'Graham = every stock with ≥ 5 checks; CAN SLIM = every stock passing all four checks (no top-N cut)');
  eq(S('acq'), ['a', 'b', 'c', 'd'], 'default N = _GURU_TOP (30)');
  eq([G('_GURU_TOP'), G('_GURU_SCREENS').map(s => s.k)], [30, ['acq', 'magic', 'tv', 'shy', 'graham', 'canslim', 'cons']], 'seven screens, top 30');
  eq([...G('_guruScreenPass')(null, 'acq')], [], 'no universe → nothing passes');
}

// ════════ Fixture stocks (live objects: statements, two years of daily closes) ════════
const DAY = 864e5;
const days = []; for (let t = Date.parse('2024-06-02T07:00:00Z'); t <= Date.parse('2026-12-10T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
const QE = ['2023-12-31', '2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
function mk(tk, sector, o) {
  const n = days.length, closes = days.map((_, i) => o.px0 * (1 + o.drift * i / n) * (1 + 0.012 * Math.sin(i / 6 + (o.ph || 0))));
  const price = closes[n - 1], sh = 100e6, cap = price * sh;
  const A = { is: [], bs: [], cf: [] }, Q = { is: [], bs: [], cf: [] };
  [2021, 2022, 2023, 2024, 2025].forEach((y, i) => {
    const ni = o.ni[i], op = o.op ? o.op[i] : ni * 1.3;
    A.is.unshift({ fiscal_date: `${y}-12-31`, revenue: o.rev * (1 + 0.05 * i), net_income: ni, operating_income: op, ebitda: op * 1.4 });
    A.bs.unshift({ fiscal_date: `${y}-12-31`, total_assets: o.ta, current_assets: o.ca, current_liabilities: o.cl, long_term_debt: o.ltd, short_term_debt: o.std, cash_and_equivalents: o.cash, total_equity: o.eq, ordinary_shares_number: sh });
    A.cf.unshift({ fiscal_date: `${y}-12-31`, operating_activities: o.ocf, dividends_paid: o.div ? -o.div : null, capital_expenditure: -o.ocf * 0.3 });
  });
  QE.forEach((e, i) => {
    const qni = o.qni ? o.qni[i] : o.ni[4] / 4 * (1 + 0.02 * i), qop = qni * (o.op ? o.op[4] / o.ni[4] : 1.3);
    Q.is.unshift({ fiscal_date: e, revenue: o.rev / 4, net_income: qni, operating_income: qop, ebitda: qop * 1.4 });
    Q.bs.unshift({ fiscal_date: e, total_assets: o.ta, current_assets: o.ca, current_liabilities: o.cl, long_term_debt: o.ltd, short_term_debt: o.std, cash_and_equivalents: o.cash, total_equity: o.eq, ordinary_shares_number: sh });
    Q.cf.unshift({ fiscal_date: e, operating_activities: o.ocf / 4, dividends_paid: o.div ? -o.div / 4 : null });
  });
  const ttmNI = o.ni[4];
  return { ticker: tk, name: tk, sector, isNomu: !!o.nomu, isReit: sector === 'REITs', closes, timestamps: days, price, mktCap: cap, dy: o.dy, pb: o.eq > 0 ? cap / o.eq : null, pe: ttmNI > 0 ? cap / ttmNI : null,
    combined: o.c, buffett: 55, pegScore: 61, peg: 1.2, rawTwelveData: o.noStmt ? null : { annual: A, quarterly: Q } };
}
const base = { rev: 2e9, ta: 5e9, ca: 2e9, cl: 0.8e9, ltd: 0.3e9, std: 0.1e9, cash: 0.4e9, eq: 3e9, ocf: 0.5e9, div: 0.15e9, dy: 0.05, drift: 0.2, px0: 40 };
const S = {
  CHEAP: mk('1001.SR', 'Industrial', { ...base, ni: [300e6, 320e6, 340e6, 360e6, 390e6], c: 80, px0: 30 }),
  MID: mk('1002.SR', 'Consumer', { ...base, ni: [200e6, 210e6, 220e6, 230e6, 240e6], c: 70, px0: 60 }),
  DEAR: mk('1003.SR', 'Healthcare', { ...base, ni: [100e6, 105e6, 110e6, 115e6, 120e6], c: 60, px0: 150, dy: 0.01 }),
  LOSS: mk('1004.SR', 'Consumer', { ...base, ni: [50e6, 20e6, -40e6, -60e6, -80e6], op: [70e6, 30e6, -50e6, -70e6, -90e6], c: 40, px0: 20, drift: -0.3, div: 0, dy: 0 }),
  BANK: mk('1120.SR', 'Banking', { ...base, ni: [900e6, 950e6, 1e9, 1.05e9, 1.1e9], c: 65, px0: 70 }),
  REIT: mk('4330.SR', 'REITs', { ...base, ni: [80e6, 82e6, 84e6, 86e6, 88e6], c: 50, px0: 9 }),
  BARE: mk('1005.SR', 'Industrial', { ...base, ni: [1, 1, 1, 1, 1], c: null, noStmt: true }),
  NOMU: mk('9601.SR', 'Industrial', { ...base, ni: [150e6, 160e6, 170e6, 180e6, 200e6], c: 72, px0: 25, nomu: true }),
  GONE: Object.assign(mk('1006.SR', 'Industrial', { ...base, ni: [400e6, 410e6, 420e6, 430e6, 440e6], c: 90, px0: 10 }), { _delisted: true }),
};
const main = [S.CHEAP, S.MID, S.DEAR, S.LOSS, S.BANK, S.REIT, S.BARE, S.GONE];
const snap = JSON.stringify(Object.values(S));
const R0 = JSON.parse(readFileSync(join(ROOT, 'data', 'backtest.json'), 'utf8'));
const view = (d, R, mkt, top) => G('_guruView')(d, G('_guruUniverseOf')(d.isNomu ? main.concat([d]) : main), R, mkt || { tasiUp: true }, { top: top || 2 });
const sec = (V, id) => V.sections.find(s => s.id === id);
const line = (s, re) => s.lines.find(l => re.test(l.label));

// ════════ 3) Universe: delisted left out, market scope, memo ════════
{
  const U = G('_guruUniverseOf')(main);
  eq(U.n, 7, 'a delisted / suspended stock is not in the universe');
  vm.runInContext(`allData = ${'[]'};`, ctx);
  ctx.__S = Object.values(S); vm.runInContext('allData = __S;', ctx);
  const tk = U2 => U2.rows.map(r => r.k).sort();
  eq(tk(G('_guruUniverse')('TASI')), ['1001.SR', '1002.SR', '1003.SR', '1004.SR', '1005.SR', '1120.SR', '4330.SR'], 'screener scope TASI Main = Main-Market stocks only (Nomu and delisted out)');
  eq(tk(G('_guruUniverse')('NOMU')), ['9601.SR'], 'scope NOMU = the Nomu stocks');
  eq(G('_guruUniverse')('All').n, 8, 'scope All = every listed stock');
  eq(G('_guruUniverse')('TASI', S.NOMU).rows.some(r => r.k === '9601.SR'), true, 'the stock page adds a Nomu stock to the Main-Market universe it is ranked against');
  ok(G('_guruUniverse')('TASI') === G('_guruUniverse')('TASI'), 'unchanged data → the memoized universe is reused');
  eq(G('_guruScreenSet')('bogus', 'TASI'), null, 'an unknown screen key filters nothing (null)');
  const acqSet = [...G('_guruScreenSet')('acq', 'TASI')];
  eq(acqSet, G('_guruUniverse')('TASI').O.acq.slice(0, 30), 'screen = the first 30 of the rule\'s order within the market shown');
  ok(!acqSet.includes('1120.SR') && !acqSet.includes('4330.SR'), 'the Acquirer\'s screen never lists a bank or a REIT');
}

// ════════ 4) Tab rows from fixture stocks ════════
{
  const V = view(S.CHEAP, null);
  eq(V.sections.map(s => s.id), ['acq', 'magic', 'tv', 'shy', 'graham', 'canslim', 'zweig', 'cons', 'inscore'], 'nine boxes in order: Carlisle, Greenblatt, O\'Shaughnessy, Faber, Graham, O\'Neil, Zweig, Robeco, already in the dashboard');
  eq(sec(V, 'acq').verdict, { state: 'pass', text: 'cheapest 2 · #1' }, 'cheapest industrial → Acquirer\'s Multiple passes (#1, top 2 in this test universe)');
  const am = line(sec(V, 'acq'), /Acquirer's Multiple/);
  const E = G('_guruEV')(S.CHEAP);
  eq([am.state, am.val], ['info', `${(E.ev / E.opTTM).toFixed(1)}×`], 'the multiple = EV ÷ 12-month operating income');
  eq(line(sec(V, 'acq'), /Rank/).val, '#1 of 4', 'ranked among the 4 non-financials with figures (bank, REIT, stock without statements left out)');
  eq(sec(view(S.DEAR, null), 'acq').verdict.state, 'fail', 'the most expensive profitable non-financial (#3 of 4) fails a top-2 cut');
  const L = view(S.LOSS, null), lam = line(sec(L, 'acq'), /Acquirer's Multiple/);
  eq([lam.state, /operating loss/.test(lam.val)], ['fail', true], 'loss-maker: no multiple, the line fails ("operating loss")');
  eq(sec(L, 'acq').verdict, { state: 'fail', text: '#4 of 4' }, 'loss-maker ranks last on operating income ÷ EV');
  for (const [nm, d] of [['bank', S.BANK], ['REIT', S.REIT]]) {
    const B = view(d, null);
    eq([sec(B, 'acq').verdict, sec(B, 'magic').verdict], [{ state: 'na', text: 'n/a — financial' }, { state: 'na', text: 'n/a — financial' }], `${nm}: Acquirer's Multiple and Magic Formula → "n/a — financial"`);
    ok(sec(B, 'acq').lines.length === 1 && sec(B, 'acq').lines[0].state === 'na' && /Banks, insurers, REITs/.test(sec(B, 'acq').lines[0].sub), `${nm}: one n/a line that says why`);
    ok(['pass', 'fail', 'part', 'na'].includes(sec(B, 'shy').verdict.state) && sec(B, 'graham').lines.length === 8, `${nm}: the all-sector rules (shareholder yield, Graham) still run`);
  }
  // Magic Formula: return on capital approximated
  const mg = sec(V, 'magic'), roc = line(mg, /Return on capital/);
  eq([roc.state, /total assets − current assets/.test(roc.sub), /PP&E/.test(mg.note)], ['info', true, true], 'Magic Formula: return on capital line + the note that PP&E is approximated');
  // Trending Value: the six ratios with values
  const tv = sec(V, 'tv');
  eq(tv.lines.slice(0, 6).map(l => l.label), ['Earnings yield (net income ÷ market cap)', 'Book value ÷ price', 'Sales ÷ price', 'EBITDA ÷ EV', 'Operating cash flow ÷ price', 'Shareholder yield'], 'Trending Value lists the six Value Composite ratios');
  ok(tv.lines.slice(0, 6).every(l => l.state === 'info' && l.val && l.val !== 'n/a'), 'all six ratios have values for a full-data stock');
  ok(['pass', 'fail', 'na'].includes(line(tv, /cheapest 30 %/).state), 'cheapest-30 % line is a yes / no');
  // Faber: dividend yield, net share change, debt paydown, total
  const sy = sec(V, 'shy');
  eq(sy.lines.slice(0, 4).map(l => l.label), ['Dividend yield (12 months)', 'Net share change (12 months)', 'Debt paid down (12 months, ÷ market cap)', 'Shareholder yield'], 'shareholder yield: the four parts');
  eq(line(sy, /Net share change/).val, '0.0 %', 'no new shares → 0.0 %');
  // Graham: 7 checks + Graham Number, 5-year note
  const gr = sec(V, 'graham');
  eq(gr.lines.map(l => l.label), ['Profit every year', 'Dividend every year', 'EPS growth ≥ ⅓ (pro-rata)', 'P/E (3-yr avg EPS) ≤ 15', 'P/E × P/B ≤ 22.5', 'Current ratio ≥ 2', 'LT debt ≤ net current assets', 'Graham Number vs price'], 'Graham: seven checks + Graham Number');
  ok(/SHORTENED to 5 years/.test(gr.note) && /10 years/.test(gr.note), 'Graham note says it is shortened from 10/20 years');
  const Gc = G('_guruGraham')(S.CHEAP);
  eq(gr.verdict, { state: Gc.count >= 5 ? 'pass' : 'fail', text: `${Gc.count} of 7 checks${Gc.avail < 7 ? ` (${Gc.avail} assessable)` : ''}` }, 'Graham verdict = ≥ 5 of 7 checks');
  const gn = line(gr, /Graham Number/), gnv = S.CHEAP.price * Math.sqrt(22.5 / (S.CHEAP.pe * S.CHEAP.pb));
  eq([gn.state, gn.val], [S.CHEAP.price <= gnv ? 'pass' : 'fail', `SAR ${gnv.toFixed(2)} vs price ${S.CHEAP.price.toFixed(2)}`], 'Graham Number = √(22.5 × EPS × book per share) vs the price');
  eq(line(view(S.LOSS, null).sections[4], /Graham Number/).state, 'na', 'loss-maker → no Graham Number (n/a)');
  // CAN SLIM + market test; partly when TASI is below its 200-day average
  const cs = sec(V, 'canslim');
  eq(cs.lines.slice(0, 5).map(l => l.label), ['Quarter EPS ≥ +20% y/y', 'Annual EPS up 3 years', 'Shares not up > 5% (12 m)', 'Within 15% of 52-week high', 'Market in an uptrend (TASI above its 200-day average)'], 'CAN SLIM: four stock checks + the market test');
  eq(line(cs, /Market in an uptrend/).state, 'pass', 'TASI above its 200-day average → market check passes');
  const fake = { checks: [], count: 4, avail: 4, pass: true };
  const C0 = G('_guruCanslim'); ctx.__realCS = C0; vm.runInContext('_guruCanslim = () => ({ checks: [], count: 4, avail: 4, pass: true, rs12: 0.2, fromHigh: -0.02 });', ctx);
  eq([sec(view(S.CHEAP, null, { tasiUp: true }), 'canslim').verdict, sec(view(S.CHEAP, null, { tasiUp: false }), 'canslim').verdict, sec(view(S.CHEAP, null, { tasiUp: null }), 'canslim').verdict],
    [{ state: 'pass', text: 'all 4 checks' }, { state: 'part', text: 'all 4 checks — market down, wait' }, { state: 'pass', text: 'all 4 checks' }], 'all four stock checks: passes; with TASI below its 200-day average only "partly" (O\'Neil would wait)');
  eq(line(sec(view(S.CHEAP, null, { tasiUp: false }), 'canslim'), /Market/).state, 'fail', 'market below its 200-day average → the market line fails');
  vm.runInContext('_guruCanslim = __realCS;', ctx); void fake;
  // Zweig: SUE + EPS up / accelerating (growing quarters)
  const zw = sec(V, 'zweig');
  const U2 = G('_guruSUE')(S.CHEAP);
  eq(line(zw, /SUE/).state, U2.sue >= 1 ? 'pass' : U2.sue <= -1 ? 'fail' : 'part', 'SUE line: ≥ +1 σ passes, ≤ −1 σ fails, in between partly');
  ok(/σ vs its usual year-on-year change/.test(line(zw, /SUE/).val), 'SUE worded "+x σ vs its usual year-on-year change"');
  eq(line(zw, /EPS up/).state, 'pass', 'rising quarters → EPS up vs a year earlier');
  ok(zw.labTxt && /stand-alone factor/.test(zw.labTxt.text) && /worse in both halves/.test(zw.labTxt.text) && /information only/.test(zw.labTxt.text), 'Zweig heading: SUE predicted on its own, but made the card worse → information only');
  eq(line(sec(view(S.LOSS, null), 'zweig'), /EPS up/).state, 'fail', 'falling quarters → EPS not up');
  // Conservative Formula
  const co = sec(V, 'cons');
  eq(co.lines.slice(0, 4).map(l => l.label), ['12-month volatility', 'In the lower-volatility half?', '12-1 momentum (12 months to 1 month ago)', 'Net payout yield (dividends − new shares)'], 'Conservative Formula: volatility half, momentum, payout');
  // Already in the dashboard
  const ins = sec(V, 'inscore');
  eq(ins.lines.map(l => l.link && l.link.tab), ['buffett', 'piotroski', 'breakdown'], 'links to the quality checklist (buffett → Fundamentals tab), Piotroski (Fundamentals tab) and PEG (Score Breakdown) — no duplication');
  ok(/Buffett part 55\/100/.test(ins.lines[0].val) && /Fundamentals score/.test(ins.lines[0].sub) && /Fundamentals score/.test(ins.lines[1].sub), 'the Buffett line names it as a part of the Fundamentals score');
  eq(line(sec(view(S.BANK, null), 'inscore'), /Piotroski/).val, 'n/a — banks / insurers', 'bank → Piotroski n/a');
  // no statements → n/a almost everywhere
  const Nb = view(S.BARE, null);
  eq(['acq', 'magic', 'shy', 'graham', 'zweig'].map(id => sec(Nb, id).verdict.state), ['na', 'na', 'na', 'na', 'na'], 'a stock without statements → n/a (never a guess)');
  eq(Nb.screens, { passed: 0, assessable: Nb.screens.assessable, total: 7 }, 'screens summary counts 7 guru screens');
  // Nomu stock ranked against the Main Market
  const Vn = view(S.NOMU, null);
  ok(Vn.nomu && /plus this Nomu stock/.test(line(sec(Vn, 'acq'), /Rank/).sub), 'a Nomu stock is ranked against the Main Market (+ itself) and the line says so');
  // screens summary
  eq(V.screens.total, 7, 'seven screens');
  eq(V.screens.passed, V.sections.filter(s => ['acq', 'magic', 'tv', 'shy', 'graham', 'canslim', 'cons'].includes(s.id) && s.verdict.state === 'pass').length, 'passed = guru screens whose verdict passes');
  // minus signs
  ok(V.sections.every(s => s.lines.every(l => !/(^|[\s(])-\d/.test(l.val))), 'negative numbers use the minus sign (−), not a hyphen');
}

// ════════ 5) TASI test wording from the backtest results ════════
{
  const R = { lab: { dates: ['2022-03-31', '2024-06-30', '2026-12-16'], h1Range: ['2022-03-31', '2024-06-30'], h2Range: ['2024-06-30', '2026-12-16'], variants: [
    { id: 'guruAcq', group: 'guru', main: true, cagr: 0.0746, h1: { cagr: 0.1987 }, h2: { cagr: -0.0277 }, maxDD: 0.1952, from: '2022-11-30', cagrFrom: 0.0874 },
    { id: 'guruTV', group: 'guru', main: true, cagr: 0.1408, h1: { cagr: 0.301 }, h2: { cagr: 0.0116 }, maxDD: 0.2739, from: '2022-03-31', cagrFrom: 0.1408 },
    { id: 'guruCons', group: 'guru', main: true, cagr: 0.15, h1: { cagr: 0.25 }, h2: { cagr: 0.06 }, maxDD: 0.12, from: '2022-03-31' },
    { id: 'hold65t200Main', cagr: 0.1241, h1: { cagr: 0.2137 }, h2: { cagr: 0.0479 }, maxDD: 0.2123 }] } };
  eq(G('_guruLabTxt')('guruAcq', R).text, 'Tested on TASI Mar 2022 – Dec 2026: 7.5 %/yr (19.9 / −2.8), worst fall 19.5 % (figures from Nov 2022, cash before) — your Strategy card 12.4 %/yr (21.4 / 4.8). Not adopted.',
    'lab line: CAGR (1st / 2nd half), worst fall, start of its figures, vs the card\'s Main row, "Not adopted"');
  eq(G('_guruLabTxt')('guruAcq', R).more, 'How it was tested: Main Market only, 10 stocks of 1/10 each, checked every month-end, kept while in the rule\'s top 25, after 0.155 % costs per trade and with dividends — the 🧪 Backtest Lab row "guruAcq". Its figures exist only from Nov 2022; it waited in cash before — 8.7 %/yr from then. Your Strategy card\'s worst fall: 21.2 %.',
    'the box explains how the row was tested, the CAGR from its first month and the card\'s worst fall');
  eq(G('_guruLabTxt')('guruTV', R).text, 'Tested on TASI Mar 2022 – Dec 2026: 14.1 %/yr (30.1 / 1.2), worst fall 27.4 % — your Strategy card 12.4 %/yr (21.4 / 4.8). Higher overall, but weaker in the 2nd half and a deeper worst fall (27.4 % vs 21.2 %). Not adopted.',
    'a row above the card overall says honestly where it was worse');
  eq(G('_guruLabTxt')('guruZero', { lab: { dates: ['2022-03-31', '2026-12-16'], variants: [{ id: 'guruZero', cagr: -0.0001, h1: { cagr: 0.0051 }, h2: { cagr: -0.0049 }, maxDD: 0.12 }] } }).text.slice(0, 50), 'Tested on TASI Mar 2022 – Dec 2026: 0.0 %/yr (0.5 ', 'a value that rounds to zero is shown as 0.0, not −0.0');
  ok(/Higher in this test, but one test on about 5 years is not proof\. Not adopted\.$/.test(G('_guruLabTxt')('guruCons', R).text), 'a row better everywhere still reads "not proof … Not adopted"');
  for (const R2 of [null, {}, { lab: { variants: [] } }, { lab: { variants: [{ id: 'hold65t200Main', cagr: 0.1 }] } }]) {
    const t = G('_guruLabTxt')('guruAcq', R2);
    ok(!t.ok && /backtest not loaded/.test(t.text) && !/\d/.test(t.text), 'missing results / row → "backtest not loaded", no number');
  }
  const noCard = { lab: { dates: ['2022-03-31', '2026-12-16'], variants: [R.lab.variants[0]] } };
  ok(G('_guruLabTxt')('guruAcq', noCard).ok && !/Strategy card/.test(G('_guruLabTxt')('guruAcq', noCard).text), 'no card row in the results → no card comparison (never invented)');
  eq(G('_guruBothHalves')(R), ['guruCons'], 'headline test: rows better than the card in BOTH halves (here the made-up guruCons)');
  eq([G('_guruBothHalves')(null), G('_guruBothHalves')({ lab: { variants: [] } })], [null, null], 'no results / no card row → null');
  // the real committed results
  ok(Array.isArray(R0.lab && R0.lab.variants), 'data/backtest.json has lab variants');
  const card = R0.lab.variants.find(v => v.id === 'hold65t200Main');
  for (const id of ['guruAcq', 'guruMagic', 'guruTV', 'guruShy', 'guruCons', 'guruGraham', 'guruCanslim']) {
    const v = R0.lab.variants.find(x => x.id === id), t = G('_guruLabTxt')(id, R0);
    const f0 = x => { const s = Math.abs(x * 100).toFixed(1); return (x < 0 && +s !== 0 ? '−' : '') + s; };
    ok(t.ok && t.text.includes(`${f0(v.cagr)} %/yr (${f0(v.h1.cagr)} / ${f0(v.h2.cagr)}), worst fall ${f0(v.maxDD)} %`) && t.text.includes(`your Strategy card ${f0(card.cagr)} %/yr`) && /Not adopted\.$/.test(t.text), `real backtest.json: ${id} line carries its own figures and the card's`);
  }
  eq(G('_guruBothHalves')(R0), [], 'real backtest.json: no guru row beat the card in both halves');
  // which results: this device's results when they carry guru rows, else the server file
  vm.runInContext('var _btRepoRes = null;', ctx);
  ctx.__R0 = R0; ctx.__old = { lab: { variants: [{ id: 'top10', cagr: 0.05 }] } };
  vm.runInContext('window._btResults = __old; _btRepoRes = __R0;', ctx);
  ok(G('_guruLabRes')() === R0, 'results without guru rows (an old browser run) → the server file\'s guru rows');
  vm.runInContext('window._btResults = __R0; _btRepoRes = null;', ctx);
  ok(G('_guruLabRes')() === R0, 'results in use carry guru rows → those');
  vm.runInContext('window._btResults = null; _btRepoRes = null;', ctx);
  eq(G('_guruLabRes')(), null, 'nothing loaded → null');
}

// ════════ 6) The tab's HTML ════════
{
  vm.runInContext('window._btResults = null; _btRepoRes = null;', ctx);
  const h0 = G('_guruTabHTML')(S.CHEAP);
  ok(h0.includes('These are famous investors\' published rules applied to this stock. They are information only — none of them changes the Combined score, rank or Strategy card; on TASI none beat the card in both halves of the 16 Dec 2026 test (see 🧪 Backtest → Lab).'), 'top .xn line (no results loaded: the 16 Dec 2026 test)');
  ok(/class="xn gu-intro"/.test(h0), 'the intro is a one-line .xn note');
  eq((h0.match(/<details class="gu-box"/g) || []).length, 9, 'nine collapsible guru boxes');
  eq((h0.match(/backtest not loaded/g) || []).length, 7, 'without results every lab heading says "backtest not loaded" (7 lab rows; Zweig\'s fixed study text stays)');
  vm.runInContext('_btRepoRes = __R0;', ctx);
  const h1 = G('_guruTabHTML')(S.CHEAP);
  eq((h1.match(/backtest not loaded/g) || []).length, 0, 'with the server results loaded no heading says "not loaded"');
  ok(h1.includes('on TASI none beat the card in both halves of the test (see'), 'headline from the loaded results');
  ok(/data-guru="acq" data-state="(pass|fail|part|na)"/.test(h1) && /data-guru="inscore" data-state="info"/.test(h1), 'each box carries its verdict state');
  ok(h1.includes(`onclick="switchTab(&quot;buffett&quot;)"`), 'link lines use a safe inline handler (_jsArg)');
  const evil = Object.assign(mk('1007.SR', 'Industrial', { ...base, ni: [300e6, 320e6, 340e6, 360e6, 390e6], c: 75 }), { name: '<img src=x onerror=alert(1)>' });
  ok(!/<img/.test(G('_guruTabHTML')(evil)), 'no unescaped markup from stock data');
}

// ════════ 7) Read-only: nothing changes the stock objects or their scores ════════
{
  for (const d of Object.values(S)) { G('_guruTabHTML')(d); view(d, null); }
  vm.runInContext('_guruUniverse("All"); _guruScreenSet("tv", "All"); _guruScreenSet("graham", "TASI");', ctx);
  eq(JSON.stringify(Object.values(S)), snap, 'rendering the tab and every screen leaves the stock objects unchanged (Combined scores included)');
}

// ════════ 8) Screener markup, Filters count, doFilter, UI state ════════
{
  const sel = html.match(/<select id="guru-sel"[^>]*>([\s\S]*?)<\/select>/);
  ok(!!sel && /onchange="doFilter\(\);saveUIState\(\)"/.test(sel[0]), 'the "Guru screen" select sits in the page and refilters + saves on change');
  const opts = [...sel[1].matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map(m => [m[1], m[2].replace(/&amp;/g, '&')]);
  eq(opts, [['', 'Guru screen: none']].concat(G('_GURU_SCREENS').map(s => [s.k, s.label])), 'options = none + the seven _GURU_SCREENS, same labels');
  const panel = html.slice(html.indexOf('<div id="flt-panel">'), html.indexOf('<div class="cols-panel"'));
  ok(panel.includes('id="guru-sel"'), 'the select is inside the ⚙ Filters panel');
  const dof = extractFunction('doFilter');
  ok(/if\(watchlistFilterOn\)base=base\.filter[\s\S]*guru-sel[\s\S]*_guruScreenSet\(gs,activeMarket\)[\s\S]*filtData=/.test(dof), 'doFilter applies the guru screen within the market shown, before the search');
  ok(/guru-sel/.test(extractFunction('_fltCount')), 'the Filters badge counts an active guru screen');
  // UI state: the real restore / save / count in a small harness
  const run = (stored, setVal) => {
    const store = { TASI_ui_state: stored == null ? null : JSON.stringify(stored) }, el = { 'guru-sel': { value: setVal || '' }, vs: { value: 'all' }, sigs: { value: 'all' } };
    const c2 = vm.createContext({ JSON, Set, String, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
      document: { getElementById: id => el[id] || { value: '' }, querySelectorAll: () => [] } });
    vm.runInContext(html.match(/let allData=\[\],filtData=\[\],activeSector="All",activeMarket="[A-Z]+",[^\n]*/)[0], c2);
    vm.runInContext('let watchlistFilterOn = false; let _uiRestored = false; function _fltPaint(){}' + html.match(/const VALID_SORT_KEYS = [^\n]+/)[0] + html.match(/^const _GURU_SCREENS = \[[\s\S]*?\n\];$/m)[0] + html.match(/^const _GURU_SCREEN_KEYS = [^\n]+;$/m)[0], c2);
    for (const f of ['restoreUIState', 'saveUIState', '_fltCount']) vm.runInContext(extractFunction(f), c2);
    vm.runInContext('restoreUIState();', c2);
    return { val: el['guru-sel'].value, n: vm.runInContext('_fltCount()', c2), save: () => { vm.runInContext('saveUIState();', c2); return JSON.parse(store.TASI_ui_state); }, el };
  };
  eq(run({ activeMarket: 'TASI', mv: 2, sortKey: 'pe' }, 'magic').val, '', 'a state saved before the guru screen existed (no guruSel) → none');
  eq(run(null).val, '', 'fresh device → no guru screen');
  const r1 = run({ activeMarket: 'TASI', mv: 2, guruSel: 'tv' });
  eq([r1.val, r1.n], ['tv', 1], 'a saved guru screen comes back and counts as one filter');
  eq(run({ activeMarket: 'TASI', mv: 2, guruSel: 'bogus' }).val, '', 'an unknown saved value → none');
  const r2 = run({ activeMarket: 'NOMU', mv: 2, guruSel: 'graham' });
  eq([r2.val, r2.n], ['graham', 2], 'works together with the market filter (NOMU + Graham = 2 filters)');
  r2.el['guru-sel'].value = 'cons';
  const sv = r2.save();
  eq([sv.guruSel, sv.activeMarket, sv.mv], ['cons', 'NOMU', 2], 'saveUIState writes guruSel additively (old fields unchanged)');
}

// ════════ 9) Stock-modal tab registration (2026-12-17: the guru checks live in the Fundamentals tab, #fu-guru) ════════
{
  const shell = extractFunction('_renderModalShell');
  ok(!/id="tab-guru"/.test(shell) && !/id="tab-buffett"/.test(shell) && /id="tab-annual"[^\n]*\n\s*<div class="tab" id="tab-fundamentals" onclick="switchTab\('fundamentals'\)"[^>]*>Fundamentals<\/div>\n\s*<div class="tab" id="tab-chart"/.test(shell), 'no Guru / Buffett tabs: ONE Fundamentals tab between Annual and Chart');
  const sw = extractFunction('switchTab'), br = sw.slice(sw.indexOf('else if(tab==="fundamentals")'));
  const branch = br.slice(0, br.indexOf('else if(tab==="chart")'));
  ok(branch.includes('buildFundamentals(d)') && branch.includes('delete d._htmlCache.guru') && !/_htmlCache\[tab\]\s*=/.test(branch), 'switchTab renders the Fundamentals tab (with the guru checks) fresh every time (never cached)');
  const bf = extractFunction('buildFundamentals');
  ok(/_guruTabHTML\(d\)/.test(bf) && /<details class="fu-sec" id="fu-guru">[\s\S]*<div id="fu-guru-body">\$\{guru\}<\/div><\/details>/.test(bf), 'the guru checks = one collapsible section (#fu-guru) of the Fundamentals tab');
  ok(/document\.addEventListener\('tasi:backtest', \(\) => \{\s*try \{\s*if \(window\._curTab !== 'fundamentals'\) return;[\s\S]*?getElementById\('fu-guru-body'\)[\s\S]*?body\.innerHTML = _guruTabHTML\(d\);/.test(html), 'an open Fundamentals tab redraws its guru checks in place when the backtest results arrive');
}

console.log(`guru view tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
export default { passed, failed };
