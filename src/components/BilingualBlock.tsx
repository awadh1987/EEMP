import React from 'react';
import type { BilingualText, ViewLanguageMode } from '../types/marketing';

interface BilingualBlockProps {
  text: BilingualText;
  viewMode: ViewLanguageMode;
  className?: string;
  as?: 'p' | 'h3' | 'h4' | 'div';
  enClassName?: string;
  arClassName?: string;
}

export const BilingualBlock: React.FC<BilingualBlockProps> = ({
  text,
  viewMode,
  className = '',
  as = 'p',
  enClassName = '',
  arClassName = '',
}) => {
  const Tag = as;

  if (viewMode === 'en') {
    return (
      <Tag dir="ltr" className={`${className} ${enClassName}`}>
        {text.en}
      </Tag>
    );
  }

  if (viewMode === 'ar') {
    return (
      <Tag dir="rtl" className={`font-arabic ${className} ${arClassName}`}>
        {text.ar}
      </Tag>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
      <Tag dir="ltr" className={`${className} ${enClassName}`}>
        {text.en}
      </Tag>
      <Tag
        dir="rtl"
        className={`font-arabic lg:border-s lg:border-slate-200 dark:lg:border-slate-800 lg:ps-6 ${className} ${arClassName}`}
      >
        {text.ar}
      </Tag>
    </div>
  );
};
