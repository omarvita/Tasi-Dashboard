// SEC / banks: LIVE-ONLY common equity from the quote book value, confirmed by the EPS-coupon reading (_quoteCommonEq) —
// run alone: node tests/common_equity.test.mjs (also imported by run_tests). Real page functions in a vm.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(join(HERE, '..', 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf('{', src.indexOf(')', i)); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } throw new Error('unterminated ' + n); };
const constLine = n => { const i = src.indexOf('const ' + n + ' '); return src.slice(i, src.indexOf('\n', i)); };
const ctx = {};
vm.createContext(ctx);
vm.runInContext(['_num', '_rowTime', '_newestBS', '_rowEqC', '_rowNonCommonEq', '_commonDeductionTTM', '_quoteCommonEq', '_paperWeightsKey'].map(grab).join('\n') + '\n' + constLine('_AT1_RATE') + '\nthis.F={_quoteCommonEq,_commonDeductionTTM,_paperWeightsKey};', ctx);
const { _quoteCommonEq: Q, _commonDeductionTTM: D, _paperWeightsKey: WK } = ctx.F;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
// a bank: total equity 154.5 bn, 6 bn shares; EPS each quarter = (NI − 0.475 bn) / 6 bn → deduction 1.9 bn/yr ≈ 31.7 bn at 6 %
const qs = ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
const mk = (te, niQ, dedQ, sh) => ({ quarterly: {
  is: qs.map(d => ({ fiscal_date: d, net_income: niQ, eps: (niQ - dedQ) / sh })),
  bs: qs.map(d => ({ fiscal_date: d, total_equity: te, common_equity: te, ordinary_shares_number: sh })) }, annual: { is: [], bs: [] } });
const bank = (o = {}) => Object.assign({ ticker: '1120.SR', sector: 'Banking', rawTwelveData: mk(154.5e9, 6.8e9, 0.475e9, 6e9), _qBook: { pb: 3.07, mc: 367.8e9 } }, o);
const r = Q(bank());
ok(r && Math.abs(r.eq - 367.8e9 / 3.07) < 1 && Math.abs(r.nonCommon - (154.5e9 - 367.8e9 / 3.07)) < 1, `bank: common equity = cap ÷ P/B (${r && (r.eq / 1e9).toFixed(1)} bn), non-common ${r && (r.nonCommon / 1e9).toFixed(1)} bn`);
ok(Math.abs(D(bank().rawTwelveData) - 1.9e9) < 1e3, 'EPS-coupon deduction over 4 quarters = 1.9 bn');
ok(Q(bank({ _bt: true })) === null, 'backtest clone (d._bt) → never (live only)');
ok(Q(bank({ sector: 'Consumer', ticker: '2280.SR' })) === null, 'other sectors → never');
ok(Q(bank({ ticker: '5110.SR', sector: 'Utilities', rawTwelveData: mk(263.7e9, 3.37e9, 2.27e9, 4.1666e9), _qBook: { pb: 0.73, mc: 65.7e9 } })) !== null, 'SEC (5110, Utilities) included');
ok(Q(bank({ _qBook: null })) === null && Q(bank({ _qBook: { pb: 0, mc: 1 } })) === null, 'no quote pair → none');
ok(Q(bank({ _qBook: { pb: 2.4, mc: 367.8e9 } })) === null, 'implied common ≥ 97 % of total → none (no material non-common equity)');
ok(Q(bank({ _qBook: { pb: 20, mc: 367.8e9 } })) === null, 'implied common < 25 % of total → none (implausible)');
// readings disagree: Yahoo implies 34.7 bn non-common but coupons only 0.2 bn/yr (≈ 3.3 bn) → none
ok(Q(bank({ rawTwelveData: mk(154.5e9, 6.8e9, 0.05e9, 6e9) })) === null, 'Yahoo vs coupon reading more than 1.5× apart → none (keep total equity)');
// no steady deduction (one quarter without) → none
const raw2 = mk(154.5e9, 6.8e9, 0.475e9, 6e9); raw2.quarterly.is[1].eps = 6.8e9 / 6e9;
ok(D(raw2) === null && Q(bank({ rawTwelveData: raw2 })) === null, 'a quarter without the deduction → no coupon reading → none');
const raw3 = mk(154.5e9, 6.8e9, 0.475e9, 6e9); raw3.quarterly.is.splice(1, 1);
ok(D(raw3) === null, 'fewer than 4 quarters → null');
// page source: every use goes through the helper, and the snapshot keeps the quote pair
ok(/const qce = m\.negEquity \? null : _quoteCommonEq\(d\);/.test(src) && /nonCommonEq = _qce \? _qce\.nonCommon :/.test(src) && /const totalEquityStmt = _qceB \? _qceB\.eq :/.test(src), 'P/B, ROE, non-common equity and P/B fair value use _quoteCommonEq');
ok(/d\._qBook = \(q\.pb > 0 && q\.mc > 0\) \? \{ pb: q\.pb, mc: q\.mc \} : null;/.test(src), 'snapshot apply keeps the quote cap / P/B pair');
// live record weights key
ok(WK({ fundamental: 0.25, technical: 0, buffett: 0.1, peg: 0.25, dcf: 0.15, momentum: 0.25 }) === '25/0/10/25/15/25' && WK({ fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }) === '25/0/10/25/15/25', 'weights key from fractions or %');
console.log(`common equity tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
