// TEMPORARY probe (removed after use): which free QUARTERLY Saudi GDP sources answer from a GitHub runner?
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; tasi-dashboard-probe)', Accept: 'application/json, text/csv, */*' };
const tries = [
  ['WB GEM quarterly NSA current LCU', 'https://api.worldbank.org/v2/country/SAU/indicator/NYGDPMKTPCN?source=15&format=json&per_page=200'],
  ['WB GEM quarterly SA current LCU', 'https://api.worldbank.org/v2/country/SAU/indicator/NYGDPMKTPSACN?source=15&format=json&per_page=200'],
  ['WB GEM sources list', 'https://api.worldbank.org/v2/sources/15/series?format=json&per_page=400'],
  ['IMF DataMapper NGDP (annual WEO incl. forecasts)', 'https://www.imf.org/external/datamapper/api/v1/NGDP/SAU'],
  ['IMF SDMX 2.1 dataflows', 'https://api.imf.org/external/sdmx/2.1/dataflow'],
  ['IMF SDMX QNEA SAU try1', 'https://api.imf.org/external/sdmx/2.1/data/IMF.STA,QNEA,6.0.0/SAU.B1GQ.Q.N.XDC.Q?startPeriod=2022'],
  ['IMF SDMX QNEA SAU try2', 'https://api.imf.org/external/sdmx/2.1/data/QNEA/SAU..?startPeriod=2024'],
  ['OECD dataflows (search G20)', 'https://sdmx.oecd.org/public/rest/dataflow/all/all/latest'],
  ['OECD G20 QNA', 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_G20,1.0/Q..SAU.S1..B1GQ._Z._Z._Z.XDC.V.N.?startPeriod=2024-Q1&format=csvfilewithlabels'],
  ['Saudi Open Data CKAN search', 'https://open.data.gov.sa/data/api/3/action/package_search?q=GDP%20quarterly&rows=5'],
  ['Saudi Open Data API v1', 'https://open.data.gov.sa/data/api/datasets?search=GDP'],
  ['GASTAT site', 'https://www.stats.gov.sa/en'],
  ['GASTAT datasource', 'https://datasource.stats.gov.sa/'],
  ['SAMA open data', 'https://www.sama.gov.sa/en-US/EconomicReports/Pages/MonthlyStatistics.aspx'],
  ['FRED (no key) SA quarterly GDP search', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=SAUGDPNQDSMEI'],
];
for (const [name, url] of tries) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
    const txt = await r.text();
    let hint = txt.slice(0, 260).replace(/\s+/g, ' ');
    if (/dataflow/i.test(name)) { const m = txt.match(/(QNEA|G20|QNA)[^"<]{0,80}/gi); hint = (m || []).slice(0, 12).join(' | ').slice(0, 900); }
    if (/sources list/.test(name)) { const m = txt.match(/"id":"NYGDP[^"]*","value":"[^"]*"/g); hint = (m || []).join(' | ').slice(0, 900); }
    console.log(`\n### ${name}\n${r.status} ${txt.length} bytes ${Date.now() - t0} ms\n${hint}`);
  } catch (e) { console.log(`\n### ${name}\nERROR ${e.message} ${Date.now() - t0} ms`); }
}
