// The same small set of page actions for Chrome (through Puppeteer) and Firefox (through its built-in Marionette remote).
import puppeteer from 'puppeteer'; import net from 'node:net'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function chromeDriver(ext, port) {
  const b = await puppeteer.launch({ headless: true, pipe: true, enableExtensions: true, args: [`--proxy-server=http=127.0.0.1:${port}`, '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable'] });
  const got = await b.installExtension(ext);
  return {
    base: `chrome-extension://${got.id ?? got}/`, close: () => b.close(),
    async tab(width, height) {
      const p = await b.newPage(); await p.setViewport({ width, height });
      return { go: (u) => p.goto(u, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {}), url: async () => p.url(), run: (f, ...a) => p.evaluate(f, ...a), shot: async (f) => { await p.bringToFront(); await p.screenshot({ path: f }); } };
    },
  };
}

export async function firefoxDriver(ext, port) {
  const uuid = '11111111-2222-3333-4444-555555555555', home = fs.mkdtempSync(path.join(os.tmpdir(), 'sniffr-watch-')), profile = `${home}/p`, remote = port + 100;
  fs.mkdirSync(`${home}/Library/Application Support`, { recursive: true }); fs.mkdirSync(profile);
  const prefs = { 'marionette.port': remote, 'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': port, 'dom.security.https_first': false, 'browser.shell.checkDefaultBrowser': false, 'datareporting.policy.dataSubmissionEnabled': false, 'app.update.disabledForTesting': true, 'extensions.webextensions.uuids': JSON.stringify({ 'sniffr-watch@anu-sin-theta.github.io': uuid }) };
  fs.writeFileSync(`${profile}/user.js`, Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  const app = spawn(process.env.FIREFOX || await puppeteer.executablePath({ browser: 'firefox' }), ['--marionette', '--headless', '--no-remote', '--profile', profile], { env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' }, stdio: 'ignore' });
  let sock;
  for (let i = 0; !sock; i++) { sock = await new Promise((ok) => { const s = net.connect(remote, '127.0.0.1', () => ok(s)); s.on('error', () => ok(null)); }); if (!sock) { if (i > 80) throw new Error('Firefox did not start'); await wait(200); } }
  let buf = Buffer.alloc(0), n = 0; const open = new Map();
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) { const c = buf.indexOf(':'); if (c < 0) return; const len = +buf.subarray(0, c), end = c + 1 + len; if (buf.length < end) return; const m = JSON.parse(buf.subarray(c + 1, end)); buf = buf.subarray(end); if (Array.isArray(m)) { const q = open.get(m[1]); open.delete(m[1]); m[2] ? q[1](new Error(`${m[2].error}: ${m[2].message}`)) : q[0](m[3]); } }
  });
  const cmd = (name, params = {}) => new Promise((ok, no) => { const s = JSON.stringify([0, ++n, name, params]); open.set(n, [ok, no]); sock.write(`${Buffer.byteLength(s)}:${s}`); });
  await cmd('WebDriver:NewSession', { capabilities: { alwaysMatch: { pageLoadStrategy: 'eager', timeouts: { pageLoad: 8000, script: 15000 } } } });
  await cmd('Addon:Install', { path: ext, temporary: true });
  let line = Promise.resolve(); // one window at a time
  const inTab = (h, f) => (line = line.catch(() => {}).then(async () => { await cmd('WebDriver:SwitchToWindow', { handle: h, focus: true }); return f(); }));
  return {
    base: `moz-extension://${uuid}/`, close: async () => { const gone = new Promise((r) => app.once('exit', r)); app.kill(); await gone; await wait(1500); try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the system clears temp folders later */ } },
    async tab(width, height) {
      const { handle } = await cmd('WebDriver:NewWindow', { type: 'window' });
      await inTab(handle, () => cmd('WebDriver:SetWindowRect', { width, height: height + 90 }));
      return {
        // Extension pages can only be opened from Firefox's own window code, not as a normal visit.
        go: (u) => inTab(handle, async () => {
          if (!u.startsWith('moz-extension:')) return cmd('WebDriver:Navigate', { url: u }).catch(() => {});
          await cmd('Marionette:SetContext', { value: 'chrome' });
          try { await cmd('WebDriver:ExecuteScript', { script: 'gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() })', args: [u] }); }
          finally { await cmd('Marionette:SetContext', { value: 'content' }); }
          await wait(500);
        }), url: () => inTab(handle, async () => (await cmd('WebDriver:GetCurrentURL')).value),
        run: (f, ...a) => inTab(handle, async () => { const r = (await cmd('WebDriver:ExecuteAsyncScript', { script: `const a=[...arguments],done=a.pop();Promise.resolve().then(()=>(${f})(...a)).then(v=>done({v}),e=>done({e:e.message}))`, args: a, sandbox: null, newSandbox: false })).value; if (r?.e) throw new Error(r.e); return r?.v; }),
        shot: (f) => inTab(handle, async () => fs.writeFileSync(f, Buffer.from((await cmd('WebDriver:TakeScreenshot', { full: false })).value, 'base64'))),
      };
    },
  };
}
