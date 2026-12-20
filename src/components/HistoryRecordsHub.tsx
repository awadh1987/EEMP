import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type {
  HistoryActionType,
  HistoryRecordItem,
  HistorySeverity,
} from '../types/opsSuite';
import { useActionGuard } from '../hooks/useActionGuard';
import { resolveTenantScopePolicy } from '../utils/authHeaders';

interface HistoryRecordsHubProps {
  records: HistoryRecordItem[];
  productions: ProductionProfile[];
  activeTenantSlug: string;
  isolatedAgencySlug?: string | null;
  isSuperAdmin?: boolean;
  uiLang: UiLanguage;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const ACTION_OPTIONS: HistoryActionType[] = [
  'create',
  'update',
  'delete',
  'generate',
  'export',
  'backup',
  'restore',
  'auth',
  'share',
];

export const HistoryRecordsHub: React.FC<HistoryRecordsHubProps> = ({
  records,
  productions,
  activeTenantSlug,
  isolatedAgencySlug = null,
  isSuperAdmin = false,
  uiLang,
  onRefresh,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const scopePolicy = useMemo(
    () =>
      resolveTenantScopePolicy({
        isolatedAgencySlug,
        isSuperAdmin,
        activeTenantSlug,
      }),
    [isolatedAgencySlug, isSuperAdmin, activeTenantSlug]
  );

  const scopedProductions = useMemo(() => {
    if (scopePolicy.canSwitchTenants) return productions;
    return productions.filter((p) => p.slug === scopePolicy.lockedSlug);
  }, [productions, scopePolicy]);

  const [tenantFilter, setTenantFilter] = useState<string>(
    scopePolicy.lockedSlug || 'all'
  );
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [inspectedRecord, setInspectedRecord] = useState<HistoryRecordItem | null>(null);

  // Manual Record Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTenantSlug, setNewTenantSlug] = useState<string>(
    scopePolicy.lockedSlug || activeTenantSlug || '_platform'
  );
  const [newModule, setNewModule] = useState('operations');
  const [newAction, setNewAction] = useState<HistoryActionType>('create');
  const [newSeverity, setNewSeverity] = useState<HistorySeverity>('info');
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newEntityId, setNewEntityId] = useState('');

  useEffect(() => {
    if (!scopePolicy.canSwitchTenants && scopePolicy.lockedSlug) {
      setTenantFilter(scopePolicy.lockedSlug);
      setNewTenantSlug(scopePolicy.lockedSlug);
    }
  }, [scopePolicy.canSwitchTenants, scopePolicy.lockedSlug]);

  const effectiveTenantFilter = scopePolicy.canSwitchTenants
    ? tenantFilter
    : scopePolicy.lockedSlug || activeTenantSlug || 'eemp';

  const effectiveNewTenantSlug = scopePolicy.canSwitchTenants
    ? newTenantSlug
    : scopePolicy.lockedSlug || activeTenantSlug || 'eemp';

  const lockedTenantLabel = useMemo(() => {
    const slug = scopePolicy.lockedSlug || activeTenantSlug || 'eemp';
    const match = scopedProductions.find((p) => p.slug === slug);
    return match ? (isAr ? match.nameAr : match.nameEn) : slug;
  }, [scopedProductions, scopePolicy.lockedSlug, activeTenantSlug, isAr]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((rec) => {
      if (effectiveTenantFilter !== 'all' && rec.tenantSlug !== effectiveTenantFilter) return false;
      if (actionFilter !== 'all' && rec.actionType !== actionFilter) return false;
      if (severityFilter !== 'all' && rec.severity !== severityFilter) return false;
      if (q) {
        const hay =
          `${rec.recordCode} ${rec.title} ${rec.summary} ${rec.module} ${rec.actorName} ${rec.tenantSlug} ${rec.entityId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, effectiveTenantFilter, actionFilter, severityFilter, search]);

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      onNotify('error', isAr ? 'عنوان السجل مطلوب.' : 'Record title is required.');
      return;
    }
    await runGuarded('history_create', async () => {
      try {
        const idemKey = `hist-${effectiveNewTenantSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await fetch('/api/ops/history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Slug': effectiveNewTenantSlug,
            'Idempotency-Key': idemKey,
          },
          body: JSON.stringify({
            tenantSlug: effectiveNewTenantSlug,
            module: newModule,
            actionType: newAction,
            entityType: 'official_record',
            entityId: newEntityId.trim(),
            title: newTitle.trim(),
            summary: newSummary.trim(),
            severity: newSeverity,
            snapshot: { loggedManually: true, loggedAt: new Date().toISOString() },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save history record.');
        setNewTitle('');
        setNewSummary('');
        setNewEntityId('');
        setShowAddForm(false);
        await onRefresh();
        onNotify(
          'success',
          isAr ? 'تم حفظ السجل في أرشيف التاريخ بنجاح.' : 'Official history record saved to PostgreSQL.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to save record.');
      }
    });
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 842, 64, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text('End-to-End Marketing Platform (EEMP) — Official History & Activity Records', 32, 34);
    doc.setFontSize(9);
    doc.text(
      `Records Exported: ${filteredRecords.length}  |  Filter: ${tenantFilter}  |  Generated: ${new Date().toISOString().slice(0, 16)}`,
      32,
      50
    );

    autoTable(doc, {
      startY: 82,
      head: [['Code', 'Timestamp', 'Tenant', 'Module', 'Action', 'Severity', 'Title & Summary', 'Actor']],
      body: filteredRecords.slice(0, 120).map((r) => [
        r.recordCode,
        r.createdAt.slice(0, 16).replace('T', ' '),
        r.tenantSlug === '_platform' ? 'EEMP Platform' : r.tenantSlug,
        r.module,
        r.actionType,
        r.severity,
        `${r.title}${r.summary ? ` — ${r.summary.slice(0, 90)}` : ''}`,
        r.actorName,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 118, 110] },
    });
    doc.save(`EEMP-History-Records-${new Date().toISOString().slice(0, 10)}.pdf`);
    onNotify('success', isAr ? 'تم تصدير سجل التاريخ PDF.' : 'History ledger PDF exported.');
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(
      filteredRecords.map((r) => ({
        RecordCode: r.recordCode,
        Timestamp: r.createdAt,
        Tenant: r.tenantSlug,
        Module: r.module,
        Action: r.actionType,
        EntityType: r.entityType,
        EntityId: r.entityId,
        Severity: r.severity,
        Title: r.title,
        Summary: r.summary,
        Actor: r.actorName,
        ActorEmail: r.actorEmail,
      }))
    );
    XLSX.utils.book_append_sheet(wb, ws, 'History Records');
    XLSX.writeFile(wb, `EEMP-History-Records-${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('success', isAr ? 'تم تصدير سجل التاريخ Excel.' : 'History ledger Excel exported.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="eemp-light-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'نظام التاريخ والسجلات الدائم' : 'Immutable History & Records Vault'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {filteredRecords.length} {isAr ? 'سجل' : 'records'}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل التاريخ والعمليات لـ EEMP ولكل منشأة' : 'History & Activity Records System'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'أرشفة تلقائية ويدوية لكل عملية توليد أو مشاركة أو تعديل أو نسخة احتياطية مع فحص اللقطات وتصدير PDF وExcel.'
                : 'Chronological PostgreSQL ledger of all platform & per-tenant events, AI generations, client dispatches, backups, and manual compliance records.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة سجل رسمي' : 'Log Official Record'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Manual Record Composer */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddRecord(e)}
            className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs"
          >
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">{isAr ? 'المنشأة / النطاق' : 'Tenant / Scope'}</label>
              {scopePolicy.canSwitchTenants ? (
                <select
                  value={newTenantSlug}
                  onChange={(e) => setNewTenantSlug(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="_platform">EEMP Platform Core</option>
                  {scopedProductions.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {isAr ? p.nameAr : p.nameEn}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full px-3 py-2 font-semibold bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="truncate">{lockedTenantLabel}</span>
                </div>
              )}
            </div>
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">{isAr ? 'القسم' : 'Module'}</label>
              <input
                type="text"
                value={newModule}
                onChange={(e) => setNewModule(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">{isAr ? 'نوع الإجراء' : 'Action'}</label>
              <select
                value={newAction}
                onChange={(e) => setNewAction(e.target.value as HistoryActionType)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {ACTION_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">{isAr ? 'الأهمية' : 'Severity'}</label>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as HistorySeverity)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">{isAr ? 'المرجع' : 'Ref ID'}</label>
              <input
                type="text"
                value={newEntityId}
                onChange={(e) => setNewEntityId(e.target.value)}
                placeholder="DOC-104"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-slate-500 mb-1">{isAr ? 'عنوان السجل *' : 'Record Title *'}</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={isAr ? 'مثال: اعتماد خطة حملة الربع الثاني مع العميل' : 'e.g. Executive sign-off on Q2 campaign scope'}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-slate-500 mb-1">{isAr ? 'ملخص التفاصيل' : 'Details / Notes'}</label>
              <input
                type="text"
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder={isAr ? 'ملخص القرار أو المستند...' : 'Concise summary of the event or approval...'}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={isBusy('history_create')}
                className="w-full px-4 py-2 font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:opacity-90 rounded-lg disabled:opacity-60"
              >
                {isAr ? 'حفظ السجل' : 'Save Record'}
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث بالرمز أو العنوان أو المستخدم...' : 'Search code, title, module, or actor...'}
              className="w-full ps-9 pe-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          {scopePolicy.canSwitchTenants ? (
            <select
              value={tenantFilter}
              onChange={(e) => setTenantFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">{isAr ? 'كل النطاقات' : 'All Tenants'}</option>
              <option value="_platform">EEMP Platform</option>
              {scopedProductions.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {isAr ? p.nameAr : p.nameEn}
                </option>
              ))}
            </select>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg">
              <Lock className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>{lockedTenantLabel}</span>
            </span>
          )}
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">{isAr ? 'كل الإجراءات' : 'All Actions'}</option>
            {ACTION_OPTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">{isAr ? 'كل المستويات' : 'All Severities'}</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
        </div>
      </section>

      {/* Records Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الرمز والتاريخ' : 'Code & Timestamp'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'المنشأة' : 'Scope'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الإجراء' : 'Action'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الحدث والتفاصيل' : 'Event & Summary'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'بواسطة' : 'Actor'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'اللقطة' : 'Snapshot'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <History className="w-5 h-5 mx-auto mb-2 text-slate-400" />
                    {isAr ? 'لا توجد سجلات مطابقة لمعايير البحث.' : 'No history records match the active filters.'}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                        {rec.recordCode}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-400">
                        {rec.createdAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {rec.tenantSlug === '_platform' ? 'EEMP Platform' : rec.tenantSlug}
                      </div>
                      <div className="text-[11px] text-slate-500">{rec.module}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono-tabular text-slate-800 dark:text-slate-200 capitalize">
                        {rec.actionType}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          rec.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : rec.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {rec.severity}
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {rec.title}
                      </div>
                      {rec.summary && (
                        <div className="text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                          {rec.summary}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-slate-800 dark:text-slate-200">{rec.actorName}</div>
                      <div className="text-[11px] text-slate-400">{rec.actorRole}</div>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectedRecord(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-md"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isAr ? 'فحص' : 'Inspect'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Snapshot Inspector Modal */}
      {inspectedRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono-tabular text-slate-500">
                  {inspectedRecord.recordCode} · {inspectedRecord.createdAt}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {inspectedRecord.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">{inspectedRecord.summary}</p>
              <div className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'بيانات اللقطة الموثقة (JSON)' : 'Captured Snapshot Payload (JSON)'}
              </div>
              <pre
                dir="ltr"
                className="p-3.5 bg-slate-950 text-teal-200 rounded-lg overflow-auto max-h-72 text-[11px] font-mono-tabular"
              >
                {JSON.stringify(inspectedRecord.snapshot, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
