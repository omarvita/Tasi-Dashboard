// Lab variant for scripts/lab/earnings_quality_prereg.md. The page has all three fixes ON; window.__EQ (set by a one-line file
// passed before this one) names the ones to keep: { f1, f2, f3, x } (x = the non-operating threshold). __post stores the
// monthly returns of card Main / card All so the report can do paired t-tests. Run by earnings_quality_run.sh.
(function () {
  const E = window.__EQ || { f1: 1, f2: 1, f3: 1 };
  if (typeof _oneOffEarnings === 'function') {   // absent on the old page (pure baseline run)
    if (!E.f1) window._ttmCommonNI = function (last4, qBS) {   // production before the fix: only when NO quarter has Yahoo's figure
      if (last4.some(q => _num(q?.net_income_common) != null)) return null;
      const by = new Map((Array.isArray(qBS) ? qBS : []).map(r => [String(r?.fiscal_date || '').slice(0, 7), _num(r?.ordinary_shares_number)]));
      let sc = 0; for (const q of last4) { const e = _num(q.eps), n = _num(q.net_income), sh = by.get(String(q.fiscal_date || '').slice(0, 7));
        if (e == null || n == null || !(sh > 0)) return null; const c = e * sh; if (!(n - c > 0.02 * Math.abs(n))) return null; sc += c; } return sc; };
    if (!E.f2) window._oneOffEarnings = () => null;
    if (!E.f3) window._isCyclical = d => !!d && _CYCLICAL_SCORE.has(d.sector);
    if (E.x) _NONOP_MAX = E.x;
    for (const d of allData) if (d.rawTwelveData) { _stmtMetricsMemo.delete(d.rawTwelveData); _oneOffMemo.delete(d.rawTwelveData); }
    // which stock-months the gate touches
    const orig = window._btFairValue, seen = window.__flag = {};
    window._btFairValue = function (h) { const v = _oneOffEarnings(h); if (v && h._bt) (seen[h.ticker + '|' + v.kind] = seen[h.ticker + '|' + v.kind] || new Set()).add(h._bt.asOf); return orig(h); };
  }
  window.__post = function (X) {
    const { recs, P, pret, costPerSide, isNomuK, tk } = X, w = X.curW;
    const R = recs.map(rec => { const r = rec.ranked.map(q => Object.assign({}, q, { c: _btCombinedFast(q.comps, w) })); r.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])); return Object.assign({}, rec, { ranked: r }); });
    const gate = rec => { const n = rec.ranked.length; return n && rec.ranked.filter(x => x.f && x.f.above200 != null).length / n >= 0.5 ? _btAbove200 : null; };
    const gates = R.map(gate);
    const run = main => _btSimulate(P, i => main ? Object.assign({}, R[i], { ranked: R[i].ranked.filter(r => !isNomuK(r.k)) }) : R[i], pret, (rec, ww) => _btHoldPickGate(rec.ranked, ww, 10, 25, 65, gates[R.findIndex(q => q.j === rec.j)], null, 25), 1, costPerSide).rets;
    return { main: run(true), all: run(false), dates: recs.map(r => X.iso(r.day)), flags: Object.fromEntries(Object.entries(window.__flag || {}).map(([k, v]) => [k, v.size])) };
  };
})();
