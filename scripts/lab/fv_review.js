// Run: node scripts/lab/method_lab.cjs --port 8873 --variant scripts/lab/fv_review.js --out <scratch>/fv.json  (fair-value review 2026-12-07; post = per-alternative results + today's method values)
// FAIR-VALUE REVIEW lab variant (owner 2026-12-07: "review the fair value calculations for any improvements").
// 1) Re-installs buildDCF with a capture block (before `if (noHtml) return '';`) that stores, on the stock object,
//    every method's value per share plus alternative DCF / EV values computed with the SAME wacc, net debt, shares.
//    Nothing in the computation itself is changed — the stored primary upside must equal d.dcfUpside.
// 2) Extra factors = alternative composite upsides; __post re-scores the Fair-value slot with each alternative.
(function () {
  const src = buildDCF.toString();
  const anchor = "  if (noHtml) return '';";
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error('fv variant: anchor not found');
  const cap = `
  try {
    const _q = d.rawTwelveData?.quarterly || null;
    const _ttmF = _ttmSum(_q?.cf, 'free_cash_flow');
    const _acf = (annualData?.cf || []).map(r => parseFloat(r.free_cash_flow)).filter(v => !isNaN(v));
    const _avg3 = _acf.length >= 3 ? (_acf[0] + _acf[1] + _acf[2]) / 3 : null;
    const _avgAll = _acf.length >= 3 ? _acf.reduce((a, b) => a + b, 0) / _acf.length : null;
    const _dcfW = (base, gr) => { if (dcfNA || baseFCF === null || !(base > 0) || !shareCount) return null;
      const pj = _dcfProject(base, _FADE.map(f => gr * f), wacc, termGrowth); const eq = pj.ev - netDebt; return eq > 0 ? eq / shareCount : 0; };
    const _cyc = _CYCLICAL.has(d.sector);
    const _ttmE = _ttmSum(_q?.is, 'ebitda');
    const _evW = eb => { if (!(eb > 0) || !sectorEVEBITDA || !shareCount) return null; const v = Math.max((eb * sectorEVEBITDA - netDebt) / shareCount, 0);
      if (d.npm != null && d.npm < 0.04) return null; if (d.price && v > d.price * 4) return null; return v; };
    d._fvm = { price: d.price, type: _sectorType, W: _W.slice(), bank: isBanking, reit: !!isReitDCF, fin: _finCo, sector: d.sector,
      m: { dcf: intrinsicPS, pe: peFairValue, ev: evFairValue, pb: pbFairValue, ddm: (isBanking || isReitDCF) ? ddmPS : null },
      up: primaryUpside, method: primaryMethod, src: fcfSource,
      alt: {
        dcfTTM: _cyc ? intrinsicPS : _dcfW(_ttmF > 0 ? _ttmF : baseFCF, growthRate),
        dcfAvg3: _cyc ? intrinsicPS : _dcfW(_avg3 > 0 ? _avg3 : baseFCF, growthRate),
        dcfCycX: (d.sector === 'Transportation' || d.sector === 'Industrial') ? _dcfW(_avgAll > 0 ? _avgAll : baseFCF, growthRate) : intrinsicPS,
        dcfHalfG: _dcfW(baseFCF, growthRate * 0.5),
        dcfNoG: _dcfW(baseFCF, termGrowth),
        evTTM: _ttmE > 0 ? _evW(_ttmE) : evFairValue,
        pbIns: (d.sector === 'Insurance') ? (() => { if (!(bookValuePS > 0) || d.roe == null || !(ke > 0)) return null; const g = Math.min(termGrowth, ke - 0.005);
          const j = (d.roe - g) / Math.max(ke - g, 0.02); return j > 0 ? bookValuePS * Math.min(j, 3.5) : null; })() : pbFairValue,
      } };
  } catch (e) { d._fvm = { err: String(e && e.message || e) }; }
`;
  const patched = src.slice(0, at) + cap + src.slice(at);
  window.buildDCF = (0, eval)('(' + patched + ')');

  const NAMES = ['dcf', 'pe', 'ev', 'pb', 'ddm'];
  // opt: { geo, med, clip, w: [5 weights] override, sub: {dcf: altKey,...}, only: 'dcf'|…, equal }
  window.__fvCompose = function (h, opt) {
    const F = h && h._fvm; if (!F || F.err || !(F.price > 0)) return null;
    opt = opt || {};
    const W = opt.w ? opt.w(F) : F.W;
    const ms = [];
    NAMES.forEach((k, i) => {
      let fv = (opt.sub && opt.sub[k]) ? F.alt[opt.sub[k]] : F.m[k];
      let w = opt.equal ? (W[i] > 0 ? 1 : 0) : W[i];
      if (opt.only) w = (k === opt.only) ? 1 : 0;
      if (fv != null && (fv > 0 || (opt.zero && fv === 0 && (k === 'dcf' || k === 'ev'))) && w > 0) { if (opt.clip) fv = Math.min(Math.max(fv, F.price * 0.25), F.price * 4); ms.push({ fv, w }); }
    });
    if (!ms.length) return null;
    const tw = ms.reduce((s, m) => s + m.w, 0);
    let fv;
    if (opt.geo) fv = Math.exp(ms.reduce((s, m) => s + Math.log(m.fv) * m.w / tw, 0));
    else if (opt.med) { ms.sort((a, b) => a.fv - b.fv); let c = 0; fv = ms[ms.length - 1].fv; for (const m of ms) { c += m.w / tw; if (c >= 0.5 - 1e-12) { fv = m.fv; break; } } }
    else fv = ms.reduce((s, m) => s + m.fv * (m.w / tw), 0);
    return fv / F.price - 1;
  };
  const C = window.__fvCompose;
  window.__FV_ALTS = {
    base: h => C(h),
    geo: h => C(h, { geo: true }),
    median: h => C(h, { med: true }),
    clip4: h => C(h, { clip: true }),
    geoClip: h => C(h, { geo: true, clip: true }),
    equalW: h => C(h, { equal: true }),
    noBankDCF: h => C(h, { w: F => F.type === 'bank' ? [0].concat(F.W.slice(1)) : F.W }),
    noPE: h => C(h, { w: F => [F.W[0], 0, F.W[2], F.W[3], F.W[4]] }),
    dcfTTM: h => C(h, { sub: { dcf: 'dcfTTM' } }),
    dcfAvg3: h => C(h, { sub: { dcf: 'dcfAvg3' } }),
    dcfCycX: h => C(h, { sub: { dcf: 'dcfCycX' } }),
    dcfHalfG: h => C(h, { sub: { dcf: 'dcfHalfG' } }),
    dcfNoG: h => C(h, { sub: { dcf: 'dcfNoG' } }),
    evTTM: h => C(h, { sub: { ev: 'evTTM' } }),
    insPB: h => C(h, { sub: { pb: 'pbIns' } }),
    zeroIn: h => C(h, { zero: true }),
    reitDDM: h => C(h, { w: F => F.reit ? [0.15, 0.10, 0, 0, 0.75] : F.W }),
    insPB_zero: h => C(h, { sub: { pb: 'pbIns' }, zero: true }),
    insPB_reit: h => C(h, { sub: { pb: 'pbIns' }, w: F => F.reit ? [0.15, 0.10, 0, 0, 0.75] : F.W }),
    all3: h => C(h, { sub: { pb: 'pbIns' }, zero: true, w: F => F.reit ? [0.15, 0.10, 0, 0, 0.75] : F.W }),
    insPB_evTTM: h => C(h, { sub: { pb: 'pbIns', ev: 'evTTM' } }),
    only_dcf: h => C(h, { only: 'dcf' }), only_pe: h => C(h, { only: 'pe' }), only_ev: h => C(h, { only: 'ev' }),
    only_pb: h => C(h, { only: 'pb' }), only_ddm: h => C(h, { only: 'ddm' }),
  };
  window.__extraFactors = {};
  for (const [k, fn] of Object.entries(window.__FV_ALTS)) window.__extraFactors['fv_' + k] = fn;

  window.__post = function (X, res) {
    const FI = WEIGHT_KEYS.indexOf('dcf'), w = X.curW;
    const pick = ev => { const o = {}; for (const s of ['top10', 'hold65t200', 'hold65t200Main', 'top10t200Main', 'top10M']) o[s] = ev[s] && { c: ev[s].c, h1: ev[s].h1, h2: ev[s].h2, dd: ev[s].dd };
      for (const hh of ['ic3', 'ic12']) o[hh] = { all: ev[hh].all && ev[hh].all.m, h1: ev[hh].h1 && ev[hh].h1.m, h2: ev[hh].h2 && ev[hh].h2.m }; return o; };
    const out = { actual: pick(window.__evalW(X, w)), cands: {} };
    // reproduction: base alternative must give exactly the engine's fair-value component
    let same = 0, diff = 0; const ex = [];
    for (const rec of X.recs) for (const r of rec.ranked) { const a = r.f && r.f.fv_base; const sc = a == null ? null : dcfUpsideToScore(a);
      if (sc === r.comps[FI]) same++; else { diff++; if (ex.length < 6) ex.push([X.tk[r.k], X.iso(rec.day), r.comps[FI], sc]); } }
    out.repro = { same, diff, ex };
    for (const k of Object.keys(window.__FV_ALTS)) {
      const recs = X.recs.map(rec => Object.assign({}, rec, { ranked: rec.ranked.map(r => { const a = r.f && r.f['fv_' + k]; const comps = r.comps.slice();
        comps[FI] = a == null ? null : dcfUpsideToScore(a); return Object.assign({}, r, { comps }); }) }));
      out.cands[k] = pick(window.__evalW(Object.assign({}, X, { recs }), w));
    }
    // component IC by group (banks/insurers vs the rest), per half
    let s = Math.floor(X.recs.length / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const grpIC = (key, inG, h) => X.recs.map(rec => { const x = [], y = []; for (const r of rec.ranked) { if (!inG(r)) continue; const v = r.f && r.f[key]; const f = X.fwd(r.k, rec.j, h); if (v != null && f != null) { x.push(v); y.push(f); } } return x.length >= 8 ? _spearman(x, y) : null; });
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const isBankRow = r => !!(r.f && r.f.__bank);
    out.groups = {};
    for (const key of ['fv_base', 'fv_only_dcf', 'fv_only_pe', 'fv_only_pb', 'fv_only_ddm', 'fv_noBankDCF', 'fv_geo']) {
      out.groups[key] = {};
      for (const [gn, g] of [['bankIns', isBankRow], ['other', r => !isBankRow(r)]]) for (const h of [3, 12]) { const ser = grpIC(key, g, h); out.groups[key][gn + h] = [mean(ser.slice(0, s)), mean(ser.slice(s))]; }
    }
    // live: today's method values (fair value ÷ price) for every scored stock
    const live = []; for (const d of allData) { if (!d || d._delisted || !(d.price > 0) || !d.rawTwelveData) continue; try { buildDCF(d, { noFetch: true, noHtml: true }); } catch (e) {} const F = d._fvm; if (!F || F.err) continue;
      live.push({ tk: d.ticker, type: F.type, sector: F.sector, up: F.up, dcfUp: d.dcfUpside, method: F.method, src: F.src, r: Object.fromEntries(Object.entries(F.m).map(([k, v]) => [k, v > 0 ? +(v / F.price).toFixed(3) : (v === 0 ? 0 : null)])),
        alt: Object.fromEntries(Object.entries(F.alt).map(([k, v]) => [k, v > 0 ? +(v / F.price).toFixed(3) : (v === 0 ? 0 : null)])), W: F.W, alts: Object.fromEntries(Object.entries(window.__FV_ALTS).map(([k, fn]) => [k, fn(d)])) }); }
    out.live = live; out.split = X.splitISO; out.nDates = X.recs.length;
    return out;
  };
  // tag bank/insurer rows for the group IC (factor function runs per clone)
  window.__extraFactors.__bank = h => (h && (h.sector === 'Banking' || h.sector === 'Insurance')) ? 1 : null;
})();
