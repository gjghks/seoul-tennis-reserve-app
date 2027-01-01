'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { subscribeBrowserPush, waitForServiceWorker } from '@/lib/pushBrowser';
import { forgetPushResume, isRegisteredToOther, PUSH_CHANGE_EVENT, registerPushSubscription } from '@/lib/pushSubscriptionSync';

type PushPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

/** gone: 서버나 푸시 서비스에 이 기기의 등록이 없다. 해제했다가 다시 켜야 한다. */
export type TestPushResult = 'sent' | 'gone' | 'limited' | 'failed';

interface UsePushSubscriptionReturn {
  isSubscribed: boolean;
  permission: PushPermissionState;
  isLoading: boolean;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
  sendTest: () => Promise<TestPushResult>;
}

function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function getExistingSubscription(): Promise<PushSubscription | null> {
  const registration = await waitForServiceWorker();
  return registration.pushManager.getSubscription();
}

/** 이 기기에 시험 알림을 보낸다. */
async function sendTest(): Promise<TestPushResult> {
  try {
    const subscription = await getExistingSubscription();
    if (!subscription) return 'gone';
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (res.ok) return 'sent';
    if (res.status === 410) return 'gone';
    return res.status === 429 ? 'limited' : 'failed';
  } catch {
    return 'failed';
  }
}

export function usePushSubscription(): UsePushSubscriptionReturn {
  const { user } = useAuth();
  const userId = user?.id;
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<PushPermissionState>('prompt');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!isPushSupported()) {
      setPermission('unsupported');
      setIsLoading(false);
      return;
    }

    const refresh = () => {
      setPermission(Notification.permission as PushPermissionState);

      navigator.serviceWorker.getRegistration('/').then((reg) => {
        if (reg?.active) {
          return reg.pushManager.getSubscription();
        }
        return null;
      })
        .then((sub) => setIsSubscribed(!!sub && !(userId && isRegisteredToOther(userId))))
        .catch(() => setIsSubscribed(false))
        .finally(() => setIsLoading(false));
    };

    refresh();
    // 로그인 직후 자동으로 다시 켜지면 이미 열린 화면도 따라간다.
    window.addEventListener(PUSH_CHANGE_EVENT, refresh);
    return () => window.removeEventListener(PUSH_CHANGE_EVENT, refresh);
  }, [userId]);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!isPushSupported()) {
      console.warn('[Push] Browser does not support push notifications');
      return false;
    }
    if (!user) {
      console.warn('[Push] No authenticated user');
      return false;
    }

    setIsLoading(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm as PushPermissionState);
      if (perm !== 'granted') {
        console.warn('[Push] Permission denied or dismissed:', perm);
        return false;
      }

      const subscription = await subscribeBrowserPush();
      const res = await registerPushSubscription(subscription, user.id);

      if (!res.ok) {
        const errorText = await res.text().catch(() => 'unknown');
        console.error('[Push] Server subscribe failed:', res.status, errorText);
        await subscription.unsubscribe();
        return false;
      }

      setIsSubscribed(true);
      return true;
    } catch (error) {
      console.error('[Push] Subscribe error:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    if (!isPushSupported()) return false;

    setIsLoading(true);
    if (userId) forgetPushResume(userId); // 직접 껐으면 다음 로그인에 다시 켜지 않는다
    try {
      const subscription = await getExistingSubscription();
      if (!subscription) {
        setIsSubscribed(false);
        return true;
      }

      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });

      await subscription.unsubscribe();
      setIsSubscribed(false);
      return true;
    } catch {
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  return { isSubscribed, permission, isLoading, subscribe, unsubscribe, sendTest };
}
