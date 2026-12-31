// MISSED RISERS AND WRONG BUYS (owner 2026-12-31; definitions: misses_prereg.md). Read-only method_lab variant, changes no scoring:
//   node scripts/lab/method_lab.cjs --port 8941 --variant scripts/lab/misses.js --out <scratch>/m.json     then  node scripts/lab/misses_report.cjs <scratch>/m.json
// Dumps every month × stock: score, its parts, the facts known THEN (from the point-in-time clone) and the month-end total-return levels.
(function () {
  const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null, S4 = v => v == null ? null : +v.toPrecision(5);
  const sorted = rows => Array.isArray(rows) ? [...rows].sort((a, b) => String(b?.fiscal_date || '').localeCompare(String(a?.fiscal_date || ''))) : [];
  const memo = new WeakMap();
  const F = { ttmNI: 1, ttmRev: 1, niP: 1, rvP: 1, opT: 1, opP: 1, qNI: 1, qNIp: 1, qRev: 1, qRevp: 1, lastQ: 1, pe: 1, pb: 1, dy: 1, roe: 1, de: 1, cap: 1, shares: 1, spike: 1, oneOff: 1, r1: 1, r3: 1, r6: 1, r12: 1, t200: 1, vol: 1, hi52: 1, lo52: 1, n: 1, up: 1, fvm: 1, secpe: 1, eg: 1, stmt: 1, aNI: 1, eq: 1 };
  function facts(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    try {
      const raw = h.rawTwelveData || {}, q = sorted(raw.quarterly && raw.quarterly.is), a = sorted(raw.annual && raw.annual.is), b = sorted(raw.quarterly && raw.quarterly.bs)[0] || sorted(raw.annual && raw.annual.bs)[0];
      o.stmt = h._hasStmt ? 1 : 0; o.ttmNI = num(h.ttmNI); o.ttmRev = num(h.ttmRev);
      o.niP = _ttmSum(q.slice(4), 'net_income'); o.rvP = _ttmSum(q.slice(4), 'revenue'); o.opT = _ttmSum(q, 'operating_income'); o.opP = _ttmSum(q.slice(4), 'operating_income');
      if (q[0]) { o.qNI = _num(q[0].net_income); o.qRev = _num(q[0].revenue); o.lastQ = Date.parse(String(q[0].fiscal_date).slice(0, 10)) / 864e5; }
      if (q[4]) { o.qNIp = _num(q[4].net_income); o.qRevp = _num(q[4].revenue); }
      if (a[0]) o.aNI = _num(a[0].net_income);
      if (b) o.eq = _num(b.total_equity ?? b.total_shareholders_equity ?? b.shareholders_equity ?? b.stockholders_equity);
      for (const k of ['pe', 'pb', 'dy', 'roe', 'de', 'eg']) o[k] = num(h[k]);
      o.cap = num(h.mktCap); o.shares = num(h.sharesOutstanding); o.up = num(h.dcfUpside); o.fvm = h.dcfMethod === 'P/E Est.' ? 1 : 0; o.secpe = num(sectorMedianPE[h.sector]);
      const sp = _profitSpike(h); if (sp && num(sp.ratio) != null) o.spike = sp.ratio;
      const oo = _oneOffEarnings(h); o.oneOff = oo ? ({ equity: 1, revenue: 2, nonop: 3 })[oo.kind] || 4 : 0;
    } catch (e) { o.err = String(e); }
    try {
      const S = _oppSeries(h);
      if (S) { const { c, tr, n } = S, px = h.price > 0 ? h.price : c[n - 1], back = m => (n > m && tr[n - 1] > 0 && tr[n - 1 - m] > 0) ? tr[n - 1] / tr[n - 1 - m] - 1 : null;
        o.t200 = _trend200Of(c, px).pct; o.r1 = back(21); o.r3 = back(63); o.r6 = back(126); o.r12 = back(250); o.n = n;
        if (n > 125) { const r = []; for (let j = n - 120; j < n; j++) r.push(tr[j] / tr[j - 1] - 1); const m = r.reduce((x, y) => x + y, 0) / r.length; o.vol = Math.sqrt(r.reduce((x, y) => x + (y - m) ** 2, 0) / r.length * 252); }
        if (n > 200) { const w = c.slice(-250); o.hi52 = px / Math.max(...w) - 1; o.lo52 = px / Math.min(...w) - 1; } }
    } catch (e) {}
    return o;
  }
  window.__extraFactors = window.__extraFactors || {};
  for (const k of Object.keys(F)) window.__extraFactors['x_' + k] = h => facts(h)[k];
  window.__post = function (X, res) {
    const { recs, P, tk, isNomuK, iso, curveDays } = X, K = Object.keys(F), dates = recs.map(r => iso(r.day)); let s = recs.findIndex(r => iso(r.day) >= X.splitISO);
    // total-return level of every stock at every month-end + today: chain of the engine's own monthly returns
    const lv = {}; tk.forEach((t, k) => { const a = []; let v = null; for (let i = 0; i < P; i++) { const has = recs[i].rows.some(r => r.k === k); if (v == null && has) v = 1; a.push(v == null ? null : S4(v)); const p = X.pret(k, i); if (v != null && p != null) v *= 1 + p; } a.push(v == null ? null : S4(v)); lv[t] = a; });
    const rows = recs.map(rec => { const rk = new Map(rec.ranked.filter(r => !isNomuK(r.k)).map((r, q) => [r.k, q + 1]));
      return rec.rows.map(r => [r.k, r.s ? r.c : null, rk.get(r.k) || null, r.f.above200, r.f.aboveCloud, S4(r.px), r.comps.map(v => v == null ? null : Math.round(v)), K.map(k => S4(r.f['x_' + k]))]); });
    const D = new Map(allData.map(d => [d.ticker, d]));
    // the card month by month (Main and All), alone, with the cloud, and with the Q1 entry filter (misses_tests_prereg.md)
    const card = {}, days = curveDays.length > P ? curveDays : curveDays.concat([curveDays[curveDays.length - 1]]), cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const qd = (r, x) => { const a = r.f.x_qNI, b = r.f.x_qNIp; return a != null && b != null && a < b - x * Math.abs(b); };
    const G = { card: null, cloud: r => _btAboveCloud(r), q0: r => !qd(r, 0), q10: r => !qd(r, .1), q25: r => !qd(r, .25), cloudq0: r => _btAboveCloud(r) && !qd(r, 0) };
    for (const [n, f] of Object.entries(G)) for (const M of [1, 0]) {
      const RR = recs.map(rec => M ? Object.assign({}, rec, { ranked: rec.ranked.filter(r => !isNomuK(r.k)) }) : rec), gate = rec => (cov.get(rec.j) || 0) >= 0.5 ? (f ? r => _btAbove200(r) && f(r) : _btAbove200) : null;
      const pick = (rec, w) => _btHoldPickGate(rec.ranked, w, 10, 25, 65, gate(rec), null, 25), sr = _btSimulate(P, i => RR[i], X.pret, pick, 1, X.costPerSide), st = _btSeriesStats(sr.rets, X.years, X.nComplete), hv = _btHalfStats(sr.rets, days, s);
      let w = new Map(); const held = RR.map(rec => { w = pick(rec, w); return [...w.keys()].map(k => tk[k]); });
      card[n + (M ? 'Main' : 'All')] = { c: st.cagr, h1: hv.h1 && hv.h1.cagr, h2: hv.h2 && hv.h2.cagr, dd: st.maxDD, rets: sr.rets.map(S4), held };
    }
    return { real: res.real, card, d1: window.__D1info || null, dates, end: iso(curveDays[curveDays.length - 1]), split: s, K, tk, nomu: tk.map((t, k) => isNomuK(k) ? 1 : 0), sec: tk.map(t => D.get(t)?.sector), name: tk.map(t => D.get(t)?.name), lv, rows, fixes: res.dataFixes };
  };
})();
