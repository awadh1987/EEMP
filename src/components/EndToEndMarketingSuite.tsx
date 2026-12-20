import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Workflow,
  Zap,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { BrandedFeedbackState } from '../types/platformOps';
import type {
  AiRoasRecommendation,
  ContentChannel,
  ContentStatus,
  E2eMarketingSnapshot,
  MarketIntelType,
} from '../types/e2eMarketing';
import type { WorkspaceViewId } from './WorkspaceLauncherNav';
import { useActionGuard } from '../hooks/useActionGuard';
import { exportE2eExecutiveExcel, exportE2eExecutivePdf } from '../utils/e2eExecutiveExport';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';

interface EndToEndMarketingSuiteProps {
  uiLang: UiLanguage;
  selectedProduction: ProductionProfile;
  authHeaders?: Record<string, string>;
  onBillingRequired?: (message: string) => void;
  onNavigateView: (view: WorkspaceViewId) => void;
  onNotifyFeedback: (fb: BrandedFeedbackState) => void;
}

type E2eTabId = 'lifecycle' | 'calendar' | 'workflows' | 'intel' | 'attribution';

const CHANNEL_LABELS: Record<string, { en: string; ar: string }> = {
  instagram: { en: 'Instagram', ar: 'إنستغرام' },
  tiktok: { en: 'TikTok', ar: 'تيك توك' },
  linkedin: { en: 'LinkedIn', ar: 'لينكدإن' },
  x: { en: 'X / Twitter', ar: 'إكس' },
  youtube: { en: 'YouTube', ar: 'يوتيوب' },
  whatsapp: { en: 'WhatsApp', ar: 'واتساب' },
  email: { en: 'Email', ar: 'البريد' },
  blog_seo: { en: 'Blog / SEO', ar: 'المدونة / SEO' },
  meta_ads: { en: 'Meta Ads', ar: 'إعلانات ميتا' },
  google_search: { en: 'Google Search', ar: 'بحث جوجل' },
  tiktok_ads: { en: 'TikTok Ads', ar: 'إعلانات تيك توك' },
  whatsapp_crm: { en: 'WhatsApp CRM', ar: 'واتساب CRM' },
  email_automation: { en: 'Email Journeys', ar: 'أتمتة البريد' },
  organic_seo: { en: 'Organic SEO/GEO', ar: 'البحث العضوي' },
  direct_referral: { en: 'Direct & Referral', ar: 'مباشر وإحالات' },
};

function fmtUsd(value: number): string {
  return `$${Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export const EndToEndMarketingSuite: React.FC<EndToEndMarketingSuiteProps> = ({
  uiLang,
  selectedProduction,
  authHeaders,
  onBillingRequired,
  onNavigateView,
  onNotifyFeedback,
}) => {
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();

  const [scopeMode, setScopeMode] = useState<'tenant' | 'platform'>('tenant');
  const activeTenantSlug = scopeMode === 'platform' ? '_platform' : selectedProduction.slug;
  const activeBrandName =
    scopeMode === 'platform'
      ? isAr
        ? 'منصة End-to-End Marketing Platform (EEMP)'
        : 'End-to-End Marketing Platform (EEMP)'
      : isAr
      ? selectedProduction.nameAr || selectedProduction.nameEn
      : selectedProduction.nameEn;
  const activeDomainUrl =
    scopeMode === 'platform'
      ? 'https://marketing-ye.online'
      : selectedProduction.url || `https://${selectedProduction.slug}.marketing-ye.online`;

  const [activeTab, setActiveTab] = useState<E2eTabId>('lifecycle');
  const [snapshot, setSnapshot] = useState<E2eMarketingSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Orchestrator state
  const [launchGoal, setLaunchGoal] = useState<string>('');

  // Calendar state
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [calFormOpen, setCalFormOpen] = useState(false);
  const [calChannel, setCalChannel] = useState<ContentChannel>('instagram');
  const [calCampaign, setCalCampaign] = useState('Q1 Growth Sprint');
  const [calTitleEn, setCalTitleEn] = useState('');
  const [calTitleAr, setCalTitleAr] = useState('');
  const [calCaptionEn, setCalCaptionEn] = useState('');
  const [calCaptionAr, setCalCaptionAr] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Workflow state
  const [wfFormOpen, setWfFormOpen] = useState(false);
  const [wfNameEn, setWfNameEn] = useState('');
  const [wfNameAr, setWfNameAr] = useState('');
  const [wfTrigger, setWfTrigger] = useState('new_lead_captured');
  const [wfSegment, setWfSegment] = useState('High-Intent Inbound Leads');
  const [wfChannels, setWfChannels] = useState('WhatsApp + Email + CRM');
  const [wfStepAction, setWfStepAction] = useState('');
  const [aiWfGoal, setAiWfGoal] = useState('');

  // Market Intel state
  const [intelFilter, setIntelFilter] = useState<'all' | MarketIntelType>('all');
  const [intelFormOpen, setIntelFormOpen] = useState(false);
  const [intelType, setIntelType] = useState<MarketIntelType>('competitor');
  const [intelNameEn, setIntelNameEn] = useState('');
  const [intelNameAr, setIntelNameAr] = useState('');
  const [intelSummaryEn, setIntelSummaryEn] = useState('');
  const [intelKeywords, setIntelKeywords] = useState('');
  const [intelScore, setIntelScore] = useState('82');

  // Attribution & A/B Lab state
  const [attrFormOpen, setAttrFormOpen] = useState(false);
  const [attrChannel, setAttrChannel] = useState('meta_ads');
  const [attrSpend, setAttrSpend] = useState('2500');
  const [attrRevenue, setAttrRevenue] = useState('14500');
  const [attrLeads, setAttrLeads] = useState('140');
  const [attrDeals, setAttrDeals] = useState('18');
  const [roasAdvice, setRoasAdvice] = useState<AiRoasRecommendation | null>(null);

  const [expFormOpen, setExpFormOpen] = useState(false);
  const [expNameEn, setExpNameEn] = useState('');
  const [expChannel, setExpChannel] = useState('meta_ads');
  const [expHypothesis, setExpHypothesis] = useState('');
  const [expVarA, setExpVarA] = useState('Control A: Standard Offer');
  const [expVarB, setExpVarB] = useState('Challenger B: Instant WhatsApp Quote');

  const activeClientId = (selectedProduction as { clientId?: string }).clientId;
  const actionFeedback = useActionFeedback();
  const activeFeedbackIdRef = React.useRef<string>('');
  const e2eHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authHeaders || {}),
      'X-Tenant-Slug': activeTenantSlug,
    }),
    [authHeaders, activeTenantSlug]
  );

  const extractApiError = (res: Response, data: Record<string, unknown>, fallback: string): string => {
    if (res.status === 402) {
      const msg402 = formatBilling402Context(data, fallback, isAr);
      onBillingRequired?.(msg402);
      return msg402;
    }
    const raw = extractApiErrorMessage(data, '', isAr);
    return raw ? `${raw} (HTTP ${res.status})` : `${fallback} (HTTP ${res.status})`;
  };

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/e2e/overview?tenantSlug=${encodeURIComponent(activeTenantSlug)}`,
        { headers: { ...(authHeaders || {}), 'X-Tenant-Slug': activeTenantSlug } }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiError(res, data, 'Failed to load End-to-End overview'));
      setSnapshot(data as E2eMarketingSnapshot);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workspace');
    } finally {
      setLoading(false);
    }
  }, [activeTenantSlug, authHeaders]);

  useEffect(() => {
    setRoasAdvice(null);
    void fetchOverview();
  }, [fetchOverview]);

  const notify = (
    phase: BrandedFeedbackState['phase'],
    titleEn: string,
    titleAr: string,
    detailEn?: string,
    detailAr?: string
  ) => {
    if (activeFeedbackIdRef.current) {
      actionFeedback.dismiss(activeFeedbackIdRef.current);
      activeFeedbackIdRef.current = '';
    }
    if (phase === 'processing' || phase === 'loading') {
      activeFeedbackIdRef.current = actionFeedback.showLoading(titleEn, titleAr, {
        mode: 'overlay',
        detailEn,
        detailAr,
      });
    } else if (phase === 'saving') {
      activeFeedbackIdRef.current = actionFeedback.showLoading(titleEn, titleAr, {
        mode: 'toast',
        detailEn,
        detailAr,
      });
    } else if (phase === 'success') {
      actionFeedback.showSuccess(titleEn, titleAr);
    } else if (phase === 'error') {
      actionFeedback.showError(
        detailEn ? `${titleEn}: ${detailEn}` : titleEn,
        detailAr || detailEn ? `${titleAr}: ${detailAr || detailEn}` : titleAr
      );
    }
    onNotifyFeedback({ visible: false, phase: 'success', titleEn: '', titleAr: '' });
  };

  // One-Click Full Lifecycle Launch Orchestrator
  const handleOrchestrateLaunch = async () => {
    await runGuarded('orchestrate-launch', async () => {
      notify(
        'processing',
        'Orchestrating End-to-End Campaign…',
        'جاري بناء حملة تسويقية متكاملة من البداية للنهاية…',
        'Creating content schedule, automation journey, SEO/GEO intel & A/B test in PostgreSQL',
        'جاري إنشاء المحتوى وأتمتة الرحلة وذكاء السوق وتجربة A/B في قاعدة البيانات'
      );
      try {
        const res = await fetch('/api/e2e/orchestrate-launch', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            brandName: activeBrandName,
            domainUrl: activeDomainUrl,
            goal:
              launchGoal.trim() ||
              `Launch commercial End-to-End campaign for ${activeBrandName} to scale qualified leads & revenue`,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Orchestration failed'));
        if (data.snapshot) setSnapshot(data.snapshot);
        setLaunchGoal('');
        notify(
          'success',
          'Full-Funnel Campaign Ready',
          'تم بناء الحملة المتكاملة بنجاح',
          `Added calendar post, automation journey, SEO/GEO radar & A/B split test for ${data.campaignName}`,
          `تمت إضافة المحتوى ورحلة الأتمتة وذكاء السوق وتجربة A/B بنجاح`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        notify(
          'error',
          'Orchestration Failed',
          'تعذر تشغيل المحرك المتكامل',
          msg,
          msg
        );
      }
    });
  };

  // Calendar Actions
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitleEn.trim()) return;
    await runGuarded('create-post', async () => {
      notify('saving', 'Scheduling Content Post…', 'جاري جدولة المحتوى…');
      try {
        const res = await fetch('/api/e2e/calendar', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            channel: calChannel,
            campaignName: calCampaign.trim() || 'Always-On Growth',
            titleEn: calTitleEn.trim(),
            titleAr: calTitleAr.trim() || calTitleEn.trim(),
            captionEn: calCaptionEn.trim(),
            captionAr: calCaptionAr.trim(),
            domainUrl: activeDomainUrl,
            status: 'scheduled',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Failed to save post'));
        setCalTitleEn('');
        setCalTitleAr('');
        setCalCaptionEn('');
        setCalCaptionAr('');
        setCalFormOpen(false);
        await fetchOverview();
        notify('success', 'Content Scheduled', 'تمت جدولة المنشور بنجاح');
      } catch (err) {
        notify('error', 'Save Failed', 'فشل الحفظ', err instanceof Error ? err.message : '');
      }
    });
  };

  const handleAiGenerateWeek = async () => {
    await runGuarded('ai-calendar-week', async () => {
      notify(
        'processing',
        'Generating Bilingual Multi-Channel Week…',
        'جاري توليد جدول أسبوعي ثنائي اللغة بالذكاء الاصطناعي…'
      );
      try {
        const res = await fetch('/api/e2e/calendar/ai-generate', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            brandName: activeBrandName,
            domainUrl: activeDomainUrl,
            campaignGoal:
              launchGoal.trim() || 'Drive qualified leads, instant quotes, and high-trust brand authority',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'AI generation failed'));
        await fetchOverview();
        notify(
          'success',
          'Weekly Schedule Generated',
          'تم توليد الجدول الأسبوعي بنجاح',
          `${data.posts?.length || 4} posts scheduled with UTM tracking`,
          `تمت جدولة ${data.posts?.length || 4} منشورات مع روابط تتبع UTM`
        );
      } catch (err) {
        notify('error', 'Generation Failed', 'فشل التوليد', err instanceof Error ? err.message : '');
      }
    });
  };

  const handleUpdatePostStatus = async (id: number, status: ContentStatus) => {
    await runGuarded(`post-status-${id}`, async () => {
      try {
        const res = await fetch(`/api/e2e/calendar/${id}`, {
          method: 'PATCH',
          headers: e2eHeaders,
          body: JSON.stringify({ tenantSlug: activeTenantSlug, status }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Update failed'));
        await fetchOverview();
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Update Failed', 'تعذر تحديث الحالة', msg, msg);
      }
    });
  };

  const handleDeletePost = async (id: number) => {
    await runGuarded(`del-post-${id}`, async () => {
      const res = await fetch(`/api/e2e/calendar/${id}?tenantSlug=${encodeURIComponent(activeTenantSlug)}`, {
        method: 'DELETE',
        headers: e2eHeaders,
      });
      if (res.ok) await fetchOverview();
    });
  };

  // Workflow Actions
  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfNameEn.trim()) return;
    await runGuarded('create-wf', async () => {
      notify('saving', 'Creating Automation Journey…', 'جاري حفظ رحلة الأتمتة…');
      try {
        const res = await fetch('/api/e2e/workflows', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            nameEn: wfNameEn.trim(),
            nameAr: wfNameAr.trim() || wfNameEn.trim(),
            triggerEvent: wfTrigger,
            audienceSegment: wfSegment.trim() || 'All Active Leads',
            channelMix: wfChannels.trim() || 'WhatsApp + Email',
            steps: [
              {
                order: 1,
                channel: 'WhatsApp',
                delayLabel: 'Instant (0m)',
                actionEn: wfStepAction.trim() || 'Deliver personalized bilingual offer and booking link',
                actionAr: wfStepAction.trim() || 'إرسال عرض مخصص ثنائي اللغة مع رابط الحجز المباشر',
              },
              {
                order: 2,
                channel: 'Email + CRM',
                delayLabel: '+6 hours',
                actionEn: 'Score intent, log deal in pipeline, and alert account owner',
                actionAr: 'تقييم الجدية وتسجيل الصفقة وتنبيه مدير الحساب',
              },
            ],
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Failed to create workflow'));
        setWfNameEn('');
        setWfNameAr('');
        setWfStepAction('');
        setWfFormOpen(false);
        await fetchOverview();
        notify('success', 'Workflow Activated', 'تم تفعيل رحلة الأتمتة');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Save Failed', 'فشل الحفظ', msg, msg);
      }
    });
  };

  const handleAiBuildWorkflow = async () => {
    await runGuarded('ai-wf-build', async () => {
      notify('processing', 'Designing AI Customer Journey…', 'جاري تصميم رحلة العميل بالذكاء الاصطناعي…');
      try {
        const res = await fetch('/api/e2e/workflows/ai-build', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            brandName: activeBrandName,
            goal: aiWfGoal.trim() || 'Convert pricing visitors & proposal viewers into signed contracts',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'AI workflow failed'));
        setAiWfGoal('');
        await fetchOverview();
        notify('success', 'AI Journey Deployed', 'تم نشر رحلة الأتمتة الذكية');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'AI Build Failed', 'تعذر البناء الذكي', msg, msg);
      }
    });
  };

  const handleToggleWorkflow = async (id: number, nextStatus: 'active' | 'paused') => {
    await runGuarded(`wf-toggle-${id}`, async () => {
      const res = await fetch(`/api/e2e/workflows/${id}`, {
        method: 'PATCH',
        headers: e2eHeaders,
        body: JSON.stringify({ tenantSlug: activeTenantSlug, status: nextStatus }),
      });
      if (res.ok) await fetchOverview();
    });
  };

  const handleRunWorkflowNow = async (id: number) => {
    await runGuarded(`wf-run-${id}`, async () => {
      notify('processing', 'Executing Automation Batch…', 'جاري تشغيل دفعة الأتمتة…');
      const res = await fetch(`/api/e2e/workflows/${id}/run?tenantSlug=${encodeURIComponent(activeTenantSlug)}`, {
        method: 'POST',
        headers: e2eHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchOverview();
        notify(
          'success',
          'Journey Batch Executed',
          'تم تنفيذ رحلة الأتمتة بنجاح',
          'Live runs, conversions & History Vault updated',
          'تم تحديث الإحصائيات وسجل التاريخ تلقائياً'
        );
      } else {
        const msg = extractApiError(res, data, 'Execution failed');
        notify('error', 'Execution Failed', 'فشل التشغيل', msg, msg);
      }
    });
  };

  // Market Intel Actions
  const handleCreateIntel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intelNameEn.trim()) return;
    await runGuarded('create-intel', async () => {
      notify('saving', 'Saving Market Intel…', 'جاري حفظ ملف الذكاء السوقي…');
      try {
        const res = await fetch('/api/e2e/intel', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            intelType,
            nameEn: intelNameEn.trim(),
            nameAr: intelNameAr.trim() || intelNameEn.trim(),
            domainUrl: activeDomainUrl,
            summaryEn: intelSummaryEn.trim(),
            summaryAr: intelSummaryEn.trim(),
            strengthScore: Number(intelScore || 80),
            keywords: intelKeywords
              .split(',')
              .map((k) => k.trim())
              .filter(Boolean),
            opportunities: ['Capture high-intent bilingual queries with instant quote CTA'],
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Save failed'));
        setIntelNameEn('');
        setIntelNameAr('');
        setIntelSummaryEn('');
        setIntelKeywords('');
        setIntelFormOpen(false);
        await fetchOverview();
        notify('success', 'Intel Profile Saved', 'تم حفظ ملف الذكاء السوقي');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Save Failed', 'تعذر الحفظ', msg, msg);
      }
    });
  };

  const handleAiMarketScan = async () => {
    await runGuarded('ai-intel-scan', async () => {
      notify(
        'processing',
        'Running AI Competitor & SEO/GEO Scan…',
        'جاري تحليل المنافسين وفجوات البحث الذكي SEO/GEO…'
      );
      try {
        const res = await fetch('/api/e2e/intel/ai-analyze', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            brandName: activeBrandName,
            sector: selectedProduction.sectorEn || 'Commercial Digital Services',
            domainUrl: activeDomainUrl,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Scan failed'));
        await fetchOverview();
        notify('success', 'Market Intelligence Updated', 'تم تحديث ذكاء السوق والمنافسين');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Market Scan Failed', 'تعذر إجراء المسح السوقي', msg, msg);
      }
    });
  };

  // Attribution & A/B Actions
  const handleSaveAttribution = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGuarded('save-attr', async () => {
      notify('saving', 'Updating ROAS Ledger…', 'جاري تحديث سجل العائد ROAS…');
      try {
        const res = await fetch('/api/e2e/attribution', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({
            tenantSlug: activeTenantSlug,
            clientId: activeClientId,
            periodMonth: '2026-12',
            channel: attrChannel,
            spendUsd: Number(attrSpend || 0),
            revenueUsd: Number(attrRevenue || 0),
            leads: Number(attrLeads || 0),
            dealsWon: Number(attrDeals || 0),
            impressions: Math.max(1000, Number(attrLeads || 10) * 650),
            clicks: Math.max(100, Number(attrLeads || 10) * 18),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Attribution update failed'));
        setAttrFormOpen(false);
        await fetchOverview();
        notify('success', 'Channel Attribution Saved', 'تم تحديث نسب العائد بنجاح');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Save Failed', 'فشل حفظ البيانات', msg, msg);
      }
    });
  };

  const handleAiRoasOptimize = async () => {
    await runGuarded('ai-roas-opt', async () => {
      notify('processing', 'Analyzing Multi-Touch ROAS…', 'جاري تحليل العائد وإعادة توزيع الميزانية…');
      try {
        const res = await fetch('/api/e2e/attribution/ai-optimize', {
          method: 'POST',
          headers: e2eHeaders,
          body: JSON.stringify({ tenantSlug: activeTenantSlug, clientId: activeClientId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiError(res, data, 'Optimization failed'));
        setRoasAdvice(data.recommendation);
        notify('success', 'AI Budget Plan Ready', 'خطة إعادة توزيع الميزانية جاهزة');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        notify('error', 'Optimization Failed', 'تعذر التحليل الذكي', msg, msg);
      }
    });
  };

  const handleCreateExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expNameEn.trim()) return;
    await runGuarded('create-exp', async () => {
      const res = await fetch('/api/e2e/experiments', {
        method: 'POST',
        headers: e2eHeaders,
        body: JSON.stringify({
          tenantSlug: activeTenantSlug,
          clientId: activeClientId,
          nameEn: expNameEn.trim(),
          nameAr: expNameEn.trim(),
          channel: expChannel,
          hypothesisEn: expHypothesis.trim(),
          hypothesisAr: expHypothesis.trim(),
          variantALabel: expVarA.trim() || 'Control A',
          variantBLabel: expVarB.trim() || 'Challenger B',
        }),
      });
      if (res.ok) {
        setExpNameEn('');
        setExpHypothesis('');
        setExpFormOpen(false);
        await fetchOverview();
        notify('success', 'A/B Experiment Launched', 'تم إطلاق تجربة A/B بنجاح');
      }
    });
  };

  const handlePromoteExperimentWinner = async (id: number, winner: 'winner_a' | 'winner_b') => {
    await runGuarded(`exp-win-${id}`, async () => {
      const res = await fetch(`/api/e2e/experiments/${id}`, {
        method: 'PATCH',
        headers: e2eHeaders,
        body: JSON.stringify({
          tenantSlug: activeTenantSlug,
          status: winner,
          winnerNotes:
            winner === 'winner_b'
              ? 'Promoted Challenger B as winning production control across active campaigns.'
              : 'Retained Control A as benchmark winner.',
        }),
      });
      if (res.ok) {
        await fetchOverview();
        notify('success', 'Winner Promoted', 'تم اعتماد النسخة الفائزة');
      }
    });
  };

  const filteredCalendar = useMemo(() => {
    if (!snapshot) return [];
    if (channelFilter === 'all') return snapshot.calendar;
    return snapshot.calendar.filter((c) => c.channel === channelFilter);
  }, [snapshot, channelFilter]);

  const filteredIntel = useMemo(() => {
    if (!snapshot) return [];
    if (intelFilter === 'all') return snapshot.marketIntel;
    return snapshot.marketIntel.filter((i) => i.intelType === intelFilter);
  }, [snapshot, intelFilter]);

  const handleStageJump = (targetView: string) => {
    if (targetView === 'e2e_intel') setActiveTab('intel');
    else if (targetView === 'e2e_calendar') setActiveTab('calendar');
    else if (targetView === 'e2e_workflows') setActiveTab('workflows');
    else if (targetView === 'e2e_attribution') setActiveTab('attribution');
    else onNavigateView(targetView as WorkspaceViewId);
  };

  const tabs: Array<{ id: E2eTabId; en: string; ar: string; icon: typeof Compass; count?: number }> = [
    { id: 'lifecycle', en: 'Lifecycle Command', ar: 'قيادة الدورة الكاملة', icon: Compass },
    {
      id: 'calendar',
      en: 'Content Calendar',
      ar: 'جدولة المحتوى',
      icon: CalendarDays,
      count: snapshot?.calendar.length,
    },
    {
      id: 'workflows',
      en: 'Automation Journeys',
      ar: 'أتمتة الرحلات',
      icon: Workflow,
      count: snapshot?.workflows.length,
    },
    {
      id: 'intel',
      en: 'Market & SEO/GEO',
      ar: 'السوق و SEO/GEO',
      icon: Search,
      count: snapshot?.marketIntel.length,
    },
    {
      id: 'attribution',
      en: 'Attribution, ROAS & A/B',
      ar: 'العائد ROAS وتجارب A/B',
      icon: BarChart3,
      count: snapshot?.attribution.length,
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Header Control Surface */}
      <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Rocket className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? 'منصة التسويق التجارية المتكاملة من البداية للنهاية'
                  : 'Commercial End-to-End Marketing Operating System'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {activeBrandName}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {isAr
                ? 'أدر دورة التسويق الكاملة في مساحة واحدة: ذكاء السوق والمنافسين، جدولة المحتوى متعدد القنوات، أتمتة رحلات العملاء، تجارب A/B، وقياس العائد ROAS مع تصدير تنفيذي فوري.'
                : 'Run every stage from market intel and omnichannel publishing to customer journey automation, A/B experimentation, and multi-touch ROAS attribution in one isolated agency workspace.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Scope Switcher: Tenant vs Platform */}
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-1">
              <button
                type="button"
                onClick={() => setScopeMode('tenant')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  scopeMode === 'tenant'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isAr ? `المنشأة: ${selectedProduction.slug}` : `Tenant: ${selectedProduction.slug}`}
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('platform')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  scopeMode === 'platform'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isAr ? 'منصة EEMP الرئيسية' : 'EEMP Platform'}
              </button>
            </div>

            {snapshot && (
              <>
                <button
                  type="button"
                  onClick={() => exportE2eExecutivePdf(snapshot, activeBrandName)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تقرير PDF' : 'Board PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportE2eExecutiveExcel(snapshot, activeBrandName)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void fetchOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Executive KPI Row */}
        {snapshot && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'جاهزية الدورة الكاملة' : 'Lifecycle Readiness'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-indigo-600 dark:text-indigo-400">
                {snapshot.summary.overallLifecycleScore}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'الإيرادات المنسوبة' : 'Attributed Revenue'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                {fmtUsd(snapshot.summary.totalRevenueUsd)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'العائد الإجمالي ROAS' : 'Blended ROAS'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                {snapshot.summary.blendedRoas.toFixed(2)}x
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'تكلفة الاستحواذ CAC' : 'Blended CAC'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                {fmtUsd(snapshot.summary.blendedCacUsd)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'الرحلات النشطة' : 'Active Journeys'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                {snapshot.summary.activeWorkflows}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'المحتوى الجاهز والمنشور' : 'Content Live / Ready'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                {snapshot.summary.scheduledOrPublishedPosts}
              </div>
            </div>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{isAr ? tab.ar : tab.en}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`text-[11px] tabular-nums font-bold ${
                      active ? 'text-indigo-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {loading && !snapshot ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
          {isAr ? 'جاري تحميل بيانات منصة التسويق المتكاملة…' : 'Loading End-to-End Marketing Suite…'}
        </div>
      ) : null}

      {/* TAB 1: LIFECYCLE COMMAND & ONE-CLICK ORCHESTRATOR */}
      {snapshot && activeTab === 'lifecycle' && (
        <div className="space-y-6">
          {/* One-Click Go-To-Market Auto-Orchestrator */}
          <section className="eemp-light-card rounded-2xl border border-indigo-200 dark:border-indigo-900/70 bg-gradient-to-br from-indigo-50/80 via-white to-slate-50 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isAr
                      ? 'منسق الإطلاق التجاري بنقرة واحدة (AI Auto-Orchestrator)'
                      : 'One-Click End-to-End Campaign Auto-Orchestrator'}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isAr
                    ? 'ولّد حملة متكاملة مرتبطة عبر 4 وحدات فوراً'
                    : 'Generate a Coordinated Full-Funnel Launch Across 4 Modules in One Click'}
                </h2>
                <input
                  type="text"
                  value={launchGoal}
                  onChange={(e) => setLaunchGoal(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: إطلاق باقة الربع الأول ومضاعفة طلبات عروض الأسعار خلال 30 يوماً…'
                      : 'e.g., Launch Q1 enterprise retainer offer and double qualified WhatsApp quotes in 30 days…'
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleOrchestrateLaunch()}
                disabled={isBusy('orchestrate-launch')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold whitespace-nowrap shadow-sm disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                <span>
                  {isBusy('orchestrate-launch')
                    ? isAr
                      ? 'جاري التنسيق…'
                      : 'Orchestrating…'
                    : isAr
                    ? 'إطلاق دورة كاملة بالذكاء الاصطناعي'
                    : 'Auto-Build End-to-End Launch'}
                </span>
              </button>
            </div>
          </section>

          {/* 7-Stage Connected Marketing Lifecycle */}
          <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isAr ? 'مسار التسويق التجاري المتكامل (7 مراحل)' : '7-Stage Connected Marketing Lifecycle'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'كل مرحلة متصلة مباشرة ببيانات PostgreSQL الحية لهذه المنشأة.'
                    : 'Each stage tracks live readiness from isolated PostgreSQL records and jumps straight into execution.'}
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? 'نضج التشغيل' : 'Operating Maturity'}
                </div>
                <div className="text-xl font-black tabular-nums text-indigo-600 dark:text-indigo-400">
                  {snapshot.summary.overallLifecycleScore}%
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {snapshot.stages.map((stage) => (
                <div
                  key={stage.key}
                  className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">
                        {isAr ? `المرحلة 0${stage.stageNumber}` : `STAGE 0${stage.stageNumber}`}
                      </span>
                      <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                        {stage.readinessPct}%
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? stage.titleAr : stage.titleEn}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {isAr ? stage.metricLabelAr : stage.metricLabelEn}
                    </p>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all"
                        style={{ width: `${stage.readinessPct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStageJump(stage.targetView)}
                    className="inline-flex items-center justify-between w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    <span>{isAr ? 'فتح المرحلة' : 'Open Workspace'}</span>
                    <ArrowRight className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              ))}

              {/* Quick Cross-Platform Bridge Card */}
              <div className="eemp-light-card rounded-xl border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {isAr ? 'ربط مباشر بالأدوات' : 'DIRECT STUDIO LINKS'}
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    {isAr ? 'الهوية، القوالب، المحاسبة والخرائط' : 'Templates, Billing, Maps & Comms'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {isAr
                      ? 'انتقل فوراً لاستوديوهات التنفيذ الداعمة في المنصة.'
                      : 'Jump straight into supporting commercial modules.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNavigateView('templatesHub')}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    {isAr ? 'قوالب AI' : 'AI Templates'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('proposalsHub')}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    {isAr ? 'العروض والعقود' : 'Proposals'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('commsInfra')}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    {isAr ? 'واتساب وWebhooks' : 'Comms & Hooks'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('analyticsHub')}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    {isAr ? 'تحليلات الزوار' : 'Visitor Intel'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: OMNI-CHANNEL CONTENT CALENDAR & PUBLISHING QUEUE */}
      {snapshot && activeTab === 'calendar' && (
        <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {isAr ? 'تقويم المحتوى متعدد القنوات وجدولة النشر' : 'Omni-Channel Content Calendar & Publishing Queue'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'جدول واعتماد ونشر المحتوى ثنائي اللغة مع تتبع UTM تلقائي لكل قناة.'
                  : 'Schedule, approve, and publish bilingual campaigns with automatic UTM tracking links.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleAiGenerateWeek()}
                disabled={isBusy('ai-calendar-week')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isBusy('ai-calendar-week')
                    ? isAr
                      ? 'جاري التوليد…'
                      : 'Generating…'
                    : isAr
                    ? 'توليد أسبوع محتوى بالذكاء الاصطناعي'
                    : 'AI Generate Weekly Schedule'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setCalFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة منشور' : 'New Post'}</span>
              </button>
            </div>
          </div>

          {/* Channel Filter Row */}
          <div className="flex flex-wrap gap-1.5">
            {['all', 'instagram', 'whatsapp', 'linkedin', 'tiktok', 'email', 'youtube', 'blog_seo'].map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  channelFilter === ch
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {ch === 'all'
                  ? isAr
                    ? 'كل القنوات'
                    : 'All Channels'
                  : isAr
                  ? CHANNEL_LABELS[ch]?.ar || ch
                  : CHANNEL_LABELS[ch]?.en || ch}
              </button>
            ))}
          </div>

          {calFormOpen && (
            <form
              onSubmit={handleCreatePost}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'القناة' : 'Channel'}
                </label>
                <select
                  value={calChannel}
                  onChange={(e) => setCalChannel(e.target.value as ContentChannel)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="instagram">Instagram</option>
                  <option value="whatsapp">WhatsApp Broadcast</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="tiktok">TikTok</option>
                  <option value="email">Email Newsletter</option>
                  <option value="youtube">YouTube</option>
                  <option value="blog_seo">Blog / SEO Article</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'اسم الحملة' : 'Campaign Name'}
                </label>
                <input
                  value={calCampaign}
                  onChange={(e) => setCalCampaign(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'العنوان (إنجليزي)' : 'Title (EN)'}
                </label>
                <input
                  required
                  value={calTitleEn}
                  onChange={(e) => setCalTitleEn(e.target.value)}
                  placeholder="Flagship Launch Post"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'العنوان (عربي)' : 'Title (AR)'}
                </label>
                <input
                  value={calTitleAr}
                  onChange={(e) => setCalTitleAr(e.target.value)}
                  placeholder="منشور إطلاق الحملة الرئيسية"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <textarea
                rows={2}
                value={calCaptionEn}
                onChange={(e) => setCalCaptionEn(e.target.value)}
                placeholder={isAr ? 'نص المنشور بالإنجليزية…' : 'English caption copy…'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                value={calCaptionAr}
                onChange={(e) => setCalCaptionAr(e.target.value)}
                placeholder={isAr ? 'نص المنشور بالعربية…' : 'Arabic caption copy…'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCalFormOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isBusy('create-post')}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isAr ? 'حفظ وجدولة' : 'Save & Schedule'}
                </button>
              </div>
            </form>
          )}

          {/* Calendar Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredCalendar.map((post) => (
              <div
                key={post.id}
                className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-indigo-600 dark:text-indigo-400">
                      <span className="uppercase">{CHANNEL_LABELS[post.channel]?.[isAr ? 'ar' : 'en'] || post.channel}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">{post.campaignName}</span>
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      {post.status.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAr ? post.titleAr || post.titleEn : post.titleEn}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isAr ? post.captionAr || post.captionEn : post.captionEn}
                  </p>
                  {post.utmLink && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                      UTM: {post.utmLink}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {post.postCode} • {post.scheduledAt.slice(0, 10)} • {isAr ? 'الأثر' : 'Score'} {post.engagementScore}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(isAr ? post.captionAr || post.captionEn : post.captionEn);
                        setCopiedId(post.id);
                        window.setTimeout(() => setCopiedId(null), 1500);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                      title={isAr ? 'نسخ النص' : 'Copy Caption'}
                    >
                      {copiedId === post.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    {post.status !== 'approved' && post.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleUpdatePostStatus(post.id, 'approved')}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-semibold hover:bg-indigo-600"
                      >
                        {isAr ? 'اعتماد' : 'Approve'}
                      </button>
                    )}
                    {post.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleUpdatePostStatus(post.id, 'published')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                      >
                        {isAr ? 'نشر الآن' : 'Publish'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeletePost(post.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      title={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: MARKETING AUTOMATION & CUSTOMER JOURNEYS */}
      {snapshot && activeTab === 'workflows' && (
        <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {isAr ? 'أتمتة التسويق ورحلات تحويل العملاء' : 'Marketing Automation & Customer Journey Engine'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'حوّل كل حدث عميل (عميل جديد، مشاهدة عرض، توقيع عقد) إلى تسلسل فوري عبر واتساب والبريد وCRM.'
                  : 'Trigger instant multi-step WhatsApp, Email, CRM, and Webhook sequences tied to live conversion revenue.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={aiWfGoal}
                onChange={(e) => setAiWfGoal(e.target.value)}
                placeholder={isAr ? 'هدف الرحلة الذكية…' : 'AI journey goal…'}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white w-48 sm:w-56"
              />
              <button
                type="button"
                onClick={() => void handleAiBuildWorkflow()}
                disabled={isBusy('ai-wf-build')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAr ? 'بناء رحلة بـ AI' : 'AI Build Journey'}</span>
              </button>
              <button
                type="button"
                onClick={() => setWfFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'رحلة جديدة' : 'Custom Journey'}</span>
              </button>
            </div>
          </div>

          {wfFormOpen && (
            <form
              onSubmit={handleCreateWorkflow}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
            >
              <input
                required
                value={wfNameEn}
                onChange={(e) => setWfNameEn(e.target.value)}
                placeholder={isAr ? 'اسم الرحلة (EN)' : 'Journey Name (EN)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={wfNameAr}
                onChange={(e) => setWfNameAr(e.target.value)}
                placeholder={isAr ? 'اسم الرحلة (AR)' : 'Journey Name (AR)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={wfTrigger}
                onChange={(e) => setWfTrigger(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="new_lead_captured">Trigger: New Lead Captured</option>
                <option value="proposal_viewed">Trigger: Proposal Viewed</option>
                <option value="contract_signed">Trigger: Contract Signed</option>
                <option value="visitor_pricing_intent">Trigger: High-Intent Pricing Visitor</option>
                <option value="inactive_client_30d">Trigger: Inactive Client (30 Days)</option>
              </select>
              <input
                value={wfChannels}
                onChange={(e) => setWfChannels(e.target.value)}
                placeholder="WhatsApp + Email + CRM"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={wfSegment}
                onChange={(e) => setWfSegment(e.target.value)}
                placeholder={isAr ? 'الشريحة المستهدفة' : 'Target Audience Segment'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={wfStepAction}
                onChange={(e) => setWfStepAction(e.target.value)}
                placeholder={isAr ? 'إجراء الخطوة الأولى الفوري…' : 'Instant Step 1 Action…'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWfFormOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                >
                  {isAr ? 'تفعيل الرحلة' : 'Save & Activate'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-4">
            {snapshot.workflows.map((wf) => (
              <div
                key={wf.id}
                className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span
                        className={
                          wf.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400 font-bold uppercase'
                            : 'text-amber-600 dark:text-amber-400 font-bold uppercase'
                        }
                      >
                        {wf.status}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono">{wf.triggerEvent}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-indigo-600 dark:text-indigo-400">{wf.channelMix}</span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {isAr ? wf.nameAr || wf.nameEn : wf.nameEn}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isAr ? 'الشريحة:' : 'Audience:'} {wf.audienceSegment}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-4 text-xs tabular-nums">
                      <div>
                        <div className="text-slate-400">{isAr ? 'التشغيلات' : 'Runs'}</div>
                        <div className="font-bold text-slate-900 dark:text-white">{wf.runsCount}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'التحويلات' : 'Conversions'}</div>
                        <div className="font-bold text-slate-900 dark:text-white">{wf.conversionsCount}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'العائد المنسوب' : 'Attributed'}</div>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          {fmtUsd(wf.revenueAttributedUsd)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRunWorkflowNow(wf.id)}
                        disabled={isBusy(`wf-run-${wf.id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تشغيل الآن' : 'Execute Run'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleWorkflow(wf.id, wf.status === 'active' ? 'paused' : 'active')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {wf.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{wf.status === 'active' ? (isAr ? 'إيقاف' : 'Pause') : isAr ? 'تفعيل' : 'Resume'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Multi-step Sequence Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {wf.steps.map((step) => (
                    <div
                      key={step.order}
                      className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        <span>
                          {step.order}. {step.channel}
                        </span>
                        <span className="text-slate-400 font-medium">{step.delayLabel}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                        {isAr ? step.actionAr || step.actionEn : step.actionEn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 4: COMPETITOR, ICP PERSONA & SEO/GEO INTEL RADAR */}
      {snapshot && activeTab === 'intel' && (
        <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {isAr ? 'رادار المنافسين وشخصيات العملاء وفجوات SEO/GEO' : 'Competitor, ICP Persona & SEO/GEO Opportunity Radar'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'خريطة تموضع تنافسي حية وتوصيات تصدر محركات البحث والذكاء الاصطناعي.'
                  : 'Live competitive battlecards, ideal buyer profiles, and AI-search (GEO) keyword clusters.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleAiMarketScan()}
                disabled={isBusy('ai-intel-scan')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAr ? 'مسح سوقي ذكي بـ AI' : 'AI Deep Market Scan'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIntelFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة ملف' : 'Add Intel'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'competitor', 'persona', 'seo_geo_gap'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setIntelFilter(tp)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  intelFilter === tp
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tp === 'all'
                  ? isAr
                    ? 'الكل'
                    : 'All Intel'
                  : tp === 'competitor'
                  ? isAr
                    ? 'المنافسون'
                    : 'Competitors'
                  : tp === 'persona'
                  ? isAr
                    ? 'شخصيات العملاء ICP'
                    : 'ICP Personas'
                  : isAr
                  ? 'فجوات SEO / GEO'
                  : 'SEO & GEO Gaps'}
              </button>
            ))}
          </div>

          {intelFormOpen && (
            <form
              onSubmit={handleCreateIntel}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
            >
              <select
                value={intelType}
                onChange={(e) => setIntelType(e.target.value as MarketIntelType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="competitor">Competitor Battlecard</option>
                <option value="persona">Buyer Persona (ICP)</option>
                <option value="seo_geo_gap">SEO / AI-Search (GEO) Gap</option>
              </select>
              <input
                type="number"
                min={1}
                max={100}
                value={intelScore}
                onChange={(e) => setIntelScore(e.target.value)}
                placeholder="Opportunity / Strength Score (1-100)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                required
                value={intelNameEn}
                onChange={(e) => setIntelNameEn(e.target.value)}
                placeholder={isAr ? 'الاسم (إنجليزي)' : 'Profile Name (EN)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={intelNameAr}
                onChange={(e) => setIntelNameAr(e.target.value)}
                placeholder={isAr ? 'الاسم (عربي)' : 'Profile Name (AR)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                value={intelSummaryEn}
                onChange={(e) => setIntelSummaryEn(e.target.value)}
                placeholder={isAr ? 'ملخص الميزة التنافسية أو الفجوة…' : 'Strategic summary and positioning gap…'}
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={intelKeywords}
                onChange={(e) => setIntelKeywords(e.target.value)}
                placeholder={isAr ? 'الكلمات المفتاحية مفصولة بفاصلة…' : 'Keywords comma-separated…'}
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIntelFormOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">
                  {isAr ? 'حفظ' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {filteredIntel.map((item) => (
              <div
                key={item.id}
                className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                      {item.intelType.replace('_', ' ')}
                    </span>
                    <span className="tabular-nums text-slate-700 dark:text-slate-300">
                      {item.strengthScore}/100
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAr ? item.nameAr || item.nameEn : item.nameEn}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isAr ? item.summaryAr || item.summaryEn : item.summaryEn}
                  </p>

                  {item.opportunities.length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {item.opportunities.map((op, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{op}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.keywords.length > 0 && (
                    <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold">{isAr ? 'الكلمات:' : 'Keywords:'}</span>{' '}
                      {item.keywords.join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2.5 text-[11px] text-slate-400">
                  <span>{item.intelCode}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/e2e/intel/${item.id}?tenantSlug=${encodeURIComponent(activeTenantSlug)}`, {
                        method: 'DELETE',
                        headers: e2eHeaders,
                      });
                      if (res.ok) await fetchOverview();
                    }}
                    className="text-slate-400 hover:text-rose-500"
                    title={isAr ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: MULTI-TOUCH ATTRIBUTION, ROAS OPTIMIZER & A/B EXPERIMENT LAB */}
      {snapshot && activeTab === 'attribution' && (
        <div className="space-y-6">
          {/* Multi-Touch Channel Attribution Table */}
          <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isAr ? 'نسب الإيرادات متعددة القنوات وتحسين ROAS' : 'Multi-Touch Channel Revenue Attribution & ROAS'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'قارن الإنفاق الإعلاني بالعائد الفعلي وتكلفة العميل والصفقة لكل قناة.'
                    : 'Compare ad spend against closed revenue, ROAS, CAC, and CPL across every acquisition channel.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleAiRoasOptimize()}
                  disabled={isBusy('ai-roas-opt')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{isAr ? 'محسّن الميزانية الذكي (ROAS AI)' : 'AI ROAS Budget Reallocator'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAttrFormOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تسجيل إنفاق / عائد' : 'Log Channel Metrics'}</span>
                </button>
              </div>
            </div>

            {attrFormOpen && (
              <form
                onSubmit={handleSaveAttribution}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-2 sm:grid-cols-6 gap-2.5"
              >
                <select
                  value={attrChannel}
                  onChange={(e) => setAttrChannel(e.target.value)}
                  className="col-span-2 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="meta_ads">Meta Ads</option>
                  <option value="google_search">Google Search</option>
                  <option value="tiktok_ads">TikTok Ads</option>
                  <option value="whatsapp_crm">WhatsApp CRM</option>
                  <option value="email_automation">Email Automation</option>
                  <option value="organic_seo">Organic SEO/GEO</option>
                  <option value="direct_referral">Direct & Referral</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={attrSpend}
                  onChange={(e) => setAttrSpend(e.target.value)}
                  placeholder="Spend $"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={attrRevenue}
                  onChange={(e) => setAttrRevenue(e.target.value)}
                  placeholder="Revenue $"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={attrLeads}
                  onChange={(e) => setAttrLeads(e.target.value)}
                  placeholder="Leads"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 text-white text-xs font-bold px-3 py-2 hover:bg-indigo-700"
                >
                  {isAr ? 'حفظ' : 'Save'}
                </button>
              </form>
            )}

            {/* AI ROAS Reallocation Recommendation Banner */}
            {roasAdvice && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAr ? roasAdvice.headlineAr : roasAdvice.headlineEn}
                  </div>
                  <div className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                    {roasAdvice.projectedRoasLift}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {roasAdvice.reallocationPlan.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-indigo-200/70 dark:border-indigo-900 bg-white dark:bg-slate-900 p-3"
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-900 dark:text-white">
                          {CHANNEL_LABELS[step.channel]?.[isAr ? 'ar' : 'en'] || step.channel}
                        </span>
                        <span
                          className={
                            step.deltaPct > 0
                              ? 'text-emerald-600 dark:text-emerald-400 tabular-nums'
                              : step.deltaPct < 0
                              ? 'text-rose-600 dark:text-rose-400 tabular-nums'
                              : 'text-slate-500 tabular-nums'
                          }
                        >
                          {step.deltaPct > 0 ? `+${step.deltaPct}%` : `${step.deltaPct}%`}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {isAr ? step.reasonAr : step.reasonEn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Attribution Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-semibold">{isAr ? 'القناة' : 'Channel'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{isAr ? 'الإنفاق' : 'Spend'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{isAr ? 'العملاء' : 'Leads'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{isAr ? 'الصفقات' : 'Deals'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{isAr ? 'الإيراد' : 'Revenue'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">ROAS</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">CAC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 tabular-nums">
                  {snapshot.attribution.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                        {CHANNEL_LABELS[row.channel]?.[isAr ? 'ar' : 'en'] || row.channel}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                        {fmtUsd(row.spendUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">{row.leads}</td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">{row.dealsWon}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {fmtUsd(row.revenueUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-indigo-600 dark:text-indigo-400">
                        {row.roas.toFixed(2)}x
                      </td>
                      <td className="py-2.5 pl-3 text-right text-slate-700 dark:text-slate-300">
                        {fmtUsd(row.cacUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* A/B Split Experiments Lab */}
          <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <span>{isAr ? 'مختبر تجارب A/B وتحسين التحويل' : 'A/B Split Experimentation & Conversion Lab'}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'اختبر العناوين والعروض وصفحات الهبوط واعتمد النسخة الفائزة بنقرة واحدة.'
                    : 'Test offers, creatives, and CTAs head-to-head and promote winning variants into live funnels.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'تجربة A/B جديدة' : 'New A/B Test'}</span>
              </button>
            </div>

            {expFormOpen && (
              <form
                onSubmit={handleCreateExperiment}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
              >
                <input
                  required
                  value={expNameEn}
                  onChange={(e) => setExpNameEn(e.target.value)}
                  placeholder={isAr ? 'اسم التجربة…' : 'Experiment Name…'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <select
                  value={expChannel}
                  onChange={(e) => setExpChannel(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="meta_ads">Meta Ads</option>
                  <option value="tiktok_ads">TikTok Ads</option>
                  <option value="google_search">Google Search</option>
                  <option value="landing_page">Landing Page</option>
                </select>
                <input
                  value={expVarA}
                  onChange={(e) => setExpVarA(e.target.value)}
                  placeholder="Variant A"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={expVarB}
                  onChange={(e) => setExpVarB(e.target.value)}
                  placeholder="Variant B"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={expHypothesis}
                  onChange={(e) => setExpHypothesis(e.target.value)}
                  placeholder={isAr ? 'فرضية النمو المتوقعة…' : 'Expected conversion lift hypothesis…'}
                  className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <div className="md:col-span-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setExpFormOpen(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-500"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">
                    {isAr ? 'إطلاق التجربة' : 'Launch Experiment'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {snapshot.experiments.map((exp) => {
                const liftPct =
                  exp.variantAConversionPct > 0
                    ? (((exp.variantBConversionPct - exp.variantAConversionPct) / exp.variantAConversionPct) * 100).toFixed(1)
                    : '0.0';
                return (
                  <div
                    key={exp.id}
                    className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        {CHANNEL_LABELS[exp.channel]?.[isAr ? 'ar' : 'en'] || exp.channel} • {exp.expCode}
                      </span>
                      <span className="font-bold uppercase text-slate-600 dark:text-slate-300">
                        {exp.status.replace('_', ' ')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? exp.nameAr || exp.nameEn : exp.nameEn}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {isAr ? exp.hypothesisAr || exp.hypothesisEn : exp.hypothesisEn}
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                        <div className="text-[11px] text-slate-500">{exp.variantALabel}</div>
                        <div className="mt-0.5 text-lg font-black text-slate-800 dark:text-slate-200">
                          {exp.variantAConversionPct.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-2.5">
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{exp.variantBLabel}</div>
                        <div className="mt-0.5 text-lg font-black text-emerald-600 dark:text-emerald-400">
                          {exp.variantBConversionPct.toFixed(1)}% ({Number(liftPct) >= 0 ? `+${liftPct}%` : `${liftPct}%`})
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs">
                      <div className="text-slate-500 tabular-nums">
                        {isAr ? 'العائد:' : 'Rev:'} {fmtUsd(exp.revenueUsd)} / {fmtUsd(exp.spendUsd)}
                      </div>
                      {exp.status === 'running' ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handlePromoteExperimentWinner(exp.id, 'winner_a')}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {isAr ? 'اعتماد A' : 'Win A'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePromoteExperimentWinner(exp.id, 'winner_b')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                          >
                            {isAr ? 'اعتماد الفائز B' : 'Promote Winner B'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {exp.winnerNotes || (isAr ? 'مكتملة' : 'Completed')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
