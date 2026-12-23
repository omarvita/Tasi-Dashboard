// TASI year-to-date (owner's screenshot 2026-12-23: "+0.0%"): always against the last close of the previous year. node tests/ytd.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), src = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const i = src.indexOf('function _ytdFrac('), fn = src.slice(i, src.indexOf('\n}\n', i) + 2), D = Date, at = iso => class extends D { constructor(...a) { super(...(a.length ? a : [iso])); } static UTC(...a) { return D.UTC(...a); } };
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); } };
const f = (now, c, d, px) => { const x = vm.createContext({ Date: at(now), Math }); vm.runInContext(fn, x); const v = vm.runInContext('_ytdFrac', x)(c, d.map(s => D.parse(s + 'T12:00:00Z') / 1000), px); return v == null ? null : +v.toFixed(4); };
eq(f('2026-12-23T08:00:00Z', [10000, 10200, 9890], ['2025-12-31', '2026-01-04', '2026-12-22']), -0.011, 'base = the last close of 2025, not the first of 2026');
eq(f('2026-12-23T08:00:00Z', [9890], ['2026-12-22']), null, 'only today\'s bar → no figure, never +0.0%');
eq(f('2026-12-23T08:00:00Z', [9000, 9890], ['2025-06-01', '2026-12-22']), null, 'a gap at the turn of the year → no figure');
eq(f('2027-01-03T08:00:00Z', [9900, 9950], ['2026-12-30', '2026-12-31']), 0, 'before the first trading day of a new year: 0');
eq(f('2027-01-03T12:30:00Z', [9900, 10000], ['2026-12-30', '2026-12-31'], 10100), 0.01, 'the live level is used');
const job = fs.readFileSync(join(ROOT, 'scripts/fetch_market_data.mjs'), 'utf8'); eq(/const b0 = y0 > 0 \? y0 - 1 : -1;/.test(job) && /closes\[b0\]/.test(job), true, 'the server measures the same way');
console.log(`year-to-date tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
