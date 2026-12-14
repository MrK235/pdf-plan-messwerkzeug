import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };
createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'plan-messwerkzeug.html';
  if (!['plan-messwerkzeug.html', 'melzer-logo.png', 'PLAN.md', 'PLAN-OPTIMIERT.md', 'vendor/pdf.mjs', 'vendor/pdf.worker.mjs'].includes(name)) {
    res.writeHead(404); res.end(); return;
  }
  try {
    const data = await readFile(join(root, name));
    res.writeHead(200, { 'Content-Type': types[extname(name)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end();
  }
}).listen(8765, '127.0.0.1', () => console.log('http://127.0.0.1:8765/'));
