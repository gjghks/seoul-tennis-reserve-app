import { afterEach, expect, it, vi } from 'vitest';
import { compressImage, pickImages } from './imageUtils';

const file = (name: string, mb = 1, type = 'image/jpeg') => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: mb * 1024 * 1024 });
  return f;
};
const names = (files: File[]) => files.map((f) => f.name);

it('takes every usable photo without a message', () => {
  const { accepted, message } = pickImages([file('a.jpg'), file('b.jpg', 20)], 5, 5);
  expect(names(accepted)).toEqual(['a.jpg', 'b.jpg']);
  expect(message).toBeNull();
});

it('names every photo it leaves out, and why', () => {
  const { accepted, message } = pickImages([file('big1.jpg', 21), file('ok.jpg'), file('big2.jpg', 48), file('note.pdf', 1, 'application/pdf')], 5, 5);
  expect(names(accepted)).toEqual(['ok.jpg']);
  expect(message).toBe('20MB가 넘어 넣지 못했습니다: big1.jpg, big2.jpg\n이미지 파일이 아니라 넣지 못했습니다: note.pdf');
});

it('does not let an unusable photo take the place of a usable one', () => {
  const { accepted, message } = pickImages([file('big.jpg', 21), file('a.jpg'), file('b.jpg')], 1, 3);
  expect(names(accepted)).toEqual(['a.jpg']);
  expect(message).toContain('최대 3장까지라 넣지 못했습니다: b.jpg');
});

afterEach(() => vi.unstubAllGlobals());

// 큰 사진을 줄인 뒤에도 잡고 있으면 여러 장을 올릴 때 휴대폰 메모리가 모자란다.
it.each(['load', 'error'])('lets go of the original photo after %s', async (event) => {
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:1', revokeObjectURL: revoke });
  vi.stubGlobal('Image', class {
    width = 8000;
    height = 6000;
    onload = () => {};
    onerror = () => {};
    set src(_: string) { queueMicrotask(() => (event === 'load' ? this.onload() : this.onerror())); }
  });
  const canvas = { width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done: (b: Blob) => void) => done(new Blob(['x'])) };
  vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas as unknown as HTMLCanvasElement);
  const result = compressImage(file('a.jpg', 18));
  if (event === 'load') expect(await result).toMatchObject({ width: 1200, height: 900 });
  else await expect(result).rejects.toThrow('이 브라우저에서 열 수 없는 사진입니다: a.jpg');
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:1');
});
