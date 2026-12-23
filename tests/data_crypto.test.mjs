#!/usr/bin/env node
// Optional data-snapshot encryption (scripts/lib/data_crypto.mjs + the dashboard's _dataDecrypt/_fetchDataJSON):
// Node round trip, envelope never leaks plaintext, wrong/missing passphrase fails cleanly, plain files pass through,
// writeDataJSON stays plain (byte-identical) unless DATA_ENCRYPT=1 AND DATA_KEY are both set, and an envelope made
// by Node is opened by the DASHBOARD's own WebCrypto code (extracted from the HTML, run in a vm with Node's
// crypto.subtle + DecompressionStream). Run: node tests/data_crypto.test.mjs — also imported by run_tests.mjs.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { encryptJSON, decryptEnvelope, isEnvelope, readDataJSON, readPrevSnapshot, writeDataJSON, encryptionWanted, DataCryptoError, KDF_ITER } from '../scripts/lib/data_crypto.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
let passed = 0, failed = 0;
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passed++; else { failed++; console.log(`✗ ${msg}\n   got  ${g}\n   want ${w}`); }
};
const codeOf = fn => { try { fn(); return 'no error'; } catch (e) { return e instanceof DataCryptoError ? e.code : 'other: ' + e.message; } };
const codeOfAsync = async p => { try { await p; return 'no error'; } catch (e) { return e && e.code || 'other: ' + (e && e.message); } };

const PASS = 'correct horse battery staple — ١٢٣';
const MARK = 'PLAINTEXT_MARKER_7f3c';
const sample = { generated: 1764700000000, generatedISO: '2026-12-02T18:00:00.000Z', note: MARK,
  quotes: { '1010.SR': { p: 31.25, c: -0.4, pe: 12.1, dy: 0.055 }, '2222.SR': { p: 24.1, c: 0.2 } },
  closes: { '1010.SR': { c: [30, 30.5, 31.25], t: [1764000000, 1764086400, 1764172800] } },
  name: 'مصرف الراجحي', empty: null, nested: [{ a: [1, 2, { b: true }] }] };

// ── Node: envelope shape, round trip, randomness ──
const env = encryptJSON(sample, PASS);
eq([env.tasiEnc, env.alg, env.kdf.alg, env.kdf.iter, env.gz], [1, 'AES-256-GCM', 'PBKDF2-SHA256', 310000, true], 'envelope: version, algorithms, 310k PBKDF2 iterations, gzip flag');
eq([Buffer.from(env.kdf.salt, 'base64').length, Buffer.from(env.iv, 'base64').length, KDF_ITER], [16, 12, 310000], 'envelope: 16-byte salt, 12-byte IV');
eq(Object.keys(env).sort(), ['alg', 'ct', 'gz', 'iv', 'kdf', 'tasiEnc'], 'envelope: only the documented fields (nothing from the data in the clear)');
eq(decryptEnvelope(env, PASS), sample, 'Node round trip: decrypt(encrypt(x)) = x (Arabic text, nulls, nesting)');
const env2 = encryptJSON(sample, PASS);
eq([env2.kdf.salt !== env.kdf.salt, env2.iv !== env.iv, env2.ct !== env.ct], [true, true, true], 'two encryptions of the same data differ (random salt + IV)');
eq(decryptEnvelope(env, `  ${PASS}\n`), sample, 'passphrase is trimmed (a newline pasted into the secret does not lock the data)');
eq(decryptEnvelope(encryptJSON(sample, 'café'), 'café'), sample, 'passphrase is NFC-normalised (é typed two ways)');

// ── envelope never contains plaintext ──
{
  const s = JSON.stringify(env);
  const leaks = [MARK, '1010.SR', '2222.SR', 'quotes', 'closes', 'generated', '31.25', 'الراجحي', PASS, 'correct horse'].filter(x => s.includes(x));
  eq(leaks, [], 'envelope text contains no plaintext substring (tickers, field names, values, passphrase)');
  const b64 = ['quotes', MARK, '1010.SR'].map(x => Buffer.from(x).toString('base64').slice(0, 8)).filter(x => s.includes(x));
  eq(b64, [], 'envelope text contains no base64 of plaintext either');
}

// ── wrong / missing passphrase, tampering ──
eq(codeOf(() => decryptEnvelope(env, 'wrong passphrase')), 'DATA_BAD_KEY', 'wrong passphrase → DATA_BAD_KEY (clean error, no garbage data)');
eq(codeOf(() => decryptEnvelope(env, '')), 'DATA_LOCKED', 'empty passphrase → DATA_LOCKED');
eq(codeOf(() => decryptEnvelope(env, undefined)), 'DATA_LOCKED', 'no passphrase → DATA_LOCKED');
{
  const ct = Buffer.from(env.ct, 'base64'); ct[5] ^= 1;
  eq(codeOf(() => decryptEnvelope({ ...env, ct: ct.toString('base64') }, PASS)), 'DATA_BAD_KEY', 'one flipped ciphertext bit → rejected by the GCM tag');
  eq(codeOf(() => decryptEnvelope({ ...env, kdf: { ...env.kdf, iter: 310001 } }, PASS)), 'DATA_BAD_KEY', 'altered iteration count → rejected');
  eq(codeOf(() => decryptEnvelope({ ...env, kdf: { ...env.kdf, iter: 1e9 } }, PASS)), 'DATA_BAD_ENVELOPE', 'absurd iteration count → refused before any work');
  eq(codeOf(() => decryptEnvelope({ ...env, tasiEnc: 2 }, PASS)), 'DATA_BAD_ENVELOPE', 'unknown envelope version → DATA_BAD_ENVELOPE');
  eq(codeOf(() => encryptJSON(sample, '   ')), 'DATA_LOCKED', 'encrypting with a blank passphrase is refused');
}

// ── isEnvelope ──
eq([isEnvelope(env), isEnvelope(sample), isEnvelope(null), isEnvelope([]), isEnvelope('x'), isEnvelope({ tasiEnc: 1 }), isEnvelope({ statements: {}, generated: 1 })],
   [true, false, false, false, false, false, false], 'isEnvelope: only a real envelope (plain snapshots, null, arrays, partial objects → false)');

// ── files: readDataJSON / readPrevSnapshot / writeDataJSON ──
const dir = mkdtempSync(join(tmpdir(), 'tasi-crypto-'));
try {
  const pPlain = join(dir, 'plain.json'), pEnc = join(dir, 'enc.json'), pBad = join(dir, 'bad.json');
  writeFileSync(pPlain, JSON.stringify(sample));
  writeFileSync(pEnc, JSON.stringify(env));
  writeFileSync(pBad, '{"truncated": ');
  eq(readDataJSON(pPlain, undefined), sample, 'readDataJSON: plain JSON passes through unchanged (no passphrase needed)');
  eq(readDataJSON(pPlain, 'any'), sample, 'readDataJSON: plain JSON ignores a passphrase');
  eq(readDataJSON(pEnc, PASS), sample, 'readDataJSON: envelope decrypted with the passphrase');
  eq(codeOf(() => readDataJSON(pEnc, '')), 'DATA_LOCKED', 'readDataJSON: envelope without passphrase → DATA_LOCKED');
  eq(readPrevSnapshot(join(dir, 'missing.json'), PASS), null, 'readPrevSnapshot: missing file → null (as before)');
  eq(codeOf(() => readPrevSnapshot(pBad, PASS)), 'DATA_UNREADABLE', 'readPrevSnapshot: an EXISTING file that is not valid JSON STOPS the job (was "no previous snapshot" → the index history would shrink to one point)');
  const pEmpty = join(dir, 'empty.json'), pNull = join(dir, 'null.json'), pArr = join(dir, 'arr.json');
  writeFileSync(pEmpty, ''); writeFileSync(pNull, 'null'); writeFileSync(pArr, '[1,2]');
  eq([codeOf(() => readPrevSnapshot(pEmpty, PASS)), codeOf(() => readPrevSnapshot(pNull, PASS)), codeOf(() => readPrevSnapshot(pArr, PASS))],
     ['DATA_UNREADABLE', 'DATA_UNREADABLE', 'DATA_UNREADABLE'], 'readPrevSnapshot: empty file / null / array → DATA_UNREADABLE (not "none")');
  let err = null; try { readPrevSnapshot(pBad, PASS); } catch (e) { err = e; }
  eq([err instanceof DataCryptoError, /exists but is not readable JSON/.test(err && err.message)], [true, true], 'readPrevSnapshot: the error says why (job log → failure issue)');
  eq(readPrevSnapshot(pPlain, ''), sample, 'readPrevSnapshot: plain file read without any key (dormant mode)');
  eq(codeOf(() => readPrevSnapshot(pEnc, '')), 'DATA_LOCKED', 'readPrevSnapshot: encrypted file without the key STOPS the job (never treated as "no previous snapshot")');
  eq(codeOf(() => readPrevSnapshot(pEnc, 'nope')), 'DATA_BAD_KEY', 'readPrevSnapshot: encrypted file with a wrong key stops the job');

  const out = join(dir, 'out.json'), want = JSON.stringify(sample);
  const plainCases = [[{}, 'no env vars'], [{ DATA_KEY: PASS }, 'secret only'], [{ DATA_ENCRYPT: '1' }, 'variable only'],
                      [{ DATA_ENCRYPT: '1', DATA_KEY: '' }, 'variable + empty secret (Actions passes "" for a missing secret)'],
                      [{ DATA_ENCRYPT: '1', DATA_KEY: '  \n' }, 'variable + blank secret'], [{ DATA_ENCRYPT: 'true', DATA_KEY: PASS }, 'variable not exactly "1"'],
                      [{ DATA_ENCRYPT: '0', DATA_KEY: PASS }, 'variable 0']];
  for (const [e, why] of plainCases) {
    const r = writeDataJSON(out, sample, { env: e, quiet: true });
    eq([r.encrypted, readFileSync(out, 'utf8') === want], [false, true], `writeDataJSON stays PLAIN and byte-identical to JSON.stringify — ${why}`);
  }
  eq([encryptionWanted({}), encryptionWanted({ DATA_ENCRYPT: '1', DATA_KEY: 'k' })], [false, true], 'encryptionWanted: two-key switch');
  {
    const r = writeDataJSON(out, sample, { env: { DATA_ENCRYPT: '1', DATA_KEY: PASS } });
    const raw = readFileSync(out, 'utf8');
    eq([r.encrypted, isEnvelope(JSON.parse(raw)), raw.includes(MARK), r.bytes === Buffer.byteLength(raw)], [true, true, false, true], 'writeDataJSON with BOTH switches → encrypted envelope, no plaintext on disk');
    eq(readDataJSON(out, PASS), sample, 'writeDataJSON (encrypted) → readDataJSON round trip');
  }
  // the real process.env of this test run (CI has neither variable) → plain
  if (process.env.DATA_ENCRYPT !== '1') {
    writeDataJSON(out, sample, { quiet: true });
    eq(readFileSync(out, 'utf8') === want, true, 'writeDataJSON with this process environment (no switch) → plain');
  }
} finally { rmSync(dir, { recursive: true, force: true }); }

// ── the data jobs go through the helpers (no direct JSON.parse/writeFileSync of the snapshots left) ──
for (const [f, snap] of [['fetch_market_data.mjs', 'market_snapshot.json'], ['fetch_statements.mjs', 'statements_snapshot.json']]) {
  const src = readFileSync(join(ROOT, 'scripts', f), 'utf8');
  eq([/readPrevSnapshot\(join\(ROOT, 'data', '[a-z_]+\.json'\)\)/.test(src) && src.includes(snap), /writeDataJSON\(join\(ROOT, 'data', '[a-z_]+\.json'\), snapshot\)/.test(src),
      // (writeFileSync of OTHER files is fine — data/universe.json is public listing facts, always plain)
      /JSON\.parse\(readFileSync\([^)]*snapshot/.test(src), /writeFileSync\([^)]*snapshot/.test(src)],
     [true, true, false, false], `${f}: reads the previous snapshot with readPrevSnapshot and writes with writeDataJSON`);
}

// ════════ Dashboard side: extract the page's own functions and run them in a vm ════════
function extractFunction(name) {
  const sig = `function ${name}(`;
  let start = html.indexOf(sig);
  if (start < 0) throw new Error(`function ${name} not found in TASI_Dashboard.html`);
  if (html.slice(start - 6, start) === 'async ') start -= 6;
  const braceStart = html.indexOf('{', html.indexOf(')', start));
  let depth = 0;
  for (let i = braceStart; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`unbalanced braces extracting ${name}`);
}
const lsStore = new Map();
const lockCalls = [];
const fetchLog = [];
let fetchReply = null;   // (url) → { status, body }
const ctx = vm.createContext({
  console: { log() {}, warn() {}, error() {} },
  crypto: globalThis.crypto, DecompressionStream: globalThis.DecompressionStream, Response: globalThis.Response,
  TextEncoder, TextDecoder, atob: globalThis.atob, AbortSignal, clearTimeout,
  setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref(); return t; },   // _bodyJson's race timer must not keep the test alive
  localStorage: { getItem: k => (lsStore.has(k) ? lsStore.get(k) : null), setItem: (k, v) => lsStore.set(k, String(v)), removeItem: k => lsStore.delete(k) },
  fetch: async (u, opts) => { fetchLog.push(u); const r = fetchReply(u); return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json' } }); },
});
ctx.window = ctx;
for (const re of [/^const _DATA_KEY_LS = [^;\n]+;/m, /^const _dataKeyCache = [^;\n]+;/m, /^const _dataLockState = [^;\n]+;/m, /^const _dataEncUrls = [^;\n]+;/m]) {
  const m = html.match(re); if (!m) throw new Error(`${re} not found in TASI_Dashboard.html`);
  vm.runInContext(m[0].replace(/^const /, 'globalThis.'), ctx);
}
for (const fn of ['_isDataEnvelope', '_dataKeyNorm', '_dataKeyGet', '_b64ToBytes', '_dataDecrypt', '_fetchDataJSON', '_bodyJson']) vm.runInContext(extractFunction(fn), ctx);
// banner/status are DOM code — record the lock updates instead
vm.runInContext('globalThis._dataLockUpdate = () => globalThis.__lock.push(JSON.stringify(_dataLockState));', ctx);
ctx.__lock = lockCalls;

{
  const dec = await vm.runInContext('_dataDecrypt', ctx)(env, PASS);
  eq(dec, sample, 'DASHBOARD decrypts a Node-made envelope (PBKDF2-SHA256 → AES-GCM → DecompressionStream gzip)');
  eq(await vm.runInContext('_dataDecrypt', ctx)(env, ` ${PASS} `), sample, 'dashboard: same passphrase normalisation as Node (trim)');
  eq(await vm.runInContext('_dataDecrypt', ctx)(encryptJSON(sample, 'café'), 'café'), sample, 'dashboard: same passphrase normalisation as Node (NFC)');
  const D = vm.runInContext('_dataDecrypt', ctx);
  eq(await codeOfAsync(D(env, 'wrong passphrase')), 'wrong', 'dashboard: wrong passphrase → rejects with code "wrong"');
  eq(await codeOfAsync(D(env, '')), 'missing', 'dashboard: no passphrase → "missing" (no key derivation attempted)');
  eq(await codeOfAsync(D({ ...env, tasiEnc: 2 }, PASS)), 'format', 'dashboard: unknown envelope version → "format"');
  eq(await codeOfAsync(D({ ...env, kdf: { ...env.kdf, iter: 1e9 } }, PASS)), 'format', 'dashboard: absurd iteration count refused');
  const ct = Buffer.from(env.ct, 'base64'); ct[ct.length - 1] ^= 0x80;
  eq(await codeOfAsync(D({ ...env, ct: ct.toString('base64') }, PASS)), 'wrong', 'dashboard: altered tag → rejected');
  eq(vm.runInContext('_dataKeyCache.size', ctx) >= 1, true, 'dashboard: derived key cached in memory after a successful decrypt');
}

// Real snapshots (when present): what the jobs would write is opened by the page bit-for-bit
for (const f of ['market_snapshot.json', 'statements_snapshot.json']) {
  const p = join(ROOT, 'data', f);
  if (!existsSync(p)) continue;
  const raw = readFileSync(p, 'utf8');
  let obj; try { obj = JSON.parse(raw); } catch (e) { continue; }
  if (isEnvelope(obj)) continue;   // repo already encrypted — round trip covered above
  const t0 = Date.now();
  const e = encryptJSON(obj, PASS);
  const back = await vm.runInContext('_dataDecrypt', ctx)(e, PASS);
  eq(JSON.stringify(back) === raw, true, `real data/${f} (${(raw.length / 1048576).toFixed(1)} MB → ${(JSON.stringify(e).length / 1048576).toFixed(1)} MB encrypted): dashboard decrypt = original, byte for byte (${Date.now() - t0} ms)`);
}

// _fetchDataJSON: the one loader for data/*.json snapshots
{
  const F = vm.runInContext('_fetchDataJSON', ctx);
  const state = () => JSON.parse(JSON.stringify(vm.runInContext('_dataLockState', ctx)));
  const U = 'data/market_snapshot.json';
  fetchReply = () => ({ status: 200, body: JSON.stringify(sample) });
  lockCalls.length = 0; lsStore.clear();
  eq([await F(U, 5000), lockCalls.length, vm.runInContext('_dataEncUrls.size', ctx)], [sample, 0, 0], '_fetchDataJSON: plain JSON returned as parsed, no lock / banner activity');
  eq(fetchLog[fetchLog.length - 1], 'data/market_snapshot.json', '_fetchDataJSON: plain URL + no-cache → an unchanged file answers 304 instead of 6 MB (review 2026-12-22)');
  fetchReply = () => ({ status: 404, body: 'not found' });
  eq([await F(U, 5000), lockCalls.length], [null, 0], '_fetchDataJSON: 404 → null (before a job\'s first run), not a lock');
  fetchReply = () => ({ status: 200, body: JSON.stringify(env) });
  eq([await F(U, 5000), state()], [null, { [U]: 'missing' }], '_fetchDataJSON: envelope without a stored passphrase → null + locked "missing"');
  eq(lockCalls.length, 1, '_fetchDataJSON: banner/status update requested when locked');
  lsStore.set('tasi_data_key', 'not it');
  eq([await F(U, 5000), state()], [null, { [U]: 'wrong' }], '_fetchDataJSON: wrong stored passphrase → null + locked "wrong"');
  lsStore.set('tasi_data_key', PASS + '\n');
  eq([await F(U, 5000), state()], [sample, {}], '_fetchDataJSON: stored passphrase (localStorage tasi_data_key) → decrypted data, lock cleared');
  eq(vm.runInContext('[..._dataEncUrls]', ctx), [U], '_fetchDataJSON: remembers which snapshot was encrypted (Settings status)');
}

// ── dashboard wiring (static): both snapshots load through _fetchDataJSON; the key name lives in one place ──
eq([/fetch\(`data\/(market|statements)_snapshot\.json/.test(html), html.includes("_fetchDataJSON('data/market_snapshot.json'"), html.includes("_loadPatient('data/statements_snapshot.json'") && /await _fetchDataJSON\(url, ms\)/.test(html),
    html.includes("_fetchDataJSON('data/backtest.json'")], [false, true, true, false], 'dashboard: market + statements snapshots load only through _fetchDataJSON; backtest.json stays plain');
eq((html.match(/tasi_data_key/g) || []).length >= 1 && (html.match(/'tasi_data_key'/g) || []).length, 1, 'dashboard: the passphrase key name appears once (const _DATA_KEY_LS) — not in any Drive payload');
eq(/console\.\w+\([^)]*\bpass\b/.test(extractFunction('_dataDecrypt') + extractFunction('_fetchDataJSON') + extractFunction('saveDataKey')), false, 'dashboard: the passphrase is never logged');
eq(['id="data-key-input"', 'type="password"', 'onclick="saveDataKey()"', 'onclick="clearDataKey()"', 'id="data-key-status"', 'only needed after data encryption is switched on']
   .every(s => html.includes(s)), true, 'Settings → Privacy: password field, Save / Clear, status line, "only needed after data encryption is switched on"');
{
  const rb = readFileSync(join(ROOT, 'scripts', 'run_backtest.mjs'), 'utf8');
  eq([/addInitScript\([^]*tasi_data_key/.test(rb), /window\._dataLocked/.test(rb)], [true, true], 'run_backtest.mjs: hands DATA_KEY to the headless page and fails fast on locked data');
}
for (const wf of ['market-data.yml', 'statements-data.yml', 'backtest.yml']) {
  const y = readFileSync(join(ROOT, '.github', 'workflows', wf), 'utf8');
  eq([y.includes('DATA_KEY: ${{ secrets.DATA_KEY }}'), y.includes('DATA_ENCRYPT: ${{ vars.DATA_ENCRYPT }}')], [true, true], `${wf}: passes the DATA_KEY secret and the DATA_ENCRYPT variable`);
}

console.log(`data encryption tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
