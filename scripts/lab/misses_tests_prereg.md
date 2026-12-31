# Tests that came out of the missed-risers study: written down BEFORE their first run (2026-12-31)

All ideas were found on the same 57 months they are tested on, so a pass is weak evidence. Baseline = today's page and data. Report every run in LEDGER.md.

**D1 (correctness, wrong input): placeholder days.** On 54 of 1,277 days Yahoo repeats an earlier close for 31–100 % of all stocks at once (normal days: ≤ 20 %,
once 27 %); on most of them the volume file shows no trade in any stock while the index moved. The next day's change then covers two sessions, and when it is
beyond one day's limit it is taken for a corporate action and counted as 0 %: real gains and losses vanish from momentum, total return and the backtest.
Rule: a day on which ≥ 30 % of the stocks (at least 20) repeat (within 0.1 %) one and the same earlier session's close (of the last 8) is faulty. On it every stock
whose close equals one of its own last 8 closes loses that point. A gap that contains a faulty day counts as that many sessions more for the daily-limit check.
Threshold checks: 25 % and 45 %. Pass = standard for correctness fixes (card Main and All not lower by more than 1 pt in either half, paired t > −1, no IC cell
lower by more than 0.01). Because the returns themselves are repaired, also: the OLD picks measured with the repaired returns.
**P1 (rule): PEG that cannot be measured is left out** (loss, no growth, too few years) instead of counted as 50 with 25 % weight, as the other parts already are.
**Q1 (card entry): no new purchase when the newest quarter's net profit is below the same quarter a year earlier** (unknown = allowed; holdings are never sold for
it). Robustness: only when lower by 10 % / 25 %. Close relative of S3b (surprise ≤ −1, failed 2026-12-16).
**I1 (rule): insurers use average profit of several years** (like cyclical sectors), because insurance Buys fell ≥ 25 % unusually often.
P1, Q1, I1 run on the repaired data (D1 on), compared with D1 alone. Pass = standard for new ideas (Combined IC 3 m and 12 m and card Main + All not lower in
either half, drawdown ≤ +2 pts, robust). The rules are frozen until 2027-12-22: a pass is reported and logged, not switched on.
