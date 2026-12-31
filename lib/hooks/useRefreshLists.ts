import { useCallback } from 'react';
import { useSWRConfig } from 'swr';

// 글 하나를 바꾸면 내용이 달라지는 목록. 상세 주소(/api/records/<id>)는 넣지 않는다.
// 지운 글의 상세 화면이 아직 떠 있어, 다시 불러오면 이동하기 전에 "찾을 수 없습니다"가 보인다.
const LISTS = {
  records: ['/api/records', '/api/records/stats', '/api/ladder', '/api/ladder/profile', '/api/ladder/history'],
  matching: ['/api/matching'],
  transfers: ['/api/transfers'],
} as const;

/**
 * 목록은 15~30초 동안 다시 불러오지 않는다. 글을 저장하거나 지운 뒤에 불러,
 * 다음에 목록을 열 때 옛 내용 대신 새로 불러오게 한다.
 */
export function useRefreshLists() {
  const { mutate } = useSWRConfig();
  return useCallback(async (kind: keyof typeof LISTS): Promise<void> => {
    const isList = (key: unknown) =>
      typeof key === 'string' && LISTS[kind].some((path) => key === path || key.startsWith(`${path}?`));
    try {
      await mutate(isList, undefined);
    } catch { /* 화면에 떠 있는 목록이 직접 오류를 보여준다 */ }
  }, [mutate]);
}
