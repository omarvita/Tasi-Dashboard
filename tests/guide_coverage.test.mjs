// The guide names every page, tab, column, settings block and heading of the dashboard (owner 2026-12-23: "make sure the guideline is covering everything"). node tests/guide_coverage.test.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), page = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8'), raw = fs.readFileSync(join(ROOT, 'docs/guide.html'), 'utf8');
const un = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;|&middot;/g, ' '), N = s => un(s.replace(/<[^>]+>/g, ' ')).toLowerCase().replace(/[’'.]/g, '').replace(/[^a-z0-9%&+]+/g, ' ').trim(), G = ' ' + N(raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')) + ' ';
let pass = 0; const miss = []; const need = (kind, l) => { const k = N(l.replace(/\$\{[^}]*\}/g, ' ').replace(/\(.*?\)/g, ' ')); if (k.length < 3) return; if (G.includes(' ' + k + ' ')) pass++; else miss.push(`${kind}: ${l.trim()}`); };
// stock page tabs · panel tabs · list columns · settings blocks · section headings of the stock page and the portfolio
for (const m of page.matchAll(/<div class="tab[^"]*" id="tab-[a-z]+"[^>]*>([^<$]+)</g)) need('stock tab', m[1]); need('stock tab', 'Half-year'); need('stock tab', 'Quarterly');
{ const i = page.indexOf('const _PTABS = {'), b = page.slice(i, page.indexOf('\n};', i)); for (const m of b.matchAll(/\{ id: '[a-z]+', label: '([^']+)'/g)) need('panel tab', m[1]); }
{ const i = page.indexOf('const TABLE_COLS = ['), b = page.slice(i, page.indexOf('];', i)); for (const m of b.matchAll(/label:'([^']+)'/g)) for (const w of m[1].replace(/\(.*?\)/g, '').split('/')) need('column', w.replace(/[★☆⊕#]/g, '')); }
for (const m of page.matchAll(/class="sp-h"[^>]*>([^<]+)</g)) need('settings block', m[1]);
for (const m of page.matchAll(/<div class="secl"[^>]*>([^<$]{4,60})</g)) need('heading', m[1].split('—')[0]);
// the figure boxes (label above the number) of every page
for (const m of page.matchAll(/class="(?:mil|slbl|bt-cl)"[^>]*>([^<$]{3,40})</g)) need('figure', m[1].replace(/ⓘ/g, ''));
// every link inside the guide leads somewhere, and every guide link of the dashboard too
const ids = new Set([...raw.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])); let dead = [...raw.matchAll(/href="#([^"]+)"/g)].map(m => m[1]).filter(x => !ids.has(x)); dead.push(...[...page.matchAll(/guide\.html#([a-zA-Z0-9_-]+)/g)].map(m => m[1]).filter(x => !ids.has(x)));
if (dead.length) miss.push('dead links: ' + [...new Set(dead)].join(', ')); else pass++;
if (miss.length) console.log('NOT IN THE GUIDE (add it to docs/guide.html):\n  ' + miss.join('\n  '));
console.log(`guide coverage tests: ${pass} passed, ${miss.length} failed`);
if (miss.length) process.exitCode = 1;
export default { pass, fail: miss.length };
