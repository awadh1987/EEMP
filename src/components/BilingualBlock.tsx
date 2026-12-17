import React from 'react';
import type { BilingualText, ViewLanguageMode } from '../types/marketing';

interface BilingualBlockProps {
  text?: BilingualText | string | null;
  viewMode: ViewLanguageMode;
  className?: string;
  as?: 'p' | 'h3' | 'h4' | 'div';
  enClassName?: string;
  arClassName?: string;
}

const getLangValue = (val: BilingualText | string | null | undefined, lang: 'en' | 'ar'): string => {
  if (!val) return '';
  if (typeof val === 'string') return val;
  return val[lang] ?? '';
};

export const BilingualBlock: React.FC<BilingualBlockProps> = ({
  text,
  viewMode,
  className = '',
  as = 'p',
  enClassName = '',
  arClassName = '',
}) => {
  const Tag = as;
  const enText = getLangValue(text, 'en');
  const arText = getLangValue(text, 'ar');

  if (viewMode === 'en') {
    return (
      <Tag dir="ltr" className={`${className} ${enClassName}`}>
        {enText}
      </Tag>
    );
  }

  if (viewMode === 'ar') {
    return (
      <Tag dir="rtl" className={`font-arabic ${className} ${arClassName}`}>
        {arText}
      </Tag>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
      <Tag dir="ltr" className={`${className} ${enClassName}`}>
        {enText}
      </Tag>
      <Tag
        dir="rtl"
        className={`font-arabic lg:border-s lg:border-slate-200 dark:lg:border-slate-800 lg:ps-6 ${className} ${arClassName}`}
      >
        {arText}
      </Tag>
    </div>
  );
};
