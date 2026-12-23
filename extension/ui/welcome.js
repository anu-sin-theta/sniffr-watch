import { api, $, settings, setMode, SITES } from './common.js';
$('access').hidden = await api.permissions.contains(SITES);
$('grant').onclick = async () => { $('access').hidden = await api.permissions.request(SITES); };
const s = await settings();
if (s.asked) document.querySelector(`[value=${s.live ? 'live' : 'copy'}]`).checked = true;
$('save').onclick = async () => {
  const live = document.querySelector('[name=mode]:checked').value === 'live';
  const ok = await setMode(live);
  $('done').textContent = ok ? 'Saved. You can close this tab.' : 'Not allowed, so the list stays on your device.';
};
