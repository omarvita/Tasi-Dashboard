// Owner 2026-12-22: 🪞 you vs the rule, 🎁 bonus shares never entered, 📅 monthly review window, last final list, real publication dates.
// Run alone: node tests/portfolio_month.test.mjs (also imported by run_tests). Real page functions, made-up holdings.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const src = fs.readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.search(new RegExp('(?:async )?function ' + n.replace('$', '\\$') + '\\(')); if (i < 0) throw new Error('missing ' + n); let k = src.indexOf('(', i), d = 0;
  for (; k < src.length; k++) { if (src[k] === '(') d++; else if (src[k] === ')' && --d === 0) break; }
  d = 0; for (k = src.indexOf('{', k); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
let pass = 0, fail = 0; const eq = (a, b, m) => { const n = typeof a === 'number' && typeof b === 'number'; if (n ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const ctx = vm.createContext({ console, Date, Math, JSON, Object, Array, Set, Map, Number, String });
vm.runInContext('var __splits = []; function _pv3SplitsFor() { return __splits; } var _btLagAddMs = 0, _btPub = null; const _MKT_Q_LAG_MS = 45 * 864e5, _MKT_A_LAG_MS = 90 * 864e5;\n' +
  ['_portV3SharesAt', '_pv3SplitFactor', '_pv3StockTWR', '_pv3MissingBonus', '_pv3RatioTxt', '_monthReview', '_rowTime', '_btFilterStmts'].map(grab).join('\n'), ctx);
const G = n => vm.runInContext(n, ctx);
// ── 🪞 time-weighted return of the holdings ──
const led = rows => { let q = 0; return { history: rows.map(r => { q += r.t === 'sell' ? -r.u : r.u; return { ...r, qty: q }; }) }; };
const days = ['2026-12-03', '2026-12-06', '2026-12-07', '2026-12-08'], P = { A: [10, 11, 11, 12.1], B: [20, 20, 18, 18] };
const o = { px: (a, iso) => P[a.k][days.indexOf(iso)], divs: a => a.dv || [] };
const A = Object.assign(led([{ d: '2026-01-05', t: 'buy', u: 100, price: 8 }]), { k: 'A' });
eq(G('_pv3StockTWR')([['A', A]], days, o).ret, 0.21, 'one stock bought long ago: +10 % and +10 % = +21 %');
const A2 = Object.assign(led([{ d: '2026-01-05', t: 'buy', u: 100, price: 8 }, { d: '2026-12-07', t: 'buy', u: 900, price: 11 }]), { k: 'A' });
eq(G('_pv3StockTWR')([['A', A2]], days, o).ret, 0.21, 'adding ten times the money does not change the return');
const B = Object.assign(led([{ d: '2026-01-05', t: 'buy', u: 50, price: 25 }, { d: '2026-12-07', t: 'sell', u: 50, price: 19, fee: 10 }]), { k: 'B' });
const r = G('_pv3StockTWR')([['A', A], ['B', B]], days, o);
eq([Math.round(r.gain.A), Math.round(r.gain.B), r.held], [210, -60, 2], 'gain per stock in SAR; a sale counts at its own price less the fee');
eq(r.ret, (2100 / 2000) * ((1100 + 50 * 19 - 10) / 2100) * (1210 / 1100) - 1, 'two stocks, one sold on the way');
eq(G('_pv3StockTWR')([['A', { ...A, dv: [['2026-12-08', 1]] }]], days, o).ret, 1.1 * (1210 + 100) / 1100 - 1, 'a dividend counts on its ex-date');
eq(G('_pv3StockTWR')([['A', Object.assign(led([{ d: '2026-12-07', t: 'buy', u: 10, price: 10 }]), { k: 'A' })]], days, o).ret, 1.1 * 1.1 - 1, 'bought in the period at 10 (close 11), then 12.1: both steps count');
eq([G('_pv3StockTWR')([], days, o), G('_pv3StockTWR')([['A', A]], ['2026-12-03'], o)], [null, null], 'no stocks, or a single day → nothing');
// ── 🎁 bonus shares ──
ctx.__splits = [{ d: '2026-04-06', r: 4 / 3 }];
const T = (rows, x = {}) => Object.assign(led(rows), { type: 'tasi', ticker: 'X.SR' }, x), buy0 = { d: '2024-01-02', t: 'buy', u: 100, price: 28 }, M = a => G('_pv3MissingBonus')(a);
eq(M(T([buy0])), [{ d: '2026-04-06', r: 4 / 3, had: 100, add: 33 }], '4 for 3 on 100 shares, nothing entered → 33 whole free shares are missing');
eq(M(T([buy0, { d: '2026-04-20', t: 'buy', u: 33, price: 0 }])), [], 'entered as free shares → fine');
eq(M(T([buy0, { d: '2026-04-06', t: 'buy', u: 33, price: 21 }])), [], 'entered with a price but the right number → fine');
eq(M(T([buy0, { d: '2026-04-20', t: 'buy', u: 200, price: 21 }])).length, 1, 'an ordinary purchase in the same weeks is not the bonus');
eq(M(T([{ ...buy0, d: '2026-05-01' }])), [], 'bought after the bonus → nothing missing');
eq(M(T([buy0], { bonusSkip: ['2026-04-06'] })), [], '"Not needed" is remembered');
ctx.__splits = [{ d: '2026-04-06', r: 0.9 }]; eq(M(T([buy0])), [], 'a capital reduction is not a bonus');
ctx.__splits = []; eq(M(T([buy0])), [], 'no split, or a holding entered on today\'s units → nothing');
eq([4 / 3, 1.5, 11 / 10, 10].map(G('_pv3RatioTxt')), ['4 for 3', '3 for 2', '11 for 10', '10 for 1'], 'ratio in words');
// ── 📅 review window ──
const R = G('_monthReview');
eq(['2026-12-22', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-01', '2026-12-31'].map(d => { const x = R(d); return [x.now, x.next]; }),
  [[false, '2027-01-03'], [true, '2027-01-03'], [true, '2027-01-03'], [false, '2027-02-01'], [false, '2027-01-03'], [false, '2027-01-03']], 'review = the first trading day (Fri / Sat skipped) and the 6 days after it, else the next one');
// ── real publication dates ──
const raw = { quarterly: { is: [{ fiscal_date: '2026-12-31', net_income: 1 }, { fiscal_date: '2027-03-31', net_income: 2 }] } }, F = (iso, tk) => (G('_btFilterStmts')(raw, Date.parse(iso), tk).quarterly || { is: [] }).is.map(x => x.fiscal_date);
ctx._btPub = { 'X.SR': { q: { '2027-03-31': '2027-04-20' } } };
eq(F('2027-04-25', 'X.SR'), ['2026-12-31'], 'headline pass: the 45 / 90-day rule, recorded dates are not used');
vm.runInContext('_btLagAddMs = 30 * 864e5', ctx);
eq([F('2027-04-25', 'X.SR'), F('2027-04-25', 'Y.SR'), F('2027-06-20', 'Y.SR')], [['2027-03-31'], [], ['2027-03-31', '2026-12-31']], 'realistic pass: the recorded day where there is one, else the rule + a month');
// ── last final list ──
eq([/openModalByTicker\('/.test(grab('_instSave')), /JSON\.parse\(key\)\[7\]/.test(grab('_instSave')), /_provisional\(\) && _instGet\(\) && _inst\.key === _instState\(\)/.test(grab('_instOn'))], [true, true, true], 'saved rows open by ticker (not by position), search results are never saved, shown only while loading and with the same view');
console.log(`portfolio month tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
