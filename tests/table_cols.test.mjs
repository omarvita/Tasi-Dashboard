#!/usr/bin/env node
// Unit tests for the screener table's ⚙ Columns chooser and the Momentum / Rank / Trend columns in
// TASI_Dashboard.html: the stored-preference parser (_parseTableCols), the generated hide-CSS
// (_tableColsCss) and structural checks that every chooser column has a header and a row cell.
// The REAL functions are extracted by name (brace-matched) and run in an isolated vm context.
// Run: node tests/table_cols.test.mjs — also imported by tests/run_tests.mjs (same CI step).
// Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
function extractFunction(name) {
  const m = new RegExp(`function ${name}\\(`).exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const ctx = vm.createContext({ console });
for (const re of [/^const TABLE_COLS = \[[\s\S]*?\n\];/m, /^const TABLE_COLS_KEY = [^;\n]+;/m, /^const TABLE_COLS_DEFAULT_HIDDEN = [^;\n]+;/m, /^const TABLE_COLS_LEGACY = [^;\n]+;/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0].replace(/^const /, 'globalThis.'), ctx);
}
for (const fn of ['_parseTableCols', '_tableColsCss', '_tableColsStored']) vm.runInContext(extractFunction(fn), ctx);
const { _parseTableCols, _tableColsCss, _tableColsStored, TABLE_COLS, TABLE_COLS_KEY, TABLE_COLS_DEFAULT_HIDDEN, TABLE_COLS_LEGACY } = ctx;

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}
const KEYS = TABLE_COLS.map(c => c.k);

// ════════ column list ════════
eq(TABLE_COLS_KEY, 'tasi_table_cols', 'preference key is tasi_table_cols');
eq(new Set(KEYS).size, KEYS.length, 'column keys are unique');
eq(KEYS.every(k => /^[a-z]+$/.test(k)), true, 'column keys are plain lowercase words (safe in a CSS class / data attribute)');
eq(['mo', 'rk'].every(k => KEYS.includes(k)), true, 'Momentum and Rank columns are in the chooser');
eq(['tk', 'co'].some(k => KEYS.includes(k)), false, 'ticker and company are not choosable (always shown)');
eq(TABLE_COLS_DEFAULT_HIDDEN.length, 0, 'default: every column visible');
eq(TABLE_COLS.every(c => typeof c.label === 'string' && c.label.length > 0), true, 'every column has a label');

// ════════ _parseTableCols — stored value → hidden keys ════════
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['pe', 'te'] }), KEYS), ['pe', 'te'], 'saved format {v:1,hidden} round-trips');
eq(_parseTableCols({ v: 1, hidden: ['fs'] }, KEYS), ['fs'], 'an already-parsed object is accepted');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['pe', 'zz', 'tk', 'co', 'momentum'] }), KEYS), ['pe'], 'unknown keys (removed/renamed columns, ticker, company) are ignored');
// A preference saved by an older version (before the Momentum / Rank columns existed) only lists what
// was hidden then — the new columns are not in it, so they start visible.
const oldKeys = KEYS.filter(k => k !== 'mo' && k !== 'rk');
const oldSaved = JSON.stringify({ v: 1, hidden: oldKeys.filter(k => k === 'te' || k === 'pe') });
const parsedOld = _parseTableCols(oldSaved, KEYS);
eq(parsedOld, ['pe', 'te'], 'an older preference keeps what it hid');
eq(parsedOld.includes('mo') || parsedOld.includes('rk'), false, 'columns added later default to visible');
// …and a future column the current version does not know is simply dropped
eq(_parseTableCols(JSON.stringify({ v: 2, hidden: ['pe', 'roic'] }), KEYS), ['pe'], 'a newer version\'s extra column key is ignored, the rest still applies');
eq(_parseTableCols('["eg","eg","vw"]', KEYS), ['eg', 'vw'], 'a bare array of keys is accepted, duplicates removed');
eq(_parseTableCols([1, null, {}, 'sig', ['pe']], KEYS), ['sig'], 'non-string entries are ignored');
for (const junk of ['not json', '', null, undefined, 42, true, '{"hidden":"pe"}', '{}', '[]', '{"hidden":null}', '"pe"']) {
  eq(_parseTableCols(junk, KEYS), [], `junk stored value ${JSON.stringify(junk)} → nothing hidden (all visible)`);
}
eq(_parseTableCols(JSON.stringify({ hidden: ['pe'] }), null), [], 'no valid key list → nothing hidden');
eq(_parseTableCols(JSON.stringify({ hidden: KEYS }), KEYS), KEYS, 'every optional column can be hidden');

// ════════ _tableColsCss — hidden keys → CSS ════════
eq(_tableColsCss([]), '', 'nothing hidden → no CSS');
eq(_tableColsCss(['pe']), '#scr-tbl .col-pe{display:none!important}', 'one hidden column → one ID-scoped !important rule');
eq(_tableColsCss(['pe', 'eg']), '#scr-tbl .col-pe,#scr-tbl .col-eg{display:none!important}', 'several hidden columns → one rule');
eq(/#scr-tbl \.mob-sig-b/.test(_tableColsCss(['sig'])), true, 'hiding Signal also hides the phone card\'s signal chip');
eq(/#scr-tbl \.mob-sig-b/.test(_tableColsCss(['pe'])), false, 'the card\'s signal chip stays when Signal is visible');
const rkCss = _tableColsCss(['rk']);
eq(/#scr-tbl \.mob-rk/.test(rkCss) && /body\.mob-full #scr-tbl \.col-tk\{left:0!important\}/.test(rkCss), true, 'hiding Rank hides the card\'s #N chip and moves the sticky ticker to the left edge');
eq(_tableColsCss(['pe', 'x y', 'a{', '']), '#scr-tbl .col-pe{display:none!important}', 'malformed keys never reach the stylesheet');
eq(_tableColsCss(null), '', 'null → no CSS');

// ════════ structure: every chooser column has a header and a row cell ════════
const theadM = html.match(/<table id="scr-tbl">\s*<thead><tr>([\s\S]*?)<\/tr><\/thead>/);
eq(!!theadM, true, 'screener table has id scr-tbl (the hide rules are scoped to it)');
const thead = theadM ? theadM[1] : '';
const rt = extractFunction('renderTable');
const rowTpl = rt.slice(rt.indexOf('<tr class="data-row"'));
for (const k of KEYS) {
  eq(new RegExp(`<th class="col-${k}"`).test(thead), true, `header has class col-${k}`);
  eq(new RegExp(`<td class="[^"]*\\bcol-${k}\\b`).test(rowTpl), true, `row cell has class col-${k}`);
}
eq(/<th class="col-tk"/.test(thead) && /<td class="[^"]*\bcol-tk\b/.test(rowTpl), true, 'ticker header + cell carry col-tk (sticky in ⊞ All Columns)');
const nTh = (thead.match(/<th\b/g) || []).length, nTd = (rowTpl.match(/<td\b/g) || []).length;
eq(nTh, nTd, `header and row have the same number of columns (${nTh} / ${nTd})`);
eq(/colspan="(\d+)"/.test(rt) && +rt.match(/colspan="(\d+)"/)[1] >= nTh, true, '"No results" row spans every column');
eq(/tr\.data-row td:nth-child/.test(html), false, 'phone card layout no longer positions cells by nth-child (adding a column cannot shift it)');
eq(/data-sk="momScore"/.test(thead) && /onclick="sk\('momScore'\)"/.test(thead), true, 'Momentum header sorts by momScore');
eq(/data-sk="liveRank"/.test(thead) && /onclick="sk\('liveRank'\)"/.test(thead), true, 'Rank header sorts by liveRank');
eq(/<option value="momScore">/.test(html), true, 'sort menu offers Momentum (phone cards have no headers)');
{
  const m = html.match(/^const VALID_SORT_KEYS = new Set\((\[[^\]]*\])\)/m);
  const keys = m ? JSON.parse(m[1].replace(/'/g, '"')) : [];
  eq(keys.includes('momScore') && keys.includes('liveRank'), true, 'momScore / liveRank sorts survive a reload (VALID_SORT_KEYS)');
  const a = html.match(/^const SORT_ASC_DEFAULT = new Set\((\[[^\]]*\])\)/m);
  const asc = a ? JSON.parse(a[1].replace(/'/g, '"')) : [];
  eq([asc.includes('liveRank'), asc.includes('momScore')], [true, false], 'rank sorts 1 → N first; momentum sorts strongest first');
}
eq(/mom_col:\s*'Momentum \(12-1\): how much the stock rose over the past 12 months, skipping the latest month, ranked against all stocks \(100 = strongest\)\. The backtest\\'s strongest single signal/.test(html), true, 'Momentum column tooltip text (TIPS.mom_col)');
eq(/d\.liveRank/.test(rowTpl) || /d\.liveRank/.test(rt), true, 'rank cell reads d.liveRank (set by the scoring pass)');

// ════════ Trend column (price vs 200-day average — the 📋 Strategy card's trend entry rule) ════════
eq(KEYS.includes('trd'), true, 'Trend column is in the ⚙ Columns chooser (key trd)');
eq(TABLE_COLS.find(c => c.k === 'trd').card, 'trend line', 'phone cards show the trend (own line)');
// an older saved preference (before the Trend column) does not hide it
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['te', 'pe'] }), KEYS).includes('trd'), false, 'Trend column starts visible for an older saved preference');
eq(_tableColsCss(['trd']), '#scr-tbl .col-trd{display:none!important}', 'hiding Trend → one rule (cards and ⊞ All Columns included)');
eq(/data-sk="trendPct"/.test(thead) && /onclick="sk\('trendPct'\)"/.test(thead), true, 'Trend header sorts by trendPct');
eq(/<option value="trendPct">/.test(html), true, 'sort menu offers Trend (phone cards have no headers)');
{
  const m = html.match(/^const VALID_SORT_KEYS = new Set\((\[[^\]]*\])\)/m);
  const keys = m ? JSON.parse(m[1].replace(/'/g, '"')) : [];
  eq(keys.includes('trendPct'), true, 'trendPct sort survives a reload (VALID_SORT_KEYS)');
  const a = html.match(/^const SORT_ASC_DEFAULT = new Set\((\[[^\]]*\])\)/m);
  eq((a ? JSON.parse(a[1].replace(/'/g, '"')) : []).includes('trendPct'), false, 'trend sorts furthest above the average first');
}
eq(/if\(sortKey==='trendPct'\)\{ try\{ _trendPctRefresh\(filtData\); \}catch\(e\)\{\} \}/.test(extractFunction('applySort')), true, 'd.trendPct is refreshed before sorting on it');
eq(/_trend200\(d\)/.test(extractFunction('_trendPctRefresh')), true, 'the column uses the one trend definition (_trend200)');
eq(/_showTrd/.test(rt) && /_trendPctRefresh\(\[d\]\)/.test(rt) && /'▲':'▼'/.test(rt), true, 'row cell: ▲ / ▼ with the % vs the 200-day average (skipped while hidden)');
eq(/td\.col-inf \{ display:flex;[^}]*grid-row:4;/.test(html) && ['trd', 'pe', 'dy', 'cap'].every(k => new RegExp(`<td class="col-inf">.*<span class="col-${k}"`).test(html)), true, 'phone card: trend, P/E with its sector, dividend and size on one line under the scores (owner 2026-12-28); each keeps its column class, so ⚙ Columns hides it there too');
eq(/body\.mob-full \.col-tr, body\.mob-full \.col-trd,/.test(html), true, '⊞ All Columns shows the Trend column');
{
  const csv = extractFunction('exportCSV');
  eq(/,Rank,Trend vs 200-day avg,Fundamentals'/.test(csv) && /_trend200\(d\)/.test(csv), true, 'CSV export: Trend vs 200-day avg column, then Fundamentals (last, added 2026-12-17)');
  eq(/,Fundamental,Technical,Buffett,Combined,/.test(csv), true, 'CSV export keeps the Fundamental / Buffett part columns where they were (older sheets still read)');
  eq(/_fundsShown\(d\)/.test(csv) && /_fundsShown\(d\)/.test(extractFunction('exportJSONFlat')) && /fundamentals:/.test(extractFunction('exportJSONFlat')) && /\tFundamentals'/.test(extractFunction('exportTSV')), true, 'CSV / JSON / TSV exports add the one Fundamentals score (the value on screen)');
}
eq(/trend_col:\s*'Trend: price vs its 200-day average/.test(html), true, 'Trend column tooltip text (TIPS.trend_col)');

// ════════ ONE Fundamentals column (2026-12-17: the Fundamental and Buffett score columns → 'fs') ════════
eq(KEYS.includes('fs') && !KEYS.includes('fu') && !KEYS.includes('bu'), true, 'the chooser has ONE Fundamentals column (fs) — no separate Fundamental (fu) / Buffett (bu) columns');
eq(TABLE_COLS.find(c => c.k === 'fs').label, 'Fundamentals score', 'chooser label');
eq(JSON.stringify(TABLE_COLS_LEGACY), JSON.stringify({ fs: ['fu', 'bu'] }), 'fs replaces fu + bu');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['fu', 'bu'] }), KEYS), ['fs'], 'a saved preference that hid BOTH old score columns hides the Fundamentals column');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['pe', 'bu', 'te', 'fu'] }), KEYS), ['pe', 'te', 'fs'], '… together with the other hidden columns');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['fu'] }), KEYS), [], 'only one of them hidden → Fundamentals stays visible (the user still wanted the other)');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['bu', 'te'] }), KEYS), ['te'], '… (Buffett only hidden) → visible');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: ['fs', 'fu', 'bu'] }), KEYS), ['fs'], 'a list saved by this version (fs + the old keys) → fs once');
eq(_tableColsStored(['pe', 'fs']), ['pe', 'fs', 'fu', 'bu'], 'saving: a hidden Fundamentals column also writes the old keys (additive — an older copy of the page keeps hiding its two columns)');
eq(_tableColsStored(['pe']), ['pe'], 'saving: Fundamentals visible → the old keys are not written');
eq(_parseTableCols(JSON.stringify({ v: 1, hidden: _tableColsStored(['fs', 'rk']) }), KEYS), ['fs', 'rk'], 'save → load round-trip');
eq(/data-sk="fundsScore"/.test(thead) && /onclick="sk\('fundsScore'\)"/.test(thead) && />Fundamentals <span class="tha">/.test(thead), true, 'Fundamentals header sorts by fundsScore');
eq(/<option value="fundsScore">Sort: Fundamentals<\/option>/.test(html) && !/<option value="buffett">|<option value="fundamental">/.test(html), true, 'sort menu: Sort: Fundamentals (no separate Fundamental / Buffett sorts)');
{
  const m = html.match(/^const VALID_SORT_KEYS = new Set\((\[[^\]]*\])\)/m);
  const keys = m ? JSON.parse(m[1].replace(/'/g, '"')) : [];
  eq([keys.includes('fundsScore'), keys.includes('fundamental'), keys.includes('buffett')], [true, false, false], 'fundsScore sort survives a reload (VALID_SORT_KEYS); the old keys are migrated, not kept');
  eq(/s\.sortKey==='fundamental'\|\|s\.sortKey==='buffett'\)\?'fundsScore'/.test(extractFunction('restoreUIState')), true, 'a saved Fundamental / Buffett sort comes back as the Fundamentals sort');
}
eq(/if\(sortKey==='fundsScore'\)\{ for\(const d of filtData\)\{ try\{ d\.fundsScore=_fundsScore\(d\);/.test(extractFunction('applySort')), true, 'd.fundsScore (the one Fundamentals score) is refreshed before sorting on it');
eq(/<td class="col-fs" title="[\s\S]*?\}\)\(\)\}">\$\{unscored\?'<span class="nav">—<\/span>':bar\(_fundsShown\(d\)\?\?50\)\}<\/td>/.test(rowTpl), true, 'row cell shows the rounded Fundamentals score (bar), — when unscored');
eq(/\.col-co,\.col-eg,\.col-te,\.col-vw,\.col-sig \{ display:none !important; \}/.test(html) && /td\.col-fs::before  \{ content:'FUNDAM\.'; \}/.test(html) && /body\.mob-full \.col-fs, body\.mob-full \.col-te,/.test(html), true, 'phone cards show it (owner 2026-12-23), and ⊞ All Columns too');
eq(['sc', 'fs', 'peg', 'mo', 'tr'].map(k => +(new RegExp(`td\\.col-${k}\\s+\\{ grid-row:3; order:(\\d)`).exec(html) || [])[1]), [1, 2, 3, 4, 5], 'card figures: the score first, then its four parts');
eq(/@media \(hover:hover\)\{tr\.data-row:hover td\{/.test(html) && !/\ntr\.data-row:hover td\{background/.test(html), true, 'no leftover highlight after a tap on a touch screen');

console.log(`table columns tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
