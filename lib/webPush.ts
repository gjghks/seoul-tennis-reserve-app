import webpush from 'web-push';

const VAPID_SUBJECT = 'mailto:admin@seoul-tennis.com';

let initialized = false;

const PUSH_HOSTS = [
  'fcm.googleapis.com', // Chrome, Edge(Android), 삼성 인터넷
  'jmt17.google.com', // Chrome 일부 버전
  'push.services.mozilla.com', // Firefox
  'push.apple.com', // Safari
  'notify.windows.com', // Edge(Windows)
];

/**
 * 실제 브라우저의 푸시 서비스 주소인지 확인한다. 회원이 등록한 주소로 서버가 요청을 보내므로,
 * 확인하지 않으면 서버 내부 주소로 요청을 보내게 만들 수 있다.
 */
export function isPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > 2048 || !URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username, password } = new URL(endpoint);
  return (
    protocol === 'https:' && !port && !username && !password &&
    PUSH_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
  );
}

function stripBase64Padding(key: string): string {
  return key.replace(/=+$/, '').replace(/^["']+|["']+$/g, '').trim();
}

function getWebPush() {
  if (!initialized) {
    const rawPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const rawPrivateKey = process.env.VAPID_PRIVATE_KEY;

    if (!rawPublicKey || !rawPrivateKey) {
      throw new Error('VAPID keys are not configured');
    }

    const publicKey = stripBase64Padding(rawPublicKey);
    const privateKey = stripBase64Padding(rawPrivateKey);

    webpush.setVapidDetails(VAPID_SUBJECT, publicKey, privateKey);
    initialized = true;
  }

  return {
    sendNotification: async (subscription: webpush.PushSubscription, payload: string) => {
      if (!isPushEndpoint(subscription.endpoint)) throw new Error('Unknown push service');
      return webpush.sendNotification(subscription, payload);
    },
  };
}

/** 푸시 서비스가 구독이 없어졌다고 답한 경우(404, 410). 이때만 구독을 지운다. */
function isSubscriptionGone(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  return statusCode === 404 || statusCode === 410;
}

export { getWebPush, isSubscriptionGone };
