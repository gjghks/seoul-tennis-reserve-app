/** 서울시 예약명에는 '·'가 'middot;', 'amp;amp;middot;'처럼 깨진 채로 들어온다. */
export function cleanCourtName(name: string): string {
  return name.replace(/&?(?:amp;)*middot;/gi, '·');
}
