// Checks the page once it has loaded, again when you click into a password or code box, and shows a warning if needed.
(() => {
  const api = globalThis.browser ?? chrome;
  let box, last = '', closed = false;

  const send = async (m) => { try { return (await api.runtime.sendMessage(m))?.value; } catch { return null; } };
  const check = async () => {
    if (!(await send({ do: 'wants' }))) return;
    const page = sniffrCollect(document, location.href), key = page.url + page.inputs.length + page.title;
    if (key === last) return;
    last = key;
    const v = await send({ do: 'page', page });
    if (v && !closed) warn(v);
  };

  function warn(v) {
    box?.remove();
    box = document.createElement('div');
    const root = box.attachShadow({ mode: 'closed' });
    const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
    const style = el('style', '', `
      :host{all:initial!important;position:fixed!important;z-index:2147483647!important;top:12px!important;left:50%!important;transform:translateX(-50%)!important;width:min(460px,calc(100vw - 24px))!important;display:block!important}
      .c{font:15px/1.45 system-ui,sans-serif;color:#fff;background:#0d0b14;border:2px solid #a78bfa;border-radius:14px;padding:16px 18px;box-shadow:0 10px 34px #0005}
      b{display:block;font-size:17px;margin-bottom:4px}ul{margin:8px 0 0;padding-left:18px}.r{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
      button{font:600 14px system-ui,sans-serif;border:0;border-radius:9px;padding:9px 14px;cursor:pointer;background:#a78bfa;color:#0d0b14}
      button.q{background:#0000;color:#fff;box-shadow:inset 0 0 0 1.5px #6b5c94}button:focus-visible{outline:3px solid #fff;outline-offset:2px}`);
    const card = el('div', 'c', ''), list = document.createElement('ul'), row = el('div', 'r', '');
    card.setAttribute('role', 'alert');
    for (const r of v.reasons.slice(0, 4)) list.append(el('li', '', r));
    const button = (text, cls, fn) => { const b = el('button', cls, text); b.addEventListener('click', (e) => { if (e.isTrusted) fn(); }); row.append(b); };
    const close = () => { closed = true; box.remove(); };
    button('Leave this site', '', () => { if (history.length > 1) history.back(); else location.replace('about:blank'); });
    button('I already typed something', 'q', () => send({ do: 'help' }));
    button('I trust this site', 'q', async () => { await send({ do: 'trust' }); close(); });
    button('Close', 'q', close);
    card.append(el('b', '', v.asks ? 'Wait. Don’t type anything here yet.' : 'Something feels off about this site.'), el('span', '', `You are on ${v.host}`), list, row);
    root.append(style, card);
    document.documentElement.append(box);
  }

  check();
  document.addEventListener('focusin', (e) => { if (e.target instanceof HTMLInputElement) check(); }, true);
})();
