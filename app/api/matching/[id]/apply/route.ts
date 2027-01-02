import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { requireNickname } from '@/lib/nickname';
import { sendPushToUser } from '@/lib/pushNotification';
import { getKSTDateString } from '@/lib/date';
import { hasStarted } from '@/lib/playTime';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

const DB_ERRORS: Record<string, [message: string, status: number]> = {
  not_found: ['신청 내역을 찾을 수 없습니다.', 404],
  decided: ['이미 처리된 신청입니다.', 409],
  full: ['모집 인원이 이미 찼습니다.', 409],
  not_open: ['이미 끝났거나 취소된 매칭입니다.', 409],
};

function dbFailure(error: { message: string }) {
  const known = DB_ERRORS[error.message];
  if (!known) console.error('[matching] save failed:', error.message);
  const [message, status] = known ?? ['처리하지 못했습니다. 잠시 후 다시 시도해주세요.', 500];
  return NextResponse.json({ error: message }, { status });
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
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

  const { id: postId } = await context.params;
  if (!postId) {
    return NextResponse.json(
      { error: '매칭 글 ID가 필요합니다.' },
      { status: 400 }
    );
  }

  const { data: post } = await supabase
    .from('match_posts')
    .select('author_id, status, play_date, play_time_start')
    .eq('id', postId)
    .single();

  if (!post) {
    return NextResponse.json(
      { error: '매칭 글을 찾을 수 없습니다.' },
      { status: 404 }
    );
  }

  if (post.author_id === user.id) {
    return NextResponse.json(
      { error: '본인이 작성한 매칭 글에는 신청할 수 없습니다.' },
      { status: 400 }
    );
  }

  if (post.status !== 'open' || post.play_date < getKSTDateString() || hasStarted(post.play_date, post.play_time_start)) {
    return NextResponse.json(
      { error: '모집이 마감된 매칭 글입니다.' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const message = body.message || null;

    if (message && (typeof message !== 'string' || message.length > 200)) {
      return NextResponse.json(
        { error: '메시지는 200자 이하로 작성해주세요.' },
        { status: 400 }
      );
    }

    const { nickname, response } = await requireNickname(supabase, user.id);
    if (response) return response;

    const { data, error } = await supabase
      .from('match_applications')
      .insert([{
        post_id: postId,
        applicant_id: user.id,
        applicant_name: nickname,
        message,
      }])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: '이미 신청한 매칭 글입니다.' },
          { status: 409 }
        );
      }
      // 위에서 확인한 뒤에 마감되면 DB가 거절한다.
      if (error.code === '42501' && error.message.includes('row-level security')) {
        return NextResponse.json({ error: '모집이 마감된 매칭 글입니다.' }, { status: 400 });
      }
      console.error('Error applying to match:', error);
      return NextResponse.json(
        { error: '매칭 신청에 실패했습니다.' },
        { status: 500 }
      );
    }

    sendPushToUser(post.author_id, {
      title: '🎾 매칭 신청',
      body: `${nickname}님이 매칭에 신청했습니다`,
      url: `/matching/${postId}`,
    });

    return NextResponse.json({ application: data }, { status: 201 });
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

  const { id: postId } = await context.params;

  const { data: authorId, error } = await supabase.rpc('match_withdraw_application', { p_post: postId });
  if (error) return dbFailure(error);

  // 앞으로 할 경기에서 수락된 사람이 빠졌을 때만 작성자 id가 온다.
  if (authorId) {
    sendPushToUser(authorId, {
      title: '매칭 참가 취소',
      body: '수락한 참가자가 신청을 취소했습니다. 모집 상태를 확인하세요',
      url: `/matching/${postId}`,
    });
  }

  return NextResponse.json({ success: true });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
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

  const { id: postId } = await context.params;

  try {
    const body = await request.json();
    const { application_id, status } = body;

    if (!application_id || !status) {
      return NextResponse.json(
        { error: '신청 ID와 상태가 필요합니다.' },
        { status: 400 }
      );
    }

    if (!['accepted', 'rejected'].includes(status)) {
      return NextResponse.json(
        { error: '올바르지 않은 상태입니다.' },
        { status: 400 }
      );
    }

    const { data: applicantId, error } = await supabase.rpc('match_decide_application', {
      p_post: postId,
      p_application: application_id,
      p_status: status,
    });
    if (error) return dbFailure(error);

    if (applicantId) {
      const notifTitle = status === 'accepted' ? '✅ 매칭 수락' : '매칭 거절';
      const notifBody =
        status === 'accepted'
          ? '매칭 신청이 수락되었습니다!'
          : '매칭 신청이 거절되었습니다';

      sendPushToUser(applicantId, {
        title: notifTitle,
        body: notifBody,
        url: `/matching/${postId}`,
      });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: '잘못된 요청입니다.' },
      { status: 400 }
    );
  }
}
