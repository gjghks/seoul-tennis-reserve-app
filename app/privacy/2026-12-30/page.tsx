'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useThemeClass } from '@/lib/cn';

const EMAIL = 'gjghks84@gmail.com';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const themeClass = useThemeClass();
  return (
    <section>
      <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
        {title}
      </h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Items({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc pl-5 space-y-1">
      {items.map((item, index) => <li key={index}>{item}</li>)}
    </ul>
  );
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="underline break-all">{children}</a>;
}

/** 이전 방침 보관용. 당시 공개한 문구 그대로 두고 고치지 않는다. */
export default function PrivacyArchive20261230() {
  const themeClass = useThemeClass();

  return (
    <div className="container py-8 scrollbar-hide">
      <div className={`max-w-3xl mx-auto ${themeClass('bg-white dark:bg-slate-900 border-[3px] border-black dark:border-[#f1f3f8] rounded-[10px] shadow-[6px_6px_0px_0px_#000] dark:shadow-[6px_6px_0px_0px_#f1f3f8] p-8', 'bg-white dark:bg-slate-900 rounded-xl shadow-lg p-8')}`}>
        <h1 className={`text-2xl font-bold mb-6 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
          개인정보처리방침
        </h1>
        <p role="note" className="mb-6 p-3 border-2 border-current rounded text-sm font-bold">
          2026년 12월 30일부터 12월 31일까지 적용된 이전 방침입니다.{' '}
          <Link href="/privacy" className="underline">현재 방침 보기</Link>
        </p>

        <div className={`space-y-8 ${themeClass('text-black/80 dark:text-slate-300', 'text-gray-600 dark:text-slate-400')}`}>
          <p>
            서울 테니스(이하 &quot;서비스&quot;)는 「개인정보 보호법」 제30조에 따라 이용자의 개인정보를 어떻게 처리하는지 알리기 위해
            이 방침을 공개합니다.
          </p>

          <Section title="1. 개인정보의 처리 목적">
            <Items items={[
              '소셜 로그인을 통한 회원 가입과 계정 관리',
              '프로필, 즐겨찾기, 후기, 경기 기록과 통계 제공',
              '매칭, 래더, 양도, 대진표 기능 제공과 이용자 간 연락',
              '코트 예약 가능 알림과 매칭·양도 신청 알림 발송(알림을 켠 경우)',
              '과도한 요청 차단, 오류 확인, 장애에 대비한 데이터 백업',
              '이용 통계 분석과 광고 게재',
            ]} />
          </Section>

          <Section title="2. 처리하는 개인정보 항목">
            <p>
              아래 정보는 회원 가입과 이용자가 선택한 기능을 제공하기 위해 처리합니다(「개인정보 보호법」 제15조제1항제4호).
              &quot;선택&quot; 항목은 입력하지 않아도 됩니다. 비밀번호는 수집하지 않습니다.
            </p>
            <Items items={[
              <><strong>카카오·구글 로그인</strong>: 이메일 주소, 이름 또는 닉네임, 프로필 이미지</>,
              <><strong>로그인 기록</strong>: 로그인 시각, IP 주소, 브라우저·기기 정보</>,
              <><strong>프로필</strong>: 닉네임, NTRP / 선택: 성별, 한줄 소개, 구력, 실력, 주로 쓰는 손, 연령대</>,
              <><strong>래더</strong>(참여한 경우): 참여 여부, 점수, 경기 수, 점수 변동 이력</>,
              <><strong>매칭 글</strong>: 경기 일시와 장소, 경기 방식, 제목, 연락처(전화번호 또는 카카오톡 ID) / 선택: 희망 실력, 비용, 설명</>,
              <><strong>양도 글</strong>: 코트, 일시, 가격, 제목 / 선택: 연락처(전화번호 또는 카카오톡 ID), 설명</>,
              <><strong>매칭 신청·양도 관심 표시</strong>: 표시 이름 / 선택: 메시지</>,
              <><strong>경기 기록</strong>: 일시, 장소, 경기 방식, 점수, 결과 / 선택: 상대 이름과 실력, 비용, 메모, 사진</>,
              <><strong>후기</strong>: 코트, 평점, 내용 / 선택: 사진</>,
              <><strong>대진표</strong>: 대회 정보, 경기 결과, 주최자가 입력한 참가자 이름</>,
              <><strong>즐겨찾기와 알림</strong>: 즐겨찾는 코트, 알림 설정, 푸시 구독 주소와 암호화 키(알림을 켠 경우)</>,
              <><strong>의견 보내기</strong>: 의견 종류와 내용(계정과 연결하지 않음)</>,
              <><strong>자동으로 처리되는 정보</strong>: IP 주소, 쿠키, 방문·이용 기록, 브라우저·기기 정보, 서버 오류 기록</>,
            ]} />
            <p>
              <strong>위치 정보</strong>는 지도에서 내 위치 찾기나 길찾기를 누르고 브라우저의 위치 권한을 허용한 경우에만 사용하며,
              서비스의 서버로 보내거나 저장하지 않습니다. 다만 내 위치 찾기에서는 주변 지도를 불러오는 요청이 카카오로 전송되고,
              길찾기에서는 현재 위치가 이용자가 고른 지도 앱(티맵, 네이버 지도, 카카오맵)으로 전달됩니다.
            </p>
            <p>
              경기 기록의 상대 이름이나 의견 보내기 내용처럼 직접 입력하는 칸에는 다른 사람의 연락처 등 불필요한 개인정보를 적지 말아 주세요.
            </p>
          </Section>

          <Section title="3. 다른 이용자에게 공개되는 정보">
            <Items items={[
              <><strong>누구나 볼 수 있음</strong>: 매칭·양도 글의 내용과 작성자 표시 이름, 후기 내용과 사진</>,
              <><strong>공유 링크를 가진 사람은 로그인 없이 볼 수 있음</strong>: 대회 정보와 참가자 이름, 경기 결과. 주최자가 링크를 바꾸면 이전 링크로는 볼 수 없음</>,
              <><strong>래더에 참여해 5경기 이상 기록하면 누구나 볼 수 있음</strong>: 순위표의 닉네임, 래더 점수와 최고 점수, 경기 수</>,
              <><strong>글 작성자만 볼 수 있음</strong>: 신청자의 표시 이름과 메시지</>,
              <><strong>작성자가 수락한 상대만 볼 수 있음</strong>: 글에 등록한 연락처</>,
              <><strong>본인만 볼 수 있음</strong>: 이메일 주소, 성별, 한줄 소개, 즐겨찾기, 알림 설정, 테니스 프로필, 경기 기록과 래더 점수 변동 이력</>,
            ]} />
            <p>
              표시 이름은 닉네임입니다. 닉네임을 정해야 글을 올리거나 신청할 수 있으며, 소셜 로그인 이름은 다른 이용자에게
              표시하지 않습니다. 공개되는 글과 후기, 래더 순위표, 사진 주소에는 회원을 구분하는 임의의 식별값이 포함됩니다.
              후기와 경기 기록의 사진은 이미지 주소를 아는 사람이라면 로그인하지 않아도 열 수 있습니다.
            </p>
          </Section>

          <Section title="4. 보유 기간">
            <Items items={[
              '회원 정보, 프로필, 래더 정보, 즐겨찾기: 회원 탈퇴 시까지(즐겨찾기는 해제하면 삭제)',
              '로그인 기록(IP 주소, 브라우저·기기 정보): 해당 기기에서 로그아웃하거나 회원 탈퇴할 때까지. 마지막 로그인 시각은 회원 탈퇴 시까지',
              '후기, 경기 기록, 매칭·양도 글과 연락처: 해당 글을 삭제하거나 회원 탈퇴할 때까지',
              '경기일이 지나거나 거래가 끝나도 매칭·양도 글과 연락처는 자동으로 삭제되지 않습니다',
              `대진표와 참가자 이름: 주최자가 대회를 삭제하거나 회원 탈퇴할 때까지. 주최자가 아닌 참가자는 주최자나 이메일(${EMAIL})로 삭제를 요청할 수 있습니다`,
              '매칭 신청·양도 관심 표시와 메시지: 신청 취소나 철회, 해당 글 삭제 또는 회원 탈퇴 시까지',
              '알림 설정: 마이페이지에서 삭제하거나 회원 탈퇴할 때까지. 코트 화면에서 끄기만 하면 꺼진 상태로 남습니다',
              '푸시 구독 정보: 푸시 알림을 해제하거나 로그아웃할 때, 구독 만료가 확인될 때 또는 회원 탈퇴 시까지',
              '서버 오류 기록: 정해진 용량을 넘으면 오래된 것부터 삭제. 배포에 실패했을 때 원인을 확인하려고 따로 남긴 기록은 자동으로 삭제되지 않음',
              '요청 횟수 제한에 쓰는 IP 주소: 서버 메모리에서만 잠시 사용하고 저장하지 않음',
              'Google Analytics의 이용자별 이용 기록: 최대 14개월',
              '암호화된 데이터베이스 백업: 약 1개월',
              '의견 보내기 내용: 서비스 개선에 필요한 동안 보관하며 계정과 연결하지 않음. 내용에 적힌 개인정보는 요청하면 삭제',
            ]} />
          </Section>

          <Section title="5. 파기 절차와 방법">
            <p>
              보유 기간이 끝나거나 이용자가 삭제하면 해당 정보를 데이터베이스와 저장소에서 지체 없이 삭제합니다.
            </p>
            <Items items={[
              '사진: 회원 탈퇴, 게시물 삭제, 사진 삭제·교체 시 바로 삭제합니다. 삭제에 실패한 사진과 게시물에 등록되지 않은 사진은 올린 지 24시간이 지난 뒤 하루 한 번 실행하는 정리 작업에서 차례로 삭제합니다. 화면 표시용으로 만든 축소본은 서버를 새로 배포하거나 저장 공간을 정리할 때까지 서버에 남을 수 있습니다.',
              '백업: 새 백업이 만들어질 때 약 1개월이 지난 파일을 자동으로 삭제합니다. 그 전까지는 이미 삭제한 정보가 암호화된 백업에 남아 있을 수 있습니다. 사진 파일은 백업하지 않습니다.',
            ]} />
          </Section>

          <Section title="6. 처리 위탁">
            <p>
              서비스는 개인정보를 판매하지 않으며, 운영에 필요한 다음 업무를 위탁합니다.
            </p>
            <Items items={[
              <><strong>Supabase</strong>: 회원 인증, 데이터베이스와 사진 저장(저장 위치: 대한민국 서울)</>,
              <><strong>Oracle</strong>(Oracle Cloud): 웹 서버 운영, 암호화된 데이터베이스 백업 보관(일본 오사카)</>,
              <><strong>Cloudflare, Inc.</strong>: 접속 중계, 콘텐츠 전송, 보안</>,
              <><strong>Google LLC</strong>(Google Analytics): 이용 통계 분석</>,
            ]} />
          </Section>

          <Section title="7. 개인정보의 국외 이전">
            <p>
              서비스 제공에 필요한 처리 위탁과 보관을 위해 「개인정보 보호법」 제28조의8제1항제3호에 따라 다음과 같이 국외로 이전합니다.
            </p>
            <Items items={[
              <>
                <strong>Oracle</strong> (일본 오사카)
                <br />항목: 서비스 이용 중 전송되는 정보(IP 주소, 로그인 정보, 조회·입력한 내용), 데이터베이스 전체의 암호화된 백업
                <br />시기와 방법: 서비스를 이용할 때와 하루 한 번 백업할 때 암호화된 통신으로 전송
                <br />목적과 기간: 웹 서버 운영(이용하는 동안), 백업(약 1개월)
                <br />연락처: Oracle Corporation, Global Data Protection Officer, 233 South Wacker Drive, 45th Floor, Chicago, IL 60606, U.S.A.
              </>,
              <>
                <strong>Cloudflare, Inc.</strong> (미국과 이용자 가까이에 있는 데이터센터 소재 국가)
                <br />항목: IP 주소, 브라우저·기기 정보, 서비스와 주고받는 내용
                <br />시기와 방법: 서비스에 접속할 때 네트워크로 전송
                <br />목적과 기간: 접속 중계와 보안, Cloudflare의 보관 정책에 따름
                <br />연락처: dpo@cloudflare.com
              </>,
              <>
                <strong>Google LLC</strong> (미국 등 Google 데이터센터 소재 국가)
                <br />항목: 쿠키 식별자, IP 주소, 방문·이용 기록(방문한 페이지 주소, 검색 결과에서 고른 코트 등), 브라우저·기기 정보
                <br />시기와 방법: 서비스에 접속할 때 네트워크로 전송
                <br />목적과 기간: 이용 통계 분석, 최대 14개월
                <br />연락처: googlekrsupport@google.com
              </>,
            ]} />
            <p>
              <strong>거부 방법</strong>: Google Analytics는 아래 9번의 방법으로 거부할 수 있고, 거부해도 서비스를 그대로 이용할 수 있습니다.
              Oracle과 Cloudflare는 서비스 제공에 꼭 필요해 이전을 거부하면 서비스를 이용할 수 없습니다. 원하지 않으면 이용을 중단하고 회원 탈퇴를 해 주세요.
            </p>
          </Section>

          <Section title="8. 외부 사업자가 직접 받는 정보">
            <p>다음 사업자의 기능을 사용할 때는 이용자의 브라우저가 해당 사업자에 직접 연결됩니다.</p>
            <Items items={[
              <><strong>Google AdSense</strong>: 모든 페이지에서 광고 스크립트를 불러옵니다. Google이 쿠키, IP 주소, 브라우저·기기 정보, 방문한 페이지 주소를 수집해 맞춤형 광고에 사용할 수 있습니다. Google을 포함한 제3자 사업자는 쿠키를 사용해 이용자가 이 사이트나 다른 사이트를 방문한 기록을 바탕으로 광고를 게재합니다.</>,
              <><strong>카카오 지도</strong>: 지도 페이지, 자치구 페이지, 코트 상세 페이지에서 지도를 불러올 때 IP 주소, 브라우저 정보, 표시하는 지도 영역이 전송됩니다.</>,
              <><strong>카카오톡 공유</strong>: 공유 버튼을 누를 때 IP 주소, 브라우저 정보와 공유할 페이지의 제목, 설명, 대표 이미지, 주소가 전송됩니다.</>,
              <><strong>브라우저 푸시 서비스</strong>(Google, Apple, Mozilla, Microsoft 중 사용하는 브라우저의 제공사): 알림을 켠 경우 암호화된 알림을 전달합니다. 알림에는 신청한 이용자의 표시 이름이 들어갈 수 있습니다.</>,
              <><strong>카카오·구글 로그인</strong>: 로그인할 때 해당 사업자의 인증 화면을 거치고, 프로필 사진을 표시할 때 사진이 있는 서버에 IP 주소와 브라우저 정보가 전송됩니다.</>,
              <><strong>길찾기</strong>(티맵, 네이버 지도, 카카오맵): 길찾기를 누르면 목적지가, 위치 권한을 허용했다면 현재 위치도 고른 지도 앱으로 전달됩니다.</>,
            ]} />
          </Section>

          <Section title="9. 쿠키와 브라우저 저장소">
            <Items items={[
              <><strong>인증 쿠키</strong>: 로그인 상태 유지. 로그아웃하면 삭제되며, 그 전에는 브라우저를 닫아도 유지됩니다.</>,
              <><strong>Google Analytics 쿠키</strong>: 임의의 식별값으로 방문을 구분해 통계를 냅니다. 서비스가 회원 ID, 이메일, 입력한 검색어를 Google Analytics에 따로 보내지는 않습니다.</>,
              <><strong>Google AdSense 쿠키</strong>: 광고 제공과 맞춤형 광고</>,
              <><strong>브라우저 저장소</strong>: 화면 설정, 최근 본 코트, 최근 검색어, 최근 로그인 방식, 알림 등록 정보(회원 ID 포함), 안내를 닫은 기록, 방문 집계 여부, 로그인 후 돌아갈 페이지</>,
              <><strong>오프라인 캐시</strong>: 빠른 실행과 오프라인 이용을 위해 페이지, 이미지, 코트·날씨 같은 공용 조회 결과를 기기에 보관합니다. 회원별 조회 결과는 보관하지 않습니다. 로그아웃하면 정적 파일을 뺀 나머지를 지웁니다. 로그아웃 후에도 최근 본 코트와 최근 검색어는 남으므로 공용 기기에서는 사용 후 브라우저의 사이트 데이터를 삭제해 주세요.</>,
            ]} />
            <p><strong>거부 방법</strong></p>
            <Items items={[
              '쿠키: 브라우저 설정의 개인정보 보호(쿠키) 메뉴에서 차단하거나 삭제할 수 있습니다. 모든 쿠키를 차단하면 로그인할 수 없습니다.',
              <>Google Analytics: <Out href="https://tools.google.com/dlpage/gaoptout">차단 부가기능</Out> 설치</>,
              <>맞춤형 광고: <Out href="https://adssettings.google.com">Google 광고 설정</Out> 또는 <Out href="https://www.aboutads.info">aboutads.info</Out></>,
            ]} />
          </Section>

          <Section title="10. 이용자의 권리와 행사 방법">
            <p>
              이용자는 언제든지 개인정보의 열람, 정정, 삭제, 처리정지와 동의 철회를 요구할 수 있습니다. 법정대리인이나 위임을 받은 사람을 통해서도 할 수 있습니다.
              프로필은 마이페이지에서 직접 고칠 수 있고, 그 밖의 요구는 이메일({EMAIL})로 보내 주시면 지체 없이 조치하겠습니다.
            </p>
            <p>
              <strong>회원 탈퇴</strong>는 마이페이지 &gt; 회원 탈퇴에서 직접 하거나 이메일로 요청할 수 있습니다.
              탈퇴하면 회원 정보, 로그인 기록, 프로필과 래더 기록, 경기 기록, 후기, 즐겨찾기, 알림 설정과 푸시 구독 정보,
              작성한 매칭·양도 글과 연락처, 대진표, 다른 회원의 글에 남긴 신청과 메시지, 올린 사진이 삭제되며 복구할 수 없습니다.
            </p>
            <p>다음 정보는 탈퇴 후에도 남을 수 있습니다.</p>
            <Items items={[
              '다른 회원이 만든 대진표에 주최자가 입력한 참가자 이름(계정과의 연결은 해제)',
              '다른 회원이 자신의 경기 기록에 적은 상대 이름',
              '계정과 연결되지 않은 의견 보내기 내용',
              '4번에서 설명한 Google Analytics 이용 기록과 서버 오류 기록',
              '5번에서 설명한 백업과 사진 축소본, 이용자 기기의 브라우저 저장소에 남은 정보',
            ]} />
            <p>카카오·구글과의 연결은 각 사업자의 계정 설정에서 따로 해제할 수 있습니다.</p>
          </Section>

          <Section title="11. 안전성 확보 조치">
            <Items items={[
              '이용자 기기와 서비스 사이의 통신 암호화(HTTPS)',
              '소셜 로그인 사용으로 비밀번호를 저장하지 않음',
              '데이터베이스의 행 단위 접근 제어(RLS)와 연락처 분리 보관',
              '백업 암호화. 백업을 푸는 키는 백업 서버에 두지 않음',
            ]} />
          </Section>

          <Section title="12. 개인정보 보호 담당과 문의">
            <p>
              담당: 서울 테니스 운영자
              <br />
              이메일: <a href={`mailto:${EMAIL}`} className={`font-medium hover:underline ${themeClass('text-black dark:text-slate-100', 'text-green-700')}`}>{EMAIL}</a>
            </p>
            <p>개인정보 침해에 대한 상담이나 분쟁 해결이 필요하면 다음 기관에 문의할 수 있습니다.</p>
            <Items items={[
              <>개인정보분쟁조정위원회: 1833-6972, <Out href="https://www.kopico.go.kr">kopico.go.kr</Out></>,
              <>개인정보침해신고센터: 118, <Out href="https://privacy.kisa.or.kr">privacy.kisa.or.kr</Out></>,
              <>경찰청: 182, <Out href="https://ecrm.police.go.kr">ecrm.police.go.kr</Out></>,
            ]} />
          </Section>

          <Section title="13. 방침의 변경">
            <p>이 방침은 2026년 12월 30일부터 적용됩니다. 이전 방침과 달라진 점은 다음과 같습니다.</p>
            <Items items={[
              '호스팅 사업자를 Vercel에서 Oracle과 Cloudflare로 정정하고, 국외 이전 안내를 추가했습니다.',
              '연락처, 성별, 테니스 프로필, 로그인 기록, 푸시 구독 정보 등 빠져 있던 처리 항목을 추가했습니다.',
              '다른 이용자에게 공개되는 정보, 위치 정보, 외부 사업자가 직접 받는 정보를 추가했습니다.',
              '실제로 운영하지 않던 "서비스 이용 기록 3년 보관"을 삭제하고, 항목별 실제 보유 기간과 백업 보관 기간을 적었습니다.',
              '대진표를 전체 공개하지 않고 공유 링크를 가진 사람만 볼 수 있게 바꾸고, 주최자가 직접 삭제할 수 있게 했습니다.',
              '글, 신청, 래더 순위표에 소셜 로그인 이름 대신 닉네임만 표시하고, 테니스 프로필과 점수 변동 이력을 본인만 볼 수 있게 바꿨습니다.',
            ]} />
            <p>
              <Link href="/privacy/2026-10-01" className="underline">이전 방침 보기 (2026년 10월 1일 ~ 12월 29일)</Link>
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
