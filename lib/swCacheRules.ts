/** 모두에게 같은 응답을 주는 API. 서비스 워커가 기기에 저장해도 되는 것은 이것뿐이다. */
const PUBLIC_APIS = [
  'tennis', 'weather', 'air-quality', 'dust-alert', 'living-weather', 'city-data', 'trends', 'popular-courts', 'visit',
];

/** 회원마다 다른 응답일 수 있으면 true. 목록에 없는 새 API는 저장하지 않는 쪽이 기본이다. */
export function isPersonalApi(pathname: string): boolean {
  if (!pathname.startsWith('/api/')) return false;
  return !PUBLIC_APIS.includes(pathname.slice('/api/'.length));
}

/**
 * 다른 사이트로 가는 요청은 서비스 워커가 가로채지 않는다. 워커가 대신 받으면
 * - 지도 타일 같은 외부 이미지는 한 장이 수 MB로 계산되어 저장 공간을 수백 MB 차지하고,
 * - 페이지에서는 허용된 이미지·글꼴도 워커의 connect-src에 없으면 실패하며,
 * - Supabase 응답처럼 회원마다 다른 자료가 기기에 저장된다.
 * Serwist보다 먼저 등록해야 한다.
 */
export function leaveCrossOriginToBrowser(
  event: { request: { url: string }; stopImmediatePropagation: () => void },
  origin: string,
): void {
  if (new URL(event.request.url).origin !== origin) event.stopImmediatePropagation();
}

/**
 * 앱을 처음 열 때 기기에 미리 저장할 public 파일. 알림 아이콘과 코트 사진이 없을 때의 그림만 둔다.
 * 나머지(코트 사진, 설치용 아이콘)는 필요할 때 받는다.
 */
export const PRECACHED_PUBLIC_FILES = [
  'manifest.json',
  'icons/icon-96x96.png',
  'icons/icon-192x192.png',
  'images/court-placeholder.svg',
];
