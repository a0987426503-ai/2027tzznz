import {
  clientApps,
  evaluatedVendors,
  guidePosts,
  issueGuides,
  observatorySite,
  topicCatalog,
  tutorialGuides,
  versusMatchups,
} from './observatory-store.ts';

export interface SitemapUrlRecord {
  path: string;
  lastmod?: string;
  changefreq?: 'daily' | 'weekly' | 'monthly';
  priority?: string;
}

export function escapeXml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildCanonicalUrl(routePath: string): string {
  const origin = observatorySite.base_url.replace(/\/$/, '');
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${origin}${clean}`;
}

export function collectAllIndexableUrls(): SitemapUrlRecord[] {
  const staticPages: SitemapUrlRecord[] = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/ranking/', changefreq: 'weekly', priority: '0.9' },
    { path: '/providers/', changefreq: 'weekly', priority: '0.9' },
    { path: '/tier-list/', changefreq: 'weekly', priority: '0.8' },
    { path: '/database/', changefreq: 'weekly', priority: '0.8' },
    { path: '/compare/', changefreq: 'weekly', priority: '0.8' },
    { path: '/recommend/', changefreq: 'weekly', priority: '0.8' },
    { path: '/guides/', changefreq: 'weekly', priority: '0.8' },
    { path: '/clients/', changefreq: 'weekly', priority: '0.8' },
    { path: '/issues/', changefreq: 'weekly', priority: '0.7' },
    { path: '/methodology/', changefreq: 'monthly', priority: '0.7' },
    { path: '/about/', changefreq: 'monthly', priority: '0.5' },
    { path: '/disclaimer/', changefreq: 'monthly', priority: '0.5' },
    { path: '/changelog/', changefreq: 'weekly', priority: '0.6' },
  ];

  const reviewPages: SitemapUrlRecord[] = evaluatedVendors.map((m) => ({
    path: `/reviews/${m.brand.slug}/`,
    lastmod: m.brand.data_updated_at,
    changefreq: 'weekly',
    priority: m.brand.featured ? '0.9' : '0.8',
  }));

  const comparePages: SitemapUrlRecord[] = versusMatchups.map((pair) => ({
    path: `/compare/${pair.slug}/`,
    changefreq: 'weekly',
    priority: '0.7',
  }));

  const topicPages: SitemapUrlRecord[] = topicCatalog.map((topic) => ({
    path: `/recommend/${topic.slug}/`,
    lastmod: topic.updated_at,
    changefreq: 'weekly',
    priority: '0.8',
  }));

  const knowledgePages: SitemapUrlRecord[] = [
    ...guidePosts.map((p) => ({
      path: `/guides/${p.slug}/`,
      lastmod: p.updated_at,
      changefreq: 'weekly' as const,
      priority: '0.7',
    })),
    ...tutorialGuides.map((t) => ({
      path: `/guides/${t.slug}/`,
      lastmod: t.updated_at,
      changefreq: 'weekly' as const,
      priority: '0.7',
    })),
    ...clientApps.map((c) => ({
      path: `/clients/${c.slug}/`,
      lastmod: c.updated_at,
      changefreq: 'weekly' as const,
      priority: '0.7',
    })),
    ...issueGuides.map((i) => ({
      path: `/issues/${i.slug}/`,
      lastmod: i.updated_at,
      changefreq: 'weekly' as const,
      priority: '0.6',
    })),
  ];

  return [
    ...staticPages,
    ...reviewPages,
    ...comparePages,
    ...topicPages,
    ...knowledgePages,
  ];
}

export function renderSingleSitemapResponse(items: SitemapUrlRecord[]): Response {
  const urlElements = items
    .map((item) => {
      const loc = escapeXml(buildCanonicalUrl(item.path));
      const lastmod = escapeXml(item.lastmod ?? observatorySite.data_updated_at);
      const changefreq = item.changefreq ?? 'weekly';
      const priority = item.priority ?? '0.7';
      return [
        '  <url>',
        `    <loc>${loc}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlElements}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

export function toRfc822UtcDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) {
    return new Date(`${observatorySite.data_updated_at}T00:00:00Z`).toUTCString();
  }
  return new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0),
  ).toUTCString();
}
