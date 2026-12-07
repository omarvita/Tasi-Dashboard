// Run AFTER tech_tools.js in the same call: --variant scripts/lab/tech_tools.js,scripts/lab/tech_tools_robust.js
// Robustness for the near-misses of run 1: paired month-by-month test vs 12-1 momentum + other slot weights.
window.__post = function (X, res) {
  const MI = WEIGHT_KEYS.indexOf('momentum'), w0 = X.curW;
  const { P, pret, years, nComplete, costPerSide, isNomuK, tk } = X;
  const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
  let s = Math.floor(P / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
  const t200Cov = new Map(X.recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
  const gateAt = rec => ((t200Cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
  const slotted = keys => X.recs.map(rec => {
    const sc = keys.map(k => _momPctScores(rec.ranked.map(r => (r.f && typeof r.f[k] === 'number') ? r.f[k] : null)));
    return Object.assign({}, rec, { ranked: rec.ranked.map((r, q) => { const v = sc.map(z => z[q]).filter(x => x != null); const comps = r.comps.slice();
      comps[MI] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; return Object.assign({}, r, { comps }); }) });
  });
  const sim = (recs, w, main, kind) => {
    const R2 = recs.map(rec => { let ranked = rec.ranked.map(r => Object.assign({}, r, { c: _btCombinedFast(r.comps, w) }));
      if (main) ranked = ranked.filter(r => !isNomuK(r.k)); ranked.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked }); });
    const pick = kind === 'card' ? (rec, ww) => _btHoldPickGate(rec.ranked, ww, 10, 25, 65, gateAt(rec), null, 25) : rec => rec.ranked.slice(0, 10).map(r => r.k);
    const sr = _btSimulate(P, i => R2[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
    return { rets: sr.rets, c: st.cagr, h1: hv.h1 && hv.h1.cagr, h2: hv.h2 && hv.h2.cagr, dd: st.maxDD };
  };
  const tt = d => { d = d.filter(Number.isFinite); const n = d.length, m = d.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)); return { annPts: m * 12, t: sd > 0 ? m / sd * Math.sqrt(n) : null, n, win: d.filter(x => x > 0).length / n }; };
  const C = { 'mom12_1': ['x_mom12_1'], trend200: ['x_trend200'], slope200: ['x_slope200'], goldenSpread: ['x_goldenSpread'], near52hi: ['x_near52hi'],
    'mom12_1+near52hi': ['x_mom12_1', 'x_near52hi'], 'mom12_1+trend200': ['x_mom12_1', 'x_trend200'], mom6_1: ['x_mom6_1'], 'multiHorizon': ['x_mom3', 'x_mom6_1', 'x_mom12_1'] };
  const out = { paired: {}, weights: {} };
  const recsBy = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, slotted(v)]));
  const base = {}; for (const [nm, main, kind] of [['cardMain', true, 'card'], ['cardAll', false, 'card'], ['top10Main', true, 'top'], ['top10', false, 'top']]) base[nm] = sim(recsBy['mom12_1'], w0, main, kind);
  for (const k of Object.keys(C)) { if (k === 'mom12_1') continue; out.paired[k] = {};
    for (const [nm, main, kind] of [['cardMain', true, 'card'], ['cardAll', false, 'card'], ['top10Main', true, 'top'], ['top10', false, 'top']]) {
      const e = sim(recsBy[k], w0, main, kind); const d = e.rets.map((r, i) => r - base[nm].rets[i]);
      out.paired[k][nm] = { c: e.c, h1: e.h1, h2: e.h2, dd: e.dd, base: [base[nm].c, base[nm].h1, base[nm].h2, base[nm].dd], all: tt(d), h1t: tt(d.slice(0, s)), h2t: tt(d.slice(s)) }; } }
  // slot weight 15 / 25 / 35 (others unchanged; the blend divides by the total weight)
  for (const k of Object.keys(C)) { out.weights[k] = {};
    for (const mw of [15, 25, 35]) { const w = w0.slice(); w[MI] = w0[MI] * mw / 25; const a = sim(recsBy[k], w, true, 'card'), b = sim(recsBy[k], w, false, 'card');
      out.weights[k][mw] = { main: [a.c, a.h1, a.h2, a.dd], all: [b.c, b.h1, b.h2, b.dd] }; } }
  out.w0 = w0; return out;
};
