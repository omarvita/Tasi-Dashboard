# One "Fundamentals" score — RESULTS (pre-registration: `scripts/lab/fundamentals_prereg.md`)

Run 2026-12-17 on the committed data (market snapshot of 2026-12-17, statements snapshot of the last weekly run), page code at
commit 2125433 = the pre-registration commit + `scoreFundamentals` (pure, not wired; signals builder old vs new page 292/292 stocks identical).
Lab: `NODE_PATH=$(npm root -g) node scripts/lab/method_lab.cjs --port 8990 --variant scripts/lab/fundamentals_test.js --out <out.json>` (~25 s),
report: `node scripts/lab/fundamentals_report.cjs <out.json> scripts/lab/fundamentals_results.md <commit>`.
57 month-ends 2022-03-31 → 2026-11-30 (returns to the latest close), halves split 2024-06-30, 0.155 % per side, point-in-time statements.

## Self-checks
- Engine self-checks of the run: ic ✓ · dividends ✓ · lookahead ✓ · beta ✓ · combined ✓ · momentum ✓. The look-ahead audit re-derived all seven candidate
  scores (extra factors FS_*) from data cut at the audit dates — 0 differences.
- Inside the engine's date scoring, the recomputed scoreFundamental / scoreBuffett equal the engine's components on 15,954 clone-scorings (0 differences; incl. the audit dates).
- Baseline card = the engine's own lab rows: hold65t200Main 12.3 % (21.4/4.6) DD 21.2, hold65t200 12.4 % (26.2/1.2) — identical to the table below.

### E parity (FIRST self-check, before R1 / R2)
Mode E (unrounded (25 F + 10 B)/35 in the Fundamental slot, Buffett null, weights 35/0/0/25/15/25) against the engine's Combined on every scored stock-month (14,415):
- With the engine's own blend arithmetic (`_btCombinedFast` ≡ `_combinedWith`: float sum, `Math.round`): **52 differences** — every one at an exact .5
  (599 stock-months sit exactly on a .5 in exact arithmetic). CAUSE: the two float sums differ by ~1e-14 — 0.35 × E vs 0.25 × F + 0.1 × B —
  and at an exact .5 that noise decides the rounding; it happens even with an integer E, e.g.:
  2360.SR 2022-07-31: F 37, B 33, E 35.8571, exact mean 27.5 → engine 28, E blend 27.
  2001.SR 2022-09-29: F 58, B 61, E 58.8571, exact mean 61.5 → engine 62, E blend 61.
  1302.SR 2022-09-29: F 73, B 61, E 69.5714, exact mean 62.5 → engine 63, E blend 62.
  1302.SR 2022-10-31: F 68, B 61, E 66, exact mean 60.5 → engine 61, E blend 60.
- FIX (lab): round the weighted mean with the tie decided as exact arithmetic does — `Math.round(s / tw + 1e-9)` (non-ties lie ≥ 0.01 from a
  boundary: integer components, weights in 1 % steps, E in 1/35 steps). This blend reproduces the engine's Combined on all 14,415 stock-months
  (0 differences — production already rounds every exact .5 up) AND gives E = today's Combined on all 14,415 (**0 differences**).
  Live today: 291 stocks, 0 differences for today's Combined with this blend; E ≡ today on all of them (the plain float blend would change 2 of 291, measured
  on data/signals.json). Every candidate below is evaluated with this same blend.
- E's card, IC and ranks equal the baseline exactly: ✓ (Combined changed on 0 stock-months).

## Baseline (production: Fundamental 25 + Buffett 10)
| | CAGR | H1 | H2 | max DD |
|---|---|---|---|---|
| card Main (hold65t200Main) | 12.3 | 21.4 | 4.6 | 21.2 |
| card All (hold65t200) | 12.4 | 26.2 | 1.2 | 21.2 |

Combined rank IC: 3 m H1 0.1489 · H2 0.1324; 12 m H1 0.1163 · H2 0.2087.

## Candidates — Rule B (pre-registered)
Pass = Combined IC 3 m and 12 m not lower in either half AND card Main / card All CAGR not lower in either half AND card Main max drawdown
not worse by more than 2 pts. A candidate family passes only if its primary AND both perturbations (cross-scale factor × 0.6 / × 1.4) pass.
All comparisons on unrounded values.

| candidate | IC3 H1 | IC3 H2 | IC12 H1 | IC12 H2 | card Main CAGR (H1/H2) | Main DD | card All CAGR (H1/H2) | paired t Main / All | Combined changed | Main top-25 overlap | points failed | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 0.1489 | 0.1324 | 0.1163 | 0.2087 | 12.3 (21.4/4.6) | 21.2 | 12.4 (26.2/1.2) | — | — | 25 | — | — |
| R1 Fundamental-led | 0.1543 | 0.1267 | 0.1274 | 0.1980 | 9.7 (23.0/-1.1) | 21.9 | 9.7 (22.7/-1.0) | -0.78 / -1.09 | 71 % | 23.3 | IC3 H2, IC12 H2, Main H2, All H1, All H2 | FAIL |
| R1 × 0.6 | 0.1533 | 0.1281 | 0.1249 | 0.2006 | 10.1 (21.5/0.6) | 20.0 | 11.1 (24.4/0.2) | -0.64 / -0.62 | 65 % | 23.7 | IC3 H2, IC12 H2, Main H2, All H1, All H2 | FAIL |
| R1 × 1.4 | 0.1547 | 0.1257 | 0.1285 | 0.1969 | 10.9 (24.2/-0.0) | 22.8 | 9.8 (25.0/-2.5) | -0.30 / -1.12 | 76 % | 22.8 | IC3 H2, IC12 H2, Main H2, All H1, All H2 | FAIL |
| R2 Buffett-led | 0.1393 | 0.1352 | 0.1046 | 0.2142 | 10.6 (22.5/0.8) | 23.7 | 10.1 (21.2/0.9) | -0.49 / -0.87 | 81 % | 21.5 | IC3 H1, IC12 H1, Main H2, All H1, All H2, Main DD | FAIL |
| R2 × 0.6 | 0.1406 | 0.1356 | 0.1047 | 0.2150 | 11.2 (24.6/0.3) | 22.0 | 12.7 (24.6/2.9) | -0.27 / 0.04 | 85 % | 21.5 | IC3 H1, IC12 H1, Main H2, All H1 | FAIL |
| R2 × 1.4 | 0.1394 | 0.1343 | 0.1043 | 0.2110 | 9.0 (18.2/1.2) | 24.5 | 7.8 (17.1/-0.1) | -1.06 / -1.78 | 79 % | 21.5 | IC3 H1, IC12 H1, Main H1, Main H2, All H1, All H2, Main DD | FAIL |
| E exact merge | 0.1489 | 0.1324 | 0.1163 | 0.2087 | 12.3 (21.4/4.6) | 21.2 | 12.4 (26.2/1.2) | — / — | 0 % | 25.0 | — | pass |

Family verdicts: R1 FAILS · R2 FAILS.
No near-miss: the smallest IC shortfall of any failed point is 0.0043 (R1 × 0.6 IC3 H2); the smallest CAGR / drawdown shortfall 0.3 pts (R2 Buffett-led All H2).

## DECISION (fixed order R1 → R2 → E): **E**
Neither rebuilt list passes (both lower the second half on both cards; R1 also the 3- and 12-month Combined IC in the second half, R2 in the
first half), so the pre-registered fallback applies: ONE "Fundamentals" component = (25 × Fundamental + 10 × Buffett) ÷ 35, unrounded,
weight 35, Buffett 0 — the same Combined score, ranks, signals, card and backtest as today, with one criteria list for the display
(each idea once: the two scores' steps of the same idea merged).

### Adopted (E exact merge) — paired monthly t vs baseline and card Main by year
Paired monthly t (card Main / card All): — / — — undefined: every monthly return is identical to the baseline (all differences 0).

| year | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|
| card Main, E exact merge | -16.8 % | 63.1 % | 29.0 % | 5.1 % | -6.2 % |
| card Main, baseline | -16.8 % | 63.1 % | 29.0 % | 5.1 % | -6.2 % |

(Year = calendar year of the rebalance month-end; 2026 to the latest close.) For comparison, card Main by year of the rebuilt lists:

| candidate | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|
| R1 Fundamental-led | -18.9 % | 63.9 % | 31.1 % | -1.8 % | -9.4 % |
| R2 Buffett-led | -18.7 % | 61.9 % | 27.4 % | 7.4 % | -10.5 % |

## The component itself — rank IC of the Fundamentals score vs today's Fundamental and Buffett components (same stock-months)
| component | 3 m all | 3 m H1 | 3 m H2 | 12 m all | 12 m H1 | 12 m H2 |
|---|---|---|---|---|---|---|
| Fundamental (today, weight 25) | 0.1187 | 0.1067 | 0.1306 | 0.1385 | 0.0741 | 0.2350 |
| Buffett (today, weight 10) | 0.1106 | 0.0832 | 0.1380 | 0.1261 | 0.0424 | 0.2517 |
| Fundamentals R1 Fundamental-led | 0.1227 | 0.1189 | 0.1266 | 0.1502 | 0.0940 | 0.2344 |
| Fundamentals R1 × 0.6 | 0.1215 | 0.1139 | 0.1290 | 0.1460 | 0.0863 | 0.2356 |
| Fundamentals R1 × 1.4 | 0.1219 | 0.1205 | 0.1233 | 0.1521 | 0.0993 | 0.2314 |
| Fundamentals R2 Buffett-led | 0.1104 | 0.0837 | 0.1372 | 0.1261 | 0.0437 | 0.2497 |
| Fundamentals R2 × 0.6 | 0.1108 | 0.0838 | 0.1378 | 0.1257 | 0.0425 | 0.2505 |
| Fundamentals R2 × 1.4 | 0.1104 | 0.0839 | 0.1369 | 0.1247 | 0.0428 | 0.2475 |
| Fundamentals E exact merge | 0.1192 | 0.1025 | 0.1358 | 0.1388 | 0.0677 | 0.2455 |

Reading: R1 is the best SINGLE component in the first half (3 m 0.1189 vs Fundamental 0.1067; 12 m 0.0940 vs 0.0741) but in the second half it
trails Fundamental at 3 m (0.1266 vs 0.1306) and the exact merge E (3 m 0.1358, 12 m 0.2455 vs R1 0.2344): the ideas both scores
rate (P/E, P/B, ROE, margin, leverage, FCF, dividends, revenue growth) scored on BOTH band sets carried second-half information that one
band set does not, and the card follows the second half. R2 is Buffett's component almost unchanged (the guard adds −5.3…+1.8 score points)
and weak in the first half (3 m 0.0837, 12 m 0.0437).

## Live effect today (information; signals / card unchanged by this study)
291 ranked stocks. Today's Combined reproduced by the tie-exact blend on all of them (0 differences).
- R1 Fundamental-led: Combined changes on 189 stocks (mean |Δ| 0.94, max 3), signal zone changes 11; Main top 25 in — / out —.
- R2 Buffett-led: Combined changes on 243 stocks (mean |Δ| 1.82, max 6), signal zone changes 25; Main top 25 in 7205.SR 7020.SR 1080.SR / out 8280.SR 3010.SR 4347.SR.
- E exact merge: Combined changes on 0 stocks (mean |Δ| 0.00, max 0), signal zone changes 0; Main top 25 in — / out —.

## Implementation details fixed before the run (where the pre-registration left a choice)
- `scoreFundamentals(d, mode, {f})` CALLS scoreFundamental / scoreBuffett and only picks / scales their steps (no band logic copied):
  R1 = every Fundamental step + the Buffett steps of Liquidity, Earnings Growth, Earnings Consistency (book), Depreciation (book) at
  their points × 212/260 × f (scaled points NOT rounded); points = 50 + Σ, normalised over [−50 + Σ added minima, 162 + Σ added maxima]
  (f = 1: −75.28 … 184.02), rounded and clamped 0–100 like production. R2 = every Buffett step + the Fundamental Piotroski / value-trap
  step × 260/212 × f (the guard keeps reading the stock's FUNDAMENTAL P/E + P/B points — the guard as it is in production); points =
  25 + Σ over [−100 − 12 × 1.226, 160 + 4 × 1.226] = −114.72 … 164.91.
- Added criteria ranges read from the bands (pinned by tests/fundamentals.test.mjs): Liquidity −10…+7, Earnings Growth −15…+10 (no figure →
  no step), Earnings Consistency −3…+5, Depreciation −3…+5 (`_BOOK_POINTS`), Piotroski / value-trap guard −12…+4. The base ranges are the
  production normalisation anchors (−50…162 / −100…160).
- Candidate weights = the pre-registered migration applied to `_DEFAULT_SCORE_WEIGHTS` (Buffett's 10 added to Fundamental's 25) and
  normalised like normalizeScoreWeights → [0.35, 0, 0, 0.25, 0.15, 0.25]; Buffett component null. A stock whose engine Fundamental is null
  (not scored) stays unscored. Ranking, card, ICs, costs and halves are the engine's (same functions as scripts/lab/guru_tests.js).
- "Not lower" / "not worse" compare unrounded values; DD rule = candidate Main max drawdown ≤ baseline + 0.02.

## What wiring E into production needs (next agent)
- The Combined blend must round exact ties like exact arithmetic (as in this lab): `_combinedWith`, `_btCombinedFast`, the signals lib
  `combinedFrom` (scripts/lib/signals_diff.mjs — the builder refuses to publish when Combined is not reproduced) and the app's
  personalise (app/alerts_core.mjs). Proven a no-op for today's Combined on all 14,415 backtest stock-months and all 291 live stocks; without it
  52 stock-months (0.4 %) and 2 live stocks would read 1 point lower.
- d.fundamental = scoreFundamentals(d, 'E').score UNROUNDED inside the blend (display scoreRounded); d.buffett no longer a weighted
  component (crit flags still from scoreBuffett for the 12 Buffett boxes and the moat badge); stored weights migrate fundamental += buffett,
  buffett = 0 (a stored 25/…/10 becomes 35/…/0); the backtest's weight object then reads 35/0 by itself.
