/* Boot helper for ax:// pages: applies the user's theme and keeps it live. */
(function (g) {
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const AXPage = {
    esc, el, I: (n, c) => g.AXIcons.icon(n, c), settings: null, handlers: [],
    async boot() {
      const s = this.settings = await g.ax.invoke('settings:get'); g.AXTheme.apply(s);
      g.ax.on('settings:changed', n => { this.settings = n; g.AXTheme.apply(n); this.handlers.forEach(h => h(n)); });
      return s;
    },
    onSettings(fn) { this.handlers.push(fn); },
    ago(ts) {
      const d = Date.now() - ts, m = 60000; if (d < m) return 'just now'; if (d < 60 * m) return Math.floor(d / m) + ' min ago';
      if (d < 24 * 60 * m) return Math.floor(d / (60 * m)) + ' h ago'; return new Date(ts).toLocaleDateString();
    },
    host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } },
    fav(u, favs) { const h = this.host(u); const f = favs && (favs[new URL(u).hostname] || favs[h]); return f ? `<img src="${esc(f)}" alt="">` : g.AXIcons.icon('globe'); },
    bytes(n) { if (!n) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(i ? 1 : 0) + ' ' + u[i]; }
  };
  // CSP forbids inline handlers, so broken favicons are handled here: swap in a letter tile or drop the image.
  document.addEventListener('error', e => {
    const t = e.target; if (!t || t.tagName !== 'IMG') return;
    if (t.dataset.letter) { const s = document.createElement('span'); s.textContent = t.dataset.letter; t.replaceWith(s); } else t.remove();
  }, true);
  g.AXPage = AXPage;
})(window);
