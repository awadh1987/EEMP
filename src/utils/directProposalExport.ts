import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DirectCustomerRecord,
  DirectPriceRequestRecord,
  UniversalIdRecord,
} from '../types/directAgencyIdEngine';

function fmtCurr(amount: number, currency: string): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function exportDirectProposalPdf(
  req: DirectPriceRequestRecord,
  customer?: DirectCustomerRecord
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();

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

  const summaryLines = doc.splitTextToSize(req.proposalSummaryEn || req.requirementsBrief, w - 72);
  doc.text(summaryLines, 36, 156);

  const startY = 166 + summaryLines.length * 13;
  autoTable(doc, {
    startY,
    head: [['#', 'Item / Deliverable', 'Qty', 'Unit Price', 'Line Total']],
    body: req.proposalLineItems.map((it, idx) => [
      String(idx + 1),
      it.titleEn,
      String(it.quantity),
      fmtCurr(it.unitPrice, req.currency),
      fmtCurr(it.total, req.currency),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 100;

  autoTable(doc, {
    startY: afterTableY + 14,
    body: [
      ['Subtotal', fmtCurr(req.proposalSubtotal, req.currency)],
      ['Discount', `- ${fmtCurr(req.proposalDiscount, req.currency)}`],
      ['Tax / VAT', fmtCurr(req.proposalTax, req.currency)],
      ['Grand Total', fmtCurr(req.proposalTotal, req.currency)],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 5 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 160 },
      1: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: w - 310 },
  });

  doc.save(`EEMP_Direct_Proposal_${req.proposalId || req.requestId}.pdf`);
}

export function exportDirectProposalExcel(
  req: DirectPriceRequestRecord,
  customer?: DirectCustomerRecord
): void {
  const wb = XLSX.utils.book_new();
  const metaRows = [
    { Field: 'Proposal ID', Value: req.proposalId || 'DRAFT' },
    { Field: 'Request ID', Value: req.requestId },
    { Field: 'Customer ID', Value: req.customerId },
    { Field: 'Operation ID', Value: req.operationId },
    { Field: 'Company', Value: customer?.companyName || '' },
    { Field: 'Contact', Value: customer?.contactName || '' },
    { Field: 'Project Title', Value: req.proposalTitleEn || req.projectTitle },
    { Field: 'Currency', Value: req.currency },
    { Field: 'Subtotal', Value: req.proposalSubtotal },
    { Field: 'Discount', Value: req.proposalDiscount },
    { Field: 'Tax', Value: req.proposalTax },
    { Field: 'Grand Total', Value: req.proposalTotal },
    { Field: 'Valid Until', Value: req.proposalValidUntil },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metaRows), 'Proposal_Summary');

  const itemRows = req.proposalLineItems.map((it, idx) => ({
    No: idx + 1,
    Item_EN: it.titleEn,
    Item_AR: it.titleAr,
    Quantity: it.quantity,
    Unit_Price: it.unitPrice,
    Total: it.total,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(itemRows.length ? itemRows : [{ Info: 'No line items' }]),
    'Quotation_Items'
  );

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
    XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Empty registry' }]),
    'EEMP_Universal_ID_Registry'
  );
  XLSX.writeFile(wb, `EEMP_Universal_ID_Registry_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
