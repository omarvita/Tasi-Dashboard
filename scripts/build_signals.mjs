#!/usr/bin/env node
// Headless signals feed → data/signals.json (schema v1: see the comment at the top of
// scripts/lib/signals_diff.mjs). The data an installable / Android app reads to notify the owner.
// Same approach as scripts/run_backtest.mjs: serves this repo on 127.0.0.1, opens TASI_Dashboard.html in
// headless Chromium with EVERY non-local request blocked (the page runs on the bundled snapshots in data/
// alone), waits until the market + statements snapshots are applied and the page has settled (fair values
// computed, every pending rescore done, scores stable), then reads the dashboard's OWN numbers: Combined
// score and its components, signal, live rank, fair value, momentum, Piotroski, latest statement periods,
// the market risk dial and the gold / bitcoin radar zones. Fresh browser profile → the DEFAULT weights and
// no portfolio / watchlist can exist. Events = diff against the previous data/signals.json (read before it
// is overwritten). Refuses to write (exit 1) when the result looks broken — e.g. a Combined score that the
// published components + weights do not reproduce, or ranks that are not 1..N.
// After the feed is written, the same values (+ the snapshot prices, dividend / split events and TASI close)
// advance the LIVE TRACK RECORD data/paper.json (forward paper portfolio, scripts/lib/paper.mjs): read the
// previous record (exists but unreadable → FAIL, never restart it silently), one step, write it back.
//   node scripts/build_signals.mjs        (SIG_PORT=8793 by default; SIG_OUT=path to write/read elsewhere;
//                                           PAPER_OUT=path for the track record (default data/paper.json);
//                                           PAPER_DUMP=path also saves the record step's input, for local tests;
//                                           BT_CHROMIUM=/path optional, as for the backtest)
import http from 'node:http';
import { readFileSync, writeFileSync, appendFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize, extname, sep, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { SIGNALS_SCHEMA, WEIGHT_KEYS, COMP_KEYS, TOP_N, signalOf, combinedFrom, buildEvents, formatSignals } from './lib/signals_diff.mjs';
import { stepWithLog, formatPaper, summary as paperSummary, TRACKS as PAPER_TRACKS, TRACK_IDS as PAPER_TRACK_IDS, isIntradayBuild } from './lib/paper.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SIG_PORT || 8793);
const OUT = process.env.SIG_OUT ? resolve(process.env.SIG_OUT) : join(ROOT, 'data', 'signals.json');
const PAPER_OUT = process.env.PAPER_OUT ? resolve(process.env.PAPER_OUT) : join(ROOT, 'data', 'paper.json');
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) { /* fall through to a global install */ }
  const req = createRequire(import.meta.url);
  const roots = [process.env.PLAYWRIGHT_NODE_PATH, (() => { try { return execSync('npm root -g', { encoding: 'utf8' }).trim(); } catch (e) { return null; } })()].filter(Boolean);
  for (const r of roots) { try { return req(join(r, 'playwright')); } catch (e) {} }
  throw new Error('playwright not found — npm install playwright (see .github/workflows/signals.yml)');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serve() {
  const srv = http.createServer((req, res) => {
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const f = normalize(join(ROOT, p));
      if (!f.startsWith(ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(readFileSync(f));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return new Promise((ok, bad) => { srv.once('error', bad); srv.listen(PORT, '127.0.0.1', () => ok(srv)); });
}

// Previous feed (events are a diff against it). Missing / unreadable → null (first run: "init" event only).
function readPrev() {
  if (!existsSync(OUT)) return null;
  try { return JSON.parse(readFileSync(OUT, 'utf8')); }
  catch (e) { log(`⚠ previous ${OUT} unreadable (${e.message}) — starting a new event list`); return null; }
}

// Previous live track record. Missing → null (the first build starts it). Present but unreadable / not
// JSON → THROWS: the record must never restart silently (the job fails and files an issue instead).
function readPaperPrev() {
  if (!existsSync(PAPER_OUT)) return null;
  const txt = readFileSync(PAPER_OUT, 'utf8');
  try { return JSON.parse(txt); }
  catch (e) { throw new Error(`previous ${PAPER_OUT} is not valid JSON (${e.message}) — refusing to restart the live record`); }
}
// The backtest's expectation for each track (lab variants hold65t200Main / hold65t200 / hold65t200cMain of
// data/backtest.json, plain JSON). Recorded by the lib only once per track, when it starts (or when first available).
function readExpect() {
  try {
    const b = JSON.parse(readFileSync(join(ROOT, 'data', 'backtest.json'), 'utf8'));
    const V = b && b.lab && Array.isArray(b.lab.variants) ? b.lab.variants : [];
    const r4 = x => (typeof x === 'number' && Number.isFinite(x)) ? Math.round(x * 1e4) / 1e4 : null;
    const w = b.params && b.params.weights ? WEIGHT_KEYS.map(k => Math.round((b.params.weights[k] || 0) * 100)).join('/') : null;
    const one = id => {
      const v = V.find(x => x && x.id === id);
      return v && typeof v.cagr === 'number' ? { id, cagr: r4(v.cagr), h1: r4(v.h1 && v.h1.cagr), h2: r4(v.h2 && v.h2.cagr), maxDD: r4(v.maxDD),
        from: (b.period && b.period.start) || null, to: (b.period && b.period.end) || null, split: b.lab.split || null, asOf: b.generatedISO || null, weights: w } : null;
    };
    return Object.fromEntries(PAPER_TRACK_IDS.map(id => [id, one(PAPER_TRACKS[id].expectId)]));
  } catch (e) { log(`⚠ backtest expectation unavailable (${e.message})`); return null; }
}

// ── runs INSIDE the page (after it settled) ─────────────────────────────────────────────────────────────
function extractInPage() {
  // Converge: rescore every stock on the final medians / prices (what the dashboard does whenever they
  // move). A second pass must change nothing — otherwise the page is still moving and the result unsafe.
  const pass1 = _rescoreAll(), pass2 = _rescoreAll();
  _liveRankRefresh();
  const stale = allData.filter(d => d && d.combined != null && calcCombined(d) !== d.combined).map(d => d.ticker);
  const rnd = (x, k) => (typeof x === 'number' && Number.isFinite(x)) ? Math.round(x * 10 ** k) / 10 ** k : null;
  const latestOf = st => {
    let L = null;
    for (const tb of st ? [st.is, st.bs, st.cf] : []) {
      if (!Array.isArray(tb)) continue;
      for (const row of tb) { const fd = row && row.fiscal_date; if (typeof fd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fd) && fd > (L || '')) L = fd; }
    }
    return L;
  };
  const stocks = {};
  for (const d of allData) {
    if (!d || !d.ticker) continue;
    const fvOk = d.dcfUpside != null && d.dcfMethod !== 'P/E Est.';
    let mom = null, mr = null, pio = null;
    try { mom = _momScoreOf(d); } catch (e) {}
    try { mr = _momRawFor(d); } catch (e) {}
    try { pio = _piotroski(d); } catch (e) {}
    const o = { n: d.name || '', s: d.sector || '', nomu: !!d.isNomu };
    if (d._delisted) o.dl = true;
    const c = (typeof d.combined === 'number' && Number.isFinite(d.combined)) ? d.combined : null;
    o.c = c;
    o.r = typeof d.liveRank === 'number' ? d.liveRank : null;
    o.rm = typeof d.liveRankMkt === 'number' ? d.liveRankMkt : null;
    // Components exactly as _combinedWith reads them (fair value: real model only; momentum: live percentile)
    o.comp = { f: d.fundamental ?? null, t: d.technical ?? null, b: d.buffett ?? null, p: d.pegScore ?? null,
               fv: fvOk ? dcfUpsideToScore(d.dcfUpside) : null, m: mom };
    // capital change not yet in the share count: no score and no figure that rests on the old count (comp null: phones would add up a score themselves)
    const cp = typeof _capPending === 'function' ? _capPending(d) : null;
    if (cp) { o.cc = { d: cp.d, f: rnd(cp.f, 3) }; o.comp = null; }
    if (!cp && d.dcfPS > 0) o.fv = rnd(d.dcfPS, 2);
    if (!cp && d.dcfUpside != null && Number.isFinite(d.dcfUpside)) o.fvUp = rnd(d.dcfUpside * 100, 1);
    if (!cp && d.dcfUpside != null && d.dcfMethod === 'P/E Est.') o.fvPE = true;
    if (mom != null) o.mom = mom;
    if (mr != null && Number.isFinite(mr)) o.mr = rnd(mr * 100, 1);
    if (pio && pio.applicable && pio.avail > 0 && pio.norm != null) { o.pio = rnd(pio.norm, 1); o.pioN = pio.avail; }
    const q = latestOf(d.rawTwelveData && d.rawTwelveData.quarterly), a = latestOf(d.rawTwelveData && d.rawTwelveData.annual);
    if (q) o.q = q;
    if (a) o.a = a;
    // 200-day trend — the dashboard's own reading (Strategy card / radar / screener Trend column)
    let tr = null; try { tr = _trend200(d); } catch (e) {}
    if (tr && typeof tr.above === 'boolean' && Number.isFinite(tr.pct)) { o.tr = rnd(tr.pct * 100, 1); o.ab = tr.above; }
    // Ichimoku cloud — the same reading as the Strategy card's optional "200-day + cloud" buy check (_cloud)
    let cl = null; try { cl = _cloud(d); } catch (e) {}
    if (cl && typeof cl.above === 'boolean' && Number.isFinite(cl.pct)) { o.ct = rnd(cl.pct * 100, 1); o.ac = cl.above; }
    stocks[d.ticker] = o;
  }
  // Gold / bitcoin: the radar's own models on the snapshot's long histories (scores are scale-free:
  // SAR/gram vs USD/oz does not change them).
  const snap = typeof _snapshotData !== 'undefined' ? _snapshotData : null;
  const rf = typeof SAUDI_RF === 'number' ? SAUDI_RF : 0.055, usdsar = (snap && snap.fx && snap.fx.USDSAR) || 3.75;
  const asset = run => { try { const r = run(); return r && r.score != null ? { score: r.score, zone: r.zone || _atZone(r.score), model: r.model || null } : null; } catch (e) { return null; } };
  const g = snap && snap.gold, b = snap && snap.crypto && snap.crypto.BTC;
  const assets = {
    gold: g && g.closes && g.closes.length && g.timestamps && g.timestamps.length === g.closes.length
      ? asset(() => _goldTiming({ t: g.timestamps, c: g.closes.map(v => v * usdsar / 31.1034768) }, { key: 'gold', rf, unit: 'SAR/g' })) : null,
    btc: b && b.closes && b.closes.length && b.timestamps && b.timestamps.length === b.closes.length
      ? asset(() => _btcTiming({ t: b.timestamps, c: b.closes }, { key: 'btc', ticker: '', rf })) : null,
  };
  // gold against its 200-day average — the gold card's caution line (_goldAvg200) → phone alert when it crosses
  try { const a = typeof _goldAvg200 === 'function' ? _goldAvg200(g) : null; if (a) assets.gold = Object.assign(assets.gold || { score: null, zone: null, model: 'gold' }, { ab: a.pct >= 0, tr: rnd(a.pct * 100, 1), g200: Math.round(a.ma / 31.1034768 * usdsar) }); } catch (e) {}
  let dial = null;
  try {
    const m = _pv3MarketDial();
    if (m) dial = { state: m.state, breadth200: m.br ? rnd(m.br.v, 3) : null, breadthN: m.br ? m.br.n : null, tasi12m: m.tr ? rnd(m.tr.r, 4) : null, text: `${m.bTxt} · ${m.tTxt}` };
  } catch (e) {}
  // Threshold probes: the dashboard's own signal zones at the boundaries (checked against signalOf in node)
  const zoneProbe = [0, 44, 45, 64, 65, 74, 75, 100].map(c => {
    let z = null; try { z = _stockOpportunity({ ticker: '__probe__', combined: c, closes: [], timestamps: [] }).zone; } catch (e) { z = 'ERR ' + e.message; }
    return { c, zone: z, sig: getSig(c, null).label };
  });
  // Live track record inputs: snapshot price per stock, the trading day of those prices, the TASI close and the
  // snapshot's dividend / split events (dividends on a split day repaired like the backtest: _btFixSplitDivs).
  const riy = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
  let pDate = snap && snap.tasi && /^\d{4}-\d{2}-\d{2}$/.test(snap.tasi.asOf || '') ? snap.tasi.asOf : null;
  for (const v of Object.values((snap && snap.closes) || {})) {
    const t = v && v.t; if (!Array.isArray(t) || !t.length) continue;
    const L = Number(t[t.length - 1]), dd = riy(L < 1e12 ? L * 1000 : L);
    if (!pDate || dd > pDate) pDate = dd;
  }
  const px = {};
  for (const d of allData) if (d && d.ticker) px[d.ticker] = d.price > 0 && Number.isFinite(d.price) ? d.price : null;
  const ev = {}, evData = (snap && snap.events && snap.events.data) || {};
  const pcl = {}, recentSec = Date.now() / 1000 - 400 * 86400;   // raw closes for the dividend plausibility guard
  for (const [tk, e] of Object.entries(evData)) {
    if (!e) continue;
    const d = allData.find(x => x && x.ticker === tk);
    let dv = Array.isArray(e.d) ? e.d : [];
    try { if (d && typeof _btFixSplitDivs === 'function') dv = _btFixSplitDivs(dv, e.s || [], d.closes || [], d.timestamps || []).divs; } catch (err) {}
    ev[tk] = { d: dv, s: Array.isArray(e.s) ? e.s : [] };
    const sc = snap && snap.closes && snap.closes[tk];
    if (dv.some(x => Number(x[0]) > recentSec) && sc && Array.isArray(sc.c) && Array.isArray(sc.t) && sc.c.length === sc.t.length) pcl[tk] = { c: sc.c.slice(-320), t: sc.t.slice(-320) };
  }
  const basis = {}, Q = (snap && snap.quotes) || {};   // last closes + reference price of every stock: capital changes in the live record
  for (const [tk, v] of Object.entries((snap && snap.closes) || {})) {
    if (!v || !Array.isArray(v.c) || !Array.isArray(v.t) || v.c.length !== v.t.length) continue;
    const q = Q[tk]; basis[tk] = { c: v.c.slice(-40), t: v.t.slice(-40), prev: q && q.p > 0 && typeof q.c === 'number' && q.c > -99 ? q.p / (1 + q.c / 100) : null };
  }
  const tc = snap && snap.tasi && snap.tasi.price > 0 ? snap.tasi.price
    : (typeof tasiIndex !== 'undefined' && tasiIndex.closes && tasiIndex.closes.length ? tasiIndex.closes[tasiIndex.closes.length - 1] : null);
  const paper = { date: pDate, px, events: ev, tasi: tc, closes: pcl, basis, cap: (snap && snap.capChg) || {}, generated: snap && snap.generated || null, maxDate: snap && snap.generated ? riy(snap.generated) : null };
  return {
    pass1, pass2, stale, stocks, assets, dial, zoneProbe, paper,
    // (WEIGHT_KEYS here is the PAGE's constant — this function is serialised and run in the page)
    weights: Object.fromEntries(WEIGHT_KEYS.map(k => [k, SCORE_WEIGHTS[k] || 0])),
    defaults: Object.assign({}, _DEFAULT_SCORE_WEIGHTS), weightKeys: WEIGHT_KEYS.slice(),
    due: latestExpectedQuarter(), haveDue: allData.filter(d => /\.SR$/.test(d.ticker) && !_reportBehind(d)).length, market: window._snapGenerated, statements: _stmtSnapGenerated,
  };
}

// ── checks: refuse to publish anything the dashboard would not show ──────────────────────────────────
function validate(x, out) {
  const errs = [], warn = [];
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  if (JSON.stringify(x.weightKeys) !== JSON.stringify(WEIGHT_KEYS)) errs.push(`page WEIGHT_KEYS ${JSON.stringify(x.weightKeys)} ≠ lib ${JSON.stringify(WEIGHT_KEYS)} (update scripts/lib/signals_diff.mjs)`);
  if (WEIGHT_KEYS.some(k => x.weights[k] !== (x.defaults[k] || 0))) errs.push(`page weights ${JSON.stringify(x.weights)} are not the defaults ${JSON.stringify(x.defaults)}`);
  if (x.pass2 !== 0) errs.push(`scores still moving: a second rescore changed ${x.pass2} stocks`);
  if (x.stale.length) errs.push(`${x.stale.length} stale Combined scores (e.g. ${x.stale.slice(0, 5).join(', ')})`);
  for (const p of x.zoneProbe) {
    const want = signalOf(p.c), z = { strong: 'STRONG BUY', accumulate: 'BUY', hold: 'HOLD', avoid: 'SELL' }[p.zone];
    const g = [String(p.sig || '').toUpperCase()];   // getSig labels = the signalOf words (Strong Buy / Buy / Hold / Sell)
    if (z !== want || !g.includes(want)) errs.push(`signal zones drifted at Combined ${p.c}: dashboard zone ${p.zone} / ${p.sig}, signals.json ${want} (update signalOf)`);
  }
  const S = out.stocks, tks = Object.keys(S);
  if (tks.length < 200) errs.push(`only ${tks.length} stocks`);
  let recompute = 0, sigBad = 0; const recEx = [];
  for (const tk of tks) {
    const s = S[tk];
    if (s.cc) { if (s.c != null || s.sig != null || s.r != null || s.comp) errs.push(`${tk}: capital change pending but scored`); continue; }
    if (!s.comp || COMP_KEYS.some(k => !(k in s.comp) || (s.comp[k] != null && !fin(s.comp[k])))) { errs.push(`${tk}: bad comp ${JSON.stringify(s.comp)}`); continue; }
    if (s.c != null) {
      const c2 = combinedFrom(s.comp, out.weights);
      if (c2 !== s.c) { recompute++; if (recEx.length < 5) recEx.push(`${tk} c ${s.c} vs ${c2} from ${JSON.stringify(s.comp)}`); }
    }
    if (s.sig !== signalOf(s.c)) sigBad++;
    if (s.q != null && !/^\d{4}-\d{2}-\d{2}$/.test(s.q)) errs.push(`${tk}: bad q ${s.q}`);
    if (s.a != null && !/^\d{4}-\d{2}-\d{2}$/.test(s.a)) errs.push(`${tk}: bad a ${s.a}`);
  }
  if (recompute) errs.push(`${recompute} Combined scores NOT reproduced by comp + weights: ${recEx.join(' | ')}`);
  if (sigBad) errs.push(`${sigBad} signals inconsistent with Combined`);
  // Ranks: 1..N in (Combined desc, ticker asc) order over scored, listed stocks; per-market the same
  const order = (a, b) => (S[b].c - S[a].c) || (a < b ? -1 : a > b ? 1 : 0);
  const ranked = tks.filter(tk => fin(S[tk].c) && !S[tk].dl).sort(order);
  const badR = ranked.filter((tk, i) => S[tk].r !== i + 1);
  if (badR.length) errs.push(`${badR.length} live ranks not 1..${ranked.length} in score order (e.g. ${badR.slice(0, 3).map(tk => `${tk} r ${S[tk].r}`).join(', ')})`);
  for (const nomu of [false, true]) {
    const M = ranked.filter(tk => S[tk].nomu === nomu), bad = M.filter((tk, i) => S[tk].rm !== i + 1);
    if (bad.length) errs.push(`${bad.length} ${nomu ? 'Nomu' : 'Main'} market ranks not contiguous`);
  }
  const unrankedWithR = tks.filter(tk => !ranked.includes(tk) && (S[tk].r != null || S[tk].rm != null));
  if (unrankedWithR.length) errs.push(`unranked stocks with a rank: ${unrankedWithR.slice(0, 5).join(', ')}`);
  if (ranked.length < 200) errs.push(`only ${ranked.length} ranked stocks`);
  const nFv = tks.filter(tk => fin(S[tk].fvUp)).length;
  if (nFv < 150) errs.push(`only ${nFv} fair values (fair-value pass did not run?)`);
  const nTr = tks.filter(tk => typeof S[tk].ab === 'boolean').length;
  const badTr = tks.filter(tk => (S[tk].ab !== undefined || S[tk].tr !== undefined) && (typeof S[tk].ab !== 'boolean' || !fin(S[tk].tr) || (S[tk].ab ? S[tk].tr < -0.05 : S[tk].tr > 0.05)));
  if (badTr.length) errs.push(`${badTr.length} inconsistent 200-day trend readings (e.g. ${badTr.slice(0, 3).map(tk => `${tk} ab ${S[tk].ab} tr ${S[tk].tr}`).join(', ')})`);
  if (nTr < 150) errs.push(`only ${nTr} stocks with a 200-day trend reading (_trend200 broken?)`);
  // cloud: ac is strict price > cloud top, ct the same comparison in % rounded to 0.1 → ac true ⇒ ct ≥ 0, false ⇒ ct ≤ 0
  const nCl = tks.filter(tk => typeof S[tk].ac === 'boolean').length;
  const badCl = tks.filter(tk => (S[tk].ac !== undefined || S[tk].ct !== undefined) && (typeof S[tk].ac !== 'boolean' || !fin(S[tk].ct) || (S[tk].ac ? S[tk].ct < -0.05 : S[tk].ct > 0.05)));
  if (badCl.length) errs.push(`${badCl.length} inconsistent cloud readings (e.g. ${badCl.slice(0, 3).map(tk => `${tk} ac ${S[tk].ac} ct ${S[tk].ct}`).join(', ')})`);
  if (nCl < 150) errs.push(`only ${nCl} stocks with a cloud reading (_cloud broken?)`);
  // every stock with a 200-day reading (≥ 200 closes) also has a cloud reading (needs 79)
  const trNoCl = tks.filter(tk => typeof S[tk].ab === 'boolean' && typeof S[tk].ac !== 'boolean');
  if (trNoCl.length) errs.push(`${trNoCl.length} stocks with a 200-day reading but no cloud reading (e.g. ${trNoCl.slice(0, 3).join(', ')})`);
  const nQ = tks.filter(tk => S[tk].q).length;
  if (nQ < 150) errs.push(`only ${nQ} stocks with quarterly statements`);
  if (!out.market.dial) warn.push('no market risk dial (breadth / TASI trend unavailable)');
  for (const k of ['gold', 'btc']) if (!out.assets[k] || out.assets[k].score == null) warn.push(`no ${k} radar score`);
  return { errs, warn };
}

const srv = await serve();
log(`serving ${ROOT} on http://127.0.0.1:${PORT}`);
let browser, code = 0;
try {
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ headless: true, executablePath: process.env.BT_CHROMIUM || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Encrypted snapshots (data encryption switched on): hand DATA_KEY to the page as localStorage tasi_data_key before any
  // page script runs — the page decrypts them itself, exactly as run_backtest.mjs does. Dormant while DATA_KEY is unset.
  const dataKey = (process.env.DATA_KEY || '').trim();
  if (dataKey) await ctx.addInitScript(k => { try { localStorage.setItem('tasi_data_key', k); } catch (e) {} }, dataKey);
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && Number(u.port) === PORT) return route.continue();
    return route.abort();   // Yahoo, proxies, Google, CDN: the page must run on the snapshots alone
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));
  await page.goto(`http://127.0.0.1:${PORT}/TASI_Dashboard.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  log('page loaded — waiting for the market + statements snapshots…');
  await page.waitForFunction(() =>
    typeof _rescoreAll === 'function' && typeof _liveRankRefresh === 'function' && window._snapGenerated > 0 &&
    typeof _stmtSnapGenerated !== 'undefined' && _stmtSnapGenerated > 0 &&
    allData.filter(d => d.rawTwelveData && (d.rawTwelveData.annual || d.rawTwelveData.quarterly) && (d.closes || []).length > 200).length > 150,
    null, { timeout: 180000, polling: 1000 });
  log('snapshots applied — waiting for fair values and rescoring to settle…');
  // Settled = no fair-value / rescore / momentum timer pending AND the scores unchanged for 3 polls in a row.
  let lastSig = null, stable = 0, polls = 0;
  for (;;) {
    const st = await page.evaluate(() => {
      let h = 0;
      for (const d of allData) { const x = `${d.ticker}:${d.combined}:${d.dcfUpside}:${d.momScore}:${d.fundamental}:${d.pegScore}`; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) | 0; }
      return { idle: !_fvRunning && !_fvTimer && !_rescoreTimer && !_momRescoreT, h, fv: allData.filter(d => d.dcfPS != null).length };
    });
    stable = st.idle && st.h === lastSig ? stable + 1 : 0;
    lastSig = st.h;
    if (stable >= 3) { log(`settled (${st.fv} fair values)`); break; }
    if (++polls > 120) throw new Error('page did not settle within 2 minutes');
    await new Promise(r => setTimeout(r, 1000));
  }
  const x = await page.evaluate(extractInPage);
  const now = Date.now();
  const out = {
    v: SIGNALS_SCHEMA, generated: now, generatedISO: new Date(now).toISOString(),
    src: { market: x.market ? new Date(x.market).toISOString() : null, statements: x.statements ? new Date(x.statements).toISOString() : null },
    weights: x.weights,
    counts: null,
    market: { dial: x.dial, stmtLatestDueQuarter: x.due || null, stmtHaveDue: null },
    assets: x.assets,
    stocks: {},
    events: [],
  };
  for (const tk of Object.keys(x.stocks).sort()) { const s = x.stocks[tk]; s.sig = signalOf(s.c); out.stocks[tk] = reorder(s); }
  const S = Object.values(out.stocks);
  out.counts = { stocks: S.length, scored: S.filter(s => s.c != null).length, ranked: S.filter(s => s.r != null).length,
    main: S.filter(s => s.rm != null && !s.nomu).length, nomu: S.filter(s => s.rm != null && s.nomu).length, fv: S.filter(s => s.fvUp != null).length };
  out.market.stmtHaveDue = x.haveDue ?? null;
  const { errs, warn } = validate(x, out);
  for (const w of warn) log('⚠ ' + w);
  if (pageErrors.length) log(`page errors during the run (${pageErrors.length}):`, pageErrors.slice(0, 5).join(' | '));
  if (errs.length) { console.error('✗ Signals rejected — data/signals.json NOT written:\n  - ' + errs.join('\n  - ')); code = 1; }
  else {
    const prev = readPrev();
    out.events = buildEvents(prev, out, now);
    const fresh = out.events.filter(e => e.t === out.generatedISO);
    const json = formatSignals(out);
    JSON.parse(json);   // layout sanity
    writeFileSync(OUT, json);
    const c = out.counts, pc = v => v == null ? '—' : (v * 100).toFixed(0) + '%';
    log(`✓ wrote ${OUT} (${(json.length / 1024).toFixed(0)} KB) · ${c.stocks} stocks, ${c.scored} scored, ${c.ranked} ranked (Main ${c.main} / Nomu ${c.nomu}), ${c.fv} fair values · all ${c.scored} Combined scores reproduced from comp + weights`);
    log(`  data: market ${out.src.market} · statements ${out.src.statements} · weights ${WEIGHT_KEYS.map(k => out.weights[k]).join('/')}`);
    log(`  market dial: ${out.market.dial ? `${out.market.dial.state} — ${out.market.dial.text}` : 'n/a'} · due quarter ${out.market.stmtLatestDueQuarter} (${out.market.stmtHaveDue}/${c.stocks} have it)`);
    log(`  gold ${JSON.stringify(out.assets.gold)} · bitcoin ${JSON.stringify(out.assets.btc)}`);
    const top = Object.entries(out.stocks).filter(([, s]) => s.r != null && s.r <= 10).sort((a, b) => a[1].r - b[1].r);
    log(`  top 10: ${top.map(([tk, s]) => `#${s.r} ${tk.replace('.SR', '')} ${s.c}`).join(' · ')}`);
    const bySig = {}; for (const s of S) if (s.sig) bySig[s.sig] = (bySig[s.sig] || 0) + 1;
    log(`  signals: ${Object.entries(bySig).map(([k, v]) => `${k} ${v}`).join(' · ')} · top ${TOP_N} = rank ≤ ${TOP_N}`);
    const trK = S.filter(s => typeof s.ab === 'boolean'), topUp = S.filter(s => s.ab === true && s.r != null && s.r <= TOP_N).length;
    log(`  200-day trend: ${trK.filter(s => s.ab).length} above / ${trK.filter(s => !s.ab).length} below / ${S.length - trK.length} no reading · ${topUp} of the top ${TOP_N} above`);
    const clK = S.filter(s => typeof s.ac === 'boolean'), topBoth = S.filter(s => s.ab === true && s.ac === true && s.r != null && s.r <= TOP_N).length;
    const mainBoth = S.filter(s => s.ab === true && s.ac === true && !s.nomu && s.rm != null && s.rm <= TOP_N).length;
    log(`  cloud: ${clK.filter(s => s.ac).length} above / ${clK.filter(s => !s.ac).length} under / ${S.length - clK.length} no reading · ${topBoth} of the top ${TOP_N} (Main top ${TOP_N}: ${mainBoth}) above the 200-day average AND the cloud`);
    log(`  events: ${fresh.length} new this update (${prev ? 'diff vs previous file' : 'first run'}), ${out.events.length} kept (30 days)`);
    for (const e of fresh.slice(0, 25)) log(`    ${e.type.padEnd(9)} ${e.msg}`);
    if (fresh.length > 25) log(`    … ${fresh.length - 25} more`);
    // the workflow commits signals.json even if the track record below fails (that failure still fails the job)
    // events = how many events this update added (the workflow wakes the phones by server push only when > 0)
    if (process.env.GITHUB_OUTPUT) { try { appendFileSync(process.env.GITHUB_OUTPUT, `signals=ok\nevents=${fresh.length}\n`); } catch (e) {} }
    // ── LIVE TRACK RECORD (data/paper.json) — only after the signals passed every check above ──
    try { buildPaper(x, out); }
    catch (e) { console.error('✗ Live track record NOT updated (data/paper.json unchanged):', e && e.message || e); code = 1; }
  }
} catch (e) {
  console.error('✗ Signals build failed:', e && e.stack || e);
  code = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  srv.close();
}
process.exit(code);

// One step of the live track record from this build's verified values (default weights, live ranks overall +
// within the market, 200-day trend) + the snapshot prices / events / TASI close. Throws on anything odd.
function buildPaper(x, out) {
  const P = x.paper || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(P.date || '')) throw new Error(`no trading day for the prices (${JSON.stringify(P.date)})`);
  if (P.maxDate && P.date > P.maxDate) throw new Error(`price date ${P.date} is after the snapshot (${P.maxDate})`);
  const rows = Object.entries(out.stocks).map(([tk, s]) => ({ tk, c: s.c, r: s.r, rm: s.rm, nomu: !!s.nomu, ab: typeof s.ab === 'boolean' ? s.ab : null,
    ac: typeof s.ac === 'boolean' ? s.ac : null, px: P.px && typeof P.px[tk] === 'number' ? P.px[tk] : null, dl: !!s.dl, ...(s.cc ? { hold: true } : {}) }));
  const nPx = rows.filter(r => r.px > 0).length;
  if (nPx < 200) throw new Error(`only ${nPx} stocks with a price`);
  const prev = readPaperPrev();
  // An INTRADAY snapshot (prices of the current Riyadh trading day, generated before 15:30 Riyadh) only marks to market —
  // the monthly rebalance waits for the first post-close build (the backtest trades at closes).
  const intraday = isIntradayBuild(P.date, P.generated);
  if (intraday) log(`  paper: intraday snapshot (generated ${new Date(P.generated).toISOString()}, prices of ${P.date}) — no rebalance on this build`);
  const today = { date: P.date, rows, events: P.events || {}, tasi: P.tasi, closes: P.closes || {}, basis: P.basis || {}, cap: P.cap || {}, intraday, weights: out.weights,
    expect: prev && prev.expect && PAPER_TRACK_IDS.every(id => prev.expect[id]) ? null : readExpect() };
  if (process.env.PAPER_DUMP) writeFileSync(resolve(process.env.PAPER_DUMP), JSON.stringify(today));   // local tests: the step's input
  const { state, log: plog, changed } = stepWithLog(prev, today);
  for (const l of plog) log('  paper: ' + l);
  if (!changed) { log(`  live record unchanged (${PAPER_OUT})`); return; }
  if (!state) return;
  const txt = formatPaper(state);
  JSON.parse(txt);   // layout sanity
  writeFileSync(PAPER_OUT, txt);
  const sm = paperSummary(state), pc = v => v == null ? '—' : (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
  log(`✓ wrote ${PAPER_OUT} (${(txt.length / 1024).toFixed(1)} KB) · live record since ${state.start}, prices of ${state.updated}`);
  for (const id of Object.keys(sm)) {
    const m = sm[id], T = state.tracks[id];
    log(`  ${id.padEnd(4)} ${m.value != null ? m.value.toFixed(0) : '—'} SAR (${pc(m.ret)}) vs TASI ${pc(m.tasiRet)}${T.start ? ` since ${T.start}` : ''} · ${m.positions} positions, ${m.cashSlots} cash slot(s) · last rebalance ${T.lastRebal} · dividends ${m.divs} · fees ${m.fees}`);
    log(`       holds: ${Object.keys(T.pos).map(k => k.replace('.SR', '')).join(' ') || '—'}`);
  }
}

// Stable key order per stock (the file reads the same way for every stock).
function reorder(s) {
  const o = {};
  for (const k of ['n', 's', 'nomu', 'dl', 'c', 'sig', 'r', 'rm', 'comp', 'fv', 'fvUp', 'fvPE', 'mom', 'mr', 'pio', 'pioN', 'q', 'a', 'tr', 'ab', 'ct', 'ac', 'cc']) if (s[k] !== undefined) o[k] = s[k];
  return o;
}
