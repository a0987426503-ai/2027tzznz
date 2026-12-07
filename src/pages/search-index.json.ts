import {
  clientApps,
  evaluatedVendors,
  guidePosts,
  issueGuides,
  topicCatalog,
  tutorialGuides,
} from '../lib/observatory-store.ts';

export function GET() {
  const payload = [
    ...evaluatedVendors.map((m) => ({
      type: 'provider',
      title: `${m.brand.name} 2027 机场评测`,
      url: `/reviews/${m.brand.slug}/`,
      keywords: [m.brand.name, m.brand.promo_code ?? '', m.brand.line_type_raw, ...m.brand.protocols].filter(Boolean),
      summary: m.brand.plans_summary,
    })),
    ...topicCatalog.map((t) => ({
      type: 'topic',
      title: t.title,
      url: `/recommend/${t.slug}/`,
      keywords: t.target_keywords,
      summary: t.summary,
    })),
    ...guidePosts.map((p) => ({
      type: 'guide',
      title: p.title,
      url: `/guides/${p.slug}/`,
      keywords: p.target_keywords,
      summary: p.summary,
    })),
    ...tutorialGuides.map((t) => ({
      type: 'tutorial',
      title: t.title,
      url: `/guides/${t.slug}/`,
      keywords: t.target_keywords,
      summary: t.summary,
    })),
    ...clientApps.map((c) => ({
      type: 'client',
      title: c.title,
      url: `/clients/${c.slug}/`,
      keywords: [...c.aliases, ...c.target_keywords],
      summary: c.summary,
    })),
    ...issueGuides.map((i) => ({
      type: 'issue',
      title: i.title,
      url: `/issues/${i.slug}/`,
      keywords: i.target_keywords,
      summary: i.summary,
    })),
  ];

  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
