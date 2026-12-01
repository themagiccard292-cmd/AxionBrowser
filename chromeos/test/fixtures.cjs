// Test fixtures for the end-to-end run: a streaming chat model (:8787), a test website (:8788) and a scripted agent model (:8789).
// Started by run-e2e.cjs. Not shipped in the extension zip.
{
// Minimal OpenAI-compatible streaming server for testing
const http = require('http');
http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c);
  req.on('end', () => {
    console.log(req.method, req.url, 'auth=' + (req.headers.authorization || ''), 'hasPageCtx=' + body.includes('Page content'), 'len=' + body.length);
    if (req.url.endsWith('/models')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ data: [{ id: 'mock-small' }, { id: 'mock-large' }] })); }
    if (req.url.endsWith('/chat/completions')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const parts = ['## Summary\n\nThis is a **mock** reply with `code`.\n\n', '- point one\n- point two\n\n', '```js\nconsole.log("hi")\n```\n', 'Done.'];
      let i = 0; const t = setInterval(() => { if (i < parts.length) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] }) + '\n\n'); else { res.write('data: [DONE]\n\n'); res.end(); clearInterval(t); } }, 150);
      return;
    }
    res.statusCode = 404; res.end('nope');
  });
}).listen(8787, () => console.log('mock up'));

}
{
const http = require('http');
const para = 'The quick brown fox jumps over the lazy dog while the committee reviews the long term plan for the regional transport network, considering costs, timelines and the effect on nearby communities. ';
http.createServer((req, res) => {
  if (req.url === '/file.bin') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="report.bin"', 'content-length': 200000 }); return res.end(Buffer.alloc(200000, 1)); }
  if (req.url === '/agent') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(`<!doctype html><title>Shopping list</title><body style="font:16px system-ui;margin:24px"><h1>Shopping list</h1>
   <label>Name <input id=n name=n type=text></label> <button onclick="add()">Add item</button> <select id=s><option>Small</option><option>Large</option></select>
   <ul id=list></ul><label>Password <input type=password id=p></label><br><br><button onclick="document.getElementById('list').innerHTML=''">Delete all</button>
   <a href="/two" target="_blank">Open help</a><p style="height:2200px;color:#888">(scroll down)</p><button id=bottom onclick="document.title='Reached bottom'">Bottom button</button>
   <script>function add(){const li=document.createElement('li');li.textContent=document.getElementById('n').value+' ('+document.getElementById('s').value+')';document.getElementById('list').appendChild(li)}</script>`); }
  if (req.url === '/two') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<title>Page Two</title><body style="font:16px sans-serif"><h1>Second page</h1><a href="/">home</a>'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Transport Plan — Test Site</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%23e0507a'/%3E%3C/svg%3E">
  <body style="font:16px/1.6 system-ui;margin:0"><nav><a href="/two">Menu</a> | <a href="/file.bin">Download</a> | <a href="http://127.0.0.1:8788/two" target="_blank">New tab link</a></nav>
  <article style="max-width:640px;margin:30px auto"><h1>Regional transport plan</h1>${(para.repeat(3) + '<br><br>').repeat(4).split('<br><br>').map(p => '<p>' + p + '</p>').join('')}<img src="https://doubleclick.net/pixel.gif" width=1 height=1><script src="https://www.google-analytics.com/ga.js"></script></article></body>`);
}).listen(8788, () => console.log('site up'));

}
{
// Scripted "model" for the agent: speaks the OpenAI chat+tools protocol and decides from the observation text.
const http = require('http');
const textOf = m => typeof m.content === 'string' ? m.content : (m.content || []).map(p => p.text || '').join('\n');
const refOf = (obs, re) => { const m = new RegExp('\\[(\\d+)\\] ' + re).exec(obs); return m ? +m[1] : null; };
let log = [];
http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c);
  req.on('end', () => {
    const j = JSON.parse(body || '{}'); const msgs = j.messages || [];
    if (req.url === '/_log') { res.end(JSON.stringify(log)); log = []; return; }
    const users = msgs.filter(m => m.role === 'user'); const lastObs = textOf(users[users.length - 1] || {});
    const firstUser = textOf(users[0] || {}); const step = msgs.filter(m => m.role === 'assistant').length;
    const hasImage = JSON.stringify(msgs).includes('image_url'); const toolMsgs = msgs.filter(m => m.role === 'tool').map(m => m.content);
    log.push({ step, hasImage, tools: (j.tools || []).length, lastTool: toolMsgs[toolMsgs.length - 1] || null, system: (msgs[0] && msgs[0].content || '').slice(0, 40) });
    const call = (name, args) => ({ choices: [{ message: { content: 'Step ' + step, tool_calls: [{ id: 'call_' + step, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
    let out;
    if (/Delete everything/.test(firstUser)) {
      const plan = [() => call('click', { ref: refOf(lastObs, 'button “Delete all”') }), () => call('done', { summary: 'Tried to delete. Last result: ' + (toolMsgs[toolMsgs.length - 1] || ''), success: true })];
      out = plan[Math.min(step, plan.length - 1)]();
    } else if (/Add Milk/.test(firstUser)) {
      const plan = [
        () => call('type', { ref: refOf(lastObs, 'input\\(text\\) “[^”]*”'), text: 'Milk' }),
        () => call('select_option', { ref: refOf(lastObs, 'select “[^”]*”|select “'), option: 'Large' }),
        () => call('click', { ref: refOf(lastObs, 'button “Add item”') }),
        () => call('type', { ref: refOf(lastObs, 'input\\(password\\) “[^”]*”'), text: 'hunter2' }),
        () => call('scroll', { direction: 'down' }),
        () => call('click', { ref: refOf(lastObs, 'button “Bottom button”') }),
        () => call('click', { ref: refOf(lastObs, 'a “Open help”') }),
        () => call('done', { summary: '**Added** Milk (Large). The password field was off limits. Reached the bottom and opened the help page.', success: true })
      ];
      out = plan[Math.min(step, plan.length - 1)]();
    } else out = { choices: [{ message: { content: 'Nothing to do.' } }] };
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out));
  });
}).listen(8789, () => console.log('mock-agent up'));

}
