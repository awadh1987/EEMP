import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import type { ViewLanguageMode } from '../types/marketing';

interface RoiFunnelCalculatorProps {
  defaultBudgetUsd: number;
  productionNameEn: string;
  viewMode: ViewLanguageMode;
}

const SCENARIO_PRESETS = [
  {
    id: 'conservative',
    labelEn: 'Conservative',
    labelAr: 'تحفظي',
    cpc: 0.45,
    leadConvPct: 4.5,
    closeRatePct: 12,
    dealValueUsd: 350,
  },
  {
    id: 'base',
    labelEn: 'Base Case (MENA B2B)',
    labelAr: 'متوازن',
    cpc: 0.32,
    leadConvPct: 7.5,
    closeRatePct: 18,
    dealValueUsd: 600,
  },
  {
    id: 'growth',
    labelEn: 'High-Ticket Enterprise',
    labelAr: 'نمو مؤسسي',
    cpc: 0.65,
    leadConvPct: 6.0,
    closeRatePct: 15,
    dealValueUsd: 2200,
  },
] as const;

export const RoiFunnelCalculator: React.FC<RoiFunnelCalculatorProps> = ({
  defaultBudgetUsd,
  productionNameEn,
  viewMode,
}) => {
  const [monthlySpend, setMonthlySpend] = useState(Math.max(200, defaultBudgetUsd || 1500));
  const [cpc, setCpc] = useState(0.32);
  const [leadConvPct, setLeadConvPct] = useState(7.5);
  const [closeRatePct, setCloseRatePct] = useState(18);
  const [dealValueUsd, setDealValueUsd] = useState(600);
  const [activePreset, setActivePreset] = useState<string>('base');

  const applyPreset = (preset: (typeof SCENARIO_PRESETS)[number]) => {
    setActivePreset(preset.id);
    setCpc(preset.cpc);
    setLeadConvPct(preset.leadConvPct);
    setCloseRatePct(preset.closeRatePct);
    setDealValueUsd(preset.dealValueUsd);
  };

  const metrics = useMemo(() => {
    const safeCpc = Math.max(0.05, cpc);
    const clicks = Math.round(monthlySpend / safeCpc);
    const leads = Math.max(0, Math.round((clicks * leadConvPct) / 100));
    const customers = Math.max(0, Math.round((leads * closeRatePct) / 100));
    const cpl = leads > 0 ? monthlySpend / leads : 0;
    const cac = customers > 0 ? monthlySpend / customers : 0;
    const projectedRevenue = customers * dealValueUsd;
    const netReturn = projectedRevenue - monthlySpend;
    const roas = monthlySpend > 0 ? projectedRevenue / monthlySpend : 0;
    return {
      clicks,
      leads,
      customers,
      cpl,
      cac,
      projectedRevenue,
      netReturn,
      roas,
    };
  }, [monthlySpend, cpc, leadConvPct, closeRatePct, dealValueUsd]);

  const leadBarPct = metrics.clicks > 0 ? Math.min(100, Math.max(4, (metrics.leads / metrics.clicks) * 100 * 6)) : 0;
  const custBarPct = metrics.leads > 0 ? Math.min(100, Math.max(3, (metrics.customers / metrics.leads) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
            <Calculator className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>
              Interactive Funnel &amp; ROI Forecaster ·{' '}
              <span className="font-arabic">حاسبة العائد وقمع المبيعات</span>
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Model expected WhatsApp inquiries, closed deals, CAC, and ROAS for {productionNameEn} before committing ad spend.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activePreset === preset.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {viewMode === 'ar' ? (
                <span className="font-arabic">{preset.labelAr}</span>
              ) : (
                preset.labelEn
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-5 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="roi-spend" className="font-medium text-slate-700 dark:text-slate-300">
              Monthly Ad Spend
            </label>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              ${monthlySpend.toLocaleString()}
            </span>
          </div>
          <input
            id="roi-spend"
            type="range"
            min={200}
            max={25000}
            step={100}
            value={monthlySpend}
            onChange={(e) => {
              setActivePreset('custom');
              setMonthlySpend(Number(e.target.value));
            }}
            className="w-full accent-teal-700"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="roi-cpc" className="font-medium text-slate-700 dark:text-slate-300">
              Avg Cost / Click
            </label>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              ${cpc.toFixed(2)}
            </span>
          </div>
          <input
            id="roi-cpc"
            type="range"
            min={0.1}
            max={2.5}
            step={0.05}
            value={cpc}
            onChange={(e) => {
              setActivePreset('custom');
              setCpc(Number(e.target.value));
            }}
            className="w-full accent-teal-700"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="roi-lead" className="font-medium text-slate-700 dark:text-slate-300">
              Lead / WhatsApp %
            </label>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              {leadConvPct.toFixed(1)}%
            </span>
          </div>
          <input
            id="roi-lead"
            type="range"
            min={1}
            max={25}
            step={0.5}
            value={leadConvPct}
            onChange={(e) => {
              setActivePreset('custom');
              setLeadConvPct(Number(e.target.value));
            }}
            className="w-full accent-teal-700"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="roi-close" className="font-medium text-slate-700 dark:text-slate-300">
              Sales Close Rate
            </label>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              {closeRatePct}%
            </span>
          </div>
          <input
            id="roi-close"
            type="range"
            min={2}
            max={50}
            step={1}
            value={closeRatePct}
            onChange={(e) => {
              setActivePreset('custom');
              setCloseRatePct(Number(e.target.value));
            }}
            className="w-full accent-teal-700"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="roi-deal" className="font-medium text-slate-700 dark:text-slate-300">
              Avg Deal Value
            </label>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              ${dealValueUsd.toLocaleString()}
            </span>
          </div>
          <input
            id="roi-deal"
            type="range"
            min={50}
            max={10000}
            step={50}
            value={dealValueUsd}
            onChange={(e) => {
              setActivePreset('custom');
              setDealValueUsd(Number(e.target.value));
            }}
            className="w-full accent-teal-700"
          />
        </div>
      </div>

      {/* Projected KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Projected Monthly Revenue</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            ${metrics.projectedRevenue.toLocaleString()}
          </div>
          <div
            className={`mt-1 text-xs font-mono-tabular font-medium ${
              metrics.netReturn >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
            }`}
          >
            {metrics.netReturn >= 0 ? '+' : '-'}${Math.abs(metrics.netReturn).toLocaleString()} net after ad spend
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Estimated ROAS</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-teal-700 dark:text-teal-300">
            {metrics.roas.toFixed(2)}x
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Return on ad spend</div>
        </div>

        <div className="p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cost Per Lead (CPL)</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            ${metrics.cpl.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {metrics.leads.toLocaleString()} leads / month
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Customer Acquisition Cost</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            ${metrics.cac.toFixed(0)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {metrics.customers.toLocaleString()} new clients / month
          </div>
        </div>
      </div>

      {/* Visual Funnel Breakdown */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Monthly Acquisition Funnel Breakdown · <span className="font-arabic">مراحل قمع الاستحواذ الشهري</span>
        </h4>
        <div className="space-y-3.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">01. Ad Clicks &amp; Landing Visits</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {metrics.clicks.toLocaleString()} clicks
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-slate-800 dark:bg-slate-400 rounded-full" style={{ width: '100%' }} />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                02. Qualified WhatsApp &amp; Demo Inquiries ({leadConvPct.toFixed(1)}%)
              </span>
              <span className="font-mono-tabular font-semibold text-teal-800 dark:text-teal-300">
                {metrics.leads.toLocaleString()} leads
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-700 rounded-full transition-all duration-150"
                style={{ width: `${leadBarPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                03. Closed Paid Accounts / Orders ({closeRatePct}% of leads)
              </span>
              <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                {metrics.customers.toLocaleString()} customers
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-150"
                style={{ width: `${custBarPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
