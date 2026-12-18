import crypto from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  eempCommChannels,
  eempCommMessages,
  eempDocuments,
  eempTenants,
  eempUsers,
  eempWebhookDeliveries,
  eempWebhooks,
} from './schema.ts';
import type {
  CommChannelConfig,
  CommChannelType,
  CommMessageLog,
  PlatformDocumentRecord,
  PlatformOpsSnapshot,
  PlatformTenantRecord,
  PlatformUserProfile,
  PlatformWebhookDelivery,
  PlatformWebhookEndpoint,
  TenantUserRole,
  UserRolePermissions,
  WebhookEventType,
} from '../types/platformOps.ts';

export const PRODUCTION_DOMAIN =
  (process.env['EEMP_PRODUCTION_DOMAIN'] || 'marketing-ye.online')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '') || 'marketing-ye.online';

const SAFE_SLUG_RE = /^[a-z0-9_]{2,32}$/;

export function sanitizeTenantSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : 'tenant_eemp';
}

export function buildSchemaName(slug: string): string {
  const safe = sanitizeTenantSlug(slug);
  return `tenant_${safe}`;
}

export function defaultPermissionsForRole(role: TenantUserRole): UserRolePermissions {
  switch (role) {
    case 'super_admin':
      return {
        canManageUsers: true,
        canManageChannels: true,
        canManageWebhooks: true,
        canManageDomains: true,
        canImportExportDocs: true,
        canViewAccounting: true,
        canLaunchCampaigns: true,
      };
    case 'tenant_owner':
      return {
        canManageUsers: true,
        canManageChannels: true,
        canManageWebhooks: true,
        canManageDomains: true,
        canImportExportDocs: true,
        canViewAccounting: true,
        canLaunchCampaigns: true,
      };
    case 'marketing_manager':
      return {
        canManageUsers: false,
        canManageChannels: true,
        canManageWebhooks: false,
        canManageDomains: false,
        canImportExportDocs: true,
        canViewAccounting: false,
        canLaunchCampaigns: true,
      };
    case 'finance_officer':
      return {
        canManageUsers: false,
        canManageChannels: false,
        canManageWebhooks: false,
        canManageDomains: false,
        canImportExportDocs: true,
        canViewAccounting: true,
        canLaunchCampaigns: false,
      };
    case 'support_agent':
      return {
        canManageUsers: false,
        canManageChannels: true,
        canManageWebhooks: false,
        canManageDomains: false,
        canImportExportDocs: true,
        canViewAccounting: false,
        canLaunchCampaigns: false,
      };
    default:
      return {
        canManageUsers: false,
        canManageChannels: false,
        canManageWebhooks: false,
        canManageDomains: false,
        canImportExportDocs: false,
        canViewAccounting: false,
        canLaunchCampaigns: false,
      };
  }
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function provisionIsolatedTenantSchema(slug: string): Promise<{
  schemaName: string;
  physicalSchemaCreated: boolean;
}> {
  const safeSlug = sanitizeTenantSlug(slug);
  if (!SAFE_SLUG_RE.test(safeSlug)) {
    throw new Error('Invalid workspace identifier.');
  }
  const schemaName = `tenant_${safeSlug}`;
  let physicalSchemaCreated = false;

  try {
    // Identifier is strictly validated against ^[a-z0-9_]{2,32}$ before quoting
    await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "${schemaName}"."tenant_records" (
        id SERIAL PRIMARY KEY,
        record_type TEXT NOT NULL,
        title TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_by TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "${schemaName}"."tenant_contacts" (
        id SERIAL PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        segment TEXT NOT NULL DEFAULT 'general',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    physicalSchemaCreated = true;
  } catch (err) {
    // In Cloud Run runtime with restricted DDL role, logical tenant_slug isolation stays enforced
    console.warn(`Schema DDL fallback for ${schemaName}:`, err instanceof Error ? err.message : err);
  }

  return { schemaName, physicalSchemaCreated };
}

let seededOnce = false;

export async function ensurePlatformSeeded(): Promise<void> {
  if (seededOnce) return;
  try {
    const existingTenants = await db.select().from(eempTenants).limit(1);
    if (existingTenants.length === 0) {
      const initialTenants = [
        {
          slug: 'oxengl',
          nameEn: 'OxEngl Academy',
          nameAr: 'أكاديمية أوكس إنجل',
          pgSchemaName: 'tenant_oxengl',
          planTier: 'enterprise',
          primarySubdomain: `oxengl.${PRODUCTION_DOMAIN}`,
          customDomain: 'studio.oxengl.com',
          customDomainVerified: true,
        },
        {
          slug: 'ye_jobs',
          nameEn: 'YE-Jobs Portal',
          nameAr: 'بوابة يمن جوبز',
          pgSchemaName: 'tenant_ye_jobs',
          planTier: 'growth',
          primarySubdomain: `ye-jobs.${PRODUCTION_DOMAIN}`,
          customDomain: '',
          customDomainVerified: false,
        },
        {
          slug: 'madavision',
          nameEn: 'MadaVision Systems',
          nameAr: 'مدى فيجن للأنظمة',
          pgSchemaName: 'tenant_madavision',
          planTier: 'enterprise',
          primarySubdomain: `madavision.${PRODUCTION_DOMAIN}`,
          customDomain: 'marketing.madavision.com',
          customDomainVerified: true,
        },
      ];

      for (const t of initialTenants) {
        const schemaResult = await provisionIsolatedTenantSchema(t.slug);
        await db
          .insert(eempTenants)
          .values({
            ...t,
            pgSchemaName: schemaResult.schemaName,
            schemaProvisioned: schemaResult.physicalSchemaCreated,
          })
          .onConflictDoNothing();
      }
    }

    const existingUsers = await db.select().from(eempUsers).limit(1);
    if (existingUsers.length === 0) {
      await db
        .insert(eempUsers)
        .values([
          {
            uid: 'eemp_super_admin_root',
            tenantSlug: '_platform',
            email: 'awadh.a.1987@gmail.com',
            fullName: 'Awadh Al-Mansoor',
            role: 'super_admin',
            status: 'active',
            phone: '+967770000101',
            whatsapp: '+967770000101',
            jobTitle: 'Founder & Chief Growth Architect',
            department: 'Executive Operations',
            locale: 'en',
            mfaEnabled: true,
            permissionsJson: JSON.stringify(defaultPermissionsForRole('super_admin')),
          },
          {
            uid: 'eemp_oxengl_owner',
            tenantSlug: 'oxengl',
            email: 'director@oxengl.com',
            fullName: 'Nadia Al-Harbi',
            role: 'tenant_owner',
            status: 'active',
            phone: '+966551204400',
            whatsapp: '+966551204400',
            jobTitle: 'Agency Growth Director',
            department: 'Growth & Admissions',
            locale: 'ar',
            mfaEnabled: true,
            permissionsJson: JSON.stringify(defaultPermissionsForRole('tenant_owner')),
          },
          {
            uid: 'eemp_yejobs_mgr',
            tenantSlug: 'ye_jobs',
            email: 'campaigns@ye-jobs.com',
            fullName: 'Tariq Al-Khatib',
            role: 'marketing_manager',
            status: 'active',
            phone: '+967733880120',
            whatsapp: '+967733880120',
            jobTitle: 'Lead Campaign Strategist',
            department: 'Paid Acquisition',
            locale: 'ar',
            mfaEnabled: false,
            permissionsJson: JSON.stringify(defaultPermissionsForRole('marketing_manager')),
          },
          {
            uid: 'eemp_finance_ctrl',
            tenantSlug: '_platform',
            email: 'finance@marketing-ye.online',
            fullName: 'Reem Al-Ghamdi',
            role: 'finance_officer',
            status: 'active',
            phone: '+966509981122',
            whatsapp: '+966509981122',
            jobTitle: 'Financial Controller',
            department: 'Accounting & Billing',
            locale: 'en',
            mfaEnabled: true,
            permissionsJson: JSON.stringify(defaultPermissionsForRole('finance_officer')),
          },
        ])
        .onConflictDoNothing();
    }

    const existingChannels = await db.select().from(eempCommChannels).limit(1);
    if (existingChannels.length === 0) {
      await db.insert(eempCommChannels).values([
        {
          tenantSlug: '_platform',
          channelType: 'email',
          provider: 'EEMP Enterprise SMTP / Resend',
          displayName: 'EEMP Transactional & Campaign Mail',
          senderIdentity: `hello@${PRODUCTION_DOMAIN}`,
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/email`,
          isEnabled: true,
          dailyQuota: 25000,
          usedToday: 412,
          configJson: JSON.stringify({ dkimVerified: true, spfVerified: true, region: 'eu-west' }),
        },
        {
          tenantSlug: '_platform',
          channelType: 'whatsapp',
          provider: 'Meta WhatsApp Business Cloud',
          displayName: 'EEMP Official WhatsApp Desk',
          senderIdentity: '+967770000101',
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/whatsapp`,
          isEnabled: true,
          dailyQuota: 10000,
          usedToday: 186,
          configJson: JSON.stringify({ templateApproval: 'verified', autoConciergeReply: true }),
        },
        {
          tenantSlug: '_platform',
          channelType: 'sms',
          provider: 'MENA Direct SMS Gateway',
          displayName: 'EEMP OTP & Campaign SMS',
          senderIdentity: 'EEMP-STUDIO',
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/sms`,
          isEnabled: true,
          dailyQuota: 15000,
          usedToday: 94,
          configJson: JSON.stringify({ unicodeArabic: true, senderIdApproved: true }),
        },
        {
          tenantSlug: '_platform',
          channelType: 'phone',
          provider: 'Cloud SIP / Voice AI Trunk',
          displayName: 'EEMP Voice & Mobile Callback Line',
          senderIdentity: '+967-1-440-880',
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/voice`,
          isEnabled: true,
          dailyQuota: 2000,
          usedToday: 29,
          configJson: JSON.stringify({ callRecording: true, aiVoiceRouting: true }),
        },
        {
          tenantSlug: 'oxengl',
          channelType: 'whatsapp',
          provider: 'Meta WhatsApp Business Cloud',
          displayName: 'OxEngl Admissions WhatsApp',
          senderIdentity: '+966551204400',
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/oxengl/whatsapp`,
          isEnabled: true,
          dailyQuota: 5000,
          usedToday: 74,
          configJson: JSON.stringify({ isolatedTenantQueue: true }),
        },
        {
          tenantSlug: 'oxengl',
          channelType: 'email',
          provider: 'Workspace DKIM Mail Relay',
          displayName: 'OxEngl Branded Email',
          senderIdentity: 'admissions@oxengl.com',
          webhookCallbackUrl: `https://webhooks.${PRODUCTION_DOMAIN}/inbound/oxengl/email`,
          isEnabled: true,
          dailyQuota: 10000,
          usedToday: 158,
          configJson: JSON.stringify({ dkimVerified: true }),
        },
      ]);
    }

    const existingWebhooks = await db.select().from(eempWebhooks).limit(1);
    if (existingWebhooks.length === 0) {
      const seedSecret = `whsec_eemp_${crypto.randomBytes(12).toString('hex')}`;
      const secretHash = crypto.createHash('sha256').update(seedSecret).digest('hex');
      await db.insert(eempWebhooks).values([
        {
          tenantSlug: '_platform',
          name: 'EEMP Core Billing & CRM Sync',
          targetUrl: `https://webhooks.${PRODUCTION_DOMAIN}/events/core-crm`,
          eventsJson: JSON.stringify([
            'client.registered',
            'invoice.paid',
            'domain.verified',
            'document.exported',
          ]),
          signingSecretHash: secretHash,
          secretPrefix: seedSecret.slice(0, 14),
          isActive: true,
          retryPolicy: 'exponential_3',
          lastStatusCode: 200,
          lastTriggeredAt: new Date(),
        },
      ]);
    }

    seededOnce = true;
  } catch (error) {
    console.error('Platform seed error:', error);
    throw new Error('Unable to initialize platform database records.', { cause: error });
  }
}

export async function getPlatformSnapshot(tenantFilter?: string): Promise<PlatformOpsSnapshot> {
  try {
    await ensurePlatformSeeded();

    const scopedSlug = tenantFilter && tenantFilter !== 'all' ? tenantFilter.trim() : null;

    const tenantsRows = scopedSlug
      ? await db
          .select()
          .from(eempTenants)
          .where(eq(eempTenants.slug, scopedSlug))
          .orderBy(desc(eempTenants.createdAt))
      : await db.select().from(eempTenants).orderBy(desc(eempTenants.createdAt));

    const usersRows = scopedSlug
      ? await db
          .select()
          .from(eempUsers)
          .where(eq(eempUsers.tenantSlug, scopedSlug))
          .orderBy(desc(eempUsers.createdAt))
      : await db.select().from(eempUsers).orderBy(desc(eempUsers.createdAt));

    const channelsRows = scopedSlug
      ? await db
          .select()
          .from(eempCommChannels)
          .where(eq(eempCommChannels.tenantSlug, scopedSlug))
          .orderBy(eempCommChannels.tenantSlug, eempCommChannels.channelType)
      : await db
          .select()
          .from(eempCommChannels)
          .orderBy(eempCommChannels.tenantSlug, eempCommChannels.channelType);

    const messagesRows = scopedSlug
      ? await db
          .select()
          .from(eempCommMessages)
          .where(eq(eempCommMessages.tenantSlug, scopedSlug))
          .orderBy(desc(eempCommMessages.createdAt))
          .limit(80)
      : await db
          .select()
          .from(eempCommMessages)
          .orderBy(desc(eempCommMessages.createdAt))
          .limit(80);

    const webhooksRows = scopedSlug
      ? await db
          .select()
          .from(eempWebhooks)
          .where(eq(eempWebhooks.tenantSlug, scopedSlug))
          .orderBy(desc(eempWebhooks.createdAt))
      : await db.select().from(eempWebhooks).orderBy(desc(eempWebhooks.createdAt));

    const deliveriesRows = scopedSlug
      ? await db
          .select()
          .from(eempWebhookDeliveries)
          .where(eq(eempWebhookDeliveries.tenantSlug, scopedSlug))
          .orderBy(desc(eempWebhookDeliveries.createdAt))
          .limit(60)
      : await db
          .select()
          .from(eempWebhookDeliveries)
          .orderBy(desc(eempWebhookDeliveries.createdAt))
          .limit(60);

    const docsRows = scopedSlug
      ? await db
          .select()
          .from(eempDocuments)
          .where(eq(eempDocuments.tenantSlug, scopedSlug))
          .orderBy(desc(eempDocuments.createdAt))
          .limit(60)
      : await db.select().from(eempDocuments).orderBy(desc(eempDocuments.createdAt)).limit(60);

    const tenants: PlatformTenantRecord[] = tenantsRows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameEn: r.nameEn,
      nameAr: r.nameAr,
      pgSchemaName: r.pgSchemaName,
      isolationMode: r.isolationMode,
      schemaProvisioned: r.schemaProvisioned,
      planTier: r.planTier,
      primarySubdomain: r.primarySubdomain,
      customDomain: r.customDomain,
      customDomainVerified: r.customDomainVerified,
      sslStatus: r.sslStatus,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    const users: PlatformUserProfile[] = usersRows.map((u) => {
      const role = u.role as TenantUserRole;
      return {
        id: u.id,
        uid: u.uid,
        tenantSlug: u.tenantSlug,
        email: u.email,
        fullName: u.fullName,
        role,
        status: u.status as 'active' | 'invited' | 'suspended',
        phone: u.phone,
        whatsapp: u.whatsapp,
        jobTitle: u.jobTitle,
        department: u.department,
        locale: (u.locale === 'ar' ? 'ar' : 'en') as 'en' | 'ar',
        avatarUrl: u.avatarUrl,
        mfaEnabled: u.mfaEnabled,
        permissions: safeJsonParse<UserRolePermissions>(
          u.permissionsJson,
          defaultPermissionsForRole(role)
        ),
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    });

    const channels: CommChannelConfig[] = channelsRows.map((c) => ({
      id: c.id,
      tenantSlug: c.tenantSlug,
      channelType: c.channelType as CommChannelType,
      provider: c.provider,
      displayName: c.displayName,
      senderIdentity: c.senderIdentity,
      webhookCallbackUrl: c.webhookCallbackUrl,
      isEnabled: c.isEnabled,
      dailyQuota: c.dailyQuota,
      usedToday: c.usedToday,
      config: safeJsonParse<Record<string, string | boolean | number>>(c.configJson, {}),
      updatedAt: c.updatedAt.toISOString(),
    }));

    const messages: CommMessageLog[] = messagesRows.map((m) => ({
      id: m.id,
      tenantSlug: m.tenantSlug,
      channelType: m.channelType as CommChannelType,
      direction: m.direction === 'inbound' ? 'inbound' : 'outbound',
      recipient: m.recipient,
      subject: m.subject,
      body: m.body,
      status: m.status as CommMessageLog['status'],
      providerRef: m.providerRef,
      sentByEmail: m.sentByEmail,
      createdAt: m.createdAt.toISOString(),
    }));

    const webhooks: PlatformWebhookEndpoint[] = webhooksRows.map((w) => ({
      id: w.id,
      tenantSlug: w.tenantSlug,
      name: w.name,
      targetUrl: w.targetUrl,
      events: safeJsonParse<WebhookEventType[]>(w.eventsJson, []),
      secretPrefix: w.secretPrefix,
      isActive: w.isActive,
      retryPolicy: (w.retryPolicy as PlatformWebhookEndpoint['retryPolicy']) || 'exponential_3',
      lastStatusCode: w.lastStatusCode ?? null,
      lastTriggeredAt: w.lastTriggeredAt ? w.lastTriggeredAt.toISOString() : null,
      createdAt: w.createdAt.toISOString(),
    }));

    const deliveries: PlatformWebhookDelivery[] = deliveriesRows.map((d) => ({
      id: d.id,
      webhookId: d.webhookId,
      tenantSlug: d.tenantSlug,
      eventType: d.eventType,
      payloadJson: d.payloadJson,
      responseStatus: d.responseStatus ?? null,
      durationMs: d.durationMs,
      success: d.success,
      errorMessage: d.errorMessage,
      createdAt: d.createdAt.toISOString(),
    }));

    const documents: PlatformDocumentRecord[] = docsRows.map((d) => ({
      id: d.id,
      tenantSlug: d.tenantSlug,
      title: d.title,
      docType: d.docType as PlatformDocumentRecord['docType'],
      direction: d.direction as PlatformDocumentRecord['direction'],
      category: d.category as PlatformDocumentRecord['category'],
      rowCount: d.rowCount,
      fileSizeBytes: d.fileSizeBytes,
      summary: safeJsonParse<Record<string, unknown>>(d.summaryJson, {}),
      createdBy: d.createdBy,
      createdAt: d.createdAt.toISOString(),
    }));

    return {
      production: {
        productionDomain: PRODUCTION_DOMAIN,
        productionUrl: `https://${PRODUCTION_DOMAIN}`,
        inboundWebhookBase: `https://webhooks.${PRODUCTION_DOMAIN}`,
        subdomains: [
          {
            hostname: `app.${PRODUCTION_DOMAIN}`,
            roleEn: 'Core SaaS Studio & Agency Workspaces',
            roleAr: 'منصة الاستوديو ومساحات المنشآت',
            ssl: 'TLS 1.3 Active',
          },
          {
            hostname: `api.${PRODUCTION_DOMAIN}`,
            roleEn: 'REST API, AI Concierge & Auth Gateway',
            roleAr: 'واجهة البرمجة وخدمة العملاء الذكية',
            ssl: 'TLS 1.3 Active',
          },
          {
            hostname: `portal.${PRODUCTION_DOMAIN}`,
            roleEn: 'White-Label Client & Sales Portal',
            roleAr: 'بوابة العملاء والمبيعات البيضاء',
            ssl: 'TLS 1.3 Active',
          },
          {
            hostname: `webhooks.${PRODUCTION_DOMAIN}`,
            roleEn: 'HMAC Webhook & Channel Callback Ingress',
            roleAr: 'استقبال وإرسال الويب هوك وقنوات التواصل',
            ssl: 'TLS 1.3 Active',
          },
          {
            hostname: `cdn.${PRODUCTION_DOMAIN}`,
            roleEn: 'Brand Assets, PDF/Excel & Media Delivery',
            roleAr: 'توزيع الهوية والملفات والوسائط',
            ssl: 'TLS 1.3 Active',
          },
          {
            hostname: `docs.${PRODUCTION_DOMAIN}`,
            roleEn: 'Public Academy, Manuals & Visitor Guider',
            roleAr: 'الأكاديمية العامة وأدلة الاستخدام',
            ssl: 'TLS 1.3 Active',
          },
        ],
        databaseEngine: 'PostgreSQL (Cloud SQL)',
        isolationStrategy: 'Dedicated per-tenant schema + tenant-scoped tables',
      },
      tenants,
      users,
      channels,
      messages,
      webhooks,
      deliveries,
      documents,
    };
  } catch (error) {
    console.error('Failed to read platform snapshot:', error);
    throw new Error('Failed to load platform data. Please try again.', { cause: error });
  }
}

export async function upsertTenantInPostgres(input: {
  slug: string;
  nameEn: string;
  nameAr: string;
  planTier?: string;
  customDomain?: string;
}): Promise<PlatformTenantRecord> {
  try {
    const safeSlug = sanitizeTenantSlug(input.slug);
    const { schemaName, physicalSchemaCreated } = await provisionIsolatedTenantSchema(safeSlug);
    const primarySubdomain = `${safeSlug.replace(/_/g, '-')}.${PRODUCTION_DOMAIN}`;
    const customDomain = (input.customDomain || '').trim().toLowerCase();

    const [row] = await db
      .insert(eempTenants)
      .values({
        slug: safeSlug,
        nameEn: input.nameEn.trim().slice(0, 120),
        nameAr: (input.nameAr || input.nameEn).trim().slice(0, 120),
        pgSchemaName: schemaName,
        isolationMode: 'dedicated_schema',
        schemaProvisioned: physicalSchemaCreated,
        planTier: input.planTier || 'growth',
        primarySubdomain,
        customDomain,
        customDomainVerified: false,
        sslStatus: 'active',
        status: 'active',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: eempTenants.slug,
        set: {
          nameEn: input.nameEn.trim().slice(0, 120),
          nameAr: (input.nameAr || input.nameEn).trim().slice(0, 120),
          schemaProvisioned: physicalSchemaCreated,
          planTier: input.planTier || 'growth',
          customDomain,
          updatedAt: new Date(),
        },
      })
      .returning();

    return {
      id: row.id,
      slug: row.slug,
      nameEn: row.nameEn,
      nameAr: row.nameAr,
      pgSchemaName: row.pgSchemaName,
      isolationMode: row.isolationMode,
      schemaProvisioned: row.schemaProvisioned,
      planTier: row.planTier,
      primarySubdomain: row.primarySubdomain,
      customDomain: row.customDomain,
      customDomainVerified: row.customDomainVerified,
      sslStatus: row.sslStatus,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Tenant upsert failed:', error);
    throw new Error('Failed to provision workspace database record.', { cause: error });
  }
}

export async function updateTenantCustomDomain(
  slug: string,
  customDomain: string,
  verified?: boolean
): Promise<void> {
  try {
    const safeSlug = sanitizeTenantSlug(slug);
    await db
      .update(eempTenants)
      .set({
        customDomain: customDomain.trim().toLowerCase(),
        customDomainVerified: verified ?? false,
        sslStatus: customDomain.trim() ? (verified ? 'active' : 'pending_dns') : 'active',
        updatedAt: new Date(),
      })
      .where(eq(eempTenants.slug, safeSlug));
  } catch (error) {
    console.error('Update custom domain failed:', error);
    throw new Error('Unable to save custom domain settings.', { cause: error });
  }
}

export async function upsertCommChannel(input: {
  tenantSlug: string;
  channelType: CommChannelType;
  provider: string;
  displayName: string;
  senderIdentity: string;
  webhookCallbackUrl?: string;
  isEnabled: boolean;
  dailyQuota: number;
  config?: Record<string, string | boolean | number>;
}): Promise<void> {
  try {
    const existing = await db
      .select()
      .from(eempCommChannels)
      .where(
        and(
          eq(eempCommChannels.tenantSlug, input.tenantSlug),
          eq(eempCommChannels.channelType, input.channelType)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(eempCommChannels)
        .set({
          provider: input.provider.trim().slice(0, 120),
          displayName: input.displayName.trim().slice(0, 120),
          senderIdentity: input.senderIdentity.trim().slice(0, 140),
          webhookCallbackUrl: (input.webhookCallbackUrl || '').trim().slice(0, 260),
          isEnabled: input.isEnabled,
          dailyQuota: Math.max(50, Math.min(1000000, Math.round(input.dailyQuota || 5000))),
          configJson: JSON.stringify(input.config || {}),
          updatedAt: new Date(),
        })
        .where(eq(eempCommChannels.id, existing[0].id));
    } else {
      await db.insert(eempCommChannels).values({
        tenantSlug: input.tenantSlug,
        channelType: input.channelType,
        provider: input.provider.trim().slice(0, 120),
        displayName: input.displayName.trim().slice(0, 120),
        senderIdentity: input.senderIdentity.trim().slice(0, 140),
        webhookCallbackUrl: (input.webhookCallbackUrl || '').trim().slice(0, 260),
        isEnabled: input.isEnabled,
        dailyQuota: Math.max(50, Math.min(1000000, Math.round(input.dailyQuota || 5000))),
        usedToday: 0,
        configJson: JSON.stringify(input.config || {}),
        updatedAt: new Date(),
      });
    }
  } catch (error) {
    console.error('Upsert comm channel failed:', error);
    throw new Error('Failed to save communication channel configuration.', { cause: error });
  }
}

export async function recordCommMessage(input: {
  tenantSlug: string;
  channelType: CommChannelType;
  direction?: 'outbound' | 'inbound';
  recipient: string;
  subject?: string;
  body: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed';
  providerRef: string;
  sentByEmail?: string;
}): Promise<number> {
  try {
    const [inserted] = await db
      .insert(eempCommMessages)
      .values({
        tenantSlug: input.tenantSlug,
        channelType: input.channelType,
        direction: input.direction || 'outbound',
        recipient: input.recipient.trim().slice(0, 160),
        subject: (input.subject || '').trim().slice(0, 200),
        body: input.body.trim().slice(0, 4000),
        status: input.status,
        providerRef: input.providerRef.slice(0, 120),
        sentByEmail: (input.sentByEmail || '').trim().slice(0, 160),
      })
      .returning({ id: eempCommMessages.id });

    await db
      .update(eempCommChannels)
      .set({
        usedToday: sql`${eempCommChannels.usedToday} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(eempCommChannels.tenantSlug, input.tenantSlug),
          eq(eempCommChannels.channelType, input.channelType)
        )
      );

    return inserted.id;
  } catch (error) {
    console.error('Record comm message failed:', error);
    throw new Error('Failed to record communication message.', { cause: error });
  }
}

export async function createWebhookRecord(input: {
  tenantSlug: string;
  name: string;
  targetUrl: string;
  events: WebhookEventType[];
  retryPolicy: 'none' | 'linear_2' | 'exponential_3';
}): Promise<{ id: number; plainSecret: string; secretPrefix: string }> {
  try {
    const plainSecret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
    const signingSecretHash = crypto.createHash('sha256').update(plainSecret).digest('hex');
    const secretPrefix = plainSecret.slice(0, 14);

    const [row] = await db
      .insert(eempWebhooks)
      .values({
        tenantSlug: input.tenantSlug,
        name: input.name.trim().slice(0, 120),
        targetUrl: input.targetUrl.trim().slice(0, 400),
        eventsJson: JSON.stringify(input.events),
        signingSecretHash,
        secretPrefix,
        isActive: true,
        retryPolicy: input.retryPolicy,
      })
      .returning({ id: eempWebhooks.id });

    return { id: row.id, plainSecret, secretPrefix };
  } catch (error) {
    console.error('Create webhook failed:', error);
    throw new Error('Failed to create webhook endpoint.', { cause: error });
  }
}

export async function toggleWebhookRecord(
  id: number,
  isActive: boolean,
  tenantSlug?: string
): Promise<void> {
  try {
    const cond =
      tenantSlug && tenantSlug !== 'all'
        ? and(eq(eempWebhooks.id, id), eq(eempWebhooks.tenantSlug, tenantSlug))
        : eq(eempWebhooks.id, id);
    await db.update(eempWebhooks).set({ isActive }).where(cond);
  } catch (error) {
    console.error('Toggle webhook failed:', error);
    throw new Error('Failed to update webhook status.', { cause: error });
  }
}

export async function deleteWebhookRecord(id: number, tenantSlug?: string): Promise<void> {
  try {
    const cond =
      tenantSlug && tenantSlug !== 'all'
        ? and(eq(eempWebhooks.id, id), eq(eempWebhooks.tenantSlug, tenantSlug))
        : eq(eempWebhooks.id, id);
    await db.delete(eempWebhooks).where(cond);
  } catch (error) {
    console.error('Delete webhook failed:', error);
    throw new Error('Failed to remove webhook endpoint.', { cause: error });
  }
}

export async function getWebhookById(id: number, tenantSlug?: string) {
  try {
    const cond =
      tenantSlug && tenantSlug !== 'all'
        ? and(eq(eempWebhooks.id, id), eq(eempWebhooks.tenantSlug, tenantSlug))
        : eq(eempWebhooks.id, id);
    const [row] = await db.select().from(eempWebhooks).where(cond).limit(1);
    return row || null;
  } catch (error) {
    console.error('Get webhook failed:', error);
    throw new Error('Failed to load webhook endpoint.', { cause: error });
  }
}

export async function recordWebhookDelivery(input: {
  webhookId: number;
  tenantSlug: string;
  eventType: string;
  payloadJson: string;
  responseStatus: number | null;
  durationMs: number;
  success: boolean;
  errorMessage: string;
}): Promise<void> {
  try {
    await db.insert(eempWebhookDeliveries).values({
      webhookId: input.webhookId,
      tenantSlug: input.tenantSlug,
      eventType: input.eventType,
      payloadJson: input.payloadJson.slice(0, 4000),
      responseStatus: input.responseStatus,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      success: input.success,
      errorMessage: input.errorMessage.slice(0, 400),
    });

    await db
      .update(eempWebhooks)
      .set({
        lastStatusCode: input.responseStatus,
        lastTriggeredAt: new Date(),
      })
      .where(eq(eempWebhooks.id, input.webhookId));
  } catch (error) {
    console.error('Record webhook delivery failed:', error);
  }
}

export async function upsertTenantUserProfile(input: {
  id?: number;
  uid?: string;
  tenantSlug: string;
  email: string;
  fullName: string;
  role: TenantUserRole;
  status?: 'active' | 'invited' | 'suspended';
  phone?: string;
  whatsapp?: string;
  jobTitle?: string;
  department?: string;
  locale?: 'en' | 'ar';
  avatarUrl?: string;
  mfaEnabled?: boolean;
  permissions?: UserRolePermissions;
}): Promise<void> {
  try {
    const permissions = input.permissions || defaultPermissionsForRole(input.role);
    if (input.id) {
      await db
        .update(eempUsers)
        .set({
          tenantSlug: input.tenantSlug,
          email: input.email.trim().toLowerCase().slice(0, 160),
          fullName: input.fullName.trim().slice(0, 120),
          role: input.role,
          status: input.status || 'active',
          phone: (input.phone || '').trim().slice(0, 40),
          whatsapp: (input.whatsapp || '').trim().slice(0, 40),
          jobTitle: (input.jobTitle || '').trim().slice(0, 120),
          department: (input.department || 'Marketing').trim().slice(0, 80),
          locale: input.locale === 'ar' ? 'ar' : 'en',
          avatarUrl: (input.avatarUrl || '').trim().slice(0, 200000),
          mfaEnabled: Boolean(input.mfaEnabled),
          permissionsJson: JSON.stringify(permissions),
          updatedAt: new Date(),
        })
        .where(eq(eempUsers.id, input.id));
      return;
    }

    const uid =
      (input.uid || '').trim() || `usr_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    await db
      .insert(eempUsers)
      .values({
        uid,
        tenantSlug: input.tenantSlug,
        email: input.email.trim().toLowerCase().slice(0, 160),
        fullName: input.fullName.trim().slice(0, 120),
        role: input.role,
        status: input.status || 'active',
        phone: (input.phone || '').trim().slice(0, 40),
        whatsapp: (input.whatsapp || '').trim().slice(0, 40),
        jobTitle: (input.jobTitle || '').trim().slice(0, 120),
        department: (input.department || 'Marketing').trim().slice(0, 80),
        locale: input.locale === 'ar' ? 'ar' : 'en',
        avatarUrl: (input.avatarUrl || '').trim().slice(0, 200000),
        mfaEnabled: Boolean(input.mfaEnabled),
        permissionsJson: JSON.stringify(permissions),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: eempUsers.uid,
        set: {
          email: input.email.trim().toLowerCase().slice(0, 160),
          fullName: input.fullName.trim().slice(0, 120),
          role: input.role,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Upsert tenant user failed:', error);
    throw new Error('Failed to save user profile.', { cause: error });
  }
}

export async function deleteTenantUser(id: number, tenantSlug?: string): Promise<void> {
  try {
    const cond =
      tenantSlug && tenantSlug !== 'all'
        ? and(eq(eempUsers.id, id), eq(eempUsers.tenantSlug, tenantSlug))
        : eq(eempUsers.id, id);
    await db.delete(eempUsers).where(cond);
  } catch (error) {
    console.error('Delete user failed:', error);
    throw new Error('Failed to remove user account.', { cause: error });
  }
}

export async function createDocumentLog(input: {
  tenantSlug: string;
  title: string;
  docType: 'pdf' | 'excel' | 'csv';
  direction: 'import' | 'export';
  category: PlatformDocumentRecord['category'];
  rowCount: number;
  fileSizeBytes: number;
  summary: Record<string, unknown>;
  createdBy: string;
}): Promise<number> {
  try {
    const [row] = await db
      .insert(eempDocuments)
      .values({
        tenantSlug: input.tenantSlug,
        title: input.title.trim().slice(0, 180),
        docType: input.docType,
        direction: input.direction,
        category: input.category,
        rowCount: Math.max(0, Math.round(input.rowCount || 0)),
        fileSizeBytes: Math.max(0, Math.round(input.fileSizeBytes || 0)),
        summaryJson: JSON.stringify(input.summary || {}),
        createdBy: (input.createdBy || 'EEMP Studio').trim().slice(0, 140),
      })
      .returning({ id: eempDocuments.id });

    return row.id;
  } catch (error) {
    console.error('Create document log failed:', error);
    throw new Error('Failed to record document operation.', { cause: error });
  }
}

export async function deleteDocumentLog(id: number, tenantSlug?: string): Promise<void> {
  try {
    const cond =
      tenantSlug && tenantSlug !== 'all'
        ? and(eq(eempDocuments.id, id), eq(eempDocuments.tenantSlug, tenantSlug))
        : eq(eempDocuments.id, id);
    await db.delete(eempDocuments).where(cond);
  } catch (error) {
    console.error('Delete document log failed:', error);
    throw new Error('Failed to delete document record.', { cause: error });
  }
}
