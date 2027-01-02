/** 서울시 도시데이터는 가장 가까운 주요 장소의 값이다. 이보다 멀면 코트 주변이라고 보여주지 않는다. */
const MAX_AREA_DISTANCE_METERS = 1000;

export function isAreaTooFar(matchedAreaDistance: number | undefined): boolean {
  return matchedAreaDistance !== undefined && matchedAreaDistance > MAX_AREA_DISTANCE_METERS;
}
