// Run: node scripts/lab/method_lab.cjs --port 8975 --variant scripts/lab/ohlcv_tools.js --out <scratch>/ohlcv.json   (OHLCV study 2026-12-14)
// OHLCV TOOLS STUDY (owner 2026-12-14: "improve any analysis that depends on candlesticks or volume"). A method_lab variant: loads
// every data/ohlcv/<CODE>.json once (served by the lab from the checkout), computes 13 volume / high-low tools POINT-IN-TIME for each
// backtest clone, and tests them under three rules fixed in advance. READ-ONLY: nothing in the dashboard changes.
//
// ── PRE-REGISTERED (copied from the study's RULE.txt before the first run; not changed afterwards) ─────────────────────────────
// POINT-IN-TIME: only bars on the clone's own timestamps (Riyadh day ≤ its last close day). o/h/l scaled onto the clone's cleaned
// closes per day (k = clone close ÷ file close); high ≥ close ≥ low enforced. Volume only as ratios within windows; traded value =
// file close × volume (invariant to Yahoo's split adjustment). A window needs ≥ 80 % of its days with a bar, else no reading.
// TOOLS (13; higher = the textbook bullish reading)                                    RULE-C FILTER
//  V1 relVol      mean volume 20 d ÷ mean volume 120 d                                  ≥ 1.0
//  V2 udVol       ln(Σ volume of up days ÷ Σ volume of down days), 50 d                  > 0
//  V3 obvSlope    OLS slope of OBV over 60 d ÷ mean volume 60 d                          > 0
//  V4 cmf20       Chaikin money flow 20 d (Σ ((C−L)−(H−C))/(H−L)·V ÷ ΣV)                 > 0
//  V5 vwapDist    C ÷ VWAP 60 d (typical price (H+L+C)/3) − 1                            > 0
//  V6 volSpikeUp  any of the last 5 days: volume ≥ 2× its prior 50-d mean AND close up    = 1
//  V7 capitulation last 20 d: a day with volume ≥ 3× prior 50-d mean AND close ≤ −5 %,
//                 AND C ≤ 1.10 × lowest close of 250 d (contrarian: 1 = bullish)          = 1
//  V8 dryUp       0.95·SMA50 ≤ C ≤ SMA50 AND mean vol 10 d < 0.7 × mean vol 50 d          = 1
//  V9 illiq       −log10(avg traded value 63 d) (low-liquidity premium)                  adv ≥ SAR 2 m (practical, opposite side)
//  H1 hlCloud     C ÷ top of the STANDARD Ichimoku cloud (highs/lows 9/26/52, 26 shift) − 1   C > top
//  H2 dirADX      ADX(14) × sign(+DI − −DI)                                               ADX(14) > 20
//  H3 breakout55  C ≥ highest high of the previous 55 sessions (binary)                   = 1
//  H4 stochK      Stochastic %K(14) from highs/lows                                       > 50
// COVERAGE: a filter applies on a date only when ≥ 50 % of ranked stocks have a reading of that tool; a stock without a reading
// fails the filter on such dates; on other dates the card runs without the filter.
// RULE A (standalone): mean monthly rank IC > 0 in BOTH halves at 3 m AND 12 m, AND full-sample 3 m tAdj (t ÷ √3) ≥ 2.
// RULE B (blend 50/50 with momentum in momentum's slot; each the percentile among the date's ranked stocks; base = the same
// construction with momentum alone): Combined IC 3 m and 12 m not lower in either half; card Main and card All CAGR not lower in
// either half; Main max DD ≤ base + 2 pts.
// RULE C (extra BUY filter on top of the card's 200-day rule; keep rule unchanged): card Main and card All CAGR not lower in
// either half than the card; Main max DD ≤ card + 2 pts.
// CLOUD HEAD-TO-HEAD: card + high/low cloud vs card + close cloud (the dashboard's option = factor aboveCloud, same coverage gate).
// "Switch" only if the high/low cloud is better in BOTH halves for Main AND All; paired monthly t reported.
// ROBUSTNESS (only for passes): neighbouring windows ≈ ±30–50 % in a second run; a pass that does not survive is reported as noise.
// MULTIPLE TESTING: 13 tools × 3 rules + 1 head-to-head = 40 comparisons → ~2 chance passes expected at 5 %; no adoption without
// robustness and a paired t ≥ 2.
// ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// RESULTS (run 2026-12-14, data/ohlcv 290 stocks, 57 month-ends 2022-03 → 2026-11, self-checks incl. look-ahead 0 diff; the rules
// above were not changed): card Main 12.9 % (H1 21.4 / H2 5.7) DD 21.2, card All 12.7 % (26.2 / 1.6); Combined IC 3m .149/.132 12m .116/.209.
//  A passes: ONLY hlCloud (IC3 .062/.061, IC12 .118/.104, tAdj 2.01). Near-miss vwapDist (IC + in both halves at 3m and 12m, tAdj 1.73).
//  B passes: none (every blend lowers card Main; stochK t −2.45, cmf20 −2.26, udVol −2.25, hlCloud −2.16).
//  C passes: ONLY hlCloud (Main 17.7 % (29.6/7.7) DD 12.6, All 16.5 % (30.0/5.4), paired t 1.23/0.91) — but the card's existing close cloud
//  gives Main 17.4 % (27.9/8.5) DD 12.6, All 16.7 % (30.5/5.4); head-to-head hl vs close: Main H1 better / H2 worse, All H1 worse / H2 equal,
//  t 0.26 / −0.35, agreement 97.8 % of stock-dates → NO switch. Robustness (window.__ohlcvP.cloud 7/22/44/22 and 12/30/60/30): C passes at
//  both (Main 18.1 / 15.9, All 15.8 / 15.0), A at 12/30/60 only (tAdj 2.17; 1.90 at 7/22/44); head-to-head never wins both halves (t −0.92…+0.50).
//  Worst: capitulation filter (−3.3 %, cash most months), dryUp (IC − in both halves, filter −0.1 %), volSpikeUp filter 5.0 %; low-liquidity
//  premium absent (illiq IC − in both halves; liq ≥ SAR 2 m filter 11.6 % vs 12.9 %, t −0.85).
// window.__ohlcvP (optional, set by a robustness file evaluated BEFORE this one) overrides window lengths:
//   { relS, relL, ud, obv, cmf, vwap, spikeK, capK, dryS, adv, cloud: [t, k, b, shift], adx, brk, stoch }.
(async function () {
  const P = Object.assign({ relS: 20, relL: 120, ud: 50, obv: 60, cmf: 20, vwap: 60, spikeK: 2, capK: 3, dryS: 10, adv: 63, cloud: [9, 26, 52, 26], adx: 14, brk: 55, stoch: 14 }, window.__ohlcvP || {});
  const rday = s => Math.floor((s + 10800) / 86400);
  // ── load every stock file once (point-in-time use below) ──
  const OH = {};
  const ix = await (await fetch('data/ohlcv/index.json', { cache: 'no-store' })).json();
  const tks = Object.keys(ix.stocks || {}).filter(tk => ix.stocks[tk].n > 0);
  for (let b = 0; b < tks.length; b += 20) await Promise.all(tks.slice(b, b + 20).map(async tk => {
    try { const f = await (await fetch('data/ohlcv/' + tk.slice(0, 4) + '.json', { cache: 'no-store' })).json(); const m = new Map();
      for (let i = 0; i < f.t.length; i++) m.set(rday(f.t[i]), i);
      OH[tk] = { m, o: f.o, h: f.h, l: f.l, c: f.c, v: f.v }; } catch (e) {} }));
  window.__ohlcvLoaded = Object.keys(OH).length;
  const memo = new WeakMap(), MINCOV = 0.8;
  function calc(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    const F = h && OH[h.ticker]; if (!F) return o;
    const S = _oppSeries(h); if (!S) return o;
    const c = S.c, ts = S.ts, n = S.n, W = Math.min(n, 300), a = n - W;
    const C = new Float64Array(W), H = new Float64Array(W), L = new Float64Array(W), V = new Float64Array(W), TV = new Float64Array(W), has = new Uint8Array(W);
    for (let q = 0; q < W; q++) {
      const j = a + q, cj = c[j]; C[q] = cj; H[q] = cj; L[q] = cj; V[q] = NaN; TV[q] = NaN;
      if (!(cj > 0)) continue;
      const i = F.m.get(rday(ts[j])); if (i == null || !(F.c[i] > 0)) continue;
      const k = cj / F.c[i];
      H[q] = Math.max(F.h[i] > 0 ? F.h[i] * k : cj, cj); L[q] = Math.min(F.l[i] > 0 ? F.l[i] * k : cj, cj);
      if (F.v[i] != null && F.v[i] >= 0) { V[q] = F.v[i]; TV[q] = F.c[i] * F.v[i]; }
      has[q] = 1;
    }
    const z = W - 1;
    const okBars = (from, to) => { if (from < 0) return false; let k = 0; for (let q = from; q <= to; q++) k += has[q]; return k >= MINCOV * (to - from + 1); };
    const meanArr = (A, from, to) => { if (from < 0) return NaN; let s = 0, k = 0; for (let q = from; q <= to; q++) if (Number.isFinite(A[q])) { s += A[q]; k++; } return k >= MINCOV * (to - from + 1) ? s / k : NaN; };
    const mV = (from, to) => meanArr(V, from, to);
    const num = x => (Number.isFinite(x) ? x : null);
    // V1 relative volume
    { const s = mV(z - P.relS + 1, z), l = mV(z - P.relL + 1, z); o.relVol = num(l > 0 ? s / l : NaN); }
    // V2 up/down volume
    if (okBars(z - P.ud + 1, z)) { let up = 0, dn = 0; for (let q = z - P.ud + 1; q <= z; q++) { if (q < 1 || !Number.isFinite(V[q])) continue; if (C[q] > C[q - 1]) up += V[q]; else if (C[q] < C[q - 1]) dn += V[q]; } o.udVol = up > 0 && dn > 0 ? Math.log(up / dn) : null; }
    // V3 OBV slope (normalised by the window's mean volume)
    if (okBars(z - P.obv + 1, z) && z - P.obv >= 0) { const m = mV(z - P.obv + 1, z); let obv = 0; const ys = []; for (let q = z - P.obv + 1; q <= z; q++) { if (Number.isFinite(V[q])) obv += Math.sign(C[q] - C[q - 1]) * V[q]; ys.push(obv); }
      const N = ys.length, xm = (N - 1) / 2, ym = ys.reduce((p, q) => p + q, 0) / N; let sxy = 0, sxx = 0; ys.forEach((y, i) => { sxy += (i - xm) * (y - ym); sxx += (i - xm) ** 2; }); o.obvSlope = num(m > 0 ? sxy / sxx / m : NaN); }
    // V4 Chaikin money flow
    if (okBars(z - P.cmf + 1, z)) { let s = 0, sv = 0; for (let q = z - P.cmf + 1; q <= z; q++) { if (!has[q] || !Number.isFinite(V[q])) continue; const r = H[q] - L[q]; const mfm = r > 0 ? ((C[q] - L[q]) - (H[q] - C[q])) / r : 0; s += mfm * V[q]; sv += V[q]; } o.cmf20 = sv > 0 ? s / sv : null; }
    // V5 close vs VWAP
    if (okBars(z - P.vwap + 1, z)) { let s = 0, sv = 0; for (let q = z - P.vwap + 1; q <= z; q++) { if (!has[q] || !Number.isFinite(V[q])) continue; s += (H[q] + L[q] + C[q]) / 3 * V[q]; sv += V[q]; } o.vwapDist = sv > 0 ? C[z] / (s / sv) - 1 : null; }
    // V6 volume spike on an up day (last 5 days)
    { let any = false, ok = false; for (let q = z - 4; q <= z; q++) { const b = mV(q - 50, q - 1); if (!(b > 0) || !Number.isFinite(V[q])) continue; ok = true; if (V[q] >= P.spikeK * b && C[q] > C[q - 1]) any = true; } o.volSpikeUp = ok ? (any ? 1 : 0) : null; }
    // V7 capitulation (contrarian)
    if (W >= 250) { let low = Infinity; for (let q = z - 249; q <= z; q++) if (C[q] > 0 && C[q] < low) low = C[q];
      let any = false, ok = false; for (let q = z - 19; q <= z; q++) { const b = mV(q - 50, q - 1); if (!(b > 0) || !Number.isFinite(V[q])) continue; ok = true; if (V[q] >= P.capK * b && C[q] / C[q - 1] - 1 <= -0.05) any = true; }
      o.capitulation = ok ? (any && C[z] <= 1.10 * low ? 1 : 0) : null; }
    // V8 volume dry-up in a pullback
    if (z >= 49) { let s = 0; for (let q = z - 49; q <= z; q++) s += C[q]; const sma = s / 50, r = mV(z - P.dryS + 1, z) / mV(z - 49, z);
      o.dryUp = Number.isFinite(r) ? (C[z] >= 0.95 * sma && C[z] <= sma && r < 0.7 ? 1 : 0) : null; }
    // V9 liquidity (average traded value)
    { const adv = meanArr(TV, z - P.adv + 1, z); o.adv = num(adv); o.illiq = adv > 0 ? -Math.log10(adv) : null; }
    // H1 standard Ichimoku cloud from highs / lows
    { const [t9, k26, b52, sh] = P.cloud, i = z - sh;
      if (i - b52 + 1 >= 0 && okBars(i - b52 + 1, i)) { const mid = k => { let mx = -Infinity, mn = Infinity; for (let q = i - k + 1; q <= i; q++) { if (H[q] > mx) mx = H[q]; if (L[q] < mn) mn = L[q]; } return (mx + mn) / 2; };
        const top = Math.max((mid(t9) + mid(k26)) / 2, mid(b52)); o.hlCloud = C[z] / top - 1; o.hlAbove = C[z] > top ? 1 : 0; } }
    // H2 ADX (Wilder)
    { const N = P.adx, from = Math.max(1, z - 10 * N); if (z - from + 1 >= 3 * N && okBars(from, z)) {
      let atr = 0, pdm = 0, mdm = 0, adx = null; const dxs = [];
      for (let q = from; q <= z; q++) { const tr = Math.max(H[q] - L[q], Math.abs(H[q] - C[q - 1]), Math.abs(L[q] - C[q - 1])); const up = H[q] - H[q - 1], dn = L[q - 1] - L[q];
        const p = up > dn && up > 0 ? up : 0, m = dn > up && dn > 0 ? dn : 0, k = q - from;
        if (k < N) { atr += tr; pdm += p; mdm += m; if (k < N - 1) continue; } else { atr = atr - atr / N + tr; pdm = pdm - pdm / N + p; mdm = mdm - mdm / N + m; }
        const pdi = atr > 0 ? 100 * pdm / atr : 0, mdi = atr > 0 ? 100 * mdm / atr : 0, dx = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
        if (adx == null) { dxs.push(dx); if (dxs.length === N) adx = dxs.reduce((p2, q2) => p2 + q2, 0) / N; } else adx = (adx * (N - 1) + dx) / N;
        o._pdi = pdi; o._mdi = mdi; }
      if (adx != null) { o.adx = adx; o.dirADX = adx * (o._pdi >= o._mdi ? 1 : -1); } } }
    // H3 breakout above the previous 55-session high
    if (okBars(z - P.brk, z - 1)) { let mx = -Infinity; for (let q = z - P.brk; q <= z - 1; q++) if (H[q] > mx) mx = H[q]; o.breakout55 = C[z] >= mx ? 1 : 0; }
    // H4 Stochastic %K
    if (okBars(z - P.stoch + 1, z)) { let mx = -Infinity, mn = Infinity; for (let q = z - P.stoch + 1; q <= z; q++) { if (H[q] > mx) mx = H[q]; if (L[q] < mn) mn = L[q]; } o.stochK = mx > mn ? 100 * (C[z] - mn) / (mx - mn) : 50; }
    return o;
  }
  const TOOLS = ['relVol', 'udVol', 'obvSlope', 'cmf20', 'vwapDist', 'volSpikeUp', 'capitulation', 'dryUp', 'illiq', 'hlCloud', 'dirADX', 'breakout55', 'stochK'];
  const BIN = new Set(['volSpikeUp', 'capitulation', 'dryUp', 'breakout55']);
  window.__extraFactors = {};
  for (const k of TOOLS) window.__extraFactors['o_' + k] = h => calc(h)[k];
  for (const k of ['adv', 'adx', 'hlAbove']) window.__extraFactors['o_' + k] = h => calc(h)[k];
  window.__extraFactors.o_mom = h => { const S = _oppSeries(h); return S ? _mom12_1(S.ts, S.tr) : null; };
  // RULE-C filters (key = the factor whose coverage gates the filter)
  const FILTERS = {
    relVol: ['o_relVol', f => f.o_relVol >= 1], udVol: ['o_udVol', f => f.o_udVol > 0], obvSlope: ['o_obvSlope', f => f.o_obvSlope > 0], cmf20: ['o_cmf20', f => f.o_cmf20 > 0],
    vwapDist: ['o_vwapDist', f => f.o_vwapDist > 0], volSpikeUp: ['o_volSpikeUp', f => f.o_volSpikeUp === 1], capitulation: ['o_capitulation', f => f.o_capitulation === 1],
    dryUp: ['o_dryUp', f => f.o_dryUp === 1], liq2m: ['o_adv', f => f.o_adv >= 2e6], hlCloud: ['o_hlAbove', f => f.o_hlAbove === 1], adx20: ['o_adx', f => f.o_adx > 20],
    breakout55: ['o_breakout55', f => f.o_breakout55 === 1], stochK50: ['o_stochK', f => f.o_stochK > 50],
  };
  window.__ohlcvFilters = FILTERS;
  window.__post = function (X) {
    const MI = WEIGHT_KEYS.indexOf('momentum'), w = X.curW, { P: NP, pret, years, nComplete, costPerSide, isNomuK, tk } = X;
    const days = X.curveDays.length > NP ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(NP / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const covOf = key => new Map(X.recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f[key] != null).length / r.ranked.length : 0]));
    const cov200 = covOf('above200'), gateAt = rec => ((cov200.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const covMaps = {};
    const gated = (key, fn) => { const cm = covMaps[key] || (covMaps[key] = covOf(key)); return rec => ((cm.get(rec.j) || 0) >= 0.5 ? (row => fn(row.f || {})) : null); };
    const sim = (recs, main, conds) => {   // conds: [rec → (row → bool) | null]
      const R2 = recs.map(rec => { let ranked = rec.ranked.map(r => Object.assign({}, r, { c: _btCombinedFast(r.comps, w) })); if (main) ranked = ranked.filter(r => !isNomuK(r.k));
        ranked.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked }); });
      const pick = (rec, ww) => { const g = gateAt(rec), cs = (conds || []).map(f => f(rec)).filter(Boolean); const ok = row => (g ? g(row) : true) && cs.every(f => f(row)); return _btHoldPickGate(rec.ranked, ww, 10, 25, 65, (g || cs.length) ? ok : null, null, 25); };
      const sr = _btSimulate(NP, i => R2[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { rets: sr.rets, r: [st.cagr, hv.h1 && hv.h1.cagr, hv.h2 && hv.h2.cagr, st.maxDD, mean(sr.invs || [])] };
    };
    const tt = (a, b) => { const d = a.map((x, i) => x - b[i]).filter(Number.isFinite); const n = d.length, m = d.reduce((p, q) => p + q, 0) / n, sd = Math.sqrt(d.reduce((p, q) => p + (q - m) ** 2, 0) / (n - 1)); return sd > 0 ? +(m / sd * Math.sqrt(n)).toFixed(2) : null; };
    const out = { loaded: window.__ohlcvLoaded, params: P, split: X.splitISO, nDates: X.recs.length, standalone: {}, blend: {}, filter: {} };
    // coverage by half + first date with ≥ 50 % coverage
    out.cov = {}; for (const k of TOOLS.concat(['adv', 'adx', 'hlAbove'])) { const cm = covOf('o_' + k), v = X.recs.map(r => cm.get(r.j) || 0); const i50 = v.findIndex(x => x >= 0.5); out.cov[k] = [+(mean(v.slice(0, s)) || 0).toFixed(2), +(mean(v.slice(s)) || 0).toFixed(2), i50 >= 0 ? X.iso(X.recs[i50].day) : null]; }
    // standalone: best fifth (continuous) / signal on (binary) minus all, next 3 / 12 months, per half; share of signal
    for (const k of TOOLS) { const key = 'o_' + k, o = {};
      for (const h of [3, 12]) { const per = X.recs.map(rec => { const rows = []; for (const r of rec.ranked) { const v = r.f && r.f[key]; const f = X.fwd(r.k, rec.j, h); if (typeof v === 'number' && f != null) rows.push([v, f]); }
          if (rows.length < 40) return null; const all = mean(rows.map(x => x[1]));
          if (BIN.has(k)) { const on = rows.filter(x => x[0] === 1); return on.length >= 3 ? mean(on.map(x => x[1])) - all : null; }
          rows.sort((a, b) => b[0] - a[0]); return mean(rows.slice(0, Math.round(rows.length / 5)).map(x => x[1])) - all; });
        o['x' + h] = [mean(per.slice(0, s)), mean(per.slice(s))]; }
      if (BIN.has(k)) { const sh = X.recs.map(rec => { const v = rec.ranked.map(r => r.f && r.f[key]).filter(x => x === 0 || x === 1); return v.length ? v.filter(x => x === 1).length / v.length : null; }); o.share = [mean(sh.slice(0, s)), mean(sh.slice(s))]; }
      out.standalone[k] = o; }
    // RULE B: 50/50 with momentum in momentum's slot
    const blendRecs = keys => X.recs.map(rec => { const sc = keys.map(k => _momPctScores(rec.ranked.map(r => (r.f && typeof r.f[k] === 'number') ? r.f[k] : null)));
      return Object.assign({}, rec, { ranked: rec.ranked.map((r, q) => { const v = sc.map(z => z[q]).filter(x => x != null); const comps = r.comps.slice(); comps[MI] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; return Object.assign({}, r, { comps }); }) }); });
    const icOf = (recs, h) => { const ser = recs.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const f = X.fwd(r.k, rec.j, h); if (f != null) { x.push(_btCombinedFast(r.comps, w)); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; }); return [mean(ser.slice(0, s)), mean(ser.slice(s))]; };
    const baseRecs = blendRecs(['o_mom']), bM = sim(baseRecs, true), bA = sim(baseRecs, false);
    out.blendBase = { main: bM.r, all: bA.r, ic3: icOf(baseRecs, 3), ic12: icOf(baseRecs, 12) };
    for (const k of TOOLS) { const recs = blendRecs(['o_mom', 'o_' + k]), m = sim(recs, true), a = sim(recs, false);
      out.blend[k] = { main: m.r, all: a.r, ic3: icOf(recs, 3), ic12: icOf(recs, 12), tMain: tt(m.rets, bM.rets), tAll: tt(a.rets, bA.rets) }; }
    // RULE C: extra buy filter on the card (actual scores)
    const cM = sim(X.recs, true), cA = sim(X.recs, false);
    out.card = { main: cM.r, all: cA.r };
    for (const [k, [key, fn]] of Object.entries(FILTERS)) { const g = gated(key, fn), m = sim(X.recs, true, [g]), a = sim(X.recs, false, [g]);
      out.filter[k] = { main: m.r, all: a.r, tMain: tt(m.rets, cM.rets), tAll: tt(a.rets, cA.rets) }; }
    // CLOUD head-to-head: card + close cloud (aboveCloud, the dashboard's option) vs card + high/low cloud (both gated)
    const close = gated('aboveCloud', f => f.aboveCloud === 1), hl = gated('o_hlAbove', f => f.o_hlAbove === 1);
    const ccM = sim(X.recs, true, [close]), ccA = sim(X.recs, false, [close]), hlM = sim(X.recs, true, [hl]), hlA = sim(X.recs, false, [hl]);
    out.cloud = { closeMain: ccM.r, closeAll: ccA.r, hlMain: hlM.r, hlAll: hlA.r, tMain: tt(hlM.rets, ccM.rets), tAll: tt(hlA.rets, ccA.rets),
      agree: (() => { let both = 0, n = 0; for (const rec of X.recs) for (const r of rec.ranked) { const a = r.f && r.f.aboveCloud, b = r.f && r.f.o_hlAbove; if ((a === 0 || a === 1) && (b === 0 || b === 1)) { n++; if (a === b) both++; } } return n ? +(both / n).toFixed(3) : null; })() };
    // per calendar year (Main): card / close cloud / high-low cloud
    const yr = {}; X.recs.forEach((rec, i) => { if (i >= cM.rets.length) return; const y = X.iso(rec.day).slice(0, 4); (yr[y] = yr[y] || [1, 1, 1]); yr[y][0] *= 1 + cM.rets[i]; yr[y][1] *= 1 + ccM.rets[i]; yr[y][2] *= 1 + hlM.rets[i]; });
    out.cloud.years = Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, v.map(x => +(x - 1).toFixed(4))]));
    return out;
  };
})();
