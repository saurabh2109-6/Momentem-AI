'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api } from '@/utils/api';
import {
  normalizeQuestionLanguage,
  translateUi,
  type SupportedLanguageCode,
} from '@/utils/i18n';

interface LanguageContextValue {
  /** Default language strictly for Quiz / Battle questions & AI explanations ('en' | 'hi'). */
  language: SupportedLanguageCode;
  setLanguage: (code: SupportedLanguageCode, persistBackend?: boolean) => Promise<void>;
  t: (key: string, fallback?: string) => string;
  isUpdatingLanguage: boolean;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: async () => {},
  t: (key, fallback) => fallback || key,
  isUpdatingLanguage: false,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SupportedLanguageCode>('en');
  const [isUpdatingLanguage, setIsUpdatingLanguage] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = localStorage.getItem('momentum_language');
      const normalized = normalizeQuestionLanguage(saved);
      setLanguageState(normalized);
      if (saved !== normalized) {
        localStorage.setItem('momentum_language', normalized);
      }
      // Keep UI chrome language strictly English
      document.documentElement.lang = 'en';
    }, 0);

    const token = localStorage.getItem('momentum_token');
    if (token) {
      api
        .get('/profile/me')
        .then((res) => {
          const normalized = normalizeQuestionLanguage(res.data?.preferredLanguage);
          setLanguageState(normalized);
          localStorage.setItem('momentum_language', normalized);
          document.documentElement.lang = 'en';
        })
        .catch(() => {
          // Ignore unauthenticated/network errors
        });
    }

    return () => clearTimeout(timer);
  }, []);

  const setLanguage = useCallback(
    async (code: SupportedLanguageCode, persistBackend = true) => {
      const normalized = normalizeQuestionLanguage(code);
      setLanguageState(normalized);
      if (typeof window !== 'undefined') {
        localStorage.setItem('momentum_language', normalized);
        document.documentElement.lang = 'en';
      }

      if (
        persistBackend &&
        typeof window !== 'undefined' &&
        localStorage.getItem('momentum_token')
      ) {
        setIsUpdatingLanguage(true);
        try {
          await api.patch('/profile/me', { preferredLanguage: normalized });
        } catch {
          // Keep local preference even if profile patch fails transiently
        } finally {
          setIsUpdatingLanguage(false);
        }
      }
    },
    [],
  );

  const t = useCallback(
    (key: string, fallback?: string) => translateUi(language, key, fallback),
    [language],
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, isUpdatingLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
