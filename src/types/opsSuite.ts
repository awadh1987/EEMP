export type VisitorType = 'public_visitor' | 'client_portal' | 'tenant_member' | 'admin';
export type DeviceType = 'desktop' | 'mobile' | 'tablet';

export interface VisitorEventRecord {
  id: number;
  tenantSlug: string;
  sessionId: string;
  pageView: string;
  visitorType: VisitorType;
  deviceType: DeviceType;
  country: string;
  city: string;
  referrer: string;
  locale: 'en' | 'ar';
  durationSec: number;
  converted: boolean;
  createdAt: string;
}

export interface VisitorDailyBucket {
  date: string;
  views: number;
  uniqueSessions: number;
  conversions: number;
}

export interface VisitorBreakdownItem {
  label: string;
  count: number;
  percent: number;
}

export interface VisitorAnalyticsSummary {
  totalViews: number;
  uniqueVisitors: number;
  avgDurationSec: number;
  conversionRatePct: number;
  totalConversions: number;
  arabicSharePct: number;
  dailySeries: VisitorDailyBucket[];
  topPages: VisitorBreakdownItem[];
  byDevice: VisitorBreakdownItem[];
  byCountry: VisitorBreakdownItem[];
  byReferrer: VisitorBreakdownItem[];
  byVisitorType: VisitorBreakdownItem[];
  byTenant: Array<{ tenantSlug: string; views: number; uniqueVisitors: number; conversions: number }>;
  recentEvents: VisitorEventRecord[];
}

export interface AiAnalyticsReport {
  headlineEn: string;
  headlineAr: string;
  executiveSummaryEn: string;
  executiveSummaryAr: string;
  keyFindings: Array<{ titleEn: string; titleAr: string; metric: string; impact: 'high' | 'medium' }>;
  recommendations: Array<{ actionEn: string; actionAr: string; expectedLift: string }>;
  generatedAt: string;
}

export type HistoryActionType =
  | 'create'
  | 'update'
  | 'delete'
  | 'generate'
  | 'export'
  | 'backup'
  | 'restore'
  | 'auth'
  | 'share';

export type HistorySeverity = 'info' | 'warning' | 'critical';

export interface HistoryRecordItem {
  id: number;
  recordCode: string;
  tenantSlug: string;
  module: string;
  actionType: HistoryActionType;
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  severity: HistorySeverity;
  snapshot: Record<string, unknown>;
  createdAt: string;
}

export type BackupType = 'auto_scheduled' | 'manual' | 'pre_restore';

export interface BackupRecordItem {
  id: number;
  backupCode: string;
  tenantSlug: string;
  backupType: BackupType;
  label: string;
  tablesIncluded: string[];
  recordCounts: Record<string, number>;
  sizeBytes: number;
  checksumSha256: string;
  status: 'active' | 'restored';
  createdBy: string;
  expiresAt: string;
  createdAt: string;
}

export interface BackupPolicyConfig {
  id: number;
  tenantSlug: string;
  autoEnabled: boolean;
  intervalHours: number;
  retentionDays: number;
  lastAutoBackupAt: string | null;
  lastCleanupAt: string | null;
  lastPurgedCount: number;
  updatedAt: string;
}

export type AiTemplateGeneratorType =
  | 'brand'
  | 'marketing_plan'
  | 'media_package'
  | 'graphic'
  | 'campaigns_ads'
  | 'proposal_contract';

export interface AiTemplateConfig {
  goal?: string;
  budgetUsd?: number;
  timeframeDays?: number;
  accentHex?: string;
  aspectRatio?: string;
  tone?: string;
  deliverables?: string[];
  targetChannels?: string[];
}

export interface AiTemplateItem {
  id: number;
  templateCode: string;
  tenantSlug: string;
  generatorType: AiTemplateGeneratorType;
  sector: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  promptPresetEn: string;
  promptPresetAr: string;
  config: AiTemplateConfig;
  tags: string[];
  usageCount: number;
  isFeatured: boolean;
  isSystem: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OpsSuiteSnapshot {
  analytics: VisitorAnalyticsSummary;
  history: HistoryRecordItem[];
  backups: BackupRecordItem[];
  backupPolicies: BackupPolicyConfig[];
  templates: AiTemplateItem[];
  cleanerMeta: {
    retentionDays: number;
    lastSweepAt: string;
    totalPurgedLastSweep: number;
  };
  updatedAtMs: number;
}
