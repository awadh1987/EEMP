import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  MessageSquareQuote,
  Package,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { EempBrandSettings } from '../types/enterpriseStudio';
import { extractApiErrorMessage } from '../utils/authHeaders';
import { isSafeImageDataUrl, processUploadedImageFile } from '../utils/imageUpload';
import { useActionFeedback } from './BrandedActionFeedback';

export interface SiteMediaItem {
  id: string;
  url: string;
  titleEn: string;
  titleAr: string;
  captionEn: string;
  captionAr: string;
  category: string;
}

export interface SiteFaqItem {
  id: string;
  questionEn: string;
  questionAr: string;
  answerEn: string;
  answerAr: string;
}

export interface SiteTestimonialItem {
  id: string;
  authorEn: string;
  authorAr: string;
  roleEn: string;
  roleAr: string;
  quoteEn: string;
  quoteAr: string;
}

export interface PublicSiteConfigRecord {
  tenantSlug: string;
  heroTitleEn: string;
  heroTitleAr: string;
  heroSubtitleEn: string;
  heroSubtitleAr: string;
  heroBadgeEn: string;
  heroBadgeAr: string;
  heroMediaUrl: string;
  ctaPrimaryEn: string;
  ctaPrimaryAr: string;
  ctaSecondaryEn: string;
  ctaSecondaryAr: string;
  mediaGallery: SiteMediaItem[];
  sectionsVisibility: Record<string, boolean>;
  faqs: SiteFaqItem[];
  testimonials: SiteTestimonialItem[];
  footerTextEn: string;
  footerTextAr: string;
  socialLinks: Record<string, string>;
  updatedBy?: string;
  updatedAt?: string | null;
}

export interface TenantServicePackageItem {
  id: string;
  tenantSlug: string;
  packageKey: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceUsd: number;
  priceUsdStr?: string;
  billingCadence: string;
  badgeEn: string;
  badgeAr: string;
  deliverablesEn: string[];
  deliverablesAr: string[];
  ctaLabelEn: string;
  ctaLabelAr: string;
  isFeatured: boolean;
  isVisible: boolean;
  sortOrder: number;
}

interface PublicSiteMediaCmsProps {
  tenantSlug: string;
  brandSettings: EempBrandSettings;
  authHeaders: Record<string, string>;
  uiLang: UiLanguage;
  showPackagesTab?: boolean;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

type CmsSectionTab = 'hero' | 'gallery' | 'sections' | 'faqs_social' | 'packages';

const DEFAULT_SECTIONS: Record<string, boolean> = {
  hero: true,
  services: true,
  packages: true,
  mediaGallery: true,
  process: true,
  testimonials: true,
  faqs: true,
  contacts: true,
  tiers: false,
};

export const PublicSiteMediaCms: React.FC<PublicSiteMediaCmsProps> = ({
  tenantSlug,
  brandSettings,
  authHeaders,
  uiLang,
  showPackagesTab = true,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const feedback = useActionFeedback();
  const isRootEemp = tenantSlug === 'eemp';

  const [tab, setTab] = useState<CmsSectionTab>('hero');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [cfg, setCfg] = useState<PublicSiteConfigRecord>({
    tenantSlug,
    heroTitleEn: brandSettings.brandNameEn || tenantSlug,
    heroTitleAr: brandSettings.brandNameAr || tenantSlug,
    heroSubtitleEn: brandSettings.taglineEn || '',
    heroSubtitleAr: brandSettings.taglineAr || '',
    heroBadgeEn: '',
    heroBadgeAr: '',
    heroMediaUrl: '',
    ctaPrimaryEn: 'Request Quote',
    ctaPrimaryAr: 'طلب عرض سعر',
    ctaSecondaryEn: 'Login',
    ctaSecondaryAr: 'تسجيل الدخول',
    mediaGallery: [],
    sectionsVisibility: { ...DEFAULT_SECTIONS, tiers: isRootEemp },
    faqs: [],
    testimonials: [],
    footerTextEn: brandSettings.footerCopyrightEn || '',
    footerTextAr: brandSettings.footerCopyrightAr || '',
    socialLinks: {},
  });

  // New media item draft
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [newMediaTitleEn, setNewMediaTitleEn] = useState('');
  const [newMediaTitleAr, setNewMediaTitleAr] = useState('');

  // Tenant Service Packages state
  const [packages, setPackages] = useState<TenantServicePackageItem[]>([]);
  const [editingPkg, setEditingPkg] = useState<Partial<TenantServicePackageItem> | null>(null);
  const [pkgDelivEn, setPkgDelivEn] = useState('');
  const [pkgDelivAr, setPkgDelivAr] = useState('');

  const loadConfig = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    try {
      const [cfgRes, pkgRes] = await Promise.all([
        fetch(`/api/public/site-config?tenantSlug=${encodeURIComponent(tenantSlug)}`, { cache: 'no-store' }),
        showPackagesTab
          ? fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/packages`, {
              headers: { ...authHeaders, 'X-Tenant-Slug': tenantSlug },
              cache: 'no-store',
            })
          : Promise.resolve(null),
      ]);
      const cfgData = await cfgRes.json().catch(() => ({}));
      if (cfgRes.ok && cfgData.siteConfig) {
        setCfg(cfgData.siteConfig as PublicSiteConfigRecord);
      }
      if (pkgRes && pkgRes.ok) {
        const pkgData = await pkgRes.json().catch(() => ({}));
        setPackages(Array.isArray(pkgData.packages) ? pkgData.packages : []);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [tenantSlug, authHeaders, showPackagesTab]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleUploadHeroMedia = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await processUploadedImageFile(file, { maxDim: 960, quality: 0.84 });
      setCfg((prev) => ({ ...prev, heroMediaUrl: dataUrl }));
      feedback.showInfo('Hero image loaded — click Publish Site to save', 'تم تحميل صورة الواجهة — اضغط حفظ لنشرها');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image';
      feedback.showError(msg, msg);
    }
  };

  const handleUploadGalleryMedia = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await processUploadedImageFile(file, { maxDim: 720, quality: 0.82 });
      const item: SiteMediaItem = {
        id: `media_${Date.now().toString(36)}`,
        url: dataUrl,
        titleEn: newMediaTitleEn.trim() || file.name.replace(/\.[^.]+$/, ''),
        titleAr: newMediaTitleAr.trim() || newMediaTitleEn.trim() || file.name.replace(/\.[^.]+$/, ''),
        captionEn: '',
        captionAr: '',
        category: 'portfolio',
      };
      setCfg((prev) => ({ ...prev, mediaGallery: [...prev.mediaGallery, item] }));
      setNewMediaTitleEn('');
      setNewMediaTitleAr('');
      feedback.showInfo('Added to media gallery draft', 'تمت الإضافة لمعرض الأعمال');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image';
      feedback.showError(msg, msg);
    }
  };

  const handleAddGalleryUrl = () => {
    const url = newMediaUrl.trim();
    if (!url) return;
    const item: SiteMediaItem = {
      id: `media_${Date.now().toString(36)}`,
      url,
      titleEn: newMediaTitleEn.trim() || 'Showcase Visual',
      titleAr: newMediaTitleAr.trim() || newMediaTitleEn.trim() || 'نموذج عمل',
      captionEn: '',
      captionAr: '',
      category: 'portfolio',
    };
    setCfg((prev) => ({ ...prev, mediaGallery: [...prev.mediaGallery, item] }));
    setNewMediaUrl('');
    setNewMediaTitleEn('');
    setNewMediaTitleAr('');
  };

  const handleSaveSiteConfig = async () => {
    setSaving(true);
    try {
      await feedback.withFeedback(
        async () => {
          const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/site-config`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
              'X-Tenant-Slug': tenantSlug,
              'Idempotency-Key': `site-cfg-${tenantSlug}-${Date.now()}`,
            },
            body: JSON.stringify(cfg),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(extractApiErrorMessage(data, 'Failed to publish site config', isAr));
          }
          if (data.siteConfig) {
            setCfg(data.siteConfig as PublicSiteConfigRecord);
          }
          onNotify?.('success', isAr ? 'تم نشر تحديثات الموقع العام ومعرض الميديا.' : 'Public site & media studio published live.');
        },
        {
          loadingEn: 'Publishing Public Site & Media Studio…',
          loadingAr: 'جاري نشر تحديثات الموقع العام ومعرض الميديا…',
          successEn: 'Public site config published live',
          successAr: 'تم نشر إعدادات الموقع العام بنجاح',
          mode: 'overlay',
        }
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPkg) return;
    const isNew = !editingPkg.id;
    const body = {
      packageKey: editingPkg.packageKey || '',
      nameEn: editingPkg.nameEn || '',
      nameAr: editingPkg.nameAr || editingPkg.nameEn || '',
      descriptionEn: editingPkg.descriptionEn || '',
      descriptionAr: editingPkg.descriptionAr || editingPkg.descriptionEn || '',
      priceUsd: String(editingPkg.priceUsd ?? 0),
      billingCadence: editingPkg.billingCadence || 'monthly',
      badgeEn: editingPkg.badgeEn || '',
      badgeAr: editingPkg.badgeAr || '',
      deliverablesEn: pkgDelivEn.split('\n').map((s) => s.trim()).filter(Boolean),
      deliverablesAr: pkgDelivAr.split('\n').map((s) => s.trim()).filter(Boolean),
      ctaLabelEn: editingPkg.ctaLabelEn || 'Request Quote',
      ctaLabelAr: editingPkg.ctaLabelAr || 'طلب عرض سعر',
      isFeatured: Boolean(editingPkg.isFeatured),
      isVisible: editingPkg.isVisible !== false,
      sortOrder: Number(editingPkg.sortOrder) || packages.length + 1,
    };
    await feedback.withFeedback(
      async () => {
        const url = isNew
          ? `/api/tenants/${encodeURIComponent(tenantSlug)}/packages`
          : `/api/tenants/${encodeURIComponent(tenantSlug)}/packages/${encodeURIComponent(editingPkg.id!)}`;
        const res = await fetch(url, {
          method: isNew ? 'POST' : 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
            'X-Tenant-Slug': tenantSlug,
            'Idempotency-Key': `pkg-${tenantSlug}-${Date.now()}`,
          },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(extractApiErrorMessage(data, 'Failed to save service package', isAr));
        }
        const saved = data.package as TenantServicePackageItem;
        setPackages((prev) => {
          const exists = prev.some((p) => p.id === saved.id);
          const next = exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
          return next.sort((a, b) => a.sortOrder - b.sortOrder);
        });
        setEditingPkg(null);
      },
      {
        loadingEn: 'Saving client service package…',
        loadingAr: 'جاري حفظ باقة خدمات العملاء…',
        successEn: 'Client service package saved',
        successAr: 'تم حفظ باقة الخدمات بنجاح',
        mode: 'toast',
      }
    );
  };

  const handleTogglePkgVisible = async (pkg: TenantServicePackageItem) => {
    await feedback.withFeedback(
      async () => {
        const res = await fetch(
          `/api/tenants/${encodeURIComponent(tenantSlug)}/packages/${encodeURIComponent(pkg.id)}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
              'X-Tenant-Slug': tenantSlug,
              'Idempotency-Key': `pkg-vis-${pkg.id}-${Date.now()}`,
            },
            body: JSON.stringify({ isVisible: !pkg.isVisible }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Update failed', isAr));
        const updated = data.package as TenantServicePackageItem;
        setPackages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      },
      {
        loadingEn: 'Updating package visibility…',
        loadingAr: 'جاري تحديث ظهور الباقة…',
        successEn: !pkg.isVisible ? 'Package published on landing page' : 'Package hidden from landing page',
        successAr: !pkg.isVisible ? 'تم إظهار الباقة في الصفحة العامة' : 'تم إخفاء الباقة من الصفحة العامة',
        mode: 'toast',
      }
    );
  };

  const handleDeletePkg = async (pkg: TenantServicePackageItem) => {
    await feedback.withFeedback(
      async () => {
        const res = await fetch(
          `/api/tenants/${encodeURIComponent(tenantSlug)}/packages/${encodeURIComponent(pkg.id)}`,
          {
            method: 'DELETE',
            headers: { ...authHeaders, 'X-Tenant-Slug': tenantSlug },
          }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(extractApiErrorMessage(data, 'Delete failed', isAr));
        }
        setPackages((prev) => prev.filter((p) => p.id !== pkg.id));
      },
      {
        loadingEn: 'Removing service package…',
        loadingAr: 'جاري حذف الباقة…',
        successEn: 'Package removed',
        successAr: 'تم حذف الباقة',
        mode: 'toast',
      }
    );
  };

  const sectionLabels: Array<{ key: string; en: string; ar: string }> = [
    { key: 'hero', en: 'Executive Hero', ar: 'الواجهة الرئيسية (Hero)' },
    { key: 'services', en: 'Interactive Services', ar: 'الخدمات التفاعلية' },
    { key: 'packages', en: 'Client Service Packages', ar: 'باقات خدمات العملاء' },
    { key: 'mediaGallery', en: 'Media Gallery & Portfolio', ar: 'معرض الأعمال والميديا' },
    { key: 'process', en: 'Delivery Process', ar: 'آلية العمل والتنفيذ' },
    { key: 'testimonials', en: 'Client Testimonials', ar: 'آراء وشهادات العملاء' },
    { key: 'faqs', en: 'Frequently Asked Questions', ar: 'الأسئلة الشائعة' },
    { key: 'contacts', en: 'Contact & Maps', ar: 'التواصل والخريطة' },
    ...(isRootEemp ? [{ key: 'tiers', en: 'EEMP SaaS Tiers (Root Only)', ar: 'باقات EEMP SaaS (النطاق الرئيسي فقط)' }] : []),
  ];

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-brand-primary">
            <LayoutTemplate className="w-4 h-4" />
            <span>
              {isAr ? `استوديو الموقع العام والميديا (${tenantSlug})` : `Public Site & Media Studio (${tenantSlug})`}
            </span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isAr ? 'تخصيص الصفحة العامة ومعرض الأعمال وباقات العملاء' : 'Customize Public Landing, Media Gallery & Client Packages'}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadConfig()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث' : 'Reload'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveSiteConfig()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl btn-brand-primary disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isAr ? 'نشر تحديثات الموقع' : 'Publish Site Changes'}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'hero', icon: Sparkles, en: 'Hero & CTAs', ar: 'الواجهة والأزرار' },
            { id: 'gallery', icon: ImageIcon, en: `Media Gallery (${cfg.mediaGallery.length})`, ar: `معرض الميديا (${cfg.mediaGallery.length})` },
            { id: 'sections', icon: Layers, en: 'Section Visibility', ar: 'إظهار الأقسام' },
            { id: 'faqs_social', icon: MessageSquareQuote, en: 'FAQs, Reviews & Socials', ar: 'الأسئلة والشهادات والروابط' },
            ...(showPackagesTab
              ? [{ id: 'packages' as const, icon: Package, en: `Client Packages (${packages.length})`, ar: `باقات العملاء (${packages.length})` }]
              : []),
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors ${
                active
                  ? 'btn-brand-primary border-transparent'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover-border-brand'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{isAr ? item.ar : item.en}</span>
            </button>
          );
        })}
      </div>

      {/* Editor + Live Instant Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
          {tab === 'hero' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold">Hero Headline (EN)</span>
                  <input
                    type="text"
                    value={cfg.heroTitleEn}
                    onChange={(e) => setCfg({ ...cfg, heroTitleEn: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">{isAr ? 'العنوان الرئيسي (عربي)' : 'Hero Headline (AR)'}</span>
                  <input
                    type="text"
                    dir="rtl"
                    value={cfg.heroTitleAr}
                    onChange={(e) => setCfg({ ...cfg, heroTitleAr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold">Hero Subtitle (EN)</span>
                  <textarea
                    rows={3}
                    value={cfg.heroSubtitleEn}
                    onChange={(e) => setCfg({ ...cfg, heroSubtitleEn: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">{isAr ? 'الوصف الفرعي (عربي)' : 'Hero Subtitle (AR)'}</span>
                  <textarea
                    rows={3}
                    dir="rtl"
                    value={cfg.heroSubtitleAr}
                    onChange={(e) => setCfg({ ...cfg, heroSubtitleAr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold">Primary CTA (EN / AR)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cfg.ctaPrimaryEn}
                      onChange={(e) => setCfg({ ...cfg, ctaPrimaryEn: e.target.value })}
                      placeholder="Request Quote"
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={cfg.ctaPrimaryAr}
                      onChange={(e) => setCfg({ ...cfg, ctaPrimaryAr: e.target.value })}
                      placeholder="طلب عرض سعر"
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Hero Badge (EN / AR)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cfg.heroBadgeEn}
                      onChange={(e) => setCfg({ ...cfg, heroBadgeEn: e.target.value })}
                      placeholder="Full-Service Agency"
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={cfg.heroBadgeAr}
                      onChange={(e) => setCfg({ ...cfg, heroBadgeAr: e.target.value })}
                      placeholder="استوديو تسويق متكامل"
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </label>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-semibold block">{isAr ? 'صورة الواجهة (رابط HTTPS أو رفع ملف)' : 'Hero Media (Public HTTPS URL or Upload)'}</span>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={cfg.heroMediaUrl.startsWith('data:') ? '' : cfg.heroMediaUrl}
                    onChange={(e) => setCfg({ ...cfg, heroMediaUrl: e.target.value })}
                    placeholder="https://example.com/hero.jpg"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رفع صورة' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadHeroMedia(e.target.files?.[0] || null)}
                    />
                  </label>
                  {cfg.heroMediaUrl && (
                    <button
                      type="button"
                      onClick={() => setCfg({ ...cfg, heroMediaUrl: '' })}
                      className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 font-semibold"
                    >
                      {isAr ? 'إزالة' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'gallery' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  {isAr ? 'إضافة عنصر جديد إلى معرض الأعمال' : 'Add Media / Portfolio Item'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newMediaTitleEn}
                    onChange={(e) => setNewMediaTitleEn(e.target.value)}
                    placeholder="Title (EN)"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    value={newMediaTitleAr}
                    onChange={(e) => setNewMediaTitleAr(e.target.value)}
                    placeholder="العنوان (عربي)"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={newMediaUrl}
                    onChange={(e) => setNewMediaUrl(e.target.value)}
                    placeholder="https://example.com/portfolio-image.jpg"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleAddGalleryUrl}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg btn-brand-primary font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة رابط' : 'Add URL'}</span>
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-200/70 dark:bg-slate-800 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رفع صورة' : 'Upload File'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadGalleryMedia(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {cfg.mediaGallery.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                  >
                    <div className="aspect-[16/10] bg-slate-900 overflow-hidden">
                      {isSafeImageDataUrl(m.url) ? (
                        <img src={m.url} alt={m.titleEn} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <ImageIcon className="w-6 h-6" />
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">{isAr ? m.titleAr || m.titleEn : m.titleEn}</p>
                        <p className="text-[10px] text-slate-500 truncate">{m.category}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCfg((prev) => ({
                            ...prev,
                            mediaGallery: prev.mediaGallery.filter((x) => x.id !== m.id),
                          }))
                        }
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'sections' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sectionLabels.map((sec) => {
                const enabled = cfg.sectionsVisibility[sec.key] !== false;
                return (
                  <label
                    key={sec.key}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer ${
                      enabled
                        ? 'border-brand-primary bg-brand-soft'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                    }`}
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {isAr ? sec.ar : sec.en}
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        setCfg((prev) => ({
                          ...prev,
                          sectionsVisibility: {
                            ...prev.sectionsVisibility,
                            [sec.key]: e.target.checked,
                          },
                        }))
                      }
                    />
                  </label>
                );
              })}
            </div>
          )}

          {tab === 'faqs_social' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {isAr ? 'الأسئلة الشائعة (FAQs)' : 'FAQs'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCfg((prev) => ({
                        ...prev,
                        faqs: [
                          ...prev.faqs,
                          {
                            id: `faq_${Date.now().toString(36)}`,
                            questionEn: 'New question?',
                            questionAr: 'سؤال جديد؟',
                            answerEn: 'Answer details.',
                            answerAr: 'تفاصيل الإجابة.',
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg btn-brand-primary font-bold"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isAr ? 'إضافة سؤال' : 'Add FAQ'}</span>
                  </button>
                </div>
                {cfg.faqs.map((faq, idx) => (
                  <div key={faq.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={faq.questionEn}
                        onChange={(e) =>
                          setCfg((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((f, i) => (i === idx ? { ...f, questionEn: e.target.value } : f)),
                          }))
                        }
                        placeholder="Question (EN)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                      <input
                        type="text"
                        dir="rtl"
                        value={faq.questionAr}
                        onChange={(e) =>
                          setCfg((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((f, i) => (i === idx ? { ...f, questionAr: e.target.value } : f)),
                          }))
                        }
                        placeholder="السؤال (عربي)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <textarea
                        rows={2}
                        value={faq.answerEn}
                        onChange={(e) =>
                          setCfg((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((f, i) => (i === idx ? { ...f, answerEn: e.target.value } : f)),
                          }))
                        }
                        placeholder="Answer (EN)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                      <textarea
                        rows={2}
                        dir="rtl"
                        value={faq.answerAr}
                        onChange={(e) =>
                          setCfg((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((f, i) => (i === idx ? { ...f, answerAr: e.target.value } : f)),
                          }))
                        }
                        placeholder="الإجابة (عربي)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCfg((prev) => ({ ...prev, faqs: prev.faqs.filter((_, i) => i !== idx) }))
                      }
                      className="text-[11px] font-semibold text-rose-600"
                    >
                      {isAr ? 'حذف السؤال' : 'Remove FAQ'}
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white block">
                  {isAr ? 'التذييل وروابط التواصل الاجتماعي (HTTPS)' : 'Footer & Social Links (HTTPS)'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={cfg.footerTextEn}
                    onChange={(e) => setCfg({ ...cfg, footerTextEn: e.target.value })}
                    placeholder="Footer Copyright (EN)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    value={cfg.footerTextAr}
                    onChange={(e) => setCfg({ ...cfg, footerTextAr: e.target.value })}
                    placeholder="حقوق التذييل (عربي)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['website', 'instagram', 'linkedin', 'x', 'whatsapp'] as const).map((sk) => (
                    <input
                      key={sk}
                      type="text"
                      dir="ltr"
                      value={cfg.socialLinks?.[sk] || ''}
                      onChange={(e) =>
                        setCfg((prev) => ({
                          ...prev,
                          socialLinks: { ...(prev.socialLinks || {}), [sk]: e.target.value },
                        }))
                      }
                      placeholder={sk === 'whatsapp' ? '+9677...' : `https://${sk}.com/...`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'packages' && showPackagesTab && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">
                  {isAr ? 'باقات خدمات عملاء الوكالة' : 'Agency Client Service Packages'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPkg({
                      nameEn: '',
                      nameAr: '',
                      descriptionEn: '',
                      descriptionAr: '',
                      priceUsd: 750,
                      billingCadence: 'monthly',
                      ctaLabelEn: 'Request Quote',
                      ctaLabelAr: 'طلب عرض سعر',
                      isVisible: true,
                      isFeatured: false,
                      sortOrder: packages.length + 1,
                    });
                    setPkgDelivEn('');
                    setPkgDelivAr('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-brand-primary font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إضافة باقة عملاء' : 'Add Service Package'}</span>
                </button>
              </div>

              {editingPkg && (
                <form
                  onSubmit={handleSavePackage}
                  className="p-4 rounded-xl border border-brand-primary bg-brand-soft/30 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={editingPkg.nameEn || ''}
                      onChange={(e) => setEditingPkg({ ...editingPkg, nameEn: e.target.value })}
                      placeholder="Package Name (EN)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={editingPkg.nameAr || ''}
                      onChange={(e) => setEditingPkg({ ...editingPkg, nameAr: e.target.value })}
                      placeholder="اسم الباقة (عربي)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editingPkg.priceUsd ?? 0}
                      onChange={(e) => setEditingPkg({ ...editingPkg, priceUsd: Number(e.target.value) })}
                      placeholder="Price USD"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <textarea
                      rows={3}
                      value={pkgDelivEn}
                      onChange={(e) => setPkgDelivEn(e.target.value)}
                      placeholder="Deliverables EN (one per line)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <textarea
                      rows={3}
                      dir="rtl"
                      value={pkgDelivAr}
                      onChange={(e) => setPkgDelivAr(e.target.value)}
                      placeholder="المخرجات بالعربي (سطر لكل مخرج)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingPkg(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button type="submit" className="px-3.5 py-1.5 rounded-lg btn-brand-primary font-bold">
                      {isAr ? 'حفظ الباقة' : 'Save Package'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {packages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {isAr ? pkg.nameAr : pkg.nameEn} · <span className="font-mono-tabular">${pkg.priceUsdStr || pkg.priceUsd.toFixed(2)}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">{pkg.billingCadence} · {pkg.deliverablesEn.length} deliverables</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPkg(pkg);
                          setPkgDelivEn((pkg.deliverablesEn || []).join('\n'));
                          setPkgDelivAr((pkg.deliverablesAr || []).join('\n'));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold"
                      >
                        {isAr ? 'تعديل' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTogglePkgVisible(pkg)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1"
                      >
                        {pkg.isVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        <span>{pkg.isVisible ? (isAr ? 'ظاهرة' : 'Visible') : (isAr ? 'مخفية' : 'Hidden')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePkg(pkg)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Instant Live Preview Pane */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden sticky top-20">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Globe className="w-3.5 h-3.5 text-brand-primary" />
              <span>{isAr ? 'معاينة فورية حية' : 'Instant Live Preview'}</span>
            </span>
            <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded pill-brand-soft border">
              {tenantSlug}
            </span>
          </div>
          <div className="p-5 space-y-4">
            {cfg.heroBadgeEn || cfg.heroBadgeAr ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold pill-brand-soft border">
                <Sparkles className="w-3 h-3" />
                <span>{isAr ? cfg.heroBadgeAr || cfg.heroBadgeEn : cfg.heroBadgeEn || cfg.heroBadgeAr}</span>
              </span>
            ) : null}

            <h3 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {(isAr ? cfg.heroTitleAr : cfg.heroTitleEn) || (isAr ? brandSettings.brandNameAr : brandSettings.brandNameEn)}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {(isAr ? cfg.heroSubtitleAr : cfg.heroSubtitleEn) || (isAr ? brandSettings.taglineAr : brandSettings.taglineEn)}
            </p>

            {cfg.heroMediaUrl && isSafeImageDataUrl(cfg.heroMediaUrl) && (
              <div className="aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <img src={cfg.heroMediaUrl} alt="Hero preview" className="w-full h-full object-cover" />
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <span className="px-3.5 py-2 rounded-xl text-xs font-bold btn-brand-primary">
                {(isAr ? cfg.ctaPrimaryAr : cfg.ctaPrimaryEn) || (isAr ? 'طلب عرض سعر' : 'Request Quote')}
              </span>
              <span className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                {(isAr ? cfg.ctaSecondaryAr : cfg.ctaSecondaryEn) || (isAr ? 'تسجيل الدخول' : 'Login')}
              </span>
            </div>

            {cfg.mediaGallery.length > 0 && cfg.sectionsVisibility.mediaGallery !== false && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-bold text-slate-500">
                  {isAr ? 'معرض الأعمال' : 'Media Gallery'} ({cfg.mediaGallery.length})
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {cfg.mediaGallery.slice(0, 3).map((m) => (
                    <div key={m.id} className="aspect-square rounded-lg overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800">
                      {isSafeImageDataUrl(m.url) && (
                        <img src={m.url} alt={m.titleEn} className="w-full h-full object-cover" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
              {sectionLabels
                .filter((s) => cfg.sectionsVisibility[s.key] !== false)
                .map((s) => (
                  <span
                    key={s.key}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    <Check className="w-2.5 h-2.5 text-brand-primary" />
                    {isAr ? s.ar : s.en}
                  </span>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
