import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  eempDirectChatMessages,
  eempDirectCustomers,
  eempDirectPriceRequests,
  eempHistoryRecords,
  eempIdRegistry,
  eempIdSequences,
} from './schema.ts';
import type {
  DirectAgencySnapshot,
  DirectChatAttachment,
  DirectChatMessageRecord,
  DirectCustomerRecord,
  DirectCustomerStatus,
  DirectPriceRequestRecord,
  DirectProposalLineItem,
  DirectRequestStatus,
  UniversalIdEntityType,
  UniversalIdRecord,
  UniversalIdRegistrySnapshot,
  UniversalLifecycleStatus,
  UniversalPriority,
} from '../types/directAgencyIdEngine.ts';

export const ENTITY_PREFIX_MAP: Record<UniversalIdEntityType, string> = {
  tenant: 'TNT',
  client: 'CUS',
  request: 'REQ',
  proposal: 'PRP',
  process: 'PRC',
  operation: 'OPR',
  creation: 'CRT',
  generation: 'GEN',
  contract: 'CNT',
};

let initializedOnce = false;

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function makeShortCode(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function logAudit(params: {
  tenantSlug?: string;
  actionType: string;
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  actorName?: string;
}): Promise<void> {
  try {
    await db.insert(eempHistoryRecords).values({
      recordCode: makeShortCode('HIST'),
      tenantSlug: params.tenantSlug || '_platform',
      module: 'direct_agency_id_engine',
      actionType: params.actionType,
      entityType: params.entityType,
      entityId: params.entityId,
      title: params.title,
      summary: params.summary,
      actorName: params.actorName || 'EEMP ID & Direct Agency Engine',
      actorRole: 'admin',
      severity: params.actionType === 'delete' ? 'warning' : 'info',
      snapshotJson: JSON.stringify({ entityId: params.entityId }),
    });
  } catch {
    // Non-blocking audit logging
  }
}

async function ensureSequenceRows(): Promise<void> {
  const entries = Object.entries(ENTITY_PREFIX_MAP) as Array<[UniversalIdEntityType, string]>;
  for (const [entityType, prefix] of entries) {
    await db
      .insert(eempIdSequences)
      .values({ entityType, prefix, lastNumber: 0 })
      .onConflictDoNothing();
  }
}

export async function mintNextEntityCode(entityType: UniversalIdEntityType): Promise<string> {
  await ensureSequenceRows();
  const prefix = ENTITY_PREFIX_MAP[entityType] || 'ITM';
  const [updated] = await db
    .update(eempIdSequences)
    .set({
      lastNumber: sql`${eempIdSequences.lastNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(eempIdSequences.entityType, entityType))
    .returning();

  const year = new Date().getFullYear();
  const seqNum = updated?.lastNumber ?? 1;
  return `${prefix}-${year}-${String(seqNum).padStart(4, '0')}`;
}

export async function registerUniversalIdRecord(input: {
  entityId?: string;
  entityType: UniversalIdEntityType;
  tenantSlug?: string;
  parentEntityId?: string;
  titleEn: string;
  titleAr?: string;
  ownerName?: string;
  ownerEmail?: string;
  priority?: UniversalPriority;
  lifecycleStatus?: UniversalLifecycleStatus;
  stageLabel?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}): Promise<UniversalIdRecord> {
  const entityId = input.entityId || (await mintNextEntityCode(input.entityType));

  const [row] = await db
    .insert(eempIdRegistry)
    .values({
      entityId,
      entityType: input.entityType,
      tenantSlug: input.tenantSlug || '_platform',
      parentEntityId: input.parentEntityId || '',
      titleEn: input.titleEn,
      titleAr: input.titleAr || input.titleEn,
      ownerName: input.ownerName || 'EEMP Operations',
      ownerEmail: input.ownerEmail || '',
      priority: input.priority || 'normal',
      lifecycleStatus: input.lifecycleStatus || 'active',
      stageLabel: input.stageLabel || 'Active',
      notes: input.notes || '',
      metadataJson: JSON.stringify(input.metadata || {}),
    })
    .onConflictDoUpdate({
      target: eempIdRegistry.entityId,
      set: {
        titleEn: input.titleEn,
        titleAr: input.titleAr || input.titleEn,
        stageLabel: input.stageLabel || 'Active',
        lifecycleStatus: input.lifecycleStatus || 'active',
        updatedAt: new Date(),
      },
    })
    .returning();

  await logAudit({
    tenantSlug: row.tenantSlug,
    actionType: 'create',
    entityType: row.entityType,
    entityId: row.entityId,
    title: `Registered ID ${row.entityId}: ${row.titleEn}`,
    summary: `Type: ${row.entityType} | Status: ${row.lifecycleStatus}`,
  });

  return mapIdRecord(row);
}

export async function ensureDirectAgencyAndIdEngineSeeded(): Promise<void> {
  if (initializedOnce) return;
  await ensureSequenceRows();

  const existingCust = await db.select({ id: eempDirectCustomers.id }).from(eempDirectCustomers).limit(1);
  if (existingCust.length > 0) {
    initializedOnce = true;
    return;
  }

  // 1. Seed core EEMP Tenants, Processes, Creations & AI Generations into Universal ID Registry
  const tnt1 = await registerUniversalIdRecord({
    entityType: 'tenant',
    tenantSlug: 'oxengl',
    titleEn: 'Oxengl Global Academy (SaaS Tenant)',
    titleAr: 'أكاديمية أوكسينجل العالمية (منشأة عميل SaaS)',
    ownerName: 'Oxengl Director',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'Live Production',
  });
  await registerUniversalIdRecord({
    entityType: 'tenant',
    tenantSlug: 'trading-ye',
    titleEn: 'Trading-YE B2B Commerce (SaaS Tenant)',
    titleAr: 'تريدنج يمن للتجارة B2B (منشأة عميل SaaS)',
    ownerName: 'Trading-YE Ops',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'Live Production',
  });
  await registerUniversalIdRecord({
    entityType: 'process',
    tenantSlug: '_platform',
    titleEn: 'Direct Customer Quote-to-Contract Fulfillment Workflow',
    titleAr: 'إجراء معالجة عروض الأسعار للعملاء المباشرين حتى العقد',
    ownerName: 'EEMP Agency Desk',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'Standard Operating Process',
  });
  await registerUniversalIdRecord({
    entityType: 'creation',
    tenantSlug: 'oxengl',
    parentEntityId: tnt1.entityId,
    titleEn: 'Bilingual 2K Social & Paid Ads Launch Asset Kit',
    titleAr: 'حزمة التصاميم الإعلانية ثنائية اللغة بدقة 2K',
    ownerName: 'EEMP Creative Studio',
    priority: 'normal',
    lifecycleStatus: 'completed',
    stageLabel: 'Approved & Delivered',
  });
  await registerUniversalIdRecord({
    entityType: 'generation',
    tenantSlug: '_platform',
    titleEn: 'AI End-to-End 30-Day Commercial Growth Blueprint',
    titleAr: 'توليد الذكاء الاصطناعي لخطة النمو التجاري لـ 30 يوماً',
    ownerName: 'EEMP AI Orchestrator',
    priority: 'normal',
    lifecycleStatus: 'completed',
    stageLabel: 'Generated & Stored',
  });

  // 2. Seed TWO Direct Marketing Customers (NO SaaS / NO Tenant Registration!)
  const cus1Code = await mintNextEntityCode('client');
  await db.insert(eempDirectCustomers).values({
    customerId: cus1Code,
    accessCode: 'ALNOOR-2026',
    companyName: 'Al-Noor Medical & Dental Group',
    contactName: 'Dr. Tariq Al-Mansoor',
    email: 'tariq@alnoor-medical.example',
    phone: '+967 777 410 220',
    whatsapp: '+967 777 410 220',
    industry: 'Healthcare & Clinics',
    countryCity: 'Sanaa / Aden',
    websiteUrl: 'https://alnoor-medical.example',
    status: 'active',
    notes: 'Direct marketing customer (non-SaaS). Wants turnkey agency marketing campaigns per project.',
  });
  await registerUniversalIdRecord({
    entityId: cus1Code,
    entityType: 'client',
    tenantSlug: 'direct_customer',
    titleEn: 'Al-Noor Medical & Dental Group (Direct Client)',
    titleAr: 'مجموعة النور الطبية وطب الأسنان (عميل مباشر)',
    ownerName: 'Dr. Tariq Al-Mansoor',
    ownerEmail: 'tariq@alnoor-medical.example',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'Direct Agency Account',
  });

  const cus2Code = await mintNextEntityCode('client');
  await db.insert(eempDirectCustomers).values({
    customerId: cus2Code,
    accessCode: 'REDSEA-2026',
    companyName: 'Red Sea Coffee Roasters & Export',
    contactName: 'Layla Al-Haddad',
    email: 'layla@redseacoffee.example',
    phone: '+966 55 812 9041',
    whatsapp: '+966 55 812 9041',
    industry: 'Food, Beverage & Export',
    countryCity: 'Riyadh / Mukalla',
    websiteUrl: 'https://redseacoffee.example',
    status: 'active',
    notes: 'Direct one-off rebranding & GCC launch campaign inquiry without SaaS subscription.',
  });
  await registerUniversalIdRecord({
    entityId: cus2Code,
    entityType: 'client',
    tenantSlug: 'direct_customer',
    titleEn: 'Red Sea Coffee Roasters & Export (Direct Client)',
    titleAr: 'محامص وتصدير بن البحر الأحمر (عميل مباشر)',
    ownerName: 'Layla Al-Haddad',
    ownerEmail: 'layla@redseacoffee.example',
    priority: 'normal',
    lifecycleStatus: 'active',
    stageLabel: 'Direct Agency Account',
  });

  // 3. Seed TWO SEPARATE Price-Offer Requests under the SAME Customer ID (cus1Code)
  // Demonstrates separate request IDs + separate per-request in-app chats for the SAME customer ID!
  const req1Code = await mintNextEntityCode('request');
  const opr1Code = await mintNextEntityCode('operation');
  const prp1Code = await mintNextEntityCode('proposal');

  const req1Lines: DirectProposalLineItem[] = [
    {
      id: 'li-1',
      titleEn: 'Full Brand Refresh + Bilingual Visual Identity System',
      titleAr: 'تحديث الهوية البصرية الكاملة باللغتين العربية والإنجليزية',
      quantity: 1,
      unitPrice: 1800,
      total: 1800,
    },
    {
      id: 'li-2',
      titleEn: '30-Day Meta, TikTok & Google Patient Acquisition Campaign',
      titleAr: 'حملة استقطاب مرضى لمدة 30 يوماً عبر ميتا وتيك توك وجوجل',
      quantity: 1,
      unitPrice: 2400,
      total: 2400,
    },
    {
      id: 'li-3',
      titleEn: 'WhatsApp Appointment Booking Funnel + Creative Reels (12 Videos)',
      titleAr: 'قمع حجز مواعيد عبر واتساب + إنتاج 12 فيديو ريلز احترافي',
      quantity: 1,
      unitPrice: 1200,
      total: 1200,
    },
  ];

  await db.insert(eempDirectPriceRequests).values({
    requestId: req1Code,
    customerId: cus1Code,
    operationId: opr1Code,
    proposalId: prp1Code,
    projectTitle: 'Q1 Dental Clinic Launch & Patient Acquisition Package',
    serviceCategoriesJson: JSON.stringify(['Brand Identity', 'Paid Ads', 'WhatsApp Funnel', 'Video Reels']),
    requirementsBrief:
      'We are opening our new specialty dental branch and need an all-inclusive marketing price offer (branding, reels, paid ads, and WhatsApp booking automation) directly delivered by EEMP without subscribing to a SaaS plan.',
    targetAudience: 'Families & professionals aged 24–55 in Sanaa & Aden',
    budgetRange: '$4,000 - $6,000',
    currency: 'USD',
    deadlineDate: '2027-01-15',
    status: 'proposal_submitted',
    proposalTitleEn: 'Turnkey Dental Branch Launch & Patient Growth Proposal',
    proposalTitleAr: 'عرض تسويقي متكامل لإطلاق فرع طب الأسنان واستقطاب المرضى',
    proposalSummaryEn:
      'EEMP delivers a complete 45-day launch sprint covering bilingual visual branding, 12 high-converting patient reels, Google/Meta geo-targeted ads, and instant WhatsApp appointment booking—no SaaS subscription needed.',
    proposalSummaryAr:
      'تقدم EEMP باقة إطلاق متكاملة لمدة 45 يوماً تشمل الهوية البصرية ثنائية اللغة و12 فيديو احترافي وحملات جوجل وميتا الموجهة جغرافياً مع حجز فوري عبر واتساب بدون أي اشتراك SaaS.',
    proposalLineItemsJson: JSON.stringify(req1Lines),
    proposalDeliverablesJson: JSON.stringify([
      'Complete bilingual brand & clinic collateral kit',
      '12 vertical clinic tour & offer reels (AR/EN)',
      'Managed Meta + Google Search ads with weekly ROAS report',
      'Direct WhatsApp booking flow + front-desk script pack',
    ]),
    proposalSubtotal: 5400,
    proposalDiscount: 400,
    proposalTax: 0,
    proposalTotal: 5000,
    proposalValidUntil: '2027-01-10',
    proposalSubmittedAt: new Date(),
  });

  await registerUniversalIdRecord({
    entityId: req1Code,
    entityType: 'request',
    tenantSlug: 'direct_customer',
    parentEntityId: cus1Code,
    titleEn: 'RFQ: Q1 Dental Clinic Launch & Patient Acquisition',
    titleAr: 'طلب عرض سعر: إطلاق فرع طب الأسنان واستقطاب المرضى',
    ownerName: 'Dr. Tariq Al-Mansoor',
    priority: 'high',
    lifecycleStatus: 'in_progress',
    stageLabel: 'Proposal Submitted',
  });
  await registerUniversalIdRecord({
    entityId: opr1Code,
    entityType: 'operation',
    tenantSlug: 'direct_customer',
    parentEntityId: req1Code,
    titleEn: 'Direct Agency Pricing & Proposal Operation (Al-Noor #1)',
    titleAr: 'عملية تسعير وإعداد عرض العميل المباشر (مجموعة النور #1)',
    ownerName: 'EEMP Agency Desk',
    priority: 'high',
    lifecycleStatus: 'in_progress',
    stageLabel: 'Awaiting Client Decision',
  });
  await registerUniversalIdRecord({
    entityId: prp1Code,
    entityType: 'proposal',
    tenantSlug: 'direct_customer',
    parentEntityId: req1Code,
    titleEn: 'EEMP Direct Proposal: Dental Branch Launch ($5,000)',
    titleAr: 'عرض EEMP المباشر: إطلاق فرع طب الأسنان (5,000$)',
    ownerName: 'EEMP Account Director',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'Sent to Direct Customer',
  });

  // SECOND request by the EXACT SAME Customer ID (cus1Code)
  const req2Code = await mintNextEntityCode('request');
  const opr2Code = await mintNextEntityCode('operation');
  await db.insert(eempDirectPriceRequests).values({
    requestId: req2Code,
    customerId: cus1Code,
    operationId: opr2Code,
    proposalId: '',
    projectTitle: 'Ramadan Medical Checkup Awareness & Billboard Campaign',
    serviceCategoriesJson: JSON.stringify(['Graphic Design', 'Outdoor Billboards', 'Social Media Management']),
    requirementsBrief:
      'Separate price offer request for our seasonal medical checkup awareness campaign: 20 social posters, 4 outdoor billboard print layouts, and sponsored social media coverage.',
    targetAudience: 'General public & corporate HR health packages',
    budgetRange: '$1,500 - $3,000',
    currency: 'USD',
    deadlineDate: '2027-02-01',
    status: 'reviewing',
  });
  await registerUniversalIdRecord({
    entityId: req2Code,
    entityType: 'request',
    tenantSlug: 'direct_customer',
    parentEntityId: cus1Code,
    titleEn: 'RFQ: Ramadan Medical Checkup & Billboard Campaign',
    titleAr: 'طلب عرض سعر: حملة الفحص الطبي واللوحات الإعلانية',
    ownerName: 'Dr. Tariq Al-Mansoor',
    priority: 'normal',
    lifecycleStatus: 'active',
    stageLabel: 'Under Agency Pricing Review',
  });
  await registerUniversalIdRecord({
    entityId: opr2Code,
    entityType: 'operation',
    tenantSlug: 'direct_customer',
    parentEntityId: req2Code,
    titleEn: 'Direct Agency Pricing Operation (Al-Noor #2)',
    titleAr: 'عملية تسعير طلب العميل المباشر (مجموعة النور #2)',
    ownerName: 'EEMP Agency Desk',
    priority: 'normal',
    lifecycleStatus: 'active',
    stageLabel: 'Scoping Deliverables',
  });

  // Request for Customer #2
  const req3Code = await mintNextEntityCode('request');
  const opr3Code = await mintNextEntityCode('operation');
  await db.insert(eempDirectPriceRequests).values({
    requestId: req3Code,
    customerId: cus2Code,
    operationId: opr3Code,
    proposalId: '',
    projectTitle: 'GCC Specialty Coffee Packaging + Export Launch Kit',
    serviceCategoriesJson: JSON.stringify(['Packaging Design', 'Brand Guidelines', 'B2B Export Deck', 'LinkedIn Ads']),
    requirementsBrief:
      'Need direct pricing for luxury Yemeni specialty coffee bag designs (3 roast SKUs), bilingual export buyer catalog PDF, and B2B LinkedIn/WhatsApp buyer outreach in Riyadh & Dubai.',
    targetAudience: 'Specialty cafes, hotels & distributors in KSA & UAE',
    budgetRange: '$3,000 - $5,500',
    currency: 'USD',
    deadlineDate: '2027-01-25',
    status: 'submitted',
  });
  await registerUniversalIdRecord({
    entityId: req3Code,
    entityType: 'request',
    tenantSlug: 'direct_customer',
    parentEntityId: cus2Code,
    titleEn: 'RFQ: GCC Specialty Coffee Packaging & Export Launch',
    titleAr: 'طلب عرض سعر: تصميم عبوات القهوة وحملة التصدير للخليج',
    ownerName: 'Layla Al-Haddad',
    priority: 'high',
    lifecycleStatus: 'active',
    stageLabel: 'New Direct Inquiry',
  });
  await registerUniversalIdRecord({
    entityId: opr3Code,
    entityType: 'operation',
    tenantSlug: 'direct_customer',
    parentEntityId: req3Code,
    titleEn: 'Direct Agency Scoping (Red Sea Coffee)',
    titleAr: 'عملية دراسة عرض العميل المباشر (بن البحر الأحمر)',
    ownerName: 'EEMP Agency Desk',
    priority: 'normal',
    lifecycleStatus: 'active',
    stageLabel: 'Intake Received',
  });

  // 4. Seed Dual-Scope In-App Chat Messages (General Customer Room + Separate Request Rooms for SAME Customer ID)
  await db.insert(eempDirectChatMessages).values([
    {
      messageId: makeShortCode('MSG'),
      customerId: cus1Code,
      requestId: '',
      chatScope: 'customer_general',
      senderRole: 'eemp_agency',
      senderName: 'EEMP Account Director',
      messageText: `Welcome Dr. Tariq! Your permanent Direct Customer ID is ${cus1Code}. You can use this General Room for overall account matters, while each individual Price Offer Request (${req1Code}, ${req2Code}) keeps its own private quotation chat.`,
      attachmentsJson: '[]',
    },
    {
      messageId: makeShortCode('MSG'),
      customerId: cus1Code,
      requestId: req1Code,
      chatScope: 'request_specific',
      senderRole: 'customer',
      senderName: 'Dr. Tariq Al-Mansoor',
      messageText: 'Hello EEMP team, please include bilingual video reels and WhatsApp appointment booking in our Q1 dental branch price offer.',
      attachmentsJson: '[]',
    },
    {
      messageId: makeShortCode('MSG'),
      customerId: cus1Code,
      requestId: req1Code,
      chatScope: 'request_specific',
      senderRole: 'eemp_agency',
      senderName: 'EEMP Agency Desk',
      messageText: `We have submitted Official Proposal ${prp1Code} ($5,000 net after $400 launch discount). You can review the line items, download the branded PDF/Excel, or reply right here with any adjustments.`,
      attachmentsJson: '[]',
    },
    {
      messageId: makeShortCode('MSG'),
      customerId: cus1Code,
      requestId: req2Code,
      chatScope: 'request_specific',
      senderRole: 'customer',
      senderName: 'Dr. Tariq Al-Mansoor',
      messageText: 'This is a separate request under our same Customer ID for our seasonal medical checkup billboard & social posters. Looking forward to your separate quotation.',
      attachmentsJson: '[]',
    },
    {
      messageId: makeShortCode('MSG'),
      customerId: cus2Code,
      requestId: req3Code,
      chatScope: 'request_specific',
      senderRole: 'customer',
      senderName: 'Layla Al-Haddad',
      messageText: 'Hi EEMP! We do not need a SaaS platform—just a direct agency quote for our 3 coffee packaging SKUs and GCC B2B export launch.',
      attachmentsJson: '[]',
    },
  ]);

  initializedOnce = true;
}

function mapIdRecord(r: typeof eempIdRegistry.$inferSelect): UniversalIdRecord {
  return {
    id: r.id,
    entityId: r.entityId,
    entityType: (r.entityType as UniversalIdEntityType) || 'operation',
    tenantSlug: r.tenantSlug,
    parentEntityId: r.parentEntityId,
    titleEn: r.titleEn,
    titleAr: r.titleAr,
    ownerName: r.ownerName,
    ownerEmail: r.ownerEmail,
    priority: (r.priority as UniversalPriority) || 'normal',
    lifecycleStatus: (r.lifecycleStatus as UniversalLifecycleStatus) || 'active',
    stageLabel: r.stageLabel,
    notes: r.notes,
    metadata: safeJsonParse<Record<string, unknown>>(r.metadataJson, {}),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function parseScopeTag(notes: string): { tenantSlug: string; tenantName: string; cleanNotes: string } {
  const m = notes.match(/^\[SCOPE:([^|\]]+)\|([^\]]*)\]\s*/);
  if (!m) {
    return { tenantSlug: '_platform', tenantName: 'EEMP', cleanNotes: notes };
  }
  return {
    tenantSlug: m[1] || '_platform',
    tenantName: m[2] || (m[1] === '_platform' ? 'EEMP' : m[1]),
    cleanNotes: notes.slice(m[0].length),
  };
}

function buildScopedNotes(tenantSlug: string, tenantName: string, baseNote: string): string {
  const slug = tenantSlug && tenantSlug !== 'eemp' ? tenantSlug : '_platform';
  const label = slug === '_platform' ? 'EEMP' : tenantName || slug;
  return `[SCOPE:${slug}|${label}] ${baseNote}`;
}

function mapCustomer(
  r: typeof eempDirectCustomers.$inferSelect,
  requestCount = 0
): DirectCustomerRecord {
  const scope = parseScopeTag(r.notes || '');
  return {
    id: r.id,
    customerId: r.customerId,
    accessCode: r.accessCode,
    companyName: r.companyName,
    contactName: r.contactName,
    email: r.email,
    phone: r.phone,
    whatsapp: r.whatsapp,
    industry: r.industry,
    countryCity: r.countryCity,
    websiteUrl: r.websiteUrl,
    status: (r.status as DirectCustomerStatus) || 'active',
    notes: scope.cleanNotes,
    tenantSlug: scope.tenantSlug,
    tenantName: scope.tenantName,
    requestCount,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapPriceRequest(
  r: typeof eempDirectPriceRequests.$inferSelect,
  scopeLookup?: Record<string, { tenantSlug: string; tenantName: string }>
): DirectPriceRequestRecord {
  const scope = scopeLookup?.[r.customerId] || { tenantSlug: '_platform', tenantName: 'EEMP' };
  return {
    id: r.id,
    requestId: r.requestId,
    customerId: r.customerId,
    tenantSlug: scope.tenantSlug,
    tenantName: scope.tenantName,
    operationId: r.operationId,
    proposalId: r.proposalId,
    projectTitle: r.projectTitle,
    serviceCategories: safeJsonParse<string[]>(r.serviceCategoriesJson, []),
    requirementsBrief: r.requirementsBrief,
    targetAudience: r.targetAudience,
    budgetRange: r.budgetRange,
    currency: (r.currency as 'USD' | 'SAR' | 'AED' | 'YER') || 'USD',
    deadlineDate: r.deadlineDate,
    status: (r.status as DirectRequestStatus) || 'submitted',
    proposalTitleEn: r.proposalTitleEn,
    proposalTitleAr: r.proposalTitleAr,
    proposalSummaryEn: r.proposalSummaryEn,
    proposalSummaryAr: r.proposalSummaryAr,
    proposalLineItems: safeJsonParse<DirectProposalLineItem[]>(r.proposalLineItemsJson, []),
    proposalDeliverables: safeJsonParse<string[]>(r.proposalDeliverablesJson, []),
    proposalSubtotal: Number(r.proposalSubtotal || 0),
    proposalDiscount: Number(r.proposalDiscount || 0),
    proposalTax: Number(r.proposalTax || 0),
    proposalTotal: Number(r.proposalTotal || 0),
    proposalValidUntil: r.proposalValidUntil,
    proposalSubmittedAt: r.proposalSubmittedAt ? r.proposalSubmittedAt.toISOString() : null,
    customerDecisionNotes: r.customerDecisionNotes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapChatMessage(r: typeof eempDirectChatMessages.$inferSelect): DirectChatMessageRecord {
  return {
    id: r.id,
    messageId: r.messageId,
    customerId: r.customerId,
    requestId: r.requestId,
    chatScope: r.chatScope === 'customer_general' ? 'customer_general' : 'request_specific',
    senderRole:
      (r.senderRole as 'customer' | 'eemp_agency' | 'ai_assistant' | 'system') || 'customer',
    senderName: r.senderName,
    messageText: r.messageText,
    attachments: safeJsonParse<DirectChatAttachment[]>(r.attachmentsJson, []),
    createdAt: r.createdAt.toISOString(),
  };
}

// ---------- DIRECT AGENCY REPO FUNCTIONS ----------

export async function getDirectAgencySnapshot(
  filterCustomerId?: string,
  filterTenantSlug?: string
): Promise<DirectAgencySnapshot> {
  await ensureDirectAgencyAndIdEngineSeeded();

  const [customersDb, requestsDb] = await Promise.all([
    filterCustomerId
      ? db
          .select()
          .from(eempDirectCustomers)
          .where(eq(eempDirectCustomers.customerId, filterCustomerId))
          .orderBy(desc(eempDirectCustomers.createdAt))
      : db.select().from(eempDirectCustomers).orderBy(desc(eempDirectCustomers.createdAt)),
    filterCustomerId
      ? db
          .select()
          .from(eempDirectPriceRequests)
          .where(eq(eempDirectPriceRequests.customerId, filterCustomerId))
          .orderBy(desc(eempDirectPriceRequests.createdAt))
      : db.select().from(eempDirectPriceRequests).orderBy(desc(eempDirectPriceRequests.createdAt)),
  ]);

  const countByCustomer: Record<string, number> = {};
  for (const req of requestsDb) {
    countByCustomer[req.customerId] = (countByCustomer[req.customerId] || 0) + 1;
  }

  const allMappedCustomers = customersDb.map((c) =>
    mapCustomer(c, countByCustomer[c.customerId] || 0)
  );
  const scopeLookup: Record<string, { tenantSlug: string; tenantName: string }> = {};
  for (const c of allMappedCustomers) {
    scopeLookup[c.customerId] = {
      tenantSlug: c.tenantSlug || '_platform',
      tenantName: c.tenantName || 'EEMP',
    };
  }

  const normalizedFilterSlug =
    filterTenantSlug && filterTenantSlug !== 'all'
      ? filterTenantSlug === 'eemp'
        ? '_platform'
        : filterTenantSlug
      : undefined;

  const customers = normalizedFilterSlug
    ? allMappedCustomers.filter((c) => (c.tenantSlug || '_platform') === normalizedFilterSlug)
    : allMappedCustomers;
  const allowedCustomerIds = new Set(customers.map((c) => c.customerId));

  const requests = requestsDb
    .map((r) => mapPriceRequest(r, scopeLookup))
    .filter((r) => !normalizedFilterSlug || allowedCustomerIds.has(r.customerId));

  return {
    customers,
    requests,
    stats: {
      totalCustomers: customers.filter((c) => c.status === 'active').length,
      activeRequests: requests.filter((r) => !['archived', 'cancelled'].includes(r.status)).length,
      proposalsSubmitted: requests.filter((r) => Boolean(r.proposalId)).length,
      acceptedProposals: requests.filter((r) => r.status === 'accepted').length,
      totalQuotedValueUsd: Number(
        requests
          .filter((r) => !['cancelled', 'archived'].includes(r.status))
          .reduce((acc, r) => acc + r.proposalTotal, 0)
          .toFixed(2)
      ),
    },
  };
}

export async function lookupDirectCustomerByCodeOrEmail(query: string): Promise<{
  customer: DirectCustomerRecord;
  requests: DirectPriceRequestRecord[];
} | null> {
  await ensureDirectAgencyAndIdEngineSeeded();
  const q = query.trim();
  if (!q) return null;

  const found = await db
    .select()
    .from(eempDirectCustomers)
    .where(
      or(
        eq(eempDirectCustomers.customerId, q.toUpperCase()),
        eq(eempDirectCustomers.accessCode, q.toUpperCase()),
        ilike(eempDirectCustomers.email, q)
      )
    )
    .limit(1);

  if (found.length === 0) return null;
  const cust = found[0];
  const reqs = await db
    .select()
    .from(eempDirectPriceRequests)
    .where(eq(eempDirectPriceRequests.customerId, cust.customerId))
    .orderBy(desc(eempDirectPriceRequests.createdAt));

  const mappedCust = mapCustomer(cust, reqs.length);
  const scopeLookup = {
    [cust.customerId]: {
      tenantSlug: mappedCust.tenantSlug || '_platform',
      tenantName: mappedCust.tenantName || 'End-to-End Marketing Platform (EEMP)',
    },
  };
  return {
    customer: mappedCust,
    requests: reqs.map((r) => mapPriceRequest(r, scopeLookup)),
  };
}

export async function submitDirectPriceOfferRequest(input: {
  existingCustomerId?: string;
  tenantSlug?: string;
  tenantName?: string;
  companyName: string;
  contactName: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  industry?: string;
  countryCity?: string;
  websiteUrl?: string;
  projectTitle: string;
  serviceCategories: string[];
  requirementsBrief: string;
  targetAudience?: string;
  budgetRange?: string;
  currency?: 'USD' | 'SAR' | 'AED' | 'YER';
  deadlineDate?: string;
}): Promise<{ customer: DirectCustomerRecord; request: DirectPriceRequestRecord; isReturningCustomer: boolean }> {
  await ensureDirectAgencyAndIdEngineSeeded();

  const normalizedTenantSlug =
    input.tenantSlug && input.tenantSlug !== 'eemp' ? input.tenantSlug.trim() : '_platform';
  const normalizedTenantName =
    normalizedTenantSlug === '_platform'
      ? 'EEMP'
      : input.tenantName?.trim() || normalizedTenantSlug;

  let customerRow: typeof eempDirectCustomers.$inferSelect | undefined;
  let isReturningCustomer = false;

  if (input.existingCustomerId) {
    const byId = await db
      .select()
      .from(eempDirectCustomers)
      .where(eq(eempDirectCustomers.customerId, input.existingCustomerId.trim().toUpperCase()))
      .limit(1);
    if (byId.length > 0) {
      customerRow = byId[0];
      isReturningCustomer = true;
    }
  }

  if (!customerRow && input.email) {
    const byEmail = await db
      .select()
      .from(eempDirectCustomers)
      .where(ilike(eempDirectCustomers.email, input.email.trim()));
    const sameScopeMatch = byEmail.find(
      (row) => parseScopeTag(row.notes || '').tenantSlug === normalizedTenantSlug
    );
    if (sameScopeMatch) {
      customerRow = sameScopeMatch;
      isReturningCustomer = true;
    }
  }

  if (!customerRow) {
    const newCustomerId = await mintNextEntityCode('client');
    const codePrefix =
      normalizedTenantSlug === '_platform'
        ? 'EEMP'
        : normalizedTenantSlug.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TNT';
    const accessCode = `${codePrefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [insertedCust] = await db
      .insert(eempDirectCustomers)
      .values({
        customerId: newCustomerId,
        accessCode,
        companyName: input.companyName,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone || '',
        whatsapp: input.whatsapp || input.phone || '',
        industry: input.industry || 'General Commercial',
        countryCity: input.countryCity || '',
        websiteUrl: input.websiteUrl || '',
        status: 'active',
        notes: buildScopedNotes(
          normalizedTenantSlug,
          normalizedTenantName,
          normalizedTenantSlug === '_platform'
            ? 'Direct EEMP customer account created via Price Offer Request.'
            : `Direct customer account of ${normalizedTenantName} created via Price Offer Request.`
        ),
      })
      .returning();
    customerRow = insertedCust;

    await registerUniversalIdRecord({
      entityId: newCustomerId,
      entityType: 'client',
      tenantSlug: normalizedTenantSlug === '_platform' ? 'direct_customer' : normalizedTenantSlug,
      titleEn: `${input.companyName} (Direct Customer — ${normalizedTenantName})`,
      titleAr: `${input.companyName} (عميل مباشر — ${normalizedTenantName})`,
      ownerName: input.contactName,
      ownerEmail: input.email,
      priority: 'high',
      lifecycleStatus: 'active',
      stageLabel:
        normalizedTenantSlug === '_platform'
          ? 'EEMP Direct Customer'
          : `${normalizedTenantName} Direct Customer`,
    });

    await db.insert(eempDirectChatMessages).values({
      messageId: makeShortCode('MSG'),
      customerId: newCustomerId,
      requestId: '',
      chatScope: 'customer_general',
      senderRole: 'system',
      senderName: `${normalizedTenantName} Direct Desk`,
      messageText: `Welcome ${input.contactName}! You are now a registered Direct Customer of ${normalizedTenantName}. Customer ID: ${newCustomerId} | Access Code: ${accessCode}. Use this channel or any Request Chat anytime.`,
      attachmentsJson: '[]',
    });
  }

  const requestId = await mintNextEntityCode('request');
  const operationId = await mintNextEntityCode('operation');
  const customerScope = parseScopeTag(customerRow.notes || '');

  const [createdReq] = await db
    .insert(eempDirectPriceRequests)
    .values({
      requestId,
      customerId: customerRow.customerId,
      operationId,
      proposalId: '',
      projectTitle: input.projectTitle,
      serviceCategoriesJson: JSON.stringify(input.serviceCategories || []),
      requirementsBrief: input.requirementsBrief,
      targetAudience: input.targetAudience || '',
      budgetRange: input.budgetRange || '$2,000 - $5,000',
      currency: input.currency || 'USD',
      deadlineDate: input.deadlineDate || '',
      status: 'submitted',
    })
    .returning();

  const registryTenant =
    customerScope.tenantSlug === '_platform' ? 'direct_customer' : customerScope.tenantSlug;

  await Promise.all([
    registerUniversalIdRecord({
      entityId: requestId,
      entityType: 'request',
      tenantSlug: registryTenant,
      parentEntityId: customerRow.customerId,
      titleEn: `RFQ (${customerScope.tenantName}): ${input.projectTitle}`,
      titleAr: `طلب عرض سعر (${customerScope.tenantName}): ${input.projectTitle}`,
      ownerName: customerRow.contactName,
      ownerEmail: customerRow.email,
      priority: 'high',
      lifecycleStatus: 'active',
      stageLabel: `Submitted — Awaiting ${customerScope.tenantName} Proposal`,
    }),
    registerUniversalIdRecord({
      entityId: operationId,
      entityType: 'operation',
      tenantSlug: registryTenant,
      parentEntityId: requestId,
      titleEn: `Direct Proposal Fulfillment (${customerRow.companyName} -> ${customerScope.tenantName})`,
      titleAr: `إعداد عرض سعر مباشر (${customerRow.companyName} ← ${customerScope.tenantName})`,
      ownerName: `${customerScope.tenantName} Desk`,
      priority: 'high',
      lifecycleStatus: 'active',
      stageLabel: 'Intake Received',
    }),
    db.insert(eempDirectChatMessages).values({
      messageId: makeShortCode('MSG'),
      customerId: customerRow.customerId,
      requestId,
      chatScope: 'request_specific',
      senderRole: 'customer',
      senderName: customerRow.contactName,
      messageText: `New Price Offer Request ${requestId} submitted to ${customerScope.tenantName} for "${input.projectTitle}". Brief: ${input.requirementsBrief}`,
      attachmentsJson: '[]',
    }),
  ]);

  return {
    customer: mapCustomer(customerRow),
    request: mapPriceRequest(createdReq),
    isReturningCustomer,
  };
}

export async function submitEempProposalForDirectRequest(
  requestId: string,
  input: {
    proposalTitleEn: string;
    proposalTitleAr?: string;
    proposalSummaryEn: string;
    proposalSummaryAr?: string;
    proposalLineItems: DirectProposalLineItem[];
    proposalDeliverables: string[];
    proposalDiscount?: number;
    proposalTax?: number;
    proposalValidUntil?: string;
    currency?: 'USD' | 'SAR' | 'AED' | 'YER';
    submittedBy?: string;
  }
): Promise<DirectPriceRequestRecord | null> {
  await ensureDirectAgencyAndIdEngineSeeded();
  const [existing] = await db
    .select()
    .from(eempDirectPriceRequests)
    .where(eq(eempDirectPriceRequests.requestId, requestId))
    .limit(1);

  if (!existing) return null;

  const proposalId = existing.proposalId || (await mintNextEntityCode('proposal'));
  const subtotal = Number(
    input.proposalLineItems.reduce((sum, item) => sum + Number(item.total || item.quantity * item.unitPrice), 0).toFixed(2)
  );
  const discount = Math.max(0, Number(input.proposalDiscount || 0));
  const tax = Math.max(0, Number(input.proposalTax || 0));
  const total = Math.max(0, Number((subtotal - discount + tax).toFixed(2)));
  const currency = input.currency || (existing.currency as 'USD' | 'SAR' | 'AED' | 'YER') || 'USD';

  const [updated] = await db
    .update(eempDirectPriceRequests)
    .set({
      proposalId,
      currency,
      proposalTitleEn: input.proposalTitleEn,
      proposalTitleAr: input.proposalTitleAr || input.proposalTitleEn,
      proposalSummaryEn: input.proposalSummaryEn,
      proposalSummaryAr: input.proposalSummaryAr || input.proposalSummaryEn,
      proposalLineItemsJson: JSON.stringify(input.proposalLineItems),
      proposalDeliverablesJson: JSON.stringify(input.proposalDeliverables),
      proposalSubtotal: subtotal,
      proposalDiscount: discount,
      proposalTax: tax,
      proposalTotal: total,
      proposalValidUntil: input.proposalValidUntil || '2027-01-31',
      proposalSubmittedAt: new Date(),
      status: 'proposal_submitted',
      updatedAt: new Date(),
    })
    .where(eq(eempDirectPriceRequests.id, existing.id))
    .returning();

  await Promise.all([
    registerUniversalIdRecord({
      entityId: proposalId,
      entityType: 'proposal',
      tenantSlug: 'direct_customer',
      parentEntityId: existing.requestId,
      titleEn: `${input.proposalTitleEn} (${currency} ${total.toLocaleString()})`,
      titleAr: `${input.proposalTitleAr || input.proposalTitleEn} (${currency} ${total.toLocaleString()})`,
      ownerName: input.submittedBy || 'EEMP Account Director',
      priority: 'high',
      lifecycleStatus: 'active',
      stageLabel: 'Submitted to Direct Customer',
    }),
    db
      .update(eempIdRegistry)
      .set({
        lifecycleStatus: 'in_progress',
        stageLabel: `Proposal ${proposalId} Submitted`,
        updatedAt: new Date(),
      })
      .where(eq(eempIdRegistry.entityId, existing.requestId)),
    db.insert(eempDirectChatMessages).values({
      messageId: makeShortCode('MSG'),
      customerId: existing.customerId,
      requestId: existing.requestId,
      chatScope: 'request_specific',
      senderRole: 'eemp_agency',
      senderName: input.submittedBy || 'EEMP Agency Desk',
      messageText: `Official Proposal ${proposalId} submitted for "${existing.projectTitle}" — Total: ${currency} ${total.toLocaleString()}. Review line items, download PDF/Excel, or reply here to approve or adjust scope.`,
      attachmentsJson: '[]',
    }),
  ]);

  return mapPriceRequest(updated);
}

export async function updateDirectPriceRequest(
  id: number,
  patch: Partial<{
    projectTitle: string;
    requirementsBrief: string;
    budgetRange: string;
    deadlineDate: string;
    status: DirectRequestStatus;
    customerDecisionNotes: string;
  }>
): Promise<DirectPriceRequestRecord | null> {
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.projectTitle !== undefined) values.projectTitle = patch.projectTitle;
  if (patch.requirementsBrief !== undefined) values.requirementsBrief = patch.requirementsBrief;
  if (patch.budgetRange !== undefined) values.budgetRange = patch.budgetRange;
  if (patch.deadlineDate !== undefined) values.deadlineDate = patch.deadlineDate;
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.customerDecisionNotes !== undefined) values.customerDecisionNotes = patch.customerDecisionNotes;

  const [updated] = await db
    .update(eempDirectPriceRequests)
    .set(values)
    .where(eq(eempDirectPriceRequests.id, id))
    .returning();

  if (!updated) return null;

  if (patch.status) {
    const mappedLifecycle: UniversalLifecycleStatus =
      patch.status === 'accepted'
        ? 'completed'
        : patch.status === 'archived'
        ? 'archived'
        : patch.status === 'cancelled'
        ? 'cancelled'
        : 'in_progress';

    await db
      .update(eempIdRegistry)
      .set({
        lifecycleStatus: mappedLifecycle,
        stageLabel: patch.status.replace('_', ' '),
        updatedAt: new Date(),
      })
      .where(eq(eempIdRegistry.entityId, updated.requestId));

    if (patch.status === 'accepted' || patch.status === 'negotiating') {
      await db.insert(eempDirectChatMessages).values({
        messageId: makeShortCode('MSG'),
        customerId: updated.customerId,
        requestId: updated.requestId,
        chatScope: 'request_specific',
        senderRole: 'customer',
        senderName: 'Direct Customer',
        messageText:
          patch.status === 'accepted'
            ? `Proposal ${updated.proposalId || updated.requestId} ACCEPTED! ${patch.customerDecisionNotes || 'Please proceed with kickoff and contract.'}`
            : `Requested revision on ${updated.proposalId || updated.requestId}: ${patch.customerDecisionNotes || 'Please adjust scope/pricing.'}`,
        attachmentsJson: '[]',
      });
    }
  }

  return mapPriceRequest(updated);
}

export async function deleteDirectPriceRequest(
  id: number,
  tenantSlug?: string
): Promise<boolean> {
  const [existing] = await db
    .select()
    .from(eempDirectPriceRequests)
    .where(eq(eempDirectPriceRequests.id, id))
    .limit(1);
  if (!existing) return false;

  let resolvedTenantSlug = 'direct_customer';
  if (tenantSlug && tenantSlug !== 'all') {
    const normalizedFilter = tenantSlug === 'eemp' ? '_platform' : tenantSlug.trim();
    const [cust] = await db
      .select()
      .from(eempDirectCustomers)
      .where(eq(eempDirectCustomers.customerId, existing.customerId))
      .limit(1);
    const scope = parseScopeTag(cust?.notes || '');
    if (scope.tenantSlug !== normalizedFilter) {
      return false;
    }
    resolvedTenantSlug = scope.tenantSlug;
  }

  await db.delete(eempDirectPriceRequests).where(eq(eempDirectPriceRequests.id, id));
  await db
    .update(eempIdRegistry)
    .set({ lifecycleStatus: 'cancelled', stageLabel: 'Deleted by Operator', updatedAt: new Date() })
    .where(eq(eempIdRegistry.entityId, existing.requestId));

  await logAudit({
    tenantSlug: resolvedTenantSlug,
    actionType: 'delete',
    entityType: 'request',
    entityId: existing.requestId,
    title: `Deleted Direct Request ${existing.requestId}`,
    summary: existing.projectTitle,
  });
  return true;
}

export async function updateDirectCustomer(
  id: number,
  patch: Partial<{
    companyName: string;
    contactName: string;
    email: string;
    phone: string;
    whatsapp: string;
    industry: string;
    status: DirectCustomerStatus;
    notes: string;
  }>
): Promise<DirectCustomerRecord | null> {
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.companyName !== undefined) values.companyName = patch.companyName;
  if (patch.contactName !== undefined) values.contactName = patch.contactName;
  if (patch.email !== undefined) values.email = patch.email;
  if (patch.phone !== undefined) values.phone = patch.phone;
  if (patch.whatsapp !== undefined) values.whatsapp = patch.whatsapp;
  if (patch.industry !== undefined) values.industry = patch.industry;
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.notes !== undefined) values.notes = patch.notes;

  const [updated] = await db
    .update(eempDirectCustomers)
    .set(values)
    .where(eq(eempDirectCustomers.id, id))
    .returning();

  if (!updated) return null;

  if (patch.status) {
    await db
      .update(eempIdRegistry)
      .set({ lifecycleStatus: patch.status, updatedAt: new Date() })
      .where(eq(eempIdRegistry.entityId, updated.customerId));
  }
  return mapCustomer(updated);
}

// ---------- DUAL-SCOPE DIRECT CHAT (PER CUSTOMER + PER REQUEST) ----------

export async function getDirectChatMessages(params: {
  customerId: string;
  chatScope: 'customer_general' | 'request_specific';
  requestId?: string;
}): Promise<DirectChatMessageRecord[]> {
  await ensureDirectAgencyAndIdEngineSeeded();
  const cond =
    params.chatScope === 'customer_general'
      ? and(
          eq(eempDirectChatMessages.customerId, params.customerId),
          eq(eempDirectChatMessages.chatScope, 'customer_general')
        )
      : and(
          eq(eempDirectChatMessages.customerId, params.customerId),
          eq(eempDirectChatMessages.chatScope, 'request_specific'),
          eq(eempDirectChatMessages.requestId, params.requestId || '')
        );

  const rows = await db
    .select()
    .from(eempDirectChatMessages)
    .where(cond)
    .orderBy(asc(eempDirectChatMessages.createdAt));

  return rows.map(mapChatMessage);
}

export async function postDirectChatMessage(input: {
  customerId: string;
  chatScope: 'customer_general' | 'request_specific';
  requestId?: string;
  senderRole: 'customer' | 'eemp_agency' | 'ai_assistant' | 'system';
  senderName: string;
  messageText: string;
  attachments?: DirectChatAttachment[];
}): Promise<DirectChatMessageRecord> {
  await ensureDirectAgencyAndIdEngineSeeded();
  const [created] = await db
    .insert(eempDirectChatMessages)
    .values({
      messageId: makeShortCode('MSG'),
      customerId: input.customerId,
      requestId: input.chatScope === 'customer_general' ? '' : input.requestId || '',
      chatScope: input.chatScope,
      senderRole: input.senderRole,
      senderName: input.senderName,
      messageText: input.messageText,
      attachmentsJson: JSON.stringify(input.attachments || []),
    })
    .returning();

  return mapChatMessage(created);
}

// ---------- UNIVERSAL ID ENGINE & FULL CONTROL PANEL ----------

export async function getUniversalIdRegistrySnapshot(filters?: {
  entityType?: string;
  status?: string;
  search?: string;
  tenantSlug?: string;
}): Promise<UniversalIdRegistrySnapshot> {
  await ensureDirectAgencyAndIdEngineSeeded();

  const scopedTenant =
    filters?.tenantSlug && filters.tenantSlug !== 'all' ? filters.tenantSlug.trim() : null;

  const [sequencesDb, allRecordsDb] = await Promise.all([
    db.select().from(eempIdSequences).orderBy(asc(eempIdSequences.prefix)),
    scopedTenant
      ? db
          .select()
          .from(eempIdRegistry)
          .where(eq(eempIdRegistry.tenantSlug, scopedTenant))
          .orderBy(desc(eempIdRegistry.updatedAt))
      : db.select().from(eempIdRegistry).orderBy(desc(eempIdRegistry.updatedAt)),
  ]);

  const countsByType: Record<string, number> = {};
  const countsByStatus: Record<string, number> = {};
  for (const r of allRecordsDb) {
    countsByType[r.entityType] = (countsByType[r.entityType] || 0) + 1;
    countsByStatus[r.lifecycleStatus] = (countsByStatus[r.lifecycleStatus] || 0) + 1;
  }

  let filtered = allRecordsDb;
  if (filters?.entityType && filters.entityType !== 'all') {
    filtered = filtered.filter((r) => r.entityType === filters.entityType);
  }
  if (filters?.status && filters.status !== 'all') {
    filtered = filtered.filter((r) => r.lifecycleStatus === filters.status);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.entityId.toLowerCase().includes(q) ||
        r.titleEn.toLowerCase().includes(q) ||
        r.titleAr.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.parentEntityId.toLowerCase().includes(q)
    );
  }

  return {
    sequences: sequencesDb.map((s) => ({
      entityType: s.entityType as UniversalIdEntityType,
      prefix: s.prefix,
      lastNumber: s.lastNumber,
      updatedAt: s.updatedAt.toISOString(),
    })),
    records: filtered.map(mapIdRecord),
    countsByType,
    countsByStatus,
  };
}

export async function updateUniversalIdRecord(
  id: number,
  patch: Partial<{
    titleEn: string;
    titleAr: string;
    ownerName: string;
    ownerEmail: string;
    priority: UniversalPriority;
    lifecycleStatus: UniversalLifecycleStatus;
    stageLabel: string;
    notes: string;
    metadata: Record<string, unknown>;
  }>,
  tenantSlug?: string
): Promise<UniversalIdRecord | null> {
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.titleEn !== undefined) values.titleEn = patch.titleEn;
  if (patch.titleAr !== undefined) values.titleAr = patch.titleAr;
  if (patch.ownerName !== undefined) values.ownerName = patch.ownerName;
  if (patch.ownerEmail !== undefined) values.ownerEmail = patch.ownerEmail;
  if (patch.priority !== undefined) values.priority = patch.priority;
  if (patch.lifecycleStatus !== undefined) values.lifecycleStatus = patch.lifecycleStatus;
  if (patch.stageLabel !== undefined) values.stageLabel = patch.stageLabel;
  if (patch.notes !== undefined) values.notes = patch.notes;
  if (patch.metadata !== undefined) values.metadataJson = JSON.stringify(patch.metadata);

  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempIdRegistry.id, id), eq(eempIdRegistry.tenantSlug, tenantSlug))
      : eq(eempIdRegistry.id, id);

  const [updated] = await db
    .update(eempIdRegistry)
    .set(values)
    .where(cond)
    .returning();

  if (!updated) return null;

  // Cascade archive / cancel / active status to linked Direct Customer or Direct Request if applicable
  if (patch.lifecycleStatus) {
    if (updated.entityType === 'client' && ['active', 'archived', 'cancelled'].includes(patch.lifecycleStatus)) {
      await db
        .update(eempDirectCustomers)
        .set({ status: patch.lifecycleStatus, updatedAt: new Date() })
        .where(eq(eempDirectCustomers.customerId, updated.entityId));
    }
    if (updated.entityType === 'request' && ['archived', 'cancelled'].includes(patch.lifecycleStatus)) {
      await db
        .update(eempDirectPriceRequests)
        .set({ status: patch.lifecycleStatus, updatedAt: new Date() })
        .where(eq(eempDirectPriceRequests.requestId, updated.entityId));
    }
  }

  await logAudit({
    tenantSlug: updated.tenantSlug,
    actionType: 'update',
    entityType: updated.entityType,
    entityId: updated.entityId,
    title: `Control Panel Update: ${updated.entityId} -> ${updated.lifecycleStatus}`,
    summary: `${updated.titleEn} | Stage: ${updated.stageLabel}`,
  });

  return mapIdRecord(updated);
}

export async function deleteUniversalIdRecord(
  id: number,
  tenantSlug?: string
): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempIdRegistry.id, id), eq(eempIdRegistry.tenantSlug, tenantSlug))
      : eq(eempIdRegistry.id, id);
  const [existing] = await db
    .select()
    .from(eempIdRegistry)
    .where(cond)
    .limit(1);

  if (!existing) return false;
  await db.delete(eempIdRegistry).where(cond);

  await logAudit({
    tenantSlug: existing.tenantSlug,
    actionType: 'delete',
    entityType: existing.entityType,
    entityId: existing.entityId,
    title: `Deleted ID Record ${existing.entityId}`,
    summary: existing.titleEn,
  });

  return true;
}
