// Run: node scripts/lab/method_lab.cjs --port 8871 --variant scripts/lab/tech_tools.js --out <scratch>/t.json (post = per-candidate results)
// TECHNICAL-TOOL STUDY (owner 2026-12-07: "test things other than momentum … convince me with numbers").
// Every candidate is computed POINT-IN-TIME from the same series momentum uses (_oppSeries: cleaned closes c,
// total-return closes tr, timestamps ts — a clone's series ends at its date t). Direction is fixed in advance:
// higher value = better; contrarian tools are defined with a minus sign (names *Low / rev*).
(function () {
  const DAY = 86400000;
  const memo = new WeakMap();
  function win(ts, tr, fromD, toD) {           // total return between (last − fromD days) and (last − toD days)
    const n = ts.length, last = _btMs(ts[n - 1]);
    const i0 = _btIdxAt(ts, last - fromD * DAY), i1 = toD ? _btIdxAt(ts, last - toD * DAY) : n - 1;
    if (i0 < 0 || (last - fromD * DAY) - _btMs(ts[i0]) > 10 * DAY || !(i1 > i0) || !(tr[i0] > 0) || !(tr[i1] > 0)) return null;
    return { v: tr[i1] / tr[i0] - 1, i0, i1 };
  }
  function sma(c, k, end) { if (end - k + 1 < 0) return null; let s = 0; for (let j = end - k + 1; j <= end; j++) { if (!(c[j] > 0)) return null; s += c[j]; } return s / k; }
  function ema(arr, k, from, to) { const a = 2 / (k + 1); let e = arr[from]; for (let j = from + 1; j <= to; j++) e = a * arr[j] + (1 - a) * e; return e; }
  function calc(h) {
    if (memo.has(h)) return memo.get(h);
    const o = {}; memo.set(h, o);
    const S = _oppSeries(h); if (!S) return o;
    const { c, ts, tr, n } = S; if (n < 60) return o;
    const px = c[n - 1]; if (!(px > 0)) return o;
    const last = _btMs(ts[n - 1]);
    // ── momentum family
    const m121 = win(ts, tr, 365, 30); if (m121) o.mom12_1 = m121.v;
    const m12 = win(ts, tr, 365, 0); if (m12) o.mom12 = m12.v;
    const m61 = win(ts, tr, 182, 30); if (m61) o.mom6_1 = m61.v;
    const m3 = win(ts, tr, 91, 0); if (m3) o.mom3 = m3.v;
    const m1 = win(ts, tr, 30, 0); if (m1) o.rev1m = -m1.v;
    if (m121) {                                   // quality of the 12-1 move: smoothness / risk-adjusted
      const r = []; for (let j = m121.i0 + 1; j <= m121.i1; j++) if (tr[j] > 0 && tr[j - 1] > 0) r.push(tr[j] / tr[j - 1] - 1);
      if (r.length >= 120) {
        const m = r.reduce((a, b) => a + b, 0) / r.length, sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252);
        if (sd > 0) o.riskAdjMom = m121.v / sd;
        const pos = r.filter(x => x > 0).length / r.length, neg = r.filter(x => x < 0).length / r.length;
        o.upDays = pos;
        o.smoothMom = Math.sign(m121.v) * (pos - neg);   // = −(Da, Gurun & Warachka "information discreteness")
      }
    }
    // ── 52-week range
    let hi = -Infinity, lo = Infinity, cnt = 0;
    for (let j = n - 1; j >= 0 && _btMs(ts[j]) > last - 365 * DAY; j--) { if (c[j] > 0) { if (c[j] > hi) hi = c[j]; if (c[j] < lo) lo = c[j]; cnt++; } }
    if (cnt >= 200) { o.near52hi = px / hi; o.near52lo = -(px / lo - 1); }
    // ── trend (moving averages)
    const s20 = sma(c, 20, n - 1), s50 = sma(c, 50, n - 1), s100 = sma(c, 100, n - 1), s200 = sma(c, 200, n - 1);
    if (s50) o.trend50 = px / s50 - 1;
    if (s200) { o.trend200 = px / s200 - 1; if (s50) o.goldenSpread = s50 / s200 - 1; }
    const s200b = sma(c, 200, n - 22); if (s200 && s200b) o.slope200 = s200 / s200b - 1;
    if (s20 && s50 && s100 && s200) o.trendCount = (px > s20) + (px > s50) + (px > s100) + (px > s200) + (s50 > s200) * 0.5;
    // ── oscillators (on the cleaned closes)
    if (n >= 300) {
      const from = n - 300;
      const e12 = [], e26 = []; let a12 = c[from], a26 = c[from]; const macd = [];
      for (let j = from; j < n; j++) { a12 = (2 / 13) * c[j] + (11 / 13) * a12; a26 = (2 / 27) * c[j] + (25 / 27) * a26; macd.push(a12 - a26); }
      let sig = macd[0]; for (let j = 1; j < macd.length; j++) sig = 0.2 * macd[j] + 0.8 * sig;
      o.macd = macd[macd.length - 1] / px;
      o.macdHist = (macd[macd.length - 1] - sig) / px;
    }
    if (n >= 120) {                               // Wilder RSI(14) seeded over the last 120 closes
      const from = n - 120; let g = 0, l = 0;
      for (let j = from + 1; j <= from + 14; j++) { const d = c[j] - c[j - 1]; if (d > 0) g += d; else l -= d; }
      g /= 14; l /= 14;
      for (let j = from + 15; j < n; j++) { const d = c[j] - c[j - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
      const rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      o.rsiTrend = rsi; o.rsiLow = -rsi;
    }
    if (s20) {
      let v = 0; for (let j = n - 20; j < n; j++) v += (c[j] - s20) ** 2; const sd = Math.sqrt(v / 20);
      if (sd > 0) { const b = (px - (s20 - 2 * sd)) / (4 * sd); o.bbTrend = b; o.bbLow = -b; }
    }
    // ── risk
    if (n >= 253) {
      const r = []; for (let j = n - 252; j < n; j++) if (tr[j] > 0 && tr[j - 1] > 0) r.push(tr[j] / tr[j - 1] - 1);
      if (r.length >= 200) { const m = r.reduce((a, b) => a + b, 0) / r.length; o.lowVol = -Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 252);
        const neg = r.filter(x => x < 0); o.lowDownVol = -Math.sqrt(neg.reduce((a, b) => a + b * b, 0) / Math.max(1, r.length) * 252); }
      let mx = -Infinity; for (let j = n - 21; j < n; j++) if (tr[j] > 0 && tr[j - 1] > 0) mx = Math.max(mx, tr[j] / tr[j - 1] - 1);
      if (Number.isFinite(mx)) o.lowMaxRet = -mx;
    }
    return o;
  }
  const KEYS = ['mom12_1', 'mom12', 'mom6_1', 'mom3', 'rev1m', 'riskAdjMom', 'upDays', 'smoothMom', 'near52hi', 'near52lo', 'trend50', 'trend200',
    'goldenSpread', 'slope200', 'trendCount', 'macd', 'macdHist', 'rsiTrend', 'rsiLow', 'bbTrend', 'bbLow', 'lowVol', 'lowDownVol', 'lowMaxRet'];
  window.__extraFactors = {};
  for (const k of KEYS) window.__extraFactors['x_' + k] = h => calc(h)[k];
  window.__extraFactors.x_technical = h => (typeof h.technical === 'number' ? h.technical : null);   // the dashboard's Technical score

  // Candidates for MOMENTUM'S SLOT in Combined (25 % weight, same 0–100 percentile scaling as momScore).
  const CANDS = {};
  for (const k of KEYS.concat(['technical'])) CANDS[k] = ['x_' + k];
  Object.assign(CANDS, {
    'mom12_1+near52hi': ['x_mom12_1', 'x_near52hi'], 'mom12_1+lowVol': ['x_mom12_1', 'x_lowVol'], 'mom12_1+trend200': ['x_mom12_1', 'x_trend200'],
    'mom12_1+smoothMom': ['x_mom12_1', 'x_smoothMom'], 'multiHorizon(3,6-1,12-1)': ['x_mom3', 'x_mom6_1', 'x_mom12_1'], 'mom12_1+rsiLow': ['x_mom12_1', 'x_rsiLow'],
    'mom12_1+technical': ['x_mom12_1', 'x_technical'],
  });
  window.__post = function (X, res) {
    const MI = WEIGHT_KEYS.indexOf('momentum');
    const w = X.curW;
    const slotted = (keys) => X.recs.map(rec => {
      const sc = keys.map(k => _momPctScores(rec.ranked.map(r => (r.f && typeof r.f[k] === 'number') ? r.f[k] : null)));
      const ranked = rec.ranked.map((r, q) => { const vals = sc.map(s => s[q]).filter(v => v != null);
        const comps = r.comps.slice(); comps[MI] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; return Object.assign({}, r, { comps }); });
      return Object.assign({}, rec, { ranked });
    });
    const pick = ev => { const o = {}; for (const s of ['top10', 'hold65', 'hold65t200', 'hold65t200Main', 'top10t200Main', 'top10M']) o[s] = ev[s] && { c: ev[s].c, h1: ev[s].h1, h2: ev[s].h2, dd: ev[s].dd, turn: ev[s].turn };
      for (const h of ['ic3', 'ic12']) o[h] = { all: ev[h].all && ev[h].all.m, h1: ev[h].h1 && ev[h].h1.m, h2: ev[h].h2 && ev[h].h2.m, t: ev[h].all && ev[h].all.t }; return o; };
    const out = { actual: pick(window.__evalW(X, w)) };
    // no momentum at all (slot empty → the other components only)
    out.none = pick(window.__evalW(Object.assign({}, X, { recs: X.recs.map(rec => Object.assign({}, rec, { ranked: rec.ranked.map(r => { const comps = r.comps.slice(); comps[MI] = null; return Object.assign({}, r, { comps }); }) })) }), w));
    out.cands = {};
    for (const [nm, keys] of Object.entries(CANDS)) out.cands[nm] = pick(window.__evalW(Object.assign({}, X, { recs: slotted(keys) }), w));
    // standalone: best fifth by the tool minus the average stock, next 3 / 12 months, per half
    let s = Math.floor(X.recs.length / 2); { const i = X.recs.findIndex(r => X.iso(r.day) >= X.splitISO); if (i > 0) s = i; }
    out.fifth = {};
    for (const k of Object.keys(window.__extraFactors)) {
      const o = {};
      for (const h of [3, 12]) { const per = X.recs.map(rec => { const rows = []; for (const r of rec.ranked) { const v = r.f && r.f[k]; const f = X.fwd(r.k, rec.j, h); if (typeof v === 'number' && f != null) rows.push([v, f]); }
          if (rows.length < 40) return null; rows.sort((a, b) => b[0] - a[0]); const top = rows.slice(0, Math.round(rows.length / 5)); const m = a => a.reduce((x, y) => x + y[1], 0) / a.length; return m(top) - m(rows); });
        const mean = a => { a = a.filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
        o['h' + h] = [mean(per), mean(per.slice(0, s)), mean(per.slice(s))]; }
      out.fifth[k] = o;
    }
    out.nDates = X.recs.length; out.split = X.splitISO;
    return out;
  };
})();
