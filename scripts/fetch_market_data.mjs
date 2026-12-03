#!/usr/bin/env node
// Fetches live Tadawul market data from Yahoo Finance SERVER-SIDE (no CORS limits)
// and writes data/market_snapshot.json, which the dashboard loads same-origin from
// GitHub Pages. Run by .github/workflows/market-data.yml on a schedule.
//
// Output shape (kept compact — the dashboard maps it back to its own fields):
// {
//   generated: 1760000000000, generatedISO: "...",
//   quotes: { "1010.SR": { p, c, pe, eps, pb, mc, v, av, h52, l52, dy } },
//   closes: { "1010.SR": { c: [..], t: [..] } },          // ~5y daily
//   tasi:   { price, change, closes, timestamps, ytdReturn },
//   events: { fetched, data: { "1010.SR": { d: [[exDateSec, amt], ..], s: [[sec, num, den], ..] } }, stats }
//   gold:   { sarGram, usdOz, change, sym, ts, closes: [usdOz..], timestamps: [sec..], histSym }  // daily since ~2000
//   crypto: { BTC: { closes: [usd..], timestamps: [sec..], sym: 'BTC-USD', fetched } }       // daily since ~2014
// }

import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPrevSnapshot, writeDataJSON } from './lib/data_crypto.mjs';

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
  const ytdReturn = y0 >= 0 && closes[y0] ? r4((price - closes[y0]) / closes[y0]) : null;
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

// ── main ──
const tickers = extractTickers();
console.log(`Tickers: ${tickers.length}`);

// Previous snapshot — fundamentals fallback if this run's crumb flow breaks. Plain JSON or, once data
// encryption is switched on, an encrypted envelope (DATA_KEY). Missing/corrupt → null as before; an encrypted
// file that cannot be opened STOPS the run (it carries TASI/gold/BTC histories that must never be dropped).
const prevSnap = readPrevSnapshot(join(ROOT, 'data', 'market_snapshot.json'));

const auth = await getCrumb();
console.log(auth ? 'Yahoo crumb OK' : 'No crumb — falling back to spark-derived quotes');

let [quotes, closes, tasi] = [
  await fetchQuotes(tickers, auth),
  await fetchCloses(tickers),
  await fetchTasi(),
];

// Saudi GDP — carry the previous snapshot forward if the WB call hiccups so the
// Buffett denominator never silently drops to its hardcoded fallback.
const gdp = (await fetchGDP()) || prevSnap?.gdp || null;
if (gdp) console.log(`GDP: ${Object.keys(gdp).length} years (latest ${Math.max(...Object.keys(gdp).map(Number))})`);
else console.warn('GDP: unavailable this run — dashboard will use its hardcoded table');

// ── Non-Tadawul tickers (USD-quoted, e.g. US ETFs) priced from Yahoo so the dashboard's
// portfolio view can value any asset whose ticker appears here. Kept separate from
// `quotes` so they never enter the TASI universe / breadth / delisting logic.
const EXTERNAL = ['IBIT'];
const [extQuotes, extCloses] = [await fetchQuotes(EXTERNAL, auth), await fetchCloses(EXTERNAL)];
const external = {};
for (const s of EXTERNAL) {
  const q = extQuotes[s], c = extCloses[s];
  if (q?.p > 0) external[s] = { p: q.p, c: q.c, ccy: 'USD', closes: c?.c || [], timestamps: c?.t || [] };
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
    if (q?.p > 0) external[s] = { p: q.p, c: q.c, ccy: 'SAR', closes: c?.c || [], timestamps: c?.t || [], fund: true };
    else if (prevSnap?.external?.[s]) external[s] = prevSnap.external[s];
  }
}
console.log(`External: ${Object.keys(external).length}/${EXTERNAL.length + SAR_FUNDS.length} priced (${Object.keys(external).join(', ') || 'none'})`);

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
// bitcoin model (spot-bitcoin ETFs such as IBIT hold bitcoin 1:1 minus a small fee, and IBIT's own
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

// Bitcoin history (radar's bitcoin model for IBIT & other spot-bitcoin ETFs). Never fatal.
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
for (const t of tickers) {
  if (quotes[t] || !closes[t]) continue;
  const c = closes[t].c, tArr = closes[t].t || [];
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

// Spark can fail wholesale while v7 succeeds — never commit an empty/sparse closes map
// or a null TASI over good previous data (fresh sessions would lose all price history
// and the technical scores would silently vanish until the next successful run).
if (Object.keys(closes).length < tickers.length * 0.3 && prevSnap?.closes) {
  let cf = 0;
  for (const [t, c] of Object.entries(prevSnap.closes)) if (!closes[t]) { closes[t] = c; cf++; }
  if (cf) console.warn(`Closes sparse this run — carried ${cf} close-series forward from previous snapshot`);
}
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
const delisted = tickers.filter(t => seen[t] != null && now - seen[t] > DELIST_MS);
if (delisted.length) console.warn(`Possibly delisted/suspended (${delisted.length}): ${delisted.join(', ')}`);

// Dividends + splits (once a day; carried forward otherwise / on failure). Never fatal.
let events = prevSnap?.events || null;
try { events = await fetchEvents(tickers, prevSnap?.events); }
catch (e) { console.warn(`Events: ${e.message} — previous block carried forward`); }

const snapshot = { generated: Date.now(), generatedISO: new Date().toISOString(), quotes, closes, tasi, seen, delisted, gdp, external, gold, fx: { USDSAR: 3.75 },
                   ...(events ? { events } : {}), ...(crypto ? { crypto } : {}) };
mkdirSync(join(ROOT, 'data'), { recursive: true });
// Plain JSON exactly as before unless DATA_ENCRYPT=1 and DATA_KEY are both set (scripts/lib/data_crypto.mjs)
const wr = writeDataJSON(join(ROOT, 'data', 'market_snapshot.json'), snapshot);
console.log(`Wrote data/market_snapshot.json (${(JSON.stringify(snapshot).length / 1048576).toFixed(2)} MB${wr.encrypted ? `, encrypted ${(wr.bytes / 1048576).toFixed(2)} MB` : ''})`);
