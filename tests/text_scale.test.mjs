// One text scale (owner 2026-12-26: "make sure that the font is suitable to its place in all of the dashboard"): eight sizes, nothing outside them.
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../TASI_Dashboard.html', import.meta.url), 'utf8');
let passed = 0, failed = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) passed++; else { failed++; console.log(`✗ ${m}\n    expected: ${y}\n    actual:   ${x}`); } };
// 1. the scale itself: whole pixels, every step larger than the one before, for computers, phones and both other text sizes
const sets = [...html.matchAll(/(:root|html\[data-fz="[sl]"\])\{((?:--s\d:[\d.]+px;?)+)/g)].map(m => [...m[2].matchAll(/--s(\d):([\d.]+)px/g)].map(x => [+x[1], +x[2]]));
eq(sets.length, 4, 'four sets of sizes: computer, phone, smaller, larger');
for (const S of sets) { eq(S.map(x => x[0]), [1, 2, 3, 4, 5, 6, 7, 8], 'eight steps'); eq(S.every((x, i) => Number.isInteger(x[1]) && (!i || x[1] > S[i - 1][1])), true, `steps are whole pixels and rise: ${S.map(x => x[1])}`); eq(S[0][1] >= 10, true, 'nothing under 10 px'); }
// 2. every size written into the page is translated to a step, and a larger request never comes out smaller
const map = {}; for (const m of html.matchAll(/^:is\(((?:\[style\*="font-size: ?[\d.]+px"\],?)+)\)\{font-size:var\(--s(\d)\)!important\}/gm)) for (const z of m[1].matchAll(/font-size:([\d.]+)px/g)) map[z[1]] = +m[2];
eq(Object.keys(map).filter(z => !html.includes(`[style*="font-size: ${z}px"]`)), [], 'both spellings (with a space after a script touched the element)');
const sizes = Object.keys(map).map(Number).sort((a, b) => a - b);
eq(sizes.length > 20 && sizes.every((z, i) => !i || map[z] >= map[sizes[i - 1]]), true, 'the translation keeps the order');
const head = html.slice(0, html.indexOf('<body>')), body = html.slice(html.indexOf('<body>')), used = [...new Set([...body.matchAll(/style="[^"]*?font-size: ?([\d.]+)px/g)].map(m => m[1]))];
eq(used.filter(z => !(z in map)), [], 'inline sizes without a step (add them to the table in the phone-style block)');
// 3. style sheets use steps only
const css = [...head.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\[style\*="[^"]*"\]/g, '');
eq([...css.matchAll(/[^\n{}]*\{[^{}]*font-size: ?[\d.]+px[^{}]*\}/g)].map(m => m[0].trim().slice(0, 90)), [], 'a style sheet rule with its own pixel size (use var(--s1) … var(--s8))');
eq(/--fz|--fm/.test(html), false, 'the old multiplier is gone');
// 4. figures in boxes: no box sets its own size; charts take the page's typeface
eq([...html.matchAll(/class="(?:miv|bt-cv)(?: t)?" style="[^"]*font-size[^"]*"/g)].map(m => m[0].slice(0, 90)), [], 'a figure box with its own size');
eq([...html.matchAll(/\.font ?= ?[`"'][^`"']*\d+px[^`]*?IBM Plex Mono/g)].length, 0, 'chart text uses _cff()');
eq([...html.matchAll(/font: ?\{ ?size: ?\d/g)].length, 0, 'chart text sizes go through _cf()');
console.log(`text scale tests: ${passed} passed, ${failed} failed`); if (failed) process.exitCode = 1;
