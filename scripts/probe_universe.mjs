// TEMPORARY probe 2 (removed after use): StockAnalysis list/profile format; TradingView market names.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: '*/*' };
const get = async u => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); return [r.status, await r.text()]; };
const [st, html] = await get('https://stockanalysis.com/list/saudi-stock-exchange/');
console.log(`list ${st} ${html.length}`);
const i = html.indexOf('tadawul/2222');
console.log('SNIP1|' + html.slice(Math.max(0, i - 600), i + 2200).replace(/\s+/g, ' '));
const j = html.indexOf('tadawul/9');
console.log('SNIP9|' + html.slice(Math.max(0, j - 200), j + 600).replace(/\s+/g, ' '));
const codes = [...new Set([...html.matchAll(/tadawul\/(\d{4})/gi)].map(m => m[1]))];
console.log('SACODES|' + codes.join(','));
for (const re of [/s:"tadawul\/(\d{4})",n:"([^"]*)"/g, /"s":"tadawul\/(\d{4})","n":"([^"]*)"/g, /\{"s":"tadawul\/(\d{4})"[^}]*\}/g]) console.log('re ' + re + ' → ' + [...html.matchAll(re)].length);
const k = html.search(/<script[^>]*>[^<]*(kit\.start|__sveltekit|data:\s*\[)/);
console.log('SCRIPTAT|' + k + '|' + html.slice(k, k + 600).replace(/\s+/g, ' '));
// footer / count text
const c = html.match(/([\d,]+)\s+(stocks|companies)/i); console.log('COUNTTXT|' + (c ? c[0] : '-'));
for (const code of ['2222', '9510', '4330']) {
  for (const p of [`https://stockanalysis.com/quote/tadawul/${code}/company/`]) {
    try {
      const [s2, h2] = await get(p);
      const pick = w => { const a = h2.indexOf(w); return a < 0 ? '-' : h2.slice(a, a + 320).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
      console.log(`\n### PROFILE ${code} ${s2} ${h2.length}`);
      for (const w of ['Industry', 'Sector', 'IPO Date', 'Listing Date', 'Exchange', 'Founded']) console.log(`  ${w}: ${pick(w)}`);
      const d = h2.indexOf('sector'); console.log('  rawsector: ' + (d < 0 ? '-' : h2.slice(d - 200, d + 400).replace(/\s+/g, ' ')));
    } catch (e) { console.log(`PROFILE ${code} ERROR ${e.message}`); }
  }
}
// TradingView market names
for (const [m, body] of [['ksa', { columns: ['name', 'description', 'type', 'subtype', 'sector', 'industry'], range: [0, 5] }],
                         ['global', { filter: [{ left: 'exchange', operation: 'equal', right: 'TADAWUL' }], columns: ['name', 'description', 'type', 'subtype', 'sector', 'industry'], range: [0, 5] }],
                         ['saudi', { columns: ['name', 'close'], range: [0, 5] }]]) {
  for (const hdr of [{}, { Origin: 'https://www.tradingview.com', Referer: 'https://www.tradingview.com/' }]) {
    try {
      const r = await fetch(`https://scanner.tradingview.com/${m}/scan`, { method: 'POST', headers: { ...UA, ...hdr, 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      const t = await r.text(); console.log(`TV ${m} hdr=${Object.keys(hdr).length}: ${r.status} ${t.slice(0, 300)}`);
    } catch (e) { console.log(`TV ${m} ERROR ${e.message}`); }
  }
}
