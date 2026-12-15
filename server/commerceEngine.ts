import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_PAYMENT_METHODS,
  ONE_TIME_PACKAGE_CATALOG,
} from '../src/data/commerceCatalog';
import type {
  AccountingExpenseRecord,
  AccountingInvoice,
  AccountingJournalEntry,
  CommerceAndAccountingSnapshot,
  DomainDnsRecord,
  DomainHierarchyNode,
  DomainNodeRole,
  EngagementModel,
  OneTimeClientProject,
  PaymentMethodId,
  SaasSubscriptionRecord,
} from '../src/types/enterpriseOps';
import type { PublicPortalUser } from './portalAuth';

const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,42}[a-z0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SAAS_MONTHLY_PRICES: Record<'starter' | 'growth' | 'enterprise', number> = {
  starter: 490,
  growth: 1450,
  enterprise: 3200,
};

const ACCOUNT_NAMES = new Map(
  DEFAULT_CHART_OF_ACCOUNTS.map((a) => [a.code, a.nameEn])
);

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function isoDate(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDaysIso(days: number, fromMs = Date.now()): string {
  return new Date(fromMs + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function sanitizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 40);
  if (cleaned.length >= 3) return cleaned;
  return `tenant-${crypto.randomBytes(2).toString('hex')}`;
}

function isSafeHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!HOSTNAME_RE.test(h)) return false;
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h.endsWith('.arpa')
  ) {
    return false;
  }
  return true;
}

function buildTenantSubdomainTree(
  rootDomain: string,
  rootId: string,
  tenantSlug: string,
  tenantNameEn: string,
  tenantNameAr: string,
  now: number,
  verified = true
): DomainHierarchyNode[] {
  const tenantRootId = `dom_tenant_${tenantSlug}`;
  const tenantHost = `${tenantSlug}.${rootDomain}`;
  const verifyToken = `eemp-verify=${crypto
    .createHash('sha256')
    .update(tenantHost)
    .digest('hex')
    .slice(0, 16)}`;

  const nodes: DomainHierarchyNode[] = [
    {
      id: tenantRootId,
      hostname: tenantHost,
      labelEn: `${tenantNameEn} · Tenant Workspace`,
      labelAr: `${tenantNameAr} · مساحة المنشأة`,
      role: 'tenant_root',
      parentId: rootId,
      tenantSlug,
      targetModule: 'studio',
      sslStatus: verified ? 'active' : 'provisioning',
      verifiedAtMs: verified ? now : null,
      isCustom: false,
      dnsRecords: [
        { type: 'CNAME', host: tenantSlug, value: `edge.${rootDomain}`, ttl: '300', verified },
        { type: 'TXT', host: `_eemp.${tenantSlug}`, value: verifyToken, ttl: '300', verified },
      ],
      createdAtMs: now,
    },
    {
      id: `dom_portal_${tenantSlug}`,
      hostname: `portal.${tenantHost}`,
      labelEn: `${tenantNameEn} Client Portal`,
      labelAr: `بوابة عملاء ${tenantNameAr}`,
      role: 'tenant_portal',
      parentId: tenantRootId,
      tenantSlug,
      targetModule: 'portal',
      sslStatus: verified ? 'active' : 'provisioning',
      verifiedAtMs: verified ? now : null,
      isCustom: false,
      dnsRecords: [
        { type: 'CNAME', host: `portal.${tenantSlug}`, value: `portal.${rootDomain}`, ttl: '300', verified },
      ],
      createdAtMs: now,
    },
    {
      id: `dom_campaigns_${tenantSlug}`,
      hostname: `campaigns.${tenantHost}`,
      labelEn: `${tenantNameEn} Campaigns & Funnels`,
      labelAr: `حملات وأقماع ${tenantNameAr}`,
      role: 'tenant_campaigns',
      parentId: tenantRootId,
      tenantSlug,
      targetModule: 'campaigns',
      sslStatus: verified ? 'active' : 'provisioning',
      verifiedAtMs: verified ? now : null,
      isCustom: false,
      dnsRecords: [
        { type: 'CNAME', host: `campaigns.${tenantSlug}`, value: `edge.${rootDomain}`, ttl: '300', verified },
      ],
      createdAtMs: now,
    },
    {
      id: `dom_media_${tenantSlug}`,
      hostname: `media.${tenantHost}`,
      labelEn: `${tenantNameEn} Media & Brand CDN`,
      labelAr: `وسائط وهوية ${tenantNameAr}`,
      role: 'tenant_media',
      parentId: tenantRootId,
      tenantSlug,
      targetModule: 'media',
      sslStatus: verified ? 'active' : 'provisioning',
      verifiedAtMs: verified ? now : null,
      isCustom: false,
      dnsRecords: [
        { type: 'CNAME', host: `media.${tenantSlug}`, value: `cdn.${rootDomain}`, ttl: '300', verified },
      ],
      createdAtMs: now,
    },
    {
      id: `dom_learn_${tenantSlug}`,
      hostname: `learn.${tenantHost}`,
      labelEn: `${tenantNameEn} Academy & Manuals`,
      labelAr: `أكاديمية وأدلة ${tenantNameAr}`,
      role: 'tenant_learning',
      parentId: tenantRootId,
      tenantSlug,
      targetModule: 'concierge',
      sslStatus: verified ? 'active' : 'provisioning',
      verifiedAtMs: verified ? now : null,
      isCustom: false,
      dnsRecords: [
        { type: 'CNAME', host: `learn.${tenantSlug}`, value: `docs.${rootDomain}`, ttl: '300', verified },
      ],
      createdAtMs: now,
    },
  ];

  return nodes;
}

function createInitialSeedSnapshot(): CommerceAndAccountingSnapshot {
  const now = Date.now();
  const rootDomain = 'marketing-ye.online';
  const rootId = 'dom_platform_root';

  const platformDomains: DomainHierarchyNode[] = [
    {
      id: rootId,
      hostname: rootDomain,
      labelEn: 'EEMP Platform Root Domain',
      labelAr: 'النطاق الجذري لمنصة EEMP',
      role: 'platform_root',
      parentId: null,
      tenantSlug: null,
      targetModule: 'home',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [
        { type: 'A', host: '@', value: '34.117.186.192', ttl: '300', verified: true },
        { type: 'TXT', host: '@', value: 'v=spf1 include:_spf.marketing-ye.online ~all', ttl: '300', verified: true },
      ],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_www',
      hostname: `www.${rootDomain}`,
      labelEn: 'Public Showcase & Self-Registration',
      labelAr: 'الواجهة العامة والتسجيل الذاتي',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'home',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'www', value: rootDomain, ttl: '300', verified: true }],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_app',
      hostname: `app.${rootDomain}`,
      labelEn: 'EEMP Multi-Tenant Workspace',
      labelAr: 'مساحة عمل EEMP متعددة المنشآت',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'studio',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'app', value: `edge.${rootDomain}`, ttl: '300', verified: true }],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_portal',
      hostname: `portal.${rootDomain}`,
      labelEn: 'Unified Client & One-Time Portal',
      labelAr: 'بوابة العملاء ومشاريع المرة الواحدة',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'portal',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'portal', value: `edge.${rootDomain}`, ttl: '300', verified: true }],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_pay',
      hostname: `pay.${rootDomain}`,
      labelEn: 'Payments, Checkout & Invoices',
      labelAr: 'المدفوعات والتسجيل والفواتير',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'commerce',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'pay', value: `edge.${rootDomain}`, ttl: '300', verified: true }],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_accounting',
      hostname: `finance.${rootDomain}`,
      labelEn: 'Accounting & Double-Entry Ledger',
      labelAr: 'النظام المحاسبي ودفتر الأستاذ',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'accounting',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'finance', value: `edge.${rootDomain}`, ttl: '300', verified: true }],
      createdAtMs: now,
    },
    {
      id: 'dom_srv_concierge',
      hostname: `care.${rootDomain}`,
      labelEn: 'AI Customer Service & Voice Concierge',
      labelAr: 'خدمة العملاء الذكية والمساعد الصوتي',
      role: 'platform_service',
      parentId: rootId,
      tenantSlug: null,
      targetModule: 'concierge',
      sslStatus: 'active',
      verifiedAtMs: now,
      isCustom: false,
      dnsRecords: [{ type: 'CNAME', host: 'care', value: `edge.${rootDomain}`, ttl: '300', verified: true }],
      createdAtMs: now,
    },
  ];

  const seededTenants = [
    { slug: 'oxengl', en: 'Oxengl Platform', ar: 'منصة أوكسينجل', customHost: 'marketing.oxengl.online' },
    { slug: 'yemen-smart', en: 'Yemen Smart Commerce', ar: 'يمن سمارت للتجارة', customHost: 'growth.yemensmart.net' },
    { slug: 'marib-solar', en: 'Marib Solar Energy', ar: 'مأرب للطاقة الشمسية', customHost: null },
  ];

  const tenantDomains: DomainHierarchyNode[] = [];
  for (const t of seededTenants) {
    tenantDomains.push(
      ...buildTenantSubdomainTree(rootDomain, rootId, t.slug, t.en, t.ar, now, true)
    );
    if (t.customHost) {
      tenantDomains.push({
        id: `dom_custom_${t.slug}`,
        hostname: t.customHost,
        labelEn: `${t.en} Custom Branded Domain`,
        labelAr: `النطاق المخصص لـ ${t.ar}`,
        role: 'custom_domain',
        parentId: `dom_tenant_${t.slug}`,
        tenantSlug: t.slug,
        targetModule: 'portal',
        sslStatus: 'active',
        verifiedAtMs: now,
        isCustom: true,
        dnsRecords: [
          { type: 'CNAME', host: t.customHost.split('.')[0], value: `${t.slug}.${rootDomain}`, ttl: '300', verified: true },
          {
            type: 'TXT',
            host: `_eemp-verify.${t.customHost}`,
            value: `eemp-domain-verify=${t.slug}`,
            ttl: '300',
            verified: true,
          },
        ],
        createdAtMs: now,
      });
    }
  }

  const d1 = addDaysIso(-18, now);
  const d2 = addDaysIso(-9, now);
  const d3 = addDaysIso(-4, now);

  const subscriptions: SaasSubscriptionRecord[] = [
    {
      id: 'sub_seed_oxengl',
      subscriptionCode: 'SUB-2026-1001',
      clientName: 'Tariq Al-Mansoor',
      companyName: 'Oxengl Education Group',
      email: 'billing@oxengl.online',
      whatsapp: '+967771204501',
      tenantSlug: 'oxengl',
      subdomain: `oxengl.${rootDomain}`,
      tierKey: 'growth',
      billingCycle: 'monthly',
      amountUsd: 1450,
      mrrUsd: 1450,
      currency: 'USD',
      paymentMethod: 'card_gateway',
      status: 'active',
      nextBillingDate: addDaysIso(12, now),
      invoiceId: 'inv_seed_1001',
      createdAtMs: now - 18 * 86400_000,
    },
    {
      id: 'sub_seed_yemensmart',
      subscriptionCode: 'SUB-2026-1002',
      clientName: 'Salma Al-Qadi',
      companyName: 'Yemen Smart Commerce',
      email: 'finance@yemensmart.net',
      whatsapp: '+966501122334',
      tenantSlug: 'yemen-smart',
      subdomain: `yemen-smart.${rootDomain}`,
      tierKey: 'enterprise',
      billingCycle: 'monthly',
      amountUsd: 3200,
      mrrUsd: 3200,
      currency: 'SAR',
      paymentMethod: 'mada_apple_pay',
      status: 'active',
      nextBillingDate: addDaysIso(21, now),
      invoiceId: 'inv_seed_1002',
      createdAtMs: now - 9 * 86400_000,
    },
  ];

  const oneTimeProjects: OneTimeClientProject[] = [
    {
      id: 'otp_seed_marib',
      projectCode: 'PRJ-2026-2001',
      clientName: 'Eng. Khalid Al-Haddad',
      companyName: 'Marib Solar Energy Co.',
      email: 'projects@maribsolar.com',
      whatsapp: '+967733445566',
      tenantSlug: 'marib-solar',
      subdomain: `marib-solar.${rootDomain}`,
      packageId: 'otp_launch_campaign',
      packageNameEn: '30-Day Launch Campaign & AI Media Pack',
      packageNameAr: 'حملة إطلاق 30 يوماً وحزمة الميديا الإعلانية',
      totalUsd: 1850,
      paidUsd: 1850,
      currency: 'USD',
      paymentMethod: 'bank_transfer',
      paymentReference: 'KUR-WIRE-884120',
      status: 'in_production',
      milestones: [
        {
          id: 'ms_1',
          titleEn: 'Discovery, Live Audit & Bilingual Strategy',
          titleAr: 'التحليل وفحص الموقع والخطة الثنائية اللغة',
          percentOfTotal: 30,
          status: 'completed',
          dueDate: addDaysIso(-2, now),
        },
        {
          id: 'ms_2',
          titleEn: '12 Campaign Graphics & 2 AI Promo Videos',
          titleAr: '12 تصميماً إعلانياً وفيديوهان ترويجيان',
          percentOfTotal: 45,
          status: 'in_progress',
          dueDate: addDaysIso(3, now),
        },
        {
          id: 'ms_3',
          titleEn: '7-Network Ad Matrix & ZIP Media Handoff',
          titleAr: 'مصفوفة الإعلانات وتسليم حزمة الميديا ZIP',
          percentOfTotal: 25,
          status: 'pending',
          dueDate: addDaysIso(6, now),
        },
      ],
      invoiceId: 'inv_seed_1003',
      createdAtMs: now - 4 * 86400_000,
      updatedAtMs: now - 1 * 86400_000,
    },
  ];

  const invoices: AccountingInvoice[] = [
    {
      id: 'inv_seed_1001',
      invoiceNumber: 'INV-2026-1001',
      engagementModel: 'saas',
      tenantSlug: 'oxengl',
      clientName: 'Tariq Al-Mansoor',
      companyName: 'Oxengl Education Group',
      email: 'billing@oxengl.online',
      currency: 'USD',
      subtotalUsd: 1450,
      taxRatePercent: 0,
      taxAmountUsd: 0,
      totalUsd: 1450,
      paidUsd: 1450,
      status: 'paid',
      paymentMethod: 'card_gateway',
      paymentReference: 'CHK-CARD-918273',
      issuedDate: d1,
      dueDate: d1,
      paidAtMs: now - 18 * 86400_000,
      lineItems: [{ description: 'EEMP Growth Media & Ads (Monthly SaaS)', qty: 1, unitPriceUsd: 1450 }],
      notes: 'Auto-settled via hosted tokenized checkout.',
      createdAtMs: now - 18 * 86400_000,
    },
    {
      id: 'inv_seed_1002',
      invoiceNumber: 'INV-2026-1002',
      engagementModel: 'saas',
      tenantSlug: 'yemen-smart',
      clientName: 'Salma Al-Qadi',
      companyName: 'Yemen Smart Commerce',
      email: 'finance@yemensmart.net',
      currency: 'SAR',
      subtotalUsd: 3200,
      taxRatePercent: 15,
      taxAmountUsd: 480,
      totalUsd: 3680,
      paidUsd: 3680,
      status: 'paid',
      paymentMethod: 'mada_apple_pay',
      paymentReference: 'MADA-GCC-441092',
      issuedDate: d2,
      dueDate: d2,
      paidAtMs: now - 9 * 86400_000,
      lineItems: [{ description: 'EEMP Enterprise Command (Monthly SaaS)', qty: 1, unitPriceUsd: 3200 }],
      notes: 'KSA 15% VAT included and booked to 2100 VAT Payable.',
      createdAtMs: now - 9 * 86400_000,
    },
    {
      id: 'inv_seed_1003',
      invoiceNumber: 'INV-2026-1003',
      engagementModel: 'one_time',
      tenantSlug: 'marib-solar',
      clientName: 'Eng. Khalid Al-Haddad',
      companyName: 'Marib Solar Energy Co.',
      email: 'projects@maribsolar.com',
      currency: 'USD',
      subtotalUsd: 1850,
      taxRatePercent: 0,
      taxAmountUsd: 0,
      totalUsd: 1850,
      paidUsd: 1850,
      status: 'paid',
      paymentMethod: 'bank_transfer',
      paymentReference: 'KUR-WIRE-884120',
      issuedDate: d3,
      dueDate: addDaysIso(10, now),
      paidAtMs: now - 4 * 86400_000,
      lineItems: [{ description: '30-Day Launch Campaign & AI Media Pack (One-Time)', qty: 1, unitPriceUsd: 1850 }],
      notes: 'One-time fixed-scope client engagement settled via Al-Kuraimi wire.',
      createdAtMs: now - 4 * 86400_000,
    },
  ];

  const expenses: AccountingExpenseRecord[] = [
    {
      id: 'exp_seed_1',
      date: addDaysIso(-6, now),
      vendor: 'Google Cloud & Gemini AI APIs',
      category: 'ai_compute',
      accountCode: '5010',
      amountUsd: 420,
      tenantSlug: 'oxengl',
      paymentMethod: 'card_gateway',
      reference: 'GCP-AI-2026-12',
      notes: 'Image, video, voice & reasoning model usage across tenants.',
      createdAtMs: now - 6 * 86400_000,
    },
    {
      id: 'exp_seed_2',
      date: addDaysIso(-3, now),
      vendor: 'Cloudflare Enterprise DNS & Wildcard SSL',
      category: 'cloud_domains',
      accountCode: '5020',
      amountUsd: 185,
      tenantSlug: 'eemp-platform',
      paymentMethod: 'card_gateway',
      reference: 'CF-DNS-8812',
      notes: 'Multi-tenant wildcard SSL and custom hostname routing.',
      createdAtMs: now - 3 * 86400_000,
    },
  ];

  const journalEntries: AccountingJournalEntry[] = [
    {
      id: 'je_seed_1',
      entryNumber: 'JE-2026-0001',
      date: d1,
      description: 'SaaS Subscription Checkout · Oxengl Education Group (INV-2026-1001)',
      sourceType: 'saas_checkout',
      sourceRef: 'INV-2026-1001',
      tenantSlug: 'oxengl',
      lines: [
        { accountCode: '1020', accountName: ACCOUNT_NAMES.get('1020')!, debitUsd: 1450, creditUsd: 0 },
        { accountCode: '4010', accountName: ACCOUNT_NAMES.get('4010')!, debitUsd: 0, creditUsd: 1450 },
      ],
      createdAtMs: now - 18 * 86400_000,
    },
    {
      id: 'je_seed_2',
      entryNumber: 'JE-2026-0002',
      date: d2,
      description: 'SaaS Enterprise Subscription + 15% VAT · Yemen Smart Commerce (INV-2026-1002)',
      sourceType: 'saas_checkout',
      sourceRef: 'INV-2026-1002',
      tenantSlug: 'yemen-smart',
      lines: [
        { accountCode: '1020', accountName: ACCOUNT_NAMES.get('1020')!, debitUsd: 3680, creditUsd: 0 },
        { accountCode: '4010', accountName: ACCOUNT_NAMES.get('4010')!, debitUsd: 0, creditUsd: 3200 },
        { accountCode: '2100', accountName: ACCOUNT_NAMES.get('2100')!, debitUsd: 0, creditUsd: 480 },
      ],
      createdAtMs: now - 9 * 86400_000,
    },
    {
      id: 'je_seed_3',
      entryNumber: 'JE-2026-0003',
      date: d3,
      description: 'One-Time Client Project Revenue · Marib Solar Energy Co. (INV-2026-1003)',
      sourceType: 'one_time_project',
      sourceRef: 'INV-2026-1003',
      tenantSlug: 'marib-solar',
      lines: [
        { accountCode: '1010', accountName: ACCOUNT_NAMES.get('1010')!, debitUsd: 1850, creditUsd: 0 },
        { accountCode: '4020', accountName: ACCOUNT_NAMES.get('4020')!, debitUsd: 0, creditUsd: 1850 },
      ],
      createdAtMs: now - 4 * 86400_000,
    },
    {
      id: 'je_seed_4',
      entryNumber: 'JE-2026-0004',
      date: addDaysIso(-6, now),
      description: 'Operating Expense · Google Cloud & Gemini AI APIs',
      sourceType: 'expense',
      sourceRef: 'GCP-AI-2026-12',
      tenantSlug: 'oxengl',
      lines: [
        { accountCode: '5010', accountName: ACCOUNT_NAMES.get('5010')!, debitUsd: 420, creditUsd: 0 },
        { accountCode: '1010', accountName: ACCOUNT_NAMES.get('1010')!, debitUsd: 0, creditUsd: 420 },
      ],
      createdAtMs: now - 6 * 86400_000,
    },
    {
      id: 'je_seed_5',
      entryNumber: 'JE-2026-0005',
      date: addDaysIso(-3, now),
      description: 'Operating Expense · Cloudflare Enterprise DNS & Wildcard SSL',
      sourceType: 'expense',
      sourceRef: 'CF-DNS-8812',
      tenantSlug: 'eemp-platform',
      lines: [
        { accountCode: '5020', accountName: ACCOUNT_NAMES.get('5020')!, debitUsd: 185, creditUsd: 0 },
        { accountCode: '1010', accountName: ACCOUNT_NAMES.get('1010')!, debitUsd: 0, creditUsd: 185 },
      ],
      createdAtMs: now - 3 * 86400_000,
    },
  ];

  return {
    rootDomain,
    defaultTaxRatePercent: 15,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    domains: [...platformDomains, ...tenantDomains],
    subscriptions,
    oneTimeProjects,
    invoices,
    journalEntries,
    expenses,
    chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS,
  };
}

export interface ProgrammaticPortalRegisterFn {
  (input: {
    email: string;
    password: string;
    fullName: string;
    companyName: string;
    jobTitle?: string;
    whatsapp?: string;
    city?: string;
    tenantSlug: string;
    tier: 'starter' | 'growth' | 'enterprise';
    preferredLang: 'en' | 'ar';
    securityQuestion: string;
    securityAnswer: string;
  }): Promise<{ token: string; user: PublicPortalUser; alreadyExisted?: boolean }>;
}

export function registerCommerceEngineRoutes(
  app: Express,
  workspaceRootDir: string,
  createPortalUser?: ProgrammaticPortalRegisterFn
): void {
  const dataDir = path.resolve(workspaceRootDir, '.eemp-data');
  const storePath = path.resolve(dataDir, 'commerce-ledger.json');
  if (!storePath.startsWith(dataDir + path.sep)) {
    throw new Error('Invalid commerce ledger path.');
  }

  let cache: CommerceAndAccountingSnapshot | null = null;

  async function loadStore(): Promise<CommerceAndAccountingSnapshot> {
    if (cache) return cache;
    try {
      const raw = await fs.readFile(storePath, 'utf8');
      const parsed = JSON.parse(raw) as CommerceAndAccountingSnapshot;
      if (parsed && Array.isArray(parsed.domains) && Array.isArray(parsed.invoices)) {
        cache = {
          ...createInitialSeedSnapshot(),
          ...parsed,
          chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS,
        };
        return cache;
      }
    } catch {
      // Seed on first run
    }
    cache = createInitialSeedSnapshot();
    await persistStore(cache);
    return cache;
  }

  async function persistStore(state: CommerceAndAccountingSnapshot): Promise<void> {
    cache = state;
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(storePath, JSON.stringify(state, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  function nextNumber(prefix: string, currentCount: number, base = 1001): string {
    const year = new Date().getFullYear();
    return `${prefix}-${year}-${String(base + currentCount).padStart(4, '0')}`;
  }

  function cashAccountForMethod(method: PaymentMethodId): string {
    if (method === 'bank_transfer') return '1010';
    return '1020';
  }

  // 1. Get Full Commerce, Domains & Accounting Snapshot
  app.get('/api/commerce/snapshot', async (_req: Request, res: Response) => {
    try {
      const store = await loadStore();
      res.json(store);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load commerce & accounting state.',
      });
    }
  });

  // 2. Check Subdomain Availability
  app.get('/api/commerce/check-subdomain', async (req: Request, res: Response) => {
    const raw = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';
    const store = await loadStore();
    if (!SLUG_RE.test(raw)) {
      res.json({
        available: false,
        hostname: raw ? `${raw}.${store.rootDomain}` : '',
        reason: 'Use 3-44 lowercase letters, numbers, or hyphens.',
      });
      return;
    }
    const reserved = new Set(['www', 'app', 'portal', 'pay', 'api', 'docs', 'finance', 'care', 'admin', 'mail', 'edge', 'cdn']);
    if (reserved.has(raw)) {
      res.json({
        available: false,
        hostname: `${raw}.${store.rootDomain}`,
        reason: 'Reserved platform subdomain.',
      });
      return;
    }
    const hostname = `${raw}.${store.rootDomain}`;
    const exists = store.domains.some((d) => d.hostname.toLowerCase() === hostname);
    res.json({
      available: !exists,
      hostname,
      reason: exists ? 'Subdomain is already assigned to another tenant.' : 'Available for instant activation.',
    });
  });

  // 3. Update Commerce Settings (Root Domain, Default Tax Rate, Payment Methods)
  app.put('/api/commerce/settings', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};

      if (typeof body.rootDomain === 'string' && body.rootDomain.trim()) {
        const nextRoot = body.rootDomain.trim().toLowerCase();
        if (!isSafeHostname(nextRoot)) {
          res.status(400).json({ error: 'Please provide a valid public root domain (e.g. marketing-ye.online).' });
          return;
        }
        const prevRoot = store.rootDomain;
        if (nextRoot !== prevRoot) {
          store.rootDomain = nextRoot;
          store.domains = store.domains.map((d) => {
            if (d.isCustom) return d;
            const updatedHost =
              d.hostname === prevRoot
                ? nextRoot
                : d.hostname.endsWith(`.${prevRoot}`)
                ? `${d.hostname.slice(0, -(prevRoot.length + 1))}.${nextRoot}`
                : d.hostname;
            return {
              ...d,
              hostname: updatedHost,
              dnsRecords: d.dnsRecords.map((r) => ({
                ...r,
                value: r.value.replaceAll(prevRoot, nextRoot),
              })),
            };
          });
        }
      }

      if (typeof body.defaultTaxRatePercent === 'number' && !Number.isNaN(body.defaultTaxRatePercent)) {
        store.defaultTaxRatePercent = Math.max(0, Math.min(30, round2(body.defaultTaxRatePercent)));
      }

      if (Array.isArray(body.paymentMethods)) {
        const enabledMap = new Map<string, boolean>();
        for (const item of body.paymentMethods) {
          if (item && typeof item.id === 'string') {
            enabledMap.set(item.id, Boolean(item.enabled));
          }
        }
        store.paymentMethods = store.paymentMethods.map((pm) =>
          enabledMap.has(pm.id) ? { ...pm, enabled: Boolean(enabledMap.get(pm.id)) } : pm
        );
      }

      await persistStore(store);
      res.json(store);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save settings.' });
    }
  });

  // 4. Add Domain / Subdomain Node
  app.post('/api/commerce/domains', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};
      const hostname =
        typeof body.hostname === 'string' ? body.hostname.trim().toLowerCase().slice(0, 180) : '';
      const labelEn =
        typeof body.labelEn === 'string' ? body.labelEn.trim().slice(0, 120) : hostname;
      const labelAr =
        typeof body.labelAr === 'string' ? body.labelAr.trim().slice(0, 120) : labelEn;
      const role: DomainNodeRole = [
        'platform_service',
        'tenant_root',
        'tenant_portal',
        'tenant_campaigns',
        'tenant_media',
        'tenant_learning',
        'custom_domain',
      ].includes(body.role)
        ? body.role
        : 'custom_domain';
      const tenantSlug =
        typeof body.tenantSlug === 'string' && body.tenantSlug.trim()
          ? sanitizeSlug(body.tenantSlug)
          : null;
      const parentId =
        typeof body.parentId === 'string' && store.domains.some((d) => d.id === body.parentId)
          ? body.parentId
          : 'dom_platform_root';

      if (!isSafeHostname(hostname)) {
        res.status(400).json({ error: 'Enter a valid domain or subdomain (e.g. promo.tenant.marketing-ye.online).' });
        return;
      }
      if (store.domains.some((d) => d.hostname.toLowerCase() === hostname)) {
        res.status(409).json({ error: 'This domain or subdomain is already registered in EEMP.' });
        return;
      }

      const now = Date.now();
      const isCustom = !hostname.endsWith(`.${store.rootDomain}`) && hostname !== store.rootDomain;
      const hostPrefix = isCustom
        ? hostname.split('.')[0]
        : hostname.slice(0, -(store.rootDomain.length + 1));
      const token = crypto.createHash('sha256').update(hostname).digest('hex').slice(0, 16);

      const dnsRecords: DomainDnsRecord[] = [
        {
          type: 'CNAME',
          host: hostPrefix || '@',
          value: tenantSlug ? `${tenantSlug}.${store.rootDomain}` : `edge.${store.rootDomain}`,
          ttl: '300',
          verified: !isCustom,
        },
        {
          type: 'TXT',
          host: `_eemp-verify.${hostname}`,
          value: `eemp-verify=${token}`,
          ttl: '300',
          verified: !isCustom,
        },
      ];

      const node: DomainHierarchyNode = {
        id: `dom_${now}_${crypto.randomBytes(3).toString('hex')}`,
        hostname,
        labelEn: labelEn || hostname,
        labelAr: labelAr || labelEn || hostname,
        role,
        parentId,
        tenantSlug,
        targetModule:
          role === 'tenant_portal' || role === 'custom_domain'
            ? 'portal'
            : role === 'tenant_campaigns'
            ? 'campaigns'
            : role === 'tenant_media'
            ? 'media'
            : role === 'tenant_learning'
            ? 'concierge'
            : 'studio',
        sslStatus: isCustom ? 'pending_dns' : 'active',
        verifiedAtMs: isCustom ? null : now,
        isCustom,
        dnsRecords,
        createdAtMs: now,
      };

      store.domains.push(node);
      await persistStore(store);
      res.status(201).json({ node, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to add domain.' });
    }
  });

  // 5. Provision Full 5-Node Subdomain Hierarchy for a Tenant
  app.post('/api/commerce/domains/provision-tenant', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};
      const slug = sanitizeSlug(body.tenantSlug || body.tenantNameEn || 'tenant');
      const nameEn = typeof body.tenantNameEn === 'string' && body.tenantNameEn.trim()
        ? body.tenantNameEn.trim().slice(0, 100)
        : slug;
      const nameAr = typeof body.tenantNameAr === 'string' && body.tenantNameAr.trim()
        ? body.tenantNameAr.trim().slice(0, 100)
        : nameEn;

      const rootId = store.domains.find((d) => d.role === 'platform_root')?.id || 'dom_platform_root';
      const newNodes = buildTenantSubdomainTree(
        store.rootDomain,
        rootId,
        slug,
        nameEn,
        nameAr,
        Date.now(),
        true
      );
      const existingHosts = new Set(store.domains.map((d) => d.hostname.toLowerCase()));
      const added = newNodes.filter((n) => !existingHosts.has(n.hostname.toLowerCase()));
      store.domains.push(...added);
      await persistStore(store);
      res.status(201).json({ addedCount: added.length, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to provision tenant subdomains.' });
    }
  });

  // 6. Live Safe DNS Lookup & Verification for a Domain Node
  app.post('/api/commerce/domains/:id/verify', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const node = store.domains.find((d) => d.id === req.params.id);
      if (!node) {
        res.status(404).json({ error: 'Domain node not found.' });
        return;
      }
      if (!isSafeHostname(node.hostname)) {
        res.status(400).json({ error: 'Invalid hostname for DNS inspection.' });
        return;
      }

      let resolvedRecords: string[] = [];
      let dnsReachable = false;
      try {
        const cnames = await dns.resolveCname(node.hostname).catch(() => []);
        const addrs = await dns.resolve4(node.hostname).catch(() => []);
        resolvedRecords = [...cnames, ...addrs].slice(0, 6);
        dnsReachable = resolvedRecords.length > 0;
      } catch {
        dnsReachable = false;
      }

      const isManagedSubdomain = !node.isCustom;
      const verified = isManagedSubdomain || dnsReachable;
      node.sslStatus = verified ? 'active' : 'pending_dns';
      node.verifiedAtMs = verified ? Date.now() : null;
      node.dnsRecords = node.dnsRecords.map((rec) => ({
        ...rec,
        verified: isManagedSubdomain || (dnsReachable && rec.type !== 'TXT'),
      }));

      await persistStore(store);
      res.json({
        verified,
        dnsReachable,
        resolvedRecords,
        node,
        snapshot: store,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'DNS verification failed.' });
    }
  });

  // 7. Delete Non-Root Domain Node
  app.delete('/api/commerce/domains/:id', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const target = store.domains.find((d) => d.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Domain node not found.' });
        return;
      }
      if (target.role === 'platform_root') {
        res.status(400).json({ error: 'Cannot remove the EEMP platform root domain.' });
        return;
      }
      store.domains = store.domains.filter(
        (d) => d.id !== target.id && d.parentId !== target.id
      );
      await persistStore(store);
      res.json({ ok: true, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to delete domain.' });
    }
  });

  // 8. UNIFIED SELF-REGISTRATION, SUBDOMAIN PROVISIONING, PAYMENT CHECKOUT & DOUBLE-ENTRY ACCOUNTING
  app.post('/api/commerce/self-register', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};

      const engagementModel: EngagementModel =
        body.engagementModel === 'one_time' ? 'one_time' : 'saas';
      const fullName =
        typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
      const companyName =
        typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 140) : '';
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
      const whatsapp =
        typeof body.whatsapp === 'string' ? body.whatsapp.trim().slice(0, 40) : '';
      const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const securityQuestion =
        typeof body.securityQuestion === 'string' && body.securityQuestion.trim().length >= 6
          ? body.securityQuestion.trim().slice(0, 180)
          : 'What is the name of your first company or city?';
      const securityAnswer =
        typeof body.securityAnswer === 'string' && body.securityAnswer.trim().length >= 2
          ? body.securityAnswer.trim()
          : companyName || 'eemp';
      const preferredLang = body.preferredLang === 'ar' ? 'ar' : 'en';
      const currency: 'USD' | 'SAR' | 'AED' | 'YER' = ['USD', 'SAR', 'AED', 'YER'].includes(
        body.currency
      )
        ? body.currency
        : 'USD';

      const paymentMethod: PaymentMethodId = [
        'card_gateway',
        'bank_transfer',
        'mada_apple_pay',
        'usdt_trc20',
        'corporate_po',
      ].includes(body.paymentMethod)
        ? body.paymentMethod
        : 'card_gateway';

      const paymentReference =
        typeof body.paymentReference === 'string' && body.paymentReference.trim()
          ? body.paymentReference.trim().slice(0, 80)
          : `${paymentMethod.toUpperCase().slice(0, 6)}-${Date.now().toString().slice(-6)}`;

      const requestedSlug = sanitizeSlug(body.subdomainSlug || companyName);
      const customDomain =
        typeof body.customDomain === 'string' ? body.customDomain.trim().toLowerCase() : '';

      if (!fullName || !companyName || !EMAIL_RE.test(email)) {
        res.status(400).json({ error: 'Full name, company name, and a valid email address are required.' });
        return;
      }
      if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        res.status(400).json({
          error: 'Password must be at least 8 characters and include at least one letter and one number.',
        });
        return;
      }

      const now = Date.now();
      const today = isoDate(now);
      const taxRate =
        typeof body.applyTax === 'boolean'
          ? body.applyTax
            ? store.defaultTaxRatePercent
            : 0
          : currency === 'SAR'
          ? 15
          : currency === 'AED'
          ? 5
          : 0;

      // Determine pricing & product details
      let tierKey: 'starter' | 'growth' | 'enterprise' = 'growth';
      let billingCycle: 'monthly' | 'annual' = body.billingCycle === 'annual' ? 'annual' : 'monthly';
      let subtotalUsd = 0;
      let lineDescription = '';
      let oneTimePkg = ONE_TIME_PACKAGE_CATALOG[1];

      if (engagementModel === 'saas') {
        tierKey =
          body.tierKey === 'starter' || body.tierKey === 'enterprise' ? body.tierKey : 'growth';
        const monthlyBase = SAAS_MONTHLY_PRICES[tierKey];
        subtotalUsd =
          billingCycle === 'annual' ? round2(monthlyBase * 12 * 0.8) : monthlyBase;
        lineDescription = `EEMP ${tierKey.toUpperCase()} SaaS Plan (${
          billingCycle === 'annual' ? 'Annual · 20% Off' : 'Monthly'
        })`;
      } else {
        const foundPkg = ONE_TIME_PACKAGE_CATALOG.find((p) => p.id === body.oneTimePackageId);
        if (foundPkg) {
          oneTimePkg = foundPkg;
          subtotalUsd = foundPkg.priceUsd;
          lineDescription = `${foundPkg.nameEn} (One-Time Fixed Project)`;
        } else {
          const customPrice = Math.max(150, Math.min(250000, Number(body.customProjectBudgetUsd) || 1500));
          oneTimePkg = {
            id: 'otp_custom',
            code: 'OT-CUSTOM',
            nameEn:
              typeof body.customProjectTitle === 'string' && body.customProjectTitle.trim()
                ? body.customProjectTitle.trim().slice(0, 120)
                : `Custom One-Time Project · ${companyName}`,
            nameAr:
              typeof body.customProjectTitle === 'string' && body.customProjectTitle.trim()
                ? body.customProjectTitle.trim().slice(0, 120)
                : `مشروع مخصص لمرة واحدة · ${companyName}`,
            taglineEn: 'Custom scoped one-time engagement',
            taglineAr: 'مشروع مخصص لمرة واحدة',
            priceUsd: customPrice,
            deliveryDays: 14,
            depositPercent: 50,
            deliverablesEn: ['Custom scoped deliverables & executive handoff'],
            deliverablesAr: ['مخرجات مخصصة وتسليم تنفيذي كامل'],
          };
          subtotalUsd = customPrice;
          lineDescription = `${oneTimePkg.nameEn} (One-Time Custom Engagement)`;
        }
      }

      const taxAmountUsd = round2((subtotalUsd * taxRate) / 100);
      const totalUsd = round2(subtotalUsd + taxAmountUsd);
      const isDeferredPo = paymentMethod === 'corporate_po';
      const payDepositOnly =
        engagementModel === 'one_time' &&
        Boolean(body.payDepositOnly) &&
        oneTimePkg.depositPercent < 100;
      const paidUsd = isDeferredPo
        ? 0
        : payDepositOnly
        ? round2((totalUsd * oneTimePkg.depositPercent) / 100)
        : totalUsd;

      // 1. Register or link authenticated Client Portal user
      let portalAuthResult: { token: string; user: PublicPortalUser; alreadyExisted?: boolean } | null =
        null;
      if (createPortalUser) {
        portalAuthResult = await createPortalUser({
          email,
          password,
          fullName,
          companyName,
          jobTitle:
            typeof body.jobTitle === 'string' && body.jobTitle.trim()
              ? body.jobTitle.trim().slice(0, 100)
              : engagementModel === 'saas'
              ? 'Tenant Owner'
              : 'Project Sponsor',
          whatsapp,
          city,
          tenantSlug: requestedSlug,
          tier: tierKey,
          preferredLang,
          securityQuestion,
          securityAnswer,
        });
      }

      // 2. Provision Structured Subdomain Hierarchy for the new Tenant
      const rootId = store.domains.find((d) => d.role === 'platform_root')?.id || 'dom_platform_root';
      const tenantNodes = buildTenantSubdomainTree(
        store.rootDomain,
        rootId,
        requestedSlug,
        companyName,
        companyName,
        now,
        true
      );
      const existingHosts = new Set(store.domains.map((d) => d.hostname.toLowerCase()));
      for (const n of tenantNodes) {
        if (!existingHosts.has(n.hostname.toLowerCase())) {
          store.domains.push(n);
          existingHosts.add(n.hostname.toLowerCase());
        }
      }
      if (customDomain && isSafeHostname(customDomain) && !existingHosts.has(customDomain)) {
        store.domains.push({
          id: `dom_custom_${now}_${crypto.randomBytes(2).toString('hex')}`,
          hostname: customDomain,
          labelEn: `${companyName} Custom Domain`,
          labelAr: `النطاق المخصص لـ ${companyName}`,
          role: 'custom_domain',
          parentId: `dom_tenant_${requestedSlug}`,
          tenantSlug: requestedSlug,
          targetModule: 'portal',
          sslStatus: 'pending_dns',
          verifiedAtMs: null,
          isCustom: true,
          dnsRecords: [
            {
              type: 'CNAME',
              host: customDomain.split('.')[0],
              value: `${requestedSlug}.${store.rootDomain}`,
              ttl: '300',
              verified: false,
            },
            {
              type: 'TXT',
              host: `_eemp-verify.${customDomain}`,
              value: `eemp-verify=${crypto.createHash('sha256').update(customDomain).digest('hex').slice(0, 14)}`,
              ttl: '300',
              verified: false,
            },
          ],
          createdAtMs: now,
        });
      }

      // 3. Issue Tax Invoice
      const invoiceNumber = nextNumber('INV', store.invoices.length, 1001);
      const invoiceId = `inv_${now}_${crypto.randomBytes(3).toString('hex')}`;
      const invoiceStatus: AccountingInvoice['status'] =
        paidUsd >= totalUsd ? 'paid' : paidUsd > 0 ? 'partial' : 'issued';

      const invoice: AccountingInvoice = {
        id: invoiceId,
        invoiceNumber,
        engagementModel,
        tenantSlug: requestedSlug,
        clientName: fullName,
        companyName,
        email,
        currency,
        subtotalUsd,
        taxRatePercent: taxRate,
        taxAmountUsd,
        totalUsd,
        paidUsd,
        status: invoiceStatus,
        paymentMethod,
        paymentReference,
        issuedDate: today,
        dueDate: isDeferredPo ? addDaysIso(15, now) : addDaysIso(7, now),
        paidAtMs: paidUsd >= totalUsd ? now : null,
        lineItems: [{ description: lineDescription, qty: 1, unitPriceUsd: subtotalUsd }],
        notes:
          engagementModel === 'one_time'
            ? `One-Time Client Project · Subdomain: ${requestedSlug}.${store.rootDomain}`
            : `SaaS Multi-Tenant Subscription · Subdomain: ${requestedSlug}.${store.rootDomain}`,
        createdAtMs: now,
      };
      store.invoices.unshift(invoice);

      // 4. Create Subscription OR One-Time Project Record
      let subscription: SaasSubscriptionRecord | null = null;
      let oneTimeProject: OneTimeClientProject | null = null;

      if (engagementModel === 'saas') {
        subscription = {
          id: `sub_${now}_${crypto.randomBytes(3).toString('hex')}`,
          subscriptionCode: nextNumber('SUB', store.subscriptions.length, 1001),
          clientName: fullName,
          companyName,
          email,
          whatsapp,
          tenantSlug: requestedSlug,
          subdomain: `${requestedSlug}.${store.rootDomain}`,
          tierKey,
          billingCycle,
          amountUsd: subtotalUsd,
          mrrUsd: billingCycle === 'annual' ? round2(subtotalUsd / 12) : subtotalUsd,
          currency,
          paymentMethod,
          status: 'active',
          nextBillingDate: addDaysIso(billingCycle === 'annual' ? 365 : 30, now),
          invoiceId,
          createdAtMs: now,
        };
        store.subscriptions.unshift(subscription);
      } else {
        oneTimeProject = {
          id: `otp_${now}_${crypto.randomBytes(3).toString('hex')}`,
          projectCode: nextNumber('PRJ', store.oneTimeProjects.length, 2001),
          clientName: fullName,
          companyName,
          email,
          whatsapp,
          tenantSlug: requestedSlug,
          subdomain: `${requestedSlug}.${store.rootDomain}`,
          packageId: oneTimePkg.id,
          packageNameEn: oneTimePkg.nameEn,
          packageNameAr: oneTimePkg.nameAr,
          totalUsd,
          paidUsd,
          currency,
          paymentMethod,
          paymentReference,
          status: paidUsd > 0 ? 'deposit_paid' : 'scoped',
          milestones: [
            {
              id: `ms_${now}_1`,
              titleEn: 'Kickoff, Brand Audit & Scope Alignment',
              titleAr: 'الاجتماع الافتتاحي وتدقيق الهوية ونطاق العمل',
              percentOfTotal: 30,
              status: 'in_progress',
              dueDate: addDaysIso(Math.max(2, Math.round(oneTimePkg.deliveryDays * 0.3)), now),
            },
            {
              id: `ms_${now}_2`,
              titleEn: 'Core Creative, Media & Strategy Production',
              titleAr: 'الإنتاج الإبداعي وبناء الوسائط والاستراتيجية',
              percentOfTotal: 45,
              status: 'pending',
              dueDate: addDaysIso(Math.max(4, Math.round(oneTimePkg.deliveryDays * 0.75)), now),
            },
            {
              id: `ms_${now}_3`,
              titleEn: 'Final Delivery, Portal Handoff & Closure',
              titleAr: 'التسليم النهائي عبر البوابة وإغلاق المشروع',
              percentOfTotal: 25,
              status: 'pending',
              dueDate: addDaysIso(oneTimePkg.deliveryDays, now),
            },
          ],
          invoiceId,
          createdAtMs: now,
          updatedAtMs: now,
        };
        store.oneTimeProjects.unshift(oneTimeProject);
      }

      // 5. Post Balanced Double-Entry Accounting Journal Entry
      const revenueAccountCode = engagementModel === 'saas' ? '4010' : '4020';
      const cashCode = cashAccountForMethod(paymentMethod);
      const balanceDue = round2(totalUsd - paidUsd);
      const jeLines: AccountingJournalEntry['lines'] = [];

      if (paidUsd > 0) {
        jeLines.push({
          accountCode: cashCode,
          accountName: ACCOUNT_NAMES.get(cashCode) || 'Cash / Clearing',
          debitUsd: paidUsd,
          creditUsd: 0,
        });
      }
      if (balanceDue > 0) {
        jeLines.push({
          accountCode: '1100',
          accountName: ACCOUNT_NAMES.get('1100') || 'Accounts Receivable',
          debitUsd: balanceDue,
          creditUsd: 0,
        });
      }
      jeLines.push({
        accountCode: revenueAccountCode,
        accountName: ACCOUNT_NAMES.get(revenueAccountCode) || 'Revenue',
        debitUsd: 0,
        creditUsd: subtotalUsd,
      });
      if (taxAmountUsd > 0) {
        jeLines.push({
          accountCode: '2100',
          accountName: ACCOUNT_NAMES.get('2100') || 'VAT Payable',
          debitUsd: 0,
          creditUsd: taxAmountUsd,
        });
      }

      const journalEntry: AccountingJournalEntry = {
        id: `je_${now}_${crypto.randomBytes(3).toString('hex')}`,
        entryNumber: nextNumber('JE', store.journalEntries.length, 1),
        date: today,
        description: `${engagementModel === 'saas' ? 'SaaS Checkout' : 'One-Time Project'} · ${companyName} (${invoiceNumber})`,
        sourceType: engagementModel === 'saas' ? 'saas_checkout' : 'one_time_project',
        sourceRef: invoiceNumber,
        tenantSlug: requestedSlug,
        lines: jeLines,
        createdAtMs: now,
      };
      store.journalEntries.unshift(journalEntry);

      // Auto-record payment gateway fee expense if card/mada/usdt paid
      const pmConfig = store.paymentMethods.find((p) => p.id === paymentMethod);
      if (paidUsd > 0 && pmConfig && pmConfig.feePercent > 0) {
        const feeUsd = round2((paidUsd * pmConfig.feePercent) / 100);
        if (feeUsd >= 0.5) {
          const feeExpense: AccountingExpenseRecord = {
            id: `exp_fee_${now}_${crypto.randomBytes(2).toString('hex')}`,
            date: today,
            vendor: pmConfig.nameEn,
            category: 'payment_fees',
            accountCode: '5040',
            amountUsd: feeUsd,
            tenantSlug: requestedSlug,
            paymentMethod,
            reference: `FEE-${invoiceNumber}`,
            notes: `Auto-calculated ${pmConfig.feePercent}% settlement fee on ${invoiceNumber}.`,
            createdAtMs: now,
          };
          store.expenses.unshift(feeExpense);
          store.journalEntries.unshift({
            id: `je_fee_${now}_${crypto.randomBytes(2).toString('hex')}`,
            entryNumber: nextNumber('JE', store.journalEntries.length, 1),
            date: today,
            description: `Payment Gateway Fee (${pmConfig.feePercent}%) · ${invoiceNumber}`,
            sourceType: 'expense',
            sourceRef: `FEE-${invoiceNumber}`,
            tenantSlug: requestedSlug,
            lines: [
              { accountCode: '5040', accountName: ACCOUNT_NAMES.get('5040')!, debitUsd: feeUsd, creditUsd: 0 },
              { accountCode: cashCode, accountName: ACCOUNT_NAMES.get(cashCode)!, debitUsd: 0, creditUsd: feeUsd },
            ],
            createdAtMs: now + 1,
          });
        }
      }

      await persistStore(store);

      res.status(201).json({
        engagementModel,
        tenantSlug: requestedSlug,
        subdomain: `${requestedSlug}.${store.rootDomain}`,
        portalAuth: portalAuthResult,
        subscription,
        oneTimeProject,
        invoice,
        journalEntry,
        snapshot: store,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Self-registration checkout failed.',
      });
    }
  });

  // 9. Update One-Time Project Status or Milestone
  app.patch('/api/commerce/one-time-projects/:id', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const project = store.oneTimeProjects.find((p) => p.id === req.params.id);
      if (!project) {
        res.status(404).json({ error: 'One-time client project not found.' });
        return;
      }
      const body = req.body ?? {};
      if (
        ['scoped', 'deposit_paid', 'in_production', 'delivered', 'closed'].includes(body.status)
      ) {
        project.status = body.status;
      }
      if (typeof body.milestoneId === 'string' && ['pending', 'in_progress', 'completed'].includes(body.milestoneStatus)) {
        project.milestones = project.milestones.map((m) =>
          m.id === body.milestoneId ? { ...m, status: body.milestoneStatus } : m
        );
      }
      project.updatedAtMs = Date.now();
      await persistStore(store);
      res.json({ project, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update project.' });
    }
  });

  // 10. Issue Standalone Accounting Invoice (Auto-posts AR Double-Entry Journal)
  app.post('/api/commerce/invoices', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};
      const companyName = typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 140) : '';
      const clientName = typeof body.clientName === 'string' ? body.clientName.trim().slice(0, 120) : companyName;
      const email = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
      const tenantSlug = sanitizeSlug(body.tenantSlug || companyName || 'general');
      const engagementModel: EngagementModel = body.engagementModel === 'one_time' ? 'one_time' : 'saas';
      const currency: 'USD' | 'SAR' | 'AED' | 'YER' = ['USD', 'SAR', 'AED', 'YER'].includes(body.currency)
        ? body.currency
        : 'USD';
      const paymentMethod: PaymentMethodId = [
        'card_gateway',
        'bank_transfer',
        'mada_apple_pay',
        'usdt_trc20',
        'corporate_po',
      ].includes(body.paymentMethod)
        ? body.paymentMethod
        : 'bank_transfer';
      const taxRate = Math.max(0, Math.min(30, round2(Number(body.taxRatePercent) || 0)));

      const rawItems = Array.isArray(body.lineItems) ? body.lineItems : [];
      const lineItems = rawItems
        .map((it: { description?: unknown; qty?: unknown; unitPriceUsd?: unknown }) => ({
          description:
            typeof it.description === 'string' ? it.description.trim().slice(0, 180) : 'Marketing Service',
          qty: Math.max(1, Math.min(1000, Math.round(Number(it.qty) || 1))),
          unitPriceUsd: Math.max(1, Math.min(500000, round2(Number(it.unitPriceUsd) || 0))),
        }))
        .filter((it: { unitPriceUsd: number }) => it.unitPriceUsd > 0);

      if (!companyName || lineItems.length === 0) {
        res.status(400).json({ error: 'Company name and at least one priced line item are required.' });
        return;
      }

      const subtotalUsd = round2(
        lineItems.reduce((sum: number, it: { qty: number; unitPriceUsd: number }) => sum + it.qty * it.unitPriceUsd, 0)
      );
      const taxAmountUsd = round2((subtotalUsd * taxRate) / 100);
      const totalUsd = round2(subtotalUsd + taxAmountUsd);
      const now = Date.now();
      const invoiceNumber = nextNumber('INV', store.invoices.length, 1001);

      const invoice: AccountingInvoice = {
        id: `inv_${now}_${crypto.randomBytes(3).toString('hex')}`,
        invoiceNumber,
        engagementModel,
        tenantSlug,
        clientName,
        companyName,
        email,
        currency,
        subtotalUsd,
        taxRatePercent: taxRate,
        taxAmountUsd,
        totalUsd,
        paidUsd: 0,
        status: 'issued',
        paymentMethod,
        paymentReference: '',
        issuedDate: isoDate(now),
        dueDate: addDaysIso(15, now),
        paidAtMs: null,
        lineItems,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : '',
        createdAtMs: now,
      };
      store.invoices.unshift(invoice);

      const revCode = engagementModel === 'saas' ? '4010' : '4020';
      const lines: AccountingJournalEntry['lines'] = [
        { accountCode: '1100', accountName: ACCOUNT_NAMES.get('1100')!, debitUsd: totalUsd, creditUsd: 0 },
        { accountCode: revCode, accountName: ACCOUNT_NAMES.get(revCode)!, debitUsd: 0, creditUsd: subtotalUsd },
      ];
      if (taxAmountUsd > 0) {
        lines.push({
          accountCode: '2100',
          accountName: ACCOUNT_NAMES.get('2100')!,
          debitUsd: 0,
          creditUsd: taxAmountUsd,
        });
      }

      store.journalEntries.unshift({
        id: `je_${now}_${crypto.randomBytes(3).toString('hex')}`,
        entryNumber: nextNumber('JE', store.journalEntries.length, 1),
        date: isoDate(now),
        description: `Invoice Issued (AR) · ${companyName} (${invoiceNumber})`,
        sourceType: 'invoice_payment',
        sourceRef: invoiceNumber,
        tenantSlug,
        lines,
        createdAtMs: now,
      });

      await persistStore(store);
      res.status(201).json({ invoice, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to issue invoice.' });
    }
  });

  // 11. Record Invoice Payment (Partial or Full -> Auto Cash/AR Balanced Ledger Entry)
  app.post('/api/commerce/invoices/:id/record-payment', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const invoice = store.invoices.find((i) => i.id === req.params.id);
      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }
      const remaining = round2(invoice.totalUsd - invoice.paidUsd);
      if (remaining <= 0) {
        res.status(400).json({ error: 'Invoice is already fully paid.' });
        return;
      }

      const body = req.body ?? {};
      const amountUsd = Math.min(
        remaining,
        Math.max(0.01, round2(Number(body.amountUsd) || remaining))
      );
      const paymentMethod: PaymentMethodId = [
        'card_gateway',
        'bank_transfer',
        'mada_apple_pay',
        'usdt_trc20',
        'corporate_po',
      ].includes(body.paymentMethod)
        ? body.paymentMethod
        : invoice.paymentMethod;
      const paymentReference =
        typeof body.paymentReference === 'string' && body.paymentReference.trim()
          ? body.paymentReference.trim().slice(0, 80)
          : `PAY-${Date.now().toString().slice(-6)}`;

      const now = Date.now();
      invoice.paidUsd = round2(invoice.paidUsd + amountUsd);
      invoice.paymentMethod = paymentMethod;
      invoice.paymentReference = paymentReference;
      invoice.status = invoice.paidUsd >= invoice.totalUsd ? 'paid' : 'partial';
      if (invoice.status === 'paid') {
        invoice.paidAtMs = now;
      }

      // Sync linked One-Time Project if applicable
      const linkedProject = store.oneTimeProjects.find((p) => p.invoiceId === invoice.id);
      if (linkedProject) {
        linkedProject.paidUsd = invoice.paidUsd;
        if (linkedProject.status === 'scoped') linkedProject.status = 'deposit_paid';
        linkedProject.updatedAtMs = now;
      }

      const cashCode = cashAccountForMethod(paymentMethod);
      store.journalEntries.unshift({
        id: `je_pay_${now}_${crypto.randomBytes(3).toString('hex')}`,
        entryNumber: nextNumber('JE', store.journalEntries.length, 1),
        date: isoDate(now),
        description: `Payment Settled (${paymentReference}) · ${invoice.companyName} (${invoice.invoiceNumber})`,
        sourceType: 'invoice_payment',
        sourceRef: invoice.invoiceNumber,
        tenantSlug: invoice.tenantSlug,
        lines: [
          { accountCode: cashCode, accountName: ACCOUNT_NAMES.get(cashCode)!, debitUsd: amountUsd, creditUsd: 0 },
          { accountCode: '1100', accountName: ACCOUNT_NAMES.get('1100')!, debitUsd: 0, creditUsd: amountUsd },
        ],
        createdAtMs: now,
      });

      await persistStore(store);
      res.json({ invoice, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to record payment.' });
    }
  });

  // 12. Record Operational Expense (Auto Expense/Cash Balanced Journal Entry)
  app.post('/api/commerce/expenses', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};
      const vendor = typeof body.vendor === 'string' ? body.vendor.trim().slice(0, 120) : '';
      const amountUsd = Math.max(0.01, Math.min(500000, round2(Number(body.amountUsd) || 0)));
      const category = [
        'ai_compute',
        'cloud_domains',
        'media_spend',
        'contractors',
        'payment_fees',
        'operations',
      ].includes(body.category)
        ? body.category
        : 'operations';
      const accountByCat: Record<string, string> = {
        ai_compute: '5010',
        cloud_domains: '5020',
        media_spend: '5050',
        contractors: '5030',
        payment_fees: '5040',
        operations: '5050',
      };
      const accountCode = accountByCat[category] || '5050';
      const tenantSlug = sanitizeSlug(body.tenantSlug || 'eemp-platform');
      const paymentMethod: PaymentMethodId = [
        'card_gateway',
        'bank_transfer',
        'mada_apple_pay',
        'usdt_trc20',
        'corporate_po',
      ].includes(body.paymentMethod)
        ? body.paymentMethod
        : 'bank_transfer';

      if (!vendor || amountUsd <= 0) {
        res.status(400).json({ error: 'Vendor name and a positive USD amount are required.' });
        return;
      }

      const now = Date.now();
      const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : isoDate(now);
      const reference =
        typeof body.reference === 'string' && body.reference.trim()
          ? body.reference.trim().slice(0, 60)
          : `EXP-${now.toString().slice(-6)}`;

      const expense: AccountingExpenseRecord = {
        id: `exp_${now}_${crypto.randomBytes(3).toString('hex')}`,
        date,
        vendor,
        category,
        accountCode,
        amountUsd,
        tenantSlug,
        paymentMethod,
        reference,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
        createdAtMs: now,
      };
      store.expenses.unshift(expense);

      const cashCode = cashAccountForMethod(paymentMethod);
      store.journalEntries.unshift({
        id: `je_exp_${now}_${crypto.randomBytes(3).toString('hex')}`,
        entryNumber: nextNumber('JE', store.journalEntries.length, 1),
        date,
        description: `Expense · ${vendor} (${reference})`,
        sourceType: 'expense',
        sourceRef: reference,
        tenantSlug,
        lines: [
          { accountCode, accountName: ACCOUNT_NAMES.get(accountCode)!, debitUsd: amountUsd, creditUsd: 0 },
          { accountCode: cashCode, accountName: ACCOUNT_NAMES.get(cashCode)!, debitUsd: 0, creditUsd: amountUsd },
        ],
        createdAtMs: now,
      });

      await persistStore(store);
      res.status(201).json({ expense, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to record expense.' });
    }
  });

  // 13. Post Manual Double-Entry Journal Entry (Strict Debit === Credit Check)
  app.post('/api/commerce/journal-entries', async (req: Request, res: Response) => {
    try {
      const store = await loadStore();
      const body = req.body ?? {};
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 200) : '';
      const tenantSlug = sanitizeSlug(body.tenantSlug || 'eemp-platform');
      const rawLines = Array.isArray(body.lines) ? body.lines : [];

      if (!description || rawLines.length < 2) {
        res.status(400).json({ error: 'Journal entry requires a description and at least 2 balanced lines.' });
        return;
      }

      const lines = rawLines.map((l: { accountCode?: unknown; debitUsd?: unknown; creditUsd?: unknown }) => {
        const code = typeof l.accountCode === 'string' ? l.accountCode.trim() : '';
        return {
          accountCode: code,
          accountName: ACCOUNT_NAMES.get(code) || code,
          debitUsd: Math.max(0, round2(Number(l.debitUsd) || 0)),
          creditUsd: Math.max(0, round2(Number(l.creditUsd) || 0)),
        };
      });

      for (const line of lines) {
        if (!ACCOUNT_NAMES.has(line.accountCode)) {
          res.status(400).json({ error: `Invalid Chart of Accounts code: ${line.accountCode}` });
          return;
        }
        if ((line.debitUsd > 0 && line.creditUsd > 0) || (line.debitUsd === 0 && line.creditUsd === 0)) {
          res.status(400).json({ error: 'Each journal line must have either a debit or a credit amount.' });
          return;
        }
      }

      const totalDebit = round2(lines.reduce((s: number, l: { debitUsd: number }) => s + l.debitUsd, 0));
      const totalCredit = round2(lines.reduce((s: number, l: { creditUsd: number }) => s + l.creditUsd, 0));
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) >= 0.01) {
        res.status(400).json({
          error: `Unbalanced journal entry: Total Debits ($${totalDebit}) must equal Total Credits ($${totalCredit}).`,
        });
        return;
      }

      const now = Date.now();
      const entry: AccountingJournalEntry = {
        id: `je_man_${now}_${crypto.randomBytes(3).toString('hex')}`,
        entryNumber: nextNumber('JE', store.journalEntries.length, 1),
        date: typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
          ? body.date
          : isoDate(now),
        description,
        sourceType: 'manual',
        sourceRef: 'MANUAL-ADJ',
        tenantSlug,
        lines,
        createdAtMs: now,
      };
      store.journalEntries.unshift(entry);
      await persistStore(store);
      res.status(201).json({ entry, snapshot: store });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to post journal entry.' });
    }
  });
}
