import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from '@/lib/tournament/server';

export const BAD_REQUEST_ID = '잘못된 요청입니다.';
export const REQUEST_ID_TAKEN = '저장하지 못했습니다. 화면을 새로 연 뒤 다시 시도해주세요.';

/** 글쓰기 화면이 보내는 번호(lib/utils/sendJson.ts의 newRequestId). 없어도 되지만, 있으면 UUID여야 한다. */
export const isRequestId = (value: unknown): value is string | null | undefined =>
  value === undefined || value === null || isUuid(value);

/** 다시 보낸 요청의 답에 붙인다. 그사이 고친 내용은 저장되지 않았으므로 화면이 알릴 수 있어야 한다. */
export const repeatedFlag = (repeated: boolean) => (repeated ? { repeated } : {});

/**
 * 행 하나를 저장한다. 번호가 있으면 새 행의 id로 쓴다.
 * 답을 받지 못한 회원이 같은 번호로 다시 보내면 새로 만들지 않고 이미 저장된 자기 행을 repeated와 함께 돌려준다.
 * data와 error가 모두 null이면 다른 회원의 행이 쓰는 번호이다.
 */
export async function insertOnce(
  supabase: SupabaseClient,
  table: string,
  { row, owner, columns, requestId }: {
    row: Record<string, unknown>;
    /** 행의 주인을 적는 칸 */
    owner: string;
    columns: string;
    requestId: string | null | undefined;
  }
) {
  // 열 목록이 변수라 supabase-js가 행의 모양을 알 수 없다.
  const { data, error } = await supabase.from(table)
    .insert([requestId ? { ...row, id: requestId } : row]).select<string, { id: string }>(columns).single();
  if (!requestId || error?.code !== '23505') return { data, error, repeated: false };

  const stored = await supabase.from(table)
    .select<string, { id: string }>(columns).eq('id', requestId).eq(owner, row[owner]).maybeSingle();
  return { ...stored, repeated: true };
}
