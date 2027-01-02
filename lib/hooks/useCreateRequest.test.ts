import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCreateRequest } from './useCreateRequest';

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());

const lost = () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
const answer = (body: object, status = 201) => fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const open = () => {
  const { result } = renderHook(() => useCreateRequest());
  return (price: number) => act(() => result.current<{ id: string }>('/api/x', { price }, '실패').catch((e: Error) => e));
};

it('고치지 않고 다시 보내면 평소처럼 답한다', async () => {
  const send = open();
  lost();
  await send(1);
  answer({ id: 'a', repeated: true });
  expect(await send(1)).toEqual({ data: { id: 'a', repeated: true }, editsLost: false });
});

it('앞서 보낸 내용이 저장된 뒤에 고친 것이면 알린다', async () => {
  const send = open();
  lost();
  await send(1);
  lost();
  await send(2);
  answer({ id: 'a', repeated: true });
  // 바로 앞과 같아도 저장된 것은 처음 보낸 내용일 수 있다.
  expect(await send(2)).toMatchObject({ editsLost: true });
});

it('고친 내용이 그대로 저장됐으면 알리지 않는다', async () => {
  const send = open();
  lost();
  await send(1);
  answer({ id: 'a' });
  expect(await send(2)).toMatchObject({ editsLost: false });
});

it('서버가 받지 않은 내용은 저장됐을 수 없으므로 비교하지 않는다', async () => {
  const send = open();
  answer({ error: '가격을 확인해주세요.' }, 400);
  await send(1);
  answer({ error: '오류' }, 500);
  await send(2);
  answer({ id: 'a', repeated: true });
  expect(await send(2)).toMatchObject({ editsLost: false });
});
