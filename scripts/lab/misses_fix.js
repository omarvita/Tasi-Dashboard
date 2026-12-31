// D1 of misses_tests_prereg.md as a method_lab variant (put before misses.js): placeholder days out of the closes, gaps count their sessions. window.__D1 = share (default 0.30).
(function () {
  if (typeof _repDaysSet === 'function') return;   // in the page itself since v20261231d (_repKeep / _repBetween, days from the market job)
  const TH = window.__D1 || 0.30, iso = t => new Date((t > 1e11 ? t : t * 1000) + 3 * 36e5).toISOString().slice(0, 10), L = allData.filter(d => Array.isArray(d.closes) && Array.isArray(d.timestamps) && d.closes.length === d.timestamps.length && d.closes.length > 1);
  const M = L.map(d => new Map(d.timestamps.map((t, i) => [iso(t), d.closes[i]]))), cnt = {}; for (const m of M) for (const d of m.keys()) cnt[d] = (cnt[d] || 0) + 1;
  const D = Object.keys(cnt).filter(d => cnt[d] >= 20).sort(), bad = new Set(); const same = (a, z) => a > 0 && z > 0 && Math.abs(a / z - 1) < 1e-3;
  for (let i = 1; i < D.length; i++) for (let q = 1; q <= Math.min(8, i); q++) { let n = 0, e = 0; for (const m of M) { const a = m.get(D[i]), z = m.get(D[i - q]); if (a > 0 && z > 0) { n++; if (same(a, z)) e++; } } if (n >= 20 && e / n >= TH) { bad.add(D[i]); break; } }
  let cut = 0; L.forEach(d => { const c = d.closes, t = d.timestamps, keep = c.map((v, i) => { if (!bad.has(iso(t[i]))) return true; for (let q = 1; q <= 8 && i - q >= 0; q++) if (same(v, c[i - q])) return false; return true; }); const k = keep.filter(x => !x).length; if (k) { cut += k; d.closes = c.filter((v, i) => keep[i]); d.timestamps = t.filter((v, i) => keep[i]); } });
  const B = [...bad].map(d => Date.parse(d + 'T07:00:00Z')).sort((a, b) => a - b); window.__extraSess = (a, b) => B.reduce((s, x) => s + (x > a + 36e5 * 4 && x < b - 36e5 * 4 ? 1 : 0), 0);
  const src = _btCleanCloses.toString(), from = 'const sess = i => Math.max(1, Math.round((_btMs(timestamps[i]) - _btMs(timestamps[i - 1])) / _BT_DAY * 5 / 7));';
  if (!src.includes(from)) throw new Error('sess() changed'); window._btCleanCloses = (0, eval)('(' + src.replace(from, from.replace('Math.max(1,', 'Math.max(1 + window.__extraSess(_btMs(timestamps[i - 1]), _btMs(timestamps[i])),')) + ')');
  window.__D1info = { bad: [...bad].sort(), cut };
})();
