import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BracketMatch, Tournament, TournamentParticipant } from '@/lib/constants/tournament';
import MatchList from './MatchList';
import TournamentDetail from './TournamentDetail';
import ParticipantEditor from './ParticipantEditor';
import ScoreDialog from './ScoreDialog';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_n: string, m: string) => m, cn: (...v: unknown[]) => v.filter(Boolean).join(' ') }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const tournament = { id: 't', match_type: 'singles', scoring_format: 'games_6', max_participants: 8, updated_at: 'v1' } as Tournament;
const people: TournamentParticipant[] = ['가', '나', '다'].map((name, i) => ({ id: `p${i}`, name, partner_name: null, seed_number: i === 0 ? 1 : null }));
const match = (extra: Partial<BracketMatch>): BracketMatch => ({
  id: 'm', round: 1, match_number: 1, participant1_id: 'p0', participant2_id: 'p1', winner_id: null, score: null,
  status: 'pending', next_match_id: null, court_number: null, ...extra,
});
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();
const sent = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset().mockImplementation(async () => reply(200, {}));
  vi.stubGlobal('fetch', fetchMock);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});

describe('MatchList', () => {
  const matches = [
    match({ id: 'a', status: 'bye', participant2_id: null, winner_id: 'p0' }),
    match({ id: 'b', match_number: 2, participant1_id: 'p1', participant2_id: 'p2' }),
    match({ id: 'c', round: 2, participant1_id: 'p0', participant2_id: null }),
  ];
  it('offers scoring only when both players are known', () => {
    render(<MatchList matches={matches} participants={people} onScore={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: '점수 입력' })).toHaveLength(1);
    expect(screen.getAllByText('부전승')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '결승' }));
    expect(screen.queryByRole('button', { name: '점수 입력' })).toBeNull();
  });
  it('never offers scoring to a viewer', () => {
    render(<MatchList matches={matches} participants={people} />);
    expect(screen.queryByRole('button', { name: '점수 입력' })).toBeNull();
  });
  it('shows each player their own games in every set', () => {
    render(<MatchList participants={people} matches={[match({ status: 'completed', winner_id: 'p0', score: [{ p1: 6, p2: 4 }, { p1: 3, p2: 6 }, { p1: 6, p2: 2 }] })]} />);
    expect(screen.getByText(/가/).parentElement?.textContent).toContain('636');
    expect(screen.getByText('나').parentElement?.textContent).toContain('462');
  });
});

describe('ScoreDialog', () => {
  const open = (m = match({}), t = tournament) => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<ScoreDialog tournament={t} match={m} participants={people} onClose={onClose} onSaved={onSaved} />);
    return { onClose, onSaved };
  };
  const type = (label: string, value: number) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('works out the winner from the score', async () => {
    const { onSaved } = open();
    type('가 1세트 점수', 3);
    type('나 1세트 점수', 6);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent()).toMatchObject({ winner_id: 'p1', score: [{ p1: 3, p2: 6 }], seen: { winner: null, p1: 'p0', p2: 'p1' }, confirm: false });
  });
  // 브라우저는 close()로 닫은 창만 열었던 버튼에 초점을 돌려준다.
  it('closes through the dialog itself, so the browser can give focus back', async () => {
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    document.querySelector('dialog')!.showModal();
    type('가 1세트 점수', 6);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(close).toHaveBeenCalledTimes(2);
  });
  it('lets go of the score field when the wheel turns, so the page scrolls and the score stays', () => {
    open();
    const field = screen.getByLabelText('나 1세트 점수');
    field.focus();
    expect(field).toHaveFocus();
    fireEvent.wheel(field, { deltaY: 100 });
    expect(field).not.toHaveFocus();
  });
  it('leaves out an unplayed third set', async () => {
    open(match({}), { ...tournament, scoring_format: 'best_of_3' });
    type('가 1세트 점수', 6);
    type('가 2세트 점수', 6);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sent().score).toEqual([{ p1: 6, p2: 0 }, { p1: 6, p2: 0 }]);
  });
  it('does not send an empty score', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('점수를 입력');
  });
  it('asks before later results are cleared, and only then confirms', async () => {
    fetchMock.mockImplementationOnce(async () => reply(409, { error: '뒤 경기 2개', code: 'downstream', count: 2 }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { onSaved } = open(match({ status: 'completed', winner_id: 'p0', score: [{ p1: 6, p2: 3 }] }));
    type('가 1세트 점수', 1);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(sent(0).confirm).toBe(false);
    expect(sent(1).confirm).toBe(true);
  });
});

describe('ParticipantEditor', () => {
  it('adds pasted names, and keeps them when another device changed the tournament', async () => {
    let version = 'v1';
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') { version = 'v2'; return reply(409, { error: '바뀌었습니다', code: 'stale' }); }
      return reply(200, { tournament: { ...tournament, status: 'draft', title: 't', updated_at: version }, participants: people, matches: [], share_token: null });
    });
    render(<TournamentDetail id="t" />);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '라\n마' } });
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('바뀌었습니다', 'error'));
    const put = fetchMock.mock.calls.find((call) => call[1]?.method === 'PUT')!;
    expect(JSON.parse(put[1].body).participants.map((p: { name: string }) => p.name)).toEqual(['가', '나', '다', '라', '마']);
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('라\n마');
  });
  it('does not take new names while the earlier ones are being saved', async () => {
    let finish = () => {};
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(reply(200, {})); }));
    const onTextChange = vi.fn();
    render(<ParticipantEditor tournament={tournament} participants={people} hasDraw={false} onSaved={async () => {}} text="라" onTextChange={onTextChange} />);
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    expect(screen.getByRole('textbox')).toBeDisabled();
    finish();
    await waitFor(() => expect(onTextChange).toHaveBeenCalledWith(''));
    await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled());
  });
  it('swaps seeds instead of duplicating them', async () => {
    render(<ParticipantEditor tournament={tournament} participants={people} hasDraw={false} onSaved={async () => {}} text="" onTextChange={() => {}} />);
    fireEvent.change(screen.getByLabelText('나 시드'), { target: { value: '1' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sent().participants.map((p: { seed_number: number | null }) => p.seed_number)).toEqual([null, 1, null]);
  });
  it('shows drawn random doubles teams as separate people', () => {
    render(<ParticipantEditor tournament={{ ...tournament, match_type: 'random_doubles' }} hasDraw onSaved={async () => {}} text="" onTextChange={() => {}}
      participants={[{ id: 'x', name: '가', partner_name: '나', seed_number: null }]} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[1]).getByText('나')).toBeTruthy();
  });
});

describe('TournamentDetail', () => {
  const detail = (extra = {}) => ({ tournament: { ...tournament, status: 'draft', title: 't' }, participants: people, matches: [], share_token: null, ...extra });
  const show = () => render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><TournamentDetail id="t" /></SWRConfig>);
  const draws = () => fetchMock.mock.calls.filter((call) => String(call[0]).endsWith('/draw'));

  it('does not draw while a typed name has not been added', async () => {
    fetchMock.mockImplementation(async () => reply(200, detail()));
    show();
    const box = await screen.findByRole('textbox');
    fireEvent.change(box, { target: { value: '라' } });
    fireEvent.click(screen.getByRole('button', { name: '무작위 추첨' }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('아직 추가하지 않은 이름'), 'error');
    expect(draws()).toHaveLength(0);
    fireEvent.change(box, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: '무작위 추첨' }));
    await waitFor(() => expect(draws()).toHaveLength(1));
  });
  it('also stops a redraw from the open editor, but not from the closed one', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fetchMock.mockImplementation(async () => reply(200, detail({ matches: [match({})] })));
    const { unmount } = show();
    fireEvent.click(await screen.findByRole('button', { name: '참가자 바꾸기' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '라' } });
    fireEvent.click(screen.getByRole('button', { name: '무작위 다시 추첨' }));
    expect(draws()).toHaveLength(0);
    unmount();
    show();
    fireEvent.click(await screen.findByRole('button', { name: '무작위 다시 추첨' }));
    await waitFor(() => expect(draws()).toHaveLength(1));
  });
  it('offers a retry after a server failure', async () => {
    fetchMock.mockImplementation(async () => reply(500, { error: '서버 오류가 발생했습니다.' }));
    show();
    expect((await screen.findByRole('alert')).textContent).toBe('서버 오류가 발생했습니다.');
    expect(screen.getByRole('link', { name: '목록으로 돌아가기' })).toBeTruthy();
    fetchMock.mockImplementation(async () => reply(200, detail()));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await screen.findByRole('textbox');
  });
  it('offers the login page when the login has ended, and the share link advice only to others', async () => {
    fetchMock.mockImplementation(async () => reply(401, { error: '로그인이 필요합니다.' }));
    const { unmount } = show();
    expect((await screen.findByRole('link', { name: '로그인하기' })).getAttribute('href')).toBe('/login?redirect=%2Ftournaments%2Ft');
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    expect(screen.queryByText(/공유 링크를 받아주세요/)).toBeNull();
    unmount();
    fetchMock.mockImplementation(async () => reply(404, { error: '대회를 찾을 수 없습니다.' }));
    show();
    await screen.findByText(/공유 링크를 받아주세요/);
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  });
});
