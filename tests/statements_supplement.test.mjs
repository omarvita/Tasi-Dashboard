#!/usr/bin/env node
// Unit tests for the server statements supplement (scripts/lib/sa_parse.mjs + sa_supplement.mjs):
// the code-free literal parser, per-field verification against Yahoo (scale, sign, bank/insurer key
// choice, tolerance), merging (Yahoo never overwritten, missing periods added, nulls filled), due-quarter
// / fiscal-year rules (must mirror the dashboard's latestExpectedQuarter / isAnnualDataStale) and the
// recent-gap detector. Run: node tests/statements_supplement.test.mjs — also imported by run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseJsLiteral, extractFinancialData } from '../scripts/lib/sa_parse.mjs';
import { chooseKeys, rowsFromChosen, mergeInto, latestExpectedQuarter, expectedFiscalYear, latestDate, hasRecentGap } from '../scripts/lib/sa_supplement.mjs';

let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};

// ── parser ──
{
  const html = 'x financialData:void 0,y financialData:{datekey:["2026-09-30","2026-06-30","TTM"],fiscalQuarter:["Q3","Q2","Q3"],revenue:[16815200000,2.5e9,.5],opinc:[-529799999.99999994,-.25,null],gp:[null,void 0,1],s:"a\\"b",o:{k:[true,false]}},map:[]';
  const fd = extractFinancialData(html);
  eq(fd.datekey, ['2026-09-30', '2026-06-30', 'TTM'], 'parser: finds the first non-empty financialData object');
  eq([fd.revenue[1], fd.revenue[2], fd.opinc[1], fd.gp[1], fd.s, fd.o.k], [2.5e9, 0.5, -0.25, null, 'a"b', [true, false]], 'parser: exponents, leading-dot numbers, void 0, escapes, nested objects');
  let threw = false; try { parseJsLiteral('{a:alert(1)}'); } catch (e) { threw = true; }
  eq(threw, true, 'parser: refuses anything that is not a plain literal (never executes site code)');
  eq(extractFinancialData('financialData:{datekey:[],x:[1]}'), null, 'parser: empty datekey → null');
  eq(extractFinancialData('<html>no data</html>'), null, 'parser: no object → null');
}

// ── verification + key choice ──
const Y = (rows) => rows.map(([d, f]) => ({ fiscal_date: d, ...f }));
{
  // Bank: SA "revenue" is a different definition; revenueBank matches Yahoo → revenueBank chosen.
  const fd = { datekey: ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31'],
    revenue: [1, 2, 3, 4].map(x => x * 1e9 * 1.2), revenueBank: [10e9, 9e9, 8e9, 7e9],
    netinccmn: [5e9, 4e9, 3e9, 2e9], epsBasic: [1.1, 1.0, 0.9, 0.8], interestExpense: [-2e8, -2e8, -1e8, -1e8] };
  const yArr = Y([['2026-06-30', { revenue: 9e9, net_income: 4e9, eps: 1.02, interest_expense: 2e8 }], ['2026-03-31', { revenue: 8e9, net_income: 3.01e9, eps: 0.9, interest_expense: 1e8 }], ['2025-12-31', { revenue: 7e9, net_income: 2e9, eps: 0.8, interest_expense: 1e8 }]]);
  const ch = chooseKeys(fd, yArr, 'is');
  eq([ch.revenue.key, ch.net_income.key, ch.eps.key, ch.interest_expense.key], ['revenueBank', 'netinccmn', 'epsBasic', 'interestExpense'], 'verify: picks the candidate key that agrees with Yahoo (bank revenue, |interest expense|)');
  eq(ch.gross_profit.key, null, 'verify: field absent at StockAnalysis → not used');
  const rows = rowsFromChosen(fd, ch, 'is');
  eq([rows[0].fiscal_date, rows[0].revenue, rows[0].interest_expense, rows[0].gross_profit], ['2026-09-30', 10e9, 2e8, null], 'rows: chosen keys only, interest expense made positive like Yahoo');
}
{
  // Scale error (thousands) and one bad period → rejected.
  const fd = { datekey: ['2026-09-30', '2026-06-30', '2026-03-31'], revenue: [5e6, 4e6, 3e6], netinccmn: [5e8, 4e8, 9e8] };
  const yArr = Y([['2026-06-30', { revenue: 4e9, net_income: 4e8 }], ['2026-03-31', { revenue: 3e9, net_income: 3e8 }]]);
  const ch = chooseKeys(fd, yArr, 'is');
  eq([ch.revenue.key, ch.net_income.key], [null, null], 'verify: wrong scale rejected; ANY shared period off by > 3% rejects the field');
  eq(/mismatch/.test(ch.revenue.why), true, 'verify: mismatch reason recorded');
}
{
  // One comparable period suffices; with more, every one must agree.
  const fd1 = { datekey: ['2026-09-30', '2026-06-30'], assets: [10e9, 9e9] };
  eq(chooseKeys(fd1, Y([['2026-06-30', { total_assets: 9.1e9 }]]), 'bs').total_assets.key, 'assets', 'verify: 1 shared period within 3% → used');
  const fd2 = { datekey: ['2026-09-30', '2026-06-30', '2026-03-31'], assets: [10e9, 9e9, 8e9] };
  eq(chooseKeys(fd2, Y([['2026-06-30', { total_assets: 9e9 }], ['2026-03-31', { total_assets: null }]]), 'bs').total_assets.key, 'assets', 'verify: shared period with Yahoo null does not count against');
  eq(chooseKeys(fd2, Y([['2026-06-30', { total_assets: 9e9 }], ['2026-03-31', { total_assets: 7e9 }]]), 'bs').total_assets.key, null, 'verify: 2nd shared period disagrees → rejected');
  eq(chooseKeys(fd2, [], 'bs').total_assets.key, null, 'verify: no Yahoo rows → not used unless trusted');
  eq(chooseKeys(fd2, null, 'bs', true).total_assets, { key: 'assets', n: 0, worst: null, unverified: true }, 'verify: trusted unverified → first present key, flagged');
  // Equity: common equity preferred (Yahoo StockholdersEquity excludes minority interest)
  const fd3 = { datekey: ['2026-09-30', '2026-06-30'], totalCommonEquity: [100, 98].map(x => x * 1e9), equity: [101, 99].map(x => x * 1e9) };
  eq(chooseKeys(fd3, Y([['2026-06-30', { total_equity: 98e9 }]]), 'bs').total_equity.key, 'totalCommonEquity', 'verify: common equity chosen when it matches');
  // Semi-annual vs quarterly mismatch: H1 flow (≈2 quarters) never verifies against a quarter
  const fdH = { datekey: ['2026-06-30', '2025-12-31'], fiscalQuarter: ['H1', 'H2'], netinccmn: [2e8, 2.1e8], assets: [5e9, 4.9e9] };
  const chH = chooseKeys(fdH, Y([['2026-06-30', { net_income: 1e8, total_assets: 5e9 }], ['2025-12-31', { net_income: 1.05e8, total_assets: 4.9e9 }]]), 'is');
  eq(chH.net_income.key, null, 'verify: half-year flows are not accepted as quarters');
}

// ── merge ──
{
  const yArr = Y([['2026-06-30', { revenue: 9e9, net_income: 4e9, gross_profit: null }], ['2026-03-31', { revenue: 8e9, net_income: 3e9, gross_profit: 1e9 }]]);
  const sa = [{ fiscal_date: '2026-09-30', revenue: 10e9, net_income: 5e9, gross_profit: 2e9 }, { fiscal_date: '2026-06-30', revenue: 9.2e9, net_income: 4.1e9, gross_profit: 1.5e9 }];
  const m = mergeInto(yArr, sa, 60);
  eq(m.added, ['2026-09-30'], 'merge: adds the period Yahoo lacks');
  eq([m.rows[0].fiscal_date, m.rows[0].revenue], ['2026-09-30', 10e9], 'merge: newest first');
  eq([m.rows[1].revenue, m.rows[1].net_income, m.rows[1].gross_profit, m.filled], [9e9, 4e9, 1.5e9, 1], 'merge: Yahoo values never overwritten, only nulls filled');
  eq(Object.keys(m.rows[0]).sort(), Object.keys(yArr[0]).sort(), 'merge: new rows keep the Yahoo row shape');
  eq(yArr[0].gross_profit, null, 'merge: input rows not mutated');
  const capped = mergeInto(yArr, [{ fiscal_date: '2010-03-31', revenue: 1, net_income: 1, gross_profit: 1 }], 2);
  eq(capped.added, [], 'merge: period beyond the cap is not reported as added');
}

// ── due quarter / fiscal year (same rules as the dashboard) ──
{
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
  const body = name => { const i = html.indexOf(`function ${name}(`); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } };
  for (const iso of ['2026-12-02T10:00:00Z', '2026-11-13T10:00:00Z', '2026-11-15T10:00:00Z', '2027-02-10T10:00:00Z', '2027-02-16T10:00:00Z', '2026-05-20T10:00:00Z', '2026-01-05T10:00:00Z']) {
    const now = Date.parse(iso);
    const ctx = { Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } } };
    vm.createContext(ctx); vm.runInContext(body('latestExpectedQuarter') + body('isAnnualDataStale'), ctx);
    eq(latestExpectedQuarter(now), vm.runInContext('latestExpectedQuarter()', ctx), `due quarter matches the dashboard on ${iso.slice(0, 10)}`);
    const fy = expectedFiscalYear(now);
    eq([vm.runInContext(`isAnnualDataStale({is:[{fiscal_date:'${fy - 1}-12-31'}]})`, ctx), vm.runInContext(`isAnnualDataStale({is:[{fiscal_date:'${fy}-12-31'}]})`, ctx)], [true, false], `expected fiscal year ${fy} matches isAnnualDataStale on ${iso.slice(0, 10)}`);
  }
  eq(latestExpectedQuarter(Date.parse('2026-12-02')), '2026-09-30', 'due quarter on 2 Dec 2026 = Q3 2026');
}

// ── latest date / gaps ──
{
  const q = d => ({ fiscal_date: d });
  eq(latestDate({ is: [q('2026-06-30')], bs: [q('2026-09-30')], cf: null }), '2026-09-30', 'latestDate: across is/bs/cf');
  const now = Date.parse('2026-12-02');
  eq(hasRecentGap({ is: ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30'].map(q) }, now), false, 'gap: consecutive quarters → none');
  eq(hasRecentGap({ is: ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-06-30', '2025-03-31'].map(q) }, now), true, 'gap: missing Q3-2025 detected');
  eq(hasRecentGap({ is: ['2026-06-30', '2025-12-31', '2025-06-30', '2024-12-31'].map(q) }, now), false, 'gap: half-year filer is not a gap');
}

console.log(`statements supplement tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
