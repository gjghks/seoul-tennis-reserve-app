import { charCount } from '@/lib/utils/sanitize';
import { PAGE_BEYOND_END } from '@/lib/postgrest';
import { NextRequest, NextResponse } from 'next/server';
import { isAuthOutage } from '@/lib/authOutage';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { transferPriceError } from '@/lib/transferPrice';
import { BAD_REQUEST_ID, insertOnce, isRequestId, repeatedFlag, REQUEST_ID_TAKEN } from '@/lib/insertOnce';
import { createRateLimiter } from '@/lib/rateLimit';
import { requireNickname } from '@/lib/nickname';
import { TRANSFER_COLUMNS, TRANSFER_PAGE_SIZE, VALID_TRANSFER_STATUSES } from '@/lib/constants/transfers';
import { parseContact, readContact, writeContact } from '@/lib/postContacts';
import { getKSTDateString, toDateTimeLocalValue } from '@/lib/date';
import { isRealDate } from '@/lib/utils/realDate';
import { hasStarted, isPlayTimeRange } from '@/lib/playTime';
import type { TransferStatus } from '@/lib/constants/transfers';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15 });

/** 그사이 글이 줄어 요청한 쪽이 없을 때 PostgREST가 주는 오류. 화면은 빈 목록을 받으면 첫 쪽으로 돌아간다. */

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();

  const { searchParams } = new URL(request.url);
  const district = searchParams.get('district');
  const status = searchParams.get('status');
  const myPosts = searchParams.get('my') === 'true';
  const limitParam = searchParams.get('limit');
  const offsetParam = searchParams.get('offset');

  const limit = Math.min(Math.max(1, Number(limitParam) || TRANSFER_PAGE_SIZE), 100);
  const offset = Math.max(0, Number(offsetParam) || 0);

  if (myPosts) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (isAuthOutage(authError)) {
      console.error('Auth server did not answer:', authError);
      return NextResponse.json({ error: '내 양도를 불러오는데 실패했습니다.' }, { status: 500 });
    }
    if (!user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { data: interests, error: interestsError } = await supabase
      .from('transfer_interests')
      .select('transfer_id')
      .eq('buyer_id', user.id);
    if (interestsError) {
      console.error('Error fetching transfer interests:', interestsError);
      return NextResponse.json({ error: '내 양도를 불러오는데 실패했습니다.' }, { status: 500 });
    }
    const interestedIds = (interests || []).map((i: { transfer_id: string }) => i.transfer_id);

    let myQuery = supabase
      .from('court_transfers')
      .select(TRANSFER_COLUMNS, { count: 'exact' })
      .order('created_at', { ascending: false });

    if (interestedIds.length > 0) {
      myQuery = myQuery.or(`seller_id.eq.${user.id},id.in.(${interestedIds.join(',')})`);
    } else {
      myQuery = myQuery.eq('seller_id', user.id);
    }

    const { data, count, error } = await myQuery.range(offset, offset + limit - 1);

    if (error?.code === PAGE_BEYOND_END) return NextResponse.json({ transfers: [], total: 0 });
    if (error) {
      console.error('Error fetching my transfers:', error);
      return NextResponse.json({ error: '내 양도를 불러오는데 실패했습니다.' }, { status: 500 });
    }

    const transfers = (data || []).map((transfer) => ({
      ...transfer,
      is_seller: transfer.seller_id === user.id,
      has_interest: interestedIds.includes(transfer.id),
    }));

    return NextResponse.json({ transfers, total: count ?? 0 });
  }

  let query = supabase
    .from('court_transfers')
    .select(TRANSFER_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (district) {
    query = query.eq('district', district);
  }

  const shownStatus = VALID_TRANSFER_STATUSES.includes(status as TransferStatus) ? (status as TransferStatus) : 'available';
  query = query.eq('status', shownStatus);
  if (shownStatus === 'available') {
    // 이미 시작한 경기는 자정에 만료되기 전이라도 관심 표시를 받지 않으므로 보여주지 않는다.
    const [today, time] = toDateTimeLocalValue(new Date()).split('T');
    query = query.or(`play_date.gt.${today},and(play_date.eq.${today},play_time_start.gt."${time}")`);
  }

  const { data, count, error } = await query.range(offset, offset + limit - 1);

  if (error?.code === PAGE_BEYOND_END) return NextResponse.json({ transfers: [], total: 0 });
  if (error) {
    console.error('Error fetching transfers:', error);
    return NextResponse.json(
      { error: '양도 목록을 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ transfers: data || [], total: count ?? 0 });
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
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    if (!isRequestId(body.request_id)) {
      return NextResponse.json({ error: BAD_REQUEST_ID }, { status: 400 });
    }
    const {
      court_id, court_name, district, play_date,
      play_time_start, play_time_end,
      original_price, asking_price, is_free,
      title, description,
    } = body;

    if (!court_name || !district || !play_date || !play_time_start || !title) {
      return NextResponse.json({ error: '필수 정보가 누락되었습니다.' }, { status: 400 });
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

    if (typeof title !== 'string' || charCount(title) < 2 || title.length > 100) {
      return NextResponse.json({ error: '제목은 2~100자 사이여야 합니다.' }, { status: 400 });
    }

    if (description && typeof description === 'string' && description.length > 500) {
      return NextResponse.json({ error: '설명은 500자 이하로 작성해주세요.' }, { status: 400 });
    }

    const priceError = transferPriceError({ original_price, asking_price, is_free });
    if (priceError) return NextResponse.json({ error: priceError }, { status: 400 });

    const contact = parseContact(body);
    if (contact.action === 'invalid') {
      return NextResponse.json({ error: contact.error }, { status: 400 });
    }
    if (contact.action !== 'save') {
      return NextResponse.json({ error: '연락처를 입력해주세요.' }, { status: 400 });
    }

    const { nickname, response } = await requireNickname(supabase, user.id);
    if (response) return response;

    const { data, error, repeated } = await insertOnce(supabase, 'court_transfers', {
      requestId: body.request_id,
      owner: 'seller_id',
      columns: TRANSFER_COLUMNS,
      row: {
        seller_id: user.id,
        seller_name: nickname,
        court_id: court_id ?? null,
        court_name,
        district,
        play_date,
        play_time_start,
        play_time_end: play_time_end ?? null,
        original_price: original_price ?? 0,
        asking_price: is_free === true ? 0 : asking_price ?? 0,
        is_free: is_free ?? false,
        title,
        description: description ?? null,
      },
    });

    if (error) {
      console.error('Error creating transfer:', error);
      return NextResponse.json({ error: '양도글 작성에 실패했습니다.' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: REQUEST_ID_TAKEN }, { status: 409 });

    try {
      // 앞 요청이 연락처까지 저장했으면 그대로 둔다.
      if (!repeated || !(await readContact(supabase, 'transfer', data.id))) {
        await writeContact(supabase, 'transfer', data.id, contact);
      }
    } catch (contactError) {
      console.error('Error saving transfer contact:', contactError);
      // Don't leave a post behind whose contact the author believes was saved.
      // A repeated request did not create the post, so the next attempt only adds the contact.
      if (!repeated) {
        const { error: cleanupError } = await supabase
          .from('court_transfers')
          .delete()
          .eq('id', data.id)
          .eq('seller_id', user.id);
        if (cleanupError) console.error('Error removing post after contact failure:', cleanupError);
      }
      return NextResponse.json({ error: '양도글 작성에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ transfer: data, ...repeatedFlag(repeated) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
}
