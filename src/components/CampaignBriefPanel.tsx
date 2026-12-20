import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { CAMPAIGN_GOALS } from '../data/productions';
import type {
  CampaignGoal,
  LiveSiteAudit,
  ProductionProfile,
  ViewLanguageMode,
} from '../types/marketing';

interface CampaignBriefPanelProps {
  production: ProductionProfile;
  viewMode: ViewLanguageMode;
  liveAudit: LiveSiteAudit | null;
  isAuditing: boolean;
  isGenerating: boolean;
  campaignGoal: CampaignGoal;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarketsText: string;
  strategistContext: string;
  onChangeGoal: (goal: CampaignGoal) => void;
  onChangeBudget: (budget: number) => void;
  onChangeTimeframe: (days: number) => void;
  onChangeTargetMarkets: (val: string) => void;
  onChangeContext: (val: string) => void;
  onInspectSite: () => void;
  onGeneratePlan: () => void;
  compact?: boolean;
}

export const CampaignBriefPanel: React.FC<CampaignBriefPanelProps> = ({
  production,
  viewMode,
  liveAudit,
  isAuditing,
  isGenerating,
  campaignGoal,
  monthlyBudgetUsd,
  timeframeDays,
  targetMarketsText,
  strategistContext,
  onChangeGoal,
  onChangeBudget,
  onChangeTimeframe,
  onChangeTargetMarkets,
  onChangeContext,
  onInspectSite,
  onGeneratePlan,
  compact = false,
}) => {
  const [configOpen, setConfigOpen] = useState(!compact);

  const rawUrl = (production.url || '').trim();
  const hasUrl = Boolean(rawUrl);
  const safeHref = /^https?:\/\//i.test(rawUrl) ? rawUrl : hasUrl ? `https://${rawUrl}` : '#';
  const hostname = (() => {
    if (!hasUrl) return '';
    try {
      return new URL(safeHref).hostname;
    } catch {
      return rawUrl;
    }
  })();

  const sectorEn = (production.sectorEn || '').trim();
  const sectorAr = (production.sectorAr || '').trim();
  const sameSector = Boolean(sectorEn && sectorAr && sectorEn.toLowerCase() === sectorAr.toLowerCase());

  const nameEn = (production.nameEn || '').trim();
  const nameAr = (production.nameAr || '').trim();
  const sameName = Boolean(nameEn && nameAr && nameEn.toLowerCase() === nameAr.toLowerCase());

  const summaryEn = (production.summaryEn || '').trim();
  const summaryAr = (production.summaryAr || '').trim();
  const sameSummary = Boolean(summaryEn && summaryAr && summaryEn === summaryAr);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl no-print">
      {/* Header Overview */}
      <div className="p-6 flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {sectorEn && <span dir="auto">{sectorEn}</span>}
              {sectorAr && !sameSector && (
                <>
                  {sectorEn && <span aria-hidden="true">·</span>}
                  <span dir="rtl" className="font-arabic">
                    {sectorAr}
                  </span>
                </>
              )}
              {hasUrl && (
                <>
                  {(sectorEn || sectorAr) && <span aria-hidden="true">·</span>}
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:text-teal-800 font-mono-tabular underline-offset-2 hover:underline"
                  >
                    <span>{hostname}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
              {sameName ? (
                <h1
                  dir="auto"
                  className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight text-balance"
                >
                  {nameEn}
                </h1>
              ) : (
                <>
                  {viewMode !== 'ar' && nameEn && (
                    <h1
                      dir="ltr"
                      className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight text-balance"
                    >
                      {nameEn}
                    </h1>
                  )}
                  {viewMode === 'bilingual' && nameEn && nameAr && (
                    <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                      /
                    </span>
                  )}
                  {viewMode !== 'en' && nameAr && (
                    <h2
                      dir="rtl"
                      className="font-arabic text-lg sm:text-xl font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {nameAr}
                    </h2>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onInspectSite}
              disabled={isAuditing || isGenerating}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {isAuditing ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-300" />
              ) : (
                <RefreshCw className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              )}
              <span>{isAuditing ? 'Inspecting...' : 'Inspect Live Site'}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfigOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <span>{configOpen ? 'Hide Brief' : 'Campaign Brief'}</span>
            </button>
          </div>
        </div>

        {/* Product Summary */}
        <div
          className={
            viewMode === 'bilingual' && !sameSummary
              ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 pt-1'
              : 'pt-1'
          }
        >
          {sameSummary ? (
            <p dir="auto" className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {summaryEn}
            </p>
          ) : (
            <>
              {viewMode !== 'ar' && summaryEn && (
                <p dir="ltr" className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {summaryEn}
                </p>
              )}
              {viewMode !== 'en' && summaryAr && (
                <p
                  dir="rtl"
                  className={`font-arabic text-sm text-slate-600 dark:text-slate-400 leading-relaxed ${
                    viewMode === 'bilingual' ? 'lg:border-s lg:border-slate-200 dark:lg:border-slate-800 lg:ps-6' : ''
                  }`}
                >
                  {summaryAr}
                </p>
              )}
            </>
          )}
        </div>

        {/* Live Site Audit Snapshot Strip */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          {liveAudit ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                {liveAudit.reachable ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                )}
                <span>
                  {liveAudit.reachable
                    ? `Live HTTP ${liveAudit.httpStatus ?? 200}`
                    : 'Unreachable / Timeout'}
                </span>
              </span>
              {liveAudit.responseTimeMs !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono-tabular">{liveAudit.responseTimeMs}ms</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>{liveAudit.hasSsl ? 'HTTPS active' : 'No HTTPS'}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                {liveAudit.hasMetaDescription ? 'Meta description present' : 'Missing meta description'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>{liveAudit.hasOpenGraph ? 'Open Graph tags found' : 'No Open Graph tags'}</span>
              {liveAudit.pageTitle && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-500 truncate max-w-xs" title={liveAudit.pageTitle}>
                    Title: {liveAudit.pageTitle}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500">
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span dir="auto">
                {hostname ? (
                  <>
                    Run a live inspection or generate a plan to automatically audit{' '}
                    <span dir="ltr" className="font-mono-tabular">
                      {hostname}
                    </span>
                    .
                  </>
                ) : (
                  'Run a live inspection or generate a plan to audit the client site.'
                )}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Campaign Brief Form */}
      {configOpen && (
        <div className="p-6 bg-slate-50/50 dark:bg-slate-950/50 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="campaign-goal"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span dir="ltr">Campaign Goal</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span dir="rtl" className="font-arabic">هدف الحملة</span>
              </label>
              <select
                id="campaign-goal"
                value={campaignGoal}
                onChange={(e) => onChangeGoal(e.target.value as CampaignGoal)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              >
                {CAMPAIGN_GOALS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.labelEn} — {g.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="monthly-budget"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span dir="ltr">Monthly Budget (USD)</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span dir="rtl" className="font-arabic">الميزانية الشهرية</span>
              </label>
              <input
                id="monthly-budget"
                type="number"
                min={100}
                max={1000000}
                step={100}
                value={monthlyBudgetUsd}
                onChange={(e) => onChangeBudget(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="plan-horizon"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span dir="ltr">Horizon (Days)</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span dir="rtl" className="font-arabic">المدة الزمنية</span>
              </label>
              <select
                id="plan-horizon"
                value={timeframeDays}
                onChange={(e) => onChangeTimeframe(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              >
                <option value={30}>30 Days (Sprint)</option>
                <option value={60}>60 Days</option>
                <option value={90}>90 Days (Quarterly)</option>
                <option value={180}>180 Days (6 Months)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="target-markets"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span dir="ltr">Target Markets</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span dir="rtl" className="font-arabic">الأسواق المستهدفة</span>
              </label>
              <input
                id="target-markets"
                type="text"
                value={targetMarketsText}
                onChange={(e) => onChangeTargetMarkets(e.target.value)}
                placeholder="Sana'a, Aden, Riyadh..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end gap-4">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="strategist-context"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span dir="ltr">Additional Offer, Pricing or Focus Notes (Optional)</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span dir="rtl" className="font-arabic">ملاحظات إضافية أو عروض خاصة</span>
              </label>
              <input
                id="strategist-context"
                type="text"
                maxLength={1000}
                value={strategistContext}
                onChange={(e) => onChangeContext(e.target.value)}
                placeholder="e.g. Focus on 14-day free trial demos for Riyadh quarry contractors or Sana'a wedding hall owners..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <button
              type="button"
              onClick={onGeneratePlan}
              disabled={isGenerating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Bilingual Plan...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Bilingual Plan</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
