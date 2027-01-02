'use client';

import { useState, useCallback } from 'react';

export interface RecentCourt {
  svcId: string;
  svcName: string;
  district: string;
  placeName: string;
  districtSlug: string;
  viewedAt: number;
}

const STORAGE_KEY = 'seoul-tennis-recent-courts';
const MAX_RECENT_COURTS = 20;

export function useRecentCourts() {
  const [recentCourts, setRecentCourts] = useState<RecentCourt[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isHydrated] = useState(() => typeof window !== 'undefined');

  const addRecentCourt = useCallback((court: RecentCourt) => {
    if (typeof window === 'undefined') return;

    setRecentCourts((prev) => {
      const filtered = prev.filter((c) => c.svcId !== court.svcId);
      const updated = [{ ...court, viewedAt: Date.now() }, ...filtered].slice(0, MAX_RECENT_COURTS);
      // React가 이 함수를 나중에 부를 수 있어 오류는 여기 안에서 잡아야 한다.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Silently fail on storage errors
      }
      return updated;
    });
  }, []);

  const clearRecentCourts = useCallback(() => {
    if (typeof window === 'undefined') return;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Silently fail on storage errors
    }
    setRecentCourts([]);
  }, []);

  return {
    recentCourts,
    addRecentCourt,
    clearRecentCourts,
    isHydrated,
  };
}
