// data/gold_long.json — monthly gold since 1968 (USD/oz, monthly AVERAGE) and US consumer prices, for the page's gold evaluator (_goldEval).
//   { v:1, updated, src, g:[['YYYY-MM', avg] …], cpi:[['YYYY-MM', index] …] } — one year per line. Only grows: a stored month is never changed or
// dropped; months after the last stored one are the average of that month's daily COMEX closes, added once the month is over. Pure (no I/O).
export const GOLD_LONG_V = 1, CPI_URL = 'https://raw.githubusercontent.com/datasets/cpi-us/main/data/cpiai.csv';
export function parseCpiCsv(txt) {
  const out = []; for (const l of String(txt || '').split(/\r?\n/).slice(1)) { const [d, v] = l.split(','); if (/^\d{4}-\d{2}-\d{2}$/.test(d || '') && +v > 5 && +v < 5000) out.push([d.slice(0, 7), +v]); }
  return out.length > 600 ? out : null;
}
// daily = { timestamps:[sec], closes:[USD/oz] }; nowISO 'YYYY-MM-DD'
export function updateGoldLong(prev, { daily, cpi, nowISO }) {
  if (!prev || prev.v !== GOLD_LONG_V || !(prev.g || []).length || !(prev.cpi || []).length) return { file: prev || null, added: 0, cpiAdded: 0 };
  const g = prev.g.slice(), c = prev.cpi.slice(), cur = nowISO.slice(0, 7), by = {};
  for (let i = 0; i < ((daily && daily.closes) || []).length; i++) { const v = daily.closes[i], m = new Date(daily.timestamps[i] * 1000).toISOString().slice(0, 7); if (v > 0 && m > g[g.length - 1][0] && m < cur) (by[m] = by[m] || []).push(v); }
  let added = 0, cpiAdded = 0; const next = m => { const y = +m.slice(0, 4), k = +m.slice(5, 7); return k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, '0')}`; };
  for (let m = next(g[g.length - 1][0]); m < cur; m = next(m)) { const a = by[m]; if (!a || a.length < 15) break; g.push([m, +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)]); added++; }   // no gap, and a (nearly) complete month
  for (const [m, v] of cpi || []) if (m > c[c.length - 1][0] && v / c[c.length - 1][1] > 0.9 && v / c[c.length - 1][1] < 1.15) { c.push([m, v]); cpiAdded++; }
  return { file: added || cpiAdded ? { ...prev, updated: nowISO, g, cpi: c } : prev, added, cpiAdded };
}
export function formatGoldLong(o) {
  const rows = a => { const L = []; a.forEach((x, i) => { const k = Math.floor(i / 12); (L[k] = L[k] || []).push(JSON.stringify(x)); }); return '[\n' + L.map(l => '    ' + l.join(',')).join(',\n') + '\n  ]'; };
  return '{\n' + Object.keys(o).map(k => `  ${JSON.stringify(k)}: ${k === 'g' || k === 'cpi' ? rows(o[k]) : JSON.stringify(o[k])}`).join(',\n') + '\n}\n';
}
