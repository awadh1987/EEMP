import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  FileSignature,
  Globe,
  Image as ImageIcon,
  Layers,
  Megaphone,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { WorkProduction } from './ClientSwitcherBar';
import type { BrandedFeedbackState } from '../types/platformOps';
import type { AiTemplateGeneratorType, AiTemplateItem } from '../types/opsSuite';
import { useActionGuard } from '../hooks/useActionGuard';

interface AiTemplatesHubProps {
  templates: AiTemplateItem[];
  productions: ProductionProfile[];
  selectedProduction: WorkProduction;
  uiLang: UiLanguage;
  /** Hides the inner scope/tenant dropdown so the top Active Client switcher is the single source of truth. */
  hideProductionStrip?: boolean;
  onSaveClientTemplate?: (title: string, payload: unknown, slot: string) => void;
  onLaunchTemplate: (template: AiTemplateItem) => void;
  onRefresh: () => Promise<void>;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const GENERATOR_META: Array<{
  id: 'all' | AiTemplateGeneratorType;
  en: string;
  ar: string;
  icon: typeof Sparkles;
}> = [
  { id: 'all', en: 'All Generators', ar: 'جميع المولدات', icon: Layers },
  { id: 'brand', en: 'Brand & Docs', ar: 'الهوية والوثائق', icon: Palette },
  { id: 'marketing_plan', en: 'Marketing Plans', ar: 'خطط التسويق', icon: Sparkles },
  { id: 'media_package', en: 'Media Packages', ar: 'حزم الميديا', icon: Globe },
  { id: 'graphic', en: 'Graphic Studio', ar: 'مولد الجرافيك', icon: ImageIcon },
  { id: 'campaigns_ads', en: 'Paid Ads & Campaigns', ar: 'الحملات والإعلانات', icon: Megaphone },
  { id: 'proposal_contract', en: 'Proposals & Contracts', ar: 'العروض والعقود', icon: FileSignature },
];

export const AiTemplatesHub: React.FC<AiTemplatesHubProps> = ({
  templates,
  productions,
  selectedProduction,
  uiLang,
  hideProductionStrip = false,
  onSaveClientTemplate,
  onLaunchTemplate,
  onRefresh,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [category, setCategory] = useState<'all' | AiTemplateGeneratorType>('all');
  const [scope, setScope] = useState<'all' | '_platform' | 'active_tenant'>('all');
  const [search, setSearch] = useState('');
  const [showComposer, setShowComposer] = useState(false);

  // New Custom Template Form
  const [newScope, setNewScope] = useState<string>(selectedProduction.slug);
  const [newGen, setNewGen] = useState<AiTemplateGeneratorType>('marketing_plan');
  const [newSector, setNewSector] = useState(selectedProduction.sectorEn || 'B2B Growth');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newTitleAr, setNewTitleAr] = useState('');
  const [newDescEn, setNewDescEn] = useState('');
  const [newPromptEn, setNewPromptEn] = useState('');
  const [newPromptAr, setNewPromptAr] = useState('');
  const [newBudget, setNewBudget] = useState<number>(selectedProduction.defaultBudgetUsd || 2000);
  const [newTags, setNewTags] = useState('Custom, Client, Bilingual');

  const clientContextKey = selectedProduction.auditKey || selectedProduction.slug;
  useEffect(() => {
    setNewScope(selectedProduction.slug);
    setNewSector(selectedProduction.sectorEn || 'B2B Growth');
    setNewBudget(selectedProduction.defaultBudgetUsd || 2000);
  }, [clientContextKey, selectedProduction.slug, selectedProduction.sectorEn, selectedProduction.defaultBudgetUsd]);

  const countsByGen = useMemo(() => {
    const map: Record<string, number> = { all: templates.length };
    for (const t of templates) {
      map[t.generatorType] = (map[t.generatorType] || 0) + 1;
    }
    return map;
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (category !== 'all' && t.generatorType !== category) return false;
      if (scope === '_platform' && t.tenantSlug !== '_platform') return false;
      if (scope === 'active_tenant' && t.tenantSlug !== selectedProduction.slug) return false;
      if (q) {
        const hay =
          `${t.templateCode} ${t.titleEn} ${t.titleAr} ${t.sector} ${t.descriptionEn} ${t.descriptionAr} ${t.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [templates, category, scope, selectedProduction.slug, search]);

  const handleUseTemplate = async (tpl: AiTemplateItem) => {
    try {
      void fetch(`/api/ops/templates/${tpl.id}/use`, { method: 'POST' });
    } catch {
      // non-blocking
    }
    onLaunchTemplate(tpl);
  };

  const handleAiTailorForTenant = async (tpl: AiTemplateItem) => {
    await runGuarded(`tpl_adapt_${tpl.id}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Tailoring Template for ${selectedProduction.nameEn}`,
        titleAr: `جاري تخصيص القالب لـ ${selectedProduction.nameAr}`,
        detailEn: 'Adapting bilingual prompt, industry terminology, and positioning via Gemini...',
        detailAr: hideProductionStrip
          ? 'جاري مواءمة النص والمصطلحات والتموضع التسويقي للعميل عبر الذكاء الاصطناعي...'
          : 'جاري مواءمة النص والمصطلحات والتموضع التسويقي للمنشأة عبر الذكاء الاصطناعي...',
      });
      try {
        const res = await fetch(`/api/ops/templates/${tpl.id}/ai-adapt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantSlug: selectedProduction.slug,
            tenantNameEn: selectedProduction.nameEn,
            tenantSector: selectedProduction.sectorEn,
            tenantUrl: selectedProduction.url,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI adaptation failed.');
        if (onSaveClientTemplate && selectedProduction.clientId) {
          onSaveClientTemplate(
            `AI Template · ${data.template?.titleEn || tpl.titleEn}`,
            data.template || tpl,
            `template_${data.template?.id || tpl.id}`
          );
        }
        await onRefresh();
        setScope('active_tenant');
        onNotify(
          'success',
          isAr
            ? hideProductionStrip
              ? `تم إنشاء نسخة مخصصة بالذكاء الاصطناعي من القالب للعميل ${selectedProduction.nameAr}.`
              : `تم إنشاء نسخة مخصصة بالذكاء الاصطناعي من القالب لمنشأة ${selectedProduction.nameAr}.`
            : `AI-tailored template saved for ${selectedProduction.nameEn}.`
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to tailor template.');
      } finally {
        onFeedback(null);
      }
    });
  };

  const handleSaveCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitleEn.trim() || !newPromptEn.trim()) {
      onNotify('error', isAr ? 'عنوان القالب ونص التوجيه مطلوبان.' : 'Template title and AI prompt preset are required.');
      return;
    }
    await runGuarded('tpl_create', async () => {
      try {
        const payload = {
          tenantSlug: hideProductionStrip ? selectedProduction.slug : newScope,
          generatorType: newGen,
          sector: newSector.trim() || 'Custom',
          titleEn: newTitleEn.trim(),
          titleAr: newTitleAr.trim() || newTitleEn.trim(),
          descriptionEn: newDescEn.trim() || newTitleEn.trim(),
          descriptionAr: newDescEn.trim() || newTitleAr.trim() || newTitleEn.trim(),
          promptPresetEn: newPromptEn.trim(),
          promptPresetAr: newPromptAr.trim() || newPromptEn.trim(),
          config: {
            budgetUsd: Math.max(100, Number(newBudget) || 1500),
            timeframeDays: 90,
          },
          tags: newTags
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          isFeatured: true,
        };
        const res = await fetch('/api/ops/templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save template.');
        if (onSaveClientTemplate && selectedProduction.clientId) {
          onSaveClientTemplate(
            `Custom Template · ${payload.titleEn}`,
            data.template || payload,
            `template_${data.template?.id || Date.now()}`
          );
        }
        setNewTitleEn('');
        setNewTitleAr('');
        setNewDescEn('');
        setNewPromptEn('');
        setNewPromptAr('');
        setShowComposer(false);
        await onRefresh();
        onNotify(
          'success',
          isAr
            ? hideProductionStrip
              ? `تم حفظ القالب للعميل ${selectedProduction.nameAr} بنجاح.`
              : 'تم حفظ القالب الذكي الجديد بنجاح.'
            : hideProductionStrip
            ? `Custom AI template saved to client ${selectedProduction.nameEn}.`
            : 'Custom AI template saved.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to save template.');
      }
    });
  };

  const handleDeleteTemplate = async (tpl: AiTemplateItem) => {
    await runGuarded(`tpl_del_${tpl.id}`, async () => {
      try {
        const res = await fetch(`/api/ops/templates/${tpl.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed.');
        await onRefresh();
        onNotify('success', isAr ? 'تم حذف القالب المخصص.' : 'Custom template deleted.');
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to delete template.');
      }
    });
  };

  const handleCopyPrompt = async (tpl: AiTemplateItem) => {
    try {
      await navigator.clipboard.writeText(isAr ? tpl.promptPresetAr : tpl.promptPresetEn);
      onNotify('success', isAr ? 'تم نسخ نص التوجيه الذكي.' : 'AI prompt preset copied.');
    } catch {
      onNotify('error', isAr ? 'تعذر النسخ.' : 'Copy failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Generator Tabs */}
      <section className="eemp-light-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? hideProductionStrip
                  ? `مكتبة قوالب الذكاء الاصطناعي · ${selectedProduction.nameAr}`
                  : 'مكتبة قوالب الذكاء الاصطناعي الجاهزة والمنشآت'
                : hideProductionStrip
                ? `Curated & Client AI Generator Templates · ${selectedProduction.nameEn}`
                : 'Curated & Per-Tenant AI Generator Templates'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {templates.length} {isAr ? 'قالب جاهز' : 'ready templates'}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr ? 'قوالب AI الجاهزة لكل مولّد في الاستوديو' : 'Ready AI Templates Studio'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? hideProductionStrip
                  ? 'ابدأ بنقرة واحدة من قوالب احترافية ثنائية اللغة لمولد الهوية، خطط التسويق، حزم الميديا، الجرافيك، الإعلانات، والعروض والعقود — أو خصّص أي قالب للعميل النشط بالذكاء الاصطناعي.'
                  : 'ابدأ بنقرة واحدة من قوالب احترافية ثنائية اللغة لمولد الهوية، خطط التسويق، حزم الميديا، الجرافيك، الإعلانات، والعروض والعقود — أو خصّص أي قالب للمنشأة النشطة بالذكاء الاصطناعي.'
                : hideProductionStrip
                ? 'Launch any generator in one click with battle-tested bilingual presets for Brand Identity, Marketing Plans, Media Packages, Graphics, Paid Ads, and Proposals — or AI-tailor any template for the active client.'
                : 'Launch any generator in one click with battle-tested bilingual presets for Brand Identity, Marketing Plans, Media Packages, Graphics, Paid Ads, and Proposals — or AI-tailor any template for the active tenant.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowComposer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'إنشاء قالب AI مخصص' : 'Create Custom Template'}</span>
          </button>
        </div>

        {/* Custom Template Composer */}
        {showComposer && (
          <form
            onSubmit={(e) => void handleSaveCustomTemplate(e)}
            className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs"
          >
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">
                {isAr ? (hideProductionStrip ? 'العميل النشط' : 'النطاق') : hideProductionStrip ? 'Active Client' : 'Scope'}
              </label>
              {hideProductionStrip ? (
                <div className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-800 dark:text-slate-100 truncate">
                  {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
                </div>
              ) : (
                <select
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="_platform">{isAr ? 'قوالب عامة لجميع المنشآت' : 'Global (All Tenants)'}</option>
                  {productions.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {isAr ? p.nameAr : p.nameEn}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">{isAr ? 'المولّد المستهدف' : 'Target Generator'}</label>
              <select
                value={newGen}
                onChange={(e) => setNewGen(e.target.value as AiTemplateGeneratorType)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {GENERATOR_META.filter((g) => g.id !== 'all').map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.ar : g.en}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">{isAr ? 'القطاع' : 'Sector'}</label>
              <input
                type="text"
                value={newSector}
                onChange={(e) => setNewSector(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">{isAr ? 'الميزانية الافتراضية ($)' : 'Default Budget ($)'}</label>
              <input
                type="number"
                value={newBudget}
                onChange={(e) => setNewBudget(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-slate-500 mb-1">{isAr ? 'عنوان القالب (إنجليزي) *' : 'Template Title (English) *'}</label>
              <input
                type="text"
                required
                value={newTitleEn}
                onChange={(e) => setNewTitleEn(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-slate-500 mb-1">{isAr ? 'عنوان القالب (عربي)' : 'Template Title (Arabic)'}</label>
              <input
                type="text"
                value={newTitleAr}
                onChange={(e) => setNewTitleAr(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-slate-500 mb-1">{isAr ? 'نص التوجيه للذكاء الاصطناعي (EN) *' : 'AI Prompt Preset (English) *'}</label>
              <textarea
                rows={3}
                required
                value={newPromptEn}
                onChange={(e) => setNewPromptEn(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-slate-500 mb-1">{isAr ? 'نص التوجيه للذكاء الاصطناعي (AR)' : 'AI Prompt Preset (Arabic)'}</label>
              <textarea
                rows={3}
                value={newPromptAr}
                onChange={(e) => setNewPromptAr(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-slate-500 mb-1">{isAr ? 'وصف مختصر' : 'Short Description'}</label>
              <input
                type="text"
                value={newDescEn}
                onChange={(e) => setNewDescEn(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-slate-500 mb-1">{isAr ? 'الوسوم (مفصولة بفاصلة)' : 'Tags (comma separated)'}</label>
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={isBusy('tpl_create')}
                className="w-full px-4 py-2 font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:opacity-90 rounded-lg disabled:opacity-60"
              >
                {isAr
                  ? hideProductionStrip
                    ? 'حفظ للعميل'
                    : 'حفظ القالب'
                  : hideProductionStrip
                  ? 'Save to Client'
                  : 'Save Template'}
              </button>
            </div>
          </form>
        )}

        {/* Generator Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4 border-t border-slate-100 dark:border-slate-800">
          {GENERATOR_META.map((gen) => {
            const Icon = gen.icon;
            const active = category === gen.id;
            const count = countsByGen[gen.id] || 0;
            return (
              <button
                key={gen.id}
                type="button"
                onClick={() => setCategory(gen.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isAr ? gen.ar : gen.en}</span>
                <span className={`font-mono-tabular text-[11px] ${active ? 'text-teal-200' : 'text-slate-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Scope Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'ابحث في القوالب الجاهزة حسب القطاع أو الهدف...' : 'Search ready templates by sector, channel, or title...'}
              className="w-full ps-9 pe-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'all', en: 'All Scopes', ar: 'الكل' },
                { id: '_platform', en: 'Curated Library', ar: 'قوالب جاهزة' },
                {
                  id: 'active_tenant',
                  en: `${selectedProduction.nameEn} Custom`,
                  ar: `قوالب ${selectedProduction.nameAr}`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === opt.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isAr ? opt.ar : opt.en}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredTemplates.map((tpl) => {
          const genInfo = GENERATOR_META.find((g) => g.id === tpl.generatorType);
          const GenIcon = genInfo?.icon || Sparkles;
          return (
            <article
              key={tpl.id}
              className="eemp-light-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-medium text-teal-700 dark:text-teal-300 truncate">
                    <GenIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? genInfo?.ar : genInfo?.en}</span>
                  </span>
                  <span className="font-mono-tabular shrink-0">
                    {tpl.tenantSlug === '_platform' ? (isAr ? 'عام' : 'Curated') : tpl.tenantSlug} · {tpl.usageCount}x
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {isAr ? tpl.titleAr : tpl.titleEn}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {isAr ? tpl.descriptionAr : tpl.descriptionEn}
                  </p>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {tpl.sector}
                  </span>
                  {tpl.config.budgetUsd ? (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono-tabular">${tpl.config.budgetUsd.toLocaleString()}</span>
                    </>
                  ) : null}
                  {tpl.config.aspectRatio ? (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{tpl.config.aspectRatio}</span>
                    </>
                  ) : null}
                  {tpl.tags.length > 0 && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{tpl.tags.slice(0, 3).join(' / ')}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleUseTemplate(tpl)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{isAr ? 'فتح في المولّد' : 'Launch in Generator'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleAiTailorForTenant(tpl)}
                    disabled={isBusy(`tpl_adapt_${tpl.id}`)}
                    title={
                      isAr
                        ? hideProductionStrip
                          ? `تخصيص بالـ AI للعميل ${selectedProduction.nameAr}`
                          : `تخصيص بالـ AI لمنشأة ${selectedProduction.nameAr}`
                        : `AI Tailor for ${selectedProduction.nameEn}`
                    }
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md whitespace-nowrap disabled:opacity-60"
                  >
                    <Wand2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                    <span>{isAr ? 'تخصيص AI' : 'AI Tailor'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(tpl)}
                    title={isAr ? 'نسخ نص التوجيه' : 'Copy prompt preset'}
                    className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {!tpl.isSystem && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl)}
                      disabled={isBusy(`tpl_del_${tpl.id}`)}
                      title={isAr ? 'حذف القالب' : 'Delete custom template'}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
