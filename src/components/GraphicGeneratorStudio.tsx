import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type { WorkProduction } from './ClientSwitcherBar';
import type { EempBrandSettings, TenantBrandIdentity } from '../types/enterpriseStudio';
import type {
  GeneratedGraphicAsset,
  GraphicFormatId,
  GraphicOverlayConfig,
  GraphicOverlayLayout,
  GraphicQuickSeed,
  GraphicStyleId,
} from '../types/graphicStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import {
  downloadDataUrlFile,
  getExportDimensionsForRatio,
  renderCompositedGraphicPng,
} from '../utils/graphicCanvasExport';
import { buildBrandLogoSvg, getBrandPaletteColors } from '../utils/brandDocExport';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';

function deriveClientMonogram(nameEn?: string, nameAr?: string): string {
  const raw = (nameEn || nameAr || '').trim();
  if (!raw) return '';
  const latinWords = raw
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (latinWords.length >= 2) {
    return latinWords
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  if (latinWords.length === 1) {
    return latinWords[0].slice(0, 3).toUpperCase();
  }
  const nonSpaceWords = raw.split(/\s+/).filter(Boolean);
  if (nonSpaceWords.length >= 2) {
    return nonSpaceWords
      .slice(0, 2)
      .map((w) => w[0])
      .join('');
  }
  return raw.replace(/\s+/g, '').slice(0, 2);
}

interface GraphicGeneratorStudioProps {
  production: WorkProduction;
  allProductions: ProductionProfile[];
  brandIdentity: TenantBrandIdentity | null;
  eempBrand: EempBrandSettings;
  savedGraphics: GeneratedGraphicAsset[];
  initialSeed?: GraphicQuickSeed | null;
  uiLang: UiLanguage;
  /** Hides the inner tenant dropdown so the top Active Client switcher is the single source of truth. */
  hideProductionStrip?: boolean;
  authHeaders?: Record<string, string>;
  onBillingRequired?: (message: string) => void;
  onSelectProduction: (prod: ProductionProfile) => void;
  onSaveGraphic: (asset: GeneratedGraphicAsset) => void;
  onDeleteGraphic: (assetId: string) => void;
  onConsumeSeed?: () => void;
  onAuditEvent?: (action: string, details: string, severity?: 'info' | 'warning' | 'critical') => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface FormatPreset {
  id: GraphicFormatId;
  labelEn: string;
  labelAr: string;
  aspectRatio: '1:1' | '4:5' | '9:16' | '16:9' | '3:4' | '4:3' | '21:9';
  dimsLabel: string;
  channelHintEn: string;
  channelHintAr: string;
}

interface StylePreset {
  id: GraphicStyleId;
  labelEn: string;
  labelAr: string;
  promptCue: string;
}

const FORMAT_PRESETS: FormatPreset[] = [
  {
    id: 'social_square',
    labelEn: 'Social Ad Square',
    labelAr: 'إعلان اجتماعي مربع',
    aspectRatio: '1:1',
    dimsLabel: '1080×1080',
    channelHintEn: 'Instagram · X · LinkedIn Feed',
    channelHintAr: 'إنستغرام · إكس · لينكدإن',
  },
  {
    id: 'ig_portrait',
    labelEn: 'Editorial Portrait',
    labelAr: 'بوستر بورتريه',
    aspectRatio: '4:5',
    dimsLabel: '1080×1350',
    channelHintEn: 'Meta & Instagram Feed',
    channelHintAr: 'تغذية ميتا وإنستغرام',
  },
  {
    id: 'story_reel',
    labelEn: 'Story & Reel Cover',
    labelAr: 'غلاف ستوري وريلز',
    aspectRatio: '9:16',
    dimsLabel: '1080×1920',
    channelHintEn: 'TikTok · Reels · WhatsApp Status',
    channelHintAr: 'تيك توك · ريلز · حالة واتساب',
  },
  {
    id: 'web_hero',
    labelEn: 'Web & LinkedIn Hero',
    labelAr: 'بانر موقع ولينكدإن',
    aspectRatio: '16:9',
    dimsLabel: '1600×900',
    channelHintEn: 'Landing Hero · Pitch Cover',
    channelHintAr: 'واجهة الموقع · غلاف العرض',
  },
  {
    id: 'print_poster',
    labelEn: 'Campaign Poster',
    labelAr: 'ملصق حملة طباعي',
    aspectRatio: '3:4',
    dimsLabel: '1200×1600',
    channelHintEn: 'Print Flyer · Exhibition Banner',
    channelHintAr: 'بوستر طباعي · لافتة معرض',
  },
  {
    id: 'product_showcase',
    labelEn: 'Product Showcase',
    labelAr: 'عرض منتج إعلاني',
    aspectRatio: '4:3',
    dimsLabel: '1440×1080',
    channelHintEn: 'Catalog Card · Case Study',
    channelHintAr: 'بطاقة كتالوج · دراسة حالة',
  },
  {
    id: 'widescreen_billboard',
    labelEn: 'Wide Billboard',
    labelAr: 'لوحة عرض بانورامية',
    aspectRatio: '21:9',
    dimsLabel: '1890×810',
    channelHintEn: 'Header Strip · Outdoor Display',
    channelHintAr: 'بانر عريض · شاشة خارجية',
  },
  {
    id: 'video_thumbnail',
    labelEn: 'Video Thumbnail',
    labelAr: 'صورة مصغرة للفيديو',
    aspectRatio: '16:9',
    dimsLabel: '1600×900',
    channelHintEn: 'YouTube · Academy Lesson',
    channelHintAr: 'يوتيوب · درس أكاديمية',
  },
];

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'architectural_editorial',
    labelEn: 'Architectural Editorial',
    labelAr: 'تحريري معماري',
    promptCue:
      'clean architectural photography, sunlit glass and natural stone geometry, refined editorial depth, balanced negative space for typography, no text',
  },
  {
    id: 'luxury_product',
    labelEn: 'Luxury Product Podium',
    labelAr: 'عرض منتجات فاخر',
    promptCue:
      'commercial studio product photography on honed travertine and brushed dark bronze podium, crisp softbox rim lighting, dramatic sculptural shadows, 8k quality, no text',
  },
  {
    id: 'swiss_geometric',
    labelEn: 'Swiss Geometric Grid',
    labelAr: 'هندسي سويسري حديث',
    promptCue:
      'modernist Swiss graphic art composition, tactile matte paper textures, bold balanced geometric forms, minimalist studio overhead lighting, no text or letters',
  },
  {
    id: 'isometric_minimal',
    labelEn: 'Isometric 3D Minimal',
    labelAr: 'ثلاثي أبعاد هندسي',
    promptCue:
      'sleek architectural isometric 3D studio render, matte ceramic and anodized aluminum materials, subtle rim lighting, refined neutral studio backdrop, no text',
  },
  {
    id: 'gulf_heritage_modern',
    labelEn: 'Modern Gulf Luxury',
    labelAr: 'خليجي معاصر فاخر',
    promptCue:
      'contemporary Arabian luxury editorial design, warm sandstone and deep emerald-slate accents, architectural arches and golden hour directional light, 8k quality, no text',
  },
  {
    id: 'documentary_contrast',
    labelEn: 'High-Contrast Editorial',
    labelAr: 'توثيقي عالي التباين',
    promptCue:
      'Leica 35mm documentary editorial photography, dramatic natural window shadows, rich authentic textures, muted cinematic color grading, clean composition, no text',
  },
  {
    id: 'saas_tech_clean',
    labelEn: 'Enterprise SaaS Minimal',
    labelAr: 'تقني مؤسسي نظيف',
    promptCue:
      'minimalist executive workspace and sleek metallic industrial glass forms, crisp studio lighting, refined cool slate and deep teal atmosphere, ultra-clean composition, no text',
  },
  {
    id: 'warm_matte_packaging',
    labelEn: 'Matte Packaging & Print',
    labelAr: 'تغليف ومطبوعات فاخرة',
    promptCue:
      'overhead flat-lay photography of tactile embossed linen boxes, stationery, and matte packaging on travertine stone, soft natural daylight shadows, no gibberish text',
  },
];

const ASPECT_CLASS_MAP: Record<FormatPreset['aspectRatio'], string> = {
  '1:1': 'aspect-square max-w-[520px]',
  '4:5': 'aspect-[4/5] max-w-[440px]',
  '9:16': 'aspect-[9/16] max-w-[340px]',
  '16:9': 'aspect-video max-w-[680px]',
  '3:4': 'aspect-[3/4] max-w-[440px]',
  '4:3': 'aspect-[4/3] max-w-[580px]',
  '21:9': 'aspect-[21/9] max-w-[740px]',
};

export const GraphicGeneratorStudio: React.FC<GraphicGeneratorStudioProps> = ({
  production,
  allProductions,
  brandIdentity,
  eempBrand,
  savedGraphics,
  initialSeed,
  uiLang,
  hideProductionStrip = false,
  authHeaders,
  onBillingRequired,
  onSelectProduction,
  onSaveGraphic,
  onDeleteGraphic,
  onConsumeSeed,
  onAuditEvent,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const actionFeedback = useActionFeedback();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastClientContextRef = useRef<string>(production.auditKey || production.slug);

  const brandColors = useMemo(() => {
    const palette = brandIdentity ? getBrandPaletteColors(brandIdentity) : null;
    const primary =
      palette?.primary || production.themeColor || eempBrand.primaryColorHex || '#0f766e';
    const secondary = palette?.secondary || eempBrand.secondaryColorHex || '#0f172a';
    const shortCode =
      brandIdentity?.monogram?.trim() ||
      deriveClientMonogram(production.nameEn, production.nameAr) ||
      (!hideProductionStrip ? eempBrand.shortCode : '') ||
      'BR';
    const logoUrl = brandIdentity?.svgInnerElements
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildBrandLogoSvg(brandIdentity))}`
      : !hideProductionStrip && eempBrand.customLogoDataUrl
      ? eempBrand.customLogoDataUrl
      : undefined;
    return {
      primary,
      secondary,
      shortCode,
      logoUrl,
      displayNameEn: production.nameEn || eempBrand.brandNameEn,
      displayNameAr: production.nameAr || eempBrand.brandNameAr,
    };
  }, [brandIdentity, eempBrand, production, hideProductionStrip]);

  const buildDefaultBrief = (prod: WorkProduction) => {
    const markets = prod.targetMarkets?.length ? ` targeting ${prod.targetMarkets.slice(0, 4).join(', ')}` : '';
    const tonePart = [prod.tone, prod.notes].filter(Boolean).join(' · ');
    return `Executive bilingual campaign visual for ${prod.nameEn}${prod.sectorEn ? ` (${prod.sectorEn})` : ''}${markets}.${tonePart ? ` Direction: ${tonePart}` : ''}`;
  };

  const buildDefaultArtPrompt = (prod: WorkProduction, primaryHex: string) => {
    const toneCue = prod.tone ? `, ${prod.tone} mood` : '';
    return `Architectural editorial studio visual for ${prod.nameEn}${prod.sectorEn ? ` (${prod.sectorEn})` : ''}, refined composition with brand accent ${primaryHex}${toneCue}, crisp directional daylight, generous clean negative space for typography, 8k commercial photography, no text`;
  };

  const [formatId, setFormatId] = useState<GraphicFormatId>('social_square');
  const [styleId, setStyleId] = useState<GraphicStyleId>('architectural_editorial');
  const [quality, setQuality] = useState<'standard' | 'pro' | 'pro_2k'>('pro');
  const [designTitle, setDesignTitle] = useState<string>(
    `${production.nameEn} Campaign Key Visual`
  );
  const [brief, setBrief] = useState<string>(() => buildDefaultBrief(production));
  const [artPrompt, setArtPrompt] = useState<string>(() =>
    buildDefaultArtPrompt(production, brandColors.primary)
  );
  const [currentImageUrl, setCurrentImageUrl] = useState<string>('');
  const [lastModel, setLastModel] = useState<string>('gemini-nano-banana-3');
  const [lastResolution, setLastResolution] = useState<'standard' | '1K' | '2K'>('1K');

  const [overlay, setOverlay] = useState<GraphicOverlayConfig>({
    enabled: true,
    language: uiLang,
    layout: 'bottom_editorial',
    kickerEn: `${production.sectorEn || 'Brand Campaign'}`,
    kickerAr: `${production.sectorAr || 'حملة العلامة التجارية'}`,
    headlineEn: `Grow with ${production.nameEn}`,
    headlineAr: `نمّ أعمالك مع ${production.nameAr}`,
    ctaEn: 'Explore Now',
    ctaAr: 'اكتشف الآن',
    showBrandMark: true,
    scrimOpacity: 0.65,
    accentHex: brandColors.primary,
  });

  const [remixInstruction, setRemixInstruction] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRemixing, setIsRemixing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryFormatFilter, setLibraryFormatFilter] = useState<'all' | GraphicFormatId>('all');

  const activeFormat = useMemo(
    () => FORMAT_PRESETS.find((f) => f.id === formatId) || FORMAT_PRESETS[0],
    [formatId]
  );
  const activeStyle = useMemo(
    () => STYLE_PRESETS.find((s) => s.id === styleId) || STYLE_PRESETS[0],
    [styleId]
  );

  const clientContextKey = production.auditKey || production.slug;
  const targetMarketsKey = (production.targetMarkets || []).join(',');

  // Sync accent color, brief, art prompt & overlay copy when switching active client or client brief
  useEffect(() => {
    const clientSwitched = lastClientContextRef.current !== clientContextKey;
    if (clientSwitched) {
      lastClientContextRef.current = clientContextKey;
      setCurrentImageUrl('');
    }
    if (!initialSeed) {
      setDesignTitle(`${production.nameEn} Campaign Key Visual`);
      setBrief(buildDefaultBrief(production));
      setArtPrompt(buildDefaultArtPrompt(production, brandColors.primary));
      setOverlay((prev) => ({
        ...prev,
        kickerEn: production.sectorEn || 'Brand Campaign',
        kickerAr: production.sectorAr || 'حملة العلامة التجارية',
        headlineEn: `Grow with ${production.nameEn}`,
        headlineAr: `نمّ أعمالك مع ${production.nameAr}`,
        accentHex: brandColors.primary,
      }));
    } else {
      setOverlay((prev) => ({
        ...prev,
        accentHex: brandColors.primary,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    clientContextKey,
    production.nameEn,
    production.nameAr,
    production.sectorEn,
    production.sectorAr,
    production.tone,
    production.notes,
    targetMarketsKey,
    brandColors.primary,
  ]);

  // Apply quick seed from Landing Page AI Showcase if provided
  useEffect(() => {
    if (!initialSeed) return;
    setDesignTitle(initialSeed.title);
    setBrief(initialSeed.brief);
    setArtPrompt(initialSeed.prompt);
    setFormatId(initialSeed.formatId);
    setStyleId(initialSeed.styleId);
    setOverlay((prev) => ({
      ...prev,
      enabled: true,
      kickerEn: initialSeed.kickerEn,
      kickerAr: initialSeed.kickerAr,
      headlineEn: initialSeed.headlineEn,
      headlineAr: initialSeed.headlineAr,
      ctaEn: initialSeed.ctaEn,
      ctaAr: initialSeed.ctaAr,
    }));
    onConsumeSeed?.();
  }, [initialSeed, onConsumeSeed]);

  const tenantGraphics = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return savedGraphics
      .filter((g) => g.tenantSlug === production.slug)
      .filter((g) => (libraryFormatFilter === 'all' ? true : g.formatId === libraryFormatFilter))
      .filter((g) =>
        q
          ? g.title.toLowerCase().includes(q) ||
            g.brief.toLowerCase().includes(q) ||
            g.overlay.headlineEn.toLowerCase().includes(q) ||
            g.overlay.headlineAr.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [savedGraphics, production.slug, libraryFormatFilter, librarySearch]);

  const handleEnhanceBrief = async () => {
    if (!brief.trim()) {
      onNotify(
        'error',
        isAr ? 'يرجى كتابة فكرة التصميم أولاً.' : 'Please enter a short design brief first.'
      );
      return;
    }
    setIsEnhancing(true);
    try {
      const res = await fetch('/api/ai/enhance-graphic-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          brief: brief.trim(),
          formatLabel: `${activeFormat.labelEn} (${activeFormat.aspectRatio})`,
          styleLabel: `${activeStyle.labelEn} — ${activeStyle.promptCue}`,
          brandNameEn: brandColors.displayNameEn,
          brandNameAr: brandColors.displayNameAr,
          primaryHex: brandColors.primary,
          secondaryHex: brandColors.secondary,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'صياغة التوجيه الفني AI' : 'AI Art Direction Brief', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'Art direction enhancement failed.', isAr));
      }

      if (data.title) setDesignTitle(data.title);
      if (data.artDirectionPrompt) setArtPrompt(data.artDirectionPrompt);
      setOverlay((prev) => ({
        ...prev,
        kickerEn: data.kickerEn || prev.kickerEn,
        kickerAr: data.kickerAr || prev.kickerAr,
        headlineEn: data.headlineEn || prev.headlineEn,
        headlineAr: data.headlineAr || prev.headlineAr,
        ctaEn: data.ctaEn || prev.ctaEn,
        ctaAr: data.ctaAr || prev.ctaAr,
      }));
      onNotify(
        'success',
        isAr
          ? 'تم صياغة التوجيه الفني والنصوص الإعلانية ثنائية اللغة بنجاح.'
          : 'Art direction prompt and bilingual overlay copy crafted.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Enhancement failed.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleGenerateGraphic = async () => {
    const composedPrompt = [
      artPrompt.trim() || brief.trim(),
      `Style direction: ${activeStyle.promptCue}.`,
      `Brand palette harmony: ${brandColors.primary} and ${brandColors.secondary}.`,
      'Leave clean balanced negative space for overlaid typography. Do not render embedded text or watermarks.',
    ]
      .filter(Boolean)
      .join(' ');

    if (composedPrompt.length < 10) {
      onNotify(
        'error',
        isAr ? 'يرجى إدخال وصف بصري واضح للتصميم.' : 'Please provide a clear visual prompt.'
      );
      return;
    }

    setIsGenerating(true);
    const loadId = actionFeedback.showLoading(
      `Generating ${quality.toUpperCase()} AI Graphic…`,
      `جاري توليد التصميم الجرافيكي (${quality.toUpperCase()})…`,
      {
        mode: 'overlay',
        detailEn: `${activeFormat.labelEn} (${activeFormat.dimsLabel})`,
        detailAr: `${activeFormat.labelAr} (${activeFormat.dimsLabel})`,
      }
    );
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          prompt: composedPrompt.slice(0, 1800),
          aspectRatio: activeFormat.aspectRatio,
          quality,
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد التصميم الجرافيكي AI' : 'AI Graphic Generation', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const errMsg = extractApiErrorMessage(data, 'Graphic generation failed.', isAr);
        actionFeedback.showError(errMsg, errMsg, handleGenerateGraphic);
        throw new Error(errMsg);
      }
      actionFeedback.showSuccess('AI Graphic generated & saved to gallery', 'تم توليد التصميم وحفظه في المعرض');

      setCurrentImageUrl(data.imageDataUrl);
      setLastModel(data.model || (quality === 'standard' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-3'));
      setLastResolution(data.resolution || (quality === 'pro_2k' ? '2K' : quality === 'pro' ? '1K' : 'standard'));

      const newAsset: GeneratedGraphicAsset = {
        id: `gfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: production.slug,
        title: designTitle.trim() || `${production.nameEn} Visual`,
        formatId,
        aspectRatio: activeFormat.aspectRatio,
        styleId,
        prompt: composedPrompt,
        brief: brief.trim(),
        imageDataUrl: data.imageDataUrl,
        model: data.model || 'gemini-nano-banana-3',
        resolution: data.resolution || '1K',
        overlay: { ...overlay },
        createdAtMs: Date.now(),
      };
      onSaveGraphic(newAsset);
      onAuditEvent?.(
        'graphic_studio.generated',
        `Generated ${activeFormat.labelEn} (${activeFormat.aspectRatio}) graphic for tenant ${production.slug}.`
      );
      onNotify(
        'success',
        isAr
          ? hideProductionStrip
            ? 'تم توليد التصميم وحفظه في مكتبة العميل.'
            : 'تم توليد التصميم وحفظه في مكتبة المنشأة.'
          : hideProductionStrip
          ? 'Graphic generated and saved to client library.'
          : 'Graphic generated and saved to tenant library.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Graphic generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRemixGraphic = async () => {
    if (!currentImageUrl) {
      onNotify(
        'error',
        isAr
          ? 'ولّد تصميماً أو ارفع صورة أولاً قبل التعديل بالذكاء الاصطناعي.'
          : 'Generate or upload an artwork first before running an AI remix.'
      );
      return;
    }
    if (!remixInstruction.trim() || remixInstruction.trim().length < 4) {
      onNotify(
        'error',
        isAr ? 'اكتب تعديلك البصري المطلوب أولاً.' : 'Describe the visual change you want.'
      );
      return;
    }

    setIsRemixing(true);
    try {
      const res = await fetch('/api/ai/edit-graphic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          imageDataUrl: currentImageUrl,
          instruction: remixInstruction.trim(),
          aspectRatio: activeFormat.aspectRatio,
          quality,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'تعديل التصميم بالذكاء الاصطناعي' : 'AI Graphic Remix', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'AI graphic remix failed.', isAr));
      }

      setCurrentImageUrl(data.imageDataUrl);
      setLastModel(data.model || lastModel);
      setLastResolution(data.resolution || lastResolution);
      setRemixInstruction('');

      onSaveGraphic({
        id: `gfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: production.slug,
        title: `${designTitle.trim() || 'Visual'} (Remix)`,
        formatId,
        aspectRatio: activeFormat.aspectRatio,
        styleId,
        prompt: `${artPrompt}\nRemix: ${remixInstruction.trim()}`,
        brief: brief.trim(),
        imageDataUrl: data.imageDataUrl,
        model: data.model || lastModel,
        resolution: data.resolution || lastResolution,
        overlay: { ...overlay },
        createdAtMs: Date.now(),
      });
      onAuditEvent?.(
        'graphic_studio.remixed',
        `AI-remixed graphic for tenant ${production.slug}: "${remixInstruction.trim().slice(0, 60)}"`
      );
      onNotify(
        'success',
        isAr ? 'تم تطبيق التعديل البصري وحفظ النسخة الجديدة.' : 'AI remix applied and saved.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI remix failed.');
    } finally {
      setIsRemixing(false);
    }
  };

  const handleUploadBaseArtwork = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify(
        'error',
        isAr ? 'يُسمح فقط بصور PNG أو JPG أو WebP.' : 'Only PNG, JPEG, or WebP files are allowed.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify(
        'error',
        isAr ? 'الحد الأقصى لحجم الصورة هو 5 ميجابايت.' : 'Image size must be 5MB or less.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCurrentImageUrl(reader.result);
        onNotify(
          'success',
          isAr ? 'تم تحميل الصورة في لوحة التصميم.' : 'Base artwork loaded into canvas.'
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCurrentSnapshot = () => {
    const asset: GeneratedGraphicAsset = {
      id: `gfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tenantSlug: production.slug,
      title: designTitle.trim() || `${production.nameEn} Graphic`,
      formatId,
      aspectRatio: activeFormat.aspectRatio,
      styleId,
      prompt: artPrompt.trim(),
      brief: brief.trim(),
      imageDataUrl: currentImageUrl,
      model: currentImageUrl ? lastModel : 'client-brand-canvas',
      resolution: lastResolution,
      overlay: { ...overlay },
      createdAtMs: Date.now(),
    };
    onSaveGraphic(asset);
    onNotify(
      'success',
      isAr
        ? hideProductionStrip
          ? 'تم حفظ التصميم في مكتبة العميل.'
          : 'تم حفظ التصميم في مكتبة المنشأة.'
        : hideProductionStrip
        ? 'Design snapshot saved to client library.'
        : 'Design snapshot saved to tenant library.'
    );
  };

  const handleDownloadComposited = async (includeOverlay: boolean) => {
    setIsExporting(true);
    try {
      const dataUrl = await renderCompositedGraphicPng({
        imageDataUrl: currentImageUrl,
        aspectRatio: activeFormat.aspectRatio,
        overlay: includeOverlay ? overlay : { ...overlay, enabled: false },
        brandShortCode: brandColors.shortCode,
        brandDisplayName:
          overlay.language === 'ar' ? brandColors.displayNameAr : brandColors.displayNameEn,
        brandLogoUrl: brandColors.logoUrl,
        primaryHex: brandColors.primary,
        secondaryHex: brandColors.secondary,
      });
      const safeSlug = (designTitle || production.nameEn || production.slug)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 42);
      const dims = getExportDimensionsForRatio(activeFormat.aspectRatio);
      downloadDataUrlFile(
        dataUrl,
        `${safeSlug || 'graphic'}-${dims.width}x${dims.height}${
          includeOverlay ? '-composited' : '-clean'
        }.png`
      );
      onNotify(
        'success',
        isAr
          ? `تم تصدير التصميم بدقة ${dims.width}×${dims.height} بصيغة PNG.`
          : `Exported ${dims.width}×${dims.height} PNG graphic.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoadFromLibrary = (asset: GeneratedGraphicAsset) => {
    setDesignTitle(asset.title);
    setFormatId(asset.formatId);
    setStyleId(asset.styleId);
    setBrief(asset.brief);
    setArtPrompt(asset.prompt);
    setCurrentImageUrl(asset.imageDataUrl);
    setLastModel(asset.model);
    setLastResolution(asset.resolution);
    setOverlay(asset.overlay);
    onNotify(
      'success',
      isAr ? `تم تحميل "${asset.title}" في اللوحة.` : `Loaded "${asset.title}" into canvas.`
    );
  };

  const overlayIsAr = overlay.language === 'ar';
  const activeKicker = overlayIsAr ? overlay.kickerAr : overlay.kickerEn;
  const activeHeadline = overlayIsAr ? overlay.headlineAr : overlay.headlineEn;
  const activeCta = overlayIsAr ? overlay.ctaAr : overlay.ctaEn;
  const activeDims = getExportDimensionsForRatio(activeFormat.aspectRatio);

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr
                ? `مولد الجرافيك بالذكاء الاصطناعي · ${production.nameAr}`
                : `AI Graphic Generator & Poster Compositor · ${production.nameEn}`}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {isAr
                ? 'استوديو تصميم الجرافيك والإعلانات البصرية'
                : 'Graphic Design & Campaign Visual Studio'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {isAr
                ? 'أنشئ بوسترات احترافية، وبانرات إعلانية، وأغلفة ريلز بدقة تصل إلى 2K مع محرر نصوص عربي/إنجليزي مدمج وهوية العميل وتصدير PNG فوري.'
                : 'Generate 1K/2K campaign posters, social ad visuals, and web heroes with AI art direction, live bilingual typography compositing, and high-res PNG export.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!hideProductionStrip && (
              <select
                value={production.slug}
                onChange={(e) => {
                  const found = allProductions.find((p) => p.slug === e.target.value);
                  if (found) onSelectProduction(found);
                }}
                aria-label={isAr ? 'اختر المنشأة' : 'Select tenant'}
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
              >
                {allProductions.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {isAr ? p.nameAr : p.nameEn}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleSaveCurrentSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ للعميل' : 'Save to Client'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadComposited(true)}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {isAr
                  ? `تصدير PNG (${activeDims.width}×${activeDims.height})`
                  : `Export PNG (${activeDims.width}×${activeDims.height})`}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Main 12-Col Creative Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (4 cols): Art Direction, Format & AI Generator Controls */}
        <section className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Format Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? '1. مقاس ونوع التصميم' : '1. Canvas Format & Ratio'}
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {activeFormat.aspectRatio} · {activeFormat.dimsLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FORMAT_PRESETS.map((preset) => {
                const active = preset.id === formatId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setFormatId(preset.id)}
                    className={`text-start p-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/50 text-teal-950 dark:text-teal-100'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold truncate">
                        {isAr ? preset.labelAr : preset.labelEn}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
                        {preset.aspectRatio}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {isAr ? preset.channelHintAr : preset.channelHintEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Art Direction Styles */}
          <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? '2. الأسلوب الفني والتصميمي' : '2. Art Direction Style'}
            </h2>
            <div className="grid grid-cols-2 gap-1.5">
              {STYLE_PRESETS.map((style) => {
                const active = style.id === styleId;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setStyleId(style.id)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-start truncate transition-colors ${
                      active
                        ? 'border-slate-900 dark:border-teal-600 bg-slate-900 dark:bg-teal-700 text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isAr ? style.labelAr : style.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brief + AI Art Director */}
          <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? '3. فكرة التصميم والموجّه البصري' : '3. Concept Brief & Prompt'}
              </h2>
              <button
                type="button"
                onClick={handleEnhanceBrief}
                disabled={isEnhancing}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:text-teal-800 dark:hover:text-teal-200 disabled:opacity-50 whitespace-nowrap"
              >
                {isEnhancing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'تحسين بالتوجيه الفني' : 'AI Art Director'}</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'عنوان التصميم' : 'Design Title'}
              </label>
              <input
                type="text"
                value={designTitle}
                onChange={(e) => setDesignTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'فكرة الحملة (عربي أو إنجليزي)' : 'Campaign Concept Brief'}
              </label>
              <textarea
                rows={2}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: إعلان إطلاق باقة إدارة الشركات الجديدة في الرياض بتصميم معماري فاخر...'
                    : 'e.g., Launch visual for enterprise SaaS offer in Riyadh with warm architectural lighting...'
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'الموجّه البصري الدقيق للتوليد' : 'Visual Art Direction Prompt'}
              </label>
              <textarea
                rows={3}
                value={artPrompt}
                onChange={(e) => setArtPrompt(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            {/* Quality Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {isAr ? 'محرك التوليد والدقة' : 'Generation Engine & Resolution'}
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'standard', label: isAr ? 'سريع' : 'Fast Std' },
                    { id: 'pro', label: 'Pro 1K' },
                    { id: 'pro_2k', label: 'Pro 2K' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuality(q.id)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      quality === q.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Generate & Upload Actions */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleGenerateGraphic}
                disabled={isGenerating}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {isGenerating
                    ? isAr
                      ? 'جاري توليد التصميم...'
                      : 'Generating Graphic...'
                    : isAr
                    ? 'توليد جرافيك بالذكاء الاصطناعي'
                    : 'Generate AI Graphic'}
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleUploadBaseArtwork}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={isAr ? 'رفع صورة خلفية' : 'Upload base image'}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0"
              >
                <Upload className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* CENTER + RIGHT (8 cols): Live Canvas Preview + Overlay Compositor + AI Remix */}
        <div className="xl:col-span-8 space-y-6">
          {/* Interactive Artboard Canvas */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Layers className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'لوحة التصميم المباشرة' : 'Live Design Artboard'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {activeDims.width}×{activeDims.height}px
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentImageUrl ? lastModel : isAr ? 'قالب تدرج الهوية' : 'Brand Gradient Canvas'}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadComposited(false)}
                  disabled={isExporting || !currentImageUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{isAr ? 'صورة بدون نص' : 'Clean Artwork'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadComposited(true)}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تحميل مع النص' : 'Download Final PNG'}</span>
                </button>
              </div>
            </div>

            {/* Artboard Stage */}
            <div className="p-6 sm:p-8 bg-slate-100/80 dark:bg-slate-950/70 flex items-center justify-center min-h-[420px]">
              <div
                dir={overlayIsAr ? 'rtl' : 'ltr'}
                className={`relative w-full ${ASPECT_CLASS_MAP[activeFormat.aspectRatio]} rounded-xl overflow-hidden shadow-lg border border-slate-300/60 dark:border-slate-700/80 select-none`}
                style={{
                  background: currentImageUrl
                    ? '#0f172a'
                    : `linear-gradient(135deg, ${brandColors.secondary} 0%, ${brandColors.primary} 100%)`,
                }}
              >
                {currentImageUrl && (
                  <img
                    src={currentImageUrl}
                    alt={designTitle}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}

                {/* Live Loading Curtain */}
                {(isGenerating || isRemixing) && (
                  <div className="absolute inset-0 z-20 bg-slate-950/70 backdrop-blur-xs flex flex-col items-center justify-center gap-3 text-white p-6 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-teal-300" />
                    <p className="text-sm font-semibold">
                      {isRemixing
                        ? isAr
                          ? 'جاري تعديل الجرافيك بالذكاء الاصطناعي...'
                          : 'Remixing artwork with Gemini...'
                        : isAr
                        ? 'جاري إنتاج التصميم عالي الدقة...'
                        : 'Rendering high-resolution graphic...'}
                    </p>
                  </div>
                )}

                {/* Measured Contrast Scrim */}
                {overlay.enabled && (
                  <>
                    {overlay.layout === 'bottom_editorial' && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: `linear-gradient(to top, rgba(7,11,20,${Math.min(
                            0.95,
                            overlay.scrimOpacity + 0.14
                          )}) 0%, rgba(7,11,20,${overlay.scrimOpacity * 0.55}) 48%, rgba(7,11,20,0) 74%)`,
                        }}
                      />
                    )}
                    {overlay.layout === 'top_minimal' && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: `linear-gradient(to bottom, rgba(7,11,20,${Math.min(
                            0.94,
                            overlay.scrimOpacity + 0.12
                          )}) 0%, rgba(7,11,20,${overlay.scrimOpacity * 0.45}) 48%, rgba(7,11,20,0) 74%)`,
                        }}
                      />
                    )}
                    {overlay.layout === 'center_hero' && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          backgroundColor: `rgba(7,11,20,${overlay.scrimOpacity * 0.72})`,
                        }}
                      />
                    )}
                    {overlay.layout === 'split_band' && (
                      <div
                        className="absolute inset-x-0 bottom-0 h-[34%] pointer-events-none"
                        style={{
                          backgroundColor: `rgba(9,14,24,${Math.max(0.84, overlay.scrimOpacity)})`,
                          borderTop: `3px solid ${overlay.accentHex}`,
                        }}
                      />
                    )}

                    {/* Brand Watermark Lockup */}
                    {overlay.showBrandMark && (
                      <div className="absolute top-5 start-5 z-10 flex items-center gap-2">
                        {brandColors.logoUrl ? (
                          <img
                            src={brandColors.logoUrl}
                            alt={brandColors.displayNameEn}
                            className="w-7 h-7 rounded-md object-cover shrink-0 bg-white/10"
                          />
                        ) : (
                          <span
                            className="w-7 h-7 rounded-md text-white font-mono-tabular text-[10px] font-bold inline-flex items-center justify-center shrink-0"
                            style={{ backgroundColor: overlay.accentHex }}
                          >
                            {brandColors.shortCode}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-white/95 drop-shadow-xs truncate max-w-[200px]">
                          {overlayIsAr ? brandColors.displayNameAr : brandColors.displayNameEn}
                        </span>
                      </div>
                    )}

                    {/* Overlay Typography Block */}
                    <div
                      className={`absolute inset-0 z-10 p-6 sm:p-7 flex flex-col ${
                        overlay.layout === 'top_minimal'
                          ? 'justify-start pt-16'
                          : overlay.layout === 'center_hero'
                          ? 'justify-center items-center text-center'
                          : 'justify-end'
                      }`}
                    >
                      <div
                        className={`space-y-2 ${
                          overlay.layout === 'center_hero' ? 'max-w-[85%]' : 'max-w-[92%]'
                        }`}
                      >
                        {activeKicker && (
                          <p className="text-xs font-semibold text-slate-200 tracking-wide">
                            {activeKicker}
                          </p>
                        )}
                        {activeHeadline && (
                          <h3 className="text-xl sm:text-2xl font-bold text-white leading-tight text-balance">
                            {activeHeadline}
                          </h3>
                        )}
                        {activeCta && (
                          <div className="pt-2">
                            <span
                              className="inline-flex items-center px-4 py-1.5 rounded-md text-xs font-semibold text-white"
                              style={{ backgroundColor: overlay.accentHex }}
                            >
                              {activeCta}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* AI Visual Remix Bar */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex items-center gap-2 flex-1">
                <RefreshCw className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={remixInstruction}
                  onChange={(e) => setRemixInstruction(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleRemixGraphic();
                    }
                  }}
                  placeholder={
                    isAr
                      ? 'عدّل الصورة بالذكاء الاصطناعي (مثال: حوّل الإضاءة إلى الغروب الذهبي مع ظلال معمارية)...'
                      : 'AI Visual Remix (e.g., Shift lighting to warm golden hour with deeper emerald shadows)...'
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleRemixGraphic}
                disabled={isRemixing || !currentImageUrl}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isRemixing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'تعديل بالذكاء الاصطناعي' : 'AI Remix'}</span>
              </button>
            </div>
          </section>

          {/* Typography & Brand Overlay Compositor Controls */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'محرر النصوص والعلامة التجارية فوق التصميم' : 'Live Typography & Brand Overlay'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.enabled}
                    onChange={(e) => setOverlay((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>{isAr ? 'تفعيل النصوص' : 'Show Overlay'}</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.showBrandMark}
                    onChange={(e) =>
                      setOverlay((prev) => ({ ...prev, showBrandMark: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>{isAr ? 'شعار العلامة' : 'Brand Mark'}</span>
                </label>

                <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(['en', 'ar'] as const).map((lng) => (
                    <button
                      key={lng}
                      type="button"
                      onClick={() => setOverlay((prev) => ({ ...prev, language: lng }))}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                        overlay.language === lng
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {lng === 'ar' ? 'العربية' : 'EN'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {overlay.enabled && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                {/* Layout Template + Scrim + Color */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {isAr ? 'تخطيط النص' : 'Composition Layout'}
                    </label>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'bottom_editorial', en: 'Bottom', ar: 'سفلي' },
                          { id: 'center_hero', en: 'Center', ar: 'وسطي' },
                          { id: 'top_minimal', en: 'Top', ar: 'علوي' },
                          { id: 'split_band', en: 'Split Bar', ar: 'شريط سفلي' },
                        ] as { id: GraphicOverlayLayout; en: string; ar: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOverlay((prev) => ({ ...prev, layout: opt.id }))}
                          className={`px-2 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                            overlay.layout === opt.id
                              ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {isAr ? opt.ar : opt.en}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Sliders className="w-3 h-3" />
                        {isAr ? 'تعتيم الخلفية للتباين' : 'Contrast Scrim'}
                      </span>
                      <span className="font-mono-tabular">
                        {Math.round(overlay.scrimOpacity * 100)}%
                      </span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={0.9}
                      step={0.05}
                      value={overlay.scrimOpacity}
                      onChange={(e) =>
                        setOverlay((prev) => ({ ...prev, scrimOpacity: Number(e.target.value) }))
                      }
                      className="w-full accent-teal-700"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      <Palette className="w-3 h-3" />
                      <span>{isAr ? 'لون زر الدعوة والشعار' : 'Accent Color'}</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={overlay.accentHex}
                        onChange={(e) =>
                          setOverlay((prev) => ({ ...prev, accentHex: e.target.value }))
                        }
                        className="w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer"
                      />
                      <input
                        type="text"
                        value={overlay.accentHex}
                        onChange={(e) =>
                          setOverlay((prev) => ({ ...prev, accentHex: e.target.value }))
                        }
                        className="flex-1 px-2.5 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {/* Editable Text Inputs */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {overlayIsAr ? 'السطر التمهيدي (عربي)' : 'Kicker Line (EN)'}
                    </label>
                    <input
                      type="text"
                      dir={overlayIsAr ? 'rtl' : 'ltr'}
                      value={overlayIsAr ? overlay.kickerAr : overlay.kickerEn}
                      onChange={(e) =>
                        setOverlay((prev) =>
                          overlayIsAr
                            ? { ...prev, kickerAr: e.target.value }
                            : { ...prev, kickerEn: e.target.value }
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {overlayIsAr ? 'العنوان الرئيسي (عربي)' : 'Primary Headline (EN)'}
                    </label>
                    <input
                      type="text"
                      dir={overlayIsAr ? 'rtl' : 'ltr'}
                      value={overlayIsAr ? overlay.headlineAr : overlay.headlineEn}
                      onChange={(e) =>
                        setOverlay((prev) =>
                          overlayIsAr
                            ? { ...prev, headlineAr: e.target.value }
                            : { ...prev, headlineEn: e.target.value }
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {overlayIsAr ? 'زر الدعوة للإجراء (عربي)' : 'CTA Label (EN)'}
                    </label>
                    <input
                      type="text"
                      dir={overlayIsAr ? 'rtl' : 'ltr'}
                      value={overlayIsAr ? overlay.ctaAr : overlay.ctaEn}
                      onChange={(e) =>
                        setOverlay((prev) =>
                          overlayIsAr
                            ? { ...prev, ctaAr: e.target.value }
                            : { ...prev, ctaEn: e.target.value }
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Tenant Saved Graphic Library */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAr
                ? `مكتبة تصاميم ${production.nameAr}`
                : `${production.nameEn} Graphic Library`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {tenantGraphics.length}{' '}
              {isAr
                ? hideProductionStrip
                  ? 'تصاميم محفوظة لهذا العميل'
                  : 'تصاميم محفوظة لهذه المنشأة'
                : hideProductionStrip
                ? 'saved assets isolated to this client'
                : 'saved assets isolated to this tenant'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder={isAr ? 'ابحث في التصاميم...' : 'Search graphics...'}
                className="ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 w-48"
              />
            </div>

            <select
              value={libraryFormatFilter}
              onChange={(e) => setLibraryFormatFilter(e.target.value as 'all' | GraphicFormatId)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="all">{isAr ? 'كل المقاسات' : 'All Formats'}</option>
              {FORMAT_PRESETS.map((f) => (
                <option key={f.id} value={f.id}>
                  {isAr ? f.labelAr : f.labelEn} ({f.aspectRatio})
                </option>
              ))}
            </select>
          </div>
        </div>

        {tenantGraphics.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
            <ImageIcon className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr
                ? hideProductionStrip
                  ? 'لا توجد تصاميم محفوظة بعد لهذا العميل'
                  : 'لا توجد تصاميم محفوظة بعد لهذه المنشأة'
                : hideProductionStrip
                ? 'No saved graphics for this client yet'
                : 'No saved graphics for this tenant yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isAr
                ? 'اضغط على "توليد جرافيك بالذكاء الاصطناعي" في الأعلى لإنشاء أول تصميم وحفظه تلقائياً هنا.'
                : hideProductionStrip
                ? 'Click Generate AI Graphic above to create your first campaign poster or banner and store it in this client library.'
                : 'Click Generate AI Graphic above to create your first campaign poster or banner and store it in this tenant library.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {tenantGraphics.map((asset) => (
              <div
                key={asset.id}
                className="group border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/50 dark:bg-slate-950/40 flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => handleLoadFromLibrary(asset)}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900 text-start"
                >
                  {asset.imageDataUrl ? (
                    <img
                      src={asset.imageDataUrl}
                      alt={asset.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center text-white text-xs font-semibold"
                      style={{
                        background: `linear-gradient(135deg, ${brandColors.secondary}, ${brandColors.primary})`,
                      }}
                    >
                      {brandColors.shortCode}
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/80 via-black/30 to-transparent text-white">
                    <p className="text-xs font-semibold truncate">{asset.title}</p>
                    <p className="text-[11px] text-white/75 font-mono-tabular">
                      {asset.aspectRatio} · {asset.resolution}
                    </p>
                  </div>
                </button>

                <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {new Date(asset.createdAtMs).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleLoadFromLibrary(asset)}
                      className="px-2 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded"
                    >
                      {isAr ? 'فتح' : 'Load'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGraphic(asset.id)}
                      aria-label={isAr ? 'حذف التصميم' : 'Delete graphic'}
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
