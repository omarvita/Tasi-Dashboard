// CAPITAL CHANGES seen as rewritten history (pure). After a rights issue / capital reduction Yahoo puts older closes on the new basis, days or months of them,
// often without listing a split, and its share count follows weeks later. The jump in the price series then moves or disappears, so the page could no longer
// see that the count is out of date (owner 2026-12-31: "I do not want to be surprised later on"). The market job compares each fresh download with the
// closes it stored last time: >= MIN_DAYS common days that all differ by one factor beyond the widest daily limit = a change of basis -> remembered in the
// snapshot as capChg: { "2110.SR": { d: first day traded on the new basis, f: new basis / old basis } } for KEEP_DAYS. The page's _capPending decides whether it still matters.
export const LIMIT = 1.31, MIN_DAYS = 5, KEEP_DAYS = 400, TOL = 0.02;
const dayOf = t => Math.floor((t > 1e11 ? t / 1000 : t) / 86400);
export function basisChange(prev, fresh) {
  if (!prev || !fresh || !Array.isArray(prev.t) || !Array.isArray(fresh.t)) return null;
  const old = new Map(prev.t.map((t, i) => [dayOf(t), prev.c[i]])), q = [];
  let last = 0; fresh.t.forEach((t, i) => { const o = old.get(dayOf(t)), n = fresh.c[i]; if (o > 0 && n > 0) { const r = n / o; if (r > LIMIT || r < 1 / LIMIT) { q.push(r); last = Math.max(last, dayOf(t)); } } });
  if (q.length < MIN_DAYS) return null;
  const s = q.slice().sort((a, b) => a - b), m = s[s.length >> 1];
  return q.filter(r => Math.abs(r / m - 1) <= TOL).length >= Math.max(MIN_DAYS, 0.8 * q.length) ? { f: m, last } : null;   // last: the newest rewritten day (the next one traded on the new basis)
}
// known: the previous block · splits: { tk: [[sec, num, den]] } — a split Yahoo lists explains the new basis (the page applies it to the share count itself)
export function capChanges(prevCloses, freshCloses, known, splits, nowMs) {
  const today = new Date(nowMs + 3 * 36e5).toISOString().slice(0, 10), out = {}, found = [];
  const listed = (k, f, d) => ((splits || {})[k] || []).some(s => Math.abs(s[0] * 1000 - d) < 60 * 864e5 && Math.abs(Math.log(f * s[1] / s[2])) < 0.35 * Math.abs(Math.log(f)));
  for (const [k, v] of Object.entries(known || {})) if (v && Date.parse(v.d) > nowMs - KEEP_DAYS * 864e5 && v.f > 0 && !listed(k, v.f, Date.parse(v.d))) out[k] = v;   // listed as a split later on: no longer ours
  for (const k of Object.keys(freshCloses || {})) {
    const b = basisChange(prevCloses && prevCloses[k], freshCloses[k]); if (!b) continue; const f = b.f;
    if (listed(k, f, nowMs) || listed(k, f, b.last * 864e5)) continue;
    if (out[k] && Math.abs(out[k].f / f - 1) < 0.1) continue;   // the rest of the same change: keep the first day
    const nx = freshCloses[k].t.map(dayOf).find(x => x > b.last);
    out[k] = { d: nx ? new Date(nx * 864e5).toISOString().slice(0, 10) : today, f: Math.round(f * 1e4) / 1e4 }; found.push(k);
  }
  return { block: out, found };
}

// SHARE COUNT BEHIND THE MARKET VALUE. On the day of a bonus issue / split Yahoo restates the prices but keeps multiplying them with the OLD number of shares
// for days or weeks (1833.SR 2026-12-31, 5 for 4: market value 20 % too low, so P/E too cheap). The count of every stock (cap / price, as Yahoo sends it) is
// remembered with the day it last changed: state { tk: [count, day of the last change, first day seen, ratio of that change] }. A listed split since the
// first day seen whose ratio has not shown up in the count yet -> factor for the cap. Ends by itself when Yahoo's count moves, at the latest after LAG_DAYS.
export const LAG_DAYS = 200;
export function shareLag(quotes, state, splits, freshCloses, nowMs) {
  const day = ms => new Date(ms + 3 * 36e5).toISOString().slice(0, 10), today = day(nowMs), out = {}, fix = {};
  for (const [k, v] of Object.entries(state || {})) if (!quotes[k]) out[k] = v;
  for (const [k, q] of Object.entries(quotes || {})) {
    const s0 = (state || {})[k]; if (!(q && q.mc > 0 && q.p > 0)) { if (s0) out[k] = s0; continue; }
    const n = q.mc / q.p, S = s0 ? s0.slice() : [n, today, today, null];
    if (s0 && Math.abs(n / s0[0] - 1) > 0.003) { S[3] = Math.round(n / s0[0] * 1e4) / 1e4; S[1] = today; S[0] = n; }
    S[0] = Math.round(S[0]); out[k] = S; let f = 1;
    for (const [sec, a, b] of (splits || {})[k] || []) {
      const r = a / b, ms = sec * 1000, d = day(ms); if (!(r > 0) || Math.abs(Math.log(r)) < 0.02 || ms < nowMs - LAG_DAYS * 864e5 || d > today || d < S[2]) continue;
      if (S[3] && S[1] >= day(ms - 10 * 864e5) && Math.abs(Math.log(S[3] / r)) < 0.35 * Math.abs(Math.log(r))) continue;   // the count has followed
      const F = freshCloses && freshCloses[k]; let c = null; if (F) F.t.forEach((t, i) => { if (day((t > 1e11 ? t : t * 1000)) < today) c = F.c[i]; });
      if (d === today && !(c > 0 && typeof q.c === 'number' && Math.abs(q.p / (1 + q.c / 100) / c - 1) < 0.03)) continue;   // the quote itself is not on the new basis yet
      f *= r;
    }
    if (f !== 1) fix[k] = Math.round(f * 1e6) / 1e6;
  }
  return { state: out, fix };
}
// THE CHECK AGAINST YAHOO, every run: all stored closes (5 years) against today's download. Yahoo's value always wins (closes_merge.mjs); here it is only counted
// and noted for the page (Settings): { at, n: stocks, days: closes compared, log: [[day, tk, closes corrected, median new / old]] of the last 30 days }.
export function yahooCheck(prevCloses, freshCloses, prevChk, nowMs) {
  const today = new Date(nowMs + 3 * 36e5).toISOString().slice(0, 10), T = Math.floor((nowMs + 3 * 36e5) / 864e5), log = ((prevChk && prevChk.log) || []).filter(x => Date.parse(x[0]) > nowMs - 30 * 864e5); let n = 0, days = 0;
  for (const [k, F] of Object.entries(freshCloses || {})) {
    const P = prevCloses && prevCloses[k]; if (!P || !P.t || !F || !F.t) continue; n++;
    const old = new Map(P.t.map((t, i) => [dayOf(t), P.c[i]])), q = [];
    F.t.forEach((t, i) => { const d = dayOf(t), o = old.get(d), v = F.c[i]; if (d > T - 3 || !(o > 0) || !(v > 0)) return; days++; if (Math.abs(v - o) > 0.011 && Math.abs(v / o - 1) > 0.005) q.push(v / o); });   // the last days: still moving
    if (q.length) log.push([today, k, q.length, Math.round(q.sort((a, b) => a - b)[q.length >> 1] * 1e4) / 1e4]);
  }
  return { at: nowMs, n, days, log: log.slice(-60) };
}
