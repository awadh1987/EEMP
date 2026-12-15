import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FileSpreadsheet,
  Hash,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { BrandedFeedbackState } from '../types/platformOps';
import type {
  UniversalIdEntityType,
  UniversalIdRecord,
  UniversalIdRegistrySnapshot,
  UniversalLifecycleStatus,
  UniversalPriority,
} from '../types/directAgencyIdEngine';
import { useActionGuard } from '../hooks/useActionGuard';
import { exportUniversalIdRegistryExcel } from '../utils/directProposalExport';

interface UniversalIdControlPanelProps {
  uiLang: UiLanguage;
  activeTenantSlug?: string;
  authHeaders?: Record<string, string>;
  onOpenDirectAgency: () => void;
  onNotifyFeedback: (fb: BrandedFeedbackState) => void;
}

const ENTITY_TYPE_LABELS: Record<UniversalIdEntityType, { prefix: string; en: string; ar: string }> = {
  tenant: { prefix: 'TNT', en: 'Tenants', ar: 'المنشآت' },
  client: { prefix: 'CUS', en: 'Clients', ar: 'العملاء' },
  request: { prefix: 'REQ', en: 'Price Requests', ar: 'طلبات الأسعار' },
  proposal: { prefix: 'PRP', en: 'Proposals', ar: 'العروض' },
  process: { prefix: 'PRC', en: 'Processes', ar: 'الإجراءات' },
  operation: { prefix: 'OPR', en: 'Operations', ar: 'العمليات' },
  creation: { prefix: 'CRT', en: 'Creations', ar: 'الإبداعات' },
  generation: { prefix: 'GEN', en: 'AI Generations', ar: 'توليدات AI' },
  contract: { prefix: 'CNT', en: 'Contracts', ar: 'العقود' },
};

const STATUS_STYLES: Record<UniversalLifecycleStatus, string> = {
  active: 'text-emerald-600 dark:text-emerald-400',
  in_progress: 'text-indigo-600 dark:text-indigo-400',
  on_hold: 'text-amber-600 dark:text-amber-400',
  completed: 'text-teal-600 dark:text-teal-400',
  archived: 'text-slate-500 dark:text-slate-400',
  cancelled: 'text-rose-600 dark:text-rose-400',
};

export const UniversalIdControlPanel: React.FC<UniversalIdControlPanelProps> = ({
  uiLang,
  activeTenantSlug,
  authHeaders,
  onOpenDirectAgency,
  onNotifyFeedback,
}) => {
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();

  const [snapshot, setSnapshot] = useState<UniversalIdRegistrySnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Mint New ID Form
  const scopedTenantSlug = activeTenantSlug || '_platform';
  const [mintOpen, setMintOpen] = useState<boolean>(false);
  const [mintType, setMintType] = useState<UniversalIdEntityType>('operation');
  const [mintTenantSlug, setMintTenantSlug] = useState<string>(scopedTenantSlug);

  useEffect(() => {
    setMintTenantSlug(scopedTenantSlug);
  }, [scopedTenantSlug]);
  const [mintParentId, setMintParentId] = useState<string>('');
  const [mintTitleEn, setMintTitleEn] = useState<string>('');
  const [mintTitleAr, setMintTitleAr] = useState<string>('');
  const [mintOwner, setMintOwner] = useState<string>('EEMP Operations');
  const [mintPriority, setMintPriority] = useState<UniversalPriority>('normal');
  const [mintStage, setMintStage] = useState<string>('Initialized');
  const [mintNotes, setMintNotes] = useState<string>('');

  // Edit Selected Record State
  const [editingRecord, setEditingRecord] = useState<UniversalIdRecord | null>(null);
  const [editTitleEn, setEditTitleEn] = useState('');
  const [editTitleAr, setEditTitleAr] = useState('');
  const [editOwner, setEditOwner] = useState('');
  const [editPriority, setEditPriority] = useState<UniversalPriority>('normal');
  const [editStatus, setEditStatus] = useState<UniversalLifecycleStatus>('active');
  const [editStage, setEditStage] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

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
      }, 2200);
    }
  };

  const fetchRegistry = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        tenantSlug: scopedTenantSlug,
        entityType: typeFilter,
        status: statusFilter,
        search: searchQuery,
      });
      const res = await fetch(`/api/id-engine/registry?${qs.toString()}`, {
        headers: { ...(authHeaders || {}), 'X-Tenant-Slug': scopedTenantSlug },
      });
      if (res.ok) {
        const data = (await res.json()) as UniversalIdRegistrySnapshot;
        setSnapshot(data);
      }
    } finally {
      setLoading(false);
    }
  }, [scopedTenantSlug, typeFilter, statusFilter, searchQuery, authHeaders]);

  useEffect(() => {
    void fetchRegistry();
  }, [fetchRegistry]);

  const handleMintNewId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mintTitleEn.trim()) return;
    await runGuarded('mint-enterprise-id', async () => {
      notify('saving', 'Minting Enterprise ID…', 'جاري إصدار المعرف الموحد…');
      try {
        const res = await fetch('/api/id-engine/mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entityType: mintType,
            tenantSlug: mintTenantSlug.trim() || '_platform',
            parentEntityId: mintParentId.trim().toUpperCase(),
            titleEn: mintTitleEn.trim(),
            titleAr: mintTitleAr.trim() || mintTitleEn.trim(),
            ownerName: mintOwner.trim() || 'EEMP Operations',
            priority: mintPriority,
            stageLabel: mintStage.trim() || 'Initialized',
            notes: mintNotes.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Mint failed');
        setMintTitleEn('');
        setMintTitleAr('');
        setMintParentId('');
        setMintNotes('');
        setMintOpen(false);
        await fetchRegistry();
        notify(
          'success',
          `Minted ${data.record.entityId}`,
          `تم إصدار المعرف ${data.record.entityId}`,
          'Logged in Universal ID Registry & History Vault'
        );
      } catch (err) {
        notify('error', 'Mint Failed', 'تعذر الإصدار', err instanceof Error ? err.message : '');
      }
    });
  };

  const openEditDrawer = (rec: UniversalIdRecord) => {
    setEditingRecord(rec);
    setEditTitleEn(rec.titleEn);
    setEditTitleAr(rec.titleAr);
    setEditOwner(rec.ownerName);
    setEditPriority(rec.priority);
    setEditStatus(rec.lifecycleStatus);
    setEditStage(rec.stageLabel);
    setEditNotes(rec.notes);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    await runGuarded(`edit-id-${editingRecord.id}`, async () => {
      notify('saving', `Updating ${editingRecord.entityId}…`, `جاري تحديث ${editingRecord.entityId}…`);
      const res = await fetch(`/api/id-engine/registry/${editingRecord.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleEn: editTitleEn.trim(),
          titleAr: editTitleAr.trim(),
          ownerName: editOwner.trim(),
          priority: editPriority,
          lifecycleStatus: editStatus,
          stageLabel: editStage.trim(),
          notes: editNotes.trim(),
        }),
      });
      if (res.ok) {
        setEditingRecord(null);
        await fetchRegistry();
        notify('success', 'Item Updated', 'تم حفظ التعديلات بنجاح');
      } else {
        notify('error', 'Update Failed', 'تعذر تحديث السجل');
      }
    });
  };

  const handleQuickLifecycle = async (rec: UniversalIdRecord, lifecycleStatus: UniversalLifecycleStatus, stageLabel?: string) => {
    await runGuarded(`quick-life-${rec.id}`, async () => {
      const res = await fetch(`/api/id-engine/registry/${rec.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lifecycleStatus,
          ...(stageLabel ? { stageLabel } : {}),
        }),
      });
      if (res.ok) {
        await fetchRegistry();
        notify(
          'success',
          `${rec.entityId} → ${lifecycleStatus}`,
          `تم تحديث ${rec.entityId} إلى ${lifecycleStatus}`
        );
      }
    });
  };

  const handleDeleteRecord = async (rec: UniversalIdRecord) => {
    await runGuarded(`del-id-${rec.id}`, async () => {
      const res = await fetch(`/api/id-engine/registry/${rec.id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        if (editingRecord?.id === rec.id) setEditingRecord(null);
        await fetchRegistry();
        notify('success', `Deleted ${rec.entityId}`, `تم حذف ${rec.entityId} نهائياً`);
      }
    });
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Sequence Counters */}
      <section className="eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Hash className="w-4 h-4" />
              <span>
                {isAr
                  ? 'محرك المعرفات الموحد ولوحة التحكم الكاملة في كل عنصر وعملية'
                  : 'Universal Enterprise ID Engine & Full Item / Process / Operation Control Panel'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {isAr ? 'سجل المعرفات المركزي ولوحة التحكم (Edit / Archive / Cancel / Delete)' : 'Master ID Registry & Lifecycle Control Center'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {isAr
                ? 'معرفات تسلسلية فريدة للمنشآت (TNT)، العملاء (CUS)، الطلبات (REQ)، العروض (PRP)، الإجراءات (PRC)، العمليات (OPR)، الإبداعات (CRT)، وتوليدات الذكاء الاصطناعي (GEN) مع تحكم كامل بالتعديل والإيقاف والأرشفة والإلغاء والحذف.'
                : 'Centralized sequential IDs for Tenants (TNT), Clients (CUS), Price Requests (REQ), Proposals (PRP), Processes (PRC), Operations (OPR), Creations (CRT), and AI Generations (GEN)—with full Edit, Hold, Complete, Archive, Cancel, Restore, and Delete controls.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMintOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'إصدار معرف جديد' : 'Mint New ID'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenDirectAgency}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs font-bold whitespace-nowrap"
            >
              <span>{isAr ? 'مكتب العملاء المباشرين' : 'Direct Customers Desk'}</span>
            </button>
            {snapshot && (
              <button
                type="button"
                onClick={() => exportUniversalIdRegistryExcel(snapshot.records)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void fetchRegistry()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sequence Counters Strip */}
        {snapshot && (
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
            {snapshot.sequences.map((seq) => {
              const meta = ENTITY_TYPE_LABELS[seq.entityType];
              const active = typeFilter === seq.entityType;
              return (
                <button
                  key={seq.entityType}
                  type="button"
                  onClick={() => setTypeFilter(active ? 'all' : seq.entityType)}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono font-black text-indigo-600 dark:text-indigo-400">
                    <span>{seq.prefix}</span>
                    <span className="tabular-nums text-slate-900 dark:text-white">
                      {snapshot.countsByType[seq.entityType] || 0}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate">
                    {isAr ? meta?.ar || seq.entityType : meta?.en || seq.entityType}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Mint New ID Form */}
        {mintOpen && (
          <form
            onSubmit={handleMintNewId}
            className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <select
              value={mintType}
              onChange={(e) => setMintType(e.target.value as UniversalIdEntityType)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              {(Object.keys(ENTITY_TYPE_LABELS) as UniversalIdEntityType[]).map((k) => (
                <option key={k} value={k}>
                  {ENTITY_TYPE_LABELS[k].prefix} — {isAr ? ENTITY_TYPE_LABELS[k].ar : ENTITY_TYPE_LABELS[k].en}
                </option>
              ))}
            </select>
            <input
              value={mintTenantSlug}
              onChange={(e) => setMintTenantSlug(e.target.value)}
              placeholder="Scope (_platform, direct_customer, oxengl…)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              value={mintParentId}
              onChange={(e) => setMintParentId(e.target.value.toUpperCase())}
              placeholder={isAr ? 'المعرف الأب (اختياري مثال: CUS-2026-0001)' : 'Parent ID (optional, e.g. CUS-2026-0001)'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
            <input
              required
              value={mintTitleEn}
              onChange={(e) => setMintTitleEn(e.target.value)}
              placeholder={isAr ? 'اسم العنصر / العملية (EN) *' : 'Item / Process / Operation Title (EN) *'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              value={mintTitleAr}
              onChange={(e) => setMintTitleAr(e.target.value)}
              placeholder={isAr ? 'اسم العنصر / العملية (AR)' : 'Title (AR)'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <select
              value={mintPriority}
              onChange={(e) => setMintPriority(e.target.value as UniversalPriority)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="low">Priority: Low</option>
              <option value="normal">Priority: Normal</option>
              <option value="high">Priority: High</option>
              <option value="critical">Priority: Critical</option>
            </select>
            <input
              value={mintOwner}
              onChange={(e) => setMintOwner(e.target.value)}
              placeholder={isAr ? 'المسؤول' : 'Owner Name'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              value={mintStage}
              onChange={(e) => setMintStage(e.target.value)}
              placeholder={isAr ? 'المرحلة الحالية' : 'Current Stage'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              value={mintNotes}
              onChange={(e) => setMintNotes(e.target.value)}
              placeholder={isAr ? 'ملاحظات تشغيلية…' : 'Operational notes…'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <div className="sm:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMintOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isBusy('mint-enterprise-id')}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
              >
                {isAr ? 'إصدار وحفظ في السجل' : 'Mint & Register ID'}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col md:flex-row gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث بالمعرف (CUS / REQ / OPR / GEN) أو العنوان أو المسؤول…'
                  : 'Search by ID code (CUS / REQ / OPR / GEN), title, parent ID, or owner…'
              }
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="all">{isAr ? 'كل أنواع المعرفات' : 'All Entity Types'}</option>
            {(Object.keys(ENTITY_TYPE_LABELS) as UniversalIdEntityType[]).map((k) => (
              <option key={k} value={k}>
                {ENTITY_TYPE_LABELS[k].prefix} — {isAr ? ENTITY_TYPE_LABELS[k].ar : ENTITY_TYPE_LABELS[k].en}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
            <option value="active">Active</option>
            <option value="in_progress">In Progress</option>
            <option value="on_hold">On Hold</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </section>

      {/* Master Control Table + Edit Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section
          className={`${
            editingRecord ? 'xl:col-span-8' : 'xl:col-span-12'
          } eemp-light-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 overflow-x-auto`}
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-semibold">{isAr ? 'المعرف ID' : 'Enterprise ID'}</th>
                <th className="py-2.5 px-3 font-semibold">{isAr ? 'العنصر / العملية' : 'Item / Process / Operation'}</th>
                <th className="py-2.5 px-3 font-semibold">{isAr ? 'النطاق والأب' : 'Scope / Parent'}</th>
                <th className="py-2.5 px-3 font-semibold">{isAr ? 'الحالة والمرحلة' : 'Status / Stage'}</th>
                <th className="py-2.5 pl-3 font-semibold text-right">{isAr ? 'لوحة التحكم' : 'Full Controls'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {snapshot?.records.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 pr-3 align-top whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      <span>{rec.entityId}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(rec.entityId);
                          setCopiedId(rec.entityId);
                          window.setTimeout(() => setCopiedId(null), 1200);
                        }}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Copy ID"
                      >
                        {copiedId === rec.entityId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="text-[10px] uppercase font-semibold text-slate-400 mt-0.5">
                      {rec.entityType} • {rec.priority}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top max-w-xs">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {isAr ? rec.titleAr || rec.titleEn : rec.titleEn}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {rec.ownerName}
                      {rec.notes ? ` — ${rec.notes.slice(0, 60)}` : ''}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top whitespace-nowrap">
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {rec.tenantSlug}
                    </div>
                    {rec.parentEntityId && (
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        ↳ {rec.parentEntityId}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-3 align-top whitespace-nowrap">
                    <div className={`font-bold uppercase text-[11px] ${STATUS_STYLES[rec.lifecycleStatus]}`}>
                      {rec.lifecycleStatus.replace('_', ' ')}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{rec.stageLabel}</div>
                  </td>

                  <td className="py-3 pl-3 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditDrawer(rec)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600"
                        title={isAr ? 'تعديل' : 'Edit'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {rec.lifecycleStatus !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => void handleQuickLifecycle(rec, 'completed', 'Completed')}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                          title={isAr ? 'إكمال' : 'Complete'}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {rec.lifecycleStatus !== 'on_hold' && (
                        <button
                          type="button"
                          onClick={() => void handleQuickLifecycle(rec, 'on_hold', 'Paused / On Hold')}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600"
                          title={isAr ? 'تعليق مؤقت' : 'Put On Hold'}
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleQuickLifecycle(
                            rec,
                            rec.lifecycleStatus === 'archived' || rec.lifecycleStatus === 'cancelled'
                              ? 'active'
                              : 'archived',
                            rec.lifecycleStatus === 'archived' || rec.lifecycleStatus === 'cancelled'
                              ? 'Restored'
                              : 'Archived'
                          )
                        }
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600"
                        title={
                          rec.lifecycleStatus === 'archived' || rec.lifecycleStatus === 'cancelled'
                            ? isAr
                              ? 'استعادة'
                              : 'Restore'
                            : isAr
                            ? 'أرشفة'
                            : 'Archive'
                        }
                      >
                        {rec.lifecycleStatus === 'archived' || rec.lifecycleStatus === 'cancelled' ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {rec.lifecycleStatus !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => void handleQuickLifecycle(rec, 'cancelled', 'Cancelled')}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600"
                          title={isAr ? 'إلغاء' : 'Cancel'}
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {confirmDeleteId === rec.id ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteRecord(rec)}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                        >
                          {isAr ? 'تأكيد الحذف' : 'Confirm'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                          title={isAr ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Full Item Edit Panel */}
        {editingRecord && (
          <form
            onSubmit={handleSaveEdit}
            className="xl:col-span-4 eemp-light-card rounded-2xl border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {editingRecord.entityId}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isAr ? 'تحكم وتعديل العنصر' : 'Edit Item Control Panel'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Title (EN)</label>
                <input
                  required
                  value={editTitleEn}
                  onChange={(e) => setEditTitleEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Title (AR)</label>
                <input
                  value={editTitleAr}
                  onChange={(e) => setEditTitleAr(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">{isAr ? 'الحالة' : 'Status'}</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as UniversalLifecycleStatus)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="active">Active</option>
                    <option value="in_progress">In Progress</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">{isAr ? 'الأولوية' : 'Priority'}</label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as UniversalPriority)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isAr ? 'المسؤول' : 'Owner'}</label>
                <input
                  value={editOwner}
                  onChange={(e) => setEditOwner(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isAr ? 'المرحلة' : 'Stage Label'}</label>
                <input
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isAr ? 'ملاحظات' : 'Notes'}</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-3 py-2 text-xs font-semibold text-slate-500"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ التعديلات' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
