// FUND-MANAGER STRATEGY TESTS (owner 2026-12-16: "test, and change the score / card only for rules that pass").
// Implements EXACTLY the pre-registered candidates of scripts/lab/guru_prereg.md (written before any run) as a method_lab
// variant — the production engine is untouched, the baseline (current score + card) is reproduced in the SAME run:
//   NODE_PATH=$(npm root -g) node scripts/lab/method_lab.cjs --port 8995 --variant scripts/lab/guru_tests.js --out <scratch>/guru.json
// What it does:
//  1. scoreFundamental gets three optional SLOT overrides (d.__peSlot / d.__dySlot / d.__nmSlot = { pts, raw, why } or
//     { skip }) that replace ONLY the P/E band, the dividend-yield band or the net-margin band; every guard stays (the
//     cheap-credit withholding of the P/E step and of the Net Margin step, the Piotroski value-trap guard reading the P/E
//     points). With no override set the function is the production one (repro checked on every stock-month).
//  2. _btScoreDate calls window.__guruAlt(clones) after the normal scoring (sector medians still installed): for every
//     candidate configuration, the clones' cross-sectional percentile (ties averaged, _guruPct) of the candidate metric is
//     taken among the stocks WITH a value on that date — all markets for the card-All version, Main Market only for the
//     card-Main version — and the Fundamental score is recomputed with the slot override → h.__alt[cfg] = { a, m }.
//  3. Extra factors expose those scores and SUE to the engine (so the look-ahead self-check re-derives them from cut data).
//  4. __post re-ranks with the candidate component, runs the card (hold65t200 / hold65t200Main) and Combined ICs, the card
//     filters / options, and applies Rules A / B / C + robustness exactly as pre-registered.
// Point ranges (fixed before the run, from the production bands): P/E slot = the P/E block's range for profitable stocks —
// sector-relative bands −15…+20 when the stock's sector has a median P/E (the table the P/E block would use), else the
// absolute bands −18…+22; dividend-yield slot = the yield block's full range −6…+12; net-margin slot = −14…+14.
// Perturbation × f scales the range around its midpoint. A stock with no reading for the metric gets the neutral points
// the replaced block gives a missing figure (P/E: 0; yield: no step; margin: the bands as before when no gross profit).
(function () {
  // ── 1. scoreFundamental with slot overrides ──
  {
    let src = scoreFundamental.toString();
    const R = (a, b) => { if (src.split(a).length !== 2) throw new Error('guru variant: anchor not unique: ' + a); src = src.replace(a, b); };
    R('  if(_nrm && _nrm.lossMaking){', '  if(d.__peSlot){ if(!d.__peSlot.skip) add("P/E Ratio",d.__peSlot.raw,d.__peSlot.pts,d.__peSlot.why,""); }\n  else if(_nrm && _nrm.lossMaking){');
    R('  if(dy!=null){', '  if(d.__dySlot){ if(!d.__dySlot.skip) add("Dividend Yield",d.__dySlot.raw,d.__dySlot.pts,d.__dySlot.why,""); }\n  else if(dy!=null){');
    R('  if(Number.isFinite(npmEff)){', '  if(d.__nmSlot){ if(!d.__nmSlot.skip) add("Net Margin",d.__nmSlot.raw,d.__nmSlot.pts,d.__nmSlot.why,""); }\n  else if(Number.isFinite(npmEff)){');
    window.scoreFundamental = (0, eval)('(' + src + ')');
  }
  // ── 2. _btScoreDate hook ──
  {
    let src = _btScoreDate.toString();
    const a = '      if (!(opts && opts.dcf === false)) _btFairValue(h);\n    }\n  } finally {';
    if (src.split(a).length !== 2) throw new Error('guru variant: _btScoreDate anchor');
    src = src.replace(a, '      if (!(opts && opts.dcf === false)) _btFairValue(h);\n    }\n    if (typeof window.__guruAlt === \'function\') window.__guruAlt(out);\n  } finally {');
    window._btScoreDate = (0, eval)('(' + src + ')');
  }
  const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
  const isNomu = h => /^9\d{3}\.SR$/i.test(String(h.ticker || ''));
  // GP/A (V3): TTM gross profit ÷ total assets of the newest balance sheet — only for stocks reporting gross profit.
  const gpa = h => { const gp = _guruTTM(h, 'is', 'gross_profit'); if (gp == null) return null; const raw = h.rawTwelveData;
    const bs = _newestBS(raw.annual, raw.quarterly, r => _num(r && r.total_assets) > 0); return bs ? gp / _num(bs.total_assets) : null; };
  const peRange = h => { const cyc = _CYCLICAL_SCORE.has(h.sector), n0 = cyc ? _normalizedEarnings(h) : null;
    const tbl = (n0 && (n0.lossMaking || n0.pe != null)) ? sectorMedianNormPE : sectorMedianPE;
    return (h.sector && tbl && tbl[h.sector]) ? [-15, 20] : [-18, 22]; };
  const scaled = (lo, hi, f) => { const mid = (lo + hi) / 2, half = (hi - lo) / 2 * f; return [mid - half, mid + half]; };
  // configurations: slot, metric getter (from the per-clone cache), eligibility (null = no slot override at all), scale
  const CFG = {
    S1: { slot: 'pe', m: 'evy', f: 1 }, S1x06: { slot: 'pe', m: 'evy', f: 0.6 }, S1x14: { slot: 'pe', m: 'evy', f: 1.4 }, S1alt: { slot: 'pe', m: 'ebitdaEv', f: 1 },
    S2: { slot: 'dy', m: 'shy', f: 1 }, S2x06: { slot: 'dy', m: 'shy', f: 0.6 }, S2x14: { slot: 'dy', m: 'shy', f: 1.4 }, S2alt: { slot: 'dy', m: 'npy', f: 1 },
    V3: { slot: 'nm', m: 'gpa', f: 1 }, V3x06: { slot: 'nm', m: 'gpa', f: 0.6 }, V3x14: { slot: 'nm', m: 'gpa', f: 1.4 },
  };
  window.__GURU_CFG = CFG;
  window.__guruAlt = function (clones) {
    const C = clones.filter(h => h._hasStmt);
    // per-clone metrics
    for (const h of C) {
      let E = null, Y = null; try { E = _guruEV(h); } catch (e) {} try { Y = _guruShy(h); } catch (e) {}
      const fin = _guruIsFin(h);
      h.__gm = { fin, evy: E ? num(E.evy) : null, ebitdaEv: E ? num(E.ebitdaEv) : null, shy: Y ? num(Y.shy) : null, npy: Y ? num(Y.npy) : null, gpa: (() => { try { return num(gpa(h)); } catch (e) { return null; } })() };
      h.__alt = { base: { a: scoreFundamental(h).score, m: isNomu(h) ? null : scoreFundamental(h).score } };
    }
    const pct = (rows, getV) => { const p = _guruPct(rows.map(getV)); return new Map(rows.map((h, i) => [h, p[i]])); };
    for (const [id, c] of Object.entries(CFG)) {
      // eligible for a percentile: P/E slot — non-financials with metric > 0 (≤ 0 = loss-maker points); yield slot — every
      // stock with SHY / NPY; margin slot — stocks with GP/A
      const valOf = h => { const v = h.__gm[c.m]; if (v == null) return null; if (c.slot === 'pe') return (!h.__gm.fin && v > 0) ? v : null; return v; };
      for (const uni of ['a', 'm']) {
        const U = uni === 'a' ? C : C.filter(h => !isNomu(h));
        const P = pct(U, valOf);
        for (const h of U) {
          let slot = null;
          if (c.slot === 'pe') {
            if (!h.__gm.fin) {
              const v = h.__gm[c.m];
              if (v == null) slot = { pts: 0, raw: 'n/a', why: 'no ' + c.m };
              else if (!(v > 0)) slot = { pts: 0, raw: (v * 100).toFixed(1) + '%', why: 'loss-maker' };
              else { const [lo, hi] = scaled(...peRange(h), c.f); slot = { pts: lo + P.get(h) * (hi - lo), raw: (v * 100).toFixed(1) + '%', why: c.m + ' pct' }; }
            }
          } else if (c.slot === 'dy') {
            const v = h.__gm[c.m];
            if (v == null) slot = { skip: true };
            else { const [lo, hi] = scaled(-6, 12, c.f); slot = { pts: lo + P.get(h) * (hi - lo), raw: (v * 100).toFixed(2) + '%', why: c.m + ' pct' }; }
          } else if (c.slot === 'nm') {
            const v = h.__gm.gpa;
            if (v != null) { const [lo, hi] = scaled(-14, 14, c.f); slot = { pts: lo + P.get(h) * (hi - lo), raw: (v * 100).toFixed(1) + '%', why: 'gp/a pct' }; }
          }
          const key = c.slot === 'pe' ? '__peSlot' : c.slot === 'dy' ? '__dySlot' : '__nmSlot';
          if (slot) h[key] = slot;
          let sc = null; try { sc = scoreFundamental(h).score; } finally { delete h[key]; }
          (h.__alt[id] = h.__alt[id] || { a: null, m: null })[uni] = sc;
        }
      }
    }
  };
  // ── 3. extra factors (engine: factor ICs + look-ahead audit of every value below) ──
  window.__extraFactors = window.__extraFactors || {};
  for (const id of ['base'].concat(Object.keys(CFG))) for (const u of ['a', 'm']) window.__extraFactors['F_' + id + '_' + u] = h => h && h.__alt && h.__alt[id] ? h.__alt[id][u] : null;
  window.__extraFactors.sue = h => { const s = _guruSUE(h); return s ? s.sue : null; };
  window.__extraFactors.gpa = h => h && h.__gm ? h.__gm.gpa : null;

  // ── 4. evaluation ──
  window.__post = function (X, res) {
    const { recs, P, pret, isNomuK, iso, costPerSide, years, nComplete, tk } = X;
    const w = X.curW, iF = WEIGHT_KEYS.indexOf('fundamental'), iM = WEIGHT_KEYS.indexOf('momentum');
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = recs.findIndex(r => iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const r4 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(4);
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const t200Cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((t200Cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const reRank = rec => Object.assign({}, rec, { ranked: rec.ranked.map(r => Object.assign({}, r, { c: _btCombinedFast(r.comps, w) })).sort((a, b) => _combinedOrder(a.c, tk[a.k], b.c, tk[b.k])) });
    const withComp = (q, valOf) => recs.map(rec => reRank(Object.assign({}, rec, { ranked: rec.ranked.map(r => { const comps = r.comps.slice(); comps[q] = valOf(r, rec); return Object.assign({}, r, { comps }); }) })));
    const mainOf = rec => Object.assign({}, rec, { ranked: rec.ranked.filter(r => !isNomuK(r.k)) });
    const sim = (RR, main, pick) => { const sr = _btSimulate(P, i => main ? mainOf(RR[i]) : RR[i], pret, pick, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { c: r4(st.cagr), h1: r4(hv.h1 && hv.h1.cagr), h2: r4(hv.h2 && hv.h2.cagr), dd: r4(st.maxDD), inv: r4(mean(sr.invs || [])), turn: r4(mean(sr.turns)), rets: sr.rets }; };
    const card = (rec, wt) => _btHoldPickGate(rec.ranked, wt, 10, 25, 65, gateAt(rec), null, 25);
    const icOf = (RR, h) => { const ser = RR.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const f = X.fwd(r.k, rec.j, h); if (f != null) { x.push(r.c); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; });
      return { h1: r4(mean(ser.slice(0, s))), h2: r4(mean(ser.slice(s))) }; };
    const pt = (a, b) => r4(_btDiffT(a, b, nComplete));
    const years5 = rets => { const y = {}; recs.forEach((rec, i) => { const k = iso(rec.day).slice(0, 4); y[k] = (y[k] || 1) * (1 + (rets[i] || 0)); }); return Object.fromEntries(Object.entries(y).map(([k, v]) => [k, r4(v - 1)])); };
    const strip = o => { const { rets, ...rest } = o; return rest; };

    const out = { split: X.splitISO, nDates: P, from: iso(recs[0].day) };
    // baseline (= production), reproduced: base Fundamental recomputed == the engine's component on every stock-month
    let same = 0, diff = 0; const ex = [];
    for (const rec of recs) for (const r of rec.ranked) { const a = r.f && r.f.F_base_a; if (a === r.comps[iF]) same++; else { diff++; if (ex.length < 5) ex.push([tk[r.k], iso(rec.day), r.comps[iF], a]); }
      if (!isNomuK(r.k) && r.f.F_base_m !== r.comps[iF]) { diff++; if (ex.length < 5) ex.push(['m', tk[r.k], iso(rec.day), r.comps[iF], r.f.F_base_m]); } }
    out.repro = { same, diff, ex };
    const R0 = recs.map(reRank);
    const B = { main: sim(R0, true, card), all: sim(R0, false, card), ic3: icOf(R0, 3), ic12: icOf(R0, 12) };
    out.base = { main: strip(B.main), all: strip(B.all), ic3: B.ic3, ic12: B.ic12, yearsMain: years5(B.main.rets) };
    const passC = (m, a) => ({ mainH1: m.h1 >= B.main.h1, mainH2: m.h2 >= B.main.h2, allH1: a.h1 >= B.all.h1, allH2: a.h2 >= B.all.h2, mainDD: m.dd <= B.main.dd + 0.02 });
    const allTrue = o => Object.values(o).every(Boolean);

    // ── Rule B candidates: Fundamental slot (S1, S2, V3) and momentum slot (S3c) ──
    out.B = {};
    const ruleB = (name, RA, RM) => {
      const m = sim(RM, true, card), a = sim(RA, false, card), ic3 = icOf(RA, 3), ic12 = icOf(RA, 12);
      const pts = Object.assign({ ic3H1: ic3.h1 >= B.ic3.h1, ic3H2: ic3.h2 >= B.ic3.h2, ic12H1: ic12.h1 >= B.ic12.h1, ic12H2: ic12.h2 >= B.ic12.h2 }, passC(m, a));
      out.B[name] = { main: strip(m), all: strip(a), ic3, ic12, pts, pass: allTrue(pts), tMain: pt(m.rets, B.main.rets), tAll: pt(a.rets, B.all.rets), yearsMain: years5(m.rets) };
    };
    for (const id of Object.keys(window.__GURU_CFG)) ruleB(id, withComp(iF, r => r.f['F_' + id + '_a']), withComp(iF, r => isNomuK(r.k) ? r.comps[iF] : r.f['F_' + id + '_m']));
    // S3c: momentum component = (1 − s) × 12-1 momentum score + s × 100 × SUE percentile (SUE n/a → momentum alone)
    const suePct = (rec, main) => { const R = rec.rows.filter(r => !main || !isNomuK(r.k)); const p = _guruPct(R.map(r => r.f ? r.f.sue : null)); return new Map(R.map((r, i) => [r.k, p[i]])); };
    for (const [name, sh] of [['S3c', 1 / 2], ['S3c_1of3', 1 / 3], ['S3c_2of3', 2 / 3]]) {
      const pa = new Map(recs.map(rec => [rec.j, suePct(rec, false)])), pm = new Map(recs.map(rec => [rec.j, suePct(rec, true)]));
      const mix = (r, P2) => { const m0 = r.comps[iM]; if (m0 == null) return null; const p = P2.get(r.k); return p == null ? m0 : Math.round(m0 * (1 - sh) + 100 * p * sh); };
      ruleB(name, withComp(iM, (r, rec) => mix(r, pa.get(rec.j))), withComp(iM, (r, rec) => mix(r, pm.get(rec.j))));
    }

    // ── Rule A: SUE as a stand-alone factor (S3a, report only) + diagnostics of the other metrics ──
    out.A = {};
    for (const key of ['sue', 'gpa']) {
      const o = {};
      for (const h of [3, 12]) { const ser = _btICSeries(recs, X.fwd, key, h, X.minN); const v = ser.filter(x => x != null); const m = mean(v);
        const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) : null; const t = sd > 0 ? m / sd * Math.sqrt(v.length) : null;
        o['h' + h] = { all: r4(m), h1: r4(mean(ser.slice(0, s))), h2: r4(mean(ser.slice(s))), t: r4(t), tAdj: t == null ? null : r4(t / Math.sqrt(h)), n: v.length }; }
      o.pass = o.h3.h1 > 0 && o.h3.h2 > 0 && o.h12.h1 > 0 && o.h12.h2 > 0 && o.h3.tAdj >= 2;
      out.A[key] = o;
    }
    // guru metrics (production r.g) as stand-alone factors — information
    out.Ag = {};
    for (const key of ['evy', 'shy', 'npy', 'roc', 'vol', 'ret6', 'rs12']) {
      const o = {};
      for (const h of [3, 12]) { const ser = recs.map(rec => { const x = [], y = []; for (const r of rec.ranked) { const v = _btGv(r, key), f = X.fwd(r.k, rec.j, h); if (v != null && f != null) { x.push(key === 'vol' ? -v : v); y.push(f); } } return x.length >= X.minN ? _spearman(x, y) : null; });
        const v = ser.filter(x => x != null), m = mean(v), sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) : null, t = sd > 0 ? m / sd * Math.sqrt(v.length) : null;
        o['h' + h] = { all: r4(m), h1: r4(mean(ser.slice(0, s))), h2: r4(mean(ser.slice(s))), tAdj: t == null ? null : r4(t / Math.sqrt(h)) }; }
      out.Ag[key] = o;
    }

    // ── Rule C candidates: card filters / options ──
    out.C = {};
    const ruleC = (name, pickFor) => { const m = sim(R0, true, pickFor(true)), a = sim(R0, false, pickFor(false)); const pts = passC(m, a);
      out.C[name] = { main: strip(m), all: strip(a), pts, pass: allTrue(pts), tMain: pt(m.rets, B.main.rets), tAll: pt(a.rets, B.all.rets), yearsMain: years5(m.rets) }; };
    // S3b: no NEW buy when SUE ≤ thr (holdings never sold for it)
    for (const thr of [-1, -0.5, -1.5]) ruleC('S3b_' + thr, () => (rec, wt) => { const g = gateAt(rec); return _btHoldPickGate(rec.ranked, wt, 10, 25, 65, r => (!g || g(r)) && !(r.f && r.f.sue != null && r.f.sue <= thr), null, 25); });
    // V1: no new buy in the top volatility quintile (quartile / sixth) of the card's universe
    for (const [nm, q] of [['V1_q5', 0.2], ['V1_q4', 0.25], ['V1_q6', 1 / 6]]) ruleC(nm, () => (rec, wt) => { const g = gateAt(rec); const p = _guruPct(rec.ranked.map(r => _btGv(r, 'vol'))); const hot = new Set(rec.ranked.filter((r, i) => p[i] != null && p[i] >= 1 - q).map(r => r.k));
      return _btHoldPickGate(rec.ranked, wt, 10, 25, 65, r => (!g || g(r)) && !hot.has(r.k), null, 25); });
    // V2: new buys only rank ≤ 12 (10 / 15), keep while rank ≤ 25 & score ≥ 65
    for (const br of [12, 10, 15]) ruleC('V2_buy' + br, () => (rec, wt) => _btHoldPickGate(rec.ranked, wt, 10, 25, 65, gateAt(rec), null, br));
    // S4 Trending Value (card option) vs the card: cheapest 30 % (20 / 40 %), keep band unchanged; cash until half of the
    // universe has the composite and the 6-month return (same rule as the lab rows tvCard / tvCardMain)
    const hasTV = r => (_btGv(r, 'vcN') || 0) >= 4 && _btGv(r, 'ret6') != null;
    const tvFrom = main => { const i = recs.findIndex(rec => { const R = main ? rec.ranked.filter(r => !isNomuK(r.k)) : rec.ranked; return R.length && R.filter(hasTV).length / R.length >= 0.5; }); return i < 0 ? Infinity : recs[i].j; };
    for (const ch of [0.3, 0.2, 0.4]) ruleC('S4_' + ch, main => { const fj = tvFrom(main); return (rec, wt) => rec.j < fj ? new Map() : _btTVPick(rec.ranked, wt, { n: 10, cheap: ch, keepCheap: 0.5, entryOk: gateAt(rec) }); });
    // lab rows (production engine) for the results table
    out.lab = (res.lab.variants || []).filter(v => v.group === 'guru' || ['hold65t200', 'hold65t200Main', 'hold65t200cMain', 'top10'].includes(v.id))
      .map(v => ({ id: v.id, cagr: v.cagr, h1: v.h1 && v.h1.cagr, h2: v.h2 && v.h2.cagr, dd: v.maxDD, turn: v.turnover, inv: v.avgInvested, from: v.from || null, cagrFrom: v.cagrFrom != null ? v.cagrFrom : null, hold: v.avgHoldings, cash: v.cashMonths }));
    // coverage of the candidate metrics (share of ranked rows with a value, per half)
    const cov = key => { const c = [0, 0], n = [0, 0]; recs.forEach((rec, i) => { const hh = i < s ? 0 : 1; for (const r of rec.ranked) { n[hh]++; const v = key.startsWith('g.') ? _btGv(r, key.slice(2)) : (r.f ? r.f[key] : null); if (v != null) c[hh]++; } }); return [r4(c[0] / Math.max(1, n[0])), r4(c[1] / Math.max(1, n[1]))]; };
    out.cov = { sue: cov('sue'), gpa: cov('gpa'), evy: cov('g.evy'), shy: cov('g.shy'), vol: cov('g.vol'), ret6: cov('g.ret6'), vcN: cov('g.vcN') };
    return out;
  };
})();
