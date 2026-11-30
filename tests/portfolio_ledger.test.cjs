const fs = require('fs');
// Portfolio ledger tests — extract the REAL functions from the dashboard and run reviewer scenarios.
// Run: node tests/portfolio_ledger.test.cjs   (exit code 1 on any failure)
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf(') {', i) + 2; for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
const ro = src.slice(src.indexOf('const _pv3RowOrder'), src.indexOf('\n', src.indexOf('const _pv3RowOrder')));
const names = ['_pv3LocalISO','_pv3Rid','_pv3Hash','_pv3MigrateAsset','_pv3Rebuild','_pv3TotalBought','_pv3NormalizeAll','_portV3MergeData','_pv3EffSellPrice','_portV3CashflowsAndStats','_portV3TimeSeries','_portV3MonthlyReturns','_portV3TWR','_portV3SharesAt','_portV3BenchmarkSeries','_xirr'];
global.localStorage = { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } };
global.portfolioV3 = null;
global._pv3Fx = a => (a && a.ccy === 'USD') ? 3.75 : 1;
global._portV3ComputeRows = () => ({ totalMV: global.__live || 0 });
global.escapeHTML = s => String(s);
eval(ro + '\n' + names.map(grab).join('\n') + '\nObject.assign(global,{' + names.join(',') + ',_pv3RowOrder});');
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
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
