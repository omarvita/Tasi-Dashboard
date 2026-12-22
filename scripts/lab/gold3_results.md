# Gold, second round: extra variables — RESULTS (pre-registration: `gold3_prereg.md`, committed before the first result)

`node scripts/lab/gold3_study.mjs` (~1 s; data `gold3_compact.json`, collected by `fetch_gold3_data.mjs` on a GitHub runner, workflow removed afterwards).

## Verdict
**None of the 10 passes.** Central-bank buying (cb12): r 0.09 (t 0.7) in 1975–1999, **−0.29 (t −2.3)** since 2000 — the wrong sign. The breadth version
(how many countries buy) is the same. Central banks sold through the 2000–2008 rise and bought through the 2011–2015 fall; there is one long buying phase
(since 2009), i.e. one observation, not 200. Nor does buying go together with the price in the same 12 months (r −0.10 in both eras).
Nearest: geopolitical risk since 2000 (t 1.66) but nothing before (t 0.05); public debt before 2000 (t 1.97) but not since (t 0.92). Fund flows: strong in
2005–2015 (t 4.9), wrong sign afterwards. After correcting for all pairs of both rounds nothing is below 12 %.
Limits: official figures only (the World Gold Council estimates more, unreported, since 2022 — its estimates start in 2010, too short to test).

## Decision (as fixed beforehand)
The card shows central-bank buying as a fourth information line; the advice stays "the same amount every month".

| method | 1975–1999: r (t) | 2000–2026: r (t) | hold-or-cash, a year, vs holding | verdict |
|---|---|---|---|---|
| cb12 | 0.09 (0.68) | -0.29 (-2.27) | +3.9 % vs +1.8 %; +5.5 % vs +10.0 % | fails |
| cbacc | -0.04 (-0.29) | 0.15 (1.07) | -0.3 % vs +1.8 %; +3.8 % vs +10.0 % | fails |
| cbwide | 0.17 (0.91) | -0.26 (-1.69) | +7.2 % vs +3.5 %; +5.0 % vs +10.0 % | fails |
| gpr | 0.01 (0.05) | 0.22 (1.66) | +6.7 % vs +1.8 %; +9.1 % vs +10.0 % | only since 2000 |
| epu | 0.19 (1.53) | -0.10 (-0.72) | +5.6 % vs +1.8 %; +5.5 % vs +10.0 % | fails |
| debt | 0.30 (1.97) | 0.13 (0.92) | +5.8 % vs +1.8 %; +5.5 % vs +10.0 % | only before 2000 |
| m2 | 0.18 (1.10) | -0.49 (-4.27) | +5.5 % vs +1.8 %; +3.4 % vs +10.0 % | fails |
| gm2 | 0.05 (0.25) | -0.08 (-0.54) | +2.3 % vs +1.8 %; +3.3 % vs +10.0 % | fails |
| C4 | 0.22 (1.61) | -0.08 (-0.54) | +1.0 % vs -4.2 %; +6.5 % vs +10.0 % | fails |
| etf12 (own halves, split 2015-11) | 0.57 (4.93) | -0.16 (-0.80) | — | fails |

| other horizons, r (t) before · since 2000 | 3 months | 36 months | 60 months | 120 months |
|---|---|---|---|---|
| cb12 | -0.07 (-0.81) · -0.12 (-1.42) | -0.01 (-0.05) · -0.61 (-6.62) | 0.04 (0.43) · -0.61 (-3.26) | -0.10 (-0.72) · -0.37 (-3.10) |
| cbacc | -0.16 (-1.85) · 0.02 (0.25) | 0.01 (0.10) · -0.10 (-0.67) | -0.03 (-0.27) · -0.09 (-1.03) | -0.02 (-0.15) · -0.18 (-1.26) |
| cbwide | 0.15 (1.58) · -0.15 (-1.84) | 0.12 (0.61) · -0.42 (-2.44) | 0.15 (0.87) · -0.51 (-2.28) | 0.15 (0.67) · -0.42 (-5.78) |
| gpr | 0.13 (1.45) · 0.21 (2.65) | -0.17 (-0.78) · 0.34 (1.83) | -0.20 (-0.82) · 0.38 (1.64) | -0.31 (-0.92) · 0.46 (1.64) |
| epu | 0.00 (0.01) · -0.01 (-0.07) | 0.34 (2.39) · -0.26 (-1.59) | 0.34 (3.15) · -0.22 (-0.90) | 0.28 (2.99) · -0.11 (-0.44) |
| debt | 0.13 (1.59) · 0.09 (1.18) | 0.52 (3.81) · 0.01 (0.03) | 0.24 (1.41) · -0.17 (-0.68) | 0.22 (1.90) · -0.70 (-9.12) |
| m2 | 0.05 (0.60) · -0.25 (-3.15) | 0.38 (1.57) · -0.24 (-1.37) | 0.51 (3.75) · -0.06 (-0.30) | 0.55 (5.36) · -0.01 (-0.04) |
| gm2 | 0.04 (0.44) · -0.04 (-0.52) | 0.04 (0.18) · 0.14 (0.57) | -0.11 (-0.43) · 0.40 (1.81) | -0.13 (-0.58) · 0.95 (39.10) |
| C4 | 0.15 (1.78) · -0.03 (-0.36) | -0.13 (-0.91) · -0.54 (-4.75) | -0.25 (-2.08) · -0.61 (-3.48) | -0.21 (-1.94) · -0.56 (-5.30) |

| official buying and the gold price (12-month changes, no publication delay) | 1975–1999 | 2000–2026 |
|---|---|---|
| in the SAME 12 months | -0.10 (-0.69) | -0.10 (-0.71) |
| price first, buying in the NEXT 12 months | 0.21 (1.43) | -0.11 (-0.81) |
| buying first, price in the next 12 months | -0.09 (-0.63) | -0.23 (-1.71) |

Official sector, phases of a year or longer: 1975-01 → 1977-11 selling (gold -2.9 % a year); 1977-12 → 1978-11 buying (gold +31.7 % a year); 1978-12 → 1980-08 selling (gold +93.9 % a year); 1980-09 → 1981-11 buying (gold -34.3 % a year); 1981-12 → 1984-12 selling (gold -7.9 % a year); 1985-01 → 1986-12 buying (gold +14.2 % a year); 1987-01 → 1987-12 selling (gold +21.0 % a year); 1988-01 → 1989-02 buying (gold -17.4 % a year); 1989-03 → 2008-12 selling (gold +3.8 % a year); 2009-04 → 2026-10 buying (gold +9.1 % a year).

What followed 12 months later, 1975–1999: any month: 45 % higher, average +5.5 % (300 months) · central banks were buying: 67 % higher, average +14.8 % (88 months) · were selling: 36 % higher, average +1.6 % (212 months) · buying above 1 % a year: — (0 months)

What followed 12 months later, 2000–2026: any month: 73 % higher, average +12.6 % (310 months) · central banks were buying: 63 % higher, average +10.3 % (190 months) · were selling: 90 % higher, average +16.4 % (120 months) · buying above 1 % a year: 55 % higher, average +6.6 % (119 months)

What followed 12 months later, all: any month: 59 % higher, average +9.1 % (610 months) · central banks were buying: 64 % higher, average +11.7 % (278 months) · were selling: 55 % higher, average +7.0 % (332 months) · buying above 1 % a year: 55 % higher, average +6.6 % (119 months)

Luck test over all 129 method × horizon pairs of both rounds:
| pair | weaker era r | chance alone, this pair | chance after trying them all |
|---|---|---|---|
| goil, 60 months | 0.52 | 0.8 % | 12.8 % |
| goil, 120 months | 0.48 | 2.6 % | 23.9 % |
| goil, 36 months | 0.45 | 0.2 % | 31.7 % |
| real, 120 months | 0.38 | 5.2 % | 56.7 % |
| trend10, 12 months | 0.21 | 2.0 % | 97.4 % |
| fear, 36 months | 0.19 | 0.6 % | 98.6 % |
| fear, 120 months | 0.15 | 2.5 % | 99.8 % |
| dip36, 120 months | 0.14 | 15.4 % | 99.9 % |

Newest central-bank month 2026-10: 37162 t, 12-month change 644 t (+1.8 %); percentile among its own past 93. Others today: cbacc 83, cbwide 93, etf12 39, gpr 91, epu 30, debt 37, m2 39, gm2 21.
