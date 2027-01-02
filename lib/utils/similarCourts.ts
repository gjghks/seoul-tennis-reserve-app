import type { SeoulService } from '@/lib/seoulApi';
import { ADJACENT_DISTRICTS } from '@/lib/constants/districts';
import { isCourtAvailable } from './courtStatus';
import { facilityIdentityOf } from './tennisDistrictStats';

export type SimilarCourt = Pick<
  SeoulService,
  'SVCID' | 'SVCNM' | 'AREANM' | 'PLACENM' | 'SVCSTATNM' | 'PAYATNM' | 'V_MIN' | 'V_MAX'
>;

const MAX_SIMILAR_COURTS = 4;

/**
 * 같은 구, 그다음 인접 구에서 다른 시설을 고른다. 접수 중인 코트가 먼저고 시설마다 하나만 남긴다.
 * 서버에서 골라 카드에 쓰는 값만 넘긴다. 전체 목록을 넘기면 상세 페이지마다 약 600KB가 더 붙는다.
 */
export function pickSimilarCourts(
  current: Pick<SeoulService, 'SVCID' | 'AREANM' | 'PLACENM'>,
  courts: SeoulService[],
): SimilarCourt[] {
  const nearby = new Set([current.AREANM, ...(ADJACENT_DISTRICTS[current.AREANM] ?? [])]);
  const rank = (court: SeoulService) =>
    (court.AREANM === current.AREANM ? 0 : 2) + (isCourtAvailable(court.SVCSTATNM) ? 0 : 1);

  const currentFacility = facilityIdentityOf(current as SeoulService);
  const byFacility = new Map<string, SeoulService>();
  const candidates = courts
    .filter((court) => court.SVCID !== current.SVCID && facilityIdentityOf(court) !== currentFacility && nearby.has(court.AREANM))
    .sort((a, b) => rank(a) - rank(b));
  for (const court of candidates) {
    const facility = facilityIdentityOf(court);
    if (!byFacility.has(facility)) byFacility.set(facility, court);
  }

  return [...byFacility.values()].slice(0, MAX_SIMILAR_COURTS).map(
    ({ SVCID, SVCNM, AREANM, PLACENM, SVCSTATNM, PAYATNM, V_MIN, V_MAX }) =>
      ({ SVCID, SVCNM, AREANM, PLACENM, SVCSTATNM, PAYATNM, V_MIN, V_MAX }),
  );
}
