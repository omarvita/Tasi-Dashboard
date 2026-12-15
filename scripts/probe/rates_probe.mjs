// TEMPORARY probe (removed after use): which sources give Saudi interest rates (policy rate, SAIBOR, government
// bond yields) or US rates (the riyal is pegged to the dollar) from a GitHub runner? Prints only public market data.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json,text/csv,*/*' };
const get = async (tag, url, opt) => {
  try { const res = await fetch(url, { headers: { ...UA, ...((opt && opt.headers) || {}) }, ...(opt || {}), signal: AbortSignal.timeout(25000) });
    const txt = await res.text(); console.log(`\n### ${tag} HTTP ${res.status} ${txt.length} bytes`); return { status: res.status, txt };
  } catch (e) { console.log(`\n### ${tag} ERR ${e.message}`); return { status: 0, txt: '' }; }
};
const tail = (txt, n = 6) => { const l = txt.trim().split('\n'); console.log(l.slice(0, 2).join('\n').slice(0, 300)); console.log('…'); console.log(l.slice(-n).join('\n').slice(0, 600)); };
// 1) BIS central bank policy rates (Saudi Arabia = SA)
for (const u of ['https://stats.bis.org/api/v1/data/WS_CBPOL/M.SA/all?startPeriod=2020&format=csv',
                 'https://stats.bis.org/api/v1/data/WS_CBPOL/D.SA/all?startPeriod=2026-10-01&format=csv',
                 'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.SA?startPeriod=2020&format=csv']) {
  const r = await get('BIS ' + u.slice(26, 90), u); if (r.status === 200) tail(r.txt);
}
// 2) IMF SDMX: dataflows that mention interest, then IFS-style series
{
  const r = await get('IMF dataflows', 'https://api.imf.org/external/sdmx/2.1/dataflow/all/all/latest', { headers: { Accept: 'application/json' } });
  if (r.status === 200) { const ids = [...r.txt.matchAll(/"id"\s*:\s*"([A-Z0-9_]+)"[^}]{0,400}?"name"\s*:\s*\{?[^}]*?"en"\s*:\s*"([^"]+)"/g)].map(m => m[1] + ' = ' + m[2]).filter(s => /interest|rate|MFS|IFS|FM\b|financial/i.test(s)); console.log(ids.slice(0, 40).join('\n')); }
  for (const u of ['https://api.imf.org/external/sdmx/2.1/data/IFS/M.SA.FPOLM_PA+FIMM_PA+FIGB_PA+FITB_PA+FIDR_PA+FILR_PA?startPeriod=2021',
                   'https://api.imf.org/external/sdmx/2.1/data/MFS_IR/SAU.......?startPeriod=2021',
                   'https://api.imf.org/external/sdmx/2.1/data/MFS_IR/SAU?startPeriod=2021',
                   'https://api.imf.org/external/sdmx/2.1/datastructure/IMF.STA/DSD_MFS_IR']) {
    const r2 = await get('IMF ' + u.slice(36, 110), u, { headers: { Accept: 'application/json' } }); if (r2.status === 200) console.log(r2.txt.slice(0, 900));
  }
}
// 3) FRED CSV (US 10y / 3m; Saudi series from IMF/OECD if any)
for (const id of ['DGS10', 'DGS3MO', 'IR3TIB01SAM156N', 'INTDSRSAM193N', 'IRLTLT01SAM156N']) {
  const r = await get('FRED ' + id, `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2021-01-01`); if (r.status === 200) tail(r.txt, 4);
}
// 4) Yahoo US yields (×10 for ^TNX? — print raw)
for (const host of ['query1', 'query2']) for (const sym of ['%5ETNX', '%5EIRX', '%5EFVX']) {
  const r = await get(`Yahoo ${host} ${sym}`, `https://${host}.finance.yahoo.com/v8/finance/chart/${sym}?range=5y&interval=1mo`);
  if (r.status === 200) { try { const j = JSON.parse(r.txt).chart.result[0]; const c = j.indicators.quote[0].close; console.log('n', c.length, 'first', c[0], 'last', c.slice(-3), 'meta', j.meta.regularMarketPrice); } catch (e) { console.log(r.txt.slice(0, 200)); } }
}
// 5) TradingView scanner: Saudi government bond yields / economic series
const tvT = ['TVC:SA10Y', 'TVC:SA05Y', 'TVC:SA02Y', 'TVC:SA03M', 'ECONOMICS:SAINTR', 'ECONOMICS:SAIBR', 'TVC:US10Y', 'TVC:US03M'];
for (const mk of ['global', 'bond', 'bonds', 'economics2', 'cfd', 'america', 'ksa']) {
  const r = await get('TV scan ' + mk, `https://scanner.tradingview.com/${mk}/scan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbols: { tickers: tvT }, columns: ['name', 'close', 'description', 'type', 'update_mode'] }) });
  if (r.status === 200) console.log(r.txt.slice(0, 900));
}
for (const s of tvT) { const r = await get('TV symbol ' + s, `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(s)}&fields=close,description,type`); if (r.status === 200) console.log(r.txt.slice(0, 300)); }
// 6) OECD finance-market dataset (Saudi Arabia is in some G20 series)
{ const r = await get('OECD FINMARK SAU', 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_FINMARK,4.0/SAU.M..PA.....?startPeriod=2021-01&format=csvfile'); if (r.status === 200) tail(r.txt, 6); }
// 7) SAMA website (SAIBOR / repo)
for (const u of ['https://www.sama.gov.sa/en-US/Pages/default.aspx', 'https://www.sama.gov.sa/en-US/EconomicReports/Pages/SAIBOR.aspx']) await get('SAMA ' + u.slice(26, 80), u);
