import type { ComponentType } from 'react';
import { reloadPage } from '@/lib/signOutCleanup';

const RETRY_DELAYS_MS = [500, 1500];

/**
 * next/dynamic으로 나눠 받는 파일을 못 받으면 잠시 뒤 다시 받는다. React는 실패한 import를 기억하므로
 * 여기서 다시 받지 않으면 페이지 전체가 오류 화면이 된다.
 * optional: 없어도 되는 부분은 끝내 못 받으면 비워 둔다.
 */
export async function retryImport<P>(
  load: () => Promise<{ default: ComponentType<P> }>,
  { optional = false } = {},
): Promise<{ default: ComponentType<P> }> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await load();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  try {
    return await load();
  } catch (error) {
    if (!optional) throw error;
    return { default: () => null };
  }
}

/** 오류 화면의 '다시 시도'. 파일을 못 받은 오류는 다시 그려도 그대로라 페이지를 새로 불러온다. */
export function retryPage(error: Error, reset: () => void): void {
  if (error.name === 'ChunkLoadError') reloadPage();
  else reset();
}
