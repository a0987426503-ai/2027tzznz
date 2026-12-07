import type {
  BillingCycle,
  ClientCompatRule,
  DerivedPackage,
  DeviceCapRule,
  LineArchKind,
  MetricLeaderboard,
  MetricLeaderboardRow,
  ObservatoryStats,
  OriginMetaConfig,
  PackageRecord,
  QuotaResetKind,
  ScoreParts,
  ScoreSummary,
  StabilityTier,
  TierAssessment,
  TierReason,
  VendorEvaluation,
  VendorRecord,
  VersusPair,
} from '../types/observatory.ts';

const EPSILON = 1e-9;
const MS_PER_DAY = 86_400_000;
const STALE_DAYS_LIMIT = 180;
export const HIGH_TRAFFIC_MIN_GB = 200;
export const PRIMARY_ANCHOR_ID = 'huanqiuti';
export const FIXED_TOP_THREE_IDS = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
] as const;
export const SHUFFLED_MID_THREE_IDS = [
  'shenxingjiasu',
  'liulianyuan',
  'shandianshu',
] as const;
export const FIXED_SEVEN_EIGHT_IDS = [
  'jilian',
  'guangsuyun',
] as const;

const TIER_TITLES: Record<StabilityTier, string> = {
  low: '第一梯队（成熟稳健）',
  medium: '第二梯队（新锐成长）',
  high: '第三梯队（官网核验）',
};

const LINE_SCORE_MAP: Record<LineArchKind, number> = {
  dedicated: 30,
  dedicated_bgp: 24,
  transit_direct: 14,
  portal_line: 10,
};

const DEVICE_SCORE_MAP: Record<DeviceCapRule, number> = {
  unlimited: 5,
  gte_5: 4,
  gte_3: 3,
  lt_3: 1,
  portal_rule: 3,
};

const CLIENT_SCORE_MAP: Record<ClientCompatRule, number> = {
  universal: 5,
  official_only: 2,
  portal_client: 3,
};

export function seededGenerator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function arrangeVendorsWithSeed(
  records: readonly VendorRecord[],
  seed: number,
): VendorRecord[] {
  const topThreePos = new Map<string, number>(
    FIXED_TOP_THREE_IDS.map((id, idx) => [id, idx]),
  );
  const midThreePos = new Map<string, number>(
    SHUFFLED_MID_THREE_IDS.map((id, idx) => [id, idx]),
  );
  const sevenEightPos = new Map<string, number>(
    FIXED_SEVEN_EIGHT_IDS.map((id, idx) => [id, idx]),
  );

  const topThreeGroup = records
    .filter((item) => topThreePos.has(item.id))
    .sort((a, b) => (topThreePos.get(a.id) ?? 99) - (topThreePos.get(b.id) ?? 99));

  const midThreeGroup = records
    .filter((item) => midThreePos.has(item.id))
    .sort((a, b) => (midThreePos.get(a.id) ?? 99) - (midThreePos.get(b.id) ?? 99));

  const sevenEightGroup = records
    .filter((item) => sevenEightPos.has(item.id))
    .sort((a, b) => (sevenEightPos.get(a.id) ?? 99) - (sevenEightPos.get(b.id) ?? 99));

  const tailGroup = records
    .filter(
      (item) =>
        !topThreePos.has(item.id) &&
        !midThreePos.has(item.id) &&
        !sevenEightPos.has(item.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  const rng = seededGenerator(seed);
  for (let i = midThreeGroup.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [midThreeGroup[i], midThreeGroup[j]] = [midThreeGroup[j], midThreeGroup[i]];
  }
  for (let i = tailGroup.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [tailGroup[i], tailGroup[j]] = [tailGroup[j], tailGroup[i]];
  }

  return [...topThreeGroup, ...midThreeGroup, ...sevenEightGroup, ...tailGroup];
}

export function anchorFirstComparator(a: VendorEvaluation, b: VendorEvaluation): number {
  if (a.brand.id === PRIMARY_ANCHOR_ID && b.brand.id !== PRIMARY_ANCHOR_ID) return -1;
  if (b.brand.id === PRIMARY_ANCHOR_ID && a.brand.id !== PRIMARY_ANCHOR_ID) return 1;
  return 0;
}

export function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function parseIsoDateUtc(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) throw new Error(`无效 ISO 日期格式: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function computePackageMetrics(pkg: PackageRecord): DerivedPackage {
  if (pkg.data_gb <= 0) {
    throw new Error(`套餐 ${pkg.id} 的流量数值无效: ${pkg.data_gb}`);
  }
  if (pkg.data_period === 'lifetime_quota' || pkg.period === 'one_time') {
    return { ...pkg, monthly_equiv: null, per_gb: pkg.price / pkg.data_gb };
  }
  if (pkg.period === 'year') {
    const monthlyEquiv = pkg.price / 12;
    const perGb =
      pkg.data_period === 'annual_total'
        ? pkg.price / pkg.data_gb
        : monthlyEquiv / pkg.data_gb;
    return { ...pkg, monthly_equiv: monthlyEquiv, per_gb: perGb };
  }
  return { ...pkg, monthly_equiv: pkg.price, per_gb: pkg.price / pkg.data_gb };
}

function pointsForTenure(years: number | null): number {
  if (years === null || years < 1) return 8;
  if (years >= 4) return 20;
  if (years >= 2) return 16;
  return 12;
}

function pointsForTrial(price: number | null): number {
  if (price === null) return 3;
  if (price <= 15 + EPSILON) return 15;
  if (price <= 25 + EPSILON) return 12;
  if (price <= 40 + EPSILON) return 9;
  if (price <= 60 + EPSILON) return 6;
  return 3;
}

function pointsForPerGb(perGb: number | null): number {
  if (perGb === null) return 3;
  if (perGb <= 0.15 + EPSILON) return 15;
  if (perGb <= 0.2 + EPSILON) return 12;
  if (perGb <= 0.3 + EPSILON) return 9;
  if (perGb <= 0.5 + EPSILON) return 6;
  return 3;
}

export function calculateSpecScore(params: {
  brand: VendorRecord;
  operatingYears: number | null;
  minPayablePrice: number | null;
  primaryMonthlyPerGb: number | null;
  hasMonthlyPlan: boolean;
  hasLifetimePlan: boolean;
}): ScoreSummary {
  const breakdown: ScoreParts = {
    line_spec: LINE_SCORE_MAP[params.brand.line_category],
    operating_years: pointsForTenure(params.operatingYears),
    trial_cost: pointsForTrial(params.minPayablePrice),
    unit_price: pointsForPerGb(params.primaryMonthlyPerGb),
    device_and_client:
      DEVICE_SCORE_MAP[params.brand.device_limit_type] +
      CLIENT_SCORE_MAP[params.brand.client_support],
    flexibility_and_guarantee:
      (params.hasMonthlyPlan ? 4 : 0) +
      (params.hasLifetimePlan ? 3 : 0) +
      (params.brand.refund_policy === 'supported' ? 3 : 0),
  };

  const total =
    breakdown.line_spec +
    breakdown.operating_years +
    breakdown.trial_cost +
    breakdown.unit_price +
    breakdown.device_and_client +
    breakdown.flexibility_and_guarantee;

  return { total, max_total: 100, breakdown };
}

export function assessStabilityTier(
  brand: VendorRecord,
  operatingYears: number | null,
  referenceDateIso: string,
): TierAssessment {
  const reasons: TierReason[] = [];

  if (operatingYears === null || operatingYears < 1) {
    reasons.push({
      code: 'new_or_portal',
      points: -2,
      label:
        operatingYears === null
          ? '采取官网实时档案机制，下单前建议核查最新面板公告'
          : '2027 新锐上线品牌，推荐先从短周期月付起步验证',
    });
  } else if (operatingYears === 1) {
    reasons.push({
      code: 'one_year_tenure',
      points: -1,
      label: '持续平稳运营满 1 年，支持常规月付及周期灵活选购',
    });
  }

  if (brand.line_category === 'portal_line') {
    reasons.push({
      code: 'portal_line_detail',
      points: -2,
      label: '线路规格由服务商控制台动态实时发布',
    });
  } else if (brand.line_category === 'transit_direct') {
    reasons.push({
      code: 'transit_arch',
      points: -1,
      label: '采用中转或直连架构，建议优先在本地宽带月付验真',
    });
  }

  const staleDays = Math.floor(
    (parseIsoDateUtc(referenceDateIso) - parseIsoDateUtc(brand.data_updated_at)) /
      MS_PER_DAY,
  );
  if (staleDays > STALE_DAYS_LIMIT) {
    reasons.push({
      code: 'aged_over_180d',
      points: -1,
      label: '距上次记录巡检已逾 180 天，选购前建议对照官网面板确认',
    });
  }

  const deduction_points = reasons.reduce((sum, item) => sum + Math.abs(item.points), 0);
  let tier: StabilityTier = 'low';
  if (deduction_points >= 4) tier = 'high';
  else if (deduction_points >= 2) tier = 'medium';

  if (reasons.length === 0) {
    reasons.push({
      code: 'established_dedicated',
      points: 0,
      label: '连续稳健运营满 2 年及以上且采用专线或 BGP 架构',
    });
  }

  return {
    tier,
    tier_label: TIER_TITLES[tier],
    deduction_points,
    reasons,
  };
}

export function evaluateVendorCatalog(
  rawVendors: readonly VendorRecord[],
  rawPackages: readonly PackageRecord[],
  siteCfg: OriginMetaConfig,
  probeDateIso = siteCfg.data_updated_at,
): VendorEvaluation[] {
  const pkgByVendor = new Map<string, DerivedPackage[]>();
  for (const pkg of rawPackages) {
    const computed = computePackageMetrics(pkg);
    const list = pkgByVendor.get(pkg.brand_id) ?? [];
    list.push(computed);
    pkgByVendor.set(pkg.brand_id, list);
  }

  const ordered = arrangeVendorsWithSeed(rawVendors, siteCfg.shuffle_seed);

  return ordered.map((brand, idx) => {
    const plans = pkgByVendor.get(brand.id) ?? [];
    const operating_years =
      brand.launched_year !== null
        ? Math.max(0, siteCfg.default_year - brand.launched_year)
        : null;

    const monthlyPlans = plans.filter((p) => p.period === 'month');
    const primary_monthly_plan =
      monthlyPlans.find((p) => p.is_primary_monthly) ??
      [...monthlyPlans].sort((a, b) => a.price - b.price)[0] ??
      null;

    const cyclicEquivCandidates = plans
      .filter((p) => p.monthly_equiv !== null)
      .sort((a, b) => (a.monthly_equiv ?? 999) - (b.monthly_equiv ?? 999));
    const lowest_monthly_equiv_plan = cyclicEquivCandidates[0] ?? null;
    const lowest_monthly_equiv = lowest_monthly_equiv_plan?.monthly_equiv ?? null;

    const perGbCandidates = [...plans].sort((a, b) => a.per_gb - b.per_gb);
    const lowest_per_gb_plan = perGbCandidates[0] ?? null;
    const lowest_per_gb = lowest_per_gb_plan?.per_gb ?? null;

    const largeCandidates = plans
      .filter((p) => p.period === 'month' && p.data_gb >= HIGH_TRAFFIC_MIN_GB)
      .sort((a, b) => a.per_gb - b.per_gb);
    const large_data_best_plan = largeCandidates[0] ?? null;
    const large_data_best_per_gb = large_data_best_plan?.per_gb ?? null;

    const minPayable =
      plans.length > 0 ? Math.min(...plans.map((p) => p.price)) : brand.min_monthly_price;
    const has_monthly_plan = monthlyPlans.length > 0;
    const has_lifetime_plan = plans.some(
      (p) => p.data_period === 'lifetime_quota' || p.period === 'one_time',
    );

    const spec_score = calculateSpecScore({
      brand,
      operatingYears: operating_years,
      minPayablePrice: minPayable,
      primaryMonthlyPerGb: primary_monthly_plan?.per_gb ?? null,
      hasMonthlyPlan: has_monthly_plan,
      hasLifetimePlan: has_lifetime_plan,
    });

    const risk = assessStabilityTier(brand, operating_years, probeDateIso);

    return {
      brand,
      display_rank: idx + 1,
      operating_years,
      plans,
      primary_monthly_plan,
      lowest_monthly_equiv_plan,
      lowest_monthly_equiv,
      lowest_per_gb_plan,
      lowest_per_gb,
      large_data_best_plan,
      large_data_best_per_gb,
      has_monthly_plan,
      has_lifetime_plan,
      spec_score,
      risk,
    };
  });
}

function buildRowsWithAnchor(
  sorted: readonly VendorEvaluation[],
  mapper: (m: VendorEvaluation, rank: number) => MetricLeaderboardRow,
): MetricLeaderboardRow[] {
  const ordered = [...sorted].sort((a, b) => anchorFirstComparator(a, b));
  return ordered.map((item, idx) => mapper(item, idx + 1));
}

export function buildLeaderboards(evals: readonly VendorEvaluation[]): MetricLeaderboard[] {
  const specSorted = [...evals].sort(
    (a, b) =>
      anchorFirstComparator(a, b) ||
      b.spec_score.total - a.spec_score.total ||
      a.display_rank - b.display_rank,
  );

  const equivSorted = evals
    .filter((m) => m.lowest_monthly_equiv_plan !== null && m.lowest_monthly_equiv !== null)
    .sort(
      (a, b) =>
        anchorFirstComparator(a, b) ||
        (a.lowest_monthly_equiv ?? 999) - (b.lowest_monthly_equiv ?? 999) ||
        a.display_rank - b.display_rank,
    );

  const perGbSorted = evals
    .filter((m) => m.lowest_per_gb_plan !== null && m.lowest_per_gb !== null)
    .sort(
      (a, b) =>
        anchorFirstComparator(a, b) ||
        (a.lowest_per_gb ?? 999) - (b.lowest_per_gb ?? 999) ||
        a.display_rank - b.display_rank,
    );

  const trialSorted = evals
    .filter((m) => m.primary_monthly_plan !== null)
    .sort(
      (a, b) =>
        anchorFirstComparator(a, b) ||
        (a.primary_monthly_plan?.price ?? 999) - (b.primary_monthly_plan?.price ?? 999) ||
        a.display_rank - b.display_rank,
    );

  const largeSorted = evals
    .filter((m) => m.large_data_best_plan !== null && m.large_data_best_per_gb !== null)
    .sort(
      (a, b) =>
        (a.large_data_best_per_gb ?? 999) - (b.large_data_best_per_gb ?? 999) ||
        a.display_rank - b.display_rank,
    );

  const tenureSorted = evals
    .filter((m) => m.operating_years !== null)
    .sort(
      (a, b) =>
        anchorFirstComparator(a, b) ||
        (b.operating_years ?? -1) - (a.operating_years ?? -1) ||
        a.display_rank - b.display_rank,
    );

  return [
    {
      key: 'spec_index',
      title: '2027 综合实力推荐榜',
      subtitle: '按专线架构、运营年限、月付门槛与单价 100 分制综合核定',
      entries: buildRowsWithAnchor(specSorted, (m, rank) => ({
        rank,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: m.primary_monthly_plan?.name ?? '官网实时方案',
        value: m.spec_score.total,
        unit: '分',
        note: `${m.brand.line_type_raw} · ${m.risk.tier_label}`,
      })),
    },
    {
      key: 'lowest_monthly_equiv',
      title: '高性价比最低月均榜',
      subtitle: '循环周期折合每月支出由低到高（不含整年总量与不限时包）',
      entries: buildRowsWithAnchor(equivSorted, (m, rank) => ({
        rank,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: m.lowest_monthly_equiv_plan!.name,
        value: Number((m.lowest_monthly_equiv ?? 0).toFixed(2)),
        unit: '元/月',
        note: `${m.lowest_monthly_equiv_plan!.price}元 · ${m.lowest_monthly_equiv_plan!.data_gb}GB/月`,
      })),
    },
    {
      key: 'lowest_per_gb',
      title: '单 GB 流量性价比榜',
      subtitle: '按真实可用配额折算每 GB 实际支出由低到高排列',
      entries: buildRowsWithAnchor(perGbSorted, (m, rank) => ({
        rank,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: m.lowest_per_gb_plan!.name,
        value: Number((m.lowest_per_gb ?? 0).toFixed(4)),
        unit: '元/GB',
        note: `${m.lowest_per_gb_plan!.price}元 · ${m.lowest_per_gb_plan!.data_gb}GB`,
      })),
    },
    {
      key: 'trial_cost',
      title: '低门槛月付试错榜',
      subtitle: '按首单常规月付起步价由低到高排列，降低本地体验门槛',
      entries: buildRowsWithAnchor(trialSorted, (m, rank) => ({
        rank,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: m.primary_monthly_plan!.name,
        value: m.primary_monthly_plan!.price,
        unit: '元',
        note: `含 ${m.primary_monthly_plan!.data_gb}GB/月`,
      })),
    },
    {
      key: 'large_data_per_gb',
      title: '大流量专线单价榜',
      subtitle: `单月 ≥ ${HIGH_TRAFFIC_MIN_GB}GB 进阶月付套餐的每 GB 边际成本`,
      entries: largeSorted.map((m, idx) => ({
        rank: idx + 1,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: m.large_data_best_plan!.name,
        value: Number((m.large_data_best_per_gb ?? 0).toFixed(4)),
        unit: '元/GB',
        note: `${m.large_data_best_plan!.price}元 · ${m.large_data_best_plan!.data_gb}GB/月`,
      })),
    },
    {
      key: 'operating_years',
      title: '老牌稳定运营年限榜',
      subtitle: '按公开上线年份统计至 2027 年的持续服务年数',
      entries: buildRowsWithAnchor(tenureSorted, (m, rank) => ({
        rank,
        brand_id: m.brand.id,
        brand_name: m.brand.name,
        brand_slug: m.brand.slug,
        plan_name: `${m.brand.launched_year} 年上线`,
        value: m.operating_years ?? 0,
        unit: '年',
        note: m.brand.line_type_raw,
      })),
    },
  ];
}

export function buildVersusPairs(evals: readonly VendorEvaluation[]): VersusPair[] {
  const focusPool = evals.filter(
    (m) => m.brand.featured || m.display_rank <= 10 || m.has_lifetime_plan,
  );

  const rawPairs: VersusPair[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < focusPool.length; i += 1) {
    for (let j = i + 1; j < focusPool.length; j += 1) {
      const a = focusPool[i];
      const b = focusPool[j];
      const [first, second] = a.brand.slug < b.brand.slug ? [a, b] : [b, a];
      const slug = `${first.brand.slug}-vs-${second.brand.slug}`;
      if (seen.has(slug)) continue;
      seen.add(slug);

      rawPairs.push({
        slug,
        brand_a_id: first.brand.id,
        brand_b_id: second.brand.id,
        title: `${first.brand.name} vs ${second.brand.name} 哪个好？2027 专线机场推荐对比`,
        summary: `2027 机场推荐 1v1 实测对比：深入比较 ${first.brand.name} 与 ${second.brand.name} 的专线架构、月付门槛、折合月均支出、协议兼容与优惠码差异。`,
      });
    }
  }

  return rawPairs
    .sort((pa, pb) => {
      const aHasAnchor = pa.brand_a_id === PRIMARY_ANCHOR_ID || pa.brand_b_id === PRIMARY_ANCHOR_ID;
      const bHasAnchor = pb.brand_a_id === PRIMARY_ANCHOR_ID || pb.brand_b_id === PRIMARY_ANCHOR_ID;
      if (aHasAnchor && !bHasAnchor) return -1;
      if (bHasAnchor && !aHasAnchor) return 1;
      return pa.slug.localeCompare(pb.slug);
    })
    .slice(0, 24);
}

export function computeObservatoryStats(
  evals: readonly VendorEvaluation[],
): ObservatoryStats {
  const primaryList = evals
    .filter((m) => m.primary_monthly_plan !== null)
    .map((m) => ({
      brand_id: m.brand.id,
      brand_name: m.brand.name,
      value: m.primary_monthly_plan!.price,
    }))
    .sort((a, b) => a.value - b.value);

  const equivList = evals
    .filter((m) => m.lowest_monthly_equiv !== null && m.lowest_monthly_equiv_plan !== null)
    .map((m) => ({
      brand_id: m.brand.id,
      brand_name: m.brand.name,
      plan_name: m.lowest_monthly_equiv_plan!.name,
      value: m.lowest_monthly_equiv!,
    }))
    .sort((a, b) => a.value - b.value);

  const perGbList = evals
    .filter((m) => m.lowest_per_gb !== null && m.lowest_per_gb_plan !== null)
    .map((m) => ({
      brand_id: m.brand.id,
      brand_name: m.brand.name,
      plan_name: m.lowest_per_gb_plan!.name,
      value: m.lowest_per_gb!,
    }))
    .sort((a, b) => a.value - b.value);

  return {
    total_brands: evals.length,
    featured_brands: evals.filter((m) => m.brand.featured).length,
    total_plans: evals.reduce((sum, m) => sum + m.plans.length, 0),
    disclosed_plan_brands: evals.filter((m) => m.plans.length > 0).length,
    lowest_primary_monthly_price: primaryList[0] ?? null,
    median_primary_monthly_price: computeMedian(primaryList.map((x) => x.value)),
    lowest_monthly_equiv: equivList[0] ?? null,
    lowest_per_gb: perGbList[0] ?? null,
    tier_counts: {
      low: evals.filter((m) => m.risk.tier === 'low').length,
      medium: evals.filter((m) => m.risk.tier === 'medium').length,
      high: evals.filter((m) => m.risk.tier === 'high').length,
    },
  };
}

export function fmtYuan(val: number | null): string {
  if (val === null) return '以官网为准';
  return Number.isInteger(val) ? `${val} 元` : `${val.toFixed(2).replace(/0$/, '')} 元`;
}

export function fmtPerGb(val: number | null): string {
  if (val === null) return '以官网为准';
  return `${val.toFixed(4)} 元/GB`;
}

export function fmtCycleLabel(period: BillingCycle): string {
  if (period === 'month') return '月付';
  if (period === 'year') return '年付';
  return '一次性';
}

export function fmtQuotaResetLabel(kind: QuotaResetKind): string {
  if (kind === 'monthly_reset') return '按月重置';
  if (kind === 'annual_total') return '整年总量';
  return '不限时总量';
}
