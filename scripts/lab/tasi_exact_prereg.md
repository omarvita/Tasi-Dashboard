# TASI history: real closes instead of estimates — rule and pass test (written before the first run, 2026-12-28)
**What is wrong.** Yahoo stopped serving index history in 2026. 94 closes (28 May – 29 Nov 2026) were estimated from the stocks. TradingView's scanner gives the index's own averages (29 lengths, today / 1 / 2 bars back; days, weeks,
months). `close(t−n) = close(t) − n × (SMAn(t) − SMAn(t−1))` returns the real close of n bars ago to the hundredth. Checked on known days: 30 Nov, 5 and 8 March and the 30 real days of June / July fit exactly once two calendar errors are
corrected: 15 Nov 2026 was missing (a normal trading day), 28 May 2026 was a holiday (222 of 223 stocks "unchanged").
**Kind of change.** Correctness of an input. It is used by: beta against TASI (discount rate → fair value → 15 % of Combined), portfolio comparison, market panel, backtest benchmark. No rule changes.
**Rule.** A derived close replaces ours only when the derived closes of days we know agree (≥ 8 known days, ≥ 90 % within 0.05 points, and the three oldest ones all agree). Otherwise nothing changes (logged). Days still unknown are
re-estimated between the nearest real closes and stay labelled; every trading day turns about 15 more of them into real ones.
**Pass test (correctness fix, CLAUDE.md).** Backtest before / after with the same code and data except the index series: card Main and card All not lower by more than 1 point a year in either half, paired t > −1, no IC cell lower by more
than 0.01. Also reported: number of scores that move, largest move, changes in the best 25.
