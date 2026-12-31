// CAPITAL CHANGES seen as rewritten history (pure). After a rights issue / capital reduction Yahoo puts older closes on the new basis, days or months of them,
// often without listing a split, and its share count follows weeks later. The jump in the price series then moves or disappears, so the page could no longer
// see that the count is out of date (owner 2026-12-31: "I do not want to be surprised later on"). The market job compares each fresh download with the
// closes it stored last time: >= MIN_DAYS common days that all differ by one factor beyond the widest daily limit = a change of basis -> remembered in the
// snapshot as capChg: { "2110.SR": { d: day it was seen, f: new basis / old basis } } for KEEP_DAYS. The page's _capPending decides whether it still matters.
export const LIMIT = 1.31, MIN_DAYS = 5, KEEP_DAYS = 400, TOL = 0.02;
const dayOf = t => Math.floor((t > 1e11 ? t / 1000 : t) / 86400);
export function basisChange(prev, fresh) {
  if (!prev || !fresh || !Array.isArray(prev.t) || !Array.isArray(fresh.t)) return null;
  const old = new Map(prev.t.map((t, i) => [dayOf(t), prev.c[i]])), q = [];
  fresh.t.forEach((t, i) => { const o = old.get(dayOf(t)), n = fresh.c[i]; if (o > 0 && n > 0) { const r = n / o; if (r > LIMIT || r < 1 / LIMIT) q.push(r); } });
  if (q.length < MIN_DAYS) return null;
  const s = q.slice().sort((a, b) => a - b), m = s[s.length >> 1];
  return q.filter(r => Math.abs(r / m - 1) <= TOL).length >= Math.max(MIN_DAYS, 0.8 * q.length) ? m : null;
}
// known: the previous block · splits: { tk: [[sec, num, den]] } — a split Yahoo lists explains the new basis (the page applies it to the share count itself)
export function capChanges(prevCloses, freshCloses, known, splits, nowMs) {
  const today = new Date(nowMs + 3 * 36e5).toISOString().slice(0, 10), out = {}, found = [];
  for (const [k, v] of Object.entries(known || {})) if (v && Date.parse(v.d) > nowMs - KEEP_DAYS * 864e5 && v.f > 0) out[k] = v;
  for (const k of Object.keys(freshCloses || {})) {
    const f = basisChange(prevCloses && prevCloses[k], freshCloses[k]); if (!f) continue;
    if (((splits || {})[k] || []).some(s => s[0] * 1000 > nowMs - KEEP_DAYS * 864e5 && Math.abs(Math.log(f * s[1] / s[2])) < 0.35 * Math.abs(Math.log(f)))) continue;
    if (out[k] && Math.abs(out[k].f / f - 1) < 0.1) continue;   // the rest of the same change: keep the first day
    out[k] = { d: today, f: Math.round(f * 1e4) / 1e4 }; found.push(k);
  }
  return { block: out, found };
}
