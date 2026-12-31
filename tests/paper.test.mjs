#!/usr/bin/env node
// Unit tests for the live track record (scripts/lib/paper.mjs → data/paper.json): the rule equals the
// page's _btHoldPickGate (strategy lab hold65t200 / hold65t200Main and the 📋 Strategy card) on random
// cases and over a simulated multi-month record; same-day reruns are idempotent; one rebalance per
// calendar month; dividends credited once (shares held the day before the ex-date, also when the event
// arrives late); splits keep the value; cash slots; costs; the Main-Market track never holds Nomu; a
// vanished stock keeps its last price and is not traded; broken records are refused; file layout.
// Run: node tests/paper.test.mjs — also imported by tests/run_tests.mjs (same CI step).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { PAPER_SCHEMA, PAPER_RULE, TRACK_IDS, BASE_TRACK_IDS, TRACKS, gateFor, pickTargets, rankedFor, step, stepWithLog, checkState, sharesBefore, summary, formatPaper, riyadhDate, weightsKey } from '../scripts/lib/paper.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const ok = (cond, msg) => eq(!!cond, true, msg);
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg} (${a} vs ${b})`);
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
const ctx = vm.createContext({});
for (const fn of ['_btHoldPickGate', '_btAbove200', '_btAboveCloud']) vm.runInContext(extractFunction(fn), ctx);
const { _btHoldPickGate, _btAbove200, _btAboveCloud } = ctx;
// the lab's gate of each track: hold65t200(Main) = above200; hold65t200cMain = above200 AND aboveCloud (gateCloudAt)
const pageGate = id => TRACKS[id].cloud ? (r => _btAbove200(r) && _btAboveCloud(r)) : _btAbove200;

// deterministic PRNG
let seed = 20261204;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
// a SECOND generator for the cloud readings (ac), so the sequences of rnd() — and every older case — stay as they were
let seed2 = 141226;
const rnd2 = () => { seed2 = (seed2 * 1664525 + 1013904223) >>> 0; return seed2 / 4294967296; };
const acOf = () => { const x = rnd2(); return x < 0.55 ? true : x < 0.9 ? false : null; };
const pick = a => a[Math.floor(rnd() * a.length)];
const keysSorted = m => [...m.keys()].sort();

// rows of one day: n stocks, Combined scores, ranks overall + within market (Combined desc, ticker asc)
function makeRows(n, opts = {}) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const tk = (opts.prefix || '') + String(1000 + i * 7).padStart(4, '0') + '.SR';
    const nomu = opts.nomuShare ? rnd() < opts.nomuShare : false;
    const c = rnd() < 0.03 ? null : Math.round(30 + rnd() * 60);
    const ab = opts.abShare != null ? (rnd() < opts.abShare ? true : pick([false, null])) : pick([true, true, false, null]);
    rows.push({ tk: nomu ? '9' + tk.slice(1) : tk, c, nomu, ab, ac: acOf(), px: Math.round((5 + rnd() * 120) * 100) / 100 });
  }
  return rankRows(rows);
}
function rankRows(rows) {
  const ord = (a, b) => (b.c - a.c) || (a.tk < b.tk ? -1 : a.tk > b.tk ? 1 : 0);
  const R = rows.filter(r => r.c != null && !r.dl).sort(ord);
  for (const r of rows) { r.r = null; r.rm = null; }
  R.forEach((r, i) => { r.r = i + 1; });
  for (const nomu of [false, true]) R.filter(r => !!r.nomu === nomu).forEach((r, i) => { r.rm = i + 1; });
  return rows;
}
// the page's form of a ranking (backtest rec.ranked rows: { k, c, f: { above200, aboveCloud } })
const f01 = x => x === true ? 1 : x === false ? 0 : null;
const pageRows = ranked => ranked.map(r => ({ k: r.k, c: r.c, f: { above200: f01(r.ab), aboveCloud: f01(r.ac) } }));
const R = PAPER_RULE;

// ════════ helpers ════════
eq(riyadhDate(1796194800), '2026-12-02', 'riyadhDate: Yahoo 07:00 UTC stamp → that Riyadh day');
eq(riyadhDate(Date.UTC(2026, 11, 2, 22, 0) / 1000), '2026-12-03', 'riyadhDate: 22:00 UTC is already the next day in Riyadh');
eq(riyadhDate(Date.UTC(2026, 11, 2, 7, 0)), '2026-12-02', 'riyadhDate: milliseconds accepted');
eq(weightsKey({ fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 }), '25/0/10/25/15/25', 'weightsKey');
eq([R.slots, R.keepRank, R.keepScore, R.buyRank, R.costPerSide, R.startValue, R.trend], [10, 25, 65, 25, 0.00155, 100000, 'entry'], 'rule = the card default / lab hold65t200 (10 slots, keep rank ≤ 25 & score ≥ 65, buys in the top 25, 0.155 %/side, trend entry)');

// ════════ rule parity with the page's _btHoldPickGate (random cases) ════════
{
  let same = 0, cases = 0, withCash = 0, withKeepOver = 0;
  for (let t = 0; t < 400; t++) {
    const rows = makeRows(40 + Math.floor(rnd() * 80), { nomuShare: 0.1, abShare: rnd() < 0.3 ? 0.15 : null });
    for (const id of TRACK_IDS) {
      const ranked = rankedFor(rows, id);
      const dense = rnd() < 0.25;   // some cases hold most of the top 25 (more viable holdings than slots)
      const heldAll = ranked.filter((r, i) => rnd() < (dense && i < 25 ? 0.8 : 0.12)).map(r => r.k).concat(rnd() < 0.3 ? ['9999.SR', '0001.SR'] : []);
      const held = dense ? heldAll : heldAll.slice(0, 1 + Math.floor(rnd() * 14));
      const w = new Map(held.map(k => [k, 0.05 + rnd() * 0.1]));
      const n = rnd() < 0.85 ? 10 : 1 + Math.floor(rnd() * 12);
      if (dense) for (const r of ranked.slice(0, 25)) r.c = Math.max(r.c, 60 + Math.floor(rnd() * 30));
      const a = pickTargets(ranked, held, n, 25, 65, gateFor(id), null, 25);
      const b = _btHoldPickGate(pageRows(ranked), w, n, 25, 65, pageGate(id), null, 25);
      cases++;
      if (JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())) same++;
      if (a.size < n) withCash++;
      if (held.filter(k => { const i = ranked.findIndex(r => r.k === k); return i >= 0 && i < 25 && ranked[i].c >= 65; }).length > n) withKeepOver++;
    }
  }
  eq(same, cases, `pickTargets ≡ page _btHoldPickGate on ${cases} random cases, all tracks incl. the cloud gate (incl. ${withCash} with cash slots, ${withKeepOver} with more viable holdings than slots)`);
  ok(withCash > 50 && withKeepOver > 3, 'random cases cover cash slots and over-full keeps');
  // a few fixed shapes
  const rk = [{ k: 'A', c: 80, ab: false }, { k: 'B', c: 78, ab: true }, { k: 'C', c: 70, ab: null }, { k: 'D', c: 60, ab: true }];
  eq(keysSorted(pickTargets(rk, [], 10, 25, 65, r => r.ab === true, null, 25)), ['B', 'D'], 'buys only above the 200-day average (score not required for a buy — as the lab)');
  eq(keysSorted(pickTargets(rk, ['A', 'C'], 10, 25, 65, r => r.ab === true, null, 25)), ['A', 'B', 'C', 'D'], 'held stocks are kept on rank/score alone (trend decides only new buys)');
  eq(keysSorted(pickTargets(rk, ['D'], 2, 25, 65, r => r.ab === true, null, 25)), ['B', 'D'], 'a held stock below 65 re-qualifies when it is among the best buys');
  eq(keysSorted(pickTargets(rk, ['A'], 10, 2, 65, r => r.ab === true, null, 2)), ['A', 'B'], 'buyRank limits buys to the top N');
  // both gates (the mainCloud track = lab hold65t200cMain): a buy must be above the 200-day average AND above the cloud
  const rc = [{ k: 'A', c: 80, ab: true, ac: false }, { k: 'B', c: 78, ab: true, ac: true }, { k: 'C', c: 75, ab: false, ac: true }, { k: 'D', c: 72, ab: true, ac: null }, { k: 'E', c: 70, ab: true, ac: true }];
  const g2 = gateFor('mainCloud');
  eq(keysSorted(pickTargets(rc, [], 10, 25, 65, g2, null, 25)), ['B', 'E'], 'cloud gate: buys only above BOTH (below the cloud, below the 200-day or no cloud reading → not bought)');
  eq(keysSorted(pickTargets(rc, ['A', 'C', 'D'], 10, 25, 65, g2, null, 25)), ['A', 'B', 'C', 'D', 'E'], 'cloud gate: holdings are kept on rank / score alone (the keep rule is unchanged)');
  eq(keysSorted(pickTargets(rc, [], 10, 25, 65, gateFor('main'), null, 25)), ['A', 'B', 'D', 'E'], 'main track gate ignores the cloud (200-day only, as before)');
  eq([gateFor('all')({ ab: true, ac: false }), gateFor('mainCloud')({ ab: true, ac: true }), gateFor('mainCloud')({ ab: null, ac: true }), gateFor('mainCloud')({ ab: true })],
     [true, true, false, false], 'gateFor: 200-day for main / all, 200-day AND cloud for mainCloud; a missing reading never passes');
  eq(keysSorted(_btHoldPickGate(pageRows(rc), new Map(), 10, 25, 65, pageGate('mainCloud'), null, 25)), ['B', 'E'], 'page _btHoldPickGate with the lab\'s cloud gate picks the same');
  eq([TRACKS.mainCloud.mainOnly, TRACKS.mainCloud.cloud, TRACKS.mainCloud.expectId, BASE_TRACK_IDS], [true, true, 'hold65t200cMain', ['main', 'all']], 'mainCloud = Main Market + cloud = lab hold65t200cMain; main / all are the base tracks');
}

// ════════ rankedFor ════════
{
  const rows = rankRows([{ tk: '1111.SR', c: 70, nomu: false, ab: true, px: 10 }, { tk: '9111.SR', c: 90, nomu: true, ab: true, px: 10 }, { tk: '2222.SR', c: 80, nomu: false, ab: false, px: 10 },
    { tk: '3333.SR', c: 85, nomu: false, ab: true, px: 10, dl: true }, { tk: '4444.SR', c: null, nomu: false, ab: true, px: 10 }]);
  eq(rankedFor(rows, 'main').map(r => [r.k, r.rank]), [['2222.SR', 1], ['1111.SR', 2]], 'main: Main-Market rows only, ranked within the Main Market (no Nomu, no suspended, no unscored)');
  eq(rankedFor(rows, 'all').map(r => [r.k, r.rank]), [['9111.SR', 1], ['2222.SR', 2], ['1111.SR', 3]], 'all: every scored, listed stock by its overall rank');
  eq(rankedFor(rows, 'mainCloud').map(r => [r.k, r.rank]), rankedFor(rows, 'main').map(r => [r.k, r.rank]), 'mainCloud: the same Main-Market ranking as main');
  const rc = rankRows([{ tk: '1111.SR', c: 70, nomu: false, ab: true, ac: true, px: 10 }, { tk: '2222.SR', c: 80, nomu: false, ab: true, ac: false, px: 10 }, { tk: '3333.SR', c: 60, nomu: false, ab: true, px: 10 }]);
  eq(rankedFor(rc, 'mainCloud').map(r => [r.k, r.ac]), [['2222.SR', false], ['1111.SR', true], ['3333.SR', null]], 'rankedFor carries the cloud reading (missing → null)');
}

// ════════ a simulated record (both tracks) ════════
// trading days: Sun–Thu from 2027-01-03 for ~8 months; a slowly changing universe; prices random walk.
function makeDays(from, n) {
  const out = []; let t = Date.parse(from);
  while (out.length < n) { const d = new Date(t); if (d.getUTCDay() !== 5 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10)); t += 864e5; }
  return out;
}
function universe(n) {
  const U = [];
  for (let i = 0; i < n; i++) { const nomu = i % 9 === 4; U.push({ tk: (nomu ? '9' : String(1 + (i % 8))) + String(100 + i).padStart(3, '0') + '.SR', nomu, c: 40 + rnd() * 50, ab: rnd() < 0.5, ac: rnd2() < 0.6, px: 10 + rnd() * 90 }); }
  return U;
}
function evolve(U) {
  for (const s of U) { s.c = Math.max(20, Math.min(95, s.c + (rnd() - 0.5) * 6)); s.px = Math.max(1, s.px * (1 + (rnd() - 0.5) * 0.04)); if (rnd() < 0.06) s.ab = !s.ab; if (rnd2() < 0.08) s.ac = !s.ac; }
}
const todayOf = (date, U, extra) => Object.assign({ date, rows: rankRows(U.map(s => ({ tk: s.tk, c: Math.round(s.c), nomu: s.nomu, ab: s.ab, ac: s.ac, px: Math.round(s.px * 100) / 100 }))), events: {}, tasi: 10000 + rnd() * 500,
  weights: { fundamental: 25, technical: 0, buffett: 10, peg: 25, dcf: 15, momentum: 25 } }, extra || {});
{
  seed = 77;
  const U = universe(140), days = makeDays('2027-01-03', 170);
  let S = null, parity = 0, parityN = 0, monthsRebal = new Set(), nomuHeld = 0, slotErr = 0, rebalN = 0;
  let prevMonth = null;
  const buyState = new Map();
  for (const d of days) {
    evolve(U);
    const today = todayOf(d, U);
    for (const r of today.rows) buyState.set(d + '|' + r.tk, r.ab === true && r.ac === true ? 'both' : 'no');
    const before = S ? JSON.parse(JSON.stringify(S)) : null;
    S = step(S, today);
    const m = d.slice(0, 7);
    if (m !== prevMonth) {
      monthsRebal.add(m); rebalN++;
      for (const id of TRACK_IDS) {
        const ranked = rankedFor(today.rows, id);
        const w = new Map(before ? Object.keys(before.tracks[id].pos).map(k => [k, 0.1]) : []);
        const want = keysSorted(_btHoldPickGate(pageRows(ranked), w, 10, 25, 65, pageGate(id), null, 25));
        parityN++; if (JSON.stringify(Object.keys(S.tracks[id].pos).sort()) === JSON.stringify(want)) parity++;
        // slot weights: every position ≈ 1/10 of the NAV right after the rebalance
        const nav = S.tracks[id].nav[S.tracks[id].nav.length - 1][1];
        for (const p of Object.values(S.tracks[id].pos)) if (Math.abs(p.sh * p.px / nav - 0.1) > 0.0006) slotErr++;
      }
      prevMonth = m;
    }
    if (Object.keys(S.tracks.main.pos).concat(Object.keys(S.tracks.mainCloud.pos)).some(k => U.find(s => s.tk === k).nomu)) nomuHeld++;
  }
  eq(parity, parityN, `holdings after every monthly rebalance ≡ page _btHoldPickGate on the previous holdings (${parityN} track-months, 3 tracks incl. the cloud gate)`);
  eq(slotErr, 0, 'every position is reset to 1/10 of the portfolio at a rebalance (slot weights)');
  eq(nomuHeld, 0, 'Main-Market tracks (main, mainCloud) never hold a Nomu stock');
  ok(S.tracks.mainCloud.trades.filter(t => t[6] === 'buy').length > 0, 'the cloud track trades too');
  // every NEW buy of the cloud track was above both the 200-day average and the cloud on its day (re-checked from the log)
  {
    let bad = 0, n = 0;
    for (const t of S.tracks.mainCloud.trades.filter(t => t[6] === 'buy')) { n++; if (!(buyState.get(t[0] + '|' + t[1]) === 'both')) bad++; }
    eq([bad, n > 0], [0, true], `mainCloud: all ${n} new buys were above the 200-day average AND the cloud on the buy day`);
  }
  ok(Object.keys(S.tracks.all.pos).some(k => k.startsWith('9')) || S.tracks.all.trades.some(t => t[1].startsWith('9')), 'the all-stocks track does trade Nomu stocks (comparison)');
  for (const id of TRACK_IDS) {
    const T = S.tracks[id];
    const rebalDates = [...new Set(T.trades.map(t => t[0]))];
    eq(rebalDates.map(x => x.slice(0, 7)), [...new Set(rebalDates.map(x => x.slice(0, 7)))], `${id}: trades on at most one day per calendar month`);
    eq(rebalDates.every(x => days.find(y => y.slice(0, 7) === x.slice(0, 7)) === x), true, `${id}: that day is the first build of the month`);
    eq(T.rebals, monthsRebal.size, `${id}: one rebalance per month (${T.rebals})`);
    eq(T.nav.length, days.length, `${id}: one NAV point per trading day`);
    eq(T.nav.map(p => p[0]), days, `${id}: NAV dates = build dates`);
    // cash = start − Σ buys − fees + Σ sells (+ dividends: none here)
    let cash = R.startValue, fees = 0;
    for (const t of T.trades) { const f = t[5] * R.costPerSide; fees += f; cash += t[2] === 'B' ? -(t[5] + f) : t[5] - f; }
    near(T.cash, cash, 0.5, `${id}: cash reconciles with the trade log`);
    near(T.fees, fees, 0.05, `${id}: fees = 0.155 % of every traded value`);
    // holdings reconcile with the trade log
    let bad = 0; for (const [tk, p] of Object.entries(T.pos)) if (Math.abs(sharesBefore(T, tk, '9999-12-31') - p.sh) > 1e-4) bad++;
    eq(bad, 0, `${id}: positions = the trade log replayed`);
  }
  eq(S.tasi.length, days.length, 'one TASI point per build');
  eq(S.start, days[0], 'start = first build');
  const sm = summary(S);
  ok(sm.main.cagr != null && sm.main.days > 200, 'summary: annualised after ≥ 3 months');
  eq(checkState(S), [], 'checkState: a record built by step is valid');
  // file layout
  const txt = formatPaper(S);
  eq(JSON.parse(txt), S, 'formatPaper: parses back to the same record');
  const navLines = txt.split('\n').filter(l => /^\s+\["\d{4}-\d{2}-\d{2}",[\d.]+\],?$/.test(l)).length;
  eq(navLines, days.length * 4, 'formatPaper: one line per NAV / TASI point (3 tracks + TASI)');
  eq(txt.split('\n').filter(l => /^\s+\["\d{4}-\d{2}-\d{2}","[\d.]+SR","[BS]"/.test(l)).length, S.tracks.main.trades.length + S.tracks.all.trades.length + S.tracks.mainCloud.trades.length, 'formatPaper: one line per trade');
}

// ════════ first build: costs, slots, cash ════════
{
  seed = 5;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; });
  const t0 = todayOf('2027-01-04', U, { tasi: 10000 });
  const { state: S, log } = stepWithLog(null, t0);
  const T = S.tracks.main;
  eq(Object.keys(T.pos).length, 10, 'init: 10 positions when 10 top-25 stocks are in an uptrend');
  const fees = T.trades.reduce((s, t) => s + t[5] * R.costPerSide, 0);
  near(T.nav[0][1], R.startValue - fees, 0.02, 'init: NAV = 100,000 − fees');
  near(fees, R.startValue * R.costPerSide / (1 + R.costPerSide), 0.05, 'init: fees = 0.155 % of the money invested');
  near(T.cash, 0, 0.05, 'init: fully invested — no cash left after fees');
  eq(T.trades.every(t => t[2] === 'B' && t[6] === 'buy'), true, 'init: every trade a buy');
  eq(T.lastRebal, '2027-01-04', 'init: counts as the month\'s rebalance');
  ok(log.some(l => /new record/.test(l)), 'log says a new record started');
  // cash slots: only 3 of the top 25 above their 200-day average
  const U2 = U.map(s => Object.assign({}, s)); U2.forEach((s, i) => { s.ab = i === 2 || i === 11 || i === 40 ? true : i % 2 ? false : null; });
  const S2 = step(null, todayOf('2027-01-04', U2));
  eq(Object.keys(S2.tracks.main.pos).sort(), [U2[2].tk, U2[11].tk].sort(), 'cash slots: only top-25 stocks in an uptrend are bought (rank 41 is not)');
  near(S2.tracks.main.cash / S2.tracks.main.nav[0][1], 0.8, 0.001, 'cash slots: 8 empty slots stay in cash');
  near(S2.tracks.main.pos[U2[2].tk].sh * S2.tracks.main.pos[U2[2].tk].px, S2.tracks.main.nav[0][1] / 10, 0.05, 'cash slots: a position is still 1/10 of the portfolio');
  // no uptrend at all → all cash, no trades
  const U3 = U.map(s => Object.assign({}, s, { ab: false }));
  const S3 = step(null, todayOf('2027-01-04', U3));
  eq([Object.keys(S3.tracks.main.pos).length, S3.tracks.main.cash, S3.tracks.main.trades.length], [0, 100000, 0], 'no stock in an uptrend → everything in cash, nothing traded');
  eq(S3.tracks.main.lastRebal, '2027-01-04', '… and the month still counts as rebalanced');
}

// ════════ idempotent reruns, one rebalance per month, older input ════════
{
  seed = 11;
  const U = universe(80);
  let S = step(null, todayOf('2027-03-01', U, { tasi: 11000 }));
  const t1 = todayOf('2027-03-02', U, { tasi: 11010 });
  const A = step(S, t1), B = step(A, t1);
  eq(formatPaper(B), formatPaper(A), 'same-day rerun with the same data → identical record (byte for byte)');
  // same day, different prices/scores: replaces the day's point, never trades again
  evolve(U); U.forEach(s => { s.c = 100 - s.c; });
  const t1b = todayOf('2027-03-02', U, { tasi: 11050 });
  const C = step(B, t1b);
  eq(C.tracks.main.trades.length, B.tracks.main.trades.length, 'same-day rerun with new prices: no new trades');
  eq([C.tracks.main.nav.length, C.tasi.length], [B.tracks.main.nav.length, B.tasi.length], 'same-day rerun: the day\'s NAV / TASI point is replaced, not added');
  eq(C.tasi[C.tasi.length - 1], ['2027-03-02', 11050], 'same-day rerun: TASI point updated');
  // later in the same month: no trades even with a completely different ranking
  U.forEach(s => { s.c = rnd() * 100; s.ab = true; });
  const D = step(C, todayOf('2027-03-31', U));
  eq(D.tracks.main.trades.length, C.tracks.main.trades.length, 'later builds in the same month never rebalance');
  const E = step(D, todayOf('2027-04-01', U));
  ok(E.tracks.main.trades.length > D.tracks.main.trades.length && E.tracks.main.lastRebal === '2027-04-01', 'first build of the next month rebalances');
  const E2 = step(E, todayOf('2027-04-01', U));
  eq(E2.tracks.main.trades.length, E.tracks.main.trades.length, 'rerun on the rebalance day does not trade again');
  // older input: unchanged
  const { state: F, changed } = stepWithLog(E2, todayOf('2027-03-15', U));
  eq([changed, F === E2], [false, true], 'input older than the record → record unchanged');
  // a skipped month (no builds in May): June's first build rebalances once
  const G = step(E2, todayOf('2027-06-06', U));
  eq(G.tracks.main.lastRebal, '2027-06-06', 'after a gap the next build rebalances');
  eq(G.tracks.main.rebals, E2.tracks.main.rebals + 1, '… once');
}

// ════════ dividends ════════
{
  seed = 21;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 50; });
  const A0 = step(null, todayOf('2027-01-04', U));
  const tkA = U[0].tk, shA = A0.tracks.main.pos[tkA].sh;
  const sec = d => Date.parse(d + 'T07:00:00Z') / 1000;
  const ev = { [tkA]: { d: [[sec('2026-06-01'), 3], [sec('2027-01-04'), 9], [sec('2027-01-20'), 1.5]], s: [] } };
  const A1 = step(A0, todayOf('2027-01-12', U, { events: ev }));
  eq(A1.tracks.main.divs.length, 0, 'dividends before the record and on the buy day (bought ON the ex-date) are not credited; future ex-dates wait');
  const A2 = step(A1, todayOf('2027-01-20', U, { events: ev }));
  eq(A2.tracks.main.divs.map(d => [d[0], d[1], d[2], d[3], d[4]]), [['2027-01-20', tkA, shA, 1.5, Math.round(shA * 1.5 * 1e4) / 1e4]], 'ex-date reached: cash = shares held the day before × amount');
  near(A2.tracks.main.cash - A1.tracks.main.cash, shA * 1.5, 0.001, 'dividend lands in cash');
  const A3 = step(A2, todayOf('2027-01-20', U, { events: ev }));
  const A4 = step(A3, todayOf('2027-01-27', U, { events: ev }));
  eq([A3.tracks.main.divs.length, A4.tracks.main.divs.length], [1, 1], 'credited once (rerun and later builds)');
  eq(A4.tracks.main.cash, A2.tracks.main.cash, 'cash unchanged by the repeats');
  eq(A4.tracks.all.divs.length, 1, 'the all-stocks track holding the same stock gets it too');
  // late event: ex-date 2027-01-14 shows up only on 2027-01-28
  const ev2 = { [tkA]: { d: ev[tkA].d.concat([[sec('2027-01-14'), 0.5]]), s: [] } };
  const A5 = step(A4, todayOf('2027-01-28', U, { events: ev2 }));
  eq(A5.tracks.main.divs.filter(d => d[0] === '2027-01-14').map(d => [d[2], d[5]]), [[shA, '2027-01-28']], 'late event: credited with the shares held before its ex-date, dated when credited');
  // sold at the February rebalance on the ex-date → still entitled; bought on the ex-date → not
  const U2 = U.map(s => Object.assign({}, s)); U2[0].c = 30; U2[59].c = 99;   // A drops out, the last one becomes #1
  const tkZ = U2[59].tk;
  const ev3 = Object.assign({}, ev2, { [tkZ]: { d: [[sec('2027-02-01'), 2]], s: [] } });
  ev3[tkA] = { d: ev2[tkA].d.concat([[sec('2027-02-01'), 0.7]]), s: [] };
  const B1 = step(A5, todayOf('2027-02-01', U2, { events: ev3 }));
  ok(!B1.tracks.main.pos[tkA] && B1.tracks.main.trades.some(t => t[0] === '2027-02-01' && t[1] === tkA && t[2] === 'S'), 'A sold at the February rebalance');
  ok(B1.tracks.main.pos[tkZ] && B1.tracks.main.trades.some(t => t[0] === '2027-02-01' && t[1] === tkZ && t[6] === 'buy'), 'Z bought at the February rebalance');
  eq(B1.tracks.main.divs.filter(d => d[0] === '2027-02-01').map(d => d[1]), [tkA], 'ex-date = rebalance day: the seller gets the dividend, the buyer does not');
  const B2 = step(B1, todayOf('2027-02-10', U2, { events: ev3 }));
  eq(B2.tracks.main.divs.length, B1.tracks.main.divs.length, 'a sold stock\'s dividend is not credited twice later');
}

// ════════ rights issues / capital reductions (no listed split) ════════
{
  seed = 33;
  const U = universe(60); U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 100; });
  const sec = d => Date.parse(d + 'T07:00:00Z') / 1000, tk = U[3].tk, D = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'];
  const B = (c, prev) => ({ basis: { [tk]: { t: c.map((x, i) => sec(D[i])), c, prev: prev ?? null } } });
  const go = (S, d, px, o) => { U[3].px = px; return step(S, todayOf(d, U, o)); }, M = S => S.tracks.main, nav = S => M(S).nav[M(S).nav.length - 1][1];
  U[3].px = 100; const A0 = step(null, todayOf(D[0], U, B([100]))), sh = M(A0).pos[tk].sh, n0 = nav(A0);
  const A = go(A0, D[1], 44, B([40, 44]));   // the source rewrote yesterday 100 → 40, today really +10 %
  near(M(A).pos[tk].sh, sh * 2.5, 1e-4, 'rights issue: shares × old / new basis'); near(nav(A), n0 + sh * 10, 0.05, '… only the real move of the day counts (+10 %)'); eq(M(A).splits.map(x => [x[0], x[1], x[2], x[3], x[6]]), [[D[1], tk, 100, 40, 'cap']], '… one row');
  const A2 = go(go(A, D[1], 42, B([40, 42])), D[2], 42, B([40, 42, 42])); eq(M(A2).splits.length, 1, 'rerun and later days: applied once'); near(nav(A2), n0 + sh * 5, 0.05, '… then normal prices');
  const R1 = go(A0, D[1], 44, B([100, 44], 40)); near(nav(R1), n0 + sh * 10, 0.05, 'old day not rewritten yet: the exchange\'s reference price gives the factor');
  const old = go(A0, D[0], 100, B([40])); eq([M(old).splits.length, nav(old)], [0, n0], 'history rewritten overnight, price still the old one: nothing happens yet');
  let W = go(A0, D[1], 45, B([100, 45], 100)); eq([nav(W), M(W).splits.length, !!M(W).pos[tk].wait], [n0, 0, true], 'no explanation yet: kept at the old price, no loss shown');
  const back = go(W, D[2], 101, B([100, 100, 101], 100)); eq([M(back).splits.length, 'wait' in M(back).pos[tk]], [0, false], 'a one-day wrong price: normal again, no shares added'); near(nav(back), n0 + sh, 0.05, '… right value');
  const S2 = go(W, D[2], 23, { ...B([100, 45, 23], 45), events: { [tk]: { d: [], s: [[sec(D[1]), 2, 1]] } } }); eq([M(S2).splits.length, M(S2).splits[0][6]], [1, undefined], 'a listed split arrives later: booked as a split');
  for (let i = 2; i < 6; i++) W = go(W, D[i], 45, B([100, 45, 45, 45, 45, 45].slice(0, i + 1), 45)); near(nav(W), n0, 0.05, 'never explained: after 5 sessions the jump itself counts as 0 %'); eq(M(W).splits.length, 1, '… once');
  const late = go(A, D[2], 44, { ...B([40, 44, 44]), events: { [tk]: { d: [], s: [[sec(D[1]), 5, 2]] } } }); eq(M(late).splits.length, 1, 'the source lists it as a split days later: not counted twice');
  const ap = go(M(W).splits.length ? W : W, D[5], 45, { ...B([40, 45, 45, 45, 45, 45]), cap: { [tk]: { d: D[1], f: 0.4 } } }); eq([M(ap).splits.length, M(ap).splits[0][3]], [1, 40], 'the source shows its exact factor later: put right once'); near(M(ap).pos[tk].sh, sh * 2.5, 1e-4, '… shares with it');
  const f = go(A0, D[1], 90, B([100, 90], 100)); near(nav(f), n0 - sh * 10, 0.05, 'a normal fall is a loss'); const c5 = go(A0, D[5], 70, B([100, 92, 85, 78, 74, 70], 74)); near(nav(c5), n0 - sh * 30, 0.05, 'a real slide over days without a build is a loss');
  const cr = go(A0, D[1], 400, B([400, 400])); near(nav(cr), n0, 0.05, 'capital reduction: fewer shares, same value');
  const Fe = go(go(A0, D[1], 45, B([100, 45], 100)), '2027-02-01', 45, B([100, 45], 100)); eq(M(Fe).trades.filter(x => x[1] === tk && x[0] === '2027-02-01').length, 0, 'unexplained at a rebalance: not traded');
  let bad = 0; for (const [k, p] of Object.entries(M(A2).pos)) if (Math.abs(sharesBefore(M(A2), k, '9999-12-31') - p.sh) > 1e-4) bad++; eq([bad, checkState(A2)], [0, []], 'positions = trade log + changes replayed; valid record');
}

// ════════ splits ════════
{
  seed = 31;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 40; });
  const A0 = step(null, todayOf('2027-01-04', U));
  const tk = U[3].tk, sh = A0.tracks.main.pos[tk].sh, nav0 = A0.tracks.main.nav[0][1];
  const sec = d => Date.parse(d + 'T07:00:00Z') / 1000;
  // 4-for-3 bonus issue on 2027-01-12: price 40 → 30
  U[3].px = 30;
  const ev = { [tk]: { d: [], s: [[sec('2027-01-12'), 4, 3], [sec('2026-05-01'), 2, 1]] } };
  const A1 = step(A0, todayOf('2027-01-12', U, { events: ev }));
  near(A1.tracks.main.pos[tk].sh, sh * 4 / 3, 1e-5, 'split: shares × 4/3 on the split date (a split before the record is ignored)');
  near(A1.tracks.main.nav[1][1], nav0, 0.01, 'split: portfolio value unchanged (price 40 → 30, shares × 4/3)');
  eq(A1.tracks.main.splits.map(s => [s[0], s[1], s[2], s[3]]), [['2027-01-12', tk, 4, 3]], 'split recorded once');
  const A2 = step(step(A1, todayOf('2027-01-12', U, { events: ev })), todayOf('2027-01-14', U, { events: ev }));
  near(A2.tracks.main.pos[tk].sh, sh * 4 / 3, 1e-5, 'split applied once (rerun and later builds)');
  eq(A2.tracks.main.splits.length, 1, '… one split entry');
  // late split: event arrives two builds after the price already fell
  const tk2 = U[5].tk, sh2 = A2.tracks.main.pos[tk2].sh;
  U[5].px = 20;   // 2-for-1 on 2027-01-17
  const A3 = step(A2, todayOf('2027-01-17', U, { events: ev }));
  ok(A3.tracks.main.nav[A3.tracks.main.nav.length - 1][1] < nav0 - 300, 'before the split event arrives the position looks halved');
  const ev2 = Object.assign({}, ev, { [tk2]: { d: [[sec('2027-01-18'), 0.4]], s: [[sec('2027-01-17'), 2, 1]] } });
  const A4 = step(A3, todayOf('2027-01-19', U, { events: ev2 }));
  near(A4.tracks.main.pos[tk2].sh, sh2 * 2, 1e-5, 'late split: the missing shares are added');
  near(A4.tracks.main.nav[A4.tracks.main.nav.length - 1][1] - A4.tracks.main.divs.reduce((s, d) => s + d[4], 0), nav0, 0.01, 'late split: value restored');
  eq(A4.tracks.main.divs.filter(d => d[1] === tk2).map(d => d[2]), [Math.round(sh2 * 2 * 1e6) / 1e6], 'a dividend after the split counts the post-split shares');
  // the next rebalance trades post-split shares at post-split prices (holdings ≡ log replay)
  const A5 = step(A4, todayOf('2027-02-01', U, { events: ev2 }));
  let bad = 0; for (const [k, p] of Object.entries(A5.tracks.main.pos)) if (Math.abs(sharesBefore(A5.tracks.main, k, '9999-12-31') - p.sh) > 1e-4) bad++;
  eq(bad, 0, 'after splits: positions = trade log + splits replayed');
}

// ════════ vanished / suspended stocks ════════
{
  seed = 41;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 25; });
  const A0 = step(null, todayOf('2027-01-04', U));
  const gone = U[1].tk, sh = A0.tracks.main.pos[gone].sh;
  const U2 = U.filter((s, i) => i !== 1);
  const A1 = step(A0, todayOf('2027-01-05', U2));
  eq([A1.tracks.main.pos[gone].sh, A1.tracks.main.pos[gone].px, A1.tracks.main.pos[gone].stale], [sh, 25, '2027-01-05'], 'vanished stock: kept with its last price, flagged stale');
  near(A1.tracks.main.nav[1][1], A0.tracks.main.nav[0][1], 0.01, 'vanished stock: still counted at its last price');
  const A2 = step(A1, todayOf('2027-02-01', U2));
  eq([A2.tracks.main.pos[gone].sh, A2.tracks.main.trades.some(t => t[0] === '2027-02-01' && t[1] === gone)], [sh, false], 'vanished stock: not traded at the rebalance (no price to trade at)');
  eq(Object.keys(A2.tracks.main.pos).length, 10, '… it keeps its slot; 9 other slots filled');
  // suspended (dl): same treatment, price kept
  const U3 = U.map(s => Object.assign({}, s)); U3[1].px = 25;
  const rows = todayOf('2027-02-02', U3); rows.rows.find(r => r.tk === gone).dl = true; rankRows(rows.rows);
  const A3 = step(A2, rows);
  eq(!!A3.tracks.main.pos[gone].stale, true, 'suspended (dl) stock: still flagged stale');
  const A4 = step(A3, todayOf('2027-02-03', U3));
  eq(A4.tracks.main.pos[gone].stale, undefined, 'price back → flag cleared');
}

// ════════ broken records are refused; expectation / weights notes ════════
{
  seed = 51;
  const U = universe(60);
  const S = step(null, todayOf('2027-01-04', U, { expect: { main: { id: 'hold65t200Main', cagr: 0.152 }, all: { id: 'hold65t200', cagr: 0.152 } } }));
  eq(S.expect.main, { id: 'hold65t200Main', cagr: 0.152 }, 'expectation recorded at the start');
  const S2 = step(S, todayOf('2027-01-05', U, { expect: { main: { id: 'hold65t200Main', cagr: 0.30 }, all: null } }));
  eq(S2.expect.main.cagr, 0.152, 'expectation is frozen (later backtests do not move it)');
  const S3 = step(S2, todayOf('2027-01-06', U, { weights: { fundamental: 30, technical: 0, buffett: 10, peg: 20, dcf: 15, momentum: 25 } }));
  eq(S3.notes, [['2027-01-06', 'default weights 25/0/10/25/15/25 → 30/0/10/20/15/25']], 'a change of the default weights is noted');
  eq(S3.rule.weights, '30/0/10/20/15/25', '… and the record continues with them');
  for (const [bad, why] of [[{ v: 2 }, 'other schema'], [Object.assign(JSON.parse(JSON.stringify(S)), { tracks: { main: S.tracks.main } }), 'track missing'],
    [(() => { const x = JSON.parse(JSON.stringify(S)); x.tracks.main.nav = 'x'; return x; })(), 'nav not a list'], ['garbage', 'not an object']]) {
    let threw = false; try { step(bad, todayOf('2027-01-07', U)); } catch (e) { threw = /broken/.test(e.message); }
    eq(threw, true, `broken stored record (${why}) → step throws, never restarts`);
  }
  let threw = false; try { step(null, { date: '2027-1-7', rows: [] }); } catch (e) { threw = true; }
  eq(threw, true, 'bad input date → throws');
  threw = false; try { step(null, todayOf('2027-01-04', U.slice(0, 10))); } catch (e) { threw = /ranked/.test(e.message); }
  eq(threw, true, 'too few ranked stocks → throws (nothing written)');
  eq(PAPER_SCHEMA, 1, 'schema v1');
}

// ════════ B2: dividend plausibility guard (= the page's _totalReturnCloses rule) + corrections ════════
{
  const { divPlausible, isIntradayBuild, DIV_MAX_FRAC } = await import('../scripts/lib/paper.mjs');
  vm.runInContext(extractFunction('_totalReturnCloses'), ctx);
  const sec = d => Date.parse(d + 'T07:00:00Z') / 1000;
  // parity with the page on random series / ex-dates / amounts (page: the dividend counts ⇔ n === 1)
  seed = 909;
  let agree = 0, cmp = 0, nul = 0;
  for (let k = 0; k < 600; k++) {
    const t = [], c = []; let day = Date.UTC(2026, 0, 4) / 1000;
    for (let i = 0; i < 40; i++) { day += (rnd() < 0.1 ? 20 : 1) * 86400; t.push(day + 7 * 3600); c.push(rnd() < 0.03 ? 0 : Math.round((5 + rnd() * 40) * 100) / 100); }
    const ex = t[0] - 5 * 86400 + Math.floor(rnd() * 50) * 86400, amt = Math.round(rnd() * 30 * 100) / 100 + 0.01;
    const mine = divPlausible({ c, t }, ex, amt);
    if (mine === null) { nul++; continue; }
    cmp++; if (mine === (ctx._totalReturnCloses(c, t, [[ex, amt]]).n === 1)) agree++;
  }
  eq([agree, cmp > 400, nul > 0], [cmp, true, true], `divPlausible ≡ the page's _totalReturnCloses rule on ${cmp} random cases (+ ${nul} not yet decidable)`);
  eq(DIV_MAX_FRAC, 0.5, 'guard: a dividend above 50 % of the price is ignored');

  seed = 61;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 16; });
  const A0 = step(null, todayOf('2027-01-04', U));
  const tkA = U[0].tk, tkB = U[1].tk, shA = A0.tracks.main.pos[tkA].sh;
  const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'];
  const ser = (upTo, px = 16) => ({ c: days.filter(d => d <= upTo).map(() => px), t: days.filter(d => d <= upTo).map(sec) });
  // A: 10 SAR on a 16 SAR stock (the 2250.SR case, 63 %) → ignored; B: 1 SAR → credited
  const ev = { [tkA]: { d: [[sec('2027-01-10'), 10]], s: [] }, [tkB]: { d: [[sec('2027-01-10'), 1]], s: [] } };
  const cl = upTo => ({ [tkA]: ser(upTo), [tkB]: ser(upTo) });
  const r1 = stepWithLog(A0, todayOf('2027-01-10', U, { events: ev, closes: cl('2027-01-10') }));
  eq(r1.state.tracks.main.divs.map(d => [d[1], d[3]]), [[tkB, 1]], 'implausible dividend (63 % of the price) ignored, a normal one credited');
  ok(r1.log.some(l => /ignored — more than 50% of the price/.test(l)), 'the ignored dividend is logged');
  const legacy = step(A0, todayOf('2027-01-10', U, { events: ev }));
  eq(legacy.tracks.main.divs.length, 2, 'no closes passed (old callers) → credited unchecked, as before');
  // waits while there is no close on/after the ex-date, credited once it exists
  const r2 = stepWithLog(A0, todayOf('2027-01-10', U, { events: ev, closes: cl('2027-01-07') }));
  eq([r2.state.tracks.main.divs.length, r2.log.some(l => /waits for a close/.test(l))], [0, true], 'no close on/after the ex-date yet → waits (logged)');
  const r2b = step(r2.state, todayOf('2027-01-11', U, { events: ev, closes: cl('2027-01-11') }));
  eq(r2b.tracks.main.divs.map(d => [d[1], d[5]]), [[tkB, '2027-01-11']], '… credited on the next build (dated when credited)');
  // correction: the events list later shows another amount for the same ex-date → the difference is booked once
  const evC = { [tkB]: { d: [[sec('2027-01-10'), 1.3]], s: [] } };
  const shB = r1.state.tracks.main.divs[0][2];
  const C1 = step(r1.state, todayOf('2027-01-12', U, { events: evC, closes: cl('2027-01-12') }));
  const corr = C1.tracks.main.divs.filter(d => d[6] === 'corr');
  eq(corr.map(d => [d[0], d[1], d[3], d[5]]), [['2027-01-10', tkB, 0.3, '2027-01-12']], 'changed amount 1 → 1.3: one correction row (+0.3 per share, dated when noticed)');
  near(C1.tracks.main.cash - r1.state.tracks.main.cash, shB * 0.3, 0.001, 'correction cash = shares × difference');
  const C2 = step(C1, todayOf('2027-01-13', U, { events: evC, closes: cl('2027-01-13') }));
  eq(C2.tracks.main.divs.length, C1.tracks.main.divs.length, 'correction booked once (later builds with the same amount add nothing)');
  const C3 = step(C2, todayOf('2027-01-13', U, { events: ev, closes: cl('2027-01-13') }));
  eq(C3.tracks.main.divs.filter(d => d[1] === tkB).map(d => d[3]), [1, 0.3, -0.3], 'amount back to 1 → a negative correction');
  eq(checkState(C3), [], 'records with correction rows pass checkState');
  // a split AFTER the ex-date: Yahoo divides the old dividend by it → NOT a correction (ex-date share basis)
  const evS = { [tkB]: { d: [[sec('2027-01-10'), 0.5]], s: [[sec('2027-01-12'), 2, 1]] } };
  const S1 = step(r1.state, todayOf('2027-01-12', U, { events: evS, closes: cl('2027-01-12') }));
  eq([S1.tracks.main.divs.filter(d => d[6] === 'corr').length, S1.tracks.main.splits.length], [0, 1], 'later 2-for-1 split halves Yahoo\'s amount (1 → 0.5): no correction, split applied');
  const lateS = step(A0, todayOf('2027-01-13', U, { events: evS, closes: cl('2027-01-13') }));
  eq(lateS.tracks.main.divs.filter(d => d[1] === tkB).map(d => d[3]), [1], 'dividend first seen after a later split: credited on the ex-date basis (0.5 × 2 = 1 per pre-split share)');
  void shA;
}

// ════════ B2: no rebalance on an intraday build ════════
{
  const { isIntradayBuild } = await import('../scripts/lib/paper.mjs');
  const at = (d, hhmm) => Date.parse(`${d}T${hhmm}:00+03:00`);
  eq([isIntradayBuild('2027-02-01', at('2027-02-01', '12:17')), isIntradayBuild('2027-02-01', at('2027-02-01', '15:29')), isIntradayBuild('2027-02-01', at('2027-02-01', '15:30')),
      isIntradayBuild('2027-01-31', at('2027-02-01', '12:17')), isIntradayBuild('2027-02-01', at('2027-02-02', '01:00')), isIntradayBuild('2027-02-01', null)],
     [true, true, false, false, false, false], 'isIntradayBuild: same Riyadh day before 15:30 → intraday; after the close / older prices / no time → not');
  seed = 71;
  const U = universe(60);
  U.forEach((s, i) => { s.c = 90 - i * 0.5; s.ab = true; s.nomu = false; s.px = 30; });
  const n0 = stepWithLog(null, todayOf('2027-01-04', U, { intraday: true }));
  eq([n0.state, n0.changed, /starts with the first post-close build/.test(n0.log.join(' '))], [null, false, true], 'no record is started on an intraday build');
  const A0 = step(null, todayOf('2027-01-04', U));
  const U2 = U.map(s => Object.assign({}, s)); U2[0].c = 30; U2[59].c = 99;
  const I1 = stepWithLog(A0, todayOf('2027-02-01', U2, { intraday: true }));
  eq([I1.state.tracks.main.lastRebal, I1.state.tracks.main.trades.length, I1.state.tracks.main.nav.map(p => p[0])], ['2027-01-04', A0.tracks.main.trades.length, ['2027-01-04', '2027-02-01']],
     'intraday build in a new month: marks to market (NAV point), no trades');
  ok(I1.log.some(l => /rebalance due, but this build is intraday/.test(l)), 'the skipped rebalance is logged');
  const P1 = step(I1.state, todayOf('2027-02-01', U2));
  eq([P1.tracks.main.lastRebal, P1.tracks.main.nav.length, P1.tracks.main.trades.some(t => t[0] === '2027-02-01')], ['2027-02-01', 2, true], 'first post-close build of the month rebalances (same day: NAV point replaced)');
  // the committed live record still loads and steps with the new code
  const real = JSON.parse(readFileSync(join(ROOT, 'data', 'paper.json'), 'utf8'));
  eq(checkState(real), [], 'data/paper.json (existing record) passes checkState unchanged');
}

// ════════ the mainCloud track added to a running record (2026-12-14) ════════
{
  const strip = S => { const x = JSON.parse(JSON.stringify(S)); delete x.tracks.mainCloud; delete x.expect.mainCloud; return x; };   // = a record written before the track existed
  const J = JSON.stringify;
  const exp3 = { main: { id: 'hold65t200Main', cagr: 0.13 }, all: { id: 'hold65t200', cagr: 0.12 }, mainCloud: { id: 'hold65t200cMain', cagr: 0.177 } };
  // A: all three tracks from day 0. B: an old two-track record until day k, the new code from day k+1 on (adds the track).
  seed = 91; seed2 = 4242;
  const U = universe(120), days = makeDays('2027-01-03', 130), k = 37;
  const inputs = days.map(d => { evolve(U); return todayOf(d, U, { expect: exp3 }); });
  let A = null, B = null;
  inputs.forEach((t, i) => { A = step(A, t); B = step(B, t); if (i <= k) B = strip(B); });
  eq([J(A.tracks.main), J(A.tracks.all), J(A.tasi)], [J(B.tracks.main), J(B.tracks.all), J(B.tasi)], 'main / all / TASI identical whether the cloud track ran from day 0 or was added later (the tracks are independent)');
  ok(A.tracks.main.rebals >= 5 && A.tracks.main.trades.length > 20, 'that comparison spans several monthly rebalances');
  const C = B.tracks.mainCloud;
  const firstOfMonth = days.filter((d, i) => i > k + 1 && d.slice(0, 7) !== days[i - 1].slice(0, 7));
  eq([Object.keys(B.tracks), C.start, C.trades[0][0], C.nav[0][0], C.rebals, C.lastRebal], [['main', 'all', 'mainCloud'], days[k + 1], days[k + 1], days[k + 1], 1 + firstOfMonth.length, firstOfMonth[firstOfMonth.length - 1]],
     'the added track starts on the next build (its own start date), rebalances at once and monthly after that');
  ok(C.trades.filter(t => t[0] === days[k + 1]).every(t => t[2] === 'B' && t[6] === 'buy') && C.trades.some(t => t[0] === days[k + 1]), 'first day of the added track: buys only');
  near(C.nav[0][1], R.startValue - C.trades.filter(t => t[0] === days[k + 1]).reduce((s, t) => s + t[5] * R.costPerSide, 0), 0.02, 'added track: 100,000 SAR minus the fees of its first buys');
  eq(B.expect.mainCloud, exp3.mainCloud, 'added track: its backtest expectation is recorded when it starts');
  eq([J(B.expect.main), J(B.expect.all)], [J(A.expect.main), J(A.expect.all)], '… the other expectations stay as recorded');
  eq(B.start, days[0], 'the record\'s own start date is unchanged');
  eq(checkState(strip(B)), [], 'a record without the cloud track passes checkState');
  eq(checkState(B), [], 'a record with it passes too');
  const sm = summary(B);
  eq([sm.mainCloud.start, sm.main.start], [days[k + 1], days[0]], 'summary: the added track counts from its own start');
  near(sm.mainCloud.days, (Date.parse(days[days.length - 1]) - Date.parse(days[k + 1])) / 864e5, 1e-9, 'summary: days since the track\'s own start');
  const t0 = B.tasi.find(p => p[0] >= days[k + 1]);
  near(sm.mainCloud.tasiRet, B.tasi[B.tasi.length - 1][1] / t0[1] - 1, 1e-12, 'summary: TASI over the same dates as the added track');
  eq(J(JSON.parse(formatPaper(B))), J(B), 'formatPaper: a record with the added track parses back to the same object');
  // rerun on the last day: byte-identical
  eq(formatPaper(step(B, inputs[inputs.length - 1])), formatPaper(B), 'same-day rerun with the added track: byte-identical');
  // frozen expectation of the added track
  const B2 = step(B, todayOf(makeDays(days[days.length - 1], 2)[1], U, { expect: { ...exp3, mainCloud: { id: 'hold65t200cMain', cagr: 0.5 } } }));
  eq(B2.expect.mainCloud.cagr, 0.177, 'added track: expectation frozen (a later backtest does not move it)');
  // no backtest line for it yet → null, filled once when it appears
  const old2 = strip(A);
  const N1 = step(old2, todayOf(makeDays(days[days.length - 1], 2)[1], U, { expect: { main: exp3.main, all: exp3.all } }));
  eq([N1.expect.mainCloud, !!N1.tracks.mainCloud], [null, true], 'no backtest line for the cloud rule yet → track starts, expectation null');
  const N2 = step(N1, todayOf(makeDays(days[days.length - 1], 3)[2], U, { expect: exp3 }));
  eq(N2.expect.mainCloud, exp3.mainCloud, '… recorded once it is available');
  // intraday: the track is not started on an intraday build; the first post-close build starts it
  const dI = makeDays(days[days.length - 1], 2)[1];
  const I1 = stepWithLog(old2, todayOf(dI, U, { intraday: true, expect: exp3 }));
  eq([!!I1.state.tracks.mainCloud, I1.state.expect.mainCloud, I1.log.some(l => /mainCloud: new track waits for the first post-close build/.test(l))], [false, undefined, true], 'intraday build: the new track is not started (logged)');
  eq([J(I1.state.tracks.main.trades), I1.state.tracks.main.nav[I1.state.tracks.main.nav.length - 1][0]], [J(old2.tracks.main.trades), dI], '… the other tracks just mark to market');
  const I2 = stepWithLog(I1.state, todayOf(dI, U, { expect: exp3 }));
  eq([I2.state.tracks.mainCloud.start, I2.state.tracks.mainCloud.lastRebal, I2.log.some(l => /mainCloud: new track/.test(l))], [dI, dI, true], 'first post-close build (same day) starts it and buys');
  // broken cloud track → refused like any broken record
  for (const [mut, why] of [[x => { x.tracks.mainCloud.start = '2027-1-1'; }, 'bad start'], [x => { x.tracks.mainCloud.nav = null; }, 'nav'], [x => { x.tracks.mainCloud = null; }, 'null track'], [x => { x.tracks.mainCloud.cash = 'x'; }, 'cash']]) {
    const x = JSON.parse(J(B)); mut(x);
    let threw = false; try { step(x, inputs[inputs.length - 1]); } catch (e) { threw = /broken/.test(e.message); }
    eq([checkState(x).length > 0, threw], [true, true], `broken cloud track (${why}) → checkState fails, step throws (never restarts)`);
  }
  // the committed two-track record gains the track at its next post-close build; main / all stay as they were (same month → no trades)
  const real = JSON.parse(readFileSync(join(ROOT, 'data', 'paper.json'), 'utf8'));
  if (!real.tracks.mainCloud) {
    const held = new Set([...Object.keys(real.tracks.main.pos), ...Object.keys(real.tracks.all.pos)]);
    const UR = [...held].map((tk, i) => ({ tk, nomu: tk.startsWith('9'), c: 70 + i, ab: true, ac: i % 2 === 0, px: 20 })).concat(universe(40).map(u => Object.assign(u, { ab: true, ac: true })));
    const day = real.updated.slice(0, 8) + String(Math.min(28, +real.updated.slice(8) + 1)).padStart(2, '0');
    const RS = stepWithLog(real, todayOf(day, UR, { expect: exp3 }));
    eq([J(RS.state.tracks.main.trades), J(RS.state.tracks.all.trades), RS.state.tracks.mainCloud.start, RS.state.tracks.mainCloud.lastRebal],
       [J(real.tracks.main.trades), J(real.tracks.all.trades), day, day], 'data/paper.json + the new code: main / all trade logs untouched (same month), mainCloud starts and buys');
    eq(checkState(RS.state), [], '… and the result is a valid record');
  } else passed += 2;
}

console.log(`paper (live track record) tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
