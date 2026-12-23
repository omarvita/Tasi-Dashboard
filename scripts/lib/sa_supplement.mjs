// Fill the quarters (and fields) Yahoo's timeseries lacks from StockAnalysis.com statement pages —
// fetched DIRECTLY by the GitHub runner (no CORS proxies), parsed without executing site code
// (sa_parse.mjs), and VERIFIED field-by-field against the periods both sources share before
// anything is used. Yahoo values are never overwritten: StockAnalysis only adds missing periods
// and fills null fields. Public company data only.
//
// Why: Yahoo's timeseries is weeks late for many Saudi companies (2026-12-01: Q3-2026 for only
// 66/245 stocks). StockAnalysis (S&P Global data) had Q3 for every behind stock tested; Argaam,
// Saudi Exchange and Mubasher block GitHub runners (202 bot page / 403).
import { extractFinancialData } from './sa_parse.mjs';

// dashboard field → candidate StockAnalysis keys, tried in order. The FIRST candidate that agrees
// with Yahoo on the shared periods is used for this stock (banks/insurers/REITs have own keys).
export const SA_MAP = {
  is: {
    revenue: ['revenue', 'revenueBank', 'revenueIns', 'revenueRE', 'revenueAsReported'],
    gross_profit: ['gp'],
    operating_income: ['opinc', 'opincIns', 'operatingIncomeRE', 'ebit'],
    net_income: ['netinccmn', 'netinc'],
    eps: ['epsBasic', 'epsdil'],
    ebitda: ['ebitda'],
    interest_expense: ['interestExpense', 'interestExpenseRE', 'netInterestExpenseRE'],
  },
  bs: {
    total_assets: ['assets'],
    total_liabilities: ['liabilities', 'liabilitiesBank', 'totalLiabilitiesIns', 'totalLiabilitiesRE'],
    total_equity: ['totalCommonEquity', 'equity'],
    cash_and_equivalents: ['cashneq'],
    long_term_debt: ['debtnc', 'longTermDebtBank', 'longTermDebtRE'],
    short_term_debt: ['currentPortDebt', 'debtc', 'currentPortLongTermDebtRE', 'shortTermDebtBank'],
    current_assets: ['assetsc'],
    current_liabilities: ['currentLiabilities'],
    ordinary_shares_number: ['sharesOutTotalCommon'],
  },
  cf: {
    operating_activities: ['ncfo'],
    investing_activities: ['ncfi'],
    financing_activities: ['ncff'],
    capital_expenditure: ['capex'],
    free_cash_flow: ['fcf'],
    dividends_paid: ['commonDividendCF'],
  },
};
// Yahoo reports InterestExpense as a positive number; StockAnalysis as negative.
const ABS = new Set(['interest_expense']);
const TOL = { eps: 0.06, ordinary_shares_number: 0.06 };   // per-share / share-count definitions vary slightly
const DEF_TOL = 0.03;
export const PAGES = { is: 'income-statement/', bs: 'balance-sheet/', cf: 'cash-flow-statement/' };

const ym = d => String(d || '').slice(0, 7);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const numAt = (fd, key, j) => { const a = fd?.[key]; const v = Array.isArray(a) ? a[j] : null; return typeof v === 'number' && Number.isFinite(v) ? v : null; };

// Fields whose StockAnalysis definition matches Yahoo's for almost every stock (probe 2026-12-03, 30 stocks:
// median difference ≤ 1% for 22–27 of them; the rest of the gaps were one-off restated quarters). EBITDA and
// short-term debt are NOT here: their definitions genuinely differ (EBITDA within 1% for 2 of 30 stocks;
// StockAnalysis short-term debt is often only the current part of long-term debt).
export const SAME_DEF = new Set(['revenue', 'net_income', 'eps', 'gross_profit', 'operating_income', 'interest_expense',
  'total_assets', 'total_liabilities', 'total_equity', 'cash_and_equivalents', 'long_term_debt', 'current_assets', 'current_liabilities',
  'ordinary_shares_number', 'operating_activities', 'investing_activities', 'financing_activities', 'capital_expenditure',
  'free_cash_flow', 'dividends_paid']);
const CORE_OF = { is: ['revenue', 'net_income'], bs: ['total_assets', 'total_equity'], cf: ['operating_activities'] };
// Rule version — stocks checked under an older rule get one re-pass (fetch_statements.mjs; only ever ADDS).
export const SA_RULES_V = 2;

// Compare one candidate key with Yahoo's field on shared periods.
function compare(fd, key, yBy, field) {
  let n = 0, bad = 0, worst = 0; const devs = [];
  for (let j = 0; j < fd.datekey.length; j++) {
    if (!isDate(fd.datekey[j])) continue;
    const y = yBy.get(ym(fd.datekey[j])); if (!y) continue;
    let a = numAt(fd, key, j); const b = y[field];
    if (a == null || b == null) continue;
    if (ABS.has(field)) a = Math.abs(a);
    if (field === 'ordinary_shares_number' && Math.abs(b) < 1000) continue;   // garbage share count
    n++;
    if (Math.abs(b) < 1) { if (Math.abs(a) >= 1) bad++; continue; }
    const dev = Math.abs(a - (ABS.has(field) ? Math.abs(b) : b)) / Math.abs(b);
    worst = Math.max(worst, dev); devs.push(dev);
    if (dev > (TOL[field] ?? DEF_TOL)) bad++;
  }
  return { n, bad, worst, devs };
}
// Agreement: STRICT = every shared value within tolerance; ROBUST (≥ 3 shared values) = typical (median) difference
// within tolerance AND ≥ 75% of shared values within 10% — so one restated / reclassified quarter no longer
// rejects a field whose definition clearly matches.
function agrees(c, field) {
  if (c.n >= 1 && c.bad === 0) return 'strict';
  if (c.n >= 3) {
    const s = [...c.devs].sort((x, z) => x - z), med = s[s.length >> 1];
    if (med <= (TOL[field] ?? DEF_TOL) && s.filter(x => x <= 0.10).length / s.length >= 0.75) return 'robust';
  }
  return null;
}

// Per field → { key, n, worst } for the first candidate that verifies, else { key:null, why }.
// Verified = ≥ 1 period where both sources have a value, and EVERY such period within tolerance.
// With no Yahoo rows at all (yArr empty) and `trustUnverified`, the first present candidate is used.
export function chooseKeys(fd, yArr, kind, trustUnverified = false) {
  const out = {};
  if (!fd?.datekey?.length) return out;
  const yBy = new Map((yArr || []).map(r => [ym(r.fiscal_date), r]));
  for (const [field, cands] of Object.entries(SA_MAP[kind])) {
    const present = cands.filter(k => Array.isArray(fd[k]) && fd[k].some(v => typeof v === 'number'));
    if (!present.length) { out[field] = { key: null, why: 'absent' }; continue; }
    if (!yArr?.length) { out[field] = trustUnverified ? { key: present[0], n: 0, worst: null, unverified: true } : { key: null, why: 'no Yahoo rows' }; continue; }
    let best = null;
    for (const k of present) {
      const c = compare(fd, k, yBy, field), how = agrees(c, field);
      if (how) { best = { key: k, n: c.n, worst: c.worst, how }; break; }
      if (!best || c.n > (best.n || 0)) best = { key: null, why: c.n ? `mismatch ${k} (${c.bad}/${c.n}, worst ${(c.worst * 100).toFixed(1)}%)` : 'no shared values', n: c.n };
    }
    out[field] = best.key ? best : { key: null, why: best.why, cand: present[0] };
  }
  // A figure Yahoo never reports for this stock (nothing to compare) is still taken when its definition matches
  // across stocks (SAME_DEF) AND this statement's core figures verified for this stock (same units/source).
  const coreOk = CORE_OF[kind].some(f => out[f]?.key);
  if (coreOk) for (const [f, v] of Object.entries(out)) {
    if (!v.key && v.why === 'no shared values' && SAME_DEF.has(f) && v.cand) out[f] = { key: v.cand, n: 0, worst: null, how: 'no-overlap' };
  }
  return out;
}

// Rows (newest first) from the chosen keys, in the dashboard's row shape for this statement.
export function rowsFromChosen(fd, chosen, kind) {
  const fields = Object.keys(SA_MAP[kind]);
  const rows = [];
  for (let j = 0; j < (fd?.datekey?.length || 0); j++) {
    const date = fd.datekey[j]; if (!isDate(date)) continue;
    const r = { fiscal_date: date }; let any = false;
    for (const f of fields) {
      const k = chosen[f]?.key; let v = k ? numAt(fd, k, j) : null;
      if (v != null && ABS.has(f)) v = Math.abs(v);
      r[f] = v; if (v != null) any = true;
    }
    if (any) rows.push(r);
  }
  return rows.sort((a, b) => b.fiscal_date.localeCompare(a.fiscal_date));
}

// Merge SA rows into Yahoo rows: fill nulls in shared periods, add periods Yahoo lacks.
// Yahoo's non-null values always win. Returns { rows, added:[dates], filled:n }.
export function mergeInto(yArr, saArr, cap) {
  if (!saArr?.length) return { rows: yArr || null, added: [], filled: 0 };
  const by = new Map((yArr || []).map(r => [ym(r.fiscal_date), { ...r }]));
  const added = []; let filled = 0;
  for (const s of saArr) {
    const k = ym(s.fiscal_date); const cur = by.get(k);
    if (cur) {
      for (const [f, v] of Object.entries(s)) if (f !== 'fiscal_date' && v != null && cur[f] == null) { cur[f] = v; filled++; }
      continue;
    }
    // New period: same row shape as Yahoo's rows (all keys present, nulls where unknown).
    const row = { fiscal_date: s.fiscal_date };
    for (const f of Object.keys(yArr?.[0] || {})) if (f !== 'fiscal_date') row[f] = null;
    for (const [f, v] of Object.entries(s)) if (f !== 'fiscal_date') row[f] = v;
    by.set(k, row); added.push(s.fiscal_date);
  }
  const rows = [...by.values()].sort((a, b) => (b.fiscal_date || '').localeCompare(a.fiscal_date || '')).slice(0, cap);
  const kept = new Set(rows.map(r => r.fiscal_date));
  return { rows, added: added.filter(d => kept.has(d)), filled };
}

// Figures taken from StockAnalysis for a statement that has NO Yahoo rows to verify against (only when the
// verified comparisons of the run agreed broadly — fetch_statements.mjs `trust`).
export const CORE = { is: ['revenue', 'net_income', 'eps'], bs: ['total_assets', 'total_liabilities', 'total_equity', 'cash_and_equivalents'], cf: ['operating_activities', 'investing_activities', 'financing_activities'] };

// One stock-period of the supplement. VERIFICATION uses ONLY this run's Yahoo download (`yahoo` =
// yahooFresh[t][period], rows straight from Yahoo's timeseries) — never the stored rows: those can hold values the
// supplement itself added on earlier runs, which then "verified" StockAnalysis against itself (strict 0 % match) and
// unlocked the extra-fields path (9634.SR: no Yahoo statements at all, yet gross profit / operating income / interest
// were added on a later run). The MERGE goes into the stored rows (`stored` = statements[t][period]; Yahoo values and
// everything already stored are never overwritten — mergeInto only adds periods and fills nulls). A statement with no
// Yahoo rows THIS run goes to `deferred` (core figures only, if the run's verification agreed broadly).
// → { period: {is,bs,cf} (new arrays where changed), added: [dates], filled, changed, deferred: [{kind, fd}],
//     checks: [{kind, field, key, how, why, n}] } — checks are Yahoo-vs-StockAnalysis comparisons only.
export function supplementPeriod(stored, yahoo, pages, cap) {
  const period = { is: stored?.is ?? null, bs: stored?.bs ?? null, cf: stored?.cf ?? null };
  const res = { period, added: [], filled: 0, changed: false, deferred: [], checks: [] };
  for (const kind of ['is', 'bs', 'cf']) {
    const fd = pages?.[kind]; if (!fd) continue;
    const yRef = yahoo?.[kind];
    if (!yRef?.length) { res.deferred.push({ kind, fd }); continue; }
    const chosen = chooseKeys(fd, yRef, kind);
    for (const [field, v] of Object.entries(chosen)) res.checks.push({ kind, field, key: v.key ?? null, how: v.how ?? null, why: v.why ?? null, n: v.n ?? 0 });
    if (!Object.values(chosen).some(v => v.key)) continue;
    const base = period[kind]?.length ? period[kind] : yRef;
    const m = mergeInto(base, rowsFromChosen(fd, chosen, kind), cap);
    period[kind] = m.rows;
    res.added.push(...m.added); res.filled += m.filled;
    if (m.added.length || m.filled) res.changed = true;
  }
  return res;
}
// A deferred statement (no Yahoo rows this run): CORE figures of StockAnalysis's first present key per field, merged
// into the stored rows (only adds periods / fills nulls — older stored periods are never dropped). → mergeInto result.
export function applyDeferred(storedRows, kind, fd, cap) {
  const chosen = chooseKeys(fd, null, kind, true);
  for (const f of Object.keys(chosen)) if (!CORE[kind].includes(f)) chosen[f] = { key: null, why: 'unverified, not a core figure' };
  const rows = rowsFromChosen(fd, chosen, kind);
  if (!rows.length) return { rows: storedRows || null, added: [], filled: 0 };
  return mergeInto(storedRows, rows, cap);
}

// Latest quarter whose results are due — mirrors the dashboard's latestExpectedQuarter()
// (quarter end + 45-day grace).
// half = true: a half-year filer (REITs, most Nomu companies) — only June and December count.
export function latestExpectedQuarter(now = Date.now(), half = false) {
  const cutoff = now - 45 * 864e5; const y = new Date(now).getUTCFullYear();
  for (let yr = y; yr >= y - 1; yr--) for (const md of half ? ['12-31', '06-30'] : ['12-31', '09-30', '06-30', '03-31']) {
    const q = `${yr}-${md}`; if (Date.parse(q + 'T00:00:00Z') <= cutoff) return q;
  }
  return null;
}
// Mirrors isAnnualDataStale(): from April the previous fiscal year is expected.
export function expectedFiscalYear(now = Date.now()) {
  const d = new Date(now); return (d.getUTCMonth() + 1) >= 4 ? d.getUTCFullYear() - 1 : d.getUTCFullYear() - 2;
}
// Does this company file half-years? Median spacing of ALL its interim rows (a REIT may have only balance sheets at the source).
export function filesHalfYears(entry) {
  const t = [...new Set(['is', 'bs', 'cf'].flatMap(k => (entry?.[k] || []).map(r => r?.fiscal_date)).filter(isDate))].sort().reverse().map(d => Date.parse(d)); if (t.length < 2) return false;
  const g = t.slice(1).map((x, i) => (t[i] - x) / 864e5).sort((a, b) => a - b); return g[g.length >> 1] > 150;
}
export function latestDate(entry) {
  let best = null;
  for (const k of ['is', 'bs', 'cf']) for (const r of entry?.[k] || []) if (isDate(r?.fiscal_date) && r.fiscal_date > (best || '')) best = r.fiscal_date;
  return best;
}
// A missing quarter among the last 2 years of a quarterly filer (TTM sums need consecutive quarters).
export function hasRecentGap(entry, now = Date.now()) {
  const ds = [...new Set((entry?.is || []).map(r => r.fiscal_date).filter(isDate))].sort().reverse()
    .filter(d => now - Date.parse(d) < 760 * 864e5);
  if (ds.length < 3) return false;
  const gaps = []; for (let i = 1; i < ds.length; i++) gaps.push((Date.parse(ds[i - 1]) - Date.parse(ds[i])) / 864e5);
  const med = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  return med < 120 && gaps.some(g => g > 100);   // quarterly filer with a hole
}

// StockAnalysis statement page URL for a Tadawul code ('4030'), period ('quarterly' | 'annual') and statement kind.
export function saPageUrl(code, period, kind) {
  return `https://stockanalysis.com/quote/tadawul/${code}/financials/${PAGES[kind]}${period === 'quarterly' ? '?p=quarterly' : ''}`;
}
// One statement page → parsed financialData (null when the page is missing / unparseable).
export async function fetchSaPage(code, period, kind, getText) {
  const html = await getText(saPageUrl(code, period, kind));
  return html ? extractFinancialData(html) : null;
}
export async function fetchSaPages(code, period, getText) {
  const out = {};
  for (const kind of Object.keys(PAGES)) out[kind] = await fetchSaPage(code, period, kind, getText);
  return out;
}
