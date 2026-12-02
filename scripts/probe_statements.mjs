#!/usr/bin/env node
// TEMPORARY PROBE 2 (branch only): DIRECT (no CORS proxy) reachability of statement sources from a GitHub runner,
// and whether they already carry Q3-2026 for stocks whose Yahoo-timeseries data is still on Q2. Public data only.
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const codes = ['2380', '1111', '2080', '2310', '3030', '2020'];
const hit = t => ['2026-09-30', '2026-09', 'Q3 2026', 'Sep 30, 2026', '30/09/2026', 'Q3-2026', '2026Q3'].filter(s => t.includes(s));
async function get(url, opt = {}) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json,text/html;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', ...(opt.h || {}) }, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    const t = await r.text(); return { s: r.status, n: t.length, t, ct: r.headers.get('content-type') || '' };
  } catch (e) { return { s: 'ERR ' + (e.cause?.code || e.name), n: 0, t: '' }; }
}
// Yahoo crumb for quoteSummary
let cookie = '', crumb = '';
try { const r = await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA }, redirect: 'manual' }); cookie = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
  const c2 = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: cookie } }); crumb = (await c2.text()).trim(); } catch (e) {}
console.log('yahoo crumb', crumb ? 'OK' : 'none', cookie ? 'cookie' : 'no-cookie');
for (const c of codes) {
  const urls = {
    yahooTS: `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${c}.SR?type=quarterlyNetIncome,quarterlyTotalRevenue&period1=1704067200&period2=1900000000`,
    yahooQS: `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${c}.SR?modules=incomeStatementHistoryQuarterly,earnings&crumb=${encodeURIComponent(crumb)}`,
    argaamApi1: `https://argaam.com/api/v1/json/Financial/GetFinancials?CompanyID=${c}&PeriodType=2&Lang=en`,
    argaamPage: `https://argaam.com/en/company/financials/${c}?type=quarterly`,
    tadawulCms: `https://www.saudiexchange.sa/tadawul-cms/1.0.0/saudiexchange/companies/${c}/financial-results?lang=en&type=QUARTERLY`,
    tadawulApi: `https://www.saudiexchange.sa/tadawul/api/saudiexchange/company/${c}/financials?lang=en`,
    mubasherApi: `https://api.mubasher.info/financials/sa/${c}?period=Q`,
    mubasherPage: `https://www.mubasher.info/countries/sa/companies/${c}/financials/income-statement/quarterly`,
    stockanalysis: `https://stockanalysis.com/quote/tadawul/${c}/financials/?p=quarterly`,
  };
  console.log(`== ${c}`);
  for (const [k, u] of Object.entries(urls)) {
    const r = await get(u, k.startsWith('yahoo') ? { h: { Cookie: cookie } } : {});
    let extra = '';
    if (k === 'yahooTS' && r.s === 200) { try { const j = JSON.parse(r.t); const ds = (j.timeseries?.result || []).flatMap(x => Object.values(x).filter(Array.isArray).flat().filter(v => v?.asOfDate).map(v => v.asOfDate)); extra = 'latest ' + ds.sort().pop(); } catch (e) {} }
    if (k === 'yahooQS' && r.s === 200) { try { const j = JSON.parse(r.t); const q = j.quoteSummary?.result?.[0]; const ds = (q?.incomeStatementHistoryQuarterly?.incomeStatementHistory || []).map(x => x.endDate?.fmt); const eq = (q?.earnings?.financialsChart?.quarterly || []).map(x => x.date); extra = 'IS ' + ds.join(',') + ' | earnings ' + eq.join(','); } catch (e) {} }
    console.log(`  ${k.padEnd(13)} ${String(r.s).padEnd(10)} ${String(r.n).padStart(8)}B ${(r.ct || '').slice(0, 24).padEnd(24)} Q3hits=${JSON.stringify(hit(r.t))} ${extra}`);
    await new Promise(r => setTimeout(r, 400));
  }
}
