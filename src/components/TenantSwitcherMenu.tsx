import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type { TenantBrandIdentity } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import { getBrandPaletteColors } from '../utils/brandDocExport';

interface TenantSwitcherMenuProps {
  productions: ProductionProfile[];
  selectedProduction: ProductionProfile;
  brandsBySlug: Record<string, TenantBrandIdentity>;
  graphicsCountsBySlug: Record<string, number>;
  planCountsBySlug: Record<string, number>;
  uiLang: UiLanguage;
  collapsed?: boolean;
  onSelectProduction: (prod: ProductionProfile) => void;
  onAddProduction: () => void;
}

export const TenantSwitcherMenu: React.FC<TenantSwitcherMenuProps> = ({
  productions,
  selectedProduction,
  brandsBySlug,
  graphicsCountsBySlug,
  planCountsBySlug,
  uiLang,
  collapsed = false,
  onSelectProduction,
  onAddProduction,
}) => {
  const isAr = uiLang === 'ar';
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const activeBrand = brandsBySlug[selectedProduction.slug];
  const activeColor = activeBrand ? getBrandPaletteColors(activeBrand).primary : '#0f766e';
  const activeMonogram = selectedProduction.nameEn
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();
  const activeHost = selectedProduction.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
        className={`w-full flex items-center ${
          collapsed ? 'justify-center p-2' : 'justify-between gap-2.5 px-2.5 py-2'
        } rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-start`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-md text-white font-mono-tabular text-[11px] font-bold inline-flex items-center justify-center shrink-0"
            style={{ backgroundColor: activeColor }}
          >
            {activeMonogram}
          </span>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
              </p>
              <p
                dir="ltr"
                className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate"
              >
                {activeHost}
              </p>
            </div>
          )}
        </div>
        {!collapsed && (
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {open && (
        <div className="absolute start-0 top-full mt-1.5 w-[264px] z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-1.5 space-y-1">
          <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold">
              {isAr ? 'مساحات المنشآت' : 'Agency Workspaces'}
            </span>
            <span className="font-mono-tabular">{productions.length}</span>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {productions.map((prod) => {
              const selected = prod.slug === selectedProduction.slug;
              const brand = brandsBySlug[prod.slug];
              const color = brand ? getBrandPaletteColors(brand).primary : '#334155';
              const mono = prod.nameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase();
              const host = prod.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
              const plans = planCountsBySlug[prod.slug] || 0;
              const gfx = graphicsCountsBySlug[prod.slug] || 0;
              return (
                <button
                  key={prod.slug}
                  type="button"
                  onClick={() => {
                    onSelectProduction(prod);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-start transition-colors ${
                    selected
                      ? 'bg-teal-50/90 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-6 h-6 rounded text-white font-mono-tabular text-[10px] font-bold inline-flex items-center justify-center shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      {mono}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {isAr ? prod.nameAr : prod.nameEn}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                        {host} · {plans}p · {gfx}g
                      </p>
                    </div>
                  </div>
                  {selected && (
                    <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onAddProduction();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة منشأة / عميل منصة جديد' : 'Provision New Workspace'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
