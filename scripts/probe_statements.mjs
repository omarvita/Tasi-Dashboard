#!/usr/bin/env node
// TEMPORARY PROBE 4 (branch only): StockAnalysis field names per statement type (public data).
import { extractFinancialData } from './lib/sa_parse.mjs';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const get = async u => { const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, t: await r.text() }; };
const pages = { IS: 'income-statement/', BS: 'balance-sheet/', CF: 'cash-flow-statement/' };
for (const code of ['2380', '1120', '8010', '4340']) {
  for (const [lbl, path] of Object.entries(pages)) {
    for (const p of lbl === 'IS' && code === '2380' ? ['?p=quarterly', ''] : ['?p=quarterly']) {
      const url = `https://stockanalysis.com/quote/tadawul/${code}/financials/${path}${p}`;
      const r = await get(url).catch(e => ({ s: 'ERR', t: '' }));
      const fd = extractFinancialData(r.t);
      if (!fd) { console.log(`${code} ${lbl}${p} → ${r.s} NO financialData`); continue; }
      console.log(`${code} ${lbl}${p} → ${r.s} periods ${fd.datekey.length} [${fd.datekey.slice(0, 3).join(',')}…${fd.datekey.at(-1)}] q=${(fd.fiscalQuarter || []).slice(0, 4).join(',')}`);
      console.log('   ' + Object.entries(fd).filter(([k]) => !['datekey', 'fiscalYear', 'fiscalQuarter', 'calYear'].includes(k)).map(([k, v]) => `${k}=${Array.isArray(v) ? v[0] : JSON.stringify(v)}`).join(' '));
      await new Promise(r => setTimeout(r, 1200));
    }
  }
}
