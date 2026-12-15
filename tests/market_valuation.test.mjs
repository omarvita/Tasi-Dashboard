#!/usr/bin/env node
// Unit tests for the Market Valuation history (TASI_Dashboard.html): _buildMktValHistory (market days,
// last-close fill ≤ _MKT_FILL_DAYS, 52-week rule, breadth ties), parity with an independent brute-force
// reference on a random market with holes, and the honesty helpers (_mktHistStats, _mktSinceTxt,
// _mktHistNote, _mpeSyncRanges, _axDateAfterBuild). The REAL functions are extracted by name
// (brace-matched) and run in an isolated vm context. Run: node tests/market_valuation.test.mjs — also
// imported at the end of tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
function extractFunction(name) {
  const re = new RegExp(`(?:async )?function ${name.replace(/\$/g, '\\$')}\\(`);
  const m = re.exec(html);
  if (!m) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', html.indexOf(')', m.index)); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(m.index, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
// Fake DOM elements for the range buttons / notes.
const els = {};
const fakeEl = id => (els[id] = els[id] || { id, style: {}, disabled: false, title: '', textContent: '' });
const ctx = vm.createContext({ console, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, isFinite, isNaN, parseFloat, Float64Array, Int32Array, Infinity,
  localStorage: { getItem: () => null }, document: { getElementById: fakeEl }, window: { innerWidth: 390 } });
for (const re of [/^const _MKT_(?:Q_LAG|A_LAG|STALE)_MS = [^;\n]+;/gm]) for (const m of html.matchAll(re)) vm.runInContext(m[0], ctx);
for (const re of [/^const _MKT_MIN_COV = [^;\n]+;/m, /^const _MKT_CPI = [^;\n]+;/m, /^const _MKT_FILL_DAYS = [^;\n]+;/m, /^const SAUDI_RF = [^;\n]+;/m,
                  /^const SAUDI_GDP_BY_YEAR = \{[\s\S]*?\};/m, /^const _clamp01 = [^;\n]+;/m, /^const _MKT_MON = [^;\n]+;/m,
                  /^const _MPE_RANGES = [^;\n]+;/m, /^let _mktValHistCache = [^;\n]+;/m, /^let _mpeRange = [^;\n]+;/m, /^let _mpeCurve = [^;\n]+;/m,
                  /^const _GDP = \{[\s\S]*?\};/m, /^const _GDPQ_LAG_MS = [^\n]+$/m, /^const _GDPQ_STALE_MS = [^\n]+$/m, /^const _GDPQ_SRC_TXT = [^\n]+$/m,
                  /^let _rates = null;$/m, /^const _RF_SPREAD = [^;\n]+;/m, /^const _riyadhISO = [^\n]+$/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found`); vm.runInContext(m[0], ctx);
}
vm.runInContext("let allData = []; let _stmtCache = {}; let _corpEv = {}; let _mktValIndicator = 'pe';", ctx);
for (const fn of ['_rfManual', '_ratesApply', '_rateValueAt', '_rfMarketAt', '_mktRiskFreeAt', '_rfKey', '_mktRiskFree', '_gdpAnnualAt', 'gdpAt', '_gdpQAt', 'gdpForBuffett', '_gdpInfoTxt', '_gdpHistTxt', '_gdpYears', '_gdpRebuildAnnual', 'applyGdpFromSnapshot', '_mktPEEligible', '_mktPEFinalize', '_asof', '_stmtTimeline', '_shareFactorTimeline', '_mktScorePart',
  '_computeOverallScore', '_computeTrendScore', '_buildMktValHistory', '_mktValHist', '_mktHistStats', '_mktMonTxt', '_mktHistKey', '_mktSinceTxt',
  '_mktHistNote', '_mpeRangeDays', '_mpeStyleRanges', '_mpeSyncRanges', '_axDateAfterBuild']) vm.runInContext(extractFunction(fn), ctx);
vm.runInContext('let SAUDI_GDP_INFO = gdpForBuffett(Date.now()); let SAUDI_GDP_SAR = SAUDI_GDP_INFO.value;', ctx);
vm.runInContext(`globalThis.__set = (data) => { allData = data; _stmtCache = {}; _corpEv = {}; _mktValHistCache = null; };
  globalThis.__ind = (k) => { _mktValIndicator = k; }; globalThis.__range = (r) => { if (r) _mpeRange = r; return _mpeRange; };`, ctx);
const G = n => vm.runInContext(n, ctx);
const build = data => { G('__set')(data); return G('_buildMktValHistory')(); };

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = typeof expected === 'number' && typeof actual === 'number'
    ? Math.abs(actual - expected) < 1e-9 || Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12) < 1e-9
    : JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else { failed++; console.error(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}

// ── synthetic market helpers ──────────────────────────────────────────────────────────────────────
const DAY = 864e5;
const T0 = Date.UTC(2023, 0, 1);
// Tadawul trading days (Sun–Thu) from T0, timestamps in SECONDS at 07:00 UTC like Yahoo's daily bars.
function tradingDays(n, start = T0) {
  const out = [];
  for (let t = start; out.length < n; t += DAY) { const wd = new Date(t).getUTCDay(); if (wd !== 5 && wd !== 6) out.push(t + 7 * 36e5); }
  return out.map(t => t / 1000);
}
const iso = s => new Date(s * 1000).toISOString().slice(0, 10);
// stock: constant fundamentals — annual net income / revenue / equity for FY2021–FY2023 (all public
// before the price data starts → P/E known on every day).
function mkStock(i, ts, closeFn, o = {}) {
  const closes = ts.map((t, k) => closeFn(k, t));
  const ni = o.ni != null ? o.ni : 1e8 * (1 + (i % 5));
  const annual = { is: [], bs: [], cf: [] };
  for (const y of [2021, 2022]) {
    annual.is.push({ fiscal_date: `${y}-12-31`, net_income: ni, revenue: ni * 8 });
    annual.bs.push({ fiscal_date: `${y}-12-31`, total_equity: ni * 12 });
    annual.cf.push({ fiscal_date: `${y}-12-31`, dividends_paid: -ni * 0.5 });
  }
  return { ticker: o.tk || `${1000 + i}.SR`, sector: o.sector || 'Industrials', isReit: !!o.reit, price: closes[closes.length - 1] || 10,
    mktCap: o.mc != null ? o.mc : 1e9 * (1 + i), closes, timestamps: ts.slice(), rawTwelveData: { annual, quarterly: { is: [], bs: [], cf: [] } } };
}
const market = (n, days, closeFn) => { const ts = tradingDays(days); return Array.from({ length: n }, (_, i) => mkStock(i, ts, (k, t) => closeFn(i, k, t))); };
const drop = (s, ks) => { const keep = s.closes.map((_, k) => !ks.includes(k)); s.closes = s.closes.filter((_, k) => keep[k]); s.timestamps = s.timestamps.filter((_, k) => keep[k]); return s; };

// ════════ 1. a stock without a close on a market day keeps its last close (≤ 7 days) ════════
{
  const base = market(25, 60, (i, k) => 10 + i * 0.1 + k * 0.01);
  const H0 = build(base);
  const D = iso(base[0].timestamps[30]);
  const ref = H0.get(D);
  eq(ref.pe > 0 && ref.peN, 25, 'baseline: P/E known for all 25 stocks on every day');
  const gap = market(25, 60, (i, k) => 10 + i * 0.1 + k * 0.01);
  // biggest stock (mc 25e9) misses day 30: it is filled with its day-29 close, so the day equals the
  // baseline computed with the day-29 close for that stock
  drop(gap[24], [30]);
  const H1 = build(gap);
  const p = H1.get(D);
  eq(p.peN, 25, 'missing close → stock still in the day\'s P/E basket (filled)');
  eq(p.earn, ref.earn, 'missing close → Σ earnings unchanged (no one-day dip)');
  const c29 = 10 + 24 * 0.1 + 29 * 0.01, c30 = 10 + 24 * 0.1 + 30 * 0.01;
  eq(p.peCap, ref.peCap - 25e9 * c30 / gap[24].price + 25e9 * c29 / gap[24].price, 'filled stock valued at its LAST close (the day before — no look-ahead)');
  eq(p.mcap, p.peCap, 'Buffett cap includes the filled stock too');
  // a 12-day gap: filled up to 7 calendar days after its last close, then left out
  const g2 = market(25, 60, (i, k) => 10 + i * 0.1);
  const ks = []; for (let k = 20; k < 30; k++) ks.push(k);
  drop(g2[24], ks);
  const H2 = build(g2);
  const last = Date.parse(iso(g2[0].timestamps[19]));
  let inside = 0, outside = 0;
  for (let k = 20; k < 30; k++) {
    const d = iso(g2[0].timestamps[k]), v = H2.get(d), age = (Date.parse(d) - last) / DAY;
    if (age <= 7) inside += v.peN === 25 ? 1 : 0; else outside += v.peN === 24 ? 1 : 0;
  }
  const nIn = [...Array(10).keys()].filter(j => (Date.parse(iso(g2[0].timestamps[20 + j])) - last) / DAY <= 7).length;
  eq([inside, outside], [nIn, 10 - nIn], 'gap: filled while the last close is ≤ 7 days old, left out after that');
}

// ════════ 2. days where fewer than half of the listed stocks have a close are not market days ════════
{
  const m = market(30, 40, (i, k) => 10 + i);
  const holeK = 15, hole = iso(m[0].timestamps[holeK]);
  for (let i = 3; i < 30; i++) drop(m[i], [holeK]);          // only 3 of 30 stocks traded that day
  const H = build(m);
  eq(H.has(hole), false, 'sparse day (3 of 30 stocks) → no history point at all (was a Buffett value ~0)');
  eq(H.has(iso(m[0].timestamps[holeK + 1])), true, 'the next normal day is there');
  const m2 = market(30, 40, (i, k) => 10 + i);
  for (let i = 15; i < 30; i++) drop(m2[i], [holeK]);        // exactly half traded → market day
  eq(build(m2).get(hole).peN, 30, 'half of the stocks traded → market day, the rest filled');
}

// ════════ 3. never filled past a stock's own last close (delisted / data ends) ════════
{
  const m = market(25, 50, (i, k) => 10 + i);
  const s = m[24]; s.closes = s.closes.slice(0, 40); s.timestamps = s.timestamps.slice(0, 40);
  const H = build(m);
  eq(H.get(iso(m[0].timestamps[39])).peN, 25, 'last own close day: in');
  eq(H.get(iso(m[0].timestamps[41])).peN, 24, 'after its last close: out (no fill beyond the price history)');
}

// ════════ 4. 52-week high/low needs 200 sessions (like the live tile); breadth ties ════════
{
  const H = build(market(25, 150, (i, k) => 10 + Math.sin(k / 7 + i)));
  eq([...H.values()].filter(v => v.hl52 != null).length, 0, '< 200 sessions → no 52-week high/low reading (was the stock\'s whole short life)');
  const H2 = build(market(25, 260, (i, k) => 10 + Math.sin(k / 7 + i)));
  const ts = tradingDays(260);
  eq(H2.get(iso(ts[198])).hl52, null, 'session 199: still no 52-week reading');
  eq(H2.get(iso(ts[199])).hl52 != null, true, 'session 200: 52-week reading starts');
  // closes equal to their average are NOT "above" (prefix sums drift just below the true average)
  const H3 = build(market(25, 260, () => 10.02));   // constant 10.02: prefix sums give an average of 10.019999999999982
  const v = H3.get(iso(ts[255]));
  eq([v.br50, v.br200], [0, 0], 'close equal to its 50/200-day average is not counted as above (rounding margin)');
}

// ════════ 5. parity with an independent brute-force reference (random market with holes) ════════
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ts = tradingDays(420, Date.UTC(2023, 5, 1));
  const data = [];
  for (let i = 0; i < 28; i++) {
    let px = 5 + rnd() * 50;
    const closes = ts.map(() => (px *= Math.exp((rnd() - 0.5) * 0.04)));
    const s = mkStock(i, ts, k => closes[k], { ni: (rnd() - 0.15) * 4e8, reit: i === 27, tk: i === 0 ? '2222.SR' : undefined });
    // quarterly statements with random gaps; annual FY2022/FY2023
    const q = [];
    for (let y = 2022; y <= 2024; y++) for (const md of ['03-31', '06-30', '09-30', '12-31']) if (rnd() > 0.12) q.push({ fiscal_date: `${y}-${md}`, net_income: (rnd() - 0.2) * 1e8, revenue: rnd() * 6e8 });
    s.rawTwelveData.quarterly.is = q.reverse();
    s.rawTwelveData.annual.is.push({ fiscal_date: '2023-12-31', net_income: (rnd() - 0.2) * 4e8, revenue: rnd() * 2e9 });
    s.rawTwelveData.quarterly.bs = q.filter(() => rnd() > 0.3).map(r => ({ fiscal_date: r.fiscal_date, total_equity: (rnd() - 0.05) * 3e9 }));
    // holes: random single days + one random 10-day gap + late listing / early end for some
    const holes = []; for (let k = 0; k < ts.length; k++) if (rnd() < 0.04) holes.push(k);
    if (i % 4 === 1) { const g = Math.floor(rnd() * 380); for (let k = g; k < g + 10; k++) holes.push(k); }
    drop(s, holes);
    if (i === 5) { s.closes = s.closes.slice(60); s.timestamps = s.timestamps.slice(60); }
    if (i === 6) { s.closes = s.closes.slice(0, 300); s.timestamps = s.timestamps.slice(0, 300); }
    s.price = s.closes[s.closes.length - 1];
    data.push(s);
  }
  // a market-wide hole: 3 days where only 5 stocks traded
  for (const k of [100, 101, 250]) for (let i = 5; i < 28; i++) { const d = iso(ts[k]); const j = data[i].timestamps.findIndex(t => iso(t) === d); if (j >= 0) { data[i].closes.splice(j, 1); data[i].timestamps.splice(j, 1); } }
  const H = build(data);
  // ── reference, written from the documented rules (no page code) ──
  const QL = 45 * DAY, AL = 90 * DAY, ST = 550 * DAY;
  const cands = (st, sheet, field, flow) => {
    const rows = k => ((st[k] && st[k][sheet]) || []).map(r => ({ p: Date.parse(r.fiscal_date), v: parseFloat(r[field]) })).filter(o => isFinite(o.v)).sort((a, b) => a.p - b.p);
    const q = rows('quarterly'), out = [];
    if (flow) { for (let i = 3; i < q.length; i++) { let ok = true; for (let j = i - 2; j <= i; j++) { const g = (q[j].p - q[j - 1].p) / DAY; if (g < 60 || g > 120) ok = false; } if (ok) out.push({ p: q[i].p, a: q[i].p + QL, v: q[i].v + q[i - 1].v + q[i - 2].v + q[i - 3].v, ann: 0 }); } }
    else for (const o of q) out.push({ p: o.p, a: o.p + QL, v: o.v, ann: 0 });
    for (const o of rows('annual')) out.push({ p: o.p, a: o.p + AL, v: o.v, ann: 1 });
    return out;
  };
  const inForce = (cs, t) => { let b = null; for (const c of cs) { if (c.a > t) continue; if (!b || c.p > b.p || (c.p === b.p && c.ann > b.ann)) b = c; } return b && t - b.p <= ST ? b.v : null; };
  const S = data.map(s => ({ s, d: s.timestamps.map(iso), ni: cands(s.rawTwelveData, 'is', 'net_income', true), rv: cands(s.rawTwelveData, 'is', 'revenue', true),
    eq: cands(s.rawTwelveData, 'bs', 'total_equity', false), dv: cands(s.rawTwelveData, 'cf', 'dividends_paid', true) }));
  const cnt = new Map(); for (const x of S) for (const d of x.d) cnt.set(d, (cnt.get(d) || 0) + 1);
  const days = [...cnt.keys()].sort();
  const mdays = days.filter(d => cnt.get(d) >= 0.5 * S.filter(x => x.d[0] <= d && d <= x.d[x.d.length - 1]).length);
  let mism = 0, checked = 0, filledDays = 0;
  const near = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)));
  for (const D of mdays) {
    const tD = Date.parse(D) + 7 * 36e5;
    let cov = 0, cap = 0, ni = 0, n = 0, all = 0, psC = 0, psM = 0, rv = 0, pbC = 0, pbM = 0, eqS = 0, refPE = 0, refAll = 0, v50 = 0, a50 = 0, filled = 0;
    for (const x of S) {
      const s = x.s, mc = s.mktCap, isA = s.ticker === '2222.SR', elig = !isA && !s.isReit;
      if (!isA && x.s.timestamps[0] * 1000 <= tD && tD <= x.s.timestamps[x.s.timestamps.length - 1] * 1000) { refAll += mc; if (elig) refPE += mc; }
      let k = -1; for (let j = 0; j < x.d.length && x.d[j] <= D; j++) k = j;
      if (k >= 0 && x.d[k] === D && k >= 49) { const avg = s.closes.slice(k - 49, k + 1).reduce((a, b) => a + b, 0) / 50; v50++; if (s.closes[k] > avg * (1 + 1e-9)) a50++; }
      if (isA || k < 0 || D > x.d[x.d.length - 1]) continue;
      const own = x.d[k] === D;
      if (!own && (Date.parse(D) - Date.parse(x.d[k])) / DAY > 7) continue;
      if (!own) filled++;
      const hmc = mc * s.closes[k] / s.price;
      all += hmc;
      if (elig) { const v = inForce(x.ni, tD); if (v != null) { cov += mc; cap += hmc; ni += v; n++; } }
      const r = inForce(x.rv, tD); if (r != null) { psC += mc; if (r > 0) { psM += hmc; rv += r; } }
      const e = inForce(x.eq, tD); if (e != null) { pbC += mc; if (e > 0) { pbM += hmc; eqS += e; } }
    }
    if (filled) filledDays++;
    const ok = refPE > 0 && cov / refPE >= 0.5 && n >= 20;
    const want = { pe: ok && ni > 0 ? cap / ni : null, earn: ok ? ni : null, mcap: all > 0 ? all : null,
      ps: refAll && psC / refAll >= 0.5 && rv > 0 ? psM / rv : null, pb: refAll && pbC / refAll >= 0.5 && eqS > 0 ? pbM / eqS : null, br50: v50 >= 20 ? a50 / v50 : null };
    const got = H.get(D);
    if (!got) { mism++; continue; }
    for (const f of Object.keys(want)) { checked++; if (!near(got[f], want[f])) { mism++; if (mism < 4) console.error('parity', D, f, got[f], want[f]); } }
  }
  eq(H.size, mdays.length, `parity: same market days (${mdays.length}; ${days.length - mdays.length} sparse days dropped)`);
  eq(filledDays > 50, true, `parity: the random market really exercises the fill (${filledDays} days with a filled stock)`);
  eq(mism, 0, `parity: P/E, Σearnings, Σcap, P/S, P/B, breadth identical to the brute-force reference (${checked} values)`);
}

// ════════ 6. history span helpers, captions and the start-date note ════════
{
  const ts = tradingDays(500, Date.UTC(2021, 11, 5));
  const m = Array.from({ length: 25 }, (_, i) => {
    const s = mkStock(i, ts, k => 10 + i + Math.sin(k / 9) * (k > 300 ? 3 : 1));
    s.rawTwelveData.annual.is = [{ fiscal_date: '2021-12-31', net_income: 1e8 * (1 + (i % 5)), revenue: 8e8 }];   // only FY2021 → public 31 Mar 2022
    s.rawTwelveData.annual.bs = []; s.rawTwelveData.annual.cf = [];
    return s;
  });
  G('__set')(m);
  const st = G('_mktHistStats')('pe');
  eq(new Date(st.first).toISOString().slice(0, 10), '2022-03-31', 'P/E history starts at FY2021 year end + 90 days (point-in-time), not at the first price day');
  eq(st.min <= st.max && st.n > 300, true, 'stats: min ≤ max, n counts the P/E days');
  eq(G('_mktSinceTxt')('pe'), `since Mar '22 · ${st.years.toFixed(1)} yrs`, 'caption: "since Mar \'22 · N yrs"');
  eq(G('_mktSinceTxt')('pe', 'long').startsWith('since Mar 2022'), true, 'caption long form');
  eq(G('_mktHistStats')('nope'), null, 'no such history → null');
  const note = G('_mktHistNote')('pe');
  eq(/31 Mar 2022/.test(note) && /look-ahead/.test(note) && /FY2021/.test(note) && /Dec 2021/.test(note), true, 'P/E note: start date, FY2021, look-ahead, first price month');
  eq(/hindsight/i.test(G('_mktHistNote')('overall')), true, 'Valuation Score note says its history line is a hindsight ranking');
  eq(/200 trading days/.test(G('_mktHistNote')('br200')), true, 'breadth-200 note: needs 200 trading days');
  eq(G('_mktMonTxt')(Date.UTC(2022, 2, 31), 'day'), '31 Mar 2022', 'date text (UTC)');
}

// ════════ 7. range buttons: redundant long ranges disabled, falls back to All ════════
{
  const sync = (years, range) => {
    const ts = tradingDays(Math.round(years * 365.25 * 5 / 7), Date.now() - years * 365.25 * DAY);
    G('__set')(market(25, ts.length, (i, k) => 10 + i).map((s, i) => { s.timestamps = ts.slice(); s.closes = ts.map(() => 10 + i); return s; }));
    G('__ind')('br50'); G('__range')(range);
    G('_mpeSyncRanges')();
    return { dis: ['3M', '6M', '1Y', '2Y', '5Y', '10Y', 'All'].filter(r => els['mpe-r-' + r.toLowerCase()].disabled), range: G('__range')(), note: els['mpe-span-note'].textContent };
  };
  const a = sync(4.7, '10Y');
  eq(a.dis, ['10Y'], '4.7-yr history: 10Y disabled (5Y already shows everything), All stays');
  eq(a.range, 'All', 'a selected redundant range falls back to All');
  eq(/^data from /.test(a.note), true, 'span note next to the buttons');
  eq(sync(1.5, '5Y').dis, ['5Y', '10Y'], '1.5-yr history: 5Y and 10Y disabled');
  eq(sync(1.5, '1Y').range, '1Y', 'a range shorter than the history is kept');
  eq(G('_mpeRangeDays')('2Y'), 730, 'range days');
}

// ════════ 8. x-axis ticks on calendar boundaries ════════
{
  const lab = []; for (let t = Date.UTC(2022, 2, 31); t <= Date.UTC(2026, 11, 2); t += DAY) if (![5, 6].includes(new Date(t).getUTCDay())) lab.push(new Date(t).toISOString().slice(0, 10));
  const f = G('_axDateAfterBuild')(lab);
  const sc = { ticks: lab.map((_, i) => ({ value: i })) };
  f(sc);
  eq(sc.ticks.map(t => lab[t.value]), ['2023-01-01', '2024-01-01', '2025-01-01', '2026-01-01'], '4.7-yr span → first trading day of each year');
  const q = lab.filter(d => d >= '2025-01-01');
  const sq = { ticks: q.map((_, i) => ({ value: i })) }; G('_axDateAfterBuild')(q)(sq);
  eq(sq.ticks.map(t => q[t.value].slice(0, 7)), ['2025-04', '2025-07', '2025-10', '2026-01', '2026-04', '2026-07', '2026-10'], '~2-yr span → quarter starts');
  eq(G('_axDateAfterBuild')(lab.slice(-60)), undefined, 'short span → unchanged (day labels)');
}

// ════════ 9. Buffett history: each day divides by the GDP KNOWN that day (last 4 quarters, 100-day lag) ════════
{
  // quarters 2023-Q3 … 2026-Q1 (synthetic, distinct values) → the first 4 consecutive quarters (2023-Q3…2024-Q2)
  // are known from 30 Jun 2024 + 100 d = 8 Oct 2024; earlier days fall back to annual GDP
  const q = {}; let k = 0;
  for (let y = 2023; y <= 2026; y++) for (let n = 1; n <= 4; n++) { if ((y === 2023 && n < 3) || (y === 2026 && n > 1)) continue; q[`${y}-Q${n}`] = 1.1e12 + (k++) * 1.7e10 + (n === 4 ? 3e10 : 0); }
  G('applyGdpFromSnapshot')(null, { src: 'test', q }, null);
  const ts = tradingDays(560, Date.UTC(2024, 5, 2));             // Jun 2024 → mid 2026
  const H = build(Array.from({ length: 25 }, (_, i) => mkStock(i, ts, kk => 10 + i * 0.3 + Math.sin(kk / 11 + i))));
  const LAG = 100 * DAY, qEnd = key => Date.UTC(+key.slice(0, 4), +key.slice(6) * 3, 0);
  const keys = Object.keys(q);
  // reference from the documented rule (no page code): latest 4 consecutive quarters with end + 100 d ≤ t
  const refAt = t => { const known = keys.filter(key => qEnd(key) + LAG <= t); if (known.length < 4) return null; const l4 = known.slice(-4); return l4.reduce((s2, key) => s2 + q[key], 0); };
  let mism = 0, nQ = 0, nA = 0, firstQ = null, switchOK = 0, switches = 0, prevG = null, prevD = null;
  for (const [d, v] of [...H.entries()].sort((a, b) => a[1].t - b[1].t)) {
    const want = refAt(v.t);
    if (want == null) { nA++; if (v.gdpBasis === 'ttm4q') mism++; continue; }
    nQ++; if (!firstQ) firstQ = d;
    if (v.gdpBasis !== 'ttm4q' || Math.abs(v.gdp - want) > 1e-3 || Math.abs(v.buffett - v.mcap / want) > 1e-12) mism++;
    if (prevG != null && v.gdp !== prevG) { switches++; if (keys.some(key => new Date(qEnd(key) + LAG).toISOString().slice(0, 10) <= d && new Date(qEnd(key) + LAG).toISOString().slice(0, 10) > prevD)) switchOK++; }
    prevG = v.gdp; prevD = d;
  }
  eq(mism, 0, `history: every day's GDP = the last 4 quarters public that day (brute-force reference, ${nQ} days) and buffett = mcap ÷ it`);
  eq(firstQ, '2024-10-08', 'history: quarterly GDP starts on 8 Oct 2024 (2024-Q2 end + 100 d), not before');
  eq([switches > 5, switchOK === switches], [true, true], `history: the GDP figure only steps on a quarter's 100-day mark (${switches} steps)`);
  eq(nA > 50, true, 'history: earlier days use the annual fallback');
  const note = G('_mktHistNote')('buffett');
  eq(/last 4 quarters public on that day/.test(note) && /100 days/.test(note) && /4 quarters to Q1 2026/.test(note) && /GASTAT/.test(note), true, 'Buffett note: basis, 100-day lag, last point\'s quarters, source');
  eq(new RegExp(`${nA} of ${nA + nQ} days use annual GDP`).test(note), true, 'Buffett note: says how many days fell back to annual GDP');
}

// ── Earnings-yield gap (ERP) uses the interest rate KNOWN EACH DAY (2026-12-15): US 10-yr of the last US day BEFORE that Riyadh
// day + 0.65 % Saudi spread; 5.5 % without rate data; fair values unaffected (they never read _mktRiskFreeAt) ──
{
  const base = market(25, 60, (i, k) => 10 + i * 0.1 + k * 0.01);
  const H0 = build(base);
  const days = [...H0.keys()].filter(d => H0.get(d).ey != null);
  eq(days.every(d => Math.abs(H0.get(d).erp - (H0.get(d).ey - 0.055)) < 1e-12), true, 'no rate data → every day\'s gap = earnings yield − 5.5 % (as before)');
  // a US 10-yr series that steps on the 20th trading day; Saudi day D uses the US value of the day BEFORE D
  const d20 = days[20];
  const us = [['2022-12-01', 3.5], [d20, 4.5]];
  eq(G('_ratesApply')({ v: 1, us10y: { d: us }, repo: { steps: [['2022-11-02', 4.5]], asOf: '2023-02-01' } }), true, 'rates applied');
  const H1 = G('__set')(base) || G('_mktValHist')();
  let bad = 0;
  for (const d of days) { const want = H1.get(d).ey - ((d > d20 ? 4.5 : 3.5) / 100 + 0.0065); if (Math.abs(H1.get(d).erp - want) > 1e-12) bad++; }
  eq(bad, 0, `each day's gap uses the US 10-yr known BEFORE that day + 0.65 % (the step day itself still uses the old rate; ${days.length} days)`);
  eq(Math.abs(G('_mktRiskFree')() - 0.0515) < 1e-12, true, 'today\'s market risk-free = last US 10-yr + spread');
  vm.runInContext("localStorage = { getItem: k => k === 'TASI_wacc_rf' ? '0.06' : null };", ctx);
  const H2 = G('_mktValHist')();
  eq(days.every(d => Math.abs(H2.get(d).erp - (H2.get(d).ey - 0.06)) < 1e-12), true, 'a rate typed in Settings wins on every day (history re-derived in place)');
  vm.runInContext("localStorage = { getItem: () => null }; _rates = null;", ctx);
  eq(G('_rfKey')(), 'd', 'cleared → default key');
}

console.log(`market_valuation.test: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
