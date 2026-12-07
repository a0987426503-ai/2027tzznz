import siteJson from '../data/site.json' with { type: 'json' };
import brandsJson from '../data/brands.json' with { type: 'json' };
import plansJson from '../data/plans.json' with { type: 'json' };
import topicsJson from '../data/topics.json' with { type: 'json' };
import postsJson from '../data/posts.json' with { type: 'json' };
import tutorialsJson from '../data/tutorials.json' with { type: 'json' };
import clientsJson from '../data/clients.json' with { type: 'json' };
import issuesJson from '../data/issues.json' with { type: 'json' };
import { resolveSiteOrigin } from './origin-config.ts';
import {
  anchorFirstComparator,
  buildLeaderboards,
  buildVersusPairs,
  computeObservatoryStats,
  evaluateVendorCatalog,
} from './rating-model.ts';
import type {
  ClientAppEntry,
  GuidePostEntry,
  IssueGuideEntry,
  OriginMetaConfig,
  PackageRecord,
  ScenarioTopicEntry,
  TutorialEntry,
  VendorEvaluation,
  VendorRecord,
} from '../types/observatory.ts';

const resolvedOrigin = resolveSiteOrigin();
const resolvedHost = new URL(resolvedOrigin).host;

export const observatorySite: OriginMetaConfig = {
  ...(siteJson as OriginMetaConfig),
  base_url: resolvedOrigin,
  domain: resolvedHost,
};

export const rawVendors = brandsJson as VendorRecord[];
export const rawPackages = plansJson as PackageRecord[];

export const evaluatedVendors: VendorEvaluation[] = evaluateVendorCatalog(
  rawVendors,
  rawPackages,
  observatorySite,
);

export const vendorBySlug = new Map<string, VendorEvaluation>(
  evaluatedVendors.map((m) => [m.brand.slug, m]),
);

export const vendorById = new Map<string, VendorEvaluation>(
  evaluatedVendors.map((m) => [m.brand.id, m]),
);

export const featuredVendors: VendorEvaluation[] = evaluatedVendors
  .filter((m) => m.brand.featured)
  .sort((a, b) => a.display_rank - b.display_rank);

export const leaderboards = buildLeaderboards(evaluatedVendors);
export const versusMatchups = buildVersusPairs(evaluatedVendors);
export const observatoryStats = computeObservatoryStats(evaluatedVendors);

export const topicCatalog = topicsJson as ScenarioTopicEntry[];
export const guidePosts = postsJson as GuidePostEntry[];
export const tutorialGuides = tutorialsJson as TutorialEntry[];
export const clientApps = clientsJson as ClientAppEntry[];
export const issueGuides = issuesJson as IssueGuideEntry[];

export function filterVendorsByTopic(slug: string): VendorEvaluation[] {
  let pool: VendorEvaluation[];
  switch (slug) {
    case 'budget':
      pool = evaluatedVendors
        .filter((m) => m.primary_monthly_plan !== null && m.primary_monthly_plan.price <= 20)
        .sort(
          (a, b) =>
            anchorFirstComparator(a, b) ||
            (a.primary_monthly_plan?.price ?? 999) - (b.primary_monthly_plan?.price ?? 999),
        );
      break;
    case 'annual':
      pool = evaluatedVendors
        .filter(
          (m) =>
            m.lowest_monthly_equiv_plan !== null &&
            m.lowest_monthly_equiv_plan.period === 'year' &&
            m.lowest_monthly_equiv_plan.price <= 120,
        )
        .sort(
          (a, b) =>
            anchorFirstComparator(a, b) ||
            (a.lowest_monthly_equiv ?? 999) - (b.lowest_monthly_equiv ?? 999),
        );
      break;
    case 'non-expiring':
      pool = evaluatedVendors
        .filter((m) => m.has_lifetime_plan)
        .sort(
          (a, b) =>
            (a.lowest_per_gb ?? 999) - (b.lowest_per_gb ?? 999) ||
            a.display_rank - b.display_rank,
        );
      break;
    case 'iepl':
      pool = evaluatedVendors
        .filter(
          (m) =>
            m.brand.line_category === 'dedicated' ||
            m.brand.line_category === 'dedicated_bgp',
        )
        .sort(
          (a, b) =>
            anchorFirstComparator(a, b) ||
            b.spec_score.total - a.spec_score.total ||
            a.display_rank - b.display_rank,
        );
      break;
    case 'high-traffic':
      pool = evaluatedVendors
        .filter((m) => m.plans.some((p) => p.period === 'month' && p.data_gb >= 300))
        .sort(
          (a, b) =>
            (a.large_data_best_per_gb ?? 999) - (b.large_data_best_per_gb ?? 999) ||
            a.display_rank - b.display_rank,
        );
      break;
    case 'trojan':
      pool = evaluatedVendors
        .filter((m) => m.brand.protocols.includes('Trojan'))
        .sort(
          (a, b) =>
            b.spec_score.total - a.spec_score.total ||
            a.display_rank - b.display_rank,
        );
      break;
    case 'veteran':
      pool = evaluatedVendors
        .filter((m) => (m.operating_years ?? 0) >= 2)
        .sort(
          (a, b) =>
            anchorFirstComparator(a, b) ||
            (b.operating_years ?? 0) - (a.operating_years ?? 0) ||
            b.spec_score.total - a.spec_score.total ||
            a.display_rank - b.display_rank,
        );
      break;
    case 'backup':
      pool = evaluatedVendors
        .filter(
          (m) =>
            m.has_lifetime_plan ||
            (m.primary_monthly_plan !== null && m.primary_monthly_plan.price <= 15),
        )
        .sort(
          (a, b) =>
            (a.primary_monthly_plan?.price ?? 999) - (b.primary_monthly_plan?.price ?? 999) ||
            a.display_rank - b.display_rank,
        );
      break;
    default:
      pool = [];
  }
  return pool;
}
