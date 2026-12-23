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
  `TASI_statements_bulk.json`, `TASI_prices_bulk.json`, `TASI_ohlcv_cache.json`, `TASI_data_backup.json`. Fields may be ADDED
  (old clients ignore them), never removed or renamed.
- **Every deploy of the page:** bump `var V='YYYYMMDDx'` near the top of `TASI_Dashboard.html` AND add
  `vYYYYMMDDx · what changed, in plain language` to `#ver-label`; keep ONLY the last 3 entries. Update `docs/guide.html` (version line at
  its end) when behaviour changes. Bump `CACHE` in `sw.js` when `app/*.mjs` or `scripts/lib/signals_diff.mjs` change.
- **Workflow:** work on the session's `claude/...` branch → syntax check + tests → commit → `git fetch origin main && git merge
  origin/main` (data jobs commit to main several times a day) → push the branch → push the same commit to `main` (owner authorised).
  Then check the Tests and Pages runs with `gh api` (REST only; `gh auth status` looks broken but `gh api` and `git push` work).
- Commit messages end with the attribution lines the system reminder specifies. No model names anywhere else in the repo.
- Never commit or print secrets (`DATA_KEY`, `TASI_PUSH`, VAPID keys). No pull requests unless asked.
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
- Agents: five big agents at once exhaust the usage window. Run at most two, give them only what they need, have them commit early.

## Layout
- `TASI_Dashboard.html` (~28.8k lines, all JS inline; grep names, lines drift):
  - scores: `_syncStmtMetrics` (one definition of P/E, P/B, yield, ROE), `scoreFundamental`, `scoreBuffett`, `scoreFundamentals` / `_fundsScore`
    (what the user sees), `scorePEGFor`, `dcfUpsideToScore`, `_momScoreOf`, `_combinedWith` / `calcCombined`, `_liveRankRefresh`; helpers
    `_ttmSum`, `_isSemiAnnualRows`, `_normalizedEarnings`, `_profitSpike`, `_piotroski`, `_buffettBook`, `_shareFactorTimeline`, `_corpEv`
  - fair value: `buildDCF` (`DCF_VER`, bump when results change), `_betaVsTasi`, `_reverseDCF`, `_rateSens` (`_rfOverride`)
  - prices: `_btCleanCloses` / `_btCleanFor` (repairs), `_displaySeries` (what is shown), `_oppSeries`, `_trend200`, `_cloud`, `drawChart`, `_ohlcvLoad`
  - statements: `loadRepoStatements`, `_mergeStmtByAge`, `buildFinancials`, `_stmtFillGaps` (display only), `_dataChecks`
  - portfolio: `_portV3*` / `_pv3*` (ledger replay `_pv3Rebuild` — NEVER bypass it, push explicit rows then persist; Drive merge
    `_portV3MergeData`; `_portV3TimeSeries`; radar `_pv3RadarRank`; Strategy card `_stratEvaluate`; allocation `_alloc*` / `_pv3Alloc*`)
  - market panel: `_buildMktValHistory`, `_marketConditions`, `gdpForBuffett`, `_rates*`
  - backtest: `_btStockAt` (point-in-time clone), `_btRun`, `_btLabRun`, `_btHoldPickGate`, `_btSelfChecks`, `showBacktestPanel`
  - gold card: `_goldEval` (pure), `_goldEvalHTML`, data/gold_long.json (monthly since 1968 + US CPI + official gold holdings `cb`, grown by the market job: `scripts/lib/gold_long.mjs`)
  - app: `_app*`, `_push*`; Android hand-over `_and*` (list → app through an intent, `#app=<token>`); Drive: `gd*`, `_gdPutJSON`; tabs `_PTABS`; small print = CSS class `.xn` (one line, tap to expand) / `.xn2`
- `android/` native app (Kotlin): opens the page in Chrome (Trusted Web Activity / custom tab → same storage + Google sign-in), WorkManager check
  every ~2 h runs the page's OWN alert code (`scripts/build_android_js.mjs` → assets/alerts.js) in Android's JavaScript sandbox, price alerts from one
  whole-market request, month widget, status page. `.github/workflows/android.yml` builds it and runs `android/ci/phone_test.mjs` on a virtual phone
  (pictures come back as `PIC` lines in the job log: artifact storage is blocked in the sandbox, and so is dl.google.com → no local build). Release:
  run it by hand on main with secret `ANDROID_KEY` → signed TASI.apk under Releases. A new SIGNALS_SCHEMA needs a new app build.
- **Phone look** (`<style id="phone-style">`, his phone is 360 px wide): every text size goes through `--fz` (scale 1.2) with floor `--fm` (10.5 px); inline `font-size:Npx` is
  overridden by attribute rules, chart text by `_cf()`; `--mono` = the normal font on phones. Inline sizes are scaled by themselves; in a style sheet write `max(var(--fm,0px),calc(var(--fz,1)*Npx))`.
  Check changes with full-page pictures at 360 px (dark), then 1280 px.
- `docs/guide.html` user guide · `sw.js`, `manifest.webmanifest`, `app/alerts*.mjs` installable app and alerts.

## Data jobs (GitHub Actions → `data/` on main)
| Workflow | When | Writes |
|---|---|---|
| market-data (`fetch_market_data.mjs`) | several times per trading day | market_snapshot.json (quotes, closes, TASI, gold GC=F, BTC, events, GDP, rates), universe.json (stock discovery), ohlcv/*.json |
| statements-data (`fetch_statements.mjs`) | Sunday 03:00 UTC, + pushes to its own code | statements_snapshot.json (Yahoo, then StockAnalysis supplement, then data checks), statement_dates.json (day each period was first seen, since 2026-12-22 — for a later backtest with real publication dates) |
| signals (`build_signals.mjs`) | after either of the above | signals.json (scores, ranks, events), paper.json (live record), server push |
| backtest (`run_backtest.mjs`) | after statements, Saturday 14:00 UTC | backtest.json |
- Pure libs with full schemas in their headers: `scripts/lib/{closes_merge,dividends,ohlcv,rates,universe,sa_supplement,stmt_checks,signals_diff,paper,webpush,data_crypto}.mjs`.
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
  Conservative), rebuilt single Fundamentals lists, gold timing (daily tools since 2000; 28 methods + 3 combinations on 50 years incl. central-bank buying, fund flows, debt, money: gold2_results.md, gold3_results.md; buy-only signals and day of the month on daily prices: gold4_results.md), equal weights and a searched split (weights2, on the completed data).

## Owner decisions
Missing trading days are filled in although the backtest reads lower (2026-12-22). Score split stays 35/25/15/25 (re-tested the same day). Focus = TASI Main Market. No growth score/column, no sector-concentration hint, no special-situation flag. Nomu/IPO-era price moves stay as they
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
- [ ] C6 OWNER ACTION: secret TASI_PUSH not set → server push inactive.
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
- 2026-12-22 Notes split: full history archived verbatim in docs/dev/HISTORY.md; `tests/run_parallel.sh` added.
- 2026-12-22 v20261222a Batch A of review #3 (see the ticked items). Parity: only 5110 moved materially; paper byte-identical.
- 2026-12-22 v20261222b Batch B. `_pv3SplitsFor` / `_pv3SplitFactor` (dividends + month-end marks on the share basis of the day), `_pv3GdRev` (Drive
  version check before upload), all copies merged, `_stmtBulkFailedAt`. Fake-Drive scenarios S1–S4 pass (session scratch drive2.cjs).
- 2026-12-22 v20261222c Batch C (data jobs). New: `scripts/lib/stmt_dates.mjs`, `tests/data_jobs.test.mjs`. All data workflows check out `ref: main`.
- 2026-12-22 v20261222d Batch D (phone data, touch sizes, outdated content out, one rule for new money). Parity 292/292, paper byte-identical.
  REVIEW #3 COMPLETE. Open owner item: TASI_PUSH secret (C6).
- 2026-12-22 v20261222e Owner: "fill in the missing days, do all suggestions, better split if there is one". `_pv3TodayHTML` = 📅 This month,
  `_pv3VsRule` / `_pv3StockTWR`, `_pv3MissingBonus` (asset field `bonusSkip`, additive), `_inst*` (localStorage `tasi_last_list`: last final table
  page), `_btPub` (realistic pass uses data/statement_dates.json), radar rows collapsed. weights2 study: no better split. Tests: portfolio_month.
  Backtest on the completed data: card Main 11.4 (21.8 / 2.8), realistic 9.2 (14.1 / 5.2); cash 4.8.
  signals.yml also checks out `ref: main` for every trigger (a hand-started run collided with the automatic one → issue #5).
- 2026-12-22 v20261222f Owner: "develop an Android app and test it" + "search all methods to time gold and backtest them". Gold: 19 methods and 2
  combinations on 50 years monthly (prereg first), none passes both eras → 🥇 card recommends steady buying to the target share + three readings with
  what followed them; the old gold score is no longer shown in the radar. Android app + end-to-end phone test (see Layout). Also: alerts now see gold
  held in grams (`_appMyList`). Tests: gold_eval, android_app.
- 2026-12-22 v20261222g `openModal` draws the overview at once (`_modalReady`) instead of after the extras download. Phone-test lessons: the virtual phone
  updates Google services after its start (closes Chrome) → the test reopens; `a && b` hides a failed build step under `bash -e` → separate lines.
- 2026-12-23 v20261223a Owner: "can I add variables like how much central banks are buying?" → gold3 study (9 variables + 1 combination, prereg first): none passes;
  cb12 has the wrong sign since 2000. Shown as an information line (`_goldEval().cb`, IMF IL G001 RGV_REVS, updated by the market job).
- 2026-12-23 v20261223b Owner: "review every page and tab … neat", "save my login", "remove the link above", "notice to download updates". Phone look rebuilt after a
  picture tour of ~35 screens; `_gdTok*` / `_gdHint` (token kept for its hour in localStorage `TASI_gd_tok`, account for `login_hint`), ☁ chip in the header;
  `_andUpdate` bar + app notification for new releases; full screen (TWA) tested, waits for the owner's repo `omarvita.github.io` with assetlinks.json
  (cert SHA-256 ED:AE:7F:21:82:99:A9:AB:D3:82:C8:5A:CE:79:3D:15:9E:B7:D1:7B:E3:9E:40:FC:C5:C9:FB:2E:5C:DF:27:2D).
- 2026-12-23 Owner asked to make "200-day + cloud" the default rule: NOT changed. Lab 16.8 vs 11.4 %, but realistic 9.9 (20.2 / 2.0) vs 9.2 (14.1 / 5.2), monthly t 1.44,
  4 of 57 months make the whole gap (June 2022 alone 9.5 pts); its real plus is the smaller fall (13 vs 25 %). Selectable on his card; tracked live (`mainCloud`).
- 2026-12-23 App 1.19 published (update notice, full-screen mode, version in the hand-over link). Phone-test lessons: `continue-on-error` shows a failed first try as
  "success" (read `outcome` / the log); killing Chrome alone leaves the TWA's own window → use `am force-stop` for both; judge by the window on the screen.
  OPEN, owner: create the public repo `omarvita.github.io` → then add `.nojekyll` + `.well-known/assetlinks.json` (package com.omarvita.tasi, fingerprint above).
- 2026-12-23 v20261223c Owner: "Shorten the radar tab" (1,550 → ~200 visible words): one `<details class="sl" data-sid>` line per action (`line` / `fold` in `_pv3StrategyHTML`),
  profit warnings stay visible, evidence / settings / gold readings / holdings folded. Owner: "pop-up says notifications are off" = Chrome's own permission for the older web
  alerts; opened from the app they are switched off and Settings shows only the app's part (`_andTok` in `_appOnReady`, `_appRenderSettings`).
- 2026-12-23 v20261223d Owner: ONE Buffett checklist (`_fundsChecklist`: 12 scored + 7 book rules for information, by topic; `_bookChecklistHTML` removed), filter button beside
  the search (`.flt-row` nowrap: real Chrome gives an input a wider default than the test browser), TASI YTD = `_ytdFrac` (last close of the previous year; page + market job). Test: ytd.
- 2026-12-23 v20261223e Owner: "do another thorough check" + "when to buy gold only, not to sell". New harness idea: load the page under ~28 conditions (slow, late, failed, cut-off, retried,
  offline, odd outside answers, New Year, February) and compare every stock value and text line with a clean load. Found and fixed: a failed statements / prices file counted as loaded → another
  buy list without a word (`_loadSt.err`, `_loadFailed`, `_loadPatient`, `_loadRetry`; no list while a file is missing); statements older than 45 days were thrown away (now used, `_dataOldTxt`
  says the date); fair values from before the statements stayed (also 30 days on Drive) → `_fvKey` (additive `dcfResult.src`); one TASI painter `_tasiPaint` (`tasiIndex.live` beats the server,
  a Drive copy does not); Drive renewal on `click` (touch `pointerdown` cannot open a window) and not after the user closed it; typed fields survive a redraw (`_keepTyped`); app: price alerts
  checked first. gold4 study: 35 buy-only rules, none passes. Tests: fair_value_data.
