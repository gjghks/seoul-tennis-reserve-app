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

/** 이 기기의 구독을 다른 계정이 켰는지. 그렇다면 지금 계정에는 알림이 오지 않는다. */
export function isRegisteredToOther(userId: string): boolean {
  const last = readSyncRecord();
  return last !== null && last.userId !== userId;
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

let pendingSync: Promise<void> = Promise.resolve();

export function syncPushSubscription(userId: string): Promise<void> {
  pendingSync = runSync(userId);
  return pendingSync;
}

async function runSync(userId: string): Promise<void> {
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

const SIGN_OUT_STEP_TIMEOUT_MS = 3000;

/** 로그아웃이 네트워크 때문에 오래 멈추지 않게 한다. */
async function withinTimeout(work: Promise<unknown>): Promise<void> {
  try {
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, SIGN_OUT_STEP_TIMEOUT_MS))]);
  } catch (error) {
    console.warn('[Push] Sign-out cleanup failed:', error);
  }
}

/** 이 기기의 구독을 돌려준다. 다른 계정이 켠 구독이면 건드리지 않도록 null을 준다. */
async function getOwnSubscription(userId: string): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const last = readSyncRecord();
  if (last && last.userId !== userId) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** signOut 전: 세션이 있어야 지울 수 있는 서버 행을 지운다. 브라우저 구독은 아직 남겨 둔다. */
export function removePushFromServer(userId: string): Promise<void> {
  return withinTimeout((async () => {
    await pendingSync; // 진행 중인 재등록이 삭제 뒤에 끝나면 행이 되살아난다
    const subscription = await getOwnSubscription(userId);
    if (!subscription) return;
    await fetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  })());
}

/** signOut 성공 후: 브라우저 구독을 해지한다. 서버 행 삭제가 실패했더라도 알림이 오지 않는다. */
export async function removePushFromBrowser(userId: string): Promise<void> {
  await withinTimeout((async () => (await getOwnSubscription(userId))?.unsubscribe())());
  if (readSyncRecord()?.userId === userId) forgetPushSync();
}

/** 등록 기록을 지운다. 로그아웃에 실패했을 때 부르면 다음 방문에서 구독을 서버에 다시 등록한다. */
export function forgetPushSync(): void {
  try {
    localStorage.removeItem(SYNC_KEY);
  } catch { /* 저장소를 못 쓰면 지울 것도 없다 */ }
}
