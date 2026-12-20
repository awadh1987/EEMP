import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Globe,
  Landmark,
  Loader2,
  Lock,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  ApBankReconciliationPanel,
  BalanceSheetCashFlowPanel,
  GovernancePeriodsPanel,
  MultiCurrencyFxPanel,
} from './AccountingPhase23Panels';
import { useActionFeedback } from './BrandedActionFeedback';
import { CURRENCY_RATES } from '../data/landingDefaults';
import type {
  AccountingInvoice,
  CommerceAndAccountingSnapshot,
  EngagementModel,
  PaymentMethodId,
} from '../types/enterpriseOps';
import type { UiLanguage } from '../i18n/uiStrings';

interface AccountingSystemHubProps {
  uiLang: UiLanguage;
  snapshot: CommerceAndAccountingSnapshot;
  tenantSlug?: string;
  authHeaders?: Record<string, string>;
  studioNameEn: string;
  studioNameAr: string;
  loadError?: string | null;
  onReloadSnapshot?: () => void;
  onSnapshotUpdated: (next: CommerceAndAccountingSnapshot) => void;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function makeIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${rand}`;
}

export const AccountingSystemHub: React.FC<AccountingSystemHubProps> = ({
  uiLang,
  snapshot,
  tenantSlug,
  authHeaders,
  studioNameEn,
  studioNameAr,
  loadError,
  onReloadSnapshot,
  onSnapshotUpdated,
}) => {
  const isAr = uiLang === 'ar';
  const actionFeedback = useActionFeedback();
  const reqHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authHeaders || {}),
      ...(tenantSlug ? { 'X-Tenant-Slug': tenantSlug } : {}),
    }),
    [authHeaders, tenantSlug]
  );
  const [tab, setTab] = useState<
    'invoices' | 'ledger' | 'trial_balance' | 'pnl' | 'cash_flow' | 'expenses' | 'ap_bank' | 'fx' | 'governance'
  >('invoices');
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>('USD');
  const [statusMsg, setStatusMsgState] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const setStatusMsg = (next: { type: 'ok' | 'err'; text: string } | null) => {
    setStatusMsgState(next);
    if (next?.type === 'ok') {
      actionFeedback.showSuccess(next.text, next.text);
    } else if (next?.type === 'err') {
      actionFeedback.showError(next.text, next.text);
    }
  };

  // New Invoice Modal/Inline Form
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [invCompany, setInvCompany] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invModel, setInvModel] = useState<EngagementModel>('one_time');
  const [invDesc, setInvDesc] = useState('');
  const [invAmount, setInvAmount] = useState(1200);
  const [invTaxRate, setInvTaxRate] = useState(snapshot.defaultTaxRatePercent);
  const [submittingInv, setSubmittingInv] = useState(false);

  // Record Payment on Invoice
  const [settlingId, setSettlingId] = useState<string | null>(null);

  // New Expense Form
  const [expVendor, setExpVendor] = useState('');
  const [expCategory, setExpCategory] = useState<
    'ai_compute' | 'cloud_domains' | 'media_spend' | 'contractors' | 'payment_fees' | 'operations'
  >('ai_compute');
  const [expAmount, setExpAmount] = useState(250);
  const [expMethod, setExpMethod] = useState<PaymentMethodId>('bank_transfer');
  const [expNotes, setExpNotes] = useState('');
  const [submittingExp, setSubmittingExp] = useState(false);

  // Manual Journal Entry Composer
  const [jeDesc, setJeDesc] = useState('');
  const [jeDebitCode, setJeDebitCode] = useState('1010');
  const [jeCreditCode, setJeCreditCode] = useState('4020');
  const [jeAmount, setJeAmount] = useState(500);
  const [jeRequireApproval, setJeRequireApproval] = useState(false);
  const [submittingJe, setSubmittingJe] = useState(false);

  const fmt = (usd: number) => {
    const { symbol, rate } = CURRENCY_RATES[currency];
    const v = round2(usd * rate);
    return `${symbol}${v.toLocaleString(undefined, {
      minimumFractionDigits: currency === 'YER' ? 0 : 2,
      maximumFractionDigits: currency === 'YER' ? 0 : 2,
    })}`;
  };

  // Prefer server-side SQL Trial Balance (unbounded, exact Decimal) when present; fallback to client calc for legacy snapshots
  const trialBalance = useMemo(() => {
    if (snapshot.trialBalance && Array.isArray(snapshot.trialBalance.rows) && snapshot.trialBalance.rows.length > 0) {
      return {
        rows: snapshot.trialBalance.rows,
        grandDebits: snapshot.trialBalance.grandDebits,
        grandCredits: snapshot.trialBalance.grandCredits,
        isBalanced: snapshot.trialBalance.isBalanced,
      };
    }
    const debitMap = new Map<string, number>();
    const creditMap = new Map<string, number>();

    for (const je of snapshot.journalEntries) {
      for (const line of je.lines) {
        debitMap.set(line.accountCode, round2((debitMap.get(line.accountCode) || 0) + line.debitUsd));
        creditMap.set(
          line.accountCode,
          round2((creditMap.get(line.accountCode) || 0) + line.creditUsd)
        );
      }
    }

    const rows = snapshot.chartOfAccounts.map((acc) => {
      const totalDebit = debitMap.get(acc.code) || 0;
      const totalCredit = creditMap.get(acc.code) || 0;
      const net =
        acc.normalSide === 'debit'
          ? round2(totalDebit - totalCredit)
          : round2(totalCredit - totalDebit);
      return {
        ...acc,
        totalDebit,
        totalCredit,
        balanceUsd: net,
      };
    });

    const grandDebits = round2(rows.reduce((s, r) => s + r.totalDebit, 0));
    const grandCredits = round2(rows.reduce((s, r) => s + r.totalCredit, 0));
    return { rows, grandDebits, grandCredits, isBalanced: Math.abs(grandDebits - grandCredits) < 0.01 };
  }, [snapshot.trialBalance, snapshot.chartOfAccounts, snapshot.journalEntries]);

  const balanceOf = (code: string) =>
    trialBalance.rows.find((r) => r.code === code)?.balanceUsd || 0;

  const saasRevenueUsd = balanceOf('4010');
  const oneTimeRevenueUsd = balanceOf('4020');
  const totalRevenueUsd = round2(saasRevenueUsd + oneTimeRevenueUsd);
  const totalExpensesUsd = round2(
    trialBalance.rows
      .filter((r) => r.type === 'expense')
      .reduce((s, r) => s + r.balanceUsd, 0)
  );
  const netProfitUsd = round2(totalRevenueUsd - totalExpensesUsd);
  const cashTotalUsd = round2(balanceOf('1010') + balanceOf('1020'));
  const receivablesUsd = balanceOf('1100');
  const vatPayableUsd = balanceOf('2100');

  const handleIssueInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invCompany.trim() || !invDesc.trim()) return;
    setSubmittingInv(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/commerce/invoices', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdempotencyKey('inv') },
        body: JSON.stringify({
          tenantSlug,
          companyName: invCompany.trim(),
          clientName: invCompany.trim(),
          email: invEmail.trim(),
          engagementModel: invModel,
          currency,
          taxRatePercent: invTaxRate,
          lineItems: [{ description: invDesc.trim(), qty: 1, unitPriceUsd: invAmount }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to issue invoice.');
      onSnapshotUpdated(data.snapshot);
      setInvCompany('');
      setInvEmail('');
      setInvDesc('');
      setShowNewInvoice(false);
      setStatusMsg({
        type: 'ok',
        text: isAr
          ? `تم إصدار الفاتورة ${data.invoice.invoiceNumber} وترحيل قيد الذمم المدينة تلقائياً.`
          : `Issued invoice ${data.invoice.invoiceNumber} and posted Accounts Receivable journal entry.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Invoice error.' });
    } finally {
      setSubmittingInv(false);
    }
  };

  const handleRecordFullPayment = async (invoice: AccountingInvoice) => {
    setSettlingId(invoice.id);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/commerce/invoices/${invoice.id}/record-payment`, {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdempotencyKey(`pay-${invoice.id}`) },
        body: JSON.stringify({
          tenantSlug,
          amountUsd: round2(invoice.totalUsd - invoice.paidUsd),
          paymentMethod: invoice.paymentMethod || 'bank_transfer',
          paymentReference: `SET-${Date.now().toString().slice(-6)}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment recording failed.');
      onSnapshotUpdated(data.snapshot);
      setStatusMsg({
        type: 'ok',
        text: isAr
          ? `تم تحصيل الفاتورة ${invoice.invoiceNumber} وترحيل قيد النقدية/الذمم المدينة.`
          : `Settled ${invoice.invoiceNumber} and posted Cash/AR double-entry journal.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Settlement failed.' });
    } finally {
      setSettlingId(null);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expVendor.trim() || expAmount <= 0) return;
    setSubmittingExp(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/commerce/expenses', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdempotencyKey('exp') },
        body: JSON.stringify({
          tenantSlug,
          vendor: expVendor.trim(),
          category: expCategory,
          amountUsd: expAmount,
          paymentMethod: expMethod,
          notes: expNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save expense.');
      onSnapshotUpdated(data.snapshot);
      setExpVendor('');
      setExpNotes('');
      setStatusMsg({
        type: 'ok',
        text: isAr
          ? 'تم تسجيل المصروف وترحيله في دفتر الأستاذ العام بنجاح.'
          : 'Expense logged and balanced journal entry posted to General Ledger.',
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Expense failed.' });
    } finally {
      setSubmittingExp(false);
    }
  };

  const handlePostManualJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jeDesc.trim() || jeAmount <= 0 || jeDebitCode === jeCreditCode) return;
    setSubmittingJe(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/commerce/journal-entries', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdempotencyKey('je') },
        body: JSON.stringify({
          tenantSlug,
          description: jeDesc.trim(),
          requireApproval: jeRequireApproval,
          lines: [
            { accountCode: jeDebitCode, debitUsd: jeAmount, creditUsd: 0 },
            { accountCode: jeCreditCode, debitUsd: 0, creditUsd: jeAmount },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Journal entry rejected.');
      onSnapshotUpdated(data.snapshot);
      setJeDesc('');
      setStatusMsg({
        type: 'ok',
        text: isAr
          ? `تم ترحيل القيد اليدوي ${data.entry.entryNumber} بنجاح.`
          : `Posted balanced manual journal entry ${data.entry.entryNumber}.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Journal error.' });
    } finally {
      setSubmittingJe(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['EntryNumber', 'Date', 'Description', 'SourceRef', 'AccountCode', 'AccountName', 'DebitUSD', 'CreditUSD'];
    const rows: string[][] = [header];
    for (const je of snapshot.journalEntries) {
      for (const line of je.lines) {
        rows.push([
          je.entryNumber,
          je.date,
          `"${je.description.replace(/"/g, '""')}"`,
          je.sourceRef,
          line.accountCode,
          `"${line.accountName.replace(/"/g, '""')}"`,
          String(line.debitUsd),
          String(line.creditUsd),
        ]);
      }
    }
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eemp-general-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    actionFeedback.showSuccess('General Ledger CSV exported', 'تم تصدير دفتر الأستاذ العام CSV');
  };

  const handleDownloadInvoiceHtml = (inv: AccountingInvoice) => {
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const html = `<!doctype html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<title>${esc(inv.invoiceNumber)} — ${esc(studioNameEn)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; margin: 40px; max-width: 780px; }
  .header { display:flex; justify-content:space-between; border-bottom: 2px solid #0f766e; padding-bottom: 18px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 10px 8px; text-align: start; font-size: 13px; }
  .num { text-align: end; font-variant-numeric: tabular-nums; }
  .totals { margin-top: 20px; width: 320px; margin-inline-start: auto; }
  .totals div { display:flex; justify-content:space-between; padding: 6px 0; font-size: 14px; }
  .grand { font-weight: 700; font-size: 16px; border-top: 2px solid #0f172a; padding-top: 10px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:20px;">${esc(isAr ? studioNameAr : studioNameEn)}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#475569;">${esc(snapshot.rootDomain)}</p>
    </div>
    <div style="text-align:end;">
      <div style="font-size:18px;font-weight:700;">${esc(inv.invoiceNumber)}</div>
      <div style="font-size:12px;color:#475569;">Issued: ${esc(inv.issuedDate)} · Due: ${esc(inv.dueDate)}</div>
      <div style="font-size:12px;font-weight:600;color:#0f766e;text-transform:uppercase;">${esc(inv.status)}</div>
    </div>
  </div>
  <div style="font-size:13px;line-height:1.6;">
    <strong>Bill To:</strong> ${esc(inv.companyName)} (${esc(inv.clientName)})<br/>
    <strong>Email:</strong> ${esc(inv.email)} · <strong>Engagement:</strong> ${esc(inv.engagementModel.toUpperCase())}<br/>
    <strong>Payment Rail:</strong> ${esc(inv.paymentMethod)} ${inv.paymentReference ? `· Ref: ${esc(inv.paymentReference)}` : ''}
  </div>
  <table>
    <thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit (USD)</th><th class="num">Amount (USD)</th></tr></thead>
    <tbody>
      ${inv.lineItems
        .map(
          (li) =>
            `<tr><td>${esc(li.description)}</td><td class="num">${li.qty}</td><td class="num">$${li.unitPriceUsd.toFixed(2)}</td><td class="num">$${(li.qty * li.unitPriceUsd).toFixed(2)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>$${inv.subtotalUsd.toFixed(2)}</span></div>
    <div><span>VAT (${inv.taxRatePercent}%)</span><span>$${inv.taxAmountUsd.toFixed(2)}</span></div>
    <div class="grand"><span>Total</span><span>$${inv.totalUsd.toFixed(2)}</span></div>
    <div><span>Paid</span><span>$${inv.paidUsd.toFixed(2)}</span></div>
    <div><span>Balance Due</span><span>$${round2(inv.totalUsd - inv.paidUsd).toFixed(2)}</span></div>
  </div>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Executive Accounting Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr
                ? 'القيد المزدوج · الفواتير الضريبية · ميزان المراجعة · قائمة الدخل'
                : 'Double-Entry General Ledger · Tax Invoicing · Trial Balance · P&L'}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              {isAr ? 'النظام المحاسبي والمالي المتكامل لـ EEMP' : 'EEMP Accounting & Financial Control System'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as typeof currency)}
              aria-label="Reporting currency"
              className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="USD">USD ($)</option>
              <option value="SAR">SAR (ر.س)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="YER">YER (ر.ي)</option>
            </select>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير CSV للمحاسب' : 'Export Ledger CSV'}</span>
            </button>
          </div>
        </div>

        {/* 5-KPI Executive Financial Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'إجمالي الإيرادات' : 'Total Recognized Revenue'}</p>
            <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
              {fmt(totalRevenueUsd)}
            </p>
            <p className="text-[11px] text-slate-500 font-mono-tabular">
              SaaS {fmt(saasRevenueUsd)} · 1x {fmt(oneTimeRevenueUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'صافي الربح' : 'Net Operating Profit'}</p>
            <p
              className={`text-lg font-bold font-mono-tabular ${netProfitUsd >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
                }`}
            >
              {fmt(netProfitUsd)}
            </p>
            <p className="text-[11px] text-slate-500 font-mono-tabular">
              {isAr ? 'المصروفات' : 'Expenses'}: {fmt(totalExpensesUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'النقدية وبوابات الدفع' : 'Cash & Clearing'}</p>
            <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
              {fmt(cashTotalUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'الذمم المدينة (AR)' : 'Accounts Receivable'}</p>
            <p className="text-lg font-bold font-mono-tabular text-amber-700 dark:text-amber-400">
              {fmt(receivablesUsd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">{isAr ? 'احتياطي الضريبة (VAT)' : 'VAT / Tax Reserve'}</p>
            <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
              {fmt(vatPayableUsd)}
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              {trialBalance.isBalanced
                ? isAr
                  ? 'الميزان متوازن 100%'
                  : 'Trial Balance Verified'
                : 'Check Balance'}
            </p>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'invoices', icon: Receipt, en: `Invoices (${snapshot.invoices.length})`, ar: `الفواتير (${snapshot.invoices.length})` },
              { id: 'ledger', icon: FileText, en: `General Ledger (${snapshot.journalEntries.length})`, ar: `دفتر الأستاذ (${snapshot.journalEntries.length})` },
              { id: 'trial_balance', icon: Scale, en: 'Chart & Trial Balance', ar: 'دليل الحسابات وميزان المراجعة' },
              { id: 'pnl', icon: TrendingUp, en: 'Profit & Loss (P&L)', ar: 'قائمة الدخل والأرباح' },
              { id: 'cash_flow', icon: Download, en: 'Balance Sheet & Cash Flow', ar: 'الميزانية والتدفقات (IAS 7)' },
              { id: 'expenses', icon: Landmark, en: `Expenses (${snapshot.expenses.length})`, ar: `المصروفات (${snapshot.expenses.length})` },
              { id: 'ap_bank', icon: ShieldCheck, en: 'AP & Bank Rec', ar: 'الموردون والمطابقة البنكية' },
              { id: 'fx', icon: Globe, en: 'Multi-Currency FX', ar: 'أسعار الصرف (IAS 21)' },
              { id: 'governance', icon: Lock, en: 'Periods & Governance', ar: 'الفترات والإقفال والرقابة' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${tab === t.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isAr ? t.ar : t.en}</span>
              </button>
            );
          })}
        </div>

        {loadError && (
          <div className="px-3.5 py-2.5 rounded-lg text-xs border bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-center justify-between gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {isAr ? `تعذر تحميل بيانات المحاسبة: ${loadError}` : `Unable to load accounting snapshot: ${loadError}`}
            </span>
            {onReloadSnapshot && (
              <button
                type="button"
                onClick={onReloadSnapshot}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-700 text-white font-semibold text-[11px]"
              >
                <RefreshCw className="w-3 h-3" /> {isAr ? 'إعادة المحاولة' : 'Retry'}
              </button>
            )}
          </div>
        )}

        {snapshot.invoices.length === 0 &&
          snapshot.journalEntries.length === 0 &&
          snapshot.expenses.length === 0 && (
            <div className="px-3.5 py-2.5 rounded-lg text-xs border bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900/70 text-sky-900 dark:text-sky-200 flex items-center justify-between gap-3 flex-wrap">
              <span>
                {isAr
                  ? `تمت تهيئة دليل الحسابات (${snapshot.chartOfAccounts.length} حساباً) في PostgreSQL بأرصدة افتتاحية 0.00 — لم يتم ترحيل فواتير أو مصروفات أو قيود يومية بعد لهذه المساحة.`
                  : `Chart of Accounts initialized (${snapshot.chartOfAccounts.length} accounts) in PostgreSQL with 0.00 opening balances — no invoices, expenses, or journal entries have been posted for this workspace yet.`}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300 shrink-0">
                {isAr ? 'جاهز للترحيل الأول' : 'Ready for first entry'}
              </span>
            </div>
          )}

        {statusMsg && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs border ${statusMsg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
          >
            {statusMsg.text}
          </div>
        )}
      </div>

      {/* TAB 1: INVOICES & SETTLEMENTS */}
      {tab === 'invoices' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'الفواتير الضريبية وإيصالات التحصيل' : 'Tax Invoices & Payment Receipts'}
            </h2>
            <button
              type="button"
              onClick={() => setShowNewInvoice((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إصدار فاتورة جديدة' : 'Issue Invoice'}</span>
            </button>
          </div>

          {showNewInvoice && (
            <form
              onSubmit={handleIssueInvoice}
              className="p-5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'العميل / الشركة' : 'Client Company'}
                </label>
                <input
                  type="text"
                  required
                  value={invCompany}
                  onChange={(e) => setInvCompany(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'البريد الإلكتروني' : 'Billing Email'}
                </label>
                <input
                  type="email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'وصف الخدمة' : 'Line Item Description'}
                </label>
                <input
                  type="text"
                  required
                  value={invDesc}
                  onChange={(e) => setInvDesc(e.target.value)}
                  placeholder={isAr ? 'باقة إطلاق حملة رقمية' : 'Bilingual Brand & Launch Kit'}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'المبلغ (USD) + الضريبة' : 'Amount (USD) · Model'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    required
                    value={invAmount}
                    onChange={(e) => setInvAmount(Number(e.target.value))}
                    className="w-24 px-2 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <select
                    value={invModel}
                    onChange={(e) => setInvModel(e.target.value as EngagementModel)}
                    className="flex-1 px-2 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="one_time">1x</option>
                    <option value="saas">SaaS</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={invTaxRate}
                  onChange={(e) => setInvTaxRate(Number(e.target.value))}
                  title="VAT %"
                  className="w-16 px-2 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={submittingInv}
                  className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 rounded-lg whitespace-nowrap"
                >
                  {submittingInv ? '...' : isAr ? 'إصدار' : 'Create'}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الفاتورة' : 'Invoice'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'العميل والنموذج' : 'Client & Model'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'الإجمالي' : 'Total'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'المدفوع' : 'Paid'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {snapshot.invoices.map((inv) => {
                  const balance = round2(inv.totalUsd - inv.paidUsd);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {inv.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono-tabular">{inv.issuedDate}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{inv.companyName}</p>
                        <p className="text-[11px] text-slate-500">
                          {inv.engagementModel === 'saas' ? 'SaaS Subscription' : 'One-Time Project'} ·{' '}
                          {inv.paymentMethod}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold">
                        {fmt(inv.totalUsd)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {fmt(inv.paidUsd)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${inv.status === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                            }`}
                        >
                          {inv.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end">
                        <div className="inline-flex items-center gap-2">
                          {balance > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleRecordFullPayment(inv)}
                              disabled={settlingId === inv.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded"
                            >
                              {settlingId === inv.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3" />
                              )}
                              <span>{isAr ? 'تسجيل السداد' : 'Record Paid'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoiceHtml(inv)}
                            title={isAr ? 'تحميل الفاتورة' : 'Download Printable Invoice'}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded border border-slate-200 dark:border-slate-700"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DOUBLE-ENTRY GENERAL LEDGER */}
      {tab === 'ledger' && (
        <div className="space-y-5">
          {/* Manual Balanced Journal Entry Form */}
          <form
            onSubmit={handlePostManualJournal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'بيان القيد اليومي المزدوج' : 'Manual Journal Entry Description'}
              </label>
              <input
                type="text"
                required
                value={jeDesc}
                onChange={(e) => setJeDesc(e.target.value)}
                placeholder={isAr ? 'تسوية إيراد مؤجل أو تحويل بنكي' : 'Owner equity injection or reclassification'}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'حساب المدين (Debit)' : 'Debit Account'}
              </label>
              <select
                value={jeDebitCode}
                onChange={(e) => setJeDebitCode(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {snapshot.chartOfAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {isAr ? a.nameAr : a.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'حساب الدائن (Credit)' : 'Credit Account'}
              </label>
              <select
                value={jeCreditCode}
                onChange={(e) => setJeCreditCode(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {snapshot.chartOfAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {isAr ? a.nameAr : a.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'المبلغ (USD)' : 'Amount (USD)'}
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={jeAmount}
                onChange={(e) => setJeAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={jeRequireApproval}
                  onChange={(e) => setJeRequireApproval(e.target.checked)}
                />
                <span>{isAr ? 'يتطلب اعتماد Maker-Checker' : 'Maker-Checker approval'}</span>
              </label>
              <button
                type="submit"
                disabled={submittingJe || jeDebitCode === jeCreditCode}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {submittingJe ? '...' : jeRequireApproval ? (isAr ? 'إرسال للاعتماد' : 'Submit for Approval') : isAr ? 'ترحيل القيد' : 'Post Entry'}
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {snapshot.journalEntries.map((je) => (
              <div
                key={je.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                      {je.entryNumber}
                    </span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {je.description}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {je.date} · {je.sourceRef}
                  </span>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {je.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="py-1.5 font-mono text-slate-500 w-20">{line.accountCode}</td>
                        <td className="py-1.5 text-slate-800 dark:text-slate-200">{line.accountName}</td>
                        <td className="py-1.5 text-end font-mono-tabular w-32 text-slate-900 dark:text-slate-100">
                          {line.debitUsd > 0 ? fmt(line.debitUsd) : '—'}
                        </td>
                        <td className="py-1.5 text-end font-mono-tabular w-32 text-slate-900 dark:text-slate-100">
                          {line.creditUsd > 0 ? fmt(line.creditUsd) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: CHART OF ACCOUNTS & LIVE TRIAL BALANCE */}
      {tab === 'trial_balance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الرمز' : 'Code'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'اسم الحساب' : 'Account'}</th>
                  <th className="py-3 px-4 font-semibold text-start">{isAr ? 'النوع' : 'Type'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'إجمالي مدين' : 'Total Debits'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'إجمالي دائن' : 'Total Credits'}</th>
                  <th className="py-3 px-4 font-semibold text-end">{isAr ? 'الرصيد الصافي' : 'Net Balance'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trialBalance.rows.map((row) => (
                  <tr key={row.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {row.code}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {isAr ? row.nameAr : row.nameEn}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-slate-500">{row.type}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular">{fmt(row.totalDebit)}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular">{fmt(row.totalCredit)}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular font-semibold text-slate-900 dark:text-slate-50">
                      {fmt(row.balanceUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-bold">
                <tr>
                  <td colSpan={3} className="py-3 px-4">
                    {isAr ? 'إجمالي ميزان المراجعة' : 'Trial Balance Totals'}
                  </td>
                  <td className="py-3 px-4 text-end font-mono-tabular">{fmt(trialBalance.grandDebits)}</td>
                  <td className="py-3 px-4 text-end font-mono-tabular">{fmt(trialBalance.grandCredits)}</td>
                  <td className="py-3 px-4 text-end text-emerald-700 dark:text-emerald-400">
                    {trialBalance.isBalanced ? (isAr ? 'متوازن' : 'Balanced') : 'Unbalanced'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PROFIT & LOSS STATEMENT (SAAS VS ONE-TIME SPLIT) */}
      {tab === 'pnl' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'قائمة الدخل (الأرباح والخسائر)' : 'Statement of Profit & Loss'}
            </h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span>4010 · {isAr ? 'إيرادات اشتراكات SaaS المتكررة' : 'SaaS Recurring Subscription Revenue'}</span>
                <span className="font-mono-tabular font-semibold">{fmt(saasRevenueUsd)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span>4020 · {isAr ? 'إيرادات مشاريع المرة الواحدة' : 'One-Time Client Project Revenue'}</span>
                <span className="font-mono-tabular font-semibold">{fmt(oneTimeRevenueUsd)}</span>
              </div>
              <div className="flex justify-between py-2 font-bold text-slate-900 dark:text-slate-50">
                <span>{isAr ? 'إجمالي الإيرادات' : 'Gross Recognized Revenue'}</span>
                <span className="font-mono-tabular">{fmt(totalRevenueUsd)}</span>
              </div>

              <div className="pt-3 space-y-1.5">
                {trialBalance.rows
                  .filter((r) => r.type === 'expense')
                  .map((exp) => (
                    <div
                      key={exp.code}
                      className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <span>
                        {exp.code} · {isAr ? exp.nameAr : exp.nameEn}
                      </span>
                      <span className="font-mono-tabular">({fmt(exp.balanceUsd)})</span>
                    </div>
                  ))}
              </div>

              <div className="flex justify-between pt-4 border-t-2 border-slate-200 dark:border-slate-700 text-sm font-bold">
                <span>{isAr ? 'صافي الدخل التشغيلي' : 'Net Operating Income'}</span>
                <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {fmt(netProfitUsd)}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'توزيع الإيرادات: SaaS مقابل المرة الواحدة' : 'Revenue Mix: SaaS vs. One-Time'}
            </h2>
            {totalRevenueUsd > 0 ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span>{isAr ? 'اشتراكات SaaS المتكررة' : 'SaaS Recurring'}</span>
                    <span className="font-mono-tabular font-semibold">
                      {Math.round((saasRevenueUsd / totalRevenueUsd) * 100)}% · {fmt(saasRevenueUsd)}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-600 rounded-full"
                      style={{ width: `${Math.round((saasRevenueUsd / totalRevenueUsd) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span>{isAr ? 'مشاريع المرة الواحدة' : 'One-Time Client Projects'}</span>
                    <span className="font-mono-tabular font-semibold">
                      {Math.round((oneTimeRevenueUsd / totalRevenueUsd) * 100)}% · {fmt(oneTimeRevenueUsd)}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-slate-900 dark:bg-slate-300 rounded-full"
                      style={{
                        width: `${Math.round((oneTimeRevenueUsd / totalRevenueUsd) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                  {isAr ? 'هامش الربح التشغيلي: ' : 'Operating Profit Margin: '}
                  <strong className="font-mono-tabular text-slate-900 dark:text-slate-100">
                    {Math.round((netProfitUsd / totalRevenueUsd) * 100)}%
                  </strong>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">{isAr ? 'لا توجد إيرادات بعد.' : 'No revenue posted yet.'}</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: EXPENSES & VENDOR PAYOUTS */}
      {tab === 'expenses' && (
        <div className="space-y-5">
          <form
            onSubmit={handleRecordExpense}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'المورد / الجهة' : 'Vendor / Payee'}
              </label>
              <input
                type="text"
                required
                value={expVendor}
                onChange={(e) => setExpVendor(e.target.value)}
                placeholder="Cloudflare, Google Cloud, Designer..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'التصنيف المحاسبي' : 'Category'}
              </label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as typeof expCategory)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="ai_compute">{isAr ? 'حوسبة AI' : 'AI Compute (5010)'}</option>
                <option value="cloud_domains">{isAr ? 'السحابة والنطاقات' : 'Cloud & Domains (5020)'}</option>
                <option value="contractors">{isAr ? 'المتعاقدون' : 'Contractors (5030)'}</option>
                <option value="payment_fees">{isAr ? 'رسوم الدفع' : 'Payment Fees (5040)'}</option>
                <option value="operations">{isAr ? 'التشغيل والتسويق' : 'Operations (5050)'}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'المبلغ (USD)' : 'Amount (USD)'}
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'وسيلة الصرف' : 'Paid Via'}
              </label>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as PaymentMethodId)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="bank_transfer">Bank Wire (1010)</option>
                <option value="card_gateway">Card / Clearing (1020)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={submittingExp}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 rounded-lg whitespace-nowrap"
            >
              {submittingExp ? '...' : isAr ? 'تسجيل المصروف' : 'Log Expense'}
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                    <th className="py-3 px-4 font-semibold text-start">{isAr ? 'المورد' : 'Vendor'}</th>
                    <th className="py-3 px-4 font-semibold text-start">{isAr ? 'الحساب' : 'GL Account'}</th>
                    <th className="py-3 px-4 font-semibold text-start">{isAr ? 'المرجع' : 'Reference'}</th>
                    <th className="py-3 px-4 font-semibold text-end">{isAr ? 'المبلغ' : 'Amount'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {snapshot.expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-3 px-4 font-mono-tabular text-slate-500">{exp.date}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {exp.vendor}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">{exp.accountCode}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{exp.reference}</td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold">
                        {fmt(exp.amountUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'cash_flow' && (
        <BalanceSheetCashFlowPanel
          isAr={isAr}
          tenantSlug={tenantSlug || 'eemp'}
          reqHeaders={reqHeaders}
          snapshot={snapshot}
          fmt={fmt}
          makeIdemKey={makeIdempotencyKey}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={setStatusMsg}
        />
      )}

      {tab === 'ap_bank' && (
        <ApBankReconciliationPanel
          isAr={isAr}
          tenantSlug={tenantSlug || 'eemp'}
          reqHeaders={reqHeaders}
          snapshot={snapshot}
          fmt={fmt}
          makeIdemKey={makeIdempotencyKey}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={setStatusMsg}
        />
      )}

      {tab === 'fx' && (
        <MultiCurrencyFxPanel
          isAr={isAr}
          tenantSlug={tenantSlug || 'eemp'}
          reqHeaders={reqHeaders}
          snapshot={snapshot}
          fmt={fmt}
          makeIdemKey={makeIdempotencyKey}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={setStatusMsg}
        />
      )}

      {tab === 'governance' && (
        <GovernancePeriodsPanel
          isAr={isAr}
          tenantSlug={tenantSlug || 'eemp'}
          reqHeaders={reqHeaders}
          snapshot={snapshot}
          fmt={fmt}
          makeIdemKey={makeIdempotencyKey}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={setStatusMsg}
        />
      )}
    </div>
  );
};
