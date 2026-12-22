#!/usr/bin/env node
// Interest rates (scripts/lib/rates.mjs): Treasury / BIS parsing, merges that never drop a day, repo change points,
// point-in-time lookups, which files to fetch, the snapshot block and the job wiring. Imported by tests/run_tests.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUstCsv, parseBisCsv, mergeDaily, mergeSteps, valueAt, ustYearsToFetch, repoStartISO, buildRatesBlock, describeRates, ustUrl, bisRepoUrl, RATES_V } from '../scripts/lib/rates.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? pass++ : fail++; if (!ok) console.log('✗', msg, '\n   got', JSON.stringify(a), '\n   want', JSON.stringify(b)); };

// Treasury CSV (2025+ layout with the "1.5 Month" column; newest day first; a holiday row with an empty 10 Yr cell)
const UST = 'Date,"1 Mo","1.5 Month","2 Mo","3 Mo","4 Mo","6 Mo","1 Yr","2 Yr","3 Yr","5 Yr","7 Yr","10 Yr","20 Yr","30 Yr"\n'
  + '12/14/2026,4.30,4.29,4.28,4.25,4.20,4.10,3.95,3.90,3.95,4.20,4.50,4.86,5.10,5.05\n'
  + '12/11/2026,4.31,4.30,4.28,4.25,4.20,4.10,3.96,3.91,3.96,4.21,4.51,,5.11,5.06\n'
  + '12/10/2026,4.31,4.30,4.28,4.25,4.20,4.10,3.96,3.91,3.96,4.21,4.51,4.80,5.11,5.06\n';
eq(parseUstCsv(UST), [['2026-12-10', 4.8], ['2026-12-14', 4.86]], 'Treasury CSV: 10-year column found by its header (not position), ascending, empty cell skipped');
const UST21 = 'Date,1 Mo,2 Mo,3 Mo,6 Mo,1 Yr,2 Yr,3 Yr,5 Yr,7 Yr,10 Yr,20 Yr,30 Yr\n12/31/2021,0.06,0.05,0.05,0.19,0.39,0.73,0.97,1.26,1.44,1.52,1.94,1.90\n';
eq(parseUstCsv(UST21), [['2021-12-31', 1.52]], 'older layout (no 1.5 Month column) → same 10-year value');
eq([parseUstCsv('<html>error</html>'), parseUstCsv('Date,1 Mo\n01/02/2024,5.5\n'), parseUstCsv(null)], [null, null, null], 'not the Treasury CSV / no 10-year column → null');
eq(parseUstCsv('Date,10 Yr\n01/02/2024,55\n01/03/2024,4.1\n'), [['2024-01-03', 4.1]], 'implausible value (> 20 %) rejected');
// BIS CSV
const BIS = 'FREQ,REF_AREA,UNIT_MEASURE,UNIT_MULT,TIME_FORMAT,COMPILATION,DECIMALS,SOURCE_REF,SUPP_INFO_BREAKS,TITLE,TIME_PERIOD,OBS_VALUE,OBS_STATUS,OBS_CONF,OBS_PRE_BREAK\n'
  + 'D,SA,368,0,,From 1 Jan 2000 onwards: official market repo rate.,4,Saudi Arabian Monetary Authority,, Central bank policy rates - Saudi Arabia - Daily - End of period,2026-09-16,4.5,A,F,\n'
  + 'D,SA,368,0,,From 1 Jan 2000 onwards: official market repo rate.,4,Saudi Arabian Monetary Authority,, Central bank policy rates - Saudi Arabia - Daily - End of period,2026-09-15,4.25,A,F,\n';
eq(parseBisCsv(BIS), [['2026-09-15', 4.25], ['2026-09-16', 4.5]], 'BIS CSV: TIME_PERIOD / OBS_VALUE by header, ascending');
eq(parseBisCsv('nothing'), null, 'not a BIS CSV → null');
// merges
const m1 = mergeDaily([['2026-12-10', 4.8], ['2026-12-11', 4.82]], [['2026-12-11', 4.83], ['2026-12-14', 4.86]]);
eq([m1.series, m1.added, m1.revised], [[['2026-12-10', 4.8], ['2026-12-11', 4.83], ['2026-12-14', 4.86]], 1, 1], 'daily merge: union, fresh wins a revision, an old day the fresh file lacks is kept');
eq(mergeDaily(null, [['bad', 1], ['2026-01-01', 99], ['2026-01-02', 4]]).series, [['2026-01-02', 4]], 'bad dates / values never enter');
const prevSteps = [['2025-10-29', 4.5], ['2025-12-10', 4.25]];
const daily = d0 => { const out = []; for (let t = Date.parse(d0 + 'T00:00:00Z'), k = 0; k < 30; k++, t += 864e5) out.push([new Date(t).toISOString().slice(0, 10), new Date(t).toISOString().slice(0, 10) >= '2026-09-16' ? 4.5 : 4.25]); return out; };
const ms1 = mergeSteps(prevSteps, daily('2026-08-20'));
eq([ms1.steps, ms1.changed, ms1.asOf], [[['2025-10-29', 4.5], ['2025-12-10', 4.25], ['2026-09-16', 4.5]], 1, '2026-09-18'], 'repo steps: a new step from the fresh daily window; earlier steps kept');
const ms2 = mergeSteps(ms1.steps, daily('2026-09-17'));
eq([ms2.steps, ms2.changed], [ms1.steps, 0], 'same value repeated in the next window → nothing changes');
eq(mergeSteps(prevSteps, []).steps, prevSteps, 'empty fresh window → previous steps unchanged');
// point-in-time lookups
const st = ms1.steps;
eq([valueAt(st, '2025-01-01'), valueAt(st, '2025-10-29'), valueAt(st, '2026-09-15'), valueAt(st, '2026-12-31')], [null, 4.5, 4.25, 4.5], 'valueAt: on or before the day; null before the first entry');
// what to fetch
const NOW = Date.UTC(2026, 11, 15);
eq(ustYearsToFetch(null, NOW), [2021, 2022, 2023, 2024, 2025, 2026], 'nothing stored → every year since 2021 once');
eq(ustYearsToFetch([['2021-01-04', 0.93], ['2026-12-11', 4.8]], NOW), [2026], 'history stored → only the current year');
eq(ustYearsToFetch([['2021-01-04', 0.93], ['2025-12-31', 4.18]], Date.UTC(2026, 0, 2)), [2025, 2026], 'first days of January → last year too (its last days)');
eq(ustYearsToFetch([['2024-01-02', 4.0], ['2026-12-11', 4.8]], NOW).length, 6, 'history does not reach 2021 → full backfill');
eq([repoStartISO(null), repoStartISO({ asOf: '2026-11-30', steps: [['2026-09-16', 4.5]] })], ['2019-01-01', '2026-10-01'], 'BIS window: from 2019 the first time, else 60 days before the last published day');
eq([ustUrl(2026).includes('daily-treasury-rates.csv/2026'), bisRepoUrl('2026-10-01').includes('WS_CBPOL/D.SA')], [true, true], 'source URLs');
// block
const b1 = buildRatesBlock(null, { ust: [['2026-12-14', 4.86]], repo: daily('2026-08-20'), tvRepo: { v: 4.5, at: '2026-12-15' }, nowMs: NOW });
eq([b1.block.v, b1.block.us10y.d.length, b1.block.repo.steps.length, b1.block.repo.now], [RATES_V, 1, 2, { v: 4.5, at: '2026-12-15', src: 'TradingView' }], 'first block: both sources + TradingView current repo');
const b2 = buildRatesBlock(b1.block, { ust: null, repo: null, tvRepo: null, nowMs: NOW + 864e5 });
eq([b2.block.us10y, b2.block.repo.steps, b2.info.usFetched], [b1.block.us10y, b1.block.repo.steps, false], 'both fetches failed → previous block carried forward unchanged');
eq(buildRatesBlock(null, { nowMs: NOW }).block, null, 'nothing fetched, nothing stored → no block');
const b3 = buildRatesBlock(b1.block, { tvRepo: { v: 4.75, at: '2026-12-20' }, nowMs: NOW });
eq(b3.block.repo.now.chg, '2026-12-20', 'TradingView\'s value was seen to change → the change day is kept');
eq(/TradingView shows 4\.75% \(2026-12-20\) — newer: it changed on 2026-12-20/.test(describeRates(b3.block, b3.info)), true, 'log flags a TradingView value BIS has not published yet');
eq(/^Rates: US 10-yr 4\.86% \(2026-12-14; 1 days since 2026-12-14, 1 new\) · SAMA repo 4\.50% since 2026-09-16/.test(describeRates(b1.block, b1.info)), true, 'log line');
// job wiring
const job = readFileSync(join(ROOT, 'scripts', 'fetch_market_data.mjs'), 'utf8'), wf = readFileSync(join(ROOT, '.github', 'workflows', 'market-data.yml'), 'utf8');
eq([/buildRatesBlock\(prevSnap\?\.rates/.test(job), /\.\.\.\(rates \? \{ rates \} : \{\}\)/.test(job), /'scripts\/lib\/rates\.mjs'/.test(wf)], [true, true, true], 'job: merged with the previous block, written into the snapshot; workflow runs on lib changes');
console.log(`rates tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
