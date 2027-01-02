export type QueryScriptType = 'empty' | 'hangul' | 'latin' | 'number' | 'mixed' | 'other';

export type QueryLengthBucket = '0' | '1' | '2-3' | '4-6' | '7+';

export type SearchRankingProfile = 'balanced' | 'precision' | 'recall';

export const SEARCH_ALGO_VERSION = 'court-search-v2.5';

export const LEGACY_SEARCH_ALGO_VERSION = 'court-search-v1-legacy-substring';

interface ScoringProfile {
  placeWeight: number;
  districtWeight: number;
  nameMatchBoost: number;
  availabilityBoost: number;
}

interface SearchableCourt {
  SVCID: string;
  SVCNM?: string;
  PLACENM?: string;
  AREANM?: string;
  SVCSTATNM?: string;
}

interface RankedCourt<T> {
  court: T;
  score: number;
  /** 검색어가 한 칸에 그대로 이어져 나온다. 단어가 흩어져 맞은 코트보다 먼저 보여준다. */
  isWholeMatch: boolean;
  isAvailable: boolean;
  index: number;
}

interface MatchTokens {
  normalized: string;
  compact: string;
  jamo: string;
  choseong: string;
}

export interface QueryFeatures {
  normalized: string;
  normalizedCompact: string;
  jamo: string;
  choseong: string;
  scriptType: QueryScriptType;
  length: number;
  lengthBucket: QueryLengthBucket;
  isChoseongOnly: boolean;
}

export interface RankCourtsOptions<T> {
  limit?: number;
  includeDistrict?: boolean;
  isAvailable?: (court: T) => boolean;
  profile?: SearchRankingProfile;
}

const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;
const CHOSEONG_LIST = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNGSEONG_LIST = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
// 겹받침은 풀어 쓴다. '수락산'을 치는 도중의 '수띿'도 '수락ㅅ'으로 읽혀 같은 코트를 찾는다.
const JONGSEONG_LIST = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const SCORING_PROFILES: Record<SearchRankingProfile, ScoringProfile> = {
  balanced: {
    placeWeight: 0.72,
    districtWeight: 0.55,
    nameMatchBoost: 120,
    availabilityBoost: 15,
  },
  precision: {
    placeWeight: 0.65,
    districtWeight: 0.4,
    nameMatchBoost: 150,
    availabilityBoost: 10,
  },
  recall: {
    placeWeight: 0.8,
    districtWeight: 0.65,
    nameMatchBoost: 90,
    availabilityBoost: 20,
  },
};

const normalizeSearchText = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLowerCase();

const compactSearchText = (value: string): string =>
  normalizeSearchText(value).replace(/\s+/g, '');

const decomposeHangulToJamo = (value: string): string => {
  let result = '';

  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < HANGUL_BASE || code > HANGUL_END) {
      result += char;
      continue;
    }

    const offset = code - HANGUL_BASE;
    const choseongIndex = Math.floor(offset / 588);
    const jungseongIndex = Math.floor((offset % 588) / 28);
    const jongseongIndex = offset % 28;

    result += CHOSEONG_LIST[choseongIndex] + JUNGSEONG_LIST[jungseongIndex] + JONGSEONG_LIST[jongseongIndex];
  }

  return result;
};

const extractChoseong = (value: string): string => {
  let result = '';

  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= HANGUL_BASE && code <= HANGUL_END) {
      const offset = code - HANGUL_BASE;
      result += CHOSEONG_LIST[Math.floor(offset / 588)];
      continue;
    }

    if (/^[ㄱ-ㅎ]$/.test(char)) {
      result += char;
    }
  }

  return result;
};

const detectQueryScript = (query: string): QueryScriptType => {
  const compact = compactSearchText(query);
  if (!compact) {
    return 'empty';
  }

  const hasHangul = /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(compact);
  const hasLatin = /[a-z]/i.test(compact);
  const hasNumber = /\d/.test(compact);

  if (hasHangul && (hasLatin || hasNumber)) {
    return 'mixed';
  }
  if (hasHangul) {
    return 'hangul';
  }
  if (hasLatin && hasNumber) {
    return 'mixed';
  }
  if (hasLatin) {
    return 'latin';
  }
  if (hasNumber) {
    return 'number';
  }

  return 'other';
};

const getQueryLengthBucket = (length: number): QueryLengthBucket => {
  if (length <= 0) {
    return '0';
  }
  if (length === 1) {
    return '1';
  }
  if (length <= 3) {
    return '2-3';
  }
  if (length <= 6) {
    return '4-6';
  }

  return '7+';
};

export const getQueryFeatures = (query: string): QueryFeatures => {
  const normalized = normalizeSearchText(query);
  const normalizedCompact = compactSearchText(query);
  const jamo = decomposeHangulToJamo(normalizedCompact);
  const choseong = extractChoseong(normalizedCompact);

  return {
    normalized,
    normalizedCompact,
    jamo,
    choseong,
    scriptType: detectQueryScript(query),
    length: normalizedCompact.length,
    lengthBucket: getQueryLengthBucket(normalizedCompact.length),
    isChoseongOnly: normalizedCompact.length > 0 && /^[ㄱ-ㅎ]+$/.test(normalizedCompact),
  };
};

const getMatchTokens = (value: string | undefined): MatchTokens => {
  const normalized = normalizeSearchText(value ?? '');
  const compact = normalized.replace(/\s+/g, '');

  return {
    normalized,
    compact,
    jamo: decomposeHangulToJamo(compact),
    choseong: extractChoseong(compact),
  };
};

const scoreFieldMatch = (query: QueryFeatures, target: MatchTokens): number => {
  if (!target.compact || !query.normalizedCompact) {
    return 0;
  }

  let score = 0;

  if (target.compact === query.normalizedCompact) {
    score = Math.max(score, 1000);
  } else if (target.compact.startsWith(query.normalizedCompact)) {
    score = Math.max(score, 850);
  } else if (target.compact.includes(query.normalizedCompact)) {
    score = Math.max(score, 520);
  }

  if (target.normalized.startsWith(query.normalized)) {
    score = Math.max(score, 760);
  } else if (target.normalized.includes(query.normalized)) {
    score = Math.max(score, 460);
  }

  if (query.jamo) {
    if (target.jamo.startsWith(query.jamo)) {
      score = Math.max(score, 690);
    } else if (target.jamo.includes(query.jamo)) {
      score = Math.max(score, 430);
    }
  }

  if (query.isChoseongOnly && query.choseong) {
    if (target.choseong.startsWith(query.choseong)) {
      score = Math.max(score, 660);
    } else if (target.choseong.includes(query.choseong)) {
      score = Math.max(score, 400);
    }
  }

  return score;
};

/** 거의 모든 코트 이름에 들어 있어 무엇을 찾는지 알려 주지 않는 말. */
const GENERIC_WORDS = new Set(['테니스장', '테니스', '코트']);

const ATTACHED_GENERIC_WORD = /(?<=\S)(테니스장|테니스코트|테니스|코트)(?=\s|$)/g;

/** 여러 단어로 된 검색어에서 코트를 가려낼 단어들. 한 단어이거나 흔한 말뿐이면 비어 있다. */
const getQueryWords = (query: QueryFeatures): QueryFeatures[] => {
  const words = query.normalized.split(' ');
  return words.length > 1 ? words.filter((word) => !GENERIC_WORDS.has(word)).map(getQueryFeatures) : [];
};

export const rankCourtsByQuery = <T extends SearchableCourt>(
  courts: T[],
  query: string,
  options: RankCourtsOptions<T> = {},
): T[] => {
  const features = getQueryFeatures(query);
  if (!features.normalizedCompact) {
    return [];
  }

  const words = getQueryWords(features);
  const includeDistrict = options.includeDistrict ?? true;
  const isAvailable = options.isAvailable ?? ((court: T) => court.SVCSTATNM === '접수중' || (court.SVCSTATNM ?? '').includes('예약가능'));
  const limit = options.limit ?? courts.length;
  const profile = SCORING_PROFILES[options.profile ?? 'balanced'];

  const ranked: RankedCourt<T>[] = courts
    .map((court, index) => {
      const name = getMatchTokens(court.SVCNM);
      const place = getMatchTokens(court.PLACENM);
      const district = getMatchTokens(includeDistrict ? court.AREANM : '');
      const scoreCourt = (part: QueryFeatures): number => {
        const nameScore = scoreFieldMatch(part, name);
        return (
          nameScore +
          Math.round(scoreFieldMatch(part, place) * profile.placeWeight) +
          Math.round(scoreFieldMatch(part, district) * profile.districtWeight) +
          (nameScore > 0 ? profile.nameMatchBoost : 0)
        );
      };

      let score = scoreCourt(features);
      const isWholeMatch = score > 0;
      if (!isWholeMatch) {
        const wordScores = words.map(scoreCourt);
        if (wordScores.every((wordScore) => wordScore > 0)) {
          score = wordScores.reduce((sum, wordScore) => sum + wordScore, 0);
        }
      }
      // 맞는 코트끼리의 순서만 바꾼다. 맞지 않는 코트에 더하면 결과에 끼어든다.
      if (score > 0 && isAvailable(court)) {
        score += profile.availabilityBoost;
      }

      return {
        court,
        score,
        isWholeMatch,
        isAvailable: isAvailable(court),
        index,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (a.isWholeMatch !== b.isWholeMatch) {
        return a.isWholeMatch ? -1 : 1;
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (a.isAvailable !== b.isAvailable) {
        return a.isAvailable ? -1 : 1;
      }

      const nameCompare = (a.court.SVCNM ?? '').localeCompare((b.court.SVCNM ?? ''), 'ko');
      if (nameCompare !== 0) {
        return nameCompare;
      }

      const placeCompare = (a.court.PLACENM ?? '').localeCompare((b.court.PLACENM ?? ''), 'ko');
      if (placeCompare !== 0) {
        return placeCompare;
      }

      const idCompare = a.court.SVCID.localeCompare(b.court.SVCID);
      if (idCompare !== 0) {
        return idCompare;
      }

      return a.index - b.index;
    });

  if (ranked.length === 0) {
    // '뚝섬테니스장'처럼 붙여 쓴 검색어는 끝의 흔한 말을 떼고 한 번 더 찾는다.
    const separated = features.normalized.replace(ATTACHED_GENERIC_WORD, '');
    if (separated !== features.normalized) {
      return rankCourtsByQuery(courts, separated, options);
    }
  }

  return ranked.slice(0, limit).map((item) => item.court);
};

/** 순위가 높은 코트부터 limit개를 고른다. 회차가 많은 한 시설이 자리를 다 차지하지 않도록 시설마다 둘씩 먼저 넣는다. */
export const pickAcrossPlaces = <T extends SearchableCourt>(ranked: T[], limit: number): T[] => {
  if (ranked.length <= limit) return ranked;

  const perPlace = new Map<string, number>();
  const first: T[] = [];
  const rest: T[] = [];
  for (const court of ranked) {
    const place = `${court.AREANM}|${court.PLACENM}`;
    const count = perPlace.get(place) ?? 0;
    perPlace.set(place, count + 1);
    (count < 2 ? first : rest).push(court);
  }
  return [...first, ...rest].slice(0, limit);
};
