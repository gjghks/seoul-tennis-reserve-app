import type { Metadata } from 'next';

/**
 * 페이지가 openGraph를 정하면 루트의 값이 통째로 바뀌어 대표 이미지와 사이트 이름이 사라진다.
 * openGraph를 직접 정하는 페이지는 이 값을 먼저 펼친다.
 */
export const OG_DEFAULTS = {
  type: 'website',
  locale: 'ko_KR',
  siteName: '서울 테니스',
  images: ['/opengraph-image'],
} satisfies Metadata['openGraph'];

/** <script> 안에 넣을 JSON-LD. 외부 데이터의 '</script>'가 태그를 닫지 못하게 한다. */
export function jsonLdHtml(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') };
}
