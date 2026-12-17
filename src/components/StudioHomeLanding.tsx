import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clapperboard,
  CreditCard,
  Expand,
  Globe,
  Headphones,
  Image as ImageIcon,
  Languages,
  Layers,
  LayoutGrid,
  Lock,
  LogIn,
  Megaphone,
  Moon,
  Palette,
  Sparkles,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import heroStudioImg from '../assets/images/eemp_hero_studio_1797351284271.jpg';
import graphicDesignImg from '../assets/images/eemp_graphic_design_1797351284074.jpg';
import aiAdsImg from '../assets/images/eemp_ai_ads_showcase_1797351285925.jpg';
import videoCinemaImg from '../assets/images/eemp_video_cinema_1797351286039.jpg';
import saasArchitectureImg from '../assets/images/eemp_saas_architecture_1797351287190.jpg';
import brandEmblemImg from '../assets/images/eemp_brand_emblem_showcase_1797351287068.jpg';
import { CURRENCY_RATES } from '../data/landingDefaults';
import type { ProductionProfile } from '../types/marketing';
import type {
  ClientAccountTier,
  LandingPageCmsConfig,
  EempBrandSettings,
  PortalRegisteredUser,
  SalesTierPackage,
  StudioAdminSettings,
  TenantBrandIdentity,
} from '../types/enterpriseStudio';
import type { MediaMarketingPackage } from '../types/mediaPackage';
import type { GeneratedGraphicAsset, GraphicQuickSeed } from '../types/graphicStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import { EempBrandMark } from './EempBrandMark';
import { GoogleMapsContactsSection } from './GoogleMapsContactsSection';
import { HomePriceOfferSuite, type OfferPrefillPayload } from './HomePriceOfferSuite';
import {
  MotionModeToggle,
  SlideIn,
  SlideMotionProvider,
  Tilt3DCard,
  type SlideDirection,
} from './SlideMotion';
import type { OfficeLocationRecord } from '../types/dealsMaps';
import {
  CAMPAIGN_BRIEF_PRESETS,
  INTERACTIVE_SERVICES,
  MARKET_ORDER,
  MARKET_PROFILES,
  marketFromCurrency,
  readMarketFromUrl,
  syncMarketToUrl,
  type BriefGoalId,
  type InteractiveServiceItem,
  type MarketCode,
} from '../data/marketAndServices';

interface StudioHomeLandingProps {
  studioName: string;
  brandSettings: EempBrandSettings;
  clientUser: PortalRegisteredUser | null;
  isAuthenticated?: boolean;
  config: LandingPageCmsConfig;
  defaultCurrency: StudioAdminSettings['defaultCurrency'];
  productions: ProductionProfile[];
  brandsBySlug: Record<string, TenantBrandIdentity>;
  mediaPackagesBySlug: Record<string, MediaMarketingPackage>;
  savedGraphics: GeneratedGraphicAsset[];
  savedPlansCount: number;
  clientsCount: number;
  locations?: OfficeLocationRecord[];
  surfaceTheme?: string;
  auroraPalette?: string;
  onCycleSurfaceTheme?: () => void;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  onEnterWorkspace: (
    targetView:
      | 'overview'
      | 'studio'
      | 'graphics'
      | 'brand'
      | 'campaigns'
      | 'media'
      | 'portal'
      | 'clientAuth'
      | 'learning'
      | 'admin'
      | 'concierge'
      | 'domains'
      | 'commerce'
      | 'accounting'
      | 'commsInfra'
      | 'docsCycle'
      | 'tenantUsers'
      | 'proposalsHub'
      | 'locationsMap'
      | 'e2ePlatform'
      | 'directAgency'
      | 'idControlHub'
      | 'tenantHome'
  ) => void;
  onOpenTenantHome: (prod: ProductionProfile) => void;
  onOpenRegisterTenant?: () => void;
  onOpenSelfRegister?: (model: 'saas' | 'one_time') => void;
  onOpenAiConcierge?: () => void;
  onOpenGraphicWithSeed: (seed: GraphicQuickSeed) => void;
  onOpenProduction: (
    prod: ProductionProfile,
    targetView: 'studio' | 'graphics' | 'brand' | 'media'
  ) => void;
  onSubmitSalesInquiry?: (payload: {
    companyName: string;
    contactName: string;
    email: string;
    whatsapp: string;
    tenantSlug: string;
    tier: ClientAccountTier;
    billingCycle: 'monthly' | 'annual';
    monthlyValueUsd: number;
    notes: string;
  }) => void;
}

type ShowFilterKey = 'all' | 'graphics' | 'ads' | 'video' | 'brand';
type MediaSpotlightKey = 'graphics' | 'video' | 'brand' | 'ads' | 'academy';

interface MarketingShowItem {
  id: string;
  category: Exclude<ShowFilterKey, 'all'>;
  spanClass: string;
  image: string;
  aspectClass: string;
  formatMetaEn: string;
  formatMetaAr: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  outcomeEn: string;
  outcomeAr: string;
  targetView: 'graphics' | 'media' | 'brand' | 'campaigns' | 'portal';
  ctaEn: string;
  ctaAr: string;
  graphicSeed?: GraphicQuickSeed;
}

const MARKETING_SHOWS: MarketingShowItem[] = [
  {
    id: 'show-graphic-campaign',
    category: 'graphics',
    spanClass: 'lg:col-span-7',
    image: graphicDesignImg,
    aspectClass: 'aspect-[16/10]',
    formatMetaEn: 'Graphic Generator · 2K PNG · Print & Social',
    formatMetaAr: 'مولد الجرافيك · دقة 2K · طباعة وسوشيال',
    titleEn: 'Architectural Campaign Posters & Geometric Brand Systems',
    titleAr: 'بوسترات الحملات المعمارية وأنظمة الجرافيك الهندسية',
    descEn:
      'Generate studio-grade posters, packaging mockups, and bilingual social banners with live Arabic/English typography compositing and zero gibberish text.',
    descAr:
      'أنتج بوسترات احترافية وتصاميم سوشيال ثنائية اللغة بدقة تصل إلى 2K مع محرر نصوص مدمج وهوية كل وكالة بدون أي تشوهات نصية.',
    outcomeEn: 'Export 1080×1080, 1080×1920 & 1600×900 PNGs in seconds',
    outcomeAr: 'تصدير فوري بمقاسات 1080×1080 و 1080×1920 و 1600×900',
    targetView: 'graphics',
    ctaEn: 'Launch in Graphic Studio',
    ctaAr: 'تخصيص في مولد الجرافيك',
    graphicSeed: {
      title: 'Architectural Geometric Poster',
      brief: 'Editorial geometric campaign poster on travertine stone in deep gulf teal and warm alabaster tones.',
      prompt:
        'Overhead editorial studio photography of minimalist geometric campaign posters and tactile matte stationery on honed travertine stone, deep gulf teal and charcoal palette, crisp window shadows, balanced clean negative space, no text',
      formatId: 'print_poster',
      styleId: 'swiss_geometric',
      headlineEn: 'Precision Brand Systems Built to Scale',
      headlineAr: 'أنظمة هوية بصرية مصممة للتوسع المؤسسي',
      kickerEn: 'EEMP Graphic Studio',
      kickerAr: 'استوديو الجرافيك EEMP',
      ctaEn: 'Explore Portfolio',
      ctaAr: 'استعرض الأعمال',
    },
  },
  {
    id: 'show-ai-ads',
    category: 'ads',
    spanClass: 'lg:col-span-5',
    image: aiAdsImg,
    aspectClass: 'aspect-[4/3]',
    formatMetaEn: 'AI Paid Ads · Luxury Product · 7 Networks',
    formatMetaAr: 'إعلانات مدفوعة · تصوير منتجات · 7 شبكات',
    titleEn: 'High-Conversion Commercial Product Ads',
    titleAr: 'تصوير إعلاني فاخر للمنتجات عالية التحويل',
    descEn:
      'Pair sculptural commercial photography with A/B tested Meta, Snapchat, TikTok, and WhatsApp Click-to-Chat ad copy tailored to MENA buyers.',
    descAr:
      'ادمج التصوير التجاري الفاخر مع نصوص إعلانية مختبرة لمنصات ميتا وسناب شات وتيك توك وواتساب للأعمال.',
    outcomeEn: 'Ready-to-run creatives with regional CPL & CTR benchmarks',
    outcomeAr: 'إبداعات جاهزة للإطلاق مع مؤشرات تكلفة العميل الإقليمية',
    targetView: 'graphics',
    ctaEn: 'Generate Product Ad',
    ctaAr: 'توليد إعلان منتج',
    graphicSeed: {
      title: 'Luxury Product Podium Ad',
      brief: 'High-contrast commercial product podium shot with softbox rim light and deep emerald-slate backdrop.',
      prompt:
        'High-end commercial advertising product photography on sculpted travertine and dark brushed bronze geometric pedestal, crisp softbox studio rim lighting, deep emerald-slate backdrop, 8k quality, generous negative space, no text',
      formatId: 'social_square',
      styleId: 'luxury_product',
      headlineEn: 'Signature Craft, Delivered Daily',
      headlineAr: 'حرفية فاخرة تصل إلى عملائك يومياً',
      kickerEn: 'Featured Campaign',
      kickerAr: 'حملة مميزة',
      ctaEn: 'Shop Collection',
      ctaAr: 'تسوق المجموعة',
    },
  },
  {
    id: 'show-video-cinema',
    category: 'video',
    spanClass: 'lg:col-span-5',
    image: videoCinemaImg,
    aspectClass: 'aspect-[16/10]',
    formatMetaEn: 'AI Video Reels · 720p · 9:16 & 16:9',
    formatMetaAr: 'فيديو إعلاني · 720p · طولي وعرضي',
    titleEn: 'Cinematic Short Commercials & Bilingual Voiceovers',
    titleAr: 'فيديوهات إعلانية سينمائية وتعليق صوتي ثنائي اللغة',
    descEn:
      'Produce 6–10s commercial video clips alongside studio-grade Arabic & English WAV voiceovers and 2-host audio explainers.',
    descAr:
      'أنتج مقاطع فيديو تجارية قصيرة مع تعليق صوتي استوديوي بالعربية والإنجليزية وحوارات بودكاست بمتحدثين.',
    outcomeEn: 'Bundled into 1-click ZIP media kits for instant social publishing',
    outcomeAr: 'مجمّعة في حزم ZIP جاهزة للنشر الفوري على الشبكات الاجتماعية',
    targetView: 'media',
    ctaEn: 'Open Video & Media Studio',
    ctaAr: 'فتح استوديو الفيديو والميديا',
  },
  {
    id: 'show-brand-emblem',
    category: 'brand',
    spanClass: 'lg:col-span-3',
    image: brandEmblemImg,
    aspectClass: 'aspect-square',
    formatMetaEn: 'Brand Identity · SVG & A4 Docs',
    formatMetaAr: 'الهوية البصرية · SVG ووثائق A4',
    titleEn: 'Tactile Brand Books & Corporate Stationery',
    titleAr: 'أدلة الهوية والورق الرسمي والفواتير',
    descEn:
      'Vector SVG logos, editable palettes, A4 bilingual letterheads, SOW proposals, and exportable CSS/JSON tokens per agency.',
    descAr:
      'شعارات SVG متجهة وورق رسمي A4 وعروض تجارية ورموز ألوان قابلة للتصدير لكل وكالة.',
    outcomeEn: 'Complete brand kit downloadable as HTML + ZIP',
    outcomeAr: 'حزمة هوية كاملة قابلة للطباعة والتصدير',
    targetView: 'brand',
    ctaEn: 'Build Brand Kit',
    ctaAr: 'بناء الهوية البصرية',
  },
  {
    id: 'show-saas-tenants',
    category: 'brand',
    spanClass: 'lg:col-span-4',
    image: saasArchitectureImg,
    aspectClass: 'aspect-[4/3]',
    formatMetaEn: 'Multi-Agency SaaS · Client Portal & Admin',
    formatMetaAr: 'منصة SaaS متعددة الوكالات',
    titleEn: 'Executive Governance & White-Label Client Portals',
    titleAr: 'حوكمة تنفيذية وبوابات عملاء بالعلامة البيضاء',
    descEn:
      'Onboard agencies and enterprise workspaces with isolated brand books, graphic libraries, billing retainers, and self-service client portals.',
    descAr:
      'أدِر عدة عملاء وشركات ضمن مساحات معزولة مع تسجيل ذاتي للعملاء وفواتير وموافقات فورية.',
    outcomeEn: 'Role-based permissions, audit trail & Admin Security Vault',
    outcomeAr: 'صلاحيات دقيقة وسجل تدقيق وخزنة أمان للإدارة',
    targetView: 'portal',
    ctaEn: 'Open Sales & Client Portal',
    ctaAr: 'فتح بوابة العملاء والمبيعات',
  },
];

export const StudioHomeLanding: React.FC<StudioHomeLandingProps> = ({
  brandSettings,
  clientUser,
  isAuthenticated = false,
  config,
  defaultCurrency,
  productions,
  brandsBySlug,
  mediaPackagesBySlug,
  savedGraphics,
  savedPlansCount,
  clientsCount,
  locations = [],
  surfaceTheme,
  auroraPalette,
  onCycleSurfaceTheme,
  uiLang,
  onChangeUiLang,
  onEnterWorkspace,
  onOpenTenantHome,
  onOpenRegisterTenant,
  onOpenSelfRegister,
  onOpenAiConcierge,
  onOpenGraphicWithSeed,
  onOpenProduction,
}) => {
  const isAr = uiLang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [market, setMarket] = useState<MarketCode>(() => readMarketFromUrl(defaultCurrency));
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>(
    () => MARKET_PROFILES[readMarketFromUrl(defaultCurrency)].currency
  );
  const [showFilter, setShowFilter] = useState<ShowFilterKey>('all');
  const [mediaTab, setMediaTab] = useState<MediaSpotlightKey>('graphics');
  const [lightboxShow, setLightboxShow] = useState<MarketingShowItem | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([
    'Brand Identity',
    'Paid Ads (Meta/Google/TikTok)',
  ]);
  const [inspectedService, setInspectedService] = useState<InteractiveServiceItem | null>(null);
  const [briefGoal, setBriefGoal] = useState<BriefGoalId>('lead_gen');
  const [briefBudget, setBriefBudget] = useState<string>('$2,500 - $5,000');
  const [offerPrefill, setOfferPrefill] = useState<OfferPrefillPayload | null>(null);

  const activeMarketProfile = MARKET_PROFILES[market];

  const handleSelectMarket = (nextMarket: MarketCode) => {
    setMarket(nextMarket);
    setCurrency(MARKET_PROFILES[nextMarket].currency);
    syncMarketToUrl(nextMarket);
  };

  const handleSelectCurrency = (nextCurr: 'USD' | 'SAR' | 'AED' | 'YER') => {
    setCurrency(nextCurr);
    const derived = marketFromCurrency(nextCurr);
    setMarket(derived);
    syncMarketToUrl(derived);
  };

  const toggleServiceInScope = (catalogId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(catalogId) ? prev.filter((id) => id !== catalogId) : [...prev, catalogId]
    );
  };

  const scrollToOfferAndPrefill = (payload: Omit<OfferPrefillPayload, 'version'>) => {
    setOfferPrefill({
      ...payload,
      currency: payload.currency || currency,
      countryCity: payload.countryCity || (isAr ? activeMarketProfile.citiesAr : activeMarketProfile.citiesEn),
      version: Date.now(),
    });
    const el = document.getElementById('request-offer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const filteredShows = useMemo(
    () =>
      showFilter === 'all'
        ? MARKETING_SHOWS
        : MARKETING_SHOWS.filter((item) => item.category === showFilter),
    [showFilter]
  );

  const formatPrice = (monthlyUsd: number): string => {
    if (!monthlyUsd || monthlyUsd <= 0) {
      return isAr ? 'مجاني ($0)' : 'Free ($0)';
    }
    const discount =
      billingCycle === 'annual' ? Math.max(0, Math.min(50, config.annualDiscountPercent || 20)) : 0;
    const effectiveUsd = Math.round(monthlyUsd * (1 - discount / 100));
    const fx = CURRENCY_RATES[currency] || CURRENCY_RATES.USD;
    const converted = Math.round(effectiveUsd * fx.rate);
    return `${fx.symbol}${converted.toLocaleString()}`;
  };

  const handleChooseTier = (_tier: SalesTierPackage) => {
    if (onOpenSelfRegister) {
      onOpenSelfRegister('saas');
      return;
    }
    const el = document.getElementById('request-offer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onEnterWorkspace('commerce');
    }
  };

  const mediaSpotlights: Record<
    MediaSpotlightKey,
    {
      titleEn: string;
      titleAr: string;
      descEn: string;
      descAr: string;
      deliverablesEn: string[];
      deliverablesAr: string[];
      targetView: 'graphics' | 'media' | 'brand' | 'campaigns' | 'learning';
      ctaEn: string;
      ctaAr: string;
      image: string;
    }
  > = {
    graphics: {
      titleEn: 'AI Graphic Generator & Bilingual Typography Compositor',
      titleAr: 'مولد الجرافيك بالذكاء الاصطناعي ومحرر النصوص الثنائي',
      descEn:
        'Design campaign posters, social ad squares, vertical reel covers, and 2K hero banners with AI Art Direction enhancement, image-to-image remixing, and live Arabic/English PNG compositing.',
      descAr:
        'صمّم بوسترات الحملات وإعلانات السوشيال وأغلفة الريلز بدقة تصل إلى 2K مع توجيه فني ذكي وتعديل بصري فوري وتصدير PNG مدمج بالنصوص والشعار.',
      deliverablesEn: [
        '8 print & social formats (1:1, 4:5, 9:16, 16:9, 3:4, 4:3, 21:9)',
        'AI Art Director prompt enhancer + bilingual overlay copy',
        'Iterative image-to-image AI visual remixing',
        'Crisp 1080px–1890px PNG export with agency brand mark',
      ],
      deliverablesAr: [
        '8 مقاسات احترافية للسوشيال والطباعة والبانرات العريضة',
        'توجيه فني بالذكاء الاصطناعي وتوليد نصوص إعلانية باللغتين',
        'تعديل وإعادة تصميم فوري للصور بالذكاء الاصطناعي',
        'تصدير PNG عالي الدقة مدمج بهوية وشعار الوكالة',
      ],
      targetView: 'graphics',
      ctaEn: 'Open Graphic Generator',
      ctaAr: 'فتح مولد الجرافيك',
      image: graphicDesignImg,
    },
    video: {
      titleEn: 'AI Commercial Video, Editorial Photography & Bilingual Voice',
      titleAr: 'الفيديو الإعلاني بالذكاء الاصطناعي والصور التحريرية والتعليق الصوتي',
      descEn:
        'Generate 720p vertical and widescreen promo commercials, Pro 1K editorial photography, and studio-grade English & Arabic WAV voiceovers bundled into 1-click campaign ZIP packages.',
      descAr:
        'أنتج فيديوهات إعلانية بدقة 720p طولية وعرضية، وصوراً تحريرية بدقة Pro 1K، وتعليقاً صوتياً احترافياً بالعربية والإنجليزية ضمن حزم ZIP جاهزة للنشر الفوري.',
      deliverablesEn: [
        '6s–10s 720p AI commercial reels (9:16 & 16:9)',
        'Standard & Pro 1K/2K campaign photography',
        'Single & 2-host English/Arabic WAV voiceovers',
        'Direct social publishing for X, Meta, WhatsApp, TikTok & LinkedIn',
      ],
      deliverablesAr: [
        'فيديوهات ترويجية 720p بمقاسات 9:16 و 16:9',
        'صور حملات إعلانية بجودة Standard و Pro 1K/2K',
        'تعليق صوتي عربي وإنجليزي وبودكاست بمتحدثين WAV',
        'نشر مباشر عبر إكس، ميتا، واتساب، تيك توك ولينكدإن',
      ],
      targetView: 'media',
      ctaEn: 'Launch Media Studio',
      ctaAr: 'فتح استوديو الميديا',
      image: videoCinemaImg,
    },
    brand: {
      titleEn: 'Per-Agency Brand Identity Systems & Print-Ready Corporate Docs',
      titleAr: 'أنظمة الهوية البصرية الكاملة والوثائق الرسمية لكل وكالة',
      descEn:
        'Architect complete brand guidelines, custom SVG logo lockups, editable color tokens, A4 bilingual letterheads, commercial proposals, branded invoices, email signatures, and vCards.',
      descAr:
        'صمّم دليل الهوية الكامل، والشعارات المتجهة SVG، ولوحة الألوان القابلة للتعديل، والورق الرسمي A4، والعروض التجارية، والفواتير، والتوقيع الإلكتروني لكل منصة.',
      deliverablesEn: [
        'Vector SVG logos (Light, Dark, Monochrome & Favicon)',
        'Interactive A4 Corporate Letterhead & Brand Bible HTML',
        'Commercial Proposal (SOW), Invoice & Pitch Deck Blueprint',
        'Exportable CSS & JSON design tokens + full ZIP kit',
      ],
      deliverablesAr: [
        'شعارات SVG متجهة (فاتح، داكن، أحادي وأيقونة)',
        'منشئ الورق الرسمي A4 ودليل الهوية القابل للطباعة',
        'عرض تجاري وفاتورة رسمية وهيكل عرض استثماري',
        'تصدير رموز CSS/JSON وحزمة الهوية الكاملة ZIP',
      ],
      targetView: 'brand',
      ctaEn: 'Open Brand & Docs Studio',
      ctaAr: 'فتح استوديو الهوية والوثائق',
      image: brandEmblemImg,
    },
    ads: {
      titleEn: 'Multi-Campaign Orchestration & 7-Network Paid Ads Matrix',
      titleAr: 'تنسيق الحملات المتعددة ومصفوفة الإعلانات لـ 7 شبكات',
      descEn:
        'Coordinate cross-production launches across Meta, WhatsApp Click-to-Chat, TikTok, Google Search, Snapchat, X, and LinkedIn with A/B variants, negative keywords, and on-demand AI creatives.',
      descAr:
        'نسّق إطلاق الحملات عبر جميع المنصات على ميتا وواتساب وتيك توك وجوجل وسناب شات وإكس ولينكدإن مع نسخ اختبار A/B وكلمات سلبية وإبداعات فورية.',
      deliverablesEn: [
        'Cross-production launch calendar & shared audience thesis',
        'A/B test headlines, hooks & regional CPL/CTR estimates',
        'On-demand AI image, 6s video & voiceover per ad set',
        '1-click Markdown playbook & formula-safe CSV export',
      ],
      deliverablesAr: [
        'جدول إطلاق مشترك واستراتيجية تقاطع الجمهور بين المنصات',
        'نصوص اختبار A/B وتقديرات تكلفة العميل الإقليمية',
        'توليد صورة وفيديو وصوت فوري لكل مجموعة إعلانية',
        'تصدير خطة Markdown وملفات CSV آمنة للمعلنين',
      ],
      targetView: 'campaigns',
      ctaEn: 'Open Multi-Campaigns & Ads',
      ctaAr: 'فتح استوديو الحملات والإعلانات',
      image: aiAdsImg,
    },
    academy: {
      titleEn: 'Public Learning Academies & Multimodal User Instructions',
      titleAr: 'أكاديميات التعليم العام والإرشادات متعددة الوسائط',
      descEn:
        'Turn every agency workspace into an interactive bilingual customer academy with illustrated step-by-step lessons, 6s video walkthroughs, spoken voice lessons, quizzes, and standalone HTML export.',
      descAr:
        'حوّل كل منصة إلى أكاديمية تعليمية عامة ثنائية اللغة بدروس مصوّرة، وفيديوهات توضيحية، ودروس صوتية، واختبارات تفاعلية، مع تصدير صفحة HTML مستقلة.',
      deliverablesEn: [
        'Bilingual onboarding lessons with AI visual & video guides',
        'Spoken English & Arabic audio lessons + 2-host explainer',
        'Interactive comprehension quizzes with scoring',
        'Standalone Public Academy HTML & User Manual exports',
      ],
      deliverablesAr: [
        'دروس تفاعلية باللغتين مع أدلة بصرية وفيديو',
        'دروس صوتية ناطقة وشرح حواري بمتحدثين',
        'اختبارات فهم تفاعلية مع تقييم فوري',
        'تصدير أكاديمية عامة وأدلة مستخدم بصيغة HTML',
      ],
      targetView: 'learning',
      ctaEn: 'Open Learning Studio',
      ctaAr: 'فتح استوديو التعليم العام',
      image: saasArchitectureImg,
    },
  };

  const activeSpotlight = mediaSpotlights[mediaTab];
  const recentGraphics = useMemo(
    () =>
      [...savedGraphics]
        .filter((g) => Boolean(g.imageDataUrl))
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 4),
    [savedGraphics]
  );

  const serviceCardDirs: SlideDirection[] = [
    'from-top-left',
    'from-top',
    'from-top-right',
    'from-bottom-left',
    'from-bottom',
    'from-bottom-right',
  ];
  const diffCardDirs: SlideDirection[] = [
    'from-top-left',
    'from-bottom-left',
    'from-bottom-right',
    'from-top-right',
  ];
  const showcaseDirs: SlideDirection[] = [
    'from-top-left',
    'from-top-right',
    'perspective-rise',
    'from-bottom-left',
    'flip-3d-y',
    'from-bottom-right',
  ];
  const tierDirs: SlideDirection[] = [
    'from-bottom-left',
    'perspective-rise',
    'zoom-in',
    'from-bottom-right',
  ];

  return (
    <SlideMotionProvider defaultRepeatOnScroll className="overflow-x-clip">
    <div
      data-eemp-landing="true"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* ====================================================================
          TOP EXECUTIVE HEADER — Adapted to Reference Dark/Light Amber Layout
      ==================================================================== */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0e0d0b]/95 backdrop-blur border-b border-slate-200 dark:border-[#242019]">
        {/* Clean Single-Row Executive Header (Never Wraps Awkwardly) */}
        <div className="max-w-[1360px] mx-auto px-4 sm:px-5 h-16 flex items-center justify-between gap-3">
          <a href="#top" className="shrink-0">
            <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" />
          </a>

          <nav className="hidden xl:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#service-explorer"
              className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'الخدمات والنطاق' : 'Services'}
            </a>
            <a
              href="#process-brief"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'آلية العمل' : 'Process'}
            </a>
            <a
              href="#request-offer"
              className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'طلب عرض سعر' : 'Price Offer'}
            </a>
            {config.showSalesTiers && (
              <a
                href="#sales-tiers"
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {isAr ? 'باقات الوكالات' : 'Agency Plans'}
              </a>
            )}
            <a
              href="#contacts-map"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'التواصل' : 'Contacts'}
            </a>
          </nav>

          {/* Compact Single-Row Utility Controls: Market (?market=), Currency, Lang, Theme, Portal & Enter */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              value={market}
              onChange={(e) => handleSelectMarket(e.target.value as MarketCode)}
              aria-label={isAr ? 'اختيار السوق' : 'Select market'}
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-200 max-w-[138px]"
            >
              {MARKET_ORDER.map((code) => (
                <option key={code} value={code}>
                  {isAr ? MARKET_PROFILES[code].shortLabelAr : MARKET_PROFILES[code].shortLabelEn}
                </option>
              ))}
            </select>

            <select
              value={currency}
              onChange={(e) => handleSelectCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
              aria-label={isAr ? 'العملة' : 'Currency'}
              className="hidden md:block px-2 py-1.5 text-xs font-mono-tabular font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-200"
            >
              <option value="USD">USD $</option>
              <option value="SAR">SAR</option>
              <option value="AED">AED</option>
              <option value="YER">YER</option>
            </select>

            <MotionModeToggle uiLang={uiLang} />

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] hover:border-amber-500/50 rounded-xl transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

            {onCycleSurfaceTheme && (
              <button
                type="button"
                onClick={onCycleSurfaceTheme}
                aria-label={isAr ? 'تبديل المظهر الداكن والفاتح' : 'Toggle dark and light theme'}
                className="hidden sm:inline-flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] shrink-0"
              >
                <span
                  className={`w-5 h-5 rounded-lg inline-flex items-center justify-center transition-colors ${
                    surfaceTheme === 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-400'
                  }`}
                >
                  <Sun className="w-3 h-3" />
                </span>
                <span
                  className={`w-5 h-5 rounded-lg inline-flex items-center justify-center transition-colors ${
                    surfaceTheme !== 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-500'
                  }`}
                >
                  <Moon className="w-3 h-3" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onEnterWorkspace('clientAuth')}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] hover:border-amber-500/50 rounded-xl transition-colors whitespace-nowrap"
            >
              <UserCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{clientUser ? clientUser.fullName : isAr ? 'بوابة العملاء' : 'Client Portal'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterWorkspace('e2ePlatform')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap shadow-xs"
            >
              {isAuthenticated ? (
                <LogIn className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isAr ? 'دخول EEMP' : 'Enter EEMP'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1360px] mx-auto px-6">
        {/* ==================================================================
            1. EXECUTIVE MARKET-AWARE DUAL-PATH HERO
        ================================================================== */}
        <section className="py-10 lg:py-14 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Hero Copy & Dual-Path Cards */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6 py-1">
              <SlideIn direction="from-top-left" immediate delayMs={40} className="space-y-4">
                <div className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? activeMarketProfile.heroBadgeAr : activeMarketProfile.heroBadgeEn}</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {isAr ? activeMarketProfile.citiesAr : activeMarketProfile.citiesEn}
                  </span>
                </div>

                <h1 className="text-[clamp(2.2rem,3.9vw,3.45rem)] font-extrabold tracking-tight leading-[1.12] text-slate-950 dark:text-[#f5f2eb] text-balance">
                  {isAr ? config.heroHeadlineAr : config.heroHeadlineEn}
                </h1>

                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                  {isAr ? activeMarketProfile.framingAr : activeMarketProfile.framingEn}
                </p>
              </SlideIn>

              {/* Unmistakable B2B SaaS-First Dual-Path Cards: Agencies (Primary) vs. Direct Business Campaigns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SlideIn direction="from-bottom-left" immediate delayMs={140} className="h-full">
                <div className="h-full p-4 rounded-2xl bg-white dark:bg-[#161411] border-2 border-amber-500/60 shadow-xs flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                      {isAr ? 'منصة SaaS لوكالات التسويق' : 'B2B SaaS for Marketing Agencies'}
                    </p>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {isAr ? 'أطلق منصة وكالتك المستقلة (<slug>)' : 'Launch Your Branded Agency OS'}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr
                        ? 'نطاقك الفرعي أو المخصص (بدون بادئة)، قاعدة PostgreSQL معزولة + BYO-DB، رصيد AI + PAYG وتجربة 30 يوماً.'
                        : 'Subdomain or direct custom domain (no prefix), isolated PostgreSQL DB + BYO-DB, metered AI credits + PAYG & 30-day free trial.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenRegisterTenant) {
                          onOpenRegisterTenant();
                        } else {
                          onEnterWorkspace('clientAuth');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors"
                    >
                      <span>{isAr ? 'ابدأ تجربة 30 يوماً مجاناً' : 'Start 30-Day Free Trial'}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href="#sales-tiers"
                      className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-600"
                    >
                      {isAr ? 'باقات الوكالات' : 'SaaS Pricing'}
                    </a>
                  </div>
                </div>
                </SlideIn>

                <SlideIn direction="from-bottom-right" immediate delayMs={210} className="h-full">
                <div className="h-full p-4 rounded-2xl bg-white dark:bg-[#161411] border border-teal-500/40 shadow-xs flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                      {isAr ? 'للشركات الباحثة عن حملات مباشرة' : 'For Businesses Wanting Campaigns'}
                    </p>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {isAr ? 'اطلب حملة تسويقية من وكالة EEMP' : 'Hire EEMP Direct Marketing Agency'}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr
                        ? 'ابنِ نطاق خدماتك واحصل على عرض سعر مخصص حسب النطاق مع بوابة عميل لمتابعة المخرجات.'
                        : 'Build your scope and request a tailored custom quote with a dedicated client portal for approvals.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href="#request-offer"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors"
                    >
                      <span>{isAr ? 'اطلب عرض سعر مباشر' : 'Request Campaign Offer'}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </a>
                    {productions.find((p) => p.slug === 'eemp') && (
                      <button
                        type="button"
                        onClick={() => {
                          const eempAgency = productions.find((p) => p.slug === 'eemp');
                          if (eempAgency) onOpenTenantHome(eempAgency);
                        }}
                        className="px-3 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                      >
                        {isAr ? 'صفحة وكالة EEMP' : 'EEMP Agency Site'}
                      </button>
                    )}
                  </div>
                </div>
                </SlideIn>
              </div>
            </div>

            {/* Hero Dominant Focal Visual Card (3D Perspective Reveal + Subtle Pointer Tilt) */}
            <SlideIn direction="from-top-right" immediate delayMs={120} className="lg:col-span-6 h-full">
              <Tilt3DCard maxTiltDeg={5} className="h-full">
              <div className="relative h-full min-h-[340px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2a251f] bg-[#131924]">
                <img
                  src={heroStudioImg}
                  alt={
                    isAr
                      ? 'منصة التسويق المتكاملة EEMP للتصميم والميديا وإدارة الوكالات'
                      : 'End-to-End Marketing Platform (EEMP) flagship creative and marketing suite'
                  }
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b09]/95 via-[#111520]/45 to-[#0c0b09]/25" />
                <div className="absolute inset-x-0 bottom-0 p-6 space-y-2.5 text-white">
                  <p dir="ltr" className="text-xs font-mono-tabular font-semibold text-amber-400">
                    {activeMarketProfile.code.toUpperCase()} · {currency} · AI CREDITS + PAYG · CLIENT PORTALS
                  </p>
                  <p className="text-base sm:text-lg font-bold leading-snug text-[#f5f2eb] max-w-lg">
                    {isAr
                      ? 'توجيه فوري حسب السوق، باني نطاق خدمات تفاعلي، وعروض أسعار PDF/Excel رسمية'
                      : 'Market-aware scope builder, 2K AI media production, and instant PDF/Excel quotations'}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(isAr ? activeMarketProfile.topChannelsAr : activeMarketProfile.topChannelsEn).map((ch) => (
                      <span
                        key={ch}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-white/10 backdrop-blur border border-white/15 text-stone-100"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              </Tilt3DCard>
            </SlideIn>
          </div>

          {/* EEMP Platform-Only B2B SaaS Differentiators Strip (Not Shown on Individual Agency Pages) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                tagEn: 'DOMAIN ROUTING',
                tagAr: 'توجيه النطاقات',
                titleEn: '<slug>.marketing-ye.online + Direct Custom Domains',
                titleAr: 'نطاق فرعي مسبق + نطاق مخصص مباشر',
                descEn: 'Launch instantly on your prefix subdomain or map agencybrand.com directly without any slug prefix.',
                descAr: 'انطلق فوراً عبر <slug>.marketing-ye.online أو اربط نطاق وكالتك المخصص مباشرة بدون بادئة.',
              },
              {
                tagEn: 'DATA SOVEREIGNTY',
                tagAr: 'سيادة البيانات',
                titleEn: 'Isolated PostgreSQL DBs + BYO-DB Migration',
                titleAr: 'قواعد PostgreSQL معزولة + ترحيل BYO-DB',
                descEn: 'Every agency runs on its own isolated database with 1-click SQL export and external server migration.',
                descAr: 'تحصل كل وكالة على قاعدة بيانات مستقلة مع تصدير SQL وترحيل موثق إلى خادمك الخارجي.',
              },
              {
                tagEn: 'TRANSPARENT BILLING',
                tagAr: 'فوترة شفافة',
                titleEn: '30-Day Trial + Metered AI Credits & PAYG',
                titleAr: 'تجربة 30 يوماً + رصيد AI مقاس و PAYG',
                descEn: 'Start on Free ($0) or Paid Monthly/Annual tiers (20% off) with weighted AI credits, spend caps & top-ups.',
                descAr: 'ابدأ مجاناً أو بباقات شهرية/سنوية (خصم 20%) مع رصيد AI مقاس وسقوف إنفاق وشحن فوري.',
              },
              {
                tagEn: 'WHITE-LABEL PORTALS',
                tagAr: 'بوابات العلامة البيضاء',
                titleEn: 'Isolated /client/portal & Executive Governance',
                titleAr: 'بوابة عملاء معزولة وحوكمة تنفيذية',
                descEn: 'Deliver quotes, approvals, invoices & per-request chat under your agency brand with full RBAC.',
                descAr: 'قدّم العروض والموافقات والفواتير والمحادثات بهوية وكالتك الكاملة مع صلاحيات فريق متعددة.',
              },
            ].map((item, idx) => (
              <SlideIn key={idx} direction={diffCardDirs[idx % diffCardDirs.length]} delayMs={idx * 70} className="h-full">
              <div
                className="h-full p-4 rounded-xl bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] space-y-1.5"
              >
                <p className="text-[10px] font-mono-tabular font-bold tracking-wider text-teal-700 dark:text-teal-400">
                  {isAr ? item.tagAr : item.tagEn}
                </p>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {isAr ? item.titleAr : item.titleEn}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr ? item.descAr : item.descEn}
                </p>
              </div>
              </SlideIn>
            ))}
          </div>

          {/* Full-Width 4-Column Quantified Proof Strip */}
          <SlideIn direction="zoom-in" delayMs={80}>
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {[
              {
                value: `${productions.length}`,
                labelEn: 'Active Branded Agencies',
                labelAr: 'وكالات ومساحات عمل نشطة',
              },
              {
                value: `${savedGraphics.length + MARKETING_SHOWS.length}`,
                labelEn: 'Campaign & Creative Showcases',
                labelAr: 'تصاميم وحملات تسويقية جاهزة',
              },
              {
                value: `${savedPlansCount + Object.keys(mediaPackagesBySlug).length + Object.keys(brandsBySlug).length}`,
                labelEn: 'Delivered Plans & Brand Kits',
                labelAr: 'خطط وحزم هوية وميديا منجزة',
              },
              {
                value: `${clientsCount}`,
                labelEn: 'Active Client Accounts',
                labelAr: 'حسابات عملاء نشطة',
              },
            ].map((stat, idx) => (
              <div key={idx} className="p-5 sm:p-6">
                <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
                  {stat.value}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isAr ? stat.labelAr : stat.labelEn}
                </p>
              </div>
            ))}
          </div>
          </SlideIn>
        </section>

        {/* ==================================================================
            1A. INTERACTIVE SERVICE EXPLORER & SCOPE BUILDER
        ================================================================== */}
        <section
          id="service-explorer"
          className="py-12 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                {isAr
                  ? `باني نطاق الخدمات التفاعلي · ${activeMarketProfile.nameAr}`
                  : `Interactive Service Explorer & Scope Builder · ${activeMarketProfile.nameEn}`}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {isAr
                  ? 'اختر خدماتك، استعرض المخرجات الملموسة، واطلب عرض سعر مخصصاً'
                  : 'Inspect Concrete Deliverables, Build Your Scope & Request a Tailored Offer'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] rounded-xl px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr
                  ? `الخدمات المختارة: ${selectedServiceIds.length}`
                  : `Selected Scope: ${selectedServiceIds.length} service${selectedServiceIds.length === 1 ? '' : 's'}`}
              </span>
              <button
                type="button"
                onClick={() =>
                  scrollToOfferAndPrefill({
                    services: selectedServiceIds.length > 0 ? selectedServiceIds : ['Full 360 Marketing Retainer'],
                    projectTitle: isAr
                      ? `نطاق حملة مخصص (${activeMarketProfile.nameAr})`
                      : `Custom Campaign Scope (${activeMarketProfile.nameEn})`,
                    notes: isAr
                      ? `الخدمات المختارة من باني النطاق لسوق ${activeMarketProfile.nameAr}: ${selectedServiceIds.join('، ')}`
                      : `Selected from Interactive Scope Builder for ${activeMarketProfile.nameEn}: ${selectedServiceIds.join(', ')}`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
              >
                <span>{isAr ? 'تعبئة عرض السعر الآن' : 'Build Scope & Request Offer'}</span>
                <ArrowIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {INTERACTIVE_SERVICES.map((svc, idx) => {
              const isSelected = selectedServiceIds.includes(svc.serviceCatalogId);
              return (
                <SlideIn
                  key={svc.id}
                  direction={serviceCardDirs[idx % serviceCardDirs.length]}
                  delayMs={idx * 60}
                  className="h-full"
                >
                <div
                  className={`h-full p-5 rounded-2xl border transition-all flex flex-col justify-between gap-4 bg-white dark:bg-[#161411] ${
                    isSelected
                      ? 'border-amber-500 ring-1 ring-amber-500/40'
                      : 'border-slate-200 dark:border-[#2a251f] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                        {isAr ? svc.badgeAr : svc.badgeEn}
                      </span>
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                        {isAr ? svc.pricingLabelAr : svc.pricingLabelEn}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {isAr ? svc.titleAr : svc.titleEn}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {isAr ? svc.taglineAr : svc.taglineEn}
                      </p>
                    </div>

                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-[#26221c]">
                      {(isAr ? svc.deliverablesAr : svc.deliverablesEn).slice(0, 3).map((d, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-[#26221c] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectedService(svc)}
                      className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      {isAr ? 'عرض المخرجات والجدول' : 'Inspect Deliverables'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleServiceInScope(svc.serviceCatalogId)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        isSelected
                          ? 'bg-amber-500 text-stone-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{isSelected ? (isAr ? 'مضاف للنطاق' : 'In Scope') : isAr ? '+ أضف للنطاق' : '+ Add to Scope'}</span>
                    </button>
                  </div>
                </div>
                </SlideIn>
              );
            })}
          </div>
        </section>

        {/* ==================================================================
            1B. 3-STEP PROCESS & INTERACTIVE CAMPAIGN BRIEF HELPER
        ================================================================== */}
        <section
          id="process-brief"
          className="py-12 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                num: '01',
                titleEn: 'Market Review & Audit',
                titleAr: '1. مراجعة السوق والفحص الرقمي',
                descEn: `We audit your website, competitors, and regional demand across ${activeMarketProfile.citiesEn} before quoting a single dollar.`,
                descAr: `نفحص موقعك والمنافسين والطلب الفعلي في ${activeMarketProfile.citiesAr} قبل اعتماد خطة الميزانية.`,
              },
              {
                num: '02',
                titleEn: 'Strategy & AI-Assisted Production',
                titleAr: '2. الاستراتيجية والإنتاج الإبداعي',
                descEn: 'We produce bilingual plans, 2K visuals, 720p Reels, ad copy, and landing pages with transparent milestones.',
                descAr: 'ننتج الخطط الثنائية وتصاميم 2K وفيديوهات الريلز ونصوص الإعلانات وصفحات الهبوط بجدول واضح.',
              },
              {
                num: '03',
                titleEn: 'Client Portal Delivery & Approval',
                titleAr: '3. التسليم والاعتماد عبر بوابة العميل',
                descEn: 'Review every asset, approve deliverables, chat per request, and download PDF/Excel invoices in your isolated Client Portal.',
                descAr: 'راجع كل مخرج واعتمد التصاميم وتواصل لكل طلب وحمّل عروض الأسعار والفواتير من بوابة العميل المعزولة.',
              },
            ].map((step, idx) => (
              <SlideIn
                key={step.num}
                direction={idx === 0 ? 'from-left' : idx === 1 ? 'perspective-rise' : 'from-right'}
                delayMs={idx * 80}
                className="h-full"
              >
              <div
                className="h-full p-5 rounded-2xl bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] space-y-2"
              >
                <span className="inline-block text-xs font-mono-tabular font-bold px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  {isAr ? `المرحلة ${step.num}` : `STEP ${step.num}`}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {isAr ? step.titleAr : step.titleEn}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr ? step.descAr : step.descEn}
                </p>
              </div>
              </SlideIn>
            ))}
          </div>

          {/* Lightweight Interactive Campaign Brief Helper */}
          <SlideIn direction="perspective-rise" delayMs={80}>
          <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 text-white border border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-amber-400 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isAr ? 'مساعد بناء الموجز الإعلاني الفوري' : 'Interactive Campaign Brief Helper'}</span>
                </p>
                <h3 className="text-xl font-bold text-white">
                  {isAr
                    ? 'غير متأكد من الباقة الأنسب؟ اختر هدفك وسنقترح القنوات والمخرجات'
                    : 'Not sure where to start? Pick your goal for instant channel & deliverable recommendations'}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(CAMPAIGN_BRIEF_PRESETS) as BriefGoalId[]).map((gKey) => {
                  const preset = CAMPAIGN_BRIEF_PRESETS[gKey];
                  const active = briefGoal === gKey;
                  return (
                    <button
                      key={gKey}
                      type="button"
                      onClick={() => {
                        setBriefGoal(gKey);
                        setBriefBudget(preset.recommendedBudget);
                      }}
                      className={`text-start p-3 rounded-xl border text-xs transition-colors ${
                        active
                          ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                          : 'bg-white/5 text-slate-200 border-white/10 hover:border-amber-400/50'
                      }`}
                    >
                      {isAr ? preset.labelAr : preset.labelEn}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">{isAr ? 'الميزانية المقترحة:' : 'Target Budget:'}</span>
                {['$1,000 - $2,500', '$2,500 - $5,000', '$5,000 - $12,000', '$12,000+'].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBriefBudget(b)}
                    className={`px-2.5 py-1 rounded-lg border font-mono-tabular ${
                      briefBudget === b
                        ? 'bg-teal-600 text-white border-teal-500 font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 p-5 rounded-xl bg-white/5 border border-white/10 space-y-4">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-300">
                  {isAr
                    ? `التوصية الفورية لسوق ${activeMarketProfile.nameAr} (${currency})`
                    : `Recommended Blueprint for ${activeMarketProfile.nameEn} (${currency})`}
                </p>
                <p className="text-xs text-slate-300">
                  {isAr ? CAMPAIGN_BRIEF_PRESETS[briefGoal].summaryAr : CAMPAIGN_BRIEF_PRESETS[briefGoal].summaryEn}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-400">
                  {isAr ? 'القنوات المقترحة:' : 'Recommended Channels:'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(isAr ? activeMarketProfile.topChannelsAr : activeMarketProfile.topChannelsEn).map((c) => (
                    <span key={c} className="px-2.5 py-1 rounded-md bg-teal-500/20 text-teal-200 text-[11px] font-medium">
                      {c}
                    </span>
                  ))}
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-slate-200">
                {(isAr
                  ? CAMPAIGN_BRIEF_PRESETS[briefGoal].deliverablesAr
                  : CAMPAIGN_BRIEF_PRESETS[briefGoal].deliverablesEn
                ).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {isAr ? activeMarketProfile.paymentNoteAr : activeMarketProfile.paymentNoteEn}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const preset = CAMPAIGN_BRIEF_PRESETS[briefGoal];
                    setSelectedServiceIds(preset.recommendedServiceIds);
                    scrollToOfferAndPrefill({
                      services: preset.recommendedServiceIds,
                      budgetRange: briefBudget,
                      projectTitle: isAr ? preset.labelAr : preset.labelEn,
                      notes: isAr
                        ? `الهدف: ${preset.labelAr} · السوق: ${activeMarketProfile.nameAr} (${activeMarketProfile.citiesAr}) · القنوات المقترحة: ${activeMarketProfile.topChannelsAr.join('، ')}`
                        : `Goal: ${preset.labelEn} · Market: ${activeMarketProfile.nameEn} (${activeMarketProfile.citiesEn}) · Recommended Channels: ${activeMarketProfile.topChannelsEn.join(', ')}`,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors"
                >
                  <span>{isAr ? 'تطبيق الموجز على عرض السعر' : 'Apply Brief to Price Offer'}</span>
                  <ArrowIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
          </SlideIn>
        </section>

        {/* ==================================================================
            1C. ON-PAGE REQUEST FOR PRICE OFFER & DIRECT CLIENT ACCOUNT SUITE
        ================================================================== */}
        <HomePriceOfferSuite
          scope="eemp"
          tenantSlug="eemp"
          tenantNameEn="EEMP Direct Marketing Agency"
          tenantNameAr="وكالة EEMP للتسويق المتكامل"
          uiLang={uiLang}
          defaultCurrency={currency}
          contactEmail={config.contactEmail}
          whatsappNumber={config.whatsappNumber}
          sectionId="request-offer"
          prefill={offerPrefill}
        />

        {/* ==================================================================
            2. AI MARKETING SHOWS & VISUAL GALLERY (Asymmetric Editorial Bento)
        ================================================================== */}
        <section
          id="ai-showcase"
          className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                {isAr
                  ? 'معرض العروض التسويقية والإبداعات بالذكاء الاصطناعي'
                  : 'AI Marketing Shows & Creative Production Gallery'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                {isAr
                  ? 'إعلانات، جرافيك 2K، وفيديوهات تجارية جاهزة للتخصيص بضغطة واحدة'
                  : 'Campaign Graphics, Commercial Ads & Cinema Reels Ready to Customize'}
              </h2>
            </div>

            {/* Interactive Segmented Filter Bar */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start lg:self-auto">
              {(
                [
                  { id: 'all', en: 'All Shows', ar: 'الكل' },
                  { id: 'graphics', en: 'Graphic Design', ar: 'الجرافيك' },
                  { id: 'ads', en: 'AI Paid Ads', ar: 'الإعلانات' },
                  { id: 'video', en: 'Video Reels', ar: 'الفيديو' },
                  { id: 'brand', en: 'Brand & SaaS', ar: 'الهوية والمنصة' },
                ] as { id: ShowFilterKey; en: string; ar: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setShowFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    showFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>
          </div>

          {/* Asymmetric Bento Showcase Grid with Varied PowerPoint Entrances & Subtle 3D Tilt */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {filteredShows.map((item, idx) => (
              <SlideIn
                key={item.id}
                direction={showcaseDirs[idx % showcaseDirs.length]}
                delayMs={idx * 60}
                className={`${showFilter === 'all' ? item.spanClass : 'lg:col-span-6'} h-full`}
              >
              <Tilt3DCard maxTiltDeg={4.5} className="h-full">
              <article
                className="h-full group relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 flex flex-col justify-end min-h-[340px]"
              >
                <img
                  src={item.image}
                  alt={isAr ? item.titleAr : item.titleEn}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/45 to-slate-950/10" />

                <button
                  type="button"
                  onClick={() => setLightboxShow(item)}
                  aria-label={isAr ? 'معاينة مكبرة' : 'Expand showcase'}
                  className="absolute top-4 end-4 z-10 p-2 rounded-lg bg-slate-950/60 hover:bg-slate-950/85 text-white border border-white/15 transition-colors"
                >
                  <Expand className="w-4 h-4" />
                </button>

                <div className="relative z-10 p-6 space-y-3 text-white">
                  <p className="text-xs font-medium text-teal-300">
                    {isAr ? item.formatMetaAr : item.formatMetaEn}
                  </p>
                  <h3 className="text-lg sm:text-xl font-bold leading-snug text-balance">
                    {isAr ? item.titleAr : item.titleEn}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-xl">
                    {isAr ? item.descAr : item.descEn}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/15">
                    <span className="text-xs text-slate-300 font-mono-tabular">
                      {isAr ? item.outcomeAr : item.outcomeEn}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.graphicSeed) {
                          onOpenGraphicWithSeed(item.graphicSeed);
                        } else {
                          onEnterWorkspace(item.targetView);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-white hover:bg-teal-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{isAr ? item.ctaAr : item.ctaEn}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
              </Tilt3DCard>
              </SlideIn>
            ))}
          </div>

          {/* Live User-Generated Studio Creations Strip (authenticated sessions only) */}
          {isAuthenticated && recentGraphics.length > 0 && (
            <div className="pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {isAr
                    ? 'أحدث التصاميم المولّدة داخل مساحتك الآن'
                    : 'Recent Graphics Generated Inside Your Studio'}
                </p>
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('graphics')}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                >
                  {isAr ? 'فتح كل المكتبة' : 'Open Full Library'}
                </button>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {recentGraphics.map((gfx) => (
                  <button
                    key={gfx.id}
                    type="button"
                    onClick={() => onEnterWorkspace('graphics')}
                    className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 text-start"
                  >
                    <img
                      src={gfx.imageDataUrl}
                      alt={gfx.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 to-transparent text-white">
                      <p className="text-xs font-semibold truncate">{gfx.title}</p>
                      <p className="text-[11px] text-white/75 font-mono-tabular">
                        {gfx.tenantSlug} · {gfx.aspectRatio}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ==================================================================
            3. CREATIVE & AI MEDIA SUITE SPOTLIGHT (5 Interactive Studios)
        ================================================================== */}
        {config.showMediaShowcase && (
          <section
            id="media-studio"
            className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-8"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                  {isAr ? 'منظومة الإنتاج الإبداعي المتكاملة' : 'End-to-End Creative & Media Suite'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {isAr
                    ? 'خمسة استوديوهات ذكاء اصطناعي مترابطة في واجهة واحدة'
                    : 'Five Connected AI Studios Built for Production Speed'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start lg:self-auto">
                {(
                  [
                    { id: 'graphics', icon: ImageIcon, en: 'Graphics', ar: 'الجرافيك' },
                    { id: 'video', icon: Clapperboard, en: 'Video & Audio', ar: 'الفيديو والصوت' },
                    { id: 'brand', icon: Palette, en: 'Brand & Docs', ar: 'الهوية والوثائق' },
                    { id: 'ads', icon: Megaphone, en: 'Paid Ads', ar: 'الإعلانات' },
                    { id: 'academy', icon: BookOpen, en: 'Academies', ar: 'الأكاديميات' },
                  ] as const
                ).map((tItem) => {
                  const Icon = tItem.icon;
                  const active = mediaTab === tItem.id;
                  return (
                    <button
                      key={tItem.id}
                      type="button"
                      onClick={() => setMediaTab(tItem.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? tItem.ar : tItem.en}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 leading-snug text-balance">
                    {isAr ? activeSpotlight.titleAr : activeSpotlight.titleEn}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isAr ? activeSpotlight.descAr : activeSpotlight.descEn}
                  </p>
                  <ul className="space-y-2.5 pt-2">
                    {(isAr ? activeSpotlight.deliverablesAr : activeSpotlight.deliverablesEn).map(
                      (line, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200"
                        >
                          <Check className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace(activeSpotlight.targetView)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>{isAr ? activeSpotlight.ctaAr : activeSpotlight.ctaEn}</span>
                    <ArrowIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 min-h-[290px] bg-slate-900 relative">
                <img
                  src={activeSpotlight.image}
                  alt={isAr ? activeSpotlight.titleAr : activeSpotlight.titleEn}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </section>
        )}

        {/* ==================================================================
            4. MULTI-TENANT SAAS ARCHITECTURE & LIVE TENANT PORTFOLIO
        ================================================================== */}
        {config.showLivePortfolio && (
          <section
            id="portfolio"
            className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-10"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-4">
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                  {isAr ? 'معمارية SaaS متعددة الوكالات' : 'Multi-Agency SaaS Architecture'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {isAr
                    ? 'مساحة عمل مستقلة وهوية مخصصة لكل وكالة وعميل'
                    : 'Dedicated Workspaces, Brand Books & Client Portals Per Agency'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isAr
                    ? 'أضف أي عدد من العلامات التجارية أو الوكالات. تحصل كل وكالة على مكتبة جرافيك معزولة، وهوية بصرية رسمية، وبوابة عملاء مستقلة.'
                    : 'Provision unlimited brands or agencies. Each agency maintains its own isolated graphic library, brand identity system, marketing plans, and client approval portal.'}
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    num: '01.',
                    titleEn: 'Branded Agency Home Pages',
                    titleAr: 'صفحة رئيسية مستقلة لكل وكالة',
                    descEn:
                      'Every agency gets its own public home page, Google Map office contacts, and direct price offer intake form.',
                    descAr:
                      'تحصل كل وكالة على صفحة رئيسية مستقلة وخريطة مواقع ونموذج طلب عرض سعر خاص بعملائها.',
                  },
                  {
                    num: '02.',
                    titleEn: 'Two-Color Brand & Dark/Light UI',
                    titleAr: 'هوية متناسقة ومظهر داكن وفاتح',
                    descEn:
                      'Clean two-color corporate identity with crisp Dark and Light modes across EEMP and agency portals.',
                    descAr:
                      'هوية مؤسسية متناسقة بلونين مع مظهر داكن وفاتح عالي الوضوح عبر المنصة وبوابات الوكالات.',
                  },
                  {
                    num: '03.',
                    titleEn: 'Direct Customer & Offer Chat',
                    titleAr: 'حساب عميل مباشر ودردشة العروض',
                    descEn:
                      'Clients register automatically when requesting a price offer, with PDF/Excel quotes and per-request chat.',
                    descAr:
                      'يُسجل العميل مباشرة فور طلب عرض السعر مع تصدير PDF/Excel ودردشة مخصصة لكل طلب.',
                  },
                  {
                    num: '04.',
                    titleEn: 'Full End-to-End Workspace Inside',
                    titleAr: 'مساحة عمل متكاملة للإدارة بالداخل',
                    descEn:
                      'Dedicated internal workspace for accounting, analytics, universal IDs, backups, and campaign automation.',
                    descAr:
                      'مساحة عمل داخلية متكاملة للمحاسبة والتحليلات ومحرك المعرفات والنسخ الاحتياطي والأتمتة.',
                  },
                ].map((cap, idx) => (
                  <SlideIn
                    key={cap.num}
                    direction={diffCardDirs[idx % diffCardDirs.length]}
                    delayMs={idx * 65}
                    className="h-full"
                  >
                  <div
                    className="h-full p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      <span className="font-mono-tabular text-teal-700 dark:text-teal-400 me-1.5">
                        {cap.num}
                      </span>
                      {isAr ? cap.titleAr : cap.titleEn}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr ? cap.descAr : cap.descEn}
                    </p>
                  </div>
                  </SlideIn>
                ))}
              </div>
            </div>

            {/* Live Agency Cards — Visit Agency Home & Request Offer */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {productions.map((prod, idx) => {
                const brand = brandsBySlug[prod.slug];
                const host = prod.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                const tenantGfxCount = savedGraphics.filter((g) => g.tenantSlug === prod.slug).length;
                const hasMedia = Boolean(mediaPackagesBySlug[prod.slug]);

                return (
                  <SlideIn
                    key={prod.slug}
                    direction={tierDirs[idx % tierDirs.length]}
                    delayMs={(idx % 4) * 65}
                    className="h-full"
                  >
                  <div
                    className="h-full p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-teal-700 text-white font-mono-tabular text-xs font-bold inline-flex items-center justify-center shrink-0">
                          {prod.nameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()}
                        </span>
                        <span
                          dir="ltr"
                          className="text-[11px] font-mono-tabular text-slate-400 truncate inline-flex items-center gap-1"
                        >
                          <Globe className="w-3 h-3 shrink-0" />
                          {host}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {isAr ? prod.nameAr : prod.nameEn}
                      </h3>

                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        {tenantGfxCount} {isAr ? 'تصاميم' : 'assets'} ·{' '}
                        {brand ? (isAr ? 'هوية جاهزة' : 'Brand ready') : isAr ? 'وكالة نشطة' : 'Live agency'}{' '}
                        · {hasMedia ? (isAr ? 'ميديا جاهزة' : 'Media kit') : isAr ? 'عروض مباشرة' : 'Direct offers'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenTenantHome(prod)}
                        className="w-full px-3 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
                      >
                        {isAr ? 'صفحة الوكالة وطلب عرض سعر' : 'Agency Home & Price Offer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProduction(prod, 'studio')}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                      >
                        {!isAuthenticated && <Lock className="w-3 h-3 shrink-0 opacity-75" />}
                        <span>{isAr ? 'دخول مساحة عمل الوكالة' : 'Open Agency Workspace'}</span>
                      </button>
                    </div>
                  </div>
                  </SlideIn>
                );
              })}
            </div>
          </section>
        )}

        {/* ==================================================================
            5. SAAS SALES TIERS & MULTI-CURRENCY PRICING + ONBOARDING FORM
        ================================================================== */}
        {config.showSalesTiers && (
          <section
            id="sales-tiers"
            className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-10"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                  {isAr ? 'باقات الاشتراك للشركات والوكالات' : 'Transparent Multi-Agency SaaS Tiers'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {isAr
                    ? 'اختر الباقة المناسبة لحجم وكالتك وفريق التسويق'
                    : 'Choose the SaaS Capacity Built for Your Agency'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      billingCycle === 'monthly'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isAr ? 'شهري' : 'Monthly'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      billingCycle === 'annual'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isAr
                      ? `سنوي (-${config.annualDiscountPercent || 20}%)`
                      : `Annual (-${config.annualDiscountPercent || 20}%)`}
                  </button>
                </div>

                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                  aria-label={isAr ? 'العملة' : 'Currency'}
                  className="px-3 py-2 text-xs font-mono-tabular font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
                >
                  <option value="USD">USD ($)</option>
                  <option value="SAR">SAR (ر.س)</option>
                  <option value="AED">AED (د.إ)</option>
                  <option value="YER">YER (ر.ي)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              {config.salesTiers.map((tier, idx) => (
                <SlideIn
                  key={tier.id}
                  direction={tierDirs[idx % tierDirs.length]}
                  delayMs={idx * 75}
                  className="h-full"
                >
                <div
                  className={`h-full eemp-light-card eemp-glass-surface p-6 rounded-2xl flex flex-col justify-between space-y-6 border ${
                    tier.featured
                      ? 'bg-slate-900 dark:bg-slate-900 text-white border-teal-600'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <p
                        className={`text-xs font-semibold ${
                          tier.featured ? 'text-teal-300' : 'text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {tier.featured
                          ? isAr
                            ? 'الأكثر اختياراً للوكالات'
                            : 'Most Popular for Agencies'
                          : tier.tierKey.toUpperCase()}
                      </p>
                      <h3 className="text-xl font-bold">
                        {isAr ? tier.nameAr : tier.nameEn}
                      </h3>
                    </div>

                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold font-mono-tabular">
                        {formatPrice(tier.monthlyPriceUsd)}
                      </span>
                      <span
                        className={`text-xs ${
                          tier.featured ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        /{isAr ? 'شهرياً' : 'mo'}
                      </span>
                    </div>

                    <p
                      className={`text-xs leading-relaxed ${
                        tier.featured ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {isAr ? tier.audienceAr : tier.audienceEn}
                    </p>

                    <div
                      className={`grid grid-cols-2 gap-2 p-3 rounded-lg text-[11px] border ${
                        tier.featured
                          ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className="font-mono-tabular truncate">{tier.limits.tenants}</span>
                      <span className="font-mono-tabular truncate">
                        {tier.limits.aiCreditsPerMonth}
                      </span>
                      <span className="font-mono-tabular truncate">
                        {tier.limits.videoExportsPerMonth}
                      </span>
                      <span className="font-mono-tabular truncate">
                        {tier.limits.clientPortals}
                      </span>
                    </div>

                    <ul className="space-y-2.5 pt-3 border-t border-current/10">
                      {(isAr ? tier.featuresAr : tier.featuresEn).map((feat, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs">
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              tier.featured
                                ? 'text-teal-300'
                                : 'text-teal-700 dark:text-teal-300'
                            }`}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleChooseTier(tier)}
                    className={`w-full py-2.5 px-4 text-xs font-bold rounded-xl transition-colors ${
                      tier.featured
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                        : 'bg-slate-900 dark:bg-amber-500/15 dark:border dark:border-amber-500/40 hover:bg-slate-800 dark:hover:bg-amber-500 dark:hover:text-stone-950 text-white dark:text-amber-300'
                    }`}
                  >
                    {isAr ? tier.ctaLabelAr : tier.ctaLabelEn}
                  </button>
                </div>
                </SlideIn>
              ))}
            </div>

            {/* Clean Customer-Facing Engagement Choice Strip (Accounting & Domains moved inside Workspace) */}
            <SlideIn direction="perspective-rise" delayMs={70}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-6 sm:p-7 rounded-2xl bg-slate-900 text-white border border-slate-800 items-center">
              <div className="lg:col-span-7 space-y-2">
                <p className="text-xs font-semibold text-teal-400">
                  {isAr
                    ? 'خياران مرنان للشركات والوكالات'
                    : 'Two Flexible Ways to Work with EEMP'}
                </p>
                <h3 className="text-xl font-bold text-white text-balance">
                  {isAr
                    ? 'فعّل اشتراك SaaS كامل لفريقك أو اطلب عرض سعر مباشر لمشروعك'
                    : 'Launch a Full SaaS Workspace or Request a Direct Project Price Offer'}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                  {isAr
                    ? 'سجّل كوكالة لإدارة حملاتك وعملائك بنفسك، أو اطلب عرض سعر مباشر من فريق EEMP كعميل مباشر بدون الحاجة لاشتراك SaaS.'
                    : 'Register as a marketing agency to operate your own end-to-end marketing suite, or request a direct price offer as a direct EEMP customer without a SaaS subscription.'}
                </p>
              </div>
              <div className="lg:col-span-5 flex flex-wrap gap-2.5 lg:justify-end">
                <button
                  type="button"
                  onClick={() =>
                    onOpenSelfRegister
                      ? onOpenSelfRegister('saas')
                      : onEnterWorkspace('commerce')
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-teal-400 hover:bg-teal-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تسجيل ذاتي لاشتراك SaaS' : 'Self-Register SaaS'}</span>
                </button>
                <a
                  href="#request-offer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                  <span>{isAr ? 'طلب عرض سعر مباشر' : 'Request Direct Offer'}</span>
                </a>
              </div>
            </div>
            </SlideIn>
          </section>
        )}

        {/* ==================================================================
            GLOBAL CONTACTS & INTERACTIVE GOOGLE MAPS LOCATIONS
        ================================================================== */}
        <section
          id="contacts-map"
          className="py-14 border-t border-slate-200 dark:border-slate-800"
        >
          <SlideIn direction="from-bottom" delayMs={60}>
          <GoogleMapsContactsSection
            locations={locations}
            productions={productions}
            uiLang={uiLang}
            mode="landing"
          />
          </SlideIn>
        </section>
      </main>

      {/* ====================================================================
          QUIET EXECUTIVE FOOTER
      ==================================================================== */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-10">
        <div className="max-w-[1360px] mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" showTagline />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? brandSettings.footerCopyrightAr : brandSettings.footerCopyrightEn}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#request-offer"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {isAr ? 'طلب عرض سعر مباشر' : 'Request Price Offer'}
            </a>
            <a
              href="#portfolio"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {isAr ? 'صفحات الوكالات' : 'Agency Home Pages'}
            </a>
            <button
              type="button"
              onClick={() => onEnterWorkspace('clientAuth')}
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {isAr ? 'بوابة العملاء' : 'Client Portal'}
            </button>
            <a
              href="#contacts-map"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {isAr ? 'التواصل والخريطة' : 'Contacts & Map'}
            </a>
            <MotionModeToggle uiLang={uiLang} />

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {isAr ? 'English' : 'العربية'}
            </button>
          </div>
        </div>
      </footer>

      {/* ====================================================================
          INTERACTIVE SERVICE DELIVERABLES MODAL
      ==================================================================== */}
      {inspectedService && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectedService(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="eemp-modal-pop w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
              <div>
                <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                  {isAr ? inspectedService.badgeAr : inspectedService.badgeEn} · {isAr ? activeMarketProfile.nameAr : activeMarketProfile.nameEn}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {isAr ? inspectedService.titleAr : inspectedService.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedService(null)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isAr ? inspectedService.taglineAr : inspectedService.taglineEn}
              </p>
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  {isAr ? inspectedService.cadenceAr : inspectedService.cadenceEn}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {isAr
                    ? inspectedService.indicativeRangeByMarket[market].ar
                    : inspectedService.indicativeRangeByMarket[market].en}
                </span>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? 'المخرجات الملموسة المشمولة:' : 'Concrete Deliverables Included:'}
                </p>
                <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  {(isAr ? inspectedService.deliverablesAr : inspectedService.deliverablesEn).map((d, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                <strong className="text-slate-800 dark:text-slate-200">
                  {isAr ? 'النتيجة المتوقعة: ' : 'Expected Outcome: '}
                </strong>
                {isAr ? inspectedService.outcomeAr : inspectedService.outcomeEn}
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    toggleServiceInScope(inspectedService.serviceCatalogId);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500"
                >
                  {selectedServiceIds.includes(inspectedService.serviceCatalogId)
                    ? isAr
                      ? 'إزالة من النطاق'
                      : 'Remove from Scope'
                    : isAr
                    ? '+ إضافة للنطاق'
                    : '+ Add to Scope'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextServices = selectedServiceIds.includes(inspectedService.serviceCatalogId)
                      ? selectedServiceIds
                      : [...selectedServiceIds, inspectedService.serviceCatalogId];
                    setSelectedServiceIds(nextServices);
                    const chosen = inspectedService;
                    setInspectedService(null);
                    scrollToOfferAndPrefill({
                      services: nextServices,
                      projectTitle: isAr ? chosen.titleAr : chosen.titleEn,
                      notes: isAr
                        ? `طلب عرض سعر لخدمة ${chosen.titleAr} (${activeMarketProfile.nameAr}) — ${chosen.cadenceAr}`
                        : `Price offer request for ${chosen.titleEn} (${activeMarketProfile.nameEn}) — ${chosen.cadenceEn}`,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950"
                >
                  <span>{isAr ? 'تعبئة عرض السعر بهذه الخدمة' : 'Build Scope & Request Offer'}</span>
                  <ArrowIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SHOWCASE LIGHTBOX MODAL
      ==================================================================== */}
      {lightboxShow && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxShow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="eemp-modal-pop w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="relative aspect-[16/9] bg-slate-950">
              <img
                src={lightboxShow.image}
                alt={isAr ? lightboxShow.titleAr : lightboxShow.titleEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxShow(null)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="absolute top-4 end-4 p-2 rounded-lg bg-slate-950/75 text-white hover:bg-slate-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                  {isAr ? lightboxShow.formatMetaAr : lightboxShow.formatMetaEn}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {isAr ? lightboxShow.titleAr : lightboxShow.titleEn}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl">
                  {isAr ? lightboxShow.descAr : lightboxShow.descEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const chosen = lightboxShow;
                  setLightboxShow(null);
                  if (chosen.graphicSeed) {
                    onOpenGraphicWithSeed(chosen.graphicSeed);
                  } else {
                    onEnterWorkspace(chosen.targetView);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isAr ? lightboxShow.ctaAr : lightboxShow.ctaEn}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </SlideMotionProvider>
  );
};
