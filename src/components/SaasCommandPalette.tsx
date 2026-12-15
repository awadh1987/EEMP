import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Globe,
  Languages,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type { UiLanguage } from '../i18n/uiStrings';

export interface CommandNavTarget {
  id: string;
  label: string;
  section: string;
  keywords?: string;
}

interface SaasCommandPaletteProps {
  isOpen: boolean;
  uiLang: UiLanguage;
  productions: ProductionProfile[];
  selectedSlug: string;
  navTargets: CommandNavTarget[];
  onClose: () => void;
  onNavigate: (viewId: string) => void;
  onSelectProduction: (prod: ProductionProfile) => void;
  onToggleLanguage: () => void;
  onAddProduction: () => void;
}

export const SaasCommandPalette: React.FC<SaasCommandPaletteProps> = ({
  isOpen,
  uiLang,
  productions,
  selectedSlug,
  navTargets,
  onClose,
  onNavigate,
  onSelectProduction,
  onToggleLanguage,
  onAddProduction,
}) => {
  const isAr = uiLang === 'ar';
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const q = query.trim().toLowerCase();

  const filteredNav = useMemo(
    () =>
      navTargets.filter((item) =>
        q
          ? item.label.toLowerCase().includes(q) ||
            item.section.toLowerCase().includes(q) ||
            (item.keywords || '').toLowerCase().includes(q)
          : true
      ),
    [navTargets, q]
  );

  const filteredTenants = useMemo(
    () =>
      productions.filter((p) =>
        q
          ? p.nameEn.toLowerCase().includes(q) ||
            p.nameAr.toLowerCase().includes(q) ||
            p.slug.toLowerCase().includes(q) ||
            p.url.toLowerCase().includes(q)
          : true
      ),
    [productions, q]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'البحث السريع والأوامر' : 'Quick Command Search'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث عن استوديو، منشأة، مولد جرافيك، أو إجراء...'
                : 'Jump to studio, switch tenant, open Graphic Generator...'
            }
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {/* Quick Actions */}
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isAr ? 'إجراءات سريعة' : 'Quick Actions'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onNavigate('concierge');
                  onClose();
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors text-start"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  <span className="truncate">
                    {isAr ? 'خدمة العملاء الذكية والمرشد' : 'AI Customer Service & Voice'}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigate('commerce');
                  onClose();
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors text-start"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Plus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  <span className="truncate">
                    {isAr ? 'التسجيل الذاتي والدفع (SaaS / مشروع)' : 'Self-Register & Checkout'}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigate('graphics');
                  onClose();
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors text-start"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  <span className="truncate">
                    {isAr ? 'فتح مولد الجرافيك' : 'Launch Graphic Generator'}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onAddProduction();
                  onClose();
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors text-start"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Plus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  <span className="truncate">
                    {isAr ? 'إضافة منشأة جديدة' : 'Provision New Tenant'}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleLanguage();
                  onClose();
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors text-start sm:col-span-2"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Languages className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  <span>
                    {isAr ? 'التبديل إلى الواجهة الإنجليزية (LTR)' : 'Switch UI to Arabic (RTL)'}
                  </span>
                </span>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {isAr ? 'EN' : 'AR'}
                </span>
              </button>
            </div>
          </div>

          {/* Workspaces & Modules */}
          {filteredNav.length > 0 && (
            <div className="space-y-1">
              <p className="px-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'الاستوديوهات والوحدات' : 'Studios & Modules'}
              </p>
              <div className="space-y-0.5">
                {filteredNav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-xs rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-start"
                  >
                    <span className="font-medium truncate">{item.label}</span>
                    <span className="text-[11px] text-slate-400 shrink-0">{item.section}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Switch Active Tenant */}
          {filteredTenants.length > 0 && (
            <div className="space-y-1">
              <p className="px-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isAr ? 'التبديل بين المنشآت' : 'Switch Active Tenant'}
              </p>
              <div className="space-y-0.5">
                {filteredTenants.map((prod) => {
                  const active = prod.slug === selectedSlug;
                  const host = prod.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                  return (
                    <button
                      key={prod.slug}
                      type="button"
                      onClick={() => {
                        onSelectProduction(prod);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-xs rounded-lg transition-colors text-start ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100 font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{isAr ? prod.nameAr : prod.nameEn}</span>
                      </span>
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-slate-400 shrink-0"
                      >
                        <Globe className="w-3 h-3" />
                        <span>{host}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>{isAr ? 'اضغط ESC للإغلاق' : 'Press ESC to close'}</span>
          <span className="font-mono-tabular">EEMP Multi-Tenant SaaS</span>
        </div>
      </div>
    </div>
  );
};
