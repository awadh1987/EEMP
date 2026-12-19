import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';

interface AddProductionModalProps {
  isOpen: boolean;
  isSaving: boolean;
  onClose: () => void;
  onAdd: (prod: Omit<ProductionProfile, 'isCustom' | 'recordId' | 'firestoreId'>) => Promise<void>;
}

export const AddProductionModal: React.FC<AddProductionModalProps> = ({
  isOpen,
  isSaving,
  onClose,
  onAdd,
}) => {
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [url, setUrl] = useState('https://');
  const [sectorEn, setSectorEn] = useState('');
  const [sectorAr, setSectorAr] = useState('');
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryAr, setSummaryAr] = useState('');
  const [defaultBudgetUsd, setDefaultBudgetUsd] = useState(1500);
  const [marketsText, setMarketsText] = useState("Sana'a, Aden, Riyadh");
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedUrl = url.trim();
    if (!/^https?:\/\/[a-zA-Z0-9.-]+/.test(trimmedUrl)) {
      setError('Please enter a valid public https:// or http:// URL.');
      return;
    }
    if (!nameEn.trim() || !summaryEn.trim()) {
      setError('Platform English name and summary are required.');
      return;
    }

    const slug = nameEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);

    try {
      await onAdd({
        slug: slug || `platform-${Date.now()}`,
        nameEn: nameEn.trim(),
        nameAr: nameAr.trim() || nameEn.trim(),
        url: trimmedUrl,
        sectorEn: sectorEn.trim() || 'Digital Platform',
        sectorAr: sectorAr.trim() || sectorEn.trim() || 'منصة رقمية',
        summaryEn: summaryEn.trim(),
        summaryAr: summaryAr.trim() || summaryEn.trim(),
        defaultBudgetUsd: Math.max(100, Number(defaultBudgetUsd) || 1500),
        targetMarkets: marketsText
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean)
          .slice(0, 10),
      });
      setNameEn('');
      setNameAr('');
      setUrl('https://');
      setSectorEn('');
      setSectorAr('');
      setSummaryEn('');
      setSummaryAr('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add production.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-prod-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="add-prod-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Add Live Production · <span className="font-arabic">إضافة منصة جديدة</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {error}
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="prod-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Live Production URL *
            </label>
            <input
              id="prod-url"
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/"
              className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="prod-name-en" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Platform Name (EN) *
              </label>
              <input
                id="prod-name-en"
                type="text"
                required
                maxLength={120}
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prod-name-ar" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                اسم المنصة (AR)
              </label>
              <input
                id="prod-name-ar"
                dir="rtl"
                type="text"
                maxLength={120}
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-arabic bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="prod-sector-en" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Sector (EN)
              </label>
              <input
                id="prod-sector-en"
                type="text"
                maxLength={120}
                value={sectorEn}
                onChange={(e) => setSectorEn(e.target.value)}
                placeholder="e.g. Logistics SaaS"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prod-sector-ar" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                القطاع (AR)
              </label>
              <input
                id="prod-sector-ar"
                dir="rtl"
                type="text"
                maxLength={120}
                value={sectorAr}
                onChange={(e) => setSectorAr(e.target.value)}
                placeholder="مثال: الخدمات اللوجستية"
                className="w-full px-3 py-2 text-sm font-arabic bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prod-summary-en" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Product Summary (EN) *
            </label>
            <textarea
              id="prod-summary-en"
              rows={2}
              required
              maxLength={1200}
              value={summaryEn}
              onChange={(e) => setSummaryEn(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prod-summary-ar" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              وصف المنصة (AR)
            </label>
            <textarea
              id="prod-summary-ar"
              dir="rtl"
              rows={2}
              maxLength={1200}
              value={summaryAr}
              onChange={(e) => setSummaryAr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-arabic bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="prod-budget" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Monthly Budget (USD)
              </label>
              <input
                id="prod-budget"
                type="number"
                min={100}
                value={defaultBudgetUsd}
                onChange={(e) => setDefaultBudgetUsd(Number(e.target.value) || 1500)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prod-markets" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Markets (comma-separated)
              </label>
              <input
                id="prod-markets"
                type="text"
                value={marketsText}
                onChange={(e) => setMarketsText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Add Production</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
