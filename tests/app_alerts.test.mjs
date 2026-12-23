#!/usr/bin/env node
// Installable-app alerts (app/alerts_core.mjs): re-scoring with the owner's own weights, the diff against what the
// device saw last, the rule filter (my stocks vs any stock), notification grouping. Pure — no IndexedDB / network.
// Run: node tests/app_alerts.test.mjs — also imported by tests/run_tests.mjs.
import { computeAlerts, personalise, compactSignals, notificationPlan, wanted, cleanWeights, DEFAULT_RULES, TREND_MODES, TREND_REPEAT_DAYS } from '../app/alerts_core.mjs';
import { combinedFrom, signalOf } from '../scripts/lib/signals_diff.mjs';

let passed = 0, failed = 0;
const eq = (got, want, msg) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); } };

const W0 = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 };
const mk = (gen, stocks, assets) => {
  const S = {};
  for (const [tk, s] of Object.entries(stocks)) { const c = combinedFrom(s.comp, W0); S[tk] = { n: s.n || tk, comp: s.comp, c, sig: signalOf(c), q: s.q || '2026-06-30', a: s.a || '2025-12-31', fvUp: s.fvUp ?? 10, nomu: false, ...(typeof s.ab === 'boolean' ? { ab: s.ab, tr: s.tr } : {}), ...(typeof s.ac === 'boolean' ? { ac: s.ac, ct: s.ct } : {}) }; }
  const order = Object.keys(S).sort((a, b) => (S[b].c - S[a].c) || (a < b ? -1 : 1)); order.forEach((tk, i) => { S[tk].r = i + 1; });
  return { v: 1, generated: gen, generatedISO: new Date(gen).toISOString(), weights: W0, assets: assets || { gold: { score: 40, zone: 'hold' }, btc: { score: 70, zone: 'accumulate' } }, stocks: S };
};
const comp = (f, b, p, fv, m) => ({ f, t: 50, b, p, fv, m });
const base = { 'A.SR': { comp: comp(60, 60, 60, 60, 60) }, 'B.SR': { comp: comp(80, 80, 80, 80, 80) }, 'C.SR': { comp: comp(40, 40, 40, 40, 40) } };
for (let i = 0; i < 30; i++) base[`Z${String(i).padStart(2, '0')}.SR`] = { comp: comp(50 + i % 10, 50, 50, 50, 50 + i) };

// personalise with the default weights reproduces the feed's own Combined / signal / rank
{
  const f = mk(1000, base); const p = personalise(compactSignals(f), W0);
  eq(Object.keys(f.stocks).every(tk => p.stocks[tk].c === f.stocks[tk].c && p.stocks[tk].sig === f.stocks[tk].sig && p.stocks[tk].r === f.stocks[tk].r), true, 'default weights: personalise reproduces Combined, signal and rank of the feed');
  const q = personalise(compactSignals(f), { fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 100 });
  eq(q.stocks['Z29.SR'].c, 79, 'own weights: Combined recomputed from the components (momentum only → Z29 = 79)');
  eq(cleanWeights({ fundamental: 0, peg: 0 }), null, 'all-zero weights are unusable → feed weights');
}
// first check on a device: nothing to compare → no alerts
{
  const r = computeAlerts(null, mk(1000, base), { myTickers: ['A.SR'] });
  eq([r.alerts.length, r.first], [0, true], 'first check: no alerts, snapshot stored');
}
// changes between two feeds
{
  const prev = compactSignals(mk(1000, base));
  const next = JSON.parse(JSON.stringify(base));
  next['A.SR'].q = '2026-09-30';                               // A: new statement
  next['C.SR'].comp = comp(80, 80, 80, 80, 80);                // C: SELL → STRONG BUY (not mine)
  next['A.SR'].comp = comp(70, 70, 70, 70, 70);                // A: HOLD → BUY (mine)
  next['Z05.SR'].fvUp = 45;                                    // Z05: fv crossed +30% (not mine)
  const feed = mk(2000, next, { gold: { score: 20, zone: 'avoid' }, btc: { score: 70, zone: 'accumulate' } });
  const r = computeAlerts(prev, feed, { myTickers: ['a.sr'], myAssets: { gold: true, btc: false }, rules: { assetZones: true } });   // case-insensitive list; gold held
  const kinds = r.alerts.map(a => `${a.tk}:${a.type}`);
  eq(kinds.includes('A.SR:statement') && kinds.includes('A.SR:signal'), true, 'my stock: new statement + signal change alerted');
  eq(kinds.includes('C.SR:signal'), true, 'any stock turning STRONG BUY is alerted');
  eq(kinds.includes('Z05.SR:fv'), false, 'fair-value crossing of a stock that is not mine is NOT alerted (default rules)');
  eq(kinds.includes('GOLD:zone'), true, 'gold zone change alerted when switched on (gold held)');
  eq(computeAlerts(prev, feed, { myTickers: ['A.SR'], myAssets: { gold: true, btc: true }, rules: { assets: true } }).alerts.some(a => a.type === 'zone'), false, 'gold / bitcoin zone alerts are OFF by default — also on a device that stored the old rule `assets: true`');
  eq(computeAlerts(prev, feed, { myTickers: ['A.SR'] }).alerts.some(a => a.type === 'zone'), false, 'gold zone change NOT alerted when no gold is held (prefs.myAssets missing)');
  eq(computeAlerts(prev, feed, { myTickers: ['A.SR'], myAssets: { gold: false, btc: true }, rules: { assetZones: true } }).alerts.some(a => a.type === 'zone'), false, 'gold zone change NOT alerted when only a bitcoin ETF is held');
  const feedB = mk(2000, next, { gold: { score: 40, zone: 'hold' }, btc: { score: 20, zone: 'avoid' } });
  eq(computeAlerts(prev, feedB, { myTickers: [], myAssets: { gold: false, btc: true }, rules: { assetZones: true } }).alerts.filter(a => a.type === 'zone').map(a => a.tk), ['BTC'], 'bitcoin zone change alerted when a spot-bitcoin ETF is held');
  eq(r.alerts[0].mine, true, 'own stocks come first');
  const r2 = computeAlerts(prev, feed, { myTickers: ['A.SR'], rules: { myStatements: false, anyStrongBuy: false, assetZones: false } });
  eq(r2.alerts.map(a => `${a.tk}:${a.type}`), ['A.SR:signal'], 'rules switched off are respected');
  eq(computeAlerts(r.snap, feed, { myTickers: ['A.SR'] }).alerts.length, 0, 'same feed again → no repeated alerts');
}
// gold crossing its 200-day average (owner 2026-12-23: "phone alert when gold rises back above its 200-day average? — yes")
{
  const G = (gen, g) => mk(gen, base, { gold: g, btc: null }), P0 = compactSignals(G(1000, { score: 21, zone: 'avoid', ab: false, tr: -15.6, g200: 517 })), up = G(2000, { score: 21, zone: 'avoid', ab: true, tr: 0.4, g200: 512 });
  const r = computeAlerts(P0, up, { myTickers: [] }, { nowMs: Date.parse('2027-03-01') }), a = r.alerts.filter(x => x.type === 'gold');
  eq([a.length, a[0] && a[0].dir, a[0] && a[0].msg], [1, 'up', 'Gold is back above its 200-day average (512 SAR a gram): the weaker time to buy is over. If you paid less, buy with the money you kept'], 'gold back above its average → alert, on by default');
  const n = notificationPlan(r.alerts, 'https://x/')[0]; eq([n.title, n.url], ['🥇 Gold: weaker time is over', 'https://x/TASI_Dashboard.html?source=alert#gold'], 'the notification opens the gold card');
  const down = computeAlerts(r.snap, G(3000, { ab: false, tr: -0.3, g200: 512 }), {}, { nowMs: Date.parse('2027-03-02') }).alerts; eq([down.map(x => x.dir), /a weaker time to buy starts\. Paying half is optional/.test(down[0].msg)], [['down'], true], 'and when it falls below again');
  eq(computeAlerts(P0, up, {}, { nowMs: Date.parse('2027-03-01'), log: [{ tk: 'GOLD', type: 'gold', dir: 'up', t: '2027-02-26T10:00:00Z' }] }).alerts.length, 0, 'hovering around the line: the same direction at most once a week');
  eq([computeAlerts(P0, up, { rules: { goldTrend: false } }).alerts.length, computeAlerts(compactSignals(G(1000, { score: 21, zone: 'avoid' })), up, {}).alerts.length, computeAlerts(P0, G(2000, null), {}).alerts.length], [0, 0, 0], 'switched off, first figure ever, or no gold data → no alert');
}
// weights changed on the device only: both feeds re-scored with the SAME weights → no spurious alerts
{
  const f1 = mk(1000, base), f2 = mk(2000, base);
  const r = computeAlerts(compactSignals(f1), f2, { myTickers: Object.keys(base), weights: { fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 100 }, rules: { anyTop25In: true } });
  eq(r.alerts.length, 0, 'changing my weights alone produces no alerts (same weights applied to before and after)');
}
// rank: my stock leaving the top 25
{
  const many = JSON.parse(JSON.stringify(base));
  const prev = compactSignals(mk(1000, many));
  const rA = prev.stocks['A.SR'].r;
  many['A.SR'].comp = comp(20, 20, 20, 20, 20);
  const r = computeAlerts(prev, mk(2000, many), { myTickers: ['A.SR'] });
  eq(rA <= 25 && r.alerts.some(a => a.tk === 'A.SR' && a.type === 'rank' && a.dir === 'out'), true, 'my stock leaving the top 25 is alerted (sell hint)');
}
// rule matrix + notification grouping
{
  const mine = new Set(['A.SR']);
  eq([wanted({ type: 'rank', dir: 'in', tk: 'X.SR' }, mine, DEFAULT_RULES), wanted({ type: 'rank', dir: 'in', tk: 'X.SR' }, mine, { anyTop25In: true }), wanted({ type: 'new', tk: 'A.SR' }, mine, DEFAULT_RULES)],
     [false, true, false], 'top-25 entries only when switched on; housekeeping events never');
  const a = [{ tk: 'A.SR', type: 'statement', msg: 'm1' }];
  const p1 = notificationPlan(a, 'https://x/T/');
  eq([p1.length, p1[0].url], [1, 'https://x/T/TASI_Dashboard.html?source=alert#stock=A.SR'], 'one alert → one notification opening that stock');
  const many = Array.from({ length: 7 }, (_, i) => ({ tk: `S${i}.SR`, type: 'signal', to: 'BUY', msg: `m${i}` }));
  const p2 = notificationPlan(many, 'https://x/T/');
  eq([p2.length, p2[0].title, p2[0].url.endsWith('#alerts'), /and 2 more/.test(p2[0].body)], [1, 'TASI: 7 alerts', true, true], 'many alerts → one summary notification opening the alerts list');
  eq(notificationPlan([], 'x'), [], 'nothing to show → no notification');
}
// 200-day trend: buy candidates, "wait" notes on buy news below the average, Strategy card switched off, repeats
{
  const t0 = JSON.parse(JSON.stringify(base));
  t0['B.SR'].ab = false; t0['B.SR'].tr = -2.0;                  // B: rank 1, below its average
  t0['A.SR'].ab = true; t0['A.SR'].tr = 3.0;                    // A: mine, above
  const prev = compactSignals(mk(1000, t0));
  eq([prev.stocks['B.SR'].ab, prev.stocks['B.SR'].tr], [false, -2], 'compact feed keeps the trend reading (ab / tr)');
  const t1 = JSON.parse(JSON.stringify(t0));
  t1['B.SR'].ab = true; t1['B.SR'].tr = 0.6;                    // B back above → buy candidate (not mine: "any top-25" rule)
  t1['A.SR'].ab = false; t1['A.SR'].tr = -0.8;                  // A fell below (mine)
  const feed = mk(2000, t1);
  const r = computeAlerts(prev, feed, { myTickers: ['A.SR'] }, { log: [], nowMs: 3000 });
  const k = r.alerts.map(a => `${a.tk}:${a.type}:${a.dir || ''}`);
  eq([k.includes('B.SR:trend:up'), k.includes('A.SR:trend:down')], [true, false], 'top-25 stock back above → alert; my stock falling below → off by default');
  eq(computeAlerts(prev, feed, { myTickers: ['A.SR'], rules: { myTrendDown: true } }, { nowMs: 3000 }).alerts.some(a => a.tk === 'A.SR' && a.type === 'trend' && a.dir === 'down'), true, 'myTrendDown switched on → my stock falling below is alerted');
  eq(computeAlerts(prev, feed, { myTickers: ['A.SR'], trendMode: 'off' }, { nowMs: 3000 }).alerts.filter(a => a.type === 'trend').length, 0, 'Strategy card trend rule off → no trend alerts');
  const log = [{ tk: 'B.SR', type: 'trend', dir: 'up', t: new Date(Date.parse('2026-12-01T00:00:00Z')).toISOString() }];
  eq(computeAlerts(prev, feed, { myTickers: [] }, { log, nowMs: Date.parse('2026-12-04T00:00:00Z') }).alerts.filter(a => a.type === 'trend').length, 0, 'same stock crossed up 3 days ago → not alerted again');
  eq(computeAlerts(prev, feed, { myTickers: [] }, { log, nowMs: Date.parse('2026-12-09T00:00:00Z') }).alerts.filter(a => a.type === 'trend').length, 1, 'crossed up 8 days ago → alerted again');
  // A (mine) turns BUY while below its average → the alert says wait
  const t2 = JSON.parse(JSON.stringify(t1)); t2['A.SR'].comp = comp(70, 70, 70, 70, 70);
  const prev2 = compactSignals(mk(1000, t1)), feed2 = mk(2000, t2);
  const sigA = computeAlerts(prev2, feed2, { myTickers: ['A.SR'] }).alerts.find(a => a.tk === 'A.SR' && a.type === 'signal');
  eq([sigA.wait, /⏳ below its 200-day average \(-0\.8%\) — wait for the uptrend$/.test(sigA.msg)], [true, true], 'BUY signal below the 200-day average → "wait for the uptrend" note');
  eq(notificationPlan([sigA], 'https://x/T/')[0].title, '📊 Signal change · ⏳ wait', 'notification title says wait');
  eq(computeAlerts(prev2, feed2, { myTickers: ['A.SR'], trendMode: 'off' }).alerts.find(a => a.tk === 'A.SR' && a.type === 'signal').wait, undefined, 'trend rule off → no wait note');
}
// Main Market only (the Strategy card's toggle): Nomu stocks not on my list are not alerted; ranks within Main
{
  const t0 = JSON.parse(JSON.stringify(base));
  t0['9601.SR'] = { comp: comp(40, 40, 40, 40, 40) };         // a Nomu stock, SELL
  const mkN = (gen, st) => { const f = mk(gen, st); for (const tk of Object.keys(f.stocks)) f.stocks[tk].nomu = /^9\d{3}\.SR$/.test(tk); return f; };
  const prev = compactSignals(mkN(1000, t0));
  const t1 = JSON.parse(JSON.stringify(t0)); t1['9601.SR'].comp = comp(90, 90, 90, 90, 90);   // Nomu → STRONG BUY, rank 1
  const feed = mkN(2000, t1);
  eq(computeAlerts(prev, feed, { myTickers: [] }).alerts.some(a => a.tk === '9601.SR'), true, 'all markets: a Nomu stock turning STRONG BUY is alerted');
  eq(computeAlerts(prev, feed, { myTickers: [], mainOnly: true }).alerts.some(a => a.tk === '9601.SR'), false, 'Main Market only: that Nomu stock is not alerted');
  eq(computeAlerts(prev, feed, { myTickers: ['9601.SR'], mainOnly: true }).alerts.some(a => a.tk === '9601.SR'), true, 'Main Market only: a Nomu stock on my own list is still alerted');
  const pm = personalise(compactSignals(feed), W0, { mainOnly: true });
  eq([pm.stocks['9601.SR'].r, pm.stocks['B.SR'].r], [null, 1], 'Main Market only: Nomu unranked, Main stocks ranked among themselves');
}
// Ichimoku cloud ('entryCloud' = the Strategy card's "200-day + cloud" setting): cloudUp alerts, cloud wait notes; other modes unchanged
{
  eq([TREND_MODES, DEFAULT_RULES.cloudUp, TREND_REPEAT_DAYS], [['entry', 'entryCloud', 'entryExit', 'off'], true, 7], 'trend modes incl. entryCloud; cloudUp on by default');
  const mine = new Set();
  const ev = { tk: 'X.SR', type: 'cloud', dir: 'up' };
  eq([wanted(ev, mine, DEFAULT_RULES, null, 'entryCloud'), wanted(ev, mine, DEFAULT_RULES, null, 'entry'), wanted(ev, mine, DEFAULT_RULES), wanted(ev, mine, { cloudUp: false }, null, 'entryCloud'), wanted({ ...ev, dir: 'down' }, mine, DEFAULT_RULES, null, 'entryCloud')],
     [true, false, false, false, false], 'cloud alerts: only "up", only with the rule on and the card in "200-day + cloud" mode');
  const t0 = JSON.parse(JSON.stringify(base));
  t0['B.SR'].ab = true; t0['B.SR'].tr = 4.0; t0['B.SR'].ac = false; t0['B.SR'].ct = -1.2;   // B: rank 1, above 200-day, under the cloud
  t0['A.SR'].ab = false; t0['A.SR'].tr = -1.0; t0['A.SR'].ac = false; t0['A.SR'].ct = -3.0; // A: mine, below both
  const prev = compactSignals(mk(1000, t0));
  eq([prev.stocks['B.SR'].ac, prev.stocks['B.SR'].ct, prev.stocks['Z00.SR'].ac], [false, -1.2, null], 'compact feed keeps the cloud reading (ac / ct; missing → null)');
  const t1 = JSON.parse(JSON.stringify(t0));
  t1['B.SR'].ac = true; t1['B.SR'].ct = 0.8;                    // B above the cloud now → buy candidate under "200-day + cloud"
  const feed = mk(2000, t1);
  const C = { myTickers: ['A.SR'], trendMode: 'entryCloud' }, N = { nowMs: 3000 };
  const rc = computeAlerts(prev, feed, C, N);
  const cb = rc.alerts.find(a => a.tk === 'B.SR' && a.type === 'cloud');
  eq([!!cb, cb && cb.dir, cb && cb.wait, notificationPlan([cb], 'https://x/T/')[0].title], [true, 'up', undefined, '☁ Above the cloud'], 'entryCloud: top-25 stock above its 200-day average moved above the cloud → alert');
  for (const m of ['entry', 'entryExit', 'off', undefined]) eq(computeAlerts(prev, feed, { myTickers: ['A.SR'], trendMode: m }, N).alerts.some(a => a.type === 'cloud'), false, `trend mode ${m}: no cloud alerts`);
  eq(computeAlerts(prev, feed, { ...C, rules: { cloudUp: false } }, N).alerts.some(a => a.type === 'cloud'), false, 'cloudUp switched off → no cloud alert');
  // repeat guard (like the 200-day one)
  const logC = [{ tk: 'B.SR', type: 'cloud', dir: 'up', t: '2026-12-01T00:00:00.000Z' }];
  eq(computeAlerts(prev, feed, C, { log: logC, nowMs: Date.parse('2026-12-04T00:00:00Z') }).alerts.filter(a => a.type === 'cloud').length, 0, 'same stock moved above the cloud 3 days ago → not alerted again');
  eq(computeAlerts(prev, feed, C, { log: logC, nowMs: Date.parse('2026-12-09T00:00:00Z') }).alerts.filter(a => a.type === 'cloud').length, 1, '… 8 days ago → alerted again');
  eq(computeAlerts(prev, feed, C, { log: [{ ...logC[0], type: 'trend' }], nowMs: Date.parse('2026-12-04T00:00:00Z') }).alerts.filter(a => a.type === 'cloud').length, 1, 'a recent 200-day alert does not block a cloud alert');
  // 200-day "back above" in entryCloud mode: under the cloud → wait note; above the cloud → says so, and only ONE alert when both happen at once
  const u0 = JSON.parse(JSON.stringify(t0)); u0['B.SR'].ab = false; u0['B.SR'].tr = -0.5;
  const prevU = compactSignals(mk(1000, u0));
  const u1 = JSON.parse(JSON.stringify(u0)); u1['B.SR'].ab = true; u1['B.SR'].tr = 0.6;                 // above 200-day, still under the cloud (−1.2%)
  const tw = computeAlerts(prevU, mk(2000, u1), C, N).alerts.find(a => a.tk === 'B.SR' && a.type === 'trend');
  eq([tw.wait, /· ⏳ but still under the cloud \(-1\.2%\) — your rule waits$/.test(tw.msg), notificationPlan([tw], 'https://x/T/')[0].title], [true, true, '📈 Back in an uptrend · ⏳ wait'], 'entryCloud: back above the 200-day average but under the cloud → "your rule waits"');
  const te = computeAlerts(prevU, mk(2000, u1), { myTickers: [], trendMode: 'entry' }, N).alerts.find(a => a.tk === 'B.SR' && a.type === 'trend');
  eq([te.wait, /cloud/.test(te.msg)], [undefined, false], 'entry mode: the same alert has no cloud note (as before)');
  const u2 = JSON.parse(JSON.stringify(u1)); u2['B.SR'].ac = true; u2['B.SR'].ct = 0.3;               // above both at once
  const both = computeAlerts(prevU, mk(2000, u2), C, N).alerts.filter(a => a.tk === 'B.SR');
  eq([both.map(a => a.type), /☁ above the cloud too/.test(both[0].msg), both[0].wait], [['trend'], true, undefined], 'entryCloud: above the 200-day average AND the cloud in one update → one alert that says so');
  eq(computeAlerts(prevU, mk(2000, u2), { ...C, rules: { trendUp: false } }, N).alerts.filter(a => a.tk === 'B.SR').map(a => a.type), ['cloud'], '… with the 200-day rule switched off, the cloud alert is kept');
  // BUY / top-25 / fair-value news for a stock above its 200-day average but under the cloud → wait note only in entryCloud
  const w0 = JSON.parse(JSON.stringify(base)); w0['A.SR'].ab = true; w0['A.SR'].tr = 2; w0['A.SR'].ac = false; w0['A.SR'].ct = -2.5;
  const w1 = JSON.parse(JSON.stringify(w0)); w1['A.SR'].comp = comp(70, 70, 70, 70, 70); w1['A.SR'].fvUp = 40;
  const pw = compactSignals(mk(1000, w0)), fw = mk(2000, w1);
  const sC = computeAlerts(pw, fw, C, N).alerts.filter(a => a.tk === 'A.SR');
  eq(sC.map(a => [a.type, !!a.wait, /⏳ under the cloud \(-2\.5%\) — your "200-day \+ cloud" rule waits$/.test(a.msg)]), [['signal', true, true], ['fv', true, true]], 'entryCloud: BUY signal and fair-value news under the cloud → "your rule waits"');
  const sE = computeAlerts(pw, fw, { myTickers: ['A.SR'], trendMode: 'entry' }, N).alerts.filter(a => a.tk === 'A.SR');
  eq(sE.map(a => [a.type, !!a.wait]), [['signal', false], ['fv', false]], 'entry mode: no wait note when above the 200-day average (cloud ignored, as before)');
  const w2 = JSON.parse(JSON.stringify(w1)); w2['A.SR'].ab = false; w2['A.SR'].tr = -0.9;
  const s2 = computeAlerts(pw, mk(2000, w2), C, N).alerts.find(a => a.tk === 'A.SR' && a.type === 'signal');
  eq(/⏳ below its 200-day average \(-0\.9%\) — wait for the uptrend$/.test(s2.msg), true, 'entryCloud: below the 200-day average → the 200-day wait note (one note, not two)');
  // a stock's rank in the cloud rule follows MY weights / Main-Market setting (personalise), like trend
  const pm = computeAlerts(prev, feed, { ...C, weights: { fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 100 } }, N);
  eq(pm.alerts.some(a => a.tk === 'B.SR' && a.type === 'cloud'), personalise(compactSignals(feed), { fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 100 }).stocks['B.SR'].r <= 25, 'cloud alert uses my own ranks (top 25 by my weights)');
}
// a feed of another schema version → no alerts, stored snapshot untouched, reported
{
  const prev = compactSignals(mk(1000, base));
  const v2 = mk(2000, base); v2.v = 2; for (const tk of Object.keys(v2.stocks)) v2.stocks[tk].comp = comp(99, 99, 99, 99, 99);
  const r = computeAlerts(prev, v2, { myTickers: ['A.SR'], rules: { anyTop25In: true } });
  eq([r.alerts.length, r.snap === prev, r.unsupported, r.first], [0, true, 2, false], 'feed v2 with this app code: no alerts, previous snapshot kept, unsupported version reported');
  const nov = mk(2000, base); delete nov.v;
  eq([computeAlerts(prev, nov, {}).alerts.length, computeAlerts(prev, nov, {}).unsupported], [0, 'missing'], 'feed without a version: no alerts');
  eq(computeAlerts(null, v2, {}).snap, null, 'unsupported feed on the first check: nothing stored');
}
// an older or identical feed never produces alerts (e.g. a cached copy)
{
  const prev = compactSignals(mk(2000, base));
  eq(computeAlerts(prev, mk(1500, base), { myTickers: ['A.SR'] }).alerts.length, 0, 'older feed → ignored');
}

console.log(`app alerts tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
