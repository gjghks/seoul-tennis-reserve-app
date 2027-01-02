import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));

import AboutPage from '@/app/about/page';
import SitemapPage from '@/app/sitemap-page/page';
import LadderGuideContent from './LadderGuideContent';
import RecordsGuideContent from './RecordsGuideContent';
import ReservationGuideContent from './ReservationGuideContent';
import TransfersGuideContent from './TransfersGuideContent';

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

// 계산 규칙: supabase/migrations/20261230000008_ladder_from_records.sql
it('래더 체험은 실제 규칙으로 계산하고 800점 아래로 내려가지 않는다', () => {
  render(<LadderGuideContent />);
  const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  expect(text()).toContain('1200 점');
  expect(screen.getByText('중급 티어').className).not.toContain('text-white');
  press(/승리.*\+20/);
  expect(text()).toContain('1220 점');
  press(/초기화/);
  press(/패배.*-20/);
  expect(text()).toContain('1180 점');
  const lose = screen.getByRole('button', { name: /패배/ });
  for (let i = 0; i < 100; i++) fireEvent.click(lose);
  expect(text()).toContain('800 점');
  expect(text()).toContain('1200점인 상대와 단식');
});

it('기록 가이드는 없는 코트별 승률을 보여주지 않는다', () => {
  render(<RecordsGuideContent />);
  fireEvent.click(screen.getByText('코트별 기록'));
  expect(text()).toContain('가장 많이 방문한 코트');
  expect(text()).toContain('8회 방문');
  expect(text()).not.toMatch(/승률 (75|60|50)%/);
});

// 근거: 월드컵공원·어린이대공원·보라매공원·망원나들목 테니스장의 공식 안내문(2027-01-02 확인)
it('예약 가이드는 이용 2일 전 취소를 전액 환불로 안내하지 않는다', () => {
  render(<ReservationGuideContent />);
  expect(text()).not.toMatch(/2일 전 100%/);
  expect(text()).toContain('6~3일 전 10% 공제, 2~1일 전 30% 공제');
  expect(text()).toContain('더 엄격한 곳도 있으니');
});

it('양도 가이드는 양도를 금지하는 코트가 많다고 알리고, 금지하는 코트를 예로 들지 않는다', () => {
  render(<TransfersGuideContent />);
  expect(screen.getByRole('note')).toHaveTextContent('예약 양도를 금지');
  expect(text()).not.toMatch(/응봉|시민의숲|보라매/);
});

// 근거: 남부·동부도로사업소(1시간), 서남·탄천물재생센터와 마루공원(조명은 온라인 결제만)의 공식 안내문(2027-01-02 확인)
it('예약 가이드는 코트마다 다른 결제 기한과 조명료를 하나로 단정하지 않는다', () => {
  render(<ReservationGuideContent />);
  expect(text()).not.toMatch(/2시간 이내|\+30%/);
  expect(text()).toContain('보통 예약 후 2시간이지만 1시간인 곳도 있습니다');
  expect(text()).toContain('조명료와 결제 방법은 코트마다 다릅니다');
});

it('소개와 사이트맵은 없는 기능을 약속하지 않는다', () => {
  const { unmount } = render(<AboutPage />);
  expect(text()).toContain('구별 시설 수·예약 가능·경쟁률을 한눈에 비교');
  expect(text()).toContain('코트 상세 화면에서 알림을 켠 코트');
  expect(text()).not.toMatch(/예약률·평점|즐겨찾기한 코트의 예약|코트별 전적|세트 스코어/);
  unmount();
  render(<SitemapPage />);
  expect(text()).toContain('자치구별 시설 수·예약 가능·경쟁률 비교');
});
