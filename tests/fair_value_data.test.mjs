// A fair value belongs to the data it was calculated from (2026-12-23: values from before the statements arrived stayed for the whole session). node tests/fair_value_data.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const src = fs.readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8'), grab = n => { const i = src.search(new RegExp('(?:async )?function ' + n + '\\(')); if (i < 0) throw new Error('missing ' + n); return src.slice(i, src.indexOf('\n}\n', i) + 2); }, line = re => src.match(re)[0];
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const calls = [], ctx = { console: { log() {} }, setTimeout, window: {}, localStorage: { getItem: () => null }, Map, Promise, scheduleRender() {}, _dcfRescore: d => { d.rescored = true; }, calls };
vm.createContext(ctx);
vm.runInContext(['var _stmtSnapGenerated = 0, _snapshotData = null, _corpEv = {}, allData = [], _failed = "", DCF_VER = 5, GD_DCF_TTL = 30 * 864e5; var _loadSt = { prices: false, stmts: false }; function _loadFailed() { return _failed; }',
  'function _syncStmtMetrics(d) { if (d.syncFails) throw new Error("x"); if (d.lateYield) d.dy = d.lateYield; }',
  'async function buildDCF(d) { calls.push(d.ticker); d.dyAtCalc = d.dy ?? null; if (d.noValue) return; d.dcfPS = d.good && _stmtSnapGenerated ? 100 : 50; d._fvKey = _fvKey(d); }', grab('_fvKey'), line(/^const _dcfCacheOk = [^\n]+$/m).replace('const', 'var'), grab('_applyDCFFromMemory')].join('\n'), ctx);
const R = s => vm.runInContext(s, ctx), run = async () => { calls.length = 0; const n = await R('_applyDCFFromMemory()'); return [n, [...calls]]; };
R('allData = [{ ticker: "A", price: 10, ni: 1, good: true }, { ticker: "B", price: 10, ni: 1, good: true }, { ticker: "C", price: 0, ni: 1 }]');
eq(await run(), [0, []], 'prices and statements not in yet → nothing is calculated from half the data');
R('_loadSt.prices = true'); eq(await run(), [0, []], 'statements still missing → still nothing');
R('_loadSt.stmts = true; _stmtSnapGenerated = 111; _snapshotData = {}'); R('allData[0].dcfPS = 50; allData[0]._fvKey = ""; allData[1].dcfPS = 44');
eq([await run(), R('allData.map(d => d.dcfPS ?? null)')], [[2, ['A', 'B']], [100, 100, null]], 'a value from before the statements, or a quick P/E estimate, is replaced');
eq(await run(), [0, []], 'same data → not calculated again');
R('_corpEv = { A: { d: [[1, 2]], s: [] } }'); eq(await run(), [1, ['A']], 'a new dividend of one company → only that one');
R('_stmtSnapGenerated = 222'); eq((await run())[1], ['A', 'B'], 'a new statements file → all of them');
R('_stmtSnapGenerated = 333; allData[1].noValue = true'); await run(); eq(R('[allData[1].dcfPS, !!allData[1].rescored]'), [null, true], 'no value possible from the new data → the old one is dropped and the score follows');
const ok = (r, d = 'allData[0]') => R(`_dcfCacheOk(${JSON.stringify(r)}, Date.now(), ${d})`), key = R('_fvKey(allData[0])');
eq([ok({ dcfPS: 9, ver: 5, src: key }), ok({ dcfPS: 9, ver: 5 }), ok({ dcfPS: 9, ver: 5, src: 'old' }), ok({ dcfPS: 9, ver: 4, src: key }), ok({ dcfPS: 9, ver: 5, src: '' })], [true, false, false, false, false], 'a value saved on Google Drive is used only when it comes from the same data');
R('_stmtSnapGenerated = 444; allData = [{ ticker: "D", price: 10, ni: 1, good: true, lateYield: 0.11 }, { ticker: "E", price: 10, ni: 1, good: true, syncFails: true }]'); await run(); eq(R('allData.map(d => [d.dyAtCalc, d.dcfPS])'), [[0.11, 100], [null, 100]], 'the dividend yield is brought up to date before the calculation (2026-12-28: reports before prices → fair value without the dividend method); a failure there does not stop it');
R('_snapshotData = null'); eq([R('_fvKey(allData[0])'), ok({ dcfPS: 9, ver: 5, src: '' })], ['', false], 'before the prices: no key, no saved value');
eq(/if \(_fk\) gdSetStatement\(d\.ticker, \{ dcfResult: \{[^}]*src: _fk \}/.test(grab('buildDCF')), true, 'nothing without a key is saved to Google Drive');
console.log(`fair value / data tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
