import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

const OLD_DISTRICT_SLUGS = [
  'gangnam', 'gangdong', 'gangbuk', 'gangseo', 'gwanak', 'gwangjin',
  'guro', 'geumcheon', 'nowon', 'dobong', 'dongdaemun', 'dongjak',
  'mapo', 'seodaemun', 'seocho', 'seongdong', 'seongbuk', 'songpa',
  'yangcheon', 'yeongdeungpo', 'yongsan', 'eunpyeong', 'jongno',
  'jung', 'jungnang',
];

function buildDistrictRedirects() {
  return OLD_DISTRICT_SLUGS.flatMap((slug) => [
    {
      source: `/${slug}`,
      destination: `/${slug}-gu`,
      permanent: true as const,
    },
    {
      source: `/${slug}/:path*`,
      destination: `/${slug}-gu/:path*`,
      permanent: true as const,
    },
  ]);
}

// Self-hosted (Oracle/Docker) builds set BUILD_STANDALONE=1 → minimal server bundle.
// STRICT_CSP mirrors the Vercel production CSP (drops http:// dev-only sources).
const strictCsp = !!process.env.VERCEL || process.env.STRICT_CSP === '1';

// Only this project's public storage. '**.supabase.co' would let anyone host files on their own
// Supabase project and have our server fetch and decode them.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseImagePatterns = supabaseUrl
  ? [
      {
        protocol: 'https' as const,
        hostname: new URL(supabaseUrl).hostname,
        pathname: '/storage/v1/object/public/**',
      },
    ]
  : [];

const nextConfig: NextConfig = {
  ...(process.env.BUILD_STANDALONE === '1' ? { output: 'standalone' as const } : {}),
  turbopack: {},
  // Crawlers get blocking metadata (canonical/robots/title inside <head>). With streaming metadata,
  // dynamic pages (court detail) emitted rel=canonical inside <body>, which Google ignores
  // → 439 court pages flagged "duplicate without user-selected canonical" (2026-11).
  // Overrides Next's default list (which omits plain Googlebot), so the defaults are repeated here.
  // Real users keep streaming metadata so loading.tsx shows immediately.
  htmlLimitedBots:
    /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|bingbot|BingPreview|Yeti|Daum|Slurp|DuckDuckBot|baiduspider|yandex|sogou|Applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|kakaotalk-scrap|redditbot|ia_archiver|googleweblight/i,
  experimental: {
    optimizePackageImports: ['@supabase/supabase-js', 'swr', 'canvas-confetti'],
  },
  async redirects() {
    return [
      {
        source: '/dashboard',
        destination: '/my',
        permanent: true,
      },
      ...buildDistrictRedirects(),
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self), unload=()',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://www.googletagmanager.com https://adservice.google.com https://tpc.googlesyndication.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com https://*.kakao.com https://*.kakaocdn.net https://*.daumcdn.net${!strictCsp ? ' http://*.kakao.com http://*.daumcdn.net' : ''}`,
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.daumcdn.net",
              `img-src 'self' data: blob: https:${!strictCsp ? ' http://*.daumcdn.net http://*.kakao.com' : ''}`,
              "font-src 'self' https://fonts.gstatic.com",
              `connect-src 'self' https://*.supabase.co https://pagead2.googlesyndication.com https://*.adtrafficquality.google https://csi.gstatic.com https://www.googletagmanager.com https://www.google-analytics.com https://fundingchoicesmessages.google.com https://openAPI.seoul.go.kr:8088 https://*.seoul.go.kr https://apihub.kma.go.kr https://*.kakao.com https://*.kakaocdn.net https://*.daumcdn.net https://*.nowonsc.kr https://*.jungnangimc.or.kr https://*.efmc.or.kr wss://*.supabase.co${!strictCsp ? ' http://*.kakao.com http://*.kakaocdn.net http://*.daumcdn.net ws://localhost:*' : ''}`,
              "frame-src 'self' https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self' https://*.kakao.com",
              "frame-ancestors 'none'",
            ].join('; '),
          },
        ],
      },
    ];
  },
  images: {
    // Turns /_next/image off (404). next 16.2.6 + sharp 0.34.5 have published RCE advisories in the
    // optimizer (GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw, GHSA-7qx7-33qx-rqx2).
    // Remove only after next >= 16.4.5 and sharp >= 0.35.5 are deployed.
    unoptimized: true,
    minimumCacheTTL: 2678400, // 31 days
    deviceSizes: [640, 750, 828],
    imageSizes: [80, 256],
    qualities: [75],
    formats: ['image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.seoul.go.kr',
      },
      {
        protocol: 'http',
        hostname: '**.seoul.go.kr',
      },
      ...supabaseImagePatterns,
      {
        protocol: 'https',
        hostname: '**.nowonsc.kr',
      },
      {
        protocol: 'https',
        hostname: '**.jungnangimc.or.kr',
      },
      {
        protocol: 'https',
        hostname: '**.efmc.or.kr',
      },
    ],
  },
};

export default withSerwist(nextConfig);
