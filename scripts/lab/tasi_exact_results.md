# TASI history: real closes instead of estimates — results (2026-12-28; rule: tasi_exact_prereg.md)
**The data.** All known closes agree with the derived ones: 23 of 23 (days), 18 of 18 (weeks), 25 of 25 (months). Calendar: 15 Nov 2026 added, 28 May 2026 (holiday) removed; 16 Aug and 6 Sep looked like holidays in the stocks (Yahoo copied
the day before) but were trading days. 36 closes set to the real value at once, 58 still estimated between them (longest gap 9 days instead of 94).
| | before | after |
|---|---|---|
| estimates against the real close | 0.28 % middle, 1.05 % largest seen | 0.09 % middle, 9 of 10 within 0.29 % (tested on 169 known days) |
| 200-day average against TradingView's | +0.134 % | within 0.0083 % (all 29 lengths) |
The page said "typical error ±0.3 %": right for the middle day, too kind for the worst ones.
**Pass test: PASSED.** Card Main 10.79 % a year (19.87 / 2.66 in the halves) and card All 11.82 % (24.97 / 0.42) identical in every month, no IC cell lower. The realistic version of card Main reads 8.23 % instead of 8.62 % (first half the
same, second half 3.57 instead of 4.24; inside the 1-point limit). 18 of 292 scores move (17 by one point, one REIT 52 → 47), the best 25 stay the same.
