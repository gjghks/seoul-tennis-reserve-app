import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { getWebPush, isSubscriptionGone } from '@/lib/webPush';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 5 });

const payload = JSON.stringify({
  title: '🎾 테스트 알림',
  body: '푸시 알림이 정상적으로 동작합니다!',
  url: '/my',
});

/** 버튼을 누른 기기에 시험 알림을 보낸다. 등록이 없거나 만료됐으면 410. */
export async function POST(request: NextRequest) {
  const limit = await limiter(request);
  if (!limit.success) return rateLimitResponse(limit);

  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    const endpoint: unknown = body?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint) {
      return NextResponse.json({ error: 'endpoint is required' }, { status: 400 });
    }

    const { data: subscription, error } = await supabase
      .from('push_subscriptions')
      .select('endpoint, keys_p256dh, keys_auth')
      .eq('user_id', user.id)
      .eq('endpoint', endpoint)
      .maybeSingle();
    if (error) {
      console.error('[Push Test] DB read failed:', error);
      return NextResponse.json({ error: 'DB read failed' }, { status: 500 });
    }
    if (!subscription) return NextResponse.json({ error: 'Not subscribed' }, { status: 410 });

    try {
      await getWebPush().sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys_p256dh, auth: subscription.keys_auth } },
        payload,
      );
    } catch (sendError) {
      if (isSubscriptionGone(sendError)) return NextResponse.json({ error: 'Subscription expired' }, { status: 410 });
      console.error('[Push Test] Send failed:', sendError);
      return NextResponse.json({ error: 'Send failed' }, { status: 502 });
    }
    return NextResponse.json({ sent: true });
  } catch (err) {
    console.error('[Push Test] Unexpected error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
