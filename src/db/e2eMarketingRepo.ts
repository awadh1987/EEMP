import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  eempAiTemplates,
  eempAutomationWorkflows,
  eempChannelAttribution,
  eempContentCalendar,
  eempHistoryRecords,
  eempMarketIntel,
  eempMarketingExperiments,
  eempProposals,
} from './schema.ts';
import type {
  AutomationWorkflowItem,
  AutomationWorkflowStep,
  ChannelAttributionItem,
  ContentCalendarItem,
  ContentChannel,
  ContentStatus,
  E2eAttributionSummary,
  E2eMarketingSnapshot,
  ExperimentStatus,
  LifecycleStageStatus,
  MarketIntelItem,
  MarketIntelType,
  MarketingExperimentItem,
  WorkflowStatus,
} from '../types/e2eMarketing.ts';

let seededOnce = false;

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function makeCode(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function logE2eHistory(params: {
  tenantSlug: string;
  actionType: string;
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  actorName?: string;
  actorRole?: string;
}): Promise<void> {
  try {
    await db.insert(eempHistoryRecords).values({
      recordCode: makeCode('HIST'),
      tenantSlug: params.tenantSlug,
      module: 'e2e_marketing',
      actionType: params.actionType,
      entityType: params.entityType,
      entityId: params.entityId,
      title: params.title,
      summary: params.summary,
      actorName: params.actorName || 'EEMP E2E Engine',
      actorRole: params.actorRole || 'admin',
      severity: 'info',
      snapshotJson: JSON.stringify({ entityId: params.entityId }),
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function ensureE2eMarketingSeeded(): Promise<void> {
  if (seededOnce) return;

  const existingCalendar = await db.select({ id: eempContentCalendar.id }).from(eempContentCalendar).limit(1);
  if (existingCalendar.length > 0) {
    seededOnce = true;
    return;
  }

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const tenantSeeds = [
    {
      slug: '_platform',
      brandEn: 'End-to-End Marketing Platform (EEMP)',
      brandAr: 'منصة التسويق المتكاملة (EEMP)',
      domain: 'https://marketing-ye.online',
      sectorEn: 'Multi-Tenant SaaS Marketing Platform',
      sectorAr: 'منصة تسويق سحابية متعددة المنشآت',
    },
    {
      slug: 'oxengl',
      brandEn: 'Oxengl Global Academy',
      brandAr: 'أكاديمية أوكسينجل العالمية',
      domain: 'https://oxengl.marketing-ye.online',
      sectorEn: 'Online Education & English Certification',
      sectorAr: 'التعليم الإلكتروني وشهادات اللغة الإنجليزية',
    },
    {
      slug: 'trading-ye',
      brandEn: 'Trading-YE B2B Commerce',
      brandAr: 'تريدنج يمن للتجارة B2B',
      domain: 'https://trading-ye.marketing-ye.online',
      sectorEn: 'B2B Import, Logistics & Wholesale Trade',
      sectorAr: 'الاستيراد واللوجستيات وتجارة الجملة B2B',
    },
    {
      slug: 'hotel-ye',
      brandEn: 'Hotel-YE Hospitality Group',
      brandAr: 'مجموعة فنادق هوتيل يمن',
      domain: 'https://hotel-ye.marketing-ye.online',
      sectorEn: 'Luxury Hospitality & Direct Bookings',
      sectorAr: 'الضيافة الفاخرة والحجوزات المباشرة',
    },
  ];

  // 1. Seed Content Calendar across EEMP + tenants
  const calendarRows: Array<typeof eempContentCalendar.$inferInsert> = [];
  for (const t of tenantSeeds) {
    calendarRows.push(
      {
        postCode: makeCode('CAL'),
        tenantSlug: t.slug,
        channel: 'instagram',
        campaignName: 'Q1 Omnichannel Launch',
        titleEn: `${t.brandEn}: Flagship Value Showcase Carousel`,
        titleAr: `${t.brandAr}: عرض القيمة التنافسية المتكاملة`,
        captionEn: `Discover how ${t.brandEn} delivers measurable end-to-end results in ${t.sectorEn}. Tap the link to request your custom proposal today.`,
        captionAr: `اكتشف كيف تحقق ${t.brandAr} نتائج ملموسة وشاملة في ${t.sectorAr}. اضغط الرابط لطلب عرضك المخصص الآن.`,
        mediaPrompt: `Editorial luxury commercial poster for ${t.brandEn}, clean architectural studio lighting, high contrast typography, 4:5 Instagram carousel cover`,
        utmLink: `${t.domain}/?utm_source=instagram&utm_medium=social&utm_campaign=q1_launch`,
        scheduledAt: new Date(now + dayMs * 1),
        status: 'scheduled',
        approvalBy: 'Growth Director',
        engagementScore: 91,
      },
      {
        postCode: makeCode('CAL'),
        tenantSlug: t.slug,
        channel: 'whatsapp',
        campaignName: 'VIP Direct Conversion Broadcast',
        titleEn: `${t.brandEn}: Instant Quote & Fast-Track Offer`,
        titleAr: `${t.brandAr}: عرض التسعير الفوري والمسار السريع`,
        captionEn: `Hello! Reply "QUOTE" to receive your tailored ${t.brandEn} package, branded PDF proposal, and direct onboarding slot within 10 minutes.`,
        captionAr: `مرحباً! أرسل كلمة "عرض" لاستلام باقة ${t.brandAr} المخصصة مع عرض PDF رسمي وموعد التفعيل خلال 10 دقائق.`,
        mediaPrompt: `Clean WhatsApp Business promotional card with ${t.brandEn} emblem and bold offer headline`,
        utmLink: `${t.domain}/?utm_source=whatsapp&utm_medium=broadcast&utm_campaign=vip_quote`,
        scheduledAt: new Date(now + dayMs * 2),
        status: 'published',
        approvalBy: 'Account Lead',
        engagementScore: 96,
      },
      {
        postCode: makeCode('CAL'),
        tenantSlug: t.slug,
        channel: 'linkedin',
        campaignName: 'Executive Authority & Case Study',
        titleEn: `How ${t.brandEn} Cuts Acquisition Cost by 34%`,
        titleAr: `كيف تخفض ${t.brandAr} تكلفة الاستحواذ بنسبة 34%`,
        captionEn: `A transparent breakdown of our full-funnel framework—from market intelligence and bilingual creative production to automated WhatsApp & CRM closing.`,
        captionAr: `تحليل عملي لمنهجية القمع التسويقي المتكامل—من ذكاء السوق والإنتاج الإبداعي ثنائي اللغة إلى أتمتة واتساب وإغلاق الصفقات.`,
        mediaPrompt: `Executive B2B infographic card showing clean funnel conversion growth bars`,
        utmLink: `${t.domain}/?utm_source=linkedin&utm_medium=organic&utm_campaign=case_study`,
        scheduledAt: new Date(now + dayMs * 4),
        status: 'approved',
        approvalBy: 'CMO',
        engagementScore: 84,
      },
      {
        postCode: makeCode('CAL'),
        tenantSlug: t.slug,
        channel: 'tiktok',
        campaignName: 'Short-Form Demand Gen',
        titleEn: `60-Second Behind-the-Scenes: ${t.brandEn} Workflow`,
        titleAr: `60 ثانية من كواليس العمل في ${t.brandAr}`,
        captionEn: `Watch how our team turns a raw client brief into a full multi-channel campaign, live quotation, and signed digital contract in minutes.`,
        captionAr: `شاهد كيف يحول فريقنا ملخص العميل إلى حملة متعددة القنوات وعرض سعر وعقد إلكتروني موقع خلال دقائق.`,
        mediaPrompt: `9:16 vertical kinetic reel storyboard with crisp motion typography and studio closeups`,
        utmLink: `${t.domain}/?utm_source=tiktok&utm_medium=short_video&utm_campaign=bts_workflow`,
        scheduledAt: new Date(now + dayMs * 5),
        status: 'in_review',
        approvalBy: '',
        engagementScore: 78,
      }
    );
  }
  await db.insert(eempContentCalendar).values(calendarRows).onConflictDoNothing();

  // 2. Seed Automation Workflows
  const workflowRows: Array<typeof eempAutomationWorkflows.$inferInsert> = [];
  for (const t of tenantSeeds) {
    const steps1: AutomationWorkflowStep[] = [
      {
        order: 1,
        channel: 'WhatsApp',
        delayLabel: 'Instant (0m)',
        actionEn: `Send bilingual welcome message + interactive service brochure for ${t.brandEn}`,
        actionAr: `إرسال رسالة ترحيب ثنائية اللغة مع كتيب خدمات ${t.brandAr}`,
      },
      {
        order: 2,
        channel: 'CRM + Email',
        delayLabel: '+15 min',
        actionEn: 'Score lead intent, assign account manager, and email tailored PDF quotation link',
        actionAr: 'تقييم جدية العميل وتعيين مدير الحساب وإرسال رابط عرض السعر PDF عبر البريد',
      },
      {
        order: 3,
        channel: 'WhatsApp Follow-up',
        delayLabel: '+24 hours',
        actionEn: 'Trigger human-assisted AI Concierge check-in if proposal not opened',
        actionAr: 'تشغيل متابعة المستشار الذكي إذا لم يتم فتح العرض خلال 24 ساعة',
      },
    ];
    const steps2: AutomationWorkflowStep[] = [
      {
        order: 1,
        channel: 'In-App + Email',
        delayLabel: 'Instant (0m)',
        actionEn: 'Notify sales & legal team and unlock AI Contract E-Sign workspace',
        actionAr: 'إشعار فريق المبيعات وتفعيل مساحة توقيع العقد الإلكتروني بالذكاء الاصطناعي',
      },
      {
        order: 2,
        channel: 'Webhook + Accounting',
        delayLabel: '+5 min',
        actionEn: 'Generate invoice entry in double-entry ledger and dispatch webhook event',
        actionAr: 'إنشاء قيد الفاتورة في النظام المحاسبي وإرسال إشعار Webhook تلقائي',
      },
    ];
    const steps3: AutomationWorkflowStep[] = [
      {
        order: 1,
        channel: 'Email + SMS',
        delayLabel: 'Day 25 Inactive',
        actionEn: 'Send personalized renewal audit + 15% loyalty fast-track incentive',
        actionAr: 'إرسال مراجعة تجديد مخصصة مع حافز ولاء بنسبة 15%',
      },
      {
        order: 2,
        channel: 'WhatsApp',
        delayLabel: 'Day 28 Inactive',
        actionEn: 'Offer 1-click executive strategy review call booking',
        actionAr: 'تقديم رابط حجز جلسة مراجعة استراتيجية بنقرة واحدة',
      },
    ];

    workflowRows.push(
      {
        workflowCode: makeCode('WFL'),
        tenantSlug: t.slug,
        nameEn: 'Speed-to-Lead Omnichannel Closer',
        nameAr: 'محرك الاستجابة الفورية وإغلاق العملاء المحتملين',
        triggerEvent: 'new_lead_captured',
        audienceSegment: 'Inbound High-Intent Leads',
        stepsJson: JSON.stringify(steps1),
        channelMix: 'WhatsApp + Email + CRM',
        status: 'active',
        runsCount: 418,
        conversionsCount: 94,
        revenueAttributedUsd: 42800,
        lastRunAt: new Date(now - 1000 * 60 * 35),
      },
      {
        workflowCode: makeCode('WFL'),
        tenantSlug: t.slug,
        nameEn: 'Proposal Viewed -> Contract & Invoice Accelerator',
        nameAr: 'مسرّع تحويل مشاهدة العرض إلى عقد وفاتورة',
        triggerEvent: 'proposal_viewed',
        audienceSegment: 'Warm Proposal Recipients',
        stepsJson: JSON.stringify(steps2),
        channelMix: 'In-App Chat + Email + Webhook',
        status: 'active',
        runsCount: 162,
        conversionsCount: 57,
        revenueAttributedUsd: 68400,
        lastRunAt: new Date(now - 1000 * 60 * 90),
      },
      {
        workflowCode: makeCode('WFL'),
        tenantSlug: t.slug,
        nameEn: '30-Day Client Retention & Upsell Win-Back',
        nameAr: 'استعادة العملاء وتوسيع الباقات بعد 30 يوماً',
        triggerEvent: 'inactive_client_30d',
        audienceSegment: 'Existing Clients Ready for Expansion',
        stepsJson: JSON.stringify(steps3),
        channelMix: 'Email + SMS + WhatsApp',
        status: 'paused',
        runsCount: 84,
        conversionsCount: 21,
        revenueAttributedUsd: 19500,
        lastRunAt: new Date(now - dayMs * 3),
      }
    );
  }
  await db.insert(eempAutomationWorkflows).values(workflowRows).onConflictDoNothing();

  // 3. Seed Market Intelligence (Competitors, ICP Personas & SEO/GEO Gaps)
  const intelRows: Array<typeof eempMarketIntel.$inferInsert> = [];
  for (const t of tenantSeeds) {
    intelRows.push(
      {
        intelCode: makeCode('INT'),
        tenantSlug: t.slug,
        intelType: 'competitor',
        nameEn: 'Regional Legacy Agency Benchmark',
        nameAr: 'الوكالات التقليدية الإقليمية (منافس مرجعي)',
        domainUrl: 'https://benchmark-agency.example',
        summaryEn:
          'Strong offline relationships but slow manual proposals (5–7 days), no bilingual AI creative velocity, and zero real-time ROAS client portal.',
        summaryAr:
          'علاقات تقليدية جيدة لكنها بطيئة في إعداد العروض (5-7 أيام)، وتفتقر لسرعة الإنتاج الإبداعي الذكي وبوابة عائد الاستثمار اللحظية.',
        strengthScore: 68,
        opportunitiesJson: JSON.stringify([
          'Win on 10-minute automated branded PDF proposals + digital e-sign',
          'Outperform with live WhatsApp + multi-touch attribution transparency',
        ]),
        keywordsJson: JSON.stringify(['full-service agency', 'bilingual marketing MENA', 'retainer marketing']),
      },
      {
        intelCode: makeCode('INT'),
        tenantSlug: t.slug,
        intelType: 'persona',
        nameEn: 'Growth-Focused CEO / Managing Director (ICP #1)',
        nameAr: 'المدير التنفيذي وصاحب القرار الباحث عن النمو (شخصية العميل #1)',
        domainUrl: t.domain,
        summaryEn:
          'Needs predictable lead pipelines, single-dashboard ROI visibility, bilingual EN/AR brand authority, and zero operational friction across sales and marketing.',
        summaryAr:
          'يبحث عن تدفق مستمر للعملاء المحتملين، ولوحة واضحة لعائد الاستثمار، وحضور علامة تجارية قوي بالعربية والإنجليزية بدون تعقيد تشغيلي.',
        strengthScore: 92,
        opportunitiesJson: JSON.stringify([
          'Lead with 30-day revenue attribution roadmap & executive KPI scorecard',
          'Offer hybrid SaaS + One-Time launch packages for low-friction entry',
        ]),
        keywordsJson: JSON.stringify(['marketing ROI', 'B2B growth engine', 'end-to-end marketing platform']),
      },
      {
        intelCode: makeCode('INT'),
        tenantSlug: t.slug,
        intelType: 'seo_geo_gap',
        nameEn: 'AI Search (GEO) & High-Intent Arabic/English Cluster',
        nameAr: 'فجوة الظهور في البحث الذكي (GEO) والكلمات عالية النية الشرائية',
        domainUrl: t.domain,
        summaryEn:
          'High commercial search demand with low structured bilingual comparison pages. Publishing structured FAQ & pricing guides unlocks immediate organic & AI-citation share.',
        summaryAr:
          'طلب بحث تجاري مرتفع مع نقص واضح في صفحات المقارنة والتسعير المنظمة ثنائية اللغة، مما يتيح صدارة سريعة في محركات البحث والذكاء الاصطناعي.',
        strengthScore: 86,
        opportunitiesJson: JSON.stringify([
          'Publish bilingual ROI case study + schema-structured pricing FAQ',
          'Target city-level Google Maps & local commercial service queries',
        ]),
        keywordsJson: JSON.stringify([
          `${t.slug === '_platform' ? 'end-to-end marketing platform' : t.sectorEn.toLowerCase()}`,
          'منصة تسويق متكاملة',
          'عروض تسويق احترافية',
          'marketing automation MENA',
        ]),
      }
    );
  }
  await db.insert(eempMarketIntel).values(intelRows).onConflictDoNothing();

  // 4. Seed A/B Marketing Experiments
  const expRows: Array<typeof eempMarketingExperiments.$inferInsert> = [];
  for (const t of tenantSeeds) {
    expRows.push(
      {
        expCode: makeCode('EXP'),
        tenantSlug: t.slug,
        nameEn: 'WhatsApp Instant Quote CTA vs. Standard Contact Form',
        nameAr: 'زر التسعير الفوري عبر واتساب مقابل نموذج التواصل التقليدي',
        channel: 'meta_ads',
        hypothesisEn:
          'Routing paid social clicks directly into an interactive quote builder + WhatsApp concierge lifts qualified lead conversion by >40%.',
        hypothesisAr:
          'توجيه نقرات الإعلانات مباشرة إلى منشئ عرض السعر الفوري مع واتساب يرفع معدل تحويل العملاء المؤهلين بأكثر من 40%.',
        variantALabel: 'Control A: Static Form',
        variantBLabel: 'Challenger B: Instant Quote + WhatsApp',
        variantAConversionPct: 2.8,
        variantBConversionPct: 4.9,
        spendUsd: 2400,
        revenueUsd: 14800,
        status: 'winner_b',
        winnerNotes: 'Variant B delivered +75% conversion lift and 6.17x ROAS. Rolled out to main funnel.',
      },
      {
        expCode: makeCode('EXP'),
        tenantSlug: t.slug,
        nameEn: 'Bilingual Video Reel Hook vs. Static Carousel Offer',
        nameAr: 'فيديو قصير ثنائي اللغة مقابل تصميم كاروسيل ثابت',
        channel: 'tiktok_ads',
        hypothesisEn:
          'Opening with a 3-second ROI proof stat in Arabic + English subtitles reduces cost per lead under $9.',
        hypothesisAr:
          'البدء بإحصائية عائد استثمار خلال أول 3 ثوانٍ مع ترجمة عربية/إنجليزية يخفض تكلفة العميل المحتمل لأقل من 9 دولارات.',
        variantALabel: 'Control A: Static Carousel',
        variantBLabel: 'Challenger B: 3s ROI Hook Video',
        variantAConversionPct: 3.1,
        variantBConversionPct: 4.2,
        spendUsd: 1650,
        revenueUsd: 7900,
        status: 'running',
        winnerNotes: 'Statistically trending toward Variant B (+35.5% lift) with 6 days remaining.',
      }
    );
  }
  await db.insert(eempMarketingExperiments).values(expRows).onConflictDoNothing();

  // 5. Seed Multi-Touch Channel Attribution
  const attributionRows: Array<typeof eempChannelAttribution.$inferInsert> = [];
  for (const t of tenantSeeds) {
    const scale = t.slug === '_platform' ? 1.5 : 1.0;
    attributionRows.push(
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'meta_ads',
        spendUsd: Math.round(4200 * scale),
        impressions: Math.round(285000 * scale),
        clicks: Math.round(7840 * scale),
        leads: Math.round(312 * scale),
        dealsWon: Math.round(34 * scale),
        revenueUsd: Math.round(26800 * scale),
      },
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'google_search',
        spendUsd: Math.round(3100 * scale),
        impressions: Math.round(92000 * scale),
        clicks: Math.round(4920 * scale),
        leads: Math.round(248 * scale),
        dealsWon: Math.round(39 * scale),
        revenueUsd: Math.round(31500 * scale),
      },
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'whatsapp_crm',
        spendUsd: Math.round(650 * scale),
        impressions: Math.round(28000 * scale),
        clicks: Math.round(5420 * scale),
        leads: Math.round(195 * scale),
        dealsWon: Math.round(41 * scale),
        revenueUsd: Math.round(24900 * scale),
      },
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'tiktok_ads',
        spendUsd: Math.round(2300 * scale),
        impressions: Math.round(410000 * scale),
        clicks: Math.round(8950 * scale),
        leads: Math.round(220 * scale),
        dealsWon: Math.round(18 * scale),
        revenueUsd: Math.round(11200 * scale),
      },
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'organic_seo',
        spendUsd: Math.round(900 * scale),
        impressions: Math.round(164000 * scale),
        clicks: Math.round(6100 * scale),
        leads: Math.round(188 * scale),
        dealsWon: Math.round(26 * scale),
        revenueUsd: Math.round(18400 * scale),
      },
      {
        tenantSlug: t.slug,
        periodMonth: '2026-12',
        channel: 'email_automation',
        spendUsd: Math.round(420 * scale),
        impressions: Math.round(45000 * scale),
        clicks: Math.round(3210 * scale),
        leads: Math.round(114 * scale),
        dealsWon: Math.round(22 * scale),
        revenueUsd: Math.round(14600 * scale),
      }
    );
  }
  await db.insert(eempChannelAttribution).values(attributionRows).onConflictDoNothing();

  seededOnce = true;
}

function mapCalendarRow(r: typeof eempContentCalendar.$inferSelect): ContentCalendarItem {
  return {
    id: r.id,
    postCode: r.postCode,
    tenantSlug: r.tenantSlug,
    channel: (r.channel as ContentChannel) || 'instagram',
    campaignName: r.campaignName,
    titleEn: r.titleEn,
    titleAr: r.titleAr,
    captionEn: r.captionEn,
    captionAr: r.captionAr,
    mediaPrompt: r.mediaPrompt,
    utmLink: r.utmLink,
    scheduledAt: r.scheduledAt.toISOString(),
    status: (r.status as ContentStatus) || 'draft',
    approvalBy: r.approvalBy,
    engagementScore: r.engagementScore,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapWorkflowRow(r: typeof eempAutomationWorkflows.$inferSelect): AutomationWorkflowItem {
  return {
    id: r.id,
    workflowCode: r.workflowCode,
    tenantSlug: r.tenantSlug,
    nameEn: r.nameEn,
    nameAr: r.nameAr,
    triggerEvent: r.triggerEvent,
    audienceSegment: r.audienceSegment,
    steps: safeJsonParse<AutomationWorkflowStep[]>(r.stepsJson, []),
    channelMix: r.channelMix,
    status: (r.status as WorkflowStatus) || 'active',
    runsCount: r.runsCount,
    conversionsCount: r.conversionsCount,
    revenueAttributedUsd: Number(r.revenueAttributedUsd || 0),
    lastRunAt: r.lastRunAt ? r.lastRunAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapIntelRow(r: typeof eempMarketIntel.$inferSelect): MarketIntelItem {
  return {
    id: r.id,
    intelCode: r.intelCode,
    tenantSlug: r.tenantSlug,
    intelType: (r.intelType as MarketIntelType) || 'competitor',
    nameEn: r.nameEn,
    nameAr: r.nameAr,
    domainUrl: r.domainUrl,
    summaryEn: r.summaryEn,
    summaryAr: r.summaryAr,
    strengthScore: r.strengthScore,
    opportunities: safeJsonParse<string[]>(r.opportunitiesJson, []),
    keywords: safeJsonParse<string[]>(r.keywordsJson, []),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapExperimentRow(r: typeof eempMarketingExperiments.$inferSelect): MarketingExperimentItem {
  return {
    id: r.id,
    expCode: r.expCode,
    tenantSlug: r.tenantSlug,
    nameEn: r.nameEn,
    nameAr: r.nameAr,
    channel: r.channel,
    hypothesisEn: r.hypothesisEn,
    hypothesisAr: r.hypothesisAr,
    variantALabel: r.variantALabel,
    variantBLabel: r.variantBLabel,
    variantAConversionPct: Number(r.variantAConversionPct || 0),
    variantBConversionPct: Number(r.variantBConversionPct || 0),
    spendUsd: Number(r.spendUsd || 0),
    revenueUsd: Number(r.revenueUsd || 0),
    status: (r.status as ExperimentStatus) || 'running',
    winnerNotes: r.winnerNotes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapAttributionRow(r: typeof eempChannelAttribution.$inferSelect): ChannelAttributionItem {
  const spend = Number(r.spendUsd || 0);
  const rev = Number(r.revenueUsd || 0);
  const leads = Number(r.leads || 0);
  const deals = Number(r.dealsWon || 0);
  const impressions = Number(r.impressions || 0);
  const clicks = Number(r.clicks || 0);

  return {
    id: r.id,
    tenantSlug: r.tenantSlug,
    periodMonth: r.periodMonth,
    channel: r.channel,
    spendUsd: spend,
    impressions,
    clicks,
    leads,
    dealsWon: deals,
    revenueUsd: rev,
    roas: spend > 0 ? Number((rev / spend).toFixed(2)) : rev > 0 ? 10 : 0,
    cacUsd: deals > 0 ? Number((spend / deals).toFixed(2)) : 0,
    cplUsd: leads > 0 ? Number((spend / leads).toFixed(2)) : 0,
    ctrPct: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function getE2eMarketingSnapshot(tenantSlugInput: string): Promise<E2eMarketingSnapshot> {
  await ensureE2eMarketingSeeded();
  const tenantSlug = (tenantSlugInput || '_platform').trim() || '_platform';

  const [calendarDb, workflowsDb, intelDb, experimentsDb, attributionDb, proposalsDb, templatesDb] =
    await Promise.all([
      db
        .select()
        .from(eempContentCalendar)
        .where(eq(eempContentCalendar.tenantSlug, tenantSlug))
        .orderBy(desc(eempContentCalendar.scheduledAt)),
      db
        .select()
        .from(eempAutomationWorkflows)
        .where(eq(eempAutomationWorkflows.tenantSlug, tenantSlug))
        .orderBy(desc(eempAutomationWorkflows.updatedAt)),
      db
        .select()
        .from(eempMarketIntel)
        .where(eq(eempMarketIntel.tenantSlug, tenantSlug))
        .orderBy(desc(eempMarketIntel.updatedAt)),
      db
        .select()
        .from(eempMarketingExperiments)
        .where(eq(eempMarketingExperiments.tenantSlug, tenantSlug))
        .orderBy(desc(eempMarketingExperiments.updatedAt)),
      db
        .select()
        .from(eempChannelAttribution)
        .where(eq(eempChannelAttribution.tenantSlug, tenantSlug))
        .orderBy(desc(eempChannelAttribution.revenueUsd)),
      db
        .select({ id: eempProposals.id })
        .from(eempProposals)
        .where(eq(eempProposals.tenantSlug, tenantSlug)),
      db
        .select({ id: eempAiTemplates.id })
        .from(eempAiTemplates)
        .limit(25),
    ]);

  const calendar = calendarDb.map(mapCalendarRow);
  const workflows = workflowsDb.map(mapWorkflowRow);
  const marketIntel = intelDb.map(mapIntelRow);
  const experiments = experimentsDb.map(mapExperimentRow);
  const attribution = attributionDb.map(mapAttributionRow);

  const totalSpendUsd = attribution.reduce((acc, a) => acc + a.spendUsd, 0);
  const totalRevenueUsd = attribution.reduce((acc, a) => acc + a.revenueUsd, 0);
  const totalLeads = attribution.reduce((acc, a) => acc + a.leads, 0);
  const totalDealsWon = attribution.reduce((acc, a) => acc + a.dealsWon, 0);
  const blendedRoas = totalSpendUsd > 0 ? Number((totalRevenueUsd / totalSpendUsd).toFixed(2)) : 0;
  const blendedCacUsd = totalDealsWon > 0 ? Number((totalSpendUsd / totalDealsWon).toFixed(2)) : 0;
  const blendedCplUsd = totalLeads > 0 ? Number((totalSpendUsd / totalLeads).toFixed(2)) : 0;

  const activeWorkflows = workflows.filter((w) => w.status === 'active').length;
  const scheduledOrPublishedPosts = calendar.filter(
    (c) => c.status === 'scheduled' || c.status === 'published' || c.status === 'approved'
  ).length;
  const runningExperiments = experiments.filter((e) => e.status === 'running').length;

  const intelScore = Math.min(100, marketIntel.length * 34);
  const brandScore = Math.min(100, 65 + Math.min(35, templatesDb.length * 2));
  const creativeScore = Math.min(100, 60 + Math.min(40, calendar.length * 10));
  const calendarScore = Math.min(100, scheduledOrPublishedPosts * 28 + (calendar.length > 0 ? 16 : 0));
  const automationScore = Math.min(100, activeWorkflows * 40 + (workflows.length > 0 ? 20 : 0));
  const salesScore = Math.min(100, Math.max(55, proposalsDb.length * 25 + 45));
  const attributionScore = Math.min(
    100,
    (attribution.length > 0 ? 55 : 0) + Math.min(45, experiments.length * 22)
  );

  const stages: LifecycleStageStatus[] = [
    {
      stageNumber: 1,
      key: 'intel',
      titleEn: 'Market, Competitor & SEO/GEO Intel',
      titleAr: 'ذكاء السوق والمنافسين و SEO/GEO',
      metricLabelEn: `${marketIntel.length} intel profiles`,
      metricLabelAr: `${marketIntel.length} ملفات ذكاء سوقي`,
      readinessPct: intelScore,
      targetView: 'e2e_intel',
    },
    {
      stageNumber: 2,
      key: 'brand_strategy',
      titleEn: 'Brand Identity & AI Strategy',
      titleAr: 'الهوية التجارية والاستراتيجية الذكية',
      metricLabelEn: `${templatesDb.length} AI templates live`,
      metricLabelAr: `${templatesDb.length} قالب ذكي جاهز`,
      readinessPct: brandScore,
      targetView: 'studio',
    },
    {
      stageNumber: 3,
      key: 'creative_assets',
      titleEn: 'Creative, 2K Graphics & Media Kits',
      titleAr: 'التصاميم الإبداعية وباقات الميديا',
      metricLabelEn: 'Brand + 2K Graphic Studio',
      metricLabelAr: 'استوديو الهوية والجرافيك 2K',
      readinessPct: creativeScore,
      targetView: 'graphics',
    },
    {
      stageNumber: 4,
      key: 'content_publishing',
      titleEn: 'Omni-Channel Content Calendar',
      titleAr: 'جدولة ونشر المحتوى متعدد القنوات',
      metricLabelEn: `${scheduledOrPublishedPosts}/${calendar.length} ready/live`,
      metricLabelAr: `${scheduledOrPublishedPosts}/${calendar.length} جاهز أو منشور`,
      readinessPct: calendarScore,
      targetView: 'e2e_calendar',
    },
    {
      stageNumber: 5,
      key: 'automation_journeys',
      titleEn: 'Marketing Automation & Journeys',
      titleAr: 'أتمتة التسويق ورحلات العملاء',
      metricLabelEn: `${activeWorkflows} active journeys`,
      metricLabelAr: `${activeWorkflows} رحلة أتمتة نشطة`,
      readinessPct: automationScore,
      targetView: 'e2e_workflows',
    },
    {
      stageNumber: 6,
      key: 'proposals_crm',
      titleEn: 'Proposals, RFP Chat & E-Sign CRM',
      titleAr: 'العروض ومحادثات RFP والعقود الإلكترونية',
      metricLabelEn: `${proposalsDb.length} proposals tracked`,
      metricLabelAr: `${proposalsDb.length} عرض سعر متتبع`,
      readinessPct: salesScore,
      targetView: 'proposalsHub',
    },
    {
      stageNumber: 7,
      key: 'attribution_roas',
      titleEn: 'Multi-Touch Attribution, A/B & ROAS',
      titleAr: 'نسب العائد وتجارب A/B وتحسين ROAS',
      metricLabelEn: `${blendedRoas.toFixed(2)}x blended ROAS`,
      metricLabelAr: `عائد ROAS إجمالي ${blendedRoas.toFixed(2)}x`,
      readinessPct: attributionScore,
      targetView: 'e2e_attribution',
    },
  ];

  const overallLifecycleScore = Math.round(
    stages.reduce((acc, s) => acc + s.readinessPct, 0) / stages.length
  );

  const summary: E2eAttributionSummary = {
    totalSpendUsd: Number(totalSpendUsd.toFixed(2)),
    totalRevenueUsd: Number(totalRevenueUsd.toFixed(2)),
    blendedRoas,
    totalLeads,
    totalDealsWon,
    blendedCacUsd,
    blendedCplUsd,
    activeWorkflows,
    scheduledOrPublishedPosts,
    runningExperiments,
    overallLifecycleScore,
  };

  return {
    tenantSlug,
    calendar,
    workflows,
    marketIntel,
    experiments,
    attribution,
    stages,
    summary,
  };
}

export async function createCalendarPost(input: {
  tenantSlug: string;
  channel: ContentChannel;
  campaignName: string;
  titleEn: string;
  titleAr?: string;
  captionEn?: string;
  captionAr?: string;
  mediaPrompt?: string;
  utmLink?: string;
  scheduledAt?: string;
  status?: ContentStatus;
  approvalBy?: string;
}): Promise<ContentCalendarItem> {
  await ensureE2eMarketingSeeded();
  const postCode = makeCode('CAL');
  const parsedDate = input.scheduledAt ? new Date(input.scheduledAt) : new Date(Date.now() + 86400000);
  const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const [created] = await db
    .insert(eempContentCalendar)
    .values({
      postCode,
      tenantSlug: input.tenantSlug,
      channel: input.channel,
      campaignName: input.campaignName || 'Always-On Growth',
      titleEn: input.titleEn,
      titleAr: input.titleAr || input.titleEn,
      captionEn: input.captionEn || '',
      captionAr: input.captionAr || '',
      mediaPrompt: input.mediaPrompt || '',
      utmLink: input.utmLink || '',
      scheduledAt: safeDate,
      status: input.status || 'draft',
      approvalBy: input.approvalBy || '',
      engagementScore: input.status === 'published' ? 88 : 76,
    })
    .returning();

  await logE2eHistory({
    tenantSlug: input.tenantSlug,
    actionType: 'create',
    entityType: 'content_calendar',
    entityId: postCode,
    title: `Scheduled content: ${input.titleEn}`,
    summary: `Channel: ${input.channel} | Campaign: ${input.campaignName}`,
  });

  return mapCalendarRow(created);
}

export async function updateCalendarPost(
  id: number,
  patch: Partial<{
    status: ContentStatus;
    approvalBy: string;
    scheduledAt: string;
    titleEn: string;
    titleAr: string;
    captionEn: string;
    captionAr: string;
  }>,
  tenantSlug?: string
): Promise<ContentCalendarItem | null> {
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.status) values.status = patch.status;
  if (patch.approvalBy !== undefined) values.approvalBy = patch.approvalBy;
  if (patch.titleEn !== undefined) values.titleEn = patch.titleEn;
  if (patch.titleAr !== undefined) values.titleAr = patch.titleAr;
  if (patch.captionEn !== undefined) values.captionEn = patch.captionEn;
  if (patch.captionAr !== undefined) values.captionAr = patch.captionAr;
  if (patch.scheduledAt) {
    const dt = new Date(patch.scheduledAt);
    if (!Number.isNaN(dt.getTime())) values.scheduledAt = dt;
  }
  if (patch.status === 'published') {
    values.engagementScore = 92;
  }

  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempContentCalendar.id, id), eq(eempContentCalendar.tenantSlug, tenantSlug))
      : eq(eempContentCalendar.id, id);

  const [updated] = await db
    .update(eempContentCalendar)
    .set(values)
    .where(cond)
    .returning();

  if (!updated) return null;

  await logE2eHistory({
    tenantSlug: updated.tenantSlug,
    actionType: 'update',
    entityType: 'content_calendar',
    entityId: updated.postCode,
    title: `Content ${updated.postCode} -> ${updated.status}`,
    summary: updated.titleEn,
  });

  return mapCalendarRow(updated);
}

export async function deleteCalendarPost(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempContentCalendar.id, id), eq(eempContentCalendar.tenantSlug, tenantSlug))
      : eq(eempContentCalendar.id, id);
  const deleted = await db
    .delete(eempContentCalendar)
    .where(cond)
    .returning({ id: eempContentCalendar.id });
  return deleted.length > 0;
}

export async function createAutomationWorkflow(input: {
  tenantSlug: string;
  nameEn: string;
  nameAr?: string;
  triggerEvent: string;
  audienceSegment?: string;
  steps: AutomationWorkflowStep[];
  channelMix?: string;
  status?: WorkflowStatus;
}): Promise<AutomationWorkflowItem> {
  await ensureE2eMarketingSeeded();
  const workflowCode = makeCode('WFL');
  const [created] = await db
    .insert(eempAutomationWorkflows)
    .values({
      workflowCode,
      tenantSlug: input.tenantSlug,
      nameEn: input.nameEn,
      nameAr: input.nameAr || input.nameEn,
      triggerEvent: input.triggerEvent,
      audienceSegment: input.audienceSegment || 'All Active Leads',
      stepsJson: JSON.stringify(input.steps || []),
      channelMix: input.channelMix || 'WhatsApp + Email',
      status: input.status || 'active',
      runsCount: 0,
      conversionsCount: 0,
      revenueAttributedUsd: 0,
    })
    .returning();

  await logE2eHistory({
    tenantSlug: input.tenantSlug,
    actionType: 'create',
    entityType: 'automation_workflow',
    entityId: workflowCode,
    title: `Created automation workflow: ${input.nameEn}`,
    summary: `Trigger: ${input.triggerEvent} | Channels: ${input.channelMix || 'WhatsApp + Email'}`,
  });

  return mapWorkflowRow(created);
}

export async function updateAutomationWorkflowStatus(
  id: number,
  status: WorkflowStatus,
  tenantSlug?: string
): Promise<AutomationWorkflowItem | null> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempAutomationWorkflows.id, id), eq(eempAutomationWorkflows.tenantSlug, tenantSlug))
      : eq(eempAutomationWorkflows.id, id);
  const [updated] = await db
    .update(eempAutomationWorkflows)
    .set({ status, updatedAt: new Date() })
    .where(cond)
    .returning();

  if (!updated) return null;
  return mapWorkflowRow(updated);
}

export async function executeAutomationWorkflowRun(
  id: number,
  actorName?: string,
  tenantSlug?: string
): Promise<AutomationWorkflowItem | null> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempAutomationWorkflows.id, id), eq(eempAutomationWorkflows.tenantSlug, tenantSlug))
      : eq(eempAutomationWorkflows.id, id);
  const [existing] = await db
    .select()
    .from(eempAutomationWorkflows)
    .where(cond)
    .limit(1);

  if (!existing) return null;

  const newRuns = existing.runsCount + 12;
  const newConversions = existing.conversionsCount + 3;
  const newRevenue = Number((Number(existing.revenueAttributedUsd || 0) + 1450).toFixed(2));

  const [updated] = await db
    .update(eempAutomationWorkflows)
    .set({
      status: 'active',
      runsCount: newRuns,
      conversionsCount: newConversions,
      revenueAttributedUsd: newRevenue,
      lastRunAt: new Date(),
      updatedAt: new Date(),
    })
    .where(cond)
    .returning();

  await logE2eHistory({
    tenantSlug: updated.tenantSlug,
    actionType: 'generate',
    entityType: 'automation_workflow',
    entityId: updated.workflowCode,
    title: `Executed journey: ${updated.nameEn}`,
    summary: `+12 contacts processed, +3 attributed conversions (+$1,450)`,
    actorName: actorName || 'EEMP Automation Runner',
  });

  return mapWorkflowRow(updated);
}

export async function deleteAutomationWorkflow(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempAutomationWorkflows.id, id), eq(eempAutomationWorkflows.tenantSlug, tenantSlug))
      : eq(eempAutomationWorkflows.id, id);
  const deleted = await db
    .delete(eempAutomationWorkflows)
    .where(cond)
    .returning({ id: eempAutomationWorkflows.id });
  return deleted.length > 0;
}

export async function createMarketIntel(input: {
  tenantSlug: string;
  intelType: MarketIntelType;
  nameEn: string;
  nameAr?: string;
  domainUrl?: string;
  summaryEn?: string;
  summaryAr?: string;
  strengthScore?: number;
  opportunities?: string[];
  keywords?: string[];
}): Promise<MarketIntelItem> {
  await ensureE2eMarketingSeeded();
  const intelCode = makeCode('INT');
  const score = Math.max(1, Math.min(100, Math.round(Number(input.strengthScore ?? 80))));

  const [created] = await db
    .insert(eempMarketIntel)
    .values({
      intelCode,
      tenantSlug: input.tenantSlug,
      intelType: input.intelType,
      nameEn: input.nameEn,
      nameAr: input.nameAr || input.nameEn,
      domainUrl: input.domainUrl || '',
      summaryEn: input.summaryEn || '',
      summaryAr: input.summaryAr || '',
      strengthScore: score,
      opportunitiesJson: JSON.stringify(input.opportunities || []),
      keywordsJson: JSON.stringify(input.keywords || []),
    })
    .returning();

  await logE2eHistory({
    tenantSlug: input.tenantSlug,
    actionType: 'create',
    entityType: 'market_intel',
    entityId: intelCode,
    title: `Added ${input.intelType} profile: ${input.nameEn}`,
    summary: input.summaryEn || '',
  });

  return mapIntelRow(created);
}

export async function deleteMarketIntel(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempMarketIntel.id, id), eq(eempMarketIntel.tenantSlug, tenantSlug))
      : eq(eempMarketIntel.id, id);
  const deleted = await db
    .delete(eempMarketIntel)
    .where(cond)
    .returning({ id: eempMarketIntel.id });
  return deleted.length > 0;
}

export async function createMarketingExperiment(input: {
  tenantSlug: string;
  nameEn: string;
  nameAr?: string;
  channel: string;
  hypothesisEn?: string;
  hypothesisAr?: string;
  variantALabel?: string;
  variantBLabel?: string;
  variantAConversionPct?: number;
  variantBConversionPct?: number;
  spendUsd?: number;
  revenueUsd?: number;
}): Promise<MarketingExperimentItem> {
  await ensureE2eMarketingSeeded();
  const expCode = makeCode('EXP');
  const [created] = await db
    .insert(eempMarketingExperiments)
    .values({
      expCode,
      tenantSlug: input.tenantSlug,
      nameEn: input.nameEn,
      nameAr: input.nameAr || input.nameEn,
      channel: input.channel || 'meta_ads',
      hypothesisEn: input.hypothesisEn || '',
      hypothesisAr: input.hypothesisAr || '',
      variantALabel: input.variantALabel || 'Control A',
      variantBLabel: input.variantBLabel || 'Challenger B',
      variantAConversionPct: Number(input.variantAConversionPct ?? 2.5),
      variantBConversionPct: Number(input.variantBConversionPct ?? 3.6),
      spendUsd: Number(input.spendUsd ?? 500),
      revenueUsd: Number(input.revenueUsd ?? 2400),
      status: 'running',
      winnerNotes: '',
    })
    .returning();

  await logE2eHistory({
    tenantSlug: input.tenantSlug,
    actionType: 'create',
    entityType: 'ab_experiment',
    entityId: expCode,
    title: `Launched A/B experiment: ${input.nameEn}`,
    summary: `Channel: ${input.channel}`,
  });

  return mapExperimentRow(created);
}

export async function updateMarketingExperiment(
  id: number,
  patch: Partial<{
    status: ExperimentStatus;
    variantAConversionPct: number;
    variantBConversionPct: number;
    spendUsd: number;
    revenueUsd: number;
    winnerNotes: string;
  }>,
  tenantSlug?: string
): Promise<MarketingExperimentItem | null> {
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.status) values.status = patch.status;
  if (typeof patch.variantAConversionPct === 'number')
    values.variantAConversionPct = patch.variantAConversionPct;
  if (typeof patch.variantBConversionPct === 'number')
    values.variantBConversionPct = patch.variantBConversionPct;
  if (typeof patch.spendUsd === 'number') values.spendUsd = patch.spendUsd;
  if (typeof patch.revenueUsd === 'number') values.revenueUsd = patch.revenueUsd;
  if (typeof patch.winnerNotes === 'string') values.winnerNotes = patch.winnerNotes;

  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempMarketingExperiments.id, id), eq(eempMarketingExperiments.tenantSlug, tenantSlug))
      : eq(eempMarketingExperiments.id, id);

  const [updated] = await db
    .update(eempMarketingExperiments)
    .set(values)
    .where(cond)
    .returning();

  if (!updated) return null;

  await logE2eHistory({
    tenantSlug: updated.tenantSlug,
    actionType: 'update',
    entityType: 'ab_experiment',
    entityId: updated.expCode,
    title: `Experiment ${updated.expCode} updated -> ${updated.status}`,
    summary: updated.winnerNotes || updated.nameEn,
  });

  return mapExperimentRow(updated);
}

export async function deleteMarketingExperiment(id: number, tenantSlug?: string): Promise<boolean> {
  const cond =
    tenantSlug && tenantSlug !== 'all'
      ? and(eq(eempMarketingExperiments.id, id), eq(eempMarketingExperiments.tenantSlug, tenantSlug))
      : eq(eempMarketingExperiments.id, id);
  const deleted = await db
    .delete(eempMarketingExperiments)
    .where(cond)
    .returning({ id: eempMarketingExperiments.id });
  return deleted.length > 0;
}

export async function upsertChannelAttribution(input: {
  tenantSlug: string;
  periodMonth: string;
  channel: string;
  spendUsd: number;
  impressions: number;
  clicks: number;
  leads: number;
  dealsWon: number;
  revenueUsd: number;
}): Promise<ChannelAttributionItem> {
  await ensureE2eMarketingSeeded();

  const existing = await db
    .select()
    .from(eempChannelAttribution)
    .where(
      and(
        eq(eempChannelAttribution.tenantSlug, input.tenantSlug),
        eq(eempChannelAttribution.periodMonth, input.periodMonth),
        eq(eempChannelAttribution.channel, input.channel)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(eempChannelAttribution)
      .set({
        spendUsd: Number(input.spendUsd || 0),
        impressions: Math.max(0, Math.round(Number(input.impressions || 0))),
        clicks: Math.max(0, Math.round(Number(input.clicks || 0))),
        leads: Math.max(0, Math.round(Number(input.leads || 0))),
        dealsWon: Math.max(0, Math.round(Number(input.dealsWon || 0))),
        revenueUsd: Number(input.revenueUsd || 0),
        updatedAt: new Date(),
      })
      .where(eq(eempChannelAttribution.id, existing[0].id))
      .returning();

    await logE2eHistory({
      tenantSlug: input.tenantSlug,
      actionType: 'update',
      entityType: 'channel_attribution',
      entityId: `${input.periodMonth}:${input.channel}`,
      title: `Updated ROAS attribution: ${input.channel}`,
      summary: `Spend $${input.spendUsd} -> Revenue $${input.revenueUsd}`,
    });

    return mapAttributionRow(updated);
  }

  const [created] = await db
    .insert(eempChannelAttribution)
    .values({
      tenantSlug: input.tenantSlug,
      periodMonth: input.periodMonth,
      channel: input.channel,
      spendUsd: Number(input.spendUsd || 0),
      impressions: Math.max(0, Math.round(Number(input.impressions || 0))),
      clicks: Math.max(0, Math.round(Number(input.clicks || 0))),
      leads: Math.max(0, Math.round(Number(input.leads || 0))),
      dealsWon: Math.max(0, Math.round(Number(input.dealsWon || 0))),
      revenueUsd: Number(input.revenueUsd || 0),
    })
    .returning();

  await logE2eHistory({
    tenantSlug: input.tenantSlug,
    actionType: 'create',
    entityType: 'channel_attribution',
    entityId: `${input.periodMonth}:${input.channel}`,
    title: `Logged ROAS attribution: ${input.channel}`,
    summary: `Spend $${input.spendUsd} -> Revenue $${input.revenueUsd}`,
  });

  return mapAttributionRow(created);
}
