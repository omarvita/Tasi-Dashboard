// 🥇 Gold evaluator (2026-12-22): the page's readings against an independent calculation, and the monthly history file. node tests/gold_eval.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { updateGoldLong, formatGoldLong, parseCpiCsv, parseImfGold } from '../scripts/lib/gold_long.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), src = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.search(new RegExp('(?:async )?function ' + n + '\\(')); let k = src.indexOf('(', i), d = 0; for (; k < src.length; k++) { if (src[k] === '(') d++; else if (src[k] === ')' && --d === 0) break; } d = 0; for (k = src.indexOf('{', k); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } }, near = (a, b, e, m) => eq(Math.abs(a - b) <= e, true, `${m} (${a} vs ${b})`);
const L = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'gold_long.json'), 'utf8')), cut = m => ({ ...L, g: L.g.filter(x => x[0] <= m), cpi: L.cpi.filter(x => x[0] <= m) });
const ctx = vm.createContext({ Map, Math, JSON }); vm.runInContext(grab('_goldEval'), ctx); const E = vm.runInContext('_goldEval', ctx);
{ const nov = L.g.find(x => x[0] === '2026-11')[1], e = E(cut('2026-10'), nov, '2026-11');   // the study's own last month (scripts/lab/gold2_results.md, odds table)
  eq([e.up, e.third], [false, 2], 'November 2026: below the 10-month average, expensive after inflation');
  near(e.q, 0.98, 0.012, 'share of cheaper months since 1971'); near(e.dip, 0.239, 0.002, 'fall from the 12-month high');
  near(e.rows.any.up, 0.59, 0.01, 'any month: gold higher a year later'); near(e.rows.trend.up, 0.48, 0.015, 'below the average: higher a year later'); near(e.rows.dip.up, 0.46, 0.015, 'after a fall of 10 %+'); near(e.rows.value.med, 0.40, 0.04, 'expensive third: middle 10-year result'); near(e.rows.cheap.med, 1.66, 0.06, 'cheap third: middle 10-year result'); }
{ const a = E(cut('2010-12'), 1370, '2011-01'), b = E({ ...L, g: L.g.map(x => x[0] > '2010-12' ? [x[0], x[1] * 9] : x).filter(x => x[0] <= '2010-12') }, 1370, '2011-01');
  eq(a.rows, b.rows, 'nothing after the reading\'s month is used'); }
eq([E(null, 100, '2026-12'), E(L, 0, '2026-12'), E(cut('2026-05'), 3000, '2026-12')], [null, null, null], 'no file, no price, or a history that is months behind → no reading');
eq(E(L, 3630, '2026-12') !== null, true, 'the current month works with today\'s price');
{ const T = s => Date.parse(s + 'T00:00:00Z') / 1000, days = []; for (let d = 1; d <= 31; d++) days.push([T(`2026-12-${String(d).padStart(2, '0')}`), 3600]); for (let d = 1; d <= 9; d++) days.push([T(`2027-01-0${d}`), 9999]);
  const r = updateGoldLong(L, { daily: { timestamps: days.map(x => x[0]), closes: days.map(x => x[1]) }, cpi: [['2026-11', 1], ['2026-12', 337], ['2027-01', 900]], nowISO: '2027-01-10' });
  eq([r.added, r.file.g.at(-1), r.cpiAdded, r.file.cpi.at(-1)], [1, ['2026-12', 3600], 1, ['2026-12', 337]], 'a finished month is added, the running one is not; stored prices never change; an impossible CPI value is refused');
  eq(updateGoldLong(L, { daily: { timestamps: days.slice(0, 5).map(x => x[0]), closes: [1, 2, 3, 4, 5] }, nowISO: '2027-01-10' }).added, 0, 'too few days → the month waits');
  eq(JSON.parse(formatGoldLong(r.file)), r.file, 'file format round-trips'); eq([parseCpiCsv('<html>'), parseCpiCsv(null)], [null, null], 'an error page is not a CPI file'); }
{ const nov = L.g.find(x => x[0] === '2026-11')[1], cbL = { ...cut('2026-10'), cb: L.cb.filter(x => x[0] <= '2026-10') }, e = E(cbL, nov, '2026-11').cb;   // scripts/lab/gold3_results.md
  near(e.t, 644, 1, 'central banks: tonnes in 12 months'); near(e.pct, 0.0176, 0.0003, 'in percent'); eq([e.since, e.hi.n, e.any.n], [2009, 119, 192], 'months of strong buying, and all months of the same years (the study has 193: the page leaves out the running month)'); near(e.hi.up, 0.55, 0.006, 'after strong buying: higher a year later'); near(e.any.up, 0.64, 0.006, 'any month of those years');
  eq(E({ ...cbL, cb: cbL.cb.filter(x => x[0] <= '2026-01') }, nov, '2026-11').cb, null, 'holdings more than 8 months old are not shown'); eq(E({ ...cbL, cb: undefined }, nov, '2026-11').cb, null, 'a file without holdings still works');
  const x = o => o.map(([p, v]) => `<Obs TIME_PERIOD="${p}" OBS_VALUE="${v}" />`).join(''), oz = t => t / 31.1034768 * 1e6, last = L.cb.at(-1), nx = '2026-11';
  eq(parseImfGold(x([['2026-M11', oz(37200)], ['2026-M10', oz(37170)], ['2026-M09', 5]])), [['2026-10', 37170], [nx, 37200]], 'IMF file read, nonsense refused'); eq(parseImfGold('<html>'), null, 'an error page is not data');
  const base = { ...L, cb: L.cb.filter(q => q[0] <= '2026-10') }, u = updateGoldLong(base, { cb: [['1990-01', 1], ['2026-10', 37170], [nx, 37200], ['2027-03', 37300]], nowISO: '2026-12-24' });
  eq([u.cbAdded, u.file.cb.at(-1), u.file.cb.at(-2), u.file.cb.find(q => q[0] === '1990-01')], [1, [nx, 37200], ['2026-10', 37170], L.cb.find(q => q[0] === '1990-01')], 'a new month is added, a recent one revised, old ones stay, no gap'); eq(updateGoldLong(base, { cb: [[nx, 50000]], nowISO: '2026-12-24' }).file, base, 'an impossible jump is refused'); }
{ const h = grab('_goldEvalHTML'); eq([/Do not add gold now/.test(h), /Buy your usual amount/.test(h), /\bsell\b/i.test(h)], [true, true, false], 'advice follows the target share; the card never says sell'); }
{ const fx = vm.createContext({}); vm.runInContext(grab('_goldAvg200') + grab('_goldFalling'), fx); const f = vm.runInContext('_goldFalling', fx), flat = n => Array(n).fill(4000), h = grab('_goldEvalHTML');   // caution line (scripts/lab/gold6_results.md)
  eq([f({ usdOz: 4100, closes: flat(300) }), f({ usdOz: 3600, closes: flat(150) }), f(null), f({ usdOz: 3600 })], [null, null, null, null], 'no caution above the 200-day average, with too little history, or without data');
  const x = f({ usdOz: 3400, closes: [...flat(100), ...Array(100).fill(1), ...flat(200)] }); eq([+x.pct.toFixed(3), x.ma], [-0.15, 4000], 'below the average of the LAST 200 closes → caution with the price at which it ends');
  eq([/F = \/\^Do not\/\.test\(plan\) \? null/.test(h), /for comfort, not for gain/.test(h), /Optional: pay half now, and the rest when/.test(h)], [true, true, true], 'the caution never changes the plan and says what it is worth'); }
{ const dx = vm.createContext({ Date, Math }); vm.runInContext('var _snapshotData = null;' + grab('_goldDollarRow'), dx); const go = d => { dx.__d = d; return vm.runInContext('_snapshotData = { dollar: __d }; _goldDollarRow((l, v, x) => [v, x], x => (x >= 0 ? "+" : "−") + Math.round(Math.abs(x) * 100) + "%")', dx); }, t = new Date().toISOString().slice(0, 10);   // gold7_results.md
  eq([go({ p: 106.2, ma200: 100.9, y1: .08, asOf: t })[0], /explains part of the pressure/.test(go({ p: 106.2, ma200: 100.9, asOf: t })[1]), /does not say what gold does next/.test(go({ p: 90, ma200: 100, asOf: t })[1])], ['strong, +5% vs its 200-day average', true, true], 'dollar line: explains, does not predict');
  eq([go(null), go({ p: 106, ma200: 100, asOf: '2026-01-01' }), go({ p: 106, ma200: 0, asOf: t })], ['', '', ''], 'no line without fresh figures'); }
console.log(`gold evaluator tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
