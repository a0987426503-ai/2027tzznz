import { buildCanonicalUrl } from '../lib/xml-syndication.ts';

export function GET() {
  const lines = [
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${buildCanonicalUrl('/sitemap.xml')}`,
    '',
  ].join('\n');

  return new Response(lines, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
