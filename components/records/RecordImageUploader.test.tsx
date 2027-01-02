import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { storage: { from: () => ({ upload }) } } }));
vi.mock('@/lib/imageUtils', async (original) => ({
  ...(await original<typeof import('@/lib/imageUtils')>()),
  compressImage: async () => ({ blob: new Blob() }),
}));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import RecordImageUploader, { type RecordImageUploaderHandle } from './RecordImageUploader';

afterEach(() => vi.unstubAllGlobals());

it('저장을 다시 눌러도 이미 올린 사진은 다시 올리지 않고 같은 주소를 쓴다', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const ref = createRef<RecordImageUploaderHandle>();
  render(<RecordImageUploader ref={ref} labelClass="" userId="me" onErrorChange={vi.fn()} onUploadProgressChange={vi.fn()} />);
  const add = (name: string) => act(async () => {
    fireEvent.change(screen.getByLabelText('경기 사진 파일 선택'), { target: { files: [new File(['x'], name, { type: 'image/png' })] } });
  });
  await add('a.png');
  await add('b.png');
  // 두 번째 사진에서 실패해도 첫 사진은 올린 것으로 남는다.
  upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error('x') }).mockResolvedValue({ error: null });
  await act(() => expect(ref.current!.uploadAndGetImageUrls()).rejects.toThrow('이미지 업로드 실패'));
  let first: string[] = [];
  let again: string[] = [];
  await act(async () => { first = await ref.current!.uploadAndGetImageUrls(); });
  await act(async () => { again = await ref.current!.uploadAndGetImageUrls(); });
  expect(first).toHaveLength(2);
  expect(again).toEqual(first);
  expect(upload).toHaveBeenCalledTimes(3);
});
