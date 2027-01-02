'use client';

import { useEffect, useState } from 'react';
import { useThemeClass } from '@/lib/cn';

interface VisitCounts {
  today: number;
  total: number;
}

const SESSION_KEY = 'seoul-tennis-visited';

function formatNumber(n: number): string {
  return n.toLocaleString('ko-KR');
}

function hasCounts(data: unknown): data is VisitCounts {
  const counts = data as Partial<VisitCounts> | null;
  return typeof counts?.today === 'number' && typeof counts.total === 'number';
}

export default function VisitorCounter() {
  const themeClass = useThemeClass();
  const [counts, setCounts] = useState<VisitCounts | null>(null);

  useEffect(() => {
    let alreadyVisited: string | null = null;
    try {
      alreadyVisited = sessionStorage.getItem(SESSION_KEY);
    } catch { /* 저장소 차단: 처음 온 것으로 본다 */ }

    if (alreadyVisited) {
      (async () => {
        try {
          const res = await fetch('/api/visit');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data: unknown = await res.json();
          setCounts(hasCounts(data) ? data : null);
        } catch {
          // Silently fail for analytics
        }
      })();
      return;
    }

    (async () => {
      try {
        const res = await fetch('/api/visit', { method: 'POST' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: unknown = await res.json();
        setCounts(hasCounts(data) ? data : null);
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // Silently fail for analytics
      }
    })();
  }, []);

  if (!counts) return null;

  return (
    <div className={`flex items-center justify-center gap-3 text-[clamp(10px,2.5vw,12px)] ${themeClass('text-white/40', 'text-gray-500 dark:text-slate-400')}`}>
      <span>오늘 <strong className={themeClass('text-white/70', 'text-gray-500 dark:text-slate-300')}>{formatNumber(counts.today)}</strong></span>
      <span className={themeClass('text-white/20', 'text-gray-200 dark:text-slate-600')}>·</span>
      <span>전체 <strong className={themeClass('text-white/70', 'text-gray-500 dark:text-slate-300')}>{formatNumber(counts.total)}</strong></span>
    </div>
  );
}
