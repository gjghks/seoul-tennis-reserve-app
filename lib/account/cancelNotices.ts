import type { SupabaseClient } from '@supabase/supabase-js';
import { describeErrorSafely } from '@/lib/account/deleteAccount';
import { getKSTComponents, getKSTDateString, parseKST } from '@/lib/date';

interface Appointment {
  id: string;
  play_date: string;
  play_time_start: string;
  court_name: string;
}

type AcceptedApplication = { applicant_id: string; match_posts: Appointment & { author_id: string } };
type AcceptedInterest = { buyer_id: string; court_transfers: Appointment & { seller_id: string } };

export interface CancelNotice {
  userId: string;
  payload: { title: string; body: string; url: string };
}

/** 조회가 늦어져도 탈퇴를 오래 붙잡지 않는다. */
const LOOKUP_TIMEOUT_MS = 5_000;

const isUpcoming = ({ play_date, play_time_start }: Appointment) =>
  parseKST(`${play_date}T${play_time_start.slice(0, 5)}:00`).getTime() > Date.now();

/**
 * 탈퇴하면 사라지는 약속(아직 시작하지 않은 수락된 매칭과 예약된 양도)의 상대에게 보낼 알림.
 * 탈퇴하면 글과 신청이 지워지므로 그 전에 서비스 권한으로 읽는다. 조회가 실패하면 그 알림만 빠지고 오류를 던지지 않는다.
 */
export async function readCancelNotices(client: SupabaseClient, userId: string): Promise<CancelNotice[]> {
  const accepted = async <T>(
    table: 'match_applications' | 'transfer_interests',
    columns: string,
    post: 'match_posts' | 'court_transfers',
    statuses: string[],
    memberColumn: string,
  ): Promise<T[]> => {
    try {
      const { data, error } = await client
        .from(table)
        .select(columns)
        .eq('status', 'accepted')
        .in(`${post}.status`, statuses)
        .gte(`${post}.play_date`, getKSTDateString())
        .eq(memberColumn, userId)
        .abortSignal(AbortSignal.timeout(LOOKUP_TIMEOUT_MS));
      if (error) throw error;
      return data as T[];
    } catch (error) {
      console.error(`[account-deletion] lookup of ${table} by ${memberColumn} failed: ${describeErrorSafely(error)}`);
      return [];
    }
  };

  const applications = (memberColumn: string) => accepted<AcceptedApplication>(
    'match_applications',
    'applicant_id, match_posts!inner(id, author_id, play_date, play_time_start, court_name)',
    'match_posts', ['open', 'closed'], memberColumn,
  );
  const interests = (memberColumn: string) => accepted<AcceptedInterest>(
    'transfer_interests',
    'buyer_id, court_transfers!inner(id, seller_id, play_date, play_time_start, court_name)',
    'court_transfers', ['reserved'], memberColumn,
  );

  const [ownMatches, joinedMatches, ownTransfers, boughtTransfers] = await Promise.all([
    applications('match_posts.author_id'),
    applications('applicant_id'),
    interests('court_transfers.seller_id'),
    interests('buyer_id'),
  ]);

  // 글이 지워지는 쪽은 목록으로, 글이 남는 쪽은 그 글로 연결한다. 문구는 평소의 취소 알림과 같다.
  return [
    ...ownMatches.filter((row) => isUpcoming(row.match_posts)).map(({ applicant_id, match_posts: post }) => {
      const { month, day } = getKSTComponents(post.play_date);
      return {
        userId: applicant_id,
        payload: { title: '매칭 취소', body: `${month}월 ${day}일 ${post.court_name} 매칭이 취소되었습니다`, url: '/matching' },
      };
    }),
    ...joinedMatches.filter((row) => isUpcoming(row.match_posts)).map(({ match_posts: post }) => ({
      userId: post.author_id,
      payload: { title: '매칭 참가 취소', body: '수락한 참가자가 신청을 취소했습니다. 모집 상태를 확인하세요', url: `/matching/${post.id}` },
    })),
    ...ownTransfers.filter((row) => isUpcoming(row.court_transfers)).map(({ buyer_id, court_transfers: transfer }) => {
      const { month, day } = getKSTComponents(transfer.play_date);
      return {
        userId: buyer_id,
        payload: { title: '양도 취소', body: `판매자가 ${month}월 ${day}일 ${transfer.court_name} 양도를 취소했습니다`, url: '/transfers' },
      };
    }),
    ...boughtTransfers.filter((row) => isUpcoming(row.court_transfers)).map(({ court_transfers: transfer }) => ({
      userId: transfer.seller_id,
      payload: { title: '양도 철회', body: '수락한 분이 철회했습니다. 다른 분을 선택할 수 있습니다', url: `/transfers/${transfer.id}` },
    })),
  ];
}
