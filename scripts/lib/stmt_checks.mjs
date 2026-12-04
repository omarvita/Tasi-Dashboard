// AUTOMATIC DATA CHECKS ON NEW FINANCIAL STATEMENTS — pure helpers (no I/O, no clock reads: callers pass `now`).
// INFORMATION ONLY: nothing here (or in the dashboard code that shows the result) changes a statement value,
// a score, a rank, a signal or the backtest. It only says "this new figure looks surprising — and here is what
// a second source (StockAnalysis.com) reports for the same period".
//
// Why: one surprising figure can put a stock at #1 (Bahri 4030, Q3-2026 from Yahoo: revenue 14.8 bn / net
// income 5.1 bn vs 2.5 bn / 0.5 bn a year earlier). The statements job (scripts/fetch_statements.mjs) runs
// checkStatements() on every stock's NEWEST quarterly period and NEWEST annual period, then verifyFlags()
// compares each flagged figure with StockAnalysis's figure for the same period (pages the StockAnalysis
// supplement already fetched in that run are reused; others are fetched politely, capped per run) and stores
// the result in the statements snapshot as the ADDITIVE field `dataChecks` (old clients ignore it):
//
//   dataChecks: { v: 1, ts: ms, stats: { flags, stocks, confirmed, unclear, disagree, unverified, pages },
//     flags: { "4030.SR": [ {
//       kind: 'q' | 'a',                 quarterly / annual statements
//       period: 'YYYY-MM-DD',            fiscal period end of the flagged figure
//       field: 'revenue' | 'net_income' | 'total_assets' | 'total_equity',
//       check: 'yoy'   value ≥ 3× or ≤ ⅓ of the same period a year earlier (330–400 days back); positive
//                      figures only, small figures raised to a floor first (LIMITS.floor — "tiny base" guard)
//            | 'jump'  value ≥ 3× or ≤ ⅓ of the median of the previous ≤ 4 periods (3+ values; only when there
//                      is no same-period-last-year figure, or it is not within 2× — otherwise it is seasonal)
//            | 'unit'  value ≈ 300–3000× (or 1/3000–1/300) the previous periods' median: thousands-vs-SAR slip
//            | 'sign'  net income turned from a loss into a profit (SOFT: listed on the stock page, but on its
//                      own it only raises the screener badge when the second source disagrees or is unclear)
//            | 'ni_gt_rev'    net income larger than revenue (non-financial companies only; banks and insurers
//                             report revenue differently)
//            | 'neg_rev'      negative revenue
//            | 'eq_gt_assets' total equity larger than total assets,
//       value, ref, ratio,               the figure, what it was compared with, value ÷ ref (null for 'sign')
//       msg,                             plain words, e.g. "Q3 2026 revenue 14.8 bn is 6.0× the same quarter
//                                        last year (2.5 bn)"
//       soft?: true,                     'sign' flags
//       src: 'yahoo' | 'sa' | 'carried', where the stored figure came from (this run's Yahoo download / a period
//                                        StockAnalysis supplied / an earlier snapshot)
//       verdict: 'confirmed'   StockAnalysis's figure within 5%
//              | 'unclear'     5–15% apart
//              | 'disagree'    more than 15% apart (both values kept — nothing is replaced)
//              | 'unverified'  no usable second figure; `why` says which:
//                    'no-page' StockAnalysis does not cover the stock / page missing,
//                    'no-period' it does not have that period (yet), 'no-mapping' its line could not be matched
//                    to ours on the other periods, 'no-value' its figure is blank, 'sa-only' the stored figure
//                    itself came from StockAnalysis (no independent source yet), 'pending' not checked this run
//                    (page cap / fetch failure / StockAnalysis switched off) — retried on the next run,
//       sa?, saKey?, diff?,              StockAnalysis's figure, the key it came from, |sa − value| ÷ |value|
//       checked: ms }                    when the second source was consulted (cached verdicts keep it)
//   ] } }
//
// CACHE: a verdict is keyed by ticker + kind + period + field + value (checkKey). The same figure is not
// re-fetched every day: confirmed / unclear / disagree are reused while the value is unchanged; 'unverified'
// is re-tried after RECHECK_MS (3 days), 'pending' on the next run. A changed value is checked afresh.
//
// Tested in tests/stmt_checks.test.mjs.
import { chooseKeys } from './sa_supplement.mjs';

export const DATA_CHECKS_V = 1;
// The figures checked, and the statement each lives in.
export const CHECK_FIELDS = { revenue: 'is', net_income: 'is', total_assets: 'bs', total_equity: 'bs' };
// Sectors (dashboard names) whose revenue is not a sales line: net income > revenue is normal-ish there
// (REITs: property revaluation gains sit in net income but not in rental revenue).
export const FINANCIAL_SECTORS = new Set(['Banking', 'Insurance', 'REITs']);
export const LIMITS = {
  jump: 3,             // ≥ 3× or ≤ ⅓
  seasonal: 2,         // a jump vs the recent median is not reported when the same period a year earlier is within 2×
  unitLo: 300, unitHi: 3000,
  // Tiny-base guard: a figure smaller than this share of the company's size (median total assets of its latest
  // ≤ 5 balance sheets — robust to one bad balance sheet) is raised to it before ratios are taken, so 1 m → 20 m
  // in a 5 bn company is not "20×". Per quarter / half-year ('q') and per year ('a'); net income 0.5% of assets a
  // quarter ≈ 2% a year (a thin but real profit).
  floor: { q: { revenue: 0.005, net_income: 0.005, total_assets: 0, total_equity: 0.02 },
           a: { revenue: 0.02, net_income: 0.02, total_assets: 0, total_equity: 0.02 } },
  absFloor: 1e6,       // SAR — also when the size is unknown
  minPrev: 3,          // values needed for the "previous periods" median (jump); unit check needs 2
  // Only NEW figures are checked: the newest period must end within this many days of `now` (when given) —
  // a stock whose latest statements are years old is not re-flagged every day.
  maxAge: { q: 400, a: 550 },
};
export const VERDICT_TOL = { confirmed: 0.05, unclear: 0.15 };
export const RECHECK_MS = 3 * 864e5;
// Severity order when one figure trips several ratio checks (only the first is reported).
const ORDER = ['unit', 'yoy', 'jump', 'sign'];

const DAY = 864e5;
const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const tOf = r => (r && isDate(r.fiscal_date)) ? Date.parse(r.fiscal_date + 'T00:00:00Z') : null;
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABEL = { revenue: 'revenue', net_income: 'net income', total_assets: 'total assets', total_equity: 'total equity' };

// Valid rows, newest first, one per fiscal month.
export function sortRows(arr) {
  const seen = new Set(), out = [];
  for (const r of [...(Array.isArray(arr) ? arr : [])].filter(r => tOf(r) != null).sort((a, b) => b.fiscal_date.localeCompare(a.fiscal_date))) {
    const k = r.fiscal_date.slice(0, 7); if (seen.has(k)) continue; seen.add(k); out.push(r);
  }
  return out;
}
// Half-year filer: median gap between consecutive periods > 150 days (same rule as the dashboard's _isSemiAnnualRows).
export function isSemiAnnual(rows) {
  const t = rows.map(tOf).filter(x => x != null).sort((a, b) => b - a);
  if (t.length < 2) return false;
  const g = []; for (let i = 1; i < t.length; i++) g.push((t[i - 1] - t[i]) / DAY);
  return median(g) > 150;
}
// Index of the row 330–400 days before rows[i] (the dashboard's _sameQtrLastYearIdx), -1 when none.
export function sameLastYearIdx(rows, i) {
  const t0 = tOf(rows[i]); if (t0 == null) return -1;
  for (let j = i + 1; j < rows.length; j++) {
    const t = tOf(rows[j]); if (t == null) continue;
    const g = (t0 - t) / DAY;
    if (g >= 330 && g <= 400) return j;
    if (g > 400) break;
  }
  return -1;
}
// Readable period: quarterly 'Q3 2026' (half-year filers 'H1 2026' / 'H2 2025'), annual 'FY 2025' / 'FY to Mar 2026'.
export function periodText(date, kind, semi) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return String(date || '');
  const y = +m[1], mo = +m[2];
  if (kind === 'a') return mo === 12 ? `FY ${y}` : `FY to ${MON[mo - 1]} ${y}`;
  if (semi && (mo === 6 || mo === 12)) return `H${mo === 6 ? 1 : 2} ${y}`;
  return mo % 3 === 0 ? `Q${mo / 3} ${y}` : `period to ${MON[mo - 1]} ${y}`;
}
// SAR amounts in words-friendly form: 14.8 bn, 513 m, 5.2 m, 850 k.
export function fmtAmt(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return s + (a / 1e9).toFixed(1) + ' bn';
  if (a >= 1e7) return s + (a / 1e6).toFixed(0) + ' m';
  if (a >= 1e6) return s + (a / 1e6).toFixed(1) + ' m';
  if (a >= 1e3) return s + (a / 1e3).toFixed(0) + ' k';
  return s + a.toFixed(0);
}
const fmtX = q => q >= 100 ? Math.round(q).toLocaleString('en-US') + '×' : q.toFixed(1) + '×';

// Company size (SAR) = median total assets of the latest ≤ 5 balance sheets (quarterly, else annual); null if none.
export function companySize(entry) {
  for (const key of ['quarterly', 'annual']) {
    const v = sortRows(entry?.[key]?.bs).slice(0, 5).map(r => num(r.total_assets)).filter(x => x != null && x > 0);
    if (v.length) return median(v);
  }
  return null;
}
function floorFor(kind, field, size) {
  const f = LIMITS.floor[kind][field] || 0;
  return Math.max(LIMITS.absFloor, size ? f * size : 0);
}
// ratio of magnitudes with the tiny-base floor applied to both sides (same sign required by callers)
const fRatio = (v, ref, floor) => Math.max(Math.abs(v), floor) / Math.max(Math.abs(ref), floor);
const sameSign = (a, b) => (a > 0 && b > 0) || (a < 0 && b < 0);

// Checks on ONE statement array (newest row only). Returns flags without kind/period stamping beyond what is set here.
function checkRows(rows, kind, stmt, size, financial, now) {
  const out = [];
  if (!rows.length) return out;
  if (now && (now - tOf(rows[0])) / DAY > LIMITS.maxAge[kind]) return out;   // not a new figure
  const semi = kind === 'q' && isSemiAnnual(rows);
  const r0 = rows[0], P = periodText(r0.fiscal_date, kind, semi);
  const unitWord = kind === 'a' ? 'years' : semi ? 'half-years' : 'quarters';
  const lastYear = kind === 'a' ? 'the previous year' : semi ? 'the same half-year last year' : 'the same quarter last year';
  // previous periods inside a window: ≤ 4 quarters (≈ 1 year), ≤ 4 halves (≈ 2 years), ≤ 4 years
  const win = kind === 'a' ? 1520 : semi ? 760 : 400;
  const t0 = tOf(r0), jY = sameLastYearIdx(rows, 0);
  const base = { kind, period: r0.fiscal_date };
  for (const [field, st] of Object.entries(CHECK_FIELDS)) {
    if (st !== stmt) continue;
    const v = num(r0[field]); if (v == null) continue;
    const floor = floorFor(kind, field, size), L = LABEL[field];
    const prev = [];
    for (let j = 1; j < rows.length && prev.length < 4; j++) {
      if ((t0 - tOf(rows[j])) / DAY > win) break;
      const x = num(rows[j][field]); if (x != null) prev.push(x);
    }
    const ref = jY >= 0 ? num(rows[jY][field]) : null;
    const cand = {};
    // (c) units slip: ≈ 1000× the previous periods' median (2+ values), or the year-ago figure alone
    const uRef = prev.length >= 2 ? median(prev) : ref;
    if (uRef != null && sameSign(v, uRef) && Math.abs(uRef) >= floor) {
      const q = Math.abs(v) / Math.abs(uRef);
      if ((q >= LIMITS.unitLo && q <= LIMITS.unitHi) || (q <= 1 / LIMITS.unitLo && q >= 1 / LIMITS.unitHi))
        cand.unit = { ...base, field, check: 'unit', value: v, ref: uRef, ratio: v / uRef,
          msg: `${P} ${L} ${fmtAmt(v)} is about ${q >= 1 ? fmtX(q) : '1/' + fmtX(1 / q).replace('×', '')} the previous ${unitWord} (${fmtAmt(uRef)}) — looks like a units slip (thousands vs SAR)` };
    }
    // (a) vs the same period a year earlier — positive figures only (a loss growing or shrinking does not make a
    // stock look cheap; a units slip in a loss is still caught by (c))
    let yq = null;
    if (ref != null) {
      if (v > 0 && ref > 0) {
        yq = fRatio(v, ref, floor);
        if (yq >= LIMITS.jump || yq <= 1 / LIMITS.jump) {
          cand.yoy = { ...base, field, check: 'yoy', value: v, ref, ratio: v / ref,
            msg: yq >= 1
              ? `${P} ${L} ${fmtAmt(v)} is ${fmtX(v / ref)} ${lastYear} (${fmtAmt(ref)})`
              : `${P} ${L} ${fmtAmt(v)} is ${Math.round((1 - v / ref) * 100)}% below ${lastYear} (${fmtAmt(ref)})` };
        }
      } else if (field === 'net_income' && ref <= 0 && v > 0 && v >= floor) {
        cand.sign = { ...base, field, check: 'sign', value: v, ref, ratio: null, soft: true,
          msg: `${P} net income ${fmtAmt(v)} is a profit after ${ref < 0 ? `a loss of ${fmtAmt(-ref)}` : 'no profit'} in ${lastYear}` };
      }
    }
    // (b) vs the median of the previous ≤ 4 periods — unless the year-ago figure shows it is seasonal
    if (prev.length >= LIMITS.minPrev) {
      const med = median(prev);
      if (med != null && v > 0 && med > 0) {
        const q = fRatio(v, med, floor);
        const seasonal = yq != null && yq <= LIMITS.seasonal && yq >= 1 / LIMITS.seasonal;
        if ((q >= LIMITS.jump || q <= 1 / LIMITS.jump) && !seasonal) {
          cand.jump = { ...base, field, check: 'jump', value: v, ref: med, ratio: v / med,
            msg: q >= 1
              ? `${P} ${L} ${fmtAmt(v)} is ${fmtX(v / med)} the median of the previous ${prev.length} ${unitWord} (${fmtAmt(med)})`
              : `${P} ${L} ${fmtAmt(v)} is ${Math.round((1 - v / med) * 100)}% below the median of the previous ${prev.length} ${unitWord} (${fmtAmt(med)})` };
        }
      }
    }
    const pick = ORDER.find(k => cand[k]); if (pick) out.push(cand[pick]);
  }
  // (d) consistency of the newest row
  if (stmt === 'is') {
    const rev = num(r0.revenue), ni = num(r0.net_income);
    if (rev != null && rev < 0)
      out.push({ ...base, field: 'revenue', check: 'neg_rev', value: rev, ref: null, ratio: null, msg: `${P} revenue is negative (${fmtAmt(rev)})` });
    if (!financial && rev != null && rev > 0 && ni != null && ni > rev && ni >= LIMITS.absFloor)
      out.push({ ...base, field: 'net_income', check: 'ni_gt_rev', value: ni, ref: rev, ratio: ni / rev,
        msg: `${P} net income ${fmtAmt(ni)} is larger than revenue (${fmtAmt(rev)}) — rare outside banks and insurers: a one-off gain, or a data error` });
  } else {
    const ta = num(r0.total_assets), eq = num(r0.total_equity);
    if (ta != null && ta > 0 && eq != null && eq > ta)
      out.push({ ...base, field: 'total_equity', check: 'eq_gt_assets', value: eq, ref: ta, ratio: eq / ta,
        msg: `${P} total equity ${fmtAmt(eq)} is larger than total assets (${fmtAmt(ta)}) — impossible on a real balance sheet` });
  }
  return out;
}

// All checks for one stock's statements entry {annual:{is,bs,cf}, quarterly:{is,bs,cf}}.
// opts: { sector } (dashboard sector name) or { financial: true|false }; { now } (ms) skips periods older than
// LIMITS.maxAge. Returns [] when nothing looks odd.
export function checkStatements(entry, opts = {}) {
  if (!entry) return [];
  const financial = opts.financial != null ? !!opts.financial : FINANCIAL_SECTORS.has(opts.sector);
  const size = companySize(entry), out = [];
  for (const [kind, key] of [['q', 'quarterly'], ['a', 'annual']]) {
    const st = entry[key]; if (!st) continue;
    for (const stmt of ['is', 'bs']) out.push(...checkRows(sortRows(st[stmt]), kind, stmt, size, financial, opts.now || 0));
  }
  return out;
}
// Every stock: { tk: [flags] } (stocks without flags left out). sectorOf: tk → sector name (or a Map / object).
export function checkAll(statements, sectorOf = {}, now = 0) {
  const sec = typeof sectorOf === 'function' ? sectorOf : tk => (sectorOf instanceof Map ? sectorOf.get(tk) : sectorOf[tk]);
  const out = {};
  for (const tk of Object.keys(statements || {}).sort()) {
    const f = checkStatements(statements[tk], { sector: sec(tk), now });
    if (f.length) out[tk] = f;
  }
  return out;
}

// ── second source ──
export function checkKey(tk, f) { return [tk, f.kind, f.period, f.field, f.value].join('|'); }
// Compare our figure with the second source's.
export function verdictOf(ours, theirs) {
  if (ours == null || theirs == null || !Number.isFinite(ours) || !Number.isFinite(theirs)) return { verdict: 'unverified' };
  if (ours === 0) return theirs === 0 ? { verdict: 'confirmed', diff: 0 } : { verdict: 'disagree', diff: 1 };
  const diff = Math.abs(theirs - ours) / Math.abs(ours);
  return { verdict: diff <= VERDICT_TOL.confirmed ? 'confirmed' : diff <= VERDICT_TOL.unclear ? 'unclear' : 'disagree', diff };
}
// StockAnalysis's figure for `field` in the period ending `period`, from a parsed financialData object `fd` of the
// matching statement page (is / bs; quarterly or annual). The StockAnalysis line is chosen exactly like the
// supplement does (sa_supplement chooseKeys: the candidate that agrees with our rows) but judged on the OTHER
// periods only, so a wrong flagged figure cannot veto the line it is checked against. → { value, key } | { why }.
export function saFigure(fd, ourRows, field, period) {
  const stmt = CHECK_FIELDS[field];
  if (!stmt || !fd || !Array.isArray(fd.datekey) || !fd.datekey.length) return { why: 'no-page' };
  const ym = String(period).slice(0, 7);
  const j = fd.datekey.findIndex(d => isDate(d) && d.slice(0, 7) === ym);
  if (j < 0) return { why: 'no-period' };
  const others = (ourRows || []).filter(r => String(r?.fiscal_date || '').slice(0, 7) !== ym);
  const ch = chooseKeys(fd, others, stmt)[field];
  if (!ch?.key) return { why: 'no-mapping' };
  const v = num(fd[ch.key]?.[j]);
  if (v == null) return { why: 'no-value', key: ch.key };
  return { value: v, key: ch.key };
}
// One flag + the second source → the verdict fields. src 'sa' with an identical figure = the stored value came
// from StockAnalysis itself → no independent check yet ('sa-only').
export function judge(flag, fig, now) {
  if (!fig || fig.why) return { verdict: 'unverified', why: fig?.why || 'pending', ...(fig?.key ? { saKey: fig.key } : {}), checked: now };
  const v = verdictOf(flag.value, fig.value);
  if (flag.src === 'sa' && v.diff != null && v.diff < 1e-9) return { verdict: 'unverified', why: 'sa-only', sa: fig.value, saKey: fig.key, checked: now };
  return { verdict: v.verdict, sa: fig.value, saKey: fig.key, diff: +v.diff.toFixed(4), checked: now };
}
const FINAL = new Set(['confirmed', 'unclear', 'disagree']);
// A previous result that can be reused for the same figure (same key, same source).
export function reusable(prev, flag, now) {
  if (!prev || prev.src !== flag.src) return false;
  if (FINAL.has(prev.verdict)) return true;
  return prev.verdict === 'unverified' && prev.why !== 'pending' && now - (prev.checked || 0) < RECHECK_MS;
}
const SEV = { unit: 0, eq_gt_assets: 1, neg_rev: 1, ni_gt_rev: 2, yoy: 3, jump: 4, sign: 5 };

// Attach verdicts to every flag. flagsByTk: { tk: [flag (with src)] }; prevFlags: the previous snapshot's
// dataChecks.flags (cache); getFd(tk, kind, stmt, mayFetch) → Promise<{ fd, fetched?, why? }>: the parsed
// StockAnalysis page (fd null when unavailable — why 'no-page' for a missing page, 'pending' for a failed fetch
// or a page not cached while mayFetch is false); `fetched: true` when it cost a request. At most maxFetch
// requests are spent; flags are verified in severity order so the important ones go first.
// Returns { flags: { tk: [flag + verdict] }, stats }.
export async function verifyFlags(flagsByTk, { prevFlags = null, getFd = null, now = 0, maxFetch = 30 } = {}) {
  const prevBy = new Map();
  for (const [tk, arr] of Object.entries(prevFlags || {})) for (const f of (Array.isArray(arr) ? arr : [])) if (f && f.kind) prevBy.set(checkKey(tk, f), f);
  const todo = [];
  for (const [tk, arr] of Object.entries(flagsByTk || {})) arr.forEach((f, i) => todo.push({ tk, f, i }));
  todo.sort((a, b) => (SEV[a.f.check] ?? 9) - (SEV[b.f.check] ?? 9) || (a.f.soft ? 1 : 0) - (b.f.soft ? 1 : 0) || a.tk.localeCompare(b.tk) || a.i - b.i);
  const res = {}; let pages = 0, reused = 0;
  for (const { tk, f, i } of todo) {
    const p = prevBy.get(checkKey(tk, f));
    let out;
    if (reusable(p, f, now)) {
      out = { ...f, verdict: p.verdict };
      for (const k of ['why', 'sa', 'saKey', 'diff', 'checked']) if (p[k] != null) out[k] = p[k];
      reused++;
    } else if (!getFd) {
      out = { ...f, ...judge(f, { why: 'pending' }, now) };
    } else {
      let page = null;
      try { page = await getFd(tk, f.kind, CHECK_FIELDS[f.field], pages < maxFetch); } catch (e) { page = null; }
      if (page?.fetched) pages++;
      const fig = page?.fd ? saFigure(page.fd, page.rows, f.field, f.period) : { why: page?.why || 'pending' };
      out = { ...f, ...judge(f, fig, now) };
    }
    (res[tk] = res[tk] || [])[i] = out;
  }
  for (const tk of Object.keys(res)) res[tk] = res[tk].filter(Boolean);
  const stats = { flags: 0, stocks: Object.keys(res).length, confirmed: 0, unclear: 0, disagree: 0, unverified: 0, pages, reused };
  for (const arr of Object.values(res)) for (const f of arr) { stats.flags++; stats[f.verdict] = (stats[f.verdict] || 0) + 1; }
  return { flags: res, stats };
}
// Where a stored figure came from: 'yahoo' = this run's Yahoo download has it; 'sa' = StockAnalysis supplied the
// period (or filled the field into a Yahoo period); 'carried' = an earlier snapshot. yahooEntry = this run's Yahoo
// {annual,quarterly} for the stock (before merging), suppEntry = snapshot `supplemented[tk]`.
export function figureSource(f, yahooEntry, suppEntry) {
  const period = f.kind === 'q' ? 'quarterly' : 'annual', stmt = CHECK_FIELDS[f.field], ym = String(f.period).slice(0, 7);
  const y = (yahooEntry?.[period]?.[stmt] || []).find(r => String(r?.fiscal_date || '').slice(0, 7) === ym);
  if (y && num(y[f.field]) != null) return 'yahoo';
  if (y) return 'sa';
  if ((suppEntry?.[period] || []).some(d => String(d).slice(0, 7) === ym)) return 'sa';
  return 'carried';
}
// getFd for verifyFlags on top of a page cache (I/O injected, so it is testable with fixtures):
//   cache: Map "code|period" → { is?, bs?, cf? } parsed pages (null = fetched, no data) — the supplement fills it;
//   status: Map url → 'ok' | '404' | 'fail'; fetchText(url) → html | null (records status);
//   pageUrl(code, period, stmt); parse(html) → fd | null; rowsOf(tk, period, stmt) → our stored rows;
//   enabled: false → never fetch (StockAnalysis switched off); blocked() → true once StockAnalysis stopped answering.
// A page already in the cache costs nothing; a failed fetch is 'pending' (tried again next run), a missing page 'no-page'.
export function makePageGetter({ cache, status = new Map(), fetchText, pageUrl, parse, rowsOf, enabled = true, blocked = () => false }) {
  return async (tk, kind, stmt, mayFetch) => {
    const code = String(tk).replace(/\.SR$/i, ''), period = kind === 'q' ? 'quarterly' : 'annual';
    const rows = rowsOf(tk, period, stmt), key = `${code}|${period}`, url = pageUrl(code, period, stmt);
    const c = cache.get(key);
    if (c && c[stmt]) return { fd: c[stmt], rows };
    if (c && stmt in c && status.get(url) !== 'fail') return { fd: null, rows, why: 'no-page' };
    if (!enabled || !mayFetch || blocked()) return { fd: null, rows, why: 'pending' };
    const html = await fetchText(url);
    const fd = html ? parse(html) : null;
    if (!cache.has(key)) cache.set(key, {});
    cache.get(key)[stmt] = fd;
    return { fd, rows, fetched: true, ...(fd ? {} : { why: status.get(url) === 'fail' ? 'pending' : 'no-page' }) };
  };
}
// Badge level of one stock's flags (the dashboard mirrors this): 'red' when the second source disagrees with any
// figure; 'amber' when a hard flag is unverified / unclear (or a soft one unclear); 'ok' when every flag was
// confirmed (neutral "✓ 2nd source agrees" note only); '' when there is nothing to show in the screener.
export function badgeLevel(flags) {
  if (!Array.isArray(flags) || !flags.length) return '';
  if (flags.some(f => f.verdict === 'disagree')) return 'red';
  if (flags.some(f => f.verdict === 'unclear' || (f.verdict === 'unverified' && !f.soft))) return 'amber';
  return flags.every(f => f.verdict === 'confirmed') ? 'ok' : '';
}
