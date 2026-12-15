import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import { buildLandingPageHtml, buildLeadsCsv, triggerDownload } from '../utils/manualExport';
import type { ProductionProfile, ViewLanguageMode } from '../types/marketing';
import type {
  GeneratedFunnelKit,
  LeadStage,
  MarketingLead,
} from '../types/endToEnd';

interface EndToEndGrowthHubProps {
  production: ProductionProfile;
  allProductions: ProductionProfile[];
  funnelKit: GeneratedFunnelKit | null;
  leads: MarketingLead[];
  viewMode: ViewLanguageMode;
  onUpdateFunnelKit: (kit: GeneratedFunnelKit) => void;
  onSaveLeads: (leads: MarketingLead[]) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const STAGE_META: { id: LeadStage; label: string; weight: number }[] = [
  { id: 'new', label: 'New Lead', weight: 0.15 },
  { id: 'contacted', label: 'Contacted', weight: 0.3 },
  { id: 'demo_booked', label: 'Demo Booked', weight: 0.55 },
  { id: 'proposal', label: 'Proposal Sent', weight: 0.75 },
  { id: 'won', label: 'Won / Active', weight: 1.0 },
  { id: 'lost', label: 'Closed Lost', weight: 0.0 },
];

const CHANNELS = ['WhatsApp', 'Facebook / IG', 'TikTok', 'Google Search', 'Field Sales', 'Cross-Sell'];

export const EndToEndGrowthHub: React.FC<EndToEndGrowthHubProps> = ({
  production,
  allProductions,
  funnelKit,
  leads,
  viewMode,
  onUpdateFunnelKit,
  onSaveLeads,
  onNotify,
}) => {
  const [hubTab, setHubTab] = useState<'funnel' | 'crm'>('funnel');
  const [campaignOffer, setCampaignOffer] = useState(
    'Free 15-minute live Arabic/English demo + assisted onboarding'
  );
  const [isGeneratingFunnel, setIsGeneratingFunnel] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // CRM State
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStage, setFilterStage] = useState<string>('all');
  const [filterProd, setFilterProd] = useState<string>('all');
  const [leadName, setLeadName] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadCity, setLeadCity] = useState("Sana'a");
  const [leadWhatsapp, setLeadWhatsapp] = useState('');
  const [leadChannel, setLeadChannel] = useState('WhatsApp');
  const [leadDealUsd, setLeadDealUsd] = useState('500');
  const [leadProdSlug, setLeadProdSlug] = useState(production.slug);
  const [leadNotes, setLeadNotes] = useState('');

  React.useEffect(() => {
    setLeadProdSlug(production.slug);
  }, [production.slug]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('error', 'Clipboard copy was blocked.');
    }
  };

  const handleGenerateFunnelKit = async () => {
    setIsGeneratingFunnel(true);
    try {
      const res = await fetch('/api/generate-funnel-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionSlug: production.slug,
          productionNameEn: production.nameEn,
          productionNameAr: production.nameAr,
          productionUrl: production.url,
          sectorEn: production.sectorEn,
          summaryEn: production.summaryEn,
          targetMarkets: production.targetMarkets,
          campaignOffer,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Funnel generation failed.');
      onUpdateFunnelKit(data.funnelKit);
      onNotify(
        'success',
        `Landing page blueprint & 14-day multi-channel drip sequence generated for ${production.nameEn}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate funnel kit.');
    } finally {
      setIsGeneratingFunnel(false);
    }
  };

  const handleAddLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim()) return;
    const now = Date.now();
    const newLead: MarketingLead = {
      id: `lead_${now}_${Math.random().toString(36).slice(2, 6)}`,
      productionSlug: leadProdSlug,
      name: leadName.trim(),
      company: leadCompany.trim() || 'Independent / Direct',
      city: leadCity.trim() || "Sana'a",
      whatsapp: leadWhatsapp.replace(/[^\d+]/g, '').slice(0, 20),
      channel: leadChannel,
      stage: 'new',
      dealValueUsd: Math.max(0, Number(leadDealUsd) || 0),
      notes: leadNotes.trim(),
      createdAtMs: now,
      updatedAtMs: now,
    };
    onSaveLeads([newLead, ...leads]);
    setLeadName('');
    setLeadCompany('');
    setLeadWhatsapp('');
    setLeadNotes('');
    onNotify('success', `Lead "${newLead.name}" added to your End-to-End CRM pipeline.`);
  };

  const handleStageChange = (leadId: string, nextStage: LeadStage) => {
    onSaveLeads(
      leads.map((l) => (l.id === leadId ? { ...l, stage: nextStage, updatedAtMs: Date.now() } : l))
    );
  };

  const handleDeleteLead = (leadId: string) => {
    onSaveLeads(leads.filter((l) => l.id !== leadId));
  };

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterStage !== 'all' && l.stage !== filterStage) return false;
      if (filterProd !== 'all' && l.productionSlug !== filterProd) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.company.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q)
      );
    });
  }, [leads, searchTerm, filterStage, filterProd]);

  const crmMetrics = useMemo(() => {
    const openPipeline = leads
      .filter((l) => l.stage !== 'won' && l.stage !== 'lost')
      .reduce((s, l) => s + l.dealValueUsd, 0);
    const weightedForecast = leads.reduce((s, l) => {
      const w = STAGE_META.find((m) => m.id === l.stage)?.weight ?? 0;
      return s + l.dealValueUsd * w;
    }, 0);
    const wonRevenue = leads
      .filter((l) => l.stage === 'won')
      .reduce((s, l) => s + l.dealValueUsd, 0);
    const wonCount = leads.filter((l) => l.stage === 'won').length;
    const winRate = leads.length > 0 ? Math.round((wonCount / leads.length) * 100) : 0;
    return { openPipeline, weightedForecast, wonRevenue, wonCount, winRate };
  }, [leads]);

  const prodNameBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    allProductions.forEach((p) => {
      map[p.slug] = p.nameEn;
    });
    return map;
  }, [allProductions]);

  return (
    <div className="space-y-6">
      {/* Header & Lifecycle Mode Switch */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              End-to-End Conversion &amp; Lifecycle Operations ·{' '}
              <span className="font-arabic">صفحات الهبوط والتسلسل التلقائي وإدارة العملاء</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Funnels, Drip Automation &amp; Lead CRM — {production.nameEn}
            </h1>
          </div>

          <div
            role="tablist"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'funnel'}
              onClick={() => setHubTab('funnel')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                hubTab === 'funnel'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Landing Page &amp; Drip Sequence
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'crm'}
              onClick={() => setHubTab('crm')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                hubTab === 'crm'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>Lead &amp; Deal CRM</span>
              <span className="font-mono-tabular opacity-75">({leads.length})</span>
            </button>
          </div>
        </div>
      </section>

      {/* TAB 1: LANDING PAGE & 14-DAY DRIP SEQUENCE */}
      {hubTab === 'funnel' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-end">
              <div className="flex-1 space-y-1.5">
                <label
                  htmlFor="funnel-offer"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Lead Magnet / Core Campaign Offer · العرض الأساسي لجذب العملاء
                </label>
                <input
                  id="funnel-offer"
                  type="text"
                  maxLength={400}
                  value={campaignOffer}
                  onChange={(e) => setCampaignOffer(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleGenerateFunnelKit}
                disabled={isGeneratingFunnel}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {isGeneratingFunnel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {isGeneratingFunnel
                    ? 'Building Funnel Kit...'
                    : funnelKit
                    ? 'Regenerate Funnel & Drip Kit'
                    : 'Generate Landing Page & Drip Kit'}
                </span>
              </button>
            </div>
          </section>

          {isGeneratingFunnel ? (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-4">
              <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-1/2 animate-pulse" />
              <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            </section>
          ) : !funnelKit ? (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Build a Ready-to-Deploy Landing Page &amp; 14-Day Follow-up Drip
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                Generate high-converting Arabic &amp; English landing page HTML, lead capture fields, FAQs, and a 5-step automated WhatsApp/Email follow-up sequence tailored to {production.nameEn}.
              </p>
            </section>
          ) : (
            <div className="space-y-6">
              {/* Landing Page Wireframe & Export */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      01. High-Converting Landing Page Blueprint ·{' '}
                      <span className="font-arabic">مخطط صفحة الهبوط</span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Download as clean standalone HTML ready to upload to your domain or campaign subdomain.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          `${production.slug}-landing-en.html`,
                          buildLandingPageHtml(funnelKit, 'en'),
                          'text/html;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>Export HTML (EN)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          `${production.slug}-landing-ar.html`,
                          buildLandingPageHtml(funnelKit, 'ar'),
                          'text/html;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>Export HTML (AR)</span>
                    </button>
                  </div>
                </div>

                {/* Hero Copy Preview */}
                <div className="p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <BilingualBlock
                    text={funnelKit.landingPage.heroEyebrow}
                    viewMode={viewMode}
                    className="text-xs font-semibold text-teal-700 dark:text-teal-300"
                  />
                  <BilingualBlock
                    text={funnelKit.landingPage.heroHeadline}
                    viewMode={viewMode}
                    as="h3"
                    className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                  />
                  <BilingualBlock
                    text={funnelKit.landingPage.heroSubheadline}
                    viewMode={viewMode}
                    className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed"
                  />
                  <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-teal-700 dark:text-teal-300">
                      CTA: {funnelKit.landingPage.primaryCta.en} · {funnelKit.landingPage.primaryCta.ar}
                    </span>
                    <span className="text-slate-400">|</span>
                    <span>Form Fields: {funnelKit.landingPage.formFields.join(' · ')}</span>
                  </div>
                </div>

                {/* Pain to Solution */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {funnelKit.landingPage.painToSolution.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5"
                    >
                      <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                        Conversion Block 0{idx + 1}
                      </div>
                      <BilingualBlock
                        text={item.pain}
                        viewMode={viewMode}
                        className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <hr className="border-slate-200 dark:border-slate-800" />
                      <BilingualBlock
                        text={item.solution}
                        viewMode={viewMode}
                        className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* 5-Touch 14-Day Automated Drip Sequence */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  02. 14-Day Multi-Channel Lead Nurture Sequence ·{' '}
                  <span className="font-arabic">تسلسل المتابعة التلقائية للعملاء</span>
                </h2>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {funnelKit.dripSequence.map((step, idx) => (
                    <div key={idx} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                            Day {step.dayOffset}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 capitalize">
                            {step.channel === 'email' ? (
                              <Mail className="w-3.5 h-3.5" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5" />
                            )}
                            <span>{step.channel.replace('_', ' / ')}</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `drip-${idx}`,
                              viewMode === 'ar'
                                ? step.bodyAr
                                : viewMode === 'en'
                                ? step.bodyEn
                                : `${step.bodyAr}\n\n${step.bodyEn}`
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                        >
                          {copiedKey === `drip-${idx}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === `drip-${idx}` ? 'Copied' : 'Copy Touch'}</span>
                        </button>
                      </div>

                      <BilingualBlock
                        text={step.subjectOrHook}
                        viewMode={viewMode}
                        as="h4"
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <BilingualBlock
                        text={{ en: step.bodyEn, ar: step.bodyAr }}
                        viewMode={viewMode}
                        className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed"
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: END-TO-END LEAD & DEAL CRM PIPELINE */}
      {hubTab === 'crm' && (
        <div className="space-y-6">
          {/* Pipeline Real Metric Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Pipeline Value</div>
              <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
                ${crmMetrics.openPipeline.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {leads.length} total tracked leads
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Weighted Forecast</div>
              <div className="mt-1 text-2xl font-semibold font-mono-tabular text-teal-700 dark:text-teal-300">
                ${Math.round(crmMetrics.weightedForecast).toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Stage-adjusted USD</div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Closed Won Revenue</div>
              <div className="mt-1 text-2xl font-semibold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                ${crmMetrics.wonRevenue.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {crmMetrics.wonCount} accounts onboarded
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Pipeline Win Rate</div>
              <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
                {crmMetrics.winRate}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Closed-won ratio</div>
            </div>
          </section>

          {/* Add Lead Form */}
          <form
            onSubmit={handleAddLead}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <span>Log New Inbound / Field Sales Lead</span>
              </h2>
              {leads.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      `eemp-crm-leads-${new Date().toISOString().slice(0, 10)}.csv`,
                      buildLeadsCsv(leads),
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
                placeholder="Contact Name *"
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={leadCompany}
                onChange={(e) => setLeadCompany(e.target.value)}
                placeholder="Company / Organization"
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={leadWhatsapp}
                onChange={(e) => setLeadWhatsapp(e.target.value)}
                placeholder="WhatsApp e.g. +967771234567"
                className="px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={leadCity}
                onChange={(e) => setLeadCity(e.target.value)}
                placeholder="City (Sana'a, Aden, Riyadh...)"
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <select
                value={leadProdSlug}
                onChange={(e) => setLeadProdSlug(e.target.value)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {allProductions.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={leadChannel}
                onChange={(e) => setLeadChannel(e.target.value)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={500000}
                value={leadDealUsd}
                onChange={(e) => setLeadDealUsd(e.target.value)}
                placeholder="Est. Deal USD"
                className="px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Pipeline</span>
              </button>
            </div>
            <input
              type="text"
              value={leadNotes}
              onChange={(e) => setLeadNotes(e.target.value)}
              placeholder="Next action or deal notes (optional)..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </form>

          {/* Filter Bar & Leads Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search leads by name, company, city..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={filterProd}
                onChange={(e) => setFilterProd(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
              >
                <option value="all">All Productions</option>
                {allProductions.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={filterStage}
                onChange={(e) => setFilterStage(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
              >
                <option value="all">All Stages</option>
                {STAGE_META.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {filteredLeads.length === 0 ? (
              <div className="p-10 text-center space-y-1">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No leads in this view yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Log your first inbound WhatsApp, social, or field-sales inquiry above to track deals end-to-end.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Lead &amp; Company</th>
                      <th className="py-2.5 px-4">Production &amp; Source</th>
                      <th className="py-2.5 px-4 text-right">Est. Value</th>
                      <th className="py-2.5 px-4">Pipeline Stage</th>
                      <th className="py-2.5 px-4 text-right">Follow-Up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {filteredLeads.map((lead) => {
                      const cleanDigits = lead.whatsapp.replace(/\D/g, '');
                      const waMsg = `مرحباً ${lead.name}، بخصوص منصة ${prodNameBySlug[lead.productionSlug] || lead.productionSlug} — يسعدنا تحديد عرض تجريبي سريع لكم.`;
                      return (
                        <tr key={lead.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {lead.name}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {lead.company} · {lead.city}
                            </div>
                            {lead.notes && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[260px]">
                                {lead.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {prodNameBySlug[lead.productionSlug] || lead.productionSlug}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {lead.channel}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            ${lead.dealValueUsd.toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={lead.stage}
                              onChange={(e) => handleStageChange(lead.id, e.target.value as LeadStage)}
                              aria-label={`Stage for ${lead.name}`}
                              className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                            >
                              {STAGE_META.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={`https://wa.me/${cleanDigits}?text=${encodeURIComponent(waMsg)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDeleteLead(lead.id)}
                                aria-label={`Delete ${lead.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
