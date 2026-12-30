/**
 * 브라우저에 남아 있는 푸시 구독을 서버에 다시 등록한다.
 * 화면의 "알림 켜짐"은 브라우저 구독만 보고 표시하므로, 서버 행이 사라지면 사용자는 모르는 채 알림이 끊긴다.
 */
const SYNC_KEY = 'push-subscription-sync';
const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

type SyncRecord = { userId: string; endpoint: string; syncedAt: number };

function readSyncRecord(): SyncRecord | null {
  try {
    return JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** 구독을 서버에 저장하고, 이 기기의 구독이 누구 것인지 기억한다. */
export async function registerPushSubscription(
  subscription: PushSubscription,
  userId: string,
): Promise<Response> {
  const { endpoint, keys } = subscription.toJSON();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint, keys: { p256dh: keys?.p256dh, auth: keys?.auth } }),
  });
  if (res.ok) {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify({ userId, endpoint, syncedAt: Date.now() }));
    } catch { /* 저장소를 못 쓰면 다음 방문 때 다시 등록할 뿐이다 */ }
  }
  return res;
}

export async function syncPushSubscription(userId: string): Promise<void> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;

    const last = readSyncRecord();
    if (last && last.endpoint === subscription.toJSON().endpoint) {
      // 공용 기기: 다른 계정이 켠 알림을 지금 로그인한 계정으로 옮기지 않는다.
      if (last.userId !== userId) return;
      if (Date.now() - last.syncedAt < SYNC_INTERVAL_MS) return;
    }

    await registerPushSubscription(subscription, userId);
  } catch (error) {
    console.warn('[Push] Subscription sync failed:', error);
  }
}
