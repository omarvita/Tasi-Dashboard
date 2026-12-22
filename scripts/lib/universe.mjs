// Automatic stock discovery (owner 2026-12-06: "check current stocks in the dashboard and do an automatic discovery
// function for new stocks"). PURE — no I/O, no clock (today passed in); the data job does the fetching
// (scripts/fetch_market_data.mjs → data/universe.json) and the dashboard / statements job read the file.
//
// SOURCES (probed from a GitHub runner 2026-12-06; the sandbox reaches none of them):
//   · TradingView scanner, market "ksa" (POST https://scanner.tradingview.com/ksa/scan) — every Tadawul listing (407:
//     388 stock/common incl. REITs, 16 ETFs, 3 closed-end funds) with type, sector and industry. ("saudi" now 404s.)
//   · StockAnalysis list https://stockanalysis.com/list/saudi-stock-exchange/ — 383 stocks (no REITs, no funds), names.
//   Yahoo's screener answered 429 from runners; Saudi Exchange / Argaam block bots.
// RULES:
//   · A listing is a candidate when TradingView types it 'stock' with a 4-digit code and it is not in the page's own
//     stock list (STOCKS / MORE_TICKERS = `base`). It is ADDED only when StockAnalysis lists the same code too
//     (independent confirmation) — REITs excepted, which StockAnalysis does not list (their name must say REIT).
//   · Main Market only by default (the owner's focus): Nomu codes 9xxx are counted, not added, unless opts.nomu.
//   · Nothing is ever removed: a discovered stock that disappears from BOTH sources gets `gone` (date) — the data job's
//     delisting clock then greys it out like any other delisted stock; it comes back by itself if it reappears.
//   · A source that fails, or answers with far fewer rows than usual (< MIN_ROWS), counts as unavailable: no adds and
//     no `gone` marks that run. More than MAX_ADDS new stocks in one run → nothing added (broken input).
//   · Sector: the dashboard's own 16 sector names, from TradingView's industry (TV_INDUSTRY) — the table was built from
//     the 244 stocks both lists share (majority label, a few corrected by hand) — else from its sector (TV_SECTOR).
// FILE (data/universe.json, plain JSON — public listing facts only, never encrypted):
//   { v:1, src, updated:'YYYY-MM-DD' (last real change), checked:'YYYY-MM-DD' (last run with both sources),
//     counts:{ tv, sa, added, nomuSkipped }, stocks:{ '4142.SR': { n, s, r?, ind, first, gone? } },
//     notListed:{ '8270.SR': 'YYYY-MM-DD' } }   ← page stocks missing from both sources (information only)

export const UNIVERSE_V = 1;
export const TV_SCAN_URL = 'https://scanner.tradingview.com/ksa/scan';
export const SA_LIST_URL = 'https://stockanalysis.com/list/saudi-stock-exchange/';
export const TV_COLS = ['name', 'description', 'type', 'subtype', 'sector', 'industry', 'market_cap_basic'];
export const MIN_ROWS = 200;    // a full answer has ~380–410 rows; fewer = a broken / partial reply
export const MAX_ADDS = 160;    // first run adds 45 (144 with Nomu on); far more = a broken input (e.g. the page's list unreadable → all 388)
export const SECTORS = ['Banking', 'Financial Services', 'Insurance', 'Real Estate', 'REITs', 'Energy', 'Petrochemicals', 'Chemicals', 'Materials',
  'Building Materials', 'Industrial', 'Utilities', 'Telecom', 'Technology', 'Healthcare', 'Transportation', 'Consumer'];

export function tvScanBody() { return { columns: TV_COLS, range: [0, 3000], sort: { sortBy: 'name', sortOrder: 'asc' } }; }

// TradingView industry → dashboard sector.
export const TV_INDUSTRY = {
  // finance
  'Major Banks': 'Banking', 'Regional Banks': 'Banking',
  'Finance/Rental/Leasing': 'Banking',              // lenders (bank-like); car-rental names → Transportation (see mapSector)
  // exchanges, brokers, asset managers: NOT banks — no deposits / loan book, so the bank valuation (equity basis, dividend model,
  // justified P/B, bank P/E 11) does not fit; they are valued like ordinary companies (2026-12-07: 1111 Tadawul Group read −82 %)
  'Investment Banks/Brokers': 'Financial Services', 'Investment Managers': 'Financial Services',
  'Financial Conglomerates': 'Consumer',            // Saudi holding / education groups
  'Multi-Line Insurance': 'Insurance', 'Property/Casualty Insurance': 'Insurance', 'Life/Health Insurance': 'Insurance',
  'Specialty Insurance': 'Insurance', 'Insurance Brokers/Services': 'Insurance', 'Managed Health Care': 'Insurance',
  'Real Estate Development': 'Real Estate', 'Homebuilding': 'Real Estate',
  'Real Estate Investment Trusts': 'REITs', 'Investment Trusts/Mutual Funds': 'REITs',   // REIT only when the name says so
  // energy / materials
  'Integrated Oil': 'Energy', 'Oil Refining/Marketing': 'Energy', 'Oil & Gas Production': 'Energy', 'Contract Drilling': 'Energy',
  'Oilfield Services/Equipment': 'Energy', 'Oil & Gas Pipelines': 'Energy', 'Gas Distributors': 'Energy', 'Coal': 'Energy',
  'Chemicals: Major Diversified': 'Petrochemicals', 'Chemicals: Specialty': 'Petrochemicals', 'Chemicals: Agricultural': 'Petrochemicals',
  'Construction Materials': 'Building Materials',
  'Steel': 'Materials', 'Aluminum': 'Materials', 'Precious Metals': 'Materials', 'Other Metals/Minerals': 'Materials', 'Metal Fabrication': 'Materials',
  // industrial
  'Building Products': 'Industrial', 'Containers/Packaging': 'Industrial', 'Pulp & Paper': 'Industrial', 'Industrial Specialties': 'Industrial',
  'Electrical Products': 'Industrial', 'Industrial Machinery': 'Industrial', 'Industrial Conglomerates': 'Industrial',
  'Miscellaneous Manufacturing': 'Industrial', 'Engineering & Construction': 'Industrial', 'Personnel Services': 'Industrial',
  'Commercial Printing/Forms': 'Industrial', 'Environmental Services': 'Industrial', 'Trucks/Construction/Farm Machinery': 'Industrial',
  'Auto Parts: OEM': 'Industrial', 'Aerospace & Defense': 'Industrial', 'Office Equipment/Supplies': 'Industrial', 'Home Furnishings': 'Industrial',
  // utilities / telecom / technology
  'Electric Utilities': 'Utilities', 'Water Utilities': 'Utilities', 'Alternative Power Generation': 'Utilities',
  'Major Telecommunications': 'Telecom', 'Wireless Telecommunications': 'Telecom', 'Specialty Telecommunications': 'Telecom',
  'Information Technology Services': 'Technology', 'Packaged Software': 'Technology', 'Internet Software/Services': 'Technology',
  'Data Processing Services': 'Technology', 'Computer Communications': 'Technology', 'Electronic Equipment/Instruments': 'Technology',
  'Electronics Distributors': 'Technology', 'Computer Peripherals': 'Technology', 'Telecommunications Equipment': 'Technology',
  // healthcare
  'Hospital/Nursing Management': 'Healthcare', 'Medical/Nursing Services': 'Healthcare', 'Medical Distributors': 'Healthcare',
  'Medical Specialties': 'Healthcare', 'Pharmaceuticals: Major': 'Healthcare', 'Pharmaceuticals: Other': 'Healthcare',
  'Pharmaceuticals: Generic': 'Healthcare', 'Drugstore Chains': 'Healthcare', 'Services to the Health Industry': 'Healthcare', 'Biotechnology': 'Healthcare',
  // transportation
  'Air Freight/Couriers': 'Transportation', 'Airlines': 'Transportation', 'Marine Shipping': 'Transportation', 'Trucking': 'Transportation',
  'Other Transportation': 'Transportation', 'Railroads': 'Transportation',
  // consumer
  'Advertising/Marketing Services': 'Consumer', 'Agricultural Commodities/Milling': 'Consumer', 'Apparel/Footwear Retail': 'Consumer',
  'Apparel/Footwear': 'Consumer', 'Beverages: Non-Alcoholic': 'Consumer', 'Food Distributors': 'Consumer', 'Food Retail': 'Consumer',
  'Food: Major Diversified': 'Consumer', 'Food: Meat/Fish/Dairy': 'Consumer', 'Food: Specialty/Candy': 'Consumer',
  'Household/Personal Care': 'Consumer', 'Home Improvement Chains': 'Consumer', 'Electronics/Appliance Stores': 'Consumer',
  'Specialty Stores': 'Consumer', 'Department Stores': 'Consumer', 'Restaurants': 'Consumer', 'Hotels/Resorts/Cruise lines': 'Consumer',
  'Other Consumer Services': 'Consumer', 'Other Consumer Specialties': 'Consumer', 'Movies/Entertainment': 'Consumer',
  'Media Conglomerates': 'Consumer', 'Broadcasting': 'Consumer', 'Publishing: Books/Magazines': 'Consumer', 'Wholesale Distributors': 'Consumer',
  'Miscellaneous Commercial Services': 'Consumer', 'Recreational Products': 'Consumer', 'Internet Retail': 'Consumer',
  'Motor Vehicles': 'Consumer', 'Automotive Aftermarket': 'Consumer', 'Catalog/Specialty Distribution': 'Consumer',
};
// Fallback by TradingView sector when the industry is not in the table.
export const TV_SECTOR = {
  'Energy Minerals': 'Energy', 'Non-Energy Minerals': 'Materials', 'Process Industries': 'Industrial', 'Producer Manufacturing': 'Industrial',
  'Industrial Services': 'Industrial', 'Utilities': 'Utilities', 'Communications': 'Telecom', 'Technology Services': 'Technology',
  'Electronic Technology': 'Technology', 'Health Services': 'Healthcare', 'Health Technology': 'Healthcare', 'Transportation': 'Transportation',
  'Retail Trade': 'Consumer', 'Consumer Services': 'Consumer', 'Consumer Non-Durables': 'Consumer', 'Consumer Durables': 'Consumer',
  'Distribution Services': 'Consumer', 'Commercial Services': 'Consumer', 'Finance': 'Consumer', 'Miscellaneous': 'Consumer',
};

const clean = s => String(s == null ? '' : s).replace(/<[^>]*>?/g, '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const isReitName = n => /\breit\b/i.test(n || '');

// → [{ code, name, type, subtype, sector, industry, mcap }] — only TADAWUL:dddd rows; null when the reply is unusable.
export function parseTradingView(j, cols = TV_COLS) {
  if (!j || !Array.isArray(j.data)) return null;
  const at = k => cols.indexOf(k), out = [];
  for (const row of j.data) {
    const m = /^TADAWUL:(\d{4})$/.exec(row && row.s || ''); if (!m || !Array.isArray(row.d)) continue;
    const g = k => (at(k) >= 0 ? row.d[at(k)] : null);
    out.push({ code: m[1], name: clean(g('description') || g('name') || m[1]), type: String(g('type') || ''), subtype: String(g('subtype') || ''),
               sector: clean(g('sector')), industry: clean(g('industry')), mcap: Number.isFinite(+g('market_cap_basic')) ? +g('market_cap_basic') : null });
  }
  return out;
}

// StockAnalysis list page (SvelteKit data: stockData:[{no:1,s:"tadawul/2222",n:"Saudi Arabian Oil Company",…,subtype:"stock",…},…]).
// Each object is found by its s:"tadawul/dddd" key and read between its own braces (key order may change).
// → Map code → { name, subtype } ; null when the page is unusable.
export function parseStockAnalysisList(html) {
  if (typeof html !== 'string' || html.length < 1000) return null;
  const out = new Map(), re = /s:"tadawul\/(\d{4})"/g; let m;
  while ((m = re.exec(html))) {
    const a = html.lastIndexOf('{', m.index), b = html.indexOf('}', m.index);
    if (a < 0 || b < 0 || m.index - a > 400 || b - m.index > 800) continue;
    const obj = html.slice(a, b + 1);
    const n = /\bn:"((?:[^"\\]|\\.)*)"/.exec(obj), st = /\bsubtype:"([^"]*)"/.exec(obj);
    if (!out.has(m[1])) out.set(m[1], { name: clean(n ? n[1].replace(/\\(.)/g, '$1') : ''), subtype: st ? st[1] : '' });
  }
  // The page's data format changes now and then (2026-12-09: HTTP 200 but no row recognised for two weeks): any mention of a stock's own
  // address counts too — /quote/tadawul/2222, "TADAWUL/2222", tadawul:2222 … Names then come from TradingView.
  if (out.size < MIN_ROWS) for (const x of html.matchAll(/tadawul(?:\\?\/|:|%2F|\\u002F)(\d{4})(?!\d)/gi)) if (!out.has(x[1])) out.set(x[1], { name: '', subtype: '' });
  return out;
}

export function isListedStock(row) { return !!row && row.type === 'stock' && /^\d{4}$/.test(row.code || ''); }

// → { s: dashboard sector, r: REIT? }
export function mapSector(row) {
  const ind = row && row.industry || '', name = row && row.name || '';
  if (ind === 'Real Estate Investment Trusts' || ind === 'Investment Trusts/Mutual Funds') return isReitName(name) ? { s: 'REITs', r: true } : { s: 'Real Estate', r: false };
  if (ind === 'Finance/Rental/Leasing' && /\b(rent|rental|car|cars|transport\w*|lease\s+car)\b/i.test(name)) return { s: 'Transportation', r: false };
  const s = TV_INDUSTRY[ind] || TV_SECTOR[row && row.sector] || 'Consumer';
  return { s, r: false };
}

// ── SECTOR CHECK (2026-12-07) ── the valuation-critical groups follow ONE rule for every stock, page-listed or discovered:
// a stock in one of these TradingView industries must carry the group's sector, and a stock labelled 'Banking' must be a bank
// or a lender (TradingView 'Finance/Rental/Leasing', or a finance company by name — TradingView files one Saudi mortgage
// lender under REITs). The market-data job runs the check on every list update and logs each disagreement.
export const SECTOR_RULES = [
  { s: 'Banking', ind: ['Major Banks', 'Regional Banks'] },
  { s: 'Financial Services', ind: ['Investment Banks/Brokers', 'Investment Managers'] },
  { s: 'Insurance', ind: ['Multi-Line Insurance', 'Property/Casualty Insurance', 'Life/Health Insurance', 'Specialty Insurance'] },
];
const LENDER_RE = /financ|loan|lend|leas|mortgage|murabaha|morabaha/i;
// sectors: { 'dddd.SR': sector }, names: { 'dddd.SR': name } (optional), tv: parseTradingView(...) rows.
// → [{ tk, have, want, ind, name }] — `want` is the rule's sector ('a bank or lender' for a mislabelled 'Banking' stock).
export function checkSectors({ sectors, names, tv }) {
  const by = new Map((Array.isArray(tv) ? tv : []).map(r => [r.code, r]));
  const out = [];
  for (const tk of Object.keys(sectors || {}).sort()) {
    const r = by.get(tk.slice(0, 4)); if (!r) continue;
    const have = sectors[tk], ind = r.industry || '', name = (names && names[tk]) || r.name || '';
    const rule = SECTOR_RULES.find(g => g.ind.includes(ind));
    if (rule && have !== rule.s) out.push({ tk, have, want: rule.s, ind, name });
    else if (!rule && have === 'Banking' && ind !== 'Finance/Rental/Leasing' && !LENDER_RE.test(name)) out.push({ tk, have, want: 'a bank or lender', ind, name });
  }
  return out;
}

// base: Set of 'dddd.SR' already in the page; prev: previous file or null; tv: parseTradingView(...) or null;
// sa: parseStockAnalysisList(...) or null; today 'YYYY-MM-DD'; opts.nomu adds Nomu (9xxx) listings too.
// → { uni, report: { added, gone, back, nomuSkipped, unconfirmed, notListed, tvOk, saOk, tooMany, changed, resectored } }
// TradingView stocks nobody knows yet (Main Market only) — the ones to confirm one by one when the StockAnalysis list is unavailable.
export function newCandidates(tv, known) { return (Array.isArray(tv) ? tv : []).filter(r => isListedStock(r) && !/^9/.test(r.code) && !known.has(r.code + '.SR')); }

export function discover({ base, prev, tv, sa, today, nomu = false, confirmed = null }) {
  const baseSet = base instanceof Set ? base : new Set(base || []);
  const prevStocks = (prev && prev.v === UNIVERSE_V && prev.stocks && typeof prev.stocks === 'object') ? prev.stocks : {};
  const tvStocks = Array.isArray(tv) ? tv.filter(isListedStock) : [];
  const tvOk = tvStocks.length >= MIN_ROWS, saOk = !!(sa && sa.size >= MIN_ROWS);
  const tvBy = new Map(tvStocks.map(r => [r.code, r]));
  const stocks = {}, report = { added: [], gone: [], back: [], nomuSkipped: 0, unconfirmed: [], notListed: [], tvOk, saOk, tooMany: 0, changed: false, resectored: [], viaPages: !!(tvOk && !saOk && confirmed) };
  // keep every previous entry (never removed) unless the page lists it itself now
  for (const tk of Object.keys(prevStocks).sort()) {
    if (!/^\d{4}\.SR$/.test(tk) || baseSet.has(tk)) continue;
    const e = { ...prevStocks[tk] }, code = tk.slice(0, 4);
    // the SAME sector rule for every discovered stock, every check — a rule change (or TradingView reclassifying a company)
    // reaches the stocks already on the list, not only new listings
    const tr = tvOk ? tvBy.get(code) : null;
    if (tr) { const m = mapSector(tr);
      if (m.s !== e.s || !!m.r !== !!e.r) { report.resectored.push({ tk, from: e.s, to: m.s }); e.s = m.s; if (m.r) e.r = true; else delete e.r; }
      if (tr.industry && e.ind !== tr.industry) e.ind = tr.industry; }
    if (tvOk && saOk) {
      const listed = tvBy.has(code) || sa.has(code);
      if (!listed && !e.gone) { e.gone = today; report.gone.push(tk); }
      else if (listed && e.gone) { delete e.gone; report.back.push(tk); }
    }
    stocks[tk] = e;
  }
  // new candidates — only when both sources answered in full
  const cands = [];
  if (tvOk && (saOk || confirmed)) {
    const okd = code => saOk ? sa.has(code) : confirmed.has(code);
    for (const r of tvStocks) {
      const tk = r.code + '.SR';
      if (baseSet.has(tk) || stocks[tk]) continue;
      if (/^9/.test(r.code) && !nomu) { report.nomuSkipped++; continue; }
      const m = mapSector(r);
      if (!okd(r.code) && !(m.r && saOk)) { report.unconfirmed.push(tk); continue; }
      cands.push({ tk, e: { n: r.name || (saOk && (sa.get(r.code) || {}).name) || r.code, s: m.s, ...(m.r ? { r: true } : {}), ind: r.industry || null, first: today } });
    }
    if (cands.length > MAX_ADDS) report.tooMany = cands.length;
    else for (const c of cands) { stocks[c.tk] = c.e; report.added.push({ tk: c.tk, n: c.e.n, s: c.e.s }); }
    if (saOk) for (const tk of [...baseSet].sort()) { const code = tk.slice(0, 4); if (!tvBy.has(code) && !sa.has(code)) report.notListed.push(tk); }
  }
  const notListed = {};
  if (tvOk && saOk) for (const tk of report.notListed) notListed[tk] = (prev && prev.notListed && prev.notListed[tk]) || today;
  else if (prev && prev.notListed) Object.assign(notListed, prev.notListed);
  const sorted = Object.fromEntries(Object.keys(stocks).sort().map(k => [k, stocks[k]]));
  const core = { stocks: sorted, notListed };
  const prevCore = prev ? { stocks: prev.stocks || {}, notListed: prev.notListed || {} } : null;
  report.changed = !prevCore || JSON.stringify(core) !== JSON.stringify(prevCore);
  const uni = { v: UNIVERSE_V, src: 'TradingView (ksa scanner) + StockAnalysis (Tadawul list)',
    updated: report.changed ? today : (prev && prev.updated) || today,
    checked: tvOk && (saOk || confirmed) ? today : (prev && prev.checked) || null,
    counts: { tv: tvOk ? tvStocks.length : (prev && prev.counts && prev.counts.tv) || null, sa: saOk ? sa.size : (prev && prev.counts && prev.counts.sa) || null,
              added: Object.keys(sorted).length, nomuSkipped: tvOk && saOk ? report.nomuSkipped : (prev && prev.counts && prev.counts.nomuSkipped) || 0 },
    stocks: sorted, notListed };
  return { uni, report };
}

// Tickers the data jobs must cover (every entry, gone ones too — the delisting clock handles those).
export function universeTickers(u) { return u && u.v === UNIVERSE_V && u.stocks ? Object.keys(u.stocks).filter(t => /^\d{4}\.SR$/.test(t)) : []; }
export function universeSectors(u) { const o = {}; for (const t of universeTickers(u)) o[t] = u.stocks[t].s; return o; }

// One stock per line → small git diffs.
export function formatUniverse(u) {
  const head = { v: u.v, src: u.src, updated: u.updated, checked: u.checked, counts: u.counts };
  const lines = Object.keys(u.stocks).map(k => `    ${JSON.stringify(k)}: ${JSON.stringify(u.stocks[k])}`);
  const nl = Object.keys(u.notListed || {}).map(k => `    ${JSON.stringify(k)}: ${JSON.stringify(u.notListed[k])}`);
  return '{\n' + Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n') +
    `\n  "stocks": {${lines.length ? '\n' + lines.join(',\n') + '\n  ' : ''}},\n  "notListed": {${nl.length ? '\n' + nl.join(',\n') + '\n  ' : ''}}\n}\n`;
}
