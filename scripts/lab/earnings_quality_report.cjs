// node scripts/lab/earnings_quality_report.cjs <out dir of earnings_quality_run.sh> → markdown table + the pre-registered verdicts
const fs = require('fs'), path = require('path'), D = path.resolve(process.argv[2]);
const J = id => JSON.parse(fs.readFileSync(path.join(D, id + '.json'), 'utf8'));
const off = J('off'), old = J('old'), pc = x => (x * 100).toFixed(1), ic = x => x.toFixed(4);
const t = (a, b) => { const d = a.map((x, i) => x - b[i]).filter(Number.isFinite), n = d.length, m = d.reduce((s, x) => s + x, 0) / n, sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)); return sd > 0 ? m / (sd / Math.sqrt(n)) : 0; };
const same = JSON.stringify(old.post.main) === JSON.stringify(off.post.main) && JSON.stringify(old.post.all) === JSON.stringify(off.post.all) && JSON.stringify(old.ev.ic3) === JSON.stringify(off.ev.ic3) && JSON.stringify(old.ev.ic12) === JSON.stringify(off.ev.ic12);
const out = [`Baseline check: new page with all fixes off = old page (monthly returns of both cards and every IC): ${same ? 'identical' : 'DIFFERENT'}. Self-checks ok in all runs: ${['old','off','f1','f2','f2x40','f2x66','f3','all'].every(i => Object.values(J(i).checks).every(Boolean))}.`, '',
  '| run | card Main (H1 / H2) | DD | card All (H1 / H2) | IC 3 m H1 / H2 | IC 12 m H1 / H2 | paired t Main / All | fails | verdict |', '|---|---|---|---|---|---|---|---|---|'];
const B = off.ev, bm = B.hold65t200Main, ba = B.hold65t200;
const N = { off: 'baseline', f1: 'F1 SEC P/E', f2: 'F2 gate 0.50', f2x40: 'F2 gate 0.40', f2x66: 'F2 gate 0.66', f3: 'F3 shipping', all: 'F1 + F2 + F3' };
for (const id of Object.keys(N)) { const j = J(id), e = j.ev, m = e.hold65t200Main, a = e.hold65t200, tm = t(j.post.main, off.post.main), ta = t(j.post.all, off.post.all), f = [];
  if (id !== 'off') { for (const [k, x, y] of [['Main H1', m.h1, bm.h1], ['Main H2', m.h2, bm.h2], ['All H1', a.h1, ba.h1], ['All H2', a.h2, ba.h2]]) if (x < y - 0.01) f.push(k);
    if (!(tm > -1)) f.push('t Main'); if (!(ta > -1)) f.push('t All'); if (m.dd > bm.dd + 0.02) f.push('DD');
    for (const h of ['ic3', 'ic12']) for (const s of ['h1', 'h2']) if (e[h][s].m < B[h][s].m - 0.01) f.push(h + ' ' + s); }
  out.push(`| ${N[id]} | ${pc(m.c)} (${pc(m.h1)} / ${pc(m.h2)}) | ${pc(m.dd)} | ${pc(a.c)} (${pc(a.h1)} / ${pc(a.h2)}) | ${ic(e.ic3.h1.m)} / ${ic(e.ic3.h2.m)} | ${ic(e.ic12.h1.m)} / ${ic(e.ic12.h2.m)} | ${id === 'off' ? '—' : tm.toFixed(2) + ' / ' + ta.toFixed(2)} | ${f.join(', ') || '—'} | ${id === 'off' ? '—' : f.length ? 'FAIL' : 'PASS'} |`); }
const fl = J('f2').post.flags, n = Object.values(fl).reduce((a, b) => a + b, 0);
out.push('', `F2 (0.50) flags ${n} stock-months: ${Object.entries(fl).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.replace('.SR|', ' ')} ×${v}`).slice(0, 40).join(', ')}.`);
console.log(out.join('\n'));
