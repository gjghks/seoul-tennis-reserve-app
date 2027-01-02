import type { SeoulService } from '@/lib/seoulApi';
import { cleanCourtName } from './courtName';
import { facilityIdentityOf, facilityKeyOf } from './tennisDistrictStats';

type CourtRow = Pick<SeoulService, 'SVCID' | 'SVCNM' | 'AREANM' | 'PLACENM'>;
interface RecordCourt {
  court_id: string | null;
  court_name: string;
  district: string | null;
}
interface Facility {
  key: string;
  name: string;
}

const CLOCK = String.raw`\d{1,2}(?::\d{2})?\s*시?`;

/** 예약명에서 날짜, 요일, 시간대, 코트 번호, 예약 안내를 뺀 시설 이름. 남는 것이 없으면 예약명 그대로다. */
export function facilityTitle(name: string): string {
  const title = cleanCourtName(name)
    .replace(/예약\s*\d{1,2}\s*월.*$/, '')
    .replace(/(\d{1,2}\s*\/\s*\d{1,2}\s*)?~\s*\d{0,2}\s*\/\s*\d{1,2}/g, '')
    .replace(new RegExp(`${CLOCK}\\s*~\\s*${CLOCK}`, 'g'), '')
    .replace(/(20)?\d{2}\s*년|20\d{2}/g, '')
    .replace(/^[\s_]*\d+\.\s/, '')
    .replace(/\d{1,2}\s*월(\s*\d{1,2}\s*일)?/g, '')
    .replace(/\d{1,2}\s*일(?![가-힣])/g, '')
    .replace(/(?:[월화수목금토일]\s*[/,·]\s*)*(?:공휴일|휴일|주말|평일|주중|[월화수목금토일]요일)/g, '')
    .replace(/\(\s*[월화수목금토일](\s*[/,·]\s*[월화수목금토일])*\s*\)/g, '')
    .replace(/(새벽|주간|야간|저녁)(할증)?|낮(?![가-힣])/g, '')
    .replace(/제?\d+\s*번\s*(코트|면)|\d+\s*번(?![가-힣\d])|\d+\s*(코트|면)(?![가-힣])|[a-z]\s*(코트|면)(?![가-힣])/gi, '')
    .replace(/(코트\s*)?(이용|접수|대관)(?![가-힣])|까지만?|(?<![가-힣])(및|조명|라이트)(?![가-힣])/g, '')
    .replace(/[([][\s,./·~-]*[)\]]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s_,./·~-]+|[\s_,./·~-]+$/g, '');
  return /[가-힣]{2}/.test(title) ? title : name.trim();
}

/** 장소명이 '기관>시설'이면 시설만. 시설이 '테니스장'뿐이면 기관 이름도 붙인다. */
function placeLabel(court: CourtRow): string {
  const parts = facilityKeyOf(court as SeoulService).replace(/\s*테스트$/, '').split('>').map((part) => part.trim());
  const last = parts[parts.length - 1];
  return last === '테니스장' ? parts.join(' ') : last;
}

/**
 * 경기 기록의 코트가 어느 시설인지 찾는다. 기록에는 회차마다 바뀌는 SVCID와 예약명만 있어서 목록에서
 * SVCID로, 없으면 같은 구의 시설 이름으로 찾는다. 시설이 하나로 정해지지 않으면 합치지 않는다.
 */
export function recordFacilityFinder(courts: CourtRow[]): (record: RecordCourt) => Facility {
  const titleKey = (district: string | null, name: string) => `${district ?? ''}|${facilityTitle(name).replace(/\s/g, '').toLowerCase()}`;
  const byId = new Map<string, Facility>();
  const byTitle = new Map<string, Facility | null>();
  for (const court of courts) {
    if (!court.PLACENM?.trim()) continue;
    const facility = { key: facilityIdentityOf(court as SeoulService), name: placeLabel(court) };
    byId.set(court.SVCID, facility);
    const key = titleKey(court.AREANM, court.SVCNM);
    const known = byTitle.get(key);
    byTitle.set(key, known === undefined || known?.key === facility.key ? facility : null);
  }

  return ({ court_id, court_name, district }) => {
    const key = titleKey(district, court_name);
    const listed = (court_id && byId.get(court_id)) || byTitle.get(key);
    if (listed) return listed;
    if (listed === null) return { key: `${district}|${court_name}`, name: court_name };
    return { key, name: facilityTitle(court_name) };
  };
}
