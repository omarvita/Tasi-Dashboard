# TASI Dashboard — notes for Claude (read first every session)

Single-file Saudi stock screener + private portfolio tracker, served by GitHub Pages from `main` at
https://omarvita.github.io/Tasi-Dashboard/TASI_Dashboard.html. The owner (an investor, not a programmer) uses it on an
Android phone for real investment decisions. Be accurate over clever; explain in plain language.

**This file is the short working version. Everything before 2026-12-22 (every study, number, design note, deploy) is word for
word in `docs/dev/HISTORY.md`. Grep it before touching an area or re-testing an idea; do not read it whole (~60k tokens).
Keep this file under ~40 KB: when the log at the end passes 10 entries, move the oldest to HISTORY.md.**

## Hard rules
- **Portfolio data is PRIVATE.** It lives only in the browser (localStorage `TASI_portfolio_v3`) and the owner's Google Drive.
  Never commit portfolio JSON, holdings, amounts, or anything identifying the owner's positions; never name his holdings in code,
  comments, notes or issues. No holding may reach a third party (whole-market ticker lists are fine; fund codes only on a button press).
- **Keep Google Drive compatibility.** Never rename or restructure the Drive files or their schema: `TASI_portfolio_v3.json`
  (`{schema:3, fx:{USDSAR}, savedAt, assets:{…}}`), `TASI_portfolio.json` (v1, untouched), `TASI_prefs.json`,
  `TASI_statements_bulk.json`, `TASI_prices_bulk.json`, `TASI_ohlcv_cache.json`, `TASI_data_backup.json`, `TASI_dividends.json` (since 2026-12-29). Fields may be ADDED
  (old clients ignore them), never removed or renamed.
- **Every deploy of the page:** bump `var V='YYYYMMDDx'` near the top of `TASI_Dashboard.html` AND add
  `vYYYYMMDDx · what changed, in plain language` to `#ver-label`; keep ONLY the last 3 entries. Update `docs/guide.html` (version line at
  its end) when behaviour changes. Bump `CACHE` in `sw.js` when `app/*.mjs` or `scripts/lib/signals_diff.mjs` change.
- **Workflow:** work on the session's `claude/...` branch → syntax check + tests → commit → `git fetch origin main && git merge
  origin/main` (data jobs commit to main several times a day) → push the branch → push the same commit to `main` (owner authorised).
  Then check the Tests and Pages runs with `gh api` (REST only; `gh auth status` looks broken but `gh api` and `git push` work).
- Commit messages end with the attribution lines the system reminder specifies. No model names anywhere else in the repo.
- Never commit or print secrets (`DATA_KEY`, `ANDROID_KEY`). No pull requests unless asked.
- `TASI_Dashboard_test.html` is a stale copy the owner wants to KEEP. Do not propose deleting it.

## Checks (all fast — run them on every change)
- Syntax: `node -e "const h=require('fs').readFileSync('TASI_Dashboard.html','utf8');(h.match(/<script>([\s\S]*?)<\/script>/g)||[]).forEach((b,i)=>new Function(b.replace(/^<script>/,'').replace(/<\/script>$/,'')))"`
- Tests: `bash tests/run_parallel.sh` (every file in its own process, ~7 s, prints failures only). CI runs `node tests/run_tests.mjs` (imports
  every `*.test.mjs`; add new files there too) and `node tests/portfolio_ledger.test.cjs`. Tests load the page's REAL functions into
  node:vm by name, so a new helper used by a tested function must be added to those sandboxes.
- **Score parity** (display-only changes must not move a score): run `scripts/build_signals.mjs` on the old page (`git worktree add --detach`)
  and the new one with the same `data/`: `SIG_PORT=… SIG_OUT=<copy of signals.json> PAPER_OUT=<copy of paper.json>
  NODE_PATH=$(npm root -g) node scripts/build_signals.mjs` (~7 s each, run both at once) → every stock, weights, counts, market, assets
  equal; paper.json byte-identical.
- Browser smoke: `python3 -m http.server`, Playwright Chromium at 390 and 1280 px, made-up portfolio in localStorage, route
  `**/chart.js@4.4.1/**` to a local Chart.js, block other hosts; 0 page errors, no horizontal overflow. Give parallel agents distinct ports.
- Backtest: `BT_PORT=… node scripts/run_backtest.mjs` regenerates `data/backtest.json` (refuses to publish if a self-check fails).
- Clones, worktrees and branches made before 2026-12-28 19:05 UTC hold the OLD, rewritten history: never push or merge them (HISTORY.md, 2026-12-28). The tags `android-v1.13 / 1.19 / 1.21 / 1.24` still do until the owner deletes them.
- Agents: five big agents at once exhaust the usage window. Run at most two, give them only what they need, have them commit early.

## Layout
- `TASI_Dashboard.html` (~28.8k lines, all JS inline; grep names, lines drift):
  - scores: `_syncStmtMetrics` (one definition of P/E, P/B, yield, ROE), `scoreFundamental`, `scoreBuffett`, `scoreFundamentals` / `_fundsScore`
    (what the user sees), `scorePEGFor`, `dcfUpsideToScore`, `_momScoreOf`, `_combinedWith` / `calcCombined`, `_liveRankRefresh`; helpers
    `_ttmSum`, `_isSemiAnnualRows`, `_normalizedEarnings`, `_profitSpike`, `_piotroski`, `_buffettBook`, `_shareFactorTimeline`, `_corpEv`
  - fair value: `buildDCF` (`DCF_VER`, bump when results change), `_betaVsTasi`, `_reverseDCF`, `_rateSens` (`_rfOverride`)
  - prices: `_btCleanCloses` / `_btCleanFor` (repairs), `_repKeep` (days on which Yahoo repeats old prices, in `_mergeStockCloses`; list = snapshot `repDays`), `_displaySeries` (what is shown), `_oppSeries`, `_trend200`, `_cloud`, `drawChart`, `_ohlcvLoad`
  - statements: `loadRepoStatements`, `_mergeStmtByAge`, `buildFinancials`, `_stmtFillGaps` (display only), `_dataChecks`
  - portfolio: `_portV3*` / `_pv3*` (ledger replay `_pv3Rebuild` — NEVER bypass it, push explicit rows then persist; Drive merge
    `_portV3MergeData`; `_portV3TimeSeries`; Radar tab = ONE card `_pv3StrategyHTML` (rule `_stratEvaluate`; details and other holdings from `_pv3RadarParts` / `_pv3RadarRank`); allocation `_alloc*` / `_pv3Alloc*`)
  - shared display helpers (also used by `new/index.html`): `_tradeMarks`, `_myTradesOf`, `_pv3PriceSeries`, `_fvPartsLoad` / `_fvLineHTML`, `_peVsSector` / `_peLineHTML`, `_nlPlace`, `_periodMove` / `_periodTxt` (two-finger return); quick filters `toggleMineFilter` / `_myTickers`
  - market panel: `_buildMktValHistory`, `_marketConditions`, `gdpForBuffett`, `_rates*`
  - backtest: `_btStockAt` (point-in-time clone), `_btRun`, `_btLabRun`, `_btHoldPickGate`, `_btSelfChecks`, `showBacktestPanel`
  - gold card: `_goldEval` (pure), `_goldEvalHTML`, data/gold_long.json (monthly since 1968 + US CPI + official gold holdings `cb`, grown by the market job: `scripts/lib/gold_long.mjs`)
  - app: `_app*`; Android hand-over `_and*` (list → app through an intent, `#app=<token>`); Drive: `gd*`, `_gdPutJSON`; tabs `_PTABS`; small print = CSS class `.xn` (one line, tap to expand) / `.xn2`
- `android/` native app (Kotlin): opens the page in Chrome (Trusted Web Activity / custom tab → same storage + Google sign-in), WorkManager check
  every ~2 h runs the page's OWN alert code (`scripts/build_android_js.mjs` → assets/alerts.js) in Android's JavaScript sandbox, price alerts from one
  whole-market request, month widget, status page. `.github/workflows/android.yml` builds it and runs `android/ci/phone_test.mjs` on a virtual phone
  (pictures come back as `PIC` lines in the job log: artifact storage is blocked in the sandbox, and so is dl.google.com → no local build). Release:
  run it by hand on main with secret `ANDROID_KEY` → signed TASI.apk under Releases. A new SIGNALS_SCHEMA needs a new app build.
- **Text scale** (`<style id="phone-style">`, his phone is 360 px wide): eight steps `--s1` … `--s8` (phone 11 12 13 14 16 18 20 24, computer 10 11 12 13 16 18 20 26; Settings → Text size swaps the eight
  numbers); an inline `font-size:Npx` is translated to a step by the attribute rules, style sheets write `var(--sN)` only, chart text `_cf()` + `_cff()`; `--mono` = the normal font on phones. Boxes: figure = `.miv` (no own size),
  second line = `<small>` / `font-size:9px` inside it, words instead of a figure = `.miv t`. `tests/text_scale.test.mjs` fails on anything else. Check with full-page pictures at 360 px (dark), then 1280 px.
- `new/index.html` TEST DESIGN (owner 2026-12-28; not linked from the main page): a second face that runs the main page in a hidden frame and only shows its numbers. Read `docs/dev/NEW_DESIGN.md` before touching it; renaming a main-page function it uses
  fails `tests/new_design.test.mjs`.
- `docs/guide.html` user guide · `sw.js`, `manifest.webmanifest`, `app/alerts*.mjs` installable app and alerts.

## Data jobs (GitHub Actions → `data/` on main)
| Workflow | When | Writes |
|---|---|---|
| market-data (`fetch_market_data.mjs`) | several times per trading day | market_snapshot.json (quotes, closes, TASI, gold GC=F, BTC, events, GDP, rates), universe.json (stock discovery), ohlcv/*.json |
| statements-data (`fetch_statements.mjs`) | Sunday 03:00 UTC, + pushes to its own code | statements_snapshot.json (Yahoo, then StockAnalysis supplement, then data checks), statement_dates.json (day each period was first seen, since 2026-12-22 — for a later backtest with real publication dates) |
| signals (`build_signals.mjs`) | after either of the above | signals.json (scores, ranks, events), paper.json (live record) |
| backtest (`run_backtest.mjs`) | after statements, Saturday 14:00 UTC | backtest.json |
- Pure libs with full schemas in their headers: `scripts/lib/{closes_merge,dividends,ohlcv,rates,universe,sa_supplement,stmt_checks,signals_diff,paper,cap_change,data_crypto}.mjs`.
- Ticker list of every job = page `STOCKS` ∪ `data/universe.json`. The jobs grep `dddd.SR` in the page, so never write a real ticker code
  that is not in the list into page comments.
- Merges never drop history: closes, statements and OHLCV only grow; a failed source carries the previous value and logs it.
- Reachable from runners: Yahoo, StockAnalysis stock pages, TradingView scanner, IMF, World Bank, US Treasury, BIS. Blocked: Saudi
  Exchange, Argaam, Mubasher, Stooq, FRED, SAMA, GASTAT. The sandbox reaches none of them (only GitHub).

## How stocks are scored today
Combined = Fundamentals 35 % (internally Fundamental 25 + Buffett 10, kept as two sub-scores; shown as one) + PEG 25 % + fair-value upside
15 % + 12-1 momentum 25 % (Technical 0 %). Missing components are left out. Strong Buy ≥ 75, Buy 65–74, Hold 45–64, Sell < 45.
**Strategy card** (default): Main Market only, 10 equal slots, keep while Main rank ≤ 25 and Combined ≥ 65, new buys only top 25 AND above the
200-day average, monthly; empty slots stay cash. Option: also above the Ichimoku cloud. The live record (`paper.json`, since 2026-12-03)
follows it with 100,000 SAR; next rebalance = first after-close build of each month.

### Changing a score or rule
Write the exact rule and pass test into `scripts/lab/<name>_prereg.md` and commit it BEFORE the first run; test with
`scripts/lab/method_lab.cjs` (~35 s; reproduce the baseline exactly first); results next to it. 57 months cannot separate rules that differ
by less than ~2–3 points a year (fixing ONE company's earnings moved a half by 2.2). **Rules are frozen until 2027-12-22**: correctness fixes only;
log every study in `scripts/lab/LEDGER.md`. Quote the *realistic* return to the owner (`backtest.json` `real.late`: next-day close, 0.4 %/side,
statements +30 days), never the headline alone.
- **New alpha idea:** Combined IC (3 m, 12 m) and card Main + card All CAGR not lower in either half, drawdown ≤ +2 pts, robust to ± parameters.
- **Correctness fix** (a wrong or misleading input; owner approved 2026-12-22): non-inferiority — card Main and card All not lower by more
  than 1 pt in either half, paired t > −1, no IC cell lower by more than 0.01.
- **Already tested and rejected — do not re-test without new data** (numbers in HISTORY.md): growth weight/filter, PEGY, low volatility, bottom
  signals, volume/high-low signals, support/resistance, RSI/MACD/Bollinger and ~25 other price tools, trailing stops, exit below the
  200-day, score floor for buys, wider keep band, sector caps, market timing by breadth/trend, 13,628 weight sets, market interest rate in the
  DCF, 25 fair-value variants, guru strategies (Magic Formula, Acquirer's Multiple, shareholder yield, Trending Value, Graham, CAN SLIM,
  Conservative), rebuilt single Fundamentals lists, gold timing (daily tools since 2000; 28 methods + 3 combinations on 50 years incl. central-bank buying, fund flows, debt, money: gold2_results.md, gold3_results.md; buy-only signals and day of the month on daily prices: gold4_results.md; support / resistance and 2,074 combinations: gold5_results.md; 29 signs of a BAD time, pay half or pause: gold6_results.md; the dollar index on top of gold's trend: gold7_results.md), equal weights and a searched split (weights2, on the completed data; weights3, on the repaired prices), an own method per sector, insurers' book value from ROE, sector strength as a buy filter or inside momentum (sectors_results.md).

## Owner decisions
Missing trading days are filled in (2026-12-22) and days with repeated prices left out (2026-12-31) although the backtest reads lower. Score split stays 35/25/15/25 (re-tested the same day). Focus = TASI Main Market. No growth score/column, no sector-concentration hint, no special-situation flag. Nomu/IPO-era price moves stay as they
are; no price backfill for the 45 discovered stocks. Statements weekly. Wants fewer tabs, short text, automatic everything. Data
encryption is built but NOT switched on. Android app: built on request 2026-12-22 (`android/`); the owner adds `ANDROID_KEY` to publish it.

## DATA ENCRYPTION (dormant)
`scripts/lib/data_crypto.mjs` + page `_fetchDataJSON`: snapshots are encrypted only when repository secret `DATA_KEY` AND variable
`DATA_ENCRYPT=1` both exist. Activation checklist and repo-growth warning: HISTORY.md → "DATA ENCRYPTION".

## FULL REVIEW #3 — 2026-12-22 (5 reviewers: code, portfolio/privacy, pipeline, method, UX) — OWNER 2026-12-22: "do all"
Status: [ ] open · [x] done. Reports (session scratch, may be gone): scratchpad review6/{code,portfolio,pipeline,method,ux}/REPORT.md.
Coordinator re-checked the data behind A1: 2110 FY2025 rev 156 m / NI 202 m / op −98 m / equity −214 m; 4020 Q1-2026 NI 476 m / op −46 m.
### A — could mislead a decision now
- [x] A1 EARNINGS QUALITY (v20261222a: gate and shipping FAILED the pre-registered test → red warning only, `_oneOffEarnings`; scripts/lab/earnings_quality_results.md): ranks/buys on one-off or non-operating profit — 2110 Saudi Cable Main #17 BUY 73 (NI capped at 10 % of
  revenue → 43 SELL; the profit-spike note cannot fire because its multi-year average NI is negative), 4020 Al Akaria #8 77 (without the
  Q1 gain 63), 4030 Bahri (7.4× average profit; shipping not in `_CYCLICAL_SCORE` — as cyclical FV +47 % → −20 %). Proposed gate: no
  cheap-P/E / PEG / fair-value credit when NI > revenue, equity < 0 or profit mostly non-operating; shipping cyclical. Test as a
  CORRECTNESS fix — reviewer proposes a "do no harm" standard instead of "not lower by any amount" (the one-off guard missed by −0.0005 IC
  while two book rules were adopted on +0.001) — owner decision.
- [x] A2 SEC P/E bug (v20261222a: `_ttmCommonNI`; SEC 77 → 67): `_rowNIc` 80 % filter rejects Yahoo's common NI in weak quarters and the EPS × shares fallback switches off once 3 of
  4 quarters have it → P/E 5.9 (≈ 15 correct), P/E and ROE on different earnings (11.2 vs 4.4 bn); corrected Combined 76 → 64, FV +57 → −32 %.
- [x] A3 Radar vs Strategy card (v20261222a: `cardNo` / `oneOff` in `_pv3RadarRank`): `_pv3RadarRank` (~5484) can make a Nomu stock (card: outside, Main-only) "best buy-timing" / "Next SAR";
  the Wait list does not exclude stocks the card says to sell (Aramco row "⏳ Wait … a buy" + "⚠ Sell signal").
- [x] A4 Loading state (v20261222a: `_provisional`, `_loadStep`, body.prov): seed / provisional scores shown as final STRONG BUY lists for ~20 s on a slow phone (3040 #1, then 1010/1030/1060
  with "Prices loaded 100%"); the amber "scores may change" line is hidden meanwhile.
- [x] A5 Gold/BTC zone chips (v20261222a: `_radarNoTiming` → "Steady share"; alert rule `assetZones` off by default) (BTC "Strong buy 80, +50 %", Gold "Avoid 20") contradict "no timing evidence"; a BTC ETF can become best /
  Next SAR; zone alerts on by default.
- [x] A6 Return / crash honesty (v20261222a: `res.real`, `_btRealTxt`, guide §21, LEDGER.md, freeze): shown 12.3–12.5 %/yr; with 0.4 %/side + next-day close 10.0 %, + statements 30 days later 7.5 % (2nd half
  3.5 %) vs cash ~4.9 %; live statements reach 89 % of Main stocks only by day ~64 (backtest assumes 45 → a one-month-later lag gives
  8.4 %); beta 0.94 → a 2008-style crash ≈ −45 % vs playbook "10–20 %"; Live tab compares falls with a frozen 13 % (latest backtest 21 %);
  ~450 rule variants + ~21,000 weight sets tried on the same 57 months (the 2nd half is not "unseen"); 200-day rule = moderate evidence
  (beat 399/400 random filters; monthly t 1.51), cloud weak (t 1.22). Proposed: a "realistic" backtest line, longer statement lag, honest
  wording, a ledger of rules tried, freeze the rules for 12–24 months.
### B — portfolio data safety + code bugs — ALL DONE v20261222b (not done: TIPS duplicates + dead ids = D)
- [x] B1 Drive statements bulk: a failed download still marks it loaded (~8846–8852, 8897) → the next write replaces the file (250 → 1
  stock in a fake-Drive test); a failed search counts as "no file" → duplicate file.
- [x] B2 Dividends after a bonus issue / split understated (auto pass ~28270, Fill All ~7188): Yahoo's amounts restated on today's share
  basis × historical shares (1010 4-for-3 → 25 % low).
- [x] B3 Gold never priced monthly in the performance history (all of its gain in the current month; a test: max DD 5.3 vs 20.8 %, TWR 5.67 vs
  7.18 %); the 8 %-off-close trade check works per STOCK (~2645) — make it per trade.
- [x] B4 ETF outside the 20-ticker list never priced (no manual price button; the form says auto-priced).
- [x] B5 Two devices: a later upload drops the other's new trade until it re-merges (check the Drive version before uploading); duplicate
  TASI_portfolio_v3.json → an arbitrary one is read (~1661).
- [x] B6 Removing the dashboard password throws (`const confirm = prompt(...)` ~984 shadows `confirm()` used ~977) → cannot be removed.
- [x] B7 LOW: asset ticker unescaped in holdings / closed tables (~10075/10099/10139); closed-positions % counts DRIP as money in; the
  push-expired issue title shows the device name; TIPS de_ratio / fcf defined twice; dead ids fmp-key-input / port-search-results.
### C — data jobs
- [x] (confirmed one by one via `newCandidates` when the StockAnalysis list fails; amber line in Settings after 5 days; ::warning:: after 3) C1 Stock discovery silently OFF since 2026-12-09 (StockAnalysis list page fails, 56 runs; universe `checked` 2026-12-08; Settings still
  says listings join by themselves) — log status + rows, fallback, warning after 3 days.
- [x] (`now.chg`: TradingView only after an observed change) C2 SAMA repo shown as a cut to 4.50 % (TradingView value stamped with the fetch day) while BIS shows a hike to 4.75 % on 2026-12-10
  (`_repoNow` ~22294) — display only.
- [x] (`fillClosesFromOhlcv` in the market job; failed its test but switched ON by the owner 2026-12-22 (more complete data); `CLOSES_REFILL=0` = off) C3 ~3.5 % of real trading days missing from snapshot closes (Yahoo drops single-stock days, merge discards) — refill from data/ohlcv
  (would move price-based scores slightly).
- [x] (`top` = settled trading day; suspended = v 0 and av 0 → `delisted`) C4 OHLCV top-up marks illiquid stocks done before the close → 1–2 days behind (ohlcv.mjs ~213/379; 9626 9634 9604); suspended stocks
  never flagged (2210 since 2026-04-29, 9616 since 2025-09-30 — still scored and ranked) — use zero volume.
- [x] (all three) C5 Data jobs do not check out `ref: main` (only signals does) → stale base + failed push (6 Dec backtest, issue #4).
- [x] (server push removed v20261228i: the Android app does the alerts) C6 OWNER ACTION: secret TASI_PUSH not set → server push inactive.
### D — phone data, UX, guide, notes
- [x] (v20261222d: `_snapFresh` → one TradingView request instead of the Yahoo proxy phases (~2,000 → 66 requests); no-cache + ETag; sw.js skips data/ohlcv) D1 ~1,850–2,140 CORS-proxy requests on the first open each day (Yahoo quotes + 10-year history for 292 stocks, redundant with the
  snapshot; a working proxy could overwrite cleaned closes via preferNew); 6.15 MB snapshot re-downloaded every 15 min (no ETag); OHLCV
  files cached twice (sw.js + page cache); the weekly Drive copy keeps all files in memory.
- [x] (Vision 2030 table/tab, macro block and composite verdict removed; `getDivConsistency` from dividend events) D2 Built-in old tables shown as facts (dividend safety/consistency from an 18-stock list; Vision 2030 35/100 outside a 28-stock list;
  Chart tab fixed macro text "SAMA 5.5 %, TASI 10,000–12,500"); Chart tab "Technically Bullish 71" vs Technical 50 / below the 200-day.
- [x] (`_STAGES_TXT`) D3 Deposit advice contradiction: risk dial "buy in stages" vs planner "invest promptly".
- [x] (done except: Radar tab still long (words)) D4 Backtest Summary leads with an old +4.5 % strategy (the card's rule only in Lab); 73 of 107 main-screen tap targets < 32 px, 7–8 px
  labels; Radar tab ~1,300 words; price alerts only fire while the app is open; guide: statements "daily", 4 non-existent stock tabs,
  "push not supported", Fair Value card weight.
- [x] (docs/dev/HISTORY.md) D5 CLAUDE.md 244 KB (~60k tokens every session) → keep ~40 KB (rules, layout, current sections, last 10 entries), move the history
  to docs/dev/; three conflicting "Tests:" lines at the top.
### Verified sound
Combined ranks stocks (3 m IC 0.14, adj. t 3.9, both halves; Main top 25 +7.1 %/yr vs −6.6 % established Main, −19.0 % bottom 25);
headline portfolio numbers exact (XIRR/CAGR to 0.000 bp; Σ total-return bars = card); allocation planner 20,000 random plans, no rule
broken; no holding reaches a third party (third-party calls carry whole-market ticker lists only); repo + last 300 commits clean; no page
errors / NaN; `_rfOverride` never leaks; static checks clean (306 handlers resolve, no duplicate functions); all tests pass (3,227
assertions); live record adds up (no December rebalance due — next ≥ 3 Jan); every data job green since 6 Dec; repo ≈ 0.35 MiB/day.

## Log (newest last; older entries in docs/dev/HISTORY.md)
- 2026-12-29 v20261229d Owner (screenshot of a sold holding): "can I get a button to transfer to the main stock analysis in my portfolio" → 📊 Stock analysis at the top of every Saudi holding (`.an-b`; also sold ones). The old small "Screener" link and all "Open stock" links of the Radar had opened the
  stock page BEHIND the portfolio (same layer, earlier in the page; the phone style sets `.mo` to z-index 300 !important) → `_moTop` in `openModal`: above every open window; the windows below stay open, closing brings them back. Any new window opened from another one: check it at 360 px with a real tap.
  App 1.26 published the same day (same app as 1.24, clean history); the owner deletes the releases and tags 1.13 / 1.19 / 1.21 / 1.24.
- 2026-12-29 v20261229e Owner: "Do your idea" → THE BACK BUTTON closes the top window (`_bk*`, after the Escape handler): one history entry per open window, pushed when a MutationObserver sees it open (never re-pushed on a back press: Chrome skips entries added without a tap), removed with
  `history.go` when closed by ×. A new window (`.mo` directly on `<body>`) takes part by itself; a window toggled by style needs its id in `_bkWins` and `_bkInit`, one with its own close function also in `_BK_CLOSE`. Off inside the test design's frame. Unsaved typing in the add / CSV / entry forms → a question.
  Tests: back_button (stand-in history) and the real key in android/ci/phone_test.mjs. Never call `history.replaceState(null, …)`: keep `history.state`.
- 2026-12-31 v20261231a Owner (Argaam: rights issue of 2110; asked, chose only the third of three offers): "just do 3 to standardize … I do not want to be surprised later on and I do not want to change stuff manually" → `_capPending` (in `calcCombined`, the one switch): a price reset beyond ±30 % whose share count
  has not followed → no score, rank, signal, buy, alert; chip + note; feed `cc` {d, f} with `comp` null (phones add up scores from comp); live record `hold` (neither bought nor sold). Server memory `capChg` in the snapshot, because Yahoo rewrites old prices and the jump disappears. Ends by itself.
  NOT done, the owner declined: scaling the old prices (chart, 200-day average and cloud stay wrong for months) and own share counts. Test: cap_change.
- 2026-12-31 v20261231b Owner: "Yes do it" → the live record counts a rights issue / capital reduction without a listed split as 0 % (`capitalChanges` in paper.mjs, automatic): shares × old / new price basis, row 'cap' in `splits`. Factor = the close the source NOW shows for the day of our last price, else the exchange's reference
  price, else the jump itself after 5 sessions; until then the position keeps its last price (`wait`) and is not traded. The snapshot's `capChg` cannot serve here (it misses a rewrite that came before its first run). 31 Dec was replayed from the record of 30 Dec: main 89,920 → 95,177. Test: paper.
- 2026-12-31 v20261231c Owner: "Yes do it, but make sure that there are regular check to yahoo to correct any calculations … can you make the average change over time". ONE PRICE BASIS: `_oneBasis` (steps beyond ±31 % left by `_btCleanCloses`; worked out at every load, so it ends when Yahoo rewrites) → `_btCleanFor(d).px`, used by
  `_displaySeries.c` and `_oppSeries.c` (200-day average, cloud, chart, 52 weeks). `_btCleanFor(d).c` stays UNSCALED: market value history needs price × shares of the day; portfolio sums use `_asTraded`. Test passed (one_basis_prereg.md, cards identical). `capChg.d` = first day on the new basis.
  CHECK AGAINST YAHOO in the market job (cap_change.mjs): `chk` (closes compared, corrections of 30 days; Settings line `_yahooCheckHTML`), `shc` + `shareLag`: after bonus shares Yahoo keeps price × OLD count for days (1833: 20 % too low, FV +48 → +18 %, Combined 75 → 73) → cap × ratio, `quotes[tk].mcf`, ends when the count moves.
  Never decide this from balance-sheet dates (1030, 2382, 7202 were already restated). Live record: an approximate factor is put right when `capChg` has the exact one. AVERAGE LINE: `_pv3AvgLine` (ledger rows' qty / cost, stepped), in the holding chart, the stock chart and `new/`. Tests: cap_change, paper.
- 2026-12-31 (no deploy) Owner: "evaluate all stocks that increased a lot but you missed and the stocks that dropped and you thought it will increase, and investigate the reason for each and if you have any improvement tell me" → scripts/lab/misses_results.md
  (reproducible: misses.js, misses_report.cjs). 114 of 136 rises ≥ 50 % were missed (loss-makers / dear stocks whose profit came later); 61 Buys fell ≥ 25 % (profit fell 32, market 24). The score avoids big falls, it does not find the biggest risers.
  FOUND: Yahoo repeats an older close for 30–100 % of all stocks on 54 days → the next day's double move can be erased as a "corporate action". The repair (misses_fix.js) failed its test; the three warning signs failed as rules: do not re-test.
- 2026-12-31 v20261231d Owner: "Yes, switch on the price repair and add the warning lines". Job: `repeatedDays` (closes_merge.mjs) → snapshot `repDays` (54 days, worked out again at every run, never the newest day; the stored closes stay as they are). Page: `_repDaysSet` / `_repKeep` in `_mergeStockCloses` and in the live
  chart download, so old saved copies cannot bring a day back; `_repBetween` = one session more in `_btCleanCloses` and for the 200-day average of a stock with < 200 closes; `DCF_VER` 7. 38 scores moved, nearly all by 1 point (new Buys 4040, 4325). Realistic Main 8.2 → 7.2 % a year (later half 3.5 → 1.7).
  `_buyNotes` = "Before you buy" (profit / cloud / insurer): stock page, buy lines of the card, This month; only Main Market with score ≥ 65; NEVER in a score, rank, signal, rule or order. Test: repeat_days.
  Owner: "any distribution criteria will be better?" → weights3 (same marks as weights2): no. Equal weights rank worse (t −2.14) although the card earned more; judge them on months after December 2026 when the freeze ends.
- 2026-12-31 (no deploy) Owner (screenshot of the Lab, "Trending Value · Main Mkt" +16.5 %): "What is this, it [has the] highest return" → tested again on the repaired prices (tv2_results.md): the 30 % version passes, the 20 % and 40 % versions fail, t 0.44; realistic 10.9 % (later half −2.4) against 7.2 % (1.7) for the card
  → stays an information row; candidate for the end of the freeze. Offered: a "realistic" column in the Lab.
- 2027-01-01 (no deploy) Owner: "Can you evaluate different ways to evaluate each stock sector? And is our current system good in evaluating all stocks sectors?" → scripts/lab/sectors_results.md: one score stays. It orders stocks rightly INSIDE the sectors (t 5.4; proven in 6 of 13 groups, not shown for
  banks, commodities, healthcare, financing); professional methods per sector, a search per sector, insurers by ROE, 14 corrected labels and sector strength as a rule all failed. Only price strength predicts whole sectors (cheap sectors did worse). Insurers: right order, but Buys −14 % in 12 months (note exists).
- 2027-01-01 v20270101a Owner: "Do both" → (1) Lab: EVERY rule has realistic figures (`_btRealRun` stores all rules + `refs`, in `real` and `real.late`); `_btLabReal` gives the Lab its rows, order (realistic later half), verdicts and answers; "Simple test" = the old figure beside it; a result without them shows the old table. The
  card's rule is marked "your rule". Realistic: score ≥ 80 12 → 2 %, Trending Value 16.5 → 10.9 (later half −2.4), card 10.9 → 7.2 (1.7), at most 3 per sector (Main) 10.5 (2.0): a candidate for the end of the freeze, not before. (2) "Strongest sectors now" (`_sectorStrength`, `#mkt-sectors`, market panel): the page's own
  sector names, Main Market, ≥ 3 stocks; holds for them too (sectors_names.cjs: 3.7 points in 3 months, 39 of 54 months, later half 2.3). Information only: NEVER in a score, rank or rule. Test: lab_real_sectors.
