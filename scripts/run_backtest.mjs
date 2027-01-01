#!/usr/bin/env node
// Headless backtest → data/backtest.json
// Serves this repo on 127.0.0.1, opens TASI_Dashboard.html in headless Chromium (Playwright) with
// EVERY non-local request blocked (so the page runs only on the bundled snapshots in data/), waits
// until the market + statements snapshots are applied, runs the page's own _btRun() — the same
// point-in-time scoring code the dashboard uses live — and writes the result. Fails loudly (exit 1)
// when the result looks broken, so the workflow opens an issue instead of committing nonsense.
//   node scripts/run_backtest.mjs            (BT_PORT=8791 by default; BT_CHROMIUM=/path optional)
// Public data only: the page is opened in a fresh profile, so no portfolio can be present.
// Encrypted snapshots (data encryption switched on, scripts/lib/data_crypto.mjs): DATA_KEY is handed to the page
// as localStorage tasi_data_key before any page script runs — the page decrypts them itself, exactly as on a phone.
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.BT_PORT || 8791);
const OUT = join(ROOT, 'data', 'backtest.json');
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) { /* fall through to a global install */ }
  const req = createRequire(import.meta.url);
  const roots = [process.env.PLAYWRIGHT_NODE_PATH, (() => { try { return execSync('npm root -g', { encoding: 'utf8' }).trim(); } catch (e) { return null; } })()].filter(Boolean);
  for (const r of roots) { try { return req(join(r, 'playwright')); } catch (e) {} }
  throw new Error('playwright not found — npm install playwright (see .github/workflows/backtest.yml)');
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

function validate(r) {
  const errs = [];
  const fin = x => typeof x === 'number' && Number.isFinite(x);
  if (!r || r.version !== 1) errs.push('missing/unknown version');
  if (!(r?.period?.rebalances >= 6)) errs.push(`only ${r?.period?.rebalances} rebalance periods (need ≥ 6)`);
  const sc = r?.universe?.scored || [];
  if (!(sc[0] >= 50)) errs.push(`only ${sc[0]} scored stocks on the first date`);
  for (const k of ['top10', 'top10q', 'buy', 'ew']) {
    const s = r?.strategies?.[k];
    if (!s || !fin(s.cagr) || !fin(s.cum) || !fin(s.maxDD)) { errs.push(`strategy ${k}: non-finite stats`); continue; }
    if (s.cagr < -0.9 || s.cagr > 3) errs.push(`strategy ${k}: implausible CAGR ${(s.cagr * 100).toFixed(1)}%`);
  }
  const n = r?.curves?.dates?.length;
  for (const k of ['top10', 'top10q', 'buy', 'ew', 'tasi']) if (r?.curves?.[k]?.length !== n) errs.push(`curve ${k} length mismatch`);
  if (!r?.factorIC?.keys?.length) errs.push('no factor ICs');
  if (!r?.timeMachine?.dates?.length) errs.push('empty time machine');
  // Strategy lab (additive) + the engine's self-checks: a failed check means the evaluation itself
  // is wrong (look-ahead, dividends missing from returns, IC arithmetic) — never publish that.
  const L = r?.lab;
  if (!L) errs.push('no strategy lab');
  else if (L.error) errs.push(`strategy lab failed: ${L.error}`);
  else {
    if (!(L.variants?.length >= 10) || L.variants.some(v => !fin(v.cagr) || !fin(v.maxDD))) errs.push('strategy lab: missing variants or non-finite stats');
    const C = L.checks || {};
    for (const k of ['ic', 'dividends', 'lookahead', 'beta', 'combined', 'momentum']) if (!C[k] || !C[k].ok) errs.push(`self-check ${k} failed: ${JSON.stringify(C[k] ? Object.assign({}, C[k], { dates: undefined }) : null).slice(0, 2500)}`);
  }
  return errs;
}
// Gold / bitcoin radar-model backtest (results.assets, additive): problems are WARNINGS — a missing
// or odd asset section must never block the stock results (it is dropped instead).
function checkAssets(r) {
  const warn = [], fin = x => typeof x === 'number' && Number.isFinite(x);
  if (!r?.assets) return ['no gold/bitcoin model backtest (snapshot without long gold / BTC histories?)'];
  for (const k of ['gold', 'btc']) {
    const a = r.assets[k];
    if (!a) { warn.push(`assets.${k} missing`); continue; }
    const bad = [];
    if (!(a.months >= 24)) bad.push(`only ${a.months} months`);
    for (const s of ['timing', 'graded', 'hold']) if (!fin(a.strategies?.[s]?.cagr) || !fin(a.strategies?.[s]?.maxDD)) bad.push(`${s} non-finite`);
    if ((a.curve?.timing?.length || 0) !== (a.curve?.dates?.length || -1)) bad.push('curve length mismatch');
    if (bad.length) { warn.push(`assets.${k} dropped: ${bad.join(', ')}`); delete r.assets[k]; }
  }
  // RSI Full Forecast (the owner's TradingView strategy, issue #2) — assets.rsiForecast.{gold,btc}
  const RF = r.assets.rsiForecast;
  if (!RF) warn.push('assets.rsiForecast missing');
  else {
    for (const k of ['gold', 'btc']) {
      const a = RF[k];
      if (!a) { warn.push(`assets.rsiForecast.${k} missing`); continue; }
      const bad = [];
      if (!(a.days >= 250)) bad.push(`only ${a.days} days`);
      for (const s of ['pine', 'cost2', 'mix', 'hold']) if (!fin(a.rows?.[s]?.cagr) || !fin(a.rows?.[s]?.maxDD)) bad.push(`${s} non-finite`);
      if (a.grid && a.grid.rows?.length !== 81) bad.push(`grid has ${a.grid.rows?.length} sets`);
      if ((a.curve?.s?.length || 0) !== (a.curve?.dates?.length || -1)) bad.push('curve length mismatch');
      if (bad.length) { warn.push(`assets.rsiForecast.${k} dropped: ${bad.join(', ')}`); delete RF[k]; }
    }
    if (!RF.gold && !RF.btc) delete r.assets.rsiForecast;
  }
  if (!r.assets.gold && !r.assets.btc && !r.assets.rsiForecast) delete r.assets;
  return warn;
}

const srv = await serve();
log(`serving ${ROOT} on http://127.0.0.1:${PORT}`);
let browser;
let code = 0;
try {
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ headless: true, executablePath: process.env.BT_CHROMIUM || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && Number(u.port) === PORT) return route.continue();
    return route.abort();   // Yahoo, proxies, Google, CDN: the page must run on the snapshots alone
  });
  const dataKey = (process.env.DATA_KEY || '').trim();
  if (dataKey) await ctx.addInitScript(k => { try { localStorage.setItem('tasi_data_key', k); } catch (e) {} }, dataKey);
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));
  page.on('console', m => { const t = m.text(); if (t.startsWith('[BT]')) log(t); });
  await page.goto(`http://127.0.0.1:${PORT}/TASI_Dashboard.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  log('page loaded — waiting for the market + statements snapshots…');
  await page.waitForFunction(() => window._dataLocked ||
    typeof _btRun === 'function' && window._snapGenerated > 0 && typeof _stmtSnapGenerated !== 'undefined' && _stmtSnapGenerated > 0 &&
    allData.filter(d => d.rawTwelveData && (d.rawTwelveData.annual || d.rawTwelveData.quarterly) && (d.closes || []).length > 200).length > 150,
    null, { timeout: 180000, polling: 1000 });
  // An encrypted snapshot the page could not open → fail now with the reason (instead of a 3-minute timeout)
  const locked = await page.evaluate(() => window._dataLocked);
  if (locked) throw new Error(`${locked.url} is encrypted and the page could not open it (${locked.reason}) — ${dataKey ? 'is the DATA_KEY secret the passphrase the data jobs used?' : 'DATA_KEY is not set for this job'}`);
  const info = await page.evaluate(() => ({ stocks: allData.length, withCloses: allData.filter(d => (d.closes || []).length > 60).length,
    withStmts: allData.filter(d => d.rawTwelveData && d.rawTwelveData.annual).length, market: new Date(window._snapGenerated).toISOString(),
    statements: new Date(_stmtSnapGenerated).toISOString(), events: Object.keys(_corpEv).length }));
  log('snapshots applied:', JSON.stringify(info));
  let json = await page.evaluate(async () => {
    let last = -1;
    // auditDates: the look-ahead self-check re-scores EVERY rebalance date (the browser run does 6)
    const r = await _btRun({ env: 'headless', auditDates: 999 }, (p, m) => { const pc = Math.round(p * 100); if (pc !== last && (pc % 10 === 0 || pc >= 86)) { last = pc; console.log(`[BT] ${pc}% ${m}`); } });
    // second pass: every lab rule with every statement a month later (realistic figures, res.real.late)
    if (r.real && !r.real.error) { try {
      const late = await _btRun({ realOnly: true, lagAddDays: _BT_REAL.lagAddDays, splitISO: r.real.split });
      r.real.late = { lagAddDays: _BT_REAL.lagAddDays, start: late.start, rules: late.rules, refs: late.refs };
      console.log('[BT] later-statements pass done');
    } catch (e) { console.log('[BT] ⚠ later-statements pass failed: ' + (e && e.message)); } }
    return JSON.stringify(r);
  });
  const res = JSON.parse(json);
  const errs = validate(res);
  const aWarn = checkAssets(res);
  for (const w of aWarn) log('⚠ ' + w);
  if (aWarn.some(w => /dropped/.test(w))) json = JSON.stringify(res);
  if (pageErrors.length) log(`page errors during the run (${pageErrors.length}):`, pageErrors.slice(0, 5).join(' | '));
  if (errs.length) { console.error('✗ Backtest result rejected:\n  - ' + errs.join('\n  - ')); code = 1; }
  else {
    writeFileSync(OUT, json);
    const s = res.strategies, pc = x => x == null ? '—' : (x * 100).toFixed(1) + '%';
    log(`✓ wrote ${OUT} (${(json.length / 1024).toFixed(0)} KB) · ${res.period.start} → ${res.period.end} · ${res.period.rebalances} rebalances · run ${(res.runtimeMs / 1000).toFixed(1)} s`);
    for (const k of ['top10', 'top10q', 'buy', 'ew', 'tasi']) log(`  ${s[k].label.padEnd(48)} CAGR ${pc(s[k].cagr).padStart(7)} · cum ${pc(s[k].cum).padStart(7)} · maxDD ${pc(s[k].maxDD).padStart(6)} · hit vs EW ${pc(s[k].hitEW)}`);
    const L = res.lab, V = Object.fromEntries(L.variants.map(v => [v.id, v]));
    log(`  Strategy lab (ranked by 2nd-half CAGR; halves ${L.h1Range.join('→')} | ${L.h2Range.join('→')}):`);
    for (const id of L.order) { const v = V[id]; log(`    ${(v.label + (v.hindsight ? ' [H]' : '')).slice(0, 58).padEnd(58)} CAGR ${pc(v.cagr).padStart(7)} · DD ${pc(v.maxDD).padStart(6)} · 1st ${pc(v.h1?.cagr).padStart(7)} · 2nd ${pc(v.h2?.cagr).padStart(7)} · turn ${pc(v.turnover).padStart(6)} · held ${String(v.avgHoldings).padStart(5)} · cash ${v.cashMonths}`); }
    if (res.real && res.real.rules) for (const [id, v] of Object.entries(res.real.rules)) { const l = res.real.late?.rules?.[id];
      log(`  Realistic ${id.padEnd(18)} next day + ${(res.real.cost * 100).toFixed(1)}%: ${pc(v.cagr)} (${pc(v.h1)} / ${pc(v.h2)}) · statements +${res.real.late?.lagAddDays ?? '—'}d: ${pc(l?.cagr)} (${pc(l?.h1)} / ${pc(l?.h2)}) DD ${pc(l?.maxDD)}`); }
    if (res.real) log(`  Realistic: beta ${res.real.beta} · cash ${JSON.stringify(res.real.cash)}${res.real.error ? ' · ⚠ ' + res.real.error : ''}`);
    const C = L.checks;
    log(`  Self-checks: IC ${C.ic.compared} values max diff ${C.ic.maxDiff} · dividends ${C.dividends.compared} stock-months max diff ${C.dividends.maxDiff} · look-ahead ${C.lookahead.stocks} stock-dates / ${C.lookahead.fields} values, ${C.lookahead.mismatches} differences · beta (point-in-time, repaired) ${C.beta ? `${C.beta.compared} stock-months, ${C.beta.mismatches} differences (later-price repair would change ${C.beta.avoided})` : '—'} · Combined ${C.combined.mismatches} mismatches · momentum ${C.momentum.withMomentum} scores, ${C.momentum.mismatches} mismatches`);
    const W = res.weights;
    if (W) log(`  Weights ${JSON.stringify(res.params.weights)} · search ${W.combos} sets in ${(W.searchMs / 1000).toFixed(1)} s · current IS ${pc(W.current.is)} OOS ${pc(W.current.oos)} · best ${JSON.stringify(W.best.w)} IS ${pc(W.best.is)} OOS ${pc(W.best.oos)}`);
    const MO = res.marketOverlay;
    if (MO && Array.isArray(MO.rows)) {
      log(`  Market filters (cash 3%; halves ${MO.h1Range.join('→')} | ${MO.h2Range.join('→')}):`);
      for (const x of MO.rows.filter(r => r.cash === 0.03)) log(`    ${(x.base + ' · ' + x.rule).padEnd(22)} CAGR ${pc(x.cagr).padStart(7)} · DD ${pc(x.maxDD).padStart(6)} · 1st ${pc(x.h1?.cagr).padStart(7)} · 2nd ${pc(x.h2?.cagr).padStart(7)} · in ${x.investedMonths}/${x.periods} · switches ${x.switches} · cash0 ${pc(MO.rows.find(r => r.base === x.base && r.rule === x.rule && r.cash === 0)?.cagr)}`);
      log(`  Market verdict: ${MO.verdict?.text}`);
      for (const x of MO.predict || []) log(`    predicts avg stock: ${x.label.slice(0, 60).padEnd(60)} 3m ${String(x.h3?.rho).padStart(7)} (n ${x.h3?.n}) · 12m ${String(x.h12?.rho).padStart(7)} (n ${x.h12?.n})`);
    } else if (MO && MO.error) log('⚠ market filters failed: ' + MO.error);
    for (const k of ['gold', 'btc']) {
      const a = res.assets?.[k]; if (!a) continue;
      const A = a.strategies;
      log(`  ${a.label} model ${a.from} → ${a.to} (${a.months} months): timing ${pc(A.timing.cagr)}/yr DD ${pc(A.timing.maxDD)} in ${pc(A.timing.invested)} · graded ${pc(A.graded.cagr)} · hold ${pc(A.hold.cagr)} DD ${pc(A.hold.maxDD)} · IC12 ${a.ic?.h12?.rho} · ${a.verdict?.tone}`);
    }
    for (const k of ['gold', 'btc']) {
      const a = res.assets?.rsiForecast?.[k]; if (!a) continue;
      const R = a.rows, G = a.grid;
      log(`  RSI Full Forecast ${a.label} ${a.from} → ${a.to}: 0.05% ${pc(R.pine.cagr)}/yr DD ${pc(R.pine.maxDD)} Sharpe ${R.pine.sharpe} in ${pc(R.pine.inMkt)} · ${R.pine.trades} trades win ${pc(R.pine.winRate)} · 0.25% ${pc(R.cost2.cagr)} · hold ${pc(R.hold.cagr)} DD ${pc(R.hold.maxDD)} Sharpe ${R.hold.sharpe} · halves ${pc(R.pine.halves[0].cagr)}/${pc(R.pine.halves[1].cagr)} vs ${pc(R.hold.halves[0].cagr)}/${pc(R.hold.halves[1].cagr)}${G ? ` · grid ${G.count.cagr}/${G.n} beat on CAGR, ${G.count.sharpe}/${G.n} on Sharpe` : ''} · ${a.verdict?.tone}`);
    }
    if (json.length > 1.5 * 1024 * 1024) log('⚠ result larger than 1.5 MB');
  }
} catch (e) {
  console.error('✗ Backtest failed:', e && e.stack || e);
  code = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  srv.close();
}
process.exit(code);
