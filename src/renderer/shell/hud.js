const kind = new URLSearchParams(location.search).get('kind');
document.body.classList.add('k-' + kind);
ax.invoke('settings:get').then(s => AXTheme.apply(s));
ax.on('settings:changed', s => AXTheme.apply(s));
ax.on('hud', t => { document.getElementById('b').textContent = t; });
