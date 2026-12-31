'use client';

import { useState, useRef, useEffect } from 'react';

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * 숫자를 target까지 올려 보여준다. 처음부터 enabled면 target에서 시작한다.
 * 서버가 보낸 HTML에 0이 남지 않게 하기 위해서다. 값이 바뀌면 보이던 숫자에서 이어 간다.
 */
export function useCountUp(
  target: number,
  enabled: boolean,
  duration = 800
): number {
  const [value, setValue] = useState(enabled ? target : 0);
  const shown = useRef(value);

  useEffect(() => {
    const from = shown.current;
    const to = enabled ? target : 0;
    if (from === to) return;

    const show = (next: number) => {
      shown.current = next;
      setValue(next);
    };

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      // 첫 프레임의 시각은 start보다 조금 이를 수 있다. 그대로 쓰면 음수가 스친다.
      const progress = enabled ? Math.min(Math.max(now - start, 0) / duration, 1) : 1;
      show(Math.round(from + (to - from) * easeOutCubic(progress)));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, enabled, duration]);

  return value;
}
