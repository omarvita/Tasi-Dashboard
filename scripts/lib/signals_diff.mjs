// Pure helpers for data/signals.json (scripts/build_signals.mjs): the signal zones, the Combined-score
// formula the app re-applies with the owner's own weights, the event diff against the previous file,
// the rolling 30-day event list and the file layout. No I/O, no clock reads (callers pass `nowMs`), so
// everything here is unit-tested in tests/signals.test.mjs.
//
// ── data/signals.json, schema v1 ─────────────────────────────────────────────────────────────────────
// PUBLIC file: derived analytics of listed stocks only — no portfolio / watchlist data, no prices, no
// statement figures. Written by the "Signals feed" workflow after every market-data and statements run.
// {
//   v: 1,
//   generated: ms, generatedISO,                 when this file was built
//   src: { market, statements },                 ISO times of the snapshots it was computed from
//   weights: { fundamental, technical, buffett, peg, dcf, momentum },   the dashboard DEFAULT weights used
//   counts: { stocks, scored, ranked, main, nomu, fv },
//   market: { dial: { state: 'weak'|'mixed'|'supportive', breadth200 (0–1), breadthN, tasi12m (fraction),
//                     text } | null,                                   (_pv3MarketDial)
//             stmtLatestDueQuarter: 'YYYY-MM-DD',                       (latestExpectedQuarter)
//             stmtHaveDue: stocks with every report they had to publish by now (REITs and Nomu: half-years) },
//   assets: { gold: { score, zone, model, ab?: above its 200-day average, tr?: % against it, g200?: that average in SAR a gram } | null, btc: { score, zone, model } | null },
//             zone ∈ strong | accumulate | hold | expensive | avoid (radar zones, _atZone)
//   stocks: { "1120.SR": {
//     n: name, s: sector, nomu: true|false, dl?: true (Yahoo-delisted/suspended — never ranked),
//     c: Combined 0–100 | null, sig: 'STRONG BUY' (c ≥ 75) | 'BUY' (65–74) | 'HOLD' (45–64) | 'SELL' (< 45) | null,
//     r: live rank (1 = best; Combined desc, ties by ticker) | null, rm: rank within its own market (Main / Nomu),
//     comp: { f: Fundamental, t: Technical, b: Buffett, p: PEG, fv: fair-value score, m: momentum score }
//           (each 0–100 or null = no data → left out of the blend, exactly like the dashboard),
//     fv?: fair value per share (SAR), fvUp?: fair-value upside in % (0.1), fvPE?: true when the fair value is
//          only the P/E estimate (then comp.fv is null — the dashboard never scores that estimate),
//     mom?: 12-1 momentum score (= comp.m), mr?: raw 12-1 total return in % (0.1),
//     pio?: Piotroski F (0–9, normalised to the tests available, 0.1), pioN?: tests available (of 9),
//     q?: latest quarterly fiscal_date, a?: latest annual fiscal_date,
//     tr?: price vs its 200-day average in % (0.1), ab?: true when the price is ABOVE that average (the
//          dashboard's _trend200: cleaned closes, strict >; both left out with < 200 closes),
//     ct?: price vs the TOP of its Ichimoku cloud in % (0.1), ac?: true when the price is ABOVE the cloud (the
//          dashboard's _cloud — the 📋 Strategy card's optional "200-day + cloud" buy check: close-based 9 / 26 / 52
//          cloud drawn 26 sessions ahead, cleaned closes, strict price > top; both left out with < 79 closes) } },
//   events: [ { t: ISO, tk: '1120.SR' | 'GOLD' | 'BTC' | null, type, msg, …fields } ]   newest first, ≤ 30 days, ≤ 500
// }
// Event types (diff vs the previous file; exact rules, no hysteresis):
//   statement { kind: 'q'|'a', period, prev }   q (or a) moved to a LATER date (regressions are ignored)
//   signal    { from, to, c0, c1, dir: 'up'|'down', cross: [65|75…] }   sig changed (both non-null). 65 and 75 ARE the
//             BUY / STRONG BUY boundaries, so "Combined crossed 65 / 75" is this event; `cross` lists which.
//   rank      { dir: 'in'|'out', from, to, n }   entered / left the top 25 by live rank (null rank counts as outside)
//   fv        { from, to }                       fair-value upside rose from < +30% to ≥ +30% (both numbers; the
//             new fair value not the P/E estimate)
//   trend     { dir: 'up'|'down', from, to, r }   ab changed (both known) for a stock in the top 25: 'up' = back above
//             its 200-day average while rank ≤ 25 (a new buy candidate under the Strategy card's uptrend rule), 'down' =
//             fell below it while in the top 25 now or before (from / to = tr before / after; r = rank now)
//   cloud     { dir: 'up'|'down', from, to, r }   ac changed (both known): 'up' = moved above its cloud while rank ≤ 25
//             AND above its 200-day average (ab === true) — a new buy candidate under the card's optional "200-day +
//             cloud" rule; 'down' = fell back into / under the cloud while in the top 25 now or before (from / to = ct
//             before / after; r = rank now). Price-based like trend (also reported when the default weights change).
//   zone      { asset: 'gold'|'btc', from, to, s0, s1 }   gold / bitcoin radar zone changed (both non-null)
//   gold      { dir: 'up'|'down', from, to }   gold crossed its 200-day average (assets.gold.ab changed; from / to = % against it)
//   new       { c, sig, r }                      a stock that was not in the previous file
//   reset     { from, to }  (weights)           default weights changed → score-based events (signal, rank, fv, new)
//                                                of that update are not reported (they would be model changes)
//   init      { }                                first file (or unreadable / other-version previous file)
// Dedupe: a new event is dropped when the most recent kept event of the same group (tk + type [+ kind / asset])
// is identical apart from `t`. Events older than 30 days are pruned; the list is capped at 500 (newest kept).
//
// HOW THE APP USES IT: c / sig / r follow the default weights. To follow the owner's own weights, recompute
// Combined from comp with combinedFrom(comp, weights) (same formula and float order as the dashboard's
// calcCombined); to follow a live price p, the fair-value score is dcfUpsideToScore(fv / p − 1)
// (fairValueScore below). Re-rank by (Combined desc, ticker asc) over stocks without dl.
// ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const SIGNALS_SCHEMA = 1;
// The dashboard's WEIGHT_KEYS order, and the short comp key of each.
export const WEIGHT_KEYS = ['fundamental', 'technical', 'buffett', 'peg', 'dcf', 'momentum'];
export const COMP_KEYS = ['f', 't', 'b', 'p', 'fv', 'm'];
export const TOP_N = 25;
export const SCORE_LEVELS = [65, 75];
export const FV_LEVEL = 30;            // fair-value upside, in %
export const EVENT_DAYS = 30;
export const EVENT_CAP = 500;
export const ZONE_LABEL = { strong: 'Strong buy', accumulate: 'Accumulate', hold: 'Hold', expensive: 'Expensive', avoid: 'Avoid' };
export const ASSET_TK = { gold: 'GOLD', btc: 'BTC' };
const ASSET_NAME = { gold: 'Gold', btc: 'Bitcoin' };

const fin = x => typeof x === 'number' && Number.isFinite(x);

// Dashboard signal zones (_stockOpportunity: strong ≥ 75, accumulate/BUY 65–74, hold 45–64, avoid/SELL < 45).
export function signalOf(c) {
  if (!fin(c)) return null;
  return c >= 75 ? 'STRONG BUY' : c >= 65 ? 'BUY' : c >= 45 ? 'HOLD' : 'SELL';
}

// Combined score from components + weights — the dashboard's normalizeScoreWeights + _combinedWith with
// the SAME float operations in the same order (so a .5 tie rounds identically): weights normalised by their
// total, components with weight > 0 and a value averaged by weight, Math.round. No weight at all, or no
// weighted component with data → 50 (as calcCombined / _combinedWith).
export function combinedFrom(comp, weights) {
  const W = weights || {}, C = comp || {};
  const total = WEIGHT_KEYS.reduce((s, k) => s + (W[k] || 0), 0);
  if (!total) return 50;
  const avail = [];
  for (let i = 0; i < WEIGHT_KEYS.length; i++) {
    const w = (W[WEIGHT_KEYS[i]] || 0) / total, v = C[COMP_KEYS[i]];
    if (w > 0 && v != null) avail.push({ w, v });
  }
  if (!avail.length) return 50;
  const totalW = avail.reduce((s, c) => s + c.w, 0);
  return Math.round(avail.reduce((s, c) => s + c.v * c.w, 0) / totalW);
}

// The dashboard's dcfUpsideToScore: fair-value upside (fraction) → 0–100 (comp.fv at a live price).
export function fairValueScore(upside) {
  if (upside == null || typeof upside !== 'number' || !Number.isFinite(upside)) return 50;
  if (upside <= -1) return 0;
  return Math.round(50 + 50 * Math.tanh(Math.log(1 + upside) / Math.LN2));
}

// 'YYYY-MM-DD' → readable period: quarters 'Q3 2026' (calendar quarter of a standard quarter-end month, else
// 'period to 31 Aug 2026'); annual 'FY 2025' (December year-end) or 'FY to Mar 2026'.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function periodLabel(date, kind, half) {   // half = REIT or Nomu: June / December are half-years, not quarters
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return String(date || '');
  const y = +m[1], mo = +m[2], d = +m[3];
  if (kind === 'a') return mo === 12 ? `FY ${y}` : `FY to ${MON[mo - 1]} ${y}`;
  if (half && mo % 6 === 0) return `H${mo / 6} ${y}`;
  return mo % 3 === 0 ? `Q${mo / 3} ${y}` : `period to ${d} ${MON[mo - 1]} ${y}`;
}

const short = tk => String(tk || '').replace(/\.SR$/i, '');
const who = (tk, s) => `${short(tk)}${s && s.n ? ' ' + s.n : ''}`;
const pct1 = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

// Weights → fractions of their total (so 25/0/10/… and 0.25/0/0.1/… compare equal).
function normW(w) {
  const t = WEIGHT_KEYS.reduce((s, k) => s + (Number(w && w[k]) || 0), 0);
  return WEIGHT_KEYS.map(k => t ? +((Number(w && w[k]) || 0) / t).toFixed(6) : 0);
}

// Events of ONE update: previous file → next file (both schema-v1 objects; prev may be null → init).
// Returned without `t`, in a deterministic order (ticker, then type). Pure.
export function diffSignals(prev, next) {
  const ok = prev && prev.v === SIGNALS_SCHEMA && prev.stocks && typeof prev.stocks === 'object';
  if (!ok) return [{ tk: null, type: 'init', msg: 'Signals feed started — changes are reported from the next update on' }];
  const out = [];
  const P = prev.stocks, N = (next && next.stocks) || {};
  const scoresComparable = same(normW(prev.weights), normW(next && next.weights));
  if (!scoresComparable)
    out.push({ tk: null, type: 'reset', from: prev.weights || null, to: (next && next.weights) || null,
      msg: 'The dashboard\'s default score weights changed — score, signal, rank and fair-value changes of this update are not reported' });
  for (const tk of Object.keys(N).sort()) {
    const s = N[tk], p = P[tk];
    if (!s) continue;
    if (!p) {
      if (scoresComparable)
        out.push({ tk, type: 'new', c: fin(s.c) ? s.c : null, sig: s.sig || null, r: fin(s.r) ? s.r : null,
          msg: `${who(tk, s)}: added to the screener${fin(s.c) ? ` (Combined ${s.c}, ${s.sig}${fin(s.r) ? `, rank #${s.r}` : ''})` : ''}` });
      continue;
    }
    // New financial statements (a later fiscal period; a period disappearing is ignored)
    for (const kind of ['q', 'a']) {
      if (isDate(s[kind]) && (!isDate(p[kind]) || s[kind] > p[kind]))
        out.push({ tk, type: 'statement', kind, period: s[kind], prev: isDate(p[kind]) ? p[kind] : null,
          msg: `${who(tk, s)}: new financial statement ${periodLabel(s[kind], kind, s.nomu || s.s === 'REITs')}` });
    }
    // 200-day trend of a top-25 stock (price-based; the top-25 test uses this file's ranks)
    if (typeof p.ab === 'boolean' && typeof s.ab === 'boolean' && p.ab !== s.ab) {
      const inN = fin(s.r) && s.r <= TOP_N, inP = fin(p.r) && p.r <= TOP_N, r = fin(s.r) ? s.r : null;
      if (s.ab && inN)
        out.push({ tk, type: 'trend', dir: 'up', from: fin(p.tr) ? p.tr : null, to: fin(s.tr) ? s.tr : null, r,
          msg: `${who(tk, s)}: back above its 200-day average${fin(s.tr) ? ` (${pct1(s.tr)})` : ''} — rank #${s.r}, a buy candidate under the uptrend rule` });
      else if (!s.ab && (inN || inP))
        out.push({ tk, type: 'trend', dir: 'down', from: fin(p.tr) ? p.tr : null, to: fin(s.tr) ? s.tr : null, r,
          msg: `${who(tk, s)}: fell below its 200-day average${fin(s.tr) ? ` (${pct1(s.tr)})` : ''}${r ? ` — rank #${r}` : ''}; under the uptrend rule wait before buying more` });
    }
    // Ichimoku cloud of a top-25 stock (the card's optional "200-day + cloud" buy check; price-based like trend)
    if (typeof p.ac === 'boolean' && typeof s.ac === 'boolean' && p.ac !== s.ac) {
      const inN = fin(s.r) && s.r <= TOP_N, inP = fin(p.r) && p.r <= TOP_N, r = fin(s.r) ? s.r : null;
      if (s.ac && inN && s.ab === true)
        out.push({ tk, type: 'cloud', dir: 'up', from: fin(p.ct) ? p.ct : null, to: fin(s.ct) ? s.ct : null, r,
          msg: `${who(tk, s)}: moved above its cloud${fin(s.ct) ? ` (${pct1(s.ct)})` : ''} while above its 200-day average — rank #${s.r}, a buy candidate under the "200-day + cloud" rule` });
      else if (!s.ac && (inN || inP))
        out.push({ tk, type: 'cloud', dir: 'down', from: fin(p.ct) ? p.ct : null, to: fin(s.ct) ? s.ct : null, r,
          msg: `${who(tk, s)}: fell back under the top of its cloud${fin(s.ct) ? ` (${pct1(s.ct)})` : ''}${r ? ` — rank #${r}` : ''}; under the "200-day + cloud" rule wait before buying more` });
    }
    if (!scoresComparable) continue;
    // Signal change (65 / 75 are the BUY / STRONG BUY boundaries → the "Combined crossed 65 / 75" event)
    if (s.sig && p.sig && s.sig !== p.sig && fin(s.c) && fin(p.c)) {
      const up = s.c > p.c;
      const cross = SCORE_LEVELS.filter(L => up ? (p.c < L && s.c >= L) : (p.c >= L && s.c < L));
      out.push({ tk, type: 'signal', from: p.sig, to: s.sig, c0: p.c, c1: s.c, dir: up ? 'up' : 'down', cross,
        msg: `${who(tk, s)}: signal ${p.sig} → ${s.sig} (Combined ${p.c} → ${s.c}${cross.length ? `, ${up ? 'rose to' : 'fell below'} ${up ? cross[cross.length - 1] : cross[0]}${up ? '+' : ''}` : ''})` });
    }
    // Top-25 by live rank
    const inP = fin(p.r) && p.r <= TOP_N, inN = fin(s.r) && s.r <= TOP_N;
    if (inP !== inN)
      out.push({ tk, type: 'rank', dir: inN ? 'in' : 'out', from: fin(p.r) ? p.r : null, to: fin(s.r) ? s.r : null, n: TOP_N,
        msg: inN ? `${who(tk, s)}: entered the top ${TOP_N} (rank #${s.r}${fin(p.r) ? `, was #${p.r}` : ''})`
                 : `${who(tk, s)}: left the top ${TOP_N} (${fin(s.r) ? `rank #${s.r}` : s.cc ? `${s.cc.f < 1 ? 'rights issue' : 'capital reduction'}: no score until the new share count is in the data, not a sell signal` : 'no longer ranked'}, was #${p.r})` });
    // Fair-value upside crossed +30% upward
    if (fin(p.fvUp) && fin(s.fvUp) && !s.fvPE && p.fvUp < FV_LEVEL && s.fvUp >= FV_LEVEL)
      out.push({ tk, type: 'fv', from: p.fvUp, to: s.fvUp,
        msg: `${who(tk, s)}: fair-value upside above +${FV_LEVEL}% (${pct1(s.fvUp)}, was ${pct1(p.fvUp)})` });
  }
  // Gold / bitcoin radar zones
  for (const k of ['gold', 'btc']) {
    const a = next && next.assets && next.assets[k], b = prev.assets && prev.assets[k];
    if (a && b && a.zone && b.zone && a.zone !== b.zone)
      out.push({ tk: ASSET_TK[k], type: 'zone', asset: k, from: b.zone, to: a.zone, s0: fin(b.score) ? b.score : null, s1: fin(a.score) ? a.score : null,
        msg: `${ASSET_NAME[k]}: radar zone ${ZONE_LABEL[b.zone] || b.zone} → ${ZONE_LABEL[a.zone] || a.zone}${fin(a.score) ? ` (score ${a.score})` : ''}` });
  }
  // Gold crossed its 200-day average (owner 2026-12-23): the one sign of a weaker time to buy that held in both test periods starts or ends
  { const a = next && next.assets && next.assets.gold, b = prev.assets && prev.assets.gold;
    if (a && b && typeof a.ab === 'boolean' && typeof b.ab === 'boolean' && a.ab !== b.ab)
      out.push({ tk: ASSET_TK.gold, type: 'gold', dir: a.ab ? 'up' : 'down', from: fin(b.tr) ? b.tr : null, to: fin(a.tr) ? a.tr : null,
        msg: `Gold is ${a.ab ? 'back above' : 'below'} its 200-day average${fin(a.g200) ? ` (${a.g200} SAR a gram)` : ''}: ${a.ab ? 'the weaker time to buy is over. If you paid less, buy with the money you kept' : 'a weaker time to buy starts. Paying half is optional'}` }); }
  return out;
}

// Group of an event for "identical consecutive" dedupe.
function groupKey(e) { return [e.tk, e.type, e.kind || '', e.asset || ''].join('|'); }
function identical(a, b) {
  const strip = e => { const o = {}; for (const k of Object.keys(e).sort()) if (k !== 't') o[k] = e[k]; return o; };
  return same(strip(a), strip(b));
}
const isEvent = e => e && typeof e === 'object' && typeof e.t === 'string' && !isNaN(Date.parse(e.t)) && typeof e.type === 'string';

// Rolling event list: previous events (any order) + this update's events (stamped `t`) → newest first, events
// older than `days` dropped, a fresh event identical to the latest kept event of its group dropped, ≤ cap.
export function mergeEvents(oldEvents, fresh, nowMs, opts) {
  const days = (opts && opts.days) || EVENT_DAYS, cap = (opts && opts.cap) || EVENT_CAP;
  const cutoff = nowMs - days * 864e5;
  const kept = (Array.isArray(oldEvents) ? oldEvents : []).filter(e => isEvent(e) && Date.parse(e.t) >= cutoff)
    .map((e, i) => ({ e, i })).sort((x, y) => (y.e.t < x.e.t ? -1 : y.e.t > x.e.t ? 1 : x.i - y.i)).map(x => x.e);
  const latest = new Map();
  for (const e of kept) { const g = groupKey(e); if (!latest.has(g)) latest.set(g, e); }
  const add = [];
  for (const e of fresh || []) {
    const g = groupKey(e), last = latest.get(g);
    if (last && identical(last, e)) continue;
    latest.set(g, e); add.push(e);
  }
  return [...add, ...kept].slice(0, cap);
}

// One update's full event list: diff(prev → next), stamped with the build time, merged into prev's events.
export function buildEvents(prev, next, nowMs) {
  const t = new Date(nowMs).toISOString();
  const ok = prev && prev.v === SIGNALS_SCHEMA && prev.stocks && typeof prev.stocks === 'object';
  const fresh = diffSignals(prev, next).map(e => ({ t, ...e }));
  return mergeEvents(ok ? prev.events : [], fresh, nowMs);
}

// File layout: valid JSON with one stock and one event per line (small, readable git diffs).
export function formatSignals(obj) {
  const lines = ['{'];
  const keys = Object.keys(obj);
  keys.forEach((k, i) => {
    const comma = i < keys.length - 1 ? ',' : '';
    const v = obj[k];
    if (k === 'stocks' && v && typeof v === 'object') {
      const tks = Object.keys(v);
      lines.push(`  "stocks": {`);
      tks.forEach((tk, j) => lines.push(`    ${JSON.stringify(tk)}: ${JSON.stringify(v[tk])}${j < tks.length - 1 ? ',' : ''}`));
      lines.push(`  }${comma}`);
    } else if (k === 'events' && Array.isArray(v)) {
      lines.push(`  "events": [`);
      v.forEach((e, j) => lines.push(`    ${JSON.stringify(e)}${j < v.length - 1 ? ',' : ''}`));
      lines.push(`  ]${comma}`);
    } else lines.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}${comma}`);
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}
