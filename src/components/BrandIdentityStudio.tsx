import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mail,
  Palette,
  Presentation,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import type { ProductionProfile, ViewLanguageMode } from '../types/marketing';
import type { TenantBrandIdentity } from '../types/enterpriseStudio';
import type { StudioAccentTheme } from '../types/endToEnd';
import type { UiLanguage } from '../i18n/uiStrings';
import {
  buildBrandDesignTokensCss,
  buildBrandedInvoiceHtml,
  buildBrandedLetterheadHtml,
  buildBrandedProposalHtml,
  buildBrandGuidelinesHtml,
  buildBrandLogoSvg,
  buildEmailSignatureHtml,
  buildVCardContent,
  cleanBrandWordmark,
  deriveSmartMonogram,
  downloadFullBrandKitZip,
  getBrandPaletteColors,
  triggerTextDownload,
  type BrandLogoMarkStyle,
} from '../utils/brandDocExport';
import {
  BRAND_BOARD_THEMES,
  downloadBrandBoardPng,
  downloadBrandKitPdf,
  downloadTransparentMonogramPng,
  renderBrandBoardCanvas,
  resolveDefaultBoardTheme,
  type BrandBoardThemeId,
} from '../utils/brandBoardExport';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';

interface BrandIdentityStudioProps {
  production: ProductionProfile;
  allProductions: ProductionProfile[];
  brandIdentity: TenantBrandIdentity | null;
  brandsBySlug: Record<string, TenantBrandIdentity>;
  viewMode: ViewLanguageMode;
  uiLang: UiLanguage;
  /** Hides the fixed workspace preset chips (generator binds to the active client context instead). */
  hideProductionStrip?: boolean;
  /** Free-form brand direction from the active client's brief (tone, notes, colour hint). */
  clientDirection?: string;
  authHeaders?: Record<string, string>;
  onBillingRequired?: (message: string) => void;
  onSelectProduction: (prod: ProductionProfile) => void;
  onUpdateBrand: (brand: TenantBrandIdentity) => void;
  onApplyAccentTheme: (accent: StudioAccentTheme) => void;
  onAuditEvent: (action: string, details: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type BrandTab = 'identity' | 'visuals' | 'docs' | 'deck' | 'tokens';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function closestAccentForHex(hex: string): StudioAccentTheme {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'teal';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (r > 180 && g < 90 && b < 110) return 'crimson';
  if (r > 180 && g >= 90 && g < 140 && b < 70) return 'terracotta';
  if (r > 170 && g >= 130 && b < 80) return 'amber';
  if (g > 120 && r < 80 && b < 100) return 'emerald';
  if (b > 160 && r < 90) return 'cobalt';
  if (b > 140 && r >= 90 && g < 90) return 'indigo';
  if (r > 110 && b > 140) return 'plum';
  if (Math.abs(r - g) < 25 && Math.abs(g - b) < 25) return 'slate';
  return 'teal';
}

export const BrandIdentityStudio: React.FC<BrandIdentityStudioProps> = ({
  production,
  allProductions,
  brandIdentity,
  brandsBySlug,
  viewMode,
  uiLang,
  hideProductionStrip = false,
  clientDirection = '',
  authHeaders,
  onBillingRequired,
  onSelectProduction,
  onUpdateBrand,
  onApplyAccentTheme,
  onAuditEvent,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const actionFeedback = useActionFeedback();
  const [activeTab, setActiveTab] = useState<BrandTab>('identity');
  const [personalityNotes, setPersonalityNotes] = useState(clientDirection);
  // Bind the free-form direction to the active client (tone / notes / colour hint); remains fully editable.
  useEffect(() => {
    setPersonalityNotes(clientDirection);
  }, [clientDirection, production.slug]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingMockup, setIsGeneratingMockup] = useState<'stationery' | 'hero' | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const industryHint = useMemo(
    () => `${production.sectorEn || ''} ${production.nameEn || ''} ${clientDirection || ''}`,
    [production.sectorEn, production.nameEn, clientDirection]
  );
  const [logoStyle, setLogoStyle] = useState<BrandLogoMarkStyle>(
    brandIdentity?.logoStyle || 'architectural'
  );
  const [boardTheme, setBoardTheme] = useState<BrandBoardThemeId>(() =>
    resolveDefaultBoardTheme(clientDirection, `${production.sectorEn || ''} ${production.nameEn || ''}`)
  );
  const [boardPage, setBoardPage] = useState<1 | 2>(1);
  const [isExportingBoard, setIsExportingBoard] = useState<'png' | 'monogram' | 'pdf' | null>(null);
  const boardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const marketsLabel = useMemo(
    () => (production.targetMarkets || []).slice(0, 4).join(' · '),
    [production.targetMarkets]
  );

  // Sync logo style when loading saved brand identity
  useEffect(() => {
    setLogoStyle(brandIdentity?.logoStyle || 'architectural');
  }, [brandIdentity?.logoStyle, production.slug, production.nameEn]);

  // Auto-select appropriate default presentation theme when client context / direction changes
  useEffect(() => {
    setBoardTheme(
      resolveDefaultBoardTheme(clientDirection, `${production.sectorEn || ''} ${production.nameEn || ''}`)
    );
  }, [clientDirection, production.sectorEn, production.nameEn, production.slug]);

  useEffect(() => {
    if (activeTab !== 'visuals' || !brandIdentity || !boardCanvasRef.current) return;
    renderBrandBoardCanvas(boardCanvasRef.current, brandIdentity, {
      themeId: boardTheme,
      page: boardPage,
      isAr,
      marketsLabel,
      logoStyle,
      industryHint,
    });
  }, [activeTab, brandIdentity, boardTheme, boardPage, isAr, marketsLabel, logoStyle, industryHint]);

  const handleSelectLogoStyle = (nextStyle: BrandLogoMarkStyle) => {
    setLogoStyle(nextStyle);
    if (brandIdentity) {
      onUpdateBrand({
        ...brandIdentity,
        logoStyle: nextStyle,
        monogram: deriveSmartMonogram(brandIdentity.tenantNameEn, brandIdentity.tenantNameAr),
      });
    }
  };

  // Editable letterhead overrides
  const [letterRecipient, setLetterRecipient] = useState('');
  const [letterSubjectEn, setLetterSubjectEn] = useState('');
  const [letterSubjectAr, setLetterSubjectAr] = useState('');
  const [letterBodyEn, setLetterBodyEn] = useState('');
  const [letterBodyAr, setLetterBodyAr] = useState('');

  const colors = useMemo(
    () =>
      brandIdentity
        ? getBrandPaletteColors(brandIdentity)
        : {
            primary: '#0F766E',
            secondary: '#134E4A',
            accent: '#D97706',
            surfaceLight: '#F8FAFC',
            surfaceDark: '#0F172A',
            neutralMuted: '#475569',
          },
    [brandIdentity]
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', isAr ? 'تعذر النسخ إلى الحافظة.' : 'Unable to copy to clipboard.');
    }
  };

  const handleGenerateBrand = async () => {
    setIsGenerating(true);
    const loadId = actionFeedback.showLoading(
      `Generating Brand Identity for ${production.nameEn}`,
      `جاري توليد الهوية البصرية لـ ${production.nameAr}`,
      {
        mode: 'overlay',
        detailEn: 'Building bilingual logo concepts, palette, typography & official brand guidelines.',
        detailAr: 'بناء مفاهيم الشعار والألوان والخطوط ودليل الهوية البصرية الرسمي.',
      }
    );
    try {
      const res = await fetch('/api/generate-brand-identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: (production as { clientId?: string }).clientId,
          tenantNameEn: production.nameEn,
          tenantNameAr: production.nameAr,
          tenantUrl: production.url,
          sectorEn: production.sectorEn,
          summaryEn: production.summaryEn,
          summaryAr: production.summaryAr,
          targetMarkets: production.targetMarkets,
          personalityNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد الهوية البصرية' : 'Brand Identity Generation', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const errMsg = extractApiErrorMessage(data, 'Brand generation failed.', isAr);
        actionFeedback.showError(errMsg, errMsg, handleGenerateBrand);
        throw new Error(errMsg);
      }

      const created: TenantBrandIdentity = data.brandIdentity;
      onUpdateBrand(created);
      onAuditEvent(
        'brand_identity.generated',
        `Generated full bilingual brand identity & docs for ${production.nameEn}`
      );
      actionFeedback.showSuccess(
        `Brand identity generated for ${production.nameEn}`,
        `تم توليد الهوية الكاملة لـ ${production.nameAr}`
      );
      onNotify(
        'success',
        isAr
          ? `تم توليد الهوية الكاملة والوثائق الرسمية لمنصة ${production.nameAr}.`
          : `Full bilingual brand identity and branded docs generated for ${production.nameEn}.`
      );
    } catch (err) {
      actionFeedback.dismiss(loadId);
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate brand identity.');
    } finally {
      actionFeedback.dismiss(loadId);
      setIsGenerating(false);
    }
  };

  const handleGenerateAiMockup = async (kind: 'stationery' | 'hero') => {
    if (!brandIdentity) return;
    setIsGeneratingMockup(kind);
    try {
      const prompt =
        kind === 'stationery'
          ? `Minimalist luxury corporate brand stationery flat-lay photography for ${brandIdentity.tenantNameEn} (${production.sectorEn}): heavy cotton letterhead paper, embossed business cards, executive folder, and metal pen on clean travertine stone desk, color accents ${colors.primary} and ${colors.accent}, soft diffused natural studio daylight, no cluttered readable text, 8k editorial photography.`
          : `Editorial commercial brand hero visual representing ${brandIdentity.tenantNameEn} (${production.sectorEn}), modern Middle Eastern executive atmosphere, architectural daylight, subtle palette harmony of ${colors.primary} and ${colors.accent}, clean composition, ultra-sharp commercial photography.`;

      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: (production as { clientId?: string }).clientId,
          prompt,
          aspectRatio: '16:9',
          quality: 'pro',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد نموذج الهوية AI' : 'AI Brand Mockup', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'AI mockup generation failed.', isAr));
      }

      const updated: TenantBrandIdentity = {
        ...brandIdentity,
        ...(kind === 'stationery'
          ? { aiStationeryMockupUrl: data.imageDataUrl }
          : { aiHeroMockupUrl: data.imageDataUrl }),
      };
      onUpdateBrand(updated);
      onAuditEvent(
        'brand_mockup.generated',
        `Generated 1K Pro AI ${kind} mockup for ${brandIdentity.tenantNameEn}`
      );
      onNotify(
        'success',
        isAr ? 'تم توليد نموذج الهوية بدقة عالية بنجاح.' : `Pro 1K AI ${kind} mockup generated.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Mockup generation failed.');
    } finally {
      setIsGeneratingMockup(null);
    }
  };

  const handleUpdateSwatchHex = (index: number, nextHex: string) => {
    if (!brandIdentity) return;
    const nextPalette = brandIdentity.palette.map((s, idx) =>
      idx === index ? { ...s, hex: nextHex.toUpperCase() } : s
    );
    onUpdateBrand({ ...brandIdentity, palette: nextPalette });
  };

  const handleDownloadZip = async () => {
    if (!brandIdentity) return;
    setIsZipping(true);
    try {
      await downloadFullBrandKitZip(brandIdentity, {
        themeId: boardTheme,
        isAr,
        marketsLabel,
        logoStyle,
        industryHint,
      });
      onAuditEvent(
        'brand_kit.exported',
        `Exported full brand identity & documents ZIP for ${brandIdentity.tenantNameEn}`
      );
      onNotify(
        'success',
        isAr ? 'تم تحميل حزمة الهوية الكاملة بصيغة ZIP.' : 'Full Brand Identity & Docs ZIP downloaded.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ZIP export failed.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleBoardExport = async (kind: 'png' | 'monogram' | 'pdf') => {
    if (!brandIdentity) return;
    setIsExportingBoard(kind);
    try {
      if (kind === 'png') {
        await downloadBrandBoardPng(
          brandIdentity,
          boardTheme,
          boardPage,
          isAr,
          marketsLabel,
          logoStyle,
          industryHint
        );
        onNotify(
          'success',
          isAr
            ? `تم تصدير لوحة الهوية (صفحة ${boardPage}) بصيغة PNG.`
            : `Exported Brand Board Sheet ${boardPage} PNG (1600×900).`
        );
      } else if (kind === 'monogram') {
        await downloadTransparentMonogramPng(brandIdentity, logoStyle, industryHint);
        onNotify(
          'success',
          isAr
            ? 'تم تصدير رمز العلامة الشفاف (1024×1024 PNG).'
            : 'Exported 1024×1024 transparent monogram PNG.'
        );
      } else {
        await downloadBrandKitPdf(
          brandIdentity,
          boardTheme,
          isAr,
          marketsLabel,
          logoStyle,
          industryHint
        );
        onNotify(
          'success',
          isAr ? 'تم تصدير ملف PDF للوحة الهوية من صفحتين.' : 'Exported 2-page landscape Brand Kit PDF.'
        );
      }
      onAuditEvent('brand_board.exported', `Exported ${kind} brand board for ${brandIdentity.tenantNameEn}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Board export failed.');
    } finally {
      setIsExportingBoard(null);
    }
  };

  const configuredCount = Object.keys(brandsBySlug).length;

  return (
    <div className="space-y-6">
      {/* Tenant Brand Header & Switcher */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{isAr ? 'نظام الهوية المؤسسية لكل منشأة' : 'Per-Tenant Enterprise Brand System'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {configuredCount}/{allProductions.length} {isAr ? 'هوية جاهزة' : 'Tenants Branded'}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr
                ? `مولد الهوية الكاملة والوثائق الرسمية — ${production.nameAr}`
                : `Full Brand Identity & Branded Docs — ${production.nameEn}`}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'أنشئ نظام هوية متكامل لكل منصة/منشأة يشمل الشعارات المتجهة، لوحة الألوان، الخطوط العربية والإنجليزية، دليل الهوية، الورق الرسمي، العروض التجارية، الفواتير، التوقيع الإلكتروني وحزمة ZIP جاهزة.'
                : 'Generate an authoritative brand system per tenant including vector logo lockups, editable color tokens, EN/AR typography, Brand Bible, A4 letterhead, proposals, invoices, email signatures, and a 1-click ZIP kit.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {brandIdentity && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const accent = closestAccentForHex(colors.primary);
                    onApplyAccentTheme(accent);
                    onNotify(
                      'success',
                      isAr
                        ? `تم تطبيق لون هوية ${brandIdentity.tenantNameAr} على واجهة الاستوديو.`
                        : `Applied ${brandIdentity.tenantNameEn} brand accent (${accent}) to Studio UI.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تطبيق على الاستوديو' : 'Apply to Studio'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isZipping}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {isZipping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isAr ? 'تحميل حزمة الهوية ZIP' : 'Download Full Brand ZIP'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Multi-Tenant Strip */}
        {!hideProductionStrip && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {allProductions.map((prod) => {
            const active = prod.slug === production.slug;
            const hasBrand = Boolean(brandsBySlug[prod.slug]);
            const brandPrimary = hasBrand
              ? getBrandPaletteColors(brandsBySlug[prod.slug]).primary
              : null;
            return (
              <button
                key={prod.slug}
                type="button"
                onClick={() => onSelectProduction(prod)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {brandPrimary && (
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/40"
                    style={{ backgroundColor: brandPrimary }}
                    aria-hidden="true"
                  />
                )}
                <span>{isAr ? prod.nameAr : prod.nameEn}</span>
              </button>
            );
          })}
        </div>
        )}

        {/* Generator Brief Row */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 pt-2">
          <div className="lg:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {isAr
                ? 'توجيه شخصية العلامة والأسلوب البصري (اختياري)'
                : 'Brand Personality, Heritage & Visual Direction (Optional)'}
            </label>
            <input
              type="text"
              value={personalityNotes}
              onChange={(e) => setPersonalityNotes(e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: طابع مؤسسي خليجي فاخر، ألوان ترابية وذهبية هادئة، تركيز على الثقة والسرعة...'
                  : 'e.g. Executive GCC authority, crisp architectural lines, high-trust financial tone, modern heritage...'
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleGenerateBrand}
              disabled={isGenerating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {isGenerating
                  ? isAr
                    ? 'جاري بناء الهوية...'
                    : 'Generating Brand...'
                  : brandIdentity
                  ? isAr
                    ? 'إعادة توليد الهوية الكاملة'
                    : 'Regenerate Brand System'
                  : isAr
                  ? 'توليد الهوية والوثائق'
                  : 'Generate Full Brand'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Brand Workspace */}
      {!brandIdentity ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-teal-700 dark:text-teal-300">
            <Palette className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isAr
              ? `لم يتم توليد هوية مؤسسية بعد لمنصة ${production.nameAr}`
              : `No Brand Identity generated yet for ${production.nameEn}`}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
            {isAr
              ? 'اضغط على توليد الهوية والوثائق لبناء نظام العلامة التجارية بالكامل (الشعار، الألوان، الخطوط، الرسائل، الورق الرسمي، العرض التجاري، الفاتورة، التوقيع الإلكتروني، وعرض المستثمرين).'
              : 'Click Generate Full Brand above to architect a complete bilingual brand identity, custom vector logos, editable design tokens, A4 letterhead, commercial proposal, branded invoice, and pitch deck.'}
          </p>
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {/* Sub-navigation Tabs */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 bg-slate-50/70 dark:bg-slate-950/50">
            {(
              [
                { id: 'identity', icon: Layers, en: 'Identity & Voice', ar: 'جوهر الهوية والصوت' },
                { id: 'visuals', icon: Palette, en: 'Logos, Palette & AI Mockups', ar: 'الشعارات والألوان والنماذج' },
                { id: 'docs', icon: FileText, en: 'Branded Docs Suite', ar: 'الوثائق الرسمية المطبوعة' },
                { id: 'deck', icon: Presentation, en: 'Pitch Deck Blueprint', ar: 'العرض التقديمي' },
                { id: 'tokens', icon: Code2, en: 'Design Tokens (CSS/JSON)', ar: 'رموز التصميم البرمجية' },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? tab.ar : tab.en}</span>
                </button>
              );
            })}
          </div>

          <div className="p-6 space-y-6">
            {/* TAB 1: IDENTITY CORE */}
            {activeTab === 'identity' && (
              <div className="space-y-6">
                {/* Brand Banner */}
                <div
                  className="rounded-xl p-6 text-white space-y-3"
                  style={{
                    backgroundColor: colors.surfaceDark,
                    borderBottom: `4px solid ${colors.accent}`,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={svgToDataUri(buildBrandLogoSvg(brandIdentity, 'mark'))}
                        alt={`${brandIdentity.tenantNameEn} emblem`}
                        className="w-12 h-12 rounded-xl shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <div className="text-lg font-bold">
                          {brandIdentity.tenantNameEn} · {brandIdentity.tenantNameAr}
                        </div>
                        <div className="text-xs text-slate-300">
                          {brandIdentity.archetype.en} · {brandIdentity.archetype.ar}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-xs text-slate-300" dir="ltr">
                      {brandIdentity.tenantUrl}
                    </span>
                  </div>
                  <BilingualBlock
                    text={brandIdentity.tagline}
                    viewMode={viewMode}
                    className="text-base font-semibold text-white"
                  />
                  <BilingualBlock
                    text={brandIdentity.elevatorPitch}
                    viewMode={viewMode}
                    className="text-sm text-slate-200 leading-relaxed"
                  />
                </div>

                {/* Mission, Vision, Story */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {isAr ? 'الرسالة · Mission' : 'Mission · الرسالة'}
                    </h3>
                    <BilingualBlock
                      text={brandIdentity.mission}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {isAr ? 'الرؤية · Vision' : 'Vision · الرؤية'}
                    </h3>
                    <BilingualBlock
                      text={brandIdentity.vision}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {isAr ? 'قصة العلامة · Brand Story' : 'Brand Story · قصة العلامة'}
                  </h3>
                  <BilingualBlock
                    text={brandIdentity.brandStory}
                    viewMode={viewMode}
                    className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                  />
                </div>

                {/* Messaging Pillars */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'ركائز الرسائل التسويقية' : 'Strategic Messaging Pillars'}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {brandIdentity.messagingPillars.map((mp, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="font-mono-tabular text-xs text-slate-400">0{idx + 1}</div>
                        <BilingualBlock
                          text={mp.pillar}
                          viewMode={viewMode}
                          as="h4"
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <BilingualBlock
                          text={mp.headlineSample}
                          viewMode={viewMode}
                          className="text-xs font-medium text-teal-700 dark:text-teal-300"
                        />
                        <BilingualBlock
                          text={mp.proofPoint}
                          viewMode={viewMode}
                          className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Values, Voice, Do/Don't */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {isAr ? 'الممارسات المعتمدة (Do)' : 'Brand Usage Do’s'}
                    </h3>
                    <ul className="space-y-2.5">
                      {brandIdentity.usageDos.map((item, i) => (
                        <li
                          key={i}
                          className="text-xs text-slate-700 dark:text-slate-300 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                        >
                          <BilingualBlock text={item} viewMode={viewMode} />
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                      {isAr ? 'الممنوعات البصرية واللغوية (Don’t)' : 'Brand Usage Don’ts'}
                    </h3>
                    <ul className="space-y-2.5">
                      {brandIdentity.usageDonts.map((item, i) => (
                        <li
                          key={i}
                          className="text-xs text-slate-700 dark:text-slate-300 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                        >
                          <BilingualBlock text={item} viewMode={viewMode} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: VISUAL SYSTEM, LOGOS & AI MOCKUPS */}
            {activeTab === 'visuals' && (
              <div className="space-y-6">
                {/* Vector Logo Suite */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? 'نظام الشعارات المتجهة (SVG)' : 'Vector Logo Lockups (SVG)'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAr
                          ? `الاسم المعتمد: ${cleanBrandWordmark(brandIdentity.tenantNameAr)} · الرمز المختصر: ${deriveSmartMonogram(brandIdentity.tenantNameEn, brandIdentity.tenantNameAr)}`
                          : `Clean Wordmark: ${cleanBrandWordmark(brandIdentity.tenantNameEn)} · Smart Monogram: ${deriveSmartMonogram(brandIdentity.tenantNameEn, brandIdentity.tenantNameAr)}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                        {(
                          [
                            { id: 'architectural', en: 'Architectural', ar: 'مونوغرام معماري' },
                            { id: 'emblem', en: 'Emblem / Seal', ar: 'شعار ختم' },
                            { id: 'symbol', en: 'Abstract Symbol', ar: 'رمز تجريدي' },
                          ] as { id: BrandLogoMarkStyle; en: string; ar: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSelectLogoStyle(opt.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              logoStyle === opt.id
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            {isAr ? opt.ar : opt.en}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            `${cleanBrandWordmark(brandIdentity.tenantNameEn).toLowerCase().replace(/[^a-z0-9]+/g, '-') || brandIdentity.tenantSlug}-logo-primary.svg`,
                            buildBrandLogoSvg(brandIdentity, 'primary', logoStyle, industryHint),
                            'image/svg+xml'
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تحميل SVG' : 'Download Primary SVG'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white flex flex-col items-center justify-between gap-3">
                      <img
                        src={svgToDataUri(buildBrandLogoSvg(brandIdentity, 'primary', logoStyle, industryHint))}
                        alt="Primary logo"
                        className="h-20 w-auto object-contain"
                        referrerPolicy="no-referrer"
                      />
                      <span className="text-xs text-slate-500">
                        {isAr ? 'الشعار الرئيسي (خلفية فاتحة)' : 'Primary Light Lockup'}
                      </span>
                    </div>
                    <div
                      className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-between gap-3"
                      style={{ backgroundColor: colors.surfaceDark }}
                    >
                      <img
                        src={svgToDataUri(buildBrandLogoSvg(brandIdentity, 'dark', logoStyle, industryHint))}
                        alt="Dark logo"
                        className="h-20 w-auto object-contain"
                        referrerPolicy="no-referrer"
                      />
                      <span className="text-xs text-slate-300">
                        {isAr ? 'الشعار المعكوس (خلفية داكنة)' : 'Dark Surface Lockup'}
                      </span>
                    </div>
                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-between gap-3">
                      <img
                        src={svgToDataUri(buildBrandLogoSvg(brandIdentity, 'mark', logoStyle, industryHint))}
                        alt="Square emblem"
                        className="h-20 w-20 object-contain rounded-xl"
                        referrerPolicy="no-referrer"
                      />
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {isAr ? 'الأيقونة المربعة / Favicon' : 'App Icon & Favicon Mark'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Editable Color Palette */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr
                      ? 'لوحة الألوان المؤسسية (قابلة للتعديل الفوري)'
                      : 'Interactive Brand Color Palette (Editable Live)'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {brandIdentity.palette.map((swatch, idx) => (
                      <div
                        key={swatch.role + idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                      >
                        <div
                          className="h-20 w-full flex items-end justify-between p-3"
                          style={{ backgroundColor: swatch.hex }}
                        >
                          <label className="cursor-pointer px-2 py-1 rounded bg-black/50 text-white text-[11px] font-mono-tabular">
                            <span>{isAr ? 'تعديل' : 'Edit'}</span>
                            <input
                              type="color"
                              value={swatch.hex}
                              onChange={(e) => handleUpdateSwatchHex(idx, e.target.value)}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleCopy(`hex-${idx}`, swatch.hex)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black/55 text-white text-[11px] font-mono-tabular"
                          >
                            {copiedKey === `hex-${idx}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{swatch.hex}</span>
                          </button>
                        </div>
                        <div className="p-3.5 space-y-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {swatch.nameEn} · <span className="font-arabic">{swatch.nameAr}</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {isAr ? swatch.usageAr : swatch.usageEn}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Typography System */}
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'نظام الخطوط الثنائي اللغة' : 'Bilingual Typography Pairing'}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">English Display</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {brandIdentity.typography.displayEn}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">English Body</div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {brandIdentity.typography.bodyEn}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Arabic Primary</div>
                      <div className="text-sm font-bold font-arabic text-slate-900 dark:text-slate-100 mt-0.5">
                        {brandIdentity.typography.arabicFont}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Data / Mono</div>
                      <div className="text-sm font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {brandIdentity.typography.monoFont}
                      </div>
                    </div>
                  </div>
                  <BilingualBlock
                    text={brandIdentity.typography.rationale}
                    viewMode={viewMode}
                    className="text-xs text-slate-600 dark:text-slate-400"
                  />
                </div>

                {/* Brand Presentation Board (2-Page 1600x900 Canvas + 5 Editorial Themes + PNG / Transparent Monogram / PDF) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isAr
                          ? 'لوحة عرض الهوية البصرية (1600×900) وتصدير PNG / PDF'
                          : 'Brand Presentation Board (1600×900) — PNG, Monogram & PDF Export'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isAr
                          ? 'اختر قالب اللوحة البصرية وصدّر صفحتي العرض بدقة 1600×900 أو ملف PDF من صفحتين أو رمز العلامة الشفاف (1024px).'
                          : 'Choose a board theme to preview both presentation sheets and export crisp 1600×900 PNGs, a 1024px transparent monogram, or a 2-page landscape PDF.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBoardPage(1)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                          boardPage === 1
                            ? 'bg-slate-900 dark:bg-teal-700 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {isAr ? 'اللوحة 1: الغلاف والألوان' : 'Sheet 1: Cover & Palette'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardPage(2)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                          boardPage === 2
                            ? 'bg-slate-900 dark:bg-teal-700 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {isAr ? 'اللوحة 2: الخطوط والرسائل' : 'Sheet 2: Type & Pillars'}
                      </button>
                    </div>
                  </div>

                  {/* 5 Presentation Board Theme Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {BRAND_BOARD_THEMES.map((th) => {
                      const active = boardTheme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => setBoardTheme(th.id)}
                          className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-100'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: th.bg }}
                            aria-hidden="true"
                          />
                          <span>{isAr ? th.labelAr : th.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live 16:9 Canvas Preview */}
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                    <canvas ref={boardCanvasRef} className="w-full h-auto block" />
                  </div>

                  {/* Export Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleBoardExport('png')}
                      disabled={isExportingBoard !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
                    >
                      {isExportingBoard === 'png' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      <span>{isAr ? `تصدير اللوحة ${boardPage} (PNG)` : `Export Sheet ${boardPage} PNG`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBoardExport('monogram')}
                      disabled={isExportingBoard !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-60"
                    >
                      {isExportingBoard === 'monogram' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'رمز شفاف (1024px PNG)' : 'Transparent Monogram PNG'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBoardExport('pdf')}
                      disabled={isExportingBoard !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 rounded-lg transition-colors disabled:opacity-60"
                    >
                      {isExportingBoard === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'تصدير PDF (صفحتان)' : 'Export 2-Page Brand PDF'}</span>
                    </button>
                  </div>
                </div>

                {/* AI Brand Photography & Stationery Mockups */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {isAr
                        ? 'نماذج المطبوعات والتصوير بالذكاء الاصطناعي (Pro 1K)'
                        : 'AI Brand Stationery & Hero Photography (Pro 1K)'}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerateAiMockup('stationery')}
                        disabled={isGeneratingMockup !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
                      >
                        {isGeneratingMockup === 'stationery' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isAr ? 'توليد نموذج القرطاسية' : 'Generate Stationery Mockup'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGenerateAiMockup('hero')}
                        disabled={isGeneratingMockup !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-60"
                      >
                        {isGeneratingMockup === 'hero' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>{isAr ? 'توليد صورة العلامة الرئيسية' : 'Generate Brand Hero Photo'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
                      {brandIdentity.aiStationeryMockupUrl ? (
                        <img
                          src={brandIdentity.aiStationeryMockupUrl}
                          alt="Brand stationery mockup"
                          className="w-full aspect-video object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="aspect-video flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          <ImageIcon className="w-6 h-6 mb-2 opacity-50" />
                          <span>
                            {isAr
                              ? 'اضغط "توليد نموذج القرطاسية" لإنشاء صورة احترافية للورق الرسمي وبطاقات العمل.'
                              : 'Click Generate Stationery Mockup to render photorealistic letterhead & business cards.'}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
                      {brandIdentity.aiHeroMockupUrl ? (
                        <img
                          src={brandIdentity.aiHeroMockupUrl}
                          alt="Brand hero visual"
                          className="w-full aspect-video object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="aspect-video flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          <ImageIcon className="w-6 h-6 mb-2 opacity-50" />
                          <span>
                            {isAr
                              ? 'اضغط "توليد صورة العلامة الرئيسية" لإنشاء صورة تحريرية متناسقة مع ألوان الهوية.'
                              : 'Click Generate Brand Hero Photo to render a campaign backdrop matching your brand palette.'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: BRANDED DOCS SUITE */}
            {activeTab === 'docs' && (
              <div className="space-y-6">
                {/* 4 Instant Branded Document Downloads */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                        01 · {isAr ? 'دليل الهوية الرسمي' : 'Brand Guidelines Book'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {isAr
                          ? 'ملف HTML/PDF متكامل للطباعة والمشاركة مع المصممين والشركاء.'
                          : 'Print-ready Brand Bible with SVG logos, color specs, fonts, and rules.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerTextDownload(
                          `${brandIdentity.tenantSlug}-brand-guidelines.html`,
                          buildBrandGuidelinesHtml(brandIdentity)
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل دليل الهوية' : 'Download Brand Bible'}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                        02 · {isAr ? 'العرض الفني والمالي (SOW)' : 'Commercial Proposal'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {isAr
                          ? 'عرض تجاري ثنائي اللغة مع جدول الاستثمار وشروط الدفع.'
                          : 'Bilingual executive proposal with scope, timeline, and USD table.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerTextDownload(
                          `${brandIdentity.tenantSlug}-commercial-proposal.html`,
                          buildBrandedProposalHtml(brandIdentity)
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 rounded-lg"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل العرض التجاري' : 'Download Proposal HTML'}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                        03 · {isAr ? 'قالب الفاتورة الرسمية' : 'Branded Invoice Template'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {isAr
                          ? 'فاتورة رسمية بألوان المنشأة وبنود الخدمات وتعليمات التحويل.'
                          : 'Print-ready invoice styled with tenant branding and payment notes.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerTextDownload(
                          `${brandIdentity.tenantSlug}-invoice-template.html`,
                          buildBrandedInvoiceHtml(brandIdentity, {
                            tenantNameEn: brandIdentity.tenantNameEn,
                            tenantNameAr: brandIdentity.tenantNameAr,
                            tenantUrl: brandIdentity.tenantUrl,
                            invoice: {
                              id: 'tpl',
                              invoiceNumber: `${brandIdentity.brandedDocs.invoice.invoicePrefix}-1001`,
                              clientId: 'tpl',
                              tenantSlug: brandIdentity.tenantSlug,
                              title: brandIdentity.brandedDocs.proposal.documentTitle.en,
                              amountUsd: brandIdentity.brandedDocs.invoice.defaultLineItems.reduce(
                                (s, i) => s + i.qty * i.unitPriceUsd,
                                0
                              ),
                              dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                              status: 'sent',
                              items: brandIdentity.brandedDocs.invoice.defaultLineItems.map((i) => ({
                                description: `${i.description.en} / ${i.description.ar}`,
                                qty: i.qty,
                                unitPriceUsd: i.unitPriceUsd,
                              })),
                              createdAtMs: Date.now(),
                            },
                          })
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 rounded-lg"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل الفاتورة HTML' : 'Download Invoice HTML'}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                        04 · {isAr ? 'توقيع البريد والبطاقة الرقمية' : 'Email Signature & vCard'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {isAr
                          ? 'نسخ توقيع البريد HTML وتحميل بطاقة التواصل الرقمية .VCF.'
                          : 'Copy Outlook/Gmail HTML signature and download .vcf contact card.'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy('email-sig', buildEmailSignatureHtml(brandIdentity))
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{copiedKey === 'email-sig' ? (isAr ? 'نُسخ' : 'Copied') : 'HTML'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            `${brandIdentity.tenantSlug}-contact.vcf`,
                            buildVCardContent(brandIdentity),
                            'text/vcard;charset=utf-8'
                          )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.VCF</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Editable Branded Corporate Letterhead Builder */}
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isAr
                          ? 'منشئ الورق الرسمي المعتمد (A4 ثنائي اللغة)'
                          : 'Interactive Branded A4 Letterhead Builder'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isAr
                          ? 'خصص اسم المستلم والموضوع والنص ثم حمّل الخطاب الرسمي جاهزاً للطباعة والختم.'
                          : 'Customize recipient, subject, and body copy, then export a print-ready bilingual A4 letterhead.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerTextDownload(
                          `${brandIdentity.tenantSlug}-official-letterhead.html`,
                          buildBrandedLetterheadHtml(brandIdentity, {
                            recipientName: letterRecipient || undefined,
                            subjectEn: letterSubjectEn || undefined,
                            subjectAr: letterSubjectAr || undefined,
                            bodyEn: letterBodyEn || undefined,
                            bodyAr: letterBodyAr || undefined,
                          })
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل الخطاب الرسمي A4' : 'Export A4 Letterhead'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={letterRecipient}
                      onChange={(e) => setLetterRecipient(e.target.value)}
                      placeholder={isAr ? 'المستلم (الشركة / المدير)' : 'Recipient Name / Company'}
                      className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      value={letterSubjectEn}
                      onChange={(e) => setLetterSubjectEn(e.target.value)}
                      placeholder={brandIdentity.brandedDocs.letterhead.defaultSubject.en}
                      className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={letterSubjectAr}
                      onChange={(e) => setLetterSubjectAr(e.target.value)}
                      placeholder={brandIdentity.brandedDocs.letterhead.defaultSubject.ar}
                      className="px-3 py-2 text-xs font-arabic bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <textarea
                      rows={4}
                      value={letterBodyEn}
                      onChange={(e) => setLetterBodyEn(e.target.value)}
                      placeholder={`${brandIdentity.brandedDocs.letterhead.openingParagraph.en}\n\n${brandIdentity.brandedDocs.letterhead.bodyParagraph.en}`}
                      className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <textarea
                      rows={4}
                      dir="rtl"
                      value={letterBodyAr}
                      onChange={(e) => setLetterBodyAr(e.target.value)}
                      placeholder={`${brandIdentity.brandedDocs.letterhead.openingParagraph.ar}\n\n${brandIdentity.brandedDocs.letterhead.bodyParagraph.ar}`}
                      className="px-3 py-2 text-xs font-arabic bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: EXECUTIVE PITCH DECK BLUEPRINT */}
            {activeTab === 'deck' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {brandIdentity.brandedDocs.pitchDeckSlides.map((slide) => (
                  <div
                    key={slide.slideNumber}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                        Slide {String(slide.slideNumber).padStart(2, '0')}
                      </span>
                      <span className="truncate max-w-[220px]">{slide.visualNote}</span>
                    </div>
                    <BilingualBlock
                      text={slide.title}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={slide.keyMessage}
                      viewMode={viewMode}
                      className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* TAB 5: DESIGN TOKENS */}
            {activeTab === 'tokens' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'ملف متغيرات التصميم (brand-tokens.css)' : 'CSS Brand Design Tokens'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopy('css-tokens', buildBrandDesignTokensCss(brandIdentity))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                  >
                    {copiedKey === 'css-tokens' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'css-tokens' ? (isAr ? 'تم النسخ' : 'Copied') : 'Copy CSS'}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono-tabular overflow-x-auto leading-relaxed"
                >
                  {buildBrandDesignTokensCss(brandIdentity)}
                </pre>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
