import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import type { ViewLanguageMode } from '../types/marketing';
import type { RefinedCopyPack, SalesBattlecard } from '../types/growthTools';

interface SalesBattlecardPanelProps {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  sectorEn: string;
  summaryEn: string;
  targetMarkets: string[];
  viewMode: ViewLanguageMode;
}

const REFINER_PROMPTS = [
  'Ramadan & Eid seasonal promotion offer for Yemen & GCC buyers',
  'Executive field-sales pitch for Sana’a & Aden business owners',
  'Riyadh & GCC enterprise compliance and reliability campaign',
  'Referral bonus campaign for existing customers via WhatsApp',
];

export const SalesBattlecardPanel: React.FC<SalesBattlecardPanelProps> = ({
  productionSlug,
  productionNameEn,
  productionNameAr,
  productionUrl,
  sectorEn,
  summaryEn,
  targetMarkets,
  viewMode,
}) => {
  const storageKey = `mada_battlecard_v1_${productionSlug}`;
  const [battlecard, setBattlecard] = useState<SalesBattlecard | null>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as SalesBattlecard) : null;
    } catch {
      return null;
    }
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // AI Copy Refiner state
  const [refineInstruction, setRefineInstruction] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [refinedPack, setRefinedPack] = useState<RefinedCopyPack | null>(null);

  // UTM Builder state
  const [utmSource, setUtmSource] = useState('whatsapp');
  const [utmMedium, setUtmMedium] = useState('broadcast');
  const [utmCampaign, setUtmCampaign] = useState(`${productionSlug}_q1`);
  const [utmContent, setUtmContent] = useState('sanaa_b2b');

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setBattlecard(raw ? (JSON.parse(raw) as SalesBattlecard) : null);
    } catch {
      setBattlecard(null);
    }
    setRefinedPack(null);
    setUtmCampaign(`${productionSlug}_launch`);
  }, [storageKey, productionSlug]);

  const trackedUtmUrl = useMemo(() => {
    try {
      const u = new URL(productionUrl);
      if (utmSource.trim()) u.searchParams.set('utm_source', utmSource.trim());
      if (utmMedium.trim()) u.searchParams.set('utm_medium', utmMedium.trim());
      if (utmCampaign.trim()) u.searchParams.set('utm_campaign', utmCampaign.trim());
      if (utmContent.trim()) u.searchParams.set('utm_content', utmContent.trim());
      return u.toString();
    } catch {
      return productionUrl;
    }
  }, [productionUrl, utmSource, utmMedium, utmCampaign, utmContent]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleGenerateBattlecard = async () => {
    setIsGenerating(true);
    setError('');
    try {
      const res = await fetch('/api/generate-battlecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionSlug,
          productionNameEn,
          productionNameAr,
          productionUrl,
          sectorEn,
          summaryEn,
          targetMarkets,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Battlecard generation failed.');
      setBattlecard(data.battlecard);
      try {
        localStorage.setItem(storageKey, JSON.stringify(data.battlecard));
      } catch {
        // ignore quota
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate battlecard.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRefineCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refineInstruction.trim()) return;
    setIsRefining(true);
    setError('');
    try {
      const res = await fetch('/api/refine-campaign-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionNameEn,
          productionUrl: trackedUtmUrl,
          summaryEn,
          instruction: refineInstruction.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Copy refinement failed.');
      setRefinedPack(data.refined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refine copy.');
    } finally {
      setIsRefining(false);
    }
  };

  return (
    <div className="space-y-8">
      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
          {error}
        </p>
      )}

      {/* 1. Competitor Battlecard & Objection Playbook */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <span>
                Competitor Battlecard, Objection Scripts &amp; Offer Tiers ·{' '}
                <span className="font-arabic">دليل المنافسة والرد على الاعتراضات والباقات</span>
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Arm your sales team with bilingual competitive edges, regional objection rebuttals, and pricing packages for {productionNameEn}.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateBattlecard}
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {isGenerating
                ? 'Building Playbook...'
                : battlecard
                ? 'Regenerate Playbook'
                : 'Generate Sales Playbook'}
            </span>
          </button>
        </div>

        {isGenerating ? (
          <div className="space-y-3">
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : !battlecard ? (
          <div className="p-8 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Generate a field-ready B2B Sales Battlecard for {productionNameEn}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              Includes competitor comparison against manual Excel/paper &amp; legacy tools, 5 copyable EN/AR objection scripts, and 3 Yemen/GCC pricing tiers.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Competitor Comparison Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Alternative / Competitor</th>
                    <th className="py-2.5 px-4">Their Gap</th>
                    <th className="py-2.5 px-4">Our Winning Edge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {battlecard.competitors.map((c, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 align-top font-semibold text-slate-900 dark:text-slate-100">
                        {viewMode !== 'ar' && <div>{c.alternative.en}</div>}
                        {viewMode !== 'en' && (
                          <div dir="rtl" className="font-arabic text-slate-700 dark:text-slate-300 mt-0.5">
                            {c.alternative.ar}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400 leading-relaxed">
                        {viewMode !== 'ar' && <div>{c.theirGap.en}</div>}
                        {viewMode !== 'en' && (
                          <div dir="rtl" className="font-arabic text-slate-600 dark:text-slate-400 mt-1">
                            {c.theirGap.ar}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-teal-900 dark:text-teal-300 font-medium leading-relaxed">
                        {viewMode !== 'ar' && <div>{c.ourWinningEdge.en}</div>}
                        {viewMode !== 'en' && (
                          <div dir="rtl" className="font-arabic text-teal-800 dark:text-teal-300 mt-1">
                            {c.ourWinningEdge.ar}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pricing / Offer Tiers */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {battlecard.offerTiers.map((tier, idx) => (
                <div
                  key={idx}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 bg-white dark:bg-slate-950/60"
                >
                  <div className="space-y-2">
                    <div className="font-mono-tabular text-sm font-semibold text-teal-700 dark:text-teal-300">
                      {tier.suggestedPriceRange}
                    </div>
                    <BilingualBlock
                      text={tier.tierName}
                      viewMode={viewMode}
                      as="h4"
                      className="text-base font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={tier.idealFor}
                      viewMode={viewMode}
                      className="text-xs text-slate-500 dark:text-slate-400"
                    />
                    <hr className="border-slate-100 dark:border-slate-800" />
                    <BilingualBlock
                      text={tier.keyInclusions}
                      viewMode={viewMode}
                      className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <BilingualBlock
                      text={tier.closingHook}
                      viewMode={viewMode}
                      className="text-xs font-medium text-teal-800 dark:text-teal-300"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* 5 Regional Objection Rebuttals */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Top Buyer Objections &amp; Copyable Rebuttals ·{' '}
                <span className="font-arabic">الردود الجاهزة على اعتراضات العملاء</span>
              </h4>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {battlecard.objections.map((obj, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <BilingualBlock
                      text={obj.objection}
                      viewMode={viewMode}
                      as="h4"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {viewMode !== 'ar' && (
                        <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                              English Rebuttal
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`obj-en-${idx}`, obj.rebuttalEn)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                            >
                              {copiedKey === `obj-en-${idx}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === `obj-en-${idx}` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{obj.rebuttalEn}</p>
                        </div>
                      )}
                      {viewMode !== 'en' && (
                        <div
                          dir="rtl"
                          className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-arabic text-xs text-slate-500 dark:text-slate-400 font-medium">
                              الرد المقترح بالعربية
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`obj-ar-${idx}`, obj.rebuttalAr)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                            >
                              {copiedKey === `obj-ar-${idx}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span className="font-arabic">
                                {copiedKey === `obj-ar-${idx}` ? 'تم النسخ' : 'نسخ'}
                              </span>
                            </button>
                          </div>
                          <p className="font-arabic text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {obj.rebuttalAr}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <hr className="border-slate-200 dark:border-slate-800" />

      {/* 2. On-Demand AI Campaign Copy Refiner */}
      <section className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>
              On-Demand Bilingual Copy Refiner ·{' '}
              <span className="font-arabic">مولّد النصوص حسب الموسم أو العرض</span>
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Spin up custom Arabic &amp; English campaign angles (Ramadan offer, specific city push, trade fair, or VIP pitch) in seconds.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {REFINER_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setRefineInstruction(preset)}
              className="px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
            >
              {preset}
            </button>
          ))}
        </div>

        <form onSubmit={handleRefineCopy} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            maxLength={500}
            value={refineInstruction}
            onChange={(e) => setRefineInstruction(e.target.value)}
            placeholder="Describe your custom campaign angle, discount, or city target..."
            className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
          />
          <button
            type="submit"
            disabled={isRefining || !refineInstruction.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            {isRefining ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>Generate Copy Pack</span>
          </button>
        </form>

        {refinedPack && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/40 dark:bg-slate-950/50">
            {(
              [
                { key: 'wa', title: 'WhatsApp Broadcast · رسالة واتساب', data: refinedPack.whatsappBroadcast },
                { key: 'soc', title: 'Social Media Post · منشور منصات التواصل', data: refinedPack.socialPost },
                { key: 'call', title: 'Sales Call Opener · افتتاحية مكالمة مبيعات', data: refinedPack.salesCallOpener },
                { key: 'hook', title: 'Promo Headline / Hook · عنوان ترويجي خاطف', data: refinedPack.promoHook },
              ] as const
            ).map((block) => (
              <div key={block.key} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{block.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `ref-${block.key}`,
                        viewMode === 'ar'
                          ? block.data.ar
                          : viewMode === 'en'
                          ? block.data.en
                          : `${block.data.ar}\n\n${block.data.en}`
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300"
                  >
                    {copiedKey === `ref-${block.key}` ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === `ref-${block.key}` ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <BilingualBlock
                  text={block.data}
                  viewMode={viewMode}
                  className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line"
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <hr className="border-slate-200 dark:border-slate-800" />

      {/* 3. UTM Campaign Link Builder */}
      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
          <Link2 className="w-4 h-4 text-teal-700 dark:text-teal-300" />
          <span>
            UTM Campaign Link Builder · <span className="font-arabic">منشئ روابط التتبع</span>
          </span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="block text-xs text-slate-600 dark:text-slate-400">Source (utm_source)</label>
            <input
              type="text"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-slate-600 dark:text-slate-400">Medium (utm_medium)</label>
            <input
              type="text"
              value={utmMedium}
              onChange={(e) => setUtmMedium(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-slate-600 dark:text-slate-400">Campaign (utm_campaign)</label>
            <input
              type="text"
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-slate-600 dark:text-slate-400">Segment / City (utm_content)</label>
            <input
              type="text"
              value={utmContent}
              onChange={(e) => setUtmContent(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
          <code className="flex-1 text-xs font-mono-tabular text-teal-900 dark:text-teal-300 break-all">
            {trackedUtmUrl}
          </code>
          <button
            type="button"
            onClick={() => handleCopy('utm-link', trackedUtmUrl)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap shrink-0"
          >
            {copiedKey === 'utm-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedKey === 'utm-link' ? 'Copied URL' : 'Copy UTM URL'}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
