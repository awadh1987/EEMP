import React, { useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import { RoiFunnelCalculator } from './RoiFunnelCalculator';
import { SalesBattlecardPanel } from './SalesBattlecardPanel';
import { ExecutionChecklistPanel } from './ExecutionChecklistPanel';
import { buildPlanMarkdown, downloadTextFile } from '../utils/exportPlan';
import type {
  CampaignGoal,
  LiveSiteAudit,
  MarketingPlanContent,
  PlanStatus,
  ViewLanguageMode,
} from '../types/marketing';

export type PlanTab =
  | 'strategy'
  | 'audit'
  | 'channels'
  | 'calendar'
  | 'assets'
  | 'budget'
  | 'roi'
  | 'playbook'
  | 'checklist'
  | 'notes';

interface PlanViewerProps {
  planId: string | null;
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  sectorEn: string;
  summaryEn: string;
  titleEn: string;
  titleAr: string;
  campaignGoal: CampaignGoal;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarkets: string[];
  status: PlanStatus;
  notes: string;
  liveAudit: LiveSiteAudit;
  planContent: MarketingPlanContent;
  viewMode: ViewLanguageMode;
  isSignedIn: boolean;
  isSaving: boolean;
  hasUnsavedChanges: boolean;
  onChangeViewMode: (mode: ViewLanguageMode) => void;
  onSaveToCloud: () => void;
  onUpdateStatus: (status: PlanStatus) => void;
  onSaveNotesAndTitle: (titleEn: string, titleAr: string, notes: string) => Promise<void>;
  onNavigateNext?: (target: 'graphics' | 'media' | 'campaigns' | 'proposalsHub' | 'portal') => void;
}

const TABS: { id: PlanTab; labelEn: string; labelAr: string }[] = [
  { id: 'strategy', labelEn: 'Strategy & ICP', labelAr: 'الاستراتيجية والجمهور' },
  { id: 'audit', labelEn: 'Site Audit', labelAr: 'فحص الموقع' },
  { id: 'channels', labelEn: 'Channels', labelAr: 'القنوات' },
  { id: 'calendar', labelEn: '30-Day Calendar', labelAr: 'خطة 30 يوماً' },
  { id: 'assets', labelEn: 'Ready Assets', labelAr: 'المحتوى الجاهز' },
  { id: 'budget', labelEn: 'Budget & KPIs', labelAr: 'الميزانية والمؤشرات' },
  { id: 'roi', labelEn: 'ROI Forecaster', labelAr: 'حاسبة العائد' },
  { id: 'playbook', labelEn: 'Sales Playbook', labelAr: 'دليل المبيعات' },
  { id: 'checklist', labelEn: 'Launch Checklist', labelAr: 'قائمة التنفيذ' },
  { id: 'notes', labelEn: 'Notes', labelAr: 'الملاحظات' },
];

export const PlanViewer: React.FC<PlanViewerProps> = ({
  planId,
  productionSlug,
  productionNameEn,
  productionNameAr,
  productionUrl,
  sectorEn,
  summaryEn,
  titleEn,
  titleAr,
  monthlyBudgetUsd,
  timeframeDays,
  targetMarkets,
  status,
  notes,
  liveAudit,
  planContent,
  viewMode,
  isSignedIn,
  isSaving,
  hasUnsavedChanges,
  onChangeViewMode,
  onSaveToCloud,
  onUpdateStatus,
  onSaveNotesAndTitle,
  onNavigateNext,
}) => {
  const [activeTab, setActiveTab] = useState<PlanTab>('strategy');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editTitleEn, setEditTitleEn] = useState(titleEn || '');
  const [editTitleAr, setEditTitleAr] = useState(titleAr || '');
  const [editNotes, setEditNotes] = useState(notes || '');
  const [savingNotes, setSavingNotes] = useState(false);

  const safeTargetMarkets = Array.isArray(targetMarkets) ? targetMarkets.filter(Boolean) : [];
  const safeBudget = Number.isFinite(Number(monthlyBudgetUsd)) ? Number(monthlyBudgetUsd) : 1500;
  const safeTimeframe = Number.isFinite(Number(timeframeDays)) ? Number(timeframeDays) : 30;
  const safeAudit: LiveSiteAudit = {
    url: liveAudit?.url || productionUrl || '',
    reachable: Boolean(liveAudit?.reachable),
    httpStatus: liveAudit?.httpStatus ?? null,
    responseTimeMs: liveAudit?.responseTimeMs ?? null,
    pageTitle: liveAudit?.pageTitle || '',
    metaDescription: liveAudit?.metaDescription || '',
    detectedLanguage: liveAudit?.detectedLanguage || 'bilingual',
    headings: Array.isArray(liveAudit?.headings) ? liveAudit.headings : [],
    textSnippet: liveAudit?.textSnippet || '',
    hasSsl: Boolean(liveAudit?.hasSsl),
    hasMetaDescription: Boolean(liveAudit?.hasMetaDescription),
    hasOpenGraph: Boolean(liveAudit?.hasOpenGraph),
    auditedAt: liveAudit?.auditedAt || new Date().toISOString(),
    note: liveAudit?.note,
  };
  const safePlanContent: MarketingPlanContent = {
    executiveSummary: planContent?.executiveSummary || { en: '', ar: '' },
    positioningStatement: planContent?.positioningStatement || { en: '', ar: '' },
    uniqueValueProps: Array.isArray(planContent?.uniqueValueProps) ? planContent.uniqueValueProps : [],
    siteAuditFindings: Array.isArray(planContent?.siteAuditFindings) ? planContent.siteAuditFindings : [],
    icpPersonas: Array.isArray(planContent?.icpPersonas) ? planContent.icpPersonas : [],
    channelStrategy: Array.isArray(planContent?.channelStrategy) ? planContent.channelStrategy : [],
    contentCalendar: Array.isArray(planContent?.contentCalendar) ? planContent.contentCalendar : [],
    whatsappScripts: Array.isArray(planContent?.whatsappScripts) ? planContent.whatsappScripts : [],
    adCopies: Array.isArray(planContent?.adCopies) ? planContent.adCopies : [],
    videoHooks: Array.isArray(planContent?.videoHooks) ? planContent.videoHooks : [],
    budgetAllocation: Array.isArray(planContent?.budgetAllocation) ? planContent.budgetAllocation : [],
    kpiTargets: Array.isArray(planContent?.kpiTargets) ? planContent.kpiTargets : [],
  };

  // Reset tab when switching tenants and keep draft notes in sync when switching plans
  React.useEffect(() => {
    setActiveTab('strategy');
  }, [productionSlug]);

  React.useEffect(() => {
    setEditTitleEn(titleEn || '');
    setEditTitleAr(titleAr || '');
    setEditNotes(notes || '');
  }, [planId, titleEn, titleAr, notes]);

  const isArchived = status === 'archived';

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored silently if clipboard denied
    }
  };

  const handleExportMarkdown = () => {
    const md = buildPlanMarkdown({
      titleEn,
      titleAr,
      productionNameEn,
      productionNameAr,
      productionUrl,
      monthlyBudgetUsd: safeBudget,
      timeframeDays: safeTimeframe,
      targetMarkets: safeTargetMarkets,
      liveAudit: safeAudit,
      planContent: safePlanContent,
      viewMode,
    });
    const safeName = productionNameEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadTextFile(`${safeName || 'marketing'}-plan-${viewMode}.md`, md);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleNotesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planId || isArchived) return;
    setSavingNotes(true);
    try {
      await onSaveNotesAndTitle(editTitleEn, editTitleAr, editNotes);
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl print-full">
      {/* Plan Title & Action Bar */}
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                ${safeBudget.toLocaleString()} / mo
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{safeTimeframe} days</span>
              <span aria-hidden="true">·</span>
              <span>{safeTargetMarkets.join(', ') || 'MENA'}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                {status === 'active' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                {status === 'archived' && <Lock className="w-3.5 h-3.5 text-slate-500" />}
                {status === 'draft' && <FileText className="w-3.5 h-3.5 text-amber-600" />}
                <span className="capitalize">{status}</span>
              </span>
              {planId ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-700 dark:text-teal-300 font-medium">Saved</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-medium">Unsaved draft</span>
                </>
              )}
            </div>

            {viewMode !== 'ar' && (
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight text-balance">
                {titleEn}
              </h2>
            )}
            {viewMode !== 'en' && (
              <h3 dir="rtl" className="font-arabic text-lg font-semibold text-slate-800 dark:text-slate-200">
                {titleAr}
              </h3>
            )}
          </div>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            {/* Language View Switch */}
            <div
              role="group"
              aria-label="Language view mode"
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

            {!planId || hasUnsavedChanges ? (
              <button
                type="button"
                onClick={onSaveToCloud}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span>Save Plan</span>
              </button>
            ) : (
              !isArchived && (
                <div className="flex items-center gap-1.5">
                  {status === 'draft' ? (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus('active')}
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Active</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus('archived')}
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archive Snapshot</span>
                    </button>
                  )}
                </div>
              )
            )}

            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Export MD</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <nav
          aria-label="Marketing plan sections"
          className="flex items-center gap-1 overflow-x-auto pb-1 -mb-1 no-print"
        >
          {TABS.map((tab) => {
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
                {viewMode === 'ar' ? (
                  <span className="font-arabic">{tab.labelAr}</span>
                ) : viewMode === 'en' ? (
                  tab.labelEn
                ) : (
                  <span>
                    {tab.labelEn}{' '}
                    <span className={`font-arabic ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                      · {tab.labelAr}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Content Area */}
      <div className="p-6 space-y-8">
        {/* 1. STRATEGY & ICP */}
        {activeTab === 'strategy' && (
          <div className="space-y-8">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                01. Executive Summary · <span className="font-arabic">الملخص التنفيذي</span>
              </h3>
              <BilingualBlock
                text={safePlanContent.executiveSummary}
                viewMode={viewMode}
                className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
              />
            </section>

            <hr className="border-slate-200 dark:border-slate-800" />

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Market Positioning · <span className="font-arabic">التموضع السوقي</span>
              </h3>
              <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                <BilingualBlock
                  text={safePlanContent.positioningStatement}
                  viewMode={viewMode}
                  className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                03. Core Value Propositions · <span className="font-arabic">القيم المضافة الأساسية</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                {safePlanContent.uniqueValueProps.map((uvp, index) => (
                  <div key={index} className="py-4 flex gap-4 items-start">
                    <span className="font-mono-tabular text-xs font-semibold text-teal-700 pt-0.5 shrink-0">
                      0{index + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <BilingualBlock
                        text={uvp}
                        viewMode={viewMode}
                        className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                04. Target Buyer Personas · <span className="font-arabic">الشرائح المستهدفة وصناع القرار</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {safePlanContent.icpPersonas.map((persona, idx) => (
                  <div key={idx} className="p-5 space-y-4">
                    <BilingualBlock
                      text={persona.role}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Pain Points · التحديات
                        </p>
                        <BilingualBlock
                          text={persona.painPoints}
                          viewMode={viewMode}
                          className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Buying Trigger · محفز القرار
                        </p>
                        <BilingualBlock
                          text={persona.buyingTrigger}
                          viewMode={viewMode}
                          className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Best Acquisition Channel · القناة الأنسب
                        </p>
                        <BilingualBlock
                          text={persona.bestChannel}
                          viewMode={viewMode}
                          className="text-sm text-teal-800 font-medium leading-relaxed"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* 2. LIVE SITE & SEO AUDIT */}
        {activeTab === 'audit' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border border-slate-200 dark:border-slate-800 rounded-lg p-5 bg-slate-50/70 dark:bg-slate-950/60">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Reachability</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  {liveAudit?.reachable ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  )}
                  <span className="font-mono-tabular">
                    {liveAudit?.reachable ? `HTTP ${liveAudit?.httpStatus ?? 200}` : 'Unreachable'}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Response Latency</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular">
                  {liveAudit?.responseTimeMs !== null ? `${liveAudit?.responseTimeMs} ms` : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Meta Description</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {liveAudit?.hasMetaDescription ? 'Configured' : 'Missing'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Open Graph Social</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {liveAudit?.hasOpenGraph ? 'Configured' : 'Missing'}
                </p>
              </div>
            </div>

            {(liveAudit?.headings ?? []).length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Detected Live Page Headings ({liveAudit?.url ?? ''})
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {(liveAudit?.headings ?? []).join(' · ')}
                </p>
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {safePlanContent.siteAuditFindings.map((finding, idx) => (
                <div key={idx} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <BilingualBlock
                        text={finding.area}
                        viewMode={viewMode}
                        as="h4"
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <span
                      className={`text-xs font-mono-tabular font-semibold ${
                        finding.priority === 'high'
                          ? 'text-red-700'
                          : finding.priority === 'medium'
                          ? 'text-amber-700'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Priority: {(finding.priority ?? "normal").toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Observation · الملاحظة
                    </p>
                    <BilingualBlock
                      text={finding.observation}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-teal-700 mb-1">
                      Recommended Action · الإجراء المقترح
                    </p>
                    <BilingualBlock
                      text={finding.action}
                      viewMode={viewMode}
                      className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. CHANNELS */}
        {activeTab === 'channels' && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {safePlanContent.channelStrategy.map((ch, idx) => (
              <div key={idx} className="p-5 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    0{idx + 1}. {ch.channel}
                  </h4>
                  <span className="font-mono-tabular text-sm font-semibold text-teal-700">
                    {ch.budgetSharePercent}% budget share
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full"
                    style={{ width: `${Math.min(100, Math.max(4, ch.budgetSharePercent))}%` }}
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Objective · الهدف
                    </p>
                    <BilingualBlock
                      text={ch.objective}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Tactics · التكتيكات التنفيذية
                    </p>
                    <BilingualBlock
                      text={ch.tactics}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Cadence · وتيرة النشر والمتابعة
                    </p>
                    <BilingualBlock
                      text={ch.cadence}
                      viewMode={viewMode}
                      className="text-sm text-slate-900 dark:text-slate-100 font-medium leading-relaxed"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4. 30-DAY EXECUTION CALENDAR */}
        {activeTab === 'calendar' && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {safePlanContent.contentCalendar.map((week) => (
              <div key={week.weekNumber} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-semibold text-teal-700">
                    Week {week.weekNumber} · الأسبوع {week.weekNumber}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{week.channelFocus}</span>
                </div>
                <BilingualBlock
                  text={week.theme}
                  viewMode={viewMode}
                  as="h4"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                />
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Deliverables · المخرجات الأسبوعية
                  </p>
                  <BilingualBlock
                    text={week.deliverables}
                    viewMode={viewMode}
                    className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                  />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Primary CTA · الدعوة للإجراء
                  </p>
                  <BilingualBlock
                    text={week.primaryCta}
                    viewMode={viewMode}
                    className="text-sm font-medium text-teal-800 leading-relaxed"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 5. READY-TO-LAUNCH ASSETS */}
        {activeTab === 'assets' && (
          <div className="space-y-8">
            {/* WhatsApp Scripts */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                01. WhatsApp Business Outreach Scripts ·{' '}
                <span className="font-arabic">قوالب رسائل واتساب للأعمال</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {safePlanContent.whatsappScripts.map((script, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <BilingualBlock
                      text={script.scenario}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <div
                      className={
                        viewMode === 'bilingual'
                          ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6'
                          : ''
                      }
                    >
                      {viewMode !== 'ar' && (
                        <div className="space-y-2 bg-slate-50 dark:bg-slate-950/60 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">English Script</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`wa-en-${idx}`, script.messageEn)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                            >
                              {copiedKey === `wa-en-${idx}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy EN</span>
                                </>
                              )}
                            </button>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                            {script.messageEn}
                          </p>
                        </div>
                      )}

                      {viewMode !== 'en' && (
                        <div
                          dir="rtl"
                          className="space-y-2 bg-slate-50 dark:bg-slate-950/60 p-4 rounded-lg border border-slate-200 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-arabic text-xs font-medium text-slate-500 dark:text-slate-400">
                              النص العربي الجاهز
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`wa-ar-${idx}`, script.messageAr)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                            >
                              {copiedKey === `wa-ar-${idx}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span className="font-arabic">تم النسخ</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span className="font-arabic">نسخ النص</span>
                                </>
                              )}
                            </button>
                          </div>
                          <p className="font-arabic text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                            {script.messageAr}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Ad Copies */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Paid Ad Creatives · <span className="font-arabic">النصوص الإعلانية المدفوعة</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {safePlanContent.adCopies.map((ad, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ad.platform}</h4>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `ad-${idx}`,
                            viewMode === 'ar'
                              ? `${ad.headlineAr}\n${ad.bodyAr}\n${ad.ctaAr}`
                              : `${ad.headlineEn}\n${ad.bodyEn}\n${ad.ctaEn}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        {copiedKey === `ad-${idx}` ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Ad</span>
                          </>
                        )}
                      </button>
                    </div>
                    <BilingualBlock
                      text={{ en: ad.headlineEn, ar: ad.headlineAr }}
                      viewMode={viewMode}
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={{ en: ad.bodyEn, ar: ad.bodyAr }}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                    <BilingualBlock
                      text={{ en: `CTA: ${ad.ctaEn}`, ar: `زر الإجراء: ${ad.ctaAr}` }}
                      viewMode={viewMode}
                      className="text-xs font-semibold text-teal-700"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Short Video Hooks */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                03. Short-Form Video & Reel Hooks ·{' '}
                <span className="font-arabic">سيناريوهات الفيديوهات القصيرة والريلز</span>
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {safePlanContent.videoHooks.map((video, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <h4 className="text-xs font-semibold text-teal-700">{video.format}</h4>
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Opening 3-Second Hook · الخطاف الافتتاحي
                      </p>
                      <BilingualBlock
                        text={{ en: video.hookEn, ar: video.hookAr }}
                        viewMode={viewMode}
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Storyboard Outline · تسلسل المشاهد
                      </p>
                      <BilingualBlock
                        text={{ en: video.storyboardEn, ar: video.storyboardAr }}
                        viewMode={viewMode}
                        className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* 6. BUDGET & KPIS */}
        {activeTab === 'budget' && (
          <div className="space-y-8">
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  01. Monthly Budget Allocation · <span className="font-arabic">توزيع الميزانية الشهرية</span>
                </h3>
                <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Total: ${monthlyBudgetUsd.toLocaleString()} USD
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Category · البند</th>
                      <th className="py-2.5 px-4 text-right">Share</th>
                      <th className="py-2.5 px-4 text-right">Monthly USD</th>
                      <th className="py-2.5 px-4">Rationale · المبرر</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {safePlanContent.budgetAllocation.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 align-top font-medium text-slate-900 dark:text-slate-100">
                          {viewMode !== 'ar' && <div>{row?.category?.en ?? (typeof row?.category === 'string' ? row.category : '')}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic text-slate-700 dark:text-slate-300 text-xs mt-0.5">
                              {row?.category?.ar ?? (typeof row?.category === 'string' ? row.category : '')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.percent}%
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          ${Number(row.amountUsd || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                          {viewMode !== 'ar' && <div>{row?.rationale?.en ?? (typeof row?.rationale === 'string' ? row.rationale : '')}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic text-slate-600 dark:text-slate-400 mt-1">
                              {row?.rationale?.ar ?? (typeof row?.rationale === 'string' ? row.rationale : '')}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Performance KPIs · <span className="font-arabic">مؤشرات الأداء المستهدفة</span>
              </h3>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">KPI · المؤشر</th>
                      <th className="py-2.5 px-4 text-right">30-Day Target</th>
                      <th className="py-2.5 px-4 text-right">90-Day Target</th>
                      <th className="py-2.5 px-4">Measurement · آلية القياس</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {safePlanContent.kpiTargets.map((kpi, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 align-top font-medium text-slate-900 dark:text-slate-100">
                          {viewMode !== 'ar' && <div>{kpi?.metric?.en ?? (typeof kpi?.metric === 'string' ? kpi.metric : '')}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic text-slate-700 dark:text-slate-300 text-xs mt-0.5">
                              {kpi?.metric?.ar ?? (typeof kpi?.metric === 'string' ? kpi.metric : '')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono-tabular text-teal-700 font-semibold whitespace-nowrap">
                          {kpi.target30d}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono-tabular text-slate-900 dark:text-slate-100 font-semibold whitespace-nowrap">
                          {kpi.target90d}
                        </td>
                        <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                          {viewMode !== 'ar' && <div>{kpi?.measurement?.en ?? (typeof kpi?.measurement === 'string' ? kpi.measurement : '')}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic text-slate-600 dark:text-slate-400 mt-1">
                              {kpi?.measurement?.ar ?? (typeof kpi?.measurement === 'string' ? kpi.measurement : '')}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* 7. INTERACTIVE ROI & FUNNEL FORECASTER */}
        {activeTab === 'roi' && (
          <RoiFunnelCalculator
            defaultBudgetUsd={monthlyBudgetUsd}
            productionNameEn={productionNameEn}
            viewMode={viewMode}
          />
        )}

        {/* 8. SALES BATTLECARD, COPY REFINER & UTM BUILDER */}
        {activeTab === 'playbook' && (
          <SalesBattlecardPanel
            productionSlug={productionSlug}
            productionNameEn={productionNameEn}
            productionNameAr={productionNameAr}
            productionUrl={productionUrl}
            sectorEn={sectorEn}
            summaryEn={summaryEn}
            targetMarkets={targetMarkets}
            viewMode={viewMode}
          />
        )}

        {/* 9. CAMPAIGN LAUNCH EXECUTION CHECKLIST */}
        {activeTab === 'checklist' && (
          <ExecutionChecklistPanel
            storageKey={`${productionSlug}:${planId || 'draft'}`}
            planContent={safePlanContent}
            viewMode={viewMode}
          />
        )}

        {/* 10. TEAM NOTES & PLAN METADATA */}
        {activeTab === 'notes' && (
          <form onSubmit={handleNotesSubmit} className="space-y-5 max-w-3xl">
            {!planId && (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-4">
                Save this marketing plan to the cloud first to edit and persist strategist notes across sessions.
              </p>
            )}
            {isArchived && (
              <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                This plan is archived as a read-only snapshot. Generate a new plan version to make further edits.
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="edit-title-en" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Plan Title (English)
                </label>
                <input
                  id="edit-title-en"
                  type="text"
                  maxLength={180}
                  disabled={!planId || isArchived}
                  value={editTitleEn}
                  onChange={(e) => setEditTitleEn(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-500"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="edit-title-ar" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  عنوان الخطة (بالعربية)
                </label>
                <input
                  id="edit-title-ar"
                  dir="rtl"
                  type="text"
                  maxLength={180}
                  disabled={!planId || isArchived}
                  value={editTitleAr}
                  onChange={(e) => setEditTitleAr(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-arabic bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="plan-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Execution Notes, Sales Feedback & Campaign Links · ملاحظات الفريق والتنفيذ
              </label>
              <textarea
                id="plan-notes"
                rows={6}
                maxLength={4000}
                disabled={!planId || isArchived}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Track ad account links, WhatsApp Business numbers, sales rep assignments, or weekly conversion observations..."
                className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-500"
              />
            </div>

            {planId && !isArchived && (
              <button
                type="submit"
                disabled={savingNotes}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
              >
                {savingNotes && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save Notes</span>
              </button>
            )}
          </form>
        )}
      </div>

      {/* Contextual Next-Step Workflow Bar */}
      {onNavigateNext && (
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {viewMode === 'ar' ? 'الخطوة التالية:' : 'Next Step in Your Marketing Workflow:'}
            </span>{' '}
            {viewMode === 'ar'
              ? 'حوّل هذه الخطة إلى تصاميم وحملات وعروض جاهزة لعملائك.'
              : 'Turn this strategy into creatives, ads, client proposals, and portal deliverables.'}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigateNext('graphics')}
              className="px-3 py-1.5 font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-600 text-slate-800 dark:text-slate-200"
            >
              {viewMode === 'ar' ? 'مولد الجرافيك' : '3a. Graphic Studio'}
            </button>
            <button
              type="button"
              onClick={() => onNavigateNext('media')}
              className="px-3 py-1.5 font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-600 text-slate-800 dark:text-slate-200"
            >
              {viewMode === 'ar' ? 'استوديو الميديا' : '3b. Media & Video'}
            </button>
            <button
              type="button"
              onClick={() => onNavigateNext('campaigns')}
              className="px-3 py-1.5 font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-600 text-slate-800 dark:text-slate-200"
            >
              {viewMode === 'ar' ? 'الحملات والإعلانات' : '3c. Ads & Campaigns'}
            </button>
            <button
              type="button"
              onClick={() => onNavigateNext('portal')}
              className="px-3 py-1.5 font-semibold rounded-lg bg-teal-700 hover:bg-teal-800 text-white"
            >
              {viewMode === 'ar' ? '4. بوابة العملاء والتسليم' : '4. Client Portal & Delivery'}
            </button>
          </div>
        </div>
      )}
    </article>
  );
};
