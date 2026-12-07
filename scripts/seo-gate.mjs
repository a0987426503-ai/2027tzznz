import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteOrigin } from '../src/lib/origin-config.ts';
import {
  FIXED_SEVEN_EIGHT_IDS,
  FIXED_TOP_THREE_IDS,
  SHUFFLED_MID_THREE_IDS,
  arrangeVendorsWithSeed,
  buildLeaderboards,
  buildVersusPairs,
  evaluateVendorCatalog,
} from '../src/lib/rating-model.ts';
import {
  extractClientProse,
  extractGuideProse,
  extractIssueProse,
  extractTutorialProse,
  measureProseLength,
  measurePureHanziCount,
} from '../src/lib/prose-utils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const LEGACY_YEAR_STR = '202' + '6';

const PLACEHOLDER_LIST = [
  '此处' + '省略',
  '//' + ' ...',
  'TO' + 'DO',
  '待' + '补充',
  '同' + '上',
  '保持' + '原样',
  '（' + '略' + '）',
  '(' + '略' + ')',
  '从' + '略',
];

const BANNED_LEDGER_WORDS = [
  '全' + '库',
  '名' + '录',
  '清' + '单',
  '账' + '本',
  '服务商' + '规格',
];

const BANNED_VISIBLE_WORDS = [
  'un' + 'known',
  'not_' + 'tested',
  '(' + 'null' + ')',
  '（' + 'null' + '）',
  'per_' + 'month',
  'per_' + 'year',
  'non_' + 'expiring',
  '未' + '公开',
  '未' + '实测',
  '未' + '检测',
  '暂不' + '建议',
  '切' + '勿',
  '扣' + '分',
];

const BANNED_SUBDOMAIN_RE = /https?:\/\/(?:www|blog|go|m|cdn)\.[a-z0-9.-]+/gi;

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8'));
}

function collectFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.astro') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else out.push(full);
  }
  return out;
}

function unescapeAttr(val) {
  return val
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function parseAttrs(tag) {
  const attrs = {};
  const re = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = unescapeAttr(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function htmlFileToRoute(filePath) {
  const rel = path.relative(DIST_DIR, filePath).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel}`;
}

function routeToDistFile(route) {
  const clean = route.split('#')[0].split('?')[0].replace(/^\//, '');
  if (!clean) return path.join(DIST_DIR, 'index.html');
  if (/\.(xml|json|txt|html)$/i.test(clean)) return path.join(DIST_DIR, clean);
  return path.join(DIST_DIR, clean, 'index.html');
}

function checkSiteUrlNoSubdomain(urlStr, contextLabel, siteHost, fail) {
  if (urlStr.startsWith('/')) return 0;
  try {
    const parsed = new URL(urlStr);
    if (/^(?:www|blog|go|m|cdn)\./i.test(parsed.hostname)) {
      fail('SUBDOMAIN', `${contextLabel} 包含禁止的子域名: ${urlStr}`);
      return 1;
    }
    if (parsed.hostname.endsWith(`.${siteHost}`)) {
      fail('SUBDOMAIN', `${contextLabel} 包含本站子域名: ${urlStr}`);
      return 1;
    }
    if (parsed.hostname !== siteHost) {
      fail('DOMAIN_MISMATCH', `${contextLabel} 未使用统一主域 ${siteHost}: ${urlStr}`);
    }
  } catch {
    fail('URL', `${contextLabel} 非法 URL: ${urlStr}`);
  }
  return 0;
}

function main() {
  const errors = [];
  const fail = (tag, msg) => errors.push(`[${tag}] ${msg}`);

  if (!fs.existsSync(DIST_DIR)) {
    console.error('[FATAL] dist/ 不存在，请先运行 astro build。');
    process.exit(1);
  }

  for (const cfgFile of [
    'wrangler.toml',
    '.gitignore',
    'scripts/push_indexnow.js',
    'src/components/AffiliateLink.astro',
    'src/components/ConversionBox.astro',
  ]) {
    if (!fs.existsSync(path.join(ROOT_DIR, cfgFile))) {
      fail('CONFIG', `缺少关键配置或脚本: ${cfgFile}`);
    }
  }

  const site = readJson('src/data/site.json');
  const brands = readJson('src/data/brands.json');
  const plans = readJson('src/data/plans.json');
  const clientsJson = readJson('src/data/clients.json');
  const postsJson = readJson('src/data/posts.json');
  const tutorialsJson = readJson('src/data/tutorials.json');
  const issuesJson = readJson('src/data/issues.json');

  const baseOrigin = resolveSiteOrigin();
  const siteHost = new URL(baseOrigin).host;
  let subdomainHits = 0;
  subdomainHits += checkSiteUrlNoSubdomain(baseOrigin, 'baseOrigin', siteHost, fail);

  if (site.default_year !== 2027) {
    fail('YEAR', `site.default_year 必须为 2027，当前 ${site.default_year}`);
  }
  if (site.data_updated_at !== '2027-01-01') {
    fail('DATE', `site.data_updated_at 必须为 2027-01-01，当前 ${site.data_updated_at}`);
  }

  // Verify no raw external <a href="http..."> exists in src/ outside AffiliateLink.astro
  const srcFiles = collectFiles(path.join(ROOT_DIR, 'src'));
  for (const sf of srcFiles) {
    if (path.basename(sf) === 'AffiliateLink.astro') continue;
    const rawText = fs.readFileSync(sf, 'utf8');
    if (/<a\b[^>]*href\s*=\s*["']https?:\/\//i.test(rawText)) {
      fail('AFFILIATE_SOURCE', `${path.relative(ROOT_DIR, sf)} 存在未通过 AffiliateLink.astro 渲染的外部 <a> 标签`);
    }
  }

  // Ranking: #1~#3 fixed, #4~#6 deterministic shuffle, #7~#8 fixed, #9~#20 deterministic shuffle (including guangnianti)
  const evaluated = evaluateVendorCatalog(brands, plans, site);
  const expectedSeededOrder = arrangeVendorsWithSeed(brands, site.shuffle_seed).map((b) => b.id);
  const actualIds = evaluated.map((m) => m.brand.id);

  if (JSON.stringify(actualIds.slice(0, 3)) !== JSON.stringify([...FIXED_TOP_THREE_IDS])) {
    fail('TOP3', `1～3 名固定顺位校验失败: ${actualIds.slice(0, 3).join(', ')}`);
  }
  const midExpectedSet = new Set(SHUFFLED_MID_THREE_IDS);
  const midActual = actualIds.slice(3, 6);
  if (
    midActual.length !== 3 ||
    new Set(midActual).size !== 3 ||
    midActual.some((id) => !midExpectedSet.has(id))
  ) {
    fail('MID3', `4～6 名候选集校验失败: ${midActual.join(', ')}`);
  }
  if (JSON.stringify(actualIds.slice(6, 8)) !== JSON.stringify([...FIXED_SEVEN_EIGHT_IDS])) {
    fail('RANK7_8', `7～8 名固定顺位校验失败: ${actualIds.slice(6, 8).join(', ')}`);
  }
  if (JSON.stringify(actualIds) !== JSON.stringify(expectedSeededOrder)) {
    fail('SEED_ORDER', '全站排序未能与 shuffle_seed 确定性结果保持一致');
  }
  const guangniantiEval = evaluated.find((m) => m.brand.id === 'guangnianti');
  if (!guangniantiEval || guangniantiEval.display_rank < 9) {
    fail('GUANGNIANTI_RANK', `光年梯必须排在第 9 名及以后，当前 #${guangniantiEval?.display_rank}`);
  }
  if (evaluated[0]?.brand.id !== 'huanqiuti') {
    fail('PIN_TOP1', '第 1 名必须为 huanqiuti');
  }

  const boards = buildLeaderboards(evaluated);
  const seenBoardKeys = new Set();
  const hqtRanks = [];
  for (const board of boards) {
    if (seenBoardKeys.has(board.key)) {
      fail('BOARD_DUP', `榜单维度重复: ${board.key}`);
    }
    seenBoardKeys.add(board.key);

    const seenInBoard = new Set();
    for (const entry of board.entries) {
      if (seenInBoard.has(entry.brand_id)) {
        fail('BOARD_ROW_DUP', `榜单 ${board.title} 存在重复品牌 ${entry.brand_id}`);
      }
      seenInBoard.add(entry.brand_id);
    }

    const hqt = board.entries.find((e) => e.brand_id === 'huanqiuti');
    if (hqt) {
      if (hqt.rank !== 1) fail('PIN_TOP1', `榜单 ${board.title} 未将 huanqiuti 置顶`);
      hqtRanks.push(`${board.title}: #${hqt.rank} (${hqt.value}${hqt.unit})`);
    } else {
      hqtRanks.push(`${board.title}: 不涉及该条件维度`);
    }
  }

  const pairs = buildVersusPairs(evaluated);
  if (pairs.length > 0 && pairs[0].brand_a_id !== 'huanqiuti' && pairs[0].brand_b_id !== 'huanqiuti') {
    fail('PIN_TOP1', '对比页首组未包含 huanqiuti');
  }

  // Verify robots.txt
  const robotsPath = path.join(DIST_DIR, 'robots.txt');
  if (!fs.existsSync(robotsPath)) {
    fail('ROBOTS', '缺少 dist/robots.txt');
  } else {
    const robotsTxt = fs.readFileSync(robotsPath, 'utf8');
    const sitemapLines = robotsTxt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^sitemap:/i.test(l));
    if (sitemapLines.length !== 1 || sitemapLines[0] !== `Sitemap: ${baseOrigin}/sitemap.xml`) {
      fail('ROBOTS', `robots.txt 必须仅包含 Sitemap: ${baseOrigin}/sitemap.xml`);
    }
  }

  // Scan src, scripts, public, root configs, dist for legacy year, placeholders, redirects, subdomains, code words
  const scriptFiles = collectFiles(path.join(ROOT_DIR, 'scripts'));
  const publicFiles = collectFiles(path.join(ROOT_DIR, 'public'));
  const rootFiles = ['astro.config.mjs', 'package.json', 'tsconfig.json', 'wrangler.toml', '.gitignore']
    .map((n) => path.join(ROOT_DIR, n))
    .filter((p) => fs.existsSync(p));
  const distFiles = collectFiles(DIST_DIR);
  const htmlFiles = distFiles.filter((f) => f.endsWith('.html'));
  const xmlFiles = distFiles.filter((f) => f.endsWith('.xml'));

  let legacyYearHits = 0;
  let redirectHits = 0;
  let bannedCodeWordHits = 0;
  let bannedLedgerWordHits = 0;
  let placeholderHits = 0;

  for (const f of [...srcFiles, ...scriptFiles, ...publicFiles, ...rootFiles, ...distFiles]) {
    const rel = path.relative(ROOT_DIR, f);
    const content = fs.readFileSync(f, 'utf8');
    if (path.basename(f) === '_redirects' || rel.includes(`${path.sep}go${path.sep}`)) {
      redirectHits += 1;
      fail('REDIRECT', `发现禁止文件或 /go/ 路由: ${rel}`);
    }
    if (content.includes(LEGACY_YEAR_STR)) {
      legacyYearHits += 1;
      fail('LEGACY_YEAR', `${rel} 包含禁止年份 ${LEGACY_YEAR_STR}`);
    }
    if (f !== __filename) {
      for (const ph of PLACEHOLDER_LIST) {
        if (content.includes(ph)) {
          placeholderHits += 1;
          fail('PLACEHOLDER', `${rel} 包含禁止占位符 "${ph}"`);
        }
      }
    }
  }

  for (const f of distFiles) {
    const relDist = path.relative(DIST_DIR, f);
    const content = fs.readFileSync(f, 'utf8');
    const visibleHtml = f.endsWith('.html')
      ? content.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      : content;

    for (const banned of BANNED_VISIBLE_WORDS) {
      if (visibleHtml.toLowerCase().includes(banned.toLowerCase())) {
        bannedCodeWordHits += 1;
        fail('CODE_WORD', `${relDist} 包含禁止文本 "${banned}"`);
      }
    }
    for (const ledgerWord of BANNED_LEDGER_WORDS) {
      if (visibleHtml.includes(ledgerWord)) {
        bannedLedgerWordHits += 1;
        fail('LEDGER_WORD', `${relDist} 包含禁止生硬台账词 "${ledgerWord}"`);
      }
    }
    if (/\b(?:null|undefined)\b/i.test(visibleHtml)) {
      bannedCodeWordHits += 1;
      fail('CODE_WORD', `${relDist} 可见输出包含 null 或 undefined`);
    }
    if (
      content.includes('href="/go/') ||
      content.includes("href='/go/") ||
      /href=["']https?:\/\/[^"']*\/go\//i.test(content) ||
      /http-equiv=["']refresh["']/i.test(content) ||
      /Response\.redirect\s*\(/i.test(content) ||
      /status:\s*30[12]\b/.test(content)
    ) {
      redirectHits += 1;
      fail('REDIRECT', `${relDist} 存在 /go/ 或 301/302/refresh 跳转`);
    }
    const subMatches = content.match(BANNED_SUBDOMAIN_RE);
    if (subMatches) {
      for (const sm of subMatches) {
        if (/^https?:\/\/www\.(?:w3\.org|sitemaps\.org)$/i.test(sm)) continue;
        subdomainHits += 1;
        fail('SUBDOMAIN', `${relDist} 存在禁止子域名 URL: ${sm}`);
      }
    }
  }

  // Single sitemap.xml validation
  const sitemapFiles = xmlFiles.filter((f) => path.basename(f).toLowerCase().includes('sitemap'));
  if (sitemapFiles.length !== 1 || path.basename(sitemapFiles[0]) !== 'sitemap.xml') {
    fail(
      'SITEMAP',
      `dist/ 仅允许存在唯一 sitemap.xml（实际发现 ${sitemapFiles.length} 个: ${sitemapFiles.map((f) => path.relative(DIST_DIR, f)).join(', ') || '无'}）`,
    );
  }

  const sitemapUrlsList = [];
  const sitemapRoutes = new Set();
  const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');
  if (fs.existsSync(sitemapPath)) {
    const xml = fs.readFileSync(sitemapPath, 'utf8');
    if (/<sitemapindex\b/i.test(xml) || /<sitemap\b/i.test(xml)) {
      fail('SITEMAP', 'dist/sitemap.xml 禁止使用 sitemapindex 或分片子地图');
    }
    if (!/<urlset\b/i.test(xml)) {
      fail('SITEMAP', 'dist/sitemap.xml 必须是扁平 <urlset>');
    }
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => unescapeAttr(m[1].trim()));
    if (locs.length < 20) fail('SITEMAP', `sitemap.xml URL 数量过少 (${locs.length})`);
    for (const loc of locs) {
      subdomainHits += checkSiteUrlNoSubdomain(loc, 'sitemap.xml', siteHost, fail);
      if (loc.endsWith('.xml')) fail('SITEMAP', `sitemap.xml 不得包含 XML 子地图引用: ${loc}`);
      if (sitemapUrlsList.includes(loc)) fail('SITEMAP', `sitemap.xml 存在重复 URL: ${loc}`);
      sitemapUrlsList.push(loc);
      const route = loc.slice(baseOrigin.length) || '/';
      sitemapRoutes.add(route);
      if (!fs.existsSync(routeToDistFile(route))) {
        fail('SITEMAP', `sitemap.xml 指向不存在页面: ${route}`);
      }
    }
  }

  // Feed RSS validation
  const feedPath = path.join(DIST_DIR, 'feed.xml');
  const feedRoutes = new Set();
  if (!fs.existsSync(feedPath)) {
    fail('FEED', '缺少 dist/feed.xml');
  } else {
    const feedXml = fs.readFileSync(feedPath, 'utf8');
    const itemLinks = [...feedXml.matchAll(/<item>[\s\S]*?<link>(.*?)<\/link>[\s\S]*?<\/item>/g)].map(
      (m) => unescapeAttr(m[1].trim()),
    );
    for (const url of itemLinks) {
      subdomainHits += checkSiteUrlNoSubdomain(url, 'feed.xml', siteHost, fail);
      feedRoutes.add(url.slice(baseOrigin.length) || '/');
    }
  }

  // Validate all 18 articles
  const articles = [
    ...clientsJson.map((c) => ({
      slug: c.slug,
      title: c.title,
      route: `/clients/${c.slug}/`,
      chars: measureProseLength(extractClientProse(c)),
      hanzi: measurePureHanziCount(extractClientProse(c)),
      raw: JSON.stringify(c),
    })),
    ...postsJson.map((p) => ({
      slug: p.slug,
      title: p.title,
      route: `/guides/${p.slug}/`,
      chars: measureProseLength(extractGuideProse(p)),
      hanzi: measurePureHanziCount(extractGuideProse(p)),
      raw: JSON.stringify(p),
    })),
    ...tutorialsJson.map((t) => ({
      slug: t.slug,
      title: t.title,
      route: `/guides/${t.slug}/`,
      chars: measureProseLength(extractTutorialProse(t)),
      hanzi: measurePureHanziCount(extractTutorialProse(t)),
      raw: JSON.stringify(t),
    })),
    ...issuesJson.map((i) => ({
      slug: i.slug,
      title: i.title,
      route: `/issues/${i.slug}/`,
      chars: measureProseLength(extractIssueProse(i)),
      hanzi: measurePureHanziCount(extractIssueProse(i)),
      raw: JSON.stringify(i),
    })),
  ];

  let articleBrandHits = 0;
  let articlePriceQuotaHits = 0;
  let articlePromoHits = 0;

  if (articles.length !== 18) fail('ARTICLES', `纯干货文章总数应为 18，当前 ${articles.length}`);
  for (const art of articles) {
    if (art.hanzi < 1000) {
      fail('ARTICLE_HANZI', `${art.route} 纯汉字数不足 1000 (${art.hanzi})`);
    }
    for (const b of brands) {
      if (art.raw.includes(b.name)) {
        articleBrandHits += 1;
        fail('DEBRAND', `${art.route} 违规出现品牌名 ${b.name}`);
      }
      if (b.promo_code && art.raw.includes(b.promo_code)) {
        articlePromoHits += 1;
        fail('DEBRAND', `${art.route} 违规出现优惠码 ${b.promo_code}`);
      }
    }
    if (/\d+\s*(?:元|块|GB|MB|TB)/i.test(art.raw) || art.raw.includes('¥')) {
      articlePriceQuotaHits += 1;
      fail('DEBRAND', `${art.route} 违规出现具体价格或流量档位数字`);
    }
    if (!sitemapRoutes.has(art.route)) fail('SITEMAP', `${art.route} 未进入 sitemap.xml`);
    if (!feedRoutes.has(art.route)) fail('FEED', `${art.route} 未进入 feed.xml`);
  }

  // Per-HTML verification: SEO tags, canonical, og:url, JSON-LD, AffiliateLink, dead links, click depth
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const graph = new Map();
  const seenTitles = new Map();
  const routeTitleH1Map = new Map();
  const indexableRoutes = new Set();
  let portalCount = 0;

  for (const htmlFile of htmlFiles) {
    const route = htmlFileToRoute(htmlFile);
    const html = fs.readFileSync(htmlFile, 'utf8');

    const metaTags = [...html.matchAll(/<meta\s+[^>]*>/gi)].map((m) => parseAttrs(m[0]));
    const robotsTag = metaTags.find((a) => a.name?.toLowerCase() === 'robots');
    const isNoIndex = robotsTag?.content?.toLowerCase().includes('noindex') ?? false;

    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
    const title = titleMatch ? titleMatch[1].trim() : '';
    const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
    const h1Text = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
    routeTitleH1Map.set(route, { title, h1: h1Text });
    if (!title) fail('SEO', `${route} 缺失 <title>`);
    if (!isNoIndex && title) {
      indexableRoutes.add(route);
      if (seenTitles.has(title)) fail('SEO', `重复 <title> "${title}": ${route}`);
      else seenTitles.set(title, route);
    }

    const linkTags = [...html.matchAll(/<link\s+[^>]*>/gi)].map((m) => parseAttrs(m[0]));
    const canon = linkTags.find((a) => a.rel?.toLowerCase() === 'canonical')?.href ?? '';
    if (canon !== `${baseOrigin}${route}`) {
      fail('CANONICAL', `${route} canonical 不匹配: ${canon} != ${baseOrigin}${route}`);
    }
    subdomainHits += checkSiteUrlNoSubdomain(canon, `${route} canonical`, siteHost, fail);

    const ogUrl = metaTags.find((a) => a.property === 'og:url')?.content ?? '';
    if (ogUrl !== `${baseOrigin}${route}`) {
      fail('OG_URL', `${route} og:url 不匹配: ${ogUrl}`);
    }
    subdomainHits += checkSiteUrlNoSubdomain(ogUrl, `${route} og:url`, siteHost, fail);

    if (!html.includes('首页总览') || !html.includes('whitespace-nowrap')) {
      fail('NAV', `${route} 缺少显式“首页总览”入口或 whitespace-nowrap 防断字类`);
    }

    if (!isNoIndex && !sitemapRoutes.has(route)) {
      fail('SITEMAP_COVERAGE', `可索引页 ${route} 未收录进 dist/sitemap.xml`);
    }
    if (isNoIndex && sitemapRoutes.has(route)) {
      fail('SITEMAP_NOINDEX', `noindex 页面 ${route} 不应出现在 dist/sitemap.xml`);
    }

    // Check JSON-LD scripts
    const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    if (ldBlocks.length === 0) fail('JSON_LD', `${route} 缺失 JSON-LD`);
    for (const lb of ldBlocks) {
      try {
        JSON.parse(lb[1].trim());
      } catch (err) {
        fail('JSON_LD', `${route} JSON-LD 解析错误: ${err.message}`);
      }
    }

    const targets = new Set();
    const htmlWithoutScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    for (const am of htmlWithoutScripts.matchAll(/<a\s+([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const attrs = parseAttrs(`<a ${am[1]}>`);
      const href = attrs.href;
      if (!href) continue;

      if (href.startsWith('http://') || href.startsWith('https://')) {
        portalCount += 1;
        const bKey = attrs['data-affiliate-brand'];
        const b = brandMap.get(bKey);
        if (!b || href !== b.affiliate_url) {
          fail('AFFILIATE', `${route} 外链未匹配原始 affiliate_url: ${href}`);
        }
        if (attrs.target !== '_blank') {
          fail('AFFILIATE', `${route} 缺少 target="_blank": ${href}`);
        }
        const relSet = new Set((attrs.rel ?? '').toLowerCase().split(/\s+/).filter(Boolean));
        for (const tok of ['nofollow', 'sponsored', 'noopener', 'noreferrer']) {
          if (!relSet.has(tok)) fail('AFFILIATE', `${route} 缺少 rel=${tok}`);
        }
      } else if (href.startsWith('/')) {
        const clean = href.split('#')[0].split('?')[0];
        if (!clean.startsWith('/_astro/')) {
          const targetFile = routeToDistFile(clean);
          if (!fs.existsSync(targetFile)) fail('DEAD_LINK', `${route} 存在 404 死链: ${href}`);
          else if (targetFile.endsWith('.html')) targets.add(htmlFileToRoute(targetFile));
        }
      }
    }
    graph.set(route, targets);
  }

  // Verify rendered HTML tables keep huanqiuti at row #1
  for (const relTablePage of ['index.html', 'providers/index.html', 'ranking/index.html']) {
    const pagePath = path.join(DIST_DIR, relTablePage);
    if (!fs.existsSync(pagePath)) continue;
    const pageHtml = fs.readFileSync(pagePath, 'utf8');
    for (const tb of pageHtml.matchAll(/<tbody[^>]*>([\s\S]*?)<\/tbody>/gi)) {
      if (tb[1].includes('huanqiuti') || tb[1].includes('环球梯')) {
        const firstRow = /<tr[^>]*>([\s\S]*?)<\/tr>/i.exec(tb[1]);
        if (!firstRow || (!firstRow[1].includes('huanqiuti') && !firstRow[1].includes('环球梯'))) {
          fail('PIN_TOP1', `${relTablePage} 表格首行未将环球梯置于首位`);
        }
      }
    }
  }

  // Click depth BFS
  const depths = new Map([['/', 0]]);
  const queue = ['/'];
  while (queue.length > 0) {
    const cur = queue.shift();
    const d = depths.get(cur);
    for (const nxt of graph.get(cur) ?? []) {
      if (!depths.has(nxt)) {
        depths.set(nxt, d + 1);
        queue.push(nxt);
      }
    }
  }
  let maxDepth = 0;
  for (const htmlFile of htmlFiles) {
    const route = htmlFileToRoute(htmlFile);
    const d = depths.get(route);
    if (d === undefined) fail('ORPHAN', `孤儿页面 ${route}`);
    else {
      if (d > maxDepth) maxDepth = d;
      if (d > 3) fail('DEPTH', `页面 ${route} 点击深度 ${d} > 3`);
    }
  }

  const keyFile = fs
    .readdirSync(path.join(ROOT_DIR, 'public'))
    .find((n) => /^[0-9a-f]{32}\.txt$/i.test(n));
  if (!keyFile || !fs.existsSync(path.join(DIST_DIR, keyFile))) {
    fail('INDEXNOW', 'dist/ 缺少 32 位十六进制 IndexNow 验证文件');
  }

  if (errors.length > 0) {
    console.error(`\n[SEO-GATE FAILED] 发现 ${errors.length} 项违规拦截:\n`);
    errors.forEach((e) => console.error(`  ✗ ${e}`));
    process.exit(1);
  }

  const totalHanziAll18 = articles.reduce((sum, a) => sum + a.hanzi, 0);

  console.log('\n============================================================');
  console.log('[SEO-GATE PASS] 2027梯子指南针 全量硬质检门禁通过');
  console.log('============================================================');
  console.log(`• 当前工作区路径: ${ROOT_DIR}`);
  console.log(`• 主域配置 (单处配置变量): ${baseOrigin} (host=${siteHost})`);
  console.log(`• 默认年份与更新日期: ${site.default_year} / ${site.data_updated_at} | shuffle_seed=${site.shuffle_seed}`);
  console.log(`• dist/ 下 sitemap 文件个数校验: ${sitemapFiles.length} 个 (${path.relative(ROOT_DIR, sitemapFiles[0])})`);
  console.log(`• dist/sitemap.xml 收录 URL 总数: ${sitemapUrlsList.length} 条 (覆盖可索引页 ${sitemapRoutes.size}/${indexableRoutes.size}, 零子地图)`);
  console.log(`• dist/robots.txt 声明: Sitemap: ${baseOrigin}/sitemap.xml`);
  console.log(`• dist/feed.xml 条目数: ${feedRoutes.size} 条`);
  console.log(`• 全站子域名排查计数: ${subdomainHits} 处`);
  console.log(`• 全站 ${LEGACY_YEAR_STR} 排查计数: ${legacyYearHits} 处`);
  console.log(`• 跳转(/go/、_redirects、301/302/refresh)计数: ${redirectHits} 处`);
  console.log(`• 生硬台账词计数: ${bannedLedgerWordHits} 处 | 代码词/负面词计数: ${bannedCodeWordHits} 处 | 占位符计数: ${placeholderHits} 处`);
  console.log(`• 死链与点击深度: 0 条死链, 0 孤儿页, 最大点击深度 = ${maxDepth}`);
  console.log(`• 推广直链校验 (AffiliateLink.astro): ${portalCount} 处 100% 匹配原始 URL 且属性齐备`);
  console.log(`• 1～3 名固定核对: ${evaluated.slice(0, 3).map((m) => `#${m.display_rank} ${m.brand.name}`).join(' | ')}`);
  console.log(`• 4～6 名确定性随机结果 (seed=${site.shuffle_seed}): ${evaluated.slice(3, 6).map((m) => `#${m.display_rank} ${m.brand.name}`).join(' | ')}`);
  console.log(`• 7～8 名固定核对: ${evaluated.slice(6, 8).map((m) => `#${m.display_rank} ${m.brand.name}`).join(' | ')}`);
  console.log(`• 光年梯所在名次: #${guangniantiEval.display_rank}`);
  console.log(`• 第 9～20 名确定性重排预览 (seed=${site.shuffle_seed}): ${evaluated.slice(8).map((m) => `#${m.display_rank} ${m.brand.name}`).join(' | ')}`);
  console.log(`• 环球梯（huanqiuti）全站排位核对:`);
  console.log(`  - 综合总表 / 首页焦点 / 三梯队墙: #${evaluated[0].display_rank}`);
  for (const line of hqtRanks) {
    console.log(`  - ${line}`);
  }
  const keySampleRoutes = [
    '/',
    '/providers/',
    '/ranking/',
    '/tier-list/',
    '/database/',
    '/compare/',
    '/recommend/',
    '/guides/',
    '/clients/',
    '/issues/',
    '/methodology/',
    '/about/',
    '/disclaimer/',
    '/changelog/',
    '/reviews/huanqiuti/',
    '/reviews/jilian/',
    '/reviews/guangnianti/',
  ];
  console.log(`• 核心页面与典型详情页 <title> / <h1> 对照 (共检验 ${routeTitleH1Map.size} 个 HTML 页面):`);
  for (const r of keySampleRoutes) {
    const info = routeTitleH1Map.get(r);
    if (info) {
      console.log(`  - ${r}`);
      console.log(`    title: ${info.title}`);
      console.log(`    h1   : ${info.h1}`);
    }
  }
  console.log(`• 全站 18 篇纯干货文章汇总 (总纯汉字数 = ${totalHanziAll18} 字, 最低 = ${Math.min(...articles.map((a) => a.hanzi))} 字, 品牌名=${articleBrandHits}, 价格/流量=${articlePriceQuotaHits}, 优惠码=${articlePromoHits}):`);
  articles.forEach((a, idx) => {
    console.log(`  [${idx + 1}] ${a.route} -> ${a.title} (纯汉字 ${a.hanzi} 字)`);
  });
  console.log('\n• dist/sitemap.xml 全部 URL 列表 (共 ' + sitemapUrlsList.length + ' 条):');
  sitemapUrlsList.forEach((u, idx) => {
    console.log(`  ${String(idx + 1).padStart(2, '0')}. ${u}`);
  });
  console.log('============================================================\n');
}

main();
