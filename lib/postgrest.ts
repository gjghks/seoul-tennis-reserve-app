/** PostgREST 오류 코드: 요청한 쪽이 목록의 끝을 넘었다. 글이 줄면 생기며, 실패가 아니라 빈 쪽으로 다룬다. */
export const PAGE_BEYOND_END = 'PGRST103';

/** 글 하나를 찾을 때의 '없음': 맞는 줄이 없거나(PGRST116) 주소가 글 번호의 모양이 아니다(22P02). */
export const isMissingRow = (error: { code?: string }) => error.code === 'PGRST116' || error.code === '22P02';
