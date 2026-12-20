import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Megaphone,
  Save,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import { triggerDownload } from '../utils/manualExport';
import { triggerDataUrlDownload } from '../utils/packageZip';
import { buildBrandLogoSvg, getBrandPaletteColors } from '../utils/brandDocExport';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';
import type { ProductionProfile, ViewLanguageMode } from '../types/marketing';
import type { WorkProduction } from './ClientSwitcherBar';
import type { TenantBrandIdentity } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import type {
  GeneratedMultiCampaignPlan,
  GeneratedPaidAdsKit,
  PaidAdPlatformId,
} from '../types/campaignsAndLearning';

function deriveMonogram(nameEn?: string, nameAr?: string): string {
  const raw = (nameEn || nameAr || '').trim();
  if (!raw) return 'BR';
  const latin = raw
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (latin.length >= 2) return latin.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  if (latin.length === 1) return latin[0].slice(0, 2).toUpperCase();
  return raw.replace(/\s+/g, '').slice(0, 2);
}

interface MultiCampaignAdsStudioProps {
  production: WorkProduction;
  allProductions: ProductionProfile[];
  multiCampaignPlan: GeneratedMultiCampaignPlan | null;
  adsKit: GeneratedPaidAdsKit | null;
  viewMode: ViewLanguageMode;
  hideProductionStrip?: boolean;
  brandIdentity?: TenantBrandIdentity | null;
  authHeaders?: Record<string, string>;
  onBillingRequired?: (message: string) => void;
  uiLang?: UiLanguage;
  onChangeViewMode: (mode: ViewLanguageMode) => void;
  onUpdateMultiCampaign: (plan: GeneratedMultiCampaignPlan) => void;
  onUpdateAdsKit: (kit: GeneratedPaidAdsKit) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const AD_PLATFORM_OPTIONS: { id: PaidAdPlatformId; label: string }[] = [
  { id: 'meta', label: 'Meta (FB & IG)' },
  { id: 'whatsapp_ctwa', label: 'WhatsApp Click-to-Chat' },
  { id: 'tiktok', label: 'TikTok Ads' },
  { id: 'google_search', label: 'Google Search' },
  { id: 'snapchat', label: 'Snapchat MENA' },
  { id: 'x', label: 'X Ads' },
  { id: 'linkedin', label: 'LinkedIn B2B' },
];

function safeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const trimmed = raw.trimStart();
  const neutralized =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@')
      ? `'${raw}`
      : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export const MultiCampaignAdsStudio: React.FC<MultiCampaignAdsStudioProps> = ({
  production,
  allProductions,
  multiCampaignPlan,
  adsKit,
  viewMode,
  hideProductionStrip = false,
  brandIdentity = null,
  authHeaders,
  onBillingRequired,
  uiLang,
  onChangeViewMode,
  onUpdateMultiCampaign,
  onUpdateAdsKit,
  onNotify,
}) => {
  const isAr = uiLang ? uiLang === 'ar' : viewMode === 'ar';
  const actionFeedback = useActionFeedback();
  const [activeTab, setActiveTab] = useState<'multi' | 'ads'>('multi');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const clientBrandVisual = useMemo(() => {
    const palette = brandIdentity ? getBrandPaletteColors(brandIdentity) : null;
    const primary = palette?.primary || production.themeColor || '#0f766e';
    const monogram = brandIdentity?.monogram?.trim() || deriveMonogram(production.nameEn, production.nameAr);
    const logoUrl = brandIdentity?.svgInnerElements
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildBrandLogoSvg(brandIdentity))}`
      : undefined;
    return { primary, monogram, logoUrl };
  }, [brandIdentity, production.themeColor, production.nameEn, production.nameAr]);

  const defaultMarketsString = (
    production.targetMarkets && production.targetMarkets.length > 0
      ? production.targetMarkets
      : ["Sana'a", 'Aden', 'Riyadh', 'Jeddah']
  ).join(', ');

  const defaultBriefNotes = [
    production.tone ? `Tone: ${production.tone}` : '',
    production.notes || '',
    clientBrandVisual.primary ? `Brand color: ${clientBrandVisual.primary}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  // Multi-Campaign controls
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() =>
    hideProductionStrip ? [production.slug] : allProductions.map((p) => p.slug)
  );
  const [totalBudgetUsd, setTotalBudgetUsd] = useState<number>(() =>
    Math.max(500, (production.defaultBudgetUsd || 1500) * (hideProductionStrip ? 2 : 4))
  );
  const [durationDays, setDurationDays] = useState<number>(60);
  const [primaryObjective, setPrimaryObjective] = useState<string>(
    'Synchronized B2B lead generation, brand awareness, and cross-platform upselling'
  );
  const [targetMarkets, setTargetMarkets] = useState<string>(defaultMarketsString);
  const [briefNotes, setBriefNotes] = useState<string>(defaultBriefNotes);
  const [isGeneratingMulti, setIsGeneratingMulti] = useState<boolean>(false);

  // Paid Ads controls
  const [selectedAdPlatforms, setSelectedAdPlatforms] = useState<PaidAdPlatformId[]>([
    'meta',
    'whatsapp_ctwa',
    'tiktok',
    'google_search',
  ]);
  const [adsOffer, setAdsOffer] = useState<string>(
    'Book a free 15-minute Arabic/English live demo + guided onboarding'
  );
  const [adsMonthlyBudget, setAdsMonthlyBudget] = useState<number>(
    production.defaultBudgetUsd || 1500
  );
  const [isGeneratingAds, setIsGeneratingAds] = useState<boolean>(false);

  // On-demand AI Multimodal Creatives (Image / Video / Voice) keyed by card ID
  const [aiImages, setAiImages] = useState<Record<string, string>>({});
  const [aiVideos, setAiVideos] = useState<Record<string, string>>({});
  const [aiVoices, setAiVoices] = useState<Record<string, string>>({});
  const [loadingAssetKey, setLoadingAssetKey] = useState<string | null>(null);

  const clientContextKey = production.auditKey || production.slug;
  useEffect(() => {
    setSelectedSlugs(hideProductionStrip ? [production.slug] : allProductions.map((p) => p.slug));
    setTargetMarkets(defaultMarketsString);
    setBriefNotes(defaultBriefNotes);
    setAdsMonthlyBudget(production.defaultBudgetUsd || 1500);
    setTotalBudgetUsd(Math.max(500, (production.defaultBudgetUsd || 1500) * (hideProductionStrip ? 2 : 4)));
    setAiImages({});
    setAiVideos({});
    setAiVoices({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientContextKey, hideProductionStrip, defaultMarketsString, defaultBriefNotes, production.defaultBudgetUsd]);

  const selectedProductionObjects = useMemo(
    () =>
      hideProductionStrip
        ? [production]
        : allProductions.filter((p) => selectedSlugs.includes(p.slug)),
    [hideProductionStrip, production, allProductions, selectedSlugs]
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', 'Clipboard copy was blocked by the browser.');
    }
  };

  const toggleProductionSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const toggleAdPlatform = (platform: PaidAdPlatformId) => {
    setSelectedAdPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const handleGenerateMultiCampaign = async () => {
    if (selectedProductionObjects.length === 0) {
      onNotify('error', 'Select at least one live production for the multi-campaign program.');
      return;
    }
    setIsGeneratingMulti(true);
    const loadId = actionFeedback.showLoading(
      'Generating Multi-Campaign Master Plan',
      'جاري توليد خطة الحملات المتعددة',
      {
        mode: 'overlay',
        detailEn: 'Allocating budgets, creative angles, and cross-channel KPIs…',
        detailAr: 'توزيع الميزانيات والزوايا الإبداعية ومؤشرات الأداء عبر القنوات…',
      }
    );
    try {
      const res = await fetch('/api/generate-multi-campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          productions: selectedProductionObjects,
          totalBudgetUsd,
          durationDays,
          primaryObjective,
          targetMarkets,
          briefNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد خطة الحملات المتعددة' : 'Multi-Campaign Plan', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const errMsg = extractApiErrorMessage(data, 'Multi-campaign generation failed.', isAr);
        actionFeedback.showError(errMsg, errMsg, handleGenerateMultiCampaign);
        throw new Error(errMsg);
      }
      onUpdateMultiCampaign(data.plan);
      actionFeedback.showSuccess(
        'Multi-Campaign Master Plan generated',
        'تم توليد خطة الحملات المتعددة بنجاح'
      );
      onNotify(
        'success',
        `Multi-Campaign Master Plan generated across ${selectedProductionObjects.length} live productions.`
      );
    } catch (err) {
      actionFeedback.dismiss(loadId);
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to generate multi-campaign plan.'
      );
    } finally {
      actionFeedback.dismiss(loadId);
      setIsGeneratingMulti(false);
    }
  };

  const handleGenerateAdsKit = async () => {
    if (selectedAdPlatforms.length === 0) {
      onNotify('error', 'Select at least one ad platform.');
      return;
    }
    setIsGeneratingAds(true);
    try {
      const res = await fetch('/api/generate-ads-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          productionSlug: production.slug,
          productionNameEn: production.nameEn,
          productionNameAr: production.nameAr,
          productionUrl: production.url,
          sectorEn: production.sectorEn,
          summaryEn: production.summaryEn,
          campaignOffer: adsOffer,
          monthlyBudgetUsd: adsMonthlyBudget,
          targetMarkets: production.targetMarkets,
          platforms: selectedAdPlatforms,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد حزمة الإعلانات المدفوعة' : 'Paid Ads Matrix', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'Paid Ads generation failed.', isAr));
      }
      onUpdateAdsKit(data.adsKit);
      onNotify(
        'success',
        `Paid Ads Matrix generated for ${production.nameEn} across ${selectedAdPlatforms.length} platforms.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate Paid Ads kit.');
    } finally {
      setIsGeneratingAds(false);
    }
  };

  const extractApiError = (res: Response, data: Record<string, unknown>, fallback: string): string => {
    if (res.status === 402) {
      const msg402 = formatBilling402Context(data, fallback, isAr);
      onBillingRequired?.(msg402);
      return msg402;
    }
    const rawMsg = extractApiErrorMessage(data, '', isAr);
    return rawMsg ? `${rawMsg} (HTTP ${res.status})` : `${fallback} (HTTP ${res.status})`;
  };

  const handleGenerateCardImage = async (key: string, prompt: string, aspectRatio = '16:9') => {
    setLoadingAssetKey(`img:${key}`);
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({ tenantSlug: production.slug, clientId: production.clientId, prompt, aspectRatio, quality: 'standard' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiError(res, data, 'AI image generation failed'));
      setAiImages((prev) => ({ ...prev, [key]: data.imageDataUrl }));
      onNotify('success', 'AI campaign visual generated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI image generation failed.');
    } finally {
      setLoadingAssetKey(null);
    }
  };

  const handleGenerateCardVideo = async (key: string, prompt: string, aspectRatio: '16:9' | '9:16' = '16:9') => {
    setLoadingAssetKey(`vid:${key}`);
    try {
      const res = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          prompt,
          aspectRatio,
          durationSec: 6,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiError(res, data, 'AI video generation failed'));
      setAiVideos((prev) => ({ ...prev, [key]: data.videoDataUrl }));
      onNotify('success', 'AI 6-second promo video generated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI video generation failed.');
    } finally {
      setLoadingAssetKey(null);
    }
  };

  const handleGenerateCardVoice = async (key: string, text: string, lang: 'en' | 'ar') => {
    const voiceKey = `${key}:${lang}`;
    setLoadingAssetKey(`aud:${voiceKey}`);
    try {
      const res = await fetch('/api/ai/generate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          mode: 'single',
          language: lang,
          voice: lang === 'ar' ? 'Charon' : 'Kore',
          style: 'Energetic, authoritative commercial voiceover',
          text,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiError(res, data, 'AI voiceover generation failed'));
      setAiVoices((prev) => ({ ...prev, [voiceKey]: data.audioDataUrl }));
      onNotify('success', `${lang === 'ar' ? 'Arabic' : 'English'} AI voiceover ready.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI voiceover generation failed.');
    } finally {
      setLoadingAssetKey(null);
    }
  };

  const handleExportMultiCampaignMd = () => {
    if (!multiCampaignPlan) return;
    const lines: string[] = [
      `# ${multiCampaignPlan.programTitle.en} | ${multiCampaignPlan.programTitle.ar}`,
      '',
      `- Total Budget: $${multiCampaignPlan.totalBudgetUsd.toLocaleString()} USD`,
      `- Duration: ${multiCampaignPlan.durationDays} Days`,
      `- Generated: ${multiCampaignPlan.generatedAt}`,
      '',
      '## Executive Overview',
      multiCampaignPlan.executiveOverview.en,
      '',
      multiCampaignPlan.executiveOverview.ar,
      '',
      '## Campaigns',
      ...multiCampaignPlan.campaigns.flatMap((c) => [
        `### ${c.campaignCode}: ${c.name.en} / ${c.name.ar}`,
        `- Funnel Stage: ${c.funnelStage} | Budget: $${c.budgetUsd.toLocaleString()} (${c.budgetSharePercent}%) | Duration: ${c.durationDays}d`,
        `- Platforms: ${c.platformsInvolved.join(', ')}`,
        `- Channels: ${c.channels.join(', ')}`,
        `- Core Hook (EN): ${c.coreHook.en}`,
        `- Core Hook (AR): ${c.coreHook.ar}`,
        `- KPI Target: ${c.kpiTarget.en}`,
        `- Voiceover (EN): ${c.voiceoverScriptEn}`,
        `- Voiceover (AR): ${c.voiceoverScriptAr}`,
        '',
      ]),
    ];
    const safeSlug = (production.nameEn || production.slug)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42);
    triggerDownload(
      `${safeSlug || 'client'}-multi-campaign-program.md`,
      lines.join('\n'),
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportAdsCsv = () => {
    if (!adsKit) return;
    const header = [
      'Platform',
      'Objective',
      'Daily Budget USD',
      'Est CTR',
      'Est CPL',
      'Variant',
      'Hook EN',
      'Hook AR',
      'Primary Text EN',
      'Primary Text AR',
      'CTA EN',
      'CTA AR',
    ];
    const rows = adsKit.adSets.flatMap((set) =>
      set.variations.map((v) =>
        [
          set.platformLabel,
          set.objective,
          set.dailyBudgetUsd,
          set.estimatedCtr,
          set.estimatedCplUsd,
          v.variantLabel,
          v.hookEn,
          v.hookAr,
          v.primaryTextEn,
          v.primaryTextAr,
          v.ctaEn,
          v.ctaAr,
        ]
          .map(safeCsvCell)
          .join(',')
      )
    );
    triggerDownload(
      `${adsKit.productionSlug}-paid-ads-matrix.csv`,
      [header.map(safeCsvCell).join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            {clientBrandVisual.logoUrl ? (
              <img
                src={clientBrandVisual.logoUrl}
                alt={production.nameEn}
                className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <span
                className="w-10 h-10 rounded-lg text-white font-mono-tabular text-xs font-bold inline-flex items-center justify-center shrink-0"
                style={{ backgroundColor: clientBrandVisual.primary }}
              >
                {clientBrandVisual.monogram}
              </span>
            )}
            <div className="space-y-1">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Multi-Campaigns &amp; Paid Ads Studio — {production.nameEn}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Orchestrate synchronized multi-platform marketing campaigns and generate A/B paid ads with on-demand AI images, 6s promo videos, and bilingual voiceovers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            {(multiCampaignPlan || adsKit) && (
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'multi' && multiCampaignPlan) {
                    onUpdateMultiCampaign(multiCampaignPlan);
                  } else if (adsKit) {
                    onUpdateAdsKit(adsKit);
                  } else if (multiCampaignPlan) {
                    onUpdateMultiCampaign(multiCampaignPlan);
                  }
                  onNotify(
                    'success',
                    isAr
                      ? `تم حفظ مخرجات الحملات والإعلانات للعميل ${production.nameAr}.`
                      : `Campaigns & ads saved to client ${production.nameEn}.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ للعميل' : 'Save to Client'}</span>
              </button>
            )}

            {/* Language Mode Switch */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'bilingual', label: 'AR + EN' },
                  { id: 'ar', label: 'العربية' },
                  { id: 'en', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeViewMode(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Workspace Sub-tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 -mb-1">
          <button
            type="button"
            onClick={() => setActiveTab('multi')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'multi'
                ? 'bg-slate-900 dark:bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              Multi-Campaign Orchestrator{' '}
              <span className="font-arabic opacity-80">· الحملات المتعددة</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ads')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'ads'
                ? 'bg-slate-900 dark:bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>
              Paid Ads Generator ({production.nameEn.split(' ')[0]}){' '}
              <span className="font-arabic opacity-80">· مولّد الإعلانات</span>
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: MULTI-CAMPAIGN ORCHESTRATOR */}
      {activeTab === 'multi' && (
        <div className="p-6 space-y-6">
          {/* Configuration Form */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-4">
            {!hideProductionStrip && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    1. Select Live Productions to Coordinate ({selectedSlugs.length} of {allProductions.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSlugs(
                        selectedSlugs.length === allProductions.length
                          ? [production.slug]
                          : allProductions.map((p) => p.slug)
                      )
                    }
                    className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    {selectedSlugs.length === allProductions.length ? 'Only Active Platform' : 'Select All'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {allProductions.map((prod) => {
                    const checked = selectedSlugs.includes(prod.slug);
                    return (
                      <label
                        key={prod.slug}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-teal-50/80 dark:bg-teal-950/50 border-teal-300 dark:border-teal-800 text-teal-950 dark:text-teal-100 font-medium'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProductionSlug(prod.slug)}
                          className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                        <span className="truncate">{prod.nameEn}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Total Budget (USD)
                </label>
                <input
                  type="number"
                  min={500}
                  max={500000}
                  value={totalBudgetUsd}
                  onChange={(e) => setTotalBudgetUsd(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Program Window
                </label>
                <select
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value={30}>30-Day Launch Sprint</option>
                  <option value={60}>60-Day Growth Program</option>
                  <option value={90}>90-Day Quarterly Program</option>
                </select>
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Markets
                </label>
                <input
                  type="text"
                  value={targetMarkets}
                  onChange={(e) => setTargetMarkets(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Primary Growth Objective
                </label>
                <input
                  type="text"
                  value={primaryObjective}
                  onChange={(e) => setPrimaryObjective(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Seasonal / Offer Focus (Optional)
                </label>
                <input
                  type="text"
                  value={briefNotes}
                  onChange={(e) => setBriefNotes(e.target.value)}
                  placeholder="e.g. Ramadan B2B bundle, Riyadh expansion, fleet onboarding offer..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleGenerateMultiCampaign}
                disabled={isGeneratingMulti}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                {isGeneratingMulti ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Orchestrating Multi-Campaign Program...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {multiCampaignPlan
                        ? 'Regenerate Multi-Campaign Plan'
                        : 'Generate Multi-Campaign Program'}
                    </span>
                  </>
                )}
              </button>

              {multiCampaignPlan && (
                <button
                  type="button"
                  onClick={handleExportMultiCampaignMd}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Playbook (.MD)</span>
                </button>
              )}
            </div>
          </div>

          {/* Multi-Campaign Output */}
          {multiCampaignPlan && (
            <div className="space-y-6">
              {/* Program Header & Thesis */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <BilingualBlock
                    text={multiCampaignPlan.programTitle}
                    viewMode={viewMode}
                    as="h3"
                    className="text-lg font-bold text-slate-900 dark:text-slate-100"
                  />
                  <span className="font-mono-tabular text-sm font-semibold text-teal-700 dark:text-teal-300">
                    ${multiCampaignPlan.totalBudgetUsd.toLocaleString()} · {multiCampaignPlan.durationDays} Days
                  </span>
                </div>
                <BilingualBlock
                  text={multiCampaignPlan.executiveOverview}
                  viewMode={viewMode}
                  className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                />
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Shared Audience &amp; Cross-Selling Thesis · استراتيجية الجمهور المشترك
                  </p>
                  <BilingualBlock
                    text={multiCampaignPlan.sharedAudienceThesis}
                    viewMode={viewMode}
                    className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed"
                  />
                </div>
              </div>

              {/* Synchronized Campaigns with On-Demand AI Visual, Video & Voice */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Synchronized Portfolio Campaigns ({multiCampaignPlan.campaigns.length})
                </h3>
                <div className="space-y-4">
                  {multiCampaignPlan.campaigns.map((camp) => {
                    const cardKey = `mc-${camp.campaignCode}`;
                    const generatedImg = aiImages[cardKey];
                    const generatedVid = aiVideos[cardKey];
                    const voiceEn = aiVoices[`${cardKey}:en`];
                    const voiceAr = aiVoices[`${cardKey}:ar`];

                    return (
                      <article
                        key={camp.campaignCode}
                        className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 bg-white dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-teal-700 dark:text-teal-300 font-semibold">
                              <span>{camp.campaignCode}</span>
                              <span>·</span>
                              <span className="uppercase">{camp.funnelStage}</span>
                              <span>·</span>
                              <span>{camp.platformsInvolved.join(' + ')}</span>
                            </div>
                            <BilingualBlock
                              text={camp.name}
                              viewMode={viewMode}
                              as="h4"
                              className="text-base font-bold text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div className="text-right font-mono-tabular shrink-0">
                            <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                              ${Number(camp.budgetUsd || 0).toLocaleString()}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {camp.budgetSharePercent}% share · {camp.durationDays}d
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
                          <div>
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Core Campaign Hook
                            </p>
                            <BilingualBlock
                              text={camp.coreHook}
                              viewMode={viewMode}
                              className="text-slate-800 dark:text-slate-200 leading-relaxed"
                            />
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Target Audience &amp; Channels
                            </p>
                            <BilingualBlock
                              text={camp.targetAudience}
                              viewMode={viewMode}
                              className="text-slate-700 dark:text-slate-300 leading-relaxed"
                            />
                            <p className="mt-1.5 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                              {camp.channels.join(' · ')}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Target KPI Outcome
                            </p>
                            <BilingualBlock
                              text={camp.kpiTarget}
                              viewMode={viewMode}
                              className="text-teal-800 dark:text-teal-300 font-medium leading-relaxed"
                            />
                          </div>
                        </div>

                        {/* Multimodal Creative Generator Bar */}
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateCardImage(cardKey, camp.creativeVisualPrompt, '16:9')
                            }
                            disabled={Boolean(loadingAssetKey)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                          >
                            {loadingAssetKey === `img:${cardKey}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5" />
                            )}
                            <span>{generatedImg ? 'Regen AI Image' : 'Generate AI Image'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateCardVideo(cardKey, camp.promoVideoPrompt, '16:9')
                            }
                            disabled={Boolean(loadingAssetKey)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"
                          >
                            {loadingAssetKey === `vid:${cardKey}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Film className="w-3.5 h-3.5" />
                            )}
                            <span>{generatedVid ? 'Regen AI Video (6s)' : 'Generate AI Video (6s)'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateCardVoice(cardKey, camp.voiceoverScriptEn, 'en')
                            }
                            disabled={Boolean(loadingAssetKey)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                          >
                            {loadingAssetKey === `aud:${cardKey}:en` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>Voice EN</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateCardVoice(cardKey, camp.voiceoverScriptAr, 'ar')
                            }
                            disabled={Boolean(loadingAssetKey)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium font-arabic text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                          >
                            {loadingAssetKey === `aud:${cardKey}:ar` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>صوت عربي</span>
                          </button>
                        </div>

                        {/* Rendered AI Assets Preview */}
                        {(generatedImg || generatedVid || voiceEn || voiceAr) && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                            {generatedImg && (
                              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    AI Campaign Image
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDataUrlDownload(
                                        generatedImg,
                                        `${camp.campaignCode.toLowerCase()}-visual.png`
                                      )
                                    }
                                    className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                                  >
                                    Download PNG
                                  </button>
                                </div>
                                <img
                                  src={generatedImg}
                                  alt={camp.name.en}
                                  className="w-full h-auto rounded-md border border-slate-200 dark:border-slate-800"
                                />
                              </div>
                            )}

                            {generatedVid && (
                              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    AI Commercial Video (6s · 720p)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDataUrlDownload(
                                        generatedVid,
                                        `${camp.campaignCode.toLowerCase()}-promo.mp4`
                                      )
                                    }
                                    className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                                  >
                                    Download MP4
                                  </button>
                                </div>
                                <video
                                  src={generatedVid}
                                  controls
                                  playsInline
                                  className="w-full rounded-md bg-slate-950"
                                />
                              </div>
                            )}

                            {voiceEn && (
                              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1.5 bg-slate-50/70 dark:bg-slate-950/60">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                                    English Voiceover (.WAV)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDataUrlDownload(
                                        voiceEn,
                                        `${camp.campaignCode.toLowerCase()}-voice-en.wav`
                                      )
                                    }
                                    className="text-teal-700 dark:text-teal-300 hover:underline"
                                  >
                                    Download
                                  </button>
                                </div>
                                <audio controls src={voiceEn} className="w-full h-9" />
                              </div>
                            )}

                            {voiceAr && (
                              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1.5 bg-slate-50/70 dark:bg-slate-950/60">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                                    Arabic Voiceover (.WAV)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDataUrlDownload(
                                        voiceAr,
                                        `${camp.campaignCode.toLowerCase()}-voice-ar.wav`
                                      )
                                    }
                                    className="text-teal-700 dark:text-teal-300 hover:underline"
                                  >
                                    Download
                                  </button>
                                </div>
                                <audio controls src={voiceAr} className="w-full h-9" />
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Rollout Timeline Waves */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Synchronized Rollout Waves · موجات الإطلاق المتسلسلة
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {multiCampaignPlan.launchTimeline.map((wave) => (
                    <div
                      key={wave.waveNumber}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2"
                    >
                      <div className="text-xs font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                        Wave 0{wave.waveNumber} · {wave.timeframeLabel}
                      </div>
                      <BilingualBlock
                        text={wave.focusTitle}
                        viewMode={viewMode}
                        as="h4"
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <BilingualBlock
                        text={wave.actions}
                        viewMode={viewMode}
                        className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PAID ADS GENERATOR */}
      {activeTab === 'ads' && (
        <div className="p-6 space-y-6">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-4">
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Target Ad Networks for {production.nameEn}
              </span>
              <div className="flex flex-wrap gap-2">
                {AD_PLATFORM_OPTIONS.map((opt) => {
                  const active = selectedAdPlatforms.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleAdPlatform(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        active
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Core Ad Offer / Conversion Hook
                </label>
                <input
                  type="text"
                  value={adsOffer}
                  onChange={(e) => setAdsOffer(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Monthly Ad Spend (USD)
                </label>
                <input
                  type="number"
                  min={200}
                  max={250000}
                  value={adsMonthlyBudget}
                  onChange={(e) => setAdsMonthlyBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleGenerateAdsKit}
                disabled={isGeneratingAds}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                {isGeneratingAds ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Building A/B Paid Ads Matrix...</span>
                  </>
                ) : (
                  <>
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>{adsKit ? 'Regenerate Paid Ads Kit' : 'Generate Paid Ads Matrix'}</span>
                  </>
                )}
              </button>

              {adsKit && (
                <button
                  type="button"
                  onClick={handleExportAdsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Ads Sheet (.CSV)</span>
                </button>
              )}
            </div>
          </div>

          {adsKit && (
            <div className="space-y-6">
              {/* Bidding, Structure & Negative Keywords */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    Account &amp; Campaign Structure
                  </h3>
                  <BilingualBlock
                    text={adsKit.campaignStructureSummary}
                    viewMode={viewMode}
                    className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                  />
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    Bidding &amp; Retargeting Rules
                  </h3>
                  <BilingualBlock
                    text={adsKit.biddingStrategy}
                    viewMode={viewMode}
                    className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                  />
                  <BilingualBlock
                    text={adsKit.retargetingRules}
                    viewMode={viewMode}
                    className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-1"
                  />
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      Negative Keywords ({adsKit.negativeKeywords.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('neg-kw', adsKit.negativeKeywords.join('\n'))
                      }
                      className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                    >
                      {copiedKey === 'neg-kw' ? 'Copied' : 'Copy List'}
                    </button>
                  </div>
                  <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400 leading-relaxed">
                    {adsKit.negativeKeywords.join(' · ')}
                  </p>
                </div>
              </div>

              {/* Platform Ad Sets */}
              <div className="space-y-4">
                {adsKit.adSets.map((set) => {
                  const adKey = `ad-${adsKit.productionSlug}-${set.platform}`;
                  const adImg = aiImages[adKey];
                  const adVid = aiVideos[adKey];
                  const adVoiceAr = aiVoices[`${adKey}:ar`];
                  const adVoiceEn = aiVoices[`${adKey}:en`];
                  const isVertical = set.platform === 'tiktok' || set.platform === 'snapchat';

                  return (
                    <article
                      key={set.platform}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 bg-white dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div>
                          <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {set.platformLabel}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Objective: {set.objective}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 text-xs font-mono-tabular">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Daily: </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              ${set.dailyBudgetUsd}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Est. CTR: </span>
                            <span className="font-semibold text-teal-700 dark:text-teal-300">
                              {set.estimatedCtr}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Est. CPL: </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {set.estimatedCplUsd}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Audience Targeting · استهداف الجمهور
                        </p>
                        <BilingualBlock
                          text={set.audienceTargeting}
                          viewMode={viewMode}
                          className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                        />
                      </div>

                      {/* A/B Ad Variations */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {set.variations.map((variant, idx) => {
                          const copyId = `${adKey}-v${idx}`;
                          const fullCopy = `${variant.hookEn}\n${variant.primaryTextEn}\nCTA: ${variant.ctaEn}\n\n${variant.hookAr}\n${variant.primaryTextAr}\nزر الإجراء: ${variant.ctaAr}`;
                          return (
                            <div
                              key={idx}
                              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                                  {variant.variantLabel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(copyId, fullCopy)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700"
                                >
                                  {copiedKey === copyId ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy Ad</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <BilingualBlock
                                text={{ en: variant.hookEn, ar: variant.hookAr }}
                                viewMode={viewMode}
                                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                              />
                              <BilingualBlock
                                text={{ en: variant.primaryTextEn, ar: variant.primaryTextAr }}
                                viewMode={viewMode}
                                className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                              />
                              <BilingualBlock
                                text={{
                                  en: `CTA: ${variant.ctaEn}`,
                                  ar: `الإجراء: ${variant.ctaAr}`,
                                }}
                                viewMode={viewMode}
                                className="text-xs font-semibold text-teal-700 dark:text-teal-300"
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* Ad Set Multimodal AI Creative Triggers */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleGenerateCardImage(
                              adKey,
                              set.visualPrompt,
                              isVertical ? '9:16' : '1:1'
                            )
                          }
                          disabled={Boolean(loadingAssetKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                        >
                          {loadingAssetKey === `img:${adKey}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5" />
                          )}
                          <span>AI Ad Creative ({isVertical ? '9:16' : '1:1'})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleGenerateCardVideo(
                              adKey,
                              set.videoPrompt,
                              isVertical ? '9:16' : '16:9'
                            )
                          }
                          disabled={Boolean(loadingAssetKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"
                        >
                          {loadingAssetKey === `vid:${adKey}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Film className="w-3.5 h-3.5" />
                          )}
                          <span>AI Ad Video ({isVertical ? '9:16' : '16:9'})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleGenerateCardVoice(adKey, set.voiceoverEn, 'en')}
                          disabled={Boolean(loadingAssetKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                        >
                          {loadingAssetKey === `aud:${adKey}:en` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>Ad Voice EN</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleGenerateCardVoice(adKey, set.voiceoverAr, 'ar')}
                          disabled={Boolean(loadingAssetKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium font-arabic text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                        >
                          {loadingAssetKey === `aud:${adKey}:ar` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>صوت الإعلان AR</span>
                        </button>
                      </div>

                      {(adImg || adVid || adVoiceEn || adVoiceAr) && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                          {adImg && (
                            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  AI Ad Image
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerDataUrlDownload(
                                      adImg,
                                      `${adsKit.productionSlug}-${set.platform}-ad.png`
                                    )
                                  }
                                  className="text-teal-700 dark:text-teal-300 hover:underline"
                                >
                                  Download PNG
                                </button>
                              </div>
                              <img
                                src={adImg}
                                alt={`${set.platformLabel} ad visual`}
                                className="max-h-72 mx-auto rounded-md border border-slate-200 dark:border-slate-800"
                              />
                            </div>
                          )}
                          {adVid && (
                            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  AI Ad Video
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerDataUrlDownload(
                                      adVid,
                                      `${adsKit.productionSlug}-${set.platform}-ad.mp4`
                                    )
                                  }
                                  className="text-teal-700 dark:text-teal-300 hover:underline"
                                >
                                  Download MP4
                                </button>
                              </div>
                              <video
                                src={adVid}
                                controls
                                playsInline
                                className="max-h-72 mx-auto rounded-md bg-slate-950"
                              />
                            </div>
                          )}
                          {adVoiceEn && (
                            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                English Ad Voiceover
                              </span>
                              <audio controls src={adVoiceEn} className="w-full h-9" />
                            </div>
                          )}
                          {adVoiceAr && (
                            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Arabic Ad Voiceover
                              </span>
                              <audio controls src={adVoiceAr} className="w-full h-9" />
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
