export type ViewLanguageMode = 'bilingual' | 'en' | 'ar';

export type CampaignGoal =
  | 'launch'
  | 'lead_gen'
  | 'brand_trust'
  | 'retention'
  | 'gcc_expansion';

export type PlanStatus = 'draft' | 'active' | 'archived';

export interface BilingualText {
  en: string;
  ar: string;
}

export interface ProductionProfile {
  slug: string;
  nameEn: string;
  nameAr: string;
  url: string;
  sectorEn: string;
  sectorAr: string;
  summaryEn: string;
  summaryAr: string;
  defaultBudgetUsd: number;
  targetMarkets: string[];
  isCustom?: boolean;
  /** PostgreSQL record id of a saved custom production (eemp.studio_custom_productions.id). */
  recordId?: string;
  customDomain?: string;
  subdomain?: string;
  dbName?: string;
  dbStatus?: string;
  isPlatformTenant?: boolean;
}

export interface LiveSiteAudit {
  url: string;
  reachable: boolean;
  httpStatus: number | null;
  responseTimeMs: number | null;
  pageTitle: string;
  metaDescription: string;
  detectedLanguage: string;
  headings: string[];
  textSnippet: string;
  hasSsl: boolean;
  hasMetaDescription: boolean;
  hasOpenGraph: boolean;
  auditedAt: string;
  /** og:site_name / application-name (brand-name hint) */
  siteName?: string;
  /** <meta name="theme-color"> (brand colour hint) */
  themeColor?: string;
  note?: string;
}

export interface AuditFinding {
  area: BilingualText;
  observation: BilingualText;
  action: BilingualText;
  priority: 'high' | 'medium' | 'low';
}

export interface PersonaItem {
  role: BilingualText;
  painPoints: BilingualText;
  buyingTrigger: BilingualText;
  bestChannel: BilingualText;
}

export interface ChannelPlanItem {
  channel: string;
  objective: BilingualText;
  tactics: BilingualText;
  cadence: BilingualText;
  budgetSharePercent: number;
}

export interface CalendarWeekItem {
  weekNumber: number;
  theme: BilingualText;
  deliverables: BilingualText;
  primaryCta: BilingualText;
  channelFocus: string;
}

export interface WhatsAppScript {
  scenario: BilingualText;
  messageEn: string;
  messageAr: string;
}

export interface AdCopyAsset {
  platform: string;
  headlineEn: string;
  headlineAr: string;
  bodyEn: string;
  bodyAr: string;
  ctaEn: string;
  ctaAr: string;
}

export interface VideoHookAsset {
  format: string;
  hookEn: string;
  hookAr: string;
  storyboardEn: string;
  storyboardAr: string;
}

export interface BudgetAllocationItem {
  category: BilingualText;
  percent: number;
  amountUsd: number;
  rationale: BilingualText;
}

export interface KpiTargetItem {
  metric: BilingualText;
  target30d: string;
  target90d: string;
  measurement: BilingualText;
}

export interface MarketingPlanContent {
  executiveSummary: BilingualText;
  positioningStatement: BilingualText;
  uniqueValueProps: BilingualText[];
  siteAuditFindings: AuditFinding[];
  icpPersonas: PersonaItem[];
  channelStrategy: ChannelPlanItem[];
  contentCalendar: CalendarWeekItem[];
  whatsappScripts: WhatsAppScript[];
  adCopies: AdCopyAsset[];
  videoHooks: VideoHookAsset[];
  budgetAllocation: BudgetAllocationItem[];
  kpiTargets: KpiTargetItem[];
}

export interface SavedMarketingPlan {
  id: string;
  ownerId: string;
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  titleEn: string;
  titleAr: string;
  campaignGoal: CampaignGoal;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarkets: string[];
  status: PlanStatus;
  notes: string;
  liveAudit: LiveSiteAudit;
  planContent: MarketingPlanContent;
  /** Tenant client (direct_customers.customer_id) this plan was produced for; absent = agency itself. */
  clientId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}
