'use client';

import Link from 'next/link';
import { useThemeClass } from '@/lib/cn';

/** 이전 방침 보관용. 당시 공개한 문구 그대로 두고 고치지 않는다. */
export default function PrivacyArchive20261001() {
  const themeClass = useThemeClass();

  return (
    <div className="container py-8 scrollbar-hide">
      <div className={`max-w-3xl mx-auto ${themeClass('bg-white dark:bg-slate-900 border-[3px] border-black dark:border-[#f1f3f8] rounded-[10px] shadow-[6px_6px_0px_0px_#000] dark:shadow-[6px_6px_0px_0px_#f1f3f8] p-8', 'bg-white dark:bg-slate-900 rounded-xl shadow-lg p-8')}`}>
        <h1 className={`text-2xl font-bold mb-6 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
          개인정보처리방침
        </h1>
        <p role="note" className="mb-6 p-3 border-2 border-current rounded text-sm font-bold">
          2026년 10월 1일부터 12월 29일까지 적용된 이전 방침입니다.{' '}
          <Link href="/privacy" className="underline">현재 방침 보기</Link>
        </p>

        <div className={`space-y-6 ${themeClass('text-black/80 dark:text-slate-300', 'text-gray-600 dark:text-slate-400')}`}>
          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              1. 개인정보의 처리 목적
            </h2>
            <p>
              서울 테니스(이하 &quot;서비스&quot;)는 다음의 목적을 위하여 개인정보를 처리합니다.
              처리하고 있는 개인정보는 다음의 목적 이외의 용도로는 이용되지 않으며,
              이용 목적이 변경되는 경우에는 별도의 동의를 받는 등 필요한 조치를 이행할 예정입니다.
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>소셜 로그인을 통한 회원 가입 및 관리</li>
              <li>즐겨찾기, 이용 후기 등 개인화 기능 제공</li>
              <li>경기 기록 관리 및 통계 분석</li>
              <li>테니스 프로필 관리</li>
              <li>매칭·래더·양도·대진표 등 커뮤니티 기능 제공</li>
              <li>서비스 이용 통계 분석 및 서비스 개선</li>
            </ul>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              2. 수집하는 개인정보 항목
            </h2>
            <p className="mb-2">서비스는 소셜 로그인(OAuth) 방식을 통해 최소한의 정보만 수집합니다.</p>
            <ul className="list-disc list-inside space-y-1">
              <li><strong>카카오 로그인</strong>: 이메일 주소, 닉네임, 프로필 이미지</li>
              <li><strong>구글 로그인</strong>: 이메일 주소, 이름, 프로필 이미지</li>
              <li><strong>자동 수집 항목</strong>: 서비스 이용 기록, 접속 로그, 쿠키, 기기 정보(Google Analytics를 통해 수집)</li>
            </ul>
            <p className="mt-2 text-sm">
              ※ 서비스는 비밀번호를 직접 수집하지 않으며, 소셜 로그인 제공자(카카오, 구글)의 인증 시스템을 사용합니다.
            </p>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              3. 개인정보의 처리 및 보유 기간
            </h2>
            <p>
              서비스는 법령에 따른 개인정보 보유·이용기간 또는 정보주체로부터 개인정보를 수집 시에
              동의 받은 개인정보 보유·이용기간 내에서 개인정보를 처리·보유합니다.
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>회원 정보: 회원 탈퇴 시까지</li>
              <li>이용 후기 및 즐겨찾기 데이터: 회원 탈퇴 시까지</li>
              <li>경기 기록 및 테니스 프로필 데이터: 회원 탈퇴 시까지</li>
              <li>매칭 게시글, 래더 프로필, 양도 목록, 대진표 데이터: 회원 탈퇴 시까지</li>
              <li>경기 기록 이미지 및 리뷰 이미지: 회원 탈퇴, 게시물 삭제 또는 게시물에서 이미지를 삭제·교체할 때 즉시 삭제 (즉시 삭제에 실패해 남은 이미지와 게시물에 등록되지 않은 업로드 이미지는 1일 1회 실행되는 정기 정리 작업에서 업로드 24시간 경과 후 순차 삭제)</li>
              <li>서비스 이용 기록: 3년</li>
              <li>익명 피드백 데이터: 서비스 개선 목적으로 보관 (개인 식별 정보 미포함)</li>
            </ul>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              4. 개인정보의 제3자 제공 및 위탁
            </h2>
            <p className="mb-2">
              서비스는 원칙적으로 이용자의 개인정보를 제3자에게 제공하지 않습니다.
              다만, 서비스 운영을 위해 다음과 같이 개인정보 처리를 위탁하고 있습니다.
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li><strong>Supabase</strong>: 회원 인증 및 데이터 저장 (후기, 즐겨찾기, 경기 기록, 테니스 프로필, 유저 프로필, 매칭 게시글, 래더 프로필, 양도 목록, 대진표, 리뷰 이미지, 경기 기록 이미지)</li>
              <li><strong>Google Analytics</strong>: 서비스 이용 통계 분석</li>
              <li><strong>Google AdSense</strong>: 광고 제공 (쿠키 기반)</li>
              <li><strong>Vercel</strong>: 웹 서비스 호스팅</li>
              <li><strong>서울 열린데이터 광장</strong>: 공공서비스예약 현황 및 자치구별 실시간 대기환경(미세먼지) 정보 제공 (개인정보 미포함)</li>
              <li><strong>기상청</strong>: 단기예보 API를 통한 실시간 날씨 정보 제공 (개인정보 미포함)</li>
              <li><strong>에어코리아</strong>: 전국 대기오염 정보 API를 통한 대기질 정보 제공 (개인정보 미포함)</li>
            </ul>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              5. 정보주체의 권리·의무 및 행사방법
            </h2>
            <p>정보주체는 서비스에 대해 언제든지 다음 각 호의 개인정보 보호 관련 권리를 행사할 수 있습니다.</p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>개인정보 열람 요구</li>
              <li>오류 등이 있을 경우 정정 요구</li>
              <li>삭제 요구</li>
              <li>처리정지 요구</li>
            </ul>
            <p className="mt-2">
              권리 행사는 이메일(gjghks84@gmail.com)을 통해 가능하며, 서비스는 지체 없이 조치하겠습니다.
            </p>
            <p className="mt-2">
              <strong>회원 탈퇴(삭제 요구)</strong>는 마이페이지 &gt; 회원 탈퇴에서 직접 할 수 있으며, 이메일(gjghks84@gmail.com)로도 요청할 수 있습니다.
              탈퇴 즉시 회원 정보, 테니스 프로필·래더 기록, 경기 기록, 후기, 즐겨찾기, 알림 설정, 이용자가 작성한 매칭 게시글·양도 목록·대진표와
              첨부 이미지가 지체 없이 파기되며, 복구할 수 없습니다. 다른 회원이 만든 대진표에 주최자가 입력한 참가자 이름은 대회 기록 보존을 위해
              남을 수 있으나 계정과의 연결은 해제되며, 다른 회원이 자신의 경기 기록에 직접 입력한 상대 이름 등은 해당 회원의 데이터로 남습니다.
              계정과 연결되지 않은 익명 피드백은 파기 대상에서 제외됩니다. 시스템 백업 데이터와 인증 기록에 남은 사본은 보관 주기가 지나면 자동으로 파기됩니다.
              카카오·구글 등 소셜 로그인 제공자와의 연결(앱 권한)은 각 제공자의 계정 설정에서 별도로 해제할 수 있습니다.
            </p>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              6. 개인정보의 안전성 확보조치
            </h2>
            <p>서비스는 개인정보의 안전성 확보를 위해 다음과 같은 조치를 취하고 있습니다.</p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>개인정보의 암호화 (Supabase 기반 데이터 암호화 전송 및 저장)</li>
              <li>소셜 로그인 OAuth 2.0 프로토콜 사용 (비밀번호 미저장)</li>
              <li>HTTPS를 통한 통신 구간 암호화</li>
              <li>Row Level Security(RLS)를 통한 데이터 접근 제어</li>
            </ul>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              7. 쿠키 및 자동 수집 장치의 사용
            </h2>
            <p className="mb-2">
              서비스는 이용자의 편의와 서비스 개선을 위해 쿠키 및 유사 기술을 사용합니다.
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li><strong>인증 쿠키</strong>: 로그인 상태 유지를 위한 세션 쿠키</li>
              <li><strong>테마 설정</strong>: 선택한 디자인 테마 기억 (로컬 스토리지)</li>
              <li><strong>Google Analytics 쿠키</strong>: 방문 통계 분석 (익명화 처리)</li>
              <li><strong>Google AdSense 쿠키</strong>: 맞춤 광고 제공</li>
            </ul>
            <p className="mt-2 text-sm">
              ※ 브라우저 설정에서 쿠키를 거부할 수 있으나, 일부 서비스 기능이 제한될 수 있습니다.
            </p>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              8. 개인정보 보호책임자
            </h2>
            <p>
              서비스는 개인정보 처리에 관한 업무를 총괄해서 책임지고, 개인정보 처리와 관련한
              정보주체의 불만처리 및 피해구제 등을 위하여 아래와 같이 개인정보 보호책임자를 지정하고 있습니다.
            </p>
            <p className="mt-2">
              문의: <a href="mailto:gjghks84@gmail.com" className={`font-medium hover:underline ${themeClass('text-black dark:text-slate-100', 'text-green-700')}`}>gjghks84@gmail.com</a>
            </p>
          </section>

          <section>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              9. 개인정보처리방침의 변경
            </h2>
            <p>
              이 개인정보처리방침은 2026년 10월 1일부터 적용됩니다.
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
              <li>2026년 10월 1일: 마이페이지 회원 탈퇴 기능 및 탈퇴 시 파기 범위 안내 추가, 게시물 삭제·이미지 교체 시 첨부 이미지 파기 시점 명시</li>
              <li>이전 개인정보처리방침: 2025년 2월 14일 ~ 2026년 9월 30일 적용</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
