#!/usr/bin/env node
// Wake the owner's phone(s): one EMPTY Web Push (VAPID-signed, no message content) to every device in the repository
// secret TASI_PUSH → the installed app's service worker runs its alert check (sw.js 'push' → app/alerts.mjs
// runPushCheck) and shows the alerts, or one quiet "✓ TASI checked" notice. Protocol, secret format and privacy rules:
// scripts/lib/webpush.mjs.
//
// Used by .github/workflows/signals.yml (after a signals update that added events) and push-test.yml (by hand).
// ENV
//   TASI_PUSH            the secret (JSON). Missing / empty → "no push devices configured", exit 0 (unless PUSH_REQUIRE=1).
//   PUSH_REQUIRE=1       no devices configured is an error (the "Push test" workflow).
//   PUSH_WAIT_FOR        generatedISO of the feed just committed → first wait (≤ PUSH_WAIT_MAX_S, default 480 s) until
//                        GitHub Pages serves it (PUSH_FEED_URL, else https://<owner>.github.io/<repo>/data/signals.json
//                        from GITHUB_REPOSITORY); pushes anyway after the wait (the phone then finds it at its next check).
//   PUSH_TTL (s, default 43200) · PUSH_URGENCY (default normal; very-low | low | normal | high) · PUSH_REASON (log text)
// EXIT 0 = every device accepted the push, or no devices configured · 3 = at least one subscription is GONE (404/410:
// set that phone up again) · 1 = anything else failed (broken secret, refused, push service unreachable after a retry).
// $GITHUB_OUTPUT: sent=<n accepted> failed=<n> gone=<0|1> gone_names=<comma list of device names>.
// Never prints keys, endpoints or tokens — at most device names and the push service's host. In GitHub Actions every
// endpoint / key is also registered with ::add-mask:: first (defence in depth: a JSON secret is not masked part by part).
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { sendAll, parseSecret, waitForFeed, pagesFeedUrl, scrub, PushConfigError, DEFAULT_TTL, DEFAULT_URGENCY } from './lib/webpush.mjs';

export async function main({ env = process.env, fetchImpl = globalThis.fetch, log = console.log, mask = null, output = null,
  sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  const gha = env.GITHUB_ACTIONS === 'true';
  const warn = m => log(gha ? `::warning::${m}` : `⚠ ${m}`);
  const errorLine = m => log(gha ? `::error::${m}` : `✗ ${m}`);
  const outFile = output !== null ? output : (env.GITHUB_OUTPUT || null);
  const put = kv => { if (!outFile) return; try { appendFileSync(outFile, Object.entries(kv).map(([k, v]) => `${k}=${v}\n`).join('')); } catch (e) {} };
  const writeMask = mask || (gha ? v => process.stdout.write(`::add-mask::${v}\n`) : () => {});
  const secret = env.TASI_PUSH;

  // Register every secret part with the runner's log masking before anything else runs.
  let parsed;
  try { parsed = parseSecret(secret); }
  catch (e) {
    errorLine(e instanceof PushConfigError ? e.message : 'TASI_PUSH could not be read');
    put({ sent: 0, failed: 1, gone: 0 });
    return 1;
  }
  for (const d of parsed.devices) for (const v of [d.priv, d.pub, d.sub.endpoint, d.sub.keys && d.sub.keys.auth, d.sub.keys && d.sub.keys.p256dh]) if (typeof v === 'string' && v.length >= 6) writeMask(v);
  if (parsed.empty) {
    put({ sent: 0, failed: 0, gone: 0 });
    if (env.PUSH_REQUIRE === '1') { errorLine('no push devices configured — add the repository secret TASI_PUSH first (⚙ Settings → 📲 App & alerts → 🔔 Server push on the phone shows it)'); return 1; }
    log('no push devices configured (secret TASI_PUSH not set) — nothing sent');
    return 0;
  }

  const ttl = env.PUSH_TTL ? Number(env.PUSH_TTL) : DEFAULT_TTL;
  const urgency = env.PUSH_URGENCY || DEFAULT_URGENCY;
  log(`server push${env.PUSH_REASON ? ` (${env.PUSH_REASON})` : ''}: ${parsed.devices.length} device${parsed.devices.length === 1 ? '' : 's'} · TTL ${ttl} s · urgency ${urgency}`);

  if (env.PUSH_WAIT_FOR) {
    const url = env.PUSH_FEED_URL || pagesFeedUrl(env.GITHUB_REPOSITORY);
    if (url) {
      const maxMs = (Number(env.PUSH_WAIT_MAX_S) || 480) * 1000;
      const w = await waitForFeed({ url, expect: env.PUSH_WAIT_FOR, fetchImpl, sleep, maxMs, now });
      if (w.ok) log(`GitHub Pages serves the new feed (${w.served}) after ${Math.round(w.waitedMs / 1000)} s`);
      else warn(`GitHub Pages still serves ${w.served ? 'an older feed (' + w.served + ')' : 'no readable feed'} after ${Math.round(w.waitedMs / 1000)} s — pushing anyway (the phone then finds this update at its next check)`);
    }
  }

  let res;
  try { res = await sendAll(secret, { fetchImpl, log, nowMs: now(), sleep, ttl, urgency }); }
  catch (e) { errorLine(e instanceof PushConfigError ? e.message : 'push failed: ' + scrub(e && e.message || e)); put({ sent: 0, failed: 1, gone: 0 }); return 1; }
  put({ sent: res.ok.length, failed: res.failed.length, gone: res.gone.length ? 1 : 0, gone_names: res.gone.join(', ').replace(/[\r\n]/g, ' ') });
  log(`server push: ${res.ok.length} of ${res.configured} accepted${res.gone.length ? ` · ${res.gone.length} subscription${res.gone.length > 1 ? 's' : ''} gone` : ''}${res.failed.length ? ` · ${res.failed.length} failed` : ''}`);
  if (res.gone.length) { warn(`push subscription gone for: ${res.gone.join(', ')} — set that phone up again (⚙ Settings → 📲 App & alerts → 🔔 Server push) and update the TASI_PUSH secret`); return 3; }
  if (res.failed.length) { warn(`push failed for: ${res.failed.map(f => `${f.name} (${f.kind})`).join(', ')}`); return 1; }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => process.exit(code), e => { console.error('✗ send_push crashed:', scrub(e && e.message || e)); process.exit(1); });
}
