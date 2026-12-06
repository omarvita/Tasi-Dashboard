// TEMPORARY probe 3 (removed after use): dump the full TradingView ksa list + StockAnalysis list as fixtures.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: '*/*' };
const tv = async cols => { const r = await fetch('https://scanner.tradingview.com/ksa/scan', { method: 'POST', headers: { ...UA, 'Content-Type': 'text/plain' },
  body: JSON.stringify({ columns: cols, range: [0, 3000], sort: { sortBy: 'name', sortOrder: 'asc' } }), signal: AbortSignal.timeout(30000) }); return [r.status, await r.text()]; };
let [s, t] = await tv(['name', 'description', 'type', 'subtype', 'typespecs', 'sector', 'industry', 'close', 'market_cap_basic', 'volume', 'average_volume_30d_calc']);
console.log(`TV rich ${s} ${t.slice(0, 200)}`);
if (s !== 200) { [s, t] = await tv(['name', 'description', 'type', 'subtype', 'sector', 'industry', 'close', 'market_cap_basic', 'volume']); console.log(`TV lean ${s}`); }
if (s === 200) for (const row of JSON.parse(t).data) console.log('TV|' + JSON.stringify(row));
const [qs, qt] = await tv(['name', 'close', 'change', 'volume', 'market_cap_basic', 'price_earnings_ttm', 'earnings_per_share_basic_ttm', 'price_book_fq', 'dividends_yield_current']);
console.log(`TVQUOTES ${qs} ${qt.slice(0, 300)}`);
const r = await fetch('https://stockanalysis.com/list/saudi-stock-exchange/', { headers: UA, signal: AbortSignal.timeout(30000) });
const html = await r.text();
const k = html.indexOf('s:"tadawul/2222"'); console.log('SAOBJ|' + html.slice(k - 40, k + 400));
for (const m of html.matchAll(/\{s:"tadawul\/(\d{4})",n:"([^"]*)"([^}]*)\}/g)) console.log('SA|' + m[1] + '|' + m[2] + '|' + m[3].slice(0, 160));
