# Earnings quality, SEC P/E and shipping — PRE-REGISTRATION (written 2026-12-22, before any run)

Owner 2026-12-22: "yes do all" (full review #3, item A1/A2). These are CORRECTNESS fixes: an input the scores read is wrong or does not
mean what the score assumes. They are not new ideas for more return, so they must do no harm; they need not prove a gain.
Fixed before the first run; results go to `earnings_quality_results.md`; this file is not edited afterwards.

## Baseline
Production page at the commit that adds this file. Default weights, card Main = `hold65t200Main`, card All = `hold65t200`,
`scripts/lab/method_lab.cjs`, month-ends 2022-03 → latest, split 2024-06-30.

## Pass test (non-inferiority)
1. card Main AND card All: CAGR not lower by more than 1.0 pt in either half;
2. paired monthly t vs baseline > −1 for both cards;
3. Combined rank IC (3 m, 12 m) not lower by more than 0.010 in either half;
4. card Main max drawdown not worse by more than 2 pts.

## F1 — SEC-type P/E bug (bug fix; applied if the unit tests pass, effect reported, only a FAIL of the test above would stop it)
Earnings to ordinary shareholders over the last 4 quarters. Today Yahoo's common net income is dropped when it is more than 80 % away from net
income, and the EPS × shares reading is used only when NO quarter has Yahoo's figure. New: when at least one of the 4 quarters lacks a usable
common figure, and EPS × period-end shares shows a deduction > 2 % of |net income| in EVERY one of the 4 quarters, each quarter uses Yahoo's
common figure when it is within 10 % of EPS × shares (or 2 % of |net income|), else EPS × shares. Otherwise nothing changes.

## F2 — Earnings that are not from the business (non-financial companies: not Banking, Insurance, REITs, Financial Services)
Flag when last-12-month net income is positive and any of:
- (a) equity to ordinary shareholders ≤ 0 (newest balance sheet);
- (b) net income > revenue (last 12 months);
- (c) more than 50 % of net income did not come from operations: Σ(net income − operating income) over the quarters that report both
  (at least 3 of the last 4 consecutive quarters; else the newest annual report) ÷ net income > 0.50.
(b) and (c) do NOT flag when that is the company's normal pattern (holding companies with steady associate income): median of
(net income − operating income) ÷ net income over the profitable annual reports among the last 5 (at least 2) ≥ 0.40.
Effect when flagged — positive points are withheld (0), penalties stay, exactly like the existing "single-year cyclical" guard:
Fundamental P/E, ROE, Net Margin; Buffett P/E, ROE, margin, Earnings Growth (and their pass flags); PEG at most 50; the P/E method is left out
of the fair value (a fair value that then has no other method is not scored, like today's P/E-only estimates).
Perturbations: threshold 0.40 and 0.66.

## F3 — Shipping is a cyclical industry
Companies whose TradingView industry is "Marine Shipping" are treated like the commodity-cyclical sectors (freight rates): normalized P/E,
through-cycle ROE and margin, normalized EPS in the P/E fair value, PEG guard. Sector (Transportation) and its other tables stay.

## Decision (fixed now)
Test F1, F2 (+ perturbations), F3 one at a time, then F1 + F2 + F3 together. Adopt each fix that passes alone (F2: primary and both
perturbations); then the adopted set together must pass too, else drop the one with the worst paired t and re-test. If a scored fix is not
adopted it becomes an information-only warning on the stock page, the screener and the Strategy card.
Whatever the result, the Strategy card shows a warning on every row whose earnings are flagged by F2.
