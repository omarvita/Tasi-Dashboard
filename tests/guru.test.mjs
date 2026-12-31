#!/usr/bin/env node
// Unit tests for the GURU CHECKS helpers (fund-manager strategy metrics, TASI_Dashboard.html, 2026-12-16) — the
// definitions fixed in scripts/lab/guru_prereg.md. The REAL page functions run in an isolated vm (same sandbox as
// tests/backtest.test.mjs). Hand-computed EV / EVY with null debt lines, shareholder yield with a listed bonus issue
// (not dilution), an unlisted one (n/a) and rights issues (dilution), SUE incl. a half-year filer and too few changes,
// the Magic-Formula return-on-capital proxy, Graham / CAN SLIM checks, the lab's flat factor row, and point-in-time:
// a backtest clone at t never uses a statement published after t.
// Run: node tests/guru.test.mjs — also imported by tests/run_tests.mjs.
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
                  /^const _GURU_FIN = [^\n]+;$/m, /^const _guruNum = [^\n]+;$/m, /^const _guruShMemo = new WeakMap\(\);$/m, /^const _GURU_KEYS = [^\n]+;$/m]) {
  const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx);
}
const FNS = ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowNonCommonEq', '_commonDeductionTTM', '_quoteCommonEq', '_rowMinority', '_newestBS', '_semiStyle', '_ttmCommonNI', 'deriveMetricsFromStatements',
  '_hasStmtData', '_stmtMetricsFor', '_dyFromEvents', '_dyEventsFor', '_syncStmtMetrics', '_quoteCap', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_isSemiAnnualRows', '_ttmSum', '_cagrRows',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_bookYears', '_buffettBook', '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'scorePEG', 'scorePEGFor', 'scoreTechnicalWithSteps', '_totalReturnCloses', '_shareFactorTimeline', '_shareFactorAt',
  'applyDerivedMetrics', 'recomputeAllScores', 'normalizeScoreWeights', 'calcCombined', '_combinedWith', 'dcfUpsideToScore', '_median', '_sectorMedians',
  'getSig', '_dcfProject', 'getWaccRf', 'getWaccErp', '_betaCloses', '_betaVsTasi', 'buildDCF', '_dcfRescore',
  '_btMs', '_btIdxAt', '_btTradable', '_btFilterStmts', '_btHasEarnings', '_btCleanCloses', '_btTRSeries', '_btCleanFor', '_btStockAt', '_btFairValue',
  '_btPctRanks', '_mom12_1', '_basisSteps', '_oneBasis', '_oppSeries', '_momRawFor', '_momPctScores', '_momUniverseLive', '_momScheduleRescore', '_momScoreOf', '_parseScoreWeights',
  '_guruIsFin', '_guruPct', '_guruMetrics', '_guruTTM', '_guruShares', '_guruF', '_guruYearAgo', '_guruEV', '_guruShareChange', '_guruShy', '_guruEps', '_guruSUE', '_guruROC',
  '_guruVol12', '_guruRet6', '_guruRS12', '_guruFromHigh', '_guruVC2Parts', '_guruGraham', '_guruCanslim', '_guruFactors'];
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
const D = s => Date.parse(s);
const DAY = 864e5;
const sec = s => D(s + 'T07:00:00Z') / 1000;
const evSet = (tk, v) => vm.runInContext(`_corpEv[${JSON.stringify(tk)}] = ${JSON.stringify(v)}; _corpEvVer++;`, ctx);

// ════════ EV / EVY — newest balance sheet with total assets; null debt / minority / cash lines count as 0 ════════
{
  const q = (date, op, eb) => ({ fiscal_date: date, operating_income: op, ebitda: eb, revenue: 300, net_income: op * 0.6 });
  const d = { ticker: 'EV.SR', sector: 'Industrial', mktCap: 1000, price: 10,
    rawTwelveData: {
      annual: { is: [{ fiscal_date: '2024-12-31', operating_income: 70, ebitda: 120, revenue: 1100, net_income: 40 }],
                bs: [{ fiscal_date: '2024-12-31', total_assets: 2000, long_term_debt: 300, short_term_debt: 20, cash_and_equivalents: 100, total_equity: 800 }] },
      quarterly: { is: [q('2025-12-31', 30, 50), q('2025-09-30', 25, null), q('2025-06-30', 20, 40), q('2025-03-31', 15, 30)],
                   bs: [{ fiscal_date: '2026-03-31', ordinary_shares_number: 100 },   // newer row WITHOUT total assets → skipped
                        { fiscal_date: '2025-12-31', total_assets: 2100, long_term_debt: 250, short_term_debt: null, minority_interest: 40, cash_and_equivalents: null, total_equity: 900 }] } } };
  const E = G('_guruEV')(d);
  eq([E.debt, E.mi, E.cash, E.ev, E.bsDate], [250, 40, 0, 1290, '2025-12-31'], 'EV = 1000 cap + 250 LT debt + 0 (null ST debt) + 40 minority − 0 (null cash) from the newest balance sheet WITH total assets');
  eq(E.opTTM, 90, 'operating income TTM = 4 consecutive quarters 30 + 25 + 20 + 15');
  eq(E.evy, 90 / 1290, 'EVY = TTM operating income ÷ EV');
  eq(E.ebitdaTTM, 120, 'EBITDA missing in one quarter → latest annual figure (dashboard TTM rule)');
  eq([E.ebitdaEv, E.evEbitda], [120 / 1290, 1290 / 120], 'EBITDA ÷ EV and EV ÷ EBITDA');
  const rich = JSON.parse(JSON.stringify(d)); rich.rawTwelveData.quarterly.bs[1].cash_and_equivalents = 1500;
  const E2 = G('_guruEV')(rich);
  eq([E2.evRaw, E2.ev, E2.evy, E2.ebitdaEv], [-210, null, null, null], 'EV ≤ 0 (cash above cap + debt) → not eligible');
  eq(G('_guruEV')(Object.assign({}, d, { mktCap: 0 })), null, 'no market cap → null');
  const ann = JSON.parse(JSON.stringify(d)); delete ann.rawTwelveData.quarterly;
  eq(G('_guruEV')(ann).evy, 70 / (1000 + 320 - 100), 'no quarters → latest annual operating income and the annual balance sheet');
  eq(G('_guruFactors')(Object.assign({}, d, { sector: 'Banking' })).evy, null, 'financial sector → no EVY in the lab row (non-financials only)');
  eq(G('_guruFactors')(d).evy, 90 / 1290, 'non-financial → the lab row carries EVY');
}

// ════════ Shareholder yield — listed bonus issue ≠ dilution, unlisted bonus → n/a, rights issue = dilution ════════
{
  const mk = (tk, sh0, sh1, eq0, eq1, extra) => Object.assign({ ticker: tk, sector: 'Industrial', mktCap: 1000, price: 10, dy: 0.05,
    rawTwelveData: { annual: {
      is: [{ fiscal_date: '2025-12-31', net_income: 100, revenue: 900 }, { fiscal_date: '2024-12-31', net_income: 90, revenue: 850 }],
      bs: [{ fiscal_date: '2025-12-31', total_assets: 3000, ordinary_shares_number: sh1, total_equity: eq1, long_term_debt: 150, short_term_debt: null },
           { fiscal_date: '2024-12-31', total_assets: 2900, ordinary_shares_number: sh0, total_equity: eq0, long_term_debt: 200, short_term_debt: 50 }],
      cf: [{ fiscal_date: '2025-12-31', dividends_paid: -50, operating_activities: 140 }, { fiscal_date: '2024-12-31', dividends_paid: -45, operating_activities: 130 }] } } }, extra || {});
  // listed 6-for-5 bonus between the two counts → share-factor timeline removes it
  evSet('BON.SR', { d: [], s: [[sec('2025-03-15'), 6, 5]] });
  const bon = G('_guruShy')(mk('BON.SR', 100, 120, 1000, 1050));
  eq([bon.iss, bon.issWhy], [0, null], 'listed bonus issue (6-for-5 event) → no dilution (net share change 0)');
  eq(bon.debtPay, (250 - 150) / 1000, 'debt paydown = (250 a year earlier − 150 now; null ST debt = 0) ÷ market cap');
  eq([bon.shy, bon.npy], [0.05 - 0 + 0.1, 0.05], 'SHY = dividend yield − share change + debt paydown; net payout yield = dy − share change');
  // the same counts WITHOUT a listed event and no new equity beyond retained profit → unlisted bonus → n/a (counted as 0)
  const unl = G('_guruShy')(mk('UNL.SR', 100, 120, 1000, 1050));
  eq([unl.iss, unl.issWhy, unl.shy], [null, 'bonus', 0.05 + 0.1], 'unexplained +20 % with equity up only by retained profit (100 − 50) → unlisted bonus issue → n/a, 0 in SHY');
  // rights issue +30 %: equity up by 350 (new money 300 + retained 50) → counted as dilution
  const rts = G('_guruShy')(mk('RTS.SR', 100, 130, 1000, 1350));
  eq([rts.issWhy, +rts.iss.toFixed(12), +rts.shy.toFixed(12)], ['new shares sold', 0.3, +(0.05 - 0.3 + 0.1).toFixed(12)], 'rights issue (+30 %, new equity) → counted: SHY = 0.05 − 0.30 + 0.10');
  const small = G('_guruShy')(mk('SML.SR', 100, 110, 1000, 1060));
  eq(+small.iss.toFixed(12), 0.1, 'a +10 % rise (below the 15 % bonus test) is counted as issuance');
  const bb = G('_guruShy')(mk('BUY.SR', 100, 95, 1000, 1000));
  eq(+bb.iss.toFixed(12), -0.05, 'buyback −5 % → negative share change (adds to SHY)');
  const noHist = mk('NOH.SR', 100, 100, 1000, 1000); noHist.rawTwelveData.annual.bs.pop();
  const nh = G('_guruShy')(noHist);
  eq([nh.iss, nh.issWhy, nh.debtPay, nh.shy], [null, 'no share count a year earlier', null, 0.05], 'no balance sheet a year earlier → share change and debt paydown unknown → both 0 in SHY');
  eq(G('_guruShy')(Object.assign(mk('NDY.SR', 100, 100, 1000, 1000), { dy: null })).shy, null, 'no dividend yield → SHY n/a');
  eq(G('_guruShareChange')(mk('BON.SR', 100, 120, 1000, 1050)).p0, D('2024-12-31'), 'share change anchored on the count about a year before the newest');
}

// ════════ SUE — quarterly, too few changes, half-year filer, bonus-adjusted EPS ════════
{
  const sd = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const qEnds = ['2023-03-31', '2023-06-30', '2023-09-30', '2023-12-31', '2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'];
  const NI = [10, 12, 11, 13, 12, 15, 11, 16, 15, 14, 18, 20];
  const mk = (tk, ends, ni, shares) => ({ ticker: tk, sector: 'Consumer', mktCap: 1000, price: 10,
    rawTwelveData: { quarterly: { is: ends.map((e, i) => ({ fiscal_date: e, net_income: ni[i] })).reverse(),
                                  bs: ends.map((e, i) => ({ fiscal_date: e, total_assets: 500, ordinary_shares_number: shares ? shares[i] : 100 })).reverse() } } });
  const S = G('_guruSUE')(mk('SUE.SR', qEnds, NI));
  // newest first: changes for the 8 newest quarters, each vs the same quarter a year earlier, EPS = NI ÷ 100 shares
  const ch = []; for (let i = 11; i >= 4; i--) ch.push((NI[i] - NI[i - 4]) / 100);
  eq([S.n, S.latestKey, S.semi], [8, '2025-12-31', false], 'SUE uses the last 8 year-on-year changes; latest quarter 2025-12-31');
  eq(S.sue, ch[0] / sd(ch), 'SUE = newest change ÷ sample s.d. of the 8 changes (newest included)');
  const S7 = G('_guruSUE')(mk('S7.SR', qEnds.slice(5), NI.slice(5)));
  eq([S7.n, S7.sue], [3, null], 'only 3 year-on-year changes (7 quarters) → n/a (needs ≥ 4)');
  const gap = mk('GAP.SR', qEnds, NI); gap.rawTwelveData.quarterly.is = gap.rawTwelveData.quarterly.is.filter(r => r.fiscal_date !== '2024-09-30');
  const Sg = G('_guruSUE')(gap);
  eq([Sg.n, Sg.sue != null], [6, true], 'a missing quarter (Q3 2024) loses its own change and Q3 2025\'s (no year-ago) — 6 changes left, still scored');
  const noYA = mk('NYA.SR', qEnds, NI); noYA.rawTwelveData.quarterly.is = noYA.rawTwelveData.quarterly.is.filter(r => r.fiscal_date !== '2025-03-31'); noYA.rawTwelveData.quarterly.is.unshift({ fiscal_date: '2026-03-31', net_income: 21 });
  eq(G('_guruSUE')(noYA).sue, null, 'newest quarter (Q1 2026) has no same quarter a year earlier → n/a');
  // 2-for-1 split listed mid-2024, share counts doubling from Q3 2024: EPS on one basis → same SUE as constant shares
  evSet('SPL.SR', { d: [], s: [[sec('2024-07-15'), 2, 1]] });
  const shSplit = qEnds.map(e => e >= '2024-09-30' ? 200 : 100);
  eq(G('_guruSUE')(mk('SPL.SR', qEnds, NI, shSplit)).sue, S.sue, 'listed 2-for-1 split: EPS bonus-adjusted → SUE identical to constant shares');
  // rights issue (+50 % shares, no event) from Q1 2025 → EPS really diluted → SUE lower
  const shR = qEnds.map(e => e >= '2025-03-31' ? 150 : 100);
  ok(G('_guruSUE')(mk('RIG.SR', qEnds, NI, shR)).sue < S.sue, 'rights issue (no split event) dilutes EPS → lower SUE');
  // half-year filer: 10 half-years, changes vs the same half a year earlier
  const hEnds = [], hNI = [];
  for (let y = 2021; y <= 2025; y++) { hEnds.push(`${y}-06-30`, `${y}-12-31`); }
  [5, 7, 6, 8, 6, 9, 7, 9, 8, 11].forEach(v => hNI.push(v));
  const H = G('_guruSUE')(mk('HALF.SR', hEnds, hNI));
  const hch = []; for (let i = 9; i >= 2; i--) hch.push((hNI[i] - hNI[i - 2]) / 100);
  eq([H.semi, H.n], [true, 8], 'half-year filer detected; 8 half-year changes');
  eq(H.sue, hch[0] / sd(hch), 'half-year SUE = newest half vs the same half a year earlier ÷ s.d. of the changes');
  eq(G('_guruSUE')({ ticker: 'X.SR', rawTwelveData: { annual: { is: [] } } }).sue, null, 'no quarterly statements → n/a');
}

// ════════ Return on capital (Magic Formula proxy) ════════
{
  const d = { ticker: 'ROC.SR', sector: 'Industrial', mktCap: 1000,
    rawTwelveData: { annual: { is: [{ fiscal_date: '2025-12-31', operating_income: 90, net_income: 60, revenue: 800 }],
                               bs: [{ fiscal_date: '2025-12-31', total_assets: 2000, current_assets: 600, current_liabilities: 400 }] } } };
  const R = G('_guruROC')(d);
  eq([R.nwc, R.fixed, R.capital, R.roc], [200, 1400, 1600, 90 / 1600], 'ROC = 90 ÷ (net working capital 200 + (total assets − current assets) 1400)');
  eq(G('_guruROC')(Object.assign({}, d, { sector: 'Insurance' })), null, 'financials → n/a');
  const noCA = JSON.parse(JSON.stringify(d)); delete noCA.rawTwelveData.annual.bs[0].current_assets;
  eq(G('_guruROC')(noCA), null, 'no current assets line → n/a (formula needs all three)');
}

// ════════ Graham defensive (5-year data version) and CAN SLIM checks ════════
const days = []; for (let t = D('2024-01-01T07:00:00Z'); t <= D('2026-03-31T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) days.push(t / 1000); }
{
  const yrs = [2021, 2022, 2023, 2024, 2025], ni = [100, 110, 120, 130, 140];
  const mk = o => {
    const A = { is: [], bs: [], cf: [] };
    yrs.forEach((y, i) => { A.is.unshift({ fiscal_date: `${y}-12-31`, net_income: (o.ni || ni)[i], revenue: 1000 });
      A.bs.unshift({ fiscal_date: `${y}-12-31`, total_assets: 3000, total_equity: 650, ordinary_shares_number: 100, current_assets: o.ca ?? 600, current_liabilities: 250, long_term_debt: o.ltd ?? 300 });
      A.cf.unshift({ fiscal_date: `${y}-12-31`, dividends_paid: (o.noDiv === y) ? null : -40 }); });
    return { ticker: 'GR.SR', sector: 'Industrial', mktCap: o.cap ?? 1300, price: 13, pb: o.pb ?? 2, rawTwelveData: { annual: A } };
  };
  const g = G('_guruGraham')(mk({}));
  const P = k => g.checks.find(c => c.k === k).pass;
  eq(g.checks.map(c => c.k), ['profit', 'div', 'growth', 'pe3', 'pePb', 'cr', 'ltd'], 'Graham: seven checks in order');
  eq([g.count, g.avail], [7, 7], 'all seven pass on the model company');
  eq([g.pe3, g.pePb], [1300 / 130, 1300 / 130 * 2], 'P/E on the 3-year average earnings (140, 130, 120) = 10; × P/B 2 = 20');
  ok(P('growth') && /\+40%/.test(g.checks[2].val), 'EPS +40 % over 4 years ≥ ⅓ × 4/10');
  const g2 = G('_guruGraham')(mk({ ni: [100, -5, 120, 130, 140], cap: 2600, ca: 500, ltd: 400, noDiv: 2023 }));
  const P2 = k => g2.checks.find(c => c.k === k).pass;
  eq([P2('profit'), P2('div'), P2('pe3'), P2('pePb'), P2('cr'), P2('ltd')], [false, false, false, false, true, false],
    'loss year → profit fails; a year without dividends → div fails; P/E 20 > 15; P/E × P/B 40 > 22.5; current ratio 2.0 passes; LT debt 400 > net current assets 250 fails');
  const g3 = G('_guruGraham')({ ticker: 'NEW.SR', sector: 'Industrial', mktCap: 100, rawTwelveData: { annual: { is: [{ fiscal_date: '2025-12-31', net_income: 5 }] } } });
  eq([g3.avail, g3.checks.find(c => c.k === 'profit').pass, g3.pePb], [0, null, null], 'one fiscal year only → the multi-year checks are n/a, no ranking value');
  const g4 = G('_guruGraham')(mk({ ni: [100, 110, 120, 130, 125] }));
  eq(g4.checks.find(c => c.k === 'growth').pass, true, 'growth judged oldest → newest (+25 % ≥ 13.3 %), not year by year');
}
{
  const n = days.length, closes = days.map((_, i) => 50 + 50 * Math.min(1, i / (n * 0.8)) - (i > n * 0.9 ? 10 * (i - n * 0.9) / (n * 0.1) : 0));
  const q = ['2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'], qni = [24, 20, 22, 25, 30];
  const mk = o => ({ ticker: 'CS.SR', sector: 'Consumer', mktCap: 1000, price: closes[n - 1], closes, timestamps: days, trCloses: closes, _bt: { tMs: days[n - 1] * 1000 },
    rawTwelveData: { quarterly: { is: q.map((e, i) => ({ fiscal_date: e, net_income: (o.qni || qni)[i] })).reverse(),
                                  bs: q.map(e => ({ fiscal_date: e, total_assets: 900, ordinary_shares_number: e === '2025-12-31' ? (o.sh1 || 100) : 100, total_equity: e === '2025-12-31' ? (o.eq1 || 500) : 500 })).reverse() },
                     annual: { is: [2022, 2023, 2024, 2025].map((y, i) => ({ fiscal_date: `${y}-12-31`, net_income: (o.ani || [60, 70, 80, 90])[i] })).reverse() } } });
  const c = G('_guruCanslim')(mk({}));
  const P = (x, k) => x.checks.find(z => z.k === k).pass;
  eq(c.checks.map(z => z.k), ['qEps', 'aEps', 'shares', 'high', ], 'CAN SLIM: four checks');
  eq([P(c, 'qEps'), P(c, 'aEps'), P(c, 'shares'), P(c, 'high'), c.pass], [true, true, true, true, true], 'Q4 EPS +25 % y/y, annual EPS up 3 years, shares flat, price within 15 % of the high → passes');
  eq(+c.fromHigh.toFixed(6), +(closes[n - 1] / Math.max(...closes.slice(days.findIndex(s => s * 1000 > days[n - 1] * 1000 - 365 * DAY)), closes[n - 1]) - 1).toFixed(6), 'distance from the 52-week high of the closes');
  const c2 = G('_guruCanslim')(mk({ qni: [24, 20, 22, 25, 27], ani: [60, 75, 70, 90] }));
  eq([P(c2, 'qEps'), P(c2, 'aEps'), c2.pass], [false, false, false], 'Q4 +12.5 % < 20 %; annual EPS fell once → fails');
  eq(P(G('_guruCanslim')(mk({ qni: [-3, 20, 22, 25, 30] })), 'qEps'), false, 'a loss a year earlier → the +20 % test fails');
  eq(P(G('_guruCanslim')(mk({ sh1: 110, eq1: 600 })), 'shares'), false, '+10 % new shares in 12 months → fails the ≤ +5 % check');
  const cNew = G('_guruCanslim')(mk({ ani: [null, null, 80, 90] }));
  eq([P(cNew, 'aEps'), cNew.pass], [null, false], 'fewer than 4 fiscal years → annual check n/a → not a pass');
  ok(c.rs12 != null && Math.abs(c.rs12 - (closes[n - 1] / closes[G('_btIdxAt')(days, days[n - 1] * 1000 - 365 * DAY)] - 1)) < 1e-12, 'relative strength = 12-month total return');
}

// ════════ Volatility, 6-month return, percentile helper ════════
{
  const n = days.length, c = days.map((_, i) => 100 * (1 + 0.01 * (i % 2 ? 1 : -1)));
  const h = { ticker: 'V.SR', closes: c, timestamps: days, trCloses: c.map((v, i) => v * (1 + i * 0.001)), price: c[n - 1], _bt: { tMs: days[n - 1] * 1000 } };
  const i12 = G('_btIdxAt')(days, days[n - 1] * 1000 - 365 * DAY), r = [];
  for (let j = i12 + 1; j < n; j++) r.push(c[j] / c[j - 1] - 1);
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  eq(G('_guruVol12')(h), Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 252), '12-month volatility = annualized s.d. of daily close returns over 365 days');
  eq(G('_guruRet6')(h), h.trCloses[n - 1] / h.trCloses[n - 127] - 1, '6-month return = total-return close ÷ the one 126 sessions earlier');
  eq(G('_guruVol12')(Object.assign({}, h, { closes: c.slice(-100), timestamps: days.slice(-100), trCloses: null })), null, 'fewer than 120 daily returns → n/a');
  eq(G('_guruPct')([3, null, 1, 3, 2]), [0.75, null, 0.125, 0.75, 0.375], 'percentile: ties averaged (mid-rank), null kept');
}

// ════════ POINT-IN-TIME: a clone at t never uses a statement published after t ════════
{
  const qe = ['2023-03-31', '2023-06-30', '2023-09-30', '2023-12-31', '2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'];
  const qrow = (e, i) => ({ fiscal_date: e, revenue: 300 + 5 * i, net_income: 20 + i + (i % 3), operating_income: 30 + i, ebitda: 45 + i });
  const brow = (e, i) => ({ fiscal_date: e, total_assets: 3000 + 10 * i, current_assets: 900, current_liabilities: 400, long_term_debt: 500 - 10 * i, short_term_debt: 60, cash_and_equivalents: 200,
                            total_equity: 1500 + 20 * i + (e >= '2025-06-30' ? 600 : 0), ordinary_shares_number: e >= '2025-06-30' ? 130 : 100 });   // rights issue in mid-2025 (new equity)
  const crow = (e, i) => ({ fiscal_date: e, operating_activities: 40 + i, dividends_paid: -10, capital_expenditure: -8 });
  const ay = y => ({ is: { fiscal_date: `${y}-12-31`, revenue: 1250, net_income: 90 + 5 * (y - 2022), operating_income: 130, ebitda: 180 },
                     bs: { fiscal_date: `${y}-12-31`, total_assets: 3100, current_assets: 900, current_liabilities: 400, long_term_debt: 450, short_term_debt: 60, cash_and_equivalents: 200, total_equity: 1600, ordinary_shares_number: y >= 2025 ? 130 : 100 },
                     cf: { fiscal_date: `${y}-12-31`, operating_activities: 170, dividends_paid: -40 } });
  const years = [2025, 2024, 2023, 2022].map(ay);
  const ds = []; for (let t = D('2022-06-01T07:00:00Z'); t <= D('2026-03-31T07:00:00Z'); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) ds.push(t / 1000); }
  const tCut = D('2025-08-20T23:59:59Z'), iCut = ds.findIndex(s => s * 1000 > tCut) - 1;
  const px = ds.map((_, i) => 20 + 4 * Math.sin(i / 30) + i * 0.005);
  const later = px.map((v, i) => i > iCut ? v * 0.5 : v);   // a later −50 % crash
  const stock = (closes, ts, qEnds, ys) => ({ ticker: 'PIT.SR', name: 'PIT', sector: 'Industrial', isReit: false, closes, timestamps: ts, price: later[later.length - 1], mktCap: later[later.length - 1] * 130,
    rawTwelveData: { annual: { is: ys.map(y => y.is), bs: ys.map(y => y.bs), cf: ys.map(y => y.cf) },
                     quarterly: { is: qEnds.map((e) => qrow(e, qe.indexOf(e))).reverse(), bs: qEnds.map(e => brow(e, qe.indexOf(e))).reverse(), cf: qEnds.map(e => crow(e, qe.indexOf(e))).reverse() } } });
  // published by 2025-08-20: quarters up to 2025-06-30 (+45 d = Aug 14), annual FY2024 (+90 d); NOT Q3/Q4 2025, NOT FY2025
  const full = stock(later, ds, qe, years);
  const cut = Object.assign(stock(px.slice(0, iCut + 1), ds.slice(0, iCut + 1), qe.slice(0, 10), years.slice(1)), { price: full.price, mktCap: full.mktCap });
  const cF = G('_btStockAt')(full, tCut, { divs: [], splits: null, sfTl: null }), cC = G('_btStockAt')(cut, tCut, { divs: [], splits: null, sfTl: null });
  const gF = G('_guruFactors')(cF), gC = G('_guruFactors')(cC);
  ok(gF.evy != null && gF.roc != null && gF.vol != null && gF.ret6 != null && gF.grAv > 0 && gF.csAv > 0, 'fixture: EVY, ROC, volatility, 6-month return, Graham and CAN SLIM computed at t');
  eq(gF, gC, 'NO LOOK-AHEAD: every guru factor at t is identical whether or not the later quarters, FY2025 and the later crash are in the data');
  eq(G('_guruSUE')(cF), G('_guruSUE')(cC), 'SUE at t identical with and without the unpublished quarters');
  eq(G('_guruSUE')(cF).latestKey, '2025-06-30', 'SUE at t reads the newest quarter PUBLISHED by t (Q2 2025, 45-day lag), not Q3/Q4 2025');
  eq(G('_guruEV')(cF).bsDate, '2025-06-30', 'EV at t uses the balance sheet published by t');
  eq(JSON.stringify(G('_guruGraham')(cF)), JSON.stringify(G('_guruGraham')(cC)), 'Graham checks at t identical (FY2025 not yet published)');
  eq(G('_guruShareChange')(cF).iss != null && Math.abs(G('_guruShareChange')(cF).iss - 0.3) < 1e-12, true, 'the mid-2025 rights issue (+30 %) is seen at t (Q2 2025 balance sheet published)');
  const tEarly = D('2025-07-31T23:59:59Z');
  eq(G('_guruShareChange')(G('_btStockAt')(full, tEarly, { divs: [], splits: null, sfTl: null })).iss, 0, '… but not on 2025-07-31, before the Q2 balance sheet was published');
}

// ════════ The non-enumerable TTM accessor leaves deriveMetricsFromStatements' output unchanged ════════
{
  const m = G('deriveMetricsFromStatements')({ is: [{ fiscal_date: '2025-12-31', revenue: 100, net_income: 10 }] }, null);
  ok(typeof m._ttm === 'function' && !Object.keys(m).includes('_ttm') && !JSON.stringify(m).includes('_ttm'), '_ttm is a non-enumerable accessor (no existing output changes)');
  // half-year filer (standalone halves, annual report = H1 + H2) → TTM of operating income = H2 + H1 via the half-year handling
  const semiQ = { is: [{ fiscal_date: '2025-12-31', revenue: 60, net_income: 6, operating_income: 9 }, { fiscal_date: '2025-06-30', revenue: 40, net_income: 4, operating_income: 5 }, { fiscal_date: '2024-12-31', revenue: 55, net_income: 5, operating_income: 8 }] };
  const semiA = { is: [{ fiscal_date: '2025-12-31', revenue: 100, net_income: 10, operating_income: 14 }] };
  const ms = G('deriveMetricsFromStatements')(semiA, semiQ);
  eq([ms.ttmRev, ms._ttm('is', 'operating_income')], [100, 14], 'half-year filer: TTM = H2 + H1 (the dashboard\'s half-year handling), same as revenue');
}

console.log(`guru tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
export default { passed, failed };
