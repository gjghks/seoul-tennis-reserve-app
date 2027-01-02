import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { computeAllDistrictStats } from '@/lib/utils/districtStats';

vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ data: undefined, mutate: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import CompareContent from './CompareContent';

// 검색 엔진과 스크립트가 돌기 전의 화면은 서버가 보낸 HTML을 그대로 본다.
it('서버가 보낸 HTML에 요약 숫자가 0이 아니라 실제 값으로 들어 있다', () => {
  const court = (id: string, AREANM: string) => ({
    SVCID: id, SVCNM: id, SVCSTATNM: '접수중', AREANM, PLACENM: `시설 ${id}`, PAYATNM: '무료', V_MIN: '06:00', V_MAX: '22:00',
  }) as SeoulService;
  const stats = computeAllDistrictStats([court('A', '중구'), court('B', '중구'), court('C', '강남구')], '2026-12-31T14:00:00.000Z');
  const text = renderToString(<CompareContent savedStats={stats} />).replace(/<[^>]+>/g, '');
  expect(text).toContain('3곳전체 시설');
  expect(text).toContain('3곳예약 가능');
  expect(text).toContain('2운영 지역');
  expect(text).toContain('평균 예약가능률100%');
});

it('휴대폰에서도 구 이름과 상세 버튼이 한 줄로 나온다', () => {
  const stats = computeAllDistrictStats([{ SVCID: 'A', SVCNM: 'A', SVCSTATNM: '접수중', AREANM: '중구', PLACENM: 'A', PAYATNM: '무료' } as SeoulService], '2026-12-31T14:00:00.000Z');
  const box = document.createElement('div');
  box.innerHTML = renderToString(<CompareContent savedStats={stats} />);
  const cells = Array.from(box.querySelectorAll('tbody tr:first-child td'));
  expect(cells[0].className).toContain('whitespace-nowrap');
  expect(cells.at(-1)!.querySelector('a')!.className).toContain('whitespace-nowrap');
});
