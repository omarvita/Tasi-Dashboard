# When is a good time to buy gold? — PRE-REGISTRATION (2026-12-22, before any result was computed)

Owner 2026-12-22: "search all methods in the internet and backtest them to find a good way to evaluate good timing to buy gold".
New compared with the studies of 2–14 December (daily prices since 2000 only): 50 years of monthly data, macro / valuation / positioning methods.

## Data (all public, monthly)
Gold, silver, platinum, oil: World Bank monthly AVERAGE prices since 1960. US CPI (GitHub datasets/cpi-us). S&P 500 and US 10-year rate
(datasets/s-and-p-500). US policy rate and US dollar effective rate, nominal and real (BIS). Gold futures positions (CFTC, since 1986).
Known-by-then rule: at the end of month t: prices of t; CPI and dollar index of t − 1; positions reported at least 3 days before month end.
Monthly averages make trends look smoother than they are → every purchase is priced at the average of month **t + 1**, never t.

## Eras (nothing is tuned)
A = Jan 1975 (Americans may own gold again) – Dec 1999. B = Jan 2000 – today. One fixed definition per method, taken from its source.

## Methods (score: higher = better time to buy, as its supporters say)
| id | rule | from |
|---|---|---|
| trend10 | price ÷ 10-month average | Faber, CXO |
| mom12 / mom24 | 12- / 24-month change | Moskowitz et al.; Bartsch, Baur, Dichtl, Drobetz (24 months was their best of 4,000 rules) |
| rev1 | last month's change, reversed ("buy the red month") | folklore |
| dip12 / dip36 | % below the 12- / 36-month high ("buy the dip") | folklore |
| real | real gold price (÷ CPI) against its median since 1971, reversed (cheap = good) | Erb & Harvey "Golden Dilemma" |
| rrate | policy rate − 12-month inflation, reversed (negative real rate = good) | WGC, Jermann, Springer 2011 |
| drate | 12-month change of (10-year rate − 12-month inflation), reversed | TIPS models |
| infl | 12-month inflation minus the same a year earlier | inflation hedge |
| usd12 | 12-month change of the dollar, reversed | WGC, Pukthuanthong |
| usdlev | real dollar against its 10-year average (strong dollar = gold cheap) | mean reversion |
| gsr / gpr | gold ÷ silver, gold ÷ platinum against their 10-year averages, reversed | ratio traders |
| gsp / goil | gold ÷ S&P 500, gold ÷ oil against their 10-year averages, reversed | ratio traders |
| cot | futures speculators' net position ÷ open interest, reversed (crowd bearish = good) | CFTC contrarians (since 1986) |
| fear | S&P 500 below its 10-month average | safe haven |
| winter | next month is November, January or February | Baur; 2024 replication ("winter effect") — judged on the next month only |

Two combinations, fixed now: **C3** = average percentile of mom24, rrate, real (momentum + opportunity cost + value: the World Gold Council's
drivers plus Erb & Harvey). **CA** = average percentile of every method that passes in era A alone (chosen without looking at B).
Percentiles are taken among the method's own earlier months only (at least 60).

## What is measured
- **P (primary)**: rank correlation of the score with gold's return over the next 12 months (from t + 1), Newey–West t (12 lags), per era.
- **S (saving)**: buying every month with an amount of 0.5× to 1.5× by the score's percentile (money not used waits at the policy rate), against
  the same money bought evenly: % more gold at the end of each era.
- For information: 3-, 36-, 60- and 120-month horizons; "hold only when the score is above its median, else cash" (0.5 % per switch).

## Pass
A method WORKS when P has the right sign with t ≥ 1.65 in A AND in B, and S > 0 in A AND in B. (19 methods: by luck about 0.05 would pass.)
A combination works when t ≥ 1.65 in B and S > 0 in both eras. If C3 or CA works it becomes the gold evaluator (how MUCH to buy this month:
less / normal / more — never "sell"). If only single methods work, the evaluator is their average. If nothing works, the evaluator says so,
recommends equal monthly buying and shows only the long-run value reading (`real`) as information.
