// Full review #3, batch A (2026-12-22): earnings to ordinary shareholders (SEC), the "profit is not from the business" warning,
// radar vs Strategy card, no buy / sell chip for untested asset timing, loading state, realistic return sentence.
// Run alone: node tests/earnings_quality.test.mjs (also imported by run_tests). Real page functions in a vm.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const src = fs.readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.search(new RegExp('(?:async )?function ' + n + '\\(')); if (i < 0) throw new Error('missing ' + n); let p = src.indexOf('(', i), d = 0, k = p;
  for (; k < src.length; k++) { if (src[k] === '(') d++; else if (src[k] === ')' && --d === 0) break; }
  let j = src.indexOf('{', k); d = 0; for (k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const line = re => { const m = src.match(re); if (!m) throw new Error(String(re)); return m[0]; };
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };

const el = { hidden: false, textContent: '' }, cls = new Set();
const ctx = { console, window: {}, document: { getElementById: () => el, body: { classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) } } } };
vm.createContext(ctx);
vm.runInContext([line(/^const _NONOP_MAX = [^\n]+$/m), line(/^const _oneOffMemo = [^\n]+$/m), line(/^const _stmtMetricsMemo = [^\n]+$/m), line(/^var _loadSt = [^\n]+$/m), 'var _provOn = true; function _instOn() { return false; } function scheduleRender() {}', line(/^const _RADAR_TIE = [^\n]+$/m), line(/^const _LOAD_AGAIN = [^\n]+$/m),
  'var __card = null; function _pv3StrategyState() { return __card; }',
  ...['_num', '_rowTime', '_yearsBetween', '_median', '_isQuarterlySeq', '_rowNIc', '_rowEqC', '_rowNonCommonEq', '_newestBS', '_semiStyle', '_ttmCommonNI', 'deriveMetricsFromStatements', '_stmtMetricsFor', '_oneOffEarnings',
    '_radarNoTiming', '_pv3RadarRank', '_loadFailed', '_provisional', '_provPaint', '_loadErr', '_loadFailViews', '_loadStep', '_scoreSettling', '_btP', '_btRealOf', '_btCrash', '_btRealTxt'].map(grab)].join('\n'), ctx);
const G = n => vm.runInContext(n, ctx);

// ── SEC: Yahoo's common net income in some quarters only, larger deduction than the profit in weak quarters (figures of 2026-12-22) ──
const Q = ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31'];
const secIS = [[5354e6, null, 0.73665], [4891e6, 2631e6, 0.63], [1833e6, -403e6, -0.1], [1391e6, -894e6, -0.21461]].map((r, i) => ({ fiscal_date: Q[i], revenue: 25e9, net_income: r[0], net_income_common: r[1], eps: r[2] }));
const secBS = Q.map(d => ({ fiscal_date: d, ordinary_shares_number: 4166.6e6, total_equity: 264e9 }));
const cn = G('_ttmCommonNI')(secIS, secBS);
eq(Math.round(cn / 1e7) / 100, 4.4, 'SEC: 12-month earnings to ordinary shareholders ≈ 4.4 bn (was 11.2)');
eq(Math.round(G('deriveMetricsFromStatements')(null, { is: secIS, bs: secBS }).ttmNIc / 1e7) / 100, 4.4, 'SEC: the metrics used by P/E carry it');
eq(G('_ttmCommonNI')(secIS.map(r => ({ ...r, net_income: 100, net_income_common: 99 })), secBS), null, 'all four quarters have a usable common figure → Yahoo\'s figures are kept');
eq(G('_ttmCommonNI')(secIS.map((r, i) => i ? r : { ...r, eps: r.net_income / 4166.6e6 }), secBS), null, 'a quarter without a deduction → not a steady deduction → nothing changes');
eq(G('_ttmCommonNI')(secIS, secBS.slice(1)), null, 'a quarter without a share count → nothing changes');
const noC = secIS.map(r => ({ ...r, net_income_common: null }));
eq(Math.abs(G('_ttmCommonNI')(noC, secBS) - secIS.reduce((s, r) => s + r.eps * 4166.6e6, 0)) < 1, true, 'no common figure at all → Σ EPS × shares (as before)');

// ── profit that is not from the business ──
const co = (q, a, o = {}) => ({ ticker: 'T', sector: o.sector || 'Industrial', rawTwelveData: { quarterly: { is: q.map((r, i) => ({ fiscal_date: Q[i], revenue: r[0], net_income: r[1], operating_income: r[2] })), bs: [{ fiscal_date: Q[0], total_equity: o.eq ?? 500, total_assets: 1000 }] },
  annual: { is: (a || []).map((r, i) => ({ fiscal_date: `${2025 - i}-12-31`, revenue: r[0], net_income: r[1], operating_income: r[2] })), bs: [] } } });
const O = d => { const v = G('_oneOffEarnings')(d); return v && v.kind; };
const normal = [[100, 10, 12], [100, 9, 11], [100, 10, 12], [100, 11, 13]], yrs = [[400, 40, 48], [380, 36, 44], [350, 30, 38]];
eq(O(co(normal, yrs)), null, 'ordinary company → no warning');
eq(O(co(normal, yrs, { eq: -50 })), 'equity', 'negative equity with a profit → warning');
eq(O(co([[20, 40, 1], [20, 5, 1], [20, 5, 1], [20, 45, 1]], yrs)), 'revenue', 'profit bigger than sales → warning');
eq(O(co([[100, 10, 12], [100, 60, -5], [100, 5, 8], [100, 4, 7]], yrs)), 'nonop', 'one quarter\'s gain with a loss from operations → warning');
eq(O(co([[100, 10, 2], [100, 10, 2], [100, 10, 2], [100, 10, 2]], [[400, 40, 8], [380, 40, 9], [350, 40, 7]])), null, 'holding company: associate income is its usual pattern → no warning');
eq(O(co([[100, 60, -5], [100, 60, -5], [100, 5, 8], [100, 4, 7]], yrs, { sector: 'Banking' })), null, 'banks, insurers, REITs and brokers are never flagged');
eq(O(co([[100, -10, 12], [100, -9, 11], [100, -10, 12], [100, -11, 13]], yrs, { eq: -50 })), null, 'a loss is not flagged (it earns no credit anyway)');
eq(/_oneOffEarnings/.test(grab('scoreFundamental') + grab('scoreBuffett') + grab('scorePEGFor') + grab('buildDCF')), false, 'the warning is not used in any score or fair value (failed its pre-registered test)');

// ── radar vs card ──
const it = (id, score, o = {}) => ({ id, kind: o.kind || 'stock', wPct: 5, target: null, res: { score, upside: 0.1, signal: (o.kind || 'stock') === 'stock' ? 'BUY' : undefined, zone: 'accumulate', ...o.res } });
const card = m => { ctx.__m = m; vm.runInContext('__card = { byId: new Map(__m) }', ctx); };
card([['N', { status: 'outside' }], ['S', { status: 'sell' }], ['K', { status: 'keep' }]]);
let rk = G('_pv3RadarRank')([it('N', 90), it('S', 80), it('K', 70)]);
eq([rk.best.id, rk.next.id], ['K', 'K'], 'a stock outside the card\'s rule (Nomu) or marked sell is never best / next SAR');
rk = G('_pv3RadarRank')([it('N', 90), it('S', 80, { res: { wait: { pct: -0.02 } } })]);
eq([rk.anyBuy, rk.next, rk.best, rk.waiting.length], [false, null, null, 0], 'only outside / sell stocks → no pick, and a sell is not on the Wait list');
card([]);
rk = G('_pv3RadarRank')([it('B', 80, { kind: 'crypto', res: { model: 'bitcoin' } }), it('E', 78, { kind: 'etf' }), it('K', 66)]);
eq([rk.best.id, rk.next.id, rk.untimed.map(x => x.id)], ['K', 'K', ['B', 'E']], 'bitcoin / ETF price readings are not buy signals');
ctx.window._btResults = { assets: { btc: { verdict: { tone: 'good' } } } };
eq(G('_radarNoTiming')(it('B', 80, { kind: 'crypto', res: { model: 'bitcoin' } })), false, 'if a later backtest shows timing works, the zone comes back by itself');
eq(G('_radarNoTiming')(it('B', 80, { kind: 'crypto', res: { model: 'bitcoin', modelFallback: true } })), true, '… but not for the untested fallback model');

// ── loading state ──
eq(/prices and company statements/.test(G('_provisional')()), true, 'before the server data: provisional');
G('_loadStep')('prices', true); eq([/statements are still loading/.test(G('_provisional')()), el.hidden, cls.has('prov')], [true, false, true], 'prices in, statements not: still provisional, signals greyed out');
G('_scoreSettling')(true); G('_loadStep')('stmts', true); eq([/Fair values/.test(el.textContent), cls.has('prov')], [true, true], 'fair values being calculated: still provisional');
G('_scoreSettling')(false); eq([G('_provisional')(), el.hidden, cls.has('prov')], ['', true, false], 'everything in → the line disappears');
// a file that could not be loaded is a failure that is said, not "loaded" (2026-12-23: a different buy list was shown without a word)
G('_loadErr')('stmts', true); eq([/statements could not be loaded/.test(G('_provisional')()), el.hidden, /do not act on this list/.test(el.innerHTML), /_loadRetry\(\)/.test(el.innerHTML), cls.has('prov')], [true, false, true, true, true], 'statements missing → said, with Try again');
G('_loadErr')('prices', true); eq(/prices could not be loaded/.test(G('_loadFailed')()), true, 'prices missing comes first'); G('_loadErr')('prices', false); G('_loadErr')('stmts', false); eq([G('_provisional')(), el.hidden], ['', true], 'loaded after all → the line disappears');
for (const f of ['_pv3StrategyHTML', '_pv3TodayHTML']) eq(/const bad = _loadFailed\(\);[^\n]*\n  if \(bad\) return /.test(grab(f)), true, f + ': no buy / sell list from half the data');
eq([/finally \{[^\n]*\n    if \(_stmtSnapData \|\|/.test(grab('loadRepoStatements')), /45\*24\*36e5/.test(src), /finally \{[^\n]*\n    if \(_snapshotData \|\|/.test(grab('loadRepoSnapshot'))], [true, false, true], 'loaded only when the file really came; old statements are used, not thrown away');

// ── realistic sentence ──
const res = { real: { cost: 0.004, beta: 0.93, cash: { cagr: 0.048 }, rules: { r: { cagr: 0.098, h1: 0.166, h2: 0.039, maxDD: 0.23 } } } };
eq(G('_btRealOf')(res, 'r').cagr, 0.098, 'without the server\'s second pass: next-day trading and costs');
res.real.late = { rules: { r: { cagr: 0.087, h1: 0.124, h2: 0.057, maxDD: 0.24 } } };
const txt = G('_btRealTxt')(res, 'r');
eq([/about <b>9% a year<\/b>/.test(txt), /later half 6%/.test(txt), /SAMA rate paid 5%/.test(txt), /fall about 47%/.test(txt)], [true, true, true, true], 'realistic sentence: later statements, cash and crash in whole numbers');
eq([G('_btRealTxt')({}, 'r'), G('_btCrash')({})], ['', null], 'older results without the realistic pass → nothing shown');

// ── review #3 batch B: password can be removed; Drive safety gates in the source ──
{ const store = { TASI_pw_hash: 'h' }, asked = []; const c2 = vm.createContext({ document: { getElementById: () => null }, prompt: () => '', confirm: q => { asked.push(q); return true; },
    localStorage: { getItem: k => store[k] ?? null, removeItem: k => delete store[k], setItem: (k, v) => { store[k] = v; } }, sessionStorage: { removeItem: () => {}, setItem: () => {} }, _sha256: async x => 'H' + x });
  vm.runInContext(grab('setDashboardPassword'), c2); await vm.runInContext('setDashboardPassword()', c2);
  eq([store.TASI_pw_hash === undefined, asked.length], [true, 1], 'an empty new password removes the password after one confirmation (it used to throw)'); }
{ const L = grab('gdLoadStatementsBulk'), U = grab('_portV3GdSave');
  eq([/if \(!sr\.ok\) throw/.test(L), L.indexOf('if (unread)') < L.indexOf('_stmtDupeIdsToDelete =')], [true, true], 'Drive statements: a failed search or an unread copy stops saving and deleting');
  eq(U.indexOf('_pv3GdRevNow()') > 0 && U.indexOf('_pv3GdRevNow()') < U.indexOf('new FormData'), true, 'Drive portfolio: the file version is checked before every upload'); }
console.log(`earnings quality / review 3A tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
