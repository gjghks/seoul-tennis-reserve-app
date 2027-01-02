import type { SeoulService } from '@/lib/seoulApi';

/** 문장에 넣을 장소 이름. '상위>하위' 경로는 하위만 쓰고, '테니스장'은 이름에 없을 때만 붙인다. */
export function courtPlaceLabel(placeName: string): string {
  const parts = placeName.split('>').map((part) => part.trim()).filter(Boolean);
  const last = parts.pop() ?? '';
  const name = last === '테니스장' ? parts.pop() ?? '' : last;
  return name.includes('테니스장') ? name : `${name} 테니스장`.trim();
}

/** 실내외를 함께 운영하는 곳은 날씨 영향을 받으므로 실외로 본다. */
export function isOutdoorCourt({ SVCNM, PLACENM, DTLCONT }: Pick<SeoulService, 'SVCNM' | 'PLACENM' | 'DTLCONT'>): boolean {
  if (/실내|indoor/i.test(`${SVCNM || ''} ${PLACENM || ''}`)) return false;
  return !/실내|indoor/i.test(DTLCONT || '') || /실외|야외|outdoor/i.test(DTLCONT || '');
}
