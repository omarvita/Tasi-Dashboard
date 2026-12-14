#!/usr/bin/env node
// Unit tests for the signals feed (scripts/lib/signals_diff.mjs → data/signals.json): parity of the
// published Combined formula / fair-value score / signal zones with the dashboard's own code (so the app
// can recompute Combined with the owner's weights), the event diff (new statements, signal changes incl.
// the 65 / 75 crossings, top-25 rank crossings, fair-value +30% crossing, gold / bitcoin zones, new stocks,
// weight changes, first run), the rolling 30-day list (pruning, dedupe of identical consecutive events,
// cap, order) and the file layout. Run: node tests/signals.test.mjs — also imported by run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { SIGNALS_SCHEMA, WEIGHT_KEYS, COMP_KEYS, signalOf, combinedFrom, fairValueScore, periodLabel, diffSignals, mergeEvents, buildEvents, formatSignals } from '../scripts/lib/signals_diff.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
function extractFunction(name) {
  const start = html.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  let depth = 0;
  for (let i = html.indexOf('{', start); i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}

// ════════ parity with the dashboard ════════
{
  const wk = html.match(/^const WEIGHT_KEYS\s*=\s*(\[[^\]]*\]);/m);
  eq(wk && JSON.parse(wk[1].replace(/'/g, '"')), WEIGHT_KEYS, 'WEIGHT_KEYS order = the dashboard\'s (comp f,t,b,p,fv,m follow it)');
  eq(COMP_KEYS, ['f', 't', 'b', 'p', 'fv', 'm'], 'comp keys');
  const dw = html.match(/^const _DEFAULT_SCORE_WEIGHTS\s*=\s*(\{[^}]*\});/m);
  const DEF = dw && vm.runInNewContext('(' + dw[1] + ')');
  eq(Object.keys(DEF || {}), WEIGHT_KEYS, 'default weights cover exactly WEIGHT_KEYS');

  // The dashboard's calcCombined (normalizeScoreWeights + _combinedWith + dcfUpsideToScore), momentum stubbed per stock
  const ctx = vm.createContext({ Math });
  vm.runInContext(`const WEIGHT_KEYS = ${JSON.stringify(WEIGHT_KEYS)}; var SCORE_WEIGHTS = {}; function _momScoreOf(d) { return d.__m; }`, ctx);
  for (const fn of ['normalizeScoreWeights', 'dcfUpsideToScore', 'calcCombined', '_combinedWith']) vm.runInContext(extractFunction(fn), ctx);
  const pageCombined = (d, W) => { ctx.__W = W; ctx.__d = d; return vm.runInContext('SCORE_WEIGHTS = __W; calcCombined(__d)', ctx); };
  // Seeded PRNG (deterministic)
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const weightSets = [DEF, { fundamental: 30, technical: 20, buffett: 35, peg: 15, dcf: 0, momentum: 0 }, { fundamental: 30, technical: 0, buffett: 35, peg: 20, dcf: 15, momentum: 0 },
                      { fundamental: 0, technical: 0, buffett: 0, peg: 0, dcf: 0, momentum: 0 }, { fundamental: 1, technical: 1, buffett: 1, peg: 1, dcf: 1, momentum: 1 }];
  let same = 0, n = 0, fvDiff = 0; const bad = [];
  for (let i = 0; i < 4000; i++) {
    const W = i < 2000 ? pick(weightSets) : Object.fromEntries(WEIGHT_KEYS.map(k => [k, rnd() < 0.3 ? 0 : Math.round(rnd() * 40)]));
    const v = () => rnd() < 0.12 ? null : (rnd() < 0.15 ? Math.round(rnd() * 200) / 2 : Math.round(rnd() * 100));
    const up = rnd() < 0.15 ? null : (rnd() < 0.05 ? -1 : Math.exp((rnd() - 0.5) * 3) - 1);
    const method = rnd() < 0.15 ? 'P/E Est.' : 'Composite (FCF-DCF+P/E)';
    const d = { fundamental: v(), technical: v(), buffett: v(), pegScore: v(), dcfUpside: up, dcfMethod: method, __m: v() };
    const comp = { f: d.fundamental, t: d.technical, b: d.buffett, p: d.pegScore,
                   fv: (d.dcfUpside != null && d.dcfMethod !== 'P/E Est.') ? fairValueScore(d.dcfUpside) : null, m: d.__m };
    const a = pageCombined(d, W), b = combinedFrom(comp, W);
    n++; if (a === b) same++; else if (bad.length < 3) bad.push({ W, comp, page: a, lib: b });
    if (up != null) { ctx.__u = up; if (vm.runInContext('dcfUpsideToScore(__u)', ctx) !== fairValueScore(up)) fvDiff++; }
  }
  eq([same, n, bad], [n, n, []], 'combinedFrom(comp, weights) = the dashboard\'s calcCombined on 4,000 random stocks / weight sets (incl. .5 ties, nulls, all-zero weights)');
  eq(fvDiff, 0, 'fairValueScore = the dashboard\'s dcfUpsideToScore');
  for (const u of [null, NaN, -1, -2, -0.5, 0, 0.5, 1, 3]) { ctx.__u = u; if (vm.runInContext('dcfUpsideToScore(__u)', ctx) !== fairValueScore(u)) eq(fairValueScore(u), 'page value', `fairValueScore(${u}) edge case`); else passed++; }
  eq(combinedFrom({ f: null, t: null, b: null, p: null, fv: null, m: null }, DEF), 50, 'no component with data → 50 (as the dashboard)');

  // Signal zones: the dashboard's _stockOpportunity zone line + getSig (Strong Buy ≥ 75 / Buy ≥ 65 / Hold ≥ 45 / Sell)
  const zl = extractFunction('_stockOpportunity').match(/const zone = c == null \? 'hold' : c >= (\d+) \? 'strong' : c >= (\d+) \? 'accumulate' : c >= (\d+) \? 'hold' : 'avoid';/);
  eq(zl ? zl.slice(1).map(Number) : null, [75, 65, 45], 'dashboard signal zones are 75 / 65 / 45 (signalOf mirrors them)');
  const gctx = vm.createContext({}); vm.runInContext(extractFunction('getSig'), gctx);
  let gs = 0; for (let c = 0; c <= 100; c++) { const L = vm.runInContext(`getSig(${c}).label`, gctx), s = signalOf(c); if (L.toUpperCase() === s) gs++; }
  eq(gs, 101, 'signalOf = the dashboard\'s getSig label (Strong Buy / Buy / Hold / Sell) for every score 0–100');
  eq([0, 44, 45, 64, 65, 74, 75, 100, null, NaN].map(signalOf), ['SELL', 'SELL', 'HOLD', 'HOLD', 'BUY', 'BUY', 'STRONG BUY', 'STRONG BUY', null, null], 'signalOf boundaries');
}

// ════════ period labels ════════
eq([periodLabel('2026-09-30', 'q'), periodLabel('2026-03-31', 'q'), periodLabel('2026-12-31', 'q'), periodLabel('2026-08-31', 'q'), periodLabel('2025-12-31', 'a'), periodLabel('2026-03-31', 'a'), periodLabel('bad', 'q')],
   ['Q3 2026', 'Q1 2026', 'Q4 2026', 'period to 31 Aug 2026', 'FY 2025', 'FY to Mar 2026', 'bad'], 'period labels');

// ════════ event diff ════════
const W0 = { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 };
const st = (o) => Object.assign({ n: 'Stock', s: 'Banking', nomu: false, c: 60, sig: 'HOLD', r: 50, rm: 45, comp: {}, q: '2026-06-30', a: '2025-12-31' }, o);
const file = (stocks, extra) => Object.assign({ v: SIGNALS_SCHEMA, weights: W0, assets: { gold: null, btc: null }, stocks, events: [] }, extra || {});
const fix = s => { if (s.c != null) s.sig = signalOf(s.c); return s; };
const one = (p, n) => diffSignals(file({ 'X.SR': fix(st(p)) }), file({ 'X.SR': fix(st(n)) }));
const strip = evs => evs.map(e => { const o = { ...e }; delete o.msg; delete o.t; return o; });
{
  // first run / unusable previous file
  eq(strip(diffSignals(null, file({}))), [{ tk: null, type: 'init' }], 'first run → one init event');
  eq(strip(diffSignals({ v: 2, stocks: {} }, file({}))), [{ tk: null, type: 'init' }], 'previous file of another schema version → init');
  eq(strip(diffSignals({ v: 1 }, file({}))), [{ tk: null, type: 'init' }], 'previous file without stocks → init');
  const b0 = buildEvents(null, file({}), Date.parse('2026-12-03T10:00:00Z'));
  eq([b0.length, b0[0].type, b0[0].t], [1, 'init', '2026-12-03T10:00:00.000Z'], 'buildEvents first run → [init] stamped with the build time');
  eq(one({}, {}), [], 'nothing changed → no events');

  // statements
  eq(strip(one({}, { q: '2026-09-30' })), [{ tk: 'X.SR', type: 'statement', kind: 'q', period: '2026-09-30', prev: '2026-06-30' }], 'new quarter → statement event');
  eq(one({}, { q: '2026-09-30' })[0].msg, 'X Stock: new financial statement Q3 2026', 'statement message names the quarter');
  eq(strip(one({}, { a: '2026-12-31', q: '2026-12-31' })).map(e => [e.kind, e.period]), [['q', '2026-12-31'], ['a', '2026-12-31']], 'new quarter AND new year → two events (q first)');
  eq(one({}, { a: '2026-12-31' })[0].msg, 'X Stock: new financial statement FY 2026', 'annual message');
  eq(one({ q: '2026-09-30' }, { q: '2026-06-30' }), [], 'quarter going BACK (data glitch) → no event');
  eq(one({ q: '2026-09-30' }, { q: undefined }), [], 'quarter disappearing → no event');
  eq(strip(one({ q: undefined }, { q: '2026-06-30' })), [{ tk: 'X.SR', type: 'statement', kind: 'q', period: '2026-06-30', prev: null }], 'first statements of a stock → event with prev null');

  // signals (65 / 75 crossings are signal changes)
  eq(strip(one({ c: 64 }, { c: 65 })), [{ tk: 'X.SR', type: 'signal', from: 'HOLD', to: 'BUY', c0: 64, c1: 65, dir: 'up', cross: [65] }], 'Combined 64 → 65: HOLD → BUY, crossed 65');
  eq(one({ c: 64 }, { c: 65 })[0].msg, 'X Stock: signal HOLD → BUY (Combined 64 → 65, rose to 65+)', 'signal message');
  eq(strip(one({ c: 74 }, { c: 75 }))[0].cross, [75], 'Combined 74 → 75: BUY → STRONG BUY, crossed 75');
  eq(strip(one({ c: 60 }, { c: 80 }))[0].cross, [65, 75], 'jump over both levels → both listed');
  const dn = one({ c: 80 }, { c: 60 })[0];
  eq([dn.from, dn.to, dn.dir, dn.cross, /fell below 65\)$/.test(dn.msg)], ['STRONG BUY', 'HOLD', 'down', [65, 75], true], 'Combined 80 → 60: down through 75 and 65, message says the lowest level');
  eq(strip(one({ c: 75 }, { c: 74 }))[0].cross, [75], 'Combined 75 → 74: crossed 75 down (exact rule, no hysteresis)');
  eq(strip(one({ c: 50 }, { c: 44 })), [{ tk: 'X.SR', type: 'signal', from: 'HOLD', to: 'SELL', c0: 50, c1: 44, dir: 'down', cross: [] }], 'HOLD → SELL (45 boundary, not a 65/75 crossing)');
  eq(one({ c: 66 }, { c: 74 }), [], 'score moves inside the BUY zone → no event');
  eq(one({ c: 65 }, { c: 65 }), [], 'Combined unchanged at a boundary → no event');
  eq(one({ c: null, sig: null }, { c: 80 }).filter(e => e.type === 'signal'), [], 'no previous score → no signal event');
  eq(one({ c: 80 }, { c: null, sig: null }).filter(e => e.type === 'signal'), [], 'score lost → no signal event');

  // top-25 rank
  eq(strip(one({ r: 26 }, { r: 25 })), [{ tk: 'X.SR', type: 'rank', dir: 'in', from: 26, to: 25, n: 25 }], 'rank 26 → 25: entered the top 25');
  eq(strip(one({ r: 25 }, { r: 26 })).map(e => e.dir), ['out'], 'rank 25 → 26: left the top 25');
  eq(/no longer ranked/.test(one({ r: 3 }, { r: null })[0].msg), true, 'ranked → unranked (e.g. delisted): left, says no longer ranked');
  eq(strip(one({ r: null }, { r: 3 })).map(e => [e.dir, e.from]), [['in', null]], 'unranked → rank 3: entered');
  eq(one({ r: 10 }, { r: 3 }), [], 'moves inside the top 25 → no event');
  eq(one({ r: 40 }, { r: 30 }), [], 'moves outside the top 25 → no event');

  // fair-value upside +30%
  eq(strip(one({ fvUp: 29.9 }, { fvUp: 30 })), [{ tk: 'X.SR', type: 'fv', from: 29.9, to: 30 }], 'fair-value upside 29.9% → 30.0%: event');
  eq(one({ fvUp: 30 }, { fvUp: 45 }), [], 'already above +30% → no event');
  eq(one({ fvUp: 45 }, { fvUp: 20 }), [], 'falling below +30% → no event (upward crossings only)');
  eq(one({ fvUp: undefined }, { fvUp: 40 }), [], 'no previous fair value → no event');
  eq(one({ fvUp: 20 }, { fvUp: 40, fvPE: true }), [], 'new upside only from the P/E estimate → no event');

  // new stocks, ordering
  const nw = diffSignals(file({ 'B.SR': fix(st({})) }), file({ 'B.SR': fix(st({})), 'A.SR': fix(st({ c: 70, r: 12 })) }));
  eq(strip(nw), [{ tk: 'A.SR', type: 'new', c: 70, sig: 'BUY', r: 12 }], 'stock not in the previous file → new event (no statement / signal diff for it)');
  const many = diffSignals(file({ 'B.SR': fix(st({})), 'A.SR': fix(st({})) }), file({ 'B.SR': fix(st({ q: '2026-09-30', c: 70 })), 'A.SR': fix(st({ c: 70 })) }));
  eq(many.map(e => e.tk + ':' + e.type), ['A.SR:signal', 'B.SR:statement', 'B.SR:signal'], 'events ordered by ticker, then statement → signal → rank → fv');

  // default weights changed → score-based events suppressed, statements still reported
  const W1 = { ...W0, momentum: 0, technical: 25 };
  const rs = diffSignals(file({ 'X.SR': fix(st({ c: 60, r: 40 })) }), file({ 'X.SR': fix(st({ c: 70, r: 10, q: '2026-09-30' })), 'Y.SR': fix(st({})) }, { weights: W1 }));
  eq(rs.map(e => e.type), ['reset', 'statement'], 'weights changed → reset + statements only (no signal / rank / new)');
  eq([rs[0].from, rs[0].to], [W0, W1], 'reset carries the old and new weights');
  const scaled = Object.fromEntries(Object.entries(W0).map(([k, v]) => [k, v / 100]));
  eq(diffSignals(file({ 'X.SR': fix(st({ c: 60 })) }), file({ 'X.SR': fix(st({ c: 70 })) }, { weights: scaled })).map(e => e.type), ['signal'], 'same weights on another scale → no reset');

  // gold / bitcoin zones
  const za = (g, b) => ({ assets: { gold: g, btc: b } });
  const zv = diffSignals(file({}, za({ score: 45, zone: 'hold', model: 'gold' }, { score: 70, zone: 'accumulate', model: 'bitcoin' })),
                         file({}, za({ score: 21, zone: 'avoid', model: 'gold' }, { score: 76, zone: 'strong', model: 'bitcoin' })));
  eq(strip(zv), [{ tk: 'GOLD', type: 'zone', asset: 'gold', from: 'hold', to: 'avoid', s0: 45, s1: 21 }, { tk: 'BTC', type: 'zone', asset: 'btc', from: 'accumulate', to: 'strong', s0: 70, s1: 76 }], 'gold and bitcoin zone changes');
  eq(zv[0].msg, 'Gold: radar zone Hold → Avoid (score 21)', 'zone message');
  eq(diffSignals(file({}, za(null, { score: 70, zone: 'accumulate' })), file({}, za({ score: 21, zone: 'avoid' }, { score: 72, zone: 'accumulate' }))), [], 'zone appearing / unchanged → no event');

  // 200-day trend of top-25 stocks
  eq(strip(one({ r: 8, ab: false, tr: -1.2 }, { r: 8, ab: true, tr: 0.4 })), [{ tk: 'X.SR', type: 'trend', dir: 'up', from: -1.2, to: 0.4, r: 8 }], 'top-25 stock back above its 200-day average → trend up');
  eq(one({ r: 8, ab: false, tr: -1.2 }, { r: 8, ab: true, tr: 0.4 })[0].msg, 'X Stock: back above its 200-day average (+0.4%) — rank #8, a buy candidate under the uptrend rule', 'trend up message');
  eq(one({ r: 40, ab: false, tr: -1 }, { r: 40, ab: true, tr: 1 }), [], 'outside the top 25 → no trend event');
  eq(strip(one({ r: 20, ab: true, tr: 2 }, { r: 30, ab: false, tr: -0.5 })).map(e => e.type + ':' + (e.dir || '')), ['trend:down', 'rank:out'], 'fell below while leaving the top 25 → trend down (was top 25) + rank out');
  eq(/fell below its 200-day average \(-0\.5%\) — rank #30/.test(one({ r: 20, ab: true, tr: 2 }, { r: 30, ab: false, tr: -0.5 })[0].msg), true, 'trend down message');
  eq(one({ r: 8, ab: undefined }, { r: 8, ab: true, tr: 3 }), [], 'first trend reading (no previous) → no event');
  eq(one({ r: 8, ab: true, tr: 1 }, { r: 8, ab: true, tr: 6 }), [], 'still above → no event');
  const rsT = diffSignals(file({ 'X.SR': fix(st({ r: 5, ab: false, tr: -1 })) }), file({ 'X.SR': fix(st({ r: 5, ab: true, tr: 1 })) }, { weights: { ...W0, momentum: 0, technical: 25 } }));
  eq(rsT.map(e => e.type), ['reset', 'trend'], 'trend events are price-based: still reported when the default weights change');

  // Ichimoku cloud of top-25 stocks (the card's optional "200-day + cloud" buy check)
  eq(strip(one({ r: 8, ab: true, ac: false, ct: -1.5 }, { r: 8, ab: true, ac: true, ct: 0.7 })), [{ tk: 'X.SR', type: 'cloud', dir: 'up', from: -1.5, to: 0.7, r: 8 }], 'top-25 stock above its 200-day average moved above its cloud → cloud up');
  eq(one({ r: 8, ab: true, ac: false, ct: -1.5 }, { r: 8, ab: true, ac: true, ct: 0.7 })[0].msg, 'X Stock: moved above its cloud (+0.7%) while above its 200-day average — rank #8, a buy candidate under the "200-day + cloud" rule', 'cloud up message');
  eq(one({ r: 8, ab: false, ac: false }, { r: 8, ab: false, ac: true, ct: 2 }), [], 'above the cloud but below the 200-day average → no cloud event (not a buy candidate)');
  eq(one({ r: 8, ac: false }, { r: 8, ac: true, ct: 2 }), [], 'no 200-day reading → no cloud up event');
  eq(one({ r: 40, ab: true, ac: false }, { r: 40, ab: true, ac: true, ct: 1 }), [], 'outside the top 25 → no cloud event');
  eq(strip(one({ r: 8, ab: false, ac: false, tr: -1, ct: -2 }, { r: 8, ab: true, ac: true, tr: 1, ct: 0.5 })).map(e => e.type + ':' + e.dir), ['trend:up', 'cloud:up'], 'above both at once → trend up AND cloud up (the app keeps one)');
  eq(strip(one({ r: 20, ab: true, ac: true, ct: 3 }, { r: 30, ab: true, ac: false, ct: -0.4 })).map(e => e.type + ':' + (e.dir || '')), ['cloud:down', 'rank:out'], 'fell under the cloud while leaving the top 25 → cloud down (was top 25) + rank out');
  eq(/fell back under the top of its cloud \(-0\.4%\) — rank #30; under the "200-day \+ cloud" rule wait/.test(one({ r: 20, ab: true, ac: true, ct: 3 }, { r: 30, ab: true, ac: false, ct: -0.4 })[0].msg), true, 'cloud down message');
  eq(strip(one({ r: 5, ab: false, ac: true, ct: 1 }, { r: 5, ab: false, ac: false, ct: -1 })).map(e => e.type + ':' + e.dir), ['cloud:down'], 'cloud down does not need the 200-day average');
  eq(one({ r: 60, ab: true, ac: true }, { r: 70, ab: true, ac: false, ct: -1 }), [], 'outside the top 25 before and now → no cloud down');
  eq(one({ r: 8, ab: true, ac: undefined }, { r: 8, ab: true, ac: true, ct: 3 }), [], 'first cloud reading (no previous) → no event');
  eq(one({ r: 8, ab: true, ac: true, ct: 1 }, { r: 8, ab: true, ac: true, ct: 5 }), [], 'still above the cloud → no event');
  const rsC = diffSignals(file({ 'X.SR': fix(st({ r: 5, ab: true, ac: false })) }), file({ 'X.SR': fix(st({ r: 5, ab: true, ac: true, ct: 1 })) }, { weights: { ...W0, momentum: 0, technical: 25 } }));
  eq(rsC.map(e => e.type), ['reset', 'cloud'], 'cloud events are price-based: still reported when the default weights change');
  const NOWc = Date.parse('2026-12-14T12:00:00Z'), cu = { tk: 'X.SR', type: 'cloud', dir: 'up', from: -1, to: 1, r: 8, msg: 'c' };
  eq(mergeEvents([{ t: new Date(NOWc - 864e5).toISOString(), ...cu }], [{ t: new Date(NOWc).toISOString(), ...cu }], NOWc).length, 1, 'cloud events dedupe like trend events (identical consecutive event of the group dropped)');
  eq(mergeEvents([{ t: new Date(NOWc - 864e5).toISOString(), ...cu, type: 'trend' }], [{ t: new Date(NOWc).toISOString(), ...cu }], NOWc).length, 2, 'a cloud event and a trend event are different groups');
}

// ════════ rolling event list ════════
{
  const NOW = Date.parse('2026-12-03T12:00:00Z'), iso = ms => new Date(ms).toISOString(), D = 864e5;
  const ev = (dAgo, tk, type, extra) => Object.assign({ t: iso(NOW - dAgo * D), tk, type, msg: `${tk} ${type}` }, extra || {});
  const old = [ev(1, 'A.SR', 'rank', { dir: 'in' }), ev(10, 'B.SR', 'signal', { from: 'HOLD', to: 'BUY' }), ev(29.9, 'C.SR', 'fv'), ev(30.1, 'D.SR', 'fv'), ev(45, 'E.SR', 'rank')];
  const m1 = mergeEvents(old, [], NOW);
  eq(m1.map(e => e.tk), ['A.SR', 'B.SR', 'C.SR'], 'events older than 30 days pruned');
  const shuffled = mergeEvents([old[2], old[0], old[1]], [], NOW);
  eq(shuffled.map(e => e.tk), ['A.SR', 'B.SR', 'C.SR'], 'kept events sorted newest first');
  const f1 = { t: iso(NOW), tk: 'Z.SR', type: 'statement', kind: 'q', period: '2026-09-30', msg: 'z' };
  const m2 = mergeEvents(old, [f1], NOW);
  eq(m2.map(e => e.tk), ['Z.SR', 'A.SR', 'B.SR', 'C.SR'], 'new events go first');
  // dedupe identical consecutive events of a group (statement flapping: Q3 → Q2 → Q3 again)
  const stmt = { tk: 'Q.SR', type: 'statement', kind: 'q', period: '2026-09-30', prev: '2026-06-30', msg: 'Q: new financial statement Q3 2026' };
  const m3 = mergeEvents([{ t: iso(NOW - 2 * D), ...stmt }], [{ t: iso(NOW), ...stmt }], NOW);
  eq(m3.length, 1, 'identical consecutive event (same group, all fields but t equal) → not repeated');
  eq(mergeEvents([{ t: iso(NOW - 2 * D), ...stmt }], [{ t: iso(NOW), ...stmt, kind: 'a', msg: 'Q: FY' }], NOW).length, 2, 'same stock, other group (annual) → kept');
  // alternating up / down / up is real movement → kept
  const up = { tk: 'S.SR', type: 'signal', from: 'HOLD', to: 'BUY', c0: 64, c1: 65, dir: 'up', cross: [65], msg: 'up' };
  const down = { tk: 'S.SR', type: 'signal', from: 'BUY', to: 'HOLD', c0: 65, c1: 64, dir: 'down', cross: [65], msg: 'down' };
  const m4 = mergeEvents([{ t: iso(NOW - 1 * D), ...down }, { t: iso(NOW - 2 * D), ...up }], [{ t: iso(NOW), ...up }], NOW);
  eq(m4.map(e => e.dir), ['up', 'down', 'up'], 'up → down → up again: the second up is NOT a duplicate (latest of its group was down)');
  eq(mergeEvents([{ t: iso(NOW - 1 * D), ...up }], [{ t: iso(NOW), ...up, c0: 63, msg: 'up2' }], NOW).length, 2, 'same transition with different values → kept');
  // cap
  const lots = Array.from({ length: 600 }, (_, i) => ({ t: iso(NOW - (i + 1) * 60e3), tk: 'T' + i, type: 'rank', msg: 'x' }));
  const m5 = mergeEvents(lots, [f1], NOW);
  eq([m5.length, m5[0].tk, m5[1].tk, m5[499].tk], [500, 'Z.SR', 'T0', 'T498'], 'capped at 500, newest kept');
  eq(mergeEvents([null, { t: 'not a date', type: 'x' }, { tk: 'no t' }, old[0]], [], NOW).map(e => e.tk), ['A.SR'], 'malformed previous events dropped');
  // buildEvents with a real previous file merges its list
  const prev = Object.assign({ v: 1, weights: W0, assets: {}, stocks: { 'X.SR': fix(st({ c: 60 })) } }, { events: [old[0], old[3]] });
  const b1 = buildEvents(prev, { v: 1, weights: W0, assets: {}, stocks: { 'X.SR': fix(st({ c: 66 })) } }, NOW);
  eq(b1.map(e => [e.tk, e.type, e.t === iso(NOW)]), [['X.SR', 'signal', true], ['A.SR', 'rank', false]], 'buildEvents: this update\'s events (stamped now) + previous events within 30 days');
}

// ════════ file layout ════════
{
  const x = { v: 1, generated: 1, generatedISO: 'x', weights: { fundamental: 25 }, stocks: { 'A.SR': { n: 'A "q"', c: 1, comp: { f: null } }, 'B.SR': { n: 'B', c: 2 } }, events: [{ t: 'x', tk: null, type: 'init', msg: 'é' }], market: { dial: null } };
  const s = formatSignals(x);
  eq(JSON.parse(s), x, 'formatSignals output parses back to the same object');
  eq(s.split('\n').filter(l => /^\s{4}"[AB]\.SR": \{/.test(l)).length, 2, 'one stock per line');
  eq(formatSignals({ v: 1, stocks: {}, events: [] }), '{\n  "v": 1,\n  "stocks": {\n  },\n  "events": [\n  ]\n}\n', 'empty stocks / events still valid JSON');
  eq(JSON.parse(formatSignals({ v: 1, stocks: {}, events: [] })), { v: 1, stocks: {}, events: [] }, 'empty layout parses');
}

console.log(`signals feed tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
