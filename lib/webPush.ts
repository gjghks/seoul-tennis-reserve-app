import webpush from 'web-push';

const VAPID_SUBJECT = 'mailto:admin@seoul-tennis.com';

let initialized = false;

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

  return webpush;
}

/** 푸시 서비스가 구독이 없어졌다고 답한 경우(404, 410). 이때만 구독을 지운다. */
function isSubscriptionGone(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  return statusCode === 404 || statusCode === 410;
}

export { getWebPush, isSubscriptionGone };
