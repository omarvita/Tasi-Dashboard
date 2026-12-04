#!/usr/bin/env node
// Quarterly GDP for the Buffett indicator — server side (scripts/fetch_market_data.mjs: IMF QNEA SDMX-JSON
// decoding by dimension ids, validation, merge with the previous snapshot = revisions + carry-forward on
// failure, IMF WEO DataMapper parsing) and page side (TASI_Dashboard.html: gdpForBuffett = sum of the last 4
// quarters known on a date with the 100-day publication lag, fallback order quarterly → World Bank annual →
// IMF WEO forecast → built-in table, revisions, texts). The REAL functions are extracted by name (brace-matched)
// and run in isolated vm contexts against the saved fixtures in tests/fixtures/ (the sandbox cannot reach the
// IMF). Run: node tests/gdp.test.mjs — also imported by tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
const FIX_Q = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'imf_qnea_sau.json'), 'utf8'));
const FIX_F = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'imf_weo_ngdp_sau.json'), 'utf8'));
const clone = o => JSON.parse(JSON.stringify(o));

function extractFrom(src, name, file) {
  const re = new RegExp(`(?:async )?function ${name}\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`function ${name} not found in ${file}`);
  let depth = 0;
  for (let i = src.indexOf('{', src.indexOf(')', m.index)); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = typeof expected === 'number' && typeof actual === 'number'
    ? Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected))
    : JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}

// ════════ SERVER: scripts/fetch_market_data.mjs ════════
const J = vm.createContext({ console, Math, Date, JSON, Number, Object, Array, String, Map, Set, RegExp, Error });
{
  for (const m of job.matchAll(/^const (?:GDPQ_\w+|GDPF_\w+|GDP_KEY_RE|gdpQIndex|gdpQKey) = [^\n]*$/gm)) vm.runInContext(m[0], J);
  vm.runInContext("const UA = { 'User-Agent': 'test' }; const fetchJSON = null;", J);
  for (const fn of ['parseImfQnea', 'validateGdpQ', 'mergeGdpQ', 'parseWeoNgdp', 'mergeGdpF', 'fetchGDPQuarterly', 'fetchGDPForecast'])
    vm.runInContext(extractFrom(job, fn, 'fetch_market_data.mjs'), J);
  vm.runInContext('globalThis.__S = { parseImfQnea, validateGdpQ, mergeGdpQ, parseWeoNgdp, mergeGdpF, fetchGDPQuarterly, fetchGDPForecast, GDPQ_URL, GDPF_URL, GDPQ_SERIES, GDPQ_SRC };', J);
}
const S = J.__S;
const PROBE = { '2025-Q1': 1198648000000, '2025-Q2': 1175941000000, '2025-Q3': 1191102000000, '2025-Q4': 1210139000000, '2026-Q1': 1273819000000 };
const WB = JSON.parse(readFileSync(join(ROOT, 'data', 'market_snapshot.json'), 'utf8')).gdp || {};

// 1. SDMX-JSON decoding picks THE series (B1GQ · V · NSA · XDC · Q) by dimension ids
const Q = S.parseImfQnea(clone(FIX_Q));
{
  const ks = Object.keys(Q);
  eq([ks.length, ks[0], ks[ks.length - 1]], [65, '2010-Q1', '2026-Q1'], 'decode: 65 quarters 2010-Q1 → 2026-Q1, oldest first');
  eq(ks.slice(-5).map(k => Q[k]), Object.values(PROBE), 'decode: the five probe quarters 2025-Q1…2026-Q1 exactly (strings → numbers)');
  eq(Object.values(Q).every(v => Number.isInteger(v) && v > 1e11), true, 'decode: every value an integer SAR amount');
  // the fixture also carries USD, seasonally adjusted, constant-price and consumption series — none may leak in
  const s = FIX_Q.dataSets[0].series['0:1:1:1:1:0'];
  eq(+s.observations['64'][0], PROBE['2026-Q1'], 'fixture sanity: series key 0:1:1:1:1:0 is B1GQ/V/NSA/XDC');
}
// 2. decoded by ids, not positions: reorder every dimension's values and remap the keys → same result
{
  const f = clone(FIX_Q), dims = f.structure.dimensions.series;
  const perm = dims.map(d => d.values.map((_, i) => d.values.length - 1 - i));       // reverse each value list
  dims.forEach((d, n) => { d.values = d.values.slice().reverse(); });
  const ser = {};
  for (const [k, v] of Object.entries(f.dataSets[0].series)) ser[k.split(':').map((x, n) => perm[n][+x]).join(':')] = v;
  f.dataSets[0].series = ser;
  eq(S.parseImfQnea(f), Q, 'decode: value order reversed in every dimension (keys remapped) → identical quarters');
  const g = clone(FIX_Q);                       // observation dimension values in a different order
  const tv = g.structure.dimensions.observation[0].values, n = tv.length;
  g.structure.dimensions.observation[0].values = tv.slice().reverse();
  for (const s of Object.values(g.dataSets[0].series)) { const o = {}; for (const [k, v] of Object.entries(s.observations)) o[String(n - 1 - +k)] = v; s.observations = o; }
  eq(S.parseImfQnea(g), Q, 'decode: time periods listed newest first → identical quarters, still sorted oldest first');
  const z = clone(FIX_Q), ents = Object.entries(z.dataSets[0].series);
  z.dataSets[0].series = Object.fromEntries([...ents.slice(1), ents[0]]);           // THE series listed last
  eq(S.parseImfQnea(z), Q, 'decode: wanted series listed after the USD / SA / constant-price / consumption ones → still picked');
  for (let k = 1; k < ents.length; k++) {
    const only = clone(FIX_Q); only.dataSets[0].series = { [ents[k][0]]: ents[k][1] };
    eq(S.parseImfQnea(only), null, `decode: reply without the wanted series (only ${ents[k][0]}) → null, never a look-alike`);
  }
  const pq = clone(FIX_Q); pq.structure.dimensions.observation[0].values.forEach(v => { v.id = v.id.replace('-', ''); });
  eq(S.parseImfQnea(pq), Q, "decode: period ids written '2025Q1' → stored as '2025-Q1'");
  const w = { data: { dataSets: clone(FIX_Q.dataSets), structures: [clone(FIX_Q.structure)] }, meta: {} };
  eq(S.parseImfQnea(w), Q, 'decode: SDMX-JSON 2.0 wrapper {data:{dataSets, structures:[…]}} → identical');
  const x = clone(FIX_Q); x.structure.dimensions.series[3].values = x.structure.dimensions.series[3].values.filter(v => v.id !== 'NSA');
  eq(S.parseImfQnea(x), null, 'decode: NSA not in the reply → null (never another series instead)');
  const y = clone(FIX_Q); y.structure.dimensions.series = y.structure.dimensions.series.filter(d => d.id !== 'PRICE_TYPE');
  eq(S.parseImfQnea(y), null, 'decode: PRICE_TYPE dimension missing → null');
  eq([S.parseImfQnea(null), S.parseImfQnea({}), S.parseImfQnea({ dataSets: [], structure: {} })], [null, null, null], 'decode: junk → null');
}
// 3. UNIT_MULT only when the raw figures are implausible and the scaled ones fit
{
  const f = clone(FIX_Q);
  for (const s of Object.values(f.dataSets[0].series)) for (const o of Object.values(s.observations)) o[0] = String(+o[0] / 1e6);
  eq(S.parseImfQnea(f), null, 'units: figures in millions without UNIT_MULT → rejected (not a Saudi quarter)');
  f.structure.attributes.series[0].values = [{ id: '6', name: 'Millions' }];
  eq(S.parseImfQnea(f), Q, 'units: figures in millions with UNIT_MULT 6 → scaled back to SAR');
  const g = clone(FIX_Q); g.structure.attributes.series[0].values = [{ id: '6', name: 'Millions' }];
  eq(S.parseImfQnea(g), Q, 'units: UNIT_MULT 6 on figures that are already SAR → not applied');
}
// 4. validation
{
  const v = S.validateGdpQ(Q, WB);
  eq([v.ok, v.gaps.length, v.check.length >= 10], [true, 0, true], 'validate: fixture passes, no gaps, ≥ 10 calendar years cross-checked vs World Bank');
  const few = {}; Object.keys(Q).slice(-7).forEach(k => { few[k] = Q[k]; });
  eq(S.validateGdpQ(few, WB).ok, false, 'validate: 7 quarters → rejected (≥ 8 needed)');
  const gap = { ...Q }; delete gap['2024-Q3']; delete gap['2024-Q4'];
  const vg = S.validateGdpQ(gap, WB);
  eq([vg.ok, vg.gaps], [true, ['2024-Q3…2024-Q4']], 'validate: a gap is reported but the series kept as-is');
  const saar = {}; for (const [k, x] of Object.entries(Q)) saar[k] = x * 4;
  eq(S.validateGdpQ(saar, WB).ok, false, 'validate: an annualised (×4) series contradicts the World Bank years → rejected');
  eq(S.validateGdpQ(saar, null).ok, true, 'validate: without World Bank years only the per-quarter range is checked');
  const neg = { ...Q, '2026-Q1': 0 };
  eq(S.validateGdpQ(neg, WB).ok, false, 'validate: a zero / non-positive quarter → rejected');
}
// 5. merge with the previous snapshot: carry on failure, revisions replace, nothing lost
{
  const NOW = Date.UTC(2026, 11, 4);
  const first = S.mergeGdpQ(null, Q, NOW);
  eq([first.block.src, first.block.series, first.block.fetched, first.added, first.revised], ['IMF QNEA (GASTAT)', 'SAU.B1GQ.V.NSA.XDC.Q', NOW, 65, 0], 'merge: first run → block with src / series / fetched, 65 added');
  eq(S.mergeGdpQ(first.block, null, NOW + 1).block === first.block, true, 'merge: fetch failed → previous block carried forward unchanged (same object, same fetched)');
  eq(S.mergeGdpQ(null, null).block, null, 'merge: nothing before and nothing now → null');
  const fresh = {}; for (const k of Object.keys(Q).slice(-12)) fresh[k] = Q[k];      // IMF reply shorter this time
  fresh['2026-Q1'] = 1280000000000;                                                   // revised
  fresh['2026-Q2'] = 1301000000000;                                                   // new quarter
  const m2 = S.mergeGdpQ(first.block, fresh, NOW + 2);
  eq([Object.keys(m2.block.q).length, m2.added, m2.revised], [66, 1, 1], 'merge: shorter reply keeps every older quarter; 1 new, 1 revised');
  eq([m2.block.q['2010-Q1'], m2.block.q['2026-Q1'], m2.block.q['2026-Q2'], m2.block.fetched], [Q['2010-Q1'], 1280000000000, 1301000000000, NOW + 2], 'merge: revision replaces, new quarter appended, fetched updated');
  eq(Object.keys(m2.block.q).slice(-3), ['2025-Q4', '2026-Q1', '2026-Q2'], 'merge: quarters stay oldest → newest');
  const junk = S.mergeGdpQ({ q: { 'x': 5, '2020-Q5': 1e12, '2020-Q1': -1, ...{ '2019-Q4': 9e11 } } }, { '2020-Q2': 8e11 }, NOW);
  eq(Object.keys(junk.block.q), ['2019-Q4', '2020-Q2'], 'merge: malformed keys / non-positive values in an old block are dropped');
}
// 6–7. IMF WEO (DataMapper NGDP, billions)
{
  const F = S.parseWeoNgdp(clone(FIX_F));
  eq([F[2026], F[2031], F[2000], F[1999]], [5040648000000, 6301877000000, Math.round(FIX_F.values.NGDP.SAU[2000] * 1e9), undefined], 'WEO: billions → SAR, years from 2000');
  eq(S.parseWeoNgdp({ values: { NGDP: { SAU: { 2024: 4.7, 2025: 4.8, 2026: 5.0, 2027: 5.2, 2028: 5.4 } } } }), null, 'WEO: trillions instead of billions (units) → null');
  eq([S.parseWeoNgdp(null), S.parseWeoNgdp({ values: {} }), S.parseWeoNgdp({ values: { NGDP: { SAU: { 2026: 5000 } } } })], [null, null, null], 'WEO: junk / too few years → null');
  const usd = S.parseWeoNgdp({ values: { NGDPD: { SAU: { 2022: 1239, 2023: 1219, 2024: 1254, 2025: 1277, 2026: 1389 } } } }, 'NGDPD', 3.75);
  eq([usd && usd[2025], usd && usd[2026]], [Math.round(1277 * 3.75 * 1e9), Math.round(1389 * 3.75 * 1e9)], 'WEO NGDPD (US$ bn) × 3.75 peg → SAR');
  const b1 = S.mergeGdpF(null, F, 1);
  eq([b1.block.src, Object.keys(b1.block.y).length, b1.changed], ['IMF WEO', Object.keys(F).length, Object.keys(F).length], 'WEO merge: first block');
  eq(S.mergeGdpF(b1.block, null, 2).block === b1.block, true, 'WEO merge: fetch failed → previous block carried forward');
  const b2 = S.mergeGdpF(b1.block, { 2026: 5100000000000, 2032: 6600000000000 }, 3);
  eq([b2.block.y[2026], b2.block.y[2032], b2.block.y[2000], b2.changed, b2.block.fetched], [5100000000000, 6600000000000, F[2000], 2, 3], 'WEO merge: new vintage replaces, adds, keeps the rest');
}
// 8–9. fetchers with an injected getter: URL + Accept header, failures → null (caller carries)
{
  const calls = [];
  const okGet = async (url, headers, tries, ms) => { calls.push({ url, headers, tries, ms }); return url.includes('QNEA') ? clone(FIX_Q) : clone(FIX_F); };
  const q = await S.fetchGDPQuarterly(okGet, WB);
  eq([Object.keys(q).length, calls[0].url, calls[0].headers.Accept], [65, 'https://api.imf.org/external/sdmx/2.1/data/QNEA/SAU..?startPeriod=2010', 'application/json'], 'fetch quarterly: verified IMF URL, JSON requested, 65 quarters');
  const f = await S.fetchGDPForecast(okGet);
  eq([f[2026], calls[1].url], [5040648000000, 'https://www.imf.org/external/datamapper/api/v1/NGDP/SAU'], 'fetch forecast: DataMapper URL');
  const quiet = console.warn; console.warn = () => {};
  try {
    eq(await S.fetchGDPQuarterly(async () => { throw new Error('HTTP 503'); }, WB), null, 'fetch quarterly: network error → null');
    eq(await S.fetchGDPQuarterly(async () => ({ hello: 1 }), WB), null, 'fetch quarterly: unexpected reply → null');
    const saarFix = clone(FIX_Q); for (const s of Object.values(saarFix.dataSets[0].series)) for (const o of Object.values(s.observations)) o[0] = String(+o[0] * 4);
    eq(await S.fetchGDPQuarterly(async () => saarFix, WB), null, 'fetch quarterly: fails the World Bank cross-check → null');
    eq(await S.fetchGDPForecast(async () => { throw new Error('timeout'); }), null, 'fetch forecast: error → null');
  } finally { console.warn = quiet; }
}

// ════════ PAGE: TASI_Dashboard.html ════════
function makePage() {
  const P = vm.createContext({ console, Math, Date, JSON, Number, Object, Array, String, Map, Set, RegExp, isFinite });
  for (const re of [/^const SAUDI_GDP_BY_YEAR = \{[\s\S]*?\};/m, /^const _GDP = \{[\s\S]*?\};/m, /^const _GDPQ_LAG_MS = [^\n]+$/m, /^const _GDPQ_STALE_MS = [^\n]+$/m, /^const _GDPQ_SRC_TXT = [^\n]+$/m]) {
    const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`); vm.runInContext(m[0], P);
  }
  for (const fn of ['_gdpAnnualAt', 'gdpAt', '_gdpQAt', 'gdpForBuffett', '_gdpInfoTxt', '_gdpYears', '_gdpRebuildAnnual', 'applyGdpFromSnapshot'])
    vm.runInContext(extractFrom(html, fn, 'TASI_Dashboard.html'), P);
  vm.runInContext(`let SAUDI_GDP_INFO = gdpForBuffett(Date.now()); let SAUDI_GDP_SAR = SAUDI_GDP_INFO.value;
    globalThis.__P = { gdpForBuffett, gdpAt, applyGdpFromSnapshot, _gdpInfoTxt, T: SAUDI_GDP_BY_YEAR, G: _GDP, now: () => ({ info: SAUDI_GDP_INFO, sar: SAUDI_GDP_SAR }) };`, P);
  return P.__P;
}
const DAY = 864e5, LAG = 100 * DAY;
const qEnd = k => { const y = +k.slice(0, 4), n = +k.slice(6); return Date.UTC(y, n * 3, 0); };
const blockQ = S.mergeGdpQ(null, Q, Date.UTC(2026, 11, 4)).block;            // what the data job writes
const blockF = S.mergeGdpF(null, S.parseWeoNgdp(clone(FIX_F)), Date.UTC(2026, 11, 4)).block;
const TODAY = Date.UTC(2026, 11, 4, 9);
const sum = ks => ks.reduce((s, k) => s + Q[k], 0);

// 10. TTM sum of the last 4 consecutive known quarters
{
  const p = makePage();
  const n = p.applyGdpFromSnapshot(WB, blockQ, blockF);
  eq(n > 65, true, 'page: applying gdp + gdpQ + gdpF reports the changes (65 quarters + annual years)');
  const g = p.gdpForBuffett(TODAY);
  eq([g.value, g.basis, g.label, g.q0, g.q1], [4851001000000, 'ttm4q', '4 quarters to Q1 2026', '2025-Q2', '2026-Q1'], 'TTM today = 2025-Q2 … 2026-Q1 = SAR 4.851 tn');
  eq(g.value, sum(['2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1']), 'TTM = plain sum of the four quarters');
  eq([p.now().sar, p.now().info.basis], [4851001000000, 'ttm4q'], 'SAUDI_GDP_SAR / SAUDI_GDP_INFO refreshed on apply (live tile)');
  eq(p._gdpInfoTxt(g), 'GDP: last 4 quarters to Q1 2026, SAR 4.85 tn — IMF Quarterly National Accounts (source: GASTAT); a quarter counts from 100 days after it ends', 'tooltip text: basis, value, source + attribution, lag');
  eq(+(2840306266034 / g.value * 100).toFixed(1), 58.6, 'Buffett ex-Aramco with today\'s cap 2.840 tn: 58.6% (was 54.5% with the typed-in 5.208 tn)');
}
// 11. publication lag: a quarter is never used before quarter end + 100 days
{
  const p = makePage(); p.applyGdpFromSnapshot(WB, blockQ, blockF);
  const end = qEnd('2026-Q1');
  eq(p.gdpForBuffett(end + LAG - 1).q1, '2025-Q4', '1 ms before 31 Mar 2026 + 100 d: still 4 quarters to Q4 2025');
  eq(p.gdpForBuffett(end + LAG - 1).value, sum(['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4']), '… = calendar 2025 (SAR 4.776 tn)');
  eq(p.gdpForBuffett(end + LAG).q1, '2026-Q1', 'from 9 Jul 2026 (quarter end + 100 d): Q1 2026 counts');
  eq(new Date(end + LAG).toISOString().slice(0, 10), '2026-07-09', 'Q1 2026 availability day = 2026-07-09');
  let bad = 0, checked = 0;
  const ks = Object.keys(Q);
  for (let i = 3; i < ks.length; i++) {
    const t = qEnd(ks[i]) + LAG;
    const before = p.gdpForBuffett(t - 1), at = p.gdpForBuffett(t);
    checked++;
    if (at.q1 !== ks[i] || (before.basis === 'ttm4q' && before.q1 >= ks[i])) bad++;
    // brute force: the latest quarter known at t − 1 ms ends at least 100 days earlier
    if (before.basis === 'ttm4q' && qEnd(before.q1) + LAG > t - 1) bad++;
  }
  eq([bad, checked], [0, 62], 'every quarter 2010-Q4…2026-Q1: unused 1 ms before its quarter end + 100 d, used from then on');
  eq(p.gdpForBuffett(qEnd('2010-Q4') + LAG - 1).basis, 'annual', 'before 4 quarters are known → annual fallback');
}
// 12. fallback order: quarterly → World Bank annual → IMF WEO forecast → built-in table
{
  const p0 = makePage();                       // no snapshot at all: built-in table, 2026 = typed-in forecast
  const g0 = p0.gdpForBuffett(TODAY);
  eq([g0.value, g0.basis, g0.label, g0.src], [5.208e12, 'forecast', '2026 annual GDP', 'built-in table (forecast)'], 'no data: built-in table, 2026 typed-in IMF forecast, basis forecast');
  eq(p0.gdpForBuffett(Date.UTC(2023, 6, 1)).basis, 'annual', 'no data: a past year of the built-in table is an actual');
  const p1 = makePage(); p1.applyGdpFromSnapshot(WB, null, null);   // World Bank only (the pre-2026-12 snapshot)
  const g1 = p1.gdpForBuffett(Date.UTC(2025, 6, 1));
  eq([g1.value, g1.basis, g1.src], [WB[2025], 'annual', 'World Bank'], 'World Bank only: mid-2025 = the World Bank 2025 actual');
  const g1b = p1.gdpForBuffett(TODAY);
  eq([g1b.value, g1b.basis, /no quarterly GDP/.test(g1b.why)], [5.208e12, 'forecast', true], 'World Bank only: after mid-2026 the built-in 2026 forecast (clamped), why = no quarterly GDP');
  const p2 = makePage(); p2.applyGdpFromSnapshot(WB, null, blockF); // + IMF WEO
  const F = blockF.y, a26 = Date.UTC(2026, 6, 1), a27 = Date.UTC(2027, 6, 1), w = (TODAY - a26) / (a27 - a26);
  const g2 = p2.gdpForBuffett(TODAY);
  eq([g2.value, g2.basis, g2.label, g2.src], [F[2026] + (F[2027] - F[2026]) * w, 'forecast', 'annual GDP 2026–2027, interpolated', 'IMF WEO (forecast)'], 'no quarters: IMF WEO replaces the typed-in 2026 forecast (interpolated 2026–2027)');
  eq(p2.gdpForBuffett(Date.UTC(2024, 6, 1)).value, WB[2024], 'World Bank actual beats the IMF WEO figure for the same year');
  const g2c = p2.gdpForBuffett(Date.UTC(2026, 0, 1));
  eq([g2c.basis, g2c.src], ['forecast', 'World Bank / IMF WEO (forecast)'], 'between a World Bank year and a WEO year: both sources named, basis forecast');
  eq(p2.T[2026], F[2026], 'effective annual table: 2026 now from IMF WEO (built-in 5.208 tn kept only as offline fallback)');
  eq(p2.G.seed[2026], 5.208e12, '… the built-in seed itself is untouched');
  const p3 = makePage(); p3.applyGdpFromSnapshot(WB, blockQ, blockF);
  eq(p3.gdpForBuffett(TODAY, { quarterly: false }).basis, 'forecast', 'opts.quarterly === false forces the annual path');
  // a quarter missing → annual, with the reason
  const gapQ = { ...blockQ, q: { ...blockQ.q } }; delete gapQ.q['2025-Q3'];
  const p4 = makePage(); p4.applyGdpFromSnapshot(WB, gapQ, blockF);
  const g4 = p4.gdpForBuffett(TODAY);
  eq([g4.basis, g4.why], ['forecast', 'a quarter missing before 2026-Q1'], 'gap in the last 4 quarters → annual fallback, why says so');
  eq(p4.gdpForBuffett(qEnd('2025-Q2') + LAG + DAY).basis, 'ttm4q', '… earlier dates with 4 consecutive quarters still use them');
  eq(p4.now().info.basis !== 'ttm4q', true, 'live info reports the fallback (the tile then shows the basis)');
  // stale feed: the latest known quarter far in the past → annual
  const g5 = p3.gdpForBuffett(qEnd('2026-Q1') + 401 * DAY);
  eq([g5.basis !== 'ttm4q', g5.why], [true, 'latest quarter (2026-Q1) too old'], 'latest quarter > 400 days old → annual fallback (feed stopped)');
  eq(p3.gdpForBuffett(qEnd('2026-Q1') + 399 * DAY).basis, 'ttm4q', '… 399 days old still counts');
  eq(/quarterly GDP not used: a quarter missing/.test(p4._gdpInfoTxt(g4)), true, 'fallback text names the reason');
}
// 13. revisions on the page: newer value replaces, nothing lost, no-op when identical
{
  const p = makePage(); p.applyGdpFromSnapshot(WB, blockQ, blockF);
  eq(p.applyGdpFromSnapshot(WB, blockQ, blockF), 0, 'same snapshot again → 0 changes (no history rebuild)');
  const rev = { ...blockQ, q: { '2026-Q1': 1280000000000 } };       // a later snapshot carrying only a revision
  eq(p.applyGdpFromSnapshot(null, rev, null), 1, 'revised quarter → 1 change');
  const g = p.gdpForBuffett(TODAY);
  eq(g.value, sum(['2025-Q2', '2025-Q3', '2025-Q4']) + 1280000000000, 'TTM uses the revised quarter; the other quarters were kept');
  eq(p.gdpForBuffett(Date.UTC(2015, 0, 1)).basis, 'ttm4q', 'old quarters from the earlier snapshot still there');
  const add = { q: { '2026-Q2': 1301000000000 } };
  eq(p.applyGdpFromSnapshot(null, add, null), 1, 'a new quarter → 1 change');
  eq(p.gdpForBuffett(qEnd('2026-Q2') + LAG).q1, '2026-Q2', 'new quarter used from its quarter end + 100 days');
  eq(p.gdpForBuffett(qEnd('2026-Q2') + LAG - 1).q1, '2026-Q1', '… and not 1 ms before (30 Jun + 100 d = 8 Oct 2026)');
  eq(p.gdpForBuffett(TODAY).q1, '2026-Q2', 'today (4 Dec, past 8 Oct) the newly published quarter counts at once');
}
// existing interface kept: gdpAt + applyGdpFromSnapshot(gdp) count
{
  const p = makePage();
  eq(p.gdpAt(Date.UTC(2024, 6, 1)), 4.641e12, 'gdpAt (annual path) unchanged for the built-in table');
  eq(p.applyGdpFromSnapshot({ 2024: 4.7e12, 2027: 5.5e12 }), 2, 'applyGdpFromSnapshot(gdp) alone: 2 years changed, as before');
  eq(p.applyGdpFromSnapshot(null, null, null), 0, 'all null → 0');
  eq(p.applyGdpFromSnapshot(null, { q: { bad: 1, '2026-Q9': 5 } }, { y: { x: 1 } }), 0, 'malformed quarter keys / years ignored');
}

console.log(`gdp tests: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
