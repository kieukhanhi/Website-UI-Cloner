import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.css', ['app.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']]
]);

export function createServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end();
    }
    const send = (code, type, body) => {
      res.writeHead(code, {'Content-Type': type});
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const route = (req.url || '/').split('?')[0];
    if (route === '/health') return send(200, 'application/json', JSON.stringify({ok:true, step:1}));
    const asset = assets.get(route);
    if (!asset) return send(404, 'text/plain; charset=utf-8', 'Not found');
    try {
      return send(200, asset[1], await readFile(path.join(root, asset[0])));
    } catch {
      return send(500, 'text/plain; charset=utf-8', 'Unable to load dashboard');
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4177);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const server = createServer();
  server.on('error', err => { console.error(err.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log('Website UI Cloner: http://127.0.0.1:' + port));
}
