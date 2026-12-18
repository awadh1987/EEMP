import React, { useRef } from 'react';
import {
  Download,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  EempBrandSettings,
  EempFontPreset,
  EempLogoStyle,
  EempRadiusScale,
  StudioAdminSettings,
} from '../types/enterpriseStudio';
import type {
  StudioAccentTheme,
  StudioLightLineMode,
  StudioSurfaceTheme,
  TenantLightLineSetting,
} from '../types/endToEnd';
import type { ProductionProfile } from '../types/marketing';
import type { UiLanguage } from '../i18n/uiStrings';
import { DEFAULT_EEMP_BRAND_SETTINGS } from '../data/landingDefaults';
import {
  buildEempBrandCssExport,
  processUploadedImageFile,
} from '../utils/imageUpload';
import { triggerTextDownload } from '../utils/brandDocExport';
import { EempBrandMark } from './EempBrandMark';

interface EempBrandSettingsPanelProps {
  adminSettings: StudioAdminSettings;
  productions: ProductionProfile[];
  uiLang: UiLanguage;
  surfaceTheme: StudioSurfaceTheme;
  accentTheme: StudioAccentTheme;
  accentOptions: { id: StudioAccentTheme; label: string; labelAr: string; swatch: string }[];
  eempLightLineMode: StudioLightLineMode;
  tenantLightLineOverrides: Record<string, TenantLightLineSetting>;
  onUpdateAdminSettings: (next: StudioAdminSettings) => void;
  onChangeUiLang: (lang: UiLanguage) => void;
  onChangeSurfaceTheme: (surface: StudioSurfaceTheme) => void;
  onChangeAccentTheme: (accent: StudioAccentTheme) => void;
  onChangeEempLightLineMode: (mode: StudioLightLineMode) => void;
  onChangeTenantLightLineMode: (tenantSlug: string, setting: TenantLightLineSetting) => void;
  onAuditEvent: (action: string, details: string, severity?: 'info' | 'warning' | 'critical') => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const PRIMARY_PRESETS = [
  '#f59e0b',
  '#d97706',
  '#0f766e',
  '#047857',
  '#1d4ed8',
  '#be123c',
  '#4338ca',
  '#334155',
];

export const EempBrandSettingsPanel: React.FC<EempBrandSettingsPanelProps> = ({
  adminSettings,
  productions,
  uiLang,
  surfaceTheme,
  accentTheme,
  accentOptions,
  eempLightLineMode,
  tenantLightLineOverrides,
  onUpdateAdminSettings,
  onChangeUiLang,
  onChangeSurfaceTheme,
  onChangeAccentTheme,
  onChangeEempLightLineMode,
  onChangeTenantLightLineMode,
  onAuditEvent,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const brand: EempBrandSettings = adminSettings.brandSettings || DEFAULT_EEMP_BRAND_SETTINGS;

  const patchBrand = (patch: Partial<EempBrandSettings>) => {
    const nextBrand: EempBrandSettings = { ...brand, ...patch };
    onUpdateAdminSettings({
      ...adminSettings,
      studioNameEn: nextBrand.brandNameEn,
      studioNameAr: nextBrand.brandNameAr,
      brandSettings: nextBrand,
    });
  };

  const handleUploadCustomLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processUploadedImageFile(file, {
        maxDim: 256,
        squareCrop: true,
        quality: 0.9,
      });
      patchBrand({ customLogoDataUrl: dataUrl, logoStyle: 'custom_image' });
      onAuditEvent('eemp_brand.logo_uploaded', 'Uploaded custom EEMP brand logo.');
      onNotify('success', isAr ? 'تم رفع شعار EEMP وتحديثه في الواجهة.' : 'EEMP brand logo uploaded and applied.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to upload logo.');
    }
  };

  const handleResetEempBrand = () => {
    onUpdateAdminSettings({
      ...adminSettings,
      studioNameEn: DEFAULT_EEMP_BRAND_SETTINGS.brandNameEn,
      studioNameAr: DEFAULT_EEMP_BRAND_SETTINGS.brandNameAr,
      brandSettings: DEFAULT_EEMP_BRAND_SETTINGS,
    });
    onChangeAccentTheme('teal');
    onChangeSurfaceTheme('light');
    onAuditEvent('eemp_brand.reset', 'Reset End-to-End Marketing Platform (EEMP) brand settings to defaults.', 'warning');
    onNotify('success', isAr ? 'تمت استعادة إعدادات هوية EEMP الافتراضية.' : 'EEMP brand settings restored to defaults.');
  };

  return (
    <section className="space-y-6">
      {/* Live Brand Identity Preview Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr ? 'استوديو هوية التطبيق (EEMP Brand Settings)' : 'End-to-End Marketing Platform (EEMP) Brand Identity & UI'}
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAr
                ? 'تخصيص الشعار، والأيقونة، والألوان، والخطوط، والواجهة البيضاء لـ EEMP'
                : 'Live Brand Mark, Favicon, Color System, Typography & White-Label Controls'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerTextDownload(
                  'eemp-brand-tokens.css',
                  buildEempBrandCssExport(brand),
                  'text/css;charset=utf-8'
                );
                onNotify('success', isAr ? 'تم تصدير ملف رموز CSS لهوية EEMP.' : 'Exported eemp-brand-tokens.css.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير CSS' : 'Export Brand CSS'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerTextDownload(
                  'eemp-brand-settings.json',
                  JSON.stringify(brand, null, 2),
                  'application/json;charset=utf-8'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={handleResetEempBrand}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? 'استعادة افتراضي EEMP' : 'Reset EEMP Defaults'}</span>
            </button>
          </div>
        </div>

        {/* Real-Time Visual Preview Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-4">
            <EempBrandMark brand={brand} uiLang={uiLang} size="lg" showTagline />
            <span
              className="px-3.5 py-2 text-xs font-semibold text-white"
              style={{
                backgroundColor: brand.primaryColorHex,
                borderRadius:
                  brand.radiusScale === 'sharp'
                    ? '6px'
                    : brand.radiusScale === 'soft'
                    ? '14px'
                    : '10px',
              }}
            >
              {isAr ? 'زر أساسي تجريبي' : 'Primary Action Preview'}
            </span>
          </div>

          <div
            className="lg:col-span-6 p-5 rounded-xl text-white flex flex-wrap items-center justify-between gap-4"
            style={{ backgroundColor: brand.secondaryColorHex || '#0f172a' }}
          >
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-300 font-mono-tabular">
                {brand.shortCode} · DARK SURFACE PREVIEW
              </div>
              <div className="text-sm font-bold mt-1">
                {isAr ? brand.brandNameAr : brand.brandNameEn}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {brand.supportEmail} · {brand.websiteUrl.replace(/^https?:\/\//, '')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full border border-white/30"
                style={{ backgroundColor: brand.primaryColorHex }}
              />
              <span
                className="w-6 h-6 rounded-full border border-white/30"
                style={{ backgroundColor: brand.secondaryColorHex }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Brand Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Column 1: Core EEMP Naming, Logo Mark & White-Label Copy */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'هوية العلامة التجارية والشعار' : 'Core Brand Naming & Logo Mark'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-slate-500 mb-1">Brand Name (English)</label>
              <input
                type="text"
                value={brand.brandNameEn}
                onChange={(e) => patchBrand({ brandNameEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'الرمز المختصر' : 'Short Code'}
              </label>
              <input
                type="text"
                maxLength={5}
                value={brand.shortCode}
                onChange={(e) => patchBrand({ shortCode: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular font-bold uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">اسم العلامة (العربية)</label>
              <input
                type="text"
                dir="rtl"
                value={brand.brandNameAr}
                onChange={(e) => patchBrand({ brandNameAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'العملة الافتراضية' : 'Default Billing Currency'}
              </label>
              <select
                value={adminSettings.defaultCurrency}
                onChange={(e) =>
                  onUpdateAdminSettings({
                    ...adminSettings,
                    defaultCurrency: e.target.value as StudioAdminSettings['defaultCurrency'],
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="USD">USD ($)</option>
                <option value="SAR">SAR (ر.س)</option>
                <option value="AED">AED (د.إ)</option>
                <option value="YER">YER (ر.ي)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Tagline (English)</label>
              <input
                type="text"
                value={brand.taglineEn}
                onChange={(e) => patchBrand({ taglineEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">الشعار اللفظي (العربية)</label>
              <input
                type="text"
                dir="rtl"
                value={brand.taglineAr}
                onChange={(e) => patchBrand({ taglineAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
          </div>

          {/* Logo Style Selector + Custom Logo Upload */}
          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {isAr ? 'نمط شعار EEMP والأيقونة' : 'EEMP Logo Mark & Favicon Style'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg"
                >
                  <Upload className="w-3 h-3" />
                  <span>{isAr ? 'رفع شعار مخصص' : 'Upload Logo'}</span>
                </button>
                {brand.customLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      patchBrand({ customLogoDataUrl: '', logoStyle: 'monogram_square' })
                    }
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                    title={isAr ? 'حذف الشعار' : 'Remove custom logo'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadCustomLogo}
                  className="hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(
                [
                  ['monogram_square', 'Monogram Tile', 'مربع متدرج'],
                  ['editorial_emblem', 'Editorial Frame', 'إطار تحريري'],
                  ['geometric_hex', 'Hexagon Crest', 'سداسي هندسي'],
                  ['custom_image', 'Custom Logo', 'شعار مرفوع'],
                ] as [EempLogoStyle, string, string][]
              ).map(([styleId, en, ar]) => (
                <button
                  key={styleId}
                  type="button"
                  onClick={() => patchBrand({ logoStyle: styleId })}
                  className={`py-2 px-2.5 rounded-lg border font-medium transition-colors ${
                    brand.logoStyle === styleId
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isAr ? ar : en}
                </button>
              ))}
            </div>
          </div>

          {/* Portal Welcome & Official Brand Contact */}
          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'البريد الرسمي للدعم' : 'Support Email'}
                </label>
                <input
                  type="email"
                  value={brand.supportEmail}
                  onChange={(e) => patchBrand({ supportEmail: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'الموقع الرسمي' : 'Official Website'}
                </label>
                <input
                  type="url"
                  value={brand.websiteUrl}
                  onChange={(e) => patchBrand({ websiteUrl: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'رسالة الترحيب في بوابة العملاء (إنجليزي)' : 'Client Portal Welcome Copy (EN)'}
              </label>
              <textarea
                rows={2}
                value={brand.portalWelcomeEn}
                onChange={(e) => patchBrand({ portalWelcomeEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'رسالة الترحيب في بوابة العملاء (عربي)' : 'Client Portal Welcome Copy (AR)'}
              </label>
              <textarea
                rows={2}
                dir="rtl"
                value={brand.portalWelcomeAr}
                onChange={(e) => patchBrand({ portalWelcomeAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Footer Copyright (EN)</label>
                <input
                  type="text"
                  value={brand.footerCopyrightEn}
                  onChange={(e) => patchBrand({ footerCopyrightEn: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">حقوق النشر في التذييل (AR)</label>
                <input
                  type="text"
                  dir="rtl"
                  value={brand.footerCopyrightAr}
                  onChange={(e) => patchBrand({ footerCopyrightAr: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: Visual Theme Gallery, Colors, Radius, Fonts & Platform Flags */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr
                ? 'نظام الألوان والمظاهر واللغة (4 خلفيات × 10 ألوان)'
                : 'EEMP UI Theme Gallery, Colors & Typography'}
            </h3>
          </div>

          {/* Custom Brand Hex Colors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="block text-slate-500">
                {isAr ? 'اللون الأساسي لشعار EEMP' : 'EEMP Brand Primary Hex'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={brand.primaryColorHex}
                  onChange={(e) => patchBrand({ primaryColorHex: e.target.value })}
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={brand.primaryColorHex}
                  onChange={(e) => patchBrand({ primaryColorHex: e.target.value })}
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {PRIMARY_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => patchBrand({ primaryColorHex: hex })}
                    aria-label={`Set primary color ${hex}`}
                    className="w-5 h-5 rounded-full border border-black/15 hover:scale-110 transition-transform"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-500">
                {isAr ? 'اللون الثانوي الداكن' : 'EEMP Secondary Surface Hex'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={brand.secondaryColorHex}
                  onChange={(e) => patchBrand({ secondaryColorHex: e.target.value })}
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={brand.secondaryColorHex}
                  onChange={(e) => patchBrand({ secondaryColorHex: e.target.value })}
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <select
                  value={brand.radiusScale}
                  onChange={(e) => patchBrand({ radiusScale: e.target.value as EempRadiusScale })}
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px]"
                >
                  <option value="sharp">{isAr ? 'حواف حادة' : 'Sharp (6px)'}</option>
                  <option value="balanced">{isAr ? 'حواف متوازنة' : 'Balanced (10px)'}</option>
                  <option value="soft">{isAr ? 'حواف ناعمة' : 'Soft (14px)'}</option>
                </select>
                <select
                  value={brand.fontPreset}
                  onChange={(e) => patchBrand({ fontPreset: e.target.value as EempFontPreset })}
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px]"
                >
                  <option value="jakarta_plex">Jakarta + IBM Plex</option>
                  <option value="inter_plex">Inter + IBM Plex</option>
                  <option value="editorial_serif">Editorial Serif</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4 Surface Themes */}
          <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-500">
                {isAr ? 'نمط الخلفية والسطح' : 'Studio Surface Mode'}
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => onChangeUiLang('en')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                    uiLang === 'en'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onChangeUiLang('ar')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium font-arabic ${
                    uiLang === 'ar'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  عربي
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'dark', en: 'Dark Theme', ar: 'المظهر الداكن', bg: '#070b14' },
                  { id: 'light', en: 'Light Theme', ar: 'المظهر الفاتح', bg: '#f8fafc' },
                ] as const
              ).map((s) => {
                const isSelected =
                  s.id === 'dark' ? surfaceTheme !== 'light' : surfaceTheme === 'light';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeSurfaceTheme(s.id)}
                    className={`p-3 rounded-xl border text-start transition-all ${
                      isSelected
                        ? 'border-teal-600 ring-2 ring-teal-600/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div
                      className="h-7 rounded-md mb-1.5 border border-slate-500/20"
                      style={{ background: s.bg }}
                    />
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {isAr ? s.ar : s.en}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Official EEMP Two-Color Brand Palette */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500">
              {isAr ? 'الهوية الرسمية للمنصة (لونان فقط)' : 'Official EEMP Brand Palette (Two Colors)'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl border border-teal-600/40 bg-teal-50/40 dark:bg-teal-950/30">
                <span
                  className="w-6 h-6 rounded-lg shrink-0 border border-white/20"
                  style={{ backgroundColor: '#0f766e' }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {isAr ? 'اللون الأساسي' : 'Primary Brand'}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    #0F766E
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60">
                <span
                  className="w-6 h-6 rounded-lg shrink-0 border border-slate-500/30"
                  style={{ backgroundColor: '#0f172a' }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {isAr ? 'اللون الثانوي' : 'Secondary Ink'}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    #0F172A
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Optional Light-Hover & Cards Cycle Light-Line Theme (Two-Color Brand) */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                <span>
                  {isAr
                    ? 'ثيم التوهج التفاعلي وخط البطاقات الضوئي (اختياري)'
                    : 'Optional Light-Hover & Card Cycle Light-Line Theme'}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? 'EEMP والمنشآت' : 'EEMP & Workspaces'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  {
                    id: 'cycle_hover',
                    en: 'Cycle + Hover',
                    ar: 'خط دوار بالتمرير',
                    descEn: 'Brand teal line on hover',
                    descAr: 'خط ضوئي بلون الهوية بالتمرير',
                  },
                  {
                    id: 'cycle_always',
                    en: 'Always Cycle',
                    ar: 'خط ضوئي دائم',
                    descEn: 'Subtle brand teal rim',
                    descAr: 'إطار ضوئي متحرك دائم',
                  },
                  {
                    id: 'hover_spotlight',
                    en: 'Light Hover',
                    ar: 'توهج التمرير',
                    descEn: 'Cursor-tracking glow',
                    descAr: 'إضاءة تتبع المؤشر',
                  },
                  {
                    id: 'off',
                    en: 'Off (Static)',
                    ar: 'إيقاف (ثابت)',
                    descEn: 'Clean hairline cards',
                    descAr: 'بطاقات كلاسيكية ثابتة',
                  },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    onChangeEempLightLineMode(mode.id);
                    onAuditEvent(
                      'theme.light_line_eemp',
                      `Set EEMP platform Light-Hover & Cycle Light-Line theme to "${mode.id}".`
                    );
                  }}
                  className={`p-2.5 rounded-xl border text-start transition-colors ${
                    eempLightLineMode === mode.id
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{isAr ? mode.ar : mode.en}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {isAr ? mode.descAr : mode.descEn}
                  </div>
                </button>
              ))}
            </div>

            {/* Interactive Live Hover Preview Card */}
            <div className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70 p-4 space-y-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isAr
                  ? 'معاينة حية — مرر المؤشر فوق هذه البطاقة'
                  : 'Live Interactive Preview — Move cursor across this card'}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {isAr
                  ? 'يعكس هذا الإطار النمط الاختياري المحدد حالياً مع مراعاة ألوان هوية المنصة أو المنشأة وتقليل الحركة تلقائياً.'
                  : 'Reflects your selected optional light-hover and cycling perimeter light-line mode using active EEMP or workspace brand colors.'}
              </p>
            </div>

            {/* Per-Tenant Optional Overrides */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'تخصيص اختياري لكل منشأة (مستقل عن إعداد EEMP العام)'
                  : 'Per-Workspace Optional Overrides (Independent of EEMP Default)'}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-light-card">
                {productions.map((prod) => {
                  const currentSetting: TenantLightLineSetting =
                    tenantLightLineOverrides[prod.slug] || 'inherit';
                  return (
                    <div
                      key={prod.slug}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900/60"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {isAr ? prod.nameAr : prod.nameEn}
                        </div>
                        <div className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {prod.slug}
                        </div>
                      </div>
                      <select
                        value={currentSetting}
                        onChange={(e) => {
                          const val = e.target.value as TenantLightLineSetting;
                          onChangeTenantLightLineMode(prod.slug, val);
                          onAuditEvent(
                            'theme.light_line_tenant',
                            `Set workspace "${prod.slug}" Light-Hover & Cycle Light-Line theme to "${val}".`
                          );
                        }}
                        aria-label={`Light-hover theme for ${prod.nameEn}`}
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                      >
                        <option value="inherit">
                          {isAr ? 'اتباع EEMP الافتراضي' : 'Inherit EEMP Default'}
                        </option>
                        <option value="prism_spectrum">
                          {isAr ? 'طيف ضوئي متحرك متعدد الألوان' : 'Prism Multi-Color Spectrum'}
                        </option>
                        <option value="cycle_hover">
                          {isAr ? 'خط دوار + توهج بالتمرير' : 'Cycle Line + Light Hover'}
                        </option>
                        <option value="cycle_always">
                          {isAr ? 'خط ضوئي دوار دائم' : 'Always Cycle + Light Hover'}
                        </option>
                        <option value="hover_spotlight">
                          {isAr ? 'توهج التمرير فقط' : 'Light Hover Only'}
                        </option>
                        <option value="off">{isAr ? 'إيقاف (ثابت)' : 'Off (Static)'}</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Platform Feature Flags */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Sliders className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
              <span>{isAr ? 'مفاتيح الميزات النظامية' : 'Platform Feature Flags'}</span>
            </div>
            {(
              [
                ['allowPasswordlessGuest', 'Passwordless Guest Entry', 'السماح بالدخول بدون كلمة مرور'],
                ['enablePaidVideoAi', 'Paid AI 720p Video Generation', 'تفعيل توليد الفيديو بالذكاء الاصطناعي'],
                ['enableWebhookAutoPublish', 'Social Webhook Auto-Publish', 'تفعيل النشر التلقائي عبر Webhook'],
                ['clientPortalWhiteLabel', 'White-Label Client Portals', 'تفعيل العلامة البيضاء لبوابة العملاء'],
              ] as const
            ).map(([flag, en, ar]) => (
              <button
                key={flag}
                type="button"
                onClick={() =>
                  onUpdateAdminSettings({
                    ...adminSettings,
                    [flag]: !adminSettings[flag],
                  })
                }
                className="w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <span className="text-slate-700 dark:text-slate-300">{isAr ? ar : en}</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    adminSettings[flag]
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {adminSettings[flag] ? 'ENABLED' : 'DISABLED'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
