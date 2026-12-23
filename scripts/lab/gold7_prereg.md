# Gold, sixth round: does the DOLLAR INDEX improve the prediction? — PRE-REGISTRATION (2026-12-23, before any result was computed)

Owner 2026-12-23: "can you use dollar index to enhance our prediction of gold price".
Known before this study (rounds two, four, six): the dollar ALONE is no timing signal (12-month change, level, 200-day average: no rule works in both eras). New question: does the dollar ADD something to what gold's own
trend already says?

## Data
Dollar index DXY, daily since 1971 (Yahoo DX-Y.NYB). Broad dollar (BIS nominal effective rate, monthly since 1964, known one month later). Gold as in `gold_daily.mjs`. Month-end readings; a purchase or forecast starts the next trading day.
Eras: A 1980-01 → 1998-12 for forecasts (they need 8 years of learning), 1975-01 → 1998-12 for signs; B 2001-09 → today.

## Part 1 — together or ahead? (information)
Correlation of monthly changes of gold and DXY in the same month, and of this month's dollar change with NEXT month's gold change; per era and for each 5 years. Also: how much of gold's 12-month change is explained by the
dollar's change over the SAME 12 months (what perfect knowledge of the dollar would be worth).

## Part 2 — forecasts that learn only from the past
Horizons 1, 3 and 12 months. Models, re-estimated every month by least squares on all months whose result was already known (at least 96), 1999-01 → 2000-08 not used for learning:
M0 = the average so far · M1 = gold above / below its 10-month average · M2 = M1 + one dollar reading:
`d1`, `d3`, `d6`, `d12` (DXY change over 1, 3, 6, 12 months) · `dma` (DXY against its 10-month average) · `dlev` (DXY against its 5-year average) · `gap` (gold's change over 12 months minus what the dollar's change over the same months
explains, coefficient from the past) · `neer12` (12-month change of the broad dollar).
Measure: out-of-sample R² = 1 − squared errors of M2 ÷ squared errors of the comparison model.
**Pass:** M2 beats BOTH M0 and M1 in BOTH eras, with a Clark–West t ≥ 1.65 against M1 in both (Newey–West, lag = horizon), and family-wise luck over the 24 pairs ≤ 10 % (1,000 common calendar shifts of the dollar readings).

## Part 3 — a better caution sign?
Today's caution line: gold below its 200-day average (`below200`). Refined versions:
r1 `below200` and DXY above its 200-day average · r2 `below200` and DXY up over 3 months · r3 `below200` and DXY up over 12 months · r4 `below200` and DXY ≥ 5 % above its 200-day average · r5 `below200`, or (DXY above its 200-day average and gold
below its 50-day average) · r6 `below200` and the broad dollar up over 12 months.
Measure: average log return of gold over the next 12 months after months with the sign minus after all other months (lower = better warning).
**Pass:** lower than `below200` alone in both eras, and better than chance in both when only the DOLLAR part is moved along the calendar (z ≥ 1.28 twice), family-wise luck over the six ≤ 10 %; the sign must be on in at least 5 % of the months of both eras.

## Check of the test
A dollar reading that contains the future (gold's next 12 months plus noise of twice its size) must pass part 2 at 12 months.

## Decision
What passes goes into the caution line (part 3) or on the card as a forecast (part 2). Otherwise the card gets one information line on the dollar with what is really known: the two usually move in opposite directions at the same time.
