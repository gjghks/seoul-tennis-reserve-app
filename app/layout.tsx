import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import Providers from "@/components/Providers";
import PushResume from "@/components/alert/PushResume";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import BottomNav from "@/components/layout/BottomNav";
import NavigationProgress from "@/components/ui/NavigationProgress";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { APPEARANCE_INIT_SCRIPT } from "@/lib/utils/appearanceInitScript";
import { jsonLdHtml } from '@/lib/seo';

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#22c55e" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://seoul-tennis.com'),
  title: {
    default: "서울 테니스 | 공공 테니스장 예약",
    template: "%s | 서울 테니스",
  },
  description: "서울시 공공 테니스장 예약 현황을 확인하세요. 25개 자치구 공공 테니스장 예약 가능 시간을 한눈에.",
  keywords: ["서울", "테니스장", "예약", "공공시설", "테니스", "스포츠", "예약현황"],
  authors: [{ name: "서울 테니스" }],
  creator: "서울 테니스",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "서울테니스",
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "서울 테니스",
  },
  // 공유 제목·설명은 여기서 정하지 않는다. 정하면 모든 페이지가 홈 제목으로 공유된다.
  // 비워 두면 Next.js가 각 페이지의 title·description·openGraph 값을 쓴다.
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: true,
    follow: true,
  },
  // canonical은 페이지별로 지정한다. 여기서 지정하면 지정 안 한 모든 페이지가
  // "대표 주소 = 홈"을 상속받아 구글이 홈의 중복으로 처리한다.
  verification: {
    google: "KhPvMRs7o6viKGnlXAESgPhUuUZmtd5p8Z_gEOOyyI8",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "name": "서울 테니스",
  "url": "https://seoul-tennis.com",
  "description": "서울시 공공 테니스장 예약 현황을 확인하세요. 25개 자치구 공공 테니스장 예약 가능 시간을 한눈에.",
  "inLanguage": "ko-KR",
  "publisher": {
    "@type": "Organization",
    "name": "서울 테니스",
    "url": "https://seoul-tennis.com"
  },
  "potentialAction": {
    "@type": "SearchAction",
    "target": {
      "@type": "EntryPoint",
      "urlTemplate": "https://seoul-tennis.com/{district}"
    },
    "query-input": "required name=district"
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: APPEARANCE_INIT_SCRIPT }}
        />
        {/* 구 페이지에서 목록 보기를 골라 둔 사람에게 지도 자리가 잠깐 보이지 않게 한다. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("tennis-view-mode")==="list")document.documentElement.setAttribute("data-view-mode","list")}catch(e){}`,
          }}
        />
      </head>
      <body>
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
        />
        <script
          type="speculationrules"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              prefetch: [
                {
                  where: {
                    and: [
                      { href_matches: "/*" },
                      { not: { href_matches: "/api/*" } },
                      { not: { href_matches: "/auth/*" } },
                      { not: { href_matches: "/login" } },
                      { not: { href_matches: "/my" } },
                    ],
                  },
                  eagerness: "moderate",
                },
              ],
            }),
          }}
        />
        {/* Kakao JS SDK (share) is loaded on-demand by KakaoShareButton, not globally. */}
        {process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID && (
          <Script
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID}`}
            strategy="lazyOnload"
            crossOrigin="anonymous"
          />
        )}
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[70] focus:px-4 focus:py-2 focus:bg-green-600 focus:text-white focus:rounded-lg">
          메인 콘텐츠로 이동
        </a>
        <GoogleAnalytics />
        <Providers>
          <NavigationProgress />
           {/* 아래 여백은 하단 메뉴 높이다. 코트 상세의 예약 버튼 줄은 더 높으므로 있을 때만 늘린다. */}
           <div className="min-h-screen flex flex-col pb-14 has-[main_.fixed.bottom-0]:pb-[calc(5.5rem+1px)] sm:pb-0 sm:has-[main_.fixed.bottom-0]:pb-0">
             <Header />
             <PushResume />
             <main id="main-content" className="flex-1 flex flex-col">
               {children}
             </main>
             <Footer />
             <BottomNav />
           </div>
        </Providers>
      </body>
    </html>
  );
}
