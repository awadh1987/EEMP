import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  FileText,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Unlock,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import { extractApiErrorMessage } from '../utils/authHeaders';

export interface AiPaymentMethod {
  id: string;
  nameEn: string;
  nameAr: string;
  badgeEn: string;
  badgeAr: string;
  accountName: string;
  accountDetailsEn: string;
  accountDetailsAr: string;
  instructionsEn: string;
  instructionsAr: string;
  referenceHint: string;
  requiresProof: boolean;
  isConfigured: boolean;
}

export interface AiPricingItem {
  toolKey: string;
  labelEn: string;
  labelAr: string;
  googleCostUsdEst: number;
  workspaceCreditsCost: number;
  workspaceChargeUsd: number;
  estimatedPlatformMarginUsd: number;
  suggestedClientPriceHint: string;
  isActive: boolean;
}

export interface AiPaymentSubmission {
  id: number;
  submissionCode: string;
  agencySlug: string;
  paymentMethod: string;
  amountUsd: number;
  currency: string;
  amountLocal: number;
  creditsRequested: number;
  referenceCode: string;
  hasProof: boolean;
  proofFilename: string;
  notes: string;
  status: 'pending_review' | 'approved' | 'rejected';
  rejectionReason: string;
  submittedBy: string;
  reviewedBy: string;
  createdAt: string | null;
  reviewedAt: string | null;
}

export interface AiUsageLedgerRow {
  id: number;
  reservationId: string;
  toolKey: string;
  creditsReserved: number;
  creditsSettled: number;
  googleCostUsdEst: number;
  status: 'reserved' | 'settled' | 'refunded';
  reason: string;
  createdAt: string | null;
}

export interface TenantBillingPolicyInfo {
  tenantSlug: string;
  billingMode: 'prepaid' | 'postpaid';
  monthlyCycleAnchor: number;
  graceDays: number;
  creditLimitUsd: number;
  postpaidUnpaidUsd: number;
  billingStatus: 'active' | 'grace' | 'suspended';
  billingDueAt: string | null;
  graceDeadlineAt: string | null;
  billingLockedAt: string | null;
  billingLockReason: string;
  freeClientQuota: number;
  freeStarterClientId: string;
  freeStarterAuditsUsed: number;
  freeStarterPlansUsed: number;
  activeClientsCount?: number;
}

interface WorkspaceAiBillingSnapshot {
  workspaceSlug: string;
  creditUnitPriceUsd: number;
  balance: {
    creditsBalance: number;
    reservedCredits: number;
    availableCredits: number;
    totalCredited: number;
    totalConsumed: number;
    isUnlocked: boolean;
    aiGenerationEnabled: boolean;
  };
  billingPolicy?: TenantBillingPolicyInfo;
  topupPacks: Array<{
    id: string;
    nameEn: string;
    nameAr: string;
    credits: number;
    priceUsd: number;
  }>;
  paymentMethods: AiPaymentMethod[];
  pricingCatalog: AiPricingItem[];
  submissions: AiPaymentSubmission[];
  usageLedger: AiUsageLedgerRow[];
}

interface WorkspaceAiBillingGateProps {
  workspaceSlug: string;
  workspaceLabel: string;
  uiLang: UiLanguage;
  authHeaders?: Record<string, string>;
  compactWhenUnlocked?: boolean;
}

export const WorkspaceAiBillingGate: React.FC<WorkspaceAiBillingGateProps> = ({
  workspaceSlug,
  workspaceLabel,
  uiLang,
  authHeaders,
  compactWhenUnlocked = true,
}) => {
  const isAr = uiLang === 'ar';
  const [snapshot, setSnapshot] = useState<WorkspaceAiBillingSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string>('bank_transfer');
  const [selectedPackId, setSelectedPackId] = useState<string>('pack_500');
  const [currency, setCurrency] = useState<string>('USD');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [proofDataUrl, setProofDataUrl] = useState<string>('');
  const [proofFilename, setProofFilename] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    if (!workspaceSlug || workspaceSlug === 'eemp') return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(workspaceSlug)}/ai-billing`, {
        headers: { ...(authHeaders || {}), 'X-Tenant-Slug': workspaceSlug },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSnapshot(data as WorkspaceAiBillingSnapshot);
      } else {
        setLoadError(
          extractApiErrorMessage(
            data,
            isAr ? `تعذر تحميل حالة رصيد الذكاء الاصطناعي (HTTP ${res.status}).` : `Unable to load AI billing status (HTTP ${res.status}).`,
            isAr
          )
        );
      }
    } catch {
      setLoadError(
        isAr ? 'تعذر الاتصال بالخادم للتحقق من حالة رصيد الذكاء الاصطناعي.' : 'Network error checking AI billing status.'
      );
    } finally {
      setLoading(false);
    }
  }, [workspaceSlug, authHeaders, isAr]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  if (!workspaceSlug || workspaceSlug === 'eemp') {
    return null;
  }

  const policy = snapshot?.billingPolicy;
  const billingMode = policy?.billingMode || 'prepaid';
  const billingStatus = policy?.billingStatus || 'active';
  const creditLimitUsd = policy?.creditLimitUsd ?? 0;
  const postpaidUnpaidUsd = policy?.postpaidUnpaidUsd ?? 0;
  const freeClientQuota = policy?.freeClientQuota ?? 1;
  const activeClientsCount = policy?.activeClientsCount ?? 0;
  const isSuspended = billingStatus === 'suspended';
  const isGrace = billingStatus === 'grace';
  const isUnlocked =
    !isSuspended &&
    (billingMode === 'postpaid'
      ? creditLimitUsd > postpaidUnpaidUsd
      : Boolean(snapshot?.balance?.aiGenerationEnabled));
  const availCredits = snapshot?.balance?.availableCredits ?? 0;
  const reservedCredits = snapshot?.balance?.reservedCredits ?? 0;
  const showFullGate = !isUnlocked || isGrace || isSuspended || !compactWhenUnlocked || expanded;

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => { });
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleProofFile = (file: File | null) => {
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setFeedback({
        ok: false,
        text: isAr ? 'حجم ملف الإيصال يجب ألا يتجاوز 2.5 ميجابايت.' : 'Payment proof file must be under 2.5 MB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofDataUrl(reader.result);
        setProofFilename(file.name);
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referenceCode.trim() || referenceCode.trim().length < 3) {
      setFeedback({
        ok: false,
        text: isAr ? 'يرجى إدخال رقم مرجع التحويل أو العملية (3 أحرف على الأقل).' : 'Please enter your transaction reference code (at least 3 chars).',
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(workspaceSlug)}/ai-billing/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}) },
        body: JSON.stringify({
          paymentMethod: selectedMethod,
          packId: selectedPackId,
          currency,
          referenceCode: referenceCode.trim(),
          proofDataUrl,
          proofFilename,
          notes: notes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(extractApiErrorMessage(data, 'Submission failed', isAr));
      }
      setReferenceCode('');
      setNotes('');
      setProofDataUrl('');
      setProofFilename('');
      setFeedback({
        ok: true,
        text: isAr
          ? `تم إرسال إيصال السداد (${data.submission?.submissionCode || ''}) وهو الآن بانتظار موافقة إدارة EEMP لتفعيل الرصيد.`
          : `Payment proof (${data.submission?.submissionCode || ''}) submitted! Status: pending_review awaiting EEMP Admin approval.`,
      });
      await loadBilling();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit payment proof.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const activeMethodObj =
    snapshot?.paymentMethods?.find((m) => m.id === selectedMethod) || snapshot?.paymentMethods?.[0];

  return (
    <section
      data-testid="workspace-ai-billing-gate"
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-all ${isUnlocked
        ? 'bg-white dark:bg-slate-900 border-teal-200 dark:border-teal-800/80 shadow-xs'
        : 'bg-amber-50/90 dark:bg-amber-950/30 border-2 border-amber-400/80 dark:border-amber-600/70 shadow-md'
        }`}
    >
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void loadBilling()}
            className="underline font-semibold shrink-0"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}
      {isSuspended && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-100 space-y-1"
        >
          <p className="font-bold flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            {isAr
              ? `الحساب موقوف مؤقتاً (Suspended) — ${policy?.billingLockReason || 'تجاوز فترة السماح الشهرية'}`
              : `Account Suspended — ${policy?.billingLockReason || 'Monthly balance overdue past grace period'}`}
          </p>
          <p className="text-rose-700 dark:text-rose-200/90">
            {isAr
              ? `الرصيد المستحق: $${postpaidUnpaidUsd.toFixed(2)}. العرض للقراءة فقط والتصدير وإرسال إيصال الدفع متاحة دائماً، وسيتم فك الإيقاف تلقائياً فور اعتماد السداد.`
              : `Unpaid balance: $${postpaidUnpaidUsd.toFixed(2)}. Read-only views, existing exports, and payment proof submission remain unlocked — verified settlement auto-unlocks your workspace.`}
          </p>
        </div>
      )}
      {isGrace && !isSuspended && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-100/70 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100"
        >
          <p className="font-bold flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            {isAr
              ? `فترة السماح الشهرية نشطة (${policy?.graceDays ?? 7} أيام) — المستحق $${postpaidUnpaidUsd.toFixed(2)}`
              : `Monthly Grace Period Active (${policy?.graceDays ?? 7} days) — Unpaid $${postpaidUnpaidUsd.toFixed(2)}`}
          </p>
          <p className="text-amber-800 dark:text-amber-200/90 mt-0.5">
            {isAr
              ? `تاريخ الاستحقاق: ${policy?.billingDueAt ? policy.billingDueAt.slice(0, 10) : '—'} · نهاية السماح: ${policy?.graceDeadlineAt ? policy.graceDeadlineAt.slice(0, 10) : '—'}. سدّد قبل نهاية فترة السماح لتجنب الإيقاف التلقائي.`
              : `Due date: ${policy?.billingDueAt ? policy.billingDueAt.slice(0, 10) : '—'} · Grace ends: ${policy?.graceDeadlineAt ? policy.graceDeadlineAt.slice(0, 10) : '—'}. Settle before the deadline to avoid automatic suspension.`}
          </p>
        </div>
      )}
      {/* Top Bar: Lock / Balance Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isSuspended
              ? 'bg-rose-600 text-white'
              : isUnlocked
                ? 'bg-teal-600 text-white'
                : 'bg-amber-500 text-slate-950'
              }`}
          >
            {isUnlocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isSuspended
                  ? isAr
                    ? `بوابة AI-API موقوفة مؤقتاً · ${workspaceLabel}`
                    : `AI-API Billing Suspended · ${workspaceLabel}`
                  : isUnlocked
                    ? isAr
                      ? `${billingMode === 'postpaid' ? 'فوترة AI-API الآجلة مفعّلة' : 'بوابة رصيد AI-API مفعّلة'} · ${workspaceLabel}`
                      : `${billingMode === 'postpaid' ? 'Postpaid AI-API Billing Active' : 'Prepaid AI-API Credits Active'} · ${workspaceLabel}`
                    : isAr
                      ? `أدوات توليد AI-API مقفلة — يلزم شحن الرصيد المسبق (${workspaceLabel})`
                      : `AI-API Generation Locked — Prepaid Credits Required (${workspaceLabel})`}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {billingMode === 'postpaid'
                  ? isAr
                    ? `آجل · حد $${creditLimitUsd.toFixed(2)} · مستحق $${postpaidUnpaidUsd.toFixed(2)}`
                    : `Postpaid · Limit $${creditLimitUsd.toFixed(2)} · Unpaid $${postpaidUnpaidUsd.toFixed(2)}`
                  : isAr
                    ? 'دفع مسبق (Prepaid)'
                    : 'Prepaid Mode'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200">
                {isAr
                  ? `عميل البداية المجاني: ${activeClientsCount}/${freeClientQuota} · فحص ${policy?.freeStarterAuditsUsed ?? 0}/1 · خطة ${policy?.freeStarterPlansUsed ?? 0}/1`
                  : `Free Starter Client: ${activeClientsCount}/${freeClientQuota} · Audit ${policy?.freeStarterAuditsUsed ?? 0}/1 · Plan ${policy?.freeStarterPlansUsed ?? 0}/1`}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${isUnlocked
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-200 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100'
                  }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>
                  {availCredits.toLocaleString()} {isAr ? 'رصيد متاح' : 'credits available'}
                  {reservedCredits > 0 ? ` (${reservedCredits} ${isAr ? 'محجوز' : 'reserved'})` : ''}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isUnlocked
                ? isAr
                  ? 'يتم حجز الرصيد تلقائياً قبل كل عملية AI-API واسترداده بالكامل عند الفشل (Reserve & Refund).'
                  : 'Credits are atomically reserved before AI-API calls, settled on success, and refunded automatically on failure.'
                : isAr
                  ? 'لبدء استخدام أدوات التوليد (فحص المواقع، الخطط، الجرافيك، فيديو 15 ثانية، الصوت)، سدّد عبر وسائل دفع EEMP وارفع إيصال السداد لاعتماده من الإدارة.'
                  : 'To unlock AI generation tools (URL audits, plans, graphics, 15s reels, audio), pay via EEMP payment methods and upload your proof for Admin approval.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadBilling()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
          {isUnlocked && compactWhenUnlocked && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>
                {expanded
                  ? isAr
                    ? 'إخفاء الشحن والأسعار'
                    : 'Hide Top-Up & Pricing'
                  : isAr
                    ? 'شحن رصيد / جدول الأسعار'
                    : 'Top-Up & 3-Way Pricing'}
              </span>
            </button>
          )}
        </div>
      </div>

      {showFullGate && (
        <div className="space-y-5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          {/* Row 1: Payment Methods + Proof Upload Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* EEMP Payment Methods */}
            <div className="lg:col-span-6 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-teal-600" />
                <span>{isAr ? '1. اختر وسيلة دفع EEMP' : '1. Choose EEMP Payment Method'}</span>
              </h4>
              <div className="space-y-2">
                {(snapshot?.paymentMethods || []).map((pm) => {
                  const active = selectedMethod === pm.id;
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setSelectedMethod(pm.id)}
                      className={`w-full text-start p-3 rounded-xl border transition-all ${active
                        ? 'bg-teal-50/90 dark:bg-teal-950/50 border-teal-500 ring-1 ring-teal-500'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {isAr ? pm.nameAr : pm.nameEn}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {isAr ? pm.badgeAr : pm.badgeEn}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed" dir="auto" style={{ unicodeBidi: 'plaintext' }}>
                        {isAr ? pm.accountDetailsAr : pm.accountDetailsEn}
                      </p>
                    </button>
                  );
                })}
              </div>

              {activeMethodObj && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {isAr ? 'رمز المرجع المخصص لوكالتك:' : 'Your Workspace Reference Code:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('ref', activeMethodObj.referenceHint)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-bold text-teal-700 dark:text-teal-300"
                    >
                      <span>{activeMethodObj.referenceHint}</span>
                      <Copy className="w-3 h-3" />
                      {copiedKey === 'ref' && <span className="text-emerald-600">{isAr ? 'نُسخ' : 'Copied'}</span>}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {isAr ? activeMethodObj.instructionsAr : activeMethodObj.instructionsEn}
                  </p>
                </div>
              )}
            </div>

            {/* Proof Upload Submission Form */}
            <form onSubmit={(e) => void handleSubmitProof(e)} className="lg:col-span-6 p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-teal-600" />
                <span>{isAr ? '2. رفع إيصال السداد لطلب التفعيل' : '2. Submit Payment Proof for Approval'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {isAr ? 'باقة الرصيد' : 'Credit Pack'}
                  </span>
                  <select
                    value={selectedPackId}
                    onChange={(e) => setSelectedPackId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    {(snapshot?.topupPacks || [
                      { id: 'pack_200', nameEn: '200 Credits ($10)', nameAr: '200 رصيد ($10)', credits: 200, priceUsd: 10 },
                      { id: 'pack_500', nameEn: '500 Credits ($25)', nameAr: '500 رصيد ($25)', credits: 500, priceUsd: 25 },
                      { id: 'pack_1500', nameEn: '1,500 Credits ($70)', nameAr: '1,500 رصيد ($70)', credits: 1500, priceUsd: 70 },
                    ]).map((p) => (
                      <option key={p.id} value={p.id}>
                        {isAr ? p.nameAr : p.nameEn} · ${p.priceUsd}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {isAr ? 'عملة التحويل' : 'Currency'}
                  </span>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="SAR">SAR (ر.س)</option>
                    <option value="AED">AED (د.إ)</option>
                    <option value="YER">YER (ر.ي)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isAr ? 'رقم الحوالة / المرجع البنكي *' : 'Transaction / Transfer Reference *'}
                </span>
                <input
                  type="text"
                  required
                  dir="auto"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder={isAr ? 'مثال: KRM-8849201 أو مرجع التحويل' : 'e.g. KRM-8849201 or bank receipt ref'}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isAr ? 'إرفاق صورة أو PDF للإيصال' : 'Attach Receipt Image or PDF'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(e) => handleProofFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 dark:text-slate-300 file:me-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-teal-50 dark:file:bg-teal-950/60 file:text-teal-700 dark:file:text-teal-200 file:font-semibold"
                  />
                  {proofFilename && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300 shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[110px]">{proofFilename}</span>
                    </span>
                  )}
                </div>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isAr ? 'ملاحظات إضافية (اختياري)' : 'Notes (optional)'}
                </span>
                <input
                  type="text"
                  dir="auto"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isAr ? 'اسم المحوّل أو اسم البنك' : 'Sender name or bank branch'}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </label>

              {feedback && (
                <div
                  className={`p-2.5 rounded-lg text-xs flex items-start gap-2 ${feedback.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                    }`}
                >
                  {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? isAr
                      ? 'جاري إرسال الإيصال...'
                      : 'Submitting Proof...'
                    : isAr
                      ? 'إرسال إثبات الدفع للمراجعة والاعتماد'
                      : 'Submit Payment Proof for EEMP Review'}
                </span>
              </button>
            </form>
          </div>

          {/* Row 2: 3-Way Per-Operation Pricing & Margin Visibility */}
          {snapshot?.pricingCatalog && snapshot.pricingCatalog.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-teal-600" />
                <span>
                  {isAr
                    ? 'تسعير عمليات الذكاء الاصطناعي والشفافية الثلاثية (تكلفة Google / شحن الوكالة / سعر البيع المقترح للعميل)'
                    : 'Per-Operation AI Pricing & 3-Way Margin Guide (Google Est. / Agency Charge / Suggested Client Resale)'}
                </span>
              </h4>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2 text-start font-bold">{isAr ? 'الأداة / العملية' : 'AI Tool / Operation'}</th>
                      <th className="px-3 py-2 text-start font-bold">{isAr ? 'تكلفة Google التقديرية' : 'Google API Est.'}</th>
                      <th className="px-3 py-2 text-start font-bold">{isAr ? 'خصم الوكالة (رصيد / $)' : 'Agency Charge'}</th>
                      <th className="px-3 py-2 text-start font-bold">{isAr ? 'نطاق البيع المقترح لعميلك' : 'Suggested Client Resale'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {snapshot.pricingCatalog.map((row) => (
                      <tr key={row.toolKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {isAr ? row.labelAr : row.labelEn}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{row.toolKey}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                          ~${row.googleCostUsdEst.toFixed(4)}
                        </td>
                        <td className="px-3 py-2 font-bold text-teal-700 dark:text-teal-300 font-mono">
                          {row.workspaceCreditsCost} cr (${row.workspaceChargeUsd.toFixed(2)})
                        </td>
                        <td className="px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-300">
                          {row.suggestedClientPriceHint}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Row 3: Recent Payment Proof Submissions Status */}
          {snapshot?.submissions && snapshot.submissions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span>{isAr ? 'حالة طلبات شحن الرصيد' : 'Payment Proof Submissions'}</span>
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {snapshot.submissions.slice(0, 6).map((sub) => (
                  <div
                    key={sub.id}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="font-mono">{sub.submissionCode}</span>
                        <span>· {sub.creditsRequested} cr (${sub.amountUsd})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {sub.paymentMethod} · Ref: <span className="font-mono">{sub.referenceCode}</span>
                      </div>
                      {sub.status === 'rejected' && sub.rejectionReason && (
                        <div className="text-[11px] text-red-600 dark:text-red-400" dir="auto" style={{ unicodeBidi: 'plaintext' }}>
                          {isAr ? 'سبب الرفض: ' : 'Reason: '}
                          {sub.rejectionReason}
                        </div>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${sub.status === 'approved'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                        : sub.status === 'rejected'
                          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                        }`}
                    >
                      {sub.status === 'approved' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : sub.status === 'rejected' ? (
                        <XCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>
                        {sub.status === 'approved'
                          ? isAr ? 'معتمد' : 'Approved'
                          : sub.status === 'rejected'
                            ? isAr ? 'مرفوض' : 'Rejected'
                            : isAr ? 'قيد المراجعة' : 'Pending Review'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reserve & Refund Usage Ledger preview */}
          {snapshot?.usageLedger && snapshot.usageLedger.length > 0 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <Building2 className="w-3.5 h-3.5 text-teal-600" />
              <span>
                {isAr ? 'آخر عمليات سجل الاستخدام (حجز/تسوية/استرداد):' : 'Recent reserve/settle/refund ledger:'}
              </span>
              {snapshot.usageLedger.slice(0, 4).map((u) => (
                <span
                  key={u.reservationId}
                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[10px]"
                >
                  {u.toolKey}: {u.status} ({u.status === 'refunded' ? '0' : u.creditsSettled} cr)
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
