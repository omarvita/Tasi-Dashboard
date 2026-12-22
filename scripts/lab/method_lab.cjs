// METHOD LAB harness (B6/B7 review 2026-12-06; adapted from the 2026-12-03 scoring-review harness) — a dev tool, not
// run by CI or any workflow. Serves a checkout (default: this repo — use a frozen copy if you edit the page meanwhile),
// optionally patches scoring in-page (variant files), records the LIVE effect
// (rescore + live ranks → top-25 all / Main), runs the page's own point-in-time backtest (_btRun) and
// summarises: component rank ICs by half (split 2024-06-30) for 3m/12m, Combined IC, and strategies
// top10 / hold65 / hold65t200 / hold65t200Main / top10t200Main (+ unrounded-order and sector-cap options).
//   node scripts/lab/method_lab.cjs --port 8880 [--root <checkout>] [--variant a.js,b.js] --out <scratch>/x.json
// A variant file is plain page JS evaluated after the page settled (e.g. re-define scoreBuffett, or set
// window.__extraFactors = { name: clone => number } for diagnostic factor ICs, or window.__post = (X, res) => any
// for extra statistics on the lab's inputs X). Ports: give parallel runs distinct ones.
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const A = {}; for (let i = 2; i < process.argv.length; i += 2) A[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const ROOT = path.resolve(A.root || path.join(__dirname, '..', '..')), PORT = Number(A.port || 8880), BASE = `http://127.0.0.1:${PORT}/`;
const OUT = A.out || 'out.json', AUDIT = Number(A.audit || 6);
const variant = A.variant ? A.variant.split(',').map(f => fs.readFileSync(f, 'utf8')).join('\n;\n') : '';
const types = { '.html': 'text/html', '.json': 'application/json', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r); }).listen(PORT, '127.0.0.1');
const t0 = Date.now(); const log = (...a) => console.log(`[${PORT} ${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);

const SUMMARY = `
window.__evalW = function (X, w, opt) {
  opt = opt || {};
  const { recs, P, pret, curveDays, years, nComplete, costPerSide, isNomuK, iso, tk } = X;
  const days = curveDays.length > P ? curveDays : curveDays.concat([curveDays[curveDays.length - 1]]);
  let s = Math.floor(P / 2); if (X.splitISO) { const i = recs.findIndex(r => iso(r.day) >= X.splitISO); if (i > 0) s = i; }
  const uC = c => { let a = 0, t = 0; for (let i = 0; i < w.length; i++) { const v = c[i]; if (w[i] > 0 && v != null) { a += v * w[i]; t += w[i]; } } return t > 0 ? a / t : 50; };
  const R2 = recs.map(rec => { const ranked = rec.ranked.map(r => Object.assign({}, r, { c: _btCombinedFast(r.comps, w), u: uC(r.comps) }));
    if (opt.unrounded) ranked.sort((a, b) => (b.u - a.u) || (tk[a.k] < tk[b.k] ? -1 : tk[a.k] > tk[b.k] ? 1 : 0));
    else ranked.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k]));
    return Object.assign({}, rec, { ranked }); });
  const mainOnly = rec => Object.assign({}, rec, { ranked: rec.ranked.filter(r => !isNomuK(r.k)) });
  const t200Cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
  const gateAt = rec => ((t200Cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const run = (pick, main) => { const sr = _btSimulate(P, i => main ? mainOnly(R2[i]) : R2[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
    return { c: st.cagr, h1: hv.h1 && hv.h1.cagr, h2: hv.h2 && hv.h2.cagr, dd: st.maxDD, turn: avg(sr.turns), inv: avg(sr.invs || []) }; };
  const out = {};
  out.top10 = run(rec => rec.ranked.slice(0, 10).map(r => r.k), false);
  out.hold65 = run((rec, ww) => _btHoldPick(rec.ranked, ww, 10, 25, 65), false);
  out.hold65t200 = run((rec, ww) => _btHoldPickGate(rec.ranked, ww, 10, 25, 65, gateAt(rec), null, 25), false);
  out.hold65t200Main = run((rec, ww) => _btHoldPickGate(rec.ranked, ww, 10, 25, 65, gateAt(rec), null, 25), true);
  out.top10t200Main = run(rec => _btHoldPickGate(rec.ranked, null, 10, 0, 0, gateAt(rec)), true);
  out.top10M = run(rec => rec.ranked.slice(0, 10).map(r => r.k), true);
  if (opt.secOf && typeof window.__capPick === 'function') {
    out.hold65t200Cap3 = run((rec, ww) => window.__capPick(rec.ranked, ww, gateAt(rec), opt.secOf, 3), false);
    out.hold65t200MainCap3 = run((rec, ww) => window.__capPick(rec.ranked, ww, gateAt(rec), opt.secOf, 3), true);
  }
  const icS = (h) => R2.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const f = X.fwd(r.k, rec.j, h); if (f != null) { x.push(opt.unrounded ? r.u : r.c); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; });
  const stt = (v) => { v = v.filter(x => x != null && Number.isFinite(x)); const n = v.length; if (!n) return null; const m = v.reduce((a, b) => a + b, 0) / n; const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) : 0; return { m, t: sd > 0 ? m / sd * Math.sqrt(n) : null, n }; };
  for (const h of [3, 12]) { const ser = icS(h); out['ic' + h] = { all: stt(ser), h1: stt(ser.slice(0, s)), h2: stt(ser.slice(s)) }; }
  // per-date top-25 / top-10 sets (overall + Main) for membership comparisons
  out.top25 = R2.map(rec => rec.ranked.slice(0, 25).map(r => tk[r.k]));
  out.top25M = R2.map(rec => rec.ranked.filter(r => !isNomuK(r.k)).slice(0, 25).map(r => tk[r.k]));
  return out;
};
window.__summ = function (res, keys) {
  const split = res.lab.split, dates = res.factorIC.dates;
  const st = (v, h) => { v = v.filter(x => typeof x === 'number' && Number.isFinite(x)); const n = v.length; if (!n) return null; const m = v.reduce((a, b) => a + b, 0) / n; const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) : null; const t = sd > 0 ? m / sd * Math.sqrt(n) : null; return { m: +m.toFixed(5), t: t == null ? null : +t.toFixed(2), tA: t == null ? null : +(t / Math.sqrt(h)).toFixed(2), n }; };
  const ic = {};
  const X = window.__X; const w = X.curW;
  for (const k of keys) { if (!res.factorIC[k]) continue; ic[k] = {};
    for (const h of [3, 12]) { const ser = _btICSeries(X.recs, X.fwd, k, h, X.minN); ic[k]['h' + h] = { all: st(ser, h), h1: st(ser.filter((x, i) => dates[i] < split), h), h2: st(ser.filter((x, i) => dates[i] >= split), h) }; } }
  // coverage of each extra factor per half (share of ranked rows with a value)
  const cov = {};
  for (const k of keys) { const c = [0, 0], n = [0, 0]; X.recs.forEach((rec, i) => { const hh = dates[i] < split ? 0 : 1; for (const r of rec.ranked) { n[hh]++; if (r.f && r.f[k] != null) c[hh]++; } }); cov[k] = [+(c[0] / Math.max(1, n[0])).toFixed(3), +(c[1] / Math.max(1, n[1])).toFixed(3)]; }
  const secMap = window.__secMap || {};
  const ev = window.__evalW(X, w, { secOf: k => secMap[X.tk[k]] || '?' });
  const evU = window.__evalW(X, w, { unrounded: true, secOf: k => secMap[X.tk[k]] || '?' });
  const C = res.lab.checks || {};
  return { split, period: res.period, w: res.params.weights, ic, cov, ev, evU, checks: Object.fromEntries(['ic', 'dividends', 'lookahead', 'beta', 'combined', 'momentum'].map(k => [k, !!(C[k] && C[k].ok)])),
    lookahead: C.lookahead && { mismatches: C.lookahead.mismatches, ex: (C.lookahead.examples || []).slice(0, 4) },
    labIds: (res.lab.variants || []).map(v => [v.id, v.cagr, v.h1 && v.h1.cagr, v.h2 && v.h2.cagr, v.maxDD]),
    strat: { top10: res.strategies.top10.cagr, ew: res.strategies.ew.cagr, tasi: res.strategies.tasi.cagr } };
};`;

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('tasi_disc', '1'); } catch (e) {} });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(String(e && e.message || e)));
  await pg.goto(BASE + 'TASI_Dashboard.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await pg.waitForFunction(() => typeof _btRun === 'function' && window._snapGenerated > 0 && typeof _stmtSnapGenerated !== 'undefined' && _stmtSnapGenerated > 0 &&
    allData.filter(d => d.rawTwelveData && (d.rawTwelveData.annual || d.rawTwelveData.quarterly) && (d.closes || []).length > 200).length > 150, null, { timeout: 180000, polling: 1000 });
  // settle like the signals builder
  let lastSig = null, stable = 0, polls = 0;
  for (;;) {
    const s = await pg.evaluate(() => { let h = 0; for (const d of allData) { const x = `${d.ticker}:${d.combined}:${d.dcfUpside}:${d.momScore}:${d.fundamental}:${d.pegScore}`; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) | 0; } return { idle: !_fvRunning && !_fvTimer && !_rescoreTimer && !_momRescoreT, h }; });
    stable = s.idle && s.h === lastSig ? stable + 1 : 0; lastSig = s.h;
    if (stable >= 3 || ++polls > 120) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  log('page settled');
  await pg.evaluate(SUMMARY);
  if (variant) { await pg.evaluate(variant); log('variant applied: ' + A.variant); }
  const live = await pg.evaluate(() => {
    _rescoreAll(); const ch = _rescoreAll(); _liveRankRefresh();
    window.__secMap = Object.fromEntries(allData.map(d => [d.ticker, d.sector]));
    const rows = allData.filter(d => d && !d._delisted && typeof d.liveRank === 'number').sort((a, b) => a.liveRank - b.liveRank);
    const main = rows.filter(d => !d.isNomu).sort((a, b) => (a.liveRankMkt ?? 1e9) - (b.liveRankMkt ?? 1e9));
    const per = {}; for (const d of allData) per[d.ticker] = [d.combined, d.fundamental, d.buffett, d.pegScore, d.liveRank ?? null, d.sector, d.isNomu ? 1 : 0];
    return { secondPassChanged: ch, top25: rows.slice(0, 25).map(d => d.ticker), top25M: main.slice(0, 25).map(d => d.ticker), per };
  });
  log('live rescored (2nd pass changed ' + JSON.stringify(live.secondPassChanged) + ')');
  const out = await pg.evaluate(async ({ AUDIT }) => {
    SCORE_WEIGHTS = Object.assign({}, _DEFAULT_SCORE_WEIGHTS);
    const add = { dcfScore: 'Fair-value score (as in Combined)', momScore: 'Momentum score (as in Combined)' };
    for (const k of Object.keys(add)) { if (!_OPP_KEYS.includes(k)) _OPP_KEYS.push(k); _OPP_LABELS[k] = add[k]; }
    if (window.__extraFactors) for (const k of Object.keys(window.__extraFactors)) { if (!_OPP_KEYS.includes(k)) _OPP_KEYS.push(k); _OPP_LABELS[k] = k; }
    const origF = _oppFactors;
    window._oppFactors = function (h) { const f = origF(h); f.dcfScore = f.fvUpside != null ? dcfUpsideToScore(f.fvUpside) : null; f.momScore = (typeof h.momScore === 'number' && Number.isFinite(h.momScore)) ? h.momScore : null;
      if (window.__extraFactors) for (const [k, fn] of Object.entries(window.__extraFactors)) { try { const v = fn(h); f[k] = (typeof v === 'number' && Number.isFinite(v)) ? v : null; } catch (e) { f[k] = null; } } return f; };
    const origL = _btLabRun; window._btLabRun = function (X) { if (!X._real) window.__X = X; return origL(X); };
    const res = await _btRun({ env: 'exp', auditDates: AUDIT }, () => {});
    window._oppFactors = origF; window._btLabRun = origL;
    const keys = ['combined', 'fundamental', 'buffett', 'peg', 'dcfScore', 'momScore', 'piotroski'].concat(window.__extraFactors ? Object.keys(window.__extraFactors) : []);
    const S = window.__summ(res, keys);
    if (typeof window.__post === 'function') { try { S.post = window.__post(window.__X, res); } catch (e) { S.post = { error: String(e && e.message || e) }; } }
    return S;
  }, { AUDIT });
  out.live = live; out.pageErrors = errs.slice(0, 5); out.variant = A.variant || null;
  fs.writeFileSync(OUT, JSON.stringify(out));
  const pc = x => x == null ? '   —  ' : ((x * 100).toFixed(1) + '%').padStart(6);
  log(`checks ${JSON.stringify(out.checks)} errors ${errs.length}`);
  for (const [k, v] of Object.entries(out.ic)) log(`${k.padEnd(14)} cov ${JSON.stringify(out.cov[k])} 3m all/h1/h2 ${JSON.stringify([v.h3.all && v.h3.all.m, v.h3.h1 && v.h3.h1.m, v.h3.h2 && v.h3.h2.m])} | 12m ${JSON.stringify([v.h12.all && v.h12.all.m, v.h12.h1 && v.h12.h1.m, v.h12.h2 && v.h12.h2.m])}`);
  for (const k of Object.keys(out.ev).filter(k => out.ev[k] && out.ev[k].c !== undefined)) { const e = out.ev[k]; log(`${k.padEnd(18)} ${pc(e.c)} H1 ${pc(e.h1)} H2 ${pc(e.h2)} DD ${pc(e.dd)} turn ${pc(e.turn)} inv ${pc(e.inv)}`); }
  log(`Combined IC 3m ${JSON.stringify(['all', 'h1', 'h2'].map(k => out.ev.ic3[k] && +out.ev.ic3[k].m.toFixed(4)))} 12m ${JSON.stringify(['all', 'h1', 'h2'].map(k => out.ev.ic12[k] && +out.ev.ic12[k].m.toFixed(4)))}`);
  log(`live top25 ${out.live.top25.join(' ')}`);
  await b.close(); srv.close();
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
