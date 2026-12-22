// WHEN did each company's figures reach us? (review 2026-12-22) The backtest assumes every quarter is known 45 days after it ends and
// the annual report after 90; for Q3-2026 only 15 % of the Main-Market stocks were in the data by day 45 and 89 % by day 64. From now on the
// statements job writes down the day a period is FIRST SEEN with a profit or revenue figure, so a later backtest can use real dates.
//   data/statement_dates.json = { v: 1, since: 'YYYY-MM-DD', updated, stocks: { 'dddd.SR': { q: { '2026-12-31': '2027-02-10' }, a: { … } } } }
// Pure (no I/O). Never overwrites a date; only periods that ended within the last MAX_AGE_D days (an older period arriving late is a history
// backfill, not a publication). The job runs weekly, so a date can be up to 7 days late.
export const DATES_V = 1, MAX_AGE_D = 200;
const periods = e => { const s = new Set(); for (const r of (e && e.is) || []) if (r && /^\d{4}-\d{2}-\d{2}/.test(String(r.fiscal_date || '')) && (r.net_income != null || r.revenue != null)) s.add(String(r.fiscal_date).slice(0, 10)); return s; };
export function recordFirstSeen(prevDates, prevStatements, statements, todayISO) {
  const ok = prevDates && prevDates.v === DATES_V && prevDates.stocks;
  const out = { v: DATES_V, since: ok ? prevDates.since : todayISO, updated: todayISO, stocks: ok ? JSON.parse(JSON.stringify(prevDates.stocks)) : {} };
  const added = [];
  for (const [tk, st] of Object.entries(statements || {})) for (const [key, k] of [['quarterly', 'q'], ['annual', 'a']]) {
    const before = prevStatements ? periods(prevStatements[tk] && prevStatements[tk][key]) : null;
    if (!before || !(prevStatements[tk])) continue;   // no earlier run to compare with (first run / newly added stock)
    for (const d of periods(st && st[key])) {
      const age = (Date.parse(todayISO) - Date.parse(d)) / 864e5;
      if (before.has(d) || age < 0 || age > MAX_AGE_D || (out.stocks[tk] && out.stocks[tk][k] && out.stocks[tk][k][d])) continue;
      ((out.stocks[tk] = out.stocks[tk] || {})[k] = out.stocks[tk][k] || {})[d] = todayISO; added.push({ tk, k, d, days: Math.round(age) });
    }
  }
  return { dates: out, added };
}
