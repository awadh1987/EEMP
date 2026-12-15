import type { ViewLanguageMode } from '../types/marketing';
import type {
  GeneratedFunnelKit,
  GeneratedUserManual,
  MarketingLead,
} from '../types/endToEnd';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url: string): string {
  return /^https?:\/\//i.test(url.trim()) ? escapeHtml(url.trim()) : '#';
}

export function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildUserManualMarkdown(
  manual: GeneratedUserManual,
  viewMode: ViewLanguageMode
): string {
  const lines: string[] = [];
  const bi = (en: string, ar: string) => {
    if (viewMode === 'en') return en;
    if (viewMode === 'ar') return ar;
    return `${en}\n\n${ar}`;
  };

  lines.push(`# ${bi(manual.documentTitle.en, manual.documentTitle.ar)}`);
  lines.push('');
  lines.push(`- **Platform:** ${manual.productionNameEn} (${manual.productionUrl})`);
  lines.push(`- **Edition:** ${manual.versionLabel}`);
  lines.push(`- **Generated:** ${new Date(manual.generatedAt).toLocaleDateString()}`);
  lines.push('');
  lines.push('## 01. Overview & Target Audience');
  lines.push(bi(manual.audienceSummary.en, manual.audienceSummary.ar));
  lines.push('');
  lines.push(bi(manual.overview.en, manual.overview.ar));
  lines.push('');
  lines.push('## 02. Prerequisites');
  manual.prerequisites.forEach((p, idx) => {
    lines.push(`${idx + 1}. ${bi(p.en, p.ar)}`);
  });
  lines.push('');
  lines.push('## 03. Quick-Start Onboarding Guide');
  manual.quickStartSteps.forEach((step) => {
    lines.push(`### Step ${step.stepNumber}: ${bi(step.title.en, step.title.ar)}`);
    lines.push(bi(step.action.en, step.action.ar));
    lines.push(`- **Expected Result:** ${bi(step.expectedResult.en, step.expectedResult.ar)}`);
    lines.push('');
  });
  lines.push('## 04. Core Operational Chapters');
  manual.chapters.forEach((ch) => {
    lines.push(`### Chapter ${ch.chapterNumber}: ${bi(ch.title.en, ch.title.ar)}`);
    lines.push(bi(ch.purpose.en, ch.purpose.ar));
    lines.push('');
    ch.procedures.forEach((proc, idx) => {
      lines.push(`${idx + 1}. ${bi(proc.en, proc.ar)}`);
    });
    lines.push('');
    lines.push(`> **Pro Tip:** ${bi(ch.proTip.en, ch.proTip.ar)}`);
    lines.push('');
  });
  lines.push('## 05. Troubleshooting & FAQ');
  manual.troubleshooting.forEach((item, idx) => {
    lines.push(`### ${idx + 1}. ${bi(item.issue.en, item.issue.ar)}`);
    lines.push(`- **Likely Cause:** ${bi(item.cause.en, item.cause.ar)}`);
    lines.push(`- **Resolution:** ${bi(item.resolution.en, item.resolution.ar)}`);
    lines.push('');
  });
  lines.push('## 06. Glossary of Key Terms');
  manual.glossary.forEach((g) => {
    lines.push(`- **${bi(g.term.en, g.term.ar)}:** ${bi(g.definition.en, g.definition.ar)}`);
  });
  lines.push('');
  lines.push('## 07. Client Welcome WhatsApp Message');
  if (viewMode !== 'ar') {
    lines.push('### English');
    lines.push(manual.whatsappOnboardingMsgEn);
    lines.push('');
  }
  if (viewMode !== 'en') {
    lines.push('### العربية');
    lines.push(manual.whatsappOnboardingMsgAr);
  }
  return lines.join('\n');
}

export function buildUserManualHtml(
  manual: GeneratedUserManual,
  viewMode: ViewLanguageMode
): string {
  const renderBi = (en: string, ar: string) => {
    if (viewMode === 'en') return `<p>${escapeHtml(en)}</p>`;
    if (viewMode === 'ar') return `<p dir="rtl" class="ar">${escapeHtml(ar)}</p>`;
    return `<div class="bi"><p>${escapeHtml(en)}</p><p dir="rtl" class="ar">${escapeHtml(ar)}</p></div>`;
  };

  const quickStartHtml = manual.quickStartSteps
    .map(
      (s) => `
      <div class="block">
        <h3>Step ${s.stepNumber}: ${escapeHtml(s.title.en)}${viewMode !== 'en' ? ` — <span class="ar" dir="rtl">${escapeHtml(s.title.ar)}</span>` : ''}</h3>
        ${renderBi(s.action.en, s.action.ar)}
        <div class="result"><strong>Expected Outcome:</strong> ${renderBi(s.expectedResult.en, s.expectedResult.ar)}</div>
      </div>`
    )
    .join('');

  const chaptersHtml = manual.chapters
    .map(
      (ch) => `
      <section class="chapter">
        <h2>Chapter ${ch.chapterNumber}: ${escapeHtml(ch.title.en)}${viewMode !== 'en' ? ` · <span class="ar" dir="rtl">${escapeHtml(ch.title.ar)}</span>` : ''}</h2>
        ${renderBi(ch.purpose.en, ch.purpose.ar)}
        <ol>
          ${ch.procedures.map((p) => `<li>${renderBi(p.en, p.ar)}</li>`).join('')}
        </ol>
        <div class="tip"><strong>Operational Tip:</strong> ${renderBi(ch.proTip.en, ch.proTip.ar)}</div>
      </section>`
    )
    .join('');

  const faqHtml = manual.troubleshooting
    .map(
      (item) => `
      <tr>
        <td>${renderBi(item.issue.en, item.issue.ar)}</td>
        <td>${renderBi(item.cause.en, item.cause.ar)}</td>
        <td>${renderBi(item.resolution.en, item.resolution.ar)}</td>
      </tr>`
    )
    .join('');

  const glossaryHtml = manual.glossary
    .map(
      (g) => `
      <div class="glossary-item">
        <strong>${escapeHtml(g.term.en)}${viewMode !== 'en' ? ` / <span class="ar">${escapeHtml(g.term.ar)}</span>` : ''}</strong>
        ${renderBi(g.definition.en, g.definition.ar)}
      </div>`
    )
    .join('');

  return `<!doctype html>
<html lang="${viewMode === 'ar' ? 'ar' : 'en'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(manual.documentTitle.en)} — ${escapeHtml(manual.productionNameEn)}</title>
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 36px 24px; line-height: 1.6; }
  .wrap { max-width: 920px; margin: 0 auto; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 20px; margin-bottom: 28px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  .meta { font-size: 13px; color: #475569; }
  h2 { font-size: 20px; margin-top: 32px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; }
  h3 { font-size: 15px; margin: 0 0 8px; }
  .bi { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .ar { font-family: Tahoma, 'IBM Plex Sans Arabic', sans-serif; direction: rtl; text-align: right; color: #1e293b; }
  .block, .chapter { margin-bottom: 22px; padding: 16px; border: 1px solid #e2e8f0; border-radius: 10px; }
  .result, .tip { margin-top: 10px; padding: 10px 14px; background: #f8fafc; border-radius: 8px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { border: 1px solid #e2e8f0; padding: 10px 12px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; }
  .glossary-item { padding: 10px 0; border-bottom: 1px solid #f1f5f9; }
  @media (max-width: 720px) { .bi { grid-template-columns: 1fr; } }
  @media print { body { padding: 0; } .block, .chapter { break-inside: avoid; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="meta">${escapeHtml(manual.productionNameEn)} · ${escapeHtml(manual.versionLabel)} · <a href="${safeHref(manual.productionUrl)}">${escapeHtml(manual.productionUrl)}</a></div>
    <h1>${escapeHtml(manual.documentTitle.en)}</h1>
    ${viewMode !== 'en' ? `<h2 dir="rtl" class="ar" style="border:none;margin:4px 0 0;">${escapeHtml(manual.documentTitle.ar)}</h2>` : ''}
  </header>

  <section>
    <h2>01. Overview &amp; Scope</h2>
    ${renderBi(manual.audienceSummary.en, manual.audienceSummary.ar)}
    ${renderBi(manual.overview.en, manual.overview.ar)}
  </section>

  <section>
    <h2>02. Prerequisites</h2>
    <ul>
      ${manual.prerequisites.map((p) => `<li>${renderBi(p.en, p.ar)}</li>`).join('')}
    </ul>
  </section>

  <section>
    <h2>03. Quick-Start Onboarding</h2>
    ${quickStartHtml}
  </section>

  ${chaptersHtml}

  <section>
    <h2>Troubleshooting &amp; FAQ</h2>
    <table>
      <thead><tr><th>Issue</th><th>Likely Cause</th><th>Resolution</th></tr></thead>
      <tbody>${faqHtml}</tbody>
    </table>
  </section>

  <section>
    <h2>Glossary</h2>
    ${glossaryHtml}
  </section>
</div>
</body>
</html>`;
}

export function buildLandingPageHtml(kit: GeneratedFunnelKit, lang: 'en' | 'ar'): string {
  const lp = kit.landingPage;
  const isAr = lang === 'ar';
  const pick = (b: { en: string; ar: string }) => escapeHtml(isAr ? b.ar : b.en);

  return `<!doctype html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(isAr ? kit.productionNameAr : kit.productionNameEn)} — ${pick(lp.heroHeadline)}</title>
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; margin: 0; background: #f8fafc; color: #0f172a; line-height: 1.65; }
  .container { max-width: 1020px; margin: 0 auto; padding: 0 24px; }
  nav { background: #ffffff; border-bottom: 1px solid #e2e8f0; padding: 18px 0; }
  .nav-inner { display: flex; align-items: center; justify-content: space-between; }
  .brand { font-weight: 700; font-size: 18px; color: #0f172a; text-decoration: none; }
  .btn { display: inline-block; background: #0f766e; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px; border: none; cursor: pointer; }
  .hero { padding: 64px 0 48px; }
  .eyebrow { font-size: 13px; color: #0f766e; font-weight: 600; margin-bottom: 10px; }
  h1 { font-size: 38px; line-height: 1.2; margin: 0 0 16px; max-width: 780px; }
  .sub { font-size: 17px; color: #475569; max-width: 720px; margin: 0 0 28px; }
  .trust { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; padding: 20px 0; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600; color: #334155; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; margin: 40px 0; }
  .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; }
  .lead-box { background: #0f172a; color: #f8fafc; border-radius: 14px; padding: 36px; margin: 44px 0; }
  .lead-box input { width: 100%; box-sizing: border-box; padding: 11px 14px; border-radius: 8px; border: 1px solid #334155; background: #1e293b; color: #ffffff; margin-bottom: 12px; font-size: 14px; }
  .faq { margin: 40px 0 64px; }
  .faq-item { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 22px; margin-bottom: 12px; }
</style>
</head>
<body>
<nav>
  <div class="container nav-inner">
    <a class="brand" href="${safeHref(kit.productionUrl)}">${escapeHtml(isAr ? kit.productionNameAr : kit.productionNameEn)}</a>
    <a class="btn" href="#request-demo">${pick(lp.primaryCta)}</a>
  </div>
</nav>
<main class="container">
  <section class="hero">
    <div class="eyebrow">${pick(lp.heroEyebrow)}</div>
    <h1>${pick(lp.heroHeadline)}</h1>
    <p class="sub">${pick(lp.heroSubheadline)}</p>
    <a class="btn" href="#request-demo">${pick(lp.primaryCta)}</a>
  </section>

  <section class="trust">
    ${lp.trustMarkers.map((t) => `<div>${pick(t)}</div>`).join('')}
  </section>

  <section class="grid">
    ${lp.painToSolution
      .map(
        (ps) => `
      <div class="card">
        <div style="font-size:12px;color:#64748b;margin-bottom:6px;">${isAr ? 'التحدي الحالي' : 'Current Challenge'}</div>
        <div style="font-weight:600;margin-bottom:14px;">${pick(ps.pain)}</div>
        <div style="font-size:12px;color:#0f766e;margin-bottom:6px;">${isAr ? 'الحل العملي' : 'Our Solution'}</div>
        <div style="font-size:14px;color:#334155;">${pick(ps.solution)}</div>
      </div>`
      )
      .join('')}
  </section>

  <section id="request-demo" class="lead-box">
    <h2 style="margin-top:0;">${pick(lp.leadMagnetOffer)}</h2>
    <form action="${safeHref(kit.productionUrl)}" method="get">
      ${lp.formFields
        .map((field) => `<input type="text" name="${escapeHtml(field.toLowerCase().replace(/[^a-z0-9]+/g, '_'))}" placeholder="${escapeHtml(field)}" required />`)
        .join('')}
      <button type="submit" class="btn">${pick(lp.primaryCta)}</button>
    </form>
  </section>

  <section class="faq">
    <h2>${isAr ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}</h2>
    ${lp.faqs
      .map(
        (f) => `
      <div class="faq-item">
        <div style="font-weight:600;margin-bottom:6px;">${pick(f.question)}</div>
        <div style="font-size:14px;color:#475569;">${pick(f.answer)}</div>
      </div>`
      )
      .join('')}
  </section>
</main>
</body>
</html>`;
}

export function buildLeadsCsv(leads: MarketingLead[]): string {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };
  const header = [
    'Name',
    'Company',
    'Production',
    'City',
    'WhatsApp',
    'Channel',
    'Stage',
    'Deal Value (USD)',
    'Notes',
    'Updated',
  ].join(',');
  const rows = leads.map((l) =>
    [
      esc(l.name),
      esc(l.company),
      esc(l.productionSlug),
      esc(l.city),
      esc(l.whatsapp),
      esc(l.channel),
      esc(l.stage),
      esc(l.dealValueUsd),
      esc(l.notes),
      esc(new Date(l.updatedAtMs).toISOString()),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
