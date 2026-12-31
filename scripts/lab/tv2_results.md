# Trending Value on the repaired prices — RESULTS (marks: `tv2_prereg.md`, committed before the run; 2026-12-31)
`run_backtest.mjs` on three copies of the page of v20261231d (`cheap` 0.2 / 0.3 / 0.4 in `tvPick`, the rows added to `_BT_REAL.ids`); the card's rows equal the published ones exactly.
CAGR % (first half / later half), worst fall; t = paired monthly against the card of the same market; late = next-day close, 0.4 % per side, reports 30 days later.

| rule | headline | fall | t | late | late fall |
|---|---|---|---|---|---|
| card Main / card All | 10.9 (24.2 / 0.2) / 10.1 (26.3 / −2.7) | 23.0 | — | 7.2 (14.4 / 1.7) / 6.2 (16.6 / −1.7) | 24.0 |
| card Main + cloud | 13.9 (25.9 / 4.2) | 14.9 | — | 9.4 (22.4 / −0.3) | 12.9 |
| 30 %: with 200-day check, Main / All | 13.2 (24.8 / 3.8) / 14.7 (30.7 / 2.0) | 24.6 | 0.44 / 0.87 | 10.3 (25.6 / −0.8) / 9.2 (25.6 / −2.8) | 21.7 |
| 20 %: with 200-day check, Main / All | 13.0 (30.7 / −0.7) / 13.8 (30.7 / 0.6) | 22.3 | 0.40 / 0.74 | 5.1 (14.0 / −1.7) / 6.0 (14.0 / −0.1) | 22.2 |
| 40 %: with 200-day check, Main / All | 17.5 (27.0 / 9.7) / 14.1 (24.8 / 5.4) | 28.7 | 1.17 / 0.80 | 9.8 (20.4 / 1.8) / 8.1 (20.4 / −1.2) | 23.5 |
| pure rule Main (the row the owner saw), 20 / 30 / 40 % | 10.1 / 16.5 (32.6 / 3.8) / 19.7 | 22.3 / 24.2 / 27.7 | −0.14 / 1.03 / 1.51 | 9.1 / 10.9 (29.5 / −2.4) / 13.5 | 22.0 / 24.1 / 22.6 |

Year by year, pure 30 %: 2022 −22.7 · 2023 +82.7 · 2024 +45.5 · 2025 +2.7 · 2026 −2.0. Card Main: −19.5 · +64.4 · +24.5 · −1.5 · +0.8.

**Verdict: not adopted.** The 30 % version now passes Rule C (it failed on 2026-12-16), but both neighbours fail (20 %: Main later half lower; 40 %: All first half lower, worst fall +5.7 pts) and t 0.44 is far from 2.5.
It is the best candidate among the fund-manager rules: look at it again when the freeze ends (2027-12-22), on the months after December 2026.
