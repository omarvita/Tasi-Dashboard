// The test design (new/index.html) calculates nothing itself: it calls functions of TASI_Dashboard.html by name. This test fails when the main page
// renames or removes something the test design needs (docs/dev/NEW_DESIGN.md lists what to do then).
import { readFileSync } from 'node:fs';
const main = readFileSync(new URL('../TASI_Dashboard.html', import.meta.url), 'utf8'), page = readFileSync(new URL('../new/index.html', import.meta.url), 'utf8');
let passed = 0, failed = 0; const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) passed++; else { failed++; console.log(`✗ ${m}\n    expected: ${y}\n    actual:   ${x}`); } };
const DOM = ['Option', 'navigator'], own = new Set([...page.matchAll(/\bW\.(__\w+)/g)].map(m => m[1])), fn = [...new Set([...page.matchAll(/\bW\.([A-Za-z_]\w*)/g)].map(m => m[1]))].filter(n => !DOM.includes(n) && !own.has(n)), has = n => new RegExp(`(?:^|\\n|\\s)(?:async )?function ${n}\\(`).test(main) || new RegExp(`window\\.${n}\\s*=`).test(main);
eq(fn.length > 40 && fn.filter(n => !has(n)), [], 'functions of the main page used by the test design all exist');
const quoted = [...page.match(/for \(const f of \[([^\]]+)\]\) if \(W\[f\]\)/)[1].matchAll(/'(\w+)'/g), ...page.match(/n=function[^;]+;\[([^\]]+)\]\.forEach/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]); eq(quoted.filter(n => !has(n)), [], 'functions called by name exist');
eq([...page.matchAll(/get \w+\(\)\{return (\w+)\}/g)].map(m => m[1]).filter(n => !new RegExp(`(?:let|const|var) ${n}\\b`).test(main)), [], 'data handed over by the bridge exists'); eq(['_ALLOC_SLEEVES', '_ALLOC_LBL', '_pv3UndoOffer', 'showToast'].filter(n => !main.includes(n)), [], 'names inside the bridge exist');
eq([...new Set([...page.matchAll(/'(pv3-(?:txn|he|div|na)-[a-z]+)'/g)].map(m => m[1]))].filter(id => !main.includes(`"${id}"`) && !main.includes(`'${id}'`)), [], 'fields of the original forms exist');
eq(/https?:\/\/(?!fonts\.(?:googleapis|gstatic)\.com)[a-z]/i.test(page.replace(/<!--[\s\S]*?-->/g, '')), false, 'the test design talks to no other address'); eq(/localStorage\.setItem\('(?!tasi_new_)/.test(page), false, 'it writes nothing of its own except its look');
eq(/connect-src 'self'/.test(page) && /name="robots" content="noindex"/.test(page), true, 'closed policy, not for search engines'); eq(/new\/(?:index\.html)?["'#]/.test(main), false, 'the main page does not link to it (owner 2026-12-28: not in the main page)');
for (const b of page.match(/<script>([\s\S]*?)<\/script>/g)) { let e = ''; try { new Function(b.replace(/^<script>/, '').replace(/<\/script>$/, '')); } catch (x) { e = x.message; } eq(e, '', 'script is valid'); }
console.log(`new design tests: ${passed} passed, ${failed} failed`); if (failed) process.exitCode = 1;
