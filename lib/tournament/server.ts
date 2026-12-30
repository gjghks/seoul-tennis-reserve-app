import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabaseServer';
import type { BracketMatch, SharedTournament, TournamentParticipant } from '@/lib/constants/tournament';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export const fail = (error: string, status: number, extra = {}) => NextResponse.json({ error, ...extra }, { status });
export const NOT_FOUND = '대회를 찾을 수 없습니다.';

/** 화면에 필요한 항목만. 만든 사람 id와 공유 토큰은 넣지 않는다. */
export const VIEW_COLUMNS =
  'id, title, description, match_type, scoring_format, no_ad_scoring, max_participants, status, play_date, location, district, court_name, court_count, updated_at';
const PARTICIPANT_COLUMNS = 'id, name, partner_name, seed_number';
const MATCH_COLUMNS =
  'id, round, match_number, participant1_id, participant2_id, winner_id, score, status, next_match_id, court_number';

export async function loadEntries(supabase: SupabaseClient, tournamentId: string) {
  const [participants, matches] = await Promise.all([
    supabase.from('tournament_participants').select(PARTICIPANT_COLUMNS).eq('tournament_id', tournamentId).order('created_at'),
    supabase.from('tournament_matches').select(MATCH_COLUMNS).eq('tournament_id', tournamentId).order('round').order('match_number'),
  ]);
  if (participants.error) throw participants.error;
  if (matches.error) throw matches.error;
  return {
    participants: participants.data as unknown as TournamentParticipant[],
    matches: matches.data as unknown as BracketMatch[],
  };
}

/** 링크를 가진 사람에게 보여줄 대회. 토큰이 맞을 때만 service role로 읽는다. */
export async function getSharedTournament(token: string): Promise<SharedTournament | null> {
  if (!isUuid(token)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.from('tournaments').select(VIEW_COLUMNS).eq('share_token', token).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const tournament = data as unknown as SharedTournament['tournament'];
  return { tournament, ...(await loadEntries(supabase, tournament.id)) };
}

/** 로그인한 사용자와 RLS가 적용된 클라이언트. 남의 대회는 RLS 때문에 조회되지 않는다. */
export async function requireOwner(id: string) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: fail('로그인이 필요합니다.', 401) } as const;
  if (!isUuid(id)) return { response: fail(NOT_FOUND, 404) } as const;
  const { data, error } = await supabase.from('tournaments').select(`${VIEW_COLUMNS}, share_token`)
    .eq('id', id).eq('creator_id', user.id).maybeSingle();
  if (error) {
    console.error('[tournaments] load failed:', error.message);
    return { response: fail('대회를 불러오지 못했습니다.', 500) } as const;
  }
  if (!data) return { response: fail(NOT_FOUND, 404) } as const;
  return { supabase, tournament: data as unknown as SharedTournament['tournament'] & { share_token: string | null } } as const;
}

const DB_ERRORS: Record<string, [string, number]> = {
  not_found: [NOT_FOUND, 404],
  stale: ['다른 화면에서 내용이 바뀌었습니다. 새로 불러온 내용을 확인한 뒤 다시 해주세요.', 409],
  locked: ['지금 상태에서는 할 수 없습니다.', 409],
  has_results: ['이미 결과가 입력된 경기가 있습니다. 결과를 모두 지운 뒤 다시 해주세요.', 409],
  too_many: ['최대 참가 수를 넘었습니다.', 400],
  not_ready: ['두 참가자가 모두 정해진 경기만 입력할 수 있습니다.', 409],
  bad_winner: ['승자는 해당 경기의 참가자여야 합니다.', 400],
};

/** DB 함수가 돌려준 코드를 사용자 문구로 바꾼다. */
export function dbFailure(error: { message: string }) {
  const [code, count] = error.message.split(':');
  if (code === 'downstream') {
    return fail(`이 경기를 고치면 뒤 경기 ${count}개의 결과가 지워집니다.`, 409, { code, count: Number(count) });
  }
  const known = DB_ERRORS[code];
  if (known) return fail(known[0], known[1], { code });
  console.error('[tournaments] save failed:', error.message);
  return fail('저장하지 못했습니다. 잠시 후 다시 시도해주세요.', 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? body : null;
}
