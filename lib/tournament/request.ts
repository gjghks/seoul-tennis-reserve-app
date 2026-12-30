export class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/** 대회 API를 부르고, 실패하면 서버가 보낸 문구를 담은 오류를 던진다. */
export async function tournamentRequest<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/tournaments${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new RequestError(data.error || '요청을 처리하지 못했습니다.', response.status, data.code);
  return data;
}
