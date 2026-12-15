import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Ban,
  Building2,
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Hash,
  Mail,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { BrandedFeedbackState } from '../types/platformOps';
import type {
  DirectAgencySnapshot,
  DirectChatAttachment,
  DirectChatMessageRecord,
  DirectCustomerRecord,
  DirectPriceRequestRecord,
  DirectProposalLineItem,
  DirectRequestStatus,
} from '../types/directAgencyIdEngine';
import { useActionGuard } from '../hooks/useActionGuard';
import {
  exportDirectProposalExcel,
  exportDirectProposalPdf,
} from '../utils/directProposalExport';

interface DirectMarketingAgencyHubProps {
  uiLang: UiLanguage;
  activeTenantSlug?: string;
  authHeaders?: Record<string, string>;
  onOpenIdControlPanel: () => void;
  onNotifyFeedback: (fb: BrandedFeedbackState) => void;
}

type DirectHubTab = 'intake' | 'portal' | 'agency_desk' | 'chat';

const SERVICE_OPTIONS = [
  { id: 'Brand Identity', ar: 'الهوية التجارية والبصرية' },
  { id: 'Social Media & Content', ar: 'إدارة السوشيال ميديا والمحتوى' },
  { id: 'Paid Ads (Meta/Google/TikTok)', ar: 'الحملات الإعلانية المدفوعة' },
  { id: 'Video & Reels Production', ar: 'إنتاج الفيديو والريلز' },
  { id: 'Website & Landing Funnel', ar: 'المواقع وصفحات الهبوط' },
  { id: 'WhatsApp & CRM Automation', ar: 'أتمتة واتساب وإدارة العملاء' },
  { id: 'Graphic & Packaging Design', ar: 'تصميم الجرافيك والعبوات' },
  { id: 'Full 360 Marketing Retainer', ar: 'باقة التسويق المتكاملة 360' },
];

function fmtCurr(amount: number, currency = 'USD'): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })}`;
}

export const DirectMarketingAgencyHub: React.FC<DirectMarketingAgencyHubProps> = ({
  uiLang,
  activeTenantSlug,
  authHeaders,
  onOpenIdControlPanel,
  onNotifyFeedback,
}) => {
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();

  const [activeTab, setActiveTab] = useState<DirectHubTab>('intake');
  const [snapshot, setSnapshot] = useState<DirectAgencySnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Tab 1: Direct Price Offer Request Form (No SaaS / No Tenant Needed)
  const [customerMode, setCustomerMode] = useState<'new' | 'returning'>('new');
  const [existingCustomerId, setExistingCustomerId] = useState<string>('');
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [industry, setIndustry] = useState('');
  const [countryCity, setCountryCity] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [selectedServices, setSelectedServices] = useState<string[]>([
    'Brand Identity',
    'Paid Ads (Meta/Google/TikTok)',
  ]);
  const [requirementsBrief, setRequirementsBrief] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [budgetRange, setBudgetRange] = useState('$2,500 - $5,000');
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>('USD');
  const [deadlineDate, setDeadlineDate] = useState('2027-01-30');
  const [lastSubmittedReceipt, setLastSubmittedReceipt] = useState<{
    customer: DirectCustomerRecord;
    request: DirectPriceRequestRecord;
    isReturningCustomer: boolean;
  } | null>(null);

  // Tab 2: Direct Customer Lookup Portal
  const [lookupQuery, setLookupQuery] = useState('');
  const [portalCustomer, setPortalCustomer] = useState<DirectCustomerRecord | null>(null);
  const [portalRequests, setPortalRequests] = useState<DirectPriceRequestRecord[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Tab 3: EEMP Agency Proposal Desk
  const [selectedDeskRequestId, setSelectedDeskRequestId] = useState<string>('');
  const [propTitleEn, setPropTitleEn] = useState('');
  const [propTitleAr, setPropTitleAr] = useState('');
  const [propSummaryEn, setPropSummaryEn] = useState('');
  const [propSummaryAr, setPropSummaryAr] = useState('');
  const [propDiscount, setPropDiscount] = useState('0');
  const [propTax, setPropTax] = useState('0');
  const [propValidUntil, setPropValidUntil] = useState('2027-01-31');
  const [propCurrency, setPropCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>('USD');
  const [propDeliverablesText, setPropDeliverablesText] = useState('');
  const [propLineItems, setPropLineItems] = useState<DirectProposalLineItem[]>([
    {
      id: 'li-1',
      titleEn: 'Strategy & Bilingual Campaign Setup',
      titleAr: 'الاستراتيجية وإعداد الحملة ثنائية اللغة',
      quantity: 1,
      unitPrice: 1200,
      total: 1200,
    },
  ]);

  // Tab 4: Dual-Scope In-App Chat (Per Customer ID AND Per Price Offer Request)
  const [chatCustomerId, setChatCustomerId] = useState<string>('');
  const [chatScope, setChatScope] = useState<'customer_general' | 'request_specific'>('request_specific');
  const [chatRequestId, setChatRequestId] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<DirectChatMessageRecord[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSenderRole, setChatSenderRole] = useState<'eemp_agency' | 'customer'>('eemp_agency');
  const [chatAttachments, setChatAttachments] = useState<DirectChatAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (
    phase: BrandedFeedbackState['phase'],
    titleEn: string,
    titleAr: string,
    detailEn?: string,
    detailAr?: string
  ) => {
    onNotifyFeedback({ visible: true, phase, titleEn, titleAr, detailEn, detailAr });
    if (phase === 'success' || phase === 'error') {
      window.setTimeout(() => {
        onNotifyFeedback({ visible: false, phase: 'success', titleEn: '', titleAr: '' });
      }, 2400);
    }
  };

  const scopedTenantSlug = activeTenantSlug || '_platform';

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/direct/overview?tenantSlug=${encodeURIComponent(scopedTenantSlug)}`,
        { headers: { ...(authHeaders || {}), 'X-Tenant-Slug': scopedTenantSlug } }
      );
      const data = (await res.json()) as DirectAgencySnapshot;
      if (res.ok) {
        setSnapshot(data);
        if (!selectedDeskRequestId && data.requests.length > 0) {
          setSelectedDeskRequestId(data.requests[0].requestId);
        }
        if (!chatCustomerId && data.customers.length > 0) {
          const firstCust = data.customers[0].customerId;
          setChatCustomerId(firstCust);
          const firstReq = data.requests.find((r) => r.customerId === firstCust);
          if (firstReq) {
            setChatRequestId(firstReq.requestId);
            setChatScope('request_specific');
          } else {
            setChatScope('customer_general');
          }
        }
        if (!portalCustomer && data.customers.length > 0) {
          const firstCust = data.customers[0];
          setPortalCustomer(firstCust);
          setPortalRequests(data.requests.filter((r) => r.customerId === firstCust.customerId));
        } else if (portalCustomer) {
          const updatedCust = data.customers.find((c) => c.customerId === portalCustomer.customerId);
          if (updatedCust) {
            setPortalCustomer(updatedCust);
            setPortalRequests(data.requests.filter((r) => r.customerId === updatedCust.customerId));
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [scopedTenantSlug, selectedDeskRequestId, chatCustomerId, portalCustomer, authHeaders]);

  useEffect(() => {
    void fetchOverview();
  }, [scopedTenantSlug, authHeaders]);

  const selectedDeskRequest = useMemo(() => {
    return snapshot?.requests.find((r) => r.requestId === selectedDeskRequestId) || null;
  }, [snapshot, selectedDeskRequestId]);

  useEffect(() => {
    if (!selectedDeskRequest) return;
    setPropTitleEn(selectedDeskRequest.proposalTitleEn || `EEMP Proposal: ${selectedDeskRequest.projectTitle}`);
    setPropTitleAr(selectedDeskRequest.proposalTitleAr || `عرض EEMP: ${selectedDeskRequest.projectTitle}`);
    setPropSummaryEn(selectedDeskRequest.proposalSummaryEn || '');
    setPropSummaryAr(selectedDeskRequest.proposalSummaryAr || '');
    setPropDiscount(String(selectedDeskRequest.proposalDiscount || 0));
    setPropTax(String(selectedDeskRequest.proposalTax || 0));
    setPropValidUntil(selectedDeskRequest.proposalValidUntil || '2027-01-31');
    setPropCurrency(selectedDeskRequest.currency || 'USD');
    setPropDeliverablesText((selectedDeskRequest.proposalDeliverables || []).join('\n'));
    setPropLineItems(
      selectedDeskRequest.proposalLineItems.length > 0
        ? selectedDeskRequest.proposalLineItems
        : [
            {
              id: 'li-1',
              titleEn: 'Marketing Strategy & Campaign Architecture',
              titleAr: 'استراتيجية التسويق وهيكلة الحملة',
              quantity: 1,
              unitPrice: 1200,
              total: 1200,
            },
            {
              id: 'li-2',
              titleEn: 'Creative Production & Paid Media Management',
              titleAr: 'الإنتاج الإبداعي وإدارة الإعلانات المدفوعة',
              quantity: 1,
              unitPrice: 1800,
              total: 1800,
            },
          ]
    );
  }, [selectedDeskRequest?.requestId]);

  const fetchChatMessages = useCallback(async () => {
    if (!chatCustomerId) return;
    if (chatScope === 'request_specific' && !chatRequestId) return;
    const qs = new URLSearchParams({
      customerId: chatCustomerId,
      chatScope,
      ...(chatScope === 'request_specific' ? { requestId: chatRequestId } : {}),
    });
    const res = await fetch(`/api/direct/chat?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setChatMessages(data.messages || []);
    }
  }, [chatCustomerId, chatScope, chatRequestId]);

  useEffect(() => {
    void fetchChatMessages();
  }, [fetchChatMessages]);

  const toggleService = (svc: string) => {
    setSelectedServices((prev) =>
      prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]
    );
  };

  // Submit Direct Price Offer Request
  const handleSubmitDirectRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGuarded('submit-direct-rfq', async () => {
      notify(
        'saving',
        'Submitting Direct Price Offer Request…',
        'جاري تسجيل طلب عرض السعر المباشر…',
        'Minting Customer ID, Request ID, Operation ID & opening dedicated In-App Chat',
        'جاري إصدار رقم العميل ورقم الطلب ورقم العملية وفتح المحادثة المخصصة'
      );
      try {
        const res = await fetch('/api/direct/requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            existingCustomerId: customerMode === 'returning' ? existingCustomerId : undefined,
            companyName,
            contactName,
            email,
            phone,
            whatsapp,
            industry,
            countryCity,
            projectTitle,
            serviceCategories: selectedServices,
            requirementsBrief,
            targetAudience,
            budgetRange,
            currency,
            deadlineDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Submission failed');
        setLastSubmittedReceipt(data);
        setProjectTitle('');
        setRequirementsBrief('');
        setSelectedDeskRequestId(data.request.requestId);
        setChatCustomerId(data.customer.customerId);
        setChatRequestId(data.request.requestId);
        setChatScope('request_specific');
        await fetchOverview();
        notify(
          'success',
          `Request ${data.request.requestId} Registered`,
          `تم تسجيل الطلب ${data.request.requestId}`,
          `Customer ID: ${data.customer.customerId} | Access Code: ${data.customer.accessCode}`,
          `رقم العميل: ${data.customer.customerId} | رمز المتابعة: ${data.customer.accessCode}`
        );
      } catch (err) {
        notify('error', 'Request Failed', 'تعذر إرسال الطلب', err instanceof Error ? err.message : '');
      }
    });
  };

  // Direct Customer Lookup (No SaaS Login Required)
  const handleLookupCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setLookupError(null);
    const res = await fetch(`/api/direct/lookup?query=${encodeURIComponent(lookupQuery.trim())}`);
    const data = await res.json();
    if (!res.ok) {
      setLookupError(data.error || 'Not found');
      return;
    }
    setPortalCustomer(data.customer);
    setPortalRequests(data.requests || []);
  };

  // AI Draft Proposal for Direct Request
  const handleAiDraftProposal = async () => {
    if (!selectedDeskRequest) return;
    await runGuarded('ai-draft-direct-prop', async () => {
      notify(
        'processing',
        'AI Drafting Direct Agency Proposal…',
        'جاري صياغة عرض EEMP المخصص بالذكاء الاصطناعي…'
      );
      try {
        const res = await fetch(`/api/direct/requests/${encodeURIComponent(selectedDeskRequest.requestId)}/ai-draft-proposal`, {
          method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI draft failed');
        const d = data.draft;
        setPropTitleEn(d.proposalTitleEn || '');
        setPropTitleAr(d.proposalTitleAr || '');
        setPropSummaryEn(d.proposalSummaryEn || '');
        setPropSummaryAr(d.proposalSummaryAr || '');
        setPropDiscount(String(d.proposalDiscount ?? 0));
        setPropDeliverablesText((d.proposalDeliverables || []).join('\n'));
        if (Array.isArray(d.proposalLineItems) && d.proposalLineItems.length > 0) {
          setPropLineItems(d.proposalLineItems);
        }
        notify('success', 'AI Proposal Draft Ready', 'مسودة العرض الذكية جاهزة للمراجعة والإرسال');
      } catch (err) {
        notify('error', 'AI Draft Failed', 'فشل التوليد الذكي', err instanceof Error ? err.message : '');
      }
    });
  };

  // Submit Official EEMP Proposal to Direct Customer
  const handleSubmitEempProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeskRequest) return;
    await runGuarded('submit-eemp-proposal', async () => {
      notify('saving', 'Submitting Official EEMP Proposal…', 'جاري إرسال العرض الرسمي للعميل المباشر…');
      try {
        const res = await fetch(`/api/direct/requests/${encodeURIComponent(selectedDeskRequest.requestId)}/proposal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            proposalTitleEn: propTitleEn,
            proposalTitleAr: propTitleAr,
            proposalSummaryEn: propSummaryEn,
            proposalSummaryAr: propSummaryAr,
            proposalLineItems: propLineItems,
            proposalDeliverables: propDeliverablesText
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean),
            proposalDiscount: Number(propDiscount || 0),
            proposalTax: Number(propTax || 0),
            proposalValidUntil: propValidUntil,
            currency: propCurrency,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Submission failed');
        await fetchOverview();
        await fetchChatMessages();
        notify(
          'success',
          `Proposal ${data.request.proposalId} Sent`,
          `تم إرسال العرض ${data.request.proposalId}`,
          'Delivered to Direct Customer Portal & Request In-App Chat',
          'تم تسليمه في بوابة العميل المباشر ومحادثة الطلب فوراً'
        );
      } catch (err) {
        notify('error', 'Proposal Error', 'فشل إرسال العرض', err instanceof Error ? err.message : '');
      }
    });
  };

  const handleUpdateRequestStatus = async (
    reqId: number,
    status: DirectRequestStatus,
    decisionNotes?: string
  ) => {
    await runGuarded(`req-status-${reqId}`, async () => {
      const res = await fetch(`/api/direct/requests/${reqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, customerDecisionNotes: decisionNotes }),
      });
      if (res.ok) {
        await fetchOverview();
        await fetchChatMessages();
        notify('success', `Request Updated -> ${status}`, `تم تحديث حالة الطلب`);
      }
    });
  };

  const handleDeleteRequest = async (reqId: number) => {
    await runGuarded(`req-del-${reqId}`, async () => {
      const res = await fetch(`/api/direct/requests/${reqId}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchOverview();
        notify('success', 'Request Deleted', 'تم حذف الطلب بنجاح');
      }
    });
  };

  // Chat attachment file reader
  const handleAttachFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files)
      .slice(0, 3)
      .forEach((file) => {
        if (file.size > 3_200_000) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;
          setChatAttachments((prev) => [
            ...prev.slice(0, 3),
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              dataUrl,
              sizeBytes: file.size,
            },
          ]);
        };
        reader.readAsDataURL(file);
      });
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatCustomerId || (!chatInput.trim() && chatAttachments.length === 0)) return;
    await runGuarded('send-direct-chat', async () => {
      const activeCust = snapshot?.customers.find((c) => c.customerId === chatCustomerId);
      const res = await fetch('/api/direct/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: chatCustomerId,
          chatScope,
          requestId: chatScope === 'request_specific' ? chatRequestId : '',
          senderRole: chatSenderRole,
          senderName:
            chatSenderRole === 'customer'
              ? activeCust?.contactName || 'Direct Customer'
              : 'EEMP Agency Desk',
          messageText: chatInput.trim(),
          attachments: chatAttachments,
        }),
      });
      if (res.ok) {
        setChatInput('');
        setChatAttachments([]);
        await fetchChatMessages();
      }
    });
  };

  const openSpecificChat = (customerId: string, scope: 'customer_general' | 'request_specific', requestId = '') => {
    setChatCustomerId(customerId);
    setChatScope(scope);
    setChatRequestId(requestId);
    setActiveTab('chat');
  };

  const proposalCalculatedSubtotal = useMemo(
    () => propLineItems.reduce((s, it) => s + Number(it.quantity || 1) * Number(it.unitPrice || 0), 0),
    [propLineItems]
  );
  const proposalCalculatedTotal = Math.max(
    0,
    proposalCalculatedSubtotal - Number(propDiscount || 0) + Number(propTax || 0)
  );

  const chatCustomerRequests = useMemo(() => {
    if (!snapshot || !chatCustomerId) return [];
    return snapshot.requests.filter((r) => r.customerId === chatCustomerId);
  }, [snapshot, chatCustomerId]);

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
              <Building2 className="w-4 h-4" />
              <span>
                {isAr
                  ? 'خدمة التسويق المباشر من EEMP (بدون اشتراك SaaS أو تسجيل منشأة)'
                  : 'EEMP Direct Marketing Agency Desk (No SaaS or Tenant Registration Required)'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {isAr ? 'طلبات عروض الأسعار المباشرة وبوابة العملاء' : 'Direct Marketing Requests, Proposals & Per-Request Chat'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {isAr
                ? 'يمكن لأي شركة طلب عرض سعر تسويقي مباشر من EEMP والحصول على رقم عميل دائم (CUS) وأرقام مستقلة لكل طلب (REQ) ومحادثة داخلية منفصلة للعميل ولكل طلب حتى بنفس رقم العميل.'
                : 'Companies can request direct marketing proposals from EEMP without SaaS/tenant onboarding. Each client gets a persistent Customer ID (CUS), unique Request IDs (REQ), EEMP proposals (PRP), and isolated in-app chats per customer and per request.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenIdControlPanel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap"
            >
              <Hash className="w-3.5 h-3.5" />
              <span>{isAr ? 'محرك المعرفات ولوحة التحكم' : 'Universal ID Control Panel'}</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Live Stats Strip */}
        {snapshot && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'العملاء المباشرون' : 'Direct Customers'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                {snapshot.stats.totalCustomers}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'طلبات الأسعار النشطة' : 'Active Price Requests'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-indigo-600 dark:text-indigo-400">
                {snapshot.stats.activeRequests}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'عروض EEMP المقدمة' : 'Proposals Submitted'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-teal-600 dark:text-teal-400">
                {snapshot.stats.proposalsSubmitted}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'العروض المقبولة' : 'Accepted Deals'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                {snapshot.stats.acceptedProposals}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'إجمالي قيمة العروض' : 'Quoted Pipeline'}
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                ${snapshot.stats.totalQuotedValueUsd.toLocaleString()}
              </div>
            </div>
          </div>
        )}

        {/* Sub-Tabs */}
        <div className="mt-5 flex flex-wrap gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-4">
          {[
            { id: 'intake' as const, en: 'Request Direct Price Offer', ar: 'طلب عرض سعر مباشر', icon: Plus },
            { id: 'portal' as const, en: 'Customer Tracker & Proposals', ar: 'متابعة العميل والعروض', icon: UserCheck },
            { id: 'agency_desk' as const, en: 'EEMP Agency Proposal Desk', ar: 'مكتب إعداد عروض EEMP', icon: FileText },
            { id: 'chat' as const, en: 'In-App Chat (Customer & Per-Request)', ar: 'المحادثة (للعميل ولكل طلب)', icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{isAr ? tab.ar : tab.en}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
          TAB 1: DIRECT CUSTOMER PRICE OFFER REQUEST FORM (NO SAAS NEEDED)
      ==================================================================== */}
      {activeTab === 'intake' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitDirectRequest}
            className="lg:col-span-8 eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isAr ? 'نموذج طلب عرض سعر تسويقي مباشر' : 'Direct Company Marketing Price Offer Request'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'اطلب تسعيرة مباشرة من فريق EEMP دون الحاجة للاشتراك في SaaS أو إنشاء مساحة منشأة.'
                    : 'Submit your company marketing brief directly to EEMP—no SaaS plan or tenant registration required.'}
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setCustomerMode('new')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    customerMode === 'new'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? 'عميل مباشر جديد' : 'New Direct Customer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerMode('returning');
                    if (!existingCustomerId && snapshot?.customers[0]) {
                      setExistingCustomerId(snapshot.customers[0].customerId);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    customerMode === 'returning'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? 'لدي رقم عميل (CUS)' : 'Returning Customer ID'}
                </button>
              </div>
            </div>

            {customerMode === 'returning' ? (
              <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/50 dark:bg-teal-950/30 p-4 space-y-2">
                <label className="block text-xs font-bold text-teal-800 dark:text-teal-300">
                  {isAr
                    ? 'اختر أو أدخل رقم العميل الدائم (CUS-*) لإضافة طلب سعر جديد مستقل تحت نفس العميل:'
                    : 'Select or enter your existing Direct Customer ID (CUS-*) to attach a new independent Price Request:'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={existingCustomerId}
                    onChange={(e) => setExistingCustomerId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="">{isAr ? '-- اختر عميل مباشر --' : '-- Choose existing Direct Customer --'}</option>
                    {snapshot?.customers.map((c) => (
                      <option key={c.customerId} value={c.customerId}>
                        {c.customerId} — {c.companyName} ({c.contactName})
                      </option>
                    ))}
                  </select>
                  <input
                    value={existingCustomerId}
                    onChange={(e) => setExistingCustomerId(e.target.value.toUpperCase())}
                    placeholder="CUS-2026-0001"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={isAr ? 'اسم الشركة / النشاط التجاري *' : 'Company / Business Name *'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder={isAr ? 'اسم الشخص المسؤول *' : 'Contact Person Name *'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isAr ? 'البريد الإلكتروني الرسمي *' : 'Business Email *'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    if (!phone) setPhone(e.target.value);
                  }}
                  placeholder={isAr ? 'رقم واتساب / الهاتف' : 'WhatsApp / Mobile Number'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder={isAr ? 'القطاع (عقارات، طبي، تجارة، مطاعم…)' : 'Industry (Medical, Real Estate, Retail…)'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={countryCity}
                  onChange={(e) => setCountryCity(e.target.value)}
                  placeholder={isAr ? 'الدولة / المدينة' : 'Country / City'}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}

            {/* Services Multi-Select */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {isAr ? 'الخدمات التسويقية المطلوبة:' : 'Marketing Services Needed:'}
              </div>
              <div className="flex flex-wrap gap-2">
                {SERVICE_OPTIONS.map((svc) => {
                  const chosen = selectedServices.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => toggleService(svc.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        chosen
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                      }`}
                    >
                      {isAr ? svc.ar : svc.id}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Project Scope & Budget */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder={isAr ? 'عنوان طلب عرض السعر *' : 'Price Offer Request Title *'}
                className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="USD">USD ($)</option>
                <option value="SAR">SAR (ر.س)</option>
                <option value="AED">AED (د.إ)</option>
                <option value="YER">YER (ر.ي)</option>
              </select>
              <input
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                placeholder={isAr ? 'نطاق الميزانية المتوقعة' : 'Estimated Budget Range'}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder={isAr ? 'الجمهور المستهدف' : 'Target Audience / Market'}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="date"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <textarea
              required
              rows={4}
              value={requirementsBrief}
              onChange={(e) => setRequirementsBrief(e.target.value)}
              placeholder={
                isAr
                  ? 'اشرح احتياجات شركتك التسويقية، الأهداف، والمخرجات المطلوبة بالتفصيل…'
                  : 'Describe your company marketing goals, channels, campaign deliverables, and timeline…'
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isBusy('submit-direct-rfq')}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold shadow-sm disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isBusy('submit-direct-rfq')
                    ? isAr
                      ? 'جاري التسجيل…'
                      : 'Submitting…'
                    : isAr
                    ? 'إرسال طلب عرض السعر المباشر'
                    : 'Submit Direct Price Offer Request'}
                </span>
              </button>
            </div>
          </form>

          {/* Right Info / Instant Receipt Card */}
          <div className="lg:col-span-4 space-y-4">
            {lastSubmittedReceipt ? (
              <div className="eemp-light-card rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-bold uppercase">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isAr ? 'تم إصدار المعرفات بنجاح' : 'IDs Minted & Request Live'}</span>
                </div>
                <div className="space-y-1.5 text-xs font-mono text-slate-800 dark:text-slate-200">
                  <div>Customer ID: <strong>{lastSubmittedReceipt.customer.customerId}</strong></div>
                  <div>Access Code: <strong>{lastSubmittedReceipt.customer.accessCode}</strong></div>
                  <div>Request ID: <strong>{lastSubmittedReceipt.request.requestId}</strong></div>
                  <div>Operation ID: <strong>{lastSubmittedReceipt.request.operationId}</strong></div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      openSpecificChat(
                        lastSubmittedReceipt.customer.customerId,
                        'request_specific',
                        lastSubmittedReceipt.request.requestId
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                  >
                    {isAr ? 'فتح محادثة الطلب' : 'Open Request Chat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDeskRequestId(lastSubmittedReceipt.request.requestId);
                      setActiveTab('agency_desk');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold"
                  >
                    {isAr ? 'إعداد عرض EEMP' : 'Draft EEMP Proposal'}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isAr ? 'كيف تتعامل EEMP مع العميل المباشر؟' : 'How Direct Agency Mode Works'}
              </h3>
              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'لا يتطلب اشتراك SaaS أو تسجيل مساحة منشأة — العميل يتعامل مباشرة مع EEMP كوكالة تسويق.'
                      : 'Zero SaaS or tenant onboarding—EEMP acts directly as your full-service marketing agency.'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'نفس العميل (CUS) يمكنه تقديم عدة طلبات أسعار مستقلة (REQ)، ولكل طلب عرضه ومحادثته الخاصة.'
                      : 'One Customer ID (CUS) can submit multiple distinct Price Requests (REQ), each with its own proposal and isolated chat.'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'كل عميل وطلب وعرض وعملية يسجل تلقائياً في محرك المعرفات الموحد مع تحكم كامل بالتعديل والأرشفة والإلغاء والحذف.'
                      : 'Every customer, request, proposal, and operation is tracked in the Universal ID Engine with Edit, Archive, Cancel, and Delete controls.'}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2: DIRECT CUSTOMER TRACKER & PROPOSAL REVIEW PORTAL
      ==================================================================== */}
      {activeTab === 'portal' && (
        <section className="space-y-5">
          <div className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <form onSubmit={handleLookupCustomer} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder={
                    isAr
                      ? 'ابحث برقم العميل (CUS-2026-0001) أو رمز المتابعة (ALNOOR-2026) أو البريد الإلكتروني…'
                      : 'Lookup by Customer ID (CUS-2026-0001), Access Code (ALNOOR-2026), or Email…'
                  }
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold whitespace-nowrap"
              >
                {isAr ? 'فتح ملف العميل المباشر' : 'Open Customer File'}
              </button>
            </form>

            {/* Quick switcher of existing Direct Customers */}
            {snapshot && snapshot.customers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-semibold">
                  {isAr ? 'العملاء المباشرون المسجلون:' : 'Quick Switch Direct Customer:'}
                </span>
                {snapshot.customers.map((c) => (
                  <button
                    key={c.customerId}
                    type="button"
                    onClick={() => {
                      setPortalCustomer(c);
                      setPortalRequests(snapshot.requests.filter((r) => r.customerId === c.customerId));
                    }}
                    className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                      portalCustomer?.customerId === c.customerId
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {c.customerId} • {c.companyName} ({c.requestCount || 0})
                  </button>
                ))}
              </div>
            )}

            {lookupError && <div className="text-xs text-rose-600 font-semibold">{lookupError}</div>}
          </div>

          {portalCustomer && (
            <div className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
                    <span>{portalCustomer.customerId}</span>
                    <span>•</span>
                    <span>Code: {portalCustomer.accessCode}</span>
                  </div>
                  <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                    {portalCustomer.companyName}
                  </h2>
                  <div className="text-xs text-slate-500">
                    {portalCustomer.contactName} • {portalCustomer.email} • {portalCustomer.whatsapp || portalCustomer.phone}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSpecificChat(portalCustomer.customerId, 'customer_general')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{isAr ? 'المحادثة العامة للعميل' : 'Customer General Chat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerMode('returning');
                      setExistingCustomerId(portalCustomer.customerId);
                      setActiveTab('intake');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'طلب سعر إضافي بنفس المعرف' : 'New Request (Same ID)'}</span>
                  </button>
                </div>
              </div>

              {/* All Price Offer Requests under this Customer ID */}
              <div className="space-y-4">
                {portalRequests.map((req) => (
                  <div
                    key={req.requestId}
                    className="eemp-light-card rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold">
                          <span className="text-indigo-600 dark:text-indigo-400">{req.requestId}</span>
                          {req.proposalId && <span className="text-teal-600 dark:text-teal-400">• {req.proposalId}</span>}
                          <span className="text-slate-400">• {req.operationId}</span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                          {req.projectTitle}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {req.requirementsBrief}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                          {req.status.replace('_', ' ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => openSpecificChat(req.customerId, 'request_specific', req.requestId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{isAr ? 'محادثة هذا الطلب' : 'Open Request Chat'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Official EEMP Proposal Card if submitted */}
                    {req.proposalId ? (
                      <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold uppercase text-teal-600 dark:text-teal-400">
                              {isAr ? 'عرض السعر الرسمي المقدم من EEMP' : 'Official Proposal from EEMP'} ({req.proposalId})
                            </div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {isAr ? req.proposalTitleAr || req.proposalTitleEn : req.proposalTitleEn}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="text-[11px] text-slate-500">{isAr ? 'الإجمالي الصافي' : 'Net Total'}</div>
                            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                              {fmtCurr(req.proposalTotal, req.currency)}
                            </div>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {isAr ? req.proposalSummaryAr || req.proposalSummaryEn : req.proposalSummaryEn}
                        </p>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                                <th className="py-1.5 pr-2">{isAr ? 'البند' : 'Line Item'}</th>
                                <th className="py-1.5 px-2 text-right">{isAr ? 'الكمية' : 'Qty'}</th>
                                <th className="py-1.5 pl-2 text-right">{isAr ? 'الإجمالي' : 'Total'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 tabular-nums">
                              {req.proposalLineItems.map((it) => (
                                <tr key={it.id}>
                                  <td className="py-1.5 pr-2 text-slate-800 dark:text-slate-200">
                                    {isAr ? it.titleAr || it.titleEn : it.titleEn}
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-slate-600 dark:text-slate-400">{it.quantity}</td>
                                  <td className="py-1.5 pl-2 text-right font-semibold text-slate-900 dark:text-white">
                                    {fmtCurr(it.total, req.currency)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => exportDirectProposalPdf(req, portalCustomer)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => exportDirectProposalExcel(req, portalCustomer)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>Excel</span>
                            </button>
                            <a
                              href={`mailto:${encodeURIComponent(portalCustomer.email)}?subject=${encodeURIComponent(
                                `EEMP Proposal ${req.proposalId}: ${req.proposalTitleEn}`
                              )}&body=${encodeURIComponent(
                                `Proposal ${req.proposalId} for ${req.projectTitle} — Total: ${fmtCurr(req.proposalTotal, req.currency)}`
                              )}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>{isAr ? 'إيميل' : 'Email'}</span>
                            </a>
                          </div>

                          {req.status !== 'accepted' && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateRequestStatus(
                                    req.id,
                                    'negotiating',
                                    'Requested slight scope/pricing adjustment via Direct Portal.'
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold"
                              >
                                {isAr ? 'طلب تعديل' : 'Request Revision'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateRequestStatus(
                                    req.id,
                                    'accepted',
                                    'Accepted directly by customer without SaaS registration.'
                                  )
                                }
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                {isAr ? 'قبول واعتماد العرض' : 'Accept Proposal'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
                        {isAr
                          ? 'طلبك قيد التسعير لدى فريق EEMP — سيظهر العرض الرسمي هنا فور إرساله.'
                          : 'Awaiting EEMP Agency quotation—official proposal will appear here as soon as submitted.'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ====================================================================
          TAB 3: EEMP AGENCY PROPOSAL DESK (SUBMIT PROPOSAL TO DIRECT CLIENT)
      ==================================================================== */}
      {activeTab === 'agency_desk' && snapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Incoming Direct Requests List */}
          <div className="lg:col-span-5 eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white px-1">
              {isAr ? 'جميع طلبات عروض الأسعار المباشرة' : 'Incoming Direct Price Offer Requests'} ({snapshot.requests.length})
            </h2>
            <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
              {snapshot.requests.map((req) => {
                const cust = snapshot.customers.find((c) => c.customerId === req.customerId);
                const selected = req.requestId === selectedDeskRequestId;
                return (
                  <div
                    key={req.requestId}
                    onClick={() => setSelectedDeskRequestId(req.requestId)}
                    className={`cursor-pointer rounded-xl border p-3.5 transition-colors space-y-2 ${
                      selected
                        ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold">
                      <span className="text-teal-600 dark:text-teal-400">
                        {req.requestId} • {req.customerId}
                      </span>
                      <span className="uppercase text-slate-500">{req.status.replace('_', ' ')}</span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{req.projectTitle}</div>
                    <div className="text-[11px] text-slate-500">
                      {cust?.companyName} ({cust?.contactName}) • {req.budgetRange}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openSpecificChat(req.customerId, 'request_specific', req.requestId);
                        }}
                        className="px-2 py-1 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-semibold"
                      >
                        {isAr ? 'محادثة الطلب' : 'Chat'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUpdateRequestStatus(req.id, req.status === 'archived' ? 'reviewing' : 'archived');
                        }}
                        className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600"
                        title={isAr ? 'أرشفة / استعادة' : 'Archive / Restore'}
                      >
                        {req.status === 'archived' ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUpdateRequestStatus(req.id, 'cancelled');
                        }}
                        className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600"
                        title={isAr ? 'إلغاء' : 'Cancel'}
                      >
                        <Ban className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteRequest(req.id);
                        }}
                        className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600"
                        title={isAr ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* EEMP Proposal Composer for Selected Direct Request */}
          <form
            onSubmit={handleSubmitEempProposal}
            className="lg:col-span-7 eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
          >
            {selectedDeskRequest ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <div className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedDeskRequest.requestId} → {selectedDeskRequest.proposalId || 'NEW PRP-*'}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {selectedDeskRequest.projectTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAiDraftProposal()}
                    disabled={isBusy('ai-draft-direct-prop')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {isBusy('ai-draft-direct-prop')
                        ? isAr
                          ? 'جاري الصياغة…'
                          : 'AI Drafting…'
                        : isAr
                        ? 'توليد مسودة العرض بـ AI'
                        : 'AI Draft Proposal & Pricing'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={propTitleEn}
                    onChange={(e) => setPropTitleEn(e.target.value)}
                    placeholder="Proposal Title (EN)"
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    value={propTitleAr}
                    onChange={(e) => setPropTitleAr(e.target.value)}
                    placeholder="عنوان العرض (AR)"
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <textarea
                    required
                    rows={3}
                    value={propSummaryEn}
                    onChange={(e) => setPropSummaryEn(e.target.value)}
                    placeholder="Executive proposal summary (EN)…"
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={3}
                    value={propSummaryAr}
                    onChange={(e) => setPropSummaryAr(e.target.value)}
                    placeholder="ملخص العرض التنفيذي (AR)…"
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {/* Itemized Quotation Line Items */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {isAr ? 'بنود التسعير والخدمات' : 'Quotation Line Items'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPropLineItems((prev) => [
                          ...prev,
                          {
                            id: `li-${Date.now()}`,
                            titleEn: 'Additional Marketing Service',
                            titleAr: 'خدمة تسويقية إضافية',
                            quantity: 1,
                            unitPrice: 500,
                            total: 500,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-teal-600 hover:text-teal-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إضافة بند' : 'Add Line'}</span>
                    </button>
                  </div>

                  {propLineItems.map((it, idx) => (
                    <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        value={it.titleEn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPropLineItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, titleEn: val } : row))
                          );
                        }}
                        className="col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value || 1));
                          setPropLineItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantity: qty, total: qty * row.unitPrice } : row
                            )
                          );
                        }}
                        className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right tabular-nums text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        value={it.unitPrice}
                        onChange={(e) => {
                          const price = Math.max(0, Number(e.target.value || 0));
                          setPropLineItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, unitPrice: price, total: row.quantity * price } : row
                            )
                          );
                        }}
                        className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right tabular-nums text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setPropLineItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-slate-400 hover:text-rose-500 flex justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">{isAr ? 'العملة' : 'Currency'}</label>
                    <select
                      value={propCurrency}
                      onChange={(e) => setPropCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="USD">USD</option>
                      <option value="SAR">SAR</option>
                      <option value="AED">AED</option>
                      <option value="YER">YER</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">{isAr ? 'الخصم' : 'Discount'}</label>
                    <input
                      type="number"
                      min={0}
                      value={propDiscount}
                      onChange={(e) => setPropDiscount(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">{isAr ? 'الضريبة' : 'Tax'}</label>
                    <input
                      type="number"
                      min={0}
                      value={propTax}
                      onChange={(e) => setPropTax(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">{isAr ? 'صالح حتى' : 'Valid Until'}</label>
                    <input
                      type="date"
                      value={propValidUntil}
                      onChange={(e) => setPropValidUntil(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <div className="tabular-nums">
                    <div className="text-[11px] text-slate-500">{isAr ? 'صافي العرض النهائي' : 'Final Proposal Net Total'}</div>
                    <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                      {fmtCurr(proposalCalculatedTotal, propCurrency)}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isBusy('submit-eemp-proposal')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{isAr ? 'إرسال العرض الرسمي للعميل المباشر' : 'Submit Proposal to Direct Customer'}</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                {isAr ? 'اختر طلب عرض سعر من القائمة الجانبية.' : 'Select a direct price request from the left list.'}
              </div>
            )}
          </form>
        </div>
      )}

      {/* ====================================================================
          TAB 4: DUAL-SCOPE IN-APP CHAT (PER CUSTOMER & PER REQUEST)
      ==================================================================== */}
      {activeTab === 'chat' && snapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Thread Selector: Customer General Room + Separate Room per Request (even Same Customer ID) */}
          <div className="lg:col-span-4 eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isAr ? 'اختر العميل المباشر (Customer ID):' : 'Select Direct Customer ID:'}
              </label>
              <select
                value={chatCustomerId}
                onChange={(e) => {
                  const nextCid = e.target.value;
                  setChatCustomerId(nextCid);
                  const firstReq = snapshot.requests.find((r) => r.customerId === nextCid);
                  if (firstReq) {
                    setChatScope('request_specific');
                    setChatRequestId(firstReq.requestId);
                  } else {
                    setChatScope('customer_general');
                    setChatRequestId('');
                  }
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {snapshot.customers.map((c) => (
                  <option key={c.customerId} value={c.customerId}>
                    {c.customerId} — {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {isAr ? '1. غرفة المحادثة العامة للعميل' : '1. Customer-Level General Thread'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setChatScope('customer_general');
                  setChatRequestId('');
                }}
                className={`w-full text-left rounded-xl border p-3 transition-colors ${
                  chatScope === 'customer_general'
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isAr ? 'المحادثة العامة للحساب' : 'General Account Room'} ({chatCustomerId})
                </div>
                <div className="text-[11px] text-slate-500">
                  {isAr ? 'للتواصل العام مع العميل عبر جميع المشاريع' : 'General relationship chat across all requests'}
                </div>
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {isAr
                  ? `2. محادثة مستقلة لكل طلب سعر (${chatCustomerRequests.length} طلبات لنفس العميل)`
                  : `2. Dedicated Thread Per Price Request (${chatCustomerRequests.length} under same ID)`}
              </div>
              {chatCustomerRequests.map((req) => {
                const activeRoom = chatScope === 'request_specific' && chatRequestId === req.requestId;
                return (
                  <button
                    key={req.requestId}
                    type="button"
                    onClick={() => {
                      setChatScope('request_specific');
                      setChatRequestId(req.requestId);
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition-colors ${
                      activeRoom
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold text-teal-600 dark:text-teal-400">
                      <span>{req.requestId}</span>
                      <span>{req.proposalId || 'No Proposal Yet'}</span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white truncate">
                      {req.projectTitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Chat Room */}
          <div className="lg:col-span-8 eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[540px]">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
                  {chatScope === 'customer_general'
                    ? `${chatCustomerId} • GENERAL CUSTOMER ROOM`
                    : `${chatCustomerId} • REQUEST ROOM ${chatRequestId}`}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {chatScope === 'customer_general'
                    ? isAr
                      ? 'المحادثة المباشرة العامة مع العميل'
                      : 'Direct Customer Account Chat'
                    : chatCustomerRequests.find((r) => r.requestId === chatRequestId)?.projectTitle || chatRequestId}
                </div>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950 text-[11px]">
                <button
                  type="button"
                  onClick={() => setChatSenderRole('eemp_agency')}
                  className={`px-2.5 py-1 rounded-md font-semibold ${
                    chatSenderRole === 'eemp_agency' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? 'بصفتي فريق EEMP' : 'Reply as EEMP Team'}
                </button>
                <button
                  type="button"
                  onClick={() => setChatSenderRole('customer')}
                  className={`px-2.5 py-1 rounded-md font-semibold ${
                    chatSenderRole === 'customer' ? 'bg-teal-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? 'بصفتي العميل المباشر' : 'Reply as Direct Customer'}
                </button>
              </div>
            </div>

            {/* Messages Stream */}
            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[400px]">
              {chatMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  {isAr ? 'لا توجد رسائل في هذه الغرفة بعد.' : 'No messages in this thread yet.'}
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isAgency = msg.senderRole === 'eemp_agency' || msg.senderRole === 'system';
                  return (
                    <div
                      key={msg.messageId}
                      className={`flex ${isAgency ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs space-y-1.5 ${
                          isAgency
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[10px] opacity-80 font-semibold">
                          <span>{msg.senderName}</span>
                          <span className="tabular-nums">{msg.createdAt.slice(11, 16)}</span>
                        </div>
                        {msg.messageText && <p className="leading-relaxed whitespace-pre-wrap">{msg.messageText}</p>}
                        {msg.attachments.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {msg.attachments.map((att) =>
                              att.mimeType.startsWith('image/') ? (
                                <img
                                  key={att.id}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="max-h-40 rounded-lg border border-white/20"
                                />
                              ) : (
                                <a
                                  key={att.id}
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="inline-flex items-center gap-1.5 underline text-[11px]"
                                >
                                  <Paperclip className="w-3 h-3" />
                                  <span>{att.name}</span>
                                </a>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSendChatMessage}
              className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2"
            >
              {chatAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chatAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]"
                    >
                      <Paperclip className="w-3 h-3" />
                      <span className="max-w-[140px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setChatAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => handleAttachFiles(e.target.files)}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleAttachFiles(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  title={isAr ? 'إرفاق PDF أو صورة' : 'Attach PDF or Image'}
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  title={isAr ? 'التقاط بالكاميرا' : 'Camera Capture'}
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب رسالتك هنا (مرتبطة تلقائياً بمعرف العميل والطلب)…'
                      : 'Write a message (isolated to this Customer ID / Request room)…'
                  }
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={isBusy('send-direct-chat')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إرسال' : 'Send'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
