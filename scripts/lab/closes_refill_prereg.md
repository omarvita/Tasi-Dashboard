# Refill missing trading days from the OHLCV files — PRE-REGISTRATION (2026-12-22, before any run)
Correctness fix (review #3, C3): Yahoo's spark feed drops single-stock days; the daily OHLCV files hold them with their volume.
Rule: a day missing INSIDE a stock's stored closes is added when data/ohlcv has it with volume > 0 and both neighbours agree with the OHLCV
closes within 2 % (same basis). Nothing stored is changed or removed. Suspended stocks (no trade for 3 months) are left out of the ranks.
Test: method_lab on the same page with the old and the refilled data/market_snapshot.json. Pass = the correctness-fix standard in CLAUDE.md
(card Main and All not lower by > 1 pt in either half, paired t > −1, no Combined IC cell lower by > 0.01, drawdown ≤ +2 pts).
Fail → the refill is not deployed; the gaps stay documented.
