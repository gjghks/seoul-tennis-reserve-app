/** 로그인 뒤 돌아올 주소. 대회 공유 주소는 열람 권한이라 로그인 주소에 싣지 않는다. */
export function loginUrl(pathname: string): string {
  if (pathname === '/' || pathname.startsWith('/tournaments/share/')) return '/login';
  return `/login?redirect=${encodeURIComponent(pathname)}`;
}
