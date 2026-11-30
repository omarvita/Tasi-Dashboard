# TASI Dashboard — notes for Claude (read first every session)

Single-file Saudi stock screener + private portfolio tracker, served by GitHub Pages
from `main` at https://omarvita.github.io/Tasi-Dashboard/TASI_Dashboard.html.
The owner uses it on a phone for real investment decisions. Be accurate over clever.

## Hard rules
- **Portfolio data is PRIVATE.** It lives only in the browser (localStorage
  `TASI_portfolio_v3`) and the owner's Google Drive. Never commit portfolio JSON,
  holdings, amounts, or anything identifying the owner's positions to this public repo.
- **Keep Google Drive compatibility.** Do not rename or restructure the Drive files or
  their schema: `TASI_portfolio_v3.json` (`{schema:3, fx:{USDSAR}, savedAt, assets:{…}}`),
  `TASI_portfolio.json` (v1), the watchlist/prefs file, `TASI_statements_bulk.json`.
  New fields may be ADDED (old clients must ignore them); never remove/rename fields.
- **Every deploy:** bump `var V='YYYYMMDDx'` near the top of `TASI_Dashboard.html`
  AND add an entry to the `#ver-label` changelog in the header
  (`vYYYYMMDDx · what changed, in plain language`). Keep ONLY the last 3 entries.
- **Workflow:** work on the session's `claude/...` branch, syntax-check, commit, then
  `git fetch origin main && git rebase origin/main`, push the branch, then push the
  same commit to `main` (owner has authorised pushing to main). The data Action commits
  to main 3×/day, so always rebase right before pushing.
- Syntax check after every edit (all inline scripts must parse):
  `node -e "const h=require('fs').readFileSync('TASI_Dashboard.html','utf8');(h.match(/<script>([\s\S]*?)<\/script>/g)||[]).forEach((b,i)=>new Function(b.replace(/^<script>/,'').replace(/<\/script>$/,'')))"`
  Tests: `node tests/run_tests.mjs` (72 assertions; no portfolio coverage yet).
- Commit messages end with the attribution lines the system reminder specifies.
- `gh auth status` reports an invalid token but `gh api …` and `git push` work.

## Layout
- `TASI_Dashboard.html` (~14.8k lines, all JS inline). Key areas (grep names, lines drift):
  portfolio `_portV3*` (~1050–3100, render ~5100–5400); scores `scoreTechnical`,
  `scoreFundamental`, Buffett, PEG (~6300–6900); TTM/semi-annual `saVal` (~6830);
  DCF/fair value `computeValuation`/`compositeFV` (~9900–10700); market valuation
  `_mpeCalc`, `_marketConditions`, `_buildMktValHistory`, `_capeSeriesFromRecon`,
  `_computeOverallScore` (~12950–14300).
- `scripts/fetch_market_data.mjs` → `data/market_snapshot.json` (Action `market-data.yml`, 3×/day).
- `scripts/fetch_statements.mjs` → `data/statements_snapshot.json` (weekly).
- `docs/guide.html` user guide (update when behaviour changes).
- `TASI_Dashboard_test.html` is a stale copy on the same origin (shares storage keys) — consider deleting.

## Full code review — 2026-11-30 (4 parallel reviewers, main @ 313eb4c)
Status: [x] fixed · [ ] open. Fix in this order (batches).

### Batch 1 — data you can trust
- [~] **TASI index frozen since 2026-09-15.** (v20261130a: multi-attempt fetch with logged reasons + freshness check + stale flag/asOf + date-union with prev history; header falls back to snapshot with "⚠ as of". ROOT CAUSE FOUND 2026-11-30 run 46391491928: every variant (query1/query2, 10y/5y/2y) returns a result with **only 1 close** — Yahoo no longer serves daily history for `^TASI.SR`. NEXT FIX: (a) when the payload has <10 closes but `meta.regularMarketPrice`/`regularMarketTime` is fresh, APPEND that one daily close to the previous snapshot's history each run (index stays alive going forward; Jul-16→now gap stays unless a 2nd source fills it); (b) try another history source (Stooq `^tasi` CSV, or Yahoo spark endpoint for ^TASI.SR); (c) that same run also had `Quotes: 246 (246 derived from closes)` = v7/crumb quote flow degraded → fundamentals carried forward; watch it.) `fetchTasi()` returns null silently every run
  (no error logged — the `return null` paths inside `try` don't log); carry-forward
  (`if (!tasi && prevSnap?.tasi)`) hides it. Snapshot tasi series jumps 2026-07-16 → 2026-09-15
  then stops; price frozen 10781.62. Fix: log reasons, add fallbacks (query2 host, `^TASI`,
  shorter range, Stooq `^tasi`), add `asOf`/`stale` to snapshot, fail/issue if last TASI date
  is >3 sessions behind newest stock close; drop the bad Sep-15 point.
- [~] **Client merges price histories by LENGTH not DATE** (v20261130a: TASI merges now use `_mergeSeriesByDate`; per-stock closes merges still length-based — do next) ("longer wins" at the snapshot/Drive/
  live merges ~11525, 11543, 11870, 12904, 7232). A cached 10y series never gets newer 5y data →
  per-stock closes and TASI freeze in the browser; technicals, breadth, benchmark go stale.
  Fix: merge by timestamp (union, newest wins), long-history refetch by age not length.
- [ ] TASI staleness warning only checks snapshot `generated`, never tasi's own last date.
- [ ] Gold `XAUUSD=X` 404s every run → always futures `GC=F`; add spot source (Stooq xauusd).
- [ ] Statements job swallows errors, carries old data forever, no failure-issue step.
- [ ] Snapshots never land during trading hours (commits 14:55–22:38 UTC vs crons 07:30–12:30).

### Batch 2 — portfolio ledger (keep Drive schema!)
- [x] TWR/Volatility/MaxDD/Sharpe ignored live value (used last stored history mv).
- [ ] Monthly return is not modified Dietz (tooltip claims it): mid-month contributions inflate
  returns (+25% vs true +5%). Weight flows by days remaining.
- [ ] **Running qty/cost not rebuilt** on backdated buy, CSV import (also applied in file order,
  newest-first broker exports skip sells), row edit/delete; NAV rows copy qty at save time.
  → fake realized gains/tax lots, holdings change after merge. Fix: replay transactions in date
  order after every change (derive qty/cost; NAV rows recomputed from replayed qty).
- [ ] **Drive merge** `_portV3MergeData`: history keyed by date only (same-day buy+sell collapse),
  union resurrects deletions, edited dividend double-counted (key date+amount). Fix: per-record
  ids + deletion tombstones (ADD fields; keep schema 3 readable).
- [x] `_xirr` returned null for big losses (−50%/1y) — bracketed bisection fallback, v20261130a.
- [ ] Backdated NAV entry overwrites current `navPrice` (only update if date ≥ navDate).
- [ ] New asset (already owned) books whole gain in one month; ETF branch stores SAR price as USD
  (3.75×) in `_portV3SaveNewAsset`; label says SAR.
- [ ] `_pv3EffSellPrice` 0.5% heuristic invents gains on genuine new sells near cost → flag sells
  from the new form, apply heuristic only to legacy rows. Time series ignores eff price (L~1960).
- [ ] Total Return % denominator excludes closed-position cost; fees not subtracted.
- [ ] Benchmark units shed by cost-basis drop, not proceeds → can go negative / unfair.
- [ ] DRIP netting is per month — ex-date dividend in March + DRIP row in April double counts.
- [ ] Auto-dividends: shares bought on ex-date counted (`<=`); exact-date dedupe misses manual entries.
- [ ] "Today" via toISOString is UTC (Riyadh 00:00–03:00 = yesterday).

### Batch 3 — stock scoring/valuation
- [ ] **`short_term_debt` never fetched** (no `CurrentDebt` in Yahoo timeseries list ~3595; parsers
  only map long_term_debt). D/E and DCF net debt are LT-only. Add CurrentDebt/ShortLongTermDebt.
- [ ] **Stale/fabricated P/E**: hardcoded seed P/E kept (~11969/11985 EPS=price/livePE); P/E never
  nulled when EPS<0; negative forwardPE fallback scores "+22 very cheap".
- [ ] **Semi-annual TTM** detection requires `qIS.length < 4`; with ≥4 half-year rows the 4-quarter
  sum doubles/triples REIT/insurer earnings. Check row spacing, not count.
- [ ] Negative FCF skips dividend-trap check; safety badge passes `fcfCover==null` as Safe.
- [ ] Buffett treats missing FCF/dy as bad (−14/−6); risk rating treats missing FCF as good.
- [ ] PEG cyclical guard bypass when EPS 2y ago ≤0. WACC beta not relevered (leverage lowers WACC).
- [ ] Composite FV drops zero-floored DCF/EV results (leveraged firms never read negative).
- [ ] Persistent cash burners get positive base FCF (40% of OCF). Banks get Yahoo D/E & FCF scoring.
- [x] Sector comparison "ROE vs sector avg" uses a mean → shows −81% (outliers); use median.
- [x] Dividend history panel says "No dividend history" for payers (e.g. 2320.SR) — investigate.
- [ ] Closes are unadjusted (`quote.close`) → ex-div drops look like losses; use adjclose.

### Batch 4 — market module
- [ ] Market P/E excludes loss-makers (12.7 vs 16.5 incl.) and P/E≥60; tile/history/chart use 3
  different methods; percentile ranks tile vs a different method. One shared P/E function.
- [ ] "CAPE" = 1/avg(past E/P) — barely moves with today's price. Real CAPE = today's cap ÷ avg
  inflation-adjusted total earnings (`earn` series exists). Label "3.9-yr CAPE".
- [ ] TTM `_stmtTimeline` sums non-consecutive quarters (big banks missing Q3-2025).
- [ ] Look-ahead (fiscal end date as availability), hist. mktcap ignores rights issues/splits.
- [ ] Overall Score saturates near 0; breadth is ⅓ of a "valuation" score — split trend gauge.
- [ ] Risk-free rate defined 3 ways (0.055 ERP, user WACC rf, 0.04 Sharpe).

### Batch 5 — security/robustness
- [x] Unescaped proxy text `dataDate` into innerHTML (~9041).
- [ ] onclick handlers interpolate asset ids with escapeHTML (wrong context); validate ids.
- [ ] JSON import replaces whole portfolio with no confirmation/validation, then overwrites Drive.
- [ ] CSP allows all of cdn.jsdelivr.net + unsafe-inline; no connect-src.
- [x] Portfolio "🔍 Screener" button passed an allData index to openModal (opens wrong stock).
- [ ] Hidden market charts rebuilt ~7×/load (`_enrichPriceHistory` calls `_renderMPEChart` ungated).
- [ ] v1 portfolio still runs and can replace the v3 panel; v1 ✕ deletes without confirm.
- [ ] Public repo names holdings (IBIT/fund codes in fetch script comments/list).
- [ ] Contrast `--tx3` 2.6:1, many 7px labels; undefined CSS vars `--grn --amber --tx1`.

### Better methods (after bugs)
Stocks: sector-relative percentile scoring with each factor counted once; normalized 5y earnings
for cyclicals; Piotroski F-score value-trap filter; accruals/FCF conversion/FCF yield; ROIC−WACC
instead of ROE; 12-1 momentum + low-vol instead of RSI/1M; reverse DCF; forward estimates when ≥3
analysts; net debt/EBITDA + interest cover; dividend record from stored history (not 18-ticker table).
Portfolio: month-end valuation engine (prerequisite), attribution, alpha/beta/TE vs TASI (add ~3.5%
div for total return), Sortino/rolling, income growth, "where should next SAR go", zakat estimate.
Market: shared P/E incl. loss-makers + median, real CAPE, point-in-time statements, valuation
z-scores separate from trend gauge, earnings-revision breadth.

## Session log
- 2026-11-30 (v20261130a): CLAUDE.md created; fixed dividend panel (fetch failure ≠ "no dividends";
  monthly-interval request + query2 retry; `fetchDividendSchedule` returns null on failure), XIRR
  bisection fallback, live terminal value in `_portV3TimeSeries`, `openModalByTicker`, sanitized
  `dataDate`, sector medians (`_median`), TASI pipeline hardening + client date-merge/header fallback.
  Drive files/schema untouched. Next: verify Action log for TASI, then Batch 1 per-stock merges,
  then Batch 2 ledger rebuild.
- 2026-11-30 (v20261130b): docs/guide.html → v1.2: new §16 Market Valuation Tools, §17 Data Freshness
  & Troubleshooting (glossary now §18); portfolio: NAV ≈ rows/editing, Closed Positions, 📸 Snapshot,
  lump-sum dividends, Div Yield, TWR method, KNOWN LIMITATIONS callout (remove items there as they get
  fixed!); Settings maintenance-buttons table; CAPE glossary; mobile table overflow CSS.
