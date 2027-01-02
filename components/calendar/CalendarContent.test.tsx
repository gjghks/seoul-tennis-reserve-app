import { act, fireEvent, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ data: undefined, mutate: vi.fn() }) }));
const theme = vi.hoisted(() => ({ isNeoBrutalism: false }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => theme }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string, minimal: string) => (theme.isNeoBrutalism ? neo : minimal) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
// 합계만 확인한다. jsdom은 requestAnimationFrame과 performance.now의 기준이 달라 움직이는 시간이 일정하지 않다.
vi.mock('@/lib/hooks/useCountUp', () => ({ useCountUp: (target: number) => target }));

import CalendarContent from './CalendarContent';

const court = (id: string, status: string, begin: string, end: string) => ({
  SVCID: `S-${id}`, SVCNM: `코트 ${id}`, SVCSTATNM: status, AREANM: '중구', PLACENM: '시설', PAYATNM: '유료',
  RCPTBGNDT: `${begin} 00:00:00.0`, RCPTENDDT: `${end} 23:59:00.0`, SVCURL: '',
}) as SeoulService;
// 오늘은 1월 15일. 모두 접수 기간 안이지만 지금 예약할 수 있는 곳은 OPEN뿐이다.
const COURTS = [
  court('OPEN', '접수중', '2027-01-10', '2027-01-20'),
  court('FULL', '예약마감', '2027-01-10', '2027-01-20'),
  court('PAUSED', '예약일시중지', '2027-01-10', '2027-01-20'),
  court('CLOSED', '접수종료', '2027-01-10', '2027-01-20'),
  court('NEXT', '안내중', '2027-02-01', '2027-02-10'),
];
const page = <CalendarContent courts={COURTS} updatedAt="2027-01-15T02:50:00.000Z" />;
const clickDay = (day: number) => fireEvent.click(screen.getAllByText(String(day)).find((el) => el.closest('button.aspect-square'))!);
const listed = () => Array.from(document.body.textContent!.matchAll(/코트 ([A-Z]+)/g), (m) => m[1]);
const summary = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

beforeEach(() => { window.history.replaceState(null, '', '/'); vi.useFakeTimers({ now: new Date('2027-01-15T03:00:00Z'), toFake: ['Date'] }); });
afterEach(() => { theme.isNeoBrutalism = false; vi.useRealTimers(); document.body.innerHTML = ''; });

it('오늘은 지금 접수중인 회차만 센다', () => {
  render(page);
  expect(summary('오늘 접수중')).toBe('1개');
  clickDay(15);
  expect(document.body.textContent).toContain('2027.01.15 지금 접수중 (1개)');
  expect(listed()).toEqual(['OPEN']);
});

it('앞으로의 날짜는 접수가 끝난 회차를 빼고, 마감된 회차는 상태와 함께 남긴다', () => {
  render(page);
  clickDay(16);
  expect(document.body.textContent).toContain('2027.01.16 접수 기간 (3개)');
  expect(listed()).toEqual(['OPEN', 'FULL', 'PAUSED']);
});

it('지난 날짜는 그날 접수 기간이던 회차를 모두 보여준다', () => {
  render(page);
  clickDay(14);
  expect(listed()).toEqual(['OPEN', 'FULL', 'PAUSED', 'CLOSED']);
});

it('이번 달 접수는 같은 회차를 한 번만 센다', () => {
  render(page);
  expect(summary('1월 접수')).toBe('4개');
});

it('일찍 끝난 회차는 앞으로의 달 합계와 최다 접수일에도 넣지 않는다', () => {
  const ended = ['E1', 'E2'].map((id) => court(id, '접수종료', '2027-02-01', '2027-02-10'));
  render(<CalendarContent courts={[...ended, court('SOON', '안내중', '2027-02-20', '2027-02-25')]} updatedAt="2027-01-15T02:50:00.000Z" />);
  fireEvent.click(screen.getByLabelText('다음 달'));
  expect(summary('최다 접수일')).toBe('20일');
  expect(summary('2월 접수')).toBe('1개');
});

it('다른 달을 봐도 오늘 접수중인 수는 그대로다', () => {
  render(page);
  fireEvent.click(screen.getByLabelText('다음 달'));
  expect(summary('오늘 접수중')).toBe('1개');
  expect(summary('2월 접수')).toBe('1개');
});

it('저장되는 HTML에는 오늘 숫자 대신 -를 넣고 이번 달 숫자는 0으로 두지 않는다', () => {
  document.body.innerHTML = renderToString(page);
  expect(summary('오늘 접수중')).toBe('-');
  expect(summary('1월 접수')).toBe('4개');
});

it('지역 선택 상자에 이름이 있다', () => {
  render(page);
  expect(screen.getByRole('combobox', { name: '지역 선택' })).toBeTruthy();
});

it('지난달에 저장된 화면을 이번 달에 열어도 어긋남 없이 이번 달로 바뀐다', async () => {
  const saved = <CalendarContent courts={COURTS} updatedAt="2026-12-31T14:50:00.000Z" />; // 12월 31일 23:50 KST
  vi.setSystemTime(new Date('2026-12-31T14:55:00Z'));
  const container = document.createElement('div');
  container.innerHTML = renderToString(saved);
  document.body.append(container);
  expect(container.textContent).toContain('2026년 12월');

  vi.setSystemTime(new Date('2026-12-31T15:10:00Z')); // 1월 1일 00:10 KST
  const onRecoverableError = vi.fn();
  const root = await act(async () => hydrateRoot(container, saved, { onRecoverableError }));
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(container.textContent).toContain('2027년 1월');
  await act(async () => root.unmount());
});

it('달을 넘기면 해도 바뀌고, 오늘을 누르면 이번 달로 돌아온다', () => {
  render(page);
  const heading = () => screen.getByText(/^\d{4}년 \d+월$/).textContent;
  const [, prev, next] = Array.from(screen.getByRole('button', { name: '오늘' }).parentElement!.querySelectorAll('button'));
  fireEvent.click(prev);
  expect(heading()).toBe('2026년 12월');
  for (let i = 0; i < 13; i++) fireEvent.click(next);
  expect(heading()).toBe('2028년 1월');
  fireEvent.click(screen.getByRole('button', { name: '오늘' }));
  expect(heading()).toBe('2027년 1월');
});

it('화면을 켜 둔 채 달이 바뀌어도 보고 있던 달을 기준으로 움직인다', () => {
  const heading = () => screen.getByText(/^\d{4}년 \d+월$/).textContent;
  const open = () => {
    window.history.replaceState(null, '', '/'); // 뒤로 온 것이 아니라 새로 연 화면
    vi.setSystemTime(new Date('2027-01-31T14:58:00Z')); // 1월 31일 23:58 KST
    const view = render(page);
    vi.setSystemTime(new Date('2027-01-31T15:02:00Z')); // 2월 1일 00:02 KST
    const [, prev, next] = Array.from(screen.getByRole('button', { name: '오늘' }).parentElement!.querySelectorAll('button'));
    return { view, prev, next };
  };

  const a = open();
  fireEvent.click(a.next);
  expect(heading()).toBe('2027년 2월');
  a.view.unmount();

  const b = open();
  fireEvent.click(b.prev);
  expect(heading()).toBe('2026년 12월');
  b.view.unmount();

  open();
  clickDay(20);
  expect(heading()).toBe('2027년 1월');
  expect(document.body.textContent).toContain('2027.01.20');
});

it.each([
  ['토요일', 16, 'text-blue-500'],
  ['일요일', 17, 'text-red-500'],
])('기본 테마에서 노란 오늘 칸은 %s이어도 검은 글자다', (_, day, weekend) => {
  theme.isNeoBrutalism = true;
  vi.setSystemTime(new Date(`2027-01-${day}T03:00:00Z`));
  render(page);
  const cell = (d: number) => screen.getAllByText(String(d)).map((el) => el.closest('button.aspect-square')).find(Boolean)!.className;
  expect(cell(day)).toContain('text-black');
  expect(cell(day)).not.toContain(weekend);
  expect(cell(day + 7)).toContain(weekend);
});

it('코트를 보고 뒤로 와도 고른 달과 날짜, 지역이 남는다', () => {
  const heading = () => screen.getByText(/^\d{4}년 \d+월$/).textContent;
  const first = render(page);
  fireEvent.change(screen.getByLabelText('지역 선택'), { target: { value: '중구' } });
  fireEvent.click(screen.getByLabelText('다음 달'));
  first.unmount();
  const second = render(page);
  expect(heading()).toBe('2027년 2월');
  expect(screen.getByLabelText('지역 선택')).toHaveValue('중구');
  clickDay(3);
  second.unmount();
  render(page);
  expect(heading()).toBe('2027년 2월');
  expect(document.body.textContent).toContain('2027.02.03 접수 기간 (1개)');
});

it('주소의 달이나 지역이 잘못됐으면 처음 화면을 보여준다', () => {
  window.history.replaceState(null, '', '/?date=2027-99&district=busan');
  render(page);
  expect(screen.getByText('2027년 1월')).toBeTruthy();
  expect(screen.getByLabelText('지역 선택')).toHaveValue('all');
});

it('서울시 코트는 접수가 열리고 닫히는 시각까지, 날짜만 오는 코트는 날짜만 적는다', () => {
  const at = (SVCID: string) => ({ ...COURTS[0], SVCID, RCPTBGNDT: '2027-01-10 20:00:00.0', RCPTENDDT: '2027-01-20 00:00:00.0' });
  render(<CalendarContent courts={[at('S-1'), at('XML-1')]} updatedAt="2027-01-15T02:50:00.000Z" />);
  clickDay(16);
  expect(screen.getByText('접수: 2027-01-10 20:00 ~ 2027-01-20 00:00')).toBeTruthy();
  expect(screen.getByText('접수: 2027-01-10 ~ 2027-01-20')).toBeTruthy();
});
