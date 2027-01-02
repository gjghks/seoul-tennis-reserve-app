'use client';

import useSWR from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import { fetchJson } from '@/lib/fetchJson';
import { supabase } from '@/lib/supabase';

export interface AlertSetting {
  id: string;
  alert_type: 'favorite_available' | 'district_available';
  target_id: string;
  target_name: string;
  district_slug: string | null;
  place_name: string | null;
  enabled: boolean;
  created_at: string;
}

const fetcher = async (url: string): Promise<AlertSetting[]> => {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) return [];

  const data = await fetchJson<{ alerts?: AlertSetting[] }>(url);
  return data.alerts ?? [];
};

export function useAlertSettings() {
  const { user } = useAuth();

  const { data: alerts, error, isValidating, mutate } = useSWR<AlertSetting[]>(
    user ? '/api/alerts' : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 }
  );

  const setAlert = async (
    enabled: boolean,
    alertType: AlertSetting['alert_type'],
    targetId: string,
    targetName: string,
    districtSlug?: string,
    placeName?: string
  ): Promise<boolean> => {
    if (!user) return false;

    const res = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alertType, targetId, targetName, districtSlug, placeName, enabled }),
    });

    if (!res.ok) return false;
    await mutate();
    return true;
  };

  const removeAlert = async (alertId: string): Promise<boolean> => {
    if (!user) return false;

    const res = await fetch(`/api/alerts/${alertId}`, { method: 'DELETE' });
    if (!res.ok) return false;
    await mutate();
    return true;
  };

  return {
    alerts: alerts ?? [],
    /** 받은 적이 없으면 빈 목록이라도 '알림 없음'이 아니다. */
    isLoaded: !!alerts,
    isLoading: !!user && !alerts && !error,
    isValidating,
    error,
    setAlert,
    removeAlert,
    mutate,
  };
}
