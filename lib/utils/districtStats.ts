import { SeoulService } from '@/lib/seoulApi';
import { isIndependentCourt, TEMPORARY_CLOSURE_STATUS } from '@/lib/data/independentCourts';
import { bookingPressure, isCourtAvailable, isExternalReservation } from '@/lib/utils/courtStatus';
import { facilityKeyOf, isFreeFacility } from '@/lib/utils/tennisDistrictStats';
import { DISTRICTS, KOREAN_TO_SLUG } from '@/lib/constants/districts';

export interface DistrictGuideStats {
  nameKo: string;
  slug: string;
  totalCourts: number;
  externalCourts: number;
  availableCourts: number;
  availableRate: number | null; // 0~100, 예약 현황을 아는 시설 기준. 아는 시설이 없으면 null
  /**
   * 예약할 수 있는 시설이 없는 이유. 있거나 현황을 모르면 null.
   * full: 자리가 다 참, preparing: '안내중'(접수 기간 안이어도 아직 받지 않을 수 있음), closed: 그 밖(접수종료 등)
   * noneToday: 현황을 아는 곳이 외부 시설뿐. 외부 시설의 '예약마감'은 오늘 자리가 없다는 뜻일 뿐이다.
   */
  unavailableReason: 'full' | 'fullAndPreparing' | 'preparing' | 'closed' | 'noneToday' | null;
  /** 예약 현황을 아는 시설 수 (예약 가능률의 분모) */
  ratedCourts: number;
  freeCourts: number;
  freeRate: number; // 0~100
  paidCourts: number;
  competitionRate: number | null; // 마감 비율 0~100 (높을수록 경쟁 치열). 접수 중이거나 마감된 회차가 없으면 null
  earliestOpen: string | null; // e.g. "06:00"
  latestClose: string | null; // e.g. "22:00"
  courtNames: string[];
  placeNames: string[];
  hasExternalOnly: boolean; // true if ALL courts in this district use external reservation
}

export interface AllDistrictStats {
  districts: DistrictGuideStats[];
  seoulAverage: {
    totalCourts: number;
    availableRate: number;
    freeRate: number;
    competitionRate: number;
  };
  totalCourtsSeoul: number;
  totalAvailableSeoul: number;
  lastUpdated: string;
}

function parseTime(timeStr: string): number | null {
  if (!timeStr) return null;
  const clean = timeStr.replace(/[^0-9:]/g, '');
  const parts = clean.split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

export function computeDistrictStats(services: SeoulService[]): DistrictGuideStats {
  // Facility-level aggregation: collapse reservation rows (court × time-block ×
  // date-range) to physical facilities via PLACENM, matching the home page. Counts
  // and their paired rates (available/free) are therefore per-facility, so "시설 수"
  // means real courts, not the volatile number of open reservation windows.
  const facilities = new Map<string, { available: boolean; rated: boolean; external: boolean; rows: SeoulService[] }>();
  for (const s of services) {
    const key = facilityKeyOf(s);
    const available = isCourtAvailable(s.SVCSTATNM);
    const rated = !isExternalReservation(s.SVCSTATNM) && s.SVCSTATNM !== TEMPORARY_CLOSURE_STATUS;
    const external = isIndependentCourt(s.SVCID);
    const prev = facilities.get(key);
    if (prev) {
      // A facility qualifies if ANY of its reservation services qualifies.
      prev.available = prev.available || available;
      prev.rated = prev.rated || rated;
      prev.external = prev.external || external;
      prev.rows.push(s);
    } else {
      facilities.set(key, { available, rated, external, rows: [s] });
    }
  }

  let total = 0;
  let available = 0;
  let rated = 0;
  let externalCount = 0;
  let free = 0;
  for (const f of facilities.values()) {
    total++;
    if (f.available) available++;
    if (f.rated) rated++;
    if (f.external) externalCount++;
    if (isFreeFacility(f.rows)) free++;
  }

  // Competition (마감 비율) stays ROW-based on purpose: it measures how booked-up the
  // actual reservation windows are. A facility-level closed-rate would collapse to the
  // mere complement of availability and lose that signal.
  const pressure = bookingPressure(services.filter(s => !isIndependentCourt(s.SVCID)).map(s => s.SVCSTATNM));

  let earliestMinutes: number | null = null;
  let latestMinutes: number | null = null;

  for (const svc of services) {
    const openMin = parseTime(svc.V_MIN);
    const closeMin = parseTime(svc.V_MAX);
    if (openMin !== null && (earliestMinutes === null || openMin < earliestMinutes)) {
      earliestMinutes = openMin;
    }
    if (closeMin !== null && (latestMinutes === null || closeMin > latestMinutes)) {
      latestMinutes = closeMin;
    }
  }

  const seoulStatuses = services.filter(s => !isIndependentCourt(s.SVCID)).map(s => s.SVCSTATNM);
  const isFull = seoulStatuses.includes('예약마감');
  const isPreparing = seoulStatuses.includes('안내중');
  const unavailableReason = available > 0 || rated === 0 ? null
    : seoulStatuses.length === 0 ? 'noneToday'
    : isFull && isPreparing ? 'fullAndPreparing'
    : isFull ? 'full'
    : isPreparing ? 'preparing'
    : 'closed';

  const district = services[0]?.AREANM || '';
  const slug = KOREAN_TO_SLUG[district] || '';

  return {
    nameKo: district,
    slug,
    totalCourts: total,
    externalCourts: externalCount,
    availableCourts: available,
    availableRate: rated > 0 ? Math.round((available / rated) * 100) : null,
    unavailableReason,
    ratedCourts: rated,
    freeCourts: free,
    freeRate: total > 0 ? Math.round((free / total) * 100) : 0,
    paidCourts: total - free,
    competitionRate: pressure.open + pressure.full > 0 ? Math.round(pressure.rate * 100) : null,
    earliestOpen: earliestMinutes !== null ? minutesToTime(earliestMinutes) : null,
    latestClose: latestMinutes !== null ? minutesToTime(latestMinutes) : null,
    courtNames: [...new Set(services.map(s => s.SVCNM))],
    placeNames: [...new Set(services.filter(s => s.PLACENM?.trim()).map(facilityKeyOf))],
    hasExternalOnly: total > 0 && externalCount === total,
  };
}

/** @param updatedAt 목록을 받은 시각 (계산한 시각이 아니다) */
export function computeAllDistrictStats(allServices: SeoulService[], updatedAt: string): AllDistrictStats {
  const byDistrict: Record<string, SeoulService[]> = {};
  for (const svc of allServices) {
    if (!byDistrict[svc.AREANM]) {
      byDistrict[svc.AREANM] = [];
    }
    byDistrict[svc.AREANM].push(svc);
  }

  const districtStats: DistrictGuideStats[] = DISTRICTS
    .filter(d => byDistrict[d.nameKo] && byDistrict[d.nameKo].length > 0)
    .map(d => computeDistrictStats(byDistrict[d.nameKo]));

  const districtServices = DISTRICTS
    .map(d => byDistrict[d.nameKo] || [])
    .flat();

  districtStats.sort((a, b) => b.totalCourts - a.totalCourts);

  // Facility-based totals (counts + available/free rates).
  const totalCourts = districtStats.reduce((sum, d) => sum + d.totalCourts, 0);
  const totalAvailable = districtStats.reduce((sum, d) => sum + d.availableCourts, 0);
  const totalFree = districtStats.reduce((sum, d) => sum + d.freeCourts, 0);
  const totalRated = districtStats.reduce((sum, d) => sum + d.ratedCourts, 0);

  // Competition stays ROW-based, so its denominator must also be rows (Seoul-API
  // reservation windows), NOT the facility count — otherwise rows/facilities > 100%.
  const totalPressure = bookingPressure(
    districtServices.filter(s => !isIndependentCourt(s.SVCID)).map(s => s.SVCSTATNM)
  );

  return {
    districts: districtStats,
    seoulAverage: {
      totalCourts: districtStats.length > 0 ? Math.round(totalCourts / districtStats.length) : 0,
      availableRate: totalRated > 0 ? Math.round((totalAvailable / totalRated) * 100) : 0,
      freeRate: totalCourts > 0 ? Math.round((totalFree / totalCourts) * 100) : 0,
      competitionRate: Math.round(totalPressure.rate * 100),
    },
    totalCourtsSeoul: totalCourts,
    totalAvailableSeoul: totalAvailable,
    lastUpdated: updatedAt,
  };
}

/** 값이 큰 순서의 순위. 값이 같으면 순위도 같다. 없는 구는 0. */
export function getDistrictRank(stats: AllDistrictStats, districtNameKo: string, key: 'totalCourts' | 'availableCourts' | 'freeCourts' | 'competitionRate'): number {
  const target = stats.districts.find(d => d.nameKo === districtNameKo);
  if (!target) return 0;
  const value = target[key] ?? -1;
  return stats.districts.filter(d => (d[key] ?? -1) > value).length + 1;
}

export function getCompetitionLabel(rate: number | null): string {
  if (rate === null) return '정보 없음';
  if (rate >= 70) return '매우 높음';
  if (rate >= 50) return '높음';
  if (rate >= 30) return '보통';
  if (rate >= 10) return '낮음';
  return '매우 낮음';
}

export function getCompetitionStars(rate: number | null): string {
  if (rate === null) return '-';
  if (rate >= 80) return '★★★★★';
  if (rate >= 60) return '★★★★';
  if (rate >= 40) return '★★★';
  if (rate >= 20) return '★★';
  return '★';
}
