import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * 다크 모드에서 읽히지 않는 글자를 막는다.
 * 화면 코드의 class 문자열을 조각마다 읽어, 어두운 글자색만 있고 `dark:text-*`도 밝은 바탕색도 없는 것을 찾는다.
 * 다크 모드에서도 늘 밝은 칸 위에 놓이는 글자는 ALWAYS_BRIGHT에 파일별 개수로 적어 둔다.
 */
const DARK_TEXT =
  /(?<![\w:-])text-(?:black(?:\/\d+)?|(?!(?:black|white))[a-z]+-(?:[6-9]00|950)(?:\/\d+)?|\[#(?:2563eb|16a34a|15803d)\])(?![\w/])/;
const OWN_FILL = /(?<![\w:-])bg-(?!black|transparent|gradient|slate-[7-9]|gray-[7-9])[\w[]/;
/** 다크 모드에서 어두워지거나 비치는 바탕은 글자색을 면제하지 않는다. */
const DARKENING_FILL = /dark:bg-|(?<![\w:-])bg-nb-bg|(?<![\w:-])bg-\S+\/\d/;
/** 네오 테마의 밝은 칸. 글자색을 정하지 않으면 다크 모드의 흰 글자를 물려받는다. */
const BRIGHT_BOX = /(?<![\w:-])bg-(?:white|yellow-200|green-400|red-400|blue-100|gray-[23]00|\[#(?:facc15|a3e635|88aaee|22c55e|f87171|ffc400|ff90e8|fca5a5)\])(?!\/)/;

// 늘리기 전에: 그 글자의 바탕이 다크 모드에서도 정말 밝은지 화면으로 확인한다.
const ALWAYS_BRIGHT: Record<string, number> = {
  'app/[district]/[courtId]/error.tsx': 2,
  'app/[district]/error.tsx': 2,
  'app/error.tsx': 2,
  'app/guide/[district]/error.tsx': 2,
  'app/my/error.tsx': 2,
  'app/not-found.tsx': 3,
  'app/records/[id]/edit/page.tsx': 1,
  'app/records/[id]/error.tsx': 2,
  'app/records/error.tsx': 2,
  'app/records/new/page.tsx': 1,
  'components/alert/PushResume.tsx': 2,
  'components/calendar/CalendarContent.tsx': 2,
  'components/city-data/CongestionBadge.tsx': 4,
  'components/court-detail/OpenDates.tsx': 1,
  'components/court-detail/StickyHeader.tsx': 1,
  'components/district/DistrictContent.tsx': 5,
  'components/district/DistrictGrid.tsx': 1,
  'components/favorite/FavoriteCourtSection.tsx': 4,
  'components/guide/GuideContent.tsx': 7,
  'components/guide/LadderGuideContent.tsx': 1,
  'components/home/LadderPromoCard.tsx': 19,
  'components/home/MatchingPromoCard.tsx': 12,
  'components/home/RecordsPromoCard.tsx': 19,
  'components/home/TournamentPromoCard.tsx': 12,
  'components/home/TransferPromoCard.tsx': 12,
  'components/ladder/LadderContent.tsx': 2,
  'components/ladder/RankCard.tsx': 2,
  'components/layout/BottomNav.tsx': 4,
  'components/layout/Header.tsx': 3,
  'components/layout/HeaderAuth.tsx': 2,
  'components/layout/MoreMenu.tsx': 3,
  'components/matching/MatchingPostForm.tsx': 2,
  'components/profile/ProfileGate.tsx': 1,
  'components/profile/UnifiedProfileSection.tsx': 1,
  'components/pwa/InstallPrompt.tsx': 3,
  'components/pwa/UpdatePrompt.tsx': 2,
  'components/records/ScoreInput.tsx': 2,
  'components/seasonal/SeasonBanner.tsx': 5,
  'components/today/TodayContent.tsx': 3,
  'components/tournament/MatchCard.tsx': 2,
  'components/tournament/TournamentForm.tsx': 2,
  'components/tournament/TournamentStatusBadge.tsx': 1,
  'components/tournament/useTournamentStyles.ts': 1,
  'components/transfers/TransferForm.tsx': 3,
  'components/trends/HeatmapChart.tsx': 2,
  'components/ui/FacilityTags.tsx': 1,
  'components/ui/MapAppSelector.tsx': 3,
  'components/weather/DustAlertBanner.tsx': 6,
  'components/weather/WeatherBadge.tsx': 6,
  'components/weather/WeatherInfoCard.tsx': 12,
};

function classPieces(file: string): { text: string; line: number }[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const pieces: { text: string; line: number }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
    ) {
      pieces.push({ text: node.text, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return pieces;
}

const files = ['app', 'components']
  .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((name) => `${dir}/${name}`))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|app\/privacy\/\d/.test(file))
  .sort();
const pieces = files.map((file) => ({ file, pieces: classPieces(file) }));

describe('다크 모드 글자', () => {
  it('어두운 글자에는 dark: 색이 있다 (늘 밝은 칸 위의 글자만 예외)', () => {
    const found = Object.fromEntries(
      pieces.map(({ file, pieces: list }) => [
        file,
        list.filter(({ text }) => DARK_TEXT.test(text) && !text.includes('dark:text-') && (!OWN_FILL.test(text) || DARKENING_FILL.test(text))),
      ] as const).filter(([, list]) => list.length > 0),
    );
    const wrong = [...new Set([...Object.keys(found), ...Object.keys(ALWAYS_BRIGHT)])]
      .filter((file) => (found[file]?.length ?? 0) !== (ALWAYS_BRIGHT[file] ?? 0))
      .map((file) => `${file}: ${found[file]?.length ?? 0}곳 (허용 ${ALWAYS_BRIGHT[file] ?? 0}) ${(found[file] ?? []).map(({ line, text }) => `${line}행 "${text.trim().slice(0, 50)}"`).join(', ')}`);
    expect(wrong).toEqual([]);
  });

  it('굵은 글자를 담는 밝은 칸은 글자색을 직접 정한다', () => {
    const wrong = pieces.flatMap(({ file, pieces: list }) =>
      list.filter(({ text }) => /font-(?:bold|black)/.test(text) && BRIGHT_BOX.test(text) && !/dark:bg-/.test(text) && !/(?<![\w:-])text-(?:black|white|\[#|\w+-\d)/.test(text))
        .map(({ line, text }) => `${file}:${line} "${text.trim().slice(0, 70)}"`));
    expect(wrong).toEqual([]);
  });

  it('페이지 바탕색은 다크 모드에서 바뀌고, 시설 태그의 바탕색도 만들어진다', () => {
    const config = readFileSync('tailwind.config.js', 'utf8');
    expect(config).toContain("bg: 'rgb(var(--nb-page) / <alpha-value>)'");
    expect(config).toContain('./lib/utils/facilityTags.ts');
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css.match(/--nb-page: [\d ]+;/g)).toHaveLength(2);
  });
});
