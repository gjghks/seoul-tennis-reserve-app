import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { entryLimit } from '@/lib/tournament/entries';
import { DRAW_FIELDS, readTournamentInput } from '@/lib/tournament/input';
import { dbFailure, fail, loadEntries, readJson, requireOwner } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { share_token, ...tournament } = owner.tournament;
  try {
    return NextResponse.json({ tournament, share_token, ...(await loadEntries(owner.supabase, tournament.id)) });
  } catch (error) {
    console.error('[tournaments] entries failed:', (error as Error).message);
    return fail('대회를 불러오지 못했습니다.', 500);
  }
}

/** 대회 정보를 고치거나({...양식}), 취소·되돌리기({action})를 한다. */
export async function PUT(request: NextRequest, context: RouteContext) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { supabase, tournament } = owner;

  const body = await readJson(request);
  if (!body) return fail('잘못된 요청입니다.', 400);

  let entries;
  try {
    entries = await loadEntries(supabase, tournament.id);
  } catch (error) {
    return dbFailure(error as Error);
  }
  const drawn = entries.matches.length > 0;

  let changes: Record<string, unknown>;
  if (body.action === 'cancel') {
    if (tournament.status === 'completed' || tournament.status === 'cancelled') return dbFailure({ message: 'locked' });
    changes = { status: 'cancelled' };
  } else if (body.action === 'restore') {
    if (tournament.status !== 'cancelled') return dbFailure({ message: 'locked' });
    changes = { status: drawn ? 'in_progress' : 'draft' };
  } else {
    // 양식을 연 뒤 다른 기기에서 바뀌었으면 옛 값으로 덮어쓰지 않는다.
    if (body.version !== tournament.updated_at) return dbFailure({ message: 'stale' });
    const input = readTournamentInput(body);
    if ('error' in input) return fail(input.error, 400);
    if (drawn && DRAW_FIELDS.some((field) => input.data[field] !== tournament[field])) {
      return fail('추첨한 뒤에는 경기 종류, 스코어 형식, 최대 참가 수, 코트 수를 바꿀 수 없습니다.', 409);
    }
    if (!drawn && entries.participants.length > 0) {
      if (input.data.match_type !== tournament.match_type) {
        return fail('경기 종류를 바꾸려면 먼저 참가자를 모두 지워주세요.', 409);
      }
      if (entries.participants.length > entryLimit(input.data.match_type, input.data.max_participants)) {
        return fail('이미 등록한 참가자가 최대 참가 수보다 많습니다.', 409);
      }
    }
    changes = { ...input.data };
  }

  const { data, error } = await supabase.from('tournaments')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('id', tournament.id).eq('updated_at', tournament.updated_at)
    .select('id');
  if (error) return dbFailure(error);
  if (!data?.length) return dbFailure({ message: 'stale' });
  return NextResponse.json({ id: tournament.id });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { error } = await owner.supabase.from('tournaments').delete().eq('id', owner.tournament.id);
  if (error) return dbFailure(error);
  return NextResponse.json({ success: true });
}
