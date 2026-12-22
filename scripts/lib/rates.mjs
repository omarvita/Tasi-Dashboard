// INTEREST RATES for the dashboard (owner 2026-12-15: "now that interest is increasing … can the current rate be fetched
// automatically and the dashboard change its evaluation based on it?"). Pure helpers — no I/O, no clock (now passed in).
// The market-data job (scripts/fetch_market_data.mjs, updateRatesStep) fetches the two sources below every run and writes
// the ADDITIVE snapshot field
//
//   rates: {
//     v: 1,
//     us10y: { src, fetched: <ms of the last good fetch>, d: [["YYYY-MM-DD", pct], …] }   // daily closes since 2021-01-01
//     repo:  { src, fetched, asOf: "YYYY-MM-DD" (last day BIS has published), steps: [["YYYY-MM-DD", pct], …],
//              now?: { v: pct, at: "YYYY-MM-DD", src: 'TradingView' } }                     // SAMA repo rate change points
//   }
//
// Sources (probed from a GitHub runner 2026-12-15; Yahoo ^TNX answered 429, FRED timed out, IMF MFS_IR / OECD refused):
//   • US 10-year Treasury yield — U.S. Department of the Treasury, daily par yield curve CSV, one file per calendar year
//     (official; the riyal is pegged to the dollar, so long SAR rates move with it).
//   • SAMA official repo rate (the Saudi policy rate) — Bank for International Settlements central-bank policy-rate
//     dataset WS_CBPOL, daily series D.SA (published with a lag of days to weeks) + TradingView ECONOMICS:SAINTR for the
//     current value (`now`, a cross-check that also shows a change before BIS publishes it).
// Rules: a known day is never dropped (merge = union by date, the fresh value wins a revision); a failed fetch keeps the
// previous block; values outside 0–20 % are rejected; the repo is stored as CHANGE POINTS (a step series).

export const RATES_V = 1;
export const UST_SRC = 'U.S. Treasury — daily par yield curve, 10-year';
export const REPO_SRC = 'BIS central-bank policy rates (SAMA official repo rate)';
export const UST_FROM_YEAR = 2021;
export const REPO_FROM = '2019-01-01';
export const ustUrl = y => `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`;
export const bisRepoUrl = startISO => `https://stats.bis.org/api/v1/data/WS_CBPOL/D.SA/all?startPeriod=${startISO}&format=csv`;
export const TV_SYMBOL_URL = sym => `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(sym)}&fields=close,description,type`;
export const TV_REPO_SYMBOL = 'ECONOMICS:SAINTR';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const okPct = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 20;
const splitCsv = line => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };

// Treasury CSV → [[ISO, pct]] ascending (the file lists the newest day first). The 10-year column is found by its header
// ("10 Yr"), never by position (the Treasury added a "1.5 Month" column in 2025). null when the file is not that CSV.
export function parseUstCsv(txt) {
  if (typeof txt !== 'string' || !txt.includes(',')) return null;
  const lines = txt.trim().split(/\r?\n/);
  const head = splitCsv(lines[0]);
  const di = head.findIndex(h => /^date$/i.test(h)), ti = head.findIndex(h => /^10 yr$/i.test(h));
  if (di < 0 || ti < 0) return null;
  const rows = [];
  for (const l of lines.slice(1)) {
    const c = splitCsv(l); const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c[di] || ''); const v = parseFloat(c[ti]);
    if (m && okPct(v)) rows.push([`${m[3]}-${m[1]}-${m[2]}`, +v.toFixed(3)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return rows;
}

// BIS SDMX CSV (daily or monthly) → [[ISO or YYYY-MM, pct]] ascending, by the TIME_PERIOD / OBS_VALUE header names.
export function parseBisCsv(txt) {
  if (typeof txt !== 'string' || !txt.includes('TIME_PERIOD')) return null;
  const lines = txt.trim().split(/\r?\n/);
  const head = splitCsv(lines[0]);
  const ti = head.indexOf('TIME_PERIOD'), vi = head.indexOf('OBS_VALUE');
  if (ti < 0 || vi < 0) return null;
  const rows = [];
  for (const l of lines.slice(1)) { const c = splitCsv(l); const v = parseFloat(c[vi]); if (c[ti] && okPct(v)) rows.push([c[ti], v]); }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return rows;
}

// Union of two daily series by date (fresh wins a same-day revision); never drops a known day.
export function mergeDaily(prev, fresh) {
  const m = new Map((Array.isArray(prev) ? prev : []).filter(r => Array.isArray(r) && ISO_RE.test(r[0]) && okPct(r[1])).map(r => [r[0], r[1]]));
  let added = 0, revised = 0;
  for (const [d, v] of (Array.isArray(fresh) ? fresh : [])) {
    if (!ISO_RE.test(d) || !okPct(v)) continue;
    if (!m.has(d)) added++; else if (m.get(d) !== v) revised++;
    m.set(d, v);
  }
  const series = [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return { series, added, revised };
}

// Repo change points: steps of the previous block before the first fresh day are kept; from there the fresh daily rows
// (which re-state every day) decide. A fresh window that only repeats the current value adds nothing.
export function mergeSteps(prevSteps, freshDaily) {
  const prev = (Array.isArray(prevSteps) ? prevSteps : []).filter(r => Array.isArray(r) && ISO_RE.test(r[0]) && okPct(r[1]));
  const fresh = (Array.isArray(freshDaily) ? freshDaily : []).filter(r => Array.isArray(r) && ISO_RE.test(r[0]) && okPct(r[1]));
  if (!fresh.length) return { steps: prev, asOf: null, changed: 0 };
  const f0 = fresh[0][0];
  const steps = prev.filter(r => r[0] < f0);
  let cur = steps.length ? steps[steps.length - 1][1] : null;
  for (const [d, v] of fresh) if (v !== cur) { steps.push([d, v]); cur = v; }
  const changed = JSON.stringify(steps) === JSON.stringify(prev) ? 0 : 1;
  return { steps, asOf: fresh[fresh.length - 1][0], changed };
}

// Value on or before an ISO day in an ascending [[ISO, v]] series / step list (null before the first entry).
export function valueAt(series, iso) {
  if (!Array.isArray(series) || !series.length || !iso) return null;
  let lo = 0, hi = series.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (series[mid][0] <= iso) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans < 0 ? null : series[ans][1];
}

// Which Treasury year files to request: all years from UST_FROM_YEAR when nothing is stored (or the history does not
// reach back to it), else only the current year (+ the previous one in the first days of January).
export function ustYearsToFetch(prevD, nowMs) {
  const y = new Date(nowMs).getUTCFullYear();
  const have = Array.isArray(prevD) && prevD.length ? prevD : null;
  if (!have || have[0][0] > `${UST_FROM_YEAR}-01-31`) { const out = []; for (let k = UST_FROM_YEAR; k <= y; k++) out.push(k); return out; }
  const last = have[have.length - 1][0];
  return last < `${y}-01-01` ? [y - 1, y] : [y];
}
// BIS window: from 60 days before the last published day (catches late revisions), or REPO_FROM the first time.
export function repoStartISO(prevRepo) {
  const a = prevRepo && ISO_RE.test(prevRepo.asOf || '') ? prevRepo.asOf : null;
  if (!a || !Array.isArray(prevRepo.steps) || !prevRepo.steps.length) return REPO_FROM;
  const d = new Date(Date.parse(a + 'T00:00:00Z') - 60 * 864e5);
  return d.toISOString().slice(0, 10);
}

// One block from the previous snapshot's block + this run's fetches (each may be null = failed). Never throws.
export function buildRatesBlock(prev, { ust = null, repo = null, tvRepo = null, nowMs }) {
  const p = prev && prev.v === RATES_V ? prev : null;
  const info = { usAdded: 0, usRevised: 0, repoChanged: 0, usFetched: !!ust, repoFetched: !!repo };
  let us10y = p && p.us10y ? p.us10y : null;
  if (ust && ust.length) {
    const m = mergeDaily(us10y && us10y.d, ust);
    info.usAdded = m.added; info.usRevised = m.revised;
    us10y = { src: UST_SRC, fetched: nowMs, d: m.series };
  }
  let repoB = p && p.repo ? { ...p.repo } : null;
  if (repo && repo.length) {
    const m = mergeSteps(repoB && repoB.steps, repo);
    info.repoChanged = m.changed;
    repoB = { src: REPO_SRC, fetched: nowMs, asOf: m.asOf, steps: m.steps, ...(repoB && repoB.now ? { now: repoB.now } : {}) };
  }
  // `chg` = the day TradingView's value was SEEN to change. Only a change after BIS's last step makes it the newer figure: its page kept the old
  // rate for weeks after the 2026-12-10 hike, and stamped with the fetch day it was shown as a cut (review 2026-12-22).
  if (tvRepo && okPct(tvRepo.v) && repoB) {
    const o = repoB.now, chg = o && typeof o.v === 'number' ? (o.v !== tvRepo.v ? tvRepo.at : o.chg || null) : null;
    repoB.now = { v: tvRepo.v, at: tvRepo.at, src: 'TradingView', ...(chg ? { chg } : {}) };
  }
  if (!us10y && !repoB) return { block: null, info };
  return { block: { v: RATES_V, ...(us10y ? { us10y } : {}), ...(repoB ? { repo: repoB } : {}) }, info };
}

// One log line.
export function describeRates(block, info) {
  if (!block) return 'Rates: unavailable (no source answered and nothing stored)';
  const parts = [];
  const us = block.us10y && block.us10y.d, rp = block.repo;
  if (us && us.length) { const l = us[us.length - 1]; parts.push(`US 10-yr ${l[1].toFixed(2)}% (${l[0]}; ${us.length} days since ${us[0][0]}${info.usFetched ? `, ${info.usAdded} new${info.usRevised ? `, ${info.usRevised} revised` : ''}` : ' — fetch failed, carried forward'})`); }
  if (rp && rp.steps && rp.steps.length) {
    const s = rp.steps[rp.steps.length - 1];
    parts.push(`SAMA repo ${s[1].toFixed(2)}% since ${s[0]} (BIS data to ${rp.asOf}${info.repoFetched ? '' : ' — fetch failed, carried forward'})` +
      (rp.now && rp.now.v !== s[1] ? ` · TradingView shows ${rp.now.v.toFixed(2)}% (${rp.now.at}) — ${rp.now.chg && rp.now.chg > s[0] ? `newer: it changed on ${rp.now.chg}` : 'older figure, BIS is used'}` : ''));
  }
  return 'Rates: ' + parts.join(' · ');
}
