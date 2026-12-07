import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function resolveFile(reqUrl) {
  const clean = decodeURIComponent((reqUrl ?? '/').split('?')[0].split('#')[0]);
  const safeRel = path.normalize(clean).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.join(DIST_DIR, safeRel);
  if (!candidate.startsWith(DIST_DIR)) return undefined;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  const idx = path.join(candidate, 'index.html');
  if (fs.existsSync(idx) && fs.statSync(idx).isFile()) return idx;
  return undefined;
}

function launchBrowser(url) {
  if (process.platform === 'win32') exec(`cmd /c start "" "${url}"`);
  else if (process.platform === 'darwin') exec(`open "${url}"`);
  else exec(`xdg-open "${url}"`);
}

function listenOnPort(port, shouldOpen) {
  const server = http.createServer((req, res) => {
    const file = resolveFile(req.url);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_MAP[ext] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < 4360) {
      listenOnPort(port + 1, shouldOpen);
      return;
    }
    console.error(`[本地预览启动失败] ${err.message}`);
    process.exit(1);
  });

  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log('====================================================');
    console.log('2027梯子指南针 本地预览服务已启动');
    console.log(`访问地址: ${url}`);
    console.log('保持此窗口运行即可本地完整预览全站 85 个页面与站内检索。');
    console.log('====================================================');
    if (shouldOpen) launchBrowser(url);
  });
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('[错误] 未找到 dist/ 目录，请先运行 npm run build。');
  process.exit(1);
}

const shouldOpen = process.argv.includes('--open');
const portArg = process.argv.find((a) => a.startsWith('--port='));
const startPort = portArg ? Number(portArg.split('=')[1]) || 4321 : 4321;
listenOnPort(startPort, shouldOpen);
