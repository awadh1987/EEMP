import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import { triggerTextDownload } from '../utils/brandDocExport';

export interface TenantDatabaseStatus {
  tenantSlug: string;
  dbMode: 'managed' | 'external' | string;
  dbStatus: string;
  dbName: string;
  dbHost: string;
  dbPort: number;
  dbUser: string;
  sslMode: string;
  schemaVersion: string;
  pgVersion?: string;
  migrationStatus: string;
  lastBackupAt: string | null;
  lastVerifiedAt: string | null;
  dbSizeBytes: number;
  totalRows: number;
  tables: Array<{ name: string; rows: number }>;
}

interface TenantDatabaseManagerModalProps {
  isOpen: boolean;
  tenantSlug: string;
  tenantName: string;
  authHeaders: Record<string, string>;
  uiLang: UiLanguage;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onStatusChanged?: () => void;
}

type WizardStep = 1 | 2 | 3 | 4;

export const TenantDatabaseManagerModal: React.FC<TenantDatabaseManagerModalProps> = ({
  isOpen,
  tenantSlug,
  tenantName,
  authHeaders,
  uiLang,
  onClose,
  onNotify,
  onStatusChanged,
}) => {
  const isAr = uiLang === 'ar';
  const [step, setStep] = useState<WizardStep>(1);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<TenantDatabaseStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Backup Export
  const [exporting, setExporting] = useState(false);
  const [backupDone, setBackupDone] = useState(false);

  // Step 2: External DB DSN & Test
  const [externalDsn, setExternalDsn] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    reachable: boolean;
    latencyMs: number;
    database: string;
    host: string;
    pgVersion: string;
  } | null>(null);

  // Step 3: Migration
  const [migrating, setMigrating] = useState(false);
  const [migrationTables, setMigrationTables] = useState<
    Array<{ table: string; sourceRows: number; targetRows: number; matched: boolean }>
  >([]);

  // Step 4: Rollback
  const [rollingBack, setRollingBack] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/database/status`, {
        headers: { ...authHeaders, 'X-Tenant-Slug': tenantSlug },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Failed to load database status.');
      }
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load database status.');
    } finally {
      setLoading(false);
    }
  }, [tenantSlug, authHeaders]);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setError(null);
      setTestResult(null);
      setMigrationTables([]);
      void loadStatus();
    }
  }, [isOpen, loadStatus]);

  if (!isOpen) return null;

  const handleExportBackup = async () => {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/database/export`, {
        method: 'POST',
        headers: { ...authHeaders, 'X-Tenant-Slug': tenantSlug },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Backup export failed.');
      }
      triggerTextDownload(data.filename || `${tenantSlug}_backup.sql`, data.sql || '', 'application/sql');
      setBackupDone(true);
      onNotify(
        'success',
        isAr
          ? `تم تصدير نسخة SQL الاحتياطية لمساحة العمل (${data.filename}).`
          : `Tenant SQL backup downloaded (${data.filename}).`
      );
      void loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleTestConnection = async () => {
    if (!externalDsn.trim()) {
      setError(isAr ? 'يرجى إدخال رابط PostgreSQL الخارجي أولاً.' : 'Enter an external PostgreSQL DSN first.');
      return;
    }
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/database/test-connection`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenantSlug,
        },
        body: JSON.stringify({ dsn: externalDsn.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Connection test failed.');
      }
      setTestResult(data);
      onNotify(
        'success',
        isAr
          ? `تم الاتصال بنجاح بقاعدة البيانات الخارجية (${data.latencyMs}ms).`
          : `External PostgreSQL reachable (${data.latencyMs}ms) and write-verified.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleRunMigration = async () => {
    if (!externalDsn.trim()) return;
    setMigrating(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/database/migrate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenantSlug,
        },
        body: JSON.stringify({ dsn: externalDsn.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Migration failed.');
      }
      setMigrationTables(Array.isArray(data.tables) ? data.tables : []);
      setStep(4);
      onNotify(
        'success',
        isAr
          ? `تم ترحيل بيانات مساحة العمل (${tenantSlug}) والتحقق 100% من الصفوف وتفعيل الخادم الخارجي.`
          : `Tenant "${tenantSlug}" migrated with 100% row-count verification and switched to external DB.`
      );
      await loadStatus();
      onStatusChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Migration failed.');
    } finally {
      setMigrating(false);
    }
  };

  const handleRollback = async () => {
    setRollingBack(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenantSlug)}/database/rollback`, {
        method: 'POST',
        headers: { ...authHeaders, 'X-Tenant-Slug': tenantSlug },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Rollback failed.');
      }
      onNotify(
        'success',
        isAr
          ? `تم الرجوع إلى قاعدة البيانات المدارة المعزولة (${data.dbName}).`
          : `Rolled back cleanly to managed isolated DB (${data.dbName}).`
      );
      await loadStatus();
      onStatusChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setRollingBack(false);
    }
  };

  const formatBytes = (b: number) => {
    if (!b) return '0 KB';
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-700 dark:text-teal-300 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {isAr
                  ? `إدارة قاعدة البيانات والترحيل الخارجي (BYO-DB) · ${tenantName}`
                  : `Database & External Migration Manager (BYO-DB) · ${tenantName}`}
              </h2>
              <p dir="ltr" className="text-xs font-mono-tabular text-slate-500 truncate">
                {tenantSlug} · {status?.dbMode === 'external' ? 'External PostgreSQL' : `Managed (${status?.dbName || `eemp_tenant_${tenantSlug}`})`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
              title={isAr ? 'تحديث الحالة' : 'Refresh status'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Live Status Summary Strip */}
          {status && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">{isAr ? 'وضع قاعدة البيانات' : 'DB Mode'}</p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5 capitalize">
                  {status.dbMode === 'external'
                    ? isAr
                      ? 'خادم خارجي (BYO-DB)'
                      : 'External BYO-DB'
                    : isAr
                    ? 'معزولة مدارة'
                    : 'Managed Isolated'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">{isAr ? 'اسم القاعدة' : 'Database'}</p>
                <p dir="ltr" className="font-mono-tabular font-bold text-teal-700 dark:text-teal-300 mt-0.5 truncate">
                  {status.dbName}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">{isAr ? 'الحجم والصفوف' : 'Size & Rows'}</p>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatBytes(status.dbSizeBytes)} · {status.totalRows} rows
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">{isAr ? 'آخر نسخة احتياطية' : 'Last Backup'}</p>
                <p className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                  {status.lastBackupAt ? new Date(status.lastBackupAt).toLocaleDateString() : isAr ? 'لم يتم بعد' : 'Not yet'}
                </p>
              </div>
            </div>
          )}

          {/* 4-Step Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(
              [
                { id: 1, en: '1. Export Backup', ar: '١. تصدير نسخة احتياطية' },
                { id: 2, en: '2. Test External DB', ar: '٢. فحص الخادم الخارجي' },
                { id: 3, en: '3. Migrate & Verify', ar: '٣. الترحيل والتحقق' },
                { id: 4, en: '4. Cut Over / Rollback', ar: '٤. التفعيل أو الرجوع' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`px-3 py-2 rounded-xl border text-start font-semibold transition-colors ${
                  step === s.id
                    ? 'bg-teal-700 text-white border-teal-700'
                    : step > s.id
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                }`}
              >
                {isAr ? s.ar : s.en}
              </button>
            ))}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Export Backup & Table Inventory */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  {isAr ? 'الخطوة ١: مراجعة الجداول وتصدير نسخة SQL احتياطية' : 'Step 1: Inspect Tables & Export Tenant-Only SQL Backup'}
                </h3>
                <p className="text-slate-600 dark:text-slate-400">
                  {isAr
                    ? 'قبل الترحيل إلى خادم PostgreSQL خارجي، حمّل نسخة SQL معزولة خاصة بهذه الوكالة فقط.'
                    : 'Before migrating to your own PostgreSQL server, download a clean tenant-only SQL backup.'}
                </p>
              </div>

              {status?.tables && status.tables.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {status.tables.map((t) => (
                    <div
                      key={t.name}
                      className="px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <span dir="ltr" className="font-mono-tabular text-slate-700 dark:text-slate-300 truncate">
                        {t.name}
                      </span>
                      <span className="font-mono-tabular font-bold text-teal-700 dark:text-teal-400">
                        {t.rows}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={exporting}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl disabled:opacity-60"
                >
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>
                    {backupDone
                      ? isAr
                        ? 'تم تنزيل النسخة · تنزيل مجدداً'
                        : 'Backup Downloaded · Export Again'
                      : isAr
                      ? 'تصدير نسخة SQL الآن'
                      : 'Export Tenant SQL Backup'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl"
                >
                  <span>{isAr ? 'التالي: إعداد الخادم الخارجي' : 'Next: Configure External DB'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Enter External PostgreSQL DSN & Test Connection */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isAr ? 'رابط اتصال PostgreSQL الخارجي (DSN)' : 'Target External PostgreSQL DSN'}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={externalDsn}
                  onChange={(e) => setExternalDsn(e.target.value)}
                  placeholder="postgresql://user:password@db.your-agency.com:5432/agency_eemp?sslmode=require"
                  className="w-full px-3.5 py-2.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? 'يتم تشفير رابط الاتصال على الخادم ولا يتم عرضه مجدداً في واجهة المستخدم أو استجابات API.'
                    : 'Your DSN is encrypted server-side and raw credentials are never returned to the UI or API.'}
                </p>
              </div>

              {testResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {isAr ? 'تم التحقق من الاتصال والصلاحيات بنجاح' : 'Connection & Write Permissions Verified'}
                    </p>
                    <p dir="ltr" className="font-mono-tabular text-[11px] mt-0.5">
                      {testResult.host} / {testResult.database} · {testResult.latencyMs}ms · {testResult.pgVersion}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing || !externalDsn.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl disabled:opacity-50"
                >
                  {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
                  <span>{isAr ? 'فحص الاتصال (بدون تغيير التوجيه)' : 'Test Connection (Safe Dry-Run)'}</span>
                </button>
                <button
                  type="button"
                  disabled={!testResult}
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl disabled:opacity-40"
                >
                  <span>{isAr ? 'التالي: الترحيل والتحقق' : 'Next: Migrate & Verify'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Migrate & Verify Row Counts */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-100 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isAr ? 'ترحيل آمن مع تحقق 100% من الصفوف' : 'Zero-Loss Verified Migration'}</span>
                </p>
                <p>
                  {isAr
                    ? 'سيقوم النظام بتهيئة مخطط eemp على قاعدة البيانات الخارجية، ونسخ كافة الجداول بترتيب آمن، ومطابقة عدد الصفوف 100% قبل تحويل التوجيه.'
                    : 'EEMP will initialize the eemp schema on your external PostgreSQL DB, copy all tenant tables in deterministic order, verify 100% row-count parity, and only cut over if every table matches.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl"
                >
                  {isAr ? 'رجوع' : 'Back'}
                </button>
                <button
                  type="button"
                  onClick={handleRunMigration}
                  disabled={migrating || !externalDsn.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl disabled:opacity-50"
                >
                  {migrating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Server className="w-4 h-4" />}
                  <span>
                    {migrating
                      ? isAr
                        ? 'جاري الترحيل والتحقق...'
                        : 'Migrating & Verifying...'
                      : isAr
                      ? 'بدء الترحيل والتحقق وتفعيل الخادم الخارجي'
                      : 'Start Verified Migration & Cut Over'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Cut Over Complete / Rollback */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-100 space-y-1">
                <p className="font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {status?.dbMode === 'external'
                      ? isAr
                        ? 'التوجيه النشط: قاعدة بيانات PostgreSQL خارجية (BYO-DB)'
                        : 'Active Routing: External PostgreSQL Database (BYO-DB)'
                      : isAr
                      ? 'التوجيه النشط: قاعدة البيانات المدارة المعزولة'
                      : 'Active Routing: Managed Isolated Database'}
                  </span>
                </p>
                <p dir="ltr" className="font-mono-tabular text-[11px]">
                  {status?.dbHost}:{status?.dbPort}/{status?.dbName} · status={status?.migrationStatus}
                </p>
              </div>

              {migrationTables.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-start">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-start">Table</th>
                        <th className="px-3 py-2 text-start">Source</th>
                        <th className="px-3 py-2 text-start">Target</th>
                        <th className="px-3 py-2 text-start">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {migrationTables.map((t) => (
                        <tr key={t.table}>
                          <td dir="ltr" className="px-3 py-1.5 font-mono-tabular">{t.table}</td>
                          <td className="px-3 py-1.5 font-mono-tabular">{t.sourceRows}</td>
                          <td className="px-3 py-1.5 font-mono-tabular">{t.targetRows}</td>
                          <td className="px-3 py-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                            {t.matched ? '100% Match' : 'Mismatch'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {status?.dbMode === 'external' ? (
                  <button
                    type="button"
                    onClick={handleRollback}
                    disabled={rollingBack}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-xl"
                  >
                    {rollingBack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    <span>{isAr ? 'الرجوع للقاعدة المدارة (Rollback)' : 'Rollback to Managed Isolated DB'}</span>
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    {isAr
                      ? 'يمكنك الترحيل إلى خادم خارجي في أي وقت عبر الخطوة ٢.'
                      : 'You can migrate to an external PostgreSQL server anytime via Step 2.'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 rounded-xl"
                >
                  {isAr ? 'إغلاق' : 'Done'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
