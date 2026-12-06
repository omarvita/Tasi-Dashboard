#!/usr/bin/env node
// Market job dividend helpers (scripts/lib/dividends.mjs): the quote dividend-yield guard (B2 item 5) and the additive
// `divPay` dividend PAYMENT dates (v7 dividendDate / quoteSummary calendarEvents — mocked; the sandbox cannot reach Yahoo).
// Run: node tests/dividends.test.mjs — also imported by tests/run_tests.mjs. Sets a non-zero exit code on failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { impliedYield, guardQuoteDy, parseCalendarEvents, pairPayDate, mergeDivPay, collectDivPay, DY_MAX, PAY_MAX_DAYS } from '../scripts/lib/dividends.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const DAY = 86400, NOW = Date.UTC(2026, 11, 5, 12) / 1000;
const ago = d => NOW - d * DAY;

// ── implied yield + quote dy guard ──
{
  eq(impliedYield([[ago(400), 1], [ago(300), 1], [ago(100), 0.5]], 50, NOW), 0.03, 'implied yield: dividends of the last 13 months ÷ price (400 days ago left out)');
  eq(impliedYield([], 0, NOW), null, 'implied yield: no price → null');
  const events = { fetched: NOW * 1000, data: { 'A.SR': { d: [[ago(200), 2]] }, 'C.SR': { d: [[ago(3000), 5]] }, 'D.SR': { d: [[ago(100), 1], [ago(280), 1]] } } };
  const quotes = { 'A.SR': { p: 50, dy: 0.04 }, 'B.SR': { p: 10, dy: 0.359 }, 'C.SR': { p: 20, dy: 0.06 }, 'D.SR': { p: 40, dy: 0.18 },
                   'E.SR': { p: 30, dy: 0.008 }, 'F.SR': { p: 30, dy: null }, 'G.SR': { p: 30, dy: 0.25 } };
  const g = guardQuoteDy(quotes, events, NOW);
  eq(g.nulled.map(x => x.tk), ['B.SR', 'C.SR', 'D.SR', 'G.SR'], 'guard: > 20 % (B 35.9 %, G 25 %), no dividend in 13 months (C), > 3× the event yield (D 18 % vs 5 %) → nulled');
  eq([quotes['A.SR'].dy, quotes['E.SR'].dy, quotes['B.SR'].dy, quotes['D.SR'].dy], [0.04, 0.008, null, null], 'guard: consistent (A) and ≤ 1 % without dividends (E) kept; nulled ones set to null in place');
  eq([g.checked, g.nulled.find(x => x.tk === 'D.SR').implied], [6, 0.05], 'guard: counts and the implied yield for the log');
  const q2 = { 'C.SR': { p: 20, dy: 0.06 }, 'B.SR': { p: 10, dy: 0.359 } };
  eq(guardQuoteDy(q2, null, NOW).nulled.map(x => x.tk), ['B.SR'], 'guard without usable events: only the > 20 % rule');
  eq(guardQuoteDy({ 'C.SR': { p: 20, dy: 0.06 } }, { fetched: 0, data: {} }, NOW).nulled.length, 0, 'guard: events never fetched (fetched 0) → event rule off');
  eq(DY_MAX, 0.2, 'DY_MAX 20 %');
}

// ── payment dates: parsing + pairing ──
{
  eq(parseCalendarEvents({ quoteSummary: { result: [{ calendarEvents: { dividendDate: { raw: 1790000000, fmt: 'x' }, exDividendDate: { raw: 1788000000 } } }] } }), { pay: 1790000000, ex: 1788000000 }, 'calendarEvents {raw} values');
  eq(parseCalendarEvents({ quoteSummary: { result: [{ calendarEvents: { dividendDate: 1790000000000 } }] } }), { pay: 1790000000, ex: null }, 'calendarEvents: plain ms number tolerated, ex missing');
  eq([parseCalendarEvents({ quoteSummary: { result: [{ calendarEvents: {} }] } }), parseCalendarEvents({ quoteSummary: { result: [] } }), parseCalendarEvents(null)], [null, null, null], 'calendarEvents: nothing usable → null');
  const ev = [[ago(400), 1], [ago(40), 1.5]];
  eq(pairPayDate(ev, ago(20), null), [ago(40), ago(20)], 'pair: latest event ex-date ≤ the payment date');
  eq(pairPayDate(ev, ago(20), ago(40) + 3600), [ago(40), ago(20)], 'pair: Yahoo ex-date on the same day → the event\'s own timestamp');
  eq(pairPayDate(ev, NOW + 30 * DAY, NOW + 5 * DAY), [NOW + 5 * DAY, NOW + 30 * DAY], 'pair: upcoming ex-date not yet in the events → Yahoo\'s ex-date');
  eq(pairPayDate(ev, ago(60), ago(40)), null, 'sanity: payment before the ex-date → dropped');
  eq(pairPayDate([[ago(300), 1]], ago(20), null), null, `sanity: payment > ${PAY_MAX_DAYS} days after the only ex-date → dropped`);
  eq(pairPayDate([], ago(20), null), null, 'no ex-date at all → no pair');
}

// ── merge across runs ──
{
  const prev = { 'A.SR': [[ago(400), ago(380)], [ago(40), ago(25)]], 'OLD.SR': [[ago(5000), ago(4990)]] };
  const m = mergeDivPay(prev, { 'A.SR': [[ago(40) + 60, ago(20)], [ago(5), NOW + 10 * DAY]], 'B.SR': [[ago(30), ago(10)]] }, NOW);
  eq(m.data['A.SR'], [[ago(400), ago(380)], [ago(40) + 60, ago(20)], [ago(5), NOW + 10 * DAY]], 'merge: accumulated, same ex-day → newest observation wins (revised pay date)');
  eq([m.added, m.changed, !!m.data['OLD.SR'], m.data['B.SR'].length], [2, 1, false, 1], 'merge: counts; > 11 years old dropped; new stock added');
  eq(mergeDivPay(null, { 'X.SR': [[ago(10), ago(30)]] }, NOW).data, {}, 'merge: an invalid pair (pay before ex) never enters');
}

// ── collect: v7 first, calendarEvents only where it matters, polite, never fatal ──
{
  const events = { fetched: 1, data: {
    'V.SR': { d: [[ago(50), 1]] },            // v7 has the date
    'R.SR': { d: [[ago(30), 1]] },            // recent ex-date, no v7 → calendarEvents
    'K.SR': { d: [[ago(20), 1]] },            // recent but already known → no request
    'O.SR': { d: [[ago(200), 1]] },           // old ex-date only → no request
    'F.SR': { d: [[ago(10), 1]] } } };        // calendarEvents fails
  const quoteDiv = { 'V.SR': { pay: ago(35), ex: null }, 'U.SR': { pay: null, ex: NOW + 3 * DAY } };   // U: upcoming ex in v7 only
  const asked = [];
  const get = async tk => {
    asked.push(tk);
    if (tk === 'F.SR') throw new Error('HTTP 401');
    if (tk === 'R.SR') return { quoteSummary: { result: [{ calendarEvents: { dividendDate: { raw: ago(5) }, exDividendDate: { raw: ago(30) } } }] } };
    if (tk === 'U.SR') return { quoteSummary: { result: [{ calendarEvents: { dividendDate: { raw: NOW + 20 * DAY }, exDividendDate: { raw: NOW + 3 * DAY } } }] } };
    return { quoteSummary: { result: [{ calendarEvents: {} }] } };
  };
  const prev = { fetched: 5, data: { 'K.SR': [[ago(20), ago(5)]] } };
  const waits = [];
  const r = await collectDivPay({ tickers: ['F.SR', 'K.SR', 'O.SR', 'R.SR', 'U.SR', 'V.SR'], quoteDiv, events, prev, get, nowSec: NOW, quotesOk: true, wait: async ms => { waits.push(ms); } });
  eq(asked.sort(), ['F.SR', 'R.SR', 'U.SR'], 'calendarEvents asked only for recent / upcoming ex-dates without a v7 date and not already known');
  eq([r.stats.v7, r.stats.ce, r.stats.ceFail, r.stats.ceReq], [1, 2, 1, 2], 'stats: 1 from v7, 2 from calendarEvents, 1 failed request (not fatal)');
  eq(r.block.data['V.SR'], [[ago(50), ago(35)]], 'v7 pay date paired with the event ex-date');
  eq([r.block.data['R.SR'], r.block.data['U.SR'], r.block.data['K.SR']], [[[ago(30), ago(5)]], [[NOW + 3 * DAY, NOW + 20 * DAY]], [[ago(20), ago(5)]]], 'calendarEvents pairs + the previous pair carried');
  eq([r.block.stats.stocks, r.block.stats.pairs, r.block.fetched, waits.length], [4, 4, NOW * 1000, 3], 'block: stocks / pairs totals, fetched = now, one pause per request');
  const r2 = await collectDivPay({ tickers: ['R.SR'], quoteDiv: {}, events, prev: r.block, get: null, nowSec: NOW + 60, quotesOk: false });
  eq([r2.block.data, r2.block.fetched], [r.block.data, NOW * 1000], 'no crumb (get null) and no quotes: previous pairs and fetched carried');
  let n = 0;
  const r3 = await collectDivPay({ tickers: Array.from({ length: 20 }, (_, i) => `S${i}.SR`), quoteDiv: {}, events: { fetched: 1, data: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`S${i}.SR`, { d: [[ago(3), 1]] }])) },
    prev: null, get: async () => { n++; throw new Error('HTTP 429'); }, nowSec: NOW, wait: async () => {} });
  eq([n, r3.stats.ceFail], [8, 8], '8 failures in a row → calendarEvents stops for this run');
  let m = 0;
  await collectDivPay({ tickers: Array.from({ length: 90 }, (_, i) => `M${i}.SR`), quoteDiv: {}, events: { fetched: 1, data: Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`M${i}.SR`, { d: [[ago(3), 1]] }])) },
    prev: null, get: async () => { m++; return {}; }, nowSec: NOW, wait: async () => {} });
  eq(m, 60, 'at most 60 calendarEvents requests per run');
}

// ── wiring in the market job ──
{
  const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
  eq([/guardQuoteDy\(quotes, events,/.test(job), /collectDivPay\(\{ tickers, quoteDiv: qd, events, prev: prevSnap\?\.divPay/.test(job), /\.\.\.\(divPay \? \{ divPay \} : \{\}\)/.test(job),
      /quoteDivDates\[q\.symbol\] = \{ pay: q\.dividendDate/.test(job), /modules=calendarEvents&crumb=/.test(job), /dividend pay dates: \$\{r\.block\.stats\.stocks\} stocks \(v7 \$\{r\.stats\.v7\}, calendarEvents \$\{r\.stats\.ce\}\), pairs total/.test(job)],
     [true, true, true, true, true, true], 'fetch_market_data: dy guard after events, divPay collected + written (additive), v7 dates captured, calendarEvents with the crumb, log line');
}

console.log(`dividends tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
