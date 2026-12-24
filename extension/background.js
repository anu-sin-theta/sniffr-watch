import { api, settings } from './core/store.js';
import { makePsl, cleanHost, isLocal } from './core/psl.js';
import { makeLinkCheck } from './core/link.js';
import { makePageCheck } from './core/page.js';
import { onList, sync } from './core/lists.js';
import { ageInDays } from './core/age.js';
import { pretty } from './core/names.js';
import { askAi } from './core/ai.js';
import { toUrl, findLinks, SHORT } from './core/links.js';

const self = (p) => api.runtime.getURL(p);
const load = async (f, as = 'json') => (await fetch(self(`data/${f}`)))[as]();

// Web pages' scripts must never see the settings, because the AI key is in there. (Chrome only; Firefox has no such switch.)
api.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

let engine;
const ready = () => (engine ??= (async () => {
  const [psl, lm, lb, pm, pb, own] = await Promise.all([load('psl.json'), load('link.json'), load('link.bin', 'arrayBuffer'), load('page.json'), load('page.bin', 'arrayBuffer'), load('brands.json')]);
  const p = makePsl(psl);
  return { psl: p, link: makeLinkCheck(lm, new Int8Array(lb), p), page: makePageCheck(pm, new Int8Array(pb), own, p) };
})().catch((e) => { engine = null; throw e; }));

// ---- one site -------------------------------------------------------------
const recent = new Map();
async function checkHost(raw) {
  const host = cleanHost(raw), hit = recent.get(host);
  const { trusted } = await settings();
  if (isLocal(host)) return { host, level: 'local', reasons: [] };
  if (trusted.includes(host) || (await passes()).includes(host)) return { host, level: 'trusted', reasons: [] };
  if (hit && Date.now() - hit.at < 6e5) return hit.v;
  const { psl, link } = await ready(), l = link(host);
  if (l.level === 'known') return { host, level: 'known', reasons: [] };
  const { listed, checked } = await onList(host, psl);
  const v = { host, fake: l.fake, level: listed ? 'danger' : l.level, listed, checked, reasons: listed ? ['It is on a public list of reported scam sites.', ...l.reasons] : l.reasons };
  if (checked) { if (recent.size > 500) recent.clear(); recent.set(host, { at: Date.now(), v }); }
  return v;
}

// "Open it anyway" lasts until the browser closes.
const passes = async () => (await api.storage.session.get({ passes: [] })).passes;

// ---- tabs -----------------------------------------------------------------
const LOOK = { danger: ['!', '#c21f3a'], caution: ['?', '#6d28d9'] };
async function show(tabId, v) {
  await api.storage.session.set({ [`tab${tabId}`]: v });
  const [text, color] = LOOK[v.level] || ['', '#000'];
  await Promise.all([api.action.setBadgeText({ tabId, text }), api.action.setBadgeBackgroundColor({ tabId, color })]).catch(() => {});
}
const seen = async (tabId) => (await api.storage.session.get(`tab${tabId}`))[`tab${tabId}`];

const latest = new Map();
async function visit(tabId, url) {
  const u = toHttp(url);
  latest.set(tabId, url);
  if (!u) return;
  const v = await checkHost(u.hostname).catch((e) => {
    quiet(Promise.all([api.action.setBadgeText({ tabId, text: 'off' }), api.action.setBadgeBackgroundColor({ tabId, color: '#6b6b76' })])); // never fail silently
    throw e;
  });
  if (latest.get(tabId) !== url) return; // they already moved on
  await show(tabId, { ...v, url });
  if (v.level === 'danger') await block(tabId, url, v);
}
const toHttp = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };

const justBlocked = new Map(); // the page and the navigation can both report the same visit
async function block(tabId, url, v) {
  if (Date.now() - (justBlocked.get(tabId + url) || 0) < 3000) return;
  justBlocked.clear();
  justBlocked.set(tabId + url, Date.now());
  await settings((s) => ({ blocked: s.blocked + 1 }));
  await api.tabs.update(tabId, { url: self(`ui/warning.html#${encodeURIComponent(JSON.stringify({ url, host: v.host, reasons: v.reasons, listed: v.listed }))}`) });
}
const quiet = (p) => p.catch((e) => console.warn('sniffr:', e.message));
const nav = (d) => { if (d.frameId === 0 && d.documentLifecycle !== 'prerender') quiet(visit(d.tabId, d.url)); };
api.webNavigation.onBeforeNavigate.addListener(nav);
api.webNavigation.onCommitted.addListener((d) => { if (latest.get(d.tabId) !== d.url) nav(d); }); // catches redirects
api.tabs.onRemoved.addListener((id) => { latest.delete(id); quiet(api.storage.session.remove([`tab${id}`, `page${id}`])); });

// ---- what the page looks like --------------------------------------------
async function checkPage(page, tabId) {
  const u = toHttp(page.url);
  if (!u) return null;
  const v = await checkHost(u.hostname);
  if (v.level === 'danger') { await show(tabId, { ...v, url: page.url }); await block(tabId, page.url, v); return null; }
  if (!['ok', 'caution'].includes(v.level)) return null;
  await api.storage.session.set({ [`page${tabId}`]: { host: v.host, url: page.url, title: page.title, text: page.text.slice(0, 1500), inputs: page.inputs.slice(0, 30) } });

  const { psl, page: score } = await ready(), p = score(page), reasons = [...v.reasons];
  if (p.brand) reasons.push(`The page calls itself ${pretty(p.brand)}, but this isn’t one of the official ${pretty(p.brand)} sites we know.`);
  if (p.level !== 'none') reasons.push('The page is built and worded like known scam pages.');
  // Only look up the age when something already seems off, and only if they said yes to live checks.
  const odd = v.level === 'caution' || p.level !== 'none' || (p.brand && p.asks) || (v.fake && p.login);
  let young = false;
  if (odd && (await settings()).live && !psl.isShared(v.host)) {
    const days = await ageInDays(psl.icannReg(v.host) || v.host);
    if (days !== null && days < 90) { young = true; reasons.push(days < 2 ? 'The site was registered in the last two days.' : `The site is only ${days} days old.`); }
  }
  // The page model alone gets real sites wrong too often, so it needs a second sign before we interrupt.
  const signs = (v.level === 'caution') + (p.level !== 'none') + !!(p.brand && p.asks) + young + !!(v.fake && p.login); // QR code scams have no password box, so a login page is enough here
  const level = signs >= 2 ? 'caution' : v.level;
  const note = signs === 1 && v.level === 'ok';
  await show(tabId, { ...v, level, note, reasons, url: page.url });
  return signs >= 2 ? { level, host: v.host, reasons, asks: p.asks } : null;
}

async function checkText(text) {
  return Promise.all(findLinks(text).map(async (u) => {
    const v = await checkHost(u.hostname);
    const reasons = [...v.reasons];
    if (u.username) reasons.push('The link has a name before the @ sign to hide the real site.');
    if (SHORT.has(v.host)) reasons.push('This is a short link that hides where it goes. We check the real site if you open it.');
    const level = u.username && ['ok', 'known'].includes(v.level) ? 'caution' : v.level;
    return { ...v, level, reasons, short: SHORT.has(v.host) };
  }));
}

// ---- messages -------------------------------------------------------------
const fromPage = {
  // Asked before anything on the page is read. On sites we know, like Gmail or WhatsApp, the page is never read at all.
  wants: async (m, tab) => {
    const v = await checkHost(new URL(tab.url).hostname);
    if (v.level === 'danger') { await show(tab.id, { ...v, url: tab.url }); await block(tab.id, tab.url, v); }
    else if (!['ok', 'caution'].includes(v.level)) await show(tab.id, { ...v, url: tab.url });
    return ['ok', 'caution'].includes(v.level);
  },
  page: (m, tab) => checkPage(m.page, tab.id),
  // Links inside chats and mail: only the bad ones come back.
  links: async (m) => {
    if (!(await settings()).chats) return {};
    const out = {};
    await Promise.all([...new Set(m.urls)].slice(0, 100).map(async (raw) => {
      const u = toUrl(raw), v = u && (await checkHost(u.hostname));
      if (v && LOOK[v.level]) out[raw] = v.level;
    }));
    return out;
  },
  trust: (m, tab) => trust(cleanHost(new URL(tab.url).hostname)),
  help: () => api.tabs.create({ url: self('ui/help.html') }).then(() => true),
};
const trust = async (host) => { await settings((s) => ({ trusted: [...new Set([...s.trusted, host])] })); recent.delete(host); return true; };

const fromUs = {
  status: async (m) => {
    const u = toHttp(m.url), old = await seen(m.tabId);
    if (!u) return null;
    const v = old?.url === m.url ? old : await checkHost(u.hostname);
    return { ...v, canAsk: (await settings()).ai.on };
  },
  text: (m) => checkText(m.text),
  trust: async (m) => { await trust(m.host); if (m.tabId) await show(m.tabId, { host: m.host, level: 'trusted', reasons: [], url: m.url }); return true; },
  pass: async (m) => { await api.storage.session.set({ passes: [...new Set([...(await passes()), m.host])] }); return true; },
  ask: async (m) => {
    const { ai } = await settings(), page = (await api.storage.session.get(`page${m.tabId}`))[`page${m.tabId}`];
    if (!ai.on) throw new Error('Set up your AI in settings first.');
    if (!page || cleanHost(new URL(m.url).hostname) !== page.host) throw new Error('Reload the page, then ask again.');
    return askAi(ai, page);
  },
  sync: async () => { recent.clear(); await sync(true); return true; },
  mode: async () => { recent.clear(); quiet(sync()); return true; },
};
api.runtime.onMessage.addListener((m, sender, reply) => {
  const ours = sender.url?.startsWith(self('')), job = ours ? fromUs[m.do] : sender.tab && fromPage[m.do];
  if (sender.id !== api.runtime.id || !job) return false;
  Promise.resolve(job(m, sender.tab)).then((value) => reply({ value }), (e) => reply({ error: e.message }));
  return true;
});

// ---- setup ----------------------------------------------------------------
const schedule = () => api.alarms.create('sync', { periodInMinutes: 360, delayInMinutes: 360 }); // the list is rebuilt every 6 hours
api.alarms.onAlarm.addListener((a) => { if (a.name === 'sync') quiet(sync()); });
api.runtime.onStartup.addListener(() => { schedule(); quiet(sync()); });
api.runtime.onInstalled.addListener(async ({ reason }) => {
  schedule();
  api.contextMenus?.create({ id: 'check', title: 'Check this link with Sniffr Watch', contexts: ['link'] }, () => void api.runtime.lastError);
  if (reason === 'install') await api.tabs.create({ url: self('ui/welcome.html') });
  quiet(sync());
  for (const t of await api.tabs.query({})) if (t.url) quiet(visit(t.id, t.url)); // sites that were already open
});
api.contextMenus?.onClicked.addListener((i) => { if (i.menuItemId === 'check') api.tabs.create({ url: self(`ui/check.html#${encodeURIComponent(i.linkUrl)}`) }); });
