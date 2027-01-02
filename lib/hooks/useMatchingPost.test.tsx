import { act, render, screen } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, expect, it, vi } from 'vitest';
import { useMatchingPost } from './useMatchingPost';

afterEach(() => vi.unstubAllGlobals());

it('다른 앱에 갔다가 돌아오면 신청 결과를 다시 받는다', async () => {
  let result = '대기';
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ post: { title: result } })));
  const Post = () => <p>{useMatchingPost('p').post?.title}</p>;
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0 }}><Post /></SWRConfig>);
  await screen.findByText('대기');
  result = '수락';
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); window.dispatchEvent(new Event('focus')); });
  expect(await screen.findByText('수락')).toBeTruthy();
});
