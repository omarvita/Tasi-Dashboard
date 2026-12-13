// Run: node scripts/lab/method_lab.cjs --port 8941 --variant scripts/lab/sr_tools.js[,scripts/lab/sr_cloud_robust.js] --out <scratch>/sr.json (support/resistance study 2026-12-13)
// SUPPORT / RESISTANCE STUDY (owner 2026-12-13: "include different technical tools like support and resistance and their
// effect on predicting the stocks"). Point-in-time factors from the same cleaned close series momentum uses (_oppSeries).
// Levels from CLOSES (the data has no intraday highs/lows history). Higher value = more bullish (textbook reading).
(function () {
  const memo = new WeakMap(), K = 10, LB = 250;
  function calc(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    const S = _oppSeries(h); if (!S) return o;
    const c = S.c, n = S.n; if (n < LB + 30) return o;
    for (let j = n - LB - 30; j < n; j++) if (!(c[j] > 0)) return o;
    const px = c[n - 1];
    // swing highs / lows (confirmed: need K closes after them)
    const hi = [], lo = [];
    for (let j = n - LB; j <= n - 1 - K; j++) {
      let isHi = true, isLo = true;
      for (let q = j - K; q <= j + K; q++) { if (q === j) continue; if (c[q] > c[j] || (c[q] === c[j] && q < j)) isHi = false; if (c[q] < c[j] || (c[q] === c[j] && q < j)) isLo = false; if (!isHi && !isLo) break; }
      if (isHi) hi.push({ j, v: c[j] }); if (isLo) lo.push({ j, v: c[j] });
    }
    if (!hi.length || !lo.length) return o;
    const sup = lo.filter(x => x.v <= px).map(x => x.v), res = hi.filter(x => x.v >= px).map(x => x.v);
    const Sv = sup.length ? Math.max(...sup) : null, Rv = res.length ? Math.min(...res) : null;
    const supDist = Sv ? px / Sv - 1 : null, resDist = Rv ? Rv / px - 1 : null;
    o.supDist = supDist; o.resDist = resDist;
    o.nearSupport = Sv ? -supDist : -1;                 // below every support (broken down) = worst
    o.headroom = Rv ? resDist : 1;                      // above every resistance (new-high territory) = best
    o.rr = Sv ? Math.min(20, (Rv ? resDist : 1) / Math.max(supDist, 0.01)) : 0;   // reward to resistance ÷ risk to support
    o.lowOverhead = -res.filter(v => v / px - 1 <= 0.10).length;                  // resistance levels within 10 % above
    const hiOld = hi.filter(x => x.j + K < n - 20), loOld = lo.filter(x => x.j + K < n - 20);
    if (hiOld.length) { const m = Math.max(...hiOld.map(x => x.v)); o.breakout20 = (px > m && c[n - 21] <= m) ? 1 : 0; }
    if (loOld.length) { const m = Math.min(...loOld.map(x => x.v)); o.noBreakdown = (px < m && c[n - 21] >= m) ? 0 : 1; }
    o.supBounce = (Sv && supDist <= 0.05 && px > c[n - 6]) ? 1 : 0;
    o.notRejected = (Rv && resDist <= 0.05 && px < c[n - 6]) ? 0 : 1;
    { let mx = -Infinity, mn = Infinity; for (let j = n - 120; j < n; j++) { if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } o.donch120 = mx > mn ? (px - mn) / (mx - mn) : null; }
    { let L = Infinity, iL = -1; for (let j = n - LB; j < n; j++) if (c[j] < L) { L = c[j]; iL = j; }
      let H = -Infinity, iH = -1; for (let j = iL; j < n; j++) if (c[j] > H) { H = c[j]; iH = j; }
      if (iH > iL && H > L * 1.1) { const r = (H - px) / (H - L); o.fibZone = (r >= 0.332 && r <= 0.668) ? 1 : 0; } else o.fibZone = 0; }
    { let bmx = -Infinity, bmn = Infinity; for (let j = n - 80; j <= n - 21; j++) { if (c[j] > bmx) bmx = c[j]; if (c[j] < bmn) bmn = c[j]; }
      o.baseBreakout = (bmx / bmn - 1 <= 0.15 && px > bmx) ? 1 : 0; }
    { const mm = (a, b) => { let mx = -Infinity, mn = Infinity; for (let j = a; j <= b; j++) { if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } return (mx + mn) / 2; };
      const i = n - 1 - 26; const ten = mm(i - 8, i), kij = mm(i - 25, i), spA = (ten + kij) / 2, spB = mm(i - 51, i), top = Math.max(spA, spB);
      o.ichiDist = px / top - 1; o.ichiAbove = px > top ? 1 : 0; }
    return o;
  }
  const KEYS = ['nearSupport', 'headroom', 'rr', 'lowOverhead', 'breakout20', 'noBreakdown', 'supBounce', 'notRejected', 'donch120', 'fibZone', 'baseBreakout', 'ichiDist', 'ichiAbove'];
  const BIN = new Set(['breakout20', 'noBreakdown', 'supBounce', 'notRejected', 'fibZone', 'baseBreakout', 'ichiAbove']);
  window.__extraFactors = {};
  for (const k of KEYS) window.__extraFactors['s_' + k] = h => calc(h)[k];
  window.__extraFactors.s_supDist = h => calc(h).supDist;
  window.__extraFactors.s_resDist = h => calc(h).resDist;
  window.__extraFactors.s_mom = h => { const S = _oppSeries(h); return S ? _mom12_1(S.ts, S.tr) : null; };

  // buy filters (on top of the card's 200-day rule)
  const FILTERS = {
    breakout20: f => f.s_breakout20 === 1, baseBreakout: f => f.s_baseBreakout === 1, supBounce: f => f.s_supBounce === 1,
    noBreakdown: f => f.s_noBreakdown === 1, notRejected: f => f.s_notRejected === 1, ichiAbove: f => f.s_ichiAbove === 1,
    fibZone: f => f.s_fibZone === 1, nearSupport5: f => f.s_supDist != null && f.s_supDist <= 0.05,
    headroom10: f => f.s_headroom != null && f.s_headroom >= 0.10, rr2: f => f.s_rr != null && f.s_rr >= 2,
    overhead0_1: f => f.s_lowOverhead != null && f.s_lowOverhead >= -1, donchTop: f => f.s_donch120 != null && f.s_donch120 >= 0.7,
    ichiDistPos: f => f.s_ichiDist != null && f.s_ichiDist > 0,
  };
  window.__post = function (X) {
    const MI = WEIGHT_KEYS.indexOf('momentum'), w = X.curW, { P, pret, years, nComplete, costPerSide, isNomuK, tk } = X;
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const cov = new Map(X.recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const sim = (recs, main, cond) => {
      const R2 = recs.map(rec => { let ranked = rec.ranked.map(r => Object.assign({}, r, { c: _btCombinedFast(r.comps, w) })); if (main) ranked = ranked.filter(r => !isNomuK(r.k));
        ranked.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked }); });
      const pick = (rec, ww) => { const g = gateAt(rec); const ok = cond ? (row => (g ? g(row) : true) && cond(row.f || {})) : g; return _btHoldPickGate(rec.ranked, ww, 10, 25, 65, ok, null, 25); };
      const sr = _btSimulate(P, i => R2[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { rets: sr.rets, c: st.cagr, h1: hv.h1 && hv.h1.cagr, h2: hv.h2 && hv.h2.cagr, dd: st.maxDD, inv: mean(sr.invs || []) };
    };
    const ttest = d => { d = d.filter(Number.isFinite); const n = d.length, m = d.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)); return { ann: m * 12, t: sd > 0 ? m / sd * Math.sqrt(n) : null }; };
    const out = { standalone: {}, blend: {}, filter: {} };
    // A. standalone: best fifth (continuous) or signal-on (binary) minus all, next 3 / 12 months, per half; share of stocks with the signal
    for (const k of KEYS.concat(['mom'])) {
      const key = 's_' + k, o = {};
      for (const h of [3, 12]) {
        const per = X.recs.map(rec => { const rows = []; for (const r of rec.ranked) { const v = r.f && r.f[key]; const f = X.fwd(r.k, rec.j, h); if (typeof v === 'number' && f != null) rows.push([v, f]); }
          if (rows.length < 40) return null; const all = mean(rows.map(x => x[1]));
          if (BIN.has(k)) { const on = rows.filter(x => x[0] === 1); return on.length >= 3 ? mean(on.map(x => x[1])) - all : null; }
          rows.sort((a, b) => b[0] - a[0]); return mean(rows.slice(0, Math.round(rows.length / 5)).map(x => x[1])) - all; });
        o['x' + h] = [mean(per.slice(0, s)), mean(per.slice(s))];
      }
      if (BIN.has(k)) { const sh = X.recs.map(rec => { const v = rec.ranked.map(r => r.f && r.f[key]).filter(x => x === 0 || x === 1); return v.length ? v.filter(x => x === 1).length / v.length : null; }); o.share = [mean(sh.slice(0, s)), mean(sh.slice(s))]; }
      out.standalone[k] = o;
    }
    // B. 50/50 with momentum in the momentum slot
    const blendRecs = keys => X.recs.map(rec => { const sc = keys.map(k => _momPctScores(rec.ranked.map(r => (r.f && typeof r.f[k] === 'number') ? r.f[k] : null)));
      return Object.assign({}, rec, { ranked: rec.ranked.map((r, q) => { const v = sc.map(z => z[q]).filter(x => x != null); const comps = r.comps.slice(); comps[MI] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; return Object.assign({}, r, { comps }); }) }); });
    const icOf = (recs, h) => { const ser = recs.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const f = X.fwd(r.k, rec.j, h); if (f != null) { x.push(_btCombinedFast(r.comps, w)); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; }); return [mean(ser.slice(0, s)), mean(ser.slice(s))]; };
    const baseRecs = blendRecs(['s_mom']);
    const bM = sim(baseRecs, true), bA = sim(baseRecs, false);
    out.base = { main: [bM.c, bM.h1, bM.h2, bM.dd], all: [bA.c, bA.h1, bA.h2, bA.dd], ic3: icOf(baseRecs, 3), ic12: icOf(baseRecs, 12), actualMain: (() => { const e = sim(X.recs, true); return [e.c, e.h1, e.h2]; })() };
    for (const k of KEYS) { const recs = blendRecs(['s_mom', 's_' + k]); const m = sim(recs, true), a = sim(recs, false);
      out.blend[k] = { main: [m.c, m.h1, m.h2, m.dd], all: [a.c, a.h1, a.h2, a.dd], ic3: icOf(recs, 3), ic12: icOf(recs, 12), tMain: ttest(m.rets.map((r, i) => r - bM.rets[i])) }; }
    // C. extra buy filter on the actual card (actual scores)
    const cM = sim(X.recs, true), cA = sim(X.recs, false);
    out.card = { main: [cM.c, cM.h1, cM.h2, cM.dd, cM.inv], all: [cA.c, cA.h1, cA.h2, cA.dd, cA.inv] };
    for (const [k, fn] of Object.entries(FILTERS)) { const m = sim(X.recs, true, fn), a = sim(X.recs, false, fn);
      out.filter[k] = { main: [m.c, m.h1, m.h2, m.dd, m.inv], all: [a.c, a.h1, a.h2, a.dd, a.inv], tMain: ttest(m.rets.map((r, i) => r - cM.rets[i])) }; }
    // today: how many of the Main top 25 have each binary signal
    out.split = X.splitISO; out.nDates = X.recs.length;
    return out;
  };
})();
