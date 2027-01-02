import { useCallback, useRef, useState } from 'react';
import { newRequestId, RequestError, sendJson } from '@/lib/utils/sendJson';

export const EDITS_LOST_MESSAGE = '앞서 보낸 내용이 이미 저장되어 있었습니다. 그 뒤에 고친 내용은 반영되지 않았으니 확인해주세요.';

/**
 * 새 글을 저장하는 요청. 화면을 연 동안 같은 번호를 보내 두 번 저장되지 않게 한다.
 * 답을 받지 못한 앞 요청이 이미 저장됐고 그사이 내용을 고쳤으면 editsLost가 true이다.
 */
export function useCreateRequest() {
  const [requestId] = useState(newRequestId);
  // 저장됐는지 모르는 채로 남은 내용들
  const unsure = useRef<string[]>([]);

  return useCallback(async <T>(url: string, payload: object, fallback: string) => {
    const body = JSON.stringify(payload);
    try {
      const data = await sendJson<T & { repeated?: boolean }>(url, 'POST', { ...payload, request_id: requestId }, fallback);
      return { data, editsLost: data.repeated === true && unsure.current.some((sent) => sent !== body) };
    } catch (error) {
      if (!(error instanceof RequestError && error.status < 500)) unsure.current.push(body);
      throw error;
    }
  }, [requestId]);
}
