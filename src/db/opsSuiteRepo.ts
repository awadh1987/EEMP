import crypto from 'node:crypto';
import { and, desc, eq, gte, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  eempAiTemplates,
  eempBackupPolicies,
  eempBackups,
  eempCommChannels,
  eempContracts,
  eempDocuments,
  eempHistoryRecords,
  eempLocations,
  eempProposals,
  eempTenants,
  eempUsers,
  eempVisitorEvents,
  eempWebhooks,
} from './schema.ts';
import { SEED_AI_TEMPLATES } from '../data/aiTemplatesCatalog.ts';
import type {
  AiTemplateConfig,
  AiTemplateGeneratorType,
  AiTemplateItem,
  BackupPolicyConfig,
  BackupRecordItem,
  BackupType,
  DeviceType,
  HistoryActionType,
  HistoryRecordItem,
  HistorySeverity,
  OpsSuiteSnapshot,
  VisitorAnalyticsSummary,
  VisitorBreakdownItem,
  VisitorDailyBucket,
  VisitorEventRecord,
  VisitorType,
} from '../types/opsSuite';

const ONE_WEEK_DAYS = 7;
const ONE_WEEK_MS = ONE_WEEK_DAYS * 24 * 60 * 60 * 1000;

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function genCode(prefix: string): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${new Date().getFullYear()}-${rand}`;
}

function mapVisitorRow(row: typeof eempVisitorEvents.$inferSelect): VisitorEventRecord {
  return {
    id: row.id,
    tenantSlug: row.tenantSlug,
    sessionId: row.sessionId,
    pageView: row.pageView,
    visitorType: row.visitorType as VisitorType,
    deviceType: row.deviceType as DeviceType,
    country: row.country,
    city: row.city,
    referrer: row.referrer,
    locale: row.locale === 'ar' ? 'ar' : 'en',
    durationSec: row.durationSec,
    converted: row.converted,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapHistoryRow(row: typeof eempHistoryRecords.$inferSelect): HistoryRecordItem {
  return {
    id: row.id,
    recordCode: row.recordCode,
    tenantSlug: row.tenantSlug,
    module: row.module,
    actionType: row.actionType as HistoryActionType,
    entityType: row.entityType,
    entityId: row.entityId,
    title: row.title,
    summary: row.summary,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    severity: row.severity as HistorySeverity,
    snapshot: safeJsonParse<Record<string, unknown>>(row.snapshotJson, {}),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapBackupRow(row: typeof eempBackups.$inferSelect): BackupRecordItem {
  return {
    id: row.id,
    backupCode: row.backupCode,
    tenantSlug: row.tenantSlug,
    backupType: row.backupType as BackupType,
    label: row.label,
    tablesIncluded: safeJsonParse<string[]>(row.tablesIncludedJson, []),
    recordCounts: safeJsonParse<Record<string, number>>(row.recordCountsJson, {}),
    sizeBytes: row.sizeBytes,
    checksumSha256: row.checksumSha256,
    status: row.status === 'restored' ? 'restored' : 'active',
    createdBy: row.createdBy,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPolicyRow(row: typeof eempBackupPolicies.$inferSelect): BackupPolicyConfig {
  return {
    id: row.id,
    tenantSlug: row.tenantSlug,
    autoEnabled: row.autoEnabled,
    intervalHours: row.intervalHours,
    retentionDays: row.retentionDays,
    lastAutoBackupAt: row.lastAutoBackupAt ? row.lastAutoBackupAt.toISOString() : null,
    lastCleanupAt: row.lastCleanupAt ? row.lastCleanupAt.toISOString() : null,
    lastPurgedCount: row.lastPurgedCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapTemplateRow(row: typeof eempAiTemplates.$inferSelect): AiTemplateItem {
  return {
    id: row.id,
    templateCode: row.templateCode,
    tenantSlug: row.tenantSlug,
    generatorType: row.generatorType as AiTemplateGeneratorType,
    sector: row.sector,
    titleEn: row.titleEn,
    titleAr: row.titleAr,
    descriptionEn: row.descriptionEn,
    descriptionAr: row.descriptionAr,
    promptPresetEn: row.promptPresetEn,
    promptPresetAr: row.promptPresetAr,
    config: safeJsonParse<AiTemplateConfig>(row.configJson, {}),
    tags: safeJsonParse<string[]>(row.tagsJson, []),
    usageCount: row.usageCount,
    isFeatured: row.isFeatured,
    isSystem: row.isSystem,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

let seededOnce = false;
let lastSweptAtIso = new Date().toISOString();
let lastSweepPurgedTotal = 0;

export async function ensureOpsSuiteSeeded(): Promise<void> {
  if (seededOnce) return;

  // 1. Seed 24 rich ready AI Templates if empty
  const existingTemplates = await db.select({ id: eempAiTemplates.id }).from(eempAiTemplates).limit(1);
  if (existingTemplates.length === 0) {
    for (const tpl of SEED_AI_TEMPLATES) {
      await db
        .insert(eempAiTemplates)
        .values({
          templateCode: tpl.templateCode,
          tenantSlug: tpl.tenantSlug,
          generatorType: tpl.generatorType,
          sector: tpl.sector,
          titleEn: tpl.titleEn,
          titleAr: tpl.titleAr,
          descriptionEn: tpl.descriptionEn,
          descriptionAr: tpl.descriptionAr,
          promptPresetEn: tpl.promptPresetEn,
          promptPresetAr: tpl.promptPresetAr,
          configJson: JSON.stringify(tpl.config),
          tagsJson: JSON.stringify(tpl.tags),
          usageCount: tpl.isFeatured ? 18 : 6,
          isFeatured: tpl.isFeatured,
          isSystem: true,
          createdBy: 'EEMP Studio Curated',
        })
        .onConflictDoNothing();
    }
  }

  // 2. Seed initial 7-day visitor analytics baseline if empty
  const existingVisits = await db.select({ id: eempVisitorEvents.id }).from(eempVisitorEvents).limit(1);
  if (existingVisits.length === 0) {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const seedVisits: Array<typeof eempVisitorEvents.$inferInsert> = [
      { tenantSlug: '_platform', sessionId: 'ses_eemp_101', pageView: 'home', visitorType: 'public_visitor', deviceType: 'desktop', country: 'Yemen', city: "Sana'a", referrer: 'google.com', locale: 'ar', durationSec: 185, converted: true, createdAt: new Date(now - 6 * dayMs) },
      { tenantSlug: '_platform', sessionId: 'ses_eemp_102', pageView: 'proposalsHub', visitorType: 'client_portal', deviceType: 'mobile', country: 'Saudi Arabia', city: 'Riyadh', referrer: 'whatsapp', locale: 'ar', durationSec: 240, converted: true, createdAt: new Date(now - 5 * dayMs) },
      { tenantSlug: 'oxengl', sessionId: 'ses_ox_201', pageView: 'brand', visitorType: 'tenant_member', deviceType: 'desktop', country: 'Saudi Arabia', city: 'Jeddah', referrer: 'direct', locale: 'en', durationSec: 310, converted: false, createdAt: new Date(now - 5 * dayMs) },
      { tenantSlug: 'ye-jobs', sessionId: 'ses_yj_301', pageView: 'studio', visitorType: 'tenant_member', deviceType: 'mobile', country: 'Yemen', city: 'Aden', referrer: 'facebook.com', locale: 'ar', durationSec: 162, converted: true, createdAt: new Date(now - 4 * dayMs) },
      { tenantSlug: '_platform', sessionId: 'ses_eemp_103', pageView: 'home', visitorType: 'public_visitor', deviceType: 'mobile', country: 'UAE', city: 'Dubai', referrer: 'linkedin.com', locale: 'en', durationSec: 134, converted: false, createdAt: new Date(now - 4 * dayMs) },
      { tenantSlug: 'eventledger', sessionId: 'ses_ev_401', pageView: 'media', visitorType: 'tenant_member', deviceType: 'desktop', country: 'Yemen', city: "Sana'a", referrer: 'direct', locale: 'ar', durationSec: 275, converted: true, createdAt: new Date(now - 3 * dayMs) },
      { tenantSlug: 'oxengl', sessionId: 'ses_ox_202', pageView: 'proposalsHub', visitorType: 'client_portal', deviceType: 'desktop', country: 'Oman', city: 'Muscat', referrer: 'email_campaign', locale: 'en', durationSec: 420, converted: true, createdAt: new Date(now - 3 * dayMs) },
      { tenantSlug: '_platform', sessionId: 'ses_eemp_104', pageView: 'commerce', visitorType: 'public_visitor', deviceType: 'tablet', country: 'Saudi Arabia', city: 'Dammam', referrer: 'google.com', locale: 'ar', durationSec: 198, converted: true, createdAt: new Date(now - 2 * dayMs) },
      { tenantSlug: 'qat-world', sessionId: 'ses_qw_501', pageView: 'graphics', visitorType: 'tenant_member', deviceType: 'mobile', country: 'Yemen', city: 'Taiz', referrer: 'whatsapp', locale: 'ar', durationSec: 156, converted: false, createdAt: new Date(now - 2 * dayMs) },
      { tenantSlug: '_platform', sessionId: 'ses_eemp_105', pageView: 'clientAuth', visitorType: 'client_portal', deviceType: 'desktop', country: 'UAE', city: 'Abu Dhabi', referrer: 'marketing-ye.online', locale: 'en', durationSec: 215, converted: true, createdAt: new Date(now - 1 * dayMs) },
      { tenantSlug: 'ye-jobs', sessionId: 'ses_yj_302', pageView: 'campaigns', visitorType: 'tenant_member', deviceType: 'desktop', country: 'Yemen', city: "Sana'a", referrer: 'direct', locale: 'ar', durationSec: 290, converted: true, createdAt: new Date(now - 12 * 3600 * 1000) },
      { tenantSlug: '_platform', sessionId: 'ses_eemp_106', pageView: 'templatesHub', visitorType: 'admin', deviceType: 'desktop', country: 'Yemen', city: "Sana'a", referrer: 'direct', locale: 'en', durationSec: 175, converted: false, createdAt: new Date(now - 2 * 3600 * 1000) },
    ];
    await db.insert(eempVisitorEvents).values(seedVisits);
  }

  // 3. Seed default backup policies (EEMP Platform + primary tenants, strict 7-day cleaner)
  const existingPolicy = await db.select({ id: eempBackupPolicies.id }).from(eempBackupPolicies).limit(1);
  if (existingPolicy.length === 0) {
    await db
      .insert(eempBackupPolicies)
      .values([
        {
          tenantSlug: '_platform',
          autoEnabled: true,
          intervalHours: 24,
          retentionDays: ONE_WEEK_DAYS,
          lastCleanupAt: new Date(),
          lastPurgedCount: 0,
        },
        {
          tenantSlug: 'oxengl',
          autoEnabled: true,
          intervalHours: 24,
          retentionDays: ONE_WEEK_DAYS,
          lastCleanupAt: new Date(),
          lastPurgedCount: 0,
        },
        {
          tenantSlug: 'ye-jobs',
          autoEnabled: true,
          intervalHours: 24,
          retentionDays: ONE_WEEK_DAYS,
          lastCleanupAt: new Date(),
          lastPurgedCount: 0,
        },
      ])
      .onConflictDoNothing();
  }

  // 4. Seed initial History Records if empty
  const existingHistory = await db.select({ id: eempHistoryRecords.id }).from(eempHistoryRecords).limit(1);
  if (existingHistory.length === 0) {
    await db.insert(eempHistoryRecords).values([
      {
        recordCode: genCode('HIS'),
        tenantSlug: '_platform',
        module: 'platform',
        actionType: 'create',
        entityType: 'system_initialization',
        entityId: 'eemp_pg_core',
        title: 'EEMP Multi-Tenant PostgreSQL & Operations Suite Initialized',
        summary: 'Activated Visitor Analyzer, History & Records Vault, 7-Day Auto-Backup Cleaner, and 24 Bilingual AI Templates.',
        actorName: 'EEMP System Architect',
        actorEmail: 'admin@marketing-ye.online',
        actorRole: 'super_admin',
        severity: 'info',
        snapshotJson: JSON.stringify({ templatesSeeded: SEED_AI_TEMPLATES.length, retentionDays: ONE_WEEK_DAYS }),
      },
      {
        recordCode: genCode('HIS'),
        tenantSlug: 'ye-jobs',
        module: 'proposals',
        actionType: 'share',
        entityType: 'proposal',
        entityId: 'RFP-2026-YJ01',
        title: 'Tenant Proposal & Quotation Published to Client Portal',
        summary: 'Shared Q2 talent & employer acquisition proposal with branded PDF export and live RFP chat room.',
        actorName: 'YE Jobs Growth Team',
        actorEmail: 'growth@ye-jobs.marketing-ye.online',
        actorRole: 'tenant_owner',
        severity: 'info',
        snapshotJson: JSON.stringify({ channel: 'email_and_whatsapp', tenant: 'ye-jobs' }),
      },
    ]);
  }

  // 5. Ensure at least one initial automated backup snapshot exists
  const existingBackup = await db.select({ id: eempBackups.id }).from(eempBackups).limit(1);
  if (existingBackup.length === 0) {
    await createBackupSnapshot({
      tenantSlug: '_platform',
      backupType: 'auto_scheduled',
      label: 'Initial Automated Full EEMP Platform Snapshot (7-Day Retention)',
      createdBy: 'EEMP Auto-Scheduler',
    });
  }

  seededOnce = true;
}

// =========================================================================
// 1. UI VISITORS & VIEWERS ANALYZER
// =========================================================================

export async function recordVisitorEvent(input: {
  tenantSlug?: string;
  sessionId: string;
  pageView: string;
  visitorType?: VisitorType;
  deviceType?: DeviceType;
  country?: string;
  city?: string;
  referrer?: string;
  locale?: 'en' | 'ar';
  durationSec?: number;
  converted?: boolean;
}): Promise<VisitorEventRecord> {
  await ensureOpsSuiteSeeded();
  const [inserted] = await db
    .insert(eempVisitorEvents)
    .values({
      tenantSlug: (input.tenantSlug || '_platform').trim().slice(0, 64),
      sessionId: input.sessionId.trim().slice(0, 80),
      pageView: input.pageView.trim().slice(0, 80),
      visitorType: input.visitorType || 'public_visitor',
      deviceType: input.deviceType || 'desktop',
      country: (input.country || 'Yemen').trim().slice(0, 64),
      city: (input.city || "Sana'a").trim().slice(0, 64),
      referrer: (input.referrer || 'direct').trim().slice(0, 120),
      locale: input.locale === 'ar' ? 'ar' : 'en',
      durationSec: Math.min(3600, Math.max(1, Math.round(Number(input.durationSec) || 35))),
      converted: Boolean(input.converted),
    })
    .returning();
  return mapVisitorRow(inserted);
}

function buildBreakdown(map: Map<string, number>, total: number, limit = 8): VisitorBreakdownItem[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
}

export async function getVisitorAnalyticsSummary(
  tenantSlug?: string,
  rangeDays = 30
): Promise<VisitorAnalyticsSummary> {
  await ensureOpsSuiteSeeded();
  const cutoff = rangeDays > 0 ? new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000) : null;
  const filterSlug = tenantSlug && tenantSlug !== 'all' ? tenantSlug : null;

  const rows = await db
    .select()
    .from(eempVisitorEvents)
    .where(
      and(
        filterSlug ? eq(eempVisitorEvents.tenantSlug, filterSlug) : undefined,
        cutoff ? gte(eempVisitorEvents.createdAt, cutoff) : undefined
      )
    )
    .orderBy(desc(eempVisitorEvents.createdAt))
    .limit(1500);

  const totalViews = rows.length;
  const sessionSet = new Set<string>();
  let totalDuration = 0;
  let totalConversions = 0;
  let arabicCount = 0;

  const dailyMap = new Map<string, { views: number; sessions: Set<string>; conversions: number }>();
  const pagesMap = new Map<string, number>();
  const devicesMap = new Map<string, number>();
  const countriesMap = new Map<string, number>();
  const referrersMap = new Map<string, number>();
  const typesMap = new Map<string, number>();
  const tenantMap = new Map<string, { views: number; sessions: Set<string>; conversions: number }>();

  // Pre-seed last 7 days so trend chart always has clean continuous days
  const daysToPlot = Math.min(Math.max(rangeDays > 0 ? rangeDays : 14, 7), 14);
  for (let i = daysToPlot - 1; i >= 0; i--) {
    const key = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    dailyMap.set(key, { views: 0, sessions: new Set(), conversions: 0 });
  }

  for (const r of rows) {
    sessionSet.add(r.sessionId);
    totalDuration += r.durationSec;
    if (r.converted) totalConversions += 1;
    if (r.locale === 'ar') arabicCount += 1;

    const dayKey = r.createdAt.toISOString().slice(0, 10);
    const bucket = dailyMap.get(dayKey);
    if (bucket) {
      bucket.views += 1;
      bucket.sessions.add(r.sessionId);
      if (r.converted) bucket.conversions += 1;
    }

    pagesMap.set(r.pageView, (pagesMap.get(r.pageView) || 0) + 1);
    devicesMap.set(r.deviceType, (devicesMap.get(r.deviceType) || 0) + 1);
    countriesMap.set(r.country, (countriesMap.get(r.country) || 0) + 1);
    referrersMap.set(r.referrer || 'direct', (referrersMap.get(r.referrer || 'direct') || 0) + 1);
    typesMap.set(r.visitorType, (typesMap.get(r.visitorType) || 0) + 1);

    const tBucket = tenantMap.get(r.tenantSlug) || { views: 0, sessions: new Set<string>(), conversions: 0 };
    tBucket.views += 1;
    tBucket.sessions.add(r.sessionId);
    if (r.converted) tBucket.conversions += 1;
    tenantMap.set(r.tenantSlug, tBucket);
  }

  const dailySeries: VisitorDailyBucket[] = [...dailyMap.entries()].map(([date, b]) => ({
    date,
    views: b.views,
    uniqueSessions: b.sessions.size,
    conversions: b.conversions,
  }));

  return {
    totalViews,
    uniqueVisitors: sessionSet.size,
    avgDurationSec: totalViews > 0 ? Math.round(totalDuration / totalViews) : 0,
    conversionRatePct: totalViews > 0 ? Math.round((totalConversions / totalViews) * 1000) / 10 : 0,
    totalConversions,
    arabicSharePct: totalViews > 0 ? Math.round((arabicCount / totalViews) * 100) : 0,
    dailySeries,
    topPages: buildBreakdown(pagesMap, totalViews, 8),
    byDevice: buildBreakdown(devicesMap, totalViews, 4),
    byCountry: buildBreakdown(countriesMap, totalViews, 8),
    byReferrer: buildBreakdown(referrersMap, totalViews, 8),
    byVisitorType: buildBreakdown(typesMap, totalViews, 5),
    byTenant: [...tenantMap.entries()]
      .map(([slug, b]) => ({
        tenantSlug: slug,
        views: b.views,
        uniqueVisitors: b.sessions.size,
        conversions: b.conversions,
      }))
      .sort((a, b) => b.views - a.views),
    recentEvents: rows.slice(0, 40).map(mapVisitorRow),
  };
}

// =========================================================================
// 2. HISTORY & RECORDS SYSTEM
// =========================================================================

export async function recordHistoryEntry(input: {
  tenantSlug?: string;
  module: string;
  actionType: HistoryActionType;
  entityType: string;
  entityId?: string;
  title: string;
  summary?: string;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  severity?: HistorySeverity;
  snapshot?: Record<string, unknown>;
}): Promise<HistoryRecordItem> {
  await ensureOpsSuiteSeeded();
  const [inserted] = await db
    .insert(eempHistoryRecords)
    .values({
      recordCode: genCode('HIS'),
      tenantSlug: (input.tenantSlug || '_platform').trim().slice(0, 64),
      module: input.module.trim().slice(0, 64),
      actionType: input.actionType,
      entityType: input.entityType.trim().slice(0, 64),
      entityId: (input.entityId || '').trim().slice(0, 80),
      title: input.title.trim().slice(0, 200),
      summary: (input.summary || '').trim().slice(0, 1200),
      actorName: (input.actorName || 'EEMP User').trim().slice(0, 120),
      actorEmail: (input.actorEmail || '').trim().slice(0, 160),
      actorRole: (input.actorRole || 'admin').trim().slice(0, 48),
      severity: input.severity || 'info',
      snapshotJson: JSON.stringify(input.snapshot || {}).slice(0, 12000),
    })
    .returning();
  return mapHistoryRow(inserted);
}

export async function listHistoryRecords(tenantSlug?: string, limit = 150): Promise<HistoryRecordItem[]> {
  await ensureOpsSuiteSeeded();
  const filterSlug = tenantSlug && tenantSlug !== 'all' ? tenantSlug : null;
  const rows = await db
    .select()
    .from(eempHistoryRecords)
    .where(filterSlug ? eq(eempHistoryRecords.tenantSlug, filterSlug) : undefined)
    .orderBy(desc(eempHistoryRecords.createdAt))
    .limit(limit);
  return rows.map(mapHistoryRow);
}

// =========================================================================
// 3. AUTOMATIC & MANUAL BACKUP SYSTEM WITH STRICT 7-DAY (1-WEEK) CLEANER
// =========================================================================

export async function runBackupSevenDayCleaner(): Promise<{ purgedCount: number; sweptAt: string }> {
  const now = new Date();
  const oneWeekAgo = new Date(now.getTime() - ONE_WEEK_MS);

  const deleted = await db
    .delete(eempBackups)
    .where(or(lt(eempBackups.expiresAt, now), lt(eempBackups.createdAt, oneWeekAgo)))
    .returning({ id: eempBackups.id, backupCode: eempBackups.backupCode, tenantSlug: eempBackups.tenantSlug });

  const purgedCount = deleted.length;
  lastSweptAtIso = now.toISOString();
  lastSweepPurgedTotal = purgedCount;

  await db
    .update(eempBackupPolicies)
    .set({
      lastCleanupAt: now,
      lastPurgedCount: purgedCount,
      updatedAt: now,
    });

  if (purgedCount > 0) {
    await db.insert(eempHistoryRecords).values({
      recordCode: genCode('HIS'),
      tenantSlug: '_platform',
      module: 'backups',
      actionType: 'delete',
      entityType: 'backup_retention_cleaner',
      entityId: '7_day_cleaner',
      title: `1-Week Backup Cleaner Purged ${purgedCount} Expired Snapshot(s)`,
      summary: `Automatic 7-day retention sweep removed expired backup codes: ${deleted.map((d) => d.backupCode).join(', ')}.`,
      actorName: 'EEMP 7-Day Cleaner',
      actorEmail: 'scheduler@marketing-ye.online',
      actorRole: 'system',
      severity: 'info',
      snapshotJson: JSON.stringify({ purgedCount, purgedCodes: deleted.map((d) => d.backupCode) }),
    });
  }

  return { purgedCount, sweptAt: lastSweptAtIso };
}

export async function createBackupSnapshot(input: {
  tenantSlug?: string;
  backupType: BackupType;
  label?: string;
  createdBy?: string;
}): Promise<BackupRecordItem> {
  const scope = (input.tenantSlug || '_platform').trim().slice(0, 64);
  const isFullPlatform = scope === '_platform' || scope === 'all';

  // Gather live PostgreSQL records for this scope
  const [tenants, users, channels, webhooks, docs, proposals, contracts, locations, templates, history] =
    await Promise.all([
      isFullPlatform
        ? db.select().from(eempTenants)
        : db.select().from(eempTenants).where(eq(eempTenants.slug, scope)),
      isFullPlatform
        ? db.select().from(eempUsers)
        : db.select().from(eempUsers).where(eq(eempUsers.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempCommChannels)
        : db.select().from(eempCommChannels).where(eq(eempCommChannels.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempWebhooks)
        : db.select().from(eempWebhooks).where(eq(eempWebhooks.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempDocuments)
        : db.select().from(eempDocuments).where(eq(eempDocuments.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempProposals)
        : db.select().from(eempProposals).where(eq(eempProposals.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempContracts)
        : db.select().from(eempContracts).where(eq(eempContracts.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempLocations)
        : db.select().from(eempLocations).where(eq(eempLocations.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempAiTemplates)
        : db.select().from(eempAiTemplates).where(eq(eempAiTemplates.tenantSlug, scope)),
      isFullPlatform
        ? db.select().from(eempHistoryRecords).orderBy(desc(eempHistoryRecords.createdAt)).limit(200)
        : db
            .select()
            .from(eempHistoryRecords)
            .where(eq(eempHistoryRecords.tenantSlug, scope))
            .orderBy(desc(eempHistoryRecords.createdAt))
            .limit(200),
    ]);

  const payloadObj = {
    schemaVersion: 'eemp_pg_v2',
    scope: isFullPlatform ? '_platform' : scope,
    capturedAt: new Date().toISOString(),
    retentionDays: ONE_WEEK_DAYS,
    data: {
      tenants,
      users,
      channels,
      webhooks: webhooks.map((w) => ({ ...w, signingSecretHash: '[REDACTED]' })),
      documents: docs,
      proposals,
      contracts,
      locations,
      templates,
      history,
    },
  };

  const payloadJson = JSON.stringify(payloadObj);
  const sizeBytes = Buffer.byteLength(payloadJson, 'utf8');
  const checksumSha256 = crypto.createHash('sha256').update(payloadJson).digest('hex');

  const recordCounts: Record<string, number> = {
    tenants: tenants.length,
    users: users.length,
    channels: channels.length,
    webhooks: webhooks.length,
    documents: docs.length,
    proposals: proposals.length,
    contracts: contracts.length,
    locations: locations.length,
    templates: templates.length,
    history: history.length,
  };

  const tablesIncluded = Object.keys(recordCounts);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ONE_WEEK_MS);
  const backupCode = genCode('BKP');
  const defaultLabel =
    input.backupType === 'auto_scheduled'
      ? `Scheduled Auto-Backup (${isFullPlatform ? 'Full EEMP Platform' : scope})`
      : input.backupType === 'pre_restore'
      ? `Pre-Restore Safety Snapshot (${isFullPlatform ? 'Full EEMP Platform' : scope})`
      : `Manual Backup (${isFullPlatform ? 'Full EEMP Platform' : scope})`;

  const [inserted] = await db
    .insert(eempBackups)
    .values({
      backupCode,
      tenantSlug: isFullPlatform ? '_platform' : scope,
      backupType: input.backupType,
      label: (input.label || defaultLabel).trim().slice(0, 180),
      tablesIncludedJson: JSON.stringify(tablesIncluded),
      recordCountsJson: JSON.stringify(recordCounts),
      sizeBytes,
      checksumSha256,
      payloadJson,
      status: 'active',
      createdBy: (input.createdBy || 'EEMP Operator').trim().slice(0, 120),
      expiresAt,
    })
    .returning();

  // Record in history table (avoid recursion if called during initial seed before history check)
  await db.insert(eempHistoryRecords).values({
    recordCode: genCode('HIS'),
    tenantSlug: isFullPlatform ? '_platform' : scope,
    module: 'backups',
    actionType: 'backup',
    entityType: 'backup_snapshot',
    entityId: backupCode,
    title: `${input.backupType === 'auto_scheduled' ? 'Automatic' : 'Manual'} Backup Created: ${backupCode}`,
    summary: `Captured ${Object.values(recordCounts).reduce((a, b) => a + b, 0)} PostgreSQL rows (${Math.round(sizeBytes / 1024)} KB). Auto-expires in 7 days.`,
    actorName: input.createdBy || 'EEMP Scheduler',
    actorEmail: '',
    actorRole: input.backupType === 'auto_scheduled' ? 'system' : 'admin',
    severity: 'info',
    snapshotJson: JSON.stringify({ backupCode, checksumSha256: checksumSha256.slice(0, 16), recordCounts }),
  });

  return mapBackupRow(inserted);
}

export async function runAutoBackupCheckIfDue(): Promise<number> {
  await ensureOpsSuiteSeeded();
  await runBackupSevenDayCleaner();

  const policies = await db
    .select()
    .from(eempBackupPolicies)
    .where(eq(eempBackupPolicies.autoEnabled, true));

  let createdCount = 0;
  const now = Date.now();
  for (const policy of policies) {
    const intervalMs = Math.max(1, policy.intervalHours) * 60 * 60 * 1000;
    const lastMs = policy.lastAutoBackupAt ? policy.lastAutoBackupAt.getTime() : 0;
    if (now - lastMs >= intervalMs) {
      await createBackupSnapshot({
        tenantSlug: policy.tenantSlug,
        backupType: 'auto_scheduled',
        label: `Auto-Scheduled Snapshot (${policy.tenantSlug === '_platform' ? 'Full EEMP' : policy.tenantSlug})`,
        createdBy: 'EEMP Auto-Scheduler',
      });
      await db
        .update(eempBackupPolicies)
        .set({ lastAutoBackupAt: new Date(now), updatedAt: new Date(now) })
        .where(eq(eempBackupPolicies.id, policy.id));
      createdCount += 1;
    }
  }
  return createdCount;
}

export async function upsertBackupPolicy(input: {
  tenantSlug: string;
  autoEnabled: boolean;
  intervalHours: number;
}): Promise<BackupPolicyConfig> {
  await ensureOpsSuiteSeeded();
  const slug = (input.tenantSlug || '_platform').trim().slice(0, 64);
  const safeHours = [6, 12, 24].includes(Number(input.intervalHours)) ? Number(input.intervalHours) : 24;

  const existing = await db
    .select()
    .from(eempBackupPolicies)
    .where(eq(eempBackupPolicies.tenantSlug, slug))
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(eempBackupPolicies)
      .set({
        autoEnabled: Boolean(input.autoEnabled),
        intervalHours: safeHours,
        retentionDays: ONE_WEEK_DAYS, // Enforce 1-week cleaner policy
        updatedAt: new Date(),
      })
      .where(eq(eempBackupPolicies.id, existing[0].id))
      .returning();
    return mapPolicyRow(updated);
  }

  const [created] = await db
    .insert(eempBackupPolicies)
    .values({
      tenantSlug: slug,
      autoEnabled: Boolean(input.autoEnabled),
      intervalHours: safeHours,
      retentionDays: ONE_WEEK_DAYS,
      lastCleanupAt: new Date(),
      lastPurgedCount: 0,
    })
    .returning();
  return mapPolicyRow(created);
}

export async function getBackupPayloadForDownload(
  id: number,
  tenantSlug?: string
): Promise<{
  backup: BackupRecordItem;
  payloadJson: string;
  integrityValid: boolean;
} | null> {
  await ensureOpsSuiteSeeded();
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempBackups.id, id), eq(eempBackups.tenantSlug, tenantSlug))
      : eq(eempBackups.id, id);
  const [row] = await db.select().from(eempBackups).where(cond).limit(1);
  if (!row) return null;
  const computedHash = crypto.createHash('sha256').update(row.payloadJson).digest('hex');
  return {
    backup: mapBackupRow(row),
    payloadJson: row.payloadJson,
    integrityValid: computedHash === row.checksumSha256,
  };
}

export async function restoreBackupSnapshot(
  id: number,
  actorEmail: string
): Promise<{ restoredBackup: BackupRecordItem; safetyBackup: BackupRecordItem; restoredTemplates: number }> {
  await ensureOpsSuiteSeeded();
  const [row] = await db.select().from(eempBackups).where(eq(eempBackups.id, id)).limit(1);
  if (!row) {
    throw new Error('Backup snapshot not found.');
  }
  const computedHash = crypto.createHash('sha256').update(row.payloadJson).digest('hex');
  if (computedHash !== row.checksumSha256) {
    throw new Error('Backup SHA-256 integrity verification failed. Restore aborted.');
  }

  // Always create a pre-restore safety snapshot before touching state
  const safetyBackup = await createBackupSnapshot({
    tenantSlug: row.tenantSlug,
    backupType: 'pre_restore',
    label: `Pre-Restore Safety Snapshot before restoring ${row.backupCode}`,
    createdBy: actorEmail || 'EEMP Admin',
  });

  const parsed = safeJsonParse<{
    data?: {
      templates?: Array<Record<string, unknown>>;
    };
  }>(row.payloadJson, {});

  let restoredTemplates = 0;
  if (Array.isArray(parsed.data?.templates)) {
    for (const t of parsed.data.templates) {
      if (typeof t.templateCode === 'string' && typeof t.titleEn === 'string') {
        const res = await db
          .insert(eempAiTemplates)
          .values({
            templateCode: String(t.templateCode),
            tenantSlug: String(t.tenantSlug || '_platform'),
            generatorType: String(t.generatorType || 'marketing_plan'),
            sector: String(t.sector || 'General Business'),
            titleEn: String(t.titleEn),
            titleAr: String(t.titleAr || t.titleEn),
            descriptionEn: String(t.descriptionEn || ''),
            descriptionAr: String(t.descriptionAr || ''),
            promptPresetEn: String(t.promptPresetEn || ''),
            promptPresetAr: String(t.promptPresetAr || ''),
            configJson: typeof t.configJson === 'string' ? t.configJson : JSON.stringify(t.config || {}),
            tagsJson: typeof t.tagsJson === 'string' ? t.tagsJson : JSON.stringify(t.tags || []),
            usageCount: Number(t.usageCount) || 0,
            isFeatured: Boolean(t.isFeatured),
            isSystem: Boolean(t.isSystem),
            createdBy: String(t.createdBy || 'Restored Backup'),
          })
          .onConflictDoNothing()
          .returning({ id: eempAiTemplates.id });
        if (res.length > 0) restoredTemplates += 1;
      }
    }
  }

  const [updated] = await db
    .update(eempBackups)
    .set({ status: 'restored' })
    .where(eq(eempBackups.id, id))
    .returning();

  await recordHistoryEntry({
    tenantSlug: row.tenantSlug,
    module: 'backups',
    actionType: 'restore',
    entityType: 'backup_snapshot',
    entityId: row.backupCode,
    title: `Verified & Restored Backup ${row.backupCode}`,
    summary: `SHA-256 verified. Created safety snapshot ${safetyBackup.backupCode} and reconciled ${restoredTemplates} missing template record(s).`,
    actorName: actorEmail || 'EEMP Admin',
    actorEmail: actorEmail || '',
    actorRole: 'admin',
    severity: 'warning',
    snapshot: { restoredCode: row.backupCode, safetyCode: safetyBackup.backupCode, restoredTemplates },
  });

  return {
    restoredBackup: mapBackupRow(updated),
    safetyBackup,
    restoredTemplates,
  };
}

export async function deleteBackupById(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempBackups.id, id), eq(eempBackups.tenantSlug, tenantSlug))
      : eq(eempBackups.id, id);
  const deleted = await db
    .delete(eempBackups)
    .where(cond)
    .returning({ id: eempBackups.id });
  return deleted.length > 0;
}

// =========================================================================
// 4. READY AI TEMPLATES LIBRARY (EEMP & PER-TENANT)
// =========================================================================

export async function upsertAiTemplate(input: {
  id?: number;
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
  isFeatured?: boolean;
  createdBy?: string;
}): Promise<AiTemplateItem> {
  await ensureOpsSuiteSeeded();

  if (input.id) {
    const [updated] = await db
      .update(eempAiTemplates)
      .set({
        tenantSlug: input.tenantSlug,
        generatorType: input.generatorType,
        sector: input.sector,
        titleEn: input.titleEn,
        titleAr: input.titleAr,
        descriptionEn: input.descriptionEn,
        descriptionAr: input.descriptionAr,
        promptPresetEn: input.promptPresetEn,
        promptPresetAr: input.promptPresetAr,
        configJson: JSON.stringify(input.config || {}),
        tagsJson: JSON.stringify(input.tags || []),
        isFeatured: Boolean(input.isFeatured),
        updatedAt: new Date(),
      })
      .where(eq(eempAiTemplates.id, input.id))
      .returning();
    if (updated) return mapTemplateRow(updated);
  }

  const [created] = await db
    .insert(eempAiTemplates)
    .values({
      templateCode: genCode('TPL'),
      tenantSlug: input.tenantSlug || '_platform',
      generatorType: input.generatorType,
      sector: input.sector || 'Custom Tenant',
      titleEn: input.titleEn,
      titleAr: input.titleAr || input.titleEn,
      descriptionEn: input.descriptionEn,
      descriptionAr: input.descriptionAr || input.descriptionEn,
      promptPresetEn: input.promptPresetEn,
      promptPresetAr: input.promptPresetAr || input.promptPresetEn,
      configJson: JSON.stringify(input.config || {}),
      tagsJson: JSON.stringify(input.tags || []),
      usageCount: 0,
      isFeatured: Boolean(input.isFeatured),
      isSystem: false,
      createdBy: input.createdBy || 'Tenant Strategist',
    })
    .returning();

  await recordHistoryEntry({
    tenantSlug: created.tenantSlug,
    module: 'templates',
    actionType: 'create',
    entityType: 'ai_template',
    entityId: created.templateCode,
    title: `Saved AI Template: ${created.titleEn}`,
    summary: `Added custom ${created.generatorType} template for ${created.tenantSlug === '_platform' ? 'EEMP Platform' : created.tenantSlug}.`,
    actorName: created.createdBy,
    actorRole: 'admin',
    severity: 'info',
    snapshot: { templateCode: created.templateCode, generatorType: created.generatorType },
  });

  return mapTemplateRow(created);
}

export async function incrementTemplateUsage(id: number): Promise<AiTemplateItem | null> {
  const [updated] = await db
    .update(eempAiTemplates)
    .set({
      usageCount: sql`${eempAiTemplates.usageCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(eempAiTemplates.id, id))
    .returning();
  return updated ? mapTemplateRow(updated) : null;
}

export async function deleteAiTemplate(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempAiTemplates.id, id), eq(eempAiTemplates.tenantSlug, tenantSlug))
      : eq(eempAiTemplates.id, id);
  const deleted = await db
    .delete(eempAiTemplates)
    .where(cond)
    .returning({ id: eempAiTemplates.id });
  return deleted.length > 0;
}

export async function getAiTemplateById(id: number): Promise<AiTemplateItem | null> {
  const [row] = await db.select().from(eempAiTemplates).where(eq(eempAiTemplates.id, id)).limit(1);
  return row ? mapTemplateRow(row) : null;
}

// =========================================================================
// 5. UNIFIED OPS SUITE SNAPSHOT
// =========================================================================

export async function getOpsSuiteSnapshot(
  tenantSlug?: string,
  rangeDays = 30
): Promise<OpsSuiteSnapshot> {
  await ensureOpsSuiteSeeded();
  // Always enforce the 1-week cleaner whenever overview loads
  await runBackupSevenDayCleaner();

  const filterSlug = tenantSlug && tenantSlug !== 'all' ? tenantSlug.trim() : null;

  const [analytics, history, allBackups, allPolicies, allTemplates] = await Promise.all([
    getVisitorAnalyticsSummary(filterSlug || 'all', rangeDays),
    listHistoryRecords(filterSlug || 'all', 120),
    filterSlug
      ? db
          .select()
          .from(eempBackups)
          .where(eq(eempBackups.tenantSlug, filterSlug))
          .orderBy(desc(eempBackups.createdAt))
          .limit(60)
      : db.select().from(eempBackups).orderBy(desc(eempBackups.createdAt)).limit(60),
    filterSlug
      ? db
          .select()
          .from(eempBackupPolicies)
          .where(eq(eempBackupPolicies.tenantSlug, filterSlug))
          .orderBy(eempBackupPolicies.id)
      : db.select().from(eempBackupPolicies).orderBy(eempBackupPolicies.id),
    filterSlug
      ? db
          .select()
          .from(eempAiTemplates)
          .where(or(eq(eempAiTemplates.tenantSlug, filterSlug), eq(eempAiTemplates.tenantSlug, '_platform')))
          .orderBy(desc(eempAiTemplates.isFeatured), desc(eempAiTemplates.usageCount), eempAiTemplates.id)
      : db
          .select()
          .from(eempAiTemplates)
          .orderBy(desc(eempAiTemplates.isFeatured), desc(eempAiTemplates.usageCount), eempAiTemplates.id),
  ]);

  return {
    analytics,
    history,
    backups: allBackups.map(mapBackupRow),
    backupPolicies: allPolicies.map(mapPolicyRow),
    templates: allTemplates.map(mapTemplateRow),
    cleanerMeta: {
      retentionDays: ONE_WEEK_DAYS,
      lastSweepAt: lastSweptAtIso,
      totalPurgedLastSweep: lastSweepPurgedTotal,
    },
    updatedAtMs: Date.now(),
  };
}
