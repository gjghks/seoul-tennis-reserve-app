import type { TournamentMatchType } from '@/lib/constants/tournament';

export interface EntryInput {
  name: string;
  partner_name: string | null;
}

export const MAX_NAME_LENGTH = 50;

/** 잡복은 추첨 때 짝을 뽑으므로 사람 이름을 하나씩 받는다. */
export const isTeamEntry = (matchType: TournamentMatchType) =>
  matchType !== 'singles' && matchType !== 'random_doubles';

/** max_participants는 대진표에 올라가는 팀 수다. 잡복은 두 명이 한 팀이 된다. */
export const entryLimit = (matchType: TournamentMatchType, maxParticipants: number) =>
  matchType === 'random_doubles' ? maxParticipants * 2 : maxParticipants;

export const entryUnit = (matchType: TournamentMatchType) => (isTeamEntry(matchType) ? '팀' : '명');

export const entryName = (entry: EntryInput) =>
  entry.partner_name ? `${entry.name} / ${entry.partner_name}` : entry.name;

/** 한 줄에 하나씩 적은 참가자 목록을 읽는다. 잘못된 줄이 있으면 아무것도 넣지 않고 그 줄을 알려준다. */
export function parseEntries(
  text: string,
  matchType: TournamentMatchType
): { entries: EntryInput[]; error: string | null } {
  const entries: EntryInput[] = [];
  const fail = (index: number, reason: string) => ({ entries: [], error: `${index + 1}번째 줄: ${reason}` });

  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim().replace(/^\d{1,3}[.)]\s*/, '');
    if (!line) continue;
    const names = line.split('/').map((name) => name.trim());
    if (isTeamEntry(matchType)) {
      if (names.length !== 2 || !names[0] || !names[1]) return fail(index, '복식은 "이름/파트너"처럼 적어주세요.');
    } else if (names.length !== 1) {
      return fail(index, '한 줄에 한 사람만 적어주세요.');
    }
    if (names.some((name) => name.length > MAX_NAME_LENGTH)) return fail(index, `이름은 ${MAX_NAME_LENGTH}자까지입니다.`);
    entries.push({ name: names[0], partner_name: names[1] ?? null });
  }
  return { entries, error: null };
}
