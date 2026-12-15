import crypto from 'node:crypto';
import { and, desc, eq, or } from 'drizzle-orm';
import { db } from './index.ts';

const getDb = () => db;
import {
  eempContracts,
  eempLocations,
  eempProposals,
  eempRfpMessages,
} from './schema.ts';
import type {
  ContractClause,
  ContractRecord,
  ContractStatus,
  DealsAndLocationsSnapshot,
  OfficeLocationRecord,
  PortalScope,
  ProposalDeliverable,
  ProposalRecord,
  ProposalRecordType,
  ProposalStatus,
  QuotationLineItem,
  RfpChatAttachment,
  RfpChatMessage,
  RfpSenderRole,
} from '../types/dealsMaps';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function computeQuotationTotals(
  lineItems: QuotationLineItem[],
  discountPercent: number,
  taxPercent: number
): { subtotalAmount: number; totalAmount: number } {
  const subtotal = lineItems.reduce((sum, item) => {
    const qty = Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 0;
    const price = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
    const itemDisc = Math.min(Math.max(Number(item.discountPercent) || 0, 0), 100);
    return sum + qty * price * (1 - itemDisc / 100);
  }, 0);
  const globalDisc = Math.min(Math.max(Number(discountPercent) || 0, 0), 100);
  const afterDiscount = subtotal * (1 - globalDisc / 100);
  const tax = Math.min(Math.max(Number(taxPercent) || 0, 0), 50);
  const total = afterDiscount * (1 + tax / 100);
  return {
    subtotalAmount: Math.round(subtotal * 100) / 100,
    totalAmount: Math.round(total * 100) / 100,
  };
}

function mapProposal(row: typeof eempProposals.$inferSelect): ProposalRecord {
  return {
    id: row.id,
    proposalCode: row.proposalCode,
    tenantSlug: row.tenantSlug,
    portalScope: (row.portalScope as PortalScope) || 'eemp',
    recordType: (row.recordType as ProposalRecordType) || 'proposal',
    title: row.title,
    clientName: row.clientName,
    clientCompany: row.clientCompany,
    clientEmail: row.clientEmail,
    clientWhatsapp: row.clientWhatsapp,
    currency: (row.currency as ProposalRecord['currency']) || 'USD',
    executiveSummaryEn: row.executiveSummaryEn,
    executiveSummaryAr: row.executiveSummaryAr,
    scopeDeliverables: safeJsonParse<ProposalDeliverable[]>(row.scopeDeliverablesJson, []),
    lineItems: safeJsonParse<QuotationLineItem[]>(row.lineItemsJson, []),
    subtotalAmount: Number(row.subtotalAmount) || 0,
    discountPercent: Number(row.discountPercent) || 0,
    taxPercent: Number(row.taxPercent) || 0,
    totalAmount: Number(row.totalAmount) || 0,
    validUntil: row.validUntil,
    paymentTerms: row.paymentTerms,
    status: (row.status as ProposalStatus) || 'draft',
    sharedViaEmailAt: row.sharedViaEmailAt ? row.sharedViaEmailAt.toISOString() : null,
    sharedViaWhatsappAt: row.sharedViaWhatsappAt ? row.sharedViaWhatsappAt.toISOString() : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapMessage(row: typeof eempRfpMessages.$inferSelect): RfpChatMessage {
  return {
    id: row.id,
    proposalId: row.proposalId,
    tenantSlug: row.tenantSlug,
    senderRole: (row.senderRole as RfpSenderRole) || 'eemp_agency',
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    body: row.body,
    attachments: safeJsonParse<RfpChatAttachment[]>(row.attachmentsJson, []),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapContract(row: typeof eempContracts.$inferSelect): ContractRecord {
  return {
    id: row.id,
    contractCode: row.contractCode,
    proposalId: row.proposalId,
    tenantSlug: row.tenantSlug,
    titleEn: row.titleEn,
    titleAr: row.titleAr,
    contractType: row.contractType,
    jurisdiction: row.jurisdiction,
    currency: (row.currency as ContractRecord['currency']) || 'USD',
    totalValue: Number(row.totalValue) || 0,
    clauses: safeJsonParse<ContractClause[]>(row.clausesJson, []),
    specialTerms: row.specialTerms,
    status: (row.status as ContractStatus) || 'draft',
    agencySignerName: row.agencySignerName,
    agencySignerTitle: row.agencySignerTitle,
    agencySignatureDataUrl: row.agencySignatureDataUrl,
    agencySignedAt: row.agencySignedAt ? row.agencySignedAt.toISOString() : null,
    clientSignerName: row.clientSignerName,
    clientSignerTitle: row.clientSignerTitle,
    clientSignatureDataUrl: row.clientSignatureDataUrl,
    clientSignedAt: row.clientSignedAt ? row.clientSignedAt.toISOString() : null,
    verificationHash: row.verificationHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapLocation(row: typeof eempLocations.$inferSelect): OfficeLocationRecord {
  return {
    id: row.id,
    tenantSlug: row.tenantSlug,
    portalScope: (row.portalScope as PortalScope) || 'eemp',
    branchNameEn: row.branchNameEn,
    branchNameAr: row.branchNameAr,
    roleLabel: row.roleLabel,
    addressLine: row.addressLine,
    city: row.city,
    country: row.country,
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    workingHours: row.workingHours,
    lat: Number(row.lat),
    lng: Number(row.lng),
    placeId: row.placeId,
    isPrimary: row.isPrimary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureDealsAndLocationsSeeded(): Promise<void> {
  const db = getDb();

  const existingProposals = await db.select().from(eempProposals).limit(1);
  if (existingProposals.length === 0) {
    const items1: QuotationLineItem[] = [
      {
        id: 'li_1',
        category: 'Strategy & Brand',
        description: 'Bilingual Go-to-Market Strategy, Brand Identity Kit & Corporate Docs',
        unit: 'Package',
        qty: 1,
        unitPrice: 2400,
        discountPercent: 0,
      },
      {
        id: 'li_2',
        category: 'Performance Ads',
        description: 'Multi-Channel Paid Media Setup (Meta, Google Search, LinkedIn, WhatsApp CTWA)',
        unit: 'Months',
        qty: 3,
        unitPrice: 1200,
        discountPercent: 5,
      },
      {
        id: 'li_3',
        category: 'Creative & Video',
        description: '12 Custom 2K Ad Creatives + 3 Vertical 720p AI Promo Reels',
        unit: 'Pack',
        qty: 1,
        unitPrice: 1450,
        discountPercent: 0,
      },
    ];
    const totals1 = computeQuotationTotals(items1, 5, 0);

    const [p1] = await db
      .insert(eempProposals)
      .values({
        proposalCode: 'EEMP-RFP-2026-101',
        tenantSlug: '_platform',
        portalScope: 'eemp',
        recordType: 'proposal',
        title: 'Q1–Q2 Full-Funnel Digital Growth, Brand Identity & AI Media Proposal',
        clientName: 'Eng. Tariq Al-Mansoor',
        clientCompany: 'Al-Binaa Industrial Group',
        clientEmail: 'tariq@albinaa-group.ye',
        clientWhatsapp: '+967771204500',
        currency: 'USD',
        executiveSummaryEn:
          'A turnkey bilingual acquisition, brand modernization, and performance media program engineered to generate qualified B2B industrial inquiries across Yemen and GCC corridors.',
        executiveSummaryAr:
          'برنامج نمو رقمي وتحديث هوية وحملات أداء ثنائي اللغة مصمم لتوليد عملاء شركات مؤهلين في اليمن والخليج بعائد استثمار قابل للقياس.',
        scopeDeliverablesJson: JSON.stringify([
          {
            id: 'del_1',
            titleEn: 'Complete Bilingual Brand Guidelines, Stationery & Proposal Templates',
            titleAr: 'دليل الهوية البصرية الكامل والمطبوعات الرسمية وقوالب العروض',
            timeline: 'Week 1–2',
          },
          {
            id: 'del_2',
            titleEn: 'Omnichannel Paid Acquisition & WhatsApp Business Lead Funnel',
            titleAr: 'حملات الاستحواذ المدفوعة ومسار تحويل عملاء واتساب للأعمال',
            timeline: 'Week 3–12',
          },
          {
            id: 'del_3',
            titleEn: 'AI Creative Pack (12 Graphics + 3 Commercial Promo Videos)',
            titleAr: 'حزمة الإبداع بالذكاء الاصطناعي (12 تصميم + 3 فيديوهات ترويجية)',
            timeline: 'Week 2–4',
          },
        ]),
        lineItemsJson: JSON.stringify(items1),
        subtotalAmount: totals1.subtotalAmount,
        discountPercent: 5,
        taxPercent: 0,
        totalAmount: totals1.totalAmount,
        validUntil: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
        paymentTerms: '50% upon contract execution, 30% on campaign launch, 20% at Day 45 review',
        status: 'negotiating',
        createdBy: 'EEMP Executive Sales Desk',
      })
      .returning();

    const items2: QuotationLineItem[] = [
      {
        id: 'li_t1',
        category: 'Response to Offer',
        description: 'Tenant White-Label Portal, Recruitment Ads & Employer Branding Kit',
        unit: 'Project',
        qty: 1,
        unitPrice: 1850,
        discountPercent: 0,
      },
      {
        id: 'li_t2',
        category: 'WhatsApp & CRM',
        description: 'Automated Candidate Intake Funnel & Monthly KPI Reporting',
        unit: 'Months',
        qty: 2,
        unitPrice: 650,
        discountPercent: 0,
      },
    ];
    const totals2 = computeQuotationTotals(items2, 0, 0);

    const [p2] = await db
      .insert(eempProposals)
      .values({
        proposalCode: 'YEJ-QTE-2026-204',
        tenantSlug: 'ye-jobs',
        portalScope: 'tenant',
        recordType: 'offer_response',
        title: 'Response to RFP: Enterprise Talent Acquisition & Employer Campaign',
        clientName: 'Faisal Al-Haddad',
        clientCompany: 'Red Sea Trade & Distribution',
        clientEmail: 'faisal@redseatrade.online',
        clientWhatsapp: '+967733881120',
        currency: 'USD',
        executiveSummaryEn:
          'Formal technical and commercial response to Red Sea Trade RFP for high-velocity engineering and commercial hiring campaigns powered by Ye-Jobs & EEMP Media Studio.',
        executiveSummaryAr:
          'رد فني ومالي رسمي على طلب عرض الأسعار لحملات استقطاب الكفاءات الهندسية والتجارية عبر منصة وظائف اليمن واستوديو EEMP.',
        scopeDeliverablesJson: JSON.stringify([
          {
            id: 'del_t1',
            titleEn: 'Dedicated Employer Brand Microsite & 10 Bilingual Role Cards',
            titleAr: 'صفحة العلامة التجارية لصاحب العمل و10 بطاقات وظائف ثنائية اللغة',
            timeline: 'Week 1',
          },
          {
            id: 'del_t2',
            titleEn: 'Targeted LinkedIn, Meta & WhatsApp Candidate Screening Funnel',
            titleAr: 'مسار استقطاب وفرز المرشحين عبر لينكدإن وميتا وواتساب',
            timeline: 'Week 2–8',
          },
        ]),
        lineItemsJson: JSON.stringify(items2),
        subtotalAmount: totals2.subtotalAmount,
        discountPercent: 0,
        taxPercent: 0,
        totalAmount: totals2.totalAmount,
        validUntil: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        paymentTerms: '60% kickoff deposit, 40% upon hiring milestone completion',
        status: 'sent',
        createdBy: 'Ye-Jobs Tenant Desk',
      })
      .returning();

    if (p1) {
      await db.insert(eempRfpMessages).values([
        {
          proposalId: p1.id,
          tenantSlug: '_platform',
          senderRole: 'eemp_agency',
          senderName: 'EEMP Executive Desk',
          senderEmail: 'sales@marketing-ye.online',
          body: 'Welcome to your dedicated Proposal & RFP room. We uploaded the Q1–Q2 commercial quotation. Feel free to attach RFP specs, scan signed documents, or request revisions here.',
          attachmentsJson: '[]',
        },
        {
          proposalId: p1.id,
          tenantSlug: '_platform',
          senderRole: 'client',
          senderName: 'Eng. Tariq Al-Mansoor',
          senderEmail: 'tariq@albinaa-group.ye',
          body: 'Thank you — the scope looks aligned. Can you prepare the bilingual Master Services Agreement attached to this room so our legal director can review and e-sign?',
          attachmentsJson: '[]',
        },
      ]);

      const seedClauses: ContractClause[] = [
        {
          id: 'cl_1',
          number: '1',
          headingEn: 'Scope of Marketing Services & Deliverables',
          headingAr: 'نطاق الخدمات التسويقية والمخرجات',
          bodyEn:
            'The Agency (End-to-End Marketing Platform) shall deliver the bilingual Brand Identity Kit, Multi-Channel Paid Media Campaign architecture, and AI Creative/Video deliverables itemized in Proposal EEMP-RFP-2026-101.',
          bodyAr:
            'تلتزم الوكالة (منصة التسويق المتكاملة EEMP) بتسليم حزمة الهوية البصرية ثنائية اللغة، وإعداد وإدارة حملات الإعلانات المدفوعة، وحزمة التصاميم والفيديو الموضحة في العرض رقم EEMP-RFP-2026-101.',
        },
        {
          id: 'cl_2',
          number: '2',
          headingEn: 'Commercial Fees & Milestone Payment Schedule',
          headingAr: 'الأتعاب المالية وجدول الدفعات',
          bodyEn:
            'Total contract value is USD 6,906.50 payable as 50% kickoff deposit upon dual digital execution, 30% upon campaign launch approval, and 20% at the Day 45 executive KPI review.',
          bodyAr:
            'تبلغ القيمة الإجمالية للعقد 6,906.50 دولار أمريكي تُدفع بنسبة 50% دفعة مقدمة عند التوقيع الإلكتروني، و30% عند اعتماد إطلاق الحملات، و20% عند مراجعة مؤشرات الأداء في اليوم 45.',
        },
        {
          id: 'cl_3',
          number: '3',
          headingEn: 'Intellectual Property & Confidentiality',
          headingAr: 'الملكية الفكرية والسرية التامة',
          bodyEn:
            'Upon full settlement of fees, all final custom brand files, campaign creatives, and media assets transfer to the Client. Both parties agree to strict mutual confidentiality for 24 months.',
          bodyAr:
            'عند سداد كامل المستحقات، تنتقل ملكية كافة ملفات الهوية والتصاميم والأصول الإعلانية النهائية إلى العميل، ويلتزم الطرفان بالسرية التامة للبيانات التجارية لمدة 24 شهراً.',
        },
      ];

      await db.insert(eempContracts).values({
        contractCode: 'EEMP-MSA-2026-101',
        proposalId: p1.id,
        tenantSlug: '_platform',
        titleEn: 'Master Marketing & AI Media Services Agreement',
        titleAr: 'اتفاقية خدمات التسويق والإنتاج الإبداعي الرئيسية',
        contractType: 'Master Marketing Services Agreement',
        jurisdiction: 'International Commercial Arbitration / GCC & Yemen',
        currency: 'USD',
        totalValue: totals1.totalAmount,
        clausesJson: JSON.stringify(seedClauses),
        specialTerms:
          'Includes dedicated Client Portal access at portal.marketing-ye.online with bi-weekly ROI reviews.',
        status: 'awaiting_signatures',
      });
    }

    if (p2) {
      await db.insert(eempRfpMessages).values([
        {
          proposalId: p2.id,
          tenantSlug: 'ye-jobs',
          senderRole: 'tenant_team',
          senderName: 'Ye-Jobs Account Lead',
          senderEmail: 'sales@ye-jobs.marketing-ye.online',
          body: 'We have submitted our official Response to Offer (YEJ-QTE-2026-204). Let us know if you need any adjustment to the candidate funnel milestones.',
          attachmentsJson: '[]',
        },
      ]);
    }
  }

  // Seed editable organization contact offices (users can pin/verify exact addresses via Google Places Autocomplete)
  const existingLocations = await db.select().from(eempLocations).limit(1);
  if (existingLocations.length === 0) {
    await db.insert(eempLocations).values([
      {
        tenantSlug: '_platform',
        portalScope: 'eemp',
        branchNameEn: 'EEMP Global Headquarters — Sana\'a',
        branchNameAr: 'المقر الرئيسي لمنصة EEMP — صنعاء',
        roleLabel: 'EEMP Headquarters',
        addressLine: 'Haddah Commercial Corridor, Sana\'a (Editable via Google Places)',
        city: 'Sana\'a',
        country: 'Yemen',
        phone: '+967 1 550 880',
        whatsapp: '+967 771 204 500',
        email: 'hq@marketing-ye.online',
        workingHours: 'Sat–Thu · 08:30–17:30 AST',
        lat: 15.3324,
        lng: 44.191,
        placeId: '',
        isPrimary: true,
      },
      {
        tenantSlug: '_platform',
        portalScope: 'eemp',
        branchNameEn: 'EEMP Regional GCC Desk — Riyadh',
        branchNameAr: 'مكتب EEMP الإقليمي للخليج — الرياض',
        roleLabel: 'Regional Sales Office',
        addressLine: 'Olaya Business District, Riyadh (Editable via Google Places)',
        city: 'Riyadh',
        country: 'Saudi Arabia',
        phone: '+966 11 510 4920',
        whatsapp: '+966 55 410 8820',
        email: 'gcc@marketing-ye.online',
        workingHours: 'Sun–Thu · 09:00–18:00 AST',
        lat: 24.7136,
        lng: 46.6753,
        placeId: '',
        isPrimary: false,
      },
      {
        tenantSlug: 'madavision',
        portalScope: 'tenant',
        branchNameEn: 'Madavision Tenant Creative Hub — Aden',
        branchNameAr: 'مركز مدى فيجن الإبداعي — عدن',
        roleLabel: 'Tenant Studio Office',
        addressLine: 'Khormaksar Business Quarter, Aden (Editable via Google Places)',
        city: 'Aden',
        country: 'Yemen',
        phone: '+967 2 238 410',
        whatsapp: '+967 733 881 120',
        email: 'studio@madavision.marketing-ye.online',
        workingHours: 'Sat–Thu · 09:00–18:00 AST',
        lat: 12.8258,
        lng: 45.0338,
        placeId: '',
        isPrimary: true,
      },
      {
        tenantSlug: 'oxengl',
        portalScope: 'client_portal',
        branchNameEn: 'OxenGL Client Portal Desk — Dubai',
        branchNameAr: 'مكتب بوابة عملاء OxenGL — دبي',
        roleLabel: 'Client Portal Office',
        addressLine: 'Business Bay Executive Center, Dubai (Editable via Google Places)',
        city: 'Dubai',
        country: 'United Arab Emirates',
        phone: '+971 4 410 9280',
        whatsapp: '+971 50 842 1900',
        email: 'portal@oxengl.marketing-ye.online',
        workingHours: 'Mon–Fri · 09:00–18:00 GST',
        lat: 25.1865,
        lng: 55.2744,
        placeId: '',
        isPrimary: true,
      },
    ]);
  }
}

export async function getDealsAndLocationsSnapshot(
  tenantFilter?: string
): Promise<DealsAndLocationsSnapshot> {
  await ensureDealsAndLocationsSeeded();
  const db = getDb();
  const filterSlug = tenantFilter && tenantFilter !== 'all' ? tenantFilter.trim() : null;

  const [allProposals, allMessages, allContracts, allLocations] = await Promise.all([
    filterSlug
      ? db
          .select()
          .from(eempProposals)
          .where(eq(eempProposals.tenantSlug, filterSlug))
          .orderBy(desc(eempProposals.updatedAt))
      : db.select().from(eempProposals).orderBy(desc(eempProposals.updatedAt)),
    filterSlug
      ? db
          .select()
          .from(eempRfpMessages)
          .where(eq(eempRfpMessages.tenantSlug, filterSlug))
          .orderBy(eempRfpMessages.createdAt)
      : db.select().from(eempRfpMessages).orderBy(eempRfpMessages.createdAt),
    filterSlug
      ? db
          .select()
          .from(eempContracts)
          .where(eq(eempContracts.tenantSlug, filterSlug))
          .orderBy(desc(eempContracts.updatedAt))
      : db.select().from(eempContracts).orderBy(desc(eempContracts.updatedAt)),
    filterSlug
      ? db
          .select()
          .from(eempLocations)
          .where(or(eq(eempLocations.tenantSlug, filterSlug), eq(eempLocations.tenantSlug, '_platform')))
          .orderBy(desc(eempLocations.isPrimary), eempLocations.id)
      : db.select().from(eempLocations).orderBy(desc(eempLocations.isPrimary), eempLocations.id),
  ]);

  return {
    proposals: allProposals.map(mapProposal),
    messages: allMessages.map(mapMessage),
    contracts: allContracts.map(mapContract),
    locations: allLocations.map(mapLocation),
  };
}

export async function upsertProposalRecord(input: {
  id?: number;
  tenantSlug: string;
  portalScope: PortalScope;
  recordType: ProposalRecordType;
  title: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientWhatsapp: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  executiveSummaryEn: string;
  executiveSummaryAr: string;
  scopeDeliverables: ProposalDeliverable[];
  lineItems: QuotationLineItem[];
  discountPercent: number;
  taxPercent: number;
  validUntil: string;
  paymentTerms: string;
  status: ProposalStatus;
  createdBy: string;
}): Promise<ProposalRecord> {
  const db = getDb();
  const totals = computeQuotationTotals(input.lineItems, input.discountPercent, input.taxPercent);

  if (input.id) {
    const [updated] = await db
      .update(eempProposals)
      .set({
        tenantSlug: input.tenantSlug,
        portalScope: input.portalScope,
        recordType: input.recordType,
        title: input.title,
        clientName: input.clientName,
        clientCompany: input.clientCompany,
        clientEmail: input.clientEmail,
        clientWhatsapp: input.clientWhatsapp,
        currency: input.currency,
        executiveSummaryEn: input.executiveSummaryEn,
        executiveSummaryAr: input.executiveSummaryAr,
        scopeDeliverablesJson: JSON.stringify(input.scopeDeliverables),
        lineItemsJson: JSON.stringify(input.lineItems),
        subtotalAmount: totals.subtotalAmount,
        discountPercent: input.discountPercent,
        taxPercent: input.taxPercent,
        totalAmount: totals.totalAmount,
        validUntil: input.validUntil,
        paymentTerms: input.paymentTerms,
        status: input.status,
        updatedAt: new Date(),
      })
      .where(eq(eempProposals.id, input.id))
      .returning();

    if (!updated) throw new Error('Proposal not found.');
    return mapProposal(updated);
  }

  const prefix =
    input.recordType === 'quotation'
      ? 'QTE'
      : input.recordType === 'offer_response'
      ? 'RSP'
      : 'RFP';
  const tenantPrefix =
    input.tenantSlug === '_platform'
      ? 'EEMP'
      : input.tenantSlug.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'TNT';
  const proposalCode = `${tenantPrefix}-${prefix}-${new Date().getFullYear()}-${Math.floor(
    100 + Math.random() * 899
  )}`;

  const [created] = await db
    .insert(eempProposals)
    .values({
      proposalCode,
      tenantSlug: input.tenantSlug,
      portalScope: input.portalScope,
      recordType: input.recordType,
      title: input.title,
      clientName: input.clientName,
      clientCompany: input.clientCompany,
      clientEmail: input.clientEmail,
      clientWhatsapp: input.clientWhatsapp,
      currency: input.currency,
      executiveSummaryEn: input.executiveSummaryEn,
      executiveSummaryAr: input.executiveSummaryAr,
      scopeDeliverablesJson: JSON.stringify(input.scopeDeliverables),
      lineItemsJson: JSON.stringify(input.lineItems),
      subtotalAmount: totals.subtotalAmount,
      discountPercent: input.discountPercent,
      taxPercent: input.taxPercent,
      totalAmount: totals.totalAmount,
      validUntil: input.validUntil,
      paymentTerms: input.paymentTerms,
      status: input.status,
      createdBy: input.createdBy,
    })
    .returning();

  // Auto-open RFP in-app chat room
  await db.insert(eempRfpMessages).values({
    proposalId: created.id,
    tenantSlug: created.tenantSlug,
    senderRole: 'system',
    senderName: 'EEMP Deal Room',
    senderEmail: '',
    body: `RFP Deal Room opened for ${created.proposalCode} — "${created.title}" (${created.currency} ${created.totalAmount.toLocaleString()}). Attach PDFs, photos, camera scans, or generate a custom contract directly in this thread.`,
    attachmentsJson: '[]',
  });

  return mapProposal(created);
}

export async function getProposalById(
  id: number,
  tenantSlug?: string
): Promise<ProposalRecord | null> {
  const db = getDb();
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempProposals.id, id), eq(eempProposals.tenantSlug, tenantSlug))
      : eq(eempProposals.id, id);
  const [row] = await db.select().from(eempProposals).where(cond).limit(1);
  return row ? mapProposal(row) : null;
}

export async function markProposalShared(
  id: number,
  channel: 'email' | 'whatsapp' | 'both'
): Promise<ProposalRecord | null> {
  const db = getDb();
  const existing = await getProposalById(id);
  if (!existing) return null;

  const now = new Date();
  const [updated] = await db
    .update(eempProposals)
    .set({
      sharedViaEmailAt:
        channel === 'email' || channel === 'both'
          ? now
          : existing.sharedViaEmailAt
          ? new Date(existing.sharedViaEmailAt)
          : null,
      sharedViaWhatsappAt:
        channel === 'whatsapp' || channel === 'both'
          ? now
          : existing.sharedViaWhatsappAt
          ? new Date(existing.sharedViaWhatsappAt)
          : null,
      status: existing.status === 'draft' ? 'sent' : existing.status,
      updatedAt: now,
    })
    .where(eq(eempProposals.id, id))
    .returning();

  return updated ? mapProposal(updated) : null;
}

export async function deleteProposalRecord(id: number, tenantSlug?: string): Promise<boolean> {
  const db = getDb();
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempProposals.id, id), eq(eempProposals.tenantSlug, tenantSlug))
      : eq(eempProposals.id, id);
  const deleted = await db
    .delete(eempProposals)
    .where(cond)
    .returning({ id: eempProposals.id });
  return deleted.length > 0;
}

export async function addRfpChatMessage(input: {
  proposalId: number;
  tenantSlug: string;
  senderRole: RfpSenderRole;
  senderName: string;
  senderEmail: string;
  body: string;
  attachments: RfpChatAttachment[];
}): Promise<RfpChatMessage> {
  const db = getDb();
  const [inserted] = await db
    .insert(eempRfpMessages)
    .values({
      proposalId: input.proposalId,
      tenantSlug: input.tenantSlug,
      senderRole: input.senderRole,
      senderName: input.senderName,
      senderEmail: input.senderEmail,
      body: input.body,
      attachmentsJson: JSON.stringify(input.attachments),
    })
    .returning();

  return mapMessage(inserted);
}

export async function getRfpMessagesForProposal(proposalId: number): Promise<RfpChatMessage[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(eempRfpMessages)
    .where(eq(eempRfpMessages.proposalId, proposalId))
    .orderBy(eempRfpMessages.createdAt);
  return rows.map(mapMessage);
}

export async function createContractRecord(input: {
  proposalId: number;
  tenantSlug: string;
  titleEn: string;
  titleAr: string;
  contractType: string;
  jurisdiction: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  totalValue: number;
  clauses: ContractClause[];
  specialTerms: string;
}): Promise<ContractRecord> {
  const db = getDb();
  const contractCode = `MSA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

  const [created] = await db
    .insert(eempContracts)
    .values({
      contractCode,
      proposalId: input.proposalId,
      tenantSlug: input.tenantSlug,
      titleEn: input.titleEn,
      titleAr: input.titleAr,
      contractType: input.contractType,
      jurisdiction: input.jurisdiction,
      currency: input.currency,
      totalValue: input.totalValue,
      clausesJson: JSON.stringify(input.clauses),
      specialTerms: input.specialTerms,
      status: 'awaiting_signatures',
    })
    .returning();

  // Attach contract card to RFP in-app chat
  await db.insert(eempRfpMessages).values({
    proposalId: input.proposalId,
    tenantSlug: input.tenantSlug,
    senderRole: 'system',
    senderName: 'AI Contract Studio',
    senderEmail: '',
    body: `Custom contract ${created.contractCode} ("${created.titleEn}") has been generated and attached to this RFP room for review and dual-party e-signature.`,
    attachmentsJson: JSON.stringify([
      {
        id: `att_contract_${created.id}`,
        kind: 'contract',
        name: `${created.contractCode} — ${created.titleEn}`,
        mimeType: 'application/x-eemp-contract',
        sizeBytes: created.clausesJson.length,
        dataUrl: '',
        contractId: created.id,
      } satisfies RfpChatAttachment,
    ]),
  });

  return mapContract(created);
}

export async function updateContractContent(
  id: number,
  patch: {
    titleEn?: string;
    titleAr?: string;
    jurisdiction?: string;
    specialTerms?: string;
    clauses?: ContractClause[];
  }
): Promise<ContractRecord | null> {
  const db = getDb();
  const [existing] = await db.select().from(eempContracts).where(eq(eempContracts.id, id)).limit(1);
  if (!existing) return null;

  const [updated] = await db
    .update(eempContracts)
    .set({
      titleEn: patch.titleEn ?? existing.titleEn,
      titleAr: patch.titleAr ?? existing.titleAr,
      jurisdiction: patch.jurisdiction ?? existing.jurisdiction,
      specialTerms: patch.specialTerms ?? existing.specialTerms,
      clausesJson: patch.clauses ? JSON.stringify(patch.clauses) : existing.clausesJson,
      updatedAt: new Date(),
    })
    .where(eq(eempContracts.id, id))
    .returning();

  return updated ? mapContract(updated) : null;
}

export async function signContractParty(
  id: number,
  input: {
    party: 'agency' | 'client';
    signerName: string;
    signerTitle: string;
    signatureDataUrl: string;
  }
): Promise<ContractRecord | null> {
  const db = getDb();
  const [existing] = await db.select().from(eempContracts).where(eq(eempContracts.id, id)).limit(1);
  if (!existing) return null;

  const now = new Date();
  const nextAgencyName = input.party === 'agency' ? input.signerName : existing.agencySignerName;
  const nextAgencyTitle = input.party === 'agency' ? input.signerTitle : existing.agencySignerTitle;
  const nextAgencySig =
    input.party === 'agency' ? input.signatureDataUrl : existing.agencySignatureDataUrl;
  const nextAgencySignedAt = input.party === 'agency' ? now : existing.agencySignedAt;

  const nextClientName = input.party === 'client' ? input.signerName : existing.clientSignerName;
  const nextClientTitle = input.party === 'client' ? input.signerTitle : existing.clientSignerTitle;
  const nextClientSig =
    input.party === 'client' ? input.signatureDataUrl : existing.clientSignatureDataUrl;
  const nextClientSignedAt = input.party === 'client' ? now : existing.clientSignedAt;

  const bothSigned = Boolean(nextAgencySig && nextClientSig);
  const nextStatus: ContractStatus = bothSigned ? 'fully_signed' : 'partially_signed';

  const sealPayload = JSON.stringify({
    contractCode: existing.contractCode,
    clausesJson: existing.clausesJson,
    totalValue: existing.totalValue,
    currency: existing.currency,
    agencySignerName: nextAgencyName,
    agencySignedAt: nextAgencySignedAt?.toISOString() || '',
    clientSignerName: nextClientName,
    clientSignedAt: nextClientSignedAt?.toISOString() || '',
  });
  const verificationHash = crypto.createHash('sha256').update(sealPayload).digest('hex');

  const [updated] = await db
    .update(eempContracts)
    .set({
      agencySignerName: nextAgencyName,
      agencySignerTitle: nextAgencyTitle,
      agencySignatureDataUrl: nextAgencySig,
      agencySignedAt: nextAgencySignedAt,
      clientSignerName: nextClientName,
      clientSignerTitle: nextClientTitle,
      clientSignatureDataUrl: nextClientSig,
      clientSignedAt: nextClientSignedAt,
      status: nextStatus,
      verificationHash,
      updatedAt: now,
    })
    .where(eq(eempContracts.id, id))
    .returning();

  if (bothSigned) {
    await db
      .update(eempProposals)
      .set({ status: 'contracted', updatedAt: now })
      .where(eq(eempProposals.id, existing.proposalId));
  }

  // Post signature confirmation directly into RFP in-app chat
  await db.insert(eempRfpMessages).values({
    proposalId: existing.proposalId,
    tenantSlug: existing.tenantSlug,
    senderRole: 'system',
    senderName: 'E-Signature Seal',
    senderEmail: '',
    body: `${
      input.party === 'agency' ? 'Agency / Tenant' : 'Client'
    } signature recorded by ${input.signerName} (${input.signerTitle || 'Authorized Signatory'}) on contract ${
      existing.contractCode
    }. ${
      bothSigned
        ? `Both parties have signed! Contract sealed with SHA-256 hash ${verificationHash.slice(0, 16)}...`
        : 'Awaiting counter-signature from the other party.'
    }`,
    attachmentsJson: JSON.stringify([
      {
        id: `att_sig_${existing.id}_${input.party}`,
        kind: 'contract',
        name: `${existing.contractCode} (${bothSigned ? 'Fully Signed' : 'Partially Signed'})`,
        mimeType: 'application/x-eemp-contract',
        sizeBytes: 0,
        dataUrl: '',
        contractId: existing.id,
      } satisfies RfpChatAttachment,
    ]),
  });

  return mapContract(updated);
}

export async function upsertOfficeLocation(input: {
  id?: number;
  tenantSlug: string;
  portalScope: PortalScope;
  branchNameEn: string;
  branchNameAr: string;
  roleLabel: string;
  addressLine: string;
  city: string;
  country: string;
  phone: string;
  whatsapp: string;
  email: string;
  workingHours: string;
  lat: number;
  lng: number;
  placeId: string;
  isPrimary: boolean;
}): Promise<OfficeLocationRecord> {
  const db = getDb();
  if (input.id) {
    const [updated] = await db
      .update(eempLocations)
      .set({
        tenantSlug: input.tenantSlug,
        portalScope: input.portalScope,
        branchNameEn: input.branchNameEn,
        branchNameAr: input.branchNameAr,
        roleLabel: input.roleLabel,
        addressLine: input.addressLine,
        city: input.city,
        country: input.country,
        phone: input.phone,
        whatsapp: input.whatsapp,
        email: input.email,
        workingHours: input.workingHours,
        lat: input.lat,
        lng: input.lng,
        placeId: input.placeId,
        isPrimary: input.isPrimary,
        updatedAt: new Date(),
      })
      .where(eq(eempLocations.id, input.id))
      .returning();
    if (!updated) throw new Error('Location not found.');
    return mapLocation(updated);
  }

  const [created] = await db
    .insert(eempLocations)
    .values({
      tenantSlug: input.tenantSlug,
      portalScope: input.portalScope,
      branchNameEn: input.branchNameEn,
      branchNameAr: input.branchNameAr,
      roleLabel: input.roleLabel,
      addressLine: input.addressLine,
      city: input.city,
      country: input.country,
      phone: input.phone,
      whatsapp: input.whatsapp,
      email: input.email,
      workingHours: input.workingHours,
      lat: input.lat,
      lng: input.lng,
      placeId: input.placeId,
      isPrimary: input.isPrimary,
    })
    .returning();

  return mapLocation(created);
}

export async function deleteOfficeLocation(id: number, tenantSlug?: string): Promise<boolean> {
  const db = getDb();
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempLocations.id, id), eq(eempLocations.tenantSlug, tenantSlug))
      : eq(eempLocations.id, id);
  const deleted = await db
    .delete(eempLocations)
    .where(cond)
    .returning({ id: eempLocations.id });
  return deleted.length > 0;
}
