import { charCount } from '@/lib/utils/sanitize';
import { NextRequest, NextResponse } from 'next/server';
import { isMissingRow } from '@/lib/postgrest';
import { isAuthOutage } from '@/lib/authOutage';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { VALID_MATCH_TYPES } from '@/lib/constants/tennis';
import { MATCH_POST_COLUMNS, VALID_MATCH_SKILL_FILTERS, type ApplicationStatus } from '@/lib/constants/matching';
import { getKSTComponents, getKSTDateString, parseKST } from '@/lib/date';
import { isRealDate } from '@/lib/utils/realDate';
import { hasStarted } from '@/lib/playTime';
import { sendPushToUser } from '@/lib/pushNotification';
import { parseContact, readContact, writeContact, type PostContact } from '@/lib/postContacts';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

const ACTIVE_STATUSES = ['open', 'closed'];

type Supabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

const acceptedApplicants = (supabase: Supabase, postId: string) =>
  supabase.from('match_applications').select('applicant_id').eq('post_id', postId).eq('status', 'accepted');

/** 아직 시작하지 않은 경기가 없어졌을 때만 수락된 참가자에게 알린다. */
function notifyCancelled(
  applicants: { applicant_id: string }[],
  post: { play_date: string; play_time_start: string; court_name: string },
  url: string
) {
  if (!(parseKST(`${post.play_date}T${post.play_time_start.slice(0, 5)}:00`).getTime() > Date.now())) return;
  const { month, day } = getKSTComponents(post.play_date);
  for (const { applicant_id } of applicants) {
    sendPushToUser(applicant_id, {
      title: '매칭 취소',
      body: `${month}월 ${day}일 ${post.court_name} 매칭이 취소되었습니다`,
      url,
    });
  }
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_: Request, context: RouteContext) {
  const supabase = await createServerSupabaseClient();
  const { id } = await context.params;

  if (!id) {
    return NextResponse.json(
      { error: '매칭 글 ID가 필요합니다.' },
      { status: 400 }
    );
  }

  const { data: post, error } = await supabase
    .from('match_posts')
    .select(MATCH_POST_COLUMNS)
    .eq('id', id)
    .single();

  if (error) {
    if (isMissingRow(error)) {
      return NextResponse.json(
        { error: '매칭 글을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }
    console.error('Error fetching match post:', error);
    return NextResponse.json(
      { error: '매칭 글을 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (isAuthOutage(authError)) {
    console.error('Auth server did not answer:', authError);
    return NextResponse.json({ error: '매칭 글을 불러오는데 실패했습니다.' }, { status: 500 });
  }
  let applications = null;
  let myStatus: ApplicationStatus | null = null;
  let showContact = false;

  if (user) {
    if (user.id === post.author_id) {
      const { data: apps, error: appsError } = await supabase
        .from('match_applications')
        .select('*')
        .eq('post_id', id)
        .order('created_at', { ascending: true });
      if (appsError) {
        console.error('Error fetching match applications:', appsError);
        return NextResponse.json({ error: '매칭 글을 불러오는데 실패했습니다.' }, { status: 500 });
      }
      applications = apps;
      showContact = true;
    } else {
      const { data: myApp, error: myAppError } = await supabase
        .from('match_applications')
        .select('id, status')
        .eq('post_id', id)
        .eq('applicant_id', user.id)
        .maybeSingle();
      if (myAppError) {
        console.error('Error fetching own match application:', myAppError);
        return NextResponse.json({ error: '매칭 글을 불러오는데 실패했습니다.' }, { status: 500 });
      }
      myStatus = myApp?.status ?? null;
      showContact = myStatus === 'accepted';
    }
  }

  let contact: PostContact | null = null;
  if (showContact) {
    try {
      contact = await readContact(supabase, 'match', id);
    } catch (contactError) {
      console.error('Error fetching match contact:', contactError);
      return NextResponse.json({ error: '매칭 글을 불러오는데 실패했습니다.' }, { status: 500 });
    }
  }

  return NextResponse.json({
    post: {
      ...post,
      contact_type: contact?.contact_type ?? null,
      contact_info: contact?.contact_info ?? null,
      has_applied: myStatus !== null,
      my_application_status: myStatus,
      applications,
    },
  });
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: '로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: '매칭 글 ID가 필요합니다.' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const {
      play_date,
      play_time_start,
      play_time_end,
      location_type,
      court_id,
      court_name,
      district,
      match_type,
      ntrp_min,
      ntrp_max,
      skill_level,
      max_participants,
      cost_per_person,
      title,
      description,
      status,
    } = body;

    if (!play_date || !play_time_start || !court_name || !district || !match_type || !title) {
      return NextResponse.json(
        { error: '필수 정보가 누락되었습니다.' },
        { status: 400 }
      );
    }

    // 날짜가 잘못 저장된 글도 마감하거나 취소할 수 있어야 한다.
    if (status === 'open' && !isRealDate(play_date)) {
      return NextResponse.json({ error: '경기 날짜를 확인해주세요.' }, { status: 400 });
    }

    if (status === 'open' && String(play_date) < getKSTDateString()) {
      return NextResponse.json({ error: '경기 날짜가 지나 모집을 열 수 없습니다.' }, { status: 400 });
    }

    if (status === 'open' && hasStarted(play_date, play_time_start)) {
      return NextResponse.json({ error: '경기 시간이 지나 모집을 열 수 없습니다.' }, { status: 400 });
    }

    if (!VALID_MATCH_TYPES.includes(match_type)) {
      return NextResponse.json(
        { error: '올바르지 않은 경기 유형입니다.' },
        { status: 400 }
      );
    }

    if (typeof title !== 'string' || charCount(title) < 2 || title.length > 100) {
      return NextResponse.json(
        { error: '제목은 2~100자 사이로 작성해주세요.' },
        { status: 400 }
      );
    }

    if (description && (typeof description !== 'string' || description.length > 500)) {
      return NextResponse.json(
        { error: '설명은 500자 이하로 작성해주세요.' },
        { status: 400 }
      );
    }

    if (skill_level && !VALID_MATCH_SKILL_FILTERS.includes(skill_level)) {
      return NextResponse.json(
        { error: '올바르지 않은 실력 수준입니다.' },
        { status: 400 }
      );
    }

    const participants = Number(max_participants) || 1;
    if (participants < 1 || participants > 3) {
      return NextResponse.json(
        { error: '모집 인원은 1~3명 사이여야 합니다.' },
        { status: 400 }
      );
    }

    const contact = parseContact(body);
    if (contact.action === 'invalid') {
      return NextResponse.json({ error: contact.error }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {
      play_date,
      play_time_start,
      play_time_end: play_time_end ?? null,
      location_type: location_type || 'seoul_court',
      court_id: court_id ?? null,
      court_name,
      district,
      match_type,
      ntrp_min: ntrp_min ?? null,
      ntrp_max: ntrp_max ?? null,
      skill_level: skill_level ?? null,
      max_participants: participants,
      cost_per_person: cost_per_person ?? null,
      title,
      description: description ?? null,
      updated_at: new Date().toISOString(),
    };

    if (status && ['open', 'closed', 'completed', 'cancelled'].includes(status)) {
      updateData.status = status;
    }

    const cancelling = updateData.status === 'cancelled';
    const { data: applicants, error: applicantsError } = cancelling
      ? await acceptedApplicants(supabase, id)
      : { data: [], error: null };
    if (applicantsError) {
      console.error('Error reading applicants before cancelling:', applicantsError);
      return NextResponse.json({ error: '매칭을 취소하지 못했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 });
    }

    // 상태는 진행 중인 글에서만 바뀐다. 취소한 글이 되살아나거나 알림이 두 번 가지 않는다.
    const update = supabase
      .from('match_posts')
      .update(updateData)
      .eq('id', id)
      .eq('author_id', user.id);
    const { data, error } = await (updateData.status ? update.in('status', ACTIVE_STATUSES) : update)
      .select(MATCH_POST_COLUMNS)
      .single();

    if (error) {
      if (error.code === 'PGRST116' && updateData.status) {
        return NextResponse.json({ error: '이미 끝났거나 취소된 매칭입니다.' }, { status: 409 });
      }
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: '매칭 글을 찾을 수 없습니다.' },
          { status: 404 }
        );
      }
      if (error.message === 'full') {
        return NextResponse.json(
          { error: '모집 인원이 이미 차서 다시 열 수 없습니다.' },
          { status: 409 }
        );
      }
      if (error.message === 'too_small') {
        return NextResponse.json(
          { error: '모집 인원은 이미 수락한 인원보다 적을 수 없습니다.' },
          { status: 409 }
        );
      }
      console.error('Error updating match post:', error);
      return NextResponse.json(
        { error: '매칭 글 수정에 실패했습니다.' },
        { status: 500 }
      );
    }

    if (cancelling) notifyCancelled(applicants ?? [], data, `/matching/${id}`);

    try {
      await writeContact(supabase, 'match', id, contact);
    } catch (contactError) {
      console.error('Error saving match contact:', contactError);
      return NextResponse.json({ error: '연락처 저장에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ post: data });
  } catch {
    return NextResponse.json(
      { error: '잘못된 요청입니다.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: '로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: '매칭 글 ID가 필요합니다.' },
      { status: 400 }
    );
  }

  // 글을 지우면 신청도 함께 지워지므로 알릴 사람을 먼저 읽는다.
  const { data: applicants, error: applicantsError } = await acceptedApplicants(supabase, id);
  const { data: deleted, error } = applicantsError
    ? { data: null, error: applicantsError }
    : await supabase
      .from('match_posts')
      .delete()
      .eq('id', id)
      .eq('author_id', user.id)
      .select('status, play_date, play_time_start, court_name')
      .maybeSingle();

  if (error) {
    console.error('Error deleting match post:', error);
    return NextResponse.json(
      { error: '매칭 글 삭제에 실패했습니다.' },
      { status: 500 }
    );
  }

  if (deleted && ACTIVE_STATUSES.includes(deleted.status)) notifyCancelled(applicants ?? [], deleted, '/matching');

  return NextResponse.json({ success: true });
}
