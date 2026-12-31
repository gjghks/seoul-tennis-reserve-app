'use client';

import { createContext, useContext, useEffect, useMemo, ReactNode } from 'react';
import { DEFAULT_THEME, THEME_KEY, type Theme } from '@/lib/utils/season';
import { createStoredChoice } from '@/lib/utils/storedChoice';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  isNeoBrutalism: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const storedTheme = createStoredChoice<Theme>(THEME_KEY, ['default', 'neo-brutalism'], DEFAULT_THEME);

function toggleTheme(): void {
  storedTheme.set(storedTheme.get() === 'default' ? 'neo-brutalism' : 'default');
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = storedTheme.useValue();

  // 보통은 <head>의 인라인 스크립트가 첫 화면 전에 정하지만, notFound() 페이지에서는 실행되지 않는다.
  // hydrate 중의 theme은 임시 기본값이므로 저장된 값을 쓴다.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', storedTheme.get());
  }, [theme]);

  const isNeoBrutalism = theme === 'neo-brutalism';
  const value = useMemo(() => ({ theme, toggleTheme, isNeoBrutalism }), [theme, isNeoBrutalism]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
