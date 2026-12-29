// End-to-end test of the Android app on a virtual phone (GitHub runner, android.yml). It serves this checkout to the phone (adb reverse), plants a
// MADE-UP portfolio in Chrome, then uses the app like a person: allow notifications → dashboard opens → the list reaches the app → the scores
// file changes while everything is closed → notifications → tap one → update → offline → restart. Small pictures go into the log as text.
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, extname, normalize } from 'node:path';
import { computeAlerts, notificationPlan, compactSignals } from '../../app/alerts_core.mjs';
const run = promisify(execFile), ROOT = process.cwd(), PKG = 'com.omarvita.tasi', PORT = 8099, OUT = process.env.OUT || 'shots', sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
let bad = 0, n = 0; const t0 = Date.now(), ok = (c, m, x) => { n++; if (!c) bad++; console.log(`TEST ${c ? 'ok  ' : 'FAIL'} ${Math.round((Date.now() - t0) / 1000)}s ${m}${x !== undefined && !c ? ' — ' + String(x).slice(0, 600) : ''}`); return c; };
const adb = async (...a) => { try { const r = await run('adb', a, { maxBuffer: 1 << 28, timeout: 45000 }); return r.stdout.trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || e.message}`.trim(); } };
const sh = c => adb('shell', c), until = async (f, sec, step = 1500) => { const e = Date.now() + sec * 1000; for (;;) { const v = await f().catch(() => null); if (v) return v; if (Date.now() > e) return null; await sleep(step); } };

// ── the "server": this checkout, a scores file that can change, and a market price list ──
const feed0 = JSON.parse(readFileSync(join(ROOT, 'data/signals.json'), 'utf8')); feed0.assets = { ...feed0.assets, gold: { ...(feed0.assets || {}).gold, ab: false, tr: -15.6, g200: 517 } }; let feed = feed0, px = 27, rel = 1, links = null, asked = { feed: 0, px: 0 };
const PF = { schema: 3, fx: { USDSAR: 3.75 }, savedAt: 1, assets: { A: { name: 'Test A', type: 'tasi', ccy: 'SAR', ticker: '2222.SR', unit: 'share', history: [{ id: 'a', d: '2024-01-15', t: 'buy', u: 100, price: 30 }], dividends: [] }, B: { name: 'Test B', type: 'tasi', ccy: 'SAR', ticker: '1120.SR', unit: 'share', history: [{ id: 'b', d: '2024-01-15', t: 'buy', u: 50, price: 80 }], dividends: [] } } };
const SEED = `<!doctype html><title>seed</title><script>localStorage.setItem('tasi_disc','1');localStorage.setItem('TASI_portfolio_v3',${JSON.stringify(JSON.stringify(PF))});localStorage.setItem('TASI_alerts',${JSON.stringify(JSON.stringify({ '2222.SR': { target: 25, dir: 'below', ts: 1 } }))});document.title='seeded';document.write('seeded')</script>`;
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname, send = (b, t) => { s.writeHead(200, { 'Content-Type': t, 'Cache-Control': 'no-cache' }); s.end(b); };
  if (p === '/__seed') return send(SEED, 'text/html');
  if (p === '/test-prices') { asked.px++; q.resume(); return send(JSON.stringify({ totalCount: 2, data: [{ s: 'TADAWUL:2222', d: ['2222', px] }, { s: 'TADAWUL:1120', d: ['1120', 90] }] }), 'application/json'); }
  if (p === '/test-release') return send(JSON.stringify({ tag_name: 'android-v1.' + rel }), 'application/json');
  if (p === '/.well-known/assetlinks.json') { if (!links) { s.writeHead(404); return s.end(); } return send(links, 'application/json'); }
  if (p === '/__popup') return send('<!doctype html><title>popup</title>sign-in window<script>setTimeout(()=>{ if (opener) opener.postMessage("signed-in", "*"); setTimeout(()=>window.close(), 400); }, 900)</script>', 'text/html');   // plays Google's sign-in window (another origin: 127.0.0.1)
  if (p === '/data/signals.json') { asked.feed++; return send(JSON.stringify(feed), 'application/json'); }
  const f = join(ROOT, normalize(decodeURIComponent(p))); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { s.writeHead(404); return s.end(); }
  send(readFileSync(f), TYPES[extname(f)] || 'application/octet-stream');
}).listen(PORT, '127.0.0.1');

// ── the phone ──
let sharp = null; try { sharp = (await import('sharp')).default; } catch (e) {}
const shot = async name => { try { const { stdout } = await run('adb', ['exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 1 << 26 }); writeFileSync(join(OUT, name + '.png'), stdout); if (!sharp) return; const j = (await sharp(stdout).resize({ width: 400 }).jpeg({ quality: 62 }).toBuffer()).toString('base64'); for (let i = 0; i < j.length; i += 6000) console.log(`PIC ${name} ${j.slice(i, i + 6000)}`); } catch (e) { console.log(`picture ${name}: ${e.message}`); } };
const nodes = async () => { await sh('uiautomator dump /sdcard/u.xml'); const x = await sh('cat /sdcard/u.xml'); return [...x.matchAll(/<node [^>]*>/g)].map(m => { const a = k => (m[0].match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || '', b = a('bounds').match(/\d+/g) || []; return { text: a('text').replace(/&#(\d+);/g, (m, k) => String.fromCodePoint(+k)).replace(/&quot;/g, '"').replace(/&amp;/g, '&'), id: a('resource-id'), x: (+b[0] + +b[2]) >> 1, y: (+b[1] + +b[3]) >> 1 }; }); };
const tapText = async (re, sec = 15) => { const e = await until(async () => (await nodes()).find(q => re.test(q.text)), sec, 700); if (e) await sh(`input tap ${e.x} ${e.y}`); return e; };
const cdp = async (expr) => {   // evaluates in the dashboard page open in Chrome
  await adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote'); const tabs = (await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(4000) })).json()).filter(t => t.type === 'page' && /TASI_Dashboard/.test(t.url)); if (!tabs.length) return null;
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl); try { return await new Promise((res, rej) => { const k = setTimeout(() => rej(new Error('devtools timeout')), 8000); ws.onerror = () => rej(new Error('devtools')); ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } })); ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) { clearTimeout(k); res(d.result.result ? d.result.result.value : null); } }; }); } finally { ws.close(); } };
const prefs = async () => (await sh(`run-as ${PKG} cat shared_prefs/tasi.xml`)).replace(/&quot;/g, '"').replace(/&amp;/g, '&'), sync = async () => { const m = (await prefs()).match(/<string name="sync">([\s\S]*?)<\/string>/); return m ? JSON.parse(m[1]) : null; }, status = async () => ((await prefs()).match(/<string name="status">([^<]*)/) || [])[1] || '';
const jobs = async () => [...(await sh('dumpsys jobscheduler')).matchAll(new RegExp(`JOB (?:([\\w.@]+):)?#?u\\d+a\\d+/(\\d+):[^\\n]*${PKG.replace(/\./g, '\\.')}`, 'g'))].map(m => ({ ns: m[1] || null, id: m[2] })).filter((j, i, a) => a.findIndex(k => k.id === j.id && k.ns === j.ns) === i);
const notes = async () => { const t = await sh('dumpsys notification --noredact'), o = []; for (const b of t.split(/NotificationRecord\(/).slice(1)) if (b.startsWith('0x') && b.slice(0, 300).includes(PKG)) o.push({ title: (b.match(/android\.title=\w+ \((.*)\)/) || [])[1], text: (b.match(/android\.text=\w+ \((.*)\)/) || [])[1] }); return o.filter((a, i) => a.title && o.findIndex(q => q.title === a.title && q.text === a.text) === i); };
setTimeout(async () => { ok(false, 'time is up: the test hung (see the last line above)'); await Promise.race([shot('9_hung'), sleep(15000)]); process.exit(1); }, 9 * 60e3).unref();
const gms = async () => (await sh('logcat -d | grep -a "com.google.android.gms.*has died" | tail -1')).slice(0, 18) ? '(Google services restarted at ' + (await sh('logcat -d | grep -a "com.google.android.gms.*has died" | tail -1')).slice(6, 14) + ')' : '';
const topApp = async () => ((await sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|ResumedActivity"')).match(/u0 ([\w.]+)\//) || [])[1] || '';
// the dashboard's window is gone (and not merely still starting) → open it again, as a person would
const again = async f => { const gone = async () => !/chrome|permission|tasi/.test(await topApp()); if (await gone() && (await sleep(3000), await gone())) { console.log('  the window was closed', await gms(), '— opening again'); await f(); await sleep(2500); return true; } return false; };
const APK = process.env.APK1, APK2 = process.env.APK2, open = () => sh(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${PKG}/.MainActivity`);

try {
  console.log('phone:', await sh('getprop ro.build.version.release'), '· Chrome', (await sh('dumpsys package com.android.chrome | grep -m1 versionName')).trim(), '· WebView', (await sh('dumpsys webviewupdate | grep -m1 "Current WebView"')).trim());
  await sh('echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'); await sh('am set-debug-app --persistent com.android.chrome'); await adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  await sh('settings put global hide_error_dialogs 1');   // the slow virtual phone's own "isn't responding" windows
  await until(async () => parseFloat((await sh('cat /proc/loadavg')).split(' ')[0]) < 6, 60, 3000); console.log('  load at the start:', await sh('cat /proc/loadavg'));
  if (process.env.PART !== 'real') {
  const seed = async () => { await sh(`am start -a android.intent.action.VIEW -d http://localhost:${PORT}/__seed com.android.chrome`); await sleep(9000); }; await seed();
  ok(/Success/.test(await adb('install', '-r', APK)), 'the app installs'); await adb('logcat', '-c');

  // the virtual phone updates its own Google services after the start; that closes Chrome and any open question → open the app again, as a person would
  await open(); let allow = await tapText(/^Allow$/, 20); if (!allow) { console.log('  no question on the first start; on the screen:', JSON.stringify((await nodes()).map(q => q.text).filter(Boolean).slice(0, 12)), await gms()); await sh('input keyevent KEYCODE_HOME'); await sh('am force-stop com.android.chrome'); await open(); allow = await tapText(/^Allow$/, 20); }
  ok(!!allow, 'the app asks for permission to notify (again, if the question was interrupted)'); if (!allow) await sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  const opened = () => until(async () => { await again(open); return (await cdp('document.title')) !== null; }, 90, 3000); ok(await opened(), 'the dashboard opens in Chrome');
  if ((await until(() => cdp('typeof portfolioV3!=="undefined"&&portfolioV3?String(Object.keys(portfolioV3.assets||{}).length):null'), 20)) !== '2') { console.log('  Chrome was closed before it had saved the made-up portfolio', await gms(), '— planted again'); await seed(); await sh('am force-stop com.android.chrome'); await open(); await opened(); } await sleep(2500); await shot('1_open');
  const next = await until(async () => !(await again(open)) && (await cdp('!!(typeof _andNext!=="undefined"&&_andNext)')) === true, 150, 3000); ok(next, 'the dashboard finished loading and prepared the list', await cdp('JSON.stringify([_andTok&&_andTok.length,_appReadyDone,_provisional(),location.href])').catch(e => e.message));
  for (let k = 0; k < 2 && (await cdp('String(Object.keys(portfolioV3.assets||{}).length)').catch(() => '0')) !== '2'; k++) { console.log('  the made-up portfolio was lost when Chrome was closed — planted again'); await seed(); await sleep(6000); await sh('am force-stop com.android.chrome'); await open(); await until(async () => (await cdp('!!(typeof _andNext!=="undefined"&&_andNext)')) === true, 120, 3000); }
  await shot('2_loaded'); await sh('input tap 540 1200'); const S = await until(sync, 25);
  ok(S && S.prefs.myTickers.includes('2222.SR') && S.prefs.myTickers.includes('1120.SR'), 'one tap hands the list to the app', JSON.stringify(S)); ok(S && S.price['2222.SR'] && S.price['2222.SR'].target === 25, 'the price alert arrives too'); ok(S && S.month && S.month.lines.length > 0 && !/SAR/.test(S.month.lines.join()), 'the month list arrives, without amounts', JSON.stringify(S && S.month)); ok(S && !('k' in S), 'the secret word is not stored with the list');
  const st1 = await until(async () => { const s = await status(); return /First check|nothing new/i.test(s) ? s : null; }, 60); ok(st1, 'the first check runs by itself', await status()); console.log('  status:', st1); ok((await notes()).length === 0, 'no alert on the first check');

  // another app (or a web page) must not be able to plant a list
  const fake = Buffer.from(JSON.stringify({ v: 1, k: 'x'.repeat(24), prefs: { myTickers: [] } })).toString('base64url'); await sh(`am start -a android.intent.action.VIEW -d 'tasiapp://sync?d=${fake}'`); await sleep(1500); ok(((await sync()) || { prefs: { myTickers: [] } }).prefs.myTickers.length === 2, 'a list without the right word is refused');

  // everything closed → the server's file and a price change → the phone's own timer runs the check
  await sh('input keyevent KEYCODE_HOME'); await sleep(1000); await sh('am force-stop com.android.chrome');
  await sh(`pm revoke ${PKG} android.permission.POST_NOTIFICATIONS`); await sleep(1500);   // before the change: Android's own timer may run the check at any moment from here on
  const up = JSON.parse(JSON.stringify(feed0)); up.generated = feed0.generated + (feed0.generated > 1e12 ? 36e5 : 3600); up.generatedISO = new Date().toISOString(); up.stocks['2222.SR'].q = '2026-12-31'; up.assets.gold = { ...up.assets.gold, ab: true, tr: 0.4 };   // gold back above its 200-day average
  const c = up.stocks['1120.SR'].comp; for (const k of Object.keys(c)) if (c[k] != null) c[k] = 5; feed = up; px = 24.5;
  const plan = notificationPlan(computeAlerts(compactSignals(feed0), up, (S || {}).prefs || {}, { nowMs: Date.now() }).alerts, `http://localhost:${PORT}/`); console.log('  the dashboard\'s own rules expect:', JSON.stringify(plan.map(p => p.title))); ok(plan.some(p => /Gold: weaker time is over/.test(p.title) || /Gold is back above/.test(p.body)), 'the gold alert is among them');
  await adb('root'); await sleep(2500); await adb('wait-for-device'); await adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`); await sh('settings put global auto_time 0'); await sh(`date @${Math.floor(Date.now() / 1000) + 3 * 3600}`); const pid = () => sh(`pidof ${PKG} || echo none`);
  // closed = the running process was killed and the home screen is showing (Android may start an empty process again for its timers)
  const close = async () => { const p = await pid(); if (p !== 'none') await sh(`kill -9 ${p}`); await sleep(1200); const t = await topApp(); return ((await pid()) !== p || p === 'none') && !/tasi|chrome/.test(t) ? 0 : `${p} ${t}`; }; const c1 = await close(); ok(c1 === 0, 'the app is closed: process killed, home screen showing', c1);
  const J = await jobs(); ok(J.length > 0, 'a repeating check is scheduled', (await sh(`dumpsys jobscheduler | grep ${PKG} | head -5`)));
  for (const j of await jobs()) await sh(`cmd jobscheduler run -f ${j.ns ? '-n ' + j.ns : ''} ${PKG} ${j.id}`); ok(await until(async () => /waiting: notifications are switched off/.test(await status()), 40), 'notifications switched off: the alerts wait, and the app says so', await status()); ok((await notes()).length === 0, 'and nothing is shown meanwhile');
  await sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`); await sh(`date @${Math.floor(Date.now() / 1000) + 6 * 3600}`); const c2 = await close(); ok(c2 === 0, 'closed again', c2);
  for (const j of await jobs()) console.log('  timer:', await sh(`cmd jobscheduler run -f ${j.ns ? '-n ' + j.ns : ''} ${PKG} ${j.id}`));
  const got = await until(async () => { const a = await notes(); return a.length >= plan.length + 1 ? a : null; }, 60) || await notes(); console.log('  notifications:', JSON.stringify(got));
  ok(plan.length > 0 && plan.every(p => got.some(g => g.title === p.title)), 'alerts arrive while the app is closed, the same ones the dashboard\'s rules give', JSON.stringify(got)); ok(got.some(g => /Price alert/.test(g.title) && /24\.5/.test(g.text)), 'the price alert arrives while the app is closed', await status());
  await sh('cmd statusbar expand-notifications'); await sleep(2000); await shot('3_alerts'); const hit = await tapText(/Price alert|24\.5/, 10); ok(hit, 'the notification can be tapped');
  const front = async () => ((await sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|ResumedActivity"')).match(/u0 ([\w.]+)\//) || [])[1] || '', url = await until(async () => { const u = await cdp('location.href'); return u && /stock=2222/.test(u) ? u : null; }, 40); ok(url, 'tapping it opens that stock\'s address', await cdp('location.href').catch(e => e.message));
  const seen = await until(async () => { const f = await front(); console.log('  in front:', f || '?'); if (await again(() => sh(`am start -n ${PKG}/.MainActivity -a android.intent.action.VIEW -d 'http://localhost:${PORT}/TASI_Dashboard.html?source=alert#stock=2222.SR'`))) return null; return (await cdp('!_provisional() && document.body.innerText.includes("2222")')) === true ? f : null; }, 60, 5000); await sleep(4000); await shot('4_stock');
  if (!ok(seen && /chrome/.test(await front()), 'and it stays open, with the stock on the screen', await front())) { console.log((await adb('logcat', '-d', '-b', 'crash')).slice(-2500)); console.log((await sh('logcat -d | grep -a -E "ActivityTaskManager|am_kill|am_proc_died|lowmemorykiller|am_crash|Process com.android.chrome|has died|CustomTab" | tail -45')).slice(-9000)); }
  for (const j of await jobs()) await sh(`date @${Math.floor(Date.now() / 1000) + 9 * 3600}`) && await sh(`cmd jobscheduler run -f ${j.ns ? '-n ' + j.ns : ''} ${PKG} ${j.id}`); await sleep(6000); ok(!(await notes()).some(g => /Price alert/.test(g.title)), 'the same price alert is not repeated', JSON.stringify(await notes()));

  await sh('cmd statusbar collapse'); await sh(`am start -n ${PKG}/.StatusActivity`); await sleep(2500); await shot('5_status'); ok((await nodes()).some(q => /Notifications are allowed/.test(q.text) && /2 stocks, 1 price alert/.test(q.text)), 'the status page tells the truth', JSON.stringify((await nodes()).map(q => q.text).filter(Boolean)));
  await sh(`appwidget grantbind --package ${PKG} --user 0`); await sh(`am start -n ${PKG}/.WidgetTestActivity`); await sleep(3000); await shot('6_widget'); const W = (await nodes()).map(q => q.text).filter(Boolean); ok(S && S.month && W.some(t => t.includes(S.month.lines[0])) && W.some(t => t.includes(S.month.lines.length > 6 ? '… and' : S.month.lines.at(-1))), 'the widget shows this month\'s actions, and says when lines are left out', JSON.stringify(W));

  const before = await sync(); ok(/Success/.test(await adb('install', '-r', APK2)), 'an update installs over the old version'); ok(JSON.stringify(await sync()) === JSON.stringify(before) && /versionCode=2/.test(await sh(`dumpsys package ${PKG} | grep versionCode`)), 'the update keeps the list');
  const shut = async () => { await sh('input keyevent KEYCODE_HOME'); await sh('am force-stop com.android.chrome'); await sh(`am force-stop ${PKG}`); await sleep(1500); };   // Android's own "Force stop" for both; opening the app plans its checks again
  const offline = async (mode, name) => { await adb('logcat', '-c'); await adb('reverse', '--remove-all'); await shut(); await open(); const off = await until(async () => { const v = await cdp('typeof allData!=="undefined"&&allData.length'); return v > 200 ? v : null; }, 45, 2500); await shot(name);
    if (!ok(off, `${mode}: without the server the dashboard still opens with its last data`, off)) { console.log('  in front:', await front()); try { console.log('  pages:', (await (await fetch('http://127.0.0.1:9222/json')).text()).slice(0, 600)); } catch (e) { console.log('  pages: none', e.message); } console.log((await sh('logcat -d | grep -a -v "wifi\\|audio" | grep -a -E "chromium|cr_|ActivityTaskManager|TWA|Trusted|com.omarvita|am_crash|Displayed" | tail -60')).slice(0, 12000)); }
    await adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`); };
  await offline('normal tab', '7_offline');

  // a new version is published → one notice, and the status page offers it
  await sh('cmd statusbar collapse'); rel = 99; await sh(`date @${Math.floor(Date.now() / 1000) + 30 * 3600}`); for (const j of await jobs()) await sh(`cmd jobscheduler run -f ${j.ns ? '-n ' + j.ns : ''} ${PKG} ${j.id}`);
  ok(await until(async () => (await notes()).some(g => /App update ready/.test(g.title)), 40), 'a new app version is announced', JSON.stringify(await notes())); await sh(`am start -n ${PKG}/.StatusActivity`); await sleep(2500); ok((await nodes()).some(q => /new version of this app is ready \(1\.99, you have 1\.2\)/.test(q.text)) && (await nodes()).some(q => /Download the new version/.test(q.text)), 'the status page offers the download', JSON.stringify((await nodes()).map(q => q.text).filter(Boolean))); await shot('6b_update');

  // full screen: once the website confirms the app, Chrome's address bar is gone; a sign-in window and the hand-over must still work there
  const { stdout: cert } = await run('bash', ['-c', `$(ls -d $ANDROID_HOME/build-tools/* | sort -V | tail -1)/apksigner verify --print-certs ${APK2} | grep -i "SHA-256 digest" | head -1`]), fp = (cert.match(/[0-9a-f]{64}/) || [''])[0].toUpperCase().replace(/(..)(?=.)/g, '$1:');
  links = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: PKG, sha256_cert_fingerprints: [fp] } }]);
  await sh(`echo 'chrome --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url="http://localhost:${PORT}"' > /data/local/tmp/chrome-command-line`); await tapText(/^Check now$/, 10); ok(await until(async () => /name="linked" value="true"/.test(await prefs()), 40), 'the app notices that the website confirms it', (await prefs()).slice(-600));
  await shut(); await open(); await until(async () => { if (await again(open)) return null; return (await cdp('typeof _provisional==="function"&&!_provisional()')) === true; }, 90, 3000); await sleep(3000); await shot('6c_fullscreen');
  const N = (await nodes()).map(q => q.text + '|' + q.id); ok(!N.some(t => /localhost:8099|url_bar|close_button/.test(t)) && (await cdp("matchMedia('(display-mode: standalone)').matches").catch(() => null)) === true, 'full screen: no address bar', JSON.stringify(N.filter(t => /localhost|url_bar|toolbar|close/.test(t)).slice(0, 8)));
  await cdp(`window.__got=null;addEventListener('message',e=>{if(e.data==='signed-in')window.__got=e.origin});document.addEventListener('click',()=>window.open('http://127.0.0.1:${PORT}/__popup','signin','width=400,height=500'),{once:true,capture:true});1`); await sh('input tap 540 1500'); await sleep(1800); await shot('6d_signin'); ok(await until(async () => (await cdp('window.__got')) === `http://127.0.0.1:${PORT}`, 20), 'full screen: a sign-in window opens and reports back', await cdp('String(window.__got)').catch(e => e.message));
  const at0 = ((await prefs()).match(/name="syncAt" value="(\d+)"/) || [])[1]; await until(async () => (await front()) && /chrome/.test(await front()), 10); await cdp(`localStorage.removeItem('tasi_and_sent');_andLast=0;1`); await until(async () => (await cdp('!!_andNext')) === true, 20); await sh('input tap 540 1500'); ok(await until(async () => ((await prefs()).match(/name="syncAt" value="(\d+)"/) || [])[1] !== at0, 20), 'full screen: the list still reaches the app', at0);

  // the phone's back key: one window per press, then out of the app (Chrome skips history steps a page adds without a tap → every window is opened by a real tap)
  { const wins = () => cdp('_bkWins().map(e=>e.id).join(">")'), tapTo = async js => { await cdp(`document.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();${js}},{once:true,capture:true});1`); await sh('input tap 540 1300'); await sleep(1800); }, key = async () => { await sh('input keyevent KEYCODE_BACK'); await sleep(1800); };
    await tapTo("showPortfolioPanel('holdings')"); await tapTo("_portV3AssetDetail('A')"); await tapTo("openModalByTicker('2222.SR')"); const w = [await wins()]; await shot('6e_windows'); for (let k = 0; k < 3; k++) { await key(); w.push(await wins().catch(() => 'left')); }
    ok(w.join(' | ') === 'portfolio-modal>portv3-asset-modal>modal | portfolio-modal>portv3-asset-modal | portfolio-modal | ' && /chrome/.test(await front()), 'the back key closes one window per press and stays in the app', w.join(' | ')); await key(); ok(!/chrome/.test(await topApp()), 'with nothing open the back key leaves the app', await topApp()); }

await offline('full screen', '7b_offline');

  await adb('reboot'); await sleep(8000); await run('adb', ['wait-for-device'], { timeout: 120000 }).catch(() => {}); await until(async () => (await sh('getprop sys.boot_completed')) === '1', 120, 2000); const J2 = await until(async () => { const j = await jobs(); return j.length ? j : null; }, 60, 2500); ok(J2, 'after a restart of the phone the check is still scheduled');

  }

  // the REAL app (release build, signed, live website and live market prices), as the owner installs it — without any portfolio
  if (process.env.PART === 'real') {
    const r1 = await adb('install', process.env.REAL1), r2 = await adb('install', '-r', process.env.REAL2); ok(/Success/.test(r1), 'the real, signed app installs', r1); ok(/Success/.test(r2), 'a second signed build is accepted as its update', r2); if (!/Success/.test(r1)) throw new Error('not installed'); await open(); await tapText(/^Allow$/, 25);
    const live = await until(async () => { if (await again(open)) return null; const v = await cdp('location.host+" "+(typeof allData!=="undefined"?allData.filter(d=>d.price>0).length:0)'); return /^omarvita\.github\.io (2\d\d|3\d\d)/.test(v || '') ? v : null; }, 120, 3000); ok(live, 'it opens the live dashboard with prices', await cdp('location.href').catch(e => e.message)); await shot('8_real');
    await sh(`am start -n ${PKG}/.StatusActivity`); await tapText(/^Check now$/, 15); const t = await until(async () => (await nodes()).map(q => q.text).find(x => /Last check .*(First check done|nothing new|new alert)/s.test(x)), 60, 2000); ok(t, 'its own check works against the live website', JSON.stringify((await nodes()).map(q => q.text).filter(Boolean)));
  }
} catch (e) { ok(false, 'the test itself stopped', e.stack); }
const crash = (await adb('logcat', '-d', '-b', 'crash')); ok(!crash.includes(PKG), 'no crash of the app', crash.slice(0, 1500)); writeFileSync(join(OUT, 'logcat.txt'), await adb('logcat', '-d'));
console.log(`TEST RESULT ${n - bad} of ${n} passed · asked for scores ${asked.feed}×, prices ${asked.px}×`); srv.close(); process.exit(bad ? 1 : 0);
