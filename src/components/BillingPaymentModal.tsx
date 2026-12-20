import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  CreditCard,
  FileText,
  Gauge,
  Landmark,
  Loader2,
  PlusCircle,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { extractApiErrorMessage } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';
import type { AiPricingItem } from './WorkspaceAiBillingGate';
import type { UiLanguage } from '../i18n/uiStrings';
import type { PortalRegisteredUser } from '../types/enterpriseStudio';

type CurrencyCode = 'USD' | 'SAR' | 'AED' | 'YER';
type PaymentMethodCode = 'card_ref' | 'bank_iban' | 'regional_wallet' | 'receipt_upload';
type PaymentStatusCode = 'pending_verification' | 'paid' | 'failed' | 'refunded';

interface BillingPlanCatalogItem {
  id: 'free' | 'starter' | 'growth' | 'enterprise';
  nameEn: string;
  nameAr: string;
  monthlyPriceUsd: number;
  annualDiscountPct?: number;
  annualMonthlyUsd: number;
  annualTotalUsd: number;
  trialDays: number;
  includedCreditsMonthly: number;
  isFeatured?: boolean;
  badgeEn?: string;
  badgeAr?: string;
  featuresEn?: string[];
  featuresAr?: string[];
  limits?: {
    customers?: string;
    aiCreditsPerMonth?: string;
    teamSeats?: string;
    database?: string;
  };
}

interface PublicPlatformTierApiRecord {
  id?: string;
  tierKey?: string;
  nameEn?: string;
  nameAr?: string;
  monthlyPriceUsd?: number;
  annualDiscountPct?: number;
  annualMonthlyUsd?: number;
  annualTotalUsd?: number;
  includedCredits?: number;
  includedCreditsMonthly?: number;
  trialDays?: number;
  badgeEn?: string;
  badgeAr?: string;
  bulletsEn?: string[];
  bulletsAr?: string[];
  isFeatured?: boolean;
  isVisible?: boolean;
  sortOrder?: number;
}

const AGENCY_BILLING_ADMIN_ROLES = new Set([
  'super_admin',
  'admin',
  'tenant_admin',
  'agency_admin',
  'workspace_admin',
  'owner',
  'tenant_owner',
]);

const VALID_TIER_KEYS = new Set<BillingPlanCatalogItem['id']>([
  'free',
  'starter',
  'growth',
  'enterprise',
]);

const FALLBACK_SAAS_PLANS: BillingPlanCatalogItem[] = [
  {
    id: 'free',
    nameEn: 'Free Starter',
    nameAr: 'الباقة المجانية',
    monthlyPriceUsd: 0,
    annualDiscountPct: 20,
    annualMonthlyUsd: 0,
    annualTotalUsd: 0,
    trialDays: 30,
    includedCreditsMonthly: 50,
  },
  {
    id: 'starter',
    nameEn: 'Agency Starter',
    nameAr: 'باقة انطلاقة الوكالات',
    monthlyPriceUsd: 49,
    annualDiscountPct: 20,
    annualMonthlyUsd: 39.2,
    annualTotalUsd: 470.4,
    trialDays: 14,
    includedCreditsMonthly: 350,
  },
  {
    id: 'growth',
    nameEn: 'Growth Studio',
    nameAr: 'باقة النمو للوكالات',
    monthlyPriceUsd: 149,
    annualDiscountPct: 20,
    annualMonthlyUsd: 119.2,
    annualTotalUsd: 1430.4,
    trialDays: 30,
    includedCreditsMonthly: 1200,
    isFeatured: true,
  },
  {
    id: 'enterprise',
    nameEn: 'Enterprise Group',
    nameAr: 'باقة المؤسسات والمجموعات',
    monthlyPriceUsd: 399,
    annualDiscountPct: 20,
    annualMonthlyUsd: 319.2,
    annualTotalUsd: 3830.4,
    trialDays: 30,
    includedCreditsMonthly: 4000,
  },
];

function normalizePublicTierToPlan(
  raw: PublicPlatformTierApiRecord
): BillingPlanCatalogItem | null {
  const key = String(raw.tierKey || raw.id || '')
    .trim()
    .toLowerCase()
    .replace(/^tier_/, '') as BillingPlanCatalogItem['id'];
  if (!VALID_TIER_KEYS.has(key)) return null;
  if (raw.isVisible === false) return null;

  const monthly = Math.max(0, Number(raw.monthlyPriceUsd ?? 0));
  const discountPct = Math.min(90, Math.max(0, Number(raw.annualDiscountPct ?? 20)));
  const annualMonthly =
    typeof raw.annualMonthlyUsd === 'number' && Number.isFinite(raw.annualMonthlyUsd)
      ? Math.max(0, raw.annualMonthlyUsd)
      : Number((monthly * (1 - discountPct / 100)).toFixed(2));
  const annualTotal =
    typeof raw.annualTotalUsd === 'number' && Number.isFinite(raw.annualTotalUsd)
      ? Math.max(0, raw.annualTotalUsd)
      : Number((annualMonthly * 12).toFixed(2));
  const trialDays = Math.max(0, Math.round(Number(raw.trialDays ?? (monthly > 0 ? 30 : 0))));
  const includedCreditsMonthly = Math.max(
    0,
    Math.round(Number(raw.includedCredits ?? raw.includedCreditsMonthly ?? 0))
  );

  return {
    id: key,
    nameEn: raw.nameEn || key.toUpperCase(),
    nameAr: raw.nameAr || raw.nameEn || key.toUpperCase(),
    monthlyPriceUsd: monthly,
    annualDiscountPct: discountPct,
    annualMonthlyUsd: annualMonthly,
    annualTotalUsd: annualTotal,
    trialDays,
    includedCreditsMonthly,
    isFeatured: Boolean(raw.isFeatured),
    badgeEn: raw.badgeEn || '',
    badgeAr: raw.badgeAr || '',
    featuresEn: Array.isArray(raw.bulletsEn) ? raw.bulletsEn : undefined,
    featuresAr: Array.isArray(raw.bulletsAr) ? raw.bulletsAr : undefined,
  };
}

interface TenantBillingState {
  tenantSlug: string;
  subscriptionTier: 'free' | 'starter' | 'growth' | 'enterprise';
  billingCycle: 'monthly' | 'annual';
  subscriptionStatus: string;
  trialStartsAt?: string | null;
  trialEndsAt?: string | null;
  trialUsed: boolean;
  trialDaysRemaining: number;
  trialExpired?: boolean;
  currentPeriodEndsAt?: string | null;
  portalOnboardingMode: 'open' | 'pending_approval';
  billingGateActive: boolean;
  gateReason?: string | null;
  includedCreditsMonthly: number;
  includedCreditsUsed: number;
  includedCreditsRemaining: number;
  paygEnabled: boolean;
  paygMonthlyCapUsd: number;
  paygSpentUsd: number;
  paygCreditsBalance: number;
  paygRatePerCreditUsd: number;
  billingPolicy?: {
    billingMode: 'prepaid' | 'postpaid';
    monthlyCycleAnchor: number;
    graceDays: number;
    creditLimitUsd: number;
    postpaidUnpaidUsd: number;
    billingStatus: 'active' | 'grace' | 'suspended';
    billingDueAt?: string | null;
    graceDeadlineAt?: string | null;
    billingLockedAt?: string | null;
    billingLockReason?: string;
    freeClientQuota: number;
    freeStarterClientId?: string;
    freeStarterAuditsUsed?: number;
    freeStarterPlansUsed?: number;
    activeClientsCount?: number;
  };
}

interface CreditCostMeta {
  credits: number;
  tier: string;
  labelEn: string;
  labelAr: string;
}

interface TopupPack {
  id: string;
  nameEn: string;
  nameAr: string;
  credits: number;
  priceUsd: number;
}

interface CreditLedgerEntry {
  id: number;
  customerId: string;
  actionType: string;
  labelEn: string;
  labelAr: string;
  creditsUsed: number;
  bucket: 'included' | 'payg';
  unitCostUsd: number;
  estimatedUsd: number;
  actorEmail: string;
  createdAt?: string | null;
}

interface ClientCreditSummary {
  customerId: string;
  totalCredits: number;
  includedCredits: number;
  paygCredits: number;
  estimatedPaygUsd: number;
  actionsCount: number;
}

interface SubscriptionPaymentRecord {
  id: number;
  paymentCode: string;
  tenantSlug: string;
  tier: string;
  billingCycle: string;
  amountUsd: number;
  currency: string;
  amountLocal: number;
  paymentMethod: PaymentMethodCode;
  referenceCode: string;
  hasReceipt: boolean;
  notes: string;
  status: PaymentStatusCode;
  submittedByEmail: string;
  verifiedByEmail: string;
  createdAt?: string | null;
  verifiedAt?: string | null;
}

interface ClientPaymentRecord {
  id: number;
  paymentCode: string;
  tenantSlug: string;
  customerId: string;
  customerEmail: string;
  invoiceRef: string;
  amountUsd: number;
  currency: string;
  amountLocal: number;
  paymentMethod: PaymentMethodCode;
  referenceCode: string;
  hasReceipt: boolean;
  notes: string;
  status: PaymentStatusCode;
  createdAt?: string | null;
  verifiedAt?: string | null;
}

interface BillingPaymentModalProps {
  isOpen: boolean;
  tenantSlug: string;
  tenantName: string;
  authHeaders: Record<string, string>;
  clientUser: PortalRegisteredUser | null;
  isSuperAdmin: boolean;
  uiLang: UiLanguage;
  initialTab?: 'subscription' | 'credits' | 'client_invoices';
  gateMessage?: string | null;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_FX: Record<CurrencyCode, { rate: number; symbol: string }> = {
  USD: { rate: 1, symbol: '$' },
  SAR: { rate: 3.75, symbol: 'SAR ' },
  AED: { rate: 3.67, symbol: 'AED ' },
  YER: { rate: 530, symbol: 'YER ' },
};

const MAX_RECEIPT_BYTES = 350 * 1024;
const ALLOWED_RECEIPT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

export const BillingPaymentModal: React.FC<BillingPaymentModalProps> = ({
  isOpen,
  tenantSlug,
  tenantName,
  authHeaders,
  clientUser,
  isSuperAdmin,
  uiLang,
  initialTab,
  gateMessage,
  onClose,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const actionFeedback = useActionFeedback();
  const normalizedRole = (clientUser?.role || '').trim().toLowerCase();
  const isAgencyAdmin = Boolean(isSuperAdmin || AGENCY_BILLING_ADMIN_ROLES.has(normalizedRole));
  const isClientOnly = !isAgencyAdmin;

  const [activeTab, setActiveTab] = useState<'subscription' | 'credits' | 'client_invoices'>(
    isClientOnly ? 'client_invoices' : initialTab || 'credits'
  );
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [billing, setBilling] = useState<TenantBillingState | null>(null);
  const [plans, setPlans] = useState<BillingPlanCatalogItem[]>([]);
  const [fxRates, setFxRates] = useState<Record<CurrencyCode, { rate: number; symbol: string }>>(DEFAULT_FX);
  const [subPayments, setSubPayments] = useState<SubscriptionPaymentRecord[]>([]);
  const [clientPayments, setClientPayments] = useState<ClientPaymentRecord[]>([]);

  // AI Credits & PAYG state
  const [creditCosts, setCreditCosts] = useState<Record<string, CreditCostMeta>>({});
  const [pricingCatalog, setPricingCatalog] = useState<AiPricingItem[]>([]);
  const [pricingExpanded, setPricingExpanded] = useState(false);
  const [topupPacks, setTopupPacks] = useState<TopupPack[]>([]);
  const [recentLedger, setRecentLedger] = useState<CreditLedgerEntry[]>([]);
  const [byClient, setByClient] = useState<ClientCreditSummary[]>([]);
  const [paygToggle, setPaygToggle] = useState(false);
  const [paygCapInput, setPaygCapInput] = useState('50');
  const [selectedPackId, setSelectedPackId] = useState('pack_500');
  const [topupMethod, setTopupMethod] = useState<PaymentMethodCode>('card_ref');
  const [topupRefCode, setTopupRefCode] = useState('');
  const [topupNotes, setTopupNotes] = useState('');
  const [topupReceiptDataUrl, setTopupReceiptDataUrl] = useState('');
  const [topupReceiptName, setTopupReceiptName] = useState('');

  // Subscription checkout form state
  const [selectedTier, setSelectedTier] = useState<'free' | 'starter' | 'growth' | 'enterprise'>('growth');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodCode>('card_ref');
  const [referenceCode, setReferenceCode] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');

  // Client invoice payment form state
  const [invoiceRef, setInvoiceRef] = useState('');
  const [clientAmountUsd, setClientAmountUsd] = useState('500');
  const [clientEmailInput, setClientEmailInput] = useState(clientUser?.email || '');
  const [clientMethod, setClientMethod] = useState<PaymentMethodCode>('bank_iban');
  const [clientRefCode, setClientRefCode] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [clientReceiptDataUrl, setClientReceiptDataUrl] = useState('');
  const [clientReceiptName, setClientReceiptName] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(isClientOnly ? 'client_invoices' : initialTab || 'credits');
      if (clientUser?.email) setClientEmailInput(clientUser.email);
    }
  }, [isOpen, initialTab, isClientOnly, clientUser?.email]);

  const loadBillingData = useCallback(async () => {
    if (!isOpen || !tenantSlug) return;
    setLoading(true);
    try {
      const headers = { ...authHeaders, 'X-Tenant-Slug': tenantSlug };
      const [publicTiersRes, billingRes, creditsRes, clientPayRes, aiBillingRes] = await Promise.all([
        isClientOnly
          ? Promise.resolve(null)
          : fetch('/api/public/tiers').catch(() => null),
        isClientOnly
          ? Promise.resolve(null)
          : fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/billing`, { headers }),
        isClientOnly
          ? Promise.resolve(null)
          : fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/credits`, { headers }),
        fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/client-payments`, { headers }),
        isClientOnly || tenantSlug === 'eemp'
          ? Promise.resolve(null)
          : fetch(`/api/workspaces/${encodeURIComponent(tenantSlug)}/ai-billing`, { headers }),
      ]);

      let livePublicPlans: BillingPlanCatalogItem[] = [];
      if (publicTiersRes && publicTiersRes.ok) {
        const ptData = await publicTiersRes.json().catch(() => null);
        if (Array.isArray(ptData?.tiers)) {
          livePublicPlans = (ptData.tiers as PublicPlatformTierApiRecord[])
            .slice()
            .sort((a, b) => Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99))
            .map(normalizePublicTierToPlan)
            .filter((p): p is BillingPlanCatalogItem => Boolean(p));
        }
      }

      if (billingRes && billingRes.ok) {
        const data = await billingRes.json();
        if (data?.billing) {
          setBilling(data.billing);
          setPaygToggle(Boolean(data.billing.paygEnabled));
          setPaygCapInput(String(data.billing.paygMonthlyCapUsd ?? 50));
          if (data.billing.subscriptionTier) {
            setSelectedTier(data.billing.subscriptionTier);
          }
          if (data.billing.billingCycle === 'annual' || data.billing.billingCycle === 'monthly') {
            setBillingCycle(data.billing.billingCycle);
          }
        }
        if (livePublicPlans.length > 0) {
          // Merge any extra limit metadata from /billing onto live /api/public/tiers records
          const billingPlansById = new Map<string, BillingPlanCatalogItem>(
            Array.isArray(data?.plans)
              ? (data.plans as BillingPlanCatalogItem[]).map((p) => [p.id, p])
              : []
          );
          setPlans(
            livePublicPlans.map((p) => ({
              ...p,
              limits: billingPlansById.get(p.id)?.limits || p.limits,
            }))
          );
        } else if (Array.isArray(data?.plans) && data.plans.length > 0) {
          setPlans(data.plans as BillingPlanCatalogItem[]);
        }
        if (data?.currencies && typeof data.currencies === 'object') {
          setFxRates({ ...DEFAULT_FX, ...data.currencies });
        }
        if (Array.isArray(data?.payments)) setSubPayments(data.payments);
      } else if (livePublicPlans.length > 0) {
        setPlans(livePublicPlans);
      }
      if (creditsRes && creditsRes.ok) {
        const crData = await creditsRes.json();
        if (crData?.billing) {
          setBilling(crData.billing);
          setPaygToggle(Boolean(crData.billing.paygEnabled));
          setPaygCapInput(String(crData.billing.paygMonthlyCapUsd ?? 50));
        }
        if (crData?.creditCosts && typeof crData.creditCosts === 'object') {
          setCreditCosts(crData.creditCosts);
        }
        if (Array.isArray(crData?.topupPacks)) setTopupPacks(crData.topupPacks);
        if (Array.isArray(crData?.recentLedger)) setRecentLedger(crData.recentLedger);
        if (Array.isArray(crData?.byClient)) setByClient(crData.byClient);
      }
      if (clientPayRes.ok) {
        const cData = await clientPayRes.json();
        if (Array.isArray(cData?.payments)) setClientPayments(cData.payments);
      }
      if (aiBillingRes && aiBillingRes.ok) {
        const aiData = await aiBillingRes.json().catch(() => ({}));
        if (Array.isArray(aiData?.pricingCatalog)) {
          setPricingCatalog(aiData.pricingCatalog as AiPricingItem[]);
        }
      }
    } catch {
      onNotify(
        'error',
        isAr ? 'تعذر تحميل بيانات الفوترة والرصيد والمدفوعات.' : 'Unable to load billing, AI credits, and payment records.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOpen, isClientOnly, tenantSlug, authHeaders, isAr, onNotify]);

  useEffect(() => {
    if (isOpen) {
      void loadBillingData();
    }
  }, [isOpen, loadBillingData]);

  if (!isOpen) return null;

  const formatAmount = (usdAmount: number, curr: CurrencyCode = currency) => {
    const info = fxRates[curr] || DEFAULT_FX.USD;
    const val = Math.round(usdAmount * info.rate);
    if (curr === 'USD') return `$${val.toLocaleString()}`;
    return `${val.toLocaleString()} ${curr}`;
  };

  const effectivePlans = plans.length > 0 ? plans : FALLBACK_SAAS_PLANS;

  const selectedPlanObj =
    effectivePlans.find((p) => p.id === selectedTier) ||
    effectivePlans.find((p) => p.isFeatured) ||
    effectivePlans[0];

  const checkoutTotalUsd =
    billingCycle === 'annual' ? selectedPlanObj.annualTotalUsd : selectedPlanObj.monthlyPriceUsd;

  const handleReceiptFileChange = (
    file: File | null,
    target: 'subscription' | 'topup' | 'client'
  ) => {
    if (!file) return;
    if (!ALLOWED_RECEIPT_TYPES.has(file.type)) {
      onNotify(
        'error',
        isAr
          ? 'صيغة الإيصال غير مدعومة. استخدم PNG أو JPEG أو WebP أو PDF.'
          : 'Unsupported receipt type. Please upload PNG, JPEG, WebP, or PDF.'
      );
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      onNotify(
        'error',
        isAr
          ? 'حجم ملف الإيصال يتجاوز الحد المسموح (350 كيلوبايت).'
          : 'Receipt file exceeds the 350 KB size limit.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (target === 'subscription') {
        setReceiptDataUrl(result);
        setReceiptFileName(file.name);
      } else if (target === 'topup') {
        setTopupReceiptDataUrl(result);
        setTopupReceiptName(file.name);
      } else {
        setClientReceiptDataUrl(result);
        setClientReceiptName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePaygSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericCap = Number(paygCapInput);
    if (!Number.isFinite(numericCap) || numericCap < 0) {
      onNotify('error', isAr ? 'يرجى إدخال سقف إنفاق شهري صحيح.' : 'Please enter a valid monthly cap.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/billing/payg`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Tenant-Slug': tenantSlug },
        body: JSON.stringify({
          paygEnabled: paygToggle,
          paygMonthlyCapUsd: numericCap,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', extractApiErrorMessage(data, 'Could not update PAYG settings.', isAr));
        return;
      }
      if (data?.billing) setBilling(data.billing);
      onNotify(
        'success',
        isAr
          ? `تم حفظ إعدادات الدفع حسب الاستخدام (PAYG): ${paygToggle ? 'مفعّل' : 'متوقف'} · السقف $${numericCap}/شهرياً.`
          : `Pay-As-You-Go settings saved: ${paygToggle ? 'Enabled' : 'Disabled'} · Monthly cap $${numericCap}.`
      );
    } catch {
      onNotify('error', isAr ? 'تعذر حفظ إعدادات PAYG.' : 'Network error updating PAYG settings.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupRefCode.trim() && !topupReceiptDataUrl) {
      onNotify(
        'error',
        isAr ? 'أدخل رقم مرجع الدفع أو أرفق الإيصال لشحن الرصيد.' : 'Provide a payment reference code or attach a receipt to buy credits.'
      );
      return;
    }
    setSubmitting(true);
    const loadId = actionFeedback.showLoading(
      'Submitting credit top-up proof…',
      'جاري إرسال إيصال شحن الرصيد…',
      { mode: 'toast' }
    );
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/billing/topup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenantSlug,
          'Idempotency-Key': `topup-${tenantSlug}-${Date.now()}`,
        },
        body: JSON.stringify({
          packId: selectedPackId,
          paymentMethod: topupMethod,
          currency,
          referenceCode: topupRefCode.trim(),
          receiptDataUrl: topupReceiptDataUrl,
          notes: topupNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        const err = extractApiErrorMessage(data, 'Top-up failed.', isAr);
        actionFeedback.showError(err, err);
        onNotify('error', err);
        return;
      }
      if (data?.billing) setBilling(data.billing);
      if (data?.payment) setSubPayments((prev) => [data.payment, ...prev]);
      setTopupRefCode('');
      setTopupNotes('');
      setTopupReceiptDataUrl('');
      setTopupReceiptName('');
      actionFeedback.showSuccess(
        data?.creditsAdded > 0
          ? `Added ${data.creditsAdded} PAYG AI credits!`
          : 'Top-up payment proof submitted for verification',
        data?.creditsAdded > 0
          ? `تمت إضافة ${data.creditsAdded} رصيد ذكاء اصطناعي فوراً!`
          : 'تم إرسال إيصال شحن الرصيد وبانتظار الاعتماد المالي'
      );
      onNotify(
        'success',
        data?.creditsAdded > 0
          ? isAr
            ? `تمت إضافة ${data.creditsAdded} رصيد ذكاء اصطناعي (PAYG) لحساب الوكالة فوراً!`
            : `Added ${data.creditsAdded} PAYG AI credits to your workspace immediately!`
          : isAr
          ? 'تم إرسال إيصال شحن الرصيد وبانتظار الاعتماد المالي.'
          : 'Top-up payment receipt submitted and queued for verification.'
      );
    } catch {
      actionFeedback.dismiss(loadId);
      actionFeedback.showError('Network error submitting top-up.', 'تعذر إرسال طلب شحن الرصيد.');
      onNotify('error', isAr ? 'تعذر إرسال طلب شحن الرصيد.' : 'Network error submitting top-up.');
    } finally {
      actionFeedback.dismiss(loadId);
      setSubmitting(false);
    }
  };

  const handleSubmitSubscriptionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTier !== 'free' && !referenceCode.trim() && !receiptDataUrl) {
      onNotify(
        'error',
        isAr
          ? 'يرجى إدخال مرجع الدفع أو إرفاق إيصال التحويل.'
          : 'Please provide a payment reference code or attach a transfer receipt.'
      );
      return;
    }
    setSubmitting(true);
    const loadId = actionFeedback.showLoading(
      'Submitting subscription payment proof…',
      'جاري إرسال إيصال دفع الاشتراك…',
      { mode: 'toast' }
    );
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/billing/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenantSlug,
          'Idempotency-Key': `subpay-${tenantSlug}-${Date.now()}`,
        },
        body: JSON.stringify({
          tier: selectedTier,
          billingCycle,
          paymentMethod,
          currency,
          referenceCode: referenceCode.trim(),
          receiptDataUrl,
          notes: paymentNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      actionFeedback.dismiss(loadId);
      if (!res.ok) {
        const err = extractApiErrorMessage(data, 'Payment submission failed.', isAr);
        actionFeedback.showError(err, err);
        onNotify('error', err);
        return;
      }
      if (data?.billing) setBilling(data.billing);
      if (data?.payment) setSubPayments((prev) => [data.payment, ...prev]);
      setReferenceCode('');
      setPaymentNotes('');
      setReceiptDataUrl('');
      setReceiptFileName('');
      const isPaidNow = data?.payment?.status === 'paid';
      actionFeedback.showSuccess(
        isPaidNow ? `${selectedTier} plan activated!` : 'Payment proof submitted for verification',
        isPaidNow ? `تم تفعيل باقة ${selectedTier} بنجاح!` : 'تم إرسال إيصال الدفع وبانتظار الاعتماد'
      );
      onNotify(
        'success',
        isPaidNow
          ? isAr
            ? `تم تسجيل الدفع وتفعيل باقة ${selectedTier} بنجاح!`
            : `Payment recorded and ${selectedTier} plan activated!`
          : isAr
          ? 'تم إرسال إيصال الدفع بنجاح وبانتظار التحقق المالي.'
          : 'Payment receipt submitted and queued for verification.'
      );
    } catch {
      actionFeedback.dismiss(loadId);
      actionFeedback.showError('Network error submitting payment.', 'تعذر إرسال الدفع حالياً.');
      onNotify('error', isAr ? 'تعذر إرسال الدفع حالياً.' : 'Network error submitting payment.');
    } finally {
      actionFeedback.dismiss(loadId);
      setSubmitting(false);
    }
  };

  const handleSubmitClientPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericUsd = Number(clientAmountUsd);
    if (!Number.isFinite(numericUsd) || numericUsd <= 0) {
      onNotify('error', isAr ? 'يرجى إدخال مبلغ صحيح.' : 'Please enter a valid payment amount.');
      return;
    }
    if (!clientRefCode.trim() && !clientReceiptDataUrl) {
      onNotify(
        'error',
        isAr
          ? 'يرجى إدخال رقم المرجع أو إرفاق إيصال الدفع.'
          : 'Please enter a payment reference or upload a receipt.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/client-payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Tenant-Slug': tenantSlug },
        body: JSON.stringify({
          customerId: clientUser?.customerId || '',
          customerEmail: clientEmailInput.trim() || clientUser?.email || '',
          invoiceRef: invoiceRef.trim() || `INV-${tenantSlug.slice(0, 4).toUpperCase()}-${Date.now().toString().slice(-4)}`,
          amountUsd: numericUsd,
          currency,
          paymentMethod: clientMethod,
          referenceCode: clientRefCode.trim(),
          receiptDataUrl: clientReceiptDataUrl,
          notes: clientNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', extractApiErrorMessage(data, 'Failed to submit client payment.', isAr));
        return;
      }
      if (data?.payment) setClientPayments((prev) => [data.payment, ...prev]);
      setInvoiceRef('');
      setClientRefCode('');
      setClientNotes('');
      setClientReceiptDataUrl('');
      setClientReceiptName('');
      onNotify(
        'success',
        isAr
          ? 'تم إرسال دفعة الفاتورة بنجاح وبانتظار تأكيد الوكالة.'
          : 'Invoice payment submitted and awaiting agency verification.'
      );
    } catch {
      onNotify('error', isAr ? 'تعذر إرسال دفعة الفاتورة.' : 'Network error submitting invoice payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyClientPayment = async (paymentId: number, nextStatus: PaymentStatusCode) => {
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(tenantSlug)}/client-payments/${paymentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Tenant-Slug': tenantSlug },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onNotify('error', data?.error || 'Could not update payment status.');
        return;
      }
      if (data?.payment) {
        setClientPayments((prev) => prev.map((p) => (p.id === paymentId ? data.payment : p)));
      }
      onNotify(
        'success',
        isAr ? `تم تحديث حالة الدفعة إلى ${nextStatus}.` : `Payment status updated to ${nextStatus}.`
      );
    } catch {
      onNotify('error', isAr ? 'تعذر تحديث حالة الدفعة.' : 'Network error updating payment status.');
    }
  };

  const handleVerifySubscriptionPayment = async (paymentId: number, nextStatus: PaymentStatusCode) => {
    try {
      const res = await fetch(`/api/platform/billing/payments/${paymentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('error', data?.error || 'Could not update payment status.');
        return;
      }
      await loadBillingData();
      onNotify(
        'success',
        isAr
          ? `تم تحديث حالة الدفع إلى ${nextStatus}.`
          : `Payment marked as ${nextStatus}.`
      );
    } catch {
      onNotify('error', isAr ? 'تعذر تحديث حالة الدفع.' : 'Network error updating payment.');
    }
  };

  const renderStatusPill = (status: string) => {
    const map: Record<string, { cls: string; en: string; ar: string }> = {
      paid: {
        cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        en: 'Paid',
        ar: 'مدفوع',
      },
      active: {
        cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        en: 'Active',
        ar: 'نشط',
      },
      trialing: {
        cls: 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
        en: '30-Day Trial',
        ar: 'فترة تجريبية (30 يوماً)',
      },
      free: {
        cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
        en: 'Free Plan',
        ar: 'الباقة المجانية',
      },
      pending_verification: {
        cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        en: 'Pending Verification',
        ar: 'بانتظار التحقق',
      },
      failed: {
        cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        en: 'Failed',
        ar: 'مرفوض',
      },
      refunded: {
        cls: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
        en: 'Refunded',
        ar: 'مسترد',
      },
      expired: {
        cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        en: 'Expired',
        ar: 'منتهي',
      },
    };
    const item = map[status] || map.pending_verification;
    return (
      <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full border ${item.cls}`}>
        {isAr ? item.ar : item.en}
      </span>
    );
  };

  const methodOptions: { id: PaymentMethodCode; en: string; ar: string; icon: React.ReactNode }[] = [
    { id: 'card_ref', en: 'Card / Payment Ref', ar: 'بطاقة / مرجع دفع فوري', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'bank_iban', en: 'Bank Transfer / IBAN', ar: 'تحويل بنكي / IBAN', icon: <Landmark className="w-3.5 h-3.5" /> },
    { id: 'regional_wallet', en: 'Regional Wallet / Local Transfer', ar: 'محفظة إقليمية / حوالة محلية', icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'receipt_upload', en: 'Upload Transfer Receipt', ar: 'رفع إيصال تحويل مباشر', icon: <Upload className="w-3.5 h-3.5" /> },
  ];

  const incMonthly = billing?.includedCreditsMonthly ?? 1200;
  const incUsed = billing?.includedCreditsUsed ?? 0;
  const incRem = billing?.includedCreditsRemaining ?? Math.max(0, incMonthly - incUsed);
  const incPct = incMonthly > 0 ? Math.min(100, Math.round((incUsed / incMonthly) * 100)) : 0;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {isClientOnly
                  ? isAr
                    ? `مدفوعات فواتير وعروض العملاء · ${tenantName}`
                    : `Client Invoice & Quote Payments · ${tenantName}`
                  : isAr
                  ? `رصيد الذكاء الاصطناعي، الباقات، PAYG وطرق الدفع · ${tenantName}`
                  : `AI Credits, Plans, PAYG & Payment Methods · ${tenantName}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? `مساحة العمل: /${tenantSlug} · تحويل فوري USD / SAR / AED / YER`
                  : `Workspace: /${tenantSlug} · Live USD / SAR / AED / YER conversion`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              aria-label="Billing currency"
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            >
              <option value="USD">USD ($)</option>
              <option value="SAR">SAR (ر.س)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="YER">YER (ر.ي)</option>
            </select>
            <button
              type="button"
              onClick={() => void loadBillingData()}
              disabled={loading}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={isAr ? 'تحديث' : 'Refresh'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={isAr ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Billing / Credits Gate Alert Banner (HTTP 402) */}
        {(gateMessage || billing?.billingGateActive) && !isClientOnly && (
          <div className="px-6 py-3 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900 dark:text-rose-100 space-y-0.5">
              <p className="font-bold">
                {isAr
                  ? 'بوابة الفوترة / الرصيد (HTTP 402): يلزم ترقية الباقة أو شحن رصيد PAYG للمتابعة'
                  : 'Billing / AI Credits Gate (HTTP 402): Upgrade plan or top up PAYG credits to continue'}
              </p>
              <p className="text-rose-700 dark:text-rose-200/90">
                {gateMessage ||
                  billing?.gateReason ||
                  (isAr
                    ? 'استعراض البيانات الحالية وتصدير السجلات ودفع الفواتير واستعادة كلمة المرور متاحة دائماً.'
                    : 'Viewing existing data, exporting records, paying invoices/top-ups, and resetting passwords always remain accessible.')}
              </p>
            </div>
          </div>
        )}

        {/* Mode Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900">
          {!isClientOnly && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('credits')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  activeTab === 'credits'
                    ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isAr ? 'رصيد الذكاء الاصطناعي و PAYG' : 'AI Credits, Caps & PAYG'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('subscription')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  activeTab === 'subscription'
                    ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAr ? 'باقات الوكالة وفترة التجربة (30 يوماً)' : 'Agency Plans & 30-Day Trial'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('client_invoices')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'client_invoices'
                ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{isAr ? 'مدفوعات فواتير وعروض العملاء' : 'Client Invoice & Quote Payments'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {billing?.billingPolicy && !isClientOnly && (
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
                  {billing.billingPolicy.billingMode === 'postpaid'
                    ? isAr
                      ? `النظام: دفع آجل (حد $${billing.billingPolicy.creditLimitUsd.toFixed(2)} · مستحق $${billing.billingPolicy.postpaidUnpaidUsd.toFixed(2)})`
                      : `Mode: Postpaid (Limit $${billing.billingPolicy.creditLimitUsd.toFixed(2)} · Unpaid $${billing.billingPolicy.postpaidUnpaidUsd.toFixed(2)})`
                    : isAr
                    ? 'النظام: دفع مسبق (Prepaid)'
                    : 'Mode: Prepaid'}
                </span>
                <span className="px-2 py-0.5 rounded-full font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200">
                  {isAr
                    ? `عميل البداية المجاني: ${billing.billingPolicy.activeClientsCount ?? 0}/${billing.billingPolicy.freeClientQuota}`
                    : `Free Starter Client Quota: ${billing.billingPolicy.activeClientsCount ?? 0}/${billing.billingPolicy.freeClientQuota}`}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold ${
                    billing.billingPolicy.billingStatus === 'suspended'
                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200'
                      : billing.billingPolicy.billingStatus === 'grace'
                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200'
                      : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {isAr
                    ? `حالة الفوترة: ${billing.billingPolicy.billingStatus}`
                    : `Billing Status: ${billing.billingPolicy.billingStatus}`}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {isAr
                  ? `يوم الدورة الشهرية: ${billing.billingPolicy.monthlyCycleAnchor} · فترة السماح: ${billing.billingPolicy.graceDays} أيام${billing.billingPolicy.billingDueAt ? ` · الاستحقاق: ${billing.billingPolicy.billingDueAt.slice(0, 10)}` : ''}`
                  : `Cycle Anchor: Day ${billing.billingPolicy.monthlyCycleAnchor} · Grace: ${billing.billingPolicy.graceDays}d${billing.billingPolicy.billingDueAt ? ` · Due: ${billing.billingPolicy.billingDueAt.slice(0, 10)}` : ''}`}
              </div>
            </div>
          )}
          {activeTab === 'credits' && !isClientOnly ? (
            <div className="space-y-6">
              {/* Credits Overview KPIs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center justify-between">
                    <span>{isAr ? 'الرصيد الشهري المشمول' : 'Included Monthly Credits'}</span>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-300">{incPct}%</span>
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {incRem.toLocaleString()}{' '}
                    <span className="text-xs font-normal text-slate-500">/ {incMonthly.toLocaleString()}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${incPct >= 90 ? 'bg-rose-600' : 'bg-teal-600'}`}
                      style={{ width: `${incPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isAr
                      ? `المستخدم: ${incUsed.toLocaleString()} رصيد · يتجدد كل 30 يوماً`
                      : `Used: ${incUsed.toLocaleString()} credits · resets every 30 days`}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isAr ? 'رصيد الشحن الإضافي (PAYG)' : 'Prepaid PAYG Credit Balance'}</span>
                  </div>
                  <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 font-mono">
                    {(billing?.paygCreditsBalance ?? 0).toLocaleString()}{' '}
                    <span className="text-xs font-normal text-slate-500">{isAr ? 'رصيد' : 'credits'}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isAr
                      ? `سعر الوحدة: $${billing?.paygRatePerCreditUsd ?? 0.05} لكل رصيد · لا تنتهي صلاحيته`
                      : `Unit rate: $${billing?.paygRatePerCreditUsd ?? 0.05}/credit · rolls over indefinitely`}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isAr ? 'الاستهلاك الزائد والسقف (PAYG)' : 'Metered PAYG Overage & Cap'}</span>
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatAmount(billing?.paygSpentUsd ?? 0)}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      / {formatAmount(billing?.paygMonthlyCapUsd ?? 50)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {billing?.paygEnabled
                      ? isAr
                        ? '✓ الدفع حسب الاستخدام مفعّل تلقائياً بعد نفاد المشمول'
                        : '✓ Auto-PAYG active after included credits are exhausted'
                      : isAr
                      ? 'الدفع حسب الاستخدام متوقف (يُوقف التوليد عند نفاد الرصيد)'
                      : 'Auto-PAYG off (hard stop with HTTP 402 at 0 credits)'}
                  </div>
                </div>
              </div>

              {/* PAYG Cap Controls & Top-Up Packs */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* PAYG Overage Settings */}
                <form
                  onSubmit={handleSavePaygSettings}
                  className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-teal-600" />
                    <span>{isAr ? 'ضبط سقف الإنفاق (PAYG)' : 'Pay-As-You-Go Spend Cap'}</span>
                  </h3>
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paygToggle}
                      onChange={(e) => setPaygToggle(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-teal-700"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      <strong className="block text-slate-900 dark:text-slate-100">
                        {isAr ? 'تفعيل الاستمرار التلقائي عبر PAYG' : 'Enable Automatic PAYG Overage'}
                      </strong>
                      {isAr
                        ? 'عند نفاد الرصيد المشمول وباقات الشحن، يتابع الاستوديو العمل بسعر $0.05/رصيد حتى السقف الشهري.'
                        : 'When included + top-up credits hit 0, continue seamlessly at $0.05/credit up to your monthly cap.'}
                    </span>
                  </label>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'السقف الشهري الأقصى للإنفاق الزائد (USD)' : 'Monthly PAYG Spend Cap (USD)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      step="5"
                      value={paygCapInput}
                      onChange={(e) => setPaygCapInput(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      {isAr
                        ? `≈ ${formatAmount(Number(paygCapInput) || 0)} (${Math.round((Number(paygCapInput) || 0) / 0.05).toLocaleString()} رصيد إضافي كحد أقصى)`
                        : `≈ ${formatAmount(Number(paygCapInput) || 0)} (up to ${Math.round((Number(paygCapInput) || 0) / 0.05).toLocaleString()} overage credits/mo)`}
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-slate-900 dark:bg-teal-700 hover:opacity-90 text-white disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{isAr ? 'حفظ إعدادات PAYG' : 'Save PAYG Settings'}</span>
                  </button>
                </form>

                {/* Instant Credit Top-Up Packs */}
                <form
                  onSubmit={handleSubmitTopup}
                  className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <PlusCircle className="w-4 h-4 text-amber-500" />
                    <span>{isAr ? 'شحن باقة رصيد ذكاء اصطناعي فورية (PAYG Top-Up)' : 'Buy Instant AI Credit Top-Up Pack'}</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(topupPacks.length > 0
                      ? topupPacks
                      : [
                          { id: 'pack_200', nameEn: '200 Credits', nameAr: '200 رصيد', credits: 200, priceUsd: 10 },
                          { id: 'pack_500', nameEn: '500 Credits', nameAr: '500 رصيد', credits: 500, priceUsd: 25 },
                          { id: 'pack_1500', nameEn: '1,500 Credits', nameAr: '1,500 رصيد', credits: 1500, priceUsd: 70 },
                        ]
                    ).map((pk) => (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => setSelectedPackId(pk.id)}
                        className={`p-3 rounded-xl border text-start transition-all ${
                          selectedPackId === pk.id
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 ring-1 ring-teal-600'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {pk.credits.toLocaleString()} {isAr ? 'رصيد' : 'Credits'}
                        </div>
                        <div className="text-sm font-extrabold text-teal-700 dark:text-teal-300 mt-0.5">
                          {formatAmount(pk.priceUsd)}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {methodOptions.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTopupMethod(m.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                          topupMethod === m.id
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {m.icon}
                        <span className="truncate">{isAr ? m.ar : m.en}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={topupRefCode}
                      onChange={(e) => setTopupRefCode(e.target.value)}
                      placeholder={isAr ? 'مرجع العملية (4 أحرف+ للتفعيل الفوري)' : 'Payment ref (4+ chars for instant card credit)'}
                      className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={(e) => handleReceiptFileChange(e.target.files?.[0] || null, 'topup')}
                      className="text-xs text-slate-600 dark:text-slate-300 file:me-2 file:px-2.5 file:py-1.5 file:rounded-lg file:border-0 file:bg-teal-50 dark:file:bg-teal-950 file:text-teal-700 dark:file:text-teal-300 file:font-semibold"
                    />
                  </div>
                  {topupReceiptName && (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400">✓ {topupReceiptName}</div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-60"
                    >
                      {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Coins className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'شحن الرصيد الآن' : 'Purchase Credit Pack'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Collapsible 3-Column AI Pricing Transparency Drawer */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPricingExpanded((v) => !v)}
                  aria-expanded={pricingExpanded}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-900/70 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>
                      {isAr
                        ? 'عرض تسعير عمليات الذكاء الاصطناعي / View AI Pricing'
                        : 'View AI Pricing / عرض تسعير عمليات الذكاء الاصطناعي'}
                    </span>
                  </span>
                  {pricingExpanded ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {pricingExpanded && (
                  <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-950">
                    {pricingCatalog.length > 0 ? (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="text-start px-3 py-2">{isAr ? 'العملية الذكية (AI Tool)' : 'AI Operation'}</th>
                              <th className="text-start px-3 py-2">{isAr ? 'الرصيد / تكلفة المساحة' : 'Workspace Credits & Cost'}</th>
                              <th className="text-start px-3 py-2">{isAr ? 'السعر المقترح للعميل' : 'Suggested Client Price'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {pricingCatalog.map((item) => (
                              <tr key={item.toolKey}>
                                <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                                  {isAr ? item.labelAr : item.labelEn}
                                </td>
                                <td className="px-3 py-2 font-mono font-bold text-teal-700 dark:text-teal-300">
                                  {item.workspaceCreditsCost} cr (${item.workspaceChargeUsd.toFixed(2)})
                                </td>
                                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                                  {item.suggestedClientPriceHint || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {Object.entries(creditCosts).map(([key, meta]) => (
                          <div
                            key={key}
                            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-slate-700 dark:text-slate-300 leading-snug">
                              {isAr ? meta.labelAr : meta.labelEn}
                            </span>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-full font-mono font-bold text-[11px] ${
                                meta.credits === 0
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : meta.credits <= 2
                                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                                  : meta.credits <= 10
                                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                  : 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                              }`}
                            >
                              {meta.credits === 0 ? (isAr ? 'مجاني (0)' : '0 Free') : `${meta.credits} cr`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Per-Client Cost Visibility & Recent Ledger */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'استهلاك الرصيد حسب العميل' : 'Per-Client AI Cost Breakdown'}
                  </h3>
                  {byClient.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
                      {isAr ? 'لا يوجد استهلاك مسجّل بعد.' : 'No metered AI usage recorded yet.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="text-start px-3 py-2">{isAr ? 'العميل' : 'Client ID'}</th>
                            <th className="text-start px-3 py-2">{isAr ? 'مشمول' : 'Included'}</th>
                            <th className="text-start px-3 py-2">PAYG</th>
                            <th className="text-start px-3 py-2">{isAr ? 'الإجمالي' : 'Total'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {byClient.map((row) => (
                            <tr key={row.customerId}>
                              <td className="px-3 py-2 font-mono font-semibold">{row.customerId}</td>
                              <td className="px-3 py-2">{row.includedCredits}</td>
                              <td className="px-3 py-2">
                                {row.paygCredits} {row.estimatedPaygUsd > 0 ? `(${formatAmount(row.estimatedPaygUsd)})` : ''}
                              </td>
                              <td className="px-3 py-2 font-bold">{row.totalCredits} cr</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'أحدث عمليات استهلاك الرصيد' : 'Recent Metered AI Credit Ledger'}
                  </h3>
                  {recentLedger.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
                      {isAr ? 'سجل الاستهلاك فارغ حالياً.' : 'Credit ledger is empty.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-60 overflow-y-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                          <tr>
                            <th className="text-start px-3 py-2">{isAr ? 'العملية' : 'Action'}</th>
                            <th className="text-start px-3 py-2">{isAr ? 'الرصيد' : 'Credits'}</th>
                            <th className="text-start px-3 py-2">{isAr ? 'المحفظة' : 'Bucket'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {recentLedger.slice(0, 15).map((entry) => (
                            <tr key={entry.id}>
                              <td className="px-3 py-2">
                                <div className="font-semibold">{entry.actionType}</div>
                                {entry.customerId && (
                                  <div className="text-[10px] font-mono text-slate-500">{entry.customerId}</div>
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold">-{entry.creditsUsed}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                                    entry.bucket === 'payg'
                                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                      : 'bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300'
                                  }`}
                                >
                                  {entry.bucket === 'payg' ? 'PAYG' : isAr ? 'مشمول' : 'Included'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === 'subscription' && !isClientOnly ? (
            <>
              {/* Current Billing Summary Card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    {isAr ? 'الباقة الحالية' : 'Current Plan'}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-lg font-bold text-slate-900 dark:text-slate-100 capitalize">
                      {billing?.subscriptionTier || selectedTier}
                    </span>
                    {renderStatusPill(billing?.subscriptionStatus || 'trialing')}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {isAr
                      ? `الدورة: ${billing?.billingCycle === 'annual' ? 'سنوية (خصم 20%)' : 'شهرية'}`
                      : `Cycle: ${billing?.billingCycle === 'annual' ? 'Annual (Save 20%)' : 'Monthly'}`}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    <span>{isAr ? 'حالة الفترة التجريبية (30 يوماً)' : '30-Day Trial Status'}</span>
                  </div>
                  <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                    {billing?.subscriptionStatus === 'active'
                      ? isAr
                        ? 'اشتراك مدفوع نشط'
                        : 'Active Paid Plan'
                      : billing?.subscriptionStatus === 'free'
                      ? isAr
                        ? 'باقة مجانية دائمة'
                        : 'Free Forever Tier'
                      : billing?.subscriptionStatus === 'expired'
                      ? isAr
                        ? 'انتهت الفترة التجريبية'
                        : 'Trial Expired'
                      : isAr
                      ? `متبقي ${billing?.trialDaysRemaining ?? 30} يوماً`
                      : `${billing?.trialDaysRemaining ?? 30} days remaining`}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {isAr
                      ? 'فترة تجريبية واحدة (30 يوماً) لكل حساب وكالة.'
                      : '1 one-time 30-day trial per agency account.'}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{isAr ? 'الرصيد الشهري المشمول' : 'Monthly AI Credit Allowance'}</span>
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {incRem.toLocaleString()} / {incMonthly.toLocaleString()} {isAr ? 'رصيد' : 'credits'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {isAr
                      ? 'العرض والتصدير ودفع الفواتير واستعادة كلمة المرور متاحة دائماً.'
                      : 'Viewing, exports, payments & password reset remain always accessible.'}
                  </div>
                </div>
              </div>

              {/* Plan Tier & Billing Cycle Selection */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? '1. اختر الباقة ودورة الفوترة' : '1. Choose Plan & Billing Cycle'}
                  </h3>
                  <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                        billingCycle === 'monthly'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      {isAr ? 'شهري' : 'Monthly'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                        billingCycle === 'annual'
                          ? 'bg-teal-700 text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      {isAr ? 'سنوي (وفر 20%)' : 'Annual (Save 20%)'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {effectivePlans.map((plan) => {
                    const isSelected = selectedTier === plan.id;
                    const priceShown =
                      billingCycle === 'annual' ? plan.annualMonthlyUsd : plan.monthlyPriceUsd;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedTier(plan.id)}
                        className={`text-start p-4 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30 ring-1 ring-teal-600'
                            : 'border-slate-200 dark:border-slate-800 hover:border-teal-400'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {isAr ? plan.nameAr : plan.nameEn}
                            </span>
                            {(plan.isFeatured || plan.id === 'growth') && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">
                                {isAr
                                  ? plan.badgeAr || 'الأكثر طلباً'
                                  : plan.badgeEn || 'Popular'}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 text-lg font-extrabold text-teal-700 dark:text-teal-300">
                            {plan.monthlyPriceUsd === 0
                              ? isAr
                                ? 'مجاني ($0)'
                                : 'Free ($0)'
                              : `${formatAmount(priceShown)}/${isAr ? 'شهر' : 'mo'}`}
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                            ⚡ {plan.includedCreditsMonthly.toLocaleString()} {isAr ? 'رصيد AI / شهر + PAYG' : 'AI credits / mo + PAYG'}
                          </div>
                          {plan.trialDays > 0 && plan.monthlyPriceUsd > 0 && (
                            <div className="text-[11px] text-teal-700 dark:text-teal-300 mt-0.5">
                              {isAr
                                ? `تجربة مجانية ${plan.trialDays} يوماً`
                                : `${plan.trialDays}-day free trial`}
                            </div>
                          )}
                          {plan.monthlyPriceUsd > 0 && billingCycle === 'annual' && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {isAr
                                ? `يُدفع سنوياً: ${formatAmount(plan.annualTotalUsd)}`
                                : `Billed annually: ${formatAmount(plan.annualTotalUsd)}`}
                            </div>
                          )}
                        </div>
                        {plan.limits && (
                          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                            {plan.limits.customers && <div>• {plan.limits.customers}</div>}
                            {plan.limits.teamSeats && <div>• {plan.limits.teamSeats}</div>}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Payment Method & Checkout Form */}
              <form
                onSubmit={handleSubmitSubscriptionPayment}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? '2. اختر طريقة الدفع وسجّل المرجع' : '2. Select Payment Method & Submit'}
                  </h3>
                  <span className="text-xs font-bold text-teal-700 dark:text-teal-300">
                    {isAr ? 'الإجمالي المستحق:' : 'Amount Due:'}{' '}
                    {checkoutTotalUsd === 0 ? (isAr ? 'مجاني ($0)' : 'Free ($0)') : formatAmount(checkoutTotalUsd)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {methodOptions.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        paymentMethod === m.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-500'
                      }`}
                    >
                      {m.icon}
                      <span className="truncate">{isAr ? m.ar : m.en}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'مرجع العملية / رقم الحوالة' : 'Payment Reference / Transaction ID'}
                    </label>
                    <input
                      type="text"
                      value={referenceCode}
                      onChange={(e) => setReferenceCode(e.target.value)}
                      placeholder={isAr ? 'مثال: CARD-884210 أو IBAN-2026' : 'e.g. CARD-884210 or IBAN-2026'}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'إرفاق إيصال (اختياري · PNG/JPEG/WebP/PDF)' : 'Attach Receipt (Optional · PNG/JPEG/WebP/PDF)'}
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={(e) => handleReceiptFileChange(e.target.files?.[0] || null, 'subscription')}
                      className="w-full text-xs text-slate-600 dark:text-slate-300 file:me-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-teal-50 dark:file:bg-teal-950 file:text-teal-700 dark:file:text-teal-300 file:font-semibold"
                    />
                    {receiptFileName && (
                      <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                        ✓ {receiptFileName}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'ملاحظات الدفع' : 'Payment Notes'}
                  </label>
                  <input
                    type="text"
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder={isAr ? 'مثال: تحويل عبر بنك الكريمي / بطاقة شركة' : 'e.g. Paid via corporate card / bank transfer'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>
                      {selectedTier === 'free'
                        ? isAr
                          ? 'تفعيل الباقة المجانية ($0)'
                          : 'Switch to Free Plan ($0)'
                        : isAr
                        ? `تسجيل الدفع وتفعيل ${selectedPlanObj.nameAr}`
                        : `Submit Payment for ${selectedPlanObj.nameEn}`}
                    </span>
                  </button>
                </div>
              </form>

              {/* Subscription & Top-Up Payment History */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-teal-600" />
                  <span>{isAr ? 'سجل مدفوعات الاشتراك وشحن PAYG' : 'Subscription & PAYG Payment History'}</span>
                </h3>
                {subPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
                    {isAr ? 'لا توجد مدفوعات مسجلة بعد.' : 'No subscription or top-up payments recorded yet.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="text-start px-3 py-2">{isAr ? 'الرمز' : 'Code'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'البند' : 'Item'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'المبلغ' : 'Amount'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'الطريقة / المرجع' : 'Method / Ref'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'الحالة' : 'Status'}</th>
                          {isSuperAdmin && <th className="text-start px-3 py-2">{isAr ? 'اعتماد' : 'Verify'}</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {subPayments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono font-semibold">{p.paymentCode}</td>
                            <td className="px-3 py-2 capitalize">
                              {p.tier === 'payg_topup' ? (isAr ? 'شحن PAYG' : 'PAYG Top-Up') : `${p.tier} (${p.billingCycle})`}
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              {p.amountLocal.toLocaleString()} {p.currency}
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-medium">{p.paymentMethod}</span>
                              {p.referenceCode && <span className="text-slate-500"> · {p.referenceCode}</span>}
                            </td>
                            <td className="px-3 py-2">{renderStatusPill(p.status)}</td>
                            {isSuperAdmin && (
                              <td className="px-3 py-2">
                                {p.status !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleVerifySubscriptionPayment(p.id, 'paid')}
                                    className="px-2 py-1 text-[11px] font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                                  >
                                    {isAr ? 'اعتماد' : 'Mark Paid'}
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Client Invoice & Quote Payments Tab */
            <div className="space-y-6">
              <form
                onSubmit={handleSubmitClientPayment}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-teal-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr
                      ? `تسجيل دفعة فاتورة / عرض سعر لدى ${tenantName}`
                      : `Submit Invoice / Quote Payment to ${tenantName}`}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'رقم الفاتورة / عرض السعر' : 'Invoice / Quote Ref'}
                    </label>
                    <input
                      type="text"
                      value={invoiceRef}
                      onChange={(e) => setInvoiceRef(e.target.value)}
                      placeholder="INV-2026-001"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'المبلغ (بالدولار USD)' : 'Amount (USD)'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={clientAmountUsd}
                      onChange={(e) => setClientAmountUsd(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <div className="mt-0.5 text-[11px] text-teal-700 dark:text-teal-300">
                      ≈ {formatAmount(Number(clientAmountUsd) || 0)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'البريد الإلكتروني للعميل' : 'Client Email'}
                    </label>
                    <input
                      type="email"
                      value={clientEmailInput}
                      onChange={(e) => setClientEmailInput(e.target.value)}
                      readOnly={isClientOnly && Boolean(clientUser?.email)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {methodOptions.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setClientMethod(m.id)}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        clientMethod === m.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {m.icon}
                      <span className="truncate">{isAr ? m.ar : m.en}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'مرجع التحويل / رقم العملية' : 'Payment Reference Code'}
                    </label>
                    <input
                      type="text"
                      value={clientRefCode}
                      onChange={(e) => setClientRefCode(e.target.value)}
                      placeholder="REF-774120"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'رفع إيصال الدفع (اختياري)' : 'Upload Receipt (Optional)'}
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={(e) => handleReceiptFileChange(e.target.files?.[0] || null, 'client')}
                      className="w-full text-xs text-slate-600 dark:text-slate-300 file:me-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-teal-50 dark:file:bg-teal-950 file:text-teal-700 dark:file:text-teal-300 file:font-semibold"
                    />
                    {clientReceiptName && (
                      <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                        ✓ {clientReceiptName}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'ملاحظات' : 'Notes'}
                  </label>
                  <input
                    type="text"
                    value={clientNotes}
                    onChange={(e) => setClientNotes(e.target.value)}
                    placeholder={isAr ? 'تفاصيل الحوالة أو الحملة' : 'Transfer or campaign invoice notes'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Receipt className="w-4 h-4" />}
                    <span>{isAr ? 'إرسال إشعار الدفع' : 'Submit Invoice Payment'}</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'سجل مدفوعات العملاء' : 'Client Invoice Payment History'}
                </h3>
                {clientPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
                    {isAr ? 'لا توجد مدفوعات فواتير مسجلة حالياً.' : 'No client invoice payments recorded yet.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="text-start px-3 py-2">{isAr ? 'الرمز / الفاتورة' : 'Code / Invoice'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'العميل' : 'Client'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'المبلغ' : 'Amount'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'الطريقة / المرجع' : 'Method / Ref'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'الحالة' : 'Status'}</th>
                          {!isClientOnly && <th className="text-start px-3 py-2">{isAr ? 'إجراء' : 'Action'}</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {clientPayments.map((cp) => (
                          <tr key={cp.id}>
                            <td className="px-3 py-2">
                              <div className="font-mono font-semibold">{cp.paymentCode}</div>
                              <div className="text-[11px] text-slate-500">{cp.invoiceRef}</div>
                            </td>
                            <td className="px-3 py-2">
                              <div>{cp.customerEmail || '—'}</div>
                              {cp.customerId && <div className="text-[10px] font-mono text-slate-500">{cp.customerId}</div>}
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              {cp.amountLocal.toLocaleString()} {cp.currency}
                            </td>
                            <td className="px-3 py-2">
                              <span>{cp.paymentMethod}</span>
                              {cp.referenceCode && <span className="text-slate-500"> · {cp.referenceCode}</span>}
                            </td>
                            <td className="px-3 py-2">{renderStatusPill(cp.status)}</td>
                            {!isClientOnly && (
                              <td className="px-3 py-2 space-x-1">
                                {cp.status !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleVerifyClientPayment(cp.id, 'paid')}
                                    className="px-2 py-1 text-[11px] font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                                  >
                                    {isAr ? 'اعتماد' : 'Verify Paid'}
                                  </button>
                                )}
                                {cp.status === 'pending_verification' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleVerifyClientPayment(cp.id, 'failed')}
                                    className="px-2 py-1 text-[11px] font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white"
                                  >
                                    {isAr ? 'رفض' : 'Reject'}
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
