'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Map as KakaoMap, MapMarker, CustomOverlayMap, ZoomControl } from 'react-kakao-maps-sdk';
import Link from 'next/link';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemeClass } from '@/lib/cn';
import { useAddressState } from '@/lib/hooks/useAddressState';
import { useFreshCourts } from '@/lib/hooks/useFreshCourts';
import { useKakaoLoaderWithHttps } from '@/lib/hooks/useKakaoLoaderWithHttps';
import { isCourtAccepting, isCourtAvailable, getGroupStatusLabel, getStatusLabel } from '@/lib/utils/courtStatus';
import { DISTRICTS, KOREAN_TO_SLUG, SLUG_TO_KOREAN } from '@/lib/constants/districts';
import type { SeoulService } from '@/lib/seoulApi';

interface CourtGroup {
  key: string;
  lat: number;
  lng: number;
  placeName: string;
  district: string;
  courts: SeoulService[];
  hasAvailable: boolean;
}

function getShortName(svcnm: string, placeName: string): string {
  const normalized = placeName.replace(/\s/g, '');
  const svcNormalized = svcnm.replace(/\s/g, '');
  if (svcNormalized.startsWith(normalized)) {
    const rest = svcnm.slice(svcnm.indexOf(placeName.trim()) + placeName.trim().length).trim();
    return rest || svcnm;
  }
  return svcnm;
}

function computeMapBounds(targetCourts: SeoulService[]): { center: { lat: number; lng: number }; level: number } | null {
  const valid = targetCourts.filter(c => c.X && c.Y && parseFloat(c.X) !== 0 && parseFloat(c.Y) !== 0);
  if (valid.length === 0) return null;

  const lats = valid.map(c => parseFloat(c.Y));
  const lngs = valid.map(c => parseFloat(c.X));
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };

  if (valid.length === 1) return { center, level: 5 };

  const latMeters = (maxLat - minLat) * 111320;
  const lngMeters = (maxLng - minLng) * 88900;
  const maxSpanMeters = Math.max(latMeters, lngMeters);
  const requiredMeters = maxSpanMeters * 2.5;

  let level = 1;
  for (let l = 1; l <= 14; l++) {
    if (Math.pow(2, l - 1) * 0.5 * 600 >= requiredMeters) {
      level = l;
      break;
    }
  }

  return { center, level: Math.max(level, 4) };
}

interface MapView {
  center: { lat: number; lng: number };
  /** 없으면 지금 배율을 그대로 둔다. */
  level?: number;
  /** center 위에 안내 창이 열린다. */
  withPopup?: boolean;
}

const SEOUL_VIEW = { center: { lat: 37.5665, lng: 126.978 }, level: 8 };
const MY_LOCATION_LEVEL = 5;
/** 안내 창 높이의 1.15배 위에서 창이 시작한다. 아래 max-h의 1.15도 같은 값이다. */
const POPUP_ANCHOR = 1.15;
const POPUP_MARGIN = 8;

interface MapDiscoveryContentProps {
  courts: SeoulService[];
  updatedAt: string;
}

export default function MapDiscoveryContent({ courts: savedCourts, updatedAt }: MapDiscoveryContentProps) {
  const { courts } = useFreshCourts(savedCourts, updatedAt);
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const [, error] = useKakaoLoaderWithHttps();

  const [openedGroup, setSelectedGroup] = useState<CourtGroup | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [map, setMap] = useState<kakao.maps.Map | null>(null);
  const [view, setView] = useState<MapView>(SEOUL_VIEW);
  const showDistrict = (slug: string) => {
    const bounds = computeMapBounds(courts.filter(c => c.AREANM === SLUG_TO_KOREAN[slug]));
    if (bounds) setView(bounds);
  };
  const [districtSlug, setDistrictSlug] = useAddressState('district', showDistrict);
  const selectedDistrict = SLUG_TO_KOREAN[districtSlug ?? ''] ?? 'all';
  const [locating, setLocating] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 손으로 옮기거나 확대한 것은 view에 남지 않으므로, 값이 같아도 누를 때마다 지도에 직접 적용한다.
  useEffect(() => {
    if (!map) return;
    if (view.level) map.setLevel(view.level);
    const center = new kakao.maps.LatLng(view.center.lat, view.center.lng);
    map.setCenter(center);
    if (!view.withPopup || !popupRef.current) return;
    // 지도가 낮으면 표시를 가운데보다 아래에 두어 안내 창의 제목과 닫기 버튼이 잘리지 않게 한다.
    const projection = map.getProjection();
    const { x, y } = projection.containerPointFromCoords(center);
    const top = y - popupRef.current.offsetHeight * POPUP_ANCHOR - POPUP_MARGIN;
    if (top < 0) map.setCenter(projection.coordsFromContainerPoint(new kakao.maps.Point(x, y + top)));
  }, [map, view]);

  const districtCourts = useMemo(() => {
    if (selectedDistrict === 'all') return courts;
    return courts.filter(c => c.AREANM === selectedDistrict);
  }, [courts, selectedDistrict]);

  const filteredCourts = useMemo(() => {
    return districtCourts.filter(c => c.X && c.Y && parseFloat(c.X) !== 0 && parseFloat(c.Y) !== 0);
  }, [districtCourts]);

  const courtGroups = useMemo(() => {
    const map = new Map<string, CourtGroup>();
    for (const court of filteredCourts) {
      const lat = parseFloat(court.Y);
      const lng = parseFloat(court.X);
      const key = `${lat.toFixed(5)}_${lng.toFixed(5)}`;
      const existing = map.get(key);
      const accepting = isCourtAccepting(court.SVCSTATNM);
      if (existing) {
        existing.courts.push(court);
        if (accepting) {
          existing.hasAvailable = true;
        }
      } else {
        map.set(key, {
          key,
          lat,
          lng,
          placeName: court.PLACENM,
          district: court.AREANM,
          courts: [court],
          hasAvailable: accepting,
        });
      }
    }
    return Array.from(map.values());
  }, [filteredCourts]);

  // 열어 둔 사이에 목록이 새로 오면 같은 시설의 새 정보로 보여준다.
  const selectedGroup = openedGroup && (courtGroups.find((g) => g.key === openedGroup.key) ?? openedGroup);

  const totalAvailable = useMemo(
    () => districtCourts.filter(c => isCourtAvailable(c.SVCSTATNM)).length,
    [districtCourts]
  );

  const availableDistricts = useMemo(() => {
    const set = new Set(courts.map(c => c.AREANM));
    return DISTRICTS.filter(d => set.has(d.nameKo));
  }, [courts]);

  const handleMarkerClick = useCallback((group: CourtGroup) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setSelectedGroup(group);
    setView({ center: { lat: group.lat, lng: group.lng }, withPopup: true });
  }, []);

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) return;
    if (!window.isSecureContext) {
      alert('HTTPS가 아닌 환경에서는 위치 기능을 사용할 수 없습니다.\nlocalhost 또는 HTTPS로 접속해주세요.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setView({ center: loc, level: MY_LOCATION_LEVEL });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        const messages: Record<number, string> = {
          1: '위치 권한이 차단되었습니다.\n\n• 브라우저 주소창 왼쪽 아이콘 → 위치 → 허용\n• Windows: 설정 → 개인정보 → 위치 서비스 켜기',
          2: '현재 위치를 확인할 수 없습니다.',
          3: '위치 요청 시간이 초과되었습니다.',
        };
        alert(messages[err.code] ?? `위치 요청 실패 (코드: ${err.code})`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  if (error) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')}`}>
        <p className={themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')}>
          지도를 불러올 수 없습니다.
        </p>
      </div>
    );
  }

  if (!process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')}`}>
        <p className={themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')}>
          카카오 맵 API 키가 필요합니다.
        </p>
      </div>
    );
  }

  return (
    // 화면이 낮아도 카카오 확대·축소 버튼(지도 위에서 189px까지)이 잘리지 않을 높이는 남긴다.
    <div className="flex flex-col" style={{ height: 'calc(100dvh - 56px - 56px)', minHeight: 244 }}>
      {/* District filter chips */}
      <div
        className={`shrink-0 overflow-x-auto scrollbar-hide ${
          themeClass('bg-nb-bg', 'bg-white dark:bg-slate-900')
        }`}
        style={{ paddingBottom: 4 }}
      >
        <div className="flex items-center gap-1.5 px-3 py-2 min-w-max">
          <button
            type="button"
            onClick={() => {
              setDistrictSlug(null);
              setSelectedGroup(null);
              setView({ ...SEOUL_VIEW });
            }}
            className={`shrink-0 px-3 py-1.5 text-xs font-bold transition-all ${
              selectedDistrict === 'all'
                ? themeClass(
                    'bg-black text-white border-2 border-black rounded-[5px]',
                    'bg-green-600 text-white rounded-full'
                  )
                : themeClass(
                    'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] text-black dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-700',
                    'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full text-gray-600 dark:text-slate-300 hover:border-green-300'
                  )
            }`}
          >
            전체
          </button>
          {availableDistricts.map(d => (
            <button
              key={d.slug}
              type="button"
              onClick={() => {
                setDistrictSlug(d.slug);
                setSelectedGroup(null);
                showDistrict(d.slug);
              }}
              className={`shrink-0 px-3 py-1.5 text-xs font-bold transition-all ${
                selectedDistrict === d.nameKo
                  ? themeClass(
                      'bg-black text-white border-2 border-black rounded-[5px]',
                      'bg-green-600 text-white rounded-full'
                    )
                  : themeClass(
                      'bg-white border-2 border-black rounded-[5px] text-black hover:bg-gray-100',
                      'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full text-gray-600 dark:text-slate-400 hover:border-green-300'
                    )
              }`}
            >
              {d.nameKo.replace(/구$/, '')}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex-1 min-h-0 [container-type:size]">
        {/* Summary bar - 낮은 지도에서 안내 창 제목을 덮으므로 창이 열리면 숨긴다 */}
        {!selectedGroup && (
          <div
            className={`absolute top-3 left-3 z-10 px-3 py-1.5 text-xs font-bold ${
              themeClass(
                'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[2px_2px_0px_0px_#000] dark:shadow-[2px_2px_0px_0px_#f1f3f8] text-black dark:text-slate-100',
                'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full shadow-sm text-gray-700 dark:text-slate-200'
              )
            }`}
          >
            전체 {districtCourts.length}개 · <span className={themeClass('text-[#16a34a] dark:text-[#4ade80]', 'text-green-700 dark:text-green-400')}>예약가능 {totalAvailable}개</span>
          </div>
        )}

        {/* Locate me button - 지도가 낮으면 축소 버튼과 겹치므로 그 왼쪽에 둔다 */}
        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          className={`absolute bottom-4 right-12 z-10 w-10 h-10 flex items-center justify-center transition-all ${
            themeClass(
              'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[2px_2px_0px_0px_#000] dark:shadow-[2px_2px_0px_0px_#f1f3f8] hover:bg-gray-100 dark:hover:bg-slate-700',
              'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full shadow-md hover:bg-gray-50 dark:hover:bg-slate-700'
            )
          }`}
          aria-label="내 위치로 이동"
        >
          {locating ? (
            <svg className="w-5 h-5 animate-spin text-gray-500" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : (
            <svg className={themeClass('w-5 h-5 text-black dark:text-slate-100', 'w-5 h-5 text-green-700 dark:text-green-400')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v4m0 12v4m10-10h-4M6 12H2" />
            </svg>
          )}
        </button>

        {/* Map */}
        <KakaoMap
          center={SEOUL_VIEW.center}
          style={{ width: '100%', height: '100%' }}
          level={SEOUL_VIEW.level}
          onCreate={setMap}
          onClick={() => {
            if (hoverTimerRef.current) {
              clearTimeout(hoverTimerRef.current);
              hoverTimerRef.current = null;
            }
            setSelectedGroup(null);
          }}
        >
          <ZoomControl position="RIGHT" />

          {courtGroups.map(group => (
            <MapMarker
              key={group.key}
              position={{ lat: group.lat, lng: group.lng }}
              image={{
                src: group.hasAvailable
                  ? 'https://t1.daumcdn.net/localimg/localimages/07/mapapidoc/markerStar.png'
                  : 'https://t1.daumcdn.net/localimg/localimages/07/mapapidoc/marker_red.png',
                size: { width: 24, height: 35 },
              }}
              onClick={() => handleMarkerClick(group)}
            />
          ))}

          {/* User location marker */}
          {userLocation && (
            <CustomOverlayMap position={userLocation} zIndex={20}>
              <div className="relative">
                <div className="w-4 h-4 bg-blue-500 border-2 border-white rounded-full shadow-lg" />
                <div className="absolute inset-0 w-4 h-4 bg-blue-500 rounded-full animate-ping opacity-30" />
              </div>
            </CustomOverlayMap>
          )}

          {/* Selected group overlay */}
          {selectedGroup && (
            // 카카오는 창을 처음 붙일 때만 높이를 재므로, 시설이나 코트 수가 바뀌면 새로 만든다.
            <CustomOverlayMap
              key={`${selectedGroup.key}_${selectedGroup.courts.length}`}
              position={{ lat: selectedGroup.lat, lng: selectedGroup.lng }}
              yAnchor={POPUP_ANCHOR}
              zIndex={10}
              clickable
            >
              {/* 좁은 지도에서는 오른쪽 확대·축소 버튼이 닫기 버튼을 덮지 않게 폭을 줄인다 */}
              <div
                ref={popupRef}
                style={{ width: 300, padding: 14, boxSizing: 'border-box', whiteSpace: 'normal' }}
                className={`flex flex-col max-h-[calc((100cqh-16px)/1.15)] max-w-[calc(100cqw-72px)] ${
                  isNeoBrutalism
                    ? 'bg-white border-2 border-black rounded-[5px] shadow-[3px_3px_0px_0px_#000]'
                    : 'bg-white border border-gray-200 rounded-xl shadow-lg'
                }`}
              >
                {/* Header */}
                <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: isNeoBrutalism ? '#000' : '#111' }}>
                      {selectedGroup.placeName}
                      {selectedGroup.courts.length > 1 && (
                        <span style={{ marginLeft: 4, fontSize: 11, fontWeight: 400, color: isNeoBrutalism ? 'rgba(0,0,0,0.4)' : '#999' }}>
                          ({selectedGroup.courts.length}개)
                        </span>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="닫기"
                    onClick={() => setSelectedGroup(null)}
                    style={{ flexShrink: 0, marginLeft: 8, fontSize: 12, padding: 2, cursor: 'pointer', background: 'none', border: 'none', color: '#aaa' }}
                  >
                    ✕
                  </button>
                </div>

                {/* District badge */}
                <div style={{ flexShrink: 0, marginBottom: 8 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: isNeoBrutalism ? 3 : 12,
                      background: isNeoBrutalism ? '#facc15' : '#f0fdf4',
                      border: isNeoBrutalism ? '1px solid #000' : '1px solid #bbf7d0',
                      color: isNeoBrutalism ? '#000' : '#15803d',
                    }}
                  >
                    {selectedGroup.district}
                  </span>
                  <span style={{ marginLeft: 6, fontSize: 11, color: isNeoBrutalism ? 'rgba(0,0,0,0.4)' : '#9ca3af' }}>
                    {getGroupStatusLabel(selectedGroup.courts)}
                  </span>
                </div>

                {/* Court list */}
                <div
                  onWheel={(e) => e.stopPropagation()}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    maxHeight: selectedGroup.courts.length > 6 ? 220 : undefined,
                    overflowY: 'auto',
                    minHeight: 0,
                  }}
                >
                  {selectedGroup.courts.map(court => {
                    const isAvailable = isCourtAccepting(court.SVCSTATNM);
                    const shortName = getShortName(court.SVCNM, selectedGroup.placeName);
                    const slug = KOREAN_TO_SLUG[court.AREANM];
                    return (
                      <Link
                        key={court.SVCID}
                        href={slug ? `/${slug}/${encodeURIComponent(court.SVCID)}` : '#'}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          width: '100%',
                          textAlign: 'left',
                          padding: '6px 10px',
                          fontSize: 13,
                          lineHeight: 1.4,
                          textDecoration: 'none',
                          border: isNeoBrutalism ? '1px solid rgba(0,0,0,0.15)' : '1px solid #e5e5e5',
                          borderRadius: 5,
                        }}
                      >
                        <span style={{
                          fontWeight: 500,
                          color: isNeoBrutalism ? '#000' : '#333',
                          wordBreak: 'keep-all',
                        }}>
                          {shortName}
                        </span>
                        <span style={{
                          flexShrink: 0,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 700,
                          borderRadius: 3,
                          background: isAvailable ? (isNeoBrutalism ? '#a3e635' : '#dcfce7') : (isNeoBrutalism ? '#e5e5e5' : '#f3f4f6'),
                          color: isAvailable ? (isNeoBrutalism ? '#000' : '#15803d') : (isNeoBrutalism ? 'rgba(0,0,0,0.4)' : '#9ca3af'),
                        }}>
                          {getStatusLabel(court)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </CustomOverlayMap>
          )}
        </KakaoMap>
      </div>
    </div>
  );
}
