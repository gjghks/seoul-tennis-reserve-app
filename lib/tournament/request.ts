import { sendJson } from '@/lib/utils/sendJson';

export { RequestError } from '@/lib/utils/sendJson';

/** 대회 API를 부르고, 실패하면 서버가 보낸 문구를 담은 오류를 던진다. */
export const tournamentRequest = <T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> =>
  sendJson<T>(`/api/tournaments${path}`, method, body, '요청을 처리하지 못했습니다.');
