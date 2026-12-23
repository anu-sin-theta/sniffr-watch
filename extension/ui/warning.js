import { api, $, call, fill } from './common.js';
const d = JSON.parse(decodeURIComponent(location.hash.slice(1)));
if (d.listed) $('head').textContent = 'Stop. This is a reported scam site.';
$('host').textContent = d.host;
fill($('why'), d.reasons);
$('leave').onclick = async () => { const t = await api.tabs.getCurrent(); await api.tabs.create({}); await api.tabs.remove(t.id); };
$('open').onclick = async () => {
  if (!/^https?:\/\//.test(d.url)) return;
  await call('pass', { host: d.host });
  location.replace(d.url);
};
