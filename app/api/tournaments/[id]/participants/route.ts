import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { entryLimit, isTeamEntry, MAX_NAME_LENGTH } from '@/lib/tournament/entries';
import { dbFailure, fail, readJson, requireOwner } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

const readName = (value: unknown) => {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= MAX_NAME_LENGTH ? name : null;
};

/** 참가자 목록 전체를 바꾼다. 대진표가 있으면 지우고 추첨 전으로 돌아간다. */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { supabase, tournament } = owner;

  const body = await readJson(request);
  if (!body || !Array.isArray(body.participants) || typeof body.version !== 'string') return fail('잘못된 요청입니다.', 400);
  if (body.participants.length > entryLimit(tournament.match_type, tournament.max_participants)) {
    return dbFailure({ message: 'too_many' });
  }

  const team = isTeamEntry(tournament.match_type);
  const seeds = new Set<number>();
  const participants = [];
  for (const raw of body.participants) {
    const name = readName(raw?.name);
    const partner_name = team ? readName(raw?.partner_name) : null;
    if (!name || (team && !partner_name)) return fail('참가자 이름을 확인해주세요.', 400);
    const seed_number = tournament.match_type === 'random_doubles' ? null : raw.seed_number ?? null;
    if (seed_number !== null) {
      if (!Number.isInteger(seed_number) || seed_number < 1 || seed_number > 32) return fail('시드는 1~32 사이여야 합니다.', 400);
      if (seeds.has(seed_number)) return fail(`시드 ${seed_number}번이 두 번 있습니다.`, 400);
      seeds.add(seed_number);
    }
    participants.push({ name, partner_name, seed_number });
  }

  const { error } = await supabase.rpc('tournament_save_participants', {
    p_tournament: tournament.id, p_version: body.version, p_participants: participants,
  });
  if (error) return dbFailure(error);
  return NextResponse.json({ success: true });
}
