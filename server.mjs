// A small server for working on the show: `npm start`, then reload the page to see a change.
// It answers this computer only, and serves the site, the songs and Three.js, nothing else in the folder.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const PORT = Number(process.env.PORT) || 8123;
const FOLDERS = [                                      // the first match wins
  ['/vendor/three/addons/', here('node_modules/three/examples/jsm')],
  ['/vendor/three/', here('node_modules/three/build')],
  ['/music/', here('music')],
  ['/', here('site')],
];
const TYPES = {
  '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg',
};

async function find(url) {
  let path = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  if (path === '/') path = '/index.html';
  const [prefix, folder] = FOLDERS.find(([p]) => path.startsWith(p));
  const root = await realpath(folder), file = await realpath(join(root, path.slice(prefix.length)));
  const info = await stat(file);
  if (!file.startsWith(root + sep) || !info.isFile() || !TYPES[extname(file).toLowerCase()]) throw new Error('not served');
  return { file, size: info.size, type: TYPES[extname(file).toLowerCase()] };
}

const server = createServer(async (req, res) => {
  let found;
  try { found = await find(req.url); } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found\n'); return; }
  const { file, size, type } = found, headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  let start = 0, end = size - 1, status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');    // Safari needs ranges to read a song's length
  if (m && (m[1] || m[2])) {
    start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
    if (m[1] && m[2]) end = Math.min(+m[2], end);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || !size) { res.end(); return; }
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try another: PORT=8200 npm start` : e.message);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Twelve Houses: http://localhost:${PORT}`));
