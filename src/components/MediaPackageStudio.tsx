import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Palette,
  Save,
  Send,
  Share2,
  Sparkles,
  Volume2,
  Wand2,
  Webhook,
} from 'lucide-react';
import type { CampaignGoal, ViewLanguageMode } from '../types/marketing';
import type { WorkProduction } from './ClientSwitcherBar';
import type { TenantBrandIdentity } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import type {
  MediaMarketingPackage,
  RenderedBrandAssets,
  RenderedImageAsset,
  RenderedVideoAsset,
  SocialPlatformId,
  SocialPostSpec,
  VideoAspectRatio,
} from '../types/mediaPackage';
import { buildBrandLogoSvg, getBrandPaletteColors } from '../utils/brandDocExport';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';
import { renderBrandAndFaviconKit, renderMarketingImages } from '../utils/mediaRenderer';
import { synthesizePromoVideo } from '../utils/videoSynthesizer';
import {
  downloadMediaPackageZip,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from '../utils/packageZip';

type MediaTab = 'brand' | 'images' | 'video' | 'publish';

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

interface MediaPackageStudioProps {
  production: WorkProduction;
  brandIdentity?: TenantBrandIdentity | null;
  uiLang?: UiLanguage;
  viewMode: ViewLanguageMode;
  campaignGoal: CampaignGoal;
  positioningHint?: string;
  mediaPackage: MediaMarketingPackage | null;
  authHeaders?: Record<string, string>;
  onBillingRequired?: (message: string) => void;
  onChangeViewMode: (mode: ViewLanguageMode) => void;
  onUpdatePackage: (pkg: MediaMarketingPackage) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const MEDIA_TABS: { id: MediaTab; labelEn: string; labelAr: string }[] = [
  { id: 'brand', labelEn: 'Logo & Favicons', labelAr: 'الشعار والأيقونات' },
  { id: 'images', labelEn: 'Campaign Images', labelAr: 'تصاميم الحملات' },
  { id: 'video', labelEn: 'Short Promo Video', labelAr: 'فيديو ترويجي قصير' },
  { id: 'publish', labelEn: 'Publish to Social', labelAr: 'النشر على المنصات' },
];

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

export const MediaPackageStudio: React.FC<MediaPackageStudioProps> = ({
  production,
  brandIdentity = null,
  uiLang,
  viewMode,
  campaignGoal,
  positioningHint,
  mediaPackage,
  authHeaders,
  onBillingRequired,
  onChangeViewMode,
  onUpdatePackage,
  onNotify,
}) => {
  const isAr = uiLang ? uiLang === 'ar' : viewMode === 'ar';
  const actionFeedback = useActionFeedback();
  const clientBrandVisual = useMemo(() => {
    const palette = brandIdentity ? getBrandPaletteColors(brandIdentity) : null;
    const primary = palette?.primary || production.themeColor || '#0f766e';
    const monogram = brandIdentity?.monogram?.trim() || deriveMonogram(production.nameEn, production.nameAr);
    const logoUrl = brandIdentity?.svgInnerElements
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildBrandLogoSvg(brandIdentity))}`
      : undefined;
    return { primary, monogram, logoUrl };
  }, [brandIdentity, production.themeColor, production.nameEn, production.nameAr]);
  const [activeTab, setActiveTab] = useState<MediaTab>('brand');
  const [isGeneratingSpec, setIsGeneratingSpec] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // Rendered client-side assets
  const [brandAssets, setBrandAssets] = useState<RenderedBrandAssets | null>(null);
  const [renderedImages, setRenderedImages] = useState<RenderedImageAsset[]>([]);
  const [videoRatio, setVideoRatio] = useState<VideoAspectRatio>('9:16');
  const [renderedVideos, setRenderedVideos] = useState<RenderedVideoAsset[]>([]);
  const [isRenderingVideo, setIsRenderingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);

  // Paid-tier Gemini AI Studio assets (Images, Omni Flash Video, TTS Voiceover)
  const [aiImageQuality, setAiImageQuality] = useState<'standard' | 'pro'>('standard');
  const [aiImagesByKind, setAiImagesByKind] = useState<Record<string, { dataUrl: string; filename: string }>>({});
  const [loadingAiImageKind, setLoadingAiImageKind] = useState<string | null>(null);
  const [aiVideoDuration, setAiVideoDuration] = useState<number>(6);
  const [isGeneratingAiVideo, setIsGeneratingAiVideo] = useState(false);
  const [aiVideos, setAiVideos] = useState<{ dataUrl: string; filename: string; aspectRatio: VideoAspectRatio; durationSec: number }[]>([]);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState<'en' | 'ar' | null>(null);
  const [aiVoices, setAiVoices] = useState<{ lang: 'en' | 'ar'; dataUrl: string; filename: string }[]>([]);

  // Publishing controls
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [publishLang, setPublishLang] = useState<ViewLanguageMode>('bilingual');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [isPushingWebhook, setIsPushingWebhook] = useState(false);

  // Re-render logos, favicons, and 4 PNG campaign images whenever spec or language mode updates
  useEffect(() => {
    if (!mediaPackage) {
      setBrandAssets(null);
      setRenderedImages([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [brandKit, imgs] = await Promise.all([
          renderBrandAndFaviconKit(mediaPackage.brand, mediaPackage.productionUrl),
          renderMarketingImages(
            mediaPackage.brand,
            mediaPackage.imageSpecs,
            mediaPackage.productionUrl,
            viewMode
          ),
        ]);
        if (!cancelled) {
          setBrandAssets(brandKit);
          setRenderedImages(imgs);
        }
      } catch (err) {
        if (!cancelled) {
          onNotify(
            'error',
            err instanceof Error ? err.message : 'Unable to render visual assets.'
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mediaPackage, viewMode, onNotify]);

  // Clear session-rendered media blobs when switching active client or production
  const clientContextKey = production.auditKey || production.slug;
  useEffect(() => {
    setRenderedVideos((prev) => {
      prev.forEach((v) => URL.revokeObjectURL(v.blobUrl));
      return [];
    });
    setAiImagesByKind({});
    setAiVideos([]);
    setAiVoices([]);
  }, [clientContextKey]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', 'Clipboard access was blocked by the browser.');
    }
  };

  const handleGenerateMediaPackage = async () => {
    setIsGeneratingSpec(true);
    const loadId = actionFeedback.showLoading(
      `Generating Media Package for ${production.nameEn}`,
      `جاري توليد الباقة الإعلامية لـ ${production.nameAr}`,
      {
        mode: 'overlay',
        detailEn: 'Creating logo concepts, favicons, social creatives, video storyboard & publish kits…',
        detailAr: 'إنتاج الشعارات والأيقونات وتصاميم السوشيال وسيناريو الفيديو وحزم النشر…',
      }
    );
    try {
      const enrichedPositioning = [
        positioningHint || '',
        production.tone ? `Tone: ${production.tone}` : '',
        production.notes ? `Notes: ${production.notes}` : '',
        clientBrandVisual.primary ? `Brand primary color: ${clientBrandVisual.primary}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const res = await fetch('/api/generate-media-pack', {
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
          sectorAr: production.sectorAr,
          summaryEn: production.summaryEn,
          summaryAr: production.summaryAr,
          targetMarkets: production.targetMarkets,
          campaignGoal,
          positioningHint: enrichedPositioning,
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد الباقة الإعلامية' : 'Media Package Generation', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const errMsg = extractApiErrorMessage(data, 'Failed to generate media marketing package.', isAr);
        actionFeedback.showError(errMsg, errMsg, handleGenerateMediaPackage);
        throw new Error(errMsg);
      }
      onUpdatePackage(data.mediaPackage);
      actionFeedback.showSuccess(
        `Media package generated for ${production.nameEn}`,
        `تم توليد الباقة الإعلامية الكاملة لـ ${production.nameAr}`
      );
      onNotify(
        'success',
        `Complete media package generated for ${production.nameEn}: SVG logo, 5 favicons, 4 social creatives, 12s video storyboard, and 6 platform publish kits.`
      );
    } catch (err) {
      actionFeedback.dismiss(loadId);
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Media package generation failed.'
      );
    } finally {
      actionFeedback.dismiss(loadId);
      setIsGeneratingSpec(false);
    }
  };

  const handleRenderVideo = async () => {
    if (!mediaPackage) return;
    setIsRenderingVideo(true);
    setVideoProgress(0);
    try {
      const vid = await synthesizePromoVideo({
        brand: mediaPackage.brand,
        scenes: mediaPackage.videoScenes,
        productionSlug: mediaPackage.productionSlug,
        productionUrl: mediaPackage.productionUrl,
        aspectRatio: videoRatio,
        viewMode,
        onProgress: setVideoProgress,
      });
      setRenderedVideos((prev) => {
        const filtered = prev.filter((item) => {
          if (item.aspectRatio === vid.aspectRatio) {
            URL.revokeObjectURL(item.blobUrl);
            return false;
          }
          return true;
        });
        return [vid, ...filtered];
      });
      onNotify(
        'success',
        `Short promo video (${vid.aspectRatio}, ${vid.durationSec}s) rendered and added to your downloadable package.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Video rendering failed in this browser.'
      );
    } finally {
      setIsRenderingVideo(false);
    }
  };

  const handleGenerateAiImage = async (kind: string, headlineEn: string, subheadlineEn: string) => {
    if (!mediaPackage) return;
    setLoadingAiImageKind(kind);
    const ratioMap: Record<string, string> = {
      square_feed: '1:1',
      portrait_feed: '4:5',
      story_vertical: '9:16',
      wide_banner: '16:9',
    };
    const aspectRatio = ratioMap[kind] || '1:1';
    const prompt = `High-end editorial commercial marketing photograph for ${production.nameEn} (${production.sectorEn}). Concept: ${headlineEn}. ${subheadlineEn}. Clean modern MENA executive aesthetic, realistic studio lighting, brand palette inspired by ${mediaPackage.brand.palette.primary} and ${mediaPackage.brand.palette.accent}, zero garbled text, crisp composition.`;

    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({ tenantSlug: production.slug, clientId: production.clientId, prompt, aspectRatio, quality: aiImageQuality }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد صور الحملة AI' : 'AI Campaign Image', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'AI image generation failed.', isAr));
      }
      const filename = `${mediaPackage.productionSlug}-ai-${kind}.png`;
      setAiImagesByKind((prev) => ({
        ...prev,
        [kind]: { dataUrl: data.imageDataUrl, filename },
      }));
      onNotify('success', `AI campaign visual generated (${aspectRatio}) and added to your ZIP bundle.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI image generation failed.');
    } finally {
      setLoadingAiImageKind(null);
    }
  };

  const handleGenerateAiVideo = async () => {
    if (!mediaPackage) return;
    setIsGeneratingAiVideo(true);
    const sceneSummary = mediaPackage.videoScenes
      .map((s) => `${s.headline.en}: ${s.body.en}`)
      .join(' | ');
    const prompt = `Sleek commercial promotional brand film for ${production.nameEn} (${production.sectorEn}) in Yemen and GCC markets. Story flow: ${sceneSummary}. Smooth cinematic camera movement, architectural daylight and crisp modern technology visuals, brand accent lighting in ${mediaPackage.brand.palette.primary}, clean photorealistic commercial production quality.`;

    try {
      const res = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          prompt,
          aspectRatio: videoRatio,
          durationSec: aiVideoDuration,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد الفيديو الترويجي AI' : 'AI Commercial Video', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const msg = extractApiErrorMessage(data, 'AI video generation failed', isAr);
        throw new Error(`${msg} (HTTP ${res.status})`);
      }
      const filename = `${mediaPackage.productionSlug}-ai-promo-${videoRatio.replace(':', 'x')}-${aiVideoDuration}s.mp4`;
      setAiVideos((prev) => [
        {
          dataUrl: data.videoDataUrl,
          filename,
          aspectRatio: videoRatio,
          durationSec: data.durationSec || aiVideoDuration,
        },
        ...prev.filter((v) => v.aspectRatio !== videoRatio),
      ]);
      onNotify(
        'success',
        `AI commercial promo video (${videoRatio}, ${data.durationSec || aiVideoDuration}s) generated and added to your ZIP bundle.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI video generation failed.');
    } finally {
      setIsGeneratingAiVideo(false);
    }
  };

  const handleGeneratePromoVoiceover = async (lang: 'en' | 'ar') => {
    if (!mediaPackage) return;
    setIsGeneratingVoice(lang);
    const script = mediaPackage.videoScenes
      .map((s) => (lang === 'ar' ? `${s.headline.ar}. ${s.body.ar}` : `${s.headline.en}. ${s.body.en}`))
      .join(' ');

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
          style: 'Confident, engaging executive commercial voiceover',
          text: script,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'توليد التعليق الصوتي AI' : 'AI Promo Voiceover', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const msg = extractApiErrorMessage(data, 'AI voiceover generation failed', isAr);
        throw new Error(`${msg} (HTTP ${res.status})`);
      }
      const filename = `${mediaPackage.productionSlug}-promo-voiceover-${lang}.wav`;
      setAiVoices((prev) => [
        { lang, dataUrl: data.audioDataUrl, filename },
        ...prev.filter((v) => v.lang !== lang),
      ]);
      onNotify(
        'success',
        `${lang === 'ar' ? 'Arabic' : 'English'} AI voiceover generated (.WAV) and included in your ZIP bundle.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI voiceover generation failed.');
    } finally {
      setIsGeneratingVoice(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!mediaPackage || !brandAssets) return;
    setIsZipping(true);
    try {
      await downloadMediaPackageZip({
        mediaPackage,
        brandAssets,
        images: renderedImages,
        videos: renderedVideos,
        aiImages: Object.values(aiImagesByKind),
        aiVideos: aiVideos.map((v) => ({ filename: v.filename, dataUrl: v.dataUrl })),
        aiVoices: aiVoices.map((v) => ({ filename: v.filename, dataUrl: v.dataUrl })),
      });
      onNotify(
        'success',
        `Downloaded ${mediaPackage.productionSlug}-media-marketing-package.zip.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create ZIP archive.');
    } finally {
      setIsZipping(false);
    }
  };

  const handlePaletteColorChange = (
    key: 'primary' | 'secondary' | 'accent' | 'darkBg',
    value: string
  ) => {
    if (!mediaPackage) return;
    onUpdatePackage({
      ...mediaPackage,
      brand: {
        ...mediaPackage.brand,
        palette: {
          ...mediaPackage.brand.palette,
          [key]: value,
        },
      },
    });
  };

  const handleImageHeadlineEdit = (
    index: number,
    lang: 'en' | 'ar',
    value: string
  ) => {
    if (!mediaPackage) return;
    const nextSpecs = mediaPackage.imageSpecs.map((spec, idx) =>
      idx === index
        ? { ...spec, headline: { ...spec.headline, [lang]: value } }
        : spec
    );
    onUpdatePackage({ ...mediaPackage, imageSpecs: nextSpecs });
  };

  const formatPostCopy = (post: SocialPostSpec): string => {
    const enBlock = `${post.captionEn}${post.hashtagsEn.length ? `\n\n${post.hashtagsEn.join(' ')}` : ''}`;
    const arBlock = `${post.captionAr}${post.hashtagsAr.length ? `\n\n${post.hashtagsAr.join(' ')}` : ''}`;
    if (publishLang === 'en') return `${enBlock}\n\n${post.utmUrl}`;
    if (publishLang === 'ar') return `${arBlock}\n\n${post.utmUrl}`;
    return `${arBlock}\n\n—\n\n${enBlock}\n\n${post.utmUrl}`;
  };

  const getDirectPublishHref = (post: SocialPostSpec): string => {
    const text = formatPostCopy(post);
    const encodedText = encodeURIComponent(text);
    const encodedUrl = encodeURIComponent(post.utmUrl);
    switch (post.platform) {
      case 'x': {
        const shortText =
          publishLang === 'ar'
            ? `${post.captionAr.slice(0, 210)} ${post.hashtagsAr.slice(0, 2).join(' ')}`
            : `${post.captionEn.slice(0, 210)} ${post.hashtagsEn.slice(0, 2).join(' ')}`;
        return `https://x.com/intent/tweet?text=${encodeURIComponent(shortText)}&url=${encodedUrl}`;
      }
      case 'whatsapp': {
        const digits = whatsappPhone.replace(/[^\d]/g, '');
        return digits
          ? `https://wa.me/${digits}?text=${encodedText}`
          : `https://wa.me/?text=${encodedText}`;
      }
      case 'facebook':
        return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`;
      case 'linkedin':
        return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
      case 'tiktok':
        return 'https://www.tiktok.com/upload';
      case 'instagram':
        return 'https://www.instagram.com/';
      default:
        return post.utmUrl;
    }
  };

  const getMatchingImageForPlatform = (platform: SocialPlatformId): RenderedImageAsset | null => {
    if (renderedImages.length === 0) return null;
    if (platform === 'tiktok') {
      return renderedImages.find((i) => i.kind === 'story_vertical') || renderedImages[0];
    }
    if (platform === 'instagram') {
      return renderedImages.find((i) => i.kind === 'portrait_feed') || renderedImages[0];
    }
    if (platform === 'x' || platform === 'linkedin') {
      return renderedImages.find((i) => i.kind === 'wide_banner') || renderedImages[0];
    }
    if (platform === 'whatsapp') {
      return renderedImages.find((i) => i.kind === 'story_vertical') || renderedImages[0];
    }
    return renderedImages.find((i) => i.kind === 'square_feed') || renderedImages[0];
  };

  const handleNativeShare = async (post: SocialPostSpec) => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      onNotify(
        'error',
        'Native device share is unavailable on this browser. Use the direct publish button or copy + download visual.'
      );
      return;
    }

    const text = formatPostCopy(post);
    const matchedImage = getMatchingImageForPlatform(post.platform);
    try {
      if (matchedImage && navigator.canShare) {
        const file = await dataUrlToFile(matchedImage.dataUrl, matchedImage.filename);
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: production.nameEn,
            text,
            files: [file],
          });
          handleTogglePublished(post.platform, true);
          return;
        }
      }
      await navigator.share({
        title: production.nameEn,
        text,
        url: post.utmUrl,
      });
      handleTogglePublished(post.platform, true);
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        onNotify('error', err.message);
      }
    }
  };

  const handleTogglePublished = (platform: SocialPlatformId, forcePublished?: boolean) => {
    if (!mediaPackage) return;
    const nextPublished = { ...(mediaPackage.publishedPlatforms || {}) };
    if (forcePublished === true || !nextPublished[platform]) {
      nextPublished[platform] = new Date().toISOString();
    } else {
      delete nextPublished[platform];
    }
    onUpdatePackage({
      ...mediaPackage,
      publishedPlatforms: nextPublished,
    });
  };

  const handlePushWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaPackage || !webhookUrl.trim()) return;
    setIsPushingWebhook(true);
    try {
      const res = await fetch('/api/publish-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': production.slug },
        body: JSON.stringify({
          tenantSlug: production.slug,
          clientId: production.clientId,
          webhookUrl: webhookUrl.trim(),
          payload: {
            source: `${production.nameEn} Media Studio`,
            production: {
              slug: mediaPackage.productionSlug,
              nameEn: mediaPackage.productionNameEn,
              nameAr: mediaPackage.productionNameAr,
              url: mediaPackage.productionUrl,
            },
            brandPalette: mediaPackage.brand.palette,
            socialPosts: mediaPackage.socialPosts,
            sentAt: new Date().toISOString(),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, isAr ? 'النشر التلقائي عبر الويب هوك' : 'Automated Webhook Publishing', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        throw new Error(extractApiErrorMessage(data, 'Webhook push failed.', isAr));
      }
      onNotify(
        'success',
        `Media package payload delivered to webhook (HTTP ${data.status}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Webhook push failed.');
    } finally {
      setIsPushingWebhook(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
      {/* Studio Header */}
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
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
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Media Marketing Package</span>
                <span aria-hidden="true">·</span>
                <span className="font-arabic">حزمة الهوية والمحتوى المرئي والنشر</span>
                {production.url && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-teal-700 dark:text-teal-300">
                      {production.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
                {production.nameEn} — Media Kit &amp; Social Publisher
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Creative language overlay"
              className="flex items-center gap-0.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
            >
              {(
                [
                  { id: 'bilingual', label: 'AR / EN' },
                  { id: 'en', label: 'English' },
                  { id: 'ar', label: 'العربية' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeViewMode(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === opt.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleGenerateMediaPackage}
              disabled={isGeneratingSpec}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isGeneratingSpec ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isGeneratingSpec
                  ? 'Building Kit...'
                  : mediaPackage
                  ? 'Regenerate Package'
                  : 'Generate Media Package'}
              </span>
            </button>

            {mediaPackage && (
              <button
                type="button"
                onClick={() => {
                  onUpdatePackage(mediaPackage);
                  onNotify(
                    'success',
                    isAr
                      ? `تم حفظ حزمة الميديا للعميل ${production.nameAr}.`
                      : `Media package saved to client ${production.nameEn}.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ للعميل' : 'Save to Client'}</span>
              </button>
            )}

            {mediaPackage && brandAssets && (
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isZipping}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isZipping ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Package className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                )}
                <span>Download Full .ZIP</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        {mediaPackage && (
          <nav aria-label="Media package sections" className="flex items-center gap-1 overflow-x-auto pb-1 -mb-1">
            {MEDIA_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.labelEn}{' '}
                  <span className={`font-arabic ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                    · {tab.labelAr}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Empty / Generating State */}
      {isGeneratingSpec ? (
        <div className="p-8 space-y-4">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Generating brand identity, logo SVG, 5-size favicons, 4 campaign images, video storyboard, and 6 social publishing kits for {production.nameEn}...
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-44 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
      ) : !mediaPackage ? (
        <div className="p-10 text-center space-y-5">
          <div className="max-w-xl mx-auto space-y-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create a ready-to-publish Media Marketing Package for {production.nameEn}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Generate a scalable brand logo, 5-size favicon &amp; PWA icon set, HTML OpenGraph meta tags, 4 full-resolution bilingual social images (1:1, 4:5, 9:16, 16:9), a rendered 12-second promotional video, and direct publishing packs for X, WhatsApp, Facebook, Instagram, TikTok, and LinkedIn—all downloadable as a single ZIP bundle.
            </p>
            <p dir="rtl" className="font-arabic text-sm text-slate-500 dark:text-slate-400">
              قم بتوليد حزمة تسويقية متكاملة تشمل الشعار والأيقونات وتصاميم المنصات وفيديو ترويجي قصير وجاهزية النشر المباشر والتحميل بملف ZIP واحد.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateMediaPackage}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>Generate Media Package</span>
          </button>
        </div>
      ) : (
        <div className="p-6 space-y-8">
          {/* TAB 1: BRAND, LOGO & FAVICONS */}
          {activeTab === 'brand' && brandAssets && (
            <div className="space-y-8">
              {/* Logo Mark + Wordmark Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-4 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      01. Primary Logo Mark (SVG &amp; 512px PNG)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Scalable vector emblem tailored for {production.sectorEn}.
                    </p>
                  </div>
                  <div className="flex items-center justify-center py-6 bg-slate-50 dark:bg-slate-950/60 rounded-lg border border-slate-100">
                    <img
                      src={brandAssets.logoMarkPng512}
                      alt={`${production.nameEn} logo mark`}
                      className="w-36 h-36 rounded-2xl shadow-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        triggerBlobDownload(
                          new Blob([brandAssets.logoMarkSvg], { type: 'image/svg+xml' }),
                          `${mediaPackage.productionSlug}-logo-mark.svg`
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>SVG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDataUrlDownload(
                          brandAssets.logoMarkPng512,
                          `${mediaPackage.productionSlug}-logo-512x512.png`
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PNG 512px</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-8 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        02. Bilingual Wordmark Lockup (1200 × 400)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {mediaPackage.brand.tagline.en} ·{' '}
                        <span className="font-arabic">{mediaPackage.brand.tagline.ar}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDataUrlDownload(
                          brandAssets.logoWordmarkPng,
                          `${mediaPackage.productionSlug}-wordmark-1200x400.png`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PNG</span>
                    </button>
                  </div>

                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
                    <img
                      src={brandAssets.logoWordmarkPng}
                      alt={`${production.nameEn} horizontal wordmark`}
                      className="w-full h-auto block"
                    />
                  </div>

                  {/* Live Editable Brand Palette */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <Palette className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Brand Palette (click any swatch to customize all assets live)</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(
                        [
                          { key: 'primary', label: 'Primary' },
                          { key: 'secondary', label: 'Secondary' },
                          { key: 'accent', label: 'Accent' },
                          { key: 'darkBg', label: 'Dark Canvas' },
                        ] as const
                      ).map((swatch) => (
                        <label
                          key={swatch.key}
                          className="flex items-center gap-2.5 p-2 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <input
                            type="color"
                            value={mediaPackage.brand.palette[swatch.key]}
                            onChange={(e) => handlePaletteColorChange(swatch.key, e.target.value)}
                            className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{swatch.label}</div>
                            <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 uppercase">
                              {mediaPackage.brand.palette[swatch.key]}
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Favicon & App Icon Suite */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    03. Multi-Size Favicon &amp; App Icon Pack ·{' '}
                    <span className="font-arabic">حزمة أيقونات المتصفح والهاتف</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      triggerBlobDownload(
                        new Blob([brandAssets.manifestJson], { type: 'application/json' }),
                        'site.webmanifest'
                      )
                    }
                    className="text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    Download site.webmanifest
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {brandAssets.favicons.map((fav) => (
                    <div
                      key={fav.size}
                      className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/60"
                    >
                      <div className="h-16 flex items-center justify-center">
                        <img
                          src={fav.dataUrl}
                          alt={fav.label}
                          style={{
                            width: Math.min(56, Math.max(20, fav.size)),
                            height: Math.min(56, Math.max(20, fav.size)),
                          }}
                          className="rounded"
                        />
                      </div>
                      <div className="text-center">
                        <div className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {fav.size}×{fav.size}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{fav.label}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerDataUrlDownload(fav.dataUrl, fav.filename)}
                        className="w-full py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md"
                      >
                        Download
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Copy-ready <head> HTML Snippet */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    04. Production &lt;head&gt; Favicon &amp; OpenGraph Social Tags
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopy('head-html', brandAssets.headHtmlSnippet)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    {copiedKey === 'head-html' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied HTML</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy HTML</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono-tabular overflow-x-auto leading-relaxed">
                  {brandAssets.headHtmlSnippet}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 2: CAMPAIGN IMAGES */}
          {activeTab === 'images' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-950/60">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  Every format includes an editable branded PNG template plus 1-click bespoke AI commercial photography.
                </p>
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg shrink-0">
                  {(
                    [
                      { id: 'standard', label: 'Fast AI Visual' },
                      { id: 'pro', label: 'Pro 1K Editorial' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setAiImageQuality(q.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        aiImageQuality === q.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {renderedImages.map((img, idx) => {
                  const spec = mediaPackage.imageSpecs[idx];
                  const aiVisual = aiImagesByKind[img.kind];
                  const isGeneratingThis = loadingAiImageKind === img.kind;
                  return (
                    <div
                      key={img.kind}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between bg-white dark:bg-slate-900"
                    >
                      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {img.labelEn}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                            {img.width} × {img.height} px ·{' '}
                            <span className="font-arabic">{img.labelAr}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {spec && (
                            <button
                              type="button"
                              onClick={() =>
                                handleGenerateAiImage(
                                  img.kind,
                                  spec.headline.en,
                                  spec.subheadline.en
                                )
                              }
                              disabled={Boolean(loadingAiImageKind)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors disabled:opacity-50"
                            >
                              {isGeneratingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Wand2 className="w-3.5 h-3.5" />
                              )}
                              <span>{aiVisual ? 'Regen AI Photo' : 'AI Photo'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerDataUrlDownload(img.dataUrl, img.filename)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PNG</span>
                          </button>
                        </div>
                      </div>

                      <div className="p-4 bg-slate-100/80 dark:bg-slate-950/80 flex items-center justify-center">
                        <img
                          src={img.dataUrl}
                          alt={img.labelEn}
                          className="max-h-[420px] w-auto rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs"
                        />
                      </div>

                      {aiVisual && (
                        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                              AI Generated Commercial Visual (Included in .ZIP)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                triggerDataUrlDownload(aiVisual.dataUrl, aiVisual.filename)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download AI PNG</span>
                            </button>
                          </div>
                          <img
                            src={aiVisual.dataUrl}
                            alt={`AI generated visual for ${img.labelEn}`}
                            className="max-h-[340px] mx-auto w-auto rounded-lg border border-slate-200 dark:border-slate-800"
                          />
                        </div>
                      )}

                      {spec && (
                        <div className="p-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/50 dark:bg-slate-950/60">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Headline (EN)
                            </label>
                            <input
                              type="text"
                              value={spec.headline.en}
                              onChange={(e) => handleImageHeadlineEdit(idx, 'en', e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              العنوان الرئيسي (AR)
                            </label>
                            <input
                              type="text"
                              dir="rtl"
                              value={spec.headline.ar}
                              onChange={(e) => handleImageHeadlineEdit(idx, 'ar', e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-arabic bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: SHORT PROMO VIDEO & AI VOICEOVER */}
          {activeTab === 'video' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-4 p-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/60 dark:bg-slate-950/60">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      AI Promo Video Studio &amp; Kinetic Motion Renderer
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Generate a real AI commercial video (720p) or render a branded 12-second bilingual kinetic reel, plus English/Arabic AI voiceovers—all auto-bundled into your .ZIP download.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="flex items-center gap-0.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                      {(
                        [
                          { id: '9:16', label: '9:16 Reels / TikTok' },
                          { id: '16:9', label: '16:9 X / LinkedIn' },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setVideoRatio(r.id)}
                          disabled={isRenderingVideo || isGeneratingAiVideo}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                            videoRatio === r.id
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="AI video duration"
                      value={aiVideoDuration}
                      onChange={(e) => setAiVideoDuration(Number(e.target.value))}
                      disabled={isGeneratingAiVideo}
                      className="px-2.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value={5}>5s AI</option>
                      <option value={6}>6s AI</option>
                      <option value={8}>8s AI</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleGenerateAiVideo}
                      disabled={isGeneratingAiVideo || isRenderingVideo}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {isGeneratingAiVideo ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Generating AI Video...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Generate AI Video</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleRenderVideo}
                      disabled={isRenderingVideo || isGeneratingAiVideo}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {isRenderingVideo ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span className="font-mono-tabular">Rendering {videoProgress}%</span>
                        </>
                      ) : (
                        <>
                          <Film className="w-3.5 h-3.5" />
                          <span>12s Branded Reel</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Bilingual AI Voiceover Strip */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <Volume2 className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0" />
                    <span>Synthesize studio AI voiceover (.WAV) from your 4-scene storyboard:</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGeneratePromoVoiceover('en')}
                      disabled={Boolean(isGeneratingVoice)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                    >
                      {isGeneratingVoice === 'en' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>English Voiceover</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGeneratePromoVoiceover('ar')}
                      disabled={Boolean(isGeneratingVoice)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium font-arabic text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                    >
                      {isGeneratingVoice === 'ar' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>تعليق صوتي عربي</span>
                    </button>
                  </div>
                </div>

                {aiVoices.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {aiVoices.map((v) => (
                      <div
                        key={v.filename}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {v.lang === 'ar' ? 'Arabic AI Voiceover (.WAV)' : 'English AI Voiceover (.WAV)'}
                          </span>
                          <button
                            type="button"
                            onClick={() => triggerDataUrlDownload(v.dataUrl, v.filename)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </button>
                        </div>
                        <audio controls src={v.dataUrl} className="w-full h-9" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {aiVideos.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {aiVideos.map((vid) => (
                    <div
                      key={vid.filename}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900"
                    >
                      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            AI Generated Promo Video ({vid.aspectRatio})
                          </div>
                          <div className="text-xs font-mono-tabular text-teal-700 dark:text-teal-300">
                            720p · {vid.durationSec}s · MP4 · Included in .ZIP
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerDataUrlDownload(vid.dataUrl, vid.filename)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download MP4</span>
                        </button>
                      </div>
                      <div className="p-4 bg-slate-950 flex items-center justify-center">
                        <video
                          src={vid.dataUrl}
                          controls
                          playsInline
                          className="max-h-[420px] w-auto rounded-lg"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isRenderingVideo && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Recording 12-second 30fps motion video ({videoRatio})...</span>
                    <span className="font-mono-tabular font-semibold">{videoProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 transition-all duration-150"
                      style={{ width: `${videoProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Rendered Video Players */}
              {renderedVideos.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {renderedVideos.map((vid) => (
                    <div
                      key={vid.filename}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900"
                    >
                      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {vid.aspectRatio === '9:16'
                              ? 'Vertical Promo Reel (9:16)'
                              : 'Widescreen Promo Video (16:9)'}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                            {vid.width}×{vid.height} · {vid.durationSec}s · {vid.extension.toUpperCase()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerBlobDownload(vid.blob, vid.filename)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Video</span>
                        </button>
                      </div>
                      <div className="p-4 bg-slate-950 flex items-center justify-center">
                        <video
                          src={vid.blobUrl}
                          controls
                          playsInline
                          className="max-h-[420px] w-auto rounded-lg"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 4-Scene Storyboard Breakdown */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  4-Scene Kinetic Storyboard · <span className="font-arabic">سيناريو المشاهد الأربعة</span>
                </h4>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {mediaPackage.videoScenes.map((scene) => (
                    <div
                      key={scene.sceneNumber}
                      className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
                    >
                      <div className="lg:col-span-2 text-xs font-mono-tabular text-teal-700 font-semibold">
                        Scene 0{scene.sceneNumber} · {scene.durationSec}s
                      </div>
                      <div className="lg:col-span-5 space-y-1">
                        <div className="text-xs text-slate-500 dark:text-slate-400">{scene.kicker.en}</div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {scene.headline.en}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">{scene.body.en}</div>
                      </div>
                      <div
                        dir="rtl"
                        className="lg:col-span-5 space-y-1 font-arabic lg:border-s lg:border-slate-200 dark:border-slate-800 lg:ps-4"
                      >
                        <div className="text-xs text-slate-500 dark:text-slate-400">{scene.kicker.ar}</div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {scene.headline.ar}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">{scene.body.ar}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PUBLISH TO SOCIAL MEDIA */}
          {activeTab === 'publish' && (
            <div className="space-y-6">
              {/* Publish Toolbar */}
              <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-950/60 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Post Copy Language:</span>
                  <div className="flex items-center gap-0.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'bilingual', label: 'AR + EN' },
                        { id: 'ar', label: 'العربية فقط' },
                        { id: 'en', label: 'English Only' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPublishLang(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                          publishLang === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="wa-phone" className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    WhatsApp Target (Optional):
                  </label>
                  <input
                    id="wa-phone"
                    type="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="e.g. 967771234567"
                    className="w-44 px-2.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {/* 6 Social Platform Publish Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {mediaPackage.socialPosts.map((post) => {
                  const publishedAt = mediaPackage.publishedPlatforms?.[post.platform];
                  const matchedImg = getMatchingImageForPlatform(post.platform);
                  const publishHref = getDirectPublishHref(post);
                  const copyText = formatPostCopy(post);

                  return (
                    <div
                      key={post.platform}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 bg-white dark:bg-slate-900"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {post.platformLabel}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Best time: {post.bestTimeMena} · Visual: {post.recommendedAsset}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePublished(post.platform)}
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              publishedAt ? 'text-emerald-700' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                            }`}
                          >
                            <CheckCircle2
                              className={`w-4 h-4 ${
                                publishedAt ? 'text-emerald-600' : 'text-slate-300'
                              }`}
                            />
                            <span>{publishedAt ? 'Published' : 'Mark Published'}</span>
                          </button>
                        </div>

                        {/* Preview Copy */}
                        <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5 text-xs leading-relaxed">
                          {publishLang !== 'en' && (
                            <p dir="rtl" className="font-arabic text-slate-800 dark:text-slate-200 whitespace-pre-line">
                              {post.captionAr}
                              {post.hashtagsAr.length > 0 && (
                                <span className="block text-teal-700 mt-1.5">
                                  {post.hashtagsAr.join(' ')}
                                </span>
                              )}
                            </p>
                          )}
                          {publishLang === 'bilingual' && <hr className="border-slate-200 dark:border-slate-800" />}
                          {publishLang !== 'ar' && (
                            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {post.captionEn}
                              {post.hashtagsEn.length > 0 && (
                                <span className="block text-teal-700 mt-1.5">
                                  {post.hashtagsEn.join(' ')}
                                </span>
                              )}
                            </p>
                          )}
                          <div className="pt-1 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                            {post.utmUrl}
                          </div>
                        </div>
                      </div>

                      {/* Platform Action Bar */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <a
                          href={publishHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleTogglePublished(post.platform, true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {post.platform === 'instagram' || post.platform === 'tiktok'
                              ? `Open ${post.platformLabel}`
                              : `Publish to ${post.platformLabel}`}
                          </span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>

                        <button
                          type="button"
                          onClick={() => handleCopy(`post-${post.platform}`, copyText)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                        >
                          {copiedKey === `post-${post.platform}` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              <span>Copy Post</span>
                            </>
                          )}
                        </button>

                        {matchedImg && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerDataUrlDownload(matchedImg.dataUrl, matchedImg.filename)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                            <span>Visual</span>
                          </button>
                        )}

                        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                          <button
                            type="button"
                            onClick={() => handleNativeShare(post)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Share</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Automated Webhook Publisher (Make.com / Zapier / n8n / Buffer) */}
              <form
                onSubmit={handlePushWebhook}
                className="p-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-950/60 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Webhook className="w-4 h-4 text-teal-700" />
                  <span>Auto-Publish via Scheduler Webhook (Make.com, Zapier, n8n, Buffer)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Paste your automation webhook HTTPS URL to dispatch all 6 platform posts, hashtags, and UTM links in a single JSON payload.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    required
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hook.eu1.make.com/..."
                    className="flex-1 px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={isPushingWebhook}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap disabled:opacity-50"
                  >
                    {isPushingWebhook ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Layers className="w-3.5 h-3.5" />
                    )}
                    <span>Push Package</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
