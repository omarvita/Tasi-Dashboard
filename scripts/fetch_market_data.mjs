#!/usr/bin/env node
// Fetches live Tadawul market data from Yahoo Finance SERVER-SIDE (no CORS limits)
// and writes data/market_snapshot.json, which the dashboard loads same-origin from
// GitHub Pages. Run by .github/workflows/market-data.yml on a schedule.
//
// Output shape (kept compact — the dashboard maps it back to its own fields):
// {
//   generated: 1760000000000, generatedISO: "...",
//   quotes: { "1010.SR": { p, c, pe, eps, pb, mc, v, av, h52, l52, dy } },
//   closes: { "1010.SR": { c: [..], t: [..] } },          // daily, ACCUMULATED: Yahoo's 5y window merged by trading
//                                                         // day with the previous snapshot (scripts/lib/closes_merge.mjs)
//   tasi:   { price, change, closes, timestamps, ytdReturn },
//   events: { fetched, data: { "1010.SR": { d: [[exDateSec, amt], ..], s: [[sec, num, den], ..] } }, stats }
//   gold:   { sarGram, usdOz, change, sym, ts, closes: [usdOz..], timestamps: [sec..], histSym }  // daily since ~2000
//   crypto: { BTC: { closes: [usd..], timestamps: [sec..], sym: 'BTC-USD', fetched } }       // daily since ~2014
//   dollar: { p, ma200, y1, asOf }   // dollar index DXY: last close, 200-day average, 12-month change (gold card, information)
//   gdp:    { "2025": SAR, … }                                    // World Bank annual nominal GDP (actuals)
//   gdpQ:   { src, series: 'SAU.B1GQ.V.NSA.XDC.Q', fetched, q: { "2026-Q1": SAR, … } }   // IMF QNEA quarterly GDP
//   gdpF:   { src: 'IMF WEO', fetched, y: { "2026": SAR, … } }    // IMF WEO annual incl. forecasts
//   divPay: { fetched, stats, data: { "1120.SR": [[exSec, paySec], …] } }   // dividend PAYMENT dates (scripts/lib/dividends.mjs)
//   rates:  { v, us10y: { src, fetched, d: [[ISO, pct]…] }, repo: { src, fetched, asOf, steps: [[ISO, pct]…], now? } }   // scripts/lib/rates.mjs
// }
// Also (separate files, after the snapshot is written): data/ohlcv/<CODE>.json daily OHLCV history per stock + data/ohlcv/index.json
// (scripts/lib/ohlcv.mjs — backfilled once per stock, topped up at most once per trading day; never fatal; candles / volume /
// high-low analyses only — the closes above, the scores and the backtest do not read them).

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPrevSnapshot, writeDataJSON } from './lib/data_crypto.mjs';
import { updateGoldLong, formatGoldLong, parseCpiCsv, parseImfGold, CPI_URL, CB_URL } from './lib/gold_long.mjs';
import { mergeClosesMap, mergeExternalSeries, describeMerge, fillClosesFromOhlcv } from './lib/closes_merge.mjs';
import { guardQuoteDy, collectDivPay } from './lib/dividends.mjs';
import { discover, newCandidates, parseTradingView, parseStockAnalysisList, formatUniverse, universeTickers, tvScanBody, TV_SCAN_URL, SA_LIST_URL, checkSectors } from './lib/universe.mjs';
import { updateOhlcv, describeOhlcv, formatOhlcvFile, formatOhlcvIndex, ohlcvFileName, BUDGET_MS as OHLCV_BUDGET_MS, MAX_BACKFILL as OHLCV_MAX_BACKFILL, tasiScanBody, tasiBarFromScan, mergeTasiBar, TASI_OHLCV_FILE } from './lib/ohlcv.mjs';
import { buildRatesBlock, describeRates, parseUstCsv, parseBisCsv, ustUrl, bisRepoUrl, ustYearsToFetch, repoStartISO, TV_SYMBOL_URL, TV_REPO_SYMBOL } from './lib/rates.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };

// ── 1. Ticker list: extracted from the dashboard itself so it never drifts ──
function extractTickers() {
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  const set = new Set(html.match(/\b\d{4}\.SR\b/g) || []);
  if (set.size < 50) throw new Error(`Only ${set.size} tickers extracted — parse problem?`);
  return [...set].sort();
}

// ── 2. Yahoo cookie + crumb (required for v7/quote since 2023) ──
async function getCrumb() {
  try {
    const r1 = await fetch('https://fc.yahoo.com/', { headers: UA, redirect: 'manual' }).catch(() => null);
    const cookie = r1?.headers?.get('set-cookie')?.split(';')[0] || '';
    if (!cookie) return null;
    const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { ...UA, Cookie: cookie } });
    const crumb = (await r2.text()).trim();
    if (!crumb || crumb.length > 30 || crumb.includes('<')) return null;
    return { cookie, crumb };
  } catch { return null; }
}

async function fetchJSON(url, headers = UA, tries = 3, timeoutMs = 20000) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (r.status === 429) { await sleep(3000 * (i + 1)); continue; }
      if (r.status === 404) { const e = new Error('HTTP 404'); e.permanent = true; throw e; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === tries - 1 || e.permanent) throw e;   // 404 won't fix itself — don't waste retries
      await sleep(1500 * (i + 1));
    }
  }
  // Every attempt hit 429 (the `continue` path never returned) — surface it as an error so
  // callers treat it like any other failure instead of silently receiving `undefined`.
  throw new Error('429 rate-limited — retries exhausted');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const r4 = x => x == null ? null : Math.round(x * 10000) / 10000;

// ── 3. Bulk quotes via v7 (rich fields). Falls back to spark-derived prices. ──
// Dividend dates seen in the v7 replies (dividendDate = latest / next PAYMENT date, exDividendDate), per symbol —
// kept out of the quote objects (their shape stays as is); used for the additive `divPay` block.
const quoteDivDates = {};
async function fetchQuotes(tickers, auth) {
  const out = {};
  if (!auth) return out;
  const headers = { ...UA, Cookie: auth.cookie };
  for (let i = 0; i < tickers.length; i += 50) {
    const syms = tickers.slice(i, i + 50).map(encodeURIComponent).join(',');
    try {
      const j = await fetchJSON(
        `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${syms}&crumb=${encodeURIComponent(auth.crumb)}`,
        headers);
      for (const q of j?.quoteResponse?.result || []) {
        if (!q.symbol || q.regularMarketPrice == null) continue;
        if (q.dividendDate != null || q.exDividendDate != null) quoteDivDates[q.symbol] = { pay: q.dividendDate ?? null, ex: q.exDividendDate ?? null };
        // dividendYield comes back in PERCENT — normalize to a fraction here so the
        // dashboard can apply it without unit guessing.
        let dy = q.trailingAnnualDividendYield ?? (q.dividendYield != null ? q.dividendYield / 100 : null);
        if (dy != null && dy > 0.5) dy = dy / 100; // belt-and-braces
        out[q.symbol] = {
          p: r2(q.regularMarketPrice), c: r2(q.regularMarketChangePercent),
          pe: q.trailingPE > 0 ? r2(q.trailingPE) : null,
          eps: q.epsTrailingTwelveMonths > 0 ? r4(q.epsTrailingTwelveMonths) : null,
          pb: q.priceToBook > 0 ? r2(q.priceToBook) : null,
          mc: q.marketCap ?? null, v: q.regularMarketVolume ?? null,
          av: q.averageDailyVolume3Month ?? null,
          h52: r2(q.fiftyTwoWeekHigh), l52: r2(q.fiftyTwoWeekLow),
          dy: r4(dy),
        };
      }
    } catch (e) { console.warn(`quote batch ${i}: ${e.message}`); }
    await sleep(400);
  }
  return out;
}

// ── 4. Daily closes via spark (no crumb needed) ──
// The download is Yahoo's rolling 5-year window; main() merges it by trading day with the previous snapshot's
// series (scripts/lib/closes_merge.mjs), so the stored history only grows (capped at STOCK_HIST_YEARS).
const STOCK_HIST_YEARS = 30;
async function fetchCloses(tickers) {
  const out = {};
  for (let i = 0; i < tickers.length; i += 20) {
    const syms = tickers.slice(i, i + 20).map(encodeURIComponent).join(',');
    try {
      const j = await fetchJSON(
        `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${syms}&range=5y&interval=1d`);
      // Yahoo serves spark in TWO shapes: browsers get {spark:{result:[{symbol,response:[…]}]}},
      // server-side callers get the compact map {"1010.SR":{timestamp:[…],close:[…]}}.
      let entries = [];
      if (Array.isArray(j?.spark?.result)) {
        entries = j.spark.result.map(r => {
          const resp = r.response?.[0];
          return { sym: r.symbol, ts: resp?.timestamp || [], cl: resp?.indicators?.quote?.[0]?.close || [] };
        });
      } else if (j && typeof j === 'object') {
        entries = Object.entries(j).map(([sym, v]) =>
          ({ sym, ts: v?.timestamp || [], cl: v?.close || [] }));
      }
      for (const { sym, ts, cl } of entries) {
        if (!sym || !Array.isArray(cl) || cl.length < 6) continue;
        const vi = cl.map((v, k) => v != null ? k : null).filter(k => k !== null);
        out[sym] = { c: vi.map(k => r2(cl[k])), t: vi.map(k => ts[k]) };
      }
    } catch (e) { console.warn(`spark batch ${i}: ${e.message}`); }
    await sleep(400);
  }
  return out;
}

// ── 5. TASI index — 10y daily so the snapshot seeds enough history to clear the
// dashboard's < 2000-close threshold (no redundant fetchTASIIndexLong on every load). ──
// History: from ~2026-09 Yahoo stopped serving daily history for ^TASI.SR — every range
// returns a result with ONE close (today's). The old code treated that as failure and the
// carry-forward silently froze the index for months. Now, in order:
//   1. Yahoo full history (if it ever comes back);
//   2. Stooq daily CSV (second, independent history source);
//   3. Yahoo's single fresh quote → returned as {quoteOnly}, and main() APPENDS it to the
//      previous snapshot's history, so the index keeps advancing one day per run.
// Every failure logs its reason; payloads older than 10 days count as failures.
const DAY = 86400;
const isFresh = (sec, days) => sec > 0 && Date.now() / 1000 - sec <= days * DAY;
const isoDay = sec => new Date(sec * 1000).toISOString().slice(0, 10);

async function fetchTasi() {
  let quote = null;   // freshest single Yahoo quote seen, used if no full history works
  const attempts = [
    ['query1', '%5ETASI.SR', '10y'], ['query2', '%5ETASI.SR', '10y'],
    ['query1', '%5ETASI.SR', '5y'],  ['query2', '%5ETASI.SR', '2y'],
  ];
  for (const [host, sym, range] of attempts) {
    const tag = `TASI ${host}/${range}`;
    try {
      const j = await fetchJSON(`https://${host}.finance.yahoo.com/v8/finance/chart/${sym}?range=${range}&interval=1d`);
      const res = j?.chart?.result?.[0];
      if (!res) { console.warn(`${tag}: no result (${JSON.stringify(j?.chart?.error || j).slice(0, 200)})`); continue; }
      const ts = res.timestamp || [];
      const cl = res.indicators?.quote?.[0]?.close || [];
      const vi = cl.map((v, k) => v != null ? k : null).filter(k => k !== null);
      const closes = vi.map(k => r2(cl[k]));
      const timestamps = vi.map(k => ts[k]);
      const m = res.meta || {};
      const qPrice = m.regularMarketPrice ?? closes[closes.length - 1];
      const qTime  = m.regularMarketTime ?? timestamps[timestamps.length - 1];
      if (qPrice > 0 && isFresh(qTime, 5) && (!quote || qTime > quote.time)) {
        quote = { price: r2(qPrice), prevClose: m.regularMarketPreviousClose ?? null, time: qTime };
      }
      if (closes.length < 10) { console.warn(`${tag}: only ${closes.length} closes`); continue; }
      const lastSec = timestamps[timestamps.length - 1];
      if (!isFresh(lastSec, 10)) { console.warn(`${tag}: stale payload — last close ${isoDay(lastSec)}`); continue; }
      const prev = m.regularMarketPreviousClose ?? closes[closes.length - 2];
      console.log(`${tag}: OK ${closes.length} closes, last ${isoDay(lastSec)}`);
      return finishTasi(closes, timestamps, r2(qPrice), prev);
    } catch (e) { console.warn(`${tag}: ${e.message}`); }
  }
  // Yahoo's SPARK endpoint (serves the per-stock histories that still work) for the index.
  for (const sym of ['^TASI.SR', '^TASI']) {
    try {
      const sp = await fetchCloses([sym]);
      const s = sp[sym] || Object.values(sp)[0];
      if (!s?.c?.length || s.c.length < 10) { console.warn(`TASI spark ${sym}: ${s?.c?.length || 0} closes`); continue; }
      const lastSec = s.t[s.t.length - 1];
      if (!isFresh(lastSec, 10)) { console.warn(`TASI spark ${sym}: stale — last ${isoDay(lastSec)}`); continue; }
      console.log(`TASI spark ${sym}: OK ${s.c.length} closes, last ${isoDay(lastSec)}`);
      const price = quote && quote.time > lastSec ? quote.price : s.c[s.c.length - 1];
      const ts = [...s.t], cl = [...s.c];
      if (price !== s.c[s.c.length - 1]) { ts.push(quote.time); cl.push(price); }
      return finishTasi(cl, ts, price, quote?.prevClose ?? cl[cl.length - 2]);
    } catch (e) { console.warn(`TASI spark ${sym}: ${e.message}`); }
  }
  // Second history source: Stooq daily CSV (Date,Open,High,Low,Close,Volume).
  try {
    const r = await fetch('https://stooq.com/q/d/l/?s=%5Etasi&i=d', { headers: UA, signal: AbortSignal.timeout(20000) });
    const txt = r.ok ? await r.text() : '';
    const rows = txt.trim().split(/\r?\n/).slice(1).map(l => l.split(','))
      .filter(p => p.length >= 5 && parseFloat(p[4]) > 0)
      .map(p => [Math.floor(Date.parse(p[0].trim() + 'T12:00:00Z') / 1000), r2(parseFloat(p[4]))])
      .filter(([t]) => t > 0).sort((x, y) => x[0] - y[0]);
    if (rows.length < 10) console.warn(`TASI stooq: only ${rows.length} rows (HTTP ${r.status}, ${txt.slice(0, 80).replace(/\s+/g, ' ')})`);
    else if (!isFresh(rows[rows.length - 1][0], 10)) console.warn(`TASI stooq: stale — last ${isoDay(rows[rows.length - 1][0])}`);
    else {
      const timestamps = rows.map(r => r[0]), closes = rows.map(r => r[1]);
      console.log(`TASI stooq: OK ${closes.length} closes, last ${isoDay(timestamps[timestamps.length - 1])}`);
      let price = closes[closes.length - 1], prev = closes[closes.length - 2];
      if (quote && quote.time > timestamps[timestamps.length - 1] + DAY / 2) {   // Yahoo has a newer day
        timestamps.push(quote.time); closes.push(quote.price); prev = price; price = quote.price;
      }
      return finishTasi(closes, timestamps, price, prev);
    }
  } catch (e) { console.warn(`TASI stooq: ${e.message}`); }
  if (quote) {
    console.log(`TASI: no history source — using Yahoo's single fresh quote ${quote.price} (${isoDay(quote.time)}) to extend saved history`);
    return { quoteOnly: true, ...quote };
  }
  return null;
}

// Build the snapshot's tasi object from an oldest→newest series.
function finishTasi(closes, timestamps, price, prevClose) {
  const change = prevClose ? r2((price - prevClose) / prevClose * 100) : null;
  // YTD as a FRACTION (0.073 = +7.3%) — matches the dashboard's tasiIndex convention
  const yr = new Date().getUTCFullYear();
  const y0 = timestamps.findIndex(t => new Date(t * 1000).getUTCFullYear() === yr);
  const b0 = y0 > 0 ? y0 - 1 : -1;   // base = the LAST close of the previous year (the first close of the new year until 2026-12-23)
  const ytdReturn = b0 >= 0 && closes[b0] ? r4((price - closes[b0]) / closes[b0]) : null;
  return { price: r2(price), change, closes, timestamps, ytdReturn,
           asOf: isoDay(timestamps[timestamps.length - 1]) };
}

// ── TASI gap reconstruction from the constituents ────────────────────────────
// When the index's own history has holes (Yahoo stopped serving ^TASI.SR history in
// 2026), rebuild the missing days from the stocks we DO have daily closes for. TASI is
// a (free-float) cap-weighted index of these same stocks, so a cap-weighted basket
// tracks it closely. Free-float weights aren't published here, so the daily index return
// is modelled as  r = bA·r(Aramco) + bX·r(cap-weighted ex-Aramco basket)  with bA, bX
// fitted by least squares on recent days where real TASI closes exist. Each rebuilt
// stretch is then pinned to the REAL index at both ends (the cumulative residual is
// spread evenly in log terms), so it can never drift away from actual TASI levels.
// Rebuilt days are listed in tasi.reconDays (day numbers) so the UI can label them.
function tasiReturnModel(closes, quotes) {
  const shares = {}, byDay = {};
  for (const [tk, s] of Object.entries(closes || {})) {
    const q = quotes?.[tk]; if (!(q?.p > 0) || !(q?.mc > 0) || !s?.t?.length) continue;
    shares[tk] = q.mc / q.p;                         // constant-share assumption (fine over months)
    const m = new Map(); for (let i = 0; i < s.t.length; i++) if (s.c[i] > 0) m.set(Math.floor(s.t[i] / DAY), s.c[i]);
    byDay[tk] = m;
  }
  const allDays = [...new Set(Object.values(byDay).flatMap(m => [...m.keys()]))].sort((a, b) => a - b);
  const comp = new Map();   // day → [r_aramco|null, r_exAramco|null] vs previous trading day
  for (let k = 1; k < allDays.length; k++) {
    const a = allDays[k - 1], b = allDays[k]; let ra = null, num = 0, den = 0;
    for (const [tk, m] of Object.entries(byDay)) {
      const pa = m.get(a), pb = m.get(b); if (!(pa > 0) || !(pb > 0)) continue;
      const r = pb / pa - 1; if (Math.abs(r) > 0.3) continue;   // split / rights-issue glitch
      if (tk === '2222.SR') ra = r; else { const w = shares[tk] * pa; num += w * r; den += w; }
    }
    comp.set(b, [ra, den > 0 ? num / den : null]);
  }
  return { allDays, comp };
}

function fitTasiBetas(tasiMap, model, fromDay) {
  let saa = 0, sax = 0, sxx = 0, sya = 0, syx = 0, n = 0;
  const td = [...tasiMap.keys()].sort((a, b) => a - b);
  for (let k = 1; k < td.length; k++) {
    const a = td[k - 1], b = td[k]; if (b < fromDay || b - a > 5) continue;
    const c = model.comp.get(b); if (!c || c[0] == null || c[1] == null) continue;
    const y = tasiMap.get(b) / tasiMap.get(a) - 1, [xa, xx] = c;
    saa += xa * xa; sax += xa * xx; sxx += xx * xx; sya += y * xa; syx += y * xx; n++;
  }
  const det = saa * sxx - sax * sax;
  if (n < 60 || Math.abs(det) < 1e-12) return null;
  return { bA: (sya * sxx - syx * sax) / det, bX: (syx * saa - sya * sax) / det, n };
}

function fillTasiGaps(tasi, closes, quotes) {
  if (!tasi?.timestamps?.length || tasi.timestamps.length < 100) return tasi;
  const model = tasiReturnModel(closes, quotes);
  const tasiMap = new Map(); tasi.timestamps.forEach((t, i) => tasiMap.set(Math.floor(t / DAY), tasi.closes[i]));
  const recon = new Set(tasi.reconDays || []);
  // Fit only on REAL index days (never on previously rebuilt ones), over the last ~2 years.
  const realMap = new Map([...tasiMap].filter(([d]) => !recon.has(d)));
  const lastDay = Math.max(...tasiMap.keys());
  const betas = fitTasiBetas(realMap, model, lastDay - 730);
  if (!betas) { console.warn('TASI recon: not enough overlap to calibrate'); return tasi; }
  const td = [...tasiMap.keys()].sort((a, b) => a - b);
  let filled = 0;
  for (let k = 1; k < td.length; k++) {
    const A = td[k - 1], B = td[k]; if (B - A <= 7) continue;           // normal weekend/holiday
    const seq = model.allDays.filter(d => d > A && d < B);
    if (!seq.length) continue;
    // compound the modelled returns from the real level at A, through B
    const path = []; let lvl = tasiMap.get(A);
    for (const d of [...seq, B]) {
      const c = model.comp.get(d); const r = c && c[1] != null ? betas.bA * (c[0] ?? 0) + betas.bX * c[1] : 0;
      lvl *= 1 + r; path.push(lvl);
    }
    const drift = Math.log(tasiMap.get(B) / path[path.length - 1]);    // pin to the real close at B
    const n = seq.length + 1;
    seq.forEach((d, i) => { tasiMap.set(d, r2(path[i] * Math.exp(drift * (i + 1) / n))); recon.add(d); filled++; });
    console.log(`TASI recon: filled ${seq.length} days ${isoDay(A * DAY)}→${isoDay(B * DAY)} (end drift before pinning ${(drift * 100).toFixed(2)}%)`);
  }
  if (!filled) return tasi;
  const days = [...tasiMap.keys()].sort((a, b) => a - b);
  console.log(`TASI recon: model r = ${betas.bA.toFixed(3)}·Aramco + ${betas.bX.toFixed(3)}·exAramco (n=${betas.n})`);
  return { ...tasi, timestamps: days.map(d => d * DAY + 7 * 3600), closes: days.map(d => tasiMap.get(d)),
           reconDays: [...recon].filter(d => tasiMap.has(d)).sort((a, b) => a - b) };
}

// Union two series by trading DAY (fresh wins on the same day), oldest→newest. Keeps the
// full 10y history when only a shorter source or a single quote succeeded.
function unionByDay(prev, fresh) {
  const map = new Map();
  const add = s => { for (let i = 0; i < (s?.timestamps || []).length; i++) {
    const t = s.timestamps[i], c = s.closes?.[i]; if (t > 0 && c > 0) map.set(Math.floor(t / DAY), [t, c]); } };
  add(prev); add(fresh);
  const rows = [...map.values()].sort((a, b) => a[0] - b[0]);
  return { timestamps: rows.map(r => r[0]), closes: rows.map(r => r[1]) };
}

// ── 6. Saudi nominal GDP from the World Bank (NY.GDP.MKTP.CN = GDP in current ──
// local currency = SAR, exactly the unit the dashboard's Buffett denominator uses).
// Free, no key. The WB publishes actuals ~1y in arrears, so this keeps the
// historical years aligned with official GASTAT revisions and adds each new year
// as it lands; the dashboard keeps its hardcoded IMF forecast for years the WB
// hasn't published yet. Returns { "2019": 3145..e9, ... } in SAR, or null.
async function fetchGDP() {
  try {
    const j = await fetchJSON('https://api.worldbank.org/v2/country/SA/indicator/NY.GDP.MKTP.CN?format=json&per_page=40');
    const rows = Array.isArray(j) ? j[1] : null;
    if (!Array.isArray(rows)) return null;
    const out = {};
    for (const r of rows) {
      const y = Number(r?.date), v = r?.value;
      if (Number.isInteger(y) && v != null && v > 0) out[y] = Math.round(v);
    }
    return Object.keys(out).length ? out : null;
  } catch (e) { console.warn(`GDP: ${e.message}`); return null; }
}

// ── 6b. QUARTERLY Saudi nominal GDP (the Buffett denominator = sum of the last 4 quarters) ──────────
// Source: IMF SDMX 2.1 API, dataflow QNEA (Quarterly National Accounts, compiled from GASTAT). Free, no
// key, reachable from GitHub runners (probe 2026-12-04; GASTAT / Saudi open-data portals are not). The
// IMF copy lags GASTAT by ~1–2 quarters. Series SAU.B1GQ.V.NSA.XDC.Q = GDP (B1GQ), current prices (V),
// NOT seasonally adjusted (NSA — four NSA quarters sum to the calendar year exactly), domestic currency
// SAR (XDC), quarterly. Stored ADDITIVELY in the snapshot (old dashboards ignore it):
//   gdpQ: { src: 'IMF QNEA (GASTAT)', series: 'SAU.B1GQ.V.NSA.XDC.Q', fetched: <ms of the last good fetch>,
//           q: { '2025-Q1': 1198648000000, … } }            // SAR, oldest → newest
// Merged with the previous snapshot's quarters (a failed fetch never loses quarters; a newer value for the
// same quarter replaces the old one = a revision). The dashboard counts a quarter from 100 days after it
// ends (point-in-time) — see gdpForBuffett in TASI_Dashboard.html.
const GDPQ_SRC = 'IMF QNEA (GASTAT)';
const GDPQ_SERIES = 'SAU.B1GQ.V.NSA.XDC.Q';
const GDPQ_WANT = { COUNTRY: 'SAU', INDICATOR: 'B1GQ', PRICE_TYPE: 'V', S_ADJUSTMENT: 'NSA', TYPE_OF_TRANSFORMATION: 'XDC', FREQUENCY: 'Q' };
const GDPQ_URL = 'https://api.imf.org/external/sdmx/2.1/data/QNEA/SAU..?startPeriod=2010';
const GDPQ_MIN = 8;                          // fewer quarters than this → treat the reply as broken
const GDPQ_PLAUSIBLE = [1e11, 1e13];         // SAR per quarter (≈ 1.2 tn in 2025) — catches unit mix-ups
const GDP_KEY_RE = /^(\d{4})-Q([1-4])$/;
const gdpQIndex = k => { const m = GDP_KEY_RE.exec(k); return m ? +m[1] * 4 + (+m[2] - 1) : null; };
const gdpQKey = i => `${Math.floor(i / 4)}-Q${(i % 4) + 1}`;

// SDMX-JSON (1.0 `{dataSets, structure}` or 2.0 `{data:{dataSets, structure(s)}}`) → { 'YYYY-Qn': SAR } for the
// ONE series whose dimension ids equal `want`, or null. Decoded by dimension/value IDS from
// structure.dimensions.series / .observation — never by assumed positions. Observation values are strings.
// A UNIT_MULT attribute (10^k) is applied only when the raw figures are implausible and the scaled ones fit.
function parseImfQnea(j, want = GDPQ_WANT) {
  const data = j?.data && (j.data.dataSets || j.data.structure || j.data.structures) ? j.data : j;
  const st = data?.structure || (Array.isArray(data?.structures) ? data.structures[0] : null);
  const ds = Array.isArray(data?.dataSets) ? data.dataSets[0] : null;
  const sd = st?.dimensions?.series, od = st?.dimensions?.observation;
  if (!Array.isArray(sd) || !Array.isArray(od) || !ds?.series) return null;
  const tDim = od.find(d => d.id === 'TIME_PERIOD') || od[0];
  const tPos = od.indexOf(tDim);
  const times = (tDim?.values || []).map(v => v?.id);
  // Position of each wanted value inside its dimension (by id) → the series key we are looking for.
  const keyIdx = sd.map(d => {
    if (!(d.id in want)) return null;                       // a dimension we do not filter on
    const k = (d.values || []).findIndex(v => v?.id === want[d.id]);
    return k;
  });
  if (keyIdx.some(k => k === -1)) return null;              // a wanted value is not in this reply
  // The four dimensions that tell GDP / current prices / NSA / SAR apart must be there (COUNTRY and
  // FREQUENCY are fixed by the query and the 'YYYY-Qn' periods).
  for (const id of ['INDICATOR', 'PRICE_TYPE', 'S_ADJUSTMENT', 'TYPE_OF_TRANSFORMATION']) if (id in want && !sd.some(d => d.id === id)) return null;
  const sAttr = st?.attributes?.series || [];
  for (const [key, s] of Object.entries(ds.series)) {
    const idx = key.split(':').map(Number);
    if (idx.length !== sd.length || idx.some((k, n) => keyIdx[n] != null && k !== keyIdx[n])) continue;
    const raw = {};
    for (const [ok, v] of Object.entries(s?.observations || {})) {
      // period ids '2025-Q1' (seen) or '2025Q1' (other SDMX services) → stored as 'YYYY-Qn'
      const t0 = times[Number(ok.split(':')[tPos] ?? ok)], x = Number(Array.isArray(v) ? v[0] : v);
      const t = typeof t0 === 'string' ? t0.replace(/^(\d{4})-?Q([1-4])$/, '$1-Q$2') : null;
      if (t && GDP_KEY_RE.test(t) && Number.isFinite(x) && x > 0) raw[t] = x;
    }
    // UNIT_MULT (if the reply carries it) — series-level attribute index into its values list.
    let mult = 1;
    const uPos = sAttr.findIndex(a => a?.id === 'UNIT_MULT');
    if (uPos >= 0 && Array.isArray(s.attributes)) {
      const vi = s.attributes[uPos], val = vi != null ? sAttr[uPos].values?.[vi] : null;
      const e = Number(val?.id ?? val?.name ?? val);
      if (Number.isInteger(e) && e > 0 && e <= 12) mult = 10 ** e;
    }
    const vals = Object.values(raw).sort((a, b) => a - b);
    if (!vals.length) return null;
    const med = vals[vals.length >> 1], ok = v => v >= GDPQ_PLAUSIBLE[0] && v <= GDPQ_PLAUSIBLE[1];
    const f = ok(med) ? 1 : ok(med * mult) ? mult : null;
    if (f == null) return null;                              // neither raw nor scaled is a Saudi quarter
    const out = {};
    for (const k of Object.keys(raw).sort((a, b) => gdpQIndex(a) - gdpQIndex(b))) out[k] = Math.round(raw[k] * f);
    return out;
  }
  return null;
}

// Validate a decoded quarter map: ≥ GDPQ_MIN quarters, every value > 0 and plausible; gaps are reported
// (kept as-is — the dashboard needs 4 CONSECUTIVE quarters and falls back to annual GDP otherwise). When
// the World Bank annual series is at hand, every complete calendar year must agree within −20%/+25%
// (catches a seasonally-adjusted-annual-rate or USD series slipping in). Returns { ok, why, gaps, check }.
function validateGdpQ(q, wbAnnual) {
  const keys = Object.keys(q || {}).filter(k => GDP_KEY_RE.test(k)).sort((a, b) => gdpQIndex(a) - gdpQIndex(b));
  if (keys.length < GDPQ_MIN) return { ok: false, why: `only ${keys.length} quarters (need ≥ ${GDPQ_MIN})` };
  if (keys.some(k => !(q[k] >= GDPQ_PLAUSIBLE[0] && q[k] <= GDPQ_PLAUSIBLE[1]))) return { ok: false, why: 'a quarter outside SAR 0.1–10 tn' };
  const gaps = [];
  for (let i = 1; i < keys.length; i++) { const a = gdpQIndex(keys[i - 1]), b = gdpQIndex(keys[i]); if (b !== a + 1) gaps.push(`${gdpQKey(a + 1)}…${gdpQKey(b - 1)}`); }
  const check = [];
  for (const y of Object.keys(wbAnnual || {}).map(Number)) {
    const qs = [1, 2, 3, 4].map(n => q[`${y}-Q${n}`]);
    if (qs.some(v => !(v > 0)) || !(wbAnnual[y] > 0)) continue;
    const r = qs.reduce((s, v) => s + v, 0) / wbAnnual[y];
    check.push({ y, r });
    if (r < 0.8 || r > 1.25) return { ok: false, why: `${y}: 4 quarters = ${(r * 100).toFixed(0)}% of the World Bank year`, gaps, check };
  }
  return { ok: true, gaps, check };
}

// Union of the previous and this run's quarters (fresh wins on the same quarter = IMF revision), oldest →
// newest. fresh null (failed fetch) → the previous block unchanged. Returns { block, added, revised }.
function mergeGdpQ(prev, fresh, nowMs = Date.now()) {
  const pq = prev?.q && typeof prev.q === 'object' ? prev.q : {};
  if (!fresh) return { block: prev && Object.keys(pq).length ? prev : null, added: 0, revised: 0 };
  const map = new Map();
  for (const [k, v] of Object.entries(pq)) if (GDP_KEY_RE.test(k) && v > 0) map.set(k, v);
  let added = 0, revised = 0;
  for (const [k, v] of Object.entries(fresh)) {
    if (!GDP_KEY_RE.test(k) || !(v > 0)) continue;
    if (!map.has(k)) added++; else if (map.get(k) !== v) revised++;
    map.set(k, v);
  }
  const q = {};
  for (const k of [...map.keys()].sort((a, b) => gdpQIndex(a) - gdpQIndex(b))) q[k] = map.get(k);
  return { block: { src: GDPQ_SRC, series: GDPQ_SERIES, fetched: nowMs, q }, added, revised };
}

// Fetch + decode + validate. Returns { 'YYYY-Qn': SAR } or null (every failure logged; caller carries).
async function fetchGDPQuarterly(get = fetchJSON, wbAnnual = null) {
  try {
    const j = await get(GDPQ_URL, { 'User-Agent': UA['User-Agent'], Accept: 'application/json' }, 2, 45000);
    const q = parseImfQnea(j);
    if (!q) { console.warn(`GDP quarterly: series ${GDPQ_SERIES} not found / not decodable in the IMF reply`); return null; }
    const v = validateGdpQ(q, wbAnnual);
    if (!v.ok) { console.warn(`GDP quarterly: rejected — ${v.why}`); return null; }
    if (v.gaps.length) console.warn(`GDP quarterly: gaps in the IMF series (kept as reported): ${v.gaps.join(', ')}`);
    const last = v.check[v.check.length - 1];
    if (last) console.log(`GDP quarterly: ${last.y} four quarters = ${(last.r * 100).toFixed(1)}% of the World Bank year`);
    return q;
  } catch (e) { console.warn(`GDP quarterly: ${e.message}`); return null; }
}

// ── 6c. ANNUAL GDP incl. IMF forecasts (World Economic Outlook) — the fallback for years the World Bank has
// not published yet (replaces the dashboard's typed-in forecast). IMF DataMapper API, indicator NGDP (GDP,
// current prices, national currency, BILLIONS). Shape: { values: { NGDP: { SAU: { '2026': 5040.6, … } } } }.
// Stored ADDITIVELY: gdpF: { src: 'IMF WEO', fetched, y: { '2026': SAR, … } } — merged like gdpQ.
const GDPF_SRC = 'IMF WEO';
const GDPF_URL = 'https://www.imf.org/external/datamapper/api/v1/NGDP/SAU';
// The DataMapper does not carry NGDP (national currency) for Saudi Arabia (2026-12-04 run: "no usable NGDP/SAU
// series"); NGDPD = GDP in billions of US dollars — × 3.75 (the riyal's fixed peg since 1986) gives SAR exactly.
const GDPF_URL_USD = 'https://www.imf.org/external/datamapper/api/v1/NGDPD/SAU';
const USD_SAR_PEG = 3.75;
const GDPF_FIRST_YEAR = 2000;
function parseWeoNgdp(j, key = 'NGDP', toSar = 1) {
  const s = j?.values?.[key]?.SAU;
  if (!s || typeof s !== 'object') return null;
  const out = {};
  for (const [y, v] of Object.entries(s)) {
    const yr = Number(y), x = Number(v);
    if (Number.isInteger(yr) && yr >= GDPF_FIRST_YEAR && yr <= 2100 && Number.isFinite(x) && x > 0) out[yr] = Math.round(x * toSar * 1e9);
  }
  const ys = Object.keys(out).map(Number).sort((a, b) => a - b);
  if (ys.length < 5) return null;
  // Units check: a recent year must be SAR 1–20 tn (billions × 1e9) — anything else is not this series.
  const recent = out[ys.find(y => y >= 2020) ?? ys[ys.length - 1]];
  if (!(recent >= 1e12 && recent <= 2e13)) return null;
  return out;
}
function mergeGdpF(prev, fresh, nowMs = Date.now()) {
  const py = prev?.y && typeof prev.y === 'object' ? prev.y : {};
  if (!fresh) return { block: prev && Object.keys(py).length ? prev : null, changed: 0 };
  const y = {};
  let changed = 0;
  for (const [k, v] of Object.entries(py)) if (v > 0) y[k] = v;
  for (const [k, v] of Object.entries(fresh)) { if (!(v > 0)) continue; if (y[k] !== v) changed++; y[k] = v; }
  const out = {};
  for (const k of Object.keys(y).map(Number).sort((a, b) => a - b)) out[k] = y[k];
  return { block: { src: GDPF_SRC, fetched: nowMs, y: out }, changed };
}
async function fetchGDPForecast(get = fetchJSON) {
  try {
    const H = { 'User-Agent': UA['User-Agent'], Accept: 'application/json' };
    let y = null;
    try { y = parseWeoNgdp(await get(GDPF_URL, H, 2, 30000)); } catch (e) { console.warn(`GDP forecast (NGDP): ${e.message}`); }
    if (!y) {
      try { y = parseWeoNgdp(await get(GDPF_URL_USD, H, 2, 30000), 'NGDPD', USD_SAR_PEG); } catch (e) { console.warn(`GDP forecast (NGDPD): ${e.message}`); }
      if (y) console.log('GDP forecast: IMF WEO NGDPD (US$ bn × 3.75 peg) used — NGDP/SAU not published by the DataMapper');
    }
    if (!y) { console.warn('GDP forecast: IMF WEO reply had no usable NGDP or NGDPD series for SAU'); return null; }
    return y;
  } catch (e) { console.warn(`GDP forecast: ${e.message}`); return null; }
}

// ── 7. Corporate events — cash dividends + splits/bonus issues per stock ──────
// Stored ADDITIVELY in the snapshot (old dashboards ignore the field):
//   events: { fetched: <ms of the last good fetch>,
//             data: { "1010.SR": { d: [[exDateSec, amount], …], s: [[dateSec, num, den], …] } },
//             stats: { ok, failed, skipped, divs, splits, ms } }
// d = cash dividends keyed by EX-date (Yahoo's amounts, already adjusted for later splits —
//     the same share basis as the split-adjusted daily closes), oldest first, last ~11 years.
// s = splits / bonus issues: num new shares per den old (Yahoo also adjusts closes for these).
// A ticker with neither is omitted. The dashboard turns d into total-return (dividend-
// reinvested) price series and uses s to put reported share counts on today's basis.
// Events change rarely: fetched at most once per ~day (a run <20h after the last good fetch
// carries the previous block forward unchanged), and any ticker that fails — or that the time
// budget doesn't reach — keeps its previous entry.
const EV_MAX_AGE_MS = 20 * 36e5;      // refetch at most once per ~day
const EV_BUDGET_MS = 4 * 60e3;        // no new ticker after 4 min (+≤45s in flight) — the 15-min job timeout is never at risk
const EV_CONC = 4;                    // modest concurrency
const EV_KEEP_YEARS = 11;             // closes reach ≤10y back — older dividends adjust nothing
const EV_URL = (host, tk) =>
  `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(tk)}?range=max&interval=1mo&events=div%7Csplit`;

// Yahoo chart JSON → { d, s } (possibly empty arrays), or null when the payload has no result.
// Two dividend entries on the same UTC day are summed (regular + special), unless the amounts
// are identical — that is a duplicated record, not a second payment.
function parseChartEvents(j, nowSec = Date.now() / 1000) {
  const res = j?.chart?.result?.[0];
  if (!res) return null;
  const ev = res.events || {};
  const minSec = nowSec - EV_KEEP_YEARS * 365.25 * DAY;
  const byDay = new Map();
  for (const e of Object.values(ev.dividends || {})) {
    const t = Number(e?.date), a = Number(e?.amount);
    if (!(t > 0) || !(a > 0) || t < minSec) continue;
    const k = Math.floor(t / DAY), cur = byDay.get(k);
    if (!cur) byDay.set(k, { t, a, seen: [a] });
    else if (!cur.seen.some(x => Math.abs(x - a) < 1e-9)) { cur.a += a; cur.seen.push(a); }
  }
  const d = [...byDay.values()].sort((x, y) => x.t - y.t).map(o => [o.t, Math.round(o.a * 1e6) / 1e6]);
  const s = Object.values(ev.splits || {})
    .map(e => [Number(e?.date), Number(e?.numerator), Number(e?.denominator)])
    .filter(([t, n, dd]) => t > 0 && n > 0 && dd > 0 && n !== dd)
    .sort((x, y) => x[0] - y[0]);
  return { d, s };
}

// Build this run's events block from per-ticker results. `got` maps ticker → {d,s} for every
// ticker fetched OK this run (even with no events); every other ticker keeps its previous entry.
function mergeEventsCarry(tickers, got, prev, stats, now = Date.now()) {
  const data = {};
  for (const tk of tickers) {
    const e = tk in got ? got[tk] : prev?.data?.[tk];
    if (!e) continue;
    const o = {};
    if (e.d?.length) o.d = e.d;
    if (e.s?.length) o.s = e.s;
    if (o.d || o.s) data[tk] = o;
  }
  // Only a run that reached most tickers counts as "fetched" — otherwise the next run retries.
  const good = stats.ok >= tickers.length * 0.8;
  return { fetched: good ? now : (prev?.fetched || 0), data, stats };
}

async function fetchEvents(tickers, prev) {
  const age = prev?.fetched ? Date.now() - prev.fetched : Infinity;
  if (prev?.data && age < EV_MAX_AGE_MS) {
    console.log(`Events: carried forward (last fetch ${(age / 36e5).toFixed(1)}h ago, ${Object.keys(prev.data).length} tickers with events)`);
    return prev;
  }
  const t0 = Date.now(), got = {}, queue = [...tickers];
  let ok = 0, failed = 0, skipped = 0, streak = 0, abort = false;
  const worker = async () => {
    while (queue.length) {
      if (abort || Date.now() - t0 > EV_BUDGET_MS) { skipped += queue.length; queue.length = 0; break; }
      const tk = queue.shift();
      let ev = null;
      for (const host of ['query1', 'query2']) {
        try { ev = parseChartEvents(await fetchJSON(EV_URL(host, tk), UA, 2, 10000)); if (ev) break; }
        catch (e) { if (e.permanent) break; }          // 404: unknown to Yahoo — query2 won't differ
      }
      if (ev) { got[tk] = ev; ok++; streak = 0; }
      else { failed++; if (++streak >= 25) abort = true; }   // 25 failures in a row: Yahoo is refusing us — stop
      await sleep(150);
    }
  };
  await Promise.all(Array.from({ length: EV_CONC }, worker));
  const vals = Object.values(got);
  const stats = { ok, failed, skipped, divs: vals.reduce((s, e) => s + e.d.length, 0),
                  splits: vals.reduce((s, e) => s + e.s.length, 0), ms: Date.now() - t0 };
  const out = mergeEventsCarry(tickers, got, prev, stats);
  const why = skipped ? `, ${skipped} not attempted — ${abort ? 'Yahoo refusing, stopped early' : 'time budget reached'}` : '';
  const msg = `Events: ${ok}/${tickers.length} fetched (${failed} failed${why}) · ` +
              `${stats.divs} dividends, ${stats.splits} splits · ${Object.keys(out.data).length} tickers with events · ${(stats.ms / 1000).toFixed(0)}s`;
  if (ok >= tickers.length * 0.8) console.log(msg);
  else console.warn(`${msg} — partial run, previous entries kept for the rest; will retry next run`);
  return out;
}

// ── Stock universe: automatic discovery of new Tadawul listings (scripts/lib/universe.mjs) ──
// Every run: TradingView's full Tadawul list (ksa scanner) cross-checked with StockAnalysis's list. A Main Market stock
// on both that the page does not list yet is added to data/universe.json (plain JSON, public listing facts) — this job,
// the statements job and the dashboard all cover those stocks too. Never fatal: on any failure the previous file stays.
// UNIVERSE_DISCOVER=0 skips the fetch (uses the file as it is); UNIVERSE_NOMU=1 also adds Nomu (9xxx) listings.
const UNIVERSE_PATH = join(ROOT, 'data', 'universe.json');
function readUniverse() {
  if (!existsSync(UNIVERSE_PATH)) return null;
  try { return JSON.parse(readFileSync(UNIVERSE_PATH, 'utf8')); }
  catch (e) { console.warn(`Stock list: data/universe.json unreadable (${e.message}) — starting a new one`); return null; }
}
async function fetchText(url, init = {}, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { ...UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(30000) });
      fetchText.last[url] = `HTTP ${r.status}`;
      if (r.ok) return await r.text();
      if (r.status === 404 || r.status === 403) return null;
    } catch (e) { fetchText.last[url] = e.name === 'TimeoutError' ? 'timeout' : String(e.message || e).slice(0, 80); }
    await sleep(2000 * (i + 1));
  }
  return null;
}
fetchText.last = {};   // url → why the last request failed / its status (for the logs)
async function updateUniverse(pageTickers) {
  const prev = readUniverse();
  if (process.env.UNIVERSE_DISCOVER === '0') { console.log('Stock list: discovery off (UNIVERSE_DISCOVER=0)'); return prev; }
  // New listings are announced days ahead — one check a day is enough (UNIVERSE_DISCOVER=1 forces one).
  const todayUTC = new Date().toISOString().slice(0, 10);
  if (process.env.UNIVERSE_DISCOVER !== '1' && prev && prev.checked === todayUTC) {
    console.log(`Stock list: already checked today (${todayUTC}) — ${Object.keys(prev.stocks || {}).length} discovered stocks kept`); return prev;
  }
  try {
    const [tvTxt, saTxt] = await Promise.all([
      fetchText(TV_SCAN_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(tvScanBody()) }),
      fetchText(SA_LIST_URL),
    ]);
    let tv = null; try { tv = tvTxt ? parseTradingView(JSON.parse(tvTxt)) : null; } catch (e) { tv = null; }
    const sa = saTxt ? parseStockAnalysisList(saTxt) : null;
    const today = new Date().toISOString().slice(0, 10);
    // StockAnalysis's LIST page unavailable (every run since 2026-12-09, unnoticed) → the few new TradingView stocks are confirmed one by one
    // on their own StockAnalysis page, or by live Yahoo prices. Without the list nothing is ever marked as gone.
    let confirmed = null;
    if (tv && !(sa && sa.size >= 200)) {
      console.warn(`Stock list: StockAnalysis list page unusable — ${fetchText.last[SA_LIST_URL] || '?'}, ${saTxt ? saTxt.length : 0} bytes, ${sa ? sa.size : 0} stocks read`);
      if (saTxt) { const k = saTxt.search(/2222/); console.log(`  sample of the page: ${JSON.stringify(k < 0 ? saTxt.slice(0, 200) : saTxt.slice(Math.max(0, k - 160), k + 160))}`); }
      const known = new Set([...pageTickers, ...Object.keys(prev?.stocks || {})]);
      confirmed = new Set();
      for (const r of newCandidates(tv, known).slice(0, 12)) {
        const page = await fetchText(`https://stockanalysis.com/quote/tadawul/${r.code}/`, {}, 1);
        let how = page && page.length > 5000 && page.includes(r.code) ? 'its StockAnalysis page' : null;
        if (!how) { try { const j = await fetchJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${r.code}.SR?range=5d&interval=1d`, UA, 1); if (j?.chart?.result?.[0]?.meta?.regularMarketPrice > 0) how = 'live Yahoo prices'; } catch (e) {} }
        console.log(`  ? ${r.code} ${r.name}: ${how ? 'confirmed by ' + how : 'not confirmed — not added'}`);
        if (how) confirmed.add(r.code);
        await sleep(1500);
      }
    }
    const { uni, report: R } = discover({ base: new Set(pageTickers), prev, tv, sa, today, nomu: process.env.UNIVERSE_NOMU === '1', confirmed });
    const src = `TradingView ${R.tvOk ? tv.filter(r => r.type === 'stock').length + ' stocks' : 'UNAVAILABLE'} · StockAnalysis ${R.saOk ? sa.size + ' stocks' : 'UNAVAILABLE'}`;
    const ageD = uni.checked ? Math.round((Date.parse(today) - Date.parse(uni.checked)) / 864e5) : null;
    if (!R.tvOk || !(R.saOk || R.viaPages)) console.warn(`${ageD == null || ageD >= 3 ? '::warning::' : ''}Stock list: ${src} — no new stocks checked this run; previous list kept (last checked ${uni.checked || 'never'})`);
    else if (!R.saOk) console.log(`Stock list: ${src} — new stocks confirmed one by one instead · ${R.added.length} new this run · ${Object.keys(uni.stocks).length} discovered in total`);
    else console.log(`Stock list: ${src} · ${Object.keys(uni.stocks).length} discovered in total · ${R.added.length} new this run · ` +
      `${R.nomuSkipped} Nomu listings not added (Main Market only)${R.unconfirmed.length ? ` · ${R.unconfirmed.length} on TradingView only (not added): ${R.unconfirmed.join(' ')}` : ''}`);
    if (R.tooMany) console.warn(`Stock list: ${R.tooMany} new stocks in one run — more than expected, NOTHING added (check the sources)`);
    for (const a of R.added) console.log(`  + ${a.tk} ${a.n} → ${a.s}`);
    for (const tk of R.gone) console.warn(`  − ${tk} ${uni.stocks[tk]?.n || ''}: on neither list any more (kept; the delisting clock decides)`);
    for (const tk of R.back) console.log(`  ↺ ${tk} ${uni.stocks[tk]?.n || ''}: listed again`);
    if (R.notListed.length) console.warn(`Stock list: in the dashboard but on neither list: ${R.notListed.join(' ')}`);
    for (const x of R.resectored) console.log(`  ⇄ ${x.tk} ${uni.stocks[x.tk]?.n || ''}: sector ${x.from} → ${x.to} (sector rule)`);
    // ONE sector rule for banks / exchanges & brokers / insurers (universe.mjs SECTOR_RULES): every listed stock is checked;
    // a page-listed stock that disagrees must be relabelled in the page's list (the job cannot edit the page).
    if (R.tvOk) {
      const { sectors, names } = definedSectors();
      for (const [tk, e] of Object.entries(uni.stocks)) { sectors[tk] = e.s; names[tk] = e.n; }
      const bad = checkSectors({ sectors, names, tv });
      if (!bad.length) console.log(`Sector check: ${Object.keys(sectors).length} stocks — banks, exchanges/brokers and insurers all carry the rule's sector`);
      else for (const x of bad) console.warn(`Sector check: ${x.tk} ${x.name} is "${x.have}" but TradingView files it under "${x.ind}" → should be ${x.want} (fix the dashboard's stock list)`);
    }
    const txt = formatUniverse(uni);
    const cur = existsSync(UNIVERSE_PATH) ? readFileSync(UNIVERSE_PATH, 'utf8') : null;
    if (txt !== cur) { mkdirSync(dirname(UNIVERSE_PATH), { recursive: true }); writeFileSync(UNIVERSE_PATH, txt); }
    return uni;
  } catch (e) {
    console.warn(`Stock list: discovery failed (${e.message}) — previous list kept`);
    return prev;
  }
}

// The stocks the page DEFINES itself ({t:"1010.SR",…} in STOCKS / MORE_TICKERS) — the discovery's "already listed" set.
// NOT every code mentioned anywhere in the page: a code in a comment (e.g. a discovered stock named as an example) must
// never count as listed, or the discovery would drop it from data/universe.json and the stock would vanish (2026-12-06).
function definedTickers() {
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  return [...new Set([...html.matchAll(/\{t:"(\d{4}\.SR)"/g)].map(m => m[1]))].sort();
}

// Sector + name of every stock the page defines ({t:"1010.SR",n:"…",s:"Banking",…}) — for the sector check.
function definedSectors() {
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8'), sectors = {}, names = {};
  for (const m of html.matchAll(/\{t:"(\d{4}\.SR)",n:"([^"]*)",s:"([^"]*)"/g)) { sectors[m[1]] = m[3]; names[m[1]] = m[2]; }
  return { sectors, names };
}

// ── main ──
const pageTickers = extractTickers(), definedList = definedTickers();
const universe = await updateUniverse(definedList);
const tickers = [...new Set([...pageTickers, ...universeTickers(universe)])].sort();
const nDiscovered = universeTickers(universe).filter(t => !definedList.includes(t)).length;
console.log(`Tickers: ${tickers.length} (${definedList.length} in the dashboard's list + ${nDiscovered} discovered` +
  (tickers.length > definedList.length + nDiscovered ? ` + ${tickers.length - definedList.length - nDiscovered} other codes named in the page` : '') + ')');

// Previous snapshot — fundamentals fallback if this run's crumb flow breaks, and the base every history is merged
// into. Plain JSON or, once data encryption is switched on, an encrypted envelope (DATA_KEY). Missing → null (first
// run); a file that EXISTS but cannot be parsed, or an encrypted one that cannot be opened, STOPS the run (it carries
// the TASI / gold / BTC / close histories that must never be dropped — the job fails and files an issue).
const prevSnap = readPrevSnapshot(join(ROOT, 'data', 'market_snapshot.json'));

const auth = await getCrumb();
console.log(auth ? 'Yahoo crumb OK' : 'No crumb — falling back to spark-derived quotes');

// freshCloses = this run's Yahoo download only (5y window); `closes` (below) = merged with the previous snapshot.
let [quotes, freshCloses, tasi] = [
  await fetchQuotes(tickers, auth),
  await fetchCloses(tickers),
  await fetchTasi(),
];

// GDP changes at most once a quarter: World Bank / IMF quarterly / IMF WEO are fetched at most ONCE A DAY (owner
// 2026-12-06: "fetch only what needs fetching") — within 20 h of the last good quarterly fetch all three are carried
// forward unchanged. GDP_REFRESH=1 forces a fetch.
const GDP_EVERY_MS = 20 * 36e5;
const gdpSkip = process.env.GDP_REFRESH !== '1' && !!prevSnap?.gdp && prevSnap?.gdpQ?.fetched > 0 && Date.now() - prevSnap.gdpQ.fetched < GDP_EVERY_MS;
if (gdpSkip) console.log(`GDP: fetched ${((Date.now() - prevSnap.gdpQ.fetched) / 36e5).toFixed(1)} h ago — carried forward (World Bank, IMF quarterly, IMF WEO; at most once a day)`);
// Saudi GDP — carry the previous snapshot forward if the WB call hiccups so the
// Buffett denominator never silently drops to its hardcoded fallback.
const gdp = gdpSkip ? prevSnap.gdp : ((await fetchGDP()) || prevSnap?.gdp || null);
if (gdp) console.log(`GDP: ${Object.keys(gdp).length} years (latest ${Math.max(...Object.keys(gdp).map(Number))})`);
else console.warn('GDP: unavailable this run — dashboard will use its hardcoded table');

// Quarterly GDP (IMF QNEA, the Buffett denominator) + IMF WEO annual incl. forecasts. Both merged with the
// previous snapshot (never lose a known quarter/year; same quarter → the newer value = revision) and
// carried forward unchanged on failure. Never fatal.
let gdpQ = prevSnap?.gdpQ || null, gdpF = prevSnap?.gdpF || null;
if (!gdpSkip) try {
  const fq = await fetchGDPQuarterly(fetchJSON, gdp);
  const mq = mergeGdpQ(prevSnap?.gdpQ, fq);
  gdpQ = mq.block;
  const ks = gdpQ ? Object.keys(gdpQ.q) : [];
  if (ks.length) {
    const lastK = ks[ks.length - 1], tail = ks.slice(-4), ttm = tail.reduce((s, k) => s + gdpQ.q[k], 0);
    const consec = tail.length === 4 && gdpQIndex(tail[3]) - gdpQIndex(tail[0]) === 3;
    console.log(`GDP quarterly: ${ks.length} quarters ${ks[0]} → ${lastK} (latest ${(gdpQ.q[lastK] / 1e12).toFixed(3)} tn SAR` +
      (consec ? `; last 4 quarters ${tail[0]}…${lastK} = ${(ttm / 1e12).toFixed(3)} tn` : '; last 4 not consecutive') + ')' +
      (fq ? ` · ${mq.added} new, ${mq.revised} revised` : ' — fetch failed, previous quarters carried forward'));
  } else console.warn('GDP quarterly: unavailable (fetch failed and no previous quarters) — dashboard uses annual GDP');
} catch (e) { console.warn(`GDP quarterly: ${e.message} — previous block carried forward`); }
if (!gdpSkip) try {
  const ff = await fetchGDPForecast();
  const mf = mergeGdpF(prevSnap?.gdpF, ff);
  gdpF = mf.block;
  const ys = gdpF ? Object.keys(gdpF.y).map(Number) : [];
  const cy = new Date().getUTCFullYear();
  if (ys.length) console.log(`GDP forecast (IMF WEO): ${ys.length} years ${ys[0]}–${ys[ys.length - 1]}` +
    (gdpF.y[cy] ? `, ${cy} = ${(gdpF.y[cy] / 1e12).toFixed(3)} tn SAR` : '') + (ff ? ` · ${mf.changed} changed` : ' — fetch failed, previous years carried forward'));
  else console.warn('GDP forecast: unavailable (fetch failed and no previous years) — dashboard uses its built-in table for years without World Bank data');
} catch (e) { console.warn(`GDP forecast: ${e.message} — previous block carried forward`); }

// ── Non-Tadawul tickers (USD-quoted, e.g. US ETFs) priced from Yahoo so the dashboard's
// portfolio view can value any asset whose ticker appears here. Kept separate from
// `quotes` so they never enter the TASI universe / breadth / delisting logic.
// PRIVACY: this file and the snapshot are PUBLIC. The list is a broad set of widely held ETFs (one Yahoo
// spark batch of ≤ 20) so it never singles out a position; the log prints counts only. Never shorten it to
// the ETFs someone actually holds, and never add a ticker because one person owns it.
const EXTERNAL = ['SPY', 'VOO', 'IVV', 'VTI', 'QQQ', 'VT', 'VXUS', 'VEA', 'VWO', 'SCHD',
                  'VNQ', 'BND', 'TLT', 'GLD', 'IAU', 'SLV', 'IBIT', 'FBTC', 'ETHA', 'ARKK'];
const [extQuotes, extCloses] = [await fetchQuotes(EXTERNAL, auth), await fetchCloses(EXTERNAL)];
const external = {};
// Closes merged by trading day with the previous snapshot's (like the stocks: Yahoo's window drops days and
// moves forward; a split Yahoo applied rescales the older days). Counts only in the log (public).
const extMerge = { merged: 0, kept: 0, rescaled: 0, dropped: 0 };
const mergeExt = (s, c) => {
  const m = mergeExternalSeries(prevSnap?.external?.[s], c ? { closes: c.c, timestamps: c.t } : null, { maxYears: STOCK_HIST_YEARS });
  extMerge.merged++; extMerge.kept += m.info.keptLead + m.info.keptInner + m.info.keptTrail; extMerge.rescaled += m.info.rescaled; extMerge.dropped += m.info.dropped;
  return m;
};
for (const s of EXTERNAL) {
  const q = extQuotes[s], c = extCloses[s];
  if (q?.p > 0) { const m = mergeExt(s, c); external[s] = { p: q.p, c: q.c, ccy: 'USD', closes: m.closes, timestamps: m.timestamps }; }
  else if (prevSnap?.external?.[s]) external[s] = prevSnap.external[s]; // carry forward on a failed fetch
}

// Saudi open-ended mutual funds (6-digit Tadawul codes, 0120XX.SR style) are NOT
// carried by Yahoo Finance — verified empirically: the 6-digit fund codes tried
// return no quote from v7/quote or spark, while listed equities/REITs (4-digit),
// US ETFs and gold work fine. Some apps show these funds via a private data feed,
// not Yahoo. Leave this list empty unless a fund is confirmed on Yahoo; the
// dashboard prices funds manually or via its own client-side fallback.
const SAR_FUNDS = [];
if (SAR_FUNDS.length) {
  const [fq, fc] = [await fetchQuotes(SAR_FUNDS, auth), await fetchCloses(SAR_FUNDS)];
  // v7/quote carries the fund name; fall back to a chart-meta lookup if the crumb flow degraded.
  for (const s of SAR_FUNDS) {
    const q = fq[s], c = fc[s];
    if (q?.p > 0) { const m = mergeExt(s, c); external[s] = { p: q.p, c: q.c, ccy: 'SAR', closes: m.closes, timestamps: m.timestamps, fund: true }; }
    else if (prevSnap?.external?.[s]) external[s] = prevSnap.external[s];
  }
}
console.log(`External: ${Object.keys(external).length}/${EXTERNAL.length + SAR_FUNDS.length} ETFs priced · closes merged with the previous snapshot for ${extMerge.merged} (${extMerge.kept} previous-only days kept, ${extMerge.rescaled} rescaled, ${extMerge.dropped} dropped)`);   // counts only (public log)

// ── Gold spot → SAR/gram for manually-tracked gold holdings. ──────────────────
// Yahoo quotes gold in USD per troy ounce (XAUUSD=X spot, GC=F COMEX front-month
// as fallback). The dashboard tracks gold in SAR/gram, so convert here once:
//   SAR/gram = USD_per_oz / 31.1034768 (g per troy oz) × USDSAR (pegged 3.75).
// The chart endpoint needs no crumb, so this works even when the v7/quote auth
// flow is down. Carry the previous value forward on a total failure.
const G_PER_OZT = 31.1034768, USDSAR = 3.75;
async function fetchGold() {
  for (const sym of ['XAUUSD=X', 'XAU=X', 'GC=F']) {   // spot first; GC=F = COMEX futures fallback
    try {
      const j = await fetchJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`);
      const res = j?.chart?.result?.[0];
      const m = res?.meta;
      const usdOz = m?.regularMarketPrice;
      if (!(usdOz > 0)) continue;
      // Daily change vs the PREVIOUS TRADING DAY. meta.chartPreviousClose is the close
      // before the RANGE START (~5 sessions ago) — using it labels a 5-day move as daily.
      const dayCloses = (res?.indicators?.quote?.[0]?.close || []).filter(v => v > 0);
      const prev = (m?.regularMarketPreviousClose > 0) ? m.regularMarketPreviousClose
                 : (dayCloses.length >= 2 ? dayCloses[dayCloses.length - 2] : null);
      const change = prev > 0 ? r2((usdOz - prev) / prev * 100) : null;
      return { sarGram: r2(usdOz / G_PER_OZT * USDSAR), usdOz: r2(usdOz), change, sym, ts: Date.now() };
    } catch (e) { console.warn(`gold ${sym}: ${e.message}`); }
  }
  return null;
}
// ── Gold price HISTORY — daily USD/oz closes, as far back as Yahoo goes (GC=F: Aug 2000), for the
// portfolio's Opportunity Radar gold model (10-month trend rule, 12-month momentum, REAL price vs
// its 10-year real average, drawdown from the all-time high — the 10-year real average needs well
// over 10 years of prices to be tested on its own past). Stored ADDITIVELY in the gold object as
// gold.closes / gold.timestamps (+ histSym); old dashboards ignore the fields. The client
// converts to SAR/gram (× USDSAR 3.75 ÷ 31.1035) — the peg is constant, so ratios are identical.
// Source: Yahoo GC=F = the COMEX FRONT-MONTH futures contract, not spot (the spot symbols
// XAUUSD=X / XAU=X 404 on the chart API). It tracks spot closely (≈0.5%); each contract roll
// shifts the series by that small futures-vs-spot basis, which is noise for month/year signals.
// Merged BY TRADING DAY with the previous snapshot's history (fresh wins on the same day), so a
// failed or shorter fetch never loses history; trimmed to the last GOLD_HIST_YEARS (≈ 6.6k closes
// since 2000 ≈ 130 KB — the cap only matters decades from now).
const GOLD_HIST_YEARS = 30;
// Yahoo chart JSON → { timestamps:[sec], closes:[price] } oldest→newest, or null. Generic for any
// daily chart payload (used for gold and bitcoin).
function parseGoldHistory(j) {
  const res = j?.chart?.result?.[0];
  if (!res) return null;
  const ts = res.timestamp || [], cl = res.indicators?.quote?.[0]?.close || [];
  const timestamps = [], closes = [];
  for (let k = 0; k < Math.min(ts.length, cl.length); k++) {
    const t = Number(ts[k]), c = Number(cl[k]);
    if (t > 0 && c > 0 && Number.isFinite(c)) { timestamps.push(t); closes.push(Math.round(c * 100) / 100); }
  }
  return closes.length ? { timestamps, closes } : null;
}
// Union the previous history with this run's (fresh wins per UTC day), keep the last `keepYears`.
function mergeDailyHistory(prev, fresh, keepYears, nowSec = Date.now() / 1000) {
  const u = unionByDay(prev?.closes?.length ? prev : null, fresh);
  const minSec = nowSec - keepYears * 365.25 * DAY;
  const keep = [];
  for (let i = 0; i < u.timestamps.length; i++) if (u.timestamps[i] >= minSec) keep.push(i);
  return { timestamps: keep.map(i => u.timestamps[i]), closes: keep.map(i => u.closes[i]) };
}
function mergeGoldHistory(prevGold, fresh, nowSec = Date.now() / 1000) {
  return mergeDailyHistory(prevGold, fresh, GOLD_HIST_YEARS, nowSec);
}
// A DAILY series (median gap ≤ 5 days). Yahoo may silently coarsen a long range to weekly/monthly
// bars — such a payload would wreck the 200-day / 10-month averages, so it is rejected.
function isDailyHistory(h) {
  const ts = h?.timestamps || [];
  if (ts.length < 3) return false;
  const g = [];
  for (let i = 1; i < ts.length; i++) g.push(ts[i] - ts[i - 1]);
  g.sort((a, b) => a - b);
  return g[Math.floor(g.length / 2)] <= 5 * DAY;
}
// Daily history for a Yahoo symbol: the longest range first (`max`), then shorter fallbacks. Every
// failure is logged; returns null when nothing usable arrived (the caller carries the old history).
async function fetchDailyHistory(sym, label, get = fetchJSON, minCloses = 200) {
  const enc = encodeURIComponent(sym);
  for (const [host, range] of [['query1', 'max'], ['query2', 'max'], ['query1', '10y'], ['query2', '10y'], ['query1', '5y']]) {
    try {
      const h = parseGoldHistory(await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${enc}?range=${range}&interval=1d`));
      if (h && h.closes.length >= minCloses && isDailyHistory(h)) {
        console.log(`${label} history ${host}/${range}: OK ${h.closes.length} closes ${isoDay(h.timestamps[0])} → ${isoDay(h.timestamps[h.timestamps.length - 1])}`);
        return h;
      }
      console.warn(`${label} history ${host}/${range}: ${!h ? 'no result' : h.closes.length < minCloses ? `only ${h.closes.length} closes` : 'not daily bars'}`);
    } catch (e) { console.warn(`${label} history ${host}/${range}: ${e.message}`); }
  }
  return null;
}
// Yahoo coarsens `range=max` to MONTHLY bars (seen 2026-12-02: gold "not daily", BTC 147 closes), so
// only the last 10 years arrive daily. Older daily history is BACKFILLED once with explicit
// period1/period2 windows (≤ 5 years each, walking back from the earliest close we have to
// `targetStartSec`); each window must itself be daily bars. The merged history is carried in the
// snapshot, so once the backfill has succeeded it is never requested again.
async function backfillDaily(sym, label, earliestSec, targetStartSec, get = fetchJSON) {
  const enc = encodeURIComponent(sym);
  let acc = null, end = Math.floor(earliestSec);
  for (let k = 0; k < 8 && end > targetStartSec + 30 * DAY; k++) {
    const start = Math.max(Math.floor(targetStartSec), Math.floor(end - 5 * 365.25 * DAY));
    try {
      const h = parseGoldHistory(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${enc}?period1=${start}&period2=${end}&interval=1d`));
      if (!h || h.closes.length < 50 || !isDailyHistory(h)) {
        console.warn(`${label} backfill ${isoDay(start)}→${isoDay(end)}: ${!h ? 'no result' : h.closes.length < 50 ? `only ${h.closes.length} closes` : 'not daily bars'} — stopping`);
        break;
      }
      acc = unionByDay(acc, h);
      console.log(`${label} backfill ${isoDay(start)}→${isoDay(end)}: OK ${h.closes.length} daily closes`);
    } catch (e) { console.warn(`${label} backfill ${isoDay(start)}→${isoDay(end)}: ${e.message} — stopping`); break; }
    end = start;
  }
  return acc && acc.closes.length ? acc : null;
}
// Backfill a merged history {timestamps, closes} back to targetStartSec when it starts later.
async function withBackfill(h, sym, label, targetStartSec, keepYears, get = fetchJSON) {
  if (!h?.timestamps?.length || h.timestamps[0] <= targetStartSec + 60 * DAY) return h;
  const old = await backfillDaily(sym, label, h.timestamps[0], targetStartSec, get);
  return old ? mergeDailyHistory(old, h, keepYears) : h;
}
const GOLD_HIST_START = Date.UTC(2000, 8, 1) / 1000;     // GC=F daily data on Yahoo starts Aug/Sep 2000
const BTC_HIST_START  = Date.UTC(2014, 8, 17) / 1000;    // BTC-USD on Yahoo starts 2014-09-17

async function fetchGoldHistory(get = fetchJSON) {
  return fetchDailyHistory('GC=F', 'gold', get);
}

// ── Bitcoin price HISTORY — daily BTC-USD closes since Yahoo's start (Sep 2014), for the radar's
// bitcoin model (spot-bitcoin ETFs hold bitcoin 1:1 minus a small fee, and an ETF's own
// history only starts in Jan 2024 — far too short for cycle signals). Stored ADDITIVELY as
//   crypto: { BTC: { closes: [usd], timestamps: [sec], sym: 'BTC-USD', fetched: <ms of last good fetch> } }
// Same rules as gold: merged by UTC day with the previous snapshot (fresh wins), a failed fetch
// carries the previous history forward unchanged (≈ 4.5k closes ≈ 90 KB).
const CRYPTO_HIST_YEARS = 30;
function buildCrypto(prevCrypto, freshBtc, nowMs = Date.now()) {
  const prev = prevCrypto?.BTC;
  const h = mergeDailyHistory(prev, freshBtc, CRYPTO_HIST_YEARS, nowMs / 1000);
  if (!h.closes.length) return null;
  return { ...(prevCrypto || {}),
           BTC: { closes: h.closes, timestamps: h.timestamps, sym: 'BTC-USD', fetched: freshBtc ? nowMs : (prev?.fetched || 0) } };
}
async function fetchCryptoHistory(get = fetchJSON) {
  return fetchDailyHistory('BTC-USD', 'bitcoin', get, 400);
}
let gold = (await fetchGold()) || prevSnap?.gold || null;
const goldHist = await fetchGoldHistory();
if (!gold && goldHist) {   // quote failed but history arrived — price from its last close
  const n = goldHist.closes.length, usdOz = goldHist.closes[n - 1], prev = goldHist.closes[n - 2];
  gold = { sarGram: r2(usdOz / G_PER_OZT * USDSAR), usdOz, change: prev > 0 ? r2((usdOz - prev) / prev * 100) : null, sym: 'GC=F', ts: Date.now() };
}
if (gold) {
  let h = mergeGoldHistory(prevSnap?.gold, goldHist);
  try { h = await withBackfill(h, 'GC=F', 'gold', GOLD_HIST_START, GOLD_HIST_YEARS); } catch (e) { console.warn(`gold backfill: ${e.message}`); }
  if (h.closes.length) gold = { ...gold, closes: h.closes, timestamps: h.timestamps, histSym: 'GC=F' };
  if (h.closes.length) console.log(`Gold history: ${h.closes.length} daily closes ${isoDay(h.timestamps[0])} → ${isoDay(h.timestamps[h.timestamps.length - 1])}${goldHist ? '' : ' (fetch failed — previous history carried forward)'}`);
  else console.warn('Gold history: unavailable (no previous history to carry)');
}
console.log(gold ? `Gold: ${gold.sarGram} SAR/gram (${gold.usdOz} USD/oz via ${gold.sym})` : 'Gold: unavailable this run');

// Bitcoin history (radar's bitcoin model for spot-bitcoin ETFs). Never fatal.
// Dollar index (DXY) for the gold card's information line: only four numbers are kept. A failed fetch keeps the previous ones (the page hides them after 12 days).
let dollar = prevSnap?.dollar || null;
try {
  const h = await fetchDailyHistory('DX-Y.NYB', 'dollar index'), c = h?.closes || [];
  if (c.length > 260 && c.at(-1) > 50 && c.at(-1) < 200) dollar = { p: +c.at(-1).toFixed(2), ma200: +(c.slice(-200).reduce((a, b) => a + b, 0) / 200).toFixed(2), y1: +(c.at(-1) / c.at(-253) - 1).toFixed(4), asOf: isoDay(h.timestamps.at(-1)) };
  console.log(`Dollar index: ${dollar ? `${dollar.p}, 200-day average ${dollar.ma200}, 12 months ${(dollar.y1 * 100).toFixed(1)} % (${dollar.asOf})` : 'no data'}`);
} catch (e) { console.warn(`Dollar index: ${e.message} — keeping the previous figures`); }
let crypto = prevSnap?.crypto || null;
try {
  const btcHist = await fetchCryptoHistory();
  crypto = buildCrypto(prevSnap?.crypto, btcHist);
  if (crypto?.BTC) {
    const bf = await withBackfill(crypto.BTC, 'BTC-USD', 'bitcoin', BTC_HIST_START, CRYPTO_HIST_YEARS);
    if (bf !== crypto.BTC) crypto = { ...crypto, BTC: { ...crypto.BTC, closes: bf.closes, timestamps: bf.timestamps } };
  }
  const b = crypto?.BTC;
  if (b) console.log(`Bitcoin history: ${b.closes.length} daily closes ${isoDay(b.timestamps[0])} → ${isoDay(b.timestamps[b.timestamps.length - 1])} (last ${b.closes[b.closes.length - 1]} USD)${btcHist ? '' : ' — fetch failed, previous history carried forward'}`);
  else console.warn('Bitcoin history: unavailable (fetch failed and no previous history to carry)');
} catch (e) { console.warn(`Bitcoin history: ${e.message} — previous block carried forward`); }

// Fill quote gaps from spark closes (price = last close, change = vs previous).
// Record the LAST ACTUAL TRADE time per derived quote: Yahoo keeps serving old spark
// history for suspended/delisted stocks, so "spark answered" must not mean "traded today".
let derived = 0;
const derivedLastTrade = {};
// Only THIS RUN's Yahoo closes count here (a series carried from the previous snapshot proves nothing new).
for (const t of tickers) {
  if (quotes[t] || !freshCloses[t]) continue;
  const c = freshCloses[t].c, tArr = freshCloses[t].t || [];
  if (c.length < 2) continue;
  let lastMs = tArr.length ? tArr[tArr.length - 1] : 0;
  if (lastMs && lastMs < 1e12) lastMs *= 1000;
  const staleDays = lastMs ? (Date.now() - lastMs) / 86400000 : null;
  quotes[t] = { p: c[c.length - 1], c: r2((c[c.length - 1] - c[c.length - 2]) / c[c.length - 2] * 100),
    pe: null, eps: null, pb: null, mc: null, v: null, av: null, h52: r2(Math.max(...c)), l52: r2(Math.min(...c)), dy: null,
    ...(staleDays > 7 ? { frozen: Math.round(staleDays) } : {}) };   // frozen = days since last real trade
  derivedLastTrade[t] = lastMs || 0;
  derived++;
}

// When the crumb flow breaks, quotes degrade to price-only (pe/eps/pb/mc/dy all null).
// Don't let that permanently replace a snapshot that HAD fundamentals — carry the
// previous run's fundamentals forward per ticker until v7/quote works again.
let carried = 0;
for (const [t, q] of Object.entries(quotes)) {
  const old = prevSnap?.quotes?.[t];
  if (!old || q.pe != null || q.mc != null) continue;
  for (const k of ['pe', 'eps', 'pb', 'mc', 'av', 'h52', 'l52', 'dy']) {
    if (q[k] == null && old[k] != null) q[k] = old[k];
  }
  carried++;
}
if (carried) console.warn(`Carried fundamentals forward from previous snapshot for ${carried} tickers (crumb flow degraded?)`);

// Daily closes = Yahoo's fresh 5y window MERGED BY TRADING DAY with the previous snapshot (fresh wins the same
// day; days only the previous snapshot has are kept — older than the window, dropped by Yahoo, or after Yahoo's
// last bar at night — rescaled onto the fresh basis when Yahoo applied a split; a stock missing from this run
// keeps its series). Before 2026-12-05 the fresh download REPLACED the stored series: days were lost for good
// (2026-11-15), the first close moved forward ~1 day per day and night runs published an older last close.
// The last close day of a series can never move backwards (asserted in the merge). Never commit an empty map.
const nFresh = Object.keys(freshCloses).length;
if (nFresh < tickers.length * 0.3) console.warn(`Closes sparse this run (${nFresh}/${tickers.length} from Yahoo) — the rest carried from the previous snapshot`);
const mergedCloses = mergeClosesMap(prevSnap?.closes, freshCloses, tickers, { maxYears: STOCK_HIST_YEARS });
console.log(describeMerge(mergedCloses.stats));
// Days Yahoo's spark feed dropped for one stock are put back from the daily OHLCV files (they have them, with volume). Its backtest came out
// lower (scripts/lab/closes_refill_results.md); the owner chose the more complete data (2026-12-22). CLOSES_REFILL=0 switches it off.
const refilled = fillClosesFromOhlcv(mergedCloses.closes, tk => { const p = join(ROOT, 'data', 'ohlcv', `${tk.slice(0, 4)}.json`); return existsSync(p) ? readPrevSnapshot(p) : null; });
const REFILL = process.env.CLOSES_REFILL !== '0', closes = REFILL ? refilled.closes : mergedCloses.closes;
if (refilled.stats.days) console.log(`Closes: ${refilled.stats.days} missing trading days of ${refilled.stats.stocks} stocks ${REFILL ? 'refilled from data/ohlcv' : 'exist in data/ohlcv (refill is off)'}${refilled.stats.basis ? ` (${refilled.stats.basis} refused: neighbouring days disagree)` : ''}`);
if (tasi?.quoteOnly && prevSnap?.tasi?.timestamps?.length) {
  // Only today's price is available: append it to the saved history (same day → replace).
  const u = unionByDay(prevSnap.tasi, { timestamps: [tasi.time], closes: [tasi.price] });
  const n = u.closes.length;
  // "Change" means vs the PREVIOUS SESSION. Only fall back to the saved history's prior
  // close when it is recent (≤5 days) — after a gap (e.g. the Sep→Nov freeze) comparing to
  // a months-old close showed a fake one-day move of −6.6%.
  const priorRecent = n >= 2 && (u.timestamps[n - 1] - u.timestamps[n - 2]) <= 5 * DAY;
  const prevClose = tasi.prevClose ?? (priorRecent ? u.closes[n - 2] : null);
  tasi = finishTasi(u.closes, u.timestamps, tasi.price, prevClose);
  if (prevSnap.tasi.reconDays?.length) tasi.reconDays = prevSnap.tasi.reconDays;   // keep rebuilt-day flags
  console.log(`TASI: appended ${tasi.price} for ${tasi.asOf} to saved history (${n} closes)`);
} else if (tasi?.quoteOnly) {
  tasi = finishTasi([tasi.price], [tasi.time], tasi.price, tasi.prevClose);
} else if (tasi) {
  // Real history arrived: it wins over previously REBUILT days on overlap — drop their flags.
  const freshDays = new Set(tasi.timestamps.map(t => Math.floor(t / DAY)));
  const u = unionByDay(prevSnap?.tasi, tasi);
  const keepRecon = (prevSnap?.tasi?.reconDays || []).filter(d => !freshDays.has(d));
  tasi = { ...tasi, timestamps: u.timestamps, closes: u.closes, ...(keepRecon.length ? { reconDays: keepRecon } : {}) };
} else if (prevSnap?.tasi) {
  // Carry forward, but SAY so in the data: the dashboard can show the index as stale
  // instead of presenting a weeks-old level as today's.
  const t = prevSnap.tasi, lastTs = t.timestamps?.[t.timestamps.length - 1];
  tasi = { ...t, stale: true, asOf: t.asOf || (lastTs ? new Date(lastTs * 1000).toISOString().slice(0, 10) : null) };
  console.warn(`TASI index missing this run — carried forward, marked stale (as of ${tasi.asOf})`);
}

// Fill any multi-week holes in the index history from the constituents (pinned to real
// closes at both ends). Never throws — a failure just leaves the gap.
if (tasi && !tasi.stale) { try { tasi = fillTasiGaps(tasi, closes, quotes); } catch (e) { console.warn(`TASI recon: ${e.message}`); } }

const nq = Object.keys(quotes).length, nc = Object.keys(closes).length;
console.log(`Quotes: ${nq} (${derived} derived from closes) · Closes: ${nc} · TASI: ${tasi ? 'OK' : 'MISSING'}`);
if (nq < tickers.length * 0.5) {
  console.error(`Only ${nq}/${tickers.length} quotes — refusing to overwrite snapshot with bad data`);
  process.exit(1);
}

// ── Delisting tracker ──────────────────────────────────────────────────────
// `seen` records when each ticker last returned a quote. Tickers silent for 35+
// days (≈ a month of trading incl. Saudi weekends/holidays) are flagged as
// `delisted` — the dashboard greys them out and drops them from market stats.
const seen = { ...(prevSnap?.seen || {}) };
const now = Date.now();
// A real v7 quote proves the ticker is alive; a spark-DERIVED quote only proves it
// traded as of its last close — advance the delist clock only to that date, or a
// suspended stock whose stale spark history Yahoo keeps serving never gets flagged.
for (const t of Object.keys(quotes)) {
  seen[t] = derivedLastTrade[t] !== undefined ? Math.max(seen[t] || 0, derivedLastTrade[t]) : now;
}
for (const t of tickers) if (seen[t] == null) seen[t] = now; // start the clock at first observation
for (const t of Object.keys(seen)) if (!tickers.includes(t)) delete seen[t]; // dropped from universe
const DELIST_MS = 35 * 24 * 36e5;
// Suspended: Yahoo keeps quoting a suspended stock at its last price — but with no volume today AND a 3-month average volume of 0
// (review 2026-12-22: 2 stocks without a single trade for 8 and 15 months were still scored and ranked). Comes back by itself with the first trade.
const suspended = tickers.filter(t => quotes[t] && quotes[t].v === 0 && quotes[t].av === 0);
const delisted = tickers.filter(t => (seen[t] != null && now - seen[t] > DELIST_MS) || suspended.includes(t));
if (delisted.length) console.warn(`Possibly delisted/suspended (${delisted.length}): ${delisted.join(', ')}${suspended.length ? ` — no trade for 3 months: ${suspended.join(', ')}` : ''}`);

// Dividends + splits (once a day; carried forward otherwise / on failure). Never fatal.
let events = prevSnap?.events || null;
try { events = await fetchEvents(tickers, prevSnap?.events); }
catch (e) { console.warn(`Events: ${e.message} — previous block carried forward`); }

// Quote dividend-yield guard: Yahoo's trailing yield was stored unchecked (one stock 35.9 % with no dividend in 11 years of
// events). Null it when > 20 %, or > 3× the yield of the last 13 months of event dividends (min 1 %). Never fatal.
try {
  const g = guardQuoteDy(quotes, events, Date.now() / 1000);
  if (g.nulled.length) console.warn(`Dividend yield: ${g.nulled.length} of ${g.checked} quote values nulled as implausible (> 20 %, or > 3× the last 13 months of dividends): ` +
    g.nulled.slice(0, 15).map(x => `${x.tk} ${(x.dy * 100).toFixed(1)}%${x.implied != null ? ` vs ${(x.implied * 100).toFixed(1)}%` : ''}`).join(', ') + (g.nulled.length > 15 ? ' …' : ''));
  else console.log(`Dividend yield: ${g.checked} quote values checked, none implausible`);
} catch (e) { console.warn(`Dividend yield guard: ${e.message}`); }

// Dividend PAYMENT dates (additive `divPay`, accumulated; scripts/lib/dividends.mjs): v7 dividendDate, then quoteSummary
// calendarEvents (same crumb) for stocks with a recent / upcoming ex-date and no v7 date (≤ 60 requests). Never fatal.
let divPay = prevSnap?.divPay || null;
try {
  const qd = {}; for (const t of tickers) if (quoteDivDates[t]) qd[t] = quoteDivDates[t];
  // calendarEvents OFF by default (2026-12-06): every run asked ~44 stocks and Yahoo never had a payment date for a .SR
  // stock (first real runs: 0 dates) — the dashboard estimates the payment day instead. DIVPAY_CE=1 turns it back on.
  const getCE = auth && process.env.DIVPAY_CE === '1' ? (tk => fetchJSON(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(tk)}?modules=calendarEvents&crumb=${encodeURIComponent(auth.crumb)}`,
    { ...UA, Cookie: auth.cookie }, 1, 10000)) : null;
  const r = await collectDivPay({ tickers, quoteDiv: qd, events, prev: prevSnap?.divPay, get: getCE, nowSec: Date.now() / 1000,
    quotesOk: !!auth && Object.values(quotes).some(q => q.pe != null || q.mc != null) });
  divPay = r.block;
  console.log(`dividend pay dates: ${r.block.stats.stocks} stocks (v7 ${r.stats.v7}, calendarEvents ${r.stats.ce}), pairs total ${r.block.stats.pairs}` +
    ` · ${r.added} new, ${r.changed} revised · v7 replies with a date: ${Object.keys(qd).length}` +
    (getCE ? ` · calendarEvents ${r.stats.ceReq} answered / ${r.stats.ceFail} failed of ${r.stats.ceTried} tried (${r.stats.ceCands} candidates)` : ` · calendarEvents off${auth ? '' : ' (no crumb)'}`) +
    (r.stats.dropped ? ` · ${r.stats.dropped} dates outside ex … ex+120 d dropped` : ''));
} catch (e) { console.warn(`dividend pay dates: ${e.message} — previous block carried forward`); }

// ── Interest rates (scripts/lib/rates.mjs): US 10-year Treasury yield (official daily CSV) + SAMA repo rate (BIS policy-rate
// series; TradingView for the current value). Every run (2–3 small requests); merged with the previous block, a failed source
// is carried forward, never fatal. The dashboard's fair values read them (risk-free rate) — see the page's _rates* helpers.
let rates = prevSnap?.rates || null;
try {
  const now = Date.now();
  const years = ustYearsToFetch(prevSnap?.rates?.us10y?.d, now);
  let ust = [];
  for (const y of years) { const t = await fetchText(ustUrl(y), { headers: { Accept: 'text/csv' } }); const rows = t ? parseUstCsv(t) : null; if (rows) ust = ust.concat(rows); }
  const bisTxt = await fetchText(bisRepoUrl(repoStartISO(prevSnap?.rates?.repo)), { headers: { Accept: 'text/csv' } });
  const repo = bisTxt ? parseBisCsv(bisTxt) : null;
  let tvRepo = null;
  try { const tj = JSON.parse((await fetchText(TV_SYMBOL_URL(TV_REPO_SYMBOL))) || 'null'); if (tj && typeof tj.close === 'number') tvRepo = { v: tj.close, at: new Date(now + 3 * 36e5).toISOString().slice(0, 10) }; } catch (e) {}
  const r = buildRatesBlock(prevSnap?.rates, { ust: ust.length ? ust : null, repo: repo && repo.length ? repo : null, tvRepo, nowMs: now });
  rates = r.block;
  console.log(describeRates(rates, r.info));
} catch (e) { console.warn(`Rates: ${e.message} — previous block carried forward`); }

const snapshot = { generated: Date.now(), generatedISO: new Date().toISOString(), quotes, closes, tasi, seen, delisted, gdp, external, gold, fx: { USDSAR: 3.75 },
                   ...(events ? { events } : {}), ...(crypto ? { crypto } : {}), ...(dollar ? { dollar } : {}), ...(gdpQ ? { gdpQ } : {}), ...(gdpF ? { gdpF } : {}), ...(divPay ? { divPay } : {}),
                   ...(rates ? { rates } : {}) };
mkdirSync(join(ROOT, 'data'), { recursive: true });
// Plain JSON exactly as before unless DATA_ENCRYPT=1 and DATA_KEY are both set (scripts/lib/data_crypto.mjs)
const wr = writeDataJSON(join(ROOT, 'data', 'market_snapshot.json'), snapshot);
console.log(`Wrote data/market_snapshot.json (${(JSON.stringify(snapshot).length / 1048576).toFixed(2)} MB${wr.encrypted ? `, encrypted ${(wr.bytes / 1048576).toFixed(2)} MB` : ''})`);

// ── Monthly gold since 1968 + US consumer prices (scripts/lib/gold_long.mjs) for the page's gold evaluator — grows by one line a month; never fatal ──
try {
  const p = join(ROOT, 'data', 'gold_long.json');
  if (existsSync(p)) {
    const prev = JSON.parse(readFileSync(p, 'utf8')), today = new Date().toISOString().slice(0, 10), lastCpi = prev.cpi[prev.cpi.length - 1][0];
    const behind = (Date.parse(today) - Date.parse(lastCpi + '-01')) / 864e5 > 40;   // a new month is published around the 12th
    const txt = behind ? await fetchText(CPI_URL).catch(e => { console.warn(`Consumer prices: ${e.message}`); return null; }) : null;
    let cb = null; if (prev.cb && prev.cb.length) { const lastCb = prev.cb[prev.cb.length - 1][0];   // central banks: a new month comes about two months later
      if ((Date.parse(today) - Date.parse(lastCb + '-01')) / 864e5 > 75) try { cb = parseImfGold(await fetchText(CB_URL(+today.slice(0, 4) - 1))); console.log(`Official gold holdings (IMF): ${cb ? cb.length + ' months to ' + cb[cb.length - 1].join(' ') + ' t' : 'nothing readable'}`); } catch (e) { console.warn(`Official gold holdings (IMF): ${e.message}`); } }
    const r = updateGoldLong(prev, { daily: gold, cpi: txt ? parseCpiCsv(txt) : null, cb, nowISO: today });
    if (r.file !== prev) { writeFileSync(p, formatGoldLong(r.file)); console.log(`Gold history: +${r.added} month(s), consumer prices +${r.cpiAdded}, official holdings +${r.cbAdded}`); }
  }
} catch (e) { console.warn(`Gold history: ${e.message} — kept as it was`); }

// ── Daily OHLCV history (scripts/lib/ohlcv.mjs): one file per stock in data/ohlcv/ + data/ohlcv/index.json ──
// Yahoo's chart endpoint (the spark closes above carry no open / high / low / volume). Each stock is BACKFILLED ONCE (5 years;
// marker `bf` in its file and index row) and then TOPPED UP at most once per Riyadh trading day after the close; stored days
// are never dropped. Runs after the snapshot is written, one polite request at a time; NEVER fatal: any failure keeps the
// stored files, a stock left out (time budget / Yahoo refusing) is picked up next run. Each file is read with readPrevSnapshot
// and written with writeDataJSON (plain JSON one year per line today; follows the dormant encryption switch). Only changed
// files are written. For candles / volume / high-low analyses only — the merged closes above, the scores and the backtest
// never read these files. OHLCV=0 switches the step off; OHLCV_MAX_BACKFILL / OHLCV_BUDGET_S override the per-run limits.
async function updateOhlcvStep(ohlcvTickers, closesMap) {
  if (process.env.OHLCV === '0') { console.log('ohlcv: off (OHLCV=0)'); return; }
  const dir = join(ROOT, 'data', 'ohlcv'), idxPath = join(dir, 'index.json');
  const fileOf = tk => join(dir, ohlcvFileName(tk));
  try {
    const index = readPrevSnapshot(idxPath);   // locked / unreadable index → throws → nothing written this run
    mkdirSync(dir, { recursive: true });
    const r = await updateOhlcv({
      tickers: ohlcvTickers, index, closes: closesMap, nowMs: Date.now(),
      readFile: tk => readPrevSnapshot(fileOf(tk)),
      writeFile: (tk, obj) => writeDataJSON(fileOf(tk), obj, { format: formatOhlcvFile }),
      get: url => fetchJSON(url, UA, 1, 15000), sleep, log: m => console.log(m), warn: m => console.warn(m),
      maxBackfill: Number(process.env.OHLCV_MAX_BACKFILL) > 0 ? Number(process.env.OHLCV_MAX_BACKFILL) : OHLCV_MAX_BACKFILL,
      budgetMs: Number(process.env.OHLCV_BUDGET_S) > 0 ? Number(process.env.OHLCV_BUDGET_S) * 1000 : OHLCV_BUDGET_MS,
    });
    if (r.indexChanged) writeDataJSON(idxPath, r.index, { format: formatOhlcvIndex });
    let bytes = 0;
    try { for (const f of readdirSync(dir)) if (f.endsWith('.json')) bytes += statSync(join(dir, f)).size; } catch (e) { bytes = null; }
    console.log(describeOhlcv(r, bytes));
    if (r.failed.length) console.warn(`ohlcv: failed this run (stored files kept, retried later): ${r.failed.slice(0, 20).join(' ')}${r.failed.length > 20 ? ' …' : ''}`);
  } catch (e) {
    console.warn(`ohlcv: ${e.message} — stored files kept unchanged`);
  }
}
// Delisted / suspended tickers are not asked (Yahoo has nothing new for them); their stored files stay as they are.
await updateOhlcvStep(tickers.filter(t => !delisted.includes(t)), closes);
// TASI index daily bar from TradingView's scanner (no index history anywhere — the candles are recorded from 2026-12-14 on;
// see tasiBarFromScan). Never fatal; a skipped day is only logged.
async function updateTasiOhlcStep(tasiSnap) {
  if (process.env.OHLCV === '0') return;
  const path = join(ROOT, 'data', 'ohlcv', TASI_OHLCV_FILE);
  try {
    const prev = readPrevSnapshot(path);
    const txt = await fetchText(TV_SCAN_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(tasiScanBody()) });
    let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
    const bar = tasiBarFromScan(j, tasiSnap, Date.now());
    if (bar.why) { console.log(`TASI candle: not recorded this run — ${bar.why}`); return; }
    const m = mergeTasiBar(prev, bar, Date.now());
    if (m.changed) { mkdirSync(join(ROOT, 'data', 'ohlcv'), { recursive: true }); writeDataJSON(path, m.out, { format: formatOhlcvFile }); }
    console.log(`TASI candle: ${new Date(bar.t[0] * 1000).toISOString().slice(0, 10)} O ${bar.o[0]} H ${bar.h[0]} L ${bar.l[0]} C ${bar.c[0]} · ${m.out.n} recorded day(s)${m.changed ? '' : ' (unchanged)'}`);
  } catch (e) { console.warn(`TASI candle: ${e.message} — stored file kept`); }
}
await updateTasiOhlcStep(tasi);
