// Review #3 batch C (2026-12-22): refilled trading days, stock discovery without the StockAnalysis list, OHLCV top-ups of illiquid stocks,
// SAMA repo source, publication dates. Run alone: node tests/data_jobs.test.mjs (also imported by run_tests).
import fs from 'node:fs';
import vm from 'node:vm';
import { fillClosesFromOhlcv } from '../scripts/lib/closes_merge.mjs';
import { discover, newCandidates } from '../scripts/lib/universe.mjs';
import { planOhlcv } from '../scripts/lib/ohlcv.mjs';
import { buildRatesBlock } from '../scripts/lib/rates.mjs';
import { recordFirstSeen } from '../scripts/lib/stmt_dates.mjs';
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const D = 86400, T = n => 1797750000 + n * D;
// ── refill ──
{ const cl = { 'A.SR': { c: [10, 10.1, 10.3, 10.4], t: [T(0), T(1), T(3), T(4)] } };
  const f = { t: [T(0), T(1), T(2), T(3), T(4), T(5)], c: [10, 10.1, 10.2, 10.3, 10.4, 10.5], v: [5, 5, 7, 5, 5, 5] };
  const r = fillClosesFromOhlcv(cl, () => f);
  eq([r.closes['A.SR'].c, r.stats], [[10, 10.1, 10.2, 10.3, 10.4], { stocks: 1, days: 1, basis: 0 }], 'a missing traded day is put back; days after the last stored close are not added');
  eq(cl['A.SR'].c.length, 4, 'the input is not modified');
  eq(fillClosesFromOhlcv(cl, () => ({ ...f, v: [5, 5, 0, 5, 5, 5] })).stats.days, 0, 'a day without any trade is a placeholder → not added');
  eq(fillClosesFromOhlcv(cl, () => ({ ...f, c: f.c.map((x, i) => i < 3 ? x / 2 : x) })).stats, { stocks: 0, days: 0, basis: 1 }, 'neighbour on another split basis → refused');
  eq(fillClosesFromOhlcv(cl, () => { throw new Error('locked'); }).closes['A.SR'].c.length, 4, 'unreadable file → series as it was');
}
// ── discovery without the StockAnalysis list ──
{ const row = (code, ind = 'Steel') => ({ code, name: 'N' + code, type: 'stock', subtype: 'common', sector: 'X', industry: ind, mcap: 1e9 });
  const tv = Array.from({ length: 260 }, (_, i) => row(String(1000 + i))).concat([row('4999'), row('4998'), row('9700')]);
  const base = new Set(tv.slice(0, 259).map(r => r.code + '.SR'));
  const prev = { v: 1, stocks: { '4998.SR': { n: 'Old', s: 'Materials', first: '2026-12-06' } }, checked: '2026-12-08', counts: { sa: 383 }, notListed: { '1000.SR': '2026-11-01' } };
  const cand = newCandidates(tv, new Set([...base, '4998.SR'])).map(r => r.code);
  eq(cand, ['1259', '4999'], 'unknown Main-Market stocks only (Nomu and known ones left out)');
  const r = discover({ base, prev, tv, sa: null, today: '2026-12-22', confirmed: new Set(['4999']) });
  eq([Object.keys(r.uni.stocks), r.uni.checked, r.report.unconfirmed, r.report.gone, r.uni.notListed], [['4998.SR', '4999.SR'], '2026-12-22', ['1259.SR'], [], { '1000.SR': '2026-11-01' }], 'only the confirmed stock joins; nothing is marked gone or unlisted without the list');
  const r0 = discover({ base, prev, tv, sa: null, today: '2026-12-22' });
  eq([Object.keys(r0.uni.stocks), r0.uni.checked], [['4998.SR'], '2026-12-08'], 'no list and no confirmation → nothing changes and the check date stays old (the page warns)');
}
// ── OHLCV top-ups: a run before the open must not block the one after the close ──
{ const at = (iso, h) => Date.parse(iso + 'T00:00:00Z') + (h - 3) * 36e5, day = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 864e5);
  const ix = top => ({ v: 1, stocks: { '1010.SR': { n: 9, first: '2026-12-01', last: '2026-12-15', bf: '2026-12-01', top } } });
  const plan = (top, now, want) => planOhlcv({ tickers: ['1010.SR'], index: ix(top), latest: { per: { '1010.SR': day(want) }, market: day(want) }, nowMs: now }).tasks.length;
  eq([plan('2026-12-16', at('2026-12-17', 8), '2026-12-16'), plan('2026-12-16', at('2026-12-17', 17), '2026-12-17')], [0, 1], 'settled for yesterday: skipped before the open, asked again after the close');
}
// ── SAMA repo: TradingView's unchanged old value is not a cut ──
{ const block = { v: 1, repo: { src: 'BIS', asOf: '2026-12-13', steps: [['2026-09-16', 4.5], ['2026-12-10', 4.75]], now: { v: 4.5, at: '2026-12-21', src: 'TradingView' } } };
  const r = buildRatesBlock(block, { tvRepo: { v: 4.5, at: '2026-12-22' }, nowMs: 1 }).block;
  eq(r.repo.now, { v: 4.5, at: '2026-12-22', src: 'TradingView' }, 'same TradingView value again → no change day');
  const src = fs.readFileSync(new URL('../TASI_Dashboard.html', import.meta.url), 'utf8'), i = src.indexOf('function _repoNow('), j = src.indexOf('\n}\n', i) + 2;
  const run = b => { const c = vm.createContext({ _rates: { steps: b.repo.steps, asOf: b.repo.asOf, now: b.repo.now } }); vm.runInContext(src.slice(i, j), c); return vm.runInContext('_repoNow()', c); };
  eq([run(r).v, run(r).prev, run(r).src], [4.75, 4.5, 'BIS'], 'page: the 10 December hike (4.50 → 4.75) is shown, from BIS');
  const r2 = buildRatesBlock(r, { tvRepo: { v: 5, at: '2027-01-28' }, nowMs: 1 }).block;
  eq([run(r2).v, run(r2).src], [5, 'TradingView'], 'a value TradingView changed AFTER BIS\'s last step is the newer one');
  const r3 = buildRatesBlock(r2, { tvRepo: { v: 5, at: '2027-01-29' }, nowMs: 1 }).block;
  eq([r3.repo.now.chg, run(r3).v], ['2027-01-28', 5], '… and stays so on later days');
}
// ── publication dates ──
{ const st = (q, a) => ({ quarterly: { is: q.map(d => ({ fiscal_date: d, net_income: 1 })) }, annual: { is: (a || []).map(d => ({ fiscal_date: d, revenue: 1 })) } });
  const prev = { 'A.SR': st(['2026-09-30']) }, now = { 'A.SR': st(['2026-12-31', '2026-09-30', '2021-03-31'], ['2026-12-31']), 'B.SR': st(['2026-12-31']) };
  const r = recordFirstSeen(null, prev, now, '2027-02-10');
  eq([r.dates.stocks, r.dates.since, r.added.length], [{ 'A.SR': { q: { '2026-12-31': '2027-02-10' }, a: { '2026-12-31': '2027-02-10' } } }, '2027-02-10', 2], 'new periods get today\'s date; an old backfilled quarter and a stock seen for the first time do not');
  eq(recordFirstSeen(r.dates, now, now, '2027-02-17').dates.stocks['A.SR'].q['2026-12-31'], '2027-02-10', 'a recorded date never moves');
  eq(recordFirstSeen(r.dates, prev, now, '2027-02-17').added.length, 0, 'recorded once');
}
console.log(`data jobs tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
