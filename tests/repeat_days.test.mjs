// Days on which Yahoo repeats old prices (owner 2026-12-31): the job lists them (repeatedDays), the page leaves those closes out (_repKeep) and counts the day as a
// session (_repBetween in _btCleanCloses). And the "Before you buy" notes (_buyNotes): information only, for Main Market stocks with a score of 65 or more.
import { readFileSync } from 'fs'; import vm from 'vm'; import { dirname, join } from 'path'; import { fileURLToPath } from 'url';
import { repeatedDays } from '../scripts/lib/closes_merge.mjs';
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const fn = n => { const s = html.indexOf(`function ${n}(`); if (s < 0) throw new Error(n); let d = 0; for (let i = html.indexOf('{', html.indexOf(')', s)); i < html.length; i++) { if (html[i] === '{') d++; else if (html[i] === '}' && --d === 0) return html.slice(s, i + 1); } };
const x = vm.createContext({ Date, Math, console, String, Number });
vm.runInContext('const _BT_DAY = 864e5; let _repDays = new Set(), _repList = []; ' + html.match(/^const _repDay = [^\n]+;$/m)[0] + '\nconst _btMs = t => t > 1e11 ? t : t * 1000; const _provisional = () => x_prov, _capPending = () => null, _num = v => typeof v === "number" ? v : null, escapeHTML = s => s; var x_prov = "", CL = {}; const _cloud = d => CL[d.ticker] || { above: null }; const _rowTime = r => r && r.fiscal_date ? Date.parse(r.fiscal_date) : null;' +
  ['_repDaysSet', '_repKeep', '_repBetween', '_mergeSeriesByDate', '_mergeStockCloses', '_btCleanCloses', '_trend200Of', '_sameQtrLastYearIdx', '_isSemiAnnualRows', '_buyNotes', '_buyNotesHTML'].map(fn).join('\n'), x);
const run = (code, v = {}) => { Object.assign(x, v); return JSON.parse(JSON.stringify(vm.runInContext(code, x) ?? null)); };
const T0 = Date.parse('2026-03-01T07:00:00Z') / 1000, iso = t => new Date(t * 1000).toISOString().slice(0, 10), T = []; for (let k = 0; T.length < 30; k++) { const t = T0 + k * 86400, w = new Date(t * 1000).getUTCDay(); if (w !== 5 && w !== 6) T.push(t); }

// ── the job's list ──
{ const mk = (share, day, newest) => Object.fromEntries(Array.from({ length: 40 }, (_, s) => { const c = T.map((t, i) => +(50 + s + i * 0.37 + (i * (s + 3)) % 7).toFixed(2)); const n = newest ? T.length : 0; if (s < 40 * share) { if (newest) c[T.length - 1] = c[T.length - 2]; else c[day] = c[day - 1]; } return [`${1000 + s}.SR`, { t: T.slice(0, n || T.length), c }]; }));
  eq([repeatedDays(mk(0.95, 12)), repeatedDays(mk(0.3, 12)), repeatedDays(mk(0.2, 12))], [[iso(T[12])], [iso(T[12])], []], 'listed from 30 % of the stocks on; 20 % is a normal quiet day');
  eq(repeatedDays(mk(0.95, 0, true)), [], 'the newest day is never judged: many stocks have not traded yet during a session');
  const w = mk(0, 5); for (const k in w) w[k].c[15] = w[k].c[11]; eq(repeatedDays(w), [iso(T[15])], 'an OLDER day repeated (here 4 sessions back) counts too'); eq([repeatedDays({}), repeatedDays(null)], [[], []], 'no data: no days'); }

// ── the page leaves them out ──
{ const c = [100, 101, 102, 102, 113.5, 114], t = T.slice(0, 6), d3 = iso(t[3]);
  eq(run('_repKeep(c, t)', { c, t }), null, 'no list yet (old server file): nothing changes'); eq(run('_btCleanCloses(c, t, null, false).steps.length', { c: [100, 101, 102, 102, 118, 119], t }), 1, 'the fault: a two-day move of 15.7 % was taken for a corporate action (counted as 0 %)');
  eq([run('_repDaysSet(l)', { l: [d3] }), run('_repDaysSet(l)', { l: [d3] })], [true, false], 'the list is taken over once'); eq(run('_repKeep(c, t)', { c, t }), [0, 1, 2, 4, 5], 'the repeated close goes, nothing else');
  eq(run('_repKeep(c, t)', { c: [100, 101, 102, 105, 113.5, 114], t }), null, 'a stock with a real price on that day keeps it'); eq(run('_repKeep(c, t)', { c: [100, 100, 102, 103, 103, 103], t }), null, 'equal prices on OTHER days are normal');
  eq(run('[_repBetween(t[2], t[4]), _repBetween(t[3], t[4]), _repBetween(t[2], t[3])]', { t }), [1, 0, 0], 'the day counts as a session of the gap only');
  const g = [0, 1, 2, 4, 5], at = a => g.map(i => a[i]), S = v => run('_btCleanCloses(c, t, null, false).steps.map(s => +s.f.toFixed(3))', { c: at([100, 101, 102, 102, v, v]), t: at(t) }); eq([S(118), S(86), S(140)], [[], [], [1.373]], 'after the repair ±15 % over two sessions is a real move; 37 % is still a corporate action');
  // every way in: server file, saved copy with the old day, live download
  const s = run('(() => { const d = {}; const a = _mergeStockCloses(d, c, t), n = d.closes.length, b = _mergeStockCloses(d, c, t), old = _mergeStockCloses(d, c, t, false); return [a, n, b, old, d.closes, d.timestamps.length]; })()', { c, t }); eq(s, [true, 5, false, false, [100, 101, 102, 113.5, 114], 5], 'taken out while merging; the same or an old saved copy brings nothing back and is no change');
  eq(run('(() => { const d = { closes: c.slice(), timestamps: t.slice() }; return [_mergeStockCloses(d, c.slice(-1), t.slice(-1)), d.closes.length]; })()', { c, t }), [true, 5], 'an old copy loaded before the list came is cleaned at the next merge');
  const y = Array.from({ length: 196 }, (_, i) => 100 + i); eq(run('[_trend200Of(c, 400).above, _trend200Of(c, 400, 3).above, _trend200Of(c, 400, 4).above, _trend200Of(c, 400, 4).sma]', { c: y }), [null, null, true, 197.5], '200-day average of a young stock: the days left out count as days');
  const z = Array.from({ length: 230 }, (_, i) => 100 + i); eq(run('_trend200Of(c, 400, 9).sma === _trend200Of(c, 400).sma', { c: z }), true, 'with 200 closes nothing changes'); run('_repDaysSet([])'); }

// ── before you buy ──
{ const Q = (a, b, step = 3) => ({ quarterly: { is: [0, 1, 2, 3, 4, 5].map(k => { const e = new Date(Date.UTC(2026, 9 - k * step, 0)); return { fiscal_date: e.toISOString().slice(0, 10), net_income: k === 0 ? a : k * step === 12 ? b : 50 }; }).reverse() } });
  const N = (o, cl) => run('_buyNotes(d).map(n => n.k)', { d: { ticker: 'A', combined: 70, sector: 'Banking', rawTwelveData: Q(80, 100), ...o }, CL: { A: { above: cl } } });
  eq([N({}, true), N({ rawTwelveData: Q(100, 80) }, true), N({}, false), N({ sector: 'Insurance' }, false)], [['profit'], [], ['profit', 'cloud'], ['profit', 'cloud', 'insurer']], 'the three signs');
  eq([N({ combined: 64 }, false), N({ combined: null }, false), N({ isNomu: true }, false)], [[], [], []], 'only Buy ratings of the Main Market'); eq([N({ rawTwelveData: Q(null, 80) }, null), N({ rawTwelveData: null }, null), N({ rawTwelveData: Q(10, 20, 6) }, null)], [[], [], []], 'no figure, no cloud reading, half-year reports: silent');
  const W = r => run('_buyNotes(d)[0].why', { d: { ticker: 'A', combined: 70, sector: 'x', rawTwelveData: r } }); eq([/is 20% lower than a year earlier/.test(W(Q(80, 100))), /slightly lower/.test(W(Q(99.9, 100))), /is a loss, after a profit/.test(W(Q(-5, 100))), /bigger loss/.test(W(Q(-9, -5)))], [true, true, true, true], 'the size in words');
  eq(run('(x_prov = "loading", _buyNotes(d).length)'), 0, 'not while the scores are still loading'); run('x_prov = ""'); eq(/not in the score, the rank or the strategy/.test(run('_buyNotesHTML(d)')), true, 'the page says that it is information only');
  eq([/_buyNotes/.test(fn('calcCombined')), /_buyNotes/.test(fn('_stratEvaluate')), /_buyNotes/.test(fn('_buysChecked'))], [false, false, false], 'never used in a score, the rule or the order of the buys'); }
console.log(`repeated days / before-you-buy tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
