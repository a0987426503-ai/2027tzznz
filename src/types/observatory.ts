export type BillingCycle = 'month' | 'year' | 'one_time';
export type QuotaResetKind = 'monthly_reset' | 'annual_total' | 'lifetime_quota';
export type LineArchKind = 'dedicated' | 'dedicated_bgp' | 'transit_direct' | 'portal_line';
export type DeviceCapRule = 'unlimited' | 'gte_5' | 'gte_3' | 'lt_3' | 'portal_rule';
export type ClientCompatRule = 'universal' | 'official_only' | 'portal_client';
export type StabilityTier = 'low' | 'medium' | 'high';

export interface OriginMetaConfig {
  site_id: string;
  site_name: string;
  site_tagline: string;
  domain: string;
  base_url: string;
  language: string;
  default_year: number;
  data_updated_at: string;
  shuffle_seed: number;
  ui_meta: {
    badge_text: string;
    nav_home_label: string;
    anchor_heading: string;
    anchor_subheading: string;
    next_step_heading: string;
    next_step_subheading: string;
    disclosure_title: string;
  };
  disclosure: {
    neutrality_statement: string;
    affiliate_disclosure: string;
    methodology_note: string;
    no_fabrication_policy: string;
    footer_disclaimer: string;
  };
}

export interface VendorRecord {
  id: string;
  slug: string;
  rank: number;
  name: string;
  featured: boolean;
  featured_order: number | null;
  affiliate_url: string;
  promo_code: string | null;
  launched_year: number | null;
  min_monthly_price: number | null;
  plans_summary: string;
  line_type_raw: string;
  line_category: LineArchKind;
  protocols_raw: string;
  protocols: string[];
  device_limit_type: DeviceCapRule;
  client_support: ClientCompatRule;
  refund_policy: string;
  data_updated_at: string;
  highlight_summary: string;
}

export interface PackageRecord {
  id: string;
  brand_id: string;
  name: string;
  period: BillingCycle;
  price: number;
  currency: 'CNY';
  data_gb: number;
  data_period: QuotaResetKind;
  is_primary_monthly: boolean;
  note: string | null;
}

export interface DerivedPackage extends PackageRecord {
  monthly_equiv: number | null;
  per_gb: number;
}

export interface ScoreParts {
  line_spec: number;
  operating_years: number;
  trial_cost: number;
  unit_price: number;
  device_and_client: number;
  flexibility_and_guarantee: number;
}

export interface ScoreSummary {
  total: number;
  max_total: 100;
  breakdown: ScoreParts;
}

export interface TierReason {
  code: string;
  points: number;
  label: string;
}

export interface TierAssessment {
  tier: StabilityTier;
  tier_label: string;
  deduction_points: number;
  reasons: TierReason[];
}

export interface VendorEvaluation {
  brand: VendorRecord;
  display_rank: number;
  operating_years: number | null;
  plans: DerivedPackage[];
  primary_monthly_plan: DerivedPackage | null;
  lowest_monthly_equiv_plan: DerivedPackage | null;
  lowest_monthly_equiv: number | null;
  lowest_per_gb_plan: DerivedPackage | null;
  lowest_per_gb: number | null;
  large_data_best_plan: DerivedPackage | null;
  large_data_best_per_gb: number | null;
  has_monthly_plan: boolean;
  has_lifetime_plan: boolean;
  spec_score: ScoreSummary;
  risk: TierAssessment;
}

export interface MetricLeaderboardRow {
  rank: number;
  brand_id: string;
  brand_name: string;
  brand_slug: string;
  plan_name: string;
  value: number;
  unit: string;
  note: string;
}

export interface MetricLeaderboard {
  key:
    | 'spec_index'
    | 'lowest_monthly_equiv'
    | 'lowest_per_gb'
    | 'trial_cost'
    | 'large_data_per_gb'
    | 'operating_years';
  title: string;
  subtitle: string;
  entries: MetricLeaderboardRow[];
}

export interface VersusPair {
  slug: string;
  brand_a_id: string;
  brand_b_id: string;
  title: string;
  summary: string;
}

export interface ObservatoryStats {
  total_brands: number;
  featured_brands: number;
  total_plans: number;
  disclosed_plan_brands: number;
  lowest_primary_monthly_price: {
    brand_id: string;
    brand_name: string;
    value: number;
  } | null;
  median_primary_monthly_price: number | null;
  lowest_monthly_equiv: {
    brand_id: string;
    brand_name: string;
    plan_name: string;
    value: number;
  } | null;
  lowest_per_gb: {
    brand_id: string;
    brand_name: string;
    plan_name: string;
    value: number;
  } | null;
  tier_counts: {
    low: number;
    medium: number;
    high: number;
  };
}

export interface ScenarioTopicEntry {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  target_keywords: string[];
  summary: string;
  updated_at: string;
}

export interface ProseComparisonTable {
  caption: string;
  columns: string[];
  rows: string[][];
}

export interface ProseSection {
  heading: string;
  paragraphs: string[];
}

export interface FaqEntry {
  q: string;
  a: string;
}

export interface GuidePostEntry {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  category: string;
  target_keywords: string[];
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ProseSection[];
  comparison_table?: ProseComparisonTable;
  key_questions: string[];
  action_steps: string[];
  faqs: FaqEntry[];
  related_client_slugs: string[];
  updated_at: string;
}

export interface TutorialEntry {
  id: string;
  slug: string;
  title: string;
  client_slug: string | null;
  keyword_level: number;
  target_keywords: string[];
  difficulty: string;
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ProseSection[];
  comparison_table?: ProseComparisonTable;
  outline: string[];
  faqs: FaqEntry[];
  updated_at: string;
}

export interface ClientAppEntry {
  id: string;
  slug: string;
  name: string;
  title: string;
  aliases: string[];
  platforms: string[];
  supported_protocols: string[];
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ProseSection[];
  comparison_table?: ProseComparisonTable;
  setup_steps_outline: string[];
  faqs: FaqEntry[];
  updated_at: string;
}

export interface IssueGuideEntry {
  id: string;
  slug: string;
  title: string;
  category: string;
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ProseSection[];
  comparison_table?: ProseComparisonTable;
  steps: string[];
  faqs: FaqEntry[];
  updated_at: string;
}

export interface TrailLink {
  name: string;
  href?: string;
}

export interface SectionAnchor {
  id: string;
  text: string;
}

export type LdJsonObject = Record<string, unknown>;
