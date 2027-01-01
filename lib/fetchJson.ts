/** 서버가 답한 오류. 상태 번호로 '없음'과 '불러오지 못함'을 구분한다. */
export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** SWR에서 쓰는 읽기. 오류 응답을 자료로 여기지 않는다. */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}

export const isNotFound = (error: unknown) => error instanceof HttpError && error.status === 404;
