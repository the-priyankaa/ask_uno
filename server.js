const http = require('http'), fs = require('fs'), crypto = require('crypto');
const bot = require('./bot');
if (!/^[0-9a-f]{64}$/i.test(process.env.DATA_KEY || '')) throw new Error('Set DATA_KEY (64 hex characters) in .env');
const sessions = new Map();
const json = (res, code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/')
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(__dirname + '/public/index.html'));
  if (req.method !== 'POST' || req.url !== '/api/chat') return res.writeHead(404).end();
  let s;
  try {
    let body = '';
    for await (const c of req) if ((body += c).length > 4000) return json(res, 413, { error: 'Message too long.' });
    const { id, message } = JSON.parse(body);
    if (!id) {
      if (sessions.size >= 5000) return json(res, 503, { error: 'Busy. Please try again soon.' });
      const sid = crypto.randomUUID();
      sessions.set(sid, bot.create());
      return json(res, 200, { id: sid, reply: bot.OPENING, buttons: [] });
    }
    s = sessions.get(id);
    if (!s) return json(res, 410, { error: 'This chat has expired. Please reload the page.' });
    if (s.lock) return json(res, 429, { error: 'Please wait for my reply.' });
    s.lock = true;
    try { json(res, 200, await bot.handle(s, String(message || '').trim().slice(0, 500))); }
    finally { s.lock = false; }
  } catch (e) {
    console.error(e.message);
    json(res, 500, { error: 'Something went wrong. Please send that again, or call +91 7001503909.' });
  }
}).listen(process.env.PORT || 3000);

// Send enquiries for chats left idle for 10 minutes, then forget old sessions
setInterval(() => {
  for (const [id, s] of sessions) {
    const idle = Date.now() - s.seen;
    if (s.step === 'chat' && !s.done && !s.lock && idle > 600000) bot.finish(s).catch(e => console.error(e.message));
    if (idle > 3600000) sessions.delete(id);
  }
}, 60000);
