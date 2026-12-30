export type TournamentFormat = 'single_elimination' | 'round_robin' | 'round_robin_playoff';
export type TournamentStatus = 'draft' | 'registration' | 'in_progress' | 'completed' | 'cancelled';
export type TournamentMatchType =
  | 'singles'
  | 'mens_doubles'
  | 'womens_doubles'
  | 'mixed_doubles'
  | 'random_doubles';
export type ScoringFormat = 'games_4' | 'games_6' | 'pro_set_8' | 'tiebreak_10' | 'best_of_3';
export type DrawType = 'random' | 'seeded' | 'manual';
export type BracketMatchStatus = 'pending' | 'in_progress' | 'completed' | 'bye';

/** 화면이 쓰는 대회 정보. 만든 사람 id와 공유 토큰은 들어 있지 않다. */
export interface Tournament {
  id: string;
  title: string;
  description: string | null;
  match_type: TournamentMatchType;
  scoring_format: ScoringFormat;
  no_ad_scoring: boolean;
  max_participants: number;
  status: TournamentStatus;
  play_date: string | null;
  location: string | null;
  district: string | null;
  court_name: string | null;
  court_count: number | null;
  /** 저장할 때 함께 보내 다른 기기의 변경을 덮어쓰지 않게 한다. */
  updated_at: string;
}

export interface TournamentParticipant {
  id: string;
  name: string;
  partner_name: string | null;
  seed_number: number | null;
}

export interface BracketMatch {
  id: string;
  round: number;
  match_number: number;
  participant1_id: string | null;
  participant2_id: string | null;
  winner_id: string | null;
  score: { p1: number; p2: number }[] | null;
  status: BracketMatchStatus;
  next_match_id: string | null;
  court_number: number | null;
}

export interface SharedTournament {
  tournament: Tournament;
  participants: TournamentParticipant[];
  matches: BracketMatch[];
}

/** 만든 사람이 받는 응답. */
export interface OwnedTournament extends SharedTournament {
  share_token: string | null;
}

export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  single_elimination: '토너먼트',
  round_robin: '라운드 로빈 (리그전)',
  round_robin_playoff: '라운드 로빈 + 결선',
};

export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: '준비중',
  registration: '준비중',
  in_progress: '진행중',
  completed: '종료',
  cancelled: '취소',
};

export const TOURNAMENT_MATCH_TYPE_LABELS: Record<TournamentMatchType, string> = {
  singles: '단식',
  mens_doubles: '남복',
  womens_doubles: '여복',
  mixed_doubles: '혼복',
  random_doubles: '잡복',
};

export const SCORING_FORMAT_LABELS: Record<ScoringFormat, string> = {
  games_4: '4게임',
  games_6: '6게임',
  pro_set_8: '8게임 프로세트',
  tiebreak_10: '10포인트 타이브레이크',
  best_of_3: '3세트 매치',
};

export const DRAW_TYPE_LABELS: Record<DrawType, string> = {
  random: '랜덤',
  seeded: '시드 배정',
  manual: '수동 배정',
};

export const BRACKET_MATCH_STATUS_LABELS: Record<BracketMatchStatus, string> = {
  pending: '대기',
  in_progress: '진행중',
  completed: '완료',
  bye: '부전승',
};

export const MIN_PARTICIPANTS = 4;
export const MAX_PARTICIPANTS = 64;

export const VALID_TOURNAMENT_FORMATS: TournamentFormat[] = Object.keys(
  TOURNAMENT_FORMAT_LABELS
) as TournamentFormat[];
export const VALID_TOURNAMENT_STATUSES: TournamentStatus[] = Object.keys(
  TOURNAMENT_STATUS_LABELS
) as TournamentStatus[];
export const VALID_TOURNAMENT_MATCH_TYPES: TournamentMatchType[] = Object.keys(
  TOURNAMENT_MATCH_TYPE_LABELS
) as TournamentMatchType[];
export const VALID_SCORING_FORMATS: ScoringFormat[] = Object.keys(
  SCORING_FORMAT_LABELS
) as ScoringFormat[];
export const VALID_DRAW_TYPES: DrawType[] = Object.keys(DRAW_TYPE_LABELS) as DrawType[];
export const VALID_BRACKET_MATCH_STATUSES: BracketMatchStatus[] = Object.keys(
  BRACKET_MATCH_STATUS_LABELS
) as BracketMatchStatus[];

export const TOURNAMENT_FORMAT_OPTIONS = VALID_TOURNAMENT_FORMATS.map(k => ({
  value: k,
  label: TOURNAMENT_FORMAT_LABELS[k],
}));

export const TOURNAMENT_STATUS_OPTIONS = VALID_TOURNAMENT_STATUSES.map(k => ({
  value: k,
  label: TOURNAMENT_STATUS_LABELS[k],
}));

export const TOURNAMENT_MATCH_TYPE_OPTIONS = VALID_TOURNAMENT_MATCH_TYPES.map(k => ({
  value: k,
  label: TOURNAMENT_MATCH_TYPE_LABELS[k],
}));

export const SCORING_FORMAT_OPTIONS = VALID_SCORING_FORMATS.map(k => ({
  value: k,
  label: SCORING_FORMAT_LABELS[k],
}));

export const DRAW_TYPE_OPTIONS = VALID_DRAW_TYPES.map(k => ({
  value: k,
  label: DRAW_TYPE_LABELS[k],
}));
