(async () => {
  await AXPage.boot(); const { esc } = AXPage; const $ = s => document.querySelector(s); const i = await ax.invoke('app:info');
  $('#ver').textContent = 'Version ' + i.version;
  $('#stats').innerHTML = [['Chromium', i.chrome], ['Electron', i.electron], ['Node.js', i.node], ['Platform', i.platform + ' ' + i.arch], ['Data folder', i.userData]].map(([k, v]) => `<div class="stat"><b>${k}</b>${esc(v)}</div>`).join('');
  const cmds = (await ax.invoke('commands:list')).filter(c => c.keys); $('#keys').innerHTML = cmds.map(c => `<tr><td>${esc(c.label)}</td><td>${esc(c.keys)}</td></tr>`).join('');
  const U = { checking: 'Checking for updates…', current: 'You’re on the latest version.', idle: 'AX Browser checks for updates automatically.' };
  function renderUpd(s) {
    const t = $('#u-title'), sub = $('#u-sub'), act = $('#u-act'), bar = $('#u-bar'), chk = $('#u-check'); bar.hidden = s.status !== 'downloading'; act.hidden = true; chk.disabled = ['checking', 'downloading'].includes(s.status);
    const when = s.checkedAt ? ' Last checked ' + AXPage.ago(s.checkedAt) + '.' : '';
    if (s.status === 'available') { t.textContent = `AX Browser ${s.version} is available`; sub.textContent = s.mode === 'native' ? 'Download it and AX will install it when you restart.' : 'This copy can’t update itself — download the new version from GitHub.'; act.hidden = false; act.textContent = s.mode === 'native' ? 'Download update' : 'Get it from GitHub'; act.onclick = () => ax.invoke('update:download'); }
    else if (s.status === 'downloading') { t.textContent = `Downloading AX Browser ${s.version}…`; sub.textContent = s.percent + '%'; bar.firstElementChild.style.width = s.percent + '%'; }
    else if (s.status === 'ready') { t.textContent = `AX Browser ${s.version} is ready to install`; sub.textContent = 'Restart to finish updating. Your tabs will be restored.'; act.hidden = false; act.textContent = 'Restart and update'; act.onclick = () => ax.invoke('update:install'); }
    else if (s.status === 'error') { t.textContent = 'Couldn’t check for updates'; sub.textContent = s.error; }
    else { t.textContent = s.status === 'current' ? 'AX Browser is up to date' : 'Updates'; sub.textContent = (U[s.status] || U.idle) + (s.status === 'current' ? when : '') + (s.mode === 'manual' ? ' (This copy checks GitHub and links to new releases.)' : ''); }
    let n = document.querySelector('.notes'); if (s.notes && ['available', 'ready'].includes(s.status)) { if (!n) { n = document.createElement('div'); n.className = 'notes'; $('.upd-main').appendChild(n); } n.textContent = s.notes; } else n && n.remove();
  }
  $('#u-check').onclick = () => ax.invoke('update:check'); ax.on('update:state', renderUpd); renderUpd(await ax.invoke('update:state'));
  $('#set').onclick = () => ax.invoke('nav:open', 'ax://settings/'); $('#def').onclick = async () => { const ok = await ax.invoke('default-browser:open'); if (!ok) alert('Set AX Browser as your default browser in your system settings.'); };
})();
