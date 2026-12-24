// Runs the built extension in a real browser. Every "website" here is served from this computer.
// node test/browser.mjs chrome|firefox [screenshotDir]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
import { chromeDriver, firefoxDriver } from './drivers.mjs'; import { fingerprint, shardOf } from '../extension/core/hash.js';
const [kind, shots] = process.argv.slice(2), port = kind === 'chrome' ? 8123 : 8124, me = `http://localhost:${port}`;
const PAGES = {
  'reported-scam-site.example': '<title>Prize</title><h1>You won</h1>',
  'quiet-garden-club.example': '<title>Garden club</title><h1>Welcome</h1><p>We meet on Sundays to talk about roses and tomatoes.</p><a href="/about">About</a>',
  'coinbaserescue.example': '<title>Hi</title>',
  'nimbus-files.example': '<title>PayPal - Log in to your account</title><h1>PayPal</h1><p>Your account has been limited. Confirm your identity to restore access.</p><form action=""><input type="email" name="email" placeholder="Email"><input type="password" name="pass" placeholder="Password"><button>Log In</button></form><a href="#">Help</a><a href="#">Contact</a>',
  'jumps-away.example': null,
  'my-chat-app.example': '<title>Chat</title><p>Your parcel is held <a id="bad" href="http://reported-scam-site.example/pay">http://reported-scam-site.example/pay</a></p><p>Join us <a id="good" href="http://quiet-garden-club.example/">garden club</a></p>',
};
PAGES['ilpvgs.hii-whatsappt.com'] = PAGES['hii-whatsappt.com'] = '<title>WhatsApp Web</title><h1>Log in to WhatsApp Web</h1><p>Open WhatsApp on your phone. Tap Linked devices, then Link a device. Point your phone at this screen to scan the QR code.</p>';
PAGES['sample.bank.in'] = PAGES['nimbus-files.example'];
const fp = Buffer.from(await fingerprint('reported-scam-site.example')), rows = [fp];
for (let i = 0; i < 2000; i++) rows.push(Buffer.from(await fingerprint(`filler${i}.example`)));
rows.sort(Buffer.compare);
const asked = []; let aiBody, feedUp = true;
const server = http.createServer((q, r) => {
  const u = new URL(q.url, me), send = (code, type, body) => { r.writeHead(code, { 'content-type': type }); r.end(body); };
  if (u.hostname === 'localhost') {
    if (u.pathname.startsWith('/v1/chat')) { let b = ''; q.on('data', (d) => (b += d)).on('end', () => { aiBody = { ...JSON.parse(b), auth: q.headers.authorization }; send(200, 'application/json', JSON.stringify({ choices: [{ message: { content: '{"verdict":"scam","reason":"It copies PayPal."}' } }] })); }); return; }
    if (!feedUp) return send(503, 'text/plain', '');
    asked.push(u.pathname);
    if (u.pathname === '/v1/all.bin') return send(200, 'application/octet-stream', Buffer.concat(rows));
    if (u.pathname === '/v1/recent.bin') return send(200, 'application/octet-stream', '');
    return send(200, 'application/octet-stream', Buffer.concat(rows.filter((x) => u.pathname === `/v1/s/${shardOf(x)}.bin`)));
  }
  if (u.hostname === 'jumps-away.example') { r.writeHead(302, { location: 'http://reported-scam-site.example/landing' }); return r.end(); }
  send(PAGES[u.hostname] ? 200 : 404, 'text/html', PAGES[u.hostname] || 'none');
}).listen(port);
const dir = `dist-test-${kind}`;
execFileSync('node', ['scripts/build.mjs'], { env: { ...process.env, SNIFFR_FEED: `${me}/v1/`, DIST: dir } });
{ // real chat sites are https only, so the test copy also treats this made-up one as a chat site
  const f = `${dir}/${kind}/manifest.json`; fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('https://web.whatsapp.com/*', 'http://my-chat-app.example/*'));
}
const ext = path.resolve(dir, kind), ff = kind === 'firefox', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { let why = ''; for (let i = 0; i < 50; i++) { try { const v = await f(); if (v) return v; } catch (e) { why = e.message; } await wait(150); } throw new Error(`Timed out: ${what} ${why}`); };
let passed = 0; const ok = (name) => { passed++; console.log(`  ok  ${name}`); };
const text = (t, q) => t.run((q) => document.querySelector(q)?.textContent || '', q), has = (t, q) => t.run((q) => !!document.querySelector(q), q), click = (t, q) => t.run((q) => document.querySelector(q).click(), q);
const shot = async (t, n) => { if (shots) { await wait(n === 'warning' ? 3500 : 300); /* let the dog unfold */ await t.shot(`${shots}/${kind}-${n}.png`); } };
const driver = await (ff ? firefoxDriver : chromeDriver)(ext, port), { base } = driver;
try {
  const ui = await driver.tab(1000, 900);
  await until(async () => { await ui.go(`${base}ui/welcome.html`); return has(ui, '#save'); }, 'welcome page');
  await until(() => asked.includes('/v1/recent.bin'), 'first download'); assert.ok(!asked.some((a) => a.includes('/s/')));
  ok('the list downloads by itself, with no live lookups before the user agrees'); await shot(ui, 'welcome');

  const p = await driver.tab(1000, 760), warned = () => until(async () => (await p.url()).startsWith(`${base}ui/warning.html`) && text(p, '#host'), 'warning page');
  await p.go('http://reported-scam-site.example/win'); assert.equal(await warned(), 'reported-scam-site.example'); ok('a listed site is stopped'); await shot(p, 'warning');
  await p.go('http://quiet-garden-club.example/'); await wait(1200); assert.equal(new URL(await p.url()).hostname, 'quiet-garden-club.example'); assert.ok(!(await has(p, 'html > div'))); ok('an ordinary site opens with no warning');
  await p.go('http://jumps-away.example/'); await warned(); ok('a redirect to a listed site is stopped');

  await p.go('http://ilpvgs.hii-whatsappt.com/'); assert.equal(await warned(), 'ilpvgs.hii-whatsappt.com'); ok('a fake WhatsApp address is stopped');
  await p.go('http://coinbaserescue.example/'); assert.equal(await warned(), 'coinbaserescue.example'); ok('so is a fake of another brand');
  await p.go('http://hii-whatsappt.com/'); await until(() => has(p, 'html > div'), 'WhatsApp page warning'); ok('a fake WhatsApp QR login gets a warning, with no password box on it');
  // The real popup, not the page in a tab: it opens tiny and must grow to its full width.
  await p.go('http://quiet-garden-club.example/'); await wait(800);
  await ui.run(async () => { await (globalThis.browser ?? chrome).action.openPopup(); });
  const real = await until(() => ui.run(() => { const w = (globalThis.browser ?? chrome).extension.getViews({ type: 'popup' })[0]; return w?.document.body?.dataset.ready ? { width: w.innerWidth, head: w.document.querySelector('h1').textContent } : null; }), 'real popup');
  assert.ok(real.width >= 330 && real.width <= 360, `the popup is ${real.width} wide`); assert.notEqual(real.head, 'Not working right now.'); ok(`the real popup has its full width (${real.width})`);
  await ui.run(() => (globalThis.browser ?? chrome).extension.getViews({ type: 'popup' })[0]?.close());

  // Firefox asks its own question here, which cannot be answered from a script, so the test sets the choice directly.
  if (ff) await ui.run(async () => { await browser.storage.local.set({ live: true, asked: true }); await browser.runtime.sendMessage({ do: 'mode' }); });
  else { await click(ui, '#save'); await until(async () => (await text(ui, '#done')).startsWith('Saved'), 'choice saved'); }
  asked.length = 0; await p.go('http://reported-scam-site.example/again'); await warned();
  assert.deepEqual([...new Set(asked)], [`/v1/s/${shardOf(fp)}.bin`]); ok('live check asks only for one small piece of the list');

  await p.go('http://nimbus-files.example/'); await until(() => has(p, 'html > div'), 'page warning'); ok('a fake PayPal login on an unknown address gets an on-page warning'); await shot(p, 'banner');
  const ask = (what, site) => ui.run(async (what, site) => { const a = globalThis.browser ?? chrome, t = (await a.tabs.query({})).find((x) => x.url?.startsWith(site)); return a.runtime.sendMessage({ do: what, tabId: t.id, url: t.url }); }, what, site);
  const s = (await ask('status', 'http://nimbus')).value; assert.equal(s.level, 'caution'); assert.match(s.reasons.join(), /PayPal/); ok('the popup has the reasons');
  await p.go('http://sample.bank.in/'); await wait(1200); assert.ok(!(await has(p, 'html > div')));
  const kept = await ui.run(async () => JSON.stringify(await (globalThis.browser ?? chrome).storage.session.get(null))); assert.ok(!/"page\d+":\{"host":"sample/.test(kept)); ok('on a known site the page is never read'); await p.go('http://nimbus-files.example/'); await until(() => has(p, 'html > div'), 'page warning again');
  await ui.run(async (url) => { const a = globalThis.browser ?? chrome; await a.storage.local.set({ ai: { on: true, url, model: 'm', key: 'k1' } }); }, me);
  const answer = await ask('ask', 'http://nimbus'); assert.equal(answer.value?.verdict, 'scam', JSON.stringify(answer)); assert.equal(aiBody.auth, 'Bearer k1'); assert.ok(!JSON.stringify(aiBody).includes('http://nimbus-files.example/')); ok('own AI works and gets the site name, not the full address');

  await p.go('http://my-chat-app.example/'); await until(() => has(p, '#bad[data-sniffr=danger]'), 'marked link'); assert.ok(!(await has(p, '#good[data-sniffr]'))); ok('a bad link in a chat is marked, a good one is not'); await shot(p, 'chat');

  await p.go('http://reported-scam-site.example/x'); await warned(); await wait(300); await click(p, '#open');
  await until(async () => (await p.url()).startsWith('http://reported-scam-site.example'), 'opened anyway'); await wait(1000); assert.ok((await p.url()).startsWith('http://reported')); ok('"open it anyway" works');

  const pop = await driver.tab(ff ? 500 : 340, 600); await pop.go(`${base}ui/popup.html`); await until(() => has(pop, 'body[data-ready]'), 'popup');
  await pop.run(() => { document.querySelector('#text').value = 'Your KYC is over: paypal-secure-login.verify-account.top/kyc and quiet-garden-club.example'; document.querySelector('#form button').click(); }); await until(() => has(pop, '.result .host'), 'results');
  assert.deepEqual(await pop.run(() => [...document.querySelectorAll('.result b')].map((x) => x.className)), ['danger', '']); ok('pasted message: bad link flagged, good link not'); await shot(pop, 'popup');
  await ui.go(`${base}ui/options.html`); await until(() => text(ui, '#ver'), 'options'); await shot(ui, 'settings'); await ui.go(`${base}ui/help.html`); await shot(ui, 'help');

  feedUp = false; await p.go('http://never-seen-before-place.example/'); await wait(1500); const down = (await ask('status', 'http://never-seen')).value; assert.equal(down.level, 'ok'); assert.equal(down.checked, true); ok('if the feed is down, the saved copy is used');
  console.log(`${kind}: all ${passed} checks passed`);
} catch (e) { console.error(`${kind} FAILED after ${passed}:`, e.message); process.exitCode = 1; }
finally { await driver.close(); server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); }
