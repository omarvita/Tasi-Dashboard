// LOSING-TRADES STUDY, part 2 — candidate fixes for the 📋 Strategy card, tested against the pre-registered rule (each
// alone on top of the card; card Main + card All CAGR not lower in either half, Main max drawdown ≤ +2 pts). Run AFTER
// losers.js in the same call (uses its point-in-time factors x_*; replaces __post):
//   node scripts/lab/method_lab.cjs --port 8942 --variant scripts/lab/losers.js,scripts/lab/losers_fixes.js --out <scratch>/fixes.json
// F1 buys need Combined ≥ 65 · F2 hold only above the 200-day average · F3 trailing stop (month-end levels since the buy,
// cooldown) · F4 hold/buy only with momentum score ≥ floor · F5 hold/buy only when TTM net income is not down ≥ x % y/y ·
// F6 keep while rank ≤ 35. Plus the robustness grid around each.
(function () {
  const cm = new WeakMap();
  window.__extraFactors = window.__extraFactors || {};
  window.__extraFactors.c_i9 = h => { if (cm.has(h)) return cm.get(h); let v = null; try { const S = _oppSeries(h); if (S && S.n >= 280) { const c = S.c, n = S.n, i = n - 1 - 26;
      const mm = (a, b) => { let mx = -Infinity, mn = Infinity; for (let j = a; j <= b; j++) { if (!(c[j] > 0)) return NaN; if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } return (mx + mn) / 2; };
      const top = Math.max((mm(i - 8, i) + mm(i - 25, i)) / 2, mm(i - 51, i)); if (Number.isFinite(top)) v = c[n - 1] > top ? 1 : 0; } } catch (e) {} cm.set(h, v); return v; };
  // the same cloud with only its natural data need (52 + 26 closes) — the S/R study's guard (280 closes, shared with
  // the swing-level tools) left early-2022 stocks without a reading, and "no reading" failed the filter → cash.
  const cm2 = new WeakMap();
  window.__extraFactors.c78 = h => { if (cm2.has(h)) return cm2.get(h); let v = null; try { const S = _oppSeries(h); if (S && S.n >= 79) { const c = S.c, n = S.n, i = n - 1 - 26;
      const mm = (a, b) => { let mx = -Infinity, mn = Infinity; for (let j = a; j <= b; j++) { if (!(c[j] > 0)) return NaN; if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } return (mx + mn) / 2; };
      const top = Math.max((mm(i - 8, i) + mm(i - 25, i)) / 2, mm(i - 51, i)); if (Number.isFinite(top) && c[n - 1] > 0) v = c[n - 1] > top ? 1 : 0; } } catch (e) {} cm2.set(h, v); return v; };
  // robustness: other periods / no shift, each with only its own data need (b + shift + 1 closes)
  const CL = { k7: [7, 22, 44, 22], k12: [12, 30, 60, 30], k9now: [9, 26, 52, 0], k9h: [9, 26, 52, 13] };
  const cm3 = new WeakMap();
  const cl = h => { if (cm3.has(h)) return cm3.get(h); const o = {}; cm3.set(h, o); try { const S = _oppSeries(h); if (!S) return o; const c = S.c, n = S.n;
      const mm = (a, b) => { if (a < 0) return NaN; let mx = -Infinity, mn = Infinity; for (let j = a; j <= b; j++) { if (!(c[j] > 0)) return NaN; if (c[j] > mx) mx = c[j]; if (c[j] < mn) mn = c[j]; } return (mx + mn) / 2; };
      for (const [k, [t, kj, b, sh]] of Object.entries(CL)) { if (n < b + sh + 1) continue; const i = n - 1 - sh; const top = Math.max((mm(i - t + 1, i) + mm(i - kj + 1, i)) / 2, mm(i - b + 1, i)); if (Number.isFinite(top)) o[k] = c[n - 1] > top ? 1 : 0; } } catch (e) {} return o; };
  for (const k of Object.keys(CL)) window.__extraFactors['c_' + k] = h => cl(h)[k];
  window.__post = function (X) {
    const { recs, P, pret, isNomuK, iso, costPerSide, years, nComplete } = X;
    const days = X.curveDays.length > P ? X.curveDays : X.curveDays.concat([X.curveDays[X.curveDays.length - 1]]);
    let s = Math.floor(P / 2); { const i = recs.findIndex(r => iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    const cov = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f.above200 != null).length / r.ranked.length : 0]));
    const gateAt = rec => ((cov.get(rec.j) || 0) >= 0.5 ? _btAbove200 : null);
    const cloudCov = Object.fromEntries(['c_i9', 'c78'].map(q => [q, new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f[q] != null).length / r.ranked.length : 0]))]));
    const RR = { main: recs.map((rec, i) => Object.assign({}, rec, { i, ranked: rec.ranked.filter(r => !isNomuK(r.k)) })), all: recs.map((rec, i) => Object.assign({}, rec, { i })) };
    const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const prod = a => a.reduce((p, x) => p * (1 + (x == null || !Number.isFinite(x) ? 0 : x)), 1) - 1;
    const r4 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(4);
    const ewMain = recs.map((rec, i) => mean(rec.rows.filter(r => r.s && !isNomuK(r.k)).map(r => pret(r.k, i))) ?? 0);
    const tt = (a, b) => { const d = a.map((x, i) => x - b[i]).filter(Number.isFinite); const n = d.length, m = d.reduce((p, q) => p + q, 0) / n, sd = Math.sqrt(d.reduce((p, q) => p + (q - m) ** 2, 0) / (n - 1)); return sd > 0 ? +(m / sd * Math.sqrt(n)).toFixed(2) : 0; };

    // A pick FACTORY: fresh state per simulation. o: { minBuy, exit: 'trend', stop: {dd, cool}, momMin, niMin, keepRank }
    const makePick = o => {
      const lvl = new Map(), peak = new Map(), cool = new Map(); let lastI = -1, held = new Set();
      return (rec, w) => {
        const i = rec.i;
        if (o.stop && i !== lastI) {   // roll the held positions' month-end levels forward over period i − 1
          for (const k of held) { const x = pret(k, i - 1); const v = (lvl.get(k) || 1) * (1 + (x == null ? 0 : x)); lvl.set(k, v); if (v > (peak.get(k) || 1)) peak.set(k, v); }
        }
        lastI = i;
        const g = gateAt(rec);
        const stopped = k => o.stop && held.has(k) && (lvl.get(k) || 1) / (peak.get(k) || 1) - 1 <= -o.stop.dd;
        const okMom = r => !(o.momMin != null && r.comps[5] != null && r.comps[5] < o.momMin);
        const okNi = r => !(o.niMin != null && r.f && r.f.x_niYoY != null && r.f.x_niYoY <= o.niMin);
        const cg = o.cloud ? (o.cloudGate ? ((cloudCov[o.cloud].get(rec.j) || 0) >= 0.5) : true) : false;
        const entry = r => (g ? g(r) : true) && (!cg || (r.f && r.f[o.cloud] === 1)) && (o.minBuy == null || r.c >= o.minBuy) && okMom(r) && okNi(r) && !(o.stop && (cool.get(r.k) || -1) > i) && !stopped(r.k);
        const exit = r => (o.exit === 'trend' && g ? g(r) : true) && okMom(r) && okNi(r) && !stopped(r.k);
        const tgt = _btHoldPickGate(rec.ranked, w, 10, o.keepRank || 25, 65, entry, exit, 25);
        if (o.stop) {
          for (const k of held) if (!tgt.has(k)) { if (stopped(k)) cool.set(k, i + o.stop.cool); lvl.delete(k); peak.delete(k); }
          for (const k of tgt.keys()) if (!held.has(k)) { lvl.set(k, 1); peak.set(k, 1); }
        }
        held = new Set(tgt.keys());
        return tgt;
      };
    };
    const run = (mk, o) => {
      const R2 = RR[mk];
      const sr = _btSimulate(P, i => R2[i], pret, makePick(o), 1, costPerSide); const st = _btSeriesStats(sr.rets, years, nComplete); const hv = _btHalfStats(sr.rets, days, s);
      // spells (fresh pick, same decisions) → losers / winners vs the Main equal-weight market
      const pick = makePick(o); let w = new Map(); const heldAt = [];
      for (let i = 0; i < P; i++) { const t = pick(R2[i], w); heldAt.push(new Set(t.keys())); w = t; }
      const spells = []; const open = new Map();
      const close = (k, i0, i1) => { const a = [], b = []; for (let i = i0; i <= i1; i++) { a.push(pret(k, i)); b.push(ewMain[i]); } spells.push({ k, i0, ex: prod(a) - prod(b) }); };
      for (let i = 0; i < P; i++) { for (const [k, i0] of [...open]) if (!heldAt[i].has(k)) { close(k, i0, i - 1); open.delete(k); } for (const k of heldAt[i]) if (!open.has(k)) open.set(k, i); }
      for (const [k, i0] of open) close(k, i0, P - 1);
      const base0 = out0 && out0[mk];
      let av = null; if (base0) { const L = base0.filter(x => x.ex <= -0.05), W = base0.filter(x => x.ex >= 0.05);
        av = { Lavoid: L.filter(x => !heldAt[x.i0].has(x.k)).length, nL: L.length, Wlost: W.filter(x => !heldAt[x.i0].has(x.k)).length, nW: W.length,
               Lt: L.filter(x => !heldAt[x.i0].has(x.k)).map(x => X.tk[x.k] + '@' + iso(recs[x.i0].day).slice(0, 7)) }; }
      const from = o.from || 0; const rr = sr.rets.slice(from); let cum = 1, pk = 1, dd = 0; for (const x of rr) { cum *= 1 + x; if (cum > pk) pk = cum; dd = Math.max(dd, 1 - cum / pk); }
      const yrsF = (days[days.length - 1] - days[from]) / 365.25; const fromStats = [r4(Math.pow(cum, 1 / yrsF) - 1), r4(dd)];
      return { fromStats, av, spells, rets: sr.rets, r: [r4(st.cagr), r4(hv.h1 && hv.h1.cagr), r4(hv.h2 && hv.h2.cagr), r4(st.maxDD), r4(mean(sr.invs || [])), r4(mean(sr.turns))],
        sp: [spells.length, spells.filter(x => x.ex <= -0.05).length, spells.filter(x => x.ex >= 0.05).length, r4(mean(spells.map(x => x.ex)))] };
    };
    let out0 = null;
    const base = { main: run('main', {}), all: run('all', {}) };
    out0 = { main: base.main.spells, all: base.all.spells };
    const out = { base: { main: base.main.r, all: base.all.r, spMain: base.main.sp, spAll: base.all.sp } };
    const add = (name, o) => { const m = run('main', o), a = run('all', o); const b = out.base;
      const pass = m.r[1] >= b.main[1] && m.r[2] >= b.main[2] && a.r[1] >= b.all[1] && a.r[2] >= b.all[2] && m.r[3] <= b.main[3] + 0.02;
      out[name] = { main: m.r, all: a.r, tMain: tt(m.rets, base.main.rets), tAll: tt(a.rets, base.all.rets), spMain: m.sp, spAll: a.sp, pass, avMain: m.av, fromMain: m.fromStats, fromAll: a.fromStats, from: o.from ? iso(recs[o.from].day) : null }; };
    add('F1 buy needs >= 65', { minBuy: 65 });
    add('F2 trend exit', { exit: 'trend' });
    add('F3 stop 15% cool 3', { stop: { dd: 0.15, cool: 3 } });
    add('F4 momentum >= 50', { momMin: 50 });
    add('F5 NI not down >= 15% y/y', { niMin: -0.15 });
    add('F6 keep rank <= 35', { keepRank: 35 });
    add('F7 cloud entry (S/R study)', { cloud: 'c_i9' });
    add('F7b cloud, 78-close need', { cloud: 'c78' });
    add('F7c cloud, 78-close need, coverage gate', { cloud: 'c78', cloudGate: true });
    add('F7d cloud 280-close need, coverage gate', { cloud: 'c_i9', cloudGate: true });
    for (const k of Object.keys({ c_k7: 1, c_k12: 1, c_k9now: 1, c_k9h: 1 })) { cloudCov[k] = new Map(recs.map(r => [r.j, r.ranked.length ? r.ranked.filter(x => x.f && x.f[k] != null).length / r.ranked.length : 0])); add('R7 ' + k, { cloud: k, cloudGate: true }); }
    { // per calendar year, card Main: base vs cloud78
      const b = run('main', {}), c = run('main', { cloud: 'c78', cloudGate: true }); const yr = {};
      recs.forEach((rec, i) => { const y = iso(rec.day).slice(0, 4); (yr[y] = yr[y] || [1, 1]); yr[y][0] *= 1 + b.rets[i]; yr[y][1] *= 1 + c.rets[i]; });
      out.years78 = Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, [r4(v[0] - 1), r4(v[1] - 1)]]));
      const last = RR.main[P - 1], top = last.ranked.slice(0, 25);
      out.today = { date: iso(last.day), above200: top.filter(r => r.f && r.f.above200 === 1).map(r => X.tk[r.k] + (r.f.c78 === 1 ? '+' : '-')) };
    }
    out.cloudCov = Object.fromEntries(['c_i9', 'c78'].map(q => [q, recs.slice(0, 12).map(r => [iso(r.day).slice(0, 7), +(cloudCov[q].get(r.j) || 0).toFixed(2), +(cov.get(r.j) || 0).toFixed(2)])]));
    // from the first month BOTH the 200-day rule and the 280-close cloud have readings for half the stocks
    const iBoth = recs.findIndex(r => (cov.get(r.j) || 0) >= 0.5 && (cloudCov.c_i9.get(r.j) || 0) >= 0.5);
    out.iBoth = iso(recs[iBoth].day);
    add('B base from both-gates date', { from: iBoth }); add('B cloud(old) from both-gates date', { cloud: 'c_i9', from: iBoth }); add('B cloud78 gated from both-gates date', { cloud: 'c78', cloudGate: true, from: iBoth });
    // robustness neighbours (reported; only read for candidates that pass)
    add('R F1 60', { minBuy: 60 }); add('R F1 70', { minBuy: 70 });
    add('R F3 stop 10%', { stop: { dd: 0.10, cool: 3 } }); add('R F3 stop 20%', { stop: { dd: 0.20, cool: 3 } }); add('R F3 stop 25%', { stop: { dd: 0.25, cool: 3 } });
    add('R F3 stop 15% cool 1', { stop: { dd: 0.15, cool: 1 } }); add('R F3 stop 15% cool 6', { stop: { dd: 0.15, cool: 6 } });
    add('R F4 40', { momMin: 40 }); add('R F4 60', { momMin: 60 });
    add('R F5 -10%', { niMin: -0.10 }); add('R F5 -25%', { niMin: -0.25 });
    add('R F6 30', { keepRank: 30 }); add('R F6 40', { keepRank: 40 });
    return out;
  };
})();
