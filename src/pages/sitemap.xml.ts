import {
  collectAllIndexableUrls,
  renderSingleSitemapResponse,
} from '../lib/xml-syndication.ts';

export function GET() {
  return renderSingleSitemapResponse(collectAllIndexableUrls());
}
