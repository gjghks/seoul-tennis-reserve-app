/** 앱 껍데기(미리 받은 파일, 정적 자원)는 개인정보가 없고 오프라인 실행에 필요하므로 남긴다. */
const KEEP_CACHE = /precache|static|google-fonts/;

/**
 * 서비스 워커가 저장한 조회 결과, 페이지, 이미지를 지운다. 공용 기기에서 로그아웃한 뒤에도
 * 이전 회원의 응답이 오프라인으로 열리는 것을 막는다.
 */
export async function clearSignedInCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const names = await caches.keys();
    await Promise.all(names.filter((name) => !KEEP_CACHE.test(name)).map((name) => caches.delete(name)));
  } catch (error) {
    console.warn('Failed to clear caches on sign-out:', error);
  }
}

export function reloadPage(): void {
  window.location.reload();
}
