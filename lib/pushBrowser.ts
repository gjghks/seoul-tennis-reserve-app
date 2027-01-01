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

export async function waitForServiceWorker(): Promise<ServiceWorkerRegistration> {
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

/** 이 브라우저의 푸시 구독을 만든다(이미 있으면 그것을 준다). 알림 권한이 있어야 한다. */
export async function subscribeBrowserPush(): Promise<PushSubscription> {
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidKey) throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set');

  const registration = await waitForServiceWorker();
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey).buffer as ArrayBuffer,
  });
}
