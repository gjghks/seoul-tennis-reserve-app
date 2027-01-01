import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PrivacyPage from './page';
import Archive from './2026-10-01/page';
import Archive20261230 from './2026-12-30/page';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_neo: string, minimal: string) => minimal }));

describe('privacy policy', () => {
  it.each(['전화번호', '카카오톡 ID', '성별', '연령대', '푸시 구독', '위치 정보', 'IP 주소', 'Oracle', 'Cloudflare', '일본 오사카'])(
    'discloses %s', (term) => {
      expect(render(<PrivacyPage />).container).toHaveTextContent(term);
    });

  it('links to the previous version, which stays readable', () => {
    const { container } = render(<PrivacyPage />);
    expect(container.querySelector('a[href="/privacy/2026-10-01"]')).not.toBeNull();
    const old = render(<Archive />).container;
    expect(old).toHaveTextContent('Vercel: 웹 서비스 호스팅');
    expect(old.querySelector('a[href="/privacy"]')).not.toBeNull();
  });

  it('discloses the member ID kept after sign-out, which the previous version did not have', () => {
    const { container } = render(<PrivacyPage />);
    expect(container).toHaveTextContent('알림을 켠 채 로그아웃한 회원 ID');
    expect(container.querySelector('a[href="/privacy/2026-12-30"]')).not.toBeNull();
    const old = render(<Archive20261230 />).container;
    expect(old).toHaveTextContent('이 방침은 2026년 12월 30일부터 적용됩니다');
    expect(old).not.toHaveTextContent('알림을 켠 채 로그아웃한 회원 ID');
  });

  it('states the backup period the script really uses', () => {
    expect(readFileSync('deploy/backup-db.sh', 'utf8')).toMatch(/^KEEP_DAYS=30$/m);
    expect(render(<PrivacyPage />).container).toHaveTextContent('암호화된 데이터베이스 백업: 약 1개월');
  });
});
