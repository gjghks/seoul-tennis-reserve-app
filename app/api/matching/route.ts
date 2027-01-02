import { charCount } from '@/lib/utils/sanitize';
import { PAGE_BEYOND_END } from '@/lib/postgrest';
import { NextRequest, NextResponse } from 'next/server';
import { isAuthOutage } from '@/lib/authOutage';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { BAD_REQUEST_ID, insertOnce, isRequestId, repeatedFlag, REQUEST_ID_TAKEN } from '@/lib/insertOnce';
import { createRateLimiter } from '@/lib/rateLimit';
import { requireNickname } from '@/lib/nickname';
import { VALID_MATCH_TYPES } from '@/lib/constants/tennis';
import { MATCH_POST_COLUMNS, VALID_MATCH_SKILL_FILTERS, VALID_POST_STATUSES } from '@/lib/constants/matching';
import { parseContact, readContact, writeContact } from '@/lib/postContacts';
import type { MatchType } from '@/lib/constants/tennis';
import type { MatchPostStatus } from '@/lib/constants/matching';
import { getKSTDateString, toDateTimeLocalValue } from '@/lib/date';
import { isRealDate } from '@/lib/utils/realDate';
import { hasStarted, isPlayTimeRange } from '@/lib/playTime';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15 });

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { searchParams } = new URL(request.url);

  const district = searchParams.get('district');
  const matchType = searchParams.get('match_type');
  const date = searchParams.get('date');
  const status = (searchParams.get('status') || 'open') as MatchPostStatus | 'all';
  const myPosts = searchParams.get('my') === 'true';
  const limitParam = searchParams.get('limit');
  const offsetParam = searchParams.get('offset');

  const limit = Math.min(Math.max(1, Number(limitParam) || 20), 50);
  const offset = Math.max(0, Number(offsetParam) || 0);

  if (myPosts) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (isAuthOutage(authError)) {
      console.error('Auth server did not answer:', authError);
      return NextResponse.json({ error: '내 매칭을 불러오는데 실패했습니다.' }, { status: 500 });
    }
    if (!user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { data: apps, error: appsError } = await supabase
      .from('match_applications')
      .select('post_id')
      .eq('applicant_id', user.id);
    if (appsError) {
      console.error('Error fetching own applications:', appsError);
      return NextResponse.json({ error: '내 매칭을 불러오는데 실패했습니다.' }, { status: 500 });
    }
    const appliedIds = (apps || []).map((a: { post_id: string }) => a.post_id);

    let myQuery = supabase
      .from('match_posts')
      .select(MATCH_POST_COLUMNS, { count: 'exact' })
      .order('created_at', { ascending: false });

    if (appliedIds.length > 0) {
      myQuery = myQuery.or(`author_id.eq.${user.id},id.in.(${appliedIds.join(',')})`);
    } else {
      myQuery = myQuery.eq('author_id', user.id);
    }

    const { data, count, error } = await myQuery.range(offset, offset + limit - 1);

    if (error?.code === PAGE_BEYOND_END) return NextResponse.json({ posts: [], total: 0 });
    if (error) {
      console.error('Error fetching my match posts:', error);
      return NextResponse.json({ error: '내 매칭을 불러오는데 실패했습니다.' }, { status: 500 });
    }

    const posts = (data || []).map((post) => ({
      ...post,
      has_applied: appliedIds.includes(post.id),
      is_author: post.author_id === user.id,
    }));

    return NextResponse.json({ posts, total: count ?? 0 });
  }

  // 끝난 글은 지난 경기까지 최근 것부터, 나머지는 아직 시작하지 않은 가까운 것부터. id는 쪽을 넘겨도 순서가 같게 한다.
  const finished = ['completed', 'closed', 'cancelled'].includes(status);
  let query = supabase
    .from('match_posts')
    .select(MATCH_POST_COLUMNS, { count: 'exact' })
    .order('play_date', { ascending: !finished })
    .order('play_time_start', { ascending: !finished })
    .order('id', { ascending: true });

  if (status !== 'all' && VALID_POST_STATUSES.includes(status)) {
    query = query.eq('status', status);
  } else {
    // 모든 상태: 취소된 글은 고를 때만 보여준다.
    query = query.neq('status', 'cancelled');
  }

  if (district) {
    query = query.eq('district', district);
  }

  if (matchType && VALID_MATCH_TYPES.includes(matchType as MatchType)) {
    query = query.eq('match_type', matchType);
  }

  if (date) {
    query = query.gte('play_date', date);
  } else if (!finished) {
    const [today, time] = toDateTimeLocalValue(new Date()).split('T');
    query = query.or(`play_date.gt.${today},and(play_date.eq.${today},play_time_start.gt."${time}")`);
  }

  const { data, count, error } = await query.range(offset, offset + limit - 1);

  if (error?.code === PAGE_BEYOND_END) return NextResponse.json({ posts: [], total: 0 });
  if (error) {
    console.error('Error fetching match posts:', error);
    return NextResponse.json(
      { error: '매칭 글을 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }

  let appliedPostIds = new Set<string>();
  const { data: { user } } = await supabase.auth.getUser();

  if (user && data && data.length > 0) {
    const postIds = data.map((p: { id: string }) => p.id);
    const { data: userApps } = await supabase
      .from('match_applications')
      .select('post_id')
      .eq('applicant_id', user.id)
      .in('post_id', postIds);

    if (userApps) {
      appliedPostIds = new Set(userApps.map((a: { post_id: string }) => a.post_id));
    }
  }

  const posts = (data || []).map((post) => ({ ...post, has_applied: appliedPostIds.has(post.id) }));

  return NextResponse.json({ posts, total: count ?? 0 });
}

export async function POST(request: NextRequest) {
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

  try {
    const body = await request.json();
    if (!isRequestId(body.request_id)) {
      return NextResponse.json({ error: BAD_REQUEST_ID }, { status: 400 });
    }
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
    } = body;

    if (!play_date || !play_time_start || !court_name || !district || !match_type || !title) {
      return NextResponse.json(
        { error: '필수 정보가 누락되었습니다.' },
        { status: 400 }
      );
    }

    if (!isRealDate(play_date)) {
      return NextResponse.json({ error: '경기 날짜를 확인해주세요.' }, { status: 400 });
    }

    if (play_date < getKSTDateString()) {
      return NextResponse.json({ error: '지난 날짜로는 글을 올릴 수 없습니다.' }, { status: 400 });
    }

    if (hasStarted(play_date, play_time_start)) {
      return NextResponse.json({ error: '이미 지난 시간입니다.' }, { status: 400 });
    }

    if (play_time_end && !isPlayTimeRange(play_time_start, play_time_end)) {
      return NextResponse.json({ error: '종료 시간을 시작 시간 뒤로 골라주세요.' }, { status: 400 });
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

    if (ntrp_min != null && (typeof ntrp_min !== 'number' || ntrp_min < 1.0 || ntrp_min > 7.0)) {
      return NextResponse.json(
        { error: 'NTRP 최소값은 1.0~7.0 사이여야 합니다.' },
        { status: 400 }
      );
    }

    if (ntrp_max != null && (typeof ntrp_max !== 'number' || ntrp_max < 1.0 || ntrp_max > 7.0)) {
      return NextResponse.json(
        { error: 'NTRP 최대값은 1.0~7.0 사이여야 합니다.' },
        { status: 400 }
      );
    }

    const contact = parseContact(body);
    if (contact.action === 'invalid') {
      return NextResponse.json({ error: contact.error }, { status: 400 });
    }

    const { nickname, response } = await requireNickname(supabase, user.id);
    if (response) return response;

    const { data, error, repeated } = await insertOnce(supabase, 'match_posts', {
      requestId: body.request_id,
      owner: 'author_id',
      columns: MATCH_POST_COLUMNS,
      row: {
        author_id: user.id,
        author_name: nickname,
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
      },
    });

    if (error) {
      console.error('Error creating match post:', error);
      return NextResponse.json(
        { error: '매칭 글 작성에 실패했습니다.' },
        { status: 500 }
      );
    }
    if (!data) return NextResponse.json({ error: REQUEST_ID_TAKEN }, { status: 409 });

    try {
      // 앞 요청이 연락처까지 저장했으면 그대로 둔다.
      if (!repeated || !(await readContact(supabase, 'match', data.id))) {
        await writeContact(supabase, 'match', data.id, contact);
      }
    } catch (contactError) {
      console.error('Error saving match contact:', contactError);
      // Don't leave a post behind whose contact the author believes was saved.
      // A repeated request did not create the post, so the next attempt only adds the contact.
      if (!repeated) {
        const { error: cleanupError } = await supabase
          .from('match_posts')
          .delete()
          .eq('id', data.id)
          .eq('author_id', user.id);
        if (cleanupError) console.error('Error removing post after contact failure:', cleanupError);
      }
      return NextResponse.json({ error: '매칭 글 작성에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ post: data, ...repeatedFlag(repeated) }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: '잘못된 요청입니다.' },
      { status: 400 }
    );
  }
}
