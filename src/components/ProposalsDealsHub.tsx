import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileSignature,
  FileText,
  Mail,
  MessageCircle,
  MessageSquare,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { EempBrandSettings } from '../types/enterpriseStudio';
import type { BrandedFeedbackState } from '../types/platformOps';
import type {
  ContractRecord,
  DealsAndLocationsSnapshot,
  PortalScope,
  ProposalDeliverable,
  ProposalRecord,
  ProposalRecordType,
  ProposalStatus,
  QuotationLineItem,
} from '../types/dealsMaps';
import { useActionGuard } from '../hooks/useActionGuard';
import {
  exportProposalToBrandedExcel,
  exportProposalToBrandedPdf,
} from '../utils/proposalContractExport';
import { RfpChatCameraScanner } from './RfpChatCameraScanner';
import { ContractEsignStudio } from './ContractEsignStudio';
import { AgencyCommsInbox, PlatformEscalationPanel, ShareMenu, useCommsThreads } from './CommsKit';

interface ProposalsDealsHubProps {
  snapshot: DealsAndLocationsSnapshot;
  productions: ProductionProfile[];
  brandSettings: EempBrandSettings;
  activeTenantSlug?: string;
  authHeaders?: Record<string, string>;
  focusThread?: { threadId: string; customerId: string; nonce: number } | null;
  uiLang: UiLanguage;
  onRefresh: () => Promise<void>;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const CURRENCIES: Array<'USD' | 'SAR' | 'AED' | 'YER'> = ['USD', 'SAR', 'AED', 'YER'];

export const ProposalsDealsHub: React.FC<ProposalsDealsHubProps> = ({
  snapshot,
  productions,
  brandSettings,
  activeTenantSlug,
  authHeaders,
  focusThread,
  uiLang,
  onRefresh,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [scopeFilter, setScopeFilter] = useState<string>(activeTenantSlug || 'all');
  const [activeTab, setActiveTab] = useState<'builder' | 'chat' | 'contract'>('builder');
  const [selectedProposalId, setSelectedProposalId] = useState<number | null>(
    snapshot.proposals[0]?.id ?? null
  );
  useEffect(() => {
    if (focusThread?.threadId) setActiveTab('chat');
  }, [focusThread?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focusedContractId, setFocusedContractId] = useState<number | null>(null);

  const filteredProposals = useMemo(() => {
    if (scopeFilter === 'all') return snapshot.proposals;
    return snapshot.proposals.filter((p) => p.tenantSlug === scopeFilter);
  }, [snapshot.proposals, scopeFilter]);

  const activeProposal =
    filteredProposals.find((p) => p.id === selectedProposalId) || filteredProposals[0] || null;

  // Editor form state (synced on selection or new draft)
  const [editingId, setEditingId] = useState<number | undefined>(activeProposal?.id);
  // Dedicated agency host (e.g. auslob.marketing-ye.online): issuer is locked to that agency.
  const hostAgencySlug = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const m = window.location.hostname.toLowerCase().match(/^([a-z0-9-]+)\.marketing-ye\.online$/);
    const sub = m?.[1] || '';
    if (!sub || ['eemp', 'www', 'app', 'api'].includes(sub)) return '';
    return productions.some((p) => p.slug === sub) ? sub : '';
  }, [productions]);
  const [tenantSlug, setTenantSlug] = useState<string>(
    hostAgencySlug || activeProposal?.tenantSlug || '_platform'
  );
  const [portalScope, setPortalScope] = useState<PortalScope>(
    hostAgencySlug ? 'tenant' : activeProposal?.portalScope || 'eemp'
  );
  useEffect(() => {
    if (hostAgencySlug && tenantSlug !== hostAgencySlug) {
      setTenantSlug(hostAgencySlug);
      setPortalScope('tenant');
    }
  }, [hostAgencySlug, tenantSlug]);
  const commsTenantSlug = hostAgencySlug || (activeTenantSlug && activeTenantSlug !== '_platform' ? activeTenantSlug : 'eemp');
  const commsHeaders = useMemo<Record<string, string>>(() => authHeaders || {}, [authHeaders]);
  const { unreadTotal: commsUnread } = useCommsThreads(commsTenantSlug, commsHeaders, Boolean(authHeaders));
  const [recordType, setRecordType] = useState<ProposalRecordType>(
    activeProposal?.recordType || 'proposal'
  );
  const [title, setTitle] = useState(activeProposal?.title || '');
  const [clientName, setClientName] = useState(activeProposal?.clientName || '');
  const [clientCompany, setClientCompany] = useState(activeProposal?.clientCompany || '');
  const [clientEmail, setClientEmail] = useState(activeProposal?.clientEmail || '');
  const [clientWhatsapp, setClientWhatsapp] = useState(activeProposal?.clientWhatsapp || '');
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>(
    activeProposal?.currency || 'USD'
  );
  const [executiveSummaryEn, setExecutiveSummaryEn] = useState(
    activeProposal?.executiveSummaryEn || ''
  );
  const [executiveSummaryAr, setExecutiveSummaryAr] = useState(
    activeProposal?.executiveSummaryAr || ''
  );
  const [scopeDeliverables, setScopeDeliverables] = useState<ProposalDeliverable[]>(
    activeProposal?.scopeDeliverables || []
  );
  const [lineItems, setLineItems] = useState<QuotationLineItem[]>(activeProposal?.lineItems || []);
  const [discountPercent, setDiscountPercent] = useState(activeProposal?.discountPercent || 0);
  const [taxPercent, setTaxPercent] = useState(activeProposal?.taxPercent || 0);
  const [validUntil, setValidUntil] = useState(
    activeProposal?.validUntil || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [paymentTerms, setPaymentTerms] = useState(
    activeProposal?.paymentTerms || '50% deposit upon approval, 50% upon delivery'
  );
  const [status, setStatus] = useState<ProposalStatus>(activeProposal?.status || 'draft');

  // AI Draft Assistant brief input
  const [aiBrief, setAiBrief] = useState('');
  const [aiBudgetHint, setAiBudgetHint] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [lastShareLinks, setLastShareLinks] = useState<{
    whatsappLaunchUrl: string | null;
    mailtoUrl: string | null;
  } | null>(null);

  const loadProposalIntoForm = (p: ProposalRecord) => {
    setSelectedProposalId(p.id);
    setEditingId(p.id);
    setTenantSlug(hostAgencySlug || p.tenantSlug);
    setPortalScope(hostAgencySlug ? 'tenant' : p.portalScope);
    setRecordType(p.recordType);
    setTitle(p.title);
    setClientName(p.clientName);
    setClientCompany(p.clientCompany);
    setClientEmail(p.clientEmail);
    setClientWhatsapp(p.clientWhatsapp);
    setCurrency(p.currency);
    setExecutiveSummaryEn(p.executiveSummaryEn);
    setExecutiveSummaryAr(p.executiveSummaryAr);
    setScopeDeliverables(p.scopeDeliverables);
    setLineItems(p.lineItems);
    setDiscountPercent(p.discountPercent);
    setTaxPercent(p.taxPercent);
    setValidUntil(p.validUntil);
    setPaymentTerms(p.paymentTerms);
    setStatus(p.status);
    setLastShareLinks(null);
  };

  const startNewProposal = (newType: ProposalRecordType) => {
    const defaultSlug = hostAgencySlug || (scopeFilter === 'all' ? '_platform' : scopeFilter);
    setEditingId(undefined);
    setTenantSlug(defaultSlug);
    setPortalScope(defaultSlug === '_platform' ? 'eemp' : 'tenant');
    setRecordType(newType);
    setTitle('');
    setClientName('');
    setClientCompany('');
    setClientEmail('');
    setClientWhatsapp('');
    setCurrency('USD');
    setExecutiveSummaryEn('');
    setExecutiveSummaryAr('');
    setScopeDeliverables([
      {
        id: `del_${Date.now()}`,
        titleEn: 'Campaign Strategy, Brand Alignment & Launch Setup',
        titleAr: 'استراتيجية الحملة ومواءمة الهوية وإعداد الإطلاق',
        timeline: 'Week 1–2',
      },
    ]);
    setLineItems([
      {
        id: `li_${Date.now()}`,
        category: 'Marketing Services',
        description: 'Bilingual Growth Campaign & Creative Package',
        unit: 'Package',
        qty: 1,
        unitPrice: 1800,
        discountPercent: 0,
      },
    ]);
    setDiscountPercent(0);
    setTaxPercent(0);
    setValidUntil(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setPaymentTerms('50% deposit upon approval, 50% upon delivery');
    setStatus('draft');
    setActiveTab('builder');
    setLastShareLinks(null);
  };

  const totals = useMemo(() => {
    const subtotal = lineItems.reduce((sum, item) => {
      return sum + (item.qty || 0) * (item.unitPrice || 0) * (1 - (item.discountPercent || 0) / 100);
    }, 0);
    const afterDisc = subtotal * (1 - (discountPercent || 0) / 100);
    const grand = afterDisc * (1 + (taxPercent || 0) / 100);
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      grand: Math.round(grand * 100) / 100,
    };
  }, [lineItems, discountPercent, taxPercent]);

  const activeAgencyBrandName = useMemo(() => {
    if (tenantSlug === '_platform') {
      return isAr ? brandSettings.brandNameAr : brandSettings.brandNameEn;
    }
    const prod = productions.find((p) => p.slug === tenantSlug);
    return prod ? (isAr ? prod.nameAr : prod.nameEn) : tenantSlug;
  }, [tenantSlug, productions, brandSettings, isAr]);

  const proposalMessages = useMemo(
    () => (activeProposal ? snapshot.messages.filter((m) => m.proposalId === activeProposal.id) : []),
    [snapshot.messages, activeProposal]
  );

  const proposalContracts = useMemo(
    () => (activeProposal ? snapshot.contracts.filter((c) => c.proposalId === activeProposal.id) : []),
    [snapshot.contracts, activeProposal]
  );

  const handleAiDraftProposal = async () => {
    if (!clientCompany.trim() || !aiBrief.trim()) {
      onNotify(
        'error',
        isAr
          ? 'أدخل اسم شركة العميل ووصف الطلب أو العرض لإنشاء مسودة ذكية.'
          : 'Enter Client Company and Brief / RFP requirements to run AI drafting.'
      );
      return;
    }
    await runGuarded('ai_draft_proposal', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'AI Drafting Proposal & Commercial Quotation',
        titleAr: 'الذكاء الاصطناعي يبني العرض التسويقي وجدول الأسعار',
        detailEn: 'Structuring bilingual executive summary, deliverables, and itemized pricing...',
        detailAr: 'إعداد الملخص التنفيذي والمخرجات والبنود المالية باللغتين العربية والإنجليزية...',
        progress: 65,
      });
      try {
        const res = await fetch('/api/deals/proposals/ai-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordType,
            clientCompany: clientCompany.trim(),
            brief: aiBrief.trim(),
            budgetHint: aiBudgetHint.trim(),
            currency,
            agencyName: activeAgencyBrandName,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI drafting failed.');
        const d = data.draft || {};
        if (d.title) setTitle(d.title);
        if (d.executiveSummaryEn) setExecutiveSummaryEn(d.executiveSummaryEn);
        if (d.executiveSummaryAr) setExecutiveSummaryAr(d.executiveSummaryAr);
        if (d.paymentTerms) setPaymentTerms(d.paymentTerms);
        if (Array.isArray(d.scopeDeliverables)) {
          setScopeDeliverables(
            d.scopeDeliverables.map((x: Record<string, string>, idx: number) => ({
              id: `ai_del_${Date.now()}_${idx}`,
              titleEn: x.titleEn || '',
              titleAr: x.titleAr || '',
              timeline: x.timeline || 'Week 1–2',
            }))
          );
        }
        if (Array.isArray(d.lineItems)) {
          setLineItems(
            d.lineItems.map((x: Record<string, unknown>, idx: number) => ({
              id: `ai_li_${Date.now()}_${idx}`,
              category: String(x.category || 'Marketing'),
              description: String(x.description || ''),
              unit: String(x.unit || 'Package'),
              qty: Number(x.qty) || 1,
              unitPrice: Number(x.unitPrice) || 500,
              discountPercent: Number(x.discountPercent) || 0,
            }))
          );
        }
        onFeedback(null);
        onNotify('success', isAr ? 'تم توليد مسودة العرض وعرض السعر بنجاح!' : 'AI proposal & quotation drafted.');
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'AI drafting failed.');
      }
    });
  };

  const handleSaveProposal = async () => {
    if (!title.trim() || !clientName.trim() || !clientCompany.trim()) {
      onNotify(
        'error',
        isAr ? 'العنوان واسم العميل والشركة حقول إلزامية.' : 'Title, Client Name, and Company are required.'
      );
      return;
    }
    await runGuarded('save_proposal_pg', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Saving Proposal & Quotation to PostgreSQL',
        titleAr: 'حفظ العرض وعرض السعر في قاعدة البيانات',
        detailEn: 'Updating commercial totals and syncing the dedicated RFP Chat room...',
        detailAr: 'تحديث الإجماليات المالية ومزامنة غرفة محادثة طلب العرض...',
        progress: 75,
      });
      try {
        const res = await fetch('/api/deals/proposals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingId,
            tenantSlug,
            portalScope,
            recordType,
            title: title.trim(),
            clientName: clientName.trim(),
            clientCompany: clientCompany.trim(),
            clientEmail: clientEmail.trim(),
            clientWhatsapp: clientWhatsapp.trim(),
            currency,
            executiveSummaryEn,
            executiveSummaryAr,
            scopeDeliverables,
            lineItems,
            discountPercent,
            taxPercent,
            validUntil,
            paymentTerms,
            status,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save proposal.');
        await onRefresh();
        loadProposalIntoForm(data.proposal);
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم حفظ ${data.proposal.proposalCode} في PostgreSQL بنجاح.`
            : `Saved ${data.proposal.proposalCode} to PostgreSQL.`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Failed to save.');
      }
    });
  };

  const handleExportPdf = async () => {
    if (!activeProposal) return;
    await runGuarded(`export_prop_pdf_${activeProposal.id}`, async () => {
      const file = await exportProposalToBrandedPdf(
        activeProposal,
        activeAgencyBrandName,
        brandSettings.primaryColorHex,
        activeProposal.tenantSlug === '_platform'
          ? 'https://marketing-ye.online'
          : `https://${activeProposal.tenantSlug}.marketing-ye.online`
      );
      onNotify('success', isAr ? `تم تصدير ملف PDF: ${file}` : `Branded PDF exported: ${file}`);
    });
  };

  const handleExportExcel = async () => {
    if (!activeProposal) return;
    await runGuarded(`export_prop_xlsx_${activeProposal.id}`, async () => {
      const file = await exportProposalToBrandedExcel(activeProposal, activeAgencyBrandName);
      onNotify('success', isAr ? `تم تصدير ملف Excel: ${file}` : `Branded Excel exported: ${file}`);
    });
  };

  const handleShareProposal = async (channel: 'email' | 'whatsapp' | 'both') => {
    if (!activeProposal) return;
    await runGuarded(`share_prop_${activeProposal.id}_${channel}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Sharing Proposal via ${channel.toUpperCase()}`,
        titleAr: 'مشاركة العرض مع العميل عبر قنوات التواصل',
        detailEn: 'Logging outbound dispatch and recording delivery inside the RFP Chat...',
        detailAr: 'توثيق الإرسال في نظام القنوات وإضافة إشعار في غرفة محادثة العرض...',
        progress: 78,
      });
      try {
        const res = await fetch(`/api/deals/proposals/${activeProposal.id}/share`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel, note: shareNote }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to share proposal.');
        setLastShareLinks({
          whatsappLaunchUrl: data.whatsappLaunchUrl || null,
          mailtoUrl: data.mailtoUrl || null,
        });
        void fetch('/api/comms/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Tenant-Slug': commsTenantSlug, ...commsHeaders },
          body: JSON.stringify({
            tenantSlug: commsTenantSlug,
            event: 'offer.sent',
            refId: activeProposal.proposalCode,
            clientEmail: activeProposal.clientEmail,
            summary: `${activeProposal.title} · ${activeProposal.currency} ${activeProposal.totalAmount.toLocaleString()}`,
            nonce: String(Date.now()),
          }),
        }).catch(() => undefined);
        await onRefresh();
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم إرسال العرض عبر: ${(data.dispatches || []).join(' و ')}`
            : `Proposal dispatched via ${(data.dispatches || []).join(' & ')}.`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Share failed.');
      }
    });
  };

  return (
    <div className="space-y-5">
      {/* Executive Header & Portal Scope Switcher */}
      <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 uppercase tracking-wider">
            {isAr
              ? 'بوابة العروض والمناقصات والمحادثة والعقود — EEMP والوكالات وبوابات العملاء'
              : 'EEMP & Multi-Agency Deal Room · Proposals, Quotations, RFP Chat & AI Contracts'}
          </p>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {isAr
              ? 'محرك العروض التسويقية والرد على العروض وعروض الأسعار والعقود الإلكترونية'
              : 'Marketing Proposals, Offer Responses, Quotations & E-Sign Contracts'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            <option value="all">{isAr ? 'كل البوابات (EEMP + الوكالات)' : 'All Portals (EEMP + Agencies)'}</option>
            <option value="_platform">{isAr ? 'بوابة عملاء EEMP الرئيسية' : 'EEMP Core Client Portal'}</option>
            {productions.map((p) => (
              <option key={p.slug} value={p.slug}>
                {isAr ? `بوابة الوكالة: ${p.nameAr}` : `Agency Portal: ${p.nameEn}`}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => startNewProposal('proposal')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'عرض تسويقي جديد' : 'New Proposal'}</span>
          </button>

          <button
            type="button"
            onClick={() => startNewProposal('offer_response')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span>{isAr ? 'رد على عرض (RFP)' : 'Response to Offer'}</span>
          </button>

          <button
            type="button"
            onClick={() => startNewProposal('quotation')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span>{isAr ? 'عرض سعر مباشر' : 'Quotation'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout: Deals List + Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Deals Directory */}
        <div className="xl:col-span-3 space-y-2.5">
          {filteredProposals.map((p) => {
            const isSelected = editingId === p.id;
            const msgCount = snapshot.messages.filter((m) => m.proposalId === p.id).length;
            const contractCount = snapshot.contracts.filter((c) => c.proposalId === p.id).length;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => loadProposalIntoForm(p)}
                className={`w-full text-start p-4 rounded-xl border transition-all eemp-light-card eemp-glass-surface ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/35'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                  <span className="font-bold text-teal-700 dark:text-teal-300">{p.proposalCode}</span>
                  <span className="uppercase text-slate-500">{p.status}</span>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-50 mt-1 line-clamp-2">
                  {p.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 truncate">
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{p.clientCompany}</span>
                </p>
                <div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {p.currency} {p.totalAmount.toLocaleString()}
                  </span>
                  <span className="text-slate-500">
                    {msgCount} {isAr ? 'رسائل' : 'chat'} · {contractCount} {isAr ? 'عقد' : 'MSA'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Deal Workbench */}
        <div className="xl:col-span-9 space-y-4">
          {/* Sub-module Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    id: 'builder',
                    icon: FileText,
                    labelEn: 'Proposal & Quotation Engine',
                    labelAr: 'محرك العرض وعرض السعر',
                  },
                  {
                    id: 'chat',
                    icon: MessageSquare,
                    labelEn: `RFP Chat & Scanner (${proposalMessages.length + commsUnread})`,
                    labelAr: `محادثة الطلب والمسح (${proposalMessages.length + commsUnread})`,
                  },
                  {
                    id: 'contract',
                    icon: FileSignature,
                    labelEn: `AI Contract & E-Sign (${proposalContracts.length})`,
                    labelAr: `العقد الذكي والتوقيع (${proposalContracts.length})`,
                  },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{isAr ? t.labelAr : t.labelEn}</span>
                  </button>
                );
              })}
            </div>

            {activeProposal && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-500" />
                  <span>{isAr ? 'تصدير PDF بعلامتنا' : 'Branded PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isAr ? 'تصدير Excel' : 'Branded Excel'}</span>
                </button>
              </div>
            )}
          </div>

          {/* TAB 1: PROPOSAL, RESPONSE TO OFFER & QUOTATION ENGINE */}
          {activeTab === 'builder' && (
            <div className="space-y-4">
              {/* AI Smart Draft Bar */}
              <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-teal-500/30 bg-teal-50/40 dark:bg-teal-950/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-teal-800 dark:text-teal-200 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isAr
                        ? 'مساعد الذكاء الاصطناعي لصياغة العرض والرد على المناقصة وعرض السعر'
                        : 'AI Proposal, Offer-Response & Quotation Architect'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleAiDraftProposal()}
                    disabled={isBusy('ai_draft_proposal')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? 'توليد المسودة والأسعار (AI)' : 'AI Draft Scope & Pricing'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={aiBrief}
                    onChange={(e) => setAiBrief(e.target.value)}
                    placeholder={
                      isAr
                        ? 'صف متطلبات العميل أو تفاصيل طلب العرض (RFP)...'
                        : 'Describe client RFP requirements, campaign goals, or offer to respond to...'
                    }
                    className="md:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={aiBudgetHint}
                    onChange={(e) => setAiBudgetHint(e.target.value)}
                    placeholder={isAr ? 'الميزانية التقديرية (اختياري)' : 'Target budget hint (optional)'}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Core Proposal & Client Fields */}
              <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'نوع المستند' : 'Document Type'}
                    </label>
                    <select
                      value={recordType}
                      onChange={(e) => setRecordType(e.target.value as ProposalRecordType)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="proposal">{isAr ? 'عرض تسويقي (Proposal)' : 'Marketing Proposal'}</option>
                      <option value="offer_response">{isAr ? 'رد على عرض / مناقصة (RFP)' : 'Response to Offer (RFP)'}</option>
                      <option value="quotation">{isAr ? 'عرض سعر تجاري (Quotation)' : 'Commercial Quotation'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'الوكالة / البوابة' : 'Issuer Agency / Portal'}
                    </label>
                    <select
                      value={tenantSlug}
                      onChange={(e) => {
                        setTenantSlug(e.target.value);
                        setPortalScope(e.target.value === '_platform' ? 'eemp' : 'tenant');
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      {!hostAgencySlug && (
                        <option value="_platform">{isAr ? 'EEMP الرئيسي' : 'EEMP Core Portal'}</option>
                      )}
                      {productions.filter((p) => !hostAgencySlug || p.slug === hostAgencySlug).map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {isAr ? p.nameAr : p.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'الحالة' : 'Deal Status'}
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ProposalStatus)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="draft">Draft</option>
                      <option value="sent">Sent</option>
                      <option value="negotiating">Negotiating</option>
                      <option value="accepted">Accepted</option>
                      <option value="contracted">Contracted</option>
                      <option value="declined">Declined</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'العملة' : 'Currency'}
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'عنوان العرض / عرض السعر' : 'Proposal / Quotation Title'}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Full-Funnel Digital Growth, Brand Identity & Video Ads Proposal"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={clientCompany}
                    onChange={(e) => setClientCompany(e.target.value)}
                    placeholder={isAr ? 'اسم شركة العميل' : 'Client Company *'}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder={isAr ? 'اسم ممثل العميل' : 'Client Contact Name *'}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder={isAr ? 'بريد العميل للمشاركة' : 'Client Email'}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="tel"
                    value={clientWhatsapp}
                    onChange={(e) => setClientWhatsapp(e.target.value)}
                    placeholder={isAr ? 'رقم واتساب العميل' : 'Client WhatsApp (+967...)'}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Executive Summary (English)
                    </label>
                    <textarea
                      rows={2}
                      value={executiveSummaryEn}
                      onChange={(e) => setExecutiveSummaryEn(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      الملخص التنفيذي (العربية)
                    </label>
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={executiveSummaryAr}
                      onChange={(e) => setExecutiveSummaryAr(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>

                {/* Quotation Line Items Engine */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-50">
                      {isAr ? 'جدول بنود عرض السعر (Quotation Engine)' : 'Commercial Quotation Line Items'}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setLineItems((prev) => [
                          ...prev,
                          {
                            id: `li_${Date.now()}`,
                            category: 'Service',
                            description: '',
                            unit: 'Package',
                            qty: 1,
                            unitPrice: 500,
                            discountPercent: 0,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إضافة بند' : 'Add Line Item'}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {lineItems.map((li, idx) => (
                      <div
                        key={li.id}
                        className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800"
                      >
                        <input
                          type="text"
                          value={li.category}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x))
                            )
                          }
                          placeholder="Category"
                          className="col-span-12 sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          value={li.description}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, description: e.target.value } : x
                              )
                            )
                          }
                          placeholder={isAr ? 'وصف البند التسويقي' : 'Line item description'}
                          className="col-span-12 sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={1}
                          value={li.qty}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x
                              )
                            )
                          }
                          className="col-span-4 sm:col-span-1 px-2 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          value={li.unitPrice}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, unitPrice: Math.max(0, Number(e.target.value)) }
                                  : x
                              )
                            )
                          }
                          className="col-span-4 sm:col-span-2 px-2.5 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={li.discountPercent}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, discountPercent: Math.max(0, Number(e.target.value)) }
                                  : x
                              )
                            )
                          }
                          title="Discount %"
                          className="col-span-3 sm:col-span-1 px-2 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <div className="col-span-10 sm:col-span-1 text-end text-xs font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                          {Math.round(
                            li.qty * li.unitPrice * (1 - (li.discountPercent || 0) / 100)
                          ).toLocaleString()}
                        </div>
                        <button
                          type="button"
                          onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-2 sm:col-span-1 flex justify-end text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Commercial Totals & Payment Terms */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2">
                    <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'صالح حتى تاريخ' : 'Valid Until'}
                        </label>
                        <input
                          type="date"
                          value={validUntil}
                          onChange={(e) => setValidUntil(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'الخصم العام % / الضريبة %' : 'Global Discount % / VAT %'}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={discountPercent}
                            onChange={(e) => setDiscountPercent(Number(e.target.value) || 0)}
                            placeholder="Disc %"
                            className="w-1/2 px-2.5 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                          />
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={taxPercent}
                            onChange={(e) => setTaxPercent(Number(e.target.value) || 0)}
                            placeholder="VAT %"
                            className="w-1/2 px-2.5 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'شروط الدفع' : 'Payment Terms'}
                        </label>
                        <input
                          type="text"
                          value={paymentTerms}
                          onChange={(e) => setPaymentTerms(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-5 p-4 rounded-xl bg-slate-900 dark:bg-slate-950 text-white flex flex-col justify-between space-y-2">
                      <div className="flex justify-between text-xs text-slate-300">
                        <span>{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                        <span className="font-mono-tabular">
                          {currency} {totals.subtotal.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between text-base font-bold border-t border-slate-800 pt-2">
                        <span>{isAr ? 'الإجمالي النهائي' : 'Grand Total'}</span>
                        <span className="font-mono-tabular text-teal-300">
                          {currency} {totals.grand.toLocaleString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSaveProposal()}
                        disabled={isBusy('save_proposal_pg')}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg transition-colors disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {editingId
                            ? isAr
                              ? 'حفظ تحديثات العرض في PostgreSQL'
                              : 'Save Updates to PostgreSQL'
                            : isAr
                            ? 'إنشاء العرض وفتح غرفة المحادثة'
                            : 'Create Proposal & Open RFP Room'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Client Share Bar (Email & WhatsApp) */}
              {activeProposal && (
                <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-50">
                        {isAr
                          ? 'مشاركة العرض وعرض السعر مباشرة مع العميل (البريد + واتساب)'
                          : 'Share Proposal & Quotation Directly with Client (Email & WhatsApp)'}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isAr
                          ? 'يُسجَّل الإرسال تلقائياً في نظام القنوات وفي غرفة محادثة طلب العرض.'
                          : 'Logs outbound delivery in your Multi-Channel Comms engine & RFP Chat timeline.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ShareMenu
                        lang={isAr ? 'ar' : 'en'}
                        tenantSlug={commsTenantSlug}
                        headers={commsHeaders}
                        refType="offer"
                        refId={activeProposal.proposalCode}
                        summary={`${activeProposal.title} · ${activeProposal.currency} ${activeProposal.totalAmount.toLocaleString()}`}
                        extra={{
                          clientEmail: activeProposal.clientEmail || '',
                          clientName: activeProposal.clientName || '',
                          clientPhone: activeProposal.clientWhatsapp || '',
                        }}
                        onNotify={(t, m) => onNotify(t, m)}
                      />
                      <button
                        type="button"
                        onClick={() => void handleShareProposal('email')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Mail className="w-3.5 h-3.5 text-sky-600" />
                        <span>{isAr ? 'إرسال بالبريد' : 'Share via Email'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareProposal('whatsapp')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isAr ? 'مشاركة عبر واتساب' : 'Share via WhatsApp'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareProposal('both')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isAr ? 'إرسال عبر الاثنين معاً' : 'Send Both'}</span>
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={shareNote}
                    onChange={(e) => setShareNote(e.target.value)}
                    placeholder={
                      isAr
                        ? 'رسالة مرافقة اختيارية للعميل عند المشاركة...'
                        : 'Optional personal cover note to include with Email & WhatsApp dispatch...'
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />

                  {lastShareLinks && (lastShareLinks.whatsappLaunchUrl || lastShareLinks.mailtoUrl) && (
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      {lastShareLinks.whatsappLaunchUrl && (
                        <a
                          href={lastShareLinks.whatsappLaunchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isAr ? 'فتح رسالة واتساب الجاهزة الآن' : 'Launch Ready WhatsApp Message'}</span>
                        </a>
                      )}
                      {lastShareLinks.mailtoUrl && (
                        <a
                          href={lastShareLinks.mailtoUrl}
                          className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isAr ? 'فتح تطبيق البريد الإلكتروني' : 'Open Mail Client'}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: IN-APP RFP CHAT + PDF / PICTURES / CAMERA / SCANNER */}
          {activeTab === 'chat' && (
            <AgencyCommsInbox
              lang={isAr ? 'ar' : 'en'}
              tenantSlug={commsTenantSlug}
              headers={commsHeaders}
              onNotify={(t, m) => onNotify(t, m)}
              focusThreadId={focusThread?.threadId}
              focusCustomerId={focusThread?.customerId}
            />
          )}
          {activeTab === 'chat' && authHeaders && commsTenantSlug !== 'eemp' && (
            <PlatformEscalationPanel
              lang={isAr ? 'ar' : 'en'}
              viewer="tenant"
              tenantSlug={commsTenantSlug}
              headers={commsHeaders}
              onNotify={(t, m) => onNotify(t, m)}
            />
          )}
          {activeTab === 'chat' && activeProposal && (
            <RfpChatCameraScanner
              proposal={activeProposal}
              messages={proposalMessages}
              uiLang={uiLang}
              onMessagePosted={() => void onRefresh()}
              onOpenContractTab={(contractId) => {
                if (contractId) setFocusedContractId(contractId);
                setActiveTab('contract');
              }}
              onNotify={onNotify}
            />
          )}

          {/* TAB 3: AI CUSTOM CONTRACT GENERATOR & DUAL-PARTY E-SIGN */}
          {activeTab === 'contract' && activeProposal && (
            <ContractEsignStudio
              proposal={activeProposal}
              contracts={proposalContracts}
              activeContractId={focusedContractId}
              agencyBrandName={activeAgencyBrandName}
              brandPrimaryHex={brandSettings.primaryColorHex}
              uiLang={uiLang}
              onContractChanged={(contract: ContractRecord, refreshNeeded?: boolean) => {
                setFocusedContractId(contract.id);
                if (refreshNeeded) void onRefresh();
              }}
              onFeedback={onFeedback}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>
    </div>
  );
};
