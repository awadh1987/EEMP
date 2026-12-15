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
import { HomePriceOfferSuite } from './HomePriceOfferSuite';
import type { OfficeLocationRecord } from '../types/dealsMaps';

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
      'أنتج بوسترات احترافية وتصاميم سوشيال ثنائية اللغة بدقة تصل إلى 2K مع محرر نصوص مدمج وهوية كل منشأة بدون أي تشوهات نصية.',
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
      'Vector SVG logos, editable palettes, A4 bilingual letterheads, SOW proposals, and exportable CSS/JSON tokens per tenant.',
    descAr:
      'شعارات SVG متجهة وورق رسمي A4 وعروض تجارية ورموز ألوان قابلة للتصدير لكل منشأة.',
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
    formatMetaEn: 'Multi-Tenant SaaS · Client Portal & Admin',
    formatMetaAr: 'منصة SaaS متعددة المنشآت',
    titleEn: 'Executive Governance & White-Label Client Portals',
    titleAr: 'حوكمة تنفيذية وبوابات عملاء بالعلامة البيضاء',
    descEn:
      'Onboard agencies and enterprise tenants with isolated brand books, graphic libraries, billing retainers, and self-service client accounts.',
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
  onOpenSelfRegister,
  onOpenAiConcierge,
  onOpenGraphicWithSeed,
  onOpenProduction,
}) => {
  const isAr = uiLang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>(defaultCurrency);
  const [showFilter, setShowFilter] = useState<ShowFilterKey>('all');
  const [mediaTab, setMediaTab] = useState<MediaSpotlightKey>('graphics');
  const [lightboxShow, setLightboxShow] = useState<MarketingShowItem | null>(null);

  const filteredShows = useMemo(
    () =>
      showFilter === 'all'
        ? MARKETING_SHOWS
        : MARKETING_SHOWS.filter((item) => item.category === showFilter),
    [showFilter]
  );

  const formatPrice = (monthlyUsd: number): string => {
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
        'Crisp 1080px–1890px PNG export with tenant brand mark',
      ],
      deliverablesAr: [
        '8 مقاسات احترافية للسوشيال والطباعة والبانرات العريضة',
        'توجيه فني بالذكاء الاصطناعي وتوليد نصوص إعلانية باللغتين',
        'تعديل وإعادة تصميم فوري للصور بالذكاء الاصطناعي',
        'تصدير PNG عالي الدقة مدمج بهوية وشعار المنشأة',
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
      titleEn: 'Per-Tenant Brand Identity Systems & Print-Ready Corporate Docs',
      titleAr: 'أنظمة الهوية البصرية الكاملة والوثائق الرسمية لكل منشأة',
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
        'Turn every live tenant into an interactive bilingual customer academy with illustrated step-by-step lessons, 6s video walkthroughs, spoken voice lessons, quizzes, and standalone HTML export.',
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

  return (
    <div
      data-eemp-landing="true"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* ====================================================================
          TOP EXECUTIVE HEADER — Adapted to Reference Dark/Light Amber Layout
      ==================================================================== */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0e0d0b]/95 backdrop-blur border-b border-slate-200 dark:border-[#242019]">
        {/* Row 1: Brand · Clean Nav Links · Utility Controls & Solid Amber CTA */}
        <div className="max-w-[1360px] mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="shrink-0">
            <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" />
          </a>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#request-offer"
              className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'طلب عرض سعر' : 'Price Offer'}
            </a>
            <a
              href="#ai-showcase"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'القدرات' : 'Capabilities'}
            </a>
            {config.showLivePortfolio && (
              <a
                href="#portfolio"
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {isAr ? 'المنشآت' : 'Tenants'}
              </a>
            )}
            {config.showSalesTiers && (
              <a
                href="#sales-tiers"
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {isAr ? 'باقات SaaS' : 'SaaS Plans'}
              </a>
            )}
            <a
              href="#contacts-map"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isAr ? 'الخريطة' : 'Map'}
            </a>
          </nav>

          {/* Right/End Compact Executive Controls matching Reference */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onOpenAiConcierge ? onOpenAiConcierge() : onEnterWorkspace('concierge')
              }
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 rounded-xl transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'المساعد الذكي' : 'AI Assistant'}</span>
            </button>

            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
              aria-label={isAr ? 'العملة' : 'Currency'}
              className="hidden sm:block px-2.5 py-1.5 text-xs font-mono-tabular font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-200"
            >
              <option value="USD">{isAr ? 'دولار $' : 'USD $'}</option>
              <option value="SAR">{isAr ? 'ريال سعودي' : 'SAR'}</option>
              <option value="AED">{isAr ? 'درهم إماراتي' : 'AED'}</option>
              <option value="YER">{isAr ? 'ريال يمني' : 'YER'}</option>
            </select>

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] hover:border-amber-500/50 rounded-xl transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterWorkspace('clientAuth')}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] hover:border-amber-500/50 rounded-xl transition-colors whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {clientUser
                  ? clientUser.fullName
                  : isAr
                  ? 'البوابات'
                  : 'Portals'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onEnterWorkspace('e2ePlatform')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap shadow-xs"
            >
              {isAuthenticated ? (
                <LogIn className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isAr ? 'دخول' : 'Enter EEMP'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Thin Executive Sub-Bar (Zero Scrollbars, Clean Inline Links + Theme Switch) */}
        <div className="border-t border-slate-200/80 dark:border-[#201c16] bg-slate-50/90 dark:bg-[#11100d]/95">
          <div className="max-w-[1360px] mx-auto px-5 py-2 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 min-w-0">
              <a
                href="#request-offer"
                className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors font-medium whitespace-nowrap"
              >
                {isAr ? 'بوابة العملاء المباشرين' : 'Direct Customer Portal'}
              </a>
              <a
                href="#portfolio"
                className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors font-medium whitespace-nowrap"
              >
                {isAr ? 'بوابة المنشآت' : 'Tenant Portals'}
              </a>
              <a
                href="#sales-tiers"
                className="lg:hidden hover:text-amber-600 dark:hover:text-amber-400 transition-colors font-medium whitespace-nowrap"
              >
                {isAr ? 'باقات SaaS' : 'SaaS Plans'}
              </a>
              <button
                type="button"
                onClick={() => onEnterWorkspace('clientAuth')}
                className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors font-medium whitespace-nowrap"
              >
                {isAr ? 'حساب العميل' : 'Client Account'}
              </button>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span dir="ltr" className="hidden sm:inline font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                1 USD = {CURRENCY_RATES[currency]?.rate || 1} {currency}
              </span>
              {onCycleSurfaceTheme && (
                <button
                  type="button"
                  onClick={onCycleSurfaceTheme}
                  aria-label={isAr ? 'تبديل المظهر الداكن والفاتح' : 'Toggle dark and light theme'}
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#1a1713] border border-slate-200 dark:border-[#2f2920] transition-colors shrink-0"
                >
                  <span
                    className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-colors ${
                      surfaceTheme === 'light'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-slate-400'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                  </span>
                  <span
                    className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-colors ${
                      surfaceTheme !== 'light'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-slate-500'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1360px] mx-auto px-6">
        {/* ==================================================================
            1. EXECUTIVE HERO SPLIT (Adapted to Reference Proportions & Contrast)
        ================================================================== */}
        <section className="py-10 lg:py-14 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Hero Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
              <div className="space-y-5">
                <p className="text-xs sm:text-sm font-semibold text-amber-600 dark:text-amber-400">
                  {isAr ? config.heroEyebrowAr : config.heroEyebrowEn}
                </p>

                <h1 className="text-[clamp(2.35rem,4.1vw,3.65rem)] font-extrabold tracking-tight leading-[1.12] text-slate-950 dark:text-[#f5f2eb] text-balance">
                  {isAr ? config.heroHeadlineAr : config.heroHeadlineEn}
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                  {isAr ? config.heroSubheadlineAr : config.heroSubheadlineEn}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="#request-offer"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap shadow-xs"
                >
                  <span>
                    {isAr ? 'اطلب عرض سعر مباشر' : 'Request Direct Price Offer'}
                  </span>
                  <ArrowIcon className="w-4 h-4" />
                </a>

                <a
                  href="#sales-tiers"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#161411] border border-slate-300 dark:border-[#322c23] hover:border-amber-500/60 rounded-xl transition-colors whitespace-nowrap"
                >
                  <span>{isAr ? 'خطط الاشتراك والأسعار' : 'Subscription Plans & Pricing'}</span>
                </a>
              </div>
            </div>

            {/* Hero Dominant Focal Visual Card (Obsidian-Framed Showcase) */}
            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[340px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2a251f] bg-[#131924]">
                <img
                  src={heroStudioImg}
                  alt={
                    isAr
                      ? 'منصة التسويق المتكاملة EEMP للتصميم والميديا وإدارة المنشآت'
                      : 'End-to-End Marketing Platform (EEMP) flagship creative and marketing suite'
                  }
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b09]/95 via-[#111520]/45 to-[#0c0b09]/25" />
                <div className="absolute inset-x-0 bottom-0 p-6 space-y-2 text-white">
                  <p dir="ltr" className="text-xs font-mono-tabular font-semibold text-amber-400">
                    EEMP · BRAND ↔ MEDIA 2K ↔ ADS ↔ DIRECT OFFERS
                  </p>
                  <p className="text-base sm:text-lg font-bold leading-snug text-[#f5f2eb] max-w-lg">
                    {isAr
                      ? 'توجيه فوري، عروض أسعار رسمية PDF/Excel، وإدارة متكاملة بأربع عملات'
                      : 'Instant direct quotations, 2K AI media production, and 4-currency SaaS billing'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Quantified Proof Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {[
              {
                value: `${productions.length}`,
                labelEn: 'Active Branded Tenants',
                labelAr: 'منشآت وعملاء منصة نشطين',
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
                labelEn: 'Active Customer Accounts',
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
        </section>

        {/* ==================================================================
            1B. ON-PAGE REQUEST FOR PRICE OFFER & DIRECT CUSTOMER ACCOUNT SUITE
        ================================================================== */}
        <HomePriceOfferSuite
          scope="eemp"
          tenantSlug="_platform"
          tenantNameEn="End-to-End Marketing Platform (EEMP)"
          tenantNameAr="منصة التسويق المتكاملة (EEMP)"
          uiLang={uiLang}
          defaultCurrency={defaultCurrency}
          contactEmail={config.contactEmail}
          whatsappNumber={config.whatsappNumber}
          sectionId="request-offer"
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

          {/* Asymmetric Bento Showcase Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {filteredShows.map((item) => (
              <article
                key={item.id}
                className={`${
                  showFilter === 'all' ? item.spanClass : 'lg:col-span-6'
                } group relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 flex flex-col justify-end min-h-[340px]`}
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
                  {isAr ? 'معمارية SaaS متعددة المنشآت' : 'Multi-Tenant SaaS Architecture'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {isAr
                    ? 'مساحة عمل مستقلة وهوية مخصصة لكل عميل ومنصة'
                    : 'Dedicated Workspaces, Brand Books & Client Portals Per Tenant'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isAr
                    ? 'أضف أي عدد من العلامات التجارية أو المنصات الحية. تحصل كل منشأة على مكتبة جرافيك معزولة، وهوية بصرية رسمية، وبوابة عملاء مستقلة.'
                    : 'Provision unlimited brands or live digital platforms. Each tenant maintains its own isolated graphic library, brand identity system, marketing plans, and client approval portal.'}
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    num: '01.',
                    titleEn: 'Branded Tenant Home Pages',
                    titleAr: 'صفحة رئيسية مستقلة لكل منشأة',
                    descEn:
                      'Every tenant gets its own public home page, Google Map office contacts, and direct price offer intake form.',
                    descAr:
                      'تحصل كل منشأة على صفحة رئيسية مستقلة وخريطة مواقع ونموذج طلب عرض سعر خاص بعملائها.',
                  },
                  {
                    num: '02.',
                    titleEn: 'Two-Color Brand & Dark/Light UI',
                    titleAr: 'هوية متناسقة ومظهر داكن وفاتح',
                    descEn:
                      'Clean two-color corporate identity with crisp Dark and Light modes across EEMP and tenant portals.',
                    descAr:
                      'هوية مؤسسية متناسقة بلونين مع مظهر داكن وفاتح عالي الوضوح عبر المنصة وبوابات المنشآت.',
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
                ].map((cap) => (
                  <div
                    key={cap.num}
                    className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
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
                ))}
              </div>
            </div>

            {/* Live Tenant Cards — Visit Tenant Home & Request Offer */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {productions.map((prod) => {
                const brand = brandsBySlug[prod.slug];
                const host = prod.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                const tenantGfxCount = savedGraphics.filter((g) => g.tenantSlug === prod.slug).length;
                const hasMedia = Boolean(mediaPackagesBySlug[prod.slug]);

                return (
                  <div
                    key={prod.slug}
                    className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4"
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
                        {brand ? (isAr ? 'هوية جاهزة' : 'Brand ready') : isAr ? 'منصة نشطة' : 'Live tenant'}{' '}
                        · {hasMedia ? (isAr ? 'ميديا جاهزة' : 'Media kit') : isAr ? 'عروض مباشرة' : 'Direct offers'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenTenantHome(prod)}
                        className="w-full px-3 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
                      >
                        {isAr ? 'صفحة المنشأة وطلب عرض سعر' : 'Tenant Home & Price Offer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProduction(prod, 'studio')}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                      >
                        {!isAuthenticated && <Lock className="w-3 h-3 shrink-0 opacity-75" />}
                        <span>{isAr ? 'دخول مساحة عمل المنشأة' : 'Open Tenant Workspace'}</span>
                      </button>
                    </div>
                  </div>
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
                  {isAr ? 'باقات الاشتراك للشركات والوكالات' : 'Transparent Multi-Tenant SaaS Tiers'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {isAr
                    ? 'اختر الباقة المناسبة لحجم منشآتك وفريق التسويق'
                    : 'Choose the SaaS Capacity Built for Your Team'}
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

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {config.salesTiers.map((tier) => (
                <div
                  key={tier.id}
                  className={`eemp-light-card eemp-glass-surface p-7 rounded-2xl flex flex-col justify-between space-y-6 border ${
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
              ))}
            </div>

            {/* Clean Customer-Facing Engagement Choice Strip (Accounting & Domains moved inside Workspace) */}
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
                    ? 'سجّل كمنشأة لإدارة حملاتك بنفسك، أو اطلب عرض سعر مباشر من فريق EEMP كعميل مباشر بدون الحاجة لاشتراك SaaS.'
                    : 'Register as a SaaS tenant to operate your own end-to-end marketing suite, or request a direct price offer as a direct EEMP customer without a SaaS subscription.'}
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
          </section>
        )}

        {/* ==================================================================
            GLOBAL CONTACTS & INTERACTIVE GOOGLE MAPS LOCATIONS
        ================================================================== */}
        <section
          id="contacts-map"
          className="py-14 border-t border-slate-200 dark:border-slate-800"
        >
          <GoogleMapsContactsSection
            locations={locations}
            productions={productions}
            uiLang={uiLang}
            mode="landing"
          />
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
              {isAr ? 'صفحات المنشآت' : 'Tenant Home Pages'}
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
            className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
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
  );
};
