(async () => {
  await AXPage.boot(); const { esc } = AXPage; const $ = s => document.querySelector(s); const i = await ax.invoke('app:info');
  $('#ver').textContent = 'Version ' + i.version;
  $('#stats').innerHTML = [['Chromium', i.chrome], ['Electron', i.electron], ['Node.js', i.node], ['Platform', i.platform + ' ' + i.arch], ['Data folder', i.userData]].map(([k, v]) => `<div class="stat"><b>${k}</b>${esc(v)}</div>`).join('');
  const cmds = (await ax.invoke('commands:list')).filter(c => c.keys); $('#keys').innerHTML = cmds.map(c => `<tr><td>${esc(c.label)}</td><td>${esc(c.keys)}</td></tr>`).join('');
  $('#set').onclick = () => ax.invoke('nav:open', 'ax://settings/'); $('#def').onclick = async () => { const ok = await ax.invoke('default-browser:open'); if (!ok) alert('Set AX Browser as your default browser in your system settings.'); };
})();
