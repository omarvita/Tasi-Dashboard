# One "Fundamentals" score — PRE-REGISTRATION (written 2026-12-17, before any run)

Owner request: "combine Buffett and fundamentals criteria and any new additions into one criteria to make the scoring clearer
without reducing the yearly gain". Owner chose "Rebuild and test" (adopt a rebuilt single criteria table only if it does not lower
the yearly gain; otherwise fall back to the exact merge). Everything below is fixed BEFORE the first run. Results go to
`scripts/lab/fundamentals_results.md`; this file is never edited after the first run.

## Baseline
Production code at the commit that adds this file: default weights fundamental 25 / technical 0 / buffett 10 / peg 25 / dcf 15 /
momentum 25; Strategy card = `hold65t200` (card All) / `hold65t200Main` (card Main); lab = `scripts/lab/method_lab.cjs`
(month-ends 2022-03 → latest, split 2024-06-30, point-in-time, 0.155 % per side).

## Today's criteria (from the code)
- Fundamental (`scoreFundamental`, start 50, normalised over −50…162): P/E (sector-relative / absolute; normalized P/E for
  cyclicals), P/B, ROE, Net Margin, Leverage (D/E + debt capacity), Dividend Yield, Free Cashflow, Revenue Growth, Piotroski
  F-score bonus / value-trap guard.
- Buffett (`scoreBuffett`, start 25, normalised over −100…160): P/E (price discipline), P/B, ROE, Net Profit Margin, Leverage (D/E +
  capacity), Free Cashflow, Dividend & Capital Return, Liquidity (current ratio), Revenue Growth Trend, Earnings Growth, Earnings
  Consistency (book), Low depreciation (book) — plus the info-only book rules.
- Overlap (the same idea counted twice): P/E, P/B, ROE, net margin, leverage, free cash flow, dividends, revenue growth.

## Candidates (each = ONE criteria list, each idea once; weight fundamental 35, buffett 0; all other weights unchanged)
- **R1 Fundamental-led**: every criterion of today's Fundamental score keeps its bands and points (incl. the cyclical, bank, REIT,
  negative-equity and value-trap rules). Added once, from Buffett, the criteria Fundamental lacks: Liquidity (current ratio),
  Earnings Growth, Earnings Consistency (book), Low depreciation (book) — with their Buffett points × (212 / 260) (Fundamental's
  points range ÷ Buffett's, so they sit on the same scale). Normalised to 0–100 over the new theoretical min…max (−50 + added
  minima … 162 + added maxima).
- **R2 Buffett-led**: every criterion of today's Buffett score keeps its bands and points. Added once, from Fundamental, what Buffett
  lacks: the Piotroski F-score bonus / value-trap guard — its points × (260 / 212). Normalised over the new min…max.
- **E Exact merge (fallback)**: Fundamentals = (25 × Fundamental + 10 × Buffett) ÷ 35, NOT rounded inside the blend, weight 35.
  Must reproduce today's Combined score on every stock-month (self-check: 0 differences) — if it does not, that is a bug to fix,
  not a result.
- Perturbations (R1, R2): the cross-scale factor on the added criteria × 0.6 and × 1.4.

## Pass rule (Rule B of the 2026-12 studies)
Combined rank IC at 3 m and 12 m not lower in either half; card Main AND card All CAGR not lower in either half; card Main max
drawdown not worse by more than 2 pts. A candidate passes only if its primary AND both perturbations pass.

## Decision (fixed now)
Adopt R1 if it passes; else R2 if it passes; else E. Report paired monthly t vs baseline and per-year card Main returns for whatever
is adopted. Weights migration for stored settings: buffett weight is added to fundamental (a stored 25/…/10 becomes 35/…/0).
