// Merge daily close histories BY TRADING DAY with the previous snapshot's (pure, no I/O) — used by
// scripts/fetch_market_data.mjs for every stock's `closes` and every `external` ETF series, and by the
// one-off scripts/restore_closes_from_git.mjs.
//
// WHY: Yahoo's spark (range=5y) is a rolling window that also drops days now and then (2026-11-15 vanished
// for every stock) and, after ~21:00 UTC, today's bar. Replacing the stored series with each fresh download
// lost those days for good, moved the first close forward ~1 day per day, and let night runs publish a
// snapshot whose last close was a day OLDER than the previous one (signals flipped back and forth).
//
// RULES (mergeCloseSeries):
//   • same trading day in both → the FRESH value wins (Yahoo's final close replaces an intraday one);
//   • a day only in the previous series is KEPT — leading days (older than Yahoo's window), interior days
//     (a day Yahoo dropped) and trailing days (newer than Yahoo's last bar). Interior days can be filtered with
//     opts.innerOk(day): the market job / restore keep an interior day only when Yahoo dropped it for MANY stocks
//     (glitchDays: ≥ GLITCH_SHARE of the fresh series spanning that day lack it — e.g. 2026-11-15, 233 of 246).
//     A bar Yahoo removed for ONE stock is respected: Yahoo shows a "today" bar for every stock during the day,
//     then deletes it where nothing traded (the history read 2026-11 → 12: of 199 such single-stock bars 170 were
//     the previous close repeated and 25 of the other 29 the exact midpoint of their neighbours — placeholders);
//     those are counted as `removed`, not kept;
//   • Yahoo's `close` is split-adjusted (not dividend-adjusted) and Yahoo REWRITES its history when it applies a
//     split. So the previous-only days are put on the fresh series' basis: the fresh/previous ratio is measured
//     on the overlapping days NEXT TO each previous-only day (up to WIN days on each side, median). Ratio ≈ 1
//     (within RATIO_TOL + rounding) → kept as stored; a consistent ratio ≠ 1 (a split Yahoo applied) → rescaled
//     by it; the two sides disagree (a split between them) or the overlap is noisy → the day is DROPPED and
//     reported, except trailing days (no fresh day after them), which are always kept so the LAST CLOSE DAY
//     NEVER MOVES BACKWARDS (asserted);
//   • no fresh series → the previous one is carried unchanged; no previous series → the fresh one.
// Days are UTC days of the timestamps (Yahoo stamps Tadawul bars at 07:00 UTC = the Riyadh day; US ETF bars at
// 13:30/14:30 UTC). Timestamps are stored as given (seconds in the snapshot).

export const DAY = 86400;
export const RATIO_TOL = 0.005;    // 0.5 %: a fresh/previous ratio further from 1 than this (+ rounding) = Yahoo rescaled history
export const ROUND_ABS = 0.01;     // both sources round closes to 2 decimals → ±0.01 SAR of ratio noise (÷ price)
export const WIN = 10;             // overlap days examined on each side of a previous-only day
const CONSISTENT_SHARE = 0.7;      // ≥ 70 % of a window within tolerance of its median = a consistent ratio
const MIN_N = 3;                   // fewer overlap days than this next to a day = too little evidence to rescale or drop it
export const GLITCH_SHARE = 0.25;  // a day missing from ≥ 25 % of the fresh series that span it = a Yahoo gap (normal: 2–10 %)
export const GLITCH_MIN_SERIES = 5;

const dayOf = t => Math.floor((t < 1e11 ? t : t / 1000) / DAY);
const r2 = x => Math.round(x * 100) / 100;

// { c:[], t:[] } → Map(day → [t, c]) of valid points (t > 0, c > 0, finite); a later point of the same day wins.
function dayMap(s) {
  const m = new Map();
  const c = s && Array.isArray(s.c) ? s.c : [], t = s && Array.isArray(s.t) ? s.t : [];
  for (let i = 0; i < Math.min(c.length, t.length); i++) {
    const ti = Number(t[i]), ci = Number(c[i]);
    if (ti > 0 && ci > 0 && Number.isFinite(ci) && Number.isFinite(ti)) m.set(dayOf(ti), [t[i], c[i]]);
  }
  return m;
}
function fromMap(m) {
  const days = [...m.keys()].sort((a, b) => a - b);
  return { c: days.map(d => m.get(d)[1]), t: days.map(d => m.get(d)[0]) };
}
const tolFor = price => RATIO_TOL + ROUND_ABS / Math.max(price, 1e-9);

// Median ratio of overlap points [a, b) and whether it is consistent (most points agree with it).
function windowRatio(ov, a, b) {
  const w = ov.slice(a, b);
  if (!w.length) return null;
  const qs = w.map(o => o.q).sort((x, y) => x - y);
  const m = qs[qs.length >> 1];
  const px = w.map(o => o.p).sort((x, y) => x - y)[w.length >> 1];
  const tol = tolFor(px);
  const within = w.filter(o => Math.abs(o.q / m - 1) <= tolFor(o.p)).length;
  return { m, n: w.length, tol, ok: within / w.length >= CONSISTENT_SHARE, one: Math.abs(m - 1) <= tol, few: w.length < MIN_N };
}

// Merge one series. prev / fresh: { c: [closes], t: [timestamps] } oldest → newest (either may be missing).
// opts.innerOk(day number) → false drops an interior previous-only day (counted as `removed`); opts.maxYears caps.
// → { c, t, info: { fresh, carried, keptLead, keptInner, keptTrail, removed, rescaled, factors, dropped, droppedDays,
//                    noisy, prevLast, freshLast, last } }   (days as YYYY-MM-DD in factors / droppedDays)
export function mergeCloseSeries(prev, fresh, opts = {}) {
  const P = dayMap(prev), F = dayMap(fresh);
  const info = { fresh: F.size, carried: false, keptLead: 0, keptInner: 0, keptTrail: 0, removed: 0, rescaled: 0, factors: [], dropped: 0, droppedDays: [], noisy: false,
                 prevLast: null, freshLast: null, last: null };
  const iso = d => new Date(d * DAY * 1000).toISOString().slice(0, 10);
  const lastDay = m => (m.size ? Math.max(...m.keys()) : null);
  info.prevLast = P.size ? iso(lastDay(P)) : null;
  info.freshLast = F.size ? iso(lastDay(F)) : null;
  if (!F.size) { info.carried = P.size > 0; const o = fromMap(P); info.last = info.prevLast; return trim({ ...o, info }, opts); }
  if (!P.size) { const o = fromMap(F); info.last = info.freshLast; return trim({ ...o, info }, opts); }
  // overlapping days, oldest first: ratio q = fresh / previous, p = the smaller price (rounding noise)
  const ov = [];
  for (const d of [...F.keys()].sort((a, b) => a - b)) {
    const pv = P.get(d); if (!pv) continue;
    const fv = F.get(d)[1];
    ov.push({ d, q: fv / pv[1], p: Math.min(fv, pv[1]) });
  }
  const out = new Map(F);
  const prevOnly = [...P.keys()].filter(d => !F.has(d)).sort((a, b) => a - b);
  const factorSeen = new Map();
  const ovDays = ov.map(o => o.d);
  const fFirst = Math.min(...F.keys()), fLast = lastDay(F);
  let k = 0;
  for (const d of prevOnly) {
    while (k < ovDays.length && ovDays[k] < d) k++;           // k = first overlap day after d
    // a side with fewer than MIN_N overlap days is no evidence either way → ignored
    const wl = k > 0 ? windowRatio(ov, Math.max(0, k - WIN), k) : null;
    const wr = k < ov.length ? windowRatio(ov, k, Math.min(ov.length, k + WIN)) : null;
    const left = wl && !wl.few ? wl : null, right = wr && !wr.few ? wr : null;
    const trailing = d > fLast;
    if (!trailing && d > fFirst && opts.innerOk && !opts.innerOk(d)) { info.removed++; continue; }   // Yahoo removed this stock's bar
    let s = null, kind;
    if (!left && !right) {                                     // (almost) no overlap next to it: too little evidence — keep as stored
      s = 1; kind = d < fFirst ? 'lead' : trailing ? 'trail' : 'inner'; info.noisy = true;
    } else if (!right || trailing) {                           // no overlap after it (newer than Yahoo's last bar): always kept
      kind = trailing ? 'trail' : 'inner';
      const w = left || right;
      if (w.ok && !w.one) s = w.m; else { s = 1; if (!w.ok) info.noisy = true; }
    } else if (!left) {                                        // older than Yahoo's window
      kind = 'lead';
      if (right.ok) s = right.one ? 1 : right.m;
      else if (right.one) { s = 1; info.noisy = true; }
      else info.noisy = true;                                  // noisy AND off 1 → cannot place it: drop
    } else {                                                   // a day Yahoo dropped inside its window
      kind = 'inner';
      const tol = Math.max(left.tol, right.tol);
      if (left.ok && right.ok && Math.abs(left.m / right.m - 1) <= tol) s = (left.one && right.one) ? 1 : right.m;
      else if (left.one && right.one) { s = 1; info.noisy = true; }
      else info.noisy = true;                                  // a split lies between the two sides: which one? → drop
    }
    if (s == null) { info.dropped++; if (info.droppedDays.length < 5) info.droppedDays.push(iso(d)); continue; }
    const [t0, c0] = P.get(d);
    if (Math.abs(s - 1) <= RATIO_TOL / 10) out.set(d, [t0, c0]);
    else {
      out.set(d, [t0, r2(c0 * s)]); info.rescaled++;
      const key = Math.round(s * 1e4) / 1e4; factorSeen.set(key, (factorSeen.get(key) || 0) + 1);
    }
    if (kind === 'lead') info.keptLead++; else if (kind === 'trail') info.keptTrail++; else info.keptInner++;
  }
  info.factors = [...factorSeen].map(([f, n]) => ({ f, n }));
  const o = fromMap(out);
  info.last = o.t.length ? iso(dayOf(o.t[o.t.length - 1])) : null;
  // invariant: the merged series never ends before the previous one (trailing days are always kept)
  if (info.prevLast && info.last < info.prevLast) throw new Error(`closes merge: last day moved back ${info.prevLast} → ${info.last}`);
  return trim({ ...o, info }, opts);
}

// Optional cap: keep only the last opts.maxYears of days (relative to the newest day).
function trim(res, opts) {
  if (!(opts && opts.maxYears > 0) || !res.t.length) return res;
  const minDay = dayOf(res.t[res.t.length - 1]) - Math.ceil(opts.maxYears * 365.25);
  let i = 0; while (i < res.t.length && dayOf(res.t[i]) < minDay) i++;
  if (!i) return res;
  return { c: res.c.slice(i), t: res.t.slice(i), info: { ...res.info, trimmed: i } };
}

// A tester for days (day numbers) that Yahoo dropped for MANY stocks: d is missing from ≥ GLITCH_SHARE of the series
// in `map` ({ tk: { c, t } }) whose first..last day spans it (needs ≥ GLITCH_MIN_SERIES spanning series). A day NO
// series has (2026-11-15 after Yahoo lost it everywhere) is 100 % missing. → { has(d), days() (the gap days seen) }.
export function glitchDays(map, share = GLITCH_SHARE, minSeries = GLITCH_MIN_SERIES) {
  const spans = [], count = new Map(), memo = new Map();
  for (const s of Object.values(map || {})) {
    const m = dayMap(s); if (!m.size) continue;
    const ds = [...m.keys()];
    spans.push([Math.min(...ds), Math.max(...ds)]);
    for (const d of ds) count.set(d, (count.get(d) || 0) + 1);
  }
  const has = d => {
    if (memo.has(d)) return memo.get(d);
    let span = 0; for (const [a, b] of spans) if (a <= d && d <= b) span++;
    const v = span >= minSeries && (span - (count.get(d) || 0)) / span >= share;
    memo.set(d, v); return v;
  };
  // gap days among the days some series has (the fully missing ones show up in days() once asked about)
  for (const d of count.keys()) has(d);
  return { has, days: () => [...memo].filter(([, v]) => v).map(([d]) => d).sort((a, b) => a - b) };
}

// Days on which Yahoo repeats old prices for the whole market (snapshot `repDays`, read by the page's _repKeep; rule and test: scripts/lab/misses_tests_prereg.md D1).
// A day counts when ≥ 30 % of the stocks with a close (at least 20) carry, within 0.1 %, their close of one and the same earlier day out of the 8 trading days
// before it. Normal days: 5 – 15 %. The newest day is never judged: during a session many stocks have not traded yet. Worked out from the whole history at
// every run, so a day leaves the list by itself when Yahoo corrects it. → ['YYYY-MM-DD', …]
export const REP_SHARE = 0.3, REP_MIN = 20, REP_BACK = 8;
export function repeatedDays(closes) {
  const day = t => Math.floor((t + 3 * 3600) / DAY), M = Object.values(closes || {}).filter(s => s?.c?.length && s.t?.length === s.c.length).map(s => new Map(s.t.map((t, i) => [day(t), s.c[i]])));
  const cnt = new Map(); for (const m of M) for (const d of m.keys()) cnt.set(d, (cnt.get(d) || 0) + 1);
  const D = [...cnt.keys()].filter(d => cnt.get(d) >= REP_MIN).sort((a, b) => a - b), out = [];
  for (let i = 1; i < D.length - 1; i++) for (let q = 1; q <= Math.min(REP_BACK, i); q++) {
    let n = 0, e = 0; for (const m of M) { const a = m.get(D[i]), z = m.get(D[i - q]); if (a > 0 && z > 0) { n++; if (Math.abs(a / z - 1) < 1e-3) e++; } }
    if (n >= REP_MIN && e / n >= REP_SHARE) { out.push(new Date(D[i] * DAY * 1000).toISOString().slice(0, 10)); break; }
  }
  return out;
}

// Merge a whole closes map ({ tk: { c, t } }) for the tickers of this run. Tickers missing from `fresh` keep
// their previous series (carried); tickers not in `tickers` are left out (dropped from the universe). An interior
// previous-only day is kept only on a market-wide Yahoo gap day of THIS download (glitchDays(freshMap)), unless
// opts.innerOk is given.
// → { closes, stats: { fresh, carried, keptLead, keptInner, keptTrail, removed, rescaled: [{tk, factors}], dropped:
//      [{tk, n, days}], noisy: [tk], trailStocks, firstDay, lastDays: {YYYY-MM-DD: n}, gapDays: [YYYY-MM-DD] } }
export function mergeClosesMap(prevMap, freshMap, tickers, opts = {}) {
  const closes = {};
  const gaps = glitchDays(freshMap);
  const o2 = { ...opts, innerOk: opts.innerOk || gaps.has };
  const stats = { fresh: 0, carried: 0, keptLead: 0, keptInner: 0, keptTrail: 0, removed: 0, rescaled: [], dropped: [], noisy: [], trailStocks: 0, firstDay: null, lastDays: {}, gapDays: [] };
  const list = tickers || [...new Set([...Object.keys(prevMap || {}), ...Object.keys(freshMap || {})])].sort();
  for (const tk of list) {
    const pv = prevMap && prevMap[tk], fr = freshMap && freshMap[tk];
    if (!pv && !fr) continue;
    const m = mergeCloseSeries(pv, fr, o2);
    if (!m.c.length) continue;
    closes[tk] = { c: m.c, t: m.t };
    const I = m.info;
    if (I.carried) stats.carried++; else if (I.fresh) stats.fresh++;
    stats.keptLead += I.keptLead; stats.keptInner += I.keptInner; stats.keptTrail += I.keptTrail; stats.removed += I.removed;
    if (I.keptTrail) stats.trailStocks++;
    if (I.rescaled) stats.rescaled.push({ tk, factors: I.factors });
    if (I.dropped) stats.dropped.push({ tk, n: I.dropped, days: I.droppedDays });
    if (I.noisy) stats.noisy.push(tk);
    const f = new Date(dayOf(m.t[0]) * DAY * 1000).toISOString().slice(0, 10);
    if (!stats.firstDay || f < stats.firstDay) stats.firstDay = f;
    if (I.last) stats.lastDays[I.last] = (stats.lastDays[I.last] || 0) + 1;
  }
  stats.gapDays = gaps.days().map(d => new Date(d * DAY * 1000).toISOString().slice(0, 10));
  return { closes, stats };
}

// `external` ETF entries use { closes, timestamps } — the same merge on that shape.
export function mergeExternalSeries(prevEntry, freshEntry, opts = {}) {
  const m = mergeCloseSeries(prevEntry ? { c: prevEntry.closes, t: prevEntry.timestamps } : null,
                             freshEntry ? { c: freshEntry.closes, t: freshEntry.timestamps } : null, opts);
  return { closes: m.c, timestamps: m.t, info: m.info };
}

// One log line for a merge (counts only — no holdings are ever named; tickers of rescaled / dropped series are
// public market data).
export function describeMerge(stats, label = 'Closes') {
  const parts = [`${label}: merged with the previous snapshot by trading day — ${stats.fresh} fresh from Yahoo, ${stats.carried} carried (no fresh series)`,
    `previous-only days kept: ${stats.keptLead} older than Yahoo's window, ${stats.keptInner} on market-wide Yahoo gap days, ${stats.keptTrail} after Yahoo's last bar (${stats.trailStocks} series)` +
      (stats.removed ? `; ${stats.removed} single-stock bars Yahoo removed not kept` : '')];
  if (stats.rescaled.length) parts.push(`rescaled (Yahoo applied a split): ${stats.rescaled.map(r => `${r.tk} ×${r.factors.map(f => f.f).join('/')}`).join(', ')}`);
  if (stats.dropped.length) parts.push(`dropped (ratio conflict/noise): ${stats.dropped.map(d => `${d.tk} ${d.n} (${d.days.join(' ')})`).join(', ')}`);
  if (stats.noisy.length) parts.push(`noisy overlap: ${stats.noisy.length} series`);
  if (stats.firstDay) parts.push(`first close ${stats.firstDay}`);
  const ld = Object.entries(stats.lastDays).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 3).map(([d, n]) => `${d} ×${n}`).join(', ');
  if (ld) parts.push(`last close days ${ld}`);
  return parts.join(' · ');
}

// ── One-off restore (scripts/restore_closes_from_git.mjs) ─────────────────────────────────────────────────────────
// Fill the days a snapshot `cur` lacks from an OLDER snapshot `old` (both full market snapshots): for every stock of
// `cur.closes` and every ETF of `cur.external`, `cur` plays "fresh" (its values always win) and `old` "previous", so
// only days missing in `cur` are added — rescaled / dropped by exactly the rules above. Mutates cur.closes /
// cur.external in place and accumulates into `acc` (create with newRestoreAcc()). Call it newest → oldest snapshot so
// a day comes from the newest snapshot that has it. Stocks only in `old` (no longer in the universe) are ignored.
// Interior days (inside the current series' span) are restored only on market-wide gap days of the ORIGINAL
// current file — newRestoreAcc(cur) computes them once, before anything is filled in.
export function newRestoreAcc(cur) {
  return { snaps: 0, stocks: {}, days: {}, ext: 0, rescaled: 0, dropped: 0, removed: 0, droppedStocks: {}, gaps: glitchDays(cur && cur.closes) };
}
export function fillFromOlderSnapshot(cur, old, acc) {
  if (!cur || !old || typeof old !== 'object') return acc;
  acc.snaps++;
  const innerOk = acc.gaps.has;
  const iso = t => new Date(dayOf(t) * DAY * 1000).toISOString().slice(0, 10);
  for (const [tk, s] of Object.entries(cur.closes || {})) {
    const o = old.closes && old.closes[tk];
    if (!o || !Array.isArray(o.t) || !o.t.length) continue;
    const have = new Set((s.t || []).map(dayOf));
    const m = mergeCloseSeries(o, s, { innerOk });
    acc.rescaled += m.info.rescaled; acc.dropped += m.info.dropped; acc.removed += m.info.removed;
    if (m.info.dropped) acc.droppedStocks[tk] = (acc.droppedStocks[tk] || 0) + m.info.dropped;
    const added = m.t.filter(t => !have.has(dayOf(t)));
    if (!added.length) continue;
    cur.closes[tk] = { ...s, c: m.c, t: m.t };
    acc.stocks[tk] = (acc.stocks[tk] || 0) + added.length;
    for (const t of added) { const d = iso(t); acc.days[d] = (acc.days[d] || 0) + 1; }
  }
  for (const [sym, e] of Object.entries(cur.external || {})) {
    const o = old.external && old.external[sym];
    if (!e || !o || !Array.isArray(o.timestamps) || !o.timestamps.length) continue;
    const before = (e.timestamps || []).length;
    const m = mergeExternalSeries(o, e);
    if (m.timestamps.length > before) { cur.external[sym] = { ...e, closes: m.closes, timestamps: m.timestamps }; acc.ext += m.timestamps.length - before; }
  }
  return acc;
}
// First close day (YYYY-MM-DD) over all stocks of a closes map, and the number of close points.
// Refill days Yahoo's spark feed dropped for a single stock from the daily OHLCV files (review 2026-12-22: ~2 % of real trading days
// were missing, and WHICH ones changed from run to run). closes = { tk: { c, t } } (not modified); fileOf(tk) → { t, c, v } or null.
// A day is added only strictly inside the stored series, with volume > 0 (a zero-volume bar is a placeholder, not a trade), and when
// the nearest stored day on each side has an OHLCV close within `tol` of the stored one (same split basis, no bad tick).
// → { closes, stats: { stocks, days, basis } } (basis = days refused because the neighbours disagree)
export function fillClosesFromOhlcv(closes, fileOf, { tol = 0.02 } = {}) {
  const out = {}, stats = { stocks: 0, days: 0, basis: 0 };
  for (const [tk, s] of Object.entries(closes || {})) {
    out[tk] = s;
    let f = null; try { f = fileOf(tk); } catch (e) { f = null; }
    if (!f || !Array.isArray(f.t) || !Array.isArray(f.c) || !Array.isArray(f.v) || !s?.t?.length) continue;
    const have = dayMap(s), days = [...have.keys()].sort((a, b) => a - b), o = new Map();
    for (let i = 0; i < f.t.length; i++) if (f.c[i] > 0) o.set(dayOf(f.t[i]), i);
    const okAt = d => { const i = o.get(d), v = have.get(d)[1]; return i == null ? null : Math.abs(f.c[i] / v - 1) <= tol + ROUND_ABS / v; };
    let added = 0;
    for (const [d, i] of o) {
      if (have.has(d) || !(f.v[i] > 0) || d <= days[0] || d >= days[days.length - 1]) continue;
      let lo = 0, hi = days.length; while (lo < hi) { const m = (lo + hi) >> 1; if (days[m] < d) lo = m + 1; else hi = m; }
      const side = (from, step) => { for (let k = from, n = 0; k >= 0 && k < days.length && n < 5; k += step, n++) { const r = okAt(days[k]); if (r != null) return r; } return null; };
      if (side(lo - 1, -1) !== true || side(lo, 1) !== true) { stats.basis++; continue; }
      have.set(d, [f.t[i], r2(f.c[i])]); added++;
    }
    if (added) { out[tk] = fromMap(have); stats.stocks++; stats.days += added; }
  }
  return { closes: out, stats };
}

export function closesSpan(closes) {
  let first = null, n = 0;
  for (const s of Object.values(closes || {})) {
    if (!s || !Array.isArray(s.t) || !s.t.length) continue;
    n += s.t.length;
    const f = new Date(dayOf(s.t[0]) * DAY * 1000).toISOString().slice(0, 10);
    if (!first || f < first) first = f;
  }
  return { first, n };
}
