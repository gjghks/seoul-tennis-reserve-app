'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useThemeClass } from '@/lib/cn';
import dynamic from 'next/dynamic';
import { retryImport } from '@/lib/utils/retryImport';

const FeedbackModal = dynamic(
  () => retryImport(() => import('@/components/feedback/FeedbackModal')),
  { ssr: false }
);

const CORE_FEATURES = [
  { emoji: '🏠', title: '홈', desc: '자치구별 테니스장 목록, 인기 랭킹, 즐겨찾기 현황, 날씨·미세먼지를 한 화면에서' },
  { emoji: '📅', title: '오늘 예약', desc: '오늘 바로 예약할 수 있는 테니스장만 모아 빠르게 탐색' },
  { emoji: '📊', title: '구별 비교', desc: '자치구별 시설 수·예약 가능·경쟁률을 한눈에 비교' },
  { emoji: '📈', title: '추이', desc: '접수 현황이 요일별·날짜별로 달라지는 모습 확인' },
  { emoji: '🗓️', title: '캘린더', desc: '날짜별 예약 현황을 캘린더에서 직관적으로 확인' },
  { emoji: '🎾', title: '경기 기록', desc: '나의 테니스 경기를 기록하고 통계로 실력 변화를 추적' },
  { emoji: '🤝', title: '매칭', desc: '같이 테니스 칠 파트너를 직접 모집하거나 참여' },
  { emoji: '🏆', title: '래더', desc: 'ELO 랭킹 시스템으로 실력을 증명하고 순위를 올리기' },
  { emoji: '🔄', title: '양도 마켓', desc: '코트 예약을 양도하거나 원하는 시간대의 코트를 구하기' },
  { emoji: '🏅', title: '대진표', desc: '동호회 토너먼트 대진 추첨, 점수 입력, 공유 링크' },
] as const;

const COURT_DETAIL_FEATURES = [
  { title: '예약 상태', desc: '접수중·마감 등 예약 상태를 확인하고 바로 예약 페이지로 이동' },
  { title: '이용 후기 & 별점', desc: '실제 이용자들의 리뷰와 사진으로 코트 선택에 참고' },
  { title: '실시간 날씨', desc: '코트 위치 기반 기온·강수 정보 제공, 실외 코트는 우천 주의 안내' },
  { title: '실시간 미세먼지', desc: '자치구별 대기질(PM2.5·PM10) 등급 및 수치, 나쁨 시 실내 코트 안내' },
  { title: '비슷한 테니스장 추천', desc: '같은 장소·인근 지역의 대안 코트를 자동 추천' },
  { title: '전화번호 바로 연결', desc: '시설 연락처를 탭 한 번으로 전화 연결' },
  { title: '길찾기', desc: 'T맵·네이버 지도·카카오맵으로 테니스장까지 길찾기' },
] as const;

const CONVENIENCE_FEATURES = [
  { title: '즐겨찾기', desc: '자주 이용하는 테니스장을 저장하고 홈에서 바로 확인' },
  { title: '푸시 알림', desc: '코트 상세 화면에서 알림을 켠 코트의 예약이 시작되면 푸시로 안내' },
  { title: '자치구 가이드', desc: '지역별 테니스장 특징·접근성·주차 등 상세 가이드' },
  { title: '인기 랭킹 TOP 5', desc: '평점·즐겨찾기·경쟁률을 종합한 인기 테니스장 랭킹' },
  { title: '앱 설치 (PWA)', desc: '홈 화면에 추가하여 앱처럼 사용' },
  { title: '테니스장 검색', desc: '이름이나 장소로 원하는 테니스장을 빠르게 검색' },
  { title: '카카오 공유', desc: '코트 정보를 카카오톡으로 간편하게 공유' },
  { title: '테마 전환', desc: '미니멀·네오브루탈리즘 두 가지 디자인 테마 지원' },
  { title: '경기 통계', desc: '승률, 상대별 전적, 월별 활동, 자주 간 코트 등 자동 분석' },
  { title: '유저 프로필', desc: '닉네임·아바타·NTRP 레이팅으로 나만의 테니스 프로필 구성' },
  { title: '벚꽃 시즌 테마', desc: '계절 테마로 벚꽃 배너와 오버레이를 즐겨보세요' },
] as const;

export default function AboutPage() {
  const themeClass = useThemeClass();
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);

  return (
    <div className="container py-8 scrollbar-hide">
      <div className={`max-w-3xl mx-auto ${themeClass('bg-white dark:bg-slate-900 border-[3px] border-black dark:border-[#f1f3f8] rounded-[10px] shadow-[6px_6px_0px_0px_#000] dark:shadow-[6px_6px_0px_0px_#f1f3f8] p-8', 'bg-white dark:bg-slate-900 rounded-xl shadow-lg p-8')}`}>
        <h1 className={`text-2xl font-bold mb-6 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
          서울 테니스 소개
        </h1>

        <div className={`space-y-8 ${themeClass('text-black/80 dark:text-slate-300', 'text-gray-600 dark:text-slate-400')}`}>
          {/* 서울 테니스란? */}
          <section>
            <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              서울 테니스란?
            </h2>
            <p className="leading-relaxed">
              서울 테니스는 서울시 25개 자치구의 공공 테니스장 예약 현황을 모아 보여주는 서비스입니다.
              서울시 공공서비스예약 시스템, 기상청, 서울시 대기질 데이터를 기반으로, 예약 가능한 테니스장을 한눈에 확인하고
              바로 예약할 수 있습니다.
            </p>
          </section>

          {/* 핵심 기능 */}
          <section>
            <h2 className={`text-lg font-bold mb-4 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              핵심 기능
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CORE_FEATURES.map((feature) => (
                <div
                  key={feature.title}
                  className={`p-4 ${themeClass(
                    'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[6px] shadow-[2px_2px_0px_0px_#000] dark:shadow-[2px_2px_0px_0px_#f1f3f8]',
                    'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg'
                  )}`}
                >
                  <div className={`text-base font-bold mb-1 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
                    <span className="mr-1.5">{feature.emoji}</span>{feature.title}
                  </div>
                  <p className="text-sm leading-relaxed">{feature.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 코트 상세 정보 */}
          <section>
            <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              코트 상세 정보
            </h2>
            <ul className="space-y-2.5">
              {COURT_DETAIL_FEATURES.map((feature) => (
                <li key={feature.title} className="flex items-start gap-2">
                  <span className="text-green-700 dark:text-green-400 font-bold shrink-0">✓</span>
                  <span><strong>{feature.title}</strong> — {feature.desc}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 편의 기능 */}
          <section>
            <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              편의 기능
            </h2>
            <ul className="space-y-2.5">
              {CONVENIENCE_FEATURES.map((feature) => (
                <li key={feature.title} className="flex items-start gap-2">
                  <span className="text-green-700 dark:text-green-400 font-bold shrink-0">✓</span>
                  <span><strong>{feature.title}</strong> — {feature.desc}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 데이터 출처 */}
          <section>
            <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              데이터 출처
            </h2>
            <p className="leading-relaxed mb-3">
              본 서비스는 다음 공공데이터를 활용하여 제작되었습니다.
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li>서울 열린데이터 광장 — 공공서비스예약 API (data.seoul.go.kr)</li>
              <li>서울 열린데이터 광장 — 자치구별 실시간 대기환경 API (대기질·미세먼지)</li>
              <li>기상청 단기예보 API — 실시간 기온·강수 정보</li>
            </ul>
          </section>

          {/* 만든 이유 */}
          <section>
            <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              만든 이유
            </h2>
            <p className="leading-relaxed">
              서울시에는 많은 공공 테니스장이 있지만, 예약 정보가 여러 곳에 흩어져 있어
              원하는 시간에 예약 가능한 코트를 찾기가 어려웠습니다.
              서울 테니스는 이러한 불편함을 해소하고, 누구나 쉽게 테니스장을 예약할 수 있도록
              만들어졌습니다.
            </p>
          </section>

           {/* 이용 안내 */}
           <section>
             <h2 className={`text-lg font-bold mb-3 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
               이용 안내
             </h2>
             <ul className="list-disc list-inside space-y-1">
               <li>본 서비스는 무료로 제공됩니다.</li>
               <li>실제 예약은 서울시 공공서비스예약 시스템에서 진행됩니다.</li>
               <li>접수 시작과 마감은 정해진 시각에 맞춰 표시하지만, 남은 자리는 하루 두 번 바뀌는 서울시 자료를 따르므로 실제와 다를 수 있습니다.</li>
               <li>카카오 또는 구글 계정으로 로그인하면 즐겨찾기·후기 기능을 이용할 수 있습니다.</li>
                <li>로그인하면 경기 기록 및 통계 기능을 이용할 수 있습니다.</li>
                <li>매칭·래더·양도·대진표 등 커뮤니티 기능은 프로필 설정 후 이용할 수 있습니다.</li>
             </ul>
           </section>

          {/* 의견을 들려주세요 */}
          <section className={`p-5 rounded-lg ${themeClass('bg-yellow-100 dark:bg-yellow-950/40 border-2 border-black dark:border-[#f1f3f8]', 'bg-gray-50 dark:bg-slate-900')}`}>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              의견을 들려주세요
            </h2>
            <p className="mb-4">
              서비스 개선 아이디어, 버그 제보, 궁금한 점 등 어떤 의견이든 환영합니다.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setIsFeedbackOpen(true)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${themeClass(
                  'bg-black text-white border-2 border-black dark:border-[#f1f3f8] hover:bg-gray-800 font-bold',
                  'bg-green-600 text-white hover:bg-green-700'
                )}`}
              >
                💬 의견 보내기
              </button>
              <Link
                href="/contact"
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${themeClass(
                  'bg-white dark:bg-slate-800 text-black dark:text-slate-100 border-2 border-black dark:border-[#f1f3f8] hover:bg-gray-100 dark:hover:bg-slate-700 font-bold',
                  'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700'
                )}`}
              >
                📧 이메일 문의
              </Link>
            </div>
          </section>
        </div>
      </div>
      <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />
    </div>
  );
}
