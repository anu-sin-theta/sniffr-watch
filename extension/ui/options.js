import { api, $, call, settings, setMode, allowData } from './common.js';
import { checkEndpoint } from '../core/ai.js';
import { REPO } from '../config.js';

const pick = (live) => { document.querySelector(`[value=${live ? 'live' : 'copy'}]`).checked = true; };
async function draw() {
  const s = await settings();
  pick(s.live);
  $('chats').checked = s.chats;
  $('url').value = s.ai.url; $('model').value = s.ai.model; $('key').value = s.ai.key;
  $('when').textContent = s.checkedAt ? `Last updated ${new Date(s.checkedAt).toLocaleString()}` : 'No copy saved yet.';
  $('trusted').replaceChildren(...(s.trusted.length ? s.trusted.map((h) => {
    const d = document.createElement('div'), b = document.createElement('button');
    d.className = 'row'; b.className = 'link'; b.textContent = 'Stop trusting';
    b.onclick = async () => { await settings((o) => ({ trusted: o.trusted.filter((x) => x !== h) })); await call('mode'); draw(); };
    d.append(Object.assign(document.createElement('span'), { className: 'host', textContent: h }), b);
    return d;
  }) : [Object.assign(document.createElement('p'), { className: 'dim', textContent: 'None yet. You can add one from a warning.' })]));
}
for (const r of document.querySelectorAll('[name=mode]')) r.onchange = async () => { const want = r.value === 'live'; if (!(await setMode(want))) pick(!want); };
$('chats').onchange = () => settings({ chats: $('chats').checked });
$('sync').onclick = async () => {
  $('sync').disabled = true; $('when').textContent = 'Updating…';
  try { await call('sync'); await draw(); } catch (e) { $('when').textContent = `Couldn’t update: ${e.message}`; }
  $('sync').disabled = false;
};
$('ai').onsubmit = async (e) => {
  e.preventDefault();
  const ai = { on: true, url: $('url').value.trim(), model: $('model').value.trim(), key: $('key').value.trim() };
  try {
    checkEndpoint(ai.url);
    if (!ai.model) throw new Error('Add the model name.');
    if (!(await allowData('websiteContent'))) throw new Error('Not turned on, because sending page text was not allowed.');
    await settings({ ai });
    $('aimsg').textContent = 'On. Look for “Ask my AI” in the Sniffr Watch popup.';
  } catch (x) { $('aimsg').textContent = x.message; }
};
$('off').onclick = async () => { await settings({ ai: { on: false, url: '', model: '', key: '' } }); await draw(); $('aimsg').textContent = 'Off. The key is deleted.'; };
$('ver').textContent = api.runtime.getManifest().version;
$('repo').href = REPO; $('privacy').href = `${REPO}/blob/main/PRIVACY.md`;
draw();
