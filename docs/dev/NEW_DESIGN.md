# Test design (`new/index.html`) — notes for the next change

Address: https://omarvita.github.io/Tasi-Dashboard/new/ · started 2026-12-28 on the owner's request: "another design … don't put in the main page, build it in another test page … visualize and build everything with the best design in your opinion".
The main page does not link to it and was not changed for it.

## How it works
- It calculates NOTHING. `../TASI_Dashboard.html` runs in the hidden frame `#eng` (same site → same localStorage, portfolio, Drive sign-in). `boot()` waits until the scores are final, adds a small script to the frame (`BRIDGE`: getters for
  `let` variables such as `allData`; `showToast`, `_pv3UndoOffer` and the redraw functions report to this page) and from then on reads `E.…` (data) and calls `W.…` (functions). The page policy forbids `eval`, therefore a script element.
- Every number is therefore the main page's number. A renamed function there breaks this page → `tests/new_design.test.mjs` checks every used name and form field.
- Saving: the forms here fill in the main page's own forms (`_portV3TxnForm` → `_portV3SaveTxn` …), so its checks, undo and Drive upload apply. Never write to the portfolio directly.
- Everything not redrawn here (settings, targets, tax lots, backtest, import) opens the main page itself as a full-screen sheet (`showOld`).
- "This month" is read line by line from `_pv3TodayHTML()` (`monthList`), so it can never differ from the main page.

## Look
- One idea: deep green ground (`--band`) for the key figure and its chart, white or night below. Lime for good and coral for bad on green, `--up` / `--dn` elsewhere, always with a sign. No other colours: five allocation colours failed the
  colour-blindness check, so each part has its own labelled bar.
- Titles say the finding ("2 to sell, 5 to buy this month"), not the topic. Inter Tight for titles and figures, Inter for text, nothing under 12 px.
- Pictures: value against money put in · target bars (dot = now, zone = target) · score picture (width = weight, height = score) · buy-zone picture (score against distance from the 200-day average) · fair-value line · 100 dots for market breadth ·
  gold "a year later" bars. Charts are plain SVG (`lines`, `columns`, `scatter`, `fvLine`, `hbar`, `spark`).
- Five places: Home, Stocks, Portfolio, Market, More; plus a page per stock (`#s/2222`) and per holding (`#h/<id>`).

## If the owner likes it
Make it the start page (redirect or swap file names) only on his word; then the Android app's start address, `sw.js` SHELL, alert links (`#stock=`, `#gold`, `#alerts`) and the guide must follow.
