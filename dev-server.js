const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const chat = require('./api/chat');

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/privacy.js': ['privacy.js', 'text/javascript; charset=utf-8'],
  '/chat.js': ['chat.js', 'text/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
};

http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/api/chat') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body, 'utf8') > 100000) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ error: '대화 내용이 너무 길어요.' }));
      }
    }
    if (body) {
      try {
        req.body = JSON.parse(body);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ error: '요청을 읽지 못했어요.' }));
      }
    }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (value) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); };
    return chat(req, res);
  }
  const file = files[pathname];
  if (!file || req.method !== 'GET') {
    res.writeHead(404);
    return res.end('Not found');
  }
  try {
    const content = await fs.readFile(path.join(__dirname, file[0]));
    res.writeHead(200, { 'Content-Type': file[1] });
    res.end(content);
  } catch {
    res.writeHead(500);
    res.end('Unable to load file');
  }
}).listen(3000, '127.0.0.1', () => console.log('Open http://localhost:3000'));
