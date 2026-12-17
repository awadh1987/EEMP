import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Globe,
  Landmark,
  Layers,
  Loader2,
  Receipt,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { CURRENCY_RATES } from '../data/landingDefaults';
import { ONE_TIME_PACKAGE_CATALOG } from '../data/commerceCatalog';
import type {
  CommerceAndAccountingSnapshot,
  ConciergeActionTarget,
  EngagementModel,
  OneTimeClientProject,
  PaymentMethodId,
} from '../types/enterpriseOps';
import type { ClientAccountTier, PortalRegisteredUser, SalesTierPackage } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';

interface CommerceRegistrationHubProps {
  uiLang: UiLanguage;
  snapshot: CommerceAndAccountingSnapshot;
  salesTiers: SalesTierPackage[];
  initialModel?: EngagementModel;
  onSnapshotUpdated: (next: CommerceAndAccountingSnapshot) => void;
  onProvisionedComplete: (result: {
    tenantSlug: string;
    companyName: string;
    subdomain: string;
    engagementModel: EngagementModel;
    portalAuth?: { token: string; user: PortalRegisteredUser } | null;
  }) => void;
  onNavigateView: (target: ConciergeActionTarget) => void;
}

export const CommerceRegistrationHub: React.FC<CommerceRegistrationHubProps> = ({
  uiLang,
  snapshot,
  salesTiers,
  initialModel = 'saas',
  onSnapshotUpdated,
  onProvisionedComplete,
  onNavigateView,
}) => {
  const isAr = uiLang === 'ar';
  const [activeTab, setActiveTab] = useState<'register' | 'one_time_board' | 'saas_board'>('register');

  // Step 1: Dual Model Selection (SaaS Subscription vs. One-Time Client Project)
  const [engagementModel, setEngagementModel] = useState<EngagementModel>(initialModel);
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>('USD');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [selectedTierKey, setSelectedTierKey] = useState<ClientAccountTier>('growth');
  const [selectedOneTimeId, setSelectedOneTimeId] = useState<string>(ONE_TIME_PACKAGE_CATALOG[1].id);
  const [customProjectTitle, setCustomProjectTitle] = useState('');
  const [customProjectBudgetUsd, setCustomProjectBudgetUsd] = useState(1600);
  const [payDepositOnly, setPayDepositOnly] = useState(false);

  // Step 2: Organization, Subdomain & Self-Registration Account
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [city, setCity] = useState('');
  const [password, setPassword] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState(
    'What is the name of your first company or city?'
  );
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [subdomainSlug, setSubdomainSlug] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [subdomainStatus, setSubdomainStatus] = useState<{
    checked: string;
    available: boolean;
    hostname: string;
    reason: string;
  } | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);

  // Step 3: Payment Method & Tax
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('card_gateway');
  const [paymentReference, setPaymentReference] = useState('');
  const [applyTax, setApplyTax] = useState(false);

  // Submission & Confirmation
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptResult, setReceiptResult] = useState<{
    invoiceNumber: string;
    subdomain: string;
    totalUsd: number;
    paidUsd: number;
    engagementModel: EngagementModel;
    companyName: string;
    code: string;
  } | null>(null);

  const [updatingProjectId, setUpdatingProjectId] = useState<string | null>(null);

  const formatMoney = (usd: number) => {
    const { symbol, rate } = CURRENCY_RATES[currency];
    const converted = Math.round(usd * rate);
    return `${symbol}${converted.toLocaleString()}`;
  };

  const selectedTier = useMemo(
    () => salesTiers.find((t) => t.tierKey === selectedTierKey) || salesTiers[1] || salesTiers[0],
    [salesTiers, selectedTierKey]
  );

  const selectedOneTimePkg = useMemo(
    () => ONE_TIME_PACKAGE_CATALOG.find((p) => p.id === selectedOneTimeId) || null,
    [selectedOneTimeId]
  );

  const subtotalUsd = useMemo(() => {
    if (engagementModel === 'saas') {
      const base = selectedTier?.monthlyPriceUsd || 1450;
      return billingCycle === 'annual' ? Math.round(base * 12 * 0.8) : base;
    }
    if (selectedOneTimeId === 'custom') {
      return Math.max(150, Number(customProjectBudgetUsd) || 1500);
    }
    return selectedOneTimePkg?.priceUsd || 1850;
  }, [
    engagementModel,
    selectedTier,
    billingCycle,
    selectedOneTimeId,
    customProjectBudgetUsd,
    selectedOneTimePkg,
  ]);

  const taxRate = applyTax ? snapshot.defaultTaxRatePercent : 0;
  const taxUsd = Math.round((subtotalUsd * taxRate) / 100);
  const totalUsd = subtotalUsd + taxUsd;
  const depositPercent =
    engagementModel === 'one_time'
      ? selectedOneTimePkg?.depositPercent ?? 50
      : 100;
  const dueNowUsd =
    paymentMethod === 'corporate_po'
      ? 0
      : engagementModel === 'one_time' && payDepositOnly && depositPercent < 100
      ? Math.round((totalUsd * depositPercent) / 100)
      : totalUsd;

  const normalizedSlugPreview = useMemo(() => {
    const raw = (subdomainSlug || companyName || 'your-brand')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    return raw || 'your-brand';
  }, [subdomainSlug, companyName]);

  const handleCheckSubdomain = async () => {
    setCheckingSlug(true);
    try {
      const res = await fetch(
        `/api/commerce/check-subdomain?slug=${encodeURIComponent(normalizedSlugPreview)}`
      );
      const data = await res.json();
      setSubdomainStatus({
        checked: normalizedSlugPreview,
        available: Boolean(data.available),
        hostname: data.hostname || `${normalizedSlugPreview}.${snapshot.rootDomain}`,
        reason: data.reason || '',
      });
    } finally {
      setCheckingSlug(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/commerce/self-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engagementModel,
          tierKey: selectedTierKey,
          billingCycle,
          oneTimePackageId: selectedOneTimeId === 'custom' ? 'custom' : selectedOneTimeId,
          customProjectTitle,
          customProjectBudgetUsd,
          payDepositOnly,
          currency,
          applyTax,
          paymentMethod,
          paymentReference,
          fullName,
          companyName,
          email,
          whatsapp,
          city,
          password,
          securityQuestion,
          securityAnswer,
          preferredLang: uiLang,
          subdomainSlug: normalizedSlugPreview,
          customDomain,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Self-registration failed.');
      }

      onSnapshotUpdated(data.snapshot);
      onProvisionedComplete({
        tenantSlug: data.tenantSlug,
        companyName,
        subdomain: data.subdomain,
        engagementModel,
        portalAuth: data.portalAuth,
      });

      setReceiptResult({
        invoiceNumber: data.invoice.invoiceNumber,
        subdomain: data.subdomain,
        totalUsd: data.invoice.totalUsd,
        paidUsd: data.invoice.paidUsd,
        engagementModel,
        companyName,
        code: data.subscription?.subscriptionCode || data.oneTimeProject?.projectCode || 'EEMP-ACTIVE',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleMilestone = async (
    project: OneTimeClientProject,
    milestoneId: string,
    nextStatus: 'pending' | 'in_progress' | 'completed'
  ) => {
    setUpdatingProjectId(project.id);
    try {
      const res = await fetch(`/api/commerce/one-time-projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ milestoneId, milestoneStatus: nextStatus }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onSnapshotUpdated(data.snapshot);
      }
    } finally {
      setUpdatingProjectId(null);
    }
  };

  const handleUpdateProjectStatus = async (
    project: OneTimeClientProject,
    status: OneTimeClientProject['status']
  ) => {
    setUpdatingProjectId(project.id);
    try {
      const res = await fetch(`/api/commerce/one-time-projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onSnapshotUpdated(data.snapshot);
      }
    } finally {
      setUpdatingProjectId(null);
    }
  };

  const totalMrrUsd = snapshot.subscriptions
    .filter((s) => s.status === 'active')
    .reduce((sum, s) => sum + s.mrrUsd, 0);
  const totalOneTimeUsd = snapshot.oneTimeProjects.reduce((sum, p) => sum + p.totalUsd, 0);

  return (
    <div className="space-y-6">
      {/* Top Executive Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr
                ? 'محرك التسجيل الذاتي · اشتراكات SaaS + نظام عميل المرة الواحدة · الدفع والترحيل المحاسبي'
                : 'Unified Self-Registration · Dual SaaS + One-Time Client System · Instant Billing & Ledger'}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              {isAr
                ? 'التسجيل الذاتي، باقات SaaS ومشاريع المرة الواحدة، وبوابات الدفع'
                : 'Self-Registration, SaaS & One-Time Client Commerce Engine'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as typeof currency)}
              aria-label="Currency"
              className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="USD">USD ($)</option>
              <option value="SAR">SAR (ر.س)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="YER">YER (ر.ي)</option>
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'register', en: 'Self-Registration & Checkout', ar: 'التسجيل الذاتي والدفع' },
                  {
                    id: 'one_time_board',
                    en: `One-Time Projects (${snapshot.oneTimeProjects.length})`,
                    ar: `مشاريع المرة الواحدة (${snapshot.oneTimeProjects.length})`,
                  },
                  {
                    id: 'saas_board',
                    en: `SaaS Tenants (${snapshot.subscriptions.length})`,
                    ar: `اشتراكات SaaS (${snapshot.subscriptions.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dual-Model KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'إيرادات SaaS الشهرية (MRR)' : 'Active SaaS MRR'}</p>
            <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {formatMoney(totalMrrUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'عقود المرة الواحدة' : 'One-Time Client Volume'}</p>
            <p className="text-lg font-bold font-mono-tabular text-teal-700 dark:text-teal-300">
              {formatMoney(totalOneTimeUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'طرق الدفع النشطة' : 'Enabled Payment Rails'}</p>
            <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {snapshot.paymentMethods.filter((p) => p.enabled).length} / {snapshot.paymentMethods.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'النطاق الجذري للتفعيل' : 'Auto-Subdomain Root'}</p>
            <p className="text-sm font-bold font-mono text-slate-900 dark:text-slate-100 truncate mt-0.5">
              *.{snapshot.rootDomain}
            </p>
          </div>
        </div>
      </div>

      {/* TAB 1: UNIFIED SELF-REGISTRATION & CHECKOUT ENGINE */}
      {activeTab === 'register' && (
        <>
          {receiptResult ? (
            <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 rounded-xl p-8 max-w-3xl mx-auto space-y-6">
              <div className="flex items-start gap-4">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {isAr
                      ? 'تم التسجيل والتفعيل والترحيل المحاسبي بنجاح'
                      : 'Provisioning, Account, Subdomain & Ledger Complete'}
                  </p>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    {isAr
                      ? `مرحباً بك ${receiptResult.companyName} في استوديو EEMP`
                      : `Welcome aboard, ${receiptResult.companyName}`}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {isAr
                      ? 'تم إنشاء حساب بوابة العملاء، وحجز شجرة النطاقات الفرعية، وإصدار الفاتورة الضريبية، وترحيل قيد مزدوج متوازن في دفتر الأستاذ تلقائياً.'
                      : 'Your Client Portal account, 5-node subdomain tree, numbered tax invoice, and balanced double-entry accounting journal have all been provisioned automatically.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500">{isAr ? 'المرجع / العقد' : 'Subscription / Project Code'}</span>
                  <p className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {receiptResult.code}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{isAr ? 'النطاق الفرعي المفعّل' : 'Provisioned Subdomain'}</span>
                  <p className="font-mono font-bold text-teal-700 dark:text-teal-300 mt-0.5">
                    https://{receiptResult.subdomain}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{isAr ? 'رقم الفاتورة الضريبية' : 'Tax Invoice Number'}</span>
                  <p className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {receiptResult.invoiceNumber}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{isAr ? 'المدفوع / الإجمالي' : 'Settled / Total'}</span>
                  <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatMoney(receiptResult.paidUsd)} / {formatMoney(receiptResult.totalUsd)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateView('domains')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{isAr ? 'عرض شجرة النطاقات' : 'Inspect Domain Tree'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateView('accounting')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>{isAr ? 'عرض الفاتورة والقيد المحاسبي' : 'View Invoice & Ledger'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptResult(null);
                    setActiveTab(
                      receiptResult.engagementModel === 'one_time' ? 'one_time_board' : 'saas_board'
                    );
                  }}
                  className="px-4 py-2.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline"
                >
                  {isAr ? 'متابعة إدارة العقد' : 'Open Contract Board'}
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleCompleteRegistration}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Left 8 Columns: 3 Clear Steps */}
              <div className="lg:col-span-8 space-y-6">
                {/* STEP 1: Choose Dual Business Model (SaaS vs One-Time Client System) */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                        {isAr ? '01. اختيار نموذج التعاقد' : '01. Choose Engagement Model'}
                      </p>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {isAr
                          ? 'اشتراك SaaS متعدد المنشآت أم مشروع عميل لمرة واحدة؟'
                          : 'Recurring Multi-Tenant SaaS or Fixed-Scope One-Time Client Project?'}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
                      <button
                        type="button"
                        onClick={() => setEngagementModel('saas')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          engagementModel === 'saas'
                            ? 'bg-slate-900 dark:bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>{isAr ? 'نظام SaaS' : 'SaaS Subscription'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEngagementModel('one_time')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          engagementModel === 'one_time'
                            ? 'bg-slate-900 dark:bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Briefcase className="w-3.5 h-3.5" />
                        <span>{isAr ? 'عميل لمرة واحدة' : 'One-Time Client'}</span>
                      </button>
                    </div>
                  </div>

                  {engagementModel === 'saas' ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          {isAr ? 'دورة الفوترة لاشتراك SaaS' : 'SaaS Billing Cadence'}
                        </span>
                        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                          <button
                            type="button"
                            onClick={() => setBillingCycle('monthly')}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                              billingCycle === 'monthly'
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100'
                                : 'text-slate-500'
                            }`}
                          >
                            {isAr ? 'شهري' : 'Monthly'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBillingCycle('annual')}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                              billingCycle === 'annual'
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100'
                                : 'text-slate-500'
                            }`}
                          >
                            {isAr ? 'سنوي (خصم 20%)' : 'Annual (Save 20%)'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {salesTiers.map((tier) => {
                          const active = selectedTierKey === tier.tierKey;
                          const displayPrice =
                            billingCycle === 'annual'
                              ? Math.round(tier.monthlyPriceUsd * 0.8)
                              : tier.monthlyPriceUsd;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => setSelectedTierKey(tier.tierKey)}
                              className={`text-start p-4 rounded-xl border transition-colors space-y-2 ${
                                active
                                  ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {isAr ? tier.nameAr : tier.nameEn}
                                </span>
                                {active && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                              </div>
                              <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
                                {formatMoney(displayPrice)}
                                <span className="text-[11px] font-normal text-slate-500">
                                  /{isAr ? 'شهرياً' : 'mo'}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {tier.limits.tenants} · {tier.limits.aiCreditsPerMonth}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {ONE_TIME_PACKAGE_CATALOG.map((pkg) => {
                          const active = selectedOneTimeId === pkg.id;
                          return (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => setSelectedOneTimeId(pkg.id)}
                              className={`text-start p-4 rounded-xl border transition-colors space-y-2 ${
                                active
                                  ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-[11px] font-mono text-teal-700 dark:text-teal-300">
                                    {pkg.code} · {pkg.deliveryDays} {isAr ? 'أيام' : 'days'}
                                  </p>
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                                    {isAr ? pkg.nameAr : pkg.nameEn}
                                  </p>
                                </div>
                                <span className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-50 shrink-0">
                                  {formatMoney(pkg.priceUsd)}
                                </span>
                              </div>
                              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                                {(isAr ? pkg.deliverablesAr : pkg.deliverablesEn)
                                  .slice(0, 2)
                                  .map((d, i) => (
                                    <li key={i} className="truncate">
                                      • {d}
                                    </li>
                                  ))}
                              </ul>
                            </button>
                          );
                        })}
                      </div>

                      {/* Custom One-Time Quote Option + Deposit Split */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setSelectedOneTimeId('custom')}
                          className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                            selectedOneTimeId === 'custom'
                              ? 'bg-slate-900 dark:bg-teal-700 text-white border-transparent'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {isAr ? '+ مشروع مخصص بميزانية محددة' : '+ Custom Scoped One-Time Project'}
                        </button>

                        {depositPercent < 100 && (
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={payDepositOnly}
                              onChange={(e) => setPayDepositOnly(e.target.checked)}
                              className="rounded border-slate-300 text-teal-700"
                            />
                            <span>
                              {isAr
                                ? `دفع دفعة مقدمة (${depositPercent}%) الآن والباقي عند التسليم`
                                : `Pay ${depositPercent}% upfront deposit now, balance on delivery`}
                            </span>
                          </label>
                        )}
                      </div>

                      {selectedOneTimeId === 'custom' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                              {isAr ? 'عنوان المشروع المخصص' : 'Custom Project Scope Title'}
                            </label>
                            <input
                              type="text"
                              value={customProjectTitle}
                              onChange={(e) => setCustomProjectTitle(e.target.value)}
                              placeholder={
                                isAr
                                  ? 'إعادة بناء الهوية وحملة الربع الأول'
                                  : 'Q1 Rebrand & Bilingual Launch Assets'
                              }
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                              {isAr ? 'الميزانية (USD)' : 'Fixed Fee (USD)'}
                            </label>
                            <input
                              type="number"
                              min={150}
                              max={250000}
                              value={customProjectBudgetUsd}
                              onChange={(e) => setCustomProjectBudgetUsd(Number(e.target.value))}
                              className="w-full px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* STEP 2: Self-Registration Credentials & Instant Subdomain Reservation */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                      {isAr
                        ? '02. التسجيل الذاتي وحجز النطاق الفرعي'
                        : '02. Account Self-Registration & Subdomain Reservation'}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {isAr
                        ? 'بيانات الحساب ومساحة المنشأة الخاصة بك'
                        : 'Owner Credentials & Dedicated Tenant Subdomain'}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'الاسم الكامل *' : 'Full Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isAr ? 'أحمد السالم' : 'Layla Al-Rashid'}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'اسم الشركة أو العلامة التجارية *' : 'Company / Brand Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder={isAr ? 'شركة أفق للتجارة' : 'Horizon Commerce Group'}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                        placeholder="owner@company.com"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'كلمة المرور (8 أحرف + رقم) *' : 'Account Password (8+ chars & number) *'}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'رقم واتساب' : 'WhatsApp Number'}
                      </label>
                      <input
                        type="text"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="+966 5X XXX XXXX"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'المدينة / الدولة' : 'City / Market'}
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={isAr ? 'الرياض / صنعاء / دبي' : 'Riyadh / Sanaa / Dubai'}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'سؤال الاسترداد الذاتي لكلمة المرور' : 'Self-Reset Security Question'}
                      </label>
                      <input
                        type="text"
                        value={securityQuestion}
                        onChange={(e) => setSecurityQuestion(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'إجابة الأمان *' : 'Security Answer *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={securityAnswer}
                        onChange={(e) => setSecurityAnswer(e.target.value)}
                        placeholder={isAr ? 'إجابة سرية لاستعادة الحساب' : 'Secret recovery answer'}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Live Subdomain Reservation */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'النطاق الفرعي المحجوز في EEMP' : 'Instant EEMP Subdomain'}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <div className="flex-1 flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                          <input
                            type="text"
                            value={subdomainSlug}
                            onChange={(e) => setSubdomainSlug(e.target.value)}
                            placeholder={normalizedSlugPreview}
                            className="w-full px-3 py-2 text-xs font-mono bg-transparent focus:outline-none"
                          />
                          <span className="px-2.5 text-[11px] font-mono text-slate-500 border-s border-slate-200 dark:border-slate-700 whitespace-nowrap">
                            .{snapshot.rootDomain}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCheckSubdomain()}
                          disabled={checkingSlug}
                          className="px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                        >
                          {checkingSlug ? '...' : isAr ? 'تحقق' : 'Check'}
                        </button>
                      </div>
                      {subdomainStatus && (
                        <p
                          className={`text-[11px] mt-1 ${
                            subdomainStatus.available
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {subdomainStatus.hostname} — {subdomainStatus.reason}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {isAr ? 'نطاق مخصص إضافي (اختياري)' : 'Optional Custom Branded Domain'}
                      </label>
                      <input
                        type="text"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        placeholder="marketing.yourcompany.com"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* STEP 3: Multi-Method Payment Checkout */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                      {isAr ? '03. طرق الدفع والتسوية المحاسبية' : '03. Payment Method & Settlement'}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {isAr
                        ? 'اختر وسيلة الدفع (ترحيل فوري إلى الفواتير ودفتر الأستاذ)'
                        : 'Select Payment Rail (Auto-Posted to Invoices & General Ledger)'}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {snapshot.paymentMethods
                      .filter((pm) => pm.enabled)
                      .map((pm) => {
                        const active = paymentMethod === pm.id;
                        const Icon =
                          pm.id === 'bank_transfer'
                            ? Landmark
                            : pm.id === 'usdt_trc20'
                            ? Wallet
                            : pm.id === 'corporate_po'
                            ? Building2
                            : CreditCard;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setPaymentMethod(pm.id)}
                            className={`text-start p-3.5 rounded-xl border transition-colors space-y-1.5 ${
                              active
                                ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                                <Icon className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0" />
                                <span>{isAr ? pm.nameAr : pm.nameEn}</span>
                              </span>
                              <span className="text-[11px] font-mono-tabular text-slate-500">
                                {pm.feePercent > 0 ? `${pm.feePercent}%` : '0%'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {isAr ? pm.subtitleAr : pm.subtitleEn}
                            </p>
                            <p className="text-[11px] text-teal-700 dark:text-teal-300 font-medium">
                              {isAr ? pm.settlementWindowAr : pm.settlementWindowEn}
                            </p>
                          </button>
                        );
                      })}
                  </div>

                  {/* Selected Payment Method Details & Reference */}
                  {(() => {
                    const currentPm = snapshot.paymentMethods.find((p) => p.id === paymentMethod);
                    if (!currentPm) return null;
                    return (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {isAr ? currentPm.instructionsAr : currentPm.instructionsEn}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                              {paymentMethod === 'bank_transfer'
                                ? isAr
                                  ? 'رقم مرجع الحوالة البنكية / الكريمي'
                                  : 'Wire / Transfer Reference ID'
                                : paymentMethod === 'usdt_trc20'
                                ? isAr
                                  ? 'رمز معاملة TRC-20 (TXID)'
                                  : 'TRC-20 Transaction Hash (TXID)'
                                : paymentMethod === 'corporate_po'
                                ? isAr
                                  ? 'رقم أمر الشراء المؤسسي (PO #)'
                                  : 'Corporate Purchase Order Number'
                                : isAr
                                ? 'مرجع التفويض / الفاتورة (اختياري)'
                                : 'Checkout Token / Reference (Optional)'}
                            </label>
                            <input
                              type="text"
                              value={paymentReference}
                              onChange={(e) => setPaymentReference(e.target.value)}
                              placeholder={
                                paymentMethod === 'bank_transfer'
                                  ? 'KUR-2026-88104'
                                  : paymentMethod === 'corporate_po'
                                  ? 'PO-2026-041'
                                  : 'Auto-generated if empty'
                              }
                              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pb-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={applyTax}
                              onChange={(e) => setApplyTax(e.target.checked)}
                              className="rounded border-slate-300 text-teal-700"
                            />
                            <span>
                              {isAr
                                ? `تطبيق ضريبة القيمة المضافة (${snapshot.defaultTaxRatePercent}%)`
                                : `Apply Regional VAT (${snapshot.defaultTaxRatePercent}%)`}
                            </span>
                          </label>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Right 4 Columns: Live Order & Provisioning Summary */}
              <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 sticky top-20">
                <div className="space-y-1 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {engagementModel === 'saas'
                      ? isAr
                        ? 'ملخص اشتراك SaaS'
                        : 'SaaS Provisioning Summary'
                      : isAr
                      ? 'ملخص مشروع عميل لمرة واحدة'
                      : 'One-Time Client Project Summary'}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {engagementModel === 'saas'
                      ? isAr
                        ? selectedTier?.nameAr
                        : selectedTier?.nameEn
                      : selectedOneTimeId === 'custom'
                      ? customProjectTitle || (isAr ? 'مشروع مخصص لمرة واحدة' : 'Custom One-Time Project')
                      : isAr
                      ? selectedOneTimePkg?.nameAr
                      : selectedOneTimePkg?.nameEn}
                  </h3>
                </div>

                {/* Auto-Wired Provisioning Checklist */}
                <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span>{isAr ? 'النطاق الفرعي' : 'Primary Subdomain'}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {normalizedSlugPreview}.{snapshot.rootDomain}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{isAr ? 'شجرة النطاقات الفرعية' : 'Subdomain Hierarchy'}</span>
                    <span className="font-mono-tabular">5 SSL Nodes</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{isAr ? 'حساب بوابة العملاء' : 'Client Portal Account'}</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {isAr ? 'إنشاء فوري آمن' : 'Instant scrypt Auth'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{isAr ? 'القيد المحاسبي والفاتورة' : 'Invoice & General Ledger'}</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {isAr ? 'ترحيل مزدوج تلقائي' : 'Auto Double-Entry'}
                    </span>
                  </div>
                </div>

                {/* Pricing Math */}
                <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">{isAr ? 'المبلغ الأساسي' : 'Subtotal'}</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(subtotalUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {isAr ? `الضريبة (${taxRate}%)` : `VAT / Tax (${taxRate}%)`}
                    </span>
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {formatMoney(taxUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-sm font-bold">
                    <span>{isAr ? 'الإجمالي' : 'Total Contract'}</span>
                    <span className="font-mono-tabular text-slate-900 dark:text-slate-50">
                      {formatMoney(totalUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-teal-700 dark:text-teal-300">
                    <span>{isAr ? 'المستحق الآن' : 'Due Today'}</span>
                    <span className="font-mono-tabular">{formatMoney(dueNowUsd)}</span>
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? isAr
                        ? 'جاري التسجيل والتفعيل المحاسبي...'
                        : 'Provisioning Account, Subdomain & Ledger...'
                      : isAr
                      ? 'إتمام التسجيل الذاتي وتفعيل المساحة'
                      : 'Complete Registration & Activate Workspace'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {/* TAB 2: ONE-TIME CLIENT PROJECTS BOARD */}
      {activeTab === 'one_time_board' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr
                ? 'نظام مشاريع عملاء المرة الواحدة (بدون اشتراك متكرر)'
                : 'One-Time Client Engagements & Milestone Tracker'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setEngagementModel('one_time');
                setReceiptResult(null);
                setActiveTab('register');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <span>{isAr ? '+ تسجيل عميل لمرة واحدة' : '+ New One-Time Client'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {snapshot.oneTimeProjects.map((project) => {
              const completedPct = project.milestones.reduce(
                (sum, m) => sum + (m.status === 'completed' ? m.percentOfTotal : 0),
                0
              );
              return (
                <div
                  key={project.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-teal-700 dark:text-teal-300">
                        {project.projectCode} · {project.subdomain}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {project.companyName} — {isAr ? project.packageNameAr : project.packageNameEn}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {project.clientName} · {project.email}
                      </p>
                    </div>
                    <select
                      value={project.status}
                      disabled={updatingProjectId === project.id}
                      onChange={(e) =>
                        void handleUpdateProjectStatus(
                          project,
                          e.target.value as OneTimeClientProject['status']
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <option value="scoped">{isAr ? 'محدد النطاق' : 'Scoped'}</option>
                      <option value="deposit_paid">{isAr ? 'دُفعت المقدمة' : 'Deposit Paid'}</option>
                      <option value="in_production">{isAr ? 'قيد التنفيذ' : 'In Production'}</option>
                      <option value="delivered">{isAr ? 'تم التسليم' : 'Delivered'}</option>
                      <option value="closed">{isAr ? 'مغلق بالكامل' : 'Closed'}</option>
                    </select>
                  </div>

                  {/* Financial & Milestone Progress */}
                  <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500">{isAr ? 'قيمة العقد' : 'Fixed Fee'}</span>
                      <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(project.totalUsd)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">{isAr ? 'المدفوع' : 'Collected'}</span>
                      <p className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(project.paidUsd)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">{isAr ? 'الإنجاز' : 'Completion'}</span>
                      <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                        {completedPct}%
                      </p>
                    </div>
                  </div>

                  {/* Milestones */}
                  <div className="space-y-2">
                    {project.milestones.map((ms) => (
                      <div
                        key={ms.id}
                        className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {isAr ? ms.titleAr : ms.titleEn}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono-tabular">
                            {ms.percentOfTotal}% · {ms.dueDate}
                          </p>
                        </div>
                        <select
                          value={ms.status}
                          disabled={updatingProjectId === project.id}
                          onChange={(e) =>
                            void handleToggleMilestone(
                              project,
                              ms.id,
                              e.target.value as 'pending' | 'in_progress' | 'completed'
                            )
                          }
                          className="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        >
                          <option value="pending">{isAr ? 'قيد الانتظار' : 'Pending'}</option>
                          <option value="in_progress">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
                          <option value="completed">{isAr ? 'مكتمل' : 'Completed'}</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: SAAS SUBSCRIPTIONS BOARD */}
      {activeTab === 'saas_board' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل اشتراكات SaaS متعددة المنشآت' : 'Active Multi-Tenant SaaS Subscriptions'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigateView('accounting')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
            >
              <span>{isAr ? 'عرض في النظام المحاسبي' : 'Open Accounting Ledger'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'العقد والمنشأة' : 'Subscription & Tenant'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'النطاق الفرعي' : 'Subdomain'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الباقة' : 'Tier'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'MRR الشهري' : 'MRR'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'التجديد القادم' : 'Next Billing'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {snapshot.subscriptions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{sub.companyName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {sub.subscriptionCode} · {sub.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-teal-700 dark:text-teal-300">
                      {sub.subdomain}
                    </td>
                    <td className="py-3 px-4 capitalize">
                      {sub.tierKey} · {sub.billingCycle}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular font-semibold">
                      {formatMoney(sub.mrrUsd)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 dark:text-slate-300">
                      {sub.nextBillingDate}
                    </td>
                    <td className="py-3 px-4 font-medium text-emerald-700 dark:text-emerald-400">
                      {sub.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
