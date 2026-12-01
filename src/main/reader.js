'use strict';
/** Reader mode: builds a distraction-free overlay (in a shadow root) from the page's main content. */
function readerScript(t) {
  const css = [
    ':host{all:initial}', `.wrap{max-width:700px;margin:0 auto;padding:56px 24px 120px;color:${t.fg};font:19px/1.75 ${t.font}}`,
    `h1{font:700 2.1rem/1.2 ${t.font};margin:0 0 28px}`, `a{color:${t.accent}}`, 'img,video{max-width:100%;height:auto;border-radius:8px}',
    'p,li{margin:0 0 1.1em}', 'h2,h3{line-height:1.3;margin:1.6em 0 .6em}', `blockquote{margin:1.2em 0;padding-left:1em;border-left:3px solid ${t.accent};color:${t.muted}}`,
    `pre,code{font:15px ui-monospace,Consolas,monospace;background:${t.panel};border-radius:6px}`, 'pre{padding:14px;overflow:auto}', 'code{padding:1px 5px}',
    `.x{position:fixed;top:14px;right:18px;font:600 13px system-ui;padding:7px 14px;border-radius:99px;border:1px solid ${t.muted};background:${t.panel};color:${t.fg};cursor:pointer}`
  ].join('');
  const BG = JSON.stringify(t.bg), CSS = JSON.stringify(css);
  return `(() => {
  const ID = 'ax-reader', old = document.getElementById(ID);
  if (old) { old.remove(); document.documentElement.style.overflow = ''; return 'off'; }
  const score = el => { let n = 0; el.querySelectorAll('p').forEach(p => { const l = p.innerText.length; if (l > 60) n += l; }); return n; };
  let root = document.querySelector('article') || document.querySelector('[role=main]') || document.querySelector('main');
  if (!root || score(root) < 300) {
    let best = null, bs = 0;
    document.querySelectorAll('div,section').forEach(el => { const s = score(el) - el.querySelectorAll('a').length * 6; if (s > bs) { bs = s; best = el; } });
    if (best) root = best;
  }
  if (!root || score(root) < 120) return 'none';
  const clone = root.cloneNode(true);
  clone.querySelectorAll('script,style,nav,aside,footer,form,iframe,button,noscript,svg,[aria-hidden=true],[class*=advert],[class*=cookie],[class*=newsletter],[class*=share],[class*=social]').forEach(n => n.remove());
  clone.querySelectorAll('img').forEach(i => { const s = i.getAttribute('data-src'); if (s && !i.getAttribute('src')) i.src = s; i.removeAttribute('srcset'); i.removeAttribute('width'); i.removeAttribute('height'); });
  const h1 = document.querySelector('h1'); const title = (h1 && h1.innerText.trim()) || document.title;
  const host = document.createElement('div'); host.id = ID;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;background:' + ${BG};
  const sh = host.attachShadow({ mode: 'open' });
  const st = document.createElement('style'); st.textContent = ${CSS}; sh.appendChild(st);
  const wrap = document.createElement('div'); wrap.className = 'wrap';
  const x = document.createElement('button'); x.className = 'x'; x.textContent = 'Close reader view';
  const hh = document.createElement('h1'); hh.textContent = title; const body = document.createElement('div'); body.appendChild(clone);
  wrap.append(x, hh, body); sh.appendChild(wrap);
  x.onclick = () => { host.remove(); document.documentElement.style.overflow = ''; };
  document.documentElement.style.overflow = 'hidden'; document.documentElement.appendChild(host);
  return 'on';
})()`;
}
module.exports = { readerScript };
