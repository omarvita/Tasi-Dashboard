// Dividend history (owner 2026-12-29: opens at once, saved on the device and in Google Drive): the server's list first, then the saved copy, Yahoo only
// for what the server does not follow; two copies are merged without mixing lists. node tests/dividend_store.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const i = html.indexOf('const _DIV_LS = '), block = html.slice(i, html.indexOf('// ── WEB SCRAPING — StockAnalysis.com ──', i));
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const NOW = Date.now(), DAY = 864e5, sec = d => Date.parse(d) / 1000;
const make = (o = {}) => { const ls = { ...(o.ls || {}) }, calls = []; const c = vm.createContext({ console: { warn() {} }, JSON, Object, Date, Math, Number, Array, Set, AbortSignal, encodeURIComponent, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: k => k in ls ? ls[k] : null, setItem: (k, v) => { ls[k] = String(v); } },
  allData: [{ ticker: 'A.SR', price: 20 }], fetchWithProxy: async u => { calls.push(u); return o.live === undefined ? {} : { chart: { result: [o.live] } }; } });
  vm.runInContext(`let _corpEv = ${JSON.stringify(o.ev || {})}, _corpEvAsOf = ${o.asOf || 0}, _corpEvMiss = ${o.miss ? `new Set(${JSON.stringify(o.miss)})` : 'null'}, _snapshotData = ${JSON.stringify(o.snap || null)}, GD_TOKEN = null; ` + block, c); return { run: s => vm.runInContext(s, c), ls, calls }; };
const D = [[sec('2025-05-01'), 0.5], [sec('2026-05-01'), 1]];
{ const m = make({ ev: { 'A.SR': { d: D } }, asOf: NOW - DAY }), r = await m.run("fetchDividendSchedule('A.SR')"); eq([r.map(x => [x.date, x.amount, x.yieldAtPrice]), r.src, m.calls.length], [[['2026-05-01', 1, 5], ['2025-05-01', 0.5, 2.5]], 'server', 0], 'the server\'s list, newest first, no request');
  eq([m.run('_divStoreFromServer()'), m.run('_divStoreFromServer()'), JSON.parse(m.ls.TASI_div_saved).data], [true, false, { 'A.SR': { d: D } }], 'kept on the device, once'); }
{ const snap = { closes: { 'B.SR': [1] } }, a = make({ ev: { 'A.SR': { d: D } }, asOf: NOW, miss: [], snap }), b = make({ ev: { 'A.SR': { d: D } }, asOf: NOW, miss: ['B.SR'], snap, live: {} }), c = make({ ev: { 'A.SR': { d: D } }, asOf: NOW, snap, live: {} });
  const go = async m => { const r = await m.run("fetchDividendSchedule('B.SR')"); return [r.length, r.src, m.calls.length]; }; eq([await go(a), await go(b), await go(c)], [[0, 'server', 0], [0, 'live', 1], [0, 'live', 1]], '"none on record" only when the server really read it'); eq((await b.run("fetchDividendSchedule('B.SR')")).src, 'saved', '… and the answer is remembered'); }
{ const st = (at, d = D) => ({ TASI_div_saved: JSON.stringify({ v: 1, fetched: 0, data: { F: { d, at } } }) }), a = make({ ls: st(NOW - DAY) }), b = make({ ls: st(NOW - 8 * DAY), live: { events: { dividends: { x: { date: 1000, amount: 3 } } } } }), c = make({ ls: st(NOW - 80 * DAY) }), d = make();
  eq([(await a.run("fetchDividendSchedule('F')")).src, a.calls.length], ['saved', 0], 'a fund: a week from the saved copy'); eq([(await b.run("fetchDividendSchedule('F')")).map(x => x.amount), JSON.parse(b.ls.TASI_div_saved).data.F.d], [[3], [[1000, 3]]], 'then read again and saved'); eq([(await c.run("fetchDividendSchedule('F')")).length, c.calls.length], [2, 2], 'Yahoo not reachable: the older copy is shown'); eq(await d.run("fetchDividendSchedule('F')"), null, 'nothing at all → null, never "no dividends"'); }
{ const m = make({ ev: { 'A.SR': { d: D } }, asOf: NOW, live: { events: { dividends: { x: { date: 1000, amount: 3 } } } } }); eq([(await m.run("fetchDividendSchedule('A.SR', { from: '2010-01-01' })")).src, (await m.run("fetchDividendSchedule('A.SR', { from: '2020-01-01' })")).src], ['live', 'server'], 'bought before the server\'s 11 years → the full list'); }
{ const m = make(), M = (a, b) => m.run(`_divStoreMerge(${JSON.stringify(a)}, ${JSON.stringify(b)})`), S = (f, data) => ({ v: 1, fetched: f, data });
  const a = S(100, { X: { d: [[1, 2]] }, Y: { d: [[1, 1]] } }), b = S(200, { X: { d: [[1, 1], [2, 1]] }, F: { d: [[5, 5]], at: 150 } }), w = S(200, { X: { d: [[1, 1], [2, 1]] }, Y: { d: [[1, 1]], at: 100 }, F: { d: [[5, 5]], at: 150 } }), srt = o => ({ f: o.fetched, d: Object.fromEntries(Object.entries(o.data).sort()) });
  eq([srt(M(a, b)), srt(M(b, a))], [srt(w), srt(w)], 'the newer list wins whole, what only one side has stays, same result both ways'); eq(srt(M(M(a, b), b)), srt(w), 'merging again changes nothing'); eq([M(a, null).fetched, Object.keys(M('x', { data: [] }).data), Object.keys(M(a, S(300, { '<b>': { d: [] }, Z: 5 })).data).sort()], [100, [], ['X', 'Y']], 'a broken Drive file adds nothing and removes nothing'); }
eq(/miss: tickers\.filter\(tk => !\(tk in got\) && !prev\?\.data\?\.\[tk\]\)/.test(readFileSync(join(ROOT, 'scripts/fetch_market_data.mjs'), 'utf8')), true, 'the server says which tickers it could not read');
console.log(`dividend store tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
