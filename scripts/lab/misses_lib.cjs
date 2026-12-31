// Shared by misses_report.cjs: loads the dump of misses.js, builds the episodes exactly as misses_prereg.md defines them.
const fs = require('fs');
const UP = 0.5, DOWN = -0.25, BUY = 65;
function load(f) {
  const p = JSON.parse(fs.readFileSync(f)).post, P = p.dates.length, KI = Object.fromEntries(p.K.map((k, i) => [k, i]));
  const at = p.rows.map(R => new Map(R.map(r => [p.tk[r[0]], { c: r[1], rk: r[2], a200: r[3], acl: r[4], px: r[5], comps: r[6], x: k => r[7][KI[k]] ?? null }])));
  const days = p.dates.concat([p.end]), move = (t, i, h) => { const j = Math.min(i + h, P), a = p.lv[t][i], z = p.lv[t][j]; return a > 0 && z > 0 && j > i ? z / a - 1 : null; };
  const main = p.tk.filter((t, k) => !p.nomu[k]), sec = Object.fromEntries(p.tk.map((t, k) => [t, p.sec[k]])), name = Object.fromEntries(p.tk.map((t, k) => [t, p.name[k]]));
  const mean = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, med = a => { a = a.filter(v => v != null && Number.isFinite(v)).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
  const ew = (i, h, f) => mean(main.filter(t => at[i].get(t)?.c != null && (!f || f(t))).map(t => move(t, i, h)));
  const get = (i, t) => i < P ? at[i].get(t) || null : null;
  // non-overlapping 12-month windows, largest move first; full = 12 months available
  const episodes = (test, sign, need) => { const out = []; for (const t of main) { const W = []; for (let i = 0; i <= P - 3; i++) { const g = get(i, t); if (!g || g.c == null || (need && !need(g))) continue; const m = move(t, i, 12); if (m != null && test(m)) W.push({ t, i, m, full: i + 12 <= P }); } W.sort((a, b) => sign * (b.m - a.m)); const u = []; for (const w of W) if (u.every(v => Math.abs(v.i - w.i) >= 12)) u.push(w); out.push(...u); } return out.sort((a, b) => sign * (b.m - a.m)); };
  return { p, P, at, days, move, main, sec, name, mean, med, ew, get, episodes };
}
module.exports = { load, UP, DOWN, BUY };
