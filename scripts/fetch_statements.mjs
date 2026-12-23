#!/usr/bin/env node
// Fetches financial statements (income/balance/cashflow, annual + quarterly) for
// every dashboard ticker from Yahoo's fundamentals-timeseries endpoint SERVER-SIDE
// (no CORS proxies) and writes data/statements_snapshot.json, served same-origin
// by GitHub Pages. Run DAILY by .github/workflows/statements-data.yml.
//
// Yahoo is weeks late for many Saudi companies, so stocks whose latest quarter is behind the
// latest due quarter (or that have a hole in the last 2 years, or a missing fiscal year) are then
// SUPPLEMENTED from StockAnalysis.com — every field verified against the periods both sources
// share before use, Yahoo values never overwritten (scripts/lib/sa_supplement.mjs). This is what
// the dashboard's "Retrieve All Financial Statements" button tried to do through CORS proxies.
//
// Row shapes mirror the dashboard's parseYahooTimeseries() exactly, so the
// browser can drop them straight into d.rawTwelveData and run
// applyDerivedMetrics() — TTM P/E, ROE, margins, growth — without any client
// fetch.
//
// Output:
// { generated, generatedISO,
//   statements: { "1010.SR": { annual: {is,bs,cf}, quarterly: {is,bs,cf} } },
//   carriedSince: { tk: ms },                                   (additive)
//   supplemented: { tk: { quarterly:[dates], annual:[dates], ts } },   periods added from StockAnalysis (additive)
//   saCheck: { tk: { ts, found } },                             last StockAnalysis check per stock (additive)
//   dataChecks: { v:1, ts, stats, flags: { tk: [ … ] } } }      automatic checks of each stock's NEWEST figures +
//                                                               StockAnalysis cross-check (additive, INFORMATION ONLY —
//                                                               schema in scripts/lib/stmt_checks.mjs)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPrevSnapshot, writeDataJSON } from './lib/data_crypto.mjs';
import { recordFirstSeen } from './lib/stmt_dates.mjs';
import { fetchSaPages, supplementPeriod, applyDeferred, latestExpectedQuarter, expectedFiscalYear, latestDate, filesHalfYears, hasRecentGap, SA_RULES_V, saPageUrl } from './lib/sa_supplement.mjs';
import { extractFinancialData } from './lib/sa_parse.mjs';
import { universeTickers, universeSectors } from './lib/universe.mjs';
import { checkAll, verifyFlags, figureSource, makePageGetter, DATA_CHECKS_V, fmtAmt } from './lib/stmt_checks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };

// Stocks found by the market-data job's automatic discovery (data/universe.json; missing / unreadable → none).
function readUniverse() {
  const p = join(ROOT, 'data', 'universe.json');
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { console.warn(`data/universe.json unreadable (${e.message}) — discovered stocks skipped this run`); return null; }
}
function extractTickers() {
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  const set = new Set(html.match(/\b\d{4}\.SR\b/g) || []);
  if (set.size < 50) throw new Error(`Only ${set.size} tickers extracted — parse problem?`);
  const page = set.size;
  for (const t of universeTickers(readUniverse())) set.add(t);
  if (set.size > page) console.log(`Tickers: ${page} in the dashboard's list + ${set.size - page} discovered (data/universe.json)`);
  return [...set].sort();
}
// Sector of each stock from the dashboard's own stock list ({t:"1010.SR",n:"…",s:"Banking",…}) — the data checks
// skip "net income > revenue" for banks and insurers.
function extractSectors() {
  const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
  const out = {}; const re = /\{t:"(\d{4}\.SR)",n:"[^"]*",s:"([^"]+)"/g; let m;
  while ((m = re.exec(html))) out[m[1]] = m[2];
  for (const [t, s] of Object.entries(universeSectors(readUniverse()))) if (!out[t]) out[t] = s;
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// History caps — must match the dashboard's STMT_QTR_MAX / STMT_ANNUAL_MAX so the
// snapshot accumulates a bounded but generous window (30y quarters / 40y annual) — never trims real history.
const STMT_QTR_MAX    = 120;
const STMT_ANNUAL_MAX = 40;

// Union freshly-fetched periods with the previous snapshot's by fiscal date so the
// snapshot ACCUMULATES history. Fresh data wins on field conflicts (restatements);
// older periods that fall outside the new fetch window are preserved.
function mergeStatementArr(fresh, prev, cap) {
  if (!fresh?.length && !prev?.length) return null;
  if (!fresh?.length) return prev.slice(0, cap);
  if (!prev?.length)  return fresh.slice(0, cap);
  const byDate = {};
  for (const r of prev)  { const k = (r.fiscal_date ?? '').slice(0, 7); if (k) byDate[k] = { ...r }; }
  for (const r of fresh) {
    const k = (r.fiscal_date ?? '').slice(0, 7); if (!k) continue;
    if (!byDate[k]) byDate[k] = { ...r };
    else for (const [kk, v] of Object.entries(r)) { if (v != null) byDate[k][kk] = v; }
  }
  return Object.values(byDate)
    .sort((a, b) => (b.fiscal_date ?? '').localeCompare(a.fiscal_date ?? ''))
    .slice(0, cap);
}

// Merge a fetched {annual,quarterly} statement set with the previous snapshot entry.
function mergeStatementEntry(fresh, prev) {
  if (!prev) return fresh;
  if (!fresh) return prev;
  const out = {};
  for (const period of ['annual', 'quarterly']) {
    const cap = period === 'quarterly' ? STMT_QTR_MAX : STMT_ANNUAL_MAX;
    const f = fresh[period], p = prev[period];
    if (!f && !p) continue;
    out[period] = {
      is: mergeStatementArr(f?.is, p?.is, cap),
      bs: mergeStatementArr(f?.bs, p?.bs, cap),
      cf: mergeStatementArr(f?.cf, p?.cf, cap),
    };
  }
  return out;
}

async function fetchJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (r.status === 404) { const e = new Error('HTTP 404'); e.permanent = true; throw e; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === tries - 1 || e.permanent) throw e;   // 404 won't fix itself — don't waste retries
      await sleep(2000 * (i + 1));
    }
  }
}

// Mirrors the dashboard's fetchYahooTimeseries metric list exactly.
function metricList(prefix) {
  return [
    `${prefix}TotalRevenue`, `${prefix}GrossProfit`, `${prefix}EBITDA`,
    `${prefix}OperatingIncome`, `${prefix}NetIncome`, `${prefix}BasicEPS`,
    `${prefix}TotalAssets`, `${prefix}TotalLiabilitiesNetMinorityInterest`,
    `${prefix}StockholdersEquity`, `${prefix}CashAndCashEquivalents`, `${prefix}LongTermDebt`,
    `${prefix}CurrentDebt`, `${prefix}CurrentDebtAndCapitalLeaseObligation`,
    // Working capital + share count (Piotroski current-ratio / dilution tests, current
    // ratio, market-cap history). Additive fields — old snapshots simply lack them.
    `${prefix}CurrentAssets`, `${prefix}CurrentLiabilities`,
    `${prefix}OrdinarySharesNumber`, `${prefix}ShareIssued`,
    `${prefix}OperatingCashFlow`, `${prefix}InvestingCashFlow`, `${prefix}FinancingCashFlow`,
    `${prefix}CapitalExpenditure`, `${prefix}FreeCashFlow`, `${prefix}CashDividendsPaid`,
    `${prefix}DepreciationAndAmortization`, `${prefix}InterestExpense`,
    // Selling, general & administrative costs (2026-12-06, Buffett "SG&A < 30 % of gross profit"). Additive field `sga`.
    `${prefix}SellingGeneralAndAdministration`,
    // Ordinary shareholders' share (2026-12-05): bank Tier-1 sukuk / perpetual instruments (e.g. SEC's government
    // mudaraba) sit inside NetIncome and StockholdersEquity; minority interests are consolidated into EBITDA / FCF.
    // Additive fields — the dashboard falls back to the totals when a row lacks them.
    `${prefix}NetIncomeCommonStockholders`, `${prefix}CommonStockEquity`, `${prefix}MinorityInterest`,
  ].join(',');
}

// Mirrors the dashboard's parseYahooTimeseries() — same field names, same row order.
function parseTimeseries(data, period) {
  const prefix = period === 'quarterly' ? 'quarterly' : 'annual';
  const result = data?.timeseries?.result;
  if (!result || !Array.isArray(result)) return null;
  const byDate = {};
  for (const series of result) {
    const metricKey = series?.meta?.type?.[0];
    if (!metricKey) continue;
    const entries = series[metricKey];
    if (!Array.isArray(entries)) continue;
    const stripped = metricKey.replace(new RegExp(`^${prefix}`, 'i'), '');
    const fieldName = (
      stripped === 'EBITDA' ? 'ebitda' :
      stripped === 'CashDividendsPaid' ? 'cashDividendsPaid' :
      stripped.charAt(0).toLowerCase() + stripped.slice(1)
    );
    for (const entry of entries) {
      if (!entry) continue;
      const date = entry.asOfDate;
      if (!date) continue;
      if (!byDate[date]) byDate[date] = { fiscal_date: date };
      byDate[date][fieldName] = entry.reportedValue?.raw ?? null;
    }
  }
  const limit = period === 'quarterly' ? STMT_QTR_MAX : STMT_ANNUAL_MAX;
  const dates = Object.keys(byDate).sort().reverse().slice(0, limit);
  if (!dates.length) return null;
  const rows = dates.map(d => byDate[d]);
  const is = rows.some(r => r.totalRevenue != null || r.netIncome != null) ? rows.map(r => ({
    fiscal_date: r.fiscal_date, revenue: r.totalRevenue ?? null,
    gross_profit: r.grossProfit ?? null,
    ebitda: r.ebitda ?? ((r.operatingIncome != null && r.depreciationAndAmortization != null)
      ? r.operatingIncome + Math.abs(r.depreciationAndAmortization) : null),
    operating_income: r.operatingIncome ?? null, net_income: r.netIncome ?? null,
    net_income_common: r.netIncomeCommonStockholders ?? null,
    eps: r.basicEPS ?? null,
    interest_expense: r.interestExpense ?? null,
    sga: r.sellingGeneralAndAdministration ?? null,
  })) : null;
  const bs = rows.some(r => r.totalAssets != null) ? rows.map(r => ({
    fiscal_date: r.fiscal_date, total_assets: r.totalAssets ?? null,
    total_liabilities: r.totalLiabilitiesNetMinorityInterest ?? null,
    total_equity: r.stockholdersEquity ?? null,
    common_equity: r.commonStockEquity ?? null,
    minority_interest: r.minorityInterest ?? null,
    cash_and_equivalents: r.cashAndCashEquivalents ?? null,
    long_term_debt: r.longTermDebt ?? null,
    short_term_debt: r.currentDebt ?? r.currentDebtAndCapitalLeaseObligation ?? null,
    current_assets: r.currentAssets ?? null,
    current_liabilities: r.currentLiabilities ?? null,
    // Share COUNT (not SAR). OrdinarySharesNumber excludes treasury shares; ShareIssued
    // (includes them) is only a fallback when Yahoo omits the plain line.
    ordinary_shares_number: r.ordinarySharesNumber ?? r.shareIssued ?? null,
  })) : null;
  const cf = rows.some(r => r.operatingCashFlow != null) ? rows.map(r => ({
    fiscal_date: r.fiscal_date, operating_activities: r.operatingCashFlow ?? null,
    investing_activities: r.investingCashFlow ?? null,
    financing_activities: r.financingCashFlow ?? null,
    capital_expenditure: r.capitalExpenditure ?? null,
    free_cash_flow: r.freeCashFlow ?? null,
    dividends_paid: r.cashDividendsPaid ?? null,
  })) : null;
  if (!is && !bs && !cf) return null;
  return { is, bs, cf };
}

async function fetchStatement(ticker, period) {
  const prefix = period === 'quarterly' ? 'quarterly' : 'annual';
  const url = `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(ticker)}?type=${metricList(prefix)}&period1=1388534400&period2=1900000000`;
  const st = yahooStatus[ticker] || (yahooStatus[ticker] = {});
  try {
    const data = await fetchJSON(url);
    const rows = parseTimeseries(data, period);
    st[period] = rows ? 'ok' : 'empty';
    return rows;
  } catch (e) {
    // Was swallowed silently — tally reasons so a broken Yahoo endpoint shows up in the log.
    const k = String(e?.message || e).slice(0, 80); fetchErrors[k] = (fetchErrors[k] || 0) + 1;
    st[period] = e?.permanent ? 'empty' : 'fail';     // 404 = Yahoo has nothing for it; anything else = try again next run
    return null;
  }
}
const fetchErrors = {};
// ticker → { annual, quarterly }: 'ok' (rows downloaded) | 'empty' (Yahoo has none) | 'fail' (request failed this run)
const yahooStatus = {};

// ── main ──
const tickers = extractTickers();
console.log(`Tickers: ${tickers.length}`);

// Previous snapshot — keep a ticker's last good statements when this run fails for it. Plain JSON or, once data
// encryption is switched on, an encrypted envelope (DATA_KEY). Missing → null (first run); a file that EXISTS but
// cannot be parsed, or an encrypted one that cannot be opened, STOPS the run (carried statements / StockAnalysis
// history must never be dropped — the job fails and files an issue).
const prevSnap = readPrevSnapshot(join(ROOT, 'data', 'statements_snapshot.json'));

const statements = {};
const yahooFresh = {};     // ticker → this run's Yahoo download (before merging) — tells the data checks where a figure came from
const carriedSince = {};   // ticker → ms since its statements stopped refreshing (additive field)
let ok = 0, carried = 0, failed = 0;
const CONCURRENCY = 4;
for (let i = 0; i < tickers.length; i += CONCURRENCY) {
  const batch = tickers.slice(i, i + CONCURRENCY);
  await Promise.all(batch.map(async t => {
    const [annual, quarterly] = await Promise.all([
      fetchStatement(t, 'annual'),
      fetchStatement(t, 'quarterly'),
    ]);
    if (annual || quarterly) {
      const fresh = {};
      if (annual) fresh.annual = annual;
      if (quarterly) fresh.quarterly = quarterly;
      yahooFresh[t] = fresh;
      // Accumulate against the previous snapshot so older periods aren't dropped. A COPY of the fresh rows: the
      // supplement later replaces statements[t][period][kind]; yahooFresh must stay exactly Yahoo's download (the
      // StockAnalysis verification and the data checks' figure source read it).
      statements[t] = mergeStatementEntry(JSON.parse(JSON.stringify(fresh)), prevSnap?.statements?.[t]);
      ok++;
    } else if (prevSnap?.statements?.[t]) {
      statements[t] = prevSnap.statements[t];
      carried++;
      carriedSince[t] = prevSnap?.carriedSince?.[t] || Date.now();   // when it LAST failed to refresh
    } else {
      failed++;
    }
  }));
  if ((i / CONCURRENCY) % 10 === 0) console.log(`  ${Math.min(i + CONCURRENCY, tickers.length)}/${tickers.length}…`);
  await sleep(500);
}

console.log(`Statements: ${ok} fetched · ${carried} carried from previous snapshot · ${failed} unavailable`);
if (Object.keys(fetchErrors).length) console.warn('Fetch errors:', JSON.stringify(fetchErrors));
const longCarried = Object.entries(carriedSince).filter(([, ts]) => Date.now() - ts > 60 * 864e5).map(([t]) => t);
if (longCarried.length) console.warn(`Statements not refreshed for >60 days (${longCarried.length}): ${longCarried.join(', ')}`);
const yahooBroken = ok < tickers.length * 0.3;
if (yahooBroken) console.warn(`Only ${ok}/${tickers.length} fetched from Yahoo — keeping the previous snapshot's Yahoo data`);

// ── StockAnalysis fetcher, shared by the supplement and the data checks: ≤ ~1 request/second, 6 failures in a row
// stop all StockAnalysis requests for this run. Every URL's outcome is kept (ok / 404 / fail) and every parsed page
// is cached (SA.pages, "code|period" → {is,bs,cf}) so the data checks reuse what the supplement already fetched.
const SA = { aborted: false, consecFail: 0, lastReq: 0, status: new Map(), pages: new Map() };
async function saGetText(url) {
  if (SA.aborted) { SA.status.set(url, 'fail'); return null; }
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = SA.lastReq + 1100 - Date.now(); if (wait > 0) await sleep(wait);   // ≤ ~1 request/second
    SA.lastReq = Date.now();
    try {
      const r = await fetch(url, { headers: { ...UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { await sleep(20000); continue; }
      if (r.status === 404) { SA.consecFail = 0; SA.status.set(url, '404'); return null; }     // stock not covered — not a block
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      SA.consecFail = 0; SA.status.set(url, 'ok'); return await r.text();
    } catch (e) {
      const k = 'SA ' + String(e?.message || e).slice(0, 60); fetchErrors[k] = (fetchErrors[k] || 0) + 1;
    }
  }
  SA.status.set(url, 'fail');
  if (++SA.consecFail >= 6 && !SA.aborted) { SA.aborted = true; console.warn('StockAnalysis: 6 failures in a row — stopping StockAnalysis requests for this run'); }
  return null;
}

// ── StockAnalysis supplement ──
const supplemented = { ...(prevSnap?.supplemented || {}) };
const saCheck = { ...(prevSnap?.saCheck || {}) };
const sa = await supplementFromStockAnalysis();
if (yahooBroken && !sa.changed) {
  console.error('Yahoo failed and nothing new from StockAnalysis — refusing to overwrite snapshot');
  process.exit(1);
}

async function supplementFromStockAnalysis() {
  const res = { checked: 0, periodsAdded: 0, fieldsFilled: 0, changed: false, aborted: false };
  if (process.env.SA_SUPPLEMENT === '0') { console.log('StockAnalysis supplement: disabled'); return res; }
  const now = Date.now(), expQ = latestExpectedQuarter(now), expH = latestExpectedQuarter(now, true), expFY = expectedFiscalYear(now);
  const todo = [];
  // One-time HISTORY backfill: every stock gets one full pass (quarterly + annual) that adds the older
  // periods StockAnalysis has (≈ 20 quarters / 5 fiscal years) — at most HIST_PER_RUN stocks per run, so the
  // whole list is done within a few daily runs. Only adds; never replaces (mergeInto).
  const HIST_PER_RUN = +(process.env.SA_HIST_PER_RUN || 100);
  let histBudget = HIST_PER_RUN;
  for (const t of tickers) {
    const e = statements[t] || {};
    const q = !e.quarterly || !(latestDate(e.quarterly) >= (filesHalfYears(e.quarterly) ? expH : expQ)) || hasRecentGap(e.quarterly, now);
    const aL = latestDate(e.annual); const a = !aL || +aL.slice(0, 4) < expFY;
    const c = saCheck[t];
    const histDue = !c?.hist || (c.v || 1) < SA_RULES_V;   // never done, or done under an older verification rule
    // Polite: a stock already checked recently waits — 18 h if the last check found something, 3 days if not.
    const recent = c && now - c.ts < (c.found ? 18 * 36e5 : 3 * 864e5);
    if ((q || a) && !recent) { todo.push({ t, periods: histDue ? ['quarterly', 'annual'] : [q && 'quarterly', a && 'annual'].filter(Boolean), hist: histDue }); continue; }
    if (histDue && histBudget > 0) { histBudget--; todo.push({ t, periods: ['quarterly', 'annual'], hist: true }); }
  }
  const nHist = todo.filter(x => x.hist).length, histLeft = tickers.filter(t => !saCheck[t]?.hist || (saCheck[t].v || 1) < SA_RULES_V).length - nHist;
  console.log(`StockAnalysis supplement: latest due quarter ${expQ}, fiscal year ${expFY} · ${todo.length} stocks to check (${nHist} with the one-time history backfill; ${Math.max(0, histLeft)} left for later runs)`);
  if (!todo.length) return res;

  const ver = {};           // field → {ok, mismatch}   (StockAnalysis vs THIS RUN's Yahoo download only)
  const howN = {};          // how fields were accepted: strict / robust / no-overlap
  const reasons = {};       // mismatch reason (key-level) → count
  const deferred = [];      // statements with NO Yahoo rows this run — used only if verification broadly agrees
  let skippedFail = 0, storedNoRef = 0;
  const note = (t, period, dates) => {
    if (!dates.length) return;
    const s = supplemented[t] || (supplemented[t] = {});
    s[period] = [...new Set([...(s[period] || []), ...dates])].sort().reverse().slice(0, 12);
    s.ts = Date.now(); res.periodsAdded += dates.length; res.changed = true;
  };
  for (const { t, periods, hist } of todo) {
    if (SA.aborted) break;
    const code = t.replace(/\.SR$/, ''); let found = false, done = 0; res.checked++;
    for (const period of periods) {
      // Yahoo's request failed this run → nothing to verify against (stored rows may hold StockAnalysis values from
      // earlier runs and would verify StockAnalysis against itself) → this period waits for the next run.
      if (yahooStatus[t]?.[period] === 'fail') { skippedFail++; continue; }
      done++;
      const pages = await fetchSaPages(code, period, saGetText);
      SA.pages.set(`${code}|${period}`, pages);
      const cap = period === 'quarterly' ? STMT_QTR_MAX : STMT_ANNUAL_MAX;
      // verified against THIS RUN's Yahoo download only, merged into the stored rows (scripts/lib/sa_supplement.mjs)
      const r = supplementPeriod(statements[t]?.[period], yahooFresh[t]?.[period], pages, cap);
      for (const c of r.checks) {
        if (c.how) howN[c.how] = (howN[c.how] || 0) + 1;
        if (c.why === 'absent' || c.why === 'no shared values' || c.how === 'no-overlap') continue;
        const s = ver[c.field] || (ver[c.field] = { ok: 0, mismatch: 0 }); c.key ? s.ok++ : s.mismatch++;
        if (!c.key) { const rr = `${c.field}: ${String(c.why).replace(/\(.*\)/, '').trim()}`; reasons[rr] = (reasons[rr] || 0) + 1; }
      }
      for (const d of r.deferred) { deferred.push({ t, period, kind: d.kind, fd: d.fd }); if (statements[t]?.[period]?.[d.kind]?.length) storedNoRef++; }
      if (r.changed) {
        statements[t] = statements[t] || {};
        statements[t][period] = r.period;
        res.fieldsFilled += r.filled; found = true; res.changed = true;
      }
      note(t, period, r.added);
    }
    if (!done) { res.checked--; continue; }   // every period skipped: saCheck untouched → retried next run
    saCheck[t] = { ts: Date.now(), found, ...(saCheck[t]?.hist ? { hist: saCheck[t].hist, v: saCheck[t].v } : {}) };
    if (hist && !SA.aborted && done === periods.length) { saCheck[t].hist = Date.now(); saCheck[t].v = SA_RULES_V; }
  }
  res.aborted = SA.aborted;

  // Statements with no Yahoo rows at all: nothing to verify against. Use StockAnalysis only when the
  // verified comparisons agreed broadly this run (same units/definitions), first candidate key per field.
  const tot = Object.values(ver).reduce((a, v) => ({ ok: a.ok + v.ok, n: a.n + v.ok + v.mismatch }), { ok: 0, n: 0 });
  // Trust is judged on the CORE figures only (definitions of EBITDA / operating income / FCF legitimately
  // differ between providers and are verified per stock anyway), and unverified statements get core figures only.
  const CORE_F = { is: ['revenue', 'net_income', 'eps'], bs: ['total_assets', 'total_liabilities', 'total_equity', 'cash_and_equivalents'], cf: ['operating_activities', 'investing_activities', 'financing_activities'] };
  const coreF = new Set(Object.values(CORE_F).flat());
  const core = Object.entries(ver).filter(([f]) => coreF.has(f)).reduce((a, [, v]) => ({ ok: a.ok + v.ok, n: a.n + v.ok + v.mismatch }), { ok: 0, n: 0 });
  const trust = core.n >= 50 && core.ok / core.n >= 0.85;
  let unverifiedStocks = 0;
  if (deferred.length && trust) {
    const seen = new Set();
    for (const { t, period, kind, fd } of deferred) {
      const cap = period === 'quarterly' ? STMT_QTR_MAX : STMT_ANNUAL_MAX;
      // core figures only, merged into what is stored (only adds periods / fills nulls — a period StockAnalysis no
      // longer shows is kept; before, the stored rows were replaced)
      const m = applyDeferred(statements[t]?.[period]?.[kind], kind, fd, cap);
      if (!m.added.length && !m.filled) continue;
      statements[t] = statements[t] || {};
      statements[t][period] = statements[t][period] || { is: null, bs: null, cf: null };
      statements[t][period][kind] = m.rows;
      note(t, period, m.added); res.fieldsFilled += m.filled; res.changed = true;
      if (saCheck[t]) saCheck[t].found = true;
      if (!seen.has(t)) { seen.add(t); unverifiedStocks++; }
    }
  }
  console.log(`StockAnalysis: checked ${res.checked} stocks · ${res.periodsAdded} periods added · ${res.fieldsFilled} empty fields filled` +
    ` · ${unverifiedStocks} stocks filled where Yahoo has no statement (core figures only)${deferred.length && !trust ? ` (SKIPPED ${deferred.length} statements: core figures agreed on only ${core.ok}/${core.n})` : ''}${res.aborted ? ' · STOPPED EARLY' : ''}`);
  console.log(`  verified against THIS RUN's Yahoo download only: ${storedNoRef} statements had stored rows but no Yahoo rows this run (stored rows are never the reference — they can hold StockAnalysis values) → core figures only` +
    `${skippedFail ? ` · ${skippedFail} stock-periods skipped: Yahoo request failed this run (retried next run)` : ''}`);
  console.log(`StockAnalysis verification (fields agreeing with this run's Yahoo download on shared periods): ${tot.ok}/${tot.n}, core ${core.ok}/${core.n} — ` +
    Object.entries(ver).map(([f, v]) => `${f} ${v.ok}/${v.ok + v.mismatch}`).join(', '));
  console.log(`  accepted fields by rule: ${JSON.stringify(howN)}`);
  const topR = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (topR.length) console.log('  most common mismatches: ' + topR.map(([r, n]) => `${r} ×${n}`).join(' · '));
  const behind = tickers.filter(t => !(latestDate(statements[t]?.quarterly) >= (filesHalfYears(statements[t]?.quarterly) ? expH : expQ)));
  console.log(`Stocks still behind their latest due report (quarter ${expQ}, half-year filers ${expH}): ${behind.length}${behind.length ? ' — ' + behind.join(' ') : ''}`);
  return res;
}

// ── Automatic data checks on each stock's NEWEST figures — INFORMATION ONLY (scripts/lib/stmt_checks.mjs) ──
// Surprising figures (≥ 3× / ≤ ⅓ of a year earlier or of the recent median, ≈ 1000× units slips, net income > revenue,
// negative revenue, equity > assets) are cross-checked against StockAnalysis's figure for the same period (pages the
// supplement fetched this run are reused; at most DATA_CHECKS_MAX_PAGES (30) more are fetched, at the same polite
// pace) and the verdicts stored in `dataChecks`. Nothing here changes a statement value. A failure here never stops
// the job: the previous results are kept.
let dataChecks = prevSnap?.dataChecks || null;
try { dataChecks = await runDataChecks(); }
catch (e) { console.warn(`data checks failed (${String(e?.message || e).slice(0, 120)}) — keeping the previous results`); }

async function runDataChecks() {
  const now = Date.now();
  const raw = checkAll(statements, extractSectors(), now);
  for (const [t, arr] of Object.entries(raw)) for (const f of arr) f.src = figureSource(f, yahooFresh[t], supplemented[t]);
  // StockAnalysis for the checks: DATA_CHECKS_SA=0/1 decides; unset → follows SA_SUPPLEMENT (on unless '0')
  const saOn = process.env.DATA_CHECKS_SA ? process.env.DATA_CHECKS_SA !== '0' : process.env.SA_SUPPLEMENT !== '0';
  const getFd = makePageGetter({ cache: SA.pages, status: SA.status, fetchText: saGetText, pageUrl: saPageUrl, parse: extractFinancialData,
    rowsOf: (t, period, stmt) => statements[t]?.[period]?.[stmt] || [], enabled: saOn, blocked: () => SA.aborted });
  const prevFlags = prevSnap?.dataChecks?.v === DATA_CHECKS_V ? prevSnap.dataChecks.flags : null;
  const { flags, stats } = await verifyFlags(raw, { prevFlags, getFd, now, maxFetch: +(process.env.DATA_CHECKS_MAX_PAGES || 60) });   // weekly job (2026-12-06): 60 pages a run
  console.log(`data checks: ${stats.flags} flags on ${stats.stocks} stocks — ${stats.confirmed} confirmed / ${stats.unclear} unclear / ${stats.disagree} disagree / ${stats.unverified} unverified` +
    ` (${stats.pages} extra StockAnalysis pages fetched, ${stats.reused} verdicts reused from earlier runs${saOn ? '' : '; StockAnalysis switched off'})`);
  for (const [t, arr] of Object.entries(flags)) for (const f of arr)
    console.log(`  ${t} ${f.verdict.padEnd(10)} ${f.msg}${f.sa != null ? ` — StockAnalysis ${fmtAmt(f.sa)}` : ''}${f.why ? ` (${f.why})` : ''}`);
  return { v: DATA_CHECKS_V, ts: now, stats, flags };
}

// The day each new period was first seen (scripts/lib/stmt_dates.mjs) — real publication dates for a later backtest. Never fatal.
try {
  const p = join(ROOT, 'data', 'statement_dates.json'), prevD = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
  const { dates, added } = recordFirstSeen(prevD, prevSnap?.statements, statements, new Date().toISOString().slice(0, 10));
  if (added.length || !prevD) writeFileSync(p, JSON.stringify(dates, null, 1) + '\n');
  console.log(`Publication dates: ${added.length} new periods first seen today${added.length ? ` (median ${added.map(x => x.days).sort((a, b) => a - b)[added.length >> 1]} days after the period ended)` : ''}`);
} catch (e) { console.warn(`Publication dates: ${e.message} — skipped`); }

const snapshot = { generated: Date.now(), generatedISO: new Date().toISOString(), statements, carriedSince, supplemented, saCheck, ...(dataChecks ? { dataChecks } : {}) };
mkdirSync(join(ROOT, 'data'), { recursive: true });
// Plain JSON exactly as before unless DATA_ENCRYPT=1 and DATA_KEY are both set (scripts/lib/data_crypto.mjs)
const wr = writeDataJSON(join(ROOT, 'data', 'statements_snapshot.json'), snapshot);
console.log(`Wrote data/statements_snapshot.json (${(JSON.stringify(snapshot).length / 1048576).toFixed(2)} MB${wr.encrypted ? `, encrypted ${(wr.bytes / 1048576).toFixed(2)} MB` : ''})`);
