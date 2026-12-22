// node scripts/lab/weights2_report.cjs <out.json> → tables + the pre-registered verdicts of weights2_prereg.md
const p = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')).post; if (p.error) { console.log('ERROR ' + p.error); process.exit(1); }
const i4 = x => x.toFixed(4), pc = x => (x * 100).toFixed(1), c = x => `${pc(x.c)} (${pc(x.h1)} / ${pc(x.h2)}), fall ${pc(x.dd)}`, B = p.base, o = [];
o.push(`${p.nSets} sets, ${p.n3} month-ends with a 3-month result. ${p.rankOfToday} sets have a higher 3-month IC than today's split (best: ${p.top.slice(0, 5).map(t => `${t[0]} ${i4(t[1])}`).join(', ')}).`, '',
  '| split (Fund. / PEG / Fair value / Momentum) | IC 3 m all (H1 / H2) | IC 12 m H1 / H2 | t vs today | card Main | card All | card Main realistic | fails | verdict |', '|---|---|---|---|---|---|---|---|---|');
const row = (n, a, t, k, f) => o.push(`| ${n} | ${i4(a.ic3[0])} (${i4(a.ic3[1])} / ${i4(a.ic3[2])}) | ${i4(a.ic12[1])} / ${i4(a.ic12[2])} | ${t} | ${c(k.main)} | ${c(k.all)} | ${c(k.real)} | ${f == null ? '—' : f.join('; ') || 'none'} | ${f == null ? 'today' : f.length ? 'FAIL' : 'PASS'} |`);
row('35 / 25 / 15 / 25', B, '—', B.card, null);
for (const [k, v] of Object.entries(p.cand)) { const f = [], K = v.card, b = B.card;
  if (k === 'S') { const g = p.blocks.map(x => x.gain), m = g.reduce((s, x) => s + x, 0) / g.length; if (!(m > 0 && g.filter(x => x > 0).length >= 3)) f.push(`1 out-of-block gain ${i4(m)} (${g.filter(x => x > 0).length} of ${g.length})`); }
  if (!(v.t >= (k === 'S' ? 2.5 : 2) && v.ic3[1] > B.ic3[1] && v.ic3[2] > B.ic3[2])) f.push('2 IC 3 m not clearly better');
  if (v.ic12[1] < B.ic12[1] || v.ic12[2] < B.ic12[2]) f.push('3 IC 12 m lower in a half');
  if (['main', 'all'].some(q => K[q].h1 < b[q].h1 - 0.01 || K[q].h2 < b[q].h2 - 0.01) || K.main.dd > b.main.dd + 0.02 || K.real.c < b.real.c) f.push('4 card worse');
  if (v.nbMin < B.ic3[0]) f.push(`5 weakest neighbour ${i4(v.nbMin)}`);
  row(`${k}: ${v.set.join(' / ')}`, v, v.t.toFixed(2), K, f); }
o.push('', 'Out-of-block check of the search: ' + p.blocks.map(b => `${b.from.slice(0, 7)}–${b.to.slice(0, 7)} → ${b.set.join('/')} ${b.gain >= 0 ? '+' : ''}${i4(b.gain)}`).join(' · '));
console.log(o.join('\n'));
