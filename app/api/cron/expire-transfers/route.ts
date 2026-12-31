import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabaseServer';
import { verifyCronSecret } from '@/lib/cronAuth';
import { getKSTDateString } from '@/lib/date';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  if (!verifyCronSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServiceRoleClient();

    const today = getKSTDateString();

    // 경기 날짜가 지난 매칭 글은 모집을 마감한다. 실패해도 양도 만료는 진행한다.
    const { data: closedPosts, error: matchError } = await supabase
      .from('match_posts')
      .update({ status: 'closed', updated_at: new Date().toISOString() })
      .eq('status', 'open')
      .lt('play_date', today)
      .select('id');

    if (matchError) console.error('Failed to close past match posts:', matchError);

    const { data, error } = await supabase
      .from('court_transfers')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .in('status', ['available', 'reserved'])
      .lt('play_date', today)
      .select('id');

    if (error || matchError) {
      if (error) console.error('Failed to expire transfers:', error);
      return NextResponse.json({ error: 'Failed to expire posts' }, { status: 500 });
    }

    const expiredCount = data?.length ?? 0;

    return NextResponse.json({ ok: true, expiredCount, closedMatchCount: closedPosts?.length ?? 0 });
  } catch (error) {
    console.error('Expire transfers cron error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
