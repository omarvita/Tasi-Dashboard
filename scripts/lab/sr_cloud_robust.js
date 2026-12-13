// Run AFTER sr_tools.js in the same call (adds Ichimoku variants, replaces __post with the cloud-filter robustness checks)
// Robustness of the "above the cloud" buy filter: other Ichimoku periods, no 26-day shift, cloud INSTEAD of the 200-day rule,
// and the same check as an exit rule. Factors added to the ones of variant.js; __post replaced.
(function () {
  const memo = new WeakMap();
  const SETS = { i7: [7, 22, 44, 22], i9: [9, 26, 52, 26], i12: [12, 30, 60, 30], i9now: [9, 26, 52, 0], i9x: [9, 26, 52, 13] };
  function calc(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    const S = _oppSeries(h); if (!S) return o; const c = S.c, n = S.n; if (n < 280) return o;
    const mm = (a, b) => { let mx = -Infinity, mn = Infinity; for (let j = a; j <= b; j++) { if (!(c[j] > 0)) return NaN; if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } return (mx + mn) / 2; };
    for (const [k, [t, kj, b, sh]] of Object.entries(SETS)) { const i = n - 1 - sh; const top = Math.max((mm(i - t + 1, i) + mm(i - kj + 1, i)) / 2, mm(i - b + 1, i)); if (Number.isFinite(top)) o[k] = c[n - 1] > top ? 1 : 0; }
    return o;
  }
  for (const k of Object.keys(SETS)) window.__extraFactors['c_' + k] = h => calc(h)[k];
  window.__post = function (X) {
    const w = X.curW, { P, pret, years, nComplete, costPerSide, isNomuK, tk } = X;
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const cov = new Map(X.recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const sim = (main, entry, exit) => {
      const R2 = X.recs.map(rec => { let ranked = rec.ranked.slice(); if (main) ranked = ranked.filter(r => !isNomuK(r.k)); return Object.assign({}, rec, { ranked }); });
      const pick = (rec, ww) => { const g = gateAt(rec); return _btHoldPickGate(rec.ranked, ww, 10, 25, 65, entry(g), exit ? exit(g) : null, 25); };
      const sr = _btSimulate(P, i => R2[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { rets: sr.rets, r: [st.cagr, hv.h1 && hv.h1.cagr, hv.h2 && hv.h2.cagr, st.maxDD, mean(sr.invs || [])] };
    };
    const tt = (a, b) => { const d = a.map((x, i) => x - b[i]).filter(Number.isFinite); const n = d.length, m = d.reduce((p, q) => p + q, 0) / n, sd = Math.sqrt(d.reduce((p, q) => p + (q - m) ** 2, 0) / (n - 1)); return +(m / sd * Math.sqrt(n)).toFixed(2); };
    const on = k => row => row.f && row.f['c_' + k] === 1;
    const out = {}; const base = { main: sim(true, g => g), all: sim(false, g => g) };
    out.base = { main: base.main.r, all: base.all.r };
    const add = (name, entry, exit) => { const m = sim(true, entry, exit), a = sim(false, entry, exit); out[name] = { main: m.r, all: a.r, tMain: tt(m.rets, base.main.rets), tAll: tt(a.rets, base.all.rets) }; };
    for (const k of ['i7', 'i9', 'i12', 'i9now', 'i9x']) add('filter+200 ' + k, g => row => (g ? g(row) : true) && on(k)(row));
    add('cloud instead of 200-day (i9)', g => row => on('i9')(row));
    add('no trend rule at all', g => null);
    add('filter + cloud exit (i9)', g => row => (g ? g(row) : true) && on('i9')(row), g => row => row.f && row.f.c_i9 === 0);
    // per calendar year: card Main with vs without the cloud filter
    const m9 = sim(true, g => row => (g ? g(row) : true) && on('i9')(row));
    const yr = {}; X.recs.forEach((rec, i) => { if (i >= base.main.rets.length) return; const y = X.iso(rec.day).slice(0, 4); (yr[y] = yr[y] || [1, 1]); yr[y][0] *= 1 + base.main.rets[i]; yr[y][1] *= 1 + m9.rets[i]; });
    out.years = Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, [+(v[0] - 1).toFixed(4), +(v[1] - 1).toFixed(4)]]));
    // today: Main top 25 — how many above the 200-day average, how many also above the cloud
    const last = X.recs[X.recs.length - 1]; const top = last.ranked.filter(r => !isNomuK(r.k)).slice(0, 25);
    out.lastDate = X.iso(last.day); out.lastTop25 = { above200: top.filter(r => r.f && r.f.above200 === 1).length, both: top.filter(r => r.f && r.f.above200 === 1 && r.f.c_i9 === 1).length, n: top.length };
    return out;
  };
})();
