export type ContentChannel =
  | 'instagram'
  | 'tiktok'
  | 'linkedin'
  | 'x'
  | 'youtube'
  | 'whatsapp'
  | 'email'
  | 'blog_seo';

export type ContentStatus =
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'scheduled'
  | 'published';

export interface ContentCalendarItem {
  id: number;
  postCode: string;
  tenantSlug: string;
  channel: ContentChannel;
  campaignName: string;
  titleEn: string;
  titleAr: string;
  captionEn: string;
  captionAr: string;
  mediaPrompt: string;
  utmLink: string;
  scheduledAt: string;
  status: ContentStatus;
  approvalBy: string;
  engagementScore: number;
  createdAt: string;
  updatedAt: string;
}

export type WorkflowStatus = 'active' | 'paused' | 'draft';

export interface AutomationWorkflowStep {
  order: number;
  channel: string;
  delayLabel: string;
  actionEn: string;
  actionAr: string;
}

export interface AutomationWorkflowItem {
  id: number;
  workflowCode: string;
  tenantSlug: string;
  nameEn: string;
  nameAr: string;
  triggerEvent: string;
  audienceSegment: string;
  steps: AutomationWorkflowStep[];
  channelMix: string;
  status: WorkflowStatus;
  runsCount: number;
  conversionsCount: number;
  revenueAttributedUsd: number;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MarketIntelType = 'competitor' | 'persona' | 'seo_geo_gap';

export interface MarketIntelItem {
  id: number;
  intelCode: string;
  tenantSlug: string;
  intelType: MarketIntelType;
  nameEn: string;
  nameAr: string;
  domainUrl: string;
  summaryEn: string;
  summaryAr: string;
  strengthScore: number;
  opportunities: string[];
  keywords: string[];
  createdAt: string;
  updatedAt: string;
}

export type ExperimentStatus = 'running' | 'winner_a' | 'winner_b' | 'paused';

export interface MarketingExperimentItem {
  id: number;
  expCode: string;
  tenantSlug: string;
  nameEn: string;
  nameAr: string;
  channel: string;
  hypothesisEn: string;
  hypothesisAr: string;
  variantALabel: string;
  variantBLabel: string;
  variantAConversionPct: number;
  variantBConversionPct: number;
  spendUsd: number;
  revenueUsd: number;
  status: ExperimentStatus;
  winnerNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelAttributionItem {
  id: number;
  tenantSlug: string;
  periodMonth: string;
  channel: string;
  spendUsd: number;
  impressions: number;
  clicks: number;
  leads: number;
  dealsWon: number;
  revenueUsd: number;
  roas: number;
  cacUsd: number;
  cplUsd: number;
  ctrPct: number;
  createdAt: string;
  updatedAt: string;
}

export interface LifecycleStageStatus {
  stageNumber: number;
  key:
    | 'intel'
    | 'brand_strategy'
    | 'creative_assets'
    | 'content_publishing'
    | 'automation_journeys'
    | 'proposals_crm'
    | 'attribution_roas';
  titleEn: string;
  titleAr: string;
  metricLabelEn: string;
  metricLabelAr: string;
  readinessPct: number;
  targetView: string;
}

export interface E2eAttributionSummary {
  totalSpendUsd: number;
  totalRevenueUsd: number;
  blendedRoas: number;
  totalLeads: number;
  totalDealsWon: number;
  blendedCacUsd: number;
  blendedCplUsd: number;
  activeWorkflows: number;
  scheduledOrPublishedPosts: number;
  runningExperiments: number;
  overallLifecycleScore: number;
}

export interface E2eMarketingSnapshot {
  tenantSlug: string;
  calendar: ContentCalendarItem[];
  workflows: AutomationWorkflowItem[];
  marketIntel: MarketIntelItem[];
  experiments: MarketingExperimentItem[];
  attribution: ChannelAttributionItem[];
  stages: LifecycleStageStatus[];
  summary: E2eAttributionSummary;
}

export interface AiRoasRecommendation {
  headlineEn: string;
  headlineAr: string;
  reallocationPlan: Array<{
    channel: string;
    action: 'scale' | 'hold' | 'reallocate';
    deltaPct: number;
    reasonEn: string;
    reasonAr: string;
  }>;
  projectedRoasLift: string;
  next30DayPrioritiesEn: string[];
  next30DayPrioritiesAr: string[];
}
