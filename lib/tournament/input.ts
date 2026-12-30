import {
  VALID_SCORING_FORMATS,
  VALID_TOURNAMENT_MATCH_TYPES,
  type ScoringFormat,
  type TournamentMatchType,
} from '@/lib/constants/tournament';

export const PARTICIPANT_LIMITS = [4, 8, 16, 32] as const;

export interface TournamentInput {
  title: string;
  description: string | null;
  match_type: TournamentMatchType;
  scoring_format: ScoringFormat;
  no_ad_scoring: boolean;
  max_participants: number;
  play_date: string;
  location: string | null;
  district: string | null;
  court_name: string | null;
  court_count: number | null;
}

/** 대진을 짠 뒤에는 바꿀 수 없는 항목. */
export const DRAW_FIELDS = ['match_type', 'scoring_format', 'max_participants', 'court_count'] as const;

const TEXT_LIMITS = { location: 100, district: 20, court_name: 100 } as const;

/** 만들기와 수정이 같은 규칙을 쓰도록 양식 전체를 한 번에 확인한다. */
export function readTournamentInput(body: unknown): { data: TournamentInput } | { error: string } {
  if (typeof body !== 'object' || body === null) return { error: '잘못된 요청입니다.' };
  const b = body as Record<string, unknown>;

  const title = typeof b.title === 'string' ? b.title.trim() : '';
  if (!title || title.length > 100) return { error: '대회명은 1~100자로 입력해주세요.' };

  const description = b.description ?? null;
  if (description !== null && (typeof description !== 'string' || description.length > 2000)) {
    return { error: '설명은 2000자 이하여야 합니다.' };
  }
  if (!VALID_TOURNAMENT_MATCH_TYPES.includes(b.match_type as TournamentMatchType)) return { error: '경기 종류를 선택해주세요.' };
  if (!VALID_SCORING_FORMATS.includes(b.scoring_format as ScoringFormat)) return { error: '스코어 형식을 선택해주세요.' };
  if (!PARTICIPANT_LIMITS.includes(b.max_participants as 4)) return { error: '최대 참가 수는 4, 8, 16, 32 중에서 골라주세요.' };

  const date = typeof b.play_date === 'string' ? b.play_date : '';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(date)) {
    return { error: '경기 날짜를 확인해주세요.' };
  }

  const text: Record<string, string | null> = {};
  for (const [field, limit] of Object.entries(TEXT_LIMITS)) {
    const value = b[field] ?? null;
    if (value !== null && (typeof value !== 'string' || value.length > limit)) return { error: '장소 정보가 너무 깁니다.' };
    text[field] = value?.trim() || null;
  }

  const courts = b.court_count ?? null;
  if (courts !== null && (!Number.isInteger(courts) || (courts as number) < 1 || (courts as number) > 20)) {
    return { error: '코트 수는 1~20 사이여야 합니다.' };
  }

  return {
    data: {
      title,
      description: description?.trim() || null,
      match_type: b.match_type as TournamentMatchType,
      scoring_format: b.scoring_format as ScoringFormat,
      no_ad_scoring: b.no_ad_scoring === true,
      max_participants: b.max_participants as number,
      play_date: date,
      location: text.location,
      district: text.district,
      court_name: text.court_name,
      court_count: courts as number | null,
    },
  };
}
