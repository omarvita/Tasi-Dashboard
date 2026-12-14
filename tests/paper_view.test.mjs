#!/usr/bin/env node
// Page-side view of the live track record (review 2026-12-05): TASI + dividends comparison and the stop rule set in
// advance (_paperVsTasiTR / _paperStats in TASI_Dashboard.html). Synthetic records only.
// Run: node tests/paper_view.test.mjs — also imported by tests/run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
let passed = 0, failed = 0;
const eq = (got, want, msg) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); } };
const near = (a, b, tol, msg) => eq(Math.abs(a - b) <= tol, true, `${msg} (${a} vs ${b})`);
function extractFunction(name) {
  const start = html.indexOf(`function ${name}(`); if (start < 0) throw new Error(`function ${name} not found`);
  let depth = 0;
  for (let i = html.indexOf('{', start); i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1); }
  throw new Error('unbalanced ' + name);
}
const ctx = vm.createContext({ _pv3TasiYieldNow: () => ({ y: 0.04 }) });
vm.runInContext(html.match(/const _PAPER_STOP = [^\n]*/)[0].replace('const ', 'var '), ctx);
vm.runInContext(html.match(/const _paperDay = [^\n]*/)[0].replace('const ', 'var '), ctx);
for (const fn of ['_paperTrackStart', '_paperVsTasiTR', '_paperStats']) vm.runInContext(extractFunction(fn), ctx);
const { _paperStats } = ctx;

// daily points from start for `days` days; rule grows at `ra`/yr, TASI price at `ta`/yr
const days = (start, n) => { const out = [], d0 = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)); for (let i = 0; i <= n; i++) out.push(new Date(d0 + i * 864e5).toISOString().slice(0, 10)); return out; };
const rec = (n, ra, ta) => {
  const D = days('2026-12-03', n), yr = i => i / 365.25;
  return { start: '2026-12-03', rule: { startValue: 100000, slots: 10 }, tasi: D.map((d, i) => [d, 10000 * Math.pow(1 + ta, yr(i))]),
    tracks: { main: { nav: D.map((d, i) => [d, 100000 * Math.pow(1 + ra, yr(i))]), pos: {}, divs: [], fees: 0, cash: 0 } } };
};
{
  const s = _paperStats(rec(30, 0.10, 0.00), 'main');
  near(s.tasiTR, Math.pow(1.04, 30 / 365.25) - 1, 1e-9, 'TASI + dividends = price return grown by the dividend yield');
  near(s.excess, s.ret - s.tasiTR, 1e-12, 'excess = rule − TASI + dividends');
  eq(s.stop.map(r => r.ready), [false, false], 'one month in: neither stop check is ready');
  eq(s.stop.map(r => r.from), ['2027-12-03', '2028-12-02'], 'stop checks become ready 12 / 24 months after the start');
}
{
  const s = _paperStats(rec(400, -0.05, 0.10), 'main');   // rule −5%/yr vs TASI +10% + 4% div → ≈ −18 pts over 12 months
  eq([s.stop[0].ready, s.stop[0].hit, s.stop[1].ready], [true, true, false], '13 months, trailing by ~18 pts → 12-month stop rule reached; 24-month not ready');
  near(s.stop[0].excess, (0.95 - 1) - (1.10 * 1.04 - 1), 0.01, '12-month excess measured over the last 12 months');
}
{
  const s = _paperStats(rec(800, 0.06, 0.00), 'main');
  eq([s.stop[0].hit, s.stop[1].hit, s.stop[1].ready], [false, false, true], 'ahead of TASI + dividends → no stop over 12 or 24 months');
}
{
  // a track added later (mainCloud, own `start`): days, TASI and the stop-rule windows count from ITS start
  const P = rec(400, 0.05, 0.02), D = P.tracks.main.nav.map(p => p[0]), k = 100;
  P.tracks.mainCloud = { start: D[k], nav: D.slice(k).map((d, i) => [d, 100000 * Math.pow(1.10, i / 365.25)]), pos: {}, divs: [], fees: 0, cash: 0 };
  const c = _paperStats(P, 'mainCloud'), m = _paperStats(P, 'main');
  eq([c.start, m.start, Math.round(c.days), Math.round(m.days)], [D[k], '2026-12-03', 400 - k, 400], 'later track: its own start date and day count (main unchanged)');
  near(c.tasiRet, P.tasi[400][1] / P.tasi[k][1] - 1, 1e-12, 'later track: TASI over its own dates');
  near(c.ret, Math.pow(1.10, (400 - k) / 365.25) - 1, 1e-9, 'later track: return since its own start');
  eq([c.stop[0].ready, c.stop[0].from, m.stop[0].ready], [false, new Date(Date.parse(D[k] + 'T00:00:00Z') + 12 * 30.4375 * 864e5).toISOString().slice(0, 10), true], 'later track: the 12-month check waits for 12 months of ITS history');
  eq(_paperStats({ ...P, tracks: { main: P.tracks.main } }, 'mainCloud'), null, 'record without the track → null (nothing shown)');
}
console.log(`paper view tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
