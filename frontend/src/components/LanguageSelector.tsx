'use client';

import { useId } from 'react';
import { motion } from 'framer-motion';
import { Languages, Loader2 } from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  normalizeQuestionLanguage,
  type SupportedLanguageCode,
} from '@/utils/i18n';
import { useLanguage } from '@/contexts/LanguageContext';

interface LanguageSelectorProps {
  value?: SupportedLanguageCode;
  onChange?: (code: SupportedLanguageCode) => void;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  ariaLabel?: string;
}

/**
 * Animated English ⇄ Hindi segmented toggle strictly for Quiz / Battle questions.
 */
export function LanguageSelector({
  value,
  onChange,
  compact = false,
  disabled = false,
  loading = false,
  ariaLabel = 'Question language (English or Hindi)',
}: LanguageSelectorProps) {
  const layoutScope = useId();
  const { language, setLanguage, isUpdatingLanguage } = useLanguage();
  const activeValue = normalizeQuestionLanguage(value ?? language);
  const isBusy = loading || isUpdatingLanguage;

  const handleSelect = (nextCode: SupportedLanguageCode) => {
    if (disabled || loading || nextCode === activeValue) return;
    if (onChange) {
      onChange(nextCode);
    } else {
      void setLanguage(nextCode, true);
    }
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-xl bg-white/[0.05] border border-white/10 backdrop-blur-md ${
        compact ? 'p-1' : 'p-1 w-fit'
      } ${disabled ? 'opacity-60' : ''}`}
    >
      <span className="pl-2 pr-1 text-[#C4B5FD] flex items-center" aria-hidden="true">
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Languages className="w-3.5 h-3.5" />
        )}
      </span>

      {SUPPORTED_LANGUAGES.map((lang) => {
        const isActive = activeValue === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            disabled={disabled || loading}
            aria-pressed={isActive}
            onClick={() => handleSelect(lang.code)}
            className={`relative z-10 rounded-lg font-bold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
            } ${isActive ? 'text-white' : 'text-slate-400 hover:text-white'}`}
          >
            {isActive && (
              <motion.span
                layoutId={`q-lang-pill-${layoutScope}`}
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] shadow-[0_0_16px_rgba(145,70,255,0.4)] -z-10"
              />
            )}
            {compact ? lang.shortLabel : lang.name === 'English' ? 'English' : 'हिन्दी (Hindi)'}
          </button>
        );
      })}
    </div>
  );
}
