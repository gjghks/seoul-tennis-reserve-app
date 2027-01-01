const NUMBERED_KEYWORD = '(?:결제|이용요금|예약|환불|주의|안내|노쇼|양도|이용질서|대기자|부정|안전|오픈|원칙|제도|금지|규정|정리)(?!당|까지|건|회)';

/** '1 결제 안내', '2 이용요금'처럼 점 없이 차례로 매긴 번호에 점을 찍는다. 하나뿐이면 수량일 수 있어 그대로 둔다. */
const dotSpacedNumbers = (text: string) => {
  const pattern = new RegExp(`^([ \\t]*)(\\d{1,2})[ \\t]+(?=${NUMBERED_KEYWORD})`, 'gm');
  const numbers = [...text.matchAll(pattern)].map((m) => Number(m[2]));
  const isList = numbers.length > 1 && numbers[0] === 1 && numbers.every((n, i) => i === 0 || n > numbers[i - 1]);
  return isList ? text.replace(pattern, '$1$2. ') : text;
};

export const cleanupTagRemnants = (text: string) => dotSpacedNumbers(text)
  .replace(/\bmeta\s+(?:charset|name|content|http-equiv)[^/\n]*\/?\s*/gi, '')
  .replace(/^\s*\/\s*$/gm, '')
  .replace(/\/?main\b/gi, '')
  .replace(/\/?header\b(?!\s*:)/gi, '')
  .replace(/\/?footer\b/gi, '')
  .replace(/\/?section\b/gi, '')
  .replace(/\/?article\b/gi, '')
  .replace(/\b(div|span)\s+class="[^"]*"/gi, '')
  // 번호와 제목이 붙은 '4예약자 …'. '1/15예약' 같은 날짜와 시각은 건드리지 않는다
  .replace(new RegExp(`(^|[^\\d/~.:-])(\\d{1,2})(?=${NUMBERED_KEYWORD})`, 'gm'), '$1$2. ')
  .replace(/본\s*안내문은\s*서울시\s*공공예약\s*페이지\s*게시\s*목적의\s*안내문입니다\.\s*\(출력\/모바일\s*열람\s*가능\)/g, '');

export const extractTitle = (line: string): { title: string; content: string } => {
  let cleaned = line;
  
  if (/^[○◎□▢]/.test(cleaned)) {
    cleaned = cleaned.replace(/^[○◎□▢]\s*/, '');
  } else if (/^▶/.test(cleaned)) {
    cleaned = cleaned.replace(/^▶\s*/, '');
  } else if (/^[★☆]/.test(cleaned)) {
    cleaned = cleaned.replace(/^[★☆]\s*/, '');
  } else if (/^◈/.test(cleaned) || /◈$/.test(cleaned)) {
    cleaned = cleaned.replace(/^◈\s*/, '').replace(/\s*◈$/, '');
  } else if (/^◇/.test(cleaned) && /◇$/.test(cleaned)) {
    cleaned = cleaned.replace(/^◇\s*/, '').replace(/\s*◇$/, '');
  } else if (/^〈/.test(cleaned) && /〉$/.test(cleaned)) {
    cleaned = cleaned.replace(/^〈\s*/, '').replace(/\s*〉$/, '');
  } else if (/^\[/.test(cleaned) && /\]$/.test(cleaned)) {
    cleaned = cleaned.replace(/^\[\s*/, '').replace(/\s*\]$/, '');
  } else if (/^【/.test(cleaned) && /】$/.test(cleaned)) {
    cleaned = cleaned.replace(/^【\s*/, '').replace(/\s*】$/, '');
  }
  
  const colonMatch = cleaned.match(/^([^:]+):\s*(.+)/);
  if (colonMatch && colonMatch[1].length < 30) {
    return { title: colonMatch[1].trim(), content: colonMatch[2].trim() };
  }
  
  const periodMatch = cleaned.match(/^([^.]+\.)\s*(.*)/);
  if (periodMatch && periodMatch[1].length <= 60 && periodMatch[2]) {
    return { title: periodMatch[1].trim(), content: periodMatch[2].trim() };
  }
  
  return { title: cleaned.trim(), content: '' };
};
