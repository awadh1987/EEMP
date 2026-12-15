import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  FolderOpen,
  Lock,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  PlanStatus,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from '../types/marketing';

interface SavedPlansViewProps {
  plans: SavedMarketingPlan[];
  productions: ProductionProfile[];
  viewMode: ViewLanguageMode;
  isSignedIn: boolean;
  storageLabel: string;
  isLoading: boolean;
  onGuestSignIn: () => void;
  onSignIn: () => void;
  onOpenPlan: (plan: SavedMarketingPlan) => void;
  onDeletePlan: (planId: string) => Promise<void>;
  onStartNewPlan: () => void;
}

export const SavedPlansView: React.FC<SavedPlansViewProps> = ({
  plans,
  productions,
  viewMode,
  isSignedIn,
  storageLabel,
  isLoading,
  onGuestSignIn,
  onSignIn,
  onOpenPlan,
  onDeletePlan,
  onStartNewPlan,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PlanStatus>('all');
  const [productionFilter, setProductionFilter] = useState<string>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plans.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (productionFilter !== 'all' && p.productionSlug !== productionFilter) return false;
      if (!q) return true;
      return (
        p.titleEn.toLowerCase().includes(q) ||
        p.titleAr.toLowerCase().includes(q) ||
        p.productionNameEn.toLowerCase().includes(q) ||
        p.productionUrl.toLowerCase().includes(q)
      );
    });
  }, [plans, searchQuery, statusFilter, productionFilter]);

  const handleDelete = async (planId: string) => {
    setDeletingId(planId);
    try {
      await onDeletePlan(planId);
    } finally {
      setDeletingId(null);
    }
  };

  if (!isSignedIn) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Enter your workspace without username or password
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          Start an instant passwordless session to save, edit, and revisit bilingual marketing plans across all six live productions—or sign in with Google for cross-device sync.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onGuestSignIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
          >
            Continue Without Password
          </button>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Sign in with Google
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Saved Marketing Plans · <span className="font-arabic">مكتبة الخطط المحفوظة</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
              {filteredPlans.length} of {plans.length} plans saved · {storageLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onStartNewPlan}
            className="px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            New Marketing Plan
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plans by title, domain, or platform..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <select
            aria-label="Filter by production"
            value={productionFilter}
            onChange={(e) => setProductionFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value="all">All 6+ Productions</option>
            {productions.map((prod) => (
              <option key={prod.slug} value={prod.slug}>
                {prod.nameEn}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
            {(['all', 'draft', 'active', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="p-6 space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-12 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No saved plans match your view</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select any of your six live platforms from the sidebar and generate your first bilingual marketing plan.
          </p>
          <button
            type="button"
            onClick={onStartNewPlan}
            className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
          >
            Open Studio Workspace
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Plan Title</th>
                <th className="py-2.5 px-4">Production</th>
                <th className="py-2.5 px-4 text-right">Budget / Mo</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Updated</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredPlans.map((plan) => (
                <tr key={plan.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 align-middle max-w-md">
                    {viewMode !== 'ar' && (
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{plan.titleEn}</div>
                    )}
                    {viewMode !== 'en' && (
                      <div dir="rtl" className="font-arabic text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                        {plan.titleAr}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 align-middle whitespace-nowrap">
                    <div className="text-slate-900 dark:text-slate-100 font-medium">{plan.productionNameEn}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {plan.productionUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </div>
                  </td>
                  <td className="py-3 px-4 align-middle text-right font-mono-tabular font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    ${plan.monthlyBudgetUsd.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 align-middle whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 capitalize">
                      {plan.status === 'active' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {plan.status === 'draft' && <FileText className="w-3.5 h-3.5 text-amber-600" />}
                      {plan.status === 'archived' && <Lock className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{plan.status}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 align-middle text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(plan.updatedAtMs).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenPlan(plan)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-md transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(plan.id)}
                        disabled={deletingId === plan.id}
                        aria-label={`Delete ${plan.titleEn}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
