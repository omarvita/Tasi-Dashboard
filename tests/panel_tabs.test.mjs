#!/usr/bin/env node
// Unit + structural tests for the 💼 Portfolio and 🧪 Backtest panel tabs in TASI_Dashboard.html
// (_PTABS and the _ptab* helpers): stored-tab parsing, the tab bar / pane markup (ARIA wiring, exactly
// one selected tab and one visible pane), and that every pane key the renderers fill and every deep
// link (showBacktestPanel('tab'…), _btTabLink('tab'…)) names a real tab — so a renamed or added tab
// can never leave a card without a home. The REAL code is extracted by name and run in a vm context.
// Run: node tests/panel_tabs.test.mjs — also imported by tests/run_tests.mjs (same CI step).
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

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`); }
}

// ── sandbox: localStorage stub + the real helpers ──
const store = new Map();
const ctx = vm.createContext({
  console,
  localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } },
});
const ptabsSrc = html.match(/^const _PTABS = \{[\s\S]*?\n\};/m);
if (!ptabsSrc) throw new Error('const _PTABS not found in TASI_Dashboard.html');
vm.runInContext(ptabsSrc[0].replace(/^const /, 'globalThis.'), ctx);
for (const fn of ['escapeHTML', '_jsArg', '_ptabParse', '_ptabCur', '_ptabSet', '_ptabBarHTML', '_ptabPanesHTML']) vm.runInContext(extractFunction(fn), ctx);
const { _PTABS, _ptabParse, _ptabCur, _ptabSet, _ptabBarHTML, _ptabPanesHTML } = ctx;
const ids = p => _PTABS[p].tabs.map(t => t.id);

// ════════ tab lists ════════
eq(ids('pv3'), ['overview', 'radar', 'holdings', 'perf', 'income', 'tools'], 'portfolio tabs (default Overview first)');
eq(ids('bt'), ['summary', 'live', 'lab', 'signals', 'assets', 'tm', 'data'], 'backtest tabs (default Summary first, 📈 Live record second)');
eq([_PTABS.pv3.def, _PTABS.bt.def], ['overview', 'summary'], 'default tabs');
eq([_PTABS.pv3.key, _PTABS.bt.key], ['tasi_portfolio_tab', 'tasi_backtest_tab'], 'localStorage keys (per device, never synced)');
for (const p of ['pv3', 'bt']) {
  eq(new Set(ids(p)).size, ids(p).length, `${p}: tab ids unique`);
  eq(_PTABS[p].tabs.every(t => /^[a-z]+$/.test(t.id) && t.label && t.short && t.short.length <= t.label.length), true, `${p}: every tab has a plain id, a label and a short (phone) label`);
}

// ════════ _ptabParse ════════
const T = _PTABS.pv3.tabs;
eq(_ptabParse('income', T, 'overview'), 'income', 'known id kept');
eq(_ptabParse('nope', T, 'overview'), 'overview', 'unknown id → default');
eq(_ptabParse(null, T, 'overview'), 'overview', 'nothing stored → default');
eq(_ptabParse('', T, 'overview'), 'overview', 'empty string → default');
eq(_ptabParse(['income'], T, 'overview'), 'overview', 'non-string → default');
eq(_ptabParse('__proto__', T, 'overview'), 'overview', '__proto__ → default');
eq(_ptabParse('Income', T, 'overview'), 'overview', 'ids are case-sensitive');
eq(_ptabParse({ type: 'click' }, _PTABS.bt.tabs, 'summary'), 'summary', 'an Event passed as the tab (onclick=showBacktestPanel) → default');

// ════════ _ptabCur / _ptabSet (localStorage) ════════
store.set('tasi_portfolio_tab', 'perf'); _PTABS.pv3.cur = null;
eq(_ptabCur('pv3'), 'perf', 'last tab read from localStorage');
store.set('tasi_portfolio_tab', '<img onerror=x>'); _PTABS.pv3.cur = null;
eq(_ptabCur('pv3'), 'overview', 'corrupt stored value → default');
eq(_ptabSet('pv3', 'tools'), 'tools', '_ptabSet returns the tab');
eq([store.get('tasi_portfolio_tab'), _PTABS.pv3.cur], ['tools', 'tools'], '_ptabSet stores it and makes it current');
eq(_ptabSet('pv3', 'bogus'), 'overview', '_ptabSet with an unknown id → default (stored as default)');
ctx.localStorage.getItem = () => { throw new Error('blocked'); };
ctx.localStorage.setItem = () => { throw new Error('quota'); };
_PTABS.bt.cur = null;
eq(_ptabCur('bt'), 'summary', 'localStorage throwing on read → default');
eq(_ptabSet('bt', 'lab'), 'lab', 'localStorage throwing on write → still switches');
eq(_ptabCur('bt'), 'lab', 'current tab kept in memory when storage is blocked');

// ════════ bar + panes markup ════════
for (const p of ['pv3', 'bt']) {
  const cur = p === 'pv3' ? 'income' : 'tm';
  _PTABS[p].cur = cur;
  const bar = _ptabBarHTML(p), panes = _ptabPanesHTML(p, Object.fromEntries(ids(p).map(id => [id, `<i>${id}</i>`])));
  eq(new RegExp(`^<div class="ptabs" id="${p}-tabs" role="tablist" aria-label="[^"]+"`).test(bar), true, `${p}: bar is a labelled role=tablist`);
  const nT = ids(p).length;
  eq((bar.match(/<button type="button" class="ptab" role="tab"/g) || []).length, nT, `${p}: ${nT} <button role=tab>`);
  eq((bar.match(/aria-selected="true"/g) || []).length, 1, `${p}: exactly one tab selected`);
  eq(new RegExp(`id="${p}-tab-${cur}"[^>]*aria-selected="true" tabindex="0"`).test(bar), true, `${p}: the current tab is selected and focusable (roving tabindex)`);
  eq((bar.match(/tabindex="-1"/g) || []).length, nT - 1, `${p}: other tabs tabindex -1`);
  for (const id of ids(p)) {
    eq(bar.includes(`aria-controls="${p}-pane-${id}"`) && panes.includes(`id="${p}-pane-${id}" aria-labelledby="${p}-tab-${id}"`), true, `${p}: tab ${id} ↔ pane wired (aria-controls / aria-labelledby)`);
    eq(panes.includes(`<i>${id}</i>`), true, `${p}: pane ${id} holds its own content`);
  }
  eq((panes.match(/role="tabpanel"/g) || []).length, nT, `${p}: ${nT} role=tabpanel panes`);
  eq((panes.match(/ hidden>/g) || []).length, nT - 1, `${p}: only the current pane visible`);
  eq(new RegExp(`id="${p}-pane-${cur}" aria-labelledby="${p}-tab-${cur}">`).test(panes), true, `${p}: the visible pane is the current tab's`);
  eq(/<span class="pt-f">[^<]+<\/span><span class="pt-s">[^<]+<\/span>/.test(bar), true, `${p}: full + short label spans`);
  eq(bar.includes(`onclick="_ptabShow(&quot;${p}&quot;,&quot;${cur}&quot;)"`), true, `${p}: tab click handler args are _jsArg-quoted`);
}
eq(_ptabBarHTML('pv3').includes('Radar &amp; Strategy'), true, 'labels are HTML-escaped');

// ════════ every pane key a renderer fills is a real tab (each card has exactly one home) ════════
function paneKeys(fnName, varName) {
  const src = extractFunction(fnName);
  const decl = src.match(new RegExp(`const ${varName} = \\{([^}]*)\\}`));
  const declared = decl ? decl[1].split(',').map(s => s.split(':')[0].trim()).filter(Boolean) : [];
  const used = [...new Set([...src.matchAll(new RegExp(`\\b${varName}\\.([a-z]+)\\s*(?:\\+?=)`, 'g'))].map(m => m[1]))];
  return { src, declared, used };
}
{
  const { src, declared, used } = paneKeys('renderPortfolioV3HTML', 'P');
  eq(declared, ids('pv3'), 'renderPortfolioV3HTML: one pane bucket per portfolio tab, same order');
  eq(used.every(k => ids('pv3').includes(k)), true, `renderPortfolioV3HTML: only tab buckets are filled (${used.join(', ')})`);
  eq(ids('pv3').every(k => used.includes(k)), true, 'renderPortfolioV3HTML: every portfolio tab gets content');
  eq(/return _ptabPanesHTML\('pv3', P\);/.test(src), true, 'renderPortfolioV3HTML returns the panes');
  eq(/\bhtml \+=/.test(src), false, 'renderPortfolioV3HTML: no card left outside a pane (no stray html +=)');
  for (const [k, needle] of [['radar', '_pv3RadarHTML()'], ['radar', '_pv3StrategyHTML()'], ['income', '_portV3ZakatHTML()'], ['overview', '_pv3AllocHTML()'], ['perf', '_pv3RiskHTML()']])
    eq(new RegExp(`P\\.${k} \\+= ${needle.replace(/[()]/g, '\\$&')}`).test(src), true, `${needle} → ${k} pane`);
  for (const [k, canvas] of [['overview', 'pv3-alloc'], ['overview', 'pv3-sector'], ['perf', 'pv3-perf'], ['perf', 'pv3-cumret'], ['perf', 'pv3-drawdown'], ['perf', 'pv3-apr'], ['income', 'pv3-divyear']]) {
    const i = src.indexOf(`id="${canvas}"`), j = src.lastIndexOf('  P.', i);
    eq(i > 0 && src.slice(j, j + 4 + k.length + 1) === `  P.${k} `, true, `chart #${canvas} → ${k} pane`);
  }
}
{
  const { src, declared, used } = paneKeys('_btPanelHTML', 'B');
  eq(declared, ids('bt'), '_btPanelHTML: one pane bucket per backtest tab, same order');
  eq(used.every(k => ids('bt').includes(k)) && ids('bt').every(k => used.includes(k)), true, `_btPanelHTML: fills exactly the backtest tabs (${used.join(', ')})`);
  eq(/return above \+ _ptabPanesHTML\('bt', B\);/.test(src), true, '_btPanelHTML returns the results line + panes');
  eq(/const above = [^\n]*Results from[^\n]*\+ _btStatusHTML\(\);/.test(src), true, 'results line and run-status line sit above the panes (every tab)');
  eq(/B\.lab = _btLabHTML\(res\) \+ _btMarketHTML\(res\);/.test(src) && /B\.assets = _goldEvalHTML\('bt'\) \+ _btAssetSectionHTML\(res\) \+ _rsiFSectionHTML\(res\);/.test(src), true, 'lab + market filters → Strategy lab; gold & bitcoin models + 📉 RSI Full Forecast → Gold & Bitcoin');
  eq(/B\.live = _paperLiveHTML\(\);/.test(src), true, 'live track record (data/paper.json) → 📈 Live record tab');
  eq(/\$\{_paperLiveHTML\(\)\}`;/.test(src), true, 'live record also shown when there are no backtest results yet (no tabs then)');
}

// ════════ deep links name real tabs ════════
const btLinks = [...html.matchAll(/showBacktestPanel\('([a-z]+)'/g)].map(m => m[1]);
eq(btLinks.length >= 4, true, `deep links into the backtest found (${btLinks.join(', ')})`);
eq(btLinks.every(t => ids('bt').includes(t)), true, 'every showBacktestPanel(tab) link names a backtest tab');
eq(btLinks.includes('live'), true, 'the Strategy card links to the 📈 Live record tab');
const tabLinks = [...html.matchAll(/_btTabLink\('([a-z]+)'/g)].map(m => m[1]);
eq(tabLinks.length >= 3 && tabLinks.every(t => ids('bt').includes(t)), true, `every in-panel _btTabLink names a backtest tab (${tabLinks.join(', ')})`);
eq(/showBacktestPanel\('lab','bt-sec-mkt'\)/.test(html) && (html.match(/id="bt-sec-mkt"/g) || []).length === 2, true, 'market-dial Evidence → market filters anchor (both branches carry the id)');
const pvLinks = [...html.matchAll(/showPortfolioPanel\('([a-z]+)'/g)].map(m => m[1]);
eq(pvLinks.every(t => ids('pv3').includes(t)), true, 'every showPortfolioPanel(tab) link names a portfolio tab');

// ════════ CSS: readable labels, hidden panes really hidden, own class names ════════
const css = html.slice(0, html.indexOf('</style>'));
const fs = css.match(/\.ptab\{[^}]*font-size:var\(--s(\d)\)/), fsPx = fs && html.match(new RegExp(`:root\\{[^}]*--s${fs[1]}:(\\d+)px`));   // sizes are steps of the text scale since 2026-12-27
eq(!!fsPx && +fsPx[1] >= 8, true, `tab labels ≥ 8px (${fsPx && fsPx[1]}px)`);
eq(/\.ppane\[hidden\]\{display:none!important\}/.test(css), true, '.ppane[hidden] is display:none');
eq(/\.ptabs\{[^}]*overflow-x:auto/.test(css), true, 'tab bar scrolls sideways instead of overflowing the page');
eq(/class="tab[ "]/.test(_ptabBarHTML('pv3')), false, 'panel tabs do not use .tab (switchTab() clears every .tab in the page)');

console.log(`panel tabs tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
