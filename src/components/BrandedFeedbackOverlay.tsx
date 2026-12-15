import React from 'react';
import { AlertCircle, CheckCircle2, Sparkles, X } from 'lucide-react';
import type { BrandedFeedbackState } from '../types/platformOps';
import type { UiLanguage } from '../i18n/uiStrings';

interface BrandedFeedbackOverlayProps {
  state: BrandedFeedbackState | null;
  uiLang: UiLanguage;
  onDismiss: () => void;
}

export const BrandedFeedbackOverlay: React.FC<BrandedFeedbackOverlayProps> = ({
  state,
  uiLang,
  onDismiss,
}) => {
  if (!state || !state.visible) return null;
  const isAr = uiLang === 'ar';
  const isWorking =
    state.phase === 'processing' || state.phase === 'loading' || state.phase === 'saving';
  const isSuccess = state.phase === 'success';
  const isError = state.phase === 'error';

  const phaseLabel =
    state.phase === 'saving'
      ? isAr
        ? 'جاري الحفظ الآمن في قاعدة البيانات'
        : 'Saving securely to EEMP'
      : state.phase === 'loading'
      ? isAr
        ? 'جاري تحميل البيانات المعزولة'
        : 'Loading tenant workspace'
      : state.phase === 'processing'
      ? isAr
        ? 'جاري التنفيذ والمعالجة'
        : 'Processing request'
      : isSuccess
      ? isAr
        ? 'تم التنفيذ بنجاح'
        : 'Completed successfully'
      : isAr
      ? 'تعذر إكمال العملية'
      : 'Action requires attention';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xl p-6 space-y-5 eemp-light-card">
        {!isWorking && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="absolute top-4 end-4 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-4">
          {/* Luminous Branded EEMP Orbital Crest */}
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            {isWorking && (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl border-2 border-transparent border-t-teal-500 border-e-amber-400 animate-spin"
              />
            )}
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-inner border ${
                isError
                  ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400'
                  : isSuccess
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-950 border-teal-500/40 text-teal-300'
              }`}
            >
              {isError ? (
                <AlertCircle className="w-6 h-6" />
              ) : isSuccess ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <svg viewBox="0 0 64 64" className="w-8 h-8" aria-hidden="true">
                  <defs>
                    <linearGradient id="eempPopupCrest" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#5eead4" />
                      <stop offset="60%" stopColor="#14b8a6" />
                      <stop offset="100%" stopColor="#fbbf24" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M15 45V21l12 13 11-12v23"
                    fill="none"
                    stroke="url(#eempPopupCrest)"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27 38L49 18M41 18h8v8"
                    fill="none"
                    stroke="#fef08a"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">
                End-to-End Marketing Platform · {phaseLabel}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50 leading-snug">
              {isAr ? state.titleAr : state.titleEn}
            </h3>
            {(state.detailEn || state.detailAr) && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr ? state.detailAr || state.detailEn : state.detailEn || state.detailAr}
              </p>
            )}
          </div>
        </div>

        {/* Luminous Progress Bar */}
        {isWorking && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 via-emerald-400 to-amber-400 transition-all duration-300"
                style={{
                  width: `${Math.max(18, Math.min(100, state.progress ?? 68))}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
              <span>marketing-ye.online</span>
              <span>{isAr ? 'يرجى الانتظار لحظة...' : 'Syncing securely...'}</span>
            </div>
          </div>
        )}

        {!isWorking && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onDismiss}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {isAr ? 'متابعة' : 'Continue'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
