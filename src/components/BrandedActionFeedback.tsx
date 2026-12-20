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

export type ActionFeedbackMode = 'toast' | 'popup' | 'overlay';
export type ActionFeedbackKind = 'loading' | 'success' | 'error' | 'info';

export type ActionLifecycleKind =
  | 'open_window'
  | 'save'
  | 'close'
  | 'navigate'
  | 'load'
  | 'generate'
  | 'inspect'
  | 'export'
  | 'publish'
  | 'reconcile'
  | 'provision'
  | 'error';

export interface BrandCycleStage {
  cycle: number; // 1..12
  kind: ActionLifecycleKind;
  progressPct: number;
  labelEn: string;
  labelAr: string;
  stepEn: string;
  stepAr: string;
  defaultMode: ActionFeedbackMode;
}

export const BRANDED_12_CYCLE_CATALOG: readonly BrandCycleStage[] = [
  {
    cycle: 1,
    kind: 'open_window',
    progressPct: 8,
    labelEn: 'Opening Workspace Window',
    labelAr: 'فتح نافذة مساحة العمل',
    stepEn: 'Preparing tenant-scoped panel...',
    stepAr: 'تجهيز لوحة المنشأة المعزولة...',
    defaultMode: 'toast',
  },
  {
    cycle: 2,
    kind: 'navigate',
    progressPct: 17,
    labelEn: 'Switching Section',
    labelAr: 'الانتقال بين الأقسام',
    stepEn: 'Syncing active workspace view...',
    stepAr: 'مزامنة القسم النشط في مساحة العمل...',
    defaultMode: 'toast',
  },
  {
    cycle: 3,
    kind: 'load',
    progressPct: 25,
    labelEn: 'Loading Tenant Data',
    labelAr: 'تحميل بيانات المنشأة',
    stepEn: 'Fetching isolated PostgreSQL records...',
    stepAr: 'جلب سجلات قاعدة البيانات المعزولة...',
    defaultMode: 'popup',
  },
  {
    cycle: 4,
    kind: 'inspect',
    progressPct: 33,
    labelEn: 'Inspecting & Auditing',
    labelAr: 'الفحص والتدقيق الذكي',
    stepEn: 'Evaluating live signals & structure...',
    stepAr: 'تحليل المؤشرات الحية وبنية الموقع...',
    defaultMode: 'overlay',
  },
  {
    cycle: 5,
    kind: 'generate',
    progressPct: 42,
    labelEn: 'Generating AI Assets',
    labelAr: 'التوليد بالذكاء الاصطناعي',
    stepEn: 'Composing bilingual strategy & creative assets...',
    stepAr: 'إنتاج المحتوى والأصول الإبداعية ثنائية اللغة...',
    defaultMode: 'overlay',
  },
  {
    cycle: 6,
    kind: 'save',
    progressPct: 50,
    labelEn: 'Saving Changes',
    labelAr: 'حفظ التغييرات',
    stepEn: 'Persisting validated changes safely...',
    stepAr: 'حفظ التعديلات المعتمدة بأمان...',
    defaultMode: 'toast',
  },
  {
    cycle: 7,
    kind: 'reconcile',
    progressPct: 58,
    labelEn: 'Reconciling Ledger & Balances',
    labelAr: 'مطابقة القيود والأرصدة',
    stepEn: 'Verifying double-entry balances & statements...',
    stepAr: 'التحقق من توازن القيود وكشوفات الحساب...',
    defaultMode: 'overlay',
  },
  {
    cycle: 8,
    kind: 'export',
    progressPct: 67,
    labelEn: 'Building Branded Export',
    labelAr: 'تجهيز التصدير الرسمي',
    stepEn: 'Formatting PDF / Excel package with tenant branding...',
    stepAr: 'تنسيق ملفات PDF و Excel بهوية المنشأة...',
    defaultMode: 'overlay',
  },
  {
    cycle: 9,
    kind: 'publish',
    progressPct: 75,
    labelEn: 'Publishing Live Changes',
    labelAr: 'نشر التحديثات المباشرة',
    stepEn: 'Deploying verified storefront & portal updates...',
    stepAr: 'نشر التحديثات المعتمدة على الواجهة والبوابة...',
    defaultMode: 'overlay',
  },
  {
    cycle: 10,
    kind: 'provision',
    progressPct: 83,
    labelEn: 'Provisioning Isolated Workspace',
    labelAr: 'تهيئة مساحة العمل المعزولة',
    stepEn: 'Initializing tenant database, routes & defaults...',
    stepAr: 'إعداد قاعدة بيانات المنشأة والروابط والإعدادات...',
    defaultMode: 'overlay',
  },
  {
    cycle: 11,
    kind: 'close',
    progressPct: 92,
    labelEn: 'Closing Window',
    labelAr: 'إغلاق النافذة',
    stepEn: 'Returning to active workspace...',
    stepAr: 'العودة إلى مساحة العمل النشطة...',
    defaultMode: 'toast',
  },
  {
    cycle: 12,
    kind: 'error',
    progressPct: 100,
    labelEn: 'Action Attention Required',
    labelAr: 'تنبيه يتطلب المتابعة',
    stepEn: 'Please review the message or retry.',
    stepAr: 'يرجى مراجعة التفاصيل أو إعادة المحاولة.',
    defaultMode: 'toast',
  },
] as const;

export function getCycleStage(cycleOrKind: number | ActionLifecycleKind): BrandCycleStage {
  if (typeof cycleOrKind === 'number') {
    const clamped = Math.min(12, Math.max(1, Math.round(cycleOrKind)));
    return BRANDED_12_CYCLE_CATALOG[clamped - 1];
  }
  return (
    BRANDED_12_CYCLE_CATALOG.find((s) => s.kind === cycleOrKind) ||
    BRANDED_12_CYCLE_CATALOG[2]
  );
}

export interface ShowLoadingOptions {
  mode?: ActionFeedbackMode;
  actionKind?: ActionLifecycleKind;
  cycleIndex?: number; // 1..12
  progressPct?: number;
  detailEn?: string;
  detailAr?: string;
  stepEn?: string;
  stepAr?: string;
  antiFlickerMs?: number;
  debounceKey?: string;
  onCancel?: () => void;
}

export interface TriggerLifecycleOptions {
  labelEn?: string;
  labelAr?: string;
  detailEn?: string;
  detailAr?: string;
  mode?: ActionFeedbackMode;
  cycleIndex?: number;
  antiFlickerMs?: number;
  autoDismissMs?: number;
  debounceKey?: string;
  onCancel?: () => void;
}

export interface WithFeedbackOptions {
  loadingEn: string;
  loadingAr: string;
  successEn?: string;
  successAr?: string;
  errorEn?: string;
  errorAr?: string;
  mode?: ActionFeedbackMode;
  actionKind?: ActionLifecycleKind;
  cycleIndex?: number;
  detailEn?: string;
  detailAr?: string;
  onRetry?: () => void;
  onCancel?: () => void;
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
  actionKind?: ActionLifecycleKind;
  cycleIndex: number;
  progressPct: number;
  labelEn: string;
  labelAr: string;
  detailEn?: string;
  detailAr?: string;
  stepEn?: string;
  stepAr?: string;
  visible: boolean;
  startedAt: number;
  debounceKey?: string;
  onRetry?: () => void;
  onCancel?: () => void;
}

export interface UpdateStepFn {
  (id: string, stepEn: string, stepAr: string): void;
  (id: string, cycleIndex: number, stepEn?: string, stepAr?: string): void;
}

export interface ActionFeedbackContextValue {
  showLoading: (labelEn: string, labelAr: string, opts?: ShowLoadingOptions) => string;
  triggerLifecycle: (kind: ActionLifecycleKind, opts?: TriggerLifecycleOptions) => string;
  updateStep: UpdateStepFn;
  withFeedback: <T>(fn: () => Promise<T>, opts: WithFeedbackOptions) => Promise<T>;
  showSuccess: (msgEn: string, msgAr: string, opts?: { actionKind?: ActionLifecycleKind; debounceKey?: string }) => string;
  showError: (msgEn: string, msgAr: string, onRetry?: () => void) => string;
  showInfo: (msgEn: string, msgAr: string, opts?: { actionKind?: ActionLifecycleKind; debounceKey?: string; autoDismissMs?: number }) => string;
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

const NOOP_UPDATE_STEP: UpdateStepFn = (() => {}) as UpdateStepFn;

const NOOP_CONTEXT: ActionFeedbackContextValue = {
  showLoading: () => '',
  triggerLifecycle: () => '',
  updateStep: NOOP_UPDATE_STEP,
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
  const dismissTimersRef = useRef<Map<string, number>>(new Map());

  const clearTimersFor = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    const d = dismissTimersRef.current.get(id);
    if (d !== undefined) {
      window.clearTimeout(d);
      dismissTimersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      if (!id) return;
      clearTimersFor(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimersFor]
  );

  const dismissAllOverlays = useCallback(() => {
    setItems((prev) => {
      for (const item of prev) {
        if (item.mode === 'overlay' || item.mode === 'popup') {
          clearTimersFor(item.id);
        }
      }
      return prev.filter((item) => item.mode !== 'overlay' && item.mode !== 'popup');
    });
  }, [clearTimersFor]);

  // Automatically dismiss processing overlays & popups whenever HTTP 402 opens BillingPaymentModal
  useEffect(() => {
    const onBilling402 = () => {
      dismissAllOverlays();
    };
    window.addEventListener('eemp:billing-402', onBilling402);
    return () => window.removeEventListener('eemp:billing-402', onBilling402);
  }, [dismissAllOverlays]);

  const activeOverlay = useMemo(
    () => items.find((i) => i.mode === 'overlay' && i.visible) || null,
    [items]
  );

  const activePopup = useMemo(
    () => items.find((i) => i.mode === 'popup' && i.visible) || null,
    [items]
  );

  const activeTimedCardId = activeOverlay?.id || activePopup?.id || null;

  // Elapsed timer tick while any visible popup or overlay is active
  useEffect(() => {
    if (!activeTimedCardId) return;
    setNowTick(Date.now());
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [activeTimedCardId]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current.clear();
      dismissTimersRef.current.forEach((t) => window.clearTimeout(t));
      dismissTimersRef.current.clear();
    };
  }, []);

  const showLoading = useCallback(
    (labelEn: string, labelAr: string, opts?: ShowLoadingOptions): string => {
      const id = makeFeedbackId();
      const stage = opts?.cycleIndex
        ? getCycleStage(opts.cycleIndex)
        : opts?.actionKind
        ? getCycleStage(opts.actionKind)
        : getCycleStage('load');
      const mode: ActionFeedbackMode = opts?.mode || (opts?.actionKind ? stage.defaultMode : 'toast');
      const delayMs = opts?.antiFlickerMs ?? 150;
      const item: FeedbackItem = {
        id,
        kind: 'loading',
        mode,
        actionKind: opts?.actionKind || stage.kind,
        cycleIndex: opts?.cycleIndex ? Math.min(12, Math.max(1, Math.round(opts.cycleIndex))) : stage.cycle,
        progressPct: opts?.progressPct ?? stage.progressPct,
        labelEn,
        labelAr,
        detailEn: opts?.detailEn,
        detailAr: opts?.detailAr,
        stepEn: opts?.stepEn || stage.stepEn,
        stepAr: opts?.stepAr || stage.stepAr,
        visible: delayMs <= 0,
        startedAt: Date.now(),
        debounceKey: opts?.debounceKey,
        onCancel: opts?.onCancel,
      };
      setItems((prev) => {
        // Cancel stale items with same debounceKey or same blocking tier
        const filtered = prev.filter((p) => {
          if (opts?.debounceKey && p.debounceKey === opts.debounceKey) {
            clearTimersFor(p.id);
            return false;
          }
          if (mode === 'overlay' && p.mode === 'overlay') {
            clearTimersFor(p.id);
            return false;
          }
          if (mode === 'popup' && p.mode === 'popup') {
            clearTimersFor(p.id);
            return false;
          }
          return true;
        });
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
    [clearTimersFor]
  );

  const triggerLifecycle = useCallback(
    (kind: ActionLifecycleKind, opts?: TriggerLifecycleOptions): string => {
      const stage = opts?.cycleIndex ? getCycleStage(opts.cycleIndex) : getCycleStage(kind);
      const mode: ActionFeedbackMode = opts?.mode || stage.defaultMode;
      const debounceKey = opts?.debounceKey || `lifecycle:${kind}`;
      const delayMs = opts?.antiFlickerMs ?? (mode === 'toast' ? 150 : 120);
      const autoDismissMs =
        opts?.autoDismissMs ??
        (mode === 'toast' ? (kind === 'close' || kind === 'navigate' ? 1850 : 2300) : 0);

      const id = makeFeedbackId();
      const item: FeedbackItem = {
        id,
        kind: kind === 'error' ? 'error' : mode === 'toast' ? 'info' : 'loading',
        mode,
        actionKind: kind,
        cycleIndex: stage.cycle,
        progressPct: stage.progressPct,
        labelEn: opts?.labelEn || stage.labelEn,
        labelAr: opts?.labelAr || stage.labelAr,
        detailEn: opts?.detailEn || stage.stepEn,
        detailAr: opts?.detailAr || stage.stepAr,
        stepEn: opts?.detailEn || stage.stepEn,
        stepAr: opts?.detailAr || stage.stepAr,
        visible: delayMs <= 0,
        startedAt: Date.now(),
        debounceKey,
        onCancel: opts?.onCancel,
      };

      setItems((prev) => {
        const filtered = prev.filter((p) => {
          if (p.debounceKey === debounceKey) {
            clearTimersFor(p.id);
            return false;
          }
          if (mode === 'overlay' && p.mode === 'overlay') {
            clearTimersFor(p.id);
            return false;
          }
          if (mode === 'popup' && p.mode === 'popup') {
            clearTimersFor(p.id);
            return false;
          }
          return true;
        });
        return [...filtered.slice(-3), item];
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

      if (autoDismissMs > 0) {
        const dt = window.setTimeout(() => {
          dismiss(id);
        }, delayMs + autoDismissMs);
        dismissTimersRef.current.set(id, dt);
      }

      return id;
    },
    [clearTimersFor, dismiss]
  );

  const updateStep: UpdateStepFn = useCallback(
    (
      id: string,
      cycleOrStepEn: number | string,
      stepEnOrAr?: string,
      maybeStepAr?: string
    ) => {
      if (!id) return;
      if (typeof cycleOrStepEn === 'number') {
        const stage = getCycleStage(cycleOrStepEn);
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  cycleIndex: stage.cycle,
                  progressPct: stage.progressPct,
                  actionKind: stage.kind,
                  stepEn: stepEnOrAr || stage.stepEn,
                  stepAr: maybeStepAr || stage.stepAr,
                }
              : entry
          )
        );
      } else {
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  stepEn: cycleOrStepEn,
                  stepAr: stepEnOrAr || cycleOrStepEn,
                }
              : entry
          )
        );
      }
    },
    []
  ) as UpdateStepFn;

  const showSuccess = useCallback(
    (
      msgEn: string,
      msgAr: string,
      opts?: { actionKind?: ActionLifecycleKind; debounceKey?: string }
    ): string => {
      const id = makeFeedbackId();
      const stage = getCycleStage(opts?.actionKind || 'save');
      const item: FeedbackItem = {
        id,
        kind: 'success',
        mode: 'toast',
        actionKind: opts?.actionKind || 'save',
        cycleIndex: stage.cycle,
        progressPct: 100,
        labelEn: msgEn,
        labelAr: msgAr,
        visible: true,
        startedAt: Date.now(),
        debounceKey: opts?.debounceKey,
      };
      setItems((prev) => {
        const deduped = opts?.debounceKey
          ? prev.filter((p) => {
              if (p.debounceKey === opts.debounceKey) {
                clearTimersFor(p.id);
                return false;
              }
              return true;
            })
          : prev;
        return [
          ...deduped.filter((p) => p.mode !== 'toast' || p.kind === 'error').slice(-3),
          ...deduped.filter((p) => p.mode === 'toast' && p.kind !== 'error').slice(-2),
          item,
        ];
      });
      const t = window.setTimeout(() => {
        dismiss(id);
      }, 2400);
      dismissTimersRef.current.set(id, t);
      return id;
    },
    [clearTimersFor, dismiss]
  );

  const showInfo = useCallback(
    (
      msgEn: string,
      msgAr: string,
      opts?: { actionKind?: ActionLifecycleKind; debounceKey?: string; autoDismissMs?: number }
    ): string => {
      const id = makeFeedbackId();
      const stage = getCycleStage(opts?.actionKind || 'navigate');
      const item: FeedbackItem = {
        id,
        kind: 'info',
        mode: 'toast',
        actionKind: opts?.actionKind || 'navigate',
        cycleIndex: stage.cycle,
        progressPct: stage.progressPct,
        labelEn: msgEn,
        labelAr: msgAr,
        visible: true,
        startedAt: Date.now(),
        debounceKey: opts?.debounceKey,
      };
      setItems((prev) => {
        const deduped = opts?.debounceKey
          ? prev.filter((p) => {
              if (p.debounceKey === opts.debounceKey) {
                clearTimersFor(p.id);
                return false;
              }
              return true;
            })
          : prev;
        return [...deduped.slice(-4), item];
      });
      const t = window.setTimeout(() => {
        dismiss(id);
      }, opts?.autoDismissMs ?? 2200);
      dismissTimersRef.current.set(id, t);
      return id;
    },
    [clearTimersFor, dismiss]
  );

  const showError = useCallback(
    (msgEn: string, msgAr: string, onRetry?: () => void): string => {
      const id = makeFeedbackId();
      const stage = getCycleStage('error');
      const item: FeedbackItem = {
        id,
        kind: 'error',
        mode: 'toast',
        actionKind: 'error',
        cycleIndex: stage.cycle,
        progressPct: 100,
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
        mode: opts.mode || (opts.actionKind ? getCycleStage(opts.actionKind).defaultMode : 'toast'),
        actionKind: opts.actionKind,
        cycleIndex: opts.cycleIndex,
        detailEn: opts.detailEn,
        detailAr: opts.detailAr,
        onCancel: opts.onCancel,
      });
      try {
        const result = await fn();
        dismiss(loadId);
        if (opts.successEn || opts.successAr) {
          showSuccess(
            opts.successEn || opts.successAr || 'Done',
            opts.successAr || opts.successEn || 'تم بنجاح',
            { actionKind: opts.actionKind || 'save' }
          );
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
      triggerLifecycle,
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
      triggerLifecycle,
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
  const brandName = isAr
    ? brand.displayNameAr || brand.displayNameEn
    : brand.displayNameEn || brand.displayNameAr;
  const monogram = (
    brand.shortCode ||
    brandName.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) ||
    'EE'
  ).toUpperCase();
  const hasLogo = Boolean(brand.logoUrl && isSafeImageDataUrl(brand.logoUrl));
  const tokens = useMemo(
    () => computeBrandTokens({ primaryColor: brand.primaryColor, accentColor: brand.accentColor }),
    [brand.primaryColor, brand.accentColor]
  );

  const visibleToasts = useMemo(
    () => items.filter((i) => i.mode === 'toast' && i.visible),
    [items]
  );

  const render12CycleCard = (card: FeedbackItem, isOverlay: boolean) => {
    const elapsedSec = Math.max(0, (nowTick - card.startedAt) / 1000).toFixed(1);
    const activeCycle = Math.min(12, Math.max(1, card.cycleIndex || 1));
    const progressPct = Math.min(100, Math.max(8, card.progressPct || Math.round((activeCycle / 12) * 100)));

    return (
      <div
        className="relative w-full max-w-md rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border shadow-2xl p-6 space-y-4 pointer-events-auto"
        style={{
          borderColor: `var(--brand-primary, ${tokens.primary})`,
          boxShadow: `0 20px 50px -15px ${tokens.primary}33`,
        }}
      >
        <div className="flex items-start gap-4">
          {/* Tenant Brand Logo / Monogram Pulse + Spinner */}
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-2xl border-2 border-transparent animate-spin"
              style={{
                borderTopColor: `var(--brand-primary, ${tokens.primary})`,
                borderInlineEndColor: `var(--brand-accent, ${tokens.accent})`,
              }}
            />
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden shadow-inner animate-pulse border"
              style={{
                backgroundColor: hasLogo ? '#ffffff' : `var(--brand-primary, ${tokens.primary})`,
                color: `var(--brand-on-primary, ${tokens.onPrimary})`,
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
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-1.5 text-[11px] font-bold min-w-0"
                style={{ color: `var(--brand-primary, ${tokens.primary})` }}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="truncate">{brandName}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono-tabular"
                  style={{
                    backgroundColor: tokens.primarySoft,
                    color: `var(--brand-primary, ${tokens.primary})`,
                  }}
                >
                  {activeCycle} / 12
                </span>
                {!isOverlay && (
                  <button
                    type="button"
                    onClick={() => {
                      card.onCancel?.();
                      dismiss(card.id);
                    }}
                    aria-label={isAr ? 'إغلاق' : 'Dismiss'}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50 leading-snug">
              {isAr ? card.labelAr : card.labelEn}
            </h3>
            {(card.stepEn || card.stepAr || card.detailEn || card.detailAr) && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr
                  ? card.stepAr || card.detailAr || card.stepEn || card.detailEn
                  : card.stepEn || card.detailEn || card.stepAr || card.detailAr}
              </p>
            )}
          </div>
        </div>

        {/* 12-Cycle Micro-Segments + Progress Bar */}
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-1" aria-hidden="true">
            {BRANDED_12_CYCLE_CATALOG.map((stage) => {
              const reached = stage.cycle <= activeCycle;
              const isCurrent = stage.cycle === activeCycle;
              return (
                <span
                  key={stage.cycle}
                  className={`h-1 rounded-full transition-all duration-300 ${
                    isCurrent ? 'animate-pulse' : ''
                  }`}
                  style={{
                    backgroundColor: reached
                      ? `var(--brand-primary, ${tokens.primary})`
                      : 'rgba(148, 163, 184, 0.3)',
                  }}
                />
              );
            })}
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, var(--brand-primary, ${tokens.primary}), var(--brand-accent, ${tokens.accent}))`,
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            <span>
              {isAr
                ? `المرحلة ${activeCycle} من 12 (${progressPct}%)`
                : `Stage ${activeCycle} of 12 (${progressPct}%)`}
            </span>
            <div className="flex items-center gap-2.5">
              <span dir="ltr">{elapsedSec}s</span>
              {(!isOverlay || card.onCancel) && (
                <button
                  type="button"
                  onClick={() => {
                    card.onCancel?.();
                    dismiss(card.id);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline"
                >
                  {isAr ? 'إلغاء' : 'Dismiss'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <ActionFeedbackContext.Provider value={value}>
      {children}

      {/* Tier 3: Full-Screen Branded Lock Overlay for Heavy Multi-Step Jobs */}
      {activeOverlay && (
        <div
          role="status"
          aria-live="polite"
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
        >
          {render12CycleCard(activeOverlay, true)}
        </div>
      )}

      {/* Tier 2: Mid-Screen Non-Blocking Branded 12-Cycle Processing Popup */}
      {!activeOverlay && activePopup && (
        <div
          role="status"
          aria-live="polite"
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[82] flex items-center justify-center p-4 pointer-events-none no-print"
        >
          {render12CycleCard(activePopup, false)}
        </div>
      )}

      {/* Tier 1: Compact Non-Blocking Branded Toast Stack */}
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
                    color: isError ? '#e11d48' : isSuccess ? '#10b981' : `var(--brand-primary, ${tokens.primary})`,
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
                      {brandName} · {toast.cycleIndex}/12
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
