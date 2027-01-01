// Follow-up S of sectors_prereg.md: the strength of the whole sector as a filter for new buys (S1, S3) or inside the momentum part (S2). Needs window.__grp of sectors.js (run with --variant sectors.js,sectors_s.js).
(function () {
  const origReal = window._btRealRun; let BB = null; window._btRealRun = function (X, b, l) { BB = b; return origReal(X, b, l); };
  window.__post = function (X) {
    const { recs, tk, isNomuK, fwd } = X, D = new Map(allData.map(d => [d.ticker, d])), G = tk.map(t => D.get(t) ? window.__grp(Object.assign({}, D.get(t), { isNomu: false, ticker: t })) : null), mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, W = X.curW;
    const sig = { ret6: r => r.g.ret6, mom: r => r.f.mom12_1, above: r => r.f.above200 }, RK = {};
    for (const s in sig) RK[s] = recs.map(rec => { const m = {}; for (const r of rec.ranked) { if (isNomuK(r.k) || !G[r.k]) continue; const v = sig[s](r); if (Number.isFinite(v)) (m[G[r.k]] = m[G[r.k]] || []).push(v); } const L = Object.entries(m).map(([g, v]) => [g, mean(v)]).sort((a, b) => b[1] - a[1]); return new Map(L.map(([g], i) => [g, { pos: i + 1, pct: L.length > 1 ? 100 * (1 - i / (L.length - 1)) : 50 }])); });
    const gate = (s, n) => recs.map((rec, i) => Object.assign({}, rec, { ranked: rec.ranked.map(r => { const q = RK[s][i].get(G[r.k]); return q && q.pos <= n ? r : Object.assign({}, r, { f: Object.assign({}, r.f, { above200: 0 }) }); }) }));
    const part = w => recs.map((rec, i) => { const r = rec.ranked.map(q => { const g = RK.ret6[i].get(G[q.k]), c = q.comps.slice(); if (g && c[5] != null) c[5] = (1 - w) * c[5] + w * g.pct; return Object.assign({}, q, { comps: c, c: _btCombinedFast(c, W) }); }); r.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked: r }); });
    const rk = a => { const ix = a.map((_, i) => i).sort((x, y) => a[x] - a[y]), r = []; for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && a[ix[j + 1]] === a[ix[i]]) j++; for (let k = i; k <= j; k++) r[ix[k]] = (i + j) / 2; i = j + 1; } return r; };
    const rho = (x, y) => { const a = rk(x), b = rk(y), m = (x.length - 1) / 2; let s = 0, u = 0, v = 0; a.forEach((q, i) => { s += (q - m) * (b[i] - m); u += (q - m) ** 2; v += (b[i] - m) ** 2; }); return s / Math.sqrt(u * v); };
    const S = recs.findIndex(r => X.iso(r.day) >= X.splitISO), ic = (R, h) => { const a = R.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const f = fwd(r.k, rec.j, h); if (f != null) { x.push(r.c); y.push(f); } } return x.length > 30 ? rho(x, y) : null; }), m = v => mean(v.filter(z => z != null)); return [m(a), m(a.slice(0, S)), m(a.slice(S))]; };
    const card = (R, wIC) => { const X2 = Object.assign({}, X, { recs: R, _real: true }), L = _btLabRun(X2), g = id => { const v = L.variants.find(x => x.id === id); return { c: v.cagr, h1: v.h1.cagr, h2: v.h2.cagr, dd: v.maxDD, inv: v.invested, curve: v.curve }; }, q = origReal(X2, BB, null).rules.hold65t200Main; return { main: g('hold65t200Main'), all: g('hold65t200'), real: { c: q.cagr, h1: q.h1, h2: q.h2, dd: q.maxDD }, ic: wIC ? [ic(R, 3), ic(R, 12)] : null }; };
    const out = { today: card(recs, true) };
    for (const n of [5, 7, 9]) out['S1 top ' + n] = card(gate('ret6', n)); out['S3 12-1 momentum top 7'] = card(gate('mom', 7)); out['S3 above 200-day top 7'] = card(gate('above', 7));
    for (const w of [0.25, 0.5, 0.75]) out['S2 group share ' + w] = card(part(w), true);
    const last = recs.length - 1; return { out, now: [...RK.ret6[last]].map(([g, q]) => [g, q.pos, mean(recs[last].ranked.filter(r => !isNomuK(r.k) && G[r.k] === g).map(r => r.g.ret6).filter(Number.isFinite))]) };
  };
})();
