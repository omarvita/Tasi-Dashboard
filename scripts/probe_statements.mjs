#!/usr/bin/env node
// TEMPORARY PROBE 5 (branch only): compare the freshly written data/statements_snapshot.json with the
// committed one (git HEAD) — coverage of the latest due quarter, what StockAnalysis added, and whether any
// value that existed before was changed. Public data only; nothing is committed.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { latestExpectedQuarter, latestDate } from './lib/sa_supplement.mjs';
const oldS = JSON.parse(execSync('git show HEAD:data/statements_snapshot.json', { maxBuffer: 1 << 28 }).toString());
const newS = JSON.parse(readFileSync('data/statements_snapshot.json', 'utf8'));
const expQ = latestExpectedQuarter();
const cov = s => Object.values(s.statements).filter(e => latestDate(e?.quarterly) >= expQ).length;
console.log(`Due quarter ${expQ}: before ${cov(oldS)}/${Object.keys(oldS.statements).length} · after ${cov(newS)}/${Object.keys(newS.statements).length}`);
let changed = 0, same = 0, examples = [];
for (const [tk, e] of Object.entries(oldS.statements)) for (const per of ['annual', 'quarterly']) for (const k of ['is', 'bs', 'cf']) {
  const nb = new Map((newS.statements[tk]?.[per]?.[k] || []).map(r => [r.fiscal_date.slice(0, 7), r]));
  for (const r of e?.[per]?.[k] || []) { const n = nb.get(r.fiscal_date.slice(0, 7)); if (!n) continue;
    for (const [f, v] of Object.entries(r)) { if (f === 'fiscal_date' || v == null) continue; if (n[f] === v) same++; else { changed++; if (examples.length < 8) examples.push(`${tk} ${per} ${k} ${r.fiscal_date} ${f}: ${v} → ${n[f]}`); } } }
}
console.log(`Values present before: ${same} unchanged, ${changed} changed (Yahoo restatements / refresh; StockAnalysis never overwrites)`);
examples.forEach(x => console.log('   ' + x));
const sup = newS.supplemented || {};
console.log(`Supplemented stocks: ${Object.keys(sup).length}`);
for (const tk of ['2380.SR', '2020.SR', '1111.SR', '1120.SR', '4340.SR', '8010.SR'].filter(t => sup[t] || newS.statements[t])) {
  const q = newS.statements[tk]?.quarterly; const r = q?.is?.[0]; const b = q?.bs?.[0]; const c = q?.cf?.[0];
  console.log(`  ${tk} sup=${JSON.stringify(sup[tk]?.quarterly?.slice(0, 2) || [])} IS ${r?.fiscal_date} rev=${r?.revenue} ni=${r?.net_income} eps=${r?.eps} | BS ${b?.fiscal_date} assets=${b?.total_assets} eq=${b?.total_equity} | CF ${c?.fiscal_date} ocf=${c?.operating_activities}`);
}
