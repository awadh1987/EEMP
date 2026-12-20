import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { EempBrandSettings } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import { computeBrandTokens } from '../utils/brandTheme';
import { isSafeImageDataUrl } from '../utils/imageUpload';

export type ActionFeedbackMode = 'toast' | 'overlay';
export type ActionFeedbackKind = 'loading' | 'success' | 'error' | 'info';

export interface ShowLoadingOptions {
  mode?: ActionFeedbackMode;
  detailEn?: string;
  detailAr?: string;
  stepEn?: string;
  stepAr?: string;
  antiFlickerMs?: number;
}

export interface WithFeedbackOptions {
  loadingEn: string;
  loadingAr: string;
  successEn?: string;
  successAr?: string;
  errorEn?: string;
  errorAr?: string;
  mode?: ActionFeedbackMode;
  detailEn?: string;
  detailAr?: string;
  onRetry?: () => void;
  suppressErrorToast?: boolean;
}

export interface ActionFeedbackBrandSnapshot {
  displayNameEn: string;
  displayNameAr: string;
  shortCode: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
}

interface FeedbackItem {
  id: string;
  kind: ActionFeedbackKind;
  mode: ActionFeedbackMode;
  labelEn: string;
  labelAr: string;
  detailEn?: string;
  detailAr?: string;
  stepEn?: string;
  stepAr?: string;
  visible: boolean;
  startedAt: number;
  onRetry?: () => void;
}

export interface ActionFeedbackContextValue {
  showLoading: (labelEn: string, labelAr: string, opts?: ShowLoadingOptions) => string;
  updateStep: (id: string, stepEn: string, stepAr: string) => void;
  withFeedback: <T>(fn: () => Promise<T>, opts: WithFeedbackOptions) => Promise<T>;
  showSuccess: (msgEn: string, msgAr: string) => string;
  showError: (msgEn: string, msgAr: string, onRetry?: () => void) => string;
  showInfo: (msgEn: string, msgAr: string) => string;
  dismiss: (id: string) => void;
  dismissAllOverlays: () => void;
  setBrandRuntime: (brand: ActionFeedbackBrandSnapshot, lang: UiLanguage) => void;
}

const DEFAULT_BRAND: ActionFeedbackBrandSnapshot = {
  displayNameEn: 'EEMP',
  displayNameAr: 'EEMP',
  shortCode: 'EE',
  logoUrl: '',
  primaryColor: '#f59e0b',
  accentColor: '#0e0d0b',
};

const NOOP_CONTEXT: ActionFeedbackContextValue = {
  showLoading: () => '',
  updateStep: () => {},
  withFeedback: async <T,>(fn: () => Promise<T>) => fn(),
  showSuccess: () => '',
  showError: () => '',
  showInfo: () => '',
  dismiss: () => {},
  dismissAllOverlays: () => {},
  setBrandRuntime: () => {},
};

const ActionFeedbackContext = createContext<ActionFeedbackContextValue>(NOOP_CONTEXT);

function isBilling402Error(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && err !== null) {
    const rec = err as { status?: number; statusCode?: number; code?: string | number; message?: string };
    if (rec.status === 402 || rec.statusCode === 402 || rec.code === 402 || rec.code === 'BILLING_402') {
      return true;
    }
    const msg = String(rec.message || '').toLowerCase();
    if (msg.includes('http 402') || msg.includes('402') || msg.includes('insufficient ai credits') || msg.includes('رصيد')) {
      return true;
    }
  }
  const str = String(err).toLowerCase();
  return str.includes('http 402') || str.includes('billing_required') || str.includes('insufficient ai credits');
}

function makeFeedbackId(): string {
  return `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const BrandedActionFeedbackProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [brand, setBrand] = useState<ActionFeedbackBrandSnapshot>(DEFAULT_BRAND);
  const [uiLang, setUiLang] = useState<UiLanguage>('en');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      if (!id) return;
      clearTimer(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const dismissAllOverlays = useCallback(() => {
    setItems((prev) => {
      for (const item of prev) {
        if (item.mode === 'overlay') {
          clearTimer(item.id);
        }
      }
      return prev.filter((item) => item.mode !== 'overlay');
    });
  }, [clearTimer]);

  // Automatically dismiss processing overlays whenever HTTP 402 opens BillingPaymentModal
  useEffect(() => {
    const onBilling402 = () => {
      dismissAllOverlays();
    };
    window.addEventListener('eemp:billing-402', onBilling402);
    return () => window.removeEventListener('eemp:billing-402', onBilling402);
  }, [dismissAllOverlays]);

  // Elapsed timer tick while any visible overlay is active
  const activeOverlay = useMemo(
    () => items.find((i) => i.mode === 'overlay' && i.visible) || null,
    [items]
  );

  useEffect(() => {
    if (!activeOverlay) return;
    setNowTick(Date.now());
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [activeOverlay?.id]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current.clear();
    };
  }, []);

  const showLoading = useCallback(
    (labelEn: string, labelAr: string, opts?: ShowLoadingOptions): string => {
      const id = makeFeedbackId();
      const mode: ActionFeedbackMode = opts?.mode || 'toast';
      const delayMs = opts?.antiFlickerMs ?? 150;
      const item: FeedbackItem = {
        id,
        kind: 'loading',
        mode,
        labelEn,
        labelAr,
        detailEn: opts?.detailEn,
        detailAr: opts?.detailAr,
        stepEn: opts?.stepEn,
        stepAr: opts?.stepAr,
        visible: delayMs <= 0,
        startedAt: Date.now(),
      };
      setItems((prev) => {
        const filtered = mode === 'overlay' ? prev.filter((p) => p.mode !== 'overlay') : prev;
        return [...filtered.slice(-4), item];
      });
      if (delayMs > 0) {
        const t = window.setTimeout(() => {
          timersRef.current.delete(id);
          setItems((prev) =>
            prev.map((entry) => (entry.id === id ? { ...entry, visible: true } : entry))
          );
        }, delayMs);
        timersRef.current.set(id, t);
      }
      return id;
    },
    []
  );

  const updateStep = useCallback((id: string, stepEn: string, stepAr: string) => {
    if (!id) return;
    setItems((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, stepEn, stepAr } : entry))
    );
  }, []);

  const showSuccess = useCallback(
    (msgEn: string, msgAr: string): string => {
      const id = makeFeedbackId();
      const item: FeedbackItem = {
        id,
        kind: 'success',
        mode: 'toast',
        labelEn: msgEn,
        labelAr: msgAr,
        visible: true,
        startedAt: Date.now(),
      };
      setItems((prev) => [...prev.filter((p) => p.mode === 'overlay' || p.kind === 'error').slice(-3), ...prev.filter((p) => p.mode === 'toast' && p.kind !== 'error').slice(-2), item]);
      const t = window.setTimeout(() => {
        dismiss(id);
      }, 2500);
      timersRef.current.set(id, t);
      return id;
    },
    [dismiss]
  );

  const showInfo = useCallback(
    (msgEn: string, msgAr: string): string => {
      const id = makeFeedbackId();
      const item: FeedbackItem = {
        id,
        kind: 'info',
        mode: 'toast',
        labelEn: msgEn,
        labelAr: msgAr,
        visible: true,
        startedAt: Date.now(),
      };
      setItems((prev) => [...prev.slice(-4), item]);
      const t = window.setTimeout(() => {
        dismiss(id);
      }, 2800);
      timersRef.current.set(id, t);
      return id;
    },
    [dismiss]
  );

  const showError = useCallback(
    (msgEn: string, msgAr: string, onRetry?: () => void): string => {
      const id = makeFeedbackId();
      const item: FeedbackItem = {
        id,
        kind: 'error',
        mode: 'toast',
        labelEn: msgEn,
        labelAr: msgAr,
        visible: true,
        startedAt: Date.now(),
        onRetry,
      };
      setItems((prev) => [...prev.slice(-4), item]);
      return id;
    },
    []
  );

  const withFeedback = useCallback(
    async <T,>(fn: () => Promise<T>, opts: WithFeedbackOptions): Promise<T> => {
      const loadId = showLoading(opts.loadingEn, opts.loadingAr, {
        mode: opts.mode || 'toast',
        detailEn: opts.detailEn,
        detailAr: opts.detailAr,
      });
      try {
        const result = await fn();
        dismiss(loadId);
        if (opts.successEn || opts.successAr) {
          showSuccess(opts.successEn || opts.successAr || 'Done', opts.successAr || opts.successEn || 'تم بنجاح');
        }
        return result;
      } catch (err) {
        dismiss(loadId);
        if (isBilling402Error(err)) {
          dismissAllOverlays();
          throw err;
        }
        if (!opts.suppressErrorToast) {
          const errDetail = err instanceof Error && err.message ? err.message : '';
          const enMsg = opts.errorEn
            ? errDetail
              ? `${opts.errorEn}: ${errDetail}`
              : opts.errorEn
            : errDetail || 'Action failed';
          const arMsg = opts.errorAr
            ? errDetail
              ? `${opts.errorAr}: ${errDetail}`
              : opts.errorAr
            : errDetail || 'تعذر تنفيذ العملية';
          showError(enMsg, arMsg, opts.onRetry);
        }
        throw err;
      }
    },
    [showLoading, dismiss, showSuccess, showError, dismissAllOverlays]
  );

  const setBrandRuntime = useCallback(
    (nextBrand: ActionFeedbackBrandSnapshot, nextLang: UiLanguage) => {
      setBrand((prev) => {
        if (
          prev.displayNameEn === nextBrand.displayNameEn &&
          prev.displayNameAr === nextBrand.displayNameAr &&
          prev.shortCode === nextBrand.shortCode &&
          prev.logoUrl === nextBrand.logoUrl &&
          prev.primaryColor === nextBrand.primaryColor &&
          prev.accentColor === nextBrand.accentColor
        ) {
          return prev;
        }
        return nextBrand;
      });
      setUiLang(nextLang);
    },
    []
  );

  const value = useMemo<ActionFeedbackContextValue>(
    () => ({
      showLoading,
      updateStep,
      withFeedback,
      showSuccess,
      showError,
      showInfo,
      dismiss,
      dismissAllOverlays,
      setBrandRuntime,
    }),
    [
      showLoading,
      updateStep,
      withFeedback,
      showSuccess,
      showError,
      showInfo,
      dismiss,
      dismissAllOverlays,
      setBrandRuntime,
    ]
  );

  const isAr = uiLang === 'ar';
  const brandName = isAr ? brand.displayNameAr || brand.displayNameEn : brand.displayNameEn || brand.displayNameAr;
  const monogram = (brand.shortCode || brandName.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || 'EE').toUpperCase();
  const hasLogo = Boolean(brand.logoUrl && isSafeImageDataUrl(brand.logoUrl));
  const tokens = useMemo(
    () => computeBrandTokens({ primaryColor: brand.primaryColor, accentColor: brand.accentColor }),
    [brand.primaryColor, brand.accentColor]
  );

  const visibleToasts = useMemo(
    () => items.filter((i) => i.mode === 'toast' && i.visible),
    [items]
  );

  const elapsedSec = activeOverlay
    ? Math.max(0, (nowTick - activeOverlay.startedAt) / 1000).toFixed(1)
    : '0.0';

  return (
    <ActionFeedbackContext.Provider value={value}>
      {children}

      {/* Tier 2: Branded Processing Overlay for Heavy Jobs */}
      {activeOverlay && (
        <div
          role="status"
          aria-live="polite"
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
        >
          <div
            className="relative w-full max-w-md rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border shadow-2xl p-6 space-y-5"
            style={{ borderColor: `${tokens.primary}55` }}
          >
            <div className="flex items-center gap-4">
              {/* Branded Logo / Monogram Pulse + Spinner */}
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl border-2 border-transparent animate-spin"
                  style={{
                    borderTopColor: tokens.primary,
                    borderInlineEndColor: tokens.accent,
                  }}
                />
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden shadow-inner animate-pulse border"
                  style={{
                    backgroundColor: hasLogo ? '#ffffff' : tokens.primary,
                    color: tokens.onPrimary,
                    borderColor: `${tokens.primary}66`,
                  }}
                >
                  {hasLogo ? (
                    <img
                      src={brand.logoUrl}
                      alt={brandName}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-xs font-extrabold font-mono-tabular tracking-tight">
                      {monogram}
                    </span>
                  )}
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div
                  className="flex items-center gap-1.5 text-[11px] font-bold"
                  style={{ color: tokens.primary }}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span className="truncate">{brandName}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-50 leading-snug">
                  {isAr ? activeOverlay.labelAr : activeOverlay.labelEn}
                </h3>
                {(activeOverlay.stepEn || activeOverlay.stepAr || activeOverlay.detailEn || activeOverlay.detailAr) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isAr
                      ? activeOverlay.stepAr || activeOverlay.detailAr || activeOverlay.stepEn || activeOverlay.detailEn
                      : activeOverlay.stepEn || activeOverlay.detailEn || activeOverlay.stepAr || activeOverlay.detailAr}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full animate-pulse transition-all duration-300"
                  style={{
                    width: '72%',
                    background: `linear-gradient(90deg, ${tokens.primary}, ${tokens.accent})`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                <span>{isAr ? 'جاري التنفيذ الآمن...' : 'Processing securely...'}</span>
                <span dir="ltr">{elapsedSec}s</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tier 1: Non-Blocking Branded Toast Stack */}
      {visibleToasts.length > 0 && (
        <div
          aria-live="polite"
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed bottom-4 end-4 z-[80] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none no-print"
        >
          {visibleToasts.map((toast) => {
            const isLoading = toast.kind === 'loading';
            const isSuccess = toast.kind === 'success';
            const isError = toast.kind === 'error';
            const accentBorder = isError
              ? '#e11d48'
              : isSuccess
              ? '#10b981'
              : tokens.primary;

            return (
              <div
                key={toast.id}
                role={isError ? 'alert' : 'status'}
                className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border shadow-xl px-3.5 py-3 flex items-start gap-3 transition-all"
                style={{
                  borderColor: `${accentBorder}55`,
                  borderInlineStartWidth: '4px',
                  borderInlineStartColor: accentBorder,
                }}
              >
                {/* Brand avatar / icon */}
                <div
                  className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center overflow-hidden border"
                  style={{
                    backgroundColor: isError
                      ? 'rgba(225, 29, 72, 0.12)'
                      : isSuccess
                      ? 'rgba(16, 185, 129, 0.12)'
                      : hasLogo
                      ? '#ffffff'
                      : tokens.primarySoft,
                    borderColor: `${accentBorder}44`,
                    color: isError ? '#e11d48' : isSuccess ? '#10b981' : tokens.primary,
                  }}
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isSuccess ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : isError ? (
                    <AlertCircle className="w-4 h-4" />
                  ) : hasLogo ? (
                    <img src={brand.logoUrl} alt={brandName} className="w-full h-full object-contain p-0.5" />
                  ) : (
                    <Info className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                      {brandName}
                    </span>
                    {!isLoading && (
                      <button
                        type="button"
                        onClick={() => dismiss(toast.id)}
                        aria-label={isAr ? 'إغلاق' : 'Dismiss'}
                        className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {isAr ? toast.labelAr : toast.labelEn}
                  </p>
                  {isError && toast.onRetry && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          dismiss(toast.id);
                          toast.onRetry?.();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg btn-brand-primary"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ActionFeedbackContext.Provider>
  );
};

export function useActionFeedback(): ActionFeedbackContextValue {
  return useContext(ActionFeedbackContext);
}

export function useSyncActionFeedbackBrand(brand: EempBrandSettings, uiLang: UiLanguage): void {
  const { setBrandRuntime } = useActionFeedback();
  useEffect(() => {
    setBrandRuntime(
      {
        displayNameEn: brand.brandNameEn || 'EEMP',
        displayNameAr: brand.brandNameAr || brand.brandNameEn || 'EEMP',
        shortCode: brand.shortCode || 'EE',
        logoUrl: brand.logoStyle === 'custom_image' ? brand.customLogoDataUrl || '' : brand.customLogoDataUrl || '',
        primaryColor: brand.primaryColorHex || '#f59e0b',
        accentColor: brand.secondaryColorHex || '#0e0d0b',
      },
      uiLang
    );
  }, [
    setBrandRuntime,
    brand.brandNameEn,
    brand.brandNameAr,
    brand.shortCode,
    brand.logoStyle,
    brand.customLogoDataUrl,
    brand.primaryColorHex,
    brand.secondaryColorHex,
    uiLang,
  ]);
}
