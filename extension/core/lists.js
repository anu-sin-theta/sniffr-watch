// Asks the public scam list about a site. Two ways:
//   live     - fetch only the small file this site's fingerprint falls in (needs the user's yes)
//   download - keep a copy of the whole list here, refreshed weekly, plus new entries every 6 hours
import { FEED } from '../config.js';
import { fingerprint, shardOf, has, parents, SIZE } from './hash.js';
import { settings } from './store.js';

const RECENT_ROW = SIZE + 2, WEEK = 7 * 864e5;

const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('sniffr-watch', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const file = async (name, value) => {
  const d = await db();
  try {
    return await new Promise((ok, no) => {
      const tx = d.transaction('files', value ? 'readwrite' : 'readonly'), s = tx.objectStore('files');
      const q = value ? s.put(value, name) : s.get(name);
      tx.oncomplete = () => ok(q.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { d.close(); }
};

const fetchBytes = async (path, ms) => {
  const r = await fetch(FEED + path, { signal: AbortSignal.timeout(ms), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`The list answered ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};

let copy; // { all, recent, at } loaded once per wake-up
const stored = () => (copy ??= Promise.all([file('all'), file('recent')]).then(([all, recent]) => ({ all, recent })).catch(() => ({})));

let running;
export const sync = (force) => (running ??= doSync(force).finally(() => { running = null; }));
async function doSync(force) {
  const { live, listAt = 0 } = await settings();
  if (live && !force) return;
  const { all } = await stored();
  if (!all || Date.now() - listAt > WEEK || force) {
    const next = await fetchBytes('all.bin', 60000);
    if (next.length < 1000 * SIZE || next.length % SIZE) throw new Error('The list looks broken');
    await file('all', next);
    await settings({ listAt: Date.now() });
  }
  const recent = await fetchBytes('recent.bin', 30000);
  if (recent.length % RECENT_ROW) throw new Error('The list looks broken');
  await file('recent', recent);
  await settings({ checkedAt: Date.now() });
  copy = null;
}

const shards = new Map(); // shard -> { at, bytes }
async function shard(id) {
  const hit = shards.get(id);
  if (hit && Date.now() - hit.at < 6e5) return hit.bytes;
  const bytes = await fetchBytes(`s/${id}.bin`, 4000);
  if (shards.size > 200) shards.delete(shards.keys().next().value);
  shards.set(id, { at: Date.now(), bytes });
  return bytes;
}

// Returns { listed, checked }. "checked" is false when no list could be reached, so nobody is told a site is clear by mistake.
export async function onList(host, psl) {
  const { live } = await settings(), prints = await Promise.all(parents(host, psl).map(fingerprint));
  if (live) {
    try {
      const found = await Promise.all(prints.map(async (fp) => has(await shard(shardOf(fp)), fp)));
      return { listed: found.includes(true), checked: true };
    } catch { /* offline or GitHub is down: use the saved copy if there is one */ }
  }
  const { all, recent } = await stored();
  const listed = prints.some((fp) => (all && has(all, fp)) || (recent && has(recent, fp, RECENT_ROW)));
  return { listed, checked: !!all };
}
