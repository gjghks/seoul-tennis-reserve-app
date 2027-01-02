import { NextRequest, NextResponse } from 'next/server';
import { isMissingRow } from '@/lib/postgrest';
import { isAuthOutage } from '@/lib/authOutage';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { requireNickname } from '@/lib/nickname';
import { getKSTDateString } from '@/lib/date';
import { hasStarted } from '@/lib/playTime';
import { sendPushToUser } from '@/lib/pushNotification';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15 });

type RouteContext = { params: Promise<{ id: string }> };

const INTEREST_ERRORS: Record<string, [number, string]> = {
  taken: [409, '이미 다른 분을 수락했습니다. 먼저 그 수락을 취소해주세요.'],
  decided: [409, '이미 처리된 관심 표시입니다.'],
  not_open: [409, '이미 끝났거나 취소된 양도입니다.'],
  not_found: [404, '관심 표시를 찾을 수 없습니다.'],
};

function interestError(error: { message: string }) {
  const known = INTEREST_ERRORS[error.message];
  if (!known) console.error('Error changing transfer interest:', error);
  const [status, message] = known ?? [500, '처리하지 못했습니다. 잠시 후 다시 시도해주세요.'];
  return NextResponse.json({ error: message }, { status });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id: transferId } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (isAuthOutage(authError)) {
    console.error('Auth server did not answer:', authError);
    return NextResponse.json({ error: '관심 표시를 불러오는데 실패했습니다.' }, { status: 500 });
  }
  if (!user) {
    return NextResponse.json({ myInterest: null, interests: [], isSeller: false });
  }

  const { data: transfer, error: transferError } = await supabase
    .from('court_transfers')
    .select('seller_id')
    .eq('id', transferId)
    .single();

  if (transferError && !isMissingRow(transferError)) {
    console.error('Error fetching transfer interests:', transferError);
    return NextResponse.json({ error: '관심 표시를 불러오는데 실패했습니다.' }, { status: 500 });
  }
  if (!transfer) {
    return NextResponse.json({ error: '양도글을 찾을 수 없습니다.' }, { status: 404 });
  }

  const isSeller = transfer.seller_id === user.id;

  if (isSeller) {
    const { data: interests, error } = await supabase
      .from('transfer_interests')
      .select('*')
      .eq('transfer_id', transferId)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Error fetching transfer interests:', error);
      return NextResponse.json({ error: '관심 표시를 불러오는데 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({
      myInterest: null,
      interests: interests || [],
      isSeller: true,
    });
  }

  const { data: myInterest, error } = await supabase
    .from('transfer_interests')
    .select('*')
    .eq('transfer_id', transferId)
    .eq('buyer_id', user.id)
    .maybeSingle();
  if (error) {
    console.error('Error fetching transfer interests:', error);
    return NextResponse.json({ error: '관심 표시를 불러오는데 실패했습니다.' }, { status: 500 });
  }

  return NextResponse.json({
    myInterest: myInterest || null,
    interests: [],
    isSeller: false,
  });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)) } }
    );
  }

  const { id: transferId } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { data: transfer, error: transferError } = await supabase
    .from('court_transfers')
    .select('seller_id, status, play_date, play_time_start')
    .eq('id', transferId)
    .single();

  if (transferError && !isMissingRow(transferError)) {
    console.error('Error fetching transfer:', transferError);
    return NextResponse.json({ error: '관심 표시에 실패했습니다.' }, { status: 500 });
  }
  if (!transfer) {
    return NextResponse.json({ error: '양도글을 찾을 수 없습니다.' }, { status: 404 });
  }

  if (transfer.seller_id === user.id) {
    return NextResponse.json({ error: '본인의 양도글에는 관심 표시할 수 없습니다.' }, { status: 400 });
  }

  if (transfer.status !== 'available') {
    return NextResponse.json({ error: '양도 가능한 글에만 관심 표시할 수 있습니다.' }, { status: 400 });
  }

  if (transfer.play_date < getKSTDateString() || hasStarted(transfer.play_date, transfer.play_time_start)) {
    return NextResponse.json({ error: '이미 지난 시간의 양도글입니다.' }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const message = body.message || null;

    if (message && (typeof message !== 'string' || message.length > 200)) {
      return NextResponse.json({ error: '메시지는 200자 이하로 작성해주세요.' }, { status: 400 });
    }

    const { nickname, response } = await requireNickname(supabase, user.id);
    if (response) return response;

    const { data, error } = await supabase
      .from('transfer_interests')
      .insert([{
        transfer_id: transferId,
        buyer_id: user.id,
        buyer_name: nickname,
        message,
      }])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: '이미 관심 표시한 양도글입니다.' }, { status: 409 });
      }
      // 위에서 확인한 뒤에 상태가 바뀌면 DB가 거절한다.
      if (error.code === '42501' && error.message.includes('row-level security')) {
        return NextResponse.json({ error: '양도 가능한 글에만 관심 표시할 수 있습니다.' }, { status: 400 });
      }
      console.error('Error expressing interest:', error);
      return NextResponse.json({ error: '관심 표시에 실패했습니다.' }, { status: 500 });
    }

    sendPushToUser(transfer.seller_id, {
      title: '🏷️ 양도 관심 표시',
      body: `${nickname}님이 양도에 관심을 표시했습니다`,
      url: `/transfers/${transferId}`,
    });

    return NextResponse.json({ interest: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)) } }
    );
  }

  const { id: transferId } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { interest_id, status } = body;

    if (!interest_id || !status) {
      return NextResponse.json({ error: '관심 표시 ID와 상태가 필요합니다.' }, { status: 400 });
    }

    if (!['accepted', 'rejected'].includes(status)) {
      return NextResponse.json({ error: '올바르지 않은 상태입니다.' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('transfer_decide_interest', {
      p_transfer: transferId,
      p_interest: interest_id,
      p_status: status,
    });
    if (error) return interestError(error);

    const { buyer_id: buyerId, was_accepted: wasAccepted } = data as { buyer_id: string; was_accepted: boolean };
    const notification =
      status === 'accepted'
        ? { title: '✅ 양도 수락', body: '양도가 수락되었습니다! 연락처를 확인하세요' }
        : wasAccepted
          ? { title: '양도 수락 취소', body: '판매자가 양도 수락을 취소했습니다' }
          : { title: '양도 거절', body: '양도 요청이 거절되었습니다' };
    sendPushToUser(buyerId, { ...notification, url: `/transfers/${transferId}` });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { id: transferId } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { data: sellerId, error } = await supabase.rpc('transfer_withdraw_interest', { p_transfer: transferId });
  if (error) return interestError(error);

  // 수락된 사람이 철회해 글이 다시 열렸을 때만 판매자 id가 온다.
  if (sellerId) {
    sendPushToUser(sellerId, {
      title: '양도 철회',
      body: '수락한 분이 철회했습니다. 다른 분을 선택할 수 있습니다',
      url: `/transfers/${transferId}`,
    });
  }

  return NextResponse.json({ success: true });
}
