#!/usr/bin/env node
// Unit tests for the ONE "Fundamentals" component ON SCREEN (TASI_Dashboard.html, 2026-12-17): the owner's merge of the
// Fundamental and Buffett criteria, kept as the EXACT merge (scripts/lab/fundamentals_results.md, decision E) — the scoring
// is unchanged, the user sees one score, one tab, one column, one slider. The REAL page functions run in an isolated vm.
// Checked: _fundsScore = scoreFundamentals mode E at the default weights and = the user-ratio blend otherwise (missing parts,
// zero weights); scoreFundamentals E with {wF, wB} (default output unchanged, pts on the 0–100 scale add up); _fundsView (one
// list, groups, top 3 / bottom 3, built from the stock's own steps); _combinedParts (Σ contributions = Combined); the slider
// split (ratio kept, 0/0 → 25 : 10); weights shown as 5 components; tab aliases buffett / guru → the Fundamentals tab; the
// column-preference migration; the Score Breakdown summary card; the Fundamentals tab's sections; markup / wiring checks.
// Run: node tests/fundamentals_view.test.mjs — also imported by tests/run_tests.mjs.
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
  const TIPS = { funds: 'tip', moat: 'tip' };
  function T(k) { return TIPS[k] ? 'data-tip="' + TIPS[k] + '"' : ''; }
  // the guru checks and the Piotroski card have their own tests (guru_view, run_tests); stubs mark where they go
  function _guruTabHTML(d) { return '<div id="gu-tab">GURU ' + d.ticker + '</div>'; }
  function _piotroskiCard(d) { return '<div class="secl">PIOTROSKI ' + d.ticker + '</div>'; }
`, ctx);
for (const re of [/const _ROE_THRESH_BF = \{[^\n]*\};/, /const _DE_TOLERANCE = \{[\s\S]*?\};/, /const _CYCLICAL_SCORE = new Set\([\s\S]*?\);/,
                  /^const WEIGHT_KEYS += [^\n]+;$/m, /^const _DEFAULT_SCORE_WEIGHTS = [^\n]+;$/m, /^const _BOOK_POINTS = [^\n]+;$/m, /^const _BOOK_STEP_TXT = \{[\s\S]*?\n\};$/m,
                  /^const _FUNDS_F = [^\n]+;$/m, /^const _FUNDS_ADD = [^\n]+?;/m, /^const _FUNDS_R1_ADD = [^\n]+;$/m, /^const _FUNDS_GROUP = \{[\s\S]*?\};$/m,
                  /^const _FUNDS_NAME = \{[\s\S]*?\};$/m, /^const _FUNDS_GROUPS = \[[\s\S]*?\]\];$/m, /^const _WSHOW_LABELS = [^\n]+;$/m,
                  /^const _TAB_ALIAS = \{[\s\S]*?\};$/m, /^const TABLE_COLS = \[[\s\S]*?\n\];/m, /^const TABLE_COLS_LEGACY = [^;\n]+;/m]) {
  const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx);
}
const FNS = ['_num', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowTime', '_yearsBetween', '_sameQtrLastYearIdx', '_isSemiAnnualRows', '_ttmSum',
  '_normalizedEarnings', '_peUnreliable', '_cycProfitUnreliable', '_withholdCheapCredit', '_cycleMetrics', '_piotroski', '_bookYears', '_buffettBook',
  '_debtMetrics', '_ndEbitdaTier', '_coverTier', '_leverageCapacity', '_levCapText', '_levCapDetail',
  'scoreFundamental', 'scoreBuffett', 'normalizeScoreWeights', 'calcCombined', '_combinedWith', 'dcfUpsideToScore', 'escapeHTML', 'sc',
  '_fundsIdea', '_fundsAddRange', 'scoreFundamentals',
  '_fundsW', '_fundsScoreOf', '_fundsScore', '_fundsShown', '_fundsTxt', '_fundsView', '_combinedParts', '_fundsSplit', '_weightsShowKey', '_fundsSplitTxt', '_weightsPctKey',
  '_fundsSummaryHTML', '_fundsRowHTML', '_fundsChecklist', 'buildFundamentals', '_tabAlias', '_parseTableCols', '_tableColsStored', '_fundsSliderInput'];
for (const fn of FNS) vm.runInContext(extractFunction(fn), ctx);
const G = n => vm.runInContext(n, ctx);
const SF = G('scoreFundamental'), SB = G('scoreBuffett'), FS = G('scoreFundamentals');
const setW = w => vm.runInContext(`SCORE_WEIGHTS = ${JSON.stringify(w)};`, ctx);
const W0 = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 };

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const good = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-9
    : Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (good) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const ok = (c, label) => eq(!!c, true, label);
function all(list, label) { const bad = list.map((x, i) => x === true ? null : i).filter(i => i != null); eq(bad.length ? bad.slice(0, 3) : 0, 0, label); }

// ════════ Synthetic stocks (seeded; same generator idea as tests/fundamentals.test.mjs) — scored like the page stores them ════════
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const SECTORS = ['Banking', 'Insurance', 'REITs', 'Petrochemicals', 'Building Materials', 'Energy', 'Utilities', 'Retail', 'Industrial', 'Telecom', 'Healthcare', 'Real Estate', 'Consumer'];
function mkStock(R, i, force) {
  const pick = a => a[Math.floor(R() * a.length)], maybe = (p, f) => (R() < p ? null : f());
  const sector = (force && force.sector) || pick(SECTORS), nY = (force && force.years != null) ? force.years : pick([0, 2, 3, 4, 5, 5]);
  const negEquity = R() < 0.05, base = 1e8 * (1 + R() * 50), is = [], bs = [], cf = [];
  for (let y = 0; y < nY; y++) {
    const fy = 2025 - y, rev = base * (1 + (R() - 0.4) * 0.5), ni = rev * (R() * 0.4 - 0.08), op = rev * (R() * 0.3 - 0.05);
    is.push({ fiscal_date: `${fy}-12-31`, revenue: rev, net_income: ni, gross_profit: maybe(0.2, () => rev * (0.1 + R() * 0.6)), operating_income: op, ebitda: maybe(0.15, () => op + rev * R() * 0.12), interest_expense: maybe(0.2, () => -rev * R() * 0.05), eps: ni / 1e8 });
    const ta = rev * (1 + R() * 3), te = negEquity && y === 0 ? -ta * 0.1 : ta * (0.2 + R() * 0.6);
    bs.push({ fiscal_date: `${fy}-12-31`, total_assets: ta, total_equity: te, total_liabilities: ta - te, current_assets: maybe(0.2, () => ta * R() * 0.5), current_liabilities: maybe(0.2, () => ta * R() * 0.4),
              long_term_debt: maybe(0.25, () => ta * R() * 0.4), short_term_debt: maybe(0.3, () => ta * R() * 0.1), cash_and_equivalents: maybe(0.2, () => ta * R() * 0.2), ordinary_shares_number: 1e8 });
    const ocf = rev * (R() * 0.4 - 0.1), cap = -rev * R() * 0.2;
    cf.push({ fiscal_date: `${fy}-12-31`, operating_activities: ocf, capital_expenditure: cap, free_cash_flow: ocf + cap, dividends_paid: maybe(0.3, () => -Math.abs(ni) * R() * 0.8) });
  }
  const price = 5 + R() * 100;
  const d = { ticker: `${1000 + i}.SR`, name: `Co ${i}`, sector, isReit: sector === 'REITs', price, sharesOutstanding: 1e8, mktCap: price * 1e8, negEquity,
    pe: maybe(0.1, () => R() < 0.12 ? -(R() * 30) : 1 + R() * 70), pb: negEquity ? null : maybe(0.1, () => 0.2 + R() * 9), roe: negEquity ? null : maybe(0.1, () => R() * 0.6 - 0.15),
    npm: maybe(0.1, () => R() * 0.6 - 0.15), de: negEquity ? null : maybe(0.25, () => R() * 350), dy: maybe(0.15, () => R() < 0.2 ? 0 : R() * 0.11),
    fcf: maybe(0.2, () => R() < 0.7), rg: maybe(0.1, () => R() * 0.6 - 0.25), eg: maybe(0.25, () => R() * 1.2 - 0.5), cr: maybe(0.2, () => 0.3 + R() * 3.5),
    rawTwelveData: nY ? { annual: { is, bs, cf } } : null,
    technical: Math.floor(R() * 101), pegScore: R() < 0.05 ? null : Math.floor(R() * 101), dcfUpside: R() < 0.2 ? null : R() * 3 - 0.8, dcfMethod: R() < 0.1 ? 'P/E Est.' : 'Composite',
    momScore: R() < 0.1 ? null : Math.floor(R() * 101) };
  // what the page stores (applyDerivedMetrics / recompute): the two parts, their steps and the Buffett criterion flags
  const f = SF(d), b = SB(d);
  Object.assign(d, { fundamental: f.score, fundSteps: f.steps, buffett: b.buffett, criteria: b.criteria, buffSteps: b.steps });
  return d;
}
vm.runInContext(`sectorMedianPE = { Retail: 18, Industrial: 15, Banking: 11, Telecom: 16 }; sectorMedianNormPE = { Petrochemicals: 14 };`, ctx);
const R = rng(20261217);
const STOCKS = [];
for (let i = 0; i < 400; i++) STOCKS.push(mkStock(R, i));
for (const s of ['Banking', 'Insurance', 'REITs', 'Petrochemicals']) for (let j = 0; j < 10; j++) STOCKS.push(mkStock(R, 600 + STOCKS.length, { sector: s, years: 5 }));
const deep = o => JSON.parse(JSON.stringify(o));

// ════════ 1) The Fundamentals score: = mode E at the default weights, = the user-ratio blend otherwise ════════
{
  setW(W0);
  const fsc = G('_fundsScore');
  all(STOCKS.map(d => fsc(d) === FS(d, 'E').score), 'default weights: _fundsScore ≡ scoreFundamentals(d, "E").score — (25 × Fundamental + 10 × Buffett) ÷ 35, bit for bit');
  all(STOCKS.map(d => G('_fundsShown')(d) === Math.round(FS(d, 'E').score)), 'what the screen shows = Math.round of it');
  for (const w of [{ fundamental: 30, buffett: 35 }, { fundamental: 25, buffett: 0 }, { fundamental: 0, buffett: 20 }, { fundamental: 18.461538461538462, buffett: 21.53846153846154 }]) {
    const W = Object.assign({}, W0, w);
    all(STOCKS.map(d => { const v = fsc(d, W), want = (w.fundamental * d.fundamental + w.buffett * d.buffett) / (w.fundamental + w.buffett); return Math.abs(v - want) < 1e-12; }), `user ratio ${w.fundamental} : ${w.buffett} → (wF × F + wB × B) ÷ (wF + wB)`);
    all(STOCKS.map(d => Math.abs(fsc(d, W) - FS(d, 'E', { wF: w.fundamental, wB: w.buffett }).score) < 1e-12), `… = scoreFundamentals E with the same {wF, wB} (${w.fundamental} : ${w.buffett})`);
  }
  const of = G('_fundsScoreOf');
  eq([of(60, null, 25, 10), of(null, 40, 25, 10), of(null, null, 25, 10), of(undefined, NaN, 25, 10)], [60, 40, null, null], 'one part missing → the other; both missing (or not numbers) → null');
  eq([of(60, 40, 0, 0), of(60, 40, -5, 0)], [50, 50], 'both weights 0 (Fundamentals not in Combined) → the plain average, for display');
  eq(of(60, 40, 25, 10), (25 * 60 + 10 * 40) / 35, 'unrounded (57.142…)');
  eq(fsc(null), null, 'no stock → null');
  eq(JSON.stringify(G('_fundsW')({ fundamental: '30', buffett: -1 })), JSON.stringify({ wF: 30, wB: 0, w: 30 }), '_fundsW: numbers ≥ 0 only');
  eq([G('_fundsTxt')(57.14), G('_fundsTxt')(57.04), G('_fundsTxt')(null)], ['57.1', '57', '—'], '_fundsTxt: one decimal, whole numbers plain');
}

// ════════ 2) scoreFundamentals E with the user's ratio: default unchanged; pts on the 0–100 scale add up ════════
{
  all(STOCKS.map(d => { const a = FS(d, 'E'), b = FS(d, 'E', { wF: 25, wB: 10 }); return JSON.stringify(a) === JSON.stringify(b); }), 'opt {wF: 25, wB: 10} ≡ no opt (the Recommended split is the default)');
  all(STOCKS.map(d => { const a = FS(d, 'E'); return a.wF === 25 && a.wB === 10 && Math.abs(a.aF - 25 / 35) < 1e-15 && Math.abs(a.aB - 10 / 35) < 1e-15; }), 'default: aF = 25/35, aB = 10/35');
  // every step's pts = its parts' points on the Fundamentals scale; base + Σ pts = the blend before each part's rounding / clamping
  const unr = (d, wF, wB) => { const pF = SF(d).steps.reduce((t, s) => t + s.delta, 50), pB = SB(d).steps.reduce((t, s) => t + s.delta, 25); return (wF * (pF + 50) / 212 * 100 + wB * (pB + 100) / 260 * 100) / (wF + wB); };
  for (const [wF, wB] of [[25, 10], [30, 35], [10, 0], [7, 3]]) {
    all(STOCKS.map(d => { const E = FS(d, 'E', { wF, wB }); return Math.abs(E.base + E.steps.reduce((t, s) => t + s.pts, 0) - unr(d, wF, wB)) < 1e-9; }), `${wF} : ${wB} — base + Σ pts = (wF × F + wB × B) ÷ (wF + wB) before the parts' rounding`);
    all(STOCKS.map(d => FS(d, 'E', { wF, wB }).steps.every(s => Math.abs(s.pts - s.parts.reduce((t, p) => t + p.pts, 0)) < 1e-12 && s.parts.every(p => Math.abs(p.pts - (p.src === 'F' ? wF / (wF + wB) / 212 : wB / (wF + wB) / 260) * 100 * p.delta) < 1e-12))),
        `${wF} : ${wB} — each idea's pts = Σ of its parts (aF × δ × 100/212, aB × δ × 100/260)`);
    if (wF > 0) all(STOCKS.map(d => { const E = FS(d, 'E', { wF, wB }); return Math.abs((E.points - E.min) / (E.max - E.min) * 100 - unr(d, wF, wB)) < 1e-9; }), `${wF} : ${wB} — the points / min / max view still describes the same blend`);
  }
  eq(FS(STOCKS[3], 'E', { wF: 25, wB: 10 }).base, 25 / 35 * 100 * 100 / 212 + 10 / 35 * 125 * 100 / 260, 'base = the neutral start on the 0–100 scale (≈ 47.4)');
  const d = STOCKS[5];
  const b0 = FS(d, 'E', { wF: 0, wB: 20 });
  eq([b0.score, b0.aF, b0.steps.filter(s => s.parts.some(p => p.src === 'F')).every(s => s.parts.filter(p => p.src === 'F').every(p => p.scale === 0 && p.pts === 0))], [d.buffett, 0, true], 'Fundamental weight 0 → the Buffett part alone; Fundamental steps count 0');
  const z = FS(d, 'E', { wF: 0, wB: 0 });
  eq([z.score, z.aF, z.aB], [(d.fundamental + d.buffett) / 2, 0.5, 0.5], 'both weights 0 → equal split (display)');
  const nb = FS(d, 'E', { fRes: { score: d.fundamental, steps: d.fundSteps }, bRes: { buffett: null, criteria: {}, steps: d.buffSteps } });
  eq([nb.score, nb.aB], [d.fundamental, 0], 'Buffett part missing (no data) → the Fundamental part alone, its steps count 0');
  const nn = FS(d, 'E', { fRes: { score: null, steps: [] }, bRes: { buffett: null, criteria: {}, steps: [] } });
  eq([nn.score, nn.scoreRounded], [null, null], 'both parts missing → null');
}

// ════════ 3) _fundsView — one list from the stock's OWN stored steps, groups, top 3 / bottom 3 ════════
{
  setW(W0);
  const V = STOCKS.map(d => ({ d, v: G('_fundsView')(d) }));
  const order = G('_FUNDS_GROUPS').map(g => g[0]);
  all(V.map(({ d, v }) => v.score === G('_fundsScore')(d) && v.shown === G('_fundsShown')(d)), 'score / shown = the Fundamentals score on screen');
  all(V.map(({ v }) => { const k = v.items.map(i => i.key); return new Set(k).size === k.length; }), 'each idea once');
  all(V.map(({ v }) => v.groups.every((g, i) => g.items.length && (i === 0 || order.indexOf(v.groups[i - 1].key) < order.indexOf(g.key))) && v.groups.reduce((t, g) => t + g.items.length, 0) === v.items.length), 'groups in the fixed order (Valuation … Quality), none empty, every item in one group');
  all(V.map(({ v }) => v.pos.length <= 3 && v.neg.length <= 3 && v.pos.every(i => i.pts >= 0.05) && v.neg.every(i => i.pts <= -0.05)), 'at most 3 positive and 3 negative criteria, neutral ones left out');
  all(V.map(({ v }) => { const p = v.items.filter(i => i.pts >= 0.05).map(i => i.pts).sort((a, b) => b - a).slice(0, 3), n = v.items.filter(i => i.pts <= -0.05).map(i => i.pts).sort((a, b) => a - b).slice(0, 3);
    return JSON.stringify(v.pos.map(i => i.pts)) === JSON.stringify(p) && JSON.stringify(v.neg.map(i => i.pts)) === JSON.stringify(n); }), 'top 3 = the biggest positive points, bottom 3 = the biggest negative points, in order');
  all(V.map(({ d, v }) => v.items.reduce((t, i) => t + i.parts.length, 0) === d.fundSteps.length + d.buffSteps.length), 'every stored step of both parts is in exactly one criterion (built from d.fundSteps / d.buffSteps)');
  all(V.map(({ d, v }) => v.items.every(i => i.raw === (i.parts.find(p => p.src === 'F') || i.parts[0]).raw)), 'a criterion shows the Fundamental rule\'s value when it has one');
  all(V.map(({ d, v }) => JSON.stringify(v.crit) === JSON.stringify(d.criteria) && v.moat === !!d.criteria.hasMoat), 'criterion flags + moat = the stored Buffett flags');
  ok(V.some(({ v }) => v.items.some(i => i.key === 'pio' && i.vt && /Value-trap/.test(i.name))), 'a value-trap step is named "Value-trap guard (Piotroski)"');
  // the view never touches the stock
  const d = STOCKS[7], snap = JSON.stringify(d); G('_fundsView')(d); G('_fundsSummaryHTML')(d); G('buildFundamentals')(d);
  eq(JSON.stringify(d), snap, 'rendering leaves the stock object unchanged');
  // stored steps win over a fresh scoring (what is on screen = what Combined used)
  const d2 = Object.assign({}, STOCKS[11], { fundamental: 99, fundSteps: [{ label: 'P/E Ratio', raw: 'x', delta: 7, why: 'w', detail: '' }] });
  const v2 = G('_fundsView')(d2);
  eq([v2.F, v2.items.find(i => i.key === 'pe').parts.find(p => p.src === 'F').delta], [99, 7], 'uses the stored part score and steps, not a re-scoring');
}

// ════════ 4) _combinedParts — the user-facing components add up to the Combined score ════════
{
  const cp = G('_combinedParts'), cw = G('_combinedWith');
  const exact = (d, W) => { const raw = {}; let tot = 0; for (const k of G('WEIGHT_KEYS')) { raw[k] = W[k] > 0 ? W[k] : 0; tot += raw[k]; }
    const v = { fundamental: d.fundamental, technical: d.technical, buffett: d.buffett, peg: d.pegScore, dcf: (raw.dcf > 0 && d.dcfUpside != null && d.dcfMethod !== 'P/E Est.') ? G('dcfUpsideToScore')(d.dcfUpside) : null, momentum: raw.momentum > 0 ? d.momScore : null };
    let s = 0, t = 0; for (const k in raw) if (raw[k] > 0 && v[k] != null) { s += v[k] * raw[k]; t += raw[k]; } return t ? s / t : null; };
  for (const W of [W0, { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }, { fundamental: 0, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }, { fundamental: 25, technical: 10, buffett: 0, peg: 0, dcf: 40, momentum: 25 }]) {
    setW(W);
    const nW = G('normalizeScoreWeights')();
    const res = STOCKS.map(d => ({ d, P: cp(d), want: exact(d, W), comb: cw(d, nW) }));
    all(res.map(({ P, want }) => Math.abs(P.total - want) < 1e-9), `${G('_weightsPctKey')(W)}: Σ contributions = the Combined score before rounding (exact arithmetic)`);
    all(res.map(({ P, comb, want }) => Math.round(P.total) === comb || Math.abs(want % 1 - 0.5) < 1e-9), `${G('_weightsPctKey')(W)}: Math.round(Σ) = the page's Combined (except exact .5 ties, where float noise decides)`);
    all(res.map(({ P }) => Math.abs(P.avail.reduce((t, p) => t + p.share, 0) - 1) < 1e-12 && P.parts.every(p => p.key !== 'buffett' && p.key !== 'fundamental')), `${G('_weightsPctKey')(W)}: shares of the components with a value sum to 1; no separate Fundamental / Buffett parts`);
    all(res.map(({ d, P }) => { const f = P.parts.find(p => p.key === 'funds'); return !f || f.v == null || Math.abs(f.v - G('_fundsScore')(d)) < 1e-9; }), `${G('_weightsPctKey')(W)}: the Fundamentals component's value = _fundsScore`);
  }
  setW(W0);
  const d = Object.assign({}, STOCKS[0], { momScore: null });
  const P = cp(d);
  eq([P.parts.map(p => p.key).join(), P.left.map(p => p.key).join()], ['funds,peg,dcf,momentum', 'momentum'], 'default weights: Fundamentals, PEG, Fair value, Momentum (Technical 0 left out of the list); no momentum → "left out"');
  eq(P.parts[0].pct, 35 / 100, 'Fundamentals weight = 25 + 10 of 100');
  setW({ fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 0 });
  eq(cp(STOCKS[0]).total, null, 'all weights 0 → nothing to add up');
  setW(W0);
}

// ════════ 5) Settings: ONE Fundamentals slider keeps the Fundamental : Buffett ratio ════════
{
  const sp = G('_fundsSplit');
  eq(JSON.stringify(sp(35, { fundamental: 25, buffett: 10 })), JSON.stringify({ fundamental: 25, buffett: 10 }), '35 with 25 : 10 → 25 / 10 exactly');
  const s = sp(40, { fundamental: 30, buffett: 35 });
  ok(Math.abs(s.fundamental + s.buffett - 40) < 1e-12 && Math.abs(s.fundamental / s.buffett - 30 / 35) < 1e-12, 'Classic 30 : 35 moved to 40 → 18.46 / 21.54 (ratio kept)');
  eq(JSON.stringify(sp(20, { fundamental: 0, buffett: 0 })), JSON.stringify({ fundamental: 20 * 25 / 35, buffett: 20 * 10 / 35 }), 'both 0 and raised → the Recommended split 25 : 10');
  eq(JSON.stringify(sp(0, { fundamental: 25, buffett: 10 })), JSON.stringify({ fundamental: 0, buffett: 0 }), 'moved to 0 → both 0');
  eq(JSON.stringify(sp(50, { fundamental: 0, buffett: 10 })), JSON.stringify({ fundamental: 0, buffett: 50 }), 'a one-sided ratio stays one-sided');
  // the real slider handler on a tiny fake DOM (hidden part inputs + the slider)
  const el = { 'ws-fundamental': { value: '30' }, 'ws-buffett': { value: '35' }, 'wv-funds': { textContent: '' } };
  vm.runInContext('var document = { getElementById: id => __el[id] || null }; var updateWeightTotal = () => { __upd++; };', Object.assign(ctx, { __el: el, __upd: 0 }));
  G('_fundsSliderInput')({ value: '40' });
  ok(Math.abs(+el['ws-fundamental'].value + +el['ws-buffett'].value - 40) < 1e-12 && Math.abs(+el['ws-fundamental'].value / +el['ws-buffett'].value - 30 / 35) < 1e-12 && el['wv-funds'].textContent === '40%' && ctx.__upd === 1,
     'slider input → the hidden parts keep 30 : 35, label 40%, totals repainted');
  G('_fundsSliderInput')({ value: '0' }); G('_fundsSliderInput')({ value: '35' });
  eq([+el['ws-fundamental'].value, +el['ws-buffett'].value], [25, 10], 'dragged to 0 and back up → 25 : 10');
  // weights shown as the 5 components (+ the split when it is not 25 : 10)
  const k = G('_weightsShowKey'), t = G('_fundsSplitTxt');
  eq([k(W0), k({ fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }), k({})], ['35/0/25/15/25', '65/20/15/0/0', null], 'weights shown as Fundamentals/Tech/PEG/Fair value/Momentum');
  eq(G('_WSHOW_LABELS'), 'Fundamentals/Tech/PEG/Fair value/Momentum', 'label list');
  eq([t(W0), t({ fundamental: 50, buffett: 20 }), t({ fundamental: 0, buffett: 0 })], ['', '', ''], 'the 25 : 10 ratio (any size) or no Fundamentals weight → no split note');
  ok(/30 Fundamental part \+ 35 Buffett part/.test(t({ fundamental: 30, buffett: 35 })), 'another ratio → "Fundamentals = 30 Fundamental part + 35 Buffett part"');
  const rw = extractFunction('renderWeightsUI');
  ok(/<input type="hidden" id="ws-fundamental"/.test(rw) && /<input type="hidden" id="ws-buffett"/.test(rw) && /\{k:'funds',\s+label:'Fundamentals', tip:'funds', max:100\}/.test(rw) && !/\{k:'buffett'/.test(rw) && !/\{k:'fundamental'/.test(rw),
    'Settings: ONE visible Fundamentals slider; the two parts are hidden inputs (saveScoreWeights / presets keep reading ws-fundamental / ws-buffett)');
  ok(/_fundsSliderInput\(this\)/.test(rw), 'the Fundamentals slider runs the ratio-keeping handler');
  const sw = extractFunction('_setWeightSliders');
  ok(/k === 'fundamental' \|\| k === 'buffett'\) \? raw/.test(sw) && /ws-funds/.test(sw), 'presets: exact part values + the Fundamentals slider = their sum');
}

// ════════ 6) Stock page: ONE Fundamentals tab; old links buffett / guru open it at their section ════════
{
  const al = G('_tabAlias');
  eq([al('buffett'), al('guru'), al('piotroski'), al('book'), al('criteria')].map(a => a.tab + '#' + a.anchor), ['fundamentals#fu-checklist', 'fundamentals#fu-guru', 'fundamentals#fu-pio', 'fundamentals#fu-checklist', 'fundamentals#fu-criteria'], 'aliases → the Fundamentals tab + section');
  eq([al('overview'), al('fundamentals'), al('chart'), al('constructor'), al('toString')].map(a => a.tab + '#' + a.anchor), ['overview#null', 'fundamentals#null', 'chart#null', 'constructor#null', 'toString#null'], 'other tabs unchanged (no prototype keys)');
  const shell = extractFunction('_renderModalShell');
  const tabs = [...shell.matchAll(/<div class="tab[^"]*" id="tab-([a-z]+)"/g)].map(m => m[1]);
  eq(tabs, ['overview', 'breakdown', 'quarterly', 'annual', 'fundamentals', 'chart', 'dcf'], 'the stock page tabs: … Annual, Fundamentals, Chart … (no Buffett, no Guru)');
  const sw = extractFunction('switchTab');
  ok(/const _al=_tabAlias\(tab\); tab=_al\.tab;/.test(sw) && /if\(_al\.anchor\) _tabGoTo\(_al\.anchor\);/.test(sw), 'switchTab resolves the alias first and scrolls to the section');
  ok(!/tab==="buffett"|tab==="guru"/.test(sw) && /tab==="fundamentals"[\s\S]*?body\.innerHTML=buildFundamentals\(d\);/.test(sw), 'no Buffett / Guru branches left; the Fundamentals branch renders fresh');
  ok(/el\.tagName === 'DETAILS'\) el\.open = true/.test(extractFunction('_tabGoTo')), 'a collapsed section (the guru checks) is opened when linked to');
}

// ════════ 7) The Fundamentals tab: header, one criteria list, checklist, book, Piotroski, guru — in that order ════════
{
  setW(W0);
  const bf = G('buildFundamentals');
  for (const d of [STOCKS[0], STOCKS.find(x => x.sector === 'Banking'), STOCKS.find(x => x.sector === 'REITs'), STOCKS.find(x => !x.rawTwelveData)]) {
    const h = bf(d), V = G('_fundsView')(d);
    const pos = ['id="fu-head"', 'id="fu-criteria"', 'id="fu-checklist"', 'id="fu-pio"', 'id="fu-guru"'].map(s => h.indexOf(s));
    ok(pos.every((p, i) => p >= 0 && (i === 0 || p > pos[i - 1])), `${d.sector}${d.rawTwelveData ? '' : ' (no statements)'}: sections in order — score, criteria, checklist, Piotroski, guru`);
    ok(h.includes(`>${V.shown}<span class="fu-of">/100</span>`), `${d.sector}: header shows the Fundamentals score ${V.shown}`);
    eq((h.match(/<div class="fu-row" data-k="/g) || []).length, V.items.length, `${d.sector}: one row per criterion (${V.items.length})`);
    const ck = [...h.matchAll(/data-crit="([^"]+)" data-state="([a-z]+)"/g)], C = G('_fundsChecklist')(d), extra = G('_buffettBook')(d).filter(b => !b.scored);
    eq([ck.length, new Set(ck.map(m => m[1])).size], [12 + extra.length, 12 + extra.length], `${d.sector}: ONE Buffett checklist — 12 scored rules + ${extra.length} for information, each once`);
    eq([C.passed, C.nAss, C.nCrit], [ck.filter(m => m[2] === 'pass').length, ck.filter(m => m[2] !== 'na').length, ck.length], `${d.sector}: the count is what the list shows`);
    eq((h.match(/counts in the score/g) || []).length, 12, `${d.sector}: the 12 scored rules are marked`); ok(!/Book checklist|Quality checklist/.test(h), `${d.sector}: no second checklist left`);
    ok(/<details class="fu-sec" id="fu-guru">[\s\S]*GURU /.test(h) && /<div id="fu-pio">[\s\S]*PIOTROSKI /.test(h), `${d.sector}: guru checks (collapsible) and Piotroski inside the tab`);
    ok(/35% of Combined/.test(h) && (V.moat ? /✓ Durable moat candidate/.test(h) : /No confirmed moat/.test(h)), `${d.sector}: weight in Combined + moat badge`);
  }
  const evil = Object.assign({}, STOCKS[1], { fundSteps: STOCKS[1].fundSteps.map(s => Object.assign({}, s, { raw: '<img src=x onerror=alert(1)>', why: '<b>x</b>' })) });
  ok(!/<img|<b>x<\/b>/.test(bf(evil)), 'step text is escaped');
}

// ════════ 8) Score Breakdown: ONE Fundamentals summary card (top 3 + bottom 3 + link) ════════
{
  setW(W0);
  const card = G('_fundsSummaryHTML');
  all(STOCKS.map(d => { const ks = [...card(d).matchAll(/class="sb-row fu-sb-row" data-k="([^"]+)"/g)].map(m => m[1]), V = G('_fundsView')(d);
    return JSON.stringify(ks) === JSON.stringify(V.pos.concat(V.neg).map(i => i.key)); }), 'card rows = the 3 biggest positive then the 3 biggest negative criteria, on every stock');
  const d = STOCKS[0], h = card(d), V = G('_fundsView')(d);
  ok(h.includes('Fundamentals Score') && h.includes(`${V.shown}/100`) && h.includes(`All ${V.items.length} criteria → Fundamentals tab`) && /onclick="switchTab\('criteria'\)"/.test(h), 'card: score, link to every criterion on the Fundamentals tab');
  {
    const P = G('_combinedParts')(d), f = P.parts.find(p => p.key === 'funds');
    ok(h.includes(`weight 35% of Combined · adds ${f.c.toFixed(1)} to Combined`), 'card: weight and contribution to Combined (no Combined field yet → "to Combined")');
    const dc = Object.assign({}, d, { combined: G('calcCombined')(d) });
    ok(card(dc).includes(`adds ${f.c.toFixed(1)} of ${dc.combined}`), 'card: … "adds x of <Combined>" for a scored stock');
  }
  const bd = extractFunction('buildBreakdown');
  ok(/\$\{_fundsSummaryHTML\(d, CP\)\}/.test(bd) && !/"Buffett Score"/.test(bd) && !/"Fundamental Score"/.test(bd), 'Score Breakdown: the summary card replaces the separate Fundamental and Buffett cards');
  ok(/const CP=_combinedParts\(d\);/.test(bd), 'the formula is built from _combinedParts (Fundamentals = one component)');
}

// ════════ 9) Everywhere else: one Fundamentals ════════
{
  const ov = extractFunction('buildOverview');
  ok(/_fundsShown\(d\)/.test(ov) && !/<div class="slbl">Buffett<\/div>/.test(ov) && !/<div class="slbl">Fundamental<\/div>/.test(ov) && !/_piotroskiCard\(d\)/.test(ov), 'Overview: one Fundamentals card (no Fundamental / Buffett cards; Piotroski moved to the Fundamentals tab)');
  ok(/_combinedParts\(d\)/.test(ov) && !/WEIGHT_LABELS\[k\]/.test(ov), 'Overview Combined line: user-facing components');
  ok(/\['Fundamentals', 'funds', fs\]/.test(extractFunction('_stockOpportunity')), 'radar "Made of": Fundamentals');
  ok(/'Fundamentals Score'/.test(extractFunction('showComparePanel')) && !/'Buffett Score'/.test(extractFunction('showComparePanel')), 'compare panel: one Fundamentals row');
  ok(/Fundamentals Rank/.test(extractFunction('buildPeerComparison')) && !/Buffett Rank/.test(extractFunction('buildPeerComparison')), 'sector comparison: Fundamentals rank');
  ok(/card-l">Fundamentals</.test(extractFunction('printReport')) && !/card-l">Buffett</.test(extractFunction('printReport')), 'printable report: Fundamentals card');
  ok(/funds:\s+'Fundamentals score \(0–100\): ONE score/.test(html) && !/^\s+buffett_score:/m.test(html), 'TIPS: one Fundamentals explanation');
  // column-preference migration (details in tests/table_cols.test.mjs)
  const keys = G('TABLE_COLS').map(c => c.k);
  eq([G('_parseTableCols')('{"v":1,"hidden":["fu","bu"]}', keys), G('_parseTableCols')('{"v":1,"hidden":["fu"]}', keys), G('_tableColsStored')(['fs'])], [['fs'], [], ['fs', 'fu', 'bu']], 'column prefs: both old score columns hidden → Fundamentals hidden; saved additively');
  // nothing the scoring / feeds read changed
  eq(G('WEIGHT_KEYS'), ['fundamental', 'technical', 'buffett', 'peg', 'dcf', 'momentum'], 'WEIGHT_KEYS unchanged (signals.json comp, backtest, app)');
  eq(G('_DEFAULT_SCORE_WEIGHTS'), W0, 'default weights unchanged');
  ok(/\{ w: nW\.fundamental, v: d\.fundamental \},[\s\S]*\{ w: nW\.buffett,\s+v: d\.buffett\s+\},/.test(extractFunction('_combinedWith')), 'the Combined blend still uses the two parts');
}

console.log(`fundamentals view tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
export default { passed, failed };
