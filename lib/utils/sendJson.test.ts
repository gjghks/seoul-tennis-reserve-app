import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newRequestId, OFFLINE_MESSAGE, RequestError, sendJson } from './sendJson';

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());

it('내용을 JSON으로 보내고 답을 돌려준다', async () => {
  fetchMock.mockResolvedValue(Response.json({ id: 1 }, { status: 201 }));
  expect(await sendJson('/api/x', 'POST', { a: 1 }, '실패')).toEqual({ id: 1 });
  expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' });
});

it('보낼 내용이 없으면 본문을 붙이지 않는다', async () => {
  fetchMock.mockResolvedValue(Response.json({}));
  await sendJson('/api/x', 'DELETE', undefined, '실패');
  expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'DELETE' });
});

it('서버가 보낸 문구와 상태, 코드를 그대로 전한다', async () => {
  fetchMock.mockResolvedValue(Response.json({ error: '마감된 글입니다.', code: 'stale' }, { status: 409 }));
  const error = await sendJson('/api/x', 'POST', {}, '실패').catch((e) => e);
  expect(error).toBeInstanceOf(RequestError);
  expect(error).toMatchObject({ message: '마감된 글입니다.', status: 409, code: 'stale' });
});

it.each(['<html>bad</html>', 'null', '{"error":{"a":1}}'])('오류 답 %s에서는 준비한 문구를 쓴다', async (body) => {
  fetchMock.mockResolvedValue(new Response(body, { status: 502 }));
  await expect(sendJson('/api/x', 'POST', {}, '저장에 실패했습니다.')).rejects.toThrow('저장에 실패했습니다.');
});

it('연결이 끊기거나 답을 끝까지 받지 못하면 연결을 확인하라고 한다', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response('{"id":'));
  await expect(sendJson('/api/x', 'POST', {}, '실패')).rejects.toThrow(OFFLINE_MESSAGE);
  await expect(sendJson('/api/x', 'POST', {}, '실패')).rejects.toThrow(OFFLINE_MESSAGE);
});

it('요청 번호를 만들 수 없는 브라우저에서는 번호 없이 보낸다', () => {
  expect(newRequestId()).toMatch(/^[0-9a-f-]{36}$/);
  vi.stubGlobal('crypto', {});
  expect(newRequestId()).toBeUndefined();
});
