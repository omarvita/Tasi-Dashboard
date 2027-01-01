// SECTOR STUDY (owner 2027-01-01; groups, methods and marks: sectors_prereg.md). Read-only method_lab variant, changes no scoring:
//   node scripts/lab/method_lab.cjs --port 8951 --variant scripts/lab/sectors.js --out <scratch>/sec.json     then  node scripts/lab/sectors_report.cjs <scratch>/sec.json [b4.json d.json]
(function () {
  const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null, S4 = v => v == null ? null : +v.toPrecision(5);
  const BANKS = new Set([1010, 1020, 1030, 1050, 1060, 1080, 1120, 1140, 1150, 1180].map(x => x + '.SR'));
  const FOOD = new Set([2050, 2270, 2280, 2281, 2282, 2283, 2284, 2285, 2286, 2287, 2288, 4061, 4080, 4160, 4162, 6001, 6010, 6020, 6040, 6050, 6060, 6070, 6090].map(x => x + '.SR'));   // food, farming, water
  const COMM = new Set(['Petrochemicals', 'Chemicals', 'Materials', 'Energy']), INFRA = new Set(['Utilities', 'Telecom', 'Transportation']);
  window.__grp = d => d.isNomu ? null : BANKS.has(d.ticker) ? 'Banks' : (d.sector === 'Banking' || d.sector === 'Financial Services') ? 'Financing' : d.sector === 'Consumer' ? (FOOD.has(d.ticker) ? 'Food' : 'Retail & services')
    : COMM.has(d.sector) ? 'Commodities' : INFRA.has(d.sector) ? 'Infrastructure' : d.sector === 'Building Materials' ? 'Cement' : d.sector;
  // extra measures of the point-in-time clone (the others are in r.g / r.f already)
  const bsOf = h => { const raw = h.rawTwelveData; return raw ? _newestBS(raw.annual, raw.quarterly, r => _num(r && r.total_assets) > 0) : null; };
  const X1 = {
    roe: h => h.negEquity ? -1 : num(h.roe), dy: h => num(h.dy), rg: h => num(h.rg), eg: h => num(h.eg), npm: h => num(h.npm),
    normEy: h => { const n = _normalizedEarnings(h); return n && h.mktCap > 0 ? n.ni / h.mktCap : null; },
    eqA: h => { const b = bsOf(h), e = b && _num(b.total_equity); return b && e != null ? e / _num(b.total_assets) : null; },
    lowDebt: h => { const b = bsOf(h); return b ? -((_num(b.short_term_debt) || 0) + (_num(b.long_term_debt) || 0)) / _num(b.total_assets) : null; },
    qUp: h => { const q = ((h.rawTwelveData && h.rawTwelveData.quarterly && h.rawTwelveData.quarterly.is) || []).filter(r => _rowTime(r) != null).slice().sort((a, b) => _rowTime(b) - _rowTime(a)), j = q.length ? _sameQtrLastYearIdx(q, 0) : -1, a = j > 0 ? _num(q[0].net_income) : null, b = j > 0 ? _num(q[j].net_income) : null; return a != null && b != null && h.mktCap > 0 ? (a - b) / h.mktCap : null; },
  };
  window.__extraFactors = window.__extraFactors || {}; for (const k in X1) window.__extraFactors['s_' + k] = X1[k];
  const M = ['ey', 'bp', 'sp', 'evy', 'ebitdaEv', 'ocfp', 'shy', 'npy', 'dy', 'normEy', 'roe', 'roc', 'rg', 'eg', 'npm', 'eqA', 'lowDebt', 'lowVol', 'ret6', 'mom12_1', 'piotroski', 'valPctile', 'fvUpside', 'qUp', 'fundamental', 'buffett', 'peg'];
  const val = (r, k) => k === 'lowVol' ? (r.g.vol == null ? null : -r.g.vol) : (k in X1) ? num(r.f['s_' + k]) : (k in r.g) ? num(r.g[k]) : num(r.f[k]);
  const PRO = { Banks: ['bp', 'roe'], Financing: ['bp', 'roe', 'ey'], Insurance: ['bp', 'roe', 'eqA'], REITs: ['dy', 'bp', 'lowDebt'], 'Real Estate': ['bp', 'lowDebt', 'ey'], Cement: ['ebitdaEv', 'dy', 'normEy'], Commodities: ['normEy', 'bp', 'lowDebt'],
    Industrial: ['evy', 'roc'], Food: ['ey', 'ocfp', 'roe'], 'Retail & services': ['ey', 'ocfp', 'roc'], Healthcare: ['ey', 'roe', 'rg'], Technology: ['ocfp', 'roe', 'rg'], Infrastructure: ['ebitdaEv', 'dy', 'lowDebt'] };
  const origReal = window._btRealRun; window._btRealRun = function (X, b, l) { window.__B = b; return origReal(X, b, l); };
  window.__post = function (X) {
    const { recs, tk, isNomuK, iso, fwd } = X, D = new Map(allData.map(d => [d.ticker, d])), G = tk.map((t, k) => isNomuK(k) || !D.get(t) ? null : window.__grp(D.get(t)));
    const pct = a => _btPctRanks(a), P75 = [], rows = recs.map((rec, i) => {
      const R = rec.ranked.filter(r => G[r.k]), by = {}; R.forEach(r => (by[G[r.k]] = by[G[r.k]] || []).push(r)); const pro = new Map();
      for (const g in by) { const L = by[g], p = PRO[g].map(m => pct(L.map(r => val(r, m)))), s = L.map((r, q) => { const v = p.map(a => a[q]).filter(x => x != null); return v.length * 2 >= p.length && v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }), z = pct(s); L.forEach((r, q) => pro.set(r.k, z[q])); }
      P75[i] = new Map(R.map(r => { const p = pro.get(r.k), m = r.comps[5]; return [r.k, p == null ? null : m == null ? p * 100 : 75 * p + 0.25 * m]; }));
      return R.map(r => [r.k, r.c, r.comps.map(v => v == null ? null : Math.round(v)), r.f.above200, S4(pro.get(r.k)), S4(P75[i].get(r.k)), S4(fwd(r.k, rec.j, 1)), S4(fwd(r.k, rec.j, 3)), S4(fwd(r.k, rec.j, 12)), M.map(m => S4(val(r, m)))]); });
    // the Combined scores of each group handed out again in P75's order; a stock without a method reading keeps its own
    const swap = on => recs.map((rec, i) => { const c = new Map(rec.ranked.map(r => [r.k, r.c])); const by = {}; rec.ranked.forEach(r => { const g = G[r.k]; if (g && P75[i].get(r.k) != null && (!on || on === g)) (by[g] = by[g] || []).push(r.k); });
      for (const g in by) { const ks = by[g], v = ks.map(k => c.get(k)).sort((a, b) => b - a), o = ks.slice().sort((a, b) => P75[i].get(b) - P75[i].get(a) || c.get(b) - c.get(a)); const n = new Map(o.map((k, q) => [k, v[q]])); n.forEach((x, k) => c.set(k, x)); }
      const r = rec.ranked.map(q => Object.assign({}, q, { c: c.get(q.k) })); r.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked: r }); });
    const card = R => { const X2 = Object.assign({}, X, { recs: R, _real: true }), L = _btLabRun(X2), g = id => { const v = L.variants.find(x => x.id === id); return { c: v.cagr, h1: v.h1.cagr, h2: v.h2.cagr, dd: v.maxDD, curve: v.curve }; }, q = origReal(X2, window.__B, null).rules.hold65t200Main; return { main: g('hold65t200Main'), all: g('hold65t200'), real: { c: q.cagr, h1: q.h1, h2: q.h2, dd: q.maxDD } }; };
    return { M, PRO, dates: recs.map(r => iso(r.day)), split: recs.findIndex(r => iso(r.day) >= X.splitISO), tk, G, rows, cards: { today: card(recs), P75: card(swap(null)) } };
  };
})();
