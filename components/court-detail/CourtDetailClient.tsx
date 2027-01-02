'use client';

import dynamic from 'next/dynamic';
import { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { SeoulService } from '@/lib/seoulApi';
import { District } from '@/lib/constants/districts';
import { useTheme } from '@/contexts/ThemeContext';
import { isCourtAvailable, getReservationButtonLabel, getStatusLabel, hasTodayOnlyStatus, receptionClock } from '@/lib/utils/courtStatus';
import { isIndependentCourt } from '@/lib/data/independentCourts';
import FavoriteButton from '@/components/favorite/FavoriteButton';
import ShareButton from '@/components/ui/ShareButton';
import StickyHeader from '@/components/court-detail/StickyHeader';
import OpenDates from '@/components/court-detail/OpenDates';
import type { OpenDatesInfo } from '@/lib/openDates';
import ReviewSection from '@/components/review/ReviewSection';
import AdBanner from '@/components/ads/AdBanner';
import { AD_SLOTS } from '@/lib/adConfig';
import { cn, useThemeClass } from '@/lib/cn';
import FacilityTags from '@/components/ui/FacilityTags';
import { extractFacilityTags } from '@/lib/utils/facilityTags';
import { findEnrichment, getEnrichmentCoordinates } from '@/lib/data/facilityEnrichment';
import { convertToWeatherGrid } from '@/lib/utils/weatherGrid';
import { isOutdoorCourt } from '@/lib/utils/courtPlace';
import WeatherInfoCard from '@/components/weather/WeatherInfoCard';
import { useRecentCourts } from '@/lib/hooks/useRecentCourts';
import SimilarCourts from '@/components/court-detail/SimilarCourts';
import type { SimilarCourt } from '@/lib/utils/similarCourts';
import { retryImport } from '@/lib/utils/retryImport';
import { renderPhoneLinks } from '@/lib/utils/phoneLink';
import CourtAlertButton from '@/components/alert/CourtAlertButton';
import ReservationNotice from '@/components/reservation/ReservationNotice';
import { useFreshCourts } from '@/lib/hooks/useFreshCourts';
import { useOfficialStatus } from '@/lib/hooks/useOfficialStatus';
import { useReservationTip } from '@/lib/hooks/useReservationTip';
import { formatKST, getKSTComponents } from '@/lib/date';

const KakaoShareButton = dynamic(() => retryImport(() => import('@/components/ui/KakaoShareButton'), { optional: true }), {
  ssr: false,
});

const DetailContent = dynamic(() => retryImport(() => import('@/components/court-detail/DetailContent')), {
  loading: () => <div className="skeleton h-64 !rounded-xl" />,
  ssr: false
});

const CourtDetailMap = dynamic(() => retryImport(() => import('@/components/court-detail/CourtDetailMap'), { optional: true }), {
  loading: () => <div className="skeleton h-[200px] !rounded-xl" />,
  ssr: false,
});

const ParkingSection = dynamic(() => retryImport(() => import('@/components/court-detail/ParkingSection'), { optional: true }), {
  ssr: false,
});

const CongestionBadge = dynamic(() => retryImport(() => import('@/components/city-data/CongestionBadge'), { optional: true }), {
  ssr: false,
});

interface CourtDetailClientProps {
  court: SeoulService;
  /** court를 받은 시각 */
  savedAt: string;
  district: District;
  districtSlug: string;
  similarCourts: SimilarCourt[];
  openDates?: OpenDatesInfo | null;
}

export default function CourtDetailClient({ court: savedCourt, savedAt, district, districtSlug, similarCourts, openDates }: CourtDetailClientProps) {
  // 열어 둔 사이에 바뀐 상태를 따라간다. 목록에는 상세 본문이 없어 상태만 쓴다.
  const { courts: freshCourts } = useFreshCourts([savedCourt], savedAt);
  const freshStatus = freshCourts.find((c) => c.SVCID === savedCourt.SVCID)?.SVCSTATNM ?? savedCourt.SVCSTATNM;
  const { court, checkedAt } = useOfficialStatus(
    freshStatus === savedCourt.SVCSTATNM ? savedCourt : { ...savedCourt, SVCSTATNM: freshStatus }
  );
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { addRecentCourt } = useRecentCourts();
  const { handleReservationClick } = useReservationTip();
  const [imageError, setImageError] = useState(false);
  const [showStickyHeader, setShowStickyHeader] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    addRecentCourt({
      svcId: court.SVCID,
      svcName: court.SVCNM,
      district: court.AREANM,
      placeName: court.PLACENM,
      districtSlug,
      viewedAt: Date.now(),
    });
  }, [court.SVCID, addRecentCourt, court.SVCNM, court.AREANM, court.PLACENM, districtSlug]);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          if (headerRef.current) {
            const headerBottom = headerRef.current.getBoundingClientRect().bottom;
            setShowStickyHeader(headerBottom < 0);
          }
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isAvailable = isCourtAvailable(court.SVCSTATNM);
  const isExternal = isIndependentCourt(court.SVCID);
  const canReserve = isAvailable || isExternal;
  const facilityTags = extractFacilityTags(court);
  const enrichment = useMemo(() => findEnrichment(court.SVCNM, court.AREANM, court.PLACENM), [court.SVCNM, court.AREANM, court.PLACENM]);
  const enrichmentCoords = useMemo(() => getEnrichmentCoordinates(court.SVCNM, court.AREANM, court.PLACENM), [court.SVCNM, court.AREANM, court.PLACENM]);

  const weatherGrid = useMemo(() => {
    let longitude = Number.parseFloat(court.X);
    let latitude = Number.parseFloat(court.Y);

    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
      if (enrichmentCoords) {
        longitude = enrichmentCoords.longitude;
        latitude = enrichmentCoords.latitude;
      } else {
        return null;
      }
    }

    return convertToWeatherGrid(longitude, latitude);
  }, [court.X, court.Y, enrichmentCoords]);

  const courtCoords = useMemo(() => {
    const lng = Number.parseFloat(court.X);
    const lat = Number.parseFloat(court.Y);
    if (Number.isFinite(lng) && Number.isFinite(lat) && lng !== 0 && lat !== 0) {
      return { lat, lng };
    }
    // Fallback to enrichment coordinates when Seoul API returns empty X/Y
    if (enrichmentCoords) {
      return { lat: enrichmentCoords.latitude, lng: enrichmentCoords.longitude };
    }
    return null;
  }, [court.X, court.Y, enrichmentCoords]);

  const scrollToMap = () => {
    mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    return formatKST(dateStr, { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const infoItems = [
    { icon: '🕐', label: '운영시간', value: `${court.V_MIN || '00:00'} - ${court.V_MAX || '24:00'}` },
    { icon: '💰', label: '이용료', value: court.PAYATNM || '정보 없음' },
    { icon: '📍', label: '지역', value: court.AREANM },
  ];

  return (
     <div className={`min-h-screen scrollbar-hide ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')} `}>
      <StickyHeader 
        court={court} 
        isAvailable={isAvailable} 
        isVisible={showStickyHeader}
        isNeoBrutalism={isNeoBrutalism}
        onReservationClick={handleReservationClick}
      />
      
      <div ref={headerRef} className={themeClass('bg-white dark:bg-slate-900 border-b-[3px] border-black dark:border-[#f1f3f8]', 'bg-white dark:bg-slate-900 border-b border-gray-100 dark:border-slate-800')}>
        <div className="container py-4">
          <div className="flex items-center justify-between mb-4">
            <Link
              href={`/${districtSlug}`}
              className={`inline-flex items-center gap-1.5 text-sm ${themeClass('font-bold text-black dark:text-slate-100 hover:underline underline-offset-4', 'text-gray-500 dark:text-slate-400 hover:text-green-700 transition-colors')}`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              {district.nameKo}
            </Link>
            <div className="flex items-center gap-2">
              <ShareButton
                title={court.SVCNM}
                text={`${court.AREANM} ${court.PLACENM} 테니스장`}
              />
              <KakaoShareButton
                title={court.SVCNM}
                description={`${court.AREANM} ${court.PLACENM} - ${isExternal ? '외부 예약' : court.SVCSTATNM}`}
                imageUrl={court.IMGURL}
              />
              {/* 외부 예약 시설(INDEP_)은 접수 상태를 비교할 수 없어 알림을 보내지 못한다. */}
              {!court.SVCID.startsWith('INDEP_') && (
                <CourtAlertButton court={court} districtSlug={districtSlug} />
              )}
              <FavoriteButton
                svcId={court.SVCID}
                svcName={court.SVCNM}
                district={court.AREANM}
                placeName={court.PLACENM}
              />
            </div>
          </div>

          <h1 className={`text-2xl sm:text-3xl mb-2 break-keep ${themeClass('font-black text-black dark:text-slate-100 uppercase tracking-tight', 'font-bold text-gray-900 dark:text-slate-100')}`}>
            {isNeoBrutalism ? `🎾 ${court.SVCNM}` : court.SVCNM}
          </h1>

          <div className="flex items-center gap-2 flex-wrap">
            {courtCoords ? (
              <button
                type="button"
                onClick={scrollToMap}
                className={`inline-flex items-center gap-1.5 cursor-pointer hover:underline underline-offset-4 ${themeClass('text-black/70 dark:text-slate-300 font-medium', 'text-gray-500 dark:text-slate-400 hover:text-green-700')} transition-colors`}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                {court.PLACENM}
              </button>
            ) : (
              <span className={`inline-flex items-center gap-1.5 ${themeClass('text-black/70 dark:text-slate-300 font-medium', 'text-gray-500 dark:text-slate-400')}`}>
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                {court.PLACENM}
              </span>
            )}
            <span className={themeClass('text-black/30 dark:text-slate-600', 'text-gray-300 dark:text-slate-600')}>·</span>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm font-bold ${
              isNeoBrutalism
                ? `border-2 border-black rounded-[5px] ${
                    isExternal
                      ? 'bg-[#93c5fd] text-black font-black'
                      : isAvailable
                        ? 'bg-[#a3e635] text-black font-black'
                        : 'bg-[#fca5a5] text-black font-black'
                  }`
                : `rounded-full ${
                    isExternal
                      ? 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900'
                      : isAvailable
                        ? 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300'
                        : 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-900'
                  }`
            }`}>
              {isNeoBrutalism && <span className={`w-2.5 h-2.5 rounded-full border border-black ${isExternal ? 'bg-blue-500' : isAvailable ? 'bg-[#a3e635] animate-pulse' : 'bg-red-400'}`} />}
              {!isNeoBrutalism && <span className={`w-2 h-2 rounded-full ${isExternal ? 'bg-blue-500' : isAvailable ? 'bg-green-500 animate-pulse' : 'bg-red-400'}`} />}
              {getStatusLabel(court)}
            </span>
          </div>

          <FacilityTags tags={facilityTags} className="mt-3" />
        </div>
      </div>

      <div className="container py-6">
        {openDates && <OpenDates {...openDates} />}
        {court.SVCURL && (
          <div className="mb-8">
            <a
              href={court.SVCURL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleReservationClick}
                className={isNeoBrutalism
                  ? `w-full flex items-center justify-center gap-3 py-4 px-6 rounded-[5px] font-black text-lg uppercase tracking-wide border-[3px] border-black transition-all ${
                    canReserve
                      ? isExternal
                        ? 'bg-[#60a5fa] text-black shadow-[6px_6px_0px_0px_#000] hover:translate-x-[6px] hover:translate-y-[6px] hover:shadow-none'
                        : 'bg-[#22c55e] text-black shadow-[6px_6px_0px_0px_#000] hover:translate-x-[6px] hover:translate-y-[6px] hover:shadow-none'
                      : 'bg-gray-300 dark:bg-slate-700 text-black/60 dark:text-slate-400 cursor-not-allowed'
                  }`
                  : `w-full flex items-center justify-center gap-3 py-4 px-6 rounded-2xl font-bold text-lg transition-all transform hover:scale-[1.02] active:scale-[0.98] shadow-lg ${
                    canReserve
                      ? isExternal
                        ? 'bg-gradient-to-r from-blue-700 to-blue-600 text-white hover:from-blue-800 hover:to-blue-700 shadow-blue-200'
                        : 'bg-green-700 text-white hover:bg-green-800 shadow-green-200'
                      : 'bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 cursor-not-allowed shadow-none'
                  }`
              }
            >
              {isExternal ? (
                <>
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-1.5-7.5H21m0 0v4.5m0-4.5L10.5 13.5" />
                  </svg>
                  외부 사이트에서 예약
                </>
              ) : isAvailable ? (
                <>
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  {isNeoBrutalism ? '지금 예약!' : '지금 예약하기'}
                </>
              ) : (
                <>
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {getReservationButtonLabel(court.SVCSTATNM)}
                </>
              )}
            </a>
            {!isExternal && <ReservationNotice checkedAt={checkedAt} />}
            {hasTodayOnlyStatus(court) && (
              <p className={cn('mt-3 text-center text-sm', isNeoBrutalism ? 'font-bold text-black/70 dark:text-slate-300' : 'text-gray-600 dark:text-slate-300')}>
                {openDates
                  ? '시간대별로 남은 자리는 예약 사이트에서 확인해 주세요.'
                  : '여기서는 오늘 자리만 확인됩니다. 다른 날짜는 예약 사이트에서 확인해 주세요.'}
              </p>
            )}
          </div>
        )}

        <div className="relative aspect-video rounded-2xl overflow-hidden bg-gray-100 dark:bg-slate-800 mb-6 shadow-sm">
          {court.IMGURL && !imageError ? (
            <Image
              src={court.IMGURL}
              alt={court.SVCNM}
              fill
              sizes="(max-width: 1200px) 100vw, 1200px"
              className="object-cover"
              onError={() => setImageError(true)}
              priority
            />
          ) : court.IMGURL && imageError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-600 dark:text-slate-400">
              <svg className="w-12 h-12 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
              </svg>
              <span className="text-sm">이미지를 불러올 수 없습니다</span>
            </div>
          ) : (
            <Image
               src="/images/court-placeholder.svg"
               alt={`${court.SVCNM} 기본 이미지`}
               fill
                sizes="(max-width: 1200px) 100vw, 1200px"
                className="object-contain"
                priority
                unoptimized
             />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
          {infoItems.map((item) => (
            <div key={item.label} className={isNeoBrutalism
              ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] p-4 text-center shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]'
              : 'bg-white dark:bg-slate-800 rounded-xl p-4 border border-gray-100 dark:border-slate-700 text-center'
            }>
              <div className={isNeoBrutalism
                ? 'w-10 h-10 bg-[#facc15] border-2 border-black rounded-[5px] flex items-center justify-center mx-auto mb-2 text-lg'
                : 'w-10 h-10 bg-gray-50 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-2'
              }>
                {item.icon}
              </div>
              <p className={themeClass('text-xs text-black/60 dark:text-slate-400 mb-1 font-bold uppercase', 'text-xs text-gray-500 dark:text-slate-400 mb-1')}>{item.label}</p>
              <p className={themeClass('font-black text-black dark:text-slate-100 text-sm truncate', 'font-semibold text-gray-800 dark:text-slate-200 text-sm truncate')}>{item.value}</p>
            </div>
          ))}
           <div className={isNeoBrutalism
            ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] p-4 text-center shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]'
            : 'bg-white dark:bg-slate-800 rounded-xl p-4 border border-gray-100 dark:border-slate-700 text-center'
          }>
            <div className={isNeoBrutalism
              ? 'w-10 h-10 bg-[#facc15] border-2 border-black rounded-[5px] flex items-center justify-center mx-auto mb-2 text-lg'
              : 'w-10 h-10 bg-gray-50 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-2'
            }>
              📅
            </div>
            <p className={themeClass('text-xs text-black/60 dark:text-slate-400 mb-1 font-bold uppercase', 'text-xs text-gray-500 dark:text-slate-400 mb-1')}>취소 기한</p>
            <p className={themeClass('font-black text-black dark:text-slate-100 text-sm truncate', 'font-semibold text-gray-800 dark:text-slate-200 text-sm truncate')}>
              {/* 공식 예약 페이지의 '취소기간'. 0이면 공식 페이지도 날짜를 비워 두고, '이용기간시작일' 기준은 이용하는 날과 무관하다 */}
              {court.REVSTDDAYNM === '이용일' && Number(court.REVSTDDAY) > 0 ? `이용 ${court.REVSTDDAY}일 전까지` : '예약처 확인'}
            </p>
          </div>
        </div>

        {enrichment && (
          <div className={`mb-3 overflow-hidden ${isNeoBrutalism ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]' : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700'}`}>
            <div className="p-5 border-b border-gray-100 dark:border-slate-700">
              <h2 className={`font-bold ${themeClass('text-black dark:text-slate-100 uppercase', 'text-gray-900 dark:text-slate-100')} flex items-center gap-2`}>
                <span className={`inline-flex items-center justify-center w-5 h-5 text-sm ${themeClass('', 'text-green-700 dark:text-green-400')}`}>🏟️</span>
                코트 시설 정보
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-gray-100 dark:bg-slate-700">
              {enrichment.courtCount > 0 && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">🎾</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>코트</p>
                  <p className={themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')}>{enrichment.courtCount}면</p>
                </div>
              )}
              {enrichment.surfaceDisplay && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">🏗️</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>바닥재</p>
                  <p className={themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')}>{enrichment.surfaceDisplay}</p>
                </div>
              )}
              {enrichment.area > 0 && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">📐</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>코트 면적</p>
                  <p className={themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')}>{enrichment.area.toLocaleString()}㎡</p>
                </div>
              )}
              {enrichment.builtYear && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">🏛️</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>준공</p>
                  <p className={themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')}>
                    {enrichment.builtYear}년 ({getKSTComponents().year - enrichment.builtYear}년차)
                  </p>
                </div>
              )}
              {enrichment.lighting && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">💡</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>{enrichment.lighting.count > 0 ? '조명탑' : '조명'}</p>
                  <p className={themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')}>
                    {/* count 0 = 조명은 있으나 기수 미공개 (감사 2026-09-29: 다락원·관악구민·안양천 하드) */}
                    {enrichment.lighting.count > 0 ? `${enrichment.lighting.count}기` : '야간조명 있음'}{enrichment.lighting.lux ? ` (${enrichment.lighting.lux}lux)` : ''}
                  </p>
                </div>
              )}
              {enrichment.manager && (
                <div className={`flex flex-col items-center justify-center p-4 ${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                  <span className="text-lg mb-1">🏢</span>
                  <p className={themeClass('text-xs text-black/60 dark:text-slate-400 font-bold', 'text-xs text-gray-500 dark:text-slate-400')}>관리</p>
                  <p className={`${themeClass('font-black text-black dark:text-slate-100 text-sm', 'font-semibold text-gray-800 dark:text-slate-200 text-sm')} text-center break-keep`}>
                    {enrichment.manager}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {weatherGrid && (
          <div className="mb-6">
            <WeatherInfoCard
              nx={weatherGrid.nx}
              ny={weatherGrid.ny}
              isOutdoor={isOutdoorCourt(court)}
              isNeoBrutalism={isNeoBrutalism}
              district={court.AREANM}
              courtLat={courtCoords?.lat}
              courtLng={courtCoords?.lng}
            />
          </div>
        )}

        {courtCoords && (
          <div className="mb-6">
            <CongestionBadge
              lat={courtCoords.lat}
              lng={courtCoords.lng}
              isNeoBrutalism={isNeoBrutalism}
              variant="full"
            />
          </div>
        )}

        {(court.RCPTBGNDT || court.RCPTENDDT) && (
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950/40 dark:to-emerald-950/40 rounded-2xl p-5 mb-6 border border-green-100 dark:border-green-900">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center">
                <svg className="w-4 h-4 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="font-bold text-green-800 dark:text-green-300">접수 기간</h3>
            </div>
            <p className="text-green-700 dark:text-green-300 font-medium">
              {formatDate(court.RCPTBGNDT)}{receptionClock(court.SVCID, court.RCPTBGNDT)} ~ {formatDate(court.RCPTENDDT)}{receptionClock(court.SVCID, court.RCPTENDDT)}
            </p>
          </div>
        )}

        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 overflow-hidden mb-6">
          <div className="p-5 border-b border-gray-100 dark:border-slate-700">
            <h2 className="font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
              <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              시설 정보
            </h2>
          </div>
          <div className="divide-y divide-gray-50 dark:divide-slate-700">
            {court.PLACENM && (
              <div className="flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors">
                <span className="text-gray-500 dark:text-slate-400 text-sm">위치</span>
                {courtCoords ? (
                  <button
                    type="button"
                    onClick={scrollToMap}
                    className="text-green-700 dark:text-green-400 font-medium text-sm hover:underline cursor-pointer flex items-center gap-1"
                  >
                    {court.PLACENM}
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </button>
                ) : (
                  <span className="text-gray-900 dark:text-slate-100 font-medium text-sm">{court.PLACENM}</span>
                )}
              </div>
            )}
            {court.TELNO && (
              <div className="flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors">
                <span className="text-gray-500 dark:text-slate-400 text-sm">연락처</span>
                <span className="text-sm text-right">
                  {renderPhoneLinks(court.TELNO)}
                </span>
              </div>
            )}
            {(court.SVCOPNBGNDT || court.SVCOPNENDDT) && (
              <div className="flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors">
                <span className="text-gray-500 dark:text-slate-400 text-sm">서비스 기간</span>
                <span className="text-gray-900 dark:text-slate-100 font-medium text-sm">
                  {formatDate(court.SVCOPNBGNDT)} ~ {formatDate(court.SVCOPNENDDT)}
                </span>
              </div>
            )}
          </div>
        </div>

        {courtCoords && (
          <div ref={mapRef} className={`mb-6 overflow-hidden ${isNeoBrutalism ? '' : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700'}`}>
            {!isNeoBrutalism && (
              <div className="p-5 border-b border-gray-100 dark:border-slate-700">
                <h2 className="font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
                  <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  위치
                </h2>
              </div>
            )}
            <div className={isNeoBrutalism ? '' : 'p-5'}>
              <CourtDetailMap
                lat={courtCoords.lat}
                lng={courtCoords.lng}
                placeName={court.PLACENM}
                mapPOIName={enrichment?.mapPOIName}
              />
            </div>
          </div>
        )}

        {courtCoords && (
          <ParkingSection
            lat={courtCoords.lat}
            lng={courtCoords.lng}
            isNeoBrutalism={isNeoBrutalism}
          />
        )}

        {court.DTLCONT && <DetailContent content={court.DTLCONT} />}

        {AD_SLOTS.COURT_DETAIL_MIDDLE && (
          <div className="mb-6">
            <AdBanner adSlot={AD_SLOTS.COURT_DETAIL_MIDDLE} adFormat="auto" className="min-h-[250px]" />
          </div>
        )}

        <div className="mb-6">
          <ReviewSection
            courtId={court.SVCID}
            courtName={court.SVCNM}
            district={court.AREANM}
            placeName={court.PLACENM}
          />
        </div>

        <SimilarCourts
          district={court.AREANM}
          courts={similarCourts}
          isNeoBrutalism={isNeoBrutalism}
        />

        <div className="flex gap-3">
          <Link
            href={`/${districtSlug}`}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-400 hover:border-green-500 hover:text-green-700 transition-colors font-medium"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
            목록보기
          </Link>
          <Link
            href="/"
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-400 hover:border-green-500 hover:text-green-700 transition-colors font-medium"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
            홈으로
          </Link>
        </div>

        <div className="mt-4">
          <Link
            href={`/records/new?courtName=${encodeURIComponent(court.SVCNM)}&district=${encodeURIComponent(court.AREANM)}&placeName=${encodeURIComponent(court.PLACENM || '')}`}
            className={themeClass(
              "w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-black bg-[#88aaee] text-black font-bold shadow-[4px_4px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[3px_3px_0px_0px_#000] transition-all",
              "w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 font-medium hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
            )}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            이 코트에서 게임 기록하기
          </Link>
        </div>

        {AD_SLOTS.COURT_DETAIL_BOTTOM && (
          <div className="mt-6">
            <AdBanner adSlot={AD_SLOTS.COURT_DETAIL_BOTTOM} adFormat="auto" className="min-h-[250px]" />
          </div>
        )}
      </div>

      {court.SVCURL && canReserve && (
        <div className="fixed bottom-0 left-0 right-0 z-50 p-4 bg-white/80 dark:bg-slate-900/80 backdrop-blur-lg border-t border-gray-100 dark:border-slate-800 sm:hidden">
          <a
            href={court.SVCURL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleReservationClick}
            className={`w-full flex items-center justify-center gap-2 py-4 rounded-xl text-white font-bold shadow-lg ${isExternal ? 'bg-blue-600' : 'bg-green-700'}`}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isExternal ? 'M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-1.5-7.5H21m0 0v4.5m0-4.5L10.5 13.5' : 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z'} />
            </svg>
            {isExternal ? '외부 사이트에서 예약' : '지금 예약하기'}
          </a>
        </div>
      )}
    </div>
  );
}
