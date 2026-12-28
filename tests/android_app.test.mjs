// 🤖 Android app: the script put into the app gives the same alerts as the dashboard's own modules, and the list handed to it is complete and
// carries no amounts. (The app itself is tested on a virtual phone: android/ci/phone_test.mjs.) node tests/android_app.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildAndroidJs } from '../scripts/build_android_js.mjs';
import { computeAlerts, notificationPlan, compactSignals } from '../app/alerts_core.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), src = fs.readFileSync(join(ROOT, 'TASI_Dashboard.html'), 'utf8');
const grab = n => { const i = src.search(new RegExp('(?:async )?function ' + n + '\\(')); let k = src.indexOf('(', i), d = 0; for (; k < src.length; k++) { if (src[k] === '(') d++; else if (src[k] === ')' && --d === 0) break; } d = 0; for (k = src.indexOf('{', k); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`FAIL ${m}\n   got  ${JSON.stringify(a).slice(0, 400)}\n   want ${JSON.stringify(b).slice(0, 400)}`); } };
{ const feed = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'signals.json'), 'utf8')), up = structuredClone(feed), now = Date.now(), base = 'https://x/'; up.generated += 3600; const tks = Object.keys(up.stocks);
  tks.forEach((t, i) => { const s = up.stocks[t]; if (i % 7 === 0) s.q = '2027-03-31'; if (i % 5 === 0) for (const k of Object.keys(s.comp)) if (s.comp[k] != null) s.comp[k] = i % 2 ? 3 : 97; if (i % 11 === 0 && s.ab != null) s.ab = !s.ab; });
  const A = vm.runInContext(buildAndroidJs() + ';TasiAlerts', vm.createContext({})), P = { myTickers: tks.filter((t, i) => i % 7 === 0).slice(0, 12), mainOnly: true, trendMode: 'entry', weights: feed.weights, rules: {} };
  const one = JSON.parse(A.run(JSON.stringify(feed), '', JSON.stringify(P), '[]', now, base)); eq([one.first, one.notes.length, one.snap], [true, 0, JSON.parse(JSON.stringify(compactSignals(feed)))], 'first run: remembers, no alerts');
  const two = JSON.parse(A.run(JSON.stringify(up), JSON.stringify(one.snap), JSON.stringify(P), '[]', now, base)), want = computeAlerts(compactSignals(feed), up, P, { nowMs: now, log: [] });
  eq(two.notes, JSON.parse(JSON.stringify(notificationPlan(want.alerts, base))), 'same notifications as the dashboard'); eq(two.alerts.map(a => a.msg), want.alerts.map(a => a.msg), 'same alerts, same order'); eq(want.alerts.length > 10, true, 'the comparison covers many alerts');
  eq(JSON.parse(A.run(JSON.stringify({ ...feed, v: 99 }), '', '{}', '', now, base)).unsupported, 99, 'a newer file format is reported, not misread'); }
{ const c = vm.createContext({ JSON, btoa, TextEncoder, String }); vm.runInContext(['_andPack', '_andB64', '_plainTxt', '_andIntent', '_andHash'].map(grab).join('\n') + ";var _AND_PKG='com.omarvita.tasi'", c); const f = n => vm.runInContext(n, c);
  const o = f('_andPack')('T'.repeat(24), { myTickers: ['2222.SR'], myAssets: { gold: true }, weights: null, trendMode: 'off', mainOnly: 1, rules: { myFv: false }, enabled: true }, { '2222.SR': { target: '25', dir: 'below', ts: 5 }, '1120.SR': { target: null, dir: 'above' }, 'X': { target: 3 } }, null);
  eq(o, { v: 1, k: 'T'.repeat(24), prefs: { myTickers: ['2222.SR'], myAssets: { gold: true }, weights: null, trendMode: 'off', mainOnly: true, rules: { myFv: false } }, price: { '2222.SR': { target: 25, dir: 'below' } }, month: null }, 'the list: only what the alert rules need');
  eq(JSON.parse(Buffer.from(f('_andB64')({ a: '🟢 Buy «ش» +/=' }), 'base64url').toString()), { a: '🟢 Buy «ش» +/=' }, 'text survives the trip'); eq(/^[\w-]+$/.test(f('_andB64')({ a: 'ÿÿÿ>>>???' })), true, 'safe in a link');
  eq(f('_plainTxt')('Sell <b>2222</b> A &amp; B &lt;x&gt;'), 'Sell 2222 A & B <x>', 'plain text of a month line'); eq(f('_andIntent')('status'), 'intent://status#Intent;scheme=tasiapp;package=com.omarvita.tasi;end', 'addressed to this one app only');
  const row = grab('_pv3TodayHTML').match(/row = \(icon, txt, amt, sub\) => _pv3TodayTxt\.push\((.*?)\) && L\.push/); eq(!!row && !/amt/.test(row[1]) && /check earnings first/.test(row[1]), true, 'the widget text never contains the amount, and keeps the earnings warning'); }
// Who does the alerts on this phone? (owner 2026-12-28: server push and the passphrase box had no use)
{ const run = (hash, ref, ls = {}, ss = {}) => { const st = o => ({ getItem: k => k in o ? o[k] : null, setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } });
    const c = vm.createContext({ location: { hash, pathname: '/p', search: '' }, document: { referrer: ref }, history: { replaceState() {} }, localStorage: st(ls), sessionStorage: st(ss) }); vm.runInContext('var _andTok = null;\n' + grab('_andInit') + '\n' + grab('_andHere') + '\n_andInit();', c); return [vm.runInContext('_andTok', c), vm.runInContext('_andHere()', c), ss.tasi_andv || null]; };
  const K = 'k'.repeat(24), known = () => ({ tasi_and_sent: 'x.1', tasi_and_tok: K });
  eq(run('#app=' + K + '&v=24', ''), [K, true, '24'], 'opened from the app icon'); eq(run('', 'android-app://com.omarvita.tasi/', known()), [K, true, '999999'], 'opened by the app through a notification or the widget');
  eq([run('', 'android-app://com.omarvita.tasi.evil/', known())[0], run('', 'https://com.omarvita.tasi/', known())[0]], [null, null], 'only that one app'); eq(run('', '', known()), [null, true, null], 'another icon on the same phone: the app still does the alerts'); eq(run('', '', {}), [null, false, null], 'no app: the browser alerts are offered');
  eq(/_pushSetup|_andMakeKey|TASI_PUSH/.test(src) || fs.existsSync(join(ROOT, 'scripts/send_push.mjs')), false, 'server push and the key maker are gone'); eq(/P\.enabled && _andHere\(\)\) \{ P = await m\.setPrefs\(\{ enabled: false \}\)/.test(grab('_appOnReady')), true, 'never every alert twice'); }
eq(fs.readFileSync(join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8').includes('allowBackup="false"'), true, 'the app\'s data is not copied to a cloud backup');
console.log(`android app tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
export default { pass, fail };
