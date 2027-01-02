import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { KOREAN_TO_SLUG } from '@/lib/constants/districts';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });

const ALERT_TYPES = ['favorite_available', 'district_available'] as const;
type AlertType = (typeof ALERT_TYPES)[number];

type AlertBody = {
  alertType: AlertType;
  targetId: string;
  targetName: string;
  districtSlug?: string;
  placeName?: string;
  enabled?: boolean;
};

function parseAlertBody(value: unknown): AlertBody | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const body = value as Record<string, unknown>;

  if (
    typeof body.alertType !== 'string' ||
    !ALERT_TYPES.includes(body.alertType as AlertType) ||
    typeof body.targetId !== 'string' ||
    typeof body.targetName !== 'string' ||
    (body.enabled !== undefined && typeof body.enabled !== 'boolean')
  ) {
    return null;
  }

  return {
    alertType: body.alertType as AlertType,
    targetId: body.targetId,
    targetName: body.targetName,
    districtSlug: typeof body.districtSlug === 'string' ? body.districtSlug : undefined,
    placeName: typeof body.placeName === 'string' ? body.placeName.trim() || undefined : undefined,
    enabled: body.enabled,
  };
}

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('alert_settings')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to list alert settings:', error);
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 });
  }

  const alerts = data ?? [];
  const missingSlugAlerts = alerts.filter(
    (a) => a.alert_type === 'favorite_available' && !a.district_slug
  );

  if (missingSlugAlerts.length > 0) {
    const targetIds = missingSlugAlerts.map((a) => a.target_id);
    const { data: cacheRows } = await supabase
      .from('court_status_cache')
      .select('svc_id, district')
      .in('svc_id', targetIds);

    if (cacheRows && cacheRows.length > 0) {
      const slugMap = new Map(
        cacheRows.map((r) => [r.svc_id, KOREAN_TO_SLUG[r.district] ?? null])
      );

      for (const alert of alerts) {
        if (alert.alert_type === 'favorite_available' && !alert.district_slug) {
          const slug = slugMap.get(alert.target_id);
          if (slug) alert.district_slug = slug;
        }
      }

      const updates = cacheRows
        .filter((r) => KOREAN_TO_SLUG[r.district])
        .map((r) =>
          supabase
            .from('alert_settings')
            .update({ district_slug: KOREAN_TO_SLUG[r.district] })
            .eq('alert_type', 'favorite_available')
            .is('district_slug', null)
            .eq('target_id', r.svc_id)
        );
      Promise.allSettled(updates).catch(() => {});
    }
  }

  return NextResponse.json({ alerts });
}

export async function POST(request: NextRequest) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const parsed = parseAlertBody(body);
  if (!parsed) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { data: existing, error: existingError } = await supabase
    .from('alert_settings')
    .select('id, enabled')
    .eq('user_id', user.id)
    .eq('alert_type', parsed.alertType)
    .eq('target_id', parsed.targetId)
    .maybeSingle();

  if (existingError) {
    console.error('Failed to check alert setting:', existingError);
    return NextResponse.json({ error: 'Failed to save alert' }, { status: 500 });
  }

  if (existing) {
    const updatePayload: Record<string, unknown> = {
      // 원하는 값을 보내지 않는 예전 화면만 저장된 값을 뒤집는다.
      enabled: parsed.enabled ?? !existing.enabled,
      target_name: parsed.targetName,
    };
    if (parsed.districtSlug) {
      updatePayload.district_slug = parsed.districtSlug;
    }
    if (parsed.placeName) {
      updatePayload.place_name = parsed.placeName;
    }

    const { data, error } = await supabase
      .from('alert_settings')
      .update(updatePayload)
      .eq('id', existing.id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      console.error('Failed to toggle alert setting:', error);
      return NextResponse.json({ error: 'Failed to save alert' }, { status: 500 });
    }

    return NextResponse.json({ alert: data });
  }

  // 이미 지워진 알림을 끄려는 것이면 새로 만들 것이 없다.
  if (parsed.enabled === false) {
    return NextResponse.json({ alert: null });
  }

  const { data, error } = await supabase
    .from('alert_settings')
    .insert({
      user_id: user.id,
      alert_type: parsed.alertType,
      target_id: parsed.targetId,
      target_name: parsed.targetName,
      district_slug: parsed.districtSlug ?? null,
      place_name: parsed.placeName ?? null,
      enabled: true,
    })
    .select()
    .single();

  if (error) {
    console.error('Failed to create alert setting:', error);
    return NextResponse.json({ error: 'Failed to save alert' }, { status: 500 });
  }

  return NextResponse.json({ alert: data }, { status: 201 });
}
