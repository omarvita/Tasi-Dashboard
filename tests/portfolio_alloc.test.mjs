#!/usr/bin/env node
// ⚖ Portfolio pack — allocation & rebalancing (TASI_Dashboard.html): sleeve settings, the 5/25 band rule and the trade to
// the band EDGE, the new-money planner (Strategy-card slots first, never above a target / the bitcoin risk cap, no bitcoin
// while the trend says OUT, leftover → cash), weekly alignment across Saudi / US / 7-day calendars, risk contributions vs a
// hand computation, the bitcoin cap solver, effective number of bets, the bitcoin trend rule, and the Drive merge of the
// additive portfolioV3.alloc field (newest ts wins; a side without it keeps the other's). REAL page functions in node:vm.
// Run: node tests/portfolio_alloc.test.mjs — also imported by tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
function fn(name) {
  const m = new RegExp(`function ${name}\\(`).exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1) + '\n';
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const line = re => { const m = html.match(re); if (!m) throw new Error('not found: ' + re); return m[0] + '\n'; };
const block = (start, endRe) => { const i = html.indexOf(start); if (i < 0) throw new Error('not found: ' + start); const rest = html.slice(i); const m = endRe.exec(rest); return rest.slice(0, m.index + m[0].length) + '\n'; };

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('✗ ' + m); } };
const eq = (a, b, m) => { const g = Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b); if (g) pass++; else { fail++; console.error(`✗ ${m}\n    expected: ${JSON.stringify(b)}\n    actual:   ${JSON.stringify(a)}`); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ± ${tol})`);

// ── sandbox with the pure allocation functions + the helpers they call ──
const ctx = vm.createContext({ console, Math, Number, JSON, Date, Object, Array, Infinity, NaN, isFinite, parseFloat });
let src = '';
src += block('const _ALLOC_SLEEVES = [', /\n\];/);
src += line(/const _ALLOC_WEEKS = [^\n]+/);
src += line(/const _ALLOC_GOLD_ETF = [^\n]+/);
src += line(/const _BTC_ETF = \{[\s\S]*?\};/);
src += line(/const _AM_KIND = \{[\s\S]*?\n\};/);
src += line(/const _CLOUD_T = [^\n]+/);
for (const n of ['_isSpotBitcoinETF', '_atNormSeries', '_atDespike', '_trend200Of', '_cloudOf',
  '_pv3AllocSettings', '_pv3AllocOut', '_pv3SleeveOf', '_allocBand', '_allocBandCheck', '_allocWaterFill', '_allocPlan', '_allocDay',
  '_allocThursdays', '_allocWeekly', '_allocWeeklyCoverage', '_allocMixReturns', '_allocCov', '_allocRiskContrib', '_allocEffBets',
  '_allocBtcCap', '_allocRisk', '_allocBtcTrend']) src += fn(n);
vm.runInContext(src.replace(/^const /gm, 'var '), ctx);
const X = ctx;

// ════════ settings ════════
{
  const d = X._pv3AllocSettings(null);
  eq([d.v, d.rule, d.btcMode, d.btcRiskCap, d.ts], [1, '5/25', 'static', 5, 0], 'defaults: rule 5/25, bitcoin static, risk cap 5 %');
  eq(Object.values(d.targets).every(v => v === null) && Object.values(d.bands).every(v => v === null), true, 'defaults: no targets, no bands');
  eq(Object.keys(d.targets), ['stocks', 'gold', 'btc', 'funds', 'etf'], 'five sleeves in order');
  const s = X._pv3AllocSettings({ alloc: { targets: { stocks: 60, gold: '10', btc: -1, funds: 150, etf: 'x', __proto__: { evil: 1 } }, bands: { stocks: 3, gold: 99 }, btcMode: 'trend', btcRiskCap: 0, ts: 123 } });
  eq([s.targets.stocks, s.targets.gold, s.targets.btc, s.targets.funds, s.targets.etf], [60, 10, null, null, null], 'targets validated (0–100, numbers or numeric strings)');
  eq([s.bands.stocks, s.bands.gold], [3, null], 'bands validated (0–50 points)');
  eq([s.btcMode, s.btcRiskCap, s.ts, 'evil' in s.targets], ['trend', 5, 123, false], 'trend mode kept, a 0 cap → default 5, ts kept, no prototype keys');
  eq(X._pv3AllocSettings({ alloc: [1, 2] }).btcMode, 'static', 'an array is not settings');
  const o = X._pv3AllocOut(s);
  eq([o.targets, o.bands, o.btcMode, o.btcRiskCap, o.ts], [{ stocks: 60, gold: 10 }, { stocks: 3 }, 'trend', 5, 123], 'stored object leaves unset targets / bands out');
}
// ════════ sleeves ════════
eq([{ type: 'tasi', ticker: '2222.SR' }, { type: 'manual', unit: 'gram' }, { type: 'yahoo', ticker: 'IBIT' }, { type: 'yahoo', ticker: 'SPY' },
    { type: 'manual', unit: 'unit', name: 'Money market fund' }, { type: 'manual', unit: 'unit', name: 'Bitcoin fund' }, null].map(X._pv3SleeveOf),
  ['stocks', 'gold', 'btc', 'etf', 'funds', 'btc', 'funds'], 'sleeve of each asset type (spot-bitcoin ETF / a holding named bitcoin → bitcoin)');
eq([{ type: 'yahoo', ticker: 'GLD' }, { type: 'yahoo', ticker: 'iau' }, { type: 'yahoo', ticker: 'SLV' }].map(X._pv3SleeveOf), ['gold', 'gold', 'etf'], 'a physical-gold ETF is in the gold sleeve; silver is not');

// ════════ 5/25 band rule ════════
{
  const b = (t, h) => { const r = X._allocBand(t, h); return r && [r.lo, r.hi, r.half]; };
  eq(b(60), [55, 65, 5], '60 % → ±5 points');
  eq(b(20), [15, 25, 5], '20 % (the boundary) → ±5 points');
  eq(b(10), [7.5, 12.5, 2.5], '10 % → ±25 % of the target');
  eq(b(4), [3, 5, 1], '4 % → 3–5 %');
  eq(b(0), [0, 0, 0], 'target 0 → hold none');
  eq(b(10, 2), [8, 12, 2], 'own band overrides the rule');
  eq(b(98), [93, 100, 5], 'band capped at 100 %');
  eq(X._allocBand(null), null, 'no target → no band');
  eq(X._allocBand(15, 0) && [X._allocBand(15, 0).lo, X._allocBand(15, 0).hi, X._allocBand(15, 0).custom], [15, 15, true], 'a band of 0 = exact target');
}
// ════════ band check: trade back to the band EDGE ════════
{
  const r = X._allocBandCheck({ stocks: 70000, gold: 20000, btc: 0, funds: 10000 }, { stocks: 60, gold: 30, btc: null, funds: 10 }, {});
  const by = k => r.rows.find(x => x.k === k);
  eq(r.total, 100000, 'total = Σ sleeve values');
  eq([by('stocks').status, by('stocks').edge, Math.round(by('stocks').trade)], ['above', 65, -5000], 'stocks 70 % vs 55–65 → sell 5,000 SAR to the edge (65 %), not 10,000 to the target');
  eq([by('gold').status, by('gold').edge, Math.round(by('gold').trade)], ['below', 25, 5000], 'gold 20 % vs 25–35 → buy 5,000 SAR to 25 %');
  eq([by('funds').status, by('funds').trade], ['in', 0], 'funds exactly on target → inside, no trade');
  eq(r.rows.some(x => x.k === 'btc'), false, 'a sleeve with no money and no target is not listed');
  eq(r.outside.map(x => x.k), ['stocks', 'gold'], 'outside list');
  const r2 = X._allocBandCheck({ stocks: 87000, gold: 13000 }, { stocks: 90, gold: 10 }, {});
  eq([r2.rows[1].status, Math.round(r2.rows[1].trade)], ['above', -500], 'gold 13 % vs 7.5–12.5 → sell 500 SAR (to 12.5 %)');
  eq(r2.rows[0].status, 'in', 'stocks 87 % inside 85–95');
  const r3 = X._allocBandCheck({ stocks: 65000, gold: 35000 }, { stocks: 60, gold: 40 }, {});
  eq(r3.rows.map(x => x.status), ['in', 'in'], 'exactly on both band edges → inside (no trade needed)');
  const r4 = X._allocBandCheck({ stocks: 100, etf: 50 }, { stocks: null }, {});
  eq(r4.rows.map(x => [x.k, x.status]), [['stocks', 'none'], ['etf', 'none']], 'no target → status none');
  const r5 = X._allocBandCheck({ stocks: 90000, btc: 10000 }, { stocks: 95, btc: 0 }, {});
  eq([r5.rows[1].status, Math.round(r5.rows[1].trade)], ['above', -10000], 'target 0 (e.g. trend OUT) → sell all of it');
}
// ════════ water-filling ════════
{
  eq(X._allocWaterFill([{ gap: 10, cap: 10 }, { gap: 4, cap: 4 }, { gap: 0, cap: 0 }], 8).map(x => +x.toFixed(6)), [7, 1, 0], 'largest gap first, then even: gaps 10 / 4, 8 SAR → 7 / 1 (both left 3 below)');
  eq(X._allocWaterFill([{ gap: 10, cap: 5 }, { gap: 4, cap: 4 }], 8).map(x => +x.toFixed(6)), [5, 3], 'a cap stops a sleeve, the rest flows on');
  eq(X._allocWaterFill([{ gap: 3, cap: 3 }, { gap: 2, cap: 2 }], 100), [3, 2], 'more money than gaps → every gap filled');
  eq(X._allocWaterFill([], 100), [], 'no parts');
}

// ════════ planner ════════
const slots = (buys, keep, extra) => Object.assign({ n: 10, cashSlots: 0, buys: buys.map((tk, i) => ({ tk, name: tk + ' Co', rank: i + 1 })), keep: keep || [] }, extra || {});
{
  // 50k stocks + 10k gold, deposit 20k → T1 = 80k; stocks 70 % → budget 56k → slot 5.6k; stock room 6k
  const p = X._allocPlan({ amount: 20000, values: { stocks: 50000, gold: 10000 }, targets: { stocks: 70, gold: 20, btc: 10 }, slots: slots(['1111.SR', '2222.SR', '3333.SR']) });
  eq(p.lines.map(l => [l.kind, l.k, l.tk || null, Math.round(l.amt)]), [['slot', 'stocks', '1111.SR', 5600], ['slot', 'stocks', '2222.SR', 400], ['sleeve', 'btc', null, 8000], ['sleeve', 'gold', null, 6000]],
    'slots first (5,600 = one slot, then the 400 SAR of room left under the stock target), then the sleeves furthest below target');
  eq([Math.round(p.slotSize), p.cash, p.lines[0].full, p.lines[1].full], [5600, 0, true, false], 'slot size = 70 % × 80,000 ÷ 10; nothing left in cash');
  eq([+p.after.stocks.toFixed(6), +p.after.gold.toFixed(6), +p.after.btc.toFixed(6)], [70, 20, 10], 'every sleeve lands on its target, none above');
  const sum = p.lines.reduce((a, l) => a + l.amt, 0);
  near(sum, 20000, 1e-6, 'the plan places exactly the deposit');
}
{
  // never above target: a sleeve already above target gets nothing; leftover → cash ('full')
  const p = X._allocPlan({ amount: 10000, values: { stocks: 80000, gold: 20000 }, targets: { stocks: 70, gold: 20 }, slots: slots(['1111.SR']) });
  eq(p.lines.map(l => [l.kind, l.k, Math.round(l.amt)]), [['sleeve', 'gold', 2000], ['cash', undefined, 8000]], 'stocks above target → no slot fill; gold to its target (22,000 of 110,000); the rest cash');
  eq(p.why, ['full'], 'cash because every sleeve with a target is at its target');
  ok(p.after.stocks <= 80000 / 110000 * 100 + 1e-9, 'stocks not increased');
}
{
  // bitcoin blocked by the trend rule (OUT) → no bitcoin; leftover with the reason
  const p = X._allocPlan({ amount: 10000, values: { stocks: 90000 }, targets: { stocks: 90, btc: 10 }, blocked: { btc: 'out' }, slots: slots([]) });
  eq(p.add.btc, 0, 'trend OUT → no bitcoin bought');
  eq([p.lines.length, p.lines[0].kind, Math.round(p.lines[0].amt), p.why.includes('btc')], [1, 'cash', 10000, true], 'the money waits in cash, reason: bitcoin trend OUT');
}
{
  // the bitcoin risk cap is a ceiling even when the target is higher
  const p = X._allocPlan({ amount: 10000, values: { stocks: 90000 }, targets: { stocks: 100, btc: 10 }, caps: { btc: 2 }, slots: null });
  near(p.add.btc, 2000, 1e-6, 'bitcoin stops at its 2 % risk-cap weight (2,000 of 100,000)');
  ok(p.after.btc <= 2 + 1e-9, 'bitcoin never above the cap');
  eq(p.lines.find(l => l.k === 'stocks') && Math.round(p.lines.find(l => l.k === 'stocks').amt), 8000, 'card not loaded → Saudi stocks take money as a plain sleeve');
}
{
  // no targets: only the card's free slots (slot = (stocks + deposit) ÷ 10), the rest cash 'notargets'
  const p = X._allocPlan({ amount: 30000, values: { stocks: 70000 }, targets: {}, slots: slots(['A', 'B']) });
  eq(p.lines.map(l => [l.kind, Math.round(l.amt)]), [['slot', 10000], ['slot', 10000], ['cash', 10000]], 'no targets: two slots of (70,000 + 30,000) ÷ 10, the rest cash');
  eq(p.why, ['notargets'], 'reason: no targets');
  const q = X._allocPlan({ amount: 30020, values: { stocks: 70000 }, targets: {}, slots: slots(['A', 'B', 'C', 'D']) });
  eq(q.lines.map(l => [l.kind, Math.round(l.amt)]), [['slot', 10002], ['slot', 10002], ['slot', 10002], ['cash', 14]], 'a leftover under 5 % of a slot does not start a fourth position');
}
{
  // card slots waiting in cash for an uptrend → stocks below target get only top-ups of kept positions below one slot
  const p = X._allocPlan({ amount: 20000, values: { stocks: 60000, gold: 20000 }, targets: { stocks: 80, gold: 20 },
    slots: slots([], [{ id: 'X', name: 'X Co', tk: 'X.SR', mv: 7000 }, { id: 'Y', name: 'Y Co', tk: 'Y.SR', mv: 9000 }, { id: 'Z', name: 'Z Co', tk: 'Z.SR', mv: 9000 }], { cashSlots: 4 }) });
  // T1 = 100k, slot = 8k: X room 1k, Y/Z none → stocks get 1k; gold gap 0 → rest cash, reason waiting
  const st = p.lines.find(l => l.k === 'stocks');
  eq([Math.round(st.amt), st.split.map(u => [u.id, Math.round(u.amt)])], [1000, [['X', 1000]]], 'only the kept position below one slot (8,000) is topped up');
  eq([Math.round(p.cash), p.why], [19000, ['waiting']], 'the rest waits in cash: the card\'s free slots wait for an uptrend');
  const p2 = X._allocPlan({ amount: 20000, values: { stocks: 60000, gold: 20000 }, targets: { stocks: 80, gold: 20 }, slots: slots([], [{ id: 'X', mv: 8000 }]) });
  eq(p2.why, ['slots'], 'no cash slots, every kept position full → reason "slots"');
}
{
  // top-ups split by water-filling (most under one slot first)
  const p = X._allocPlan({ amount: 3000, values: { stocks: 15000, gold: 5000 }, targets: { stocks: 80, gold: 20 },
    slots: { n: 2, buys: [], cashSlots: 0, keep: [{ id: 'A', mv: 6000 }, { id: 'B', mv: 9000 }] } });
  // T1 = 23k → slot 9.2k; rooms A 3.2k, B 0.2k; stocks gap 18.4k − 15k = 3.4k; gold gap 4.6k − 5k < 0
  eq(p.lines[0].split.map(u => [u.id, +u.amt.toFixed(2)]), [['A', 3000]], 'top-ups level the positions: the one furthest under a slot first (A 6,000 → 9,000 = B)');
  const p2 = X._allocPlan({ amount: 3300, values: { stocks: 15000, gold: 5000 }, targets: { stocks: 80, gold: 20 },
    slots: { n: 2, buys: [], cashSlots: 0, keep: [{ id: 'A', mv: 6000 }, { id: 'B', mv: 9000 }] } });
  // T1 = 23.3k → slot 9.32k; rooms 3.32k / 0.32k; 3.3k → (3,320 − λ) + (320 − λ) = 3,300 → λ = 170
  eq(p2.lines[0].split.map(u => [u.id, +u.amt.toFixed(2)]), [['A', 3150], ['B', 150]], 'then both together (each ends 170 SAR below one slot)');
}
{
  // the radar's "Next SAR" = the plan of 1 riyal: a free slot first, else the sleeve furthest below target
  const a = X._allocPlan({ amount: 1, values: { stocks: 10000, gold: 5000 }, targets: { stocks: 70, gold: 20, btc: 10 }, slots: slots(['1111.SR']) });
  eq([a.lines[0].kind, a.lines[0].tk], ['slot', '1111.SR'], 'next riyal → the card\'s first free slot');
  const b = X._allocPlan({ amount: 1, values: { stocks: 50000, gold: 5000 }, targets: { stocks: 70, gold: 20, btc: 10 }, slots: slots([]) });
  eq([b.lines[0].kind, b.lines[0].k], ['sleeve', 'gold'], 'no free slot → the sleeve furthest below target (gold 9 % vs 20 %)');
  const c = X._allocPlan({ amount: 0, values: { stocks: 1 }, targets: { stocks: 100 } });
  eq([c.lines.length, c.cash], [0, 0], 'amount 0 → empty plan');
}

// ════════ weekly alignment across calendars ════════
{
  const D = X._allocDay;
  eq(D(Date.UTC(1970, 0, 1)) % 7, 0, 'day 0 = Thursday 1970-01-01');
  eq(D(Date.UTC(2026, 11, 17, 7)) % 7, 0, 'Thursday 17 Dec 2026 07:00 UTC (Tadawul open) is a Thursday');
  eq(D(Date.UTC(2026, 11, 17, 21, 30)) - D(Date.UTC(2026, 11, 17, 7)), 1, '21:30 UTC is already Friday in Riyadh');
  eq(D(1797397200), D(1797397200000), 'seconds and ms give the same day');
  const end = D(Date.UTC(2026, 11, 19, 12));   // a Saturday
  const thus = X._allocThursdays(end, 4);
  eq([thus.length, thus.every(d => d % 7 === 0), thus[4], thus[1] - thus[0]], [5, true, end - 2, 7], 'n + 1 Thursdays, last one ≤ the end day');
  // three calendars priced by the same function of the day: Saudi Sun–Thu (07:00 UTC), US Mon–Fri (14:30 UTC), bitcoin daily (00:00 UTC)
  const f = d => 100 + d % 1000;
  const mk = (days, hourUTC) => ({ t: days.map(d => d * 864e5 - 3 * 36e5 + hourUTC * 36e5 + 3 * 36e5), c: days.map(f) });
  const days = []; for (let d = thus[0] - 20; d <= end; d++) days.push(d);
  const dow = d => ((d % 7) + 7) % 7;   // 0 Thu, 1 Fri, 2 Sat, 3 Sun, 4 Mon, 5 Tue, 6 Wed
  const sa = mk(days.filter(d => [0, 3, 4, 5, 6].includes(dow(d))), 7), us = mk(days.filter(d => [0, 1, 4, 5, 6].includes(dow(d))), 14.5), bt = mk(days, 0);
  const W = s => X._allocWeekly(s.t, s.c, thus);
  eq(W(sa), thus.map(f), 'Saudi (Sun–Thu) → its Thursday close each week');
  eq(W(us), thus.map(f), 'US (Mon–Fri, 14:30 UTC) → the same Thursdays');
  eq(W(bt), thus.map(f), 'bitcoin (7 days, 00:00 UTC) → the same Thursdays');
  const hol = mk(days.filter(d => [0, 3, 4, 5, 6].includes(dow(d)) && d !== thus[2]), 7);
  eq(W(hol)[2], f(thus[2] - 1), 'a Thursday holiday → the Wednesday close');
  eq(X._allocWeekly([thus[3] * 864e5], [50], thus), [null, null, null, 50, 50], 'null before the first close, carried after it');
  eq(X._allocWeekly([thus[1] * 864e5, thus[2] * 864e5], [0, 60], thus), [null, null, 60, 60, 60], 'a non-positive close is skipped');
  // coverage: weekly NAVs vs monthly NAVs
  const T = X._allocThursdays(end, 52);
  const weekly = T.map(d => (d - 2) * 864e5), monthly = T.filter((_, i) => i % 4 === 0).map(d => (d - 2) * 864e5);
  eq(X._allocWeeklyCoverage(weekly, T), 1, 'a NAV every week → coverage 1');
  near(X._allocWeeklyCoverage(monthly, T), 12 / 52, 0.03, 'a NAV every 4 weeks → ~¼ (not used for weekly risk)');
}
// ════════ sleeve mix returns ════════
{
  const r = X._allocMixReturns([{ w: 3, p: [10, 11, 11] }, { w: 1, p: [null, 20, 22] }], 3);
  near(r[0], 0.1, 1e-12, 'week 1: only the priced member counts (weights renormalised)');
  near(r[1], (3 * 0 + 1 * 0.1) / 4, 1e-12, 'week 2: current-weight mix 3:1');
  const z = X._allocMixReturns([{ w: 1, p: [10, 12] }, { w: 1, zero: true }], 2);
  near(z[0], 0.1, 1e-12, 'a zero-risk member (cash-like fund) returns 0 and dilutes');
  eq(X._allocMixReturns([{ w: 1, zero: true }], 3), [0, 0], 'a sleeve of only cash-like funds → zero returns');
  eq(X._allocMixReturns([{ w: 1, p: [null, null, 5] }, { w: 1, zero: true }], 3), [null, null], 'no priced member yet → no return (zero members alone do not start a priced sleeve)');
}
// ════════ risk contributions — hand computation ════════
{
  // σ1 = 20 %, σ2 = 10 %, ρ = 0.5, w = 60 / 40: Σw = [0.028, 0.010], wᵀΣw = 0.0208 → RC = 0.0168 / 0.0208, 0.004 / 0.0208
  const C = [[0.04, 0.01], [0.01, 0.01]], r = X._allocRiskContrib([0.6, 0.4], C);
  near(r.variance, 0.0208, 1e-12, '2 assets: portfolio variance 0.0208');
  near(r.rc[0], 0.0168 / 0.0208, 1e-12, '2 assets: RC₁ = 80.77 %');
  near(r.rc[1], 0.004 / 0.0208, 1e-12, '2 assets: RC₂ = 19.23 %');
  near(r.rc[0] + r.rc[1], 1, 1e-12, 'risk shares add up to 1');
  near(X._allocEffBets(r.rc), 1 / ((0.0168 / 0.0208) ** 2 + (0.004 / 0.0208) ** 2), 1e-12, 'effective bets = 1 ÷ Σ RC² ≈ 1.45');
  // 3 assets incl. a zero-risk one (cash-like fund)
  const C3 = [[0.04, 0.01, 0], [0.01, 0.01, 0], [0, 0, 0]], r3 = X._allocRiskContrib([0.5, 0.3, 0.2], C3);
  const v3 = 0.25 * 0.04 + 2 * 0.5 * 0.3 * 0.01 + 0.09 * 0.01;
  near(r3.variance, v3, 1e-12, '3 assets: variance by hand');
  near(r3.rc[0], 0.5 * (0.5 * 0.04 + 0.3 * 0.01) / v3, 1e-12, '3 assets: RC₁ by hand');
  eq(r3.rc[2], 0, 'a zero-risk sleeve has a risk share of 0');
  eq(X._allocRiskContrib([1], [[0]]).rc, [null], 'no variance → no risk shares');
  near(X._allocEffBets([0.25, 0.25, 0.25, 0.25]), 4, 1e-12, 'four equal risk shares = 4 bets');
  eq(X._allocEffBets([null]), null, 'no risk → no bets');
  // covariance (n − 1)
  const cv = X._allocCov([[0.01, -0.01, 0.02, 0], [0.02, 0, 0.01, -0.01]]);
  near(cv[0][0], ((0.005) ** 2 + (0.015) ** 2 + (0.015) ** 2 + (0.005) ** 2) / 3, 1e-15, 'sample variance (n − 1)');
  near(cv[0][1], cv[1][0], 0, 'symmetric');
}
// ════════ bitcoin cap solver ════════
{
  // stocks σ 20 %, bitcoin σ 60 %, uncorrelated: RC_b = b²σb² ÷ (b²σb² + (1−b)²σs²) = cap → b ÷ (1−b) = (σs/σb)·√(cap/(1−cap))
  const C = [[0.04, 0], [0, 0.36]], k = (0.2 / 0.6) * Math.sqrt(0.05 / 0.95), want = k / (1 + k);
  const c = X._allocBtcCap(C, [1, 0], 1, 0.05);
  near(c.w, want, 1e-6, 'uncorrelated: closed form b = 7.10 % for a 5 % risk cap');
  near(c.rc, 0.05, 1e-6, 'bitcoin\'s risk share at the solution = the cap');
  // correlated 3-sleeve case: at the solution RC ≤ cap and just above it RC > cap
  const s1 = 0.2, s2 = 0.15, sb = 0.6;
  const C3 = [[s1 * s1, 0.3 * s1 * s2, 0.3 * s1 * sb], [0.3 * s1 * s2, s2 * s2, 0.1 * s2 * sb], [0.3 * s1 * sb, 0.1 * s2 * sb, sb * sb]];
  const w = [0.7, 0.25, 0.05], c3 = X._allocBtcCap(C3, w, 2, 0.05);
  const rcAt = b => { const ww = [0.7 / 0.95 * (1 - b), 0.25 / 0.95 * (1 - b), b]; return X._allocRiskContrib(ww, C3).rc[2]; };
  ok(rcAt(c3.w) <= 0.05 + 1e-9 && rcAt(c3.w + 1e-4) > 0.05, `correlated: largest weight with RC ≤ 5 % (${(c3.w * 100).toFixed(2)} %)`);
  ok(c3.w < want, 'a positive correlation lowers the bitcoin weight for the same risk cap');
  eq(X._allocBtcCap(C, [1, 0], 1, 1), { w: 1, rc: 1 }, 'cap 100 % → any weight');
  eq(X._allocBtcCap([[0.04, 0], [0, 0]], [1, 0], 1, 0.05), null, 'no bitcoin variance → no answer');
  eq(X._allocBtcCap([[0.36]], [1], 0, 0.05), null, 'nothing else in the portfolio → no answer');
  near(X._allocBtcCap([[0, 0], [0, 0.36]], [1, 0], 1, 0.05).w, 0, 1e-6, 'other sleeves riskless (cash-like) → any bitcoin is all the risk → 0');
}
// ════════ _allocRisk end to end ════════
{
  // weekly Thursday prices built from known returns: the risk result must equal _allocCov of those returns × 52
  const end = X._allocDay(Date.UTC(2026, 11, 17, 12)), thus = X._allocThursdays(end, 104);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const ra = [], rb = []; for (let i = 0; i < 104; i++) { const m = rnd() * 0.06; ra.push(m + rnd() * 0.02); rb.push(0.5 * m + rnd() * 0.08); }
  const px = rs => { const p = [100]; for (const r of rs) p.push(p[p.length - 1] * (1 + r)); return p; };
  const at = d => d * 864e5 + 4 * 36e5;   // 07:00 Riyadh-ish
  const S = [{ k: 'stocks', value: 90, members: [{ w: 1, t: thus.map(at), c: px(ra) }] }, { k: 'btc', value: 10, members: [{ w: 1, t: thus.map(at), c: px(rb) }] }];
  const R = X._allocRisk(S, { cap: 0.05 });
  const C = X._allocCov([ra, rb]).map(r => r.map(x => x * 52));
  eq([R.keys, R.n, R.from, R.to], [['stocks', 'btc'], 104, thus[0], thus[104]], '104 weekly returns, Thursday to Thursday');
  near(R.cov[0][1], C[0][1], 1e-12, 'annual covariance = weekly sample covariance × 52');
  near(R.rc[1], X._allocRiskContrib([0.9, 0.1], C).rc[1], 1e-12, 'risk shares from the value weights');
  near(R.corr[0][1], C[0][1] / Math.sqrt(C[0][0] * C[1][1]), 1e-12, 'correlation');
  ok(R.btcCap && R.btcCap.rc <= 0.05 + 1e-9, 'bitcoin cap solved inside');
  // a stale sleeve (prices stopped > 21 days before the newest) is left out
  const old = { k: 'etf', value: 5, members: [{ w: 1, t: thus.slice(0, 90).map(at), c: px(ra).slice(0, 90) }] };
  const R2 = X._allocRisk([...S, old], {});
  eq([R2.keys, R2.excluded], [['stocks', 'btc'], [{ k: 'etf', why: 'stale' }]], 'stale sleeve left out, the grid still ends at the latest Thursday');
  // a short history (new holding) is dropped when fewer than 52 weeks are shared
  const young = { k: 'funds', value: 5, members: [{ w: 1, t: thus.slice(70).map(at), c: px(ra).slice(70) }] };
  const R3 = X._allocRisk([...S, young], {});
  eq([R3.keys, R3.excluded.map(e => [e.k, e.why, e.weeks])], [['stocks', 'btc'], [['funds', 'short', 34]]], 'a sleeve with 34 weeks of prices is dropped, the others keep 104');
  // cash-like funds (zero members) stay in with zero risk
  const cash = { k: 'funds', value: 50, members: [{ w: 1, zero: true }] };
  const R4 = X._allocRisk([...S, cash], {});
  eq([R4.keys, R4.vol[2], R4.rc[2]], [['stocks', 'btc', 'funds'], 0, 0], 'cash-like funds: in the weights, zero volatility, zero risk share');
  ok(R4.portVol < R.portVol, 'and they lower the portfolio volatility');
  eq(X._allocRisk([], {}), null, 'nothing to measure → null');
}
// ════════ bitcoin trend rule (200-day + cloud) ════════
{
  const day = 864e5, t0 = Date.UTC(2023, 0, 1), mk = f => { const t = [], c = []; for (let i = 0; i < 400; i++) { t.push(t0 + i * day); c.push(f(i)); } return { t, c }; };
  const up = X._allocBtcTrend(mk(i => 20000 * Math.pow(1.002, i)));
  eq([up.in, up.trend.above, up.cloud.above], [true, true, true], 'a steady rise → IN (above the 200-day average and the cloud)');
  eq(up.since, t0 + 199 * day, 'IN since the first day with both readings');
  const dn = X._allocBtcTrend(mk(i => 60000 * Math.pow(0.998, i)));
  eq(dn.in, false, 'a steady fall → OUT');
  const turn = X._allocBtcTrend(mk(i => i < 350 ? 20000 * Math.pow(1.003, i) : 20000 * Math.pow(1.003, 350) * Math.pow(0.97, i - 350)));
  eq(turn.in, false, 'a sharp drop after a rise → OUT');
  ok(turn.since > t0 + 350 * day && turn.since <= t0 + 399 * day, 'OUT since a day after the drop started');
  eq(X._allocBtcTrend(mk(i => 100)).in, false, 'flat prices: not strictly above → OUT');
  eq(X._allocBtcTrend({ t: [t0], c: [1] }).in, null, 'too short → no reading');
  eq(X._allocBtcTrend(null), null, 'no series → null');
}

// ════════ Drive merge of portfolioV3.alloc (+ sync signature, JSON import) ════════
{
  const names = ['_pv3LocalISO', '_pv3Rid', '_pv3Hash', '_pv3MigrateAsset', '_pv3Splits', '_pv3HasPlaces', '_pv3SplitRest', '_pv3Deal', '_pv3Rebuild', '_pv3TotalBought', '_pv3NormalizeAll', '_pv3DayNum', '_pv3IsoShift', '_pv3AutoEx',
    '_pv3SameDivWindow', '_pv3AutoShares', '_pv3AutoDivNote', '_pv3AutoDivReconcile', '_pv3SetField', '_pv3IsRecordKey', '_pv3SyncSig', '_pv3ImportReplace', '_pv3StripTags',
    '_portV3MergeData', '_portV3ValidateImport', '_pv3IsFund', '_pv3PriceObs', '_pv3FundNavFromTrades', '_pv3SyncNavPrice'];
  const ro = line(/const _pv3RowOrder[^\n]*/);
  const mctx = vm.createContext({ console, Math, JSON, Date, Object, Array, Number, String, Set, Map, isFinite, parseFloat,
    localStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } }, portfolioV3: null,
    _pv3Fx: a => (a && a.ccy === 'USD') ? 3.75 : 1, escapeHTML: s => String(s) });
  vm.runInContext(ro.replace(/^const /, 'var ') + names.map(fn).join(''), mctx);
  const M = mctx;
  const pf = (alloc, savedAt) => { const o = { schema: 3, fx: { USDSAR: 3.75 }, savedAt, assets: { A: { type: 'tasi', ccy: 'SAR', ticker: '1111.SR', history: [{ id: 'r1', d: '2025-01-05', t: 'buy', u: 10, price: 10 }] } } }; if (alloc) o.alloc = alloc; return o; };
  const A1 = { v: 1, targets: { stocks: 80, gold: 20 }, bands: {}, rule: '5/25', btcMode: 'static', btcRiskCap: 5, ts: 1000 };
  const A2 = { v: 1, targets: { stocks: 70, gold: 20, btc: 10 }, bands: { stocks: 3 }, rule: '5/25', btcMode: 'trend', btcRiskCap: 4, ts: 2000 };
  const cl = o => JSON.parse(JSON.stringify(o));
  eq(M._portV3MergeData(cl(pf(A1, 5)), cl(pf(A2, 1))).alloc, A2, 'newer ts wins (remote edited later, even though the local copy was saved later)');
  eq(M._portV3MergeData(cl(pf(A2, 1)), cl(pf(A1, 5))).alloc, A2, 'newer ts wins (local edited later)');
  eq(M._portV3MergeData(cl(pf(A1, 5)), cl(pf(null, 9))).alloc, A1, 'a Drive copy saved by an older client (no alloc) keeps this device\'s settings');
  eq(M._portV3MergeData(cl(pf(null, 9)), cl(pf(A2, 1))).alloc, A2, 'a device without settings takes the Drive copy\'s');
  eq('alloc' in M._portV3MergeData(cl(pf(null, 1)), cl(pf(null, 2))), false, 'neither side → no field added');
  const same = Object.assign({}, A1, { ts: 1000, btcRiskCap: 3 });
  eq(M._portV3MergeData(cl(pf(A1, 9)), cl(pf(same, 1))).alloc, A1, 'equal ts → the copy saved more recently wins');
  eq(M._portV3MergeData(cl(pf([1], 9)), cl(pf(A1, 1))).alloc, A1, 'a non-object alloc on one side is ignored');
  ok(M._pv3SyncSig(pf(A1, 1)) !== M._pv3SyncSig(pf(A2, 1)), 'sync signature sees an allocation change (the merge then uploads)');
  eq(M._pv3SyncSig(pf(A1, 1)), M._pv3SyncSig(pf(cl(A1), 7)), 'sync signature ignores savedAt');
  eq(M._pv3SyncSig(M._portV3MergeData(cl(pf(A1, 1)), cl(pf(A1, 1)))), M._pv3SyncSig(cl(pf(A1, 1))), 'merging a copy with itself = nothing to upload');
  eq(M._portV3ValidateImport(Object.assign(pf(null, 1), { alloc: 'x' })).ok, false, 'JSON import refuses a non-object alloc');
  eq(M._portV3ValidateImport(pf(A1, 1)).ok, true, 'JSON import accepts an allocation object');
  const imp = M._pv3ImportReplace(cl(pf(A1, 1)), cl(pf(null, 1)), 5000);
  eq(imp.alloc, A1, 'importing a file without settings keeps the current ones');
  const imp2 = M._pv3ImportReplace(cl(pf(A1, 1)), cl(pf(A2, 1)), 5000);
  eq([imp2.alloc.targets, imp2.alloc.ts], [A2.targets, 5000], 'a file\'s settings replace them, stamped with the import time (they win the next merge)');
}

// ════════ wiring in the page ════════
{
  const rp = fn('renderPortfolioV3HTML');
  ok(/P\.overview \+= _pv3AllocHTML\(\)/.test(rp), '⚖ card on the Overview tab');
  ok(/P\.perf \+= _pv3RiskHTML\(\)/.test(rp), '🧩 card on the Performance tab');
  const radar = fn('_pv3RadarParts');
  ok(/_pv3AllocHasTargets\(\)\) next = _pv3AllocNextLine\(\)/.test(radar) && radar.indexOf('strat.buys') > radar.indexOf('_pv3AllocNextLine()'), '💵 New money = the planner\'s first riyal once sleeve targets are set, else the rule\'s first free place');
  ok(!/id="pv3-radar"|Best buy-timing right now|Next SAR/.test(html) && (fn('_pv3StrategyHTML').match(/RP\.next/g) || []).length === 2 && /RP\.others/.test(fn('_pv3StrategyHTML')), 'ONE card on the Radar tab (owner 2026-12-28): one answer for new money, everything else below the stocks');
  { const c = vm.createContext({}); vm.runInContext('function _oneOffEarnings(d) { if (d === 9) throw 1; return d === 1 ? { why: "x" } : null; }' + fn('_buysChecked'), c); eq(vm.runInContext('[_buysChecked([{ tk: "A", d: 1 }, { tk: "B", d: 2 }, { tk: "C", d: 9 }, { tk: "D", d: 1 }]).map(x => x.tk).join(""), _buysChecked(null).length]', c), ['BCAD', 0], 'new money: stocks with an earnings warning come last, otherwise the rule\'s order'); ok(/_buysChecked\(S\.buys\)/.test(fn('_pv3AllocPlanFor')) && /_buysChecked\(strat\.buys\)/.test(radar), '… the same order in the planner and on the 📋 card'); }
  ok(/_pv3AllocPlanFor\(st, 1\)/.test(fn('_pv3AllocNextLine')), 'Next SAR plans exactly 1 SAR');
  ok(/rebalance only when it leaves its band/.test(fn('_pv3AssetBtLine')), 'gold "no timing" line points to the band rule');
  ok(/merged\.alloc = /.test(fn('_portV3MergeData')) && /alloc: \(pf && pf\.alloc\)/.test(fn('_pv3SyncSig')), 'merge + sync signature carry alloc');
}

console.log(`portfolio allocation tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
