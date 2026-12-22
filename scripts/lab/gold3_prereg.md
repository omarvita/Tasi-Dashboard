# Gold, second round: do EXTRA variables find good buying times? — PRE-REGISTRATION (2026-12-23, before any result was computed)

Owner 2026-12-23: "can I add additional variables to predict gold good opportunities like how much central banks are buying?"
Same test as `gold2_prereg.md` (same eras, same execution one month later, same known-by-then discipline), only new variables.

## Data (monthly unless noted)
Official gold holdings of the world and of each country: IMF (IFS copy at DBnomics 1950–2025, IMF International Liquidity for the newest months).
Tonnes in the largest gold fund, GLD, since Nov 2004. Geopolitical risk index (Caldara & Iacoviello, historical version). US news-based policy
uncertainty. US public debt at fiscal-year ends (Treasury). US money supply M2 since 1959 (Federal Reserve).
Known-by-then at the end of month t: central banks t − 3 (the IMF publishes about two months late); fund tonnes t; risk and uncertainty indexes
t − 1; M2 t − 2; debt of a fiscal year two months after its end. Caveat fixed now: the IMF series is today's REVISED one, and countries sometimes
report years of buying in one month (China 2009, 2015), so the test flatters central-bank variables, never the reverse.

## Methods (higher = better time to buy, as its supporters say)
| id | rule |
|---|---|
| cb12 | world official holdings: 12-month change in % (central banks buying = good) |
| cbacc | cb12 minus cb12 a year earlier (buying is speeding up) |
| cbwide | countries that added ≥ 0.5 % minus countries that cut ≥ 0.5 % over 12 months, ÷ reporting countries (not disturbed by one big announcement) |
| etf12 | GLD tonnes: 12-month change in % (money flowing in = good) |
| gpr | geopolitical risk, last 3 months ÷ its own 10-year average |
| epu | US policy uncertainty, last 3 months ÷ its own 10-year average |
| debt | US public debt, growth over the last known fiscal year |
| m2 | US money supply, 12-month growth |
| gm2 | gold price ÷ M2 against its 10-year average, reversed (gold cheap against money = good) |
| C4 | average percentile of cb12 and trend10 (the nearest miss of round one) |

## Pass
Rank correlation with gold's next 12 months, right sign and Newey–West t ≥ 1.65 in BOTH 1975–1999 and 2000–today. etf12 (no data before 2004): in both
halves of its own history. With 10 more methods, about 0.03 would pass by luck. The luck correction is made over ALL methods of both rounds.

## For information (cannot turn a fail into a pass)
Same-time correlation (does buying go TOGETHER with the price?) and reverse order (do central banks buy after rises or after falls?); horizons 3, 36,
60, 120 months; number of regime changes (sellers ↔ buyers), because a variable that changed sign once in 50 years is one observation, not 600.

## Decision
A method that passes is added to the gold card as a reason to buy more or less than usual. If central-bank buying fails, the card shows it as one more
information line (as trend, value and dip already are), with what followed, and the advice stays "the same amount every month".
