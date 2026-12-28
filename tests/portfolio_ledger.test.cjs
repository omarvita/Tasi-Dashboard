const fs = require('fs');
// Portfolio ledger tests — extract the REAL functions from the dashboard and run reviewer scenarios.
// Run: node tests/portfolio_ledger.test.cjs   (exit code 1 on any failure)
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf(') {', i) + 2; for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
const ro = src.slice(src.indexOf('const _pv3RowOrder'), src.indexOf('\n', src.indexOf('const _pv3RowOrder')));
const aw = src.slice(src.indexOf('const _PV3_ARAMCO_TASI_W'), src.indexOf('\n', src.indexOf('const _PV3_ARAMCO_TASI_W')));
const names = ['_pv3LocalISO','_pv3Rid','_pv3Hash','_pv3MigrateAsset','_setMerge','_setValid','_pv3Canon','_pv3UndoDiff','_pv3UndoLabel','_pv3UndoApply','_pv3UndoRemap','_pv3RowLabel','_pv3Splits','_pv3HasPlaces','_pv3SplitRest','_pv3Deal','_pv3Rebuild','_pv3SoldAvg','_portV3TaxLots','_pv3PlaceName','_pv3PlaceList','_pv3Places','_pv3ShareOut','_pv3TotalBought','_pv3NormalizeAll','_pv3DayNum','_pv3IsoShift','_pv3AutoEx','_pv3SameDivWindow','_pv3AutoShares','_pv3AutoDivNote','_pv3AutoDivReconcile','_pv3SetField','_pv3IsRecordKey','_pv3SyncSig','_pv3PayDateFor','_pv3AutoDivPass','_pv3RecIdx','_pv3RowLabel','_pv3ImportReplace','_pv3StripTags','_pv3CsvSeqs','_pv3CsvFixSameDay','_prefsMerge','_prefsSig','_portV3MergeData','_pv3EffSellPrice','_portV3CashflowsAndStats','_portV3TimeSeries','_portV3MonthlyReturns','_portV3TWR','_portV3SharesAt','_portV3BenchmarkSeries','_xirr',
  '_pv3TasiDivYield','_pv3TotalReturnMap','_pv3BenchStats','_pv3ZakatSettings','_pv3ZakatKind','_pv3ZakatCalc','_pv3DivIncome','_portV3ValidateImport',
  '_pv3MonthEndCloses','_pv3MonthMarks','_portV3AssetMonthlySeries','_pv3TradeFit','_pv3SplitsFor','_pv3SplitsRun','_pv3SplitFactor','_pv3DivEvents','_pv3PuNow','_pv3LowDivs','_pv3NoAutoPrice','_pv3TasiYieldBlend','_pv3IsFund','_pv3PriceObs','_pv3FundNavFromTrades','_pv3SyncNavPrice','_pv3TasiYieldNow','_pv3TasiMonthlyMap','_portV3VsTasi',
  '_pv3AssetMV','_portV3AssetPriceXIRR','_portV3AssetCAGR','_portV3AssetXIRR'];
global.localStorage = { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } };
global.portfolioV3 = null;
global._pv3Fx = a => (a && a.ccy === 'USD') ? 3.75 : 1;
global._portV3ComputeRows = () => ({ totalMV: global.__live || 0 });
global.escapeHTML = s => String(s);
global._pv3SplitMemo = new WeakMap();
const line = n => src.slice(src.indexOf('const ' + n), src.indexOf('\n', src.indexOf('const ' + n)));
const ud = line('_PV3_ROW_DERIVED') + '\n' + line('_SYNC_SET') + '\n' + line('_GD_CID_RE');
eval(ud + '\n' + ro + '\n' + aw + '\n' + names.map(grab).join('\n') + '\nObject.assign(global,{' + names.join(',') + ',_pv3RowOrder,_PV3_ARAMCO_TASI_W});');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const clone = o => JSON.parse(JSON.stringify(o));

// 1) migration reproduces in-order legacy data exactly (buys, NAV rows, a valuation row, a sell)
const legacy = { history: [
  { d: '2024-01-10', qty: 100, cost: 1000, price: 10, mv: 1000 },
  { d: '2024-02-10', qty: 150, cost: 1550, price: 11, mv: 1650 },
  { d: '2024-03-01', qty: 150, cost: 1550, mv: 1800, nav: true },
  { d: '2024-04-01', qty: 150, cost: 1550, price: 12.5, mv: 1875 },      // valuation row (same qty)
  { d: '2024-05-05', qty: 120, cost: 1240, price: 13, mv: 1560 },        // sell 30 at avg 10.333
  { d: '2024-06-01', qty: 130, cost: 1370, price: 13, mv: 1690, reinvest: true, reinvestAmt: 130 } ],
  holding: { qty: 130, cost: 1370, avg: 10.5385 }, type: 'manual', ccy: 'SAR' };
const L = clone(legacy); _pv3MigrateAsset('F', L); _pv3Rebuild(L);
ok(L.history.map(h => h.qty + '/' + h.cost).join(' ') === legacy.history.map(h => h.qty + '/' + h.cost).join(' '), 'migration reproduces stored qty/cost exactly: ' + L.history.map(h => h.t + ':' + h.qty + '/' + h.cost).join(' '));
ok(L.holding.qty === 130 && L.holding.cost === 1370, 'holding unchanged after migration (130 / 1370)');
ok(L.history[4].t === 'sell' && L.history[4].u === 30 && L.history[3].t === 'nav' && L.history[5].t === 'reinvest', 'legacy rows classified sell / nav / reinvest');

// 2) reviewer A3: Jan buy 100@10, Mar NAV, backdated Feb buy 50@11
const A = { type: 'manual', ccy: 'SAR', history: [
  { id: 'a', d: '2025-01-10', t: 'buy', u: 100, price: 10 },
  { id: 'b', d: '2025-03-15', t: 'nav', price: 12 } ] };
_pv3Rebuild(A); A.history.push({ id: 'c', d: '2025-02-05', t: 'buy', u: 50, price: 11 }); _pv3Rebuild(A);
const nav = A.history.find(h => h.id === 'b');
const st = _portV3CashflowsAndStats(A);
ok(nav.qty === 150 && nav.mv === 1800, 'backdated buy: March NAV row now 150 units, mv 1800 (was treated as a 50-unit sell)');
ok(Math.abs(st.realized) < 1e-9, 'backdated buy: no fake realized gain (realized=' + st.realized + ')');
ok(A.holding.qty === 150 && A.holding.cost === 1550, 'backdated buy: holding 150 / 1550');

// 3) sell larger than held on that date → flagged
const B = { type: 'tasi', ccy: 'SAR', history: [{ id: 'x', d: '2025-01-01', t: 'buy', u: 10, price: 5 }, { id: 'y', d: '2025-02-01', t: 'sell', u: 15, price: 6 }] };
_pv3Rebuild(B); ok((B.ledgerIssues || []).includes('2025-02-01') && B.holding.qty === 0, 'oversell detected and capped');

// 4) CSV newest-first file: rows arrive sell-then-buy but replay is by date
const C = { type: 'tasi', ccy: 'SAR', history: [] };
C.history.push({ id: 's1', seq: 1, d: '2025-03-01', t: 'sell', u: 40, price: 12 });
C.history.push({ id: 'b1', seq: 2, d: '2025-01-01', t: 'buy', u: 100, price: 10 });
_pv3Rebuild(C); ok(!C.ledgerIssues && C.holding.qty === 60 && C.holding.cost === 600, 'newest-first CSV: sell applied after the buy → 60 units / 600');

// 5) merge: same-day buy+sell kept; deletions stick; edited dividend not doubled; asset tombstone; re-add survives
const base = { schema: 3, fx: { USDSAR: 3.75 }, assets: { X: { type: 'tasi', ccy: 'SAR', history: [
  { id: 'r1', d: '2025-01-05', t: 'buy', u: 100, price: 10, fee: 8 },
  { id: 'r2', d: '2025-01-05', t: 'sell', u: 50, price: 12, fee: 9 } ], dividends: [{ id: 'd1', d: '2025-02-01', amount: 1000 }] },
  OLD: { type: 'tasi', ccy: 'SAR', history: [{ id: 'o1', d: '2024-01-01', t: 'buy', u: 1, price: 1 }] } } };
const dev1 = clone(base), dev2 = clone(base);
dev1.assets.X.history.push({ id: 'r3', ts: 5, d: '2025-03-01', t: 'buy', u: 10, price: 11 });     // dev1 adds a buy
dev2.assets.X.history = dev2.assets.X.history.filter(h => h.id !== 'r2'); dev2.assets.X.delRows = ['r2']; // dev2 deletes the sell
dev2.assets.X.dividends[0] = { id: 'd1', ts: 9, d: '2025-02-01', amount: 100 };                      // dev2 edits dividend
delete dev2.assets.OLD; dev2.deletedAssets = { OLD: 1000 };                                          // dev2 removes OLD
dev1.savedAt = 2000; dev2.savedAt = 3000;
let M = _portV3MergeData(clone(dev1), clone(dev2));
const mx = M.assets.X;
ok(mx.history.some(h => h.id === 'r3') && !mx.history.some(h => h.id === 'r2'), 'merge: dev1 new buy kept, dev2 deleted sell stays deleted');
ok(mx.dividends.length === 1 && mx.dividends[0].amount === 100, 'merge: edited dividend not double-counted (1 × 100)');
ok(!M.assets.OLD, 'merge: removed asset not resurrected');
ok(mx.holding.qty === 110, 'merge: holding replayed = 110 (100 + 10)');
const sameDay = _portV3MergeData(clone(base), clone(base)).assets.X;
ok(sameDay.history.length === 2 && _portV3CashflowsAndStats(sameDay).fees === 17, 'merge: same-day buy+sell both kept (fees 17, was 9)');
const dev3 = clone(dev2); dev3.assets.OLD = { createdAt: 5000, type: 'tasi', ccy: 'SAR', history: [{ id: 'n1', d: '2025-06-01', t: 'buy', u: 2, price: 3 }] };
ok(!!_portV3MergeData(clone(dev1), dev3).assets.OLD, 'merge: asset re-added after deletion survives');

// 6) deterministic legacy ids → two devices migrating independently don't duplicate on merge
const p1 = { schema: 3, assets: { F: clone(legacy) } }, p2 = { schema: 3, assets: { F: clone(legacy) } };
p1.assets.F.dividends = [{ d: '2024-03-20', amount: 50 }]; p2.assets.F.dividends = [{ d: '2024-03-20', amount: 50 }];
_pv3NormalizeAll(p1); _pv3NormalizeAll(p2);
M = _portV3MergeData(p1, p2);
ok(M.assets.F.history.length === 6 && M.assets.F.dividends.length === 1, 'legacy ids deterministic: merged 6 rows / 1 dividend (no duplicates)');

// 7) modified Dietz: Jan end 10,000; Feb 3 buy 40,000; Feb end value +5% on everything
global.portfolioV3 = { assets: { Z: { type: 'manual', ccy: 'SAR', history: [
  { id: 'z1', d: '2025-01-05', t: 'buy', u: 1000, price: 10 },
  { id: 'z2', d: '2025-02-03', t: 'buy', u: 4000, price: 10 },
  { id: 'z3', d: '2025-02-25', t: 'nav', price: 10.5 } ] } } };
_pv3Rebuild(portfolioV3.assets.Z);
let ts = _portV3TimeSeries(); let rets = _portV3MonthlyReturns(ts);
ok(Math.abs(rets[0] - 0.05) < 0.006, 'modified Dietz: Feb return ' + (rets[0] * 100).toFixed(2) + '% (true ≈ +5%; old method gave +25%)');

// 8) DRIP: ex-date dividend Mar 28 + reinvest Apr 10 → counted once
global.portfolioV3 = { assets: { D: { type: 'manual', ccy: 'SAR', history: [
  { id: 'q1', d: '2025-01-05', t: 'buy', u: 1000, price: 10 },
  { id: 'q2', d: '2025-04-10', t: 'reinvest', u: 20, price: 10 } ], dividends: [{ id: 'dv', d: '2025-03-28', amount: 200 }] } } };
_pv3Rebuild(portfolioV3.assets.D);
ts = _portV3TimeSeries(); rets = _portV3MonthlyReturns(ts);
const mar = rets[ts.months.indexOf('2025-03') - 1], apr = rets[ts.months.indexOf('2025-04') - 1];
ok(Math.abs(mar) < 1e-9 && Math.abs(apr - 0.02) < 1e-6, `DRIP across months counted once: Mar ${(mar*100).toFixed(2)}%, Apr ${(apr*100).toFixed(2)}% (was +2% twice)`);

// 9) benchmark from flows: 100k in at 10,000; full exit at 5,000 (proceeds 50k) → not negative
const bm = _portV3BenchmarkSeries(['2025-01', '2025-02'], [100000, -50000], { '2025-01': 10000, '2025-02': 5000 });
ok(bm[1] >= 0 && bm[1] === 0, 'benchmark after full exit = ' + bm[1] + ' (was −50,000)');

// 10) eff sell price: heuristic only on legacy rows
const prev = { qty: 1000, cost: 10000, mv: 11500 };
ok(_pv3EffSellPrice({ type: 'manual' }, prev, { price: 10.03 }, 10) === 10.03, 'new sell at 10.03 trusted as typed (was replaced by stale NAV 11.50)');
ok(_pv3EffSellPrice({ type: 'manual' }, prev, { price: 10, legacy: 1 }, 10) === 11.5, 'legacy sell recorded at avg cost still corrected to last NAV');

// 11) total bought includes closed positions; USD scaled
ok(_pv3TotalBought({ ccy: 'USD', history: [{ t: 'buy', u: 10, price: 40 }, { t: 'sell', u: 10, price: 50 }] }) === 1500, 'total bought (USD 400 × 3.75 = 1500 SAR)');

const near = (a, b, tol = 1e-6) => a != null && b != null && Math.abs(a - b) <= tol;

// 12) TASI dividend yield for the total-return proxy: cap-weighted incl. the giant, clamped, fallback
const stocks = [{ mc: 7000, dy: 0.05 }, ...Array.from({ length: 39 }, () => ({ mc: 100, dy: 0.03 })), { mc: 500, dy: null }, { mc: 0, dy: 0.2 }];
let ty = _pv3TasiDivYield(stocks);
ok(near(ty.y, (7000 * 0.05 + 3900 * 0.03) / 10900) && ty.n === 40 && !ty.fallback, 'TASI yield cap-weighted incl. largest stock = ' + (ty.y * 100).toFixed(3) + '% (unknown yields skipped)');
ok(_pv3TasiDivYield(stocks.slice(0, 20)).y === 0.035 && _pv3TasiDivYield([]).fallback, 'TASI yield: < 30 stocks → 3.5% fallback');
ty = _pv3TasiDivYield(Array.from({ length: 40 }, () => ({ mc: 1, dy: 0.10 })));
ok(ty.y === 0.06 && ty.clamped, 'TASI yield clamped to 6% (raw 10%)');
ok(near(_pv3TasiDivYield(Array.from({ length: 40 }, (_, i) => ({ mc: 1, dy: i < 20 ? 0.06 : 0 }))).y, 0.03), 'non-payers count as 0% (half at 6% → 3%)');
// Aramco at its ~12% TASI (free-float) weight, not its ~70% full-cap weight
const exA = Array.from({ length: 40 }, () => ({ mc: 1, dy: 0.033 }));
ok(near(_pv3TasiYieldBlend(exA, 0.05).y, 0.88 * 0.033 + 0.12 * 0.05), 'TASI yield: Aramco blended at 12% index weight (3.3% + 5% → ' + (_pv3TasiYieldBlend(exA, 0.05).y * 100).toFixed(2) + '%)');
ok(near(_pv3TasiYieldBlend(exA, null).y, 0.033) && _pv3TasiYieldBlend(exA.slice(0, 5), 0.05).fallback, 'TASI yield: no Aramco yield → ex-Aramco yield; too few stocks → fallback');

// 13) total-return map: flat price + 6%/yr accrues y/12 a month; gaps accrue every month; current month pro-rata
const flat = {}; for (let m = 1; m <= 12; m++) flat['2024-' + String(m).padStart(2, '0')] = 100; flat['2025-01'] = 100;
let tr = _pv3TotalReturnMap(flat, 0.06, '2026-06-15');
ok(near(tr['2025-01'], 100 * Math.pow(1.005, 12), 1e-9), 'TR flat price 12 months at 6% = ' + tr['2025-01'].toFixed(4) + ' (100 × 1.005^12)');
tr = _pv3TotalReturnMap({ '2024-01': 100, '2024-04': 110 }, 0.06, '2026-01-01');
ok(near(tr['2024-04'], 110 * Math.pow(1.005, 3), 1e-9) && tr['2024-02'] == null, 'TR across a 2-month data gap accrues 3 months, gap months stay empty');
tr = _pv3TotalReturnMap({ '2025-02': 100, '2025-03': 100 }, 0.06, '2025-03-15');
ok(near(tr['2025-03'], 100 * (1 + 0.005 * 15 / 31), 1e-9), 'TR current month accrues only the elapsed 15/31');

// 14) alpha / beta / tracking error from aligned monthly returns
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const bR = Array.from({ length: 24 }, () => (rnd() - 0.45) * 0.08);
let bs = _pv3BenchStats(bR.map(b => 2 * b), bR, 0.055);
const rfm = Math.pow(1.055, 1 / 12) - 1;
ok(near(bs.beta, 2, 1e-9) && near(bs.corr, 1, 1e-9), 'portfolio = 2 × benchmark → beta ' + bs.beta.toFixed(3) + ', corr ' + bs.corr.toFixed(3));
ok(near(bs.alpha, 12 * rfm, 1e-9), 'Jensen alpha of 2× leverage with no cost = +rf (' + (bs.alpha * 100).toFixed(2) + '%/yr)');
ok(bs.upCap > 1.5 && bs.downCap > 1.5, 'up/down capture of 2× ≈ 2 (' + bs.upCap.toFixed(2) + ' / ' + bs.downCap.toFixed(2) + ')');
bs = _pv3BenchStats(bR.map(b => b + 0.01), bR, 0.055);
ok(near(bs.beta, 1, 1e-9) && near(bs.alpha, 0.12, 1e-9) && bs.te < 1e-9 && bs.ir === null, 'benchmark + 1%/month → beta 1, alpha +12%/yr, tracking error 0');
bs = _pv3BenchStats(bR.map((b, i) => b - 0.005 + (i % 2 ? 0.002 : -0.002)), bR, 0.055);
ok(bs.alpha < 0 && bs.ir < 0 && near(bs.te, Math.sqrt(0.002 * 0.002 * 24 / 23 * 12), 1e-9), 'lagging portfolio → negative alpha ' + (bs.alpha * 100).toFixed(2) + '%, IR ' + bs.ir.toFixed(2) + ', TE ' + (bs.te * 100).toFixed(2) + '%');
ok(_pv3BenchStats(bR.slice(0, 11), bR.slice(0, 11), 0.055).insufficient, '< 12 months → insufficient (no noisy numbers)');
const withNulls = bR.slice(0, 14).map((b, i) => i < 3 ? null : b);
bs = _pv3BenchStats(withNulls, bR.slice(0, 14), 0.055);
ok(bs.insufficient && bs.n === 11, 'skipped (null) months do not count toward the 12 (n=' + bs.n + ')');

// 15) zakat: each treatment, nisab above/below, due-date countdown and roll-forward
const zItems = [{ id: 's', name: 'Stock', kind: 'stock', mv: 100000 }, { id: 'r', name: 'REIT', kind: 'reit', mv: 20000 },
  { id: 'e', name: 'ETF', kind: 'etf', mv: 50000 }, { id: 'g', name: 'Gold', kind: 'gold', mv: 30000 }, { id: 'f', name: 'Fund', kind: 'fund', mv: 10000 }];
const gold = { sarGram: 400, date: '2026-11-30', src: 'test' };
const zs = o => _pv3ZakatSettings({ zakat: o });
let zk = _pv3ZakatCalc(zItems, zs({}), gold, '2026-12-01');
ok(near(zk.total, 5250) && zk.nisab === 34000 && zk.nisabMet && near(zk.due, 5250), 'zakat default (2.5% of market value, lunar) = 5,250 on 210,000; nisab 34,000 met');
zk = _pv3ZakatCalc(zItems, zs({ stocks: 'company' }), gold, '2026-12-01');
ok(near(zk.total, 2750) && zk.rows.find(r => r.id === 's').zakat === 0 && near(zk.rows.find(r => r.id === 'r').zakat, 500) && zk.zakatable === 110000, 'long-term (company pays): stock 0, REIT still 2.5% → 2,750');
zk = _pv3ZakatCalc(zItems, zs({ stocks: 'custom', stockPct: 1 }), gold, '2026-12-01');
ok(near(zk.total, 1000 + 200 + 2250), 'custom 1% for Saudi-listed (stock + REIT), others 2.5% → 3,450');
zk = _pv3ZakatCalc(zItems, zs({ basis: 'gregorian', etf: 'custom', etfPct: 1.5 }), gold, '2026-12-01');
ok(near(zk.rows.find(r => r.id === 'e').zakat, 750) && near(zk.total, 160000 * 0.02577 + 750), 'Gregorian 2.577% + ETF custom 1.5% → ' + zk.total.toFixed(1));
zk = _pv3ZakatCalc([{ id: 'f', name: 'Fund', kind: 'fund', mv: 20000 }], zs({}), gold, '2026-12-01');
ok(zk.nisabMet === false && zk.due === 0 && near(zk.total, 500), 'below nisab (20,000 < 34,000) → 0 due');
zk = _pv3ZakatCalc([{ id: 'f', name: 'Fund', kind: 'fund', mv: 20000 }], zs({ stocks: 'company' }), null, '2026-12-01');
ok(zk.nisab === null && zk.nisabMet === null && near(zk.due, 500), 'no gold price → nisab unknown, estimate still shown');
{ const items = [{ id: 's', name: 'S', kind: 'stock', mv: 100000 }, { id: 'f', name: 'F', kind: 'fund', mv: 20000 }];
  const z = _pv3ZakatCalc(items, zs({ stocks: 'company', due: '' }), { sarGram: 400 }, '2026-12-01');
  ok(z.nisabMet === true && near(z.due, 500) && near(z.zakatable, 20000) && near(z.wealth, 120000), 'company-paid shares still count toward nisab (120k ≥ 34k) → 2.5% due on the fund only (500)'); }
ok(_pv3ZakatCalc([], zs({ due: '2026-12-31' }), gold, '2026-12-01').daysLeft === 30, 'due date 30 days away');
zk = _pv3ZakatCalc([], zs({ due: '2026-01-10' }), gold, '2026-12-01');
ok(zk.rolled && zk.dueDate === '2026-12-30' && zk.daysLeft === 29, 'passed lunar due date rolls forward 354 days → ' + zk.dueDate);
zk = _pv3ZakatCalc([], zs({ due: '2026-03-01', basis: 'gregorian' }), gold, '2026-12-01');
ok(zk.dueDate === '2027-03-01' && zk.daysLeft === 90, 'passed Gregorian due date rolls forward a year → ' + zk.dueDate);
const bad = _pv3ZakatSettings({ zakat: { due: 'soon', basis: 'x', stocks: 'all', stockPct: 400, etf: 1, goldSarGram: -5 } });
ok(bad.due === '' && bad.basis === 'lunar' && bad.stocks === 'mv' && bad.stockPct === 2.5 && bad.etf === 'mv' && bad.goldSarGram === null && _pv3ZakatSettings({ zakat: [] }).stocks === 'mv', 'zakat settings: invalid values fall back to defaults');
ok(_pv3ZakatKind({ type: 'tasi' }, false) === 'stock' && _pv3ZakatKind({ type: 'tasi' }, true) === 'reit' && _pv3ZakatKind({ type: 'yahoo' }) === 'etf'
   && _pv3ZakatKind({ type: 'manual', unit: 'gram' }) === 'gold' && _pv3ZakatKind({ type: 'manual', unit: 'unit' }) === 'fund', 'asset → zakat kind mapping');

// 16) zakat settings sync: newer ts wins; an old client's copy (no zakat) doesn't erase it; import validation
const zA = { schema: 3, savedAt: 9000, assets: { X: clone(base.assets.X) }, zakat: { due: '2027-01-01', stocks: 'mv', ts: 100 } };
const zB = { schema: 3, savedAt: 1000, assets: { X: clone(base.assets.X) }, zakat: { due: '2027-02-02', stocks: 'company', ts: 200 } };
ok(_portV3MergeData(clone(zA), clone(zB)).zakat.stocks === 'company' && _portV3MergeData(clone(zB), clone(zA)).zakat.stocks === 'company', 'merge: zakat settings edited later win (either side)');
const zOld = clone(zB); delete zOld.zakat; zOld.savedAt = 99999;
ok(_portV3MergeData(clone(zA), zOld).zakat?.due === '2027-01-01', 'merge: copy from an old client (no zakat) keeps the settings');
ok(_portV3ValidateImport({ schema: 3, assets: { X: { history: [] } }, zakat: { due: '2027-01-01' } }).ok && !_portV3ValidateImport({ schema: 3, assets: { X: { history: [] } }, zakat: 'x' }).ok, 'import validation accepts zakat object, rejects malformed');

// 17) dividend income: per year, YTD vs same period, TTM, forward, yields, CAGR, DRIP once, USD in SAR
const incA = {
  S: { type: 'tasi', ccy: 'SAR', history: [{ id: 's1', d: '2022-03-01', t: 'buy', u: 100, price: 10 }],
       dividends: [{ d: '2022-06-01', amount: 100, perUnit: 1 }, { d: '2023-06-01', amount: 150 }, { d: '2024-06-01', amount: 200 }, { d: '2025-06-01', amount: 250 },
                   { d: '2025-11-15', amount: 50 }, { d: '2026-06-01', amount: 300, perUnit: 3 }, { d: '2027-01-05', amount: 999 }] },
  U: { type: 'yahoo', ccy: 'USD', history: [{ id: 'u1', d: '2023-01-10', t: 'buy', u: 10, price: 100 }],
       dividends: [{ d: '2025-12-15', amount: 37.5, perUnit: 3.75 }, { d: '2026-03-15', amount: 37.5, perUnit: 3.75 }] },
  D: { type: 'manual', ccy: 'SAR', history: [{ id: 'd1', d: '2024-01-05', t: 'buy', u: 1000, price: 10 }, { id: 'd2', d: '2025-09-10', t: 'reinvest', u: 10, price: 10 },
       { id: 'd3', d: '2026-04-10', t: 'reinvest', u: 20, price: 10 }], dividends: [{ d: '2026-03-28', amount: 200 }] },
  C: { type: 'tasi', ccy: 'SAR', history: [{ id: 'c1', d: '2023-01-01', t: 'buy', u: 10, price: 10 }, { id: 'c2', d: '2026-02-01', t: 'sell', u: 10, price: 12 }],
       dividends: [{ d: '2026-01-15', amount: 30 }] } };
Object.values(incA).forEach(_pv3Rebuild);
const mvs = { S: 1500, U: 4500, D: 10815 };
const inc = _pv3DivIncome(incA, '2026-12-01', id => mvs[id] || 0);
ok(inc.years.join() === '2022,2023,2024,2025,2026' && inc.amounts.join() === '100,150,200,438,568', 'income per year incl. 2026 YTD: ' + inc.amounts.join(' / ') + ' (future-dated dividend ignored)');
ok(near(inc.ytd, 567.5) && near(inc.samePeriodLY, 400) && near(inc.ytdGrowth, 567.5 / 400 - 1), 'YTD 567.5 vs same period last year 400 (Dec-15 dividend excluded) → +' + (inc.ytdGrowth * 100).toFixed(1) + '%');
ok(inc.dripCount === 1 && near(inc.dripAmt, 100), 'DRIP: reinvest matched to a recorded dividend counted once; unmatched reinvest (100) counted as income');
ok(near(inc.ttm, 605) && near(inc.ttmHeld, 575), 'TTM 605 (incl. closed position 30), from current holdings 575');
ok(near(inc.fwd12, 300 + 75 + 1030 * 200 / 1010, 1e-6), 'forward 12m = units × TTM per-unit (USD perUnit already SAR, not ×3.75 again) = ' + inc.fwd12.toFixed(2));
ok(near(inc.costHeld, 1000 + 3750 + 10300) && near(inc.yoc, 575 / 15050) && near(inc.curYield, 575 / 16815), 'yield on cost uses SAR cost (USD ×3.75): ' + (inc.yoc * 100).toFixed(2) + '%, current yield ' + (inc.curYield * 100).toFixed(2) + '%');
ok(near(inc.cagr, Math.sqrt(437.5 / 150) - 1) && inc.cagrFrom === 2023 && inc.cagrTo === 2025 && inc.partialFirst, 'dividend CAGR over full years 2023→2025 (2022 partial) = ' + (inc.cagr * 100).toFixed(1) + '%/yr');
const late = _pv3DivIncome({ S: { ...incA.S, history: [{ id: 'x', d: '2024-05-01', t: 'buy', u: 1, price: 1 }], dividends: incA.S.dividends.filter(d => d.d >= '2024') } }, '2026-12-01');
ok(late.cagr === null && late.fullYears === 1, 'CAGR needs ≥ 3 full years (a May-2024 start has 1: 2025)');
ok(_pv3DivIncome({ Z: { type: 'tasi', history: [] } }, '2026-12-01').years.length === 0, 'no dividends → no bars');

// 18) month-end marking of TASI stocks from the screener's daily closes
const sec = iso => Date.parse(iso + 'T09:00:00Z') / 1000;
const mk = (pairs) => ({ closes: pairs.map(p => p[1]), timestamps: pairs.map(p => sec(p[0])) });
const hist1 = mk([['2025-01-05', 10], ['2025-01-29', 10.5], ['2025-02-03', 10.6], ['2025-02-27', 11], ['2025-03-30', 10]]);
const T = { type: 'tasi', ccy: 'SAR', ticker: 'T.SR', history: [{ id: 't1', d: '2025-01-05', t: 'buy', u: 100, price: 10 }] };
_pv3Rebuild(T);
const me = _pv3MonthEndCloses(T, hist1.closes, hist1.timestamps);
ok(me && me['2025-01'] === 10.5 && me['2025-02'] === 11 && me['2025-03'] === 10, 'month-end closes = last close of each month');
ok(_pv3MonthEndCloses({ history: [{ t: 'buy', d: '2025-01-06', u: 1, price: 11.2 }] }, hist1.closes, hist1.timestamps)['2025-02'] === 11,
   'one trade 12% off the close (IPO allotment, rights subscription) → the stock is still marked at its closes');
ok(_pv3MonthEndCloses({ history: [{ t: 'buy', d: '2025-01-06', u: 1, price: 30 }] }, hist1.closes, hist1.timestamps) === null,
   'every trade far away from these prices (wrong ticker / unknown split) → no marking');
{ // a 4-for-3 bonus on 2025-02-10: the closes before it are restated (÷ 4/3), the ledger holds the units of the day
  const SP = [{ d: '2025-02-10', r: 4 / 3 }], H = mk([['2025-01-05', 7.5], ['2025-01-29', 9], ['2025-02-27', 10], ['2025-03-30', 11]]);
  const day = _pv3MonthEndCloses({ history: [{ t: 'buy', d: '2025-01-05', u: 100, price: 10 }] }, H.closes, H.timestamps, SP);
  ok(near(day['2025-01'], 12) && day['2025-02'] === 10, 'bonus issue: January at the price of that day (12), after it as quoted');
  const now = _pv3MonthEndCloses({ history: [{ t: 'buy', d: '2025-01-05', u: 133, price: 7.5 }] }, H.closes, H.timestamps, SP);
  ok(now['2025-01'] === 9, 'holding entered on today\'s units (its price fits the restated closes) → closes as they are');
}
global.allData = [{ ticker: 'T.SR', ...hist1 }];
global.portfolioV3 = { assets: { T } }; global.__live = 0;
ts = _portV3TimeSeries();
const mi = m => ts.months.indexOf(m);
ok(ts.mv[mi('2025-01')] === 1050 && ts.mv[mi('2025-02')] === 1100 && ts.mv[mi('2025-03')] === 1000, 'buy-and-hold stock valued at month-end closes (1050 / 1100 / 1000), not flat at cost');
ok(ts.cover[mi('2025-02')] === 1 && ts.cover[mi('2025-05')] === 0, 'price coverage: 100% while closes exist, 0% when only carried forward');
rets = _portV3MonthlyReturns(ts);
ok(near(rets[mi('2025-02') - 1], 1100 / 1050 - 1, 1e-9), 'monthly return from month-end marks: Feb ' + (rets[mi('2025-02') - 1] * 100).toFixed(2) + '%');

// 19) end-to-end vs TASI: a stock that tracks TASI exactly and pays nothing → beta ≈ 1,
//     price-only alpha 0, total-return alpha ≈ −(TASI dividend yield, 3.5% fallback here)
const now = new Date(), mlist = [];
for (let k = 26; k >= 1; k--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 26)); mlist.push(d.toISOString().slice(0, 10)); }
let P = 10000; seed = 11; const idxPairs = mlist.map((d, k) => { if (k) P *= 1 + (rnd() - 0.47) * 0.1; return [d, +P.toFixed(4)]; });
global.tasiIndex = mk(idxPairs);
const stk = mk(idxPairs.map(([d, p]) => [d, p / 1000]));
global.allData = [{ ticker: 'X.SR', ...stk }];
const X = { type: 'tasi', ccy: 'SAR', ticker: 'X.SR', history: [{ id: 'x1', d: mlist[0], t: 'buy', u: 100000, price: stk.closes[0] }] };   // large position: mv is rounded to whole SAR
_pv3Rebuild(X); global.portfolioV3 = { assets: { X } };
const vsT = _portV3VsTasi();
ok(!vsT.insufficient && vsT.n === 25, 'vs TASI: 25 aligned months (n=' + vsT.n + ')');
ok(near(vsT.beta, 1 / (1 + 0.035 / 12), 1e-4) && near(vsT.corr, 1, 1e-4), 'beta vs TASI TR ≈ 1 (' + vsT.beta.toFixed(4) + ')');
ok(near(vsT.priceOnly.alpha, 0, 1e-4) && Math.abs(vsT.alpha + 0.035) < 0.003, 'alpha: price-only 0, vs total return ' + (vsT.alpha * 100).toFixed(2) + '%/yr (≈ −3.5% missed dividends)');
delete global.allData; delete global.tasiIndex;

// 19b) review 2026-12-22: dividends before a bonus issue, gold marked monthly, ETF without a server price
{ const sec2 = iso => Date.parse(iso + 'T07:00:00Z') / 1000;
  const cl = mk([['2024-01-02', 21.6], ['2025-04-10', 21], ['2026-04-05', 21.83], ['2026-04-06', 21.44], ['2026-08-02', 20]]);
  const EVD = [[sec2('2025-04-14'), 0.675], [sec2('2026-04-06'), 0.4125], [sec2('2026-07-29'), 0.64]], EVS = [[sec2('2026-04-06'), 4, 3]];
  global.allData = [{ ticker: 'B.SR', ...cl }]; global._corpEv = { 'B.SR': { d: EVD, s: EVS } }; global._corpEvVer = 1; global._divsFor = () => EVD; global._btCleanFor = () => ({ fixes: [], divs: EVD });
  const mkB = (u, price) => { const a = { type: 'tasi', ccy: 'SAR', ticker: 'B.SR', history: [{ id: 'x', d: '2024-01-02', t: 'buy', u, price }, { id: 'y', d: '2026-04-06', t: 'buy', u: u / 3, price: 0 }], dividends: [] }; _pv3Rebuild(a); return a; };
  const B = mkB(300, 28.8), sp = _pv3SplitsFor(B);
  ok(sp.length === 1 && near(sp[0].r, 4 / 3), 'split of a holding entered with its real old price is used');
  const r = _pv3AutoDivPass({ B }, { today: '2026-12-01', since: '2025-01-01', now: 5e12, events: () => EVD, splits: _pv3SplitsFor, pairs: () => [] });
  const am = B.dividends.map(d => d.amount);
  ok(r.n === 3 && near(am[0], 270, 1e-6) && near(am[1], 165, 1e-6), 'automatic dividends before / on the bonus day: 0.90 and 0.55 a share actually paid (' + am.join(', ') + ')');
  ok(_pv3SplitsFor({ type: 'tasi', ticker: 'B.SR', history: [{ t: 'buy', d: '2024-01-02', u: 400, price: 21.6 }] }).length === 0, 'holding entered on today\'s units → no correction');
  global._btCleanFor = () => ({ fixes: [{ type: 'split', d: '2026-04-06' }], divs: EVD }); global._corpEvVer = 2;
  ok(_pv3SplitsFor(mkB(300, 28.8)).length === 0, 'a split Yahoo listed but did not apply → no correction'); global._btCleanFor = () => ({ fixes: [], divs: EVD }); global._corpEvVer = 3;
  // old ⚡ Fill entry on the restated basis → offered for correction; a hand entry is not
  const L = mkB(300, 28.8); L.dividends = [{ id: 'o', d: '2025-04-14', amount: 202.5, perUnit: 0.675, note: 'Auto · Yahoo (300 sh × 0.6750)' }, { id: 'h', d: '2025-04-14', amount: 202.5, note: 'mine' }];
  const low = _pv3LowDivs(L); ok(low.length === 1 && low[0].dv.id === 'o' && near(low[0].amount, 270, 1e-6), 'old filled dividend 202.50 → 270.00 (hand entry left alone)');
  ok(near(_pv3PuNow(L, { d: '2025-04-14' }, 0.9), 0.675), 'forward income: per share on today\'s units');
  delete global._corpEv; delete global._corpEvVer; delete global._divsFor; delete global._btCleanFor; delete global.allData;
  // gold
  const d2 = new Date(), ym = k => { const x = new Date(Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth() - k, 20)); return x.toISOString().slice(0, 10); };
  const oz = v => v * 31.1034768 / 3.75;
  global._snapshotData = { gold: { closes: [oz(300), oz(330), oz(310)], timestamps: [ym(4), ym(3), ym(2)].map(sec) }, external: { VOO: { p: 500 } } };
  const GO = { type: 'manual', ccy: 'SAR', unit: 'gram', history: [{ id: 'g', d: ym(4), t: 'buy', u: 10, price: 306 }] }; _pv3Rebuild(GO);
  global.portfolioV3 = { assets: { GO } }; const tg = _portV3TimeSeries();
  ok(tg.mv.slice(0, 3).join() === '3000,3300,3100' && tg.cover[1] === 1, 'gold is valued every month at that month\'s gold price (' + tg.mv.slice(0, 3).join() + ')');
  { // a holding's own Value chart (until 2026-12-28: flat between entries, only repriced on days with an entry) = the portfolio series, asset by asset
    const V = { type: 'yahoo', ccy: 'USD', ticker: 'VOO', history: [{ id: 'v1', d: ym(4), t: 'buy', u: 2, price: 505 }, { id: 'v2', d: ym(2), t: 'buy', u: 1, price: 455 }] }, FU = { type: 'manual', ccy: 'SAR', unit: 'unit', history: [{ id: 'f', d: ym(4), t: 'buy', u: 100, price: 10 }] }; [V, FU].forEach(x => _pv3Rebuild(x));
    global._snapshotData.external.VOO = { p: 500, ccy: 'USD', closes: [500, 400, 450, 480], timestamps: [ym(4), ym(3), ym(2), ym(1)].map(sec) }; global.portfolioV3 = { assets: { GO, V, FU } };
    const T = _portV3TimeSeries(), L = [GO, V, FU].map(x => _portV3AssetMonthlySeries(x)), k = T.months.length - 1; ok(L[1].mvArr.slice(0, 4).join() === [2 * 500, 2 * 400, 3 * 450, 3 * 480].map(v => Math.round(v * 3.75)).join(), 'value of one holding follows the price in months without an entry (' + L[1].mvArr.slice(0, 4).join() + ')');
    ok(L[2].mvArr.slice(0, 4).join() === '1000,1000,1000,1000', 'a fund without daily prices keeps the value of its last entry'); ok(T.months.slice(0, k).every((m, i) => Math.abs(L.reduce((s, x) => s + x.mvArr[x.labels.indexOf(m)], 0) - T.mv[i]) <= 2 && Math.abs(L.reduce((s, x) => s + x.costArr[x.labels.indexOf(m)], 0) - T.cost[i]) <= 2), 'the holdings add up to the portfolio chart, every month'); }
  ok(_pv3NoAutoPrice({ type: 'yahoo', ticker: 'VUG' }) === true && _pv3NoAutoPrice({ type: 'yahoo', ticker: 'VOO' }) === false && _pv3NoAutoPrice({ type: 'tasi', ticker: 'X' }) === false, 'ETF outside the server list is recognised');
  delete global._snapshotData;
}

// DRIP without a recorded dividend (owner Q 2026-12-01): reinvested units are NOT new cash.
{ const base = () => ({ type: 'manual', unit: 'unit', ccy: 'SAR', history: [
    { id: 'b1', ts: 1, d: '2024-01-01', t: 'buy', u: 1000, price: 10 },
    { id: 'r1', ts: 2, d: '2025-01-05', t: 'reinvest', u: 50, price: 10 } ], dividends: [] });
  const A1 = base(); _pv3Rebuild(A1); const s1 = _portV3CashflowsAndStats(A1);
  ok(s1.cfs.length === 1 && s1.cfs[0].v === -10000, 'DRIP, no dividend entered: only the 10,000 buy is a cash flow (reinvest not booked as new cash)');
  ok(s1.totalDivs === 500 && s1.dripIncome === 500, 'DRIP, no dividend entered: the 500 reinvested counts as dividend income');
  const A2 = base(); A2.dividends = [{ id: 'dv1', d: '2024-12-20', amount: 500 }]; _pv3Rebuild(A2); const s2 = _portV3CashflowsAndStats(A2);
  ok(s2.cfs.length === 1 && s2.totalDivs === 500 && s2.dripIncome === 0, 'DRIP + its dividend entered: no cash flow either side, income counted once (500)');
  const A3 = base(); A3.dividends = [{ id: 'dv2', d: '2024-12-20', amount: 600 }]; _pv3Rebuild(A3); const s3 = _portV3CashflowsAndStats(A3);
  ok(s3.cfs.some(f => f.v === 100) && s3.totalDivs === 600, 'partly reinvested dividend: only the 100 paid out is a cash inflow; income 600');
  ok(_pv3TotalBought(A1) === 10000, 'Total Return base = own cash (10,000), DRIP excluded');
  const tr = (0 + s1.totalDivs) / _pv3TotalBought(A1);   // price flat: P&L 0
  ok(near(tr, 0.05), 'Total Return % = 500 / 10,000 = 5% (was 0% without a dividend entry, 4.8% with)');
  const xi = _xirr([...s1.cfs, { t: new Date('2026-01-01').getTime(), v: 10500 }]);
  ok(xi != null && xi > 0.02 && xi < 0.03, 'XIRR sees the reinvested dividend as return: 10,000 → 10,500 over 2 years ≈ 2.5%/yr (got ' + (xi * 100).toFixed(2) + '%)');
}

// Fund trades act as NAV updates (owner request 2026-12-01): a fund buy/sell price dated after
// the current NAV becomes the NAV; an older trade never replaces a newer NAV; gold is excluded.
{ const F = { type: 'manual', unit: 'unit', ccy: 'SAR', navPrice: 10, navDate: '2026-05-01', history: [
    { id: 'f1', ts: 1, d: '2026-01-10', t: 'buy', u: 100, price: 9.5 },
    { id: 'f2', ts: 2, d: '2026-05-01', t: 'nav', nav: true, price: 10 },
    { id: 'f3', ts: 3, d: '2026-06-15', t: 'buy', u: 50, price: 10.8 } ] };
  _pv3Rebuild(F); ok(_pv3FundNavFromTrades(F) && F.navPrice === 10.8 && F.navDate === '2026-06-15', 'fund: newer buy price becomes the NAV (10 → 10.8 on 2026-06-15)');
  F.history.push({ id: 'f4', ts: 4, d: '2026-03-01', t: 'buy', u: 10, price: 9.9 }); _pv3Rebuild(F);
  ok(!_pv3FundNavFromTrades(F) && F.navPrice === 10.8, 'fund: a backdated buy does not replace the newer NAV');
  F.history = F.history.filter(h => h.id !== 'f3'); F.navDate = '2026-06-15'; _pv3SyncNavPrice(F);
  ok(F.navPrice === 10 && F.navDate === '2026-05-01', 'fund: deleting the trade that set the NAV falls back to the newest remaining price (NAV row 10)');
  const G = { type: 'manual', unit: 'gram', ccy: 'SAR', navPrice: 300, navDate: '2026-01-01', history: [ { id: 'g1', ts: 1, d: '2026-06-01', t: 'buy', u: 10, price: 420 } ] };
  _pv3Rebuild(G); ok(!_pv3FundNavFromTrades(G) && G.navPrice === 300, 'gold: purchase price (incl. dealer premium) does NOT become the NAV');
  const L = { type: 'manual', unit: 'unit', ccy: 'SAR', navPrice: 10, navDate: '2026-01-01', history: [ { id: 'l1', ts: 1, d: '2026-06-01', t: 'buy', u: 10, price: 12, legacy: true } ] };
  _pv3Rebuild(L); ok(!_pv3FundNavFromTrades(L), 'fund: legacy-migrated rows are not treated as NAV observations');
  const S = { type: 'manual', unit: 'unit', ccy: 'SAR', navPrice: 10, navDate: '2026-06-01', history: [
    { id: 's1', ts: 5, d: '2026-06-01', t: 'nav', nav: true, price: 10 }, { id: 's2', ts: 9, d: '2026-06-01', t: 'buy', u: 5, price: 10.2 } ] };
  _pv3SyncNavPrice(S); ok(S.navPrice === 10.2, 'fund: same-day NAV row and buy → the most recently entered price wins');
}

// ── B3 (review #2, 2026-12-05): automatic dividends vs the Drive merge ──
{ const mkA = (divs, extraRows) => ({ type: 'tasi', ccy: 'SAR', ticker: '2222.SR', history: [{ id: 'b1', ts: 1, d: '2025-01-05', t: 'buy', u: 100, price: 28 }, ...(extraRows || [])], dividends: divs });
  const autoD = (ex, amt, sh, extra) => ({ id: 'ad' + ex.replace(/-/g, ''), ts: 9000, d: ex, amount: amt, perUnit: +(amt / sh).toFixed(4), auto: true, note: 'Auto · server dividend data (' + sh + ' sh × ' + (amt / sh).toFixed(4) + ')', ...(extra || {}) });
  const phoneA = { schema: 3, savedAt: 9000, assets: { A: mkA([autoD('2026-11-17', 33.93, 100)]) } };
  const pcA = { schema: 3, savedAt: 8000, assets: { A: mkA([{ id: 'm1', ts: 8000, d: '2026-12-02', amount: 33.93, note: 'received' }]) } };
  const m = _portV3MergeData(clone(phoneA), clone(pcA)), ma = m.assets.A;
  ok(ma.dividends.map(d => d.id).join() === 'm1' && (ma.delDivs || []).includes('ad20261117') && _portV3CashflowsAndStats(ma).totalDivs === 33.93,
    'merge: automatic entry + hand entry 15 days after its ex-date → the hand entry wins, automatic one tombstoned (totalDivs 33.93, was 67.86)');
  const again = _portV3MergeData(clone(phoneA), clone(m)).assets.A;
  ok(again.dividends.map(d => d.id).join() === 'm1', 'merge: a device still holding the automatic entry drops it (tombstone travels with the Drive copy)');
  const win = off => { const x = mkA([autoD('2026-11-17', 33.93, 100), { id: 'h', ts: 1, d: _pv3IsoShift('2026-11-17', off), amount: 30 }]); _pv3Rebuild(x); _pv3AutoDivReconcile(x, 1); return x.dividends.some(d => d.auto); };
  ok(!win(-15) && win(-16) && !win(50) && win(51) && !win(0), 'window: hand entry from 15 days before to 50 days after the EX-date counts as the same dividend (−16 / +51 do not)');
  // amounts follow the MERGED ledger: the phone computed 100 shares, the PC has a backdated buy of 10 more before the ex-date
  const pcB = clone(pcA); pcB.assets.A.dividends = []; pcB.assets.A.history.push({ id: 'pcB', ts: 7000, d: '2025-03-01', t: 'buy', u: 10, price: 27 });
  const mb = _portV3MergeData(clone(phoneA), pcB).assets.A, ad = mb.dividends.find(d => d.id === 'ad20261117');
  ok(ad && ad.sh === 110 && ad.amount === 37.32 && /\(110 sh × 0\.3393\)/.test(ad.note), 'merge: automatic amount recomputed from the merged ledger (110 sh × 0.3393 = 37.32, was 33.93 on the stale phone)');
  const ex2 = mkA([autoD('2025-01-01', 50, 100)]); _pv3Rebuild(ex2); _pv3AutoDivReconcile(ex2, 1);
  ok(!ex2.dividends.length && !(ex2.delDivs || []).length, 'automatic entry for an ex-date before the first buy (0 shares) is removed, not tombstoned');
  const keepFar = mkA([autoD('2026-11-17', 33.93, 100), { id: 'h2', ts: 1, d: '2027-03-01', amount: 40 }]); _pv3Rebuild(keepFar);
  ok(_pv3AutoDivReconcile(keepFar, 1) === 0 && keepFar.dividends.length === 2, 'hand entry for another dividend (outside the window) leaves the automatic one alone, nothing changed');
  const est = mkA([autoD('2026-11-17', 33.93, 100, { d: '2026-12-08', ex: '2026-11-17', payEst: true, sh: 100 })]); est.history.push({ id: 'b2', ts: 2, d: '2026-11-16', t: 'buy', u: 50, price: 25 }); _pv3Rebuild(est); _pv3AutoDivReconcile(est, 1);
  ok(Math.abs(est.dividends[0].amount - 50.895) < 0.006 && est.dividends[0].sh === 150 && est.dividends[0].d === '2026-12-08' && /estimated payment date/.test(est.dividends[0].note), 'entitlement counted the day before the EX-date (150 sh), even when the entry is dated on the payment day');
}
// ── B3: asset fields merge field by field (fts edit times), cleared fields stay cleared ──
{ const mk = (savedAt, a) => ({ schema: 3, savedAt, assets: { A: { ccy: 'SAR', type: 'tasi', history: [{ id: 'r1', d: '2025-01-05', t: 'buy', u: 1, price: 1 }], ...a } } });
  const pc = mk(5000, { name: 'New name', target: 25, fts: { name: 4000, target: 4000 } });
  const ph = mk(6000, { name: 'Old name', target: 10 });   // auto-persisted later, never touched the fields
  const m1 = _portV3MergeData(clone(ph), clone(pc)).assets.A;
  ok(m1.name === 'New name' && m1.target === 25 && m1.fts.target === 4000, 'fields: the PC edit (fts) wins over the copy saved later with old values (was "Old name" / 10)');
  const pc2 = mk(7000, { name: 'New name', target: null, fts: { name: 4000, target: 6500 } });
  const M2 = _portV3MergeData(clone(ph), clone(pc2)), m2 = M2.assets.A;
  ok(m2.target === null && Object.prototype.hasOwnProperty.call(m2, 'target'), 'fields: target cleared on the PC (null + time) stays cleared after the merge (was resurrected as 10)');
  const m2b = _portV3MergeData(clone(M2), clone(mk(9000, { name: 'Old name', target: 10 }))).assets.A;
  ok(m2b.target === null && m2b.name === 'New name', 'fields: a later merge with an old copy (no times, saved later) does not bring the cleared target back');
  const both = _portV3MergeData(clone(mk(9000, { target: 11, fts: { target: 100 } })), clone(mk(1000, { target: 22, fts: { target: 200 } }))).assets.A;
  ok(both.target === 22, 'fields: both sides timed → the newer edit wins even from the copy saved earlier');
  const none = _portV3MergeData(clone(mk(9000, { target: 11 })), clone(mk(1000, { target: 22 }))).assets.A;
  ok(none.target === 11 && !none.fts, 'fields without times on either side: old rule (copy saved last), no fts added');
  const A = { type: 'tasi' }; _pv3SetField(A, 'target', ''); ok(A.target === null && A.fts.target > 0, '_pv3SetField stores a cleared field as null with its edit time');
  const c1 = mk(1, { createdAt: 1000 }), c2 = mk(2, { createdAt: 5000 });
  ok(_portV3MergeData(clone(c2), clone(c1)).assets.A.createdAt === 5000 && _portV3MergeData(clone(c1), clone(c2)).assets.A.createdAt === 5000, 'merge keeps the newer createdAt of a re-created asset (an older one would let an old tombstone delete it later)');
  ok(_pv3SyncSig(_portV3MergeData(clone(pc), clone(pc))) === _pv3SyncSig(clone(pc)), 'sync signature: merging a copy with itself = nothing to upload');
}

// ── B3 item 9 (owner 2026-12-05): automatic dividends dated on the PAYMENT day ──
{ const sec = iso => Date.parse(iso + 'T06:00:00Z') / 1000;   // Yahoo-style timestamps (seconds, market morning)
  const A0 = () => { const a = { type: 'tasi', ccy: 'SAR', ticker: '2222.SR', history: [{ id: 'b1', ts: 1, d: '2025-01-05', t: 'buy', u: 100, price: 28 }], dividends: [] }; _pv3Rebuild(a); return a; };
  const run = (assets, today, ev, pairs, since) => _pv3AutoDivPass(assets, { today, since: since || '2026-01-01', now: 5e12, events: () => ev, pairs: () => pairs || [], fx: () => 1 });
  const EV = [[sec('2026-11-17'), 0.3393]];
  // known payment date
  { const A = A0(); const r = run({ A }, '2026-12-05', EV, [[sec('2026-11-17'), sec('2026-12-02')]]); const d = A.dividends[0];
    ok(r.n === 1 && d.id === 'ad20261117' && d.d === '2026-12-02' && d.ex === '2026-11-17' && !d.payEst && d.amount === 33.93 && d.sh === 100,
      'pay date known: entry dated on the payment day 2026-12-02 (id/ex = ex-date 2026-11-17), 100 sh × 0.3393 = 33.93'); }
  // not added before its payment date
  { const A = A0(); const r = run({ A }, '2026-12-01', EV, [[sec('2026-11-17'), sec('2026-12-02')]]);
    ok(r.n === 0 && !A.dividends.length, 'not added before its payment date (today 2026-12-01, paid 2026-12-02)'); }
  // estimate from the stock's own lag (median of 14 / 16 / 30 = 16 days)
  { const A = A0(); const pairs = [[sec('2025-05-10'), sec('2025-05-24')], [sec('2025-08-10'), sec('2025-08-26')], [sec('2026-02-10'), sec('2026-03-12')]];
    run({ A }, '2026-12-05', EV, pairs); const d = A.dividends[0];
    ok(d && d.d === '2026-12-03' && d.payEst === true && /≈ estimated payment date/.test(d.note), 'no pay date: estimated from the stock\'s own median ex→pay lag (16 d → 2026-12-03), payEst + note'); }
  // default +21 days
  { const A = A0(); const r1 = run({ A }, '2026-12-07', EV, []);
    ok(r1.n === 0, 'no pay dates at all: +21 days → not added before 2026-12-08');
    run({ A }, '2026-12-08', EV, []); const d = A.dividends[0];
    ok(d && d.d === '2026-12-08' && d.payEst === true, 'no pay dates at all: dated ex-date + 21 days (2026-12-08), marked estimated');
    // later correction: the real date arrives → moved, same id, newer ts, no longer estimated
    const r2 = _pv3AutoDivPass({ A }, { today: '2026-12-09', since: '2026-01-01', now: 6e12, events: () => EV, pairs: () => [[sec('2026-11-17'), sec('2026-12-03')]], fx: () => 1 });
    ok(r2.moved === 1 && A.dividends.length === 1 && A.dividends[0].id === 'ad20261117' && A.dividends[0].d === '2026-12-03' && !A.dividends[0].payEst && A.dividends[0].ts === 6e12 && !/estimated/.test(A.dividends[0].note),
      'real payment date arrives later: entry moved to it, same id, ts updated (Drive merge carries it), no longer estimated');
    const r3 = _pv3AutoDivPass({ A }, { today: '2026-12-10', since: '2026-01-01', now: 7e12, events: () => EV, pairs: () => [[sec('2026-11-17'), sec('2026-12-03')]], fx: () => 1 });
    ok(r3.moved === 0 && r3.n === 0 && A.dividends[0].ts === 6e12, 'second pass: nothing changes (idempotent)'); }
  // existing entries recorded on the EX-date (feature live since 2026-12-03) are moved — never into the future
  { const old = () => ({ id: 'ad20261117', ts: 1, d: '2026-11-17', amount: 33.93, perUnit: 0.3393, auto: true, note: 'Auto · server dividend data (100 sh × 0.3393)' });
    const A = A0(); A.dividends = [old()]; const r = run({ A }, '2026-12-05', EV, []);
    ok(r.moved === 0 && A.dividends[0].d === '2026-11-17', 'old ex-dated entry whose estimated payment day (2026-12-08) is still ahead: left on its ex-date until then');
    run({ A }, '2026-12-08', EV, []);
    ok(A.dividends[0].d === '2026-12-08' && A.dividends[0].payEst && A.dividends[0].ex === '2026-11-17' && A.dividends[0].sh === 100, 'old ex-dated entry moved to its estimated payment day once it has passed (id kept, ex/sh filled in)');
    const B = A0(); B.dividends = [old()]; run({ B }, '2026-12-05', EV, [[sec('2026-11-17'), sec('2026-12-01')]]);
    ok(B.dividends[0].d === '2026-12-01' && !B.dividends[0].payEst, 'old ex-dated entry moved to its real payment day when known'); }
  // entitlement still by the EX-date
  { const A = A0(); A.history.push({ id: 'b2', ts: 2, d: '2026-11-17', t: 'buy', u: 50, price: 25 }, { id: 'b3', ts: 3, d: '2026-11-25', t: 'buy', u: 30, price: 25 }); _pv3Rebuild(A);
    run({ A }, '2026-12-05', EV, [[sec('2026-11-17'), sec('2026-12-02')]]);
    ok(A.dividends[0].sh === 100 && A.dividends[0].amount === 33.93, 'entitlement by ex-date: shares bought ON the ex-date or between ex-date and payment are not counted (100 sh)'); }
  // hand entry dated on the payment day (35 days after the ex-date) → no automatic one; tombstone respected
  { const A = A0(); A.dividends = [{ id: 'h', ts: 1, d: '2026-12-22', amount: 33.93 }]; run({ A }, '2026-12-30', EV, [[sec('2026-11-17'), sec('2026-12-22')]]);
    ok(A.dividends.length === 1 && A.dividends[0].id === 'h', 'hand entry dated on the payment day (+35 d after ex) = the same dividend → nothing added');
    const B = A0(); B.delDivs = ['ad20261117']; run({ B }, '2026-12-30', EV, []);
    ok(!B.dividends.length, 'deleted automatic entry stays deleted'); }
  // pay-date lookup edge cases
  ok(_pv3PayDateFor('2026-11-17', [[sec('2026-11-18'), sec('2026-12-02')]]).est === false && _pv3PayDateFor('2026-11-17', [[sec('2026-11-19'), sec('2026-12-02')]]).est === true,
    'pay-date pair matched within ±1 day of the ex-date only');
  ok(_pv3PayDateFor('2026-11-17', [[sec('2026-11-17'), sec('2026-11-10')]]).d === '2026-12-08', 'implausible pair (paid before the ex-date) ignored → +21 days');
}
// ── B3 item 3: row actions find records by id ──
{ const L = [{ id: 'b1', d: '2025-01-05' }, { id: 'pcB', d: '2025-03-01' }, { id: 'b2', d: '2025-06-01' }];
  ok(_pv3RecIdx(L, 'b2') === 2 && _pv3RecIdx(L, 'gone') === -1 && _pv3RecIdx(L, '') === -1 && _pv3RecIdx(null, 'b2') === -1, 'record lookup by id (a removed record → −1, never another row)');
  ok(_pv3RowLabel({ t: 'buy', u: 50, price: 26, d: '2025-06-01' }, {}) === 'Buy 50 units @ 26.00 on 2025-06-01' && /^NAV \/ price update 11\.20 on 2026-01-01$/.test(_pv3RowLabel({ t: 'nav', price: 11.2, d: '2026-01-01' }, {})),
    'confirm text names the record actually deleted (kind, units, price, date)'); }

// ── B3 item 5: a JSON backup import replaces the portfolio on the other devices too (tombstones) ──
{ const live = { schema: 3, savedAt: 1000, assets: { A: { type: 'tasi', ccy: 'SAR', target: 30, history: [
    { id: 'r1', d: '2025-01-05', t: 'buy', u: 100, price: 10 }, { id: 'oops', ts: 900, d: '2025-02-05', t: 'buy', u: 1000, price: 10 } ],
    dividends: [{ id: 'dx', ts: 1, d: '2025-03-01', amount: 99 }] },
    WRONG: { type: 'tasi', ccy: 'SAR', history: [{ id: 'w1', d: '2025-03-01', t: 'buy', u: 5, price: 5 }] } } };
  const backup = { schema: 3, savedAt: 500, assets: { A: { type: 'tasi', ccy: 'SAR', history: [{ id: 'r1', d: '2025-01-05', t: 'buy', u: 100, price: 10 }] } } };
  const phone = _pv3ImportReplace(clone(live), clone(backup), 2000); phone.savedAt = 2000;
  ok(phone.deletedAssets.WRONG === 2000 && phone.assets.A.delRows.includes('oops') && phone.assets.A.delDivs.includes('dx'), 'import: everything not in the file is tombstoned (asset WRONG, row oops, dividend dx)');
  const pcM = _portV3MergeData(clone(live), clone(phone));   // the PC still has the mistaken records
  ok(Object.keys(pcM.assets).join() === 'A' && pcM.assets.A.history.map(h => h.id).join() === 'r1' && pcM.assets.A.holding.qty === 100 && !(pcM.assets.A.dividends || []).length,
    'import: the other device merges the restored copy → only A with r1, qty 100 (was A,WRONG · r1,oops · qty 1100)');
  ok(pcM.assets.A.target === null, 'import: a field the file does not have (target) is cleared on the other device too');
  // a record deleted on this device that the backup still has → restored (new id; the old tombstone stays valid)
  const cur2 = clone(live); cur2.assets.A.history = cur2.assets.A.history.filter(h => h.id !== 'oops'); cur2.assets.A.delRows = ['oops'];
  const file2 = clone(live); delete file2.assets.WRONG;
  const ph2 = _pv3ImportReplace(clone(cur2), file2, 3000); ph2.savedAt = 3000;
  const back = ph2.assets.A.history.find(h => /^oops_r/.test(h.id));
  ok(back && back.u === 1000 && ph2.assets.A.delRows.includes('oops'), 'import: a record deleted here but present in the backup comes back under a new id');
  const pc2 = clone(cur2); pc2.savedAt = 2500;   // the other device also has 'oops' deleted
  const m2 = _portV3MergeData(pc2, clone(ph2)).assets.A;
  ok(m2.holding.qty === 1100 && m2.history.filter(h => h.u === 1000).length === 1, 'import: the restored record survives the merge with a device that deleted it (once, qty 1100)');
  // asset deleted earlier (tombstone on the other device) but present in the file → stays
  const pc3 = clone(live); delete pc3.assets.A; pc3.deletedAssets = { A: 1500 }; pc3.savedAt = 2600;
  ok(!!_portV3MergeData(pc3, clone(phone)).assets.A, 'import: an asset the other device had deleted before the import is kept (createdAt = import time)');
  // the file's field values win over an older edit elsewhere
  const pc4 = clone(live); pc4.assets.A.target = 40; pc4.assets.A.fts = { target: 1500 }; pc4.savedAt = 2600;
  const bk4 = clone(backup); bk4.assets.A.target = 15;
  const m4 = _portV3MergeData(pc4, (() => { const x = _pv3ImportReplace(clone(live), bk4, 2000); x.savedAt = 2000; return x; })()).assets.A;
  ok(m4.target === 15, 'import: restored field (target 15) beats an older edit on the other device (40 at an earlier time)');
  ok(_portV3MergeData(clone(phone), clone(phone)).assets.A.history.length === 1, 'import result merges with itself unchanged');
}

// ── B3 item 7: CSV import order within a date ──
{ const imp = (rows, pre) => {   // the import's ledger steps (as _portV3CommitCSVImport): seq by file direction, replay, same-day fix
    const a = { type: 'tasi', ccy: 'SAR', history: (pre || []).slice() }, seqs = _pv3CsvSeqs(rows), got = new Set();
    rows.forEach((r, k) => { const h = { id: 'c' + k, ts: 1, seq: 1000 + seqs[k], d: r.date, t: r.type, u: r.units, price: r.price }; a.history.push(h); got.add(h); });
    _pv3Rebuild(a); _pv3CsvFixSameDay(a, got); return a; };
  const one = imp([{ date: '2025-04-10', type: 'sell', units: 100, price: 12 }, { date: '2025-04-10', type: 'buy', units: 100, price: 10 }]);
  ok(one.holding.qty === 0 && _portV3CashflowsAndStats(one).realized === 200 && !one.ledgerIssues, 'CSV same-day round trip listed sell-first (one date): buy replayed first → holding 0, realized 200 (was 100 / 0)');
  const nf = imp([{ date: '2025-05-01', type: 'sell', units: 50, price: 13 }, { date: '2025-04-10', type: 'sell', units: 100, price: 12 },
                  { date: '2025-04-10', type: 'buy', units: 100, price: 10 }, { date: '2025-01-05', type: 'buy', units: 50, price: 9 }]);
  ok(_pv3CsvSeqs([{ date: '2025-05-01' }, { date: '2025-04-10' }, { date: '2025-04-10' }, { date: '2025-01-05' }]).join() === '3,2,1,0' && nf.holding.qty === 0 && !nf.ledgerIssues,
    'newest-first file: each day replayed in reverse file order (buy before the same-day sell) → holding 0, no oversell');
  const asc = imp([{ date: '2025-04-10', type: 'sell', units: 100, price: 12 }, { date: '2025-04-10', type: 'buy', units: 100, price: 11 }], [{ id: 'old', ts: 1, seq: 1, d: '2025-01-05', t: 'buy', u: 100, price: 10 }]);
  ok(asc.holding.qty === 100 && asc.holding.cost === 1100 && _portV3CashflowsAndStats(asc).realized === 200, 'same-day sell then buy that is possible (shares held before) keeps the file order (sold the old lot, re-bought at 11)');
}

// ── settings that follow you (owner 2026-12-27: every device shows the same buy / sell list) ──
{ const st = (v, ts) => ({ v, ts }), A = { strat: st('{"slots":8,"mv":1}', 100), weights: st('{"peg":30}', 1) }, M = (l, d) => _prefsMerge({ watchlist: [], alerts: {}, settings: l }, { watchlist: [], alerts: {}, settings: d }).settings, J = JSON.stringify;
  ok(J(M({}, A)) === J(A), 'new device with untouched settings: takes yours, never overwrites them'); ok(J(M(A, undefined)) === J(A), 'Drive file from before this: your settings are kept and uploaded');
  ok(M({ strat: st('{"slots":10}', 200) }, A).strat.v === '{"slots":10}' && M({ strat: st('{"slots":10}', 200) }, A).weights.v === '{"peg":30}', 'each setting on its own: the one changed last wins, the others stay'); ok(M({ weights: st('{"peg":5}', 1) }, A).weights.v === '{"peg":30}', 'both from before this existed: the Drive copy');
  ok(M({ weights: st(null, 300) }, A).weights.v === null, 'reset to default is a change too'); ok(J(M({ strat: st('not json', 900), rf: st('0.9', 900), erp: st('0.06', 900), evil: st('x', 900) }, { strat: { v: 5, ts: 1000 } })) === J({ erp: st('0.06', 900) }), 'damaged or impossible values are ignored');
  const m = _prefsMerge({ watchlist: [], alerts: {}, settings: A }, { settings: { strat: st('{"slots":5}', 50) } }); ok(_prefsSig(_prefsMerge(m, m)) === _prefsSig(m) && _prefsSig(m) !== _prefsSig({ ...m, settings: {} }), 'merge with settings is idempotent, a changed setting is noticed'); }

// ── B3 item 6: ★ watchlist / price-alert removals stick across devices ──
{ const phone = { watchlist: ['1120.SR', '2010.SR'], alerts: { '1120.SR': { target: 90, dir: 'below' }, '2222.SR': { target: 25, dir: 'below' } } };   // stale, no times (old data)
  const drive = { watchlist: ['1120.SR'], alerts: { '1120.SR': { target: 90, dir: 'below' } }, watchDel: { '2010.SR': 5000 }, alertDel: { '2222.SR': 5000 } };   // PC removed 2010 + the 2222 alert
  const m = _prefsMerge(phone, drive);
  ok(m.watchlist.join() === '1120.SR' && !m.alerts['2222.SR'] && m.watchDel['2010.SR'] === 5000, 'un-starred on the PC → removed on the phone too (was brought back by the union); removed alert stays removed');
  const m2 = _prefsMerge({ ...phone, watchAdd: { '2010.SR': 6000 }, alerts: { ...phone.alerts, '2222.SR': { target: 24, dir: 'below', ts: 6000 } } }, drive);
  ok(m2.watchlist.includes('2010.SR') && m2.alerts['2222.SR'].target === 24 && !m2.watchDel['2010.SR'] && !m2.alertDel['2222.SR'], 'starred again / alert set again AFTER the removal → kept, tombstone dropped');
  const old = _prefsMerge({ watchlist: ['4030.SR'], alerts: {} }, { watchlist: ['1120.SR'], alerts: { '1120.SR': { target: 1, dir: 'above' } } });
  ok(old.watchlist.sort().join() === '1120.SR,4030.SR' && old.alerts['1120.SR'].target === 1, 'old Drive file without times: both devices\' stars kept (union), Drive alert kept');
  const tie = _prefsMerge({ watchlist: [], alerts: { X: { target: 5, dir: 'below' } } }, { watchlist: [], alerts: { X: { target: 6, dir: 'below' } } });
  const newer = _prefsMerge({ watchlist: [], alerts: { X: { target: 5, dir: 'below', ts: 9 } } }, { watchlist: [], alerts: { X: { target: 6, dir: 'below', ts: 3 } } });
  ok(tie.alerts.X.target === 6 && newer.alerts.X.target === 5, 'same alert on both: newer setting (ts) wins; without times the Drive copy (old rule)');
  ok(_prefsSig(_prefsMerge(m, m)) === _prefsSig(m) && _prefsSig(_prefsMerge(m, {})) === _prefsSig(m), 'prefs merge is idempotent (nothing to upload twice)');
  const file = JSON.parse(JSON.stringify({ savedAt: 1, watchlist: m2.watchlist, alerts: m2.alerts, watchAdd: m2.watchAdd, watchDel: m2.watchDel, alertDel: m2.alertDel }));
  ok(Array.isArray(file.watchlist) && Object.values(file.alerts).every(a => a.target > 0 && (a.dir === 'below' || a.dir === 'above')), 'file stays readable by old clients (watchlist array, alerts {target, dir} + extra ts)');
}
// Per-holding CAGR (owner 2026-12-06): Total = money-weighted incl. dividends; Price = the SAME flows without dividends
{
  const iso = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  global._portV3Price = a => a && a.__px ? { sarPrice: a.__px } : null;
  const mk = (rows, divs, px, ccy) => { const a = { type: 'tasi', ccy: ccy || 'SAR', __px: px, history: rows, dividends: divs || [] }; _pv3Rebuild(a); return a; };
  const close = (x, y, e) => x != null && y != null && Math.abs(x - y) < (e || 1e-6);
  const P = a => _portV3AssetCAGR(a), T = a => _portV3AssetXIRR(a, _pv3AssetMV(a));
  // 1) no dividends → price CAGR = total CAGR exactly (two lots: money-weighted)
  const n0 = mk([{ id: 'b', d: iso(730), t: 'buy', u: 100, price: 10 }, { id: 'b2', d: iso(400), t: 'buy', u: 50, price: 14 }], [], 13);
  ok(P(n0) != null && close(P(n0), T(n0), 1e-9), 'CAGR: no dividends → Price CAGR = Total CAGR (' + (P(n0) * 100).toFixed(2) + '%)');
  // 2) one lot, flat price, 10% of cost paid as dividends at the very end ≈ total 1.1 over the period, price 0
  const d1 = mk([{ id: 'b', d: iso(730), t: 'buy', u: 100, price: 10 }], [{ id: 'v', d: iso(0), amount: 100 }], 10);
  const yrs1 = 730 / 365.25;
  ok(close(P(d1), 0, 1e-6) && close(T(d1), Math.pow(1.1, 1 / yrs1) - 1, 2e-3), 'CAGR: flat price + dividends → Price 0, Total ' + (T(d1) * 100).toFixed(2) + '%/yr');
  // 3) the owner's case: small first buy, most money added much later → the late money only counts from its date
  const late = mk([{ id: 'b', d: iso(940), t: 'buy', u: 1, price: 1000 }, { id: 'b2', d: iso(270), t: 'buy', u: 22, price: 1000 }],
    [{ id: 'v1', d: iso(180), amount: 1500 }, { id: 'v2', d: iso(90), amount: 1500 }], 1000);
  ok(P(late) != null && Math.abs(P(late)) < 1e-6 && T(late) > 0.15, 'CAGR: late lots — Price 0, Total ' + (T(late) * 100).toFixed(1) + '%/yr (the old since-first-buy formula read ~5%)');
  // 4) DRIP: dividend 50 reinvested into 5 units @ 10, flat price → Price 0 (the units were "bought"), Total > 0
  const d2 = mk([{ id: 'b', d: iso(730), t: 'buy', u: 100, price: 10 }, { id: 'r', d: iso(360), t: 'reinvest', u: 5, price: 10, reinvestAmt: 50 }], [{ id: 'v', d: iso(365), amount: 50 }], 10);
  ok(close(P(d2), 0, 1e-6) && T(d2) > 0.02, 'CAGR: DRIP — Price 0, Total ' + (T(d2) * 100).toFixed(2) + '%/yr');
  const d2b = mk([{ id: 'b', d: iso(730), t: 'buy', u: 100, price: 10 }, { id: 'r', d: iso(360), t: 'reinvest', u: 5, price: 10, reinvestAmt: 50 }], [], 10);
  ok(close(P(d2b), 0, 1e-6) && close(T(d2b), T(d2), 1e-9), 'CAGR: DRIP without a dividend entry → same Price 0 / same Total');
  // 5) fees count in both (the gap stays the dividends): flat price, fee 20 → both slightly negative and equal
  const f = mk([{ id: 'b', d: iso(500), t: 'buy', u: 100, price: 10, fee: 20 }], [], 10);
  ok(P(f) < 0 && close(P(f), T(f), 1e-9), 'CAGR: fees count in both views (' + (P(f) * 100).toFixed(2) + '%)');
  // 6) partial sale at a gain: realized proceeds counted on their date in both views; dividends still the only gap
  const s = mk([{ id: 'b', d: iso(730), t: 'buy', u: 100, price: 10 }, { id: 's', d: iso(365), t: 'sell', u: 50, price: 12 }], [{ id: 'v', d: iso(500), amount: 60 }], 12);
  ok(P(s) > 0.08 && T(s) > P(s), 'CAGR: partial sale — Price ' + (P(s) * 100).toFixed(1) + '%, Total ' + (T(s) * 100).toFixed(1) + '%');
  // 7) under 3 months or nothing held → null in both
  const s1 = mk([{ id: 'b', d: iso(40), t: 'buy', u: 10, price: 10 }], [{ id: 'v', d: iso(10), amount: 5 }], 10);
  ok(P(s1) === null && T(s1) === null, 'CAGR: null under 3 months');
  delete global._portV3Price;
}

// PLACES (owner 2026-12-27: "physical gold and digital gold from the bank with different averages … the profit might not be accurate; the same for an ETF")
{
  const near = (a, b, e = 0.02) => Math.abs(a - b) <= e, mk = (h, x) => ({ type: 'manual', ccy: 'SAR', unit: 'gram', history: h.map((r, i) => ({ id: 'p' + i, seq: i, ...r })), ...x });
  const rows = at => [{ d: '2025-01-05', t: 'buy', u: 100, price: 300, ...(at ? { at: 'Bank' } : {}) }, { d: '2025-02-05', t: 'buy', u: 50, price: 420, ...(at ? { at: 'Home' } : {}) }, { d: '2025-06-05', t: 'sell', u: 40, price: 400, ...(at ? { at: 'Home' } : {}) }];
  const pooled = mk(rows(false)), split = mk(rows(true)); _pv3Rebuild(pooled); _pv3Rebuild(split); const sp = _portV3CashflowsAndStats(pooled), ss = _portV3CashflowsAndStats(split);
  ok(near(sp.realized, 40 * (400 - 340), 0.5), 'one average for all: sale of home gold booked +2,400 (' + sp.realized.toFixed(0) + ')');
  ok(near(ss.realized, 40 * (400 - 420)), 'own average: the same sale is a loss of 800 (' + ss.realized.toFixed(0) + ')');
  const open = (a, px) => a.holding.qty * px - a.holding.cost;
  ok(near(sp.realized + open(pooled, 450), ss.realized + open(split, 450)) && pooled.holding.qty === split.holding.qty, 'total profit (booked + open) and units are the same either way');
  const PL = _pv3Places(split); ok(PL.map(p => p.k + p.q + '@' + p.avg.toFixed(0)).join() === 'Bank100@300,Home10@420', 'per place: units and average ' + JSON.stringify(PL.map(p => [p.k, p.q, +p.avg.toFixed(2), +p.g.toFixed(0)])));
  ok(near(PL.reduce((s, p) => s + p.g, 0), ss.realized), 'booked profit per place adds up to the total');
  ok(!/_pools/.test(JSON.stringify(split)) && !split.placeIssues, 'helper data is not stored');
  global._portV3Price = () => ({ sarPrice: 450 }); const lots = _portV3TaxLots(split); delete global._portV3Price; ok(lots.closed.length === 1 && lots.closed[0].costPU === 420, 'tax lots: the sale takes the lot of its own place');
  // more than the place holds: never loses units, says so
  const over = mk([...rows(true).slice(0, 2), { d: '2025-06-05', t: 'sell', u: 60, price: 400, at: 'Home' }]); _pv3Rebuild(over);
  ok(over.holding.qty === 90 && !over.ledgerIssues && over.placeIssues.length === 1 && over.placeIssues[0].u === 10 && near(over.holding.cost, 90 * 300), 'sale larger than the place: 10 units reported, taken from the rest, total right');
  // half-labelled: a sale without a place uses entries without a place first
  const half = mk([{ d: '2025-01-05', t: 'buy', u: 10, price: 100 }, { d: '2025-01-06', t: 'buy', u: 10, price: 200, at: 'Bank' }, { d: '2025-02-01', t: 'sell', u: 5, price: 150 }, { d: '2025-03-01', t: 'sell', u: 10, price: 150 }]); _pv3Rebuild(half);
  ok(half.holding.qty === 5 && near(half.holding.cost, 1000), 'entries without a place: used first, then the others (' + half.holding.qty + ' / ' + half.holding.cost + ')');
  // random ledgers: without places the replay is digit for digit what it was; with places units, total profit and cash flows agree
  const old = a => { const hist = a.history.map((h, i) => ({ h, i })).sort(_pv3RowOrder).map(o => o.h); let q = 0, c = 0; const o = []; for (const h of hist) { if (h.t === 'buy') { q += h.u; c += h.u * h.price; } else { let su = h.u; if (su > q + 1e-6) su = q; const avg = q > 0 ? c / q : 0; c -= avg * su; q -= su; if (q < 1e-9) { q = 0; c = 0; } } o.push([+q.toFixed(6), +Math.max(0, c).toFixed(2)]); } return JSON.stringify(o); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let same = 0, cons = 0, sumOk = 0; const N = 400;
  for (let k = 0; k < N; k++) { let held = 0; const h = []; for (let i = 0; i < 14; i++) { const sell = held > 1 && rnd() < 0.4, u = +(sell ? held * rnd() : 1 + 50 * rnd()).toFixed(4); held += sell ? -u : u; h.push({ d: '2025-' + String(1 + Math.floor(i / 2)).padStart(2, '0') + '-0' + (1 + i % 9), t: sell ? 'sell' : 'buy', u, price: +(100 + 200 * rnd()).toFixed(2) }); }
    const A = mk(h), B = mk(h.map(r => ({ ...r, at: ['Bank', 'Home', undefined][Math.floor(rnd() * 3)] }))); const o = old(A); _pv3Rebuild(A); _pv3Rebuild(B); if (JSON.stringify(A.history.map(r => [r.qty, r.cost])) === o) same++;
    const sa = _portV3CashflowsAndStats(A), sb = _portV3CashflowsAndStats(B); if (near(A.holding.qty, B.holding.qty, 1e-5) && near(sa.realized + open(A, 250), sb.realized + open(B, 250), 0.3)) cons++; const pools = [...B._pools.values()]; if (near(pools.reduce((s, x) => s + x.q, 0), B.holding.qty, 1e-4) && near(pools.reduce((s, x) => s + x.c, 0), B.holding.cost, 0.05) && pools.every(x => x.q >= 0 && x.c >= -1e-6)) sumOk++; }
  ok(same === N, `${N} random ledgers without places: identical to the old calculation (${same})`); ok(cons === N, `with places: same units and same total profit (${cons})`); ok(sumOk === N, `the places add up to the holding (${sumOk})`);
  // two devices: a place set on one survives the merge; the newer edit wins
  const D = at => ({ schema: 3, savedAt: at ? 2 : 1, fx: { USDSAR: 3.75 }, assets: { G: mk(rows(false).map(r => ({ ...r, ts: 1 }))) } }), L1 = D(0), R1 = D(1); R1.assets.G.history[1].at = 'Home'; R1.assets.G.history[1].ts = 5; const M = _portV3MergeData(clone(L1), clone(R1)); ok(M.assets.G.history.find(h => h.id === 'p1').at === 'Home', 'merge keeps the place'); ok(_pv3SyncSig(M) === _pv3SyncSig(clone(R1)), 'nothing left to upload after the merge');
  // USD fund in two apps; bonus shares shared out over the places
  const I = { type: 'yahoo', ccy: 'USD', ticker: 'X', history: [{ id: 'a', d: '2025-01-05', t: 'buy', u: 10, price: 40, at: 'App 1' }, { id: 'b', d: '2025-01-06', t: 'buy', u: 30, price: 60, at: 'App 2' }, { id: 'c', d: '2025-03-06', t: 'sell', u: 10, price: 50, at: 'App 1' }] }; _pv3Rebuild(I); ok(near(_portV3CashflowsAndStats(I).realized, 375), 'fund in two apps: +100 USD = +375 SAR (one common average would say −50 USD)');
  ok(JSON.stringify(_pv3ShareOut(I, '2025-02-01', 9)) === '[["App 2",7],["App 1",2]]', 'free shares are shared out by what each place held'); ok(JSON.stringify(_pv3ShareOut(pooled, '2025-02-01', 9)) === '[["",9]]', 'no places: one entry as before');
  ok(_pv3PlaceName('  My   bank ') === 'My bank' && _pv3PlaceName('x'.repeat(40)).length === 24, 'place names are tidied');
}

// SPLIT (owner 2026-12-27: "if I added one app average you should calculate the other from the overall average")
{
  const near = (a, b, e = 0.02) => Math.abs(a - b) <= e, J = JSON.stringify, H = () => [{ id: 'a', seq: 1, d: '2025-01-05', t: 'buy', u: 10, price: 40 }, { id: 'b', seq: 2, d: '2025-02-05', t: 'buy', u: 30, price: 60 }], mk = (h, S) => ({ type: 'yahoo', ccy: 'USD', ticker: 'X', history: h.map(x => ({ ...x })), ...(S ? { placeSplit: S } : {}) });
  const S1 = { d: '2025-03-01', seq: 100, parts: [{ at: 'App 1', u: 15, avg: 45 }], rest: 'App 2' }, pl = a => _pv3Places(a).map(p => [p.k, +p.q.toFixed(4), +p.avg.toFixed(4), +p.g.toFixed(2)]);
  const A = mk(H(), [S1]), A0 = mk(H()); _pv3Rebuild(A); _pv3Rebuild(A0);
  ok(J(pl(A)) === J([['App 1', 15, 45, 0], ['App 2', 25, 61, 0]]), 'one app typed (15 at 45 of 40 at 55) → the other calculated: 25 at 61 ' + J(pl(A)));
  ok(J(A.holding) === J(A0.holding) && J(A.history) === J(A0.history), 'entries, units and cost of the holding are untouched');
  // sale later from the calculated place; purchase later goes to its own place
  const later = [...H(), { id: 'c', seq: 200, d: '2025-03-01', t: 'sell', u: 5, price: 70, at: 'App 2' }, { id: 'd', seq: 300, d: '2025-04-01', t: 'buy', u: 5, price: 50, at: 'App 1' }, { id: 'e', seq: 400, d: '2025-05-01', t: 'sell', u: 20, price: 50, at: 'App 1' }], B = mk(later, [S1]); _pv3Rebuild(B); const sb = _portV3CashflowsAndStats(B);
  ok(near(sb.realized, (5 * (70 - 61) + 20 * (50 - 46.25)) * 3.75), 'later sales use each place\u2019s own average (' + sb.realized.toFixed(2) + ' SAR)'); ok(J(pl(B).map(x => x.slice(0, 3))) === J([['App 1', 0, 0], ['App 2', 20, 61]]) && !B.placeIssues, 'App 1 sold out, App 2 20 left at 61');
  // a sale before the split keeps its booked profit (common average) and the rest absorbs it
  const pre = [...H(), { id: 'p', seq: 3, d: '2025-02-10', t: 'sell', u: 8, price: 70 }], C0 = mk(pre), C = mk(pre, [S1]); _pv3Rebuild(C0); _pv3Rebuild(C); ok(near(_portV3CashflowsAndStats(C0).realized, _portV3CashflowsAndStats(C).realized) && J(pl(C).filter(x => x[0]).map(x => x.slice(0, 3))) === J([['App 1', 15, 45], ['App 2', 17, +((32 * 55 - 675) / 17).toFixed(4)]]), 'sale before the split: booked profit unchanged, rest = total − App 1');
  const fg = mk([...H(), { id: 'n', seq: 900, d: '2025-01-20', t: 'buy', u: 4, price: 50 }], [S1]); _pv3Rebuild(fg); ok(pl(fg)[1][1] === 29 && pl(fg)[0][2] === 45, 'a forgotten older purchase added later goes to the calculated place');
  // second split after more trades keeps what was booked in between
  const D1 = mk(later, [S1]); _pv3Rebuild(D1); const r1 = _portV3CashflowsAndStats(D1).realized, D2 = mk(later, [S1, { d: '2025-06-01', seq: 500, parts: [{ at: 'App 2', u: 12, avg: 60 }], rest: 'App 1' }]); _pv3Rebuild(D2); ok(near(_portV3CashflowsAndStats(D2).realized, r1) && J(pl(D2).map(x => x.slice(0, 3))) === J([['App 2', 12, 60], ['App 1', 8, 62.5]]), 'a second split later: earlier booked profits stay ' + J(pl(D2)));
  // numbers that cannot be
  ok(_pv3SplitRest(40, 2200, [{ u: 41, avg: 50 }]).why === 'units' && _pv3SplitRest(40, 2200, [{ u: 30, avg: 200 }]).why === 'cost' && _pv3SplitRest(40, 2200, [{ u: 40, avg: 50 }]).why === 'cost' && _pv3SplitRest(40, 2200, [{ u: 40, avg: 55 }]).ok, 'impossible numbers are refused');
  const bad = mk([H()[0]], [S1]); _pv3Rebuild(bad); ok(bad.holding.qty === 10 && near(bad.holding.cost, 400) && bad.placeIssues[0].split && near([...bad._pools.values()].reduce((s, x) => s + x.c, 0), 400), 'an entry deleted later so the split no longer fits: said so, total right');
  const gone = mk([...H(), { id: 'z', seq: 4, d: '2025-02-20', t: 'sell', u: 40, price: 60 }], [S1]); _pv3Rebuild(gone); ok(gone.holding.qty === 0 && !gone.placeIssues, 'everything sold before: nothing to deal out'); for (const x of [null, 'x', [null], [{}], [{ d: '2025-03-01', parts: [], rest: 'q' }], [{ d: '2025-03-01', parts: [{ at: 'p', u: -1, avg: 3 }], rest: 'q' }]]) { const w = mk(H(), x); _pv3Rebuild(w); if (J(w.holding) !== J(A0.holding) || _pv3HasPlaces(w)) ok(false, 'damaged split ignored ' + J(x)); }
  // three places, bonus shares, tax lots
  const T3 = mk(H(), [{ d: '2025-03-01', seq: 1, parts: [{ at: 'x', u: 10, avg: 50 }, { at: 'y', u: 10, avg: 52 }], rest: 'z' }]); _pv3Rebuild(T3); ok(J(pl(T3).map(x => x.slice(0, 3))) === J([['x', 10, 50], ['y', 10, 52], ['z', 20, 59]]), 'three places'); ok(J(_pv3ShareOut(A, '2025-04-01', 8)) === '[["App 2",5],["App 1",3]]' && J(_pv3ShareOut(A, '2025-02-10', 8)) === '[["",8]]', 'free shares: by place after the split, one entry before it');
  global._portV3Price = () => ({ sarPrice: 200, usdPrice: 53 }); const LT = _portV3TaxLots(B); delete global._portV3Price; ok(near(LT.open.reduce((s, x) => s + x.qty, 0), 20) && near(LT.closed.reduce((s, x) => s + x.qty, 0), 25), 'tax lots add up');
  // random: units, cost path before the split and total profit never change; pools add up; merge keeps the newer split
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let good = 0; const N = 400, open = (a, px) => a.holding.qty * px - a.holding.cost;
  for (let k = 0; k < N; k++) { let held = 0, cost = 0; const h = [], S = []; for (let i = 0; i < 16; i++) { const sell = held > 1 && rnd() < 0.4, u = +(sell ? held * rnd() * 0.9 : 1 + 50 * rnd()).toFixed(4), price = +(100 + 200 * rnd()).toFixed(2); if (sell) cost -= cost / held * u; else cost += u * price; held += sell ? -u : u; const d = '2025-' + String(1 + Math.floor(i / 2)).padStart(2, '0') + '-0' + (1 + i % 9); h.push({ id: 'r' + i, seq: i * 10, d, t: sell ? 'sell' : 'buy', u, price, ...(S.length ? { at: rnd() < 0.5 ? 'P' : 'Q' } : {}) }); if (rnd() < 0.15 && held > 2) S.push({ d, seq: i * 10 + 5, parts: [{ at: 'P', u: +(held * (0.1 + 0.7 * rnd())).toFixed(3), avg: +(cost / held * (0.9 + 0.15 * rnd())).toFixed(2) }], rest: 'Q' }); }
    const X = mk(h.map(({ at, ...o }) => o)), Y = mk(h, S); _pv3Rebuild(X); _pv3Rebuild(Y); const sx = _portV3CashflowsAndStats(X), sy = _portV3CashflowsAndStats(Y), P = Y._pools ? [...Y._pools.values()] : null; if (near(X.holding.qty, Y.holding.qty, 1e-5) && near(sx.realized / 3.75 + open(X, 250), sy.realized / 3.75 + open(Y, 250), 0.3) && (!P || (near(P.reduce((s, x) => s + x.q, 0), Y.holding.qty, 1e-4) && near(P.reduce((s, x) => s + x.c, 0), Y.holding.cost, 0.05) && P.every(x => x.q >= -1e-9 && x.c >= -0.03)))) good++; }
  ok(good === N, `${N} random ledgers with splits: same units and total profit, places add up (${good})`);
  const pf = (S, t) => ({ schema: 3, savedAt: t, fx: { USDSAR: 3.75 }, assets: { F: { ...mk(H().map(x => ({ ...x, ts: 1 })), S), fts: S ? { placeSplit: t } : {} } } }), M = _portV3MergeData(pf([S1], 5), pf(null, 9)); ok(J(M.assets.F.placeSplit) === J([S1]) && pl(M.assets.F)[1][2] === 61, 'two devices: the split survives a merge with a copy that does not have it');
  const back = clone(M); _pv3NormalizeAll(back); ok(J(pl(back.assets.F)) === J(pl(M.assets.F)), 'the same after saving and loading');
}

// CORRECTION (owner 2026-12-27: "the freedom of editing [the second place] if I need it so it will impact the overall average")
{
  const near = (a, b, e = 0.02) => Math.abs(a - b) <= e, J = JSON.stringify, H = () => [{ id: 'a', seq: 1, d: '2025-01-05', t: 'buy', u: 10, price: 40 }, { id: 'b', seq: 2, d: '2025-02-05', t: 'buy', u: 30, price: 60 }], mk = (h, S) => ({ type: 'yahoo', ccy: 'USD', ticker: 'X', history: h.map(x => ({ ...x })), ...(S ? { placeSplit: S } : {}) }), pl = a => _pv3Places(a).map(p => [p.k, +p.q.toFixed(4), +p.avg.toFixed(4)]);
  // entries: 40 at 55 (2,200). Apps: 15 at 45 and 27 at 62 → total 42 at 55.93 (2,349)
  const S = { d: '2025-03-01', seq: 101, parts: [{ at: 'App 1', u: 15, avg: 45 }], rest: 'App 2', adj: 'k' }, K = { id: 'k', seq: 100, d: '2025-03-01', t: 'adj', u: 2, c: 149, price: 70 }, A = mk([...H(), K], [S]); _pv3Rebuild(A); const s = _portV3CashflowsAndStats(A);
  ok(A.holding.qty === 42 && near(A.holding.cost, 2349) && near(A.holding.avg, 55.9286, 1e-4), 'second place typed: the total follows (42 at 55.93)'); ok(J(pl(A)) === J([['App 1', 15, 45], ['App 2', 27, 62]]), 'both places show exactly what was typed ' + J(pl(A)));
  ok(s.realized === 0 && near(_pv3TotalBought(A), 2349 * 3.75) && near(s.cfs.reduce((t, c) => t + c.v, 0), -2349 * 3.75), 'not a trade: no booked profit; its cost counts as money put in');
  const dn = mk([...H(), { ...K, u: -3, c: -165 }]); _pv3Rebuild(dn); const sd = _portV3CashflowsAndStats(dn); ok(dn.holding.qty === 37 && sd.realized === 0 && near(dn.holding.cost, 2035), 'fewer units than entered: no sale is invented'); const cost = mk([...H(), { ...K, u: 0, c: 40 }]); _pv3Rebuild(cost); ok(cost.holding.qty === 40 && near(cost.holding.avg, 56), 'only the average differs: 40 at 56');
  // later sales, tax lots, removing the correction
  const L = mk([...H(), K, { id: 's', seq: 200, d: '2025-04-01', t: 'sell', u: 7, price: 70, at: 'App 2' }], [S]); _pv3Rebuild(L); ok(near(_portV3CashflowsAndStats(L).realized, 7 * 8 * 3.75) && J(pl(L)) === J([['App 1', 15, 45], ['App 2', 20, 62]]), 'a later sale uses the typed average (62)');
  global._portV3Price = () => ({ sarPrice: 262.5, usdPrice: 70 }); for (const [x, m] of [[A, 'more'], [dn, 'fewer'], [cost, 'average only']]) { const T = _portV3TaxLots(x); ok(near(T.open.reduce((t, l) => t + l.qty, 0), x.holding.qty, 1e-6) && near(T.open.reduce((t, l) => t + l.qty * l.price, 0), x.holding.cost) && !T.closed.length, 'tax lots follow the correction: ' + m); } delete global._portV3Price;
  const un = mk(H()); _pv3Rebuild(un); A.history = A.history.filter(h => h.id !== 'k'); _pv3Rebuild(A); ok(J(A.holding) === J(un.holding) && pl(A)[1][2] === 61, 'correction deleted: old total, second place calculated again (61)');
  // return figures: corrected units are no performance, in the monthly series and in the daily comparison with the rule
  const day = ['2025-03-01', '2025-03-02', '2025-03-03'], o = { px: () => 70, divs: () => [] }; let have = false; try { grab('_pv3StockTWR'); have = true; } catch (e) {}
  if (have) { const f = new Function('_portV3SharesAt', grab('_portV3SharesAt').replace(/^function \w+/, 'return function') )(), T = new Function('_portV3SharesAt', grab('_pv3StockTWR') + ';return _pv3StockTWR;')(f); for (const u of [5, -5]) { const X = mk([...H(), { ...K, d: '2025-03-02', u, c: 0 }]); _pv3Rebuild(X); ok(near(T([['x', X]], day, o).ret, 0, 1e-9), `daily return stays 0 % when ${u > 0 ? 'units are added' : 'units are removed'} by a correction`); } }
  { const now = new Date(), ym = k => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 10)); return d.toISOString().slice(0, 10); }; const Y = mk([{ id: 'a', seq: 1, d: ym(3), t: 'buy', u: 40, price: 70 }, { ...K, d: ym(1), u: 4, c: 100 }]); _pv3Rebuild(Y); const keep = [global.portfolioV3, global._portV3ComputeRows]; global.portfolioV3 = { schema: 3, fx: { USDSAR: 3.75 }, assets: { Y } }; global._portV3ComputeRows = () => ({ totalMV: 44 * 70 * 3.75 }); const TS = _portV3TimeSeries(), i = TS.months.indexOf(ym(1).slice(0, 7)); ok(TS.flows[i] === Math.round(4 * 70 * 3.75) && TS.mv[i] - TS.mv[i - 1] === TS.flows[i], 'monthly series: value of the corrected units is a flow, not a gain'); [global.portfolioV3, global._portV3ComputeRows] = keep; }
  // money adds up for random ledgers with trades, splits and corrections
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let good = 0; const N = 400;
  for (let k = 0; k < N; k++) { const h = [], SP = []; let paid = 0, got = 0; const probe = () => { const x = mk(h, SP.length ? SP : null); if (h.length) _pv3Rebuild(x); return x.holding || { qty: 0, cost: 0 }; };
    for (let i = 0; i < 14; i++) { const d = '2025-' + String(1 + Math.floor(i / 2)).padStart(2, '0') + '-0' + (1 + (i % 2) * 7), held = probe().qty, z = rnd(), price = +(100 + 200 * rnd()).toFixed(2), at = SP.length ? { at: rnd() < 0.5 ? 'P' : 'Q' } : {}; if (z < 0.3 && held > 1) { const u = +(held * rnd() * 0.8).toFixed(4); got += u * price; h.push({ id: 'r' + i, seq: i * 10, d, t: 'sell', u, price, ...at }); } else if (z < 0.45 && held > 2) { const H0 = probe(), p = { at: 'P', u: +(held * (0.2 + 0.7 * rnd())).toFixed(4), avg: +(90 + 220 * rnd()).toFixed(2) }, q = { u: +(held * (0.1 + 0.8 * rnd())).toFixed(4), avg: +(90 + 220 * rnd()).toFixed(2) }, u = +(p.u + q.u - H0.qty).toFixed(6), c = +(p.u * p.avg + q.u * q.avg - H0.cost).toFixed(4); h.push({ id: 'k' + i, seq: i * 10, d, t: 'adj', u, c, price }); SP.push({ d, seq: i * 10 + 1, parts: [p], rest: 'Q', adj: 'k' + i }); paid += c; const x = mk(h, SP); _pv3Rebuild(x); const g = pl(x); if (!near(g[0][1], p.u, 1e-3) || !near(g[0][2], p.avg) || !near(g[1][1], q.u, 1e-3) || !near(g[1][2], q.avg)) good -= 1e6; } else { const u = +(1 + 50 * rnd()).toFixed(4); paid += u * price; h.push({ id: 'r' + i, seq: i * 10, d, t: 'buy', u, price, ...at }); } }
    const X = mk(h, SP); _pv3Rebuild(X); const st = _portV3CashflowsAndStats(X); if (near(st.realized / 3.75 - X.holding.cost, got - paid, 0.4) && near(st.cfs.reduce((t, c) => t + c.v, 0) / 3.75, got - paid, 2.5) && (!X._pools || near([...X._pools.values()].reduce((t, x) => t + x.c, 0), X.holding.cost, 0.05))) good++; }
  ok(good === N, `${N} random ledgers with corrections: profit = sales − purchases − corrections, places show what was typed (${good})`);
  // two devices, saving and loading, an older copy without the correction
  const pf = (h, SP, t) => ({ schema: 3, savedAt: t, fx: { USDSAR: 3.75 }, assets: { F: { ...mk(h.map(x => ({ ...x, ts: 1 })), SP), fts: SP ? { placeSplit: t } : {} } } }), M = _portV3MergeData(pf([...H(), K], [S], 5), pf(H(), null, 9)); ok(M.assets.F.holding.qty === 42 && pl(M.assets.F)[1][2] === 62, 'two devices: correction and places survive the merge'); const bk = clone(M); _pv3NormalizeAll(bk); ok(J(bk.assets.F.holding) === J(M.assets.F.holding) && _portV3ValidateImport(bk).ok, 'the same after saving, loading and a backup import');
}

// UNDO (owner 2026-12-27: "can we have a redo if I deleted something or an asset?")
{
  const realNow = Date.now; let clock = realNow(); Date.now = () => ++clock;   // every save has its own time
  const J = JSON.stringify, row = (id, d, t, u, price, x) => ({ id, seq: +id.replace(/\D/g, ''), ts: 1, d, t, u, price, ...x });
  const PF = () => { const p = { schema: 3, savedAt: 1, fx: { USDSAR: 3.75 }, assets: { S: { name: 'Stock S', type: 'tasi', ccy: 'SAR', ticker: 'S.SR', target: 10, history: [row('s1', '2025-01-05', 'buy', 100, 20), row('s2', '2025-03-05', 'buy', 50, 30), row('s3', '2025-06-05', 'sell', 30, 35)], dividends: [{ id: 'd1', ts: 1, d: '2025-04-01', amount: 150 }, { id: 'ad20250901', ts: 1, d: '2025-09-20', ex: '2025-09-01', amount: 60, auto: true, sh: 120, perUnit: 0.5 }] },
    G: { name: 'Gold', type: 'manual', ccy: 'SAR', unit: 'gram', history: [row('g1', '2025-01-05', 'buy', 100, 300), row('g2', '2025-02-05', 'buy', 50, 420)], dividends: [] }, F: { name: 'Fund', type: 'manual', ccy: 'SAR', unit: 'unit', navPrice: 12, navDate: '2025-05-01', history: [row('f1', '2025-01-05', 'buy', 1000, 10), row('f2', '2025-05-01', 'nav', 0, 12, { u: undefined })], dividends: [] } } }; _pv3NormalizeAll(p); return p; };
  // same content, whatever the ids and time stamps are
  const same = p => _pv3Canon(Object.fromEntries(Object.entries(p.assets).map(([k, a]) => { const o = { ...a }, ix = new Map((a.history || []).map((h, i) => [h.id, i])); for (const z of ['delRows', 'delDivs', 'fts', 'createdAt', 'ledgerIssues', 'placeIssues']) delete o[z]; o.history = (a.history || []).map(h => ({ ...h, id: 0, ts: 0, seq: 0 })); o.dividends = (a.dividends || []).map(d => ({ ...d, id: 0, ts: 0, ...(d.auto ? { note: 0 } : {}) })).map(d => J(d, Object.keys(d).sort())).sort(); o.placeSplit = (a.placeSplit || []).map(s => ({ ...s, adj: s.adj == null ? null : ix.get(s.adj) })); for (const f of Object.keys(o)) if (o[f] == null || (Array.isArray(o[f]) && !o[f].length)) delete o[f]; return [k, o]; })));
  const step = (p, fn, now) => { const before = clone(p.assets); fn(p); _pv3NormalizeAll(p); const ops = _pv3UndoDiff(before, clone(p.assets)); return { ops, ..._pv3UndoLabel(ops, before, p.assets) }; };
  const back = (p, st, now) => { const before = clone(p.assets), r = _pv3UndoApply(p, st, now); _pv3NormalizeAll(p); return { ops: _pv3UndoDiff(before, clone(p.assets)), r }; };
  const rm = (p, id) => { delete p.assets[id]; (p.deletedAssets = p.deletedAssets || {})[id] = 1000; }, delRow = (p, a, id, key = 'history', dead = 'delRows') => { const A = p.assets[a]; A[key] = A[key].filter(x => x.id !== id); (A[dead] = A[dead] || []).push(id); };
  const ACT = { 'remove a holding': p => rm(p, 'S'), 'delete a purchase': p => delRow(p, 'S', 's2'), 'delete a sale': p => delRow(p, 'S', 's3'), 'delete a dividend': p => delRow(p, 'S', 'd1', 'dividends', 'delDivs'), 'delete an automatic dividend': p => delRow(p, 'S', 'ad20250901', 'dividends', 'delDivs'),
    'edit an entry': p => { Object.assign(p.assets.G.history.find(h => h.id === 'g2'), { u: 5, price: 410, ts: 9 }); }, 'add a holding': p => { p.assets.N = { name: 'New', type: 'manual', ccy: 'SAR', history: [row('n1', '2025-02-02', 'buy', 5, 5)], dividends: [] }; }, 'add a sale': p => p.assets.G.history.push(row('g9', '2025-07-07', 'sell', 20, 500)), 'wrong price of a fund': p => { const F = p.assets.F; F.navPrice = 120; F.navDate = '2025-08-01'; F.history.push(row('f9', '2025-08-01', 'nav', 0, 120)); }, 'change the target': p => _pv3SetField(p.assets.S, 'target', 25),
    'places with a correction': p => { p.assets.G.history.push({ id: 'k1', seq: 900, ts: 9, d: '2025-09-01', t: 'adj', u: 3, c: 1200, price: 500 }); _pv3SetField(p.assets.G, 'placeSplit', [{ d: '2025-09-01', seq: 901, parts: [{ at: 'Bank', u: 100, avg: 300 }], rest: 'Home', adj: 'k1' }]); }, 'everything replaced (import)': p => { rm(p, 'S'); delRow(p, 'G', 'g1'); p.assets.Z = { name: 'Z', type: 'manual', ccy: 'SAR', history: [row('z1', '2025-02-02', 'buy', 1, 1)], dividends: [] }; } };
  for (const [n, fn] of Object.entries(ACT)) { const p = PF(), a0 = same(p), st = step(p, fn), a1 = same(p), drive = clone(p), u = back(p, st, 5000), a2 = same(p), m = _portV3MergeData(clone(p), clone({ ...drive, savedAt: 9e12 })), am = same(m), re = back(p, u, 6000), a3 = same(p), u2 = back(p, re, 7000), a4 = same(p); ok(a0 !== a1 && a2 === a0 && a3 === a1 && a4 === a0 && !u.r.gone && !u.r.late, `undo / redo / undo: ${n} → “${st.label}”`); if (n !== 'wrong price of a fund') ok(am === a0, `… and it stays restored after merging the Drive copy saved before the undo: ${n}`); }
  // an older change is undone, later ones stay
  { const p = PF(), s1 = step(p, ACT['delete a purchase']), s2 = step(p, ACT['add a sale']), s3 = step(p, q => _pv3SetField(q.assets.S, 'target', 40)), r = back(p, s1, 5000).r; ok(p.assets.S.holding.qty === 120 && p.assets.G.holding.qty === 130 && p.assets.S.target === 40 && r.done === 1 && !r.late, 'an older deletion undone: later changes stay'); }
  { const p = PF(), s1 = step(p, ACT['edit an entry']); step(p, q => { Object.assign(q.assets.G.history.find(h => h.id === 'g2'), { u: 7 }); }); const c = clone(p); ok(_pv3UndoApply(c, s1, 5).late === 1, 'the same entry changed again later: noticed (the page asks first)'); rm(p, 'G'); ok(_pv3UndoApply(p, s1, 5).done === 0, 'its holding is gone: nothing done'); }
  { const p = PF(), s1 = step(p, ACT['remove a holding']); step(p, q => { q.assets.S = { name: 'Stock S again', type: 'tasi', ccy: 'SAR', history: [row('q1', '2026-01-01', 'buy', 1, 1)], dividends: [] }; }); const r = _pv3UndoApply(p, s1, 5); ok(r.gone === 1 && !r.done && p.assets.S.name === 'Stock S again', 'holding entered again meanwhile: not overwritten'); }
  // automatic dividends stay correct: undo of a purchase recalculates them, no list entry of its own; restored automatic entry keeps its ex-date
  { const p = PF(), st = step(p, ACT['delete a purchase']); ok(st.ops.every(o => o.k !== 'd'), 'automatic dividend amounts are not listed as your change'); const q = PF(), s2 = step(q, ACT['delete an automatic dividend']); back(q, s2, 5); const z = q.assets.S.dividends.find(d => d.auto); ok(z && z.id !== 'ad20250901' && _pv3AutoEx(z) === '2025-09-01', 'restored automatic dividend: new id, same ex-date'); }
  // random sequences: undoing everything, newest first, gives the first portfolio; redoing nothing is lost
  let seed = 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = L => L[Math.floor(rnd() * L.length)]; let good = 0; const N = 150;
  for (let k = 0; k < N; k++) { const p = PF(), a0 = same(p), st = [], snap = [a0]; for (let i = 0; i < 8; i++) { const ids = Object.keys(p.assets); if (!ids.length) break; const id = pick(ids), A = p.assets[id], z = rnd(); st.push(step(p, () => { if (z < 0.12) rm(p, id); else if (z < 0.4 && A.history.length) delRow(p, id, pick(A.history).id); else if (z < 0.6 && A.history.length) { const h = pick(A.history); h.price = +(rnd() * 100).toFixed(2); h.ts = 2; } else if (z < 0.85) A.history.push(row('x' + k + i, '2025-1' + Math.floor(rnd() * 3) + '-1' + Math.floor(rnd() * 9), 'buy', 1 + Math.floor(rnd() * 9), 10)); else _pv3SetField(A, 'target', Math.floor(rnd() * 50)); })); snap.push(same(p)); } let okk = true; for (let i = st.length - 1; i >= 0; i--) { const r = back(p, st[i], 10000 + i).r; _pv3UndoRemap(st.slice(0, i), r.ids); if (same(p) !== snap[i] || r.gone || r.late) okk = false; } if (okk) good++; }
  ok(good === N, `${N} random sequences undone step by step, newest first: exactly the earlier portfolios (${good})`);
  const e1 = { type: 'manual', ccy: 'SAR', history: [], delRows: ['x'], holding: { qty: 50, cost: 500, avg: 10 } }, e2 = { type: 'manual', ccy: 'SAR', history: [], holding: { qty: 50, cost: 500, avg: 10 } }; _pv3Rebuild(e1); _pv3Rebuild(e2); ok(e1.holding.qty === 0 && e1.holding.cost === 0 && e2.holding.qty === 50, 'the only entry deleted: nothing held any more; a holding without any entries ever keeps its numbers');
  Date.now = realNow;
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
