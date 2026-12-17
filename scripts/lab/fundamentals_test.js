// ONE "FUNDAMENTALS" SCORE — lab test of the candidates pre-registered in scripts/lab/fundamentals_prereg.md (written before any
// run; never edited). A method_lab variant — the production engine is untouched; the baseline (today's score + card) is the
// engine's own result in the SAME run:
//   NODE_PATH=$(npm root -g) node scripts/lab/method_lab.cjs --port 8990 --variant scripts/lab/fundamentals_test.js --out <scratch>/funds.json
//   node scripts/lab/fundamentals_report.cjs <scratch>/funds.json scripts/lab/fundamentals_results.md
// What it does:
//  1. _btScoreDate calls window.__fundsAlt(clones) right after the engine scored the date's clones (the date's sector medians
//     still installed — exactly where the engine computes the components). For every clone: scoreFundamental / scoreBuffett once
//     (must equal the engine's h.fundamental / h.buffett — counted), then the page's scoreFundamentals(h, mode, {f}) for R1, R2,
//     E and the ×0.6 / ×1.4 perturbations of R1 and R2 → h.__fs[id] (null when the engine's Fundamental is null).
//  2. Those values are extra factors, so the engine's look-ahead self-check re-derives every candidate score from data cut at the
//     audit dates (0 differences required, like every other factor).
//  3. __post: each candidate = Fundamental component replaced by the candidate score, Buffett component null, and the weight
//     object of the pre-registered migration (Buffett's weight added to Fundamental: 25/0/10/25/15/25 → 35/0/0/25/15/25, then
//     normalised like normalizeScoreWeights). Re-rank every month-end (Combined desc, ticker), run the Strategy card (card All =
//     hold65t200, card Main = hold65t200Main: _btHoldPickGate(ranked, w, 10, 25, 65, 200-day gate, null, 25), Main = ranked within
//     the Main Market) and the Combined rank ICs at 3 / 12 months per half (split 2024-06-30). Rule B and the decision order
//     R1 → R2 → E exactly as pre-registered.
// E PARITY (pre-registered self-check: E must reproduce today's Combined on every stock-month): checked FIRST on every row of every
// month-end with the engine's own blend arithmetic (_btCombinedFast = _combinedWith) and with the tie-exact blend below; R1 / R2
// are evaluated only after it.
(function () {
  // ── 1. _btScoreDate hook ──
  {
    let src = _btScoreDate.toString();
    const a = '      if (!(opts && opts.dcf === false)) _btFairValue(h);\n    }\n  } finally {';
    if (src.split(a).length !== 2) throw new Error('fundamentals variant: _btScoreDate anchor not unique');
    src = src.replace(a, '      if (!(opts && opts.dcf === false)) _btFairValue(h);\n    }\n    if (typeof window.__fundsAlt === \'function\') window.__fundsAlt(out);\n  } finally {');
    window._btScoreDate = (0, eval)('(' + src + ')');
  }
  if (typeof scoreFundamentals !== 'function') throw new Error('fundamentals variant: the page has no scoreFundamentals');
  const CAND = { R1: ['R1', 1], R1x06: ['R1', 0.6], R1x14: ['R1', 1.4], R2: ['R2', 1], R2x06: ['R2', 0.6], R2x14: ['R2', 1.4], E: ['E', 1] };
  window.__FUNDS_CAND = CAND;
  const repro = window.__fundsRepro = { same: 0, diff: 0, ex: [] };
  window.__fundsAlt = function (clones) {
    for (const h of clones) {
      const fR = scoreFundamental(h), bR = scoreBuffett(h);
      const okF = h.fundamental == null || fR.score === h.fundamental, okB = h.buffett == null || bR.buffett === h.buffett;
      if (okF && okB) repro.same++; else { repro.diff++; if (repro.ex.length < 6) repro.ex.push([h.ticker, h.fundamental, fR.score, h.buffett, bR.buffett]); }
      h.__fs = {};
      for (const [id, [m, f]] of Object.entries(CAND)) h.__fs[id] = h.fundamental == null ? null : scoreFundamentals(h, m, { fRes: fR, bRes: bR, f }).score;
    }
  };
  // ── 2. extra factors (engine factor ICs + the look-ahead audit re-derives each value from cut data) ──
  window.__extraFactors = window.__extraFactors || {};
  for (const id of Object.keys(CAND)) window.__extraFactors['FS_' + id] = h => (h && h.__fs ? h.__fs[id] : null);

  // Blend with the tie decided as exact arithmetic does (round half up of the exact weighted mean): the float sum of
  // inexact products (weights 0.35, 0.1, 0.15 …; E unrounded) can land 1e-14 below an exact .5. Non-ties sit ≥ 0.01 away
  // from a boundary (integer components, weights in 1 % steps; E in 1/35 steps), so the 1e-9 tolerance only decides exact ties.
  const blend = (c, w) => { let s = 0, tw = 0; for (let i = 0; i < w.length; i++) { const v = c[i]; if (w[i] > 0 && v != null) { s += v * w[i]; tw += w[i]; } } return tw > 0 ? Math.round(s / tw + 1e-9) : 50; };
  window.__fundsBlend = blend;

  // ── 3. evaluation ──
  window.__post = function (X, res) {
    const { recs, P, pret, isNomuK, iso, costPerSide, years, nComplete, tk } = X;
    const curW = X.curW, iF = WEIGHT_KEYS.indexOf('fundamental'), iB = WEIGHT_KEYS.indexOf('buffett');
    // the pre-registered weights migration: Buffett's weight added to Fundamental, normalised like normalizeScoreWeights
    const W1 = Object.assign({}, _DEFAULT_SCORE_WEIGHTS); W1.fundamental += W1.buffett; W1.buffett = 0;
    const tot1 = WEIGHT_KEYS.reduce((s, k) => s + (W1[k] || 0), 0), w1 = WEIGHT_KEYS.map(k => (W1[k] || 0) / tot1);
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = recs.findIndex(r => iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const r4 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(4);
    const r6 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(6);
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const tStat = a => { a = a.filter(v => v != null && Number.isFinite(v)); const n = a.length; if (n < 3) return null; const m = mean(a), sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1)); return sd > 0 ? m / sd * Math.sqrt(n) : null; };
    const t200Cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((t200Cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const card = (rec, wt) => _btHoldPickGate(rec.ranked, wt, 10, 25, 65, gateAt(rec), null, 25);
    const mainOf = rec => Object.assign({}, rec, { ranked: rec.ranked.filter(r => !isNomuK(r.k)) });
    const sim = (RR, main) => { const sr = _btSimulate(P, i => main ? mainOf(RR[i]) : RR[i], pret, card, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { c: st.cagr, h1: hv.h1 && hv.h1.cagr, h2: hv.h2 && hv.h2.cagr, dd: st.maxDD, inv: mean(sr.invs || []), turn: mean(sr.turns), rets: sr.rets }; };
    const icSer = (RR, h, val) => RR.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const v = val(r), f = X.fwd(r.k, rec.j, h); if (v != null && f != null) { x.push(v); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; });
    const icOf = (RR, h, val) => { const ser = icSer(RR, h, val || (r => r.c)); return { all: mean(ser), h1: mean(ser.slice(0, s)), h2: mean(ser.slice(s)), t: tStat(ser), tH1: tStat(ser.slice(0, s)), tH2: tStat(ser.slice(s)) }; };
    const years5 = rets => { const y = {}; recs.forEach((rec, i) => { const k = iso(rec.day).slice(0, 4); y[k] = (y[k] || 1) * (1 + (rets[i] || 0)); }); return Object.fromEntries(Object.entries(y).map(([k, v]) => [k, r4(v - 1)])); };
    const strip = o => { const { rets, ...rest } = o; return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, r6(v)])); };
    const icR = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r6(v)]));
    const sortRanked = ranked => ranked.sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k]));
    const out = { split: X.splitISO, nDates: P, from: iso(recs[0].day), to: iso(recs[P - 1].day), curW, w1, repro: window.__fundsRepro };

    // ── (0) the baseline Combined is the engine's own (r.c) — reproduced by its blend, and by the tie-exact blend ──
    let n0 = 0, dPlain0 = 0, dTie0 = 0; const ex0 = [];
    for (const rec of recs) for (const r of rec.rows) { if (!r.s) continue; n0++;
      if (_btCombinedFast(r.comps, curW) !== r.c) dPlain0++;
      if (blend(r.comps, curW) !== r.c) { dTie0++; if (ex0.length < 6) ex0.push([tk[r.k], iso(rec.day), r.c, r.comps]); } }
    out.baseRepro = { rows: n0, engineBlendDiff: dPlain0, tieExactBlendDiff: dTie0, ex: ex0 };

    // ── (1) E PARITY: E (unrounded) in the Fundamental slot, Buffett null, weights 35/0 → must equal r.c on every stock-month ──
    const compsOf = (r, id) => { const c = r.comps.slice(); c[iF] = r.f ? r.f['FS_' + id] : null; c[iB] = null; return c; };
    let nE = 0, dPlainE = 0, dTieE = 0, tieRows = 0; const exPlain = [], exTie = [];
    for (const rec of recs) for (const r of rec.rows) { if (!r.s) continue; nE++;
      const c = compsOf(r, 'E'), a = _btCombinedFast(c, w1), b = blend(c, w1);
      // exact weighted mean with integer weights (rational check of the tie: 35·E = 25·F + 10·B exactly)
      const Wi = [25, 0, 10, 25, 15, 25]; let sN = 0, sD = 0; for (let q = 0; q < 6; q++) if (Wi[q] > 0 && r.comps[q] != null) { sN += r.comps[q] * Wi[q]; sD += Wi[q]; }
      const isTie = sD > 0 && (2 * sN) % sD === 0 && ((2 * sN / sD) % 2 === 1);
      if (isTie) tieRows++;
      if (a !== r.c) { dPlainE++; if (exPlain.length < 8) exPlain.push({ tk: tk[r.k], d: iso(rec.day), engine: r.c, eBlend: a, exactMean: sN / sD, tie: isTie, F: r.comps[iF], B: r.comps[iB], E: c[iF] }); }
      if (b !== r.c) { dTieE++; if (exTie.length < 8) exTie.push({ tk: tk[r.k], d: iso(rec.day), engine: r.c, eBlend: b, exactMean: sN / sD, F: r.comps[iF], B: r.comps[iB], E: c[iF] }); }
    }
    out.eParity = { rows: nE, exactTies: tieRows, engineBlendDiff: dPlainE, engineBlendDiffAllTies: exPlain.length === 0 || exPlain.every(e => e.tie), tieExactBlendDiff: dTieE, exPlain, exTie };
    if (dTieE) { out.stop = 'E does not reproduce the baseline Combined — fix before evaluating R1/R2'; return out; }

    // ── (2) baseline + candidates ──
    const R0 = recs;
    const B = { main: sim(R0, true), all: sim(R0, false), ic3: icOf(R0, 3), ic12: icOf(R0, 12) };
    out.base = { main: strip(B.main), all: strip(B.all), ic3: icR(B.ic3), ic12: icR(B.ic12), yearsMain: years5(B.main.rets), yearsAll: years5(B.all.rets) };
    // the engine's own lab rows for the same rules (must equal the baseline above)
    const lab = id => { const v = (res.lab.variants || []).find(x => x.id === id); return v ? { c: v.cagr, h1: v.h1 && v.h1.cagr, h2: v.h2 && v.h2.cagr, dd: v.maxDD } : null; };
    out.engineLab = { hold65t200Main: lab('hold65t200Main'), hold65t200: lab('hold65t200') };
    // component ICs of today's Fundamental and Buffett (same rows)
    out.compIC = { fundamental: { h3: icR(icOf(R0, 3, r => r.comps[iF])), h12: icR(icOf(R0, 12, r => r.comps[iF])) }, buffett: { h3: icR(icOf(R0, 3, r => r.comps[iB])), h12: icR(icOf(R0, 12, r => r.comps[iB])) } };
    out.cand = {};
    for (const id of Object.keys(CAND)) {
      const RR = recs.map(rec => Object.assign({}, rec, { ranked: sortRanked(rec.ranked.map(r => { const c = compsOf(r, id); return Object.assign({}, r, { comps: c, c: blend(c, w1) }); })) }));
      const m = sim(RR, true), a = sim(RR, false), ic3 = icOf(RR, 3), ic12 = icOf(RR, 12);
      const pts = { ic3H1: ic3.h1 >= B.ic3.h1, ic3H2: ic3.h2 >= B.ic3.h2, ic12H1: ic12.h1 >= B.ic12.h1, ic12H2: ic12.h2 >= B.ic12.h2,
                    mainH1: m.h1 >= B.main.h1, mainH2: m.h2 >= B.main.h2, allH1: a.h1 >= B.all.h1, allH2: a.h2 >= B.all.h2, mainDD: m.dd <= B.main.dd + 0.02 };
      let changed = 0, rows = 0; for (const rec of RR) rows += rec.ranked.length;
      const orig = new Map(); for (const rec of recs) for (const r of rec.ranked) orig.set(rec.j + '|' + r.k, r.c);
      for (const rec of RR) for (const r of rec.ranked) if (orig.get(rec.j + '|' + r.k) !== r.c) changed++;
      // top-25 Main set overlap with the baseline, per month-end
      const ovl = RR.map((rec, i) => { const A = new Set(R0[i].ranked.filter(r => !isNomuK(r.k)).slice(0, 25).map(r => r.k)); return rec.ranked.filter(r => !isNomuK(r.k)).slice(0, 25).filter(r => A.has(r.k)).length; });
      out.cand[id] = { mode: CAND[id][0], f: CAND[id][1], main: strip(m), all: strip(a), ic3: icR(ic3), ic12: icR(ic12), pts, pass: Object.values(pts).every(Boolean),
        tMain: r4(_btDiffT(m.rets, B.main.rets, nComplete)), tAll: r4(_btDiffT(a.rets, B.all.rets, nComplete)),
        yearsMain: years5(m.rets), yearsAll: years5(a.rets), combinedChanged: changed, rows, top25MainOverlapAvg: r4(mean(ovl)),
        compIC: { h3: icR(icOf(R0, 3, r => r.f ? r.f['FS_' + id] : null)), h12: icR(icOf(R0, 12, r => r.f ? r.f['FS_' + id] : null)) } };
    }
    const fam = id => ['', 'x06', 'x14'].every(sfx => out.cand[id + sfx] && out.cand[id + sfx].pass);
    out.familyPass = { R1: fam('R1'), R2: fam('R2') };
    out.decision = out.familyPass.R1 ? 'R1' : out.familyPass.R2 ? 'R2' : 'E';
    // E ≡ baseline (sanity): identical card / IC numbers
    out.eIdentical = ['c', 'h1', 'h2', 'dd'].every(k => out.cand.E.main[k] === out.base.main[k] && out.cand.E.all[k] === out.base.all[k]) && out.cand.E.combinedChanged === 0;

    // ── (3) LIVE effect today (information): Combined / ranks / signals under the adopted candidate and R1 / R2 ──
    try {
      const L = allData.filter(d => d && d.ticker && !d._delisted && typeof d.combined === 'number' && Number.isFinite(d.combined));
      const live = { stocks: L.length, baseRepro: 0 };
      const rows = L.map(d => { const fR = scoreFundamental(d), bR = scoreBuffett(d); const dv = (d.dcfUpside != null && d.dcfMethod !== 'P/E Est.') ? dcfUpsideToScore(d.dcfUpside) : null;
        const comps = [d.fundamental, d.technical, d.buffett, d.pegScore, dv, _momScoreOf(d)];
        if (blend(comps, curW) !== d.combined) live.baseRepro++;
        const alt = {}; for (const id of ['R1', 'R2', 'E']) { const c = comps.slice(); c[iF] = scoreFundamentals(d, CAND[id][0], { fRes: fR, bRes: bR }).score; c[iB] = null; alt[id] = blend(c, w1); }
        return { tk: d.ticker, nomu: !!d.isNomu, c: d.combined, alt }; });
      const rank = (get, main) => rows.filter(r => !main || !r.nomu).map(r => ({ tk: r.tk, c: get(r) })).sort((a, b) => _combinedOrder(a.c, a.tk, b.c, b.tk)).map(x => x.tk);
      const b25 = rank(r => r.c, true).slice(0, 25);
      for (const id of ['R1', 'R2', 'E']) {
        const t25 = rank(r => r.alt[id], true).slice(0, 25);
        live[id] = { changed: rows.filter(r => r.alt[id] !== r.c).length, meanAbs: r4(mean(rows.map(r => Math.abs(r.alt[id] - r.c)))),
          maxAbs: Math.max(...rows.map(r => Math.abs(r.alt[id] - r.c))), sigChanged: rows.filter(r => getSig(r.alt[id]).key !== getSig(r.c).key).length,
          main25In: t25.filter(x => !b25.includes(x)), main25Out: b25.filter(x => !t25.includes(x)) };
      }
      out.live = live;
    } catch (e) { out.live = { error: String(e && e.message || e) }; }
    return out;
  };
})();
