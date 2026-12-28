// TASI index history: real closes worked out from TradingView's own moving averages, estimates only for what is still unknown.
//
// Yahoo stopped serving index history in 2026; other free sources refuse GitHub's servers. TradingView's scanner gives only the last three bars, but
// also the index's simple moving averages in full precision, for 29 lengths, for today / one / two bars back, on days, weeks and months. When the
// average of n bars moves on by one bar, the newest close enters and the close of n bars ago leaves:
//     close(t − n) = close(t) − n × (SMAn(t) − SMAn(t − 1))
// and between two lengths m < n the sum of closes is known: n·SMAn − m·SMAm. That returns real closes to the hundredth (found 2026-12-28; checked on
// days with official closes). Nothing is replaced unless the derived closes of KNOWN days agree with ours, which also proves that both calendars are
// the same day for day. Days not reached yet are estimated from the constituents between the nearest real closes and listed in tasi.reconDays.
// Rule and test: scripts/lab/tasi_exact_prereg.md, results in tasi_exact_results.md. Tests: tests/tasi_exact.test.mjs.
const DAY = 86400, r2 = x => Math.round(x * 100) / 100, dayOf = t => Math.floor((t > 1e11 ? t / 1000 : t) / DAY), iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
export const TASI_SMA_N = [2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 20, 21, 25, 26, 30, 34, 40, 50, 55, 60, 75, 89, 100, 120, 144, 150, 200];   // the lengths the scanner knows
export const TASI_FRAMES = ['', '|1W', '|1M'];
export const tasiExactBody = f => ({ symbols: { tickers: ['TADAWUL:TASI'] }, columns: [0, 1, 2].flatMap(k => ['close', 'time', ...TASI_SMA_N.map(n => 'SMA' + n)].map(c => c + (k ? `[${k}]` : '') + f)) });

// PURE: one reply row (columns of tasiExactBody; weeks and months come with two bars only) → { t: [t0, t1, (t2)], back: Map(bars back → close) } | null
export function solveTasiFrame(d) {
  const W = TASI_SMA_N.length + 2; if (!Array.isArray(d) || d.length !== 3 * W) return null;
  const c = [0, 1, 2].map(k => d[k * W]), t = [0, 1, 2].map(k => d[k * W + 1]), a = (n, k) => d[k * W + 2 + TASI_SMA_N.indexOf(n)], ok = x => typeof x === 'number' && x > 0;
  if (![0, 1].every(k => ok(c[k]) && ok(t[k]))) return null; const K = ok(c[2]) && ok(t[2]) ? 3 : 2, B = new Map(c.slice(0, K).map((v, k) => [k, v])), put = (k, v) => { if (ok(v) && !B.has(k)) B.set(k, v); };
  for (const n of TASI_SMA_N) { if (ok(a(n, 0)) && ok(a(n, 1))) put(n, c[0] - n * (a(n, 0) - a(n, 1))); if (K === 3 && ok(a(n, 1)) && ok(a(n, 2))) put(n + 1, c[1] - n * (a(n, 1) - a(n, 2))); }
  for (let more = true; more;) {   // a stretch with one unknown close gives that close
    more = false;
    for (let k = 0; k < K; k++) for (let i = 0; i < TASI_SMA_N.length; i++) {
      const n = TASI_SMA_N[i], m = i ? TASI_SMA_N[i - 1] : 0; if (!ok(a(n, k)) || (m && !ok(a(m, k)))) continue;
      let sum = n * a(n, k) - (m ? m * a(m, k) : 0), u = -1, cnt = 0; for (let x = m + k; x < n + k; x++) if (B.has(x)) sum -= B.get(x); else { u = x; cnt++; }
      if (cnt === 1 && ok(sum)) { put(u, sum); more = true; }
    }
  }
  return { t: t.slice(0, K), back: new Map([...B].map(([k, v]) => [k, r2(v)])) };
}

// Days on which the market traded, from the stocks' closes. A day on which (almost) all stocks are "unchanged" is DOUBTFUL: Yahoo copies the day before
// both on a holiday (2026-05-28) and when it simply missed a trading day (2026-08-16, 2026-09-06). → { traded: Set, doubt: Set } of day numbers
export function marketDays(closes) {
  const n = new Map(), u = new Map();
  for (const s of Object.values(closes || {})) for (let i = 1; i < (s?.t || []).length; i++) { const d = dayOf(s.t[i]); n.set(d, (n.get(d) || 0) + 1); if (s.c[i] === s.c[i - 1]) u.set(d, (u.get(d) || 0) + 1); }
  const traded = new Set(), doubt = new Set(); for (const [d, k] of n) if (k >= 100) ((u.get(d) || 0) / k >= 0.9 ? doubt : traded).add(d);
  return { traded, doubt };
}

const KEY = { '': d => d, '|1W': d => Math.floor((d - 3) / 7), '|1M': d => { const x = new Date(d * 864e5); return x.getUTCFullYear() * 12 + x.getUTCMonth(); } }, NAME = { '': 'days', '|1W': 'weeks', '|1M': 'months' };   // weeks start on Sunday
// The derived closes of one frame put on a list of trading days, and how many of them agree with closes we know → { got: [[day, close]], known, good, ok }
function placeFrame(S, f, days, map, est, last) {
  const lastOf = new Map(); for (const d of days) lastOf.set(KEY[f](d), d); const bars = [...lastOf.keys()].sort((a, b) => a - b), i0 = bars.indexOf(KEY[f](dayOf(S.t[0]))), got = [];
  if (i0 > 0) for (const [b, v] of S.back) if (b > 0 && i0 - b >= 0) got.push([lastOf.get(bars[i0 - b]), v]); got.sort((a, b) => a[0] - b[0]);
  const known = got.filter(([d]) => map.has(d) && !est.has(d) && d < last - 4), good = known.filter(([d, v]) => Math.abs(map.get(d) - v) <= 0.05);   // the last days may still hold a price from before the close
  return { got, known: known.length, good: good.length, ok: known.length >= 8 && good.length >= 0.9 * known.length && known.slice(0, 3).every(x => good.includes(x)) };
}

// PURE: puts the calendar right (a doubtful day is in or out, whichever makes the known closes agree; missing trading days come in as "unknown"), replaces
// closes by derived real ones where the check passes, then estimates what is still unknown. frames = { '': row, '|1W': row, '|1M': row } (missing ones are
// skipped). → { tasi, log: [], exact, left }
export function repairTasi(tasi, frames, closes, quotes) {
  const log = []; if (!tasi?.timestamps?.length || tasi.timestamps.length < 100) return { tasi, log, exact: 0, left: 0 };
  const map = new Map(tasi.timestamps.map((t, i) => [dayOf(t), tasi.closes[i]])), at = new Map(tasi.timestamps.map(t => [dayOf(t), t])), est = new Set(tasi.reconDays || []), M = marketDays(closes), last = Math.max(...map.keys());
  const F = Object.fromEntries(TASI_FRAMES.map(f => [f, solveTasiFrame(frames?.[f])])), D0 = F[''], cal = new Set(map.keys()); if (D0) for (const t of D0.t) cal.add(dayOf(t));
  const from = est.size ? Math.min(...est) - 1 : last - 45; for (const d of M.traded) if (d >= from && d < last && !cal.has(d)) { cal.add(d); log.push(`${iso(d)} was missing`); }
  let days = [...cal].sort((a, b) => a - b); const holiday = new Set([...M.doubt].filter(d => !cal.has(d)));
  if (D0) {
    const Q = [...M.doubt].filter(d => d >= last - 320 && (est.has(d) || !map.has(d))).sort((a, b) => a - b).slice(-8), tries = Array.from({ length: 1 << Q.length }, (_, m) => m).sort((a, b) => bits(a) - bits(b));
    for (const m of tries) {   // fewest changes first
      const C = new Set(cal); Q.forEach((d, i) => { if (m >> i & 1) C.has(d) ? C.delete(d) : C.add(d); }); const L = [...C].sort((a, b) => a - b); if (!placeFrame(D0, '', L, map, est, last).ok) continue;
      Q.forEach((d, i) => { if (m >> i & 1) { if (C.has(d)) { holiday.delete(d); log.push(`${iso(d)} was a trading day`); } else { holiday.add(d); map.delete(d); est.delete(d); log.push(`${iso(d)} removed (no trading that day)`); } } }); days = L; break;
    }
  }
  const found = new Map(); let exact = 0;
  for (const f of TASI_FRAMES) { if (!F[f]) continue; const P = placeFrame(F[f], f, days, map, est, last); log.push(`averages by ${NAME[f]}: ${P.good} of ${P.known} known closes agree${P.ok ? `, ${P.got.length} real closes` : ', not used'}`); if (P.ok) for (const [d, v] of P.got) if (!found.has(d)) found.set(d, v); }
  const err = []; for (const [d, v] of found) { if (d === last) continue; if (est.has(d) && map.get(d) > 0) err.push(Math.abs(map.get(d) / v - 1)); if (est.has(d) || !map.has(d) || Math.abs(map.get(d) - v) > 0.05) exact++; map.set(d, v); est.delete(d); }
  if (err.length) log.push(`${err.length} estimates were off by ${pct(median(err))} (middle) and ${pct(Math.max(...err))} (largest)`);
  for (const d of est) map.delete(d); const R = estimate(map, days, closes, quotes, holiday, log), out = { ...tasi, timestamps: R.days.map(d => at.get(d) || d * DAY + 7 * 3600), closes: R.days.map(d => R.map.get(d)) }; delete out.reconDays; delete out.est;
  if (R.est.length) { out.reconDays = R.est; if (R.loo) out.est = R.loo; } return { tasi: out, log, exact, left: R.est.length };
}
const bits = m => { let n = 0; for (; m; m >>= 1) n += m & 1; return n; };
const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }, pct = x => (x * 100).toFixed(2) + ' %';

// ── Estimates between real closes ──────────────────────────────────────────────────────────────────────────────────────────────────────
// TASI is a (free-float) cap-weighted index of the stocks we have daily closes for. Free-float weights are not published here, so the daily return is
// modelled as r = bA·r(Aramco) + bX·r(cap-weighted rest), bA and bX fitted on recent days with real closes. Each stretch is pinned to the real closes
// on both sides (the rest is spread evenly), so it cannot drift away.
export function tasiReturnModel(closes, quotes, holiday = new Set()) {
  const shares = {}, byDay = {};
  for (const [tk, s] of Object.entries(closes || {})) {
    const q = quotes?.[tk]; if (!(q?.p > 0) || !(q?.mc > 0) || !s?.t?.length) continue;
    shares[tk] = q.mc / q.p;                         // constant-share assumption (fine over months)
    const m = new Map(); for (let i = 0; i < s.t.length; i++) if (s.c[i] > 0) { const d = dayOf(s.t[i]); if (!holiday.has(d)) m.set(d, s.c[i]); }
    byDay[tk] = m;
  }
  const allDays = [...new Set(Object.values(byDay).flatMap(m => [...m.keys()]))].sort((a, b) => a - b), comp = new Map();   // day → [r_aramco|null, r_rest|null] vs the previous trading day
  for (let k = 1; k < allDays.length; k++) {
    const a = allDays[k - 1], b = allDays[k]; let ra = null, num = 0, den = 0;
    for (const [tk, m] of Object.entries(byDay)) {
      const pa = m.get(a), pb = m.get(b); if (!(pa > 0) || !(pb > 0)) continue;
      const r = pb / pa - 1; if (Math.abs(r) > 0.3) continue;   // split / rights-issue glitch
      if (tk === '2222.SR') ra = r; else { const w = shares[tk] * pa; num += w * r; den += w; }
    }
    comp.set(b, [ra, den > 0 ? num / den : null]);
  }
  return { allDays, comp };
}
export function fitTasiBetas(tasiMap, model, fromDay) {
  let saa = 0, sax = 0, sxx = 0, sya = 0, syx = 0, n = 0; const td = [...tasiMap.keys()].sort((a, b) => a - b);
  for (let k = 1; k < td.length; k++) {
    const a = td[k - 1], b = td[k]; if (b < fromDay || b - a > 5) continue; const c = model.comp.get(b); if (!c || c[0] == null || c[1] == null) continue;
    const y = tasiMap.get(b) / tasiMap.get(a) - 1, [xa, xx] = c; saa += xa * xa; sax += xa * xx; sxx += xx * xx; sya += y * xa; syx += y * xx; n++;
  }
  const det = saa * sxx - sax * sax; if (n < 60 || Math.abs(det) < 1e-12) return null; return { bA: (sya * sxx - syx * sax) / det, bX: (syx * saa - sya * sax) / det, n };
}
const between = (map, A, B, seq, model, b) => {   // estimated closes of seq between the real days A and B
  const path = []; let l = map.get(A); for (const d of [...seq, B]) { const c = model.comp.get(d); l *= 1 + (c && c[1] != null ? b.bA * (c[0] ?? 0) + b.bX * c[1] : 0); path.push(l); }
  const drift = Math.log(map.get(B) / path[path.length - 1]); return seq.map((d, i) => r2(path[i] * Math.exp(drift * (i + 1) / (seq.length + 1))));
};
function estimate(real, days, closes, quotes, holiday, log) {
  const map = new Map(real), td = [...real.keys()].sort((a, b) => a - b), miss = days.filter(d => !real.has(d) && d > td[0] && d < td[td.length - 1]), done = () => ({ map, days: [...map.keys()].sort((a, b) => a - b), est: miss.filter(d => map.has(d)) }); if (!miss.length) return done();
  const model = tasiReturnModel(closes, quotes, holiday), b = fitTasiBetas(real, model, td[td.length - 1] - 730); if (!b) { log.push('not enough days to calibrate the estimates'); return done(); }
  for (let k = 1; k < td.length; k++) { const seq = miss.filter(d => d > td[k - 1] && d < td[k]); if (seq.length) between(real, td[k - 1], td[k], seq, model, b).forEach((v, i) => map.set(seq[i], v)); }
  // how good are they? stretches of consecutive real closes of the last year are estimated once as if they were unknown, as long as the longest gap left; the middle day (the worst one) counts
  const G = Math.max(...td.slice(1).map((d, i) => miss.filter(x => x > td[i] && x < d).length)), L = days.filter(d => d >= miss[0] - 250), e = []; for (let i = 1; i + G < L.length; i++) { const w = L.slice(i - 1, i + G + 1); if (!w.every(d => real.has(d))) continue; const seq = w.slice(1, -1), v = between(real, w[0], w[G + 1], seq, model, b), m = G >> 1; e.push(Math.abs(v[m] / real.get(seq[m]) - 1)); }
  log.push(`${miss.length} days still estimated (longest gap ${G}), model ${b.bA.toFixed(3)}·Aramco + ${b.bX.toFixed(3)}·rest (n=${b.n})`); const r = done(); if (e.length >= 10) { const s = e.sort((x, y) => x - y); r.loo = { mid: +(median(s) * 100).toFixed(2), p90: +(s[Math.floor(s.length * .9)] * 100).toFixed(2), n: s.length }; log.push(`test on ${s.length} known days: middle error ${r.loo.mid} %, 9 of 10 within ${r.loo.p90} %`); } return r;
}
