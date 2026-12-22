// data/gold_long.json — monthly gold since 1968 (USD/oz, monthly AVERAGE) and US consumer prices, for the page's gold evaluator (_goldEval).
//   { v:1, updated, src, g:[['YYYY-MM', avg] …], cpi:[['YYYY-MM', index] …], cb:[['YYYY-MM', tonnes] …] (official gold holdings of the world, IMF,
//   about two months late, since 2026-12-23) } — one year per line. Only grows: a stored month is never changed or
// dropped; months after the last stored one are the average of that month's daily COMEX closes, added once the month is over. Pure (no I/O).
export const GOLD_LONG_V = 1, CPI_URL = 'https://raw.githubusercontent.com/datasets/cpi-us/main/data/cpiai.csv';
export const CB_URL = y => `https://api.imf.org/external/sdmx/2.1/data/IL/G001.RGV_REVS.FTO.M?startPeriod=${y}`;
// IMF SDMX XML (fine troy ounces) → [['YYYY-MM', tonnes] …] or null
export function parseImfGold(xml) {
  const out = []; for (const m of String(xml || '').matchAll(/<Obs ([^>]*)>/g)) { const p = (m[1].match(/TIME_PERIOD="(\d{4})-?M?(\d{2})"/) || []), v = +(m[1].match(/OBS_VALUE="([^"]+)"/) || [])[1]; const t = v * 31.1034768 / 1e6; if (p[1] && t > 20000 && t < 80000) out.push([`${p[1]}-${p[2]}`, +t.toFixed(1)]); }
  return out.length ? out.sort((a, b) => a[0] < b[0] ? -1 : 1) : null;
}
export function parseCpiCsv(txt) {
  const out = []; for (const l of String(txt || '').split(/\r?\n/).slice(1)) { const [d, v] = l.split(','); if (/^\d{4}-\d{2}-\d{2}$/.test(d || '') && +v > 5 && +v < 5000) out.push([d.slice(0, 7), +v]); }
  return out.length > 600 ? out : null;
}
// daily = { timestamps:[sec], closes:[USD/oz] }; nowISO 'YYYY-MM-DD'
export function updateGoldLong(prev, { daily, cpi, cb, nowISO }) {
  if (!prev || prev.v !== GOLD_LONG_V || !(prev.g || []).length || !(prev.cpi || []).length) return { file: prev || null, added: 0, cpiAdded: 0, cbAdded: 0 };
  const g = prev.g.slice(), c = prev.cpi.slice(), cur = nowISO.slice(0, 7), by = {};
  for (let i = 0; i < ((daily && daily.closes) || []).length; i++) { const v = daily.closes[i], m = new Date(daily.timestamps[i] * 1000).toISOString().slice(0, 7); if (v > 0 && m > g[g.length - 1][0] && m < cur) (by[m] = by[m] || []).push(v); }
  let added = 0, cpiAdded = 0; const next = m => { const y = +m.slice(0, 4), k = +m.slice(5, 7); return k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, '0')}`; };
  for (let m = next(g[g.length - 1][0]); m < cur; m = next(m)) { const a = by[m]; if (!a || a.length < 15) break; g.push([m, +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)]); added++; }   // no gap, and a (nearly) complete month
  for (const [m, v] of cpi || []) if (m > c[c.length - 1][0] && v / c[c.length - 1][1] > 0.9 && v / c[c.length - 1][1] < 1.15) { c.push([m, v]); cpiAdded++; }
  // holdings: new months are added; the last 12 stored months follow the IMF's revisions (countries report late), older ones stay; never a jump of 5 %+
  const h = (prev.cb || []).slice(); let cbAdded = 0, cbRev = 0;
  for (const [m, v] of h.length ? cb || [] : []) { const k = h.findIndex(x => x[0] === m); if (k >= h.length - 12 && k >= 0) { if (h[k][1] !== v && Math.abs(v / h[k][1] - 1) < 0.05) { h[k] = [m, v]; cbRev++; } } else if (m === next(h[h.length - 1][0]) && Math.abs(v / h[h.length - 1][1] - 1) < 0.05) { h.push([m, v]); cbAdded++; } }
  return { file: added || cpiAdded || cbAdded || cbRev ? { ...prev, updated: nowISO, g, cpi: c, ...(h.length ? { cb: h } : {}) } : prev, added, cpiAdded, cbAdded };
}
export function formatGoldLong(o) {
  const rows = a => { const L = []; a.forEach((x, i) => { const k = Math.floor(i / 12); (L[k] = L[k] || []).push(JSON.stringify(x)); }); return '[\n' + L.map(l => '    ' + l.join(',')).join(',\n') + '\n  ]'; };
  return '{\n' + Object.keys(o).map(k => `  ${JSON.stringify(k)}: ${k === 'g' || k === 'cpi' || k === 'cb' ? rows(o[k]) : JSON.stringify(o[k])}`).join(',\n') + '\n}\n';
}
