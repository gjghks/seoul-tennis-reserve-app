import { useState } from 'react';

/** 한 번 열린 화면은 조건이 사라져도(로그인이 풀리는 등) 닫지 않는다. 쓰던 글이 지워지지 않게 한다. */
export function useStayOpen(ready: boolean): boolean {
  const [opened, setOpened] = useState(ready);
  if (ready && !opened) setOpened(true);
  return ready || opened;
}
