# Refill missing trading days — RESULTS (pre-registration: `closes_refill_prereg.md`, committed before the run)
Run 2026-12-22, same page, old vs refilled snapshot: 6,158 days of 285 stocks added (1.9 % of all), 0 refused by the neighbour check.

| | card Main (H1 / H2) | card All (H1 / H2) | IC 3 m H1 / H2 | IC 12 m H1 / H2 | max fall |
|---|---|---|---|---|---|
| as stored | 12.4 (21.4 / 4.9) | 12.4 (26.2 / 1.1) | .1490 / .1320 | .1163 / .2080 | 21.2 |
| refilled | 11.4 (21.8 / 2.8) | 12.5 (26.6 / 1.0) | .1475 / .1311 | .1149 / .2087 | 21.2 |

Paired t: Main −1.01, All +0.09. **FAIL** (Main second half −2.1 pts, limit 1.0; t −1.01, limit −1) → not switched on.
Live effect would be small: 25 Combined scores by a point, one signal change, same top names.

Read this honestly: the refilled prices are the more COMPLETE data, so the published later-half figure (4.9 %) is flattered by which days
happen to be missing. It is the same size as the SEC correction the same day (2.2 pts): a 10-stock rule on 57 months cannot be measured
to better than about ± 2 points a year. 
**Owner decision 2026-12-22: switched ON** — the more complete data is the more honest measure. `CLOSES_REFILL=0` switches it off.
