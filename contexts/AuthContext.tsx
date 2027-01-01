'use client';

import { createContext, useContext, useEffect, useState, useCallback, useMemo, ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';
import { forgetPushSync, removePushFromBrowser, removePushFromServer } from '@/lib/pushSubscriptionSync';
import { clearSignedInCaches, reloadPage } from '@/lib/signOutCleanup';
import { LOGIN_PROVIDER_KEY } from '@/lib/hooks/useReservationTip';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

// 토큰을 갱신할 때마다 바뀌는 시각. 화면에 쓰지 않는다.
const VOLATILE_KEYS = new Set(['updated_at', 'last_sign_in_at']);
const contentOf = (user: User) => JSON.stringify(user, (key, value) => (VOLATILE_KEYS.has(key) ? undefined : value));

/**
 * auth-js는 탭으로 돌아올 때마다 같은 세션을 새 객체로 다시 알린다(SIGNED_IN).
 * 내용이 같으면 기존 객체를 유지해, user에 의존하는 화면이 새로 로그인한 것처럼 다시 불러오지 않게 한다.
 */
function keepSameUser(previous: User | null, next: User | null): User | null {
  return previous && next && contentOf(previous) === contentOf(next) ? previous : next;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser((previous) => keepSameUser(previous, session?.user ?? null));
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser((previous) => keepSameUser(previous, session?.user ?? null));
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const signOut = useCallback(async () => {
    if (user) await removePushFromServer(user.id);
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      // 세션이 그대로 남아 있다. 알림이 말없이 끊기지 않도록 다음 방문 때 다시 등록하게 한다.
      if (user) forgetPushSync();
      throw error;
    }
    if (user) await removePushFromBrowser(user.id);
    await clearSignedInCaches();

    let loginProvider: string | null = null;
    try {
      loginProvider = localStorage.getItem(LOGIN_PROVIDER_KEY);
      localStorage.removeItem(LOGIN_PROVIDER_KEY);
    } catch { /* noop */ }

    // 카카오 로그인이었으면 카카오 세션도 파괴 (브라우저 쿠키 제거)
    const kakaoClientId = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY;
    if (loginProvider === 'kakao' && kakaoClientId) {
      const logoutRedirectUri = `${window.location.origin}/login`;
      window.location.href = `https://kauth.kakao.com/oauth/logout?client_id=${kakaoClientId}&logout_redirect_uri=${encodeURIComponent(logoutRedirectUri)}`;
      return;
    }
    // 메모리에 남은 회원 데이터를 확실히 비운다.
    reloadPage();
  }, [user]);

  const value = useMemo(() => ({ user, loading, signOut }), [user, loading, signOut]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
