import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { checkScore } from '@/lib/tournament/score';
import { dbFailure, fail, isUuid, readJson, requireOwner } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

/**
 * 경기 결과를 저장·수정·삭제(winner_id: null)한다. seen은 입력할 때 화면에 보이던 경기 상태다.
 * 뒤 경기 결과가 지워지는 수정은 confirm 없이 보내면 409와 개수를 돌려준다.
 */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { supabase, tournament } = owner;

  const body = await readJson(request);
  const seen = body?.seen as Record<string, unknown> | undefined;
  if (!body || !isUuid(body.match_id) || !seen || !isUuid(seen.p1) || !isUuid(seen.p2)
    || (seen.winner !== null && !isUuid(seen.winner))) return fail('잘못된 요청입니다.', 400);

  const winner = body.winner_id;
  if (winner !== null && winner !== seen.p1 && winner !== seen.p2) return dbFailure({ message: 'bad_winner' });

  // 점수가 없으면 기권 등으로 승자만 정한 것이다.
  let score: { p1: number; p2: number }[] | null = null;
  if (winner !== null && body.score != null) {
    const problem = checkScore(body.score, winner === seen.p1 ? 1 : 2, tournament.scoring_format);
    if (problem) return fail(problem, 400);
    score = (body.score as { p1: number; p2: number }[]).map(({ p1, p2 }) => ({ p1, p2 }));
  }

  const { error } = await supabase.rpc('tournament_record_result', {
    p_tournament: tournament.id,
    p_match: body.match_id,
    p_winner: winner,
    p_score: score,
    p_seen_winner: seen.winner,
    p_seen_p1: seen.p1,
    p_seen_p2: seen.p2,
    p_confirm: body.confirm === true,
  });
  if (error) return dbFailure(error);
  return NextResponse.json({ success: true });
}
