#!/usr/bin/env node
// Daily close histories merged BY TRADING DAY with the previous snapshot (scripts/lib/closes_merge.mjs, used by
// scripts/fetch_market_data.mjs for stock closes + external ETFs and by scripts/restore_closes_from_git.mjs):
// same-day replace, gaps kept, leading / interior / trailing previous-only days, a split Yahoo applied (rescale
// up and down), noisy or conflicting overlaps, empty previous / missing fresh (carried), the last day never moving
// backwards, the year cap, the ETF shape and the market job's wiring.
// Run: node tests/closes_merge.test.mjs — also imported by tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeCloseSeries, mergeClosesMap, mergeExternalSeries, describeMerge, DAY } from '../scripts/lib/closes_merge.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const D0 = Date.UTC(2026, 0, 4) / 1000 / DAY;                 // a day number
const ts = d => (D0 + d) * DAY + 7 * 3600;                     // Yahoo's 07:00 UTC stamp of trading day d
const ser = (days, f) => ({ c: days.map(f), t: days.map(ts) });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const val = d => Math.round((50 + 10 * Math.sin(d / 7) + d * 0.01) * 100) / 100;
const dayIdx = t => Math.floor(t / DAY) - D0;
const at = (s, d) => { const i = s.t.findIndex(t => dayIdx(t) === d); return i < 0 ? null : s.c[i]; };

// ── basics ──
{
  const prev = ser(range(0, 99), val), fresh = ser(range(1, 100), d => (d === 99 ? 77.77 : val(d)));
  const m = mergeCloseSeries(prev, fresh);
  eq([m.c.length, dayIdx(m.t[0]), dayIdx(m.t[m.t.length - 1])], [101, 0, 100], 'union: previous first day kept, fresh last day added');
  eq(at(m, 99), 77.77, 'same day in both → the fresh value wins');
  eq([m.info.keptLead, m.info.keptInner, m.info.keptTrail, m.info.rescaled, m.info.dropped], [1, 0, 0, 0, 0], 'info: one leading day kept as stored');
  eq(m.t.every((t, i) => !i || t > m.t[i - 1]), true, 'output strictly ascending');
}
{
  const prev = ser(range(0, 50), val), fresh = ser(range(0, 50).filter(d => d !== 20 && d !== 21), val);
  const m = mergeCloseSeries(prev, fresh);
  eq([at(m, 20), at(m, 21), m.c.length, m.info.keptInner], [val(20), val(21), 51, 2], 'a day Yahoo dropped (2026-11-15 case) comes back from the previous snapshot');
}
{
  // night run: Yahoo dropped today's bar → the previous snapshot's last close is kept (never moves backwards)
  const prev = ser(range(0, 60), val), fresh = ser(range(1, 59), val);
  const m = mergeCloseSeries(prev, fresh);
  eq([dayIdx(m.t[m.t.length - 1]), m.info.keptTrail, m.info.last, m.info.prevLast], [60, 1, m.info.prevLast, m.info.prevLast], 'trailing day after Yahoo\'s last bar is kept: last close day never moves back');
}
{
  const fresh = ser(range(0, 30), val);
  const a = mergeCloseSeries(null, fresh), b = mergeCloseSeries({ c: [], t: [] }, fresh);
  eq([a.c, a.t], [fresh.c, fresh.t], 'empty previous → the fresh series as is');
  eq([b.c, b.t], [fresh.c, fresh.t], 'previous with no points → the fresh series');
  const c = mergeCloseSeries(fresh, null), d = mergeCloseSeries(fresh, { c: [], t: [] });
  eq([c.c, c.t, c.info.carried], [fresh.c, fresh.t, true], 'no fresh series (Yahoo dropped the stock / failed batch) → previous carried unchanged');
  eq(d.info.carried, true, 'fresh with no points → carried');
  eq(mergeCloseSeries(null, null).c, [], 'neither → empty');
}
{
  // invalid points (null / 0 / NaN closes) never enter the result
  const prev = { c: [10, null, 0, 12], t: [ts(0), ts(1), ts(2), ts(3)] }, fresh = { c: [11, NaN, 13], t: [ts(3), ts(4), ts(5)] };
  const m = mergeCloseSeries(prev, fresh);
  eq([m.c, m.t.map(dayIdx)], [[10, 11, 13], [0, 3, 5]], 'null / zero / NaN closes dropped; fresh wins day 3');
}

// ── Yahoo applied a split: previous-only days rescaled onto the fresh basis ──
{
  // 1-for-4.5 consolidation dated day 200: fresh history BEFORE it ×4.5; previous stored the old basis
  const raw = d => val(d) / (d < 200 ? 4.5 : 1);
  const prev = ser(range(0, 250), raw);                                        // unadjusted (as Yahoo served before)
  const fresh = ser(range(30, 260), d => Math.round(raw(d) * (d < 200 ? 4.5 : 1) * 100) / 100);   // Yahoo now adjusted
  const m = mergeCloseSeries(prev, fresh);
  eq(m.info.rescaled, 30, 'consolidation: the 30 leading previous-only days rescaled');
  eq(m.info.factors.length === 1 && Math.abs(m.info.factors[0].f - 4.5) < 0.01, true, 'factor ≈ 4.5 found from the overlap next to them');
  const off = range(0, 29).map(d => Math.abs(at(m, d) / val(d) - 1)).reduce((a, b) => Math.max(a, b), 0);
  eq(off < 0.003, true, `rescaled leading days continue the fresh basis (max off ${(off * 100).toFixed(2)}%)`);
}
{
  // 1-for-10 bonus (1 new share per 10 → closes before ×10/11): rescale DOWN
  const f = 10 / 11;
  const prev = ser(range(0, 120), val);
  const fresh = ser(range(20, 130), d => Math.round(val(d) * (d < 100 ? f : 1) * 100) / 100);
  const m = mergeCloseSeries(prev, fresh);
  eq([m.info.rescaled, m.info.keptLead, m.info.dropped], [20, 20, 0], 'bonus issue: 20 leading days rescaled down');
  eq(Math.abs(at(m, 5) / (val(5) * f) - 1) < 0.002, true, 'bonus: day 5 on the new basis');
  eq(at(m, 110), val(110), 'bonus: days after the split identical in both → fresh');
}
{
  // a dropped day BETWEEN the split and the overlap edge: left ratio 1/f ≠ right ratio 1 → ambiguous → dropped
  const prev = ser(range(0, 120), val);
  const fresh = ser(range(20, 130).filter(d => d !== 100), d => Math.round(val(d) * (d < 100 ? 0.5 : 1) * 100) / 100);
  const m = mergeCloseSeries(prev, fresh);
  eq([at(m, 100), m.info.dropped, m.info.droppedDays.length], [null, 1, 1], 'interior day at the split boundary (sides disagree) → dropped and reported');
  eq(m.info.rescaled, 20, '… the leading days are still rescaled ×0.5');
}
{
  // interior day well inside the pre-split stretch: both sides agree on the factor → rescaled
  const prev = ser(range(0, 120), val);
  const fresh = ser(range(20, 130).filter(d => d !== 60), d => Math.round(val(d) * (d < 100 ? 0.5 : 1) * 100) / 100);
  const m = mergeCloseSeries(prev, fresh);
  eq([Math.abs(at(m, 60) / (val(60) * 0.5) - 1) < 0.002, m.info.dropped], [true, 0], 'interior day with a consistent ratio on both sides → rescaled, kept');
}

// ── noisy overlaps ──
{
  // a couple of revised ticks in the overlap do not break the ratio (median of the window)
  const prev = ser(range(0, 80), val);
  const fresh = ser(range(5, 80), d => (d === 6 || d === 8 ? val(d) * 1.2 : val(d)));
  const m = mergeCloseSeries(prev, fresh);
  eq([m.info.keptLead, m.info.rescaled, m.info.dropped, at(m, 2)], [5, 0, 0, val(2)], 'two revised ticks next to the edge: leading days kept as stored');
}
{
  // garbage overlap (another series): noisy, ratio off 1 → leading days dropped, trailing day still kept
  let x = 7;
  const rnd = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  const prev = ser(range(0, 60), val);
  const fresh = ser(range(10, 59), () => Math.round((20 + 200 * rnd()) * 100) / 100);
  const m = mergeCloseSeries(prev, fresh);
  eq([m.info.noisy, m.info.keptLead, m.info.dropped >= 10, m.info.keptTrail, dayIdx(m.t[m.t.length - 1])], [true, 0, true, 1, 60], 'noisy overlap off 1: leading days dropped (logged), trailing day kept');
}
{
  // noisy overlap that is still ≈ 1 in the median → kept unscaled (flagged noisy)
  const prev = ser(range(0, 60), val);
  const fresh = ser(range(10, 60), d => (d % 3 === 0 ? val(d) * 1.03 : d % 3 === 1 ? val(d) * 0.97 : val(d)));
  const m = mergeCloseSeries(prev, fresh);
  eq([m.info.noisy, m.info.keptLead, m.info.rescaled, at(m, 3)], [true, 10, 0, val(3)], 'noisy but centred on 1 → previous-only days kept as stored');
}
{
  // low-priced stock: 2-decimal rounding alone is not a "split"
  const prev = ser(range(0, 40), d => Math.round((0.95 + 0.01 * (d % 5)) * 100) / 100);
  const fresh = ser(range(3, 40), d => Math.round((0.95 + 0.01 * (d % 5)) * 100) / 100 + (d % 2 ? 0.01 : 0));
  const m = mergeCloseSeries(prev, fresh);
  eq([m.info.rescaled, m.info.dropped, m.info.keptLead], [0, 0, 3], 'sub-1 SAR stock: ±0.01 rounding differences do not rescale or drop');
}

// ── cap + map + ETF shape + log ──
{
  const prev = ser(range(0, 900), val), fresh = ser(range(800, 1000), val);
  const m = mergeCloseSeries(prev, fresh, { maxYears: 1 });
  eq([dayIdx(m.t[0]) >= 1000 - 366, m.info.trimmed > 0], [true, true], 'maxYears keeps only the newest N years');
}
{
  const prevMap = { 'A.SR': ser(range(0, 30), val), 'B.SR': ser(range(0, 30), val), 'GONE.SR': ser(range(0, 30), val) };
  const freshMap = { 'A.SR': ser(range(2, 31), val), 'C.SR': ser(range(10, 31), val) };
  const { closes, stats } = mergeClosesMap(prevMap, freshMap, ['A.SR', 'B.SR', 'C.SR']);
  eq(Object.keys(closes), ['A.SR', 'B.SR', 'C.SR'], 'map: universe order; a ticker dropped from the universe is not carried');
  eq([closes['A.SR'].c.length, closes['B.SR'].c.length, stats.fresh, stats.carried, stats.keptLead], [32, 31, 2, 1, 2], 'map: A merged, B carried (no fresh series), C fresh only');
  eq(stats.firstDay, new Date(ts(0) * 1000).toISOString().slice(0, 10), 'map: earliest first close reported');
  const line = describeMerge(stats);
  eq(/2 fresh from Yahoo, 1 carried/.test(line) && /first close/.test(line), true, 'describeMerge: one readable log line');
}
{
  const pe = { p: 1, closes: [1, 2, 3], timestamps: [ts(0), ts(1), ts(2)] }, fe = { p: 4, closes: [3.1, 4], timestamps: [ts(2), ts(3)] };
  const m = mergeExternalSeries(pe, fe);
  eq([m.closes, m.timestamps.map(dayIdx)], [[1, 2, 3.1, 4], [0, 1, 2, 3]], 'ETF {closes, timestamps} shape merged the same way');
}

// ── market-wide Yahoo gap days vs a bar Yahoo removed for ONE stock ──
{
  const days = range(0, 40);
  const prevMap = {}, freshMap = {};
  for (let k = 0; k < 10; k++) {
    const tk = `S${k}.SR`, f = d => val(d) + k;
    prevMap[tk] = ser(days, f);
    // day 20 missing for EVERY stock (2026-11-15 case); day 30 missing only for S0 (Yahoo removed its placeholder)
    freshMap[tk] = ser(days.filter(d => d !== 20 && !(k === 0 && d === 30)), f);
  }
  const g = (await import('../scripts/lib/closes_merge.mjs')).glitchDays(freshMap);
  eq([g.has(D0 + 20), g.has(D0 + 30), g.has(D0 + 5)], [true, false, false], 'glitchDays: a day no series has = gap; one series missing (10 %) = not a gap');
  const { closes, stats } = mergeClosesMap(prevMap, freshMap, Object.keys(prevMap));
  eq([at(closes['S3.SR'], 20), at(closes['S0.SR'], 20), at(closes['S0.SR'], 30)], [val(20) + 3, val(20), null], 'map: market-wide gap day restored for every stock; the single-stock removed bar is not');
  eq([stats.keptInner, stats.removed, stats.gapDays], [10, 1, [new Date(ts(20) * 1000).toISOString().slice(0, 10)]], 'map stats: 10 kept on the gap day, 1 removed bar, gap day listed');
  const line = describeMerge(stats);
  eq(/1 single-stock bars Yahoo removed not kept/.test(line), true, 'describeMerge mentions removed single-stock bars');
  // the series-level filter: innerOk false → removed (counted), leading / trailing days never filtered
  const m = mergeCloseSeries(ser(range(0, 30), val), ser(range(3, 27).filter(d => d !== 10), val), { innerOk: () => false });
  eq([m.info.removed, m.info.keptLead, m.info.keptTrail, at(m, 10)], [1, 3, 3, null], 'innerOk=false drops only interior days; leading and trailing kept');
}

// ── one-off restore helper (scripts/restore_closes_from_git.mjs) ──
{
  const { fillFromOlderSnapshot, newRestoreAcc, closesSpan } = await import('../scripts/lib/closes_merge.mjs');
  const mk = (from, to, skip = () => false, f = val) => { const o = {}; for (let k = 0; k < 6; k++) o[`S${k}.SR`] = ser(range(from, to).filter(d => !skip(d, k)), d => f(d) + k); return o; };
  const cur = { generated: 3, closes: mk(10, 60, (d, k) => d === 40 || (k === 2 && d === 50)), external: { SPY: { p: 1, closes: [5, 6], timestamps: [ts(58), ts(59)] } }, quotes: { x: 1 } };
  const newer = { closes: mk(5, 55), external: { SPY: { closes: [4, 5], timestamps: [ts(57), ts(58)] } } };    // has day 40 + day 50 for S2
  const older = { closes: mk(0, 45, () => false, d => val(d) * 2) };                                             // a "split" since: ×2 basis
  const acc = newRestoreAcc(cur);
  const keep = JSON.stringify(cur.closes['S1.SR'].c.slice(-10));
  fillFromOlderSnapshot(cur, newer, acc); fillFromOlderSnapshot(cur, older, acc);
  eq([at(cur.closes['S1.SR'], 40), at(cur.closes['S2.SR'], 50)], [val(40) + 1, null], 'restore: market-wide gap day filled from the newest snapshot; single-stock removed bar not');
  eq([dayIdx(cur.closes['S0.SR'].t[0]), at(cur.closes['S0.SR'], 7)], [0, val(7)], 'restore: older history filled (newest snapshot first wins day 7)');
  eq(Math.abs(at(cur.closes['S0.SR'], 2) / ((val(2) * 2) * (val(12) / (val(12) * 2))) - 1) < 0.01, true, 'restore: days only in an older snapshot on another basis are rescaled onto today\'s');
  eq(JSON.stringify(cur.closes['S1.SR'].c.slice(-10)), keep, 'restore: the current file\'s own values never change');
  eq([cur.external.SPY.closes, cur.external.SPY.timestamps.map(dayIdx), cur.external.SPY.p, cur.quotes], [[4, 5, 6], [57, 58, 59], 1, { x: 1 }], 'restore: ETF closes filled, other fields untouched');
  eq([acc.snaps, acc.days[new Date(ts(40) * 1000).toISOString().slice(0, 10)], acc.stocks['S0.SR']], [2, 6, 11], 'restore stats: snapshots read, stocks per restored day, days per stock');
  eq(closesSpan(cur.closes).first, new Date(ts(0) * 1000).toISOString().slice(0, 10), 'closesSpan: earliest first close');
}

// ── real data: a git-history snapshot + the committed one (no network) ──
{
  const cur = JSON.parse(readFileSync(join(ROOT, 'data', 'market_snapshot.json'), 'utf8'));
  const tk = Object.keys(cur.closes)[0], s = cur.closes[tk];
  // simulate tomorrow's fresh download: window shifted by 5 days, one interior day missing, no bar for today
  const fresh = { c: s.c.slice(5, -1).filter((_, i) => i !== 100), t: s.t.slice(5, -1).filter((_, i) => i !== 100) };
  const m = mergeCloseSeries(s, fresh);
  eq([m.c.length, m.t[0], m.t[m.t.length - 1], m.info.rescaled, m.info.dropped], [s.c.length, s.t[0], s.t[s.t.length - 1], 0, 0], `real ${tk}: shifted / holed / short fresh window → nothing lost, nothing rescaled`);
  eq(JSON.stringify(m.c) === JSON.stringify(s.c), true, `real ${tk}: values identical to the stored series`);
}

// ── the market job uses it (wiring) ──
{
  const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
  eq(/import \{[^}]*mergeClosesMap[^}]*\} from '\.\/lib\/closes_merge\.mjs'/.test(job), true, 'fetch_market_data imports the merge');
  eq(/mergeClosesMap\(prevSnap\?\.closes/.test(job), true, 'stock closes merged with the previous snapshot');
  eq(/mergeExternalSeries\(/.test(job), true, 'external ETF closes merged too');
  eq(/range=5y&interval=1d/.test(job), true, 'spark download unchanged (5y window; history beyond it comes from the merge)');
}

console.log(`closes merge tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
