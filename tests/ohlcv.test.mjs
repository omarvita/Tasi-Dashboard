#!/usr/bin/env node
// Daily OHLCV history (scripts/lib/ohlcv.mjs → data/ohlcv/<CODE>.json + data/ohlcv/index.json, market-data job) and the
// dashboard's stock chart that reads one stock's file (memory → device copy → at most once a day from the server → the Drive
// copy): candles on the repaired line, weekly / monthly candles, Volume / Stochastic / ATR inputs, liquidity from `adv`, the
// Drive cache merge rule. Yahoo is MOCKED (the sandbox cannot reach it): parsing, merge, fetch planning (backfill once /
// top-up once a day / skip), file layout, job + workflow wiring, a mocked end-to-end run of updateOhlcv, real file I/O through
// data_crypto (plain + encrypted), and the page's pure helpers + loader in a vm with a mocked Cache Storage.
// Run: node tests/ohlcv.test.mjs — also imported by tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  parseChartOhlcv, mergeOhlcv, planOhlcv, updateOhlcv, latestCloseDays, riyadhClock, riyadhDay, dayISO,
  topupRange, formatOhlcvFile, formatOhlcvIndex, makeOhlcvFile, sameContent, ohlcvCode, ohlcvFileName, chartUrl, describeOhlcv,
  rowFromSeries, advOf, rp, BACKFILL_RANGE, MAX_STREAK, RETRY_MS, PACE_MS, OHLCV_SCHEMA, INDEX_V, OHLCV_SRC, ADV_DAYS,
} from '../scripts/lib/ohlcv.mjs';
import { writeDataJSON, readPrevSnapshot, isEnvelope, encryptJSON } from '../scripts/lib/data_crypto.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const DAY = 86400;
const dOf = iso => Date.parse(iso + 'T00:00:00Z') / 1000 / DAY;
const ts07 = d => d * DAY + 7 * 3600;                                    // Yahoo stamps Tadawul bars at 07:00 UTC
const atRiyadh = (iso, hh, mm = 0) => Date.parse(iso + 'T00:00:00Z') + ((hh - 3) * 60 + mm) * 60e3;   // ms of a Riyadh clock time
function tradingDays(fromISO, toISO) {
  const out = [];
  for (let d = dOf(fromISO); d <= dOf(toISO); d++) { const wd = new Date(d * DAY * 1000).getUTCDay(); if (wd !== 5 && wd !== 6) out.push(d); }
  return out;
}
const volOf = (tk, d) => 1000 + ((d * 7919 + parseInt(tk, 10)) % 100000);
const pxOf = (tk, d) => rp(20 + ((d * 31 + parseInt(tk, 10)) % 400) / 10);
// a Yahoo chart reply; bars: { o, h, l, c, v } arrays (c defaults to 10)
const chart = (days, v, { o = null, h = null, l = null, c = null, gran = '1d' } = {}) => ({ chart: { result: [{ meta: gran ? { dataGranularity: gran } : {},
  timestamp: days.map(ts07), indicators: { quote: [{ open: o || days.map(() => 9.9), high: h || days.map(() => 10.5), low: l || days.map(() => 9.5), close: c || days.map(() => 10), volume: v }] } }] } });

// ════════ 1. parsing ════════
{
  const now = atRiyadh('2026-12-14', 16);   // Monday after the close
  const days = tradingDays('2026-12-07', '2026-12-14');   // 6 sessions
  const r = parseChartOhlcv(chart(days, [100, null, -5, 0, 2.6, 300], { o: [10, null, 10, 10, 10, 10], c: [10.004, 10, null, 10, 9.5, 61.234] }), now);
  eq(r.t.map(t => dayISO(riyadhDay(t))), ['2026-12-07', '2026-12-08', '2026-12-10', '2026-12-13', '2026-12-14'], 'parse: a bar needs a close (null close skipped), oldest first');
  eq([r.v, r.o[1], r.c], [[100, null, 0, 3, 300], null, [10, 10, 10, 9.5, 61.23]], 'parse: volume null / negative → null, integers; missing open → null; prices 2 decimals (3 below SAR 10)');
  eq(parseChartOhlcv(chart(days, [1, 2, 3, 4, 5, 6], { gran: '1wk' }), now), null, 'parse: dataGranularity other than 1d → rejected');
  const wk = [0, 7, 14, 21, 28].map(k => dOf('2026-10-04') + k);
  eq(parseChartOhlcv(chart(wk, [1, 2, 3, 4, 5], { gran: null }), now), null, 'parse: weekly bars without meta (median gap 7 days) → rejected like isDailyHistory');
  eq(parseChartOhlcv({ chart: { result: null, error: { code: 'Not Found' } } }, now), null, 'parse: no result → null');
  eq(parseChartOhlcv({ chart: { result: [{ meta: { dataGranularity: '1d' } }] } }, now), { t: [], o: [], h: [], l: [], c: [], v: [] }, 'parse: a result without bars (new listing) → empty arrays, not null');
  eq(parseChartOhlcv(chart(days, [1, 2, 3, 4, 5, 6]), atRiyadh('2026-12-14', 12)).t.length, 5, 'parse: today\'s intraday bar dropped (before 15:30 Riyadh)');
  eq(parseChartOhlcv(chart(days, [1, 2, 3, 4, 5, 6]), atRiyadh('2026-12-14', 15, 30)).t.length, 6, 'parse: from 15:30 Riyadh today\'s bar is final → kept');
  const dup = { chart: { result: [{ meta: { dataGranularity: '1d' }, timestamp: [ts07(days[0]), ts07(days[0]) + 3600, ts07(days[1])], indicators: { quote: [{ close: [1, 2, 3], volume: [5, 6, 7] }] } }] } };
  eq(parseChartOhlcv(dup, now).v, [6, 7], 'parse: two bars on one Riyadh day → the later one; missing open/high/low arrays → nulls');
  eq([riyadhClock(atRiyadh('2026-12-14', 15, 29)).cutoff === dOf('2026-12-13'), riyadhClock(atRiyadh('2026-12-14', 15, 30)).cutoff === dOf('2026-12-14'), riyadhClock(atRiyadh('2026-12-14', 1)).todayISO],
     [true, true, '2026-12-14'], 'clock: complete day = today only from 15:30 Riyadh; Riyadh date at 01:00 (= 22:00 UTC the day before)');
  eq([ohlcvCode('1120.SR'), ohlcvCode('SPY'), ohlcvCode('^TASI.SR'), ohlcvFileName('2222.SR')], ['1120', null, null, '2222.json'], 'file names: Tadawul codes only');
  eq(chartUrl('query2', '1120.SR', '1mo'), 'https://query2.finance.yahoo.com/v8/finance/chart/1120.SR?range=1mo&interval=1d', 'chart URL (daily bars)');
  eq([rp(60.54999923706055), rp(9.87654), rp(0), rp(null), rp(-1)], [60.55, 9.877, null, null, null], 'price rounding');
}

// ════════ 2. merge + adv ════════
const series = (days, tk = '1010', f = {}) => ({ t: days.map(ts07), o: days.map(d => (f.o ? f.o(d) : pxOf(tk, d))), h: days.map(d => (f.h ? f.h(d) : rp(pxOf(tk, d) * 1.02))),
  l: days.map(d => (f.l ? f.l(d) : rp(pxOf(tk, d) * 0.98))), c: days.map(d => (f.c ? f.c(d) : pxOf(tk, d))), v: days.map(d => (f.v ? f.v(d) : volOf(tk, d))) });
{
  const now = atRiyadh('2026-12-14', 16);
  const D = tradingDays('2026-11-01', '2026-12-14');
  const prev = series(D.slice(0, 25));
  const fresh = series(D.slice(20), '1010', { v: d => (d === D[20] ? 1 : volOf('1010', d)) });
  const m = mergeOhlcv(prev, fresh, { nowMs: now });
  eq(m.t.length, D.length, 'merge: union by day — every stored day kept, every fresh day added');
  eq([m.v[0], m.v[20], m.c[0], m.h[30]], [volOf('1010', D[0]), 1, pxOf('1010', D[0]), rp(pxOf('1010', D[30]) * 1.02)], 'merge: older stored bars kept as they were; the same day → the fresh bar wins');
  eq([m.info.added, m.info.changed, m.info.kept, m.info.rescaled], [D.length - 25, 1, 20, null], 'merge: counts (added / changed / stored-only kept), no rescale');
  eq(mergeOhlcv(m, series([D[30]]), { nowMs: now }).t.length, D.length, 'merge: a short fresh reply never shrinks the stored series');
  const mc = mergeOhlcv(series([dOf('1990-01-02'), D[0]]), null, { nowMs: now });
  eq([mc.t.length, mc.info.capped], [1, 1], 'merge: days older than 30 years dropped (the only thing ever dropped)');
  // Yahoo applied a 2-for-1 split dated 2026-12-10: its window shows prices ÷ 2 and volumes × 2 before that day
  const split = dOf('2026-12-10'), P = series(D, '1010', { o: () => 40, h: () => 42, l: () => 38, c: () => 40, v: () => 1000 });
  const fw = D.slice(-20), F = series(fw, '1010', { o: d => (d < split ? 20 : 40), h: d => (d < split ? 21 : 42), l: d => (d < split ? 19 : 38), c: d => (d < split ? 20 : 40), v: d => (d < split ? 2000 : 1000) });
  const ms = mergeOhlcv(P, F, { nowMs: now });
  eq([ms.info.rescaled, ms.c[0], ms.h[0], ms.v[0], ms.c[ms.c.length - 1], ms.v[D.length - 20]], [{ px: 0.5, vol: 2 }, 20, 21, 2000, 40, 2000], 'merge: Yahoo changed the split basis → stored older days put on it (prices ×0.5, volumes ×2), window from Yahoo');
  const noisy = series(fw, '1010', { c: d => (d === fw[0] ? 20 : d === fw[1] ? 30 : 40), v: () => 1000, o: () => 40, h: () => 42, l: () => 38 });
  eq(mergeOhlcv(P, noisy, { nowMs: now }).info.rescaled, null, 'merge: ratios that disagree (restated days) → no rescale');
  eq(mergeOhlcv(P, series(fw, '1010', { c: () => 40.4, v: () => 1010, o: () => 40, h: () => 42, l: () => 38 }), { nowMs: now }).info.rescaled, null, 'merge: ratios within 2 % of 1 → no rescale');
  eq(mergeOhlcv(null, fresh, { nowMs: now }).t.length, fresh.t.length, 'merge: no stored series → the fresh one');
  // adv = Σ close × volume ÷ n over the last 63 sessions
  const A = series(tradingDays('2026-06-01', '2026-12-14'), '1010', { c: () => 10, v: d => 100 });
  eq([advOf(A), ADV_DAYS], [1000, 63], 'adv: average daily traded value (SAR) of the last 63 sessions');
  const B = { c: [...Array(70)].map((_, i) => (i < 7 ? 1000 : 10)), v: [...Array(70)].map((_, i) => (i === 69 ? null : 100)) };
  eq(advOf(B), Math.round((62 * 1000) / 62), 'adv: older than 63 sessions ignored; a day without a volume left out');
  eq([advOf({ c: [], v: [] }), advOf(null)], [null, null], 'adv: no bars → null');
}

// ════════ 3. planning ════════
{
  const now = atRiyadh('2026-12-15', 16), today = '2026-12-15';
  const closes = { '1010.SR': { t: tradingDays('2026-11-01', '2026-12-15').map(ts07) }, '1020.SR': { t: tradingDays('2026-11-01', '2026-12-10').map(ts07) } };
  const latest = latestCloseDays(closes, now);
  eq([dayISO(latest.per['1010.SR']), dayISO(latest.per['1020.SR']), dayISO(latest.market)], ['2026-12-15', '2026-12-10', '2026-12-15'], 'latest complete close day per stock + market');
  eq(dayISO(latestCloseDays(closes, atRiyadh('2026-12-15', 11)).per['1010.SR']), '2026-12-14', 'latest complete close day: today\'s intraday bar does not count');
  const tickers = ['1010.SR', '1020.SR', '1030.SR', '1040.SR', '1050.SR', '1060.SR', 'SPY'];
  const index = { v: INDEX_V, stocks: {
    '1010.SR': { n: 100, first: '2021-12-15', last: '2026-12-14', bf: '2026-12-14', top: '2026-12-14' },   // behind → top-up 1mo
    '1020.SR': { n: 100, first: '2021-12-15', last: '2026-12-10', bf: '2026-12-01', top: '2026-12-14' },   // = its own last close → skip
    '1030.SR': { n: 100, first: '2021-12-15', last: '2026-12-14', bf: '2026-12-01', top: today },          // topped up today → skip
    '1040.SR': { n: 0, first: null, last: null, try: now - 3600e3, fails: 1 },                              // failed 1 h ago → wait
    '1050.SR': { n: 100, first: '2021-12-15', last: '2026-08-01', bf: '2026-01-01', top: '2026-08-01' },   // long outage → 6mo
  } };
  const p = planOhlcv({ tickers, index, latest, nowMs: now });
  eq(p.tasks, [{ tk: '1060.SR', kind: 'backfill', range: BACKFILL_RANGE }, { tk: '1010.SR', kind: 'topup', range: '1mo' }, { tk: '1050.SR', kind: 'topup', range: '6mo' }],
     'plan: new stock → backfill (first); behind → top-up with a range covering the gap; non-Tadawul codes ignored');
  eq(p.skip, { current: 1, today: 1, retry: 1, capped: 0 }, 'plan: up to date / already topped up today / waiting to retry are skipped');
  const p2 = planOhlcv({ tickers, index: { v: 1, stocks: { ...index.stocks, '1040.SR': { ...index.stocks['1040.SR'], try: now - RETRY_MS - 1 } } }, latest, nowMs: now });
  eq(p2.tasks.some(x => x.tk === '1040.SR' && x.kind === 'backfill'), true, `plan: a failed stock is retried after ${RETRY_MS / 36e5} h`);
  const p3 = planOhlcv({ tickers: ['1010.SR', '1020.SR', '1030.SR'], index: null, latest, nowMs: now, maxBackfill: 2 });
  eq([p3.tasks.length, p3.skip.capped], [2, 1], 'plan: backfills capped per run, the rest left for the next run');
  eq(planOhlcv({ tickers: ['1010.SR'], index: { v: 1, stocks: { '1010.SR': { n: 0, first: null, last: null, bf: '2026-12-01' } } }, latest, nowMs: now }).tasks,
     [{ tk: '1010.SR', kind: 'topup', range: '1mo' }], 'plan: backfilled with no bars yet (new listing) → top-up counted from the backfill day, never a new backfill');
  eq(planOhlcv({ tickers: ['1070.SR'], index: { v: 1, stocks: { '1070.SR': { n: 9, first: '2026-12-01', last: '2026-12-14', bf: '2026-12-01', top: '2026-12-14' } } }, latest, nowMs: now }).tasks[0].range,
     '1mo', 'plan: a stock without closes in the snapshot follows the market\'s latest day');
  eq([topupRange(1), topupRange(25), topupRange(26), topupRange(90), topupRange(300), topupRange(500), topupRange(5000)], ['1mo', '1mo', '3mo', '6mo', '1y', '2y', '5y'], 'top-up range covers the gap since the stored last day');
  eq(planOhlcv({ tickers: ['1010.SR'], index: { v: 99, stocks: index.stocks }, latest, nowMs: now }).tasks[0].kind, 'backfill', 'plan: an index of another version is ignored');
}

// ════════ 4. file layout ════════
{
  const D = tradingDays('2024-12-20', '2026-01-05');
  const s = series(D, '2222');
  const o = makeOhlcvFile('2222.SR', s, { bf: '2026-01-05', updated: 1797000000000 });
  const txt = formatOhlcvFile(o);
  eq(JSON.parse(txt), o, 'file: formatted text parses back to the same object');
  const lines = txt.trimEnd().split('\n');
  eq([lines[0], lines.length], ['{"schema":1,"tk":"2222.SR","updated":1797000000000,"bf":"2026-01-05","n":' + D.length + ',', 1 + 6 * (1 + 3 + 1)], 'file: header line, then t o h l c v with one calendar year per line (2024 / 2025 / 2026)');
  const D2 = [...D, dOf('2026-01-06')];
  const l2 = formatOhlcvFile(makeOhlcvFile('2222.SR', series(D2, '2222'), { bf: '2026-01-05', updated: 1797000000001 })).trimEnd().split('\n');
  eq(l2.map((x, i) => (x === lines[i] ? 0 : 1)).reduce((a, b) => a + b, 0), 7, 'file: appending one day changes 7 lines (header + the last line of each of the 6 arrays) → tiny git diffs');
  const ext = { ...o, adj: s.c.map(() => 1) };
  eq([JSON.parse(formatOhlcvFile(ext)), formatOhlcvFile(ext).trimEnd().split('\n').length], [ext, 1 + 7 * 5], 'file: EXTENSIBLE — another array of the same length is written the same way');
  eq(JSON.parse(formatOhlcvFile(makeOhlcvFile('9999.SR', { t: [], o: [], h: [], l: [], c: [], v: [] }, { bf: '2026-01-05', updated: 1 }))),
     { schema: OHLCV_SCHEMA, tk: '9999.SR', updated: 1, bf: '2026-01-05', n: 0, t: [], o: [], h: [], l: [], c: [], v: [] }, 'file: empty series (new listing) is valid JSON');
  const ix = { v: INDEX_V, updated: 5, src: OHLCV_SRC, stats: { stocks: 2 }, stocks: { '2222.SR': rowFromSeries(s, { bf: 'x' }), '1010.SR': { n: 0, first: null, last: null } } };
  const it = formatOhlcvIndex(ix);
  eq([JSON.parse(it).stocks['2222.SR'], it.split('\n').filter(l => /^"\d{4}\.SR":/.test(l)).length, it.indexOf('"1010.SR"') < it.indexOf('"2222.SR"'), ix.stocks['2222.SR'].adv === advOf(s)], [ix.stocks['2222.SR'], 2, true, true], 'index: parseable, ONE STOCK PER LINE, sorted, rows carry adv');
  eq([sameContent(o, { ...o, updated: 9 }), sameContent(o, { ...o, bf: 'other' }), sameContent(o, { ...o, h: [...o.h.slice(0, -1), 1] }), sameContent(o, ext)], [true, false, false, false], 'sameContent: ignores updated; bf / any array value / extra arrays count');
}

// ════════ 5. updateOhlcv — mocked end-to-end (in-memory files, mocked Yahoo) ════════
const RANGE_D = { '1mo': 31, '3mo': 92, '6mo': 183, '1y': 366, '2y': 731, '5y': 1827 };
function mockYahoo(truth, nowMs, { fail = () => false, notFound = () => false, override = null } = {}) {
  const urls = [];
  const get = async url => {
    urls.push(url);
    const m = /\/chart\/([^?]+)\?range=(\w+)&interval=1d/.exec(url), tk = decodeURIComponent(m[1]), range = m[2];
    if (notFound(tk, url)) { const e = new Error('HTTP 404'); e.permanent = true; throw e; }
    if (fail(tk, url)) throw new Error('HTTP 500');
    if (override && override(tk, range)) return override(tk, range);
    const today = Math.floor((nowMs / 1000 + 3 * 3600) / DAY), from = today - RANGE_D[range];
    const days = (truth[tk] || []).filter(d => d >= from && d <= today);
    const vol = truth.vol || volOf, px = truth.px || pxOf;
    return chart(days, days.map(d => vol(tk, d)), { o: days.map(d => px(tk, d)), h: days.map(d => px(tk, d) + 1), l: days.map(d => px(tk, d) - 1), c: days.map(d => px(tk, d)) });
  };
  return { get, urls };
}
function memFiles() {
  const files = new Map();
  return { files, readFile: async tk => (files.has(tk) ? JSON.parse(files.get(tk)) : null),
           writeFile: async (tk, obj) => { files.set(tk, formatOhlcvFile(obj)); return { bytes: files.get(tk).length }; } };
}
const TK = ['1010.SR', '1020.SR', '1030.SR', '2222.SR'];
const truthTo = iso => Object.fromEntries(TK.map(tk => [tk, tradingDays('2021-06-01', iso)]));
const closesTo = iso => Object.fromEntries(TK.map(tk => [tk, { t: tradingDays('2021-06-17', iso).map(ts07) }]));
{
  const fs = memFiles(), sleeps = [];
  // RUN 1 — Monday 2026-12-14 after the close, nothing stored yet → every stock BACKFILLED (5 years) once
  const now1 = atRiyadh('2026-12-14', 16);
  const Y1 = mockYahoo(truthTo('2026-12-14'), now1);
  const r1 = await updateOhlcv({ tickers: [...TK, 'SPY'], index: null, closes: closesTo('2026-12-14'), ...fs, get: Y1.get, sleep: async ms => sleeps.push(ms), nowMs: now1, clock: () => now1 });
  eq([r1.stats.run.backfilled, r1.stats.run.toppedUp, r1.wrote.length, r1.stats.run.requests, r1.indexChanged], [4, 0, 4, 4, true], 'run 1: four stocks backfilled, four files written, one request each');
  eq(Y1.urls.every(u => /range=5y&interval=1d/.test(u) && u.includes('query1')), true, 'run 1: backfill = range=5y on query1');
  eq(sleeps, [PACE_MS, PACE_MS, PACE_MS], `run 1: polite — ${PACE_MS} ms between requests, one at a time`);
  const f1 = JSON.parse(fs.files.get('1010.SR'));
  const exp5y = tradingDays('2021-06-01', '2026-12-14').filter(d => d >= dOf('2026-12-14') - 1827);
  eq([f1.schema, f1.tk, f1.bf, f1.n, f1.t.length, f1.h.length, dayISO(riyadhDay(f1.t[0])), dayISO(riyadhDay(f1.t[f1.t.length - 1])), f1.h[5] === rp(pxOf('1010', exp5y[5]) + 1)],
     [1, '1010.SR', '2026-12-14', exp5y.length, exp5y.length, exp5y.length, dayISO(exp5y[0]), '2026-12-14', true], 'run 1: file = 5 years of daily OHLCV, bf marker set');
  eq(r1.index.stocks['1010.SR'], { n: exp5y.length, first: dayISO(exp5y[0]), last: '2026-12-14', adv: advOf(f1), bf: '2026-12-14', top: '2026-12-14' }, 'run 1: index row (n / first / last / adv / bf / top)');
  eq([r1.index.v, r1.index.src, r1.index.stats.stocks, r1.index.stats.days, r1.index.stats.backfilled], [1, OHLCV_SRC, 4, 4 * exp5y.length, 4], 'run 1: index header + stats');
  eq(/^ohlcv: 4 stocks stored \(.+\) · this run: 4 backfilled, 0 topped up \(4 files changed/.test(describeOhlcv(r1, 123456)), true, 'run 1: one summary line for the log');
  const snap1 = new Map(fs.files);

  // RUN 1b — same evening, 2 h later: nothing to do → no request, nothing written, index unchanged
  const now1b = now1 + 2 * 36e5, Y1b = mockYahoo(truthTo('2026-12-14'), now1b);
  const r1b = await updateOhlcv({ tickers: TK, index: r1.index, closes: closesTo('2026-12-14'), ...fs, get: Y1b.get, nowMs: now1b, clock: () => now1b });
  eq([Y1b.urls.length, r1b.wrote.length, r1b.indexChanged, r1b.index === r1.index], [0, 0, false, true], 'run 1b: same day again → 0 requests, nothing written, index not rewritten');

  // RUN 2 — Tuesday after the close: one new day in the snapshot → TOP-UP (1 month), never another backfill
  const now2 = atRiyadh('2026-12-15', 16);
  const T2 = truthTo('2026-12-15');
  T2.vol = (tk, d) => (tk === '1020.SR' && d === dOf('2026-12-14') ? 4242 : volOf(tk, d));   // Yahoo's final figure for yesterday differs
  const Y2 = mockYahoo(T2, now2);
  const r2 = await updateOhlcv({ tickers: TK, index: r1.index, closes: closesTo('2026-12-15'), ...fs, get: Y2.get, nowMs: now2, clock: () => now2 });
  eq([r2.stats.run.backfilled, r2.stats.run.toppedUp, r2.stats.run.newDays, r2.wrote.length], [0, 4, 4, 4], 'run 2: four top-ups, one new day each');
  eq(Y2.urls.every(u => /range=1mo&/.test(u)), true, 'run 2: top-ups ask for 1 month only — the 5-year history is never downloaded again');
  const f2 = JSON.parse(fs.files.get('1020.SR'));
  eq([f2.n, f2.bf, f2.t[0] === JSON.parse(snap1.get('1020.SR')).t[0], f2.v[f2.v.length - 2], dayISO(riyadhDay(f2.t[f2.t.length - 1]))],
     [exp5y.length + 1, '2026-12-14', true, 4242, '2026-12-15'], 'run 2: stored history kept, bf unchanged, yesterday replaced by Yahoo\'s final bar, today appended');
  eq(r2.index.stocks['2222.SR'].top, '2026-12-15', 'run 2: top-up date recorded');

  // RUN 2b — Wednesday 12:00 Riyadh (intraday) → nothing fetched
  const now2b = atRiyadh('2026-12-16', 12), Y2b = mockYahoo(truthTo('2026-12-16'), now2b);
  const r2b = await updateOhlcv({ tickers: TK, index: r2.index, closes: closesTo('2026-12-16'), ...fs, get: Y2b.get, nowMs: now2b, clock: () => now2b });
  eq([Y2b.urls.length, r2b.stats.skip.current + r2b.stats.skip.today], [0, 4], 'run 2b: during trading hours nothing is fetched (today\'s bar is not final)');

  // RUN 3 — Wednesday after the close, Yahoo DOWN → files untouched, stocks marked to retry later
  const now3 = atRiyadh('2026-12-16', 16);
  const before3 = new Map(fs.files);
  const Y3 = mockYahoo(truthTo('2026-12-16'), now3, { fail: () => true });
  const r3 = await updateOhlcv({ tickers: TK, index: r2.index, closes: closesTo('2026-12-16'), ...fs, get: Y3.get, nowMs: now3, clock: () => now3 });
  eq([r3.stats.run.failed, r3.wrote.length, Y3.urls.length, [...fs.files].every(([k, v]) => before3.get(k) === v)], [4, 0, 8, true], 'run 3: Yahoo down → 4 failed (query1 + query2 each), NO file written or shrunk');
  eq([r3.index.stocks['1010.SR'].try, r3.index.stocks['1010.SR'].fails, r3.index.stocks['1010.SR'].n, r3.indexChanged], [now3, 1, exp5y.length + 1, true], 'run 3: index keeps n / last, records try + fails');
  const r3b = await updateOhlcv({ tickers: TK, index: r3.index, closes: closesTo('2026-12-16'), ...fs, get: mockYahoo(truthTo('2026-12-16'), now3 + 36e5).get, nowMs: now3 + 36e5, clock: () => now3 + 36e5 });
  eq([r3b.stats.run.requests, r3b.stats.skip.retry], [0, 4], 'run 3b: 1 h after a failure → not asked again yet');
  const now3c = now3 + RETRY_MS + 60e3, Y3c = mockYahoo(truthTo('2026-12-16'), now3c);
  const r3c = await updateOhlcv({ tickers: TK, index: r3.index, closes: closesTo('2026-12-16'), ...fs, get: Y3c.get, nowMs: now3c, clock: () => now3c });
  eq([r3c.stats.run.toppedUp, r3c.stats.run.newDays, r3c.index.stocks['1010.SR'].try, r3c.index.stocks['1010.SR'].fails], [4, 4, undefined, undefined], 'run 3c: retried after 3 h → topped up, failure markers cleared');
  eq(Y3c.urls.every(u => /range=1mo/.test(u)), true, 'run 3c: still a top-up (bf marker survives a failed run)');

  // LOST INDEX — rows rebuilt from the files (their own bf), NO re-download
  const now4 = now3c + 36e5, Y4 = mockYahoo(truthTo('2026-12-16'), now4);
  const r4 = await updateOhlcv({ tickers: TK, index: null, closes: closesTo('2026-12-16'), ...fs, get: Y4.get, nowMs: now4, clock: () => now4 });
  eq([Y4.urls.length, r4.indexChanged, r4.index.stocks['1030.SR'].bf, r4.index.stocks['1030.SR'].n], [0, true, '2026-12-14', exp5y.length + 2], 'lost index: rebuilt from the files (bf kept), 0 requests');

  // FILE DELETED while the index says backfilled → restored with a backfill (the only re-download)
  fs.files.delete('1020.SR');
  const now5 = atRiyadh('2026-12-17', 16), Y5 = mockYahoo(truthTo('2026-12-17'), now5);
  const r5 = await updateOhlcv({ tickers: TK, index: r3c.index, closes: closesTo('2026-12-17'), ...fs, get: Y5.get, nowMs: now5, clock: () => now5 });
  eq([Y5.urls.filter(u => /1020\.SR\?range=5y/.test(u)).length, Y5.urls.filter(u => /range=5y/.test(u)).length, r5.stats.run.backfilled, JSON.parse(fs.files.get('1020.SR')).n > 1000],
     [1, 1, 1, true], 'file deleted → that stock restored with a 5-year backfill; the others only topped up');

  // UNREADABLE file (corrupt / locked) → skipped, never overwritten
  const keep = fs.files.get('1030.SR');
  const now6 = atRiyadh('2026-12-20', 16), Y6 = mockYahoo(truthTo('2026-12-20'), now6);
  const r6 = await updateOhlcv({ tickers: TK, index: r5.index, closes: closesTo('2026-12-20'), readFile: async tk => { if (tk === '1030.SR') throw new Error('locked'); return fs.readFile(tk); },
    writeFile: fs.writeFile, get: Y6.get, nowMs: now6, clock: () => now6 });
  eq([fs.files.get('1030.SR') === keep, r6.failed.includes('1030.SR'), Y6.urls.some(u => u.includes('1030.SR')), r6.stats.run.toppedUp], [true, true, false, 3], 'unreadable file: left exactly as it is (no request for it), the others topped up');
}
{
  const tks = Array.from({ length: 10 }, (_, i) => `${2000 + i}.SR`);
  const now = atRiyadh('2026-12-14', 16), fs = memFiles();
  const Y = mockYahoo({}, now, { fail: () => true });
  const r = await updateOhlcv({ tickers: tks, index: null, closes: null, ...fs, get: Y.get, nowMs: now, clock: () => now });
  eq([r.stats.run.failed, r.stats.run.left, /6 stocks failed in a row/.test(r.stats.run.stopped), fs.files.size], [MAX_STREAK, 10 - MAX_STREAK, true, 0], `${MAX_STREAK} failures in a row → stop, ${10 - MAX_STREAK} left for the next run`);
  const Yn = mockYahoo({}, now, { notFound: () => true });
  const rn = await updateOhlcv({ tickers: tks, index: null, closes: null, ...fs, get: Yn.get, nowMs: now, clock: () => now });
  eq([rn.stats.run.failed, rn.stats.run.left, Yn.urls.length], [10, 0, 10], '404 (unknown to Yahoo) → failed, no query2 retry, does not stop the step');
  let t = now;
  const Yb = mockYahoo(Object.fromEntries(tks.map(tk => [tk, tradingDays('2026-01-01', '2026-12-14')])), now);
  const rb = await updateOhlcv({ tickers: tks, index: null, closes: null, ...fs, get: async u => { t += 60e3; return Yb.get(u); }, nowMs: now, clock: () => t, budgetMs: 3.5 * 60e3 });
  eq([rb.stats.run.backfilled, rb.stats.run.left, rb.stats.run.stopped], [4, 6, 'time budget'], 'time budget: no new request after it, the rest left for the next run');
}
{
  const now = atRiyadh('2026-12-14', 16), fs = memFiles();
  const short = tradingDays('2026-11-15', '2026-12-14');
  const Ys = mockYahoo({}, now, { override: () => chart(short, short.map(() => 5)) });
  const rs = await updateOhlcv({ tickers: ['4030.SR'], index: null, closes: { '4030.SR': { t: tradingDays('2022-01-02', '2026-12-14').map(ts07) } }, ...fs, get: Ys.get, nowMs: now, clock: () => now });
  eq([rs.stats.run.backfilled, rs.stats.run.failed, fs.files.has('4030.SR'), rs.index.stocks['4030.SR'].bf], [0, 1, false, undefined], 'backfill: a reply far shorter than the stock\'s price history is not accepted (no permanent marker)');
  const Yn = mockYahoo({ '4400.SR': tradingDays('2026-12-01', '2026-12-14') }, now);
  const rn = await updateOhlcv({ tickers: ['4400.SR', '4401.SR'], index: null, closes: { '4400.SR': { t: tradingDays('2026-12-01', '2026-12-14').map(ts07) } }, ...fs, get: Yn.get, nowMs: now, clock: () => now });
  eq([rn.stats.run.backfilled, rn.index.stocks['4400.SR'].n, rn.index.stocks['4401.SR'].n, rn.index.stocks['4401.SR'].bf], [2, 10, 0, '2026-12-14'], 'backfill: a new listing\'s short history (and one with no bars yet) is accepted — later days by top-up');
  const Yw = mockYahoo({}, now, { override: () => chart([0, 7, 14, 21].map(k => dOf('2026-11-01') + k), [1, 2, 3, 4], { gran: '1wk' }) });
  const rw = await updateOhlcv({ tickers: ['4500.SR'], index: null, closes: null, ...fs, get: Yw.get, nowMs: now, clock: () => now });
  eq([rw.stats.run.failed, fs.files.has('4500.SR')], [1, false], 'a weekly (not daily) reply is rejected → failed, nothing stored');
  // Yahoo applied a 1-for-3 consolidation (prices × 3, volumes ÷ 3 before 2026-12-10) → stored older days follow on the next top-up
  const D = tradingDays('2026-06-01', '2026-12-14');
  const prevF = makeOhlcvFile('1120.SR', series(D, '1120', { o: () => 10, h: () => 11, l: () => 9, c: () => 10, v: () => 3000 }), { bf: '2026-06-01', updated: 1 });
  fs.files.set('1120.SR', formatOhlcvFile(prevF));
  const now2 = atRiyadh('2026-12-15', 16), D2 = tradingDays('2026-06-01', '2026-12-15'), sp = dOf('2026-12-10');
  const Yr = mockYahoo({ '1120.SR': D2, vol: (tk, d) => (d < sp ? 1000 : 3000), px: (tk, d) => (d < sp ? 30 : 10) }, now2);
  const rr = await updateOhlcv({ tickers: ['1120.SR'], index: { v: 1, stocks: { '1120.SR': rowFromSeries(prevF, { bf: '2026-06-01', top: '2026-12-14' }) } }, closes: { '1120.SR': { t: D2.map(ts07) } }, ...fs, get: Yr.get, nowMs: now2, clock: () => now2 });
  const fr = JSON.parse(fs.files.get('1120.SR'));
  eq([rr.stats.run.rescaled, fr.c[0], fr.h[0], fr.v[0], fr.c[fr.c.length - 1], fr.n], [1, 30, 33, 1000, 10, D2.length], 'split basis changed → stored older days put on Yahoo\'s new basis (prices ×3, volumes ÷3), nothing lost');
}

// ════════ 6. real files through data_crypto (plain one-year-per-line layout; encrypted envelope) ════════
{
  const dir = mkdtempSync(join(tmpdir(), 'tasi-ohlcv-'));
  try {
    const D = tradingDays('2025-12-01', '2026-02-10');
    const o = makeOhlcvFile('1120.SR', series(D, '1120'), { bf: '2026-02-10', updated: 7 });
    const p = join(dir, '1120.json');
    writeDataJSON(p, o, { format: formatOhlcvFile, env: {}, quiet: true });
    eq([readFileSync(p, 'utf8') === formatOhlcvFile(o), readPrevSnapshot(p, '')], [true, o], 'writeDataJSON(format) plain → the one-year-per-line text; readPrevSnapshot reads it back');
    writeDataJSON(p, { a: 1 }, { env: {}, quiet: true });
    eq(readFileSync(p, 'utf8'), '{"a":1}', 'writeDataJSON without format → JSON.stringify exactly as before');
    const PASS = 'ohlcv test passphrase';
    writeDataJSON(p, o, { format: formatOhlcvFile, env: { DATA_ENCRYPT: '1', DATA_KEY: PASS } });
    eq([isEnvelope(JSON.parse(readFileSync(p, 'utf8'))), readFileSync(p, 'utf8').includes('"1120.SR"'), readPrevSnapshot(p, PASS)], [true, false, o], 'encryption ON → envelope (format ignored, no plaintext on disk), opened with the passphrase');
    eq(readPrevSnapshot(join(dir, 'none.json'), PASS), null, 'missing file → null (first run)');
    writeFileSync(join(dir, 'bad.json'), '{oops');
    let code = null; try { readPrevSnapshot(join(dir, 'bad.json'), PASS); } catch (e) { code = e.code; }
    eq(code, 'DATA_UNREADABLE', 'corrupt file → throws (the job skips that stock instead of overwriting it)');
    const now = atRiyadh('2026-12-14', 16), Y = mockYahoo({ '2222.SR': tradingDays('2021-06-01', '2026-12-14') }, now);
    const fileOf = tk => join(dir, ohlcvFileName(tk));
    const io = { readFile: tk => readPrevSnapshot(fileOf(tk), ''), writeFile: (tk, obj) => writeDataJSON(fileOf(tk), obj, { format: formatOhlcvFile, env: {}, quiet: true }) };
    const r = await updateOhlcv({ tickers: ['2222.SR'], index: null, closes: null, ...io, get: Y.get, nowMs: now, clock: () => now });
    writeDataJSON(join(dir, 'index.json'), r.index, { format: formatOhlcvIndex, env: {}, quiet: true });
    const bytes = readFileSync(fileOf('2222.SR')).length;
    eq([readPrevSnapshot(join(dir, 'index.json'), '').stocks['2222.SR'].bf, readPrevSnapshot(fileOf('2222.SR'), '').n > 1200, bytes > 30e3 && bytes < 80e3], [true && '2026-12-14', true, true], `real files: stock file (${(bytes / 1024).toFixed(0)} KB for 5 years) + index written and read back`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ════════ 7. job + workflow wiring (source checks) ════════
{
  const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
  eq(/import \{[^}]*updateOhlcv[^}]*\} from '\.\/lib\/ohlcv\.mjs'/.test(job), true, 'job imports updateOhlcv from the lib');
  const iSnap = job.indexOf("writeDataJSON(join(ROOT, 'data', 'market_snapshot.json'), snapshot)"), iRun = job.indexOf('await updateOhlcvStep(');
  eq(iSnap > 0 && iRun > iSnap, true, 'job: the OHLCV step runs AFTER the market snapshot is written (it can never delay or block it)');
  const step = job.slice(job.indexOf('async function updateOhlcvStep('), iRun);
  eq([/readPrevSnapshot\(idxPath\)/.test(step), /readFile: tk => readPrevSnapshot\(fileOf\(tk\)\)/.test(step), /writeDataJSON\(fileOf\(tk\), obj, \{ format: formatOhlcvFile \}\)/.test(step),
      /if \(r\.indexChanged\) writeDataJSON\(idxPath, r\.index, \{ format: formatOhlcvIndex \}\)/.test(step), /catch \(e\) \{\s*console\.warn\(`ohlcv: \$\{e\.message\} — stored files kept unchanged`\)/.test(step),
      /console\.log\(describeOhlcv\(r, bytes\)\)/.test(step), /get: url => fetchJSON\(url, UA, 1, 15000\)/.test(step), /join\(ROOT, 'data', 'ohlcv'\)/.test(step)],
     [true, true, true, true, true, true, true, true], 'job: index + every stock file through readPrevSnapshot / writeDataJSON (encryption switch), never fatal, one log line, one try per host');
  eq(/await updateOhlcvStep\(tickers\.filter\(t => !delisted\.includes\(t\)\), closes\)/.test(job), true, 'job: page ∪ discovered tickers minus delisted; merged closes give the latest complete day');
  eq(/snapshot = \{[^}]*ohlcv/.test(job), false, 'job: the market snapshot itself is unchanged (no OHLCV inside it)');
  const wf = readFileSync(join(ROOT, '.github', 'workflows', 'market-data.yml'), 'utf8');
  eq([/- 'scripts\/lib\/ohlcv\.mjs'/.test(wf), /if \[ -d data\/ohlcv \]; then git add data\/ohlcv; fi/.test(wf), /timeout-minutes: 15/.test(wf)], [true, true, true], 'workflow: lib in the push trigger, data/ohlcv committed, 15-min timeout (OHLCV budget 5 min)');
  // data/ohlcv is created by the runner job (first run 2026-12-14). When it exists, it must be the job's own layout: an index plus
  // one file per stock code (never a fixture or a single big file).
  { const dir = join(ROOT, 'data', 'ohlcv');
    if (existsSync(dir)) { const names = readdirSync(dir); eq([names.includes('index.json'), names.every(n => n === 'index.json' || n === 'TASI.json' || /^\d{4}\.json$/.test(n))], [true, true], 'data/ohlcv (written by the runner job): index.json + one <CODE>.json per stock (+ TASI.json, the index bars) only'); }
    else eq(true, true, 'data/ohlcv not created yet — the first runner job creates it'); }
  { const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8'); eq([/const DATA = \[[^\]]*ohlcv/.test(sw), /if \(p\.includes\('\/data\/ohlcv\/'\)\) return;/.test(sw)], [false, true], 'service worker neither precaches nor stores OHLCV files (the page keeps its own copy)'); }
  // nothing that scores reads the new files
  for (const f of ['scripts/build_signals.mjs', 'scripts/run_backtest.mjs', 'scripts/lib/paper.mjs', 'scripts/lib/signals_diff.mjs'])
    eq(/ohlcv/i.test(readFileSync(join(ROOT, f), 'utf8')), false, `${f} does not read OHLCV`);
}

// ════════ 8. dashboard: pure helpers, candles, Drive-cache merge, the per-stock loader (vm, mocked Cache Storage / fetch) ════════
{
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  const extract = name => {
    const sig = `function ${name}(`; let start = html.indexOf(sig);
    if (start < 0) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
    if (html.slice(start - 6, start) === 'async ') start -= 6;
    const b = html.indexOf('{', html.indexOf(')', start)); let depth = 0;
    for (let i = b; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1); }
    throw new Error(`unbalanced braces extracting ${name}`);
  };
  const store = new Map(), fetchLog = [];
  let reply = () => ({ status: 404, body: '' });
  const cachesMock = { open: async name => ({
    match: async k => { const e = store.get(name + '|' + k); return e ? new Response(e.body, { headers: e.headers }) : undefined; },
    put: async (k, r) => { store.set(name + '|' + k, { body: await r.text(), headers: Object.fromEntries(r.headers) }); } }) };
  const lsStore = new Map();
  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error() {} }, Response, Map, WeakMap, Date, JSON, Math, Number, Promise, AbortSignal, URL, Object, Array,
    crypto: globalThis.crypto, DecompressionStream: globalThis.DecompressionStream, TextEncoder, TextDecoder, atob: globalThis.atob,
    location: { href: 'https://example.test/Tasi-Dashboard/TASI_Dashboard.html' }, caches: cachesMock,
    localStorage: { getItem: k => (lsStore.has(k) ? lsStore.get(k) : null), setItem: (k, v) => lsStore.set(k, String(v)) },
    fetch: async (u, o) => { fetchLog.push({ u, h: { ...(o && o.headers || {}) }, cache: o && o.cache }); const r = reply(u, o); return new Response(r.status === 304 ? null : r.body, { status: r.status, headers: r.headers || {} }); },
  });
  for (const re of [/^const _OHLCV_CACHE=[^;\n]+;/m, /^const _ohlcvMem=[^;\n]+;/m, /^const _ohlcvDay=[^;\n]+;/m, /^const _ohlcvAlignMemo=[^;\n]+;/m, /^let _ohlcvIdx=[^;\n]+;/m,
                    /^const _OHLCV_GD_NAME=[^;\n]+;/m, /^const _ohlcvGd=[^\n]+;/m, /^const _DATA_KEY_LS = [^;\n]+;/m, /^const _dataKeyCache = [^;\n]+;/m, /^const _LIQ_THIN_SAR = [^;\n]+;/m]) {
    const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
    vm.runInContext(m[0].replace(/^(const|let) /, 'var '), ctx);
  }
  vm.runInContext('var GD_TOKEN = null;', ctx);
  for (const fn of ['_ohlcvCode', '_ohlcvNeedRefresh', '_ohlcvOk', '_ohlcvParse', '_ohlcvPut', '_ohlcvGetFile', '_ohlcvLoad', '_ohlcvIndexLoad', '_ohlcvAdv', '_ohlcvAlign',
                    '_chartVolumes', '_chartHL', '_candlesFor', '_candleUnit', '_candleAgg', '_ohlcvCacheMerge', '_liqInfo', '_liqTxt', '_liqShort',
                    '_isDataEnvelope', '_dataKeyNorm', '_dataKeyGet', '_b64ToBytes', '_dataDecrypt'])
    vm.runInContext(extract(fn), ctx);
  const R = s => vm.runInContext(s, ctx);
  // refresh rule (pure)
  const need = R('_ohlcvNeedRefresh');
  const now = atRiyadh('2026-12-15', 18), lastClose = ts07(dOf('2026-12-15'));
  eq(need(null, now, lastClose), true, 'device copy: none → download');
  eq(need({ fetchedAt: atRiyadh('2026-12-15', 9), lastSec: ts07(dOf('2026-12-14')) }, now, lastClose), false, 'device copy: fetched TODAY (Riyadh) → no download, even if a day behind (at most once a day)');
  eq(need({ fetchedAt: atRiyadh('2026-12-14', 20), lastSec: ts07(dOf('2026-12-15')) }, now, lastClose), false, 'device copy: from yesterday but already reaching the stock\'s last close day → no download');
  eq(need({ fetchedAt: atRiyadh('2026-12-14', 20), lastSec: ts07(dOf('2026-12-14')) }, now, lastClose), true, 'device copy: from yesterday and behind the last close → refresh (conditional request)');
  eq(need({ fetchedAt: atRiyadh('2026-12-08', 20), lastSec: ts07(dOf('2026-12-15')) }, now, lastClose), true, 'device copy: 7 days old → refresh even when complete (Yahoo corrections / split basis)');
  eq([need({ fetchedAt: atRiyadh('2026-12-14', 23, 30), lastSec: 1 }, atRiyadh('2026-12-15', 0, 30), lastClose), need({ fetchedAt: atRiyadh('2026-12-15', 0, 10), lastSec: 1 }, atRiyadh('2026-12-15', 23, 50), lastClose)],
     [true, false], 'device copy: the day turns at Riyadh midnight (UTC+3), not UTC');
  eq([need({ fetchedAt: atRiyadh('2026-12-15', 1), lastSec: 0 }, now, 0), need({ fetchedAt: atRiyadh('2026-12-14', 22), lastSec: 0 }, now, 0)], [false, true], 'index copy: refreshed once a day');
  // alignment by Riyadh day
  const ts = [dOf('2026-12-13'), dOf('2026-12-14'), dOf('2026-12-15')].map(ts07);
  const S = { t: [ts[0], ts[2]], o: [9, 31], h: [11, 33], l: [8, 29], c: [10, 30], v: [100, 300], updated: 5 };
  const align = R('_ohlcvAlign');
  eq(align(S, ts), { o: [9, null, 31], h: [11, null, 33], l: [8, null, 29], c: [10, null, 30], v: [100, null, 300] }, 'align: by Riyadh day, null where the file has no such day');
  eq([align(S, ts) === align(S, ts), align(S, [...ts, ts07(dOf('2026-12-16'))]).v], [true, [100, null, 300, null]], 'align: memoised; recomputed when the closes grow');
  // what the chart draws: own arrays win when aligned, else the file
  R('_ohlcvMem.set("1120.SR", ' + JSON.stringify(S) + ');');
  const cv = R('_chartVolumes'), hl = R('_chartHL');
  eq(cv({ ticker: '1120.SR', closes: [1, 1, 1], timestamps: ts, volumes: [7, 8, 9] }), [7, 8, 9], 'volumes: the stock\'s own (aligned 1:1 with its closes) still win');
  eq(cv({ ticker: '1120.SR', closes: [1, 1, 1], timestamps: ts }), [100, null, 300], 'volumes: no own → the server file aligned by day');
  eq(cv({ ticker: '2222.SR', closes: [1, 1, 1], timestamps: ts, volumes: [7, 8] }), [7, 8], 'volumes: no server file → exactly as before');
  eq(hl({ ticker: '1120.SR', closes: [20, 25, 60], timestamps: ts }), { h: [22, 25, 66], l: [16, 25, 58] }, 'highs/lows for Stochastic + ATR: the file\'s put on the stored closes\' basis (k = close ÷ file close); a missing day → close');
  eq(hl({ ticker: '1120.SR', closes: [1, 1, 1], timestamps: ts, highs: [2, 2, 2], lows: [0.5, 0.5, 0.5] }), { h: [2, 2, 2], l: [0.5, 0.5, 0.5] }, 'highs/lows: the stock\'s own (↓ Load OHLCV) still win');
  eq(hl({ ticker: '2222.SR', closes: [1, 1, 1], timestamps: ts }), { h: [], l: [] }, 'highs/lows: nothing → empty (the old "Load OHLCV" path)');
  // candles on the repaired line
  const cf = R('_candlesFor');
  const A1 = { o: [9, null, 31], h: [11, null, 33], l: [8, null, 29], c: [10, null, 30] };
  const c1 = cf([10, 12, 30], A1);
  eq([c1[0], c1[1], c1[2]], [{ o: 9, h: 11, l: 8, c: 10 }, null, { o: 31, h: 33, l: 29, c: 30 }], 'candles: the file\'s bars when the line equals the file\'s close; a day without OHLC → null (the line shows it)');
  const c2 = cf([40, 12, 30], A1);   // the repaired line is 4× the file's close that day (a split Yahoo did not apply)
  eq([c2[0].o, c2[0].h, c2[0].l, c2[0].c], [36, 44, 32, 40], 'candles: scaled by repaired close ÷ file close → no jump at an unapplied split; close = the line');
  eq(cf([10], { o: [12], h: [11], l: [8], c: [10] })[0], { o: 12, h: 12, l: 8, c: 10 }, 'candles: high / low always contain open and close');
  // period + aggregation
  const unit = R('_candleUnit');
  eq([unit(21, 350), unit(126, 350), unit(252, 350), unit(504, 350), unit(1260, 350), unit(252, 1100), unit(504, 1100), unit(1260, 1100)],
     ['day', 'day', 'day', 'week', 'month', 'day', 'week', 'week'], 'candle period: one candle per DAY for every range up to 1 year (owner: 1Y must be daily), weekly for 2 years, monthly for 5 years on a phone (weekly on a wide screen)');
  const days = tradingDays('2026-11-01', '2026-11-30'), tsd = days.map(ts07);
  const cd = days.map((d, i) => ({ o: 10 + i, h: 12 + i, l: 9 + i, c: 11 + i }));
  const agg = R('_candleAgg');
  const w = agg(cd, tsd, 'week');
  const wk = w.cand.filter(Boolean);
  eq([wk.length, w.span, wk[0].o, wk[0].c, wk[0].h, wk[0].l, w.cand.indexOf(wk[0])], [5, 5, 10, 15, 16, 9, 2], 'weekly candles: Sun–Thu weeks — open of the first day, close of the last, high/low of the week, drawn on the middle day');
  const mo = agg(cd, tsd, 'month').cand.filter(Boolean);
  eq([mo.length, mo[0].o, mo[0].c, mo[0].h, mo[0].l], [1, 10, 11 + days.length - 1, 12 + days.length - 1, 9], 'monthly candle: the whole calendar month');
  eq(agg(cd, tsd, 'day').cand === cd, true, 'daily: unchanged');
  // Drive cache merge (pure)
  const merge = R('_ohlcvCacheMerge');
  const F = (u, n) => ({ schema: 1, tk: 'X', updated: u, t: Array(n).fill(1), c: Array(n).fill(1) });
  const a = { v: 1, savedAt: 9, index: { updated: 5, stocks: {} }, stocks: { '1010.SR': F(10, 5), '1020.SR': F(10, 5) } };
  const b = { stocks: { '1010.SR': F(12, 5), '1020.SR': F(8, 9), '1030.SR': F(1, 1), bad: { t: [1] } }, index: { updated: 4, stocks: {} } };
  const mm = merge(a, b);
  eq([mm.changed, mm.out.stocks['1010.SR'].updated, mm.out.stocks['1020.SR'].updated, !!mm.out.stocks['1030.SR'], 'bad' in mm.out.stocks, mm.out.index.updated, mm.out.savedAt],
     [true, 12, 10, true, false, 5, 9], 'Drive cache merge: per stock the newer `updated` wins, new stocks added, broken entries ignored, newer index kept');
  eq(merge(a, { stocks: { '1010.SR': F(10, 5) } }).changed, false, 'Drive cache merge: nothing newer → unchanged (no upload)');
  eq(merge(a, { stocks: { '1010.SR': F(10, 6) } }).out.stocks['1010.SR'].t.length, 6, 'Drive cache merge: same `updated` → the one with more days');
  eq(merge(null, b).out.stocks['1010.SR'].updated, 12, 'Drive cache merge: no Drive copy yet → everything new');
  // loader: memory → device copy → at most once a day from the server (conditional request)
  const fileObj = makeOhlcvFile('2222.SR', { t: ts, o: [5, 6, 7], h: [6, 7, 8], l: [4, 5, 6], c: [5, 6, 7], v: [50, 60, 70] }, { bf: '2026-12-15', updated: 1 });
  const fileText = formatOhlcvFile(fileObj);
  reply = () => ({ status: 200, body: fileText, headers: { ETag: '"abc"', 'Last-Modified': 'Mon, 14 Dec 2026 16:00:00 GMT' } });
  const load = R('_ohlcvLoad');
  const x1 = await load('2222.SR', lastClose);
  eq([x1.v, x1.h, fetchLog.length, fetchLog[0].u, fetchLog[0].cache], [[50, 60, 70], [6, 7, 8], 1, 'data/ohlcv/2222.json', 'no-store'], 'loader: first use → ONE request for this stock\'s file only');
  await load('2222.SR', lastClose);
  eq(fetchLog.length, 1, 'loader: same session → memory, no request');
  const key = 'tasi-ohlcv-v1|https://example.test/Tasi-Dashboard/data/ohlcv/2222.json';
  eq([store.has(key), store.get(key).headers['x-tasi-etag'], Number(store.get(key).headers['x-tasi-fetched']) > 0], [true, '"abc"', true], 'loader: device copy kept in Cache Storage with its ETag and download time');
  R('_ohlcvMem.clear()');
  eq([(await load('2222.SR', lastClose)).v, fetchLog.length], [[50, 60, 70], 1], 'loader: next app start, copy from today → used, NO request');
  R('_ohlcvMem.clear()');
  store.get(key).headers['x-tasi-fetched'] = String(Date.now() - 2 * 86400e3);
  reply = () => ({ status: 304 });
  const x3 = await load('2222.SR', ts07(dOf('2026-12-16')));   // the stock has a close newer than the copy
  eq([x3.v, fetchLog.length, fetchLog[1].h['If-None-Match'], Number(store.get(key).headers['x-tasi-fetched']) > Date.now() - 60e3], [[50, 60, 70], 2, '"abc"', true], 'loader: once a day at most, with If-None-Match → 304 = copy kept, download date moved');
  R('_ohlcvMem.clear()');
  store.get(key).headers['x-tasi-fetched'] = String(Date.now() - 9 * 86400e3);
  reply = () => { throw new Error('offline'); };
  eq((await load('2222.SR', lastClose)).v, [50, 60, 70], 'loader: offline → the device copy');
  reply = () => ({ status: 404, body: 'nope' });
  const n0 = fetchLog.length;
  eq([await load('1010.SR', lastClose), await load('1010.SR', lastClose), fetchLog.length - n0], [null, null, 1], 'loader: 404 → null, asked once per session (the chart behaves as before)');
  eq(await load('SPY', lastClose), null, 'loader: not a Tadawul code → nothing fetched');
  const PASS = 'device passphrase';
  lsStore.set('tasi_data_key', PASS);
  reply = () => ({ status: 200, body: JSON.stringify(encryptJSON(fileObj, PASS, { iter: 10000 })) });
  eq((await load('4030.SR', lastClose)).c, [5, 6, 7], 'loader: an encrypted file opens with the data passphrase (same envelope as the snapshots)');
  lsStore.set('tasi_data_key', 'wrong'); R('_dataKeyCache.clear()');
  eq(await load('4031.SR', lastClose), null, 'loader: wrong passphrase → no OHLCV (chart as before), no error');
  // liquidity: index adv first (loaded lazily once), else the quote's 3-month volume × price
  const ixObj = { v: 1, updated: 3, stocks: { '1120.SR': { n: 9, adv: 1500000 }, '2222.SR': { n: 9, adv: 9e8 } } };
  reply = () => ({ status: 200, body: JSON.stringify(ixObj) });
  const liq = R('_liqInfo'), d1 = { ticker: '1120.SR', avgVolume3M: 1e6, price: 10 };
  const nIx = fetchLog.length;
  eq(liq(d1), { val: 1e7, thin: false, src: 'quote' }, 'liquidity: before the index arrives → 3-month volume × price (as before)');
  await R('_ohlcvIndexLoad()');
  eq([liq(d1), fetchLog.length - nIx, fetchLog[fetchLog.length - 1].u], [{ val: 1500000, thin: true, src: 'adv' }, 1, 'data/ohlcv/index.json'], 'liquidity: index adv (Σ close × volume, 63 sessions) once loaded — one request for the index');
  eq(/avg daily traded value \(3 months\) about SAR 1\.5 m/.test(R('_liqShort')(d1)), true, 'liquidity note says "avg daily traded value (3 months)"');
  liq({ ticker: '2222.SR' }); eq(fetchLog.length - nIx, 1, 'liquidity: the index is loaded once per session');
  // source rules
  const callers = name => [...new Set([...html.matchAll(new RegExp('(?<!function )' + name + '\\(', 'g'))].map(m => { const fn = [...html.slice(0, m.index).matchAll(/function (\w+)\(/g)].pop(); return fn ? fn[1] : '?'; }))].sort();
  eq(callers('_ohlcvLoad'), ['_chartNeedOhlcv', '_ohlcvGdCopyAll', 'drawChart', 'drawTASIChart'], 'page: a file is loaded only by its chart (stock chart / Volume / Stoch, the TASI chart) or the Drive copy — never at page start');
  eq(callers('_ohlcvIndexLoad'), ['_ohlcvAdv', '_ohlcvGdCopyAll'], 'page: the index is loaded only for the liquidity note or the Drive copy-all button');
  const block = html.slice(html.indexOf('// ═══ DAILY OHLCV HISTORY'), html.indexOf('function fmtVol('));
  eq([/gdSetStatement|TASI_prices_bulk|TASI_statements_bulk|TASI_portfolio|gdSave/.test(block), [...block.matchAll(/name%3D%27\$\{(\w+)\}%27/g)].map(m => m[1]), /caches\.open\(_OHLCV_CACHE\)/.test(block)],
     [false, ['_OHLCV_GD_NAME', '_GD_DATA_NAME'], true], 'page: OHLCV / data copies never go into the existing Drive files — their own TASI_ohlcv_cache.json / TASI_data_backup.json only; device copy in Cache Storage');
  eq(/_GD_DATA_NAME='TASI_data_backup\.json'/.test(html), true, 'page: the public data copy has its own Drive file');
  eq(/const _OHLCV_GD_NAME='TASI_ohlcv_cache\.json'/.test(html) && /_ohlcvGd\.lastUp\+_OHLCV_GD_EVERY_MS/.test(html) && /_OHLCV_GD_EVERY_MS=36e5/.test(html), true, 'page: background Drive upload at most once an hour');
  eq(/await _ohlcvGdRead\(\);\s*if\(!_ohlcvGd\.read&&/.test(html), true, 'page: never uploads over a Drive copy this session has not read (merge-before-upload gate)');
  eq([/id="ov-vol"[^>]*onclick="_chartToggleVolume\(\)"/.test(html), /id="ov-stoch"[^>]*onclick="_chartToggleStoch\(\)"/.test(html), /let volumes=_chartVolumes\(d\);const _hl=_chartHL\(d\)/.test(html)],
     [true, true, true], 'page: Volume / Stoch buttons and drawChart read the server file first');
  eq([/localStorage\.getItem\('tasi_chart_style'\)/.test(html), /id="cst-candles"/.test(html), /_chartStyle==='candles'&&!_trOn|_candleWant&&!_trOn/.test(html)], [true, true, true], 'page: Line | Candles switch remembered per device; no candles in the Total-return view');
  eq(/hasData&&!hasFull&&_ohlcvNone\?'<button onclick="fetchChartData\(\)"/.test(html), true, 'page: "↓ Load OHLCV" only as a fallback when no server file exists');
  eq(/_cloudOf\([^)]*\)\{[^}]*ohlcv/i.test(html) || /function _cloudOf\([\s\S]{0,1500}_ohlcv/.test(html), false, 'page: the Ichimoku cloud rule does not read OHLCV');
}

console.log(`ohlcv tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
export default { passed, failed };
