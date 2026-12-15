// Automatic stock discovery (scripts/lib/universe.mjs) — run alone: node tests/universe.test.mjs (also imported by run_tests).
// Fixtures: tests/fixtures/tv_ksa_scan.json = the REAL TradingView ksa reply probed from a GitHub runner on 2026-12-06
// (407 listings, public data); tests/fixtures/sa_tadawul_list.html = the StockAnalysis list's 383 codes from the same day in
// the page's stockData shape (names from TradingView — the probe kept codes only).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseTradingView, parseStockAnalysisList, discover, mapSector, isListedStock, formatUniverse, universeTickers, universeSectors,
         SECTORS, TV_INDUSTRY, MAX_ADDS, MIN_ROWS, checkSectors, SECTOR_RULES } from '../scripts/lib/universe.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const tvJ = JSON.parse(fs.readFileSync(join(HERE, 'fixtures/tv_ksa_scan.json'), 'utf8'));
const saHtml = fs.readFileSync(join(HERE, 'fixtures/sa_tadawul_list.html'), 'utf8');
const html = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const base = new Set([...html.matchAll(/\{t:"(\d{4}\.SR)"/g)].map(m => m[1]));
const pageSector = new Map([...html.matchAll(/\{t:"(\d{4})\.SR",n:"[^"]*",s:"([^"]+)"/g)].map(m => [m[1], m[2]]));

// parsing
const tv = parseTradingView(tvJ), sa = parseStockAnalysisList(saHtml);
ok(tv.length === 407 && tv.filter(isListedStock).length === 388, `TradingView parsed 407 rows, 388 stocks (${tv.length}/${tv.filter(isListedStock).length})`);
ok(sa.size === 383 && sa.get('2222') && sa.get('2222').subtype === 'stock', `StockAnalysis parsed 383 stocks (${sa.size})`);
ok(parseTradingView(null) === null && parseTradingView({}) === null && parseStockAnalysisList('') === null, 'unusable replies → null');
ok(!tv.some(r => r.type === 'stock' && /etf/i.test(r.subtype)) && tv.filter(r => r.type === 'fund').length === 19, 'ETFs / closed-end funds are type fund (never stocks)');
const sa2 = parseStockAnalysisList('x'.repeat(1200) + 'stockData:[{subtype:"stock",n:"Key \\"Order\\" Co",no:1,s:"tadawul/1234",price:1}]');
ok(sa2 && sa2.get('1234') && sa2.get('1234').name === 'Key "Order" Co', 'StockAnalysis object read between its own braces, any key order, escaped quotes');
const evil = parseTradingView({ data: [{ s: 'TADAWUL:1234', d: ['1234', '<img src=x onerror=alert(1)>Evil', 'stock', 'common', 'Finance', 'Major Banks', 1] }, { s: 'TADAWUL:12345', d: [] }, { s: 'NASDAQ:1234', d: [] }] });
ok(evil.length === 1 && !/[<>]/.test(evil[0].name), 'markup stripped from names; only TADAWUL:dddd rows');

// sector mapping: every mapped sector is a dashboard sector; agreement with the page's own labels
ok(Object.values(TV_INDUSTRY).every(s => SECTORS.includes(s)), 'every industry maps to one of the 17 dashboard sectors');
let same = 0, n = 0;
for (const r of tv.filter(isListedStock)) { const s = pageSector.get(r.code); if (!s) continue; n++; if (mapSector(r).s === s) same++; }
ok(n >= 240 && same / n >= 0.75, `mapping agrees with the page's own sector on ${same}/${n} shared stocks (≥ 75%)`);
ok(mapSector({ industry: 'Real Estate Investment Trusts', name: 'Riyad REIT' }).r === true && mapSector({ industry: 'Real Estate Investment Trusts', name: 'Amlak Finance' }).s === 'Real Estate',
  'REIT only when the name says REIT');
ok(mapSector({ industry: 'Finance/Rental/Leasing', name: 'Theeb Rent a Car Company' }).s === 'Transportation' && mapSector({ industry: 'Finance/Rental/Leasing', name: 'Morabaha Marina Financing' }).s === 'Banking',
  'leasing: car rental → Transportation, financing → Banking');
ok(mapSector({ industry: 'Something New', sector: 'Finance', name: 'X' }).s === 'Consumer' && mapSector({ industry: 'Something New', sector: 'Health Services' }).s === 'Healthcare',
  'unknown industry → sector fallback (an unknown finance line is never treated as a bank)');

// SECTOR RULE (2026-12-07): exchanges / brokers / asset managers are Financial Services, never Banking — for every stock
ok(mapSector({ industry: 'Investment Banks/Brokers', name: 'Saudi Tadawul Group Holding' }).s === 'Financial Services' && mapSector({ industry: 'Investment Managers', name: 'Derayah Financial' }).s === 'Financial Services'
  && mapSector({ industry: 'Major Banks', name: 'Riyad Bank' }).s === 'Banking' && mapSector({ industry: 'Regional Banks', name: 'Bank Albilad' }).s === 'Banking', 'rule: brokers / asset managers → Financial Services; banks → Banking');
ok(SECTOR_RULES.every(g => SECTORS.includes(g.s) && g.ind.every(i => TV_INDUSTRY[i] === g.s)), 'rule groups agree with the industry map');
{ const uniF = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'universe.json'), 'utf8'));
  const sectors = {}, names = {};
  for (const m of html.matchAll(/\{t:"(\d{4}\.SR)",n:"([^"]*)",s:"([^"]*)"/g)) { sectors[m[1]] = m[3]; names[m[1]] = m[2]; }
  for (const [tk, e] of Object.entries(uniF.stocks)) { sectors[tk] = e.s; names[tk] = e.n; }
  const bad = checkSectors({ sectors, names, tv });
  ok(Object.keys(sectors).length >= 290 && bad.length === 0, `sector check: every page + discovered stock carries the rule's sector (${bad.map(x => x.tk + ' ' + x.have).join(', ') || 'none off'})`);
  ok(sectors['1111.SR'] === 'Financial Services' && sectors['4084.SR'] === 'Financial Services', 'Tadawul Group and Derayah are Financial Services');
  ok(['1182.SR', '1183.SR', '4081.SR', '4082.SR', '4083.SR'].every(t => sectors[t] === 'Banking'), 'the five finance lenders stay Banking (bank-like valuation fits a lender)');
  const doct = checkSectors({ sectors: { ...sectors, '1111.SR': 'Banking', '8010.SR': 'Consumer', '1010.SR': 'Financial Services', '4001.SR': 'Banking', '1182.SR': 'Banking' }, names, tv });
  const tks = doct.map(x => x.tk + ':' + x.want).sort().join(' ');
  ok(tks === '1010.SR:Banking 1111.SR:Financial Services 4001.SR:a bank or lender 8010.SR:Insurance', `check flags a broker as bank, a bank as broker, an insurer elsewhere, a retailer as bank — not a lender TradingView files under REITs (${tks})`); }

// first run on the real lists
const T = '2026-12-06';
const r1 = discover({ base, prev: null, tv, sa, today: T });
const add = r1.report.added.map(a => a.tk);
ok(add.length === 45 && add.every(tk => !/^9/.test(tk)), `first run adds the 45 missing Main Market stocks (${add.length})`);
ok(r1.report.nomuSkipped === 99, `99 Nomu listings counted, not added (${r1.report.nomuSkipped})`);
ok(['4142.SR', '8313.SR', '1322.SR', '1321.SR', '4084.SR'].every(tk => add.includes(tk)), 'the largest missing listings are found (Riyadh Cables, Rasan, Al Masane, East Pipes, Derayah)');
ok(!add.some(tk => base.has(tk)) && !add.some(tk => ['9405.SR', '4700.SR', '4702.SR'].includes(tk)), 'never a stock already listed, never an ETF / fund');
const u1 = r1.uni;
ok(u1.stocks['4142.SR'].s === 'Industrial' && u1.stocks['8313.SR'].s === 'Technology' && u1.stocks['4084.SR'].s === 'Financial Services' && u1.stocks['4110.SR'].s === 'Transportation'
  && u1.stocks['4163.SR'].s === 'Healthcare' && u1.stocks['3092.SR'].s === 'Building Materials', 'sectors of new stocks (cables, software, broker, trucking, pharmacies, cement)');
ok(u1.stocks['4142.SR'].first === T && u1.updated === T && u1.checked === T && u1.counts.added === 45, 'dates and counts');
ok(JSON.stringify(r1.report.notListed) === JSON.stringify(['8270.SR']), `page stocks on neither list: ${r1.report.notListed.join(' ')} (Buruj, delisted)`);
// file round trip + idempotence
const txt = formatUniverse(u1), back = JSON.parse(txt);
ok(JSON.stringify(back) === JSON.stringify({ v: u1.v, src: u1.src, updated: u1.updated, checked: u1.checked, counts: u1.counts, stocks: u1.stocks, notListed: u1.notListed }), 'formatUniverse is valid JSON and round-trips');
ok(txt.split('\n').filter(l => /"\d{4}\.SR": \{/.test(l)).length === 45, 'one stock per line');
const r2 = discover({ base, prev: back, tv, sa, today: '2026-12-07' });
ok(!r2.report.changed && r2.report.added.length === 0 && r2.uni.updated === T && r2.uni.checked === '2026-12-07', 'second run: nothing new, updated date kept, checked date moves');
ok(universeTickers(back).length === 45 && universeSectors(back)['4142.SR'] === 'Industrial', 'universeTickers / universeSectors');
// a page that lists one of them later → dropped from the file (the page wins)
const base3 = new Set([...base, '4142.SR']);
const r3 = discover({ base: base3, prev: back, tv, sa, today: '2026-12-08' });
ok(!r3.uni.stocks['4142.SR'] && Object.keys(r3.uni.stocks).length === 44 && r3.report.changed, 'a stock the page lists itself is dropped from the file');
// gone / back
const tvGone = tv.filter(r => r.code !== '4142'), saGone = new Map([...sa].filter(([c]) => c !== '4142'));
const r4 = discover({ base, prev: back, tv: tvGone, sa: saGone, today: '2026-12-09' });
ok(r4.uni.stocks['4142.SR'] && r4.uni.stocks['4142.SR'].gone === '2026-12-09' && r4.report.gone.includes('4142.SR'), 'a discovered stock on neither list → kept, marked gone');
const r5 = discover({ base, prev: JSON.parse(formatUniverse(r4.uni)), tv, sa, today: '2026-12-10' });
ok(!r5.uni.stocks['4142.SR'].gone && r5.report.back.includes('4142.SR'), '… and un-marked when it is listed again');
const r4b = discover({ base, prev: back, tv: tvGone, sa, today: '2026-12-09' });
ok(!r4b.uni.stocks['4142.SR'].gone, 'on one list only → not gone');
// source failures: no adds, no gone marks, previous list kept
const fewTv = tv.slice(0, MIN_ROWS - 50);
for (const [lbl, a, b] of [['TradingView failed', null, sa], ['StockAnalysis failed', tv, null], ['TradingView partial', fewTv, sa], ['StockAnalysis partial', tv, new Map([...sa].slice(0, 100))]]) {
  const r = discover({ base, prev: back, tv: a, sa: b, today: '2026-12-11' });
  ok(r.report.added.length === 0 && Object.keys(r.uni.stocks).length === 45 && !Object.values(r.uni.stocks).some(e => e.gone) && r.uni.checked === T && !r.report.changed,
    `${lbl}: nothing added or marked, previous list and dates kept`);
}
const r6 = discover({ base, prev: null, tv: null, sa: null, today: T });
ok(Object.keys(r6.uni.stocks).length === 0 && r6.uni.checked === null, 'first run with no sources: empty list, not checked');
// confirmation rule: on TradingView only → not added (unless REIT by name)
const saMinus = new Map([...sa].filter(([c]) => c !== '8313'));
const r7 = discover({ base, prev: null, tv, sa: saMinus, today: T });
ok(!r7.uni.stocks['8313.SR'] && r7.report.unconfirmed.includes('8313.SR'), 'TradingView-only listing (not on StockAnalysis) → not added, reported');
const tvReit = tv.concat([{ code: '4351', name: 'New Example REIT Fund', type: 'stock', subtype: 'common', sector: 'Finance', industry: 'Real Estate Investment Trusts', mcap: 1e9 }]);
const r8 = discover({ base, prev: null, tv: tvReit, sa, today: T });
ok(r8.uni.stocks['4351.SR'] && r8.uni.stocks['4351.SR'].r === true && r8.uni.stocks['4351.SR'].s === 'REITs', 'a new REIT (StockAnalysis lists no REITs) is added on TradingView alone');
// Nomu option, too-many guard
const r9 = discover({ base, prev: null, tv, sa, today: T, nomu: true });
ok(r9.report.added.length === 144 && r9.report.nomuSkipped === 0, `opts.nomu adds the Nomu listings too (${r9.report.added.length})`);
const r9b = discover({ base: new Set(), prev: null, tv, sa, today: T });
ok(r9b.report.tooMany > MAX_ADDS && r9b.report.added.length === 0, `page list unreadable (empty base) → ${r9b.report.tooMany} candidates, none added`);
const many = tv.concat(Array.from({ length: MAX_ADDS + 5 }, (_, i) => ({ code: String(5500 + i), name: 'X' + i, type: 'stock', subtype: 'common', sector: 'Finance', industry: 'Major Banks' })));
const saMany = new Map([...sa, ...Array.from({ length: MAX_ADDS + 5 }, (_, i) => [String(5500 + i), { name: 'X', subtype: 'stock' }])]);
const r10 = discover({ base, prev: back, tv: many, sa: saMany, today: '2026-12-12' });
ok(r10.report.tooMany === MAX_ADDS + 5 && r10.report.added.length === 0 && Object.keys(r10.uni.stocks).length === 45, `more than ${MAX_ADDS} new in one run → none added (broken input)`);
// unknown / other-version previous file → treated as empty, never crashes
const r11 = discover({ base, prev: { v: 99, stocks: { 'x': 1 } }, tv, sa, today: T });
ok(r11.report.added.length === 45, 'other-version previous file ignored');

// an entry already on the list follows the CURRENT rule at the next check (rule changes reach old entries too)
{ const prevX = { v: r1.uni.v, stocks: { '4084.SR': { n: 'Derayah Financial Company', s: 'Banking', ind: 'Investment Managers', first: '2026-12-06' } }, notListed: {} };
  const rx = discover({ base, prev: prevX, tv, sa, today: '2026-12-07' });
  ok(rx.uni.stocks['4084.SR'] && rx.uni.stocks['4084.SR'].s === 'Financial Services' && rx.report.resectored.length === 1 && rx.report.resectored[0].from === 'Banking',
    'discover: an old entry is re-sectored by the current rule (and reported)');
  const ry = discover({ base, prev: prevX, tv: null, sa, today: '2026-12-07' });
  ok(ry.uni.stocks['4084.SR'].s === 'Banking' && ry.report.resectored.length === 0, 'discover: no TradingView answer → sectors left as they were'); }
ok(/checkSectors\(\{ sectors, names, tv \}\)/.test(fs.readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8')), 'data job runs the sector check on every list update');

// page: discovered rows are built like MORE_TICKERS rows; the old browser discovery steps aside
ok(/function _universeReady\(\)/.test(html) && /await _universeReady\(\); \} catch \(e\) \{\}\s+\/\/ discovered stocks first, so they get this snapshot/.test(html), 'page: loadRepoSnapshot awaits the discovered list');
ok(/async function loadRepoStatements\(\) \{\s+if \(_stmtSnapAttempted\) return 0;\s+try \{ await _universeReady\(\); \}/.test(html), 'page: loadRepoStatements awaits it too');
ok(!/function autoDiscoverSaudiStocks/.test(html), 'page: the old in-browser discovery is gone (2026-12-15) — the server list (data/universe.json) is the only discovery');
ok(/scanner\.tradingview\.com\/ksa\/scan/.test(html) && !/scanner\.tradingview\.com\/saudi\/scan/.test(html), 'page: TradingView live quotes use the ksa market (saudi answers 404)');
// the page's own list no longer carries the identities the check found wrong
for (const [c, wrong] of [['4011', 'Dur Hospitality'], ['4031', 'Saudi Chemical Company'], ['4051', 'Batic'], ['6020', 'Al Dawaa'], ['9653', 'KDL Co.",s:"Banking'], ['4326', 'REIT']])
  ok(!new RegExp(`\\{t:"${c}\\.SR",n:"[^"]*${wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html) && !(c === '9653' && /\{t:"9653\.SR",n:"[^"]*",s:"Banking"/.test(html)), `page list: ${c} no longer "${wrong}"`);

// the data job's "already listed" set = the page's stock DEFINITIONS, never any code mentioned in a comment
const job = fs.readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
ok(/definedList = definedTickers\(\)/.test(job) && /await updateUniverse\(definedList\)/.test(job) && /function definedTickers\(\)[\s\S]{0,400}\\\{t:"/.test(job), 'data job: discovery compares with the page\'s stock definitions only (a code in a comment never counts as listed)');
console.log(`universe tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
