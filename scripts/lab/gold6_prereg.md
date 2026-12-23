# Gold, fifth round: BAD TIMES TO BUY — pay less or pause the monthly purchase — PRE-REGISTRATION (2026-12-23, before any result was computed)

Owner 2026-12-23: "can you determine at least bad time to buy, like have monthly payment of gold but in some cases you lower your monthly payment or stop investment in gold".
Same data, eras (A 1975–1998, B 2001-09 → today), execution (signal at the close of day t, purchase at t + 1) and shared code (`gold_daily.mjs`) as rounds three and four. Nothing is ever sold.

## The buyer
1 unit of money on the first trading day of every month. When a "bad time" sign is on the evening before, he buys only HALF ("half") or NOTHING ("stop") that month. The money kept back earns the T-bill rate.
- **Plan 1, catch up:** the kept money buys gold on the first monthly purchase day without the sign. Result = ounces at the end (what is still in cash buys at the last price) ÷ ounces of the steady buyer − 1.
- **Plan 2, keep the cash:** the kept money never goes into gold; it stays at the T-bill rate. Result = end value (gold + cash) ÷ end value of the steady buyer − 1. This is the question "was that month's gold a worse
  investment than simply keeping the money?"

## Signs of a bad time (28)
| id | the month is bad when |
|---|---|
| ext10 / ext20 / ext30 | the price is more than 10 / 20 / 30 % above its 200-day average (overheated) |
| rsi70 / rsi75 | 14-day RSI above 70 / 75 |
| rsiw70 / rsiw80 | 14-week RSI above 70 / 80 |
| up25 / up40 / up60 | up more than 25 / 40 / 60 % in 12 months |
| near | within 2 % of the 52-week high |
| real80 / real90 | price after inflation (US CPI known then) higher than in 80 / 90 % of all months since 1971 |
| oil90 | gold ÷ oil higher than in 90 % of the months since 1975 — monthly data of round one (left out if it cannot be read) |
| w200x | more than 50 % above the 200-week average |
| below200 | below the 200-day average (falling) |
| below10m | below its average of 210 days AND that average is falling |
| death | the 50-day average is below the 200-day |
| dn12 | lower than 12 months ago |
| dn20 | 20 % or more below the 52-week high |
| panic | 20-day volatility in the top tenth of the last 5 years |
| tbill5 | T-bill rate above 5 % |
| realrate | T-bill rate minus the last known 12-month inflation above 2 % |
| hike | federal funds (21-day average) at least 0.5 point above its 12-month low |
| usdup | dollar index above its 200-day average |
| usdup5 | dollar index at least 5 % above its 200-day average |
| hot2 | ext20 OR rsiw80 OR up40 (any sign of overheating) |
| bear2 | below200 AND usdup (falling gold and a strong dollar) |
| exptrend | real80 AND below200 (expensive and falling) |

## Luck test and pass
The same signs moved along the calendar (1,000 common shifts of at least 60 days). z = (result − mean of the shifts) ÷ their standard deviation.
**Pass (for "stop", which decides; "half" is about half of it):** result above 0 in BOTH eras, z ≥ 1.28 in both, on for at least 5 % of the purchase months in both eras, and family-wise luck over all signs ≤ 10 %.
Judged separately for Plan 1 and Plan 2.

## For information
What gold did in the 12 and 36 months after a purchase in a bad month against all months, in each era; the deepest loss of the gold position against the money paid in, with and without the sign; which signs are on today.
A second reading for the owner's protection: even if no sign earns more, does one make the worst stretch clearly milder (loss against money paid in at least a fifth smaller in both eras) at a cost of no more than 2 % of the end value? That is
reported as "a calmer ride", never as "a better time to buy".

## Check of the test
A sign that knows the future (gold lower 12 months later) must pass; 200 random signs must pass about as often as chance.

## Decision
A sign that passes goes on the gold card: "pay half / pause this month". A "calmer ride" sign may be offered as an option, clearly labelled, off by default. Otherwise the card keeps "your usual amount, every month" and the only
reason to pause stays the target share (above target → do not add).
