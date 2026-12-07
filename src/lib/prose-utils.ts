import type {
  ClientAppEntry,
  FaqEntry,
  GuidePostEntry,
  IssueGuideEntry,
  ProseComparisonTable,
  ProseSection,
  TutorialEntry,
} from '../types/observatory.ts';

export interface ArticleProseBundle {
  summary: string;
  core_takeaway: string;
  sections: ProseSection[];
  comparison_table?: ProseComparisonTable;
  steps: string[];
  faqs: FaqEntry[];
}

export function extractGuideProse(post: GuidePostEntry): ArticleProseBundle {
  return {
    summary: post.summary,
    core_takeaway: post.core_takeaway,
    sections: post.sections,
    comparison_table: post.comparison_table,
    steps: post.action_steps,
    faqs: post.faqs,
  };
}

export function extractTutorialProse(tutorial: TutorialEntry): ArticleProseBundle {
  return {
    summary: tutorial.summary,
    core_takeaway: tutorial.core_takeaway,
    sections: tutorial.sections,
    comparison_table: tutorial.comparison_table,
    steps: tutorial.outline,
    faqs: tutorial.faqs,
  };
}

export function extractClientProse(client: ClientAppEntry): ArticleProseBundle {
  return {
    summary: client.summary,
    core_takeaway: client.core_takeaway,
    sections: client.sections,
    comparison_table: client.comparison_table,
    steps: client.setup_steps_outline,
    faqs: client.faqs,
  };
}

export function extractIssueProse(issue: IssueGuideEntry): ArticleProseBundle {
  return {
    summary: issue.summary,
    core_takeaway: issue.core_takeaway,
    sections: issue.sections,
    comparison_table: issue.comparison_table,
    steps: issue.steps,
    faqs: issue.faqs,
  };
}

export function measureProseLength(bundle: ArticleProseBundle): number {
  const tableChunks = bundle.comparison_table
    ? [
        bundle.comparison_table.caption,
        ...bundle.comparison_table.columns,
        ...bundle.comparison_table.rows.flat(),
      ]
    : [];
  const chunks: string[] = [
    bundle.summary,
    bundle.core_takeaway,
    ...bundle.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
    ...tableChunks,
    ...bundle.steps,
    ...bundle.faqs.flatMap((f) => [f.q, f.a]),
  ];
  return chunks.join('').replace(/\s+/g, '').length;
}

export function measurePureHanziCount(bundle: ArticleProseBundle): number {
  const tableChunks = bundle.comparison_table
    ? [
        bundle.comparison_table.caption,
        ...bundle.comparison_table.columns,
        ...bundle.comparison_table.rows.flat(),
      ]
    : [];
  const chunks: string[] = [
    bundle.summary,
    bundle.core_takeaway,
    ...bundle.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
    ...tableChunks,
    ...bundle.steps,
    ...bundle.faqs.flatMap((f) => [f.q, f.a]),
  ];
  const matches = chunks.join('').match(/[\u4e00-\u9fff]/g);
  return matches ? matches.length : 0;
}
