import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import useSWR, { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecordDetailPage from '@/app/records/[id]/page';
import MatchingPostDetail from '@/components/matching/MatchingPostDetail';
import MatchingPostForm from '@/components/matching/MatchingPostForm';
import useRecordForm from '@/components/records/useRecordForm';
import TransferForm from '@/components/transfers/TransferForm';
import type { GameRecord } from '@/lib/constants/tennis';
import { useEloHistory } from './useEloHistory';
import { useGameRecords } from './useGameRecords';
import { useLadderProfile } from './useLadderProfile';
import { useLeaderboard } from './useLeaderboard';
import { useMatchingPosts } from './useMatchingPosts';
import { useRecordStats } from './useRecordStats';
import { useTransfers } from './useTransfers';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useParams: () => ({ id: 'x1' }), usePathname: () => '/' }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/records/RecordDetail', () => ({ default: ({ onDelete }: { onDelete: () => void }) => <button type="button" onClick={onDelete}>기록 삭제</button> }));

const record = {
  id: 'x1', played_at: '2026-12-30T10:00:00+00:00', court_name: '코트', match_type: 'singles', match_format: '6game_1set',
  location_type: 'custom', score: { sets: [{ my: 6, opp: 3 }] }, result: 'win',
} as GameRecord;
const post = {
  id: 'x1', author_id: 'u1', title: '글', status: 'open', play_date: '2099-01-01', play_time_start: '09:00:00', play_time_end: null,
  accepted_count: 0, max_participants: 2, match_type: 'singles', skill_level: null, district: '중구', court_name: '코트', applications: [],
};

let version = 1; // 서버 데이터. 쓰기 요청이 성공하면 바뀐다.
let reads: string[] = [];
beforeEach(() => {
  version = 1;
  reads = [];
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      version++;
      return Response.json({ record, post });
    }
    reads.push(url);
    if (url === '/api/records/x1') return version === 1 ? Response.json({ record }) : Response.json({}, { status: 404 });
    if (url === '/api/matching/x1') return version === 1 ? Response.json({ post }) : Response.json({}, { status: 404 });
    return Response.json({ records: [], posts: [], transfers: [], players: [], history: [], stats: { v: version }, profile: { v: version }, total: version });
  });
});
afterEach(() => vi.unstubAllGlobals());

// 목록마다 화면에 나온 상태를 차례로 적는다.
const seen: string[] = [];
const show = (loading: boolean, value: number | undefined) => {
  const text = loading ? 'loading' : `v${value}`;
  seen.push(text);
  return <p data-testid="list">{text}</p>;
};
const lists: Record<string, React.FC> = {
  기록: function Records() { const r = useGameRecords({ limit: 20, offset: 0 }); return show(r.isLoading, r.total); },
  통계: function Stats() { const r = useRecordStats(); return show(r.isLoading, (r.stats as unknown as { v: number })?.v); },
  순위: function Ranking() { const r = useLeaderboard(); return show(r.isLoading, r.total); },
  래더프로필: function LadderProfile() { const r = useLadderProfile(); return show(r.isLoading, (r.profile as unknown as { v: number })?.v); },
  매칭: function Matching() { const r = useMatchingPosts({ limit: 20 }); return show(r.isLoading, r.total); },
  양도: function Transfers() { const r = useTransfers(); return show(r.isLoading, r.total); },
};

function RecordSaver() {
  const form = useRecordForm({ user: { id: 'u1' } as User, showToast: () => {}, prefillCourtName: null, prefillDistrict: null, mode: 'edit', initialData: record });
  return <button type="button" onClick={() => form.submit(async () => [])}>기록 저장</button>;
}
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const type = (id: string, value: string) => fireEvent.change(document.getElementById(id) as HTMLElement, { target: { value } });

const actions: Record<string, { view: React.ReactNode; run: () => unknown }> = {
  '기록 삭제': { view: <RecordDetailPage />, run: () => click('기록 삭제') },
  '기록 저장': { view: <RecordSaver />, run: () => click('기록 저장') },
  '매칭 글 삭제': { view: <MatchingPostDetail id="x1" />, run: () => click('삭제하기') },
  '매칭 글 작성': {
    view: <MatchingPostForm />,
    run: () => {
      type('title', '제목'); type('courtName', '코트'); type('contactType', 'kakao');
      fireEvent.change(screen.getAllByRole('textbox').find((el) => /연락|아이디|번호|ID/i.test((el as HTMLInputElement).placeholder)) as HTMLElement, { target: { value: 'id' } });
      fireEvent.submit(document.querySelector('form') as HTMLFormElement);
    },
  },
  '양도 글 등록': { view: <TransferForm />, run: () => fireEvent.submit(document.querySelector('form') as HTMLFormElement) },
};

it.each([
  ['기록 삭제', '기록'], ['기록 삭제', '통계'], ['기록 삭제', '순위'], ['기록 삭제', '래더프로필'],
  ['기록 저장', '기록'], ['기록 저장', '통계'],
  ['매칭 글 삭제', '매칭'], ['매칭 글 작성', '매칭'],
  ['양도 글 등록', '양도'],
])('%s 뒤에 %s 목록을 바로 다시 열면 새 내용이 나온다', async (action, name) => {
  const List = lists[name];
  const cache = new Map();
  const app = (children: React.ReactNode) => <SWRConfig value={{ provider: () => cache }}>{children}</SWRConfig>;
  const view = render(app(<List key="list" />));
  await waitFor(() => expect(screen.getByTestId('list').textContent).toBe('v1'));

  view.rerender(app(<div key="action">{actions[action].view}</div>));
  await act(async () => { await actions[action].run(); });
  await waitFor(() => expect(version).toBe(2));
  await act(async () => {});

  seen.length = 0;
  view.rerender(app(<List key="again" />));
  await waitFor(() => expect(screen.getByTestId('list').textContent).toBe('v2'));
  expect(new Set(seen)).toEqual(new Set(['loading', 'v2'])); // 옛 목록도 "없음"도 보이지 않는다
});

it.each(['기록 삭제', '매칭 글 삭제'])('%s 중에 지운 글을 다시 불러와 오류 화면을 띄우지 않는다', async (action) => {
  render(<SWRConfig value={{ provider: () => new Map() }}>{actions[action].view}</SWRConfig>);
  await act(async () => { await actions[action].run(); });
  await waitFor(() => expect(router.push).toHaveBeenCalled());
  expect(reads).toHaveLength(1);
  expect(screen.queryByText(/찾을 수 없습니다/)).toBeNull();
});

it('기록을 고친 직후 상세 화면에 옛 기록이 남지 않는다', async () => {
  const cache = new Map();
  const load = async (url: string) => (await fetch(url)).json();
  const Detail = () => {
    const { data } = useSWR<{ record: GameRecord }>('/api/records/x1', load);
    return <p data-testid="notes">{data ? data.record.notes ?? '예전' : 'loading'}</p>;
  };
  const app = (children: React.ReactNode) => <SWRConfig value={{ provider: () => cache }}>{children}</SWRConfig>;
  const realFetch = fetch;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return realFetch(url, init);
    version++;
    return Response.json({ record: { ...record, notes: '고침' } });
  });
  const view = render(app(<><Detail /><RecordSaver /></>)); // 수정 화면: 방금 불러온 기록 위에 폼이 있다
  await waitFor(() => expect(screen.getByTestId('notes').textContent).toBe('예전'));
  await click('기록 저장');
  await waitFor(() => expect(version).toBe(2));
  await act(async () => {});
  view.rerender(app(<div><Detail /></div>)); // 2초 안에 상세 화면으로 이동
  expect(screen.getByTestId('notes').textContent).toBe('고침');
});

it('조회하지 않는 상태를 로딩으로 알리지 않는다', () => {
  const { result } = renderHook(() => [
    useRecordStats({ enabled: false }).isLoading, useLadderProfile({ enabled: false }).isLoading, useEloHistory({ enabled: false }).isLoading,
  ]);
  expect(result.current).toEqual([false, false, false]);
});
