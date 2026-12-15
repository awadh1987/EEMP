import React, { useMemo, useState } from 'react';
import {
  Clock,
  Database,
  Download,
  HardDriveDownload,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { BrandedFeedbackState } from '../types/platformOps';
import type { BackupPolicyConfig, BackupRecordItem } from '../types/opsSuite';
import { useActionGuard } from '../hooks/useActionGuard';

interface BackupRetentionHubProps {
  backups: BackupRecordItem[];
  policies: BackupPolicyConfig[];
  cleanerMeta: {
    retentionDays: number;
    lastSweepAt: string;
    totalPurgedLastSweep: number;
  };
  productions: ProductionProfile[];
  activeTenantSlug: string;
  uiLang: UiLanguage;
  onRefresh: () => Promise<void>;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRemainingTime(expiresAtIso: string, isAr: boolean): string {
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (diffMs <= 0) return isAr ? 'منتهي (قيد التنظيف)' : 'Expired (Queued for cleaner)';
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return isAr ? `متبقي ${days} يوم و ${hours} ساعة` : `${days}d ${hours}h left`;
}

export const BackupRetentionHub: React.FC<BackupRetentionHubProps> = ({
  backups,
  policies,
  cleanerMeta,
  productions,
  activeTenantSlug,
  uiLang,
  onRefresh,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [selectedScope, setSelectedScope] = useState<string>('_platform');
  const [manualLabel, setManualLabel] = useState('');

  const activePolicy = useMemo(() => {
    return (
      policies.find((p) => p.tenantSlug === selectedScope) || {
        id: 0,
        tenantSlug: selectedScope,
        autoEnabled: true,
        intervalHours: 24,
        retentionDays: 7,
        lastAutoBackupAt: null,
        lastCleanupAt: cleanerMeta.lastSweepAt,
        lastPurgedCount: cleanerMeta.totalPurgedLastSweep,
        updatedAt: new Date().toISOString(),
      }
    );
  }, [policies, selectedScope, cleanerMeta]);

  const visibleBackups = useMemo(() => {
    if (selectedScope === 'all') return backups;
    return backups.filter((b) => b.tenantSlug === selectedScope);
  }, [backups, selectedScope]);

  const totalSizeBytes = useMemo(
    () => visibleBackups.reduce((sum, b) => sum + (b.sizeBytes || 0), 0),
    [visibleBackups]
  );

  const handleCreateManualBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetScope = selectedScope === 'all' ? '_platform' : selectedScope;
    await runGuarded('backup_create', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Capturing PostgreSQL Backup Snapshot',
        titleAr: 'جاري إنشاء نسخة احتياطية مشفرة من PostgreSQL',
        detailEn: `Computing SHA-256 checksum & 7-day expiry for ${targetScope === '_platform' ? 'Full EEMP Platform' : targetScope}...`,
        detailAr: 'جاري حساب بصمة التحقق SHA-256 وضبط التنظيف التلقائي بعد 7 أيام...',
      });
      try {
        const res = await fetch('/api/ops/backups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantSlug: targetScope,
            backupType: 'manual',
            label: manualLabel.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Backup creation failed.');
        setManualLabel('');
        await onRefresh();
        onNotify(
          'success',
          isAr
            ? `تم إنشاء النسخة الاحتياطية ${data.backup.backupCode} (تُحذف تلقائياً بعد أسبوع).`
            : `Backup ${data.backup.backupCode} captured with 7-day auto-expiry.`
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to create backup.');
      } finally {
        onFeedback(null);
      }
    });
  };

  const handleSavePolicy = async (nextAutoEnabled: boolean, nextIntervalHours: number) => {
    const targetScope = selectedScope === 'all' ? '_platform' : selectedScope;
    await runGuarded('backup_policy', async () => {
      try {
        const res = await fetch('/api/ops/backups/policy', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantSlug: targetScope,
            autoEnabled: nextAutoEnabled,
            intervalHours: nextIntervalHours,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update backup policy.');
        await onRefresh();
        onNotify(
          'success',
          isAr
            ? 'تم تحديث سياسة النسخ الاحتياطي التلقائي والتنظيف الأسبوعي.'
            : 'Automatic backup schedule & 7-day cleaner policy updated.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to save policy.');
      }
    });
  };

  const handleRunSevenDayCleaner = async () => {
    await runGuarded('backup_cleaner', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'Running 1-Week Retention Cleaner',
        titleAr: 'جاري تشغيل منظف النسخ الأقدم من أسبوع',
        detailEn: 'Purging expired snapshots (> 7 days) and checking scheduled backups...',
        detailAr: 'إزالة النسخ المنتهية (> 7 أيام) والتحقق من النسخ المجدولة...',
      });
      try {
        const res = await fetch('/api/ops/backups/clean', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Cleaner failed.');
        await onRefresh();
        onNotify(
          'success',
          isAr
            ? `اكتمل التنظيف الأسبوعي: تم حذف ${data.purgedCount} نسخة منتهية وإنشاء ${data.autoCreated} نسخة مجدولة.`
            : `7-day cleaner complete: purged ${data.purgedCount} expired snapshot(s), created ${data.autoCreated} scheduled backup(s).`
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : '7-day cleaner failed.');
      } finally {
        onFeedback(null);
      }
    });
  };

  const handleDownloadBackup = async (backup: BackupRecordItem) => {
    await runGuarded(`backup_dl_${backup.id}`, async () => {
      try {
        const res = await fetch(`/api/ops/backups/${backup.id}/download`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Download failed.');
        const blob = new Blob([data.payloadJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${backup.backupCode}-${backup.tenantSlug}.json`;
        a.click();
        URL.revokeObjectURL(url);
        onNotify(
          'success',
          isAr
            ? `تم تنزيل ${backup.backupCode} والتحقق من سلامة SHA-256 (${data.integrityValid ? 'سليم' : 'غير مطابق'}).`
            : `Downloaded ${backup.backupCode} — SHA-256 integrity ${data.integrityValid ? 'VERIFIED' : 'MISMATCH'}.`
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Download failed.');
      }
    });
  };

  const handleRestoreBackup = async (backup: BackupRecordItem) => {
    await runGuarded(`backup_restore_${backup.id}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Verifying & Restoring ${backup.backupCode}`,
        titleAr: `جاري التحقق واستعادة ${backup.backupCode}`,
        detailEn: 'Creating a pre-restore safety snapshot before applying verified data...',
        detailAr: 'يتم أخذ نسخة أمان مسبقة قبل الاستعادة الموثقة...',
      });
      try {
        const res = await fetch(`/api/ops/backups/${backup.id}/restore`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Restore failed.');
        await onRefresh();
        onNotify(
          'success',
          isAr
            ? `تمت استعادة ${backup.backupCode} مع إنشاء نسخة أمان ${data.safetyBackup.backupCode}.`
            : `Restored ${backup.backupCode} safely (pre-restore backup ${data.safetyBackup.backupCode} saved).`
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Restore failed.');
      } finally {
        onFeedback(null);
      }
    });
  };

  const handleDeleteBackup = async (backup: BackupRecordItem) => {
    await runGuarded(`backup_del_${backup.id}`, async () => {
      try {
        const res = await fetch(`/api/ops/backups/${backup.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed.');
        await onRefresh();
        onNotify('success', isAr ? `تم حذف النسخة ${backup.backupCode}.` : `Deleted ${backup.backupCode}.`);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & 1-Week Retention Policy Controls */}
      <section className="eemp-light-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'النسخ الاحتياطي التلقائي واليدوي + منظف الأسبوع الواحد' : 'Automatic & Manual Backup Vault · 1-Week (7-Day) Cleaner'}
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr ? 'نظام النسخ الاحتياطي والاستعادة والتنظيف الأسبوعي' : 'Backup & 7-Day Retention Center'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'نسخ احتياطي مجدول تلقائياً وفوري يدوياً لقاعدة بيانات EEMP ولكل منشأة مع تحقق SHA-256 وحذف تلقائي للنسخ الأقدم من 7 أيام.'
                : 'Automated scheduled and on-demand PostgreSQL snapshots per EEMP or tenant, verified by SHA-256 checksums and automatically purged after 7 days.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleRunSevenDayCleaner()}
            disabled={isBusy('backup_cleaner')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isAr ? 'تشغيل منظف الـ 7 أيام الآن' : 'Run 7-Day Cleaner Now'}</span>
          </button>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500">{isAr ? 'النسخ النشطة' : 'Active Snapshots'}</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {visibleBackups.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">{isAr ? 'إجمالي الحجم المخزن' : 'Stored Footprint'}</div>
            <div className="text-2xl font-bold font-mono-tabular text-teal-700 dark:text-teal-300 mt-0.5">
              {formatBytes(totalSizeBytes)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">{isAr ? 'سياسة التنظيف التلقائي' : 'Auto-Cleaner Window'}</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {cleanerMeta.retentionDays} {isAr ? 'أيام' : 'Days'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">{isAr ? 'آخر عملية تنظيف' : 'Last Cleaner Sweep'}</div>
            <div className="text-sm font-semibold font-mono-tabular text-slate-800 dark:text-slate-200 mt-1.5">
              {cleanerMeta.lastSweepAt.slice(0, 16).replace('T', ' ')}
            </div>
            <div className="text-[11px] text-slate-400">
              {cleanerMeta.totalPurgedLastSweep} {isAr ? 'نسخ محذوفة' : 'purged'}
            </div>
          </div>
        </div>
      </section>

      {/* Two-Column Action Row: Manual Backup Trigger + Auto Schedule Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleCreateManualBackup(e)}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <HardDriveDownload className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>{isAr ? 'إنشاء نسخة احتياطية يدوية فورية' : 'Create Manual Backup Snapshot'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">{isAr ? 'نطاق النسخ الاحتياطي' : 'Backup Scope'}</label>
              <select
                value={selectedScope}
                onChange={(e) => setSelectedScope(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="_platform">{isAr ? 'منصة EEMP كاملة (جميع الجداول)' : 'Full EEMP Platform (All Tables)'}</option>
                <option value="all">{isAr ? 'عرض جميع النسخ (EEMP + المنشآت)' : 'Show All Backups (EEMP + Tenants)'}</option>
                {productions.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {isAr ? `منشأة: ${p.nameAr}` : `Tenant: ${p.nameEn}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">{isAr ? 'تسمية النسخة (اختياري)' : 'Snapshot Label (Optional)'}</label>
              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder={isAr ? 'مثال: قبل إطلاق حملة رمضان' : 'e.g. Pre-Q3 Launch Checkpoint'}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-500">
              {isAr
                ? 'تشمل العقود، العروض، القوالب، المستخدمين، القنوات، الويب هوك، والمواقع.'
                : 'Captures proposals, contracts, AI templates, users, channels, webhooks, locations & history.'}
            </span>
            <button
              type="submit"
              disabled={isBusy('backup_create')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{isAr ? 'نسخ احتياطي الآن' : 'Capture Backup Now'}</span>
            </button>
          </div>
        </form>

        {/* Automatic Scheduler & 7-Day Cleaner Policy */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Clock className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <span>{isAr ? 'جدولة النسخ التلقائي' : 'Automatic Schedule & 1-Week Cleaner'}</span>
            </div>
            {activeTenantSlug && selectedScope !== activeTenantSlug && (
              <button
                type="button"
                onClick={() => setSelectedScope(activeTenantSlug)}
                className="text-[11px] text-teal-700 dark:text-teal-300 hover:underline"
              >
                {activeTenantSlug}
              </button>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                {isAr ? 'تفعيل النسخ الاحتياطي التلقائي' : 'Enable Automatic Scheduled Backups'}
              </span>
              <input
                type="checkbox"
                checked={activePolicy.autoEnabled}
                onChange={(e) =>
                  void handleSavePolicy(e.target.checked, activePolicy.intervalHours)
                }
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
            </label>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-400">
                {isAr ? 'تكرار النسخ التلقائي' : 'Backup Frequency'}
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {[6, 12, 24].map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => void handleSavePolicy(activePolicy.autoEnabled, hrs)}
                    className={`px-2.5 py-1 text-xs font-mono-tabular rounded-md transition-colors ${
                      activePolicy.intervalHours === hrs
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {hrs}h
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <span className="text-slate-500">
                {isAr ? 'مدة الاحتفاظ التلقائي (منظف أسبوعي):' : 'Automated Cleaner Retention:'}
              </span>
              <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                7 {isAr ? 'أيام (أسبوع واحد)' : 'Days (1 Week)'}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Snapshots Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل النسخ الاحتياطية المحفوظة (تُحذف تلقائياً بعد 7 أيام)' : 'Stored Snapshots (Auto-Cleaned After 7 Days)'}
            </h2>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الرمز والنوع' : 'Code & Mode'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'النطاق والتسمية' : 'Scope & Label'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'السجلات والحجم' : 'Rows & Size'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'بصمة SHA-256' : 'SHA-256 Seal'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الحذف التلقائي' : '7-Day Expiry'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleBackups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    {isAr ? 'لا توجد نسخ احتياطية لهذا النطاق بعد.' : 'No snapshots captured for this scope yet.'}
                  </td>
                </tr>
              ) : (
                visibleBackups.map((b) => {
                  const totalRows = Object.values(b.recordCounts).reduce((s, n) => s + n, 0);
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                          {b.backupCode}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {b.backupType === 'auto_scheduled'
                            ? isAr
                              ? 'تلقائي مجدول'
                              : 'Auto-Scheduled'
                            : b.backupType === 'pre_restore'
                            ? isAr
                              ? 'أمان قبل الاستعادة'
                              : 'Pre-Restore Safety'
                            : isAr
                            ? 'يدوي'
                            : 'Manual'}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {b.label}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {b.tenantSlug === '_platform' ? 'EEMP Platform' : b.tenantSlug} ·{' '}
                          <span className="font-mono-tabular">{b.createdAt.slice(0, 16).replace('T', ' ')}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">
                          {totalRows.toLocaleString()} {isAr ? 'صف' : 'rows'}
                        </div>
                        <div className="text-[11px] text-slate-500">{formatBytes(b.sizeBytes)}</div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                        {b.checksumSha256.slice(0, 14)}…
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono-tabular text-teal-700 dark:text-teal-300 font-medium">
                          {formatRemainingTime(b.expiresAt, isAr)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-400">
                          {b.expiresAt.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDownloadBackup(b)}
                            disabled={isBusy(`backup_dl_${b.id}`)}
                            title={isAr ? 'تنزيل JSON والتحقق' : 'Download & Verify JSON'}
                            className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRestoreBackup(b)}
                            disabled={isBusy(`backup_restore_${b.id}`)}
                            title={isAr ? 'استعادة آمنة' : 'Safe Restore'}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-md"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isAr ? 'استعادة' : 'Restore'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBackup(b)}
                            disabled={isBusy(`backup_del_${b.id}`)}
                            title={isAr ? 'حذف النسخة' : 'Delete snapshot'}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
