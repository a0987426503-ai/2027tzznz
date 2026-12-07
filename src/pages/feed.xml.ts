import { observatorySite } from '../lib/observatory-store.ts';
import {
  buildCanonicalUrl,
  collectAllIndexableUrls,
  escapeXml,
  toRfc822UtcDate,
} from '../lib/xml-syndication.ts';

export function GET() {
  const urls = collectAllIndexableUrls();
  const baseOrigin = observatorySite.base_url.replace(/\/$/, '');

  const itemsXml = urls
    .map((entry) => {
      const link = buildCanonicalUrl(entry.path);
      const label =
        entry.path === '/'
          ? `${observatorySite.site_name} 首页总览`
          : `${observatorySite.site_name} · ${entry.path}`;
      const pubDate = toRfc822UtcDate(entry.lastmod ?? observatorySite.data_updated_at);
      return [
        '    <item>',
        `      <title>${escapeXml(label)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <description>${escapeXml(observatorySite.site_tagline)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(observatorySite.site_name)}</title>
    <link>${escapeXml(`${baseOrigin}/`)}</link>
    <atom:link href="${escapeXml(`${baseOrigin}/feed.xml`)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(observatorySite.site_tagline)}</description>
    <language>zh-cn</language>
    <lastBuildDate>${toRfc822UtcDate(observatorySite.data_updated_at)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;

  return new Response(rssXml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
