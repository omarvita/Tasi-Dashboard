// The phone's back button closes the window on top (owner 2026-12-29). A small stand-in for the browser's history: steps back arrive later, as in Chrome.
// (With the real back key: android/ci/phone_test.mjs.) node tests/back_button.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const i = html.indexOf('let _bkD = 0, _bkWait = 0'), code = html.slice(i, html.indexOf("if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _bkInit);", i)), tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const make = (o = {}) => { const E = [null, ...(o.entries || [])], h = { at: E.length - 1, left: false, asked: 0 }, W = [], c = vm.createContext({ setTimeout, clearTimeout, parseInt, Math, console, closeModal: () => shut('modal'), hideSettings() {}, closeTASIModal() {}, _btClose() {}, closeMobMenu() {}, confirm: () => { h.asked++; return o.yes; },
    getComputedStyle: e => ({ display: 'flex', zIndex: String(e.z) }), document: { querySelectorAll: () => W, getElementById: () => null, addEventListener: (t, f) => { h.on = { ...h.on, [t]: f }; }, body: {} }, MutationObserver: class { constructor(f) { h.obs = f; } observe() {} },
    history: { get state() { return E[h.at]; }, pushState(s) { E.length = h.at + 1; E.push(JSON.parse(JSON.stringify(s))); h.at++; }, go(n) { setTimeout(() => { if (h.at + n < 0) { h.left = true; return; } h.at += n; h.pop(); }, 1); }, scrollRestoration: 'auto' } });
  c.window = { MutationObserver: c.MutationObserver, addEventListener: (t, f) => { h.pop = f; } }; c.window.top = o.frame ? {} : c.window; const shut = id => { const k = W.findIndex(e => e.id === id); if (k >= 0) W.splice(k, 1); h.obs && h.obs(); };
  vm.runInContext(code + ';_bkInit();', c); return { h, W, E, shut, open: (id, z = 300) => { const e = { id, z, contains: x => x === e.field, remove: () => shut(id) }; W.push(e); h.obs && h.obs(); return e; }, back: async () => { c.history.go(-1); await tick(); await tick(); }, s: () => [W.map(e => e.id).join('>'), h.at, h.left] }; };
{ const p = make(); p.open('portfolio-modal'); p.open('portv3-asset-modal'); p.open('modal', 305); eq(p.s(), ['portfolio-modal>portv3-asset-modal>modal', 3, false], 'one entry per window'); const L = []; for (let k = 0; k < 4; k++) { await p.back(); L.push(p.s()); } eq(L, [['portfolio-modal>portv3-asset-modal', 2, false], ['portfolio-modal', 1, false], ['', 0, false], ['', 0, true]], 'back: one window per press, then out'); }
{ const p = make(); p.open('modal', 305); p.open('portfolio-modal'); await p.back(); eq(p.s()[0], 'portfolio-modal', 'the window on top is the one with the highest layer, not the newest'); }
{ const p = make(); p.open('portfolio-modal'); p.open('portv3-asset-modal'); p.shut('portv3-asset-modal'); await tick(10); eq(p.s(), ['portfolio-modal', 1, false], 'closed with ×: its entry goes too'); p.shut('portfolio-modal'); p.open('modal'); p.shut('modal'); p.open('compare-modal'); await tick(20); eq(p.s(), ['compare-modal', 1, false], 'quick closing and opening keeps the count'); await p.back(); eq(p.s(), ['', 0, false], 'and one press closes it'); }
{ const p = make({ entries: [{ win: 1 }, { win: 2 }] }); await tick(10); eq(p.s(), ['', 0, false], 'reloaded with windows open: the old entries are removed'); }
for (const yes of [false, true]) { const p = make({ yes }), e = p.open('portv3-add-modal'); e.field = { value: '12', closest: () => e }; p.h.on.input({ isTrusted: true, target: e.field }); await p.back(); eq([p.s(), p.h.asked], [yes ? ['', 0, false] : ['portv3-add-modal', 1, false], 1], yes ? 'typed, "OK": closed' : 'typed, "Cancel": the form stays, back still works'); }
{ const p = make({ frame: true }); p.open('modal'); eq(p.s(), ['modal', 0, false], 'inside the test design: does nothing'); }
console.log(`back button tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
