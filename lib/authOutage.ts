/**
 * 로그인 서버가 답하지 못해 로그인했는지 알 수 없다. 로그아웃과 구분하지 않으면
 * 로그인한 회원에게 '신청 없음'이나 '로그인이 필요합니다'라고 잘못 답한다.
 */
export function isAuthOutage(error: { name?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  return error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500 || error.status === 429;
}
