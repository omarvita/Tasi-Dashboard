#!/usr/bin/env node
// TEMPORARY PROBE 3 (branch only): structure of StockAnalysis Saudi financials pages (public data) for parser design.
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
async function get(url) { const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, t: await r.text() }; }
const around = (t, key, n = 700) => { const i = t.indexOf(key); return i < 0 ? `(no ${key})` : t.slice(Math.max(0, i - 150), i + n).replace(/\s+/g, ' '); };
for (const [label, url] of [
  ['IS-Q 2380', 'https://stockanalysis.com/quote/tadawul/2380/financials/?p=quarterly'],
  ['BS-Q 2380', 'https://stockanalysis.com/quote/tadawul/2380/financials/balance-sheet/?p=quarterly'],
  ['CF-Q 2380', 'https://stockanalysis.com/quote/tadawul/2380/financials/cash-flow-statement/?p=quarterly'],
  ['IS-Q 1120 bank', 'https://stockanalysis.com/quote/tadawul/1120/financials/?p=quarterly'],
  ['IS-A 2380', 'https://stockanalysis.com/quote/tadawul/2380/financials/'],
  ['DATAJSON IS-Q 2380', 'https://stockanalysis.com/quote/tadawul/2380/financials/__data.json?p=quarterly'],
]) {
  const r = await get(url).catch(e => ({ s: 'ERR ' + e.message, t: '' }));
  console.log(`\n######## ${label} → ${r.s} ${r.t.length}B`);
  if (label.startsWith('DATAJSON')) { console.log(r.t.slice(0, 2500)); continue; }
  const scripts = [...r.t.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.length > 2000);
  console.log('big scripts:', scripts.map(s => s.length).join(','));
  for (const k of ['financialData', 'datekey', 'fiscalQuarter', 'netIncome', 'revenue', 'divider', 'In Millions', 'Millions', 'currency', 'SAR', 'fiscalYear']) console.log(`--- ${k}: ${around(r.t, k, k === 'financialData' ? 2200 : 300)}`);
  await new Promise(r => setTimeout(r, 1500));
}
