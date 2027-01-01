import { describe, expect, it } from 'vitest';
import type { ContentSection } from '@/components/court-detail/types';
import { parseContent } from './index';

const PREFACE = '1. 공공시설 예약서비스 이용시 필수 준수사항2. 시설예약비회원일 경우3. 상세내용\r\n';
const detail = (lines: string[], caution = '') =>
  PREFACE + lines.join('\r\n') + (caution ? `\r\n4. 주의사항\r\n${caution}` : '');

const sectionText = (s: ContentSection) =>
  [
    s.title,
    ...s.items.flatMap((i) => [i.key ?? '', i.text, ...(i.rows ?? []).flat()]),
    ...(s.table ?? []).flat(),
    ...(s.infoCards ?? []).flatMap((c) => [c.label, ...c.items]),
    ...(s.feeTable ?? []).flatMap((f) => [f.type, f.unit ?? '', f.weekday ?? '', f.weekend ?? '']),
  ].join(' ');
const shown = (content: string) => parseContent(content).sections.map(sectionText).join(' ');

const row = (...cells: string[]) => ['\t\t', ...cells.map((c) => `\t\t\t${c}`), '\t\t'];

describe('공식 안내를 빠뜨리지 않는다', () => {
  it('제목 줄이 길어도 그 절의 금지 행위를 보여준다 (한남)', () => {
    const { sections } = parseContent(
      detail([
        '[이용 주의사항]',
        '\t시간 준수: 예약된 이용 시간을 엄수해 주시기 바랍니다.',
        '',
        '[강제 퇴장 조치 안내] ※ 다음 각 호에 해당하는 행위 적발 시, 경고 없이 즉각 강제 퇴장 조치되며 이용료는 환불되지 않습니다.',
        '',
        '\t사설 개인 강습 및 영리 목적의 수강 행위',
        '\t코트 바닥 훼손',
      ])
    );
    const section = sections.find((s) => s.title === '강제 퇴장 조치 안내');
    expect(section?.items.map((i) => i.text)).toEqual([
      '다음 각 호에 해당하는 행위 적발 시, 경고 없이 즉각 강제 퇴장 조치되며 이용료는 환불되지 않습니다.',
      '사설 개인 강습 및 영리 목적의 수강 행위',
      '코트 바닥 훼손',
    ]);
    expect(section?.items[0].type).toBe('warning');
  });

  it('긴 한 문장짜리 항목도 보여준다 (삼청)', () => {
    const text = shown(
      detail([
        '◆ 삼청테니스장 이용 준수사항 안내 ◆',
        '',
        '○ 이용시간 준수',
        '- 다음 이용자를 위해 시간을 지켜 주세요.',
        '○ 본 시설물은 전체 금연구역이며 코트 내 흡연, 음주, 취식 및 가스버너, 전열기구 등 화재 위험 물질 반입 및 사용을 엄격히 금지합니다.',
      ])
    );
    expect(text).toContain('전체 금연구역이며 코트 내 흡연, 음주');
  });

  it('번호로 정리된 안내 안의 요금표를 그 자리에 표로 보여준다 (망원나들목)', () => {
    const { sections } = parseContent(
      detail([
        '1. 예약 방법:선착순 접수',
        '2.이용 시간 및 가격 안내 style type=text/css /style',
        '',
        '\t',
        ...row('이용시간', '회차', '가격'),
        ...row('평일 09:00 ~ 17:00', '1회차 ~ 4회차', '10,000'),
        ...row('주말 17:00 ~ 19:00', '5회차', '16,900'),
        '\t',
        '',
        '3. 주차안내',
        '1)망원나들목 공영주차장',
      ])
    );
    const items = sections[0].items;
    const at = items.findIndex((i) => i.type === 'table');
    expect(items[at].rows).toEqual([
      ['이용시간', '회차', '가격'],
      ['평일 09:00 ~ 17:00', '1회차 ~ 4회차', '10,000'],
      ['주말 17:00 ~ 19:00', '5회차', '16,900'],
    ]);
    expect(items[at - 1]).toMatchObject({ type: 'heading', text: '2.이용 시간 및 가격 안내' });
    expect(items[at + 1].text).toContain('주차안내');
  });

  it('표로 꾸민 한 칸짜리 안내문은 글로 보여준다 (인재개발원)', () => {
    const text = shown(
      detail([
        '27년 1월 사용예약은 5일간 선착순 접수',
        ...row('※ 이용 당일 우천 등 악천후로 인한 시설이용 중단시 환불 가능', '유선으로 취소신청하여야 합니다.'),
        '1. 사용료',
        ' - 인조잔디 1면당 2시간 20,000원',
      ])
    );
    expect(text).toContain('악천후로 인한 시설이용 중단시 환불 가능');
    expect(text).toContain('유선으로 취소신청하여야 합니다.');
    expect(text).not.toContain(' · ');
  });

  it('번호 뒤에 점이 없어도 본문을 통째로 버리지 않는다 (보라매)', () => {
    const text = shown(
      detail(
        [
          '보라매공원 테니스장을 이용해 주셔서 감사합니다.',
          '',
          '1 결제 안내 (신용카드 / 무통장입금)',
          '1) 신용카드 기한: 2시간',
          '\t2시간 이내 미결제 시 자동 취소됩니다.',
          '2 이용요금 (기본 2시간)',
          '평일(야간 제외) : 8,000원',
        ],
        '- 음주 금지'
      )
    );
    for (const s of ['감사합니다', '신용카드 기한: 2시간', '자동 취소됩니다', '8,000원', '음주 금지']) expect(text).toContain(s);
  });

  it('첫 제목 앞의 문장을 보여준다 (탄천)', () => {
    const text = shown(
      detail(['법적 근거에 따라 모든 이용자에게 평등한 시설 이용이 보장 됩니다.', '', '테니스장 이용 안내', '', '-동행인 선 입장은 불가 합니다.'])
    );
    expect(text).toContain('평등한 시설 이용이 보장');
    expect(text).toContain('동행인 선 입장은 불가');
  });

  it('제목과 같은 말이 든 줄을 중복으로 여겨 지우지 않는다 (독산)', () => {
    const text = shown(detail(['▶ 접수기간', '접수기간 : 5월 25일 09:00 ~ 5월 31일', '- 선착순']));
    expect(text).toContain('5월 25일 09:00 ~ 5월 31일');
    const caution = shown(detail(['1. 예약 안내', '- 선착순'], '- 주의사항을 어기면 퇴장합니다.'));
    expect(caution).toContain('주의사항을 어기면 퇴장합니다.');
  });

  it('요금 카드로 정리하면서 남는 줄이 있으면 원문 순서대로 모두 보여준다', () => {
    const text = shown(
      detail([
        '테니스장 이용안내',
        '\t대관료',
        '\t- 평일 10,000원',
        '\t- 주말 13,000원',
        '\t- 구민 20% 감면',
        '\t준비물',
        '\t- 테니스화 필수',
      ])
    );
    for (const s of ['10,000원', '13,000원', '구민 20% 감면', '준비물', '테니스화 필수']) expect(text).toContain(s);
  });

  it('사업자 정보만 빼고, 대표자·사업자로 시작하는 규칙은 보여준다', () => {
    const text = shown(detail(['○ 준수사항', '- 대표자 신분증을 반드시 지참해야 합니다', '- 사업자 등록증 제시 시 10% 할인', '- 대표자명 : 홍길동', '- 사업자등록번호 123-45']));
    expect(text).toContain('대표자 신분증');
    expect(text).toContain('10% 할인');
    expect(text).not.toMatch(/홍길동|123-45/);
  });

  it('스타일 코드 찌꺼기는 보여주지 않는다 (망원한강)', () => {
    const text = shown(detail(['코트 예약 이용 관련', 'style type=text/css /style  style type=text/css /style ○코트일정은 공지사항에서 확인하세요']));
    expect(text).toContain('코트일정은 공지사항에서 확인하세요');
    expect(text).not.toContain('text/css');
  });

  it('제목이 없는 안내문은 줄을 뭉치지 않고 한 줄씩 보여준다 (정릉)', () => {
    const lines = ['정릉테니스장 1월 A코트', '자가용 이용시 = 티맵에 정릉테니스장 검색 후 오시면 됩니다.', '버스 이용시 = 110A, 153 승차 후 국민대 정문에서 하차'];
    expect(parseContent(detail(lines)).sections).toEqual([
      { title: '이용 안내', items: lines.map((text) => ({ type: 'text', text, indent: 0 })), table: null },
    ]);
  });

  it('내용 없이 제목뿐인 줄로 빈 카드를 만들지 않는다 (서울숲, 이촌)', () => {
    const titles = (lines: string[]) => parseContent(detail(lines)).sections.map((s) => s.title);
    expect(titles(['■ 이용 관련 안내 ■', '', '□ 시설현황', '- 4면'])).toEqual(['시설현황']);
    expect(titles(['한강공원 테니스장 이용시 유의사항        코트 예약 이용 관련', '', '○ 시설현황', '- 4면'])).toEqual(['시설현황']);
  });

  it('스타일 코드가 붙어 있거나 닫히지 않아도 사이의 규정을 지우지 않는다', () => {
    const glued = shown(
      `${PREFACE}○ 이용요금\n- 평일 : 5,000원\nstyle type=text/css /style4. 주의사항\n- 음주 금지\nstyle type=text/css /style\n- 주차 불가`
    );
    for (const t of ['5,000원', '음주 금지', '주차 불가']) expect(glued).toContain(t);
    expect(glued).not.toContain('text/css');
    const unclosed = shown(detail(['○ 시설현황', '- 4면 style type=text/css .a{}', '○ 환불 불가', '- 우천 제외 style type=text/css .b{} /style']));
    expect(unclosed).toContain('환불 불가');
  });

  it('공사 휴장처럼 내용이 있는 안내는 제목으로 여겨 지우지 않는다', () => {
    expect(shown(detail(['당분간 코트 바닥 공사로 전면 휴장 안내', '', '○ 시설현황', '- 4면']))).toContain('전면 휴장');
  });

  it('날짜나 줄 첫머리의 숫자를 번호로 바꾸지 않는다 (장충)', () => {
    expect(shown(detail(['○ 공지 사항', '- 1/1~1/15예약 12/25(금)오전 10시에 오픈됩니다.']))).toContain('1/1~1/15예약');
    expect(shown(detail(['○ 이용 제한', '- 1인당 하루', '2 예약까지 가능']))).toContain('1인당 하루 2 예약까지 가능');
    const limits = shown(detail(['○ 이용 제한', '1 예약당 최대 2시간', '2 예약까지 1인 하루 가능']));
    expect(limits).toContain('1 예약당 최대 2시간');
    expect(limits).toContain('2 예약까지');
  });

  it('번호 붙은 제목은 제목으로, 번호 붙은 규칙 한 줄은 규칙으로 보여준다 (보라매, 가좌)', () => {
    const headings = (lines: string[]) =>
      parseContent(detail(lines)).sections.flatMap((s) => s.items.filter((i) => i.type === 'heading').map((i) => i.text));
    expect(headings(['3예약 오픈 안내', '- 오전 9시', '4예약자 본인 이용 원칙 (양도대리이용 금지)', '- 신분증 지참'])).toEqual([
      '3. 예약 오픈 안내',
      '4. 예약자 본인 이용 원칙 (양도대리이용 금지)',
    ]);
    expect(headings(['1. 외부인의 출입을 금합니다.', '2. 예약 시간을 철저히 준수하되 없는 경우 선착순으로 이용합니다.', '3. 안전사항을 숙지합니다.'])).toEqual([]);
  });

  it('⦁ 항목과 ■ 제목을 앞 줄에 붙이지 않는다 (서울숲)', () => {
    const { sections } = parseContent(
      detail(['□ 시설현황', '조명 없음', '■ 취소 및 기상관련 안내 ■', '⦁사용자 취소는 1일 전까지 가능', '⦁우천 시 전액 환불'])
    );
    expect(sections.flatMap((s) => s.items.map((i) => `${i.type}:${i.text}`))).toEqual([
      'text:조명 없음',
      'heading:취소 및 기상관련 안내',
      'text:사용자 취소는 1일 전까지 가능',
      'text:우천 시 전액 환불',
    ]);
  });
});

describe('요금표', () => {
  const fee = (...rows: string[][]) =>
    parseContent(detail(['○ 이용요금', '', '\t', ...rows.flatMap((r) => row(...r)), '\t', '', '- 문의는 관리실'])).sections[0].items;

  it('합쳐진 칸 때문에 열이 맞지 않으면 표 대신 원문 순서대로 한 줄씩 보여준다 (신도림, 망원유수지)', () => {
    expect(fee(['이용 시간', '이용 요금(2시간)'], ['평일', '주말, 공휴일'], ['주간(08:00~18:00)', '10,000', '13,000']).map((i) => i.text)).toEqual([
      '이용 시간 · 이용 요금(2시간)',
      '평일 · 주말, 공휴일',
      '주간(08:00~18:00) · 10,000 · 13,000',
      '문의는 관리실',
    ]);
  });

  it('줄이 나뉜 괄호 설명은 앞 칸에 붙여 표로 보여준다 (계남)', () => {
    expect(fee(['구분', '일정'], ['1순위', '매월 15일', '(재등록)'])[0].rows).toEqual([
      ['구분', '일정'],
      ['1순위', '매월 15일 (재등록)'],
    ]);
  });

  it('행 사이에 한 칸짜리 구분이나 설명이 있으면 그 자리를 지켜 한 줄씩 보여준다', () => {
    expect(fee(['시간', '요금'], ['실내코트'], ['주간', '20,000원'], ['실외코트'], ['주간', '8,000원']).map((i) => i.text)).toEqual([
      '시간 · 요금', '실내코트', '주간 · 20,000원', '실외코트', '주간 · 8,000원', '문의는 관리실',
    ]);
    const note = fee(['구분', '요금'], ['평일', '10,000원'], ['※ 조명료 3,000원 별도']);
    expect(note[0].rows).toHaveLength(2);
    expect(note[1]).toMatchObject({ type: 'warning', text: '조명료 3,000원 별도' });
  });

  it('빈 칸을 행의 끝으로 여기지 않는다', () => {
    expect(fee(['구분', '평일', '주말'], ['주간', '', '13,000원'])[0].rows).toEqual([
      ['구분', '평일', '주말'],
      ['주간', '', '13,000원'],
    ]);
  });

  it('어느 괄호를 앞 칸에 붙일지 애매하면 표로 만들지 않는다', () => {
    const items = fee(['구분', '시간', '요금'], ['평일', '(07~18시)', '5,000원', '(2시간)']);
    expect(items.some((i) => i.type === 'table')).toBe(false);
  });

  it("'- ' 설명이 든 칸이 있어도 열이 맞으면 그대로 표로 보여준다", () => {
    const table = [['구분', '시간', '요금', '비고'], ['평일', '07~18시', '5,000원', '- 현금 불가']];
    expect(fee(...table)[0].rows).toEqual(table);
    expect(fee(['개강전', '- 카드: 100% 환불', '영수증 첨부', '- 현금: 100% 환불'], ['개강후', '- 10% 공제'])[0].rows).toEqual([
      ['개강전', '- 카드: 100% 환불 영수증 첨부\n- 현금: 100% 환불'],
      ['개강후', '- 10% 공제'],
    ]);
    // 설명 칸 안의 빈 줄 때문에 행이 나뉜 경우 (계남)
    expect(fee(['규 정', '- 시행령'], ['개강전', '- 카드: 100% 환불'], ['- 현금: 100% 환불', '계좌 입금'])[0].rows?.[1]).toEqual([
      '개강전',
      '- 카드: 100% 환불\n- 현금: 100% 환불 계좌 입금',
    ]);
    // 화살표로 이은 절차는 한 줄로 보여준다
    expect(fee(['홈페이지', '➡', '등록예약', '➡', '시설이용'])[0].text).toBe('홈페이지 ➡ 등록예약 ➡ 시설이용');
  });

  it('요금 카드 형식에서도 조명료와 환불 표를 바르게 보여준다', () => {
    const { sections } = parseContent(
      detail(['테니스장 이용안내', '\t실외 대관료', '\t- 평일 3,000원', '\t- 주말 5,000원', '\t조명료', '\t- 3,000원', '환불 규정', '', ...row('구분', '시기', '환불'), ...row('평일', '7일 전', '100%'), ...row('1일 전', '50%')])
    );
    expect(sections.flatMap((s) => s.feeTable ?? []).find((f) => f.type === '조명료')?.weekday).toBe('3,000원');
    expect(sections.find((s) => s.title === '환불 규정')?.items.map((i) => i.text)).toContain('1일 전 · 50%');
  });

  it('다른 금액의 일부와 같은 숫자라도 빠지면 알아챈다', () => {
    const text = shown(detail(['테니스장 이용안내', '\t대관료', '\t- 평일 10,000원', '\t- 주말 13,000원', '\t조명료', '\t- 3,000원']));
    expect(text).toMatch(/(^|[^\d])3,000원/);
  });

  it('아주 긴 한 칸짜리 글도 빠르게 처리한다', () => {
    const started = performance.now();
    parseContent(detail(['1. 예약 안내', ...Array.from({ length: 4000 }, () => '\t\t\t한 칸 글 줄입니다')]));
    parseContent(detail([`${'공원'.repeat(40)}가나`, '○ 시설현황', '- 4면']));
    expect(performance.now() - started).toBeLessThan(1500);
  });
});
