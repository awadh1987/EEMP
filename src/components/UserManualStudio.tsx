import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  Loader2,
  MessageCircle,
  Printer,
  Sparkles,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import {
  buildUserManualHtml,
  buildUserManualMarkdown,
  triggerDownload,
} from '../utils/manualExport';
import type { ProductionProfile, ViewLanguageMode } from '../types/marketing';
import type { GeneratedUserManual, ManualAudience } from '../types/endToEnd';

interface UserManualStudioProps {
  production: ProductionProfile;
  manual: GeneratedUserManual | null;
  viewMode: ViewLanguageMode;
  onChangeViewMode: (mode: ViewLanguageMode) => void;
  onUpdateManual: (manual: GeneratedUserManual) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const AUDIENCE_OPTIONS: { id: ManualAudience; labelEn: string; labelAr: string }[] = [
  { id: 'end_users', labelEn: 'End Users & Customers', labelAr: 'المستخدمون والعملاء' },
  { id: 'sales_team', labelEn: 'Sales & Field Reps', labelAr: 'فريق المبيعات الميداني' },
  { id: 'admins', labelEn: 'System Admins', labelAr: 'مدراء النظام' },
  { id: 'all_in_one', labelEn: 'Complete Handbook', labelAr: 'الدليل الشامل' },
];

type ManualSectionTab = 'quickstart' | 'chapters' | 'troubleshooting' | 'glossary' | 'onboarding';

export const UserManualStudio: React.FC<UserManualStudioProps> = ({
  production,
  manual,
  viewMode,
  onChangeViewMode,
  onUpdateManual,
  onNotify,
}) => {
  const [audience, setAudience] = useState<ManualAudience>(manual?.audience || 'all_in_one');
  const [focusNotes, setFocusNotes] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<ManualSectionTab>('quickstart');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', 'Clipboard copy was blocked.');
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const res = await fetch('/api/generate-user-manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionSlug: production.slug,
          productionNameEn: production.nameEn,
          productionNameAr: production.nameAr,
          productionUrl: production.url,
          sectorEn: production.sectorEn,
          summaryEn: production.summaryEn,
          summaryAr: production.summaryAr,
          audience,
          focusNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate user manual.');
      onUpdateManual(data.manual);
      setActiveTab('quickstart');
      onNotify(
        'success',
        `Bilingual User Manual generated for ${production.nameEn} (${data.manual.chapters?.length || 0} chapters).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Manual generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportMd = () => {
    if (!manual) return;
    const md = buildUserManualMarkdown(manual, viewMode);
    triggerDownload(
      `${production.slug}-user-manual-${viewMode}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportHtml = () => {
    if (!manual) return;
    const html = buildUserManualHtml(manual, viewMode);
    triggerDownload(
      `${production.slug}-user-manual-${viewMode}.html`,
      html,
      'text/html;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* Generator Configuration Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 no-print">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Product Onboarding &amp; Documentation ·{' '}
              <span className="font-arabic">مولّد دليل المستخدم والتشغيل</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              User Manual Studio — {production.nameEn}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Generate a bilingual (Arabic &amp; English) customer onboarding handbook, step-by-step SOPs, troubleshooting FAQ, domain glossary, and WhatsApp welcome message ready to export as HTML, Markdown, or PDF.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === opt.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Target Reader Edition · الفئة المستهدفة
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {AUDIENCE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAudience(opt.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                    audience === opt.id
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="truncate">{viewMode === 'ar' ? opt.labelAr : opt.labelEn}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-1.5">
            <label
              htmlFor="manual-focus"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Optional Modules or Specific Workflows to Cover
            </label>
            <input
              id="manual-focus"
              type="text"
              maxLength={800}
              value={focusNotes}
              onChange={(e) => setFocusNotes(e.target.value)}
              placeholder="e.g. Account setup, invoicing & ZATCA export, WhatsApp notifications, mobile access..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {isGenerating ? 'Writing...' : manual ? 'Regenerate' : 'Generate Manual'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Manual Output Viewer */}
      {isGenerating ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-4">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Authoring bilingual User Manual &amp; Operations Handbook for {production.nameEn}...
          </div>
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-3/4 animate-pulse" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="h-28 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-28 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
          </div>
        </section>
      ) : !manual ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-teal-700 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No User Manual Generated Yet for {production.nameEn}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
            Select a reader edition above and click <strong className="text-slate-900 dark:text-slate-200">Generate Manual</strong> to build a complete Arabic &amp; English onboarding guide that closes the final step of your end-to-end marketing funnel.
          </p>
        </section>
      ) : (
        <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl print-full">
          {/* Document Header & Export Actions */}
          <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {manual.versionLabel} · {manual.chapters.length} chapters ·{' '}
                  {new Date(manual.generatedAt).toLocaleDateString()}
                </div>
                {viewMode !== 'ar' && (
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
                    {manual.documentTitle.en}
                  </h2>
                )}
                {viewMode !== 'en' && (
                  <h3 dir="rtl" className="font-arabic text-lg font-semibold text-slate-800 dark:text-slate-200">
                    {manual.documentTitle.ar}
                  </h3>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>Download HTML Handbook</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMd}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
              </div>
            </div>

            {/* Section Tabs */}
            <nav className="flex items-center gap-1 overflow-x-auto pb-1 -mb-1 no-print">
              {(
                [
                  { id: 'quickstart', en: 'Overview & Quick-Start', ar: 'البداية السريعة' },
                  { id: 'chapters', en: `Chapters (${manual.chapters.length})`, ar: 'فصول التشغيل' },
                  { id: 'troubleshooting', en: 'Troubleshooting & FAQ', ar: 'حل المشكلات' },
                  { id: 'glossary', en: 'Glossary', ar: 'المصطلحات' },
                  { id: 'onboarding', en: 'WhatsApp Welcome Kit', ar: 'رسالة الترحيب' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {viewMode === 'ar' ? (
                    <span className="font-arabic">{tab.ar}</span>
                  ) : viewMode === 'en' ? (
                    tab.en
                  ) : (
                    <span>
                      {tab.en} <span className="font-arabic opacity-70">· {tab.ar}</span>
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-6 space-y-8">
            {/* 1. Overview & Quick Start */}
            {activeTab === 'quickstart' && (
              <div className="space-y-8">
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    01. Audience &amp; System Overview ·{' '}
                    <span className="font-arabic">نظرة عامة على النظام</span>
                  </h3>
                  <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                    <BilingualBlock
                      text={manual.audienceSummary}
                      viewMode={viewMode}
                      className="text-xs font-medium text-teal-800 dark:text-teal-300"
                    />
                    <BilingualBlock
                      text={manual.overview}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                </section>

                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    02. Prerequisites · <span className="font-arabic">المتطلبات المسبقة</span>
                  </h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {manual.prerequisites.map((req, idx) => (
                      <div key={idx} className="p-4 flex gap-3 items-start">
                        <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300 pt-0.5">
                          0{idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <BilingualBlock
                            text={req}
                            viewMode={viewMode}
                            className="text-sm text-slate-700 dark:text-slate-300"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    03. 5-Step Quick-Start Onboarding ·{' '}
                    <span className="font-arabic">خطوات البدء السريع</span>
                  </h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {manual.quickStartSteps.map((step) => (
                      <div key={step.stepNumber} className="p-5 space-y-2.5">
                        <div className="text-xs font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                          Step 0{step.stepNumber}
                        </div>
                        <BilingualBlock
                          text={step.title}
                          viewMode={viewMode}
                          as="h4"
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <BilingualBlock
                          text={step.action}
                          viewMode={viewMode}
                          className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                        />
                        <div className="pt-1">
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            Expected Result · النتيجة المتوقعة
                          </span>
                          <BilingualBlock
                            text={step.expectedResult}
                            viewMode={viewMode}
                            className="text-xs text-slate-600 dark:text-slate-400 mt-0.5"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* 2. Operational Chapters */}
            {activeTab === 'chapters' && (
              <div className="space-y-6">
                {manual.chapters.map((ch) => (
                  <section
                    key={ch.chapterNumber}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                        Chapter 0{ch.chapterNumber}
                      </div>
                      <BilingualBlock
                        text={ch.title}
                        viewMode={viewMode}
                        as="h3"
                        className="text-base font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <BilingualBlock
                        text={ch.purpose}
                        viewMode={viewMode}
                        className="text-xs text-slate-600 dark:text-slate-400"
                      />
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-b border-slate-200 dark:border-slate-800">
                      {ch.procedures.map((proc, idx) => (
                        <div key={idx} className="py-3 flex gap-3 items-start">
                          <span className="font-mono-tabular text-xs text-slate-400 pt-0.5 shrink-0">
                            {ch.chapterNumber}.{idx + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <BilingualBlock
                              text={proc}
                              viewMode={viewMode}
                              className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-300 mb-1">
                        Best Practice Tip · نصيحة تشغيلية
                      </div>
                      <BilingualBlock
                        text={ch.proTip}
                        viewMode={viewMode}
                        className="text-xs text-slate-700 dark:text-slate-300"
                      />
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* 3. Troubleshooting & FAQ */}
            {activeTab === 'troubleshooting' && (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Issue / Question · المشكلة</th>
                      <th className="py-2.5 px-4">Root Cause · السبب المحتمل</th>
                      <th className="py-2.5 px-4">Resolution · الحل العملي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {manual.troubleshooting.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4 align-top font-semibold text-slate-900 dark:text-slate-100">
                          {viewMode !== 'ar' && <div>{item.issue.en}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic text-slate-700 dark:text-slate-300 mt-1">
                              {item.issue.ar}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-slate-600 dark:text-slate-400 leading-relaxed">
                          {viewMode !== 'ar' && <div>{item.cause.en}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic mt-1">
                              {item.cause.ar}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-teal-900 dark:text-teal-300 font-medium leading-relaxed">
                          {viewMode !== 'ar' && <div>{item.resolution.en}</div>}
                          {viewMode !== 'en' && (
                            <div dir="rtl" className="font-arabic mt-1">
                              {item.resolution.ar}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 4. Glossary */}
            {activeTab === 'glossary' && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {manual.glossary.map((g, idx) => (
                  <div key={idx} className="p-4 space-y-1.5">
                    <BilingualBlock
                      text={g.term}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={g.definition}
                      viewMode={viewMode}
                      className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* 5. WhatsApp New-Customer Onboarding Message */}
            {activeTab === 'onboarding' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      English Onboarding WhatsApp Message
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy('onb-en', manual.whatsappOnboardingMsgEn)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                      >
                        {copiedKey === 'onb-en' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === 'onb-en' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(manual.whatsappOnboardingMsgEn)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Send via WhatsApp</span>
                      </a>
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {manual.whatsappOnboardingMsgEn}
                  </p>
                </div>

                <div
                  dir="rtl"
                  className="p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-arabic text-xs font-semibold text-slate-700 dark:text-slate-300">
                      رسالة الترحيب والتدريب عبر واتساب
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy('onb-ar', manual.whatsappOnboardingMsgAr)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                      >
                        {copiedKey === 'onb-ar' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span className="font-arabic">{copiedKey === 'onb-ar' ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(manual.whatsappOnboardingMsgAr)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span className="font-arabic">إرسال واتساب</span>
                      </a>
                    </div>
                  </div>
                  <p className="font-arabic text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {manual.whatsappOnboardingMsgAr}
                  </p>
                </div>
              </div>
            )}
          </div>
        </article>
      )}
    </div>
  );
};
