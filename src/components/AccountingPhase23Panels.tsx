import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  Landmark,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {
  AccountingPeriodItem,
  ApAgingReport,
  BankReconciliationReport,
  CommerceAndAccountingSnapshot,
  FxRateItem,
  FxUnrealizedReport,
  GovernanceAuditLogItem,
  YearEndClosingPreview,
} from '../types/enterpriseOps';
import { extractApiErrorMessage } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';

export interface AccountingPanelBaseProps {
  isAr: boolean;
  tenantSlug: string;
  reqHeaders: Record<string, string>;
  snapshot: CommerceAndAccountingSnapshot;
  fmt: (usd: number) => string;
  makeIdemKey: (prefix: string) => string;
  onSnapshotUpdated: (next: CommerceAndAccountingSnapshot) => void;
  onStatus: (msg: { type: 'ok' | 'err'; text: string } | null) => void;
}

export const BalanceSheetCashFlowPanel: React.FC<AccountingPanelBaseProps> = ({
  isAr,
  tenantSlug,
  reqHeaders,
  snapshot,
  fmt,
  onStatus,
}) => {
  const [exporting, setExporting] = useState<string | null>(null);
  const bs = snapshot.balanceSheet;
  const cf = snapshot.cashFlow;

  const handleExport = async (
    report: 'trial_balance' | 'pnl' | 'balance_sheet' | 'cash_flow',
    format: 'csv' | 'json'
  ) => {
    setExporting(`${report}-${format}`);
    onStatus(null);
    try {
      const url = `/api/commerce/reports/export?tenantSlug=${encodeURIComponent(
        tenantSlug
      )}&report=${report}&format=${format}`;
      const res = await fetch(url, { headers: reqHeaders });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(extractApiErrorMessage(errData, `HTTP ${res.status}`, isAr));
      }
      const text = await res.text();
      const blob = new Blob([text], {
        type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `eemp-${tenantSlug}-${report}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      onStatus({
        type: 'ok',
        text: isAr
          ? `تم تصدير تقرير ${report} بصيغة ${format.toUpperCase()}.`
          : `Exported ${report} report (${format.toUpperCase()}).`,
      });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {isAr ? 'التصدير الرسمي للقوائم المالية (CSV / PDF-JSON)' : 'Official Financial Report Exports (CSV / PDF-JSON)'}
          </h2>
          <p className="text-[11px] text-slate-500">
            {isAr
              ? 'جميع الأرصدة محسوبة مباشرة من SQL في PostgreSQL بدون حد 300 قيد.'
              : 'All balances aggregated server-side in PostgreSQL SQL without snapshot row caps.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'trial_balance', label: isAr ? 'ميزان المراجعة' : 'Trial Balance' },
              { id: 'pnl', label: isAr ? 'قائمة الدخل' : 'P&L' },
              { id: 'balance_sheet', label: isAr ? 'الميزانية' : 'Balance Sheet' },
              { id: 'cash_flow', label: isAr ? 'التدفقات IAS 7' : 'Cash Flow (IAS 7)' },
            ] as const
          ).map((rep) => (
            <div key={rep.id} className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px]">
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport(rep.id, 'csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium"
              >
                <Download className="w-3 h-3" />
                {rep.label} CSV
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport(rep.id, 'json')}
                className="px-2 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border-s border-slate-200 dark:border-slate-700 text-slate-500"
              >
                JSON
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'الميزانية العمومية (IAS 1)' : 'Balance Sheet (IAS 1)'}
            </h3>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {bs?.isBalanced ? (isAr ? 'متوازنة' : 'Balanced') : isAr ? 'قيد التحميل' : 'Syncing'}
            </span>
          </div>
          {bs ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'إجمالي الأصول' : 'Total Assets'}</span>
                <span className="font-mono-tabular font-bold">{fmt(bs.totalAssetsUsd)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'إجمالي الالتزامات' : 'Total Liabilities'}</span>
                <span className="font-mono-tabular font-semibold">{fmt(bs.totalLiabilitiesUsd)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'صافي ربح الفترة الحالية' : 'Current Period Net Income'}</span>
                <span className="font-mono-tabular">{fmt(bs.currentPeriodNetIncomeUsd)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'إجمالي حقوق الملكية' : 'Total Equity'}</span>
                <span className="font-mono-tabular font-semibold">{fmt(bs.totalEquityUsd)}</span>
              </div>
              <div className="flex justify-between pt-2 font-bold text-slate-900 dark:text-slate-50">
                <span>{isAr ? 'الالتزامات + حقوق الملكية' : 'Total Liabilities & Equity'}</span>
                <span className="font-mono-tabular">{fmt(bs.liabilitiesAndEquityUsd)}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">{isAr ? 'لا توجد بيانات ميزانية بعد.' : 'Balance sheet data unavailable.'}</p>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'قائمة التدفقات النقدية (IAS 7)' : 'Statement of Cash Flows (IAS 7 Direct)'}
            </h3>
            <span className="text-[11px] font-mono-tabular text-teal-700 dark:text-teal-300">
              {cf ? fmt(cf.endingCashUsd) : fmt(0)}
            </span>
          </div>
          {cf ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'التدفقات التشغيلية (صافي)' : 'Operating Activities (Net)'}</span>
                <span className="font-mono-tabular font-semibold">{fmt(cf.operating.netUsd)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'التدفقات الاستثمارية (صافي)' : 'Investing Activities (Net)'}</span>
                <span className="font-mono-tabular">{fmt(cf.investing.netUsd)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{isAr ? 'التدفقات التمويلية (صافي)' : 'Financing Activities (Net)'}</span>
                <span className="font-mono-tabular">{fmt(cf.financing.netUsd)}</span>
              </div>
              <div className="flex justify-between pt-2 font-bold text-slate-900 dark:text-slate-50">
                <span>{isAr ? 'الرصيد النقدي الختامي (1010 + 1020)' : 'Ending Cash (1010 + 1020)'}</span>
                <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">{fmt(cf.endingCashUsd)}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">{isAr ? 'لا توجد حركات نقدية بعد.' : 'No cash movements recorded yet.'}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export const ApBankReconciliationPanel: React.FC<AccountingPanelBaseProps> = ({
  isAr,
  tenantSlug,
  reqHeaders,
  fmt,
  makeIdemKey,
  onStatus,
}) => {
  const [aging, setAging] = useState<ApAgingReport | null>(null);
  const [recon, setRecon] = useState<BankReconciliationReport | null>(null);
  const [bankAcc, setBankAcc] = useState<'1010' | '1020'>('1010');
  const [vendor, setVendor] = useState('');
  const [billAmt, setBillAmt] = useState(300);
  const [billDue, setBillDue] = useState(() => new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10));
  const [stmtDesc, setStmtDesc] = useState('');
  const [stmtAmt, setStmtAmt] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [rAg, rRec] = await Promise.all([
        fetch(`/api/commerce/ap/aging?tenantSlug=${encodeURIComponent(tenantSlug)}`, { headers: reqHeaders }),
        fetch(`/api/commerce/bank/reconciliation?tenantSlug=${encodeURIComponent(tenantSlug)}&accountCode=${bankAcc}`, {
          headers: reqHeaders,
        }),
      ]);
      if (rAg.ok) setAging((await rAg.json()) as ApAgingReport);
      if (rRec.ok) setRecon((await rRec.json()) as BankReconciliationReport);
    } catch {
      // handled on explicit actions
    }
  }, [tenantSlug, reqHeaders, bankAcc]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor.trim() || billAmt <= 0) return;
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch('/api/commerce/ap/bills', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey('bill') },
        body: JSON.stringify({
          tenantSlug,
          vendor: vendor.trim(),
          category: 'contractors',
          totalUsd: billAmt,
          dueDate: billDue,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Bill creation failed', isAr));
      setVendor('');
      await loadAll();
      onStatus({ type: 'ok', text: isAr ? `تم تسجيل فاتورة المورد ${data.bill.billNumber}.` : `Logged AP vendor bill ${data.bill.billNumber}.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Bill error' });
    } finally {
      setBusy(false);
    }
  };

  const handlePayBill = async (billId: string, remainingUsd: number) => {
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch(`/api/commerce/ap/bills/${billId}/pay`, {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey(`billpay-${billId}`) },
        body: JSON.stringify({ tenantSlug, amountUsd: remainingUsd, paymentMethod: 'bank_transfer' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Bill payment failed', isAr));
      await loadAll();
      onStatus({ type: 'ok', text: isAr ? `تم سداد فاتورة المورد ${data.billNumber}.` : `Paid vendor bill ${data.billNumber}.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Payment error' });
    } finally {
      setBusy(false);
    }
  };

  const handleImportStmt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stmtDesc.trim() || stmtAmt === 0) return;
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch('/api/commerce/bank/statements', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey('bstmt') },
        body: JSON.stringify({ tenantSlug, accountCode: bankAcc, description: stmtDesc.trim(), amountUsd: stmtAmt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Statement import failed', isAr));
      setStmtDesc('');
      setStmtAmt(0);
      await loadAll();
      onStatus({ type: 'ok', text: isAr ? 'تم استيراد سطر كشف الحساب البنكي.' : 'Imported bank statement line.' });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Import error' });
    } finally {
      setBusy(false);
    }
  };

  const handleMatchLine = async (stmtId: string, journalLineId: number) => {
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch(`/api/commerce/bank/statements/${stmtId}/match`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ tenantSlug, journalLineId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Match failed', isAr));
      await loadAll();
      onStatus({ type: 'ok', text: isAr ? 'تمت مطابقة كشف الحساب مع سطر القيد.' : `Matched statement to journal line #${journalLineId}.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Match error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Landmark className="w-4 h-4 text-teal-600" />
            {isAr ? 'الذمم الدائنة وأعمار الفواتير (2050 AP)' : 'Accounts Payable & Aging (2050)'}
          </h3>
          <span className="text-xs font-mono-tabular font-bold">{fmt(aging?.totalPayableUsd || 0)}</span>
        </div>

        <form onSubmit={handleCreateBill} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
          <input
            type="text"
            required
            placeholder={isAr ? 'اسم المورد' : 'Vendor name'}
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <input
            type="number"
            min={1}
            step="0.01"
            value={billAmt}
            onChange={(e) => setBillAmt(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
            {isAr ? '+ فاتورة مورد' : '+ AP Bill'}
          </button>
          <input
            type="date"
            value={billDue}
            onChange={(e) => setBillDue(e.target.value)}
            className="sm:col-span-2 px-2.5 py-1 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
        </form>

        {aging && (
          <div className="grid grid-cols-5 gap-1.5 text-[10px] text-center">
            {Object.entries(aging.bucketsUsd).map(([k, v]) => (
              <div key={k} className="p-1.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 uppercase">{k.replace('days_', '')}</div>
                <div className="font-mono-tabular font-semibold">{fmt(v)}</div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {(aging?.bills || []).map((b) => (
            <div key={b.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="font-semibold">{b.billNumber} · {b.vendor}</div>
                <div className="text-[11px] text-slate-500">{isAr ? 'استحقاق' : 'Due'} {b.dueDate} · {b.status}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular font-semibold">{fmt(b.remainingUsd)}</span>
                {b.remainingUsd > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePayBill(b.id, b.remainingUsd)}
                    className="px-2 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded"
                  >
                    {isAr ? 'سداد' : 'Pay'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {isAr ? 'المطابقة البنكية (Bank Reconciliation)' : 'Bank Reconciliation'}
          </h3>
          <select
            value={bankAcc}
            onChange={(e) => setBankAcc(e.target.value as '1010' | '1020')}
            className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
          >
            <option value="1010">1010 Cash / Bank</option>
            <option value="1020">1020 Gateway Clearing</option>
          </select>
        </div>

        {recon && (
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2 rounded bg-slate-50 dark:bg-slate-800">
              <div className="text-[10px] text-slate-500">{isAr ? 'رصيد الدفاتر' : 'Book'}</div>
              <div className="font-mono-tabular font-bold">{fmt(recon.bookBalanceUsd)}</div>
            </div>
            <div className="p-2 rounded bg-slate-50 dark:bg-slate-800">
              <div className="text-[10px] text-slate-500">{isAr ? 'رصيد الكشف' : 'Statement'}</div>
              <div className="font-mono-tabular font-bold">{fmt(recon.statementBalanceUsd)}</div>
            </div>
            <div className="p-2 rounded bg-slate-50 dark:bg-slate-800">
              <div className="text-[10px] text-slate-500">{isAr ? 'الفرق' : 'Variance'}</div>
              <div className={`font-mono-tabular font-bold ${recon.varianceUsd === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {fmt(recon.varianceUsd)}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleImportStmt} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            required
            placeholder={isAr ? 'وصف حركة البنك' : 'Bank line description'}
            value={stmtDesc}
            onChange={(e) => setStmtDesc(e.target.value)}
            className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <input
            type="number"
            step="0.01"
            placeholder="+/- USD"
            value={stmtAmt}
            onChange={(e) => setStmtAmt(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-teal-700 text-white rounded-lg">
            {isAr ? '+ سطر كشف' : '+ Import'}
          </button>
        </form>

        <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
          {(recon?.unreconciledBankLines || []).map((st) => {
            const matchCandidate = (recon?.unreconciledBookLines || []).find((b) => b.amountUsd === st.amountUsd);
            return (
              <div key={st.id} className="flex items-center justify-between p-2 rounded border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-medium">{st.description}</div>
                  <div className="text-[10px] text-slate-500">{st.statementDate} · {fmt(st.amountUsd)}</div>
                </div>
                {matchCandidate ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleMatchLine(st.id, matchCandidate.journalLineId)}
                    className="px-2 py-1 text-[11px] bg-teal-700 text-white rounded font-semibold"
                  >
                    {isAr ? `مطابقة #${matchCandidate.journalLineId}` : `Match #${matchCandidate.journalLineId}`}
                  </button>
                ) : (
                  <span className="text-[10px] text-amber-600">{isAr ? 'بانتظار قيد مطابق' : 'No matching JE line'}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const MultiCurrencyFxPanel: React.FC<AccountingPanelBaseProps> = ({
  isAr,
  tenantSlug,
  reqHeaders,
  fmt,
  onStatus,
}) => {
  const [rates, setRates] = useState<FxRateItem[]>([]);
  const [unr, setUnr] = useState<FxUnrealizedReport | null>(null);
  const [ccy, setCcy] = useState('SAR');
  const [rateVal, setRateVal] = useState('0.266667');
  const [effDate, setEffDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  const loadFx = useCallback(async () => {
    try {
      const [r1, r2] = await Promise.all([
        fetch(`/api/commerce/fx/rates?tenantSlug=${encodeURIComponent(tenantSlug)}`, { headers: reqHeaders }),
        fetch(`/api/commerce/fx/unrealized?tenantSlug=${encodeURIComponent(tenantSlug)}`, { headers: reqHeaders }),
      ]);
      if (r1.ok) {
        const d1 = await r1.json();
        setRates(Array.isArray(d1.rates) ? d1.rates : []);
      }
      if (r2.ok) setUnr((await r2.json()) as FxUnrealizedReport);
    } catch {
      // handled on submit
    }
  }, [tenantSlug, reqHeaders]);

  useEffect(() => {
    loadFx();
  }, [loadFx]);

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch('/api/commerce/fx/rates', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ tenantSlug, currency: ccy, rateToUsd: rateVal, effectiveDate: effDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Unable to save FX rate', isAr));
      await loadFx();
      onStatus({ type: 'ok', text: isAr ? `تم حفظ سعر صرف ${ccy} بتاريخ ${effDate}.` : `Saved ${ccy} FX rate (${rateVal}) for ${effDate}.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'FX error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
          <Globe className="w-4 h-4 text-teal-600" />
          {isAr ? 'أسعار الصرف المعتمدة (IAS 21 — بدون قيم افتراضية صامتة)' : 'Stored FX Rates (IAS 21 — No Silent Fallbacks)'}
        </h3>
        <form onSubmit={handleSaveRate} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select value={ccy} onChange={(e) => setCcy(e.target.value)} className="px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
            {['SAR', 'AED', 'YER', 'EUR', 'GBP', 'QAR', 'KWD', 'EGP'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="text"
            required
            value={rateVal}
            onChange={(e) => setRateVal(e.target.value)}
            placeholder="Rate to USD"
            className="px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <input
            type="date"
            value={effDate}
            onChange={(e) => setEffDate(e.target.value)}
            className="px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg">
            {isAr ? 'حفظ السعر' : 'Save Rate'}
          </button>
        </form>
        <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
          {rates.length === 0 ? (
            <p className="text-slate-500">{isAr ? 'لا توجد أسعار صرف محفوظة بعد.' : 'No stored FX rates yet.'}</p>
          ) : (
            rates.map((r) => (
              <div key={r.id} className="flex justify-between p-2 rounded border border-slate-200 dark:border-slate-800">
                <span className="font-semibold">{r.currency} · {r.effectiveDate}</span>
                <span className="font-mono-tabular">1 {r.currency} = {r.rateToUsd} USD</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {isAr ? 'تقييم فروق العملة غير المحققة (IAS 21)' : 'Unrealized FX Revaluation Preview (IAS 21)'}
          </h3>
          <span className="text-xs font-mono-tabular font-bold">{fmt(unr?.totalUnrealizedFxDiffUsd || 0)}</span>
        </div>
        {unr && unr.missingRates.length > 0 && (
          <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
            {isAr ? `أسعار صرف مفقودة: ${unr.missingRates.join(', ')}` : `Missing FX rates for: ${unr.missingRates.join(', ')}`}
          </div>
        )}
        <div className="space-y-1.5 text-xs">
          {(unr?.items || []).length === 0 ? (
            <p className="text-slate-500">{isAr ? 'لا توجد فواتير مفتوحة بعملات أجنبية.' : 'No open non-USD invoices to revalue.'}</p>
          ) : (
            (unr?.items || []).map((it) => (
              <div key={it.invoiceId} className="flex justify-between p-2 rounded border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-semibold">{it.invoiceNumber} · {it.companyName} ({it.currency})</div>
                  <div className="text-[10px] text-slate-500">{it.bookedRateToUsd} → {it.closingRateToUsd}</div>
                </div>
                <span className={`font-mono-tabular font-semibold ${it.unrealizedFxDiffUsd >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                  {fmt(it.unrealizedFxDiffUsd)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const GovernancePeriodsPanel: React.FC<AccountingPanelBaseProps> = ({
  isAr,
  tenantSlug,
  reqHeaders,
  snapshot,
  fmt,
  makeIdemKey,
  onSnapshotUpdated,
  onStatus,
}) => {
  const actionFeedback = useActionFeedback();
  const [periods, setPeriods] = useState<AccountingPeriodItem[]>(snapshot.periods || []);
  const [periodYm, setPeriodYm] = useState(() => new Date().toISOString().slice(0, 7));
  const [periodStatus, setPeriodStatus] = useState<'open' | 'closed' | 'locked'>('closed');
  const [fy, setFy] = useState(() => new Date().getUTCFullYear());
  const [preview, setPreview] = useState<YearEndClosingPreview | null>(null);
  const [auditLogs, setAuditLogs] = useState<GovernanceAuditLogItem[]>([]);
  const [recAmt, setRecAmt] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadGov = useCallback(async () => {
    try {
      const [rP, rA] = await Promise.all([
        fetch(`/api/commerce/periods?tenantSlug=${encodeURIComponent(tenantSlug)}`, { headers: reqHeaders }),
        fetch(`/api/workspaces/${encodeURIComponent(tenantSlug)}/audit-logs?limit=25`, { headers: reqHeaders }),
      ]);
      if (rP.ok) {
        const dp = await rP.json();
        if (Array.isArray(dp.periods)) setPeriods(dp.periods);
      }
      if (rA.ok) {
        const da = await rA.json();
        if (Array.isArray(da.logs)) setAuditLogs(da.logs);
      }
    } catch {
      // handled on actions
    }
  }, [tenantSlug, reqHeaders]);

  useEffect(() => {
    loadGov();
  }, [loadGov]);

  const handleSetPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch('/api/commerce/periods', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ tenantSlug, periodYm, status: periodStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Period update failed', isAr));
      await loadGov();
      onStatus({ type: 'ok', text: isAr ? `تم تحديث حالة الفترة ${periodYm} إلى ${periodStatus}.` : `Updated period ${periodYm} to ${periodStatus}.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Period error' });
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewClose = async () => {
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch(`/api/commerce/closing/year-end-preview?tenantSlug=${encodeURIComponent(tenantSlug)}&fiscalYear=${fy}`, {
        headers: reqHeaders,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Preview failed', isAr));
      setPreview(data as YearEndClosingPreview);
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Preview error' });
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteClose = async () => {
    setBusy(true);
    onStatus(null);
    const loadId = actionFeedback.showLoading(
      `Executing Year-End Close for FY-${fy}`,
      `جاري تنفيذ إقفال السنة المالية ${fy}`,
      {
        mode: 'overlay',
        detailEn: 'Closing revenue & expense accounts into Retained Earnings (3010) and locking periods…',
        detailAr: 'إقفال حسابات الإيرادات والمصروفات في الأرباح المبقاة (3010) وقفل الفترات…',
      }
    );
    try {
      const res = await fetch('/api/commerce/closing/year-end', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey(`close-${fy}`) },
        body: JSON.stringify({ tenantSlug, fiscalYear: fy, lockYear: true }),
      });
      const data = await res.json();
      actionFeedback.dismiss(loadId);
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Year-end closing failed', isAr));
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadGov();
      onStatus({ type: 'ok', text: isAr ? `تم إقفال السنة المالية ${fy} وترحيل الصافي إلى 3010.` : `Closed FY-${fy} into Retained Earnings (3010).` });
    } catch (err) {
      actionFeedback.dismiss(loadId);
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Closing error' });
    } finally {
      actionFeedback.dismiss(loadId);
      setBusy(false);
    }
  };

  const handleRecognizeDeferred = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recAmt <= 0) return;
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch('/api/commerce/revenue/recognize', {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey('ifrs15') },
        body: JSON.stringify({ tenantSlug, amountUsd: recAmt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Recognition failed', isAr));
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setRecAmt(0);
      await loadGov();
      onStatus({ type: 'ok', text: isAr ? `تم الاعتراف بمبلغ ${fmt(data.recognizedUsd)} من 2200 إلى 4010.` : `Recognized ${fmt(data.recognizedUsd)} from 2200 to 4010.` });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Recognition error' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveJe = async (jeId: string) => {
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch(`/api/commerce/journal-entries/${jeId}/approve`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ tenantSlug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Approval failed', isAr));
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadGov();
      onStatus({ type: 'ok', text: isAr ? 'تم اعتماد القيد وترحيله.' : 'Journal entry approved and posted.' });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Approval error' });
    } finally {
      setBusy(false);
    }
  };

  const handleReverseJe = async (jeId: string) => {
    setBusy(true);
    onStatus(null);
    try {
      const res = await fetch(`/api/commerce/journal-entries/${jeId}/reverse`, {
        method: 'POST',
        headers: { ...reqHeaders, 'Idempotency-Key': makeIdemKey(`rev-${jeId}`) },
        body: JSON.stringify({ tenantSlug, reason: 'Operator controlled reversal' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Reversal failed', isAr));
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadGov();
      onStatus({ type: 'ok', text: isAr ? 'تم إنشاء قيد عكسي معتمد.' : 'Posted controlled reversal entry.' });
    } catch (err) {
      onStatus({ type: 'err', text: err instanceof Error ? err.message : 'Reversal error' });
    } finally {
      setBusy(false);
    }
  };

  const pendingJes = snapshot.journalEntries.filter((j) => j.status === 'pending_approval');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-teal-600" />
            {isAr ? 'الفترات المحاسبية والإقفال السنوي (3010)' : 'Accounting Periods & Year-End Closing (3010)'}
          </h3>
          <form onSubmit={handleSetPeriod} className="flex flex-wrap gap-2">
            <input type="month" value={periodYm} onChange={(e) => setPeriodYm(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg" />
            <select value={periodStatus} onChange={(e) => setPeriodStatus(e.target.value as 'open' | 'closed' | 'locked')} className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
              <option value="open">open</option>
              <option value="closed">closed</option>
              <option value="locked">locked</option>
            </select>
            <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg">
              {isAr ? 'تحديث الفترة' : 'Update Period'}
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {periods.map((p) => (
              <span key={p.id} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-mono">
                {p.periodYm}: <strong>{p.status}</strong>
              </span>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <input type="number" value={fy} onChange={(e) => setFy(Number(e.target.value))} className="w-24 px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg" />
            <button type="button" disabled={busy} onClick={handlePreviewClose} className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg">
              {isAr ? 'معاينة الإقفال' : 'Preview Close'}
            </button>
            <button type="button" disabled={busy} onClick={handleExecuteClose} className="px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-amber-600 text-white rounded-lg">
              {isAr ? 'تنفيذ الإقفال (3010)' : 'Execute FY Close (3010)'}
            </button>
          </div>
          {preview && (
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs">
              FY-{preview.fiscalYear} · {isAr ? 'صافي الدخل' : 'Net Income'}: <strong>{fmt(preview.netIncomeUsd)}</strong> ·{' '}
              {preview.alreadyClosed ? (isAr ? 'مقفلة مسبقاً' : `Already closed (${preview.existingClosingEntryNumber})`) : `${preview.lines.length} lines`}
            </div>
          )}
          <form onSubmit={handleRecognizeDeferred} className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <input type="number" min={0} step="0.01" value={recAmt} onChange={(e) => setRecAmt(Number(e.target.value))} placeholder="IFRS 15 USD" className="w-32 px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg" />
            <button type="submit" disabled={busy || recAmt <= 0} className="px-3 py-1.5 text-xs font-semibold bg-indigo-700 text-white rounded-lg">
              {isAr ? 'اعتراف إيراد مؤجل (2200 → 4010)' : 'Recognize Deferred (2200 → 4010)'}
            </button>
          </form>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              {isAr ? 'الاعتمادات (Maker-Checker) وسجل التدقيق' : 'Maker-Checker Approvals & Audit Trail'}
            </h3>
            <button type="button" onClick={loadGov} className="p-1 text-slate-500 hover:text-slate-900">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          {pendingJes.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {isAr ? `قيود بانتظار الاعتماد (${pendingJes.length})` : `Pending Approvals (${pendingJes.length})`}
              </div>
              {pendingJes.map((je) => (
                <div key={je.id} className="flex items-center justify-between p-2 rounded border border-amber-200 dark:border-amber-900 text-xs">
                  <div>
                    <div className="font-semibold">{je.entryNumber} · {je.description}</div>
                    <div className="text-[10px] text-slate-500">{je.createdBy || 'staff'}</div>
                  </div>
                  <button type="button" disabled={busy} onClick={() => handleApproveJe(je.id)} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-emerald-700 text-white rounded font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> {isAr ? 'اعتماد' : 'Approve'}
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1.5 max-h-56 overflow-y-auto text-[11px]">
            {auditLogs.length === 0 ? (
              <p className="text-slate-500">{isAr ? 'لا توجد سجلات تدقيق بعد.' : 'No governance audit logs yet.'}</p>
            ) : (
              auditLogs.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-2 rounded border border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">{a.action}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{a.actorEmail} ({a.actorRole})</span>
                  </div>
                  <span className="text-[10px] text-slate-400">{a.resourceId}</span>
                </div>
              ))
            )}
          </div>
          {snapshot.journalEntries.filter((j) => (j.status || 'posted') === 'posted' && !j.reversedEntryId).slice(0, 3).length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {isAr ? 'عكس قيد مرحّل حديث' : 'Controlled Reversal (Recent Posted JEs)'}
              </div>
              {snapshot.journalEntries
                .filter((j) => (j.status || 'posted') === 'posted' && !j.reversedEntryId)
                .slice(0, 3)
                .map((je) => (
                  <div key={je.id} className="flex items-center justify-between text-xs p-1.5 rounded bg-slate-50 dark:bg-slate-800">
                    <span className="truncate">{je.entryNumber} · {je.description}</span>
                    <button type="button" disabled={busy} onClick={() => handleReverseJe(je.id)} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-red-300 text-red-700 dark:text-red-300 rounded shrink-0">
                      <RotateCcw className="w-3 h-3" /> {isAr ? 'عكس' : 'Reverse'}
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
