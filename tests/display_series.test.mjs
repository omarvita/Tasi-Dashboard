#!/usr/bin/env node
// Unit tests for the stock page's DISPLAY price series (TASI_Dashboard.html): _displaySeries and the
// read-outs built on it (_stockReturns, _display52w, _displayVol, _displayTech, _priceRepairSummary,
// _priceRepairNoteHTML). The REAL functions are extracted by name (brace-matched) and run in an
// isolated vm context. Run: node tests/display_series.test.mjs — also imported at the end of
// tests/run_tests.mjs, so CI runs it in the same step. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
function extractFunction(name) {
  const re = new RegExp(`(?:async )?function ${name.replace(/\$/g, '\\$')}\\(`);
  const m = re.exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const ctx = vm.createContext({ console, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, isFinite, isNaN, parseFloat });
for (const re of [/^let _corpEv = \{\};/m, /^let _corpEvLive = \{\};/m, /^let _corpEvVer = 0;/m, /^let _corpEvSig = '';/m, /^const _trCache = new Map\(\);/m,
                  /^const _BT_DAY = [^\n]+;$/m, /^const _BT_MAX_GAP_MS = [^\n]+;$/m, /^const _btCleanMemo = new WeakMap\(\);$/m, /^const _dispMemo = new WeakMap\(\);$/m]) {
  const m = html.match(re); if (!m) throw new Error(String(re)); vm.runInContext(m[0], ctx);
}
for (const fn of ['escapeHTML', '_btMs', '_btIdxAt', '_btCleanCloses', '_btFixSplitDivs', '_btTRSeries', '_basisSteps', '_oneBasis', '_btCleanFor', '_totalReturnCloses', '_mergeDivLists', '_divsFor',
  '_divDataKnown', '_trSeriesFor', '_periodReturns', '_stockReturns', 'computeVolatility', 'scoreTechnicalWithSteps', '_mergeSeriesByDate', '_mergeStockCloses',
  '_displaySeries', '_dispTouches', '_displayVol', '_display52w', '_w52RepairTip', '_displayTech', '_priceRepairSummary', '_priceRepairNoteHTML']) vm.runInContext(extractFunction(fn), ctx);
vm.runInContext('globalThis.__ev = (tk, v) => { _corpEv[tk] = v; _corpEvVer++; _corpEvSig = "test"; };', ctx);
const G = n => vm.runInContext(n, ctx);

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Number.isFinite(expected) && Number.isFinite(actual)
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-9
    : JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`FAIL ${label}\n   expected ${JSON.stringify(expected)}\n   actual   ${JSON.stringify(actual)}`); }
}

// ── synthetic stock: 700 daily closes ending 2026-12-01, a smooth path (±~1 %/day) ──
const DAY = 86400, N = 700, END = Date.UTC(2026, 11, 1, 9) / 1000;
const mkTs = (n = N) => Array.from({ length: n }, (_, i) => END - (n - 1 - i) * DAY);
const truePath = (n = N) => Array.from({ length: n }, (_, i) => +(20 * Math.exp(0.15 * Math.sin(i / 37) + 0.0004 * i + 0.006 * Math.sin(i * 1.7))).toFixed(4));
const iso = s => new Date(s * 1000).toISOString().slice(0, 10);

const _displaySeries = G('_displaySeries'), _btCleanFor = G('_btCleanFor');
{
  // REPAIRED stock: Yahoo lists a 1-for-4.5 consolidation (num 1 / den 4.5) on day S0 but left the closes before it
  // unadjusted (4.5× too low), plus a one-day bad tick (+50 %, straight back) on day B, 30 closes before the end.
  const ts = mkTs(), tp = truePath(), S0 = N - 200, B = N - 30;
  const raw = tp.map((v, i) => i < S0 ? v / 4.5 : v);
  raw[B] = +(raw[B - 1] * 1.5).toFixed(4);
  const rawCopy = raw.slice(), tsCopy = ts.slice();
  G('__ev')('2001.SR', { d: [[ts[N - 100] + 3600, 0.4]], s: [[ts[S0], 1, 4.5]] });
  const d = { ticker: '2001.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1], w52high: 39.88, w52low: 5.88, volatility: 55,
              rsi: 1, sma20: 2, sma50: 3, momentum: 4 };
  const S = _displaySeries(d);
  eq([S.raw === raw, S.ts === ts, S.n], [true, true, N], 'raw + timestamps are the stored arrays, length kept');
  eq([JSON.stringify(d.closes) === JSON.stringify(rawCopy), JSON.stringify(d.timestamps) === JSON.stringify(tsCopy), d.closes === raw], [true, true, true], 'stored closes / timestamps never mutated or replaced');
  eq([S.c[N - 1], S.tr[N - 1], S.c[N - 1] === d.price, S.tr[N - 1] === d.price], [raw[N - 1], raw[N - 1], true, true], 'last point = the stored last close = current price (price AND total-return line)');
  eq([S.c !== raw, S.repaired, S.lastDiff], [true, true, B], 'repaired series is a copy; last changed index = the bad tick');
  eq(S.c[B], raw[B - 1], 'bad tick replaced by the previous close');
  let maxErr = 0; for (let i = 0; i < S0; i++) maxErr = Math.max(maxErr, Math.abs(S.c[i] / tp[i] - 1));
  eq(maxErr < 1e-9, true, 'unapplied 1-for-4.5 consolidation: every close before it back on today\'s share basis');
  eq(S.fixes.map(f => f.type).sort(), ['bad-tick', 'split'], 'change log: one split, one bad tick');
  const C = _btCleanFor(d);
  eq([S.c === C.c, S.tr === C.tr], [true, true], 'same arrays as the cleaner the momentum / 200-day trend / backtest use (_btCleanFor)');
  eq(_displaySeries(d) === S, true, 'memoized: second call returns the same object');
  // ex-dividend: the total-return line differs from the price line only before the ex-date
  eq([S.tr[N - 101] < S.c[N - 101], S.tr[N - 99] === S.c[N - 99]], [true, true], 'total return: earlier closes scaled for the dividend, later ones equal the price');

  // ── return strip / vs TASI / compare: 1Y on the repaired series
  const r = G('_stockReturns')(d), i1y = N - 1 - 365;
  eq(Math.abs(r['1Y'].px - (tp[N - 1] / tp[i1y] - 1)) < 1e-9, true, '1Y price return = true path (consolidation applied)');
  const rawR = G('_periodReturns')(raw, null, ts)['1Y'];
  eq(rawR.px > 3, true, 'raw closes would show a fake +300 % year');
  eq([r.repaired, r.known], [true, true], '_stockReturns flags a repaired series; dividend data known');

  // ── 52-week range: repaired closes (incl. today's price), not Yahoo's broken figures
  const w = G('_display52w')(d);
  let hi = -Infinity, lo = Infinity; for (let i = 0; i < N; i++) if (ts[i] * 1000 >= ts[N - 1] * 1000 - 365 * DAY * 1000) { hi = Math.max(hi, S.c[i]); lo = Math.min(lo, S.c[i]); }
  eq([w.src, w.hi, w.lo, w.hiAdj, w.loAdj, w.yHi, w.yLo], ['repaired', hi, lo, true, true, 39.88, 5.88], '52W from repaired closes of the last 365 days when Yahoo\'s figures do not fit them; Yahoo figures kept for the tooltip');
  d.price = hi * 1.01;
  eq(G('_display52w')(d).hi, hi * 1.01, 'a live price above every close becomes the 52-week high');
  d.price = raw[N - 1];
  eq([/rests on that broken data/.test(G('_w52RepairTip')(w, 'lo')), /lowest daily CLOSE/.test(G('_w52RepairTip')(w, 'lo')), /highest/.test(G('_w52RepairTip')(w, 'hi'))], [true, true, true], '52W tooltip per side names Yahoo\'s own figure');
  // Yahoo figures that FIT the repaired closes (intraday extremes ≤ one daily limit beyond them) are kept, per side
  d.w52high = +(hi * 1.03).toFixed(2); d.w52low = 5.88;
  const w2 = G('_display52w')(d);
  eq([w2.src, w2.hi, w2.hiAdj, w2.lo, w2.loAdj], ['repaired', d.w52high, false, lo, true], 'consistent Yahoo high kept (intraday), broken low replaced');
  d.w52low = +(lo * 0.97).toFixed(2);
  eq(G('_display52w')(d).src, 'quote', 'both Yahoo figures fit the repaired closes → Yahoo\'s figures unchanged');
  d.w52high = +(hi * 0.98).toFixed(2);
  eq(G('_display52w')(d).hiAdj, true, 'a Yahoo high BELOW a repaired close (pre-split prices scaled up) does not fit → adjusted');
  d.w52high = 39.88; d.w52low = 5.88;

  // ── volatility: repaired total-return series when a repair sits in its 6-month window
  const v = G('_displayVol')(d), vRaw = G('computeVolatility')(raw);
  eq([v, v < vRaw, v !== 55], [G('computeVolatility')(S.tr), true, true], 'volatility from the repaired series (bad tick no longer inflates it)');

  // ── RSI / SMA / momentum read-outs: repaired when the repair is within the last ~50 closes
  const t = G('_displayTech')(d), tS = G('scoreTechnicalWithSteps')(S.tr);
  eq([t.repaired, t.rsi, t.sma20, t.sma50, t.momentum], [true, tS.rsi, tS.sma20, tS.sma50, tS.momentum], 'RSI/SMA/momentum read-outs on the repaired series');
  eq([d.rsi, d.sma20, d.sma50, d.momentum], [1, 2, 3, 4], 'score inputs on the stock object untouched');

  // ── note + change log in plain language
  const s = G('_priceRepairSummary')(d);
  eq(s.short, `1-for-4.5 share consolidation on ${iso(ts[S0])} applied to earlier prices · 1 bad price tick removed`, 'note: consolidation + bad tick, plain language');
  eq([s.items.length, /jumped away and straight back/.test(s.items[1]), s.price], [2, true, true], 'tooltip lines per repair');
  const note = G('_priceRepairNoteHTML')(d);
  eq([/Prices adjusted/.test(note), /data-tip="[^"<>]*"/.test(note), G('_priceRepairNoteHTML')(d, 365) !== ''], [true, true, true], 'note HTML: escaped tooltip; recent repair → shown on the overview too');

  // ── cache invalidation: a by-date merge with a NEW close (new array) → fresh series ending at the new close
  const newClose = +(raw[N - 1] * 1.02).toFixed(4);
  eq(G('_mergeStockCloses')(d, [newClose], [ts[N - 1] + DAY]), true, 'merge: one new day');
  const S2 = _displaySeries(d);
  eq([S2 !== S, S2.n, S2.c[N], S2.tr[N], S2.c[B], S2.raw === d.closes], [true, N + 1, newClose, newClose, raw[B - 1], true], 'merged closes → new display series, last point = the new close, repairs kept');
  // closes edited IN PLACE (no new array): length / last-close check → never a stale series
  d.closes.push(+(newClose * 0.97).toFixed(4)); d.timestamps.push(ts[N - 1] + 2 * DAY);
  const S3 = _displaySeries(d);
  eq([S3.n, S3.c[N + 1], S3.tr[N + 1], S3.c.length, S3.tr.length], [N + 2, d.closes[N + 1], d.closes[N + 1], N + 2, N + 2], 'in-place push → recomputed, last point = the pushed close');
  d.closes[N + 1] = 1.234;
  const S4 = _displaySeries(d);
  eq([S4.c[N + 1], S4.tr[N + 1], S4 !== S3], [1.234, 1.234, true], 'in-place edit of the last close → recomputed');
  // new dividend events → total-return line recomputed (events version in the key)
  const before = S4.tr[N - 300];
  G('__ev')('2001.SR', { d: [[ts[N - 100] + 3600, 0.4], [ts[N - 250] + 3600, 0.5]], s: [[ts[S0], 1, 4.5]] });
  const S5 = _displaySeries(d);
  eq([S5 !== S4, S5.tr[N - 300] < before, S5.c[N - 300] === S4.c[N - 300]], [true, true, true], 'dividend events changed → total return recomputed, prices unchanged');
}

{
  // CLEAN stock (nothing to repair): every display read-out equals today's behaviour
  const ts = mkTs(), raw = truePath();
  G('__ev')('1010.SR', { d: [[ts[N - 50] + 3600, 0.3]], s: [] });
  const d = { ticker: '1010.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1], w52high: 30.5, w52low: 15.25, volatility: 21.3, rsi: 44, sma20: 21, sma50: 22, momentum: 0.01 };
  const S = _displaySeries(d);
  eq([S.c === raw, S.repaired, S.lastDiff, S.fixes.length, S.lastFixMs], [true, false, -1, 0, 0], 'clean stock: display price series IS the stored array, no change log');
  const trOld = G('_trSeriesFor')('1010.SR', raw, ts).c;
  eq(S.tr.every((v, i) => v === trOld[i]), true, 'clean stock: total-return line identical to the old one (_trSeriesFor)');
  eq(G('_display52w')(d), { hi: 30.5, lo: 15.25, src: 'quote', hiAdj: false, loAdj: false, yHi: 30.5, yLo: 15.25 }, 'clean stock: Yahoo 52-week figures unchanged');
  eq([G('_displayVol')(d), G('_displayTech')(d)], [21.3, { rsi: 44, sma20: 21, sma50: 22, momentum: 0.01, repaired: false }], 'clean stock: volatility and RSI/SMA read-outs = the stored values');
  eq(G('_displayVol')(Object.assign({}, d, { volatility: null })), G('computeVolatility')(raw), 'no Yahoo volatility → the same formula on the stored closes');
  eq([G('_priceRepairSummary')(d), G('_priceRepairNoteHTML')(d)], [null, ''], 'clean stock: no note');
  const r = G('_stockReturns')(d), rOld = G('_periodReturns')(raw, trOld, ts);
  eq(['1M', '3M', '6M', 'YTD', '1Y'].every(k => r[k].px === rOld[k].px && r[k].tr === rOld[k].tr), true, 'clean stock: return strip identical');
  eq(G('_displaySeries')({ ticker: 'X', closes: [1], timestamps: [1] }), null, 'one close → null');
  eq(G('_displaySeries')({ ticker: 'X', closes: [1, 2, 3], timestamps: [1, 2] }), null, 'length mismatch → null');
}

{
  // OLD repair only (≈ 650 days ago): the chart tab still notes it, the overview's 1-year figures do not
  const ts = mkTs(), raw = truePath(); raw[50] = +(raw[49] * 0.6).toFixed(4);
  G('__ev')('2222.SR', { d: [], s: [] });
  const d = { ticker: '2222.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1], w52high: 30, w52low: 15, volatility: 20 };
  const S = _displaySeries(d);
  eq([S.repaired, S.lastDiff, G('_display52w')(d).src, G('_displayVol')(d), G('_displayTech')(d).repaired], [true, 50, 'quote', 20, false], 'old repair: 52W / volatility / RSI windows untouched');
  eq([G('_priceRepairNoteHTML')(d) !== '', G('_priceRepairNoteHTML')(d, 365)], [true, ''], 'old repair: note in the chart tab only');
}

{
  // CORPORATE-ACTION jump (−31 %, never reversed, no split listed): earlier prices on the new basis (owner 2026-12-31), total return 0 % across it
  const ts = mkTs(), tp = truePath(), J = N - 60;
  const raw = tp.map((v, i) => i < J ? v : +(v * 0.69).toFixed(4));
  G('__ev')('1213.SR', { d: [], s: [] });
  const d = { ticker: '1213.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1], w52high: 30, w52low: 10, volatility: 90 };
  const S = _displaySeries(d), s = G('_priceRepairSummary')(d);
  eq([Math.abs(S.c[J - 1] / raw[J] - 1) < 1e-9, S.c[J] === raw[J], Math.abs(S.c[0] / S.c[1] - raw[0] / raw[1]) < 1e-12, S.repaired, S.fixes.map(f => f.type)], [true, true, true, true, ['action']], 'jump: earlier prices put on the new basis, no step left, prices after it untouched');
  eq([Math.abs(S.tr[J] / S.tr[J - 1] - 1) < 1e-12, Math.abs(S.tr[J - 2] / S.tr[J - 1] - tp[J - 2] / tp[J - 1]) < 1e-9], [true, true], 'jump: total-return line has a 0 % step there (no −31 %), other days unchanged');
  eq([s.price, /1 rights issue \/ capital change: earlier prices adjusted/.test(s.short), /Prices adjusted/.test(G('_priceRepairNoteHTML')(d))], [true, true, true], 'jump: note says prices adjusted');
  eq([G('_display52w')(d).src, G('_displayVol')(d) < G('computeVolatility')(raw)], ['repaired', true], 'jump: 52W from the adjusted prices (Yahoo\'s high is from before it); volatility leaves the step out');
}

{
  // SPIKE the cleaner leaves (+20 % = under twice the daily limit, next day back to −8 % of the old level: not within its 5 %):
  // described as a suspect spike
  const ts = mkTs(), tp = truePath(), J = N - 40;
  const raw = tp.map((v, i) => i < J ? v : i === J ? +(v * 1.2).toFixed(4) : +(v * 0.92).toFixed(4));
  G('__ev')('6051.SR', { d: [], s: [] });
  const d = { ticker: '6051.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1] };
  const s = G('_priceRepairSummary')(d);
  eq([s.short, s.items.length, /near-reversal/.test(s.items[0])], ['1 suspect spike left in the price line (0% in total return)', 1, true], 'jump + near-reversal → one suspect spike, not two corporate actions');
}

{
  // IMPOSSIBLE one-day jump (−69 %, more than twice the daily limit) that comes back within one day's limit (−5.8 %) =
  // a bad tick (6050.SR 2026-09-20: 65.05 → 20.24 → 61.30): replaced, no longer a spike / corporate action
  const ts = mkTs(), tp = truePath(), J = N - 40;
  const raw = tp.map((v, i) => i < J ? v : i === J ? +(tp[J - 1] * 20.24 / 65.05).toFixed(4) : +(v * 61.3 / 65.05).toFixed(4));
  G('__ev')('6050.SR', { d: [], s: [] });
  const d = { ticker: '6050.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1] };
  const S = _displaySeries(d), s = G('_priceRepairSummary')(d);
  eq([S.fixes.map(f => f.type), S.c[J] === raw[J - 1], S.c[J + 1] === raw[J + 1], S.raw[J] === raw[J]], [['bad-tick'], true, true, true], 'impossible jump + return within one day\'s limit → bad tick replaced by the previous close (raw untouched)');
  eq([/1 bad price tick removed/.test(s.short), /suspect spike/.test(s.short)], [true, false], 'impossible jump: worded as a removed bad tick, not a suspect spike');
  const G2 = G('_btCleanCloses');
  const t4 = mkTs().slice(0, 4);
  eq(G2([10, 10, 3.2, 9.2], t4, null, false).fixes.map(f => f.type), ['bad-tick'], '−68 % then back to −8 %: bad tick');
  eq(G2([10, 10, 3.2, 8.5], t4, null, false).fixes.map(f => f.type), ['action', 'action'], '−68 % then back to −15 % (beyond one day\'s limit): two corporate-action steps, not repaired');
  eq(G2([10, 10, 3.2, 3.2], t4, null, false).fixes.map(f => f.type), ['action'], '−68 % that stays (unlisted split / consolidation): kept as a step');
  eq(G2([10, 10, 12.2, 10.8], t4, null, false).fixes.map(f => f.type), ['action', 'action'], '+22 % (under twice the limit) back to +8 %: still needs the 5 % rule');
  eq(G2([5.69, 5.69, 7.36, 6.26], t4, null, false).fixes.map(f => f.type), ['action', 'action'], '+29 % (a real Nomu-era / IPO-day move is possible up to 30 %) back to +10 %: not repaired (2288.SR 2024-01)');
  eq(G2([10, 10, 3.2, 9.2], t4, null, true).fixes.map(f => f.type), ['bad-tick'], 'NOMU: −68 % (beyond twice its 30 % limit) back to −8 %: bad tick');
}

{
  // BONUS ISSUE Yahoo lists (7 for 6) but did not apply: plain wording
  const ts = mkTs(), tp = truePath(), S0 = N - 100;
  const raw = tp.map((v, i) => i < S0 ? v * 7 / 6 : v);
  G('__ev')('4050.SR', { d: [], s: [[ts[S0], 7, 6]] });
  const d = { ticker: '4050.SR', isNomu: false, closes: raw, timestamps: ts, price: raw[N - 1] };
  eq(G('_priceRepairSummary')(d).short, `bonus issue (1 new share for every 6) on ${iso(ts[S0])} applied to earlier prices`, 'bonus issue wording');
}

console.log(`display series tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
