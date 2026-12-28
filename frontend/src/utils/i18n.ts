export type SupportedLanguageCode = 'en' | 'hi';

export interface LanguageOption {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  shortLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', shortLabel: 'EN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', shortLabel: 'हिन्दी' },
];

export function normalizeQuestionLanguage(code?: string | null): SupportedLanguageCode {
  return code === 'hi' ? 'hi' : 'en';
}

export function isSupportedLanguage(code: string): code is SupportedLanguageCode {
  return code === 'en' || code === 'hi';
}

/**
 * UI chrome stays consistently in English.
 * Language toggling applies strictly to quiz/battle questions, options, explanations, and AI study output.
 */
export function translateUi(
  _language: SupportedLanguageCode,
  key: string,
  fallback?: string,
): string {
  return fallback || key;
}
