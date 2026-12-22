# Earnings quality, SEC P/E and shipping — RESULTS (pre-registration: `earnings_quality_prereg.md`, committed before the first run)

Run 2026-12-22 on the page code of the commit that adds this file (all three fixes implemented; the next commit removes the two that failed).
`bash scripts/lab/earnings_quality_run.sh <out> <old checkout>` (~2 min) → `node scripts/lab/earnings_quality_report.cjs <out>`.

Baseline check: new page with all fixes off = old page (monthly returns of both cards and every IC): identical. Self-checks ok in all runs: true.

| run | card Main (H1 / H2) | DD | card All (H1 / H2) | IC 3 m H1 / H2 | IC 12 m H1 / H2 | paired t Main / All | fails | verdict |
|---|---|---|---|---|---|---|---|---|
| baseline | 12.5 (21.4 / 5.0) | 21.2 | 12.6 (26.2 / 1.6) | 0.1490 / 0.1324 | 0.1163 / 0.2087 | — | — | — |
| F1 SEC P/E | 12.4 (21.4 / 4.9) | 21.2 | 12.4 (26.2 / 1.1) | 0.1490 / 0.1320 | 0.1163 / 0.2080 | -0.20 / -0.45 | — | PASS |
| F2 gate 0.50 | 12.5 (24.1 / 3.0) | 20.1 | 13.1 (27.5 / 1.5) | 0.1513 / 0.1335 | 0.1195 / 0.2095 | -0.09 / 0.26 | Main H2 | FAIL |
| F2 gate 0.40 | 13.2 (24.1 / 4.1) | 20.1 | 13.3 (27.5 / 1.7) | 0.1510 / 0.1337 | 0.1191 / 0.2106 | 0.38 / 0.33 | — | PASS |
| F2 gate 0.66 | 12.6 (24.1 / 3.1) | 20.1 | 13.1 (27.5 / 1.5) | 0.1512 / 0.1316 | 0.1195 / 0.2090 | -0.05 / 0.26 | Main H2 | FAIL |
| F3 shipping | 12.4 (24.9 / 2.2) | 21.2 | 10.2 (23.5 / -0.7) | 0.1489 / 0.1321 | 0.1157 / 0.2080 | -0.08 / -1.36 | Main H2, All H1, All H2, t All | FAIL |
| F1 + F2 + F3 | 12.6 (27.5 / 0.5) | 20.1 | 11.8 (27.3 / -0.7) | 0.1512 / 0.1327 | 0.1190 / 0.2081 | -0.04 / -0.44 | Main H2, All H2 | FAIL |

F2 (0.50) flags 365 stock-months: 2110 equity ×22, 6060 nonop ×16, 4250 revenue ×15, 2060 nonop ×15, 4001 nonop ×15, 2080 nonop ×13, 2250 nonop ×13, 4150 revenue ×13, 6020 nonop ×13, 2100 nonop ×13, 4072 nonop ×13, 4180 nonop ×13, 4250 nonop ×13, 2150 nonop ×11, 6090 nonop ×11, 2050 nonop ×11, 4192 nonop ×11, 6013 nonop ×11, 2210 nonop ×10, 2140 revenue ×10, 6040 nonop ×9, 9610 nonop ×9, 2140 nonop ×8, 2170 revenue ×8, 4180 revenue ×8, 2340 nonop ×8, 2040 nonop ×7, 4020 nonop ×7, 4280 nonop ×6, 4008 nonop ×6, 4280 revenue ×5, 7040 nonop ×5, 4170 nonop ×4, 2180 nonop ×4, 3090 nonop ×4, 6040 revenue ×3, 2160 nonop ×1, 4031 nonop ×1.

## Decision (as fixed in the pre-registration)
- **F1 SEC P/E: ADOPTED** — a bug fix, harmless in the test.
- **F2 earnings-quality gate: NOT in the scores.** It improved all four rank ICs, card All and the drawdown, but card Main lost 2.0 pts in the
  second half (limit 1.0) at the primary threshold and at 0.66. Only 0.40 passes; choosing it now would be picking the winner after the
  race. It is an information-only warning (stock page, screener, Strategy card).
- **F3 shipping as cyclical: NOT in the scores** (four points failed). The existing "profit N× its average" note already covers it.
- F1 alone is the adopted set, so no combined re-test is needed.
