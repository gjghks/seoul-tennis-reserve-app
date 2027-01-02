/** 정한 시간 안에 답이 없으면 끊는 fetch. 없어도 되는 DB 조회가 화면을 붙잡지 않게 createClient에 넘긴다. */
export const fetchWithin = (ms: number): typeof fetch => (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(ms) });

/** 없어도 되는 DB 조회를 기다리는 시간 */
export const OPTIONAL_READ_MS = 3_000;
