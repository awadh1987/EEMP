export type MarketCode = 'ye' | 'sa' | 'ae' | 'global';
export type BillingCurrency = 'USD' | 'SAR' | 'AED' | 'YER';

export interface MarketProfile {
  code: MarketCode;
  currency: BillingCurrency;
  shortLabelEn: string;
  shortLabelAr: string;
  nameEn: string;
  nameAr: string;
  citiesEn: string;
  citiesAr: string;
  heroBadgeEn: string;
  heroBadgeAr: string;
  framingEn: string;
  framingAr: string;
  topChannelsEn: string[];
  topChannelsAr: string[];
  paymentNoteEn: string;
  paymentNoteAr: string;
}

export const MARKET_PROFILES: Record<MarketCode, MarketProfile> = {
  ye: {
    code: 'ye',
    currency: 'YER',
    shortLabelEn: 'Yemen (YER)',
    shortLabelAr: 'اليمن (YER)',
    nameEn: 'Yemen Market',
    nameAr: 'السوق اليمني',
    citiesEn: "Sana'a · Aden · Taiz · Mukalla",
    citiesAr: 'صنعاء · عدن · تعز · المكلا',
    heroBadgeEn: 'Yemen Growth Desk · WhatsApp-First & Local Billing (YER)',
    heroBadgeAr: 'مكتب النمو في اليمن · حملات واتساب وتسعير محلي (YER)',
    framingEn:
      'Built for Yemeni businesses, traders, industrial suppliers, and regional agencies with WhatsApp Click-to-Chat funnels, Ramadan/Eid calendars, and Kuraimi / local bank settlement.',
    framingAr:
      'مصمم للشركات والتجار والمصانع ووكالات التسويق في اليمن عبر حملات واتساب المباشرة ومواسم رمضان والأعياد والتحويل عبر الكريمي والبنوك المحلية.',
    topChannelsEn: ['WhatsApp Business CTWA', 'Meta (Facebook & Instagram)', 'TikTok Local Reels', 'Google Local Search'],
    topChannelsAr: ['إعلانات واتساب المباشرة', 'ميتا (فيسبوك وإنستغرام)', 'فيديوهات تيك توك المحلية', 'بحث جوجل والخرائط'],
    paymentNoteEn: 'Supports YER / USD quotations, Kuraimi & local transfer receipts.',
    paymentNoteAr: 'يدعم عروض الأسعار بالريال اليمني والدولار وحوالات الكريمي والبنوك المحلية.',
  },
  sa: {
    code: 'sa',
    currency: 'SAR',
    shortLabelEn: 'Saudi Arabia (SAR)',
    shortLabelAr: 'السعودية (SAR)',
    nameEn: 'Saudi Arabia Market',
    nameAr: 'السوق السعودي',
    citiesEn: 'Riyadh · Jeddah · Dammam · Khobar',
    citiesAr: 'الرياض · جدة · الدمام · الخبر',
    heroBadgeEn: 'KSA Growth Desk · SAR Pricing & High-Intent GCC Campaigns',
    heroBadgeAr: 'مكتب النمو في السعودية · تسعير بالريال (SAR) وحملات الخليج',
    framingEn:
      'Tailored for Saudi enterprises, B2B suppliers, retail brands, and marketing agencies with Snapchat, TikTok, Google Search, LinkedIn B2B, and VAT/IBAN corporate invoicing in SAR.',
    framingAr:
      'مخصص للشركات السعودية والعلامات التجارية ووكالات التسويق عبر سناب شات وتيك توك وبحث جوجل ولينكدإن مع فواتير رسمية بالريال السعودي (SAR).',
    topChannelsEn: ['Snapchat Ads KSA', 'TikTok & Instagram Reels', 'Google Search & Maps', 'LinkedIn B2B + WhatsApp'],
    topChannelsAr: ['إعلانات سناب شات السعودية', 'ريلز تيك توك وإنستغرام', 'بحث وخرائط جوجل', 'لينكدإن للأعمال + واتساب'],
    paymentNoteEn: 'SAR invoicing, corporate IBAN transfer, and card payment references.',
    paymentNoteAr: 'فوترة رسمية بالريال السعودي (SAR) وتحويل بنكي IBAN ومراجع بطاقات.',
  },
  ae: {
    code: 'ae',
    currency: 'AED',
    shortLabelEn: 'UAE (AED)',
    shortLabelAr: 'الإمارات (AED)',
    nameEn: 'United Arab Emirates Market',
    nameAr: 'سوق الإمارات',
    citiesEn: 'Dubai · Abu Dhabi · Sharjah',
    citiesAr: 'دبي · أبوظبي · الشارقة',
    heroBadgeEn: 'UAE Executive Desk · Bilingual EN/AR Brand & Performance (AED)',
    heroBadgeAr: 'مكتب الإمارات التنفيذي · هوية فاخرة وأداء تسويقي (AED)',
    framingEn:
      'Engineered for Dubai & Abu Dhabi luxury, real estate, hospitality, and B2B brands demanding executive bilingual creative, 2K visuals, paid search, and multi-currency AED billing.',
    framingAr:
      'مصمم لشركات دبي وأبوظبي في العقارات والضيافة والتجارة والخدمات بهويات بصرية فاخرة ثنائية اللغة وإعلانات أداء وفوترة بالدرهم الإماراتي (AED).',
    topChannelsEn: ['Instagram & YouTube Shorts', 'Google Search & Performance Max', 'LinkedIn Executive ABM', 'WhatsApp Concierge'],
    topChannelsAr: ['إنستغرام ويوتيوب شورتس', 'إعلانات جوجل والأداء الأقصى', 'لينكدإن للتنفيذيين', 'خدمة واتساب الفورية'],
    paymentNoteEn: 'AED corporate invoicing, IBAN wire, and instant card references.',
    paymentNoteAr: 'فوترة مؤسسية بالدرهم الإماراتي (AED) وتحويل بنكي ومرجع بطاقة فوري.',
  },
  global: {
    code: 'global',
    currency: 'USD',
    shortLabelEn: 'Global / MENA (USD)',
    shortLabelAr: 'عالمي / الشرق الأوسط (USD)',
    nameEn: 'Global & Cross-Border Market',
    nameAr: 'السوق العالمي والعابر للحدود',
    citiesEn: 'MENA · GCC · Europe · Remote',
    citiesAr: 'الشرق الأوسط · الخليج · أوروبا · عالمي',
    heroBadgeEn: 'Global & Cross-Border Desk · USD Billing & Multi-Market Scaling',
    heroBadgeAr: 'المكتب العالمي · تسعير بالدولار (USD) وتوسع متعدد الأسواق',
    framingEn:
      'Built for cross-border digital products, SaaS teams, and multi-country marketing agencies running bilingual campaigns, white-label client portals, and global USD retainers.',
    framingAr:
      'مخصص للمنصات الرقمية وشركات SaaS ووكالات التسويق العابرة للحدود لإدارة الحملات ثنائية اللغة وبوابات العملاء بالعلامة البيضاء بالدولار (USD).',
    topChannelsEn: ['Google Search & YouTube', 'Meta & TikTok Performance', 'LinkedIn B2B Demand Gen', 'SEO & Bilingual Landing Funnels'],
    topChannelsAr: ['بحث جوجل ويوتيوب', 'ميتا وتيك توك للأداء', 'لينكدإن لتوليد الفرص B2B', 'السيو وصفحات الهبوط ثنائية اللغة'],
    paymentNoteEn: 'USD multi-currency proposals, card references, and international transfers.',
    paymentNoteAr: 'عروض أسعار بالدولار (USD) ومتعددة العملات ومراجع بطاقات وتحويلات دولية.',
  },
};

export const MARKET_ORDER: MarketCode[] = ['ye', 'sa', 'ae', 'global'];

export function marketFromCurrency(curr?: BillingCurrency): MarketCode {
  if (curr === 'YER') return 'ye';
  if (curr === 'SAR') return 'sa';
  if (curr === 'AED') return 'ae';
  return 'global';
}

export function readMarketFromUrl(fallbackCurrency?: BillingCurrency): MarketCode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get('market') || '').trim().toLowerCase();
    if (raw === 'ye' || raw === 'sa' || raw === 'ae' || raw === 'global') {
      return raw;
    }
  }
  return marketFromCurrency(fallbackCurrency);
}

export function syncMarketToUrl(code: MarketCode): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('market', code);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore URL sync errors
  }
}

export interface InteractiveServiceItem {
  id: string;
  serviceCatalogId: string;
  badgeEn: string;
  badgeAr: string;
  pricingLabelEn: string;
  pricingLabelAr: string;
  indicativeRangeByMarket: Record<MarketCode, { en: string; ar: string }>;
  titleEn: string;
  titleAr: string;
  taglineEn: string;
  taglineAr: string;
  cadenceEn: string;
  cadenceAr: string;
  deliverablesEn: string[];
  deliverablesAr: string[];
  outcomeEn: string;
  outcomeAr: string;
}

export const INTERACTIVE_SERVICES: InteractiveServiceItem[] = [
  {
    id: 'social_media',
    serviceCatalogId: 'Social Media & Content',
    badgeEn: 'Monthly Retainer',
    badgeAr: 'إدارة شهرية',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $180–$450/mo (tailored by volume)', ar: 'استرشادي: 180$–450$/شهر (حسب حجم المحتوى)' },
      sa: { en: 'Indicative: 1,500–3,500 SAR/mo (tailored by scope)', ar: 'استرشادي: 1,500–3,500 ر.س/شهر (حسب النطاق)' },
      ae: { en: 'Indicative: 1,500–3,500 AED/mo (tailored by scope)', ar: 'استرشادي: 1,500–3,500 د.إ/شهر (حسب النطاق)' },
      global: { en: 'Indicative: $350–$900/mo (tailored by volume)', ar: 'استرشادي: 350$–900$/شهر (حسب حجم المحتوى)' },
    },
    titleEn: 'Social Media Management',
    titleAr: 'إدارة حسابات السوشيال ميديا',
    taglineEn: 'Consistent bilingual storytelling, 2K creative calendars, and community response across Instagram, X, Facebook, TikTok & LinkedIn.',
    taglineAr: 'محتوى ثنائي اللغة متواصل، تقويم شهري احترافي بدقة 2K، وإدارة تفاعل الجمهور عبر إنستغرام وإكس وفيسبوك وتيك توك ولينكدإن.',
    cadenceEn: '30-Day Rolling Calendar · Weekly Approval in Client Portal',
    cadenceAr: 'تقويم 30 يوماً متجدد · اعتماد أسبوعي من بوابة العميل',
    deliverablesEn: [
      '16–24 branded bilingual posts & carousel designs (2K ready)',
      '4–8 short-form Reels / TikTok edits with Arabic & English captions',
      'Content calendar + hashtag & posting-time matrix',
      'Monthly KPI report with reach, engagement & lead attribution',
    ],
    deliverablesAr: [
      '16 إلى 24 تصميماً ومنشوراً ثنائي اللغة بدقة 2K بهوية علامتك',
      '4 إلى 8 فيديوهات ريلز / تيك توك قصيرة مع نصوص عربية وإنجليزية',
      'تقويم نشر شهري كامل واستراتيجية توقيت ووسوم مستهدفة',
      'تقرير أداء شهري للوصول والتفاعل ومصادر العملاء المحتملين',
    ],
    outcomeEn: 'Predictable brand visibility and qualified inbound messages every week.',
    outcomeAr: 'حضور منتظم لعلامتك التجارية وتدفق مستمر للاستفسارات المؤهلة أسبوعياً.',
  },
  {
    id: 'brand_identity',
    serviceCatalogId: 'Brand Identity',
    badgeEn: '10–14 Days',
    badgeAr: '10–14 يوماً',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $200–$550 one-time (by deliverables)', ar: 'استرشادي: 200$–550$ لمرة واحدة (حسب المخرجات)' },
      sa: { en: 'Indicative: 1,800–4,500 SAR one-time (by deliverables)', ar: 'استرشادي: 1,800–4,500 ر.س لمرة واحدة (حسب المخرجات)' },
      ae: { en: 'Indicative: 1,800–4,500 AED one-time (by deliverables)', ar: 'استرشادي: 1,800–4,500 د.إ لمرة واحدة (حسب المخرجات)' },
      global: { en: 'Indicative: $400–$1,100 one-time (by deliverables)', ar: 'استرشادي: 400$–1,100$ لمرة واحدة (حسب المخرجات)' },
    },
    titleEn: 'Brand Identity & Packaging',
    titleAr: 'الهوية البصرية وتصميم التغليف',
    taglineEn: 'Complete corporate visual systems, bilingual logos, brand books, A4 letterheads, stationery, and retail packaging mockups.',
    taglineAr: 'أنظمة هوية بصرية متكاملة، شعارات ثنائية اللغة، دليل هوية رسمي، ورق رسمي A4، مطبوعات وتصاميم عبوات جاهزة للطباعة.',
    cadenceEn: 'Discovery → 2 Concept Directions → Final Print & Digital Kit',
    cadenceAr: 'تحليل السوق ← مقترحان إبداعيان ← تسليم حزمة الطباعة والرقمي',
    deliverablesEn: [
      'Primary & secondary vector logos (SVG, PNG, PDF) + Arabic/Latin typography',
      'Full Brand Guidelines book with color codes (HEX, RGB, CMYK)',
      'A4 Letterhead, business cards, invoice & proposal templates',
      'Packaging dielines / social profile kit ready for production',
    ],
    deliverablesAr: [
      'الشعار الأساسي والثانوي بصيغ متجهة (SVG, PNG, PDF) مع الخطوط العربية والإنجليزية',
      'دليل الهوية البصرية الشامل مع أكواد الألوان (HEX, RGB, CMYK)',
      'ورق رسمي A4 وبطاقات أعمال وقوالب فواتير وعروض أسعار',
      'تصاميم تغليف ومطبوعات وحزمة ملفات منصات التواصل',
    ],
    outcomeEn: 'Instant institutional trust across print, web, packaging, and sales decks.',
    outcomeAr: 'ثقة مؤسسية فورية لعلامتك في المطبوعات والويب والتغليف وعروض المبيعات.',
  },
  {
    id: 'video_reels',
    serviceCatalogId: 'Video & Reels Production',
    badgeEn: '5–7 Days / Batch',
    badgeAr: '5–7 أيام للدفعة',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $150–$450 per batch (by video count)', ar: 'استرشادي: 150$–450$ للدفعة (حسب عدد الفيديوهات)' },
      sa: { en: 'Indicative: 1,200–3,500 SAR per batch (by video count)', ar: 'استرشادي: 1,200–3,500 ر.س للدفعة (حسب عدد الفيديوهات)' },
      ae: { en: 'Indicative: 1,200–3,500 AED per batch (by video count)', ar: 'استرشادي: 1,200–3,500 د.إ للدفعة (حسب عدد الفيديوهات)' },
      global: { en: 'Indicative: $300–$850 per batch (by video count)', ar: 'استرشادي: 300$–850$ للدفعة (حسب عدد الفيديوهات)' },
    },
    titleEn: 'Commercial Video & Reels',
    titleAr: 'إنتاج الفيديو الإعلاني والريلز',
    taglineEn: 'High-retention promo videos, 9:16 vertical Reels/Shorts/TikToks, motion graphics, and studio-grade Arabic & English voiceovers.',
    taglineAr: 'فيديوهات إعلانية عالية الجذب، ريلز وشورتس وتيك توك عمودية، موشن جرافيك وتعليق صوتي احترافي بالعربية والإنجليزية.',
    cadenceEn: 'Script & Hook Approval → Storyboard → 720p/1080p Cut + Voiceover',
    cadenceAr: 'اعتماد السيناريو والخطاف ← القصة المصورة ← المونتاج والتعليق الصوتي',
    deliverablesEn: [
      'Hook-driven bilingual scripts (3-second stop-scroll openers)',
      '6–10 edited vertical Reels/TikToks + 16:9 hero promo cut',
      'Studio Arabic / English voiceover + kinetic bilingual subtitles',
      'Ad-ready aspect ratios (9:16, 1:1, 16:9) delivered in Client Portal',
    ],
    deliverablesAr: [
      'سيناريوهات إعلانية ثنائية اللغة بخطافات قوية لأول 3 ثوانٍ',
      '6 إلى 10 فيديوهات ريلز وتيك توك عمودية + فيديو تعريفي رئيسي',
      'تعليق صوتي احترافي بالعربية والإنجليزية مع ترجمة متحركة واضحة',
      'تسليم بجميع المقاسات الإعلانية (9:16 و 1:1 و 16:9) عبر بوابة العميل',
    ],
    outcomeEn: '2x–3x stronger thumb-stop rates and lower paid-ad CPA.',
    outcomeAr: 'معدل مشاهدة أعلى بمرتين إلى ثلاث وخفض تكلفة الاستحواذ في الإعلانات.',
  },
  {
    id: 'paid_ads',
    serviceCatalogId: 'Paid Ads (Meta/Google/TikTok)',
    badgeEn: 'Performance Growth',
    badgeAr: 'نمو وأداء إعلاني',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $150–$400/mo mgmt (+ ad spend)', ar: 'استرشادي: 150$–400$/شهر إدارة (+ ميزانية الإعلانات)' },
      sa: { en: 'Indicative: 1,500–3,500 SAR/mo mgmt (+ ad spend)', ar: 'استرشادي: 1,500–3,500 ر.س/شهر إدارة (+ ميزانية الإعلانات)' },
      ae: { en: 'Indicative: 1,500–3,500 AED/mo mgmt (+ ad spend)', ar: 'استرشادي: 1,500–3,500 د.إ/شهر إدارة (+ ميزانية الإعلانات)' },
      global: { en: 'Indicative: $350–$900/mo mgmt (+ ad spend)', ar: 'استرشادي: 350$–900$/شهر إدارة (+ ميزانية الإعلانات)' },
    },
    titleEn: 'Paid Ads (Meta · Google · Snap · TikTok)',
    titleAr: 'الحملات الإعلانية الممولة',
    taglineEn: 'Full-funnel media buying engineered for qualified WhatsApp leads, demo bookings, store orders, and measurable ROAS.',
    taglineAr: 'إدارة إعلانات ممولة احترافية عبر ميتا وجوجل وسناب شات وتيك توك لتوليد عملاء واتساب ومبيعات قابلة للقياس.',
    cadenceEn: 'Launch in 72 Hours · Bi-Weekly Optimization & Live ROAS Reporting',
    cadenceAr: 'إطلاق خلال 72 ساعة · تحسين نصف أسبوعي وتقارير عائد مباشرة',
    deliverablesEn: [
      'Pixel, Conversions API, Google Tag & WhatsApp attribution setup',
      'Multi-angle bilingual ad copy + A/B creative testing matrix',
      'Audience segmentation (cold prospecting, lookalikes & retargeting)',
      'Live CPL, CPA, and ROAS dashboard inside your Client Portal',
    ],
    deliverablesAr: [
      'إعداد البكسل وربط التحويلات وتتبع نقرات واتساب بدقة',
      'كتابة نصوص إعلانية متعددة الزوايا واختبار A/B للتصاميم',
      'تقسيم الجماهير (استهداف جديد، جمهور مشابه، وإعادة استهداف)',
      'لوحة متابعة فورية لتكلفة العميل والعائد داخل بوابة العميل',
    ],
    outcomeEn: 'Controlled acquisition costs and scalable weekly lead pipeline.',
    outcomeAr: 'تحكم كامل بتكلفة الاستحواذ وتدفق مبيعات أسبوعي قابل للتوسع.',
  },
  {
    id: 'web_landing',
    serviceCatalogId: 'Website & Landing Funnel',
    badgeEn: '7–14 Days',
    badgeAr: '7–14 يوماً',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $250–$650 one-time (by page count)', ar: 'استرشادي: 250$–650$ لمرة واحدة (حسب عدد الصفحات)' },
      sa: { en: 'Indicative: 2,000–5,000 SAR one-time (by page count)', ar: 'استرشادي: 2,000–5,000 ر.س لمرة واحدة (حسب عدد الصفحات)' },
      ae: { en: 'Indicative: 2,000–5,000 AED one-time (by page count)', ar: 'استرشادي: 2,000–5,000 د.إ لمرة واحدة (حسب عدد الصفحات)' },
      global: { en: 'Indicative: $450–$1,200 one-time (by page count)', ar: 'استرشادي: 450$–1,200$ لمرة واحدة (حسب عدد الصفحات)' },
    },
    titleEn: 'Web & Conversion Landing Pages',
    titleAr: 'المواقع وصفحات الهبوط البيعية',
    taglineEn: 'Fast, mobile-first bilingual websites and high-converting campaign landing pages with SEO schema, analytics, and instant lead capture.',
    taglineAr: 'مواقع ثنائية اللغة سريعة ومتوافقة مع الجوال وصفحات هبوط عالية التحويل مع تهيئة سيو وربط مباشر بنماذج الطلب وواتساب.',
    cadenceEn: 'Wireframe → Bilingual Copy & UI → Speed, SEO & Live Launch',
    cadenceAr: 'تخطيط الصفحات ← تصميم ثنائي اللغة ← فحص السرعة والسيو والإطلاق',
    deliverablesEn: [
      'Responsive Arabic (RTL) + English (LTR) pages with dark/light polish',
      'Conversion-engineered offer forms, WhatsApp CTAs & CRM hooks',
      'Technical SEO metadata, OpenGraph tags & fast Core Web Vitals',
      'Analytics & pixel tracking verified before launch',
    ],
    deliverablesAr: [
      'صفحات متجاوبة بالعربية (RTL) والإنجليزية (LTR) بتصميم تنفيذي',
      'نماذج طلب عروض سعر وروابط واتساب مباشرة مربوطة بالنظام',
      'تهيئة سيو تقنية شاملة وبيانات وصفية وسرعة تحميل عالية',
      'ربط وفحص أدوات التحليل والتتبع قبل الإطلاق الرسمي',
    ],
    outcomeEn: 'Higher visitor-to-inquiry conversion from both organic search and paid clicks.',
    outcomeAr: 'رفع نسبة تحويل الزوار إلى طلبات حقيقية من البحث والإعلانات الممولة.',
  },
  {
    id: 'whatsapp_crm',
    serviceCatalogId: 'WhatsApp & CRM Automation',
    badgeEn: '5–10 Days',
    badgeAr: '5–10 أيام',
    pricingLabelEn: 'Custom Quote',
    pricingLabelAr: 'حسب النطاق',
    indicativeRangeByMarket: {
      ye: { en: 'Indicative: $150–$350 setup (by workflow)', ar: 'استرشادي: 150$–350$ إعداد (حسب مسار الأتمتة)' },
      sa: { en: 'Indicative: 1,200–2,800 SAR setup (by workflow)', ar: 'استرشادي: 1,200–2,800 ر.س إعداد (حسب مسار الأتمتة)' },
      ae: { en: 'Indicative: 1,200–2,800 AED setup (by workflow)', ar: 'استرشادي: 1,200–2,800 د.إ إعداد (حسب مسار الأتمتة)' },
      global: { en: 'Indicative: $250–$650 setup (by workflow)', ar: 'استرشادي: 250$–650$ إعداد (حسب مسار الأتمتة)' },
    },
    titleEn: 'WhatsApp & CRM Growth Automation',
    titleAr: 'أتمتة واتساب وإدارة علاقات العملاء',
    taglineEn: 'Turn every ad click and website inquiry into structured CRM pipelines, automated qualification scripts, follow-ups, and instant PDF quotes.',
    taglineAr: 'حوّل كل نقرة إعلان واستفسار إلى مسار مبيعات منظم بردود تأهيل تلقائية ومتابعة ذكية وإصدار عروض أسعار PDF فورية.',
    cadenceEn: 'Funnel Mapping → Script & Bot Setup → Team Handover & SLA Tracking',
    cadenceAr: 'رسم المسار ← إعداد السيناريوهات والأتمتة ← التدريب وتتبع الاستجابة',
    deliverablesEn: [
      'Bilingual WhatsApp Business greeting, qualification & follow-up scripts',
      'Automated lead capture into CRM stages (New → Qualified → Proposal → Won)',
      'Instant itemized PDF/Excel quotation workflow + Client Portal updates',
      '7-day & 30-day win-back drip sequences for silent leads',
    ],
    deliverablesAr: [
      'سيناريوهات ترحيب وتأهيل ومتابعة ثنائية اللغة على واتساب للأعمال',
      'ترحيل تلقائي للعملاء المحتملين عبر مراحل المبيعات حتى الإغلاق',
      'مسار إصدار عروض أسعار PDF/Excel فورية مع متابعة بوابة العميل',
      'سلاسل إعادة تنشيط العملاء غير المستجيبين بعد 7 و 30 يوماً',
    ],
    outcomeEn: 'Zero lost WhatsApp inquiries and faster quote-to-close turnaround.',
    outcomeAr: 'إنهاء فقدان استفسارات واتساب وتسريع تحويل الطلبات إلى عقود فعلية.',
  },
];

export type BriefGoalId = 'lead_gen' | 'brand_launch' | 'ecommerce_sales' | 'regional_expansion';

export interface CampaignBriefPreset {
  id: BriefGoalId;
  labelEn: string;
  labelAr: string;
  summaryEn: string;
  summaryAr: string;
  recommendedServiceIds: string[];
  recommendedBudget: string;
  deliverablesEn: string[];
  deliverablesAr: string[];
}

export const CAMPAIGN_BRIEF_PRESETS: Record<BriefGoalId, CampaignBriefPreset> = {
  lead_gen: {
    id: 'lead_gen',
    labelEn: 'Generate Qualified Leads & WhatsApp Inquiries',
    labelAr: 'توليد عملاء محتملين واستفسارات واتساب',
    summaryEn: 'Best for B2B companies, clinics, real estate, contractors, and service providers.',
    summaryAr: 'مثالي لشركات الأعمال B2B والعيادات والعقارات والمقاولات ومزودي الخدمات.',
    recommendedServiceIds: ['Paid Ads (Meta/Google/TikTok)', 'WhatsApp & CRM Automation', 'Website & Landing Funnel'],
    recommendedBudget: '$2,500 - $5,000',
    deliverablesEn: [
      'Click-to-WhatsApp + Search ad campaigns',
      'Dedicated bilingual conversion landing page',
      'Automated WhatsApp qualification & PDF quote flow',
    ],
    deliverablesAr: [
      'حملات إعلانية موجهة لواتساب وبحث جوجل',
      'صفحة هبوط ثنائية اللغة عالية التحويل',
      'مسار تأهيل واتساب وإصدار عروض أسعار فورية',
    ],
  },
  brand_launch: {
    id: 'brand_launch',
    labelEn: 'Launch New Brand or Rebrand Presence',
    labelAr: 'إطلاق علامة تجارية جديدة أو إعادة بناء الهوية',
    summaryEn: 'Best for new companies, product launches, and corporate positioning.',
    summaryAr: 'مثالي للشركات الجديدة وإطلاق المنتجات والتموضع المؤسسي.',
    recommendedServiceIds: ['Brand Identity', 'Social Media & Content', 'Video & Reels Production'],
    recommendedBudget: '$2,500 - $5,000',
    deliverablesEn: [
      'Complete bilingual Brand Book, logos & corporate stationery',
      'Launch Reels & hero commercial promo video',
      '30-day launch social calendar across core networks',
    ],
    deliverablesAr: [
      'دليل هوية بصرية كامل وشعارات ومطبوعات رسمية',
      'فيديوهات إطلاق ريلز وفيديو تعريفي رئيسي',
      'تقويم إطلاق اجتماعي لمدة 30 يوماً',
    ],
  },
  ecommerce_sales: {
    id: 'ecommerce_sales',
    labelEn: 'Scale Online Store & Repeat Orders',
    labelAr: 'مضاعفة مبيعات المتاجر والطلبات المتكررة',
    summaryEn: 'Best for retail, wholesale commerce, consumer brands, and seasonal drops.',
    summaryAr: 'مثالي لمتاجر التجزئة والجملة والعلامات الاستهلاكية والمواسم.',
    recommendedServiceIds: ['Paid Ads (Meta/Google/TikTok)', 'Video & Reels Production', 'Social Media & Content'],
    recommendedBudget: '$5,000 - $12,000',
    deliverablesEn: [
      'Product-focused 9:16 Reels & UGC ad variations',
      'Full-funnel Meta/TikTok/Snap catalog & retargeting ads',
      'Weekly ROAS optimization + WhatsApp cart recovery',
    ],
    deliverablesAr: [
      'فيديوهات ريلز مركزة على المنتجات وتجارب العملاء',
      'حملات كتالوج وإعادة استهداف عبر ميتا وتيك توك وسناب',
      'تحسين أسبوعي للعائد مع استرداد السلات عبر واتساب',
    ],
  },
  regional_expansion: {
    id: 'regional_expansion',
    labelEn: 'Expand Across Yemen, KSA & UAE Markets',
    labelAr: 'التوسع الإقليمي عبر اليمن والسعودية والإمارات',
    summaryEn: 'Best for industrial groups, SaaS platforms, and multi-city distributors.',
    summaryAr: 'مثالي للمجموعات الصناعية ومنصات SaaS والموزعين متعددي المدن.',
    recommendedServiceIds: ['Full 360 Marketing Retainer', 'Paid Ads (Meta/Google/TikTok)', 'Website & Landing Funnel'],
    recommendedBudget: '$5,000 - $12,000',
    deliverablesEn: [
      'Localized country landing pages (YER / SAR / AED / USD)',
      'Multi-market bilingual ad sets & executive ABM campaigns',
      'Centralized Client Portal reporting & quarterly growth roadmap',
    ],
    deliverablesAr: [
      'صفحات هبوط مخصصة لكل دولة (اليمن / السعودية / الإمارات)',
      'حملات إعلانية إقليمية ثنائية اللغة واستهداف صناع القرار',
      'تقارير موحدة في بوابة العميل وخارطة نمو ربع سنوية',
    ],
  },
};
