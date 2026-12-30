import { NextRequest, NextResponse } from 'next/server';
import { generateSingleEliminationBracket, pairPlayers } from '@/lib/bracket-engine';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { dbFailure, fail, loadEntries, readJson, requireOwner } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const { supabase, tournament } = owner;

  const body = await readJson(request);
  if (!body || typeof body.version !== 'string') return fail('잘못된 요청입니다.', 400);

  let participants;
  try {
    ({ participants } = await loadEntries(supabase, tournament.id));
  } catch (error) {
    return dbFailure(error as Error);
  }

  const mixed = tournament.match_type === 'random_doubles';
  let teams: { id: string; name: string; partner_name: string }[] | null = null;
  if (mixed) {
    // 다시 추첨할 때는 앞서 묶은 짝을 풀고 새로 뽑는다.
    const people = participants.flatMap((p) => (p.partner_name ? [p.name, p.partner_name] : [p.name]));
    if (people.length < 4) return fail('잡복은 4명 이상 필요합니다.', 400);
    if (people.length % 2) return fail(`잡복은 짝수 인원이 필요합니다. 지금은 ${people.length}명입니다.`, 400);
    teams = pairPlayers(people).map(([name, partner_name]) => ({ id: crypto.randomUUID(), name, partner_name }));
  }
  const entries = teams ?? participants.map((p) => ({ id: p.id, seed: p.seed_number }));
  if (entries.length < 2) return fail('참가자가 2명 이상 필요합니다.', 400);

  const drawType = body.draw_type === 'seeded' && !mixed ? 'seeded' : 'random';
  const { matches } = generateSingleEliminationBracket(entries, drawType);
  // 부전승을 뺀 경기만 세어 코트를 돌아가며 배정한다.
  const played = new Map<number, number>();
  const courtFor = (match: (typeof matches)[number]) => {
    if (!tournament.court_count || match.status === 'bye') return null;
    const index = played.get(match.round) ?? 0;
    played.set(match.round, index + 1);
    return (index % tournament.court_count) + 1;
  };

  const { error } = await supabase.rpc('tournament_draw', {
    p_tournament: tournament.id,
    p_version: body.version,
    p_draw_type: drawType,
    p_teams: teams,
    p_matches: matches.map((m) => ({
      id: m.id,
      round: m.round,
      match_number: m.matchNumber,
      participant1_id: m.participant1Id,
      participant2_id: m.participant2Id,
      winner_id: m.winnerId,
      status: m.status,
      next_match_id: m.nextMatchId,
      court_number: courtFor(m),
    })),
  });
  if (error) return dbFailure(error);
  return NextResponse.json({ success: true });
}
