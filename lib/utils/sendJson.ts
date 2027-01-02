export const OFFLINE_MESSAGE = '네트워크 연결을 확인한 뒤 다시 시도해주세요.';

export class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/**
 * 우리 API에 요청을 보낸다. 실패하면 화면에 그대로 보여줄 수 있는 한국어 문구를 담은 오류를 던진다.
 * 서버가 보낸 문구가 있으면 그것을, 없으면(HTML 오류 화면 등) fallback을 쓴다.
 */
export async function sendJson<T = unknown>(url: string, method: string, body: unknown, fallback: string): Promise<T> {
  const res = await fetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => { throw new Error(OFFLINE_MESSAGE); });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new RequestError(typeof data?.error === 'string' && data.error ? data.error : fallback, res.status, data?.code);
  }
  return res.json().catch(() => { throw new Error(OFFLINE_MESSAGE); });
}

/**
 * 글쓰기 화면을 열 때 한 번 만드는 번호. 답을 받지 못해 다시 보내도 서버가 같은 글로 알아본다.
 * https나 localhost가 아니면 만들 수 없어 undefined이고, 그때는 번호 없이 보낸다.
 */
export const newRequestId = (): string | undefined => globalThis.crypto?.randomUUID?.();
