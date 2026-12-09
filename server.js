import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.sqlite': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png'
};
export function serve(base = '/', root = new URL('./', import.meta.url)) {
  return createServer(async (req, res) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405).end();
        return;
      }
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith(base)) {
        res.writeHead(404).end();
        return;
      }
      const path = decodeURIComponent(url.pathname.slice(base.length)) || 'index.html';
      if (
        !/^(?:index\.html|(?:css|js|assets)\/[\w./-]+|data\/quiz\.sqlite)$/.test(path) ||
        path.split('/').some((part) => !part || part.startsWith('.'))
      ) {
        res.writeHead(404).end();
        return;
      }
      const bytes = await readFile(new URL(path, root));
      res.writeHead(200, {
        'Content-Type': types[extname(path)] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const base = process.env.SITE_BASE ?? '/';
  const root = new URL(process.env.SITE_DIST === '1' ? './dist/' : './', import.meta.url);
  serve(base, root).listen(port, '127.0.0.1', () =>
    console.log('Credit Quest   http://127.0.0.1:' + port + base)
  );
}
