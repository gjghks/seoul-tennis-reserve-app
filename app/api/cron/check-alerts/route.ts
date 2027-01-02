import { NextResponse } from 'next/server';
import { fetchTennisAvailability, getServedDataMeta, type SeoulService } from '@/lib/seoulApi';
import { createServiceRoleClient } from '@/lib/supabaseServer';
import { isCourtAvailable } from '@/lib/utils/courtStatus';
import { alertCovers, isNewRound, sameCourt } from '@/lib/utils/savedCourt';
import { KOREAN_TO_SLUG, SLUG_TO_KOREAN } from '@/lib/constants/districts';
import { getWebPush, isSubscriptionGone } from '@/lib/webPush';
import { verifyCronSecret } from '@/lib/cronAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type CachedStatusRow = {
  svc_id: string;
  status: string;
};

type AlertSettingRow = {
  user_id: string;
  target_id: string;
};

type CourtAlertRow = AlertSettingRow & {
  target_name: string;
  district_slug: string;
  place_name: string | null;
};

type PushSubscriptionRow = {
  user_id: string;
  endpoint: string;
  keys_p256dh: string;
  keys_auth: string;
};

type NotificationPayload = {
  title: string;
  body: string;
  url: string;
  svcUrl?: string;
};

// 꺼져 있던 휴대폰이 켜졌을 때 이미 지난 소식을 지금 일처럼 보여주지 않도록 이 시간이 지나면 버린다.
const FREED_TTL_S = 60 * 60;
const NEW_ROUND_TTL_S = 4 * 60 * 60;

type QueuedNotification = {
  userId: string;
  newRound: boolean;
  payload: NotificationPayload;
};

// 10분마다 실행되므로 앱이 함께 쓰는 30분 캐시보다 새로운 데이터를 받는다.
const MAX_DATA_AGE_MS = 5 * 60 * 1000;

// 인기 코트는 취소와 예약이 반복된다. 같은 코트의 빈자리는 회원마다 한 시간에 한 번만 알린다(새 회차는 제외).
// 서버가 한 대라 메모리에 두며, 다시 시작하면 초기화된다.
const REOPEN_COOLDOWN_MS = 60 * 60 * 1000;
const lastReopenPushAt = new Map<string, number>();
// 한 시간 제한 때문에 보내지 못한 '회원|코트'. 제한이 끝났을 때도 자리가 있으면 그때 보낸다.
const heldBack = new Set<string>();

function inReopenCooldown(key: string, now: Date): boolean {
  for (const [k, sentAt] of lastReopenPushAt) {
    if (now.getTime() - sentAt >= REOPEN_COOLDOWN_MS) lastReopenPushAt.delete(k);
  }
  return lastReopenPushAt.has(key);
}

const toSavedCourt = (alert: CourtAlertRow) => ({
  svcId: alert.target_id,
  name: alert.target_name,
  district: SLUG_TO_KOREAN[alert.district_slug],
  place: alert.place_name,
});

/** 푸시를 받을 기기가 있는 회원이 알림을 켠 코트를 고른다. 이 코트만 공식 페이지에서 빈자리를 매번 확인한다. */
async function loadWatch(supabase: ReturnType<typeof createServiceRoleClient>): Promise<(courts: SeoulService[]) => Set<string>> {
  const { data: devices, error: devicesError } = await supabase.from('push_subscriptions').select('user_id');
  const userIds = Array.from(new Set(((devices ?? []) as { user_id: string }[]).map((row) => row.user_id)));
  // 읽지 못했는데 기다리는 회원이 없다고 보면 확인해 둔 상태를 버려 같은 알림을 또 보낸다. 이번 실행을 멈춘다.
  if (devicesError) throw new Error(`Failed to load push devices: ${devicesError.message}`);
  if (userIds.length === 0) return () => new Set();
  const { data: alerts, error } = await supabase
    .from('alert_settings')
    .select('user_id, target_id, target_name, district_slug, place_name')
    .eq('alert_type', 'favorite_available')
    .eq('enabled', true)
    .in('user_id', userIds);
  if (error) throw new Error(`Failed to load watched courts: ${error.message}`);
  const saved = ((alerts ?? []) as CourtAlertRow[]).map(toSavedCourt);
  return (courts) => new Set(courts.filter((court) => saved.some((one) => sameCourt(one, court))).map((court) => court.SVCID));
}

export async function GET(request: Request) {
  if (!verifyCronSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServiceRoleClient();

    const { data: cacheRows, error: cacheError } = await supabase
      .from('court_status_cache')
      .select('svc_id, status');

    if (cacheError) {
      console.error('Failed to load court status cache:', cacheError);
      return NextResponse.json({ error: 'DB read failed' }, { status: 500 });
    }

    const previousStatusMap = new Map<string, string>();
    for (const row of (cacheRows ?? []) as CachedStatusRow[]) {
      previousStatusMap.set(row.svc_id, row.status);
    }

    const services = await fetchTennisAvailability(MAX_DATA_AGE_MS, { previous: previousStatusMap, watch: await loadWatch(supabase) });
    if (services.length === 0) {
      return NextResponse.json({ error: 'No data from Seoul API' }, { status: 502 });
    }
    // 서울시 API 장애로 옛 데이터를 받았다. 비교하면 이미 마감된 코트를 열렸다고 알리게 된다.
    // 일부 페이지가 빠진 목록도 비교하지 않는다. 저장한 코트가 없어진 것으로 보고 다른 코트를 알리게 된다.
    // 상태를 저장하지 않으므로 다음 실행이 이어서 비교한다.
    const { isStale, isPartial } = getServedDataMeta();
    if (isStale || isPartial) {
      console.warn('Check alerts skipped: incomplete Seoul API data', { isStale, isPartial });
      return NextResponse.json({ ok: true, skipped: 'incomplete-data' });
    }

    const now = new Date();
    const newRoundIds = new Set(
      services.filter((court) => isNewRound(court, previousStatusMap, now)).map((court) => court.SVCID)
    );
    const newlyAvailableCourts = services.filter((court) => {
      if (newRoundIds.has(court.SVCID)) return true;
      const previousStatus = previousStatusMap.get(court.SVCID);
      return previousStatus !== undefined && !isCourtAvailable(previousStatus) && isCourtAvailable(court.SVCSTATNM);
    });

    const openIds = new Set(services.filter((court) => isCourtAvailable(court.SVCSTATNM)).map((court) => court.SVCID));
    for (const key of heldBack) if (!openIds.has(key.split('|')[1])) heldBack.delete(key);
    const newlyAvailableIds = new Set(newlyAvailableCourts.map((court) => court.SVCID));
    const heldBackIds = new Set(Array.from(heldBack, (key) => key.split('|')[1]));
    const courtsToAnnounce = services.filter((court) => newlyAvailableIds.has(court.SVCID) || heldBackIds.has(court.SVCID));

    const availableDistrictSlugs = Array.from(new Set(courtsToAnnounce.map((court) => court.AREANM)))
      .map((district) => KOREAN_TO_SLUG[district])
      .filter((slug): slug is string => typeof slug === 'string' && slug.length > 0);

    const [favoriteAlertResult, districtAlertResult] = await Promise.all([
      availableDistrictSlugs.length > 0
        ? supabase
            .from('alert_settings')
            .select('user_id, target_id, target_name, district_slug, place_name')
            .eq('alert_type', 'favorite_available')
            .eq('enabled', true)
            .in('district_slug', availableDistrictSlugs)
        : Promise.resolve({ data: [], error: null }),
      availableDistrictSlugs.length > 0
        ? supabase
            .from('alert_settings')
            .select('user_id, target_id')
            .eq('alert_type', 'district_available')
            .eq('enabled', true)
            .in('target_id', availableDistrictSlugs)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (favoriteAlertResult.error) {
      console.error('Failed to load favorite alerts:', favoriteAlertResult.error);
      return NextResponse.json({ error: 'DB read failed' }, { status: 500 });
    }

    if (districtAlertResult.error) {
      console.error('Failed to load district alerts:', districtAlertResult.error);
      return NextResponse.json({ error: 'DB read failed' }, { status: 500 });
    }

    const favoriteAlerts = (favoriteAlertResult.data ?? []) as CourtAlertRow[];
    const districtAlerts = (districtAlertResult.data ?? []) as AlertSettingRow[];

    const notifications: QueuedNotification[] = [];
    const reopenKeys: string[] = [];

    // 새 회차는 한 시설의 여러 코트가 한꺼번에 열리므로 회원·시설마다 알림을 하나로 묶는다.
    const openedByUserFacility = new Map<string, { userId: string; courts: Map<string, SeoulService> }>();
    for (const alert of favoriteAlerts) {
      const saved = toSavedCourt(alert);
      for (const court of courtsToAnnounce) {
        if (!newlyAvailableIds.has(court.SVCID) && !heldBack.has(`${alert.user_id}|${court.SVCID}`)) continue;
        if (!alertCovers(saved, court, services, newRoundIds.has(court.SVCID))) continue;
        const key = `${alert.user_id}|${court.AREANM}|${court.PLACENM}`;
        const group = openedByUserFacility.get(key) ?? { userId: alert.user_id, courts: new Map() };
        group.courts.set(court.SVCID, court);
        openedByUserFacility.set(key, group);
      }
    }

    for (const { userId, courts } of openedByUserFacility.values()) {
      for (const id of courts.keys()) {
        if (newRoundIds.has(id)) continue;
        const key = `${userId}|${id}`;
        if (inReopenCooldown(key, now)) {
          courts.delete(id);
          heldBack.add(key);
        } else reopenKeys.push(key);
      }
      if (courts.size === 0) continue;
      const [court] = courts.values();
      const ids = Array.from(courts.keys());
      const isOpening = ids.some((id) => newRoundIds.has(id));
      const isFreedSlot = ids.every((id) => previousStatusMap.get(id)?.includes('마감'));
      const name = courts.size === 1 ? court.SVCNM.trim() : `${court.PLACENM} 코트 ${courts.size}건`;
      const districtSlug = KOREAN_TO_SLUG[court.AREANM];
      notifications.push({
        userId,
        newRound: isOpening,
        payload: {
          title: isOpening ? '🎾 접수 시작!' : isFreedSlot ? '🎾 빈자리 알림' : '🎾 예약 가능 알림',
          body: isOpening
            ? `${name} 예약 접수가 시작되었습니다`
            : `${name}${isFreedSlot ? '에 빈자리가 생겼습니다' : ' 지금 예약할 수 있습니다'}`,
          url: districtSlug ? `/${districtSlug}/${court.SVCID}` : `/${court.SVCID}`,
          svcUrl: courts.size === 1 ? court.SVCURL || undefined : undefined,
        },
      });
    }

    for (const alert of districtAlerts) {
      const districtSlug = alert.target_id;
      const districtName = SLUG_TO_KOREAN[districtSlug];
      if (!districtName) {
        continue;
      }
      if (!newlyAvailableCourts.some((court) => court.AREANM === districtName)) continue;
      const newRound = newlyAvailableCourts.some((court) => court.AREANM === districtName && newRoundIds.has(court.SVCID));
      if (!newRound) {
        const key = `${alert.user_id}|${districtSlug}`;
        if (inReopenCooldown(key, now)) continue;
        reopenKeys.push(key);
      }

      notifications.push({
        userId: alert.user_id,
        newRound,
        payload: {
          title: '📢 코트 오픈',
          body: `${districtName}에 예약 가능한 코트가 생겼습니다`,
          url: `/${districtSlug}`,
        },
      });
    }

    const notificationUsers = Array.from(new Set(notifications.map((item) => item.userId)));

    let subscriptions: PushSubscriptionRow[] = [];
    if (notificationUsers.length > 0) {
      const { data: subscriptionRows, error: subscriptionsError } = await supabase
        .from('push_subscriptions')
        .select('user_id, endpoint, keys_p256dh, keys_auth')
        .in('user_id', notificationUsers);

      if (subscriptionsError) {
        console.error('Failed to load push subscriptions:', subscriptionsError);
        return NextResponse.json({ error: 'DB read failed' }, { status: 500 });
      }

      subscriptions = (subscriptionRows ?? []) as PushSubscriptionRow[];
    }

    const subscriptionsByUser = new Map<string, PushSubscriptionRow[]>();
    for (const subscription of subscriptions) {
      const existing = subscriptionsByUser.get(subscription.user_id) ?? [];
      existing.push(subscription);
      subscriptionsByUser.set(subscription.user_id, existing);
    }

    // 보내기 전에 상태부터 저장한다. 저장하지 못하면 다음 실행에서 같은 알림을 또 보내게 된다.
    const nowIso = new Date().toISOString();
    const cacheUpsertRows = services.filter((court) => !court.SVCID.startsWith('INDEP_')).map((court) => ({
      svc_id: court.SVCID,
      status: court.SVCSTATNM,
      svc_name: court.SVCNM,
      district: court.AREANM,
      updated_at: nowIso,
    }));

    const { error: upsertCacheError } = await supabase
      .from('court_status_cache')
      .upsert(cacheUpsertRows, { onConflict: 'svc_id' });

    if (upsertCacheError) {
      console.error('Failed to update court status cache:', upsertCacheError);
      return NextResponse.json({ error: 'DB write failed' }, { status: 500 });
    }

    for (const key of reopenKeys) {
      lastReopenPushAt.set(key, now.getTime());
      heldBack.delete(key);
    }

    const expiredEndpoints = new Set<string>();
    let sentCount = 0;

    for (const notification of notifications) {
      const userSubscriptions = subscriptionsByUser.get(notification.userId) ?? [];
      const payload = JSON.stringify(notification.payload);

      const sendResults = await Promise.allSettled(
        userSubscriptions.map((subscription) =>
          getWebPush().sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.keys_p256dh,
                auth: subscription.keys_auth,
              },
            },
            payload,
            { TTL: notification.newRound ? NEW_ROUND_TTL_S : FREED_TTL_S, urgency: 'high' }
          )
        )
      );

      for (let i = 0; i < sendResults.length; i++) {
        const result = sendResults[i];
        if (result.status === 'fulfilled') {
          sentCount++;
          continue;
        }

        if (isSubscriptionGone(result.reason)) {
          const endpoint = userSubscriptions[i]?.endpoint;
          if (endpoint) {
            expiredEndpoints.add(endpoint);
          }
        } else {
          console.error('Failed to send push notification:', result.reason);
        }
      }
    }

    if (expiredEndpoints.size > 0) {
      const { error: deleteExpiredError } = await supabase
        .from('push_subscriptions')
        .delete()
        .in('endpoint', Array.from(expiredEndpoints));

      if (deleteExpiredError) {
        console.error('Failed to delete expired push subscriptions:', deleteExpiredError);
      }
    }

    return NextResponse.json({
      ok: true,
      totalCourts: services.length,
      newlyAvailableCourts: newlyAvailableCourts.length,
      notificationsQueued: notifications.length,
      notificationsSent: sentCount,
      expiredSubscriptionsRemoved: expiredEndpoints.size,
      updatedAt: nowIso,
    });
  } catch (error) {
    console.error('Check alerts cron error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
