import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Lock,
  RefreshCw,
  Sparkles,
  Unlock,
  Wallet,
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
  onOpenBillingModal?: () => void;
}

/**
 * Compact Workspace Billing Status Chip + Conditional Non-Blocking Warning Strip.
 * Full payment methods, receipt uploads, and pricing table are opened Just-in-Time
 * inside BillingPaymentModal (when clicking the status pill or upon HTTP 402).
 */
export const WorkspaceAiBillingGate: React.FC<WorkspaceAiBillingGateProps> = ({
  workspaceSlug,
  workspaceLabel,
  uiLang,
  authHeaders,
  onOpenBillingModal,
}) => {
  const isAr = uiLang === 'ar';
  const [snapshot, setSnapshot] = useState<WorkspaceAiBillingSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
            isAr
              ? `تعذر تحميل حالة الفوترة والرصيد (HTTP ${res.status}).`
              : `Unable to load billing & credit status (HTTP ${res.status}).`,
            isAr
          )
        );
      }
    } catch {
      setLoadError(
        isAr
          ? 'تعذر الاتصال بالخادم للتحقق من حالة الفوترة والرصيد.'
          : 'Network error checking billing & credit status.'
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
  const freeAuditsUsed = policy?.freeStarterAuditsUsed ?? 0;
  const freePlansUsed = policy?.freeStarterPlansUsed ?? 0;
  const availCredits = snapshot?.balance?.availableCredits ?? 0;
  const pendingSubmissions = (snapshot?.submissions || []).filter((s) => s.status === 'pending_review').length;

  const isSuspended = billingStatus === 'suspended';
  const isGrace = billingStatus === 'grace';
  const isUnlocked =
    !isSuspended &&
    (billingMode === 'postpaid'
      ? creditLimitUsd > postpaidUnpaidUsd
      : Boolean(snapshot?.balance?.aiGenerationEnabled));

  return (
    <div data-testid="workspace-ai-billing-gate" className="space-y-2 no-print">
      {/* Compact Single-Line Status Chip Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-2xs text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Billing Mode + Balance Pill */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold ${
              isSuspended
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                : isUnlocked
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200/70 dark:border-emerald-800/60'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
            title={workspaceLabel}
          >
            {isSuspended ? (
              <Lock className="w-3 h-3 shrink-0" />
            ) : isUnlocked ? (
              <Unlock className="w-3 h-3 shrink-0" />
            ) : (
              <Sparkles className="w-3 h-3 shrink-0 text-amber-500" />
            )}
            <span>
              {billingMode === 'postpaid'
                ? isAr
                  ? `آجل · مستحق $${postpaidUnpaidUsd.toFixed(2)} / $${creditLimitUsd.toFixed(2)}`
                  : `Postpaid · $${postpaidUnpaidUsd.toFixed(2)} / $${creditLimitUsd.toFixed(2)}`
                : isAr
                ? `مسبق الدفع · ${availCredits.toLocaleString()} رصيد`
                : `Prepaid · ${availCredits.toLocaleString()} credits`}
            </span>
          </span>

          {/* Free Starter Allowance Pill */}
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium bg-teal-50/90 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border border-teal-200/60 dark:border-teal-800/50">
            {isAr
              ? `مجاني: عميل ${activeClientsCount}/${freeClientQuota} · فحص ${freeAuditsUsed}/1 · خطة ${freePlansUsed}/1`
              : `Free Starter: Client ${activeClientsCount}/${freeClientQuota} · Audit ${freeAuditsUsed}/1 · Plan ${freePlansUsed}/1`}
          </span>

          {pendingSubmissions > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200">
              <Clock className="w-3 h-3" />
              {isAr ? `${pendingSubmissions} قيد المراجعة` : `${pendingSubmissions} pending review`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadBilling()}
            disabled={loading}
            title={isAr ? 'تحديث الرصيد' : 'Refresh billing status'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onOpenBillingModal?.()}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white transition-colors"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{isAr ? 'الرصيد والفوترة و PAYG' : 'Credits, Billing & PAYG'}</span>
          </button>
        </div>
      </div>

      {/* Conditional Non-Blocking Warning Strip: Load Error Only */}
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs text-red-700 dark:text-red-300"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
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

      {/* Conditional Non-Blocking Warning Strip: Monthly Grace Period */}
      {isGrace && !isSuspended && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-100"
        >
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            {isAr
              ? `فترة السماح الشهرية نشطة (${policy?.graceDays ?? 7} أيام) · المستحق $${postpaidUnpaidUsd.toFixed(2)} · نهاية السماح: ${policy?.graceDeadlineAt ? policy.graceDeadlineAt.slice(0, 10) : '—'}`
              : `Monthly grace period active (${policy?.graceDays ?? 7}d) · Unpaid $${postpaidUnpaidUsd.toFixed(2)} · Grace ends: ${policy?.graceDeadlineAt ? policy.graceDeadlineAt.slice(0, 10) : '—'}`}
          </span>
          <button
            type="button"
            onClick={() => onOpenBillingModal?.()}
            className="font-bold underline shrink-0"
          >
            {isAr ? 'تسوية الآن' : 'Settle Now'}
          </button>
        </div>
      )}

      {/* Conditional Non-Blocking Warning Strip: Suspended Account */}
      {isSuspended && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs text-rose-900 dark:text-rose-100"
        >
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            {isAr
              ? `الحساب موقوف مؤقتاً (${policy?.billingLockReason || 'رصيد شهري متأخر'}) — العرض والتصدير وإرسال الإيصال متاحة.`
              : `Billing suspended (${policy?.billingLockReason || 'overdue monthly balance'}) — read-only views, exports & payment submission remain open.`}
          </span>
          <button
            type="button"
            onClick={() => onOpenBillingModal?.()}
            className="font-bold underline shrink-0"
          >
            {isAr ? 'السداد لفك الإيقاف تلقائياً' : 'Pay to Auto-Unlock'}
          </button>
        </div>
      )}
    </div>
  );
};
