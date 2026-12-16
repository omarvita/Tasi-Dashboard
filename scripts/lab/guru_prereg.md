# Fund-manager strategies — PRE-REGISTRATION (written 2026-12-16, before any run)

Owner request: test the strategies from the fund-manager research on TASI; change the score / Strategy card
ONLY for rules that pass. Everything below is fixed BEFORE the first lab run. Results go to
`scripts/lab/guru_results.md`. Nothing here may be edited after the first run except to append results.

## Baseline
Production code at the commit that adds this file, default weights 25/0/10/25/15/25, the current card
(`hold65t200` = card All, `hold65t200Main` = card Main: 10 slots, keep rank ≤ 25 & Combined ≥ 65, new buys
rank ≤ 25 and above the 200-day average). Lab = `scripts/lab/method_lab.cjs` (month-ends 2022-03 → latest,
split 2024-06-30, point-in-time statements, 0.155 % per side). The cloud option is NOT part of the baseline.

## Pass rules (same as the 2026-12 technical / fair-value / S-R studies)
- **Rule A (stand-alone factor)**: rank IC > 0 in BOTH halves at 3 m AND 12 m, and overlap-adjusted t ≥ 2.
- **Rule B (score change)**: Combined rank IC at 3 m and 12 m not lower in either half; card Main and card
  All CAGR not lower in either half; card Main max drawdown not worse by more than 2 pts.
- **Rule C (card filter or card option)**: card Main and card All CAGR not lower in either half; card Main
  max drawdown not worse by more than 2 pts.
- **Robustness**: a candidate is adopted only if the PRIMARY definition passes AND both listed
  perturbations pass the same rule. The one listed alternative definition is reported, never adopted
  instead of the primary.

## Common definitions (point-in-time: only statements known at t, price / market cap at t)
- Non-financial = sector not in {Banking, Financial Services, Insurance, REITs}.
- EV = market cap + short_term_debt + long_term_debt + minority_interest − cash_and_equivalents
  (newest balance sheet known at t). A null debt / minority line counts as 0 when that balance sheet has
  total_assets. EV ≤ 0 → not eligible.
- TTM = sum of the 4 newest consecutive quarters known at t (dashboard `_ttmSum` rules; half-year filers
  via the existing half-year handling); no TTM → latest annual figure.
- Net share change (12 m) = shares now ÷ shares 12 months earlier − 1, after removing bonus issues /
  splits with the dashboard's share-factor timeline (`_shareFactorTimeline` / `_corpEv`); an unlisted
  bonus issue (unexplained jump ≥ 15 %) → n/a.
- Percentile ranks are taken among the stocks with a value on that date (all markets for card All, Main
  only for card Main — same universe the card ranks), ties averaged.

## Candidates

### S1 — Enterprise-value earnings yield in the Fundamental score (Rule B)
- Primary: EVY = TTM operating income ÷ EV. For non-financials, the Fundamental score's P/E band points
  are replaced by points from EVY's percentile p ∈ [0,1], mapped linearly onto the SAME range of points
  the P/E bands give to profitable stocks (lowest band → p = 0, highest band → p = 1). Operating income
  ≤ 0 → the points the P/E block gives a loss-maker. All existing guards stay (cyclical withholding
  `_withholdCheapCredit` / `_peUnreliable`, normalized earnings logic is replaced only for the P/E slot).
  Financials keep their P/E logic unchanged.
- Alternative (report only): TTM EBITDA ÷ EV.
- Perturbations: point range × 0.6 and × 1.4 (around its midpoint).

### S2 — Shareholder yield net of dilution in the Fundamental score (Rule B)
- Primary: SHY = 12-month dividend yield (the dashboard's own `_dyFromEvents` basis) − net share change
  (12 m) + (total debt 12 months earlier − total debt now) ÷ market cap, total debt = short + long-term
  debt. The dividend-yield band points in the Fundamental score are replaced by points from SHY's
  percentile, mapped linearly onto the same point range the yield bands use. Missing share change → use
  0 for it; missing debt history → debt part 0.
- Alternative (report only): net payout yield = dividend yield − net share change (no debt part).
- Perturbations: point range × 0.6 and × 1.4.

### S3 — Earnings surprise (SUE)
- SUE = (EPS of the newest quarter known at t − EPS of the same quarter a year earlier) ÷ standard
  deviation of the last up-to-8 such year-on-year changes (needs ≥ 4 changes; else n/a). Half-year filers:
  same with half-years. EPS = net income (common where present) ÷ that period's ordinary shares, both
  bonus-adjusted to the same basis.
- S3a factor: Rule A (report only — never adopted on its own).
- S3b card filter: no NEW buy when SUE ≤ −1 (holdings are never sold for it). Rule C.
  Perturbations: thresholds −0.5 and −1.5.
- S3c momentum slot: the momentum component becomes the average of the 12-1 momentum percentile and the
  SUE percentile (SUE n/a → momentum alone). Rule B. Perturbations: 1/3 and 2/3 SUE share.

### S4 — Trending Value as a second Strategy-card option (Rule C vs the current card)
- Value Composite 2 = average of the percentiles of: earnings yield (TTM net income ÷ market cap),
  book ÷ price, sales ÷ price, EBITDA ÷ EV, operating cash flow ÷ market cap, SHY (S2 primary); a stock
  needs ≥ 4 of the 6. Higher = cheaper.
- Rule (monthly, 10 equal slots, unfilled = cash): candidates = cheapest 30 % by the composite; buy the
  best 6-month total-return (126 sessions, repaired TR series) among them, new buys only above the
  200-day average; keep a holding while it stays in the cheapest 50 % AND its 6-month return is in the
  better half of the universe. Main version (Main only, Main ranks) and All version.
- Pass = TV-Main vs card Main AND TV-All vs card All under Rule C.
- Perturbations: cheapest 20 % and 40 % (keep band unchanged).

### Cheap rows (one rule each, no adoption without the robustness step)
- V1 avoid the wildest fifth: no new buy for a stock in the top volatility quintile (12-month daily
  volatility of the repaired close series; quintile among the card's universe). Rule C. Perturbations:
  top quartile, top sixth.
- V2 buy/hold spread: new buys only rank ≤ 12, keep while rank ≤ 25 (score ≥ 65 as now). Rule C.
  Perturbations: buy rank ≤ 10 and ≤ 15.
- V3 gross profitability: for stocks reporting gross profit, the Net Margin band points in the Fundamental
  score are replaced by points from the percentile of TTM gross profit ÷ total assets, same point range.
  Rule B. Perturbations: point range × 0.6 / × 1.4.

## Permanent guru lab rows (information for the Guru checks tab; never adopted; group 'guru')
Main Market only, 10 equal slots, monthly, keep while the guru rank ≤ 25 (or the guru's own keep rule),
NO 200-day gate (pure versions), unfilled = cash, from the first month where ≥ 50 % of ranked Main stocks
have the metric:
- `guruAcq` Acquirer's Multiple: top 10 non-financials by EVY (S1 primary).
- `guruMagic` Magic Formula: non-financials, rank EVY + rank ROC (ROC = TTM operating income ÷ (net
  working capital + (total assets − current assets)); PP&E is not fetched — proxy), lowest rank sum.
- `guruTV` Trending Value pure (S4 rule without the 200-day gate).
- `guruShy` Shareholder yield: top 10 by SHY.
- `guruCons` Conservative Formula: lower-volatility half (12-month vol), then average of the 12-1 momentum
  and net-payout-yield percentiles, top 10.
- `guruGraham` Graham (5-year defensive version): stocks passing ≥ 5 of {profit every available year,
  dividend every available year, EPS up ≥ 1/3 pro-rata over the available years, P/E (3-yr avg EPS) ≤ 15,
  P/E × P/B ≤ 22.5, current ratio ≥ 2, long-term debt ≤ net current assets}, ranked by P/E × P/B ascending.
- `guruCanslim` CAN SLIM (data version): latest-quarter EPS ≥ +20 % y/y, annual EPS up in each of the last
  3 available years, share count not up > 5 % over 12 m (bonus-adjusted), within 15 % of the 52-week
  high, ranked by 12-month relative strength; only months when TASI is above its 200-day average
  (else cash).
Each row reports CAGR, H1/H2, max DD, turnover, average invested, first month.
