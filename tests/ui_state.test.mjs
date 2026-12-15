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
  return { m: vm.runInContext('activeMarket', ctx), n: vm.runInContext('_fltCount()', ctx), saved: store.TASI_ui_state && JSON.parse(store.TASI_ui_state) };
};
eq(run(null).m, 'TASI', 'fresh device → TASI Main');
eq(run(null).n, 0, 'default TASI Main is not counted as a filter');
eq(run({ activeMarket: 'All' }).m, 'TASI', 'state saved before the change with All (the old default) → TASI Main');
eq(run({ activeMarket: 'NOMU' }).m, 'NOMU', 'old state with a deliberate NOMU choice is kept');
eq([run({ activeMarket: 'All', mv: 2 }).m, run({ activeMarket: 'All', mv: 2 }).n], ['All', 1], 'All chosen after the change (mv 2) is kept and counted');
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
console.log(`ui state tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
