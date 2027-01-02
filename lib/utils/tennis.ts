import type { MatchScore, SetScore, MatchResult, GameRecord } from '@/lib/constants/tennis';
import { getKSTComponents } from '@/lib/date';

/** "6-4, 3-6, 7-6(7-5)" 형태로 포맷 */
export function formatScore(score: MatchScore): string {
  if (!score?.sets?.length) return '-';

  return score.sets
    .map((set: SetScore) => {
      const base = `${set.my}-${set.opp}`;
      if (set.tb) {
        return `${base}(${set.tb.my}-${set.tb.opp})`;
      }
      return base;
    })
    .join(', ');
}

export function validateScore(score: MatchScore): { valid: boolean; error?: string } {
  if (!score?.sets || !Array.isArray(score.sets)) {
    return { valid: false, error: '스코어 정보가 필요합니다.' };
  }

  if (score.sets.length === 0 || score.sets.length > 5) {
    return { valid: false, error: '세트 수는 1~5개여야 합니다.' };
  }

  for (let i = 0; i < score.sets.length; i++) {
    const set = score.sets[i];
    if (!Number.isInteger(set.my) || set.my < 0) {
      return { valid: false, error: `${i + 1}세트 내 스코어가 올바르지 않습니다.` };
    }
    if (!Number.isInteger(set.opp) || set.opp < 0) {
      return { valid: false, error: `${i + 1}세트 상대 스코어가 올바르지 않습니다.` };
    }
    if (set.tb) {
      if (!Number.isInteger(set.tb.my) || set.tb.my < 0) {
        return { valid: false, error: `${i + 1}세트 타이브레이크 스코어가 올바르지 않습니다.` };
      }
      if (!Number.isInteger(set.tb.opp) || set.tb.opp < 0) {
        return { valid: false, error: `${i + 1}세트 타이브레이크 스코어가 올바르지 않습니다.` };
      }
    }
  }

  return { valid: true };
}

export function inferResult(score: MatchScore): MatchResult | null {
  if (!score?.sets?.length) return null;

  let mySetWins = 0;
  let oppSetWins = 0;

  for (const set of score.sets) {
    // 6-6에 타이브레이크 점수를 적은 세트는 타이브레이크로 승패를 정한다.
    const { my, opp } = set.my === set.opp && set.tb ? set.tb : set;
    if (my > opp) mySetWins++;
    else if (opp > my) oppSetWins++;
  }

  if (mySetWins > oppSetWins) return 'win';
  if (oppSetWins > mySetWins) return 'loss';
  if (mySetWins === oppSetWins && score.sets.length > 0) return 'draw';
  return null;
}

export function formatPlayedAt(dateStr: string): string {
  const { year, month, day, weekday } = getKSTComponents(dateStr);
  return `${year}. ${month}. ${day}. (${'일월화수목금토'[weekday]})`;
}

export function formatPlayedTime(dateStr: string): string {
  const { hours, minutes } = getKSTComponents(dateStr);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatDuration(minutes: number | null): string {
  if (!minutes) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

export function formatCost(cost: number | null): string {
  if (cost === null || cost === undefined) return '-';
  if (cost === 0) return '무료';
  return `${cost.toLocaleString('ko-KR')}원`;
}

export function buildRecordSummary(record: GameRecord): string {
  const parts: string[] = [];
  parts.push(formatPlayedAt(record.played_at));
  parts.push(record.court_name);
  parts.push(formatScore(record.score));
  if (record.opponent_name) {
    parts.push(`vs ${record.opponent_name}`);
  }
  return parts.join(' | ');
}

export function calculateWinRate(wins: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((wins / total) * 100);
}

/** "20260218T140000" 형태 (ICS 캘린더용) */
export function formatICSDate(dateStr: string): string {
  const { year, month, day, hours, minutes, seconds } = getKSTComponents(dateStr);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${year}${pad(month)}${pad(day)}T${pad(hours)}${pad(minutes)}${pad(seconds)}`;
}

export function generateShareToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
