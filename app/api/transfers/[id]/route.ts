import { NextRequest, NextResponse } from 'next/server';
import { isMissingRow } from '@/lib/postgrest';
import { isAuthOutage } from '@/lib/authOutage';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { TRANSFER_COLUMNS } from '@/lib/constants/transfers';
import { getKSTComponents, parseKST } from '@/lib/date';
import { isRealDate } from '@/lib/utils/realDate';
import { sendPushToUser } from '@/lib/pushNotification';
import { transferPriceError } from '@/lib/transferPrice';
import { parseContact, readContact, writeContact } from '@/lib/postContacts';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from('court_transfers')
    .select(TRANSFER_COLUMNS)
    .eq('id', id)
    .single();

  if (error) {
    if (isMissingRow(error)) {
      return NextResponse.json({ error: '양도글을 찾을 수 없습니다.' }, { status: 404 });
    }
    console.error('Error fetching transfer:', error);
    return NextResponse.json({ error: '양도글을 불러오는데 실패했습니다.' }, { status: 500 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (isAuthOutage(authError)) {
    console.error('Auth server did not answer:', authError);
    return NextResponse.json({ error: '양도글을 불러오는데 실패했습니다.' }, { status: 500 });
  }

  let showContact = false;
  let myInterestStatus: string | null = null;

  if (user) {
    if (data.seller_id === user.id) {
      showContact = true;
    } else {
      const { data: interest, error: interestError } = await supabase
        .from('transfer_interests')
        .select('status')
        .eq('transfer_id', id)
        .eq('buyer_id', user.id)
        .maybeSingle();

      if (interestError) {
        console.error('Error fetching own transfer interest:', interestError);
        return NextResponse.json({ error: '양도글을 불러오는데 실패했습니다.' }, { status: 500 });
      }
      myInterestStatus = interest?.status ?? null;
      showContact = interest?.status === 'accepted';
    }
  }

  if (!showContact) {
    return NextResponse.json({ transfer: data, myInterestStatus });
  }

  try {
    const contact = await readContact(supabase, 'transfer', id);
    return NextResponse.json({ transfer: { ...data, ...contact }, myInterestStatus });
  } catch (contactError) {
    console.error('Error fetching transfer contact:', contactError);
    return NextResponse.json({ error: '양도글을 불러오는데 실패했습니다.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)) },
      }
    );
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { data: existing, error: existingError } = await supabase
    .from('court_transfers')
    .select('seller_id, original_price, asking_price, is_free')
    .eq('id', id)
    .single();

  if (existingError && !isMissingRow(existingError)) {
    console.error('Error fetching transfer to update:', existingError);
    return NextResponse.json({ error: '양도글 수정에 실패했습니다.' }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: '양도글을 찾을 수 없습니다.' }, { status: 404 });
  }

  if (existing.seller_id !== user.id) {
    return NextResponse.json({ error: '본인의 양도글만 수정할 수 있습니다.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const contact = parseContact(body);
    if (contact.action === 'invalid') {
      return NextResponse.json({ error: contact.error }, { status: 400 });
    }
    if (contact.action === 'clear') {
      return NextResponse.json({ error: '연락처를 입력해주세요.' }, { status: 400 });
    }

    // 예약중·양도 가능은 수락과 철회로만 바뀐다. 판매자는 거래를 끝내기만 할 수 있다.
    if (body.status !== undefined && !['completed', 'cancelled'].includes(body.status)) {
      return NextResponse.json({ error: '올바르지 않은 상태입니다.' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };

    const allowedFields = [
      'court_name', 'district', 'play_date', 'play_time_start', 'play_time_end',
      'original_price', 'asking_price', 'is_free', 'title', 'description', 'status',
    ];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    if (body.play_date !== undefined && !isRealDate(body.play_date)) {
      return NextResponse.json({ error: '경기 날짜를 확인해주세요.' }, { status: 400 });
    }

    // 가격을 바꿀 때만 저장된 값과 합쳐 확인한다. 예전 글도 마감하거나 취소할 수 있어야 한다.
    const priceFields = ['original_price', 'asking_price', 'is_free'].filter((field) => field in updateData);
    if (priceFields.some((field) => updateData[field] === null)) {
      return NextResponse.json({ error: '가격을 0원 이상의 숫자로 입력해주세요.' }, { status: 400 });
    }
    if (priceFields.length) {
      const price = { original_price: existing.original_price, asking_price: existing.asking_price, is_free: existing.is_free, ...updateData };
      const priceError = transferPriceError(price);
      if (priceError) return NextResponse.json({ error: priceError }, { status: 400 });
      if (price.is_free === true) updateData.asking_price = 0;
    }

    let query = supabase.from('court_transfers').update(updateData).eq('id', id);
    if (body.status !== undefined) query = query.in('status', ['available', 'reserved']);
    const { data, error } = await query.select(TRANSFER_COLUMNS).single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: '이미 끝났거나 취소된 양도입니다.' }, { status: 409 });
      }
      console.error('Error updating transfer:', error);
      return NextResponse.json({ error: '양도글 수정에 실패했습니다.' }, { status: 500 });
    }

    if (body.status === 'cancelled') {
      const { data: accepted } = await supabase
        .from('transfer_interests')
        .select('buyer_id')
        .eq('transfer_id', id)
        .eq('status', 'accepted')
        .maybeSingle();
      if (accepted) {
        sendPushToUser(accepted.buyer_id, {
          title: '양도 취소',
          body: '판매자가 양도를 취소했습니다',
          url: `/transfers/${id}`,
        });
      }
    }

    try {
      await writeContact(supabase, 'transfer', id, contact);
    } catch (contactError) {
      console.error('Error saving transfer contact:', contactError);
      return NextResponse.json({ error: '연락처 저장에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ transfer: data });
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)) },
      }
    );
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  // 글을 지우면 관심 표시도 함께 지워지므로 알릴 사람을 먼저 읽는다.
  const { data: accepted, error: acceptedError } = await supabase
    .from('transfer_interests')
    .select('buyer_id')
    .eq('transfer_id', id)
    .eq('status', 'accepted')
    .maybeSingle();
  const { data: deleted, error } = acceptedError
    ? { data: null, error: acceptedError }
    : await supabase
      .from('court_transfers')
      .delete()
      .eq('id', id)
      .eq('seller_id', user.id)
      .select('status, play_date, play_time_start, court_name')
      .maybeSingle();

  if (error) {
    console.error('Error deleting transfer:', error);
    return NextResponse.json({ error: '양도글 삭제에 실패했습니다.' }, { status: 500 });
  }

  if (
    accepted && deleted?.status === 'reserved' &&
    parseKST(`${deleted.play_date}T${deleted.play_time_start.slice(0, 5)}:00`).getTime() > Date.now()
  ) {
    const { month, day } = getKSTComponents(deleted.play_date);
    sendPushToUser(accepted.buyer_id, {
      title: '양도 취소',
      body: `판매자가 ${month}월 ${day}일 ${deleted.court_name} 양도를 취소했습니다`,
      url: '/transfers',
    });
  }

  return NextResponse.json({ success: true });
}
