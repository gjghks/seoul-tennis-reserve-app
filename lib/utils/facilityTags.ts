import { SeoulService } from '@/lib/seoulApi';
import { findEnrichment } from '@/lib/data/facilityEnrichment';
import type { SurfaceCategory } from '@/lib/data/facilityEnrichment';

export interface FacilityTag {
  key: string;
  label: string;
  icon: string;
  color: string;
}

const SURFACE_TAG_MAP: Record<string, { key: string; label: string; color: string }> = {
  clay: { key: 'surface-clay', label: '클레이', color: 'bg-orange-200' },
  artificial_grass: { key: 'surface-turf', label: '인조잔디', color: 'bg-lime-200' },
  hard: { key: 'surface-hard', label: '하드코트', color: 'bg-zinc-200' },
};

const TAG_LIMIT = 5;

const NEGATION_PATTERNS = ['없음', '불가', '미설치', '안됨', '없는', '없으', '없습'];

function isNegated(text: string, keyword: string): boolean {
  const idx = text.indexOf(keyword);
  if (idx === -1) return false;
  const surrounding = text.slice(Math.max(0, idx - 20), idx + keyword.length + 10);
  return NEGATION_PATTERNS.some(neg => surrounding.includes(neg));
}

const TAG_DEFINITIONS: Array<{
  key: string;
  label: string;
  icon: string;
  color: string;
  keywords: string[];
}> = [
  { key: 'lighting', label: '조명', icon: '💡', color: 'bg-yellow-200', keywords: ['야간조명', '나이터', '조명'] },
  { key: 'indoor', label: '실내', icon: '🏠', color: 'bg-sky-200', keywords: ['인도어', '실내'] },
  { key: 'outdoor', label: '실외', icon: '🌳', color: 'bg-emerald-200', keywords: ['아웃도어', '실외'] },
  { key: 'parking', label: '주차', icon: '🅿️', color: 'bg-blue-200', keywords: ['주차장', '주차'] },
  { key: 'shower', label: '샤워실', icon: '🚿', color: 'bg-cyan-200', keywords: ['샤워실', '샤워', '탈의'] },
  { key: 'surface-clay', label: '클레이', icon: '🎾', color: 'bg-orange-200', keywords: ['클레이'] },
  { key: 'surface-hard', label: '하드코트', icon: '🎾', color: 'bg-zinc-200', keywords: ['하드코트', '하드', '케미칼'] },
  { key: 'surface-turf', label: '인조잔디', icon: '🎾', color: 'bg-lime-200', keywords: ['인조잔디', '잔디코트'] },
];

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function stripHtml(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function toMinutes(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(mins) || hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

function extractReservationTag(text: string): FacilityTag | null {
  // '매월 2회 오픈'이나 '월 3회 이상 시 이용 정지', '월 2회 취소 시 이용 제한'은 한 사람의 예약 한도가 아니다.
  const limit = [...text.matchAll(/(매\s*|\d\s*)?(?:월|한\s*달)\s*(\d{1,2})\s*회(?!\s*(?:오픈|이상|취소))/g)].find((match) => {
    const nearby = text.slice(Math.max(0, match.index - 30), match.index + match[0].length + 15);
    return !match[1] && /예약|이용|사용/.test(nearby);
  });
  if (!limit) return null;

  const count = Number(limit[2]);

  return {
    key: 'reservation-limit',
    label: `월 ${count}회`,
    icon: '📅',
    color: 'bg-pink-200',
  };
}

export function extractFacilityTags(court: SeoulService): FacilityTag[] {
  // List payloads drop DTLCONT and carry tags computed from the full record (see courtListView).
  if (court.FACILITY_TAGS) return court.FACILITY_TAGS;

  const tags: FacilityTag[] = [];
  const seen = new Set<string>();

  const pushTag = (tag: FacilityTag) => {
    if (seen.has(tag.key) || tags.length >= TAG_LIMIT) return;
    seen.add(tag.key);
    tags.push(tag);
  };

  const payText = normalizeText(court.PAYATNM || '');
  if (payText.includes('무료')) {
    pushTag({ key: 'free', label: '무료', icon: '🆓', color: 'bg-emerald-200' });
  } else if (payText.includes('유료')) {
    pushTag({ key: 'paid', label: '유료', icon: '💳', color: 'bg-rose-200' });
  }

  const enrichment = findEnrichment(court.SVCNM, court.AREANM, court.PLACENM);

  if (enrichment && enrichment.courtCount > 0) {
    pushTag({ key: 'court-count', label: `${enrichment.courtCount}면`, icon: '🏟️', color: 'bg-violet-200' });
  }

  const svcName = normalizeText(court.SVCNM || '');
  const hasOutdoorInName = /야외|아웃도어/.test(svcName);
  const hasIndoorInName = /실내|인도어/.test(svcName);

  const detailText = normalizeText(stripHtml(court.DTLCONT || ''));
  const isMentioned = (definition: (typeof TAG_DEFINITIONS)[number]) =>
    !(definition.key === 'parking' && /별도\s*주차장\s*없/.test(detailText)) &&
    definition.keywords.some(keyword => detailText.includes(keyword) && !isNegated(detailText, keyword));

  let surfaceHandled = false;
  if (enrichment) {
    const cat = enrichment.surfaceCategory as SurfaceCategory;
    const mapped = SURFACE_TAG_MAP[cat];
    if (mapped) {
      pushTag({ ...mapped, icon: '🎾' });
      surfaceHandled = true;
    } else if (cat === 'mixed' && enrichment.surfaces.length > 0) {
      // '야외 인조잔디 1면, 실내 하드 3면'처럼 나뉘어 있으면 이 코트에 맞는 바닥만 쓴다.
      const side = hasIndoorInName ? '실내' : hasOutdoorInName ? '야외' : null;
      const ownSurface = side && enrichment.surfaceDisplay.split(', ').find(part => part.startsWith(side));
      const matchedDefs = enrichment.surfaces
        .filter(({ type }) => !ownSurface || ownSurface.includes(type))
        .flatMap(({ type }) => TAG_DEFINITIONS.find(d =>
          d.key.startsWith('surface-') && d.keywords.some(kw => type.includes(kw))
        ) ?? []);
      // 삼청처럼 안내문에 예약하는 코트의 바닥만 적힌 곳은 그 바닥만 쓴다.
      const mentionedDefs = matchedDefs.filter(isMentioned);
      const shownDefs = mentionedDefs.length > 0 ? mentionedDefs : matchedDefs;
      if (shownDefs.length > 0) {
        const { key, icon, color } = shownDefs[0];
        pushTag({ key, label: shownDefs.map(d => d.label).join('·'), icon, color });
        surfaceHandled = true;
      }
    }
  }

  const nonSurfaceDefinitions = surfaceHandled
    ? TAG_DEFINITIONS.filter(d => !d.key.startsWith('surface-'))
    : TAG_DEFINITIONS;

  // 둘을 따로 넣으면 TAG_LIMIT에 걸려 '실내'만 남을 수 있다.
  const hasBothSides = !hasIndoorInName && !hasOutdoorInName &&
    TAG_DEFINITIONS.filter(d => d.key === 'indoor' || d.key === 'outdoor').every(isMentioned);

  for (const definition of nonSurfaceDefinitions) {
    if (hasBothSides && definition.key === 'outdoor') continue;
    if (hasBothSides && definition.key === 'indoor') {
      pushTag({ key: 'indoor-outdoor', label: '실내·실외', icon: definition.icon, color: definition.color });
    } else if (isMentioned(definition)) {
      pushTag({
        key: definition.key,
        label: definition.label,
        icon: definition.icon,
        color: definition.color,
      });
    }
  }

  const reservationTag = extractReservationTag(detailText);
  if (reservationTag) {
    pushTag(reservationTag);
  }

  const endTime = toMinutes(court.V_MAX || '');
  if (endTime !== null && endTime >= 20 * 60) {
    pushTag({ key: 'night-available', label: '야간 이용 가능', icon: '🌙', color: 'bg-indigo-200' });
  }

  if (hasOutdoorInName && seen.has('indoor')) {
    const idx = tags.findIndex(t => t.key === 'indoor');
    if (idx !== -1) { tags.splice(idx, 1); seen.delete('indoor'); }
  }
  if (hasIndoorInName && seen.has('outdoor')) {
    const idx = tags.findIndex(t => t.key === 'outdoor');
    if (idx !== -1) { tags.splice(idx, 1); seen.delete('outdoor'); }
  }

  return tags;
}
