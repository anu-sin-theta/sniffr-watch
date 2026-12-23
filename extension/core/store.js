export const api = globalThis.browser ?? globalThis.chrome;

const DEFAULTS = { live: false, asked: false, chats: true, trusted: [], blocked: 0, ai: { on: false, url: '', model: '', key: '' } };
let queue = Promise.resolve();
// settings() reads. settings({..}) or settings(old => ({..})) changes. Changes run one at a time so none get lost.
export function settings(change) {
  const read = () => api.storage.local.get(DEFAULTS).then((s) => ({ ...DEFAULTS, ...s }));
  if (!change) return api.storage.local.get(null).then((s) => ({ ...DEFAULTS, ...s }));
  const run = queue.then(async () => {
    const c = typeof change === 'function' ? change(await read()) : change;
    await api.storage.local.set(c);
    return read();
  });
  queue = run.catch(() => {});
  return run;
}
