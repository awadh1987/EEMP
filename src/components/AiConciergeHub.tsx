import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Cpu,
  Edit3,
  FileText,
  Globe,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ConciergeActionTarget,
  ConciergeAttachment,
  ConciergeMessage,
  ConciergeSubagentId,
} from '../types/enterpriseOps';
import type { UiLanguage } from '../i18n/uiStrings';

interface AiConciergeHubProps {
  mode: 'page' | 'drawer';
  uiLang: UiLanguage;
  currentView: string;
  authHeaders?: Record<string, string>;
  tenantName: string;
  tenantSlug: string;
  rootDomain: string;
  isVisitor: boolean;
  totalTenants: number;
  activeSubscriptions: number;
  activeOneTimeProjects: number;
  onNavigateView: (target: ConciergeActionTarget) => void;
  onCloseDrawer?: () => void;
}

const SUBAGENT_META: Record<
  ConciergeSubagentId,
  {
    nameEn: string;
    nameAr: string;
    roleEn: string;
    roleAr: string;
    icon: typeof Compass;
  }
> = {
  concierge_guide: {
    nameEn: 'Visitor & User Guider',
    nameAr: 'مرشد الزوار والمستخدمين',
    roleEn: 'Interactive tours & workspace navigation',
    roleAr: 'جولات تفاعلية وتوجيه داخل المنصة',
    icon: Compass,
  },
  sales_advisor: {
    nameEn: 'Sales & Package Advisor',
    nameAr: 'مستشار المبيعات والباقات',
    roleEn: 'SaaS plans vs. One-Time fixed projects',
    roleAr: 'مقارنة اشتراكات SaaS ومشاريع المرة الواحدة',
    icon: Layers,
  },
  domain_architect: {
    nameEn: 'Domains & DNS Architect',
    nameAr: 'مهندس النطاقات والـ DNS',
    roleEn: 'Subdomain trees, CNAME/TXT & SSL setup',
    roleAr: 'شجرة النطاقات الفرعية وسجلات DNS وSSL',
    icon: Globe,
  },
  accounting_billing: {
    nameEn: 'Accounting & Billing Specialist',
    nameAr: 'أخصائي المحاسبة والفوترة',
    roleEn: 'Payments, VAT invoices & double-entry ledger',
    roleAr: 'طرق الدفع والفواتير الضريبية والقيود المحاسبية',
    icon: Receipt,
  },
  creative_media: {
    nameEn: 'PDF, Image & Camera Analyst',
    nameAr: 'محلل PDF والصور والكاميرا',
    roleEn: 'Visual audits, briefs, receipts & brand reviews',
    roleAr: 'تحليل المستندات والتصاميم والإيصالات والكاميرا',
    icon: Sparkles,
  },
};

const GUIDED_TOURS: Array<{
  id: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  promptEn: string;
  promptAr: string;
  steps: Array<{ labelEn: string; labelAr: string; target: ConciergeActionTarget }>;
}> = [
  {
    id: 'visitor_start',
    titleEn: 'New Visitor Discovery Tour',
    titleAr: 'جولة تعريفية للزوار الجدد',
    descEn: 'Understand how EEMP unifies AI marketing, branding, domains, and client portals.',
    descAr: 'تعرّف على كيفية دمج EEMP للتسويق والهوية والنطاقات وبوابات العملاء.',
    promptEn:
      'Give me a warm 60-second guided walkthrough of End-to-End Marketing Platform (EEMP) as a new visitor and tell me the best place to start.',
    promptAr:
      'قدّم لي جولة تعريفية ودودة وسريعة داخل منصة التسويق المتكاملة (EEMP) كزائر جديد وأرشدني لأفضل نقطة بداية.',
    steps: [
      { labelEn: '1. Showcase & Pricing', labelAr: '1. العرض والباقات', target: 'home' },
      { labelEn: '2. Graphic Studio', labelAr: '2. مولد الجرافيك', target: 'graphics' },
      { labelEn: '3. Register & Checkout', labelAr: '3. التسجيل والدفع', target: 'commerce' },
    ],
  },
  {
    id: 'saas_vs_onetime',
    titleEn: 'SaaS vs. One-Time Client Guide',
    titleAr: 'دليل مقارنة SaaS ومشاريع المرة الواحدة',
    descEn: 'Decide between monthly isolated workspace SaaS or a fixed-price one-time project.',
    descAr: 'اختر الأنسب بين اشتراك SaaS المتكرر أو مشروع عميل لمرة واحدة بسعر ثابت.',
    promptEn:
      'Compare EEMP SaaS subscriptions versus One-Time Client Project packages and recommend the right option with multi-currency pricing.',
    promptAr:
      'قارن لي بين اشتراكات SaaS الشهرية ومشاريع العملاء لمرة واحدة في EEMP واقترح الخيار الأنسب مع طرق الدفع المتاحة.',
    steps: [
      { labelEn: '1. Compare Dual Models', labelAr: '1. مقارنة النظامين', target: 'commerce' },
      { labelEn: '2. Review Ledger & Tax', labelAr: '2. الفواتير والمحاسبة', target: 'accounting' },
    ],
  },
  {
    id: 'domain_setup',
    titleEn: 'Custom Domain Link / Unlink & DNS',
    titleAr: 'ربط وفك ربط النطاق المخصص وDNS',
    descEn: 'Link or unlink a custom domain, configure CNAME/A/TXT records, and track SSL status.',
    descAr: 'ربط أو فك ربط النطاق المخصص وتوثيق سجلات CNAME وA وTXT وحالة SSL.',
    promptEn:
      'Walk me step by step through linking or unlinking a custom domain for my workspace and verifying CNAME, A, and TXT DNS records.',
    promptAr:
      'اشرح لي خطوة بخطوة كيفية ربط وفك ربط النطاق المخصص لمساحة عملي وتوثيق سجلات CNAME وA وTXT.',
    steps: [
      { labelEn: '1. Webhooks & Domains', labelAr: '1. الويب هوك والنطاقات', target: 'commsInfra' },
      { labelEn: '2. Domain Tree', labelAr: '2. شجرة النطاقات', target: 'domains' },
    ],
  },
  {
    id: 'webhooks_isolation',
    titleEn: 'Workspace Webhooks & Isolation',
    titleAr: 'الويب هوك (HMAC) وعزل مساحة العمل',
    descEn: 'Configure HMAC-SHA256 webhooks, rotate secrets, test/retry deliveries, and verify strict isolation.',
    descAr: 'إعداد نقاط الويب هوك بتوقيع HMAC-SHA256 وتدوير المفاتيح واختبار التسليم والتحقق من العزل الصارم.',
    promptEn:
      'Teach me how to configure workspace webhooks with HMAC-SHA256 signing, SSRF protection, test/retry delivery, and how strict workspace isolation protects our secrets from Super Admin.',
    promptAr:
      'علّمني كيفية إعداد نقاط الويب هوك بتوقيع HMAC-SHA256 وحماية SSRF وإرسال حدث تجريبي، وكيف يحمي العزل الصارم أسرار وكالتنا عن المدير العام.',
    steps: [
      { labelEn: '1. Open Webhooks Panel', labelAr: '1. فتح لوحة الويب هوك', target: 'commsInfra' },
      { labelEn: '2. Client Portal', labelAr: '2. بوابة العملاء', target: 'portal' },
    ],
  },
  {
    id: 'ai_credits_prepaid',
    titleEn: 'Prepaid AI Credits, Proof & 3-Way Margins',
    titleAr: 'شحن رصيد الذكاء الاصطناعي والأسعار والهوامش',
    descEn: 'Unlock AI-API generation with EEMP payment methods, receipt upload, 3-way margins, and reserve/refund safety.',
    descAr: 'فتح أدوات AI-API عبر وسائل دفع EEMP ورفع إيصال السداد والتسعير الثلاثي وحماية الحجز والاسترداد.',
    promptEn:
      'Teach me how to unlock prepaid AI-API credits by submitting payment proof via EEMP payment methods, how 3-way margin pricing works, and how reserve-and-refund protects our balance.',
    promptAr:
      'علّمني كيفية شحن رصيد الذكاء الاصطناعي ورفع إيصال السداد عبر وسائل دفع EEMP، وكيف يعمل التسعير الثلاثي (تكلفة Google / الوكالة / العميل) ونظام الحجز والاسترداد.',
    steps: [
      { labelEn: '1. Credits & Payment Proof', labelAr: '1. شحن الرصيد والإيصال', target: 'commerce' },
      { labelEn: '2. AI Strategy Studio', labelAr: '2. استوديو الخطط', target: 'studio' },
    ],
  },
  {
    id: 'client_first_url',
    titleEn: 'Client-First Flow (Start with Website URL)',
    titleAr: 'تدفق العميل أولاً (لصق رابط الموقع)',
    descEn: 'Start by pasting a client website URL to audit and bind campaigns, branding, and reels cleanly.',
    descAr: 'ابدأ بلصق رابط موقع العميل لفحصه وربط الحملات والهوية والفيديوهات بسياق معزول.',
    promptEn:
      'Walk me through the Client-First URL intake flow for EEMP Direct Provider and agency workspaces.',
    promptAr:
      'اشرح لي خطوات تدفق العميل أولاً بدءاً من لصق رابط موقع العميل وفحصه وربطه بالأدوات.',
    steps: [
      { labelEn: '1. Launch Studio', labelAr: '1. فتح الاستوديو', target: 'studio' },
      { labelEn: '2. Multi-Channel Ads', labelAr: '2. الحملات الإعلانية', target: 'campaigns' },
    ],
  },
  {
    id: 'finance_ops',
    titleEn: 'Payments & Double-Entry Accounting',
    titleAr: 'المدفوعات والنظام المحاسبي',
    descEn: 'See how self-registrations auto-post tax invoices and balanced journal entries.',
    descAr: 'شاهد كيف يُسجل كل دفع تلقائياً في الفواتير ودفتر الأستاذ وميزان المراجعة.',
    promptEn:
      'Walk me through how EEMP payments, VAT invoices, and double-entry general ledger accounting connect together.',
    promptAr:
      'اشرح لي كيف ترتبط طرق الدفع والفواتير الضريبية والقيود المحاسبية المزدوجة وميزان المراجعة داخل EEMP.',
    steps: [
      { labelEn: '1. Checkout Methods', labelAr: '1. بوابات وطرق الدفع', target: 'commerce' },
      { labelEn: '2. Accounting Ledger', labelAr: '2. دفتر الأستاذ والميزان', target: 'accounting' },
    ],
  },
];

const VOICE_OPTIONS = [
  { id: 'Kore', labelEn: 'Kore · Warm Executive', labelAr: 'Kore · صوت تنفيذي دافئ' },
  { id: 'Zephyr', labelEn: 'Zephyr · Friendly Guide', labelAr: 'Zephyr · مرشد ودود' },
  { id: 'Puck', labelEn: 'Puck · Energetic Advisor', labelAr: 'Puck · مستشار نشيط' },
  { id: 'Charon', labelEn: 'Charon · Calm Analyst', labelAr: 'Charon · محلل هادئ' },
] as const;

type ArabicAccentId = 'msa' | 'ye-sanaani' | 'ye-adeni' | 'ye-hadhrami' | 'ye-taizzi';

interface ArabicAccentProfile {
  id: ArabicAccentId;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  isYemeni: boolean;
  locale: string;
  rate: number;
  pitch: number;
  slangHint?: string;
}

const ACCENT_STORAGE_KEY = 'eemp_concierge_ar_accent';

const ARABIC_ACCENT_ORDER: ArabicAccentId[] = [
  'msa',
  'ye-sanaani',
  'ye-adeni',
  'ye-hadhrami',
  'ye-taizzi',
];

const ARABIC_ACCENT_PROFILES: Record<ArabicAccentId, ArabicAccentProfile> = {
  msa: {
    id: 'msa',
    labelAr: 'فصحى (معتدل / MSA)',
    labelEn: 'MSA · Modern Standard Arabic',
    shortAr: 'فصحى (معتدل)',
    shortEn: 'MSA',
    isYemeni: false,
    locale: 'ar-SA',
    rate: 1.0,
    pitch: 1.0,
  },
  'ye-sanaani': {
    id: 'ye-sanaani',
    labelAr: "يمني · صنعاني (Sana'ani)",
    labelEn: "Yemeni · Sana'ani (صنعاني)",
    shortAr: 'يمني · صنعاني',
    shortEn: "Yemeni · Sana'ani",
    isYemeni: true,
    locale: 'ar-YE',
    rate: 0.95,
    pitch: 0.97,
    slangHint:
      "Use light, warm, business-appropriate Sana'ani Yemeni Arabic phrasing (e.g., حياك الله، أبشر، تمام، مافيش مشكلة، يا غالي) while keeping all technical, pricing, and platform details crystal clear.",
  },
  'ye-adeni': {
    id: 'ye-adeni',
    labelAr: 'يمني · عدني (Adeni)',
    labelEn: 'Yemeni · Adeni (عدني)',
    shortAr: 'يمني · عدني',
    shortEn: 'Yemeni · Adeni',
    isYemeni: true,
    locale: 'ar-YE',
    rate: 1.02,
    pitch: 1.04,
    slangHint:
      'Use light, friendly, business-appropriate Adeni Yemeni Arabic phrasing (e.g., أهلاً بك، ولا يهمك، عال العال، تمام، حاضر) while keeping all technical, pricing, and platform details clear and professional.',
  },
  'ye-hadhrami': {
    id: 'ye-hadhrami',
    labelAr: 'يمني · حضرمي (Hadhrami)',
    labelEn: 'Yemeni · Hadhrami (حضرمي)',
    shortAr: 'يمني · حضرمي',
    shortEn: 'Yemeni · Hadhrami',
    isYemeni: true,
    locale: 'ar-YE',
    rate: 0.96,
    pitch: 0.98,
    slangHint:
      'Use light, warm, courteous Hadhrami Yemeni Arabic phrasing (e.g., حياك الله، على راسي، أبشر بالخير، طيب، ما يهمك) while keeping all technical, pricing, and platform details clear and professional.',
  },
  'ye-taizzi': {
    id: 'ye-taizzi',
    labelAr: "يمني · تعزي (Ta'izzi)",
    labelEn: "Yemeni · Ta'izzi (تعزي)",
    shortAr: 'يمني · تعزي',
    shortEn: "Yemeni · Ta'izzi",
    isYemeni: true,
    locale: 'ar-YE',
    rate: 0.99,
    pitch: 1.02,
    slangHint:
      "Use light, approachable, business-appropriate Ta'izzi Yemeni Arabic phrasing (e.g., أهلاً وسهلاً، تمام، من عيوني، ولا يهمك، خطوة بخطوة) while keeping all technical, pricing, and platform details clear and professional.",
  },
};

const readStoredAccent = (): ArabicAccentId => {
  if (typeof window === 'undefined') return 'msa';
  try {
    const raw = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    if (raw && raw in ARABIC_ACCENT_PROFILES) {
      return raw as ArabicAccentId;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'msa';
};

type SpeechLang = 'ar' | 'en';

interface SpeechSegment {
  text: string;
  lang: SpeechLang;
}

const isBrowserSpeechSupported = (): boolean =>
  typeof window !== 'undefined' &&
  'speechSynthesis' in window &&
  typeof SpeechSynthesisUtterance !== 'undefined';

const sanitizeTextForSpeech = (raw: string): string =>
  raw
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_`#]+/g, ' ')
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

const detectSegmentLang = (text: string, fallbackLang: SpeechLang): SpeechLang => {
  const arCount = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const enCount = (text.match(/[A-Za-z]/g) || []).length;
  if (arCount > 0 && (arCount >= enCount * 0.5 || arCount >= 4)) {
    return 'ar';
  }
  if (enCount > 0) {
    return 'en';
  }
  return fallbackLang;
};

const chunkLongSegment = (text: string, maxLen = 220): string[] => {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxLen) {
    let splitAt = -1;
    const windowSlice = remaining.slice(0, maxLen);
    const punctMatch = Math.max(
      windowSlice.lastIndexOf('،'),
      windowSlice.lastIndexOf(','),
      windowSlice.lastIndexOf('؛'),
      windowSlice.lastIndexOf(';')
    );
    if (punctMatch >= Math.floor(maxLen * 0.45)) {
      splitAt = punctMatch + 1;
    } else {
      const spaceIdx = windowSlice.lastIndexOf(' ');
      splitAt = spaceIdx > 0 ? spaceIdx : maxLen;
    }
    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
};

const splitSpeechSegments = (raw: string, fallbackLang: SpeechLang): SpeechSegment[] => {
  const cleaned = sanitizeTextForSpeech(raw);
  if (!cleaned) return [];

  const rawPieces = cleaned
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tagged: SpeechSegment[] = [];
  for (const piece of rawPieces) {
    const subChunks = chunkLongSegment(piece, 220);
    for (const chunk of subChunks) {
      tagged.push({
        text: chunk,
        lang: detectSegmentLang(chunk, fallbackLang),
      });
    }
  }

  const merged: SpeechSegment[] = [];
  for (const seg of tagged) {
    const prev = merged[merged.length - 1];
    if (prev && prev.lang === seg.lang && prev.text.length + 1 + seg.text.length <= 200) {
      prev.text = `${prev.text} ${seg.text}`;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
};

const loadBrowserVoices = (timeoutMs = 600): Promise<SpeechSynthesisVoice[]> => {
  if (!isBrowserSpeechSupported()) {
    return Promise.resolve([]);
  }
  const synth = window.speechSynthesis;
  const existing = synth.getVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const prevOnVoicesChanged = synth.onvoiceschanged;

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', handleVoicesChanged);
      }
      if (synth.onvoiceschanged === handleVoicesChanged) {
        synth.onvoiceschanged = prevOnVoicesChanged ?? null;
      }
      resolve(synth.getVoices());
    };

    const handleVoicesChanged = () => {
      finish();
    };

    const timer = window.setTimeout(finish, timeoutMs);

    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', handleVoicesChanged);
    } else {
      synth.onvoiceschanged = handleVoicesChanged;
    }
  });
};

const pickBrowserVoice = (
  voices: SpeechSynthesisVoice[],
  lang: SpeechLang
): SpeechSynthesisVoice | null => {
  if (!voices.length) return null;
  const normalizeLang = (tag: string) => tag.replace('_', '-').toLowerCase();
  const matching = voices.filter((v) => normalizeLang(v.lang).startsWith(lang));
  if (!matching.length) return null;

  const preferredLocales =
    lang === 'ar'
      ? ['ar-ye', 'ar-sa', 'ar-om', 'ar-ae', 'ar-kw', 'ar-qa', 'ar-bh']
      : ['en-us', 'en-gb'];

  for (const locale of preferredLocales) {
    const exact = matching.find((v) => normalizeLang(v.lang) === locale);
    if (exact) return exact;
  }

  const defaultVoice = matching.find((v) => v.default);
  return defaultVoice || matching[0];
};

interface ConciergeFollowUpChip {
  labelEn: string;
  labelAr: string;
  promptEn: string;
  promptAr: string;
  accentSwitch?: ArabicAccentId;
}

interface EempConfirmationGate {
  required: boolean;
  intent: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  targetView: ConciergeActionTarget;
  safetyTier: string;
  fields: Array<{ labelAr: string; labelEn: string; value: string }>;
  originalText: string;
  source: 'voice' | 'chat' | 'server';
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const getSpeechRecognitionCtor = (): (new () => BrowserSpeechRecognition) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

const EEMP_WRITE_GATE_PATTERNS: Array<{
  intent: string;
  regex: RegExp;
  titleAr: string;
  titleEn: string;
  targetView: ConciergeActionTarget;
}> = [
  {
    intent: 'create_campaign',
    regex: /(?:أنشئ|انشئ|أطلق|اطلق|نفذ|نفّذ|اعمل)\s+(?:حملة|حمله)|(?:create|launch|publish|start)\s+(?:a\s+)?campaign/i,
    titleAr: 'بوابة تأكيد إنشاء الحملة',
    titleEn: 'Campaign Creation Confirmation Gate',
    targetView: 'campaigns',
  },
  {
    intent: 'create_client',
    regex: /(?:أضف|اضف|أنشئ|انشئ|سجل|سجّل)\s+(?:عميل|حساب\s+عميل)|(?:create|add|register)\s+(?:a\s+)?(?:new\s+)?client/i,
    titleAr: 'بوابة تأكيد إضافة عميل',
    titleEn: 'Client Onboarding Confirmation Gate',
    targetView: 'portal',
  },
  {
    intent: 'draft_invoice_or_journal',
    regex: /(?:أصدر|اصدر|أنشئ|انشئ|سجل|سجّل|رحل|رحّل)\s+(?:فاتورة|فاتوره|قيد|دفعة|دفعه|سند)|(?:create|issue|draft|post)\s+(?:an?\s+)?(?:invoice|journal|payment|ledger)/i,
    titleAr: 'بوابة تأكيد القيود والفواتير',
    titleEn: 'Invoice & Ledger Confirmation Gate',
    targetView: 'accounting',
  },
  {
    intent: 'mutate_webhook_or_domain',
    regex: /(?:اربط|فك\s*ربط)\s+(?:نطاق|دومين)|(?:احذف|دور|دوّر|أنشئ|انشئ)\s+(?:ويب\s*هوك|مفتاح)|(?:link|unlink)\s+(?:custom\s+)?domain|(?:delete|rotate|create)\s+(?:a\s+)?webhook/i,
    titleAr: 'بوابة تأكيد تعديل النطاق أو الويب هوك',
    titleEn: 'Domain / Webhook Change Confirmation Gate',
    targetView: 'commsInfra',
  },
];

const detectEempClientWriteGate = (
  text: string,
  workspaceLabel: string,
  roleLabel: string,
  source: 'voice' | 'chat'
): EempConfirmationGate | null => {
  const clean = text.trim();
  if (!clean) return null;
  for (const rule of EEMP_WRITE_GATE_PATTERNS) {
    if (rule.regex.test(clean)) {
      return {
        required: true,
        intent: rule.intent,
        titleAr: rule.titleAr,
        titleEn: rule.titleEn,
        summaryAr: `تم رصد أمر كتابة/تشغيل عبر ${source === 'voice' ? 'الصوت' : 'المحادثة'} داخل (${workspaceLabel}): «${clean.slice(0, 180)}». لن يتم تنفيذ أو ترحيل أي تعديل قبل تأكيدك الصريح.`,
        summaryEn: `Detected ${source} write/operational command in (${workspaceLabel}): "${clean.slice(0, 180)}". No mutation will be committed without your explicit confirmation.`,
        targetView: rule.targetView,
        safetyTier: 'confirmation_required',
        fields: [
          { labelAr: 'الأمر المستخرج', labelEn: 'Extracted Intent', value: rule.intent },
          { labelAr: 'مساحة العمل', labelEn: 'Workspace', value: workspaceLabel },
          { labelAr: 'الدور', labelEn: 'Role', value: roleLabel },
        ],
        originalText: clean,
        source,
      };
    }
  }
  return null;
};

type ConciergeUiMessage = ConciergeMessage & {
  followUpChips?: ConciergeFollowUpChip[];
  subagentLabelAr?: string;
  subagentLabelEn?: string;
  executionTrace?: {
    intent: string;
    subagentLabelAr: string;
    subagentLabelEn: string;
    targetRouteOrModal: string;
    safetyTier: string;
    identityScope: string;
    workspaceScope: string;
  };
};

const DEFAULT_FOLLOWUP_CHIPS: ConciergeFollowUpChip[] = [
  {
    labelEn: 'See packages',
    labelAr: 'استعراض الباقات',
    promptEn: 'Compare EEMP SaaS subscription plans and One-Time client packages.',
    promptAr: 'اشرح لي باقات الاشتراك الشهري SaaS ومشاريع المرة الواحدة مع الأسعار.',
  },
  {
    labelEn: 'Tell me about Asulob Media',
    labelAr: 'عن أسلوب ميديا',
    promptEn: 'Tell me about Asulob Media and the digital marketing services you offer.',
    promptAr: 'عرّفني على أسلوب ميديا (Asulob Media) والخدمات التسويقية والإبداعية التي تقدمونها.',
  },
  {
    labelEn: 'Ask in Yemeni Arabic',
    labelAr: 'تحدث باللهجة اليمنية',
    promptEn: 'كلّمني باللهجة اليمنية واشرح لي كيف تساعدون مشروعي يكبر عبر المنصة.',
    promptAr: 'كلّمني باللهجة اليمنية واشرح لي كيف تساعدون مشروعي يكبر عبر المنصة.',
    accentSwitch: 'ye-sanaani',
  },
];

const renderInlineMarkdown = (text: string): React.ReactNode[] => {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[0.88em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

const renderFormattedMessage = (text: string): React.ReactNode => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let paragraphLines: string[] = [];

  const flushParagraph = (key: string) => {
    if (!paragraphLines.length) return;
    const content = paragraphLines.join('\n').trim();
    paragraphLines = [];
    if (!content) return;
    blocks.push(
      <p
        key={key}
        dir="auto"
        style={{ unicodeBidi: 'plaintext' }}
        className="whitespace-pre-wrap break-words leading-relaxed"
      >
        {renderInlineMarkdown(content)}
      </p>
    );
  };

  const flushList = (key: string) => {
    if (!listItems.length) return;
    const items = [...listItems];
    const ordered = listOrdered;
    listItems = [];
    listOrdered = false;
    const Tag = ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={key}
        className={`space-y-1 ps-4 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-teal-600 dark:marker:text-teal-400`}
      >
        {items.map((item, i) => (
          <li
            key={i}
            dir="auto"
            style={{ unicodeBidi: 'plaintext' }}
            className="break-words leading-relaxed"
          >
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </Tag>
    );
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph(`p_${idx}`);
      flushList(`l_${idx}`);
      return;
    }
    const bulletMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph(`p_${idx}`);
      if (listItems.length && listOrdered) flushList(`l_${idx}`);
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      return;
    }
    if (orderedMatch) {
      flushParagraph(`p_${idx}`);
      if (listItems.length && !listOrdered) flushList(`l_${idx}`);
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      return;
    }
    flushList(`l_${idx}`);
    paragraphLines.push(rawLine);
  });

  flushParagraph('p_end');
  flushList('l_end');

  return <div className="space-y-2">{blocks}</div>;
};

const CONCIERGE_VIEW_LABELS: Record<string, { ar: string; en: string }> = {
  home: { ar: 'الصفحة الرئيسية', en: 'Home' },
  tenanthome: { ar: 'الصفحة الرئيسية للوكالة', en: 'Agency Home' },
  agency_home: { ar: 'الصفحة الرئيسية للوكالة', en: 'Agency Home' },
  studio: { ar: 'استوديو الاستراتيجية', en: 'Strategy Studio' },
  graphics: { ar: 'استوديو الجرافيك', en: 'Graphic Studio' },
  brand: { ar: 'الهوية البصرية', en: 'Brand Studio' },
  campaigns: { ar: 'إدارة الحملات', en: 'Campaigns' },
  media: { ar: 'إنتاج الوسائط', en: 'Media Studio' },
  domains: { ar: 'النطاقات والروابط', en: 'Domains & SSL' },
  commsinfra: { ar: 'البنية التحتية والويب هوك', en: 'Webhooks & Domains' },
  commerce: { ar: 'الباقات والاشتراكات', en: 'Packages & Commerce' },
  accounting: { ar: 'المحاسبة والفوترة', en: 'Accounting & Billing' },
  portal: { ar: 'بوابة العملاء', en: 'Client Portal' },
  concierge: { ar: 'المساعد الذكي', en: 'Unified AI Assistant' },
  admin: { ar: 'إشراف المنصة التجميعي', en: 'Platform Oversight' },
};

const resolveConciergeViewLabel = (view: string): { ar: string; en: string } => {
  const key = (view || 'home').trim().toLowerCase();
  return CONCIERGE_VIEW_LABELS[key] || { ar: 'الصفحة الرئيسية', en: 'Home' };
};

export const AiConciergeHub: React.FC<AiConciergeHubProps> = ({
  mode,
  uiLang,
  currentView,
  authHeaders,
  tenantName,
  tenantSlug,
  rootDomain,
  isVisitor,
  totalTenants,
  activeSubscriptions,
  activeOneTimeProjects,
  onNavigateView,
  onCloseDrawer,
}) => {
  const isAr = uiLang === 'ar';
  const [teacherMode, setTeacherMode] = useState(false);
  const [contextBadge, setContextBadge] = useState<{ ar: string; en: string } | null>(null);

  const normalizedSlug = (tenantSlug || '').trim().toLowerCase();
  const isAgencyProvider = Boolean(
    normalizedSlug && !['eemp', 'platform', '_platform', 'default'].includes(normalizedSlug)
  );
  const fallbackAgencyAr = isAgencyProvider
    ? (tenantName || (normalizedSlug === 'auslob' ? 'أسلوب ميديا' : tenantSlug || 'الوكالة'))
    : 'EEMP';
  const fallbackAgencyEn = isAgencyProvider
    ? (tenantName || (normalizedSlug === 'auslob' ? 'Asulob Media' : tenantSlug || 'Agency'))
    : 'EEMP';
  const [agencyIdentity, setAgencyIdentity] = useState<{ ar: string; en: string }>({
    ar: fallbackAgencyAr,
    en: fallbackAgencyEn,
  });

  const buildWelcomeMessage = (langIsAr: boolean, brand: { ar: string; en: string }): ConciergeUiMessage => ({
    id: 'welcome_msg',
    role: 'assistant',
    timestampMs: Date.now(),
    primarySubagent: 'concierge_guide',
    consultingSubagents: isAgencyProvider ? ['sales_advisor', 'creative_media'] : ['sales_advisor', 'domain_architect'],
    text: isAgencyProvider
      ? langIsAr
        ? `مرحباً بك في المساعد الذكي لـ **${brand.ar}**. يسعدني مساعدتك صوتياً أو كتابياً في استعراض خدماتنا التسويقية والإبداعية، طلب عرض سعر مخصص لنشاطك، تحليل ملفات أو صور مشروعك، والدخول إلى بوابة العملاء لمتابعة التصاميم والحملات والفواتير. كيف يمكنني خدمتك اليوم؟`
        : `Welcome to **${brand.en}** AI Customer Care. I can guide you by text or voice through our marketing, branding, and creative production services, inspect uploaded PDFs or images, prepare a tailored price offer, and help you access your Client Portal. How can I help you today?`
      : langIsAr
        ? `مرحباً بك في خدمة العملاء الذكية لـ **End-to-End Marketing Platform (EEMP)**. أنا هنا مع فريق من 5 وكلاء متخصصين لإرشادك صوتياً أو كتابياً، وتحليل ملفات PDF والصور ولقطات الكاميرا المباشرة، ومساعدتك في اختيار باقات SaaS أو مشاريع المرة الواحدة، وبناء شجرة النطاقات، وإدارة المحاسبة. كيف يمكنني خدمتك الآن؟`
        : `Welcome to **End-to-End Marketing Platform (EEMP)** AI Customer Care. Together with 5 specialist subagents, I can guide you by text or voice, inspect uploaded PDFs, images, or live camera captures, compare SaaS vs. One-Time client packages, architect your subdomains, and walk you through billing and double-entry accounting. How can I help you today?`,
    reasoningSummary: isAgencyProvider
      ? langIsAr
        ? `تم تفعيل المساعد الذكي والمعلم التفاعلي المرتبط بهوية وكالة ${brand.ar} لتقديم إرشاد فوري مخصص.`
        : `Initialized ${brand.en} agency AI concierge bound strictly to this agency workspace.`
      : langIsAr
        ? 'تم تفعيل المعلم الذكي والمرشد الترحيبي مع ربط سياق المنصة والنطاق الجذري لتقديم مساعدة فورية.'
        : 'Initialized Teacher AI & Visitor Guider with live platform and dual-model commerce context.',
    suggestedActions: isAgencyProvider
      ? [
          {
            labelEn: `Explore ${brand.en} Services & Offers`,
            labelAr: `استعراض خدمات وعروض ${brand.ar}`,
            targetView: 'commerce',
          },
          {
            labelEn: 'Open Client Portal',
            labelAr: 'فتح بوابة العملاء',
            targetView: 'portal',
          },
        ]
      : [
          {
            labelEn: 'Self-Register (SaaS / One-Time)',
            labelAr: 'التسجيل الذاتي (SaaS / مرة واحدة)',
            targetView: 'commerce',
          },
          {
            labelEn: 'Explore Domain Tree',
            labelAr: 'استعراض شجرة النطاقات',
            targetView: 'domains',
          },
          {
            labelEn: 'Open Accounting Ledger',
            labelAr: 'فتح النظام المحاسبي',
            targetView: 'accounting',
          },
        ],
    followUpChips: DEFAULT_FOLLOWUP_CHIPS,
  });

  const [messages, setMessages] = useState<ConciergeUiMessage[]>(() => [
    buildWelcomeMessage(isAr, { ar: fallbackAgencyAr, en: fallbackAgencyEn }),
  ]);

  const [inputText, setInputText] = useState('');
  const [selectedSubagent, setSelectedSubagent] = useState<'auto' | ConciergeSubagentId>('auto');
  const [reasoningMode, setReasoningMode] = useState<'balanced' | 'deep'>('balanced');
  const [attachments, setAttachments] = useState<ConciergeAttachment[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [expandedReasoningIds, setExpandedReasoningIds] = useState<Record<string, boolean>>({});
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Voice AI state (ar-YE Web Speech API + MediaRecorder fallback + Gemini TTS / Browser SpeechSynthesis fallback)
  const [voiceName, setVoiceName] = useState<'Kore' | 'Zephyr' | 'Puck' | 'Charon'>('Kore');
  const [selectedAccent, setSelectedAccent] = useState<ArabicAccentId>(() => readStoredAccent());
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isListeningSpeech, setIsListeningSpeech] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [pendingGate, setPendingGate] = useState<EempConfirmationGate | null>(null);

  // Live Camera Modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Guided Tour drawer tab
  const [showToursPanel, setShowToursPanel] = useState(mode === 'page');

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceTranscriptRef = useRef('');
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const backendTtsUnavailableRef = useRef(false);
  const speechSessionIdRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, selectedAccent);
    } catch {
      // Ignore storage access restrictions
    }
  }, [selectedAccent]);

  useEffect(() => {
    setMessages((prev) =>
      prev.some((m) => m.voiceAudioDataUrl)
        ? prev.map((m) => (m.voiceAudioDataUrl ? { ...m, voiceAudioDataUrl: undefined } : m))
        : prev
    );
  }, [selectedAccent, voiceName]);

  useEffect(() => {
    if (!isBrowserSpeechSupported()) return;
    const synth = window.speechSynthesis;
    synth.getVoices();
    const handleVoicesWarmup = () => {
      synth.getVoices();
    };
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', handleVoicesWarmup);
      return () => {
        synth.removeEventListener('voiceschanged', handleVoicesWarmup);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    return () => {
      speechSessionIdRef.current += 1;
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if (isBrowserSpeechSupported()) {
        window.speechSynthesis.cancel();
      }
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.abort();
        } catch {
          // ignore
        }
        speechRecognitionRef.current = null;
      }
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Start / stop live camera stream when modal toggles
  useEffect(() => {
    if (!cameraOpen) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setCameraError(null);

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            isAr
              ? 'الكاميرا غير مدعومة في هذا المتصفح.'
              : 'Camera access is not supported in this browser.'
          );
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: cameraFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? err.message
              : isAr
              ? 'تعذر فتح الكاميرا. يرجى منح الإذن للمتصفح.'
              : 'Unable to access camera. Please allow camera permissions.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [cameraOpen, cameraFacing, isAr]);

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    const maxW = 1280;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const nextAttachment: ConciergeAttachment = {
      id: `cam_${Date.now()}`,
      kind: 'camera',
      name: `camera-capture-${new Date().toLocaleTimeString().replace(/[:\s]/g, '-')}.jpg`,
      mimeType: 'image/jpeg',
      dataUrl,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
    };
    setAttachments((prev) => [...prev, nextAttachment].slice(0, 3));
    setCameraOpen(false);
  };

  const handleFileUpload = (files: FileList | null, kind: 'pdf' | 'image') => {
    if (!files || files.length === 0) return;
    setErrorBanner(null);

    Array.from(files)
      .slice(0, 3 - attachments.length)
      .forEach((file) => {
        if (file.size > 8.5 * 1024 * 1024) {
          setErrorBanner(
            isAr
              ? `الملف "${file.name}" أكبر من الحد المسموح (8 ميجابايت).`
              : `File "${file.name}" exceeds the 8MB attachment limit.`
          );
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;
          setAttachments((prev) =>
            [
              ...prev,
              {
                id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                kind,
                name: file.name,
                mimeType: file.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg'),
                dataUrl,
                sizeBytes: file.size,
              },
            ].slice(0, 3)
          );
        };
        reader.readAsDataURL(file);
      });
  };

  const stopAudioPlayback = () => {
    speechSessionIdRef.current += 1;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (isBrowserSpeechSupported()) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakWithBrowserTts = async (
    msgId: string,
    rawText: string,
    options?: { fromAutoSpeak?: boolean }
  ): Promise<boolean> => {
    if (!isBrowserSpeechSupported()) {
      setVoiceUnavailable(true);
      return false;
    }

    const segments = splitSpeechSegments(rawText, isAr ? 'ar' : 'en');
    if (segments.length === 0) {
      return false;
    }

    const sessionId = ++speechSessionIdRef.current;
    const synth = window.speechSynthesis;
    let voices = synth.getVoices();
    if (voices.length === 0) {
      voices = await loadBrowserVoices(600);
    }

    if (speechSessionIdRef.current !== sessionId) {
      return false;
    }

    synth.cancel();
    setSpeakingMsgId(msgId);
    setVoiceNotice(null);

    const speakChunk = (idx: number) => {
      if (speechSessionIdRef.current !== sessionId) return;
      if (idx >= segments.length) {
        setSpeakingMsgId(null);
        return;
      }

      const seg = segments[idx];
      const utterance = new SpeechSynthesisUtterance(seg.text);
      const voice = pickBrowserVoice(voices, seg.lang);
      const accentProfile = ARABIC_ACCENT_PROFILES[selectedAccent];
      if (seg.lang === 'ar') {
        utterance.lang = voice?.lang || accentProfile.locale;
        utterance.rate = accentProfile.rate;
        utterance.pitch = accentProfile.pitch;
      } else {
        utterance.lang = voice?.lang || 'en-US';
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
      }
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onend = () => {
        if (speechSessionIdRef.current !== sessionId) return;
        if (idx + 1 < segments.length) {
          speakChunk(idx + 1);
        } else {
          setSpeakingMsgId(null);
        }
      };

      utterance.onerror = (ev) => {
        if (speechSessionIdRef.current !== sessionId) return;
        setSpeakingMsgId(null);
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          return;
        }
        if (ev.error === 'not-allowed') {
          if (!options?.fromAutoSpeak) {
            setVoiceNotice(
              isAr
                ? 'منع المتصفح التشغيل التلقائي للصوت. اضغط على زر «استماع» مجدداً للتشغيل.'
                : 'Browser blocked autoplay. Click "Listen" again to start voice playback.'
            );
          }
          return;
        }
        if (!options?.fromAutoSpeak) {
          setVoiceNotice(
            isAr
              ? 'تعذر تشغيل الصوت عبر المتصفح حالياً. يمكنك متابعة المحادثة نصياً.'
              : 'Browser voice playback could not start right now. You can continue reading in text.'
          );
        }
      };

      try {
        synth.speak(utterance);
      } catch {
        if (speechSessionIdRef.current === sessionId) {
          setSpeakingMsgId(null);
        }
      }
    };

    speakChunk(0);
    return true;
  };

  const handleSpeakMessage = async (
    msg: ConciergeMessage,
    speechOverride?: string,
    options?: { fromAutoSpeak?: boolean }
  ) => {
    if (speakingMsgId === msg.id) {
      stopAudioPlayback();
      return;
    }
    stopAudioPlayback();
    setVoiceNotice(null);

    const playUrl = (url: string) => {
      const audio = new Audio(url);
      activeAudioRef.current = audio;
      setSpeakingMsgId(msg.id);
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      void audio.play().catch(() => setSpeakingMsgId(null));
    };

    if (msg.voiceAudioDataUrl) {
      playUrl(msg.voiceAudioDataUrl);
      return;
    }

    const textToSpeak = (speechOverride || msg.text).trim();
    if (!textToSpeak) return;

    if (!backendTtsUnavailableRef.current) {
      const accentProfile = ARABIC_ACCENT_PROFILES[selectedAccent];
      setLoadingTtsId(msg.id);
      try {
        const res = await fetch('/api/ai/concierge-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: textToSpeak.slice(0, 950),
            voice: voiceName,
            accent: selectedAccent,
            ...(accentProfile.isYemeni ? { locale: 'ar-YE' } : {}),
          }),
        });
        if (res.status === 404 || res.status === 501 || res.status === 503) {
          backendTtsUnavailableRef.current = true;
        }
        const data = (await res.json().catch(() => ({}))) as { audioDataUrl?: string };
        if (res.ok && data?.audioDataUrl) {
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, voiceAudioDataUrl: data.audioDataUrl } : m))
          );
          playUrl(data.audioDataUrl);
          return;
        }
      } catch {
        // Fall through cleanly to browser SpeechSynthesis
      } finally {
        setLoadingTtsId(null);
      }
    }

    const started = await speakWithBrowserTts(msg.id, textToSpeak, options);
    if (!started) {
      setVoiceUnavailable(true);
    }
  };

  const handleVoiceTranscript = (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    const roleLabel = isAr ? (isVisitor ? 'زائر' : 'عضو وكالة') : isVisitor ? 'Visitor' : 'Agency Member';
    const writeGate = detectEempClientWriteGate(clean, tenantName || tenantSlug || 'EEMP', roleLabel, 'voice');
    if (writeGate) {
      setInputText(clean);
      setPendingGate(writeGate);
      setVoiceNotice(
        isAr
          ? 'تم إيقاف التنفيذ الصوتي التلقائي وفتح بوابة تأكيد الأوامر الصوتية والقيود.'
          : 'Auto-send paused for safety. Please review the Voice Confirmation Gate before proceeding.'
      );
      return;
    }
    if (autoSendVoice) {
      void handleSend(clean);
    } else {
      setInputText((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      setVoiceNotice(
        isAr
          ? 'تم تفريغ الصوت في مربع الكتابة — راجعه ثم اضغط إرسال.'
          : 'Voice transcribed into the composer — review and press Send.'
      );
    }
  };

  const handleToggleMicRecord = async () => {
    setErrorBanner(null);
    setVoiceNotice(null);

    if (isListeningSpeech && speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListeningSpeech(false);
      return;
    }

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    // Prefer live ar-YE / en-US Web Speech API dictation directly into the composer
    const SpeechRecCtor = getSpeechRecognitionCtor();
    if (SpeechRecCtor) {
      try {
        const recognition = new SpeechRecCtor();
        recognition.lang = isAr ? 'ar-YE' : 'en-US';
        recognition.continuous = false;
        recognition.interimResults = true;
        voiceTranscriptRef.current = '';
        setInterimTranscript('');

        recognition.onstart = () => {
          setIsListeningSpeech(true);
        };

        recognition.onresult = (event: SpeechRecognitionEventLike) => {
          let finalPart = '';
          let interimPart = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            const chunk = res?.[0]?.transcript || '';
            if (res?.isFinal) {
              finalPart += chunk;
            } else {
              interimPart += chunk;
            }
          }
          if (finalPart) {
            voiceTranscriptRef.current = `${voiceTranscriptRef.current} ${finalPart}`.trim();
          }
          setInterimTranscript(interimPart || voiceTranscriptRef.current);
        };

        recognition.onerror = (ev: SpeechRecognitionErrorEventLike) => {
          setIsListeningSpeech(false);
          setInterimTranscript('');
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            setVoiceNotice(
              isAr
                ? 'تم رفض إذن الميكروفون. يمكنك السماح للمتصفح بالصوت أو متابعة المحادثة كتابياً.'
                : 'Microphone permission was denied. Allow mic access in your browser or continue by typing.'
            );
          } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
            setVoiceNotice(
              isAr
                ? 'تعذر الالتقاط الصوتي المباشر حالياً — يمكنك المحاولة مجدداً أو الكتابة نصياً.'
                : 'Live speech recognition encountered an error — please retry or type your message.'
            );
          }
        };

        recognition.onend = () => {
          setIsListeningSpeech(false);
          const captured = voiceTranscriptRef.current.trim();
          voiceTranscriptRef.current = '';
          setInterimTranscript('');
          if (captured) {
            handleVoiceTranscript(captured);
          }
        };

        speechRecognitionRef.current = recognition;
        recognition.start();
        return;
      } catch {
        setIsListeningSpeech(false);
      }
    }

    // Fallback to MediaRecorder + /api/ai/concierge-transcribe (still routed through voice confirmation gate)
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setVoiceNotice(
          isAr
            ? 'الإدخال الصوتي غير مدعوم في هذا المتصفح — يمكنك الكتابة مباشرة أو استخدام المرفقات.'
            : 'Voice input is not supported in this browser — you can type directly or attach files.'
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const base64DataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });
          const res = await fetch('/api/ai/concierge-transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioDataUrl: base64DataUrl, uiLang }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Transcription failed.');
          const transcript = (data.transcript || '').trim();
          if (transcript) {
            handleVoiceTranscript(transcript);
          }
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      setVoiceNotice(
        err instanceof Error
          ? err.message
          : isAr
          ? 'يرجى السماح بالوصول إلى الميكروفون للتحدث مع المساعد الذكي.'
          : 'Please allow microphone access to speak with the AI Concierge.'
      );
    }
  };

  const handleSend = async (
    overrideText?: string,
    accentOverride?: ArabicAccentId,
    options?: { bypassClientGate?: boolean }
  ) => {
    const query = (overrideText ?? inputText).trim();
    const pendingAttachments = [...attachments];
    if (!query && pendingAttachments.length === 0) return;
    if (isSending) return;

    if (!options?.bypassClientGate && query) {
      const roleLabel = isAr ? (isVisitor ? 'زائر' : 'عضو وكالة') : isVisitor ? 'Visitor' : 'Agency Member';
      const clientGate = detectEempClientWriteGate(query, tenantName || tenantSlug || 'EEMP', roleLabel, 'chat');
      if (clientGate) {
        setPendingGate(clientGate);
        return;
      }
    }

    const effectiveAccent = accentOverride ?? selectedAccent;
    if (accentOverride && accentOverride !== selectedAccent) {
      setSelectedAccent(accentOverride);
    }

    setErrorBanner(null);
    setInputText('');
    setAttachments([]);

    const userMsg: ConciergeUiMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      text:
        query ||
        (isAr
          ? 'يرجى تحليل الملفات والصور المرفقة وتقديم توصياتك.'
          : 'Please analyze the attached file(s) and recommend next steps.'),
      timestampMs: Date.now(),
      attachments: pendingAttachments.map((a) => ({
        kind: a.kind,
        name: a.name,
        mimeType: a.mimeType,
        previewUrl: a.kind !== 'pdf' ? a.dataUrl : undefined,
      })),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setIsSending(true);

    try {
      const accentProfile = ARABIC_ACCENT_PROFILES[effectiveAccent];
      const res = await fetch('/api/ai/concierge-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}) },
        body: JSON.stringify({
          message: query,
          uiLang,
          reasoningMode,
          preferredSubagent: teacherMode ? 'teacher_ai' : selectedSubagent,
          teacherMode,
          voiceAccent: effectiveAccent,
          ...(accentProfile.isYemeni
            ? {
                accentLocale: accentProfile.locale,
                slangHint: accentProfile.slangHint,
              }
            : {}),
          history: messages.slice(-12).map((m) => ({ role: m.role, text: m.text })),
          attachments: pendingAttachments.map((a) => ({
            kind: a.kind,
            name: a.name,
            dataUrl: a.dataUrl,
          })),
          context: {
            currentView,
            tenantName,
            tenantSlug,
            rootDomain,
            isVisitor,
            totalTenants,
            activeSubscriptions,
            activeOneTimeProjects,
            voiceAccent: effectiveAccent,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI concierge request failed.');
      }

      const incomingChips: ConciergeFollowUpChip[] = Array.isArray(data.followUpChips)
        ? data.followUpChips
            .filter(
              (c: unknown): c is ConciergeFollowUpChip =>
                Boolean(c) &&
                typeof c === 'object' &&
                (typeof (c as ConciergeFollowUpChip).labelEn === 'string' ||
                  typeof (c as ConciergeFollowUpChip).labelAr === 'string')
            )
            .slice(0, 3)
        : [];

      if (data.contextEnvelope) {
        setContextBadge({ ar: data.contextEnvelope.badgeAr, en: data.contextEnvelope.badgeEn });
      }
      if (data.confirmationGate?.required) {
        setPendingGate({
          required: true,
          intent: data.confirmationGate.intent || 'write_action',
          titleAr: data.confirmationGate.titleAr || 'بوابة تأكيد الأوامر الصوتية والقيود',
          titleEn: data.confirmationGate.titleEn || 'Voice & Action Confirmation Gate',
          summaryAr: data.confirmationGate.summaryAr || '',
          summaryEn: data.confirmationGate.summaryEn || '',
          targetView: (data.confirmationGate.targetView || 'home') as ConciergeActionTarget,
          safetyTier: data.confirmationGate.safetyTier || 'confirmation_required',
          fields: Array.isArray(data.confirmationGate.fields) ? data.confirmationGate.fields : [],
          originalText: query,
          source: 'server',
        });
      }
      const assistantMsg: ConciergeUiMessage = {
        id: `ast_${Date.now()}`,
        role: 'assistant',
        text: data.reply || '',
        timestampMs: Date.now(),
        primarySubagent: data.primarySubagent || 'concierge_guide',
        subagentLabelAr: data.subagentLabelAr,
        subagentLabelEn: data.subagentLabelEn,
        executionTrace: data.executionTrace,
        consultingSubagents: Array.isArray(data.consultingSubagents)
          ? data.consultingSubagents
          : [],
        reasoningSummary: data.reasoningSummary || '',
        confidenceNote: data.confidenceNote || '',
        suggestedActions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        followUpChips: incomingChips.length > 0 ? incomingChips : DEFAULT_FOLLOWUP_CHIPS.slice(0, 3),
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (autoSpeak && (data.speechFriendlyReply || data.reply)) {
        void handleSpeakMessage(assistantMsg, data.speechFriendlyReply || data.reply, {
          fromAutoSpeak: true,
        });
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to reach AI Concierge.');
    } finally {
      setIsSending(false);
    }
  };

  const isDrawer = mode === 'drawer';

  // Fetch authoritative server-verified Context Envelope & re-ground follow-up chips on route/agency switch
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      view: currentView || 'home',
      slug: tenantSlug || '',
      name: tenantName || '',
      lang: uiLang,
      accent: selectedAccent,
    });
    fetch(`/api/ai/context?${params.toString()}`, {
      cache: 'no-store',
      headers: { ...(authHeaders || {}) },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.contextEnvelope) return;
        const env = data.contextEnvelope;
        setContextBadge({ ar: env.badgeAr, en: env.badgeEn });
        const resolvedBrand = {
          ar: env.agencyNameAr || env.workspaceLabel || fallbackAgencyAr,
          en: env.agencyNameEn || env.workspaceLabel || fallbackAgencyEn,
        };
        setAgencyIdentity(resolvedBrand);
        setMessages((prev) => {
          if (!prev.length) return prev;
          if (prev.length === 1 && prev[0].id === 'welcome_msg') {
            const refreshed = buildWelcomeMessage(uiLang === 'ar', resolvedBrand);
            return [
              {
                ...refreshed,
                followUpChips:
                  Array.isArray(data.followUpChips) && data.followUpChips.length > 0
                    ? data.followUpChips.slice(0, 3)
                    : refreshed.followUpChips,
              },
            ];
          }
          if (Array.isArray(data.followUpChips) && data.followUpChips.length > 0) {
            const last = prev[prev.length - 1];
            if (last.role !== 'assistant') return prev;
            return [
              ...prev.slice(0, -1),
              { ...last, followUpChips: data.followUpChips.slice(0, 3) },
            ];
          }
          return prev;
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [currentView, tenantSlug, tenantName, uiLang, selectedAccent, authHeaders]);

  const fallbackViewLabel = resolveConciergeViewLabel(currentView);
  const liveBadgeText = contextBadge
    ? isAr
      ? contextBadge.ar
      : contextBadge.en
    : isAr
    ? `${isVisitor ? 'زائر' : 'عضو وكالة'} · ${agencyIdentity.ar} · ${fallbackViewLabel.ar}`
    : `${isVisitor ? 'Visitor' : 'Agency Member'} · ${agencyIdentity.en} · ${fallbackViewLabel.en}`;

  return (
    <div
      className={
        isDrawer
          ? 'flex flex-col h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
          : 'space-y-6'
      }
    >
      {/* Top Header */}
      {isDrawer ? (
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {isAgencyProvider
                ? isAr
                  ? `المساعد الذكي · ${agencyIdentity.ar}`
                  : `${agencyIdentity.en} AI Assistant`
                : isAr
                  ? 'المساعد الذكي والمعلم · EEMP'
                  : 'EEMP Unified AI & Teacher'}
            </h2>
            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span
                data-testid="eemp-ai-context-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-[10px] font-semibold text-teal-800 dark:text-teal-200 truncate max-w-[210px]"
                title={liveBadgeText}
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span className="truncate">{liveBadgeText}</span>
              </span>
              <button
                type="button"
                data-testid="eemp-ai-teacher-pill"
                onClick={() => {
                  const next = !teacherMode;
                  setTeacherMode(next);
                  if (next) {
                    void handleSend(
                      isAr
                        ? 'علّمني خطوة بخطوة إدارة مساحة الوكالة والحملات وفيديو 5 ميجا / 15 ثانية وبوابة العملاء.'
                        : 'Teach me step by step how to manage our agency workspace, campaigns, 5 MB / 15s media, and client portal.'
                    );
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                  teacherMode
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-100'
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                <span>{isAr ? 'المعلم الذكي' : 'Teacher AI'}</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(isAr || autoSpeak || Boolean(speakingMsgId) || selectedAccent !== 'msa') && (
              <select
                value={selectedAccent}
                onChange={(e) => setSelectedAccent(e.target.value as ArabicAccentId)}
                aria-label={isAr ? 'اختيار اللهجة العربية' : 'Select Arabic accent profile'}
                title={isAr ? 'اللهجة الصوتية العربية' : 'Arabic Voice Accent Profile'}
                className="max-w-[128px] truncate px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200"
              >
                {ARABIC_ACCENT_ORDER.map((id) => {
                  const profile = ARABIC_ACCENT_PROFILES[id];
                  return (
                    <option key={id} value={id}>
                      {isAr ? profile.shortAr : profile.shortEn}
                    </option>
                  );
                })}
              </select>
            )}
            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              title={isAr ? 'تشغيل الرد الصوتي التلقائي' : 'Toggle Auto-Speak Voice Replies'}
              className={`p-2 rounded-lg border text-xs transition-colors ${
                autoSpeak
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigateView('concierge');
                onCloseDrawer?.();
              }}
              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isAr ? 'وضع كامل' : 'Full Hub'}
            </button>
            {onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr
                ? 'خدمة العملاء التفاعلية · استدلال متعدد الوكلاء · صوت · PDF · صور · كاميرا'
                : 'Interactive Humanized Customer Care · Multi-Subagent Reasoning · Voice & Vision'}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 text-balance">
              {isAr
                ? 'مركز خدمة العملاء والمرشد الذكي لـ EEMP'
                : 'EEMP AI Customer Service & Visitor Guider Hub'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {isAr
                ? 'تحدث بالصوت أو النص، أو ارفع ملفات PDF والصور أو افتح الكاميرا لتحليل المنتجات والعروض والفواتير، مع توجيه ذكي بين 5 وكلاء متخصصين.'
                : 'Speak or type naturally, attach PDFs or images, or open your live camera to inspect products, briefs, and invoices—routed transparently across 5 specialist subagents.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setReasoningMode('balanced')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  reasoningMode === 'balanced'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isAr ? 'استدلال متوازن' : 'Balanced Reasoning'}
              </button>
              <button
                type="button"
                onClick={() => setReasoningMode('deep')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  reasoningMode === 'deep'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isAr ? 'استدلال عميق (Pro)' : 'Deep Reasoning (Pro)'}
              </button>
            </div>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as typeof voiceName)}
              aria-label={isAr ? 'اختيار الصوت' : 'Select AI voice'}
              className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {isAr ? v.labelAr : v.labelEn}
                </option>
              ))}
            </select>
            {(isAr || autoSpeak || Boolean(speakingMsgId) || selectedAccent !== 'msa' || !voiceUnavailable) && (
              <select
                value={selectedAccent}
                onChange={(e) => setSelectedAccent(e.target.value as ArabicAccentId)}
                aria-label={isAr ? 'اختيار اللهجة العربية' : 'Select Arabic accent profile'}
                title={isAr ? 'اللهجة الصوتية العربية' : 'Arabic Voice Accent Profile'}
                className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
              >
                {ARABIC_ACCENT_ORDER.map((id) => {
                  const profile = ARABIC_ACCENT_PROFILES[id];
                  return (
                    <option key={id} value={id}>
                      {isAr ? profile.labelAr : profile.labelEn}
                    </option>
                  );
                })}
              </select>
            )}
            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                autoSpeak
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{autoSpeak ? (isAr ? 'الرد الصوتي مفعّل' : 'Voice Mode On') : isAr ? 'الرد الصوتي' : 'Auto-Speak'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Split Layout (Page: 12-col grid; Drawer: stacked vertical flex) */}
      <div
        className={
          isDrawer
            ? 'flex-1 flex flex-col min-h-0'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
        }
      >
        {/* Left Sidebar in Page Mode: Subagent Directory + Visitor Guided Tours */}
        {!isDrawer && (
          <div className="lg:col-span-4 space-y-5">
            {/* Specialist Subagents Selector */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'الوكلاء المتخصصون (Subagents)' : 'Specialist Subagents'}
                </h2>
                <span className="text-[11px] font-mono-tabular text-slate-500">5 Active</span>
              </div>
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedSubagent('auto')}
                  className={`w-full text-start px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                    selectedSubagent === 'auto'
                      ? 'bg-slate-900 dark:bg-teal-700 text-white border-slate-900 dark:border-teal-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-2">
                    <Bot className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'المنسّق الذكي التلقائي (Auto-Route)' : 'Smart Orchestrator (Auto-Route)'}</span>
                  </div>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      selectedSubagent === 'auto' ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isAr
                      ? 'يحلل سؤالك والمرفقات ويستدعي الوكلاء الأنسب تلقائياً.'
                      : 'Automatically routes your text, voice, PDF, or camera query to the right experts.'}
                  </p>
                </button>
                {(Object.keys(SUBAGENT_META) as ConciergeSubagentId[]).map((id) => {
                  const meta = SUBAGENT_META[id];
                  const Icon = meta.icon;
                  const active = selectedSubagent === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedSubagent(id)}
                      className={`w-full text-start px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                        active
                          ? 'bg-slate-900 dark:bg-teal-700 text-white border-slate-900 dark:border-teal-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{isAr ? meta.nameAr : meta.nameEn}</span>
                      </div>
                      <p
                        className={`text-[11px] mt-0.5 ${
                          active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isAr ? meta.roleAr : meta.roleEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Visitor & User Guider Tours */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <button
                type="button"
                onClick={() => setShowToursPanel((v) => !v)}
                className="w-full flex items-center justify-between text-start"
              >
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'جولات إرشادية تفاعلية للزوار والمستخدمين' : 'Interactive Visitor & User Tours'}
                </h2>
                {showToursPanel ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showToursPanel && (
                <div className="space-y-3 pt-1">
                  {GUIDED_TOURS.map((tour) => (
                    <div
                      key={tour.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5"
                    >
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {isAr ? tour.titleAr : tour.titleEn}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {isAr ? tour.descAr : tour.descEn}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tour.steps.map((s) => (
                          <button
                            key={s.labelEn}
                            type="button"
                            onClick={() => onNavigateView(s.target)}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded hover:border-teal-600 transition-colors"
                          >
                            {isAr ? s.labelAr : s.labelEn}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSend(isAr ? tour.promptAr : tour.promptEn)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                      >
                        <span>{isAr ? 'ابدأ الشرح الذكي لهذه الجولة' : 'Start AI walkthrough'}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right Chat & Multimodal Stream Panel */}
        <div
          className={
            isDrawer
              ? 'flex-1 flex flex-col min-h-0'
              : 'lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[740px]'
          }
        >
          {/* Drawer quick subagent & tour strip */}
          {isDrawer && (
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setSelectedSubagent('auto')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  selectedSubagent === 'auto'
                    ? 'bg-slate-900 dark:bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isAr ? 'تلقائي' : 'Auto'}
              </button>
              {(Object.keys(SUBAGENT_META) as ConciergeSubagentId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedSubagent(id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    selectedSubagent === id
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? SUBAGENT_META[id].nameAr : SUBAGENT_META[id].nameEn}
                </button>
              ))}
            </div>
          )}

          {/* Messages Viewport */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const primaryMeta = msg.primarySubagent
                ? SUBAGENT_META[msg.primarySubagent]
                : SUBAGENT_META.concierge_guide;
              const showReasoning = Boolean(expandedReasoningIds[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[86%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-slate-900 dark:bg-teal-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    {/* Assistant Subagent Metadata Header (Zero-Pill Clean Typography) */}
                    {!isUser && (
                      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="font-semibold text-teal-700 dark:text-teal-300">
                            {isAr ? primaryMeta.nameAr : primaryMeta.nameEn}
                          </span>
                          {msg.consultingSubagents && msg.consultingSubagents.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {isAr ? 'بالتعاون مع: ' : 'with '}
                                {msg.consultingSubagents
                                  .map((sid) =>
                                    isAr ? SUBAGENT_META[sid]?.nameAr : SUBAGENT_META[sid]?.nameEn
                                  )
                                  .filter(Boolean)
                                  .join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSpeakMessage(msg)}
                          disabled={loadingTtsId === msg.id || voiceUnavailable}
                          title={
                            voiceUnavailable
                              ? isAr
                                ? 'تشغيل الصوت غير مدعوم في هذا المتصفح'
                                : 'Voice playback is not supported in this browser'
                              : undefined
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
                        >
                          {loadingTtsId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : voiceUnavailable ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : speakingMsgId === msg.id ? (
                            <Square className="w-3 h-3 fill-current" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {voiceUnavailable
                              ? isAr
                                ? 'الصوت غير متاح'
                                : 'Voice unavailable'
                              : speakingMsgId === msg.id
                              ? isAr
                                ? 'إيقاف'
                                : 'Stop'
                              : isAr
                              ? 'استماع'
                              : 'Listen'}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* User Attachments Preview */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2.5">
                        {msg.attachments.map((att, idx) =>
                          att.previewUrl ? (
                            <img
                              key={idx}
                              src={att.previewUrl}
                              alt={att.name}
                              referrerPolicy="no-referrer"
                              className="w-24 h-20 object-cover rounded-lg border border-white/20"
                            />
                          ) : (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 text-xs"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[160px]">{att.name}</span>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {/* Main Message Body */}
                    <div
                      dir="auto"
                      style={{ unicodeBidi: 'plaintext' }}
                      className="break-words"
                    >
                      {renderFormattedMessage(msg.text)}
                    </div>

                    {/* Transparent Reasoning Toggle */}
                    {!isUser && msg.reasoningSummary && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReasoningIds((prev) => ({
                              ...prev,
                              [msg.id]: !prev[msg.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          {showReasoning ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {showReasoning
                              ? isAr
                                ? 'إخفاء مسار الاستدلال'
                                : 'Hide reasoning trace'
                              : isAr
                              ? 'عرض مسار الاستدلال والوكلاء'
                              : 'View AI reasoning trace'}
                          </span>
                        </button>
                        {showReasoning && (
                          <div className="mt-1.5 space-y-1.5">
                            <p
                              dir="auto"
                              style={{ unicodeBidi: 'plaintext' }}
                              className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                            >
                              {msg.reasoningSummary}
                            </p>
                            {msg.executionTrace && (
                              <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-[10px] font-mono space-y-0.5 text-slate-600 dark:text-slate-300">
                                <div className="flex items-center gap-1 font-bold text-teal-700 dark:text-teal-300">
                                  <Cpu className="w-3 h-3" />
                                  <span>{isAr ? 'تتبع التنفيذ والنطاق' : 'Execution & Scope Trace'}</span>
                                </div>
                                <div>Intent: {msg.executionTrace.intent}</div>
                                <div>Subagent: {isAr ? msg.executionTrace.subagentLabelAr : msg.executionTrace.subagentLabelEn}</div>
                                <div>Target: {msg.executionTrace.targetRouteOrModal}</div>
                                <div>Safety: {msg.executionTrace.safetyTier}</div>
                                <div>Identity: {msg.executionTrace.identityScope}</div>
                                <div>Workspace: {msg.executionTrace.workspaceScope}</div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clickable In-App Guided Actions */}
                    {!isUser && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {msg.suggestedActions.map((act, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              onNavigateView(act.targetView);
                              if (isDrawer) onCloseDrawer?.();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-teal-600 transition-colors whitespace-nowrap"
                          >
                            <span>{isAr ? act.labelAr : act.labelEn}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dynamic Quick Follow-Up Chips under latest assistant reply */}
                  {!isUser &&
                    !isSending &&
                    msg.id === messages[messages.length - 1]?.id &&
                    msg.followUpChips &&
                    msg.followUpChips.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 max-w-[92%] sm:max-w-[86%]">
                        {msg.followUpChips.slice(0, 3).map((chip, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              void handleSend(
                                isAr ? chip.promptAr : chip.promptEn,
                                chip.accentSwitch
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50/80 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800/80 hover:bg-teal-100 dark:hover:bg-teal-900/60 hover:border-teal-400 transition-colors"
                          >
                            <Sparkles className="w-3 h-3 shrink-0 opacity-75" />
                            <span>{isAr ? chip.labelAr : chip.labelEn}</span>
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-300">
                  <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 animate-pulse shrink-0" />
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400 animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400 animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400 animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </span>
                  <span>
                    {isAr
                      ? 'يفكّر ويكتب الرد الآن...'
                      : 'Thinking and crafting your reply...'}
                  </span>
                </div>
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Interactive Voice & Action Confirmation Gate */}
          {pendingGate && (
            <div
              data-testid="eemp-voice-confirmation-gate"
              className="mx-4 mb-2.5 rounded-xl border-2 border-amber-400/80 dark:border-amber-500/70 bg-amber-50/95 dark:bg-amber-950/50 p-3.5 shadow-md space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-100">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">
                      {isAr ? 'بوابة تأكيد الأوامر الصوتية والقيود' : 'Voice & Action Confirmation Gate'}
                    </div>
                    <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                      {isAr ? pendingGate.titleAr : pendingGate.titleEn}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingGate(null)}
                  className="p-1 rounded-md text-amber-700 dark:text-amber-300 hover:bg-amber-200/50"
                  aria-label={isAr ? 'إغلاق بوابة التأكيد' : 'Close confirmation gate'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p
                dir="auto"
                style={{ unicodeBidi: 'plaintext' }}
                className="text-xs text-amber-950 dark:text-amber-100 leading-relaxed"
              >
                {isAr ? pendingGate.summaryAr : pendingGate.summaryEn}
              </p>
              {pendingGate.fields.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                  {pendingGate.fields.map((f, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-200/80 dark:border-amber-800/70 px-2.5 py-1.5"
                    >
                      <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                        {isAr ? f.labelAr : f.labelEn}
                      </div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                        {f.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const gate = pendingGate;
                    setPendingGate(null);
                    onNavigateView(gate.targetView);
                    if (isDrawer) onCloseDrawer?.();
                    if (gate.source !== 'server' && gate.originalText) {
                      void handleSend(gate.originalText, undefined, { bypassClientGate: true });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تأكيد وفتح الشاشة' : 'Confirm & Open Screen'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputText(pendingGate.originalText);
                    setPendingGate(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 text-xs font-semibold hover:bg-amber-100/60 transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تعديل' : 'Edit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingGate(null);
                    setVoiceNotice(
                      isAr
                        ? 'تم إلغاء الأمر — لم يتم تنفيذ أي تعديل.'
                        : 'Command cancelled — no changes were committed.'
                    );
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-amber-200/40 transition-colors"
                >
                  <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Voice Dictation Status / Interim Transcript Bar */}
          {(isListeningSpeech || interimTranscript) && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
                </span>
                <span dir="auto" style={{ unicodeBidi: 'plaintext' }} className="truncate font-medium">
                  {interimTranscript
                    ? interimTranscript
                    : isAr
                    ? 'جاري الاستماع (ar-YE)... تحدّث الآن بوضوح'
                    : 'Listening (ar-YE / EN)... speak clearly now'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleMicRecord()}
                className="text-[11px] font-bold underline shrink-0"
              >
                {isAr ? 'إيقاف' : 'Stop'}
              </button>
            </div>
          )}

          {/* Friendly Voice Playback Notice */}
          {voiceNotice && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss notice'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Error Notice */}
          {errorBanner && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Staged Multimodal Attachments Tray */}
          {attachments.length > 0 && (
            <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 bg-slate-50 dark:bg-slate-900/60">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {att.kind === 'pdf' ? (
                    <FileText className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  ) : (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded object-cover shrink-0"
                    />
                  )}
                  <span className="truncate max-w-[140px]">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((p) => p.id !== att.id))}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Multimodal Composer Footer */}
          <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-2.5 shrink-0">
            {/* Hidden file inputs for PDF & Images */}
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                handleFileUpload(e.target.files, 'pdf');
                e.target.value = '';
              }}
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                handleFileUpload(e.target.files, 'image');
                e.target.value = '';
              }}
            />

            {/* Multimodal Action Toolbar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{isAr ? 'صورة' : 'Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isAr ? 'كاميرا' : 'Camera'}</span>
                </button>
                <button
                  type="button"
                  data-testid="eemp-ai-mic-btn"
                  onClick={() => void handleToggleMicRecord()}
                  disabled={isTranscribing}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isListeningSpeech || isRecording
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {isTranscribing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isListeningSpeech || isRecording ? (
                    <MicOff className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isTranscribing
                      ? isAr
                        ? 'جاري التفريغ...'
                        : 'Transcribing...'
                      : isListeningSpeech || isRecording
                      ? isAr
                        ? 'إيقاف الاستماع'
                        : 'Stop Listening'
                      : isAr
                      ? 'تحدث (ar-YE)'
                      : 'Voice (ar-YE)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAutoSendVoice((v) => !v)}
                  title={
                    isAr
                      ? 'تبديل بين المراجعة قبل الإرسال أو الإرسال السريع للقراءة فقط (الكتابة تمر دائماً ببوابة التأكيد)'
                      : 'Toggle review-before-send vs hands-free read-only send (writes always trigger Confirmation Gate)'
                  }
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    autoSendVoice
                      ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {autoSendVoice
                    ? isAr
                      ? 'إرسال صوتي (قراءة فقط)'
                      : 'Hands-free (Read)'
                    : isAr
                    ? 'مراجعة قبل الإرسال'
                    : 'Review first'}
                </button>
              </div>
              <span className="text-[11px] text-slate-400 font-mono-tabular">
                {attachments.length}/3 {isAr ? 'مرفقات' : 'files'}
              </span>
            </div>

            {/* Textarea + Send */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                rows={2}
                dir="auto"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  isAr
                    ? 'اسأل عن الباقات، النطاقات، الفواتير، أو ارفع PDF / صورة / كاميرا لتحليلها...'
                    : 'Ask about SaaS vs. One-Time plans, subdomains, accounting, or attach a PDF, image, or camera shot...'
                }
                className="flex-1 resize-none px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
              <button
                type="submit"
                disabled={isSending || (!inputText.trim() && attachments.length === 0)}
                className="px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 h-[42px]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? 'إرسال' : 'Send'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'التقاط مباشر بالكاميرا للتحليل الذكي' : 'Live Camera Capture for AI Analysis'}
              </h3>
              <button
                type="button"
                onClick={() => setCameraOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              {cameraError ? (
                <div className="p-6 text-center space-y-2 bg-slate-50 dark:bg-slate-800 rounded-lg">
                  <p className="text-sm text-red-600 dark:text-red-400">{cameraError}</p>
                  <p className="text-xs text-slate-500">
                    {isAr
                      ? 'يمكنك أيضاً رفع صورة مباشرة من جهازك عبر زر "صورة".'
                      : 'You can also upload any photo directly using the Image button.'}
                  </p>
                </div>
              ) : (
                <div className="relative rounded-lg overflow-hidden bg-slate-950 aspect-video">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تبديل الكاميرا' : 'Flip Camera'}</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureCameraFrame}
                    disabled={Boolean(cameraError)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{isAr ? 'التقاط وإرفاق' : 'Capture & Attach'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
