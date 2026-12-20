import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Hash,
  Info,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type {
  DirectChatAttachment,
  DirectChatMessageRecord,
  DirectCustomerRecord,
  DirectPriceRequestRecord,
} from '../types/directAgencyIdEngine';
import type { TenantServicePackageItem } from './PublicSiteMediaCms';
import {
  exportDirectProposalExcel,
  exportDirectProposalPdf,
} from '../utils/directProposalExport';
import {
  DEFAULT_EEMP_WHATSAPP,
  submitEempPriceOffer,
} from '../utils/eempOffersClient';
import {
  CORE_INCLUDED_IN_360_IDS,
  FULL_360_SERVICE_ID,
  buildQuoteSummaryNote,
  calculateQuoteBreakdown,
  formatQuoteMoney,
  formatQuoteRange,
  resolveTenantQuoteCatalog,
  type QuoteCurrency,
} from '../utils/quotePricing';

export interface OfferPrefillPayload {
  services?: string[];
  budgetRange?: string;
  notes?: string;
  projectTitle?: string;
  targetAudience?: string;
  countryCity?: string;
  currency?: 'USD' | 'SAR' | 'AED' | 'YER';
  version: number;
}

interface HomePriceOfferSuiteProps {
  scope: 'eemp' | 'tenant';
  tenantSlug: string;
  tenantNameEn: string;
  tenantNameAr: string;
  uiLang: UiLanguage;
  defaultCurrency?: 'USD' | 'SAR' | 'AED' | 'YER';
  contactEmail?: string;
  whatsappNumber?: string;
  sectionId?: string;
  prefill?: OfferPrefillPayload | null;
  publicPackages?: TenantServicePackageItem[];
}

const STOREFRONT_CHAT_REQUIRES_LOGIN = true as boolean;

type SuiteTab = 'request_offer' | 'my_account' | 'offer_chat';

const BUDGET_TIERS = [
  { value: '$1,000 - $2,500', en: '$1,000 – $2,500 (Starter Campaign)', ar: '$1,000 – $2,500 (حملة انطلاق)' },
  { value: '$2,500 - $5,000', en: '$2,500 – $5,000 (Growth Campaign)', ar: '$2,500 – $5,000 (حملة نمو)' },
  { value: '$5,000 - $12,000', en: '$5,000 – $12,000 (Full Scale)', ar: '$5,000 – $12,000 (توسع شامل)' },
  { value: '$12,000+', en: '$12,000+ (Enterprise Retainer)', ar: '$12,000+ (عقد مؤسسي متكامل)' },
] as const;

export const HomePriceOfferSuite: React.FC<HomePriceOfferSuiteProps> = ({
  scope,
  tenantSlug,
  tenantNameEn,
  tenantNameAr,
  uiLang,
  defaultCurrency = 'USD',
  contactEmail,
  whatsappNumber,
  sectionId = 'request-offer',
  prefill = null,
  publicPackages: externalPublicPackages,
}) => {
  const isAr = uiLang === 'ar';
  const effectiveTenantSlug =
    tenantSlug && tenantSlug !== '_platform' ? tenantSlug.trim().toLowerCase() : 'eemp';
  const entityName = isAr ? tenantNameAr : tenantNameEn;
  const storageKey = `eemp_direct_session_${scope}_${effectiveTenantSlug}`;

  const [activeTab, setActiveTab] = useState<SuiteTab>('request_offer');

  // Direct Customer Account + Price Offer Form state
  const [customerMode, setCustomerMode] = useState<'new' | 'returning'>('new');
  const [existingCustomerId, setExistingCustomerId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [industry, setIndustry] = useState('');
  const [countryCity, setCountryCity] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  const [projectTitle, setProjectTitle] = useState('');
  const [selectedServices, setSelectedServices] = useState<string[]>([
    'Brand Identity',
    'Paid Ads (Meta/Google/TikTok)',
  ]);
  const [budgetRange, setBudgetRange] = useState<string>('$2,500 - $5,000');
  const [currency, setCurrency] = useState<QuoteCurrency>(defaultCurrency);
  const [fetchedPackages, setFetchedPackages] = useState<TenantServicePackageItem[]>([]);
  const [deadlineDate, setDeadlineDate] = useState('2027-02-15');
  const [targetAudience, setTargetAudience] = useState('');
  const [requirementsBrief, setRequirementsBrief] = useState('');
  const [briefAttachments, setBriefAttachments] = useState<DirectChatAttachment[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    customer: DirectCustomerRecord;
    request: DirectPriceRequestRecord;
    isReturningCustomer: boolean;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Direct Customer Account Portal (Lookup & Tracking)
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [activeCustomer, setActiveCustomer] = useState<DirectCustomerRecord | null>(null);
  const [customerRequests, setCustomerRequests] = useState<DirectPriceRequestRecord[]>([]);

  // In-App Offer Chat
  const [chatScope, setChatScope] = useState<'request_specific' | 'customer_general'>('request_specific');
  const [chatRequestId, setChatRequestId] = useState('');
  const [chatMessages, setChatMessages] = useState<DirectChatMessageRecord[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatAttachments, setChatAttachments] = useState<DirectChatAttachment[]>([]);

  const briefFileRef = useRef<HTMLInputElement | null>(null);
  const briefCameraRef = useRef<HTMLInputElement | null>(null);
  const chatFileRef = useRef<HTMLInputElement | null>(null);
  const chatCameraRef = useRef<HTMLInputElement | null>(null);

  // Reset transient state and restore saved direct customer session when tenant scope changes
  useEffect(() => {
    setReceipt(null);
    setFormError(null);
    setLookupError(null);
    setActiveCustomer(null);
    setCustomerRequests([]);
    setChatMessages([]);
    setChatRequestId('');
    setLookupQuery('');
    setActiveTab('request_offer');
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { customerId?: string };
        if (parsed?.customerId) {
          setLookupQuery(parsed.customerId);
          void runCustomerLookup(parsed.customerId, true);
        }
      }
    } catch {
      // ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // Keep currency synced when market switcher changes defaultCurrency
  useEffect(() => {
    setCurrency(defaultCurrency);
  }, [defaultCurrency]);

  // Apply interactive Service Explorer / Campaign Brief Helper pre-fill
  useEffect(() => {
    if (!prefill || !prefill.version) return;
    if (Array.isArray(prefill.services) && prefill.services.length > 0) {
      setSelectedServices(prefill.services);
    }
    if (prefill.budgetRange) {
      setBudgetRange(prefill.budgetRange);
    }
    if (prefill.currency) {
      setCurrency(prefill.currency);
    }
    if (prefill.projectTitle) {
      setProjectTitle(prefill.projectTitle);
    }
    if (prefill.targetAudience) {
      setTargetAudience(prefill.targetAudience);
    }
    if (prefill.countryCity) {
      setCountryCity(prefill.countryCity);
    }
    if (prefill.notes) {
      setRequirementsBrief(prefill.notes);
    }
    setActiveTab('request_offer');
  }, [prefill]);

  // Fetch tenant-editable service packages from public-packages when not supplied via props
  useEffect(() => {
    if (Array.isArray(externalPublicPackages) && externalPublicPackages.length > 0) {
      return;
    }
    let active = true;
    fetch(`/api/tenants/${encodeURIComponent(effectiveTenantSlug)}/public-packages`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.packages)) {
          setFetchedPackages(data.packages as TenantServicePackageItem[]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [effectiveTenantSlug, externalPublicPackages]);

  const effectivePublicPackages =
    Array.isArray(externalPublicPackages) && externalPublicPackages.length > 0
      ? externalPublicPackages
      : fetchedPackages;

  const quoteCatalog = useMemo(
    () => resolveTenantQuoteCatalog(effectivePublicPackages),
    [effectivePublicPackages]
  );

  const quoteBreakdown = useMemo(
    () => calculateQuoteBreakdown(selectedServices, quoteCatalog, currency),
    [selectedServices, quoteCatalog, currency]
  );

  const estimatedUsd = useMemo(() => {
    if (quoteBreakdown.firstMonthTotalUsd > 0) return quoteBreakdown.firstMonthTotalUsd;
    return 0;
  }, [quoteBreakdown.firstMonthTotalUsd]);

  const formatEstimate = (usd: number) => formatQuoteMoney(usd, currency);

  const toggleService = (serviceId: string) => {
    setSelectedServices((prev) => {
      const has360 = prev.includes(FULL_360_SERVICE_ID);
      if (serviceId === FULL_360_SERVICE_ID) {
        if (has360) {
          return prev.filter((s) => s !== FULL_360_SERVICE_ID);
        }
        // Activate 360° bundle and remove individual core monthly items to avoid double-counting
        const withoutCore = prev.filter((s) => !CORE_INCLUDED_IN_360_IDS.has(s));
        return [FULL_360_SERVICE_ID, ...withoutCore];
      }
      // Core monthly items are locked as Included ($0) while 360° is active
      if (has360 && CORE_INCLUDED_IN_360_IDS.has(serviceId)) {
        return prev;
      }
      return prev.includes(serviceId) ? prev.filter((s) => s !== serviceId) : [...prev, serviceId];
    });
  };

  const readFileAsAttachment = (
    file: File,
    onAdd: (att: DirectChatAttachment) => void
  ) => {
    if (file.size > 3_500_000) {
      setFormError(
        isAr ? 'الحد الأقصى لحجم الملف المرفق هو 3.5 ميجابايت.' : 'Maximum attachment size is 3.5 MB.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      onAdd({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name || 'attachment',
        mimeType: file.type || 'application/octet-stream',
        dataUrl,
        sizeBytes: file.size,
      });
    };
    reader.readAsDataURL(file);
  };

  const runCustomerLookup = useCallback(
    async (queryStr: string, silent = false) => {
      const q = queryStr.trim();
      if (!q) return;
      if (!silent) {
        setLookupLoading(true);
        setLookupError(null);
      }
      try {
        const res = await fetch(
          `/api/direct/lookup?query=${encodeURIComponent(q)}&tenantSlug=${encodeURIComponent(effectiveTenantSlug)}`,
          {
            headers: { 'X-Tenant-Slug': effectiveTenantSlug },
          }
        );
        const data = await res.json();
        if (!res.ok || data?.found === false || !data?.customer) {
          if (!silent) {
            setLookupError(
              data?.error ||
                data?.message ||
                (isAr
                  ? 'لم يتم العثور على حساب عميل مباشر بهذا المعرف أو البريد.'
                  : 'No direct customer account found for that ID, access code, or email.')
            );
          } else {
            try {
              localStorage.removeItem(storageKey);
            } catch {
              // ignore
            }
          }
          return;
        }
        setActiveCustomer(data.customer);
        setCustomerRequests(Array.isArray(data.requests) ? data.requests : []);
        if (Array.isArray(data.requests) && data.requests.length > 0 && !chatRequestId) {
          setChatRequestId(data.requests[0].requestId);
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify({ customerId: data.customer.customerId }));
        } catch {
          // ignore
        }
      } catch {
        if (!silent) {
          setLookupError(isAr ? 'تعذر الاتصال بالخادم.' : 'Unable to reach server.');
        }
      } finally {
        if (!silent) setLookupLoading(false);
      }
    },
    [chatRequestId, isAr, storageKey]
  );

  const loadChatMessages = useCallback(async () => {
    // Chat history requires an authenticated client-portal session (no anonymous thread reads).
    if (!activeCustomer || STOREFRONT_CHAT_REQUIRES_LOGIN) return;
    if (chatScope === 'request_specific' && !chatRequestId) return;
    setChatLoading(true);
    try {
      const qs = new URLSearchParams({
        customerId: activeCustomer.customerId,
        tenantSlug: effectiveTenantSlug,
        chatScope,
        ...(chatScope === 'request_specific' ? { requestId: chatRequestId } : {}),
      });
      const res = await fetch(`/api/direct/chat?${qs.toString()}`, {
        headers: { 'X-Tenant-Slug': effectiveTenantSlug },
      });
      if (res.ok) {
        const data = await res.json();
        setChatMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } finally {
      setChatLoading(false);
    }
  }, [activeCustomer, chatScope, chatRequestId]);

  useEffect(() => {
    if (activeTab === 'offer_chat' && activeCustomer) {
      void loadChatMessages();
    }
  }, [activeTab, activeCustomer, chatScope, chatRequestId, loadChatMessages]);

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!projectTitle.trim() || !requirementsBrief.trim()) {
      setFormError(
        isAr
          ? 'يرجى إدخال عنوان المشروع وتفاصيل المطلوب لطلب عرض السعر.'
          : 'Please enter a project title and brief requirements for your price offer.'
      );
      return;
    }

    if (customerMode === 'new') {
      if (!companyName.trim() || !contactName.trim() || !email.trim() || !email.includes('@')) {
        setFormError(
          isAr
            ? 'لإنشاء حساب عميل مباشر، يرجى إدخال اسم الشركة واسم المسؤول وبريد إلكتروني صحيح.'
            : 'To create your Direct Customer Account, please enter Company Name, Contact Name, and a valid Email.'
        );
        return;
      }
    } else if (!existingCustomerId.trim() && !email.trim()) {
      setFormError(
        isAr
          ? 'يرجى إدخال معرف العميل المباشر (CUS-...) أو البريد المسجل.'
          : 'Please enter your Direct Customer ID (CUS-...) or registered Email.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const finalSelectedServices =
        selectedServices.length > 0 ? selectedServices : [FULL_360_SERVICE_ID];
      const finalBreakdown = calculateQuoteBreakdown(finalSelectedServices, quoteCatalog, currency);
      const quoteSummaryText = buildQuoteSummaryNote(finalBreakdown, isAr);
      const enrichedBrief = [requirementsBrief.trim(), quoteSummaryText]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 3950);
      const idempotencyKey = `quote-${effectiveTenantSlug}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      const res = await fetch('/api/direct/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-Slug': effectiveTenantSlug,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          tenantSlug: effectiveTenantSlug,
          tenantName: scope === 'eemp' ? 'EEMP Direct Marketing Agency' : tenantNameEn,
          existingCustomerId: customerMode === 'returning' ? existingCustomerId.trim() : undefined,
          companyName: companyName.trim(),
          contactName: contactName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          whatsapp: whatsapp.trim() || phone.trim() || whatsappNumber?.trim() || DEFAULT_EEMP_WHATSAPP,
          industry: industry.trim() || 'Commercial',
          countryCity: countryCity.trim(),
          websiteUrl: websiteUrl.trim(),
          projectTitle: projectTitle.trim(),
          selectedServices: finalSelectedServices,
          serviceCategories: finalSelectedServices,
          estimatedUsd: finalBreakdown.firstMonthTotalUsd || estimatedUsd || 1500,
          quoteBreakdown: finalBreakdown,
          requirementsBrief: enrichedBrief,
          targetAudience: targetAudience.trim(),
          budgetRange,
          currency,
          deadlineDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data?.error || (isAr ? 'تعذر إرسال الطلب.' : 'Failed to submit price offer request.'));
        return;
      }

      // Sync direct price offer to EEMP PostgreSQL API without blocking primary flow
      submitEempPriceOffer({
        company_name: companyName.trim() || data.customer?.companyName || 'Direct Client',
        contact_name: contactName.trim() || data.customer?.contactName || 'Client',
        email: email.trim() || data.customer?.email || 'client@marketing-ye.online',
        whatsapp: whatsapp.trim() || phone.trim() || whatsappNumber?.trim() || DEFAULT_EEMP_WHATSAPP,
        tenant_slug: effectiveTenantSlug,
        currency,
        notes: [
          projectTitle.trim(),
          budgetRange,
          deadlineDate,
          `One-Time: ${formatQuoteMoney(finalBreakdown.oneTimeSubtotalUsd, currency)} | Monthly: ${formatQuoteMoney(finalBreakdown.monthlyTotalUsd, currency)}/mo`,
          requirementsBrief.trim(),
        ]
          .filter(Boolean)
          .join(' | '),
      }).catch((err) => console.warn('EEMP offer sync skipped:', err));

      // If client attached brief PDFs/photos, post them directly into the Request In-App Chat
      if (briefAttachments.length > 0 && data.customer?.customerId && data.request?.requestId) {
        await fetch('/api/direct/chat/intake', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Slug': effectiveTenantSlug,
          },
          body: JSON.stringify({
            tenantSlug: effectiveTenantSlug,
            customerId: data.customer.customerId,
            requestId: data.request.requestId,
            messageText: isAr
              ? `مرفقات ملف المشروع لطلب عرض السعر ${data.request.requestId}`
              : `Brief attachments uploaded with price offer request ${data.request.requestId}`,
            attachments: briefAttachments,
          }),
        });
      }

      setReceipt(data);
      setActiveCustomer(data.customer);
      setChatRequestId(data.request.requestId);
      setLookupQuery(data.customer.customerId);
      setBriefAttachments([]);
      try {
        localStorage.setItem(storageKey, JSON.stringify({ customerId: data.customer.customerId }));
      } catch {
        // ignore
      }
      await runCustomerLookup(data.customer.customerId, true);
    } catch {
      setFormError(isAr ? 'حدث خطأ في الاتصال. حاول مرة أخرى.' : 'Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || STOREFRONT_CHAT_REQUIRES_LOGIN) return;
    if (!chatText.trim() && chatAttachments.length === 0) return;

    setChatSending(true);
    try {
      const res = await fetch('/api/direct/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-Slug': effectiveTenantSlug,
        },
        body: JSON.stringify({
          tenantSlug: effectiveTenantSlug,
          customerId: activeCustomer.customerId,
          requestId: chatScope === 'request_specific' ? chatRequestId : '',
          chatScope,
          senderRole: 'customer',
          senderName: activeCustomer.contactName,
          messageText: chatText.trim(),
          attachments: chatAttachments,
        }),
      });
      if (res.ok) {
        setChatText('');
        setChatAttachments([]);
        await loadChatMessages();
      }
    } finally {
      setChatSending(false);
    }
  };

  const handleProposalDecision = async (
    reqItem: DirectPriceRequestRecord,
    decision: 'accepted' | 'negotiating'
  ) => {
    const res = await fetch(`/api/direct/requests/${reqItem.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Slug': effectiveTenantSlug,
      },
      body: JSON.stringify({
        tenantSlug: effectiveTenantSlug,
        status: decision,
        customerDecisionNotes:
          decision === 'accepted'
            ? `Accepted by ${activeCustomer?.contactName || 'Direct Customer'} via Home Portal`
            : `Revision requested by ${activeCustomer?.contactName || 'Direct Customer'} via Home Portal`,
      }),
    });
    if (res.ok && activeCustomer) {
      await runCustomerLookup(activeCustomer.customerId, true);
    }
  };

  const handleCopy = (label: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedField(label);
    window.setTimeout(() => setCopiedField(null), 1600);
  };

  const startNewOfferSameCustomer = (cust: DirectCustomerRecord) => {
    setReceipt(null);
    setCustomerMode('returning');
    setExistingCustomerId(cust.customerId);
    setEmail(cust.email);
    setCompanyName(cust.companyName);
    setContactName(cust.contactName);
    setProjectTitle('');
    setRequirementsBrief('');
    setActiveTab('request_offer');
  };

  return (
    <section
      id={sectionId}
      className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-8"
    >
      {/* Header + Tool Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
            {scope === 'eemp'
              ? isAr
                ? 'طلب عرض سعر مباشر · حساب عميل مباشر لدى EEMP (بدون اشتراك SaaS)'
                : 'Direct Price Offer & Customer Account · No SaaS Subscription Required'
              : isAr
              ? `طلب عرض سعر مباشر · حساب عميل مباشر لدى ${tenantNameAr}`
              : `Direct Price Offer & Customer Account · Direct Client of ${tenantNameEn}`}
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            {scope === 'eemp'
              ? isAr
                ? 'اطلب عرض سعر لشركتك وأنشئ حسابك كعميل مباشر لدى EEMP'
                : 'Request a Marketing Price Offer & Activate Your Direct Customer Account'
              : isAr
              ? `اطلب عرض سعر مباشر وأنشئ حساب عميل لدى ${tenantNameAr}`
              : `Request a Direct Price Offer from ${tenantNameEn}`}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isAr
              ? `بمجرد تعبئة نموذج طلب عرض السعر وبيانات حساب العميل المباشر أدناه، يتم تسجيلك فوراً كعميل مباشر لدى ${entityName} برقم عميل دائم (CUS) مع متابعة العروض وتصدير PDF/Excel والدردشة المباشرة بالمرفقات.`
              : `Fill in your Direct Customer Account details and project scope below. You are registered immediately as a Direct Customer of ${entityName} with a permanent Customer ID, quotation PDF/Excel export, and direct in-app chat.`}
          </p>
        </div>

        {/* 3 Integrated Home Offer Tools Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl self-start lg:self-auto">
          {(
            [
              {
                id: 'request_offer',
                icon: FileText,
                en: 'Request Price Offer',
                ar: 'طلب عرض سعر + حساب عميل',
              },
              {
                id: 'my_account',
                icon: UserCheck,
                en: activeCustomer
                  ? `My Account (${customerRequests.length})`
                  : 'Track Account & Quotes',
                ar: activeCustomer
                  ? `حسابي وعروضي (${customerRequests.length})`
                  : 'متابعة حسابي والعروض',
              },
              {
                id: 'offer_chat',
                icon: MessageSquare,
                en: 'In-App Offer Chat',
                ar: 'الدردشة والمرفقات',
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-stone-950 shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? tab.ar : tab.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ====================================================================
          TAB 1: REQUEST FOR PRICE OFFER + DIRECT CUSTOMER ACCOUNT FORM
      ==================================================================== */}
      {activeTab === 'request_offer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Unified Form */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            {receipt ? (
              <div className="space-y-6">
                <div className="p-5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-6 h-6 text-teal-700 dark:text-teal-400 shrink-0" />
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {receipt.isReturningCustomer
                            ? isAr
                              ? `تم ربط طلب عرض السعر بحسابك المباشر لدى ${entityName}`
                              : `Price Offer Request Linked to Your ${entityName} Direct Account`
                            : isAr
                            ? `تم إنشاء حسابك كعميل مباشر لدى ${entityName} واستلام طلب عرض السعر`
                            : `Direct Customer Account Activated with ${entityName} & Request Logged`}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {receipt.customer.companyName} · {receipt.customer.contactName}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Issued Direct Customer Account & Request IDs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    {[
                      {
                        key: 'cid',
                        labelEn: 'Direct Customer ID',
                        labelAr: 'معرف العميل المباشر',
                        value: receipt.customer.customerId,
                      },
                      {
                        key: 'code',
                        labelEn: 'Account Access Code',
                        labelAr: 'كود الدخول والمتابعة',
                        value: receipt.customer.accessCode,
                      },
                      {
                        key: 'rid',
                        labelEn: 'Price Offer Request ID',
                        labelAr: 'رقم طلب عرض السعر',
                        value: receipt.request.requestId,
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            {isAr ? item.labelAr : item.labelEn}
                          </div>
                          <div className="text-xs font-bold font-mono-tabular text-teal-700 dark:text-teal-400 truncate">
                            {item.value}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.key, item.value)}
                          className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300"
                          title={isAr ? 'نسخ' : 'Copy'}
                        >
                          {copiedField === item.key ? (
                            <Check className="w-3.5 h-3.5 text-teal-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('offer_chat')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{isAr ? 'فتح الدردشة المباشرة للعرض' : 'Open In-App Offer Chat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('my_account')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>{isAr ? 'عرض حسابي ومتابعة العروض' : 'Track My Account & Quotes'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewOfferSameCustomer(receipt.customer)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {isAr
                        ? 'طلب عرض سعر جديد بنفس رقم العميل'
                        : 'Submit Another Request (Same Customer ID)'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitOffer} className="space-y-6">
                {/* Step 1: Direct Customer Account Mode */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-teal-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                        1
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {isAr
                          ? `بيانات حساب العميل المباشر (${entityName})`
                          : `Direct Customer Account (${entityName})`}
                      </h3>
                    </div>

                    <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => setCustomerMode('new')}
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          customerMode === 'new'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isAr ? 'عميل مباشر جديد' : 'New Direct Customer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomerMode('returning')}
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          customerMode === 'returning'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isAr ? 'لدي معرف عميل سابق' : 'Returning Customer ID'}
                      </button>
                    </div>
                  </div>

                  {formError && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
                      {formError}
                    </div>
                  )}

                  {customerMode === 'returning' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'معرف العميل المباشر (CUS-...)' : 'Direct Customer ID (CUS-...)'}
                        </label>
                        <input
                          type="text"
                          value={existingCustomerId}
                          onChange={(e) => setExistingCustomerId(e.target.value)}
                          placeholder="CUS-2026-0001"
                          className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'أو البريد الإلكتروني المسجل' : 'Or Registered Email'}
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="client@company.com"
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'اسم الشركة / العلامة التجارية *' : 'Company / Brand Name *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder={isAr ? 'مجموعة النور التجارية' : 'Al-Noor Commercial Group'}
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'اسم المسؤول الكامل *' : 'Full Contact Name *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder={isAr ? 'د. طارق المنصور' : 'Tariq Al-Mansoor'}
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'البريد الإلكتروني الرسمي *' : 'Work Email *'}
                        </label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@company.com"
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'رقم الجوال / واتساب' : 'Phone / WhatsApp'}
                        </label>
                        <input
                          type="tel"
                          value={whatsapp}
                          onChange={(e) => {
                            setWhatsapp(e.target.value);
                            setPhone(e.target.value);
                          }}
                          placeholder="+966 5X XXX XXXX"
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'القطاع / النشاط التجاري' : 'Industry / Sector'}
                        </label>
                        <input
                          type="text"
                          value={industry}
                          onChange={(e) => setIndustry(e.target.value)}
                          placeholder={isAr ? 'الرعاية الصحية / التجزئة / العقارات' : 'Healthcare / Retail / Real Estate'}
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'المدينة / الدولة' : 'City / Country'}
                        </label>
                        <input
                          type="text"
                          value={countryCity}
                          onChange={(e) => setCountryCity(e.target.value)}
                          placeholder={isAr ? 'الرياض · السعودية' : 'Riyadh · Saudi Arabia'}
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Price Offer Scope & Requirements */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="w-6 h-6 rounded-full bg-teal-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? 'تفاصيل طلب عرض السعر والخدمات المطلوبة' : 'Price Offer Scope & Marketing Services'}
                    </h3>
                  </div>

                  {/* Interactive Service Selector */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isAr ? 'اختر الخدمات المطلوبة في عرض السعر:' : 'Select Required Services:'}
                      </label>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAr
                          ? 'تُفصل تلقائياً بين الإعداد لمرة واحدة والاشتراك الشهري'
                          : 'Automatically split into One-Time Setup vs. Monthly Retainer'}
                      </span>
                    </div>

                    {quoteBreakdown.bundle360Active && (
                      <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 flex items-start gap-2.5 text-xs text-teal-900 dark:text-teal-200">
                        <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="font-semibold">
                            {isAr
                              ? `باقة التسويق المتكاملة 360 مفعّلة${quoteBreakdown.bundleDiscountPercent > 0 ? ` (توفير ${quoteBreakdown.bundleDiscountPercent}% · ${formatEstimate(quoteBreakdown.bundleDiscountUsd)}/شهرياً)` : ''}`
                              : `360° Integrated Marketing Package Active${quoteBreakdown.bundleDiscountPercent > 0 ? ` (Saves ${quoteBreakdown.bundleDiscountPercent}% · ${formatEstimate(quoteBreakdown.bundleDiscountUsd)}/mo)` : ''}`}
                          </p>
                          <p className="text-[11px] text-teal-800/90 dark:text-teal-300/90">
                            {isAr
                              ? 'تشمل إدارة السوشيال ميديا والمحتوى، وإدارة الحملات الإعلانية المدفوعة (لا تشمل ميزانية الإعلان)، وإنتاج الفيديو والريلز التجاري تلقائياً بقيمة 0$ إضافية دون ازدواجية تسعير. يمكنك إضافة خدمات الإعداد لمرة واحدة كإضافات اختيارية.'
                              : 'Already includes Social Media & Content Management, Paid Ads Management (ad spend excluded), and Commercial Video & Reels Production at $0 extra add-on—preventing double-counting. You can still add optional One-Time Setup services.'}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {quoteCatalog.map((svc) => {
                        const isIncludedBy360 =
                          quoteBreakdown.bundle360Active &&
                          (Boolean(svc.includedIn360) || CORE_INCLUDED_IN_360_IDS.has(svc.id));
                        const checked = selectedServices.includes(svc.id) || isIncludedBy360;
                        const isOneTime = svc.billingType === 'one_time';
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            disabled={isIncludedBy360}
                            onClick={() => toggleService(svc.id)}
                            className={`flex flex-col gap-1.5 px-3 py-2.5 rounded-xl border text-start transition-colors ${
                              isIncludedBy360
                                ? 'border-teal-300 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/25 text-teal-900 dark:text-teal-200 cursor-default'
                                : checked
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 w-full">
                              <span className="text-xs font-semibold leading-snug">
                                {isAr ? svc.ar : svc.en}
                              </span>
                              {isIncludedBy360 ? (
                                <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                              ) : checked ? (
                                <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-1.5 w-full">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  isOneTime
                                    ? 'bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                    : 'bg-teal-100/80 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                                }`}
                              >
                                {isOneTime
                                  ? isAr
                                    ? 'لمرة واحدة'
                                    : 'One-time'
                                  : isAr
                                  ? 'شهرياً'
                                  : 'Monthly'}
                              </span>

                              {isIncludedBy360 ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-mono-tabular">
                                  {isAr ? 'مشمول في 360° · 0$' : 'Included in 360° · $0'}
                                </span>
                              ) : (
                                <span className="text-[11px] font-mono-tabular font-bold text-slate-800 dark:text-slate-100">
                                  {formatEstimate(svc.unitUsd)}
                                  {!isOneTime ? (isAr ? '/ش' : '/mo') : ''}
                                  <span className="ms-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                    ({formatQuoteRange(svc.minUsd, svc.maxUsd, currency)})
                                  </span>
                                </span>
                              )}
                            </div>

                            {(svc.noteEn || svc.noteAr) && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                                {isAr ? svc.noteAr || svc.noteEn : svc.noteEn || svc.noteAr}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'عنوان المشروع / الحملة *' : 'Project / Campaign Title *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={projectTitle}
                        onChange={(e) => setProjectTitle(e.target.value)}
                        placeholder={
                          isAr
                            ? 'حملة إطلاق الهوية والمبيعات للربع الثاني 2026'
                            : 'Q2 Brand Launch & Lead Generation Campaign'
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'نطاق الميزانية التقديري' : 'Target Budget Range'}
                      </label>
                      <select
                        value={budgetRange}
                        onChange={(e) => setBudgetRange(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        {BUDGET_TIERS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {isAr ? b.ar : b.en}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'العملة' : 'Currency'}
                        </label>
                        <select
                          value={currency}
                          onChange={(e) => setCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                          className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        >
                          <option value="USD">USD</option>
                          <option value="SAR">SAR</option>
                          <option value="AED">AED</option>
                          <option value="YER">YER</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'تاريخ الإطلاق' : 'Target Date'}
                        </label>
                        <input
                          type="date"
                          value={deadlineDate}
                          onChange={(e) => setDeadlineDate(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'شرح المتطلبات والأهداف *' : 'Requirements Brief & Goals *'}
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={requirementsBrief}
                        onChange={(e) => setRequirementsBrief(e.target.value)}
                        placeholder={
                          isAr
                            ? 'اشرح أهدافك التسويقية، القنوات المستهدفة، والنتائج المطلوبة...'
                            : 'Describe your marketing goals, target audience, deliverables, and expected KPIs...'
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white resize-none"
                      />
                    </div>

                    {/* Optional Brief Attachments (PDF / Image / Camera) */}
                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={briefFileRef}
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) readFileAsAttachment(f, (att) => setBriefAttachments((p) => [...p, att]));
                            e.target.value = '';
                          }}
                        />
                        <input
                          ref={briefCameraRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) readFileAsAttachment(f, (att) => setBriefAttachments((p) => [...p, att]));
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => briefFileRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700"
                        >
                          <Paperclip className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>{isAr ? 'إرفاق PDF أو صورة' : 'Attach PDF / Image'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => briefCameraRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700"
                        >
                          <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>{isAr ? 'مسح بالكاميرا' : 'Camera Scan'}</span>
                        </button>
                      </div>

                      {briefAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {briefAttachments.map((att) => (
                            <span
                              key={att.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md border border-slate-200 dark:border-slate-700"
                            >
                              <span className="truncate max-w-[160px]">{att.name}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setBriefAttachments((prev) => prev.filter((x) => x.id !== att.id))
                                }
                                className="text-slate-400 hover:text-red-500"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr
                      ? `يُنشئ حساب عميل مباشر فوري لدى ${entityName} مع رقم تتبع دائم.`
                      : `Creates an instant Direct Customer Account with ${entityName} and permanent tracking ID.`}
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-6 py-3 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-xl transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {submitting
                        ? isAr
                          ? 'جاري تسجيل الحساب وإرسال الطلب...'
                          : 'Activating Account & Submitting...'
                        : isAr
                        ? 'تسجيل العميل المباشر وإرسال طلب عرض السعر'
                        : 'Register Direct Account & Request Price Offer'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right Rail: Interactive Scope & Price Estimator Tool */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-slate-900 text-white border border-slate-800 rounded-2xl p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-teal-400 uppercase tracking-wide">
                    {isAr ? 'حاسبة تقدير عرض السعر الفورية' : 'Instant Scope & Quote Estimator'}
                  </p>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono-tabular text-slate-300">
                    {currency}
                  </span>
                </div>

                {/* Split Totals: One-Time Setup vs. Monthly Retainer */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 space-y-0.5">
                    <div className="text-[10px] font-semibold text-amber-300 uppercase">
                      {isAr ? 'إعداد لمرة واحدة' : 'One-Time Setup'}
                    </div>
                    <div className="text-base font-bold font-mono-tabular text-white">
                      {formatEstimate(quoteBreakdown.oneTimeSubtotalUsd)}
                    </div>
                    {quoteBreakdown.oneTimeSubtotalUsd > 0 && (
                      <div className="text-[10px] font-mono-tabular text-slate-400">
                        {formatQuoteRange(quoteBreakdown.oneTimeMinUsd, quoteBreakdown.oneTimeMaxUsd, currency)}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 space-y-0.5">
                    <div className="text-[10px] font-semibold text-teal-300 uppercase">
                      {isAr ? 'اشتراك شهري' : 'Monthly Retainer'}
                    </div>
                    <div className="text-base font-bold font-mono-tabular text-white">
                      {formatEstimate(quoteBreakdown.monthlyTotalUsd)}
                      <span className="text-[11px] font-normal text-slate-400">
                        {isAr ? '/ش' : '/mo'}
                      </span>
                    </div>
                    {quoteBreakdown.monthlyTotalUsd > 0 && (
                      <div className="text-[10px] font-mono-tabular text-slate-400">
                        {formatQuoteRange(quoteBreakdown.monthlyMinUsd, quoteBreakdown.monthlyMaxUsd, currency)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Combined First-Month Total */}
                <div className="p-3 rounded-xl bg-teal-950/60 border border-teal-800/70 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-teal-200">
                      {isAr ? 'إجمالي الشهر الأول التقديري' : 'Combined First-Month Total'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {isAr
                        ? 'الإعداد لمرة واحدة + الاشتراك الشهري للشهر الأول'
                        : 'One-time setup + Month 1 retainer'}
                    </div>
                  </div>
                  <div className="text-lg font-bold font-mono-tabular text-teal-300">
                    {formatEstimate(quoteBreakdown.firstMonthTotalUsd)}
                  </div>
                </div>
              </div>

              {/* Itemized Selected Services Breakdown */}
              <div className="space-y-2.5 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-200">
                    {isAr ? 'تفصيل الخدمات المختارة:' : 'Itemized Scope Breakdown:'}
                  </p>
                  <span className="text-[10px] text-slate-400">
                    {quoteBreakdown.items.length} {isAr ? 'عناصر' : 'items'}
                  </span>
                </div>

                {quoteBreakdown.items.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isAr
                      ? 'اختر خدمة واحدة على الأقل لعرض التفصيل التقديري للأسعار.'
                      : 'Select at least one service to see the itemized estimate.'}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {quoteBreakdown.items.map((item) => {
                      const isOneTime = item.billingType === 'one_time';
                      return (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-2 text-xs pb-2 border-b border-slate-800/80 last:border-b-0 last:pb-0"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-medium text-slate-100 leading-snug">
                              {isAr ? item.ar : item.en}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                                  isOneTime
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-teal-500/20 text-teal-300'
                                }`}
                              >
                                {isOneTime
                                  ? isAr
                                    ? 'لمرة واحدة'
                                    : 'One-time'
                                  : isAr
                                  ? 'شهرياً'
                                  : 'Monthly'}
                              </span>
                              {item.includedIn360 && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/20 text-emerald-300">
                                  <Lock className="w-2.5 h-2.5" />
                                  {isAr ? 'مشمول في 360°' : 'Included in 360°'}
                                </span>
                              )}
                            </div>
                            {(item.noteEn || item.noteAr) && !item.isBundle360 && (
                              <div className="text-[10px] text-slate-400">
                                {isAr ? item.noteAr || item.noteEn : item.noteEn || item.noteAr}
                              </div>
                            )}
                          </div>
                          <div className="text-end shrink-0 font-mono-tabular">
                            {item.includedIn360 ? (
                              <span className="text-emerald-400 font-semibold">
                                {formatEstimate(0)}
                              </span>
                            ) : (
                              <>
                                <div className="font-semibold text-white">
                                  {formatEstimate(item.effectiveUsd)}
                                  {!isOneTime ? (isAr ? '/ش' : '/mo') : ''}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {formatQuoteRange(item.minUsd, item.maxUsd, currency)}
                                </div>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Subtotal & 360° Bundle Discount Summary */}
                {quoteBreakdown.items.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>{isAr ? 'المجموع الفرعي قبل الخصم' : 'Subtotal (before discount)'}</span>
                      <span className="font-mono-tabular">
                        {formatEstimate(quoteBreakdown.subtotalBeforeDiscountUsd)}
                      </span>
                    </div>
                    {quoteBreakdown.bundle360Active && quoteBreakdown.bundleDiscountUsd > 0 && (
                      <div className="flex items-center justify-between text-emerald-400 font-semibold">
                        <span>
                          {isAr
                            ? `خصم باقة 360° (${quoteBreakdown.bundleDiscountPercent}%)`
                            : `360° Bundle Discount (${quoteBreakdown.bundleDiscountPercent}%)`}
                        </span>
                        <span className="font-mono-tabular">
                          -{formatEstimate(quoteBreakdown.bundleDiscountUsd)}
                          {isAr ? '/ش' : '/mo'}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start gap-1.5 pt-1 text-[10px] text-slate-400">
                      <Info className="w-3 h-3 shrink-0 mt-0.5 text-teal-400" />
                      <span>
                        {quoteBreakdown.pricingSource === 'default_ranges'
                          ? isAr
                            ? 'تقديرات استرشادية قابلة للتعديل في العرض الرسمي. إدارة الإعلانات لا تشمل ميزانية الإنفاق الإعلاني.'
                            : 'Indicative SME ranges refined in your official proposal. Paid ads management excludes ad spend.'
                          : isAr
                          ? `محدّث بباقات أسعار ${entityName} المعتمدة. إدارة الإعلانات لا تشمل ميزانية الإنفاق الإعلاني.`
                          : `Synced with ${entityName} live service rates. Paid ads management excludes ad spend.`}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <p className="text-xs font-semibold text-slate-200">
                  {isAr ? 'مزايا حساب العميل المباشر:' : 'Included with Your Direct Customer Account:'}
                </p>
                <ul className="space-y-2 text-xs text-slate-300">
                  {(isAr
                    ? [
                        `تسجيل فوري كعميل مباشر لدى ${entityName} بدون اشتراك SaaS`,
                        'معرف عميل دائم (CUS) وكود دخول لمتابعة كل عروضك',
                        'تقديم عدة طلبات عروض أسعار تحت نفس رقم العميل',
                        'دردشة مباشرة لكل طلب عرض سعر مع PDF والصور والكاميرا',
                        'تصدير العروض الرسمية بصيغ PDF و Excel وموافقة فورية',
                      ]
                    : [
                        `Instant Direct Customer Account with ${entityName} (no SaaS required)`,
                        'Permanent Customer ID (CUS) & Access Code to track all quotes',
                        'Submit multiple price offer requests under the same Customer ID',
                        'Dedicated In-App Chat per request with PDF, photo & camera upload',
                        'Branded PDF & Excel quotation exports with 1-click approval',
                      ]
                  ).map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {(contactEmail || whatsappNumber) && (
                <div className="pt-3 border-t border-slate-800 space-y-1 text-xs text-slate-400 font-mono-tabular">
                  {contactEmail && <p>{contactEmail}</p>}
                  {whatsappNumber && <p>{whatsappNumber}</p>}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ====================================================================
          TAB 2: TRACK MY DIRECT CUSTOMER ACCOUNT & PROPOSALS
      ==================================================================== */}
      {activeTab === 'my_account' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCustomerLookup(lookupQuery);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder={
                  isAr
                    ? 'أدخل معرف العميل (CUS-2026-...) أو كود الدخول أو البريد الإلكتروني'
                    : 'Enter Direct Customer ID (CUS-2026-...), Access Code, or Email'
                }
                className="w-full ps-10 pe-3 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={lookupLoading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {lookupLoading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'فتح حسابي المباشر' : 'Access Direct Account'}</span>
            </button>
          </form>

          {lookupError && (
            <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 rounded-lg">
              {lookupError}
            </p>
          )}

          {activeCustomer ? (
            <div className="space-y-5">
              {/* Customer Profile Summary */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-700 text-white font-bold text-sm inline-flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {activeCustomer.companyName}
                      </h4>
                      <span className="px-2 py-0.5 text-[10px] font-mono-tabular font-semibold bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 rounded">
                        {activeCustomer.customerId}
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-medium bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">
                        {activeCustomer.tenantName || entityName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeCustomer.contactName} · {activeCustomer.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startNewOfferSameCustomer(activeCustomer)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'طلب عرض سعر جديد' : 'New Price Offer Request'}</span>
                </button>
              </div>

              {/* Requests & Quotations List */}
              <div className="space-y-3">
                {customerRequests.map((reqItem) => (
                  <div
                    key={reqItem.requestId}
                    className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono-tabular font-bold text-teal-700 dark:text-teal-400">
                            {reqItem.requestId}
                          </span>
                          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {reqItem.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                          {reqItem.projectTitle}
                        </h5>
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                        {reqItem.proposalTotal > 0
                          ? `${reqItem.currency} ${reqItem.proposalTotal.toLocaleString('en-US')}`
                          : reqItem.budgetRange}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {reqItem.requirementsBrief}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setChatRequestId(reqItem.requestId);
                          setChatScope('request_specific');
                          setActiveTab('offer_chat');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{isAr ? 'دردشة الطلب' : 'Offer Chat'}</span>
                      </button>

                      {reqItem.proposalId && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              exportDirectProposalPdf(reqItem, activeCustomer)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                          >
                            <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportDirectProposalExcel(reqItem, activeCustomer)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            <span>Excel</span>
                          </button>
                          {reqItem.status !== 'accepted' && (
                            <button
                              type="button"
                              onClick={() => void handleProposalDecision(reqItem, 'accepted')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 border border-teal-600/50 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-lg"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{isAr ? 'اعتماد العرض' : 'Accept Offer'}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <Hash className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {isAr
                  ? 'ابحث بمعرف العميل المباشر أو البريد لعرض طلباتك وعروض الأسعار'
                  : 'Enter your Direct Customer ID, Access Code, or Email to view your offers'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'ليس لديك حساب مباشر بعد؟ انتقل إلى تبويب «طلب عرض سعر» لإنشاء حسابك فوراً.'
                  : 'New here? Switch to "Request Price Offer" to create your Direct Customer Account instantly.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 3: IN-APP OFFER CHAT (PDF / PHOTO / CAMERA)
      ==================================================================== */}
      {activeTab === 'offer_chat' && STOREFRONT_CHAT_REQUIRES_LOGIN && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3"
        >
          <MessageSquare className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {isAr
              ? 'محادثات الطلبات محمية — سجّل الدخول إلى بوابة العميل لمتابعة محادثتك مع الوكالة.'
              : 'Request chats are private — sign in to the client portal to continue your conversation with the agency.'}
          </p>
          <a
            href="/client/portal"
            className="inline-flex px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            {isAr ? 'فتح بوابة العميل' : 'Open client portal'}
          </a>
        </div>
      )}
      {activeTab === 'offer_chat' && !STOREFRONT_CHAT_REQUIRES_LOGIN && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          {!activeCustomer ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
              <MessageSquare className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {isAr
                  ? 'أنشئ طلب عرض سعر أو أدخل معرف العميل المباشر لبدء الدردشة'
                  : 'Submit a Price Offer Request or Look Up Your Direct Customer ID to Chat'}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('request_offer')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  {isAr ? 'طلب عرض سعر جديد' : 'Request Price Offer'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('my_account')}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  {isAr ? 'دخول بمعرف العميل' : 'Look Up Customer ID'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAr
                      ? `الدردشة المباشرة مع فريق ${entityName}`
                      : `Direct In-App Chat with ${entityName}`}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {activeCustomer.customerId} · {activeCustomer.companyName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={chatScope === 'customer_general' ? '__general__' : chatRequestId}
                    onChange={(e) => {
                      if (e.target.value === '__general__') {
                        setChatScope('customer_general');
                      } else {
                        setChatScope('request_specific');
                        setChatRequestId(e.target.value);
                      }
                    }}
                    className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value="__general__">
                      {isAr ? 'قناة العميل العامة' : 'General Customer Channel'}
                    </option>
                    {customerRequests.map((r) => (
                      <option key={r.requestId} value={r.requestId}>
                        {r.requestId} — {r.projectTitle.slice(0, 36)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadChatMessages()}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={isAr ? 'تحديث' : 'Refresh'}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${chatLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Messages Feed */}
              <div className="max-h-[340px] overflow-y-auto space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                    {isAr
                      ? 'لا توجد رسائل بعد في هذه المحادثة. أرسل استفسارك أو أرفق ملف PDF/صورة.'
                      : 'No messages yet in this thread. Send a message or attach a PDF/photo below.'}
                  </p>
                ) : (
                  chatMessages.map((msg) => {
                    const isCustomer = msg.senderRole === 'customer';
                    return (
                      <div
                        key={msg.messageId}
                        className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs space-y-1.5 ${
                            isCustomer
                              ? 'bg-teal-700 text-white'
                              : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="text-[10px] opacity-75 font-semibold">
                            {msg.senderName}
                          </div>
                          {msg.messageText && <p className="leading-relaxed">{msg.messageText}</p>}
                          {msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {msg.attachments.map((att) =>
                                att.mimeType.startsWith('image/') ? (
                                  <img
                                    key={att.id}
                                    src={att.dataUrl}
                                    alt={att.name}
                                    className="w-28 h-20 object-cover rounded-lg border border-white/20"
                                  />
                                ) : (
                                  <a
                                    key={att.id}
                                    href={att.dataUrl}
                                    download={att.name}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-black/15 hover:bg-black/25"
                                  >
                                    <FileText className="w-3 h-3" />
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
              <form onSubmit={handleSendChatMessage} className="space-y-2.5">
                {chatAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {chatAttachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md border border-slate-200 dark:border-slate-700"
                      >
                        <span className="truncate max-w-[160px]">{att.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setChatAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    ref={chatFileRef}
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFileAsAttachment(f, (att) => setChatAttachments((p) => [...p, att]));
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={chatCameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFileAsAttachment(f, (att) => setChatAttachments((p) => [...p, att]));
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => chatFileRef.current?.click()}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={isAr ? 'إرفاق PDF أو صورة' : 'Attach PDF or image'}
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => chatCameraRef.current?.click()}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={isAr ? 'التقاط بالكاميرا' : 'Camera capture'}
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      isAr
                        ? 'اكتب رسالتك لفريق عروض الأسعار...'
                        : 'Write a message to the proposals team...'
                    }
                    className="flex-1 px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={chatSending}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إرسال' : 'Send'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </section>
  );
};
