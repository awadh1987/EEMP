import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx'; // export-only; untrusted XLSX.read() removed (EEMP-DEP-001)
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Zero-dependency RFC-4180 CSV parser avoiding vulnerable xlsx@0.18.5 client-side parsing (EEMP-DEP-001). */
function parseCsvSafely(text: string, maxRows = 200, maxCols = 50): { columns: string[]; rows: Record<string, string>[]; totalRows: number } {
  const table: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      if (row.length < maxCols) row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      if (row.length < maxCols) row.push(cell.trim());
      cell = '';
      if (row.some((v) => v.length > 0)) table.push(row);
      row = [];
      if (table.length >= maxRows + 1) break;
    } else {
      cell += ch;
    }
  }
  if (table.length < maxRows + 1 && (cell.length > 0 || row.length > 0)) {
    if (row.length < maxCols) row.push(cell.trim());
    if (row.some((v) => v.length > 0)) table.push(row);
  }
  if (table.length === 0) return { columns: [], rows: [], totalRows: 0 };
  const rawHeaders = table[0].slice(0, maxCols);
  const columns = rawHeaders.map((h, idx) => {
    const clean = h || `col_${idx + 1}`;
    return FORBIDDEN_PROTO_KEYS.has(clean) ? `col_${idx + 1}` : clean;
  });
  const dataRows = table.slice(1, maxRows + 1).map((vals) => {
    const out: Record<string, string> = Object.create(null) as Record<string, string>;
    for (let c = 0; c < columns.length; c++) {
      out[columns[c]] = String(vals[c] ?? '').trim();
    }
    return { ...out };
  });
  return { columns, rows: dataRows, totalRows: dataRows.length };
}
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Trash2,
  Upload,
} from 'lucide-react';
import { useActionGuard } from '../hooks/useActionGuard';
import { resolveTenantScopePolicy } from '../utils/authHeaders';
import type { CommerceAndAccountingSnapshot } from '../types/enterpriseOps';
import type {
  BrandedFeedbackState,
  PlatformDocumentRecord,
  PlatformOpsSnapshot,
} from '../types/platformOps';
import type { UiLanguage } from '../i18n/uiStrings';

interface DocumentCycleStudioProps {
  uiLang: UiLanguage;
  platformSnapshot: PlatformOpsSnapshot;
  commerceSnapshot: CommerceAndAccountingSnapshot;
  selectedTenantSlug: string;
  isolatedAgencySlug?: string | null;
  isSuperAdmin?: boolean;
  onPlatformUpdated: (next: PlatformOpsSnapshot) => void;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface ParsedImportPreview {
  fileName: string;
  docType: 'excel' | 'csv' | 'pdf';
  fileSizeBytes: number;
  columns: string[];
  rows: Record<string, string>[];
  note: string;
}

export const DocumentCycleStudio: React.FC<DocumentCycleStudioProps> = ({
  uiLang,
  platformSnapshot,
  commerceSnapshot,
  selectedTenantSlug,
  isolatedAgencySlug = null,
  isSuperAdmin = false,
  onPlatformUpdated,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const scopePolicy = useMemo(
    () =>
      resolveTenantScopePolicy({
        isolatedAgencySlug,
        isSuperAdmin,
        activeTenantSlug: selectedTenantSlug,
      }),
    [isolatedAgencySlug, isSuperAdmin, selectedTenantSlug]
  );

  const scopedTenants = useMemo(() => {
    if (scopePolicy.canSwitchTenants) return platformSnapshot.tenants;
    return platformSnapshot.tenants.filter((t) => t.slug === scopePolicy.lockedSlug);
  }, [platformSnapshot.tenants, scopePolicy]);

  const [scopeSlug, setScopeSlug] = useState<string>(
    scopePolicy.lockedSlug || selectedTenantSlug || '_platform'
  );
  const [category, setCategory] = useState<PlatformDocumentRecord['category']>('leads');
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);

  useEffect(() => {
    if (!scopePolicy.canSwitchTenants && scopePolicy.lockedSlug) {
      setScopeSlug(scopePolicy.lockedSlug);
    }
  }, [scopePolicy.canSwitchTenants, scopePolicy.lockedSlug]);

  const effectiveScopeSlug = scopePolicy.canSwitchTenants
    ? scopeSlug
    : scopePolicy.lockedSlug || selectedTenantSlug || 'eemp';

  const activeTenantLabel = useMemo(() => {
    const match = scopedTenants.find((t) => t.slug === effectiveScopeSlug);
    if (match) return isAr ? match.nameAr : match.nameEn;
    return effectiveScopeSlug;
  }, [scopedTenants, effectiveScopeSlug, isAr]);

  const logDocumentOp = async (payload: {
    title: string;
    docType: 'pdf' | 'excel' | 'csv';
    direction: 'import' | 'export';
    category: PlatformDocumentRecord['category'];
    rowCount: number;
    fileSizeBytes: number;
    summary: Record<string, unknown>;
  }) => {
    const idemKey = `doc-${effectiveScopeSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await fetch('/api/platform/documents', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Slug': effectiveScopeSlug,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({
        tenantSlug: effectiveScopeSlug,
        ...payload,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to log document cycle.');
    onPlatformUpdated(data.snapshot);
  };

  // Parse uploaded Excel (.xlsx/.xls), CSV, or PDF file
  const handleFileSelected = async (file: File) => {
    if (file.size > 12 * 1024 * 1024) {
      onNotify(
        'error',
        isAr ? 'الحد الأقصى لحجم الملف هو 12 ميجابايت.' : 'Maximum file size is 12 MB.'
      );
      return;
    }

    const lower = file.name.toLowerCase();
    onFeedback({
      visible: true,
      phase: 'processing',
      titleEn: `Analyzing ${file.name}`,
      titleAr: `جاري تحليل الملف ${file.name}`,
      detailEn: 'Extracting columns, rows, and metadata for tenant validation.',
      detailAr: 'استخراج الأعمدة والصفوف والبيانات الوصفية للتحقق قبل الحفظ.',
      progress: 55,
    });

    try {
      if (lower.endsWith('.csv')) {
        const csvText = await file.text();
        const parsed = parseCsvSafely(csvText, 200, 50);
        setPreview({
          fileName: file.name,
          docType: 'csv',
          fileSizeBytes: file.size,
          columns: parsed.columns,
          rows: parsed.rows,
          note: `Parsed ${parsed.totalRows} CSV row(s) safely (browser-native RFC-4180 parser; xlsx disabled for security).`,
        });
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        onNotify(
          'error',
          isAr
            ? 'تم تعطيل قراءة ملفات Excel (.xlsx/.xls) مؤقتاً داخل المتصفح لأسباب أمنية (CVE). يرجى حفظ الملف بصيغة CSV وإعادة الرفع.'
            : 'In-browser Excel (.xlsx/.xls) parsing is temporarily disabled for security (EEMP-DEP-001). Please export as .csv and re-upload.'
        );
        onFeedback({
          visible: false,
          phase: 'error',
          titleEn: 'Excel parsing disabled',
          titleAr: 'تم تعطيل قراءة Excel',
          detailEn: 'Export as .csv and re-upload.',
          detailAr: 'يرجى التصدير بصيغة CSV وإعادة الرفع.',
          progress: 0,
        });
        return;
      } else if (lower.endsWith('.pdf')) {
        const bytes = await file.arrayBuffer();
        const textChunk = new TextDecoder('latin1').decode(bytes.slice(0, 120_000));
        const pageMatches = textChunk.match(/\/Type\s*\/Page\b/g);
        const estimatedPages = pageMatches ? pageMatches.length : 1;
        setPreview({
          fileName: file.name,
          docType: 'pdf',
          fileSizeBytes: file.size,
          columns: ['File Name', 'Format', 'Estimated Pages', 'Size (KB)'],
          rows: [
            {
              'File Name': file.name,
              Format: 'PDF Document',
              'Estimated Pages': String(estimatedPages),
              'Size (KB)': String(Math.max(1, Math.round(file.size / 1024))),
            },
          ],
          note: `PDF validated (${estimatedPages} page(s)). Ready to archive in tenant PostgreSQL document cycle.`,
        });
      } else {
        throw new Error(
          isAr
            ? 'يرجى رفع ملف Excel (.xlsx/.xls) أو CSV أو PDF.'
            : 'Please upload an Excel (.xlsx/.xls), CSV, or PDF file.'
        );
      }
      onFeedback(null);
    } catch (err) {
      onFeedback(null);
      onNotify('error', err instanceof Error ? err.message : 'Unable to parse uploaded file.');
    }
  };

  const handleCommitImport = async () => {
    if (!preview) return;
    await runGuarded('commit_doc_import', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Committing Document Import to PostgreSQL',
        titleAr: 'جاري اعتماد استيراد الملف في قاعدة البيانات',
        detailEn: `Storing ${preview.rows.length} rows under tenant scope ${scopeSlug}.`,
        detailAr: `تسجيل ${preview.rows.length} سجل ضمن نطاق المنشأة ${scopeSlug}.`,
        progress: 80,
      });
      try {
        await logDocumentOp({
          title: preview.fileName,
          docType: preview.docType,
          direction: 'import',
          category,
          rowCount: preview.rows.length,
          fileSizeBytes: preview.fileSizeBytes,
          summary: {
            columns: preview.columns.slice(0, 12),
            sampleRows: preview.rows.slice(0, 5),
            note: preview.note,
          },
        });
        setPreview(null);
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? 'تم استيراد الملف وتسجيله في دورة المستندات بنجاح.'
            : 'Document imported and recorded in PostgreSQL document cycle.'
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Import Commit Failed',
          titleAr: 'تعذر اعتماد الاستيراد',
          detailEn: err instanceof Error ? err.message : 'Import failed.',
        });
      }
    });
  };

  // Export Multi-Sheet Excel Workbook (.xlsx)
  const handleExportExcelWorkbook = async () => {
    await runGuarded('export_excel_pack', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'Building Multi-Sheet Excel Workbook (.xlsx)',
        titleAr: 'جاري إنشاء مصنف Excel متعدد الأوراق (.xlsx)',
        detailEn: 'Packaging tenants, users, channels, invoices, and accounting ledger.',
        detailAr: 'تجميع المنشآت، المستخدمين، القنوات، الفواتير والقيود المحاسبية.',
        progress: 72,
      });
      try {
        const wb = XLSX.utils.book_new();
        const tenantsSheet = XLSX.utils.json_to_sheet(
          platformSnapshot.tenants.map((t) => ({
            Slug: t.slug,
            Name_EN: t.nameEn,
            Name_AR: t.nameAr,
            PostgreSQL_Schema: t.pgSchemaName,
            Subdomain: t.primarySubdomain,
            Custom_Domain: t.customDomain || '-',
            Tier: t.planTier,
            Status: t.status,
          }))
        );
        const usersSheet = XLSX.utils.json_to_sheet(
          platformSnapshot.users.map((u) => ({
            Name: u.fullName,
            Email: u.email,
            Tenant: u.tenantSlug,
            Role: u.role,
            Department: u.department,
            Phone: u.phone,
            WhatsApp: u.whatsapp,
            Status: u.status,
          }))
        );
        const invoicesSheet = XLSX.utils.json_to_sheet(
          commerceSnapshot.invoices.map((inv) => ({
            Invoice_No: inv.invoiceNumber,
            Company: inv.companyName,
            Model: inv.engagementModel,
            Subtotal_USD: inv.subtotalUsd,
            Tax_USD: inv.taxAmountUsd,
            Total_USD: inv.totalUsd,
            Paid_USD: inv.paidUsd,
            Status: inv.status,
            Issued: inv.issuedDate,
          }))
        );
        const channelsSheet = XLSX.utils.json_to_sheet(
          platformSnapshot.channels.map((ch) => ({
            Tenant: ch.tenantSlug,
            Channel: ch.channelType,
            Provider: ch.provider,
            Sender: ch.senderIdentity,
            Enabled: ch.isEnabled ? 'Yes' : 'No',
            Used_Today: ch.usedToday,
            Daily_Quota: ch.dailyQuota,
          }))
        );

        XLSX.utils.book_append_sheet(wb, tenantsSheet, 'Tenants_PG');
        XLSX.utils.book_append_sheet(wb, usersSheet, 'Users_RBAC');
        XLSX.utils.book_append_sheet(wb, invoicesSheet, 'Invoices_Finance');
        XLSX.utils.book_append_sheet(wb, channelsSheet, 'Comm_Channels');

        const fileName = `EEMP_${scopeSlug}_Executive_Pack_${new Date().toISOString().slice(0, 10)}.xlsx`;
        const arrayOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        XLSX.writeFile(wb, fileName);

        await logDocumentOp({
          title: fileName,
          docType: 'excel',
          direction: 'export',
          category: 'ledger',
          rowCount:
            platformSnapshot.tenants.length +
            platformSnapshot.users.length +
            commerceSnapshot.invoices.length,
          fileSizeBytes: arrayOut.byteLength,
          summary: { sheets: ['Tenants_PG', 'Users_RBAC', 'Invoices_Finance', 'Comm_Channels'] },
        });

        onFeedback(null);
        onNotify(
          'success',
          isAr ? `تم تصدير مصنف Excel بنجاح: ${fileName}` : `Excel workbook exported: ${fileName}`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Excel export failed.');
      }
    });
  };

  // Export Branded Executive PDF Report (.pdf)
  const handleExportPdfReport = async () => {
    await runGuarded('export_pdf_report', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'Generating Branded EEMP PDF Report',
        titleAr: 'جاري إنشاء تقرير PDF رسمي بعلامة EEMP',
        detailEn: 'Formatting executive KPIs, tenants, users, and invoice tables.',
        detailAr: 'تنسيق المؤشرات التنفيذية وجداول المنشآت والمستخدمين والفواتير.',
        progress: 75,
      });
      try {
        const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
        doc.setFillColor(11, 18, 32);
        doc.rect(0, 0, 595, 86, 'F');
        doc.setTextColor(94, 234, 212);
        doc.setFontSize(11);
        doc.text('END-TO-END MARKETING PLATFORM (EEMP)  |  https://marketing-ye.online', 40, 32);
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.text(`Enterprise Executive Report — Scope: ${scopeSlug}`, 40, 58);
        doc.setFontSize(9);
        doc.setTextColor(203, 213, 225);
        doc.text(`Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, 40, 74);

        autoTable(doc, {
          startY: 108,
          head: [['Tenant', 'PostgreSQL Schema', 'Subdomain', 'Custom Domain', 'Tier']],
          body: platformSnapshot.tenants.map((t) => [
            t.nameEn,
            t.pgSchemaName,
            t.primarySubdomain,
            t.customDomain || '-',
            t.planTier.toUpperCase(),
          ]),
          headStyles: { fillColor: [15, 118, 110] },
          styles: { fontSize: 8.5 },
        });

        const nextY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 220;
        autoTable(doc, {
          startY: nextY + 22,
          head: [['Invoice #', 'Client', 'Model', 'Total (USD)', 'Paid (USD)', 'Status']],
          body: commerceSnapshot.invoices.map((i) => [
            i.invoiceNumber,
            i.companyName,
            i.engagementModel,
            `$${i.totalUsd.toLocaleString()}`,
            `$${i.paidUsd.toLocaleString()}`,
            i.status.toUpperCase(),
          ]),
          headStyles: { fillColor: [15, 23, 42] },
          styles: { fontSize: 8.5 },
        });

        const fileName = `EEMP_${scopeSlug}_Executive_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
        const pdfBlob = doc.output('blob');
        doc.save(fileName);

        await logDocumentOp({
          title: fileName,
          docType: 'pdf',
          direction: 'export',
          category: 'brand_report',
          rowCount: platformSnapshot.tenants.length + commerceSnapshot.invoices.length,
          fileSizeBytes: pdfBlob.size,
          summary: { format: 'A4 Branded Executive PDF' },
        });

        onFeedback(null);
        onNotify(
          'success',
          isAr ? `تم تنزيل تقرير PDF الرسمي: ${fileName}` : `Branded PDF report exported: ${fileName}`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'PDF export failed.');
      }
    });
  };

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      {
        FullName: 'Layla Al-Mansoor',
        Email: 'layla@company.com',
        WhatsApp: '+967770001234',
        Company: 'Gulf Horizon Trading',
        BudgetUSD: 2500,
        Model: 'saas',
      },
      {
        FullName: 'Omar Al-Haddad',
        Email: 'omar@enterprise.sa',
        WhatsApp: '+966550004321',
        Company: 'Riyadh Digital Ventures',
        BudgetUSD: 4200,
        Model: 'one_time',
      },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Import_Template');
    XLSX.writeFile(wb, 'EEMP_Import_Template.xlsx');
  };

  const handleDeleteDoc = async (id: number) => {
    await runGuarded(`del_doc_${id}`, async () => {
      const res = await fetch(`/api/platform/documents/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onPlatformUpdated(data.snapshot);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
            {isAr
              ? 'دورة مستندات PDF و Excel (استيراد · تحقق · تصدير)'
              : 'PDF & Excel Document Cycle (Import · Validate · Branded Export)'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {isAr ? 'استوديو استيراد وتصدير PDF و Excel' : 'PDF & Excel Document Cycle Studio'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {scopePolicy.canSwitchTenants ? (
            <select
              value={scopeSlug}
              onChange={(e) => setScopeSlug(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="_platform">EEMP Platform Core</option>
              {scopedTenants.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {isAr ? t.nameAr : t.nameEn}
                </option>
              ))}
            </select>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              title={isAr ? 'نطاق المنشأة المعزول' : 'Isolated tenant scope'}
            >
              <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>{activeTenantLabel}</span>
            </span>
          )}

          <button
            type="button"
            disabled={isBusy('export_excel_pack')}
            onClick={handleExportExcelWorkbook}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isBusy('export_excel_pack') ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>{isAr ? 'تصدير مصنف Excel (.xlsx)' : 'Export Excel (.xlsx)'}</span>
          </button>

          <button
            type="button"
            disabled={isBusy('export_pdf_report')}
            onClick={handleExportPdfReport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isBusy('export_pdf_report') ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            <span>{isAr ? 'تصدير تقرير PDF رسمي' : 'Export Branded PDF'}</span>
          </button>
        </div>
      </div>

      {/* Import Dropzone + Export Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'استيراد ملف Excel / CSV / PDF' : 'Import Excel, CSV, or PDF File'}
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PlatformDocumentRecord['category'])}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="leads">{isAr ? 'عملاء محتملين (Leads)' : 'Leads & Contacts'}</option>
                <option value="invoices">{isAr ? 'فواتير (Invoices)' : 'Invoices'}</option>
                <option value="users">{isAr ? 'مستخدمين (Users)' : 'Team Users'}</option>
                <option value="campaigns">{isAr ? 'حملات تسويقية' : 'Campaigns'}</option>
                <option value="ledger">{isAr ? 'قيود محاسبية' : 'Accounting Ledger'}</option>
                <option value="general">{isAr ? 'وثائق عامة' : 'General Docs'}</option>
              </select>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 border border-teal-300 dark:border-teal-800 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'قالب Excel' : 'Sample .xlsx'}</span>
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelected(file);
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileSelected(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 dark:hover:border-teal-400 bg-slate-50/70 dark:bg-slate-800/40 p-8 text-center space-y-2 transition-colors"
          >
            <Upload className="w-7 h-7 mx-auto text-teal-700 dark:text-teal-300" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr
                ? 'اسحب وأفلت ملف Excel (.xlsx) أو CSV أو PDF هنا، أو انقر للاختيار'
                : 'Drag & drop an Excel (.xlsx), CSV, or PDF file here, or click to browse'}
            </p>
            <p className="text-xs text-slate-500">
              {isAr
                ? 'معاينة فورية للأعمدة والصفوف قبل الاعتماد في قاعدة بيانات المنشأة.'
                : 'Instant schema preview and validation before committing to your isolated workspace PostgreSQL record.'}
            </p>
          </div>

          {preview && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {preview.fileName} ({preview.rows.length} {isAr ? 'صف' : 'rows'})
                  </p>
                  <p className="text-[11px] text-slate-500">{preview.note}</p>
                </div>
                <button
                  type="button"
                  disabled={isBusy('commit_doc_import')}
                  onClick={handleCommitImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'اعتماد الاستيراد في PostgreSQL' : 'Commit Import to PostgreSQL'}</span>
                </button>
              </div>

              {preview.columns.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-[11px] text-start">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        {preview.columns.slice(0, 6).map((col) => (
                          <th key={col} className="py-2 px-3 font-semibold whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {preview.rows.slice(0, 5).map((r, i) => (
                        <tr key={i}>
                          {preview.columns.slice(0, 6).map((col) => (
                            <td key={col} className="py-1.5 px-3 truncate max-w-[160px]">
                              {r[col]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Document Cycle History */}
        <div className="lg:col-span-5 eemp-light-card eemp-glass-surface rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل دورة المستندات (PostgreSQL)' : 'Document Cycle History'}
            </h2>
            <span className="text-[11px] font-mono-tabular text-slate-400">
              {platformSnapshot.documents.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1 overflow-y-auto max-h-[420px]">
            {platformSnapshot.documents.length === 0 ? (
              <p className="p-8 text-xs text-slate-500 text-center">
                {isAr
                  ? 'لم يتم تسجيل أي عمليات استيراد أو تصدير بعد. جرّب تصدير Excel أو PDF أعلاه.'
                  : 'No document imports or exports yet. Export an Excel pack or upload a file to start the cycle.'}
              </p>
            ) : (
              platformSnapshot.documents.map((d) => (
                <div key={d.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {d.title}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono-tabular">
                      {d.direction.toUpperCase()} · {d.docType.toUpperCase()} · {d.rowCount} rows ·{' '}
                      {Math.max(1, Math.round(d.fileSizeBytes / 1024))} KB
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {d.tenantSlug} · {new Date(d.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDoc(d.id)}
                    aria-label="Delete document entry"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
