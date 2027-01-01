# Ledger of everything tried on the backtest

Why: every rule tried on the same months raises the chance that the best one is luck. Add a line for EVERY study, adopted or not.
Counts up to 2026-12-22 are the reviewer's estimate from docs/dev/HISTORY.md (full review #3); details are there.

| Until | What | Tried | Adopted |
|---|---|---|---|
| 2026-12-22 | rule and factor variants (stocks) | ~450 | hold 25/65, 200-day entry, cons + dep book rules, normalized earnings, 12-1 momentum |
| 2026-12-22 | score-weight sets | ~21,000 (+ 3,003 in every weekly backtest) | 25/0/10/25/15/25 |
| 2026-12-22 | gold / bitcoin timing | 17 rules × 144 sets × 2, 81 × 2 RSI sets | none |
| 2026-12-22 | closes_refill_prereg.md (put back 6,158 missing trading days) | 1 | failed its test (Main later half −2.1 pts), switched ON by the owner: more complete data |
| 2026-12-23 | gold3_prereg.md (gold: central-bank buying, fund flows, world tension, uncertainty, debt, money; 50 years) | 10 | none — information line only |
| 2026-12-22 | gold2_prereg.md (gold: 19 methods + 2 combinations, 50 years monthly, two eras) | 21 | none — equal monthly buying |
| 2026-12-22 | weights2_prereg.md (equal weights; search over 1,291 sets with an out-of-block check) | 1,292 | none — today's split stays |
| 2026-12-22 | earnings_quality_prereg.md (SEC P/E fix, earnings gate ×3, shipping) | 5 | SEC P/E fix only |
| 2026-12-23 | gold4_prereg.md (gold, when to buy only: daily prices 1975 → today; not a stock rule) | 35 | none — buy every month, no limit orders |
| 2026-12-23 | gold5_prereg.md (gold: 16 support / resistance signals, 2,074 combinations, 1 learning machine; buying only) | 2,091 | none — best combination since 2001 +0.3 % |
| 2026-12-23 | gold6_prereg.md (gold: 29 signs of a bad time to buy, pay half or pause, two plans) | 58 | none — caution line while below the 200-day average (information) |
| 2026-12-23 | gold7_prereg.md (gold: does the dollar index improve the forecast or the caution sign?) | 30 | none — information line on the dollar |
| 2026-12-28 | tasi_exact_prereg.md (correctness: real TASI closes from TradingView's averages instead of estimates) | 1 | **adopted** — passed (cards identical, best 25 the same); no rule changed |
| 2026-12-31 | capital_change_prereg.md (correctness: no score while a rights issue is not in the share count) | 2 | version 1 failed (All −2.5 pts, caught missing days); **version 2 adopted** (cards identical) |
| 2026-12-31 | one_basis_prereg.md (correctness: earlier prices on the new basis after a rights issue; 200-day average, cloud) | 1 | **adopted**: cards, IC and scores identical; 25 of 14,454 trend readings and 9 cloud readings changed (all from below to above), none for a stock the card would have bought |
| 2026-12-31 | misses_tests_prereg.md (from the missed-risers study: repeated-price days out; PEG left out when not measurable; no purchase when the quarter's profit is down ×3; insurers on average profit) | 8 | none passed; the price repair was switched on by the owner the same day (more correct data; realistic Main 8.2 → 7.2 % a year); results: misses_results.md |
| 2026-12-31 | weights3_prereg.md (the split of the score again, on the repaired prices; the same candidates and marks as weights2) | 1,291 | none passed, 35/25/15/25 stays. Equal weights: ranking worse again (t −2.14), card better again (same 57 months) |
| 2026-12-31 | tv2_prereg.md (Trending Value again, on the repaired prices; cheapest 20 / 30 / 40 %) | 3 | not adopted: 30 % passes, both neighbours fail, paired t 0.44; candidate for the end of the freeze |
| 2027-01-01 | sectors_prereg.md (13 sector groups: the score in each, 13 professional methods, best of 27 measures per group, insurers by ROE, 14 labels, 7 signs for whole sectors; follow-up: sector strength, 8 versions) | ~390 | nothing adopted. One score works inside the sectors (IC t 5.4); own methods not better (t −0.8), the search fails on unseen months; sector strength predicts sectors (t 5.2) but is not robust as a rule |

**Rules are frozen until 2027-12-22** (owner approved with "do all", 2026-12-22): only correctness fixes (non-inferiority test) until then.
The live record is the only unseen test. When the freeze ends, a new alpha rule needs a paired t of at least 2.5.
