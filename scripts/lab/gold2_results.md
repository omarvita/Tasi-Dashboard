# When is a good time to buy gold? — RESULTS (pre-registration: `gold2_prereg.md`, committed before the first result)

`node scripts/lab/gold2_study.mjs --checks` (~10 s). Data collected on a GitHub runner by `fetch_gold_data.mjs` (workflow gold-data.yml) and from
github.com/datasets (`gold_csv.json`). Changes after the first run, none of which touches a verdict: October 2025 CPI (never published) filled in;
checks 1–4 added.

## Verdict
**No method works.** None of the 19 has the right sign with t ≥ 1.65 in both eras, and neither combination passes in 2000–2026.
- Nearest: the 10-month average (t 1.31 / 1.70) — right sign twice, too weak. As a hold-or-cash rule it beat holding in 1975–1999 (+9.3 vs +1.8 % a year:
  it sat out the 20-year bear market) and lost since 2000 (+8.2 vs +10.0 %).
- Real interest rates and the dollar, the usual explanations, changed sign after 2000 (negative real rates were followed by WORSE gold returns).
- Buying dips: wrong sign for the next 12 months in both eras. The lower average price it gives is arithmetic (placebo: chance does as well in 80–99 %).
- Price against oil and inflation (value) points the right way for 3–10 years in both eras, but after correcting for all 89 pairs tried, chance
  explains it in 11–38 % of cases, and 50 years hold only ~5 separate 10-year periods.
- `saving` is a poor measure (check 1: it cannot see perfect foresight since 2000); the verdict rests on P alone.

## Decision (as fixed in the pre-registration)
The gold evaluator recommends equal monthly buying up to the target share, and shows trend, value and dip readings with what followed them since
1975 — as information, never as a buy or sell signal.

CPI months filled in: 2025-10.
Gold 1975-01 → 2026-11. Purchases priced one month after the signal.

| method | A: r (t) | B: r (t) | saving A / B | hold-or-cash A / B vs holding | verdict |
|---|---|---|---|---|---|
| trend10 | 0.21 (1.31) | 0.22 (1.70) | +12.9 % / -1.3 % | +9.3 % vs +1.8 %; +8.2 % vs +10.0 % | fails |
| mom12 | 0.05 (0.31) | 0.27 (2.01) | +12.8 % / -1.5 % | +9.0 % vs +1.8 %; +8.7 % vs +10.0 % | fails |
| mom24 | -0.21 (-1.14) | 0.21 (1.46) | +11.3 % / -1.8 % | +6.6 % vs +1.8 %; +10.4 % vs +10.0 % | fails |
| rev1 | -0.16 (-1.93) | -0.07 (-1.07) | +0.6 % / -3.3 % | +1.8 % vs +1.8 %; +2.4 % vs +10.0 % | fails |
| dip12 | -0.23 (-1.61) | -0.23 (-1.98) | +0.5 % / -8.7 % | +1.0 % vs +1.8 %; +0.0 % vs +10.0 % | fails |
| dip36 | 0.01 (0.05) | -0.34 (-2.85) | +2.1 % / -10.8 % | +1.4 % vs +1.8 %; +1.7 % vs +10.0 % | fails |
| real | 0.10 (0.56) | 0.18 (1.01) | +4.7 % / -8.5 % | +1.1 % vs +0.7 %; +3.2 % vs +10.0 % | fails |
| rrate | 0.18 (1.05) | -0.44 (-3.16) | +21.9 % / -0.2 % | +7.3 % vs +1.8 %; +6.8 % vs +10.0 % | fails |
| drate | 0.18 (1.32) | -0.22 (-1.74) | +9.6 % / -1.8 % | +8.2 % vs +1.8 %; +4.1 % vs +10.0 % | fails |
| infl | -0.02 (-0.10) | -0.24 (-1.89) | +12.2 % / -1.9 % | +6.7 % vs +1.8 %; +3.0 % vs +10.0 % | fails |
| usd12 | 0.20 (1.37) | -0.00 (-0.00) | +12.0 % / -3.5 % | +7.4 % vs +1.8 %; +4.2 % vs +10.0 % | fails |
| usdlev | -0.21 (-1.14) | -0.09 (-0.66) | +2.8 % / -0.3 % | +4.1 % vs +0.7 %; +7.7 % vs +10.0 % | fails |
| gsr | -0.09 (-0.61) | -0.06 (-0.42) | +13.2 % / -1.3 % | +6.1 % vs +1.8 %; +6.2 % vs +10.0 % | fails |
| gpr | -0.03 (-0.20) | 0.06 (0.35) | -1.2 % / -5.3 % | +2.8 % vs +1.8 %; +4.7 % vs +10.0 % | fails |
| gsp | -0.09 (-0.49) | -0.14 (-0.92) | +2.5 % / -5.6 % | +1.7 % vs +1.8 %; +3.6 % vs +10.0 % | fails |
| goil | 0.23 (1.35) | 0.13 (0.94) | +17.5 % / -5.2 % | +8.6 % vs +1.8 %; +4.5 % vs +10.0 % | fails |
| cot | -0.18 (-1.41) | -0.09 (-0.68) | +1.6 % / -21.0 % | -1.7 % vs -2.8 %; +2.7 % vs +10.0 % | fails |
| fear | 0.23 (1.76) | 0.09 (0.77) | +17.7 % / -2.2 % | +5.1 % vs +1.8 %; +5.8 % vs +10.0 % | only before 2000 |
| winter | -0.02 (-0.38) | 0.02 (0.38) | +0.5 % / -0.4 % | +1.4 % vs +1.8 %; +2.3 % vs +10.0 % | fails |
| C3 = mom24 + rrate + real | 0.09 (0.56) | -0.04 (-0.22) | +0.2 % / -3.0 % | -1.8 % vs -1.9 %; +4.6 % vs +10.0 % | fails |
| CA = fear | 0.20 (1.59) | 0.09 (0.73) | +17.1 % / -1.0 % | +2.2 % vs +2.1 %; +5.3 % vs +10.0 % | fails |

| other horizons, r (t) in A · B | 3 months | 36 months | 60 months | 120 months |
|---|---|---|---|---|
| trend10 | 0.24 (2.55) · 0.10 (1.25) | -0.04 (-0.25) · 0.05 (0.32) | -0.17 (-1.42) · 0.08 (0.59) | -0.04 (-0.52) · -0.16 (-1.83) |
| mom12 | 0.19 (1.91) · 0.13 (1.45) | -0.12 (-0.74) · 0.07 (0.33) | -0.24 (-2.15) · 0.16 (0.93) | -0.12 (-1.67) · -0.26 (-2.77) |
| mom24 | -0.05 (-0.46) · 0.12 (1.39) | -0.26 (-1.97) · 0.13 (0.50) | -0.38 (-2.72) · 0.13 (0.57) | -0.27 (-3.98) · -0.50 (-3.89) |
| rev1 | -0.00 (-0.06) · -0.04 (-0.61) | -0.02 (-0.21) · -0.03 (-0.38) | 0.05 (0.54) · -0.04 (-0.62) | -0.02 (-0.54) · 0.05 (1.14) |
| dip12 | -0.18 (-1.99) · -0.18 (-2.26) | 0.04 (0.23) · -0.06 (-0.37) | 0.16 (0.87) · -0.10 (-0.77) | -0.06 (-0.52) · 0.02 (0.34) |
| dip36 | -0.08 (-0.86) · -0.21 (-2.77) | 0.23 (1.02) · -0.16 (-0.85) | 0.37 (2.20) · -0.16 (-0.99) | 0.14 (0.85) · 0.21 (2.87) |
| real | 0.06 (0.55) · 0.07 (0.74) | 0.13 (0.55) · 0.54 (2.53) | 0.04 (0.16) · 0.66 (2.83) | 0.38 (2.01) · 0.86 (14.71) |
| rrate | 0.10 (0.98) · -0.20 (-2.23) | 0.35 (1.65) · -0.24 (-1.19) | 0.23 (0.82) · -0.42 (-2.26) | 0.40 (1.81) · -0.53 (-3.67) |
| drate | 0.26 (2.95) · -0.09 (-1.20) | 0.02 (0.14) · -0.06 (-0.41) | -0.11 (-0.93) · 0.02 (0.20) | -0.09 (-0.68) · -0.01 (-0.15) |
| infl | 0.13 (1.34) · -0.11 (-1.42) | -0.04 (-0.23) · 0.03 (0.20) | -0.21 (-2.21) · -0.02 (-0.23) | -0.17 (-1.22) · -0.04 (-0.72) |
| usd12 | 0.18 (2.19) · -0.05 (-0.58) | 0.02 (0.11) · 0.12 (0.61) | -0.15 (-0.87) · 0.25 (1.95) | -0.05 (-0.25) · -0.13 (-1.35) |
| usdlev | -0.06 (-0.63) · -0.04 (-0.44) | -0.33 (-1.31) · -0.10 (-0.39) | -0.22 (-0.87) · 0.09 (0.33) | -0.26 (-0.84) · 0.72 (7.38) |
| gsr | 0.00 (0.00) · -0.13 (-1.50) | -0.09 (-0.39) · 0.04 (0.19) | 0.05 (0.27) · 0.09 (0.43) | 0.28 (1.68) · -0.16 (-0.79) |
| gpr | 0.05 (0.49) · -0.03 (-0.41) | -0.30 (-1.30) · 0.45 (2.86) | -0.47 (-2.30) · 0.58 (3.23) | -0.55 (-3.76) · 0.70 (5.14) |
| gsp | -0.01 (-0.09) · -0.09 (-1.11) | -0.17 (-0.65) · -0.02 (-0.08) | -0.26 (-1.04) · 0.28 (1.18) | -0.29 (-1.39) · 0.86 (15.31) |
| goil | 0.08 (0.75) · 0.01 (0.08) | 0.45 (2.70) · 0.53 (3.83) | 0.62 (4.21) · 0.52 (2.55) | 0.72 (5.56) · 0.48 (2.32) |
| cot | 0.02 (0.22) · -0.08 (-0.96) | 0.06 (0.52) · 0.06 (0.55) | 0.41 (8.99) · 0.12 (0.83) | — · 0.52 (4.04) |
| fear | 0.08 (0.90) · -0.02 (-0.20) | 0.19 (1.44) · 0.26 (2.86) | -0.01 (-0.04) · 0.15 (1.05) | 0.15 (1.28) · 0.32 (2.22) |
| C3 | 0.12 (1.38) · -0.02 (-0.22) | 0.07 (0.31) · 0.26 (1.37) | -0.33 (-1.97) · 0.44 (3.63) | -0.23 (-1.14) · 0.36 (1.53) |
| CA | 0.07 (0.80) · -0.02 (-0.30) | 0.14 (1.20) · 0.26 (2.83) | -0.07 (-0.44) · 0.15 (1.01) | 0.11 (0.87) · 0.34 (2.27) |

Today (2026-11), percentile of each score among its own past: trend10 2, mom12 22, mom24 78, rev1 98, dip12 97, dip36 81, real 3, rrate 66, drate 55, infl 77, usd12 34, usdlev 60, gsr 66, gpr 32, gsp 39, goil 17, cot 13, fear 69, C3 49, CA 69.

Check 1 — a score that knows the future: r 1.00 / 1.00; saving +21.9 % / +0.1 %.
Check 2 — 24-month momentum: 1990–2015 0.66 vs 0.31 % a month (published 0.53–0.61 vs 0.31); one month later execution 0.63 vs 0.31 % a month; AFTER the paper, 2016 → today 0.75 vs 1.04 % a month; before its data, 1975–1989 0.66 vs 0.47 % a month.

Check 4 — price paid within each year with 0.5–1.5× amounts, average advantage a year (t):
| score | 1975–1999 | since 2000 |
|---|---|---|
| perfect foresight | 1.99 % (6.09) | 1.78 % (10.69) |
| trend10 | -0.62 % (-2.89) | -0.48 % (-5.10) |
| mom12 | -0.48 % (-3.55) | -0.35 % (-3.76) |
| mom24 | -0.43 % (-4.05) | -0.29 % (-3.15) |
| rev1 | 0.58 % (4.06) | 0.48 % (5.31) |
| dip12 | 0.47 % (4.02) | 0.44 % (4.14) |
| dip36 | 0.39 % (4.19) | 0.34 % (3.72) |
| real | 0.42 % (2.31) | 0.20 % (5.94) |
| rrate | -0.02 % (-0.15) | -0.04 % (-0.87) |
| drate | -0.23 % (-1.46) | -0.24 % (-1.44) |
| infl | -0.16 % (-1.00) | -0.17 % (-1.14) |
| usd12 | -0.05 % (-0.16) | -0.44 % (-2.60) |
| usdlev | -0.18 % (-0.68) | 0.15 % (2.84) |
| gsr | -0.12 % (-0.71) | -0.22 % (-2.66) |
| gpr | 0.19 % (2.21) | -0.03 % (-0.29) |
| gsp | 0.26 % (2.64) | 0.11 % (2.89) |
| goil | 0.21 % (3.20) | 0.16 % (2.03) |
| cot | 0.49 % (2.01) | 0.41 % (4.31) |
| fear | 0.26 % (1.18) | 0.20 % (1.05) |

Placebo for check 4 — the same on 400 shuffled gold histories (pure chance): average advantage, and how often chance alone does at least as well as the real history (1975–1999 / since 2000):
- trend10: -0.95 % / -0.57 %; chance does as well in 4 % / 22 % of cases
- mom12: -0.71 % / -0.42 %; chance does as well in 9 % / 30 % of cases
- mom24: -0.54 % / -0.29 %; chance does as well in 29 % / 53 % of cases
- rev1: 0.54 % / 0.39 %; chance does as well in 37 % / 17 % of cases
- dip12: 0.77 % / 0.54 %; chance does as well in 96 % / 80 % of cases
- dip36: 0.73 % / 0.50 %; chance does as well in 99 % / 93 % of cases

Waiting for a dip instead of buying monthly (gold in hand at the end, savings earn the policy rate):
- wait for −5 %: 1975–1999 -2.1 % (182 purchases, 5 without a dip); since 2000 -3.1 % (131 purchases, 10 without a dip)
- wait for −10 %: 1975–1999 -0.8 % (122 purchases, 12 without a dip); since 2000 -4.5 % (67 purchases, 16 without a dip)
- wait for −15 %: 1975–1999 +0.5 % (79 purchases, 14 without a dip); since 2000 -4.3 % (40 purchases, 24 without a dip)

Check 3 — luck test over all 89 method × horizon pairs (95 % of luck-only searches find at most 0.59):
| pair | weaker era r | chance alone, this pair | chance after trying them all |
|---|---|---|---|
| goil, 60 months | 0.52 | 0.8 % | 11.5 % |
| goil, 120 months | 0.48 | 2.5 % | 17.8 % |
| goil, 36 months | 0.45 | 0.2 % | 21.6 % |
| real, 120 months | 0.38 | 5.2 % | 37.5 % |
| trend10, 12 months | 0.21 | 2.1 % | 87.3 % |
| fear, 36 months | 0.19 | 0.7 % | 91.1 % |
| fear, 120 months | 0.15 | 2.6 % | 96.9 % |
| dip36, 120 months | 0.14 | 15.4 % | 98.6 % |
