import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Download,
  FileSpreadsheet,
  Globe,
  Lock,
  Monitor,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { BrandedFeedbackState } from '../types/platformOps';
import type { AiAnalyticsReport, VisitorAnalyticsSummary } from '../types/opsSuite';
import { useActionGuard } from '../hooks/useActionGuard';
import { extractApiErrorMessage, resolveTenantScopePolicy } from '../utils/authHeaders';

interface VisitorAnalyticsHubProps {
  analytics: VisitorAnalyticsSummary;
  productions: ProductionProfile[];
  activeTenantSlug: string;
  isolatedAgencySlug?: string | null;
  isSuperAdmin?: boolean;
  authHeaders?: Record<string, string>;
  uiLang: UiLanguage;
  onRefresh: (tenantSlug: string, rangeDays: number) => Promise<void>;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export const VisitorAnalyticsHub: React.FC<VisitorAnalyticsHubProps> = ({
  analytics,
  productions,
  activeTenantSlug,
  isolatedAgencySlug = null,
  isSuperAdmin = false,
  authHeaders,
  uiLang,
  onRefresh,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const scopePolicy = useMemo(
    () =>
      resolveTenantScopePolicy({
        isolatedAgencySlug,
        isSuperAdmin,
        activeTenantSlug,
      }),
    [isolatedAgencySlug, isSuperAdmin, activeTenantSlug]
  );

  const scopedProductions = useMemo(() => {
    if (scopePolicy.canSwitchTenants) return productions;
    return productions.filter((p) => p.slug === scopePolicy.lockedSlug);
  }, [productions, scopePolicy]);

  const initialScope = scopePolicy.lockedSlug
    ? scopePolicy.lockedSlug
    : activeTenantSlug && activeTenantSlug !== '_platform'
    ? activeTenantSlug
    : 'all';
  const [scope, setScope] = useState<string>(initialScope);
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [aiReport, setAiReport] = useState<AiAnalyticsReport | null>(null);

  useEffect(() => {
    if (!scopePolicy.canSwitchTenants && scopePolicy.lockedSlug) {
      setScope(scopePolicy.lockedSlug);
      return;
    }
    const nextScope = activeTenantSlug && activeTenantSlug !== '_platform' ? activeTenantSlug : 'all';
    setScope(nextScope);
  }, [activeTenantSlug, scopePolicy.canSwitchTenants, scopePolicy.lockedSlug]);

  const effectiveScope = scopePolicy.canSwitchTenants
    ? scope
    : scopePolicy.lockedSlug || activeTenantSlug || 'eemp';

  const scopeLabel = useMemo(() => {
    if (scopePolicy.canSwitchTenants && effectiveScope === 'all') {
      return isAr ? 'منصة EEMP وجميع المنشآت' : 'All EEMP Platform & Tenants';
    }
    if (scopePolicy.canSwitchTenants && effectiveScope === '_platform') {
      return isAr ? 'منصة EEMP الرئيسية' : 'EEMP Platform Core';
    }
    const found = scopedProductions.find((p) => p.slug === effectiveScope);
    return found ? (isAr ? found.nameAr : found.nameEn) : effectiveScope;
  }, [effectiveScope, scopedProductions, scopePolicy.canSwitchTenants, isAr]);

  const maxDailyViews = useMemo(
    () => Math.max(1, ...analytics.dailySeries.map((d) => d.views)),
    [analytics.dailySeries]
  );

  const handleScopeOrRangeChange = async (nextScope: string, nextDays: number) => {
    const resolvedScope = scopePolicy.canSwitchTenants
      ? nextScope
      : scopePolicy.lockedSlug || activeTenantSlug || 'eemp';
    setScope(resolvedScope);
    setRangeDays(nextDays);
    await runGuarded('analytics_refresh', async () => {
      await onRefresh(resolvedScope, nextDays);
    });
  };

  const handleGenerateAiReport = async () => {
    await runGuarded('analytics_ai_report', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'Generating AI Visitor & Conversion Report',
        titleAr: 'جاري إعداد تقرير تحليل الزوار بالذكاء الاصطناعي',
        detailEn: `Analyzing traffic trends and conversion funnels for ${scopeLabel}...`,
        detailAr: `تحليل حركة الزوار ومعدلات التحويل لنطاق ${scopeLabel}...`,
      });
      try {
        const effectiveSlug = scope && scope !== 'all' ? scope : (activeTenantSlug || 'eemp');
        const res = await fetch('/api/ops/analytics/ai-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': effectiveSlug },
          body: JSON.stringify({ tenantSlug: scope, rangeDays }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Report generation failed.', isAr));
        setAiReport(data.report as AiAnalyticsReport);
        onNotify(
          'success',
          isAr ? 'تم توليد التقرير التنفيذي للزوار بنجاح.' : 'Executive visitor report generated.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to generate AI report.');
      } finally {
        onFeedback(null);
      }
    });
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFillColor(15, 118, 110);
    doc.rect(0, 0, 595, 76, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(17);
    doc.text('End-to-End Marketing Platform (EEMP) — Visitor & Viewer Report', 36, 36);
    doc.setFontSize(10);
    doc.text(
      `Scope: ${scope === 'all' ? 'All Platform & Tenants' : scope}  |  Window: Last ${rangeDays || 'All'} days  |  Generated: ${new Date().toISOString().slice(0, 16)}`,
      36,
      56
    );

    doc.setTextColor(15, 23, 42);
    autoTable(doc, {
      startY: 96,
      head: [['KPI Metric', 'Measured Value']],
      body: [
        ['Total Page Views', String(analytics.totalViews)],
        ['Unique Visitor Sessions', String(analytics.uniqueVisitors)],
        ['Avg. Session Engagement', formatDuration(analytics.avgDurationSec)],
        ['Conversions Logged', `${analytics.totalConversions} (${analytics.conversionRatePct}%)`],
        ['Arabic UI Traffic Share', `${analytics.arabicSharePct}%`],
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
    });

    const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 240;

    autoTable(doc, {
      startY: afterKpiY + 20,
      head: [['Tenant / Scope', 'Views', 'Unique Sessions', 'Conversions']],
      body: analytics.byTenant.map((t) => [
        t.tenantSlug === '_platform' ? 'EEMP Platform' : t.tenantSlug,
        String(t.views),
        String(t.uniqueVisitors),
        String(t.conversions),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [15, 118, 110] },
    });

    const afterTenantY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 400;
    autoTable(doc, {
      startY: afterTenantY + 20,
      head: [['Timestamp', 'Tenant', 'Page / Module', 'Visitor Role', 'Device', 'Location', 'Duration']],
      body: analytics.recentEvents.slice(0, 20).map((ev) => [
        ev.createdAt.slice(0, 16).replace('T', ' '),
        ev.tenantSlug,
        ev.pageView,
        ev.visitorType,
        ev.deviceType,
        `${ev.city}, ${ev.country}`,
        formatDuration(ev.durationSec),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] },
    });

    doc.save(`EEMP-Visitor-Report-${scope}-${new Date().toISOString().slice(0, 10)}.pdf`);
    onNotify('success', isAr ? 'تم تصدير تقرير الزوار بصيغة PDF.' : 'Visitor analytics PDF exported.');
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.json_to_sheet([
      {
        Scope: scope,
        WindowDays: rangeDays,
        TotalViews: analytics.totalViews,
        UniqueVisitors: analytics.uniqueVisitors,
        AvgDurationSec: analytics.avgDurationSec,
        Conversions: analytics.totalConversions,
        ConversionRatePct: analytics.conversionRatePct,
        ArabicSharePct: analytics.arabicSharePct,
      },
    ]);
    const dailySheet = XLSX.utils.json_to_sheet(analytics.dailySeries);
    const tenantSheet = XLSX.utils.json_to_sheet(analytics.byTenant);
    const sessionsSheet = XLSX.utils.json_to_sheet(
      analytics.recentEvents.map((e) => ({
        Date: e.createdAt,
        Tenant: e.tenantSlug,
        Session: e.sessionId,
        PageView: e.pageView,
        VisitorType: e.visitorType,
        Device: e.deviceType,
        Country: e.country,
        City: e.city,
        Referrer: e.referrer,
        Language: e.locale,
        DurationSec: e.durationSec,
        Converted: e.converted ? 'Yes' : 'No',
      }))
    );
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');
    XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Trend');
    XLSX.utils.book_append_sheet(wb, tenantSheet, 'Per Tenant');
    XLSX.utils.book_append_sheet(wb, sessionsSheet, 'Sessions');
    XLSX.writeFile(wb, `EEMP-Visitor-Analytics-${scope}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('success', isAr ? 'تم تصدير تقرير الزوار بصيغة Excel.' : 'Visitor analytics Excel exported.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="eemp-light-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'محلل الزوار والمشاهدات والتقارير التنفيذية' : 'UI Visitors, Viewers Analyzer & Reporting Engine'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{scopeLabel}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr ? 'تحليلات الزوار والمشاهدات لـ EEMP ولكل منشأة' : 'Visitor & Viewer Intelligence'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'قياس حقيقي لحركة الزوار والعملاء عبر الصفحة الرئيسية وبوابات المنشآت مع تقارير PDF وExcel وتوصيات الذكاء الاصطناعي.'
                : 'Track live sessions, module engagement, devices, geography, and conversions across EEMP and every tenant with AI reporting and PDF/Excel export.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateAiReport()}
              disabled={isBusy('analytics_ai_report')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAr ? 'تقرير ذكي بالـ AI' : 'AI Executive Report'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Scope & Time Window Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {scopePolicy.canSwitchTenants ? (
              <>
                <select
                  value={scope}
                  onChange={(e) => void handleScopeOrRangeChange(e.target.value, rangeDays)}
                  aria-label={isAr ? 'نطاق المنشأة' : 'Tenant scope'}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                >
                  <option value="all">{isAr ? 'كل المنصة والمنشآت' : 'All EEMP & Tenants'}</option>
                  <option value="_platform">{isAr ? 'منصة EEMP الرئيسية فقط' : 'EEMP Platform Core Only'}</option>
                  {scopedProductions.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {isAr ? p.nameAr : p.nameEn}
                    </option>
                  ))}
                </select>
                {activeTenantSlug && scope !== activeTenantSlug && (
                  <button
                    type="button"
                    onClick={() => void handleScopeOrRangeChange(activeTenantSlug, rangeDays)}
                    className="px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline whitespace-nowrap"
                  >
                    {isAr ? `التركيز على المنشأة النشطة (${activeTenantSlug})` : `Focus Active Tenant (${activeTenantSlug})`}
                  </button>
                )}
              </>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                title={isAr ? 'نطاق المنشأة المعزول' : 'Isolated tenant scope'}
              >
                <Lock className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>{scopeLabel}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { days: 1, en: '24h', ar: '24 ساعة' },
                  { days: 7, en: '7 Days', ar: '7 أيام' },
                  { days: 30, en: '30 Days', ar: '30 يوماً' },
                  { days: 0, en: 'All Time', ar: 'الكل' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => void handleScopeOrRangeChange(scope, opt.days)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    rangeDays === opt.days
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {isAr ? opt.ar : opt.en}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleScopeOrRangeChange(scope, rangeDays)}
              disabled={isBusy('analytics_refresh')}
              aria-label={isAr ? 'تحديث البيانات' : 'Refresh analytics'}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 bg-slate-100 dark:bg-slate-800 rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy('analytics_refresh') ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Clean 5-Column KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'إجمالي المشاهدات' : 'Total UI Views'}
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {analytics.totalViews.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'الزوار الفريدون' : 'Unique Viewers'}
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-teal-700 dark:text-teal-300 mt-0.5">
              {analytics.uniqueVisitors.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'متوسط مدة الجلسة' : 'Avg. Engagement'}
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {formatDuration(analytics.avgDurationSec)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'معدل التحويل' : 'Conversion Rate'}
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-0.5">
              {analytics.conversionRatePct}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'نسبة التصفح العربي' : 'Arabic UI Share'}
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {analytics.arabicSharePct}%
            </div>
          </div>
        </div>
      </section>

      {/* AI Executive Report Panel (When Generated) */}
      {aiReport && (
        <section className="bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs text-teal-700 dark:text-teal-300 font-medium">
                {isAr ? 'التقرير التحليلي التنفيذي بالذكاء الاصطناعي' : 'AI Executive Traffic & Conversion Diagnostic'}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono-tabular">{aiReport.generatedAt.slice(0, 16).replace('T', ' ')}</span>
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {isAr ? aiReport.headlineAr : aiReport.headlineEn}
              </h2>
            </div>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {isAr ? aiReport.executiveSummaryAr : aiReport.executiveSummaryEn}
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {isAr ? 'أبرز الاستنتاجات' : 'Key Measured Findings'}
              </h3>
              <div className="divide-y divide-teal-200/60 dark:divide-teal-900/60">
                {aiReport.keyFindings.map((f, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-800 dark:text-slate-200">
                      {isAr ? f.titleAr : f.titleEn}
                    </span>
                    <span className="font-mono-tabular font-semibold text-teal-800 dark:text-teal-300 shrink-0">
                      {f.metric}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {isAr ? 'توصيات رفع التحويل' : 'Priority Conversion Recommendations'}
              </h3>
              <div className="divide-y divide-teal-200/60 dark:divide-teal-900/60">
                {aiReport.recommendations.map((r, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-800 dark:text-slate-200">
                      {isAr ? r.actionAr : r.actionEn}
                    </span>
                    <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {r.expectedLift}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Daily Trend Bar Chart & Per-Tenant Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'مسار الزيارات والتحويلات اليومي' : 'Daily Traffic & Conversion Velocity'}
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500">
              {analytics.dailySeries.length} {isAr ? 'يوماً' : 'days'}
            </span>
          </div>

          <div className="h-52 flex items-end gap-2 pt-4">
            {analytics.dailySeries.map((bucket) => {
              const barPct = Math.max(8, Math.round((bucket.views / maxDailyViews) * 100));
              const convPct =
                bucket.views > 0 ? Math.round((bucket.conversions / bucket.views) * barPct) : 0;
              return (
                <div key={bucket.date} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                  <div className="text-[10px] font-mono-tabular text-slate-500">
                    {bucket.views}
                  </div>
                  <div className="w-full h-36 bg-slate-100 dark:bg-slate-800/70 rounded-t-md flex flex-col justify-end overflow-hidden relative group">
                    <div
                      className="w-full bg-teal-600/80 dark:bg-teal-500/80 transition-all"
                      style={{ height: `${barPct}%` }}
                      title={`${bucket.date}: ${bucket.views} views, ${bucket.uniqueSessions} unique, ${bucket.conversions} conversions`}
                    />
                    {convPct > 0 && (
                      <div
                        className="w-full bg-emerald-500 absolute bottom-0 inset-x-0"
                        style={{ height: `${Math.max(4, convPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-slate-400 truncate max-w-full">
                    {bucket.date.slice(5)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-5 text-[11px] text-slate-500 pt-1">
            <span>{isAr ? 'الأعمدة: إجمالي المشاهدات' : 'Bars: Total Page Views'}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">
              {isAr ? 'القاعدة الزمردية: التحويلات المؤكدة' : 'Emerald base: Confirmed Conversions'}
            </span>
          </div>
        </section>

        {/* Per-Tenant Analyzer Breakdown */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'تحليل الزوار حسب المنشأة' : 'Traffic Breakdown by Tenant'}
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500">
              {analytics.byTenant.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {analytics.byTenant.map((item) => {
              const prod = productions.find((p) => p.slug === item.tenantSlug);
              const name =
                item.tenantSlug === '_platform'
                  ? isAr
                    ? 'منصة EEMP الرئيسية'
                    : 'EEMP Platform Core'
                  : prod
                  ? isAr
                    ? prod.nameAr
                    : prod.nameEn
                  : item.tenantSlug;
              const share =
                analytics.totalViews > 0
                  ? Math.round((item.views / analytics.totalViews) * 100)
                  : 0;
              return (
                <button
                  key={item.tenantSlug}
                  type="button"
                  onClick={() => void handleScopeOrRangeChange(item.tenantSlug, rangeDays)}
                  className="w-full py-2.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-md px-2 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {name}
                    </span>
                    <span className="font-mono-tabular text-slate-600 dark:text-slate-300 shrink-0">
                      {item.views} {isAr ? 'مشاهدة' : 'views'} · {item.conversions}{' '}
                      {isAr ? 'تحويل' : 'conv'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 dark:bg-teal-400"
                      style={{ width: `${Math.max(4, share)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 3-Column Audience Breakdown (Top Pages, Devices & Types, Geography & Referrers) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Users className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>{isAr ? 'الأقسام والصفحات الأكثر مشاهدة' : 'Top Viewed Pages & Modules'}</span>
          </div>
          <div className="space-y-2.5">
            {analytics.topPages.map((row) => (
              <div key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300 truncate">{row.label}</span>
                  <span className="font-mono-tabular text-slate-500">
                    {row.count} ({row.percent}%)
                  </span>
                </div>
                <div className="h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-800 dark:bg-teal-400" style={{ width: `${row.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Monitor className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>{isAr ? 'الأجهزة ونوع الزائر' : 'Devices & Visitor Roles'}</span>
          </div>
          <div className="space-y-2.5">
            {analytics.byDevice.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="capitalize text-slate-700 dark:text-slate-300">{row.label}</span>
                <span className="font-mono-tabular text-slate-900 dark:text-slate-100 font-medium">
                  {row.count} · {row.percent}%
                </span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">
              {isAr ? 'فئة الزائر' : 'Visitor Segment'}
            </div>
            {analytics.byVisitorType.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">{row.label.replace('_', ' ')}</span>
                <span className="font-mono-tabular text-slate-800 dark:text-slate-200">{row.percent}%</span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Globe className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>{isAr ? 'التوزيع الجغرافي ومصادر الزيارة' : 'Geography & Acquisition Sources'}</span>
          </div>
          <div className="space-y-2">
            {analytics.byCountry.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">{row.label}</span>
                <span className="font-mono-tabular text-slate-500">
                  {row.count} ({row.percent}%)
                </span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">
              {isAr ? 'أهم المصادر' : 'Top Referrers'}
            </div>
            {analytics.byReferrer.slice(0, 4).map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400 truncate">{row.label}</span>
                <span className="font-mono-tabular text-slate-800 dark:text-slate-200">{row.count}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Live Sessions Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل الجلسات والزيارات المسجلة' : 'Recorded Visitor & Viewer Sessions'}
            </h2>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500">
            {analytics.recentEvents.length} {isAr ? 'جلسة حديثة' : 'recent views'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الوقت' : 'Timestamp'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'النطاق' : 'Tenant'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الصفحة' : 'Page / View'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الفئة' : 'Role'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الموقع والجهاز' : 'Location & Device'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'المدة' : 'Duration'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'الحالة' : 'Outcome'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.recentEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-500 whitespace-nowrap">
                    {ev.createdAt.slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {ev.tenantSlug === '_platform' ? 'EEMP Platform' : ev.tenantSlug}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {ev.pageView}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {ev.visitorType.replace('_', ' ')}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {ev.city}, {ev.country} · {ev.deviceType} · {ev.locale.toUpperCase()}
                  </td>
                  <td className="py-2.5 px-4 text-end font-mono-tabular text-slate-700 dark:text-slate-300">
                    {formatDuration(ev.durationSec)}
                  </td>
                  <td className="py-2.5 px-4 text-end whitespace-nowrap">
                    <span
                      className={
                        ev.converted
                          ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400'
                      }
                    >
                      {ev.converted ? (isAr ? 'تحويل' : 'Converted') : isAr ? 'تصفح' : 'Viewed'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
