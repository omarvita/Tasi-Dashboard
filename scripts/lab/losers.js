// LOSING-TRADES STUDY (owner 2026-12-13: "investigate the stocks the current strategy bought that did not succeed —
// why, and how to improve the strategy"). Read-only method_lab variant — changes no scoring.
//   node scripts/lab/method_lab.cjs --port 8941 --variant scripts/lab/losers.js --out <scratch>/losers.json
// Replays the 📋 Strategy card (hold65t200: keep while rank ≤ 25 & Combined ≥ 65, buy only rank ≤ 25 above the 200-day
// average, 10 slots, cash in empty slots) month by month, Main-Market version (the owner's focus) and all-market version,
// cuts the holdings into SPELLS (consecutive months held), and for every spell records: return, the Main-Market
// equal-weight return over the same months, the sector's equal-weight return, entry scores / point-in-time facts (from the
// clone at the buy date — no look-ahead in the facts), what earnings did while held (the clone's TTM net income at the sell
// decision vs at the buy), why it was sold (rank > 25 / score < 65 / no score / still held). Then: cause tags for losers vs
// winners, entry-feature correlations with the spell's excess return (per half), worst spells in detail.
(function () {
  const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
  const sorted = rows => Array.isArray(rows) ? [...rows].sort((a, b) => String(b?.fiscal_date || '').localeCompare(String(a?.fiscal_date || ''))) : [];
  const memo = new WeakMap();
  function facts(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    try {
      const q = sorted(h.rawTwelveData && h.rawTwelveData.quarterly && h.rawTwelveData.quarterly.is);
      o.ttmNI = num(h.ttmNI); o.ttmRev = num(h.ttmRev);
      const niP = _ttmSum(q.slice(4), 'net_income'), rvP = _ttmSum(q.slice(4), 'revenue');
      const ni0 = _ttmSum(q, 'net_income'), rv0 = _ttmSum(q, 'revenue');
      if (ni0 != null && niP != null && niP > 0) o.niYoY = ni0 / niP - 1;
      if (rv0 != null && rvP != null && rvP > 0) o.revYoY = rv0 / rvP - 1;
      if (q[0] && q[0].fiscal_date) o.lastQ = Date.parse(String(q[0].fiscal_date).slice(0, 10));
      o.pe = num(h.pe); o.pb = num(h.pb); o.dy = num(h.dy); o.roe = num(h.roe); o.cap = num(h.mktCap);
      const sp = _profitSpike(h); if (sp && num(sp.ratio) != null) o.spike = sp.ratio;
      o.cyc = _CYCLICAL_SCORE.has(h.sector) ? 1 : 0;
    } catch (e) {}
    try {
      const S = _oppSeries(h);
      if (S) { const { c, tr, n } = S; const px = h.price > 0 ? h.price : c[n - 1];
        const t2 = _trend200Of(c, px); o.t200pct = t2.pct;
        const back = m => (n > m && tr[n - 1] > 0 && tr[n - 1 - m] > 0) ? tr[n - 1] / tr[n - 1 - m] - 1 : null;
        o.r1m = back(21); o.r3m = back(63); o.r6m = back(126); o.age = n;
        // RSI14 on closes
        if (n > 15) { let g = 0, l = 0; for (let j = n - 14; j < n; j++) { const d = c[j] - c[j - 1]; if (d > 0) g += d; else l -= d; } o.rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
      }
    } catch (e) {}
    return o;
  }
  window.__extraFactors = window.__extraFactors || {};
  for (const k of ['ttmNI', 'ttmRev', 'niYoY', 'revYoY', 'lastQ', 'pe', 'pb', 'dy', 'roe', 'cap', 'spike', 'cyc', 't200pct', 'r1m', 'r3m', 'r6m', 'age', 'rsi'])
    window.__extraFactors['x_' + k] = h => facts(h)[k];

  window.__post = function (X) {
    const { recs, P, pret, isNomuK, tk, iso, tasiRets, costPerSide, years, nComplete } = X;
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = recs.findIndex(r => iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const secOf = k => (window.__secMap || {})[tk[k]] || '?';
    const nameOf = k => { const d = (typeof allData !== 'undefined' ? allData : []).find(x => x.ticker === tk[k]); return d ? d.name : tk[k]; };
    const cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const R = main => recs.map(rec => Object.assign({}, rec, { ranked: main ? rec.ranked.filter(r => !isNomuK(r.k)) : rec.ranked }));
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const prod = a => a.reduce((p, x) => p * (1 + (x == null || !Number.isFinite(x) ? 0 : x)), 1) - 1;
    const r4 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(4);
    // equal-weight benchmark per period: Main-Market scored stocks; and per sector
    const ewMain = recs.map((rec, i) => mean(rec.rows.filter(r => r.s && !isNomuK(r.k)).map(r => pret(r.k, i))) ?? 0);
    const ewSec = recs.map((rec, i) => { const m = new Map(); for (const r of rec.rows) { if (!r.s || isNomuK(r.k)) continue; const x = pret(r.k, i); if (x == null) continue; const sc = secOf(r.k); const a = m.get(sc) || []; a.push(x); m.set(sc, a); } return new Map([...m].map(([k, a]) => [k, a.length >= 3 ? mean(a) : null])); });

    function replay(main, pickFn) {
      const RR = R(main); const held = []; let w = new Map();
      for (let i = 0; i < P; i++) { const tgt = pickFn(RR[i], w); held.push([...tgt.keys()]); w = tgt; }
      // reproduction check against the engine's own simulation
      const sr = _btSimulate(P, i => RR[i], pret, pickFn, 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      return { RR, held, perf: [r4(st.cagr), r4(hv.h1 && hv.h1.cagr), r4(hv.h2 && hv.h2.cagr), r4(st.maxDD)], rets: sr.rets };
    }
    const cardPick = (rec, ww) => _btHoldPickGate(rec.ranked, ww, 10, 25, 65, gateAt(rec), null, 25);

    function spellsOf(rp) {
      const { RR, held } = rp; const out = [];
      const open = new Map();
      const close = (k, i0, i1) => {
        const rets = [], ews = [], secs = [], tas = []; for (let i = i0; i <= i1; i++) { rets.push(pret(k, i)); ews.push(ewMain[i]); secs.push(ewSec[i].get(secOf(k))); tas.push(tasiRets[i]); }
        const rowAt = i => RR[i] && RR[i].ranked.find(r => r.k === k), posAt = i => RR[i] ? RR[i].ranked.findIndex(r => r.k === k) : -1;
        const e = rowAt(i0), ePos = posAt(i0);
        const dI = i1 + 1 < P ? i1 + 1 : null;                 // the sell decision's date (null = still held at the end)
        const x = dI != null ? rowAt(dI) : rowAt(i1), xPos = dI != null ? posAt(dI) : posAt(i1);
        let why = 'still held';
        if (dI != null) { if (!x) why = 'no score'; else if (x.c < 65) why = xPos < 25 ? 'score < 65' : 'score < 65 & rank > 25'; else if (xPos >= 25) why = 'rank > 25'; else why = 'other'; }
        const ret = prod(rets), ew = prod(ews), sec = secs.every(v => v != null) ? prod(secs) : null, ta = prod(tas);
        const after = h => { if (dI == null || dI + h > P) return null; const a = [], b = []; for (let i = dI; i < dI + h; i++) { a.push(pret(k, i)); b.push(ewMain[i]); } return r4(prod(a) - prod(b)); };
        const ef = (e && e.f) || {}, xf = (x && x.f) || {};
        const niE = num(ef.x_ttmNI), niX = num(xf.x_ttmNI);
        out.push({ k, tk: tk[k], name: nameOf(k), sec: secOf(k), i0, i1, from: iso(recs[i0].day), to: iso(recs[Math.min(i1 + 1, P - 1)].day), m: i1 - i0 + 1,
          half: i0 < s ? 1 : 2, ret: r4(ret), ew: r4(ew), secRet: r4(sec), tasi: r4(ta), ex: r4(ret - ew), exSec: sec == null ? null : r4(ret - sec),
          contrib: r4(rets.reduce((p, v) => p + 0.1 * (v || 0), 0) - ews.reduce((p, v) => p + 0.1 * v, 0)),
          why, after3: after(3), after6: after(6), eRank: ePos + 1, eC: e && e.c, xC: x && x.c, xRank: xPos + 1,
          eComp: e && e.comps.map(v => v == null ? null : Math.round(v)), xComp: x && x.comps.map(v => v == null ? null : Math.round(v)),
          eF: Object.fromEntries(['x_pe', 'x_pb', 'x_dy', 'x_roe', 'x_niYoY', 'x_revYoY', 'x_spike', 'x_cyc', 'x_t200pct', 'x_r1m', 'x_r3m', 'x_r6m', 'x_rsi', 'x_age', 'x_cap', 'mom12_1', 'piotroski', 'fvUpside', 'drawdown52', 'lowVol', 'valPctile'].map(q => [q, r4(num(ef[q]))])),
          xF: Object.fromEntries(['x_pe', 'x_niYoY', 'x_revYoY', 'x_t200pct', 'above200', 'mom12_1', 'fvUpside'].map(q => [q, r4(num(xf[q]))])),
          niChg: niE != null && niX != null && niE > 0 ? r4(niX / niE - 1) : (niE != null && niX != null && niE <= 0 ? null : null),
          niE, niX, newQ: num(ef.x_lastQ) != null && num(xf.x_lastQ) != null ? (xf.x_lastQ > ef.x_lastQ ? 1 : 0) : null,
          path: rets.map(r4), cPath: (() => { const a = []; for (let i = i0; i <= Math.min(i1 + 1, P - 1); i++) { const r = rowAt(i); a.push(r ? [Math.round(r.c), posAt(i) + 1] : null); } return a; })() });
      };
      for (let i = 0; i < P; i++) {
        const now = new Set(held[i]);
        for (const [k, i0] of [...open]) if (!now.has(k)) { close(k, i0, i - 1); open.delete(k); }
        for (const k of now) if (!open.has(k)) open.set(k, i);
      }
      for (const [k, i0] of open) close(k, i0, P - 1);
      return out.sort((a, b) => a.i0 - b.i0 || (a.tk < b.tk ? -1 : 1));
    }

    function tags(sp) {
      const t = [];
      if (sp.niChg != null && sp.niChg <= -0.15) t.push('earnings fell ≥15% while held');
      if (sp.niE != null && sp.niX != null && sp.niE > 0 && sp.niX <= 0) t.push('turned to a loss');
      if (sp.eF.x_spike != null && sp.eF.x_spike >= 2) t.push('profit ≥2× its 3–5-yr average at the buy');
      if (sp.eF.x_niYoY != null && sp.eF.x_niYoY >= 1) t.push('earnings had doubled y/y at the buy');
      if (sp.eF.x_t200pct != null && sp.eF.x_t200pct >= 0.25) t.push('bought ≥25% above its 200-day average');
      if (sp.eF.x_r6m != null && sp.eF.x_r6m >= 0.4) t.push('up ≥40% in the 6 months before the buy');
      if (sp.secRet != null && sp.secRet - sp.ew <= -0.05) t.push('its sector lagged the market by ≥5 pts');
      if (sp.ew <= -0.08) t.push('market fell ≥8% while held');
      if (sp.eF.x_cyc === 1) t.push('cyclical sector');
      if (sp.niChg != null && sp.niChg > -0.15 && sp.ret < 0) t.push('price fell although earnings held (de-rating)');
      if (sp.m <= 2) t.push('held ≤ 2 months');
      if (sp.eRank >= 16) t.push('bought at rank 16–25');
      if (sp.eF.x_dy != null && sp.eF.x_dy >= 0.05) t.push('dividend yield ≥5% at the buy');
      if (sp.eF.x_age != null && sp.eF.x_age < 400) t.push('short price history (< ~1.6 yrs)');
      return t;
    }

    function analyse(spells) {
      const W = spells.filter(x => x.ex >= 0.05), L = spells.filter(x => x.ex <= -0.05), F = spells.filter(x => x.ex > -0.05 && x.ex < 0.05);
      const tagCount = {}; for (const sp of spells) { sp.tags = tags(sp); for (const t of sp.tags) { const o = tagCount[t] || (tagCount[t] = { L: 0, W: 0, F: 0, n: 0, exSum: 0, contrib: 0 }); o.n++; o.exSum += sp.ex; o.contrib += sp.contrib; if (sp.ex <= -0.05) o.L++; else if (sp.ex >= 0.05) o.W++; else o.F++; } }
      for (const o of Object.values(tagCount)) { o.avgEx = r4(o.exSum / o.n); o.contrib = r4(o.contrib); delete o.exSum; }
      // feature ↔ excess (Spearman), per half of the buy date
      const feats = ['eC', 'eRank', 'f', 'b', 'p', 'fv', 'mo', 'x_pe', 'x_pb', 'x_dy', 'x_roe', 'x_niYoY', 'x_revYoY', 'x_spike', 'x_t200pct', 'x_r1m', 'x_r3m', 'x_r6m', 'x_rsi', 'x_age', 'x_cap', 'mom12_1', 'piotroski', 'fvUpside', 'drawdown52', 'lowVol', 'valPctile'];
      const val = (sp, q) => q === 'eC' ? sp.eC : q === 'eRank' ? sp.eRank : q === 'f' ? sp.eComp[0] : q === 'b' ? sp.eComp[2] : q === 'p' ? sp.eComp[3] : q === 'fv' ? sp.eComp[4] : q === 'mo' ? sp.eComp[5] : sp.eF[q];
      const corr = {};
      for (const q of feats) { const o = {}; for (const [hn, set] of [['all', spells], ['h1', spells.filter(x => x.half === 1)], ['h2', spells.filter(x => x.half === 2)]]) { const xs = [], ys = []; for (const sp of set) { const v = val(sp, q); if (v != null && sp.ex != null) { xs.push(v); ys.push(sp.ex); } } const r = xs.length >= 8 ? _spearman(xs, ys) : null; o[hn] = r == null ? null : [+r.toFixed(3), xs.length, +(r * Math.sqrt(Math.max(1, xs.length - 2)) / Math.sqrt(Math.max(1e-9, 1 - r * r))).toFixed(2)]; } corr[q] = o; }
      const avgF = (set, q) => r4(mean(set.map(sp => val(sp, q))));
      const lw = Object.fromEntries(feats.map(q => [q, [avgF(L, q), avgF(F, q), avgF(W, q)]]));
      const whyCnt = {}; for (const sp of spells) { const o = whyCnt[sp.why] || (whyCnt[sp.why] = { n: 0, ex: 0, a3: [], a6: [] }); o.n++; o.ex += sp.ex; if (sp.after3 != null) o.a3.push(sp.after3); if (sp.after6 != null) o.a6.push(sp.after6); }
      for (const o of Object.values(whyCnt)) { o.ex = r4(o.ex / o.n); o.after3 = r4(mean(o.a3)); o.n3 = o.a3.length; o.after6 = r4(mean(o.a6)); o.n6 = o.a6.length; delete o.a3; delete o.a6; }
      const aftL = { L3: r4(mean(L.map(x => x.after3))), L6: r4(mean(L.map(x => x.after6))), W3: r4(mean(W.map(x => x.after3))), W6: r4(mean(W.map(x => x.after6))) };
      const lowBuy = spells.filter(x => x.eC < 65); const lowBuyS = { n: lowBuy.length, L: lowBuy.filter(x => x.ex <= -0.05).length, W: lowBuy.filter(x => x.ex >= 0.05).length, avgEx: r4(mean(lowBuy.map(x => x.ex))), contrib: r4(lowBuy.reduce((p, x) => p + x.contrib, 0)), m: r4(mean(lowBuy.map(x => x.m))) };
      const byYear = {}; for (const sp of spells) { const y = sp.from.slice(0, 4); const o = byYear[y] || (byYear[y] = { n: 0, L: 0, W: 0, ex: 0, contrib: 0 }); o.n++; o.ex += sp.ex; o.contrib += sp.contrib; if (sp.ex <= -0.05) o.L++; if (sp.ex >= 0.05) o.W++; } for (const o of Object.values(byYear)) { o.ex = r4(o.ex / o.n); o.contrib = r4(o.contrib); }
      const totContrib = spells.reduce((p, x) => p + x.contrib, 0);
      const worst = [...spells].sort((a, b) => a.contrib - b.contrib);
      const best = [...spells].sort((a, b) => b.contrib - a.contrib);
      return { n: spells.length, nL: L.length, nW: W.length, nF: F.length, hit: r4(spells.filter(x => x.ex > 0).length / spells.length),
        avgEx: r4(mean(spells.map(x => x.ex))), medM: (() => { const a = spells.map(x => x.m).sort((p, q) => p - q); return a[a.length >> 1]; })(),
        avgL: r4(mean(L.map(x => x.ex))), avgW: r4(mean(W.map(x => x.ex))), totContrib: r4(totContrib),
        worst10Contrib: r4(worst.slice(0, 10).reduce((p, x) => p + x.contrib, 0)), best10Contrib: r4(best.slice(0, 10).reduce((p, x) => p + x.contrib, 0)),
        tagCount, corr, lw, whyCnt, aftL, lowBuyS, byYear, worst: worst.slice(0, 25), best: best.slice(0, 12), all: spells.map(x => ({ tk: x.tk, sec: x.sec, from: x.from, to: x.to, m: x.m, ret: x.ret, ew: x.ew, ex: x.ex, contrib: x.contrib, why: x.why, after3: x.after3, after6: x.after6, name: x.name, niE: x.niE, niX: x.niX, half: x.half, eRank: x.eRank, eC: x.eC, niChg: x.niChg, tags: x.tags, eF: x.eF, eComp: x.eComp, xComp: x.xComp, xF: x.xF, secRet: x.secRet })) };
    }
    const out = {};
    for (const [nm, main] of [['main', true], ['all', false]]) {
      const rp = replay(main, cardPick); const sp = spellsOf(rp);
      out[nm] = Object.assign({ perf: rp.perf }, analyse(sp));
    }
    out.split = X.splitISO; out.dates = [iso(recs[0].day), iso(recs[P - 1].day)];
    return out;
  };
})();
