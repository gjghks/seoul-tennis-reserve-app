/** 모두에게 같은 응답을 주는 API. 서비스 워커가 기기에 저장해도 되는 것은 이것뿐이다. */
const PUBLIC_APIS = [
  'tennis', 'weather', 'air-quality', 'dust-alert', 'living-weather', 'city-data', 'trends', 'popular-courts', 'visit',
];

/** 회원마다 다른 응답일 수 있으면 true. 목록에 없는 새 API는 저장하지 않는 쪽이 기본이다. */
export function isPersonalApi(pathname: string): boolean {
  if (!pathname.startsWith('/api/')) return false;
  return !PUBLIC_APIS.includes(pathname.slice('/api/'.length));
}
