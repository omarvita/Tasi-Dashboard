// Rights issues / capital reductions (owner 2026-12-31): no score while the new share count is missing; ends by itself. node tests/cap_change.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { basisChange, capChanges } from '../scripts/lib/cap_change.mjs';
import { diffSignals } from '../scripts/lib/signals_diff.mjs';
import { compactSignals, personalise } from '../app/alerts_core.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const i = html.indexOf('function _capPendingOf(o) {'), c = vm.createContext({ Date, Math, Number, String }); vm.runInContext(html.slice(i, html.indexOf('\nfunction _capPending(d) {', i)), c);
const now = Date.parse('2027-01-10'), sec = d => Date.parse(d) / 1000, ts = Array.from({ length: 60 }, (x, k) => sec('2026-11-01') + k * 86400), at = d => ts.findIndex(t => t === sec(d));
const P = o => { c.o = { ts, nowMs: now, splits: [], sheets: [{ fiscal_date: '2026-09-30', ordinary_shares_number: 6.67e6 }], shares: 6.67e6, steps: [{ i: at('2026-12-22'), f: 0.46 }], ...o }; const r = vm.runInContext('_capPendingOf(o)', c); return r && r.d; };
eq(P({}), '2026-12-22', 'price reset, old share count: pending'); eq(P({ shares: 19.17e6 }), null, 'the new count has arrived: settled'); eq(P({ shares: 7.2e6 }), '2026-12-22', 'a count that cannot explain the fall is not enough');
eq(P({ sheets: [{ fiscal_date: '2026-09-30', ordinary_shares_number: 6.67e6 }, { fiscal_date: '2026-12-31', ordinary_shares_number: 6.67e6 }] }), '2026-12-22', 'a balance sheet days after the change with the old count: still pending');
eq([P({ steps: [{ i: 40, f: 0.86 }] }), P({ steps: [{ i: 40, f: 1.2 }] }), P({ steps: [{ i: 5, f: 0.4 }] }), P({ steps: [] })], [null, null, null, null], 'normal limits, first days of trading, no jump: nothing');
eq([P({ steps: [{ i: 40, f: 4.4 }] }) !== null, P({ steps: [{ i: 40, f: 4.4 }], shares: 1.5e6 })], [true, null], 'capital reduction: pending until the count falls');
eq(P({ steps: [], known: [{ d: '2026-12-31', f: 0.46 }] }), '2026-12-31', 'Yahoo rewrote all old prices, the jump is gone: the server still remembers'); eq(P({ known: [{ d: '2026-12-31', f: 0.46 }] }), '2026-12-31', 'both seen: one change, the server\'s day');
eq(P({ nowMs: Date.parse('2027-05-20'), sheets: [{ fiscal_date: '2026-09-30', ordinary_shares_number: 6.67e6 }, { fiscal_date: '2027-03-31', ordinary_shares_number: 6.67e6 }] }), null, 'a report 90 days later ends it in any case');
eq(P({ sheets: [{ fiscal_date: '2026-09-30', ordinary_shares_number: 6.67e6 }], splits: [[sec('2026-11-20'), 2, 1]], shares: 13.34e6 }), '2026-12-22', 'a listed split is not mistaken for the new shares');
{ const t = ts.slice(0, 30), a = { t, c: t.map((x, k) => 100 + k) }, part = { t, c: a.c.map((v, k) => k >= 22 ? v * 0.46 : v) }, all = { t, c: a.c.map(v => v * 0.46) }, r2 = x => x == null ? null : +x.toFixed(3);
  eq([r2(basisChange(a, part)), r2(basisChange(a, all)), basisChange(a, a), basisChange(a, { t, c: a.c.map((v, k) => k > 26 ? v * 0.4 : v) }), basisChange(a, { t, c: a.c.map((v, k) => v * (k % 2 ? 0.5 : 0.7)) })], [0.46, 0.46, null, null, null], 'rewritten history: one factor over at least 5 days; bad days are not one');
  const one = capChanges({ X: a }, { X: part }, null, {}, now); eq([Object.keys(one.block), one.block.X.d, one.found], [['X'], '2027-01-10', ['X']], 'remembered with its day'); eq(capChanges({ X: part }, { X: all }, one.block, {}, now + 5 * 864e5).block.X.d, '2027-01-10', 'the rest rewritten later: still the first day');
  eq([capChanges({ X: a }, { X: all }, null, { X: [[now / 1000 - 86400, 1 / 0.46, 1]] }, now).found, Object.keys(capChanges({}, {}, { X: { d: '2025-01-01', f: 0.4 } }, {}, now).block)], [[], []], 'a listed split is no news; forgotten after 400 days'); }
{ const S = { n: 'A', s: 'x', nomu: false, c: 77, sig: 'STRONG BUY', r: 8, comp: { f: 80, t: 50, b: 50, p: 80, fv: 90, m: 90 }, fvUp: 60 }, W = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }, f = (s, g) => ({ v: 1, generated: g, weights: W, stocks: { 'A.SR': s } }), n = personalise(compactSignals(f({ ...S, c: null, sig: null, r: null, comp: null, fvUp: undefined, cc: { d: '2026-12-31', f: 0.46 } }, 2)), W, {}), o = personalise(compactSignals(f(S, 1)), W, {});
  eq([n.stocks['A.SR'].c, n.stocks['A.SR'].sig, n.stocks['A.SR'].r], [null, null, null], 'phone: no score, signal or rank'); const e = diffSignals(o, n); eq([e.length, /rights issue.*not a sell signal/.test(e[0] && e[0].msg)], [1, true], 'one alert that says why, no sell signal'); }
eq([/function calcCombined\(d\) \{\n  if \(typeof _capPending === 'function' && _capPending\(d\)\) return null;/.test(html), /if \(!d \|\| d\._bt /.test(html)], [true, true], 'one switch for the whole dashboard; the backtest is untouched');
console.log(`capital change tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
