# Gold, fourth round: SUPPORT / RESISTANCE and COMBINATIONS, buying only — RESULTS (pre-registration: `gold5_prereg.md`, committed before the first result)

`node scripts/lab/gold5_study.mjs --shifts 1000` (~9 s). Same data as round three (`gold4_raw.json`), shared code in `gold_daily.mjs`.

## Verdict
**No. Neither support / resistance nor combining signals does better than buying every month.**
- Support and resistance: 0 of 16 pass. 15 of 16 ended with less gold since 2001; the other one (stochastic) gained 0.1 %. Buying AT support (`sup`, `low252`) lost in both eras.
- Combinations: 2,074 usable ones. Since 2001 only 2 % ended with more gold, and the best of all gained 0.3 %. 8 gained in both eras, each at most 0.3 % (their signal is almost always on, so they are
  steady buying under another name).
- Choosing the winners does not work: the 20 best of 1975–1998 (+2.6 %) lost 2.8 % since 2001, none of the 20 gained. The 20 best since 2001 still had 1.5 % LESS gold than steady buying in their own era.
- A machine that combines all 40 and learns only from the past: +1.2 % (1985–1998, not better than chance), −1.3 % since 2001.
- The test works: two blurred signals that know the future are found at once (luck 0.1 %).
- Why so little is possible: even a buyer who KNEW the lowest price of the next 6 months would have ended with only 5.9 % more gold in total since 2001 (round three). Gold rose about 11 % a year, so waiting costs
  about as much as a better price saves.

## Decision (as fixed in the pre-registration)
The card keeps "your usual amount, every month"; its small print names support, resistance and combinations as tested.

Fast buyer against round three's, 40 signals × 2 eras × 3 positions: largest difference 1.8e-15.

## Part 1 — support and resistance

| buy when | gold vs steady buying, 1975–1998 | since 2001 | z against the same rule at random times | family-wise luck | signal on | verdict |
|---|---|---|---|---|---|---|
| sup | −1.1 % | −1.8 % | -1.72 · 0.59 | 100 % | 7 · 8 % | less gold twice |
| bounce | −0.5 % | −1.2 % | -1.36 · 1.53 | 100 % | 5 · 5 % | less gold twice |
| break | +2.1 % | −1.5 % | 0.58 · 1.32 | 64 % | 6 · 9 % | only one era |
| retest | +0.5 % | −1.4 % | -0.59 · 1.37 | 100 % | 6 · 10 % | only one era |
| low120 | −1.9 % | −3.6 % | -1.79 · -0.02 | 100 % | 22 · 8 % | less gold twice |
| low252 | −1.0 % | −5.8 % | -1.21 · -1.18 | 100 % | 16 · 4 % | less gold twice |
| low756 | +0.1 % | −5.6 % | -0.82 · -0.21 | 100 % | 8 · 2 % | only one era |
| don55 | +3.1 % | −1.8 % | 1.60 · -0.98 | 100 % | 12 · 20 % | only one era |
| round | +0.3 % | −0.6 % | 0.25 · -1.08 | 100 % | 14 · 15 % | only one era |
| fib | +2.5 % | −1.3 % | 0.79 · 1.45 | 46 % | 12 · 14 % | only one era |
| pivot | −0.7 % | −0.9 % | -1.32 · 1.02 | 100 % | 18 · 13 % | less gold twice |
| chan | +0.7 % | −3.1 % | -0.62 · 0.04 | 100 % | 3 · 5 % | only one era |
| cloud | +2.4 % | −0.8 % | 1.96 · -0.57 | 100 % | 37 · 53 % | only one era |
| cloudsup | +2.0 % | −0.6 % | 1.63 · 0.90 | 38 % | 13 · 13 % | only one era |
| macd | +0.7 % | −2.0 % | 0.32 · -0.93 | 100 % | 8 · 7 % | only one era |
| stoch | −0.1 % | +0.1 % | -0.66 · 2.28 | 100 % | 15 · 13 % | only one era |

## Part 2 — combinations

11448 combinations of 40 signals; 9374 are on for less than 1 % of the days of an era and are left out → 2074 tested.
More gold than steady buying: 1975–1998 67 % of them, since 2001 2 %, in both 8. Average of all: +0.6 % and −3.1 %.

| chosen by looking at… | gold there (average of the best 20) | the same 20 in the OTHER era | average of all combinations there | of the 20, more gold than steady buying there |
|---|---|---|---|---|
| 1975–1998 | +2.6 % | −2.8 % | −3.1 % | 0 of 20 |
| since 2001 | −1.5 % | +0.8 % | +0.6 % | 14 of 20 |

Best five of 1975–1998, and the other era:

| combination | 1975–1998 | since 2001 |
|---|---|---|
| wma200 or cloud | +2.4 % (z 3.7) | −0.5 % (z -0.9) |
| trend200 or wma200 | +2.0 % (z 3.0) | −0.1 % (z -0.2) |
| wma200 or high52 | +3.3 % (z 3.0) | −2.0 % (z -0.4) |
| wma200 or don55 | +2.6 % (z 3.0) | −1.4 % (z -1.6) |
| trend200 + curve + don55 | +3.7 % (z 2.9) | −4.8 % (z -0.0) |

Best five since 2001, and the other era:

| combination | since 2001 | 1975–1998 |
|---|---|---|
| trend200 + wma200 + fedcut | −3.1 % (z 5.1) | +1.4 % (z 0.1) |
| wma200 + fedcut | −3.1 % (z 5.1) | +1.8 % (z 0.5) |
| rsi40 + crash + pivot | −2.1 % (z 2.8) | +1.6 % (z 0.1) |
| dip5 + crash + pivot | −2.0 % (z 2.8) | +0.9 % (z -0.5) |
| rsi40 or cloudsup | +0.3 % (z 2.8) | +0.2 % (z 0.2) |

Best weaker era of all (z), whatever the amount of gold:

| combination | 1975–1998 | since 2001 | family-wise luck |
|---|---|---|---|
| chan or cloudsup | +2.0 % (z 1.71) | −0.2 % (z 1.56) | 84 % |
| pull5 or cloudsup | +1.7 % (z 1.47) | −0.0 % (z 1.63) | 90 % |
| break or fib | +3.0 % (z 1.53) | −0.5 % (z 1.39) | 94 % |
| crash or cloudsup | +1.6 % (z 1.31) | −0.2 % (z 1.46) | 97 % |
| summer or cloudsup | +1.3 % (z 1.41) | −0.3 % (z 1.28) | 98 % |

Combinations with more gold in both eras: 8. usddown or stoch (+0.3 % / +0.0 %, z 1.1 / 1.1, luck 100 %); rsi40 or cloudsup (+0.2 % / +0.3 %, z 0.2 / 2.8, luck 100 %); calm or stoch (+0.1 % / +0.1 %, z 0.2 / 1.8, luck 100 %); curve or stoch (+0.2 % / +0.1 %, z 0.1 / 1.9, luck 100 %); high52 or stoch (+0.1 % / +0.1 %, z 0.1 / 1.9, luck 100 %); fib or stoch (+0.1 % / +0.0 %, z -0.2 / 1.9, luck 100 %); macd or stoch (+0.1 % / +0.0 %, z -0.2 / 1.8, luck 100 %); summer or stoch (+0.0 % / +0.1 %, z -0.4 / 2.1, luck 100 %)
Largest result since 2001 of all 2074: rsi40 or cloudsup +0.3 % (1975–1998 +0.2 %).

## Part 3 — a machine that combines all 40, learning only from the past

518 forecasts from 1983-10-31. Gold against steady buying: 1985–1998 +1.2 % (z 0.01), since 2001 −1.3 % (z -0.69) → fails. Correlation of forecast and result: -0.00 and 0.14.

## Check of the test
Two blurred signals that know the future, combined: +10.1 % / +5.2 %, z 5.5 / 9.8, family-wise luck among all combinations 0.1 %.

Today (2026-12-23, 3620): levels of the last 2 years 3290, 3439, 3976, 4368, 5315; nearest below 3439, nearest above 3976. On: none.
