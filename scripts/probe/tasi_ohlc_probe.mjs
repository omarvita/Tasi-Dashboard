// TEMPORARY probe (removed after use): which sources give the TASI index's daily OHLC from a GitHub runner?
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json,*/*' };
const sum = (tag, j) => {
  const r = j?.chart?.result?.[0]; if (!r) return console.log(tag, 'no result', JSON.stringify(j?.chart?.error || j).slice(0, 160));
  const q = r.indicators?.quote?.[0] || {}; const t = r.timestamp || [];
  const iso = s => new Date(s * 1000).toISOString().slice(0, 10);
  console.log(tag, 'bars', t.length, t.length ? `${iso(t[0])} → ${iso(t[t.length - 1])}` : '', 'o/h/l/c/v lens', ['open', 'high', 'low', 'close', 'volume'].map(k => (q[k] || []).filter(v => v != null).length).join('/'),
    'last', t.length ? JSON.stringify(['open', 'high', 'low', 'close'].map(k => q[k]?.[t.length - 1])) : '', 'meta', JSON.stringify({ p: r.meta?.regularMarketPrice, dh: r.meta?.regularMarketDayHigh, dl: r.meta?.regularMarketDayLow, gran: r.meta?.dataGranularity, range: r.meta?.range }));
};
const get = async (tag, url, opt) => { try { const res = await fetch(url, { headers: UA, ...(opt || {}) }); const txt = await res.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {} console.log(tag, 'HTTP', res.status, txt.length, 'bytes'); return j; } catch (e) { console.log(tag, 'ERR', e.message); return null; } };
const P = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 1000);
for (const host of ['query1', 'query2']) for (const sym of ['%5ETASI.SR', '%5ETASI']) {
  for (const q of ['range=1d&interval=1d', 'range=5d&interval=1d', 'range=1mo&interval=1d', 'range=1y&interval=1wk', `period1=${P(2025, 1, 1)}&period2=${P(2025, 7, 1)}&interval=1d`, `period1=${P(2026, 6, 1)}&period2=${P(2026, 12, 15)}&interval=1d`, 'range=5d&interval=60m'])
    sum(`yahoo ${host} ${sym} ${q}`, await get(`yahoo ${host} ${sym} ${q}`, `https://${host}.finance.yahoo.com/v8/finance/chart/${sym}?${q}`));
}
// TradingView scanner (today's quote fields)
const tv = await get('tv scan', 'https://scanner.tradingview.com/ksa/scan', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ symbols: { tickers: ['TADAWUL:TASI'] }, columns: ['name', 'open', 'high', 'low', 'close', 'volume', 'change', 'description', 'type'] }) });
console.log('tv data', JSON.stringify(tv?.data || tv).slice(0, 400));
for (const sym of ['TADAWUL:TASI']) {
  const tv2 = await get('tv symbol', `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(sym)}&fields=open,high,low,close,volume,change`);
  console.log('tv symbol', JSON.stringify(tv2).slice(0, 300));
}
// stooq / investing alternatives
for (const u of ['https://stooq.com/q/d/l/?s=%5Etasi&i=d', 'https://www.saudiexchange.sa/', 'https://api.investing.com/api/financialdata/historical/44319?start-date=2026-11-01&end-date=2026-12-14&time-frame=Daily&add-missing-rows=false']) {
  await get('other ' + u.slice(0, 60), u);
}
