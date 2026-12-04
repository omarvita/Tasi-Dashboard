#!/usr/bin/env node
// Unit tests for the automatic data checks on new financial statements (scripts/lib/stmt_checks.mjs) and the
// dashboard's display side (_dcFlagsFor / _dcLevel / _dataCheckChip / _dcCellMap): each check, semi-annual filers,
// missing rows, the tiny-base guard, units slips, banks / insurers excluded from "net income > revenue", the
// StockAnalysis verdict + line choice, provenance, the page getter (cache / 404 / failure / cap) and the verdict
// cache. Run: node tests/stmt_checks.test.mjs — also imported by run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { checkStatements, checkAll, sortRows, isSemiAnnual, sameLastYearIdx, periodText, fmtAmt, companySize,
  verdictOf, saFigure, judge, reusable, verifyFlags, figureSource, makePageGetter, badgeLevel, checkKey,
  LIMITS, RECHECK_MS, CHECK_FIELDS } from '../scripts/lib/stmt_checks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const NOW = Date.parse('2026-12-04T06:00:00Z');
const Q = ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30', '2025-06-30', '2025-03-31', '2024-12-31'];
// quarterly entry: is rows from [rev, ni] pairs (newest first), bs with steady assets/equity
const ent = (isVals, { assets = 10e9, equity = 5e9, dates = Q, bsVals = null, annual = null } = {}) => ({
  quarterly: {
    is: isVals.map(([revenue, net_income], i) => ({ fiscal_date: dates[i], revenue, net_income })),
    bs: (bsVals || dates.map(() => [assets, equity])).map(([total_assets, total_equity], i) => ({ fiscal_date: dates[i], total_assets, total_equity })),
  },
  ...(annual ? { annual } : {}),
});
const steady = (rev = 1e9, ni = 100e6) => Q.map(() => [rev, ni]);
const only = (flags, check) => flags.filter(f => f.check === check);

// ── helpers ──
{
  eq(sortRows([{ fiscal_date: '2025-06-30' }, { fiscal_date: 'bad' }, { fiscal_date: '2026-06-30' }, { fiscal_date: '2026-06-30' }]).map(r => r.fiscal_date), ['2026-06-30', '2025-06-30'], 'sortRows: newest first, invalid dates and duplicate months dropped');
  eq([periodText('2026-09-30', 'q'), periodText('2026-06-30', 'q', true), periodText('2025-12-31', 'q', true), periodText('2025-12-31', 'a'), periodText('2026-03-31', 'a'), periodText('2026-07-31', 'q')],
    ['Q3 2026', 'H1 2026', 'H2 2025', 'FY 2025', 'FY to Mar 2026', 'period to Jul 2026'], 'periodText: quarters, half-years, fiscal years');
  eq([fmtAmt(14.8267e9), fmtAmt(513.36e6), fmtAmt(5.2e6), fmtAmt(-2.1e6), fmtAmt(850e3)], ['14.8 bn', '513 m', '5.2 m', '−2.1 m', '850 k'], 'fmtAmt: bn / m / k');
  eq(companySize(ent(steady(), { bsVals: [[50e9, 1], [10e9, 1], [10e9, 1], [11e9, 1], [9e9, 1], [1e3, 1], [1e3, 1], [1e3, 1]] })), 10e9, 'company size = median of the latest 5 total assets (one bad balance sheet does not move it)');
}

// ── (a) year-on-year ──
{
  const v = steady(); v[0] = [6e9, 100e6];
  const f = checkStatements(ent(v), { now: NOW });
  eq(f.map(x => [x.kind, x.period, x.field, x.check]), [['q', '2026-09-30', 'revenue', 'yoy']], 'yoy: revenue 6× the same quarter last year flagged (net income steady → not)');
  eq([f[0].value, f[0].ref, f[0].ratio], [6e9, 1e9, 6], 'yoy: value / ref / ratio');
  eq(f[0].msg, 'Q3 2026 revenue 6.0 bn is 6.0× the same quarter last year (1.0 bn)', 'yoy: plain-words message');
  const d = steady(); d[0] = [1e9, 20e6];
  eq(checkStatements(ent(d), { now: NOW }).length, 0, 'tiny-base guard: profit 100 m → 20 m in a 10 bn company: 20 m is raised to the 0.5%-of-assets floor (50 m) → 2× → not flagged');
  const d2 = steady(1e9, 400e6); d2[0] = [1e9, 100e6];
  const f2 = checkStatements(ent(d2), { now: NOW });
  eq(f2.map(x => [x.field, x.check]), [['net_income', 'yoy']], 'yoy: a real drop to a quarter of the profit is flagged');
  eq(f2[0].msg, 'Q3 2026 net income 100 m is 75% below the same quarter last year (400 m)', 'yoy: drop message');
  const t = steady(1e9, 1e6); t[0] = [1e9, 20e6];
  eq(checkStatements(ent(t), { now: NOW }).length, 0, 'tiny-base guard: 1 m → 20 m (20×) in a 10 bn company is not a jump');
  const t2 = steady(1e9, 1e6); t2[0] = [1e9, 500e6];
  eq(checkStatements(ent(t2), { now: NOW }).map(x => x.check), ['yoy'], 'tiny base raised to the floor: 1 m → 500 m still flagged (5× the floor)');
  const L = steady(1e9, -50e6); L[0] = [1e9, -400e6];
  eq(checkStatements(ent(L), { now: NOW }).length, 0, 'losses: a loss growing 8× is not a yoy/jump flag (does not make a stock look cheap)');
}

// ── sign change (soft) ──
{
  const v = steady(1e9, -80e6); v[0] = [1e9, 300e6];
  const f = checkStatements(ent(v), { now: NOW });
  eq(f.map(x => [x.check, !!x.soft]), [['sign', true]], 'loss → profit: soft "sign" flag');
  eq(f[0].msg, 'Q3 2026 net income 300 m is a profit after a loss of 80 m in the same quarter last year', 'sign: message');
  const s = steady(1e9, -80e6); s[0] = [1e9, 30e6];
  eq(checkStatements(ent(s), { now: NOW }).length, 0, 'loss → small profit below the floor: not flagged');
}

// ── (b) jump vs the median of the previous periods ──
{
  // Q3 2025 missing (hole) → no year-ago figure → the jump check speaks
  const dates = Q.filter(d => d !== '2025-09-30');
  const v = dates.map(() => [1e9, 100e6]); v[0] = [5e9, 100e6];
  const f = checkStatements(ent(v, { dates }), { now: NOW });
  eq(f.map(x => [x.field, x.check]), [['revenue', 'jump']], 'missing year-ago quarter → jump vs the median of the previous quarters');
  eq(f[0].msg, 'Q3 2026 revenue 5.0 bn is 5.0× the median of the previous 3 quarters (1.0 bn)', 'jump: message counts the quarters actually found (window ≈ 1 year)');
  // seasonal business: Q3 always 4× → the year-ago quarter is similar → no jump flag
  const s = Q.map((d, i) => [d.endsWith('09-30') ? 4e9 : 1e9, 100e6]);
  eq(checkStatements(ent(s), { now: NOW }).length, 0, 'seasonal: 4× the recent median but ≈ the same quarter last year → not flagged');
  // year-ago 2.5× lower and recent median 5× lower → jump reported (year-ago not within 2×)
  const s2 = steady(); s2[0] = [5e9, 100e6]; s2[4] = [2e9, 100e6];
  eq(checkStatements(ent(s2), { now: NOW }).map(x => x.check), ['jump'], 'year-ago only 2.5× lower (yoy < 3×) but 5× the recent median → jump');
  // too few previous values → no jump check
  const few = { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: 9e9 }, { fiscal_date: '2026-06-30', revenue: 1e9 }, { fiscal_date: '2026-03-31', revenue: 1e9 }], bs: [] } };
  eq(checkStatements(few, { now: NOW }).length, 0, 'fewer than 3 previous periods → no jump check');
}

// ── (c) units slip ──
{
  const v = steady(); v[0] = [1e12, 100e6];
  const f = checkStatements(ent(v), { now: NOW });
  eq(f.map(x => [x.field, x.check]), [['revenue', 'unit']], 'units slip (1000×) reported as "unit", not as yoy');
  eq(f[0].msg, 'Q3 2026 revenue 1000.0 bn is about 1,000× the previous quarters (1.0 bn) — looks like a units slip (thousands vs SAR)', 'unit: message');
  const b = steady(); const bs = Q.map(() => [10e9, 5e9]); bs[0] = [10e6, 5e9];
  const fb = checkStatements(ent(b, { bsVals: bs }), { now: NOW });
  eq(fb.map(x => [x.field, x.check]), [['total_assets', 'unit'], ['total_equity', 'eq_gt_assets']], 'assets reported in thousands (1/1000) → unit; equity > assets consistency also fires');
  const ok = steady(); ok[0] = [80e9, 100e6];
  eq(checkStatements(ent(ok), { now: NOW }).map(x => x.check), ['yoy'], '80× is not in the units band (300–3000) → yoy');
}

// ── (d) consistency ──
{
  const v = steady(); v[0] = [1e9, 1.5e9];
  const f = checkStatements(ent(v), { now: NOW, sector: 'Industrial' });
  eq(only(f, 'ni_gt_rev').map(x => [x.field, x.value, x.ref, x.ratio]), [['net_income', 1.5e9, 1e9, 1.5]], 'net income > revenue flagged for a non-financial company');
  eq(only(checkStatements(ent(v), { now: NOW, sector: 'Banking' }), 'ni_gt_rev').length, 0, 'banks excluded from net income > revenue');
  eq(only(checkStatements(ent(v), { now: NOW, sector: 'Insurance' }), 'ni_gt_rev').length, 0, 'insurers excluded from net income > revenue');
  eq(only(checkStatements(ent(v), { now: NOW, sector: 'REITs' }), 'ni_gt_rev').length, 0, 'REITs excluded from net income > revenue (revaluation gains)');
  eq(only(checkStatements(ent(v), { now: NOW, financial: true }), 'ni_gt_rev').length, 0, 'financial: true excludes too');
  const n = steady(); n[0] = [-2e6, 1e6];
  eq(only(checkStatements(ent(n), { now: NOW }), 'neg_rev').map(x => x.msg), ['Q3 2026 revenue is negative (−2.0 m)'], 'negative revenue flagged');
  const e = steady(); const bs = Q.map(() => [10e9, 5e9]); bs[0] = [10e9, 12e9];
  eq(only(checkStatements(ent(e, { bsVals: bs }), { now: NOW }), 'eq_gt_assets').map(x => [x.value, x.ref]), [[12e9, 10e9]], 'equity > assets flagged');
}

// ── semi-annual filers ──
{
  const H = ['2026-06-30', '2025-12-31', '2025-06-30', '2024-12-31', '2024-06-30', '2023-12-31'];
  eq([isSemiAnnual(sortRows(H.map(d => ({ fiscal_date: d })))), isSemiAnnual(sortRows(Q.map(d => ({ fiscal_date: d }))))], [true, false], 'isSemiAnnual: median gap > 150 days');
  const v = H.map(() => [200e6, 40e6]); v[0] = [200e6, 160e6];
  const f = checkStatements(ent(v, { dates: H, assets: 5e9 }), { now: NOW });
  eq(f.map(x => [x.period, x.check]), [['2026-06-30', 'yoy']], 'half-year filer: H1 2026 compared with H1 2025 (one row back is H2, not the year-ago period)');
  eq(f[0].msg, 'H1 2026 net income 160 m is 4.0× the same half-year last year (40 m)', 'half-year wording');
  const c = H.map((d, i) => [d.endsWith('12-31') ? 400e6 : 200e6, 40e6]);   // cumulative FY rows at Dec: 2× H1, no flag
  eq(checkStatements(ent(c, { dates: H, assets: 5e9 }), { now: NOW }).length, 0, 'half-year filer with cumulative full-year rows: no false jump');
}

// ── annual + freshness ──
{
  const A = ['2025-12-31', '2024-12-31', '2023-12-31', '2022-12-31', '2021-12-31'];
  const annual = { is: A.map((d, i) => ({ fiscal_date: d, revenue: 4e9, net_income: i === 0 ? 2e9 : 400e6 })), bs: A.map(d => ({ fiscal_date: d, total_assets: 20e9, total_equity: 10e9 })) };
  const f = checkStatements({ annual }, { now: NOW });
  eq(f.map(x => [x.kind, x.period, x.field, x.check]), [['a', '2025-12-31', 'net_income', 'yoy']], 'annual: newest fiscal year vs the previous year');
  eq(f[0].msg, 'FY 2025 net income 2.0 bn is 5.0× the previous year (400 m)', 'annual wording');
  eq(checkStatements({ annual }, { now: Date.parse('2027-09-01') }).length, 0, 'an annual figure older than 550 days is not a new figure → not checked');
  const v = steady(); v[0] = [6e9, 100e6];
  eq(checkStatements(ent(v), { now: Date.parse('2028-01-01') }).length, 0, 'a quarter older than 400 days is not checked');
  eq(checkStatements(ent(v)).length, 1, 'without now every newest period is checked');
  eq(checkStatements(null), [], 'no entry → []');
  const all = checkAll({ 'B.SR': ent(v), 'A.SR': ent(steady()), 'C.SR': ent(steady(1e9, 1.2e9)) }, { 'C.SR': 'Banking' }, NOW);
  eq(Object.keys(all), ['B.SR'], 'checkAll: only stocks with flags; sector map applied (bank C not flagged for NI > revenue)');
}

// ── verdicts ──
{
  eq([verdictOf(100, 104).verdict, verdictOf(100, 105).verdict, verdictOf(100, 110).verdict, verdictOf(100, 115).verdict, verdictOf(100, 120).verdict, verdictOf(-2, -2.05).verdict],
    ['confirmed', 'confirmed', 'unclear', 'unclear', 'disagree', 'confirmed'], 'verdict: ≤ 5% confirmed, 5–15% unclear, > 15% disagree');
  eq([verdictOf(0, 0).verdict, verdictOf(0, 5).verdict, verdictOf(100, null).verdict, verdictOf(-2e6, 2e6).verdict], ['confirmed', 'disagree', 'unverified', 'disagree'], 'verdict: zero, missing, opposite sign');
  eq(judge({ value: 100, src: 'yahoo' }, { value: 101, key: 'revenue' }, 7), { verdict: 'confirmed', sa: 101, saKey: 'revenue', diff: 0.01, checked: 7 }, 'judge: confirmed with the second figure kept');
  eq(judge({ value: 100, src: 'yahoo' }, { value: 30, key: 'revenue' }, 7).verdict, 'disagree', 'judge: disagree keeps both values');
  eq(judge({ value: 100, src: 'sa' }, { value: 100, key: 'revenue' }, 7), { verdict: 'unverified', why: 'sa-only', sa: 100, saKey: 'revenue', checked: 7 }, 'judge: the stored figure came from StockAnalysis itself → no independent check (sa-only)');
  eq(judge({ value: 100, src: 'sa' }, { value: 60, key: 'revenue' }, 7).verdict, 'disagree', 'judge: StockAnalysis has since changed its own figure → compared normally');
  eq(judge({ value: 100 }, { why: 'no-period' }, 7), { verdict: 'unverified', why: 'no-period', checked: 7 }, 'judge: no second figure → unverified with the reason');
}

// ── StockAnalysis figure + line choice ──
{
  const ours = [{ fiscal_date: '2026-09-30', revenue: 14.8e9, net_income: 5.1e9 }, { fiscal_date: '2026-06-30', revenue: 6.3e9, net_income: 2.7e9 }, { fiscal_date: '2026-03-31', revenue: 5.0e9, net_income: 2.1e9 }];
  const fd = { datekey: ['2026-09-30', '2026-06-30', '2026-03-31', 'TTM'], revenue: [14.7e9, 6.3e9, 5.0e9, null], netinccmn: [1.5e9, 2.7e9, 2.1e9, null] };
  eq(saFigure(fd, ours, 'revenue', '2026-09-30'), { value: 14.7e9, key: 'revenue' }, 'saFigure: the same period from the verified line');
  eq(saFigure(fd, ours, 'net_income', '2026-09-30'), { value: 1.5e9, key: 'netinccmn' }, 'saFigure: the line is judged on the OTHER periods — a wrong flagged figure cannot veto it');
  eq(saFigure(fd, ours, 'revenue', '2025-09-30'), { why: 'no-period' }, 'saFigure: period missing at StockAnalysis');
  eq(saFigure(null, ours, 'revenue', '2026-09-30'), { why: 'no-page' }, 'saFigure: no page');
  const bank = { datekey: ['2026-09-30', '2026-06-30'], revenue: [9e9, 9e9] };   // a different revenue definition
  eq(saFigure(bank, [{ fiscal_date: '2026-09-30', revenue: 3e9 }, { fiscal_date: '2026-06-30', revenue: 2.9e9 }], 'revenue', '2026-09-30'), { why: 'no-mapping' }, 'saFigure: StockAnalysis line does not match ours on other periods → no-mapping (not a false disagree)');
  const blank = { datekey: ['2026-09-30', '2026-06-30'], assets: [null, 10e9] };
  eq(saFigure(blank, [{ fiscal_date: '2026-09-30', total_assets: 11e9 }, { fiscal_date: '2026-06-30', total_assets: 10e9 }], 'total_assets', '2026-09-30'), { why: 'no-value', key: 'assets' }, 'saFigure: blank figure');
}

// ── provenance ──
{
  const f = { kind: 'q', period: '2026-09-30', field: 'revenue' };
  eq(figureSource(f, { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: 1 }] } }, null), 'yahoo', 'source: in this run\'s Yahoo download');
  eq(figureSource(f, { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: null }] } }, null), 'sa', 'source: Yahoo has the period but not the figure → filled from StockAnalysis');
  eq(figureSource(f, { quarterly: { is: [] } }, { quarterly: ['2026-09-30'] }), 'sa', 'source: period supplied by StockAnalysis');
  eq(figureSource(f, null, null), 'carried', 'source: older snapshot');
  eq(figureSource({ ...f, kind: 'a' }, { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: 1 }] } }, null), 'carried', 'source: annual looks at annual rows only');
}

// ── page getter ──
{
  const cache = new Map([['4030|quarterly', { is: { datekey: ['2026-09-30'] }, bs: null }]]);
  const status = new Map([['u/4030/quarterly/bs', '404']]);
  const urls = [];
  const fetchText = async url => { urls.push(url); if (url.includes('7200')) { status.set(url, 'ok'); return 'html'; } if (url.includes('9999')) { status.set(url, 'fail'); return null; } status.set(url, '404'); return null; };
  const g = makePageGetter({ cache, status, fetchText, pageUrl: (c, p, k) => `u/${c}/${p}/${k}`, parse: () => ({ datekey: ['x'] }), rowsOf: () => ['rows'] });
  const r1 = await g('4030.SR', 'q', 'is', false);
  eq([!!r1.fd, r1.fetched, r1.rows], [true, undefined, ['rows']], 'getter: page the supplement fetched → reused, no request (even with no budget)');
  eq((await g('4030.SR', 'q', 'bs', true)).why, 'no-page', 'getter: page known to be missing (404) → no-page, no request');
  eq((await g('1111.SR', 'a', 'is', false)).why, 'pending', 'getter: not cached and no budget → pending');
  const r4 = await g('7200.SR', 'q', 'is', true);
  eq([!!r4.fd, r4.fetched, urls.length], [true, true, 1], 'getter: fetched when allowed (counts one page)');
  await g('7200.SR', 'q', 'is', true);
  eq(urls.length, 1, 'getter: a page fetched once is cached for the rest of the run');
  eq((await g('9999.SR', 'q', 'is', true)).why, 'pending', 'getter: failed fetch → pending (retried next run)');
  eq((await g('8888.SR', 'q', 'is', true)).why, 'no-page', 'getter: 404 → no-page');
  const off = makePageGetter({ cache: new Map(), fetchText, pageUrl: () => 'x', parse: () => null, rowsOf: () => [], enabled: false });
  eq([(await off('1.SR', 'q', 'is', true)).why, urls.length], ['pending', 3], 'getter: StockAnalysis switched off → no request');
  const blk = makePageGetter({ cache: new Map(), fetchText, pageUrl: () => 'x', parse: () => null, rowsOf: () => [], blocked: () => true });
  eq([(await blk('1.SR', 'q', 'is', true)).why, urls.length], ['pending', 3], 'getter: StockAnalysis stopped answering this run → no request');
}

// ── verifyFlags: cache reuse, re-checks, cap, order ──
{
  const fl = (tk, over = {}) => ({ kind: 'q', period: '2026-09-30', field: 'revenue', check: 'yoy', value: 14.8e9, ref: 2.5e9, ratio: 5.9, msg: 'm', src: 'yahoo', ...over });
  const pageFor = { 'A.SR': { datekey: ['2026-09-30', '2026-06-30'], revenue: [14.7e9, 6.3e9] }, 'B.SR': { datekey: ['2026-09-30', '2026-06-30'], revenue: [2e9, 6.3e9] } };
  const calls = [];
  const getFd = async (tk, kind, stmt, may) => { calls.push([tk, stmt, may]); if (!may) return { fd: null, why: 'pending' }; return { fd: pageFor[tk] || null, rows: [{ fiscal_date: '2026-06-30', revenue: 6.3e9 }], fetched: true, ...(pageFor[tk] ? {} : { why: 'no-page' }) }; };
  const flags = { 'A.SR': [fl('A.SR')], 'B.SR': [fl('B.SR')], 'C.SR': [fl('C.SR')] };
  const r1 = await verifyFlags(flags, { getFd, now: NOW, maxFetch: 30 });
  eq(['A.SR', 'B.SR', 'C.SR'].map(t => r1.flags[t][0].verdict), ['confirmed', 'disagree', 'unverified'], 'verify: confirmed / disagree / unverified (no page)');
  eq([r1.flags['A.SR'][0].sa, r1.flags['B.SR'][0].sa, r1.flags['C.SR'][0].why], [14.7e9, 2e9, 'no-page'], 'verify: StockAnalysis figure kept next to ours; reason for unverified');
  eq([r1.stats.flags, r1.stats.stocks, r1.stats.confirmed, r1.stats.disagree, r1.stats.unverified, r1.stats.pages, r1.stats.reused], [3, 3, 1, 1, 1, 3, 0], 'verify: stats');
  eq(r1.flags['A.SR'][0].value, 14.8e9, 'verify: our figure is never replaced');
  // second run, same figures: final verdicts reused without a request; 'no-page' reused within 3 days
  calls.length = 0;
  const r2 = await verifyFlags(flags, { prevFlags: r1.flags, getFd, now: NOW + 864e5, maxFetch: 30 });
  eq([calls.length, r2.stats.reused, r2.flags['B.SR'][0].verdict, r2.flags['A.SR'][0].checked], [0, 3, 'disagree', NOW], 'cache: same figure → verdict reused, no page requested, original check time kept');
  // after 3 days the unverified one is re-tried; the final ones are still reused
  calls.length = 0;
  await verifyFlags(flags, { prevFlags: r1.flags, getFd, now: NOW + RECHECK_MS + 1, maxFetch: 30 });
  eq(calls.map(c => c[0]), ['C.SR'], 'cache: unverified re-tried after 3 days, confirmed / disagree not');
  // value changed → checked afresh
  calls.length = 0;
  const changed = { ...flags, 'B.SR': [fl('B.SR', { value: 2.05e9 })] };
  const r3 = await verifyFlags(changed, { prevFlags: r1.flags, getFd, now: NOW + 864e5, maxFetch: 30 });
  eq([calls.map(c => c[0]), r3.flags['B.SR'][0].verdict], [['B.SR'], 'confirmed'], 'cache: a changed figure is checked again (and now agrees)');
  // source changed (StockAnalysis-only figure now from Yahoo) → checked afresh
  calls.length = 0;
  const prevSa = { 'A.SR': [{ ...r1.flags['A.SR'][0], src: 'sa', verdict: 'unverified', why: 'sa-only' }] };
  await verifyFlags({ 'A.SR': [fl('A.SR')] }, { prevFlags: prevSa, getFd, now: NOW, maxFetch: 30 });
  eq(calls.map(c => c[0]), ['A.SR'], 'cache: a figure that was StockAnalysis-only and now comes from Yahoo is checked afresh');
  // pending always retried on the next run
  calls.length = 0;
  const prevP = { 'A.SR': [{ ...r1.flags['A.SR'][0], verdict: 'unverified', why: 'pending', sa: undefined }] };
  await verifyFlags({ 'A.SR': [fl('A.SR')] }, { prevFlags: prevP, getFd, now: NOW, maxFetch: 30 });
  eq(calls.length, 1, 'cache: pending is retried at once');
  eq(reusable({ verdict: 'confirmed', src: 'yahoo' }, { src: 'yahoo' }, 0), true, 'reusable: final verdict');
  eq(checkKey('A.SR', fl('A.SR')), 'A.SR|q|2026-09-30|revenue|14800000000', 'cache key: ticker | kind | period | field | value');
  // cap: only maxFetch pages; the rest pending; severity order (units / consistency first, soft last)
  calls.length = 0;
  const many = { 'D.SR': [fl('D.SR', { check: 'sign', soft: true, field: 'net_income' })], 'E.SR': [fl('E.SR', { check: 'yoy' })], 'F.SR': [fl('F.SR', { check: 'unit' })] };
  const r4 = await verifyFlags(many, { getFd, now: NOW, maxFetch: 1 });
  eq(calls.map(c => [c[0], c[2]]), [['F.SR', true], ['E.SR', false], ['D.SR', false]], 'cap: units slip checked first, soft flags last; budget passed to the getter');
  eq([r4.flags['E.SR'][0].why, r4.flags['D.SR'][0].why, r4.stats.pages], ['pending', 'pending', 1], 'cap: flags past the page cap are pending');
  const r5 = await verifyFlags(flags, { now: NOW });
  eq(r5.flags['A.SR'][0].why, 'pending', 'no getter → pending');
  eq(Object.keys(r5.flags), ['A.SR', 'B.SR', 'C.SR'], 'verify: output keeps every flagged stock');
}

// ── badge level ──
{
  const c = { verdict: 'confirmed' }, u = { verdict: 'unverified' }, us = { verdict: 'unverified', soft: true }, x = { verdict: 'unclear' }, dis = { verdict: 'disagree' };
  eq([badgeLevel([c, dis]), badgeLevel([c, u]), badgeLevel([c, x]), badgeLevel([c]), badgeLevel([c, us]), badgeLevel([us]), badgeLevel([]), badgeLevel(null)],
    ['red', 'amber', 'amber', 'ok', '', '', '', ''], 'badge: disagree red; unverified / unclear amber; all confirmed ok; soft unverified no badge');
}

// ── the dashboard's display side mirrors the lib ──
{
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  const body = name => { const i = html.indexOf(`function ${name}(`); if (i < 0) throw new Error('missing ' + name); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } };
  const constLine = name => { const m = new RegExp(`const ${name} = [^\\n]*`).exec(html); return m[0]; };
  const ctx = vm.createContext({ escapeHTML: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') });
  vm.runInContext(['let _dataChecks = null;', constLine('_DC_LABEL'), constLine('_DC_STMT'),
    body('_num'), body('_dcFlagsFor'), body('_dcLevel'), body('_dcAmt'), body('_dcVerdictText'), body('_dcLine'), body('_dcTip'), body('_dataCheckChip'), body('_dcCellMap'), body('_sameQtrLastYearIdx'), body('_rowTime'), body('_isSemiAnnualRows'),
    'this.set = v => { _dataChecks = v; };'].join('\n'), ctx);
  const lv = ['confirmed', 'unverified', 'unclear', 'disagree'];
  for (const a of lv) for (const b of [...lv, 'soft']) {
    const fl = [{ verdict: a }, b === 'soft' ? { verdict: 'unverified', soft: true } : { verdict: b }];
    if (ctx._dcLevel(fl) !== badgeLevel(fl)) { failed++; console.log(`✗ _dcLevel ≠ badgeLevel for ${a}/${b}`); } else passed++;
  }
  // same row matching as the dashboard
  const rows = sortRows(['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30', '2025-03-31', '2024-09-30'].map(d => ({ fiscal_date: d })));
  eq(rows.map((_, i) => sameLastYearIdx(rows, i)), rows.map((_, i) => ctx._sameQtrLastYearIdx(rows, i)), 'sameLastYearIdx ≡ the dashboard\'s _sameQtrLastYearIdx (missing quarters too)');
  const H = sortRows(['2026-06-30', '2025-12-31', '2025-06-30'].map(d => ({ fiscal_date: d })));
  eq([isSemiAnnual(H), isSemiAnnual(rows)], [ctx._isSemiAnnualRows(H), ctx._isSemiAnnualRows(rows)], 'isSemiAnnual ≡ the dashboard\'s _isSemiAnnualRows');
  // a flag is shown only while the stock's current figure is the one that was checked
  const d = { ticker: '4030.SR', rawTwelveData: { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: 14826781000 }], bs: [] }, annual: { is: [], bs: [] } } };
  const f = { kind: 'q', period: '2026-09-30', field: 'revenue', check: 'yoy', value: 14826781000, msg: 'Q3 2026 revenue 14.8 bn is 6.0× the same quarter last year (2.5 bn)', verdict: 'disagree', sa: 2.5e9, diff: 0.83 };
  ctx.set({ '4030.SR': [f] });
  eq(ctx._dcFlagsFor(d).length, 1, 'display: flag shown while the stored figure matches');
  eq(/class="dc-chip dc-red"/.test(ctx._dataCheckChip(d)) && /check data/.test(ctx._dataCheckChip(d)), true, 'display: red "⚠ check data" chip when the sources disagree');
  eq(ctx._dcLine(f), 'Q3 2026 revenue 14.8 bn is 6.0× the same quarter last year (2.5 bn) — StockAnalysis reports 2.5 bn — the sources DISAGREE (83% apart); scores use the figure shown here, so check the company\'s own report.', 'display: plain-words line');
  const cm = ctx._dcCellMap(d, true);
  eq([cm.size, cm.get('2026-09|revenue').lv, ctx._dcCellMap(d, false).size], [1, 'red', 0], 'display: the quarterly cell is highlighted (not the annual table)');
  const d2 = { ...d, rawTwelveData: { quarterly: { is: [{ fiscal_date: '2026-09-30', revenue: 15.5e9 }] } } };
  eq([ctx._dcFlagsFor(d2).length, ctx._dataCheckChip(d2)], [0, ''], 'display: a different current figure for that period → the server check is out of date → hidden');
  ctx.set({ '4030.SR': [{ ...f, verdict: 'confirmed', sa: 14.7e9, diff: 0.0086 }] });
  eq([ctx._dataCheckChip(d), ctx._dcLine(ctx._dcFlagsFor(d)[0]).endsWith('StockAnalysis reports 14.7 bn (agrees).')], ['', true], 'display: all confirmed → no chip (neutral note only)');
  ctx.set({ '4030.SR': [{ ...f, verdict: 'unverified', why: 'sa-only' }] });
  eq([/dc-amber/.test(ctx._dataCheckChip(d, 'lg')), ctx._dataCheckChip(d)], [true, ''], 'display: an unconfirmed jump → amber chip in the stock header only (not in the screener)');
  ctx.set({ '4030.SR': [{ ...f, check: 'neg_rev', verdict: 'unverified', why: 'sa-only' }] });
  eq(/dc-amber/.test(ctx._dataCheckChip(d)), true, 'display: an unconfirmed impossible figure (negative revenue) → amber chip in the screener too');
  ctx.set({ '4030.SR': [{ ...f, verdict: 'unverified', why: 'sa-only' }] });
  ctx.set(null);
  eq(ctx._dcFlagsFor(d), [], 'display: no dataChecks in the snapshot → nothing');
}

// ── the committed snapshot: shape of today's flags ──
{
  const snap = JSON.parse(readFileSync(join(ROOT, 'data', 'statements_snapshot.json'), 'utf8'));
  if (snap && snap.statements) {
    const now = snap.generated || NOW;
    const all = checkAll(snap.statements, {}, now);
    const flat = Object.values(all).flat();
    eq(flat.every(f => ['q', 'a'].includes(f.kind) && /^\d{4}-\d{2}-\d{2}$/.test(f.period) && CHECK_FIELDS[f.field] && typeof f.value === 'number' && typeof f.msg === 'string' && f.msg.length > 10), true, 'snapshot: every flag well-formed');
    eq(Object.keys(all).length < Object.keys(snap.statements).length * 0.5, true, 'snapshot: only a minority of stocks flagged (checks are not noise; 39 of 246 on 2026-12-04)');
    const b = (all['4030.SR'] || []).find(f => f.kind === 'q' && f.field === 'revenue' && f.period === '2026-09-30');
    if (b) eq(b.check, 'yoy', 'snapshot: Bahri Q3-2026 revenue flagged year-on-year'); else passed++;
  }
}

console.log(`statement data-check tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
