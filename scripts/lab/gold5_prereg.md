# Gold, fourth round: SUPPORT / RESISTANCE and COMBINATIONS, buying only — PRE-REGISTRATION (2026-12-23, before any result was computed)

Owner 2026-12-23: "What if you included support and resistance lines for gold and multiple technical combination does the results gets any better?"
Same data, eras (A 1975–1998, B 2001-09 → today), buyer (1 unit a month, waits for the signal, spends all, 12-month limit, never sells), luck test (shifted signals) and result
(ounces ÷ steady monthly buyer − 1) as `gold4_prereg.md`. The code of the data and tools is shared (`gold_daily.mjs`); the new, faster buyer must reproduce all 24 results of round three first.
Daily CLOSES only (no highs and lows exist before 2000), so levels are built from closes.

## Part 1 — support and resistance (new signals)
A **swing point** is a close that is the highest or lowest of the 20 days before and the 20 days after it; it is known only 20 days later. A **level** = a price at which at least 2 swing points of
the last 2 years lie within 2 % of each other (average of the group).

| id | buy when |
|---|---|
| sup | the price is 0–2 % above a level and was above it 10 days ago (came down to support) |
| bounce | `sup` was true within the last 5 days and the price is now at least 1 % above its lowest close of those days |
| break | closed above a level by 1 % or more within the last 5 days, after being below it 10 days before that (resistance broken) |
| retest | such a break happened 10–60 days ago and the price is back within 0–2 % above that level (old resistance = new support) |
| low120 / low252 / low756 | within 2 % of the lowest close of the last 6 months / 1 year / 3 years |
| don55 | new 55-day high within the last 3 days |
| round | 0–1 % above a round number (steps 5 below 100, 10 to 200, 25 to 500, 50 to 1,000, 100 to 2,000, 250 above) |
| fib | the 1-year high is younger than the 1-year low, and the price is within 1 % of 38.2, 50 or 61.8 % of the way back down |
| pivot | at or below last month's first pivot support (2 × average of high, low, close − high; from closes) |
| chan | at least 2 standard errors below a rising 120-day straight line |
| cloud | above the Ichimoku cloud (9/26/52, from closes) |
| cloudsup | above the cloud and no more than 2 % above its top |
| macd | MACD (12/26/9) crossed above its signal line below zero within the last 3 days |
| stoch | 14-day stochastic below 20 yesterday and rising |

**Pass:** as in round three — more gold in BOTH eras, z ≥ 1.28 in both, family-wise luck over these 16 ≤ 10 %.

## Part 2 — combinations
Building blocks: the 24 signals of round three and the 16 above (40). Tried: every pair and every triple that must be true together (AND), every pair where one is enough (OR),
and votes: at least 2, 3, 4 or 5 of the "cheap" tools (rsi30, rsi40, rsiw, bb, dip10, dip20, below200, wma200, sup, low120, low252, fib, pivot, chan, stoch) or of the "strong" tools
(up200, golden, trend200, pull, high52, bounce, break, retest, don55, cloud, macd). About 11,000 rules. Only rules that are on for at least 1 % of the days of both eras count.
1. **Does choosing work?** The best 20 by z in era A are run in era B, and the best 20 of era B in era A. Combining helps if these 20 gain more than 0 on average in the other era AND beat the
   average of all combinations there in both directions.
2. **Does any single combination pass?** More gold in both eras, z ≥ 1.28 in both, and family-wise luck over ALL combinations ≤ 10 %.

## Part 3 — a machine that combines everything, learning only from the past
Each month from 1985: ridge regression of gold's next 12 months on the 40 signals (share of the last 21 days each was on), trained on all months whose 12-month result was already known (at least 8 years),
penalty 10 × the number of months, inputs standardised on the training months. Signal = the forecast is above the median of all forecasts made so far. Judged 1985–1998 and 2001 → today. **Pass:** more gold in both, z ≥ 1.28 in both.

## Check of the test
A combination of two signals that contain the future (lowest price of the next 6 months, blurred) must be found and pass.

## Decision
A rule that passes goes on the gold card as "buy now / wait". Otherwise the card keeps "your usual amount, every month" and its small print names support, resistance and combinations as tested.
