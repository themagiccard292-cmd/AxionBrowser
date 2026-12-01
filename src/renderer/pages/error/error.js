(async () => {
  await AXPage.boot(); const { esc, el } = AXPage; const $ = s => document.querySelector(s);
  const p = new URLSearchParams(location.search); const code = p.get('code') || ''; const desc = p.get('desc') || ''; const url = p.get('url') || '';
  const n = +code; const cert = n <= -200 && n >= -219;
  const MAP = {
    '-105': ['We can’t find that site', 'The address may be misspelled, or the site may be down.', ['Check the address for typos', 'Check your internet connection', 'Try again in a few minutes']],
    '-106': ['You’re offline', 'AX Browser can’t reach the internet.', ['Check your Wi-Fi or network cable', 'Restart your router if other devices are offline too']],
    '-102': ['The site refused to connect', 'Nothing is listening at that address.', ['If it’s a local server, make sure it’s running', 'Check the port number']],
    '-118': ['The site took too long to respond', 'The server didn’t answer in time.', ['Try again', 'Check whether the site is down for everyone']],
    '-107': ['Secure connection failed', 'This site doesn’t support a secure connection the way AX Browser expected.', ['The site may only support plain HTTP']],
    '-109': ['We can’t reach that address', 'The address can’t be reached from here.', []],
    '-324': ['The site sent no data', 'The connection closed without a response.', ['Try again']]
  };
  let [h, d, tips] = MAP[code] || (cert ? ['Your connection isn’t private', 'The site’s security certificate can’t be trusted. Attackers might be trying to steal your information.', ['Don’t continue if you’re on public Wi-Fi', 'Check your computer’s date and time']] : code === 'crashed' ? ['This tab crashed', desc || 'The page ran out of memory.', ['Reload the tab to try again']] : ['This page can’t be shown', 'Something went wrong while loading it.', []]);
  $('#c').textContent = code === 'crashed' ? '☹' : code; $('#h').textContent = h; $('#d').textContent = d; $('#u').textContent = url + (desc && code !== 'crashed' ? '  ·  ' + desc : '');
  $('#tips').innerHTML = tips.map(t => '<li>' + esc(t) + '</li>').join(''); document.title = h;
  const a = $('#a'); const btn = (l, fn, cls) => { const b = el('button', 'btn ' + (cls || ''), l); b.onclick = fn; a.appendChild(b); };
  if (url) btn('Try again', () => ax.invoke('nav:open', url), 'primary');
  if ((n === -107 || n === -102) && url.startsWith('https://')) btn('Open over HTTP (not secure)', () => ax.invoke('error:proceed', url.replace(/^https:/, 'http:')));
  if (cert && url) btn('Continue anyway (unsafe)', () => ax.invoke('error:proceed', url), 'danger');
  if (n === -105 && url) { let h2 = ''; try { h2 = new URL(url).hostname.replace(/^www\./, ''); } catch { /* ignore */ } if (h2) btn('Search for “' + h2 + '”', () => ax.invoke('nav:go', h2.replace(/\./g, ' '))); }
  btn('Go back', () => history.back(), 'ghost');
})();
