import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import type {
  LiveSiteAudit,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from '../types/marketing';
import type { MediaMarketingPackage } from '../types/mediaPackage';
import type { PortfolioSynergyReport } from '../types/growthTools';

interface PortfolioCommandCenterProps {
  productions: ProductionProfile[];
  savedPlans: SavedMarketingPlan[];
  auditBySlug: Record<string, LiveSiteAudit>;
  mediaPackagesBySlug: Record<string, MediaMarketingPackage>;
  synergyReport: PortfolioSynergyReport | null;
  viewMode: ViewLanguageMode;
  isBatchAuditing: boolean;
  authHeaders?: Record<string, string>;
  onBatchInspectAll: () => Promise<void>;
  onInspectSingle: (prod: ProductionProfile) => Promise<void>;
  onOpenProductionPlan: (prod: ProductionProfile) => void;
  onOpenProductionMedia: (prod: ProductionProfile) => void;
  onOpenProductionManual: (prod: ProductionProfile) => void;
  onUpdateSynergyReport: (report: PortfolioSynergyReport) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const PortfolioCommandCenter: React.FC<PortfolioCommandCenterProps> = ({
  productions,
  savedPlans,
  auditBySlug,
  mediaPackagesBySlug,
  synergyReport,
  viewMode,
  isBatchAuditing,
  authHeaders,
  onBatchInspectAll,
  onInspectSingle,
  onOpenProductionPlan,
  onOpenProductionMedia,
  onOpenProductionManual,
  onUpdateSynergyReport,
  onNotify,
}) => {
  const [isGeneratingSynergy, setIsGeneratingSynergy] = useState(false);
  const [inspectingSlug, setInspectingSlug] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const auditedCount = productions.filter((p) => Boolean(auditBySlug[p.slug])).length;
  const onlineCount = productions.filter((p) => auditBySlug[p.slug]?.reachable).length;
  const totalPlannedBudget = productions.reduce((sum, p) => {
    const latestPlan = savedPlans.find((sp) => sp.productionSlug === p.slug);
    return sum + (latestPlan ? latestPlan.monthlyBudgetUsd : p.defaultBudgetUsd);
  }, 0);
  const mediaKitsReady = productions.filter((p) => Boolean(mediaPackagesBySlug[p.slug])).length;
  const totalSocialPublished = productions.reduce((sum, p) => {
    const pkg = mediaPackagesBySlug[p.slug];
    return sum + (pkg?.publishedPlatforms ? Object.keys(pkg.publishedPlatforms).length : 0);
  }, 0);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', 'Clipboard copy was blocked by the browser.');
    }
  };

  const handleInspectRow = async (prod: ProductionProfile) => {
    setInspectingSlug(prod.slug);
    try {
      await onInspectSingle(prod);
    } finally {
      setInspectingSlug(null);
    }
  };

  const handleGenerateSynergy = async () => {
    setIsGeneratingSynergy(true);
    try {
      const res = await fetch('/api/portfolio-synergy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}) },
        body: JSON.stringify({
          productions: productions.map((p) => ({
            nameEn: p.nameEn,
            url: p.url,
            sectorEn: p.sectorEn,
            summaryEn: p.summaryEn,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Synergy analysis failed.');
      }
      onUpdateSynergyReport(data.report);
      onNotify(
        'success',
        `Cross-platform ecosystem synergy strategy generated across ${productions.length} live productions.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate synergy report.');
    } finally {
      setIsGeneratingSynergy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Header + Real Portfolio Metrics */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Multi-Platform Growth Operations ·{' '}
              <span className="font-arabic">مركز قيادة محفظة المنصات</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Portfolio Command Center ({productions.length} Live Productions)
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onBatchInspectAll}
              disabled={isBatchAuditing}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isBatchAuditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-300" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              )}
              <span>{isBatchAuditing ? 'Inspecting All Sites...' : `Inspect All ${productions.length} Live Sites`}</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateSynergy}
              disabled={isGeneratingSynergy}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isGeneratingSynergy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Network className="w-3.5 h-3.5" />
              )}
              <span>
                {isGeneratingSynergy
                  ? 'Analyzing Synergy...'
                  : synergyReport
                  ? 'Refresh Ecosystem Synergy'
                  : 'Generate Cross-Platform Synergy'}
              </span>
            </button>
          </div>
        </div>

        {/* 4-Column Real Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Live Site Health</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
              {auditedCount > 0 ? `${onlineCount} / ${productions.length}` : 'Not scanned'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {auditedCount > 0 ? `${auditedCount} domains audited` : 'Run batch scan above'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Portfolio Monthly Budget</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
              ${totalPlannedBudget.toLocaleString()}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Combined USD across {productions.length} sites</div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Saved Strategy Plans</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
              {savedPlans.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Bilingual plans archived &amp; active</div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Media Kits &amp; Social Live</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
              {mediaKitsReady} / {productions.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {totalSocialPublished} social channels marked published
            </div>
          </div>
        </div>
      </section>

      {/* High-Density Portfolio Health & Readiness Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            01. Live Production Health &amp; Marketing Readiness ·{' '}
            <span className="font-arabic">حالة المواقع وجاهزية التسويق</span>
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {productions.length} active domains
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Production</th>
                <th className="py-2.5 px-4">Live Status &amp; SEO</th>
                <th className="py-2.5 px-4 text-right">Monthly Budget</th>
                <th className="py-2.5 px-4 text-right">Plans</th>
                <th className="py-2.5 px-4">Media &amp; Social</th>
                <th className="py-2.5 px-4 text-right">Quick Launch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {productions.map((prod) => {
                const audit = auditBySlug[prod.slug];
                const plansCount = savedPlans.filter((p) => p.productionSlug === prod.slug).length;
                const latestPlan = savedPlans.find((p) => p.productionSlug === prod.slug);
                const mediaPkg = mediaPackagesBySlug[prod.slug];
                const publishedCount = mediaPkg?.publishedPlatforms
                  ? Object.keys(mediaPkg.publishedPlatforms).length
                  : 0;
                const host = prod.url.replace(/^https?:\/\//, '').replace(/\/$/, '');

                return (
                  <tr key={prod.slug} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 align-middle">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{prod.nameEn}</div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <a
                          href={/^https?:\/\//i.test(prod.url) ? prod.url : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono-tabular text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{host}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[180px]">{prod.sectorEn}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      {audit ? (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                            {audit.reachable ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            )}
                            <span className="font-mono-tabular">
                              {audit.reachable
                                ? `HTTP ${audit.httpStatus ?? 200} · ${audit.responseTimeMs ?? 0}ms`
                                : 'Unreachable'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {audit.hasSsl ? 'SSL' : 'No SSL'} ·{' '}
                            {audit.hasMetaDescription ? 'Meta OK' : 'No Meta'} ·{' '}
                            {audit.hasOpenGraph ? 'OG OK' : 'No OG'}
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleInspectRow(prod)}
                          disabled={inspectingSlug === prod.slug || isBatchAuditing}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:text-teal-800"
                        >
                          {inspectingSlug === prod.slug ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" />
                          )}
                          <span>Run Live Audit</span>
                        </button>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-middle text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      ${(latestPlan?.monthlyBudgetUsd ?? prod.defaultBudgetUsd).toLocaleString()}
                    </td>

                    <td className="py-3.5 px-4 align-middle text-right font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {plansCount}
                    </td>

                    <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs">
                      {mediaPkg ? (
                        <div>
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">Kit Ready</span>
                          <span className="text-slate-400"> · </span>
                          <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                            {publishedCount}/6 published
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not generated</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenProductionPlan(prod)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                        >
                          Plan
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenProductionMedia(prod)}
                          className="px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-md transition-colors"
                        >
                          Media
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenProductionManual(prod)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors"
                        >
                          Manual
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cross-Platform Ecosystem Synergy Report */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              02. Cross-Platform Synergy &amp; Bundling Strategy ·{' '}
              <span className="font-arabic">استراتيجية التكامل والبيع المتقاطع بين المنصات</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Turn your 6 live platforms into a unified commercial flywheel (e.g., bundling OxenGL ERP with Trucker YE &amp; SpareParts YE for industrial fleets).
            </p>
          </div>
          {!synergyReport && (
            <button
              type="button"
              onClick={handleGenerateSynergy}
              disabled={isGeneratingSynergy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isGeneratingSynergy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Analyze Portfolio Synergy</span>
            </button>
          )}
        </div>

        {isGeneratingSynergy ? (
          <div className="space-y-3">
            <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-2/3 animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="h-36 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-36 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            </div>
          </div>
        ) : !synergyReport ? (
          <div className="p-8 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Unlock cross-selling bundles across all {productions.length} live productions
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              Generate ready-to-pitch bilingual ecosystem bundles, shared acquisition engines, and copyable WhatsApp cross-sell messages connecting your industrial, logistics, spare parts, trading, agriculture, and events platforms.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
              <BilingualBlock
                text={synergyReport.executiveThesis}
                viewMode={viewMode}
                className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed"
              />
            </div>

            {/* Bundles */}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {synergyReport.bundles.map((bundle, idx) => (
                <div key={idx} className="p-5 space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <BilingualBlock
                        text={bundle.bundleName}
                        viewMode={viewMode}
                        as="h3"
                        className="text-base font-semibold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300 shrink-0">
                      {bundle.estimatedLift}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Platforms: {bundle.platformsInvolved.join(' + ')}
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Target Buyer · العميل المستهدف
                    </p>
                    <BilingualBlock
                      text={bundle.targetCustomer}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300"
                    />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Bundle Value Pitch · عرض القيمة المدمج
                    </p>
                    <BilingualBlock
                      text={bundle.valuePitch}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                    {viewMode !== 'ar' && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            WhatsApp Cross-Sell (EN)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(`syn-en-${idx}`, bundle.whatsappCrossSellEn)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                          >
                            {copiedKey === `syn-en-${idx}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === `syn-en-${idx}` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {bundle.whatsappCrossSellEn}
                        </p>
                      </div>
                    )}

                    {viewMode !== 'en' && (
                      <div
                        dir="rtl"
                        className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-arabic text-xs font-medium text-slate-500 dark:text-slate-400">
                            رسالة البيع المتقاطع عبر واتساب
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(`syn-ar-${idx}`, bundle.whatsappCrossSellAr)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                          >
                            {copiedKey === `syn-ar-${idx}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span className="font-arabic">
                              {copiedKey === `syn-ar-${idx}` ? 'تم النسخ' : 'نسخ'}
                            </span>
                          </button>
                        </div>
                        <p className="font-arabic text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {bundle.whatsappCrossSellAr}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Shared Growth Plays */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                <span>Shared Portfolio Growth Infrastructure</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {synergyReport.sharedGrowthPlays.map((play, idx) => (
                  <div key={idx} className="p-4 space-y-2">
                    <BilingualBlock
                      text={play.playTitle}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={play.execution}
                      viewMode={viewMode}
                      className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                    />
                    <BilingualBlock
                      text={play.impact}
                      viewMode={viewMode}
                      className="text-xs font-medium text-teal-800 dark:text-teal-300"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
