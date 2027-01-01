# Is the score good in every sector, and would each sector need its own method? — PRE-REGISTRATION (2027-01-01, before any run)

Owner 2027-01-01: "Can you evaluate different ways to evaluate each stock sector? And is our current system good in evaluating all stocks sectors?"
Main Market only (Nomu left out). Month-ends 2022-03 → 2026-12, point-in-time, repaired prices, split 2024-06-30; lab run `method_lab.cjs --variant scripts/lab/sectors.js`, tables `sectors_report.cjs`.
Seen before writing this: today's sector lists, how many parts of the score exist per sector, the code of the score and of the fair value, and (misses_results.md) that insurers' Buys fell often. No sector IC was seen.

## Groups (13, fixed)
Banks (the 10 licensed banks) · Financing (lenders, brokers, exchange: the other "Banking" + "Financial Services") · Insurance · REITs · Real Estate · Cement & building materials ("Building Materials") ·
Commodities (Petrochemicals, Chemicals, Materials, Energy) · Industrial · Food & farming and Retail & services (the two halves of "Consumer", list in the code) · Healthcare · Technology · Infrastructure (Utilities, Telecom, Transportation).
A group counts in a month with ≥ 5 stocks that have both readings. Rank IC = Spearman INSIDE the group with the next 3 (12) months' total return. t = Newey–West (lag 2 for 3 m, 11 for 12 m).

## A. Is today's score good everywhere?
- A1 per group: **works** = 3 m IC > 0 in both halves and t ≥ 2; **leans right** = > 0 in both halves; **mixed**; **wrong way** = < 0 in both halves. With it: 12 m IC, next-12-month return of Buys (≥ 65) against the group's average, share of Buys followed by a fall ≥ 25 %.
- A2 are the differences between the groups more than luck? 1,000 times the same stocks are dealt at random into groups of the same sizes; the real spread (standard deviation) of the group ICs must exceed 95 % of the random ones.
- A3 where does the skill come from: IC inside the groups against the IC of the group averages.

## B. Other ways to judge each sector
- B1 **the professional's method**, one per group, fixed now from practice (no searching). Each measure = percentile inside the group, higher = better; the method = their plain average (≥ half of them known):
  Banks: book ÷ price, ROE · Financing: book ÷ price, ROE, earnings yield · Insurance: book ÷ price, ROE, equity ÷ assets · REITs: dividend yield, book ÷ price, low debt ÷ assets · Real Estate: book ÷ price, low debt ÷ assets, earnings yield ·
  Cement: EBITDA ÷ EV, dividend yield, normal (3–5-year) earnings yield · Commodities: normal earnings yield, book ÷ price, low debt ÷ assets · Industrial: operating income ÷ EV, return on capital · Food: earnings yield, operating cash flow ÷ price, ROE ·
  Retail: earnings yield, operating cash flow ÷ price, return on capital · Healthcare: earnings yield, ROE, revenue growth · Technology: operating cash flow ÷ price, ROE, revenue growth · Infrastructure: EBITDA ÷ EV, dividend yield, low debt ÷ assets.
  Two versions: alone, and as 75 % + today's momentum part 25 % (**P75**, the one that is judged).
- B2 **searching the best single measure per group** among all measures recorded (about 25): chosen on four of five blocks of months (3 months around the block left out), scored on the fifth, for every group.
- B3 per group the IC of each part of today's score (information).
- B4 **insurers' fair value**: book-value target from ROE ((ROE − g) ÷ (cost of equity − g), like the banks) in place of the flat 1.5 × book. Tried on 2026-12-05 for the fair value alone; repeated on the repaired prices, for the whole score.

Marks for replacing today's score inside the sectors by P75 (all): mean within-group 3 m IC higher in both halves with paired t ≥ 2.5; 12 m IC not lower in either half; and with the Combined scores of each group handed out again in P75's order
(so that only the order inside a group changes): card Main not lower by more than 1 pt in either half, worst fall ≤ +2 pts, realistic card (next day, 0.4 %) not lower. For ONE group alone: IC higher in both halves and paired t ≥ 3.0 (13 groups are looked at).
B2 is real only when the gain over today's score is > 0 on average and in ≥ 3 of 5 blocks. B4 = the correctness marks of CLAUDE.md.

## C. Judging a sector as a whole (the other meaning of the question)
Each month the groups are ranked by: average Combined, median earnings yield, median book ÷ price, median dividend yield, 6-month return, 12-1 momentum, share of stocks above the 200-day average. IC with the group's next 3 and 12 months (equal weights). Useful = both halves > 0 and t ≥ 2.5 (7 signs).

## D. Wrong labels
Companies whose sector on the page does not fit their business or the sector of identical companies. The Saudi Exchange's and TradingView's lists could not be opened from here, so the list rests on what the company does:
lenders 1182 1183 4081 4082 4083 Banking → Financial Services · 4280 (investment holding) Consumer → Financial Services · 2060, 2250 (petrochemical groups) Industrial → Petrochemicals · 2100 (food) Industrial → Consumer ·
4260, 4261 (car rental, like 4262) Consumer → Transportation · 3007 (plastic bottles) Building Materials → Industrial · 2360 (clay pipes), 2040 (ceramics) Industrial → Building Materials.
Test = the correctness marks (card Main and card All not lower by more than 1 pt in either half, paired t > −1, no IC cell lower by more than 0.01).

Everything that passes is OFFERED to the owner; nothing is switched on in this study. Rules stay frozen until 2027-12-22.

# Follow-up S: the sector's own strength as a help for buying (written 2027-01-01 AFTER tables A–D were seen, BEFORE its own run)
Table C showed that of seven signs only price signs say which whole group does better next, above all the group's average 6-month return (never tested here before: no earlier note). Does it help the card? The same 57 months gave the idea, so a pass is weaker evidence than usual.
Groups as above (a Nomu stock takes the group of its business; the strength is measured on Main Market stocks only). Each month the 13 groups are ranked by their average 6-month return.
- **S1** new buys only from the 7 strongest groups (keeping and selling as today). Neighbours: 5 and 9 groups.
- **S2** the momentum part of the score = half the stock's own percentile, half the group's rank (0–100), weights unchanged. Neighbours: a quarter, three quarters.
- **S3** = S1 with 12-1 momentum, and with the share above the 200-day average, in place of the 6-month return (robustness of the sign).
Marks (CLAUDE.md, new idea): card Main and card All not lower in either half, worst fall ≤ +2 points, realistic card not lower in either half, for S2 also Combined IC 3 m and 12 m not lower in either half; both neighbours and (S1) both S3 signs pass the card marks too. Paired monthly t ≥ 2.5 = ready to switch on when the freeze ends; less = a candidate for then.
