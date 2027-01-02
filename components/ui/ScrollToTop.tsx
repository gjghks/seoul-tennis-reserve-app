'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useThemeClass } from '@/lib/cn';

// 오른쪽 아래에 '새로 쓰기' 버튼이 있는 목록. 그 버튼 위에 놓는다.
const PAGES_WITH_NEW_BUTTON = ['/matching', '/transfers', '/tournaments', '/records'];

export default function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  const pathname = usePathname();
  const themeClass = useThemeClass();

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (pathname === '/map') return null;

  const handleClick = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="맨 위로 스크롤"
      className={`
        fixed right-4 sm:right-8 z-30
        ${PAGES_WITH_NEW_BUTTON.includes(pathname) ? 'bottom-36 sm:bottom-24' : 'bottom-24 sm:bottom-8'}
        w-10 h-10 flex items-center justify-center
        transition-all duration-300
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'}
        ${themeClass(
          'bg-black text-white border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-none',
          'bg-white dark:bg-slate-900 text-gray-600 dark:text-slate-400 border border-gray-200 dark:border-slate-700 rounded-full shadow-lg hover:bg-gray-50 dark:hover:bg-slate-800'
        )}
      `}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="18 15 12 9 6 15" />
      </svg>
    </button>
  );
}
