// Lab variant for weights2_prereg.md — method_lab.cjs --variant scripts/lab/weights2_test.js (≈ 1–2 min). Everything is computed in __post
// from the point-in-time component scores of the run; no score code is changed.
(function () {
  const origReal = window._btRealRun; window._btRealRun = function (X, b, l) { window.__B = b; return origReal(X, b, l); };
  window.__post = function (X) {
    const { recs, P, iso, tk, isNomuK, fwd, minN } = X, dates = recs.map(r => iso(r.day)), SPLIT = '2024-06-30';
    const W = (f, p, d, m) => [f * 5 / 7, 0, f * 2 / 7, p, d, m].map(x => x / 100), cur = [25, 0, 10, 25, 15, 25].map(x => x / 100);   // F T B PEG FV M
    const rankOf = a => { const ix = a.map((_, i) => i).sort((p, q) => a[p] - a[q]), r = new Float64Array(a.length); for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && a[ix[j + 1]] === a[ix[i]]) j++; for (let k = i; k <= j; k++) r[ix[k]] = (i + j) / 2; i = j + 1; } return r; };
    // per date and horizon: stocks with a return, their components, the return ranks
    const D = {}; for (const h of [3, 12]) D[h] = recs.map(rec => { const c = [], y = []; for (const r of rec.ranked) { const f = fwd(r.k, rec.j, h); if (f != null) { c.push(r.comps); y.push(f); } } return c.length >= minN ? { c, ry: rankOf(y) } : null; });
    const corr = (a, b) => { const n = a.length, m = (n - 1) / 2; let s = 0, x = 0, y = 0; for (let i = 0; i < n; i++) { const p = a[i] - m, q = b[i] - m; s += p * q; x += p * p; y += q * q; } return x > 0 && y > 0 ? s / Math.sqrt(x * y) : null; };
    const ic = (w, h) => D[h].map(d => d ? corr(rankOf(d.c.map(c => _btCombinedFast(c, w))), d.ry) : null);
    const mean = a => { const v = a.filter(x => x != null); return v.reduce((s, x) => s + x, 0) / v.length; };
    const halves = a => [mean(a.filter((x, i) => dates[i] < SPLIT)), mean(a.filter((x, i) => dates[i] >= SPLIT))];
    const nw = d => { const v = d.filter(x => x != null), n = v.length, m = v.reduce((s, x) => s + x, 0) / n, e = v.map(x => x - m); let g = e.reduce((s, x) => s + x * x, 0) / n; for (let l = 1; l <= 3; l++) { let c = 0; for (let i = l; i < n; i++) c += e[i] * e[i - l]; g += 2 * (1 - l / 4) * c / n; } return g > 0 ? m / Math.sqrt(g / n) : 0; };
    const sets = []; for (let f = 0; f <= 60; f += 5) for (let p = 0; p <= 60; p += 5) for (let d = 0; d <= 60; d += 5) { const m = 100 - f - p - d; if (m >= 0 && m <= 60) sets.push([f, p, d, m]); }
    const base3 = ic(cur, 3), base12 = ic(cur, 12), all = sets.map(s => ic(W(...s), 3));
    const plateau = keep => { const J = all.map((a, i) => [i, mean(a.map((x, t) => keep(t) ? x : null))]).sort((a, b) => b[1] - a[1]).slice(0, Math.max(1, Math.round(sets.length * 0.05)));
      const m = [0, 1, 2, 3].map(q => J.reduce((s, [i]) => s + sets[i][q], 0) / J.length); let r = m.map(x => Math.round(x / 5) * 5), diff = 100 - r.reduce((a, b) => a + b, 0);
      while (diff !== 0) { const sg = Math.sign(diff), k = m.map((x, q) => [q, sg * (x - r[q])]).sort((a, b) => b[1] - a[1])[0][0]; r[k] += 5 * sg; diff -= 5 * sg; } return { set: r, best: sets[J[0][0]], bestJ: J[0][1] }; };
    // out-of-block check
    const idx = base3.map((x, i) => x != null ? i : -1).filter(i => i >= 0), B = 5, blocks = [];
    for (let b = 0; b < B; b++) { const t = idx.slice(Math.floor(b * idx.length / B), Math.floor((b + 1) * idx.length / B)), lo = t[0], hi = t[t.length - 1], s = plateau(i => i < lo - 3 || i > hi + 3), me = ic(W(...s.set), 3), at = a => mean(a.map((x, i) => i >= lo && i <= hi ? x : null));
      blocks.push({ from: dates[lo], to: dates[hi], set: s.set, gain: at(me) - at(base3) }); }
    const reRank = w => recs.map(rec => { const r = rec.ranked.map(q => Object.assign({}, q, { c: _btCombinedFast(q.comps, w) })); r.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked: r }); });
    const card = w => { const X2 = Object.assign({}, X, { recs: reRank(w), curW: w, _real: true }), L = _btLabRun(X2), g = id => { const v = L.variants.find(x => x.id === id); return { c: v.cagr, h1: v.h1.cagr, h2: v.h2.cagr, dd: v.maxDD }; }, R = origReal(X2, window.__B, null).rules.hold65t200Main; return { main: g('hold65t200Main'), all: g('hold65t200'), real: { c: R.cagr, h1: R.h1, h2: R.h2, dd: R.maxDD } }; };
    const S = plateau(() => true), cand = { E: [25, 25, 25, 25], S: S.set }, out = { nSets: sets.length, n3: idx.length, plateau: S, blocks, base: { ic3: [mean(base3), ...halves(base3)], ic12: [mean(base12), ...halves(base12)], card: card(cur) }, cand: {} };
    for (const [k, s] of Object.entries(cand)) { const a = ic(W(...s), 3), b = ic(W(...s), 12), nb = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j && s[i] >= 5) { const q = s.slice(); q[i] -= 5; q[j] += 5; nb.push([q.join('/'), mean(ic(W(...q), 3))]); }
      out.cand[k] = { set: s, ic3: [mean(a), ...halves(a)], ic12: [mean(b), ...halves(b)], t: nw(a.map((x, i) => x != null && base3[i] != null ? x - base3[i] : null)), nbMin: Math.min(...nb.map(x => x[1])), nb, card: card(W(...s)) }; }
    out.top = all.map((a, i) => [sets[i].join('/'), mean(a)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
    out.rankOfToday = all.filter(a => mean(a) > mean(base3)).length;
    return out;
  };
})();
