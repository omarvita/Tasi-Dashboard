#!/usr/bin/env node
// Unit tests for the ONE "Fundamentals" score lab candidate (TASI_Dashboard.html scoreFundamentals, 2026-12-17) — the modes fixed
// in scripts/lab/fundamentals_prereg.md: R1 (Fundamental-led), R2 (Buffett-led), E (exact merge). The REAL page functions run in
// an isolated vm (same sandbox as tests/guru.test.mjs). Checked: one list with every idea once, R1 = all Fundamental steps + exactly
// the four added Buffett criteria × 212/260, R2 = all Buffett steps + the Piotroski / value-trap step × 260/212, E = (25F + 10B)/35
// unrounded and today's Combined score, the normalisation ranges (and the added criteria's documented point ranges, probed from the
// bands), the two production anchors, perturbations, bank / insurer / REIT / cyclical / negative-equity stocks, inputs never mutated.
// Run: node tests/fundamentals.test.mjs — also imported by tests/run_tests.mjs.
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
  var window = {};
  let _gdCache = {}; let _corpEv = {}; let _corpEvLive = {}; let _corpEvVer = 0; let _corpEvAsOf = 0;
  let sectorMedianPE = {}; let sectorMedianNormPE = {}; let _btRunning = false;
  let SCORE_WEIGHTS = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 };
  function _momScoreOf(d) { return typeof d.momScore === 'number' ? d.momScore : null; }
`, ctx);
for (const re of [/const _ROE_THRESH_BF = \{[^\n]*\};/, /const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/,
                  /^const WEIGHT_KEYS += [^\n]+;$/m, /^const _DEFAULT_SCORE_WEIGHTS = [^\n]+;$/m, /^const _BOOK_POINTS = [^\n]+;$/m, /^const _BOOK_STEP_TXT = \{[\s\S]*?\n\};$/m,
                  /^const _FUNDS_F = [^\n]+;$/m, /^const _FUNDS_ADD = [^\n]+?;/m, /^const _FUNDS_R1_ADD = [^\n]+;$/m, /^const _FUNDS_GROUP = \{[\s\S]*?\};$/m]) {
  const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx);
}
const FNS = ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_isSemiAnnualRows', '_ttmSum',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_bookYears', '_buffettBook',
  '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'normalizeScoreWeights', '_combinedWith', 'dcfUpsideToScore',
  '_fundsIdea', '_fundsAddRange', 'scoreFundamentals'];
for (const fn of FNS) vm.runInContext(extractFunction(fn), ctx);
const G = n => vm.runInContext(n, ctx);
const SF = G('scoreFundamental'), SB = G('scoreBuffett'), FS = G('scoreFundamentals');

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const good = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-9
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (good) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const ok = (c, label) => eq(!!c, true, label);
// collect-then-assert: one assertion per property over the whole fuzz (keeps the count readable)
function all(list, label) { const bad = list.filter(x => x !== true); eq(bad.length ? bad.slice(0, 3) : 0, 0, label); }

const XF = 212 / 260, XB = 260 / 212, K = 0.4 * 212 / 260;
const GROUPS = new Set(['valuation', 'profitability', 'balance', 'cash', 'payout', 'growth', 'quality']);
const clamp = v => Math.min(100, Math.max(0, v));

// ════════ Synthetic stocks (seeded) — every sector rule: banks, insurers, REITs, cyclicals, negative equity, sparse data ════════
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const SECTORS = ['Banking', 'Insurance', 'REITs', 'Petrochemicals', 'Building Materials', 'Energy', 'Utilities', 'Retail', 'Industrial', 'Telecom', 'Healthcare', 'Real Estate', 'Consumer', 'Transportation', 'Financial Services'];
function mkStock(R, i, force) {
  const pick = a => a[Math.floor(R() * a.length)];
  const maybe = (p, f) => (R() < p ? null : f());
  const sector = (force && force.sector) || pick(SECTORS);
  const nY = (force && force.years != null) ? force.years : pick([0, 1, 2, 3, 3, 4, 5, 5]);
  const negEquity = force && force.negEquity != null ? force.negEquity : R() < 0.06;
  const base = 1e8 * (1 + R() * 50);
  const is = [], bs = [], cf = [];
  for (let y = 0; y < nY; y++) {
    const fy = 2025 - y, rev = base * (1 + (R() - 0.4) * 0.5), ni = rev * (R() * 0.4 - 0.08), gp = maybe(0.2, () => rev * (0.1 + R() * 0.6)), op = rev * (R() * 0.3 - 0.05);
    is.push({ fiscal_date: `${fy}-12-31`, revenue: rev, net_income: ni, gross_profit: gp, operating_income: op, ebitda: maybe(0.15, () => op + rev * R() * 0.12 - rev * 0.01),
              interest_expense: maybe(0.2, () => -rev * R() * 0.05), eps: ni / 1e8, sga: maybe(0.5, () => rev * R() * 0.2) });
    const ta = rev * (1 + R() * 3), te = negEquity && y === 0 ? -ta * 0.1 : ta * (0.2 + R() * 0.6);
    bs.push({ fiscal_date: `${fy}-12-31`, total_assets: ta, total_equity: te, total_liabilities: ta - te, current_assets: maybe(0.2, () => ta * R() * 0.5),
              current_liabilities: maybe(0.2, () => ta * R() * 0.4), long_term_debt: maybe(0.25, () => ta * R() * 0.4), short_term_debt: maybe(0.3, () => ta * R() * 0.1),
              cash_and_equivalents: maybe(0.2, () => ta * R() * 0.2), ordinary_shares_number: 1e8 * (1 + (R() < 0.2 ? R() * 0.3 : 0)) });
    const ocf = rev * (R() * 0.4 - 0.1), cap = -rev * R() * 0.2;
    cf.push({ fiscal_date: `${fy}-12-31`, operating_activities: ocf, capital_expenditure: cap, free_cash_flow: ocf + cap, dividends_paid: maybe(0.3, () => -Math.abs(ni) * R() * 0.8) });
  }
  const price = 5 + R() * 100;
  const d = {
    ticker: `${1000 + i}.SR`, sector, isReit: sector === 'REITs', price, sharesOutstanding: 1e8, mktCap: price * 1e8, negEquity,
    pe: maybe(0.1, () => R() < 0.12 ? -(R() * 30) : 1 + R() * 70), pb: negEquity ? null : maybe(0.1, () => 0.2 + R() * 9), roe: negEquity ? null : maybe(0.1, () => R() * 0.6 - 0.15),
    npm: maybe(0.1, () => R() * 0.6 - 0.15), de: negEquity ? null : maybe(0.25, () => R() * 350), dy: maybe(0.15, () => R() < 0.2 ? 0 : R() * 0.11),
    fcf: maybe(0.2, () => R() < 0.7), rg: maybe(0.1, () => R() * 0.6 - 0.25), eg: maybe(0.25, () => R() * 1.2 - 0.5), cr: maybe(0.2, () => 0.3 + R() * 3.5),
    rawTwelveData: nY ? { annual: { is, bs, cf } } : null,
  };
  return Object.assign(d, (force && force.patch) || {});
}
vm.runInContext(`sectorMedianPE = { Retail: 18, Industrial: 15, Banking: 11, Telecom: 16 }; sectorMedianNormPE = { Petrochemicals: 14 };`, ctx);
const R = rng(20261217);
const STOCKS = [];
for (let i = 0; i < 700; i++) STOCKS.push(mkStock(R, i));
for (const s of ['Banking', 'Insurance', 'REITs', 'Petrochemicals']) for (let j = 0; j < 25; j++) STOCKS.push(mkStock(R, 800 + STOCKS.length, { sector: s, years: 5 }));
for (let j = 0; j < 25; j++) STOCKS.push(mkStock(R, 900 + STOCKS.length, { negEquity: true, years: 4, sector: j % 2 ? 'Industrial' : 'Retail' }));

const deep = o => JSON.parse(JSON.stringify(o));
const res = STOCKS.map(d => {
  const f = SF(d), b = SB(d);
  const fCopy = deep(f), bCopy = deep(b);
  const r = { R1: FS(d, 'R1', { fRes: f, bRes: b }), R2: FS(d, 'R2', { fRes: f, bRes: b }), E: FS(d, 'E', { fRes: f, bRes: b }),
              R1lo: FS(d, 'R1', { fRes: f, bRes: b, f: 0.6 }), R1hi: FS(d, 'R1', { fRes: f, bRes: b, f: 1.4 }),
              R2lo: FS(d, 'R2', { fRes: f, bRes: b, f: 0.6 }), R2hi: FS(d, 'R2', { fRes: f, bRes: b, f: 1.4 }) };
  return { d, f, b, r, untouched: JSON.stringify(f) === JSON.stringify(fCopy) && JSON.stringify(b) === JSON.stringify(bCopy) };
});
ok(res.length === 825, 'fixture: 825 synthetic stocks (700 random + 25 each bank / insurer / REIT / cyclical / negative equity)');
ok(['Banking', 'Insurance', 'REITs', 'Petrochemicals'].every(s => res.filter(x => x.d.sector === s).length >= 25) && res.filter(x => x.d.negEquity).length >= 25, 'fixture: every special stock type present');

// ════════ The two production anchors (_FUNDS_F / _FUNDS_B ≡ the normalisation inside scoreFundamental / scoreBuffett) ════════
all(res.map(x => x.f.score === clamp(Math.round((x.f.steps.reduce((t, s) => t + s.delta, 50) + 50) / 212 * 100))), 'scoreFundamental = clamp(round((50 + Σ steps + 50) ÷ 212 × 100)) on every stock (anchors −50…162, start 50)');
all(res.map(x => x.b.buffett === clamp(Math.round((x.b.steps.reduce((t, s) => t + s.delta, 25) + 100) / 260 * 100))), 'scoreBuffett = clamp(round((25 + Σ steps + 100) ÷ 260 × 100)) on every stock (anchors −100…160, start 25)');
eq([G('_FUNDS_F').start, G('_FUNDS_F').lo, G('_FUNDS_F').hi, G('_FUNDS_B').start, G('_FUNDS_B').lo, G('_FUNDS_B').hi], [50, -50, 162, 25, -100, 160], 'anchors as documented');

// ════════ The added criteria's theoretical points ranges — probed from the bands, so a band change breaks this test ════════
{
  const probe = (patch, label) => { const v = []; for (const p of patch) { const st = SB(Object.assign(mkStock(rng(7), 0, { sector: 'Retail', years: 0 }), p)).steps.find(s => s.label === label); v.push(st ? st.delta : null); } return v; };
  const crs = [null, -1, 0, 0.3, 0.9, 0.9001, 1, 1.3, 1.3001, 2, 2.5, 2.5001, 4, 10, 100];
  const lq = probe(crs.map(cr => ({ cr })), 'Liquidity (Current Ratio)').filter(v => v != null);
  eq([Math.min(...lq), Math.max(...lq)], G('_fundsAddRange')('liq'), 'Liquidity (current ratio): −10…+7 (= scoreBuffett bands)');
  const egs = [-5, -1, -0.0501, -0.05, 0, 0.03, 0.0301, 0.1, 0.1001, 0.2, 0.2001, 1, 10];
  const eg = probe(egs.map(e => ({ eg: e })), 'Earnings Growth');
  eq([Math.min(...eg), Math.max(...eg)], G('_fundsAddRange')('eg'), 'Earnings Growth: −15…+10 (= scoreBuffett bands)');
  eq(probe([{ eg: null }], 'Earnings Growth'), [null], 'no earnings-growth figure → no step (0)');
  eq([G('_fundsAddRange')('cons'), G('_fundsAddRange')('dep')], [[-3, 5], [-3, 5]], 'book rules: −3…+5 each (read from _BOOK_POINTS)');
  // Piotroski: a strong F-score +4; the value-trap claw-back −min(12, round(valuation points ÷ 2)) — cheapest stock = −12
  const yr = (fy, o) => Object.assign({ fiscal_date: `${fy}-12-31` }, o);
  const good = { annual: {
    is: [yr(2025, { revenue: 200, net_income: 40, gross_profit: 120 }), yr(2024, { revenue: 150, net_income: 20, gross_profit: 80 }), yr(2023, { revenue: 140, net_income: 18, gross_profit: 70 })],
    bs: [yr(2025, { total_assets: 400, total_equity: 300, long_term_debt: 10, current_assets: 200, current_liabilities: 50, ordinary_shares_number: 100 }),
         yr(2024, { total_assets: 380, total_equity: 270, long_term_debt: 40, current_assets: 150, current_liabilities: 60, ordinary_shares_number: 100 }),
         yr(2023, { total_assets: 360, total_equity: 250, long_term_debt: 50, current_assets: 140, current_liabilities: 60, ordinary_shares_number: 100 })],
    cf: [yr(2025, { operating_activities: 60 }), yr(2024, { operating_activities: 30 }), yr(2023, { operating_activities: 25 })] } };
  const bad = deep(good); bad.annual.is[0].net_income = -10; bad.annual.cf[0].operating_activities = -20; bad.annual.is[0].revenue = 100; bad.annual.is[0].gross_profit = 20;
  bad.annual.bs[0].long_term_debt = 300; bad.annual.bs[0].current_assets = 40; bad.annual.bs[0].current_liabilities = 90;
  const pioOf = (raw, patch) => { const s = SF(Object.assign({ ticker: 'P.SR', sector: 'Healthcare', price: 10, sharesOutstanding: 1e8, rawTwelveData: raw }, patch)).steps.find(x => /^(Piotroski|Value-trap)/.test(x.label)); return s && s.delta; };
  eq(pioOf(good, {}), 4, 'Piotroski: strong F-score → +4 (the maximum)');
  eq(pioOf(bad, { pe: 5, pb: 0.5 }), -12, 'value-trap guard on the cheapest stock (P/E +22, P/B +16) → −12 (the cap = the minimum)');
  eq(pioOf(bad, { pe: 5, pb: 4 }), -11, 'value-trap guard: −round(22 ÷ 2) = −11');
  eq(G('_fundsAddRange')('pio'), [-12, 4], 'Piotroski / value-trap guard: −12…+4');
  eq(G('_fundsAddRange')('nope'), [0, 0], 'unknown key → no range');
}

// ════════ One list, each idea once; every step labelled, grouped and sourced ════════
for (const m of ['R1', 'R2', 'E', 'R1lo', 'R1hi', 'R2lo', 'R2hi']) {
  all(res.map(x => { const L = x.r[m].steps.map(s => s.label), Kk = x.r[m].steps.map(s => s.key); return new Set(L).size === L.length && new Set(Kk).size === Kk.length; }), `${m}: every step label and every idea key appears once`);
  all(res.map(x => x.r[m].steps.every(s => GROUPS.has(s.group) && (s.src === 'F' || s.src === 'B') && Number.isFinite(s.delta) && typeof s.why === 'string' && typeof s.detail === 'string' && !String(s.key).startsWith('x:'))),
      `${m}: every step has a known idea, a group, a source and finite points`);
  all(res.map(x => x.r[m].score >= 0 && x.r[m].score <= 100 && x.r[m].min < x.r[m].start && x.r[m].start < x.r[m].max), `${m}: score within 0–100; min < start < max`);
}
all(res.map(x => x.untouched), 'the scoreFundamental / scoreBuffett results passed in are never modified');
eq(res.slice(0, 40).map(x => JSON.stringify(FS(x.d, 'R1'))), res.slice(0, 40).map(x => JSON.stringify(x.r.R1)), 'without precomputed results the function scores the stock itself (same output)');

// ════════ R1 — every Fundamental step + exactly the four added Buffett criteria × 212/260 ════════
{
  const R1 = res.map(x => x.r.R1);
  all(res.map(x => JSON.stringify(x.r.R1.steps.filter(s => s.src === 'F').map(s => [s.label, s.raw, s.delta, s.why])) === JSON.stringify(x.f.steps.map(s => [s.label, s.raw, s.delta, s.why]))), 'R1: the Fundamental steps, unchanged and in order');
  all(res.map(x => { const add = x.r.R1.steps.filter(s => s.src === 'B'); const want = x.b.steps.filter(s => ['liq', 'eg', 'cons', 'dep'].includes(G('_fundsIdea')(s.label)));
    return add.length === want.length && add.every((s, i) => s.label === want[i].label && s.orig === want[i].delta && Math.abs(s.delta - want[i].delta * XF) < 1e-12 && s.scale === XF); }), 'R1: added = exactly the Buffett steps of Liquidity, Earnings Growth, Earnings Consistency, Depreciation, × 212/260');
  all(res.map(x => { const keys = x.r.R1.steps.filter(s => s.src === 'B').map(s => s.key).sort().join(); return keys === (x.d.eg != null ? 'cons,dep,eg,liq' : 'cons,dep,liq'); }), 'R1: four added criteria (three when there is no earnings-growth figure)');
  all(res.map(x => x.r.R1.steps.length === x.f.steps.length + (x.d.eg != null ? 4 : 3)), 'R1: Fundamental steps + the added ones, nothing else');
  const lo = -50 - 31 * XF, hi = 162 + 27 * XF;
  all(R1.map(r => Math.abs(r.min - lo) < 1e-12 && Math.abs(r.max - hi) < 1e-12), `R1: range −50 − 31 × 212/260 … 162 + 27 × 212/260 = ${lo.toFixed(3)} … ${hi.toFixed(3)}`);
  all(R1.map(r => Math.abs(r.points - r.steps.reduce((t, s) => t + s.delta, 50)) < 1e-9 && r.score === clamp(Math.round((r.points - r.min) / (r.max - r.min) * 100)) && r.scoreRounded === r.score), 'R1: points = 50 + Σ, score = clamp(round((points − min) ÷ (max − min) × 100))');
  all(res.map(x => x.r.R1.steps.filter(s => s.src === 'B').every(s => { const g = G('_fundsAddRange')(s.key); return s.delta >= g[0] * XF - 1e-12 && s.delta <= g[1] * XF + 1e-12; })), 'R1: each added criterion stays within its documented range');
  for (const [m, f] of [['R1lo', 0.6], ['R1hi', 1.4]]) all(res.map(x => { const r = x.r[m]; return Math.abs(r.scale - XF * f) < 1e-15 && Math.abs(r.min - (-50 - 31 * XF * f)) < 1e-9 && Math.abs(r.max - (162 + 27 * XF * f)) < 1e-9 &&
    r.steps.filter(s => s.src === 'B').every(s => Math.abs(s.delta - s.orig * XF * f) < 1e-12); }), `${m}: cross-scale factor × ${f} on the added criteria and on their range`);
  all(res.map(x => JSON.stringify(x.r.R1.crit) === JSON.stringify(x.b.criteria)), 'R1: crit = scoreBuffett criterion flags (checklist boxes, moat)');
}

// ════════ R2 — every Buffett step + the Piotroski / value-trap step × 260/212 ════════
{
  all(res.map(x => JSON.stringify(x.r.R2.steps.filter(s => s.src === 'B').map(s => [s.label, s.raw, s.delta])) === JSON.stringify(x.b.steps.map(s => [s.label, s.raw, s.delta]))), 'R2: the Buffett steps, unchanged and in order');
  all(res.map(x => { const add = x.r.R2.steps.filter(s => s.src === 'F'); const want = x.f.steps.filter(s => /^(Piotroski|Value-trap)/.test(s.label));
    return add.length === want.length && add.length <= 1 && add.every((s, i) => s.key === 'pio' && s.orig === want[i].delta && Math.abs(s.delta - want[i].delta * XB) < 1e-12 && !!s.vt === !!want[i].vt); }), 'R2: added = exactly the Piotroski / value-trap step × 260/212 (vt flag kept)');
  const lo = -100 - 12 * XB, hi = 160 + 4 * XB;
  all(res.map(x => Math.abs(x.r.R2.min - lo) < 1e-12 && Math.abs(x.r.R2.max - hi) < 1e-12 && x.r.R2.start === 25), `R2: range −100 − 12 × 260/212 … 160 + 4 × 260/212 = ${lo.toFixed(3)} … ${hi.toFixed(3)}`);
  all(res.map(x => { const r = x.r.R2; return Math.abs(r.points - r.steps.reduce((t, s) => t + s.delta, 25)) < 1e-9 && r.score === clamp(Math.round((r.points - r.min) / (r.max - r.min) * 100)); }), 'R2: points = 25 + Σ, normalised over the new range');
  ok(res.some(x => x.r.R2.steps.some(s => s.vt)) && res.some(x => x.r.R2.steps.some(s => s.key === 'pio' && s.orig === 4)), 'fixture reaches the value-trap guard and the strong-F bonus');
  for (const [m, f] of [['R2lo', 0.6], ['R2hi', 1.4]]) all(res.map(x => { const r = x.r[m]; return Math.abs(r.min - (-100 - 12 * XB * f)) < 1e-9 && Math.abs(r.max - (160 + 4 * XB * f)) < 1e-9 && r.steps.filter(s => s.src === 'F').every(s => Math.abs(s.delta - s.orig * XB * f) < 1e-12); }), `${m}: factor × ${f}`);
}

// ════════ E — (25F + 10B)/35 unrounded; one merged list; today's Combined score ════════
{
  all(res.map(x => x.r.E.score === (25 * x.f.score + 10 * x.b.buffett) / 35 && x.r.E.scoreRounded === Math.round(x.r.E.score) && x.r.E.F === x.f.score && x.r.E.B === x.b.buffett), 'E: score = (25 × Fundamental + 10 × Buffett) ÷ 35, unrounded; scoreRounded = its rounding');
  ok(res.some(x => !Number.isInteger(x.r.E.score)), 'E: the score is not rounded inside the blend');
  all(res.map(x => { const want = new Set(x.f.steps.concat(x.b.steps).map(s => G('_fundsIdea')(s.label))); return x.r.E.steps.length === want.size && x.r.E.steps.every(s => want.has(s.key)); }), 'E: one step per idea of either score');
  all(res.map(x => x.r.E.steps.every(s => Math.abs(s.delta - s.parts.reduce((t, p) => t + p.delta * p.scale, 0)) < 1e-9 && s.parts.every(p => p.scale === (p.src === 'F' ? 1 : K)))), 'E: an idea\'s points = Fundamental points + 0.4 × 212/260 × Buffett points');
  all(res.map(x => x.r.E.steps.flatMap(s => s.parts).length === x.f.steps.length + x.b.steps.length), 'E: every step of both scores is in exactly one idea');
  // points / min / max describe the blend BEFORE the two scores' own rounding / clamping
  all(res.map(x => { const pF = x.f.steps.reduce((t, s) => t + s.delta, 50), pB = x.b.steps.reduce((t, s) => t + s.delta, 25), r = x.r.E;
    const blendU = (25 * (pF + 50) / 212 * 100 + 10 * (pB + 100) / 260 * 100) / 35;
    return Math.abs((r.points - r.min) / (r.max - r.min) * 100 - blendU) < 1e-9; }), 'E: (points − min) ÷ (max − min) × 100 = (25 × F + 10 × B) ÷ 35 before rounding');
  all(res.map(x => Math.abs(x.r.E.score - (x.r.E.points - x.r.E.min) / (x.r.E.max - x.r.E.min) * 100) <= 1.0 || x.f.score === 0 || x.f.score === 100 || x.b.buffett === 0 || x.b.buffett === 100), 'E: the score is within 1 point of the merged list (the two components\' rounding), unless a component is clamped');
  // today's Combined: E with weight 35 and Buffett 0 ≡ Fundamental 25 + Buffett 10 (default weights), on exact arithmetic.
  // The production blend rounds a float sum; at an exact .5 the float noise of a different sum can decide differently, so
  // this compares the exact rational value (integer weights) — the lab self-check (scripts/lab/fundamentals_test.js) runs
  // the engine's own blend on every stock-month.
  const C0 = G('normalizeScoreWeights')(), cw = G('_combinedWith');
  const R2n = rng(99);
  const exact = (c, W) => { let s = 0, t = 0; for (let i = 0; i < W.length; i++) if (W[i] > 0 && c[i] != null) { s += c[i] * W[i]; t += W[i]; } return t ? s / t : 50; };
  all(res.map(x => { const peg = Math.floor(R2n() * 101), dcfU = R2n() < 0.2 ? null : R2n() * 3 - 0.8, mom = R2n() < 0.1 ? null : Math.floor(R2n() * 101);
    const d = { fundamental: x.f.score, buffett: x.b.buffett, technical: 50, pegScore: peg, dcfUpside: dcfU, dcfMethod: 'DCF', momScore: mom };
    const today = cw(d, C0);
    const dv = dcfU == null ? null : G('dcfUpsideToScore')(dcfU);
    const vE = exact([x.r.E.score, null, null, peg, dv, mom], [35, 0, 0, 25, 15, 25]);
    const v0 = exact([x.f.score, null, x.b.buffett, peg, dv, mom], [25, 0, 10, 25, 15, 25]);
    return Math.abs(vE - v0) < 1e-9 && today === Math.floor(v0 + 0.5); }), 'E: with weight 35 / Buffett 0 the blend equals today\'s Combined (exact arithmetic; today\'s float blend rounds it the same way)');
  all(res.map(x => JSON.stringify(x.r.E.crit) === JSON.stringify(x.b.criteria)), 'E: crit = scoreBuffett criterion flags');
}

// ════════ Stock types ════════
{
  const one = (sector, patch, years) => { const d = mkStock(rng(31), 5000, { sector, years: years == null ? 5 : years, patch }); return { d, R1: FS(d, 'R1'), R2: FS(d, 'R2'), E: FS(d, 'E') }; };
  const st = (r, key) => r.steps.find(s => s.key === key);
  // bank: the Fundamental bank rules (D/E n/a +3, FCF not scored, Piotroski n/a) + Buffett liquidity n/a (no current ratio)
  const bk = one('Banking', { cr: null, de: null, fcf: null });
  eq([st(bk.R1, 'lev').raw, st(bk.R1, 'lev').delta, st(bk.R1, 'fcf').delta, st(bk.R1, 'pio').raw, st(bk.R1, 'liq').delta], ['N/A (bank)', 3, 0, 'N/A (financial co.)', 0], 'bank R1: D/E n/a +3, FCF 0, Piotroski n/a, liquidity n/a 0');
  eq([st(bk.R2, 'pio').delta, st(bk.R2, 'lev').label, bk.R2.crit.lowDebt, bk.R2.crit.goodLiquidity], [0, 'Debt / Equity Ratio', null, null], 'bank R2: Piotroski n/a 0 added; Buffett D/E n/a; crit n/a (not failed)');
  ok(st(bk.R1, 'dep') && st(bk.R1, 'dep').delta === 0, 'bank: depreciation book rule n/a → 0');
  const ins = one('Insurance', { cr: null });
  eq([st(ins.R1, 'pio').raw, st(ins.R1, 'fcf').raw], ['N/A (financial co.)', 'N/A (financial co.)'], 'insurer: Piotroski and FCF not scored');
  // REIT: Buffett's REIT thresholds (P/B 1.3, margin 35 %); Fundamental's dividend-payout rule skips REITs
  const re = one('REITs', { pb: 1.2, npm: 0.15, dy: 0.07, pe: 15 });
  eq([st(re.R2, 'pb').delta, st(re.R2, 'npm').delta], [6, -6], 'REIT R2: Buffett REIT thresholds (P/B 1.2 < 1.3 → +6; 15 % margin < 35 % → −6, a non-REIT +7)');
  ok(st(re.R1, 'div') && !/payout/.test(st(re.R1, 'div').why), 'REIT R1: no payout-ratio test on the dividend');
  // cyclical with ≥ 3 annual years → normalized P/E in both scores; with 2 years the cheap credit is withheld
  const cy = one('Petrochemicals', { pe: 5 });
  ok(/norm\./.test(st(cy.R1, 'pe').raw) && /norm\./.test(st(cy.R2, 'pe').raw), 'cyclical: P/E scored on the normalized P/E in R1 and R2');
  const cy2 = one('Petrochemicals', { pe: 5, pb: 3 }, 2);
  eq([st(cy2.R1, 'pe').delta, st(cy2.R2, 'pe').delta, cy2.R2.crit.reasonablePE], [0, 0, false], 'cyclical with 2 years: no cheap-P/E credit in either list');
  // negative equity: worst leverage band, no P/B / ROE credit — one step per idea
  const ne = one('Industrial', null, 4); ne.d.negEquity = true; ne.d.pb = null; ne.d.roe = null; ne.d.de = null;
  const n1 = FS(ne.d, 'R1'), n2 = FS(ne.d, 'R2'), nE = FS(ne.d, 'E');
  eq([st(n1, 'lev').delta, st(n1, 'pb').raw, st(n1, 'roe').delta, st(n2, 'lev').delta, st(n2, 'roe').delta, n2.crit.lowDebt], [-14, 'neg. equity', 0, -18, -5, false], 'negative equity: worst leverage band in both, no P/B / ROE credit');
  eq([st(nE, 'lev').parts.length, st(nE, 'pb').parts.length, st(nE, 'roe').parts.length], [2, 2, 2], 'negative equity E: each idea once, made of both scores\' steps');
  // no statements at all: still one list per mode, the book rules n/a (0), score defined
  const ns = one('Retail', null, 0);
  ok(['R1', 'R2', 'E'].every(m => Number.isFinite(ns[m].score)) && st(ns.R1, 'cons').delta === 0, 'no statements: scores defined, book rules n/a');
  // groups of the merged ideas
  eq(Object.fromEntries(cy.E.steps.map(s => [s.key, s.group])), Object.fromEntries(cy.E.steps.map(s => [s.key, G('_FUNDS_GROUP')[s.key]])), 'E: groups follow the idea');
  eq(['pe', 'pb', 'roe', 'npm', 'lev', 'liq', 'fcf', 'div', 'rg', 'eg', 'cons', 'dep', 'pio'].map(k => G('_FUNDS_GROUP')[k]).join(), 'valuation,valuation,profitability,profitability,balance,balance,cash,payout,growth,growth,quality,quality,quality', 'idea → group table');
}

// ════════ Labels → ideas (both scores' wordings of the same idea share a key) ════════
{
  const I = G('_fundsIdea');
  eq(['P/E Ratio', 'P/E Ratio (Price Discipline)', 'P/B Ratio', 'ROE', 'ROE (Return on Equity)', 'Net Margin', 'Net Profit Margin', 'Leverage', 'Debt/Equity', 'Leverage (D/E + capacity)', 'Debt / Equity Ratio', 'Debt capacity',
      'Liquidity (Current Ratio)', 'Free Cashflow', 'Dividend Yield', 'Dividend & Capital Return', 'Revenue Growth', 'Revenue Growth Trend', 'Earnings Growth', 'Earnings Consistency (book)',
      'Depreciation < 10% of gross profit (book)', 'Piotroski F-score', 'Value-trap guard', 'Gross margin ≥ 40% and stable (book)'].map(I),
     ['pe', 'pe', 'pb', 'roe', 'roe', 'npm', 'npm', 'lev', 'lev', 'lev', 'lev', 'lev', 'liq', 'fcf', 'div', 'div', 'rg', 'rg', 'eg', 'cons', 'dep', 'pio', 'pio', 'x:Gross margin ≥ 40% and stable (book)'], 'every step label of both scores maps to its idea');
  let threw = false; try { FS(STOCKS[0], 'X'); } catch (e) { threw = /mode/.test(e.message); }
  ok(threw, 'an unknown mode throws');
}

console.log(`fundamentals tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
export default { passed, failed };
