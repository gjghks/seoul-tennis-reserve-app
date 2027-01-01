import type { ContentItem } from '@/components/court-detail/types';

const TABLE_MARK = /^\t\uE000(\d+)$/;
const lettersOf = (text: string) => text.replace(/[^가-힣a-zA-Z0-9]/g, '');

/** 표가 차지하는 줄들을 행(칸 목록)으로 읽는다. 탭 세 개부터 칸이고, 탭 두 개 이하의 빈 줄이 행을 나눈다. */
const readRows = (lines: string[]): string[][] => {
  const rows: string[][] = [[]];
  for (const line of lines) {
    const cell = line.trim();
    if (line.startsWith('\t\t\t')) rows[rows.length - 1].push(cell);
    else if (!cell) rows.push([]);
    else rows.push([cell], []);
  }
  return rows.filter((row) => row.some(Boolean));
};

/** 한 칸 안에서 줄이 나뉜 괄호 설명을 앞 칸에 붙인다. 넘치는 칸 수와 딱 맞을 때만 붙인다. */
const joinWrappedCells = (row: string[], columns: number): string[] => {
  const isWrapped = (cell: string, i: number) => i > 0 && /^[(※]/.test(cell);
  if (row.filter(isWrapped).length !== row.length - columns) return row;
  return row.reduce<string[]>((cells, cell, i) => {
    if (isWrapped(cell, i)) cells[cells.length - 1] += ` ${cell}`;
    else cells.push(cell);
    return cells;
  }, []);
};

const isNote = (cell: string) => /^(·|- )/.test(cell);

/** 첫 칸이 이름이고 나머지가 '- ' 설명인 표를 이름과 설명 두 칸으로 만든다. */
const toNamedNotes = (source: string[][]): string[][] | null => {
  // 설명 칸 안의 빈 줄 때문에 나뉜 행은 앞 행의 설명으로 다시 잇는다
  const rows = source.reduce<string[][]>((joined, row) => {
    if (isNote(row[0]) && joined.length > 0) joined[joined.length - 1].push(...row);
    else joined.push([...row]);
    return joined;
  }, []);
  if (rows.length < 2 || !rows.every((row) => !isNote(row[0]) && (row.length === 2 || (row.length > 2 && isNote(row[1]))))) return null;
  return rows.map(([name, ...notes]) => [
    name,
    notes.reduce((text, note) => (text ? `${text}${isNote(note) ? '\n' : ' '}${note}` : note), ''),
  ]);
};

/**
 * 칸 수가 모두 맞는 표만 표로 만든다. 합쳐진 칸이 있으면 어느 열의 값인지 알 수 없어,
 * 요금을 틀린 열에 놓는 대신 한 행을 한 줄의 글로 보여준다.
 */
const toLinesOrTable = (source: string[], title: string): (string | ContentItem)[] => {
  const rows = readRows(source).filter((row) => row.length > 1 || lettersOf(row[0]) !== lettersOf(title));
  const asLines = (part: string[][]): (string | ContentItem)[] =>
    part.map((row) => (row.length === 1 ? `\t${row[0]}` : { type: 'text', text: row.filter(Boolean).join(' · '), indent: 1 }));

  // 행이 하나뿐이거나 모두 한 칸이면 표가 아니라 테두리만 두른 글이다
  const first = rows.findIndex((row) => row.length > 1);
  if (rows.length === 1 && rows[0].includes('➡')) return [{ type: 'text', text: rows[0].join(' '), indent: 1 }];
  if (first === -1 || rows.length === 1) return rows.flat().filter(Boolean).map((cell) => `\t${cell}`);

  const end = rows.length - [...rows].reverse().findIndex((row) => row.length > 1);
  const columns = rows[first].length;
  const body = rows.slice(first, end).map((row) => joinWrappedCells(row, columns));
  const isRegular = body.length > 1 && body.every((row) => row.length === columns && !isNote(row[0]));
  const table = isRegular ? body : toNamedNotes(rows.slice(first));
  if (!table) return asLines(rows);
  return [...asLines(rows.slice(0, first)), { type: 'table', text: '', rows: table, indent: 0 }, ...(isRegular ? asLines(rows.slice(end)) : [])];
};

/** 표를 찾아 표시 한 줄로 바꾸고, 만든 항목은 따로 돌려준다. 표가 아닌 글은 보통 줄로 남긴다. */
export const extractTables = (lines: string[], title = ''): { lines: string[]; tables: ContentItem[] } => {
  const result: string[] = [];
  const tables: ContentItem[] = [];
  for (let i = 0; i < lines.length; ) {
    if (!lines[i].startsWith('\t\t\t') || !lines[i].trim()) {
      result.push(lines[i++]);
      continue;
    }
    let end = i;
    while (end < lines.length && (lines[end].trim() ? lines[end].startsWith('\t\t') : lines[end].startsWith('\t'))) end++;
    for (const entry of toLinesOrTable(lines.slice(i, end), title)) {
      if (typeof entry === 'string') result.push(entry);
      else result.push(`\t\uE000${tables.push(entry) - 1}`);
    }
    i = end;
  }
  return { lines: result, tables };
};

export const tableAt = (line: string, tables: ContentItem[]): ContentItem | undefined => {
  const mark = line.match(TABLE_MARK);
  return mark ? tables[Number(mark[1])] : undefined;
};
