# One price basis after a rights issue / capital reduction: written down BEFORE the first run (2026-12-31)

Owner 2026-12-31: old prices are to be adjusted for rights issues too. Correctness fix (a wrong input), no new alpha idea.

**Rule.** Every step left by `_btCleanCloses` (a jump beyond the daily limit that is neither a bad tick nor a listed split) with f < 1/1.31 or f > 1.31
and at least 20 sessions of history before it: all closes before it are multiplied by f. If the server has measured the factor on days Yahoo rewrote
(`capChg`, within 15 % of f) that one is used, so the real move of the day stays. Same threshold as the score rule (capital_change_prereg.md); smaller steps
are mostly missing days and stay. Computed again from the source prices at every load: when Yahoo rewrites its history the step is gone and nothing is adjusted twice.

**Used by** the 200-day average (buy gate), the Ichimoku cloud, the charts, price returns and the 52-week range.
**Unchanged:** momentum and total return (count such a step as 0 % already), beta (drops weeks beyond ±35 %), market value history (price of the day × shares
of the day), the no-score rule.

**Pass (standard for correctness fixes):** card Main and card All not lower by more than 1 point a year in either half, paired monthly t > −1, no IC cell lower
by more than 0.01; Main + cloud reported. If it fails: charts only, the buy gate stays as it is.

## Result (2026-12-31): PASSED
Card Main 11.0 % (halves 21.8 / 2.1), card All, drawdowns and every IC cell identical to the baseline, on both universes. The rule did act: 25 of 14,454 monthly 200-day readings (four stocks) and 9 cloud readings
changed, all from below to above; none belonged to a stock the card would have bought at that time. So the test shows no harm; it cannot show a gain.
