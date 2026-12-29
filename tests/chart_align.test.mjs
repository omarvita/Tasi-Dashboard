// Charts under each other share one time line (owner 2026-12-29: the date in the volume chart did not match the price date). node tests/chart_align.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'TASI_Dashboard.html'), 'utf8');
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); } };
const i = html.indexOf('function _chartsAlign(get) {'), c = vm.createContext({ Math }); vm.runInContext(html.slice(i, html.indexOf('\n}\n', i) + 3), c);
// a chart as Chart.js lays it out: left = own padding + width of the side numbers · right = the larger of own padding and the room the last date needs
const chart = (yw, last, o = {}) => { const h = { x: o.x || 10, upd: 0, width: o.w || 300, height: 100, canvas: { isConnected: true, offsetParent: o.hidden ? null : {}, getBoundingClientRect: () => ({ left: h.x }) }, config: { options: o.pad ? { layout: { padding: o.pad } } : {} }, update() { h.upd++; h.lay(); }, lay() { const p = (h.config.options.layout || {}).padding || {}, n = typeof p === 'number' ? { left: p, right: p } : p; h.chartArea = { left: (n.left || 0) + yw, right: h.width - Math.max(n.right || 0, last) }; } }; h.lay(); return h; };
const run = L => { c.L = L; return vm.runInContext('_chartsAlign(() => L)', c); }, area = h => [h.x + h.chartArea.left, h.x + h.chartArea.right], same = L => new Set(L.filter(Boolean).map(h => area(h).map(v => v.toFixed(2)).join())).size;
{ const a = chart(28, 9), v = chart(41.3, 0), r = chart(24, 0); run([a, v, null, r]); eq([same([a, v, r]), area(a)], [1, [51.3, 301]], 'price, volume and RSI: one plot area, the widest numbers and the last date fit'); const u = a.upd + v.upd + r.upd; run([a, v, r]); eq(a.upd + v.upd + r.upd, u, 'nothing to do the second time');
  for (const h of [a, v, r]) { h.width = 640; h.lay(); } run([a, v, r]); eq([same([a, v, r]), area(a)], [1, [51.3, 10 + 640 - 9]], 'phone turned: measured again, no space lost'); }
{ const a = chart(30, 5, { pad: { right: 12 } }), b = chart(30, 0, { x: 14, w: 292 }); run([a, b]); eq([same([a, b]), area(a)], [1, [44, 298]], 'an existing margin and a different frame are respected'); }
{ const a = chart(30, 5), h = chart(50, 5, { hidden: true }); eq([run([a, h]), a.upd], [0, 0], 'a hidden panel does not push the others'); }
const D = html.slice(html.indexOf('\nfunction drawChart(d){'), html.indexOf('\nfunction closeModal(){'));
eq([(D.match(/data:\{labels:labelsMain,datasets/g) || []).length, /data:\{labels,datasets/.test(D), (D.match(/offset:true/g) || []).length, (D.match(/_twin\(\);/g) || []).length], [5, false, 5, 4], 'all five stock charts: same days (with the cloud ahead), same place for a bar and a point, aligned after each panel');
eq([/_chartsAlignSoon\('tasi'/.test(html), /_chartsAlignSoon\('pv3m'/.test(html)], [true, true], 'the TASI window and the portfolio month charts too');
console.log(`chart align tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
