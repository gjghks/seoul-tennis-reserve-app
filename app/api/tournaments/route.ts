import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { VALID_TOURNAMENT_STATUSES, type TournamentStatus } from '@/lib/constants/tournament';
import { readTournamentInput } from '@/lib/tournament/input';
import { fail, readJson, VIEW_COLUMNS } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

/** 내가 만든 대회 목록. 참가자 이름이 들어 있어 다른 사람의 대회는 보여주지 않는다. */
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('로그인이 필요합니다.', 401);

  const { searchParams } = new URL(request.url);
  const limit = Math.min(Math.max(1, Math.floor(Number(searchParams.get('limit'))) || 20), 100);
  const status = searchParams.get('status') as TournamentStatus;

  let query = supabase.from('tournaments')
    .select(`${VIEW_COLUMNS}, tournament_participants(count)`, { count: 'exact' })
    .eq('creator_id', user.id)
    .order('created_at', { ascending: false });
  if (VALID_TOURNAMENT_STATUSES.includes(status)) query = query.eq('status', status);

  const { data, count, error } = await query.limit(limit);
  if (error) {
    console.error('[tournaments] list failed:', error.message);
    return fail('대회 목록을 불러오지 못했습니다.', 500);
  }
  return NextResponse.json({
    data: (data ?? []).map(({ tournament_participants, ...tournament }) => ({
      ...tournament,
      participant_count: tournament_participants[0]?.count ?? 0,
    })),
    total: count ?? 0,
  });
}

export async function POST(request: NextRequest) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('로그인이 필요합니다.', 401);

  const input = readTournamentInput(await readJson(request));
  if ('error' in input) return fail(input.error, 400);

  const { data, error } = await supabase.from('tournaments')
    .insert({ ...input.data, creator_id: user.id, share_token: crypto.randomUUID() })
    .select('id').single();
  if (error) {
    console.error('[tournaments] create failed:', error.message);
    return fail('대회를 만들지 못했습니다.', 500);
  }
  return NextResponse.json({ id: data.id }, { status: 201 });
}
