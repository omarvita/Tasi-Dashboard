# Missed risers and wrong buys: definitions written down BEFORE the first run (2026-12-31)

Owner 2026-12-31: "evaluate all stocks that increased a lot but you missed and the stocks that dropped and you thought it will increase, and investigate the
reason for each and if you have any improvement tell me." Descriptive study first; the rules stay frozen until 2027-12-22 (only correctness fixes can go live).

**Data.** The page's own point-in-time backtest (`_btRun`, today's weights and code): every month-end 2022-03 → 2026-11, Main Market stocks with a score
(Nomu counted apart), total return with dividends. A look 12 months ahead; for signals of the last 11 months: until today if at least 3 months have passed
(marked "so far").
**Big riser** = +50 % or more in 12 months. **Big faller** = −25 % or worse in 12 months.
**Episode** = per stock, windows that do not overlap, the largest move first (so one move counts once, not twelve times).
**Riser caught** = Combined ≥ 65 at the start month or in one of the 3 months after it (a buy then still had most of the move ahead); reported next to it: top 25 of
the Main Market. **Missed** = neither.
**Wrong buy** = Combined ≥ 65 (what the page calls Buy / Strong Buy) at the start of a big-faller window. Card purchases (rank ≤ 25, above the 200-day average) marked.
**Base rates always next to it:** how often any stock rose / fell that much, so that a hit rate can be judged.
**Reason, by fixed order of questions (first the data, then the company, then the price):**
1. data: score built on missing or wrong inputs (no statements, jump in the price series, share count, one figure far from its neighbours);
2. riser: what held the score below 65 = the component with the largest shortfall against the average Buy stock, weighted; what drove the move = trailing
   12-month profit up (≥ 15 %), from loss to profit, or the price paid per riyal of profit (P/E) up; whole market / sector up.
3. faller: profit fell ≥ 15 % afterwards; profit at the time was one-off / far above normal; market fell with it (equal-weight Main ≤ −10 %); only the P/E fell.
**Improvements.** Every idea that comes out of the cases was found on the same months, so it is not proof. Wrong inputs = correctness fix, tested with the usual
non-inferiority standard (own pre-registration, committed before the run). New selection rules are tested and logged, not switched on.
