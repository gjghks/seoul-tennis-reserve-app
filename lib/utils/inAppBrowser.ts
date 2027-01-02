export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent || navigator.vendor || '';

  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|SamsungBrowser\/.*CrossApp|wv\)|DaumApps|trill|BytedanceWebview/i.test(ua);
}

export function getInAppBrowserName(): string | null {
  if (typeof navigator === 'undefined') return null;

  const ua = navigator.userAgent || navigator.vendor || '';

  if (/KAKAOTALK/i.test(ua)) return '카카오톡';
  if (/NAVER/i.test(ua)) return '네이버';
  if (/Instagram/i.test(ua)) return '인스타그램';
  if (/FBAN|FBAV/i.test(ua)) return '페이스북';
  if (/Line\//i.test(ua)) return '라인';
  if (/trill|BytedanceWebview/i.test(ua)) return '틱톡';
  if (/DaumApps/i.test(ua)) return '다음';

  if (/wv\)/i.test(ua)) return null;

  return null;
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  // 아이패드는 맥으로 표시되므로 터치 지원으로 구분한다.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

const isAndroid = () => /Android/i.test(navigator.userAgent);
const isKakaoTalk = () => /KAKAOTALK/i.test(navigator.userAgent);

/** 아이폰에서는 카카오톡만 기본 브라우저를 여는 주소가 있다. 공식 문서에 없는 주소라 다른 방법도 함께 안내해야 한다. */
export function canOpenExternalBrowser(): boolean {
  return isAndroid() || isKakaoTalk();
}

export function openInExternalBrowser(url: string): void {
  if (isAndroid()) {
    window.location.href = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
  } else if (isKakaoTalk()) {
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  }
}

/** 안드로이드가 아니면 여는 버튼만으로는 막힐 수 있어 주소 복사를 안내한다. */
export function needsAddressCopy(): boolean {
  return !isAndroid();
}
