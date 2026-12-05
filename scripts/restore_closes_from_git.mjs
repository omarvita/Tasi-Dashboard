#!/usr/bin/env node
// ONE-OFF RESTORE of daily closes the market job lost before 2026-12-05, when every run REPLACED the stored stock /
// ETF closes with Yahoo's rolling 5-year window (2026-11-15 vanished for every stock; the first close moved forward
// ~1 day per day). Reads data/market_snapshot.json as committed at earlier git revisions and fills the days the
// CURRENT file lacks — the current file's values always win; an older snapshot only adds missing days, rescaled
// onto today's basis when Yahoo applied a split in between, dropped (and counted) when the overlap disagrees
// (scripts/lib/closes_merge.mjs, the same rules the job now uses every run). Revisions are read NEWEST → OLDEST, so a
// missing day comes from the newest snapshot that has it. Only `closes` and `external[*].closes/timestamps` change;
// everything else in the file is written back untouched (plain JSON, or encrypted exactly like the jobs when
// DATA_ENCRYPT=1 + DATA_KEY are set; an encrypted revision is opened with DATA_KEY).
//
//   node scripts/restore_closes_from_git.mjs --dry-run          summary only, nothing written
//   node scripts/restore_closes_from_git.mjs                    restore into data/market_snapshot.json
//   options: --revs <rev,rev,…>   only these revisions (default: EVERY commit that touched the file, newest first)
//            --since YYYY-MM-DD   only commits on/after this date      --max N   at most N revisions
//            --file <path>        snapshot to restore (default data/market_snapshot.json)   --out <path> write elsewhere
// Run it on the LATEST main right before deploying (the market Action rewrites the file 3×/day), then commit the file.
// A shallow clone only sees part of the history — `git fetch --unshallow` first to restore the most.
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { readDataJSON, writeDataJSON, isEnvelope, decryptEnvelope } from './lib/data_crypto.mjs';
import { fillFromOlderSnapshot, newRestoreAcc, closesSpan } from './lib/closes_merge.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const DRY = args.includes('--dry-run');
const FILE = resolve(opt('--file') || join(ROOT, 'data', 'market_snapshot.json'));
const OUT = resolve(opt('--out') || FILE);
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

if (!existsSync(FILE)) { console.error(`✗ ${FILE} not found`); process.exit(1); }
const cur = readDataJSON(FILE);
if (!cur || typeof cur !== 'object' || !cur.closes) { console.error(`✗ ${FILE} has no closes`); process.exit(1); }
const rel = relative(ROOT, FILE).split('\\').join('/');

let revs;
if (opt('--revs')) revs = opt('--revs').split(',').map(s => s.trim()).filter(Boolean);
else {
  const logArgs = ['log', '--format=%H %cI'];
  if (opt('--since')) logArgs.push(`--since=${opt('--since')}T00:00:00Z`);
  logArgs.push('--', rel);
  revs = git(...logArgs).trim().split('\n').filter(Boolean).map(l => l.split(' ')[0]);
}
if (opt('--max')) revs = revs.slice(0, Number(opt('--max')));
let shallow = false;
try { shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true'; } catch (e) {}

const before = closesSpan(cur.closes);
const beforeExt = Object.values(cur.external || {}).reduce((s, e) => s + ((e && e.timestamps) || []).length, 0);
const acc = newRestoreAcc(cur);
let oldestRev = null, oldestDate = null, unreadable = 0;
const t0 = Date.now();
for (const rev of revs) {
  let old;
  try {
    const raw = JSON.parse(git('show', `${rev}:${rel}`));
    old = isEnvelope(raw) ? decryptEnvelope(raw, process.env.DATA_KEY) : raw;
  } catch (e) { unreadable++; console.warn(`  ${rev.slice(0, 7)}: skipped (${String(e.message || e).split('\n')[0].slice(0, 100)})`); continue; }
  if (!old || !old.closes) { unreadable++; continue; }
  fillFromOlderSnapshot(cur, old, acc);
  oldestRev = rev; oldestDate = old.generatedISO || oldestDate;
}
const after = closesSpan(cur.closes);
const afterExt = Object.values(cur.external || {}).reduce((s, e) => s + ((e && e.timestamps) || []).length, 0);

// ── summary ──
const totalDays = Object.values(acc.stocks).reduce((s, n) => s + n, 0);
console.log(`Restore of ${rel}${DRY ? ' (DRY RUN — nothing written)' : ''}`);
console.log(`  revisions read: ${acc.snaps} of ${revs.length}${unreadable ? ` (${unreadable} unreadable / without closes)` : ''}, oldest ${oldestRev ? oldestRev.slice(0, 7) : '—'} (${oldestDate || '—'}) · ${((Date.now() - t0) / 1000).toFixed(1)} s${shallow ? ' · ⚠ SHALLOW clone — run `git fetch --unshallow` to read the full history' : ''}`);
console.log(`  stock closes: ${before.n} → ${after.n} points (+${totalDays} days on ${Object.keys(acc.stocks).length} of ${Object.keys(cur.closes).length} stocks) · first close ${before.first} → ${after.first}`);
console.log(`  ETF closes: ${beforeExt} → ${afterExt} points (+${acc.ext})`);
console.log(`  market-wide Yahoo gap days in the current file in 2026 (restorable inside a series): ${acc.gaps.days().filter(d => d >= Date.UTC(2026, 0, 1) / 864e5).map(d => new Date(d * 864e5).toISOString().slice(0, 10)).join(', ') || '—'}`);
console.log(`  rescaled (split applied by Yahoo since that snapshot): ${acc.rescaled} days · dropped (overlap disagreed): ${acc.dropped} days${acc.dropped ? ' — ' + Object.entries(acc.droppedStocks).map(([k, n]) => `${k} ${n}`).join(', ') : ''} · single-stock bars Yahoo removed, not restored: ${acc.removed} (counted once per older snapshot that had them)`);
const byDay = Object.entries(acc.days).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const recent = byDay.filter(([d]) => d >= '2026-01-01').sort((a, b) => (a[0] < b[0] ? -1 : 1));
console.log(`  restored days within 2026 (stocks per day): ${recent.map(([d, n]) => `${d} ×${n}`).join(', ') || '—'}`);
const early = byDay.filter(([d]) => d < '2026-01-01').map(([d]) => d).sort();
if (early.length) console.log(`  restored days before 2026: ${early.length} trading days ${early[0]} … ${early[early.length - 1]}`);
const per = Object.entries(acc.stocks).sort((a, b) => b[1] - a[1]);
if (per.length) console.log(`  days restored per stock: max ${per[0][1]} (${per[0][0]}), median ${per[per.length >> 1][1]}, min ${per[per.length - 1][1]}`);
if (!DRY) {
  if (!totalDays && !acc.ext) console.log('  nothing to restore — file left unchanged');
  else {
    const w = writeDataJSON(OUT, cur);
    console.log(`✓ wrote ${relative(ROOT, OUT) || OUT} (${(w.bytes / 1048576).toFixed(2)} MB${w.encrypted ? ', encrypted' : ''}) — commit it`);
  }
}
