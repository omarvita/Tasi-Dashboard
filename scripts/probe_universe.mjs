// TEMPORARY probe (removed after use): which full list of Tadawul listings answers from a GitHub runner?
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: '*/*' };
const t0 = () => Date.now();
// 1) TradingView scanner (the page already reads quotes from it)
for (const cols of [['name', 'description', 'type', 'subtype', 'typespecs', 'sector', 'industry', 'exchange', 'close', 'market_cap_basic', 'volume', 'currency'],
                    ['name', 'description', 'type', 'subtype', 'sector', 'industry', 'exchange', 'close', 'market_cap_basic']]) {
  const s = t0();
  try {
    const r = await fetch('https://scanner.tradingview.com/saudi/scan', { method: 'POST', headers: { ...UA, 'Content-Type': 'text/plain' },
      body: JSON.stringify({ columns: cols, range: [0, 3000], sort: { sortBy: 'name', sortOrder: 'asc' } }), signal: AbortSignal.timeout(30000) });
    const txt = await r.text();
    console.log(`\n### TradingView cols=${cols.length}: ${r.status} ${txt.length} bytes ${Date.now() - s} ms`);
    if (!r.ok) { console.log(txt.slice(0, 400)); continue; }
    const j = JSON.parse(txt);
    console.log(`totalCount ${j.totalCount} rows ${j.data?.length}`);
    for (const row of j.data || []) console.log('TV|' + row.s + '|' + JSON.stringify(row.d));
    break;
  } catch (e) { console.log(`TradingView ERROR ${e.message}`); }
}
// 2) Yahoo screener (needs cookie + crumb, like the data job)
try {
  const r1 = await fetch('https://fc.yahoo.com/', { headers: UA, redirect: 'manual' }).catch(() => null);
  const cookie = r1?.headers?.get('set-cookie')?.split(';')[0] || '';
  const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { ...UA, Cookie: cookie } });
  const crumb = (await r2.text()).trim();
  console.log(`\n### Yahoo crumb ${crumb ? 'ok' : 'missing'} cookie ${cookie ? 'ok' : 'missing'}`);
  let n = 0;
  for (const offset of [0, 250, 500]) {
    const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/screener?crumb=${encodeURIComponent(crumb)}&formatted=false&lang=en-US&region=SA`, {
      method: 'POST', headers: { ...UA, Cookie: cookie, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ offset, size: 250, sortField: 'ticker', sortType: 'ASC', quoteType: 'EQUITY',
        query: { operator: 'AND', operands: [{ operator: 'EQ', operands: ['exchange', 'SAU'] }] }, userId: '', userIdType: 'guid' }) });
    const txt = await r.text();
    console.log(`Yahoo screener offset ${offset}: ${r.status} ${txt.length} bytes`);
    if (!r.ok) { console.log(txt.slice(0, 300)); break; }
    const q = JSON.parse(txt)?.finance?.result?.[0]?.quotes || [];
    for (const x of q) { n++; console.log('YH|' + x.symbol + '|' + JSON.stringify([x.shortName, x.longName, x.sector, x.industry, x.quoteType, x.exchange, x.marketCap, x.firstTradeDateMilliseconds])); }
    if (q.length < 250) break;
  }
  console.log(`Yahoo screener total ${n}`);
} catch (e) { console.log(`Yahoo ERROR ${e.message}`); }
// 3) StockAnalysis list pages
for (const u of ['https://stockanalysis.com/list/saudi-stock-exchange/', 'https://stockanalysis.com/list/tadawul/', 'https://stockanalysis.com/list/saudi-arabia/',
                 'https://stockanalysis.com/ipos/', 'https://stockanalysis.com/quote/tadawul/2222/']) {
  const s = t0();
  try {
    const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) });
    const txt = await r.text();
    const codes = [...new Set([...txt.matchAll(/tadawul\/(\d{4})/gi)].map(m => m[1]))];
    console.log(`\n### SA ${u}: ${r.status} ${txt.length} bytes ${Date.now() - s} ms · ${codes.length} codes: ${codes.slice(0, 40).join(' ')}`);
    if (/saudi-stock-exchange|tadawul\/$/.test(u) && r.ok) {
      const rows = [...txt.matchAll(/\{s:"tadawul\/(\d{4})",n:"([^"]*)"([^}]*)\}/g)].slice(0, 5).map(m => m[0]);
      console.log('sample rows: ' + rows.join(' || ').slice(0, 1200));
      console.log('SAHTML|' + txt.slice(0, 200).replace(/\s+/g, ' '));
    }
  } catch (e) { console.log(`SA ${u} ERROR ${e.message}`); }
}
