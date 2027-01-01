import { expect, it } from 'vitest';
import { pickImages } from './imageUtils';

const file = (name: string, mb = 1, type = 'image/jpeg') => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: mb * 1024 * 1024 });
  return f;
};
const names = (files: File[]) => files.map((f) => f.name);

it('takes every usable photo without a message', () => {
  const { accepted, message } = pickImages([file('a.jpg'), file('b.jpg', 5)], 5, 5);
  expect(names(accepted)).toEqual(['a.jpg', 'b.jpg']);
  expect(message).toBeNull();
});

it('names every photo it leaves out, and why', () => {
  const { accepted, message } = pickImages([file('big1.jpg', 6), file('ok.jpg'), file('big2.jpg', 9), file('note.pdf', 1, 'application/pdf')], 5, 5);
  expect(names(accepted)).toEqual(['ok.jpg']);
  expect(message).toBe('5MB가 넘어 넣지 못했습니다: big1.jpg, big2.jpg\n이미지 파일이 아니라 넣지 못했습니다: note.pdf');
});

it('does not let an unusable photo take the place of a usable one', () => {
  const { accepted, message } = pickImages([file('big.jpg', 6), file('a.jpg'), file('b.jpg')], 1, 3);
  expect(names(accepted)).toEqual(['a.jpg']);
  expect(message).toContain('최대 3장까지라 넣지 못했습니다: b.jpg');
});
