import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function collectHtml(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectHtml(full));
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('[错误] dist/ 目录不存在，请先运行 npm run build。');
  process.exit(1);
}

const htmlFiles = collectHtml(DIST_DIR);
const pageCount = htmlFiles.length;
const OFFLINE_DIR_NAME = `离线预览-全站${pageCount}页`;
const OFFLINE_DIR = path.join(ROOT_DIR, OFFLINE_DIR_NAME);
const HOME_OUT = path.join(ROOT_DIR, '离线预览-首页.html');
const NAV_OUT = path.join(ROOT_DIR, '离线预览-全站导航.html');

const cssCache = new Map();
function loadCssText(cssHref) {
  if (cssCache.has(cssHref)) return cssCache.get(cssHref);
  const p = path.join(DIST_DIR, cssHref.replace(/^\//, ''));
  if (!fs.existsSync(p)) return '';
  const txt = fs.readFileSync(p, 'utf8');
  cssCache.set(cssHref, txt);
  return txt;
}

function toOfflineRelative(rawHref, fromDir) {
  if (!rawHref.startsWith('/') || rawHref.startsWith('//')) return rawHref;
  const hashIdx = rawHref.indexOf('#');
  const hashPart = hashIdx !== -1 ? rawHref.slice(hashIdx) : '';
  const beforeHash = hashIdx !== -1 ? rawHref.slice(0, hashIdx) : rawHref;
  const qIdx = beforeHash.indexOf('?');
  const queryPart = qIdx !== -1 ? beforeHash.slice(qIdx) : '';
  const clean = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;

  let targetRel;
  if (clean === '/' || clean === '') targetRel = 'index.html';
  else if (/\.(xml|json|txt|html)$/i.test(clean)) targetRel = clean.replace(/^\//, '');
  else targetRel = `${clean.replace(/^\/|\/$/g, '')}/index.html`;

  const rel = path.posix.relative(fromDir, targetRel) || 'index.html';
  return `${rel}${queryPart}${hashPart}`;
}

for (const entry of fs.readdirSync(ROOT_DIR, { withFileTypes: true })) {
  if (entry.isDirectory() && entry.name.startsWith('离线预览-全站')) {
    fs.rmSync(path.join(ROOT_DIR, entry.name), { recursive: true, force: true });
  }
}
fs.mkdirSync(OFFLINE_DIR, { recursive: true });

for (const entry of fs.readdirSync(DIST_DIR, { withFileTypes: true })) {
  if (entry.isFile() && /\.(xml|json|txt)$/i.test(entry.name)) {
    fs.copyFileSync(path.join(DIST_DIR, entry.name), path.join(OFFLINE_DIR, entry.name));
  }
}

const navItems = [];
for (const srcPath of htmlFiles) {
  const relPosix = path.relative(DIST_DIR, srcPath).replace(/\\/g, '/');
  const fromDir = path.posix.dirname(relPosix) === '.' ? '' : path.posix.dirname(relPosix);

  let html = fs.readFileSync(srcPath, 'utf8');
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="(\/_astro\/[^"]+\.css)"\s*\/?>/gi,
    (match, cssHref) => {
      const css = loadCssText(cssHref);
      return css ? `<style>\n${css}\n</style>` : match;
    },
  );

  html = html.replace(/<a\b([^>]*?)\bhref="(\/[^"]*)"([^>]*)>/gi, (_m, pre, hrefVal, post) => {
    return `<a${pre}href="${toOfflineRelative(hrefVal, fromDir)}"${post}>`;
  });

  html = html.replace(/<form\b([^>]*?)\baction="\/search\/"([^>]*)>/gi, (_m, pre, post) => {
    return `<form${pre}action="${toOfflineRelative('/search/', fromDir)}"${post}>`;
  });

  if (relPosix === 'search/index.html') {
    html = html.replace("fetch('/search-index.json')", "fetch('../search-index.json')");
  }

  const outPath = path.join(OFFLINE_DIR, relPosix);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');

  if (relPosix === 'index.html') {
    const rootHome = html.replace(/href="((?!https?:\/\/|#|mailto:)[^"]+)"/g, (_m, relHref) => {
      if (relHref === 'index.html') return 'href="离线预览-首页.html"';
      return `href="${OFFLINE_DIR_NAME}/${relHref}"`;
    });
    fs.writeFileSync(HOME_OUT, rootHome, 'utf8');
  }

  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? titleMatch[1].trim() : relPosix;
  const route = relPosix === 'index.html' ? '/' : `/${relPosix.replace(/index\.html$/, '')}`;
  navItems.push({ route, relPosix, title });
}

navItems.sort((a, b) => a.route.localeCompare(b.route));

const groups = [
  {
    label: '首页与核心矩阵栏目',
    test: (r) => !/^\/(reviews|compare|recommend|clients|guides|issues)\/.+/.test(r),
  },
  { label: '服务商评测档案（20 家）', test: (r) => r.startsWith('/reviews/') },
  { label: '1v1 横向对比（24 组）', test: (r) => r.startsWith('/compare/') && r !== '/compare/' },
  { label: '场景选型专题（8 大专题）', test: (r) => r.startsWith('/recommend/') && r !== '/recommend/' },
  { label: '客户端适配指南（6 篇）', test: (r) => r.startsWith('/clients/') && r !== '/clients/' },
  { label: '技术指南与教程（7 篇）', test: (r) => r.startsWith('/guides/') && r !== '/guides/' },
  { label: '深度故障排障（5 篇）', test: (r) => r.startsWith('/issues/') && r !== '/issues/' },
];

function renderCatalogPage(prefixPath, homeHref) {
  const sections = groups
    .map((g) => {
      const list = navItems.filter((x) => g.test(x.route));
      const cards = list
        .map(
          (x) =>
            `<a href="${prefixPath}${x.relPosix}" style="display:block;padding:12px 14px;border:1px solid #cfd8e6;border-radius:12px;background:#ffffff;text-decoration:none;color:#0d1b2a;">
              <div style="font-family:monospace;font-size:12px;color:#0e4d64;font-weight:700;">${x.route}</div>
              <div style="margin-top:4px;font-size:13px;font-weight:600;line-height:1.45;color:#0d1b2a;">${x.title}</div>
            </a>`,
        )
        .join('\n');
      return `<section style="margin-top:24px;">
        <h2 style="font-size:16px;font-weight:800;color:#0d1b2a;border-bottom:2px solid #0e4d64;padding-bottom:6px;">${g.label}（${list.length} 页）</h2>
        <div style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px;">${cards}</div>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>2027梯子指南针 全站 ${navItems.length} 页离线导航目录</title>
</head>
<body style="margin:0;background:#f3f5f9;color:#0d1b2a;font-family:'PingFang SC','Microsoft YaHei',sans-serif;">
  <header style="border-top:3px solid #0e4d64;background:#0e4d64;color:#ffffff;padding:22px 24px;">
    <div style="max-width:1360px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
      <div>
        <div style="font-size:12px;color:#cde7f0;font-weight:700;">2027梯子指南针 · 全站离线预览索引</div>
        <h1 style="margin:6px 0 0;font-size:22px;font-weight:800;">全站 ${navItems.length} 个静态页面直达目录</h1>
      </div>
      <a href="${homeHref}" style="background:#d94e34;color:#ffffff;padding:9px 16px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:700;white-space:nowrap;">打开首页总览 →</a>
    </div>
  </header>
  <main style="max-width:1360px;margin:0 auto;padding:20px 24px 48px;">
    ${sections}
  </main>
</body>
</html>`;
}

const innerCatalog = path.join(OFFLINE_DIR, `全站${pageCount}页目录.html`);
fs.writeFileSync(innerCatalog, renderCatalogPage('./', './index.html'), 'utf8');
fs.writeFileSync(NAV_OUT, renderCatalogPage(`./${OFFLINE_DIR_NAME}/`, `./${OFFLINE_DIR_NAME}/index.html`), 'utf8');

console.log(`[PASS] 离线镜像包 (${pageCount} 页): ${OFFLINE_DIR}`);
console.log(`[PASS] 离线单文件首页: ${HOME_OUT}`);
console.log(`[PASS] 离线全站导航目录: ${NAV_OUT}`);
