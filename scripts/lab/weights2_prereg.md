# Is there a better split of the Combined score? — PRE-REGISTRATION (2026-12-22, before any run)

Owner 2026-12-22: "if you have a better criteria distribution make it the default" (an exception to the rule freeze, asked by the owner).
Data: the snapshot WITH the missing trading days filled in (owner decision the same day), so this is not the data the earlier 13,628 sets saw.
Today: Fundamentals 35 (F 25 + B 10) · PEG 25 · Fair value 15 · Momentum 25 · Technical 0.

## Candidates
- **E — equal**: 25 / 25 / 25 / 25. Needs no fitting; the usual robust choice in the literature. One fixed idea.
- **S — searched**: all sets in 5 % steps, each part 0–60 %, Technical 0, F : B kept at 5 : 2. Objective J = mean monthly rank IC of Combined with
  the next 3 months. S = the average of the best 5 % of sets on all months, rounded to 5 % (centre of the plateau, not the single best).
- Selection check: 5 blocks of months in time order; for each block the same procedure picks S on the other blocks (months within 3 of the
  block left out) and is scored on the block. This tells whether SEARCHING finds anything real.

## A candidate becomes the default only if ALL hold
1. (S only) out-of-block IC of the searched sets − today's > 0 on average, and in at least 3 of 5 blocks.
2. Monthly IC (3 m) difference vs today: Newey–West t (lag 3) ≥ 2.0 for E, ≥ 2.5 for S (it was searched); positive in both halves (split 2024-06-30).
3. 12-month IC not lower in either half.
4. Card Main and card All: CAGR not lower by more than 1 pt in either half; card Main worst fall ≤ +2 pts; card Main with realistic
   execution (next-day close, 0.4 % per side) not lower over the whole period.
5. All 12 neighbours (5 points moved from one part to another) also have a 3-month IC ≥ today's.
Both pass → the higher t. None passes → today's split stays, whatever the best single set looks like.
