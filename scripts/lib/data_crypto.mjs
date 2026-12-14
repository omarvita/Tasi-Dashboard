// Optional encryption of the public data snapshots (data/market_snapshot.json, data/statements_snapshot.json).
// DORMANT until the owner sets BOTH the repository secret DATA_KEY and the repository variable DATA_ENCRYPT=1
// (see CLAUDE.md "DATA ENCRYPTION"): until then writeDataJSON writes plain JSON exactly as before.
//
// Envelope (one JSON object, safe to serve as data/*.json):
//   { "tasiEnc": 1,
//     "kdf": { "alg": "PBKDF2-SHA256", "iter": 310000, "salt": <base64 16 bytes> },
//     "alg": "AES-256-GCM", "iv": <base64 12 bytes>, "gz": true,
//     "ct": <base64 ciphertext with the 16-byte GCM tag appended — the layout WebCrypto decrypt() expects> }
// Plaintext = gzip(JSON.stringify(obj)). The passphrase is trimmed and NFC-normalised on both sides (here and in
// the dashboard's _dataDecrypt), so a stray newline in the secret or a different Unicode form cannot lock the data.
// The dashboard decrypts with WebCrypto: PBKDF2-SHA256 → AES-GCM → DecompressionStream('gzip').
// Node ≥ 20, built-ins only.
import { pbkdf2Sync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

export const ENC_VERSION = 1;
export const KDF_ITER = 310000;                    // OWASP 2023 recommendation for PBKDF2-HMAC-SHA256
const ITER_MIN = 10000, ITER_MAX = 5000000;        // sanity bounds for envelopes we read
const TAG_LEN = 16;

// Errors carry a stable `code` so callers can tell "locked" (must stop — never overwrite data it could not read)
// from a missing file: DATA_LOCKED (envelope, no passphrase), DATA_BAD_KEY (wrong passphrase or tampered file),
// DATA_BAD_ENVELOPE (not a version this code understands), DATA_UNREADABLE (a previous snapshot that EXISTS but is
// not a JSON object — readPrevSnapshot).
export class DataCryptoError extends Error {
  constructor(code, message) { super(message); this.name = 'DataCryptoError'; this.code = code; }
}

export function normPassphrase(p) { return typeof p === 'string' ? p.trim().normalize('NFC') : ''; }

export function isEnvelope(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x) && x.tasiEnc != null && typeof x.ct === 'string' && typeof x.iv === 'string' && !!x.kdf;
}

function deriveKey(pass, salt, iter) {
  return pbkdf2Sync(Buffer.from(pass, 'utf8'), salt, iter, 32, 'sha256');
}

export function encryptJSON(obj, passphrase, opts = {}) {
  const pass = normPassphrase(passphrase);
  if (!pass) throw new DataCryptoError('DATA_LOCKED', 'encryptJSON: empty passphrase');
  const iter = opts.iter || KDF_ITER;
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = deriveKey(pass, salt, iter);
  const gz = gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 9 });
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(gz), c.final(), c.getAuthTag()]);
  return { tasiEnc: ENC_VERSION, kdf: { alg: 'PBKDF2-SHA256', iter, salt: salt.toString('base64') },
           alg: 'AES-256-GCM', iv: iv.toString('base64'), gz: true, ct: ct.toString('base64') };
}

export function decryptEnvelope(env, passphrase) {
  if (!isEnvelope(env)) throw new DataCryptoError('DATA_BAD_ENVELOPE', 'not an encrypted data envelope');
  if (env.tasiEnc !== ENC_VERSION || env.alg !== 'AES-256-GCM' || env.kdf.alg !== 'PBKDF2-SHA256' ||
      !(env.kdf.iter >= ITER_MIN && env.kdf.iter <= ITER_MAX))
    throw new DataCryptoError('DATA_BAD_ENVELOPE', `unsupported envelope (v${env.tasiEnc}, ${env.alg}, ${env.kdf.alg}, iter ${env.kdf.iter})`);
  const pass = normPassphrase(passphrase);
  if (!pass) throw new DataCryptoError('DATA_LOCKED', 'data file is encrypted and no passphrase (DATA_KEY) is set');
  const salt = Buffer.from(env.kdf.salt, 'base64'), iv = Buffer.from(env.iv, 'base64'), all = Buffer.from(env.ct, 'base64');
  if (all.length <= TAG_LEN || iv.length !== 12) throw new DataCryptoError('DATA_BAD_ENVELOPE', 'truncated envelope');
  const key = deriveKey(pass, salt, env.kdf.iter);
  let plain;
  try {
    const d = createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(all.subarray(all.length - TAG_LEN));
    plain = Buffer.concat([d.update(all.subarray(0, all.length - TAG_LEN)), d.final()]);
  } catch (e) {
    throw new DataCryptoError('DATA_BAD_KEY', 'wrong passphrase (DATA_KEY) or the data file was altered');
  }
  return JSON.parse((env.gz === false ? plain : gunzipSync(plain)).toString('utf8'));
}

// Read a data file that may be plain JSON or an envelope. File-system and JSON errors propagate as usual
// (callers keep their "no previous snapshot" fallback for those); an envelope that cannot be opened throws
// DataCryptoError — callers MUST NOT treat that as "no previous snapshot" (that would silently drop carried data).
export function readDataJSON(path, passphrase = process.env.DATA_KEY) {
  const obj = JSON.parse(readFileSync(path, 'utf8'));
  return isEnvelope(obj) ? decryptEnvelope(obj, passphrase) : obj;
}

// Previous-snapshot helper for the data jobs: null ONLY when the file does not exist (first run). A file that
// exists but cannot be read / parsed / is not a JSON object THROWS (DATA_UNREADABLE), exactly like an encrypted
// file it cannot open — treating it as "no previous snapshot" would silently drop everything the jobs carry forward
// (TASI / gold / BTC / close histories, statements, StockAnalysis history) and still "succeed". Recovery: restore the
// file from git history (or delete it to start over on purpose).
export function readPrevSnapshot(path, passphrase = process.env.DATA_KEY) {
  if (!existsSync(path)) return null;
  let obj;
  try { obj = JSON.parse(readFileSync(path, 'utf8')); }
  catch (e) { throw new DataCryptoError('DATA_UNREADABLE', `${path} exists but is not readable JSON (${String(e && e.message || e).slice(0, 120)}) — refusing to treat it as "no previous snapshot"`); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    throw new DataCryptoError('DATA_UNREADABLE', `${path} exists but is not a JSON object — refusing to treat it as "no previous snapshot"`);
  return isEnvelope(obj) ? decryptEnvelope(obj, passphrase) : obj;
}

// Encryption is ON only when DATA_ENCRYPT === '1' AND a non-empty DATA_KEY exist (two-key switch).
export function encryptionWanted(env = process.env) {
  return env.DATA_ENCRYPT === '1' && !!normPassphrase(env.DATA_KEY);
}

// Write a snapshot. Dormant (default): plain JSON.stringify(obj), byte-identical to the old writeFileSync call.
// opts.encrypt / opts.passphrase override the environment (tests). opts.format(obj) → text replaces JSON.stringify for
// PLAIN output only (a git-diff-friendly layout, e.g. data/vol/*.json one year per line; it must be valid JSON of obj);
// an encrypted write ignores it (the envelope is one line). Returns { encrypted, bytes }.
export function writeDataJSON(path, obj, opts = {}) {
  const env = opts.env || process.env;
  const encrypt = opts.encrypt != null ? !!opts.encrypt : encryptionWanted(env);
  const pass = opts.passphrase != null ? opts.passphrase : env.DATA_KEY;
  if (opts.encrypt == null && env.DATA_ENCRYPT === '1' && !encrypt && !opts.quiet)
    console.warn('⚠ DATA_ENCRYPT=1 but the DATA_KEY secret is empty — writing PLAIN JSON');
  const text = encrypt ? JSON.stringify(encryptJSON(obj, pass, opts))
    : typeof opts.format === 'function' ? opts.format(obj) : JSON.stringify(obj);
  writeFileSync(path, text);
  return { encrypted: encrypt, bytes: Buffer.byteLength(text) };
}
