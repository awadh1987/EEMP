import type { LiveSiteAudit, MarketingPlanContent, ViewLanguageMode } from '../types/marketing';

export function buildPlanMarkdown(params: {
  titleEn: string;
  titleAr: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarkets: string[];
  liveAudit: LiveSiteAudit;
  planContent: MarketingPlanContent;
  viewMode: ViewLanguageMode;
}): string {
  const {
    titleEn,
    titleAr,
    productionNameEn,
    productionNameAr,
    productionUrl,
    monthlyBudgetUsd,
    timeframeDays,
    targetMarkets,
    liveAudit,
    planContent,
    viewMode,
  } = params;

  const bi = (text: { en: string; ar: string }) => {
    if (viewMode === 'en') return text.en;
    if (viewMode === 'ar') return text.ar;
    return `${text.en}\n\n${text.ar}`;
  };

  const lines: string[] = [];
  lines.push(`# ${viewMode === 'ar' ? titleAr : viewMode === 'en' ? titleEn : `${titleEn} | ${titleAr}`}`);
  lines.push('');
  lines.push(`- **Platform / المنصة:** ${productionNameEn} / ${productionNameAr}`);
  lines.push(`- **URL:** ${productionUrl}`);
  lines.push(`- **Monthly Budget / الميزانية الشهرية:** $${monthlyBudgetUsd.toLocaleString()} USD`);
  lines.push(`- **Horizon / الإطار الزمني:** ${timeframeDays} days`);
  lines.push(`- **Target Markets / الأسواق المستهدفة:** ${targetMarkets.join(', ')}`);
  lines.push(`- **Live Audit Status:** ${liveAudit.reachable ? `HTTP ${liveAudit.httpStatus ?? 200} (${liveAudit.responseTimeMs ?? 0}ms)` : 'Unreachable / Requires verification'}`);
  lines.push('');

  lines.push('## 1. Executive Summary / الملخص التنفيذي');
  lines.push(bi(planContent.executiveSummary));
  lines.push('');

  lines.push('## 2. Positioning & Value Proposition / التموضع والقيمة المضافة');
  lines.push(bi(planContent.positioningStatement));
  lines.push('');
  planContent.uniqueValueProps.forEach((uvp, idx) => {
    lines.push(`${idx + 1}. ${bi(uvp)}`);
  });
  lines.push('');

  lines.push('## 3. Live Site & SEO Audit Findings / نتائج فحص الموقع والظهور الرقمي');
  planContent.siteAuditFindings.forEach((f) => {
    lines.push(`### [${f.priority.toUpperCase()}] ${f.area.en} / ${f.area.ar}`);
    lines.push(`- **Observation / الملاحظة:** ${bi(f.observation)}`);
    lines.push(`- **Action / الإجراء:** ${bi(f.action)}`);
    lines.push('');
  });

  lines.push('## 4. Target Buyer Personas / الشرائح المستهدفة');
  planContent.icpPersonas.forEach((p) => {
    lines.push(`### ${p.role.en} — ${p.role.ar}`);
    lines.push(`- **Pain Points / التحديات:** ${bi(p.painPoints)}`);
    lines.push(`- **Buying Trigger / دافع الشراء:** ${bi(p.buyingTrigger)}`);
    lines.push(`- **Best Channel / القناة الأنسب:** ${bi(p.bestChannel)}`);
    lines.push('');
  });

  lines.push('## 5. Channel Strategy / استراتيجية القنوات');
  planContent.channelStrategy.forEach((c) => {
    lines.push(`### ${c.channel} (${c.budgetSharePercent}%)`);
    lines.push(`- **Objective / الهدف:** ${bi(c.objective)}`);
    lines.push(`- **Tactics / التكتيكات:** ${bi(c.tactics)}`);
    lines.push(`- **Cadence / وتيرة التنفيذ:** ${bi(c.cadence)}`);
    lines.push('');
  });

  lines.push('## 6. 30-Day Execution Calendar / خطة المحتوى والتنفيذ لـ 30 يوماً');
  planContent.contentCalendar.forEach((w) => {
    lines.push(`### Week ${w.weekNumber} (${w.channelFocus}): ${w.theme.en} / ${w.theme.ar}`);
    lines.push(`- **Deliverables / المخرجات:** ${bi(w.deliverables)}`);
    lines.push(`- **Primary CTA / الدعوة للإجراء:** ${bi(w.primaryCta)}`);
    lines.push('');
  });

  lines.push('## 7. WhatsApp Business Scripts / رسائل واتساب للأعمال');
  planContent.whatsappScripts.forEach((s) => {
    lines.push(`### ${s.scenario.en} / ${s.scenario.ar}`);
    if (viewMode !== 'ar') lines.push(`**EN:**\n> ${s.messageEn}`);
    if (viewMode !== 'en') lines.push(`**AR:**\n> ${s.messageAr}`);
    lines.push('');
  });

  lines.push('## 8. Paid Ad Creatives / النصوص الإعلانية');
  planContent.adCopies.forEach((ad) => {
    lines.push(`### ${ad.platform}`);
    if (viewMode !== 'ar') {
      lines.push(`- **Headline (EN):** ${ad.headlineEn}`);
      lines.push(`- **Body (EN):** ${ad.bodyEn}`);
      lines.push(`- **CTA (EN):** ${ad.ctaEn}`);
    }
    if (viewMode !== 'en') {
      lines.push(`- **العنوان (AR):** ${ad.headlineAr}`);
      lines.push(`- **النص (AR):** ${ad.bodyAr}`);
      lines.push(`- **زر الإجراء (AR):** ${ad.ctaAr}`);
    }
    lines.push('');
  });

  lines.push('## 9. Short-Form Video Hooks / سيناريوهات الفيديو القصير');
  planContent.videoHooks.forEach((v) => {
    lines.push(`### ${v.format}`);
    if (viewMode !== 'ar') {
      lines.push(`- **Hook (EN):** ${v.hookEn}`);
      lines.push(`- **Storyboard (EN):** ${v.storyboardEn}`);
    }
    if (viewMode !== 'en') {
      lines.push(`- **الخطاف (AR):** ${v.hookAr}`);
      lines.push(`- **السيناريو (AR):** ${v.storyboardAr}`);
    }
    lines.push('');
  });

  lines.push('## 10. Budget Allocation / توزيع الميزانية');
  lines.push('| Category / البند | Share | Monthly USD | Rationale |');
  lines.push('| --- | ---: | ---: | --- |');
  planContent.budgetAllocation.forEach((b) => {
    lines.push(`| ${b.category.en} / ${b.category.ar} | ${b.percent}% | $${b.amountUsd.toLocaleString()} | ${b.rationale.en} |`);
  });
  lines.push('');

  lines.push('## 11. KPI Targets / مؤشرات الأداء المستهدفة');
  lines.push('| KPI / المؤشر | 30-Day Target | 90-Day Target | Measurement |');
  lines.push('| --- | --- | --- | --- |');
  planContent.kpiTargets.forEach((k) => {
    lines.push(`| ${k.metric.en} / ${k.metric.ar} | ${k.target30d} | ${k.target90d} | ${k.measurement.en} |`);
  });

  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
