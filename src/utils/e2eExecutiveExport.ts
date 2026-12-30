import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { E2eMarketingSnapshot } from '../types/e2eMarketing';

function formatMoney(n: number): string {
  return `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function safeSheetRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    }
    return out;
  });
}

export function exportE2eExecutiveExcel(snapshot: E2eMarketingSnapshot, brandName: string): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Executive Summary & Lifecycle Readiness
  const summaryRows = [
    { Metric: 'Workspace / Brand', Value: brandName },
    { Metric: 'Tenant Scope', Value: snapshot.tenantSlug },
    { Metric: 'Lifecycle Readiness Score', Value: `${snapshot.summary.overallLifecycleScore}%` },
    { Metric: 'Total Marketing Spend (USD)', Value: snapshot.summary.totalSpendUsd },
    { Metric: 'Total Attributed Revenue (USD)', Value: snapshot.summary.totalRevenueUsd },
    { Metric: 'Blended ROAS', Value: `${snapshot.summary.blendedRoas}x` },
    { Metric: 'Total Leads', Value: snapshot.summary.totalLeads },
    { Metric: 'Total Deals Won', Value: snapshot.summary.totalDealsWon },
    { Metric: 'Blended CAC (USD)', Value: snapshot.summary.blendedCacUsd },
    { Metric: 'Blended CPL (USD)', Value: snapshot.summary.blendedCplUsd },
    { Metric: 'Active Automation Journeys', Value: snapshot.summary.activeWorkflows },
    { Metric: 'Ready / Published Content Posts', Value: snapshot.summary.scheduledOrPublishedPosts },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeSheetRows(summaryRows)), 'Executive_Summary');

  // Sheet 2: Content Calendar
  const calRows = snapshot.calendar.map((c) => ({
    Code: c.postCode,
    Channel: c.channel,
    Campaign: c.campaignName,
    Title_EN: c.titleEn,
    Title_AR: c.titleAr,
    Status: c.status,
    Scheduled_At: c.scheduledAt.slice(0, 16).replace('T', ' '),
    UTM_Link: c.utmLink,
    Approved_By: c.approvalBy,
    Engagement_Score: c.engagementScore,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(safeSheetRows(calRows.length ? calRows : [{ Info: 'No scheduled posts yet' }])),
    'Content_Calendar'
  );

  // Sheet 3: Automation Workflows
  const wfRows = snapshot.workflows.map((w) => ({
    Code: w.workflowCode,
    Workflow_EN: w.nameEn,
    Workflow_AR: w.nameAr,
    Trigger: w.triggerEvent,
    Audience: w.audienceSegment,
    Channels: w.channelMix,
    Status: w.status,
    Runs: w.runsCount,
    Conversions: w.conversionsCount,
    Attributed_Revenue_USD: w.revenueAttributedUsd,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(safeSheetRows(wfRows.length ? wfRows : [{ Info: 'No workflows yet' }])),
    'Automation_Journeys'
  );

  // Sheet 4: Multi-Touch Attribution
  const attrRows = snapshot.attribution.map((a) => ({
    Period: a.periodMonth,
    Channel: a.channel,
    Spend_USD: a.spendUsd,
    Impressions: a.impressions,
    Clicks: a.clicks,
    CTR_Pct: a.ctrPct,
    Leads: a.leads,
    Deals_Won: a.dealsWon,
    Revenue_USD: a.revenueUsd,
    ROAS: a.roas,
    CAC_USD: a.cacUsd,
    CPL_USD: a.cplUsd,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(safeSheetRows(attrRows.length ? attrRows : [{ Info: 'No attribution rows yet' }])),
    'Channel_Attribution'
  );

  // Sheet 5: A/B Experiments & Market Intel
  const expRows = snapshot.experiments.map((e) => ({
    Code: e.expCode,
    Experiment: e.nameEn,
    Channel: e.channel,
    Variant_A: `${e.variantALabel} (${e.variantAConversionPct}%)`,
    Variant_B: `${e.variantBLabel} (${e.variantBConversionPct}%)`,
    Spend_USD: e.spendUsd,
    Revenue_USD: e.revenueUsd,
    Status: e.status,
    Notes: e.winnerNotes,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(safeSheetRows(expRows.length ? expRows : [{ Info: 'No experiments yet' }])),
    'AB_Experiments'
  );

  const safeSlug = snapshot.tenantSlug.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `EEMP_EndToEnd_Marketing_${safeSlug}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportE2eExecutivePdf(snapshot: E2eMarketingSnapshot, brandName: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded Header Bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`${brandName} — End-to-End Marketing Executive Pack`, 36, 38);
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Scope: ${snapshot.tenantSlug}  |  Generated: ${new Date().toISOString().slice(0, 10)}  |  Lifecycle Score: ${snapshot.summary.overallLifecycleScore}%`,
    36,
    60
  );

  // KPI Strip
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text('1. Commercial Revenue & Attribution Scorecard', 36, 114);

  autoTable(doc, {
    startY: 124,
    head: [['Spend', 'Attributed Revenue', 'Blended ROAS', 'Leads', 'Deals Won', 'Blended CAC']],
    body: [
      [
        formatMoney(snapshot.summary.totalSpendUsd),
        formatMoney(snapshot.summary.totalRevenueUsd),
        `${snapshot.summary.blendedRoas.toFixed(2)}x`,
        String(snapshot.summary.totalLeads),
        String(snapshot.summary.totalDealsWon),
        formatMoney(snapshot.summary.blendedCacUsd),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  // Channel Attribution Breakdown
  const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180;
  doc.setFontSize(12);
  doc.text('2. Multi-Touch Channel Attribution', 36, afterKpiY + 24);

  autoTable(doc, {
    startY: afterKpiY + 34,
    head: [['Channel', 'Spend', 'Leads', 'Deals', 'Revenue', 'ROAS', 'CAC']],
    body: snapshot.attribution.map((a) => [
      a.channel,
      formatMoney(a.spendUsd),
      String(a.leads),
      String(a.dealsWon),
      formatMoney(a.revenueUsd),
      `${a.roas.toFixed(2)}x`,
      formatMoney(a.cacUsd),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 5 },
  });

  // Content Calendar & Automation Summary
  const afterAttrY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 360;
  doc.setFontSize(12);
  doc.text('3. Active Content Calendar & Automation Journeys', 36, afterAttrY + 24);

  autoTable(doc, {
    startY: afterAttrY + 34,
    head: [['Code', 'Channel', 'Title', 'Status', 'Scheduled']],
    body: snapshot.calendar.slice(0, 8).map((c) => [
      c.postCode,
      c.channel,
      c.titleEn.slice(0, 46),
      c.status,
      c.scheduledAt.slice(0, 10),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 5 },
  });

  const safeSlug = snapshot.tenantSlug.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`EEMP_EndToEnd_BoardPack_${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
