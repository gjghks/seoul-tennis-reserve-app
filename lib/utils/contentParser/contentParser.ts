import { ContentItem, ContentSection, FeeInfo, InfoCard } from '@/components/court-detail/types';
import {
  SECTION_SPLIT_PATTERN,
  TEXT_HEADER_PATTERN,
  INFO_PATTERN,
  NUMBERED_KEYWORDS,
  STRUCTURED_HEADING_PATTERN,
  NUMBERED_TITLE_PATTERN,
  CAUTION_SUBHEADING_PATTERNS,
  STRUCTURED_SUBHEADING_PATTERNS,
  FEE_KEYWORDS,
  INFO_KEYWORDS,
  INLINE_HEADING_PATTERN
} from './constants';
import { cleanupTagRemnants, extractTitle } from './textUtils';
import { extractTables, tableAt } from './tableItems';

/** 제목을 찾지 못한 부분과 긴 문장에 붙이는 제목. */
const GENERIC_TITLE = '이용 안내';

const lettersOf = (text: string) => text.replace(/[^가-힣a-zA-Z0-9]/g, '');

/** 안내문을 꾸미려고 앞뒤에 붙인 기호를 뗀다. */
const stripDecoration = (line: string) => line.replace(/^[◆■●◈◇]\s*/, '').replace(/\s*[◆■●◈◇]$/, '').trim();

/** '이용 관련 안내'처럼 그 자체로는 알려 주는 것이 없는 제목 줄. */
const BARE_HEADING =
  /^([가-힣]{0,20}(테니스장|공원|센터))?((코트|이용|사용|예약|운영|준수|유의|주의|사항|관련|안내|시|및))+$/;
const isBareHeading = (line: string) =>
  line.length <= 60 && !/[\d:※]/.test(line) && BARE_HEADING.test(stripDecoration(line.trim()).replace(/\s+/g, ''));

/** '4. 예약자 본인 이용 원칙' 같은 번호 제목인지 본다. 번호 붙은 규칙 문장과 '사용료 : 무료' 같은 값은 제목이 아니다. */
const isNumberedHeading = (line: string) =>
  (STRUCTURED_HEADING_PATTERN.test(line) || NUMBERED_TITLE_PATTERN.test(line)) && !/[다오요]\.?$/.test(line) && !/:\s*\S/.test(line);

const toLooseItem = (line: string): ContentItem =>
  line.startsWith('※')
    ? { type: 'warning', text: line.replace(/^※\s*/, ''), indent: 0 }
    : { type: 'text', text: stripDecoration(line), indent: 0 };

/** 제목으로 쓰기엔 긴 줄을 짧은 제목과 내용으로 나눈다. */
const splitLongTitle = (line: string): { title: string; content: string } => {
  const bracketed = line.match(/^[[【〈]\s*([^\]】〉]{2,40}?)\s*[\]】〉]\s*(.+)$/);
  return bracketed
    ? { title: bracketed[1], content: bracketed[2] }
    : { title: GENERIC_TITLE, content: line.replace(/^[○◎□▢★☆▶]\s*/, '') };
};

const parseFacilityInfo = (text: string): ContentSection[] | null => {
  const hasTabIndentedContent = text.split('\n').some(l => /^\t[^\t]/.test(l) && l.trim());
  const isFacilityFormat = /테니스장\s*이용\s*?안내/.test(text) && 
    (/운영시간/.test(text) || /대관료/.test(text)) &&
    hasTabIndentedContent;
  
  if (!isFacilityFormat) return null;
  
  const lines = text.split('\n');
  const result: ContentSection[] = [];
  
  let titleLine = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && /테니스장\s*이용\s*?안내/.test(trimmed)) {
      titleLine = trimmed;
      break;
    }
  }
  
  const feeTypes: FeeInfo[] = [];
  const infoCards: InfoCard[] = [];
  const notes: string[] = [];
  let refundItems: ContentItem[] = [];
  
  let currentHeader = '';
  let currentUnit = '';
  let currentItems: string[] = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;
    
    const isTabbed = line.startsWith('\t') && !line.startsWith('\t\t\t');
    
    if (trimmed.startsWith('※')) {
      notes.push(trimmed);
      continue;
    }
    
    if (trimmed.startsWith('예시')) {
      notes.push(trimmed);
      continue;
    }
    
    if (/환불\s*규정/.test(trimmed)) {
      refundItems = parseStructuredContent(lines.slice(i + 1).join('\n'), false);
      break;
    }
    
    if (isTabbed && !trimmed.startsWith('-')) {
      if (currentHeader) {
        const isFeeHeader = FEE_KEYWORDS.some(k => currentHeader.includes(k));
        const isInfoHeader = INFO_KEYWORDS.some(k => currentHeader.includes(k));
        
        if (isFeeHeader && currentItems.length > 0) {
          const weekday = currentItems.find(item => /평일/.test(item))?.replace(/^\-\s*/, '') || '';
          const weekend = currentItems.find(item => /야간|주말|공휴일/.test(item))?.replace(/^\-\s*/, '') || '';
          const lighting = currentItems.find(item => /원$/.test(item) && !/평일|야간|주말/.test(item))?.replace(/^\-\s*/, '') || '';
          
          if (currentHeader.includes('조명료')) {
            feeTypes.push({ type: '조명료', unit: currentUnit, weekday: lighting || weekday, weekend: '' });
          } else {
            feeTypes.push({ type: currentHeader, unit: currentUnit, weekday, weekend });
          }
        } else if (isInfoHeader && currentItems.length > 0) {
          infoCards.push({ label: currentHeader, items: currentItems.map(item => item.replace(/^\-\s*/, '')) });
        } else if (currentHeader.includes('시설현황')) {
          infoCards.unshift({ label: '시설현황', items: [currentItems.join(' ').replace(/^\-\s*/, '') || currentHeader.replace('시설현황', '').replace(/^\s*:\s*/, '').trim()] });
        }
      }
      
      if (/시설현황\s*:/.test(trimmed)) {
        const facilityDesc = trimmed.replace(/시설현황\s*:\s*/, '').trim();
        if (facilityDesc) {
          infoCards.unshift({ label: '시설현황', items: [facilityDesc] });
        }
        currentHeader = '';
        currentUnit = '';
        currentItems = [];
      } else if (/^\([^)]+\)$/.test(trimmed)) {
        currentUnit = trimmed;
      } else {
        currentHeader = trimmed;
        currentUnit = '';
        currentItems = [];
      }
    } else if (trimmed.startsWith('-')) {
      currentItems.push(trimmed);
    }
  }
  
  if (currentHeader && currentItems.length > 0) {
    const isFeeHeader = FEE_KEYWORDS.some(k => currentHeader.includes(k));
    const isInfoHeader = INFO_KEYWORDS.some(k => currentHeader.includes(k));
    
    if (isFeeHeader) {
      const weekday = currentItems.find(item => /평일/.test(item))?.replace(/^\-\s*/, '') || '';
      const weekend = currentItems.find(item => /야간|주말|공휴일/.test(item))?.replace(/^\-\s*/, '') || '';
      const lighting = currentItems.find(item => /원$/.test(item) && !/평일|야간|주말/.test(item))?.replace(/^\-\s*/, '') || '';
      if (currentHeader.includes('조명료')) {
        feeTypes.push({ type: '조명료', unit: currentUnit, weekday: lighting || weekday, weekend: '' });
      } else {
        feeTypes.push({ type: currentHeader, unit: currentUnit, weekday, weekend });
      }
    } else if (isInfoHeader) {
      infoCards.push({ label: currentHeader, items: currentItems.map(item => item.replace(/^\-\s*/, '')) });
    }
  }
  
  if (infoCards.length > 0) {
    result.push({
      title: titleLine || '시설 안내',
      items: [],
      table: null,
      infoCards: infoCards
    });
  }
  
  if (feeTypes.length > 0) {
    result.push({
      title: '대관료 안내',
      items: [],
      table: null,
      feeTable: feeTypes
    });
  }
  
  if (notes.length > 0) {
    result.push({
      title: '할인 및 유의사항',
      items: notes.map(note => ({
        type: note.startsWith('※') ? 'warning' as const : 'text' as const,
        text: note.replace(/^※\s*/, ''),
        indent: 0
      })),
      table: null
    });
  }
  
  if (refundItems.length > 0) {
    result.push({
      title: '환불 규정',
      items: refundItems,
      table: null
    });
  }
  
  return result.length > 0 ? result : null;
};

const parseStructuredContent = (text: string, isMainContent: boolean, skipTitle?: string): ContentItem[] => {
  const { lines: rawLines, tables } = extractTables(text.split('\n'));
  const expandedLines: string[] = [];
  
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      expandedLines.push(line);
      continue;
    }
    
    if ((trimmed.match(/○/g) || []).length > 1) {
      const parts = trimmed.split(/(?=○)/).map(p => p.trim()).filter(p => p);
      expandedLines.push(...parts);
      continue;
    }
    
    if (INFO_PATTERN.test(line) && line.length > 80) {
      const expanded = line
        .replace(/(운영시간\s*:)/g, '\n$1')
        .replace(/(이용요금\s*:)/g, '\n$1')
        .replace(/(조명시설\s*:)/g, '\n$1')
        .replace(/(1회\s*\d+시간)/g, '\n$1')
        .split('\n')
        .map(s => s.trim())
        .filter(s => s.length > 0);
      expandedLines.push(...expanded);
    } else {
      expandedLines.push(line);
    }
  }
  
  const items: ContentItem[] = [];
  
  let afterHeading = false;
  let lastWasNumbered = false;
  let lastWasBullet = false;
  
  for (const line of expandedLines) {
    const tableEntry = tableAt(line, tables);
    if (tableEntry) {
      items.push(tableEntry);
      continue;
    }
    const trimmedText = line.trim();
    if (!trimmedText || trimmedText.length < 2) continue;
    if (skipTitle && lettersOf(trimmedText) === lettersOf(skipTitle)) continue;
    
    let cleanLine = trimmedText;
    let indent = 0;
    let itemType: ContentItem['type'] = 'text';
    
    const isHeading = (isMainContent && isNumberedHeading(trimmedText)) ||
                      (!isMainContent && STRUCTURED_SUBHEADING_PATTERNS.some(p => p.test(trimmedText.replace(/^◈\s*/, ''))));
    
    const isNumberedItem = /^\d+\.(?:\s|[가-힣])/.test(trimmedText);
    const isCircleBullet = trimmedText.startsWith('○');
    const isSquareBullet = trimmedText.startsWith('□');
    const isDiamondMarker = trimmedText.startsWith('◈');
    const isBulletItem = /^[-•·◦]/.test(trimmedText) || trimmedText.startsWith('※');
    const isParenthetical = /^\([^)]+\)/.test(trimmedText);
    const isExample = /^예시\)/.test(trimmedText);
    const isInfoItem = /^(운영시간\s*:|이용요금\s*:|조명시설\s*:|1회\s*\d+시간)/.test(trimmedText);
    const isStarNote = trimmedText.startsWith('*') && !trimmedText.startsWith('**');
    const isPenaltyItem = /^\d+차\s*:/.test(trimmedText) || /^부정\s*예약\s*:/.test(trimmedText) || /^\d+차이후\s*:/.test(trimmedText);
    
    if (isHeading) {
      cleanLine = trimmedText.replace(/^◈\s*/, '');
      itemType = 'heading';
      afterHeading = true;
      lastWasNumbered = false;
      lastWasBullet = false;
    } else if (isDiamondMarker) {
      cleanLine = trimmedText.replace(/^◈\s*/, '');
      itemType = 'heading';
      afterHeading = true;
      lastWasNumbered = false;
      lastWasBullet = false;
    } else if (isPenaltyItem) {
      indent = 1;
      lastWasBullet = true;
    } else if (isNumberedItem) {
      indent = 1;
      cleanLine = trimmedText.replace(/^\d+\.\s*/, '');
      lastWasNumbered = true;
      lastWasBullet = false;
    } else if (trimmedText.match(/^\d+\)\s/)) {
      indent = 1;
      cleanLine = trimmedText.replace(/^\d+\)\s*/, '');
      lastWasNumbered = true;
      lastWasBullet = false;
    } else if (isCircleBullet) {
      indent = 1;
      cleanLine = trimmedText.replace(/^○\s*/, '');
      lastWasBullet = true;
    } else if (isSquareBullet) {
      indent = 1;
      cleanLine = trimmedText.replace(/^□\s*/, '');
      lastWasBullet = true;
    } else if (isBulletItem) {
      indent = lastWasBullet ? 2 : 1;
      if (trimmedText.startsWith('※')) {
        cleanLine = trimmedText.replace(/^※\s*/, '');
        itemType = 'warning';
      } else {
        cleanLine = trimmedText.replace(/^[-•·◦]\s*/, '');
      }
    } else if (trimmedText.startsWith('-')) {
      indent = lastWasBullet ? 2 : 1;
      cleanLine = trimmedText.replace(/^\-\s*/, '');
      itemType = 'subtext';
    } else if (isStarNote) {
      indent = lastWasBullet ? 2 : 1;
      cleanLine = trimmedText.replace(/^\*\s*/, '');
      itemType = 'warning';
    } else if (isParenthetical) {
      indent = 2;
      itemType = 'subtext';
    } else if (isExample) {
      indent = 2;
      itemType = 'subtext';
    } else if (isInfoItem) {
      indent = 2;
      itemType = 'subtext';
    } else if (trimmedText.match(/^(상호명|사업자\s*번호|대표자|주소|대표\s*번호)$/)) {
      itemType = 'subtext';
    } else if (line.startsWith('\t') || afterHeading) {
      indent = lastWasNumbered || lastWasBullet ? 2 : 1;
    }
    
    if (STRUCTURED_SUBHEADING_PATTERNS.some(p => p.test(cleanLine.replace(/^◈\s*/, '')))) {
      cleanLine = cleanLine.replace(/^◈\s*/, '');
      itemType = 'heading';
      indent = 0;
      lastWasNumbered = false;
      lastWasBullet = false;
    }
    
    if (cleanLine && cleanLine.length > 1) {
      items.push({ type: itemType, text: cleanLine, indent });
    }
  }
  return items;
};

type ParsedContent = { sections: ContentSection[]; standaloneTables: string[][][] };

/** 보여줄 글을 조각별 글자로 바꾼다. 조각 사이는 '|'로 나눈다. */
const shownPieces = (section: ContentSection) =>
  [
    `${section.title}${section.items[0]?.text ?? ''}`,
    section.title,
    ...section.items.flatMap((i) => [`${i.key ?? ''}${i.text}`, ...i.text.split(' · '), ...(i.rows ?? []).flat()]),
    ...(section.table ?? []).flat(),
    ...(section.infoCards ?? []).flatMap((c) => [c.label, ...c.items]),
    ...(section.feeTable ?? []).flatMap((f) => [f.type, f.unit ?? '', f.weekday ?? '', f.weekend ?? '']),
  ].map(lettersOf);

/** 조각이 나뉘어 이어 봐야 하는 줄은 이 길이부터 이어서 찾는다. 짧은 줄은 우연히 겹칠 수 있다. */
const LONG_ENOUGH_TO_JOIN = 12;

/** 빠져도 되는 줄: 사업자 정보와 제목뿐인 줄. */
const BUSINESS_INFO = /^[-•]?\s*(상호명?|대표자명?|사업장\s*주소|사업자\s*(등록\s*)?번호)\s*([-:\d]|$)/;
const isOmittedOnPurpose = (line: string) =>
  BUSINESS_INFO.test(line) || isBareHeading(line);

/** 원문에 있는데 정리한 결과에는 없는 줄이 있는지 본다. 번호와 기호의 차이는 무시한다. */
const losesText = (source: string, sections: ContentSection[]) => {
  const pieces = sections.flatMap(shownPieces);
  const separated = pieces.join('|');
  const joined = pieces.join('');
  return source.split('\n').some((raw) => {
    const line = raw.trim();
    const letters = lettersOf(line.replace(/^\(?\d{1,2}[.)](?!\d)\s*/, ''));
    if (letters.length < 2 || isOmittedOnPurpose(line)) return false;
    if (letters.length >= LONG_ENOUGH_TO_JOIN && joined.includes(letters)) return false;
    // '3,000원'이 '13,000원'의 일부로 잘못 찾아지지 않게 숫자의 경계를 본다
    for (let at = separated.indexOf(letters); at !== -1; at = separated.indexOf(letters, at + 1)) {
      const cutsNumber =
        (/^\d/.test(letters) && /\d/.test(separated[at - 1] ?? '')) ||
        (/\d$/.test(letters) && /\d/.test(separated[at + letters.length] ?? ''));
      if (!cutsNumber) return false;
    }
    return true;
  });
};

export const parseContent = (content: string): ParsedContent => {
  const { parsed, mainText, cautionText } = parseByFormat(content);
  if (!losesText(`${mainText}\n${cautionText}`, parsed.sections)) return parsed;

  // 원문의 모양이 예상과 달라 빠지는 줄이 있으면, 꾸미지 않고 원문 순서대로 모두 보여준다
  const sections: ContentSection[] = [
    { title: GENERIC_TITLE, items: parseStructuredContent(mainText, true), table: null },
    { title: '주의사항', items: parseStructuredContent(cautionText, false), table: null },
  ];
  return { sections: sections.filter((s) => s.items.length > 0), standaloneTables: [] };
};

const parseByFormat = (content: string): { parsed: ParsedContent; mainText: string; cautionText: string } => {
  const sections: ContentSection[] = [];
  const standaloneTables: string[][][] = [];

  let cleanText = content
    .replace(/<!--\[data-hwpjson\][\s\S]*?-->/g, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/style\s+type="?text\/css"?(?:(?!style\s+type=)[\s\S])*?\/style/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\r\n|\r/g, '\n')
    .replace(/(\d{1,2}일)[ ]{2,}(\d{1,2}일|\S+일)/g, '$1 ~ $2')
    .replace(/(\d{1,2}:\d{2})[ ]{2,}(\d{1,2}:\d{2})/g, '$1 ~ $2')
    .replace(/(\d{1,2}:\d{2})(\d{1,2}:\d{2})/g, '$1~$2')
    .replace(/(\d{1,2}월)[ ]{2,}(\d{1,2}월)/g, '$1 ~ $2')
    .replace(/\(([월화수목금])([월화수목금토일])\)/g, '($1~$2)')
    .replace(/\(([토일])([일])\)/g, '($1~$2)');

  const detailIdx = cleanText.indexOf('3. 상세내용');
  if (detailIdx > -1) {
    cleanText = cleanText.substring(detailIdx + '3. 상세내용'.length);
  }

  const cautionIdx = cleanText.indexOf('4. 주의사항');
  let cautionContent = '';
  if (cautionIdx > -1) {
    cautionContent = cleanText.substring(cautionIdx + '4. 주의사항'.length);
    cleanText = cleanText.substring(0, cautionIdx);
  }
  
  cleanText = cleanupTagRemnants(cleanText);
  cautionContent = cleanupTagRemnants(cautionContent);

  const facilityParsed = parseFacilityInfo(cleanText);
  if (facilityParsed) {
    sections.push(...facilityParsed);
    
    if (cautionContent.trim()) {
      const cautionItems: ContentItem[] = [];
      cautionContent.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (trimmed.startsWith('※')) {
          cautionItems.push({ type: 'warning', text: trimmed.replace(/^※\s*/, ''), indent: 0 });
        } else {
          cautionItems.push({ type: 'text', text: trimmed, indent: 0 });
        }
      });
      if (cautionItems.length > 0) {
        sections.push({ title: '주의사항', items: cautionItems, table: null });
      }
    }
    
    return { parsed: { sections, standaloneTables }, mainText: cleanText, cautionText: cautionContent };
  }

  const sectionParts = cleanText.split(SECTION_SPLIT_PATTERN);

  sectionParts.forEach(part => {
    if (!part.trim()) return;

    const allLines = part.split('\n');
    const nonEmptyLines = allLines.filter(l => l.trim());
    if (nonEmptyLines.length === 0) return;

    let titleLine = '';
    
    const firstLine = nonEmptyLines[0].trim();
    
    let firstLineContent = '';
    let titleIdx = 0;
    
    const hasMarker = /^[○◎□▢★☆◈◇〈【\[▶]/.test(firstLine) || /[◈◇〉】\]]$/.test(firstLine);
    
    if (hasMarker) {
      const extracted = extractTitle(firstLine);
      titleLine = extracted.title;
      firstLineContent = extracted.content;
    } else if (TEXT_HEADER_PATTERN.test(firstLine)) {
      titleLine = firstLine.trim();
    } else {
      for (let i = 0; i < Math.min(5, nonEmptyLines.length); i++) {
        const line = nonEmptyLines[i].trim();
        const lineHasMarker = /^[○◎□▢★☆◈◇〈【\[▶]/.test(line) || /[◈◇〉】\]]$/.test(line);
        if (lineHasMarker || TEXT_HEADER_PATTERN.test(line)) {
          const extracted = extractTitle(line);
          titleLine = extracted.title;
          firstLineContent = extracted.content;
          titleIdx = i;
          break;
        }
      }
      if (!titleLine) {
        titleIdx = -1;
      }
    }
    
    if (titleLine.match(/^(공공시설|시설예약|상세내용)/)) return;
    if (titleIdx >= 0 && titleLine.length > 60) {
      ({ title: titleLine, content: firstLineContent } = splitLongTitle(nonEmptyLines[titleIdx].trim()));
    }

    // 제목보다 앞에 적혔거나 제목이 없는 문장은 한 줄씩 보여준다
    const leadLines = titleIdx < 0 ? nonEmptyLines : nonEmptyLines.slice(0, titleIdx);
    const leadItems = leadLines.every(isBareHeading) ? [] : parseStructuredContent(leadLines.join('\n'), true);
    if (leadItems.length > 0) sections.push({ title: GENERIC_TITLE, items: leadItems, table: null });

    if (titleIdx < 0) return;

    const titleLineIdx = allLines.indexOf(nonEmptyLines[titleIdx]);
    const { lines: contentLines, tables } = extractTables(allLines.slice(titleLineIdx + 1), titleLine);

    const mergedLines: string[] = [];
    for (const line of contentLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (line.startsWith('\t')) {
        mergedLines.push(line);
        continue;
      }
      
      const isNewItem = /^[-◽▪※•⦁■*◦▷◈▶►└◇\[(①-⑳]/.test(trimmed) || /^\d+[.)]\s/.test(trimmed) || /^예시\)/.test(trimmed);
      
      if (!isNewItem && mergedLines.length > 0 && !mergedLines[mergedLines.length - 1].startsWith('\t')) {
        mergedLines[mergedLines.length - 1] = mergedLines[mergedLines.length - 1] + ' ' + trimmed;
      } else {
        mergedLines.push(line);
      }
    }

    const expandedLines: string[] = [];
    for (const line of mergedLines) {
      if (INFO_PATTERN.test(line) && line.length > 80) {
        const expanded = line
          .replace(/(운영시간\s*:)/g, '\n$1')
          .replace(/(이용요금\s*:)/g, '\n$1')
          .replace(/(조명시설\s*:)/g, '\n$1')
          .replace(/(1회\s*\d+시간)/g, '\n$1')
          .split('\n')
          .map(s => s.trim())
          .filter(s => s.length > 0);
        expandedLines.push(...expanded);
      } else {
        expandedLines.push(line);
      }
    }

    const items: ContentItem[] = [];
    const titleLetters = lettersOf(titleLine);
    let lastWasNumbered = false;
    
    if (firstLineContent) {
      items.push(toLooseItem(firstLineContent));
    }
    
    expandedLines.forEach(line => {
      const tableEntry = tableAt(line, tables);
      if (tableEntry) {
        items.push(tableEntry);
        return;
      }
      const tabCount = (line.match(/^\t+/) || [''])[0].length;
      
      const text = line.trim();
      if (!text) return;
      if (text.match(/^[\d]+\.\s*(공공시설|시설예약)/)) return;
      
      const isGarbage = 
        /^-+$/.test(text) ||
        /^상호명?\s*[-:]?\s*$/.test(text) ||
        /^대표자명?\s*[-:]?\s*$/.test(text) ||
        /^사업자\s*등록\s*번호\s*[-:]?\s*$/.test(text) ||
        /^사업장\s*주소\s*[-:]?\s*$/.test(text) ||
        (text.startsWith('-') && BUSINESS_INFO.test(text)) ||
        text.length < 2;
      if (isGarbage) return;
      
      if (lettersOf(text) === titleLetters) return;

      let indent = tabCount > 0 ? 1 : 0;
      let cleanLine = text;
      let itemType: ContentItem['type'] = 'text';
      
      const isNumberedItem = /^\d+\.\s/.test(text);
      const isParenthetical = /^\([^)]+\)/.test(text);
      const isExample = /^예시\)/.test(text);
      const isInfoItem = /^(운영시간\s*:|이용요금\s*:|조명시설\s*:|1회\s*\d+시간)/.test(text);

      if (isExample) {
        indent = 2;
        itemType = 'subtext';
      } else if (isInfoItem) {
        indent = 2;
        itemType = 'subtext';
      } else if (text.startsWith('└')) {
        indent = 2;
        cleanLine = text.replace(/^└\s*/, '');
        itemType = 'subtext';
      } else if (text.startsWith('◽') || text.startsWith('▪')) {
        indent = 2;
        cleanLine = text.replace(/^[◽▪]\s*/, '');
        itemType = 'subtext';
      } else if (text.startsWith('▷')) {
        indent = 2;
        cleanLine = text.replace(/^▷\s*/, '');
        itemType = 'subtext';
      } else if (isNumberedItem) {
        indent = 1;
        cleanLine = text.replace(/^\d+\.\s*/, '');
        lastWasNumbered = true;
      } else if (text.match(/^\(\d+\)\s/)) {
        indent = 1;
        cleanLine = text.replace(/^\(\d+\)\s*/, '');
        lastWasNumbered = true;
      } else if (text.startsWith('-')) {
        indent = lastWasNumbered ? 2 : 1;
        cleanLine = text.replace(/^\-\s*/, '');
        if (/^예시\)/.test(cleanLine)) {
          indent = 2;
          itemType = 'subtext';
        }
      } else if (text.startsWith('※')) {
        indent = lastWasNumbered ? 2 : 1;
        cleanLine = text.replace(/^※\s*/, '');
        itemType = 'warning';
      } else if (text.startsWith('▶') || text.startsWith('►')) {
        indent = lastWasNumbered ? 2 : 1;
        cleanLine = text.replace(/^[▶►]\s*/, '');
      } else if (/^[•⦁◦◇]/.test(text)) {
        indent = lastWasNumbered ? 2 : 1;
        cleanLine = text.replace(/^[•⦁◦◇]\s*/, '');
        if (/^예시\)/.test(cleanLine)) {
          indent = 2;
          itemType = 'subtext';
        }
      } else if (text.startsWith('○')) {
        indent = 1;
        cleanLine = text.replace(/^○\s*/, '');
      } else if (text.startsWith('┌') || text.startsWith('┕')) {
        indent = 1;
        cleanLine = text.replace(/^[┌┕]\s*/, '');
      } else if (text.startsWith('*') && !text.startsWith('**')) {
        indent = lastWasNumbered ? 2 : 1;
        cleanLine = text.replace(/^\*\s*/, '');
        if (/디지털\s*약자|만\s*65세/.test(cleanLine)) {
          itemType = 'warning';
        }
      } else if (isParenthetical) {
        indent = 2;
        itemType = 'subtext';
      } else if (text.match(/^(◈.*◈|■.*■)$/)) {
        items.push({ type: 'heading', text: stripDecoration(text), indent: 0 });
        return;
      }

      if (INLINE_HEADING_PATTERN.test(cleanLine)) {
        items.push({ type: 'heading', text: cleanLine, indent: 0 });
        lastWasNumbered = false;
        return;
      }

      if (cleanLine.includes(':') && !cleanLine.match(/\d{1,2}:\d{2}/) && !cleanLine.match(/^https?:/)) {
        const colonIdx = cleanLine.indexOf(':');
        const key = cleanLine.slice(0, colonIdx).trim();
        const val = cleanLine.slice(colonIdx + 1).trim();
        if (key.length > 0 && key.length < 25 && val && !/^예시\)$/.test(key)) {
          items.push({ type: 'keyvalue', text: val, key, indent });
          return;
        }
      }

      if (/^예시\)/.test(cleanLine) && itemType === 'text') {
        indent = 2;
        itemType = 'subtext';
      }

      if (cleanLine && cleanLine.length > 1) {
        items.push({ type: itemType, text: cleanLine, indent });
      }
    });

    const isEmptyGeneric = items.length === 0 && /^이\s*용\s*안\s*내$/.test(titleLine);
    const previous = sections[sections.length - 1];
    if (titleLine === GENERIC_TITLE && previous?.title === GENERIC_TITLE) {
      previous.items.push(...items);
    } else if (!isEmptyGeneric) {
      sections.push({ title: titleLine, items, table: null });
    }
  });

  if (cautionContent.trim()) {
    const rawCautionLines = cautionContent.split('\n');
    
    const expandedCautionLines: string[] = [];
    for (const line of rawCautionLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      
      if ((trimmed.match(/○/g) || []).length > 1) {
        const parts = trimmed.split(/(?=○)/).map(p => p.trim()).filter(p => p);
        expandedCautionLines.push(...parts);
      } else {
        expandedCautionLines.push(trimmed);
      }
    }
    
    const mergedCautionLines: string[] = [];
    for (const trimmed of expandedCautionLines) {
      if (!trimmed) continue;
      
      const isNewItem = /^[-※•◦○◈▶►□\*\(\d]/.test(trimmed) || 
                        /^\d+차\s*:/.test(trimmed) ||
                        /^부정\s*예약\s*:/.test(trimmed) ||
                        CAUTION_SUBHEADING_PATTERNS.some(p => p.test(trimmed));
      
      if (!isNewItem && mergedCautionLines.length > 0) {
        mergedCautionLines[mergedCautionLines.length - 1] += ' ' + trimmed;
      } else {
        mergedCautionLines.push(trimmed);
      }
    }
    
    const cautionItems: ContentItem[] = [];
    let lastWasSubheading = false;
    let lastWasBullet = false;
    
    for (const text of mergedCautionLines) {
      if (!text || text.length < 2) continue;
      
      let cleanLine = text;
      let indent = 0;
      let itemType: ContentItem['type'] = 'text';
      
      const isSubheading = CAUTION_SUBHEADING_PATTERNS.some(p => p.test(text.replace(/^◈\s*/, '')));
      const isPenaltyItem = /^\d+차\s*:/.test(text) || /^부정\s*예약\s*:/.test(text) || /^\d+차이후\s*:/.test(text);
      
      if (isSubheading) {
        cleanLine = text.replace(/^◈\s*/, '');
        itemType = 'heading';
        indent = 0;
        lastWasSubheading = true;
        lastWasBullet = false;
      } else if (isPenaltyItem) {
        indent = 1;
        itemType = 'text';
        lastWasBullet = true;
      } else if (text.startsWith('○')) {
        indent = 1;
        cleanLine = text.replace(/^○\s*/, '');
        lastWasBullet = true;
        lastWasSubheading = false;
      } else if (text.startsWith('◈')) {
        cleanLine = text.replace(/^◈\s*/, '');
        itemType = 'heading';
        indent = 0;
        lastWasSubheading = true;
        lastWasBullet = false;
      } else if (text.startsWith('□')) {
        indent = 1;
        cleanLine = text.replace(/^□\s*/, '');
        lastWasBullet = true;
      } else if (text.match(/^\(\d+\)\s/)) {
        indent = 1;
        cleanLine = text.replace(/^\(\d+\)\s*/, '');
        lastWasBullet = true;
      } else if (text.startsWith('-')) {
        indent = lastWasBullet ? 2 : 1;
        cleanLine = text.replace(/^\-\s*/, '');
        itemType = 'subtext';
      } else if (text.startsWith('*')) {
        indent = lastWasBullet ? 2 : 1;
        cleanLine = text.replace(/^\*\s*/, '');
        itemType = 'warning';
      } else if (text.startsWith('※')) {
        indent = 1;
        cleanLine = text.replace(/^※\s*/, '');
        itemType = 'warning';
      } else if (text.startsWith('•') || text.startsWith('◦')) {
        indent = 1;
        cleanLine = text.replace(/^[•◦]\s*/, '');
        lastWasBullet = true;
      } else {
        if (lastWasSubheading) {
          indent = 0;
        } else if (lastWasBullet) {
          indent = 2;
          itemType = 'subtext';
        }
      }
      
      if (cleanLine && cleanLine.length > 1) {
        cautionItems.push({ type: itemType, text: cleanLine, indent });
      }
    }
    
    if (cautionItems.length > 0) {
      sections.push({ title: '주의사항', items: cautionItems, table: null });
    }
  }

  const hasNumberedStructure = new RegExp(`\\d+\\.\\s*(${NUMBERED_KEYWORDS})`).test(cleanText);
  
  if (hasNumberedStructure || (sections.length === 0 && cleanText.trim().length > 50)) {
    sections.length = 0;
    
    const mainItems = parseStructuredContent(cleanText, true);
    if (mainItems.length > 0) {
      const titleMatch = cleanText.match(/([가-힣]+(?:공원|센터)?)\s*테니스장\s*이용\s*안내/);
      const sectionTitle = titleMatch ? titleMatch[0] : '이용 안내';
      sections.push({ title: sectionTitle, items: mainItems, table: null });
    }
    
    if (cautionContent.trim()) {
      const cautionTitleMatch = cautionContent.match(/([가-힣]+(?:공원|센터)?)\s*테니스장\s*주의사항/);
      const cautionTitle = cautionTitleMatch?.[0] || '주의사항';
      const cautionItems = parseStructuredContent(cautionContent, false, cautionTitle);
      if (cautionItems.length > 0) {
        sections.push({ title: cautionTitle, items: cautionItems, table: null });
      }
    }
  }

  return { parsed: { sections, standaloneTables }, mainText: cleanText, cautionText: cautionContent };
};
