# Gold, third round: WHEN TO BUY ONLY (never sell) — RESULTS (pre-registration: `gold4_prereg.md`, committed before the first result)

`node scripts/lab/gold4_study.mjs` (~6 s). Data: `gold4_raw.json` (`fetch_gold4_data.mjs`, workflow gold-data.yml, 2026-12-23).

## Verdict
**No buying signal works.** None of the 24 "wait for the signal" rules ended with more gold than buying every month in both eras, and since 2001 ALL 24 ended with less
(−0.5 to −5.5 %). None of the 11 "which day of the month" rules passes either.
- Waiting for a fall of 20 %: −0.7 % (1975–1998) and −5.5 % (since 2001; −18 % without the 12-month limit). Of the 10 past episodes with a known result, 4 were higher one year later.
- Limit orders 1–3 % below the market are the one clear finding, and it is a warning: 0.5–0.9 % LESS gold per purchase in both eras (t −2.2 to −4.8), because the price often leaves without you.
- Buying strength or in an uptrend (trend200, pull, high52) did best, as in the earlier rounds, but it gained only before 1999 and is not better than chance.
- The test itself works: a buyer who knows the next 6 months passes (z 6 and 9, luck 0.1 %); random signals pass as often as chance (1 % in both eras).

## Decision (as fixed in the pre-registration)
The advice stays "your usual amount, every month", on the day the money arrives, at the market price. The gold card says in one line what waiting would have cost.

Data: 14032 days, 1971-01-04 → 2026-12-23. Era A 1975-01-02 → 1998-12-30 (288 payments), B 2001-09-04 → 2026-12-23 (304). 1000 shifts.

## Family 1 — wait for the signal, then spend everything saved

| buy when | gold vs steady buying, A | B | better than the same rule at random times, z: A · B | family-wise luck | average wait, days A · B | signal on, A · B | verdict |
|---|---|---|---|---|---|---|---|
| rsi30 | +1.2 % | −4.7 % | -0.02 · -0.75 | 100 % | 90 · 113 | 3 · 3 % | only one era |
| rsi40 | −0.3 % | −1.2 % | -1.00 · 0.18 | 100 % | 23 · 26 | 17 · 14 % | less gold twice |
| rsiw | −0.8 % | −5.3 % | -1.31 · -0.56 | 100 % | 65 · 143 | 12 · 3 % | less gold twice |
| bb | −1.2 % | −0.7 % | -1.97 · 1.31 | 100 % | 30 · 40 | 6 · 5 % | less gold twice |
| dip5 | −0.2 % | −0.6 % | -0.88 · -0.39 | 100 % | 4 · 9 | 75 · 56 % | less gold twice |
| dip10 | −0.9 % | −3.0 % | -0.81 · -0.49 | 100 % | 13 · 28 | 52 · 30 % | less gold twice |
| dip20 | −0.7 % | −5.5 % | -1.33 · -0.76 | 100 % | 54 · 118 | 19 · 6 % | less gold twice |
| below200 | −2.4 % | −2.3 % | -1.76 · 0.23 | 100 % | 12 · 32 | 54 · 28 % | less gold twice |
| up200 | +0.1 % | −2.4 % | -0.68 · 0.90 | 100 % | 63 · 75 | 10 · 6 % | only one era |
| golden | +0.1 % | −4.5 % | -1.19 · -0.09 | 100 % | 147 · 127 | 4 · 5 % | only one era |
| trend200 | +2.5 % | −0.5 % | 1.23 · 0.03 | 100 % | 16 · 5 | 46 · 72 % | only one era |
| pull | +2.9 % | −1.0 % | 1.14 · 1.04 | 40 % | 61 · 33 | 7 · 11 % | only one era |
| pull5 | +2.5 % | −1.9 % | 0.94 · 0.23 | 99 % | 48 · 35 | 14 · 17 % | only one era |
| wma200 | +0.1 % | −2.7 % | -0.21 · 0.76 | 100 % | 10 · 45 | 59 · 25 % | only one era |
| high52 | +3.5 % | −2.6 % | 1.61 · 0.41 | 94 % | 89 · 44 | 7 · 16 % | only one era |
| drop5 | +2.0 % | −3.7 % | 0.89 · -0.22 | 100 % | 63 · 90 | 3 · 2 % | only one era |
| panic | −0.2 % | −3.0 % | -1.37 · 0.13 | 100 % | 95 · 53 | 6 · 14 % | less gold twice |
| calm | +1.6 % | −2.7 % | 0.66 · -0.14 | 100 % | 26 · 33 | 25 · 19 % | only one era |
| fedcut | −0.0 % | −4.4 % | -0.46 · -0.59 | 100 % | 12 · 37 | 59 · 30 % | less gold twice |
| curve | +2.6 % | −4.6 % | 1.07 · -0.06 | 100 % | 101 · 77 | 9 · 13 % | only one era |
| crash | +0.8 % | −2.6 % | -0.42 · 1.38 | 100 % | 92 · 64 | 8 · 15 % | only one era |
| usddown | +3.2 % | −1.2 % | 1.87 · 0.13 | 100 % | 15 · 12 | 50 · 53 % | only one era |
| usdhigh | −2.3 % | −4.4 % | -2.55 · -0.25 | 100 % | 53 · 81 | 16 · 10 % | less gold twice |
| summer | +3.0 % | −3.5 % | 1.54 · 0.83 | 65 % | 220 · 225 | 4 · 4 % | only one era |
| (no signal: once every 12 months) | +0.9 % | −5.9 % | | | 248 · 248 | | |

| for information | savings without interest A · B | no 12-month limit A · B |
|---|---|---|
| rsi30 | −0.8 % · −5.4 % | +0.5 % · −11.5 % |
| rsi40 | −1.0 % · −1.5 % | −0.3 % · −1.2 % |
| rsiw | −2.9 % · −6.1 % | −4.7 % · −22.4 % |
| bb | −2.1 % · −1.0 % | −1.2 % · −0.7 % |
| dip5 | −0.4 % · −0.8 % | −0.2 % · −0.6 % |
| dip10 | −1.7 % · −3.6 % | +0.2 % · −7.5 % |
| dip20 | −2.7 % · −6.2 % | +1.6 % · −18.1 % |
| below200 | −3.3 % · −2.9 % | −3.4 % · −3.9 % |
| up200 | −2.1 % · −3.1 % | +0.6 % · −4.8 % |
| golden | −2.9 % · −5.2 % | +2.5 % · −11.1 % |
| trend200 | +1.3 % · −0.5 % | +4.0 % · −0.5 % |
| pull | +0.8 % · −1.2 % | +5.7 % · −1.5 % |
| pull5 | +0.6 % · −2.2 % | +4.9 % · −2.0 % |
| wma200 | −1.0 % · −3.4 % | +3.0 % · −32.1 % |
| high52 | +1.0 % · −3.0 % | +5.7 % · −2.7 % |
| drop5 | +0.3 % · −4.3 % | +5.1 % · −4.8 % |
| panic | −2.8 % · −3.5 % | −2.7 % · −6.5 % |
| calm | +0.1 % · −3.2 % | +4.8 % · −7.9 % |
| fedcut | −1.2 % · −5.0 % | −4.9 % · −11.3 % |
| curve | −0.1 % · −5.2 % | +20.1 % · −17.7 % |
| crash | −1.9 % · −3.2 % | +6.0 % · −13.6 % |
| usddown | +1.9 % · −1.3 % | +3.1 % · −1.5 % |
| usdhigh | −4.4 % · −5.1 % | −13.3 % · −8.6 % |
| summer | +0.0 % · −4.2 % | +3.0 % · −3.5 % |

## Family 2 — which day of the month (against buying on the first trading day)

| rule | A: gain per purchase (t) | B (t) | halves of A · B | against the month's average price A · B | family-wise luck | verdict |
|---|---|---|---|---|---|---|
| mid | −0.10 % (-0.39) | −0.14 % (-0.65) | −0.35 % / +0.15 % · +0.09 % / −0.36 % | +0.05 % · +0.16 % | 92 % | worse twice |
| last | −0.06 % (-0.19) | −0.49 % (-1.76) | −0.42 % / +0.30 % · −0.74 % / −0.23 % | +0.05 % · −0.22 % | 100 % | worse twice |
| last3 | −0.18 % (-0.58) | −0.44 % (-1.61) | −0.50 % / +0.14 % · −0.52 % / −0.37 % | −0.06 % · −0.18 % | 100 % | worse twice |
| mon | −0.18 % (-1.70) | −0.11 % (-1.25) | −0.29 % / −0.06 % · −0.07 % / −0.14 % | +0.06 % · +0.27 % | 100 % | worse twice |
| fri | +0.08 % (0.68) | −0.05 % (-0.49) | −0.03 % / +0.19 % · +0.01 % / −0.11 % | +0.31 % · +0.31 % | 88 % | only one era |
| lim1 | −0.58 % (-3.07) | −0.85 % (-4.82) | −1.17 % / +0.00 % · −0.88 % / −0.81 % | −0.39 % · −0.52 % | 100 % | worse twice |
| lim2 | −0.65 % (-2.88) | −0.70 % (-3.50) | −1.39 % / +0.08 % · −0.74 % / −0.66 % | −0.48 % · −0.39 % | 100 % | worse twice |
| lim3 | −0.53 % (-2.16) | −0.64 % (-2.89) | −1.21 % / +0.15 % · −0.85 % / −0.43 % | −0.37 % · −0.34 % | 100 % | worse twice |
| red1 | −0.33 % (-1.84) | −0.38 % (-2.21) | −0.73 % / +0.08 % · −0.24 % / −0.53 % | −0.13 % · −0.06 % | 100 % | worse twice |
| ma20 | −0.38 % (-2.00) | −0.13 % (-0.80) | −0.84 % / +0.09 % · −0.03 % / −0.23 % | −0.18 % · +0.21 % | 100 % | worse twice |
| rsi5 | −0.22 % (-0.96) | −0.15 % (-0.70) | −0.61 % / +0.17 % · −0.08 % / −0.22 % | −0.05 % · +0.15 % | 98 % | worse twice |

## Checks
Knows the lowest price of the next 6 months: +10.9 % / +5.9 %, z 6.0 / 9.4, family-wise luck 0.1 %.
200 random signals: z ≥ 1.28 in era A 9 % (chance: 10 %), in both eras 1.0 % (chance: 1 %).

## Every first fall of 20 % below the 52-week high (new episode = half a year without one)

| day | price | lowest in the next 2 years | after 6 months | 1 year | 3 years |
|---|---|---|---|---|---|
| 1975-09-01 | 155 | −33 % | −14 % | −32 % | +33 % |
| 1980-01-23 | 645 | −42 % | +0 % | −20 % | −23 % |
| 1983-06-07 | 404 | −29 % | −1 % | −2 % | −14 % |
| 1988-09-21 | 401 | −13 % | −1 % | −9 % | −12 % |
| 1989-05-17 | 369 | −6 % | +4 % | +1 % | −8 % |
| 1997-11-17 | 306 | −16 % | −1 % | −3 % | −14 % |
| 2006-06-13 | 563 | −0 % | +11 % | +16 % | +65 % |
| 2008-08-15 | 786 | −10 % | +23 % | +19 % | +127 % |
| 2013-04-15 | 1361 | −16 % | −7 % | −2 % | −10 % |
| 2022-09-26 | 1633 | −0 % | +21 % | +16 % | +133 % |
| 2026-06-10 | 4133 | −15 % | −8 % | — | — |

Today (2026-12-23, 3620): on = dip5, dip10, dip20, below200, usdhigh; off = rsi30, rsi40, rsiw, bb, up200, golden, trend200, pull, pull5, wma200, high52, drop5, panic, calm, fedcut, curve, crash, usddown, summer. RSI 40, −32 % from the 52-week high, −16 % against the 200-day, +19 % against the 200-week average.

| middle result of the next 12 months after a day with the signal | A | B |
|---|---|---|
| any day | −1 % | +11 % |
| rsi30 | −5 % | +9 % |
| rsi40 | −4 % | +10 % |
| rsiw | −1 % | +8 % |
| bb | −3 % | +9 % |
| dip5 | −4 % | +8 % |
| dip10 | −6 % | +7 % |
| dip20 | −3 % | −2 % |
| below200 | −4 % | +7 % |
| up200 | −1 % | +4 % |
| golden | −3 % | +3 % |
| trend200 | +3 % | +15 % |
| pull | +2 % | +16 % |
| pull5 | −3 % | +10 % |
| wma200 | +0 % | +3 % |
| high52 | +27 % | +15 % |
| drop5 | −4 % | +14 % |
| panic | −3 % | +10 % |
| calm | −2 % | +8 % |
| fedcut | −3 % | +15 % |
| curve | +5 % | +31 % |
| crash | −12 % | +17 % |
| usddown | +3 % | +10 % |
| usdhigh | −7 % | +11 % |
| summer | −1 % | +11 % |
