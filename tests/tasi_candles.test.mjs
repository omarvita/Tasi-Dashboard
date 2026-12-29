#!/usr/bin/env node
// TASI index candles (bars recorded from TradingView's scanner, data/ohlcv/TASI.json), daily candles up to 1 year, and the
// automatic Google Drive copy plan. Imported by tests/run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { tasiBarFromScan, mergeTasiBar, tasiScanBody, formatOhlcvFile, TASI_TV_TICKER } from '../scripts/lib/ohlcv.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? pass++ : fail++; if (!ok) console.log('✗', msg, '\n   got', JSON.stringify(a), '\n   want', JSON.stringify(b)); };

// ── server: one bar per trading day from the scanner ──
const day = (iso, hh = 12) => Date.parse(`${iso}T${String(hh).padStart(2, '0')}:00:00Z`);   // UTC; Riyadh = +3
const tasi = { closes: [10111.5, 9992.91], timestamps: [day('2026-12-13', 12) / 1000, day('2026-12-14', 12) / 1000] };
const reply = (o, h, l, c, v) => ({ totalCount: 1, data: [{ s: TASI_TV_TICKER, d: [o, h, l, c, v] }] });
const afterClose = day('2026-12-14', 13);   // 16:00 Riyadh
const b = tasiBarFromScan(reply(10092.71, 10100.63, 9973.17, 9992.91, 171967881), tasi, afterClose);
eq([b.why, b.t[0], b.o[0], b.h[0], b.l[0], b.c[0], b.v[0]], [undefined, tasi.timestamps[1], 10092.71, 10100.63, 9973.17, 9992.91, 171967881], 'bar dated to the snapshot\'s latest TASI day, values as the scanner gives them');
eq(typeof tasiBarFromScan(reply(10092.71, 10100.63, 9973.17, 9992.91, 1), tasi, day('2026-12-14', 10)).why, 'string', 'intraday (13:00 Riyadh) → not recorded yet (final from 15:30, like the stock bars)');
eq(/≠/.test(tasiBarFromScan(reply(10092.71, 10100.63, 9700, 9800, 1), tasi, afterClose).why), true, 'TradingView close differs from the snapshot close by > 0.5 % → skipped, never guessed');
eq(typeof tasiBarFromScan(reply(10092.71, 10000, 9973.17, 9992.91, 1), tasi, afterClose).why, 'string', 'high below open → inconsistent bar refused');
eq(typeof tasiBarFromScan({ data: [] }, tasi, afterClose).why, 'string', 'no TASI row → refused');
eq(typeof tasiBarFromScan(null, tasi, afterClose).why, 'string', 'no reply → refused');
eq(tasiScanBody(), { symbols: { tickers: ['TADAWUL:TASI'] }, columns: ['open', 'high', 'low', 'close', 'volume'] }, 'scanner request: TADAWUL:TASI open/high/low/close/volume');
// merge: first day, same again, revised same day, next day
const m1 = mergeTasiBar(null, b, afterClose);
eq([m1.changed, m1.out.n, m1.out.tk, m1.out.schema], [true, 1, '^TASI', 1], 'first bar → a new file with 1 day');
const m2 = mergeTasiBar(m1.out, b, afterClose + 36e5);
eq([m2.changed, m2.out === m1.out], [false, true], 'the same bar again (a second run that day) → unchanged, nothing written');
const b2 = { ...b, h: [10120], c: [9992.91] };
const m3 = mergeTasiBar(m1.out, b2, afterClose + 2 * 36e5);
eq([m3.changed, m3.out.n, m3.out.h[0]], [true, 1, 10120], 'a revised bar for the same day replaces it (fresh wins)');
const tasi2 = { closes: [...tasi.closes, 10050], timestamps: [...tasi.timestamps, day('2026-12-15', 12) / 1000] };
const b3 = tasiBarFromScan(reply(9990, 10060, 9985, 10050, 150000000), tasi2, day('2026-12-15', 13));
const m4 = mergeTasiBar(m3.out, b3, day('2026-12-15', 13));
eq([m4.out.n, m4.out.c], [2, [9992.91, 10050]], 'next trading day → appended; older days never dropped');
const txt = formatOhlcvFile(m4.out);
eq(JSON.parse(txt).c, [9992.91, 10050], 'file layout parses back (same format as the stock files)');
// job wiring
const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8');
eq([/async function updateTasiOhlcStep\(tasiSnap\)/.test(job), /fetchText\(TV_SCAN_URL, \{ method: 'POST'[^)]*tasiScanBody\(\)/.test(job), /await updateTasiOhlcStep\(tasi\);/.test(job), /TASI_OHLCV_FILE/.test(job)],
   [true, true, true, true], 'job: TradingView scanner call, after the stock OHLCV step, writes data/ohlcv/TASI.json');

// ── page: extracted pure parts ──
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const fn = name => { const i = html.indexOf(`function ${name}(`); if (i < 0) throw new Error(name); let d = 0; for (let k = html.indexOf('{', html.indexOf(')', i)); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } };
const ctx = vm.createContext({});
vm.runInContext(html.match(/const _GD_AUTO_OFF_LS=[^\n]+;/)[0], ctx);
for (const n of ['_gdAutoPlan', '_candleUnit', '_ohlcvCode']) vm.runInContext(fn(n), ctx);
const plan = o => vm.runInContext('_gdAutoPlan', ctx)(o);
const now = Date.UTC(2026, 11, 14), wk = 7 * 864e5;
eq(plan({ on: false, token: true, now }).go, false, 'auto copies off → nothing');
eq(plan({ on: true, token: false, now }).why, 'Google Drive is not connected', 'no Drive → waits');
eq(plan({ on: true, token: true, conn: { saveData: true }, now }).go, false, 'Data Saver on → waits');
eq(plan({ on: true, token: true, conn: { type: 'cellular' }, now }).why, 'waiting for Wi-Fi', 'mobile data → waits for Wi-Fi');
eq(plan({ on: true, token: true, conn: { effectiveType: 'slow-2g' }, now }).go, false, 'very slow connection → waits');
eq(plan({ on: true, token: true, conn: { type: 'wifi' }, last: {}, now }), { go: true, ohlcv: true, data: true, why: '' }, 'Wi-Fi, never copied → both copies run');
eq(plan({ on: true, token: true, conn: {}, last: { ohlcv: now - 3 * 864e5, data: now - 3 * 864e5 }, now }).go, false, 'desktop (no connection type), copied 3 days ago → not due');
eq(plan({ on: true, token: true, conn: {}, last: { ohlcv: now - wk, data: now - 2 * 864e5 }, now }), { go: true, ohlcv: true, data: false, why: '' }, 'only the part that is 7 days old is due');
const unit = vm.runInContext('_candleUnit', ctx);
eq([unit(21, 350), unit(252, 350), unit(260, 350), unit(504, 350), unit(1260, 350)], ['day', 'day', 'day', 'week', 'month'], 'candles: one per day up to 1 year (owner), weekly 2Y, monthly 5Y on a phone');
eq([vm.runInContext("_ohlcvCode('^TASI')", ctx), vm.runInContext("_ohlcvCode('1120.SR')", ctx), vm.runInContext("_ohlcvCode('X')", ctx)], ['TASI', '1120', null], '^TASI → data/ohlcv/TASI.json; stocks → their code');
eq([/id="tasi-st-candles"/.test(html), /_ohlcvLoad\('\^TASI'/.test(html), /\.concat\(\['\^TASI'\]\)/.test(html)], [true, true, true], 'TASI chart has the Line | Candles switch, loads the index bars, and the Drive copy includes them');
eq([/_gdAutoKick\(\); if \(typeof _divGdKick === 'function'\) _divGdKick\(25e3\); \} catch \(e\) \{\}   \/\/ weekly automatic Drive copies/.test(html), /uploadType=resumable/.test(html), /'X-Upload-Content-Length'/.test(html)], [true, true, true], 'automatic copies start after the Drive merge; big files use Google\'s resumable upload');

console.log(`tasi candles / auto copy tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
