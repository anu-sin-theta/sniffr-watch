import { api, settings } from '../core/store.js';
export { api, settings };
export const $ = (id) => document.getElementById(id);
export async function call(what, more) {
  const r = await api.runtime.sendMessage({ do: what, ...more });
  if (r?.error) throw new Error(r.error);
  return r?.value;
}
export const fill = (ul, items) => ul.replaceChildren(...items.map((t) => Object.assign(document.createElement('li'), { textContent: t })));

export const WORDS = {
  danger: ['Likely a scam. Don’t open it.', 'danger'], caution: ['Be careful with this one.', 'caution'],
  known: ['This is a well-known site.', 'good'], trusted: ['You trust this site.', 'good'], local: ['This is on your own network.', ''],
  ok: ['No warning signs found.', ''],
};
export function results(box, list) {
  if (!list.length) { box.textContent = 'No links found in that text.'; return; }
  box.replaceChildren(...list.map((v) => {
    const d = document.createElement('div'), add = (tag, cls, text) => d.append(Object.assign(document.createElement(tag), { className: cls, textContent: text }));
    d.className = 'result';
    add('b', WORDS[v.level][1], v.short && v.level === 'ok' ? 'A short link. We can’t see where it goes yet.' : WORDS[v.level][0]);
    add('span', 'host', v.host);
    const ul = document.createElement('ul'); ul.className = 'why small'; fill(ul, v.reasons); if (v.reasons.length) d.append(ul);
    if (v.level === 'ok') add('span', 'dim small', v.checked ? 'It is not on the scam list. That doesn’t prove it is safe.' : 'We couldn’t reach the scam list, so this is only a partial check.');
    if (v.level === 'known') add('span', 'dim small', 'Scammers can still share pages or forms on big sites, so read before you type.');
    return d;
  }));
}

const isFirefox = !!globalThis.browser?.runtime?.getBrowserInfo;
// Firefox shows its own question before an extension may send this kind of data. Must be called straight from a click.
export const allowData = (kind) => (isFirefox ? browser.permissions.request({ data_collection: [kind] }) : Promise.resolve(true));
export async function setMode(live) {
  if (live && !(await allowData('browsingActivity'))) return false;
  await settings({ live, asked: true });
  await call('mode');
  return true;
}
export const SITES = { origins: ['http://*/*', 'https://*/*'] };
