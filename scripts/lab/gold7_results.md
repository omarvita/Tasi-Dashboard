# Gold, sixth round: does the DOLLAR INDEX improve the prediction? — RESULTS (pre-registration: `gold7_prereg.md`, committed before the first result)

`node scripts/lab/gold7_study.mjs` (~4 s).

## Verdict
**No.** The dollar explains gold's moves while they happen; it does not say what gold does next.
- Same month: correlation −0.38 (1975–1998) and −0.46 (since 2001). This month's dollar against NEXT month's gold: −0.03 and 0.00.
- Over the same 12 months the dollar explains 21 % of gold's change in both eras, from 0 to 69 % in single five-year spans. To use that, one would have to predict the dollar first.
- Forecasts: 0 of 24 (8 dollar readings × 1, 3, 12 months) beat gold's own trend in both eras; at 12 months all 8 made it worse in both. The largest gain in one era was 0.8 %.
- Caution sign: 0 of 6 refinements of "gold below its 200-day average" with the dollar are better in both eras.
- The test works: a reading with a little of the future in it is found (t 3.5 and 3.4, luck 0.1 %).
- By the way: gold's own trend (above / below its 10-month average) removes 16 % (1980–1998) and 4 % (since 2001) of the error of a 12-month forecast. That is the caution line's basis: real, but small.

## Decision (as fixed in the pre-registration)
The card gets one information line on the dollar. No rule, no change of the caution line.

Months 1971-01-29 → 2026-11-30. 1000 shifts.

## Part 1 — together or ahead?

| years | same month | dollar this month, gold NEXT month | the same 12 months |
|---|---|---|---|
| **1975–1998** | -0.38 | -0.03 | -0.46 (explains 21 %) |
| **since 2001** | -0.46 | 0.00 | -0.46 (explains 21 %) |
| 1975–79 | -0.54 | 0.24 | -0.66 (explains 43 %) |
| 1980–84 | -0.45 | -0.11 | -0.79 (explains 63 %) |
| 1985–89 | -0.46 | -0.09 | -0.83 (explains 69 %) |
| 1990–94 | -0.04 | -0.10 | 0.15 (explains 2 %) |
| 2002–06 | -0.46 | 0.25 | 0.05 (explains 0 %) |
| 2007–11 | -0.45 | 0.07 | -0.67 (explains 45 %) |
| 2012–16 | -0.33 | -0.02 | -0.08 (explains 1 %) |
| 2017–21 | -0.50 | -0.06 | -0.25 (explains 6 %) |
| 2022–26 | -0.53 | -0.23 | -0.76 (explains 58 %) |

## Part 2 — does the dollar make the forecast better?

(share of the forecast error removed; negative = the dollar makes it WORSE)

| months ahead | dollar reading added | against gold's trend alone, A · B | Clark–West t | against the plain average, A · B | luck over all 24 | verdict |
|---|---|---|---|---|---|---|
| 1 | d1 | −7.8 % · −0.2 % | -1.8 · -0.1 | −7.3 % · −1.6 % | 100 % | worse twice |
| 1 | d3 | −7.4 % · −0.0 % | -0.9 · 0.4 | −7.0 % · −1.4 % | 100 % | worse twice |
| 1 | d6 | −3.3 % · −0.2 % | -0.5 · 0.4 | −2.8 % · −1.6 % | 96 % | worse twice |
| 1 | d12 | −0.5 % · −0.4 % | -0.0 · -0.8 | −0.3 % · −1.8 % | 99 % | worse twice |
| 1 | dma | −4.6 % · −0.1 % | -1.2 · 0.4 | −4.2 % · −1.5 % | 100 % | worse twice |
| 1 | dlev | −1.3 % · −0.1 % | -1.1 · -1.2 | −3.2 % · −0.8 % | 100 % | worse twice |
| 1 | gap | −2.6 % · −0.4 % | -1.0 · -1.5 | −7.8 % · −1.0 % | 100 % | worse twice |
| 1 | neer12 | −1.6 % · −0.3 % | -0.2 · -1.2 | −1.4 % · −1.7 % | 100 % | worse twice |
| 3 | d1 | −8.6 % · +0.1 % | -0.9 · 0.8 | −3.9 % · −1.9 % | 100 % | only one era |
| 3 | d3 | −5.2 % · +0.8 % | -0.2 · 1.1 | −0.7 % · −1.1 % | 86 % | only one era |
| 3 | d6 | −1.5 % · −0.0 % | -0.1 · 0.6 | +2.9 % · −2.0 % | 83 % | worse twice |
| 3 | d12 | +0.0 % · −2.1 % | 1.6 · -1.3 | +5.4 % · −3.8 % | 100 % | only one era |
| 3 | dma | −3.8 % · +0.2 % | -0.8 · 0.6 | +0.7 % · −1.8 % | 99 % | only one era |
| 3 | dlev | −4.2 % · −0.2 % | -0.7 · -0.7 | −10.1 % · −0.4 % | 99 % | worse twice |
| 3 | gap | −6.3 % · −0.3 % | -1.9 · -0.4 | −23.6 % · −0.3 % | 100 % | worse twice |
| 3 | neer12 | −7.3 % · −1.8 % | 0.5 · -1.1 | −1.6 % · −3.6 % | 100 % | worse twice |
| 12 | d1 | −3.4 % · −0.2 % | -1.2 · -0.4 | +13.0 % · +3.4 % | 100 % | worse twice |
| 12 | d3 | −4.0 % · −0.9 % | -1.1 · -1.6 | +12.5 % · +2.8 % | 100 % | worse twice |
| 12 | d6 | −4.2 % · −4.7 % | 0.7 · -1.9 | +12.4 % · −0.9 % | 100 % | worse twice |
| 12 | d12 | −28.1 % · −8.2 % | 1.0 · -1.2 | −1.3 % · −3.5 % | 100 % | worse twice |
| 12 | dma | −4.6 % · −5.7 % | 0.9 · -2.0 | +12.1 % · −1.9 % | 100 % | worse twice |
| 12 | dlev | −94.2 % · −0.9 % | -1.5 · -0.5 | −104.8 % · +7.8 % | 100 % | worse twice |
| 12 | gap | −93.8 % · −10.2 % | -1.2 · -3.2 | −107.5 % · −0.5 % | 100 % | worse twice |
| 12 | neer12 | −83.2 % · −9.1 % | 0.3 · -0.7 | −44.9 % · −4.3 % | 99 % | worse twice |

Gold's own trend against the plain average: 1 months +0.4 % · −1.4 %, 3 months +4.3 % · −2.0 %, 12 months +15.9 % · +3.6 %.

## Part 3 — a better caution sign with the dollar?

Gold below its 200-day average alone: next 12 months −15 % (1975–1998) and −9 % (since 2001) against other months; on in 56 · 27 % of months.

| sign | on in | next 12 months against other months, A · B | better than below200 alone? A · B | z of the dollar part | luck over the six | verdict |
|---|---|---|---|---|---|---|
| r1 | 38 · 21 % | −12 % · −6 % | no (+3 %) · no (+3 %) | 0.8 · -0.4 | 82 % | no |
| r2 | 38 · 19 % | −13 % · −6 % | no (+2 %) · no (+3 %) | 1.4 · -0.7 | 93 % | no |
| r3 | 41 · 20 % | −11 % · −10 % | no (+3 %) · yes (−1 %) | 0.6 · 0.7 | 30 % | no |
| r4 | 16 · 7 % | −12 % · −4 % | no (+3 %) · no (+5 %) | 1.0 · -0.0 | 65 % | no |
| r5 | 60 · 34 % | −18 % · −6 % | yes (−3 %) · no (+4 %) | 1.6 · -1.4 | 100 % | no |
| r6 | 38 · 16 % | −10 % · −10 % | no (+4 %) · yes (−1 %) | 0.3 · 0.9 | 47 % | no |

## Check of the test
A reading that contains the future plus noise of twice its size, 12 months: against the trend +16.5 % · +0.2 %, against the average +29.8 % · +3.8 %, t 3.5 · 3.4, luck 0.1 %.

Today (2026-12-23): DXY 106.2, +5.3 % against its 200-day average, +8.0 % in 12 months. Gold −15.6 % against its 200-day average.
