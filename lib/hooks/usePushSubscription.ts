'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isRegisteredToOther, registerPushSubscription } from '@/lib/pushSubscriptionSync';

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

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function waitForActive(
  reg: ServiceWorkerRegistration,
  timeoutMs: number,
): Promise<ServiceWorkerRegistration> {
  if (reg.active) return Promise.resolve(reg);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('SW activation timeout')),
      timeoutMs,
    );

    const sw = reg.installing ?? reg.waiting;
    if (!sw) {
      clearTimeout(timer);
      reject(new Error('No SW to wait on'));
      return;
    }

    sw.addEventListener('statechange', () => {
      if (sw.state === 'activated') {
        clearTimeout(timer);
        resolve(reg);
      }
    });
  });
}

async function waitForServiceWorker(): Promise<ServiceWorkerRegistration> {
  // Production: reuse the Serwist worker (/sw.js) that Providers registers on load — it already
  // contains the push + notificationclick handlers. Registering a second worker at scope '/'
  // (or unregistering all) would evict Serwist and wipe runtime caching/offline support.
  if (process.env.NODE_ENV === 'production') {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return waitForActive(existing, 10000);
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return waitForActive(reg, 10000);
  }

  // Development: Serwist is disabled, so use the standalone push-only worker for local testing.
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing?.active?.scriptURL.endsWith('/sw-push.js')) return existing;
  const reg = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
  return waitForActive(reg, 5000);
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

      const registration = await waitForServiceWorker();
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        console.error('[Push] NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set');
        return false;
      }

      const applicationServerKey = urlBase64ToUint8Array(vapidKey);
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });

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
  }, []);

  return { isSubscribed, permission, isLoading, subscribe, unsubscribe, sendTest };
}
