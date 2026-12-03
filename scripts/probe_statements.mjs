#!/usr/bin/env node
// TEMPORARY PROBE (branch only): how far StockAnalysis differs from Yahoo for the fields that fail verification
// (operating income, EBITDA, gross profit, capex, FCF, short-term debt, dividends, interest expense). Public data.
import { readFileSync } from 'node:fs';
import { fetchSaPages, SA_MAP } from './lib/sa_supplement.mjs';
const S = JSON.parse(readFileSync('data/statements_snapshot.json', 'utf8'));
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'text/html' };
let last = 0;
const getText = async u => { const w = last + 1100 - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w)); last = Date.now();
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); return r.ok ? await r.text() : null; } catch (e) { return null; } };
const FIELDS = { is: ['gross_profit', 'operating_income', 'ebitda', 'interest_expense'], bs: ['short_term_debt', 'long_term_debt'], cf: ['capital_expenditure', 'free_cash_flow', 'dividends_paid'] };
const EXTRA = { is: ['ebit', 'opinc', 'gp', 'ebitda', 'interestExpense'], bs: ['currentPortDebt', 'shortTermDebt', 'debtc', 'stDebt', 'debt', 'debtnc', 'currentCapLeases', 'capitalLeases'], cf: ['capex', 'fcf', 'commonDividendCF', 'dividendsPaid'] };
const sup = S.supplemented || {};
const tks = ['2320.SR', '2380.SR', '2020.SR', '1111.SR', '2010.SR', '2222.SR', '4002.SR', '4190.SR', '2050.SR', '1211.SR', '4161.SR', '2280.SR', '7010.SR', '4200.SR', '1810.SR', '2350.SR', '4003.SR', '2060.SR', '1320.SR', '4031.SR', '2290.SR', '4013.SR', '6004.SR', '1302.SR', '2082.SR', '4263.SR', '2330.SR', '4030.SR', '1212.SR', '3020.SR'].filter(t => S.statements[t]);
const agg = {};   // field|key → [{tk, n, med, w10, devs}]
const ym = d => String(d).slice(0, 7);
for (const tk of tks) {
  const pages = await fetchSaPages(tk.replace('.SR', ''), 'quarterly', getText);
  const supQ = new Set((sup[tk]?.quarterly || []).map(ym));
  for (const kind of ['is', 'bs', 'cf']) {
    const fd = pages[kind]; if (!fd) continue;
    if (tk === '2320.SR') console.log(`\n2320 ${kind} SA keys: ${Object.keys(fd).filter(k => Array.isArray(fd[k]) && typeof fd[k].find(v => v != null) === 'number').join(' ')}`);
    const yRows = (S.statements[tk]?.quarterly?.[kind] || []).filter(r => !supQ.has(ym(r.fiscal_date)));   // Yahoo-origin periods only
    const yBy = new Map(yRows.map(r => [ym(r.fiscal_date), r]));
    for (const f of FIELDS[kind]) {
      for (const key of [...new Set([...(SA_MAP[kind][f] || []), ...EXTRA[kind]])]) {
        if (!Array.isArray(fd[key])) continue;
        const devs = [];
        for (let j = 0; j < fd.datekey.length; j++) { const y = yBy.get(ym(fd.datekey[j])); if (!y || y[f] == null || fd[key][j] == null || Math.abs(y[f]) < 1) continue;
          const a = f === 'interest_expense' ? Math.abs(fd[key][j]) : fd[key][j], b = f === 'interest_expense' ? Math.abs(y[f]) : y[f];
          devs.push((a - b) / Math.abs(b)); }
        if (!devs.length) continue;
        const ad = devs.map(Math.abs).sort((x, z) => x - z), med = ad[ad.length >> 1], w10 = ad.filter(x => x <= 0.10).length / ad.length;
        (agg[f + '|' + key] = agg[f + '|' + key] || []).push({ tk, n: devs.length, med, w10 });
        if (tk === '2320.SR') console.log(`  ${f.padEnd(20)} ${key.padEnd(18)} devs ${devs.map(d => (d * 100).toFixed(0) + '%').join(' ')}`);
      }
    }
  }
}
console.log('\nSUMMARY per field|SA key over stocks (median |dev| buckets, share of periods within 10%):');
for (const [k, arr] of Object.entries(agg).sort()) {
  const b = t => arr.filter(x => x.med <= t).length;
  const w = arr.reduce((s, x) => s + x.w10, 0) / arr.length;
  console.log(`  ${k.padEnd(40)} stocks ${String(arr.length).padStart(2)} · med≤1% ${b(0.01)} · ≤3% ${b(0.03)} · ≤5% ${b(0.05)} · ≤10% ${b(0.10)} · avg share≤10% ${(w * 100).toFixed(0)}%`);
}
