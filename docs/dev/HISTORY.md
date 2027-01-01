# Project history (archive)

Verbatim copy of CLAUDE.md as of 2026-12-22 (every review, study, design note and deploy since 2026-11-30). Current working notes: /CLAUDE.md.
Grep this file for an area or idea; its line numbers, test counts and "OPEN" items may be out of date.

---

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
  Tests: `node tests/run_tests.mjs` (398 assertions + imports tests/backtest.test.mjs 368 + tests/asset_backtest.test.mjs 60 + tests/rsi_forecast.test.mjs 83 + tests/table_cols.test.mjs 97 + tests/panel_tabs.test.mjs 103 + tests/statements_supplement.test.mjs 63 + tests/stmt_checks.test.mjs 118 + tests/data_crypto.test.mjs 69 + tests/signals.test.mjs 98 + tests/app_alerts.test.mjs 57 + tests/display_series.test.mjs 55 + tests/paper.test.mjs 165 + tests/market_valuation.test.mjs 42 + tests/gdp.test.mjs 85 + tests/paper_view.test.mjs 12 + tests/closes_merge.test.mjs 49 + tests/dividends.test.mjs 29 + tests/universe.test.mjs 57 + tests/common_equity.test.mjs 14 + tests/guru.test.mjs 62 + tests/guru_view.test.mjs 107 + tests/portfolio_alloc.test.mjs 134 + tests/fundamentals.test.mjs 78 + tests/fundamentals_view.test.mjs 128; run_tests own count now 484, backtest.test.mjs now 490, panel_tabs 105, table_cols 115, guru_view 109, ui_state 18) and `node tests/portfolio_ledger.test.cjs` (139 assertions:
  Tests: `node tests/run_tests.mjs` (398 assertions + imports tests/backtest.test.mjs 368 + tests/asset_backtest.test.mjs 60 + tests/rsi_forecast.test.mjs 83 + tests/table_cols.test.mjs 97 + tests/panel_tabs.test.mjs 103 + tests/statements_supplement.test.mjs 63 + tests/stmt_checks.test.mjs 118 + tests/data_crypto.test.mjs 69 + tests/signals.test.mjs 83 + tests/app_alerts.test.mjs 37 + tests/display_series.test.mjs 55 + tests/paper.test.mjs 120 + tests/market_valuation.test.mjs 42 + tests/gdp.test.mjs 85 + tests/paper_view.test.mjs 7 + tests/closes_merge.test.mjs 49 + tests/dividends.test.mjs 29 + tests/universe.test.mjs 57 + tests/common_equity.test.mjs 14 + tests/webpush.test.mjs 114; run_tests own count now 484, backtest.test.mjs now 467) and `node tests/portfolio_ledger.test.cjs` (139 assertions:
  Tests: `node tests/run_tests.mjs` (398 assertions + imports tests/backtest.test.mjs 368 + tests/asset_backtest.test.mjs 60 + tests/rsi_forecast.test.mjs 83 + tests/table_cols.test.mjs 97 + tests/panel_tabs.test.mjs 103 + tests/statements_supplement.test.mjs 63 + tests/stmt_checks.test.mjs 118 + tests/data_crypto.test.mjs 69 + tests/signals.test.mjs 83 + tests/app_alerts.test.mjs 37 + tests/display_series.test.mjs 55 + tests/paper.test.mjs 120 + tests/market_valuation.test.mjs 42 + tests/gdp.test.mjs 85 + tests/paper_view.test.mjs 7 + tests/closes_merge.test.mjs 49 + tests/dividends.test.mjs 29 + tests/universe.test.mjs 57 + tests/common_equity.test.mjs 14 + tests/ohlcv.test.mjs 137; run_tests own count now 484, backtest.test.mjs now 467) and `node tests/portfolio_ledger.test.cjs` (139 assertions:
  ledger migration/backdating/CSV order/Drive merge/modified Dietz/DRIP/benchmark + vs-TASI stats, zakat, income).
  Both run in CI. Browser smoke: serve repo (python3 -m http.server), Playwright Chromium, route
  `**/chart.js@4.4.1/**` to a local Chart.js (CDN blocked in sandbox); give parallel agents distinct ports.
- Commit messages end with the attribution lines the system reminder specifies.
- `gh auth status` reports an invalid token but `gh api …` and `git push` work.

## Layout
- `TASI_Dashboard.html` (~14.8k lines, all JS inline). Key areas (grep names, lines drift):
  portfolio `_portV3*` (~1050–3100, render ~5100–5400); scores `scoreTechnical`,
  `scoreFundamental`, Buffett, PEG (~6300–6900); TTM/semi-annual `saVal` (~6830);
  DCF/fair value `computeValuation`/`compositeFV` (~9900–10700); market valuation
  `_mpeCalc`, `_marketConditions`, `_buildMktValHistory`, `_capeSeriesFromRecon`,
  `_computeOverallScore` (~12950–14300).
- DAILY OHLCV per stock: `scripts/lib/ohlcv.mjs` → `data/ohlcv/<CODE>.json` + `data/ohlcv/index.json` (market-data job, after the
  snapshot; chart candles / Volume / Stochastic / ATR + liquidity `adv` only — NO score/backtest reads it) — see the 2026-12-14 OHLCV entry.
- `scripts/fetch_market_data.mjs` → `data/market_snapshot.json` (Action `market-data.yml`, 3×/day; also GDP: `gdp` World Bank annual,
  `gdpQ` IMF QNEA quarterly, `gdpF` IMF WEO annual forecasts — see the 2026-12-04 QUARTERLY GDP entry).
- `scripts/fetch_statements.mjs` → `data/statements_snapshot.json` (WEEKLY — Sunday 03:00 UTC since 2026-12-06; backtest.yml re-runs after it via workflow_run) — Yahoo,
  then StockAnalysis supplement `scripts/lib/sa_supplement.mjs` + safe literal parser `scripts/lib/sa_parse.mjs`.
- STOCK LIST: page `STOCKS`/`MORE_TICKERS` + `data/universe.json` (automatic discovery, see the 2026-12-06 v20261206k entry) —
  every job's ticker list = page ∪ universe.
- `scripts/build_signals.mjs` → `data/signals.json` (Action `signals.yml` after every successful market-data / statements run;
  headless page like run_backtest; pure diff `scripts/lib/signals_diff.mjs`) — see SIGNALS FEED section.
- `docs/guide.html` user guide (update when behaviour changes).
- `TASI_Dashboard_test.html` is a stale copy on the same origin (shares storage keys). Owner decided (2026-12-01)
  to KEEP it — don't propose deleting it again.

## DATA ENCRYPTION (dormant — built 2026-12-03, NOT switched on)
Owner wants the public third-party snapshots `data/market_snapshot.json` + `data/statements_snapshot.json` encrypted with
his passphrase. Code is in place but does NOTHING until BOTH switches exist (two-key switch): repository secret `DATA_KEY`
AND repository variable `DATA_ENCRYPT` = `1`. Until then the jobs write plain JSON byte-identical to before.
- `scripts/lib/data_crypto.mjs` (Node built-ins): envelope `{tasiEnc:1, kdf:{alg:'PBKDF2-SHA256',iter:310000,salt}, alg:'AES-256-GCM',
  iv, gz:true, ct}` (base64, GCM tag appended to ct as WebCrypto expects; plaintext = gzip(JSON); passphrase trimmed + NFC on
  both sides). `encryptJSON`/`decryptEnvelope`/`isEnvelope`/`readDataJSON`/`readPrevSnapshot`/`writeDataJSON`. Errors carry
  `code` DATA_LOCKED / DATA_BAD_KEY / DATA_BAD_ENVELOPE. `readPrevSnapshot` = old "missing/corrupt → null", BUT an encrypted
  previous snapshot it cannot open THROWS → the job fails (+ issue) instead of dropping carried TASI/gold/BTC history or
  statements. The data jobs read it whenever the secret exists (even with DATA_ENCRYPT off) — needed to switch off/rotate.
- Workflows pass `DATA_KEY: ${{ secrets.DATA_KEY }}` + `DATA_ENCRYPT: ${{ vars.DATA_ENCRYPT }}` (market-data, statements-data,
  backtest). `scripts/run_backtest.mjs` puts DATA_KEY into the page's localStorage `tasi_data_key` (addInitScript) and fails
  fast on `window._dataLocked`. `data/backtest.json` stays PLAIN (derived results).
- Dashboard: ONE loader `_fetchDataJSON(url, ms)` for both snapshots (plain → unchanged; envelope → `_dataDecrypt`: WebCrypto
  PBKDF2 → AES-GCM → DecompressionStream, derived key cached in memory). Passphrase only in localStorage `tasi_data_key`
  (`_DATA_KEY_LS`; per device, never in Drive payloads, never logged). Locked → snapshot skipped (as if missing), dismissible
  banner `#data-lock-banner` ("Data is locked — enter your data passphrase in ⚙ Settings → Privacy"), `_dataLockState`.
  Settings → Privacy: `#data-key-input` + `saveDataKey()` (a passphrase that does not open an encrypted file is NOT kept;
  locked snapshots re-loaded in place via `_dataReloadLocked`) / `clearDataKey()`, status `#data-key-status`.
  `TASI_Dashboard_test.html` (stale copy) cannot decrypt → runs without snapshots once encryption is on.
- Verified 2026-12-03: tests/data_crypto.test.mjs (Node envelope opened by the dashboard's own code in a vm, real snapshots
  byte-for-byte); Playwright smoke (encrypted copies served from scratch): key → 246/246 scored, scores identical to plain;
  no key → banner, 0 page errors, wrong passphrase refused, right one unlocks in place; headless backtest on encrypted data
  with DATA_KEY = same results as plain (self-checks 0 diff); without / wrong key fails in ~1 s with the reason.
- ⚠ REPO GROWTH once on: ciphertext never delta-compresses. Plain snapshots cost git only small deltas per commit; encrypted
  ones cost the full ~0.85 MB (market, up to 5 commits/trading day) / ~0.7 MB (statements, daily) every commit ≈ 70 MB/month,
  ~0.9 GB/year (GitHub recommends repos < 1 GB; Actions use shallow checkouts so CI is unaffected). Remedy if it matters:
  publish Pages via `actions/deploy-pages` with the data files in the artifact instead of committing them (bigger change).
- ACTIVATION CHECKLIST (owner):
  1. github.com/omarvita/Tasi-Dashboard → Settings → Secrets and variables → Actions → **Secrets** tab → New repository
     secret: name `DATA_KEY`, value = a long passphrase. Keep a copy in a password manager — if it is lost the encrypted
     files cannot be opened (the jobs then fail loudly instead of overwriting; recovery = restore the last plaintext
     versions from git history).
  2. Same page → **Variables** tab → New repository variable: name `DATA_ENCRYPT`, value `1`.
  3. Optional, to encrypt at once: Actions → "Market data snapshot" → Run workflow, and "Statements snapshot" → Run workflow
     (the backtest re-runs by itself after the statements job). Otherwise the next scheduled runs encrypt.
  4. On EACH device/browser: dashboard ⚙ Settings → Privacy → type the passphrase in "Data passphrase" → 💾 Save (the
     🔒 banner appears on a device until this is done).
  - Old plaintext copies REMAIN in the public git history (and in any fork/clone); removing them needs a history rewrite
    (git filter-repo + force-push of main) — not done.
  - Switch OFF: delete the variable (or set 0) and keep the secret until both data jobs have run once (they read the
    encrypted file with it and write plain). Change the passphrase: switch off → both jobs run once → change the secret →
    switch on → new passphrase on each device.

## FULL REVIEW #2 — 2026-12-05 (5 reviewers: code, portfolio/security, pipeline, economist, UX) — OWNER: "do all"
Status: [x] done · [~] partly · [ ] open. Batches in this order; each batch deployed when done. Never name the owner's holdings here.
Reviewer scratch (session-local, may be gone): scratchpad review/ (code), review2/ (portfolio e2e), review3/ (pipeline), review5/ (UX).
### B1 Privacy
- [x] (v20261205b) `EXTERNAL` = 20 widely held ETFs in one spark batch (never shorten it to what someone owns); log prints counts only.
- [x] (v20261205b) no automatic `_portV3RefreshLinkedFunds` on panel open; ⚙ Tools "⟳ Linked fund prices" on request (returns bool);
  proxy notes on the fund-link form and "Fill All Dividends". Guide asset table + linking section.
- [x] (2026-12-06, owner: "rewrite the git history") Old fund codes + fund names REMOVED from git history: git-filter-repo 2.43
  `--replace-text`/`--replace-message` (expressions kept only in the session scratchpad — they contain the codes; never commit them),
  PARTIAL rewrite `--refs main <branch> ^193d1c3 ^b1ddc6e` (frontier = last commits before the first affected one, 2026-06-20) so the
  1,203-commit prefix incl. GitHub's signed first commit and the May branches keep their IDs (a full rewrite strips signatures → every ID
  changes); 882 commits rewritten, first changed old ca075be; tip tree byte-identical (site unchanged); data workflows disabled during the
  force-push (--force-with-lease) and re-enabled. Local clones/worktrees made before 2026-12-06 18:50 UTC hold the OLD history — re-clone or
  `git fetch && git reset --hard origin/<branch>`; never push old history back. GitHub still serves the orphaned old commits by exact SHA until
  GitHub Support purges them (owner's call; first changed commit ca075bedb131e4284bcc9b2375c6e21ceb7a5845). Left in history on purpose: the
  months when the market job priced a single US ETF (it is now one of 20 in the public list).
### B2 Price-history pipeline — [x] ALL DONE v20261206d (agent, merged; restore run on main)
- `scripts/lib/closes_merge.mjs`: `mergeCloseSeries(prev, fresh, {innerOk, maxYears})`, `mergeClosesMap` (`glitchDays(freshMap)`: an
  interior day missing from fresh is kept only if ≥ 25% of spanning series lack it = a market-wide Yahoo gap; single-stock placeholder
  bars Yahoo removed are NOT kept), `mergeExternalSeries`, `describeMerge`, `fillFromOlderSnapshot` / `newRestoreAcc(cur)` / `closesSpan`.
  Leading/trailing days always kept (last close day can't move back — throws if it would); split rescale by the overlap ratio, disagreeing
  days dropped + logged. Job: `freshCloses` = this run only (derived quotes / delisting clock); `closes` = merged; `STOCK_HIST_YEARS` 30.
  NEVER switch back to replacing closes.
- `scripts/restore_closes_from_git.mjs` (one-off; current file wins; newest revision first; needs a FULL clone — `git fetch --unshallow`):
  RUN 2026-12-06 on main: 403 revisions → +21,027 days on 240 stocks, first close 2021-12-05 → 2021-06-17, restored 2026-05-28 ×223,
  2026-09-23 ×12, 2026-11-15 ×233; 538 days rescaled (splits), 257 dropped (2360.SR overlap disagreed).
- `scripts/lib/dividends.mjs`: `guardQuoteDy` (DY_MAX 0.2, 3× 13-month events, floor 1% → 3091.SR 35.9% nulled); `collectDivPay` /
  `pairPayDate` / `mergeDivPay` / `parseCalendarEvents` → ADDITIVE snapshot `divPay:{fetched, stats{stocks,pairs,v7,ce,ceReq,ceFail},
  data:{tk:[[exSec,paySec]]}}` (v7 `dividendDate`/`exDividendDate`, then quoteSummary calendarEvents ≤ 60/run, 8 failures stop; pay ∈
  [ex, ex+120 d]). VERIFY first real run log "dividend pay dates: N stocks (v7 x, calendarEvents y), pairs total z".
- `data_crypto.readPrevSnapshot`: only a missing file → null; unparsable / non-object → throws `DATA_UNREADABLE` (both data jobs).
- `sa_supplement.supplementPeriod` / `applyDeferred` / `CORE`: verify against this run's `yahooFresh` only; no-Yahoo statements get core
  figures merged (older periods kept); `fetch_statements` `yahooStatus` ok / empty / fail (fail → stock skipped this run).
- `paper.mjs`: `divPlausible` (= page rule, `DIV_MAX_FRAC` 0.5; parity 600 cases), dividends wait for a close ≥ ex-date, amounts on the
  ex-date share basis, `'corr'` rows for changed amounts; `isIntradayBuild` (`CLOSE_MIN_RIYADH` 15:30) + `today.intraday`/`today.closes`
  from build_signals → no trade / no init on an intraday build.
- Workflows: issue step `failure() || cancelled()` via `gh api` REST (3 tries); 3 push tries with rebase abort (market/statements/backtest);
  backtest `workflow_run` success + main; market-data also triggers on closes_merge/dividends libs.
- Tests: supplement 63, data_crypto 69, paper 120, closes_merge 49, dividends 29. OPEN: data-checks' StockAnalysis line choice still reads
  stored rows (picks the line only); Live tab text "next rebalance … after the close".
### B3 Portfolio data safety (keep Drive schema; additive fields only) — [x] ALL DONE v20261206c (agent, merged)
- `_pv3GdMerged` gate: `_portV3GdSave` uploads only after this session's `_portV3GdLoad` (`_pv3GdLoadRun`, single-flight) merged the Drive
  copy or found none; the load saves once when `_pv3SyncSig` differs; reset in the connect callback and `_pv3GdTokenLost`; `_portV3GdSaveNow`
  (☁ Save) merges first, asks before overwriting an unreadable file; `_pv3AfterDriveMerge` → auto dividends, `_appSyncPrefs`, render,
  `_pv3RedrawOpenAsset`.
- Auto dividends: `_pv3AutoDivReady` (`!_pv3DriveInUse() || merged`), pure `_pv3AutoDivPass` — PAYMENT DAY: `_pv3PayDateFor` from snapshot
  `divPay` (±1 d) / own median lag / +21 d (`payEst`, note "≈ estimated payment date"), moves keep id (new ts), never dated in the future,
  shares the day before the ex-date; `_pv3AutoDivReconcile` (in `_pv3NormalizeAll` and the merge: hand entry within [−15, +50] d of
  `_pv3AutoEx` wins → auto id to `delDivs`; amount follows the ledger via `sh`). Additive div fields `ex`, `sh`, `payEst`.
- Asset fields: `_pv3SetField` → `fts` {field: ms} + null clears (only target and fund ticker are editable in the UI); merge per field by
  newest edit; `createdAt` max. Import: `_pv3ImportReplace` tombstones everything not in the file. CSV: `_pv3CsvSeqs` + `_pv3CsvFixSameDay`.
  Row actions by id (`_pv3RecIdx`, `_pv3RowLabel`, `data-rid`/`data-did`, modal `data-aid`). Prefs: `_prefsMerge`/`_prefsSig`, localStorage
  `TASI_prefs_meta`, prefs file fields `watchAdd`/`watchDel`/`alertDel` + alert `ts`. Alerts: `wanted(e, mine, rules, myAssets)`, unknown
  `sig.v` → `unsupported` + `lastCheck.error`; sw.js `tasi-app-v4`. Old-client check (merge code of 2f5ec89): 9/9.
- Tests: ledger 131, app_alerts 37. e2e (scratchpad b3/): reviewer's case 210.36 → 108.58 SAR; slow Drive → first upload after the merge;
  🗑 confirm names the record; 390 px no overflow; XSS none.
- Known limits: later uploads in a session don't re-read Drive (both devices open at once → last upload wins until the next session
  merges it back; each device keeps its copy); no Drive reconnect in a session → no auto dividends that session.
### B4 Score accuracy — [x] ALL DONE v20261206e (agent, merged; backtest regenerated on the merged code)
- ONE definition `_syncStmtMetrics(d)` (first in `recomputeAllScores`; live, phone tick, signals builder, `_btStockAt` clones via `_dyCtx`):
  P/E = cap ÷ TTM COMMON net income (`ttmNIc`, `_rowNIc`; EPS × period-end shares fallback when all 4 quarters show a > 2% deduction = 8 banks
  + SEC until Yahoo's common NI arrives), EPS = price ÷ P/E; P/B = cap ÷ common equity of the NEWEST balance sheet (`_newestBS`, `_rowEqC`);
  yield = 12-month ex-date dividends ÷ price (`_dyFromEvents`, `_btCleanFor().divs`) with statement fallback; ROE same basis; negative equity
  → `negEquity` (worst leverage band, no P/B/ROE credit); stocks with statements NEVER use seed or quote values. Quotes: `_quoteCap` (snapshot
  sets shares; TV/Yahoo give price only). Half-year style vs the annual report (`_semiStyle`). PEG growth on net income.
- DCF: growth-consistent bank DDM D1 = max(DPS, EPS×(1−g/ROE))×(1+g); minority interests + non-common equity in net debt (`_rowMinority`,
  `_rowNonCommonEq`); banks/insurers no net-cash credit; `DCF_VER` 4. New statement fields `net_income_common` / `common_equity` /
  `minority_interest` (fetch_statements + page parsers, additive) — arrive with the next statements run (SEC mudaraba deducted then).
- Effects: 8010 P/E 12.4 → 18.6, 4004 8.1 → 9.6, 4292 17.3 → 12.1; 1020 yield 0.1 → 4.6%, 3091 35.9% → 0; 1120 FV 36.4 → 49.6; 4240 37 → 35;
  9641 P/E 21.8 → 11.9 (rank 31 → 14); 2190 FV 51.2 → 42.7 (rank 25 → 45); 1213 P/B 18.8 → 2.05; 166/247 Combined changed, 12 signals.
- Tests: run_tests 432+, backtest.test 406+. OPEN: SA-filled rows lack common figures (sa_supplement); D/E on total equity.
- FIRST statements run with the new fields (2026-12-06 02:39): net_income_common 73 / common_equity 106 / minority_interest 42 of 246 —
  BUT Yahoo's CommonStockEquity = total equity for SEC (mudaraba) and the banks (AT1 sukuk) → P/B and fair value of those stay on total
  equity (SEC FV still overstated); their P/E is right via the EPS × shares fallback. Possible fix (not done): non-common equity from the
  snapshot quote P/B (Yahoo's book value per share is per COMMON share) — but no point-in-time history for the backtest.
- BACKTEST regenerated on the MERGED code (B4 + B2 restored history, data to 2026-12-03, 57 rebal., split 2024-06-30, self-checks 0 diff):
  top10 7.5% (19.5/−2.6) DD 25 · hold65 10.1% (20.9/1.0) · hold65t200 14.0% (24.7/4.9) DD 19.9 · hold65t200Main 15.5% (22.8/9.0) DD 19.9 ·
  top10t200Main 13.6% (22.9/5.6). vs B4 alone on the old history: H2 IDENTICAL, H1 lower + DD higher — the restored 2021-06…12 prices make
  12-1 momentum available from 2022-06 (was 2022-12) → different picks in the falling 2022 market. Before all of it (production): 14.6/16.0.
### B5 Clarity — [x] ALL DONE (v20261205c … v20261206g)
- [x] (v20261205d) one vocabulary: `getSig` → {label Strong Buy/Buy/Hold/Sell/—, key strong/buy/hold/sell/none}; `_sigIsBuy`; screener
  filter values strong/buy(65+)/hold/sell (saved views map old Buy/Hold/Watch); Combined legend 75/65/45; radar stock rows
  `_STOCK_ZONE_WORDS` (asset zones keep 75/60/40/25, 'accumulate' label → "Buy"); build_signals probe = getSig label upper-case.
- [x] (v20261205d) radar: stocks (res.signal) need Combined ≥ 65 and no card "sell" to be best / next-SAR (`_pv3RadarRank` reads
  `_pv3StrategyState`); headline profit-spike warning. [x] (v20261206g) next-SAR: extra line when the card has free slots (new position in `strat.buys[0]` first).
- [x] (v20261205e) `#score-settling` amber line while `_scheduleFairValues` is pending/running (`_scoreSettling`); verified 0 → 234 FVs then
  hidden. Changelog: end-of-body script splits `#ver-label` into `.ver-e` blocks (source format unchanged). ([x] backtest ask-first v20261205c)
- [x] (v20261205f) `_pv3TodayHTML` (#pv3-today, top of Overview; `_pv3GoStrategy` → Radar tab + scroll) · Strategy card FIRST on the
  Radar tab · Main Market only DEFAULT ON: `_stratCfg` treats nothing stored / settings without `mv` as mainOnly true, `_stratCfgSave`
  writes `mv: 1` (a later OFF sticks); 'reset' → mainOnly true · card evidence leads with `vMain` when mainOnly (`mainLead`), all-market
  version as comparison. [x] (v20261205g) stock page: `_trendRuleLine` → card status (`_stratLabel`) when held; `_liveRankOf` returns
  the Main rank (`liveRankMkt`, `main:true`, `all`/`allN`) when cfg.mainOnly and the stock is Main → "Main Rank #x of n".
- [x] (v20261205c) market tiles: `relVerdict` → "<label> vs history · Nth %ile" + amber + "fixed scale: <abs>" when relative and
  absolute differ by ≥ 2 colour steps (`_GOOD` map); ERP tile → "Earnings-yield gap" + implied premium (gap + 2% inflation). Settings:
  confirm on resetScoreWeights / password removal / phone ⟳ Force Reload; Drive shows only Connect or Disconnect (`#gd-btn-connect/
  -disconnect`, `updateGDStatus`). Backtest with own weights only on request (`_btAuto.want`; no auto-run on open/weights change).
  Guide: tiles/gap, backtest run, Main-only paragraph (re-rank), "daily after statements", ~225 Main + ~20 Nomu.
- [x] (v20261206b) small text on phones: ≤480 px CSS overrides inline 7–9 px inside #portfolio-modal/#portv3-asset-modal/#bt-modal (→ 10/10.5 px),
  bt phone table rule 8.5 → 10 px; measured small-text items bt assets 1694 → 17, lab 412 → 37, holdings 74 → 1, 0 page overflow. [x] changelog readability; [x] (v20261206f) formatting nits (thousands separators on portfolio totals, `_appWhen` ISO dates in the alerts list, live-record names on phones, statements tab source label); [x] guide backtest numbers (v20261206e).
### B6 Method (lab-tested; only adopted if the both-halves rule holds)
- [x] (v20261206h, lab-tested, NOTHING adopted) Banks (6 of overall / 7 of Main top 25): dropping the free +3 "D/E N/A (bank)" → Fundamental
  IC fell in 3 of 4 cells + card rule worse in both halves → rejected; sector-relative margin/ROE/P/B bands → H1 up, H2 down (Fund 3m
  .129·.119 vs .096·.132) → rejected (would remove only 1 bank). Tie-break (report only): rank 25/26 share a rounded score on 39 of 57
  month-ends; unrounded order changes the top-25 set on 32 (0.7 stocks/month) → card 13.5% (24.2/4.3) vs 13.9% → tie luck ≈ 1 pt/yr, so
  rule differences of that size are noise. Harness `scripts/lab/method_lab.cjs` (dev tool, not CI).
- [x] (v20261205h) Live tab: `_paperVsTasiTR` (TASI × (1+_pv3TasiYieldNow().y)^yrs; `tasiTR`, `excess`), card "TASI + dividends",
  realistic expectation text, stop rule `_PAPER_STOP` 12 m < −12 pts / 24 m < −10 pts on trailing windows (ready dates shown);
  tests/paper_view.test.mjs (7). [ ] new track when default weights change (paper.mjs; today only a `notes` entry).
- [x] (v20261206h) Sector cap: permanent lab rows `hold65t200Cap3` / `hold65t200MainCap3` (`_btHoldPickGate(…, secOf, maxPerSector)` via
  `X.sectorK`; kept holdings never sold for the cap; a buy in a full sector skips to the next qualifying stock else cash; lab group 'sector'
  excluded from best-2 picks): 14.6% (26.0/5.0) / Main 15.7% (26.0/7.0) vs 13.9 / 14.4, same DD → within luck (t 0.3 / 0.7); Strategy card
  UNCHANGED — owner decision. [x] (v20261206a) gold/BTC "No timing evidence — hold a steady share" line in
  `_pv3AssetBtLine` when verdict tone 'none'; [x] ERP relabel (v20261205c); [x] (v20261206a) liquidity note `_liqInfo`/`_liqShort`/`_liqTxt`
  (`_LIQ_THIN_SAR` 2 m = avgVolume3M × price; 71 stocks today): stock header chip + Strategy card rows (info only).

### B7 OWNER 2026-12-06: more Buffett criteria (video youtu.be/cS2C91pUUtQ — not reachable from the sandbox; YouTube blocked)
Current scoreBuffett: ROE, net margin, D/E + debt capacity (ND/EBITDA, interest cover), P/E, P/B, dividend/capital return, FCF, current
ratio, revenue growth. Book rules (Mary Buffett & David Clark) still MISSING and computable from the snapshot fields (gross_profit 203/246,
operating_income 231, interest_expense 216, ebitda 203, capex 231, ordinary_shares_number 246, long_term_debt 168, ~5 annual years):
gross margin ≥ 40% and STABLE; interest expense < 15% of operating income; depreciation (≈ EBITDA − operating income) < 10% of gross
profit; capex < 25% (good < 50%) of net earnings; earnings consistency (no loss years, rising most years); long-term debt ≤ 4× net
earnings; share count falling (buybacks; bonus issues excluded via `_shareFactorTimeline`). Not available: SG&A, R&D, retained earnings,
treasury stock. PLAN (after B4 merges): add as Buffett checks with modest points, test in the lab (Buffett component IC 3m & 12m must not
fall in either half; card rules not worse in both halves) → adopt, else show as an info-only "book checklist" in the Buffett breakdown.
Ask the owner to paste the video's criteria list (or a screenshot) to cover anything beyond the book.
- [x] (v20261206h) `_BOOK_POINTS` / `_bookYears` / `_buffettBook(d)` (7 book rules, point-in-time, splits from `_corpEv`; banks/insurers n/a on
  gm/int/dep/capex/ltd, REITs n/a on capex; an unlisted bonus issue → shares n/a). Each tested ALONE at +5/0/−3 (fixed before testing); Buffett
  IC before 3m .0710·.1334, 12m .0020·.2335. ADOPTED only `cons` (profit every year + NI up in most of the last 3–5 FYs: +5 / profitable not
  rising 0 / any loss −3 / < 3 yrs n/a) → step "Earnings Consistency (book)", `crit.consistentEarnings` (11 criteria): IC .0718·.1344 /
  .0032·.2392, robust at +3/−2 and +8/−5; card rule 14.2 → 13.9% (24.7/4.7; H1 identical — needs 3 FYs, from spring 2024), Main 14.4 → 14.4,
  Top-10 6.9 → 9.7. REJECTED: gross margin (12m H1 by 0.0001), interest cover, depreciation (card worse both halves), capex, LT debt, shares,
  all seven together. Shown info-only in `_bookChecklistHTML` (#bf-book, Buffett tab). Today: 30 Combined ±~1, top 25 overall 4250 in / 2110
  out (Main top 25 unchanged); 4020 Buy→Strong Buy, 4019 Hold→Buy, 4331 Sell→Hold, 8260 Hold→Sell. RE-TEST gm/int/dep/capex/ltd/shares when
  5+ annual years exist. Tests: run_tests 473, backtest.test 419. Backtest regenerated on the merge (self-checks 0 diff): card 13.9%
  (24.7/4.7) DD 19.9, Main 14.4% (22.8/7.0), Top-10 9.7% (19.9/1.0).
- [ ] Paper record "new track/segment when default weights change" — SKIPPED (touches the live-record writer whose check failures block the
  signals job + schema); still only a `notes` entry.
- [x] (v20261206n) OWNER VIDEO "I Tested Buffett's 8 Stock Rules" (owner pasted the list): gm ≥ 40 % 2+ yrs, EPS up ≥ 9/10 yrs + always
  profitable, net margin > 20 %, adj. D/E = total liabilities ÷ equity (+ buybacks added back) < 0.8, interest < 15 % of op. income, LT debt
  ≤ 3–4 yrs of NI, capex < 25 % (50 %) of NI, SG&A < 30 % of gross profit (> 80 % worst). Mapping: net margin = existing scoreBuffett bands;
  EPS rule ≈ `cons` (3–5 yrs only; EPS-based variant = identical IC); gm/int/ltd/capex = book rules. NEW in `_buffettBook` (info only):
  `liab` (no treasury-stock add-back — not in data) and `sga` (new statement field `sga` = Yahoo SellingGeneralAndAdministration, page +
  fetch_statements, additive; n/a until the statements job fetched it). scoreBuffett now adds a step for EVERY scored book rule
  (`_BOOK_STEP_TXT` explanations; cons keeps its own wording + crit flag). LAB RE-TEST on the full 292-stock list (each alone +5/0/−3,
  scratch scratchpad/bv/, method_lab ~30 s/run): base Buffett IC 3m .0802·.1381, 12m .0372·.2521, card 10.6 (21.4/1.5), Main 10.8 (19.9/3.1).
  `dep` PASSED (.0828·.1385 / .0408·.2524; card 11.5, Main 12.5 (20.9/5.2), DD same) and at +3/−2, +8/−5, +5/0, 0/−3 → ADOPTED
  (`_BOOK_POINTS.dep`). Failed: gm (12m H1 −.0001), gm2 (H1), liab (H1 .0721/.0251), int, capex (H1), ltd & ltd3 (H2, card worse), shares,
  consEps (= cons). Today: 30 Combined ±1, 1321 Buy→Strong Buy, 8313 Hold→Buy, Main top 25 same set. `sga` TESTED (v20261206o) after the
  statements run (287/291 stocks, median 4 yrs): vs base-with-dep 3m IC H2 .1385 → .1378, card 11.5 → 10.7 (H1 and H2 lower), Main 12.5 → 10.9;
  +3/−2 3m H1 lower; +8/−5 same as +5 → REJECTED, info only. Backtest regenerated by the server after the push: Main card 12.5 % (20.9/5.2).
- divPay FIRST REAL RUN (market data 2026-12-06 02:36): stocks 0 / pairs 0 / v7 0 / calendarEvents 36 requests 0 dates → Yahoo has NO dividend
  payment dates for .SR stocks; auto dividends use the estimate (own median lag, else ex + 21 d, `payEst`).

## FULL REVIEW #3 — 2026-12-22 (5 reviewers: code, portfolio/privacy, pipeline, method, UX) — awaiting the owner's choice
Status: [ ] open · [x] done. Reports (session scratch, may be gone): scratchpad review6/{code,portfolio,pipeline,method,ux}/REPORT.md.
Coordinator re-checked the data behind A1: 2110 FY2025 rev 156 m / NI 202 m / op −98 m / equity −214 m; 4020 Q1-2026 NI 476 m / op −46 m.
### A — could mislead a decision now
- [ ] A1 EARNINGS QUALITY: ranks/buys on one-off or non-operating profit — 2110 Saudi Cable Main #17 BUY 73 (NI capped at 10 % of
  revenue → 43 SELL; the profit-spike note cannot fire because its multi-year average NI is negative), 4020 Al Akaria #8 77 (without the
  Q1 gain 63), 4030 Bahri (7.4× average profit; shipping not in `_CYCLICAL_SCORE` — as cyclical FV +47 % → −20 %). Proposed gate: no
  cheap-P/E / PEG / fair-value credit when NI > revenue, equity < 0 or profit mostly non-operating; shipping cyclical. Test as a
  CORRECTNESS fix — reviewer proposes a "do no harm" standard instead of "not lower by any amount" (the one-off guard missed by −0.0005 IC
  while two book rules were adopted on +0.001) — owner decision.
- [ ] A2 SEC P/E bug: `_rowNIc` 80 % filter rejects Yahoo's common NI in weak quarters and the EPS × shares fallback switches off once 3 of
  4 quarters have it → P/E 5.9 (≈ 15 correct), P/E and ROE on different earnings (11.2 vs 4.4 bn); corrected Combined 76 → 64, FV +57 → −32 %.
- [ ] A3 Radar vs Strategy card: `_pv3RadarRank` (~5484) can make a Nomu stock (card: outside, Main-only) "best buy-timing" / "Next SAR";
  the Wait list does not exclude stocks the card says to sell (Aramco row "⏳ Wait … a buy" + "⚠ Sell signal").
- [ ] A4 Loading state: seed / provisional scores shown as final STRONG BUY lists for ~20 s on a slow phone (3040 #1, then 1010/1030/1060
  with "Prices loaded 100%"); the amber "scores may change" line is hidden meanwhile.
- [ ] A5 Gold/BTC zone chips (BTC "Strong buy 80, +50 %", Gold "Avoid 20") contradict "no timing evidence"; a BTC ETF can become best /
  Next SAR; zone alerts on by default.
- [ ] A6 Return / crash honesty: shown 12.3–12.5 %/yr; with 0.4 %/side + next-day close 10.0 %, + statements 30 days later 7.5 % (2nd half
  3.5 %) vs cash ~4.9 %; live statements reach 89 % of Main stocks only by day ~64 (backtest assumes 45 → a one-month-later lag gives
  8.4 %); beta 0.94 → a 2008-style crash ≈ −45 % vs playbook "10–20 %"; Live tab compares falls with a frozen 13 % (latest backtest 21 %);
  ~450 rule variants + ~21,000 weight sets tried on the same 57 months (the 2nd half is not "unseen"); 200-day rule = moderate evidence
  (beat 399/400 random filters; monthly t 1.51), cloud weak (t 1.22). Proposed: a "realistic" backtest line, longer statement lag, honest
  wording, a ledger of rules tried, freeze the rules for 12–24 months.
### B — portfolio data safety + code bugs
- [ ] B1 Drive statements bulk: a failed download still marks it loaded (~8846–8852, 8897) → the next write replaces the file (250 → 1
  stock in a fake-Drive test); a failed search counts as "no file" → duplicate file.
- [ ] B2 Dividends after a bonus issue / split understated (auto pass ~28270, Fill All ~7188): Yahoo's amounts restated on today's share
  basis × historical shares (1010 4-for-3 → 25 % low).
- [ ] B3 Gold never priced monthly in the performance history (all of its gain in the current month; a test: max DD 5.3 vs 20.8 %, TWR 5.67 vs
  7.18 %); the 8 %-off-close trade check works per STOCK (~2645) — make it per trade.
- [ ] B4 ETF outside the 20-ticker list never priced (no manual price button; the form says auto-priced).
- [ ] B5 Two devices: a later upload drops the other's new trade until it re-merges (check the Drive version before uploading); duplicate
  TASI_portfolio_v3.json → an arbitrary one is read (~1661).
- [ ] B6 Removing the dashboard password throws (`const confirm = prompt(...)` ~984 shadows `confirm()` used ~977) → cannot be removed.
- [ ] B7 LOW: asset ticker unescaped in holdings / closed tables (~10075/10099/10139); closed-positions % counts DRIP as money in; the
  push-expired issue title shows the device name; TIPS de_ratio / fcf defined twice; dead ids fmp-key-input / port-search-results.
### C — data jobs
- [ ] C1 Stock discovery silently OFF since 2026-12-09 (StockAnalysis list page fails, 56 runs; universe `checked` 2026-12-08; Settings still
  says listings join by themselves) — log status + rows, fallback, warning after 3 days.
- [ ] C2 SAMA repo shown as a cut to 4.50 % (TradingView value stamped with the fetch day) while BIS shows a hike to 4.75 % on 2026-12-10
  (`_repoNow` ~22294) — display only.
- [ ] C3 ~3.5 % of real trading days missing from snapshot closes (Yahoo drops single-stock days, merge discards) — refill from data/ohlcv
  (would move price-based scores slightly).
- [ ] C4 OHLCV top-up marks illiquid stocks done before the close → 1–2 days behind (ohlcv.mjs ~213/379; 9626 9634 9604); suspended stocks
  never flagged (2210 since 2026-04-29, 9616 since 2025-09-30 — still scored and ranked) — use zero volume.
- [ ] C5 Data jobs do not check out `ref: main` (only signals does) → stale base + failed push (6 Dec backtest, issue #4).
- [ ] C6 OWNER ACTION: secret TASI_PUSH not set → server push inactive.
### D — phone data, UX, guide, notes
- [ ] D1 ~1,850–2,140 CORS-proxy requests on the first open each day (Yahoo quotes + 10-year history for 292 stocks, redundant with the
  snapshot; a working proxy could overwrite cleaned closes via preferNew); 6.15 MB snapshot re-downloaded every 15 min (no ETag); OHLCV
  files cached twice (sw.js + page cache); the weekly Drive copy keeps all files in memory.
- [ ] D2 Built-in old tables shown as facts (dividend safety/consistency from an 18-stock list; Vision 2030 35/100 outside a 28-stock list;
  Chart tab fixed macro text "SAMA 5.5 %, TASI 10,000–12,500"); Chart tab "Technically Bullish 71" vs Technical 50 / below the 200-day.
- [ ] D3 Deposit advice contradiction: risk dial "buy in stages" vs planner "invest promptly".
- [ ] D4 Backtest Summary leads with an old +4.5 % strategy (the card's rule only in Lab); 73 of 107 main-screen tap targets < 32 px, 7–8 px
  labels; Radar tab ~1,300 words; price alerts only fire while the app is open; guide: statements "daily", 4 non-existent stock tabs,
  "push not supported", Fair Value card weight.
- [ ] D5 CLAUDE.md 244 KB (~60k tokens every session) → keep ~40 KB (rules, layout, current sections, last 10 entries), move the history
  to docs/dev/; three conflicting "Tests:" lines at the top.
### Verified sound
Combined ranks stocks (3 m IC 0.14, adj. t 3.9, both halves; Main top 25 +7.1 %/yr vs −6.6 % established Main, −19.0 % bottom 25);
headline portfolio numbers exact (XIRR/CAGR to 0.000 bp; Σ total-return bars = card); allocation planner 20,000 random plans, no rule
broken; no holding reaches a third party (third-party calls carry whole-market ticker lists only); repo + last 300 commits clean; no page
errors / NaN; `_rfOverride` never leaks; static checks clean (306 handlers resolve, no duplicate functions); all tests pass (3,227
assertions); live record adds up (no December rebalance due — next ≥ 3 Jan); every data job green since 6 Dec; repo ≈ 0.35 MiB/day.

## Full code review — 2026-11-30 (4 parallel reviewers, main @ 313eb4c)
Status: [x] fixed · [ ] open. Fix in this order (batches).

### Batch 1 — data you can trust
- [x] **TASI index frozen since 2026-09-15** — FIXED v20261130c. Cause: Yahoo returns only 1 close for
  `^TASI.SR` on every range. `fetchTasi()` now: Yahoo history → Stooq CSV (403 from GitHub runners, kept as
  fallback) → Yahoo's single fresh quote APPENDED to the previous snapshot history (`unionByDay`, same-day
  reruns replace). Change = null when the prior close is >5 days old (no fake moves after gaps). History gap
  2026-07-16 → 2026-11-30 remains (only 2026-09-15 inside it). Offline harness: scratchpad tasi_test.mjs
  scenarios A–F. Still open: a 2nd TASI history source that works from GitHub runners to backfill the gap.
- [x] **Client merges price histories by LENGTH not DATE** — FIXED v20261130c: `_mergeStockCloses()` /
  `_mergeSeriesByDate()` (union by trading day) at snapshot apply, Drive priceData load (existing wins
  same-day), modal full-load, both `_enrichPriceHistory` passes, Drive `_tasi`, TASI Yahoo/Stooq long fetch.
  Browser smoke test (local http server + snapshot): 246 stocks closes through latest day, no page errors.
- [x] TASI staleness warning only checks snapshot `generated`, never tasi's own last date.
- [~] Gold: Yahoo spot symbols `XAUUSD=X` AND `XAU=X` both 404 (confirmed 2026-11-30) → GC=F COMEX futures
  (~0.5% from spot). Stooq 403 from runners. Needs a non-Yahoo spot source reachable from GitHub runners.
- [x] Statements job swallows errors, carries old data forever, no failure-issue step.
- [x] Snapshots never land during trading hours (commits 14:55–22:38 UTC vs crons 07:30–12:30).

### Batch 2 — portfolio ledger (keep Drive schema!)
- [x] TWR/Volatility/MaxDD/Sharpe ignored live value (used last stored history mv).
- [x] Monthly return is not modified Dietz (tooltip claims it): mid-month contributions inflate
  returns (+25% vs true +5%). Weight flows by days remaining.
- [x] **Running qty/cost not rebuilt** on backdated buy, CSV import (also applied in file order,
  newest-first broker exports skip sells), row edit/delete; NAV rows copy qty at save time.
  → fake realized gains/tax lots, holdings change after merge. Fix: replay transactions in date
  order after every change (derive qty/cost; NAV rows recomputed from replayed qty).
- [x] **Drive merge** `_portV3MergeData`: history keyed by date only (same-day buy+sell collapse),
  union resurrects deletions, edited dividend double-counted (key date+amount). Fix: per-record
  ids + deletion tombstones (ADD fields; keep schema 3 readable).
- [x] `_xirr` returned null for big losses (−50%/1y) — bracketed bisection fallback, v20261130a.
- [x] Backdated NAV entry overwrites current `navPrice` (only update if date ≥ navDate).
- [x] New asset (already owned) books whole gain in one month; ETF branch stores SAR price as USD
  (3.75×) in `_portV3SaveNewAsset`; label says SAR.
- [x] `_pv3EffSellPrice` 0.5% heuristic invents gains on genuine new sells near cost → flag sells
  from the new form, apply heuristic only to legacy rows. Time series ignores eff price (L~1960).
- [x] Total Return % denominator excludes closed-position cost; fees not subtracted.
- [x] Benchmark units shed by cost-basis drop, not proceeds → can go negative / unfair.
- [x] DRIP netting is per month — ex-date dividend in March + DRIP row in April double counts.
- [x] Auto-dividends: shares bought on ex-date counted (`<=`); exact-date dedupe misses manual entries.
- [x] "Today" via toISOString is UTC (Riyadh 00:00–03:00 = yesterday).

### Batch 3 — stock scoring/valuation
- [x] **`short_term_debt` never fetched** (no `CurrentDebt` in Yahoo timeseries list ~3595; parsers
  only map long_term_debt). D/E and DCF net debt are LT-only. Add CurrentDebt/ShortLongTermDebt.
- [x] **Stale/fabricated P/E**: hardcoded seed P/E kept (~11969/11985 EPS=price/livePE); P/E never
  nulled when EPS<0; negative forwardPE fallback scores "+22 very cheap".
- [x] **Semi-annual TTM** detection requires `qIS.length < 4`; with ≥4 half-year rows the 4-quarter
  sum doubles/triples REIT/insurer earnings. Check row spacing, not count.
- [x] Negative FCF skips dividend-trap check; safety badge passes `fcfCover==null` as Safe.
- [x] Buffett treats missing FCF/dy as bad (−14/−6); risk rating treats missing FCF as good.
- [x] PEG cyclical guard bypass when EPS 2y ago ≤0. WACC beta not relevered (leverage lowers WACC).
- [x] Composite FV drops zero-floored DCF/EV results (leveraged firms never read negative).
- [x] Persistent cash burners get positive base FCF (40% of OCF). Banks get Yahoo D/E & FCF scoring.
- [x] Sector comparison "ROE vs sector avg" uses a mean → shows −81% (outliers); use median.
- [x] Dividend history panel says "No dividend history" for payers (e.g. 2320.SR) — investigate.
- [x] Closes unadjusted → ex-div drops looked like losses. FIXED v20261201a WITHOUT switching to adjclose:
  stored closes stay RAW; snapshot `events` (dividends+splits, daily) → client derives total-return series
  (`_totalReturnCloses`/`_trSeriesFor`/`_techFor`). Do NOT switch stored closes to adjclose (date-merge,
  market caps and portfolio month-end pricing need raw prices).

### Batch 4 — market module
- [x] Market P/E excludes loss-makers (12.7 vs 16.5 incl.) and P/E≥60; tile/history/chart use 3
  different methods; percentile ranks tile vs a different method. One shared P/E function.
- [x] "CAPE" = 1/avg(past E/P) — barely moves with today's price. Real CAPE = today's cap ÷ avg
  inflation-adjusted total earnings (`earn` series exists). Label "3.9-yr CAPE".
- [x] TTM `_stmtTimeline` sums non-consecutive quarters (big banks missing Q3-2025).
- [x] Look-ahead (fiscal end date as availability), hist. mktcap ignores rights issues/splits.
- [x] Overall Score saturates near 0; breadth is ⅓ of a "valuation" score — split trend gauge.
- [x] Risk-free rate defined 3 ways (0.055 ERP, user WACC rf, 0.04 Sharpe).

### Batch 5 — security/robustness
- [x] Unescaped proxy text `dataDate` into innerHTML (~9041).
- [x] onclick handlers interpolate asset ids with escapeHTML (wrong context); validate ids.
- [x] JSON import replaces whole portfolio with no confirmation/validation, then overwrites Drive.
- [x] CSP allows all of cdn.jsdelivr.net + unsafe-inline; no connect-src.
- [x] Portfolio "🔍 Screener" button passed an allData index to openModal (opens wrong stock).
- [x] Hidden market charts rebuilt ~7×/load (`_enrichPriceHistory` calls `_renderMPEChart` ungated).
- [x] v1 portfolio still runs and can replace the v3 panel; v1 ✕ deletes without confirm.
- [x] Public repo named holdings in fetch-script comments/lists (removed; never name the owner's positions here).
- [x] Contrast `--tx3` 2.6:1, many 7px labels; undefined CSS vars `--grn --amber --tx1`.

### Better methods (after bugs)
DONE v20261201a: normalized earnings for cyclicals, Piotroski value-trap guard, reverse DCF, net debt/EBITDA +
interest cover, month-end valuation engine, alpha/beta/TE vs TASI total return, income growth, zakat estimate,
dividend-adjusted returns, share-count-aware market-cap history. (Market items done in Batch 4.)
Still open (only if owner asks — he declined sector-concentration hint & special-situation flag earlier):
Stocks: sector-relative percentile scoring; accruals/FCF conversion/FCF yield; ROIC−WACC instead of ROE;
12-1 momentum + low-vol; forward estimates when ≥3 analysts; dividend record from stored history.
Portfolio: attribution, Sortino/rolling, "where should next SAR go". Market: valuation z-scores,
earnings-revision breadth.

## BACKTEST + OPPORTUNITY RADAR project (owner request 2026-12-01) — status: PHASE 1 DONE (v20261201d)
Goal: (1) time machine — scores/valuation AS KNOWN at a past date + what following the dashboard returned;
(2) MOST IMPORTANT: which portfolio holding (stock / fund / gold / ETF) is at a great buy point with big upside;
fully automated, no AI. Owner will share backtest results so we can tune criteria/weights.
Design (decided):
- Point-in-time engine IN TASI_Dashboard.html (same scoring code as live): clone stock at date t — closes ≤ t,
  price(t), cap(t) = curMC×close/price×`_shareFactorTimeline`, statements filtered by publication lag
  (`_MKT_Q_LAG_MS`/`_MKT_A_LAG_MS`), dy from snapshot `events` (ex-date ≤ t), quote-only fields (beta, fwdEps,
  analyst, seed P/E/ROE table, dcf cache, earningsTrend) NULLED; sector medians recomputed at t; then
  applyDerivedMetrics + scoreFundamental/scoreBuffett/scorePEGFor/_techFor + calcCombined (SCORE_WEIGHTS).
- Backtest: month-end rebalances (fundamentals from ~Apr 2023; FY2022 is the first full statement year),
  forward total returns (dividend-adjusted, events), strategies Top-N combined / BUY-signal / quintiles,
  benchmarks equal-weight universe TR + TASI (+3.5%/yr), costs ~0.155%/side, factor rank-ICs, weight grid
  search with in-/out-of-sample split. Survivorship bias (current constituents only) disclosed.
- Runs headless in a GitHub Action (Playwright on the real page) → `data/backtest.json` (public, no portfolio
  data); in-browser re-run fallback. UI: 🧪 Backtest panel (summary, curves, quintiles, factor table, time
  machine date picker, CSV/JSON export for the owner).
- Opportunity Radar (portfolio, client-side only — holdings are private): per-holding buy-timing score +
  upside + evidence. Stocks: `_stockOpportunity(d)` (combined, FV upside, P/E vs own history, Piotroski, trend,
  pullback; factor weights from backtest ICs when available). Gold (needs GC=F 10y history in snapshot
  `gold.closes/timestamps`), ETFs (`external[tk].closes`), funds (own NAV rows; cash-like if vol < 2%):
  mean-reversion/trend signals with conditional forward-return stats from the asset's own history.
Phase 2 (after owner shares results): apply tuned weights (Settings SCORE_WEIGHTS), strategy refinements.
Phase-1 results (data 2023-04-27→2026-12-01, 44 rebalances): Top-10 monthly +3.7%/yr after costs vs EW −5.3%,
TASI+div +0.5%; quintiles Q1..Q5 12m −5.7/−4.1/−4.7/−5.0/−1.7% (only top fifth stands out); 3m rank-IC works:
mom12_1 0.131 (t3.1), peg 0.059, fvUpside 0.056, piotroski 0.062; no evidence: technical, valPctile; drawdown52
NEGATIVE (−0.122, buying pullbacks lost). Weight grid search (100% PEG in-sample) did NOT beat current weights OOS.
Phase-2 TODO: (a) [~ DISPLAY part done 2026-12-04: stock page via `_displaySeries`; fair-value BETA done 2026-12-04 (`_betaCloses`,
see session log); still open: Technical score (_techFor), breadth, market-cap history] apply `_btCleanCloses` (bad ticks, Yahoo splits not applied e.g. 2001.SR 2026 1-for-4.5,
rights-issue steps) to LIVE closes/TR/technical/returns + market-cap history (today only backtest/radar use it —
careful: portfolio `_pv3MonthEndCloses` 8% check, `_buildMktValHistory` split consistency); (b) `_stockOpportunity`
weights double-count combined + its components (use components OR combined); lowVol dominates reasons;
(c) momentum factor into live scoring?; (d) owner's study feedback → weights; (e) one-off gains (Savola 2025 P/E 0.7).
Files: engine/backtest/panel in TASI_Dashboard.html (`_btStockAt`, `_btRun`, `_btLoad`, `showBacktestPanel`,
`_oppFactors`, `_stockOpportunity`, `_btCleanCloses`), `scripts/run_backtest.mjs` (Playwright, BT_PORT),
`.github/workflows/backtest.yml` (Sat 14:00 UTC + dispatch), `data/backtest.json` (schema v1 comment above `_btRun`).
Radar: `_assetTiming`/`_atStates`/`_atScore`/`_atEvidence`, `_pv3FundTiming`, `_pv3StockOppFallback`,
`_pv3RadarRank`, `_pv3RadarRefresh` (event `tasi:backtest`); gold history `gold.closes/timestamps/histSym` (data job).

### PHASE 2 (owner request 2026-12-02) — DONE v20261202c (decisions pending with owner)
Owner asked: (1) backtest the GOLD and BITCOIN radar scores; (2) is the criteria weighting good? (3) are the
criteria evaluations right? (4) ideas to raise CAGR — only stocks ≥ 80? sell when no longer viable?
Evidence so far (data/backtest.json): current weights 30/20/35/15/0 OOS +2.3% (3m excess, top fifth) > equal +2.0%
> best-in-sample 100% PEG +1.6% → keep weights; Technical (20%) IC ≈ 0 (none); 12-1 momentum strongest (3m IC
0.131, t 3.1) but NOT in the score; low-vol 12m IC 0.142; pullback-from-52w-high works in REVERSE.
Work split (2 worktree agents):
 A) asset-model backtest: month-end point-in-time scores of `_goldTiming`/`_btcTiming` → timing strategy (hold when
    score ≥ 60 else cash) vs buy-and-hold, zone forward-return table, time-series IC; panel section + backtest.json
    field `assets` (public data) + radar evidence line.
 B) stock STRATEGY LAB in `_btRunInner` (`res.lab`, additive): top-5/10/20, thresholds ≥70/75/80, hold-until-
    not-viable (keep while rank ≤ 25 & score ≥ 60), momentum filter (12-1 > 0), combined+momentum blend,
    "Technical → momentum" weights variant; each with first-half / second-half CAGR (OOS honesty); independent IC
    verification; panel "Strategy lab" section. Live scoring defaults NOT changed until owner agrees.
  A DONE (merged 17a23da, not yet deployed): `_assetModelBacktest` (month-end point-in-time `_goldTiming`/`_btcTiming`,
  next-day trade, 0.25%/switch, cash 0% and 3%), `assets` field in backtest.json, panel section, radar line
  `_pv3AssetBtLine`, tests/asset_backtest.test.mjs (60). RESULTS: gold timing (≥60) −1.1%/yr vs hold +8.1%
  (2008–26), IC 0.16 — NO timing evidence; BTC timing +22.7% vs hold +41.5% (2019–26), IC 0.52 (weak, <2 cycles);
  graded exposure (score/100) ≈ same-exposure buy&hold. Suggestion: treat "Hold" as keep-holding (not cash);
  gold value half kept score < 60 through the 2024–26 rally.
  B DONE (merged 977cbbf): STRATEGY LAB `res.lab` (`_btSimulate`, `_btHoldPick`, `_btBlendOrder`, `_btMomCombinedOrder`,
  `_btLabRun`, `_btSelfChecks` → server job refuses to publish on failure). Bugs fixed: dividend-yield LOOK-AHEAD in
  `_btStockAt` (events used only if an ex-date ≤ t exists), Retal 4322 split-day dividend (`_btFixSplitDivs`, backtest/
  radar only). Self-checks: brute-force IC 0 diff, dividends 0 diff, look-ahead 184,965 values 0 diff. Results (43
  rebal., halves split 2024-12-31): Top-10 8.8%/yr (H1 19.4, H2 0.2); score ≥80 −10.6% (cash 25/43 months) → NO;
  Top-5 2.2%, Top-20 2.9% → worse; hold-while-viable (≥60) 8.7% with 72% less turnover → practical; momentum
  filter 9.2%, Technical→momentum 10.5% (H1-driven, hindsight); weights: KEEP 30/20/35/15 (OOS +2.3% best).
  DCA question (owner): `_pv3DcaCompare(curve)` in radar gold/BTC line — gold: monthly 2.40× vs signal 2.23× (monthly
  wins, 28% of 5-yr windows for signal); BTC: signal 2.70× vs monthly 2.63× (small; tilted beats monthly in 96% of
  3-yr windows). Deployed v20261202c. Guide v1.9.
  NEXT (owner decision): adopt hold-while-viable as a portfolio rule? swap Technical→momentum (keep 20%)? re-check
  after 6–12 more months of weekly backtests.

## SIGNALS FEED `data/signals.json` (app project step #26) — built 2026-12-03 (agent branch; deploy = coordinator)
Owner chose: INSTALLABLE WEB APP first (PWA: periodic background check + notifications), native Android app later. BOTH read
`data/signals.json` (public, same origin as the dashboard) and recompute Combined from `comp` with the owner's OWN weights.
- Builder `scripts/build_signals.mjs` (Playwright, `SIG_PORT` default 8793, `SIG_OUT` = other output/previous file for local tests;
  same serve + block-every-other-host approach as run_backtest): waits for both snapshots applied, then for the page to SETTLE (no
  `_fvRunning`/`_fvTimer`/`_rescoreTimer`/`_momRescoreT` pending AND a hash of combined/dcfUpside/momScore/fundamental/pegScore
  unchanged for 3 polls; ~5 s locally), runs `_rescoreAll()` twice (2nd must change 0) + `_liveRankRefresh()`, reads the page's OWN
  values. Fresh profile → DEFAULT weights, no portfolio/watchlist can exist. REFUSES to write (exit 1 → issue) when: any Combined is
  not reproduced by `combinedFrom(comp, weights)`; ranks are not 1..N in (Combined desc, ticker asc) order (overall and per market);
  page weights ≠ `_DEFAULT_SCORE_WEIGHTS` or page `WEIGHT_KEYS` ≠ lib; stale scores; the page's signal zones drifted from `signalOf`
  (probes `_stockOpportunity(...).zone` + `getSig` at 0/44/45/64/65/74/75/100); < 200 stocks / ranked, < 150 fair values or < 150
  stocks with quarterly statements. Verified locally: a lib with BUY at 66 → refused, nothing written; corrupt previous file → warning
  + fresh event list ("init").
- Pure lib `scripts/lib/signals_diff.mjs` — the FULL schema v1 is documented in its header. `signalOf`, `combinedFrom` (mirrors
  normalizeScoreWeights + `_combinedWith` incl. float ORDER: weights ÷ total first — a raw-weight version mis-rounds 7 of 4,000 fuzz
  cases), `fairValueScore` (= dcfUpsideToScore), `periodLabel`, `diffSignals`, `mergeEvents`, `buildEvents`, `formatSignals` (one stock
  / one event per line → small git diffs). Tests: tests/signals.test.mjs (75; parity fuzz against the page's own calcCombined).
- Schema v1 (short): `{v:1, generated, generatedISO, src{market,statements}, weights{fundamental..momentum}, counts{stocks,scored,
  ranked,main,nomu,fv}, market{dial{state,breadth200,breadthN,tasi12m,text}|null, stmtLatestDueQuarter, stmtHaveDue},
  assets{gold,btc: {score,zone,model}|null}, stocks{tk: {n,s,nomu,dl?,c,sig,r,rm,comp{f,t,b,p,fv,m},fv?,fvUp?,fvPE?,mom?,mr?,pio?,
  pioN?,q?,a?,tr?,ab?}}, events[{t,tk,type,msg,…}]}`. tr = price vs 200-day average in % (0.1), ab = above (the page's `_trend200`;
  builder refuses < 150 readings or ab/tr inconsistent). comp keys follow WEIGHT_KEYS order (f=fundamental t=technical b=buffett p=peg fv=dcf
  m=momentum); null = no data → left out of the blend. sig: STRONG BUY ≥75 / BUY 65–74 / HOLD 45–64 / SELL <45. fv = fair value per
  share (SAR), fvUp in % (0.1), fvPE = only the P/E estimate (comp.fv null, as the dashboard never scores it). NO prices, NO statement
  figures, NO portfolio. ~64 KB.
- Events (diff vs the previous file, exact rules, no hysteresis): `statement` (q/a moved LATER; regressions ignored), `signal` (sig
  changed, both scores non-null; `cross` lists 65/75 — those ARE the BUY / STRONG BUY boundaries, so the requested "Combined crossed
  65/75" event is folded into it: no double notification), `rank` (top-25 in/out; null rank = outside), `fv` (upside < 30 → ≥ 30, both
  numbers, new one not P/E-only), `trend` (ab flipped, both known: 'up' only while rank ≤ 25 now = Strategy-card buy candidate;
  'down' when in the top 25 now or before; price-based → still reported on a weights `reset`), `zone` (gold/BTC radar zone, tk 'GOLD'/'BTC'), `new` (stock not in previous file), `reset` (default
  weights changed → signal/rank/fv/new suppressed for that update; statements still reported), `init` (first / unreadable / other-
  version previous file). Dedupe: a fresh event identical (all fields but t) to the LATEST kept event of its group (tk+type+kind/asset)
  is dropped (statement flapping Q3→Q2→Q3); alternating up/down/up is kept. 30 days, newest first, cap 500.
- Workflow `.github/workflows/signals.yml` "Signals feed": workflow_run after "Market data snapshot" / "Statements snapshot" (branch
  main, conclusion success only) + workflow_dispatch + push of the builder/lib/workflow (→ first file right after deploy, with one
  "init" event). Checkout `ref: main` on workflow_run (newest main incl. previous signals.json — queued runs). Playwright 1.63.0 like
  backtest.yml; commits ONLY data/signals.json (pull --rebase, 3 push attempts); deduped issue "Signals workflow failed".
  data/signals.json is NOT committed on the branch — the first workflow run creates it. Tests CI now also triggers on scripts/lib/**.
- HOW THE APP (PWA now, Android later) USES IT: fetch `…/data/signals.json` (no-store) in the periodic background check; keep the
  owner's watchlist / holdings / alert rules ON THE DEVICE ONLY (never sent anywhere). Notify on `events` for those tickers (+ GOLD/BTC
  if held, + null-tk info). Own weights: c' = combinedFrom(comp, W) — the EXACT float order of the lib (port it 1:1, or import the lib
  in the PWA); sig' = signalOf(c'); re-rank stocks without `dl` by (c' desc, ticker asc); then diff c'/sig'/rank' against the copy the
  app saw last (the server events follow DEFAULT weights). Live price p: upside = fv/p − 1, comp.fv = fairValueScore(upside) unless
  fvPE. If the app was offline > 30 days, diff its own last copy instead of relying on `events`.
- Encryption (other agent, owner decision pending): if data/*.json get encrypted, signals.json should follow the same scheme — the
  builder's only I/O is `readPrev()` and the final writeFileSync; it reads snapshots through the page, like run_backtest.
- Local run 2026-12-03 (market snapshot 2026-12-02 23:39 UTC, statements 03:28): 247 stocks (246 scored + ranked; 8270 delisted),
  Main 227 / Nomu 19, 234 fair values, all 246 Combined reproduced; STRONG BUY 11 / BUY 36 / HOLD 128 / SELL 71; dial weak (17% above
  200-day, TASI −3%/12m); due Q3-2026, 203/247 have it; gold 21 avoid, BTC 76 strong; top 3 4030 84, 2286 83, 4012 80. A doctored
  previous file produced every event type.

## LIVE TRACK RECORD `data/paper.json` (owner request 2026-12-04, "do 1") — built 2026-12-04 (agent branch; deploy = coordinator)
Forward PAPER portfolio: the 📋 Strategy card's default rule followed from its start date with each day's scores and prices —
real out-of-sample evidence for rules chosen on ~5 years of past data. Owner's focus = MAIN MARKET.
- Pure lib `scripts/lib/paper.mjs` (no I/O, no clock; FULL schema v1 in its header): `step(prev, today)` / `stepWithLog` (→ {state,
  log, changed}), `pickTargets` (line-for-line mirror of the page's `_btHoldPickGate`), `rankedFor(rows, track)`, `checkState`,
  `sharesBefore` (trade log + splits replayed), `summary`, `formatPaper` (one line per nav/trade/div/position/TASI point), `riyadhDate`.
  `PAPER_RULE` {slots 10, keepRank 25, keepScore 65, buyRank 25, trend 'entry', costPerSide 0.00155, startValue 100000}.
  Tracks: `main` (PRIMARY) = Main Market only, rows filtered to !nomu and ranked by `rm` (= lab `hold65t200Main` = card with Main
  Market only); `all` = every stock by `r` (= lab `hold65t200` = card default). Rule = `_btHoldPickGate(ranked, w, 10, 25, 65,
  ab === true, null, 25)`: SLOT weights (every position 1/10, kept ones reset to 1/10), unfilled slots = cash at 0%. Gate ALWAYS on
  (live: ~98% of stocks have a 200-day reading; the lab's ≥ 50%-coverage `gateAt` only matters for its first months).
- Rebalance = first build whose `date` (trading day of the prices) is in a later calendar month than `lastRebal`; first build EVER
  initialises (100,000 SAR per track) and buys at once. Same-day rerun replaces that day's nav/tasi point, never trades (byte-identical
  file with the same input). Input date older than `updated` → unchanged. Slot size solved by fixed point so cash after fees covers the
  buys; fees = 0.155% × each trade's value (cost basis = buys incl. fees, sells reduce it pro rata). Fractional shares (r6).
- Dividends: per (tk, ex-date) once, cash = `sharesBefore(T, tk, exDate)` × amount (bought ON the ex-date → no; sold on it → yes; late
  events credited with the old holdings, dated `creditedOn`). Splits (raw prices): per (tk, date) once, + sharesBefore × (num/den − 1)
  (late detection adds the missing shares; a stale last price is divided). Events = snapshot `events.data` with split-day dividends
  repaired by the page's `_btFixSplitDivs` (in the builder). Held stock without a price (vanished or `dl`) → `pos.stale` = first date,
  valued at the last price, NOT traded at a rebalance (keeps its slot; other slots = (cash + tradeable − fees) / (10 − frozen)).
- Expectation `expect.{main,all}` = backtest.json lab variant (cagr/h1/h2/maxDD/from/to/split/asOf/weights) recorded ONCE (frozen;
  filled later only if missing). `rule.weights` = default weights key; a change → `notes` entry, record continues.
- Builder `scripts/build_signals.mjs`: AFTER the signals pass validation + are written: `buildPaper(x, out)` — rows from the verified
  `out.stocks` (c, r, rm, nomu, ab, dl) + page `d.price`; date = max(snapshot tasi.asOf, latest close date in Riyadh time), ≤ the
  snapshot's generated day; TASI close = snapshot tasi.price. Previous `PAPER_OUT` (default data/paper.json): absent → init; exists but
  not JSON or `checkState` fails → THROWS → exit 1, file untouched (never restart silently). `PAPER_DUMP=path` saves the step input.
  Writes `signals=ok` to $GITHUB_OUTPUT once signals.json is written.
- Workflow signals.yml: build step `id: build` + `continue-on-error`; commit step `if: steps.build.outputs.signals == 'ok'` adds
  data/signals.json + data/paper.json (if present); then "Fail if the build failed" → job fails → deduped issue (body mentions both).
  Push trigger also on scripts/lib/paper.mjs. data/paper.json is NOT committed on the branch — the first run after deploy creates it.
- Page: `_paperLoad` (no-store, ≤1×/10 min, started by `_btLoad`; 404 = not started; other errors keep the old copy), `_paperValid`,
  `_paperStats` (ret, ann only ≥ 91 days, maxDD, tasiRet, expRet), `_paperNextRebal`, `_paperLiveHTML` (wrapper `#bt-live`, re-rendered
  in place by `_paperRefreshViews`) / `_paperLiveInner`, `_paperDrawChart` (`_btCharts.paper`, % since start, drawn after
  `_btDrawCharts` AND from `_btRefreshPanel`), `_paperCardLine(TS)` on the Strategy card (deep link `showBacktestPanel('live')`).
  Backtest tab `live` ("📈 Live record" / phone "📈 Live", 2nd tab; `B.live`); also shown without backtest results (no tabs then).
  TIPS paper_live/paper_tasi/paper_exp/paper_ann. Guide §19 `#live-record` + Strategy-card bullet.
- Tests: tests/paper.test.mjs (100, imported by run_tests): page `_btHoldPickGate` parity on 800 random cases + over a 170-day
  simulated record (both tracks), slot weights, Nomu never in main, one rebalance/month, idempotent reruns, dividends (late, ex-date =
  rebalance day), splits (value kept, late split), vanished/suspended, cash slots, costs, broken records refused, frozen expectation,
  weights note, layout. panel_tabs 103 (7 backtest tabs).
- Verified 2026-12-04 (snapshot 2026-12-03 22:13 UTC): record starts 2026-12-03; main 10 positions (4030 2283 1030 1050 8280 1010 2370
  4250 2110 2190), all 10 (incl. 9634, 9626), NAV 99,845 after fees; both ≡ the page's own `_stratEvaluate(_liveRankRefresh(), [],
  {mainOnly})` buys; second run same day byte-identical; corrupt / wrong-schema previous file → exit 1, untouched. Doctored 110-day
  run from the real input (scratchpad paper/simulate.mjs: monthly score drift, a late dividend, a 5:4 bonus, cash slots, a vanished
  stock) → 6 rebalances, each rerun identical. Smoke 390px (paper/live_smoke.cjs): missing file / one point / multi-month — 0 page
  errors, no horizontal overflow, chart resized on tab switch, card line + deep link.
## DATA CHECKS ON NEW STATEMENTS (built 2026-12-04, agent branch; deploy = coordinator) — INFORMATION ONLY
Why: one surprising figure can put a stock at #1 (Bahri 4030 Q3-2026 from Yahoo: revenue 14.8 bn / NI 5.1 bn vs 2.5 / 0.5 bn).
NOTHING here changes a statement value, score, rank, signal, fair value or the backtest (verified: signals builder identical with /
without `dataChecks` and vs the pre-change page — 247/247 stocks, every field; smoke: 247 scores identical).
- Pure lib `scripts/lib/stmt_checks.mjs` (schema + rules in its header; no I/O, `now` passed in). `checkStatements(entry,{sector|financial,
  now})` on each stock's NEWEST quarterly row and NEWEST annual row (is → revenue/net_income, bs → total_assets/total_equity; newest
  period must be ≤ 400 d (q) / 550 d (a) old = a NEW figure): `yoy` ≥3×/≤⅓ vs 330–400 days back (positive figures only; losses not
  compared), `jump` ≥3×/≤⅓ vs median of previous ≤4 periods (≥3 values; window 400 d q / 760 d half-year / 1520 d annual; suppressed
  when the year-ago figure is within 2× = seasonal), `unit` 300–3000× (or inverse) vs previous median (2+ values; base must be ≥ floor),
  `sign` loss→profit (SOFT), consistency `ni_gt_rev` (not Banking/Insurance — sector names from the page's stock list), `neg_rev`,
  `eq_gt_assets`. One ratio flag per field (priority unit > yoy > jump > sign) + consistency flags. Tiny-base guard = floor raised on
  both sides before ratios: max(1 m SAR, frac × company size), size = median total assets of the latest ≤5 balance sheets; frac q:
  revenue 0.5%, NI 0.5%, equity 2%; a: revenue 2%, NI 2%, equity 2% (`LIMITS`). Semi-annual detection = dashboard's `_isSemiAnnualRows`,
  year-ago = `_sameQtrLastYearIdx` (parity tested); labels "Q3 2026" / "H1 2026" / "FY 2025".
- Second source in `scripts/fetch_statements.mjs` (after the supplement; failure → previous `dataChecks` kept, job never fails for it):
  StockAnalysis fetcher moved to module level (`SA` state + `saGetText`: same ≤1 req/s, 6-failures stop, now shared; per-URL status
  ok/404/fail; parsed pages cached `SA.pages` "code|period" → {is,bs,cf} by the supplement loop). `figureSource` = yahoo (this run's
  Yahoo download `yahooFresh` has it) / sa (period in `supplemented` or Yahoo row lacks the field) / carried. `makePageGetter` (cached
  page free; 404 → no-page; failed fetch → pending; `DATA_CHECKS_MAX_PAGES` 30 extra pages/run; `DATA_CHECKS_SA=0/1`, unset follows
  SA_SUPPLEMENT). `saFigure` picks the StockAnalysis line with sa_supplement `chooseKeys` judged on the OTHER periods (the flagged
  figure cannot veto its own check). Verdict (`verdictOf`): confirmed ≤5% / unclear 5–15% / disagree >15% (both values kept) /
  unverified + why: no-page, no-period, no-mapping, no-value, sa-only (stored figure came from StockAnalysis itself = no independent
  source until Yahoo publishes), pending (cap / fetch failure / SA off — retried next run). Cache: key tk|kind|period|field|value AND
  same src; final verdicts reused while unchanged, unverified re-tried after 3 days (`RECHECK_MS`), pending next run. Verification
  order: unit, consistency, yoy, jump, soft last. Log: "data checks: N flags on M stocks — x confirmed / u unclear / y disagree / z
  unverified (p extra StockAnalysis pages fetched, r verdicts reused…)" + one line per flag. Written through `writeDataJSON` (encryption
  path unchanged). Snapshot field (additive): `dataChecks:{v:1, ts, stats{flags,stocks,confirmed,unclear,disagree,unverified,pages,
  reused}, flags:{tk:[{kind,period,field,check,value,ref,ratio,msg,soft?,src,verdict,why?,sa?,saKey?,diff?,checked}]}}`.
- Dashboard (display only): `_dataChecks`/`_dataChecksTs` set in `loadRepoStatements` (re-renders the screener if nothing else did);
  `_dcFlagsFor(d)` shows a flag only while d's CURRENT figure for that period equals the checked value ±0.5% (a newer download from another
  source → hidden); `_dcLevel` ≡ lib `badgeLevel` (red any disagree; amber hard unverified/unclear or soft unclear; ok all confirmed; soft
  unverified alone → no badge). `_dataCheckChip` "⚠ check data" (screener name cell + phone card `.mob-sig`, stock header 'lg'),
  `_dataCheckNote` in the Combined box (neutral "✓ 2nd source agrees" when all confirmed), `_dcCellMap` → `dc:` arrays on Revenue / Net
  Income / Total Assets / Total Equity rows of renderTwelveStatements (`.dc-cell-red|amber|ok|info`, data-tip) + legend; Settings →
  Data status `_dcStatusHTML` (`#dc-status` details, `_dcShort` lines, tap → openModalByTicker via `_jsArg`).
- Tests: tests/stmt_checks.test.mjs (118, imported by run_tests) incl. vm parity of `_dcLevel`/`_dcFlagsFor`/`_dcCellMap` with the lib;
  statements_supplement +3 (`saPageUrl`/`fetchSaPage`). Offline e2e (scratchpad dc/mock_fetch.mjs preload: Yahoo from a snapshot minus
  StockAnalysis-supplied periods, SA fixture pages, timers ÷50): run 1 30 pages, run 2 35 verdicts reused / 6 pages, SA blocked → stop
  after 6 failures, pending kept. Today's committed snapshot (dry run, now 2026-12-04): 54 flags on 39 stocks (q yoy 20, a yoy 13, a jump 6,
  q jump 2, ni_gt_rev 5, neg_rev 3, sign 5) — e.g. 4030 Q3 revenue 6.0× / NI 9.9× y/y, 7200 Q3 revenue 3.4×, 2380 Q3 NI 6.0× median,
  2120/2140 negative revenue, 4250 / 2110 / 4061 / 4331 / 2140 NI > revenue, 4270 equity −96%, 2050 FY NI −91% (one-off 2024 gain).
  Many newest quarters came from StockAnalysis (Yahoo late) → their flags read 'sa-only' (amber) until Yahoo publishes the period.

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
- 2026-11-30 (v20261130c): Batch 1 TASI + per-stock date merges done (see above). Guide §17 notes the
  TASI chart gap. Next: remaining Batch 1 (TASI staleness check vs own date, gold spot, statements job
  alerts, snapshot timing), then Batch 2 ledger rebuild + Drive merge ids (big — fresh session).
- 2026-11-30 (v20261130d): TASI gap rebuilt from constituents in fetch_market_data (`fillTasiGaps`,
  r = bA·Aramco + bX·exAramco fitted on real days, pinned both ends; backtest mean abs err 0.30%);
  `tasi.reconDays` flags rebuilt days; note under TASI chart. Spark/Stooq both fail for the index.
- 2026-11-30: Batch 1 pipeline: statements error tally + carriedSince + failure issue; early crons
  (GitHub starts scheduled runs ~8-9h late); 404 no-retry; gold XAU=X attempt.
- 2026-11-30 (v20261130e): Batch 2 LEDGER. Rows now carry explicit `t`/`u`/`price`/`id`/`ts`(/`seq`,
  `legacy`) — ADDITIVE fields; qty/cost/mv/holding DERIVED by `_pv3Rebuild` (replay in date order) inside
  `_portV3PersistLS` via `_pv3NormalizeAll` (migrates legacy rows once from deltas; deterministic legacy ids;
  backup in localStorage `TASI_portfolio_v3_backup_ledger`). Drive merge by id with tombstones
  (`delRows`/`delDivs` per asset, top-level `deletedAssets`, asset `createdAt`). Modified Dietz
  (`flowsW`), benchmark from `ts.flows`, Total Return = (pnl+divs+realized−fees)/`_pv3TotalBought`,
  Sharpe uses SAUDI_RF, NAV form defaults to today, Add Asset has "Bought on" + USD cost for ETFs.
  NEVER bypass `_pv3Rebuild` when changing history — push explicit rows then persist.
- 2026-11-30 (v20261130f): Batches 3/4/5 done via 3 worktree agents, reviewed + merged.
  Scoring: `short_term_debt` from Yahoo CurrentDebt (7 parsers + fetch_statements), `_quotePE` (no seed P/E;
  pe=null when EPS<=0), `_isQuarterlySeq` (TTM by row spacing), negative FCF = 0x dividend cover, missing data
  neutral, banks neutral on D/E & FCF, PEG turnaround neutral, Hamada-relevered beta (no D/E haircut; banks
  WACC=ke), DCF N/A for persistent negative FCF, zero-equity methods warned not dropped, DDM uses D1, bank P/B
  (ROE−g)/(ke−g). Market: one P/E definition incl. loss-makers (`_mktPEEligible`/`_mktPEFinalize`), median shown;
  CAPE = cap ÷ per-company avg real earnings ("N-yr CAPE"); `_stmtTimeline` consecutive quarters + 45/90-day
  publication lag + 550-day staleness; Valuation Score (P/E,DY,P/B,P/S) + Trend Gauge (`_computeTrendScore`);
  ERP uses Settings rf (`_mktRiskFree`); history fields `trend`,`pd`,`capeYrs` added. Security: `_jsArg` for all
  inline handler args, JSON import validate+confirm+backup (`TASI_portfolio_v3_backup`), CSP pinned to Chart.js
  path (no connect-src on purpose), hidden-chart rebuilds gated, v1 panel can't clobber v3, holdings removed
  from comments/guide examples, --tx3 contrast AA, 8px labels. Chart render fns guard `typeof Chart`.
  (Those OPEN items were all closed in v20261201a — see below.)
  Next: "Better methods" list.
- 2026-12-01 (v20261201a): owner asked for all 10 recommendations; 3 worktree agents + merge. Guide v1.4.
  STOCKS: `_ttmSum`/`_sameQtrLastYearIdx`/`_cagrRows`/`_yearsBetween` — YoY by date not row offset (semi-annual,
  missing quarters), growth over real elapsed years; new statement fields `current_assets`, `current_liabilities`,
  `ordinary_shares_number` (fetch_statements + Yahoo client parsers; NOT Argaam/StockAnalysis — unit scaling);
  `_piotroski` (9 tests, n/a≠fail, banks/insurers n/a, bonus issue ≠ dilution) → value-trap guard in
  scoreFundamental (F≤3 with ≥7 tests and ≥10 valuation pts: −half, max −12; F≥7 +4) + "⚠ value-trap" chip;
  `_dcfProject` single DCF engine, `_reverseDCF` (implied FCF growth −30..+60%) / `_impliedROE` for banks —
  interpretation only, NOT in composite FV; `_normalizedEarnings` (3–5y avg NI ÷ current shares) for
  `_CYCLICAL_SCORE` sectors in P/E scoring, `scorePEGFor`, P/E fair value, `sectorMedianNormPE`;
  `_debtMetrics`/`_leverageCapacity` (ND/EBITDA bands × sector factor, interest cover) blended into the ONE
  leverage slot of fundamental/Buffett/risk; `_modalStock()` resolves the open modal by TICKER (re-sorts used
  to swap the stock under the header).
  PRICES: snapshot `events:{fetched,data:{tk:{d:[[exSec,amt]],s:[[sec,num,den]]}},stats}` fetched ≤1×/20h,
  carried on failure; `_totalReturnCloses` (Yahoo adjclose method) used for technical score, MACD/Bollinger,
  return strip (1M–5Y), "Total return" chart toggle, compare row; raw kept for price/52w/breadth/volatility/
  market caps/portfolio. Dividend panel falls back to snapshot events. `_shareFactorTimeline` (split-adjusted
  reported shares) scales historical caps in `_buildMktValHistory` (needs `ordinary_shares_number` → after the
  weekly statements job runs). Live breadth uses raw SMA-50.
  PORTFOLIO: `_pv3MonthEndCloses` — TASI stocks/snapshot ETFs valued at month-end closes (only if recorded trade
  prices are within 8% of that day's close), `ts.cover` excludes stale months from stats; TASI total-return
  proxy `_pv3TotalReturnMap` with `_pv3TasiYieldNow` (cap-weighted dy, Aramco blended at its ~12% INDEX weight
  `_PV3_ARAMCO_TASI_W` — full cap gave 4.6%); `_pv3BenchStats` (beta, Jensen alpha, TE, IR, corr, capture; ≥12
  months); zakat card `_pv3ZakatCalc` — new top-level ADDITIVE field `portfolioV3.zakat` {due,basis,stocks,
  stockPct,etf,etfPct,goldSarGram?,goldDate?,ts} merged newest-ts-wins (old clients incl. TASI_Dashboard_test.html
  drop it on re-save; new client restores it on next merge); nisab judged on TOTAL portfolio value (company-paid
  shares count toward nisab); `_pv3DivIncome` income by year/YTD vs same period/TTM/fwd12/YoC/CAGR.
  OPEN: volatility still on raw closes; rights issue after the latest balance sheet not captured until next
  statement; printable snapshot lacks the new portfolio stats; gold spot source; 2nd TASI history source.
- 2026-12-01 (v20261201b): owner screenshot (quarterly table of a stock full of "—"). Causes: `loadRepoStatements` only
  seeded stocks with NO statements, and `_applyStmtFundamentalsToAllData` kept "whichever copy has more rows" →
  a Drive copy with more but sparser rows hid snapshot figures. Now `_mergeStmtByAge` (field-by-field, newer
  source wins conflicts) at snapshot load, Drive apply and `buildFinancials.enrichAndRender`; snapshot kept in
  `_stmtSnapData`/`_stmtSnapGenerated`. Display-only `_stmtFillGaps` (italic cells, data-tip reason; NEVER
  stored/scored): Q4 = FY − Q1..Q3 (H2 = FY − H1 for half-year filers; skipped if quarters out-sum the year),
  year-end BS from annual, liabilities/equity identity, FCF = OCF − |capex|; EPS = NI ÷ that period's
  `ordinary_shares_number`. QoQ/HoH rows via `_prevPeriodIdx(rows,i,semi)` (half-year window ONLY for
  half-year filers). Funds: `_pv3IsFund` (manual, not gold), `_pv3PriceObs` (nav rows + non-legacy fund
  trades, same-day → latest ts), `_pv3FundNavFromTrades` (forward-only, run in `_pv3NormalizeAll`),
  `_portV3SaveTxn` sets navPrice when trade date ≥ navDate, edit/delete re-sync. Guide v1.5.
- 2026-12-01 (v20261201c): DRIP = dividend, never new cash. `_portV3CashflowsAndStats` matches each reinvest row to
  its source dividend (latest within 60 days before; same rule as `_portV3TimeSeries`/`_pv3DivIncome`): no
  outflow for reinvest rows, dividend inflow = cash part only; UNMATCHED reinvests add to totalDivs/ttmDivs
  (`dripIncome`) — fixes XIRR/CAGR + Total Return when the owner records only the DRIP. `_pv3TotalBought` =
  BUY rows only (Total Return % base = own cash). Guide v1.6: sections collapsible (script wraps each section
  body in `.sec-body` with hidden="until-found" + beforematch; hash/TOC links open the target; Expand/Collapse
  all after the disclaimer); "Buy or DRIP?" explanation.
- 2026-12-01 (v20261201d): Backtest & Time Machine + Opportunity Radar (2 worktree agents, merged). See project
  section above for results/TODO. 2020.SR relabelled SABIC Agri-Nutrients (Petrochemicals). Guide v1.7 (§19 Backtest,
  §12 Opportunity Radar). Backtest Action first real run triggered after deploy.
- 2026-12-02 (v20261202a): owner's time-machine check (Sipchem #1 in Apr 2023 on peak FY2022, then −64%) →
  `_peUnreliable` (cyclical w/o normalized earnings = <3 annual yrs, or P/E < 3) and `_cycProfitUnreliable`
  (cyclical w/o `_cycleMetrics` = <2 yrs) WITHHOLD positive points via `_withholdCheapCredit` in scoreFundamental
  (P/E, ROE, Net Margin), scoreBuffett (P/E, ROE, margin + crit flags) and scorePEGFor (→ neutral 50). Live impact
  today: none (all 39 cyclicals have ≥3 yrs). Backtest: Top-10 3.7→8.1%/yr, BUY 0.3→3.2%, Q5−Q1 4.0→5.2 pts, OOS
  unchanged. New strategy `top10main` (no Nomu 9xxx; note ranked rows' `k` is an INDEX into `bases`) 7.4%/yr.
  Owner's export also showed Adeer (9634, Nomu, ~1.2k shares/day) often #1 — real numbers, illiquid.
- 2026-12-02 (v20261202b): radar GOLD model `_goldTiming` (10-month MA rule 30%, 12m momentum vs SAUDI_RF 20%, real
  price vs 10y real avg at 2.5%/yr 35%, drawdown 15%; below 10-month avg caps at 59) and BITCOIN model `_btcTiming`
  for spot-BTC ETFs (`_isSpotBitcoinETF`; Mayer multiple percentile 25%, vs 200-week MA 25%, drawdown 25%, 12m mom
  15%, halving phase 10% ≤ ±2.5 pts; Mayer ≥ 2.4 caps at 24), evidence from own history, upside capped (gold +25%,
  BTC +50%, minus ETF fee). Data job: gold GC=F `range=max` (≤30y), new snapshot `crypto.BTC` (BTC-USD max), both
  reject non-daily bars (`isDailyHistory`), merge by day, carry forward. `_atNormSeries` ms/sec threshold fixed.
  Yahoo `range=max` returns MONTHLY bars → only 10y daily arrives; `backfillDaily`/`withBackfill` fetch older daily
  data ONCE via period1/period2 ≤5-year windows back to GOLD_HIST_START (2000-09) / BTC_HIST_START (2014-09-17).
- 2026-12-02 (v20261202d): owner saw radar "Accumulate 70" vs dashboard HOLD 63 for one stock → `_stockOpportunity` now = the
  dashboard Combined score + signal zones (≥75 strong, 65–74 accumulate=BUY, 45–64 hold, <45 avoid=SELL); factors only
  as reasons/warnings (momentum, Piotroski trap, FV ≤ −15%); evidence {kind:'stockBucket'} rendered as "📊 Backtest
  evidence" (old generic box printed "undefined"). Owner's Settings weights are 30/0/35/20/15 (Tech 0, PEG 20, DCF 15):
  in-browser backtest Top-10 2.9%/yr (H1 10.7, H2 −3.5) vs default 8.8% (19.4/0.2); OOS weights test 1.6% vs 2.3%
  → recommended reset. Backtest panel warns when Settings weights ≠ results' `params.weights`. Guide v2.0.
- 2026-12-02 PLAN (in progress): owner asked "how can I include momentum instead of technical?" + backtest should use HIS
  weights. Build: new weight key `momentum` (12-1 momentum, cross-sectional percentile 0–100 = `d.momScore`, same
  definition as `_oppFactors().mom12_1` on cleaned TR closes) in SCORE_WEIGHTS/WEIGHT_KEYS/WEIGHT_LABELS (default 0,
  old stored weights without it = 0), calcCombined component, Settings slider + "Use momentum instead of Technical"
  preset (tech 0, momentum 20), overview/score-breakdown display, radar "Made of"; backtest: per-date percentile among
  clones (NO live universe inside `_btRunning`), comps + weight search + self-checks include momentum; panel auto
  re-runs in the browser with the user's Settings weights when they differ from the server results (cached).
  + MARKET-TIMING overlay test (owner Q, read-only, 43 rebal., cash 3%): Top-10 8.8% baseline; TASI>200d −0.9%; TASI 12m
  trend>0 6.4% (maxDD 7.3%); breadth br200≥50% 4.2% (maxDD 8.4%, only rule + in both halves, invested 13/43); P/E
  expanding pct≤70% 5.8%; BUY-all improves with trend (1.8→5.0%). Verdict: risk dial (stage buying), not on/off switch.
  `_buildMktValHistory` overall/trend are FULL-series percentiles → do NOT use for timing (look-ahead). Asked the
  momentum agent to add these overlays to the lab (weekly re-test).
  + FULL market-section test (expanding percentiles): valuation fields (pe/pb/ps/dy/erp, rebuilt Valuation Score) slightly
  NEGATIVE vs next 3–12m (−0.05…−0.25); CAPE +0.49@12m (n14); br200 +0.63@12m (n32), rebuilt Trend +0.42, hl52 +0.38.
  Top-10 overlays: graded (val+trend)/2 → 6.4%, maxDD 8.7% (vs 8.8%/15.1%); nothing beat always-invested on return.
  Verdict to owner: pick stocks with the score; use market section for HOW MUCH/FAST to buy (stage buying when breadth
  & trend weak). TODO after merge: radar/portfolio "market risk dial" note (breadth/trend weak → buy in stages).
- 2026-12-02 (v20261202e): MOMENTUM weight (agent, merged): `_mom12_1`/`_momPctScores`/`_momScoreOf` (live universe;
  per-date clone percentile in backtest, guarded), `momentum` key default 0 (`_parseScoreWeights`), Settings slider +
  `applyMomentumPreset` (Technical's weight → Momentum; Tech already 0 → 30/0/35/15/0/20), stock page card/formula/
  breakdown, grid search 6 keys (3,003), `_btCheckMomentum` self-check, lab tie-break by ticker (fixed 7.1 vs 8.8
  mismatch). Panel auto-runs with the user's Settings weights (`_btMaybeAutoRun`, cache ≤4 runs) + "Your vs Default"
  toggle. `res.marketOverlay` (`_btMarketOverlay`, `_btMktExpandingScores`, `_btTasiTrendAt`, `_btBreadth200At`).
  Radar headline ⚖ Market risk dial (breadth200 + TASI 12m; weak → stage buying). Results (43 rebal.): momentum preset
  30/0/35/15/0/20 Top-10 9.9% (H1 27.9 / H2 −3.8); owner 30/0/35/20/15/0 2.9%; default 8.8% (19.4/0.2). With the
  preset, hold-while-viable ≥60 18.3% (38.5/+2.9, DD 21%, turnover 7%), ≥65 20.8% (43.7/+3.8) — best in BOTH halves,
  but momentum chosen with hindsight → suggest paper-tracking before full adoption. Guide v2.2.
- 2026-12-02 PLAN (in progress, 2 agents): owner's in-browser backtest (weights 30/0/0/30/20/20 Fund/Tech/Buff/PEG/DCF/Mom):
  Top-10 9.3% (H1 17.8 / H2 +2.3, DD 10%), hold≥65 11.2% (20.0/+4.1, DD 11%), weight-search OOS 2.74% (best 2.78%).
  Decision: NEW DEFAULT weights = 30/0/0/30/20/20 (most robust: + in both halves, lowest DD) + presets (Recommended,
  Classic 30/20/35/15/0/0, Momentum-instead-of-Technical). Agent X: live rank (`d.liveRank`/`d.liveRankN`, same order
  & ticker tie-break as backtest) on stock page/radar; portfolio "📋 Strategy" card = Top-10 hold-while-viable (keep
  if rank ≤ 25 & score ≥ 65, else sell signal; buy candidates = best-ranked not held; risk dial → stage buying;
  backtest evidence line); regenerate data/backtest.json with new defaults. Agent Y: screener Momentum column
  (sortable) + rank column (uses d.liveRank) + "⚙ Columns" chooser persisted (localStorage `tasi_table_cols`).
  Agent Y DONE (merged 1919de3): screener "Mom★" column (`d.momScore` + 12-1 return), "#" column shows `d.liveRank`,
  "⚙ Columns" chooser (`_parseTableCols`, localStorage `tasi_table_cols` {v:1,hidden:[]}, not synced to Drive),
  phone cards place cells by column class, CSV quoting fix + Momentum/Rank fields; tests/table_cols.test.mjs (80).
  TODO at deploy: `.fnote` under the table still lists old 30/20/35/15 weights.
  Agent X DONE (merged): DEFAULT weights 30/0/0/30/20/20 (presets ★ Recommended / Classic 30/20/35/15/0/0 / momentum
  button; stored weights untouched + hint); verified: new Top-10 9.3% (17.8/+2.3, DD 10.3), hold≥65 11.3% (20.0/+4.1,
  DD 11, 13% turnover); equal weights better on weight-search metric (3.5) but negative H2; Main-Market-only weak with
  new weights (Top-10 3.5%, hold 6.5%) → Nomu contributes. Live rank `d.liveRank`/`liveRankN` (`_liveRankRefresh`,
  backtest ordering incl. ticker tie-break) in stock header/Combined card/radar/strategy card/screener. Portfolio
  📋 Strategy card (localStorage `tasi_strategy_cfg`: rank 25 / score 65 / 10 slots / mainOnly) shares the evaluator
  with radar rows; `_pv3MarketDial` shared. BUG FIXED: `buildDCF` now rescores Combined after background fair values
  (`_dcfRescore`; 187/246 scores were stale with DCF weight 20%). OPEN: DCF upside not refreshed on live quote;
  lab row "Technical weight → 0" redundant now; rank universe includes 9653.SR (no statements). Deployed v20261202f.
- 2026-12-02 (v20261202g, DEPLOYED): owner: TASI-filter numbering faulty + "find a better distribution" + tabs.
  (1) Screener # under a market filter now = rank WITHIN that market (`d.liveRankMkt`/`liveRankMktN`, contiguous 1..N),
  sort ties by ticker (271d207). (2) Weight-family search (scratchpad wsearch.cjs, 66 sets): robustness = min half CAGR
  over Top-10 + hold≥65/≥60 (all & Main). 17 sets ≥3% in both halves; NEW DEFAULT = their centre 25/0/10/25/15/25
  (Top-10 17.0% (33.3/+4.3, DD 8.8), hold≥65 18.0% (34.0/+5.6, DD 9.9), hold≥60 16.4%, Main hold≥65 14.6% (+6.0 H2),
  OOS 3.0). Owner's 25/0/15/25/15/20 #6 (Top-10 H2 −2.9); rev.1 30/0/0/30/20/20 #26; Classic #51. Not the #1 set
  (selection luck). data/backtest.json regenerated (db792e6).
  (3) TABS (agent, merged): `_PTABS` + `_ptab*` helpers (`_ptabShow(p,id)`, p='pv3'|'bt'); portfolio tabs overview/radar/
  holdings/perf/income/tools, backtest tabs summary/lab/signals/assets/tm/data; localStorage `tasi_portfolio_tab` /
  `tasi_backtest_tab` (not Drive); `showPortfolioPanel(tab)`, `showBacktestPanel(tab, anchor)` deep links (`_btTabLink`);
  charts resized on tab activation (`_ptabResizeCharts`); `_btStatusHTML` progress line on every bt tab. New cards must be
  assigned to a tab (tests/panel_tabs.test.mjs fails otherwise). Guide v2.4.

- 2026-12-02 (v20261202h, DEPLOYED): BUG — `fetchAllFinancials` ("📊 Retrieve All Financial Statements") picked stocks whose latest
  quarter < `latestExpectedQuarter()` but called `buildFinancials(d,'quarterly')` WITHOUT forceRefetch → step 0 returned the older
  in-memory copy (server snapshot/Drive) → ZERO downloads (verified: 2020.SR 0 requests). Now forceRefetch=true for quarterly
  (annual unchanged: refetches only when `isAnnualDataStale`). Failed downloads keep existing rows (verified).
  Server statements snapshot is Yahoo-timeseries ONLY: 2026-12-01 run had Q3-2026 for 66/245, 142 still Q2, 33 none.
  The button's other sources: Saudi Exchange, Argaam, Mubasher, FMP (via CORS proxies corsproxy.io/allorigins/codetabs).
  Probe (temporary workflow on branch, removed) tests whether a GitHub runner running the real page headless gets Q3 via
  those sources → if yes: daily server job "press the button" (headless page, merge into statements_snapshot.json).
## ANDROID APP project (owner request 2026-12-02) — PLANNED, owner prefers an app (NOT Telegram)
Owner wants: app instead of keeping the page open; automatic statements; notifications (new statement, price very good).
Design proposed: (1) daily server statements from all sources; (2) server `data/signals.json` (public, all stocks: score, rank,
signal, FV upside, latest statement period + "what changed" events) computed by the real page headless after each data run;
(3) native Android app: WebView of the GitHub Pages dashboard (always latest UI, offline), native Google sign-in (Google blocks
GIS popup in WebViews → Android OAuth client in the SAME Cloud project as the web client id, drive.file shared per project —
verify), token handed to the page via JS bridge; page sends watchlist/holdings/alert rules to native storage (stay on phone);
WorkManager every 1–3 h downloads signals.json + Yahoo quotes for the list → local notifications (tap → stock). APK built by
GitHub Actions, sideloaded (Releases); signing key as GitHub secret (owner adds). Can't test Android in the sandbox.
- 2026-12-02/03 IN PROGRESS on branch (NOT deployed; main = v20261202h). Branch head 7554441+. Owner: "do all; new statements must
  build on old, never delete older quarters"; "save, session limit coming".
  DONE on branch (all tests green: run_tests 367 + backtest 278 + asset 60 + cols 80 + tabs 98 + supplement 42; ledger 82):
  (a) STATEMENTS NEVER LOSE DATA: `buildFinancials` `_buildOn(fresh, drive)` = mergeStatements(fresh, Drive, then in-memory) field by
      field (was mergeStatementYears = whole-row replace, ignored memory); caps STMT_QTR_MAX 120 / STMT_ANNUAL_MAX 40 (client AND
      fetch_statements.mjs). Drive save already unions (gdSetStatement) + waits for full Drive load. Smoke: 2015/16 quarters + old-only
      field kept, revised value applied, BS kept.
  (b) SCORE CONSISTENCY: root cause of "score changes when I open a stock" = (1) `computeSectorMedianPE` changed medians without
      rescoring → 176/246 table scores stale; now signature check → `_scheduleRescoreAll`/`_rescoreAll` (also dcfUpside = dcfPS/price−1
      on live price); (2) modal overwrote score inputs with Yahoo quote values (pb, dy, pe, roe…, beta) → modal now DISPLAY-ONLY
      (beta, w52, finPeriod, dataDate, analyst, closes); (3) fair value used Yahoo S&P beta only for opened stocks → `_betaVsTasi(d)`
      (2-yr weekly vs tasiIndex, own dates only = point-in-time, |weekly|>35% dropped, ≥52 wks) blended 50/50 with SECTOR_BETA, floor
      0.65; `DCF_VER = 2` + `_dcfCacheOk` (Drive dcfResult.ver additive; old cached FVs recomputed). (4) fair values were never computed
      without Drive until the slow live-price phase → `_scheduleFairValues()` after loadRepoStatements and on the Drive path. Verified:
      6 stocks opened with a wild fake Yahoo download → score/rank UNCHANGED; 0 stale; 228 FVs; betas median 1.09 (p10 0.52, p90 1.52).
  (c) 3-yr growth card on stock page (`_growth3y`, TIPS.growth3y) — INFO ONLY. Growth IC test (scratchpad growth_ic*.cjs): rg1 none,
      eg1 weak +, rg2/eg2/eps2 slightly NEGATIVE (17 months), 3y only 6 months → not scored.
  (d) SERVER STATEMENTS: StockAnalysis supplement (direct from runner; Argaam 202 bot page, Tadawul/Mubasher 403, corsproxy.io 401,
      allorigins/codetabs fail → the browser button's proxies are mostly dead too). Per-field key choice verified vs Yahoo on shared
      periods (3%, eps/shares 6%), Yahoo never overwritten, missing periods + null fields added; `supplemented`/`saCheck` additive
      snapshot fields; polite ≤1 req/s, 6 consecutive failures → stop; one-time HISTORY backfill (saCheck.hist, SA_HIST_PER_RUN 60);
      unverified (no Yahoo rows) → CORE figures only when core agreement ≥85%. Settings line `_stmtAutoStatusRender`; daily cron;
      guide updated. Probe result: Q3-2026 coverage 66→203/245, 45,055 existing values 0 changed, 1,920 periods + 3,422 fields added;
      44 "behind" = mostly semi-annual REITs/Nomu (correct).
  BLOCKER before deploying (d): end-to-end backtest on the supplemented snapshot FAILS the LOOK-AHEAD self-check: 43 mismatches /
      219,520 values, 13 stock-dates, mostly 2023-02-28 telecoms (7020/7030/7040; e.g. 7040 pe full 34.37 vs cut null; fundamental,
      dcfScore, fvUpside, valPctile). Suspect `_btFilterStmts` not idempotent with SA-added rows (Q4/annual publication-lag rule?) or
      `_btValueAt`. Debug LOCALLY: copy data/statements_snapshot.probe.json over data/statements_snapshot.json (DON'T commit that copy),
      run `BT_PORT=8810 node scripts/run_backtest.mjs` (now prints 2500 chars of self-check detail).
  BEFORE PUSHING TO MAIN: delete `.github/workflows/probe-statements.yml`, `scripts/probe_statements.mjs`,
      `data/statements_snapshot.probe.json`; regenerate data/backtest.json (beta change alters FVs); bump V (h → i), changelog (keep 3);
      guide §17 bullet "Statements only ever build up / opening a stock does not change its score" still to add (python insert failed on
      an assertion — text near "how many stocks have the latest quarter."). Then fetch/merge origin/main, push branch + main.
  NEXT after deploy: #26 signals.json + change events, #27 Android app (owner wants an APP, not Telegram; plan in ANDROID section).
- 2026-12-03 (v20261203a, DEPLOYED): all of the IN-PROGRESS items above shipped. Look-ahead BLOCKER FIXED: `_btFilterStmts` derived
  fiscal year-end months from the annual rows it could see (fallback '12') → a March-year-end company (7040) with no annual published
  yet got the 90-day lag on its December quarter only on the second (pre-filtered) pass. Year-end months now carried as non-enumerable
  `_yeMonths` metadata (idempotent; test added). Supplemented-snapshot backtest: 49 rebalances 2022-11-30→2026-12-02, Top-10 20.3%/yr,
  hold≥65 21.9% (H1 42.0/H2 5.9), Main hold≥65 17.9%, all self-checks 0 diff. data/backtest.json on deploy = main's Yahoo-only
  snapshot + beta change (Top-10 14.6%); it refreshes automatically after the first daily statements run. Probe files removed.
  First daily statements run on main: ~186 behind stocks × 6 pages + 60 history backfills ≈ 30 min (timeout 50).
  VERIFY NEXT SESSION: statements-data run log (coverage, "core x/y", no failure issue), backtest run after it (self-checks pass).
  NEXT: #26 signals.json + change events, #27 Android app.
- 2026-12-03 (v20261203b, DEPLOYED): owner screenshots (a stock: blank EBITDA/op. income/capex/FCF/ST debt in older + newest
  quarters). Cause: Yahoo gives only ~6 recent quarters with all fields; StockAnalysis-filled periods carried only fields that passed the
  STRICT rule (every shared quarter within 3%). Probe (30 stocks): same definition for gp/capex/fcf/dividends/interest/LT debt (median
  ≤1% for 22–27 of 30) and op. income (≤3% for 21–22) — failures were one-off restated quarters; EBITDA (≤1% for 2/30) and ST debt
  (SA often = current portion of LTD only) genuinely differ. New `agrees()`: strict OR robust (n≥3, median ≤ tol, ≥75% within 10%);
  `SAME_DEF` fields Yahoo never reports for a stock taken ('no-overlap') when that statement's core verified; `SA_RULES_V = 2` →
  every stock re-passed once (saCheck.v; SA_HIST_PER_RUN default 100) — only adds. Statement tables `.ft`: sticky first column.
  VERIFY: statements run log "accepted fields by rule", 2320 quarterly capex/FCF/op. income filled after the re-pass.

- 2026-12-03 SCORING REVIEW (agent branch, NOT deployed — no V bump/changelog yet). Harness: scratchpad fx/harness.cjs (patch
  scoring in-page, `_btRun`, capture `_btLabRun` X → re-rank comps for any weight set in ~0.1 s: Top-10/20, top fifth,
  hold ≥65/≥60, all + Main, per-half CAGR, per-half Combined IC, OOS). Baseline = production backtest.json exactly (57
  month-ends 2022-03→2026-11, split 2024-06-30; Top-10 9.5% (21.2/−0.4), hold≥65 9.5% (22.9/−1.7), EW −6.4% (+2.5/−14.0)).
  Rule: each change alone with default weights; keep only if principled AND the changed component's rank IC (3m & 12m)
  does not fall in either half. KEPT: `dcfUpsideToScore` = 50 + 50·tanh(ln(1+u)/ln 2) (was linear, clamped ±50%: 55/230 at
  100, 31 at 0): component 3m IC 0.058→0.066 (H1 .028→.038, H2 .088→.094), 12m .112→.123 (both halves up); Combined 3m IC
  up in both halves for 78/78 (H1) and 72/78 (H2) weight sets; scale-robust (ln1.5/ln3/linear ±100% same IC); Top-10 10.0%
  (23.0/−0.8, DD 15→ was 17), hold≥65 12.1% (22.0/3.6), hold≥60 14.6% (27.8/3.6). `_FV_SCORE_RULE` text on stock page/radar.
  REJECTED (IC fell in a half): PEGY (3m H1 .089→.073, 12m both lower); falling-earnings PEG penalty graded 25→0 (3m H2
  .072→.016) or flat 25 (.018) — falling earnings recover (mean reversion), neutral stays; continuous bands via band-centre
  interpolation for Fundamental (3m .087/.132→.081/.130, Top-10 5.3%), Buffett (12m lower both), PEG (no gain, H1 −.001);
  Buffett missing ROE/margin neutral (H1 .059→.055). Implementation verified (band centres keep points) before rejecting.
  WEIGHTS: 78-set family (F20–30,B5–20,P15–30,FV10–20,M20–30) + 297-set wider grid on the new FV. No set ≥3% both halves for
  all 6 (market −14%/yr in H2). min-half-CAGR rule → robust centre ≈27/16/21/13/24 → nearest member 30/0/15/20/10/25 (min6
  +1.1 vs default −0.8) BUT it is worse on 12m IC H1 (.099 vs .115), OOS (2.6 vs 2.7), DD (19 vs 15); mixed criteria
  (coordinator: half-ICs + Top-20/quintile) → centre ≈26/7/23/16/29. No set beat the default on all 5 robustness measures
  (78-family; 1 of 297 in the wide grid) → default 25/0/10/25/15/25 KEPT (it sits between the two centres). Owner's
  browser run matched baseline (Top-10 9.5 21.2/−0.4). Also: Fundamental "revenue decline" label now says >5% (threshold
  −5%); PEG step says "earnings flat or falling" when growth ≤ 0; stock-page Combined formula leaves Fair value out exactly
  when `_combinedWith` does (P/E Est. / no upside). Guide v2.5 (§2 stale 30/0/0/30/20/20 texts fixed, §6, §7 fv-score, §19
  scoring-review callout). data/backtest.json regenerated (all self-checks 0 diff). Technical: flaw noted (RSI contrarian
  vs 1-month trend-following contradict) but weight 0 → untouched.
- 2026-12-03 (v20261203c, DEPLOYED): scoring review merged (agent, see entry above): `dcfUpsideToScore` = 50 + 50·tanh(ln(FV/price)/ln2)
  (no ±50% clamp); weights KEPT 25/0/10/25/15/25 (no mix dominated on all 5 robustness measures; alt 30/0/15/20/10/25 better worst-half
  but worse 12m IC / OOS / DD). Production backtest regenerated on 2026-12-03 data: Top-10 10.0% (23.0/−0.8), hold≥65 12.1% (22.0/+3.6),
  hold≥60 14.6% (27.8/+3.6), Main hold≥65 11.7% (19.6/+4.9); 3m IC H1/H2 combined .112/.158, fund .079/.142, buffett .052/.142,
  peg .081/.076, fv .037/.098, mom .144/.097. Owner asked about legality → answered (ToS risk mainly = public republishing of
  snapshots); OFFERED: encrypt data/*.json with the dashboard password (pending owner decision). NEXT: #26 signals.json, #27 Android app.
- 2026-12-03 (v20261203d, DEPLOYED): Settings simplified (owner): top = Guide, Data status (`#stmt-auto-status`), Google Drive
  (Connect/Disconnect + `<details id="gd-setup">` Client ID, open only when none saved), Score weights, Privacy (Set Password + `#td-log`,
  hidden when empty via `.sp-log:empty`); `<details id="sp-advanced">` holds Retrieve All / Load from Drive / Recalculate / Validate /
  Clear Cache / DCF-WACC / Stock universe / scheduled auto-refresh. All element IDs unchanged. Owner asked whether data-file encryption
  needs input from him → answered: one GitHub secret + typing the passphrase once per device; awaiting go-ahead.
- 2026-12-03 SIGNALS FEED (agent branch, NOT deployed; no V bump needed — page unchanged): `scripts/build_signals.mjs`,
  `scripts/lib/signals_diff.mjs`, `.github/workflows/signals.yml`, tests/signals.test.mjs (75) — see SIGNALS FEED section. Owner chose
  PWA first (periodic background check + notifications), native Android later; both read data/signals.json. NEXT: #27 the PWA.

- 2026-12-03 (agent branch, NOT deployed — no V bump/changelog): OPTIONAL DATA ENCRYPTION built DORMANT — see the "DATA ENCRYPTION"
  section above (data_crypto.mjs, `_fetchDataJSON`, Settings → Privacy data passphrase, workflows two-key switch, activation checklist,
  repo-growth warning). Deploying it changes nothing until the owner adds secret DATA_KEY + variable DATA_ENCRYPT=1. Note: the deploy
  touches scripts/lib/** and the three data workflows → their push triggers start one statements, market and backtest run (plain output).
- 2026-12-03 (v20261203e, DEPLOYED): merged dormant DATA ENCRYPTION (agent; see its section) + SIGNALS FEED (agent; see its section).
  build_signals.mjs + signals.yml also get DATA_KEY injection (page decrypts like run_backtest). Owner chose: installable web app (PWA)
  FIRST, native Android later. PWA files started: icons/ (icon.svg + 192/512/maskable/apple-touch PNGs), manifest.webmanifest (not
  linked yet). NEXT: sw.js (offline + periodicsync → signals.json, filter by on-device watch list in IndexedDB, notifications,
  click → #stock=), page hooks (manifest link, SW register, IndexedDB mirror, Settings "📲 App & alerts", in-app new-alerts list).
  Encryption caveat from agent: encrypted snapshots defeat git delta compression → ~70 MB/month repo growth once ON (consider Pages
  deploy-artifact instead of committing data files before activating).
- 2026-12-03 (v20261203f, DEPLOYED): INSTALLABLE APP (PWA). Files: `manifest.webmanifest`, `icons/` (icon.svg + PNGs), `sw.js` (MODULE
  service worker, scope ./: shell precache 'reload' + data/*.json precache 'force-cache' (offline on first visit), network-first for
  html/json/webmanifest with ?query stripped from cache keys, cache-first for png/svg/mjs/js/css + Chart.js CDN; never touches other
  hosts; `periodicsync` tag 'tasi-alerts' + messages 'check'/'test'; notificationclick focuses/opens with data.url),
  `app/alerts_core.mjs` (PURE: compactSignals, personalise = re-score comp with the owner's weights + re-rank (Combined desc, ticker
  ties), computeAlerts = diffSignals(prev personalised, next personalised) filtered by DEFAULT_RULES/own rules + myTickers, notification
  grouping ≤3 individual else 1 summary), `app/alerts.mjs` (IndexedDB 'tasi-app'/'kv': prefs {myTickers, myAssets, weights, rules,
  enabled}, lastSnap, alertLog ≤200, lastCheck; runAlertCheck — notification failure never loses alerts). Page: head manifest/icons,
  `_appRegister`, `_appMyList` (holdings qty>0 with .SR + ★ watchlist; gold/BTC flags), `_appSyncPrefs` (debounced; called from
  toggleWatch, _portV3PersistLS, saveScoreWeights), `_appOnReady` (after liveRank ready: register SW, sync, check on open → toast),
  `_appRoute` (#stock=TK / #alerts; SW 'open' message), Settings `#app-settings` (`_appRenderSettings`, `_appEnable`, `_appCheckNow`,
  `_appTest`, `_appRule`, `_appInstall` via beforeinstallprompt). Tests: tests/app_alerts.test.mjs (18). Browser smoke: SW active,
  first check, simulated update → 2 correct alerts, offline reload 246 scored, #stock= link opens modal (headless can't show
  notifications — alert still logged). Guide §20 Phone App & Alerts. NEXT (owner decides after trying): native Android app (#27).
- 2026-12-03 (v20261203g, DEPLOYED): owner: "no buttons needed now?" → three automations (owner chose all): (1) `_gdArmAutoReconnect` —
  localStorage `TASI_gd_wanted`='1' on connect (removed by disconnectGoogleDrive); when no token, first `pointerdown` (capture, once)
  calls `connectGoogleDrive({silent:true})` → requestAccessToken({prompt:''}); armed in `_appOnReady` and on the expired-token 401
  paths. (2) `_pv3AutoDivFromEvents` — TASI holdings, snapshot events via `_divsFor`, ex-date ≥ `_pv3AutoDivSince()` (localStorage
  `tasi_auto_div_since`, first run = today; re-enabling resets to today) and ≤ today and > first buy, shares `_portV3SharesAt(dayBefore)`,
  id 'ad'+YYYYMMDD (Drive id merge, tombstones delDivs respected), skip if any entry within [−15, +50] days, field `auto:true` (additive);
  switch `tasi_auto_div` (Tools tab checkbox, default on); runs in `_appOnReady` + each price tick. (3) `_appPriceTick` — every 15 min
  while visible and `_appMarketOpen` (Riyadh Sun–Thu 10:00–15:20) + on return after ≥15 min: loadRepoSnapshot, reset `_livePrice`,
  `_fetchTVQuotes`, computeSectorMedianPE, `_rescoreAll`, render, auto dividends. Smoke: Aramco 100 sh — first run adds nothing (since
  = today); with since 2025-01-01 adds each ex-date once, manual entry 33 days after ex-date respected, deleted stays deleted, switch
  off adds nothing; tick → 0 stale; first tap → connectGoogleDrive({silent:true}). Guide §20 "What happens automatically" table.

- 2026-12-03 BOTTOM-SIGNAL STUDY (owner: "can volume or something find a bottom? momentum loses gains on value stocks") — read-only,
  scratchpad bottom.cjs (patches `_oppFactors` with point-in-time factors from `_oppSeries` cleaned/TR closes; captures `_btLabRun` X).
  57 rebal. 2022-03→2026-11, split 2024-06-30, self-checks ok. NO daily volume history in data (only today's volume) → volume signals
  untestable (option: backfill 5y daily volume once from Yahoo into a separate file). 3m rank IC H1/H2: mom12_1 .157/.090, mom3
  .065/.051 (12m .165/.114), rev1m .015/.043 (NO short-term reversal in TASI — continuation), drawdown52 −.122/−.132, dist52low
  .172/−.050 (unstable), bounce-off-52w-low .005/−.072, trend-turn (12-1<0 & 1m>0) −.085/−.024, SMA50 cross while <SMA200 −.035/.001,
  RSI<30→>40 −.012/−.032, stabilising after −30% .025/−.049. Inside the VALUE group (top 40% by Combined without momentum), signal minus
  rest, next 3m: turn −4.6/−0.4 pts, smaCross −4.7/0.0, bounce −5.3/−0.4, nearLow −6.2/−0.3, 12-1 momentum NEGATIVE −6.0/−2.0 (12m
  −14.5/−3.5 = value traps), 3-month return > 0 +1.7/+1.7 (12m +10.8/+7.2 — the only "bottom confirmed" signal that worked).
  Strategies (CAGR, H1/H2): default T10 8.7% (20.0/−0.8), hold65 11.0% (20.0/3.3); value-only (momentum 0) T10 3.4% (7.1/0.1),
  hold65 6.9% (9.5/4.5); value + any bottom bonus (+10) all worse (−3…+4%); default + SMA-cross bonus hold65 12.7% (19.2/6.9) but T10
  6.8%, hold60 and Main worse → not robust; default + turn hold65 11.4% (19.0/4.9) ≈ noise. VERDICT: keep momentum; no bottom signal
  adopted. Offered: volume history backfill to test volume capitulation later.
- 2026-12-03 QUALITY-VALUE TIMING STUDY (owner: "focus on good fundamentals/PEG/price stocks, find ones near their bottom") — read-only,
  scratchpad qvtiming.cjs (20 technical signals inside value pool A = top 30% by F/B/PEG/FV score; pool B = fund≥60 & PEG≥58 & fv≥57;
  Main-only) + trendfilter.cjs (strategies). Multiple-testing rule: keep only if + in BOTH halves at 3m AND 12m, + in pool B and Main.
  BOTTOM signals inside the value pool are consistently NEGATIVE (next 3m excess H1/H2, t): RSI<30 −4.5/−3.4 (t −2.7; 12m −16/−5.7),
  20–35% below 52w high −4.2/−2.2 (t −5.9; 12m −9.4/−9.8 t −7.3), near 52w low −5.1/−0.1, >20% below SMA200 −4.9/−4.2, stoch<20 / MACD
  turn<0 negative at 12m; Bollinger/MACD-cross/stoch-cross/squeeze/reclaim-50 ≈ noise. TREND signals pass everything: above SMA200
  +6.8/+1.6 (t 4.3; 12m +27/+6.5), uptrend price>SMA50>SMA200 +6.8/+1.2 (t 3.0), 6m return>0 +6.5/+1.8 (t 5.7), 3m>0 +2.7/+0.8.
  STRATEGIES (own slot-weight sim: unfilled slots = cash; baselines Top-10 8.7% (20.0/−0.8) DD17, Hold≥65 10.7% (20.6/2.3) DD17):
  Top-10 buy only above SMA150/200/250 = 17.2/16.1/15.7% (200: 33.3/+2.2, DD15; Main 17.7% 33.3/+4.9); Top-20 above200 15.3%;
  Hold≥65 buy-only-above-200 16.2% (29.5/+5.1, DD 10, turnover 12%; Main 18.3% 32.0/+6.9); buy&keep-only-above-200 20.3% (39.8/+4.7,
  DD12, turnover 26%); Hold≥60 buy-above-200 18.2% (34.2/+5.1). Robust to 150/200/250, pools, Main. ~45% of top-25 pass at a time.
  Today's top-10: only 9634, 2283, 1030, 4030 above their 200-day average. VERDICT: for value stocks, don't buy near the bottom — buy
  once the price is back above its 200-day average. PROPOSED to owner (not implemented yet): trend entry rule in 📋 Strategy card +
  radar + stock-page trend badge + screener Trend column + permanent lab variants for weekly re-checks.
- 2026-12-03 (v20261203h, DEPLOYED) TREND ENTRY RULE (agent, merged). Owner chose BUY-ONLY default. Signals builder re-run locally
  after merge: zones unchanged, all 246 Combined reproduced. OPEN (offered to owner): signals.json/app alerts know nothing about the
  trend → a BUY alert can fire for a stock the card says to wait on; fix = trend field + "back above 200-day average" event.
  ONE definition `_trend200(d)` / pure core `_trend200Of(c, px)` (next to `_momRawFor`): sma = mean of the last 200 closes of the CLEANED
  raw series (`_oppSeries(d).c`, live via `_btCleanFor`), price = d.price > 0 else last close (clone: close at t → point-in-time),
  above = price > sma (strict), pct = price/sma − 1; all null with < 200 closes or a non-positive close in the window.
  BACKTEST: factor `above200` (1/0/null) in `_OPP_KEYS`/`_OPP_LABELS` ("Above 200-day average", Signals tab IC; look-ahead self-check
  covers it). `_btSimulate` returns `invs` (share invested per period, additive). `_btHoldPickGate(ranked, w, n, keepRank, keepScore,
  entryOk, exitOk, buyRank)` = SLOT weights (every position 1/n, kept ones reset to 1/n like the study; unfilled slots = cash);
  `_btAbove200(row)`; `_btHoldPick` unchanged. Lab group 'trend' (hindsight, permanent): `top10t200` (gated Top-10, any rank — study
  rule), `hold65t200` (= the card's default: new buys only rank ≤ 25 AND above; buyRank = keepRank), `hold65t200x` (buy & keep),
  `top10t200Main`, `hold65t200Main`; excluded from the best2 hindsight Main picks; variant field `avgInvested`; lab field `trendFrom`.
  FIX vs the study: the snapshot's price history starts 2021-12, so NO stock had 200 closes at the first 6 month-ends (2022-03…08) —
  the study's variants sat in cash there (market fell, flattered H1 ≈ +1 pt/yr). Now the gate applies only on dates where ≥ 50% of the
  ranked stocks have a reading (`gateAt`); earlier months follow the rule without the gate. Buys limited to the top 25 for hold rules
  (a buy must be keepable) — measured: identical result for buy-only (15.2% both), 18 of 95 unrestricted buys were rank > 25.
  RESULTS (data/backtest.json regenerated, 57 rebal. 2022-03-31→2026-12-03, split 2024-06-30, self-checks 0 diff; CAGR (H1/H2) DD):
  Top-10 8.7% (20.0/−0.8) 17%; hold65 11.0% (20.0/+3.3) 17%; top10t200 15.0% (31.8/+1.5) 15%; hold65t200 15.2% (27.3/+5.1) 13%,
  turnover 15%, ~4% cash; hold65t200x 15.1% (38.2/−2.8) 12%, turn 25%, ~11% cash; top10t200Main 16.0% (29.2/+4.9) 15%;
  hold65t200Main 15.2% (24.8/+6.9) 13%. All trend variants "both halves" vs Top-10, t 1.4–1.7. above200 IC 3m 0.058 (t 2.0 works), 12m 0.108.
  STRATEGY CARD: `tasi_strategy_cfg.trend` 'entry' (default, also for legacy configs) | 'entryExit' | 'off' (`_STRAT_TREND_MODES`,
  `_stratCfgNorm`); `_stratStatus(rank, c, cfg, trend)` adds fail k:'trend' only in entryExit and only when above === false;
  `_stratEvaluate(ranked, holdings, cfg, lookup, trendOf?)` (trend from trendOf / row.trend / `_trend200(row.d)`): candidates rank ≤
  keepRank AND above === true, returns `cashSlots`, `waiting` (≤ 5 top-ranked not-held stocks not in an uptrend, with .trend), buys/next
  carry .trend; 'off' = old `_btHoldPick` behaviour. Tests: card ≡ `_btHoldPickGate(…, buyRank 25)` on 40 random portfolios × both
  modes (incl. cash slots); old scenarios run with {trend:'off'}. Card UI: rule line, headline "⏳ N in cash", buy-row trend, "keep
  the rest in cash for now" + ⏳ waiting rows (−x%, "a buy once it closes back above ≈ sma SAR"), "Skipped" line, 3-way radio in ⚙
  Rule settings, evidence picks hold65t200 / hold65t200x / hold65|hold60 and compares with the rule without the trend check.
  `_stratPct` formats ±x%. RADAR: `_stockOpportunity` returns `trend` + separate `wait` {pct, sma} (Buy/Strong zone & below) — score/
  zone/signal unchanged (build_signals zone probe safe); `_pv3RadarItems` drops wait when cfg.trend 'off'; `_pv3RadarRank` excludes
  waiting items from best/next, returns `waiting`; row line "⏳ Wait — below its 200-day average (−x%)", headline ⏳ Wait list.
  NOTE `_pv3RadarHTML` has a LOCAL `T` (style string) shadowing the global `T()` tip helper — use TIPS.x directly there.
  STOCK PAGE: `_trendChip(d)` in the header (after the rank chip), `_trendRuleLine(d)` ("📋 Buy rule: …") in the Combined formula box;
  TIPS.trend200 / trend_col. SCREENER: column key 'trd' (class col-trd), sort key `trendPct` (`_trendPctRefresh`; VALID_SORT_KEYS; sort
  menu), phone card = own full-width row 4 ("TREND · ▲ +6% above 200-day avg · uptrend"), ⊞ All Columns, CSV "Trend vs 200-day avg",
  JSON trend_vs_200d_avg. Tests: run_tests 389, backtest 368, table_cols 97 (others unchanged), ledger 82. Guide v2.6 (screener Trend
  column, stock-page chip, radar Wait, strategy-card trend rule + #trend-evidence callout, §19 lab rows + #trend-lab callout).
  Smoke 390px (scratchpad trend_smoke.cjs / trend_shots2.cjs, made-up portfolio): 0 page errors, no horizontal overflow; today 47 stocks
  above / 195 below / 5 no reading, 11 of the top 25 above. NOT done (follow-ups): signals.json/PWA alerts know nothing about the trend
  (a BUY alert can fire for a stock the card says to wait on) — consider a `tr` field + "back above 200-day" event.
- 2026-12-03 (v20261203i, DEPLOYED): owner: "yes add trend to alerts" + asked for a GROWTH vs VALUE study first (agent running,
  read-only; owner prefers growth stocks over value/dividend stocks — decide after the study). TREND IN ALERTS: signals.json stocks
  gain `tr`/`ab` + event `trend` (see SIGNALS FEED). App (`app/alerts_core.mjs`): rules `trendUp` (default ON: a top-25 stock — own
  weights/ranks via personalise — back above its 200-day average) and `myTrendDown` (default off); `prefs.trendMode` = the Strategy
  card's `tasi_strategy_cfg.trend` (page `_appPrefsPatch`, synced by `_stratCfgSave` → `_appSyncPrefs`); 'off' → no trend alerts, no
  wait notes; `waitNote`: BUY/STRONG BUY signal, top-25 entry and fv alerts for stocks with ab === false get "⏳ below its 200-day
  average (x%) — wait for the uptrend" + `wait:true` (notification title "· ⏳ wait"); repeat guard: same tk+dir trend alert within
  `TREND_REPEAT_DAYS` 7 (computeAlerts 4th arg {log, nowMs}; runAlertCheck passes alertLog). FIX: `getPrefs` now merges stored
  rules OVER DEFAULT_RULES (stored prefs carried a full rules object → rules added later were missing/unchecked). sw.js CACHE
  tasi-app-v2 (app/*.mjs + signals_diff.mjs are cache-first → bump CACHE whenever they change). Verified: builder on today's data
  (47 above / 195 below / 5 none; 11 of the top 25 above), doctored previous file → 4030 trend up + 1060 trend down events; browser
  smoke (scratchpad trendalerts.cjs): prefs trendMode entry, 4030 crossing → alert, card trend off → synced, no alert, rules UI,
  0 page errors. Guide v2.7 (§20 alerts table + uptrend paragraph).
- 2026-12-03 GROWTH vs VALUE STUDY (agent, read-only; scratchpad growthvalue.cjs / growthvalue_out.json / growthvalue_data.json,
  `node growthvalue.cjs --refresh` to re-run). Point-in-time growth (TTM revenue / net-income YoY from 8 consecutive quarters else
  2 fiscal years, 2–3y revenue CAGR, latest-quarter YoY + acceleration; composites Growth A–D) and value (earnings yield, book/price,
  dividend yield; Value A–C) added to the engine's factor list → self-checks incl. look-ahead 0 diff. Growth data from 2023-04 (H1 only
  14 months). Factor ICs 3m H1/H2: Growth A .291/.025, 12m .305/−.022; Value A .025/.159, 12m −.029/.308; G−V flips (.208/−.098);
  Combined .126/.148 (12m .116/.222); only latest-quarter revenue YoY and annual NI growth pass the both-halves rule (weak in H2);
  earnings yield passes. Style portfolios 2023-04→2026-12 (CAGR H1/H2, DD): Growth top-30% 3.3% (49.7/−13.7) DD37; Value top-30%
  −1.6% (12.0/−7.6) DD24; EW −5.3%; dashboard Top-10 12.0% (43.6/−0.7) DD13; growth bottom third −14.1% (shrinking companies lag every
  year). Calendar: growth +33.7/+24.2/−22.6/−12.5% (2023–26) vs value +8.6/+7.2/−13.8/−5.9%. Score tilt: Top-10 avg Growth 68 / Value 80
  (score leans value; growth enters via momentum/PEG); today's top-10 balanced (G74/V75). Growth as 7th weight (18 variants, A/B/C defs):
  H1 up / H2 down in 18/18, H2 IC lower 18/18, card rule H2 < +5.0% in 18/18 → NOT adopted; replacing momentum with growth 5.8% (bad);
  growth filter on new buys ≈ no change (t ≤ 1.2). Least harmful tilt: Growth 10% scaled (card rule 15.2% (29.7/+3.2), Main 16.3%).
  RECOMMENDATION to owner: keep weights + card rule; offer Growth column/badge (info) + "shrinking" flag (growth bottom third).
  DATA FLAG: 4030 Bahri Q3-2026 (Yahoo) revenue 14.8 bn / NI 5.1 bn vs 2.5 bn / 0.5 bn a year earlier (Q1 5.0 bn, Q2 6.3 bn); Yahoo
  quote EPS 11.88, P/E 3.02 consistent with it; price barely moved (35.0 → 35.9 since Sep) → asked owner to verify vs the Tadawul report
  (sandbox cannot reach StockAnalysis/Argaam). Bahri is #1 (Combined 84).
  OWNER DECISION (2026-12-03): keep the dashboard as is — no Growth component, no growth filter, no Growth column for now.
- 2026-12-03 PROFIT-SPIKE RULE STUDY (owner: "per-stock changes aren't systematic — how to fix [one stock]?"; agent, read-only; scratchpad
  profitspike.cjs / profitspike_out.json / profitspike_report.log / spike_site/). Rule tested: treat a stock as cyclical when TTM NI ≥
  k × `_normalizedEarnings(d).ni` (≥3 annual yrs, avg > 0) — `_isCycFor(d)` at every stock-scoring `_CYCLICAL_SCORE.has` site + PEG guard
  + P/E fair value + `_sectorMedians` normPE (all sectors). 13 variants (k 3/2.5/2 × full / P/E-only / +DCF / margin-led), self-checks
  0 diff. Rule only active from 2024-03 (needs 3 FYs from FY2021) → judged on W1 2024-03→2025-07 / W2 2025-07→2026-11. Event study:
  spikes ARE peak traps on average (k=3 12m −14.0% vs same-score peers, t −2.0; both windows negative) but NOT inside the top 25 (3m
  −4.4% t −0.9 at k=3, ≈0 at k=2): traps caught (8300, 2120, 8200, 4020, 6010) ≈ growers penalised (EIC 1303 +44…+201%, Al-Babtain 2320,
  Bahri 2024–25, MESC). Combined IC up slightly in all variants, but strategies: card rule worse in W2 in 12/13, Top-10 worse in W2 in
  11/13; paired t < 2 everywhere; unstable across k (a2.5 card 16.7% vs base 14.6%, a3 14.4%). Cause: short history makes steady
  growers look like spikes (k=2 ≈ 40%/yr growth, k=3 ≈ 65%/yr). Today k=3 full: Bahri 84→71 (#19; FV upside +38%→−22%), Al Akaria
  #10→#69. VERDICT: NOT adopted; re-run when 5 full annual years exist (6–12 months). Implementation recipe (if ever): `_profitSpikeRatio`,
  `_isCyclicalFor`, call sites 9660/9667/9925/9928/10138/10260/10559, scorePEG cycX, 13025, 14562, 17137 (normPE medians all sectors).
- 2026-12-03 (v20261203j, DEPLOYED): owner: "put a note on stocks with potential trap earnings that does not affect the analysis".
  INFO-ONLY profit-spike note: `_profitSpike(d)` (next to `_normalizedEarnings`; TTM NI via `_ttmSum` on quarterly IS newest-first ÷
  3–5y avg annual NI; null for half-year filers / < 3 FYs / avg ≤ 0; `revRatio` = TTM revenue ÷ avg annual revenue of the same years;
  `flag` = ratio ≥ `_PROFIT_SPIKE_X` 3; WeakMap cache keyed by rawTwelveData + row counts/dates), `_profitSpikeWhy` (revenue ≥ 0.6×ratio →
  sales boom; revenue ≥ 2× → cyclical boom, margins widened more; else margin jump / one-off gain; null revenue → unclear),
  `_spikeTip`, `_spikeChip(d, sz)` (amber "⚠ spike" in screener name cell + phone card; "⚠ profit spike N×" in stock header),
  `.spike-note` line in the stock-page Combined box, `_spikeShort` on 📋 Strategy card rows (holdings, buys, waiting), radar reason +
  `_stockOpportunity().spike` (score/zone/signal untouched). NOTHING in scoring reads it — verified: signals builder reproduces all 246
  Combined, top 10 unchanged. Today flags 9: 4030 7.4× (rev 3.5× → cyclical boom), 2070 35.7×, 1304 4.6×, 4020 4.3×, 2190 3.5×, 6001 3.2×,
  4325 3.1×, 8100 3.1×, 2320 3.0×. Tests +9 (run_tests 398). Guide v2.8 (screener badges, stock-page table row, glossary "Profit Spike").
- 2026-12-04 (v20261204a, DEPLOYED): owner: "do 1 (live track record), 3 (statement data checks), 4 (cleaned price displays); my focus is
  only TASI (Main Market), not Nomu". Three agents started 2026-12-03 hit the 5-hour limit at once (worktrees auto-removed, no work kept)
  → restarted 2026-12-04. MAIN-MARKET-ONLY FIX (coordinator): `_stratEvaluate` with cfg.mainOnly now filters Nomu rows and RE-RANKS the
  Main stocks 1..N (`rank` = Main rank, `rankAll` = overall) — before, it kept overall ranks ≤ 25 and only skipped Nomu buys, which did NOT
  match the backtest's `hold65t200Main` (rows filtered, then ranked). A held Nomu stock → `outside` with why "Nomu stock — your rule is Main
  Market only" (no slot, no sell signal; `_stratLabel` + card "Outside the stock strategy" line show why). Toggle label "(ranks within the
  Main Market)". Tests: old "Nomu holding keeps" test changed to outside; 30 random portfolios card ≡ `_btHoldPick` on Main-only rows; buys
  carry Main ranks 1,2,3… (backtest.test 371). ALERTS: `prefs.mainOnly` from the card (`_appPrefsPatch`); `personalise(snap, W, {mainOnly})`
  ranks Main only (Nomu r = null → no rank/trend events); `computeAlerts` drops Nomu events unless the ticker is on my list (app_alerts 31);
  sw.js CACHE tasi-app-v3. Smoke: 1150 (overall #29 → Main #25) kept, Adeer outside, buys Main-ranked, prefs.mainOnly true, 0 errors.
  Owner must tick "Main Market only" once on each device (localStorage `tasi_strategy_cfg`, not synced).
- 2026-12-04 (agent branch, NOT deployed — no V bump/changelog) CLEANED PRICE DISPLAYS (owner item 4). ONE helper `_displaySeries(d)` (after
  `_btCleanFor`): reuses `_btCleanFor(d)` (same arrays momentum / 200-day trend / backtest use) → { raw, ts, c (bad ticks + unapplied
  splits repaired; corporate-action jumps KEPT as traded prices), tr (dividends + split-day dividend fix, jumps 0%), fixes (the cleaner's
  own log — cleaner NOT changed), repaired, lastDiff, lastFixMs }; memo WeakMap `_dispMemo` on the closes array + key (events ver, n,
  first/last day, last close); closes edited IN PLACE (stale `_btCleanFor` memo) are caught by length / last-close checks and recomputed
  directly (the scoring memo is never touched); last point = stored last close for c AND tr; d.closes never mutated. Read-outs:
  `_stockReturns` (return strip, "vs TASI (1Y)", compare 1Y) on S.c/S.tr; `_display52w` (Yahoo's intraday 52W unless a repair lies in
  the last 365 days AND a Yahoo side no longer fits the repaired closes — must lie on the right side of the max/min close and ≤ one daily
  limit (11.5% / Nomu 31%) beyond it; that side → repaired close incl. live price, "adj." marker + tip); `_displayVol` (repaired TR when a
  fix/jump is in its 126-close window; else d.volatility; else computeVolatility(stored closes) — FIXED chart-tab Volatility tile + profile
  showing ×100 (d.volatility is already %)); `_displayTech` (RSI/SMA-20/50/1M tiles + RSI/SMA-cross cards: d.* score inputs unless a fix
  is in the last ~51 closes → scoreTechnicalWithSteps(S.tr)); MACD/Bollinger cards + price chart line/TR toggle/SMA/BB/RSI/MACD overlays/
  volume colours on S; stochastic + ATR stay raw (paired with Yahoo highs/lows). Note `_priceRepairSummary`/`_priceRepairNoteHTML(d,
  withinDays)` (`.px-fix-note`, chart tab always, overview when a fix ≤ 365 days): "1-for-4.5 share consolidation on … applied to earlier
  prices", "N bad price ticks removed", "N corporate-action jumps counted as 0% in total return", "N suspect spikes left in the price line"
  (two opposite over-limit jumps ≤ 15 days apart netting −15%…+18% = a bad tick the cleaner's 5% reversal rule missed — wording only),
  "split-day dividend corrected"; bonus issues worded "1 new share for every k". NOT changed: stored closes, every score (Technical still
  `_techFor` on raw TR), `_betaVsTasi`, breadth, `_pv3MonthEndCloses`, `_buildMktValHistory`, backtest/cleaner code. PROOF: signals builder
  before vs after — 247/247 stock objects identical (c, comp, sig, r, fv, tr/ab), all 246 Combined reproduced; Playwright old page vs new:
  combined/fundamental/technical/buffett/peg/dcfUpside/momScore/rsi/sma/momentum/liveRank/trend200 0 of 247 differ. TODAY: 51 stocks get a
  note (9 with repaired traded prices, 42 total-return-only from jumps); 2001.SR 52W 39.88/5.88 → 41.28/19.08 adj., 1Y price +128.8% →
  −49.1%; 8010.SR 52W high 137.5 → 106.93 (low 71 kept), vol 68.9 → 37.1; 1213 1Y TR −75.9 → −65.0; 6050 −22.6 → −17.8; 4040 −2.6 →
  −19.3 (capital-change +21% step no longer a gain); 1302 −52.2 → −46.2; 2360 −35 → −43.8; 4324 −20.4 → −29.2. KNOWN LEFT: 6050.SR
  2026-09-20 one-day drop to 20.24 (back to 61.3 vs 65.05 = −5.8%, outside the cleaner's 5%) stays in the price line/52W low ("suspect
  spike") — widening the cleaner's tolerance would change backtest/momentum numbers (owner decision). Tests: tests/display_series.test.mjs
  (47; raw untouched, last point = price, cache invalidation on merge / in-place push / last-close edit / events, clean stock ≡ old
  read-outs, change-log wording). Smoke 390 px (scratchpad dispclean/smoke.mjs): 2001/8010/6050/1213/1120 overview + chart + TR/RSI/MACD/BB,
  0 page errors, no horizontal overflow, chart last point = last close. Guide v2.9 (§10 Overview 52W/volatility + 🔧 note rows, Chart tab
  "Repaired prices", §17 bullet).
- 2026-12-04 (v20261204b, DEPLOYED): cleaned price DISPLAYS merged (agent entry above): `_displaySeries` etc.; coordinator re-checked:
  signals builder all 246 Combined reproduced, top 10 as before; 2001.SR chart screenshot OK. Open owner decision: 6050.SR one-day spike
  (2026-09-20, came back −5.8%, just outside the cleaner's 5% tolerance) still shows — widening the tolerance would change backtest/momentum.
- 2026-12-04 LIVE TRACK RECORD (agent branch, NOT deployed — no V bump/changelog; coordinator merges): see the LIVE TRACK RECORD
  section. New: scripts/lib/paper.mjs, tests/paper.test.mjs (100); build_signals.mjs writes data/paper.json after the signals; signals.yml
  commits it (signals still committed if only the record fails, job then fails → issue); 🧪 Backtest tab "📈 Live record" + Strategy
  card line; guide §19 `#live-record` (guide version line NOT bumped — coordinator). Deploy notes: the push of scripts/lib/paper.mjs /
  build_signals.mjs / signals.yml triggers "Signals feed" → creates data/paper.json (start = trading day of the current snapshot);
  check that run's log ("paper: new record …", both tracks 10 positions or cash slots) and that the Live tab shows one point.
- 2026-12-04 (v20261204c, DEPLOYED): live track record merged (agent entry above; conflicts only in run_tests imports + CLAUDE.md test
  line). Coordinator check: build_signals with PAPER_OUT → "new record from 2026-12-03 (100000 SAR per track)", main + all 10 positions,
  4.4 KB. data/paper.json is created by the first Signals-feed run after this push. Guide v3.0.
- 2026-12-04 DATA CHECKS ON NEW STATEMENTS (agent branch, NOT deployed — no V bump/changelog): see the "DATA CHECKS ON NEW STATEMENTS"
  section. Files: scripts/lib/stmt_checks.mjs (new), scripts/fetch_statements.mjs (module-level StockAnalysis fetcher + page cache +
  `runDataChecks`), scripts/lib/sa_supplement.mjs (`saPageUrl`/`fetchSaPage`, same URLs/order), TASI_Dashboard.html (`_dc*` helpers,
  badges, note, highlighted cells, Settings line), tests/stmt_checks.test.mjs, docs/guide.html v2.9 (§17 "Automatic data checks on new
  statements" #data-checks, screener badges, stock-page table, statement tables). DEPLOY NOTE: the push touches scripts/lib/** and
  scripts/fetch_statements.mjs → starts one statements run (then backtest + signals via workflow_run). Expect in its log after the
  StockAnalysis lines: "data checks: ~50 flags on ~40 stocks — … (30 extra StockAnalysis pages fetched, 0 verdicts reused…)" + one line per
  flag; some 'pending' on the first run (page cap) are verified on the next daily runs; later runs mostly "verdicts reused".
- 2026-12-04 (v20261204d, DEPLOYED): statement DATA CHECKS merged (agent entry above). Coordinator changes: REITs added to
  `FINANCIAL_SECTORS` (no ni_gt_rev — revaluation gains), screener/phone chip only for red or an unconfirmed HARD check (neg_rev,
  eq_gt_assets, unit) — unconfirmed yoy/jump stay on the stock header/note (dry run today: 54 flags on 39 stocks, mostly real events:
  Savola, Jabal Omar, booms) (stmt_checks tests 120). Signals parity re-checked. Guide v3.1. VERIFY: the statements run triggered by this
  push → log "data checks: N flags on M stocks — x confirmed / y disagree / z unverified"; Bahri (4030) verdict.
  VERIFIED 2026-12-04 02:08 UTC (first statements run with checks): data checks 53 flags / 38 stocks — 22 confirmed, 0 disagree, 31
  unverified (14 sa-only, 17 pending → next daily runs, 30-page cap). 4030 Bahri Q3-2026 revenue 14,826,781,000 and NI 5,085,631,000
  CONFIRMED by StockAnalysis (diff 0) → the Bahri figures are real (closes the 2026-12-03 DATA FLAG). Live record: data/paper.json
  created by the Signals-feed push run (start 2026-12-03, main track 10 positions incl. 4030/2283/1030/1050/8280…, 100,000 SAR).
- 2026-12-04 (agent branch, NOT deployed — no V bump/changelog) FAIR-VALUE BETA ON REPAIRED PRICES (Phase-2 TODO (a), beta part; owner
  approved "if the backtest does not get worse"). `_betaVsTasi(d)` now reads `_betaCloses(d)`: live = `_btCleanFor(d).c` (same array as
  momentum / 200-day trend / `_displaySeries`; length or last-close mismatch = closes edited in place → `_btCleanCloses` afresh; raw d.closes
  never changed); backtest clone (`d._bt`) = `h.betaCloses` else its closes. Algorithm unchanged (2-yr weekly, |weekly| > 35% dropped, ≥ 52
  weeks, TASI side unchanged); steps (rights issues) stay in c as before — a "drop weeks with a corporate-action step" variant was measured
  (4325 0.61 → 0.96 from one +14% step) and NOT adopted (not a Yahoo error; out of scope). Cache key now includes a content checksum (a split
  arriving later refreshes beta). `DCF_VER = 3` (cached Drive fair values recomputed). FINDING: the backtest ALREADY used repaired closes for
  beta (clones get `bases[].d.closes = cl.c`) — only live read raw; but cutting the FULLY repaired series at t is look-ahead for bad ticks whose
  reversal lies after t (3 of 491 repaired-stock month-ends, max Δβ 0.039). POINT-IN-TIME FIX: bases keep `rawCloses`; `_btStockAt` sets
  `h.betaCloses = _btCleanCloses(raw ≤ t, splits listed ≤ t)` only when raw ≠ repaired (proved: no repair in the full series ⇒ none in any
  prefix → identical, no work). The other price factors (momentum, trend200, technical) still read the cut of the full repair (same tiny
  look-ahead, unchanged — possible follow-up). Self-checks: look-ahead audit compares `beta` (row field `bt`; audit cut bases carry
  rawCloses cut); new `lab.checks.beta` on EVERY rebalance date (raw ≤ t re-repaired vs engine; `avoided` = stock-dates the full-repair cut
  would have changed) — in `out.ok`, run_backtest.mjs validation, panel self-check line, CSV row. Results: today only 3 betas change — 2001.SR
  1.319 → 1.264 (FV 24.05 → 24.23, upside +19.9 → +20.8%), 1213.SR 1.203 → 1.252 (FV 0.66 unchanged), 6050.SR 1.522 → 1.510 (FV 13.32 → 13.35);
  no Combined score, signal or rank changes (8010/1211/4050/4323/4324/7040 repairs lie outside the 2-yr window or off the weekly sampling days).
  Backtest (scratch, 57 rebal. 2022-03-31→2026-12-02, split 2024-06-30): regenerated baseline ≡ production byte-for-byte (except runtimes);
  new code ≡ production (every published number identical; checks.beta 506 stock-months / 9 stocks, 0 diff, avoided 3); counterfactual
  "clone beta on RAW closes" (the old live definition): card rules identical (Top-10 8.4 (22.0/−2.9) DD 17.3, hold65 12.0 (23.6/2.2),
  hold65t200 14.6 (25.5/5.3) DD 13.3, hold65t200Main 15.9 (25.8/7.4), top10t200Main 15.6 (29.5/4.0)); only thr70/mom/top10t200/momMain move, all
  +0.07…+0.24 pts in H2 with repaired; fvUpside IC 3m H1/H2 .0395/.1002 raw vs .0394/.1001, 12m .0803/.1952 both — noise. VERDICT: KEPT.
  Signals parity: all 246 Combined reproduced; only 2001 / 6050 fv/fvUp differ; paper record identical. Tests: backtest.test 371 → 386
  (unapplied 6-for-5 bonus / 1-for-4.5 consolidation / bad tick ≈ clean beta, raw untouched, same array as `_btCleanFor`, late split refreshes
  cache, in-place extension, clone PIT: tick before its reversal not repaired, split listed after t not applied, no-repair fast path). Guide
  §7 beta bullet, §10 Beta row + repaired-prices paragraph + 🔧 note row ("the note itself changes nothing"), §17 🔧 bullet, §19 caveat,
  glossary (guide version line NOT bumped — coordinator). data/backtest.json NOT regenerated on the branch (identical numbers; the next run adds
  `lab.checks.beta`, which run_backtest.mjs now REQUIRES).
- 2026-12-04 (v20261204e, DEPLOYED): beta from repaired prices merged (agent entry above). data/backtest.json regenerated with the
  merge (all 6 self-checks pass incl. new `beta`; top10 8.4 / hold65t200 14.6 / hold65t200Main 15.9 = production). Owner also asked:
  gold RSI Full Forecast strategy (issue #2) + market valuation review — agents running.
- 2026-12-04 RSI FULL FORECAST (owner's GitHub issue #2; agent branch, NOT deployed — no V bump/changelog; coordinator merges, regenerates
  data/backtest.json and closes #2). The owner's Pine script (branch claude/test-rsi-gold-strategy-ELwt4, strategies/gold_rsi_strategy.pine)
  ported 1:1 next to `_amVerdict`: `_rsiFKijun` (Kijun = (highest + lowest CLOSE of 26 days)/2 — the data has daily closes only, no
  highs/lows anywhere), `_rsiFRsi` (RSI of the BASE LINE, Pine ta.rma: SMA seed of the first R changes, then α = 1/R; avgLoss 0 → 100),
  `_rsiFWma` (Pine ta.wma), `_rsiFCross` (ta.crossover now > lvl & prev ≤ lvl → 1; ta.crossunder now < lvl & prev ≥ lvl → 0; flat until
  the first cross), `_rsiForecastSignal`; `_rsiFSim` (signal at day t's close → trade at t+1's CLOSE — TradingView fills at the next OPEN,
  not in the data; cost per side 0.05% = Pine commission and 0.25% = asset-backtest cost; cash 0% / 3%), `_rsiFStats` (CAGR, daily max DD,
  daily vol, Sharpe = (CAGR − SAUDI_RF)/vol, MAR, share of days in market), `_rsiFTradeStats`, `_rsiFMix` (same exposure, monthly rebalanced),
  `_rsiFRolling` (5-yr windows from every month-end), `_rsiFYears`, `_rsiFGrid` (81 sets base 20/26/34 × RSI 10/14/21 × WMA 5/9/14 × level
  45/50/55; rows as arrays `_RSIF_GRID_COLS`), `_rsiFNow`, `_rsiForecastBacktest(series, 'gold'|'btc')` (despiked like the asset backtest;
  test period starts when EVERY grid set has a signal (index 67 + 1) so all 81 + buy-and-hold share the days; halves by trading days),
  `_rsiForecastVerdict` (good = return in both halves & ≥ 2/3 sets; risk = Sharpe better in both halves & ≥ 2/3 sets & ≥ same exposure;
  mixed; none), `_rsiForecastModels` (→ `assets.rsiForecast` {version, generated, source, runtimeMs, gold, btc}, ADDITIVE, ~43 KB, computed
  in `_btAssetModels` → server job), `_rsiFEnsure` (in-browser fallback for results without it, `browser: true`), `_rsiForecastLive` (today's
  signal from the live snapshot). Panel: `_rsiFSectionHTML` appended to B.assets (Gold & BTC tab; panel_tabs test pins it), `_rsiFGridHTML`,
  `_rsiFYearsHTML`, chart `_btCharts.rsif_gold|btc` (`_rsiFDrawCharts`, from `_btDrawCharts`), CSV `_rsiFCSV`, TIPS bt_rsif*. run_backtest.mjs:
  warnings-only check (drops a broken asset, never blocks) + log line. Tests: tests/rsi_forecast.test.mjs (83; parity with an independent
  bar-by-bar Pine port on 5 parameter sets, hand-computed Kijun/RSI/WMA, crosses, next-close execution, costs, halves, grid, verdict).
  RESULTS (data to 2026-12-04, local run_backtest, self-checks 0 diff): GOLD 2000-12-11 → 2026-12-04: 0.05% +7.0%/yr (0.25%: +6.1%, cash 3%:
  +8.3%) vs hold +10.6%; DD −34% vs −44%; Sharpe 0.11 vs 0.28; in market 60%; 58 trades, win 55%, avg +9.3% / −3.3%; halves +6.2/+7.9 vs
  +12.5/+8.8; same exposure (60%) +6.7%; rolling 5y ahead 55/252; years 6/25; grid 0/81 beat hold on CAGR or Sharpe, 26/14/9/50 #22 of 81 →
  verdict NONE. BTC 2014-11-24 → 2026-12-04: +56.8% (0.25%: +54.7%) vs +50.6%; DD −68% vs −83%; Sharpe 1.07 vs 0.69; in 56%; 40 trades, win
  53%, avg +59% / −11%; halves +88.5/+30.4 vs +89.7/+19.5; same exposure +32.9%; rolling 5y 55/85; grid 51/81 CAGR, 81/81 Sharpe, 8/81 CAGR
  in both halves → verdict RISK (better return per unit of risk; return edge only in the 2nd half). Today: gold WMA-RSI 1.7 → cash since
  2026-10-06; BTC 1.9 → cash since 2026-11-02. NO radar line added (gold evidence negative in both halves; item 3 was conditional).
  Guide §19 `#rsi-full-forecast` (guide version line NOT bumped — coordinator). Smoke 390 px (scratchpad rsif/smoke.cjs): 0 page errors, no
  horizontal overflow (details open too), charts 0 px while hidden → sized on tab activation, fallback + CSV OK.
- 2026-12-04 (v20261204f, DEPLOYED): RSI Full Forecast (issue #2) merged (agent entry above); data/backtest.json regenerated with the
  merge (all self-checks 0 diff; rsiForecast gold 7.0% vs hold 10.6%, grid 0/81; BTC 56.8% vs 50.6%, Sharpe 81/81, CAGR both halves 8/81).
  Issue #2 closed with a short comment. Market valuation review agent still running.
- 2026-12-04 MARKET VALUATION REVIEW (agent branch, NOT deployed — no V bump/changelog; guide version line not bumped — coordinator).
  Owner Q (phone screenshot, P/E curve from 2022-04-13 with "10Y"): "why does P/E not start Jan 2022 when we have 2021 statements?"
  ANSWER: correct point-in-time behaviour, not a bug. First P/E day = 2022-03-31 = FY2021 year end + `_MKT_A_LAG_MS` 90 d (data:
  FY2021 annual NI for 210 stocks, FY2020 for 3, a TTM to Sep-2021 possible for 1; median first quarter 2021-12-31; all stock prices
  start 2021-12-05). Before that the market knew FY2020 + 9M-2021, which we lack; FY2021 earlier = look-ahead. No safe extension
  without older data (statements AND prices) — the history only grows forward. Owner's 04-13 = his device/tap point; here the curve
  starts 03-31 (P/B 2022-02-14, CAPE 2023-04-09, br200/hl52/Trend 2022-09-26, Buffett/br50 Dec 2021/Feb 2022).
  INDEPENDENT CHECK (scratchpad mktval/indep.mjs, written from the documented rules; page dump via mktval/page.mjs port 8915): every
  day identical to machine precision — P/E aggregate/median/mean, P/S, P/B, DY, Σearnings, Σrevenue, Σcap (1,152–1,245 days); live
  tiles: P/E 16.72 (224 cos, 57 loss-makers), median 15.28, mean 17.23, P/S 2.43, P/B 1.47, DY 3.95%, EY 5.98%, ERP +0.48%, br50 34%,
  br200 19%, 52w 16% highs (10H/53L), Buffett 55% (incl. Aramco 180%), CAPE 17.6 (4.6-yr), Valuation 9, Trend 33 → 35 after fixes.
  FIXED in `_buildMktValHistory` (also feeds the backtest's market-overlay rows via `_mktValHist` — its numbers shift slightly on the
  next weekly run; no backtest code touched): (1) MARKET DAYS — a day enters only when ≥ 50 % of listed stocks have a close (Yahoo
  holes: 9 days < 50 %, e.g. 2023-03-26 1/203; Buffett had NO coverage gate → ~0 points); (2) a stock without a close on a market day
  keeps its last close ≤ `_MKT_FILL_DAYS` 7 calendar days (never past its own last close; past price → no look-ahead) — before it
  dropped out, so sums dipped (Al Rajhi missing 2026-06-30 = −25.6 bn earnings, SEC 2024-06-30 = −75 bn revenue) and P/E moved > 3 %
  on 180 of 1,152 days → 23; P/E max 31.1x (one-day spike) → 27.5x (2024-04-15), avg 20.6x unchanged; (3) 52w high/low needs i ≥ 199
  like the live tile (first year used the stock's whole short history); (4) breadth `c > sma*(1+1e-9)` (prefix-sum ties). Live
  `_rawSma50` needs 50 closes (was 20, window min(50,n)) like the history (0 stocks affected today).
  HONESTY/UI: `_mktHistStats(key)` (span/min/max cached on `_mktValHistCache.stats`, reset on rf change), `_mktMonTxt`, `_mktHistKey`,
  `_mktSinceTxt` ("since Mar '22 · 4.7 yrs"), `_mktHistNote(ind)` → `#mpe-hist-note` under the chart (why/where each line starts;
  Valuation/Trend lines = hindsight full-series ranking), `#mkt-hist-caveat` under the gauges, big label "%ile since …", gauge "vs
  N-yr history", tile tooltips "History: since …", avg line "Avg since Mar '22" from RAW values. Range buttons `_MPE_RANGES`,
  `_mpeRangeDays`, `_mpeStyleRanges`, `_mpeSyncRanges` (redundant ranges disabled — 10Y when 5Y covers; falls back to All;
  `#mpe-span-note` "data from Mar '22"); stale `fetchTASIIndexLong` + cache reset removed from `setMPERange` (charts never use the
  index; `tasi.reconDays` irrelevant here). Breakdown: legend = latest RAW values (was smoothed 2.76T vs P/E made of 2.83T) + "P/E (latest
  day)", precise baskets, step note. X-axis `_axDateAfterBuild` (year / quarter starts; last label sat at Dec '25). Descriptions: filing
  DEADLINE (not "actually published"), DY method, REITs included in P/B/P/S/DY, getters with observed ranges (`_mktRangeTxt`,
  `_mktPEStartTxt`); P/S tile fallback 2.3/3.5 (= score anchors; old <1x never occurs, history 2.1–3.8x).
  Tests: tests/market_valuation.test.mjs 36 (real functions in vm; brute-force reference parity on a random market with holes, 2,502
  values; mutation-checked). Signals builder old vs new page: 247/247 stocks identical, all 246 Combined reproduced, market dial +
  paper record identical. Smoke 390 px + 1280 px: 0 page errors, no horizontal overflow (shots: scratchpad mktval/shots before_*/after_*).
  Guide §16 rewritten (#market-history-window, #market-history-start). OPEN (not done): earnings/revenue of all companies switch on the
  same deadline day (45/90-day lag, no real filing dates) → step days such as 2022-11-14; DY sum steps with quarterly cash-flow timing.
- 2026-12-04 (v20261204g, DEPLOYED): market valuation review merged (agent entry above). Guide v3.2. Backtest market-overlay rows will
  shift slightly on the next server run (they read `_buildMktValHistory`).
- 2026-12-04 QUARTERLY GDP FOR THE BUFFETT INDICATOR (agent branch, NOT deployed — no V bump/changelog; guide version line not
  bumped — coordinator). Owner: switch the Buffett denominator to quarterly Saudi GDP (trailing 4 quarters), automatically.
  DATA JOB (`scripts/fetch_market_data.mjs`, after `fetchGDP`): `fetchGDPQuarterly(get, wbAnnual)` — IMF SDMX 2.1
  `https://api.imf.org/external/sdmx/2.1/data/QNEA/SAU..?startPeriod=2010` (Accept: application/json; verified from a GitHub runner
  2026-12-04; GASTAT / Saudi open data NOT reachable; WB GEM is annual only), `parseImfQnea` decodes SDMX-JSON 1.0 or 2.0 BY DIMENSION
  IDS (series SAU.B1GQ.V.NSA.XDC.Q = nominal, current prices, NOT seasonally adjusted, SAR; observation strings → numbers; UNIT_MULT
  applied only if raw is implausible and scaled fits), `validateGdpQ` (≥ 8 quarters, each SAR 0.1–10 tn, gaps reported/kept, every
  complete calendar year vs World Bank within −20 %/+25 % — catches SAAR/USD), `mergeGdpQ(prev, fresh)` (union, same quarter → fresh =
  revision, fresh null → previous block unchanged). `fetchGDPForecast` — IMF DataMapper `…/datamapper/api/v1/NGDP/SAU` (billions →
  SAR, years ≥ 2000, units check), `parseWeoNgdp`, `mergeGdpF`. ADDITIVE snapshot fields `gdpQ:{src:'IMF QNEA (GASTAT)', series,
  fetched, q:{'YYYY-Qn':SAR}}`, `gdpF:{src:'IMF WEO', fetched, y:{year:SAR}}`; `gdp` (World Bank) unchanged. Never fatal; written via
  `writeDataJSON` (encryption path unchanged). Log: "GDP quarterly: 65 quarters 2010-Q1 → 2026-Q1 (latest 1.274 tn SAR; last 4 quarters
  2025-Q2…2026-Q1 = 4.851 tn) · N new, M revised" (+ "YYYY four quarters = 99.7% of the World Bank year"), "GDP forecast (IMF WEO): 32
  years 2000–2031, 2026 = … tn SAR"; on failure "… — fetch failed, previous quarters carried forward".
  PAGE: state `_GDP` {seed (frozen copy of SAUDI_GDP_BY_YEAR), seedFcstFrom 2026, wb, weo, qMap, q[{key,i,endMs,availMs,v}], meta[year]
  {kind,src}}; `_GDPQ_LAG_MS` 100 d (a quarter counts from quarter end + 100 d: GASTAT flash ~40 d, full accounts ~90 d, IMF copy later),
  `_GDPQ_STALE_MS` 400 d (latest known quarter older → feed stopped → annual). `gdpForBuffett(tMs, opts)` → {value, basis 'ttm4q'|
  'annual'|'forecast', label "4 quarters to Q1 2026", src, q0, q1 | why}: `_gdpQAt` (latest 4 CONSECUTIVE quarters with availMs ≤ t)
  else `_gdpAnnualAt` (mid-year interpolation as before on the effective table, rebuilt by `_gdpRebuildAnnual`: World Bank > IMF WEO >
  seed; 'forecast' when a forecast year carries weight); opts.quarterly === false forces annual. `gdpAt` = annual path (kept).
  `applyGdpFromSnapshot(gdp, gdpQ, gdpF)` merges all three, returns #changed years+quarters (old 1-arg calls unchanged); loadRepoSnapshot
  then resets `_mktValHistCache` and re-renders an open market panel. `SAUDI_GDP_INFO`/`SAUDI_GDP_SAR` = gdpForBuffett(now), refreshed in
  `_marketConditions`. `_buildMktValHistory`: buffett = capExA ÷ gdpForBuffett(A.t).value, rows gain `gdp`, `gdpBasis` (point-in-time;
  revised figures). UI: tile tooltip `_gdpInfoTxt` ("GDP: last 4 quarters to Q1 2026, SAR 4.85 tn — IMF Quarterly National Accounts
  (source: GASTAT); a quarter counts from 100 days after it ends"), tile sub-label "⚠ annual GDP" / "⚠ GDP forecast" only on fallback,
  `_MKT_IND_DESC.buffett` getter, `_gdpHistTxt` in `_mktHistNote('buffett')` (basis, lag, last point's quarters, # fallback days),
  breakdown: GDP line = row.gdp (steps per quarter), title/legend with the quarters + source + "Data: IMF, World Bank (CC BY 4.0)".
  BEFORE/AFTER (cap ex-Aramco 2.840 tn, snapshot 2026-12-04): GDP 5.208 tn (typed-in 2026 IMF forecast, clamped) → 4.851 tn (2025-Q2…
  2026-Q1, all four = real probe values); Buffett ex-Aramco 54.5 % → 58.6 % (tile 55 → 59 %), incl. Aramco 180 → 193 %, percentile
  2nd → 3rd. History: early 2022 reads higher than before (e.g. 2022-01-04 67 % → ~85 % with the fixture) because the 2021–22 GDP boom
  was not yet published (the old interpolation used future annual GDP = look-ahead). Until the first market-data run writes gdpQ the
  page shows exactly the old values (verified 0.5453737… identical) with "⚠ GDP forecast" on the tile.
  Tests: tests/gdp.test.mjs 84 (fixtures tests/fixtures/imf_qnea_sau.json — SDMX-JSON shape, 2025-Q1…2026-Q1 real probe values, older
  quarters a SYNTHETIC split of the World Bank years, decoy USD/SA/constant/consumption series; imf_weo_ngdp_sau.json illustrative):
  id-based decoding (reordered values/series/periods, "2025Q1" period ids, 2.0 wrapper, missing series → null, UNIT_MULT), validation, merge/carry, WEO,
  fetchers with injected getter, TTM, 100-day lag for every quarter, fallback order, gap/stale, revisions; mutation-checked (8/8 killed).
  market_valuation +6 (history: each day's GDP ≡ brute-force last-4-public-quarters, steps only on 100-day marks, note text). run_tests
  GDP extraction updated (398 unchanged). Signals builder (new code + snapshot with fixture gdpQ/gdpF vs baseline): 247/247 stocks,
  weights, counts, market dial, assets, paper record identical. Smoke 390 px (scratchpad gdpq/smoke.mjs): full / gap / no-gdpQ
  snapshots — 0 page errors, no horizontal overflow, tile + history + breakdown OK. Offline data-job run with mocked fetch (scratchpad
  gdpq/e2e.sh): first run 65 new; revision run "1 new, 1 revised" written; encrypted write + carry-forward from an encrypted previous
  snapshot OK. DEPLOY: the push of scripts/fetch_market_data.mjs triggers a market-data run — check its log for the two "GDP quarterly"
  lines (≥ 8 quarters, "four quarters = ~100% of the World Bank year") and "GDP forecast (IMF WEO)"; a rejection/failure only logs a
  warning (tile keeps "⚠ GDP forecast" until it works). OPEN: real IMF reply shape only probed, not fixture-identical (decoder is
  id-based + tolerant); revisions vintage not tracked (latest figures for past quarters).
- 2026-12-04 (v20261204h, DEPLOYED): QUARTERLY GDP merged (agent entry above). Source probe (temporary workflow, removed): IMF SDMX QNEA
  SAU.B1GQ.V.NSA.XDC.Q and IMF DataMapper NGDP/SAU answer from GitHub runners; World Bank GEM "quarterly" = annual only; GASTAT / Saudi
  open-data / SAMA / FRED not usable. Guide v3.3. VERIFY: the market-data run triggered by this push logs "GDP quarterly: … quarters …"
  and the snapshot gets `gdpQ`/`gdpF`.
  VERIFIED (market-data run after v20261204h): gdpQ 65 quarters 2010-Q1 → 2026-Q1, last 4 = 4.851 tn SAR ("2025 four quarters = 99.7%
  of the World Bank year"). gdpF FAILED ("IMF WEO reply had no usable NGDP/SAU series" — the DataMapper has no NGDP for SAU) → fixed:
  fallback to NGDPD (US$ bn) × 3.75 peg (`GDPF_URL_USD`, `parseWeoNgdp(j, key, toSar)`; gdp tests 85). Server-only change (no V bump).
  VERIFIED (market-data run 2026-12-04 16:06 UTC): gdpF IMF WEO via NGDPD × 3.75 — 2024 4.70 / 2025 4.78 / 2026 5.04 / 2027 5.35 tn SAR …
  2031; gdpQ unchanged (last 2026-Q1). All workflows green, no failure issues, no open issues (end of 2026-12-04 session).
  OPEN owner decisions: data encryption activation; native Android app; monthly
  check-up / 6–12-month re-test reminder (offered, not chosen).
- 2026-12-05 (v20261205a, DEPLOYED): owner screenshot (CAGR chart: rotated, overlapping labels; "make the figures more dynamic").
  Portfolio charts only, DISPLAY ONLY (no number computed differently): `_pv3CagrChartConfig` horizontal bars (indexAxis 'y', one row
  per holding, box height `_pv3BarsHeight(n)`, value printed by the inline plugin `_pv3BarLabels` — never drawn on the other side of 0,
  inside the bar in a contrasting colour when the edge is too close; held < 1 yr = faded bar + 2nd label line "held N mo" via
  `_pv3HeldYears`; tap → `_portV3AssetDetail`), donuts `_pv3DonutConfig` + HTML list `_pv3LegendHTML` (`#pv3-alloc-leg`/`#pv3-sector-leg`,
  `data-leg`, tap `_pv3LegTap` highlights slice + tooltip, largest first), range chips `_pv3RangeChipsHTML`/`_pv3SetRange` (`#pv3-range`,
  localStorage `tasi_pv3_range` 1y/3y/5y/all, per device; `_pv3SliceCfg` crops labels + every dataset incl. `_po` AFTER the config is
  built on the full history → benchmark units / drawdown peak unchanged), dividend-year bar values. ⛶ view rewritten: the modal has a
  definite height (88dvh) — its `.mbody{flex:1 1 0}` used to ignore the inline 68vh and collapse to ~220 px on phones; chart kept in
  `_portV3Charts._exp`. CSS `.pv3-xbtn/.pv3-donut/.pv3-leg/.pv3-rng/.pv3-cnote`. Smoke (made-up portfolio, scratchpad charts/shots.cjs)
  390 + 1280 px: 0 page errors, no horizontal overflow, 1Y → 13 points, legend tap, bar tap opens the holding. Guide v3.4 (Charts).
- 2026-12-06 (v20261206h, DEPLOYED): B6/B7 merged — see FULL REVIEW #2 B6/B7 entries (earnings-consistency Buffett rule scored, 📘 Book
  checklist info-only, bank changes rejected, sector-cap lab rows). Guide v3.5.
- 2026-12-06 (v20261206i, DEPLOYED): owner: "CAGR + dividends button — dividend stocks look weak". `_pv3CagrBase` (shared by both),
  `_portV3AssetCAGR` (unchanged numbers), `_pv3DivPool(asset)` (avg-cost pool: each dividend's CASH part joins, DRIP reinvested amounts kept
  as `drip` = taken off the cost, a sell removes its fraction of both, full sale empties; same-day dividends before trades; uses the new
  `reinvOf` return of `_portV3CashflowsAndStats` = same DRIP matching), `_portV3AssetCAGRDiv` = price/avg × (mv + div)/mv × cost/(cost − drip),
  same years/≥3-month rule → no dividends ⇒ identical to price CAGR. Rows `cagrDiv`; chart toggle `_pv3CagrModeHTML` (`.pv3-rng[data-k=cagr]`;
  range chips now `data-k=range` and `_pv3SetRange` only touches those), localStorage `tasi_pv3_cagr_div` (device), `_pv3CagrRows` /
  `_pv3CagrNote` / `_pv3SetCagrDiv`, tooltip shows the other basis + dividends received, expand view keeps the mode; scale reserves 35% of the
  range past each end (negative labels ran into the names). Holding page stat "CAGR + Dividends"; CSV export column CAGR+Div% (appended).
  Ledger tests +9 (140). Guide v3.6. OWNER Q "new Main Market IPOs added automatically?" → NO: the universe = the hard-coded `STOCKS` list in
  TASI_Dashboard.html (247; the data job's `extractTickers()` greps \d{4}.SR from the page) — a new listing must be added by hand (offered:
  automatic discovery job; needs a listing source reachable from GitHub runners — sandbox can reach none).
- 2026-12-06 (v20261206j, DEPLOYED): owner (screenshot of a fund's yearly returns): "I want the yearly
  total return; reinvested or not doesn't matter" → chose: chart second view = TOTAL (money-weighted) and Price CAGR on the SAME method.
  REPLACED v20261206i's `_pv3CagrBase` / `_pv3DivPool` / `_portV3AssetCAGRDiv` (since-first-buy formula understated positions built later).
  Now `_portV3AssetCAGR(asset, mv?)` = `_portV3AssetPriceXIRR` = XIRR of `_portV3CashflowsAndStats` cfs WITHOUT dividend flows (cfs carry
  `div: true`) + `dripBuys` (every reinvest as a −amt buy); `_portV3AssetXIRR` unchanged (= Total CAGR); `_pv3AssetMV(a)` = rows' mv rule.
  No dividends ⇒ Price ≡ Total exactly; fees in both. Rows `cagr` (price) / `cagrTot`; chart default TOTAL (localStorage `tasi_pv3_cagr_mode`
  'total'|'price'; old `tasi_pv3_cagr_div` ignored), buttons "Total return | Price only"; holding page Price CAGR + Total CAGR (no "CAGR +
  Dividends"); CSV CAGR% (price, new method) + TotalCAGR%. Single-lot holdings without dividends read as before. Ledger tests 139. Guide v3.7.
- 2026-12-06 (v20261206k, DEPLOYED): AUTOMATIC STOCK DISCOVERY (owner: "check current stocks + automatic discovery"). Probed from a runner
  (temporary workflow, removed): TradingView scanner market `ksa` (POST …/ksa/scan; `saudi` = 404) = 407 Tadawul listings with type/subtype
  (388 stock/common incl. REITs, 16 ETF, 3 closed-end) + sector/industry; StockAnalysis /list/saudi-stock-exchange/ = 383 stocks (no REITs,
  SvelteKit `stockData:[{no,s:"tadawul/dddd",n,marketCap,subtype,…}]`); Yahoo screener 429 from runners. CHECK RESULT: page had 247; missing
  45 Main + 99 Nomu; 8270 on neither list (delisted); 17 page entries had the WRONG company name (several wrong sector — 9653 KDL scored as
  Banking, 4326 Dar Al Majed as a REIT with REIT seed fundamentals, 4011 Lazurde as "Dur Hospitality", 4031 SGS as "Saudi Chemical", 4051
  Baazeem as "Batic", 6020 GACO as "Al Dawaa", 6090 Jazan Dev as "Saudi Marketing", 8180 Al Sagr as "Alinma Tokio Marine", 9622/9626/9627,
  7204 2P, 2240 ABI, 1213 Naseej; 9612/9647 sectors) → FIXED in the page list. Effects: Main top 25 unchanged; 4326 37→47, 9653 32→45 (Sell→Hold);
  ~50 Combined ±1–2 via sector medians. `scripts/lib/universe.mjs` (pure; rules + file schema in its header): `parseTradingView`,
  `parseStockAnalysisList`, `mapSector` (TV_INDUSTRY table built from the 244 shared stocks, TV_SECTOR fallback; REIT only by name; car-rental
  leasing → Transportation; unknown Finance → Consumer, never a bank), `discover` (add = TV stock AND on StockAnalysis (REIT by name exempt),
  Main only unless `UNIVERSE_NOMU=1`, never remove — `gone` date when on neither list, both sources must answer ≥ MIN_ROWS 200, > MAX_ADDS 160
  → none added; page-listed codes dropped from the file), `formatUniverse` (one stock per line), `universeTickers`/`universeSectors`.
  fetch_market_data `updateUniverse` (every run, never fatal, writes only on content change incl. `checked` date) → tickers = page ∪ universe;
  market-data.yml adds data/universe.json to the commit (+ push path universe.mjs); fetch_statements extractTickers/extractSectors include it.
  Page: `_universeReady()` (fetch once, awaited by loadRepoSnapshot + loadRepoStatements) → `_applyUniverse` (rows via the new `_initStockRow`
  = init's builder; overrides only rows from the OLD in-browser discovery / custom 'auto'), `_universeStatusHTML` in Settings → Data status;
  `autoDiscoverSaudiStocks` skipped when the server list loaded; sw.js precaches data/universe.json. `_fetchTVQuotes` URL saudi → ksa (live
  TradingView prices were silently 404). data/universe.json committed with the deploy (45 stocks, checked 2026-12-06) so the statements job
  triggered by the push covers them at once. Tests: tests/universe.test.mjs 47 (real fixtures tests/fixtures/tv_ksa_scan.json +
  sa_tadawul_list.html); data_crypto source check narrowed to snapshot writes. Signals builder with the list: 292 stocks, 45 unranked until
  statements, all 246 Combined reproduced. Guide v3.8 §17 #stock-list. Known: opening a discovered stock before its statements arrive scores
  it from neutral defaults for that session (pre-existing MORE_TICKERS behaviour).
  VERIFIED (runs after the deploy): market data "Stock list: TradingView 388 stocks · StockAnalysis 383 stocks · 45 discovered in total · 0 new
  this run · 99 Nomu listings not added", Tickers 292, quotes/closes 291 (8270 delisted); statements run 292 tickers; signals 11:35 UTC: 292
  stocks, 291 scored + ranked, Main 272 — all 45 discovered scored; in the Main top 25: 4165 Al Majed for Oud #10 (75, Strong Buy), 1321 East
  Pipes #13, 1324 Al Rashed #14. Tests CI failed once on a timing flake in the new CAGR equality tests (P and T read Date.now() ms apart) →
  compared with a 1e-9 tolerance (test-only change, no V bump).
- 2026-12-06 (v20261206l, DEPLOYED): owner: "check why the backtest dropped with the 45 + optimise the weights if needed" (agent study,
  scratch scratchpad/wopt/: lib.cjs, attrib_fix.cjs, methods.cjs, wsearch.cjs, wanalyze.cjs, ws_*_fix.json). FINDINGS: the gap (card Main
  13.2 → 10.9, t −1.4; card 12.9 → 10.6; Top-10 9.6 → 5.8, t −2.1) comes from OWNING some of the 45 (excluding them from buys only →
  13.3%), mostly REAL falls vs their sectors: 4165 Al Majed (held 2026-03→09, −3.4 pts), 3092 Riyadh Cement (2025-04→10, −3.3), 4180 Fitaihi
  (2022, FY2021 one-off gain → P/E 7.4, −2.6), 1321 East Pipes (−0.8), 1324 Al Rashed (Top-10 only, young IPO). DATA BUG FIXED (agent commit
  2ad44e0): providers split HALF-YEAR figures into two identical quarters (60 pairs / 20 stocks, e.g. 2288 2023-03-31 = 2023-06-30) → the
  first quarter of a pair now counts from its pair's publication (`_btFilterStmts` `splitPub`; detection = consecutive quarters 80–100 d
  apart, equal revenue AND net income ±1.5 SAR, second in a half-year month, prior quarter different; idempotent; live figures/scores
  unchanged — signals 292/292 identical). backtest.test 419 → 443. Backtest regenerated: top10 5.8 (15.2/−2.3) DD 23.4 · hold65 8.6 (18.8/
  −0.1) · hold65t200 10.6 (21.4/1.5) DD 20.6 · hold65t200Main 10.9 (19.9/3.1) DD 20.6; all self-checks 0 diff (look-ahead 317,570 values).
  OPEN (owner decisions / follow-ups): (1) price cleaner zeroes one-day moves > 11.5% as corporate actions — wrong for Nomu-era / IPO-day
  trading (±30% limits): 74 such moves on 25 of the 45 (65 on 51 originals); keeping them as returns for the 12 heaviest → card Main 12.1%,
  card 12.7% (originals unchanged) → needs each stock's Main-Market transfer / listing date (not in any data we fetch). (2) the 45 have prices
  only from 2021-12-06 (originals from 2021-06-17) → one-time Yahoo period1/period2 backfill in the data job (like gold) would give them
  momentum in 2022-H2. (3) one-off profit guard (NI > revenue → no cheap-P/E/ROE/margin credit) narrowly missed the rule (3m IC H2 −0.0005).
  METHOD TESTS (missing momentum → 50 / not ranked / not bought; missing FV → 50; FCF normalisation): none passes the both-halves rule.
  WEIGHTS: 13,628 sets (family 380, coarse 6-key 3,003, full tech-0 step-5 10,625) — 0 pass the pre-set rule (beat both card rules in both
  halves + no Combined IC fall in either half + DD ≤ +2); the default sits on the IC frontier; its 20 neighbours give card Main 9.3–14.2%
  (median 11.3) = noise. Hindsight best (not adopted): 20/0/0/30/15/35 card Main 17.5% (29.7/7.2) t 2.5; 35/0/25/10/0/30 19.3% t 2.1.
  DEFAULT 25/0/10/25/15/25 KEPT. Note: paper.json `expect` stays frozen at the 2026-12-03 backtest (15–16%); today's full-list backtest says ~11%.
- 2026-12-06 (v20261206m, DEPLOYED): owner: "leave the Nomu/IPO price question; what else needs fixing; what must be fetched — statements
  only weekly". Owner chose: statements WEEKLY (Sunday, `statements-data.yml` cron '0 3 * * 0'; run by hand for a fresh pull; data-check
  page cap 30 → 60/run; SA history backfill was already complete 292/292). Market job: divPay calendarEvents OFF (0 dates ever for .SR;
  `DIVPAY_CE=1` re-enables), GDP (WB + IMF Q + WEO) at most once / 20 h (`GDP_REFRESH=1` forces), stock-list discovery once a day
  (universe `checked` = today → skip; `UNIVERSE_DISCOVER=1` forces). LIVE RECORD: `_paperLatestExp` / `_paperWeightsKey` — the Live tab shows
  the frozen start expectation AND the latest backtest (hold65t200Main, same weights only); expectation text now "closer to the 2nd-half
  result" (no fixed 3–8% claim). SEC / BANK COMMON EQUITY (live only): `_commonDeductionTTM(raw)` (Σ NI − EPS × period-end shares, all 4
  consecutive quarters > 2 %), `_quoteCommonEq(d)` (Banking or 5110, not `d._bt`, quote pair `d._qBook` {pb, mc} kept at snapshot apply;
  common = mc ÷ pb, 25–97 % of total equity, non-common within a factor 1.5 of deduction ÷ `_AT1_RATE` 0.06) → `_syncStmtMetrics` P/B
  + ROE (min(ttmNIc, ttmNI − ded) ÷ common), buildDCF non-common equity + P/B-fair-value book value; `DCF_VER` 5. Checked on 270 non-banks:
  mc/pb ≈ statement equity (median 1.000, p10 .996, p90 1.023). Applies to SEC (90 of 264 bn), 1120 1180 1150 1050 1060 1030 1020; NOT
  1010 / 1080 / 1140 (readings disagree: 22.7 vs 8.0, 12.4 vs 7.8, 5.6 vs 3.4 bn). Effect: SEC FV 49.87 → 25.08 (upside +216 → +59 %), Combined
  80 → 77, Main rank 4 → 8; 1030 77 (FV up — ROE on common equity), 1020 62; 3 Combined changed, Main top 25 unchanged; backtest untouched.
  Tests: common_equity 14 (vm, real functions); backtest.test sandbox gets `_AT1_RATE`, `_commonDeductionTTM`, `_quoteCommonEq`. Guide v4.0
  (weekly statements wording, SEC/bank equity paragraph). Owner decisions kept: no Nomu-transfer dates, no price backfill for the 45.
  FOLLOW-UP (server-only, no V bump): the deploy run logged "248 in the dashboard's list + 44 discovered" — the B6 agent's `_btFilterStmts`
  comment names "2288.SR", and `extractTickers()` greps EVERY code in the page → the discovery would have treated 2288 as page-listed and
  dropped it from data/universe.json at the next daily check (stock gone from the dashboard). Fix: `updateUniverse(definedTickers())` —
  the discovery's "already listed" set = the page's `{t:"dddd.SR"` definitions only (fetching still uses extractTickers ∪ universe).
  universe test +1 (48). VERIFIED after the deploy: market data log "GDP: fetched 4.3 h ago — carried forward", "dividend pay dates: …
  calendarEvents off", "Stock list: already checked today"; statements run OK; Tests green.
- 2026-12-06 (v20261206n, DEPLOYED): owner: video Buffett rules + 6050 spike + git history rewrite. (1) Buffett: see B7 "OWNER VIDEO" entry
  (dep adopted, liab/sga info-only, sga field fetched from now on). (2) PRICE CLEANER `_btCleanCloses` bad-tick rule: a jump beyond
  `imp = max(2 × lim, ln 1.31)` per session (impossible for ANY Tadawul stock incl. Nomu/IPO days) counts as a bad tick when the price comes
  back within ONE day's limit (`lim`) inside 10 sessions; else the old 5 % rule. Fixes 6050.SR 2026-09-20 (65.05 → 20.24 → 61.30) and 7040.SR
  2022-01-23..27 (24.6 → 10.33 ×2 → 22.82); nothing else. A first version (2 × lim only) also flattened 2288.SR's real Nomu-era +29 % day
  (2024-01-03) → card Main 10.8 → 13.3 % from that one stock — rejected (owner: leave Nomu/IPO-era moves as they are). Backtest with the final
  rule ≡ before (card 10.6 / Main 10.8, IC +0.0001). display_series tests 55.
- 2026-12-06 (v20261206p, DEPLOYED): owner (Buffett-tab screenshots): "put depreciation in the boxes above + make everything consistent
  + in the guide". buildBuffett rewritten: 12 boxes (`critMeta` + `m` = words of the matching buffSteps label; the old substring matcher
  missed "Leverage (D/E + capacity)" → Bahri's debt box showed "Value: —"), state per box pass/fail/part/na (book rules from `_buffettBook`
  tone: cons neutral = "partly"; else crit true/false/null), colours green/red/amber/grey + legend, "Criteria passed" = met ÷ ASSESSABLE
  (+ "k of 12 not assessable"), labels with the stock's real thresholds (`_ROE_THRESH_BF` hoisted global, `_DE_TOLERANCE`; "(sector)").
  scoreBuffett crit flags (DISPLAY ONLY — score/hasMoat unchanged, parity 292/292 buffett/combined/rank/moat): `crit.lowDepreciation`
  (book dep pass), bank D/E N/A and current-ratio N/A → null (was false = red), belowBook null when no P/B (neg. equity stays false),
  revenue/earnings growth = > 3 % (= the +2 band; label was > 5 %) and null when missing. Probe: every box state ≡ its step points on all
  291 scored stocks. TIPS.buffett_score lists the 12 criteria. Guide v4.2 §5: table rewritten = the 12 boxes in order with exact point bands,
  colours, "criteria passed", moat rule. run_tests 484 (+6 criterion-flag tests); test sandboxes load `_ROE_THRESH_BF`.
- 2026-12-06 (v20261206q, DEPLOYED): owner: "tables fonts consistent" (holding-page screenshot) + "a figure in Performance with total return per
  asset in % and money, overall not per year". (1) CSS `.pv3-tbl` / `.pv3-tsub` (mono, 9 px cells / 8 px uppercase headers; phone 10 / 9 px;
  dates + notes left, numbers right, headers aligned with their column; dividend note wraps, `th.note`/`td.note` 12 px gap) on the holding
  page's history, dividends, open + realized tax-lot tables (inline 7.5/8/8.5/9 px styles removed). (2) `_pv3TrAll/_pv3TrRows/_pv3TrChartConfig/
  _pv3TrModeHTML/_pv3TrNote/_pv3SetTrMode` — card "💰 Total Return by Asset (since first buy)" after the CAGR card (canvas `pv3-tr`, chart key
  'tr', expand type 'tr'): per asset `totalReturn` = pnl + divs + realized − fees (= holding page Total Return), % ÷ `_pv3TotalBought` (fallback
  cost); fully sold positions from the new `_portV3ComputeRows().closedRows` (rows with mv 0 and cost 0 that had dividends / sales / fees —
  their amounts were ALREADY in the totals) as faded "sold" bars → Σ bars ≡ Overview Total Return card (smoke: 13,998.8 = 13,998.8). View SAR
  (default) | % — localStorage `tasi_pv3_tr_mode` (device). `_pv3BarLabels` accepts [line1, line2] (stacked). Printable snapshot Total Return
  now − fees and % on the money put in (= card). Smoke (scratchpad charts/tr_smoke.cjs, made-up portfolio): 390 + 1280 px, 0 errors, no overflow,
  tables th/td aligned, bar tap opens the holding. Guide v4.3 (Charts list + Performance tab row).
- 2026-12-06 (v20261206r, DEPLOYED): owner (holding-page screenshot): "revisit ALL tables — consistent, clean; text close to the border; the
  last table scrolls a little to the right". ROOT CAUSES: the screener's phone card rules `td{padding:7px 2px!important}` / `th{…8px}` were
  GLOBAL → every table on a phone had 2-px side padding (now `#scr-tbl td/th`); the global `th` (uppercase, pointer) leaked into all tables.
  ONE design "DATA TABLES" (CSS block next to `.pv3-cnote`): vars `--t-fs/--t-hfs/--t-sfs/--t-py/--t-px/--t-edge` (desktop 10/9/8.5 px, 5/6 px
  padding, 10-px first/last cell; phone 10.5/9.5/9 px, 5 px, 9-px edges) for `.ft` (statements, holdings, closed, DCF), `.bt-t` (backtest), `.pv3-tbl`
  (holding page) and the new `.dt` (8 one-off tables: CSV preview, zakat, radar signals, validate tickers, dividend calendar, target allocation,
  earnings estimates, statement-vs-overview; `.dt` cells default LEFT — their number cells set right alignment themselves). Headers normal case,
  WRAP (no longer widen a table); helpers `.l` `.r` `.sub` (2nd line) `.ph` (phone-only) `.dk` (hidden on phones), backtest keeps `.bt-hide-m`.
  Phone inline-size overrides (`#portfolio-modal [style*=font-size:9px]` …) now skip th/td. Removed old `.ft`/`.bt-t` phone overrides and the
  `#bt-modal/#portfolio-modal table td{10px!important}` rule. Holdings (`.pv3-hold`): phone = Asset (+type) | Units (+@avg) | Value (+price) | P&L
  (+%) | CAGR; Closed = Asset (+dates) | Invested | Total Return (+%) | Ann. Holding page: Cost hidden on phones; tax lots `_pv3UnitsTxt` (17, 1.5) /
  `_pv3PxTxt` (2–4 decimals), realized lots Cost/u + Sale/u columns (closing month under the opening one on phones), "(SAR)" in headers instead of
  every cell. Backtest phones: lab Held/Cash, weights Technical/In-sample, RSI "In", time-machine P/E hidden; names narrower. AUDIT (scratchpad
  tbl/audit.cjs, made-up portfolio, every view): 360 px → every table fits except the statements (quarterly/annual time series with a sticky label
  column — sideways by design; desktop quarterly 12–18 px); all th 9.5 / td 10.5 px; edge 9 px. Guide v4.4.
- 2026-12-06 (v20261206s, DEPLOYED): owner: "a lot of text — make extra-info text small, tap to expand; check ALL texts". Mechanism: CSS `.xn`
  (one line, `-webkit-line-clamp:1`, ⓘ via ::before, 9 px / phone 10 px) and `.xn2` (two-line preview for long findings/warnings); `.xo` =
  open; `.xn:empty` hidden; ONE capture-phase document click handler (end-of-body script, before the changelog splitter) toggles `.xo` and
  stops propagation (tapping a note never also opens the row/stock under it; a, button, input, select, label, summary inside keep their
  action). INVENTORY (scratchpad xn/inv.cjs: every view, leaf text blocks ≥ 110 chars): 126 unique small-print explanations; ~40 now `.xn` /
  `.xn2`. RULE: actions / results / warnings stay plain (Strategy keep/sell/buy rows, "⚖ Market risk dial weak → fill new slots in stages",
  🎯 best buy-timing line, 💵 Next SAR target, bt verdicts, lab answer lists, gold/BTC findings); their "why / how / source" moves into a `.xn`.
  Applied: portfolio (chart notes `.pv3-cnote xn`, Overview CAGR/TWR note, Performance benchmark note, Closed-positions footnote, Tools
  descriptions `.xn2`, Strategy card rule paragraph / dial readings / row notes (spike, thin trading) / evidence `.xn2` / honest note / settings
  note / rank note, Radar headline split into visible action + `.xn` why (upside basis, spike, wait, dial, watch, next-SAR reason), radar
  legend; radar reason "(same words everywhere …)" removed; sell label "(still a Buy at N, but the rule keeps only the top 25)"), stock page
  (Combined formula + band legend wrapped in `.xn` — 📋 buy rule stays visible; `.spike-note xn`; `.dc-note … xn`; Piotroski footnote;
  dividend source; statements "How to read" / source / annual notes; breakdown `.formula-box xn2`; fair-value method note; reverse-DCF/implied
  ROE `_card` verdict `.xn2` + note `.xn`; DCF warning boxes `.xn2`; insider text `.xn2`; Buffett checklist intro), screener `.fnote xn`,
  market panel (`#mpe-ind-desc`, `#mkt-hist-caveat`, `#mpe-hist-note`), Settings `.sp-desc xn` (Drive setup, weights, advanced ×4; custom-ticker
  text updated to the server discovery), backtest (`.bt-small xn` captions ×26 — NOT the time-machine name line or table titles; `.bt-note
  xn/xn2` ×17; caveat list items `li.xn`; gold/BTC "Read with care" + "How close to TradingView" lists → `<details>`). Smoke 390 px: 30 `.xn` +
  10 `.xn2` on the portfolio, tap opens 15 → 91 px and closes, no stock modal opened, 0 page errors, no overflow. Guide v4.5 (§1 ⓘ callout).
- 2026-12-07 (v20261207a, DEPLOYED): owner (quarterly cash-flow screenshots): "some period headers are two lines, some one — 1 line
  where possible" + "font size here is too big". Shared DATA TABLES th → `white-space:nowrap` (a table whose headers must wrap gets class
  `.thw` — only the portfolio holdings table, whose headers are 2-line by design); phone table sizes 10.5/9.5/9 → 9.5/8.5/8.5 px (all data
  tables, still one design); statement tables `class="ft st"` (makeTable): `--t-px` 5 px desktop / 4 px phone, phone row-name column
  min-width calc(14ch + edge + px) → names ≤ 14 chars on one line; "vs average stock" → "vs avg stock" (bt score-band table fit 360 px).
  BUG FIXED: global `table{table-layout:fixed}` (screener rule, line ~97) applied to data tables on desktop → the quarterly statements
  squeezed 21 columns into the modal (36 px each; before v20261206r cut off with "…", after r the numbers OVERLAPPED) — data tables now
  `table-layout:auto` (desktop quarterly scrolls sideways with the pinned name column; annual fits). Audit (scratchpad tbl/audit3.cjs
  reports wrapped headers; stprobe.cjs = one stock tab + widths): 360/390/1280 px — only the statements scroll (quarterly always; annual
  16–23 px at 360, 0 at 390), no other table overflows, 0 page errors. Guide v4.6 (phone reading note under the QoQ paragraph).
- 2026-12-07 TECHNICAL-TOOL STUDY (owner: "test things other than momentum … convince me with numbers"; read-only, nothing changed).
  `scripts/lab/tech_tools.js` (+ `tech_tools_robust.js`) = method_lab variants: 24 point-in-time price tools from `_oppSeries` (12-1 / 12 /
  6-1 / 3-month momentum, 1-month reversal, momentum ÷ volatility, up-day share, smoothness, 52-week-high / -low proximity, price vs 50- /
  200-day average, 50/200 spread, 200-day slope, MA count, MACD + histogram, RSI14 both directions, Bollinger %B both directions, low vol,
  low downside vol, low max daily return) + the dashboard's Technical score + 7 blends, each IN MOMENTUM'S SLOT (25 %, same percentile
  scaling among the date's ranked stocks; reproduced 12-1 ≡ engine exactly). PRE-REGISTERED rule (written before the run): Combined IC 3m
  and 12m not lower in either half, card Main + card All CAGR not lower in either half, Main DD ≤ +2 pts. RESULT: 0 of 31 pass. Near-misses
  (✓ on 4 of 5, all fail card Main H2): price vs 200-day average 14.6 % (30.7/1.5) vs momentum 12.5 % (20.9/5.2); 200-day slope 12.8
  (27.4/0.9); momentum + 200-day 12.9 (25.7/2.2); momentum + 52-week-high blend 13.6 (20.1/8.0) DD 19.3 (fails H1 by 0.8). Paired monthly
  differences vs momentum: |t| ≤ 1.8 for every near-miss on card Main / card All / Top-10 (none significant); momentum itself moves 9.5–12.5 %
  with its slot weight 15/25/35 → 2-pt gaps are noise. Families: TREND tools (12-1, 6-1, 3m, 200-day, 52w-high, slope, 50/200) all work
  (standalone best fifth +10…+17 pts over 12 m in H1, +1…+6 in H2; IC3 t 2.7–3.8); OSCILLATORS / contrarian (RSI either way, Bollinger,
  MACD hist, 1-m reversal, near 52w low) ≈ 0 or negative; the old Technical score IC3 .033/.012 (card 7.5 %); low volatility flips sign
  between halves (12 m −11.7 / +9.5 pts). No momentum at all: card Main 4.6 % (5.2/4.1). VERDICT: keep 12-1 momentum; OFFERED: permanent
  lab rows for "200-day trend in momentum's slot" and "momentum + 52-week-high" so the weekly backtest keeps scoring them.
- 2026-12-07 FAIR-VALUE REVIEW (owner: "review the fair value calculations for any improvements"; read-only, NOTHING changed).
  `scripts/lab/fv_review.js` (method_lab variant): re-installs buildDCF with a capture block before `if (noHtml) return ''` (every method's
  value + alternative DCF/EV on the same WACC / net debt / shares; reproduction of the engine's FV component exact, 14,415 stock-months 0 diff)
  and slots 25 alternatives into the Fair-value component. PRE-REGISTERED rule (same 5 points as the tech study). RESULT: none passes.
  Base FV IC 3m .054/.074, 12m .059/.156; card Main 12.5 (20.9/5.2), card All 11.5 (24.3/0.8). Near-misses: EV/EBITDA on TTM EBITDA (evTTM)
  card Main 13.6 (22.9/5.6), All 11.8, IC better except 12m H2 .15573 vs .15589 (fails by 0.0002); TTM FCF in the DCF (dcfTTM) IC better in
  both halves both horizons (3m .066/.086, 12m .061/.164) but card Main 10.8 (19.1/3.7). Rejected: geometric / median / clipped / equal-weight
  blends, no bank DCF, no P/E method, 3-yr avg FCF, Transport+Industrial FCF normalised, half growth, no growth, insurer justified P/B (3m
  .042/.096 — H1 worse: 2023 insurer rally rewarded cheap-to-book), zero-equity DCF/EV kept in the blend, REIT DDM .75. Paired monthly card
  differences of every near-miss |t| ≤ 1.2 (noise). Per method (diagnostic): DCF IC 3m .058/.082, P/E .034/.086, EV .024/.033, P/B .002/.045;
  DDM on REITs 3m .29/.31, 12m .30/.67 (≈17 REITs); bank/insurer FV IC 12m .086/−.117. KNOWN FLAWS LEFT (no evidence to change): insurers
  valued at a flat 1.5× book (loss-makers read +60…+155 %); bank/insurer FCF-DCF ("reference only", 5 % weight; 8150 6.1×, 1182 3.4×);
  equity-≤-0 DCF/EV dropped from the blend (20 stocks); EV/EBITDA uses the last annual EBITDA; 1111 Saudi Tadawul Group (exchange) and 4084
  Derayah (broker) carry sector "Banking" → bank P/E 11 / DDM / justified P/B (1111 FV −82 %) — the 5 finance lenders (1182 1183 4081 4082
  4083) are fine as banks. OFFERED: a non-bank sector for 1111/4084.
- 2026-12-07 (v20261207b, DEPLOYED): owner: "okay but will it be systematic?" (re: giving 1111/4084 a non-bank sector). ONE RULE in
  `scripts/lib/universe.mjs`: TradingView industry 'Investment Banks/Brokers' + 'Investment Managers' → NEW sector 'Financial Services'
  (was Banking); `SECTORS` 17; `SECTOR_RULES` (Banking = Major/Regional Banks; Financial Services = brokers/managers; Insurance = 4 core
  insurance industries) + `checkSectors({sectors, names, tv})` (also: a 'Banking' stock must be a bank or a lender — TV 'Finance/Rental/
  Leasing' or a finance name, `LENDER_RE`; TV files 1182 Amlak under REITs); `discover` now RE-MAPS every existing discovered entry with
  the current rule when TradingView answered (`report.resectored`, logged "⇄"); fetch_market_data `definedSectors()` + check of page ∪
  universe on every list update → "Sector check: N stocks — … all carry the rule's sector" or one warning per disagreement (the job cannot
  edit the page's list). Check on today's list: exactly 1111 + 4084 flagged → page 1111 s "Financial Services", data/universe.json 4084
  "Financial Services"; lenders 1182 1183 4081 4082 4083 stay Banking. 'Financial Services' uses the generic defaults in the valuation
  tables (P/E 15, beta 1.0, 'stable' blend, no EV/EBITDA multiple, no bank treatment); sector median needs ≥ 3 names → none. Effect: 4084
  Combined 49 → 61 (rank 173 → 78), 1111 27 → 30, ten banks −1 (bank median P/E no longer lifted by the exchange); Main top 25 same set
  (overall: 3020 in, 1180 out). Backtest (lab, old copy vs new): card Main 12.5 (20.9/5.3) → 13.2 (20.5/6.9), card All 11.5 → 12.2,
  Top-10 6.0 → 5.6, Combined IC ±0.0006 — a classification fix, kept regardless (pre-registered). universe tests 57 (+9). Guide v4.7
  (#sector-rule). The push triggers a market-data run → its log shows the sector-check line.
- 2026-12-09 (v20261209a, DEPLOYED): owner: (1) "notifications not working now … when I open the app it says a number of notifications
  happened" → the on-open check (notify:false, page) found alerts = the BACKGROUND check had not stored a snapshot since the last visit.
  Diagnosis: the background path works — CDP `ServiceWorker.dispatchPeriodicSyncEvent` on the real sw.js (scratchpad notif/bg.cjs, old
  signals.json from git as lastSnap) → check ran in 0.5 s, 3 alerts stored; so Android/Chrome is not firing Periodic Background Sync on
  the phone (opaque to the app: battery restriction, engagement, lost registration, blocked permission). FIXES: `_appOnReady` re-registers
  `periodicSync 'tasi-alerts'` on EVERY open when prefs.enabled + Notification 'granted' (self-heal); toast warns when alerts are on but
  notifications are blocked; on-open alert toast says "the phone has not run the background check since …" when stalled. app/alerts.mjs
  `runAlertCheck({…, source})`: source 'bg' → kv `lastBg` {t, n, shown, notifyError?, off?}; lastCheck carries `notifyError`; sw.js
  periodicsync passes source 'bg' and records failures in lastBg (was `.catch(() => {})`); sw.js CACHE tasi-app-v5. `_appBgStalled(lastBg,
  since)` (36 h; kv `bgWatchSince` = first open of this version, so no false warning right after the update). Settings → 📲 App & alerts:
  "Last background check by the phone: … n new, k notifications shown / ⚠ notification not shown: <error> / ⚠ failed: <error>", periodic-
  background-sync permission 'denied' note, amber `.xn2` checklist when stalled (Chrome battery Unrestricted, site Notifications +
  Background sync allowed, open from the icon). (2) "200-day average is not part of the chart" → stock chart overlay "200-day avg"
  (`chartShowSMA200`, default ON, CC.sma200 rose, solid 1.5 px) computed on the FULL display series before the range cut (1Y shows it from
  the first day; equals `_trend200` sma: 2320 60.227 both); TIPS.sma200; `_chartBtnStyles()` (split from redrawChart) also runs when the
  Chart tab opens → active overlay buttons coloured from the start. Guide v4.8 (#chart-200d, #alerts-troubleshoot). Tests unchanged (484 /
  139 / app_alerts 37). OFFER if Android still never runs it: server Web Push "check now" ping after each data update (VAPID secret +
  the phone's subscription as a repo secret; each push must show a notification).
- 2026-12-13 SUPPORT / RESISTANCE STUDY (owner: "include different technical tools like support and resistance and their effect on
  predicting the stocks"; read-only, NOTHING changed). `scripts/lab/sr_tools.js` (+ `sr_cloud_robust.js`): 13 point-in-time tools from
  CLOSES only (no intraday high/low or volume history): swing highs/lows = extreme close ±10 sessions within 250 (confirmed), nearSupport,
  headroom to resistance, reward/risk, overhead levels within 10 %, breakout20 (closed above the highest older swing high in the last 20
  sessions), noBreakdown, supBounce (≤5 % above support and rising), notRejected, Donchian-120 position, Fibonacci 38–62 % pullback zone,
  base breakout (60-day range ≤15 % then above it), close-based Ichimoku cloud (distance / above). PRE-REGISTERED rules A (standalone:
  IC > 0 both halves 3m & 12m, t ≥ 2), B (50/50 with momentum: tech-study 5 points), C (extra buy filter on the card: card Main + All not
  lower in either half, DD ≤ +2). RESULTS: A — only breakout20 passes (IC3 .049/.035 t 2.04, IC12 .077/.044; with-signal minus all +4.8/+3.4
  pts over 3 m, +19.4/+5.7 over 12 m; 3–6 % of stocks carry it); "buy at support" fails (nearSupport IC3 −.059/.047, supBounce −.041/.017,
  fibZone −.010/−.018, 12 m −5.8/−1.8 pts) = the earlier pullback finding again; donch120 t 1.9, ichiDist t 1.4 (both halves +). B — none
  pass, every blend lowers the card (headroom t −2.7, fibZone −2.8, supBounce −2.4). C — "price above the Ichimoku cloud" (9/26/52, 26-day
  shift) PASSES: card Main 13.2 % (21.4/6.2) DD 21.2 → 19.8 % (32.8/9.1) DD 11.3, invested 99 → 86 %; card All 12.9 (26.2/2.0) → 17.5
  (33.0/4.9). Robust to periods (7/22/44 19.0 %, 12/30/60 19.4 %), years 2022–25 better / 2026 same, from the 200-day gate start (2022-04-28)
  Main 12.2 → 20.0 (19.8/6.1 → 34.2/8.9); WEAK SPOTS: paired monthly t 1.35 Main / 0.86 All (not significant), 12 filters tried, cloud
  without the 26-day shift 15.6 % fails Main H2, part of the gain = cash in a falling market. Cloud INSTEAD of the 200-day 16.6 % (25.4/9.0);
  no trend rule at all 7.3 % (t −2.3 — the trend family is what matters). Today 4 of the 5 Main-top-25 stocks above their 200-day avg are
  also above the cloud. OFFERED: optional card setting "200-day + cloud" (default unchanged) / weekly lab row; breakout chip (info);
  S/R lines on the chart (info).
  ⚠ CORRECTION (2026-12-13, losing-trades study): `sr_tools.js` gave the cloud a reading only with ≥ 280 closes (guard shared with the
  swing-level tools) → Mar–Jul 2022 had NO cloud readings and "no reading" failed the filter = forced cash in a falling market. With the
  cloud's own data need (52 + 26 closes; readings for ≥ 94 % of stocks from the first month; `c78` in scripts/lab/losers_fixes.js): card
  Main 13.2 → 17.7 % (27.9/9.1) DD 21.2 → 12.6, invested 92 %; card All 12.9 → 17.1 % (30.5/6.0); paired t 1.21 / 1.02 — STILL PASSES rule C.
  Periods 7/22/44 17.8 / 15.8 and 12/30/60 15.7 / 15.2 pass; NO shift 13.8 (Main H2 5.1) and half shift (13) 15.2 (Main H2 4.0) FAIL → the
  edge needs the standard 26-day shift. Years (Main): 2022 −16.8 → −8.4 %, 2023 63.1 → 62.9, 2024 29.0 → 36.8, 2025 5.2 → 8.6, 2026 −2.6 → −2.8.
  From 2022-08-31 (both rules have readings): Main 15.7 → 19.6 %, All 15.4 → 18.8 %. Use these numbers, not the 19.8 / 17.5 above.
- 2026-12-13 LOSING-TRADES STUDY (owner: "investigate the stocks the current strategy bought that did not succeed — why, and how to improve
  the strategy"; also asked "will there be cloud visuals in the chart?" → answered: yes, a close-based cloud band would come with the card
  setting). Read-only, NOTHING changed. `scripts/lab/losers.js` (replays the card month by month, Main + All; SPELLS = consecutive months held;
  per spell: return, Main-Market equal-weight return, sector EW return, entry scores + point-in-time facts from the clone, TTM net income at the
  sell decision vs at the buy, sell reason, returns 3/6 months after the sale) + `scripts/lab/losers_fixes.js` (candidate fixes; RULE pre-
  registered in scratch lose/RULE.txt). CARD MAIN 2022-03 → 2026-11: 85 buys (median 5 months held); 46 beat the market by ≥ 5 pts, 18 within
  ±5, 21 lagged by ≥ 5 (avg −15.9 % vs market −2.0 %, held 6 months); summed slot contributions winners +123 pts vs losers −29 pts; losers by
  buy year 2022 8 · 2023 7 · 2024 4 · 2025 1 · 2026 1. Causes of the 21: 9 bought with Combined < 65 (2022–early 2023: the card buys any top-25
  stock above its 200-day average — no score floor for buys — and few stocks scored ≥ 65 then; 27 of 30 buys in 2022 scored < 65); 4 earnings
  fell ≥ 15 % while held (2120 after a +158 % y/y profit jump, 7030, 3092, 4180 one-off FY2021); 8 price fell while earnings held (de-rating:
  4261, 2281, 2288, 4071, 4163, 4162, 4165, 4321). The same entry traits are as common among winners (score < 65: 12 winners; earnings fell:
  7 winners). No entry feature separates losers in both halves (Spearman vs spell excess: all |t| < 2 in at least one half; 6-month run-up
  / distance above the 200-day NEGATIVE in H2 (t −2.4) but positive in H1). Sold stocks kept beating the market (+1.4…+2.8 pts over 3 m,
  +4.7…+8.0 over 6 m) — sales a little early, yet a looser keep rule loses (replacement buys do better). FIXES (each alone; pass = card Main AND
  All CAGR not lower in either half, Main DD ≤ +2): F1 buys need Combined ≥ 65 11.0 % (16.5/6.2) fail (avoids 10 of 21 losers, loses 14 of 46
  winners; 60 passes 15.5 %, 70 fails → unstable, a 2022-only effect); F2 hold only above the 200-day 13.9 % (30.8/0.3) fail; F3 trailing stop
  15 % from the best month-end since the buy + 3-month cooldown 12.9 % (28.9/0.1) fail — 10/20/25 % and cooldown 1/6 all fail, 25 % t −3.4;
  F4 momentum score ≥ 50 11.7 % fail (40/60 fail); F5 TTM NI not down ≥ 15 % y/y 13.2 % (21.6/6.1) fail (no effect at −10/−25 %); F6 keep
  while rank ≤ 35 11.1 % fail (30 fails narrowly, 40 fails). F7 cloud entry (corrected, see above) PASSES — avoids 11 of 21 losers, loses 10
  of 46 winners. VERDICT told to owner: most losers were not knowable at the buy; stops / trend exits / earnings exits cut winners too; the
  only rule with evidence is the cloud entry filter (offer: optional card setting + weekly lab row + chart cloud band; default unchanged).
- 2026-12-14 (v20261214a, DEPLOYED): owner: "Sure" (cloud option + weekly lab row + chart cloud) + "summarize the best overall strategy and
  how I can execute it". ONE cloud definition: `_cloudOf(c, px)` (after `_trend200Of`; consts `_CLOUD_T/_K/_B/_SHIFT` 9/26/52/26; close-based —
  no highs/lows in the data; today's cloud from i = n − 1 − 26; mid(k) = (max + min of k closes ending at i)/2; spanA = (mid9 + mid26)/2, spanB =
  mid52, top = max; above = price > top strict; null with < 79 closes or a non-positive close used) + live `_cloud(d)` (same series/price rule as
  `_trend200`). Factor `aboveCloud` in `_OPP_KEYS` (label "Above the cloud (Ichimoku)"; look-ahead self-check covers it; IC 3m .045 tAdj 2.1).
  `_btAboveCloud`. Lab rows `hold65t200c` / `hold65t200cMain` (group 'trend', CLOUD_WHY, `gateCloudAt` = 200-day gate AND cloud gate on dates
  with ≥ 50 % cloud readings) + lab answer line + note. Backtest regenerated locally (self-checks 0 diff): hold65t200cMain 17.7 % (27.9/9.1) DD
  12.6, inv 91.9 %, t vs top10 2.38; hold65t200c 17.1 % (30.5/6.0); hold65t200Main 13.2 (21.4/6.2) DD 21.2 = losers_fixes F7c exactly.
  CARD: trend mode 'entryCloud' in `_STRAT_TREND_MODES` (order entry, entryCloud, entryExit, off; default still 'entry'); `_stratEntryOk(t, cfg)`;
  `_stratEvaluate(…, trendOf, cloudOf)` attaches `.cloud` to the trend reading in cloud mode (cloudOf / row.cloud / `_cloud(row.d)`) — buys need
  both, waiting rows say "…, but ☁ below the cloud (top ≈ X SAR)"; keep rule unchanged; `_stratLabel` entry wording also for entryCloud; sig
  includes cloud state; evidence id hold65t200c (+Main), plain = hold65t200(Main) with `plainTxt` "without the cloud check (200-day only)";
  4th radio, rule paragraph, honest note. RADAR: cloud mode → Buy-zone stock above 200 but not above the cloud gets `wait {cloud, pct, top}`
  (headline + row + reason texts). STOCK PAGE `_trendRuleLine`: "📋 Buy rule (200-day + cloud): … but ☁ below the cloud". CHART: button
  `ov-cloud` "☁ Cloud" (`chartShowCloud`, default = card mode entryCloud via `_chartCloudDefault`), `_cloudLines(closes)` (value made at m
  plotted at m + 26 → length n + 26; a[n−1]/b[n−1] = `_cloudOf` spans; every past day = the rule's reading that day — tested), computed on the
  full series before the range cut, main chart labels extended by `_chartFutureLabels` (Sun–Thu, holidays unknown; tooltip "≈ … (cloud
  ahead)"), datasets "Cloud 9/26" + "Cloud 52" with fill {target '-1', above red, below green}; sub-charts unchanged. ALERTS unchanged:
  app treats 'entryCloud' like 'entry' (trendUp alert = 200-day only; guide says check the card) [→ DONE by the 2026-12-14 CLOUD IN ALERTS entry below] — follow-up if wanted: `cl` field in
  signals.json + waitNote for entryCloud (sw CACHE bump). Tests backtest.test 443 → 467 (hand-computed spans, strict top, 78-close null,
  live/clone PIT, factor, chart lines = rule reading every day, card ≡ `_btHoldPickGate` with both gates on 40 random portfolios, cloudOf hook,
  holdings never sold for the cloud, entry ignores cloud). Smoke 390 px (scratch lose/cloud_smoke*.cjs, made-up portfolio): card buys all above
  both (1030 above 200 but below cloud → waiting/kept), evidence 17.7 % line, Compare "without the cloud check (200-day only) +13.2 %", radio
  switch + prefs trendMode entryCloud, radar wait {cloud}, rule line, chart 250 + 26 labels, cloud today = `_cloud` spans, 0 errors, no overflow.
  Today Main top 25: 7 above the 200-day, 6 also above the cloud (1030 not). GUIDE v4.9: §12 `#cloud-rule` + 4 trend choices + `#cloud-evidence`
  callout (study summaries, table, years, robustness, caveats, the 19.8 % correction), §10 `#chart-cloud`, §19 lab note, NEW §21
  `#playbook` "Strategy Playbook — how to run it" (rules, monthly routine, orders, alerts, trend-setting choice, expectations = second-half
  figures, tested-and-worse list, Live-record stop rule, rest of portfolio).
- 2026-12-14 DAILY OHLCV HISTORY + CANDLES (agent branch, NOT deployed — no V bump/changelog; guide version line not bumped — coordinator).
  Owner: store daily volume (then: full OHLCV) per stock so volume / high-low signals can be backtested later and the chart's Volume panel
  works again; candlesticks; Drive copy; "if you download anything, save it so we do not need to fetch it every time".
  SERVER `scripts/lib/ohlcv.mjs` (pure; ALL I/O injected; FULL schema + rules in its header): per stock `data/ohlcv/<CODE>.json` =
  {schema:1, tk, updated, bf, n, t[sec], o[], h[], l[], c[], v[]} (`schema` not `v` — v = volumes; prices 2 dp, 3 below SAR 10; o/h/l/v may be
  null; header line + ONE CALENDAR YEAR PER LINE per array → a daily top-up changes 7 lines; extensible: any array of length n is written the
  same way) + `data/ohlcv/index.json` {v:1, updated, src, stats{stocks,days,backfilled,run{…}}, stocks{tk:{n,first,last,adv,bf,top,try?,fails?}}}
  ONE STOCK PER LINE; adv = Σ close×volume ÷ n over the last 63 sessions (SAR). Rules: BACKFILL ONCE (range=5y; marker `bf` in the file AND
  the index row; never re-backfilled — only when the stored history is gone; a reply < half the stock's snapshot close days in 5 y (≥ 20) is
  NOT accepted); TOP-UP ≤ once per Riyadh day (`top`) and only when the stored last day < the stock's own latest COMPLETE close day (today
  only from 15:30 Riyadh; intraday bars never stored), range by gap 1mo/3mo/6mo/1y/2y/5y; merge = union by Riyadh day, fresh wins, never
  shrinks (asserted; cap 30 y); split basis: earliest ≤ 5 overlap days, ≥ 3 agree (closes 0.5 %, volumes 1 %) and |ratio−1| > 2 % → stored
  days older than the window rescaled (prices and volumes separately); failed stock → `try`/`fails`, retried after 3 h; lost index rebuilt
  from the files (no download); unreadable/locked file skipped, never overwritten; 300 ms pacing, query1→query2, 6 consecutive failures stop,
  budget 5 min, ≤ 300 backfills/run. Job `updateOhlcvStep` in fetch_market_data.mjs runs AFTER the snapshot is written, never fatal, tickers =
  page ∪ universe minus delisted, each file + index via readPrevSnapshot / writeDataJSON (new additive opts.format in data_crypto =
  plain-only layout; encrypted writes ignore it), only changed files written; env OHLCV=0 / OHLCV_MAX_BACKFILL / OHLCV_BUDGET_S. Workflow:
  `git add data/ohlcv`, push trigger scripts/lib/ohlcv.mjs. data/ohlcv/ is NOT committed on the branch — the first runner job creates it.
  PAGE (DISPLAY ONLY; signals builder HEAD vs branch at the same time: 292/292 stocks, market, assets, counts identical): `_ohlcvLoad(tk)` =
  memory → device copy (Cache Storage 'tasi-ohlcv-v1', headers X-Tasi-Fetched/ETag/LM) → server at most once a Riyadh day (`_ohlcvNeedRefresh`
  pure: no copy → yes; fetched today → no; ≥ 7 days → yes; copy reaches the stock's last close day → no) with If-None-Match (304 = date moves)
  → Drive copy when the server file is unreachable / missing / older. Loaded ONLY by drawChart (Chart tab), the Volume/Stoch buttons
  (`_chartNeedOhlcv`) and the Drive copy-all button; `_chartPanelRefresh(tk)` rebuilds the Chart tab when it arrives. `_ohlcvAlign` (by Riyadh
  day), `_chartVolumes` / `_chartHL` (own d.volumes/highs/lows win when aligned 1:1; file h/l put on the raw closes' basis, missing day → close)
  feed the Volume panel, Stochastic panel+card, ATR tile, Volume card; "↓ Load OHLCV" only when no server file (`_ohlcvNone`). CANDLES: Style
  Line | Candles (localStorage `tasi_chart_style`, default line); `_candlesFor(px, A)` scales o/h/l by repaired close ÷ file close (close =
  the line); `_candleUnit(n, w)` daily while ≥ 2.5 px/day and ≤ 260 days, weekly while a week ≥ 2.5 px, else monthly; `_candleAgg` (Sun–Thu
  weeks / months, drawn on the middle day); Chart.js floating bars (wick barThickness 1, body barPercentage 0.8×span, grouped:false, appended
  LAST so cloud/Bollinger fill targets stay right, y beginAtZero:false, legend hides them, tooltip O/H/L/C); TR view → line + `#chart-style-note`.
  FIX found by the smoke: a device-copy answer within 50 ms rebuilt the tab while the first draw's timers were pending → two Charts on one canvas
  → no volume chart; drawChart now has `_drawGen` (stale timers skip). Liquidity: `_liqInfo` prefers `_ohlcvAdv(tk)` (index loaded lazily once,
  device copy ≤ once a day; src 'adv' | 'quote'), text "avg daily traded value (3 months)". DRIVE: NEW file TASI_ohlcv_cache.json {v:1, savedAt,
  index, stocks:{tk:file}} — `_ohlcvCacheMerge` (pure: newer `updated` per stock, tie → more days; newer index), `_ohlcvGdRead` (lazy, first chart;
  failed/unreadable read keeps the gate CLOSED), `_ohlcvGdNote` + `_ohlcvGdSchedule` (≥ 60 s debounce, ≤ once an hour per device: localStorage
  `tasi_ohlcv_gd_up`), `_ohlcvGdUpload` (merge-before-upload; nothing newer → no upload), ⚙ Tools "☁ Copy all stocks' price & volume history to
  Drive" `_ohlcvGdCopyAll` (progress + size in `#ohlcv-gd-status`; unreadable Drive copy → confirm before replacing). No other Drive file touched.
  SIZES: stock file ≈ 50 KB raw (5 y), ≈ 20 KB gzip over Pages; data/ohlcv/ ≈ 15 MB on the first commit, then ≈ 3 MB/yr of content (git deltas
  of the daily 7-line changes are small); index ≈ 30 KB; Drive file for all stocks ≈ 15 MB (fixture: 211 KB / 4 stocks); device copy = 50 KB
  per stock opened. ⚠ If DATA ENCRYPTION is switched on: every changed file is a new ~25 KB ciphertext → ≈ 7 MB/day ≈ 150 MB/month of repo
  growth (consider leaving data/ohlcv plain or the deploy-pages artifact route). Runner time: first run ~292 backfills ≈ 2–3 min (events took
  16 s for 291 chart calls at concurrency 4); then one top-up pass ≈ 2 min once per trading day.
  TESTS: tests/ohlcv.test.mjs 137 (parse/merge/rescale/adv/plan/format, mocked e2e: backfill once, same-day no-op, top-up 1mo only, intraday
  skip, Yahoo down → files byte-identical, retry after 3 h, lost index, deleted file restored, unreadable file untouched, streak stop, 404,
  budget, short reply refused, new listing, weekly reply refused, split basis; real files plain + encrypted via data_crypto; job/workflow
  source checks; page vm: refresh rule, align, volumes/highs-lows, candles scaled to the repaired line, unit + weekly/monthly aggregation,
  Drive merge, loader with mocked Cache Storage (1 request, memory, device copy next session = 0 requests, 304, offline, 404 once/session,
  encrypted + wrong key), liquidity adv; callers: loaded only from the chart / copy-all). SMOKE (scratchpad agentC/smoke.cjs, gdsmoke.cjs; copy
  of the repo + fixture files, 390 px): 0 OHLCV requests at page start; opening a chart → its file (+ the small index via the header 💧 note);
  candles 1M/3M/6M daily, 1Y/2Y weekly, 5Y/All monthly, no horizontal overflow; 2001.SR daily candle closes on the repaired line (0 off);
  reload → 0 requests (device copy) and volume bars drawn; stock without a file → old "↓ Load OHLCV"; without data/ohlcv → as before; Drive
  (mocked API): failed read → nothing uploaded; no file → POST create; nothing new → no upload; 0 page errors.
  VERIFY AFTER DEPLOY (push of scripts/lib/ohlcv.mjs triggers a market-data run): log line "ohlcv: N stocks stored (…, data/ohlcv X MB) · this
  run: ~291 backfilled, 0 topped up (… files changed …), z failed … · ~291 requests in ~120 s"; a second run the same day → "0 backfilled" and
  no data/ohlcv change; the next trading day after 15:30 Riyadh → "~291 topped up (+1 day each)", ranges 1mo only. Then a chart on the phone:
  Volume bars, Stochastic card, ATR, Candles switch.
  STUDY NOTES (volume / high-low / cloud-on-highs-lows, for the coordinator's later study): read data/ohlcv/index.json (stocks with n > 0), then
  each data/ohlcv/<CODE>.json (Node: readDataJSON from scripts/lib/data_crypto.mjs; in method_lab variants inside the page: fetch +
  `_ohlcvParse`, or `_ohlcvLoad(tk, 0)` — device copy). POINT-IN-TIME: a bar is known at its day's close → a clone cut at t (`_btStockAt`,
  `ticker`, `timestamps`) may use bars with Riyadh day ≤ day(t) (`_ohlcvAlign(S, clone.timestamps)` gives arrays aligned to the clone's own
  closes; everything after t is simply not in the clone's timestamps). Bases: OHLC on Yahoo's split basis of the LAST download — put o/h/l
  on the backtest's cleaned closes with k = cleaned close ÷ file close that day (as `_candlesFor` does) before comparing with closes; volumes
  are split-adjusted to today's basis → use ratios within a window (vol ÷ its own 20/50-day average, up/down volume) or rebase across split
  days (snapshot events.s). History starts ~2021-12 (5 y window) — volume signals from ~2022-02 (50-day averages). A high/low Ichimoku cloud =
  same `_cloudOf` spans with (max high + min low)/2 instead of closes (keep the 26-day shift); the tested rule stays close-based until then.

- 2026-12-14 GOLD / BITCOIN TECHNICAL-TIMING STUDY (owner: "can you test the cloud and everything we tested technically on gold and
  bitcoin?"; read-only, NOTHING in the dashboard changed). `scripts/lab/asset_tools.mjs` (`node scripts/lab/asset_tools.mjs [--asset gold|btc]
  [--no-radar] [--out x.json]`, ~12 s): page functions extracted into node:vm (as tests/rsi_forecast.test.mjs) — `_atNormSeries`/`_atDespike`,
  `_rsiFSim` (signal at t's close → trade at t+1's close), `_rsiFStats`/`_rsiFMix`/`_rsiFRolling`/`_rsiFYears`, `_cloudOf` + `_trend200Of`
  (default cloud / 200-day rules ≡ them on every day: 0 differ), RSI FF, radar models via `_amModelAt`; cross-checks print `_rsiForecastBacktest`
  (gold 7.0 vs 10.6, BTC 56.6 vs 49.3) and `_assetModelBacktest` (gold −1.1 vs 8.2, BTC 19.0 vs 37.1). Other indicators brute-force checked
  (scratch brute.mjs: golden, 12-1, turtle, 52w-high, MACD, S/R, Bollinger, 10-month — 0 differ). PRE-REGISTERED (header of the script):
  17 rules (200-day, 10-month, golden cross, cloud, 200-day+cloud, 12-1/6-1/3-m momentum, MACD, RSI>50, RSI contrarian, Bollinger
  contrarian, turtle 20/10 + 55/20, S/R breakout (exit on support break), S/R breakout20, 52-week-high proximity), 144 parameter sets per
  asset; RETURN EDGE = default CAGR > hold in both halves AND ≥ 2/3 of sets too; RISK EDGE = Sharpe > hold in both halves AND ≥ 2/3 of sets
  AND Sharpe > same-exposure mix; must hold at 0.05 % AND 0.25 % per side (cash 0 %). Common period = all sets have a signal.
  GOLD 2002-04-03 → 2026-12-14 (split 2014-08-13, 5 falls ≥ 20 %): hold 10.7 % (12.6/8.8) DD 44 Sharpe 0.29. 0 of 17 pass; no rule beat hold
  on Sharpe in both halves (1 golden-cross set at 0.05 % only). Best: golden cross 8.3 % (10.2/6.4) DD 36 Sh .18, 200-day 7.9 (9.2/6.7) DD 33,
  6-1 mom 7.9 (8.2/7.6) DD 30, 12-1 mom 7.8, 10-month 7.7, RSI FF 7.4, S/R breakout 6.3 DD 22 (36 % in); cloud 5.2 (4.5/5.8), 200+cloud 4.3,
  MACD 3.2, turtles 3.0/3.8, RSI contrarian 3.9, breakout20 1.0. Trend rules cut DD only by holding less: same-exposure mix ≈ equal (200-day
  7.9 vs mix 7.8). Era check 2008-10 → (radar period): 0 pass; gold model ≥ 60 −0.9 % vs 8.2 %.
  BITCOIN 2015-12-19 → 2026-12-14 (split 2021-06-16, 4 falls ≥ 50 %, worst −83 %): hold 52.4 % (123.5/3.9) DD 83 Sh 0.71. PASS 5 (all trend):
  200-day+cloud 66.5 % (134.6/18.2) DD 45 Sh 1.37, 44 % in, 63 trades, 0.25 %: 62.7, sets 9|8 of 9 → RETURN EDGE (+risk); cloud 65.2
  (139.8/13.8) DD 52 Sh 1.29, 72 trades, 0.25 %: 60.9, 3/3 → RETURN EDGE (+risk); 200-day 59.2 (132.9/8.8) DD 64 → RETURN EDGE (+risk);
  10-month 64.0 (114.5/25.5) DD 73 → RISK EDGE; 3-month 55.0 (119.8/9.3) → RISK EDGE (0.25 %: 50.9 < hold). Fail: RSI>50 69.0 (151.5/13.6, 179
  trades, 0.25 %: 58.3, 4 of 9 sets), 12-1 60.9 (H1 101.5 < hold), MACD 56.8 (H2 −0.2), turtle 20/10 51.7, golden 46.1 (H2 −4.0), turtle 55/20
  45.3, S/R breakout 44.0, 6-1 41.5, 52w-high 39.9, breakout20 21.3, RSI contrarian 7.4, Bollinger contrarian 1.6. RSI FF (ref.) 58.2
  (132.2/7.8) → none under THIS rule (Sharpe both halves 60|50 of 81 sets, need 54 at 0.25 %; the dashboard's own 'risk' verdict counts
  full-period Sharpe). Era check 2019-04 → 2026-12 (split 2023-02): only cloud 51.5 % and 200+cloud 47.4 % vs hold 37.2 % still pass (200-day,
  10-month, 3-month do not); BTC model ≥ 60 19.7 %. WEAK SPOTS: the edge = sitting out 2018 (−74 %), 2022 (−64 %), 2026 (−46 % so far);
  lagged in most rising years (full years ahead: cloud 5/10, 200+cloud 3/10; 2017 +616 % vs +1,369 %); without its best year the edge turns
  negative (cloud −0.8, 200+cloud −3.2 log-pts/yr) → rests on ≥ 2 bear markets in ~2.75 halving cycles; rolling 5-year windows ahead 60/72
  (both). 34 rule tests: 5 passes are one correlated finding ("trend-following sidestepped BTC's bear markets"). Today all 5 = OUT (cloud since
  2026-10-22, 200-day since 2026-11-12). Recommendation: gold — no rule; keep "No timing evidence — hold a steady share". Bitcoin — OFFERED an
  info-only radar line (200-day + cloud state + this evidence), no score change; owner decision. Note: the page's `_btIdxAt` reads ms values
  < 1e12 (dates before 2001-09-09) as seconds — harmless in the dashboard (gold model decisions start 2008); the lab uses its own search.
- 2026-12-14 (agent branch, NOT deployed — no V bump / changelog / sw.js CACHE bump / guide version line; coordinator merges) CLOUD IN
  ALERTS + A LIVE RECORD FOR THE CLOUD RULE. (1) FEED: build_signals reads the page's own `_cloud(d)` → per stock `ct` (price vs cloud top %,
  0.1) + `ac` (strict above; both omitted without a reading); validation: ≥ 150 readings, ac true ⇒ ct ≥ −0.05 / false ⇒ ≤ 0.05, every stock
  with a 200-day reading must have a cloud reading; log line "cloud: x above / y under … N of the top 25 (Main top 25: M) above the 200-day
  average AND the cloud". signals_diff: event `cloud` {dir, from, to, r} (ac flipped, both known; 'up' only rank ≤ 25 now AND ab === true;
  'down' when top 25 now or before; price-based → also on a weights `reset`; emitted right after `trend`; dedupe group tk|cloud). Schema
  header documents ct/ac/cloud. Every existing event unchanged (old tests untouched). (2) APP (app/alerts_core.mjs): TREND_MODES + 'entryCloud';
  rule `cloudUp` (default on) — `wanted(e, mine, rules, assets, trendMode)` passes cloud 'up' only in 'entryCloud'; computeAlerts skips cloud
  events in other modes, repeat guard per type (trend / cloud, TREND_REPEAT_DAYS 7); waitNote(e, s, mode): entryCloud + trend up + ac false →
  "· ⏳ but still under the cloud (x%) — your rule waits" (wait), ac true → "· ☁ above the cloud too", and the same update's cloud-up alert for
  that stock is dropped (one alert); BUY/STRONG BUY/top-25/fv → 200-day note when ab false (as before) else, in entryCloud, "⏳ under the cloud
  (x%) — your "200-day + cloud" rule waits"; compactSignals keeps ct/ac; title "☁ Above the cloud"; sort cloud after trend. 'entry' /
  'entryExit' / 'off' identical to before. Page: `_APP_RULES` cloudUp row + "— not active now: your Strategy card uses the 200-day rule only"
  when prefs.trendMode ≠ entryCloud (`_appPrefsPatch` already sends trendMode). sw.js CACHE NOT bumped (coordinator: tasi-app-v6 at merge).
  (3) LIVE RECORD (scripts/lib/paper.mjs): `TRACKS.mainCloud` {mainOnly, cloud: true, expectId 'hold65t200cMain'}, `TRACK_IDS` main/all/mainCloud,
  `BASE_TRACK_IDS` main/all (must exist), `TRACK_ADDED`, `gateFor(id)` (ab === true [&& ac === true]), rankedFor rows carry ac, checkState skips
  a missing later track but validates it when present (incl. `start` date); `newTrack` — a later track carries its own `start` (first field);
  stepWithLog ADDS a missing track on the first post-close build (intraday → "new track waits …", not added), 100,000 SAR, buys at once,
  `expect.mainCloud` null until available then frozen; summary per-track start. build_signals: rows get `ac`; readExpect covers every track;
  expectation read while any track lacks one. Page: `_paperTrackStart`, `_paperStats` / `_paperVsTasiTR` count from the track's start (stop
  windows too); Live tab card "Main + cloud (option)" (TIPS.paper_cloud), `_paperCloudHTML` details (open when the card uses entryCloud; not
  started → explains), chart line "Main + cloud" (#38bdf8, % since its own start); `_paperCardLine` follows mainCloud when `_stratCfg().trend`
  is 'entryCloud'. Guide §19 `#live-record-cloud`, §20 alert row + `#alerts-cloud`, playbook alerts line.
  Tests: signals 83 → 98, app_alerts 37 → 57, paper 120 → 165 (cloud-gate parity: 1,200 random cases over 3 tracks + 170-day record ≡ page
  `_btHoldPickGate` with `_btAbove200 && _btAboveCloud`; ac drawn from a SECOND PRNG so older cases are unchanged; independence: main/all/TASI
  identical whether the cloud track ran from day 0 or was added on day 38; intraday add; frozen expectation; broken cloud track refused; the
  committed 2-track data/paper.json gains the track with main/all trade logs untouched), paper_view 7 → 12. run_tests 484, ledger 139.
  VERIFIED (scratch scratchpad/agentA): builder OLD (git HEAD copy) vs NEW on the same snapshots + a copy of the real data/paper.json →
  main / all / tasi / rule / notes / start / updated / expect.main / expect.all byte-identical; mainCloud started 2026-12-13: 6 positions
  (4030 2283 4020 2110 8280 1010), 4 cash slots, NAV 99,907 ≡ the page's own `_stratEvaluate(…, {mainOnly, trend:'entryCloud'})` buys;
  expect.mainCloud 17.72% (H1 27.92 / H2 9.08, DD 12.63); second run byte-identical; corrupt copy → exit 1, file untouched. signals.json:
  292/292 stocks identical in every old field, ct/ac on 289 (70 above / 219 under / 3 none), counts/market/assets/weights/events identical.
  Old vs new lib over 400 simulated builds (dividends, splits, a vanished stock, intraday builds; track added on day 150 or from day 0): main/all
  0 differences, formatPaper text of the old file ≡ new file minus mainCloud. Smoke 390 px (record with / without the track × card mode entry /
  entryCloud): 0 page errors, page width 390, Live tab cards / details / 5 chart lines, card line switches track, app rule label + "not active".
  DEPLOY: the push touches scripts/lib/paper.mjs, scripts/lib/signals_diff.mjs, scripts/build_signals.mjs → "Signals feed" runs (push trigger;
  check the Tests workflow too). Its log should show "cloud: … above / … under …", "paper: mainCloud: new track (…) from <date>" and
  "mainCloud: rebalance <date> — N positions", and data/paper.json gains "mainCloud" (main/all unchanged). Bump sw.js CACHE (app/alerts_core.mjs
  and signals_diff.mjs are cache-first) + V + changelog.
- 2026-12-14 SERVER PUSH (agent branch, NOT deployed — no V bump / changelog / sw.js CACHE bump / guide version line; coordinator).
  Owner approved: the SERVER wakes the phone after each data update (Periodic Background Sync never fires on his phone). DESIGN: payload-
  LESS Web Push (no RFC 8291 encryption), VAPID RFC 8292 only: POST <endpoint>, empty body (fetch sends Content-Length 0), `Authorization:
  vapid t=<ES256 JWT {aud: endpoint ORIGIN, exp: now + 12 h, sub: 'https://omarvita.github.io/Tasi-Dashboard/' — never an e-mail}>, k=<b64url
  raw 65-byte public point>`, TTL 43200, Urgency normal (`PUSH_URGENCY=high` if pushes arrive late in Doze), Topic 'tasi-check' (a newer
  wake-up replaces an undelivered one). FILES: `scripts/lib/webpush.mjs` (pure, node:crypto only; header documents protocol + secret):
  b64u, `importVapidKeys` (page's WebCrypto raw pub + JWK d → KeyObjects; d must derive the pub via ECDH — mixed-up devices refused),
  `audienceOf`, `vapidJwt` (dsaEncoding ieee-p1363), `buildPushRequest`, `classifyResponse` (2xx ok · 404/410 gone · 429/5xx retry · 401/403
  auth · else refused), `retryAfterMs` (≤ 60 s), `parseSecret` (v1 {devices}, bare array or one device; per-device problems; dedupe by
  endpoint; JSON errors never quote the text), `sendToDevice` (one retry on busy / network), `sendAll`, `scrub` (endpoint → host, keys / tokens /
  any URL path / long base64url runs → …), `waitForFeed`, `pagesFeedUrl`. `scripts/send_push.mjs` CLI (`main({env, fetchImpl, log, mask,
  output, sleep, now})`): no TASI_PUSH → "no push devices configured" exit 0 (PUSH_REQUIRE=1 → 1); PUSH_WAIT_FOR = generatedISO → waits
  (≤ PUSH_WAIT_MAX_S) until GitHub Pages serves that feed, then pushes (a phone woken earlier would read the old file); exit 0 ok · 3 a
  subscription gone · 1 other; $GITHUB_OUTPUT sent/failed/gone/gone_names; in Actions every key/endpoint → `::add-mask::` first; logs = device
  names + push-service host only. SECRET `TASI_PUSH` = {v:1, devices:[{name, pub, priv, sub:{endpoint, keys:{p256dh, auth}}, added}]} — one
  VAPID key pair PER DEVICE. WORKFLOWS: signals.yml step "Wake phones (server push)" (id push, continue-on-error, only when build output
  `events` ≠ 0 — build_signals writes `events=<fresh events>` next to `signals=ok`) + "Issue — phone push subscription expired" (gone=1 →
  one deduped issue "Phone push subscription expired — set it up again", REST like the failure issue); job timeout 10 → 20 min (Pages wait).
  NEW `.github/workflows/push-test.yml` (workflow_dispatch only, PUSH_REQUIRE=1). tests.yml paths + app/**, sw.js. PHONE: sw.js 'push' →
  `runPushCheck` (app/alerts.mjs: runAlertCheck source 'push' notify true → kv `lastPush` {t, n, shown, first?, error?, notifyError?, notice?,
  noticeError?, off?, generated?}); no alert notification shown → ONE quiet notice from pure `pushStatusNotice` (alerts_core; silent, tag
  `STATUS_TAG` 'tasi-status', kinds ok "✓ TASI checked hh:mm — Nothing new for your stocks." / first / off / notifyError / error "⚠ TASI check
  failed hh:mm"), real alerts shown → old status notices closed; a crash in runPushCheck still records lastPush + shows the error notice.
  'pushsubscriptionchange' → re-subscribe with the same key when the browser did not, kv `pushSubChanged`, notification. runAlertCheck now
  also returns `shown`, `enabled` (additive). PAGE (⚙ Settings → 📲 App & alerts → `#push-sec` "🔔 Server push (reliable alerts)", rendered by
  `_pushHTML(_pushState(m))` inside `_appRenderSettings`): `_pushSetup` (alerts/permission via `_appEnable(true)` → serviceWorker.ready →
  unsubscribe old → `_pushNewKeys` (ECDSA P-256 extractable; raw pub + JWK d) → pushManager.subscribe({userVisibleOnly, applicationServerKey})
  → localStorage `tasi_push_setup` {v, name (`_pushDeviceName` "Android Chrome YYYY-MM-DD"), pub, priv, sub, added, changed?}), secret text
  `_pushSecretJSON([_pushDevice(s)])` in a readonly textarea + 📋 copy (`_pushCopy`), 4 steps with links derived from the Pages URL
  (`_pushRepo`: settings/secrets/actions/new, actions/workflows/push-test.yml), "Second phone or browser?" box → `_pushCombine` (other text +
  this device, dedupe by endpoint/key, unique names), Set up again / Remove (`_pushRemove` unsubscribes + clears) / ✓ Secret updated
  (`_pushAck`). Status: set up since…, "Last server push received" (`_pushLastTxt`), warnings missing / renewed (browser changed the address
  with the same key → stored sub updated, cleared by a later push or ✓) / other keys / notifications denied; `_appOnReady` toasts when the
  address is gone/changed; "Turn off alerts" toast mentions that push stays set up; the 36-h background-check amber note is hidden once a
  server push has been received. Keys + subscription never leave the device except via the owner's paste into the secret.
  TESTS: tests/webpush.test.mjs 114 (imported by run_tests): base64url (page ≡ Node), page `_pushNewKeys` keys import in Node, mismatched
  pair refused, JWT header/claims/aud/exp ≤ 12 h/sub, raw signature verified by node:crypto AND WebCrypto, headers, classification,
  Retry-After, secret forms + problems, page combine → valid server secret, sends with injected fetch (201, 429→retry→ok, 503×2, network→ok,
  410/404 gone, 403 auth, echoed endpoint/keys scrubbed), CLI (no secret, PUSH_REQUIRE, ok, gone → exit 3 + outputs, broken secret, one bad
  entry, Pages wait), leak checks on every log line + output file, masks, pushStatusNotice kinds, sw/workflow wiring. Smoke (scratchpad
  agentB/smoke.cjs, port 8961, 390 px): block renders, no overflow; setup → 65-byte key, secret text parses + imports server-side; CDP
  `ServiceWorker.deliverPushMessage` to the real sw.js → lastPush recorded for nothing-new (notice ok), 5 alerts vs an older feed (notifyError),
  feed 503 (error); remove clears. NOT verifiable here: real delivery (sandbox cannot reach fcm.googleapis.com; headless Chromium refuses a
  real push subscription "permission denied" → subscribe stubbed in the smoke, and cannot display notifications → recorded as noticeError).
  OWNER ONE-TIME SETUP (after deploy + sw CACHE bump): on the phone (installed app) ⚙ Settings → 📲 App & alerts → 🔔 Server push → Set up on
  this phone → 📋 Copy secret text → github.com/omarvita/Tasi-Dashboard → Settings → Secrets and variables → Actions → New repository secret
  TASI_PUSH = paste → Actions → Push test → Run workflow → phone shows "✓ TASI checked hh:mm". Second device: set up there, paste the first
  device's text into "Second phone or browser?" → Combine → update the secret. Guide §20 `#server-push` + `#alerts-troubleshoot` updated.
- 2026-12-14 OHLCV TOOLS STUDY (owner: "improve any analysis that depends on candlesticks or volume"; read-only, NOTHING in the dashboard
  changed). `scripts/lab/ohlcv_tools.js` (method_lab variant; loads all data/ohlcv files once in the page; 13 tools POINT-IN-TIME per clone:
  bars only on the clone's timestamps, o/h/l scaled onto the clone's cleaned closes (k = clone close ÷ file close), volume only as ratios in
  windows, traded value = file close × volume; windows need ≥ 80 % bars; filters coverage-gated at ≥ 50 % of ranked stocks). Rules A/B/C +
  cloud head-to-head PRE-REGISTERED in the file header (and scratch agentC/study/RULE.txt) before the first run; 40 comparisons. Run:
  `NODE_PATH=$(npm root -g) node scripts/lab/method_lab.cjs --port 8975 --variant scripts/lab/ohlcv_tools.js --out x.json` (~35 s; evaluation
  script scratch agentC/study/eval.cjs). Self-checks incl. look-ahead 0 diff, 290 files loaded. Base (data to 2026-12-14): card Main 12.9 %
  (21.4/5.7) DD 21.2, card All 12.7 % (26.2/1.6); Combined IC 3m .149/.132, 12m .116/.209.
  A (IC3 h1/h2 · IC12 h1/h2 · tAdj): relVol −.025/−.002 · .002/.083 · −0.62; udVol .066/−.031 · .124/−.054 · 0.69; obvSlope .070/−.026 ·
  .117/−.057 · 0.87; cmf20 .002/.060 · .016/.085 · 1.15; vwapDist .053/.057 · .101/.112 · 1.73 (near-miss); volSpikeUp .012/−.014 ·
  .038/−.008; capitulation −.017/−.005 · .004/−.027; dryUp −.025/−.018 · −.013/−.027 (t −2.14 — pullbacks on drying volume did WORSE);
  illiq −.033/−.005 · −.001/−.049 (NO low-liquidity premium); hlCloud .062/.061 · .118/.104 · 2.01 PASS; dirADX .030/.009 · .092/.014 · 0.87;
  breakout55 .043/−.006 · .040/.001 (3 % of stocks); stochK .007/−.017 · .048/.016. B: none passes — every 50/50 blend with momentum lowers
  card Main (base 12.9; best breakout55 11.1, dirADX 9.5; stochK 4.6 t −2.45). C (card Main · All, CAGR (H1/H2) DD): hlCloud 17.7 (29.6/7.7)
  12.6 · 16.5 (30.0/5.4) PASS (t 1.23/0.91); vwapDist 15.3 (24.3/7.5) 21.6 · 14.5 (24.7/5.8) fails All H1; obvSlope 13.9 · 11.8; udVol 13.5 ·
  11.8; stochK50 12.4 · 12.6; adx20 12.0 · 10.2; cmf20 12.0 · 12.4; liq2m 11.6 · 11.7; relVol 9.3 · 10.4; breakout55 9.2 · 10.0;
  volSpikeUp 5.0 · 4.7; dryUp −0.1 · 0.5; capitulation −3.3 · −3.3 (cash most months). CLOUD head-to-head: the card's close cloud (option
  "200-day + cloud") Main 17.4 (27.9/8.5) DD 12.6 · All 16.7 (30.5/5.4) vs high/low cloud 17.7 (29.6/7.7) · 16.5 (30.0/5.4): Main H1 better /
  H2 worse, All H1 worse / H2 equal, paired t 0.26 / −0.35, the two agree on 97.8 % of stock-dates → NO switch. Robustness (window.__ohlcvP
  cloud 7/22/44/22 · 12/30/60/30): C passes at both (Main 18.1 / 15.9, All 15.8 / 15.0), A only at 12/30/60 (tAdj 2.17; 1.90 at 7/22/44),
  head-to-head never better in both halves (t −0.92…+0.50). VERDICT: keep the close-based cloud (the true high/low cloud is the same signal,
  ~95–98 % agreement, no edge); no volume or high/low signal deserves a card option or a score weight (vwapDist the only near-miss — re-test
  in 6–12 months); the 💧 thin-trading note stays information only (no premium for illiquid stocks in this sample).
- 2026-12-14 (v20261214e, DEPLOYED): owner: "make sure all downloads and copies are automatic" + (screenshots) "the candles are not per day
  when I click 1 year and there are no candles for TASI". (1) `_candleUnit(n, w)`: 'day' for every range ≤ 270 closes (1M…1Y), else week while
  a week ≥ 2.5 px, else month; `_CANDLE_UNIT_TXT` → note "1 candle = 1 day" on the stock chart + TASI chart. (2) TASI CANDLES: no source has the
  index's past daily OHLC (probe run from a runner, removed: Yahoo 429 / one close, Stooq / Investing / saudiexchange 403; TradingView scanner
  `POST https://scanner.tradingview.com/ksa/scan` {symbols:{tickers:['TADAWUL:TASI']}, columns:[open,high,low,close,volume]} answers with
  TODAY's bar only) → RECORDED from 2026-12-14: lib `tasiScanBody` / `tasiBarFromScan(j, tasi, now)` (bar dated at the snapshot's last TASI
  timestamp; refused intraday (< 15:30 Riyadh), when TradingView's close ≠ the snapshot TASI close by > 0.5 %, or low/high do not contain
  open/close) / `mergeTasiBar` (mergeOhlcv: same day → fresh wins, never shrinks) → `data/ohlcv/TASI.json` {schema:1, tk:'^TASI', src, …}
  (same layout as the stock files; NOT in index.json; the stock planner never sees it — tickers drive it). Job `updateTasiOhlcStep(tasi)`
  right after `updateOhlcvStep`, never fatal, log "TASI candle: …". Page: `_ohlcvCode('^TASI')` → 'TASI'; TASI modal `tasi-st-line` /
  `tasi-st-candles` (`_tasiSetStyle`, shares `_chartStyle` / localStorage `tasi_chart_style` with the stock chart), `#tasi-style-note`
  (days recorded since …; earlier days = line), legend hides _wick/Candles. TASI range buttons now CALENDAR days (they cut the last N
  trading days: "1Y" = 365 closes ≈ 1.5 yrs, "1M" ≈ 6 weeks); 5Y button highlighted. (3) AUTOMATIC DRIVE COPIES `_gdAuto*` (Tools tab:
  switch "☁ Automatic Google Drive copies" default ON, localStorage `tasi_gd_autocopy_off` / `tasi_gd_autocopy_last`; "Copy now";
  `#gd-auto-status` last copy + next due / why waiting): pure `_gdAutoPlan({on, token, conn, last, now})` — weekly (`_GD_AUTO_EVERY_MS` 7 d)
  per part, only when connection is not cellular / 2g and no Data Saver (desktop with no connection info → runs); `_gdAutoKick` after
  `_pv3AfterDriveMerge` + 90 s after `_appOnReady` + connection change / visibility. Parts: `_ohlcvGdCopyAll({auto:true})` (291 files incl.
  ^TASI → TASI_ohlcv_cache.json ≈ 11.7 MB; never replaces an unreadable copy without asking) and `_gdDataBackup` → NEW Drive file
  `TASI_data_backup.json` {v:1, savedAt, note, files:{market_snapshot, statements_snapshot, signals, backtest, paper, universe}} ≈ 10.7 MB
  (backup only — nothing reads it back). `_gdPutJSON(name, id, text)`: multipart ≤ 4.5 MB, else Google's resumable upload (POST/PATCH
  ?uploadType=resumable + X-Upload-Content-Length → PUT to Location; no Location → multipart). Existing Drive files untouched. Still MANUAL
  on purpose: linked fund prices (B1 privacy: fund codes would go to public proxies), ⚡ Fill All Dividends (history backfill; automatic
  dividends run by themselves), the one-time server-push setup. Tests: tests/tasi_candles.test.mjs 25 (imported by run_tests; scanner bar
  rules, merge, job wiring, `_gdAutoPlan`, `_candleUnit`, `_ohlcvCode`, markup); ohlcv test file-name check allows TASI.json; callers list
  + drawTASIChart; Drive names + TASI_data_backup.json. Smoke 390 px (scratch tc/smoke.cjs, gdauto.cjs; hard-linked repo copy + a TASI.json
  fixture): 2020.SR 1Y 246 daily candles; TASI 1Y 250 days, 30 daily candles with the fixture / note + line without it (1 request, no loop);
  mocked Drive: both files via resumable upload, second call nothing sent, only the 2 new names touched; 0 page errors, no overflow. Guide v5.3
  (#chart-candles daily ≤ 1Y, #tasi-candles, #ohlcv-drive automatic copies, §20 automatic table rows).
- 2026-12-15 (v20261215a, DEPLOYED): owner: "clean the dashboard" → chose (AskUserQuestion): remove the Equities / REITs / Buy-signals
  boxes, ONE market line, filters in one row (phones), remove unused code. (1) `.metrics` = Total · Mkt Cap · Avg Score · Prices Loaded
  (`updateMetrics` no longer writes m-e / m-r / m-b). (2) `#market-bar.mkt-line` = "TASI level change YTD" (tap → openTASIModal) · "▲adv
  ▼dec" · "P/E x ▾" (both tap → toggleMarketPEChart); the old Market Valuation header row is gone — its read-outs moved with the same ids
  (tasi-val, tasi-chg, tasi-mood, mpe-median, mpe-mean, mpe-count, fin-last-fetched, tasi-time) into `#mkt-more` at the top of
  `#market-pe-chart-wrap` (now the boxed panel itself; `#market-pe-bar` is a bare wrapper); hint ▾/▴. (3) `.ctrl.flt-row` = search +
  `#flt-btn` "⚙ Filters · n" (`_fltCount` market/sector/type/signal/watchlist, `_fltPaint` from doFilter, `_fltToggle`); `#flt-panel` =
  market pills + `#secperf-bar` + the old `.ctrl` (sort, vs, sigs, ☆ Watchlist, ⊞ All Columns, ⚙ Columns) — always shown > 640 px, behind
  the button on phones (`.open`). NOTE: All Columns / Columns DO work on phones (I first told the owner they did nothing) → kept, inside
  Filters. (4) UNUSED CODE (scratch clean/dead2.cjs = TypeScript-parser scan: top-level functions / const fns never used outside their own
  body — identifiers, words in string/template literals (inline onclick), markup, tests/scripts/app/sw/workflows; comments ignored;
  fixpoint; deadvars.cjs; deadcss.cjs; rmfns.cjs removes exact AST spans + attached comment lines): removed _portV3ActiveBenchmark,
  saveFMPKey, testFMPKey, enrichFundamentalsFromStatements, setCacheTTL, mergeStatementYears, _oppUniverse (+ _oppUniCache),
  _nextEarningsDate, _nextDivDate, _fmtDate, _daysUntil, PORT_SECTOR_BETA, 5 CSS rules (.cgrid .ci-detail .aibox .pill-live .pill-est),
  `_universeOk`. LEGACY v1 PORTFOLIO removed: panel (renderPortfolioHTML, _renderAddForm, _portFilter, _portSelectStock, _portAddLot,
  _portSetPosition, _portOpenSell, _portConfirmSell, renderPortfolioPanel, _portRemovePosition, _portExportCSV, getPortfolioStats) and its
  storage (`portfolio` var, gdSavePortfolio, gdSchedulePortfolioSave, gdLoadPortfolio, _savePortfolio, setPortfolioPosition,
  addPortfolioLot, loadPortfolio, _portfolioFileId, _portfolioSaveTimer + calls in the Drive connect / load paths / unload). The panel is
  ALWAYS v3 (`showPortfolioPanel`; no v3 data → empty state with ➕ Add Asset + 📂 Import + "connect Google Drive"). TASI_portfolio.json (v1)
  on Drive and localStorage `TASI_portfolio` are left untouched — never read or written any more (the Drive-compatibility rule is about
  names/schema; nothing renamed). OLD IN-BROWSER DISCOVERY removed (autoDiscoverSaudiStocks, ~220 lines; only ran when data/universe.json
  failed; its Yahoo-screener proxies were dead) — manual add (Settings → Advanced, addCustomTicker / _addDiscoveredStock) kept. Net −~900
  lines. universe test: "old discovery gone". PROOF: build_signals old page (git worktree of HEAD) vs new on the same data: 292/292 stocks
  identical in every field, weights/counts/market/assets identical, paper.json byte-identical. Tests run_tests 484 + all imports green,
  ledger 139. Smoke 360/390/1280 px (scratch clean/smoke.cjs, made-up portfolio / none): 4 boxes, market line fits (338/338 at 360), Filters
  badge "· 1", stock modal, v3 panel with data, empty state → Add Asset form opens, Settings, 0 page errors, no overflow. Guide v5.4
  (#main-top, #filters-button, P/E ▾ wording, IPOs added automatically).
- 2026-12-15 (v20261215b, DEPLOYED): owner: "now that interest is increasing some stocks would be affected more than others — can the
  current rate be fetched automatically and the dashboard change its evaluation based on it?" → chose "Test, then adopt".
  DATA (server, deployed first as a server-only commit fa3fb8f): `scripts/lib/rates.mjs` (pure; schema + sources in its header) —
  US 10-yr from the OFFICIAL US Treasury daily par-yield CSV (one file per year, `ustUrl`; full 2021→ backfill once, then the current
  year), SAMA repo rate from BIS WS_CBPOL D.SA (`bisRepoUrl`, window = 60 days before the last published day; stored as CHANGE POINTS)
  + TradingView `ECONOMICS:SAINTR` (`repo.now`, current value, BIS lags days–weeks). Probes from a runner (temporary, removed): Yahoo
  ^TNX 429, FRED timeout, IMF MFS_IR 400 (dims COUNTRY/INDICATOR/FREQUENCY), OECD 500, TradingView has no Saudi 10Y (TVC:SA10Y 404).
  Additive snapshot field `rates:{v:1, us10y:{src,fetched,d:[[ISO,pct]]}, repo:{src,fetched,asOf,steps:[[ISO,pct]],now?}}` (merged,
  never drops a day, failed source carried; ~35 KB). Job `updateRatesStep` block before the snapshot write, log "Rates: US 10-yr …
  · SAMA repo …"; market-data.yml push path + lib. First run: 1,487 days 2021-01-04 → 2026-12-14 (4.86 %), repo 4.50 % since
  2026-09-16 (4.25 % before; 1 % in 2020–22, peak 6 % 2023-07 → cuts from 2024-09). tests/rates.test.mjs 24 (imported by run_tests).
  LAB (pre-registered, scratch rates/RULE.txt; variant rates/rf_common.js patches `_btFairValue` to know the clone's date and
  `getWaccRf` to return rf(t) point-in-time; US value strictly BEFORE the Riyadh day): base fixed 5.5 % card Main 12.6 % (21.4/5.0) DD
  21.2, card All 12.6 (26.2/1.5), FV IC 3m .0491/.0718 12m .0466/.1526. R10 rf = US10Y + 0.65 %: card Main 9.7 (20.0/1.1), All 10.1
  (21.6/0.6), FV IC 3m H1 .0475 12m H1 .0368 → FAIL (lower in both halves). RREPO rf = repo + 1 %: Main 11.0 (25.0/−0.5), All 12.1
  (26.8/0.1), FV IC 3m H2 .0687 12m H2 .1448 → FAIL. → fair values KEEP the fixed 5.5 % (or the Settings value); no "follow" switch.
  PAGE (information only; signals builder HEAD vs new: 292/292 identical, paper byte-identical; live dcfPS/combined unchanged):
  `_rates`/`_ratesApply` (loadRepoSnapshot after GDP), `_rateValueAt`, `_rfMarketAt(tMs)` (US 10-yr before that Riyadh day +
  `_RF_SPREAD` 0.65 %), `_mktRiskFreeAt` (Settings value wins, else market, else SAUDI_RF), `_mktRiskFree`, `_rfKey`, `_rfSourceTxt`,
  `_repoNow`, `_ratesLineHTML` (`#mkt-rates` in `#mkt-more`), Earnings-yield gap (ERP) tile + HISTORY now per-day market rate
  (`_buildMktValHistory` erp = ey − `_mktRiskFreeAt(A.t)`; `_mktValHist` re-derives by `_rfKey`) — ERP percentile is no longer just the
  EY percentile (today +0.6 %, 67th %ile). RATE SENSITIVITY: `_rfOverride` (getWaccRf what-if), buildDCF option `probe` (no Drive read /
  write), `_fvAtRf(d, rf)` on `Object.assign({}, d)`, `_rateSens` (memo), `_rateSensAllRun` (all stocks in chunks, sector medians),
  `_rateSensHTML(d)` (Fair Value tab, under the headline, before the analyst card), `#mkt-ratesens` sector list. Today per +1 pt: all
  −3.3 %, REITs −12 %, Banking −12 %, Consumer −7.6 %, Real Estate −6.7 %, Tech −5.5 %, Telecom −4.8 %, Healthcare −4.7 %, Industrial
  −1.1 %, Insurance / Utilities 0 (≡ the whole-page reload measurement at rf 6.5 %). Settings → WACC `#wacc-mkt-line` (`_waccMktPaint`).
  TIPS.rfr updated. Tests: market_valuation 48 (+6: per-day ERP vs the rate known the day before, Settings wins, defaults), backtest.test
  sandbox gets `let _rfOverride`. Smoke 390 px (scratch rates/smoke.cjs): rates line, sector list, ERP tile, 4340 FV tab line (−14 %),
  Settings line, no leak of `_rfOverride`, 0 errors, no overflow. Guide v5.5 §7 `#interest-rates` + `#rate-sensitivity`, §16 ERP row.
  OFFERED (not done): an earnings-side rate effect (banks' margins, interest cost of borrowers) would need statement-level modelling.
- 2026-12-15 (v20261215c, DEPLOYED): owner (screenshot with TASI Main picked by hand): "let the default show TASI stocks". (1) Screener
  default market = TASI Main: `activeMarket="TASI"`, TASI pill `sp-active` in the markup; `_fltCount` counts the market only when ≠ TASI;
  saveUIState writes `mv:2`; restoreUIState: a state without mv holding 'All' (= the OLD default) → TASI, NOMU kept, anything with mv 2
  kept ('All' too). (2) PRE-EXISTING BUG FIXED: init() calls setSector("All") → saveUIState BEFORE the boot's restoreUIState, so the defaults
  overwrote TASI_ui_state on every load and NO sort / market / sector / search choice ever survived a reload. Now `_uiRestored` gate (saves
  are skipped until restore ran; restore sets it in all paths, re-highlights the sector pill and repaints the Filters button). Tests:
  tests/ui_state.test.mjs 7 (imported by run_tests). Smoke 390 px (scratch mkt/smoke.cjs): fresh → TASI 273 shown / 0 Nomu, "⚙ Filters";
  old {All} → TASI; {All, mv 2} → All 292 + "· 1"; {TASI, sort pe, mv 2} → kept. Signals unaffected (builder never reads activeMarket;
  liveRankMkt is computed per market regardless of the filter). Guide v5.6 (screener paragraph, Filters count wording).
- 2026-12-15 (v20261215d, DEPLOYED): owner: "can charts have dynamic zone — view a specific time with the stock price?" → stock chart 📅 Dates:
  button `#cw-btn` (Range row) toggles `#cw-panel` = From / To `<input type=range>` (`#cw-from` / `#cw-to`, indices into the FULL timestamps
  `_cwTs`, min gap 5 sessions, redraw debounced 140 ms, `_chartWinInput`), state `chartWin` {t0, t1} seconds (null = range buttons; any range
  button / tab open / "back to 1Y" `_chartWinReset` clears it; `_cwOpen` panel flag reset on tab open). drawChart: ONE cut [i0, i1] for every
  series (closes, sma200, cloud, raw/px closes, timestamps, volumes, highs, lows, candles) — replaced the old suffix-only slices; a window ending
  in the past drops the "cloud ahead"; long averages / cloud still computed on the full series first. `_chartWinPaint` (sliders + `#cw-sum`
  "📅 d0 → d1 (span): p0 → p1 SAR ±x% · with dividends (TR view) · high (date) · low (date)", shown while a window is set or the panel is open),
  pure `_chartWinStats` (high/low from the file's daily highs/lows when present, else closes). Range highlight off while a window is set.
  Display only. Tests: ui_state +2 (9). Smoke 390 px (scratch cw/smoke.cjs, 2020.SR candles): window 200→500 = 5 Apr 22 → 10 Jul 23 (301 days,
  65 weekly candles, volume 301), summary prices = repaired series at those indices, range button returns (6M 128 days), 0 errors, no
  overflow. Guide v5.7 `#chart-dates`. OFFERED: the same for the TASI index chart.
- 2026-12-15 (v20261215e, DEPLOYED): owner: "I mean dynamic zoom" → gesture zoom on the stock chart (no library): `_zoomBind` (once per
  canvas, called right after chartInst is created; canvas `touch-action: pan-y` so vertical drags still scroll the page) — pointer events:
  2 fingers = pinch (scale = start gap ÷ gap, anchored at the start centre), 1 finger / mouse-drag sideways > 8 px = pan (pointer capture),
  double-tap (< 320 ms) / dblclick = `_chartWinReset` (1Y), wheel = zoom ×1.25 / ×0.8 at the pointer. Pure `_zoomWindow(a0, b0, n, {shift |
  scale, f})` (keeps width on pan, anchor on zoom, clamps to [0, n−1], min `_ZOOM_MIN` 15 sessions); `_zoomApply` sets chartWin + `_cwCur` +
  the 📅 sliders and redraws at most every 90 ms; `_zoomQuietAnim` turns Chart.defaults.animation off during a gesture (restored 700 ms after).
  One-time toast tip (localStorage `tasi_zoom_tip`). drawChart: SMA-20/50, Bollinger, RSI, MACD computed on `_wc` = up to 120 days BEFORE the
  window + the window, trimmed by `_wTrim` → they start at the left edge (also on 1M). Tests: ui_state 16 (zoom maths). Smoke 390 px (scratch
  cw/zoom.cjs, synthetic PointerEvents on 2020.SR candles): pinch out 248 → 83 days (daily candles), drag right → earlier window, pinch in →
  411 days, double-tap → 248 (1Y), SMA-20 present on the first day, animation restored, 0 errors, no overflow. Guide v5.8 `#chart-zoom`.
- 2026-12-15/16 RESEARCH (read-only, reports NOT committed — local only in reports/ + research_notes/, excluded via .git/info/exclude):
  "Ideas from similar stock dashboards" (owner: nothing interested him) and "Fund manager strategies for TASI" (owner: "Yes" to the
  plan: Guru tab + portfolio rules + lab-test 4 strategies). Findings used below; Saudi fund holdings / dual momentum / All Weather /
  vol targeting rejected in the report (late top-10 disclosure, already-rejected trend timing, no bonds, real-time failures).
- 2026-12-16 FUND-MANAGER STRATEGY TESTS (agent, merged). Binding pre-registration scripts/lab/guru_prereg.md (be68dc3, committed BEFORE any
  run). (1) INFO-ONLY HELPERS (6f70e1d), live + clone, point-in-time: `_guruEV` (EV = cap + ST + LT debt + minority − cash, newest BS with
  total assets, null lines 0; evy = TTM op. income ÷ EV), `_guruShareChange`/`_guruShy` (12-m share change on the `_shareFactorTimeline`
  basis, splits listed ≤ t; rise ≥ 15 % = rights issue only if equity grew ≥ 30 % of the implied new money, else unlisted bonus → n/a;
  SHY = dy − iss + debt paydown ÷ cap; npy), `_guruSUE` (last ≤ 8 y/y EPS changes incl. newest, ≥ 4, half-years for half-year filers),
  `_guruROC` (op ÷ (NWC + TA − CA); PP&E not fetched), `_guruVol12`, `_guruRet6`, `_guruRS12`, `_guruFromHigh`, `_guruVC2Parts`,
  `_guruGraham`, `_guruCanslim`, `_guruPct`, `_guruFactors` (`_GURU_KEYS`); deriveMetricsFromStatements gets a NON-enumerable `_ttm(key,
  field)`. Cash & equivalents is in the statements for 291/291 stocks (EV computable). tests/guru.test.mjs 62.
  (2) LAB ROWS (1560c5d), group 'guru' (excluded from best-Main picks): guruAcq guruMagic guruTV guruShy guruCons guruGraham guruCanslim
  (Main, 10 slots, keep while in the rule's top 25, no 200-day gate, cash until ≥ 50 % of ranked Main stocks have the metric → from /
  cagrFrom) + tvCard / tvCardMain (Trending Value + 200-day entry). Rows carry r.g = _guruFactors; look-ahead self-check covers them
  (606,270 values, 0 diff). CAN SLIM market test `_btTasiAbove200At` (X.tasiUp). Picks `_btGv`, `_btGuruOrder`, `_btGuruHold`, `_btTVPick`.
  Results (data to 2026-12-16, self-checks 0 diff): guruTV 14.1 % (30.1/1.2) DD 27.4, guruAcq 7.5 (19.9/−2.8), guruMagic 7.7, guruShy −6.1,
  guruCons 0.0, guruGraham −2.6 (from 2024-03), guruCanslim −3.0 (from 2025-04, invested 10 %), tvCardMain 10.6 (20.3/2.4) DD 28.5 vs card
  Main 12.4 (21.4/4.8) DD 21.2, card All 12.5 (26.2/1.2). backtest.test 467 → 489.
  (3) TESTS (e8b65a1) scripts/lab/guru_tests.js → scripts/lab/guru_results.md (guru_report.cjs). NOTHING PASSES, NOTHING ADOPTED: S1 EVY in the
  P/E slot (12m IC H1, card Main/All H2), S2 SHY in the yield slot (IC H1, cards), V3 GP/A (IC H2, cards), S3c SUE in the momentum slot (IC up
  in all 4 cells but card Main 7.9 / All 9.7, t −1.6 / −1.1), S3b no buy at SUE ≤ −1 (H2 both; −1.5 never blocks a buy), V1 avoid the most
  volatile fifth (card Main ~6 %, t −2.4), V2 buy rank ≤ 12 (all four CAGR points), S4 Trending Value 30 % (Main 10.6, DD 28.5; 40 %:
  14.5 / 15.0 but DD 30.1, All H1 lower). S3a SUE passes Rule A as a stand-alone factor (IC3 .223/.087 t 3.91; IC12 .172/.110) — report only.
- 2026-12-16 PORTFOLIO PACK (agent, merged; advice/display only, no score change). Block after _portV3ZakatHTML. SLEEVES `_ALLOC_SLEEVES`
  stocks/gold/btc/funds/etf (`_pv3SleeveOf`: gram unit or gold ETF `_ALLOC_GOLD_ETF` → gold; _isSpotBitcoinETF → btc; yahoo → etf; manual →
  funds; no cash type → "keep as cash"). SETTINGS = NEW ADDITIVE top-level `portfolioV3.alloc` {v:1, targets{k:%}, bands{k:±pts}, rule:'5/25',
  btcMode 'static'(default)|'trend', btcRiskCap (default 5 = % of portfolio RISK), ts} (`_pv3AllocSettings`/`_pv3AllocOut`); `_portV3MergeData`
  merges it like zakat (newest ts; one side missing keeps the other), `_pv3SyncSig` includes it, import keeps it. Old clients drop it on
  re-save (restored by the next new-client merge). PURE: `_allocBand` (5/25), `_allocBandCheck` (trade to the band EDGE), `_allocWaterFill`,
  `_allocPlan` (card free slots first, then water-fill sleeves below target, never above target / bitcoin risk-cap weight / trend OUT →
  no bitcoin; leftover cash with why), `_allocThursdays`/`_allocWeekly` (weekly Thursday closes), `_allocCov`, `_allocRiskContrib`
  (RC = w(Σw)/wᵀΣw), `_allocEffBets` (1/ΣRC²), `_allocBtcCap`, `_allocRisk` (104 weekly returns), `_allocBtcTrend` (200-day + cloud on BTC
  daily = the 2026-12-14 study rule). LIVE `_pv3AllocState`, `_pv3AllocRiskInputs` (cash-like funds = zero risk; funds without enough NAV
  points left out + note), `_pv3AllocPlanFor`, `_pv3AllocNextLine`. UI: card #pv3-sleeves "⚖ Allocation & rebalancing" (Overview; ids
  pv3-slv-* — pv3-alloc is the donut canvas) and #pv3-risk "🧩 Risk share & diversification" (Performance). Radar 💵 Next SAR = planner's
  plan when sleeve targets are set. Tests: tests/portfolio_alloc.test.mjs 134, panel_tabs 105. Guide §12 #allocation + #risk-share.
- 2026-12-16 GURU CHECKS VIEW (agent, merged; information only). Stock tab "🧭 Guru" (tab-guru, between Buffett and Chart; never cached;
  redrawn on 'tasi:backtest'): `_guruTabHTML(d)` → nine boxes (Carlisle, Greenblatt (ROC PP&E proxy), O'Shaughnessy TV (six ratios),
  Faber, Graham (5-year SHORTENED; Graham Number shown), O'Neil CAN SLIM (+ TASI above 200-day; all 4 + market down = amber "wait"), Zweig /
  SUE (FIXED 2026-12-16 study text), Robeco Conservative, links to Buffett/Piotroski/PEG); financial sectors → "n/a — financial". Each
  heading `_guruLabTxt(id, R)` from `_guruLabRes()` vs `hold65t200Main` ("Tested on TASI …: x %/yr (h1/h2), worst fall … — your Strategy card
  … Not adopted."; missing → "backtest not loaded"); intro via `_guruBothHalves(R)` ("none beat the card in both halves" — TV beat it
  overall). PURE `_guruRow`, `_guruSortRows`, `_guruOrders` (first 10 ≡ the guru lab row's pick with nothing held), `_guruScreenPass`,
  `_guruUniverseOf`, `_guruView`; live `_guruUniverse(scope)` (memo), `_guruScreenSet`. SCREENER ⚙ Filters select #guru-sel
  (`_GURU_SCREENS`, `_GURU_TOP` 30), ranks within activeMarket, counted by `_fltCount`, UI-state field guruSel (additive). Lab tab guru rows
  `_GURU_LAB_SHORT` + "not adopted — information only". Guide §22 #guru-checks. Tests guru_view 107.
- 2026-12-16 (v20261216a, DEPLOYED): the three agent pieces above merged (conflicts only in run_tests imports). Coordinator checks: all 28
  test files green + ledger 139; signals builder old page (cc8fe63) vs merged page: 292/292 stocks identical, weights/counts/market/assets
  identical, paper.json byte-identical; smokes on the merged page (portfolio pack made-up portfolio 390/1280; Guru tab 4030/1120/4330/2380 +
  screens + lab) 0 page errors, no overflow. Guide v5.9.
- 2026-12-17 ONE "FUNDAMENTALS" SCORE — LAB (agent, merged). Owner: "combine Buffett and fundamentals criteria into one list without
  lowering the yearly gain" → chose "Rebuild and test". Binding pre-registration scripts/lab/fundamentals_prereg.md (2dcfa96). PAGE (2125433):
  `scoreFundamentals(d, mode, {f, fRes, bRes, wF, wB})` next to scoreBuffett — CALLS scoreFundamental / scoreBuffett and only picks/scales
  steps (`_fundsIdea`, `_FUNDS_GROUP`, `_FUNDS_F`/`_FUNDS_B` anchors, `_FUNDS_ADD`, `_fundsAddRange`): R1 = Fundamental + Buffett-only
  Liquidity / Earnings Growth / Earnings Consistency / Depreciation × 212/260; R2 = Buffett + Piotroski × 260/212; E = (25F + 10B)/35
  UNROUNDED, one merged list per idea (`parts`). tests/fundamentals.test.mjs 78. LAB (c69b534) scripts/lab/fundamentals_test.js →
  fundamentals_results.md: base card Main 12.3 % (21.4/4.6) DD 21.2, All 12.4 % (26.2/1.2); R1 9.7 (23.0/−1.1) / All 9.7 — fails at ×0.6/×1/×1.4;
  R2 10.6 (22.5/0.8) DD 23.7 / All 10.1 — fails at all three; no near-miss. DECISION E (identical Combined/ranks/card/backtest). E-parity
  note: a float blend 0.35·E vs 0.25F + 0.1B mis-rounds exact .5 ties on 52 of 14,415 stock-months — irrelevant now because scoring keeps
  the two sub-scores (see next entry); only matters if F and B are ever folded into one weight key (then round tie-exact in _combinedWith,
  _btCombinedFast, signals_diff combinedFrom and app personalise).
- 2026-12-17 ONE FUNDAMENTALS COMPONENT ON SCREEN (agent, merged). SCORING UNCHANGED (scoreFundamental / scoreBuffett, WEIGHT_KEYS,
  _DEFAULT_SCORE_WEIGHTS 25/0/10/25/15/25, _combinedWith, backtest, signals.json comp f+b, app, paper) — parity build_signals c69b534 vs new:
  292/292 stocks, weights/counts/market/assets/events identical, paper.json byte-identical. Helpers: `_fundsW(W)` {wF,wB,w}, pure
  `_fundsScoreOf(F,B,wF,wB)`, `_fundsScore(d)` = (wF·F + wB·B)/(wF+wB) (default ≡ mode E), `_fundsShown`, `_fundsTxt`, `_fundsView(d)` (E with
  the user's ratio; groups `_FUNDS_GROUPS`, names `_FUNDS_NAME`, top-3 pos/neg, pts on the 0–100 scale, neutral start ≈ 47.4),
  `_combinedParts(d)` (5 user-facing components, Σ = Combined), `_fundsSplit(total, cur)` (ratio kept; 0/0 → 25:10). STOCK TABS: Overview ·
  Score Breakdown · Quarterly · Annual · FUNDAMENTALS · Chart · Fair Value · Vision 2030 (Buffett + 🧭 Guru tabs removed). `buildFundamentals(d)`
  (never cached): #fu-head (score, % of Combined + adds, moat badge, checklist n/m, part scores) · #fu-criteria (one list per idea, grouped
  Valuation…Quality, `_fundsRowHTML`) · #fu-checklist (12 Buffett boxes, no points) · #bf-book · #fu-pio (`_piotroskiCard`, moved from Overview)
  · <details #fu-guru> = `_guruTabHTML` (only it redraws on tasi:backtest). `_TAB_ALIAS`/`_tabGoTo`: switchTab('buffett'|'guru'|'piotroski'|
  'book'|'criteria') → Fundamentals + section. Score Breakdown: `_fundsSummaryHTML` (#bd-funds) replaces the Fundamental + Buffett cards.
  Overview Fundamentals card + 5-component formula. SCREENER column 'fs' (sort `fundsScore`), `TABLE_COLS_LEGACY {fs:['fu','bu']}`, sortKey
  fundamental/buffett → fundsScore; exports add Fundamentals last (old fields kept). Compare / print / sector "Fundamentals Rank" / radar
  "Made of" / TIPS.funds. SETTINGS one slider ws-funds (hidden ws-fundamental / ws-buffett; ratio kept). Backtest labels 'Fund. (F part)' /
  'Fund. (B part)'. Guide §1/§2/§4/§5/§10/§15/§19 (#fundamentals-lab)/§21/§22/glossary (#one-fundamentals, #fundamentals-tab,
  #fundamental-rules). Tests: fundamentals_view 128, table_cols 115, guru_view 109, ui_state 18, backtest 490.
- 2026-12-18 (v20261218a, DEPLOYED): the two entries above merged; coordinator: TIPS.cloud double quotes → ‘…’ (cut the hover text short);
  all 30 test files green + ledger 139; smoke on the merged page (4030 1120 4330 2380 2222, 390/1280): 0 errors, no overflow. Guide v6.0.

## Log entries moved from CLAUDE.md on 2026-12-23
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
- 2026-12-23 v20261223f Owner: "support and resistance lines for gold and multiple technical combinations" → gold5 study (16 levels / chart signals, 2,074 combinations, one ridge machine; prereg first):
  none passes; card small print + guide. `scripts/lab/gold_daily.mjs` = shared daily gold data, tools and signals for further studies.
- 2026-12-23 v20261223g Owner: "include fundamentals in the compact list" → phone card figures = SCORE, FUNDAM., PEG, MOMENTUM, FAIR VAL (6-column grid, base rules + `phone-style`; same height);
  row hover only with `@media (hover:hover)` (touch screens kept dark boxes behind single figures).
- 2026-12-23 v20261223h Owner: "This is a REIT, it shouldn't have statements every quarter" + "make sure the guide covers everything". ONE report calendar: `nextEarningsInfo` / `_reportEvery` (REITs + Nomu 6 months, Main 3),
  `_reportFY` (year end from the annual rows), year 3 months, else 45 days, `_reportBehind`; spacing never from the profit rows alone (10 REITs have only half-year balance sheets at the free sources). Same rule in
  `sa_supplement.latestExpectedQuarter(now, half)`, `signals_diff.periodLabel(…, half)` (H1 / H2), `stmtHaveDue`. Guide: page index, report calendar, all figures; `tests/guide_coverage.test.mjs` FAILS when a new tab, column,
  settings block, heading or figure box is not named in the guide → add it there. Test: report_calendar.
- 2026-12-23 v20261223i Owner: "determine at least a bad time to buy gold, lower the payment or stop" → gold6 study (29 signs × 2 plans, prereg first): none passes; caution line `_goldFalling` (below the 200-day average =
  weaker next year in both eras) on the card, plan unchanged.
- 2026-12-23 v20261223j Owner: "yes" (phone alert for gold's 200-day average) + "can you use the dollar index to enhance the prediction" → gold7 study (24 forecasts + 6 signs, prereg first): none better in both eras, the dollar
  moves WITH gold (−0.4 same month, 0.0 next month) → information line `_goldDollarRow` (`snapshot.dollar`, market job). Alert: `assets.gold.ab / tr / g200` in signals.json (`_goldAvg200`), event type `gold`, rule `goldTrend`
  (on), link `#gold`; needs app build ≥ 1.23 (the APK carries its own copy of the alert code).
- 2026-12-27 v20261227a Owner (screenshot): "fonts are not consistent in each box" + "make sure the font is suitable to its place in all of the dashboard" → measured every text on 25 pages: ~20 sizes from the 2026-12-23 multiplier → one
  scale of eight steps (see Layout → Text scale). Lesson: a script that changes one style of an element makes the browser rewrite `font-size:9px` as `font-size: 9px`, so attribute rules need both spellings. Test: text_scale.
- 2026-12-27 v20261227b Owner: "physical gold and digital gold with different averages and sell values … the same [for an ETF] in different apps" → PLACES: optional row field `at` (additive); `_pv3Rebuild` keeps one cost pool per place, `_pv3SoldAvg` = average
  used by a sale (booked profit, tax lots, time series all read it; never use prev.cost / prev.qty again), `_pv3Places` / `_pv3PlacesHTML` box "📍 By place", `placeOff` = % a place pays below the market price (information only), `placeIssues` derived.
  Without any `at` the replay is digit for digit the old one (400 random ledgers in portfolio_ledger.test.cjs); units and total profit never depend on places.
- 2026-12-27 v20261227c Owner: "if I added one app average you should calculate the other from the overall average" → additive asset field `placeSplit` = [{ d, seq, parts: [{ at, u, avg }], rest }], dealt out by `_pv3Deal` in the replay at the end of day d
  (rest = total − parts, `_pv3SplitRest`); entries are never changed, rows dated before a split use the common average, a later split keeps what was booked. Use `_pv3HasPlaces` / `_pv3PlaceList`, not `h.at` alone. Same tests file.
- 2026-12-27 v20261227d Owner: "the freedom of editing [the calculated place] … so it will impact the overall average" → history row type `adj` { u: ± units, c: ± cost, price } = correction of the total, made only by `_pv3SplitSave` (linked as
  `placeSplit[i].adj`); every reader treats it as no trade (no booked profit, TWR / daily return neutral, cost = money put in, tax lots scaled). A new reader of history rows must handle `t: 'adj'` (its `u` can be negative).
- 2026-12-27 v20261227e Owner: "can we have a redo if I deleted something or an asset?" → UNDO: `_portV3PersistLS(quiet)` compares with the last saved copy (`_pv3Base`) and logs the changed records in localStorage `TASI_pv3_undo` (device only,
  60 changes / 90 days); button in the message (`_pv3UndoOffer`) + Portfolio → Tools → Recent changes. Restored records get NEW ids, restored assets a new `createdAt` (their deletion marks stay valid on Drive); `_pv3UndoRemap` keeps older steps
  working. Automatic saves must pass `quiet = true`, a replaced `portfolioV3` must call `_pv3BaseSet()`. Old bug fixed: a holding whose only entry was deleted kept its units.
- 2026-12-27 v20261227f Owner (screenshot): Overview order = figures (value, cost, P&L, CAGR …) first, then 📅 This month, then allocation; only the bonus-share notice stays above the figures.
- 2026-12-27 v20261227g Owner: "yes" to both offers → (1) SETTINGS FOLLOW: additive field `settings` { strat, weights, rf, erp: { v, ts } } in TASI_prefs.json (`_SYNC_SET`; `_setTouch` in every setter, `_setMerge` newest change wins, undated = 1,
  untouched default = 0, `_setApply` recalculates); prefs are re-read and merged before a save when the last read is older than 15 s (a blind save dropped the other device's change). A new synced setting = one more line in `_SYNC_SET` + `_setTouch`.
  (2) link `#gd=<Client ID>` (`_gdLinkShare` / `_gdLinkOpen`, ID format checked). Saving the discount rates now recalculates the fair values at once.
- 2026-12-28 Owner: "try another design … in another test page … the best design in your opinion" → `new/index.html` (https://omarvita.github.io/Tasi-Dashboard/new/), notes in docs/dev/NEW_DESIGN.md. Main page unchanged. Every number identical to the
  main page in the test (value, all scores, ranks, fair values, monthly list). Also asked: a good day of the month for gold → already tested (gold4), first trading day; no new study.
- 2026-12-28 v20261228a Found while comparing the test design with the main page: RACE at load. Statements ready 60–450 ms before the prices (normal when reopening) → `_applyDCFFromMemory` ran while `d.dy` was still empty → fair values without the
  DDM (wrong in 22 of 27 reopenings; 9 scores up to 4 points off, best 25 unchanged) → `_syncStmtMetrics(d)` right before every calculation (0 of 53 wrong). Lesson: test REOPENING with small gaps between the files, not only slow or missing files. Test: fair_value_data.
- 2026-12-28 v20261228b Owner (4 screenshots of the test design): likes the figures, purchases marked on the chart, P/E against the sector, "Mine", sorting by dividend and size, but misses candles, statements and "many information in the main page" → liked parts
  into the MAIN page (row My stocks / Watchlist / Sort under the search; columns Div% and Size, sector P/E, second figure line on phone cards; two pictures on Overview; `My trades` on the stock chart; holding chart = price with trades | value), missing parts
  into the test design (docs/dev/NEW_DESIGN.md). Display only, score parity checked. Tests: liked_display, table_cols. Never write the holdings seen in screenshots into the repo.
- 2026-12-28 v20261228d Owner (screenshot): "when I full screen the chart in my portfolio my bought timing disappears" → `_portV3ExpandChart('detail')` had its own copy of the old chart → one function per chart for both sizes (`_pv3PriceChartCfg`, `_pv3ValueChartCfg`),
  buttons in full screen too. Found with it: the holding's Value line was only repriced on days with an entry (flat between purchases) → `_pv3MonthMarks`, shared with `_portV3TimeSeries`; test: the holdings add up to the portfolio chart. When quoting the
  owner in notes, leave out the names of holdings (two quotes corrected).
- 2026-12-28 v20261228e Owner (Google Finance picture): "can I have the period price return be deleted and I can get the return by placing a finger in the start and end date" → box + `_portV3CalcPeriodReturn` removed; two fingers (or mouse drag) on a holding's price
  chart, small and full screen: `_msBind` (pointer events, `touch-action: pan-y`), `_msPlugin` (shading, blocks the tooltip meanwhile), data in `chart.$msd`; not in the Value view (deposits would falsify it), not on the stock's Chart tab (two fingers zoom there).
  The old box used the prices of entry days only; now real daily prices, + dividends for Saudi stocks. Same in `new/index.html` (`lines`, option `ms`). Test with two real touch points: CDP `Input.dispatchTouchEvent`, not synthetic events.
- 2026-12-28 v20261228f Owner: "did you manage to get a way to know how much is TASI accurately?" → two faults. (1) The page had no live index (Yahoo dead since September; the server's after-close run is often hours late): now TradingView directly, `_tasiLive`
  (15 min behind; time shown, `_tasiAsOf`). (2) 94 estimated closes, up to 1 % off: `scripts/lib/tasi_exact.mjs` works real closes out of TradingView's own averages (close(t−n) = close(t) − n·ΔSMAn; 29 lengths; days, weeks, months), uses them only when
  the closes we know agree (66 of 66), finds calendar errors with them (15 Nov missing, 28 May a holiday), estimates the rest between real closes. All real after ~18 trading days. The server's list of days overrules old copies on the device / Drive
  (`_tasiJobKeep`). Prereg + results: scripts/lab/tasi_exact_*.md, passed. Probing a source from a runner: a temporary workflow on the branch only, removed after.
- 2026-12-28 v20261228g Owner (screenshots): "can you combine these two recommendations in the radar, because I think they are similar" → they also disagreed ("Next SAR" = another stock than the rule's first buy). One card 📋 What to do: new money (planner → rule's first free
  place → cash → a held stock), Saudi stocks, everything else with its share, behind it (market, rule, settings). `_pv3RadarHTML` → `_pv3RadarParts` (details inside the lines; ids `h-` / `b-` / `o-`). A kept stock below its average: "keep, do not add". Never bring back a
  second recommendation for the same money. Test: portfolio_alloc; script idea: every holding exactly once.
- 2026-12-28 v20261228h Owner: "can you make the bubbles size depending on how much money I put?" → `_tradeBubbles` (area ∝ money, one bubble a day and side, 3.5–12 px, compared over all trades of the holding), used by all charts with trades and by `new/index.html`; amount in the
  tooltip. The owner made the repository `omarvita.github.io` (only `.well-known/assetlinks.json`): the app runs without an address bar since this day; keep that repository public. Notes: never write WHICH stock or fund a screenshot of the owner shows.
- 2026-12-28 v20261228i Owner (screenshots of Settings): "are these have any use? If not delete them" → SERVER PUSH removed everywhere (page, sw.js, workflow step, scripts, tests; it had never been set up, the Android app does the alerts), also the button that made the app's
  key (done; `ANDROID_KEY` must stay the same for ever, a new one means uninstalling the app). Data passphrase: the box appears only when a data file is really encrypted. "Set Password" stays. Why the owner saw them: the page knew the app only when opened from
  its icon → `_andHere` (this browser has handed the app a list), word kept in `tasi_and_tok`, recognised again by `document.referrer` for notification / widget links; browser alerts are switched off when the app is there (they came twice).
- 2026-12-28 HISTORY REWRITTEN a second time (owner: "Yes, erase it from the old versions" → "Erase all of them"): 12 old notes that named an investment of the owner were made neutral in every version since 2026-11-30 (git-filter-repo `--partial --replace-text`, range `^0879149`,
  851 commits; today's files byte-identical, dates and titles kept; the word list stays out of the repo). Clones, worktrees and branches made before 19:05 UTC hold the OLD history: never push or merge them. Moving release tags from the sandbox is refused (403) → the four
  `android-v1.13 / 1.19 / 1.21 / 1.24` tags still point at old commits until the owner deletes those releases and tags on GitHub. A force-push starts EVERY push-triggered job once (harmless: no score moved;
  the backtest was refreshed with the repaired TASI history: realistic Main 9.0 → 8.2 % a year, 2nd half 4.9 → 3.5 %).
- 2026-12-29 v20261229a Owner: "can you save the dividends history, it takes a while till it loads, and save it in drive as well" → the stock page asked Yahoo through relays at every opening although the snapshot's `events` had the list. `fetchDividendSchedule`: server list → saved copy
  (`_divStore`, localStorage `TASI_div_saved`) → Yahoo live only for what the server does not follow (kept 7 days) or for a purchase older than the server's 11 years (`opt.from`). Drive file `TASI_dividends.json` { v, fetched, savedAt, data: { ticker: { d, at? } } }, `_divGdSync`
  once a day, newer list wins whole per ticker (Yahoo restates old amounts after a bonus issue: never mix two lists). New `events.stats.miss` = tickers the job could not read ("no entry" is then not "no dividend"). 3 s → under 0.1 s. Test: dividend_store.
- 2026-12-29 v20261229b Owner (screenshot of Tools): "make changes collapse and expand" → ↩ Recent changes is one line (count, time of the last change), closed by default, the choice remembered on the device (`_pv3UndoOpen`, localStorage `tasi_undo_open`), stays open after an undo.
  Also: several changes within 80 ms repeated the word "Undo" in the pop-up (`_pv3UndoOffer` copied the text of its own earlier message).
- 2026-12-29 v20261229c Owner (screenshot of the Chart tab): "the date in volume do not match the price date, check this and the other figures" → the data was right (313,094 volumes checked against their day), the PLACE was not: the price chart is 26 days longer (cloud ahead) and the side
  numbers differ in width → up to 29 px = a month on 1Y, for Volume, RSI, MACD, Stochastic. `_chartsAlign` (one plot area for charts under each other, exact to 1/50 px; `_chartsAlignSoon(key, get)` after drawing / resize), all panels use `labelsMain` and `x.offset: true`. Also the
  TASI window with its RSI and the three month charts in Performance. The 20-day volume line and MACD now use the days before the window. A new panel under a chart = add it to the group. Test: chart_align.
