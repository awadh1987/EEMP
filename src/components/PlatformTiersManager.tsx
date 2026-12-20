import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Star,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import { extractApiErrorMessage } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';

export interface PlatformPricingTierItem {
  id: string;
  tierKey: string;
  nameEn: string;
  nameAr: string;
  audienceEn: string;
  audienceAr: string;
  monthlyPriceUsd: number;
  monthlyPriceUsdStr?: string;
  annualDiscountPct: number;
  annualMonthlyUsd?: number;
  annualTotalUsd?: number;
  includedCredits: number;
  trialDays: number;
  badgeEn: string;
  badgeAr: string;
  bulletsEn: string[];
  bulletsAr: string[];
  isFeatured: boolean;
  isVisible: boolean;
  sortOrder: number;
  updatedAt?: string | null;
}

interface PlatformTiersManagerProps {
  uiLang: UiLanguage;
  authHeaders: Record<string, string>;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

export const PlatformTiersManager: React.FC<PlatformTiersManagerProps> = ({
  uiLang,
  authHeaders,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const feedback = useActionFeedback();
  const [tiers, setTiers] = useState<PlatformPricingTierItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  // Edit form state
  const [tierKey, setTierKey] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [audienceEn, setAudienceEn] = useState('');
  const [audienceAr, setAudienceAr] = useState('');
  const [monthlyPriceUsd, setMonthlyPriceUsd] = useState('0.00');
  const [annualDiscountPct, setAnnualDiscountPct] = useState('20');
  const [includedCredits, setIncludedCredits] = useState('0');
  const [trialDays, setTrialDays] = useState('14');
  const [badgeEn, setBadgeEn] = useState('');
  const [badgeAr, setBadgeAr] = useState('');
  const [bulletsEnText, setBulletsEnText] = useState('');
  const [bulletsArText, setBulletsArText] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [sortOrder, setSortOrder] = useState('1');

  const populateForm = useCallback((t: PlatformPricingTierItem) => {
    setSelectedId(t.id);
    setShowCreate(false);
    setTierKey(t.tierKey);
    setNameEn(t.nameEn);
    setNameAr(t.nameAr);
    setAudienceEn(t.audienceEn);
    setAudienceAr(t.audienceAr);
    setMonthlyPriceUsd(t.monthlyPriceUsdStr || String(t.monthlyPriceUsd));
    setAnnualDiscountPct(String(t.annualDiscountPct));
    setIncludedCredits(String(t.includedCredits));
    setTrialDays(String(t.trialDays));
    setBadgeEn(t.badgeEn);
    setBadgeAr(t.badgeAr);
    setBulletsEnText((t.bulletsEn || []).join('\n'));
    setBulletsArText((t.bulletsAr || []).join('\n'));
    setIsFeatured(Boolean(t.isFeatured));
    setIsVisible(Boolean(t.isVisible));
    setSortOrder(String(t.sortOrder));
  }, []);

  const startCreate = () => {
    setSelectedId(null);
    setShowCreate(true);
    setTierKey('');
    setNameEn('');
    setNameAr('');
    setAudienceEn('');
    setAudienceAr('');
    setMonthlyPriceUsd('99.00');
    setAnnualDiscountPct('20');
    setIncludedCredits('500');
    setTrialDays('14');
    setBadgeEn('NEW');
    setBadgeAr('جديد');
    setBulletsEnText('');
    setBulletsArText('');
    setIsFeatured(false);
    setIsVisible(true);
    setSortOrder(String(tiers.length + 1));
  };

  const loadTiers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/platform/tiers', {
        headers: { ...authHeaders },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(extractApiErrorMessage(data, 'Failed to load platform pricing tiers', isAr));
      }
      const list = Array.isArray(data.tiers) ? (data.tiers as PlatformPricingTierItem[]) : [];
      setTiers(list);
      if (list.length > 0 && !selectedId && !showCreate) {
        populateForm(list[0]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load tiers';
      feedback.showError(msg, msg);
      onNotify?.('error', msg);
    } finally {
      setLoading(false);
    }
  }, [authHeaders, isAr, selectedId, showCreate, populateForm, feedback, onNotify]);

  useEffect(() => {
    void loadTiers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleVisibility = async (tier: PlatformPricingTierItem) => {
    const nextVisible = !tier.isVisible;
    await feedback.withFeedback(
      async () => {
        const res = await fetch(`/api/platform/tiers/${encodeURIComponent(tier.id)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
            'Idempotency-Key': `tier-vis-${tier.id}-${Date.now()}`,
          },
          body: JSON.stringify({ isVisible: nextVisible }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(extractApiErrorMessage(data, 'Failed to update tier visibility', isAr));
        }
        const updated = data.tier as PlatformPricingTierItem;
        setTiers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        if (selectedId === updated.id) {
          setIsVisible(updated.isVisible);
        }
      },
      {
        loadingEn: nextVisible ? `Showing ${tier.nameEn} on EEMP landing…` : `Hiding ${tier.nameEn} from EEMP landing…`,
        loadingAr: nextVisible ? `جاري إظهار ${tier.nameAr}…` : `جاري إخفاء ${tier.nameAr}…`,
        successEn: nextVisible ? `${tier.nameEn} is now visible publicly` : `${tier.nameEn} hidden from public catalog`,
        successAr: nextVisible ? `أصبحت باقة ${tier.nameAr} ظاهرة للعملاء` : `تم إخفاء باقة ${tier.nameAr} من الواجهة العامة`,
        mode: 'toast',
      }
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        tierKey: tierKey.trim().toLowerCase(),
        nameEn: nameEn.trim(),
        nameAr: nameAr.trim() || nameEn.trim(),
        audienceEn: audienceEn.trim(),
        audienceAr: audienceAr.trim() || audienceEn.trim(),
        monthlyPriceUsd: monthlyPriceUsd.trim() || '0.00',
        annualDiscountPct: annualDiscountPct.trim() || '20.00',
        includedCredits: Number(includedCredits) || 0,
        trialDays: Number(trialDays) || 0,
        badgeEn: badgeEn.trim(),
        badgeAr: badgeAr.trim(),
        bulletsEn: bulletsEnText.split('\n').map((s) => s.trim()).filter(Boolean),
        bulletsAr: bulletsArText.split('\n').map((s) => s.trim()).filter(Boolean),
        isFeatured,
        isVisible,
        sortOrder: Number(sortOrder) || 0,
      };
      await feedback.withFeedback(
        async () => {
          const isNew = showCreate || !selectedId;
          const url = isNew
            ? '/api/platform/tiers'
            : `/api/platform/tiers/${encodeURIComponent(selectedId!)}`;
          const res = await fetch(url, {
            method: isNew ? 'POST' : 'PUT',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
              'Idempotency-Key': `tier-save-${payload.tierKey || selectedId}-${Date.now()}`,
            },
            body: JSON.stringify(payload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(extractApiErrorMessage(data, 'Failed to save platform tier', isAr));
          }
          const saved = data.tier as PlatformPricingTierItem;
          setTiers((prev) => {
            const exists = prev.some((x) => x.id === saved.id);
            const next = exists ? prev.map((x) => (x.id === saved.id ? saved : x)) : [...prev, saved];
            return [...next].sort((a, b) => a.sortOrder - b.sortOrder);
          });
          populateForm(saved);
        },
        {
          loadingEn: 'Saving EEMP SaaS tier…',
          loadingAr: 'جاري حفظ باقة منصة EEMP…',
          successEn: 'Platform SaaS tier saved & audit-logged',
          successAr: 'تم حفظ باقة المنصة وتسجيلها في سجل التدقيق',
          mode: 'toast',
        }
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-brand-primary">
            <Layers className="w-4 h-4" />
            <span>{isAr ? 'مدير باقات منصة EEMP (للمدير العام فقط)' : 'Platform Tiers Manager (Super-Admin Only)'}</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isAr ? 'التحكم الكامل بباقات SaaS والأسعار والإظهار/الإخفاء' : 'EEMP SaaS Pricing Catalog & Visibility Controls'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'تظهر هذه الباقات على النطاق الرئيسي لـ EEMP فقط ولا تظهر أبداً في صفحات الوكالات المستقلة.'
              : 'Published exclusively on EEMP root hosts (never shown on isolated tenant agency landing pages).'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTiers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl btn-brand-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'باقة جديدة' : 'New Tier'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Tier Cards List with Instant Hide/Unhide */}
        <div className="lg:col-span-5 space-y-2.5">
          {tiers.map((tier) => {
            const active = !showCreate && selectedId === tier.id;
            return (
              <div
                key={tier.id}
                onClick={() => populateForm(tier)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && populateForm(tier)}
                className={`p-4 rounded-2xl border cursor-pointer transition-all bg-white dark:bg-slate-900 ${
                  active
                    ? 'border-brand-primary ring-2 ring-brand-primary/25'
                    : 'border-slate-200 dark:border-slate-800 hover-border-brand'
                } ${!tier.isVisible ? 'opacity-65' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono-tabular uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        #{tier.sortOrder} · {tier.tierKey}
                      </span>
                      {tier.isFeatured && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded pill-brand-soft border">
                          <Star className="w-3 h-3" />
                          {isAr ? 'مميزة' : 'Featured'}
                        </span>
                      )}
                      {!tier.isVisible && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          {isAr ? 'مخفية' : 'Hidden'}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                      {isAr ? tier.nameAr : tier.nameEn}
                    </h3>
                    <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 mt-0.5">
                      ${tier.monthlyPriceUsdStr || tier.monthlyPriceUsd.toFixed(2)}/mo · -{tier.annualDiscountPct}% annual · {tier.includedCredits} AI cr · {tier.trialDays}d trial
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleVisibility(tier);
                    }}
                    title={tier.isVisible ? (isAr ? 'إخفاء من الواجهة' : 'Hide from public') : (isAr ? 'إظهار في الواجهة' : 'Show publicly')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border shrink-0 ${
                      tier.isVisible
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {tier.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{tier.isVisible ? (isAr ? 'ظاهرة' : 'Visible') : (isAr ? 'مخفية' : 'Hidden')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Tier Editor Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {showCreate
                ? isAr ? 'إنشاء باقة SaaS جديدة' : 'Create New SaaS Tier'
                : isAr ? `تعديل الباقة: ${nameAr || nameEn}` : `Edit Tier: ${nameEn}`}
            </h3>
            <span className="text-[11px] text-slate-500 font-mono-tabular">
              Decimal USD · Audit-Logged
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Tier Key</span>
              <input
                type="text"
                dir="ltr"
                required
                disabled={!showCreate}
                value={tierKey}
                onChange={(e) => setTierKey(e.target.value)}
                placeholder="pro-agency"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 disabled:opacity-60 font-mono-tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'السعر الشهري ($)' : 'Monthly Price ($)'}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={monthlyPriceUsd}
                onChange={(e) => setMonthlyPriceUsd(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'خصم السنوي (%)' : 'Annual Discount (%)'}</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="90"
                value={annualDiscountPct}
                onChange={(e) => setAnnualDiscountPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Name (EN)</span>
              <input
                type="text"
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'الاسم (عربي)' : 'Name (AR)'}</span>
              <input
                type="text"
                dir="rtl"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Audience / Description (EN)</span>
              <input
                type="text"
                value={audienceEn}
                onChange={(e) => setAudienceEn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'الوصف (عربي)' : 'Audience / Description (AR)'}</span>
              <input
                type="text"
                dir="rtl"
                value={audienceAr}
                onChange={(e) => setAudienceAr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'رصيد AI' : 'Credits'}</span>
              <input
                type="number"
                min="0"
                value={includedCredits}
                onChange={(e) => setIncludedCredits(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'أيام التجربة' : 'Trial Days'}</span>
              <input
                type="number"
                min="0"
                max="365"
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'الترتيب' : 'Sort'}</span>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Badge (EN)</span>
              <input
                type="text"
                value={badgeEn}
                onChange={(e) => setBadgeEn(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Badge (AR)</span>
              <input
                type="text"
                dir="rtl"
                value={badgeAr}
                onChange={(e) => setBadgeAr(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Bullets (EN — one per line)</span>
              <textarea
                rows={4}
                value={bulletsEnText}
                onChange={(e) => setBulletsEnText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{isAr ? 'المميزات (عربي — سطر لكل ميزة)' : 'Bullets (AR — one per line)'}</span>
              <textarea
                rows={4}
                dir="rtl"
                value={bulletsArText}
                onChange={(e) => setBulletsArText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={(e) => setIsVisible(e.target.checked)}
                />
                <span>{isAr ? 'ظاهرة على الموقع العام' : 'Visible on public landing'}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                />
                <span>{isAr ? 'باقة مميزة' : 'Featured highlight'}</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl btn-brand-primary disabled:opacity-60"
            >
              {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isAr ? 'حفظ التغييرات' : 'Save Tier'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
