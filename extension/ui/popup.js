import { api, $, call, fill, results, settings, WORDS } from './common.js';
import { REPO } from '../config.js';

const [tab] = await api.tabs.query({ active: true, currentWindow: true });
const v = tab?.url && (await call('status', { tabId: tab.id, url: tab.url }).catch(() => null));
if (!v) {
  $('head').textContent = 'Nothing to check here.';
  $('sub').textContent = 'Sniffr Watch checks normal websites.';
} else {
  const [text, tone] = WORDS[v.level];
  $('head').textContent = v.level === 'danger' ? 'Likely a scam site.' : v.level === 'caution' ? 'Something feels off here.' : text;
  $('head').className = tone;
  $('host').textContent = v.host;
  fill($('why'), v.reasons);
  if (v.level === 'ok') $('sub').textContent = v.note ? 'One small thing stood out, which is often harmless:' : v.checked ? 'That doesn’t prove it is safe. Be careful with passwords and codes.' : 'We couldn’t reach the scam list, so this is only a partial check.';
  $('trust').hidden = !['danger', 'caution'].includes(v.level);
  $('ask').hidden = !v.canAsk || !['ok', 'caution'].includes(v.level);
}
$('report').href = `${REPO}/issues/new?template=wrong-result.yml${v ? `&site=${encodeURIComponent(v.host)}` : ''}`;
const { blocked } = await settings();
if (blocked) { $('count').hidden = false; $('count').textContent = `Stopped ${blocked} likely scam ${blocked === 1 ? 'visit' : 'visits'} so far.`; }

$('trust').onclick = async () => { await call('trust', { host: v.host, tabId: tab.id, url: tab.url }); location.reload(); };
$('ask').onclick = async () => {
  $('ask').disabled = true; $('answer').hidden = false; $('answer').textContent = 'Asking…';
  try { const a = await call('ask', { tabId: tab.id, url: tab.url }); $('answer').textContent = `Your AI says: ${a.verdict}. ${a.reason}`; }
  catch (e) { $('answer').textContent = e.message; }
  $('ask').disabled = false;
};
$('form').onsubmit = async (e) => {
  e.preventDefault();
  $('results').textContent = 'Checking…';
  try { results($('results'), await call('text', { text: $('text').value })); } catch (x) { $('results').textContent = x.message; }
};
document.body.dataset.ready = '1';
