# Is there a better split of the Combined score? — RESULTS (pre-registration: `weights2_prereg.md`, committed before the run)
Run 2026-12-22 on the snapshot with the missing trading days filled in. `method_lab.cjs --variant scripts/lab/weights2_test.js`, then
`node scripts/lab/weights2_report.cjs <out.json>`.

1291 sets, 54 month-ends with a 3-month result. 99 sets have a higher 3-month IC than today's split (best: 50/10/5/35 0.1430, 50/10/10/30 0.1429, 50/20/5/25 0.1427, 40/25/5/30 0.1427, 55/5/10/30 0.1425).

| split (Fund. / PEG / Fair value / Momentum) | IC 3 m all (H1 / H2) | IC 12 m H1 / H2 | t vs today | card Main | card All | card Main realistic | fails | verdict |
|---|---|---|---|---|---|---|---|---|
| 35 / 25 / 15 / 25 | 0.1393 (0.1475 / 0.1311) | 0.1149 / 0.2087 | — | 11.4 (21.8 / 2.8), fall 21.1 | 12.5 (26.6 / 1.0), fall 21.1 | 8.8 (16.7 / 2.0), fall 23.5 | — | today |
| E: 25 / 25 / 25 / 25 | 0.1302 (0.1349 / 0.1255) | 0.1094 / 0.2056 | -2.19 | 14.9 (23.2 / 7.9), fall 18.0 | 15.6 (25.7 / 7.2), fall 18.0 | 12.4 (19.1 / 6.6), fall 19.1 | 2 IC 3 m not clearly better; 3 IC 12 m lower in a half; 5 weakest neighbour 0.1243 | FAIL |
| S: 50 / 15 / 5 / 30 | 0.1423 (0.1542 / 0.1305) | 0.1117 / 0.1989 | 0.69 | 12.7 (28.1 / 0.4), fall 17.8 | 13.1 (28.4 / 0.7), fall 17.8 | 10.8 (24.5 / -0.3), fall 19.6 | 1 out-of-block gain -0.0092 (1 of 5); 2 IC 3 m not clearly better; 3 IC 12 m lower in a half; 4 card worse | FAIL |

Out-of-block check of the search: 2022-03–2022-12 → 45/15/10/30 +0.0094 · 2023-01–2023-11 → 55/15/10/20 -0.0182 · 2023-12–2024-10 → 50/5/15/30 -0.0014 · 2024-11–2025-09 → 40/10/5/45 -0.0244 · 2025-10–2026-08 → 35/35/5/25 -0.0116

## Decision: today's split stays (35 / 25 / 15 / 25)
- Searching finds nothing real: the sets that looked best on four blocks did WORSE than today's on the fifth in 4 of 5 cases.
- Equal weights rank stocks significantly worse (t −2.19). The card earned more with them (14.9 vs 11.4 %, later half 7.9 vs 2.8 %) — ten stocks at a
  time, against the ranking evidence of ~270 stocks a month, is luck, and the rule fixed beforehand says ranking decides. Reported to the owner.
