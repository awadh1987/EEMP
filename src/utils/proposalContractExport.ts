import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ContractRecord, ProposalRecord } from '../types/dealsMaps';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return [15, 118, 110];
}

async function logDocumentExport(payload: {
  tenantSlug: string;
  title: string;
  docType: 'pdf' | 'excel';
  category: string;
  rowCount: number;
  fileSizeBytes: number;
  summary: Record<string, unknown>;
}) {
  try {
    await fetch('/api/platform/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantSlug: payload.tenantSlug,
        title: payload.title,
        docType: payload.docType,
        direction: 'export',
        category: payload.category,
        rowCount: payload.rowCount,
        fileSizeBytes: payload.fileSizeBytes,
        summary: payload.summary,
      }),
    });
  } catch {
    // Non-blocking audit log
  }
}

export async function exportProposalToBrandedPdf(
  proposal: ProposalRecord,
  brandName: string,
  primaryHex = '#0f766e',
  websiteUrl = 'https://marketing-ye.online'
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const [r, g, b] = hexToRgb(primaryHex);

  // Header Banner
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, 595, 96, 'F');
  doc.setFillColor(r, g, b);
  doc.rect(0, 92, 595, 4, 'F');

  doc.setTextColor(94, 234, 212);
  doc.setFontSize(10);
  doc.text(`${brandName.toUpperCase()}  |  ${websiteUrl}`, 40, 30);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  const typeLabel =
    proposal.recordType === 'quotation'
      ? 'COMMERCIAL QUOTATION'
      : proposal.recordType === 'offer_response'
      ? 'RESPONSE TO OFFER (RFP)'
      : 'MARKETING PROPOSAL & QUOTATION';
  doc.text(typeLabel, 40, 55);

  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Ref: ${proposal.proposalCode}   |   Status: ${proposal.status.toUpperCase()}   |   Valid Until: ${proposal.validUntil}`,
    40,
    76
  );

  // Client & Deal Metadata
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(proposal.title, 40, 122, { maxWidth: 515 });

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Prepared For: ${proposal.clientName} — ${proposal.clientCompany}`, 40, 146);
  doc.text(
    `Contact: ${proposal.clientEmail || '-'}  |  WhatsApp: ${proposal.clientWhatsapp || '-'}  |  Scope: ${
      proposal.tenantSlug === '_platform' ? 'EEMP Platform' : proposal.tenantSlug
    }`,
    40,
    161
  );

  let cursorY = 182;

  if (proposal.executiveSummaryEn) {
    doc.setFontSize(10.5);
    doc.setTextColor(r, g, b);
    doc.text('Executive Summary', 40, cursorY);
    cursorY += 14;
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(proposal.executiveSummaryEn, 515);
    doc.text(wrapped, 40, cursorY);
    cursorY += wrapped.length * 13 + 10;
  }

  // Scope Deliverables Table
  if (proposal.scopeDeliverables.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      head: [['#', 'Deliverable Scope', 'Timeline']],
      body: proposal.scopeDeliverables.map((d, idx) => [
        String(idx + 1),
        d.titleEn || d.titleAr,
        d.timeline || 'TBD',
      ]),
      headStyles: { fillColor: [r, g, b] },
      styles: { fontSize: 8.5, cellPadding: 5 },
      columnStyles: { 0: { cellWidth: 28 }, 2: { cellWidth: 90 } },
    });
    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ||
        cursorY + 60) + 18;
  }

  // Commercial Quotation Line Items Table
  autoTable(doc, {
    startY: cursorY,
    head: [['Category', 'Description', 'Qty', 'Unit Price', 'Disc %', `Line Total (${proposal.currency})`]],
    body: proposal.lineItems.map((li) => {
      const lineTotal = li.qty * li.unitPrice * (1 - (li.discountPercent || 0) / 100);
      return [
        li.category,
        li.description,
        `${li.qty} ${li.unit}`,
        `${proposal.currency} ${li.unitPrice.toLocaleString()}`,
        `${li.discountPercent || 0}%`,
        `${proposal.currency} ${lineTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      ];
    }),
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8.5, cellPadding: 5 },
  });

  cursorY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ||
      cursorY + 80) + 18;

  // Totals Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(335, cursorY, 220, 84, 6, 6, 'FD');

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Subtotal:`, 350, cursorY + 20);
  doc.text(`${proposal.currency} ${proposal.subtotalAmount.toLocaleString()}`, 540, cursorY + 20, {
    align: 'right',
  });
  doc.text(`Global Discount (${proposal.discountPercent}%):`, 350, cursorY + 37);
  doc.text(`-${proposal.discountPercent}%`, 540, cursorY + 37, { align: 'right' });
  doc.text(`Tax / VAT (${proposal.taxPercent}%):`, 350, cursorY + 54);
  doc.text(`+${proposal.taxPercent}%`, 540, cursorY + 54, { align: 'right' });

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Grand Total:`, 350, cursorY + 74);
  doc.text(
    `${proposal.currency} ${proposal.totalAmount.toLocaleString()}`,
    540,
    cursorY + 74,
    { align: 'right' }
  );

  // Payment Terms
  doc.setFontSize(9.5);
  doc.setTextColor(r, g, b);
  doc.text('Payment Terms & Commercial Notes', 40, cursorY + 18);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const termsWrapped = doc.splitTextToSize(proposal.paymentTerms || '-', 275);
  doc.text(termsWrapped, 40, cursorY + 34);

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Issued electronically by ${brandName} (${websiteUrl}) · Ref ${proposal.proposalCode}`,
    40,
    812
  );

  const fileName = `${proposal.proposalCode}_Branded_Proposal.pdf`;
  const blob = doc.output('blob');
  doc.save(fileName);

  await logDocumentExport({
    tenantSlug: proposal.tenantSlug,
    title: fileName,
    docType: 'pdf',
    category: 'proposal_quotation',
    rowCount: proposal.lineItems.length + proposal.scopeDeliverables.length,
    fileSizeBytes: blob.size,
    summary: {
      proposalCode: proposal.proposalCode,
      totalAmount: proposal.totalAmount,
      currency: proposal.currency,
    },
  });

  return fileName;
}

export async function exportProposalToBrandedExcel(
  proposal: ProposalRecord,
  brandName: string
): Promise<string> {
function safeSheetRows<T extends Record<string, unknown>>(rows: T[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    }
    return out;
  });
}

  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Field: 'Brand / Issuer', Value: brandName },
    { Field: 'Reference Code', Value: proposal.proposalCode },
    { Field: 'Document Type', Value: proposal.recordType },
    { Field: 'Title', Value: proposal.title },
    { Field: 'Client Name', Value: proposal.clientName },
    { Field: 'Client Company', Value: proposal.clientCompany },
    { Field: 'Client Email', Value: proposal.clientEmail },
    { Field: 'Client WhatsApp', Value: proposal.clientWhatsapp },
    { Field: 'Currency', Value: proposal.currency },
    { Field: 'Subtotal', Value: proposal.subtotalAmount },
    { Field: 'Discount (%)', Value: proposal.discountPercent },
    { Field: 'Tax / VAT (%)', Value: proposal.taxPercent },
    { Field: 'Grand Total', Value: proposal.totalAmount },
    { Field: 'Valid Until', Value: proposal.validUntil },
    { Field: 'Payment Terms', Value: proposal.paymentTerms },
    { Field: 'Status', Value: proposal.status },
  ];

  const itemRows = proposal.lineItems.map((li, idx) => ({
    '#': idx + 1,
    Category: li.category,
    Description: li.description,
    Unit: li.unit,
    Qty: li.qty,
    Unit_Price: li.unitPrice,
    Discount_Percent: li.discountPercent,
    Line_Total:
      Math.round(li.qty * li.unitPrice * (1 - (li.discountPercent || 0) / 100) * 100) / 100,
  }));

  const deliverableRows = proposal.scopeDeliverables.map((d, idx) => ({
    '#': idx + 1,
    Deliverable_EN: d.titleEn,
    Deliverable_AR: d.titleAr,
    Timeline: d.timeline,
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(summaryRows)), 'Proposal_Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(itemRows)), 'Quotation_Items');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(deliverableRows)), 'Scope_Deliverables');

  const fileName = `${proposal.proposalCode}_Commercial_Quotation.xlsx`;
  const arrayOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  XLSX.writeFile(wb, fileName);

  await logDocumentExport({
    tenantSlug: proposal.tenantSlug,
    title: fileName,
    docType: 'excel',
    category: 'proposal_quotation',
    rowCount: itemRows.length + deliverableRows.length,
    fileSizeBytes: arrayOut.byteLength,
    summary: {
      proposalCode: proposal.proposalCode,
      sheets: ['Proposal_Summary', 'Quotation_Items', 'Scope_Deliverables'],
    },
  });

  return fileName;
}

export async function exportSignedContractToPdf(
  contract: ContractRecord,
  proposal: ProposalRecord,
  brandName: string,
  primaryHex = '#0f766e'
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const [r, g, b] = hexToRgb(primaryHex);

  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, 595, 88, 'F');
  doc.setFillColor(r, g, b);
  doc.rect(0, 84, 595, 4, 'F');

  doc.setTextColor(94, 234, 212);
  doc.setFontSize(9.5);
  doc.text(`${brandName.toUpperCase()}  |  OFFICIAL EXECUTED CONTRACT`, 40, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(contract.titleEn, 40, 52, { maxWidth: 515 });

  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Contract: ${contract.contractCode}  |  Linked RFP: ${proposal.proposalCode}  |  Value: ${contract.currency} ${contract.totalValue.toLocaleString()}`,
    40,
    72
  );

  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Provider: ${brandName} (${contract.tenantSlug})`, 40, 110);
  doc.text(`Client: ${proposal.clientName} — ${proposal.clientCompany}`, 40, 125);
  doc.text(`Jurisdiction: ${contract.jurisdiction}  |  Status: ${contract.status.toUpperCase()}`, 40, 140);

  autoTable(doc, {
    startY: 158,
    head: [['Clause', 'Heading', 'Agreement Terms']],
    body: contract.clauses.map((c) => [
      c.number,
      c.headingEn,
      c.bodyEn,
    ]),
    headStyles: { fillColor: [r, g, b] },
    styles: { fontSize: 8.5, cellPadding: 6 },
    columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 140 } },
  });

  let y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 420) + 22;

  if (y > 620) {
    doc.addPage();
    y = 50;
  }

  if (contract.specialTerms) {
    doc.setFontSize(9.5);
    doc.setTextColor(r, g, b);
    doc.text('Special Commercial Terms:', 40, y);
    y += 14;
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(contract.specialTerms, 515);
    doc.text(wrapped, 40, y);
    y += wrapped.length * 12 + 16;
  }

  // Dual Signature Boxes
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(40, y, 245, 118, 6, 6, 'S');
  doc.roundedRect(310, y, 245, 118, 6, 6, 'S');

  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('AUTHORIZED AGENCY / TENANT SIGNATURE', 52, y + 18);
  doc.text('AUTHORIZED CLIENT SIGNATURE', 322, y + 18);

  if (contract.agencySignatureDataUrl.startsWith('data:image/png;base64,')) {
    try {
      doc.addImage(contract.agencySignatureDataUrl, 'PNG', 52, y + 24, 150, 52);
    } catch {
      // Ignore invalid image rendering
    }
  }
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Name: ${contract.agencySignerName || 'Pending Signature'}`, 52, y + 90);
  doc.text(
    `Title: ${contract.agencySignerTitle || '-'} | ${
      contract.agencySignedAt ? contract.agencySignedAt.slice(0, 16).replace('T', ' ') : 'Unsigned'
    }`,
    52,
    104 + y
  );

  if (contract.clientSignatureDataUrl.startsWith('data:image/png;base64,')) {
    try {
      doc.addImage(contract.clientSignatureDataUrl, 'PNG', 322, y + 24, 150, 52);
    } catch {
      // Ignore invalid image rendering
    }
  }
  doc.text(`Name: ${contract.clientSignerName || 'Pending Signature'}`, 322, y + 90);
  doc.text(
    `Title: ${contract.clientSignerTitle || '-'} | ${
      contract.clientSignedAt ? contract.clientSignedAt.slice(0, 16).replace('T', ' ') : 'Unsigned'
    }`,
    322,
    104 + y
  );

  if (contract.verificationHash) {
    doc.setFontSize(7.5);
    doc.setTextColor(15, 118, 110);
    doc.text(
      `SHA-256 Digital Integrity Seal: ${contract.verificationHash}`,
      40,
      y + 136
    );
  }

  const fileName = `${contract.contractCode}_Executed_Contract.pdf`;
  const blob = doc.output('blob');
  doc.save(fileName);

  await logDocumentExport({
    tenantSlug: contract.tenantSlug,
    title: fileName,
    docType: 'pdf',
    category: 'signed_contract',
    rowCount: contract.clauses.length,
    fileSizeBytes: blob.size,
    summary: {
      contractCode: contract.contractCode,
      status: contract.status,
      verificationHash: contract.verificationHash,
    },
  });

  return fileName;
}
