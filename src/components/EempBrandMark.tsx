import React from 'react';
import type { EempBrandSettings } from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import { isSafeImageDataUrl } from '../utils/imageUpload';

interface EempBrandMarkProps {
  brand: EempBrandSettings;
  uiLang: UiLanguage;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  iconOnly?: boolean;
}

export const EempBrandMark: React.FC<EempBrandMarkProps> = ({
  brand,
  uiLang,
  size = 'md',
  showTagline = false,
  iconOnly = false,
}) => {
  const isAr = uiLang === 'ar';
  const name = isAr ? brand.brandNameAr : brand.brandNameEn;
  const tagline = isAr ? brand.taglineAr : brand.taglineEn;
  const primaryHex =
    brand.primaryColorHex && brand.primaryColorHex !== '#0f766e'
      ? brand.primaryColorHex
      : '#f59e0b';
  const secondaryHex =
    brand.secondaryColorHex && brand.secondaryColorHex !== '#0f172a'
      ? brand.secondaryColorHex
      : '#0e0d0b';

  const boxSize =
    size === 'sm' ? 'w-9 h-9 rounded-xl' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';
  const titleSize =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-[15px]';

  const isEempDefaultMark =
    !brand.shortCode || brand.shortCode.trim().toUpperCase() === 'EEMP';
  const agencyMonogram = (
    brand.shortCode ||
    brand.brandNameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) ||
    'AG'
  )
    .trim()
    .slice(0, 3)
    .toUpperCase();

  const hasUploadedLogo = isSafeImageDataUrl(brand.customLogoDataUrl);

  return (
    <div className="group inline-flex items-center gap-2.5 min-w-0">
      <div
        className={`${boxSize} eemp-logo-luminous shrink-0 overflow-hidden flex items-center justify-center shadow-sm ${
          hasUploadedLogo
            ? 'bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80'
            : 'border border-amber-500/75'
        }`}
        style={{
          backgroundColor: hasUploadedLogo
            ? undefined
            : isEempDefaultMark
            ? secondaryHex
            : primaryHex,
        }}
      >
        {hasUploadedLogo ? (
          <img
            src={brand.customLogoDataUrl}
            alt={name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain p-0.5"
          />
        ) : isEempDefaultMark ? (
          <svg
            viewBox="0 0 64 64"
            className="w-7 h-7 transition-transform duration-200 group-hover:scale-105"
            aria-hidden="true"
          >
            <path
              d="M15 19h18M15 32h13M15 45h18M15 19v26"
              fill="none"
              stroke="#f5f2eb"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M35 45l14-26M40 19h9v9"
              fill="none"
              stroke={primaryHex}
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="49" cy="44" r="3.2" fill={primaryHex} />
          </svg>
        ) : (
          <span className="font-mono-tabular text-xs font-extrabold tracking-wide text-white">
            {agencyMonogram}
          </span>
        )}
      </div>

      {!iconOnly && (
        <div className="min-w-0 leading-tight">
          <span
            className={`block font-display font-bold tracking-tight text-slate-900 dark:text-[#f5f2eb] truncate whitespace-nowrap ${titleSize}`}
          >
            {name}
          </span>
          {showTagline && tagline && (
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
