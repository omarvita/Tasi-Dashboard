# Correctness: no score while a capital change is not in the share count (written before the first run, 2026-12-31)

Why: after a rights issue the price falls at once, but Yahoo's share count follows weeks or months later. New price x old number of shares = a company
that looks far too cheap (2110, ex-rights 2026-12-22: 194.9 -> 89.4 with 6.67 m instead of 19.17 m shares: P/E 4 instead of 12, fair value +225 %, STRONG BUY).
Owner 2026-12-31: only a note and no Buy signal, automatic for every stock, nothing by hand. (Price adjustment and own share counts: not wanted.)

Rule (`_capPending`), for steps of the repaired price series (`_btCleanCloses` steps: beyond the daily limit, no bad tick, no split Yahoo lists):
- a step counts when it is DOWN, or UP by more than 31 % (capital reduction; smaller rises are first-day or resumption moves), is at most 400 days old, and is
  not in the first 20 sessions of the history (listing days);
- f = close after / close before; had = shares of the newest balance sheet dated before the step (on today's basis, listed splits applied); now = the count used for the market cap;
- it is settled when now / had >= max(1.03, 0.88 / f) for a fall (new shares sold at any price >= 0 can only lower the price to had / new) or
  <= min(0.97, 1.15 / f) for a rise; or when a balance sheet dated 90 days or more after the step is there (then the count is simply what is reported);
- not settled -> no Combined score: no signal, no rank, no buy, no alert, and a note. Everything returns by itself when it is settled.

Test: the same rule point-in-time on the 57 months of the backtest (count known at t = the balance sheets published by t, later than Yahoo in real life,
so more months are blocked than live): the stock is taken out of that month's ranking. Pass (non-inferiority, as for every correctness fix): card Main and
card All not lower by more than 1 point a year in either half, paired t > -1, no Combined IC cell (3 m, 12 m, each half) lower by more than 0.01.
One run, no tuning of the numbers above.

## Version 1: FAILED (2026-12-31)

(The first run found no stock at all because the test read the dates in the wrong unit; repaired, rule untouched, run again.)
Card Main earlier half 21.78 -> 20.76, card All 26.63 -> 24.18 (limit 1 point), t All -1.22 (limit -1). IC cells fine (worst -0.002). Not adopted.
Reason, seen in the list of jumps and not in the returns: most of the 40 stocks caught had falls of 11-17 %, many on the same day (2021-11-29, 2022-05-19,
2022-11-01, 2023-06-08): several stocks at once = a day missing in the old price data or first-day limits, not a capital change.

## Version 2 (written before its run)

Only one change: a fall counts when it is beyond the widest limit of the exchange too, f < 1 / 1.31 (the mirror of the 1.31 for rises, and the constant the price
cleaner already uses for "no stock can do this in one session"). Smaller rights issues are not caught; the error in the valuation is then at most about 30 %.
Same test, same limits. If it fails, there is no third version: then only the note is shown and the score stays.

## Version 2: PASSED (2026-12-31), adopted

Card Main and card All identical in all 57 months (10.93 % / 11.80 %), IC cells: worst -0.0004 (3 m, earlier half), best +0.0013. Nine stocks caught in five years
(1213, 8310, 6017, 2160, 1201, 4323, 2130, 4021, 6050), one of them once at rank 25. Two versions tried, the first failed: see LEDGER.md.
Not testable on the past: `capChg` (scripts/lib/cap_change.mjs), the server's memory of a rewritten price basis. Yahoo rewrote 2110's last seven days during the
night to 2026-12-31 (the ex-rights day was 2026-12-31: 180.4 -> reference 83.65; the jump sits on 2026-12-22 in the series); once the whole history is rewritten no jump is left.
