#!/usr/bin/env node
// Screener default market = TASI Main (owner 2026-12-15): restoreUIState migration of states saved before (no mv) and after (mv 2),
// and the ⚙ Filters count treating TASI Main as the default. Imported by tests/run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
const fn = name => { const i = html.indexOf(`function ${name}(`); let d = 0; for (let k = html.indexOf('{', html.indexOf(')', i)); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } throw new Error(name); };
let pass = 0, fail = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? pass++ : fail++; if (!ok) console.log('✗', msg, '\n   got', JSON.stringify(a), '\n   want', JSON.stringify(b)); };
const run = (stored, extra = '') => {
  const store = { TASI_ui_state: stored == null ? null : JSON.stringify(stored) };
  const ctx = vm.createContext({ JSON, Set, String, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: id => ({ value: id === 'vs' || id === 'sigs' ? 'all' : '' }), querySelectorAll: () => [] } });
  vm.runInContext(html.match(/let allData=\[\],filtData=\[\],activeSector="All",activeMarket="[A-Z]+",[^\n]*/)[0], ctx);
  vm.runInContext("let watchlistFilterOn = false; let _uiRestored = false; function _fltPaint(){}" + html.match(/const VALID_SORT_KEYS = [^\n]+/)[0], ctx);
  for (const f of ['restoreUIState', 'saveUIState', '_fltCount']) vm.runInContext(fn(f), ctx);
  vm.runInContext('restoreUIState();' + extra, ctx);
  return { m: vm.runInContext('activeMarket', ctx), n: vm.runInContext('_fltCount()', ctx), sk: vm.runInContext('sortKey', ctx), asc: vm.runInContext('sortAsc', ctx), saved: store.TASI_ui_state && JSON.parse(store.TASI_ui_state) };
};
eq(run(null).m, 'TASI', 'fresh device → TASI Main');
eq(run(null).n, 0, 'default TASI Main is not counted as a filter');
eq(run({ activeMarket: 'All' }).m, 'TASI', 'state saved before the change with All (the old default) → TASI Main');
eq(run({ activeMarket: 'NOMU' }).m, 'NOMU', 'old state with a deliberate NOMU choice is kept');
eq([run({ activeMarket: 'All', mv: 2 }).m, run({ activeMarket: 'All', mv: 2 }).n], ['All', 1], 'All chosen after the change (mv 2) is kept and counted');
// 2026-12-17: the Fundamental and Buffett columns became ONE Fundamentals column — their saved sorts come back as its sort
eq([run({ activeMarket: 'TASI', mv: 2, sortKey: 'buffett', sortAsc: false }).sk, run({ activeMarket: 'TASI', mv: 2, sortKey: 'fundamental', sortAsc: true }).sk, run({ activeMarket: 'TASI', mv: 2, sortKey: 'fundamental', sortAsc: true }).asc],
   ['fundsScore', 'fundsScore', true], 'a saved Buffett / Fundamental sort → the Fundamentals sort (direction kept)');
eq([run({ activeMarket: 'TASI', mv: 2, sortKey: 'fundsScore' }).sk, run({ activeMarket: 'TASI', mv: 2, sortKey: 'bogus' }).sk], ['fundsScore', 'combined'], 'the Fundamentals sort is restored; an unknown key → the default');
const s = run(null, "activeMarket='All'; saveUIState();").saved;
eq([s.activeMarket, s.mv], ['All', 2], 'saveUIState writes mv 2 so a later All sticks');
// the old bug: a save BEFORE restore (init's setSector) must not overwrite the stored choice
{
  const store = { TASI_ui_state: JSON.stringify({ activeMarket: 'NOMU', sortKey: 'pe', mv: 2 }) };
  const ctx = vm.createContext({ JSON, Set, String, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: id => ({ value: id === 'vs' || id === 'sigs' ? 'all' : '' }), querySelectorAll: () => [] } });
  vm.runInContext(html.match(/let allData=\[\],filtData=\[\],activeSector="All",activeMarket="[A-Z]+",[^\n]*/)[0], ctx);
  vm.runInContext("let watchlistFilterOn = false; let _uiRestored = false; function _fltPaint(){}" + html.match(/const VALID_SORT_KEYS = [^\n]+/)[0], ctx);
  for (const f of ['restoreUIState', 'saveUIState', '_fltCount']) vm.runInContext(fn(f), ctx);
  vm.runInContext('saveUIState(); restoreUIState();', ctx);
  eq([vm.runInContext('activeMarket', ctx), vm.runInContext('sortKey', ctx)], ['NOMU', 'pe'], 'a save before the restore (init) no longer overwrites the stored choices');
}
// 📅 chart window summary (pure)
{
  const c2 = vm.createContext({ Math, Infinity });
  vm.runInContext(fn('_chartWinStats'), c2);
  const S = vm.runInContext('_chartWinStats', c2)({ px: [10, 12, 9, 11], ts: [0, 86400, 172800, 259200], hi: [10.5, 12.4, null, 11.2], lo: [9.8, 11.5, 8.7, 10.6], tr: [10, 12.1, 9.2, 11.4] });
  eq([S.p0, S.p1, +S.chg.toFixed(4), S.hi, S.hiT, S.lo, S.loT, +S.tr.toFixed(4), S.days], [10, 11, 0.1, 12.4, 86400, 8.7, 172800, 0.14, 3], 'window summary: start/end price, change, high/low with dates (missing high → close), total return, days');
  eq(vm.runInContext('_chartWinStats', c2)({ px: [5], ts: [0] }), null, 'one point → no summary');
}
// 🔍 zoom window maths (pure)
{
  const c3 = vm.createContext({ Math });
  vm.runInContext(html.match(/const _ZOOM_MIN = [^;]+;/)[0] + fn('_zoomWindow'), c3);
  const Z = vm.runInContext('_zoomWindow', c3);
  eq(Z(100, 200, 1000, { shift: 30 }), [130, 230], 'pan right by 30 sessions keeps the width');
  eq(Z(100, 200, 1000, { shift: 5000 }), [899, 999], 'pan stops at the last day');
  eq(Z(100, 200, 1000, { shift: -5000 }), [0, 100], 'pan stops at the first day');
  eq(Z(100, 200, 1000, { scale: 0.5, f: 0.5 }), [125, 175], 'pinch out ×2 around the middle keeps the middle date');
  eq(Z(100, 200, 1000, { scale: 0.5, f: 1 }), [150, 200], 'zoom at the right edge keeps the right edge');
  eq(Z(100, 200, 1000, { scale: 0.01, f: 0.5 }), [143, 158], 'never closer than 15 sessions');
  eq(Z(100, 200, 1000, { scale: 50, f: 0.5 }), [0, 999], 'zoom out stops at the whole history');
}
console.log(`ui state tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
