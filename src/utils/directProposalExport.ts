import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DirectCustomerRecord,
  DirectPriceRequestRecord,
  UniversalIdRecord,
} from '../types/directAgencyIdEngine';
import {
  DEFAULT_QUOTE_SERVICES,
  calculateQuoteBreakdown,
  type QuoteCurrency,
} from './quotePricing';

function fmtCurr(amount: number, currency: string): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function resolveExportBreakdown(req: DirectPriceRequestRecord) {
  if (req.quoteBreakdown && Array.isArray(req.quoteBreakdown.items) && req.quoteBreakdown.items.length > 0) {
    return req.quoteBreakdown;
  }
  const services =
    Array.isArray(req.selectedServices) && req.selectedServices.length > 0
      ? req.selectedServices
      : Array.isArray(req.serviceCategories)
      ? req.serviceCategories
      : [];
  if (services.length === 0) return null;
  const cur: QuoteCurrency =
    req.currency === 'SAR' || req.currency === 'AED' || req.currency === 'YER' ? req.currency : 'USD';
  return calculateQuoteBreakdown(services, DEFAULT_QUOTE_SERVICES, cur);
}

export function exportDirectProposalPdf(
  req: DirectPriceRequestRecord,
  customer?: DirectCustomerRecord
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const breakdown = resolveExportBreakdown(req);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, w, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('End-to-End Marketing Platform (EEMP) — Official Direct Proposal', 36, 36);
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Proposal ID: ${req.proposalId || 'DRAFT'}  |  Request ID: ${req.requestId}  |  Customer ID: ${req.customerId}`,
    36,
    58
  );
  doc.text(
    `Operation ID: ${req.operationId || 'N/A'}  |  Valid Until: ${req.proposalValidUntil || '30 Days'}`,
    36,
    74
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Prepared For: ${customer?.companyName || req.customerId} (${customer?.contactName || ''})`, 36, 118);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Project: ${req.proposalTitleEn || req.projectTitle}`, 36, 136);

  const summaryLines = doc.splitTextToSize(req.proposalSummaryEn || req.requirementsBrief || '', w - 72);
  doc.text(summaryLines, 36, 156);

  const startY = 166 + summaryLines.length * 13;
  const hasProposalItems = Array.isArray(req.proposalLineItems) && req.proposalLineItems.length > 0;

  if (hasProposalItems) {
    autoTable(doc, {
      startY,
      head: [['#', 'Item / Deliverable', 'Billing', 'Qty', 'Unit Price', 'Line Total']],
      body: req.proposalLineItems.map((it, idx) => [
        String(idx + 1),
        it.includedIn360 ? `${it.titleEn} (Included in 360°)` : it.titleEn,
        it.billingType === 'one_time' ? 'One-time' : it.billingType === 'monthly' ? 'Monthly' : 'Standard',
        String(it.quantity),
        fmtCurr(it.unitPrice, req.currency),
        it.includedIn360 ? fmtCurr(0, req.currency) : fmtCurr(it.total, req.currency),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 9 },
      styles: { fontSize: 9, cellPadding: 6 },
    });
  } else if (breakdown) {
    autoTable(doc, {
      startY,
      head: [['#', 'Selected Service', 'Billing', 'Status', 'Rate (USD)']],
      body: breakdown.items.map((it, idx) => [
        String(idx + 1),
        it.noteEn ? `${it.en} (${it.noteEn})` : it.en,
        it.billingType === 'one_time' ? 'One-time Setup' : 'Monthly Retainer',
        it.includedIn360 ? 'Included in 360°' : it.isBundle360 ? '360° Bundle' : 'Selected',
        it.includedIn360 ? 'USD 0.00' : fmtCurr(it.effectiveUsd, 'USD'),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 9 },
      styles: { fontSize: 9, cellPadding: 6 },
    });
  }

  const afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 100;

  const summaryRows: Array<[string, string]> = hasProposalItems
    ? [
        ['Subtotal', fmtCurr(req.proposalSubtotal, req.currency)],
        ['Discount', `- ${fmtCurr(req.proposalDiscount, req.currency)}`],
        ['Tax / VAT', fmtCurr(req.proposalTax, req.currency)],
        ['Grand Total', fmtCurr(req.proposalTotal, req.currency)],
      ]
    : breakdown
    ? [
        ['One-Time Setup', fmtCurr(breakdown.oneTimeSubtotalUsd, 'USD')],
        ['Monthly Retainer', `${fmtCurr(breakdown.monthlyTotalUsd, 'USD')} / mo`],
        ...(breakdown.bundle360Active && breakdown.bundleDiscountUsd > 0
          ? [[`360° Bundle Discount (${breakdown.bundleDiscountPercent}%)`, `- ${fmtCurr(breakdown.bundleDiscountUsd, 'USD')} / mo`] as [string, string]]
          : []),
        ['Combined First-Month Total', fmtCurr(breakdown.firstMonthTotalUsd, 'USD')],
      ]
    : [['Estimated Total', fmtCurr(req.proposalTotal || req.estimatedUsd || 0, req.currency)]];

  autoTable(doc, {
    startY: afterTableY + 14,
    body: summaryRows,
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 5 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 175 },
      1: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: w - 325 },
  });

  doc.save(`EEMP_Direct_Proposal_${req.proposalId || req.requestId}.pdf`);
}

function safeSheetRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) {
        out[k] = `'${v}`;
      } else {
        out[k] = v;
      }
    }
    return out;
  });
}

export function exportDirectProposalExcel(
  req: DirectPriceRequestRecord,
  customer?: DirectCustomerRecord
): void {
  const wb = XLSX.utils.book_new();
  const breakdown = resolveExportBreakdown(req);
  const metaRows = [
    { Field: 'Proposal ID', Value: req.proposalId || 'DRAFT' },
    { Field: 'Request ID', Value: req.requestId },
    { Field: 'Customer ID', Value: req.customerId },
    { Field: 'Operation ID', Value: req.operationId || '' },
    { Field: 'Company', Value: customer?.companyName || '' },
    { Field: 'Contact', Value: customer?.contactName || '' },
    { Field: 'Project Title', Value: req.proposalTitleEn || req.projectTitle },
    { Field: 'Currency', Value: req.currency },
    ...(breakdown
      ? [
          { Field: '360° Bundle Active', Value: breakdown.bundle360Active ? 'Yes' : 'No' },
          { Field: '360° Bundle Discount (USD/mo)', Value: breakdown.bundleDiscountUsd },
          { Field: 'One-Time Setup (USD)', Value: breakdown.oneTimeSubtotalUsd },
          { Field: 'Monthly Retainer (USD/mo)', Value: breakdown.monthlyTotalUsd },
          { Field: 'Combined First-Month Total (USD)', Value: breakdown.firstMonthTotalUsd },
        ]
      : []),
    { Field: 'Subtotal', Value: req.proposalSubtotal || breakdown?.subtotalBeforeDiscountUsd || 0 },
    { Field: 'Discount', Value: req.proposalDiscount || breakdown?.bundleDiscountUsd || 0 },
    { Field: 'Tax', Value: req.proposalTax || 0 },
    { Field: 'Grand Total', Value: req.proposalTotal || breakdown?.firstMonthTotalUsd || req.estimatedUsd || 0 },
    { Field: 'Valid Until', Value: req.proposalValidUntil || '' },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(metaRows)), 'Proposal_Summary');

  const hasProposalItems = Array.isArray(req.proposalLineItems) && req.proposalLineItems.length > 0;
  const itemRows = hasProposalItems
    ? req.proposalLineItems.map((it, idx) => ({
        No: idx + 1,
        Item_EN: it.titleEn,
        Item_AR: it.titleAr,
        Billing_Type: it.billingType || 'standard',
        Included_In_360: it.includedIn360 ? 'Yes' : 'No',
        Quantity: it.quantity,
        Unit_Price: it.unitPrice,
        Total: it.includedIn360 ? 0 : it.total,
      }))
    : breakdown
    ? breakdown.items.map((it, idx) => ({
        No: idx + 1,
        Item_EN: it.en,
        Item_AR: it.ar,
        Billing_Type: it.billingType === 'one_time' ? 'One-time Setup' : 'Monthly Retainer',
        Included_In_360: it.includedIn360 ? 'Yes ($0)' : 'No',
        Quantity: 1,
        Unit_Price_USD: it.unitUsd,
        Effective_USD: it.effectiveUsd,
        Notes: it.noteEn || '',
      }))
    : [{ Info: 'No line items' }];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(itemRows)), 'Quotation_Items');

  XLSX.writeFile(wb, `EEMP_Direct_Proposal_${req.proposalId || req.requestId}.xlsx`);
}

export function exportUniversalIdRegistryExcel(records: UniversalIdRecord[]): void {
  const wb = XLSX.utils.book_new();
  const rows = records.map((r) => ({
    Entity_ID: r.entityId,
    Type: r.entityType,
    Scope: r.tenantSlug,
    Parent_ID: r.parentEntityId,
    Title_EN: r.titleEn,
    Title_AR: r.titleAr,
    Owner: r.ownerName,
    Priority: r.priority,
    Status: r.lifecycleStatus,
    Stage: r.stageLabel,
    Notes: r.notes,
    Created_At: r.createdAt.slice(0, 19).replace('T', ' '),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(safeSheetRows(rows.length ? rows : [{ Info: 'Empty registry' }])),
    'EEMP_Universal_ID_Registry'
  );
  XLSX.writeFile(wb, `EEMP_Universal_ID_Registry_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
