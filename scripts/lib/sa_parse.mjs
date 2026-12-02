// StockAnalysis.com statement pages embed their data as a JavaScript object literal (SvelteKit),
// e.g. financialData:{datekey:["2026-09-30",…],revenue:[1.2e9,…],…}. This module extracts that
// object WITHOUT executing any of the site's code: a tiny recursive-descent parser for the literal
// subset used there (objects with bare or quoted keys, arrays, double-quoted strings, numbers incl.
// ".5"/"-.5"/exponents, null/true/false/void 0). Anything else → parse error → caller skips the page.

export function parseJsLiteral(src, start = 0) {
  let i = start;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const fail = m => { throw new Error(`${m} at ${i}: ${src.slice(i, i + 30)}`); };
  function str() {
    let out = ''; i++; // opening "
    while (i < src.length) {
      const c = src[i++];
      if (c === '"') return out;
      if (c === '\\') {
        const e = src[i++];
        if (e === 'u') { out += String.fromCharCode(parseInt(src.slice(i, i + 4), 16)); i += 4; }
        else out += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' })[e] ?? e;
      } else out += c;
    }
    fail('unterminated string');
  }
  function num() {
    const m = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i, i + 40));
    if (!m) fail('bad number'); i += m[0].length; return Number(m[0]);
  }
  function key() {
    ws();
    if (src[i] === '"') return str();
    const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 200));
    if (!m) fail('bad key'); i += m[0].length; return m[0];
  }
  function val() {
    ws();
    const c = src[i];
    if (c === '{') {
      i++; const o = {}; ws();
      if (src[i] === '}') { i++; return o; }
      for (;;) {
        const k = key(); ws(); if (src[i] !== ':') fail('expected :'); i++;
        o[k] = val(); ws();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === '}') { i++; return o; }
        fail('expected , or }');
      }
    }
    if (c === '[') {
      i++; const a = []; ws();
      if (src[i] === ']') { i++; return a; }
      for (;;) {
        a.push(val()); ws();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === ']') { i++; return a; }
        fail('expected , or ]');
      }
    }
    if (c === '"') return str();
    if (src.startsWith('null', i)) { i += 4; return null; }
    if (src.startsWith('true', i)) { i += 4; return true; }
    if (src.startsWith('false', i)) { i += 5; return false; }
    if (src.startsWith('void 0', i)) { i += 6; return null; }
    if (c === '-' || c === '.' || (c >= '0' && c <= '9')) return num();
    fail('unexpected token');
  }
  const v = val();
  return { value: v, end: i };
}

// First `financialData:{…}` object in a statement page → { datekey:[…], field:[…], … } or null.
export function extractFinancialData(html) {
  let from = 0;
  for (;;) {
    const k = html.indexOf('financialData:{', from);
    if (k < 0) return null;
    try {
      const { value } = parseJsLiteral(html, k + 'financialData:'.length);
      if (value && Array.isArray(value.datekey) && value.datekey.length) return value;
    } catch (e) { /* malformed — try the next occurrence */ }
    from = k + 15;
  }
}
