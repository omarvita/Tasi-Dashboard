# Fund-manager strategies — RESULTS (pre-registration: `scripts/lab/guru_prereg.md`)

Run 2026-12-16 on the committed data (market snapshot 2026-12-16, statements snapshot of the last weekly run), production code at
commit 1560c5d (= the pre-registration commit + the info-only guru helpers and lab rows; scores / card unchanged — signals
builder parity 292/292). Lab: `NODE_PATH=$(npm root -g) node scripts/lab/method_lab.cjs --port 8995 --variant scripts/lab/guru_tests.js`
(~30 s; report: `node scripts/lab/guru_report.cjs <out.json> scripts/lab/guru_results.md`). 57 month-ends 2022-03-31 → 2026-11-30 (returns to 2026-12-16), halves split 2024-06-30, 0.155 % per side, point-in-time statements.

Self-checks of the run: ic ✓ · dividends ✓ · lookahead ✓ · beta ✓ · combined ✓ · momentum ✓. The look-ahead audit re-derived every candidate score
(all 13 Fundamental versions × 2 universes) and SUE from data cut at 6 dates — 0 differences. Baseline reproduction: the
recomputed production Fundamental score equals the engine's on 14,415 stock-months (0 differences); the baseline card
below equals the engine's hold65t200Main / hold65t200 exactly.

## Baseline
| | CAGR | H1 | H2 | max DD |
|---|---|---|---|---|
| card Main (hold65t200Main) | 12.4 | 21.4 | 4.8 | 21.2 |
| card All (hold65t200) | 12.5 | 26.2 | 1.2 | 21.2 |

Combined rank IC: 3 m H1 0.1489 · H2 0.1324; 12 m H1 0.1163 · H2 0.2087. Card Main by year: 2022 -16.8 % · 2023 63.1 % · 2024 29.0 % · 2025 5.1 % · 2026 -5.8 %.

## Implementation details fixed before the run (where the pre-registration left a choice)
- Percentiles: mid-rank (ties averaged) among the stocks WITH a value on the date — all markets for the card-All version, Main
  Market only for the card-Main version (two Combined scores per stock in the lab); Combined IC on the all-markets version.
- S1 point range = the range the P/E block gives profitable stocks: sector-relative bands −15…+20 when the stock's sector has a
  median P/E (the table the P/E block would use; normalized table for cyclicals with normalized earnings), else the absolute bands
  −18…+22. Percentile among non-financials with operating income > 0; operating income ≤ 0 → 0 points (the P/E block's loss-maker
  points); no EVY reading (no EV, EV ≤ 0, no operating income) → 0 (neutral, like "no P/E"). `_peUnreliable` withholding and the
  Piotroski value-trap guard (which reads the P/E step) stay. Financials keep the P/E bands.
- S2 point range = the yield block's full range −6…+12 (yield-trap −6 … high yield with FCF cover +12); every sector; no dividend
  yield → no SHY → no yield step (as today for a missing yield).
- V3 range = the net-margin bands −14…+14; GP/A = TTM gross profit ÷ total assets of the newest balance sheet; stocks without gross
  profit keep the net-margin bands; the cyclical Net Margin withholding stays.
- S3c: momentum component = round((1 − s) × 12-1 momentum score + s × 100 × SUE percentile); no momentum → none (as today).
- SUE: the newest change is included in the up-to-8 changes (sample s.d., n − 1); EPS = common net income ÷ that period's share
  count on the share-factor timeline's basis (listed splits / bonus issues removed, rights issues kept).
- Net share change: newest share count vs the count 330–460 days earlier on the share-factor basis; a remaining rise ≥ 15 % counts
  as dilution only when equity grew by ≥ 30 % of what the new shares imply beyond retained profit (rights issue), else it is an
  unlisted bonus issue → n/a (0 in SHY). Debt "12 months earlier" = the balance sheet 330–460 days before the newest one.
- V1 volatility = annualized s.d. of daily returns of the repaired close series over 365 days (≥ 120 returns). S4 / V1 / V2 / S3b
  keep the card's keep rule; S4 cash until half of the universe has the composite and the 6-month return (from the first month here).

Coverage (share of ranked stock-months with a value, H1 / H2): SUE 22.8 / 87.9 % · GP/A 72.5 / 83.8 % · EVY 60.0 / 77.7 % · SHY 75.1 / 77.4 % · volatility 80.9 / 93.0 % · 6-m return 95.0 / 96.5 %.

## Rule B — score changes (S1, S2, S3c, V3)
Pass = Combined IC 3 m and 12 m not lower in either half AND card Main / card All CAGR not lower in either half AND card Main DD ≤ base + 2.

| candidate | IC3 H1 | IC3 H2 | IC12 H1 | IC12 H2 | Main CAGR (H1/H2) | Main DD | All CAGR (H1/H2) | t Main / All | points failed | verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 0.1489 | 0.1324 | 0.1163 | 0.2087 | 12.4 (21.4/4.8) | 21.2 | 12.5 (26.2/1.2) | — | — | — |
| S1 EVY in the P/E slot (primary) | 0.1489 ✓ | 0.1333 ✓ | 0.1151 ✗ | 0.2122 ✓ | 12.0 (25.4 ✓ / 1.1 ✗) | 21.1 ✓ | 10.3 (26.9 ✓ / -3.0 ✗) | -0.15 / -0.94 | ic12H1, mainH2, allH2 | fail |
| S1 range × 0.6 | 0.1491 ✓ | 0.1326 ✓ | 0.1144 ✗ | 0.2098 ✓ | 13.2 (26.2 ✓ / 2.5 ✗) | 19.6 ✓ | 10.6 (26.2 ✓ / -1.9 ✗) | 0.31 / -0.68 | ic12H1, mainH2, allH2 | fail |
| S1 range × 1.4 | 0.1496 ✓ | 0.1335 ✓ | 0.1164 ✓ | 0.2143 ✓ | 11.8 (23.1 ✓ / 2.4 ✗) | 21.1 ✓ | 11.1 (23.5 ✗ / 0.9 ✗) | -0.12 / -0.58 | mainH2, allH1, allH2 | fail |
| S1 alt. EBITDA ÷ EV (report only) | 0.1477 ✗ | 0.1322 ✗ | 0.1123 ✗ | 0.2103 ✓ | 13.2 (27.0 ✓ / 1.9 ✗) | 17.3 ✓ | 9.9 (24.8 ✗ / -2.1 ✗) | 0.40 / -1.13 | ic3H1, ic3H2, ic12H1, mainH2, allH1, allH2 | fail |
| S2 SHY in the yield slot (primary) | 0.1471 ✗ | 0.1339 ✓ | 0.1141 ✗ | 0.2113 ✓ | 10.8 (22.5 ✓ / 1.1 ✗) | 20.8 ✓ | 10.2 (24.5 ✗ / -1.4 ✗) | -0.69 / -1.33 | ic3H1, ic12H1, mainH2, allH1, allH2 | fail |
| S2 range × 0.6 | 0.1484 ✗ | 0.1324 ✓ | 0.1158 ✗ | 0.2091 ✓ | 9.5 (20.3 ✗ / 0.4 ✗) | 19.1 ✓ | 10.0 (22.8 ✗ / -0.6 ✗) | -1.74 / -1.50 | ic3H1, ic12H1, mainH1, mainH2, allH1, allH2 | fail |
| S2 range × 1.4 | 0.1456 ✗ | 0.1348 ✓ | 0.1115 ✗ | 0.2128 ✓ | 10.4 (23.3 ✓ / -0.3 ✗) | 20.5 ✓ | 8.6 (22.3 ✗ / -2.6 ✗) | -0.83 / -2.04 | ic3H1, ic12H1, mainH2, allH1, allH2 | fail |
| S2 alt. net payout yield (report only) | 0.1470 ✗ | 0.1354 ✓ | 0.1140 ✗ | 0.2143 ✓ | 10.5 (23.5 ✓ / -0.1 ✗) | 20.8 ✓ | 10.0 (23.2 ✗ / -0.8 ✗) | -0.70 / -1.32 | ic3H1, ic12H1, mainH2, allH1, allH2 | fail |
| V3 GP/A in the margin slot (primary) | 0.1531 ✓ | 0.1299 ✗ | 0.1220 ✓ | 0.2062 ✗ | 11.8 (24.9 ✓ / 1.0 ✗) | 18.9 ✓ | 10.1 (21.8 ✗ / 0.4 ✗) | -0.17 / -1.01 | ic3H2, ic12H2, mainH2, allH1, allH2 | fail |
| V3 range × 0.6 | 0.1525 ✓ | 0.1302 ✗ | 0.1219 ✓ | 0.2059 ✗ | 10.5 (21.1 ✗ / 1.7 ✗) | 21.1 ✓ | 8.4 (19.6 ✗ / -0.9 ✗) | -0.70 / -1.62 | ic3H2, ic12H2, mainH1, mainH2, allH1, allH2 | fail |
| V3 range × 1.4 | 0.1530 ✓ | 0.1290 ✗ | 0.1223 ✓ | 0.2061 ✗ | 9.3 (21.7 ✓ / -1.0 ✗) | 19.3 ✓ | 8.3 (19.4 ✗ / -0.9 ✗) | -1.16 / -1.67 | ic3H2, ic12H2, mainH2, allH1, allH2 | fail |
| S3c momentum + SUE ½ (primary) | 0.1507 ✓ | 0.1427 ✓ | 0.1230 ✓ | 0.2338 ✓ | 7.9 (19.8 ✗ / -1.9 ✗) | 21.2 ✓ | 9.7 (23.3 ✗ / -1.5 ✗) | -1.62 / -1.11 | mainH1, mainH2, allH1, allH2 | fail |
| S3c SUE share ⅓ | 0.1506 ✓ | 0.1409 ✓ | 0.1211 ✓ | 0.2273 ✓ | 7.0 (20.0 ✗ / -3.7 ✗) | 21.2 ✓ | 9.8 (24.7 ✗ / -2.3 ✗) | -2.32 / -1.14 | mainH1, mainH2, allH1, allH2 | fail |
| S3c SUE share ⅔ | 0.1510 ✓ | 0.1420 ✓ | 0.1242 ✓ | 0.2364 ✓ | 9.2 (20.3 ✗ / -0.0 ✗) | 21.2 ✓ | 10.9 (24.0 ✗ / 0.1 ✗) | -1.24 / -0.63 | mainH1, mainH2, allH1, allH2 | fail |

## Rule A — SUE as a stand-alone factor (S3a, report only — never adopted on its own)
IC 3 m: all 0.1150, H1 0.2227, H2 0.0871, overlap-adjusted t 3.91 (34 months with ≥ 20 stocks) · IC 12 m: all 0.1276, H1 0.1718,
H2 0.1103, t_adj 2.47 → **passes Rule A** (IC > 0 in both halves at 3 and 12 m, t_adj ≥ 2). Note: SUE needs ≥ 4 year-on-year
changes (8 quarters or half-years), so it exists for few stocks early on (22.8 % of first-half stock-months, 87.9 % in the second half); a month counts only with ≥ 20 stocks.

Diagnostics, NOT pre-registered as Rule A candidates (information only; same IC method, raw metric, higher = better, volatility
negated): evy IC3 0.0994/0.0975 (t_adj 3.16), IC12 0.1175/0.2242 · shy IC3 -0.0016/0.1237 (t_adj 2.03), IC12 -0.0713/0.2084 · npy IC3 -0.0186/0.1776 (t_adj 1.93), IC12 -0.0826/0.3249 · roc IC3 0.1016/0.0872 (t_adj 2.74), IC12 0.1120/0.2083 · vol IC3 -0.0299/0.1524 (t_adj 1.53), IC12 -0.0732/0.3009 · ret6 IC3 0.1423/0.0656 (t_adj 3.79), IC12 0.1548/0.1083 · rs12 IC3 0.1334/0.0836 (t_adj 2.70), IC12 0.1019/0.0680; GP/A IC3 0.1097/0.0358 (t_adj 2.81), IC12 0.0981/0.0970.
A metric can rank stocks well on its own and still not improve the Combined score / card (it overlaps with what the score already
measures) — that is what Rule B / C test.

## Rule C — card filters / options (S3b, V1, V2, S4)
Pass = card Main and card All CAGR not lower in either half AND card Main DD ≤ base + 2.

| candidate | Main CAGR | Main H1 | Main H2 | Main DD | Main invested | All CAGR | All H1 | All H2 | All DD | t Main / All | points failed | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline card | 12.4 | 21.4 | 4.8 | 21.2 | 99.0 | 12.5 | 26.2 | 1.2 | 21.2 | — | — | — |
| S3b no new buy when SUE ≤ −1 (primary) | 11.1 | 21.4 ✓ | 2.5 ✗ | 21.2 ✓ | 99.0 | 11.5 | 26.2 ✓ | -0.5 ✗ | 21.2 | -1.34 / -1.06 | mainH2, allH2 | fail |
| S3b threshold −0.5 | 10.9 | 23.7 ✓ | 0.4 ✗ | 21.2 ✓ | 99.0 | 11.4 | 26.1 ✗ | -0.5 ✗ | 21.2 | -1.12 / -1.04 | mainH2, allH1, allH2 | fail |
| S3b threshold −1.5 | 12.4 | 21.4 ✓ | 4.8 ✓ | 21.2 ✓ | 99.0 | 12.5 | 26.2 ✓ | 1.2 ✓ | 21.2 | — (identical) / — | none | PASS |
| V1 no buy in the top volatility fifth (primary) | 5.9 | 12.7 ✗ | 0.0 ✗ | 20.8 ✓ | 98.3 | 7.3 | 15.3 ✗ | 0.5 ✗ | 20.8 | -2.41 / -1.66 | mainH1, mainH2, allH1, allH2 | fail |
| V1 top quartile | 6.3 | 12.2 ✗ | 1.1 ✗ | 22.2 ✓ | 97.7 | 5.6 | 12.4 ✗ | -0.3 ✗ | 22.2 | -2.07 / -2.28 | mainH1, mainH2, allH1, allH2 | fail |
| V1 top sixth | 6.0 | 11.8 ✗ | 0.9 ✗ | 21.0 ✓ | 98.8 | 6.6 | 14.2 ✗ | 0.1 ✗ | 21.0 | -2.45 / -1.90 | mainH1, mainH2, allH1, allH2 | fail |
| V2 buy rank ≤ 12, keep ≤ 25 (primary) | 10.3 | 20.3 ✗ | 1.8 ✗ | 15.6 ✓ | 89.5 | 10.7 | 22.7 ✗ | 0.7 ✗ | 15.6 | -0.89 / -0.96 | mainH1, mainH2, allH1, allH2 | fail |
| V2 buy rank ≤ 10 | 7.9 | 15.5 ✗ | 1.4 ✗ | 16.1 ✓ | 87.9 | 7.6 | 16.4 ✗ | 0.2 ✗ | 16.1 | -1.72 / -1.95 | mainH1, mainH2, allH1, allH2 | fail |
| V2 buy rank ≤ 15 | 11.1 | 22.4 ✓ | 1.7 ✗ | 15.1 ✓ | 92.5 | 10.3 | 22.6 ✗ | 0.1 ✗ | 15.1 | -0.82 / -1.19 | mainH2, allH1, allH2 | fail |
| S4 Trending Value, cheapest 30 % (primary) | 10.6 | 20.3 ✗ | 2.4 ✗ | 28.5 ✗ | 99.5 | 10.8 | 18.2 ✗ | 4.3 ✓ | 30.7 | -0.16 / -0.27 | mainH1, mainH2, allH1, mainDD | fail |
| S4 cheapest 20 % | 5.4 | 12.8 ✗ | -1.0 ✗ | 26.1 ✗ | 97.5 | 7.3 | 12.5 ✗ | 2.8 ✓ | 26.1 | -1.21 / -1.15 | mainH1, mainH2, allH1, mainDD | fail |
| S4 cheapest 40 % | 14.5 | 24.7 ✓ | 5.8 ✓ | 30.1 ✗ | 99.8 | 15.0 | 23.0 ✗ | 8.1 ✓ | 32.7 | 0.50 / 0.43 | allH1, mainDD | fail |

## Robustness step (adopt only if the PRIMARY and BOTH perturbations pass)
- **S1 EVY**: primary fail; perturbations range × 0.6 fail, range × 1.4 fail; alternative (report only) fail → **not adopted**.
- **S2 shareholder yield**: primary fail; perturbations range × 0.6 fail, range × 1.4 fail; alternative (report only) fail → **not adopted**.
- **S3b SUE buy filter**: primary fail; perturbations threshold −0.5 fail, threshold −1.5 PASS → **not adopted**.
- **S3c SUE in the momentum slot**: primary fail; perturbations SUE share ⅓ fail, SUE share ⅔ fail → **not adopted**.
- **S4 Trending Value card option**: primary fail; perturbations cheapest 20 % fail, cheapest 40 % fail → **not adopted**.
- **V1 avoid the wildest fifth**: primary fail; perturbations top quartile fail, top sixth fail → **not adopted**.
- **V2 buy/hold spread**: primary fail; perturbations buy rank ≤ 10 fail, buy rank ≤ 15 fail → **not adopted**.
- **V3 gross profitability**: primary fail; perturbations range × 0.6 fail, range × 1.4 fail → **not adopted**.

The only "PASS" line, S3b at −1.5, is not an edge: it never blocked a single card buy — the portfolio is identical to the baseline in
every month (paired monthly t undefined, card Main by year 2022 -16.8 % · 2023 63.1 % · 2024 29.0 % · 2025 5.1 % · 2026 -5.8 % = baseline). Its primary (−1) fails.

## Verdict
**Nothing passes — nothing is adopted.** The Combined score and the 📋 Strategy card stay exactly as they are. Notable:
- S3c (SUE in the momentum slot) RAISED the Combined IC in all four cells (3 m 0.1507/0.1427, 12 m 0.1230/0.2338 vs base) yet LOWERED
  both cards in both halves (Main 7.9 %, All 9.7 %; paired t -1.62 / -1.11) — better average ranking, worse top-25 picks; the rule judges the card.
- S4 at cheapest 40 % beat the card on CAGR (Main 14.5 % (24.7/5.8), All 15.0 %; t 0.50 / 0.43) but with a much deeper worst fall (Main 30.1 % vs
  21.2 %) and a lower All first half; the primary 30 % and the 20 % version are worse. Card Main by year at 40 %: 2022 -28.4 % · 2023 69.0 % · 2024 52.4 % · 2025 4.8 % · 2026 -2.2 %.
- S1 at × 0.6 lifted card Main (13.2 %) but cut card All in the second half (-1.9 %) and 12 m IC H1 — no consistent edge.
- V1 (avoid high volatility) and V2 (stricter buy rank) were clearly worse (paired t down to −2.4): the buys they block — the most
  volatile stocks / ranks 13–25 — included much of what the card earned in this sample.

## Permanent guru lab rows (information, production engine — `res.lab` group `guru`)
Main Market, 10 slots of 1/10, monthly, kept while in the rule's top 25, NO 200-day check, cash before the first month with data.

| row | CAGR | H1 | H2 | max DD | turnover | avg invested | avg holdings | cash months | from | CAGR from then |
|---|---|---|---|---|---|---|---|---|---|---|
| top10 | 4.5 | 14.6 | -3.9 | 23.1 | 26.1 | 100.0 | 10.0 | 0 | — | — |
| hold65t200 | 12.5 | 26.2 | 1.2 | 21.2 | 16.4 | 99.0 | 9.9 | 0 | — | — |
| hold65t200Main | 12.4 | 21.4 | 4.8 | 21.2 | 15.7 | 99.0 | 9.9 | 0 | — | — |
| hold65t200cMain | 16.8 | 27.9 | 7.5 | 12.6 | 14.7 | 91.9 | 9.2 | 0 | — | — |
| guruAcq | 7.5 | 19.9 | -2.8 | 19.5 | 6.4 | 86.0 | 8.6 | 8 | 2022-11-30 | 8.7 |
| guruMagic | 7.7 | 20.2 | -2.7 | 18.2 | 6.6 | 84.2 | 8.4 | 9 | 2022-12-29 | 9.2 |
| guruTV | 14.1 | 30.1 | 1.2 | 27.4 | 12.9 | 100.0 | 10.0 | 0 | 2022-03-31 | 14.1 |
| guruShy | -6.1 | -1.9 | -9.8 | 27.9 | 13.2 | 100.0 | 10.0 | 0 | 2022-03-31 | -6.1 |
| guruCons | -0.0 | 0.5 | -0.5 | 12.2 | 9.8 | 94.7 | 9.5 | 3 | 2022-06-30 | -0.0 |
| guruGraham | -2.6 | -2.5 | -2.6 | 14.9 | 3.2 | 57.9 | 5.8 | 24 | 2024-03-31 | -4.5 |
| guruCanslim | -3.0 | 0.0 | -5.7 | 13.6 | 7.0 | 10.2 | 1.0 | 50 | 2025-04-30 | -8.5 |
| tvCard | 10.8 | 18.2 | 4.3 | 30.7 | 13.0 | 99.7 | 10.0 | 0 | 2022-03-31 | 10.8 |
| tvCardMain | 10.6 | 20.3 | 2.4 | 28.5 | 13.2 | 99.5 | 9.9 | 0 | 2022-03-31 | 10.6 |

(top10 / hold65t200 / hold65t200Main / hold65t200cMain shown for comparison.) Graham needs 3+ fiscal years (from 2024-03), CAN SLIM 4
fiscal years (from 2025-04; cash while TASI is below its 200-day average — invested 10 % of the time). Shareholder yield was the
weakest rule here; Trending Value the strongest pure rule but with a 27 % worst fall. None of these rows feeds the score or the card.
