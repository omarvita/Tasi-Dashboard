# Missed risers and wrong buys: results (2026-12-31; definitions: misses_prereg.md, tests: misses_tests_prereg.md)

Reproduce: `node scripts/lab/method_lab.cjs --port N --variant scripts/lab/misses_fix.js,scripts/lab/misses.js --out d1.json` → `node scripts/lab/misses_report.cjs d1.json rep.json`.
Main Market, 57 month-ends 2022-03 → 2026-11, today's rules on what was known then, 11,035 stock-months with a full 12 months. Prices repaired (D1 below); without the repair
the counts are the same.

## What happened 12 months after a score
| Combined | rose ≥ 50 % | fell ≥ 25 % | median | against the market (H1 / H2) |
|---|---|---|---|---|
| all | 8.1 % | 21.6 % | −7.7 % | 0 |
| < 45 | 6.8 | 24.8 | −10.8 | −3.7 (−3.3 / −4.2) |
| 45–64 | 9.1 | 19.9 | −5.9 | +1.5 (2.0 / 0.9) |
| 65–74 | 8.5 | 17.3 | −2.7 | +6.9 (4.6 / 8.5) |
| ≥ 75 | 9.6 | 10.8 | +2.0 | +14.9 (15.4 / 14.7) |
| Main top 25 above the 200-day | 14.9 | 14.3 | +3.5 | +12.9 (10.9 / 15.8) |
| the same, also above the cloud | 18.8 | 12.8 | +8.0 | +17.6 (16.3 / 19.8) |

**Risers:** 136 episodes, 22 rated ≥ 65 within 3 months (16 %; any stock by chance 13.8 %), 114 missed, 21 of those a Buy in months 4–11. At the start 36 lost money, 42 had P/E > 25; later 54 grew
their profit, 26 went from loss to profit, 6 lost less, 27 had no profit reason. 91 began in 2022–23 (PEG was unmeasurable = 50 for every stock until mid-2023, still for ~54 % of Main stocks).
**Wrong buys:** 61 (15 held by the card around the start). Profit fell 32, already losing 1, profit held but market ≤ −10 % 24, only the P/E 4; market ≤ −10 % in 53; median 23 pts worse than the market.
**Live signals of 4 Dec → 31 Dec 2026** (226 Main stocks): all −5.6 %, ≥ 65 −4.8 %, 45–64 −5.4 %, < 45 −6.7 %; 4 stocks ≥ +10 %, one of them a Buy. Too short to judge.

## Warning signs among Buys (group with the sign − group without, monthly averages; nine signs tried)
| Sign | 3 m (t) | 12 m (t) | H1 / H2 | fell ≥ 25 %: with vs without, H1 · H2 |
|---|---|---|---|---|
| newest quarter's profit below a year earlier | −4.3 (−2.5) | −13.2 (−4.4) | −10 / −15 | 2 vs 9 · 30 vs 22 % |
| below the cloud | −3.0 (−2.9) | −12.5 (−4.0) | −16 / −8 | 6 vs 7 · 24 vs 19 |
| below the 200-day | −3.1 (−1.5) | −9.2 (−2.3) | −12 / −7 | 1 vs 8 · 22 vs 24 |
| profit ≥ 2× usual or one-off | −3.4 (−2.2) | −13.2 (−1.2) | −31 / +10 | 22 vs 4 · 32 vs 20 |
| insurer | −3.6 (−1.8) | −16.2 (−1.6) | +4 / −29 | 24 vs 4 · 63 vs 19 |

Not signs: small size, fair value below the price, P/E > 20, up > 60 % in a year. Loss-makers whose newest quarter is a profit: +6.3 / −5.6 against the market (not stable).

## Tests
| | card Main (H1 / H2) | card All (H1 / H2) | Combined IC 3 m H1/H2 · 12 m H1/H2 | verdict |
|---|---|---|---|---|
| today | 11.1 (21.8 / 2.3) | 12.0 (26.6 / 0.3) | .1475/.1313 · .1145/.2088 | |
| **D1** placeholder days out | 10.9 (24.2 / 0.2) | 10.1 (26.3 / −2.7) | .1377/.1324 · .1044/.2104 | **FAILED** (H2 −2.1 / −3.0; IC 12 m H1 −0.0101) |
| P1 PEG left out when not measurable | 7.7 (20.4 / −2.5) | 8.8 (23.2 / −2.7) | .1416/.1329 · .1084/.2094 | failed |
| Q1 no purchase when the quarter's profit is down | 8.0 (21.2 / −2.6) | 10.0 (25.2 / −2.1) | – | failed (t −1.9; −10 % and −25 % too) |
| I1 insurers on average profit | 11.4 (20.0 / 4.2) | 9.4 (21.4 / −0.2) | .1344/.1367 · .1075/.2295 | failed (H1) |

P1, Q1, I1 are on repaired data. Thresholds 25 % and 45 % for D1 give the same days within one (identical cards).

**D1, the fault.** 54 days (first 2021-06-27, last 2026-09-06): Yahoo repeats an older close for ≥ 30 % of the stocks, mostly with volume 0, while the index moved. 11,613 points. The next day's two-session move, when beyond
the daily limit, is taken for a corporate action and counted as 0 %: "actions" 144 → 78 with the repair. The old picks on repaired prices: Main 10.1 (19.4 / 2.4), so the new picks differ by paired t +0.46 (Main), −0.55 (All):
no evidence that the repaired scores choose worse; the old total simply contained moves that never happened that way. Realistic (statements +30 days): Main 8.6 (14.1 / 4.2) → 7.3 (14.5 / 1.7), with the cloud 9.6 (20.2 / 1.6) → 9.5 (22.5 / −0.3).
Scores of 31 Dec: 38 of 292 change, 3 by ≥ 2 points (4040 61 → 68, 4328 50 → 46, 4325 64 → 66), top 25 the same; one stock with a short history (1324) falls below 200 closes and loses its 200-day reading (to solve when it is built:
count the removed days). Switched on by the owner the same day (v20261231d, as on 2026-12-22 with the missing days): correct data although the backtest reads lower.

## Limits
Reasons come from stored prices and statements, not news. Only stocks listed today. Ideas and tests share the same 57 months; 12-month windows overlap.
