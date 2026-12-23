# Gold, third round: WHEN TO BUY ONLY (never sell) — PRE-REGISTRATION (2026-12-23, before any result was computed)

Owner 2026-12-23: "test any more theory to evaluate gold price even to know when to buy only not to sell."
Rounds one and two asked "does gold rise more after the signal?" on MONTHLY prices. This round asks the buyer's own question on DAILY prices:
**money comes in every month; does waiting for a signal end with MORE GOLD than buying at once?** Nothing is ever sold.

## Data (daily)
Gold in USD per ounce: Frankfurt fixing in marks (Bundesbank) ÷ the Federal Reserve's USD/DEM rate, 1971-01 → 1998-12 (differs from the World Bank
monthly average by 0.1–0.5 % on average a year); COMEX closes 2000-08 → today; January 1999 – August 2000 = monthly averages joined by lines, used for look-back only.
3-month T-bill, 10-year yield, federal funds rate (Fed); S&P 500 and dollar index (Yahoo). `gold4_raw.json`, collected by `fetch_gold4_data.mjs`.
Eras: **A** 1975-01 → 1998-12, **B** 2001-09 → today.

## Family 1 — wait for the signal
1 unit of money on the first trading day of every month. Steady buyer: buys that day. Waiting buyer: keeps the money at the T-bill rate and, the day after a
signal (signal on the close of day t, purchase at the close of t + 1), spends ALL of it; money older than 12 months is spent anyway. What is left at the end buys at the
last price. Result = ounces ÷ the steady buyer's ounces − 1.

| id | buy when |
|---|---|
| rsi30 / rsi40 | 14-day RSI below 30 / below 40 |
| rsiw | 14-week RSI below 35 |
| bb | close below the lower Bollinger band (20 days, 2 deviations) |
| dip5 / dip10 / dip20 | at least 5 / 10 / 20 % below the 52-week high |
| below200 | below the 200-day average |
| up200 | back above the 200-day average (crossed upward within the last 5 days) |
| golden | the 50-day average crossed above the 200-day within the last 20 days |
| trend200 | above the 200-day average |
| pull | above the 200-day average AND 14-day RSI below 45 (pullback in an uptrend) |
| pull5 | above the 200-day average AND at least 5 % below the 3-month high |
| wma200 | no more than 5 % above the 200-week average |
| high52 | new 52-week high within the last 5 days (buy strength) |
| drop5 | fell 5 % or more in 5 days |
| panic | 20-day volatility in the top tenth of the last 5 years |
| calm | 20-day volatility in the lowest fifth of the last 5 years |
| fedcut | federal funds (21-day average) at least 0.5 point below its 12-month high |
| curve | 10-year yield below the 3-month bill rate |
| crash | S&P 500 at least 15 % below its 52-week high |
| usddown | dollar index below its 200-day average |
| usdhigh | dollar index at least 5 % above its 200-day average (gold cheap in dollars) |
| summer | the first 10 trading days of July (the usual seasonal low) |

**Luck test:** the same signals moved along the calendar by a random number of days (1,000 shifts inside the era, at least 60 days) keep how often and how clustered the rule buys,
but not when. z = (result − mean of the shifts) ÷ their standard deviation.
**Pass:** more gold than the steady buyer in BOTH eras, z ≥ 1.28 in both, and, because 24 rules are tried, family-wise luck ≤ 10 %: the share of shifts (one common
shift for all rules) in which the best rule's weaker era is at least as good.

## Family 2 — which day of the month (the money never waits longer than the month)
Compared with buying on the first trading day; result = average of (first-day price ÷ price paid − 1).
`mid` 11th trading day · `last` last trading day · `last3` third day before the end · `mon` / `fri` first Monday / Friday · `lim1` / `lim2` / `lim3` limit order 1 / 2 / 3 % below the
first day's close, else the last day (paid = the limit) · `red1` the day after the first fall of 1 % or more, else the last day · `ma20` the day after the first close below the 20-day average, else the last day ·
`rsi5` the day after the first 5-day RSI below 30, else the last day.
**Pass:** better in both eras with t ≥ 1.65 in both, and family-wise luck ≤ 10 % (2,000 random sign changes of whole months).

## Checks of the test itself
A buyer who knows the lowest price of the next 6 months must pass; 200 random signals of the same kind must pass about as often as chance allows.

## For information only (cannot turn a fail into a pass)
Savings without interest; no 12-month limit; average wait; the gold price 12 months after each separate `dip20` episode; which signals are on today.

## Decision
A rule that passes goes on the gold card as "buy now / wait", with an alert. If none passes, the advice stays "your usual amount, every month", and the card may say in one line that
waiting for a signal was tested and how much gold it would have cost or gained.
