# Is there a better split of the score on the REPAIRED prices? — RESULTS (pre-registration: `weights3_prereg.md`, committed before the run)
Run 2026-12-31 on the page of v20261231d (54 days with repeated old prices left out), `method_lab.cjs --variant scripts/lab/weights2_test.js`, then `weights2_report.cjs`.

1291 sets, 54 month-ends with a 3-month result. 101 sets have a higher 3-month IC than today's split (best: 50/10/10/30 0.1389, 50/10/5/35 0.1386, 50/15/5/30 0.1386, 40/25/5/30 0.1385, 45/15/10/30 0.1384).

| split (Fund. / PEG / Fair value / Momentum) | IC 3 m all (H1 / H2) | IC 12 m H1 / H2 | t vs today | card Main | card All | card Main realistic | fails | verdict |
|---|---|---|---|---|---|---|---|---|
| 35 / 25 / 15 / 25 | 0.1350 (0.1286 / 0.1419) | 0.1054 / 0.2149 | — | 10.9 (24.2 / 0.2), fall 23.0 | 10.1 (26.3 / -2.7), fall 23.0 | 7.8 (17.8 / -0.5), fall 25.2 | — | today |
| E: 25 / 25 / 25 / 25 | 0.1256 (0.1164 / 0.1355) | 0.0996 / 0.2127 | -2.14 | 13.9 (24.5 / 5.2), fall 20.2 | 15.5 (26.9 / 6.2), fall 20.2 | 11.1 (18.8 / 4.6), fall 21.5 | 2 IC 3 m not clearly better; 3 IC 12 m lower in a half; 5 weakest neighbour 0.1197 | FAIL |
| S: 50 / 15 / 5 / 30 | 0.1386 (0.1364 / 0.1410) | 0.1023 / 0.2042 | 0.78 | 10.1 (25.5 / -2.0), fall 18.9 | 10.7 (24.2 / -0.2), fall 18.9 | 8.8 (22.9 / -2.5), fall 19.8 | 1 out-of-block gain -0.0058 (2 of 5); 2 IC 3 m not clearly better; 3 IC 12 m lower in a half; 4 card worse | FAIL |

Out-of-block check of the search: 2022-03–2022-12 → 45/15/10/30 +0.0099 · 2023-01–2023-11 → 55/15/5/25 -0.0062 · 2023-12–2024-10 → 50/10/10/30 +0.0038 · 2024-11–2025-09 → 40/10/5/45 -0.0237 · 2025-10–2026-08 → 35/35/5/25 -0.0128

## Decision: today's split stays (35 / 25 / 15 / 25)
- The picture is the same as on 2026-12-22. The searched split (50 / 15 / 5 / 30) is better on the months it was picked on and worse on the months it had not seen (3 of 5 blocks).
- Equal weights rank the ~270 stocks worse again (t −2.14, both halves), and all 12 splits near it do not reach today's either. The card would have earned more with them (13.9 vs 10.9 % a year, later half 5.2 vs 0.2 %;
  with realistic costs 11.1 vs 7.8 %). That is the second time, but on the same 57 months, so it is not a second piece of evidence. The marks fixed beforehand say ranking decides.
- Do not test again before the freeze ends (2027-12-22). Then judge E on the months after December 2026, which nobody has seen: that would be real evidence.
