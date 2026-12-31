'use client';

import { createContext, useContext, useMemo, ReactNode } from 'react';
import { DEFAULT_THEME, THEME_KEY, type Theme } from '@/lib/utils/season';
import { createStoredChoice } from '@/lib/utils/storedChoice';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  isNeoBrutalism: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const storedTheme = createStoredChoice<Theme>(THEME_KEY, ['default', 'neo-brutalism'], DEFAULT_THEME);

// 페이지를 열 때의 <html data-theme>은 <head>의 인라인 스크립트가 첫 화면 전에 정한다.
function toggleTheme(): void {
  const next = storedTheme.get() === 'default' ? 'neo-brutalism' : 'default';
  document.documentElement.setAttribute('data-theme', next);
  storedTheme.set(next);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = storedTheme.useValue();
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
