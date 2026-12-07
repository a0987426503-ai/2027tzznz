import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeApexOrigin, resolveSiteOrigin } from '../src/lib/origin-config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function parseCliArgs(argv) {
  const args = {};
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const eqIdx = raw.indexOf('=');
    if (eqIdx !== -1) {
      args[raw.slice(2, eqIdx)] = raw.slice(eqIdx + 1);
    } else {
      args[raw.slice(2)] = 'true';
    }
  }
  return args;
}

function findPublicKey() {
  if (!fs.existsSync(PUBLIC_DIR)) return '';
  const keyFile = fs.readdirSync(PUBLIC_DIR).find((n) => /^[0-9a-f]{32}\.txt$/i.test(n));
  return keyFile ? fs.readFileSync(path.join(PUBLIC_DIR, keyFile), 'utf8').trim() : '';
}

function extractUrlsFromSingleSitemap(targetOrigin) {
  const sourceOrigin = resolveSiteOrigin();
  const cleanTarget = targetOrigin.replace(/\/$/, '');
  const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');

  if (!fs.existsSync(sitemapPath)) {
    throw new Error(`未在 ${DIST_DIR} 找到 sitemap.xml，请先执行 npm run build。`);
  }

  const xml = fs.readFileSync(sitemapPath, 'utf8');
  if (/<sitemapindex\b/i.test(xml)) {
    throw new Error('检测到禁止的 <sitemapindex>，全站仅允许单一扁平 sitemap.xml。');
  }

  const urls = new Set();
  for (const block of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const locMatch = /<loc>(.*?)<\/loc>/i.exec(block[1]);
    if (!locMatch) continue;
    const loc = locMatch[1].trim();
    if (!loc || loc.endsWith('.xml')) continue;
    urls.add(
      loc.startsWith(sourceOrigin) ? `${cleanTarget}${loc.slice(sourceOrigin.length)}` : loc,
    );
  }

  if (urls.size === 0) {
    throw new Error(`从 ${sitemapPath} 未解析出任何可推送页面 URL。`);
  }
  return [...urls];
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const dryRun = cli['dry-run'] === 'true';

  const key = cli.key ?? process.env.INDEXNOW_KEY ?? findPublicKey();
  const cliOrigin =
    normalizeApexOrigin(cli['base-url']) ??
    normalizeApexOrigin(cli.host) ??
    normalizeApexOrigin(cli.domain);
  const envOrigin = normalizeApexOrigin(process.env.INDEXNOW_HOST);
  const targetOrigin = cliOrigin ?? envOrigin ?? resolveSiteOrigin();
  const host = new URL(targetOrigin).host;
  const endpoint =
    cli.endpoint ?? process.env.INDEXNOW_ENDPOINT ?? 'https://api.indexnow.org/indexnow';

  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    console.error('[IndexNow] 缺少合法的密钥（需 8~128 位字母/数字/连字符）。');
    process.exit(1);
  }

  const urlList = extractUrlsFromSingleSitemap(targetOrigin);
  const keyLocation = `${targetOrigin.replace(/\/$/, '')}/${key}.txt`;
  console.log(`[IndexNow] 主域: ${host} | 可索引 URL: ${urlList.length} 条`);

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'DRY_RUN',
          endpoint,
          host,
          keyLocation,
          totalUrls: urlList.length,
          sampleUrls: urlList.slice(0, 5),
        },
        null,
        2,
      ),
    );
    return;
  }

  const BATCH_SIZE = 10_000;
  for (let i = 0; i < urlList.length; i += BATCH_SIZE) {
    const chunk = urlList.slice(i, i + BATCH_SIZE);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation, urlList: chunk }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`[IndexNow] HTTP ${res.status}: ${body}`);
    }
    console.log(`[IndexNow] 批次推送成功 (${chunk.length} 条) -> HTTP ${res.status}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
